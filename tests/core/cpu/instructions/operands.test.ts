import { describe, expect, it } from 'vitest';
import {
  OPERANDS16_DD,
  OPERANDS16_QQ,
  OPERANDS8,
} from '../../../../src/core/cpu/instructions/operands';
import { createResetState } from '../../../../src/core/cpu/state';
import type { CpuState } from '../../../../src/core/cpu/state';

/** 全レジスタが互いに違う値の状態。 */
function distinctState(): CpuState {
  return {
    ...createResetState(),
    ...{ A: 0x0A, F: 0x0F, B: 0x0B, C: 0x0C, D: 0x0D, E: 0x0E, H: 0x08, L: 0x01 },
    SP: 0x5350,
  };
}

describe('OPERANDS8', () => {
  it('添字が 3bit のコード r に対応する（6 は (HL)）', () => {
    expect(OPERANDS8).toEqual(['B', 'C', 'D', 'E', 'H', 'L', '(HL)', 'A']);
  });
});

describe('OPERANDS16_DD（dd / ss）', () => {
  it('添字が 2bit のコードに対応する（3 は SP）', () => {
    expect(OPERANDS16_DD.map((operand) => operand.name)).toEqual(['BC', 'DE', 'HL', 'SP']);
  });

  it('get は名前どおりのレジスタを読む', () => {
    const state = distinctState();
    expect(OPERANDS16_DD.map((operand) => operand.get(state))).toEqual([
      0x0B0C, 0x0D0E, 0x0801, 0x5350,
    ]);
  });

  it('set は名前どおりのレジスタだけを書く', () => {
    const expectedChanges: Partial<CpuState>[] = [
      { B: 0x12, C: 0x34 },
      { D: 0x12, E: 0x34 },
      { H: 0x12, L: 0x34 },
      { SP: 0x1234 },
    ];
    for (const [code, operand] of OPERANDS16_DD.entries()) {
      const state = distinctState();
      operand.set(state, 0x1234);
      expect(state, operand.name).toEqual({ ...distinctState(), ...expectedChanges[code] });
    }
  });

  it('set は下位 16bit だけを書く（0x10000 は 0x0000、-1 は 0xFFFF）', () => {
    for (const operand of OPERANDS16_DD) {
      const state = distinctState();
      operand.set(state, 0x1_0000);
      expect(operand.get(state), operand.name).toBe(0x0000);
      operand.set(state, -1);
      expect(operand.get(state), operand.name).toBe(0xFFFF);
      operand.set(state, 0x1_2345);
      expect(operand.get(state), operand.name).toBe(0x2345);
    }
  });
});

describe('OPERANDS16_QQ（qq）', () => {
  it('添字が 2bit のコードに対応する（3 は SP ではなく AF）', () => {
    expect(OPERANDS16_QQ.map((operand) => operand.name)).toEqual(['BC', 'DE', 'HL', 'AF']);
  });

  it('get は名前どおりのレジスタを読む（AF は A が上位、F が下位）', () => {
    const state = distinctState();
    expect(OPERANDS16_QQ.map((operand) => operand.get(state))).toEqual([
      0x0B0C, 0x0D0E, 0x0801, 0x0A0F,
    ]);
  });

  it('set は名前どおりのレジスタだけを書く', () => {
    const expectedChanges: Partial<CpuState>[] = [
      { B: 0x12, C: 0x34 },
      { D: 0x12, E: 0x34 },
      { H: 0x12, L: 0x34 },
      { A: 0x12, F: 0x34 },
    ];
    for (const [code, operand] of OPERANDS16_QQ.entries()) {
      const state = distinctState();
      operand.set(state, 0x1234);
      expect(state, operand.name).toEqual({ ...distinctState(), ...expectedChanges[code] });
    }
  });

  it('set は下位 16bit だけを書く', () => {
    for (const operand of OPERANDS16_QQ) {
      const state = distinctState();
      operand.set(state, 0x1_2345);
      expect(operand.get(state), operand.name).toBe(0x2345);
      operand.set(state, -1);
      expect(operand.get(state), operand.name).toBe(0xFFFF);
    }
  });
});
