// Z80 CPU 本体。
//
// メモリと I/O には MemoryBus / IOBus だけを通して触れ、具体的な実装を知らない。

import type { IOBus, MemoryBus } from '../bus/types';
import { ExecutionContext } from './context';
import { createMainOpcodeTable } from './instructions/index';
import { assertValidStateValue, createResetState } from './state';
import type { CpuState } from './state';
import { StepRecorder, diffState } from './step-result';
import type { StepResult, StepStatus } from './step-result';

/** プレフィックスなし命令の表。組み立て後は変更しないので、全インスタンスで共有する。 */
const MAIN_TABLE = createMainOpcodeTable();

/** 停止中（HALT）の 1 サイクルで消費する T ステート数。実機は NOP を実行し続ける。 */
const HALT_CYCLE_T_STATES = 4;

export class Z80Cpu {
  /** 現在の状態。`context` と同じオブジェクトを共有するので、作り直さず中身を書き換える。 */
  private readonly state: CpuState = createResetState();

  /** step の開始時点の状態の控え。差分（`stateChanges`）を求めるために使い回す。 */
  private readonly before: CpuState = createResetState();

  private readonly recorder = new StepRecorder();
  private readonly context: ExecutionContext;

  constructor(
    private readonly memory: MemoryBus,
    io: IOBus,
  ) {
    this.context = new ExecutionContext(this.state, memory, io, this.recorder);
  }

  /** CPU の状態をリセット直後の値に戻す。メモリと I/O には触れない。 */
  reset(): void {
    Object.assign(this.state, createResetState());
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
  }

  /**
   * 1 命令（停止中なら 1 サイクル）を実行し、起きたことを返す。
   *
   * 処理の順序:
   * 1. 割り込みの受け付け（Phase 4 で追加。受け付けたら `halted` を解除する）
   * 2. 停止中なら、命令を取り出さずに 1 サイクルだけ進める
   * 3. オペコードを調べ、未実装なら何も変えずに返す
   * 4. 命令を実行する
   */
  step(): StepResult {
    const state = this.state;
    const pc = state.PC;

    // 1. （Phase 4）割り込みの受け付けはここに入る。

    // 2. 停止中: 実機は NOP を実行し続けるので、R と T ステートだけが進む。
    if (state.halted) {
      this.beginStep();
      this.incrementR();
      return this.finishStep('halted', pc, HALT_CYCLE_T_STATES);
    }

    // 3. 未実装かどうかは、副作用のない peek で先に調べる。
    //    未実装なら PC も R も進めず、バスの読み出しも起こさない。
    const opcode = this.memory.peek(pc) & 0xFF;
    const instruction = MAIN_TABLE.lookup(opcode);
    if (instruction === undefined) {
      return {
        status: 'unimplemented',
        pc,
        bytes: [opcode],
        tStates: 0,
        halted: state.halted,
        stateChanges: [],
        changedFlags: 0,
        memoryReads: [],
        memoryWrites: [],
        ioEvents: [],
      };
    }

    // 4. 実行: オペコードを取り出して PC と R を進め、命令の処理を呼ぶ。
    this.beginStep();
    this.context.fetch8();
    this.incrementR();
    const tStates = instruction.execute(this.context);
    return this.finishStep('executed', pc, tStates);
  }

  private beginStep(): void {
    Object.assign(this.before, this.state);
    this.recorder.begin();
  }

  private finishStep(status: StepStatus, pc: number, tStates: number): StepResult {
    return {
      status,
      pc,
      bytes: this.recorder.bytes,
      tStates,
      halted: this.state.halted,
      stateChanges: diffState(this.before, this.state),
      changedFlags: (this.before.F ^ this.state.F) & 0xFF,
      memoryReads: this.recorder.memoryReads,
      memoryWrites: this.recorder.memoryWrites,
      ioEvents: this.recorder.ioEvents,
    };
  }

  /** オペコードフェッチ（M1 サイクル）ごとに、R の下位 7bit だけを進める。bit7 は保持する。 */
  private incrementR(): void {
    const r = this.state.R;
    this.state.R = (r & 0x80) | ((r + 1) & 0x7F);
  }
}
