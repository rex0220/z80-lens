import { describe, expect, it } from 'vitest';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import { TINY_BASIC } from '../../src/roms/basic';
import { en } from '../../src/ui/i18n/en';
import { ja } from '../../src/ui/i18n/ja';
import {
  MAX_CODE_LENGTH,
  MAX_SOURCE_BYTES,
  SHARE_CODE_VERSION,
  buildShareUrl,
  decodeSharedSource,
  encodeSharedSource,
  planHashChange,
  planStartup,
  readLimited,
  readShareParams,
  SOURCE_IN_EDITOR_NOTICE,
  startupNoticeOf,
} from '../../src/ui/url-share';
import type { DecodeResult, ShareParams, StartupPreset } from '../../src/ui/url-share';

// URL でのソースの受け渡し（docs/architecture.md S1-4）。Node.js の標準の API で走らせる。

// ---------------------------------------------------------------------------
// 道具: 符号化を通さずに `code` を作る（上限を越えるものや、壊れたものを作るため）
// ---------------------------------------------------------------------------

async function deflateRaw(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

async function rawCode(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return `1.${base64Url(await deflateRaw(bytes))}`;
}

async function encodeOk(source: string): Promise<string> {
  const result = await encodeSharedSource(source);
  if (!result.ok) {
    throw new Error(`encode failed: ${result.reason}`);
  }
  return result.code;
}

/**
 * 決まった種から作る、16 ビットの疑似乱数の列（テストの結果を毎回同じにする）。
 * 線形合同法の下位のビットは周期が短い（よく縮んでしまう）ので、上位の 16 ビットを使う。
 */
function pseudoRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state >>> 16;
  };
}

/** UTF-8 でちょうど `byteLength` バイトになる、圧縮の効きにくいソース（2 バイトの文字と ASCII）。 */
function incompressibleSource(byteLength: number): string {
  const next = pseudoRandom(12_345);
  let text = '';
  let bytes = 0;
  while (byteLength - bytes >= 2) {
    text += String.fromCharCode(0x80 + (next() % 0x780));
    bytes += 2;
  }
  if (bytes < byteLength) {
    text += String.fromCharCode(0x21 + (next() % 0x5e));
  }
  return text;
}

const utf8Length = (text: string): number => new TextEncoder().encode(text).length;

// ---------------------------------------------------------------------------
// 上限
// ---------------------------------------------------------------------------

describe('上限', () => {
  it('ソースの上限は 256 KiB（262,144 バイト）', () => {
    expect(MAX_SOURCE_BYTES).toBe(262_144);
  });

  it('警告の文の上限（256 KiB）が、実際の上限と同じ', () => {
    const limit = `${MAX_SOURCE_BYTES / 1024} KiB`;
    expect(en.urlNotice.codeTooLarge).toContain(limit);
    expect(ja.urlNotice.codeTooLarge).toContain(limit);
  });

  it('code の長さの上限は、上限ちょうどの圧縮の効かないバイト列から作った code より長い', async () => {
    // ソースは UTF-8 の文字列なので、実際にはここまで圧縮が効かないことは無い（いちばん厳しい場合）。
    const next = pseudoRandom(7);
    const bytes = new Uint8Array(MAX_SOURCE_BYTES).map(() => next() & 0xff);
    const code = await rawCode(bytes);
    expect(code.length).toBeGreaterThan(MAX_SOURCE_BYTES * (4 / 3));
    expect(code.length).toBeLessThanOrEqual(MAX_CODE_LENGTH);
  });
});

// ---------------------------------------------------------------------------
// 符号化と復号の往復
// ---------------------------------------------------------------------------

describe('符号化と復号の往復', () => {
  it.each([
    ['空', ''],
    ['ASCII のソース', '        LD   A,0x01\n        HALT\n'],
    ['日本語と絵文字（サロゲートペア）', '; こんにちは 🎉\n        NOP\n'],
    ['CRLF の改行', 'NOP\r\nHALT\r\n'],
    ['先頭の BOM', '﻿; BOM\nNOP\n'],
    ['NUL とタブ', 'a\u0000b\tc'],
  ])('%s', async (_name, source) => {
    const code = await encodeOk(source);
    expect(await decodeSharedSource(code)).toEqual({ ok: true, source });
  });

  it.each(PRESET_PROGRAMS.map((preset) => [preset.id, preset.source] as const))(
    'プリセット %s',
    async (_id, source) => {
      const code = await encodeOk(source);
      expect(await decodeSharedSource(code)).toEqual({ ok: true, source });
    },
  );

  it('code の形: `1.` + Base64URL（`=` なし）', async () => {
    const code = await encodeOk(TINY_BASIC.source);
    expect(code.startsWith(`${SHARE_CODE_VERSION}.`)).toBe(true);
    expect(code).toMatch(/^1\.[A-Za-z0-9_-]+$/);
    // BASIC はよく縮む（設計の前に測ったときは 26,658 文字）。
    expect(code.length).toBeLessThan(30_000);
  });

  it('上限ちょうどのソースは往復できる（ASCII）', async () => {
    const source = 'A'.repeat(MAX_SOURCE_BYTES);
    expect(await decodeSharedSource(await encodeOk(source))).toEqual({ ok: true, source });
  });

  it('上限ちょうどのソースは往復できる（3 バイトの文字を含む）', async () => {
    const source = `${'あ'.repeat(Math.floor(MAX_SOURCE_BYTES / 3))}A`;
    expect(utf8Length(source)).toBe(MAX_SOURCE_BYTES);
    expect(await decodeSharedSource(await encodeOk(source))).toEqual({ ok: true, source });
  });

  it('上限ちょうどの、圧縮の効きにくいソースも往復でき、code は長さの上限に収まる', async () => {
    const source = incompressibleSource(MAX_SOURCE_BYTES);
    expect(utf8Length(source)).toBe(MAX_SOURCE_BYTES);
    const code = await encodeOk(source);
    // 2 バイトの文字の中身は 11 ビットなので、圧縮しても元の 7 割ほどにしかならない。
    expect(code.length).toBeGreaterThan(MAX_SOURCE_BYTES * 0.6 * (4 / 3));
    expect(code.length).toBeLessThanOrEqual(MAX_CODE_LENGTH);
    expect(await decodeSharedSource(code)).toEqual({ ok: true, source });
  });

  it('上限を 1 バイト越えるソースは、code を作らない', async () => {
    expect(await encodeSharedSource('A'.repeat(MAX_SOURCE_BYTES + 1))).toEqual({
      ok: false,
      reason: 'codeTooLarge',
    });
  });

  it('上限は、文字の数ではなく UTF-8 のバイト数で数える', async () => {
    // 文字の数は上限の 1/3 だが、UTF-8 では 2 バイト越える。
    const source = 'あ'.repeat(Math.floor(MAX_SOURCE_BYTES / 3) + 1);
    expect(source.length).toBeLessThan(MAX_SOURCE_BYTES);
    expect(await encodeSharedSource(source)).toEqual({ ok: false, reason: 'codeTooLarge' });
  });
});

// ---------------------------------------------------------------------------
// 壊れた入力
// ---------------------------------------------------------------------------

describe('壊れた入力は、例外を投げずに理由を返す', () => {
  const EMPTY = '1.AwA'; // 空のソース（deflate-raw の `03 00`）

  it('道具の確認: EMPTY は空のソース', async () => {
    expect(await decodeSharedSource(EMPTY)).toEqual({ ok: true, source: '' });
  });

  it.each([
    ['空の文字列', ''],
    ['区切りが無い', 'AwA'],
    ['版が空', '.AwA'],
    ['版が数字でない', 'v1.AwA'],
    ['版に数字でない文字が混じる', '1a.AwA'],
    ['中身が空', '1.'],
    ['`=` を付けた', '1.AwA='],
    ['Base64 の `+`', '1.Aw+A'],
    ['Base64 の `/`', '1.Aw/A'],
    ['空白が混じる', '1.A wA'],
    ['%XX のまま', '1.Aw%41'],
    ['余りが 1 文字になる長さ', '1.AwAAA'],
  ])('%s → codeInvalid', async (_name, code) => {
    expect(await decodeSharedSource(code)).toEqual({ ok: false, reason: 'codeInvalid' });
  });

  it.each([
    ['版 2', '2.AwA'],
    ['版 10', '10.AwA'],
    ['版 0', '0.AwA'],
  ])('%s → codeUnsupportedVersion', async (_name, code) => {
    expect(await decodeSharedSource(code)).toEqual({ ok: false, reason: 'codeUnsupportedVersion' });
  });

  it('deflate でない', async () => {
    const code = `1.${base64Url(new Uint8Array([0xff, 0xff, 0xff, 0xff]))}`;
    expect(await decodeSharedSource(code)).toEqual({ ok: false, reason: 'codeInvalid' });
  });

  it('途中で切れている（Base64URL としては正しい長さ）', async () => {
    const code = await encodeOk(TINY_BASIC.source);
    const cut = code.slice(0, code.length - 400);
    expect((cut.length - 2) % 4).not.toBe(1);
    expect(await decodeSharedSource(cut)).toEqual({ ok: false, reason: 'codeInvalid' });
  });

  it('deflate の終わりの後ろに、余分なバイトがある', async () => {
    const compressed = await deflateRaw(new TextEncoder().encode('NOP\n'));
    const code = `1.${base64Url(new Uint8Array([...compressed, 0x01, 0x02, 0x03]))}`;
    expect(await decodeSharedSource(code)).toEqual({ ok: false, reason: 'codeInvalid' });
  });

  it.each([
    ['続きの無い先頭のバイト', [0xc3, 0x28]],
    ['ゆるされない冗長な形', [0xc0, 0xaf]],
    ['サロゲートの符号', [0xed, 0xa0, 0x80]],
    ['途中で切れた 3 バイトの文字', [0x41, 0xe3, 0x81]],
  ])('UTF-8 でない（%s）', async (_name, bytes) => {
    const code = await rawCode(new Uint8Array(bytes));
    expect(await decodeSharedSource(code)).toEqual({ ok: false, reason: 'codeInvalid' });
  });

  it('展開すると上限ちょうど → 読める', async () => {
    const code = await rawCode(new Uint8Array(MAX_SOURCE_BYTES).fill(0x41));
    expect(await decodeSharedSource(code)).toEqual({ ok: true, source: 'A'.repeat(MAX_SOURCE_BYTES) });
  });

  it('展開すると上限を 1 バイト越える → codeTooLarge', async () => {
    const code = await rawCode(new Uint8Array(MAX_SOURCE_BYTES + 1).fill(0x41));
    expect(code.length).toBeLessThan(1_000);
    expect(await decodeSharedSource(code)).toEqual({ ok: false, reason: 'codeTooLarge' });
  });

  it('小さな code から 16 MiB が出てくる → codeTooLarge', async () => {
    const code = await rawCode(new Uint8Array(16 * 1024 * 1024));
    expect(code.length).toBeLessThan(30_000);
    expect(await decodeSharedSource(code)).toEqual({ ok: false, reason: 'codeTooLarge' });
  });

  it('長さの上限を越える code は、展開する前に断る（codeTooLarge）', async () => {
    const tooLong = `1.${'A'.repeat(MAX_CODE_LENGTH - 1)}`;
    expect(tooLong.length).toBe(MAX_CODE_LENGTH + 1);
    expect(await decodeSharedSource(tooLong)).toEqual({ ok: false, reason: 'codeTooLarge' });
  });

  it('長さの上限ちょうどの code は、展開まで進む（中身が壊れていれば codeInvalid）', async () => {
    const atLimit = `1.${'A'.repeat(MAX_CODE_LENGTH - 2)}`;
    expect(atLimit.length).toBe(MAX_CODE_LENGTH);
    expect(await decodeSharedSource(atLimit)).toEqual({ ok: false, reason: 'codeInvalid' });
  });

  it('版の確かめは、長さの確かめより先（別の版の長い code は codeUnsupportedVersion）', async () => {
    const otherVersion = `2.${'A'.repeat(MAX_CODE_LENGTH)}`;
    expect(await decodeSharedSource(otherVersion)).toEqual({ ok: false, reason: 'codeUnsupportedVersion' });
  });
});

// ---------------------------------------------------------------------------
// 上限まで読む
// ---------------------------------------------------------------------------

/** `chunkSize` バイトずつ、`chunks` 回（Infinity なら終わりなく）出すストリーム。読まれた回数と取り消しを記録する。 */
function countingStream(chunkSize: number, chunks: number) {
  const record = { pulls: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (record.pulls >= chunks) {
          controller.close();
          return;
        }
        record.pulls += 1;
        controller.enqueue(new Uint8Array(chunkSize).fill(record.pulls & 0xff));
      },
      cancel() {
        record.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, record };
}

describe('readLimited', () => {
  it('上限ちょうどまでは読める（つないだバイト列を返す）', async () => {
    const { stream, record } = countingStream(1_000, 3);
    const result = await readLimited(stream, 3_000);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bytes.length).toBe(3_000);
      expect([result.bytes[0], result.bytes[1_000], result.bytes[2_999]]).toEqual([1, 2, 3]);
    }
    expect(record.cancelled).toBe(false);
    // 読み終えたら、ストリームの鍵を外す。
    expect(stream.locked).toBe(false);
  });

  it('上限を越えたら、そこで読むのをやめて取り消す（終わりの無いストリームでも返る）', async () => {
    const { stream, record } = countingStream(1_000, Number.POSITIVE_INFINITY);
    expect(await readLimited(stream, 2_500)).toEqual({ ok: false });
    expect(record.pulls).toBe(3);
    expect(record.cancelled).toBe(true);
    expect(stream.locked).toBe(false);
  });

  it('1 バイト越えでも断る', async () => {
    const { stream } = countingStream(1_000, 3);
    expect(await readLimited(stream, 2_999)).toEqual({ ok: false });
  });

  it('ストリームのエラーは、そのまま投げる', async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('broken'));
      },
    });
    await expect(readLimited(stream, 10)).rejects.toThrow('broken');
    expect(stream.locked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// URL から受け取るもの
// ---------------------------------------------------------------------------

describe('readShareParams', () => {
  const read = (href: string): ShareParams => readShareParams(new URL(href));

  it.each<[string, string, ShareParams]>([
    ['何も無い', 'https://example.test/z80-lens/', { code: undefined, sample: undefined }],
    ['#code=', 'https://example.test/#code=1.AwA', { code: '1.AwA', sample: undefined }],
    ['?code=', 'https://example.test/?code=1.AwA', { code: '1.AwA', sample: undefined }],
    ['両方あれば # のほう', 'https://example.test/?code=1.QUERY#code=1.HASH', { code: '1.HASH', sample: undefined }],
    ['# にほかの名前だけ', 'https://example.test/?code=1.QUERY#top', { code: '1.QUERY', sample: undefined }],
    ['# の中のほかの名前と並ぶ', 'https://example.test/#x=1&code=1.AwA', { code: '1.AwA', sample: undefined }],
    ['?sample=', 'https://example.test/?sample=tiny-basic', { code: undefined, sample: 'tiny-basic' }],
    ['# の sample は読まない', 'https://example.test/#sample=tiny-basic', { code: undefined, sample: undefined }],
    ['空の値も、あるものとして読む', 'https://example.test/?sample=&code=', { code: '', sample: '' }],
    ['%XX はほどく', 'https://example.test/?sample=led%2Dcounter', { code: undefined, sample: 'led-counter' }],
    [
      'lang などと並ぶ',
      'https://example.test/?lang=en&sample=uart-echo&x=1#code=1.AwA',
      { code: '1.AwA', sample: 'uart-echo' },
    ],
  ])('%s', (_name, href, expected) => {
    expect(read(href)).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
// 起動のときに開くもの
// ---------------------------------------------------------------------------

const PRESETS: readonly StartupPreset[] = [
  { id: 'first', title: { en: 'First', ja: '最初' }, source: '; First\n' },
  { id: 'second', title: { en: 'Second', ja: '2 番目' }, source: '; Second\n', recommendedSpeedId: '4mhz' },
];

/** `ok:` で始まれば、その後ろをソースとして返す偽の復号。ほかは、その文字列を理由として返す。 */
async function fakeDecode(code: string): Promise<DecodeResult> {
  if (code.startsWith('ok:')) {
    return { ok: true, source: code.slice(3) };
  }
  return { ok: false, reason: code as Exclude<DecodeResult, { ok: true }>['reason'] };
}

describe('planStartup', () => {
  const plan = (params: Partial<ShareParams>, presets = PRESETS) =>
    planStartup({ code: undefined, sample: undefined, ...params }, presets, fakeDecode);

  it('何も無ければ、一覧の最初（警告なし）', async () => {
    expect(await plan({})).toEqual({ open: { kind: 'preset', preset: PRESETS[0] }, warnings: [] });
  });

  it('sample があれば、そのプログラム', async () => {
    expect(await plan({ sample: 'second' })).toEqual({ open: { kind: 'preset', preset: PRESETS[1] }, warnings: [] });
  });

  it('code があれば、sample より優先する', async () => {
    expect(await plan({ code: 'ok:NOP', sample: 'second' })).toEqual({
      open: { kind: 'code', source: 'NOP' },
      warnings: [],
    });
  });

  it('code が読めれば、無い sample でも警告しない（sample は見ない）', async () => {
    expect(await plan({ code: 'ok:', sample: 'missing' })).toEqual({ open: { kind: 'code', source: '' }, warnings: [] });
  });

  it('code が読めなければ、警告を残して sample へ', async () => {
    expect(await plan({ code: 'codeInvalid', sample: 'second' })).toEqual({
      open: { kind: 'preset', preset: PRESETS[1] },
      warnings: ['codeInvalid'],
    });
  });

  it('code も sample もだめなら、両方の警告を起きた順に残して、一覧の最初', async () => {
    expect(await plan({ code: 'codeUnsupportedVersion', sample: 'missing' })).toEqual({
      open: { kind: 'preset', preset: PRESETS[0] },
      warnings: ['codeUnsupportedVersion', 'unknownSample'],
    });
  });

  it('無い sample は、警告を残して一覧の最初', async () => {
    expect(await plan({ sample: 'missing' })).toEqual({
      open: { kind: 'preset', preset: PRESETS[0] },
      warnings: ['unknownSample'],
    });
  });

  it.each(['', 'FIRST', ' first', 'first '])('sample の id は、そのまま比べる（%j は無い id）', async (sample) => {
    expect((await plan({ sample })).warnings).toEqual(['unknownSample']);
  });

  it('一覧が空なら、何も開かない', async () => {
    expect(await plan({ sample: 'first' }, [])).toEqual({ open: undefined, warnings: ['unknownSample'] });
  });

  it('既定では、本物の復号を使う', async () => {
    const code = await encodeOk('; shared\nNOP\n');
    const params = { code, sample: undefined };
    expect(await planStartup(params, PRESETS)).toEqual({ open: { kind: 'code', source: '; shared\nNOP\n' }, warnings: [] });
    expect(await planStartup({ code: `${code.slice(0, -4)}`, sample: undefined }, PRESETS)).toEqual({
      open: { kind: 'preset', preset: PRESETS[0] },
      warnings: ['codeInvalid'],
    });
  });

  it('本物のプリセットの id で開ける', async () => {
    for (const preset of PRESET_PROGRAMS) {
      expect(await planStartup({ code: undefined, sample: preset.id }, PRESET_PROGRAMS)).toEqual({
        open: { kind: 'preset', preset },
        warnings: [],
      });
    }
  });
});

describe('startupNoticeOf', () => {
  it('サンプルを開いて警告が無ければ、帯を出さない', () => {
    expect(startupNoticeOf({ open: { kind: 'preset', preset: PRESETS[1]! }, warnings: [] })).toBeUndefined();
    expect(startupNoticeOf({ open: undefined, warnings: [] })).toBeUndefined();
  });

  it('code のソースを入れたら、「Assemble を押すと載る」帯（空のソースも）', () => {
    expect(startupNoticeOf({ open: { kind: 'code', source: '' }, warnings: [] })).toBe(SOURCE_IN_EDITOR_NOTICE);
    expect(startupNoticeOf({ open: { kind: 'code', source: 'NOP\n' }, warnings: [] })).toEqual({
      kind: 'sourceInEditor',
    });
    expect(Object.isFrozen(SOURCE_IN_EDITOR_NOTICE)).toBe(true);
  });

  it('警告と、代わりに開いたプログラムの表示名', () => {
    expect(startupNoticeOf({ open: { kind: 'preset', preset: PRESETS[1]! }, warnings: ['codeTooLarge'] })).toEqual({
      kind: 'warning',
      warnings: ['codeTooLarge'],
      fallbackTitle: { en: 'Second', ja: '2 番目' },
    });
  });

  it('何も開かなかったときは、表示名なし', () => {
    expect(startupNoticeOf({ open: undefined, warnings: ['unknownSample'] })).toEqual({
      kind: 'warning',
      warnings: ['unknownSample'],
      fallbackTitle: undefined,
    });
  });
});

// ---------------------------------------------------------------------------
// 共有の URL
// ---------------------------------------------------------------------------

describe('buildShareUrl', () => {
  const BASE = 'https://example.test/z80-lens/';

  async function codeSourceOf(url: string): Promise<string> {
    const params = readShareParams(new URL(url));
    expect(params.sample).toBeUndefined();
    const decoded = await decodeSharedSource(params.code ?? '');
    if (!decoded.ok) {
      throw new Error(decoded.reason);
    }
    return decoded.source;
  }

  it.each(PRESET_PROGRAMS.map((preset) => [preset.id, preset] as const))(
    '手を加えていない %s は ?sample=',
    async (id, preset) => {
      expect(await buildShareUrl(BASE, preset.source, PRESET_PROGRAMS)).toEqual({
        ok: true,
        kind: 'sample',
        url: `${BASE}?sample=${id}`,
      });
    },
  );

  it.each([
    ['1 文字足したサンプル', `${PRESET_PROGRAMS[0]!.source} `],
    ['自分で書いたソース', '; mine\nNOP\n'],
    ['空のソース', ''],
    ['日本語のコメント', '; メモ\nHALT\n'],
  ])('%s は #code=（ほどくと同じソース）', async (_name, source) => {
    const result = await buildShareUrl(BASE, source, PRESET_PROGRAMS);
    expect(result.ok && result.kind).toBe('code');
    if (result.ok) {
      expect(result.url.startsWith(`${BASE}#code=1.`)).toBe(true);
      expect(await codeSourceOf(result.url)).toBe(source);
    }
  });

  it('lang は付けない（受け取った人の言語で開く）。ページの場所（パス）はそのまま', async () => {
    for (const source of [PRESET_PROGRAMS[0]!.source, 'NOP']) {
      const result = await buildShareUrl(BASE, source, PRESET_PROGRAMS);
      if (!result.ok) {
        throw new Error(result.reason);
      }
      const url = new URL(result.url);
      expect(url.searchParams.has('lang')).toBe(false);
      expect(url.pathname).toBe('/z80-lens/');
      expect(url.origin).toBe('https://example.test');
    }
  });

  it('一覧に無ければ、サンプルと同じソースでも #code=', async () => {
    const result = await buildShareUrl(BASE, PRESET_PROGRAMS[0]!.source, []);
    expect(result.ok && result.kind).toBe('code');
  });

  it('上限を越えるソースは作らない', async () => {
    expect(await buildShareUrl(BASE, 'A'.repeat(MAX_SOURCE_BYTES + 1), PRESET_PROGRAMS)).toEqual({
      ok: false,
      reason: 'codeTooLarge',
    });
  });

  it('符号化が例外を出したら shareFailed（圧縮の機能が無いブラウザーなど）', async () => {
    const throwing = (): Promise<never> => Promise.reject(new ReferenceError('CompressionStream is not defined'));
    expect(await buildShareUrl(BASE, 'NOP', PRESET_PROGRAMS, throwing)).toEqual({ ok: false, reason: 'shareFailed' });
  });

  it('サンプルなら、符号化を呼ばない', async () => {
    const throwing = (): Promise<never> => Promise.reject(new Error('must not be called'));
    const result = await buildShareUrl(BASE, PRESET_PROGRAMS[1]!.source, PRESET_PROGRAMS, throwing);
    expect(result.ok && result.kind).toBe('sample');
  });
});

// ---------------------------------------------------------------------------
// 開いた後に `#` の後ろが変わったとき
// ---------------------------------------------------------------------------

describe('planHashChange', () => {
  const BASE = 'https://example.test/z80-lens/';
  const SAMPLES = [
    { id: 'a', source: '; A\nNOP\n' },
    { id: 'b', source: '; B\nHALT\n' },
  ];
  const plan = async (hash: string, current: string) =>
    planHashChange(`${BASE}${hash}`, () => current, SAMPLES);

  it.each([
    ['# が無い', ''],
    ['# にほかの名前だけ', '#top'],
    ['? の code は見ない（? が変わればページを読み直す）', '?code=1.AwA'],
  ])('%s → 何もしない', async (_name, hash) => {
    expect(await plan(hash, 'edited')).toEqual({ kind: 'none' });
  });

  it('今のソースと同じなら、入れ替えない（same。Intel HEX を表示していれば、呼び出し側がエディタを出す）', async () => {
    const code = await encodeOk('edited');
    expect(await plan(`#code=${code}`, 'edited')).toEqual({ kind: 'same' });
  });

  it.each([
    ['空', ''],
    ['手を加えていないサンプル', '; B\nHALT\n'],
    ['空白と改行だけ', '  \n\n'],
  ])('今のソースが%sなら、そのまま開く', async (_name, current) => {
    const code = await encodeOk('; shared\nNOP\n');
    expect(await plan(`#code=${code}`, current)).toEqual({ kind: 'open', source: '; shared\nNOP\n' });
  });

  it('手を加えたソースなら、開く前に確かめる', async () => {
    const code = await encodeOk('; shared\nNOP\n');
    expect(await plan(`#x=1&code=${code}`, '; A\nNOP\nNOP\n')).toEqual({ kind: 'confirm', source: '; shared\nNOP\n' });
  });

  it.each<[string, string]>([
    ['1.%%%', 'codeInvalid'],
    ['2.AwA', 'codeUnsupportedVersion'],
    ['', 'codeInvalid'],
  ])('読めない code（%j）は警告（今のソースはそのまま）', async (code, warning) => {
    expect(await plan(`#code=${code}`, 'edited')).toEqual({ kind: 'warning', warning });
  });

  it('今のソースは、ほどいた後に読む', async () => {
    const log: string[] = [];
    const result = await planHashChange(
      `${BASE}#code=x`,
      () => {
        log.push('source');
        return 'edited';
      },
      SAMPLES,
      async () => {
        log.push('decode');
        return { ok: true, source: 'shared' };
      },
    );
    expect(log).toEqual(['decode', 'source']);
    expect(result).toEqual({ kind: 'confirm', source: 'shared' });
  });
});
