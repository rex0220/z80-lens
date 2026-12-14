// 仮想ワンボードマイコン: メモリ・I/O・デバイス・CPU を結線したもの。
//
// UI もテストもサンプルも、この同じ組み立てを使う。

import { MappedMemory } from '../bus/mapped-memory';
import type { MemoryRegion } from '../bus/mapped-memory';
import { PortIOBus } from '../bus/port-io-bus';
import { MEMORY_SIZE } from '../bus/types';
import type { StepResult } from '../cpu/step-result';
import { Z80Cpu } from '../cpu/z80';
import { DipSwitch } from '../devices/dip-switch';
import { LedArray } from '../devices/led-array';
import { SevenSegmentDisplay } from '../devices/seven-segment-display';
import { Uart } from '../devices/uart';

/** ボードのメモリマップ（固定）: ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF。 */
export const STANDARD_MEMORY_MAP: readonly MemoryRegion[] = Object.freeze([
  Object.freeze({ start: 0x0000, size: 0x4000, kind: 'rom', name: 'ROM' } as const),
  Object.freeze({ start: 0x4000, size: 0xC000, kind: 'ram', name: 'RAM' } as const),
]);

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
          `Segment ${index}: data must be integers in 0x00-0xFF: ${String(value)} at offset ${offset}`,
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
 * | 部品 | 割り当て |
 * | :--- | :--- |
 * | メモリ | ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF |
 * | `uart` | ポート 0x00（データ）/ 0x01（ステータス・制御） |
 * | `leds` | ポート 0x10 |
 * | `dip` | ポート 0x11 |
 * | `sevenSegment` | ポート 0x12（左端）〜 0x15（右端） |
 *
 * ポート 0x20 は予約で、デバイスを割り当てない。
 */
export class Board {
  readonly memory = new MappedMemory(STANDARD_MEMORY_MAP);
  readonly io = new PortIOBus();
  readonly uart = new Uart();
  readonly leds = new LedArray();
  readonly dip = new DipSwitch();
  readonly sevenSegment = new SevenSegmentDisplay();
  readonly cpu: Z80Cpu;

  private entryAddress = 0x0000;

  constructor() {
    this.io.attach(this.uart.ports, this.uart);
    this.io.attach(this.leds.ports, this.leds);
    this.io.attach(this.dip.ports, this.dip);
    this.io.attach(this.sevenSegment.ports, this.sevenSegment);
    this.cpu = new Z80Cpu(this.memory, this.io);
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
   * DIP スイッチの状態は変わらない。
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
   * 初期化するもの: CPU の全レジスタ（`PC` は開始アドレスになる）、UART、LED、7 セグ。
   * 変えないもの: メモリ（RAM の内容も残る）、DIP スイッチ（人が動かすまで変わらない）。
   */
  reset(): void {
    this.cpu.reset();
    this.cpu.setState({ PC: this.entryAddress });
    this.uart.reset();
    this.leds.reset();
    this.sevenSegment.reset();
  }

  /**
   * 1 命令（停止中なら 1 サイクル）を実行する。
   *
   * UI の Step も連続実行（`runBatch`）も、CPU を直接ではなくここを通して進める
   * （Phase 4 で、デバイスからの割り込み要求を 1 命令ごとに CPU へ渡す場所になる）。
   */
  step(): StepResult {
    return this.cpu.step();
  }
}
