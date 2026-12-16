// 図の開閉について、ブラウザとの間をつなぐ薄い層（docs/architecture.md S2b-5 (c)）。
//
// 開閉を localStorage に覚える。localStorage は、使えない環境（保存を禁止した設定など）では例外を出すので、
// 読めなければ閉じているもの（要件の既定）とし、書けなければ覚えない（その画面のあいだは開閉できる。
// 次に開いたときは、前に覚えた値か、無ければ閉じている）。言語の browser-lang.ts と同じ形。

/** localStorage に、図の開閉を置くキー。値は `open` / `closed`。 */
export const FLOW_STORAGE_KEY = 'z80-lens.flow';

/** ここで使う、ブラウザの部分。`window` がこの形に合う（テストでは偽物を渡す）。 */
export interface FlowBrowser {
  readonly localStorage: Pick<Storage, 'getItem' | 'setItem'>;
}

/** 覚えた図の開閉。覚えていない・読めないときは閉じている（要件の既定）。 */
export function readFlowOpen(browser: FlowBrowser = window): boolean {
  try {
    return browser.localStorage.getItem(FLOW_STORAGE_KEY) === 'open';
  } catch {
    return false;
  }
}

/** 図の開閉を覚える。 */
export function rememberFlowOpen(open: boolean, browser: FlowBrowser = window): void {
  try {
    browser.localStorage.setItem(FLOW_STORAGE_KEY, open ? 'open' : 'closed');
  } catch {
    // 覚えられなくても、その画面のあいだは開閉できる。次に開いたときは、前に覚えた値（無ければ閉じている）。
  }
}
