import { describe, expect, it } from 'vitest';
import { compareBytes, decodeUtf8, encodeUtf8, stringFromCodeUnits } from '../../src/hostfs/utf8';

// UTF-8 の厳しい検査と変換（docs/architecture.md S4a-7 (f)。正本 docs/hostfs-protocol.md 3.3 の 7 行目、
// HP-02、9.3 の 2・6）。期待する値は、Node.js の TextEncoder・TextDecoder（別の実装）で作る。

const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Node.js の実装での、厳しい復号（正しくなければ undefined）。 */
function reference(bytes: Uint8Array): string | undefined {
  try {
    return strict.decode(bytes);
  } catch {
    return undefined;
  }
}

/** 決まった並びの乱数（テストを、毎回同じにする）。 */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('decodeUtf8', () => {
  it.each([
    ['空', []],
    ['ASCII', [0x41, 0x7F, 0x00]],
    ['2 バイトの下限 U+0080', [0xC2, 0x80]],
    ['2 バイトの上限 U+07FF', [0xDF, 0xBF]],
    ['3 バイトの下限 U+0800', [0xE0, 0xA0, 0x80]],
    ['サロゲートの手前 U+D7FF', [0xED, 0x9F, 0xBF]],
    ['サロゲートの次 U+E000', [0xEE, 0x80, 0x80]],
    ['3 バイトの上限 U+FFFF', [0xEF, 0xBF, 0xBF]],
    ['4 バイトの下限 U+10000', [0xF0, 0x90, 0x80, 0x80]],
    ['上限 U+10FFFF', [0xF4, 0x8F, 0xBF, 0xBF]],
    ['日本語', [...new TextEncoder().encode('日本語のファイル.txt')]],
  ])('正しい並び: %s', (_label, bytes) => {
    const input = Uint8Array.from(bytes);
    expect(decodeUtf8(input)).toBe(reference(input));
    expect(reference(input)).toBeDefined();
  });

  it.each([
    ['続きのバイトだけ', [0x80]],
    ['続きのバイトだけ（上限）', [0xBF]],
    ['長すぎる形 C0 80（NUL）', [0xC0, 0x80]],
    ['長すぎる形 C1 BF', [0xC1, 0xBF]],
    ['長すぎる形 E0 9F BF（U+07FF）', [0xE0, 0x9F, 0xBF]],
    ['長すぎる形 F0 8F BF BF（U+FFFF）', [0xF0, 0x8F, 0xBF, 0xBF]],
    ['サロゲートの下限 U+D800', [0xED, 0xA0, 0x80]],
    ['サロゲートの上限 U+DFFF', [0xED, 0xBF, 0xBF]],
    ['U+10FFFF の次', [0xF4, 0x90, 0x80, 0x80]],
    ['先頭になれない F5', [0xF5, 0x80, 0x80, 0x80]],
    ['先頭になれない FF', [0xFF]],
    ['2 バイトの途中で終わる', [0xC2]],
    ['3 バイトの途中で終わる', [0xE3, 0x81]],
    ['4 バイトの途中で終わる', [0xF0, 0x90, 0x80]],
    ['続きが、続きのバイトでない', [0xC2, 0x41]],
    ['続きが、先頭のバイト', [0xE3, 0x81, 0xC2]],
    ['正しい文字の後ろの誤り', [0x41, 0xE3, 0x81, 0x82, 0x80]],
  ])('正しくない並び: %s', (_label, bytes) => {
    const input = Uint8Array.from(bytes);
    expect(reference(input)).toBeUndefined();
    expect(decodeUtf8(input)).toBeUndefined();
  });

  it('BOM は、ふつうの文字として残す（取り除くのは、FS イメージの読み込みの側）', () => {
    expect(decodeUtf8(Uint8Array.from([0xEF, 0xBB, 0xBF, 0x41]))).toBe('\uFEFFA');
  });

  it('範囲を指定して読む', () => {
    const input = Uint8Array.from([0xFF, 0x41, 0xE3, 0x81, 0x82, 0xFF]);
    expect(decodeUtf8(input, 1, 5)).toBe('Aあ');
    expect(decodeUtf8(input, 1, 4)).toBeUndefined();
    expect(decodeUtf8(input, 3, 3)).toBe('');
  });

  it('でたらめなバイト列で、Node.js の厳しい復号と同じ結果になる', () => {
    const random = createRandom(0x5A4A);
    // 先頭のバイトと続きのバイトを多めに混ぜる（正しい並びと、惜しい並びが、よく出るように）。
    const pool = [0x00, 0x41, 0x7F, 0x80, 0x8F, 0x90, 0x9F, 0xA0, 0xBF, 0xC0, 0xC1, 0xC2, 0xDF, 0xE0, 0xE1, 0xEC, 0xED, 0xEE, 0xEF, 0xF0, 0xF1, 0xF3, 0xF4, 0xF5, 0xFF];
    let valid = 0;
    for (let round = 0; round < 40_000; round++) {
      const input = Uint8Array.from({ length: Math.floor(random() * 6) }, () => pool[Math.floor(random() * pool.length)]!);
      const expected = reference(input);
      expect(decodeUtf8(input), `bytes ${[...input].join(',')}`).toBe(expected);
      valid += expected === undefined ? 0 : 1;
    }
    // 正しい並びも、正しくない並びも、十分に出ていること。
    expect(valid).toBeGreaterThan(1000);
    expect(valid).toBeLessThan(39_000);
  });

  it('長い文字列（分けて文字にする）', () => {
    const text = 'aあ😀'.repeat(20_000);
    expect(decodeUtf8(new TextEncoder().encode(text))).toBe(text);
  });
});

describe('stringFromCodeUnits', () => {
  it('先頭の count 個だけを、文字にする（分ける境界をまたいでも）', () => {
    const units = new Uint16Array(20_000).map((_, at) => 0x30 + (at % 10));
    const text = stringFromCodeUnits(units, 16_385);
    expect(text).toHaveLength(16_385);
    expect(text).toBe(Array.from({ length: 16_385 }, (_, at) => String(at % 10)).join(''));
    expect(stringFromCodeUnits(units, 0)).toBe('');
  });
});

describe('encodeUtf8', () => {
  it.each([
    [''],
    ['A'],
    ['\u0000\u007F'],
    ['\u0080\u07FF'],
    ['\u0800\uD7FF\uE000\uFFFF'],
    ['\u{10000}\u{10FFFF}'],
    ['日本語 😀 mixed/path.txt'],
  ])('%j を、TextEncoder と同じバイト列にする', (text) => {
    expect([...encodeUtf8(text)!]).toEqual([...new TextEncoder().encode(text)]);
  });

  it.each([
    ['上位だけ', '\uD800'],
    ['下位だけ', '\uDC00'],
    ['上位が末尾', 'a\uDBFF'],
    ['下位が先', '\uDFFF\uD800'],
    ['上位が 2 つ', '\uD83D\uD83D\uDE00'],
    ['上位の次が、ふつうの文字', '\uD83Dx'],
    ['下位が 2 つ', '\uDC00\uDC00'],
    ['正しい対の後ろの下位', '\uD83D\uDE00\uDE00'],
  ])('孤立したサロゲート（%s）は、UTF-8 にしない', (_label, text) => {
    expect(encodeUtf8(text)).toBeUndefined();
  });

  it('でたらめな文字列で、TextEncoder と同じ結果になり、復号すると元に戻る', () => {
    const random = createRandom(0x10FF);
    const points = [0x00, 0x41, 0x7F, 0x80, 0x7FF, 0x800, 0xD7FF, 0xE000, 0xFFFF, 0x10000, 0x1F600, 0x10FFFF];
    for (let round = 0; round < 5000; round++) {
      const text = String.fromCodePoint(
        ...Array.from({ length: Math.floor(random() * 8) }, () => points[Math.floor(random() * points.length)]!),
      );
      const bytes = encodeUtf8(text)!;
      expect([...bytes]).toEqual([...new TextEncoder().encode(text)]);
      expect(decodeUtf8(bytes)).toBe(text);
    }
  });
});

describe('compareBytes（正本 HP-02）', () => {
  const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

  it.each([
    ['a', 'b', -1],
    ['b', 'a', 1],
    ['a', 'a', 0],
    ['', '', 0],
    ['', 'a', -1],
    ['a', 'ab', -1],
    ['ab', 'a', 1],
    ['B', 'a', -1],
    ['a-b', 'a/b', -1],
    ['a', 'あ', -1],
  ] as const)('%j と %j の順は %i', (a, b, sign) => {
    expect(Math.sign(compareBytes(bytes(a), bytes(b)))).toBe(sign);
  });

  it('補助面の文字は、U+FFFF より後（JavaScript の文字列の順とは逆）', () => {
    const bmp = '\uFFFF';
    const supplementary = '\u{10000}';
    // 文字列の順（UTF-16 の符号単位）では、補助面のほうが先になる。
    expect(supplementary < bmp).toBe(true);
    expect(compareBytes(bytes(bmp), bytes(supplementary))).toBeLessThan(0);
    expect(compareBytes(bytes(supplementary), bytes(bmp))).toBeGreaterThan(0);
  });

  it('0x80 以上のバイトは、符号なしで比べる', () => {
    expect(compareBytes(Uint8Array.from([0x7F]), Uint8Array.from([0x80]))).toBeLessThan(0);
    expect(compareBytes(Uint8Array.from([0xFF]), Uint8Array.from([0x00]))).toBeGreaterThan(0);
  });
});
