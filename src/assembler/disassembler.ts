// 逆アセンブラ。
//
// 命令の表は持たない。core の getInstructionInfo（CPU が実行に使うオペコード表）だけを
// 情報源にするので、CPU が実行できる命令だけを解読し、CPU が止まるオペコードは DB と表示する。
// 数値は 0x と大文字の 16 進で、アセンブラ（@asm80/core）がそのまま読める書式にする。

import { getInstructionInfo } from '../core';
import type { SourceMap, SourceMapEntry } from './types';

const ADDRESS_SPACE_SIZE = 0x10000;

/** データを 1 行に表示する最大のバイト数。 */
export const MAX_DATA_BYTES_PER_LINE = 8;

/**
 * 行の種類。
 *
 * - `'instruction'`: 命令として解読した
 * - `'unimplemented'`: 命令の位置だが、CPU がまだ実装していないオペコード（実行するとそこで止まる）
 * - `'data'`: データ（ソースマップがデータとしている、または命令の切れ目に収まらない半端なバイト）
 */
export type DisassembledLineKind = 'instruction' | 'unimplemented' | 'data';

export interface DisassembledLine {
  /** 先頭アドレス（0x0000–0xFFFF）。 */
  readonly address: number;
  /** この行のバイト列（1 個以上）。0xFFFF をまたぐ命令は、続きを 0x0000 から読む。 */
  readonly bytes: readonly number[];
  /** `'LD B,0x12'`、`'JR NZ,0x0009'`、`'DB 0xCB'` など。 */
  readonly text: string;
  readonly kind: DisassembledLineKind;
}

/** メモリの副作用のない読み出し（`MemoryBus.peek`）。 */
export type PeekFunction = (address: number) => number;

function hex8(value: number): string {
  return `0x${(value & 0xFF).toString(16).toUpperCase().padStart(2, '0')}`;
}

function hex16(value: number): string {
  return `0x${(value & 0xFFFF).toString(16).toUpperCase().padStart(4, '0')}`;
}

function assertAddress(address: number, name: string): void {
  if (!Number.isInteger(address) || address < 0 || address >= ADDRESS_SPACE_SIZE) {
    throw new RangeError(`${name} must be an integer in 0x0000-0xFFFF: ${address}`);
  }
}

function readBytes(peek: PeekFunction, address: number, length: number): number[] {
  const bytes: number[] = [];
  for (let offset = 0; offset < length; offset++) {
    bytes.push(peek((address + offset) & 0xFFFF) & 0xFF);
  }
  return bytes;
}

function dataLine(
  peek: PeekFunction,
  address: number,
  length: number,
  kind: DisassembledLineKind = 'data',
): DisassembledLine {
  const bytes = readBytes(peek, address, length);
  return { address, bytes, text: `DB ${bytes.map(hex8).join(',')}`, kind };
}

/**
 * `address` にある 1 命令を解読する（CPU がそこを実行したときに読む形）。
 *
 * - 即値は実際の値にする: `LD B,0x12`、`JP NZ,0x1234`、`LD (0x4000),A`
 * - 相対ジャンプ（`JR` / `DJNZ`）は、飛び先の絶対アドレスにする: `JR 0x0009`
 * - 未実装のオペコードは、1 バイトの `DB 0xNN`（`kind: 'unimplemented'`）にする
 *
 * @throws `address` が 0x0000–0xFFFF の整数でない場合。
 */
export function disassemble(peek: PeekFunction, address: number): DisassembledLine {
  assertAddress(address, 'Address');

  const info = getInstructionInfo(peek(address));
  if (info === undefined) {
    return dataLine(peek, address, 1, 'unimplemented');
  }

  const bytes = readBytes(peek, address, info.length);
  let text = info.mnemonic;
  if (info.operand !== 'none') {
    const low = bytes[1]!;
    let value: string;
    if (info.operand === 'n') {
      value = hex8(low);
    } else if (info.operand === 'nn') {
      value = hex16(low | (bytes[2]! << 8));
    } else {
      // 変位は符号付き 8bit。基準は次の命令のアドレス（この命令は 2 バイト）。
      const displacement = low >= 0x80 ? low - 0x100 : low;
      value = hex16(address + info.length + displacement);
    }
    text = text.replace(new RegExp(`\\b${info.operand}\\b`), value);
  }
  return { address, bytes, text, kind: 'instruction' };
}

export interface DisassembleRangeOptions {
  /**
   * アセンブルしたプログラムの対応表。あれば、行の切れ目と、命令・データの区別をこれに従う。
   */
  readonly sourceMap?: SourceMap;
  /**
   * 現在の `PC`。必ず行の先頭になり、そこは命令として解読する
   * （対応表がデータとしていても、命令の途中でも。CPU が次に実行するものを正しく見せるため）。
   */
  readonly pc?: number;
}

/** `address` より大きい先頭アドレスを持つ最初の項目の、先頭アドレス。無ければ undefined。 */
function nextEntryStart(entries: readonly SourceMapEntry[], address: number): number | undefined {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (entries[middle]!.address <= address) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return entries[low]?.address;
}

/**
 * `start` 以上 `end` 未満のアドレスから始まる行を、アドレスの順に返す。
 * 最後の行は `end` を越えて続くことがある（行を途中で切らない）。
 *
 * 行の切れ目の決め方:
 *
 * 1. `pc` は必ず行の先頭にする。そこが対応表のデータの行や、行の途中であっても、
 *    命令として解読する（切れ目をまたいでも切らない）。
 * 2. 対応表にあるアドレスは、対応表の行の切れ目に従う。
 *    - 命令の行: メモリの内容がその長さの命令なら、命令として表示する。
 *      未実装のオペコードなら、行全体を 1 行の `DB`（`'unimplemented'`）にする。
 *      長さが合わない（アセンブルの後でメモリが書き換わった）なら、3 と同じに扱う。
 *    - データの行: `DB` にする（1 行に最大 `MAX_DATA_BYTES_PER_LINE` バイト）。
 * 3. 対応表に無いアドレスは、手前から順に命令として解読する。
 *    次の切れ目（対応表の行の先頭、`pc`、アドレス空間の終わり）をまたぐ命令は命令とみなさず、
 *    切れ目までの半端なバイトを `DB` にする。
 *
 * @throws `start` が 0x0000–0xFFFF の整数でない、`end` が `start` より大きく 0x10000 以下の
 *         整数でない、`pc` が 0x0000–0xFFFF の整数でない場合。
 */
export function disassembleRange(
  peek: PeekFunction,
  start: number,
  end: number,
  options: DisassembleRangeOptions = {},
): DisassembledLine[] {
  assertAddress(start, 'Start address');
  if (!Number.isInteger(end) || end <= start || end > ADDRESS_SPACE_SIZE) {
    throw new RangeError(
      `End address must be an integer greater than start and at most 0x10000: ${end}`,
    );
  }
  const { sourceMap, pc } = options;
  if (pc !== undefined) {
    assertAddress(pc, 'PC');
  }
  const entries = sourceMap?.entries ?? [];

  const lines: DisassembledLine[] = [];
  let cursor = start;
  while (cursor < end) {
    const line = nextLine(peek, cursor, entries, sourceMap, pc);
    lines.push(line);
    cursor += line.bytes.length;
  }
  return lines;
}

/** `cursor` から始まる 1 行を決める（`disassembleRange` の 1 周ぶん）。 */
function nextLine(
  peek: PeekFunction,
  cursor: number,
  entries: readonly SourceMapEntry[],
  sourceMap: SourceMap | undefined,
  pc: number | undefined,
): DisassembledLine {
  const decoded = disassemble(peek, cursor);
  const atPc = cursor === pc;

  // cursor より後ろで、最初に来る切れ目（対応表の行の先頭、PC、アドレス空間の終わり）。
  let boundary = nextEntryStart(entries, cursor) ?? ADDRESS_SPACE_SIZE;
  if (pc !== undefined && pc > cursor && pc < boundary) {
    boundary = pc;
  }

  const entry = sourceMap?.entryAt(cursor);
  if (entry !== undefined) {
    const entryEnd = entry.address + entry.length;
    // 対応表の命令の行を、そのまま 1 行にできる場合（行の先頭にいて、行の途中に PC が無い）。
    if (entry.address === cursor && entry.kind === 'code' && entryEnd <= boundary) {
      if (decoded.kind === 'unimplemented') {
        return dataLine(peek, cursor, entry.length, 'unimplemented');
      }
      // 実装済みの命令は、下の「次の切れ目に収まるか」で決める。行と同じ長さなら必ず収まる。
      // 長さが違う（アセンブルの後でメモリが書き換わった）場合は、対応表に無いアドレスと同じ扱いになる。
    } else if (!atPc) {
      // データの行、または行の途中（PC が行の途中にあった場合の、その前後の残り）。
      const length = Math.min(entryEnd, boundary) - cursor;
      return dataLine(peek, cursor, Math.min(length, MAX_DATA_BYTES_PER_LINE));
    }
  }

  // PC にあるものは、CPU が次に実行するとおりに見せる（切れ目をまたいでも切らない）。
  if (atPc || cursor + decoded.bytes.length <= boundary) {
    return decoded;
  }
  // 切れ目をまたぐので命令ではない。切れ目までの半端なバイト（1〜2 個）をデータにする。
  return dataLine(peek, cursor, boundary - cursor);
}
