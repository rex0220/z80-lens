// 画面とキーのパネルの開閉について、ブラウザとの間をつなぐ薄い層（docs/architecture.md S3a-4 (a)）。
//
// 開閉を localStorage に覚える。localStorage は、使えない環境（保存を禁止した設定など）では例外を出すので、
// 読めなければ閉じているもの（要件の既定）とし、書けなければ覚えない。図の browser-flow.ts と同じ形。

/** localStorage に、パネルの開閉を置くキー。値は `open` / `closed`。 */
export const SCREEN_STORAGE_KEY = 'z80-lens.screen';

/** ここで使う、ブラウザの部分。`window` がこの形に合う（テストでは偽物を渡す）。 */
export interface ScreenBrowser {
  readonly localStorage: Pick<Storage, 'getItem' | 'setItem'>;
}

/** 覚えたパネルの開閉。覚えていない・読めないときは閉じている（要件の既定）。 */
export function readScreenOpen(browser: ScreenBrowser = window): boolean {
  try {
    return browser.localStorage.getItem(SCREEN_STORAGE_KEY) === 'open';
  } catch {
    return false;
  }
}

/** パネルの開閉を覚える。 */
export function rememberScreenOpen(open: boolean, browser: ScreenBrowser = window): void {
  try {
    browser.localStorage.setItem(SCREEN_STORAGE_KEY, open ? 'open' : 'closed');
  } catch {
    // 覚えられなくても、その画面のあいだは開閉できる。次に開いたときは、前に覚えた値（無ければ閉じている）。
  }
}
