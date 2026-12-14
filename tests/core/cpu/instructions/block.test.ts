import { describe, expect, it } from 'vitest';
import { Board, runBatch } from '../../../../src/core';
import { executeOne, expectedAfterEd } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

// ED のブロック命令: LDI / LDD / LDIR / LDDR、CPI / CPD / CPIR / CPDR、
// INI / IND / INIR / INDR、OUTI / OUTD / OTIR / OTDR
//
// フラグの期待値は、手で計算した値（計算の過程は、それぞれのテストのコメント）。

const ED = 0xED;

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

/** 16bit の値を、上位・下位のレジスタの組へ分ける。 */
function bc(value: number): { B: number; C: number } {
  return { B: (value >> 8) & 0xFF, C: value & 0xFF };
}
function de(value: number): { D: number; E: number } {
  return { D: (value >> 8) & 0xFF, E: value & 0xFF };
}
function hl(value: number): { H: number; L: number } {
  return { H: (value >> 8) & 0xFF, L: value & 0xFF };
}

// ---------------------------------------------------------------------------
// 転送: LDI / LDD
// ---------------------------------------------------------------------------

describe('LDI（ED A0）', () => {
  it('(HL) を (DE) へ写し、HL と DE を 1 増やし、BC を 1 減らす（Z80 マニュアルの例）。2 バイト、16 T', () => {
    // A + 値 = 0xA5 + 0x88 = 0x2D（0010 1101）: bit1 = 0 → フラグの bit5 は 0、bit3 = 1 → フラグの bit3 は 1。
    // BC = 6 ≠ 0 なので P/V = 1。F = 0x04 | 0x08 = 0x0C。
    // F が 0xFF のときは、S・Z・C（0xC1）だけを引き継ぐ → 0xC1 | 0x0C = 0xCD。
    for (const [flags, expected] of [
      [0x00, 0x0C],
      [0xFF, 0xCD],
    ] as const) {
      const { machine, before, after, result } = executeOne({
        program: [ED, 0xA0],
        state: { ...hl(0x1111), ...de(0x2222), ...bc(0x0007), F: flags },
        memory: { 0x1111: [0x88], 0x2222: [0x66] },
      });

      expect(after).toEqual(
        expectedAfterEd(before, 2, { ...hl(0x1112), ...de(0x2223), ...bc(0x0006), F: expected }),
      );
      expect([machine.memory.peek(0x1111), machine.memory.peek(0x2222)]).toEqual([0x88, 0x88]);
      expect(result.tStates).toBe(16);
      expect(result.bytes).toEqual([ED, 0xA0]);
      expect(result.memoryReads).toEqual([
        { address: 0x0000, value: ED, kind: 'fetch' },
        { address: 0x0001, value: 0xA0, kind: 'fetch' },
        { address: 0x1111, value: 0x88, kind: 'data' },
      ]);
      expect(result.memoryWrites).toEqual([
        { address: 0x2222, oldValue: 0x66, newValue: 0x88, status: 'written' },
      ]);
      expect(result.ioEvents).toEqual([]);
    }
  });

  it('BC が 0 になると P/V = 0。A は変えない', () => {
    const { after } = executeOne({
      program: [ED, 0xA0],
      state: { A: 0x00, ...hl(0x9000), ...de(0xA000), ...bc(0x0001), F: 0x04 },
      memory: { 0x9000: [0x00] },
    });
    expect([after.B, after.C, after.F, after.A]).toEqual([0x00, 0x00, 0x00, 0x00]);
  });

  it('フラグの bit5 は「A + 値」の bit1、bit3 は「A + 値」の bit3（bit5 をそのまま写すのではない）', () => {
    const cases: readonly { a: number; value: number; expected: number }[] = [
      { a: 0x00, value: 0x02, expected: 0x20 }, // bit1 → フラグの bit5
      { a: 0x00, value: 0x20, expected: 0x00 }, // bit5 は写さない
      { a: 0x00, value: 0x08, expected: 0x08 }, // bit3 → フラグの bit3
      { a: 0x01, value: 0x01, expected: 0x20 }, // 0x01 + 0x01 = 0x02
      { a: 0xFF, value: 0x0B, expected: 0x28 }, // 0xFF + 0x0B = 0x0A（下位 8bit）
    ];
    for (const { a, value, expected } of cases) {
      const { after } = executeOne({
        program: [ED, 0xA0],
        state: { A: a, ...hl(0x9000), ...de(0xA000), ...bc(0x0001), F: 0x00 },
        memory: { 0x9000: [value] },
      });
      expect(after.F, `A=${a} value=${value}`).toBe(expected);
    }
  });

  it('BC = 0 から始めると 0xFFFF になる（P/V = 1）', () => {
    const { after } = executeOne({
      program: [ED, 0xA0],
      state: { A: 0x00, ...hl(0x9000), ...de(0xA000), ...bc(0x0000) },
      memory: { 0x9000: [0x00] },
    });
    expect([after.B, after.C, after.F]).toEqual([0xFF, 0xFF, 0x04]);
  });

  it('HL と DE は 0xFFFF の次が 0x0000', () => {
    const { machine, after } = executeOne({
      origin: 0x0100,
      program: [ED, 0xA0],
      state: { ...hl(0xFFFF), ...de(0xFFFF), ...bc(0x0002) },
      memory: { 0xFFFF: [0x5A] },
    });
    expect([after.H, after.L, after.D, after.E]).toEqual([0x00, 0x00, 0x00, 0x00]);
    expect(machine.memory.peek(0xFFFF)).toBe(0x5A);
  });

  it('転送先が ROM なら、書き込みは無視されるが、レジスタは同じように進む', () => {
    const { machine, after, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [ED, 0xA0],
      state: { ...hl(0x9000), ...de(0x1000), ...bc(0x0002) },
      memory: { 0x9000: [0x77] },
    });

    expect(machine.memory.peek(0x1000)).toBe(0x00);
    expect(result.memoryWrites).toEqual([
      { address: 0x1000, oldValue: 0x00, newValue: 0x77, status: 'rom-protected' },
    ]);
    expect([after.H, after.L, after.D, after.E, after.B, after.C]).toEqual([0x90, 0x01, 0x10, 0x01, 0x00, 0x01]);
  });
});

describe('LDD（ED A8）', () => {
  it('(HL) を (DE) へ写し、HL と DE を 1 減らし、BC を 1 減らす（Z80 マニュアルの例）。2 バイト、16 T', () => {
    // A + 値 = 0xA5 + 0x88 = 0x2D。LDI と同じく F = 0x0C。
    const { machine, before, after, result } = executeOne({
      program: [ED, 0xA8],
      state: { ...hl(0x1111), ...de(0x2222), ...bc(0x0007) },
      memory: { 0x1111: [0x88], 0x2222: [0x66] },
    });

    expect(after).toEqual(
      expectedAfterEd(before, 2, { ...hl(0x1110), ...de(0x2221), ...bc(0x0006), F: 0x0C }),
    );
    expect([machine.memory.peek(0x1111), machine.memory.peek(0x2222)]).toEqual([0x88, 0x88]);
    expect(result.tStates).toBe(16);
  });

  it('HL と DE は 0x0000 の前が 0xFFFF', () => {
    const { machine, after } = executeOne({
      origin: 0x0100,
      program: [ED, 0xA8],
      state: { ...hl(0x0000), ...de(0x0000), ...bc(0x0002) },
      memory: { 0x0000: [0x5A] },
    });
    expect([after.H, after.L, after.D, after.E]).toEqual([0xFF, 0xFF, 0xFF, 0xFF]);
    expect(machine.memory.peek(0x0000)).toBe(0x5A);
  });
});

// ---------------------------------------------------------------------------
// 比較: CPI / CPD
// ---------------------------------------------------------------------------

describe('CPI（ED A1）', () => {
  it('A と (HL) を比べ、HL を 1 増やし、BC を 1 減らす（Z80 マニュアルの例: 一致して BC = 0）。2 バイト、16 T', () => {
    // 0x3B - 0x3B = 0: Z = 1、H = 0、N = 1。BC = 0 なので P/V = 0。F = 0x42。
    // C は引き継ぐ → F が 0xFF からなら 0x43。
    for (const [flags, expected] of [
      [0x00, 0x42],
      [0xFF, 0x43],
    ] as const) {
      const { machine, before, after, result } = executeOne({
        program: [ED, 0xA1],
        state: { A: 0x3B, ...hl(0x1111), ...bc(0x0001), F: flags },
        memory: { 0x1111: [0x3B] },
      });

      expect(after).toEqual(expectedAfterEd(before, 2, { ...hl(0x1112), ...bc(0x0000), F: expected }));
      expect(machine.memory.peek(0x1111)).toBe(0x3B);
      expect(result.tStates).toBe(16);
      expect(result.bytes).toEqual([ED, 0xA1]);
      expect(result.memoryReads).toEqual([
        { address: 0x0000, value: ED, kind: 'fetch' },
        { address: 0x0001, value: 0xA1, kind: 'fetch' },
        { address: 0x1111, value: 0x3B, kind: 'data' },
      ]);
      expect(result.memoryWrites).toEqual([]);
    }
  });

  it('不一致で、下位の桁から借りる: H = 1。フラグの bit5 / bit3 は「A − 値 − H」の bit1 / bit3', () => {
    // 0x10 - 0x01 = 0x0F: S = 0、Z = 0、H = 1、N = 1。BC = 1 ≠ 0 なので P/V = 1。
    // A − 値 − H = 0x0E（0000 1110）: bit1 = 1 → フラグの bit5、bit3 = 1 → フラグの bit3。
    // F = 0x20 | 0x10 | 0x08 | 0x04 | 0x02 = 0x3E。
    const { before, after } = executeOne({
      program: [ED, 0xA1],
      state: { A: 0x10, ...hl(0x9000), ...bc(0x0002), F: 0x00 },
      memory: { 0x9000: [0x01] },
    });
    expect(after).toEqual(expectedAfterEd(before, 2, { ...hl(0x9001), ...bc(0x0001), F: 0x3E }));
  });

  it('A < 値 でも C は変えない（S と H は立つ）', () => {
    // 0x00 - 0x01 = 0xFF: S = 1、H = 1。A − 値 − H = 0xFE: bit1 = 1、bit3 = 1。
    // F = 0x80 | 0x20 | 0x10 | 0x08 | 0x04 | 0x02 = 0xBE（C = 0 のまま）。
    const clear = executeOne({
      program: [ED, 0xA1],
      state: { A: 0x00, ...hl(0x9000), ...bc(0x0005), F: 0x00 },
      memory: { 0x9000: [0x01] },
    });
    expect(clear.after.F).toBe(0xBE);

    // 借りが無い比較でも、立っていた C は消えない: 0x02 - 0x01 = 0x01、F = P/V | N | C = 0x07
    const set = executeOne({
      program: [ED, 0xA1],
      state: { A: 0x02, ...hl(0x9000), ...bc(0x0005), F: 0x01 },
      memory: { 0x9000: [0x01] },
    });
    expect(set.after.F).toBe(0x07);
  });

  it('A も (HL) も変えない', () => {
    const { machine, after } = executeOne({
      program: [ED, 0xA1],
      state: { A: 0x10, ...hl(0x9000), ...bc(0x0002) },
      memory: { 0x9000: [0x01] },
    });
    expect(after.A).toBe(0x10);
    expect(machine.memory.peek(0x9000)).toBe(0x01);
  });
});

describe('CPD（ED A9）', () => {
  it('A と (HL) を比べ、HL を 1 減らし、BC を 1 減らす（Z80 マニュアルの例）。2 バイト、16 T', () => {
    const { before, after, result } = executeOne({
      program: [ED, 0xA9],
      state: { A: 0x3B, ...hl(0x1111), ...bc(0x0001), F: 0x00 },
      memory: { 0x1111: [0x3B] },
    });
    expect(after).toEqual(expectedAfterEd(before, 2, { ...hl(0x1110), ...bc(0x0000), F: 0x42 }));
    expect(result.tStates).toBe(16);
  });

  it('HL は 0x0000 の前が 0xFFFF、BC は 0 の前が 0xFFFF', () => {
    const { after } = executeOne({
      origin: 0x0100,
      program: [ED, 0xA9],
      state: { A: 0x00, ...hl(0x0000), ...bc(0x0000), F: 0x00 },
      memory: { 0x0000: [0x00] },
    });
    expect([after.H, after.L, after.B, after.C]).toEqual([0xFF, 0xFF, 0xFF, 0xFF]);
    expect(after.F).toBe(0x46); // Z、P/V（BC ≠ 0）、N
  });
});

// ---------------------------------------------------------------------------
// 入出力: INI / IND / OUTI / OUTD
// ---------------------------------------------------------------------------

describe('INI（ED A2） / IND（ED AA）', () => {
  it.each([
    { name: 'INI', opcode: 0xA2, nextHL: 0x1001 },
    { name: 'IND', opcode: 0xAA, nextHL: 0x0FFF },
  ])(
    '$name: ポート C から読んで (HL) へ書き、HL を動かし、B を 1 減らす（Z80 マニュアルの例）。2 バイト、16 T',
    ({ opcode, nextHL }) => {
      // 変わるフラグは Z（B = 0 か）と N（1）だけ: 0x00 → 0x02、0xFF → 0xBF
      for (const [flags, expected] of [
        [0x00, 0x02],
        [0xFF, 0xBF],
      ] as const) {
        const machine = createTestMachine({
          program: [ED, opcode],
          state: { B: 0x10, C: 0x07, ...hl(0x1000), F: flags, A: 0xA5 },
        });
        machine.ioDevice.setInput(0x07, 0x7B);
        const before = machine.state();

        const result = machine.step();

        expect(machine.state()).toEqual(expectedAfterEd(before, 2, { B: 0x0F, ...hl(nextHL), F: expected }));
        expect(machine.memory.peek(0x1000)).toBe(0x7B);
        expect(result.tStates).toBe(16);
        expect(result.bytes).toEqual([ED, opcode]);
        expect(result.ioEvents).toEqual([{ direction: 'in', port: 0x07, value: 0x7B }]);
        expect(result.memoryWrites).toEqual([
          { address: 0x1000, oldValue: 0x00, newValue: 0x7B, status: 'written' },
        ]);
        expect(result.memoryReads).toHaveLength(2);
        expect(machine.ioDevice.writes).toEqual([]);
      }
    },
  );

  it('B が 0 になると Z = 1。B = 0 から始めると 0xFF になる（Z = 0）', () => {
    const last = createTestMachine({ program: [ED, 0xA2], state: { B: 0x01, C: 0x07, ...hl(0x9000), F: 0x00 } });
    last.step();
    expect([last.state().B, last.state().F]).toEqual([0x00, 0x42]);

    const wrap = createTestMachine({ program: [ED, 0xA2], state: { B: 0x00, C: 0x07, ...hl(0x9000), F: 0x40 } });
    wrap.step();
    expect([wrap.state().B, wrap.state().F]).toEqual([0xFF, 0x02]);
  });

  it('C は変えない（B だけがカウンタ）。ポート番号は C', () => {
    const machine = createTestMachine({ program: [ED, 0xA2], state: { B: 0x02, C: 0x00, ...hl(0x9000) } });
    machine.ioDevice.setInput(0x00, 0x11);
    machine.ioDevice.setInput(0x02, 0x22);
    machine.step();
    expect(machine.state().C).toBe(0x00);
    expect(machine.memory.peek(0x9000)).toBe(0x11);
    expect(machine.ioDevice.reads).toEqual([0x00]);
  });
});

describe('OUTI（ED A3） / OUTD（ED AB）', () => {
  it.each([
    { name: 'OUTI', opcode: 0xA3, nextHL: 0x1001 },
    { name: 'OUTD', opcode: 0xAB, nextHL: 0x0FFF },
  ])(
    '$name: (HL) をポート C へ出し、HL を動かし、B を 1 減らす（Z80 マニュアルの例）。2 バイト、16 T',
    ({ opcode, nextHL }) => {
      for (const [flags, expected] of [
        [0x00, 0x02],
        [0xFF, 0xBF],
      ] as const) {
        const { machine, before, after, result } = executeOne({
          program: [ED, opcode],
          state: { B: 0x10, C: 0x07, ...hl(0x1000), F: flags },
          memory: { 0x1000: [0x59] },
        });

        expect(after).toEqual(expectedAfterEd(before, 2, { B: 0x0F, ...hl(nextHL), F: expected }));
        expect(machine.ioDevice.writes).toEqual([{ port: 0x07, value: 0x59 }]);
        expect(machine.ioDevice.reads).toEqual([]);
        expect(machine.memory.peek(0x1000)).toBe(0x59);
        expect(result.tStates).toBe(16);
        expect(result.bytes).toEqual([ED, opcode]);
        expect(result.ioEvents).toEqual([{ direction: 'out', port: 0x07, value: 0x59 }]);
        expect(result.memoryReads.slice(2)).toEqual([{ address: 0x1000, value: 0x59, kind: 'data' }]);
        expect(result.memoryWrites).toEqual([]);
      }
    },
  );

  it('B が 0 になると Z = 1', () => {
    const { after } = executeOne({
      program: [ED, 0xA3],
      state: { B: 0x01, C: 0x07, ...hl(0x9000), F: 0x00 },
    });
    expect([after.B, after.F]).toEqual([0x00, 0x42]);
  });
});

// ---------------------------------------------------------------------------
// くり返す形
// ---------------------------------------------------------------------------

describe('LDIR（ED B0）: 1 回のステップで 1 バイト', () => {
  function ldir() {
    const machine = createTestMachine({
      program: [ED, 0xB0, 0x76], // LDIR / HALT
      state: { A: 0x00, ...hl(0x1111), ...de(0x2222), ...bc(0x0003), F: 0x00, R: 0x20 },
    });
    machine.memory.load(0x1111, [0x88, 0x36, 0xA5]);
    machine.memory.load(0x2222, [0x66, 0x59, 0xC5]);
    return machine;
  }

  it('続けるあいだは PC を命令の先頭へ戻し、21 T。最後の 1 回は先へ進み、16 T（Z80 マニュアルの例）', () => {
    const machine = ldir();
    const before = machine.state();

    // 1 回目: 0x88 を写す。A + 値 = 0x88 → フラグの bit3。BC = 2 → P/V。F = 0x0C
    const first = machine.step();
    expect(machine.state()).toEqual(
      expectedAfterEd(before, 0, { ...hl(0x1112), ...de(0x2223), ...bc(0x0002), F: 0x0C }),
    );
    expect(first.tStates).toBe(21);
    expect(first.pc).toBe(0x0000);
    expect(first.bytes).toEqual([ED, 0xB0]);
    expect(first.memoryWrites).toEqual([{ address: 0x2222, oldValue: 0x66, newValue: 0x88, status: 'written' }]);
    expect(machine.memory.peek(0x2223)).toBe(0x59); // まだ写していない

    // 2 回目: 0x36 を写す。0x36 = 0011 0110 → bit1 = 1（フラグの bit5）、bit3 = 0。BC = 1 → P/V。F = 0x24
    const second = machine.step();
    expect(machine.state()).toEqual({
      ...before,
      ...hl(0x1113),
      ...de(0x2224),
      ...bc(0x0001),
      F: 0x24,
      PC: 0x0000,
      R: 0x24,
    });
    expect(second.tStates).toBe(21);
    expect(second.pc).toBe(0x0000);

    // 3 回目: 0xA5 を写す。0xA5 = 1010 0101 → bit1 = 0、bit3 = 0。BC = 0 → P/V = 0。F = 0x00
    const third = machine.step();
    expect(machine.state()).toEqual({
      ...before,
      ...hl(0x1114),
      ...de(0x2225),
      ...bc(0x0000),
      F: 0x00,
      PC: 0x0002,
      R: 0x26,
    });
    expect(third.tStates).toBe(16);
    expect(third.pc).toBe(0x0000);

    expect([0x2222, 0x2223, 0x2224].map((address) => machine.memory.peek(address))).toEqual([0x88, 0x36, 0xA5]);
    expect([0x1111, 0x1112, 0x1113].map((address) => machine.memory.peek(address))).toEqual([0x88, 0x36, 0xA5]);
  });

  it('HALT まで走らせると、3 回ぶん（21 + 21 + 16 T）と HALT（4 T）', () => {
    const machine = ldir();
    const summary = machine.runUntilHalt();
    expect(summary.steps).toBe(4);
    expect(summary.tStates).toBe(21 + 21 + 16 + 4);
  });

  it('BC = 1 なら、1 回で終わる（16 T、PC は次の命令へ）', () => {
    const { after, result } = executeOne({
      program: [ED, 0xB0],
      state: { ...hl(0x9000), ...de(0xA000), ...bc(0x0001) },
    });
    expect(after.PC).toBe(0x0002);
    expect(result.tStates).toBe(16);
  });

  it('BC = 0 から始めると、0xFFFF になって続く（65,536 バイトの転送の 1 回目）', () => {
    const { after, result } = executeOne({
      program: [ED, 0xB0],
      state: { A: 0x00, ...hl(0x9000), ...de(0xA000), ...bc(0x0000), F: 0x00 },
    });
    expect([after.B, after.C, after.PC, after.F]).toEqual([0xFF, 0xFF, 0x0000, 0x04]);
    expect(result.tStates).toBe(21);
  });

  it('命令が 0xFFFF と 0x0000 にまたがっていても、戻る先は 0xFFFF', () => {
    const machine = createTestMachine({
      origin: 0xFFFF,
      program: [ED],
      state: { ...hl(0x9000), ...de(0xA000), ...bc(0x0002) },
    });
    machine.memory.load(0x0000, [0xB0]);

    machine.step();
    expect(machine.state().PC).toBe(0xFFFF);
    machine.step();
    expect(machine.state().PC).toBe(0x0001);
  });

  it('転送元と転送先を 1 バイトずらすと、先頭の値で領域を埋める', () => {
    const machine = createTestMachine({
      program: [ED, 0xB0, 0x76],
      state: { ...hl(0x9000), ...de(0x9001), ...bc(0x0004) },
    });
    machine.memory.load(0x9000, [0xAA, 0x01, 0x02, 0x03, 0x04, 0x05]);
    machine.runUntilHalt();

    expect([0, 1, 2, 3, 4, 5].map((offset) => machine.memory.peek(0x9000 + offset))).toEqual([
      0xAA, 0xAA, 0xAA, 0xAA, 0xAA, 0x05,
    ]);
  });

  it('ROM と RAM の境界をまたぐ転送は、RAM の側だけに書かれる', () => {
    const machine = createTestMachine({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [ED, 0xB0, 0x76],
      state: { ...hl(0x9000), ...de(0x3FFE), ...bc(0x0004) },
    });
    machine.memory.load(0x9000, [0x11, 0x22, 0x33, 0x44]);
    const results = machine.stepN(4);

    expect(results.map((result) => result.memoryWrites[0]?.status)).toEqual([
      'rom-protected',
      'rom-protected',
      'written',
      'written',
    ]);
    expect([0x3FFE, 0x3FFF, 0x4000, 0x4001].map((address) => machine.memory.peek(address))).toEqual([
      0x00, 0x00, 0x33, 0x44,
    ]);
  });

  it('毎回フェッチし直すので、自分自身を書き換えると、次のステップでは書き換えた後の命令が実行される', () => {
    const machine = createTestMachine({
      program: [ED, 0xB0, 0x76],
      state: { ...hl(0x9000), ...de(0x0000), ...bc(0x0003) },
    });
    machine.memory.load(0x9000, [0x00, 0x00, 0x00]); // NOP を上書きしていく

    const first = machine.step(); // 0x0000 の ED を 0x00 へ書き換える
    expect(first.bytes).toEqual([ED, 0xB0]);
    expect(machine.state().PC).toBe(0x0000);

    const second = machine.step(); // もう LDIR ではない
    expect(second.bytes).toEqual([0x00]);
    expect(second.tStates).toBe(4);
    expect(machine.state().PC).toBe(0x0001);
  });
});

describe('LDDR（ED B8）', () => {
  it('後ろから前へ写す（Z80 マニュアルの例）。21 + 21 + 16 T', () => {
    const machine = createTestMachine({
      program: [ED, 0xB8, 0x76],
      state: { ...hl(0x1114), ...de(0x2225), ...bc(0x0003) },
    });
    machine.memory.load(0x1112, [0x88, 0x36, 0xA5]);
    machine.memory.load(0x2223, [0x66, 0x59, 0xC5]);

    const results = machine.stepN(3);

    expect(results.map((result) => result.tStates)).toEqual([21, 21, 16]);
    expect(results.map((result) => result.memoryWrites[0]?.address)).toEqual([0x2225, 0x2224, 0x2223]);
    const state = machine.state();
    expect([state.H, state.L, state.D, state.E, state.B, state.C]).toEqual([0x11, 0x11, 0x22, 0x22, 0x00, 0x00]);
    expect([0x2223, 0x2224, 0x2225].map((address) => machine.memory.peek(address))).toEqual([0x88, 0x36, 0xA5]);
    expect(state.PC).toBe(0x0002);
  });

  it('重なる領域を後ろへずらす（前から写すと壊れる向き）', () => {
    const machine = createTestMachine({
      program: [ED, 0xB8, 0x76],
      state: { ...hl(0x9003), ...de(0x9004), ...bc(0x0004) },
    });
    machine.memory.load(0x9000, [0x01, 0x02, 0x03, 0x04, 0xEE]);
    machine.runUntilHalt();

    expect([0, 1, 2, 3, 4].map((offset) => machine.memory.peek(0x9000 + offset))).toEqual([
      0x01, 0x01, 0x02, 0x03, 0x04,
    ]);
  });
});

describe('CPIR（ED B1） / CPDR（ED B9）', () => {
  it('CPIR: 一致するまで進む（Z80 マニュアルの例）。一致したら Z = 1 で止まり、BC が残っていれば P/V = 1', () => {
    const machine = createTestMachine({
      program: [ED, 0xB1, 0x76],
      state: { A: 0xF3, ...hl(0x1111), ...bc(0x0007), F: 0x00 },
    });
    machine.memory.load(0x1111, [0x52, 0x00, 0xF3]);
    const before = machine.state();

    // 1 回目: 0xF3 - 0x52 = 0xA1: S = 1、H = 0、bit1 = 0、bit3 = 0。BC = 6 → P/V。F = 0x80 | 0x04 | 0x02 = 0x86
    const first = machine.step();
    expect(machine.state()).toEqual(expectedAfterEd(before, 0, { ...hl(0x1112), ...bc(0x0006), F: 0x86 }));
    expect(first.tStates).toBe(21);

    const rest = machine.stepN(2);
    expect(rest.map((result) => result.tStates)).toEqual([21, 16]);

    // 3 回目: 0xF3 - 0xF3 = 0: Z = 1、N = 1。BC = 4 → P/V。F = 0x46
    const state = machine.state();
    expect([state.H, state.L, state.B, state.C, state.F, state.PC, state.A]).toEqual([
      0x11, 0x14, 0x00, 0x04, 0x46, 0x0002, 0xF3,
    ]);
  });

  it('CPIR: 見つからなければ、BC = 0 まで進んで Z = 0、P/V = 0', () => {
    const machine = createTestMachine({
      program: [ED, 0xB1, 0x76],
      state: { A: 0x01, ...hl(0x9000), ...bc(0x0002), F: 0x00 },
    });
    machine.memory.load(0x9000, [0x00, 0x00, 0x01]); // 3 バイト目は、範囲の外
    const results = machine.stepN(2);

    expect(results.map((result) => result.tStates)).toEqual([21, 16]);
    const state = machine.state();
    expect([state.H, state.L, state.B, state.C, state.F, state.PC]).toEqual([0x90, 0x02, 0x00, 0x00, 0x02, 0x0002]);
  });

  it('CPIR: 最後の 1 バイトで一致すると、Z = 1 で P/V = 0', () => {
    const { after, result } = executeOne({
      program: [ED, 0xB1],
      state: { A: 0x42, ...hl(0x9000), ...bc(0x0001), F: 0x00 },
      memory: { 0x9000: [0x42] },
    });
    expect([after.F, after.PC]).toEqual([0x42, 0x0002]);
    expect(result.tStates).toBe(16);
  });

  it('CPIR: 最初の 1 バイトで一致すると、BC が残っていても 1 回で終わる', () => {
    const { after, result } = executeOne({
      program: [ED, 0xB1],
      state: { A: 0x42, ...hl(0x9000), ...bc(0x0010), F: 0x00 },
      memory: { 0x9000: [0x42] },
    });
    expect([after.B, after.C, after.F, after.PC]).toEqual([0x00, 0x0F, 0x46, 0x0002]);
    expect(result.tStates).toBe(16);
  });

  it('CPDR: 後ろから前へ探す（Z80 マニュアルの例）', () => {
    const machine = createTestMachine({
      program: [ED, 0xB9, 0x76],
      state: { A: 0xF3, ...hl(0x1118), ...bc(0x0007), F: 0x00 },
    });
    machine.memory.load(0x1116, [0xF3, 0x00, 0x52]);
    const results = machine.stepN(3);

    expect(results.map((result) => result.tStates)).toEqual([21, 21, 16]);
    const state = machine.state();
    expect([state.H, state.L, state.B, state.C, state.F, state.PC]).toEqual([0x11, 0x15, 0x00, 0x04, 0x46, 0x0002]);
  });
});

describe('INIR（ED B2） / INDR（ED BA） / OTIR（ED B3） / OTDR（ED BB）', () => {
  it.each([
    { name: 'INIR', opcode: 0xB2, addresses: [0x1000, 0x1001, 0x1002], lastHL: 0x1003 },
    { name: 'INDR', opcode: 0xBA, addresses: [0x1000, 0x0FFF, 0x0FFE], lastHL: 0x0FFD },
  ])('$name: B が 0 になるまで、ポート C から読んで書く。21 + 21 + 16 T', ({ opcode, addresses, lastHL }) => {
    const machine = createTestMachine({
      program: [ED, opcode, 0x76],
      state: { B: 0x03, C: 0x07, ...hl(0x1000), F: 0x00 },
    });
    machine.ioDevice.setInput(0x07, 0x51);

    const results = machine.stepN(3);

    expect(results.map((result) => result.tStates)).toEqual([21, 21, 16]);
    expect(results.map((result) => result.memoryWrites[0]?.address)).toEqual(addresses);
    expect(addresses.map((address) => machine.memory.peek(address))).toEqual([0x51, 0x51, 0x51]);
    expect(machine.ioDevice.reads).toEqual([0x07, 0x07, 0x07]);
    const state = machine.state();
    expect([state.B, state.C, (state.H << 8) | state.L, state.F, state.PC]).toEqual([0x00, 0x07, lastHL, 0x42, 0x0002]);
  });

  it.each([
    { name: 'OTIR', opcode: 0xB3, start: 0x1000, expected: [0x51, 0xA9, 0x03], lastHL: 0x1003 },
    { name: 'OTDR', opcode: 0xBB, start: 0x1002, expected: [0x03, 0xA9, 0x51], lastHL: 0x0FFF },
  ])('$name: B が 0 になるまで、(HL) をポート C へ出す。21 + 21 + 16 T', ({ opcode, start, expected, lastHL }) => {
    const machine = createTestMachine({
      program: [ED, opcode, 0x76],
      state: { B: 0x03, C: 0x07, ...hl(start), F: 0x00 },
    });
    machine.memory.load(0x1000, [0x51, 0xA9, 0x03]);

    const results = machine.stepN(3);

    expect(results.map((result) => result.tStates)).toEqual([21, 21, 16]);
    expect(machine.ioDevice.writes).toEqual(expected.map((value) => ({ port: 0x07, value })));
    const state = machine.state();
    expect([state.B, state.C, (state.H << 8) | state.L, state.F, state.PC]).toEqual([0x00, 0x07, lastHL, 0x42, 0x0002]);
  });

  it('途中の回は Z = 0 で、PC は命令の先頭', () => {
    const machine = createTestMachine({
      program: [ED, 0xB3, 0x76],
      state: { B: 0x02, C: 0x07, ...hl(0x1000), F: 0x40 },
    });
    machine.step();
    expect([machine.state().B, machine.state().F, machine.state().PC]).toEqual([0x01, 0x02, 0x0000]);
  });

  it('B = 0 から始めると、0xFF になって続く（256 回の 1 回目）', () => {
    const { after, result } = executeOne({
      program: [ED, 0xB2],
      state: { B: 0x00, C: 0x07, ...hl(0x9000), F: 0x00 },
    });
    expect([after.B, after.PC, after.F]).toEqual([0xFF, 0x0000, 0x02]);
    expect(result.tStates).toBe(21);
  });
});

// ---------------------------------------------------------------------------
// 小さなプログラム
// ---------------------------------------------------------------------------

describe('ブロック命令を使う小さなプログラム', () => {
  it('LDIR でメモリの塊を写す', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x90, // LD HL,0x9000
        0x11, 0x00, 0xA0, // LD DE,0xA000
        0x01, 0x05, 0x00, // LD BC,5
        ED, 0xB0, //         LDIR
        0x76, //             HALT
      ],
    });
    machine.memory.load(0x9000, [0x48, 0x45, 0x4C, 0x4C, 0x4F, 0x21]);
    const summary = machine.runUntilHalt();

    expect([0, 1, 2, 3, 4, 5].map((offset) => machine.memory.peek(0xA000 + offset))).toEqual([
      0x48, 0x45, 0x4C, 0x4C, 0x4F, 0x00,
    ]);
    expect(summary.steps).toBe(3 + 5 + 1);
    expect(summary.tStates).toBe(10 * 3 + 21 * 4 + 16 + 4);
  });

  it('CPIR で文字列の長さを数える（0 を探し、BC の減った数から求める）', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x90, // LD HL,0x9000
        0xAF, //             XOR A
        0x47, //             LD B,A
        0x4F, //             LD C,A
        ED, 0xB1, //         CPIR
        0x76, //             HALT
      ],
    });
    machine.memory.load(0x9000, [0x48, 0x45, 0x4C, 0x4C, 0x4F, 0x00, 0x58]);
    machine.runUntilHalt();

    const state = machine.state();
    const remaining = (state.B << 8) | state.C;
    // 6 バイト（5 文字と終端の 0）を調べたので、BC は 0x10000 - 6
    expect(remaining).toBe(0xFFFA);
    expect(0xFFFF - remaining).toBe(5);
    expect((state.H << 8) | state.L).toBe(0x9006); // 終端の次
  });

  it('OTIR で文字列をポートへ送る', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x90, // LD HL,0x9000
        0x06, 0x03, //       LD B,3
        0x0E, 0x00, //       LD C,0x00
        ED, 0xB3, //         OTIR
        0x76, //             HALT
      ],
    });
    machine.memory.load(0x9000, [0x5A, 0x38, 0x30]);
    machine.runUntilHalt();

    expect(machine.ioDevice.writes).toEqual([
      { port: 0x00, value: 0x5A },
      { port: 0x00, value: 0x38 },
      { port: 0x00, value: 0x30 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// ボードの上での動き（履歴・ブレークポイント）
// ---------------------------------------------------------------------------

describe('くり返す形と、ボードの履歴・ブレークポイント', () => {
  const LDIR_AT = 0x0109;

  function boot(): Board {
    const board = new Board({ historyCapacity: 64 });
    board.loadProgram({
      entry: 0x0100,
      segments: [
        {
          address: 0x0100,
          bytes: [
            0x21, 0x0C, 0x01, // 0x0100  LD HL,0x010C
            0x11, 0x00, 0x40, // 0x0103  LD DE,0x4000
            0x01, 0x03, 0x00, // 0x0106  LD BC,3
            ED, 0xB0, //         0x0109  LDIR
            0x76, //             0x010B  HALT
            0x11, 0x22, 0x33, // 0x010C  データ
          ],
        },
      ],
    });
    return board;
  }

  function view(board: Board) {
    return {
      cpu: board.cpu.getState(),
      ram: [0x4000, 0x4001, 0x4002].map((address) => board.memory.peek(address)),
      steps: board.totalSteps,
      tStates: board.totalTStates,
    };
  }

  it('LDIR の途中で Step Back すると、1 バイトぶんだけ戻る', () => {
    const board = boot();
    for (let i = 0; i < 4; i++) {
      board.advance(); // LD × 3 と、LDIR の 1 回目
    }
    const afterFirst = view(board);
    expect(afterFirst.ram).toEqual([0x11, 0x00, 0x00]);
    expect(afterFirst.cpu.PC).toBe(LDIR_AT);

    board.advance(); // LDIR の 2 回目
    expect(view(board).ram).toEqual([0x11, 0x22, 0x00]);
    expect(view(board).cpu.PC).toBe(LDIR_AT);

    expect(board.history.stepBack()).toBe(true);
    expect(view(board)).toEqual(afterFirst);

    // 進め直すと、戻る前と同じところへ着く
    board.advance();
    board.advance();
    board.advance();
    const end = view(board);
    expect(end.ram).toEqual([0x11, 0x22, 0x33]);
    expect(end.cpu.halted).toBe(true);
    expect(end.steps).toBe(3 + 3 + 1);
    expect(end.tStates).toBe(10 * 3 + 21 * 2 + 16 + 4);
  });

  it('LDIR に置いたブレークポイントは、最初の 1 回の前だけで止まる（くり返しの途中では止まらない）', () => {
    const board = boot();
    const limits = { maxSteps: 100, breakpoints: new Set([LDIR_AT]) };

    const arrive = runBatch(board, limits);
    expect([arrive.stopReason, arrive.steps]).toEqual(['breakpoint', 3]);
    expect(view(board).ram).toEqual([0x00, 0x00, 0x00]);

    // 再開すると、くり返しの途中（PC が LDIR に戻る）では止まらず、最後まで写す
    const resumed = runBatch(board, { ...limits, ignoreBreakpointAtStart: true });
    expect([resumed.stopReason, resumed.steps]).toEqual(['halted', 4]);
    expect(view(board).ram).toEqual([0x11, 0x22, 0x33]);
  });

  it('Step で 1 回ぶん進めた後の連続実行も、くり返しの途中では止まらない', () => {
    const board = boot();
    for (let i = 0; i < 4; i++) {
      board.advance(); // LD × 3 と、LDIR の 1 回目
    }
    expect(board.cpu.pc).toBe(LDIR_AT);
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([LDIR_AT]) });
    expect([summary.stopReason, summary.steps]).toEqual(['halted', 3]);
  });

  it('過去の位置から記録を当てて進むときも、同じ決まりで止まる', () => {
    const board = boot();
    runBatch(board, { maxSteps: 100 });
    expect(board.history.length).toBe(7);
    const breakpoints = new Set([LDIR_AT]);

    board.history.seek(0);
    expect(runBatch(board, { maxSteps: 100, breakpoints })).toMatchObject({ stopReason: 'breakpoint', steps: 3 });
    expect(runBatch(board, { maxSteps: 100, breakpoints, ignoreBreakpointAtStart: true })).toMatchObject({
      stopReason: 'halted',
      steps: 4,
    });

    // くり返しの途中の位置（LDIR の 1 回目の後）から進めても、止まらない
    board.history.seek(4);
    expect(runBatch(board, { maxSteps: 100, breakpoints })).toMatchObject({ stopReason: 'halted', steps: 3 });
  });

  it('Reset した後は、もう一度、最初の 1 回の前で止まる', () => {
    const board = boot();
    const limits = { maxSteps: 100, breakpoints: new Set([LDIR_AT]) };
    runBatch(board, limits);
    runBatch(board, { ...limits, ignoreBreakpointAtStart: true });
    board.reset();
    expect(runBatch(board, limits)).toMatchObject({ stopReason: 'breakpoint', steps: 3 });
  });

  it('くり返しの後ろの命令に置いたブレークポイントでは、今までどおり止まる', () => {
    const board = boot();
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([LDIR_AT + 2]) });
    expect([summary.stopReason, summary.steps]).toEqual(['breakpoint', 6]);
    expect(view(board).ram).toEqual([0x11, 0x22, 0x33]);
  });
});

describe('くり返す命令 8 種と、ブレークポイント', () => {
  const AT = 0x0100;
  /** `AT` にくり返す命令と HALT を置き、どれも 3 回くり返す状態にする。 */
  function bootWith(opcode: number): Board {
    const board = new Board();
    board.loadProgram({ entry: AT, segments: [{ address: AT, bytes: [ED, opcode, 0x76] }] });
    // 転送・比較（下位 2 ビットが 0 / 1）は BC を、入出力（2 / 3）は B を数える。A は CPIR が見つけない値
    const isIo = (opcode & 0x02) !== 0;
    board.cpu.setState({ H: 0x90, L: 0x00, D: 0xA0, E: 0x00, A: 0x77, B: isIo ? 0x03 : 0x00, C: isIo ? 0x20 : 0x03 });
    board.history.clear();
    return board;
  }

  it.each([
    ['LDIR', 0xB0],
    ['CPIR', 0xB1],
    ['INIR', 0xB2],
    ['OTIR', 0xB3],
    ['LDDR', 0xB8],
    ['CPDR', 0xB9],
    ['INDR', 0xBA],
    ['OTDR', 0xBB],
  ])('%s: 最初の 1 回の前だけで止まり、再開すると最後までくり返す', (_name, opcode) => {
    const board = bootWith(opcode);
    const limits = { maxSteps: 100, breakpoints: new Set([AT]) };

    const arrive = runBatch(board, limits);
    expect([arrive.stopReason, arrive.steps, board.cpu.pc]).toEqual(['breakpoint', 0, AT]);

    const resumed = runBatch(board, { ...limits, ignoreBreakpointAtStart: true });
    // 3 回くり返して HALT
    expect([resumed.stopReason, resumed.steps]).toEqual(['halted', 4]);
  });

  it('PC が同じ番地へ戻る、くり返す命令でない命令（JR $）では、今までどおり毎回止まる', () => {
    const board = new Board();
    board.loadProgram({ entry: 0x0100, segments: [{ address: 0x0100, bytes: [0x18, 0xFE] }] });
    const limits = { maxSteps: 100, breakpoints: new Set([0x0100]), ignoreBreakpointAtStart: true };
    for (let i = 0; i < 3; i++) {
      expect(runBatch(board, limits)).toMatchObject({ stopReason: 'breakpoint', steps: 1 });
    }
  });

  it('同じ命令が 2 つ続くとき（LDIR / LDIR）、2 つ目のブレークポイントでは、1 つ目を終えたところで止まる', () => {
    const board = new Board();
    board.loadProgram({ entry: AT, segments: [{ address: AT, bytes: [ED, 0xB0, ED, 0xB0, 0x76] }] });
    board.cpu.setState({ H: 0x90, L: 0x00, D: 0xA0, E: 0x00, B: 0x00, C: 0x02 });
    board.history.clear();
    const second = AT + 2;
    // 1 つ目を 2 回くり返したところ。直前のステップは、別の番地の、同じバイト列の LDIR
    const arrive = runBatch(board, { maxSteps: 100, breakpoints: new Set([second]) });
    expect([arrive.stopReason, arrive.steps, board.cpu.pc]).toEqual(['breakpoint', 2, second]);
    expect(board.lastStep).toMatchObject({ status: 'executed', pc: AT, bytes: [ED, 0xB0] });
  });

  it('くり返しの中で、命令そのものを書き換えたら（LDIR → LDDR）、別の命令として止まる', () => {
    const board = new Board();
    board.loadProgram({
      entry: 0x8000,
      segments: [
        {
          address: 0x8000,
          bytes: [
            0x21, 0x10, 0x80, // 8000  LD HL,0x8010
            0x11, 0x0A, 0x80, // 8003  LD DE,0x800A（LDIR の 2 バイト目）
            0x01, 0x02, 0x00, // 8006  LD BC,2
            ED, 0xB0, //         8009  LDIR（1 回目で、自分の 2 バイト目を B8 = LDDR に書き換える）
            0x76, //             800B  HALT
            0x00, 0x00, 0x00, 0x00, // 800C
            0xB8, 0x76, //       8010  写す元
          ],
        },
      ],
    });
    const limits = { maxSteps: 100, breakpoints: new Set([0x8009]) };
    expect(runBatch(board, limits)).toMatchObject({ stopReason: 'breakpoint', steps: 3 });

    const resumed = runBatch(board, { ...limits, ignoreBreakpointAtStart: true });
    expect(resumed).toMatchObject({ stopReason: 'breakpoint', steps: 1 });
    expect([board.memory.peek(0x8009), board.memory.peek(0x800A)]).toEqual([ED, 0xB8]);
  });
});
