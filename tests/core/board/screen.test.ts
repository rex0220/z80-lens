// 簡易画面（VRAM）の決まり（Stage 3a。docs/architecture.md S3a-3 (c)）。

import { describe, expect, it } from 'vitest';
import {
  Board,
  SCREEN_BYTES_PER_ROW,
  SCREEN_HEIGHT,
  SCREEN_SIZE,
  SCREEN_START,
  SCREEN_WIDTH,
  screenAddressOf,
  screenMaskOf,
} from '../../../src/core';

describe('画面の決まり', () => {
  it('要件の値: 128 × 64 ドット、0xF000 から 1,024 バイト、1 行 16 バイト', () => {
    expect(SCREEN_START).toBe(0xF000);
    expect(SCREEN_WIDTH).toBe(128);
    expect(SCREEN_HEIGHT).toBe(64);
    expect(SCREEN_BYTES_PER_ROW).toBe(16);
    expect(SCREEN_SIZE).toBe(1024);
    expect(SCREEN_START + SCREEN_SIZE - 1).toBe(0xF3FF);
  });

  it.each([
    [0, 0, 0xF000, 0x80],
    [7, 0, 0xF000, 0x01],
    [8, 0, 0xF001, 0x80],
    [127, 0, 0xF00F, 0x01],
    [0, 1, 0xF010, 0x80],
    [9, 2, 0xF021, 0x40],
    [0, 63, 0xF3F0, 0x80],
    [127, 63, 0xF3FF, 0x01],
  ])('点 (%i, %i) は番地 %i のビット %i（1 バイトが横 8 点、MSB が左）', (x, y, address, mask) => {
    expect(screenAddressOf(x, y)).toBe(address);
    expect(screenMaskOf(x)).toBe(mask);
  });

  it('すべての点が、画面の中の別々のビットに当たる', () => {
    const seen = new Set<number>();
    for (let y = 0; y < SCREEN_HEIGHT; y++) {
      for (let x = 0; x < SCREEN_WIDTH; x++) {
        const address = screenAddressOf(x, y);
        expect(address).toBeGreaterThanOrEqual(SCREEN_START);
        expect(address).toBeLessThan(SCREEN_START + SCREEN_SIZE);
        seen.add(address * 256 + screenMaskOf(x));
      }
    }
    expect(seen.size).toBe(SCREEN_WIDTH * SCREEN_HEIGHT);
  });

  it.each([
    [-1, 0],
    [128, 0],
    [0, -1],
    [0, 64],
    [1.5, 0],
    [0, 1.5],
    [Number.NaN, 0],
  ])('画面の外 (%d, %d) は断る', (x, y) => {
    expect(() => screenAddressOf(x, y)).toThrow(RangeError);
  });

  it('マスクも、x が画面の外なら断る', () => {
    for (const x of [-1, 128, 0.5, Number.NaN]) {
      expect(() => screenMaskOf(x)).toThrow(RangeError);
    }
  });

  it('画面は、標準のメモリの地図の RAM の中にある（ROM にかからない）', () => {
    const board = new Board();
    const ram = board.memory.regions().find((region) => region.kind === 'ram');
    expect(ram).toBeDefined();
    expect(SCREEN_START).toBeGreaterThanOrEqual(ram?.start ?? 0x10000);
    expect(SCREEN_START + SCREEN_SIZE).toBeLessThanOrEqual((ram?.start ?? 0) + (ram?.size ?? 0));
  });
});
