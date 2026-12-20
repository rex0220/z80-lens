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

import type { MappedMemoryInternal } from '../bus/mapped-memory';
import type { MemoryBus, MemoryWriteStatus } from '../bus/types';
import { CPU_STATE_KEYS, PACKED_STATE_LENGTH } from '../cpu/state';
import type { StepResult } from '../cpu/step-result';
import {
  ACCESS_IO_IN,
  ACCESS_IO_OUT,
  ACCESS_READ,
  ACCESS_WRITE,
  ACCESS_WRITE_UNMAPPED,
  MAX_STEP_ACCESSES,
  StepTrace,
  buildStepResult,
} from '../cpu/step-trace';
import type { Z80Cpu, Z80CpuInternal } from '../cpu/z80';
import { describeValue } from '../describe-value';
import type { Device, DeviceChange, DeviceInternal } from '../devices/device';
import { OPEN_GATE } from '../gate';
import type { BoardGate, GateControl, Gated } from '../gate';
import { checkHistoryQuery, registerFieldOf } from './search';
import type { HistoryQuery, RegisterField } from './search';

/** 詰めた状態（`packState` の形）の中での、`nmiPending` と `PC` の位置。 */
const PACKED_NMI_PENDING = CPU_STATE_KEYS.indexOf('nmiPending');
const PACKED_PC = CPU_STATE_KEYS.indexOf('PC');

/** 履歴に持つ命令数の既定値（要件 5.1 の「5,000〜10,000 ステップ」の上限）。 */
export const DEFAULT_HISTORY_CAPACITY = 10_000;

export interface HistoryOptions {
  /** 持つ命令数の上限。既定は 10,000。越えたら古い記録から捨てる。 */
  capacity?: number;
}

/**
 * 履歴が、記録を当てるために使う道（メモリへの書き戻し、CPU の状態の入れ直し、変化の届け先）。
 *
 * 公開のコンストラクターで作った履歴は、部品の公開の入口を使う。`History.forBoard` で作った履歴は、
 * 部品の内部の道（門を見ない）を使う（docs/architecture.md S4a-3 (d)）。
 */
interface HistoryPaths {
  writeMemory(address: number, value: number): MemoryWriteStatus;
  loadCpuState(source: Uint16Array, offset: number): void;
  setListeners(listener: ((change: DeviceChange) => void) | undefined): void;
}

/**
 * 履歴の過去の位置で、ボードの状態を変える操作が来たときの扱い（docs/architecture.md S4a-3 (a)）。
 *
 * - `'truncate'`: そこから先の記録を捨て、今の位置を最新にする（標準モード・CP/M モード）
 * - `'forbid'`: 状態を変える前に拒否する（lrexos モード。巻き戻らない HostFS と食い違わないように）
 */
export type HistoryBranchPolicy = 'truncate' | 'forbid';

/**
 * 門が開いているときの `BoardGate.code` の値（`gate.ts` の `GATE_OPEN` と同じ。テストが確かめる）。
 * 1 命令ごとに比べるので、import した定数ではなく、このファイルの定数にする（S4a-9）。
 */
const GATE_OPEN_CODE = 0;

/** 履歴を動かす操作を止めておく理由（`History` の `holds` のビット）: ボードが、立て直しをしている間。 */
const HOLD_REBUILDING = 1;
/** 同じく: ボードのデバイスが、core の外のコード（HostFS のサービス）を呼んでいる間。 */
const HOLD_OUTSIDE_CALL = 2;

/**
 * 止めておく理由があるときの拒否（めったに通らない道。`History` の `assertIdle` から分けてある）。
 * 確かめる順は、立て直しの間 → 命令の実行中・記録を当てている途中 → 外のコードを呼んでいる間。
 */
function refuseHeld(entry: string, holds: number, stepping: boolean): never {
  if ((holds & HOLD_REBUILDING) !== 0) {
    throw new Error(`${entry} is not allowed while the board is being rebuilt`);
  }
  if (stepping) {
    throw new Error(`${entry} is not allowed while a step is in progress`);
  }
  throw new Error(`${entry} is not allowed while a HostFS command is in progress`);
}

/** `History.forBoard` に渡す、ボードの部品と、その内部の道。 */
export interface HistoryBoardParts {
  readonly cpu: Z80Cpu;
  readonly cpuInternal: Z80CpuInternal;
  readonly memory: MemoryBus;
  readonly memoryInternal: MappedMemoryInternal;
  /** 履歴が巻き戻すデバイスの、内部の道。 */
  readonly deviceInternals: readonly DeviceInternal[];
  /** ボードの門。 */
  readonly gate: BoardGate;
  /** 門の状態を変える操作。`'forbid'` の履歴が、位置に合わせて門を切り替える。 */
  readonly gateControl: GateControl;
  /** 分岐の扱い。 */
  readonly branchPolicy: HistoryBranchPolicy;
  /** 持つ命令数の上限。省くと、既定の値。 */
  readonly capacity?: number;
  /**
   * 新しい命令を実行する直前に、`frame.serial` を `mark.executedIn` へ写す（`'forbid'` の履歴だけ。記録の再生
   * では、写さない）。HostFS をつないだボードが、連続実行の呼び出しの中で、命令を実行したことを残すため
   * （docs/architecture.md S4a-21 の 1）。省くと、何もしない。
   */
  readonly executionStamp?: ExecutionStamp;
}

/** 新しい命令を実行したことを、写す先と、写す番号（`HistoryBoardParts.executionStamp`）。 */
export interface ExecutionStamp {
  readonly mark: { executedIn: number };
  readonly frame: { readonly serial: number };
}

/** 履歴の内部の道（門を見ない操作）。`History.forBoard` で作った側（`Board`）だけが持つ。 */
export interface HistoryInternal {
  /** 門を見ない `reset()`（ボードの Reset・プログラムの配置のとき）。 */
  reset(): void;
  /** 命令の実行中か、記録を当てている途中か（この間は、ボードの Reset も行わない）。 */
  isBusy(): boolean;
  /**
   * ボードの立て直し（Reset・プログラムの配置）の間の印を、立てる・下ろす。立っている間は、履歴を動かす
   * 公開の入口を、すべて断る（デバイスの初期化が呼ぶ、外のコードから、位置を動かされないように。
   * docs/architecture.md S4a-3 (e)）。内部の道（`reset()`）は、通る。
   */
  setRebuilding(active: boolean): void;
  /** 立て直しの間か。 */
  isRebuilding(): boolean;
  /**
   * ボードのデバイスが、core の外のコード（HostFS のサービス）を呼ぶ間の印を、立てる。立っている間は、
   * 履歴を動かす公開の入口を、すべて断る（利用者が、最新の位置でデバイスを直接操作したときに、サービスの
   * 中から、位置を動かされないように。docs/architecture.md S4a-8 (g)）。内部の道は、通る。
   */
  beginOutsideCall(): void;
  /** 上の印を、下ろす。 */
  endOutsideCall(): void;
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

  /** 記録を当てるために使う道。 */
  private paths: HistoryPaths;

  /** 履歴の消去と記録の切り替えが、行う前に確かめる門。単体で作った履歴では、いつも開いている。 */
  private gate: BoardGate = OPEN_GATE;

  /** 分岐を禁止するか（`'forbid'`）。`forBoard` で作った履歴だけが、真になる。 */
  private forbid = false;
  /** 門の状態を変える操作。`'forbid'` の履歴だけが持つ。 */
  private gateControl: GateControl | undefined = undefined;
  /** 記録を当てている途中か（`'forbid'` の履歴が、再入を断るために見る）。 */
  private replaying = false;
  /** 公開のコンストラクターで作ったままの履歴か（`forBoard` で作った履歴は、偽）。 */
  private plain = true;
  /**
   * 履歴を動かす操作を止めておく理由（`HOLD_REBUILDING`・`HOLD_OUTSIDE_CALL` のビットの和。無ければ 0）。
   * `forBoard` の内部の道が立てる。2 つを 1 つの値に持つのは、1 命令ごとに通る `assertIdle` の読み出しを
   * 増やさないため（別々の印にすると、lrexos モードの、記録を切った連続実行が約 6% 遅くなった。
   * docs/architecture.md S4a-9 のステップ 4）。
   */
  private holds = 0;
  /**
   * `forBoard` で作った履歴の、状態を変える公開の入口と、`resultAt`・`traceAt`（履歴の中の領域に書き
   * ながら読む）の中身（本物のインスタンスを閉じ込めた関数の組）。
   * 公開のコンストラクターで作った履歴では、undefined。`forBoard` で作った履歴の公開の入口は、受け手
   * （`this`）を使わず、この関数で動かす（`Proxy` で包んで呼ばれても、位置と門を確かめた後に、受け手を
   * 通して呼び出し元のコードが動くことが無い。docs/architecture.md S4a-3 (c) の「本物のインスタンスで
   * 動かす」）。
   */
  private entries:
    | Pick<
        History,
        | 'setRecording'
        | 'reset'
        | 'clear'
        | 'advance'
        | 'stepBack'
        | 'stepForward'
        | 'seek'
        | 'resultAt'
        | 'traceAt'
      >
    | undefined = undefined;
  /**
   * 記録を当てている途中に、最後の守りが投げた例外（`'forbid'` だけ）。当てている `DeviceChange` が
   * 例外を握りつぶしても、当てる側が、失敗として扱えるようにする。
   */
  private breach: Error | undefined = undefined;
  /**
   * 命令を 1 つ実行する道。`'forbid'` の履歴は、CPU の内部の道（公開の `advance()` は、固定して
   * あるので使えない）。ほかは、公開の `advance()`。
   */
  private runCpu: () => number;
  /** 新しい命令を実行する直前に、番号を写す先（`'forbid'` の履歴で、渡されたときだけ。S4a-21 の 1）。 */
  private executionStamp: ExecutionStamp | undefined = undefined;

  /**
   * @throws `capacity` が 1 以上の整数でない場合。
   */
  constructor(
    private readonly cpu: Z80Cpu,
    memory: MemoryBus,
    devices: readonly Device<unknown>[],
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
    this.paths = {
      writeMemory: (address, value) => memory.write(address, value),
      loadCpuState: (source, offset) => {
        cpu.loadPackedState(source, offset);
      },
      setListeners: (listener) => {
        for (const device of devices) {
          device.changeListener = listener;
        }
      },
    };
    this.paths.setListeners(this.listener);
    this.runCpu = () => cpu.advance();
  }

  /**
   * ボードの履歴と、その内部の道を作る（ボードの組み立て用）。
   *
   * 記録を当てるときに、部品の内部の道（門を見ない）を使う。公開の `clear()`・`reset()`・
   * `setRecording()` は、`gate` が開いていなければ、何も変えずに例外を投げる。
   *
   * @throws `capacity` が 1 以上の整数でない場合。
   */
  static forBoard(parts: HistoryBoardParts): Gated<History, HistoryInternal> {
    const capacity = parts.capacity;
    // 公開のコンストラクターには、デバイスを渡さない（届け先は、すぐ下で、内部の道で入れる）。
    const history = new History(
      parts.cpu,
      parts.memory,
      [],
      capacity === undefined ? {} : { capacity },
    );
    const { cpuInternal, memoryInternal, deviceInternals } = parts;
    history.plain = false;
    history.entries = {
      setRecording: (recording) => {
        history.setRecordingNow(recording);
      },
      reset: () => {
        history.resetNow();
      },
      clear: () => {
        history.clearNow();
      },
      advance: () => history.advanceGuarded(),
      stepBack: () => history.stepBackNow(),
      stepForward: () => history.stepForwardNow(),
      seek: (position) => {
        history.seekNow(position);
      },
      resultAt: (position) => history.resultAtNow(position),
      traceAt: (position) => history.traceAtNow(position),
    };
    history.gate = parts.gate;
    history.paths = {
      writeMemory: (address, value) => memoryInternal.write(address, value),
      loadCpuState: (source, offset) => {
        cpuInternal.loadPackedState(source, offset);
      },
      setListeners: (listener) => {
        for (const device of deviceInternals) {
          device.setChangeListener(listener);
        }
      },
    };
    history.paths.setListeners(history.listener);
    if (parts.branchPolicy === 'forbid') {
      history.forbid = true;
      history.gateControl = parts.gateControl;
      // 届け先を、この履歴に固定する（外からの代入も、別の履歴を作って渡すことも、届け先を変えない）。
      for (const device of deviceInternals) {
        device.lockChangeListener();
      }
      // 命令を実行できるのを、この履歴だけにする（CPU の公開の `step()`・`advance()` を固定する）。
      // 命令の途中の例外と、実行中の印を、履歴が 1 か所で見るため。
      history.runCpu = cpuInternal.advance;
      history.executionStamp = parts.executionStamp;
      cpuInternal.lockExecution();
    } else if (parts.branchPolicy !== 'truncate') {
      throw new RangeError(`Unknown history branch policy: ${describeValue(parts.branchPolicy)}`);
    }
    return {
      part: history,
      internal: {
        reset: () => {
          history.resetRecords();
        },
        isBusy: () => history.inStep || history.replaying,
        setRebuilding: (active) => {
          history.holds = active ? history.holds | HOLD_REBUILDING : history.holds & ~HOLD_REBUILDING;
        },
        isRebuilding: () => (history.holds & HOLD_REBUILDING) !== 0,
        beginOutsideCall: () => {
          history.holds |= HOLD_OUTSIDE_CALL;
        },
        endOutsideCall: () => {
          history.holds &= ~HOLD_OUTSIDE_CALL;
        },
      },
    };
  }

  /** 分岐の扱い。公開のコンストラクターで作った履歴は、`'truncate'`。 */
  get branchPolicy(): HistoryBranchPolicy {
    return this.forbid ? 'forbid' : 'truncate';
  }

  /**
   * `'forbid'` の履歴で、命令の実行中、記録を当てている途中、ボードの立て直しの間、ボードのデバイスが
   * 外のコードを呼んでいる間に、履歴を動かす操作を断る（デバイスや、その先のサービスの中から、位置を
   * 動かされないようにする）。
   */
  private assertIdle(entry: string): void {
    if (!this.forbid) {
      return;
    }
    const holds = this.holds;
    const stepping = this.inStep || this.replaying;
    if (holds !== 0) {
      refuseHeld(entry, holds, stepping);
    }
    if (stepping) {
      throw new Error(`${entry} is not allowed while a step is in progress`);
    }
  }

  /** 門を「Reset が要る」にする（`'forbid'` だけ。記録の無い状態から、新しく実行させない）。 */
  private requireReset(): void {
    this.gateControl?.set('reset-required');
  }

  /**
   * 最新の位置を離れるときに、門を「過去位置」にする（`'forbid'` だけ）。
   * 開いているときだけ（「Reset が要る」を、位置の移動で上書きしない）。
   */
  private closeForPast(): void {
    if (this.forbid && this.gate.code === GATE_OPEN_CODE) {
      this.gateControl?.set('past');
    }
  }

  /**
   * 最新の位置に着いたときに、門を「開」にする（`'forbid'` だけ）。
   * 「過去位置」のときだけ（「Reset が要る」は、ボードの立て直しでしか開かない）。
   */
  private reopenAtLatest(): void {
    if (this.forbid && this.cursor === this.count && this.gate.state === 'past') {
      this.gateControl?.set('open');
    }
  }

  /**
   * 履歴の中の後始末で、記録を捨てる。
   *
   * 公開のコンストラクターで作った履歴は、Stage 4a の前と同じに、公開の `clear()` を呼ぶ
   * （`clear()` を差し替えた・継承したコードから見える呼び出しを、変えないため）。
   * `forBoard` で作った履歴は、門を見ない `discard()`。
   */
  private drop(): void {
    if (this.plain) {
      this.clear();
    } else {
      this.discard();
    }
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
    const entries = this.entries;
    if (entries !== undefined) {
      entries.setRecording(recording);
      return;
    }
    this.setRecordingNow(recording);
  }

  /** `setRecording` の中身（受け手は、単体で作った履歴か、門に従う履歴の本物のインスタンス）。 */
  private setRecordingNow(recording: boolean): void {
    // 拒否は、操作の種類で決める（今と同じ設定でも、門が閉じていれば断る）。
    this.assertIdle('History.setRecording');
    this.gate.assertOpen('History.setRecording');
    if (recording === this.isRecording) {
      return;
    }
    this.isRecording = recording;
    this.drop();
    this.paths.setListeners(recording ? this.listener : undefined);
  }

  /**
   * 持っている記録をすべて捨て、累計を 0 に戻す（ボードの Reset・プログラムの配置のとき）。
   * 記録するかどうかの設定は変えない。
   */
  reset(): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.reset();
      return;
    }
    this.resetNow();
  }

  /** `reset` の中身（受け手は、単体で作った履歴か、門に従う履歴の本物のインスタンス）。 */
  private resetNow(): void {
    this.assertIdle('History.reset');
    this.gate.assertOpen('History.reset');
    this.resetRecords();
  }

  private resetRecords(): void {
    this.drop();
    this.stepTotal = 0;
    this.tStateTotal = 0;
  }

  /**
   * 持っている記録をすべて捨てる。ボードの状態と累計は変えない（今の状態が新しい出発点になる）。
   */
  clear(): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.clear();
      return;
    }
    this.clearNow();
  }

  /** `clear` の中身（受け手は、単体で作った履歴か、門に従う履歴の本物のインスタンス）。 */
  private clearNow(): void {
    this.assertIdle('History.clear');
    this.gate.assertOpen('History.clear');
    this.discard();
  }

  /** 記録を捨てる（門を見ない。公開の `clear()` と、履歴の中の後始末が使う）。 */
  private discard(): void {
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
    // `forBoard` で作った履歴は、本物のインスタンスで動かす（位置と門を確かめた後で、受け手を通して、
    // 呼び出し元のコードが動かないように）。
    const entries = this.entries;
    if (entries !== undefined) {
      return entries.advance();
    }
    // ここから下は、公開のコンストラクターで作った履歴（`'truncate'`）。Stage 4a の前と同じ動きで、
    // 受け手も、呼ぶメソッドも、前のまま。1 命令ごとに通るので、記録を切っているときの道（最新の位置で、
    // 実行するだけ）を、ここに置く。残りは `advancePlain`（この分け方は、速さを測って選んだ。
    // docs/architecture.md S4a-11）。
    if (this.cursor >= this.count && !this.isRecording) {
      const consumed = this.cpu.advance();
      if (consumed > 0) {
        this.stepTotal++;
        this.tStateTotal += consumed;
      }
      return consumed;
    }
    return this.advancePlain();
  }

  /**
   * 公開のコンストラクターで作った履歴の `advance` の残り: 過去の位置なら、次の記録を当てる。
   * 最新の位置で、記録しているなら、実行して、記録を足す。
   */
  private advancePlain(): number {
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

  /**
   * `forBoard` で作った履歴の `advance()`。`'forbid'` は、再入の拒否、門の切り替え、Reset が要る間の
   * 拒否、例外のときの「Reset が要る」を行う。
   */
  private advanceGuarded(): number {
    const forbid = this.forbid;
    if (forbid) {
      this.assertIdle('History.advance');
    }
    if (this.cursor < this.count) {
      // 連続実行が過去の位置から進むときに、1 命令ごとに通る。関数を作って渡す形にしない。
      const slot = this.slotOf(this.cursor);
      const stepTotal = this.stepTotal;
      const tStateTotal = this.tStateTotal;
      this.replaying = true;
      try {
        this.redoRecord(slot);
        this.cursor++;
        this.restoreCpu();
      } catch (error) {
        this.abandon(stepTotal, tStateTotal);
        throw error;
      } finally {
        this.replaying = false;
        this.breach = undefined;
      }
      if (forbid) {
        // 最後の記録を当て終え、CPU の状態を入れ終えていたら、ここで初めて、門を開く。
        this.reopenAtLatest();
      }
      return this.tStates[slot] ?? 0;
    }
    // ここから下は、新しい実行。`'forbid'` では、門が開いているときだけ（Reset が要る間は、拒否する）。
    if (forbid && this.gate.code !== GATE_OPEN_CODE) {
      this.gate.assertOpen('History.advance');
    }
    if (!this.isRecording) {
      // `forBoard` で作った `'truncate'` の履歴は、CPU の公開の `advance()` を呼ぶだけ（try を置かない）。
      const consumed = forbid ? this.advanceUnrecorded() : this.cpu.advance();
      if (consumed > 0) {
        this.stepTotal++;
        this.tStateTotal += consumed;
      }
      return consumed;
    }

    this.inStep = true;
    let consumed = 0;
    try {
      consumed = forbid ? this.runForbid() : this.cpu.advance();
    } catch (error) {
      this.drop();
      this.requireReset();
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

  /**
   * `'forbid'` の新しい命令を 1 つ実行する。HostFS をつないだボードでは、その前に、今の連続実行の呼び出しの
   * 枠の番号を、ボードの印へ写す（docs/architecture.md S4a-21 の 1）。1 命令ごとに通る `advanceGuarded` は、
   * 大きくしない（大きくすると、`'forbid'` の履歴の、記録を切った連続実行が、1 割ほど遅くなった）。
   */
  private runForbid(): number {
    const stamp = this.executionStamp;
    if (stamp !== undefined) {
      stamp.mark.executedIn = stamp.frame.serial;
    }
    return this.runCpu();
  }

  /**
   * 記録を切っているときの、`'forbid'` の 1 命令。実行中の印を立て（再入を断るため）、途中で例外が
   * 出たら、門を「Reset が要る」にする（命令が途中まで進んだ状態から、続けて実行させない）。
   */
  private advanceUnrecorded(): number {
    this.inStep = true;
    try {
      return this.runForbid();
    } catch (error) {
      this.requireReset();
      throw error;
    } finally {
      this.inStep = false;
    }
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
    const entries = this.entries;
    return entries === undefined ? this.stepBackNow() : entries.stepBack();
  }

  /** `stepBack` の中身（受け手は、単体で作った履歴か、門に従う履歴の本物のインスタンス）。 */
  private stepBackNow(): boolean {
    this.assertIdle('History.stepBack');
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
    const entries = this.entries;
    return entries === undefined ? this.stepForwardNow() : entries.stepForward();
  }

  /** `stepForward` の中身（受け手は、単体で作った履歴か、門に従う履歴の本物のインスタンス）。 */
  private stepForwardNow(): boolean {
    this.assertIdle('History.stepForward');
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
    const entries = this.entries;
    if (entries !== undefined) {
      entries.seek(position);
      return;
    }
    this.seekNow(position);
  }

  /** `seek` の中身（受け手は、単体で作った履歴か、門に従う履歴の本物のインスタンス）。 */
  private seekNow(position: number): void {
    if (!Number.isInteger(position) || position < 0 || position > this.count) {
      throw new RangeError(`History position must be an integer in 0-${this.count}: ${position}`);
    }
    // 再入は、動かない移動（同じ位置）でも、操作の種類で断る。
    this.assertIdle('History.seek');
    if (position === this.cursor) {
      return;
    }
    if (this.cursor === this.count) {
      // 最新の位置を離れる。最後の記録の「実行後の状態」は、ここにしか無い。
      this.cpu.savePackedState(this.latestState, 0);
      // 最初の記録を戻す前に、門を閉じる（`'forbid'` だけ）。
      this.closeForPast();
    }
    const stepTotal = this.stepTotal;
    const tStateTotal = this.tStateTotal;
    this.replaying = true;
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
    } finally {
      this.replaying = false;
      this.breach = undefined;
    }
    // 最後の記録を当て終え、CPU の状態を入れ終えた。最新の位置なら、ここで初めて、門を開く。
    this.reopenAtLatest();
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
    // `forBoard` で作った履歴は、本物のインスタンスで動かす（位置を確かめた後で、受け手を通して、
    // 呼び出し元のコードが位置を動かすと、読んだ中身が、別の位置のものになる）。
    const entries = this.entries;
    return entries === undefined ? this.resultAtNow(position) : entries.resultAt(position);
  }

  /** `resultAt` の中身（受け手は、公開のコンストラクターで作った履歴か、`forBoard` の履歴の本物）。 */
  private resultAtNow(position: number): StepResult | undefined {
    const scratch = this.traceAt(position);
    if (scratch === undefined) {
      return undefined;
    }

    // 実行後の状態は、次の記録の「実行前の状態」。最後の記録だけは、最新の位置の状態。
    const after = this.resultAfter;
    if (position < this.count) {
      const afterBase = this.slotOf(position) * PACKED_STATE_LENGTH;
      after.set(this.states.subarray(afterBase, afterBase + PACKED_STATE_LENGTH));
    } else if (this.cursor === this.count) {
      // 最新の位置にいる。CPU の今の状態を、結果を作るための領域へ、じかに写す。最新の位置へ戻るための
      // 控え（`latestState`）には、書かない（読み出しが、履歴を戻すための中身を変えないように。
      // 控えを書くのは、最新の位置を離れるときの `seek` だけ）。
      this.cpu.savePackedState(after, 0);
    } else {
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
    // `forBoard` で作った履歴は、本物のインスタンスで動かす（使い回しの領域を埋めている途中に、受け手を
    // 通して、呼び出し元のコードが別の読み出しを行うと、2 つの記録が混ざる）。
    const entries = this.entries;
    return entries === undefined ? this.traceAtNow(position) : entries.traceAt(position);
  }

  /** `traceAt` の中身（受け手は、公開のコンストラクターで作った履歴か、`forBoard` の履歴の本物）。 */
  private traceAtNow(position: number): StepTrace | undefined {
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
  // 検索
  // -------------------------------------------------------------------------

  /**
   * 今の位置から `direction` の向きに、`query` に当たるステップを探し、そのステップを実行した直後の
   * 位置（ステップが `q` 番目の記録なら `q`）を返す。位置は動かさない（移すのは呼ぶ側）。
   *
   * - `'backward'`: 位置 `position - 1` から 1 へ。`'forward'`: 位置 `position + 1` から `length` へ。
   *   今の位置そのものは見ないので、続けて呼べば、当たる位置を順にたどれる
   * - 当たりの決まりは `HistoryQuery` の説明。レジスタの「後の値」は、次の記録の実行前の状態
   *   （最後の記録なら、最新の位置の状態）
   *
   * @returns 当たった位置。無ければ、または記録を切っている・履歴が空なら undefined。
   * @throws `query` の番地・ポートが範囲外、`start > end`、種類が不正、`direction` が不正な場合
   *         （RangeError。記録を切っていても、条件は検査する）。
   */
  find(query: HistoryQuery, direction: 'backward' | 'forward'): number | undefined {
    const checked = checkHistoryQuery(query);
    if (direction !== 'backward' && direction !== 'forward') {
      throw new RangeError(`History search direction must be backward or forward: ${describeValue(direction)}`);
    }
    if (!this.isRecording || this.count === 0) {
      return undefined;
    }
    const matches = this.matcherOf(checked);
    if (direction === 'backward') {
      for (let position = this.cursor - 1; position >= 1; position--) {
        if (matches(position)) {
          return position;
        }
      }
    } else {
      for (let position = this.cursor + 1; position <= this.count; position++) {
        if (matches(position)) {
          return position;
        }
      }
    }
    return undefined;
  }

  /** 位置（1〜`length`）へ着いたステップが、条件に当たるかを調べる関数。検索 1 回に 1 つ作る。 */
  private matcherOf(query: HistoryQuery): (position: number) => boolean {
    switch (query.kind) {
      case 'pc': {
        const address = query.address;
        return (position) => {
          const slot = this.slotOf(position - 1);
          return (
            this.statuses[slot] === STATUS_EXECUTED &&
            this.states[slot * PACKED_STATE_LENGTH + PACKED_PC] === address
          );
        };
      }
      case 'memory':
        // 書き込みの 3 種類（書けた・ROM・割り当て無し）は、種類の番号が続いている。
        return query.access === 'read'
          ? this.accessMatcher(ACCESS_READ, ACCESS_READ, query.start, query.end)
          : this.accessMatcher(ACCESS_WRITE, ACCESS_WRITE_UNMAPPED, query.start, query.end);
      case 'io': {
        const kind = query.direction === 'in' ? ACCESS_IO_IN : ACCESS_IO_OUT;
        return this.accessMatcher(kind, kind, query.port, query.port);
      }
      case 'interrupt': {
        const acceptsInt = query.interrupt !== 'NMI';
        const acceptsNmi = query.interrupt !== 'INT';
        return (position) => {
          const status = this.statuses[this.slotOf(position - 1)];
          return (
            (acceptsInt && status === STATUS_INTERRUPT_INT) ||
            (acceptsNmi && status === STATUS_INTERRUPT_NMI)
          );
        };
      }
      case 'register':
        return this.registerMatcher(registerFieldOf(query.target));
    }
  }

  /** 種類が `firstKind`〜`lastKind` で、番地（ポート）が `start`〜`end` のアクセスを持つか。 */
  private accessMatcher(
    firstKind: number,
    lastKind: number,
    start: number,
    end: number,
  ): (position: number) => boolean {
    return (position) => {
      const slot = this.slotOf(position - 1);
      const base = slot * MAX_STEP_ACCESSES;
      const count = this.accessCount[slot] ?? 0;
      for (let index = 0; index < count; index++) {
        const kind = this.accessKind[base + index] ?? -1;
        const address = this.accessAddress[base + index] ?? -1;
        if (kind >= firstKind && kind <= lastKind && address >= start && address <= end) {
          return true;
        }
      }
      return false;
    };
  }

  /**
   * ステップの前と後で、レジスタ（`field` の場所の `mask` のビット）が変わったか。
   *
   * 最後の記録の「後」は、最新の位置の状態で、最新の位置を離れるときに `latestState` へ控えてある。
   * 最新の位置にいるあいだは、最後の記録を見ない（後ろ向きは今の位置を飛ばし、前向きは見るものが無い）。
   */
  private registerMatcher(field: RegisterField): (position: number) => boolean {
    const { indexes, mask } = field;
    return (position) => {
      const before = this.slotOf(position - 1) * PACKED_STATE_LENGTH;
      const afterStates = position < this.count ? this.states : this.latestState;
      const after = position < this.count ? this.slotOf(position) * PACKED_STATE_LENGTH : 0;
      for (const index of indexes) {
        if ((((this.states[before + index] ?? 0) ^ (afterStates[after + index] ?? 0)) & mask) !== 0) {
          return true;
        }
      }
      return false;
    };
  }

  // -------------------------------------------------------------------------
  // 中身
  // -------------------------------------------------------------------------

  /** 古い順で `index` 番目（0 始まり）の記録の、リングの中の場所。 */
  private slotOf(index: number): number {
    return (this.start + index) % this.capacity;
  }

  /** デバイスから届いた変化を、命令の記録か、いちばん新しい記録の後ろに付ける。 */
  private handleDeviceChange(change: DeviceChange): void {
    if (this.inStep) {
      this.pending.push(change);
      return;
    }

    // 命令の実行の外で届いた変化は、人の入力。
    if (this.forbid && this.gate.code !== GATE_OPEN_CODE) {
      // 最後の守り: `'forbid'` では、門が閉じている間の入力は、デバイスの入口が拒否している。
      // ここに届いたのは、門を確かめ忘れたデバイスがあるということ。変化を戻して、知らせる。
      let failure: unknown;
      let undone = false;
      try {
        change.undo();
        undone = true;
      } catch (error) {
        failure = error;
      }
      if (!undone) {
        // 戻せなかった。デバイスが、記録と食い違ったままになるので、履歴を捨て、Reset まで実行させない。
        this.discard();
        this.requireReset();
      }
      const breach = new Error(
        'History: a device changed its state while the board gate was closed',
        undone ? undefined : { cause: failure },
      );
      if (this.replaying) {
        // 記録を当てている途中。当てている `DeviceChange` が、この例外を握りつぶしても、
        // 当てる側（`undoRecord`・`redoRecord`）が、失敗として投げ直す。
        this.breach = breach;
      }
      throw breach;
    }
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
      this.assertNoBreach();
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
      this.assertNoBreach();
    }
  }

  /**
   * 記録のデバイスの変化を当てた後に、当てている途中で最後の守りが働いていなかったかを確かめる。
   * 働いていたら、その例外を投げ直す（当てている側の後始末 `abandon` が、履歴を捨て、門を
   * 「Reset が要る」にする）。`'truncate'` の履歴では、`breach` は、いつも undefined。
   */
  private assertNoBreach(): void {
    const breach = this.breach;
    if (breach !== undefined) {
      throw breach;
    }
  }

  /**
   * 記録にある「書けた書き込み」の番地へ書く。
   *
   * @throws 書けなかった場合。記録したときは書けた番地なので、履歴の外でメモリの構成が
   *         変わったことになる。
   */
  private writeMemory(address: number, value: number): void {
    const status = this.paths.writeMemory(address, value);
    if (status !== 'written') {
      throw new Error(
        `History is out of sync with memory: write to 0x${address.toString(16).toUpperCase().padStart(4, '0')} was ${status}`,
      );
    }
  }

  /** CPU の状態を、今の位置のものにする。 */
  private restoreCpu(): void {
    if (this.cursor < this.count) {
      this.paths.loadCpuState(this.states, this.slotOf(this.cursor) * PACKED_STATE_LENGTH);
    } else {
      this.paths.loadCpuState(this.latestState, 0);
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
    this.drop();
    // `'forbid'` は、Reset まで、新しく実行させない（記録の無い状態から、新しく実行しない）。
    this.requireReset();
  }
}
