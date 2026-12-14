// 行番号とアドレスの対応表。

import type { SourceMap, SourceMapEntry } from './types';

const ADDRESS_SPACE_SIZE = 0x10000;

function describe(entry: SourceMapEntry): string {
  return `line ${entry.line} at 0x${entry.address.toString(16).toUpperCase().padStart(4, '0')}`;
}

function validateEntry(entry: SourceMapEntry): void {
  const { line, address, length, kind } = entry;
  if (!Number.isInteger(line) || line < 1) {
    throw new RangeError(`Source map line must be a positive integer: ${line}`);
  }
  if (!Number.isInteger(address) || address < 0 || address >= ADDRESS_SPACE_SIZE) {
    throw new RangeError(`Source map address must be an integer in 0x0000-0xFFFF: ${address}`);
  }
  if (!Number.isInteger(length) || length < 1) {
    throw new RangeError(`Source map length must be a positive integer: ${length}`);
  }
  if (address + length > ADDRESS_SPACE_SIZE) {
    throw new RangeError(`Source map entry extends past 0xFFFF: ${describe(entry)}`);
  }
  if (kind !== 'code' && kind !== 'data') {
    throw new RangeError(`Source map kind must be 'code' or 'data': ${String(kind)}`);
  }
}

/**
 * 項目の並びから対応表を作る。
 *
 * 渡した配列は変更しない（コピーをアドレスの昇順に並べ替えて持つ）。
 *
 * @throws 行番号・アドレス・バイト数が範囲外、0xFFFF を越える、項目どうしの範囲が重なる場合。
 */
export function createSourceMap(entries: readonly SourceMapEntry[]): SourceMap {
  for (const entry of entries) {
    validateEntry(entry);
  }
  const sorted: readonly SourceMapEntry[] = Object.freeze(
    entries.map((entry) => Object.freeze({ ...entry })).sort((a, b) => a.address - b.address),
  );
  for (let index = 1; index < sorted.length; index++) {
    const previous = sorted[index - 1]!;
    const current = sorted[index]!;
    if (previous.address + previous.length > current.address) {
      throw new RangeError(
        `Source map entries overlap: ${describe(previous)} and ${describe(current)}`,
      );
    }
  }

  // sorted はアドレスの昇順なので、行ごとに最初に見つかるものが最も小さいアドレス。
  const firstAddressByLine = new Map<number, number>();
  for (const entry of sorted) {
    if (!firstAddressByLine.has(entry.line)) {
      firstAddressByLine.set(entry.line, entry.address);
    }
  }

  return {
    entries: sorted,

    addressOfLine(line: number): number | undefined {
      return firstAddressByLine.get(line);
    },

    entryAt(address: number): SourceMapEntry | undefined {
      // バイトとバイトの間（小数）を指すアドレスに、行は無い。
      if (!Number.isInteger(address)) {
        return undefined;
      }
      // address 以下で最も大きい先頭アドレスを持つ項目を、二分探索で探す。
      let low = 0;
      let high = sorted.length - 1;
      let candidate: SourceMapEntry | undefined;
      while (low <= high) {
        const middle = (low + high) >>> 1;
        const entry = sorted[middle]!;
        if (entry.address <= address) {
          candidate = entry;
          low = middle + 1;
        } else {
          high = middle - 1;
        }
      }
      if (candidate === undefined || address >= candidate.address + candidate.length) {
        return undefined;
      }
      return candidate;
    },
  };
}
