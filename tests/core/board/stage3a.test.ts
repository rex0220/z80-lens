// Stage 3a: ボードの上のキー入力と画面（docs/architecture.md S3a-3・S3a-8）。

import { describe, expect, it } from 'vitest';
import { Board, KEY_A, KEY_LEFT, KEY_UP, SCREEN_SIZE, SCREEN_START, runBatch } from '../../../src/core';
import type { ProgramImage } from '../../../src/core';

function image(entry: number, segments: Record<number, ArrayLike<number>>): ProgramImage {
  return {
    entry,
    segments: Object.entries(segments).map(([address, bytes]) => ({ address: Number(address), bytes })),
  };
}

/**
 * キーを読んで、画面の左上のバイトに写し続ける。
 *
 *   0000: DB 20      IN  A,(0x20)
 *   0002: 32 00 F0   LD  (0xF000),A
 *   0005: 18 F9      JR  0x0000
 */
const MIRROR = image(0x0000, { 0x0000: [0xDB, 0x20, 0x32, 0x00, 0xF0, 0x18, 0xF9] });

/** 画面を 0xFF で埋めてから止まる（LD HL,0xF000 / LD (HL),0xFF / INC HL / LD A,H / CP 0xF4 / JR NZ / HALT）。 */
const FILL = image(0x0000, {
  0x0000: [0x21, 0x00, 0xF0, 0x36, 0xFF, 0x23, 0x7C, 0xFE, 0xF4, 0x20, 0xF8, 0x76],
});

function screenBytes(board: Board): number[] {
  return Array.from({ length: SCREEN_SIZE }, (_, offset) => board.memory.peek(SCREEN_START + offset));
}

describe('Board: キー入力（ポート 0x20）', () => {
  it('ポート 0x20 で読める。何も押していなければ 0x00（0xFF ではない）', () => {
    const board = new Board();
    expect(board.keys.ports).toEqual([0x20]);
    expect(board.io.read(0x20)).toBe(0x00);
    board.keys.setKey(0, true);
    board.keys.setKey(4, true);
    expect(board.io.read(0x20)).toBe(KEY_UP | KEY_A);
    // 上位のバイトが付いたポートの番号（IN A,(n) の A）でも、同じポート。
    expect(board.io.read(0x1220)).toBe(KEY_UP | KEY_A);
  });

  it('CPU が書いても変わらない', () => {
    const board = new Board();
    board.keys.setValue(0x21);
    board.io.write(0x20, 0xFF);
    expect(board.keys.value).toBe(0x21);
    expect(board.io.read(0x20)).toBe(0x21);
  });

  it('プログラムが IN A,(0x20) で読む', () => {
    const board = new Board();
    board.loadProgram(MIRROR);
    board.keys.setValue(KEY_LEFT);
    board.step();
    expect(board.cpu.getState().A).toBe(KEY_LEFT);
    board.step();
    expect(board.memory.peek(0xF000)).toBe(KEY_LEFT);
  });

  it('ボードの Reset と読み込みは、キーを変えない（DIP スイッチと同じ）', () => {
    const board = new Board();
    board.keys.setValue(0x5A);
    board.dip.setValue(0xC3);
    board.loadProgram(MIRROR);
    expect(board.keys.value).toBe(0x5A);
    board.step();
    board.reset();
    expect(board.keys.value).toBe(0x5A);
    expect(board.dip.value).toBe(0xC3);
  });

  it('割り込みを出さない（キーを押しても、INT の線は UART だけ）', () => {
    const board = new Board();
    // EI / IM 1 / JR $ … 割り込みが来れば 0x0038 へ飛ぶ。
    board.loadProgram(image(0x0000, { 0x0000: [0xFB, 0xED, 0x56, 0x18, 0xFE], 0x0038: [0x76] }));
    for (let step = 0; step < 4; step++) {
      board.step();
    }
    board.keys.setValue(0xFF);
    for (let step = 0; step < 20; step++) {
      expect(board.step().interrupt).toBeUndefined();
    }
    expect(board.cpu.getState().PC).toBe(0x0003);
  });
});

describe('Board: キー入力と履歴', () => {
  it('巻き戻すと当時のキーの状態、進めると後の状態になる', () => {
    const board = new Board();
    board.loadProgram(MIRROR);
    board.keys.setValue(0x01); // 記録が無い間の入力（これより前へは戻れない）
    board.step();
    board.step();
    board.step(); // 位置 3: VRAM = 0x01
    board.keys.setKey(4, true); // 位置 3 の記録の後ろに付く
    board.step();
    board.step(); // 位置 5: VRAM = 0x11
    board.keys.setKey(0, false); // 位置 5 の記録の後ろ
    expect(board.keys.value).toBe(0x10);

    board.history.seek(4);
    expect(board.keys.value).toBe(0x11);
    expect(board.memory.peek(0xF000)).toBe(0x01);
    board.history.seek(2);
    expect(board.keys.value).toBe(0x01);
    board.history.seek(3);
    expect(board.keys.value).toBe(0x11);
    board.history.seek(0);
    expect(board.keys.value).toBe(0x01);
    expect(board.memory.peek(0xF000)).toBe(0x00);
    board.history.seek(5);
    expect(board.keys.value).toBe(0x10);
    expect(board.memory.peek(0xF000)).toBe(0x11);
  });

  it('なぞり直しても、プログラムが読んだ値は当時のまま（実行し直さない）', () => {
    const board = new Board();
    board.loadProgram(MIRROR);
    board.step(); // IN A（0x00）
    board.keys.setValue(0x80);
    board.step(); // LD (0xF000),A … A は 0x00 のまま
    board.step(); // JR
    board.step(); // IN A（0x80）
    expect(board.cpu.getState().A).toBe(0x80);

    board.history.seek(0);
    expect(board.keys.value).toBe(0x00);
    const first = board.step();
    expect(first.pc).toBe(0x0000);
    expect(board.cpu.getState().A).toBe(0x00);
    // 位置 1 の記録の後ろの入力が、進むと当たる。
    expect(board.keys.value).toBe(0x80);
    board.step();
    board.step();
    board.step();
    expect(board.cpu.getState().A).toBe(0x80);
    expect(board.history.isAtLatest).toBe(true);
    expect(board.history.length).toBe(4);
  });

  it('連続実行の途中でキーを変えると、次の読み出しから効く', () => {
    const board = new Board();
    board.loadProgram(MIRROR);
    runBatch(board, { maxSteps: 30 });
    expect(board.memory.peek(0xF000)).toBe(0x00);
    board.keys.setValue(0x0F);
    runBatch(board, { maxSteps: 30 });
    expect(board.memory.peek(0xF000)).toBe(0x0F);
  });

  it('連続実行の区切りで変えたキーは、すぐ次の IN から読め、なぞり直しても同じ命令から見える', () => {
    const board = new Board();
    board.loadProgram(MIRROR);
    board.keys.setValue(0x01);
    runBatch(board, { maxSteps: 3 }); // IN・LD・JR
    expect(board.memory.peek(0xF000)).toBe(0x01);

    // 区切りで変える。すぐ次の 1 命令（IN）が新しい値を読む（古い値を 1 回読むことは無い）。
    board.keys.setValue(0x80);
    runBatch(board, { maxSteps: 1 });
    expect(board.cpu.getState().A).toBe(0x80);
    expect(board.memory.peek(0xF000)).toBe(0x01);
    runBatch(board, { maxSteps: 1 });
    expect(board.memory.peek(0xF000)).toBe(0x80);
    expect(board.history.length).toBe(5);

    // 位置 2（LD の後）へ戻し、連続実行でなぞる。キーの変化は、3 つ目の記録（JR）の後ろに付いている。
    board.history.seek(2);
    expect(board.keys.value).toBe(0x01);
    runBatch(board, { maxSteps: 1 });
    expect(board.keys.value).toBe(0x80);
    expect(board.cpu.getState().A).toBe(0x01);
    runBatch(board, { maxSteps: 1 });
    expect(board.cpu.getState().A).toBe(0x80);
    expect(board.memory.peek(0xF000)).toBe(0x01);
    runBatch(board, { maxSteps: 1 });
    expect(board.memory.peek(0xF000)).toBe(0x80);
    expect(board.history.isAtLatest).toBe(true);
    // なぞっただけで、記録は増えていない。
    expect(board.history.length).toBe(5);
  });
});

describe('Board: 画面（VRAM）はふつうの RAM', () => {
  it('CPU の書き込みが入り、巻き戻すと画面も戻る', () => {
    const board = new Board();
    board.loadProgram(FILL);
    expect(screenBytes(board).every((byte) => byte === 0x00)).toBe(true);
    const summary = runBatch(board, { maxSteps: 10_000 });
    expect(summary.stopReason).toBe('halted');
    expect(screenBytes(board).every((byte) => byte === 0xFF)).toBe(true);
    // 画面の外（前後のバイト）には書いていない。
    expect(board.memory.peek(SCREEN_START - 1)).toBe(0x00);
    expect(board.memory.peek(SCREEN_START + SCREEN_SIZE)).toBe(0x00);

    // 1 バイトを書くのに 5 命令（初めの LD HL を除く）。半分まで戻す。
    board.history.seek(1 + 5 * 512);
    const half = screenBytes(board);
    expect(half.slice(0, 512).every((byte) => byte === 0xFF)).toBe(true);
    expect(half.slice(512).every((byte) => byte === 0x00)).toBe(true);
    board.history.seek(0);
    expect(screenBytes(board).every((byte) => byte === 0x00)).toBe(true);
  });

  it('Reset では残り、読み込みで消える', () => {
    const board = new Board();
    board.loadProgram(FILL);
    runBatch(board, { maxSteps: 10_000 });
    board.reset();
    expect(screenBytes(board).every((byte) => byte === 0xFF)).toBe(true);
    board.loadProgram(MIRROR);
    expect(screenBytes(board).every((byte) => byte === 0x00)).toBe(true);
  });
});
