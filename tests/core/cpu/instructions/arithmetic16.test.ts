import { describe, expect, it } from 'vitest';
import type { CpuState } from '../../../../src/core';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

/**
 * `ss`: 2bit のコードと、そのレジスタに 16bit の値を入れる / 取り出す方法。
 * コードの対応は Z80 マニュアルの表（BC=0, DE=1, HL=2, SP=3）。
 */
const SS: readonly {
  name: string;
  code: number;
  set: (value: number) => Partial<CpuState>;
  get: (state: CpuState) => number;
}[] = [
  {
    name: 'BC',
    code: 0b00,
    set: (value) => ({ B: value >> 8, C: value & 0xFF }),
    get: (state) => (state.B << 8) | state.C,
  },
  {
    name: 'DE',
    code: 0b01,
    set: (value) => ({ D: value >> 8, E: value & 0xFF }),
    get: (state) => (state.D << 8) | state.E,
  },
  {
    name: 'HL',
    code: 0b10,
    set: (value) => ({ H: value >> 8, L: value & 0xFF }),
    get: (state) => (state.H << 8) | state.L,
  },
  {
    name: 'SP',
    code: 0b11,
    set: (value) => ({ SP: value }),
    get: (state) => state.SP,
  },
];

// ---------------------------------------------------------------------------
// オペコードの割り当て
// ---------------------------------------------------------------------------

describe('16bit 演算: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it.each([
    { opcode: 0x03, mnemonic: 'INC BC' },
    { opcode: 0x13, mnemonic: 'INC DE' },
    { opcode: 0x23, mnemonic: 'INC HL' },
    { opcode: 0x33, mnemonic: 'INC SP' },
    { opcode: 0x0B, mnemonic: 'DEC BC' },
    { opcode: 0x1B, mnemonic: 'DEC DE' },
    { opcode: 0x2B, mnemonic: 'DEC HL' },
    { opcode: 0x3B, mnemonic: 'DEC SP' },
    { opcode: 0x09, mnemonic: 'ADD HL,BC' },
    { opcode: 0x19, mnemonic: 'ADD HL,DE' },
    { opcode: 0x29, mnemonic: 'ADD HL,HL' },
    { opcode: 0x39, mnemonic: 'ADD HL,SP' },
  ])('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });
});

// ---------------------------------------------------------------------------
// INC ss / DEC ss
// ---------------------------------------------------------------------------

describe('INC ss', () => {
  it.each(SS)('INC $name: そのレジスタだけが +1 され、6 T ステート', ({ code, set, get }) => {
    const opcode = 0x03 | (code << 4);
    for (const value of [0x0000, 0x00FF, 0x0FFF, 0x1234, 0x7FFF, 0xFFFE, 0xFFFF]) {
      const expected = (value + 1) & 0xFFFF;
      const { before, after, result } = executeOne({
        origin: 0x0100,
        program: [opcode],
        state: set(value),
      });

      expect(after).toEqual(expectedAfter(before, 1, set(expected)));
      expect(get(after)).toBe(expected);
      expect(result.tStates).toBe(6);
      // メモリには触れない（オペコードの取り出しだけ）
      expect(result.memoryReads).toHaveLength(1);
      expect(result.memoryWrites).toEqual([]);
    }
  });

  it('下位バイトから上位バイトへ桁上げする（0x00FF → 0x0100）', () => {
    const { after } = executeOne({ program: [0x03], state: { B: 0x00, C: 0xFF } });
    expect([after.B, after.C]).toEqual([0x01, 0x00]);
  });

  it('0xFFFF の次は 0x0000 で、Z も C も立たない', () => {
    const { after, result } = executeOne({
      program: [0x23],
      state: { H: 0xFF, L: 0xFF, F: 0x00 },
    });
    expect([after.H, after.L]).toEqual([0x00, 0x00]);
    expect(after.F).toBe(0x00);
    expect(result.changedFlags).toBe(0x00);
  });
});

describe('DEC ss', () => {
  it.each(SS)('DEC $name: そのレジスタだけが -1 され、6 T ステート', ({ code, set, get }) => {
    const opcode = 0x0B | (code << 4);
    for (const value of [0x0000, 0x0001, 0x0100, 0x1000, 0x1234, 0x8000, 0xFFFF]) {
      const expected = (value - 1) & 0xFFFF;
      const { before, after, result } = executeOne({
        origin: 0x0100,
        program: [opcode],
        state: set(value),
      });

      expect(after).toEqual(expectedAfter(before, 1, set(expected)));
      expect(get(after)).toBe(expected);
      expect(result.tStates).toBe(6);
      expect(result.memoryReads).toHaveLength(1);
      expect(result.memoryWrites).toEqual([]);
    }
  });

  it('上位バイトから借りる（0x0100 → 0x00FF）', () => {
    const { after } = executeOne({ program: [0x1B], state: { D: 0x01, E: 0x00 } });
    expect([after.D, after.E]).toEqual([0x00, 0xFF]);
  });

  it('0x0000 の前は 0xFFFF で、フラグは変わらない', () => {
    const { after } = executeOne({ program: [0x0B], state: { B: 0x00, C: 0x00, F: 0x00 } });
    expect([after.B, after.C]).toEqual([0xFF, 0xFF]);
    expect(after.F).toBe(0x00);
  });

  it('0x0001 から 0x0000 になっても Z は立たない（8bit の DEC との違い）', () => {
    const { after } = executeOne({ program: [0x0B], state: { B: 0x00, C: 0x01, F: 0x00 } });
    expect([after.B, after.C]).toEqual([0x00, 0x00]);
    expect(after.F).toBe(0x00);
  });
});

describe('INC ss / DEC ss: フラグ', () => {
  it('8 命令すべてが、F を一切変えない', () => {
    for (const { name, code, set } of SS) {
      for (const opcode of [0x03 | (code << 4), 0x0B | (code << 4)]) {
        for (const flags of [0x00, 0xFF, 0x55, 0xAA]) {
          for (const value of [0x0000, 0x7FFF, 0xFFFF]) {
            const { after, result } = executeOne({
              origin: 0x0100,
              program: [opcode],
              state: { ...set(value), F: flags },
            });
            expect(after.F, `${name} opcode=${opcode.toString(16)}`).toBe(flags);
            expect(result.changedFlags).toBe(0x00);
          }
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// ADD HL,ss
// ---------------------------------------------------------------------------

describe('ADD HL,ss', () => {
  // F の並び: S=0x80 Z=0x40 5=0x20 H=0x10 3=0x08 P/V=0x04 N=0x02 C=0x01
  it.each([
    { hl: 0x1000, ss: 0x0234, f: 0x00, HL: 0x1234, F: 0x00 },
    // bit11 からの桁上げ（H）
    { hl: 0x0FFF, ss: 0x0001, f: 0x00, HL: 0x1000, F: 0x10 },
    // bit15 からの桁上げ（C）。結果が 0 でも Z は変わらない
    { hl: 0x8000, ss: 0x8000, f: 0x00, HL: 0x0000, F: 0x01 },
    { hl: 0xFFFF, ss: 0x0001, f: 0x00, HL: 0x0000, F: 0x11 },
    // ビット 5 / 3 は結果の上位バイト（0x28）から
    { hl: 0x2000, ss: 0x0800, f: 0x00, HL: 0x2800, F: 0x28 },
    // S・Z・P/V は引き継ぎ、N は 0 になり、H と C は計算し直す
    { hl: 0x0001, ss: 0x0001, f: 0xFF, HL: 0x0002, F: 0xC4 },
    { hl: 0x0001, ss: 0x0001, f: 0x02, HL: 0x0002, F: 0x00 },
  ])('HL=$hl + BC=$ss（F=$f）→ HL=$HL, F=$F', ({ hl, ss, f, HL, F }) => {
    const { before, after, result } = executeOne({
      origin: 0x0100,
      program: [0x09], // ADD HL,BC
      state: { H: hl >> 8, L: hl & 0xFF, B: ss >> 8, C: ss & 0xFF, F: f },
    });

    expect(after).toEqual(expectedAfter(before, 1, { H: HL >> 8, L: HL & 0xFF, F }));
    expect(result.tStates).toBe(11);
    expect(result.memoryReads).toHaveLength(1);
    expect(result.memoryWrites).toEqual([]);
  });

  it('ADD HL,BC / DE / SP は、名前どおりのレジスタを足す', () => {
    const state = { H: 0x10, L: 0x00, B: 0x01, C: 0x11, D: 0x02, E: 0x22, SP: 0x0333, F: 0x00 };
    const expected: Record<string, number> = { BC: 0x1111, DE: 0x1222, SP: 0x1333 };
    for (const { name, code } of SS) {
      if (name === 'HL') {
        continue;
      }
      const { before, after } = executeOne({
        origin: 0x0100,
        program: [0x09 | (code << 4)],
        state,
      });
      const sum = expected[name] ?? -1;
      // 足されるレジスタ（BC・DE・SP）自身は変わらない
      expect(after, name).toEqual(
        expectedAfter(before, 1, { H: sum >> 8, L: sum & 0xFF, F: 0x00 }),
      );
    }
  });

  it('ADD HL,HL は HL を 2 倍にする', () => {
    const { before, after } = executeOne({
      origin: 0x0100,
      program: [0x29],
      state: { H: 0x12, L: 0x34, F: 0x00 },
    });
    // 0x1234 × 2 = 0x2468。ビット 5 は上位バイト 0x24 から
    expect(after).toEqual(expectedAfter(before, 1, { H: 0x24, L: 0x68, F: 0x20 }));

    const overflow = executeOne({
      origin: 0x0100,
      program: [0x29],
      state: { H: 0x80, L: 0x01, F: 0x00 },
    });
    // 0x8001 × 2 = 0x10002 → 0x0002、C
    expect([overflow.after.H, overflow.after.L]).toEqual([0x00, 0x02]);
    expect(overflow.after.F).toBe(0x01);
  });

  it('4 命令すべてが 11 T ステートで、変えるのは H・L・F だけ', () => {
    for (const { name, code } of SS) {
      const { before, after, result } = executeOne({
        origin: 0x0100,
        program: [0x09 | (code << 4)],
      });
      expect(result.tStates, name).toBe(11);
      expect({ ...after, H: before.H, L: before.L, F: before.F }, name).toEqual(
        expectedAfter(before, 1),
      );
    }
  });
});

// ---------------------------------------------------------------------------
// 結合
// ---------------------------------------------------------------------------

describe('16bit 演算: 小さなプログラム', () => {
  it('HL をポインタとして進めながら、メモリへ順に書く', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0xFE, 0x90, // LD HL,0x90FE
        0x36, 0x11, //       LD (HL),0x11   → 0x90FE
        0x23, //             INC HL
        0x36, 0x22, //       LD (HL),0x22   → 0x90FF
        0x23, //             INC HL         下位バイトの桁上げで 0x9100 へ
        0x36, 0x33, //       LD (HL),0x33   → 0x9100
        0x2B, //             DEC HL
        0x7E, //             LD A,(HL)      ← 0x90FF
        0x76, //             HALT
      ],
    });

    const summary = machine.runUntilHalt();

    expect(machine.memory.peek(0x90FE)).toBe(0x11);
    expect(machine.memory.peek(0x90FF)).toBe(0x22);
    expect(machine.memory.peek(0x9100)).toBe(0x33);
    const state = machine.state();
    expect([state.H, state.L]).toEqual([0x90, 0xFF]);
    expect(state.A).toBe(0x22);
    // LD HL,nn 10 / LD (HL),n 10 ×3 / INC HL 6 ×2 / DEC HL 6 / LD A,(HL) 7 / HALT 4
    expect(summary.tStates).toBe(10 + 10 * 3 + 6 * 2 + 6 + 7 + 4);
  });

  it('ADD HL,HL を繰り返して 10 倍する（x × 10 = x × 8 + x × 2）', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x7B, 0x00, // LD HL,123
        0x29, //             ADD HL,HL      × 2
        0x44, //             LD B,H
        0x4D, //             LD C,L         BC = x × 2
        0x29, //             ADD HL,HL      × 4
        0x29, //             ADD HL,HL      × 8
        0x09, //             ADD HL,BC      × 10
        0x76, //             HALT
      ],
    });
    machine.runUntilHalt();
    const state = machine.state();
    expect((state.H << 8) | state.L).toBe(1230);
  });

  it('INC SP / DEC SP でスタックポインタを 1 バイトずつ動かせる', () => {
    const machine = createTestMachine({
      program: [
        0x31, 0x00, 0x90, // LD SP,0x9000
        0x3B, //             DEC SP
        0x3B, //             DEC SP         SP = 0x8FFE
        0xC1, //             POP BC         ← (0x8FFE), (0x8FFF)
        0x33, //             INC SP         SP = 0x9001
        0x76, //             HALT
      ],
    });
    machine.memory.load(0x8FFE, [0x34, 0x12]);

    machine.runUntilHalt();

    const state = machine.state();
    expect([state.B, state.C]).toEqual([0x12, 0x34]);
    expect(state.SP).toBe(0x9001);
  });
});
