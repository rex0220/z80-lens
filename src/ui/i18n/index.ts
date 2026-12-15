// 画面の言語と辞書（docs/architecture.md S1-3）。
//
// DOM も React も使わない。ブラウザから値を読むのは src/ui/browser-lang.ts、
// React の文脈は src/ui/hooks/use-lang.ts。

import { en } from './en';
import type { Messages } from './en';
import { ja } from './ja';

export type { Messages } from './en';

/** 画面の言語。 */
export type Lang = 'en' | 'ja';

/** 切り替えに並べる順（ヘッダーの `JA / EN`）。 */
export const LANGS: readonly Lang[] = Object.freeze(['ja', 'en']);

/** 言語ごとの辞書。 */
export const MESSAGES: Readonly<Record<Lang, Messages>> = Object.freeze({ en, ja });

/** 切り替えのボタンの表示。言語によらず同じ。 */
export const LANG_LABELS: Readonly<Record<Lang, string>> = Object.freeze({ en: 'EN', ja: 'JA' });

/** 言語の名前。その言語で書いた名前で、言語によらず同じ（切り替えのボタンのツールチップ）。 */
export const LANG_NAMES: Readonly<Record<Lang, string>> = Object.freeze({ en: 'English', ja: '日本語' });

/** `value` が、画面の言語の値（`en` / `ja`）か。大文字や地域つき（`ja-JP`）は含めない。 */
export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'ja';
}

/**
 * 最初の言語を決める（docs/architecture.md S1-3 (c)）。
 *
 * 1. URL の `lang`（`en` / `ja`）
 * 2. localStorage に覚えた言語
 * 3. ブラウザの言語: 主な部分が `ja`（`ja`、`ja-JP` など）なら日本語。`jam` などは含めない
 *
 * 値が無いか、使えない値なら、次へ進む。どれでも決まらなければ英語。
 */
export function resolveLang(
  queryLang: string | null | undefined,
  storedLang: string | null | undefined,
  navigatorLanguage: string | null | undefined,
): Lang {
  if (isLang(queryLang)) {
    return queryLang;
  }
  if (isLang(storedLang)) {
    return storedLang;
  }
  const primary = navigatorLanguage?.split('-')[0]?.toLowerCase();
  return primary === 'ja' ? 'ja' : 'en';
}
