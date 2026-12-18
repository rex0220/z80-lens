// URL で渡すボードのモード（`?mode=cpm`。docs/architecture.md S3b-8 (c)）。
//
// ブラウザの `location` には触れない（呼ぶ側が URL を渡す）。テストは Node.js の環境で走らせる。
// モードは、URL に書き戻さず、ブラウザにも覚えない（要件。既定は、いつも標準モード）。

import type { BoardMode } from '../core';
import { CODE_PARAM, readShareParams } from '../share';

/** URL で、ボードのモードを渡す名前（`?mode=cpm`）。`?` の部分だけを読む（`#` の後ろは読まない）。 */
export const MODE_PARAM = 'mode';

/**
 * モードについて、帯に出す知らせ。どれも、標準モードで出す。
 *
 * - `unknownMode`: `mode` の値が分からない（標準モードで開いた）
 * - `modeUnused`: `mode=cpm` と一緒に `code`・`sample` があった（そちらを標準モードで開いた）
 * - `cpmLoadFailed`: CP/M モードの部品を読めなかった（標準モードのまま）
 */
export type ModeNoticeKind = 'unknownMode' | 'modeUnused' | 'cpmLoadFailed';

/** 起動のときのモードと、そこに至るまでの知らせ。 */
export interface StartupModePlan {
  readonly mode: BoardMode;
  readonly notice: ModeNoticeKind | undefined;
}

/**
 * 起動のときのモードを決める。
 *
 * - `mode` が無いか、`standard`: 標準モード
 * - `mode=cpm`: CP/M モード。ただし `code`・`sample` が一緒にあれば、そちらを開く（標準モード）ので、
 *   `mode` を使わなかったことを知らせる（`code`・`sample` が開けたかどうかは見ない。CP/M モードには、
 *   エディタもサンプルも無い）
 * - ほかの値（空・大文字を含む）: 標準モードと警告
 *
 * `mode` が 2 つ以上あれば、最初のものを見る。
 */
export function planStartupMode(href: string): StartupModePlan {
  const url = new URL(href);
  const value = url.searchParams.get(MODE_PARAM);
  if (value === null || value === 'standard') {
    return { mode: 'standard', notice: undefined };
  }
  if (value !== 'cpm') {
    return { mode: 'standard', notice: 'unknownMode' };
  }
  const share = readShareParams(url);
  if (share.code !== undefined || share.sample !== undefined) {
    return { mode: 'standard', notice: 'modeUnused' };
  }
  return { mode: 'cpm', notice: undefined };
}

/** `openStartupMode` の結果。 */
export interface StartupMode<T> {
  /** CP/M モードで始めるときの、読み込んだもの（CP/M モードの Workbench）。標準モードで始めるなら undefined。 */
  readonly cpm: T | undefined;
  readonly notice: ModeNoticeKind | undefined;
}

/**
 * 起動のときに、URL（`href`）の `mode` を見て、CP/M モードで始めるなら `loadCpm` で部品を読む。
 * 読めなければ（オフラインなど）、標準モードで始めて、知らせを出す（理由は `report` に渡す）。
 * CP/M モードで始めないときは、`loadCpm` を呼ばない（部品は、選んだときに読む）。
 */
export async function openStartupMode<T>(
  href: string,
  loadCpm: () => Promise<T>,
  report: (error: unknown) => void = console.error,
): Promise<StartupMode<T>> {
  const plan = planStartupMode(href);
  if (plan.mode !== 'cpm') {
    return { cpm: undefined, notice: plan.notice };
  }
  try {
    return { cpm: await loadCpm(), notice: undefined };
  } catch (error) {
    report(error);
    return { cpm: undefined, notice: 'cpmLoadFailed' };
  }
}

/** URL の `#` の後ろに、ソース（`#code=`）があるか。値が空でも、あるものとして扱う（読めるかは見ない）。 */
export function hasCodeHash(href: string): boolean {
  return new URLSearchParams(new URL(href).hash.slice(1)).has(CODE_PARAM);
}

/** `href` から、`#` の後ろを除いた URL。 */
export function withoutHash(href: string): string {
  const url = new URL(href);
  url.hash = '';
  return url.href;
}
