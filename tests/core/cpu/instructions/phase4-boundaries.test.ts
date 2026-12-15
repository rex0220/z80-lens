import { describe, expect, it, vi } from 'vitest';
import { Board } from '../../../../src/core';
import { createTestMachine } from '../../../helpers/machine';

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

// S Z - H - P/V N C
const PUBLIC_FLAGS = 0xD7;

describe('Phase 4 追加命令の複合境界値', () => {
  it.each([
    { a: 0x0F, op: 0x84, value: 0x10, f: 0x10 },
    { a: 0x7F, op: 0x84, value: 0x80, f: 0x94 },
    { a: 0x80, op: 0x94, value: 0x7F, f: 0x16 },
    { a: 0xFF, op: 0x84, value: 0x00, f: 0x51 },
  ])('IXH を使った演算 A=$a opcode=$op', ({ a, op, value, f }) => {
    const m = createTestMachine({
      program: [0xDD, op],
      state: { A: a, IX: 0x01FF, H: 0x00, F: 0xFF, R: 0xFE },
    });

    const result = m.step();

    expect(result.tStates).toBe(8);
    expect(m.state()).toMatchObject({
      A: value,
      IX: 0x01FF,
      H: 0x00,
      PC: 0x0002,
      R: 0x80,
    });
    expect(m.state().F & PUBLIC_FLAGS).toBe(f);
  });

  it('ADD A,IYL → DAA が 99 + 1 の桁上がりを引き継ぐ', () => {
    const m = createTestMachine({
      program: [0xFD, 0x85, 0x27],
      state: { A: 0x99, IY: 0xFE01, F: 0xFF },
    });

    expect(m.step().tStates).toBe(8);
    expect(m.state().A).toBe(0x9A);
    expect(m.step().tStates).toBe(4);

    expect(m.state().A).toBe(0x00);
    expect(m.state().F & PUBLIC_FLAGS).toBe(0x55);
  });

  it.each([0xDD, 0xFD])('ADD index,index は旧 N を消す prefix=%i', (prefix) => {
    const m = createTestMachine({
      program: [prefix, 0x29],
      state: { IX: 0x8800, IY: 0x8800, F: 0xC6 },
    });

    expect(m.step().tStates).toBe(15);
    expect(m.state()[prefix === 0xDD ? 'IX' : 'IY']).toBe(0x1000);
    expect(m.state().F & PUBLIC_FLAGS).toBe(0xD5);
  });

  it.each([
    { op: 0xB0, name: 'LDIR' },
    { op: 0xB8, name: 'LDDR' },
    { op: 0xB1, name: 'CPIR' },
    { op: 0xB9, name: 'CPDR' },
  ])('$name は BC=0 から正確に 65536 回で終わる', ({ op }) => {
    // 転送は同一番地。比較は 0x55 がメモリに存在しない。
    const m = createTestMachine({
      program: [0xED, op],
      state: {
        A: 0x55, B: 0, C: 0, H: 0, L: 0,
        D: 0, E: 0, R: 0xFF, F: 0x01,
      },
    });

    let total = 0;

    for (let i = 0; i < 0xFFFF; i++) {
      const spent = m.cpu.advance();
      if (spent !== 21 || m.cpu.pc !== 0x0000) {
        throw new Error(`反復 ${i + 1} 回目で早期終了`);
      }
      total += spent;
    }

    expect(m.state()).toMatchObject({ B: 0, C: 1, R: 0xFD });
    const last = m.step();

    expect(last.tStates).toBe(16);
    expect(total + last.tStates).toBe(1_376_251);
    expect(m.state()).toMatchObject({
      PC: 0x0002, B: 0, C: 0, H: 0, L: 0,
      D: 0, E: 0, R: 0xFF, A: 0x55,
    });
    expect(m.state().F & 0x05).toBe(0x01);
  });

  it.each([0xB1, 0xB9])('比較一致と BC の一周が同時に起きる ED %i', (op) => {
    const m = createTestMachine({
      origin: 0x8000,
      program: [0xED, op],
      state: { A: 0xA5, B: 0, C: 0, H: 0, L: 0, F: 0x01 },
    });
    m.memory.load(0x0000, [0xA5]);

    expect(m.step().tStates).toBe(16);
    expect(m.state()).toMatchObject({
      PC: 0x8002, B: 0xFF, C: 0xFF, A: 0xA5,
    });
    expect(m.state().F & PUBLIC_FLAGS).toBe(0x47);
  });

  it.each([
    { op: 0xB2, input: true, end: 0x4100 },
    { op: 0xBA, input: true, end: 0x3F00 },
    { op: 0xB3, input: false, end: 0x4100 },
    { op: 0xBB, input: false, end: 0x3F00 },
  ])('ED $op は PC=FFFF、B=0 から 256 回で終わる', ({ op, input, end }) => {
    const m = createTestMachine({
      origin: 0xFFFF,
      program: [0xED],
      state: { H: 0x40, L: 0, B: 0, C: 0xFF, F: 0xD5, R: 0xFF },
    });
    m.memory.load(0x0000, [op]);
    m.ioDevice.setInput(0xFF, 0xA5);

    let total = 0;

    for (let i = 0; i < 256; i++) {
      const result = m.step();
      const last = i === 255;
      total += result.tStates;

      expect(result.tStates).toBe(last ? 16 : 21);
      expect(m.state().PC).toBe(last ? 0x0001 : 0xFFFF);
      expect(m.state().B).toBe((255 - i) & 0xFF);
      expect(m.state().F & PUBLIC_FLAGS).toBe(last ? 0xD7 : 0x97);
      expect(m.state().R).toBe(0x80 | ((0x7F + 2 * (i + 1)) & 0x7F));
    }

    expect(total).toBe(5371);
    expect((m.state().H << 8) | m.state().L).toBe(end);
    expect(m.state().C).toBe(0xFF);
    expect(m.ioDevice.reads).toHaveLength(input ? 256 : 0);
    expect(m.ioDevice.writes).toHaveLength(input ? 0 : 256);
  });

  it('INI は ROM への書き込み前にポートを読む', () => {
    const m = createTestMachine({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [0xED, 0xA2],
      state: { B: 1, C: 0xFE, H: 0x3F, L: 0xFF, F: 0x95 },
    });

    m.ioDevice.setInput(0xFE, 0xA5);
    const read = vi.spyOn(m.io, 'read');
    const write = vi.spyOn(m.memory, 'write');
    const result = m.step();

    expect(read).toHaveBeenCalledBefore(write);
    expect(result.ioEvents).toEqual([
      { direction: 'in', port: 0xFE, value: 0xA5 },
    ]);
    expect(result.memoryWrites).toEqual([
      { address: 0x3FFF, oldValue: 0, newValue: 0xA5, status: 'rom-protected' },
    ]);
    expect(m.memory.peek(0x3FFF)).toBe(0);
    expect(m.state()).toMatchObject({ H: 0x40, L: 0, B: 0, F: 0xD7 });
  });

  it('OUTD はデータを読んでから出力し、HL=0 から一周する', () => {
    const m = createTestMachine({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [0xED, 0xAB],
      state: { B: 0, C: 0xFF, H: 0, L: 0, F: 0xD5 },
    });

    m.memory.load(0x0000, [0x81]);
    const order: string[] = [];
    const read = m.memory.read.bind(m.memory);

    vi.spyOn(m.memory, 'read').mockImplementation((address) => {
      if (address === 0x0000) order.push('data');
      return read(address);
    });
    vi.spyOn(m.io, 'write').mockImplementation((port, value) => {
      order.push('out');
      expect([port, value]).toEqual([0xFF, 0x81]);
    });

    expect(m.step().tStates).toBe(16);
    expect(order).toEqual(['data', 'out']);
    expect(m.state()).toMatchObject({
      H: 0xFF, L: 0xFF, B: 0xFF, C: 0xFF, F: 0x97,
    });
  });

  it.each([
    { op: 0x06, value: 0x03, f: 0x05 }, // RLC
    { op: 0x86, value: 0x80, f: 0xD7 }, // RES 0
    { op: 0xCE, value: 0x83, f: 0xD7 }, // SET 1
  ])('FDCB $op は +127 で ROM に一周しても保護される', ({ op, value, f }) => {
    const m = createTestMachine({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [0xFD, 0xCB, 0x7F, op],
      state: { IY: 0xFF81, F: 0xD7, R: 0xFF },
    });
    m.memory.load(0, [0x81]);

    const result = m.step();

    expect(result.tStates).toBe(23);
    expect(result.memoryWrites).toEqual([
      { address: 0, oldValue: 0x81, newValue: value, status: 'rom-protected' },
    ]);
    expect(m.memory.peek(0)).toBe(0x81);
    expect(m.state().R).toBe(0x81);
    expect(m.state().F & PUBLIC_FLAGS).toBe(f);
  });

  it('EX (SP),IX は SP=FFFF で上位だけ ROM 保護になる', () => {
    const m = createTestMachine({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [0xDD, 0xE3],
      state: { SP: 0xFFFF, IX: 0xABCD, F: 0xFF },
    });
    m.memory.load(0xFFFF, [0x34]);
    m.memory.load(0x0000, [0x12]);

    const result = m.step();

    expect(result.tStates).toBe(23);
    expect(m.state()).toMatchObject({ IX: 0x1234, SP: 0xFFFF, F: 0xFF });
    expect(result.memoryWrites).toEqual([
      { address: 0, oldValue: 0x12, newValue: 0xAB, status: 'rom-protected' },
      { address: 0xFFFF, oldValue: 0x34, newValue: 0xCD, status: 'written' },
    ]);
    expect([m.memory.peek(0), m.memory.peek(0xFFFF)]).toEqual([0x12, 0xCD]);
  });

  it('FIFO 溢れ後の INIR、ROM 境界、履歴、Reset が共存する', () => {
    const b = new Board();
    b.loadProgram({
      entry: 0x8000,
      segments: [{ address: 0x8000, bytes: [0xED, 0xB2] }],
    });
    b.cpu.setState({ B: 2, C: 0, H: 0x3F, L: 0xFF, F: 0xD5 });
    b.dip.setValue(0x5A);

    const capacity = b.uart.getState().rxCapacity;
    const data = new Uint8Array(capacity + 1).fill(0xA5);
    data[0] = 0x11;
    data[1] = 0x22;
    data[capacity] = 0xEE;

    expect(b.uart.receive(data)).toBe(capacity);
    expect(b.uart.getState().rxDroppedCount).toBe(1);
    b.history.clear();

    const first = b.step();
    const second = b.step();

    expect(first.memoryWrites[0]?.status).toBe('rom-protected');
    expect(second.memoryWrites[0]?.status).toBe('written');
    expect(b.memory.peek(0x3FFF)).toBe(0);
    expect(b.memory.peek(0x4000)).toBe(0x22);
    expect(b.history.length).toBe(2);

    b.history.seek(0);
    expect(b.uart.getState().rxCount).toBe(capacity);
    expect(b.memory.peek(0x4000)).toBe(0);
    expect(b.cpu.getState()).toMatchObject({ B: 2, PC: 0x8000 });

    b.history.seek(1);
    expect(b.uart.getState().rxCount).toBe(capacity - 1);
    expect(b.memory.peek(0x3FFF)).toBe(0);

    b.history.seek(2);
    expect(b.uart.getState().rxCount).toBe(capacity - 2);
    expect(b.memory.peek(0x4000)).toBe(0x22);

    b.reset();

    expect(b.cpu.pc).toBe(0x8000);
    expect(b.memory.peek(0x4000)).toBe(0x22);
    expect(b.dip.value).toBe(0x5A);
    expect(b.uart.getState()).toMatchObject({ rxCount: 0, rxDroppedCount: 0 });
    expect(b.history.length).toBe(0);
  });
});
