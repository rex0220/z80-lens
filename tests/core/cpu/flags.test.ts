import { describe, expect, it } from 'vitest';
import {
  CONDITIONS,
  FLAG_3,
  FLAG_5,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  hasEvenParity,
  testCondition,
} from '../../../src/core/cpu/flags';
import type { Condition } from '../../../src/core/cpu/flags';

describe('フラグのビット位置', () => {
  it('Z80 の F レジスタの並び（S Z 5 H 3 P/V N C）と一致する', () => {
    expect(FLAG_S).toBe(0b1000_0000);
    expect(FLAG_Z).toBe(0b0100_0000);
    expect(FLAG_5).toBe(0b0010_0000);
    expect(FLAG_H).toBe(0b0001_0000);
    expect(FLAG_3).toBe(0b0000_1000);
    expect(FLAG_PV).toBe(0b0000_0100);
    expect(FLAG_N).toBe(0b0000_0010);
    expect(FLAG_C).toBe(0b0000_0001);
  });
});

describe('CONDITIONS', () => {
  it('添字がオペコードの条件コード cc と一致する', () => {
    expect(CONDITIONS).toEqual(['NZ', 'Z', 'NC', 'C', 'PO', 'PE', 'P', 'M']);
  });
});

describe('testCondition', () => {
  // 条件ごとに、見るフラグと「そのフラグが立っているときに成立するか」。
  const cases: { condition: Condition; flag: number; trueWhenSet: boolean }[] = [
    { condition: 'NZ', flag: FLAG_Z, trueWhenSet: false },
    { condition: 'Z', flag: FLAG_Z, trueWhenSet: true },
    { condition: 'NC', flag: FLAG_C, trueWhenSet: false },
    { condition: 'C', flag: FLAG_C, trueWhenSet: true },
    { condition: 'PO', flag: FLAG_PV, trueWhenSet: false },
    { condition: 'PE', flag: FLAG_PV, trueWhenSet: true },
    { condition: 'P', flag: FLAG_S, trueWhenSet: false },
    { condition: 'M', flag: FLAG_S, trueWhenSet: true },
  ];

  it.each(cases)('$condition は対応するフラグだけで決まる', ({ condition, flag, trueWhenSet }) => {
    // 対応するフラグだけが立っている / それ以外がすべて立っている
    expect(testCondition(condition, flag)).toBe(trueWhenSet);
    expect(testCondition(condition, 0xFF & ~flag)).toBe(!trueWhenSet);
    // 全部立っている / 全部落ちている
    expect(testCondition(condition, 0xFF)).toBe(trueWhenSet);
    expect(testCondition(condition, 0x00)).toBe(!trueWhenSet);
  });

  it('F の全 256 通りで、各条件が対応するフラグ 1 つと一致する', () => {
    const mismatches: string[] = [];
    for (let flags = 0x00; flags <= 0xFF; flags++) {
      for (const { condition, flag, trueWhenSet } of cases) {
        const expected = ((flags & flag) !== 0) === trueWhenSet;
        if (testCondition(condition, flags) !== expected) {
          mismatches.push(`${condition} F=${flags}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('hasEvenParity', () => {
  it('代表的な値', () => {
    expect(hasEvenParity(0x00)).toBe(true); // 0 個
    expect(hasEvenParity(0x01)).toBe(false); // 1 個
    expect(hasEvenParity(0x03)).toBe(true); // 2 個
    expect(hasEvenParity(0x80)).toBe(false); // 1 個
    expect(hasEvenParity(0x81)).toBe(true); // 2 個
    expect(hasEvenParity(0x7F)).toBe(false); // 7 個
    expect(hasEvenParity(0xFF)).toBe(true); // 8 個
  });

  it('全 256 通りで、1 のビットを数えた結果と一致する', () => {
    const mismatches: number[] = [];
    for (let value = 0x00; value <= 0xFF; value++) {
      let ones = 0;
      for (let bit = 0; bit < 8; bit++) {
        ones += (value >> bit) & 1;
      }
      if (hasEvenParity(value) !== (ones % 2 === 0)) {
        mismatches.push(value);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('下位 8bit だけを見る', () => {
    expect(hasEvenParity(0x100)).toBe(true); // 下位 8bit は 0x00
    expect(hasEvenParity(0x101)).toBe(false); // 下位 8bit は 0x01
    expect(hasEvenParity(-1)).toBe(true); // 下位 8bit は 0xFF
  });
});
