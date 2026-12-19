// 仮想ワンボードマイコン: メモリ・I/O・デバイス・CPU を結線したもの。
//
// UI もテストもサンプルも、この同じ組み立てを使う。

import { MappedMemory } from '../bus/mapped-memory';
import type { MemoryRegion } from '../bus/mapped-memory';
import { PortIOBus } from '../bus/port-io-bus';
import { MEMORY_SIZE } from '../bus/types';
import type { InterruptSource } from '../bus/types';
import type { CpuState } from '../cpu/state';
import type { StepResult } from '../cpu/step-result';
import type { StepTrace } from '../cpu/step-trace';
import { Z80Cpu } from '../cpu/z80';
import { describeValue } from '../describe-value';
import type { Device, DeviceInternal } from '../devices/device';
import { DipSwitch } from '../devices/dip-switch';
import { DiskController } from '../devices/disk-controller';
import { KeyInput } from '../devices/key-input';
import { LedArray } from '../devices/led-array';
import { SevenSegmentDisplay } from '../devices/seven-segment-display';
import { Uart } from '../devices/uart';
import { BoardGate } from '../gate';
import type { GateControl, GateState, Gated } from '../gate';
import { History } from '../history/history';
import type { HistoryBranchPolicy } from '../history/history';

/** ボードのメモリマップ（固定）: ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF。 */
export const STANDARD_MEMORY_MAP: readonly MemoryRegion[] = Object.freeze([
  Object.freeze({ start: 0x0000, size: 0x4000, kind: 'rom', name: 'ROM' } as const),
  Object.freeze({ start: 0x4000, size: 0xC000, kind: 'ram', name: 'RAM' } as const),
]);

/** CP/M モードのメモリマップ（固定）: 全 64 KB が RAM（書き込み保護は無い。Stage 3b）。 */
export const CPM_MEMORY_MAP: readonly MemoryRegion[] = Object.freeze([
  Object.freeze({ start: 0x0000, size: 0x10000, kind: 'ram', name: 'RAM' } as const),
]);

/** lrexos モードのメモリマップ（固定）: 全 64 KB が RAM（書き込み保護は無い。Stage 4a）。 */
export const LREXOS_MEMORY_MAP: readonly MemoryRegion[] = Object.freeze([
  Object.freeze({ start: 0x0000, size: 0x10000, kind: 'ram', name: 'RAM' } as const),
]);

/**
 * ボードのモード。作るときに選び、後から変えない（切り替えは、ボードを作り直す）。
 *
 * - `'standard'`: ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF。キー入力（0x20）と画面（VRAM）がある。既定
 * - `'cpm'`: 全 64 KB が RAM。仮想ディスク（0x30〜0x34）がある。キー入力はつながない（Stage 3b）
 * - `'lrexos'`: 全 64 KB が RAM。ディスクもキー入力もつながない。履歴の分岐を禁止する（Stage 4a。
 *   画面からは、まだ選べない。HostFS のデバイスは、Stage 4a のステップ 4 でつなぐ）
 */
export type BoardMode = 'standard' | 'cpm' | 'lrexos';

/** モードのメモリマップ。 */
export function memoryMapOf(mode: BoardMode): readonly MemoryRegion[] {
  switch (mode) {
    case 'cpm':
      return CPM_MEMORY_MAP;
    case 'lrexos':
      return LREXOS_MEMORY_MAP;
    default:
      return STANDARD_MEMORY_MAP;
  }
}

/**
 * モードの、履歴の分岐の扱い。モードから決まり、ボードを作る側は選べない
 * （docs/architecture.md S4a-3 (a)）。
 */
export function branchPolicyOf(mode: BoardMode): HistoryBranchPolicy {
  return mode === 'lrexos' ? 'forbid' : 'truncate';
}

export interface BoardOptions {
  /** ボードのモード。既定は `'standard'`。 */
  mode?: BoardMode;
  /** 履歴に持つ命令数の上限。既定は 10,000。 */
  historyCapacity?: number;
}

/**
 * INT を受け付けたときにデータバスに載る値（固定）。
 *
 * ポートマップが要件で決まっていて、ベクタを設定するポートを足せないので、何もつながっていない
 * バスの値（`0xFF`）にする。`IM 0` では `RST 38H`（`IM 1` と同じ場所）になり、`IM 2` では
 * `I` × 256 + `0xFF` の番地から飛び先を読む。
 */
export const INTERRUPT_BUS_VALUE = 0xFF;

/** メモリに置く、連続したバイト列 1 つ。 */
export interface ProgramSegment {
  /** 先頭アドレス（0x0000–0xFFFF）。 */
  readonly address: number;
  /** 0x00–0xFF の整数の並び。`address` から順に置く。 */
  readonly bytes: ArrayLike<number>;
}

/** ボードに置くプログラム。アセンブラの出力（`AssembledProgram`）をそのまま渡せる形。 */
export interface ProgramImage {
  /** 互いに重ならないこと。並び順は問わない。 */
  readonly segments: readonly ProgramSegment[];
  /** 実行を始めるアドレス（0x0000–0xFFFF）。リセット後の `PC` になる。 */
  readonly entry: number;
}

function hex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** 検査を通ったプログラム。値は、検査のときに読んだものの写し。 */
interface CheckedProgramImage {
  readonly segments: readonly { readonly address: number; readonly bytes: Uint8Array }[];
  readonly entry: number;
}

/**
 * プログラムを検査し、写しを返す（メモリに触れる前に、すべての誤りを見つけるため）。
 *
 * 開始アドレス、各セグメントのアドレス・長さ・値は 1 度だけ読む。読むたびに値の変わる入力
 * （getter を持つオブジェクトなど）でも、検査した値がそのまま置かれる。
 *
 * @throws 開始アドレスやセグメントのアドレス・長さ・値が範囲外、0xFFFF を越える、
 *         セグメントどうしが重なる場合。
 */
function checkProgramImage(image: ProgramImage): CheckedProgramImage {
  const entry = image.entry;
  if (!Number.isInteger(entry) || entry < 0 || entry >= MEMORY_SIZE) {
    throw new RangeError(`Program entry must be an integer in 0x0000-0xFFFF: ${entry}`);
  }

  const segments: { readonly address: number; readonly bytes: Uint8Array }[] = [];
  for (const [index, segment] of image.segments.entries()) {
    const { address, bytes } = segment;
    if (!Number.isInteger(address) || address < 0 || address >= MEMORY_SIZE) {
      throw new RangeError(
        `Segment ${index}: address must be an integer in 0x0000-0xFFFF: ${address}`,
      );
    }
    const length = bytes.length;
    if (!Number.isInteger(length) || length < 0) {
      throw new RangeError(`Segment ${index}: length must be a non-negative integer: ${length}`);
    }
    if (address + length > MEMORY_SIZE) {
      throw new RangeError(
        `Segment ${index}: ${length} bytes at ${hex(address)} extend past 0xFFFF`,
      );
    }
    const checked = new Uint8Array(length);
    for (let offset = 0; offset < length; offset++) {
      const value = bytes[offset];
      if (value === undefined || !Number.isInteger(value) || value < 0x00 || value > 0xFF) {
        throw new RangeError(
          `Segment ${index}: data must be integers in 0x00-0xFF: ${describeValue(value)} at offset ${offset}`,
        );
      }
      checked[offset] = value;
    }
    segments.push({ address, bytes: checked });
  }

  const occupied = segments
    .filter((segment) => segment.bytes.length > 0)
    .map((segment) => ({ start: segment.address, end: segment.address + segment.bytes.length }))
    .sort((a, b) => a.start - b.start);
  for (let index = 1; index < occupied.length; index++) {
    const previous = occupied[index - 1]!;
    const current = occupied[index]!;
    if (previous.end > current.start) {
      throw new RangeError(
        `Program segments overlap at ${hex(current.start)} ` +
          `(${hex(previous.start)}-${hex(previous.end - 1)} and ` +
          `${hex(current.start)}-${hex(current.end - 1)})`,
      );
    }
  }
  return { segments, entry };
}

/** ボードの部品。 */
interface BoardParts {
  readonly memory: MappedMemory;
  readonly io: PortIOBus;
  readonly uart: Uart;
  readonly leds: LedArray;
  readonly dip: DipSwitch;
  readonly sevenSegment: SevenSegmentDisplay;
  readonly keys: KeyInput;
  readonly disk: DiskController | undefined;
  readonly cpu: Z80Cpu;
  readonly history: History;
}

/** lrexos モードのボードの部品（立て直しの道を持つ）。 */
interface GatedBoardParts extends BoardParts {
  readonly paths: BoardPaths;
}

/**
 * lrexos モード（`'forbid'`）の `Board.reset()`・`loadProgram()` が、部品を初期化するために使う道
 * （部品の内部の道。門を見ない。docs/architecture.md S4a-3 (e)）。
 *
 * 標準モード・CP/M モード（`'truncate'`）は、これを使わない: Stage 4a の前と同じに、ボードの公開の
 * プロパティから部品を読み、部品の公開の入口を呼ぶ。
 */
interface BoardPaths {
  resetCpu(): void;
  setCpuState(patch: Partial<CpuState>): void;
  clearMemory(): void;
  loadMemory(address: number, bytes: Uint8Array): void;
  /** Reset で初期化するデバイス（初期化する順）。DIP スイッチとキー入力は入らない。 */
  readonly resetDevices: readonly (() => void)[];
  resetHistory(): void;
  /** 命令の実行中か、記録を当てている途中か。 */
  isBusy(): boolean;
  /** 立て直しの間の印を、立てる・下ろす（立っている間は、履歴を動かす公開の入口が、すべて断る）。 */
  setRebuilding(active: boolean): void;
  /** 立て直しの間か。 */
  isRebuilding(): boolean;
}

function interruptsOf(uart: Uart): InterruptSource {
  return {
    get intRequested(): boolean {
      return uart.interruptRequested;
    },
    busValue: INTERRUPT_BUS_VALUE,
  };
}

/**
 * 標準モード・CP/M モードの部品を作る（`'truncate'`）。作り方は、Stage 4a の前と同じ
 * （部品の門は、いつも開いている）。
 */
function buildPlainParts(mode: 'standard' | 'cpm', historyCapacity: number | undefined): BoardParts {
  const memory = new MappedMemory(memoryMapOf(mode));
  const io = new PortIOBus();
  const uart = new Uart();
  const leds = new LedArray();
  const dip = new DipSwitch();
  const sevenSegment = new SevenSegmentDisplay();
  const keys = new KeyInput();
  const disk = mode === 'cpm' ? new DiskController() : undefined;

  const devices: Device<unknown>[] = [uart, leds, dip, sevenSegment];
  devices.push(disk ?? keys);
  for (const device of devices) {
    io.attach(device.ports, device);
  }
  const cpu = new Z80Cpu(memory, io, { interrupts: interruptsOf(uart) });
  const history = new History(
    cpu,
    memory,
    devices,
    historyCapacity === undefined ? {} : { capacity: historyCapacity },
  );
  return {
    memory,
    io,
    uart,
    leds,
    dip,
    sevenSegment,
    keys,
    disk,
    cpu,
    history,
  };
}

/**
 * lrexos モードの部品を作る（`'forbid'`）。部品は、どれも `gate` に従い、履歴と Reset は、
 * 部品の内部の道（門を見ない）を使う。
 *
 * 作る順: メモリ・I/O のバス・デバイス（門を渡す）→ キー入力の届け先の固定 → ポートの割り当て →
 * CPU（門を渡す）→ 履歴（内部の道と、門の操作を渡す。ここで、デバイスの届け先と、CPU の実行の入口を
 * 固定する）→ ポートの固定（docs/architecture.md S4a-3 (e)）。
 */
function buildGatedParts(
  gate: BoardGate,
  gateControl: GateControl,
  historyCapacity: number | undefined,
): GatedBoardParts {
  const memory = MappedMemory.gated(LREXOS_MEMORY_MAP, gate);
  const io = PortIOBus.gated(gate);
  const uart = Uart.gated({}, gate);
  const leds = LedArray.gated({}, gate);
  const dip = DipSwitch.gated({}, gate);
  const sevenSegment = SevenSegmentDisplay.gated({}, gate);
  // キー入力は、バスにも履歴にもつながない（CP/M モードと同じ）。門には従わせ、届け先は、空のまま固定する
  // （届け先に渡る変化の `undo`・`redo` は、門を見ずに値を書き換えるので、外へ渡さない）。
  const keys = KeyInput.gated({}, gate);
  keys.internal.lockChangeListener();

  const devices: Gated<Device<unknown>, DeviceInternal>[] = [uart, leds, dip, sevenSegment];
  for (const device of devices) {
    io.part.attach(device.part.ports, device.part);
  }
  const cpu = Z80Cpu.gated(memory.part, io.part, { interrupts: interruptsOf(uart.part) }, gate);
  const history = History.forBoard({
    cpu: cpu.part,
    cpuInternal: cpu.internal,
    memory: memory.part,
    memoryInternal: memory.internal,
    deviceInternals: devices.map((device) => device.internal),
    gate,
    gateControl,
    branchPolicy: 'forbid',
    ...(historyCapacity === undefined ? {} : { capacity: historyCapacity }),
  });
  // ここから後は、ポートの割り当てを変えられない。
  io.internal.seal();

  return {
    memory: memory.part,
    io: io.part,
    uart: uart.part,
    leds: leds.part,
    dip: dip.part,
    sevenSegment: sevenSegment.part,
    keys: keys.part,
    disk: undefined,
    cpu: cpu.part,
    history: history.part,
    paths: {
      resetCpu: cpu.internal.reset,
      setCpuState: cpu.internal.setState,
      clearMemory: memory.internal.clear,
      loadMemory: memory.internal.load,
      resetDevices: [uart.internal.reset, leds.internal.reset, sevenSegment.internal.reset],
      resetHistory: history.internal.reset,
      isBusy: history.internal.isBusy,
      setRebuilding: history.internal.setRebuilding,
      isRebuilding: history.internal.isRebuilding,
    },
  };
}

/**
 * 仮想ワンボードマイコン。
 *
 * | 部品 | 標準モード（既定） | CP/M モード（Stage 3b） |
 * | :--- | :--- | :--- |
 * | メモリ | ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF | RAM 0x0000–0xFFFF |
 * | `uart` | ポート 0x00（データ）/ 0x01（ステータス・制御） | 同じ |
 * | `leds` | ポート 0x10 | 同じ |
 * | `dip` | ポート 0x11 | 同じ |
 * | `sevenSegment` | ポート 0x12（左端）〜 0x15（右端） | 同じ |
 * | `keys` | ポート 0x20（キー入力。Stage 3a） | つながない（読むと 0xFF） |
 * | `disk` | 無い（`undefined`。0x30〜0x34 を読むと 0xFF） | ポート 0x30〜0x34（仮想ディスク） |
 *
 * 標準モードでは、RAM の 0xF000–0xF3FF を、128 × 64 ドットの簡易画面（VRAM）として読む（`screen.ts`。
 * メモリとしては、ふつうの RAM）。CP/M モードでは、OS が使うただの RAM。
 *
 * CP/M モードには ROM が無いので、OS は、ホストが `loadProgram` で RAM に置く。
 *
 * lrexos モード（Stage 4a）は、全 64 KB が RAM で、UART・LED・DIP スイッチ・7 セグメントをつなぐ
 * （キー入力とディスクは、つながない）。OS は、ホストが `loadProgram` で RAM に置く。このモードだけ、
 * 履歴の分岐を禁止する（`branchPolicy` が `'forbid'`）: 過去の位置と、Reset が要る状態では、
 * ボードの状態を変える操作を、変える前に拒否する（`gateState`。docs/architecture.md S4a-3）。
 * ポートの割り当ては、作った後は変えられない。
 *
 * 割り込み: INT の線は、UART の受信割り込み（`uart.interruptRequested`）だけにつながっている。
 * NMI の発生元は置かない（CPU の `requestNmi()` を直接呼ぶことはできるが、履歴の過去の位置では
 * 呼ばないこと。CPU の状態を直接書き換えるのと同じ扱いになる）。
 *
 * 命令を進める入口は `step()` / `advance()`（と、それを使う `runBatch`）だけ。CPU・メモリ・
 * デバイスの巻き戻しは `history` で行う。履歴を持っているあいだに、`cpu.setState` や
 * `memory.load` でボードを直接書き換えたときは、`history.clear()` を呼ぶこと。
 */
export class Board {
  readonly mode: BoardMode;
  /** 履歴の分岐の扱い。モードから決まる（lrexos モードは `'forbid'`、ほかは `'truncate'`）。 */
  readonly branchPolicy: HistoryBranchPolicy;
  readonly memory: MappedMemory;
  readonly io: PortIOBus;
  readonly uart: Uart;
  readonly leds: LedArray;
  readonly dip: DipSwitch;
  readonly sevenSegment: SevenSegmentDisplay;
  /**
   * キー入力。CP/M モードと lrexos モードでは、バスにも履歴にもつながっていない
   * （値を変えても、CPU からは見えない）。
   */
  readonly keys: KeyInput;
  /** 仮想ディスク。CP/M モードのボードだけにある。 */
  readonly disk: DiskController | undefined;
  readonly cpu: Z80Cpu;
  /** タイムトラベル用の履歴。位置を動かす操作（`stepBack` / `seek` など）は、ここを直接呼ぶ。 */
  readonly history: History;

  private entryAddress = 0x0000;

  /** このボードの門。`'truncate'` のボードでは、いつも開いている。 */
  private readonly gate: BoardGate;
  /**
   * lrexos モードのボードの、立て直しの入口（`reset()`・`loadProgram()`）の中身（本物のインスタンスと、
   * 門の状態を変える操作と、部品の内部の道を閉じ込めた関数の組）。標準モード・CP/M モードでは、undefined。
   * lrexos モードの立て直しの入口は、受け手（`this`）を使わず、この関数で動かす
   * （docs/architecture.md S4a-3 (c) の「本物のインスタンスで動かす」）。
   */
  private readonly entries: Pick<Board, 'reset' | 'loadProgram' | 'step'> | undefined;

  /**
   * @throws `mode` が知らない値、`historyCapacity` が 1 以上の整数でない場合。
   */
  constructor(options: BoardOptions = {}) {
    // `??` にしない（null は、知らないモードとして断る）。
    const mode = options.mode === undefined ? 'standard' : options.mode;
    if (mode !== 'standard' && mode !== 'cpm' && mode !== 'lrexos') {
      throw new RangeError(
        `Board mode must be 'standard', 'cpm' or 'lrexos': ${describeValue(mode)}`,
      );
    }
    this.mode = mode;
    this.branchPolicy = branchPolicyOf(mode);

    const { gate, control } = BoardGate.create();
    this.gate = gate;
    const historyCapacity = options.historyCapacity;
    let parts: BoardParts;
    if (mode === 'lrexos') {
      const gated = buildGatedParts(gate, control, historyCapacity);
      const paths = gated.paths;
      this.entries = {
        reset: () => {
          this.resetNow(paths, control);
        },
        loadProgram: (image) => {
          this.loadProgramNow(paths, control, image);
        },
        step: () => this.stepNow(),
      };
      parts = gated;
    } else {
      // 門を閉じる操作は、持たない（この門は、いつも開いている）。
      this.entries = undefined;
      parts = buildPlainParts(mode, historyCapacity);
    }
    this.memory = parts.memory;
    this.io = parts.io;
    this.uart = parts.uart;
    this.leds = parts.leds;
    this.dip = parts.dip;
    this.sevenSegment = parts.sevenSegment;
    this.keys = parts.keys;
    this.disk = parts.disk;
    this.cpu = parts.cpu;
    this.history = parts.history;
  }

  /**
   * 門の状態（docs/architecture.md S4a-3 (a)）。
   *
   * - `'open'`: 最新の位置。`'truncate'` のボード（標準モード・CP/M モード）は、いつもこれ
   * - `'past'`: `'forbid'` のボードが、過去の位置を見ている。記録の再生と、状態を変えない読み出しだけを許す
   * - `'reset-required'`: `'forbid'` のボードで、記録の再生に失敗した、または、命令の実行の途中に
   *   例外が出た。`reset()` か `loadProgram()` で立て直すまで、新しい実行と状態の変更を拒否する
   */
  get gateState(): GateState {
    return this.gate.state;
  }

  /**
   * 実行を始めるアドレス。`reset()` の後の `PC` になる。
   * プログラムを置いていないボードでは 0x0000。
   */
  get entry(): number {
    return this.entryAddress;
  }

  /**
   * メモリをすべて消してからプログラムを置き、`reset()` する。
   *
   * ROM 領域にも置ける（ROM を焼くのと同じ扱い）。置いた後の ROM は、CPU からは書き換えられない。
   * DIP スイッチとキー入力の状態は変わらない。
   *
   * プログラムの検査か、門の拒否で例外を投げた場合、ボードの状態は変わっていない。lrexos モードで、
   * 配置と初期化の途中に失敗した場合は、一部の状態が変わっていることがあり、Reset が要る状態になる。
   *
   * lrexos モードでは、過去の位置では拒否する（先に、最新の位置へ戻すこと）。Reset が要る状態では、
   * 立て直しの操作として通り、終えたら、門が開く。
   *
   * @throws 開始アドレスやセグメントのアドレス・長さ・値が範囲外、0xFFFF を越える、
   *         セグメントどうしが重なる場合。lrexos モードで、過去の位置の場合（`PastPositionError`）。
   */
  loadProgram(image: ProgramImage): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.loadProgram(image);
      return;
    }
    // ここから下は、標準モード・CP/M モード。Stage 4a の前と同じ本文（部品は、受け手の公開の
    // プロパティから読み、公開の入口を呼ぶ。最後は、公開の `reset()`）。
    // ここから先は、検査を通った写しだけを使う（`image` を読み直さない）。
    const { segments, entry } = checkProgramImage(image);

    this.memory.clear();
    for (const segment of segments) {
      this.memory.load(segment.address, segment.bytes);
    }
    this.entryAddress = entry;
    this.reset();
  }

  /** lrexos モードの `loadProgram` の中身（受け手は、本物のインスタンス）。 */
  private loadProgramNow(paths: BoardPaths, control: GateControl, image: ProgramImage): void {
    // ここから先は、検査を通った写しだけを使う（`image` を読み直さない）。
    const { segments, entry } = checkProgramImage(image);

    // 門は、`image` を読み終えた後、状態を変える直前に確かめる（読むときに、呼び出し元のコードが
    // 動きうる）。
    this.assertMayRebuild(paths, 'Board.loadProgram');
    this.rebuild(paths, control, () => {
      paths.clearMemory();
      for (const segment of segments) {
        paths.loadMemory(segment.address, segment.bytes);
      }
      this.entryAddress = entry;
      this.resetParts(paths);
    });
  }

  /**
   * ボードの Reset ボタン。
   *
   * 初期化するもの: CPU の全レジスタ（`PC` は開始アドレスになる）、UART、LED、7 セグ、
   * 仮想ディスクのレジスタとバッファ（CP/M モード。ディスクの中身は変えない）、
   * 履歴（記録を捨てる。Reset をまたいでは戻れない）、命令数と T ステート数の累計。
   * 変えないもの: メモリ（RAM の内容も残る。画面の VRAM も）、DIP スイッチとキー入力（人が動かすまで変わらない）、
   * 履歴を記録するかどうかの設定。
   *
   * 過去の位置で呼んだ場合、メモリはその位置の内容のままになる（標準モード・CP/M モード）。
   *
   * lrexos モードでは、過去の位置では拒否する（先に、最新の位置へ戻すこと）。Reset が要る状態では、
   * 立て直しの操作として通り、終えたら、門が開く。メモリは変えないので、記録の再生に失敗した後は、
   * `loadProgram()` で OS を置き直すこと。
   *
   * @throws lrexos モードで、過去の位置の場合（`PastPositionError`。何も変わらない）。
   */
  reset(): void {
    const entries = this.entries;
    if (entries !== undefined) {
      entries.reset();
      return;
    }
    // ここから下は、標準モード・CP/M モード。Stage 4a の前と同じ本文（部品は、受け手の公開の
    // プロパティから読み、公開の入口を、同じ順に呼ぶ）。
    this.cpu.reset();
    this.cpu.setState({ PC: this.entryAddress });
    this.uart.reset();
    this.leds.reset();
    this.sevenSegment.reset();
    this.disk?.reset();
    this.history.reset();
  }

  /** lrexos モードの `reset` の中身（受け手は、本物のインスタンス）。 */
  private resetNow(paths: BoardPaths, control: GateControl): void {
    this.assertMayRebuild(paths, 'Board.reset');
    this.rebuild(paths, control, () => {
      this.resetParts(paths);
    });
  }

  /**
   * lrexos モードの、立て直しの始めの検査。過去の位置、命令の実行中・記録を当てている途中、別の立て直しの
   * 間は、何も変えずに断る。
   */
  private assertMayRebuild(paths: BoardPaths, entry: string): void {
    this.gate.assertNotPast(entry);
    if (paths.isRebuilding()) {
      throw new Error(`${entry} is not allowed while the board is being rebuilt`);
    }
    if (paths.isBusy()) {
      throw new Error(`${entry} is not allowed while a step is in progress`);
    }
  }

  /**
   * lrexos モードの立て直しを行う。始めに門を「Reset が要る」にし、すべて終えてから開く。途中で例外が
   * 出たら、履歴を捨て、門は「Reset が要る」のまま。
   */
  private rebuild(paths: BoardPaths, control: GateControl, work: () => void): void {
    // 立て直しの間は、門を閉じ（部品の公開の入口が、状態を変えるのを断る）、履歴を動かす公開の入口も
    // 断る。デバイスの初期化が、外のコード（ステップ 4 の HostFS のサービス）を呼んでも、そこから、
    // 位置を動かせず、状態も変えられない（古い履歴を、初期化の途中の CPU・メモリに当てさせない）。
    paths.setRebuilding(true);
    control.set('reset-required');
    try {
      work();
    } catch (error) {
      // 途中で失敗した。履歴を捨てる（残すと、位置を動かせてしまう）。門は「Reset が要る」のまま。
      try {
        paths.resetHistory();
      } finally {
        paths.setRebuilding(false);
      }
      throw error;
    }
    paths.setRebuilding(false);
    control.set('open');
  }

  /** lrexos モードの Reset の中身（部品の内部の道を、決まった順に呼ぶ）。 */
  private resetParts(paths: BoardPaths): void {
    paths.resetCpu();
    paths.setCpuState({ PC: this.entryAddress });
    for (const resetDevice of paths.resetDevices) {
      resetDevice();
    }
    paths.resetHistory();
  }

  /**
   * 1 命令（停止中なら 1 サイクル、割り込みが来ていれば、その受け付け）先へ進み、起きたことを返す。
   *
   * 最新の位置では実行して履歴に記録し、過去の位置では次の記録を当てる（実行し直さない）。
   * 1 命令ごとに結果のオブジェクトを作るので、連続実行（`runBatch`）は `advance()` を使う。
   */
  step(): StepResult {
    // lrexos モードのボードは、本物のインスタンスで動かす（進めた後、結果を読むまでの間に、受け手を通して、
    // 呼び出し元のコードが位置を動かすと、別の記録の結果を返すことになる）。
    const entries = this.entries;
    return entries === undefined ? this.stepNow() : entries.step();
  }

  /** `step` の中身（受け手は、標準モード・CP/M モードのボードか、lrexos モードのボードの本物）。 */
  private stepNow(): StepResult {
    this.advance();
    const result = this.lastStep;
    if (result === undefined) {
      // advance() の直後は、実行した命令・当てた記録・未実装のオペコードのどれかの結果が必ずある。
      throw new Error('Board.step: no result after advance');
    }
    return result;
  }

  /**
   * `step()` と同じだけ進む。結果のオブジェクトを作らない。
   *
   * UI の Step も連続実行も、CPU を直接ではなくここを通して進める。
   *
   * @returns 消費した T ステート数。未実装のオペコードなら 0（何も変えていない）。
   */
  advance(): number {
    return this.history.advance();
  }

  /**
   * 今の状態へ着いた命令の結果（UI の強調用）。
   *
   * - 実行した直後は、その命令の結果（未実装で止まった場合は、そのオペコードを示す結果）
   * - 履歴の位置を動かした後と、記録を当てて進んだ後は、その位置へ着いた命令の結果
   * - どちらでもなければ undefined（`reset()` / `loadProgram()` の直後、位置を動かして履歴の
   *   位置 0 に着いたとき）。位置 0 でも、実行した直後であれば 1 つめが当てはまる（記録を切って
   *   実行した直後、実行の後で履歴が消えた直後、最初の命令が未実装で止まった直後）
   *
   * 呼ぶたびに新しいオブジェクトを作る。
   */
  get lastStep(): StepResult | undefined {
    return this.cpu.lastResult() ?? this.history.resultAt(this.history.position);
  }

  /**
   * 今の状態へ着いたステップの記録（実行前の状態とアクセス）。`lastStep` と同じ考え方で、
   * 実行した直後は CPU の記録、履歴の位置を動かした後と記録を当てて進んだ後は履歴の記録。
   * 連続実行が Watchpoint を照合するために使う（オブジェクトを作らない）。
   *
   * 返すのは使い回しの領域で、次のステップか、次に履歴の記録を読むまでのあいだだけ使える。
   * 書き換えてはならない。
   */
  get lastTrace(): StepTrace | undefined {
    return this.cpu.lastTrace ?? this.history.traceAt(this.history.position);
  }

  /**
   * `reset()` / `loadProgram()` の後に実行した命令数。履歴の位置を戻すと、その時点の値になる。
   */
  get totalSteps(): number {
    return this.history.totalSteps;
  }

  /**
   * `reset()` / `loadProgram()` の後に消費した T ステート数。履歴の位置を戻すと、その時点の値になる。
   */
  get totalTStates(): number {
    return this.history.totalTStates;
  }
}
