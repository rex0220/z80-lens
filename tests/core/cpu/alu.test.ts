import { describe, expect, it } from 'vitest';
import {
  add16,
  add8,
  and8,
  ccf,
  cp8,
  cpl8,
  dec8,
  inc8,
  or8,
  scf,
  sub8,
  xor8,
} from '../../../src/core/cpu/alu';
import type { AluResult } from '../../../src/core/cpu/alu';
import {
  FLAG_3,
  FLAG_5,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
} from '../../../src/core/cpu/flags';

// ---------------------------------------------------------------------------
// 期待値を読みやすく書くための道具
// ---------------------------------------------------------------------------

type FlagName = 'S' | 'Z' | '5' | 'H' | '3' | 'PV' | 'N' | 'C';

const FLAG_BITS: Record<FlagName, number> = {
  S: FLAG_S,
  Z: FLAG_Z,
  '5': FLAG_5,
  H: FLAG_H,
  '3': FLAG_3,
  PV: FLAG_PV,
  N: FLAG_N,
  C: FLAG_C,
};

/** フラグ名の並びから F レジスタの値を作る。`F()` はすべて 0。 */
function F(...names: FlagName[]): number {
  return names.reduce((flags, name) => flags | FLAG_BITS[name], 0);
}

function hex(value: number, digits = 2): string {
  return value.toString(16).toUpperCase().padStart(digits, '0');
}

// ---------------------------------------------------------------------------
// 参照実装
//
// 本体（alu.ts）は XOR を使った式でフラグを求める。ここではそれと独立に、
// 1 ビットずつ桁上げ・借りを伝える素朴な計算と、符号付き整数としての範囲判定で求める。
// ---------------------------------------------------------------------------

interface Ripple {
  /** 演算結果（`width` ビット）。 */
  value: number;
  /** bit i が「桁 i からの桁上げ（減算では借り）」を表す。 */
  carries: number;
}

function rippleAdd(a: number, b: number, carryIn: number, width: number): Ripple {
  let carry = carryIn;
  let value = 0;
  let carries = 0;
  for (let bit = 0; bit < width; bit++) {
    const sum = ((a >>> bit) & 1) + ((b >>> bit) & 1) + carry; // 0〜3
    value |= (sum & 1) << bit;
    carry = sum >> 1;
    carries |= carry << bit;
  }
  return { value, carries };
}

function rippleSub(a: number, b: number, borrowIn: number, width: number): Ripple {
  let borrow = borrowIn;
  let value = 0;
  let carries = 0;
  for (let bit = 0; bit < width; bit++) {
    const difference = ((a >>> bit) & 1) - ((b >>> bit) & 1) - borrow; // -2〜1
    value |= (difference & 1) << bit;
    borrow = difference < 0 ? 1 : 0;
    carries |= borrow << bit;
  }
  return { value, carries };
}

function toSigned8(value: number): number {
  return value >= 0x80 ? value - 0x100 : value;
}

function isOutsideSigned8(value: number): boolean {
  return value < -128 || value > 127;
}

function countOnes(value: number): number {
  let ones = 0;
  for (let bit = 0; bit < 8; bit++) {
    ones += (value >> bit) & 1;
  }
  return ones;
}

/** 結果から決まる S・Z・ビット 5・ビット 3 を、1 つずつ条件で組み立てる。 */
function referenceSignZero53(value: number): number {
  return (
    ((value & 0x80) !== 0 ? FLAG_S : 0) |
    (value === 0 ? FLAG_Z : 0) |
    ((value & 0x20) !== 0 ? FLAG_5 : 0) |
    ((value & 0x08) !== 0 ? FLAG_3 : 0)
  );
}

function referenceAdd8(a: number, b: number, carryIn: boolean): AluResult {
  const carry = carryIn ? 1 : 0;
  const { value, carries } = rippleAdd(a, b, carry, 8);
  const flags =
    referenceSignZero53(value) |
    ((carries & 0x08) !== 0 ? FLAG_H : 0) |
    (isOutsideSigned8(toSigned8(a) + toSigned8(b) + carry) ? FLAG_PV : 0) |
    ((carries & 0x80) !== 0 ? FLAG_C : 0);
  return { value, flags };
}

function referenceSub8(a: number, b: number, carryIn: boolean): AluResult {
  const borrow = carryIn ? 1 : 0;
  const { value, carries } = rippleSub(a, b, borrow, 8);
  const flags =
    referenceSignZero53(value) |
    ((carries & 0x08) !== 0 ? FLAG_H : 0) |
    (isOutsideSigned8(toSigned8(a) - toSigned8(b) - borrow) ? FLAG_PV : 0) |
    FLAG_N |
    ((carries & 0x80) !== 0 ? FLAG_C : 0);
  return { value, flags };
}

function referenceLogic(value: number, halfCarry: boolean): AluResult {
  const flags =
    referenceSignZero53(value) |
    (halfCarry ? FLAG_H : 0) |
    (countOnes(value) % 2 === 0 ? FLAG_PV : 0);
  return { value, flags };
}

/**
 * 8bit の 2 項演算を全入力（256 × 256、`carries` の各値）で参照実装と比べ、
 * 食い違いを先頭から数件だけ文字列で返す。
 */
function findMismatches8(
  actual: (a: number, b: number, carryIn: boolean) => AluResult,
  expected: (a: number, b: number, carryIn: boolean) => AluResult,
  carries: readonly boolean[],
): string[] {
  const mismatches: string[] = [];
  for (const carryIn of carries) {
    for (let a = 0x00; a <= 0xFF; a++) {
      for (let b = 0x00; b <= 0xFF; b++) {
        const got = actual(a, b, carryIn);
        const want = expected(a, b, carryIn);
        if (got.value !== want.value || got.flags !== want.flags) {
          if (mismatches.length < 5) {
            mismatches.push(
              `a=${hex(a)} b=${hex(b)} carry=${carryIn}: ` +
                `got ${hex(got.value)}/F=${hex(got.flags)}, ` +
                `want ${hex(want.value)}/F=${hex(want.flags)}`,
            );
          }
        }
      }
    }
  }
  return mismatches;
}

// ---------------------------------------------------------------------------
// ADD / ADC
// ---------------------------------------------------------------------------

describe('add8（ADD A,s / ADC A,s）', () => {
  it.each([
    { a: 0x00, b: 0x00, carry: false, value: 0x00, flags: F('Z') },
    { a: 0x01, b: 0x02, carry: false, value: 0x03, flags: F() },
    // bit3 からの桁上げ（H）
    { a: 0x0F, b: 0x01, carry: false, value: 0x10, flags: F('H') },
    // +127 + 1 は符号付きの範囲を越える（P/V）
    { a: 0x7F, b: 0x01, carry: false, value: 0x80, flags: F('S', 'H', 'PV') },
    // 0xFF + 1 は 0 に戻る（Z と C。符号付きでは -1 + 1 = 0 なので P/V は立たない）
    { a: 0xFF, b: 0x01, carry: false, value: 0x00, flags: F('Z', 'H', 'C') },
    // -128 + -128 は範囲を越え、C も立つ
    { a: 0x80, b: 0x80, carry: false, value: 0x00, flags: F('Z', 'PV', 'C') },
    // 正 + 負は範囲を越えない
    { a: 0x7F, b: 0x80, carry: false, value: 0xFF, flags: F('S', '5', '3') },
    // 結果の bit5 / bit3 が写る
    { a: 0x20, b: 0x08, carry: false, value: 0x28, flags: F('5', '3') },
    // ADC: キャリー入力だけで境界を越える
    { a: 0xFF, b: 0x00, carry: true, value: 0x00, flags: F('Z', 'H', 'C') },
    { a: 0x7F, b: 0x00, carry: true, value: 0x80, flags: F('S', 'H', 'PV') },
    { a: 0x0F, b: 0x00, carry: true, value: 0x10, flags: F('H') },
    { a: 0x0F, b: 0x0F, carry: true, value: 0x1F, flags: F('H', '3') },
    { a: 0xFF, b: 0xFF, carry: true, value: 0xFF, flags: F('S', '5', 'H', '3', 'C') },
    { a: 0x00, b: 0x00, carry: true, value: 0x01, flags: F() },
  ])('$a + $b + carry($carry)', ({ a, b, carry, value, flags }) => {
    expect(add8(a, b, carry)).toEqual({ value, flags });
  });

  it('carryIn を省くと ADD（キャリー入力なし）になる', () => {
    expect(add8(0xFF, 0x00)).toEqual(add8(0xFF, 0x00, false));
    expect(add8(0xFF, 0x00)).toEqual({ value: 0xFF, flags: F('S', '5', '3') });
  });

  it('全入力（256 × 256 × キャリー入力の有無）で参照実装と一致する', () => {
    expect(findMismatches8(add8, referenceAdd8, [false, true])).toEqual([]);
  });

  it('オペランドは下位 8bit だけを使う', () => {
    expect(add8(0x1FF, 0x101)).toEqual(add8(0xFF, 0x01));
    expect(add8(-1, 0x01)).toEqual(add8(0xFF, 0x01));
  });
});

// ---------------------------------------------------------------------------
// SUB / SBC / CP
// ---------------------------------------------------------------------------

describe('sub8（SUB s / SBC A,s）', () => {
  it.each([
    { a: 0x42, b: 0x42, carry: false, value: 0x00, flags: F('Z', 'N') },
    { a: 0x03, b: 0x01, carry: false, value: 0x02, flags: F('N') },
    // bit4 からの借り（H）
    { a: 0x10, b: 0x01, carry: false, value: 0x0F, flags: F('H', '3', 'N') },
    // -128 - 1 は符号付きの範囲を越える（P/V）
    { a: 0x80, b: 0x01, carry: false, value: 0x7F, flags: F('5', 'H', '3', 'PV', 'N') },
    // 0 - 1 は借りが出る（C。符号付きでは 0 - 1 = -1 なので P/V は立たない）
    { a: 0x00, b: 0x01, carry: false, value: 0xFF, flags: F('S', '5', 'H', '3', 'N', 'C') },
    // +127 - (-1) は範囲を越える
    { a: 0x7F, b: 0xFF, carry: false, value: 0x80, flags: F('S', 'PV', 'N', 'C') },
    // 負 - 負は範囲を越えない
    { a: 0x80, b: 0x80, carry: false, value: 0x00, flags: F('Z', 'N') },
    // SBC: キャリー入力だけで境界を越える
    { a: 0x00, b: 0x00, carry: true, value: 0xFF, flags: F('S', '5', 'H', '3', 'N', 'C') },
    { a: 0x80, b: 0x00, carry: true, value: 0x7F, flags: F('5', 'H', '3', 'PV', 'N') },
    { a: 0x10, b: 0x00, carry: true, value: 0x0F, flags: F('H', '3', 'N') },
    // 0 - 0xFF - 1 = -256: 結果は 0 だが借りが出る
    { a: 0x00, b: 0xFF, carry: true, value: 0x00, flags: F('Z', 'H', 'N', 'C') },
    { a: 0x01, b: 0x00, carry: true, value: 0x00, flags: F('Z', 'N') },
  ])('$a - $b - carry($carry)', ({ a, b, carry, value, flags }) => {
    expect(sub8(a, b, carry)).toEqual({ value, flags });
  });

  it('carryIn を省くと SUB（キャリー入力なし）になる', () => {
    expect(sub8(0x00, 0x00)).toEqual({ value: 0x00, flags: F('Z', 'N') });
  });

  it('全入力（256 × 256 × キャリー入力の有無）で参照実装と一致する', () => {
    expect(findMismatches8(sub8, referenceSub8, [false, true])).toEqual([]);
  });

  it('オペランドは下位 8bit だけを使う', () => {
    expect(sub8(0x100, 0x101)).toEqual(sub8(0x00, 0x01));
    expect(sub8(-1, 0x01)).toEqual(sub8(0xFF, 0x01));
  });
});

describe('cp8（CP s）', () => {
  it.each([
    { a: 0x42, b: 0x42, flags: F('Z', 'N') },
    { a: 0x00, b: 0x01, flags: F('S', 'H', 'N', 'C') },
    { a: 0x80, b: 0x01, flags: F('H', 'PV', 'N') },
    // ビット 5 / 3 は結果（0x18）ではなくオペランド（0x28）から写る
    { a: 0x40, b: 0x28, flags: F('5', 'H', '3', 'N') },
    // 結果（0xFF）のビット 5 / 3 は写らない
    { a: 0xFF, b: 0x00, flags: F('S', 'N') },
  ])('$a と $b の比較', ({ a, b, flags }) => {
    expect(cp8(a, b)).toBe(flags);
  });

  it('全入力で、SUB のフラグのビット 5 / 3 だけをオペランドのものに差し替えた値と一致する', () => {
    const mismatches: string[] = [];
    for (let a = 0x00; a <= 0xFF; a++) {
      for (let b = 0x00; b <= 0xFF; b++) {
        const subFlags = referenceSub8(a, b, false).flags;
        const want =
          (subFlags & (FLAG_S | FLAG_Z | FLAG_H | FLAG_PV | FLAG_N | FLAG_C)) |
          ((b & 0x20) !== 0 ? FLAG_5 : 0) |
          ((b & 0x08) !== 0 ? FLAG_3 : 0);
        const got = cp8(a, b);
        if (got !== want && mismatches.length < 5) {
          mismatches.push(`a=${hex(a)} b=${hex(b)}: got F=${hex(got)}, want F=${hex(want)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// AND / OR / XOR
// ---------------------------------------------------------------------------

describe('and8（AND s）', () => {
  it.each([
    // H は常に 1、C と N は常に 0
    { a: 0xF0, b: 0x0F, value: 0x00, flags: F('Z', 'H', 'PV') },
    { a: 0xFF, b: 0x81, value: 0x81, flags: F('S', 'H', 'PV') }, // 1 が 2 個: 偶数
    { a: 0xFF, b: 0x80, value: 0x80, flags: F('S', 'H') }, // 1 が 1 個: 奇数
    { a: 0xFF, b: 0x28, value: 0x28, flags: F('5', 'H', '3', 'PV') },
    { a: 0xFF, b: 0xFF, value: 0xFF, flags: F('S', '5', 'H', '3', 'PV') },
  ])('$a AND $b', ({ a, b, value, flags }) => {
    expect(and8(a, b)).toEqual({ value, flags });
  });

  it('全入力で参照実装と一致する', () => {
    expect(
      findMismatches8(
        (a, b) => and8(a, b),
        (a, b) => referenceLogic(a & b, true),
        [false],
      ),
    ).toEqual([]);
  });
});

describe('or8（OR s）', () => {
  it.each([
    // H・N・C は常に 0
    { a: 0x00, b: 0x00, value: 0x00, flags: F('Z', 'PV') },
    { a: 0x80, b: 0x01, value: 0x81, flags: F('S', 'PV') },
    { a: 0x00, b: 0x01, value: 0x01, flags: F() },
    { a: 0xF0, b: 0x0F, value: 0xFF, flags: F('S', '5', '3', 'PV') },
  ])('$a OR $b', ({ a, b, value, flags }) => {
    expect(or8(a, b)).toEqual({ value, flags });
  });

  it('全入力で参照実装と一致する', () => {
    expect(
      findMismatches8(
        (a, b) => or8(a, b),
        (a, b) => referenceLogic(a | b, false),
        [false],
      ),
    ).toEqual([]);
  });
});

describe('xor8（XOR s）', () => {
  it.each([
    // H・N・C は常に 0
    { a: 0xFF, b: 0xFF, value: 0x00, flags: F('Z', 'PV') }, // XOR A と同じ形
    { a: 0xFF, b: 0x0F, value: 0xF0, flags: F('S', '5', 'PV') },
    { a: 0x01, b: 0x00, value: 0x01, flags: F() },
    { a: 0x80, b: 0x00, value: 0x80, flags: F('S') },
  ])('$a XOR $b', ({ a, b, value, flags }) => {
    expect(xor8(a, b)).toEqual({ value, flags });
  });

  it('全入力で参照実装と一致する', () => {
    expect(
      findMismatches8(
        (a, b) => xor8(a, b),
        (a, b) => referenceLogic(a ^ b, false),
        [false],
      ),
    ).toEqual([]);
  });
});

describe('論理演算のオペランド', () => {
  it('下位 8bit だけを使う', () => {
    expect(and8(0x1FF, 0x1F0)).toEqual(and8(0xFF, 0xF0));
    expect(or8(0x100, 0x200)).toEqual(or8(0x00, 0x00));
    expect(xor8(0x1FF, 0x00)).toEqual(xor8(0xFF, 0x00));
    expect(or8(-1, 0x00)).toEqual(or8(0xFF, 0x00));
  });
});

// ---------------------------------------------------------------------------
// INC / DEC（8bit）
// ---------------------------------------------------------------------------

describe('inc8（INC r / INC (HL)）', () => {
  it.each([
    { operand: 0x00, before: F(), value: 0x01, flags: F() },
    { operand: 0x0F, before: F(), value: 0x10, flags: F('H') },
    // +127 → -128（P/V）
    { operand: 0x7F, before: F(), value: 0x80, flags: F('S', 'H', 'PV') },
    // 0xFF → 0x00 でも C は立たない
    { operand: 0xFF, before: F(), value: 0x00, flags: F('Z', 'H') },
    // C は元の値を引き継ぐ
    { operand: 0xFF, before: F('C'), value: 0x00, flags: F('Z', 'H', 'C') },
    { operand: 0x27, before: F('C'), value: 0x28, flags: F('5', '3', 'C') },
    // 元の F の C 以外（N を含む）は引き継がない
    { operand: 0x00, before: 0xFF, value: 0x01, flags: F('C') },
    { operand: 0x00, before: 0xFF & ~FLAG_C, value: 0x01, flags: F() },
  ])('$operand を +1（元の F = $before）', ({ operand, before, value, flags }) => {
    expect(inc8(operand, before)).toEqual({ value, flags });
  });

  it('全入力で「1 を足した参照実装の結果に、元の C を差し替えたもの」と一致する', () => {
    const mismatches: string[] = [];
    for (const before of [0x00, FLAG_C, 0xFF, 0xFF & ~FLAG_C]) {
      for (let operand = 0x00; operand <= 0xFF; operand++) {
        const reference = referenceAdd8(operand, 0x01, false);
        const want = {
          value: reference.value,
          flags: (reference.flags & ~FLAG_C) | (before & FLAG_C),
        };
        const got = inc8(operand, before);
        if (got.value !== want.value || got.flags !== want.flags) {
          mismatches.push(`operand=${hex(operand)} F=${hex(before)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('オペランドは下位 8bit だけを使う', () => {
    expect(inc8(0x1FF, 0x00)).toEqual(inc8(0xFF, 0x00));
  });
});

describe('dec8（DEC r / DEC (HL)）', () => {
  it.each([
    { operand: 0x02, before: F(), value: 0x01, flags: F('N') },
    { operand: 0x01, before: F(), value: 0x00, flags: F('Z', 'N') },
    { operand: 0x10, before: F(), value: 0x0F, flags: F('H', '3', 'N') },
    // -128 → +127（P/V）
    { operand: 0x80, before: F(), value: 0x7F, flags: F('5', 'H', '3', 'PV', 'N') },
    // 0x00 → 0xFF でも C は立たない
    { operand: 0x00, before: F(), value: 0xFF, flags: F('S', '5', 'H', '3', 'N') },
    // C は元の値を引き継ぐ
    { operand: 0x01, before: F('C'), value: 0x00, flags: F('Z', 'N', 'C') },
    // 元の F の C 以外は引き継がない
    { operand: 0x02, before: 0xFF, value: 0x01, flags: F('N', 'C') },
    { operand: 0x02, before: 0xFF & ~FLAG_C, value: 0x01, flags: F('N') },
  ])('$operand を -1（元の F = $before）', ({ operand, before, value, flags }) => {
    expect(dec8(operand, before)).toEqual({ value, flags });
  });

  it('全入力で「1 を引いた参照実装の結果に、元の C を差し替えたもの」と一致する', () => {
    const mismatches: string[] = [];
    for (const before of [0x00, FLAG_C, 0xFF, 0xFF & ~FLAG_C]) {
      for (let operand = 0x00; operand <= 0xFF; operand++) {
        const reference = referenceSub8(operand, 0x01, false);
        const want = {
          value: reference.value,
          flags: (reference.flags & ~FLAG_C) | (before & FLAG_C),
        };
        const got = dec8(operand, before);
        if (got.value !== want.value || got.flags !== want.flags) {
          mismatches.push(`operand=${hex(operand)} F=${hex(before)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('オペランドは下位 8bit だけを使う', () => {
    expect(dec8(0x100, 0x00)).toEqual(dec8(0x00, 0x00));
  });
});

// ---------------------------------------------------------------------------
// ADD HL,ss
// ---------------------------------------------------------------------------

describe('add16（ADD HL,ss）', () => {
  it.each([
    { a: 0x0000, b: 0x0000, before: F(), value: 0x0000, flags: F() },
    { a: 0x1234, b: 0x0101, before: F(), value: 0x1335, flags: F() },
    // bit11 からの桁上げ（H）
    { a: 0x0FFF, b: 0x0001, before: F(), value: 0x1000, flags: F('H') },
    // 下位バイトの桁上げは H にならない
    { a: 0x00FF, b: 0x0001, before: F(), value: 0x0100, flags: F() },
    // bit15 からの桁上げ（C）。結果が 0 でも Z は変えない
    { a: 0x8000, b: 0x8000, before: F(), value: 0x0000, flags: F('C') },
    { a: 0xFFFF, b: 0x0001, before: F(), value: 0x0000, flags: F('H', 'C') },
    // 結果の bit15 が立っても S は変えない
    { a: 0x7FFF, b: 0x0001, before: F(), value: 0x8000, flags: F('H') },
    // ビット 5 / 3 は結果の上位バイト（0x28）から写る
    { a: 0x2000, b: 0x0800, before: F(), value: 0x2800, flags: F('5', '3') },
    // 下位バイトのビット 5 / 3 は写らない
    { a: 0x0020, b: 0x0008, before: F(), value: 0x0028, flags: F() },
    // S・Z・P/V は元の値を引き継ぎ、N は 0 に、H と C は計算し直す
    { a: 0x0001, b: 0x0001, before: 0xFF, value: 0x0002, flags: F('S', 'Z', 'PV') },
    { a: 0xFFFF, b: 0x0001, before: F('S', 'Z', 'PV', 'N'), value: 0x0000, flags: F('S', 'Z', 'H', 'PV', 'C') },
    { a: 0xFFFF, b: 0xFFFF, before: F(), value: 0xFFFE, flags: F('5', 'H', '3', 'C') },
  ])('$a + $b（元の F = $before）', ({ a, b, before, value, flags }) => {
    expect(add16(a, b, before)).toEqual({ value, flags });
  });

  it('境界値の総当たりと疑似乱数の入力で、参照実装と一致する', () => {
    const boundaries = [
      0x0000, 0x0001, 0x00FF, 0x0100, 0x07FF, 0x0800, 0x0FFF, 0x1000, 0x1FFF, 0x2000, 0x2800,
      0x7FFF, 0x8000, 0x8001, 0xEFFF, 0xF000, 0xF800, 0xFFFE, 0xFFFF,
    ];
    const pairs: [number, number][] = [];
    for (const a of boundaries) {
      for (const b of boundaries) {
        pairs.push([a, b]);
      }
    }
    // 再現できるよう、固定の種から線形合同法で作る。
    let seed = 0x1234_5678;
    const next16 = (): number => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      return (seed >>> 8) & 0xFFFF;
    };
    for (let i = 0; i < 20_000; i++) {
      pairs.push([next16(), next16()]);
    }

    const mismatches: string[] = [];
    for (const before of [0x00, 0xFF, F('S', 'Z', 'PV'), F('N', 'H', 'C')]) {
      for (const [a, b] of pairs) {
        const { value, carries } = rippleAdd(a, b, 0, 16);
        const want = {
          value,
          flags:
            (before & (FLAG_S | FLAG_Z | FLAG_PV)) |
            ((value & 0x2000) !== 0 ? FLAG_5 : 0) |
            ((value & 0x0800) !== 0 ? FLAG_3 : 0) |
            ((carries & 0x0800) !== 0 ? FLAG_H : 0) |
            ((carries & 0x8000) !== 0 ? FLAG_C : 0),
        };
        const got = add16(a, b, before);
        if ((got.value !== want.value || got.flags !== want.flags) && mismatches.length < 5) {
          mismatches.push(
            `a=${hex(a, 4)} b=${hex(b, 4)} F=${hex(before)}: ` +
              `got ${hex(got.value, 4)}/F=${hex(got.flags)}, ` +
              `want ${hex(want.value, 4)}/F=${hex(want.flags)}`,
          );
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('オペランドは下位 16bit だけを使う', () => {
    expect(add16(0x1_FFFF, 0x1_0001, 0x00)).toEqual(add16(0xFFFF, 0x0001, 0x00));
    expect(add16(-1, 0x0001, 0x00)).toEqual(add16(0xFFFF, 0x0001, 0x00));
  });
});

// ---------------------------------------------------------------------------
// 共通の性質
// ---------------------------------------------------------------------------

describe('結果の範囲', () => {
  it('8bit 演算の value と flags は常に 0x00–0xFF に収まる', () => {
    const outOfRange: string[] = [];
    const check = (name: string, result: AluResult): void => {
      const ok =
        Number.isInteger(result.value) &&
        result.value >= 0x00 &&
        result.value <= 0xFF &&
        Number.isInteger(result.flags) &&
        result.flags >= 0x00 &&
        result.flags <= 0xFF;
      if (!ok && outOfRange.length < 5) {
        outOfRange.push(`${name}: ${result.value}/${result.flags}`);
      }
    };
    for (const a of [-256, -1, 0x00, 0x7F, 0x80, 0xFF, 0x100, 0x1FF, 0xFFFF]) {
      for (const b of [-256, -1, 0x00, 0x7F, 0x80, 0xFF, 0x100, 0x1FF, 0xFFFF]) {
        check('add8', add8(a, b, true));
        check('sub8', sub8(a, b, true));
        check('cp8', { value: 0, flags: cp8(a, b) });
        check('and8', and8(a, b));
        check('or8', or8(a, b));
        check('xor8', xor8(a, b));
        check('inc8', inc8(a, b));
        check('dec8', dec8(a, b));
      }
    }
    expect(outOfRange).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// CPL / SCF / CCF
//
// 参照実装は、フラグ 1 つずつを真偽値で決めてから F を組み立てる。
// ---------------------------------------------------------------------------

interface FlagSet {
  S: boolean;
  Z: boolean;
  H: boolean;
  PV: boolean;
  N: boolean;
  C: boolean;
}

function unpackFlags(flags: number): FlagSet {
  return {
    S: (flags & FLAG_S) !== 0,
    Z: (flags & FLAG_Z) !== 0,
    H: (flags & FLAG_H) !== 0,
    PV: (flags & FLAG_PV) !== 0,
    N: (flags & FLAG_N) !== 0,
    C: (flags & FLAG_C) !== 0,
  };
}

/** 6 つのフラグと、未定義ビット 5 / 3 の写し元から F を組み立てる。 */
function packFlags(set: FlagSet, undocumentedSource: number): number {
  return (
    (set.S ? 0x80 : 0) |
    (set.Z ? 0x40 : 0) |
    (undocumentedSource & 0x20) |
    (set.H ? 0x10 : 0) |
    (undocumentedSource & 0x08) |
    (set.PV ? 0x04 : 0) |
    (set.N ? 0x02 : 0) |
    (set.C ? 0x01 : 0)
  );
}

describe('cpl8（CPL）', () => {
  it.each([
    { a: 0x00, value: 0xFF },
    { a: 0xFF, value: 0x00 },
    { a: 0xA5, value: 0x5A },
    { a: 0x0F, value: 0xF0 },
    { a: 0x80, value: 0x7F },
  ])('$a を反転すると $value', ({ a, value }) => {
    expect(cpl8(a, 0x00).value).toBe(value);
  });

  it('H と N を立て、S・Z・P/V・C は元のまま（結果が 0x00 でも Z は立たない）', () => {
    expect(cpl8(0xFF, 0x00)).toEqual({ value: 0x00, flags: F('H', 'N') });
    expect(cpl8(0xFF, F('S', 'Z', 'PV', 'C'))).toEqual({
      value: 0x00,
      flags: F('S', 'Z', 'PV', 'C', 'H', 'N'),
    });
  });

  it('未定義ビット 5 / 3 は、反転後の A から写す', () => {
    expect(cpl8(0x00, 0x00).flags).toBe(F('H', 'N', '5', '3')); // 結果 0xFF
    expect(cpl8(0x28, F('5', '3')).flags).toBe(F('H', 'N')); //    結果 0xD7
  });

  it('全入力（A 256 通り × F 256 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let a = 0; a <= 0xFF; a++) {
      let inverted = 0;
      for (let bit = 0; bit < 8; bit++) {
        inverted |= (1 - ((a >> bit) & 1)) << bit;
      }
      for (let flags = 0; flags <= 0xFF; flags++) {
        const expected = packFlags({ ...unpackFlags(flags), H: true, N: true }, inverted);
        const actual = cpl8(a, flags);
        if (actual.value !== inverted || actual.flags !== expected) {
          mismatches.push(`A=${hex(a)} F=${hex(flags)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('scf（SCF）', () => {
  it('C を立て、H と N を消し、S・Z・P/V は元のまま', () => {
    expect(scf(0x00, 0x00)).toBe(F('C'));
    expect(scf(0x00, F('H', 'N'))).toBe(F('C'));
    expect(scf(0x00, F('S', 'Z', 'PV', 'H', 'N', 'C'))).toBe(F('S', 'Z', 'PV', 'C'));
  });

  it('未定義ビット 5 / 3 は、F の元の値ではなく A から写す', () => {
    expect(scf(0x28, 0x00)).toBe(F('C', '5', '3'));
    expect(scf(0x00, F('5', '3'))).toBe(F('C'));
    expect(scf(0x20, F('3'))).toBe(F('C', '5'));
  });

  it('全入力（A 256 通り × F 256 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let a = 0; a <= 0xFF; a++) {
      for (let flags = 0; flags <= 0xFF; flags++) {
        const expected = packFlags({ ...unpackFlags(flags), H: false, N: false, C: true }, a);
        if (scf(a, flags) !== expected) {
          mismatches.push(`A=${hex(a)} F=${hex(flags)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('ccf（CCF）', () => {
  it('C が 0 なら C を立て、H は 0', () => {
    expect(ccf(0x00, 0x00)).toBe(F('C'));
    expect(ccf(0x00, F('H'))).toBe(F('C'));
  });

  it('C が 1 なら C を消し、H に元の C（1）が入る', () => {
    expect(ccf(0x00, F('C'))).toBe(F('H'));
    expect(ccf(0x00, F('C', 'H'))).toBe(F('H'));
  });

  it('N を消し、S・Z・P/V は元のまま', () => {
    expect(ccf(0x00, F('S', 'Z', 'PV', 'N'))).toBe(F('S', 'Z', 'PV', 'C'));
    expect(ccf(0x00, F('S', 'Z', 'PV', 'N', 'C'))).toBe(F('S', 'Z', 'PV', 'H'));
  });

  it('2 回続けると C は元に戻る', () => {
    for (const flags of [0x00, F('C')]) {
      expect(ccf(0x00, ccf(0x00, flags)) & FLAG_C).toBe(flags & FLAG_C);
    }
  });

  it('未定義ビット 5 / 3 は A から写す', () => {
    expect(ccf(0x28, 0x00)).toBe(F('C', '5', '3'));
    expect(ccf(0x00, F('5', '3', 'C'))).toBe(F('H'));
  });

  it('全入力（A 256 通り × F 256 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let a = 0; a <= 0xFF; a++) {
      for (let flags = 0; flags <= 0xFF; flags++) {
        const before = unpackFlags(flags);
        const expected = packFlags({ ...before, H: before.C, N: false, C: !before.C }, a);
        if (ccf(a, flags) !== expected) {
          mismatches.push(`A=${hex(a)} F=${hex(flags)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});
