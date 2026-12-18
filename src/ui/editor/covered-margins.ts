// 画面の上に残る帯が覆っている範囲を、CodeMirror に伝える（docs/architecture.md SU1-3、SU1-8）。
//
// CodeMirror に触るのは src/ui/editor/ の中だけにする。

import { cursorPageDown, cursorPageUp } from '@codemirror/commands';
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

/** カーソルと、見えている範囲の端のあいだに空ける高さ（px）。CodeMirror が行を見せるときの既定と同じ。 */
const CURSOR_MARGIN = 5;

/**
 * エディタの枠の上の端が帯の下に入っていたら、ページを動かして、枠の上の端を帯のすぐ下に出す。
 *
 * ページ単位のカーソルの移動（CodeMirror の `cursorPageUp` / `cursorPageDown`）は、カーソルを、枠の
 * 上の端から同じ距離に保とうとする。そのとき、枠の上の端を「覆われていない」ものとして数えるので、
 * 枠の上が帯の下に入っていると、覆われたぶんだけ下にずれて、カーソルが枠の下の外に出て見えなくなる。
 * 先に枠の上の端を出しておけば、ずれない。帯が無いときは、何もしない。
 */
export function revealEditorTop(view: EditorView): void {
  const top = coveredTop(view);
  if (top > 0) {
    const hidden = top - view.scrollDOM.getBoundingClientRect().top;
    if (hidden > 0) {
      view.dom.ownerDocument.defaultView?.scrollBy({ top: -hidden, behavior: 'instant' });
    }
  }
}

/**
 * カーソルが、帯の下か、画面の下の端の外にあれば、ページを要るぶんだけ動かして、見える所に出す。
 *
 * CodeMirror は、ページ単位のカーソルの移動の後、カーソルが枠の中の同じ高さに来るように、ページも
 * 動かす（帯が無いころからの動き）。そのとき、枠の中の高さを、ページの側の余白にも使うので、画面の
 * 高さが低いと、カーソルが帯の下に入る・画面の下の外に出ることがある。帯が無いときは、何もしない。
 *
 * 帯の下の端と、画面の下の端のあいだ（それぞれ少し空ける）に、カーソルが収まらないほど低い画面では、
 * いつも、帯のすぐ下に出すほうを取る（続けて呼んでも、ページが行き来しない）。
 */
export function keepCursorVisible(view: EditorView): void {
  const win = view.dom.ownerDocument.defaultView;
  const covered = coveredTop(view);
  if (win === null || !view.dom.isConnected || !(covered > 0)) {
    return;
  }
  // 位置を読むと、CodeMirror は、待っているスクロール（ページ送りのぶん）を先に済ませる。
  const cursor = view.coordsAtPos(view.state.selection.main.head);
  if (cursor === null) {
    return;
  }
  const top = covered + CURSOR_MARGIN;
  const bottom = (win.visualViewport?.height ?? win.innerHeight) - CURSOR_MARGIN;
  const fits = cursor.bottom - cursor.top <= bottom - top;
  let delta = 0;
  if (cursor.top < top || !fits) {
    delta = cursor.top - top;
  } else if (cursor.bottom > bottom) {
    delta = cursor.bottom - bottom;
  }
  if (delta !== 0) {
    win.scrollBy({ top: delta, behavior: 'instant' });
  }
}

/**
 * ページ単位のカーソルの移動を、帯に合わせて包む: 先に枠の上の端を出し、CodeMirror のもとの動きを
 * 呼び、その描き直しの後で、カーソルが見える所にあるかを確かめる。
 *
 * カーソルが動かなかったとき（文書の端）は、「扱っていない」を返して、後ろ（標準のキー）に任せる。
 * 帯が無いときは、前と後の 2 つが何もしないので、もとの動きだけが走る。
 */
function pageMove(move: Command): Command {
  return (view) => {
    revealEditorTop(view);
    if (!move(view)) {
      return false;
    }
    // CodeMirror が自分の描き直しを頼んだ後に頼むので、同じ描画の中で、その後に走る。
    // それまでに文書が入れ替わったら（別の HEX・別のソースを出した）、前の文書のための確かめは、やめる。
    const { doc } = view.state;
    view.dom.ownerDocument.defaultView?.requestAnimationFrame(() => {
      if (view.state.doc === doc) {
        keepCursorVisible(view);
      }
    });
    return true;
  };
}

const pageUp = pageMove(cursorPageUp);
const pageDown = pageMove(cursorPageDown);

type PageMoveKey =
  | { readonly key: string; readonly forward: boolean }
  | { readonly mac: string; readonly forward: boolean };

/**
 * ページ単位でカーソルを動かすキーと、向き（`@codemirror/commands` の `standardKeymap` と同じ並び）。
 * Shift を押した版（選択を伸ばす）は、行を見せるふつうの動きを使うので、入れない。
 */
export const PAGE_MOVE_KEYS: readonly PageMoveKey[] = [
  { key: 'PageUp', forward: false },
  { key: 'PageDown', forward: true },
  { mac: 'Ctrl-ArrowUp', forward: false },
  { mac: 'Ctrl-ArrowDown', forward: true },
  { mac: 'Ctrl-v', forward: true },
];

const pageMoveKeymap: readonly KeyBinding[] = PAGE_MOVE_KEYS.map(({ forward, ...keys }) => ({
  ...keys,
  run: forward ? pageDown : pageUp,
}));

/** 画面の上に残る帯と、エディタの中の動きを合わせる。ソースのエディタと HEX の表示の両方に入れる。 */
export const stickyBarMargins: Extension = [coveredByBar, Prec.high(keymap.of(pageMoveKeymap))];
