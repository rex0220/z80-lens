import { describe, expect, it } from 'vitest';

import {
  Board,
  CPU_STATE_KEYS,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  PortIOBus,
  Z80Cpu,
} from '../../../src/core';

import type {
  CpuState,
  MemoryBus,
  StepResult,
} from '../../../src/core';

describe('Phase 3: フラグ境界と命令記録の同時検証', () => {
  const cases = [
    {
      name: '0x0F + 0x01',
      opcode: 0xC6,
      a: 0x0F,
      result: 0x10,
      flags: FLAG_H,
    },
    {
      name: '0x7F + 0x01',
      opcode: 0xC6,
      a: 0x7F,
      result: 0x80,
      flags: FLAG_S | FLAG_H | FLAG_PV,
    },
    {
      name: '0x80 - 0x01',
      opcode: 0xD6,
      a: 0x80,
      result: 0x7F,
      // 結果 0x7F の非公開フラグ bit5 / bit3 も立つ
      flags: FLAG_H | FLAG_PV | FLAG_N | 0x28,
    },
    {
      name: '0xFF + 0x01',
      opcode: 0xC6,
      a: 0xFF,
      result: 0x00,
      flags: FLAG_Z | FLAG_H | FLAG_C,
    },
    {
      name: '0x00 - 0x01',
      opcode: 0xD6,
      a: 0x00,
      result: 0xFF,
      flags: FLAG_S | FLAG_H | FLAG_N | FLAG_C | 0x28,
    },
  ] as const;

  it.each(cases)(
    '$name: PC と R が同時に折り返しても記録・再生が一致する',
    ({ opcode, a, result, flags }) => {
      const board = new Board({ historyCapacity: 2 });

      // オペコードは RAM 末尾、即値は ROM 先頭
      board.memory.load(0xFFFF, [opcode]);
      board.memory.load(0x0000, [0x01]);

      board.cpu.setState({
        PC: 0xFFFF,
        R: 0xFF,
        A: a,
        F: 0xFF,
        IM: 2,
        IFF1: true,
        IFF2: false,
      });

      const before = board.cpu.getState();

      expect(board.advance()).toBe(7);

      const first = board.lastStep;
      const after = board.cpu.getState();

      expect(first).toBeDefined();
      expect(after).toEqual({
        ...before,
        A: result,
        F: flags,
        PC: 0x0001,
        R: 0x80,
      });

      expect(first?.bytes).toEqual([opcode, 0x01]);
      expect(first?.changedFlags).toBe(0xFF ^ flags);

      expect(first?.memoryReads).toEqual([
        { address: 0xFFFF, value: opcode, kind: 'fetch' },
        { address: 0x0000, value: 0x01, kind: 'fetch' },
      ]);

      expect(first?.stateChanges).toEqual([
        { key: 'A', oldValue: a, newValue: result },
        { key: 'F', oldValue: 0xFF, newValue: flags },
        { key: 'PC', oldValue: 0xFFFF, newValue: 0x0001 },
        { key: 'R', oldValue: 0xFF, newValue: 0x80 },
      ]);

      for (let round = 0; round < 3; round++) {
        board.history.seek(0);

        expect(board.cpu.getState()).toEqual(before);
        expect(board.cpu.lastResult()).toBeUndefined();
        expect(board.cpu.lastTrace).toBeUndefined();
        expect(board.lastStep).toBeUndefined();

        expect(board.step()).toEqual(first);
        expect(board.cpu.getState()).toEqual(after);
        expect(board.history.resultAt(1)).toEqual(first);
        expect(board.history.length).toBe(1);
      }
    },
  );
});

describe('Phase 3: ROM 境界・裏レジスタ・履歴の合成', () => {
  it('PUSH、EXX、EX AF、POP と Reset を連続して扱える', () => {
    const board = new Board();

    board.loadProgram({
      entry: 0x8000,
      segments: [
        {
          address: 0x8000,
          bytes: [
            0xC5, // PUSH BC
            0xD9, // EXX
            0x08, // EX AF,AF'
            0xC1, // POP BC
          ],
        },
        {
          address: 0x0000,
          bytes: [0x5A],
        },
      ],
    });

    board.cpu.setState({
      SP: 0x0001,
      B: 0x12,
      C: 0x34,
      B_: 0x56,
      C_: 0x78,
      A: 0xA5,
      A_: 0x5A,
      F: 0xFF,
      F_: 0x00,
    });

    board.dip.setValue(0x81);

    const states: CpuState[] = [board.cpu.getState()];
    const results: StepResult[] = [];

    for (let index = 0; index < 4; index++) {
      results.push(board.step());
      states.push(board.cpu.getState());
    }

    expect(results[0]?.memoryWrites).toEqual([
      {
        address: 0x0000,
        oldValue: 0x5A,
        newValue: 0x12,
        status: 'rom-protected',
      },
      {
        address: 0xFFFF,
        oldValue: 0x00,
        newValue: 0x34,
        status: 'written',
      },
    ]);

    expect(results[1]?.changedFlags).toBe(0x00);
    expect(results[2]?.changedFlags).toBe(0xFF);

    // POP の上位バイトには、書けなかった ROM の値が入る
    expect(board.cpu.getState()).toMatchObject({
      SP: 0x0001,
      B: 0x5A,
      C: 0x34,
      B_: 0x12,
      C_: 0x34,
      A: 0x5A,
      A_: 0xA5,
      F: 0x00,
      F_: 0xFF,
    });

    for (const position of [0, 4, 2, 1, 3, 0, 4]) {
      board.history.seek(position);

      expect(board.cpu.getState()).toEqual(states[position]);

      // ROM の書き込み試行を undo / redo してはいけない
      expect(board.memory.peek(0x0000)).toBe(0x5A);
      expect(board.memory.peek(0xFFFF)).toBe(
        position === 0 ? 0x00 : 0x34,
      );

      expect(board.lastStep).toEqual(
        position === 0 ? undefined : results[position - 1],
      );
    }

    board.uart.receive([0x41, 0x42]);
    board.uart.sendBreak();
    board.leds.write(0x10, 0xFF);
    board.sevenSegment.write(0x15, 0x80);

    board.reset();

    expect(board.cpu.pc).toBe(0x8000);
    expect(board.memory.peek(0x0000)).toBe(0x5A);
    expect(board.memory.peek(0xFFFF)).toBe(0x34);
    expect(board.dip.value).toBe(0x81);

    expect(board.leds.value).toBe(0x00);
    expect(board.sevenSegment.getState().digits).toEqual([
      0x00, 0x00, 0x00, 0x00,
    ]);

    expect(board.uart.peekReceived()).toEqual([]);
    expect(board.uart.getState()).toMatchObject({
      breakDetected: false,
      rxInterruptEnabled: false,
      rxDroppedCount: 0,
    });

    expect(board.history.length).toBe(0);
    expect(board.history.position).toBe(0);
    expect(board.lastStep).toBeUndefined();
    expect(board.totalSteps).toBe(0);
    expect(board.totalTStates).toBe(0);
  });

  it('SP=0 の PUSH と SP=0xFFFF の POP を同じ履歴で往復する', () => {
    const board = new Board();

    board.memory.load(0x8000, [
      0xC5,             // PUSH BC
      0x31, 0xFF, 0xFF, // LD SP,0xFFFF
      0xD1,             // POP DE
    ]);

    board.memory.load(0x0000, [0xA5]);

    board.cpu.setState({
      PC: 0x8000,
      SP: 0x0000,
      B: 0x12,
      C: 0x34,
    });

    const before = board.cpu.getState();
    const push = board.step();

    expect(board.cpu.getState().SP).toBe(0xFFFE);
    expect(push.memoryWrites.map((w) => w.address)).toEqual([
      0xFFFF, 0xFFFE,
    ]);

    board.step();

    const pop = board.step();

    expect(pop.memoryReads.map((r) => r.address)).toEqual([
      0x8004, 0xFFFF, 0x0000,
    ]);

    expect(board.cpu.getState()).toMatchObject({
      D: 0xA5,
      E: 0x12,
      SP: 0x0001,
    });

    const after = board.cpu.getState();

    board.history.seek(0);

    expect(board.cpu.getState()).toEqual(before);
    expect(board.memory.peek(0xFFFF)).toBe(0x00);
    expect(board.memory.peek(0xFFFE)).toBe(0x00);

    board.history.seek(3);

    expect(board.cpu.getState()).toEqual(after);
    expect(board.memory.peek(0xFFFF)).toBe(0x12);
    expect(board.memory.peek(0xFFFE)).toBe(0x34);
    expect(board.memory.peek(0x0000)).toBe(0xA5);
  });
});

describe('Phase 3: 例外後の記録と packed state', () => {
  it('PUSH の 2 回目の書き込みで例外が出ても古い記録を公開しない', () => {
    const bytes = new Uint8Array(0x10000);
    bytes.set([0x00, 0xC5, 0x00]);

    let writeCount = 0;

    const memory: MemoryBus = {
      read: (address) => bytes[address] ?? 0,
      peek: (address) => bytes[address] ?? 0,

      write(address, value) {
        writeCount++;

        if (writeCount === 2) {
          throw new Error('second stack write failed');
        }

        bytes[address] = value;
        return 'written';
      },
    };

    const cpu = new Z80Cpu(memory, new PortIOBus());

    cpu.setState({ SP: 0x0000, B: 0x12, C: 0x34 });

    const previous = cpu.step();

    expect(() => cpu.advance()).toThrow('second stack write failed');

    expect(cpu.lastResult()).toBeUndefined();
    expect(cpu.lastTrace).toBeUndefined();

    // 以前返された結果は独立している
    expect(previous.bytes).toEqual([0x00]);
    expect(previous.memoryWrites).toEqual([]);

    // 例外の次の正常命令に、途中までの記録が混ざらない
    expect(cpu.advance()).toBe(4);
    expect(cpu.lastResult()).toMatchObject({
      status: 'executed',
      pc: 0x0002,
      bytes: [0x00],
      memoryWrites: [],
      ioEvents: [],
    });
  });

  it('packed state の最後の有効位置を使い、前後の領域を破壊しない', () => {
    const board = new Board();
    const cpu = board.cpu;

    cpu.setState({
      A: 0xFF,
      F_: 0x81,
      IX: 0xFFFF,
      IY: 0x8000,
      SP: 0x0000,
      PC: 0xFFFF,
      IFF1: false,
      IFF2: true,
      IM: 2,
      halted: true,
    });

    const original = cpu.getState();
    const width = CPU_STATE_KEYS.length;
    const buffer = new Uint16Array(width * 2 + 1);
    buffer.fill(0xBEEF);

    const offset = width + 1;

    cpu.savePackedState(buffer, offset);

    expect(Array.from(buffer.slice(0, offset))).toEqual(
      new Array<number>(offset).fill(0xBEEF),
    );

    cpu.reset();
    cpu.advance();
    cpu.loadPackedState(buffer, offset);

    expect(cpu.getState()).toEqual(original);
    expect(cpu.lastTrace).toBeUndefined();
    expect(cpu.lastResult()).toBeUndefined();

    expect(cpu.advance()).toBe(4);
    expect(cpu.lastResult()?.status).toBe('halted');
    expect(cpu.lastResult()?.memoryReads).toEqual([]);
  });
});
