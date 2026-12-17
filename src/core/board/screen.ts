// 簡易画面（VRAM）の決まり（Stage 3a）。
//
// 画面はデバイスではなく、RAM の 0xF000–0xF3FF を 128 × 64 ドットとして読む決まりだけを置く。
// CPU の書き込みはふつうの RAM への書き込みなので、履歴に入り、巻き戻すと画面も戻る。

import { describeValue } from '../describe-value';

/** 画面の先頭の番地。 */
export const SCREEN_START = 0xF000;

/** 横の点の数。 */
export const SCREEN_WIDTH = 128;

/** 縦の点の数。 */
export const SCREEN_HEIGHT = 64;

/** 1 行のバイト数（1 バイトが横 8 点）。 */
export const SCREEN_BYTES_PER_ROW = SCREEN_WIDTH / 8;

/** 画面のバイト数（1,024）。 */
export const SCREEN_SIZE = SCREEN_BYTES_PER_ROW * SCREEN_HEIGHT;

function assertOnScreen(x: number, y: number): void {
  if (!Number.isInteger(x) || x < 0 || x >= SCREEN_WIDTH || !Number.isInteger(y) || y < 0 || y >= SCREEN_HEIGHT) {
    throw new RangeError(
      `Screen position must be integers in x 0-${SCREEN_WIDTH - 1}, y 0-${SCREEN_HEIGHT - 1}: ` +
        `x=${describeValue(x)}, y=${describeValue(y)}`,
    );
  }
}

/**
 * 点 (x, y) を持つバイトの番地。左上が (0, 0)。
 *
 * @throws 画面の外（x が 0〜127、y が 0〜63 の整数でない）場合。
 */
export function screenAddressOf(x: number, y: number): number {
  assertOnScreen(x, y);
  return SCREEN_START + y * SCREEN_BYTES_PER_ROW + (x >> 3);
}

/**
 * 点の x に当たる、バイトの中のビット（MSB が左）。このビットが 1 なら点く。
 *
 * @throws x が 0〜127 の整数でない場合。
 */
export function screenMaskOf(x: number): number {
  assertOnScreen(x, 0);
  return 0x80 >> (x & 7);
}
