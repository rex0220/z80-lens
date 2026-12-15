import { describe, expect, it, vi } from 'vitest';
import {
  Board,
  STANDARD_MEMORY_MAP,
  UART_DEFAULT_RX_CAPACITY,
  decodeInstruction,
} from '../../../src/core';
import {
  createSourceMap,
  disassemble,
  disassembleRange,
} from '../../../src/assembler';
import { createTestMachine } from '../../helpers/machine';

// 公開フラグ S Z H P/V N C のみ。
// 非公開の bit3 / bit5 は比較しない。
const DOCUMENTED_FLAGS = 0xD7;

describe('Phase 4: EI 直後の未実装命令と取り出し境界', () => {
  it.each([
    { bytes: [0xDD, 0xDD] },
    { bytes: [0xDD, 0xFD] },
    { bytes: [0xFD, 0xED] },
    { bytes: [0xDD, 0xED] },
    { bytes: [0xDD, 0x00] },
    { bytes: [0xFD, 0xEB] },
    { bytes: [0xED, 0x70] },
    { bytes: [0xDD, 0xCB, 0x80, 0x00] },
    { bytes: [0xFD, 0xCB, 0x7F, 0xFF] },
  ])('EI → $bytes を 2 回試しても状態を消費しない', ({ bytes }) => {
    const m = createTestMachine({
      origin: 0xFFFE,
      program: [0xFB, bytes[0]!],
      state: {
        R: 0xFE,
        F: 0xD7,
        IX: 0x1234,
        IY: 0x5678,
        SP: 0x0000,
      },
    });
    m.memory.load(0x0000, bytes.slice(1));

    const ei = m.step();
    const savedEi = structuredClone(ei);
    const before = m.state();

    expect(before).toMatchObject({
      PC: 0xFFFF,
      R: 0xFF,
      IFF1: true,
      IFF2: true,
      eiDelay: true,
    });

    const read = vi.spyOn(m.memory, 'read');
    const write = vi.spyOn(m.memory, 'write');

    for (let attempt = 0; attempt < 2; attempt++) {
      expect(m.cpu.advance()).toBe(0);

      const result = m.cpu.lastResult();

      expect(result).toMatchObject({
        status: 'unimplemented',
        pc: 0xFFFF,
        bytes,
        tStates: 0,
        changedFlags: 0,
        stateChanges: [],
        memoryReads: [],
        memoryWrites: [],
        ioEvents: [],
      });

      expect(m.state()).toEqual(before);
      expect(ei).toEqual(savedEi);
    }

    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(m.ioDevice.reads).toEqual([]);
    expect(m.ioDevice.writes).toEqual([]);

    // 未実装命令を NOP に置き換える。
    // 次に本当に実行した命令でだけ EI 遅延が消費される。
    m.memory.load(0xFFFF, [0x00]);
    expect(m.step()).toMatchObject({
      status: 'executed',
      bytes: [0x00],
      tStates: 4,
    });

    expect(m.state()).toMatchObject({
      PC: 0x0000,
      R: 0x80,
      eiDelay: false,
    });
  });
});

describe('Phase 4: DDCB / FDCB の二重境界', () => {
  it.each([
    {
      prefix: 0xDD,
      displacement: 0x80,
      IX: 0x007F,
      IY: 0x5000,
      target: 0xFFFF,
      protectedWrite: false,
    },
    {
      prefix: 0xFD,
      displacement: 0x7F,
      IX: 0x5000,
      IY: 0xFF82,
      target: 0x0001,
      protectedWrite: true,
    },
  ])(
    'SET 0 の実効アドレスとフェッチが同時に一周する: $prefix',
    ({ prefix, displacement, IX, IY, target, protectedWrite }) => {
      const m = createTestMachine({
        regions: STANDARD_MEMORY_MAP,
        origin: 0xFFFD,
        program: [prefix, 0xCB, displacement],
        state: { IX, IY, R: 0xFF, F: 0xD7 },
      });

      m.memory.load(0x0000, [0xC6, 0x40]);

      const bytes = [prefix, 0xCB, displacement, 0xC6];
      const oldValue = m.memory.peek(target);

      const decoded = decodeInstruction(
        (address) => m.memory.peek(address),
        0xFFFD,
      );

      expect(decoded.length).toBe(4);
      expect(decoded.info?.operands).toEqual([
        { symbol: 'd', offset: 2 },
      ]);

      const result = m.step();

      expect(result).toMatchObject({
        status: 'executed',
        bytes,
        tStates: 23,
        changedFlags: 0,
      });

      expect(result.memoryReads.map((r) => r.address)).toEqual([
        0xFFFD,
        0xFFFE,
        0xFFFF,
        0x0000,
        target,
      ]);

      expect(result.memoryReads.map((r) => r.kind)).toEqual([
        'fetch',
        'fetch',
        'fetch',
        'fetch',
        'data',
      ]);

      expect(result.memoryWrites).toEqual([
        {
          address: target,
          oldValue,
          newValue: oldValue | 0x01,
          status: protectedWrite ? 'rom-protected' : 'written',
        },
      ]);

      expect(m.memory.peek(target)).toBe(
        protectedWrite ? oldValue : oldValue | 0x01,
      );

      expect(m.state()).toMatchObject({
        PC: 0x0001,
        R: 0x81,
        F: 0xD7,
        IX,
        IY,
      });

      // 書き込み先が命令の変位自身でも、記録は元の値。
      expect(m.cpu.lastResult()?.bytes).toEqual(bytes);
      expect(m.cpu.lastTrace?.accessCount).toBe(6);
    },
  );
});

describe('Phase 4: DD / FD 算術の複合境界', () => {
  it.each([
    // opcode 84 = ADD A,IXH / IYH
    { op: 0x84, a: 0x0F, operand: 0x01, out: 0x10, flags: 0x10 },
    { op: 0x84, a: 0x7F, operand: 0x01, out: 0x80, flags: 0x94 },
    { op: 0x84, a: 0xFF, operand: 0x01, out: 0x00, flags: 0x51 },

    // opcode 94 = SUB IXH / IYH
    { op: 0x94, a: 0x80, operand: 0x01, out: 0x7F, flags: 0x16 },
    { op: 0x94, a: 0x00, operand: 0x01, out: 0xFF, flags: 0x93 },

    // opcode BC = CP IXH / IYH
    { op: 0xBC, a: 0x80, operand: 0x01, out: 0x80, flags: 0x16 },
  ])(
    'PC=FFFF、R=7F、op=$op、A=$a',
    ({ op, a, operand, out, flags }) => {
      for (const prefix of [0xDD, 0xFD]) {
        const index = (operand << 8) | 0xA5;

        const m = createTestMachine({
          origin: 0xFFFF,
          program: [prefix],
          state: {
            A: a,
            F: 0xFF,
            R: 0x7F,
            IX: prefix === 0xDD ? index : 0xEE00,
            IY: prefix === 0xFD ? index : 0xDD00,
            H: 0x77,
          },
        });

        m.memory.load(0x0000, [op]);

        const before = m.state();
        const result = m.step();
        const after = m.state();

        expect(result).toMatchObject({
          status: 'executed',
          bytes: [prefix, op],
          tStates: 8,
        });

        expect(after).toMatchObject({
          PC: 0x0001,
          R: 0x01,
          A: out,
          H: 0x77,
          IX: before.IX,
          IY: before.IY,
        });

        expect(after.F & DOCUMENTED_FLAGS).toBe(flags);
        expect(result.changedFlags & DOCUMENTED_FLAGS).toBe(
          (before.F ^ flags) & DOCUMENTED_FLAGS,
        );
      }
    },
  );
});

describe('Phase 4: PC と古いソースマップの衝突', () => {
  it.each([
    {
      pc: 0xFFFF,
      originalLength: 1,
      bytes: [0xDD, 0xCB, 0x80, 0x00],
      text: 'DB 0xDD,0xCB,0x80,0x00',
    },
    {
      pc: 0x4000,
      originalLength: 3,
      bytes: [0xED, 0x00],
      text: 'DB 0xED,0x00',
    },
    {
      pc: 0x8000,
      originalLength: 2,
      bytes: [0xFD, 0xCB, 0xFF, 0xC7],
      text: 'DB 0xFD,0xCB,0xFF,0xC7',
    },
  ])(
    'PC=$pc では CPU が判定した未実装の全バイトを表示する',
    ({ pc, originalLength, bytes, text }) => {
      const m = createTestMachine({ state: { PC: pc } });

      bytes.forEach((value, offset) => {
        m.memory.load((pc + offset) & 0xFFFF, [value]);
      });

      const sourceMap = createSourceMap([
        {
          line: 1,
          address: pc,
          length: originalLength,
          kind: 'code',
        },
      ]);

      const peek = (address: number) => m.memory.peek(address);
      const cpuResult = m.step();
      const single = disassemble(peek, pc);
      const lines = disassembleRange(peek, pc, pc + 1, {
        sourceMap,
        pc,
      });

      expect(cpuResult.status).toBe('unimplemented');
      expect(cpuResult.bytes).toEqual(bytes);
      expect(single).toEqual({
        address: pc,
        bytes,
        text,
        kind: 'unimplemented',
      });

      // M-1: 現在の HEAD ではここが失敗する。
      expect(lines).toEqual([single]);
    },
  );
});

describe('Phase 4: INIR とボード全体の境界', () => {
  it('FIFO 溢れ、ROM 保護、反復、巻き戻し、Reset を組み合わせる', () => {
    const board = new Board();

    board.loadProgram({
      entry: 0xFFFA,
      segments: [
        {
          address: 0xFFFA,
          bytes: [
            0x01, 0x00, 0x02, // LD BC,0x0200
            0x21, 0xFF, 0x3F, // LD HL,0x3FFF
          ],
        },
        { address: 0x0000, bytes: [0xED, 0xB2] }, // INIR
        { address: 0x3FFF, bytes: [0xCC] },
      ],
    });

    board.dip.setValue(0x5A);

    const capacity = UART_DEFAULT_RX_CAPACITY;
    const input = new Uint8Array(capacity + 1).fill(0x41);
    input[0] = 0x12;
    input[1] = 0x34;
    input[capacity] = 0xEE;

    expect(board.uart.receive(input)).toBe(capacity);
    expect(board.uart.getState().rxDroppedCount).toBe(1);
    expect(board.uart.peekReceived()).not.toContain(0xEE);

    board.step();
    board.step();

    expect(board.cpu.pc).toBe(0x0000);

    const first = board.step();

    expect(first).toMatchObject({
      bytes: [0xED, 0xB2],
      tStates: 21,
      ioEvents: [{ direction: 'in', port: 0x00, value: 0x12 }],
      memoryWrites: [
        {
          address: 0x3FFF,
          oldValue: 0xCC,
          newValue: 0x12,
          status: 'rom-protected',
        },
      ],
    });

    expect(board.cpu.getState()).toMatchObject({
      PC: 0x0000,
      B: 0x01,
      H: 0x40,
      L: 0x00,
      R: 0x04,
    });

    expect(board.memory.peek(0x3FFF)).toBe(0xCC);

    const second = board.step();

    expect(second.tStates).toBe(16);
    expect(board.cpu.pc).toBe(0x0002);
    expect(board.memory.peek(0x4000)).toBe(0x34);

    board.history.stepBack();

    expect(board.cpu.pc).toBe(0x0000);
    expect(board.memory.peek(0x4000)).toBe(0x00);
    expect(board.memory.peek(0x3FFF)).toBe(0xCC);
    expect(board.uart.peekReceived()[0]).toBe(0x34);
    expect(board.uart.getState().rxDroppedCount).toBe(1);

    // 過去からの Step は履歴を再適用する。
    expect(board.step()).toEqual(second);
    expect(board.uart.getState().rxCount).toBe(capacity - 2);

    board.reset();

    expect(board.cpu.pc).toBe(0xFFFA);
    expect(board.cpu.getState().R).toBe(0x00);
    expect(board.dip.value).toBe(0x5A);
    expect(board.memory.peek(0x3FFF)).toBe(0xCC);
    expect(board.memory.peek(0x4000)).toBe(0x34);
    expect(board.uart.getState()).toMatchObject({
      rxCount: 0,
      rxDroppedCount: 0,
      rxInterruptEnabled: false,
      breakDetected: false,
    });
  });
});
