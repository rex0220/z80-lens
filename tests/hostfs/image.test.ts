import { describe, expect, it } from 'vitest';
import {
  FS_IMAGE_FORMAT,
  FS_IMAGE_VERSION,
  HOST_FS_MAX_IMAGE_BYTES,
  LREXOS_RESERVED_DIRECTORIES,
  createHostFs,
} from '../../src/hostfs';
import type { FsImageError, HostFs } from '../../src/hostfs';
import { escapeJsonString, parseFsImage, serializeFsImage } from '../../src/hostfs/image';
import { base64Of, imageOf, pattern, snapshot, textOf, utf8, valueOf } from '../helpers/host-fs';

// FS イメージ（JSON）の読み込みの検査と、正規の形の書き出し（docs/architecture.md S4a-7 (i)）。正本は、LrexOS の
// リポジトリの docs/hostfs-protocol.md（版 0.12）の 9 章（HP-10・HP-13）と 3.5（HP-14）。要件は、LrexOS の
// UI-04・UI-05・DEV-01・FS-02・FS-05。見出しの番号は、正本 9.3 の検査の番号。

const MIB = 1024 * 1024;
const LREXOS = { reservedDirectories: LREXOS_RESERVED_DIRECTORIES };
const a = (count: number): string => 'a'.repeat(count);

type Entry = Record<string, unknown>;
const dir = (path: string): Entry => ({ path, type: 'dir' });
const file = (path: string, content: string | Uint8Array = ''): Entry => ({
  path,
  type: 'file',
  content: typeof content === 'string' ? base64Of(utf8(content)) : base64Of(content),
});

/** `entries` を持つ、形の正しい FS イメージ。 */
const image = (entries: readonly unknown[]): Uint8Array => imageOf({ format: 'lrexos-fs', version: 1, entries });

/** LrexOS の設定（`/dev` が予約）で読み込んだ結果の誤り（成功なら undefined）。 */
function importError(bytes: Uint8Array, options = LREXOS): FsImageError | undefined {
  const fs = createHostFs(options);
  const before = snapshot(fs);
  const result = fs.importImage(bytes);
  if (result.ok) {
    return undefined;
  }
  // 拒否したときは、何も変わっていない。
  expect(snapshot(fs)).toEqual(before);
  return result.error;
}

/** 読み込んで、書き出したバイト列（文字列）。 */
function roundTrip(bytes: Uint8Array, options = LREXOS): string {
  const fs = createHostFs(options);
  expect(fs.importImage(bytes)).toEqual({ ok: true });
  return textOf(fs.exportImage());
}

/** 正本 9.1 の例と同じ構成の、正規の形のイメージ。 */
const CANONICAL = [
  '{',
  '  "format": "lrexos-fs",',
  '  "version": 1,',
  '  "entries": [',
  '    {"path": "/bin", "type": "dir"},',
  '    {"path": "/bin/cat", "type": "file", "content": "TFJYGgEBAQA="},',
  '    {"path": "/dev", "type": "dir"},',
  '    {"path": "/home", "type": "dir"},',
  '    {"path": "/home/readme.txt", "type": "file", "content": "V2VsY29tZSB0byBMcmV4T1MuCg=="}',
  '  ]',
  '}',
  '',
].join('\n');

describe('書き出し（正本 9.2、HP-10）', () => {
  it('形の値', () => {
    expect(FS_IMAGE_FORMAT).toBe('lrexos-fs');
    expect(FS_IMAGE_VERSION).toBe(1);
  });

  it('正規の形: 行の形、キーの順、空白、末尾の改行 1 つ、BOM なし', () => {
    const fs = createHostFs(LREXOS);
    const guestImage = image([
      file('/home/readme.txt', 'Welcome to LrexOS.\n'),
      dir('/home'),
      dir('/dev'),
      file('/bin/cat', Uint8Array.from([0x4C, 0x52, 0x58, 0x1A, 0x01, 0x01, 0x01, 0x00])),
      dir('/bin'),
    ]);
    expect(fs.importImage(guestImage)).toEqual({ ok: true });
    const exported = fs.exportImage();
    expect(textOf(exported)).toBe(CANONICAL);
    expect([...exported.slice(0, 3)]).not.toEqual([0xEF, 0xBB, 0xBF]);
    expect(textOf(exported)).not.toContain('\r');
  });

  it('エントリーが無いときは、`"entries": []` の 1 行', () => {
    expect(textOf(createHostFs().exportImage())).toBe('{\n  "format": "lrexos-fs",\n  "version": 1,\n  "entries": []\n}\n');
    expect(textOf(serializeFsImage([]))).toBe('{\n  "format": "lrexos-fs",\n  "version": 1,\n  "entries": []\n}\n');
  });

  it('空のファイルの `content` は、空の文字列', () => {
    const fs = createHostFs();
    valueOf(fs.writeFile('/empty', new Uint8Array(0)));
    expect(textOf(fs.exportImage())).toContain('    {"path": "/empty", "type": "file", "content": ""}\n');
  });

  it('エントリーは、パスの全体の UTF-8 のバイト順（木をたどる順ではない。`/a`・`/a-b`・`/a/b`）', () => {
    const exported = roundTrip(image([dir('/a'), file('/a/b'), file('/a-b'), file('/a.b'), dir('/a0'), file('/B')]), {
      reservedDirectories: [],
    });
    const paths = (JSON.parse(exported) as { entries: { path: string }[] }).entries.map(({ path }) => path);
    expect(paths).toEqual(['/B', '/a', '/a-b', '/a.b', '/a/b', '/a0']);
  });

  it('補助面の文字のパスは、U+FFFF のパスより後（JavaScript の文字列の順ではない）', () => {
    const exported = roundTrip(image([file('/\u{10000}'), file('/\uFFFF'), file('/\uE000'), file('/z')]), {
      reservedDirectories: [],
    });
    const paths = (JSON.parse(exported) as { entries: { path: string }[] }).entries.map(({ path }) => path);
    expect(paths).toEqual(['/z', '/\uE000', '/\uFFFF', '/\u{10000}']);
  });

  it('ASCII 以外の文字は、そのまま UTF-8 で書く。`"` と `\\` だけをエスケープする', () => {
    const fs = createHostFs();
    valueOf(fs.writeFile('/日本語 "quoted" \\back\u2028.txt', utf8('x')));
    const exported = fs.exportImage();
    expect(textOf(exported)).toContain('{"path": "/日本語 \\"quoted\\" \\\\back\u2028.txt", "type": "file", "content": "eA=="}');
    // 読み戻せる。
    const other = createHostFs();
    expect(other.importImage(exported)).toEqual({ ok: true });
    expect(valueOf(other.list('/'))).toEqual([{ name: '日本語 "quoted" \\back\u2028.txt', kind: 'file', size: 1 }]);
    expect(other.exportImage()).toEqual(exported);
  });

  it('escapeJsonString: 制御文字は `\\u00xx` の形（名前には入らないので、木からの書き出しでは出ない）', () => {
    expect(escapeJsonString('a"b\\c')).toBe('a\\"b\\\\c');
    expect(escapeJsonString('\u0000\u0001\u000A\u001F')).toBe('\\u0000\\u0001\\u000a\\u001f');
    expect(escapeJsonString('\u0020\u007F\u0080é日😀')).toBe('\u0020\u007F\u0080é日😀');
    // JSON として読み戻すと、元の文字列になる。
    const sample = 'a"b\\c\u0000\u001F\u007F日😀';
    expect(JSON.parse(`"${escapeJsonString(sample)}"`)).toBe(sample);
  });

  it('大きなファイルの base64 は、改行なしの 1 行', () => {
    const fs = createHostFs();
    valueOf(fs.writeFile('/big', pattern(100_000)));
    const lines = textOf(fs.exportImage()).split('\n');
    expect(lines).toHaveLength(8);
    expect(lines[4]).toBe(`    {"path": "/big", "type": "file", "content": "${base64Of(pattern(100_000))}"}`);
  });
});

describe('往復（正本 11 章の「FS イメージ」）', () => {
  it('正規の形のイメージは、読み込み → 書き出しで、同じバイト列', () => {
    expect(roundTrip(utf8(CANONICAL))).toBe(CANONICAL);
  });

  it.each([
    ['BOM 付き', `\uFEFF${CANONICAL}`],
    ['CRLF', CANONICAL.replaceAll('\n', '\r\n')],
    ['末尾の改行なし', CANONICAL.trimEnd()],
    ['空白なし', JSON.stringify(JSON.parse(CANONICAL))],
    ['字下げあり', JSON.stringify(JSON.parse(CANONICAL), null, 4)],
    [
      'エントリーの並びが逆で、キーの順も違う',
      JSON.stringify({
        entries: [...(JSON.parse(CANONICAL) as { entries: Entry[] }).entries]
          .reverse()
          .map((entry) => Object.fromEntries(Object.entries(entry).reverse())),
        version: 1,
        format: 'lrexos-fs',
      }),
    ],
    ['パスを `\\u` のエスケープで書く', CANONICAL.replace('/bin/cat', '\\u002Fbin\\u002fcat')],
  ])('正規でないが受け入れる形（%s）は、中身が同じで、2 度目からは同じバイト列', (_label, text) => {
    expect(text).not.toBe(CANONICAL);
    const first = roundTrip(utf8(text));
    expect(first).toBe(CANONICAL);
    expect(roundTrip(utf8(first))).toBe(first);
  });

  it('ゲストの操作で作った FS も、書き出し → 読み込み → 書き出しで、同じバイト列', () => {
    const fs = createHostFs(LREXOS);
    expect(fs.importImage(utf8(CANONICAL))).toEqual({ ok: true });
    valueOf(fs.writeFile('/home/data.bin', pattern(5000)));
    valueOf(fs.writeFile('/home/日本語.txt', utf8('こんにちは\n')));
    const exported = fs.exportImage();
    const other = createHostFs(LREXOS);
    expect(other.importImage(exported)).toEqual({ ok: true });
    expect(other.exportImage()).toEqual(exported);
    expect(valueOf(other.readFile('/home/data.bin'))).toEqual(pattern(5000));
  });
});

describe('読み込みの検査（正本 9.3）', () => {
  describe('1: 大きさ', () => {
    it('8 MiB ちょうどは読み、1 バイト超えると、読まずに断る', () => {
      const body = utf8(CANONICAL);
      const padded = new Uint8Array(HOST_FS_MAX_IMAGE_BYTES).fill(0x20);
      padded.set(body);
      expect(importError(padded)).toBeUndefined();
      const over = new Uint8Array(HOST_FS_MAX_IMAGE_BYTES + 1).fill(0x20);
      over.set(body);
      expect(importError(over)).toEqual({ kind: 'too-large' });
    });

    it('大きさは、UTF-8 と JSON の検査より先', () => {
      expect(importError(new Uint8Array(HOST_FS_MAX_IMAGE_BYTES + 1).fill(0xFF))).toEqual({ kind: 'too-large' });
    });

    it('検査の関数（parseFsImage）も、自分で大きさを確かめる（呼ぶ側の検査に頼らない）', () => {
      const over = new Uint8Array(HOST_FS_MAX_IMAGE_BYTES + 1).fill(0x20);
      over.set(utf8(CANONICAL));
      expect(parseFsImage(over, [])).toEqual({ ok: false, error: { kind: 'too-large' } });
    });
  });

  describe('2: UTF-8 と JSON', () => {
    it.each([
      ['続きのバイトだけ', Uint8Array.from([0x80])],
      ['長すぎる形', Uint8Array.from([0x7B, 0xC0, 0xAF, 0x7D])],
      ['文字列の中のサロゲート', Uint8Array.from([...utf8('{"a":"'), 0xED, 0xA0, 0x80, ...utf8('"}')])],
      ['途中で切れた並び', Uint8Array.from([...utf8(CANONICAL), 0xE3, 0x81])],
      ['UTF-16 の BOM', Uint8Array.from([0xFF, 0xFE, 0x7B, 0x00, 0x7D, 0x00])],
    ])('UTF-8 として正しくない（%s）', (_label, bytes) => {
      expect(importError(bytes)).toEqual({ kind: 'invalid-utf8' });
    });

    it.each([
      ['空', ''],
      ['空白だけ', '  \n'],
      ['閉じていない', '{"format": "lrexos-fs"'],
      ['末尾のコンマ', '{"format": "lrexos-fs", "version": 1, "entries": [],}'],
      ['コメント', `// comment\n${CANONICAL}`],
      ['単一引用符', "{'format': 'lrexos-fs'}"],
      ['2 つ目の BOM', `\uFEFF\uFEFF${CANONICAL}`],
      ['後ろに余計な文字', `${CANONICAL}x`],
    ])('JSON として正しくない（%s）', (_label, text) => {
      expect(importError(utf8(text))).toEqual({ kind: 'invalid-json' });
    });

    it('BOM は、3 バイトがそろっているときだけ取り除く（先頭の 2 バイトだけが同じものは、UTF-8 として正しくない）', () => {
      const body = utf8(CANONICAL);
      expect(importError(Uint8Array.from([0xEF, 0xBB, 0xBF, ...body]))).toBeUndefined();
      expect(importError(Uint8Array.from([0xEF, 0xBB, 0x20, ...body]))).toEqual({ kind: 'invalid-utf8' });
      expect(importError(Uint8Array.from([0xEF, 0x20, 0xBF, ...body]))).toEqual({ kind: 'invalid-utf8' });
      expect(importError(Uint8Array.from([0x20, 0xBB, 0xBF, ...body]))).toEqual({ kind: 'invalid-utf8' });
    });

    it('UTF-8 の検査は、JSON の検査より先', () => {
      expect(importError(Uint8Array.from([...utf8('not json '), 0xFF]))).toEqual({ kind: 'invalid-utf8' });
    });
  });

  describe('3: 最上位の形', () => {
    it.each([
      ['配列', '[]'],
      ['null', 'null'],
      ['数', '1'],
      ['文字列', '"lrexos-fs"'],
      ['真偽値', 'true'],
    ])('最上位がオブジェクトでない（%s）', (_label, text) => {
      expect(importError(utf8(text))).toEqual({ kind: 'invalid-root' });
    });

    it.each([
      ['空のオブジェクト', {}],
      ['`entries` が無い', { format: 'lrexos-fs', version: 1 }],
      ['`version` が無い', { format: 'lrexos-fs', entries: [] }],
      ['`format` が無い', { version: 1, entries: [] }],
      ['余計なキー', { format: 'lrexos-fs', version: 1, entries: [], comment: '' }],
      ['キーの名前が違う（3 つ）', { format: 'lrexos-fs', version: 1, files: [] }],
    ])('キーが、ちょうど 3 つでない（%s）', (_label, value) => {
      expect(importError(imageOf(value))).toEqual({ kind: 'invalid-root-keys' });
    });

    it('`__proto__` という名前のキーも、余計なキーに数える', () => {
      const text = '{"format": "lrexos-fs", "version": 1, "entries": [], "__proto__": {}}';
      expect(importError(utf8(text))).toEqual({ kind: 'invalid-root-keys' });
      expect(importError(utf8('{"format": "lrexos-fs", "version": 1, "__proto__": {"entries": []}}'))).toEqual({
        kind: 'invalid-root-keys',
      });
    });

    it.each([
      ['別の値', 'lrexos'],
      ['大文字', 'LREXOS-FS'],
      ['数', 1],
      ['null', null],
      ['配列', ['lrexos-fs']],
    ])('`format` が `"lrexos-fs"` でない（%s）', (_label, format) => {
      expect(importError(imageOf({ format, version: 1, entries: [] }))).toEqual({ kind: 'invalid-format' });
    });

    it.each([
      ['2', 2],
      ['0', 0],
      ['文字列の "1"', '1'],
      ['true', true],
      ['null', null],
      ['1.5', 1.5],
      ['配列の [1]', [1]],
    ])('`version` が、数値の 1 でない（%s）', (_label, version) => {
      expect(importError(imageOf({ format: 'lrexos-fs', version, entries: [] }))).toEqual({ kind: 'invalid-version' });
    });

    it('番号の中の順: オブジェクトか → キー → `format` → `version`', () => {
      expect(importError(imageOf({ format: 'x', version: 2, entries: null, extra: 1 }))).toEqual({
        kind: 'invalid-root-keys',
      });
      expect(importError(imageOf({ format: 'x', version: 2, entries: null }))).toEqual({ kind: 'invalid-format' });
      expect(importError(imageOf({ format: 'lrexos-fs', version: 2, entries: null }))).toEqual({
        kind: 'invalid-version',
      });
      expect(importError(imageOf({ format: 'lrexos-fs', version: 1, entries: null }))).toEqual({
        kind: 'invalid-entries',
      });
    });
  });

  describe('JSON.parse と同じ解釈（HP-13）', () => {
    const entries = '"entries": [{"path": "/dev", "type": "dir"}]';

    it('同じキーが複数あれば、最後の値を使う', () => {
      expect(importError(utf8(`{"format": "lrexos-fs", "version": 2, "version": 1, ${entries}}`))).toBeUndefined();
      expect(importError(utf8(`{"format": "lrexos-fs", "version": 1, "version": 2, ${entries}}`))).toEqual({
        kind: 'invalid-version',
      });
      const twice = '{"path": "/x", "path": "/dev", "type": "file", "type": "dir"}';
      expect(importError(utf8(`{"format": "lrexos-fs", "version": 1, "entries": [${twice}]}`))).toBeUndefined();
    });

    it.each([['1.0'], ['1e0'], ['1.00000000000000001'], ['10e-1'], ['0.1e1']])(
      '`version` の %s は、1 と等しい',
      (version) => {
        expect(importError(utf8(`{"format": "lrexos-fs", "version": ${version}, ${entries}}`))).toBeUndefined();
      },
    );
  });

  describe('4: エントリーの並び', () => {
    it.each([
      ['null', null],
      ['オブジェクト', {}],
      ['文字列', '[]'],
      ['数', 0],
    ])('`entries` が配列でない（%s）', (_label, entries) => {
      expect(importError(imageOf({ format: 'lrexos-fs', version: 1, entries }))).toEqual({ kind: 'invalid-entries' });
    });

    it('1,024 個は読み、1,025 個は断る（ほかの誤りがあっても、長さが先）', () => {
      const many = [dir('/dev'), ...Array.from({ length: 1023 }, (_, index) => file(`/f${index}`))];
      expect(importError(image(many))).toBeUndefined();
      expect(importError(image([...many, file('/over')]))).toEqual({ kind: 'too-many-entries' });
      expect(importError(image([...many, 42]))).toEqual({ kind: 'too-many-entries' });
    });
  });

  describe('5: 各エントリーの形', () => {
    it.each([
      ['null', null],
      ['配列', ['/dev', 'dir']],
      ['文字列', '/dev'],
      ['数', 1],
    ])('エントリーがオブジェクトでない（%s）', (_label, entry) => {
      expect(importError(image([dir('/dev'), entry]))).toEqual({ kind: 'invalid-entry', index: 1 });
    });

    it.each([
      ['"directory"', 'directory'],
      ['"DIR"', 'DIR'],
      ['"symlink"', 'symlink'],
      ['数', 2],
      ['null', null],
      ['配列', ['dir']],
    ])('`type` が `"file"`・`"dir"` でない（%s）', (_label, type) => {
      expect(importError(image([dir('/dev'), { path: '/x', type }]))).toEqual({
        kind: 'invalid-type',
        index: 1,
        path: '/x',
      });
    });

    it('`type` が無い', () => {
      expect(importError(image([{ path: '/x' }]))).toEqual({ kind: 'invalid-type', index: 0, path: '/x' });
      expect(importError(image([{}]))).toEqual({ kind: 'invalid-type', index: 0 });
    });

    it.each([
      ['ディレクトリに `content`', { path: '/x', type: 'dir', content: '' }],
      ['ファイルに `content` が無い', { path: '/x', type: 'file' }],
      ['ファイルに余計なキー', { path: '/x', type: 'file', content: '', mode: 0 }],
      ['ディレクトリに余計なキー', { path: '/x', type: 'dir', entries: [] }],
    ])('キーが、種類に合わない（%s）', (_label, entry) => {
      expect(importError(image([dir('/dev'), entry]))).toEqual({ kind: 'invalid-entry-keys', index: 1, path: '/x' });
    });

    it('`path` が無い（キーの誤り。パスの検査より先）', () => {
      expect(importError(image([{ type: 'dir' }]))).toEqual({ kind: 'invalid-entry-keys', index: 0 });
      expect(importError(image([{ type: 'file', content: '' }]))).toEqual({ kind: 'invalid-entry-keys', index: 0 });
    });

    it('番号の中の順: オブジェクトか → `type` → キー', () => {
      expect(importError(image([{ path: '/x', type: 'other', extra: 1 }]))).toMatchObject({ kind: 'invalid-type' });
    });
  });

  describe('6: パス', () => {
    it.each([
      ['数', 1],
      ['null', null],
      ['配列', ['/x']],
    ])('`path` が文字列でない（%s）', (_label, path) => {
      expect(importError(image([dir('/dev'), { path, type: 'dir' }]))).toEqual({ kind: 'invalid-path', index: 1 });
    });

    it.each([
      ['上位だけ', '{"path": "/a\\ud800", "type": "dir"}', '/a\uD800'],
      ['下位だけ', '{"path": "/\\udc00a", "type": "dir"}', '/\uDC00a'],
      ['順が逆', '{"path": "/\\udc00\\ud800", "type": "dir"}', '/\uDC00\uD800'],
    ])('孤立したサロゲート（%s。`\\u` のエスケープで書ける）', (_label, entry, path) => {
      const text = `{"format": "lrexos-fs", "version": 1, "entries": [{"path": "/dev", "type": "dir"}, ${entry}]}`;
      expect(importError(utf8(text))).toEqual({ kind: 'invalid-path', index: 1, path });
    });

    it('対になったサロゲートのエスケープは、正しい', () => {
      const text =
        '{"format": "lrexos-fs", "version": 1, "entries": [{"path": "/dev", "type": "dir"}, {"path": "/\\ud83d\\ude00", "type": "dir"}]}';
      expect(roundTrip(utf8(text))).toContain('{"path": "/😀", "type": "dir"}');
    });

    it.each([
      ['ルート（書かない）', '/', 'invalid-path'],
      ['空', '', 'invalid-path'],
      ['相対パス', 'home', 'invalid-path'],
      ['`//`', '/a//b', 'invalid-path'],
      ['`/` で終わる', '/home/', 'invalid-path'],
      ['`.`', '/a/.', 'invalid-path'],
      ['`..`', '/..', 'invalid-path'],
      ['制御文字', '/a\tb', 'invalid-path'],
      ['NUL', '/a\u0000', 'invalid-path'],
      ['DEL', '/a\u007F', 'invalid-path'],
      ['64 バイトの名前', `/${a(64)}`, 'name-too-long'],
      ['128 バイトのパス', `/${a(63)}/${a(63)}`, 'name-too-long'],
      ['22 文字の日本語（66 バイト）', `/${'あ'.repeat(22)}`, 'name-too-long'],
    ] as const)('正本 3.3 の規則に合わない（%s）', (_label, path, kind) => {
      expect(importError(image([dir('/dev'), { path, type: 'dir' }]))).toEqual({ kind, index: 1, path });
    });

    it('上限ちょうどのパス（63 バイトの名前、127 バイトのパス）は読む', () => {
      expect(importError(image([dir('/dev'), dir(`/${a(63)}`), file(`/${a(63)}/${a(62)}`)]))).toBeUndefined();
    });
  });

  describe('7: ファイルの内容', () => {
    it.each([
      ['数', 0],
      ['null', null],
      ['配列', []],
      ['オブジェクト', {}],
    ])('`content` が文字列でない（%s）', (_label, content) => {
      expect(importError(image([dir('/dev'), { path: '/x', type: 'file', content }]))).toEqual({
        kind: 'invalid-content',
        index: 1,
        path: '/x',
      });
    });

    it.each([
      ['長さが 4 の倍数でない', 'Zg'],
      ['使わないビットが 0 でない', 'Zh=='],
      ['URL 用の文字', 'Zm9-'],
      ['改行入り', 'Zm9v\nZm9v'],
      ['空白', ' '],
      ['途中の `=`', 'Zg==Zg=='],
      ['base64 でない文字', '日本語!'],
    ])('正規の base64 でない（%s）', (_label, content) => {
      expect(importError(image([dir('/dev'), { path: '/x', type: 'file', content }]))).toEqual({
        kind: 'invalid-content',
        index: 1,
        path: '/x',
      });
    });

    it('1 MiB ちょうどのファイルは読み、1 バイト超えると断る', () => {
      expect(importError(image([dir('/dev'), file('/big', new Uint8Array(MIB))]))).toBeUndefined();
      expect(importError(image([dir('/dev'), file('/big', new Uint8Array(MIB + 1))]))).toEqual({
        kind: 'file-too-large',
        index: 1,
        path: '/big',
      });
    });
  });

  describe('8〜10: 重なり、親、深さ、合計', () => {
    it('8: 同じパスのエントリーがある（後ろのほうを知らせる。種類が違っても）', () => {
      expect(importError(image([dir('/dev'), file('/x'), dir('/y'), file('/x')]))).toEqual({
        kind: 'duplicate-path',
        index: 3,
        path: '/x',
      });
      expect(importError(image([dir('/dev'), file('/x'), dir('/x')]))).toEqual({
        kind: 'duplicate-path',
        index: 2,
        path: '/x',
      });
    });

    it('8: エスケープの違いだけの、同じパスも、重なり', () => {
      const text =
        '{"format": "lrexos-fs", "version": 1, "entries": [{"path": "/dev", "type": "dir"}, {"path": "/a", "type": "dir"}, {"path": "/\\u0061", "type": "dir"}]}';
      expect(importError(utf8(text))).toEqual({ kind: 'duplicate-path', index: 2, path: '/a' });
    });

    it('8: 大文字と小文字の違い、正規化の違いは、別のパス（HP-02）', () => {
      expect(importError(image([dir('/dev'), dir('/a'), dir('/A'), file('/\u304C'), file('/\u304B\u3099')]))).toBeUndefined();
    });

    it('9: 親が、ルートでも、ディレクトリのエントリーでもない', () => {
      expect(importError(image([dir('/dev'), file('/home/readme.txt')]))).toEqual({
        kind: 'missing-parent',
        index: 1,
        path: '/home/readme.txt',
      });
      // 親が、ファイルのエントリー。
      expect(importError(image([dir('/dev'), file('/home'), file('/home/readme.txt')]))).toEqual({
        kind: 'missing-parent',
        index: 2,
        path: '/home/readme.txt',
      });
      // 祖父はあるが、親が無い。
      expect(importError(image([dir('/dev'), dir('/a'), dir('/a/b/c')]))).toEqual({
        kind: 'missing-parent',
        index: 2,
        path: '/a/b/c',
      });
    });

    it('9: 親が、後ろに書いてあっても、よい（並びの順は検査しない）', () => {
      expect(importError(image([file('/a/b/c'), dir('/a/b'), dir('/dev'), dir('/a')]))).toBeUndefined();
    });

    /** 深さ `depth` までの、入れ子のディレクトリ（`/d`・`/d/d`・…）。 */
    const nested = (depth: number): Entry[] =>
      Array.from({ length: depth }, (_, index) => dir('/d'.repeat(index + 1)));

    it('10: ディレクトリの深さは 16 まで。深さ 16 のディレクトリの中にも、ファイルは置ける', () => {
      expect(importError(image([dir('/dev'), ...nested(16), file(`${'/d'.repeat(16)}/file`)]))).toBeUndefined();
      expect(importError(image([dir('/dev'), ...nested(17)]))).toEqual({
        kind: 'too-deep',
        index: 17,
        path: '/d'.repeat(17),
      });
    });

    it('10: ファイルの大きさの合計は 4 MiB まで', () => {
      const four = Array.from({ length: 4 }, (_, index) => file(`/f${index}`, new Uint8Array(MIB)));
      expect(importError(image([dir('/dev'), ...four, file('/empty')]))).toBeUndefined();
      expect(importError(image([dir('/dev'), ...four, file('/one', 'x')]))).toEqual({ kind: 'no-space' });
    });
  });

  describe('11: 予約のディレクトリ（LrexOS の約束。正本 3.5、DEV-01）', () => {
    it('`/dev` が、ディレクトリのエントリーとして無い', () => {
      expect(importError(image([]))).toEqual({ kind: 'reserved-missing', path: '/dev' });
      expect(importError(image([dir('/home')]))).toEqual({ kind: 'reserved-missing', path: '/dev' });
      expect(importError(image([file('/dev')]))).toEqual({ kind: 'reserved-missing', path: '/dev' });
    });

    it('`/dev` の中に、エントリーがある', () => {
      expect(importError(image([dir('/dev'), file('/dev/tty')]))).toEqual({
        kind: 'reserved-not-empty',
        index: 1,
        path: '/dev/tty',
      });
      expect(importError(image([dir('/dev/pts'), dir('/dev')]))).toEqual({
        kind: 'reserved-not-empty',
        index: 0,
        path: '/dev/pts',
      });
    });

    it('予約のディレクトリが無い設定では、何も確かめない（空のイメージも読める）', () => {
      expect(importError(image([]), { reservedDirectories: [] })).toBeUndefined();
      expect(importError(image([dir('/dev'), file('/dev/tty')]), { reservedDirectories: [] })).toBeUndefined();
    });

    it('深い場所の予約のディレクトリと、複数の予約のディレクトリ', () => {
      const options = { reservedDirectories: ['/dev', '/sys/class'] };
      expect(importError(image([dir('/dev'), dir('/sys'), dir('/sys/class')]), options)).toBeUndefined();
      expect(importError(image([dir('/dev'), dir('/sys')]), options)).toEqual({
        kind: 'reserved-missing',
        path: '/sys/class',
      });
      expect(importError(image([dir('/dev'), dir('/sys'), dir('/sys/class'), file('/sys/class/x')]), options)).toEqual({
        kind: 'reserved-not-empty',
        index: 3,
        path: '/sys/class/x',
      });
    });
  });

  describe('11 の中の順（あるか → 中にエントリーが無いか。どちらも、決まった順に当てる。Codex H2-M02）', () => {
    const options = { reservedDirectories: ['/dev', '/sys'] };

    it('「中にエントリーが無いか」は、エントリーの並びの順（予約のディレクトリの設定の順ではない）', () => {
      expect(importError(image([dir('/sys/x'), dir('/dev/x'), dir('/sys'), dir('/dev')]), options)).toEqual({
        kind: 'reserved-not-empty',
        index: 0,
        path: '/sys/x',
      });
      expect(importError(image([dir('/dev/x'), dir('/sys/x'), dir('/sys'), dir('/dev')]), options)).toEqual({
        kind: 'reserved-not-empty',
        index: 0,
        path: '/dev/x',
      });
    });

    it('「あるか」は、「中にエントリーが無いか」より先（設定の順に、無いものを返す）', () => {
      expect(importError(image([dir('/sys'), dir('/sys/x')]), options)).toEqual({
        kind: 'reserved-missing',
        path: '/dev',
      });
      expect(importError(image([dir('/dev'), dir('/dev/x')]), options)).toEqual({
        kind: 'reserved-missing',
        path: '/sys',
      });
      expect(importError(image([]), options)).toEqual({ kind: 'reserved-missing', path: '/dev' });
    });
  });

  describe('検査の当て方（番号 1 つを、すべてのエントリーに当ててから、次の番号へ。要件 ERR-05）', () => {
    it('正本の例: 1 つ目の `content` が正規でなく（7）、2 つ目がオブジェクトでない（5）→ 5 の誤り', () => {
      expect(importError(image([{ path: '/x', type: 'file', content: 'Zh==' }, null]))).toEqual({
        kind: 'invalid-entry',
        index: 1,
      });
    });

    it.each([
      ['5（キー）は、6（前のエントリーのパス）より先', [dir('relative'), { path: '/x', type: 'dir', extra: 1 }], 'invalid-entry-keys', 1],
      ['6 は、7（前のエントリーの内容）より先', [{ path: '/x', type: 'file', content: '!' }, dir('relative')], 'invalid-path', 1],
      ['7 は、8（前のエントリーの重なり）より先', [dir('/x'), dir('/x'), { path: '/y', type: 'file', content: '!' }], 'invalid-content', 2],
      ['8 は、9（前のエントリーの親）より先', [file('/none/x'), dir('/y'), dir('/y')], 'duplicate-path', 2],
      ['9 は、10（深さ）より先', [...Array.from({ length: 17 }, (_, index) => dir('/d'.repeat(index + 1))), file('/none/x')], 'missing-parent', 17],
      ['10 は、11（予約）より先', Array.from({ length: 17 }, (_, index) => dir('/d'.repeat(index + 1))), 'too-deep', 16],
      ['同じ番号の中は、並びの順（1 つ目の誤り）', [dir('a'), dir('b')], 'invalid-path', 0],
    ] as const)('%s', (_label, entries, kind, index) => {
      expect(importError(image(entries))).toMatchObject({ kind, index });
    });

    it('10 の中は、深さ → 合計', () => {
      const deep = Array.from({ length: 17 }, (_, index) => dir('/d'.repeat(index + 1)));
      const large = Array.from({ length: 5 }, (_, index) => file(`/f${index}`, new Uint8Array(MIB)));
      expect(importError(image([...large, ...deep]))).toMatchObject({ kind: 'too-deep', index: 21 });
      expect(importError(image([...large, dir('/home')]))).toEqual({ kind: 'no-space' });
    });

    it('4（長さ）は、5 より先。3 は、4 より先', () => {
      const many = Array.from({ length: 1025 }, () => null);
      expect(importError(image(many))).toEqual({ kind: 'too-many-entries' });
      expect(importError(imageOf({ format: 'lrexos-fs', version: 2, entries: many }))).toEqual({
        kind: 'invalid-version',
      });
    });
  });

  it('読んだ後の FS は、エントリーの並びによらず、同じ', () => {
    const entries = [dir('/dev'), dir('/a'), dir('/a/b'), file('/a/b/c', 'c'), file('/a/x', 'x'), file('/z', 'z')];
    const forward = roundTrip(image(entries));
    expect(roundTrip(image([...entries].reverse()))).toBe(forward);
    expect(roundTrip(image([entries[3]!, entries[5]!, entries[0]!, entries[2]!, entries[4]!, entries[1]!]))).toBe(forward);
  });
});

describe('parseFsImage', () => {
  it('エントリーを、パスの UTF-8 のバイト順に並べて返す（親が、子より先に並ぶ）', () => {
    const parsed = parseFsImage(image([file('/a/b', 'x'), file('/a-b'), dir('/a'), dir('/dev')]), ['/dev']);
    expect(parsed.ok && parsed.entries.map(({ path, kind }) => `${path.text}:${kind}`)).toEqual([
      '/a:directory',
      '/a-b:file',
      '/a/b:file',
      '/dev:directory',
    ]);
    expect(parsed.ok && parsed.entries[2]!.content).toEqual(utf8('x'));
    expect(parsed.ok && parsed.entries[0]!.content).toBeUndefined();
  });
});

describe('取り込んだ FS', () => {
  function imported(entries: readonly unknown[]): HostFs {
    const fs = createHostFs(LREXOS);
    expect(fs.importImage(image(entries))).toEqual({ ok: true });
    return fs;
  }

  it('一覧と中身が、イメージのとおり', () => {
    const fs = imported([dir('/dev'), dir('/home'), file('/home/readme.txt', 'Welcome to LrexOS.\n'), dir('/bin')]);
    expect(valueOf(fs.list('/'))).toEqual([
      { name: 'bin', kind: 'directory', size: 0 },
      { name: 'dev', kind: 'directory', size: 0 },
      { name: 'home', kind: 'directory', size: 0 },
    ]);
    expect(textOf(valueOf(fs.readFile('/home/readme.txt')))).toBe('Welcome to LrexOS.\n');
  });

  it('取り込んだ木でも、深さの上限は、ディレクトリの深さで数える', () => {
    const fs = imported([dir('/dev'), ...Array.from({ length: 16 }, (_, index) => dir('/d'.repeat(index + 1)))]);
    const guest = fs.connect({ assertHostChange: () => undefined, replaced: () => undefined });
    expect(guest.mkdir(utf8(`${'/d'.repeat(16)}/x`))).toEqual({ ok: false, error: 28 });
    expect(guest.mkdir(utf8(`${'/d'.repeat(15)}/x`))).toEqual({ ok: true, value: undefined });
  });
});
