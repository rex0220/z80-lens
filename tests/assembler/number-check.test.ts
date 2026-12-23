import { describe, expect, it } from 'vitest';
import { describeUndefinedByteName, describeUnsupportedNumber, findByteNames, findUnsupportedNumber } from '../../src/assembler/number-check';

// 数の書き方の検査だけを確かめる（docs/architecture.md AN-3）。アセンブルした結果は number-notation.test.ts。

describe('findUnsupportedNumber: 受け付けない書き方', () => {
  it.each([
    '0b1010', '0B1010', '0b1', '0b12', '0o17', '0O17', '0q17', '12B', '102B', '78Q', '18O', '%1012', '%2', '1.5', '1.', '.5',
    '12abc', '1b1', '1F0B', '17Q1', '1h2', '0x1O2', '0x1.8', '$12Q', '$Q', '%1.1', '0x12h3', '0b1010.',
  ])('%s', (text) => {
    expect(findUnsupportedNumber(text)).toBe(text);
  });

  it.each([
    ['0b1010+1', '0b1010'],
    ['1+0b1010', '0b1010'],
    ['LOW(0b1010)', '0b1010'],
    ['(IX+0b11)', '0b11'],
    ['(0b10000)', '0b10000'],
    ['-0b1', '0b1'],
    ['LABEL-12B', '12B'],
    ['$+12B', '12B'],
    ['* + 12B', '12B'],
    ['17 % 12B', '12B'],
    ['5*%12', '%12'],
    ['(1)+%12', '%12'],
    ['5?>12B', '12B'],
    ['5?<=12B', '12B'],
    ['5?<>12B', '12B'], // `?<>` で 1 つの演算子（ライブラリの決まり）
    ['5?<=>=12B', '12B'],
    ['5?12B', '12B'],
    ['"12B"+12B', '12B'],
    ['5/*78Q*/+12B', '12B'],
    ['12B+78Q', '12B'], // 最初の 1 つ
  ])('式の中: %s', (expression, expected) => {
    expect(findUnsupportedNumber(expression)).toBe(expected);
  });
});

describe('findUnsupportedNumber: 受け付けるもの', () => {
  it.each([
    '1010b', '0101B', '%00011111', '37O', '37Q', '37o', '0x0b', '0X0B', '$0b', '0BH', '1BH', '1F0H', '1f0h', '07', '010', '0',
    '0B1H', '0b1h', // 16 進の 0xB1
    '0b', '0B', '0o', '0q', // 2 進・8 進の 0（1B と同じ書き方）
    '0x1FH', '$1FH', '%101B', // 印が二重でも、値は正しい
  ])('数: %s', (text) => {
    expect(findUnsupportedNumber(text)).toBeUndefined();
  });

  it.each([
    '', '$', '$+3', '$ - MSG', '*', '17 % 5', '17 %FF', '(17) % 5', '(17) %FF', '* %FF', 'X % Y', '"A" % 5', '$ %FF',
    'L0b1', 'A12B', '_12B', '_0b1', 'É12B', 'X1+A12B', '<12B', '>L0b1',
    '"0b11"', "'0b1'", '"12B"+1', '"\\"0b1"', '"0b1', "AF'", "AF' 0b1",
    '5/*12B*/+1', '5/*12B', '(HL)', '(IX+5)', 'NZ', '5?>3',
  ])('数でないものと、正しい式: %s', (expression) => {
    expect(findUnsupportedNumber(expression)).toBeUndefined();
  });

  it('小数は、小数のまま扱うところでだけ受け付ける。ほかの書き方は、そこでも受け付けない', () => {
    for (const text of ['1.5', '1.', '.5', '-1.5+0.25']) {
      expect(findUnsupportedNumber(text, true)).toBeUndefined();
    }
    for (const text of ['.', '1.2.3', '0b1', '0x1.8', '12B']) {
      expect(findUnsupportedNumber(text, true)).toBe(text);
    }
  });

  it('とても長い式でも、すぐに終わる（同じ所を何度も読み直さない）', () => {
    const started = performance.now();
    expect(findUnsupportedNumber(`${'1'.repeat(200_000)}+${'A'.repeat(200_000)}+${' '.repeat(200_000)}5`)).toBeUndefined();
    expect(findUnsupportedNumber('1+'.repeat(100_000) + '12B')).toBe('12B');
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe('findByteNames', () => {
  it.each([
    ['<X', ['<X']],
    ['>LABEL+1', ['>LABEL']],
    ['(IX+<x)', ['<x']],
    ['<0x1234', ['<0x1234']],
    ['<A+>B', ['<A', '>B']],
    ['<', ['<']],
    ['A<B', []], // `<` の前にも名前があれば、全体で 1 つの名前
    ['1?<X', []],
    ['1?>=X', []],
    ['"<X"', []],
    ['1/*<X*/', []],
    ['X+1', []],
  ])('%s', (expression, expected) => {
    expect(findByteNames(expression)).toEqual(expected);
  });

  it('文に出す書き方は、名前のほうを大文字にし、数は書いたとおり', () => {
    expect(describeUndefinedByteName('<abc')).toBe('undefined variable: ABC');
    expect(describeUndefinedByteName('>0b1')).toBe('Unsupported number "0b1". Write 1B or %1 for binary.');
    expect(describeUndefinedByteName('<')).toBe('undefined variable: <');
  });
});

describe('describeUnsupportedNumber', () => {
  it.each([
    ['0b1010', 'Write 1010B or %1010 for binary.'],
    ['0B0001', 'Write 0001B or %0001 for binary.'],
    ['0o17', 'Write 17O or 17Q for octal.'],
    ['0Q17', 'Write 17O or 17Q for octal.'],
    ['0b12', 'Binary digits are 0 and 1.'],
    ['%1012', 'Binary digits are 0 and 1.'],
    ['12B', 'Binary digits are 0 and 1. For hexadecimal, write 12BH or 0x12B.'],
    ['78Q', 'Octal digits are 0-7.'],
    ['0o18', 'Octal digits are 0-7.'],
    ['1.5', 'Numbers must be integers.'],
    ['.5', 'Numbers must be integers.'],
    ['0x1.8', 'Hexadecimal digits are 0-9 and A-F.'],
    ['%1.1', 'Binary digits are 0 and 1.'],
    ['1.2.3', 'Numbers are written like 26, 0x1A, $1A, 1AH, 11010B, %11010, 32O or 32Q.'],
    ['12abc', 'For hexadecimal, write 12abcH or 0x12abc.'],
    ['0x1O2', 'Hexadecimal digits are 0-9 and A-F.'],
    ['$12Q', 'Hexadecimal digits are 0-9 and A-F.'],
    ['17Q1', 'Numbers are written like 26, 0x1A, $1A, 1AH, 11010B, %11010, 32O or 32Q.'],
  ])('%s', (text, advice) => {
    expect(describeUnsupportedNumber(text, false)).toBe(`Unsupported number "${text}". ${advice}`);
  });

  it('同じ名前のラベルがあれば、数の直し方ではなく、ラベルの名前のことを書く', () => {
    expect(describeUnsupportedNumber('12B', true)).toBe(
      'Unsupported number "12B". A label used in an expression cannot start with a digit.',
    );
  });

  it('文に出す書き方の例は、どれも受け付ける', () => {
    const examples = ['26', '0x1A', '$1A', '1AH', '11010B', '%11010', '32O', '32Q', '1010B', '%1010', '17O', '17Q', '12BH', '0x12B', '12abcH'];
    expect(examples.filter((text) => findUnsupportedNumber(text) !== undefined)).toEqual([]);
  });
});
