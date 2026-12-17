import { describe, expect, it } from 'vitest';
import { TINY_BASIC } from '../../src/roms/basic';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import {
  CODE_PARAM,
  DEFAULT_SHARE_BASE,
  MAX_CODE_LENGTH,
  MAX_SOURCE_BYTES,
  SAMPLE_PARAM,
  SHARE_CODE_VERSION,
  buildCodeShareUrl,
  decodeSharedSource,
  encodeSharedSource,
  readLimited,
  readShareParams,
} from '../../src/share';
import type { ShareParams } from '../../src/share';

// 共有 URL の符号化と復号、URL から受け取るものの読み取り、`#code=` の URL（docs/architecture.md S1-4・S2c2-4）。
// Node.js の標準の API で走らせる（MCP のサーバーと同じ環境）。Stage 2c-1 までは tests/ui/url-share.test.ts に
// あったもの。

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
// `#code=` の URL（S2c2-4）
// ---------------------------------------------------------------------------

describe('buildCodeShareUrl', () => {
  it('既定の頭は、公開しているサイト', () => {
    expect(DEFAULT_SHARE_BASE).toBe('https://rex0220.github.io/z80-lens/');
    expect([CODE_PARAM, SAMPLE_PARAM]).toEqual(['code', 'sample']);
  });

  it.each([
    ['ASCII のソース', '        LD   A,0x01\n        HALT\n'],
    ['空のソース', ''],
    ['日本語のコメント', '; メモ\nHALT\n'],
  ])('%s: 頭の後ろに #code= を付け、ほどくと同じソース', async (_name, source) => {
    const result = await buildCodeShareUrl(DEFAULT_SHARE_BASE, source);
    if (!result.ok) {
      throw new Error(result.reason);
    }
    expect(result.url).toBe(`${DEFAULT_SHARE_BASE}#code=${await encodeOk(source)}`);
    const params = readShareParams(new URL(result.url));
    expect(params.sample).toBeUndefined();
    expect(await decodeSharedSource(params.code ?? '')).toEqual({ ok: true, source });
  });

  it('上限を越えるソースは作らない（上限ちょうどは作る）', async () => {
    expect(await buildCodeShareUrl(DEFAULT_SHARE_BASE, 'A'.repeat(MAX_SOURCE_BYTES + 1))).toEqual({
      ok: false,
      reason: 'codeTooLarge',
    });
    expect((await buildCodeShareUrl(DEFAULT_SHARE_BASE, 'A'.repeat(MAX_SOURCE_BYTES))).ok).toBe(true);
  });

  it('符号化が例外を出したら shareFailed', async () => {
    const throwing = (): Promise<never> => Promise.reject(new ReferenceError('CompressionStream is not defined'));
    expect(await buildCodeShareUrl(DEFAULT_SHARE_BASE, 'NOP', throwing)).toEqual({ ok: false, reason: 'shareFailed' });
  });

  it('渡された頭をそのまま使う', async () => {
    const result = await buildCodeShareUrl('http://localhost:5173/', 'NOP');
    expect(result.ok && result.url.startsWith('http://localhost:5173/#code=1.')).toBe(true);
  });
});
