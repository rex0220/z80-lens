// 画面の上に残る帯が覆っている範囲を、CodeMirror に伝える（docs/architecture.md SU1-3、SU1-8）。
//
// CodeMirror に触るのは src/ui/editor/ の中だけにする。

import { Prec } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import type { Command, KeyBinding } from '@codemirror/view';

/**
 * 画面の上の端から、帯の下の端までの高さ（px）。帯が無い・数として読めない（`auto`）ときは 0。
 *
 * 帯の高さは、ページの根の要素のスクロールの余白（`useScrollPadding` が入れる）から読む。エディタは、
 * 操作の帯そのものを知らない。
 */
function coveredTop(view: EditorView): number {
  const root = view.dom.ownerDocument.documentElement;
  const top = Number.parseFloat(getComputedStyle(root).scrollPaddingTop);
  return top > 0 ? top : 0;
}

/**
 * 帯の下の端を、「ここまでは覆われている」と CodeMirror に伝える。CodeMirror が行を見せるとき
 * （カーソルの移動、エラーの行へ移るとき、選択を引いているあいだの自動のスクロール）に、行が帯の下に
 * 入らない。
 *
 * - 渡すのは、**画面の座標**（上の端から帯の下の端まで）。CodeMirror は、それぞれのスクロールの枠と
 *   比べて、覆われているぶんだけを除く。エディタが帯より下にあれば、何も変わらない。帯がまだ上の端に
 *   残っていないとき（ページのいちばん上の近く）は、エディタは帯より下にあるので、やはり何も変わらない
 * - 余白が無いときは、何も伝えない
 * - 実行中の行を追いかける動き（`followScrollHandler`）は、枠の中だけを動かすもので、これを使わない
 */
const coveredByBar: Extension = EditorView.coveredMargins.of((view) => {
  const top = coveredTop(view);
  return top > 0 ? { top, elt: view.dom } : null;
});

/**
 * エディタの枠の上の端が帯の下に入っていたら、ページを動かして、枠の上の端を帯のすぐ下に出す。
 * いつも「扱っていない」（false）を返すので、同じキーの、元の動きが続けて走る。
 *
 * ページ単位のカーソルの移動（CodeMirror の `cursorPageUp` / `cursorPageDown`）は、カーソルを、枠の
 * 上の端から同じ距離に保とうとする。そのとき、枠の上の端を「覆われていない」ものとして数えるので、
 * 枠の上が帯の下に入っていると、覆われたぶんだけ下にずれて、カーソルが枠の下の外に出て見えなくなる。
 * 先に枠の上の端を出しておけば、ずれない。帯が無いときは、何もしない。
 */
export const revealEditorTop: Command = (view) => {
  const top = coveredTop(view);
  if (top > 0) {
    const hidden = top - view.scrollDOM.getBoundingClientRect().top;
    if (hidden > 0) {
      view.dom.ownerDocument.defaultView?.scrollBy({ top: -hidden, behavior: 'instant' });
    }
  }
  return false;
};

/**
 * ページ単位でカーソルを動かすキー（`@codemirror/commands` の `standardKeymap` と同じ並び）。
 * Shift を押した版（選択を伸ばす）は、行を見せるふつうの動きを使うので、入れない。
 */
export const PAGE_MOVE_KEYS: readonly KeyBinding[] = [
  { key: 'PageUp', run: revealEditorTop },
  { key: 'PageDown', run: revealEditorTop },
  { mac: 'Ctrl-ArrowUp', run: revealEditorTop },
  { mac: 'Ctrl-ArrowDown', run: revealEditorTop },
  { mac: 'Ctrl-v', run: revealEditorTop },
];

/** 画面の上に残る帯と、エディタの中の動きを合わせる。ソースのエディタと HEX の表示の両方に入れる。 */
export const stickyBarMargins: Extension = [coveredByBar, Prec.high(keymap.of(PAGE_MOVE_KEYS))];
