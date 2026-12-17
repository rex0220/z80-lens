import { describe, expect, it } from 'vitest';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import { MAX_SOURCE_BYTES, buildCodeShareUrl, decodeSharedSource, encodeSharedSource, readShareParams } from '../../src/share';
import type { DecodeResult, ShareParams } from '../../src/share';
import { en } from '../../src/ui/i18n/en';
import { ja } from '../../src/ui/i18n/ja';
import {
  buildShareUrl,
  planHashChange,
  planStartup,
  SOURCE_IN_EDITOR_NOTICE,
  startupNoticeOf,
} from '../../src/ui/url-share';
import type { StartupPreset } from '../../src/ui/url-share';

// 画面での URL のソースの受け渡し（docs/architecture.md S1-4）。Node.js の標準の API で走らせる。符号化と復号、
// URL から受け取るものの読み取りのテストは tests/share/share.test.ts（S2c2-4）。

async function encodeOk(source: string): Promise<string> {
  const result = await encodeSharedSource(source);
  if (!result.ok) {
    throw new Error(`encode failed: ${result.reason}`);
  }
  return result.code;
}

describe('上限', () => {
  it('警告の文の上限（256 KiB）が、実際の上限と同じ', () => {
    const limit = `${MAX_SOURCE_BYTES / 1024} KiB`;
    expect(en.urlNotice.codeTooLarge).toContain(limit);
    expect(ja.urlNotice.codeTooLarge).toContain(limit);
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

  it('#code= の URL は、共有の層（MCP のサーバーも使う）と同じ文字列（S2c2-4）', async () => {
    for (const source of ['; mine\nNOP\n', '', '; メモ\nHALT\n']) {
      const ui = await buildShareUrl(BASE, source, PRESET_PROGRAMS);
      const shared = await buildCodeShareUrl(BASE, source);
      expect(ui.ok && shared.ok && ui.url === shared.url).toBe(true);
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
