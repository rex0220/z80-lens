import { describe, expect, it } from 'vitest';
import {
  adc16,
  add16,
  add8,
  and8,
  bit8,
  bit8Indexed,
  blockCompareFlags,
  blockIoFlags,
  blockTransferFlags,
  ccf,
  cp8,
  cpl8,
  daa,
  dec8,
  in8Flags,
  inc8,
  loadIRFlags,
  neg8,
  or8,
  res8,
  rl8,
  rla,
  rlc8,
  rlca,
  rld,
  rr8,
  rra,
  rrc8,
  rrca,
  rrd,
  sbc16,
  scf,
  set8,
  sla8,
  sll8,
  sra8,
  srl8,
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
        check('rlca', rlca(a, b));
        check('rrca', rrca(a, b));
        check('rla', rla(a, b));
        check('rra', rra(a, b));
        check('daa', daa(a, b));
        check('cpl8', cpl8(a, b));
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

// ---------------------------------------------------------------------------
// RLCA / RRCA / RLA / RRA
//
// 参照実装は、8 つのビットを配列にして、1 つずつ置き直す。
// ---------------------------------------------------------------------------

function toBits(value: number): boolean[] {
  return Array.from({ length: 8 }, (_, bit) => ((value >> bit) & 1) === 1);
}

function fromBits(bits: readonly boolean[]): number {
  return bits.reduce((value, isSet, bit) => value + (isSet ? 2 ** bit : 0), 0);
}

type RotateName = 'rlca' | 'rrca' | 'rla' | 'rra';

const ROTATES: Record<RotateName, (a: number, flags: number) => AluResult> = { rlca, rrca, rla, rra };

/** 回した後のビット（bit0 から）と、押し出されたビット。 */
function referenceRotate(name: RotateName, a: number, carryIn: boolean): { bits: boolean[]; out: boolean } {
  const bits = toBits(a);
  const [bit0, bit1, bit2, bit3, bit4, bit5, bit6, bit7] = bits as [
    boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  ];
  switch (name) {
    case 'rlca':
      return { bits: [bit7, bit0, bit1, bit2, bit3, bit4, bit5, bit6], out: bit7 };
    case 'rrca':
      return { bits: [bit1, bit2, bit3, bit4, bit5, bit6, bit7, bit0], out: bit0 };
    case 'rla':
      return { bits: [carryIn, bit0, bit1, bit2, bit3, bit4, bit5, bit6], out: bit7 };
    case 'rra':
      return { bits: [bit1, bit2, bit3, bit4, bit5, bit6, bit7, carryIn], out: bit0 };
  }
}

describe('rlca / rrca / rla / rra（A を回す 4 命令）', () => {
  it.each<[RotateName, number, FlagName[], number, FlagName[]]>([
    // RLCA: bit7 が、bit0 と C へ入る
    ['rlca', 0x81, [], 0x03, ['C']],
    ['rlca', 0x40, ['C'], 0x80, []],
    ['rlca', 0x01, [], 0x02, []],
    // RRCA: bit0 が、bit7 と C へ入る
    ['rrca', 0x81, [], 0xC0, ['C']],
    ['rrca', 0x02, ['C'], 0x01, []],
    ['rrca', 0x01, [], 0x80, ['C']],
    // RLA: 元の C が bit0 へ、bit7 が C へ入る
    ['rla', 0x80, [], 0x00, ['C']],
    ['rla', 0x00, ['C'], 0x01, []],
    ['rla', 0x81, ['C'], 0x03, ['C']],
    // RRA: 元の C が bit7 へ、bit0 が C へ入る
    ['rra', 0x01, [], 0x00, ['C']],
    ['rra', 0x00, ['C'], 0x80, []],
    ['rra', 0x81, ['C'], 0xC0, ['C']],
  ])('%s: A = 0x%s、F = %j → A = 0x%s、F = %j', (name, a, flags, value, expected) => {
    expect(ROTATES[name](a, F(...flags))).toEqual({ value, flags: F(...expected) });
  });

  it('H と N を消し、S・Z・P/V は元のまま（結果が 0 でも Z を立てず、bit7 が立っても S を立てない）', () => {
    for (const name of ['rlca', 'rrca', 'rla', 'rra'] as const) {
      // A = 0 は、回しても 0
      expect(ROTATES[name](0x00, F('H', 'N')), name).toEqual({ value: 0x00, flags: F() });
      expect(ROTATES[name](0x00, F('S', 'Z', 'PV', 'H', 'N')), name).toEqual({
        value: 0x00,
        flags: F('S', 'Z', 'PV'),
      });
    }
    // 0x40 を左へ回すと 0x80（bit7 が立つ）
    expect(rlca(0x40, F())).toEqual({ value: 0x80, flags: F() });
    expect(rla(0x40, F())).toEqual({ value: 0x80, flags: F() });
  });

  it('未定義ビット 5 / 3 は、回した後の A から写す', () => {
    expect(rlca(0x14, F('5', '3')).flags).toBe(F('5', '3')); //  結果 0x28
    expect(rlca(0x00, F('5', '3')).flags).toBe(F()); //           結果 0x00
    expect(rrca(0x50, F()).flags).toBe(F('5', '3')); //           結果 0x28
    expect(rla(0x14, F()).flags).toBe(F('5', '3'));
    expect(rra(0x50, F()).flags).toBe(F('5', '3'));
  });

  it('RLCA / RRCA は、元の C を使わない。RLA / RRA は使う', () => {
    for (let a = 0; a <= 0xFF; a++) {
      expect(rlca(a, F('C')).value).toBe(rlca(a, F()).value);
      expect(rrca(a, F('C')).value).toBe(rrca(a, F()).value);
      expect(rla(a, F('C')).value).toBe(rla(a, F()).value | 0x01);
      expect(rra(a, F('C')).value).toBe(rra(a, F()).value | 0x80);
    }
  });

  it('RLCA と RRCA は互いの逆。8 回で元に戻る', () => {
    for (let a = 0; a <= 0xFF; a++) {
      expect(rrca(rlca(a, 0).value, 0).value).toBe(a);
      let left = a;
      let right = a;
      for (let count = 0; count < 8; count++) {
        left = rlca(left, 0).value;
        right = rrca(right, 0).value;
      }
      expect(left).toBe(a);
      expect(right).toBe(a);
    }
  });

  it('RLA / RRA は、C を含めた 9 ビットを回す。9 回で A も C も元に戻る', () => {
    for (let a = 0; a <= 0xFF; a++) {
      for (const carry of [0, FLAG_C]) {
        let left: AluResult = { value: a, flags: carry };
        let right: AluResult = { value: a, flags: carry };
        for (let count = 0; count < 9; count++) {
          left = rla(left.value, left.flags);
          right = rra(right.value, right.flags);
        }
        expect(left).toEqual({ value: a, flags: (a & 0x28) | carry });
        expect(right).toEqual({ value: a, flags: (a & 0x28) | carry });
        // RRA は RLA の逆
        const forward = rla(a, carry);
        expect(rra(forward.value, forward.flags)).toEqual({ value: a, flags: (a & 0x28) | carry });
      }
    }
  });

  it('全入力（4 命令 × A 256 通り × F 256 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (const name of ['rlca', 'rrca', 'rla', 'rra'] as const) {
      for (let a = 0; a <= 0xFF; a++) {
        for (let flags = 0; flags <= 0xFF; flags++) {
          const before = unpackFlags(flags);
          const { bits, out } = referenceRotate(name, a, before.C);
          const value = fromBits(bits);
          const expected = packFlags({ ...before, H: false, N: false, C: out }, value);
          const actual = ROTATES[name](a, flags);
          if ((actual.value !== value || actual.flags !== expected) && mismatches.length < 5) {
            mismatches.push(`${name} A=${hex(a)} F=${hex(flags)}`);
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// DAA
//
// 本体は「条件から補正の値を組み立てる」書き方。参照実装は、Z80 の動きをまとめた表
// （C・上の桁・H・下の桁の組み合わせ → 足す値、補正後の C、補正後の H）を、そのまま引く。
// ---------------------------------------------------------------------------

/** 上の桁（または下の桁）が `low`〜`high` の範囲にあるか。 */
function within(nibble: number, low: number, high: number): boolean {
  return nibble >= low && nibble <= high;
}

/** 補正で足す値（減算の後なら引く値）。 */
function referenceDaaCorrection(carry: boolean, high: number, half: boolean, low: number): number {
  if (!carry) {
    if (within(low, 0x0, 0x9)) {
      if (!half) {
        return within(high, 0x0, 0x9) ? 0x00 : 0x60;
      }
      return within(high, 0x0, 0x9) ? 0x06 : 0x66;
    }
    // 下の桁が A〜F
    return within(high, 0x0, 0x8) ? 0x06 : 0x66;
  }
  // C が立っている: 上の桁は必ず補正する
  return within(low, 0x0, 0x9) && !half ? 0x60 : 0x66;
}

/** 補正後の C。 */
function referenceDaaCarry(carry: boolean, high: number, low: number): boolean {
  if (carry) {
    return true;
  }
  return within(low, 0x0, 0x9) ? within(high, 0xA, 0xF) : within(high, 0x9, 0xF);
}

/** 補正後の H。 */
function referenceDaaHalf(subtract: boolean, half: boolean, low: number): boolean {
  if (!subtract) {
    return within(low, 0xA, 0xF);
  }
  return half && within(low, 0x0, 0x5);
}

function referenceDaa(a: number, flags: number): AluResult {
  const before = unpackFlags(flags);
  const high = a >> 4;
  const low = a & 0x0F;
  const correction = referenceDaaCorrection(before.C, high, before.H, low);
  const value = before.N
    ? rippleSub(a, correction, 0, 8).value
    : rippleAdd(a, correction, 0, 8).value;
  const after: FlagSet = {
    S: (value & 0x80) !== 0,
    Z: value === 0,
    H: referenceDaaHalf(before.N, before.H, low),
    PV: countOnes(value) % 2 === 0,
    N: before.N,
    C: referenceDaaCarry(before.C, high, low),
  };
  return { value, flags: packFlags(after, value) };
}

/** 0〜99 の数を、BCD（上の桁を上位 4 ビット、下の桁を下位 4 ビット）にする。 */
function toBcd(value: number): number {
  return (Math.floor(value / 10) << 4) | (value % 10);
}

describe('daa（DAA）', () => {
  it.each<[string, number, FlagName[], number, FlagName[]]>([
    ['補正の要らない値は、そのまま', 0x42, [], 0x42, ['PV']],
    ['15 + 27 = 0x3C → 42', 0x3C, [], 0x42, ['H', 'PV']],
    ['19 + 28 = 0x41（H あり）→ 47', 0x41, ['H'], 0x47, ['PV']],
    ['90 + 20 = 0xB0 → 10、桁上がり', 0xB0, [], 0x10, ['C']],
    ['99 + 1 = 0x9A → 00、桁上がり', 0x9A, [], 0x00, ['Z', 'H', 'PV', 'C']],
    ['91 + 91 = 0x22（C あり）→ 82、桁上がり', 0x22, ['C'], 0x82, ['S', 'PV', 'C']],
    ['42 - 15 = 0x2D（N・H あり）→ 27', 0x2D, ['N', 'H'], 0x27, ['5', 'PV', 'N']],
    ['10 - 20 = 0xF0（N・C あり）→ 90、借り', 0xF0, ['N', 'C'], 0x90, ['S', 'PV', 'N', 'C']],
    ['0 - 1 = 0xFF（N・H・C あり）→ 99、借り', 0xFF, ['N', 'H', 'C'], 0x99, ['S', '3', 'PV', 'N', 'C']],
  ])('%s', (_name, a, flags, value, expected) => {
    expect(daa(a, F(...flags))).toEqual({ value, flags: F(...expected) });
  });

  it('N は変えない。一度立った C は、補正しても消えない', () => {
    for (let a = 0; a <= 0xFF; a++) {
      for (const flags of [F(), F('H'), F('N'), F('N', 'H')]) {
        expect(daa(a, flags).flags & FLAG_N, `A=${hex(a)}`).toBe(flags & FLAG_N);
        expect(daa(a, flags | FLAG_C).flags & FLAG_C, `A=${hex(a)}`).toBe(FLAG_C);
      }
    }
  });

  it('S・Z・P/V と、未定義ビット 5 / 3 は、補正した後の A から決まる（元の F に関係しない）', () => {
    for (let a = 0; a <= 0xFF; a++) {
      for (const flags of [F(), F('C'), F('H'), F('N'), F('N', 'H', 'C')]) {
        const noise = F('S', 'Z', 'PV', '5', '3');
        const clean = daa(a, flags);
        expect(daa(a, flags | noise)).toEqual(clean);
        expect(clean.flags & (FLAG_S | FLAG_Z | FLAG_5 | FLAG_3)).toBe(
          referenceSignZero53(clean.value),
        );
      }
    }
  });

  it('BCD の足し算: 0〜99 の 2 数（と桁上がり）を足して DAA すると、10 進の和になる', () => {
    const problems: string[] = [];
    for (let x = 0; x <= 99; x++) {
      for (let y = 0; y <= 99; y++) {
        for (const carryIn of [0, 1]) {
          const sum = add8(toBcd(x), toBcd(y), carryIn === 1);
          const adjusted = daa(sum.value, sum.flags);
          const total = x + y + carryIn;
          const ok =
            adjusted.value === toBcd(total % 100) &&
            ((adjusted.flags & FLAG_C) !== 0) === total > 99 &&
            (adjusted.flags & FLAG_N) === 0;
          if (!ok && problems.length < 5) {
            problems.push(`${x} + ${y} + ${carryIn}: ${hex(adjusted.value)} F=${hex(adjusted.flags)}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('BCD の引き算: 0〜99 の 2 数（と借り）を引いて DAA すると、10 進の差になる', () => {
    const problems: string[] = [];
    for (let x = 0; x <= 99; x++) {
      for (let y = 0; y <= 99; y++) {
        for (const borrowIn of [0, 1]) {
          const difference = sub8(toBcd(x), toBcd(y), borrowIn === 1);
          const adjusted = daa(difference.value, difference.flags);
          const total = x - y - borrowIn;
          const ok =
            adjusted.value === toBcd((total + 100) % 100) &&
            ((adjusted.flags & FLAG_C) !== 0) === total < 0 &&
            (adjusted.flags & FLAG_N) !== 0;
          if (!ok && problems.length < 5) {
            problems.push(`${x} - ${y} - ${borrowIn}: ${hex(adjusted.value)} F=${hex(adjusted.flags)}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('BCD の 1 増やし・1 減らし: INC / DEC の後の DAA でも、10 進の値になる', () => {
    for (let x = 0; x <= 99; x++) {
      // 09 → 0x0A → 10、99 → 0x9A → 00
      const incremented = inc8(toBcd(x), 0);
      expect(daa(incremented.value, incremented.flags).value, `${x} + 1`).toBe(toBcd((x + 1) % 100));
      // 10 → 0x0F → 09、00 → 0xFF → 99
      const decremented = dec8(toBcd(x), 0);
      expect(daa(decremented.value, decremented.flags).value, `${x} - 1`).toBe(toBcd((x + 99) % 100));
    }
  });

  it('全入力（A 256 通り × F 256 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let a = 0; a <= 0xFF; a++) {
      for (let flags = 0; flags <= 0xFF; flags++) {
        const actual = daa(a, flags);
        const expected = referenceDaa(a, flags);
        if (
          (actual.value !== expected.value || actual.flags !== expected.flags) &&
          mismatches.length < 5
        ) {
          mismatches.push(
            `A=${hex(a)} F=${hex(flags)}: got ${hex(actual.value)}/F=${hex(actual.flags)}, ` +
              `want ${hex(expected.value)}/F=${hex(expected.flags)}`,
          );
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// CB のローテート・シフト（RLC / RRC / RL / RR / SLA / SRA / SLL / SRL）
//
// 参照実装は、A を回す 4 命令と同じく、8 つのビットを配列にして 1 つずつ置き直す。
// フラグは、1 つずつ真偽値で決めてから F を組み立てる。
// ---------------------------------------------------------------------------

type ShiftName = 'rlc8' | 'rrc8' | 'rl8' | 'rr8' | 'sla8' | 'sra8' | 'sll8' | 'srl8';

const SHIFT_NAMES: readonly ShiftName[] = ['rlc8', 'rrc8', 'rl8', 'rr8', 'sla8', 'sra8', 'sll8', 'srl8'];

const SHIFTS: Record<ShiftName, (operand: number, flags: number) => AluResult> = {
  rlc8,
  rrc8,
  rl8,
  rr8,
  sla8,
  sra8,
  sll8,
  srl8,
};

/** ずらした（回した）後のビット（bit0 から）と、押し出されたビット。 */
function referenceShift(name: ShiftName, operand: number, carryIn: boolean): { bits: boolean[]; out: boolean } {
  const [bit0, bit1, bit2, bit3, bit4, bit5, bit6, bit7] = toBits(operand) as [
    boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  ];
  switch (name) {
    case 'rlc8':
      return { bits: [bit7, bit0, bit1, bit2, bit3, bit4, bit5, bit6], out: bit7 };
    case 'rrc8':
      return { bits: [bit1, bit2, bit3, bit4, bit5, bit6, bit7, bit0], out: bit0 };
    case 'rl8':
      return { bits: [carryIn, bit0, bit1, bit2, bit3, bit4, bit5, bit6], out: bit7 };
    case 'rr8':
      return { bits: [bit1, bit2, bit3, bit4, bit5, bit6, bit7, carryIn], out: bit0 };
    case 'sla8':
      return { bits: [false, bit0, bit1, bit2, bit3, bit4, bit5, bit6], out: bit7 };
    case 'sra8':
      return { bits: [bit1, bit2, bit3, bit4, bit5, bit6, bit7, bit7], out: bit0 };
    case 'sll8':
      return { bits: [true, bit0, bit1, bit2, bit3, bit4, bit5, bit6], out: bit7 };
    case 'srl8':
      return { bits: [bit1, bit2, bit3, bit4, bit5, bit6, bit7, false], out: bit0 };
  }
}

describe('rlc8 / rrc8 / rl8 / rr8 / sla8 / sra8 / sll8 / srl8（CB のローテート・シフト）', () => {
  it.each<[ShiftName, number, FlagName[], number, FlagName[]]>([
    // RLC: bit7 が、bit0 と C へ入る
    ['rlc8', 0x81, [], 0x03, ['PV', 'C']],
    ['rlc8', 0x40, ['C'], 0x80, ['S']],
    ['rlc8', 0x00, ['C'], 0x00, ['Z', 'PV']],
    // RRC: bit0 が、bit7 と C へ入る
    ['rrc8', 0x81, [], 0xC0, ['S', 'PV', 'C']],
    ['rrc8', 0x02, ['C'], 0x01, []],
    ['rrc8', 0x01, [], 0x80, ['S', 'C']],
    // RL: 元の C が bit0 へ、bit7 が C へ入る
    ['rl8', 0x80, [], 0x00, ['Z', 'PV', 'C']],
    ['rl8', 0x00, ['C'], 0x01, []],
    ['rl8', 0x81, ['C'], 0x03, ['PV', 'C']],
    // RR: 元の C が bit7 へ、bit0 が C へ入る
    ['rr8', 0x01, [], 0x00, ['Z', 'PV', 'C']],
    ['rr8', 0x00, ['C'], 0x80, ['S']],
    ['rr8', 0x81, ['C'], 0xC0, ['S', 'PV', 'C']],
    // SLA: bit0 に 0 が入る（元の C は使わない）
    ['sla8', 0x81, ['C'], 0x02, ['C']],
    ['sla8', 0x80, [], 0x00, ['Z', 'PV', 'C']],
    ['sla8', 0x41, [], 0x82, ['S', 'PV']],
    // SRA: bit7（符号）が残る
    ['sra8', 0x81, [], 0xC0, ['S', 'PV', 'C']],
    ['sra8', 0x80, ['C'], 0xC0, ['S', 'PV']],
    ['sra8', 0x01, [], 0x00, ['Z', 'PV', 'C']],
    ['sra8', 0x7E, [], 0x3F, ['5', '3', 'PV']],
    // SLL: bit0 に 1 が入る
    ['sll8', 0x80, [], 0x01, ['C']],
    ['sll8', 0x00, ['C'], 0x01, []],
    ['sll8', 0x41, [], 0x83, ['S']],
    // SRL: bit7 に 0 が入る
    ['srl8', 0x81, ['C'], 0x40, ['C']],
    ['srl8', 0x01, [], 0x00, ['Z', 'PV', 'C']],
    ['srl8', 0x80, [], 0x40, []],
  ])('%s: 値 = 0x%s、F = %j → 値 = 0x%s、F = %j', (name, operand, flags, value, expected) => {
    expect(SHIFTS[name](operand, F(...flags))).toEqual({ value, flags: F(...expected) });
  });

  it('S・Z・P/V は結果から決まり、H と N は消える（元の F のどのビットも残らない）', () => {
    for (const name of SHIFT_NAMES) {
      for (const operand of [0x00, 0x01, 0x40, 0x7F, 0x80, 0xFF]) {
        // C だけは RL / RR が使うので、C 以外をすべて立てた F と、すべて消した F を比べる
        for (const carry of [0, FLAG_C]) {
          expect(SHIFTS[name](operand, 0xFE | carry), `${name} ${hex(operand)}`).toEqual(
            SHIFTS[name](operand, carry),
          );
        }
        expect(SHIFTS[name](operand, 0xFF).flags & (FLAG_H | FLAG_N), `${name} ${hex(operand)}`).toBe(0);
      }
    }
  });

  it('RLC A などは、A を回す 1 バイトの命令と値・C が同じで、S・Z・P/V の決め方だけが違う', () => {
    const pairs = [
      [rlc8, rlca],
      [rrc8, rrca],
      [rl8, rla],
      [rr8, rra],
    ] as const;
    for (const [shift, rotateAccumulator] of pairs) {
      for (let a = 0; a <= 0xFF; a++) {
        for (const carry of [0, FLAG_C]) {
          const wide = shift(a, carry);
          const narrow = rotateAccumulator(a, carry);
          expect(wide.value).toBe(narrow.value);
          expect(wide.flags & (FLAG_C | FLAG_5 | FLAG_3)).toBe(narrow.flags);
        }
      }
    }
    // 結果が 0 のとき: CB の命令は Z と P/V を立て、1 バイトの命令は立てない
    expect(rlc8(0x00).flags).toBe(F('Z', 'PV'));
    expect(rlca(0x00, F()).flags).toBe(F());
  });

  it('元の C を使うのは RL と RR だけ', () => {
    for (let operand = 0; operand <= 0xFF; operand++) {
      for (const name of ['rlc8', 'rrc8', 'sla8', 'sra8', 'sll8', 'srl8'] as const) {
        expect(SHIFTS[name](operand, F('C')), name).toEqual(SHIFTS[name](operand, F()));
      }
      expect(rl8(operand, F('C')).value).toBe(rl8(operand, F()).value | 0x01);
      expect(rr8(operand, F('C')).value).toBe(rr8(operand, F()).value | 0x80);
    }
  });

  it('シフトは 2 倍・1/2 の計算になる（SLA: 2 倍、SLL: 2 倍 + 1、SRL: 符号なしの 1/2、SRA: 符号付きの 1/2）', () => {
    for (let operand = 0; operand <= 0xFF; operand++) {
      expect(sla8(operand).value).toBe((operand * 2) % 256);
      expect(sll8(operand).value).toBe((operand * 2 + 1) % 256);
      expect(srl8(operand).value).toBe(Math.floor(operand / 2));
      // 符号付きの 1/2 は、負の数でも小さい側へ丸める（-1 → -1、-3 → -2）
      expect(toSigned8(sra8(operand).value)).toBe(Math.floor(toSigned8(operand) / 2));
      // あふれた分（2 倍で 256 以上、1/2 の余り）が C に入る
      expect(sla8(operand).flags & FLAG_C).toBe(operand >= 0x80 ? FLAG_C : 0);
      expect(sll8(operand).flags & FLAG_C).toBe(operand >= 0x80 ? FLAG_C : 0);
      expect(srl8(operand).flags & FLAG_C).toBe(operand % 2);
      expect(sra8(operand).flags & FLAG_C).toBe(operand % 2);
    }
  });

  it('RLC と RRC は互いの逆で、8 回で元に戻る。RL と RR は C を含めた 9 ビットを回し、9 回で元に戻る', () => {
    for (let operand = 0; operand <= 0xFF; operand++) {
      expect(rrc8(rlc8(operand).value).value).toBe(operand);
      let left = operand;
      let right = operand;
      for (let count = 0; count < 8; count++) {
        left = rlc8(left).value;
        right = rrc8(right).value;
      }
      expect(left).toBe(operand);
      expect(right).toBe(operand);

      for (const carry of [0, FLAG_C]) {
        let leftWide: AluResult = { value: operand, flags: carry };
        let rightWide: AluResult = { value: operand, flags: carry };
        for (let count = 0; count < 9; count++) {
          leftWide = rl8(leftWide.value, leftWide.flags);
          rightWide = rr8(rightWide.value, rightWide.flags);
        }
        expect([leftWide.value, leftWide.flags & FLAG_C]).toEqual([operand, carry]);
        expect([rightWide.value, rightWide.flags & FLAG_C]).toEqual([operand, carry]);
        const forward = rl8(operand, carry);
        const back = rr8(forward.value, forward.flags);
        expect([back.value, back.flags & FLAG_C]).toEqual([operand, carry]);
      }
    }
  });

  it('オペランドは下位 8bit だけを使う', () => {
    for (const name of SHIFT_NAMES) {
      for (const carry of [0, FLAG_C]) {
        expect(SHIFTS[name](0x1A5, carry), name).toEqual(SHIFTS[name](0xA5, carry));
        expect(SHIFTS[name](-1, carry), name).toEqual(SHIFTS[name](0xFF, carry));
        // bit7 が 0 の値: 上位のごみを、押し出されたビット（C）と取り違えない
        expect(SHIFTS[name](0x100, carry), name).toEqual(SHIFTS[name](0x00, carry));
        expect(SHIFTS[name](0x17F, carry), name).toEqual(SHIFTS[name](0x7F, carry));
      }
    }
  });

  it('全入力（8 命令 × 値 256 通り × F 256 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (const name of SHIFT_NAMES) {
      for (let operand = 0; operand <= 0xFF; operand++) {
        for (let flags = 0; flags <= 0xFF; flags++) {
          const { bits, out } = referenceShift(name, operand, (flags & FLAG_C) !== 0);
          const value = fromBits(bits);
          const expected = packFlags(
            {
              S: bits[7] === true,
              Z: bits.every((isSet) => !isSet),
              H: false,
              PV: countOnes(value) % 2 === 0,
              N: false,
              C: out,
            },
            value,
          );
          const actual = SHIFTS[name](operand, flags);
          if ((actual.value !== value || actual.flags !== expected) && mismatches.length < 5) {
            mismatches.push(`${name} value=${hex(operand)} F=${hex(flags)}`);
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// BIT / RES / SET
// ---------------------------------------------------------------------------

describe('bit8（BIT b,r / BIT b,(HL)）', () => {
  it.each<[number, number, FlagName[], FlagName[]]>([
    // 調べたビットが 1: Z = 0
    [0, 0x01, [], ['H']],
    [6, 0x40, [], ['H']],
    // 調べたビットが 0: Z = 1。P/V も Z と同じ値になる
    [0, 0xD6, [], ['Z', 'PV', 'H']],
    [6, 0x00, [], ['Z', 'PV', 'H']],
    // bit7 を調べて立っていたときだけ、S が立つ
    [7, 0x80, [], ['S', 'H']],
    [7, 0x00, [], ['Z', 'PV', 'H']],
    [7, 0x40, [], ['Z', 'PV', 'H']],
    [6, 0xC0, [], ['H']],
    // C は元のまま。N は消える
    [0, 0x01, ['C', 'N'], ['H', 'C']],
    [0, 0x00, ['C'], ['Z', 'PV', 'H', 'C']],
    [0, 0x00, ['S', 'N'], ['Z', 'PV', 'H']],
  ])('BIT %i: 値 = 0x%s、F = %j → F = %j', (bit, operand, flags, expected) => {
    expect(bit8(bit, operand, F(...flags))).toBe(F(...expected));
  });

  it('未定義ビット 5 / 3 は、調べたビットではなく、調べた値から写す', () => {
    expect(bit8(0, 0x28, F())).toBe(F('Z', 'PV', 'H', '5', '3'));
    expect(bit8(0, 0x29, F())).toBe(F('H', '5', '3'));
    expect(bit8(5, 0x20, F())).toBe(F('H', '5'));
    expect(bit8(3, 0x08, F('5', '3'))).toBe(F('H', '3'));
    expect(bit8(1, 0x02, F('5', '3'))).toBe(F('H'));
  });

  it('ビットの番号ごとに、その 1 ビットだけを見る', () => {
    for (let bit = 0; bit <= 7; bit++) {
      expect(bit8(bit, 1 << bit, 0) & FLAG_Z, `bit ${bit}`).toBe(0);
      expect(bit8(bit, 0xFF ^ (1 << bit), 0) & FLAG_Z, `bit ${bit}`).toBe(FLAG_Z);
    }
  });

  it('値は下位 8bit だけを使う', () => {
    expect(bit8(0, 0x100, 0)).toBe(bit8(0, 0x00, 0));
    expect(bit8(7, 0x17F, 0)).toBe(bit8(7, 0x7F, 0));
    expect(bit8(7, -1, 0)).toBe(bit8(7, 0xFF, 0));
  });

  it('ビットの番号は下位 3bit だけを使う（8 は 0、15 は 7 と同じ）', () => {
    for (const operand of [0x00, 0x01, 0x80, 0xFF, 0x1FF]) {
      expect(bit8(8, operand, 0)).toBe(bit8(0, operand, 0));
      expect(bit8(15, operand, 0)).toBe(bit8(7, operand, 0));
    }
  });

  it('全入力（ビット 8 通り × 値 256 通り × F 256 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let bit = 0; bit <= 7; bit++) {
      for (let operand = 0; operand <= 0xFF; operand++) {
        const isSet = toBits(operand)[bit] === true;
        for (let flags = 0; flags <= 0xFF; flags++) {
          const expected = packFlags(
            {
              S: bit === 7 && isSet,
              Z: !isSet,
              H: true,
              PV: !isSet,
              N: false,
              C: (flags & FLAG_C) !== 0,
            },
            operand,
          );
          if (bit8(bit, operand, flags) !== expected && mismatches.length < 5) {
            mismatches.push(`BIT ${bit} value=${hex(operand)} F=${hex(flags)}`);
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('bit8Indexed（BIT b,(IX+d) / BIT b,(IY+d)）', () => {
  it('公開されているフラグ（S・Z・H・P/V・N・C）は、bit8 と同じ', () => {
    const mismatches: string[] = [];
    for (let bit = 0; bit <= 7; bit++) {
      for (let operand = 0; operand <= 0xFF; operand++) {
        for (const flags of [0x00, 0x01, 0xFF]) {
          for (const address of [0x0000, 0x2800, 0xFFFF]) {
            const documented = FLAG_S | FLAG_Z | FLAG_H | FLAG_PV | FLAG_N | FLAG_C;
            if ((bit8Indexed(bit, operand, address, flags) & documented) !== (bit8(bit, operand, flags) & documented)) {
              mismatches.push(`bit=${bit} operand=${hex(operand)} address=${hex(address, 4)} F=${hex(flags)}`);
            }
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('ビット 5 / 3 は、番地の上位バイトから写す（調べた値や、番地の下位バイトからではない）', () => {
    // 番地の上位バイト 0x28 = 0010 1000: bit5 と bit3 の両方が立つ
    expect(bit8Indexed(0, 0x00, 0x2800, 0) & (FLAG_5 | FLAG_3)).toBe(FLAG_5 | FLAG_3);
    expect(bit8Indexed(0, 0x00, 0x2000, 0) & (FLAG_5 | FLAG_3)).toBe(FLAG_5);
    expect(bit8Indexed(0, 0x00, 0x0800, 0) & (FLAG_5 | FLAG_3)).toBe(FLAG_3);
    // 調べた値に立っていても、写さない
    expect(bit8Indexed(0, 0xFF, 0x0000, 0) & (FLAG_5 | FLAG_3)).toBe(0);
    expect(bit8Indexed(5, 0x28, 0xD7FF, 0xFF) & (FLAG_5 | FLAG_3)).toBe(0);
    // 番地の下位バイトも、写さない
    expect(bit8Indexed(0, 0x00, 0x0028, 0) & (FLAG_5 | FLAG_3)).toBe(0);
  });

  it('全入力（ビット 8 通り × 値 256 通り × 番地の上位 256 通り）で、8bit に収まり、ビット 5 / 3 は番地の上位と一致する', () => {
    const mismatches: string[] = [];
    for (let bit = 0; bit <= 7; bit++) {
      for (let operand = 0; operand <= 0xFF; operand++) {
        for (let high = 0; high <= 0xFF; high++) {
          const flags = bit8Indexed(bit, operand, (high << 8) | operand, 0xFF);
          if (flags < 0 || flags > 0xFF || (flags & 0x28) !== (high & 0x28)) {
            mismatches.push(`bit=${bit} operand=${hex(operand)} high=${hex(high)}`);
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('手で計算した値: BIT 7,(IX+d) で bit7 が立っている。番地は 0x1239', () => {
    // S（bit7 を調べて 1）、H、引き継いだ C。番地の上位 0x12 = 0001 0010 は bit5 / bit3 とも 0
    expect(bit8Indexed(7, 0x80, 0x1239, F('C'))).toBe(F('S', 'H', 'C'));
    // 調べたビットが 0: Z と P/V。番地の上位 0x38 = 0011 1000 は bit5 / bit3 とも 1
    expect(bit8Indexed(0, 0xFE, 0x3800, 0)).toBe(F('Z', 'H', 'PV', '5', '3'));
  });

  it('番地は下位 16bit だけを使う', () => {
    expect(bit8Indexed(0, 0x01, 0x1_2800, 0)).toBe(bit8Indexed(0, 0x01, 0x2800, 0));
    expect(bit8Indexed(0, 0x01, 0x28_0000, 0)).toBe(bit8Indexed(0, 0x01, 0x0000, 0));
  });
});

describe('res8 / set8（RES b,m / SET b,m）', () => {
  it.each([
    [0, 0xFF, 0xFE],
    [3, 0xFF, 0xF7],
    [7, 0xFF, 0x7F],
    [7, 0x80, 0x00],
    [4, 0xEF, 0xEF], // もともと 0 なら変わらない
  ])('RES %i: 0x%s → 0x%s', (bit, operand, expected) => {
    expect(res8(bit, operand)).toBe(expected);
  });

  it.each([
    [0, 0x00, 0x01],
    [3, 0x00, 0x08],
    [7, 0x00, 0x80],
    [7, 0x7F, 0xFF],
    [4, 0x10, 0x10], // もともと 1 なら変わらない
  ])('SET %i: 0x%s → 0x%s', (bit, operand, expected) => {
    expect(set8(bit, operand)).toBe(expected);
  });

  it('全入力（ビット 8 通り × 値 256 通り）で、そのビットだけが変わる', () => {
    for (let bit = 0; bit <= 7; bit++) {
      for (let operand = 0; operand <= 0xFF; operand++) {
        const cleared = toBits(operand);
        cleared[bit] = false;
        const raised = toBits(operand);
        raised[bit] = true;
        expect(res8(bit, operand), `RES ${bit},${hex(operand)}`).toBe(fromBits(cleared));
        expect(set8(bit, operand), `SET ${bit},${hex(operand)}`).toBe(fromBits(raised));
      }
    }
  });

  it('RES の後は BIT が Z = 1、SET の後は Z = 0 になる', () => {
    for (let bit = 0; bit <= 7; bit++) {
      for (const operand of [0x00, 0x55, 0xAA, 0xFF]) {
        expect(bit8(bit, res8(bit, operand), 0) & FLAG_Z).toBe(FLAG_Z);
        expect(bit8(bit, set8(bit, operand), 0) & FLAG_Z).toBe(0);
      }
    }
  });

  it('値は下位 8bit だけを使い、結果も 8bit に収まる', () => {
    expect(res8(0, 0x1FF)).toBe(0xFE);
    expect(set8(0, 0x100)).toBe(0x01);
    expect(res8(7, -1)).toBe(0x7F);
    expect(set8(7, -256)).toBe(0x80);
  });

  it('ビットの番号は下位 3bit だけを使う（8 は 0、15 は 7 と同じ）', () => {
    expect(res8(8, 0xFF)).toBe(0xFE);
    expect(res8(15, 0xFF)).toBe(0x7F);
    expect(set8(8, 0x00)).toBe(0x01);
    expect(set8(15, 0x00)).toBe(0x80);
  });
});

// ---------------------------------------------------------------------------
// ADC HL,ss / SBC HL,ss
//
// 参照実装は、ADD HL,ss と同じく、1 ビットずつの桁上げ（借り）を追う。
// ---------------------------------------------------------------------------

function toSigned16(value: number): number {
  return value >= 0x8000 ? value - 0x10000 : value;
}

/** 境界値の総当たりと、固定の種から作った疑似乱数の組。 */
function pairs16(): [number, number][] {
  const boundaries = [
    0x0000, 0x0001, 0x00FF, 0x0100, 0x07FF, 0x0800, 0x0FFF, 0x1000, 0x1FFF, 0x2000, 0x2800,
    0x7FFE, 0x7FFF, 0x8000, 0x8001, 0xEFFF, 0xF000, 0xF800, 0xFFFE, 0xFFFF,
  ];
  const pairs: [number, number][] = [];
  for (const a of boundaries) {
    for (const b of boundaries) {
      pairs.push([a, b]);
    }
  }
  let seed = 0x0BAD_5EED;
  const next16 = (): number => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
    return (seed >>> 8) & 0xFFFF;
  };
  for (let i = 0; i < 20_000; i++) {
    pairs.push([next16(), next16()]);
  }
  return pairs;
}

describe('adc16（ADC HL,ss）', () => {
  it.each([
    { a: 0x0000, b: 0x0000, carry: false, value: 0x0000, flags: F('Z') },
    { a: 0x0000, b: 0x0000, carry: true, value: 0x0001, flags: F() },
    { a: 0x1234, b: 0x0101, carry: true, value: 0x1336, flags: F() },
    // bit11 からの桁上げ（H）。C だけで桁が上がる場合も含む
    { a: 0x0FFF, b: 0x0001, carry: false, value: 0x1000, flags: F('H') },
    { a: 0x0FFF, b: 0x0000, carry: true, value: 0x1000, flags: F('H') },
    // 下位バイトの桁上げは H にならない
    { a: 0x00FF, b: 0x0001, carry: false, value: 0x0100, flags: F() },
    // 符号付きのあふれ（P/V）と、結果の bit15（S）
    { a: 0x7FFF, b: 0x0001, carry: false, value: 0x8000, flags: F('S', 'H', 'PV') },
    { a: 0x7FFF, b: 0x0000, carry: true, value: 0x8000, flags: F('S', 'H', 'PV') },
    { a: 0x8000, b: 0x8000, carry: false, value: 0x0000, flags: F('Z', 'PV', 'C') },
    // bit15 からの桁上げ（C）。16bit の結果が 0 なら Z（下位バイトだけが 0 では立たない）
    { a: 0xFFFF, b: 0x0001, carry: false, value: 0x0000, flags: F('Z', 'H', 'C') },
    { a: 0xFFFF, b: 0x0000, carry: true, value: 0x0000, flags: F('Z', 'H', 'C') },
    // 0x100 + 0xF00 は bit11 からも桁が上がる
    { a: 0x0100, b: 0xFF00, carry: false, value: 0x0000, flags: F('Z', 'H', 'C') },
    { a: 0x0001, b: 0xFFFF, carry: false, value: 0x0000, flags: F('Z', 'H', 'C') },
    { a: 0x8000, b: 0x8000, carry: true, value: 0x0001, flags: F('PV', 'C') },
    // ビット 5 / 3 は結果の上位バイト（0x28）から写る。下位バイトからは写らない
    { a: 0x2000, b: 0x0800, carry: false, value: 0x2800, flags: F('5', '3') },
    { a: 0x0020, b: 0x0008, carry: false, value: 0x0028, flags: F() },
  ])('$a + $b + C（$carry）', ({ a, b, carry, value, flags }) => {
    expect(adc16(a, b, carry)).toEqual({ value, flags });
  });

  it('境界値の総当たりと疑似乱数の入力で、参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (const carry of [false, true]) {
      for (const [a, b] of pairs16()) {
        const { value, carries } = rippleAdd(a, b, carry ? 1 : 0, 16);
        const signedSum = toSigned16(a) + toSigned16(b) + (carry ? 1 : 0);
        const want = {
          value,
          flags:
            ((value & 0x8000) !== 0 ? FLAG_S : 0) |
            (value === 0 ? FLAG_Z : 0) |
            ((value & 0x2000) !== 0 ? FLAG_5 : 0) |
            ((value & 0x0800) !== 0 ? FLAG_3 : 0) |
            ((carries & 0x0800) !== 0 ? FLAG_H : 0) |
            (signedSum < -32768 || signedSum > 32767 ? FLAG_PV : 0) |
            ((carries & 0x8000) !== 0 ? FLAG_C : 0),
        };
        const got = adc16(a, b, carry);
        if ((got.value !== want.value || got.flags !== want.flags) && mismatches.length < 5) {
          mismatches.push(`a=${hex(a, 4)} b=${hex(b, 4)} C=${carry}: got ${hex(got.value, 4)}/F=${hex(got.flags)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('オペランドは下位 16bit だけを使う', () => {
    expect(adc16(0x1_FFFF, 0x1_0001, true)).toEqual(adc16(0xFFFF, 0x0001, true));
    expect(adc16(-1, 0x0001, false)).toEqual(adc16(0xFFFF, 0x0001, false));
    expect(adc16(0x1_0000, 0x1_0000, false)).toEqual(adc16(0x0000, 0x0000, false));
  });
});

describe('sbc16（SBC HL,ss）', () => {
  it.each([
    { a: 0x0000, b: 0x0000, carry: false, value: 0x0000, flags: F('Z', 'N') },
    { a: 0x1234, b: 0x0101, carry: false, value: 0x1133, flags: F('N') },
    { a: 0x1234, b: 0x0101, carry: true, value: 0x1132, flags: F('N') },
    // 同じ値を引くと 0。C つきなら 0xFFFF（借り）
    { a: 0x4000, b: 0x4000, carry: false, value: 0x0000, flags: F('Z', 'N') },
    { a: 0x4000, b: 0x4000, carry: true, value: 0xFFFF, flags: F('S', '5', 'H', '3', 'N', 'C') },
    // bit12 からの借り（H）
    { a: 0x1000, b: 0x0001, carry: false, value: 0x0FFF, flags: F('H', '3', 'N') },
    { a: 0x1000, b: 0x0000, carry: true, value: 0x0FFF, flags: F('H', '3', 'N') },
    // 下位バイトの借りは H にならない
    { a: 0x0100, b: 0x0001, carry: false, value: 0x00FF, flags: F('N') },
    // 符号付きのあふれ（P/V）
    { a: 0x8000, b: 0x0001, carry: false, value: 0x7FFF, flags: F('5', 'H', '3', 'PV', 'N') },
    { a: 0x7FFF, b: 0xFFFF, carry: false, value: 0x8000, flags: F('S', 'PV', 'N', 'C') },
    // 借り（C）
    { a: 0x0000, b: 0x0001, carry: false, value: 0xFFFF, flags: F('S', '5', 'H', '3', 'N', 'C') },
    { a: 0x0000, b: 0x0000, carry: true, value: 0xFFFF, flags: F('S', '5', 'H', '3', 'N', 'C') },
  ])('$a - $b - C（$carry）', ({ a, b, carry, value, flags }) => {
    expect(sbc16(a, b, carry)).toEqual({ value, flags });
  });

  it('境界値の総当たりと疑似乱数の入力で、参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (const carry of [false, true]) {
      for (const [a, b] of pairs16()) {
        const { value, carries } = rippleSub(a, b, carry ? 1 : 0, 16);
        const signedDifference = toSigned16(a) - toSigned16(b) - (carry ? 1 : 0);
        const want = {
          value,
          flags:
            ((value & 0x8000) !== 0 ? FLAG_S : 0) |
            (value === 0 ? FLAG_Z : 0) |
            ((value & 0x2000) !== 0 ? FLAG_5 : 0) |
            ((value & 0x0800) !== 0 ? FLAG_3 : 0) |
            ((carries & 0x0800) !== 0 ? FLAG_H : 0) |
            (signedDifference < -32768 || signedDifference > 32767 ? FLAG_PV : 0) |
            FLAG_N |
            ((carries & 0x8000) !== 0 ? FLAG_C : 0),
        };
        const got = sbc16(a, b, carry);
        if ((got.value !== want.value || got.flags !== want.flags) && mismatches.length < 5) {
          mismatches.push(`a=${hex(a, 4)} b=${hex(b, 4)} C=${carry}: got ${hex(got.value, 4)}/F=${hex(got.flags)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('ADC の逆: a + b + C の結果から b と C を引くと、a に戻る', () => {
    for (const carry of [false, true]) {
      for (const [a, b] of pairs16().slice(0, 2000)) {
        expect(sbc16(adc16(a, b, carry).value, b, carry).value).toBe(a);
      }
    }
  });

  it('オペランドは下位 16bit だけを使う', () => {
    expect(sbc16(0x1_0000, 0x1_0001, true)).toEqual(sbc16(0x0000, 0x0001, true));
    expect(sbc16(-1, 0x0001, false)).toEqual(sbc16(0xFFFF, 0x0001, false));
    // 引く数の上位のごみで、借り（C）が立ってはいけない
    expect(sbc16(0x0005, 0x1_0000, false)).toEqual(sbc16(0x0005, 0x0000, false));
    expect(sbc16(0x0005, 0x1_0000, false).flags & FLAG_C).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// NEG
// ---------------------------------------------------------------------------

describe('neg8（NEG）', () => {
  it.each<[number, number, FlagName[]]>([
    [0x00, 0x00, ['Z', 'N']],
    [0x01, 0xFF, ['S', '5', 'H', '3', 'N', 'C']],
    [0xFF, 0x01, ['H', 'N', 'C']],
    [0x10, 0xF0, ['S', '5', 'N', 'C']],
    // 0x80（-128）は、反転しても 0x80 のまま（あふれ）
    [0x80, 0x80, ['S', 'PV', 'N', 'C']],
    [0x7F, 0x81, ['S', 'H', 'N', 'C']],
  ])('A = 0x%s → A = 0x%s、F = %j', (a, value, flags) => {
    expect(neg8(a)).toEqual({ value, flags: F(...flags) });
  });

  it('全入力（A 256 通り）: 値は符号を反転したもの。P/V は 0x80 のときだけ、C は 0 以外のとき', () => {
    for (let a = 0; a <= 0xFF; a++) {
      const { value, flags } = neg8(a);
      expect(toSigned8(value), hex(a)).toBe(a === 0x80 ? -128 : 0 - toSigned8(a));
      expect(flags, hex(a)).toBe(
        ((value & 0x80) !== 0 ? FLAG_S : 0) |
          (value === 0 ? FLAG_Z : 0) |
          (value & (FLAG_5 | FLAG_3)) |
          ((a & 0x0F) !== 0 ? FLAG_H : 0) |
          (a === 0x80 ? FLAG_PV : 0) |
          FLAG_N |
          (a !== 0 ? FLAG_C : 0),
      );
      // 2 回で元に戻る
      expect(neg8(value).value, hex(a)).toBe(a);
    }
  });

  it('A は下位 8bit だけを使う', () => {
    expect(neg8(0x101)).toEqual(neg8(0x01));
    expect(neg8(-1)).toEqual(neg8(0xFF));
  });
});

// ---------------------------------------------------------------------------
// IN r,(C) のフラグ
// ---------------------------------------------------------------------------

describe('in8Flags（IN r,(C)）', () => {
  it.each<[number, FlagName[], FlagName[]]>([
    [0x00, [], ['Z', 'PV']],
    [0x01, [], []],
    [0x03, [], ['PV']],
    [0x80, [], ['S']],
    [0xFF, [], ['S', '5', '3', 'PV']],
    // C は元のまま。H と N は消える
    [0x01, ['C', 'H', 'N'], ['C']],
    [0x00, ['S', 'H', 'N'], ['Z', 'PV']],
  ])('値 = 0x%s、F = %j → F = %j', (value, flags, expected) => {
    expect(in8Flags(value, F(...flags))).toBe(F(...expected));
  });

  it('全入力（値 256 通り × F 256 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let value = 0; value <= 0xFF; value++) {
      for (let flags = 0; flags <= 0xFF; flags++) {
        const expected = packFlags(
          {
            S: value >= 0x80,
            Z: value === 0,
            H: false,
            PV: countOnes(value) % 2 === 0,
            N: false,
            C: (flags & FLAG_C) !== 0,
          },
          value,
        );
        if (in8Flags(value, flags) !== expected && mismatches.length < 5) {
          mismatches.push(`value=${hex(value)} F=${hex(flags)}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('値は下位 8bit だけを使う', () => {
    expect(in8Flags(0x100, 0)).toBe(in8Flags(0x00, 0));
    expect(in8Flags(0x180, 0)).toBe(in8Flags(0x80, 0));
  });
});

// ---------------------------------------------------------------------------
// RLD / RRD
//
// 参照実装は、3 つの桁（A の下の桁、(HL) の上の桁、(HL) の下の桁）を取り出して並べ直す。
// ---------------------------------------------------------------------------

describe('rld / rrd（4 ビット単位のローテート）', () => {
  it('RLD: (HL) の下の桁 → (HL) の上の桁 → A の下の桁 → (HL) の下の桁（マニュアルの例）', () => {
    // A = 0x7A、(HL) = 0x31 → A = 0x73、(HL) = 0x1A
    expect(rld(0x7A, 0x31, F())).toEqual({ a: 0x73, memory: 0x1A, flags: F('5') });
  });

  it('RRD: A の下の桁 → (HL) の上の桁 → (HL) の下の桁 → A の下の桁（マニュアルの例）', () => {
    // A = 0x84、(HL) = 0x20 → A = 0x80、(HL) = 0x42
    expect(rrd(0x84, 0x20, F())).toEqual({ a: 0x80, memory: 0x42, flags: F('S') });
  });

  it('S・Z・P/V は新しい A から決まり、H と N は消え、C は元のまま', () => {
    expect(rld(0x0F, 0x0F, F('H', 'N')).flags).toBe(F('Z', 'PV')); //       A = 0x00
    expect(rld(0x0F, 0x0F, F('C', 'H', 'N')).flags).toBe(F('Z', 'PV', 'C'));
    expect(rrd(0x80, 0x03, F('C')).flags).toBe(F('S', 'C')); //             A = 0x83（1 が 3 個で、パリティは奇数）
    expect(rrd(0x80, 0x01, F()).flags).toBe(F('S', 'PV')); //               A = 0x81（1 が 2 個で、偶数）
    expect(rrd(0x00, 0x30, F('Z', 'S')).flags).toBe(F('Z', 'PV')); //       A = 0x00
  });

  it('全入力（A 256 通り × (HL) 256 通り × C の有無）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let a = 0; a <= 0xFF; a++) {
      for (let memory = 0; memory <= 0xFF; memory++) {
        const aHigh = Math.floor(a / 16);
        const aLow = a % 16;
        const memoryHigh = Math.floor(memory / 16);
        const memoryLow = memory % 16;
        for (const before of [0x00, 0xFF]) {
          const flagsOf = (newA: number): number =>
            packFlags(
              {
                S: newA >= 0x80,
                Z: newA === 0,
                H: false,
                PV: countOnes(newA) % 2 === 0,
                N: false,
                C: (before & FLAG_C) !== 0,
              },
              newA,
            );
          const leftA = aHigh * 16 + memoryHigh;
          const left = { a: leftA, memory: memoryLow * 16 + aLow, flags: flagsOf(leftA) };
          const rightA = aHigh * 16 + memoryLow;
          const right = { a: rightA, memory: aLow * 16 + memoryHigh, flags: flagsOf(rightA) };

          const gotLeft = rld(a, memory, before);
          const gotRight = rrd(a, memory, before);
          if (JSON.stringify(gotLeft) !== JSON.stringify(left) && mismatches.length < 5) {
            mismatches.push(`RLD A=${hex(a)} (HL)=${hex(memory)} F=${hex(before)}`);
          }
          if (JSON.stringify(gotRight) !== JSON.stringify(right) && mismatches.length < 5) {
            mismatches.push(`RRD A=${hex(a)} (HL)=${hex(memory)} F=${hex(before)}`);
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('RRD は RLD の逆。どちらも 3 回で元に戻る', () => {
    for (const a of [0x00, 0x12, 0x7A, 0xF0, 0xFF]) {
      for (const memory of [0x00, 0x34, 0x31, 0x0F, 0xFF]) {
        const forward = rld(a, memory, 0);
        const back = rrd(forward.a, forward.memory, 0);
        expect([back.a, back.memory]).toEqual([a, memory]);

        let left = { a, memory };
        let right = { a, memory };
        for (let count = 0; count < 3; count++) {
          left = rld(left.a, left.memory, 0);
          right = rrd(right.a, right.memory, 0);
        }
        expect([left.a, left.memory]).toEqual([a, memory]);
        expect([right.a, right.memory]).toEqual([a, memory]);
      }
    }
  });

  it('BCD の数を 1 桁ずらす: A = 0 で RLD すると、(HL) の 2 桁が 10 倍になり、あふれた桁が A に入る', () => {
    expect(rld(0x00, 0x12, 0)).toMatchObject({ a: 0x01, memory: 0x20 });
    expect(rrd(0x00, 0x12, 0)).toMatchObject({ a: 0x02, memory: 0x01 });
  });

  it('A と (HL) は下位 8bit だけを使う', () => {
    expect(rld(0x17A, 0x131, 0)).toEqual(rld(0x7A, 0x31, 0));
    expect(rrd(0x184, 0x120, 0)).toEqual(rrd(0x84, 0x20, 0));
    expect(rld(-1, -1, 0)).toEqual(rld(0xFF, 0xFF, 0));
    expect(rrd(-1, -1, 0)).toEqual(rrd(0xFF, 0xFF, 0));
  });
});

// ---------------------------------------------------------------------------
// ブロック命令のフラグ
// ---------------------------------------------------------------------------

describe('blockTransferFlags（LDI / LDD / LDIR / LDDR）', () => {
  it('H と N を消し、P/V は BC が残っていれば 1。S・Z・C は元のまま', () => {
    expect(blockTransferFlags(0x00, 0x00, 1, F('H', 'N'))).toBe(F('PV'));
    expect(blockTransferFlags(0x00, 0x00, 0, F('H', 'N', 'PV'))).toBe(F());
    expect(blockTransferFlags(0x00, 0x00, 0xFFFF, F('S', 'Z', 'C'))).toBe(F('S', 'Z', 'PV', 'C'));
    expect(blockTransferFlags(0x00, 0x00, 0, F('S', 'Z', 'C', 'H', 'N', 'PV'))).toBe(F('S', 'Z', 'C'));
    // 下位バイトだけが 0（BC = 0x0100）でも、残っている
    expect(blockTransferFlags(0x00, 0x00, 0x0100, F())).toBe(F('PV'));
  });

  it('未定義ビット 5 / 3 は、A + 転送した値 の bit1 / bit3 から作る', () => {
    expect(blockTransferFlags(0x00, 0x02, 0, F())).toBe(F('5')); //   0x02: bit1
    expect(blockTransferFlags(0x00, 0x08, 0, F())).toBe(F('3')); //   0x08: bit3
    expect(blockTransferFlags(0x01, 0x09, 0, F())).toBe(F('5', '3')); // 0x0A
    expect(blockTransferFlags(0xFF, 0x0B, 0, F())).toBe(F('5', '3')); // 0x10A → 0x0A（8bit に切る）
    expect(blockTransferFlags(0x00, 0x20, 0, F('5', '3'))).toBe(F()); // 0x20 の bit5 は使わない
  });

  it('全入力（A 256 × 値 256 × BC の有無 × F 4 通り）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let a = 0; a <= 0xFF; a++) {
      for (let value = 0; value <= 0xFF; value++) {
        const sum = (a + value) % 256;
        for (const remaining of [0, 1]) {
          for (const before of [0x00, 0xFF, F('S', 'C'), F('Z', 'H', 'N')]) {
            const set = unpackFlags(before);
            const expected =
              packFlags({ ...set, H: false, N: false, PV: remaining !== 0 }, 0) |
              (Math.floor(sum / 2) % 2 === 1 ? FLAG_5 : 0) |
              (Math.floor(sum / 8) % 2 === 1 ? FLAG_3 : 0);
            if (blockTransferFlags(a, value, remaining, before) !== expected && mismatches.length < 5) {
              mismatches.push(`A=${hex(a)} value=${hex(value)} BC=${remaining} F=${hex(before)}`);
            }
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('BC は 16bit で見る（下位バイトだけが 0 でも、残っている。上位のごみは見ない）', () => {
    expect(blockTransferFlags(0, 0, 0x0100, 0) & FLAG_PV).toBe(FLAG_PV);
    expect(blockTransferFlags(0, 0, 0x1_0000, 0) & FLAG_PV).toBe(0);
  });
});

describe('blockCompareFlags（CPI / CPD / CPIR / CPDR）', () => {
  it('S・Z・H は A - 値 の比較と同じ。N は 1、P/V は BC が残っていれば 1、C は元のまま', () => {
    // 一致: Z
    expect(blockCompareFlags(0x42, 0x42, 1, F())).toBe(F('Z', 'PV', 'N'));
    expect(blockCompareFlags(0x42, 0x42, 0, F('C'))).toBe(F('Z', 'N', 'C'));
    // A < 値: S と、借り（H）。CP と違って C は変えない
    expect(blockCompareFlags(0x00, 0x01, 0, F()) & (FLAG_S | FLAG_Z | FLAG_H | FLAG_N | FLAG_C)).toBe(
      F('S', 'H', 'N'),
    );
    expect(blockCompareFlags(0x00, 0x01, 0, F('C')) & FLAG_C).toBe(FLAG_C);
    // A > 値
    expect(blockCompareFlags(0x10, 0x01, 1, F()) & (FLAG_S | FLAG_Z | FLAG_H | FLAG_PV)).toBe(F('H', 'PV'));
  });

  it('全入力（A 256 × 値 256 × BC の有無 × C の有無）が参照実装と一致する', () => {
    const mismatches: string[] = [];
    for (let a = 0; a <= 0xFF; a++) {
      for (let value = 0; value <= 0xFF; value++) {
        const { value: difference, carries } = rippleSub(a, value, 0, 8);
        const half = (carries & 0x08) !== 0;
        // 未定義ビット 5 / 3 は、A - 値 - H の bit1 / bit3 から作る
        const adjusted = (difference - (half ? 1 : 0) + 256) % 256;
        for (const remaining of [0, 1]) {
          for (const before of [0x00, 0xFF]) {
            const expected =
              packFlags(
                {
                  S: difference >= 0x80,
                  Z: difference === 0,
                  H: half,
                  PV: remaining !== 0,
                  N: true,
                  C: (before & FLAG_C) !== 0,
                },
                0,
              ) |
              (Math.floor(adjusted / 2) % 2 === 1 ? FLAG_5 : 0) |
              (Math.floor(adjusted / 8) % 2 === 1 ? FLAG_3 : 0);
            if (blockCompareFlags(a, value, remaining, before) !== expected && mismatches.length < 5) {
              mismatches.push(`A=${hex(a)} value=${hex(value)} BC=${remaining} F=${hex(before)}`);
            }
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('S・Z・H は、CP（cp8）と同じ値', () => {
    for (let a = 0; a <= 0xFF; a += 7) {
      for (let value = 0; value <= 0xFF; value += 5) {
        const mask = FLAG_S | FLAG_Z | FLAG_H;
        expect(blockCompareFlags(a, value, 0, 0) & mask).toBe(cp8(a, value) & mask);
      }
    }
  });

  it('BC は 16bit で見る（下位バイトだけが 0 でも、残っている）', () => {
    expect(blockCompareFlags(0, 0, 0x0100, 0) & FLAG_PV).toBe(FLAG_PV);
    expect(blockCompareFlags(0, 0, 0x10000, 0) & FLAG_PV).toBe(0);
  });
});

describe('blockIoFlags（INI / IND / OUTI / OUTD と、くり返す形）', () => {
  it('Z は B が 0 になったら 1、N は 1。ほかのビットは元のまま', () => {
    expect(blockIoFlags(0, F())).toBe(F('Z', 'N'));
    expect(blockIoFlags(1, F())).toBe(F('N'));
    expect(blockIoFlags(0xFF, F('Z'))).toBe(F('N'));
    expect(blockIoFlags(1, 0xFF)).toBe(0xFF & ~FLAG_Z);
    expect(blockIoFlags(0, 0xFF)).toBe(0xFF);
    expect(blockIoFlags(0, F('S', 'H', 'PV', 'C', '5', '3'))).toBe(F('S', 'Z', 'H', 'PV', 'N', 'C', '5', '3'));
  });

  it('全入力（B 256 通り × F 256 通り）', () => {
    const mismatches: string[] = [];
    for (let remaining = 0; remaining <= 0xFF; remaining++) {
      for (let flags = 0; flags <= 0xFF; flags++) {
        const set = unpackFlags(flags);
        const expected = packFlags({ ...set, Z: remaining === 0, N: true }, flags);
        if (blockIoFlags(remaining, flags) !== expected) {
          mismatches.push(`B=${remaining} F=${flags}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('B は下位 8bit だけを使う', () => {
    expect(blockIoFlags(0x100, 0)).toBe(blockIoFlags(0x00, 0));
  });

  it('F も下位 8bit だけを使い、結果は 8bit に収まる', () => {
    expect(blockIoFlags(1, 0x1FF)).toBe(0xFF & ~FLAG_Z);
    expect(blockIoFlags(0, 0x100)).toBe(F('Z', 'N'));
  });
});

describe('loadIRFlags（LD A,I / LD A,R）', () => {
  it('手で計算した値', () => {
    // 0x00: Z。IFF2 = 0 なので P/V = 0。C は元のまま
    expect(loadIRFlags(0x00, false, 0xFF)).toBe(0x41);
    // 0x80: S。IFF2 = 1 なので P/V = 1
    expect(loadIRFlags(0x80, true, 0x00)).toBe(0x84);
    // 0x28: ビット 5 / 3 は値から
    expect(loadIRFlags(0x28, true, 0x01)).toBe(0x2D);
    // H と N は、元が 1 でも 0 になる
    expect(loadIRFlags(0x01, false, 0x12)).toBe(0x00);
  });

  it('全入力（値 256 通り × IFF2 × F 256 通り）で、フラグを 1 つずつ決めた参照実装と一致する', () => {
    for (let value = 0; value <= 0xFF; value++) {
      for (const iff2 of [false, true]) {
        for (let flags = 0; flags <= 0xFF; flags++) {
          const expected =
            (value >= 0x80 ? 0x80 : 0) + // S
            (value === 0 ? 0x40 : 0) + // Z
            ((value & 0x20) !== 0 ? 0x20 : 0) + // ビット 5
            ((value & 0x08) !== 0 ? 0x08 : 0) + // ビット 3
            (iff2 ? 0x04 : 0) + // P/V
            (flags % 2 === 1 ? 0x01 : 0); // C（H と N は 0）
          const actual = loadIRFlags(value, iff2, flags);
          if (actual !== expected) {
            expect({ value, iff2, flags, actual }).toEqual({ value, iff2, flags, actual: expected });
          }
        }
      }
    }
  });

  it('P/V はパリティではなく IFF2（IN r,(C) との違い）', () => {
    // 0x03 は 1 が 2 個（偶数パリティ）だが、IFF2 = 0 なら P/V = 0
    expect(loadIRFlags(0x03, false, 0x00) & 0x04).toBe(0x00);
    // 0x01 は 1 が 1 個（奇数パリティ）だが、IFF2 = 1 なら P/V = 1
    expect(loadIRFlags(0x01, true, 0x00) & 0x04).toBe(0x04);
  });

  it('値は下位 8bit だけを使い、結果も 8bit に収まる', () => {
    expect(loadIRFlags(0x180, false, 0x00)).toBe(loadIRFlags(0x80, false, 0x00));
    expect(loadIRFlags(0x100, true, 0x1FF)).toBe(0x45);
  });
});
