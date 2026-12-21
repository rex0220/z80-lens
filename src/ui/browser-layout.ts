// 選んだ並びについて、ブラウザとの間をつなぐ薄い層（docs/architecture.md SU3-3 (f)）。
//
// モードごとに、選んだ並びの名前を localStorage に覚える。localStorage は、使えない環境（保存を禁止した設定など）
// では例外を出すので、読めなければ既定の並びとし、書けなければ覚えない（その画面のあいだは、選んだ並びのまま。
// 次に開いたときは、前に覚えた値か、既定）。図の開閉の browser-flow.ts と同じ形。

import { DEFAULT_LAYOUT_CHOICE, parseLayoutChoice } from './model/layout';
import type { BoardMode, LayoutChoice } from './model/layout';

/** localStorage に、選んだ並びを置くキー（モードごと）。値は、並びの名前（`debug`・`learn`・`os`・`stacked`）。 */
export const LAYOUT_STORAGE_KEYS: Readonly<Record<BoardMode, string>> = Object.freeze({
  standard: 'z80-lens.layout.standard',
  cpm: 'z80-lens.layout.cpm',
  lrexos: 'z80-lens.layout.lrexos',
});

/** ここで使う、ブラウザの部分。`window` がこの形に合う（テストでは偽物を渡す）。 */
export interface LayoutBrowser {
  readonly localStorage: Pick<Storage, 'getItem' | 'setItem'>;
}

/**
 * そのモードで覚えた並び。覚えていない・知らない名前・そのモードで選べない名前（標準モードの `os`）・
 * 読めないときは、既定の並び。
 */
export function readLayoutChoice(mode: BoardMode, browser: LayoutBrowser = window): LayoutChoice {
  try {
    return parseLayoutChoice(mode, browser.localStorage.getItem(LAYOUT_STORAGE_KEYS[mode])) ?? DEFAULT_LAYOUT_CHOICE;
  } catch {
    return DEFAULT_LAYOUT_CHOICE;
  }
}

/** そのモードで選んだ並びを覚える。 */
export function rememberLayoutChoice(mode: BoardMode, choice: LayoutChoice, browser: LayoutBrowser = window): void {
  try {
    browser.localStorage.setItem(LAYOUT_STORAGE_KEYS[mode], choice);
  } catch {
    // 覚えられなくても、その画面のあいだは、選んだ並びのまま。次に開いたときは、前に覚えた値（無ければ既定）。
  }
}
