import { describe, expect, it } from 'vitest';
import { add8, and8, cp8, dec8, inc8, or8, sub8, xor8 } from '../../../../src/core/cpu/alu';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

type Reg8 = 'B' | 'C' | 'D' | 'E' | 'H' | 'L' | 'A';

/** レジスタと、オペコードに埋め込まれる 3bit のコード（Z80 マニュアルの表）。 */
const REGISTERS: readonly { name: Reg8; code: number }[] = [
  { name: 'B', code: 0b000 },
  { name: 'C', code: 0b001 },
  { name: 'D', code: 0b010 },
  { name: 'E', code: 0b011 },
  { name: 'H', code: 0b100 },
  { name: 'L', code: 0b101 },
  { name: 'A', code: 0b111 },
];
const HL_CODE = 0b110;

/** `DISTINCT_STATE` での HL の値。 */
const HL = 0x8010;

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

/**
 * A レジスタに対する演算と、オペコードに埋め込まれる 3bit のコード（Z80 マニュアルの表）。
 *
 * `expected` は、実行前の A・オペランド・C フラグから、実行後の A と F を求める。
 * 演算そのものの正しさは alu.test.ts が全入力で確かめているので、ここでは
 * 「どのオペコードがどの演算を、どのオペランドで呼ぶか」の配線を確かめる。
 */
const OPERATIONS: readonly {
  prefix: string;
  code: number;
  expected: (a: number, operand: number, carry: boolean) => { A: number; F: number };
}[] = [
  { prefix: 'ADD A,', code: 0b000, expected: (a, s) => toAF(add8(a, s)) },
  { prefix: 'ADC A,', code: 0b001, expected: (a, s, carry) => toAF(add8(a, s, carry)) },
  { prefix: 'SUB ', code: 0b010, expected: (a, s) => toAF(sub8(a, s)) },
  { prefix: 'SBC A,', code: 0b011, expected: (a, s, carry) => toAF(sub8(a, s, carry)) },
  { prefix: 'AND ', code: 0b100, expected: (a, s) => toAF(and8(a, s)) },
  { prefix: 'XOR ', code: 0b101, expected: (a, s) => toAF(xor8(a, s)) },
  { prefix: 'OR ', code: 0b110, expected: (a, s) => toAF(or8(a, s)) },
  { prefix: 'CP ', code: 0b111, expected: (a, s) => ({ A: a, F: cp8(a, s) }) },
];

function toAF(result: { value: number; flags: number }): { A: number; F: number } {
  return { A: result.value, F: result.flags };
}

function hex(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

// ---------------------------------------------------------------------------
// オペコードの割り当て
// ---------------------------------------------------------------------------

describe('8bit 算術・論理: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it.each([
    { opcode: 0x80, mnemonic: 'ADD A,B' },
    { opcode: 0x86, mnemonic: 'ADD A,(HL)' },
    { opcode: 0x87, mnemonic: 'ADD A,A' },
    { opcode: 0x88, mnemonic: 'ADC A,B' },
    { opcode: 0x8E, mnemonic: 'ADC A,(HL)' },
    { opcode: 0x8F, mnemonic: 'ADC A,A' },
    { opcode: 0x90, mnemonic: 'SUB B' },
    { opcode: 0x96, mnemonic: 'SUB (HL)' },
    { opcode: 0x97, mnemonic: 'SUB A' },
    { opcode: 0x98, mnemonic: 'SBC A,B' },
    { opcode: 0x9E, mnemonic: 'SBC A,(HL)' },
    { opcode: 0x9F, mnemonic: 'SBC A,A' },
    { opcode: 0xA0, mnemonic: 'AND B' },
    { opcode: 0xA6, mnemonic: 'AND (HL)' },
    { opcode: 0xA7, mnemonic: 'AND A' },
    { opcode: 0xA8, mnemonic: 'XOR B' },
    { opcode: 0xAE, mnemonic: 'XOR (HL)' },
    { opcode: 0xAF, mnemonic: 'XOR A' },
    { opcode: 0xB0, mnemonic: 'OR B' },
    { opcode: 0xB6, mnemonic: 'OR (HL)' },
    { opcode: 0xB7, mnemonic: 'OR A' },
    { opcode: 0xB8, mnemonic: 'CP B' },
    { opcode: 0xBE, mnemonic: 'CP (HL)' },
    { opcode: 0xBF, mnemonic: 'CP A' },
    { opcode: 0xC6, mnemonic: 'ADD A,n' },
    { opcode: 0xCE, mnemonic: 'ADC A,n' },
    { opcode: 0xD6, mnemonic: 'SUB n' },
    { opcode: 0xDE, mnemonic: 'SBC A,n' },
    { opcode: 0xE6, mnemonic: 'AND n' },
    { opcode: 0xEE, mnemonic: 'XOR n' },
    { opcode: 0xF6, mnemonic: 'OR n' },
    { opcode: 0xFE, mnemonic: 'CP n' },
    { opcode: 0x04, mnemonic: 'INC B' },
    { opcode: 0x0C, mnemonic: 'INC C' },
    { opcode: 0x14, mnemonic: 'INC D' },
    { opcode: 0x1C, mnemonic: 'INC E' },
    { opcode: 0x24, mnemonic: 'INC H' },
    { opcode: 0x2C, mnemonic: 'INC L' },
    { opcode: 0x34, mnemonic: 'INC (HL)' },
    { opcode: 0x3C, mnemonic: 'INC A' },
    { opcode: 0x05, mnemonic: 'DEC B' },
    { opcode: 0x0D, mnemonic: 'DEC C' },
    { opcode: 0x15, mnemonic: 'DEC D' },
    { opcode: 0x1D, mnemonic: 'DEC E' },
    { opcode: 0x25, mnemonic: 'DEC H' },
    { opcode: 0x2D, mnemonic: 'DEC L' },
    { opcode: 0x35, mnemonic: 'DEC (HL)' },
    { opcode: 0x3D, mnemonic: 'DEC A' },
  ])('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });

  it('0x80–0xBF は 64 個すべて登録されている', () => {
    for (let opcode = 0x80; opcode <= 0xBF; opcode++) {
      expect(table.lookup(opcode), `opcode ${hex(opcode)}`).toBeDefined();
    }
  });
});

// ---------------------------------------------------------------------------
// A レジスタとの演算: 手計算の期待値
//
// alu.ts を使わずに、結果とフラグを数値で書いて確かめる。
// F の並び: S=0x80 Z=0x40 5=0x20 H=0x10 3=0x08 P/V=0x04 N=0x02 C=0x01
// ---------------------------------------------------------------------------

describe('A レジスタとの演算: 手計算の期待値', () => {
  it.each([
    // 0x7F + 0x01 = 0x80: S, H, P/V
    { name: 'ADD A,B', opcode: 0x80, a: 0x7F, b: 0x01, f: 0x00, A: 0x80, F: 0x94 },
    // 0xFF + 0x01 = 0x00: Z, H, C
    { name: 'ADD A,B', opcode: 0x80, a: 0xFF, b: 0x01, f: 0x00, A: 0x00, F: 0x51 },
    // ADD は元の C を足さない: 0x0F + 0x00 = 0x0F（ビット 3 だけ）
    { name: 'ADD A,B（C=1）', opcode: 0x80, a: 0x0F, b: 0x00, f: 0x01, A: 0x0F, F: 0x08 },
    // ADC は元の C を足す: 0x0F + 0x00 + 1 = 0x10: H
    { name: 'ADC A,B（C=1）', opcode: 0x88, a: 0x0F, b: 0x00, f: 0x01, A: 0x10, F: 0x10 },
    { name: 'ADC A,B（C=0）', opcode: 0x88, a: 0x0F, b: 0x00, f: 0x00, A: 0x0F, F: 0x08 },
    // 0x00 - 0x01 = 0xFF: S, 5, H, 3, N, C
    { name: 'SUB B', opcode: 0x90, a: 0x00, b: 0x01, f: 0x00, A: 0xFF, F: 0xBB },
    // SUB は元の C を引かない: 0x00 - 0x00 = 0x00: Z, N
    { name: 'SUB B（C=1）', opcode: 0x90, a: 0x00, b: 0x00, f: 0x01, A: 0x00, F: 0x42 },
    // SBC は元の C を引く: 0x00 - 0x00 - 1 = 0xFF
    { name: 'SBC A,B（C=1）', opcode: 0x98, a: 0x00, b: 0x00, f: 0x01, A: 0xFF, F: 0xBB },
    { name: 'SBC A,B（C=0）', opcode: 0x98, a: 0x00, b: 0x00, f: 0x00, A: 0x00, F: 0x42 },
    // 0xF0 AND 0x0F = 0x00: Z, H, P/V
    { name: 'AND B', opcode: 0xA0, a: 0xF0, b: 0x0F, f: 0x01, A: 0x00, F: 0x54 },
    // 0xFF XOR 0x0F = 0xF0: S, 5, P/V
    { name: 'XOR B', opcode: 0xA8, a: 0xFF, b: 0x0F, f: 0x01, A: 0xF0, F: 0xA4 },
    // 0x80 OR 0x01 = 0x81: S, P/V
    { name: 'OR B', opcode: 0xB0, a: 0x80, b: 0x01, f: 0x01, A: 0x81, F: 0x84 },
    // CP は A を変えない。0x40 - 0x28: 5 と 3 はオペランド（0x28）から、H, N
    { name: 'CP B', opcode: 0xB8, a: 0x40, b: 0x28, f: 0x00, A: 0x40, F: 0x3A },
    // 等しければ Z
    { name: 'CP B（等しい）', opcode: 0xB8, a: 0x42, b: 0x42, f: 0x00, A: 0x42, F: 0x42 },
    // A < B なら C
    { name: 'CP B（A < B）', opcode: 0xB8, a: 0x10, b: 0x20, f: 0x00, A: 0x10, F: 0xA3 },
  ])('$name: A=$a, B=$b → A=$A, F=$F', ({ opcode, a, b, f, A, F }) => {
    const { before, after, result } = executeOne({
      program: [opcode],
      state: { A: a, B: b, F: f },
    });
    expect(after).toEqual(expectedAfter(before, 1, { A, F }));
    expect(result.tStates).toBe(4);
    expect(result.changedFlags).toBe(f ^ F);
  });

  it('XOR A は A を 0 にして Z と P/V だけを立てる（A の値によらない）', () => {
    for (const a of [0x00, 0x01, 0x80, 0xA5, 0xFF]) {
      const { after } = executeOne({ program: [0xAF], state: { A: a, F: 0xFF } });
      expect(after.A).toBe(0x00);
      expect(after.F).toBe(0x44);
    }
  });

  it('OR A / AND A は A を変えず、A の値に応じたフラグを立てる', () => {
    const orA = executeOne({ program: [0xB7], state: { A: 0x00, F: 0xFF } });
    expect(orA.after.A).toBe(0x00);
    expect(orA.after.F).toBe(0x44); // Z, P/V

    const andA = executeOne({ program: [0xA7], state: { A: 0x80, F: 0x00 } });
    expect(andA.after.A).toBe(0x80);
    expect(andA.after.F).toBe(0x90); // S, H
  });

  it('ADD A,A は A を 2 倍にする', () => {
    const { after } = executeOne({ program: [0x87], state: { A: 0x81, F: 0x00 } });
    expect(after.A).toBe(0x02);
    expect(after.F).toBe(0x05); // 0x81 + 0x81: P/V（負 + 負 = 正）, C
  });

  it('SUB A は A を 0 にする', () => {
    const { after } = executeOne({ program: [0x97], state: { A: 0x5A, F: 0x01 } });
    expect(after.A).toBe(0x00);
    expect(after.F).toBe(0x42); // Z, N
  });

  it('SBC A,A は C に応じて 0x00 か 0xFF になる', () => {
    const noCarry = executeOne({ program: [0x9F], state: { A: 0x5A, F: 0x00 } });
    expect(noCarry.after.A).toBe(0x00);
    const carry = executeOne({ program: [0x9F], state: { A: 0x5A, F: 0x01 } });
    expect(carry.after.A).toBe(0xFF);
  });
});

// ---------------------------------------------------------------------------
// A レジスタとの演算: 全オペコードの配線
// ---------------------------------------------------------------------------

describe('A レジスタとの演算: レジスタがオペランド（10 ooo sss）', () => {
  const cases = OPERATIONS.flatMap((operation) =>
    REGISTERS.map((register) => ({
      name: `${operation.prefix}${register.name}`,
      opcode: 0x80 | (operation.code << 3) | register.code,
      operation,
      register: register.name,
    })),
  );

  it('組み合わせは 56 通り', () => {
    expect(cases).toHaveLength(56);
  });

  it.each(cases)(
    '$name: A と F だけが変わり、4 T ステート',
    ({ opcode, operation, register }) => {
      // C フラグが落ちている場合と立っている場合（ADC / SBC の区別）
      for (const flags of [0x00, 0xFF]) {
        const { before, after, result } = executeOne({ program: [opcode], state: { F: flags } });
        const carry = (flags & 0x01) !== 0;

        expect(after).toEqual(
          expectedAfter(before, 1, operation.expected(before.A, before[register], carry)),
        );
        expect(result.tStates).toBe(4);
        expect(result.bytes).toEqual([opcode]);
        expect(result.memoryReads).toHaveLength(1);
        expect(result.memoryWrites).toEqual([]);
      }
    },
  );
});

describe('A レジスタとの演算: (HL) がオペランド', () => {
  it.each(OPERATIONS)('$prefix(HL): HL が指すメモリを読み、7 T ステート', (operation) => {
    const opcode = 0x80 | (operation.code << 3) | HL_CODE;
    for (const flags of [0x00, 0xFF]) {
      for (const operand of [0x00, 0x01, 0x3C, 0x80, 0xFF]) {
        const { before, after, result } = executeOne({
          program: [opcode],
          state: { F: flags },
          memory: { [HL]: [operand] },
        });
        const carry = (flags & 0x01) !== 0;

        expect(after).toEqual(
          expectedAfter(before, 1, operation.expected(before.A, operand, carry)),
        );
        expect(result.tStates).toBe(7);
        expect(result.memoryReads).toEqual([
          { address: 0x0000, value: opcode, kind: 'fetch' },
          { address: HL, value: operand, kind: 'data' },
        ]);
        expect(result.memoryWrites).toEqual([]);
      }
    }
  });
});

describe('A レジスタとの演算: 即値がオペランド（11 ooo 110）', () => {
  it.each(OPERATIONS)('$prefix n: 即値を使い、PC が 2 進み、7 T ステート', (operation) => {
    const opcode = 0xC6 | (operation.code << 3);
    for (const flags of [0x00, 0xFF]) {
      for (const operand of [0x00, 0x01, 0x3C, 0x80, 0xFF]) {
        const { before, after, result } = executeOne({
          program: [opcode, operand],
          state: { F: flags },
        });
        const carry = (flags & 0x01) !== 0;

        expect(after).toEqual(
          expectedAfter(before, 2, operation.expected(before.A, operand, carry)),
        );
        expect(result.tStates).toBe(7);
        expect(result.bytes).toEqual([opcode, operand]);
      }
    }
  });

  it('手計算の期待値: CP 0x28（A = 0x40）は A を変えず F = 0x3A', () => {
    const { after } = executeOne({ program: [0xFE, 0x28], state: { A: 0x40, F: 0x00 } });
    expect(after.A).toBe(0x40);
    expect(after.F).toBe(0x3A);
  });

  it('手計算の期待値: ADD A,0x01（A = 0x7F）は A = 0x80、F = 0x94', () => {
    const { after } = executeOne({ program: [0xC6, 0x01], state: { A: 0x7F, F: 0x00 } });
    expect(after.A).toBe(0x80);
    expect(after.F).toBe(0x94);
  });
});

describe('A レジスタとの演算: オペランドの形による違い', () => {
  it('同じ値なら、レジスタ・(HL)・即値のどれでも同じ A と F になる', () => {
    for (const operation of OPERATIONS) {
      for (const flags of [0x00, 0xFF]) {
        const viaRegister = executeOne({
          program: [0x80 | (operation.code << 3) | 0b000], // B
          state: { F: flags, B: 0x3C },
        });
        const viaMemory = executeOne({
          program: [0x80 | (operation.code << 3) | HL_CODE],
          state: { F: flags },
          memory: { [HL]: [0x3C] },
        });
        const viaImmediate = executeOne({
          program: [0xC6 | (operation.code << 3), 0x3C],
          state: { F: flags },
        });

        const expected = [viaRegister.after.A, viaRegister.after.F];
        expect([viaMemory.after.A, viaMemory.after.F], operation.prefix).toEqual(expected);
        expect([viaImmediate.after.A, viaImmediate.after.F], operation.prefix).toEqual(expected);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// INC / DEC
// ---------------------------------------------------------------------------

describe('INC r / DEC r: 手計算の期待値', () => {
  it.each([
    // 0x7F → 0x80: S, H, P/V
    { name: 'INC B', opcode: 0x04, b: 0x7F, f: 0x00, B: 0x80, F: 0x94 },
    // 0xFF → 0x00: Z, H。C は立たない
    { name: 'INC B', opcode: 0x04, b: 0xFF, f: 0x00, B: 0x00, F: 0x50 },
    // 元の C は引き継ぐ
    { name: 'INC B（C=1）', opcode: 0x04, b: 0xFF, f: 0x01, B: 0x00, F: 0x51 },
    // 元の N は引き継がない（0x02 → 0）
    { name: 'INC B（N=1）', opcode: 0x04, b: 0x00, f: 0x02, B: 0x01, F: 0x00 },
    // 0x80 → 0x7F: 5, H, 3, P/V, N
    { name: 'DEC B', opcode: 0x05, b: 0x80, f: 0x00, B: 0x7F, F: 0x3E },
    // 0x01 → 0x00: Z, N
    { name: 'DEC B', opcode: 0x05, b: 0x01, f: 0x00, B: 0x00, F: 0x42 },
    // 0x00 → 0xFF: S, 5, H, 3, N。C は立たない
    { name: 'DEC B', opcode: 0x05, b: 0x00, f: 0x00, B: 0xFF, F: 0xBA },
    // 元の C は引き継ぐ
    { name: 'DEC B（C=1）', opcode: 0x05, b: 0x01, f: 0x01, B: 0x00, F: 0x43 },
  ])('$name: B=$b → B=$B, F=$F', ({ opcode, b, f, B, F }) => {
    const { before, after, result } = executeOne({ program: [opcode], state: { B: b, F: f } });
    expect(after).toEqual(expectedAfter(before, 1, { B, F }));
    expect(result.tStates).toBe(4);
  });
});

describe('INC r / DEC r: 全レジスタの配線', () => {
  const cases = REGISTERS.flatMap((register) => [
    { name: `INC ${register.name}`, opcode: 0x04 | (register.code << 3), register, calculate: inc8 },
    { name: `DEC ${register.name}`, opcode: 0x05 | (register.code << 3), register, calculate: dec8 },
  ]);

  it.each(cases)(
    '$name: そのレジスタと F だけが変わり、4 T ステート',
    ({ opcode, register, calculate }) => {
      for (const flags of [0x00, 0xFF]) {
        for (const value of [0x00, 0x0F, 0x10, 0x7F, 0x80, 0xFF]) {
          const { before, after, result } = executeOne({
            program: [opcode],
            state: { F: flags, [register.name]: value },
          });
          const expected = calculate(value, flags);

          expect(after).toEqual(
            expectedAfter(before, 1, { [register.name]: expected.value, F: expected.flags }),
          );
          expect(result.tStates).toBe(4);
          expect(result.memoryReads).toHaveLength(1);
          expect(result.memoryWrites).toEqual([]);
        }
      }
    },
  );

  it('INC L が 0xFF から 0x00 に戻っても、H には桁上げしない', () => {
    const { after } = executeOne({ program: [0x2C], state: { H: 0x12, L: 0xFF } });
    expect([after.H, after.L]).toEqual([0x12, 0x00]);
  });

  it('DEC L が 0x00 から 0xFF に戻っても、H から借りない', () => {
    const { after } = executeOne({ program: [0x2D], state: { H: 0x12, L: 0x00 } });
    expect([after.H, after.L]).toEqual([0x12, 0xFF]);
  });
});

describe('INC (HL) / DEC (HL)', () => {
  it('INC (HL): メモリを読んで +1 して書き戻し、11 T ステート', () => {
    const { machine, before, after, result } = executeOne({
      program: [0x34],
      state: { F: 0x01 },
      memory: { [HL]: [0x7F] },
    });

    expect(machine.memory.peek(HL)).toBe(0x80);
    // レジスタは F だけが変わる（S, H, P/V と、引き継いだ C）
    expect(after).toEqual(expectedAfter(before, 1, { F: 0x95 }));
    expect(result.tStates).toBe(11);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: 0x34, kind: 'fetch' },
      { address: HL, value: 0x7F, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x7F, newValue: 0x80, status: 'written' },
    ]);
  });

  it('DEC (HL): メモリを読んで -1 して書き戻し、11 T ステート', () => {
    const { machine, before, after, result } = executeOne({
      program: [0x35],
      state: { F: 0x00 },
      memory: { [HL]: [0x01] },
    });

    expect(machine.memory.peek(HL)).toBe(0x00);
    expect(after).toEqual(expectedAfter(before, 1, { F: 0x42 })); // Z, N
    expect(result.tStates).toBe(11);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x01, newValue: 0x00, status: 'written' },
    ]);
  });

  it('メモリ上の値の両端で折り返す（0xFF + 1 = 0x00、0x00 - 1 = 0xFF）', () => {
    const inc = executeOne({ program: [0x34], memory: { [HL]: [0xFF] } });
    expect(inc.machine.memory.peek(HL)).toBe(0x00);

    const dec = executeOne({ program: [0x35], memory: { [HL]: [0x00] } });
    expect(dec.machine.memory.peek(HL)).toBe(0xFF);
  });

  it('レジスタ版と同じフラグになる', () => {
    for (const flags of [0x00, 0xFF]) {
      for (const value of [0x00, 0x0F, 0x10, 0x7F, 0x80, 0xFF]) {
        const inc = executeOne({ program: [0x34], state: { F: flags }, memory: { [HL]: [value] } });
        expect(inc.after.F).toBe(inc8(value, flags).flags);
        expect(inc.machine.memory.peek(HL)).toBe(inc8(value, flags).value);

        const dec = executeOne({ program: [0x35], state: { F: flags }, memory: { [HL]: [value] } });
        expect(dec.after.F).toBe(dec8(value, flags).flags);
        expect(dec.machine.memory.peek(HL)).toBe(dec8(value, flags).value);
      }
    }
  });

  it('ROM を指していると、メモリは変わらず rom-protected が記録され、フラグは計算結果どおり', () => {
    const { machine, after, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [0x34], // INC (HL)
      state: { H: 0x00, L: 0x10, F: 0x00 },
      memory: { 0x0010: [0x7F] },
    });

    expect(machine.memory.peek(0x0010)).toBe(0x7F);
    expect(result.memoryWrites).toEqual([
      { address: 0x0010, oldValue: 0x7F, newValue: 0x80, status: 'rom-protected' },
    ]);
    expect(after.F).toBe(0x94);
    expect(result.tStates).toBe(11);
  });
});

// ---------------------------------------------------------------------------
// 結合
// ---------------------------------------------------------------------------

describe('8bit 算術・論理: 小さなプログラム', () => {
  it('メモリ上の 3 つの値を合計する', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x90, // LD HL,0x9000
        0xAF, //             XOR A          A = 0
        0x86, //             ADD A,(HL)     A += (0x9000)
        0x2C, //             INC L
        0x86, //             ADD A,(HL)     A += (0x9001)
        0x2C, //             INC L
        0x86, //             ADD A,(HL)     A += (0x9002)
        0x32, 0x10, 0x90, // LD (0x9010),A
        0x76, //             HALT
      ],
    });
    machine.memory.load(0x9000, [0x10, 0x20, 0x30]);

    const summary = machine.runUntilHalt();

    expect(machine.state().A).toBe(0x60);
    expect(machine.memory.peek(0x9010)).toBe(0x60);
    // LD HL,nn 10 / XOR A 4 / ADD A,(HL) 7 ×3 / INC L 4 ×2 / LD (nn),A 13 / HALT 4
    expect(summary.tStates).toBe(10 + 4 + 7 * 3 + 4 * 2 + 13 + 4);
  });

  it('ADD と ADC で 16bit の加算を組み立てる（0x12FF + 0x0101 = 0x1400）', () => {
    const machine = createTestMachine({
      program: [
        0x3E, 0xFF, // LD A,0xFF     下位バイト
        0xC6, 0x01, // ADD A,0x01    → 0x00、C = 1
        0x6F, //       LD L,A
        0x3E, 0x12, // LD A,0x12     上位バイト
        0xCE, 0x01, // ADC A,0x01    → 0x12 + 0x01 + C = 0x14
        0x67, //       LD H,A
        0x76, //       HALT
      ],
    });
    machine.runUntilHalt();
    const state = machine.state();
    expect([state.H, state.L]).toEqual([0x14, 0x00]);
  });

  it('SUB と SBC で 16bit の減算を組み立てる（0x1400 - 0x0101 = 0x12FF）', () => {
    const machine = createTestMachine({
      program: [
        0x3E, 0x00, // LD A,0x00     下位バイト
        0xD6, 0x01, // SUB 0x01      → 0xFF、C = 1
        0x6F, //       LD L,A
        0x3E, 0x14, // LD A,0x14     上位バイト
        0xDE, 0x01, // SBC A,0x01    → 0x14 - 0x01 - C = 0x12
        0x67, //       LD H,A
        0x76, //       HALT
      ],
    });
    machine.runUntilHalt();
    const state = machine.state();
    expect([state.H, state.L]).toEqual([0x12, 0xFF]);
  });

  it('AND でビットを取り出し、OR で立て、XOR で反転する', () => {
    const machine = createTestMachine({
      program: [
        0x3E, 0b1010_1100, // LD A,0xAC
        0xE6, 0b0000_1111, // AND 0x0F   → 0x0C
        0xF6, 0b1000_0000, // OR 0x80    → 0x8C
        0xEE, 0b1111_1111, // XOR 0xFF   → 0x73
        0x76, //              HALT
      ],
    });
    machine.runUntilHalt();
    expect(machine.state().A).toBe(0x73);
  });
});
