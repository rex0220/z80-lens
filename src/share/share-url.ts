// 共有 URL の読み取りと、`#code=` の URL の組み立て（docs/architecture.md S1-4・S2c2-4）。純粋な共有の層
// （share-code.ts の頭の決まりと同じ）。

import { encodeSharedSource } from './share-code';
import type { EncodeResult } from './share-code';

/** URL で、ソースを渡す名前（`#code=` と `?code=`）。 */
export const CODE_PARAM = 'code';

/** URL で、サンプルを渡す名前（`?sample=`）。 */
export const SAMPLE_PARAM = 'sample';

/**
 * 共有の URL の既定の頭（公開しているサイト。要件）。MCP のサーバーが使う。画面は、開いているページの場所を
 * 頭にする（S1-4 (e)）。
 */
export const DEFAULT_SHARE_BASE = 'https://rex0220.github.io/z80-lens/';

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

/** `#code=` の URL を作った結果。 */
export type CodeShareUrlResult =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly reason: 'codeTooLarge' | 'shareFailed' };

/**
 * `source` を開く `#code=` の URL を作る（`base` の後ろに `#code=` を付ける）。UTF-8 で上限を越えるソースは
 * 作らない（`codeTooLarge`）。符号化が例外を出したら（圧縮の機能が無いなど）`shareFailed`。
 */
export async function buildCodeShareUrl(
  base: string,
  source: string,
  encode: (source: string) => Promise<EncodeResult> = encodeSharedSource,
): Promise<CodeShareUrlResult> {
  let encoded: EncodeResult;
  try {
    encoded = await encode(source);
  } catch {
    return { ok: false, reason: 'shareFailed' };
  }
  if (!encoded.ok) {
    return { ok: false, reason: encoded.reason };
  }
  return { ok: true, url: `${base}#${CODE_PARAM}=${encoded.code}` };
}
