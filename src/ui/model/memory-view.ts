// メモリダンプの表示内容。64KB を 16 バイト × 4096 行として扱い、見えている行だけを組み立てる。

import type { BoardMode, MemoryRegion } from '../../core';
import { LREXOS_REGIONS, memoryRegion } from '../../explain';
import type { LrexosRegion } from '../../explain';
import type { MemoryAccessKind, MemoryAccessMap } from './memory-access';

/** 1 行に並べるバイト数。 */
export const MEMORY_BYTES_PER_ROW = 16;

/** 行の数（64KB ÷ 16）。 */
export const MEMORY_ROW_COUNT = 0x10000 / MEMORY_BYTES_PER_ROW;

/** 1 行の高さ（ピクセル）。スクロール位置と行の対応に使うので、画面の行の高さと一致させる。 */
export const MEMORY_ROW_HEIGHT = 22;

/** 枠の高さが測れないとき（表示前、テスト環境）に、見えているとみなす行数。 */
export const MEMORY_DEFAULT_VISIBLE_ROWS = 16;

/** 見えている範囲の前後に、余分に組み立てておく行数（スクロールしたときに空白が見えないように）。 */
export const MEMORY_OVERSCAN_ROWS = 4;

/** アドレスが属する領域の種類。 */
export type MemoryCellKind = 'rom' | 'ram' | 'unmapped';

/**
 * 行（先頭の番地 `address`）の、名前のある番地の領域（lrexos モードの「領域」の列。docs/architecture.md S4b-7）。
 * 領域の境は 0x100 の倍数なので、16 バイトの行は 1 つの領域に収まる。ほかのモードは undefined（今のまま「RAM」など）。
 */
export function rowRegion(address: number, mode: BoardMode): LrexosRegion | undefined {
  return memoryRegion(address, mode);
}

/** 跳ぶボタンに並べる、名前のある領域（lrexos モードの 5 つ）。ほかのモードは undefined（メモリの割り当てを並べる）。 */
export function namedRegions(mode: BoardMode): readonly { readonly name: LrexosRegion; readonly start: number }[] | undefined {
  return mode === 'lrexos' ? LREXOS_REGIONS : undefined;
}

/** アドレスから領域の種類を引く関数を作る。 */
export function createRegionLookup(
  regions: readonly MemoryRegion[],
): (address: number) => MemoryCellKind {
  return (address) => {
    for (const region of regions) {
      if (address >= region.start && address < region.start + region.size) {
        return region.kind;
      }
    }
    return 'unmapped';
  };
}

/** ASCII の欄に出す文字。表示できる文字（0x20〜0x7E）以外は `.` にする。 */
export function asciiCharacter(value: number): string {
  return value >= 0x20 && value <= 0x7E ? String.fromCharCode(value) : '.';
}

export interface MemoryCell {
  readonly address: number;
  readonly value: number;
  readonly kind: MemoryCellKind;
  /** 直前の命令がこのバイトに対して行ったこと。何もしていなければ undefined。 */
  readonly access: MemoryAccessKind | undefined;
}

export interface MemoryRow {
  /** 行の先頭のアドレス（16 の倍数）。 */
  readonly address: number;
  readonly cells: readonly MemoryCell[];
  /** ASCII の欄（16 文字）。 */
  readonly ascii: string;
  /** 行の内容を表す文字列。前のフレームと同じなら、その行は描き直さなくてよい。 */
  readonly signature: string;
}

/**
 * 短く光らせる対象の読み書きか。データの読み出し・書き込み・書けなかった書き込みが対象。
 * 命令の取り出しは、毎命令起きるので対象にしない（下線の印は付く）。
 */
export function isDataAccess(access: MemoryAccessKind | undefined): boolean {
  return access !== undefined && access !== 'fetch';
}

const KIND_CODES: Readonly<Record<MemoryCellKind, string>> = { rom: 'o', ram: 'a', unmapped: 'u' };
const ACCESS_CODES: Readonly<Record<MemoryAccessKind, string>> = {
  fetch: 'f',
  read: 'r',
  write: 'w',
  blocked: 'b',
};

/** `row` 行目（0 始まり）を組み立てる。 */
export function buildMemoryRow(
  peek: (address: number) => number,
  kindOf: (address: number) => MemoryCellKind,
  accessMap: MemoryAccessMap,
  row: number,
): MemoryRow {
  const start = row * MEMORY_BYTES_PER_ROW;
  const cells: MemoryCell[] = [];
  let ascii = '';
  let signature = '';
  for (let offset = 0; offset < MEMORY_BYTES_PER_ROW; offset++) {
    const address = start + offset;
    const value = peek(address) & 0xFF;
    const kind = kindOf(address);
    const access = accessMap.get(address);
    cells.push({ address, value, kind, access });
    ascii += asciiCharacter(value);
    signature += `${value.toString(16).padStart(2, '0')}${KIND_CODES[kind]}${
      access === undefined ? '-' : ACCESS_CODES[access]
    }`;
  }
  return { address: start, cells, ascii, signature };
}

/** 組み立てる行の範囲。 */
export interface MemoryRowWindow {
  /** 最初の行（0 始まり）。 */
  readonly first: number;
  /** 行数。 */
  readonly count: number;
}

/**
 * スクロール位置から、組み立てる行の範囲を決める（見えている行と、その前後の余分）。
 *
 * @param scrollTop 枠のスクロール位置（ピクセル）。
 * @param viewportHeight 行が見えている部分の高さ（ピクセル。見出しの行は除く）。測れなければ 0。
 */
export function visibleRowWindow(scrollTop: number, viewportHeight: number): MemoryRowWindow {
  const top = Number.isFinite(scrollTop) ? Math.max(scrollTop, 0) : 0;
  const firstVisible = Math.min(Math.floor(top / MEMORY_ROW_HEIGHT), MEMORY_ROW_COUNT - 1);
  const visibleRows =
    Number.isFinite(viewportHeight) && viewportHeight > 0
      ? Math.ceil(viewportHeight / MEMORY_ROW_HEIGHT) + 1
      : MEMORY_DEFAULT_VISIBLE_ROWS;
  const first = Math.max(firstVisible - MEMORY_OVERSCAN_ROWS, 0);
  const end = Math.min(firstVisible + visibleRows + MEMORY_OVERSCAN_ROWS, MEMORY_ROW_COUNT);
  return { first, count: end - first };
}

/** スクロール位置で、枠のいちばん上に見えている行の、先頭の番地。 */
export function topAddressOfScroll(scrollTop: number): number {
  const top = Number.isFinite(scrollTop) ? Math.max(scrollTop, 0) : 0;
  return Math.min(Math.floor(top / MEMORY_ROW_HEIGHT), MEMORY_ROW_COUNT - 1) * MEMORY_BYTES_PER_ROW;
}

/** アドレスが入っている行（0 始まり）。 */
export function rowOfAddress(address: number): number {
  return (address & 0xFFFF) >> 4;
}

/** `row` 行目を枠のいちばん上に出すスクロール位置。 */
export function scrollTopOfRow(row: number): number {
  return Math.min(Math.max(row, 0), MEMORY_ROW_COUNT - 1) * MEMORY_ROW_HEIGHT;
}

/**
 * `address` の行を見せるためのスクロール位置。
 *
 * すでに見えていれば、今の位置のまま（undefined を返す）。見えていなければ、その行の上に
 * 2 行ぶんの余白を取った位置を返す（前後のバイトも一緒に見えるように）。
 *
 * 見えているのは、行の全体が、枠の中に入っているとき（上の端か下の端が、少しでも欠けていれば、見えていない）。
 * 行の途中までスクロールしていても同じ。高さが測れないときは 16 行、1 行に満たない高さは 1 行とみなす。
 */
export function scrollTopToReveal(
  address: number,
  scrollTop: number,
  viewportHeight: number,
): number | undefined {
  const row = rowOfAddress(address);
  const height =
    Number.isFinite(viewportHeight) && viewportHeight > 0
      ? Math.max(viewportHeight, MEMORY_ROW_HEIGHT)
      : MEMORY_DEFAULT_VISIBLE_ROWS * MEMORY_ROW_HEIGHT;
  const top = Math.max(scrollTop, 0);
  const rowTop = row * MEMORY_ROW_HEIGHT;
  if (rowTop >= top && rowTop + MEMORY_ROW_HEIGHT <= top + height) {
    return undefined;
  }
  return scrollTopOfRow(row - 2);
}

/**
 * 入力されたアドレスを読む。16 進数として扱い、`4000`、`0x4000`、`$4000`、`4000h` を受け付ける。
 * 空、16 進数でないもの、0xFFFF を越えるものは undefined。
 */
export function parseAddressInput(text: string): number | undefined {
  const trimmed = text.trim();
  const body = /^(?:0x|\$)?([0-9a-f]{1,4})h?$/i.exec(trimmed)?.[1];
  return body === undefined ? undefined : Number.parseInt(body, 16);
}
