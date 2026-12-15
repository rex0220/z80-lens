// CodeMirror のエディタを作り、外（React）から渡された値を反映する。
//
// CodeMirror に触るのは src/ui/editor/ の中だけにする（docs/architecture.md P2-9）。

import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import type { Extension } from '@codemirror/state';
import { EditorView, drawSelection, keymap } from '@codemirror/view';
import { scrollDeltaToReveal } from '../model/scroll';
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
    EditorView.contentAttributes.of({
      'aria-label': options.label,
      spellcheck: 'false',
      autocapitalize: 'off',
      autocorrect: 'off',
    }),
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

/**
 * 何もしない測り。測り直しの書き込みの段でこれを頼むと、CodeMirror は同じ測り直しを
 * もう一度回し、そのときのスクロール位置で描く行の範囲を決め直す。
 */
const REMEASURE = { read: (): void => undefined };

/** React から見たエディタ。値と印を渡すと、変わったところだけを反映する。 */
export class SourceEditorController {
  constructor(
    readonly view: EditorView,
    private readonly callbacks: SourceEditorCallbacks,
    private readonly options: SourceEditorOptions,
  ) {}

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
    this.view.setState(createSourceEditorState(source, this.callbacks, this.options, marks));
  }

  /** 実行に関わる印を入れ替える。実行中の行が変わったら、その行が見えるように動かす。 */
  setExecutionMarks(marks: ExecutionMarks): void {
    const { state } = this.view;
    const previous = executionMarksOf(state);
    if (sameExecutionMarks(previous, marks)) {
      return;
    }
    this.view.dispatch({ effects: setExecutionMarks.of(marks) });
    if (marks.currentLine !== undefined && marks.currentLine !== previous.currentLine) {
      this.keepCurrentLineVisible();
    }
  }

  /**
   * 実行中の行がエディタの枠の外にあれば、枠の中だけをスクロールして見えるようにする。
   * ページ全体は動かさない（ほかのパネルを見ているあいだに、画面が飛ばないように）。
   */
  private keepCurrentLineVisible(): void {
    this.view.requestMeasure({
      read: (view) => {
        const { currentLine } = executionMarksOf(view.state);
        if (currentLine === undefined || currentLine < 1 || currentLine > view.state.doc.lines) {
          return undefined;
        }
        const block = view.lineBlockAt(view.state.doc.line(currentLine).from);
        const scroller = view.scrollDOM;
        // 文書の先頭を 0 とした、見えている範囲。
        const visibleTop = scroller.getBoundingClientRect().top - view.documentTop;
        const visibleBottom = visibleTop + scroller.clientHeight;
        return scrollDeltaToReveal(block.top, block.bottom, visibleTop, visibleBottom, block.height);
      },
      write: (delta, view) => {
        if (delta !== undefined && delta !== 0) {
          view.scrollDOM.scrollTop += delta;
          // CodeMirror は、この測り直しの始めのスクロール位置で、描く行の範囲を決め終えている。
          // 動かした位置で決め直させる（同じ測り直しの中で、もう一度測らせる）。
          view.requestMeasure(REMEASURE);
        }
      },
    });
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
