import { describe, expect, it } from 'vitest';
import {
  createSourceMap,
  disassembleRange,
} from '../../src/assembler';
import { Board } from '../../src/core';

describe('PC の未実装命令と複数の対応表行', () => {
  it('4バイトの DB が次の命令行の途中まで入る', () => {
    const board = new Board();
    const pc = 0x4000;

    board.memory.load(pc, [
      0xDD, 0xCB, 0x80, 0x00,
      0xAA, 0xBB,
      0x00,
    ]);

    board.cpu.setState({ PC: pc });

    const sourceMap = createSourceMap([
      {
        line: 1,
        address: 0x4000,
        length: 1,
        kind: 'code',
      },
      {
        line: 2,
        address: 0x4001,
        length: 2,
        kind: 'code',
      },
      {
        line: 3,
        address: 0x4003,
        length: 3,
        kind: 'code',
      },
      {
        line: 4,
        address: 0x4006,
        length: 1,
        kind: 'code',
      },
    ]);

    const result = board.step();

    expect(result.status).toBe('unimplemented');

    const lines = disassembleRange(
      (address) => board.memory.peek(address),
      pc,
      0x4007,
      { sourceMap, pc },
    );

    expect(lines).toEqual([
      {
        address: 0x4000,
        bytes: result.bytes,
        text: 'DB 0xDD,0xCB,0x80,0x00',
        kind: 'unimplemented',
      },
      {
        address: 0x4004,
        bytes: [0xAA, 0xBB],
        text: 'DB 0xAA,0xBB',
        kind: 'data',
      },
      {
        address: 0x4006,
        bytes: [0x00],
        text: 'NOP',
        kind: 'instruction',
      },
    ]);

    expect(lines.flatMap((line) => line.bytes))
      .toEqual([
        0xDD, 0xCB, 0x80, 0x00,
        0xAA, 0xBB, 0x00,
      ]);
  });

  it('4バイトの DB が ROM 先頭まで一周する', () => {
    const board = new Board();
    const pc = 0xFFFE;

    board.memory.load(0xFFFE, [
      0xFD, 0xCB,
    ]);

    board.memory.load(0x0000, [
      0x7F, 0xFF,
    ]);

    board.cpu.setState({
      PC: pc,
      R: 0xFF,
      eiDelay: true,
    });

    const sourceMap = createSourceMap([
      {
        line: 1,
        address: 0x0000,
        length: 2,
        kind: 'data',
      },
      {
        line: 2,
        address: 0xFFFE,
        length: 1,
        kind: 'code',
      },
      {
        line: 3,
        address: 0xFFFF,
        length: 1,
        kind: 'code',
      },
    ]);

    const before = board.cpu.getState();
    const result = board.step();

    expect(result.status).toBe('unimplemented');
    expect(board.cpu.getState()).toEqual(before);

    const reads: number[] = [];

    const lines = disassembleRange(
      (address) => {
        reads.push(address);
        return board.memory.peek(address);
      },
      0xFFFE,
      0x10000,
      { sourceMap, pc },
    );

    expect(lines).toEqual([
      {
        address: 0xFFFE,
        bytes: [0xFD, 0xCB, 0x7F, 0xFF],
        text: 'DB 0xFD,0xCB,0x7F,0xFF',
        kind: 'unimplemented',
      },
    ]);

    expect(lines[0]?.bytes).toEqual(result.bytes);

    expect(reads).toContain(0x0000);
    expect(reads).toContain(0x0001);

    expect(
      reads.every(
        (address) =>
          address >= 0x0000 &&
          address <= 0xFFFF,
      ),
    ).toBe(true);
  });

  it('PC が元の命令行の途中にあり、次の行までまたぐ', () => {
    const board = new Board();
    const pc = 0x5001;

    board.memory.load(0x5000, [
      0xC3,
      0xDD, 0xCB, 0x00, 0x00,
      0xAA,
      0x00,
    ]);

    board.cpu.setState({ PC: pc });

    const sourceMap = createSourceMap([
      {
        line: 1,
        address: 0x5000,
        length: 3,
        kind: 'code',
      },
      {
        line: 2,
        address: 0x5003,
        length: 3,
        kind: 'code',
      },
      {
        line: 3,
        address: 0x5006,
        length: 1,
        kind: 'code',
      },
    ]);

    const result = board.step();

    expect(result.status).toBe('unimplemented');

    const lines = disassembleRange(
      (address) => board.memory.peek(address),
      0x5000,
      0x5007,
      { sourceMap, pc },
    );

    expect(
      lines.map(({ address, bytes, kind }) => ({
        address,
        bytes,
        kind,
      })),
    ).toEqual([
      {
        address: 0x5000,
        bytes: [0xC3],
        kind: 'data',
      },
      {
        address: 0x5001,
        bytes: result.bytes,
        kind: 'unimplemented',
      },
      {
        address: 0x5005,
        bytes: [0xAA],
        kind: 'data',
      },
      {
        address: 0x5006,
        bytes: [0x00],
        kind: 'instruction',
      },
    ]);
  });
});
