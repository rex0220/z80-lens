import { describe, expect, it } from 'vitest';
import {
  formatBinary,
  formatByteList,
  formatCount,
  formatHex,
  formatRate,
  formatSigned,
  formatUnsigned,
  hex16,
  hex8,
} from '../../../src/ui/model/format';

describe('formatHex / hex8 / hex16', () => {
  it.each([
    [0x00, '00'],
    [0x0A, '0A'],
    [0x7F, '7F'],
    [0xFF, 'FF'],
  ])('hex8(%i) は %s', (value, expected) => {
    expect(hex8(value)).toBe(expected);
  });

  it.each([
    [0x0000, '0000'],
    [0x0012, '0012'],
    [0xABCD, 'ABCD'],
    [0xFFFF, 'FFFF'],
  ])('hex16(%i) は %s', (value, expected) => {
    expect(hex16(value)).toBe(expected);
  });

  it('桁に収まらない上位は捨てる', () => {
    expect(hex8(0x1FF)).toBe('FF');
    expect(hex8(0x100)).toBe('00');
    expect(hex16(0x12345)).toBe('2345');
  });

  it('負の値は 2 の補数として表す', () => {
    expect(hex8(-1)).toBe('FF');
    expect(hex8(-128)).toBe('80');
    expect(hex16(-1)).toBe('FFFF');
  });

  it('1 桁と 8 桁', () => {
    expect(formatHex(0xAB, 1)).toBe('B');
    expect(formatHex(0xFFFFFFFF, 8)).toBe('FFFFFFFF');
    expect(formatHex(0x80000000, 8)).toBe('80000000');
    expect(formatHex(-1, 8)).toBe('FFFFFFFF');
  });

  it.each([0, 9, 1.5, -1, Number.NaN])('桁数 %s は拒否する', (digits) => {
    expect(() => formatHex(0, digits)).toThrow(RangeError);
  });
});

describe('formatBinary', () => {
  it.each([
    [0x00, 8, '0000 0000'],
    [0xA5, 8, '1010 0101'],
    [0xFF, 8, '1111 1111'],
    [0x01, 8, '0000 0001'],
    [0x80, 8, '1000 0000'],
    [0x1234, 16, '0001 0010 0011 0100'],
    [0xFFFF, 16, '1111 1111 1111 1111'],
  ])('formatBinary(%i, %i) は %s', (value, bits, expected) => {
    expect(formatBinary(value, bits)).toBe(expected);
  });

  it('4 の倍数でない幅は、上位の組が短くなる', () => {
    expect(formatBinary(0b101, 3)).toBe('101');
    expect(formatBinary(0b10101, 5)).toBe('1 0101');
    expect(formatBinary(0b1, 1)).toBe('1');
  });

  it('幅に収まらない上位は捨てる', () => {
    expect(formatBinary(0x1FF, 8)).toBe('1111 1111');
  });

  it.each([0, 33, 1.5, -1])('幅 %s は拒否する', (bits) => {
    expect(() => formatBinary(0, bits)).toThrow(RangeError);
  });
});

describe('formatUnsigned / formatSigned', () => {
  it.each([
    [0x00, 8, '0', '0'],
    [0x7F, 8, '127', '127'],
    [0x80, 8, '128', '-128'],
    [0xFF, 8, '255', '-1'],
    [0x7FFF, 16, '32767', '32767'],
    [0x8000, 16, '32768', '-32768'],
    [0xFFFF, 16, '65535', '-1'],
  ])('%i（%i ビット）は、符号なし %s・符号つき %s', (value, bits, unsigned, signed) => {
    expect(formatUnsigned(value, bits)).toBe(unsigned);
    expect(formatSigned(value, bits)).toBe(signed);
  });

  it('幅に収まらない上位は捨てる', () => {
    expect(formatUnsigned(0x1FF, 8)).toBe('255');
    expect(formatSigned(0x17F, 8)).toBe('127');
  });
});

describe('formatCount', () => {
  it.each([
    [0, '0'],
    [7, '7'],
    [999, '999'],
    [1000, '1,000'],
    [12_345, '12,345'],
    [123_456, '123,456'],
    [1_234_567, '1,234,567'],
    [1_000_000_000, '1,000,000,000'],
    [-1234, '-1,234'],
  ])('formatCount(%i) は %s', (value, expected) => {
    expect(formatCount(value)).toBe(expected);
  });

  it('小数は切り捨てる', () => {
    expect(formatCount(1234.9)).toBe('1,234');
    expect(formatCount(-0.5)).toBe('0');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('%s は - にする', (value) => {
    expect(formatCount(value)).toBe('-');
  });
});

describe('formatRate', () => {
  it.each([
    [0, '0'],
    [1, '1'],
    [99.4, '99'],
    [100, '100'],
    [999, '999'],
    [999.4, '999'],
    [999.5, '1.00 k'],
    [1000, '1.00 k'],
    [1234, '1.23 k'],
    [12_340, '12.3 k'],
    [123_400, '123 k'],
    [999_499, '999 k'],
    [999_500, '1.00 M'],
    [1_000_000, '1.00 M'],
    [3_990_000, '3.99 M'],
    [4_000_000, '4.00 M'],
    [12_600_000, '12.6 M'],
    [123_000_000, '123 M'],
  ])('formatRate(%f) は %s', (value, expected) => {
    expect(formatRate(value)).toBe(expected);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('%s は - にする', (value) => {
    expect(formatRate(value)).toBe('-');
  });
});

describe('formatByteList', () => {
  it('16 進 2 桁ずつ、空白で区切る', () => {
    expect(formatByteList([0xD3, 0x10])).toBe('D3 10');
    expect(formatByteList([0x00])).toBe('00');
    expect(formatByteList([0x0A, 0xFF, 0x01, 0x80])).toBe('0A FF 01 80');
  });

  it('空なら空文字列', () => {
    expect(formatByteList([])).toBe('');
    expect(formatByteList([], 4)).toBe('');
  });

  it('上限までは省かない', () => {
    expect(formatByteList([1, 2, 3, 4], 4)).toBe('01 02 03 04');
    expect(formatByteList([1, 2, 3], 4)).toBe('01 02 03');
  });

  it('上限を越えるぶんは省いて、… を付ける', () => {
    expect(formatByteList([1, 2, 3, 4, 5], 4)).toBe('01 02 03 04 …');
    expect(formatByteList([1, 2, 3, 4, 5, 6, 7, 8], 4)).toBe('01 02 03 04 …');
    expect(formatByteList([1, 2], 1)).toBe('01 …');
  });

  it('上限が 0 以下なら、… だけ', () => {
    expect(formatByteList([1, 2], 0)).toBe('…');
    expect(formatByteList([1, 2], -1)).toBe('…');
    expect(formatByteList([1, 2], -3)).toBe('…');
  });
});
