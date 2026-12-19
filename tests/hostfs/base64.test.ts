import { describe, expect, it } from 'vitest';
import { decodeBase64, encodeBase64 } from '../../src/hostfs/base64';

// 正規の base64（docs/architecture.md S4a-7 (f)。正本 docs/hostfs-protocol.md 9.2・9.3 の 7）。
// 期待する値は、RFC 4648 の例と、Node.js の Buffer（別の実装）で作る。

const ascii = (text: string): Uint8Array => Uint8Array.from(text, (character) => character.charCodeAt(0));

/** RFC 4648 の 10 章の例。 */
const RFC_VECTORS = [
  ['', ''],
  ['f', 'Zg=='],
  ['fo', 'Zm8='],
  ['foo', 'Zm9v'],
  ['foob', 'Zm9vYg=='],
  ['fooba', 'Zm9vYmE='],
  ['foobar', 'Zm9vYmFy'],
] as const;

describe('encodeBase64', () => {
  it.each(RFC_VECTORS)('%j → %j（RFC 4648）', (text, encoded) => {
    expect(encodeBase64(ascii(text))).toBe(encoded);
  });

  it('`+` と `/` を使う（URL 用の `-`・`_` ではない）', () => {
    expect(encodeBase64(Uint8Array.from([0xFB, 0xEF, 0xBE]))).toBe('++++');
    expect(encodeBase64(Uint8Array.from([0xFF, 0xFF, 0xFF]))).toBe('////');
  });

  it('長さ 0〜300 のすべてで、Buffer と同じ文字列になり、改行が入らない', () => {
    for (let length = 0; length <= 300; length++) {
      const bytes = Uint8Array.from({ length }, (_, at) => (at * 73 + length * 5) & 0xFF);
      const encoded = encodeBase64(bytes);
      expect(encoded).toBe(Buffer.from(bytes).toString('base64'));
      expect(encoded).not.toMatch(/[\r\n]/);
    }
  });

  it('1 MiB（1 ファイルの上限）', () => {
    const bytes = Uint8Array.from({ length: 1024 * 1024 }, (_, at) => (at * 31 + (at >> 9)) & 0xFF);
    const encoded = encodeBase64(bytes);
    expect(encoded).toBe(Buffer.from(bytes).toString('base64'));
    expect(decodeBase64(encoded)).toEqual(bytes);
  });
});

describe('decodeBase64', () => {
  it.each(RFC_VECTORS)('%j ← %j（RFC 4648）', (text, encoded) => {
    expect(decodeBase64(encoded)).toEqual(ascii(text));
  });

  it('すべてのバイトの値を、往復できる', () => {
    for (let offset = 0; offset < 3; offset++) {
      const bytes = Uint8Array.from({ length: 256 + offset }, (_, at) => (at + offset) & 0xFF);
      expect(decodeBase64(encodeBase64(bytes))).toEqual(bytes);
    }
  });

  it.each([
    ['長さが 4 の倍数でない（1）', 'Z'],
    ['長さが 4 の倍数でない（2）', 'Zg'],
    ['長さが 4 の倍数でない（3）', 'Zg='],
    ['長さが 4 の倍数でない（5）', 'Zm9vY'],
    ['`=` だけ', '===='],
    ['`=` が 3 つ', 'Z==='],
    ['途中の `=`', 'Zg==Zm9v'],
    ['途中の `=`（1 つ）', 'Zm8=Zm9v'],
    ['先頭の `=`', '=m9v'],
    ['2 文字目の `=`', 'Z=9v'],
    ['3 文字目だけ `=`', 'Zm=v'],
    ['URL 用の `-`', 'Zm9-'],
    ['URL 用の `_`', 'Zm9_'],
    ['空白', 'Zm9 '],
    ['先頭の空白', ' Zm9v'.slice(0, 4)],
    ['改行', 'Zm9v\nZm9v'.slice(0, 8)],
    ['ASCII でない文字', 'Zm9\u00E9'],
    ['U+0100 より上の文字（表の外）', 'Zm9\u0141'],
    ['使わないビットが 0 でない（`=` が 2 つ）', 'Zh=='],
    ['使わないビットが 0 でない（`=` が 2 つ。最下位）', 'ZR=='],
    ['使わないビットが 0 でない（`=` が 1 つ）', 'Zm9='],
    ['使わないビットが 0 でない（`=` が 1 つ。最下位）', 'ZmB='],
  ])('正規でない形（%s）は、復号しない', (_label, text) => {
    expect(decodeBase64(text)).toBeUndefined();
  });

  it('正規でない形は、復号して符号化し直すと、同じ文字列にならない形（Buffer は、ゆるく読む）', () => {
    // Buffer は `Zh==` を読めてしまう。符号化し直すと `Zg==` になり、もとと違う。
    const loose = Buffer.from('Zh==', 'base64');
    expect(loose.toString('base64')).toBe('Zg==');
    expect(decodeBase64('Zh==')).toBeUndefined();
    expect(decodeBase64('Zg==')).toEqual(ascii('f'));
  });

  it('埋めた最後の文字の、すべての値で、使わないビットを確かめる', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (let value = 0; value < 64; value++) {
      const character = alphabet[value]!;
      // `=` が 2 つ: 2 文字目の下位 4 ビットが 0。
      expect(decodeBase64(`A${character}==`) !== undefined).toBe((value & 0x0F) === 0);
      // `=` が 1 つ: 3 文字目の下位 2 ビットが 0。
      expect(decodeBase64(`AA${character}=`) !== undefined).toBe((value & 0x03) === 0);
    }
  });
});
