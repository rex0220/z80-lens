// タイムトラベル用の履歴: 直近の命令の記録をリングに持ち、ボードを過去の状態へ戻す。
//
// 履歴は 1 本のテープで、ボードはその上の 1 つの「位置」にいる。
//
//   位置:   0      1      2      3   …  length（最新）
//   記録:     [0]    [1]    [2]   …
//
// 位置 p の状態は「p 番目の記録（添字 p - 1）の命令を実行した直後」。記録 1 件は、
// 実行前の CPU の状態、命令が行ったメモリ・I/O アクセス、デバイスに起きた変化を持つ。
// 割り込みの受け付けも、命令と同じ 1 件の記録になる（戻り先を積む書き込みを持つ）。
// 戻すときは記録の旧値を当て、進めるときは新値を当てる（命令を実行し直さない）。

import type { MemoryBus } from '../bus/types';
import { CPU_STATE_KEYS, PACKED_STATE_LENGTH } from '../cpu/state';
import type { StepResult } from '../cpu/step-result';
import { ACCESS_WRITE, MAX_STEP_ACCESSES, StepTrace, buildStepResult } from '../cpu/step-trace';
import type { Z80Cpu } from '../cpu/z80';
import type { Device, DeviceChange } from '../devices/device';

/** 詰めた状態（`packState` の形）の中での、`nmiPending` の位置。 */
const PACKED_NMI_PENDING = CPU_STATE_KEYS.indexOf('nmiPending');

/** 履歴に持つ命令数の既定値（要件 5.1 の「5,000〜10,000 ステップ」の上限）。 */
export const DEFAULT_HISTORY_CAPACITY = 10_000;

export interface HistoryOptions {
  /** 持つ命令数の上限。既定は 10,000。越えたら古い記録から捨てる。 */
  capacity?: number;
}

/** 記録の種類（`StepStatus` のうち、記録するもの。割り込みの受け付けは、種類ごとに分ける）。 */
const STATUS_EXECUTED = 0;
const STATUS_HALTED = 1;
const STATUS_INTERRUPT_INT = 2;
const STATUS_INTERRUPT_NMI = 3;

/** 記録の種類を、CPU の記録（`StepTrace`）から決める。 */
function statusCodeOf(trace: StepTrace): number {
  switch (trace.status) {
    case 'halted':
      return STATUS_HALTED;
    case 'interrupt':
      return trace.interrupt === 'NMI' ? STATUS_INTERRUPT_NMI : STATUS_INTERRUPT_INT;
    default:
      return STATUS_EXECUTED;
  }
}

/**
 * CPU・メモリ・デバイスの履歴。
 *
 * 履歴を持っているあいだ、ボードの状態を変えてよいのは、`advance()` による実行、デバイスへの
 * 入力（`Uart.receive` など）、履歴の操作（`stepBack` / `stepForward` / `seek`）だけ。
 * それ以外（`Z80Cpu.reset` / `setState`、`MappedMemory.load` / `clear`、デバイスの `reset`）で
 * 状態を変えるときは、`clear()` を呼ぶこと。
 *
 * 記録しているあいだ、渡したデバイスの `changeListener` はこの履歴が使う。
 */
export class History {
  readonly capacity: number;

  // --- リング。記録 1 件を、種類ごとの型付き配列の決まった幅に置く ---
  /** 実行前の状態（`packState` の形）。 */
  private readonly states: Uint16Array;
  private readonly accessKind: Uint8Array;
  private readonly accessAddress: Uint16Array;
  private readonly accessValue: Uint8Array;
  private readonly accessNewValue: Uint8Array;
  private readonly accessCount: Uint8Array;
  private readonly statuses: Uint8Array;
  private readonly tStates: Uint8Array;
  /**
   * 記録ごとの、デバイスに起きた変化（無ければ undefined）。命令が起こした変化の後ろに、
   * その命令の後で人が入れた入力の変化が並ぶ。
   */
  private readonly deviceChanges: (DeviceChange[] | undefined)[];

  /** いちばん古い記録の、リングの中の場所。 */
  private start = 0;
  /** 持っている記録の数。 */
  private count = 0;
  /** 今の位置（0〜count）。 */
  private cursor = 0;

  /** 最新の位置の CPU の状態。最新の位置を離れるときに控える。 */
  private readonly latestState = new Uint16Array(PACKED_STATE_LENGTH);
  /** `resultAt` と `traceAt` が、記録を写すために使い回す領域。 */
  private readonly scratch = new StepTrace();
  /** `resultAt` が組み立てに使う「実行後の状態」の写し（NMI の控えを 0 にするため。`resultAt` を参照）。 */
  private readonly resultAfter = new Uint16Array(PACKED_STATE_LENGTH);

  /** 今の位置までに実行した命令数と T ステート数（`reset()` からの累計）。 */
  private stepTotal = 0;
  private tStateTotal = 0;

  private isRecording = true;
  /** 命令の実行中か。実行中に届いた変化は、その命令の記録に付ける。 */
  private inStep = false;
  /** 実行中の命令が起こした、デバイスの変化。 */
  private pending: DeviceChange[] = [];

  private readonly listener = (change: DeviceChange): void => {
    this.handleDeviceChange(change);
  };

  /**
   * @throws `capacity` が 1 以上の整数でない場合。
   */
  constructor(
    private readonly cpu: Z80Cpu,
    private readonly memory: MemoryBus,
    private readonly devices: readonly Device<unknown>[],
    options: HistoryOptions = {},
  ) {
    const capacity = options.capacity ?? DEFAULT_HISTORY_CAPACITY;
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`History capacity must be a positive integer: ${capacity}`);
    }
    this.capacity = capacity;
    this.states = new Uint16Array(capacity * PACKED_STATE_LENGTH);
    this.accessKind = new Uint8Array(capacity * MAX_STEP_ACCESSES);
    this.accessAddress = new Uint16Array(capacity * MAX_STEP_ACCESSES);
    this.accessValue = new Uint8Array(capacity * MAX_STEP_ACCESSES);
    this.accessNewValue = new Uint8Array(capacity * MAX_STEP_ACCESSES);
    this.accessCount = new Uint8Array(capacity);
    this.statuses = new Uint8Array(capacity);
    this.tStates = new Uint8Array(capacity);
    this.deviceChanges = new Array<DeviceChange[] | undefined>(capacity).fill(undefined);
    this.attachListeners(this.listener);
  }

  // -------------------------------------------------------------------------
  // 状態の読み出し
  // -------------------------------------------------------------------------

  /** 記録しているか。 */
  get recording(): boolean {
    return this.isRecording;
  }

  /** 持っている記録の数（0〜`capacity`）。 */
  get length(): number {
    return this.count;
  }

  /** 今の位置（0〜`length`）。`length` が最新。 */
  get position(): number {
    return this.cursor;
  }

  /** 最新の位置にいるか（過去を見ていないか）。 */
  get isAtLatest(): boolean {
    return this.cursor === this.count;
  }

  /**
   * 今の位置までに実行した命令数（`reset()` からの累計）。位置を戻すと、その時点の値になる。
   * 記録を切っているあいだも数える。未実装で止まった命令は数えない。
   */
  get totalSteps(): number {
    return this.stepTotal;
  }

  /** 今の位置までに消費した T ステート数（`reset()` からの累計）。位置を戻すと、その時点の値になる。 */
  get totalTStates(): number {
    return this.tStateTotal;
  }

  // -------------------------------------------------------------------------
  // 記録の切り替えと消去
  // -------------------------------------------------------------------------

  /**
   * 記録するかどうかを切り替える。
   *
   * 切ると、持っている履歴を消す（記録していない命令をはさむと、前後がつながらなくなるため）。
   * 切っているあいだは、デバイスの `changeListener` を外すので、デバイスは変化を作らない。
   * 過去の位置で切った場合、ボードはその位置の状態のまま、そこが新しい出発点になる。
   */
  setRecording(recording: boolean): void {
    if (recording === this.isRecording) {
      return;
    }
    this.isRecording = recording;
    this.clear();
    this.attachListeners(recording ? this.listener : undefined);
  }

  /**
   * 持っている記録をすべて捨て、累計を 0 に戻す（ボードの Reset・プログラムの配置のとき）。
   * 記録するかどうかの設定は変えない。
   */
  reset(): void {
    this.clear();
    this.stepTotal = 0;
    this.tStateTotal = 0;
  }

  /**
   * 持っている記録をすべて捨てる。ボードの状態と累計は変えない（今の状態が新しい出発点になる）。
   */
  clear(): void {
    this.deviceChanges.fill(undefined);
    this.start = 0;
    this.count = 0;
    this.cursor = 0;
    this.pending = [];
  }

  // -------------------------------------------------------------------------
  // 先へ進む
  // -------------------------------------------------------------------------

  /**
   * 1 命令（停止中なら 1 サイクル、割り込みが来ていれば、その受け付け）先へ進む。
   *
   * - 最新の位置では、CPU に実行させ、その記録を足す（いっぱいなら、いちばん古い記録を捨てる）。
   *   記録を切っているときは、実行するだけ
   * - 過去の位置では、次の記録を当てて位置を 1 つ進める（実行し直さない。デバイスの `read` /
   *   `write` も呼ばないので、UART の出力が 2 度出ることはない）
   *
   * @returns 消費した T ステート数。未実装のオペコードなら 0（何も変えず、記録もしない）。
   * @throws 命令の実行中にバスが例外を投げた場合。ボードが中途半端な状態になるので、
   *         履歴は消してから投げ直す。過去の位置で記録を当てられなかった場合は、`seek` と同じ。
   */
  advance(): number {
    if (this.cursor < this.count) {
      // 連続実行が過去の位置から進むときに、1 命令ごとに通る。関数を作って渡す形にしない。
      const slot = this.slotOf(this.cursor);
      const stepTotal = this.stepTotal;
      const tStateTotal = this.tStateTotal;
      try {
        this.redoRecord(slot);
        this.cursor++;
        this.restoreCpu();
      } catch (error) {
        this.abandon(stepTotal, tStateTotal);
        throw error;
      }
      return this.tStates[slot] ?? 0;
    }
    if (!this.isRecording) {
      const consumed = this.cpu.advance();
      if (consumed > 0) {
        this.stepTotal++;
        this.tStateTotal += consumed;
      }
      return consumed;
    }

    this.inStep = true;
    let consumed = 0;
    try {
      consumed = this.cpu.advance();
    } catch (error) {
      this.clear();
      throw error;
    } finally {
      this.inStep = false;
    }
    if (consumed > 0) {
      this.append();
      this.stepTotal++;
      this.tStateTotal += consumed;
    }
    return consumed;
  }

  // -------------------------------------------------------------------------
  // 位置を動かす
  // -------------------------------------------------------------------------

  /**
   * 位置を 1 つ戻す。
   *
   * @returns 戻せたら true。位置 0（それより前の記録が無い）なら false で、何も変わらない。
   */
  stepBack(): boolean {
    if (this.cursor === 0) {
      return false;
    }
    this.seek(this.cursor - 1);
    return true;
  }

  /**
   * 位置を 1 つ進める（記録を当てる。実行し直さない）。
   *
   * @returns 進められたら true。最新の位置なら false で、何も変わらない。
   */
  stepForward(): boolean {
    if (this.cursor === this.count) {
      return false;
    }
    this.seek(this.cursor + 1);
    return true;
  }

  /**
   * 任意の位置へ移る。あいだの記録のメモリとデバイスを順に当て、CPU の状態は行き先で入れる。
   *
   * @throws `position` が 0〜`length` の整数でない場合（`RangeError`。何も変わらない）。
   *         記録を当てられなかった場合（履歴の外で、メモリが書けなくなっていた・デバイスが
   *         変えられていた）は、履歴を消してから投げる。このとき、CPU の状態と累計は移る前の
   *         位置のままだが、メモリとデバイスは途中まで当たっていることがある。続けて使うなら、
   *         ボードを Reset する。
   */
  seek(position: number): void {
    if (!Number.isInteger(position) || position < 0 || position > this.count) {
      throw new RangeError(`History position must be an integer in 0-${this.count}: ${position}`);
    }
    if (position === this.cursor) {
      return;
    }
    if (this.cursor === this.count) {
      // 最新の位置を離れる。最後の記録の「実行後の状態」は、ここにしか無い。
      this.cpu.savePackedState(this.latestState, 0);
    }
    const stepTotal = this.stepTotal;
    const tStateTotal = this.tStateTotal;
    try {
      while (this.cursor > position) {
        this.undoRecord(this.slotOf(this.cursor - 1));
        this.cursor--;
      }
      while (this.cursor < position) {
        this.redoRecord(this.slotOf(this.cursor));
        this.cursor++;
      }
      this.restoreCpu();
    } catch (error) {
      this.abandon(stepTotal, tStateTotal);
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // 記録の読み出し
  // -------------------------------------------------------------------------

  /**
   * `position` へ着いた命令（`position` 番目の記録）の結果。実行したときに `Z80Cpu.step()` が
   * 返すものと同じ中身になる（記録のあいだに `requestNmi()` を呼んでいても変わらない）。
   *
   * @returns 位置 0（着いた命令の記録が無い）と、0〜`length` の整数でない位置では undefined。
   */
  resultAt(position: number): StepResult | undefined {
    const scratch = this.traceAt(position);
    if (scratch === undefined) {
      return undefined;
    }

    // 実行後の状態は、次の記録の「実行前の状態」。最後の記録だけは、最新の位置の状態。
    const after = this.resultAfter;
    if (position < this.count) {
      const afterBase = this.slotOf(position) * PACKED_STATE_LENGTH;
      after.set(this.states.subarray(afterBase, afterBase + PACKED_STATE_LENGTH));
    } else {
      if (this.cursor === this.count) {
        this.cpu.savePackedState(this.latestState, 0);
      }
      after.set(this.latestState);
    }
    // どのステップも、実行した直後の NMI の控えは 0（控えがあれば、そのステップは NMI の
    // 受け付けになり、控えを消す。命令は控えを立てない）。記録のあいだに `requestNmi()` が
    // 立てた控えは、次の記録の「実行前の状態」と最新の位置の状態に入る（戻れば控えも戻る）が、
    // このステップの変化ではないので、ここで 0 にする。
    after[PACKED_NMI_PENDING] = 0;
    return buildStepResult(scratch, after, 0);
  }

  /**
   * `position` へ着いたステップ（`position` 番目の記録）の、実行前の状態とアクセスの記録。
   * 連続実行が、記録をなぞって進むあいだも Watchpoint を照合するために使う（オブジェクトを作らない）。
   *
   * 返すのは履歴の中の使い回しの領域で、次に `traceAt` か `resultAt` を呼ぶまでのあいだだけ使える。
   * 書き換えてはならない。
   *
   * @returns 位置 0（着いたステップの記録が無い）と、1〜`length` の整数でない位置では undefined。
   */
  traceAt(position: number): StepTrace | undefined {
    if (!Number.isInteger(position) || position < 1 || position > this.count) {
      return undefined;
    }
    const slot = this.slotOf(position - 1);
    const scratch = this.scratch;

    const stateBase = slot * PACKED_STATE_LENGTH;
    for (let index = 0; index < PACKED_STATE_LENGTH; index++) {
      scratch.before[index] = this.states[stateBase + index] ?? 0;
    }
    const accessBase = slot * MAX_STEP_ACCESSES;
    const accessCount = this.accessCount[slot] ?? 0;
    for (let index = 0; index < accessCount; index++) {
      scratch.accessKind[index] = this.accessKind[accessBase + index] ?? 0;
      scratch.accessAddress[index] = this.accessAddress[accessBase + index] ?? 0;
      scratch.accessValue[index] = this.accessValue[accessBase + index] ?? 0;
      scratch.accessNewValue[index] = this.accessNewValue[accessBase + index] ?? 0;
    }
    scratch.accessCount = accessCount;
    const statusCode = this.statuses[slot];
    if (statusCode === STATUS_INTERRUPT_INT || statusCode === STATUS_INTERRUPT_NMI) {
      scratch.status = 'interrupt';
      scratch.interrupt = statusCode === STATUS_INTERRUPT_NMI ? 'NMI' : 'INT';
    } else {
      scratch.status = statusCode === STATUS_HALTED ? 'halted' : 'executed';
    }
    scratch.tStates = this.tStates[slot] ?? 0;
    return scratch;
  }

  // -------------------------------------------------------------------------
  // 中身
  // -------------------------------------------------------------------------

  /** 古い順で `index` 番目（0 始まり）の記録の、リングの中の場所。 */
  private slotOf(index: number): number {
    return (this.start + index) % this.capacity;
  }

  private attachListeners(listener: ((change: DeviceChange) => void) | undefined): void {
    for (const device of this.devices) {
      device.changeListener = listener;
    }
  }

  /** デバイスから届いた変化を、命令の記録か、いちばん新しい記録の後ろに付ける。 */
  private handleDeviceChange(change: DeviceChange): void {
    if (this.inStep) {
      this.pending.push(change);
      return;
    }

    // 命令の実行の外で届いた変化は、人の入力。
    // 過去の位置で入った場合、そこから先の記録は「この入力が無かった場合」のものなので、捨てる。
    if (this.cursor < this.count) {
      this.truncate();
    }
    if (this.count === 0) {
      // 付ける先の記録が無い。これより前へは戻れないので、記録しなくてよい。
      return;
    }
    const slot = this.slotOf(this.count - 1);
    const changes = this.deviceChanges[slot];
    if (changes === undefined) {
      this.deviceChanges[slot] = [change];
    } else {
      changes.push(change);
    }
  }

  /** 今の位置より先の記録を捨てる（今の位置が最新になる）。 */
  private truncate(): void {
    for (let index = this.cursor; index < this.count; index++) {
      this.deviceChanges[this.slotOf(index)] = undefined;
    }
    this.count = this.cursor;
  }

  /** CPU が直前に実行した 1 命令を、記録の末尾に足す。 */
  private append(): void {
    const trace = this.cpu.lastTrace;
    if (trace === undefined) {
      return;
    }

    if (this.count === this.capacity) {
      // いっぱい: いちばん古い記録を捨て、その場所を使う。
      this.start = (this.start + 1) % this.capacity;
      this.count--;
    }
    const slot = this.slotOf(this.count);

    // 1 命令ごとに通る場所なので、配列と定数はループの外で 1 度だけ取り出す。
    const states = this.states;
    const before = trace.before;
    const stateLength = before.length;
    const stateBase = slot * stateLength;
    for (let index = 0; index < stateLength; index++) {
      states[stateBase + index] = before[index] ?? 0;
    }
    const accessBase = slot * trace.accessKind.length;
    const accessCount = trace.accessCount;
    for (let index = 0; index < accessCount; index++) {
      this.accessKind[accessBase + index] = trace.accessKind[index] ?? 0;
      this.accessAddress[accessBase + index] = trace.accessAddress[index] ?? 0;
      this.accessValue[accessBase + index] = trace.accessValue[index] ?? 0;
      this.accessNewValue[accessBase + index] = trace.accessNewValue[index] ?? 0;
    }
    this.accessCount[slot] = accessCount;
    this.statuses[slot] = statusCodeOf(trace);
    this.tStates[slot] = trace.tStates;

    if (this.pending.length > 0) {
      this.deviceChanges[slot] = this.pending;
      this.pending = [];
    } else {
      this.deviceChanges[slot] = undefined;
    }

    this.count++;
    this.cursor = this.count;
  }

  /** `slot` の記録を戻す（メモリ・デバイス・累計。CPU の状態は `restoreCpu` が入れる）。 */
  private undoRecord(slot: number): void {
    this.stepTotal--;
    this.tStateTotal -= this.tStates[slot] ?? 0;

    const changes = this.deviceChanges[slot];
    if (changes !== undefined) {
      for (let index = changes.length - 1; index >= 0; index--) {
        changes[index]?.undo();
      }
    }

    const base = slot * MAX_STEP_ACCESSES;
    for (let index = (this.accessCount[slot] ?? 0) - 1; index >= 0; index--) {
      if (this.accessKind[base + index] === ACCESS_WRITE) {
        this.writeMemory(this.accessAddress[base + index] ?? 0, this.accessValue[base + index] ?? 0);
      }
    }
  }

  /** `slot` の記録をやり直す（メモリ・デバイス・累計）。 */
  private redoRecord(slot: number): void {
    this.stepTotal++;
    this.tStateTotal += this.tStates[slot] ?? 0;

    const base = slot * MAX_STEP_ACCESSES;
    const accessCount = this.accessCount[slot] ?? 0;
    for (let index = 0; index < accessCount; index++) {
      if (this.accessKind[base + index] === ACCESS_WRITE) {
        this.writeMemory(
          this.accessAddress[base + index] ?? 0,
          this.accessNewValue[base + index] ?? 0,
        );
      }
    }

    const changes = this.deviceChanges[slot];
    if (changes !== undefined) {
      for (const change of changes) {
        change.redo();
      }
    }
  }

  /**
   * 記録にある「書けた書き込み」の番地へ書く。
   *
   * @throws 書けなかった場合。記録したときは書けた番地なので、履歴の外でメモリの構成が
   *         変わったことになる。
   */
  private writeMemory(address: number, value: number): void {
    const status = this.memory.write(address, value);
    if (status !== 'written') {
      throw new Error(
        `History is out of sync with memory: write to 0x${address.toString(16).toUpperCase().padStart(4, '0')} was ${status}`,
      );
    }
  }

  /** CPU の状態を、今の位置のものにする。 */
  private restoreCpu(): void {
    if (this.cursor < this.count) {
      this.cpu.loadPackedState(this.states, this.slotOf(this.cursor) * PACKED_STATE_LENGTH);
    } else {
      this.cpu.loadPackedState(this.latestState, 0);
    }
  }

  /**
   * 記録を当てている途中で例外が出たときの後始末。
   *
   * ボードが記録と食い違ったままになるので、履歴を消す。CPU の状態は、当て終えてから入れるので、
   * 移る前の位置のまま。累計も、それに合わせて移る前の値に戻す（当てた記録のぶんだけ動いている）。
   * 当てている最中にデバイスが変化を届けることは無い（`DeviceChange` の決まり）。
   */
  private abandon(stepTotal: number, tStateTotal: number): void {
    this.stepTotal = stepTotal;
    this.tStateTotal = tStateTotal;
    this.clear();
  }
}
