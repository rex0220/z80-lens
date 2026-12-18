// Stage 3b: ボードのモード（標準・CP/M）と、ボードの上の仮想ディスク（docs/architecture.md S3b-3・S3b-4）。

import { describe, expect, it, vi } from 'vitest';
import {
  Board,
  CPM_MEMORY_MAP,
  DISK_MEDIUM_SIZE,
  DISK_STATUS_CHANGED,
  STANDARD_MEMORY_MAP,
  memoryMapOf,
  runBatch,
} from '../../../src/core';
import type { BoardMode, DiskController, ProgramImage } from '../../../src/core';

function image(entry: number, segments: Record<number, ArrayLike<number>>): ProgramImage {
  return {
    entry,
    segments: Object.entries(segments).map(([address, bytes]) => ({ address: Number(address), bytes })),
  };
}

function offsetOf(track: number, sector: number): number {
  return (track * 26 + (sector - 1)) * 128;
}

function patterned(seed: number): Uint8Array {
  const bytes = new Uint8Array(DISK_MEDIUM_SIZE);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = (index * 7 + (index >> 7) * 13 + seed) & 0xFF;
  }
  return bytes;
}

function memoryBytes(board: Board, start: number, length: number): number[] {
  return Array.from({ length }, (_, offset) => board.memory.peek(start + offset));
}

function diskOf(board: Board): DiskController {
  const { disk } = board;
  if (disk === undefined) {
    throw new Error('The board has no disk');
  }
  return disk;
}

/** 止まる（HALT）まで進める。進めた命令の数を返す。 */
function runToHalt(board: Board): number {
  const summary = runBatch(board, { maxSteps: 10_000 });
  expect(summary.stopReason).toBe('halted');
  return board.history.length;
}

/**
 * ドライブ 0・トラック 2・セクタ 5 を、0x4000 から読む。
 *
 *   0000: 3E 00      LD   A,0
 *   0002: D3 30      OUT  (0x30),A    ; ドライブ
 *   0004: 3E 02      LD   A,2
 *   0006: D3 31      OUT  (0x31),A    ; トラック
 *   0008: 3E 05      LD   A,5
 *   000A: D3 32      OUT  (0x32),A    ; セクタ
 *   000C: 3E 01      LD   A,1
 *   000E: D3 33      OUT  (0x33),A    ; 読む
 *   0010: 21 00 40   LD   HL,0x4000
 *   0013: 01 34 80   LD   BC,0x8034   ; 128 回、ポート 0x34
 *   0016: ED B2      INIR
 *   0018: DB 33      IN   A,(0x33)    ; ステータス
 *   001A: 76         HALT
 */
const READ_SECTOR = image(0x0000, {
  0x0000: [
    0x3E, 0x00, 0xD3, 0x30, 0x3E, 0x02, 0xD3, 0x31, 0x3E, 0x05, 0xD3, 0x32, 0x3E, 0x01, 0xD3, 0x33, 0x21, 0x00, 0x40,
    0x01, 0x34, 0x80, 0xED, 0xB2, 0xDB, 0x33, 0x76,
  ],
});

/** READ_SECTOR の命令の数（8 + 2 + INIR の 128 回 + IN + HALT）。 */
const READ_SECTOR_STEPS = 8 + 2 + 128 + 2;

/**
 * 0x4000 からの 128 バイトを、ドライブ 1・トラック 3・セクタ 7 へ書く。
 *
 *   0000: 21 00 40   LD   HL,0x4000
 *   0003: 01 34 80   LD   BC,0x8034
 *   0006: ED B3      OTIR
 *   0008: 3E 01      LD   A,1
 *   000A: D3 30      OUT  (0x30),A
 *   000C: 3E 03      LD   A,3
 *   000E: D3 31      OUT  (0x31),A
 *   0010: 3E 07      LD   A,7
 *   0012: D3 32      OUT  (0x32),A
 *   0014: 3E 02      LD   A,2
 *   0016: D3 33      OUT  (0x33),A    ; 書く
 *   0018: DB 33      IN   A,(0x33)
 *   001A: 76         HALT
 */
const WRITE_SECTOR = image(0x0000, {
  0x0000: [
    0x21, 0x00, 0x40, 0x01, 0x34, 0x80, 0xED, 0xB3, 0x3E, 0x01, 0xD3, 0x30, 0x3E, 0x03, 0xD3, 0x31, 0x3E, 0x07, 0xD3,
    0x32, 0x3E, 0x02, 0xD3, 0x33, 0xDB, 0x33, 0x76,
  ],
  0x4000: Array.from({ length: 128 }, (_, index) => (index * 3 + 1) & 0xFF),
});

describe('Board: モード', () => {
  it('既定は標準モード（ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF）で、ディスクは無い', () => {
    for (const board of [new Board(), new Board({}), new Board({ mode: 'standard' })]) {
      expect(board.mode).toBe('standard');
      expect(board.disk).toBeUndefined();
      expect(board.memory.regions()).toEqual([
        { start: 0x0000, size: 0x4000, kind: 'rom', name: 'ROM' },
        { start: 0x4000, size: 0xC000, kind: 'ram', name: 'RAM' },
      ]);
    }
  });

  it('標準モードでは、ポート 0x30〜0x34 に何もつながっていない（読むと 0xFF、書いても何も起きない）', () => {
    const board = new Board();
    for (let port = 0x30; port <= 0x3F; port++) {
      board.io.write(port, 0x01);
      expect(board.io.read(port)).toBe(0xFF);
    }
    expect(board.io.read(0x20)).toBe(0x00); // キー入力は、つながっている
  });

  it('CP/M モードは、全 64 KB が RAM で、ディスクがある', () => {
    const board = new Board({ mode: 'cpm' });
    expect(board.mode).toBe('cpm');
    expect(board.memory.regions()).toEqual([{ start: 0x0000, size: 0x10000, kind: 'ram', name: 'RAM' }]);
    expect(board.disk?.ports).toEqual([0x30, 0x31, 0x32, 0x33, 0x34]);
    for (const address of [0x0000, 0x0005, 0x3FFF, 0x4000, 0xF000, 0xFFFF]) {
      board.memory.write(address, 0x5A);
      expect(board.memory.read(address)).toBe(0x5A);
    }
  });

  it('メモリの地図の定数', () => {
    expect(STANDARD_MEMORY_MAP).toEqual([
      { start: 0x0000, size: 0x4000, kind: 'rom', name: 'ROM' },
      { start: 0x4000, size: 0xC000, kind: 'ram', name: 'RAM' },
    ]);
    expect(CPM_MEMORY_MAP).toEqual([{ start: 0x0000, size: 0x10000, kind: 'ram', name: 'RAM' }]);
    expect(Object.isFrozen(CPM_MEMORY_MAP)).toBe(true);
    expect(Object.isFrozen(CPM_MEMORY_MAP[0])).toBe(true);
    expect(memoryMapOf('standard')).toBe(STANDARD_MEMORY_MAP);
    expect(memoryMapOf('cpm')).toBe(CPM_MEMORY_MAP);
  });

  it('知らないモードは断る', () => {
    for (const mode of ['CPM', 'cp/m', '', 0, false, null]) {
      expect(() => new Board({ mode: mode as BoardMode })).toThrow(RangeError);
    }
  });

  it('CP/M モードでも、UART・LED・DIP スイッチ・7 セグメントはつながっている', () => {
    const board = new Board({ mode: 'cpm' });
    board.io.write(0x10, 0xA5);
    expect(board.leds.getState().value).toBe(0xA5);
    board.dip.setValue(0x3C);
    expect(board.io.read(0x11)).toBe(0x3C);
    board.io.write(0x12, 0x7F);
    expect(board.sevenSegment.getState().digits[0]).toBe(0x7F);
    board.uart.receive(0x41);
    expect(board.io.read(0x01) & 0x01).toBe(0x01);
    expect(board.io.read(0x00)).toBe(0x41);
    board.io.write(0x00, 0x42);
    expect(board.uart.takeOutput()).toEqual([0x42]);
  });

  it('CP/M モードでは、キー入力（0x20）はつながっていない（押しても、読むと 0xFF。履歴にも渡さない）', () => {
    const board = new Board({ mode: 'cpm' });
    board.keys.setValue(0x11);
    expect(board.io.read(0x20)).toBe(0xFF);
    expect(board.keys.changeListener).toBeUndefined();
    expect(diskOf(board).changeListener).toBeDefined();
    // 標準モードでは、履歴に渡している。
    expect(new Board().keys.changeListener).toBeDefined();
  });

  it('CP/M モードでは、プログラムが 0x0000 からの番地にも書ける（標準モードでは ROM なので書けない）', () => {
    // LD A,0x77 / LD (0x0100),A / LD (0x4100),A / HALT
    const program = image(0x0000, { 0x0000: [0x3E, 0x77, 0x32, 0x00, 0x01, 0x32, 0x00, 0x41, 0x76] });
    const cpm = new Board({ mode: 'cpm' });
    cpm.loadProgram(program);
    runToHalt(cpm);
    expect([cpm.memory.peek(0x0100), cpm.memory.peek(0x4100)]).toEqual([0x77, 0x77]);

    const standard = new Board();
    standard.loadProgram(program);
    runToHalt(standard);
    expect([standard.memory.peek(0x0100), standard.memory.peek(0x4100)]).toEqual([0x00, 0x77]);
  });

  it('Reset は、ディスクのレジスタとバッファを戻し、ディスクの中身は残す。メモリも残る', () => {
    const board = new Board({ mode: 'cpm' });
    const disk = diskOf(board);
    disk.setMedium(0, patterned(1));
    board.loadProgram(READ_SECTOR);
    runToHalt(board);
    expect(disk.getState().track).toBe(2);

    board.reset();
    expect(disk.getState()).toEqual({ drive: 0, track: 0, sector: 1, status: 0x00, position: 0, mediumVersions: [1, 0] });
    expect([...disk.peekBuffer()]).toEqual(new Array<number>(128).fill(0x00));
    expect(disk.readMedium(0)).toEqual(patterned(1));
    expect(board.memory.peek(0x4000)).toBe(patterned(1)[offsetOf(2, 5)]);
    expect(board.history.length).toBe(0);
  });

  it('読み込み（loadProgram）は、ディスクの中身を変えない', () => {
    const board = new Board({ mode: 'cpm' });
    diskOf(board).setMedium(1, patterned(2));
    board.loadProgram(READ_SECTOR);
    expect(diskOf(board).readMedium(1)).toEqual(patterned(2));
    expect(diskOf(board).mediumVersion(1)).toBe(1);
  });
});

describe('Board: プログラムからディスクを読む・書く', () => {
  it('INIR で 1 セクタをメモリへ読む', () => {
    const board = new Board({ mode: 'cpm' });
    const medium = patterned(1);
    board.loadProgram(READ_SECTOR);
    diskOf(board).setMedium(0, medium); // 読み込みの Reset が印を消すので、その後に入れる
    expect(runToHalt(board)).toBe(READ_SECTOR_STEPS);

    const at = offsetOf(2, 5);
    expect(memoryBytes(board, 0x4000, 128)).toEqual([...medium.subarray(at, at + 128)]);
    expect(board.memory.peek(0x4080)).toBe(0x00);
    expect(board.cpu.getState().A).toBe(DISK_STATUS_CHANGED); // 誤りは無い。入れ替えの印だけ
    expect(diskOf(board).getState().position).toBe(0);
  });

  it('OTIR で 1 セクタをメモリから書く', () => {
    const board = new Board({ mode: 'cpm' });
    board.loadProgram(WRITE_SECTOR);
    runToHalt(board);

    const expected = new Uint8Array(DISK_MEDIUM_SIZE).fill(0xE5);
    for (let index = 0; index < 128; index++) {
      expected[offsetOf(3, 7) + index] = (index * 3 + 1) & 0xFF;
    }
    expect(diskOf(board).readMedium(1)).toEqual(expected);
    expect(diskOf(board).readMedium(0).every((byte) => byte === 0xE5)).toBe(true);
    expect(board.cpu.getState().A).toBe(0x00);
    expect(diskOf(board).getState().mediumVersions).toEqual([0, 1]);
  });
});

describe('Board: ディスクと履歴', () => {
  it('読んだセクタは、巻き戻すとメモリから消え、進めると戻る（ディスクのレジスタ・位置・バッファも）', () => {
    const board = new Board({ mode: 'cpm' });
    const disk = diskOf(board);
    const medium = patterned(1);
    disk.setMedium(0, medium); // 記録が無い間の入力
    board.loadProgram(READ_SECTOR);
    disk.setMedium(0, medium); // Reset が印を消したので、もう一度（やはり記録が無い間）
    runToHalt(board);
    const at = offsetOf(2, 5);
    const sector = [...medium.subarray(at, at + 128)];
    const latest = { state: disk.getState(), buffer: [...disk.peekBuffer()] };
    expect(latest.buffer).toEqual(sector);

    // 位置 8: 読むコマンドの直後。バッファには読んだセクタ、メモリはまだ空。
    board.history.seek(8);
    expect(disk.getState()).toMatchObject({ drive: 0, track: 2, sector: 5, position: 0 });
    expect([...disk.peekBuffer()]).toEqual(sector);
    expect(memoryBytes(board, 0x4000, 128)).toEqual(new Array<number>(128).fill(0x00));

    // 位置 7: 読むコマンドの前。バッファは空。
    board.history.seek(7);
    expect([...disk.peekBuffer()]).toEqual(new Array<number>(128).fill(0x00));

    // INIR の途中（10 バイトを読んだところ）。
    board.history.seek(10 + 10);
    expect(disk.getState().position).toBe(10);
    expect(memoryBytes(board, 0x4000, 12)).toEqual([...sector.slice(0, 10), 0x00, 0x00]);
    expect([board.cpu.getState().H, board.cpu.getState().L]).toEqual([0x40, 0x0A]);

    board.history.seek(0);
    expect(disk.getState()).toMatchObject({ drive: 0, track: 0, sector: 1, position: 0 });
    expect(memoryBytes(board, 0x4000, 128)).toEqual(new Array<number>(128).fill(0x00));

    board.history.seek(board.history.length);
    expect({ state: disk.getState(), buffer: [...disk.peekBuffer()] }).toEqual(latest);
    expect(memoryBytes(board, 0x4000, 128)).toEqual(sector);
  });

  it('なぞり直すとき、デバイスを読み直さない（記録を当てるだけ）', () => {
    const board = new Board({ mode: 'cpm' });
    const disk = diskOf(board);
    disk.setMedium(0, patterned(1));
    board.loadProgram(READ_SECTOR);
    runToHalt(board);
    const memory = memoryBytes(board, 0x4000, 128);

    const read = vi.spyOn(disk, 'read');
    const write = vi.spyOn(disk, 'write');
    board.history.seek(0);
    for (let step = 0; step < READ_SECTOR_STEPS; step++) {
      board.step();
    }
    expect(board.history.isAtLatest).toBe(true);
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(memoryBytes(board, 0x4000, 128)).toEqual(memory);
    expect(disk.getState().position).toBe(0);
  });

  it('書くコマンドを巻き戻しても、ディスクは書いたまま。レジスタとバッファは戻る', () => {
    const board = new Board({ mode: 'cpm' });
    const disk = diskOf(board);
    board.loadProgram(WRITE_SECTOR);
    const steps = runToHalt(board);
    const written = disk.readMedium(1);
    expect(written[offsetOf(3, 7)]).toBe(0x01);

    board.history.seek(0);
    expect(disk.getState()).toEqual({ drive: 0, track: 0, sector: 1, status: 0x00, position: 0, mediumVersions: [0, 1] });
    expect([...disk.peekBuffer()]).toEqual(new Array<number>(128).fill(0x00));
    expect(disk.readMedium(1)).toEqual(written);

    // OTIR の途中（5 バイトを書いたところ）: バッファは 5 バイトだけ。
    board.history.seek(2 + 5);
    expect(disk.getState().position).toBe(5);
    expect([...disk.peekBuffer()].slice(0, 6)).toEqual([0x01, 0x04, 0x07, 0x0A, 0x0D, 0x00]);

    board.history.seek(steps);
    expect(disk.getState()).toEqual({ drive: 1, track: 3, sector: 7, status: 0x00, position: 0, mediumVersions: [0, 1] });
    expect(disk.readMedium(1)).toEqual(written);
  });

  it('ホストの入れ替えの印は、いちばん新しい記録の後ろに付き、巻き戻すと消える', () => {
    const board = new Board({ mode: 'cpm' });
    const disk = diskOf(board);
    // IN A,(0x33) / JR 0x0000
    board.loadProgram(image(0x0000, { 0x0000: [0xDB, 0x33, 0x18, 0xFC] }));
    board.step();
    board.step(); // 位置 2
    expect(board.cpu.getState().A).toBe(0x00);
    disk.setMedium(0, patterned(1)); // 位置 2 の記録の後ろ
    board.step(); // 位置 3: 印を読む
    expect(board.cpu.getState().A).toBe(DISK_STATUS_CHANGED);

    board.history.seek(1);
    expect(disk.getState().status).toBe(0x00);
    board.history.seek(2);
    expect(disk.getState().status).toBe(DISK_STATUS_CHANGED);
    board.history.seek(3);
    expect(board.cpu.getState().A).toBe(DISK_STATUS_CHANGED);
    // ディスクの中身は、どの位置でも、入れ替えた後のもの。
    board.history.seek(0);
    expect(disk.readMedium(0)).toEqual(patterned(1));
  });

  it('履歴を記録しない間も、読み書きは同じに働く', () => {
    const board = new Board({ mode: 'cpm' });
    const medium = patterned(4);
    diskOf(board).setMedium(0, medium);
    board.history.setRecording(false);
    board.loadProgram(READ_SECTOR);
    const summary = runBatch(board, { maxSteps: 10_000 });
    expect(summary.stopReason).toBe('halted');
    const at = offsetOf(2, 5);
    expect(memoryBytes(board, 0x4000, 128)).toEqual([...medium.subarray(at, at + 128)]);
    expect(board.history.length).toBe(0);
  });
});
