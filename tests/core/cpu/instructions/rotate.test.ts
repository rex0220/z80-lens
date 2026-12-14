import { describe, expect, it } from 'vitest';
import { rl8, rlc8, rr8, rrc8, sla8, sll8, sra8, srl8 } from '../../../../src/core/cpu/alu';
import type { AluResult } from '../../../../src/core/cpu/alu';
import { executeOne, expectedAfterCb } from '../../../helpers/instruction';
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

const CB = 0xCB;

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

/**
 * ローテート・シフトと、`CB` の次のバイトの上位 5 ビット（Z80 マニュアルの表。`SLL` は非公開）。
 *
 * 演算そのものの正しさは alu.test.ts が全入力で確かめているので、ここでは
 * 「どのオペコードがどの演算を、どのオペランドで呼ぶか」の配線を確かめる。
 */
const OPERATIONS: readonly {
  name: string;
  base: number;
  calculate: (operand: number, flags: number) => AluResult;
}[] = [
  { name: 'RLC', base: 0x00, calculate: rlc8 },
  { name: 'RRC', base: 0x08, calculate: rrc8 },
  { name: 'RL', base: 0x10, calculate: rl8 },
  { name: 'RR', base: 0x18, calculate: rr8 },
  { name: 'SLA', base: 0x20, calculate: sla8 },
  { name: 'SRA', base: 0x28, calculate: sra8 },
  { name: 'SLL', base: 0x30, calculate: sll8 },
  { name: 'SRL', base: 0x38, calculate: srl8 },
];

// ---------------------------------------------------------------------------
// 手計算の期待値
//
// alu.ts を使わずに、結果とフラグを数値で書いて確かめる。
// F の並び: S=0x80 Z=0x40 5=0x20 H=0x10 3=0x08 P/V=0x04 N=0x02 C=0x01
// ---------------------------------------------------------------------------

describe('CB のローテート・シフト: 手計算の期待値', () => {
  it.each([
    // B = 0x81（1000 0001）、C フラグ = 0
    { name: 'RLC B', opcode: 0x00, f: 0x00, B: 0x03, F: 0x05 }, //  0000 0011: P/V, C
    { name: 'RRC B', opcode: 0x08, f: 0x00, B: 0xC0, F: 0x85 }, //  1100 0000: S, P/V, C
    { name: 'RL B', opcode: 0x10, f: 0x00, B: 0x02, F: 0x01 }, //   0000 0010: C
    { name: 'RR B', opcode: 0x18, f: 0x00, B: 0x40, F: 0x01 }, //   0100 0000: C
    { name: 'SLA B', opcode: 0x20, f: 0x00, B: 0x02, F: 0x01 }, //  0000 0010: C
    { name: 'SRA B', opcode: 0x28, f: 0x00, B: 0xC0, F: 0x85 }, //  1100 0000: S, P/V, C
    { name: 'SLL B', opcode: 0x30, f: 0x00, B: 0x03, F: 0x05 }, //  0000 0011: P/V, C
    { name: 'SRL B', opcode: 0x38, f: 0x00, B: 0x40, F: 0x01 }, //  0100 0000: C
    // B = 0x81、C フラグ = 1: RL / RR だけ、元の C が入ってくる
    { name: 'RLC B', opcode: 0x00, f: 0x01, B: 0x03, F: 0x05 },
    { name: 'RRC B', opcode: 0x08, f: 0x01, B: 0xC0, F: 0x85 },
    { name: 'RL B', opcode: 0x10, f: 0x01, B: 0x03, F: 0x05 },
    { name: 'RR B', opcode: 0x18, f: 0x01, B: 0xC0, F: 0x85 },
    { name: 'SLA B', opcode: 0x20, f: 0x01, B: 0x02, F: 0x01 },
    { name: 'SRA B', opcode: 0x28, f: 0x01, B: 0xC0, F: 0x85 },
    { name: 'SLL B', opcode: 0x30, f: 0x01, B: 0x03, F: 0x05 },
    { name: 'SRL B', opcode: 0x38, f: 0x01, B: 0x40, F: 0x01 },
  ])(
    '$name（B = 0x81、F = $f）: B = $B、F = $F。変えるのは B と F だけ。2 バイト、8 T ステート',
    ({ opcode, f, B, F }) => {
      const { before, after, result } = executeOne({ program: [CB, opcode], state: { B: 0x81, F: f } });

      expect(after).toEqual(expectedAfterCb(before, { B, F }));
      expect(result.tStates).toBe(8);
      expect(result.bytes).toEqual([CB, opcode]);
      expect(result.memoryReads).toEqual([
        { address: 0x0000, value: CB, kind: 'fetch' },
        { address: 0x0001, value: opcode, kind: 'fetch' },
      ]);
      expect(result.memoryWrites).toEqual([]);
      expect(result.ioEvents).toEqual([]);
    },
  );

  it('結果が 0 なら Z と P/V が立ち、H と N は消える（RLCA などと違い、S・Z・P/V も結果から決まる）', () => {
    // SRL A（CB 3F）: 0x01 → 0x00、押し出された bit0 が C へ
    const { before, after, result } = executeOne({
      program: [CB, 0x3F],
      state: { A: 0x01, F: 0x92 }, // S, H, N
    });

    expect(after).toEqual(expectedAfterCb(before, { A: 0x00, F: 0x45 })); // Z, P/V, C
    expect(result.changedFlags).toBe(0x92 ^ 0x45);
  });

  it('未定義ビット 5 / 3 は、結果から写す', () => {
    // SLA C（CB 21）: 0x14 → 0x28
    const { after } = executeOne({ program: [CB, 0x21], state: { C: 0x14, F: 0x00 } });
    expect(after.C).toBe(0x28);
    expect(after.F).toBe(0x2C); // 5, 3, P/V
  });
});

// ---------------------------------------------------------------------------
// 配線: 64 オペコードすべて
// ---------------------------------------------------------------------------

describe('CB のローテート・シフト: レジスタ（8 種類 × 7 レジスタ）', () => {
  it.each(OPERATIONS)('$name r: 指定したレジスタと F だけを変える', ({ base, calculate }) => {
    for (const register of REGISTERS) {
      for (const flags of [0x00, 0x01, 0xFE, 0xFF]) {
        const { before, after, result } = executeOne({
          program: [CB, base | register.code],
          state: { F: flags },
        });
        const expected = calculate(before[register.name], flags);

        expect(after, `${register.name} F=${flags}`).toEqual(
          expectedAfterCb(before, { [register.name]: expected.value, F: expected.flags }),
        );
        expect(result.tStates, register.name).toBe(8);
        expect(result.memoryReads, register.name).toHaveLength(2);
        expect(result.memoryWrites, register.name).toEqual([]);
      }
    }
  });

  it('レジスタの値の両端（0x00 と 0xFF）でも、8bit に収まる', () => {
    for (const { base, calculate } of OPERATIONS) {
      for (const register of REGISTERS) {
        for (const value of [0x00, 0xFF]) {
          const { after } = executeOne({
            program: [CB, base | register.code],
            state: { [register.name]: value, F: 0x01 },
          });
          expect(after[register.name]).toBe(calculate(value, 0x01).value);
          expect(after[register.name]).toBeLessThanOrEqual(0xFF);
        }
      }
    }
  });
});

describe('CB のローテート・シフト: (HL)', () => {
  it('RLC (HL): メモリを読んで回して書き戻し、15 T ステート。レジスタは F だけが変わる', () => {
    const { machine, before, after, result } = executeOne({
      program: [CB, 0x06],
      state: { F: 0x00 },
      memory: { [HL]: [0x81] },
    });

    expect(machine.memory.peek(HL)).toBe(0x03);
    expect(after).toEqual(expectedAfterCb(before, { F: 0x05 })); // P/V, C
    expect(result.tStates).toBe(15);
    expect(result.bytes).toEqual([CB, 0x06]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: CB, kind: 'fetch' },
      { address: 0x0001, value: 0x06, kind: 'fetch' },
      { address: HL, value: 0x81, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x81, newValue: 0x03, status: 'written' },
    ]);
  });

  it.each(OPERATIONS)('$name (HL): レジスタ版と同じ結果とフラグになる', ({ base, calculate }) => {
    for (const flags of [0x00, 0x01, 0xFE, 0xFF]) {
      for (const value of [0x00, 0x01, 0x7F, 0x80, 0x81, 0xFF]) {
        const { machine, before, after, result } = executeOne({
          program: [CB, base | HL_CODE],
          state: { F: flags },
          memory: { [HL]: [value] },
        });
        const expected = calculate(value, flags);

        expect(machine.memory.peek(HL), `value=${value} F=${flags}`).toBe(expected.value);
        expect(after, `value=${value} F=${flags}`).toEqual(expectedAfterCb(before, { F: expected.flags }));
        expect(result.tStates).toBe(15);
        expect(result.memoryWrites).toEqual([
          { address: HL, oldValue: value, newValue: expected.value, status: 'written' },
        ]);
      }
    }
  });

  it('HL が指す 1 バイトだけを書く（前後のバイトは変わらない）', () => {
    const { machine } = executeOne({
      program: [CB, 0x26], // SLA (HL)
      memory: { [HL - 1]: [0x11, 0x22, 0x33] },
    });
    expect([HL - 1, HL, HL + 1].map((address) => machine.memory.peek(address))).toEqual([
      0x11, 0x44, 0x33,
    ]);
  });

  it('ROM を指していると、メモリは変わらず rom-protected が記録され、フラグは計算結果どおり', () => {
    const { machine, after, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [CB, 0x16], // RL (HL)
      state: { H: 0x00, L: 0x10, F: 0x01 },
      memory: { 0x0010: [0x80] },
    });

    expect(machine.memory.peek(0x0010)).toBe(0x80);
    expect(result.memoryWrites).toEqual([
      { address: 0x0010, oldValue: 0x80, newValue: 0x01, status: 'rom-protected' },
    ]);
    expect(after.F).toBe(0x01); // 結果 0x01: C だけ
    expect(result.tStates).toBe(15);
  });
});

// ---------------------------------------------------------------------------
// 結合
// ---------------------------------------------------------------------------

describe('CB のローテート・シフト: 小さなプログラム', () => {
  it('16bit の左シフト（SLA L → RL H）と右シフト（SRL H → RR L）', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0xC1, 0x80, // LD HL,0x80C1
        CB, 0x25, //         SLA L   L = 0x82、C = 1
        CB, 0x14, //         RL H    H = 0x01、C = 1（あふれた bit15）
        0x76, //             HALT
      ],
    });
    const left = machine.runUntilHalt();
    expect([machine.state().H, machine.state().L]).toEqual([0x01, 0x82]);
    expect(machine.state().F & 0x01).toBe(0x01);
    expect(left.tStates).toBe(10 + 8 + 8 + 4);

    const right = createTestMachine({
      program: [
        0x21, 0x03, 0x81, // LD HL,0x8103
        CB, 0x3C, //         SRL H   H = 0x40、C = 1
        CB, 0x1D, //         RR L    L = 0x81、C = 1（こぼれた bit0）
        0x76, //             HALT
      ],
    });
    right.runUntilHalt();
    expect([right.state().H, right.state().L]).toEqual([0x40, 0x81]);
    expect(right.state().F & 0x01).toBe(0x01);
  });

  it('SRL と ADC で、1 のビットを数える（0xB5 は 5 個）', () => {
    const machine = createTestMachine({
      program: [
        0x06, 0xB5, //       LD B,0xB5
        0xAF, //             XOR A        A = 0
        0x16, 0x08, //       LD D,8
        CB, 0x38, //   loop: SRL B        こぼれた bit0 が C へ
        0xCE, 0x00, //       ADC A,0      A に C を足す
        0x15, //             DEC D
        0x20, 0xF9, //       JR NZ,loop
        0x76, //             HALT
      ],
    });
    machine.runUntilHalt(100);
    expect(machine.state().A).toBe(5);
    expect(machine.state().B).toBe(0x00);
  });
});
