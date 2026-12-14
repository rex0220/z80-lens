// Z80 CPU 本体。
//
// メモリと I/O には MemoryBus / IOBus だけを通して触れ、具体的な実装を知らない。

import type { IOBus, MemoryBus } from '../bus/types';
import { ExecutionContext } from './context';
import {
  INSTRUCTION_SET,
  PREFIX_CB,
  PREFIX_DD,
  PREFIX_ED,
  PREFIX_FD,
  assertValidInstructionSet,
} from './instructions/index';
import type { InstructionSet } from './instructions/index';
import type { InstructionDefinition } from './opcode-table';
import {
  CPU_STATE_KEYS,
  PACKED_STATE_LENGTH,
  assertValidStateValue,
  createResetState,
  packState,
  unpackState,
} from './state';
import type { CpuState } from './state';
import type { StepResult } from './step-result';
import { StepTrace, buildStepResult } from './step-trace';

/** 停止中（HALT）の 1 サイクルで消費する T ステート数。実機は NOP を実行し続ける。 */
const HALT_CYCLE_T_STATES = 4;

/**
 * `buffer` の `offset` から、詰めた状態 1 つぶん（`PACKED_STATE_LENGTH` 個）が収まることを確かめる。
 *
 * @throws 収まらない場合、`offset` が 0 以上の整数でない場合。
 */
function assertPackedStateRange(buffer: Uint16Array, offset: number): void {
  if (!Number.isInteger(offset) || offset < 0 || offset + PACKED_STATE_LENGTH > buffer.length) {
    throw new RangeError(
      `Packed state does not fit: offset ${offset}, length ${buffer.length} (needs ${PACKED_STATE_LENGTH})`,
    );
  }
}

/** 詰めた状態（`packState` の形）の中での、`PC` の位置。 */
const PACKED_PC = CPU_STATE_KEYS.indexOf('PC');

export interface Z80CpuOptions {
  /**
   * 実行する命令の表の組。既定は、実装済みの命令すべて（`INSTRUCTION_SET`）。
   * 取り出しの流れを、仮の命令で確かめるテストのためのもの。
   */
  readonly instructionSet?: InstructionSet;
}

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

  /**
   * `trace.status` が `'unimplemented'` のときの、命令が決まらなかったバイト列
   * （プレフィックスを含む 1・2・4 バイト）。
   */
  private unimplementedBytes: readonly number[] = [];

  private readonly context: ExecutionContext;

  /** 命令の表の組。組み立て後は変更しないので、既定の組は全インスタンスで共有する。 */
  private readonly instructions: InstructionSet;

  /**
   * @throws `options.instructionSet` が、取り出しの流れの前提を満たさない場合
   *         （`assertValidInstructionSet`）。
   */
  constructor(
    private readonly memory: MemoryBus,
    io: IOBus,
    options: Z80CpuOptions = {},
  ) {
    const instructions = options.instructionSet;
    if (instructions !== undefined) {
      assertValidInstructionSet(instructions);
    }
    this.instructions = instructions ?? INSTRUCTION_SET;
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
   * 状態の一部を書き換える（テストの初期値設定、ボードの Reset での開始アドレスの設定）。
   * 履歴の巻き戻しは、値を検査しない `loadPackedState` を使う。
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
   * 3. `PC` からのバイト列（プレフィックスがあれば 2〜4 バイト）を調べ、命令が決まらなければ
   *    （未実装）、何も変えずに返す
   * 4. 命令を実行する
   *
   * @returns 消費した T ステート数。未実装の並びなら 0（状態は一切変わっていない）。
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
    const instruction = this.instructions.main.lookup(opcode);
    trace.begin(state);
    if (instruction === undefined) {
      // プレフィックスなしの表に無いもの: プレフィックスつきの命令か、未実装。
      // プレフィックスなしの命令（大多数）は、ここを通らない。
      return this.advancePrefixed(opcode);
    }

    // 4. 実行: オペコードを取り出して PC と R を進め、命令の処理を呼ぶ。
    this.fetchOpcode();
    const tStates = instruction.execute(this.context);
    trace.status = 'executed';
    trace.tStates = tStates;
    this.traceIsCurrent = true;
    return tStates;
  }

  /**
   * `advance()` の 3 と 4 の、プレフィックスなしの表に無かった場合。
   *
   * 表のたどり方は `decode.ts`（逆アセンブラ用）と同じ:
   * `CB xx` → cb、`ED xx` → ed、`DD xx` / `FD xx` → dd / fd、
   * `DD CB d xx` / `FD CB d xx` → ddcb / fdcb（最後のバイトで決まる）。
   *
   * `R` は、オペコードの取り出し（M1 サイクル）ごとに進む。プレフィックスつきの命令では
   * 2 回（`DD CB d xx` の `d` と `xx` は、M1 サイクルではないので数えない）。
   *
   * @param first `PC` の位置のバイト（`peek` で読んだもの）。
   */
  private advancePrefixed(first: number): number {
    const state = this.state;
    const context = this.context;
    const instructions = this.instructions;
    const pc = state.PC;
    let tStates: number;

    if (first === PREFIX_CB || first === PREFIX_ED) {
      const second = this.memory.peek((pc + 1) & 0xFFFF) & 0xFF;
      const instruction = (first === PREFIX_CB ? instructions.cb : instructions.ed).lookup(second);
      if (instruction === undefined) {
        return this.stopAtUnimplemented(2);
      }
      tStates = this.executePrefixed(instruction);
    } else if (first === PREFIX_DD || first === PREFIX_FD) {
      const indexed = first === PREFIX_DD;
      const second = this.memory.peek((pc + 1) & 0xFFFF) & 0xFF;
      if (second === PREFIX_CB) {
        const last = this.memory.peek((pc + 3) & 0xFFFF) & 0xFF;
        const instruction = (indexed ? instructions.ddcb : instructions.fdcb).lookup(last);
        if (instruction === undefined) {
          return this.stopAtUnimplemented(4);
        }
        this.fetchOpcode();
        this.fetchOpcode();
        const displacement = context.fetch8();
        context.fetch8();
        // 変位は符号付き 8bit。番地は 16bit で一周する。
        const base = indexed ? state.IX : state.IY;
        const address = (base + (displacement >= 0x80 ? displacement - 0x100 : displacement)) & 0xFFFF;
        tStates = instruction.execute(context, address);
      } else {
        const instruction = (indexed ? instructions.dd : instructions.fd).lookup(second);
        if (instruction === undefined) {
          return this.stopAtUnimplemented(2);
        }
        tStates = this.executePrefixed(instruction);
      }
    } else {
      return this.stopAtUnimplemented(1);
    }

    this.trace.status = 'executed';
    this.trace.tStates = tStates;
    this.traceIsCurrent = true;
    return tStates;
  }

  /** プレフィックスとオペコードの 2 バイトを取り出し、命令の処理を呼ぶ。 */
  private executePrefixed(instruction: InstructionDefinition): number {
    this.fetchOpcode();
    this.fetchOpcode();
    return instruction.execute(this.context);
  }

  /**
   * 未実装の並びに出会った: 何も変えず（`PC` も `R` も進めず、バスの読み出しも起こさず）、
   * 見たバイト列だけを控える。
   *
   * @param length 命令を決めるために見たバイト数（`PC` から）。
   */
  private stopAtUnimplemented(length: number): number {
    const pc = this.state.PC;
    const bytes: number[] = [];
    for (let offset = 0; offset < length; offset++) {
      bytes.push(this.memory.peek((pc + offset) & 0xFFFF) & 0xFF);
    }
    this.unimplementedBytes = bytes;
    this.trace.status = 'unimplemented';
    this.trace.tStates = 0;
    this.traceIsCurrent = true;
    return 0;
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

  /**
   * 直前の `advance()` / `step()` の記録（履歴が写すためのもの）。書き換えてはならない。
   *
   * 次の実行で中身が変わるので、残したいものは、次の実行の前に写しておくこと。
   *
   * @returns `lastResult()` と同じ条件で undefined。
   */
  get lastTrace(): StepTrace | undefined {
    return this.traceIsCurrent ? this.trace : undefined;
  }

  /**
   * 現在の状態を、`target` の `offset` から `packState` の形で書く（状態を複製しない）。
   *
   * @throws `offset` から `PACKED_STATE_LENGTH` 個ぶんが `target` に収まらない場合（何も書かない）。
   */
  savePackedState(target: Uint16Array, offset: number): void {
    assertPackedStateRange(target, offset);
    packState(this.state, target, offset);
  }

  /**
   * `savePackedState`（または `StepTrace.before`）の形で控えた状態に戻す（履歴の巻き戻し用）。
   *
   * 値は検査しない。この CPU が詰めた値だけを渡すこと。
   *
   * @throws `offset` から `PACKED_STATE_LENGTH` 個ぶんが `source` に収まらない場合
   *         （状態は変わらない。足りない分を 0 として読み込むことはしない）。
   */
  loadPackedState(source: Uint16Array, offset: number): void {
    assertPackedStateRange(source, offset);
    unpackState(source, offset, this.state);
    this.traceIsCurrent = false;
  }

  /** 記録と現在の状態から、`StepResult` を組み立てる。 */
  private buildResult(): StepResult {
    const state = this.state;
    const trace = this.trace;

    if (trace.status === 'unimplemented') {
      return {
        status: 'unimplemented',
        pc: trace.before[PACKED_PC] ?? 0,
        bytes: [...this.unimplementedBytes],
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
    return buildStepResult(trace, this.after, 0);
  }

  /** オペコード（またはプレフィックス）1 バイトの取り出し（M1 サイクル）: `PC` と `R` を進める。 */
  private fetchOpcode(): void {
    this.context.fetch8();
    this.incrementR();
  }

  /** オペコードフェッチ（M1 サイクル）ごとに、R の下位 7bit だけを進める。bit7 は保持する。 */
  private incrementR(): void {
    const r = this.state.R;
    this.state.R = (r & 0x80) | ((r + 1) & 0x7F);
  }
}
