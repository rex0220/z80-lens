import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCREEN_HEIGHT, SCREEN_SIZE, SCREEN_START, SCREEN_WIDTH, screenAddressOf, screenMaskOf } from '../../../src/core';
import {
  DIRECTION_NAMES,
  LETTER_KEYS,
  SCREEN_OFF_COLOR,
  SCREEN_ON_COLOR,
  countLitPixels,
  fillScreenRgba,
  keyBitOf,
  keysOf,
  readScreenBytes,
  rgbOf,
  sameScreenBytes,
} from '../../../src/ui/model/screen-view';

// 画面（VRAM）とキー入力の表示内容（docs/architecture.md S3a-4 (a)）。

const NO_MODIFIERS = { ctrlKey: false, metaKey: false, altKey: false };

/** 画面の写しから、点 (x, y) の色（RGBA の 4 つ）を読む。 */
function pixelOf(rgba: Uint8ClampedArray, x: number, y: number): number[] {
  const at = (y * SCREEN_WIDTH + x) * 4;
  return [...rgba.slice(at, at + 4)];
}

describe('readScreenBytes', () => {
  it('0xF000 から 1,024 バイトを、番地の順に読む（ほかの番地は読まない）', () => {
    const read: number[] = [];
    const bytes = readScreenBytes((address) => {
      read.push(address);
      return address & 0xFF;
    });
    expect(bytes).toHaveLength(SCREEN_SIZE);
    expect(read[0]).toBe(0xF000);
    expect(read[read.length - 1]).toBe(0xF3FF);
    expect(read).toHaveLength(1024);
    expect(read.every((address, index) => address === SCREEN_START + index)).toBe(true);
    expect([bytes[0], bytes[1], bytes[0xFF], bytes[0x100], bytes[0x3FF]]).toEqual([0x00, 0x01, 0xFF, 0x00, 0xFF]);
  });
});

describe('sameScreenBytes', () => {
  it('中身が同じなら true。前が無い・1 バイトでも違う・長さが違うなら false', () => {
    const a = Uint8Array.from({ length: SCREEN_SIZE }, (_, index) => index & 0xFF);
    expect(sameScreenBytes(undefined, a)).toBe(false);
    expect(sameScreenBytes(a, Uint8Array.from(a))).toBe(true);
    for (const at of [0, 511, SCREEN_SIZE - 1]) {
      const other = Uint8Array.from(a);
      other[at] = (other[at] ?? 0) ^ 0x01;
      expect(sameScreenBytes(a, other)).toBe(false);
    }
    expect(sameScreenBytes(a.slice(0, 10), a)).toBe(false);
  });
});

describe('countLitPixels', () => {
  it('1 のビットの数を数える', () => {
    expect(countLitPixels(new Uint8Array(SCREEN_SIZE))).toBe(0);
    expect(countLitPixels(Uint8Array.of(0x01, 0x80, 0xFF, 0xA5, 0x00))).toBe(1 + 1 + 8 + 4);
    expect(countLitPixels(new Uint8Array(SCREEN_SIZE).fill(0xFF))).toBe(SCREEN_WIDTH * SCREEN_HEIGHT);
  });
});

describe('色', () => {
  it('点の色は、テーマの色（点いている点は LED の色、消えている点はページの背景の色。純黒は使わない）', () => {
    const css = readFileSync(new URL('../../../src/ui/theme.css', import.meta.url), 'utf8');
    expect(css).toContain(`--color-led: ${SCREEN_ON_COLOR};`);
    expect(css).toContain(`--color-canvas: ${SCREEN_OFF_COLOR};`);
    expect(SCREEN_OFF_COLOR).not.toBe('#000000');
    expect(rgbOf(SCREEN_ON_COLOR)).toEqual([0x50, 0xFA, 0x7B]);
    expect(rgbOf(SCREEN_OFF_COLOR)).toEqual([0x21, 0x22, 0x2C]);
  });

  it('`#rrggbb` だけを読む', () => {
    expect(rgbOf('#0A0b0C')).toEqual([10, 11, 12]);
    for (const color of ['50fa7b', '#fff', '#50fa7b00', 'green', '#gggggg', '']) {
      expect(() => rgbOf(color)).toThrow(RangeError);
    }
  });
});

describe('fillScreenRgba', () => {
  const ON = [1, 2, 3] as const;
  const OFF = [4, 5, 6] as const;

  it('1 バイトが横 8 点で、MSB が左。1 のビットが点く。どの点も不透明', () => {
    const bytes = new Uint8Array(SCREEN_SIZE);
    bytes[0] = 0x80; // (0, 0)
    bytes[1] = 0x01; // (15, 0)
    bytes[16] = 0x40; // (1, 1)
    bytes[SCREEN_SIZE - 1] = 0x01; // (127, 63)
    const rgba = new Uint8ClampedArray(SCREEN_WIDTH * SCREEN_HEIGHT * 4);
    fillScreenRgba(bytes, rgba, ON, OFF);
    expect(pixelOf(rgba, 0, 0)).toEqual([1, 2, 3, 255]);
    expect(pixelOf(rgba, 1, 0)).toEqual([4, 5, 6, 255]);
    expect(pixelOf(rgba, 15, 0)).toEqual([1, 2, 3, 255]);
    expect(pixelOf(rgba, 14, 0)).toEqual([4, 5, 6, 255]);
    expect(pixelOf(rgba, 1, 1)).toEqual([1, 2, 3, 255]);
    expect(pixelOf(rgba, 0, 1)).toEqual([4, 5, 6, 255]);
    expect(pixelOf(rgba, 127, 63)).toEqual([1, 2, 3, 255]);
    let lit = 0;
    for (let at = 0; at < rgba.length; at += 4) {
      lit += rgba[at] === 1 ? 1 : 0;
      expect(rgba[at + 3]).toBe(255);
    }
    expect(lit).toBe(4);
  });

  it('core の決まり（番地とビット）と同じ点が点く', () => {
    for (const [x, y] of [[0, 0], [7, 0], [8, 0], [9, 2], [64, 31], [120, 40], [127, 63]] as const) {
      const bytes = new Uint8Array(SCREEN_SIZE);
      bytes[screenAddressOf(x, y) - SCREEN_START] = screenMaskOf(x);
      const rgba = new Uint8ClampedArray(SCREEN_WIDTH * SCREEN_HEIGHT * 4);
      fillScreenRgba(bytes, rgba, ON, OFF);
      expect(pixelOf(rgba, x, y)).toEqual([1, 2, 3, 255]);
      let lit = 0;
      for (let at = 0; at < rgba.length; at += 4) {
        lit += rgba[at] === 1 ? 1 : 0;
      }
      expect(lit).toBe(1);
    }
  });

  it('色を省くと、テーマの色', () => {
    const bytes = new Uint8Array(SCREEN_SIZE);
    bytes[0] = 0x80;
    const rgba = new Uint8ClampedArray(SCREEN_WIDTH * SCREEN_HEIGHT * 4);
    fillScreenRgba(bytes, rgba);
    expect(pixelOf(rgba, 0, 0)).toEqual([0x50, 0xFA, 0x7B, 255]);
    expect(pixelOf(rgba, 1, 0)).toEqual([0x21, 0x22, 0x2C, 255]);
  });

  it('大きさの合わない入れ物は断る', () => {
    const rgba = new Uint8ClampedArray(SCREEN_WIDTH * SCREEN_HEIGHT * 4);
    expect(() => fillScreenRgba(new Uint8Array(SCREEN_SIZE - 1), rgba)).toThrow(RangeError);
    expect(() => fillScreenRgba(new Uint8Array(SCREEN_SIZE), new Uint8ClampedArray(rgba.length - 4))).toThrow(RangeError);
  });
});

describe('keyBitOf', () => {
  it.each([
    ['ArrowUp', 0],
    ['ArrowDown', 1],
    ['ArrowLeft', 2],
    ['ArrowRight', 3],
    ['KeyZ', 4],
    ['KeyX', 5],
    ['KeyC', 6],
    ['KeyV', 7],
  ])('%s はビット %i', (code, bit) => {
    expect(keyBitOf({ code, ...NO_MODIFIERS })).toBe(bit);
  });

  it('ほかのキーは受けない（オブジェクトが受け継ぐ名前も）', () => {
    for (const code of ['KeyA', 'Space', 'Enter', 'Tab', 'Escape', 'Digit1', '', 'constructor', 'toString', '__proto__']) {
      expect(keyBitOf({ code, ...NO_MODIFIERS })).toBeUndefined();
    }
  });

  it('Ctrl・⌘・Alt と一緒のキーは受けない（コピーなどの操作を妨げない）。Shift は受ける', () => {
    expect(keyBitOf({ code: 'KeyC', ctrlKey: true, metaKey: false, altKey: false })).toBeUndefined();
    expect(keyBitOf({ code: 'KeyC', ctrlKey: false, metaKey: true, altKey: false })).toBeUndefined();
    expect(keyBitOf({ code: 'ArrowLeft', ctrlKey: false, metaKey: false, altKey: true })).toBeUndefined();
    expect(keyBitOf({ code: 'KeyC', ...NO_MODIFIERS, shiftKey: true } as never)).toBe(6);
  });
});

describe('keysOf', () => {
  it('ビットの順に 8 つ。bit0〜3 が方向、bit4〜7 が A〜D', () => {
    expect(DIRECTION_NAMES).toEqual(['up', 'down', 'left', 'right']);
    expect(LETTER_KEYS).toEqual(['A', 'B', 'C', 'D']);
    expect(keysOf(0x00)).toEqual([
      { bit: 0, direction: 'up', letter: undefined, pressed: false },
      { bit: 1, direction: 'down', letter: undefined, pressed: false },
      { bit: 2, direction: 'left', letter: undefined, pressed: false },
      { bit: 3, direction: 'right', letter: undefined, pressed: false },
      { bit: 4, direction: undefined, letter: 'A', pressed: false },
      { bit: 5, direction: undefined, letter: 'B', pressed: false },
      { bit: 6, direction: undefined, letter: 'C', pressed: false },
      { bit: 7, direction: undefined, letter: 'D', pressed: false },
    ]);
  });

  it('押されているビットが pressed', () => {
    expect(keysOf(0x91).map((key) => key.pressed)).toEqual([true, false, false, false, true, false, false, true]);
    expect(keysOf(0xFF).every((key) => key.pressed)).toBe(true);
  });
});
