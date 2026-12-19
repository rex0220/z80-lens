import { describe, expect, it } from 'vitest';
import { parsePath, parsePathText } from '../../src/hostfs/path';
import { E, utf8 } from '../helpers/host-fs';

// パスの形の検査（docs/architecture.md S4a-7 (f)。正本 docs/hostfs-protocol.md 3.3、HP-02）。
// 正本の表を、上の行から順に、パス全体に当てる（要件 ERR-05: 複数の誤りに当たるときは、上の行の誤り）。

const a = (count: number): string => 'a'.repeat(count);

/** バイトの並びから、パスを作る（正しくない UTF-8 を入れるため）。 */
const raw = (...parts: (string | number)[]): Uint8Array =>
  Uint8Array.from(parts.flatMap((part) => (typeof part === 'number' ? [part] : [...utf8(part)])));

describe('parsePath: 正しいパス', () => {
  it('ルート', () => {
    expect(parsePath(utf8('/'))).toEqual({ text: '/', bytes: utf8('/'), names: [], nameBytes: [] });
  });

  it('名前に分ける', () => {
    expect(parsePath(utf8('/home/readme.txt'))).toEqual({
      text: '/home/readme.txt',
      bytes: utf8('/home/readme.txt'),
      names: ['home', 'readme.txt'],
      nameBytes: [utf8('home'), utf8('readme.txt')],
    });
  });

  it.each([
    ['63 バイトの名前', `/${a(63)}`],
    ['127 バイトのパス', `/${a(63)}/${a(62)}`],
    ['空白と記号', '/a b/!#$%&()+,-;=@[]^_`{}~'],
    ['0x20（制御文字の次）', '/ '],
    ['0x7E（DEL の手前）', '/~'],
    ['`.` で始まる名前', '/.profile'],
    ['`..` で始まる名前', '/..a'],
    ['`...`', '/...'],
    ['`.` で終わる名前', '/a.'],
    ['日本語', '/日本語/ファイル.txt'],
    ['補助面の文字', '/😀'],
    ['大文字と小文字', '/A/a'],
  ])('%s', (_label, text) => {
    const parsed = parsePath(utf8(text));
    expect(typeof parsed).toBe('object');
    expect(parsed).toMatchObject({ text, names: text.slice(1).split('/') });
  });

  it('63 バイトは、文字の数ではなく、UTF-8 のバイトの数（21 文字の日本語は通り、22 文字は通らない）', () => {
    expect(typeof parsePath(utf8(`/${'あ'.repeat(21)}`))).toBe('object');
    expect(parsePath(utf8(`/${'あ'.repeat(22)}`))).toBe(E.ENAMETOOLONG);
  });

  it('渡したバイト列を後で書き換えても、結果は変わらない（写しを持つ）', () => {
    const input = utf8('/ab/cd');
    const parsed = parsePath(input);
    input.fill(0x58);
    expect(parsed).toEqual({
      text: '/ab/cd',
      bytes: utf8('/ab/cd'),
      names: ['ab', 'cd'],
      nameBytes: [utf8('ab'), utf8('cd')],
    });
  });
});

describe('parsePath: 表の各行の誤り', () => {
  it.each([
    ['1: 長さ 0', raw(), E.EINVAL],
    ['1: 128 バイト', utf8(`/${a(63)}/${a(63)}`), E.ENAMETOOLONG],
    ['1: 256 バイト', utf8(`/${a(63)}/${a(63)}/${a(63)}/${a(63)}`), E.ENAMETOOLONG],
    ['2: `/` で始まらない', utf8('a'), E.EINVAL],
    ['2: 相対パス', utf8('home/readme.txt'), E.EINVAL],
    ['3: `//` を含む', utf8('/a//b'), E.EINVAL],
    ['3: `//` で始まる', utf8('//a'), E.EINVAL],
    ['3: `//` だけ', utf8('//'), E.EINVAL],
    ['3: `/` で終わる', utf8('/a/'), E.EINVAL],
    ['4: 64 バイトの名前', utf8(`/${a(64)}`), E.ENAMETOOLONG],
    ['4: 途中の名前が 64 バイト', utf8(`/${a(64)}/b`), E.ENAMETOOLONG],
    ['5: NUL', raw('/a', 0x00), E.EINVAL],
    ['5: 0x1F', raw('/a', 0x1F, 'b'), E.EINVAL],
    ['5: 改行', utf8('/a\nb'), E.EINVAL],
    ['5: DEL', raw('/a', 0x7F), E.EINVAL],
    ['6: `.`', utf8('/.'), E.EINVAL],
    ['6: `..`', utf8('/..'), E.EINVAL],
    ['6: 途中の `.`', utf8('/a/./b'), E.EINVAL],
    ['6: 途中の `..`', utf8('/a/../b'), E.EINVAL],
    ['7: 続きのバイトだけ', raw('/a', 0x80), E.EINVAL],
    ['7: 長すぎる形', raw('/', 0xC0, 0xAF), E.EINVAL],
    ['7: サロゲート', raw('/', 0xED, 0xA0, 0x80), E.EINVAL],
    ['7: U+10FFFF より上', raw('/', 0xF4, 0x90, 0x80, 0x80), E.EINVAL],
    ['7: 途中で切れた並び', raw('/a/', 0xE3, 0x81), E.EINVAL],
  ])('%s', (_label, bytes, error) => {
    expect(parsePath(bytes)).toBe(error);
  });
});

describe('parsePath: 複数の誤りに当たる場合（上の行の誤りを返す。要件 ERR-05）', () => {
  it.each([
    // 正本 3.3 の例の 2 つ。
    ['正本の例: 64 バイトの名前の後に `/` で終わる → 3 行目', utf8(`/${a(64)}/`), E.EINVAL],
    ['正本の例: `/` で始まらない 128 バイト → 1 行目', utf8(a(128)), E.ENAMETOOLONG],
    ['1 と 3: 128 バイトで `//` を含む', utf8(`//${a(126)}`), E.ENAMETOOLONG],
    ['1 と 7: 128 バイトで、正しくない UTF-8', raw(`/${a(126)}`, 0x80), E.ENAMETOOLONG],
    ['2 と 4: `/` で始まらない、64 バイトの名前', utf8(`${a(64)}/b`), E.EINVAL],
    ['3 と 4: `//` と、64 バイトの名前', utf8(`//${a(64)}`), E.EINVAL],
    ['4 と 5: 64 バイトの名前と、別の名前の制御文字', raw(`/${a(64)}/`, 0x01), E.ENAMETOOLONG],
    ['4 と 5: 制御文字を含む 64 バイトの名前', raw('/', 0x01, a(63)), E.ENAMETOOLONG],
    ['4 と 6: `..` と、後ろの 64 バイトの名前', utf8(`/../${a(64)}`), E.ENAMETOOLONG],
    ['4 と 7: 正しくない UTF-8 と、後ろの 64 バイトの名前', raw('/', 0x80, `/${a(64)}`), E.ENAMETOOLONG],
  ])('%s', (_label, bytes, error) => {
    expect(parsePath(bytes)).toBe(error);
  });

  it('長さの境界: 127 バイトは、後ろの行の検査へ進む（63・63 の名前に分かれないので、4 行目に当たる）', () => {
    expect(parsePath(utf8(`/${a(126)}`))).toBe(E.ENAMETOOLONG);
    expect(parsePath(utf8(`/${a(62)}/${a(63)}`))).toMatchObject({ names: [a(62), a(63)] });
  });
});

describe('parsePathText', () => {
  it('文字列を、UTF-8 にして確かめる', () => {
    expect(parsePathText('/日本語/😀')).toMatchObject({
      text: '/日本語/😀',
      bytes: utf8('/日本語/😀'),
      names: ['日本語', '😀'],
    });
    expect(parsePathText('')).toBe(E.EINVAL);
    expect(parsePathText(`/${a(64)}`)).toBe(E.ENAMETOOLONG);
    expect(parsePathText('a')).toBe(E.EINVAL);
  });

  it.each([
    ['上位だけ', '/a\uD800'],
    ['下位だけ', '/\uDC00a'],
    ['長くて、孤立したサロゲートがある', `/${a(200)}\uD800`],
  ])('孤立したサロゲート（%s）は EINVAL', (_label, text) => {
    expect(parsePathText(text)).toBe(E.EINVAL);
  });
});
