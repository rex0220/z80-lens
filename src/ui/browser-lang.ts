// 言語について、ブラウザとの間をつなぐ薄い層（docs/architecture.md S1-3 (c)）。
//
// 決め方そのもの（resolveLang）は、src/ui/i18n/ の純粋な関数。ここは、URL・localStorage・
// ブラウザの言語から値を読むことと、選んだ言語を覚えることだけをする。
// localStorage は、使えない環境（保存を禁止した設定など）では例外を出すので、値が無いものとして扱う。
// `navigator` が無い環境ではブラウザの言語が無いものとして、URL を書き換えられない環境では
// 書き換えずに、どちらも言語を決める・切り替えることは続ける。

import { resolveLang } from './i18n';
import type { Lang } from './i18n';

/** localStorage に、選んだ言語を置くキー。 */
export const LANG_STORAGE_KEY = 'z80-lens.lang';

/** URL で言語を渡す名前（`?lang=ja`）。 */
export const LANG_QUERY = 'lang';

/** ここで使う、ブラウザの部分。`window` がこの形に合う（テストでは偽物を渡す）。 */
export interface LangBrowser {
  readonly location: { readonly href: string };
  readonly localStorage: Pick<Storage, 'getItem' | 'setItem'>;
  readonly navigator?: { readonly language?: string } | undefined;
  readonly history: {
    readonly state: unknown;
    replaceState(data: unknown, unused: string, url?: string | URL | null): void;
  };
}

/** 起動のときの言語: URL の `lang`、覚えた言語、ブラウザの言語の順に決める。 */
export function detectInitialLang(browser: LangBrowser = window): Lang {
  const queryLang = new URL(browser.location.href).searchParams.get(LANG_QUERY);
  return resolveLang(queryLang, readStoredLang(browser), browser.navigator?.language);
}

/**
 * 切り替えた言語を覚える。localStorage に書き、URL に `lang` があれば書き換える
 * （そのままだと、再読み込みで URL の言語に戻ってしまう）。URL のほかの部分は変えない。
 */
export function rememberLang(lang: Lang, browser: LangBrowser = window): void {
  try {
    browser.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // 覚えられなくても、切り替えはできる（次に開いたときに戻るだけ）。
  }
  const url = new URL(browser.location.href);
  if (url.searchParams.has(LANG_QUERY) && url.searchParams.get(LANG_QUERY) !== lang) {
    url.searchParams.set(LANG_QUERY, lang);
    try {
      browser.history.replaceState(browser.history.state, '', url);
    } catch {
      // 書き換えられなくても、切り替えはできる（再読み込みで、URL の言語に戻るだけ）。
    }
  }
}

function readStoredLang(browser: LangBrowser): string | null {
  try {
    return browser.localStorage.getItem(LANG_STORAGE_KEY);
  } catch {
    return null;
  }
}
