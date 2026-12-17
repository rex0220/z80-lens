// 画面（VRAM）とキー入力の表示内容（docs/architecture.md S3a-4）。
//
// 画面は RAM の 0xF000–0xF3FF（128 × 64 ドット）。パネルが開いている間だけ、1,024 バイトを読んで点の色にする。
// キーは、ポート 0x20 の 8 ビット（押している間 1）。

import {
  KEY_COUNT,
  SCREEN_BYTES_PER_ROW,
  SCREEN_HEIGHT,
  SCREEN_SIZE,
  SCREEN_START,
  SCREEN_WIDTH,
} from '../../core';

/** 点いている点の色（theme.css の `--color-led`）。 */
export const SCREEN_ON_COLOR = '#50fa7b';

/** 消えている点の色（theme.css の `--color-canvas`。純黒は使わない）。 */
export const SCREEN_OFF_COLOR = '#21222c';

/** 画面の 1,024 バイトを、メモリから写し取る。 */
export function readScreenBytes(peek: (address: number) => number): Uint8Array {
  const bytes = new Uint8Array(SCREEN_SIZE);
  for (let offset = 0; offset < SCREEN_SIZE; offset++) {
    bytes[offset] = peek(SCREEN_START + offset) & 0xFF;
  }
  return bytes;
}

/** 2 つの写しが同じ中身か（同じなら、描き直さない）。 */
export function sameScreenBytes(a: Uint8Array | undefined, b: Uint8Array): boolean {
  if (a === undefined || a.length !== b.length) {
    return false;
  }
  for (let index = 0; index < b.length; index++) {
    if (a[index] !== b[index]) {
      return false;
    }
  }
  return true;
}

/** 点いている点の数。 */
export function countLitPixels(bytes: Uint8Array): number {
  let count = 0;
  for (const byte of bytes) {
    let rest = byte;
    while (rest !== 0) {
      rest &= rest - 1;
      count++;
    }
  }
  return count;
}

/** `#rrggbb` を、赤・緑・青の 3 つの数にする。 */
export function rgbOf(color: string): readonly [number, number, number] {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (match === null) {
    throw new RangeError(`Color must be #rrggbb: ${color}`);
  }
  return [Number.parseInt(match[1] ?? '', 16), Number.parseInt(match[2] ?? '', 16), Number.parseInt(match[3] ?? '', 16)];
}

/**
 * 画面の写しを、RGBA の画素（128 × 64、1 点が 4 バイト）にする。
 *
 * 1 バイトが横 8 点で、MSB が左。ビットが 1 の点が `on` の色、0 の点が `off` の色。どの点も不透明。
 *
 * @throws `bytes` が 1,024 バイトでない、`rgba` が 128 × 64 × 4 バイトでない場合。
 */
export function fillScreenRgba(
  bytes: Uint8Array,
  rgba: Uint8ClampedArray,
  on: readonly [number, number, number] = rgbOf(SCREEN_ON_COLOR),
  off: readonly [number, number, number] = rgbOf(SCREEN_OFF_COLOR),
): void {
  if (bytes.length !== SCREEN_SIZE || rgba.length !== SCREEN_WIDTH * SCREEN_HEIGHT * 4) {
    throw new RangeError(`Screen buffers have the wrong size: bytes=${bytes.length}, rgba=${rgba.length}`);
  }
  let out = 0;
  for (let y = 0; y < SCREEN_HEIGHT; y++) {
    for (let column = 0; column < SCREEN_BYTES_PER_ROW; column++) {
      const byte = bytes[y * SCREEN_BYTES_PER_ROW + column] ?? 0;
      for (let mask = 0x80; mask !== 0; mask >>= 1) {
        const color = (byte & mask) !== 0 ? on : off;
        rgba[out] = color[0];
        rgba[out + 1] = color[1];
        rgba[out + 2] = color[2];
        rgba[out + 3] = 0xFF;
        out += 4;
      }
    }
  }
}

/** 方向のキーの名前（辞書のキー）。並びはビットの順（bit0〜bit3）。 */
export const DIRECTION_NAMES = ['up', 'down', 'left', 'right'] as const;

export type DirectionName = (typeof DIRECTION_NAMES)[number];

/** A〜D のキーの文字。並びはビットの順（bit4〜bit7）。どの言語でも同じ。 */
export const LETTER_KEYS = ['A', 'B', 'C', 'D'] as const;

/** キーボードのキー（`KeyboardEvent.code`。配列や IME によらない、キーの場所）と、キーのビットの番号。 */
const KEYBOARD_CODES: Readonly<Record<string, number>> = Object.freeze({
  ArrowUp: 0,
  ArrowDown: 1,
  ArrowLeft: 2,
  ArrowRight: 3,
  KeyZ: 4,
  KeyX: 5,
  KeyC: 6,
  KeyV: 7,
});

/** キーボードの出来事のうち、ここで使う部分。 */
export interface KeyboardKey {
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

/**
 * キーボードのキーに当たる、キーのビットの番号（0〜7）。当たらなければ undefined。
 *
 * Ctrl・⌘・Alt と一緒に押したキーは、ブラウザや OS の操作（コピーなど）なので、受けない。
 */
export function keyBitOf(event: KeyboardKey): number | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return undefined;
  }
  return Object.hasOwn(KEYBOARD_CODES, event.code) ? KEYBOARD_CODES[event.code] : undefined;
}

/** 1 つのキーの表示。 */
export interface KeyView {
  /** ビットの番号（0〜7）。 */
  readonly bit: number;
  /** 方向のキーなら、その名前（辞書で引く）。 */
  readonly direction: DirectionName | undefined;
  /** A〜D のキーなら、その文字。 */
  readonly letter: string | undefined;
  readonly pressed: boolean;
}

/** キーの値を、ビットの順（bit0〜bit7）の表示にする。 */
export function keysOf(value: number): KeyView[] {
  const keys: KeyView[] = [];
  for (let bit = 0; bit < KEY_COUNT; bit++) {
    keys.push({
      bit,
      direction: DIRECTION_NAMES[bit],
      letter: LETTER_KEYS[bit - DIRECTION_NAMES.length],
      pressed: ((value >> bit) & 1) === 1,
    });
  }
  return keys;
}
