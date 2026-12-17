// URL でのソースの受け渡し（docs/architecture.md S1-4）。
//
// ここにあるのは、符号化と復号、URL から受け取るものの読み取り、起動のときに開くものを決めて載せること、
// 共有の URL を作ること。
// どれも、ブラウザの `location` や `clipboard` には触れない（呼ぶ側が URL などを渡す）。
// 使うのは、ブラウザと Node.js の両方にある標準の API（CompressionStream・DecompressionStream・
// TextEncoder・TextDecoder・atob・btoa・Blob・Response）だけで、テストは Node.js の環境で走らせる。
//
// `code` の形: `1.` + Base64URL（`=` なし）。中身は、UTF-8 のソースを deflate-raw で圧縮したもの。
// `1` は形の版。

import type { SampleProgram } from '../roms/samples';
import { loadSample, matchingSampleId, wouldLoseEdits } from './model/sample-choice';
import type { SampleEntry } from './model/sample-choice';
import type { LoadOutcome, Workbench } from './model/workbench';

/** 今の形の版。 */
export const SHARE_CODE_VERSION = '1';

/** 版と中身の区切り。 */
const VERSION_SEPARATOR = '.';

/**
 * ソースの大きさの上限（UTF-8 のバイト数）。展開した後の大きさも、これを越えたら読むのをやめる
 * （小さな URL から大きなデータが出てくるのを防ぐ）。
 */
export const MAX_SOURCE_BYTES = 256 * 1024;

/**
 * 圧縮した後の大きさの上限。上限ちょうどのソースでも、deflate は圧縮の効かないデータを
 * そのまま入れるので、増えるのはブロックの見出しの分（数十バイト）だけ。1 KiB の余裕を見る。
 */
const MAX_COMPRESSED_BYTES = MAX_SOURCE_BYTES + 1024;

/**
 * `code` の文字列の長さの上限（版と区切りを含む）。これより長いものは、展開する前に断る。
 * 上限の中のソースから作った `code` は、どれもこの長さに収まる。
 */
export const MAX_CODE_LENGTH =
  SHARE_CODE_VERSION.length + VERSION_SEPARATOR.length + Math.ceil((MAX_COMPRESSED_BYTES * 4) / 3);

/** URL で、ソースを渡す名前（`#code=` と `?code=`）。 */
export const CODE_PARAM = 'code';

/** URL で、サンプルを渡す名前（`?sample=`）。 */
export const SAMPLE_PARAM = 'sample';

/**
 * URL から受け取ったものを開けなかった理由。値は、画面の辞書（`urlNotice`）のキーと同じ。
 *
 * 画面には、URL の中の文字（サンプルの名前や版）をそのまま出さない。他人が作った URL の文字を、
 * このアプリの警告として見せないため。
 */
export type ShareWarning =
  | 'codeUnsupportedVersion'
  | 'codeTooLarge'
  | 'codeInvalid'
  | 'unknownSample';

/** 符号化の結果。 */
export type EncodeResult =
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly reason: 'codeTooLarge' };

/** 復号の結果。 */
export type DecodeResult =
  | { readonly ok: true; readonly source: string }
  | { readonly ok: false; readonly reason: Exclude<ShareWarning, 'unknownSample'> };

// ---------------------------------------------------------------------------
// 符号化と復号
// ---------------------------------------------------------------------------

/** ソースを `code` の文字列にする。UTF-8 で上限を越えるソースは、作らずに断る。 */
export async function encodeSharedSource(source: string): Promise<EncodeResult> {
  const bytes = new TextEncoder().encode(source);
  if (bytes.length > MAX_SOURCE_BYTES) {
    return { ok: false, reason: 'codeTooLarge' };
  }
  const compressed = new Uint8Array(
    await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer(),
  );
  return { ok: true, code: `${SHARE_CODE_VERSION}${VERSION_SEPARATOR}${toBase64Url(compressed)}` };
}

/**
 * `code` の文字列から、ソースを取り出す。例外は投げない（読めないものは、理由を返す）。
 *
 * 断る順: 版 → 文字列の長さ → Base64URL → 展開（上限を越えたら、そこでやめる）→ UTF-8。
 */
export async function decodeSharedSource(code: string): Promise<DecodeResult> {
  const separator = code.indexOf(VERSION_SEPARATOR);
  if (separator < 0) {
    return { ok: false, reason: 'codeInvalid' };
  }
  const version = code.slice(0, separator);
  if (version !== SHARE_CODE_VERSION) {
    // 数字だけなら、別の版の形（読めない版）。ほかは、壊れたもの。
    return { ok: false, reason: /^[0-9]+$/.test(version) ? 'codeUnsupportedVersion' : 'codeInvalid' };
  }
  if (code.length > MAX_CODE_LENGTH) {
    return { ok: false, reason: 'codeTooLarge' };
  }
  const compressed = fromBase64Url(code.slice(separator + 1));
  if (compressed === undefined) {
    return { ok: false, reason: 'codeInvalid' };
  }

  let inflated: LimitedRead;
  try {
    inflated = await readLimited(
      new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
      MAX_SOURCE_BYTES,
    );
  } catch {
    // deflate でない、途中で切れている、後ろに余分なものがある、など。
    return { ok: false, reason: 'codeInvalid' };
  }
  if (!inflated.ok) {
    return { ok: false, reason: 'codeTooLarge' };
  }

  try {
    // 先頭の BOM も、ソースの一部として残す（往復で変わらないように）。
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(inflated.bytes);
    return { ok: true, source };
  } catch {
    return { ok: false, reason: 'codeInvalid' };
  }
}

/** `readLimited` の結果。 */
export type LimitedRead =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false };

/**
 * `stream` を、合わせて `limit` バイトまで読む。越えたら、そこで読むのをやめ（`cancel`）、
 * `ok: false` を返す。ちょうど `limit` バイトなら読める。ストリームのエラーは、そのまま投げる。
 * どの場合も、戻る前にストリームの鍵（`getReader`）を外す。
 */
export async function readLimited(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<LimitedRead> {
  const reader = stream.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.length;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return { ok: false };
      }
      chunks.push(value);
    }
    return { ok: true, bytes: concat(chunks, total) };
  } finally {
    // 読み終えた・やめた・エラーのどれでも、ストリームの鍵を外す。
    reader.releaseLock();
  }
}

function concat(chunks: readonly Uint8Array[], total: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** `btoa` に一度に渡す文字の数（引数の数の上限を越えないように、分けて文字にする）。 */
const BINARY_CHUNK = 0x8000;

/** バイト列を、Base64URL（`=` なし）にする。 */
function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BINARY_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BINARY_CHUNK));
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Base64URL（`=` なし）を、バイト列にする。Base64URL でなければ undefined。 */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) {
    return undefined;
  }
  const padded = text.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  let binary: string;
  try {
    // 余りが 1 文字になる長さ（どのバイト列からも作られない）は、atob が断る。
    binary = atob(padded);
  } catch {
    return undefined;
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index) & 0xff;
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// URL から受け取るもの
// ---------------------------------------------------------------------------

/** URL から受け取った、開くもの。どちらも、無ければ undefined（空の値は、あるものとして扱う）。 */
export interface ShareParams {
  readonly code: string | undefined;
  readonly sample: string | undefined;
}

/**
 * URL から `code` と `sample` を読む。`code` は `#` の後ろ（`#code=`）を先に見て、無ければ `?code=`。
 * `sample` は `?sample=` だけ。ほかの名前は読まない。
 */
export function readShareParams(url: URL): ShareParams {
  const hashParams = new URLSearchParams(url.hash.slice(1));
  return {
    code: hashParams.get(CODE_PARAM) ?? url.searchParams.get(CODE_PARAM) ?? undefined,
    sample: url.searchParams.get(SAMPLE_PARAM) ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// 起動のときに開くもの
// ---------------------------------------------------------------------------

/** 起動のときに選べるプログラム（サンプルと BASIC）。 */
export type StartupPreset = Pick<SampleProgram, 'id' | 'title' | 'source' | 'recommendedSpeedId'>;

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
}

/**
 * 起動のときに、URL（`href`）の `code`・`sample` で開くものを決めて、`workbench` に入れる。
 *
 * - `code` のソースは、エディタに入れるだけ（アセンブルしない。ボードは空のまま、速度も変えない）。
 *   他人が作ったソースのアセンブルは、利用者が Assemble を押してから
 * - サンプル（`sample` と、一覧の最初）は、一覧から選んだときと同じく、勧める速度にしてから載せ始める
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
  if (plan.open?.kind === 'code') {
    workbench.setSource(plan.open.source);
  } else if (plan.open?.kind === 'preset') {
    loading = loadSample(workbench, plan.open.preset);
  }
  return { notice: startupNoticeOf(plan), loading };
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
  let encoded: EncodeResult;
  try {
    encoded = await encode(source);
  } catch {
    return { ok: false, reason: 'shareFailed' };
  }
  if (!encoded.ok) {
    return { ok: false, reason: encoded.reason };
  }
  return { ok: true, kind: 'code', url: `${base}#${CODE_PARAM}=${encoded.code}` };
}
