// CodeMirror のエディタを作り、外（React）から渡された値を反映する。
//
// CodeMirror に触るのは src/ui/editor/ の中だけにする（docs/architecture.md P2-9）。

import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { Compartment, EditorState } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, drawSelection, keymap } from '@codemirror/view';
import { coveredTop, scrollDeltaToReveal } from '../model/scroll';
import { asmHighlight } from './highlight';
import { insertSoftTab } from './keys';
import {
  NO_EXECUTION_MARKS,
  errorLinesIn,
  executionMarksOf,
  sameExecutionMarks,
  setErrorLines,
  setExecutionMarks,
  sourceMarks,
} from './marks';
import type { ExecutionMarks } from './marks';
import { editorTheme } from './theme';

export interface SourceEditorCallbacks {
  /** 利用者が文書を編集したときに、編集後の全文で呼ばれる。 */
  onChange(source: string): void;
  /** 行番号の横をクリックしたとき、または F9 を押したときに、その行番号（1 始まり）で呼ばれる。 */
  onToggleBreakpoint(line: number): void;
  /** Ctrl+Enter（macOS は Cmd+Enter）を押したときに呼ばれる。 */
  onAssemble(): void;
}

export interface SourceEditorOptions {
  /** 読み上げ用の名前。 */
  readonly label: string;
}

/**
 * 実行中の行を見せるために CodeMirror へ渡すスクロールの目標に付ける印（横の余白 `xMargin` の値）。
 * `followScrollHandler` が、ほかの目標（カーソルの移動など）と見分けるのに使う。
 *
 * 目標の位置（`SelectionRange` のオブジェクト）では見分けない。CodeMirror は、目標を処理する前に
 * 文書が変わると（実行中に字下げのコマンドを打った場合など）、目標を写し直して別のオブジェクトにする。
 * 余白の値は、写し直しても引き継がれる。この目標は必ず `followScrollHandler` が引き受けるので、
 * 横の余白はスクロールには使われない。ほかでは使わない負の値を印にする。
 */
const FOLLOW_TARGET_X_MARGIN = -1;

/**
 * `line` 行目（1 始まり）を枠の中に見せるのに要るスクロール量。行の外側に 1 行分の余白を取る。
 * 見えているとき、文書に無い行、枠の高さが測れないときは 0。配置を読む。
 */
function deltaToRevealLine(view: EditorView, line: number): number {
  if (line < 1 || line > view.state.doc.lines) {
    return 0;
  }
  const block = view.lineBlockAt(view.state.doc.line(line).from);
  const scroller = view.scrollDOM;
  // 文書の先頭を 0 とした、見えている範囲。
  const visibleTop = scroller.getBoundingClientRect().top - view.documentTop;
  const visibleBottom = visibleTop + scroller.clientHeight;
  return scrollDeltaToReveal(block.top, block.bottom, visibleTop, visibleBottom, block.height);
}

/**
 * 実行中の行を見せるスクロールの目標（`FOLLOW_TARGET_X_MARGIN` の印があるもの）を、CodeMirror の
 * 代わりに処理する。CodeMirror の既定の処理は、ページ全体もスクロールする（エディタが画面の外に
 * あれば、画面が飛ぶ）。ここでは枠の中だけを、実行中の行がまだ見えていなければ動かす（目標を
 * 渡したときに、もう動かしてある。目標を渡した後で印が消えていれば、何もしない）。
 * ほかの目標（カーソルの移動、エラーの行へ移るときなど）は、CodeMirror に任せる。
 */
const followScrollHandler = EditorView.scrollHandler.of((view, _range, options) => {
  if (options.xMargin !== FOLLOW_TARGET_X_MARGIN) {
    return false;
  }
  const { currentLine } = executionMarksOf(view.state);
  const delta = currentLine === undefined ? 0 : deltaToRevealLine(view, currentLine);
  if (delta !== 0) {
    view.scrollDOM.scrollTop += delta;
  }
  return true;
});

/**
 * 画面の上に残る帯（操作の帯。docs/architecture.md SU1-3）が、エディタの上の端を覆っているぶんを、
 * CodeMirror に伝える。CodeMirror が行を見せるとき（カーソルの移動、エラーの行へ移るとき）に、
 * 行が帯の下に入らない。帯の高さは、ページの根の要素のスクロールの余白（`useScrollPadding` が入れる）から読む。
 * 帯がエディタを覆っていなければ、何も変えない。実行中の行を追いかける動き（`followScrollHandler`）は、
 * 枠の中だけを動かすもので、これを使わない。
 */
const stickyBarMargins = EditorView.scrollMargins.of((view) => {
  const root = view.dom.ownerDocument.documentElement;
  const overlay = Number.parseFloat(getComputedStyle(root).scrollPaddingTop);
  const frame = view.dom.getBoundingClientRect();
  const top = coveredTop(overlay, frame.top, frame.height);
  return top > 0 ? { top } : null;
});

/**
 * 読み上げ用の名前を入れる場所。言語を切り替えたときに、名前だけを入れ替える
 * （エディタを作り直すと、元に戻す操作の履歴・カーソル・スクロールの位置が消える）。
 */
const labelCompartment = new Compartment();

/** 入力欄としての属性（読み上げ用の名前と、綴りの検査などを切ること）。 */
function contentAttributes(label: string): Extension {
  return EditorView.contentAttributes.of({
    'aria-label': label,
    spellcheck: 'false',
    autocapitalize: 'off',
    autocorrect: 'off',
  });
}

function extensions(
  callbacks: SourceEditorCallbacks,
  options: SourceEditorOptions,
  marks: ExecutionMarks,
): Extension {
  return [
    editorTheme,
    history(),
    drawSelection(),
    sourceMarks((line) => callbacks.onToggleBreakpoint(line), marks),
    followScrollHandler,
    stickyBarMargins,
    asmHighlight(),
    keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          callbacks.onAssemble();
          return true;
        },
      },
      {
        key: 'F9',
        run: (view) => {
          const { head } = view.state.selection.main;
          callbacks.onToggleBreakpoint(view.state.doc.lineAt(head).number);
          return true;
        },
      },
      {
        key: 'Tab',
        run: (view) => {
          view.dispatch(insertSoftTab(view.state));
          return true;
        },
      },
      ...defaultKeymap,
      ...historyKeymap,
    ]),
    EditorState.tabSize.of(8),
    labelCompartment.of(contentAttributes(options.label)),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        callbacks.onChange(update.state.doc.toString());
      }
    }),
  ];
}

/** エディタの状態を作る（DOM が無くても作れるので、テストから直接使える）。 */
export function createSourceEditorState(
  source: string,
  callbacks: SourceEditorCallbacks,
  options: SourceEditorOptions,
  marks: ExecutionMarks = NO_EXECUTION_MARKS,
): EditorState {
  return EditorState.create({ doc: source, extensions: extensions(callbacks, options, marks) });
}

/** `parent` の中にエディタを作る。 */
export function createSourceEditorView(
  parent: HTMLElement,
  callbacks: SourceEditorCallbacks,
  options: SourceEditorOptions,
): SourceEditorController {
  const view = new EditorView({
    parent,
    state: createSourceEditorState('', callbacks, options),
  });
  return new SourceEditorController(view, callbacks, options);
}

/** React から見たエディタ。値と印を渡すと、変わったところだけを反映する。 */
export class SourceEditorController {
  /** 今の読み上げ用の名前（`setLabel` で変わる）。 */
  private label: string;

  constructor(
    readonly view: EditorView,
    private readonly callbacks: SourceEditorCallbacks,
    options: SourceEditorOptions,
  ) {
    this.label = options.label;
  }

  /** 今の全文。 */
  get source(): string {
    return this.view.state.doc.toString();
  }

  /**
   * 外で決まったソース（サンプルの読み込みなど）を入れる。今の内容と同じなら何もしない。
   *
   * 文書ごと入れ替えるので、元に戻す操作の履歴は消える（前のプログラムには戻らない）。
   * 実行に関わる印は引き継ぎ、エラーの印は消す。`onChange` は呼ばれない。
   */
  setSource(source: string): void {
    if (source === this.source) {
      return;
    }
    const marks = executionMarksOf(this.view.state);
    this.view.setState(createSourceEditorState(source, this.callbacks, { label: this.label }, marks));
  }

  /**
   * 実行に関わる印を入れ替える。実行中の行が変わって枠の外にあれば、枠の中だけを
   * スクロールして見えるようにする。ページ全体は動かさない（ほかのパネルを見ているあいだに、
   * 画面が飛ばないように）。
   *
   * スクロールは、印を付け替えるのと同じときに行う。連続実行中は、印がフレームの処理
   * （requestAnimationFrame）の中で届くので、CodeMirror の測り直しに任せると次のフレームになり、
   * 印だけが先に画面に出る（1 フレーム遅れる）。動かした先の行は、まだ描かれていないことがあるので、
   * 余白の行（動かした後に枠の端に来る行）をスクロールの目標として渡す。CodeMirror は、目標を渡されると、
   * その行が入るように描く範囲をその場で決め直して描く。目標は後で `followScrollHandler` が受け取る
   * （目標に付けた印で見分ける）。
   */
  setExecutionMarks(marks: ExecutionMarks): void {
    const { view } = this;
    const previous = executionMarksOf(view.state);
    if (sameExecutionMarks(previous, marks)) {
      return;
    }
    const line = marks.currentLine;
    // 配置は、DOM を書き換える前（印を付け替える前）に読む。
    const delta = line !== undefined && line !== previous.currentLine ? deltaToRevealLine(view, line) : 0;
    if (line === undefined || delta === 0) {
      view.dispatch({ effects: setExecutionMarks.of(marks) });
      return;
    }
    const { doc } = view.state;
    // 下へ動かすなら次の行、上へ動かすなら前の行が、動かした後の枠の端に来る。
    const marginLine = Math.min(Math.max(line + Math.sign(delta), 1), doc.lines);
    const target = EditorView.scrollIntoView(doc.line(marginLine).from, {
      xMargin: FOLLOW_TARGET_X_MARGIN,
    });
    view.dispatch({ effects: [setExecutionMarks.of(marks), target] });
    view.scrollDOM.scrollTop += delta;
  }

  /**
   * 読み上げ用の名前を入れ替える（言語の切り替え）。文書・元に戻す操作の履歴・カーソル・
   * 印はそのまま。今の名前と同じなら何もしない。
   */
  setLabel(label: string): void {
    if (label === this.label) {
      return;
    }
    this.label = label;
    this.view.dispatch({ effects: labelCompartment.reconfigure(contentAttributes(label)) });
  }

  /** エラーの行（1 始まり）を入れ替える。 */
  setErrorLines(lines: readonly number[]): void {
    if (lines.length === 0 && errorLinesIn(this.view.state).length === 0) {
      return;
    }
    this.view.dispatch({ effects: setErrorLines.of(lines) });
  }

  /** `line` 行目（1 始まり）にカーソルを置いて、見えるように動かす。 */
  revealLine(line: number): void {
    const { doc } = this.view.state;
    const target = Number.isInteger(line) ? Math.min(Math.max(line, 1), doc.lines) : 1;
    const position = doc.line(target).from;
    this.view.dispatch({
      selection: { anchor: position },
      effects: EditorView.scrollIntoView(position, { y: 'center' }),
    });
    this.view.focus();
  }

  destroy(): void {
    this.view.destroy();
  }
}
