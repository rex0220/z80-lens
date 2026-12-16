import { describeValue } from '../describe-value';
import { MEMORY_SIZE, UNMAPPED_READ_VALUE } from './types';
import type { MemoryBus, MemoryWriteStatus } from './types';

export type MemoryRegionKind = 'rom' | 'ram';

/** メモリマップの 1 領域。`start` から `size` バイトが `kind` になる。 */
export interface MemoryRegion {
  /** 先頭アドレス（0x0000–0xFFFF）。 */
  readonly start: number;
  /** バイト数（1 以上。`start + size` は 0x10000 以下）。 */
  readonly size: number;
  readonly kind: MemoryRegionKind;
  /** 表示用の名前（例: `'BASIC ROM'`）。 */
  readonly name?: string;
}

// アドレスごとの種別表（kinds）に入れる値。
const KIND_UNMAPPED = 0;
const KIND_RAM = 1;
const KIND_ROM = 2;

function hex(value: number, digits: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(digits, '0')}`;
}

function describeRegion(region: MemoryRegion): string {
  const label = region.name === undefined ? region.kind : `${region.kind} "${region.name}"`;
  return `${label} [start=${region.start}, size=${region.size}]`;
}

function validateRegion(region: MemoryRegion): void {
  if (region.kind !== 'rom' && region.kind !== 'ram') {
    throw new TypeError(`Memory region kind must be 'rom' or 'ram': ${String(region.kind)}`);
  }
  if (!Number.isInteger(region.start) || region.start < 0 || region.start >= MEMORY_SIZE) {
    throw new RangeError(
      `Memory region start must be an integer in 0x0000-0xFFFF: ${describeRegion(region)}`,
    );
  }
  if (!Number.isInteger(region.size) || region.size < 1) {
    throw new RangeError(
      `Memory region size must be a positive integer: ${describeRegion(region)}`,
    );
  }
  if (region.start + region.size > MEMORY_SIZE) {
    throw new RangeError(`Memory region extends past 0xFFFF: ${describeRegion(region)}`);
  }
}

/**
 * ROM / RAM のメモリマップを持つ 64KB メモリ。
 *
 * - RAM: 読み書きできる。
 * - ROM: CPU からの書き込みを無視し、`'rom-protected'` を返す。内容は `load` で配置する。
 * - どの領域にも入らないアドレス（未割り当て）: 読むと 0xFF、書き込みは無視して `'unmapped'` を返す。
 *
 * RAM と ROM の初期内容は 0x00。
 */
export class MappedMemory implements MemoryBus {
  /**
   * メモリの内容。未割り当てのアドレスには構築時に 0xFF を入れ、以後は書き換えない
   * （`write` も `load` も未割り当てには書かない）。そのため読み出しは種別を見ずに済む。
   */
  private readonly bytes = new Uint8Array(MEMORY_SIZE).fill(UNMAPPED_READ_VALUE);

  /** アドレスごとの種別（`KIND_*`）。 */
  private readonly kinds = new Uint8Array(MEMORY_SIZE).fill(KIND_UNMAPPED);

  private readonly regionList: readonly MemoryRegion[];

  /**
   * @param regions メモリマップ。境界は 1 バイト単位で自由に置ける。
   * @throws 領域が 0x0000–0xFFFF を出る、サイズが 1 未満、領域どうしが重なる場合。
   */
  constructor(regions: readonly MemoryRegion[]) {
    for (const region of regions) {
      validateRegion(region);
    }

    // 渡された配列やオブジェクトが後から書き換えられても影響を受けないよう、コピーを持つ。
    const sorted = regions
      .map((region) =>
        Object.freeze({
          start: region.start,
          size: region.size,
          kind: region.kind,
          ...(region.name === undefined ? {} : { name: region.name }),
        }),
      )
      .sort((a, b) => a.start - b.start);

    let previous: MemoryRegion | undefined;
    for (const region of sorted) {
      if (previous !== undefined && previous.start + previous.size > region.start) {
        throw new RangeError(
          `Memory regions overlap: ${describeRegion(previous)} and ${describeRegion(region)}`,
        );
      }
      previous = region;
    }

    for (const region of sorted) {
      const end = region.start + region.size;
      this.kinds.fill(region.kind === 'rom' ? KIND_ROM : KIND_RAM, region.start, end);
      this.bytes.fill(0x00, region.start, end);
    }

    this.regionList = Object.freeze(sorted);
  }

  read(address: number): number {
    return this.peek(address);
  }

  peek(address: number): number {
    // マスク後の添字は必ず 0x0000–0xFFFF に収まるので、要素は必ず存在する。
    return this.bytes[address & 0xFFFF]!;
  }

  write(address: number, value: number): MemoryWriteStatus {
    const index = address & 0xFFFF;
    const kind = this.kinds[index];
    if (kind === KIND_RAM) {
      this.bytes[index] = value & 0xFF;
      return 'written';
    }
    return kind === KIND_ROM ? 'rom-protected' : 'unmapped';
  }

  /**
   * `address` から `data` を配置する。ROM 領域にも書ける。
   *
   * ROM イメージやプログラムを置くためのホスト側の操作で、`MemoryBus` には含まれない
   * （CPU からは呼べない）。CPU 向けの `write` と違い、値を黙ってマスクせず、誤りは例外にする。
   * 例外を投げた場合、メモリは一切変更されていない。
   *
   * `data` の長さと各要素は 1 度だけ読む。読むたびに値の変わる入力（getter を持つオブジェクトなど）
   * でも、検査した値がそのまま置かれる。
   *
   * @throws アドレス・長さ・値が範囲外、0xFFFF を越える、未割り当て領域にかかる場合。
   */
  load(address: number, data: ArrayLike<number>): void {
    if (!Number.isInteger(address) || address < 0 || address >= MEMORY_SIZE) {
      throw new RangeError(`Load address must be an integer in 0x0000-0xFFFF: ${address}`);
    }
    const length = data.length;
    if (!Number.isInteger(length) || length < 0) {
      throw new RangeError(`Load data length must be a non-negative integer: ${length}`);
    }
    if (address + length > MEMORY_SIZE) {
      throw new RangeError(`Load of ${length} bytes at ${hex(address, 4)} extends past 0xFFFF`);
    }
    // 検査しながら写しを作り、すべて通ってからメモリへ置く。
    const checked = new Uint8Array(length);
    for (let offset = 0; offset < length; offset++) {
      const value = data[offset];
      if (value === undefined || !Number.isInteger(value) || value < 0x00 || value > 0xFF) {
        throw new RangeError(
          `Load data must be integers in 0x00-0xFF: ${describeValue(value)} at offset ${offset}`,
        );
      }
      if (this.kinds[address + offset] === KIND_UNMAPPED) {
        throw new RangeError(`Load touches unmapped address ${hex(address + offset, 4)}`);
      }
      checked[offset] = value;
    }
    this.bytes.set(checked, address);
  }

  /**
   * RAM と ROM の内容をすべて 0x00 に戻す（構築直後と同じ内容になる）。メモリマップは変わらない。
   *
   * 新しいプログラムを置く前に、前の内容を消すためのホスト側の操作で、
   * `MemoryBus` には含まれない（CPU からは呼べない）。
   */
  clear(): void {
    for (const region of this.regionList) {
      this.bytes.fill(0x00, region.start, region.start + region.size);
    }
  }

  /** メモリマップを先頭アドレスの昇順で返す。返る配列と要素は変更できない。 */
  regions(): readonly MemoryRegion[] {
    return this.regionList;
  }
}
