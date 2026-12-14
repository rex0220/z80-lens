// Z80 CPU 本体。
//
// メモリと I/O には MemoryBus / IOBus だけを通して触れ、具体的な実装を知らない。

import type { IOBus, MemoryBus } from '../bus/types';
import { ExecutionContext } from './context';
import { MAIN_OPCODE_TABLE } from './instructions/index';
import {
  CPU_STATE_KEYS,
  PACKED_STATE_LENGTH,
  assertValidStateValue,
  createResetState,
  packState,
} from './state';
import type { CpuState } from './state';
import { diffPackedState } from './step-result';
import type { StepResult } from './step-result';
import { StepTrace } from './step-trace';

/** プレフィックスなし命令の表。組み立て後は変更しないので、全インスタンスで共有する。 */
const MAIN_TABLE = MAIN_OPCODE_TABLE;

/** 停止中（HALT）の 1 サイクルで消費する T ステート数。実機は NOP を実行し続ける。 */
const HALT_CYCLE_T_STATES = 4;

/** 詰めた状態（`packState` の形）の中での、`F` と `PC` の位置。 */
const PACKED_F = CPU_STATE_KEYS.indexOf('F');
const PACKED_PC = CPU_STATE_KEYS.indexOf('PC');

export class Z80Cpu {
  /** 現在の状態。`context` と同じオブジェクトを共有するので、作り直さず中身を書き換える。 */
  private readonly state: CpuState = createResetState();

  /** 直前の 1 命令の記録（実行前の状態と、メモリ・I/O アクセス）。命令ごとに使い回す。 */
  private readonly trace = new StepTrace();

  /** `lastResult()` が、実行後の状態を詰めるために使い回す領域。 */
  private readonly after = new Uint16Array(PACKED_STATE_LENGTH);

  /**
   * `trace` が、現在の状態へ着いた命令の記録になっているか。
   * まだ実行していない、または実行の後に `reset()` / `setState()` で状態を変えたら偽。
   */
  private traceIsCurrent = false;

  /** `trace.status` が `'unimplemented'` のときの、未実装のオペコード。 */
  private unimplementedOpcode = 0;

  private readonly context: ExecutionContext;

  constructor(
    private readonly memory: MemoryBus,
    io: IOBus,
  ) {
    this.context = new ExecutionContext(this.state, memory, io, this.trace);
  }

  /** CPU の状態をリセット直後の値に戻す。メモリと I/O には触れない。 */
  reset(): void {
    Object.assign(this.state, createResetState());
    this.traceIsCurrent = false;
  }

  /** 現在の状態のコピーを返す。 */
  getState(): CpuState {
    return { ...this.state };
  }

  /**
   * 現在の `PC`。`getState().PC` と同じ値だが、状態全体を複製しない
   * （連続実行のループが、1 命令ごとにブレークポイントと照合するために使う）。
   */
  get pc(): number {
    return this.state.PC;
  }

  /** `HALT` による停止状態か。`getState().halted` と同じ値だが、状態全体を複製しない。 */
  get halted(): boolean {
    return this.state.halted;
  }

  /**
   * 状態の一部を書き換える（テストの初期値設定、Phase 3 の状態復元用）。
   *
   * 値は黙ってマスクせず、誤りは例外にする。例外を投げた場合、状態は一切変わっていない。
   *
   * @throws フィールド名が存在しない、型が違う、範囲外の場合。
   */
  setState(patch: Partial<CpuState>): void {
    const validated: Record<string, number | boolean> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) {
        continue;
      }
      assertValidStateValue(key, value);
      validated[key] = value;
    }
    Object.assign(this.state, validated);
    this.traceIsCurrent = false;
  }

  /**
   * 1 命令（停止中なら 1 サイクル）を実行し、起きたことを返す。
   *
   * `advance()` の後に `lastResult()` を返すのと同じ。1 命令ごとに結果のオブジェクトを作るので、
   * 連続実行のループは `advance()` を使う。
   */
  step(): StepResult {
    this.advance();
    return this.buildResult();
  }

  /**
   * 1 命令（停止中なら 1 サイクル）を実行する。結果のオブジェクトを作らない。
   *
   * 処理の順序:
   * 1. 割り込みの受け付け（Phase 4 で追加。受け付けたら `halted` を解除する）
   * 2. 停止中なら、命令を取り出さずに 1 サイクルだけ進める
   * 3. オペコードを調べ、未実装なら何も変えずに返す
   * 4. 命令を実行する
   *
   * @returns 消費した T ステート数。未実装のオペコードなら 0（状態は一切変わっていない）。
   *          実行した場合と停止中の 1 サイクルは、必ず 4 以上になる。
   */
  advance(): number {
    const state = this.state;
    const trace = this.trace;

    // 途中で例外が出た場合に、中途半端な記録を結果として返さないようにする。
    this.traceIsCurrent = false;

    // 1. （Phase 4）割り込みの受け付けはここに入る。

    // 2. 停止中: 実機は NOP を実行し続けるので、R と T ステートだけが進む。
    if (state.halted) {
      trace.begin(state);
      this.incrementR();
      trace.status = 'halted';
      trace.tStates = HALT_CYCLE_T_STATES;
      this.traceIsCurrent = true;
      return HALT_CYCLE_T_STATES;
    }

    // 3. 未実装かどうかは、副作用のない peek で先に調べる。
    //    未実装なら PC も R も進めず、バスの読み出しも起こさない。
    const opcode = this.memory.peek(state.PC) & 0xFF;
    const instruction = MAIN_TABLE.lookup(opcode);
    trace.begin(state);
    if (instruction === undefined) {
      trace.status = 'unimplemented';
      trace.tStates = 0;
      this.unimplementedOpcode = opcode;
      this.traceIsCurrent = true;
      return 0;
    }

    // 4. 実行: オペコードを取り出して PC と R を進め、命令の処理を呼ぶ。
    this.context.fetch8();
    this.incrementR();
    const tStates = instruction.execute(this.context);
    trace.status = 'executed';
    trace.tStates = tStates;
    this.traceIsCurrent = true;
    return tStates;
  }

  /**
   * 直前の `advance()` / `step()` で起きたこと。
   *
   * 呼ぶたびに新しいオブジェクトを作るので、返した結果が後の実行で書き換わることはない。
   *
   * @returns まだ実行していない、または実行の後に `reset()` / `setState()` を呼んだ場合は
   *          undefined（記録が、現在の状態へ着いた命令のものではなくなるため）。
   */
  lastResult(): StepResult | undefined {
    return this.traceIsCurrent ? this.buildResult() : undefined;
  }

  /** 記録と現在の状態から、`StepResult` を組み立てる。 */
  private buildResult(): StepResult {
    const state = this.state;
    const trace = this.trace;
    const pc = trace.before[PACKED_PC] ?? 0;

    if (trace.status === 'unimplemented') {
      return {
        status: 'unimplemented',
        pc,
        bytes: [this.unimplementedOpcode],
        tStates: 0,
        halted: state.halted,
        stateChanges: [],
        changedFlags: 0,
        memoryReads: [],
        memoryWrites: [],
        ioEvents: [],
      };
    }

    packState(state, this.after, 0);
    return {
      status: trace.status,
      pc,
      bytes: trace.bytes,
      tStates: trace.tStates,
      halted: state.halted,
      stateChanges: diffPackedState(trace.before, 0, this.after, 0),
      changedFlags: ((trace.before[PACKED_F] ?? 0) ^ state.F) & 0xFF,
      memoryReads: trace.memoryReads,
      memoryWrites: trace.memoryWrites,
      ioEvents: trace.ioEvents,
    };
  }

  /** オペコードフェッチ（M1 サイクル）ごとに、R の下位 7bit だけを進める。bit7 は保持する。 */
  private incrementR(): void {
    const r = this.state.R;
    this.state.R = (r & 0x80) | ((r + 1) & 0x7F);
  }
}
