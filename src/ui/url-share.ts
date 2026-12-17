// 画面での URL のソースの受け渡し（docs/architecture.md S1-4）。
//
// ここにあるのは、起動のときに開くものを決めて載せること、開いた後に `#` の後ろが変わったときの扱い、
// 共有の URL を作ること（サンプルの照合）。`code` の符号化と復号、URL から受け取るものの読み取りは、
// 共有の層（src/share/。S2c2-4）にある。
// どれも、ブラウザの `location` や `clipboard` には触れない（呼ぶ側が URL などを渡す）。テストは Node.js の
// 環境で走らせる。

import type { SampleProgram } from '../roms/samples';
import { CODE_PARAM, SAMPLE_PARAM, buildCodeShareUrl, decodeSharedSource, encodeSharedSource, readShareParams } from '../share';
import type { DecodeResult, EncodeResult, ShareParams, ShareWarning } from '../share';
import { loadSample, matchingSampleId, wouldLoseEdits } from './model/sample-choice';
import type { SampleEntry } from './model/sample-choice';
import type { LoadOutcome, Workbench } from './model/workbench';

// ---------------------------------------------------------------------------
// 起動のときに開くもの
// ---------------------------------------------------------------------------

/** 起動のときに選べるプログラム（サンプルと BASIC）。 */
export type StartupPreset = Pick<SampleProgram, 'id' | 'title' | 'source' | 'recommendedSpeedId' | 'usesScreen'>;

/** 起動のときに開くもの。 */
export type StartupOpen<T extends StartupPreset> =
  | { readonly kind: 'code'; readonly source: string }
  | { readonly kind: 'preset'; readonly preset: T };

/** 起動のときに開くものと、そこに至るまでの警告。 */
export interface StartupPlan<T extends StartupPreset> {
  /** 開くもの。一覧が空で、`code` も開けないときだけ undefined（何も開かない）。 */
  readonly open: StartupOpen<T> | undefined;
  /** 開けなかったものの理由（起きた順）。 */
  readonly warnings: readonly ShareWarning[];
}

/**
 * 起動のときに開くものを決める（S1-4 (b)）。
 *
 * 1. `code` があれば、ほどいて開く。ほどけなければ警告を残し、2 へ。
 * 2. `sample` があれば、その `id` のプログラムを開く。無い `id` なら警告を残し、3 へ。
 * 3. 一覧の最初を開く。
 *
 * 例外は投げない（`decode` も投げないものを渡す）。
 */
export async function planStartup<T extends StartupPreset>(
  params: ShareParams,
  presets: readonly T[],
  decode: (code: string) => Promise<DecodeResult> = decodeSharedSource,
): Promise<StartupPlan<T>> {
  const warnings: ShareWarning[] = [];
  if (params.code !== undefined) {
    const decoded = await decode(params.code);
    if (decoded.ok) {
      return { open: { kind: 'code', source: decoded.source }, warnings };
    }
    warnings.push(decoded.reason);
  }
  if (params.sample !== undefined) {
    const preset = presets.find((candidate) => candidate.id === params.sample);
    if (preset !== undefined) {
      return { open: { kind: 'preset', preset }, warnings };
    }
    warnings.push('unknownSample');
  }
  const first = presets[0];
  return { open: first === undefined ? undefined : { kind: 'preset', preset: first }, warnings };
}

/** 画面の帯に出す、開けなかったものの警告（起動のときと、`#` の後ろが変わったとき）。 */
export interface ShareWarningNotice {
  readonly kind: 'warning';
  readonly warnings: readonly ShareWarning[];
  /** 代わりに開いたプログラムの表示名。何も開かなかったときは undefined。 */
  readonly fallbackTitle: SampleProgram['title'] | undefined;
  /** 開かずに、エディタの内容をそのままにした（`#` の後ろが変わったとき）。 */
  readonly keptCurrent?: boolean | undefined;
}

/**
 * 画面の帯に出す、URL のソースをエディタに入れたことの知らせ（アセンブルはしていない）。
 * 他人が作った URL のソースを、利用者が Assemble を押す前にアセンブルしないため（S1-4 (b)）。
 */
export interface ShareSourceNotice {
  readonly kind: 'sourceInEditor';
}

/** 画面の帯に出すもの。 */
export type ShareNotice = ShareWarningNotice | ShareSourceNotice;

/** URL のソースをエディタに入れたことの知らせ。 */
export const SOURCE_IN_EDITOR_NOTICE: ShareSourceNotice = Object.freeze({ kind: 'sourceInEditor' });

/**
 * 起動のときに、帯に出すものを作る。警告があれば警告、`code` のソースをエディタに入れたならその知らせ。
 * どちらも無ければ undefined（帯を出さない）。`code` を開けたときは警告が無い（`code` が先なので）。
 */
export function startupNoticeOf<T extends StartupPreset>(plan: StartupPlan<T>): ShareNotice | undefined {
  if (plan.warnings.length > 0) {
    return {
      kind: 'warning',
      warnings: plan.warnings,
      fallbackTitle: plan.open?.kind === 'preset' ? plan.open.preset.title : undefined,
    };
  }
  return plan.open?.kind === 'code' ? SOURCE_IN_EDITOR_NOTICE : undefined;
}

/** `openStartup` の結果。 */
export interface StartupResult {
  /** 画面の帯に出すもの。無ければ undefined。 */
  readonly notice: ShareNotice | undefined;
  /** 載せ始めたサンプルのアセンブルと読み込み。サンプルを開かなかったときは undefined。 */
  readonly loading: Promise<LoadOutcome> | undefined;
  /** 開いたサンプルが、画面（VRAM）を使うか（画面とキーのパネルを開いて始める。docs/architecture.md S3a-4 (d)）。 */
  readonly usesScreen: boolean;
}

/**
 * 起動のときに、URL（`href`）の `code`・`sample` で開くものを決めて、`workbench` に入れる。
 *
 * - `code` のソースは、エディタに入れるだけ（アセンブルしない。ボードは空のまま、速度も変えない）。
 *   他人が作ったソースのアセンブルは、利用者が Assemble を押してから
 * - サンプル（`sample` と、一覧の最初）は、一覧から選んだときと同じく、勧める速度にしてから載せ始める。
 *   画面を使うサンプルなら、`usesScreen` で知らせる（呼ぶ側が、画面とキーのパネルを開く）
 *
 * ソースはすぐにエディタに入る（アセンブルを待たない）ので、戻ったらすぐに画面を描いてよい。
 */
export async function openStartup<T extends StartupPreset>(
  workbench: Pick<Workbench, 'setSpeed' | 'loadPreset' | 'setSource'>,
  href: string,
  presets: readonly T[],
): Promise<StartupResult> {
  const plan = await planStartup(readShareParams(new URL(href)), presets);
  let loading: Promise<LoadOutcome> | undefined;
  let usesScreen = false;
  if (plan.open?.kind === 'code') {
    workbench.setSource(plan.open.source);
  } else if (plan.open?.kind === 'preset') {
    loading = loadSample(workbench, plan.open.preset);
    usesScreen = plan.open.preset.usesScreen === true;
  }
  return { notice: startupNoticeOf(plan), loading, usesScreen };
}

// ---------------------------------------------------------------------------
// 開いた後に `#` の後ろが変わったとき
// ---------------------------------------------------------------------------

/**
 * `#` の後ろが変わったときにすること。
 *
 * - `none`: `#code=` が無い（何もしない）
 * - `same`: 今のソースと同じ（ソースは入れ替えない。Intel HEX を表示していれば、エディタを出す。S2c1-12）
 * - `warning`: `#code=` を読めない（今のソースはそのまま）
 * - `open`: エディタに入れる（今のソースは、失われても困らない）。アセンブルはしない
 * - `confirm`: エディタに入れると、手を加えた内容が失われる（入れる前に確かめる）
 */
export type HashChangePlan =
  | { readonly kind: 'none' | 'same' }
  | { readonly kind: 'warning'; readonly warning: Exclude<ShareWarning, 'unknownSample'> }
  | { readonly kind: 'open' | 'confirm'; readonly source: string };

/**
 * 開いた後に `#` の後ろが変わったとき（同じタブのアドレス欄に共有の URL を貼った、戻る・進むなど）に、
 * することを決める（docs/architecture.md S1-4 (g)）。ブラウザはページを読み直さないので、アプリが読む。
 *
 * 見るのは `#code=` だけ（`?` の部分が変われば、ブラウザがページを読み直す）。
 * 今のソースは、ほどいた後に `currentSource` で読む（ほどく間にも、エディタは書き換えられる）。
 */
export async function planHashChange(
  href: string,
  currentSource: () => string,
  presets: readonly SampleEntry[],
  decode: (code: string) => Promise<DecodeResult> = decodeSharedSource,
): Promise<HashChangePlan> {
  const code = new URLSearchParams(new URL(href).hash.slice(1)).get(CODE_PARAM);
  if (code === null) {
    return { kind: 'none' };
  }
  const decoded = await decode(code);
  if (!decoded.ok) {
    return { kind: 'warning', warning: decoded.reason };
  }
  const current = currentSource();
  if (decoded.source === current) {
    return { kind: 'same' };
  }
  return { kind: wouldLoseEdits(presets, current) ? 'confirm' : 'open', source: decoded.source };
}

// ---------------------------------------------------------------------------
// 共有の URL
// ---------------------------------------------------------------------------

/** 共有の URL を作った結果。 */
export type ShareUrlResult =
  | { readonly ok: true; readonly kind: 'sample' | 'code'; readonly url: string }
  | { readonly ok: false; readonly reason: 'codeTooLarge' | 'shareFailed' };

/**
 * `source` を開く URL を作る（S1-4 (e)）。`base` はページの場所（`location.origin + location.pathname`）。
 *
 * - 手を加えていないプログラム（`presets` のどれかと同じソース）なら `?sample=<id>`
 * - ほかは `#code=`。UTF-8 で上限を越えるソースは作らない（`codeTooLarge`）
 *
 * `lang` は付けない（受け取った人の言語で開く）。圧縮の機能が無いなどで作れなければ `shareFailed`。
 */
export async function buildShareUrl(
  base: string,
  source: string,
  presets: readonly SampleEntry[],
  encode: (source: string) => Promise<EncodeResult> = encodeSharedSource,
): Promise<ShareUrlResult> {
  const sampleId = matchingSampleId(presets, source);
  if (sampleId !== undefined) {
    const query = new URLSearchParams({ [SAMPLE_PARAM]: sampleId });
    return { ok: true, kind: 'sample', url: `${base}?${query.toString()}` };
  }
  // `#code=` の URL は、MCP のサーバー（z80_build_share_url）と同じ関数で作る（S2c2-4）。
  const code = await buildCodeShareUrl(base, source, encode);
  return code.ok ? { ok: true, kind: 'code', url: code.url } : code;
}
