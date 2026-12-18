// 仮想ワンボードマイコン: メモリ・I/O・デバイス・CPU を結線したもの。
//
// UI もテストもサンプルも、この同じ組み立てを使う。

import { MappedMemory } from '../bus/mapped-memory';
import type { MemoryRegion } from '../bus/mapped-memory';
import { PortIOBus } from '../bus/port-io-bus';
import { MEMORY_SIZE } from '../bus/types';
import type { StepResult } from '../cpu/step-result';
import type { StepTrace } from '../cpu/step-trace';
import { Z80Cpu } from '../cpu/z80';
import { describeValue } from '../describe-value';
import type { Device } from '../devices/device';
import { DipSwitch } from '../devices/dip-switch';
import { DiskController } from '../devices/disk-controller';
import { KeyInput } from '../devices/key-input';
import { LedArray } from '../devices/led-array';
import { SevenSegmentDisplay } from '../devices/seven-segment-display';
import { Uart } from '../devices/uart';
import { History } from '../history/history';

/** ボードのメモリマップ（固定）: ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF。 */
export const STANDARD_MEMORY_MAP: readonly MemoryRegion[] = Object.freeze([
  Object.freeze({ start: 0x0000, size: 0x4000, kind: 'rom', name: 'ROM' } as const),
  Object.freeze({ start: 0x4000, size: 0xC000, kind: 'ram', name: 'RAM' } as const),
]);

/** CP/M モードのメモリマップ（固定）: 全 64 KB が RAM（書き込み保護は無い。Stage 3b）。 */
export const CPM_MEMORY_MAP: readonly MemoryRegion[] = Object.freeze([
  Object.freeze({ start: 0x0000, size: 0x10000, kind: 'ram', name: 'RAM' } as const),
]);

/**
 * ボードのモード。作るときに選び、後から変えない（切り替えは、ボードを作り直す）。
 *
 * - `'standard'`: ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF。キー入力（0x20）と画面（VRAM）がある。既定
 * - `'cpm'`: 全 64 KB が RAM。仮想ディスク（0x30〜0x34）がある。キー入力はつながない（Stage 3b）
 */
export type BoardMode = 'standard' | 'cpm';

/** モードのメモリマップ。 */
export function memoryMapOf(mode: BoardMode): readonly MemoryRegion[] {
  return mode === 'cpm' ? CPM_MEMORY_MAP : STANDARD_MEMORY_MAP;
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
  readonly memory: MappedMemory;
  readonly io = new PortIOBus();
  readonly uart = new Uart();
  readonly leds = new LedArray();
  readonly dip = new DipSwitch();
  readonly sevenSegment = new SevenSegmentDisplay();
  /** キー入力。CP/M モードでは、バスにも履歴にもつながっていない（値を変えても、CPU からは見えない）。 */
  readonly keys = new KeyInput();
  /** 仮想ディスク。CP/M モードのボードだけにある。 */
  readonly disk: DiskController | undefined;
  readonly cpu: Z80Cpu;
  /** タイムトラベル用の履歴。位置を動かす操作（`stepBack` / `seek` など）は、ここを直接呼ぶ。 */
  readonly history: History;

  private entryAddress = 0x0000;

  /**
   * @throws `mode` が知らない値、`historyCapacity` が 1 以上の整数でない場合。
   */
  constructor(options: BoardOptions = {}) {
    // `??` にしない（null は、知らないモードとして断る）。
    const mode = options.mode === undefined ? 'standard' : options.mode;
    if (mode !== 'standard' && mode !== 'cpm') {
      throw new RangeError(`Board mode must be 'standard' or 'cpm': ${describeValue(mode)}`);
    }
    this.mode = mode;
    this.memory = new MappedMemory(memoryMapOf(mode));
    this.disk = mode === 'cpm' ? new DiskController() : undefined;

    const devices: Device<unknown>[] = [this.uart, this.leds, this.dip, this.sevenSegment];
    devices.push(this.disk ?? this.keys);
    for (const device of devices) {
      this.io.attach(device.ports, device);
    }
    const uart = this.uart;
    this.cpu = new Z80Cpu(this.memory, this.io, {
      interrupts: {
        get intRequested(): boolean {
          return uart.interruptRequested;
        },
        busValue: INTERRUPT_BUS_VALUE,
      },
    });
    const historyCapacity = options.historyCapacity;
    this.history = new History(
      this.cpu,
      this.memory,
      devices,
      historyCapacity === undefined ? {} : { capacity: historyCapacity },
    );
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
   * 例外を投げた場合、メモリ・CPU・デバイスは一切変わっていない。
   *
   * @throws 開始アドレスやセグメントのアドレス・長さ・値が範囲外、0xFFFF を越える、
   *         セグメントどうしが重なる場合。
   */
  loadProgram(image: ProgramImage): void {
    // ここから先は、検査を通った写しだけを使う（`image` を読み直さない）。
    const { segments, entry } = checkProgramImage(image);

    this.memory.clear();
    for (const segment of segments) {
      this.memory.load(segment.address, segment.bytes);
    }
    this.entryAddress = entry;
    this.reset();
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
   * 過去の位置で呼んだ場合、メモリはその位置の内容のままになる。
   */
  reset(): void {
    this.cpu.reset();
    this.cpu.setState({ PC: this.entryAddress });
    this.uart.reset();
    this.leds.reset();
    this.sevenSegment.reset();
    this.disk?.reset();
    this.history.reset();
  }

  /**
   * 1 命令（停止中なら 1 サイクル、割り込みが来ていれば、その受け付け）先へ進み、起きたことを返す。
   *
   * 最新の位置では実行して履歴に記録し、過去の位置では次の記録を当てる（実行し直さない）。
   * 1 命令ごとに結果のオブジェクトを作るので、連続実行（`runBatch`）は `advance()` を使う。
   */
  step(): StepResult {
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
