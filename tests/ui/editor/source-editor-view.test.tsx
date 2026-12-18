import { indentMore, redo, undo } from '@codemirror/commands';
import { EditorSelection, SelectionRange, StateEffect } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import {
  NO_EXECUTION_MARKS,
  decoratedLines,
  errorLinesIn,
  executionMarksOf,
  gutterMarkersIn,
} from '../../../src/ui/editor/marks';
import type { ExecutionMarks } from '../../../src/ui/editor/marks';
import { createSourceEditorView } from '../../../src/ui/editor/source-editor-view';
import type { SourceEditorController } from '../../../src/ui/editor/source-editor-view';

// エディタの画面側（CodeMirror の EditorView）を happy-dom の上で動かして確かめる。
// 見た目（色、スクロール、クリックした行の判定）は実際のブラウザで確かめる。
//
// happy-dom は、選択範囲が変わったことを知らせるイベントを、その場で（同期で）発火させる。
// エディタにフォーカスがあると、CodeMirror が画面を更新している最中にそのイベントが届いて
// 例外になる（実際のブラウザは後から発火させるので起きない）。そのため、フォーカスを移す操作
// （revealLine、本文のクリック）の後に、同じエディタをさらに操作するテストは書かない。

const CURRENT = 'cm-z80-current-line';
const DOC = 'line1\nline2\nline3\nline4\nline5';

interface Harness {
  readonly editor: SourceEditorController;
  readonly host: HTMLElement;
  readonly changes: string[];
  readonly toggles: number[];
  assembles: number;
}

const created: SourceEditorController[] = [];

function create(source = DOC): Harness {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const harness: Harness = {
    host,
    changes: [],
    toggles: [],
    assembles: 0,
    editor: createSourceEditorView(
      host,
      {
        onChange: (text) => harness.changes.push(text),
        onToggleBreakpoint: (line) => harness.toggles.push(line),
        onAssemble: () => {
          harness.assembles += 1;
        },
      },
      { label: 'テスト用のエディタ' },
    ),
  };
  created.push(harness.editor);
  harness.editor.setSource(source);
  return harness;
}

afterEach(() => {
  for (const editor of created.splice(0)) {
    editor.destroy();
  }
  document.body.replaceChildren();
});

function marks(partial: Partial<ExecutionMarks>): ExecutionMarks {
  return { ...NO_EXECUTION_MARKS, ...partial };
}

/** 利用者の入力のかわりに、文書を書き換える。 */
function type(editor: SourceEditorController, from: number, insert: string, to = from): void {
  editor.view.dispatch({ changes: { from, to, insert }, userEvent: 'input.type' });
}

function press(editor: SourceEditorController, init: KeyboardEventInit): boolean {
  return runScopeHandlers(editor.view, new KeyboardEvent('keydown', init), 'editor');
}

describe('作った直後', () => {
  it('渡した場所の中にエディタができ、読み上げ用の名前が付く', () => {
    const { host, editor } = create();
    expect(host.querySelector('.cm-editor')).not.toBeNull();
    expect(editor.view.contentDOM.getAttribute('aria-label')).toBe('テスト用のエディタ');
    expect(editor.view.contentDOM.getAttribute('spellcheck')).toBe('false');
    expect(EditorView.findFromDOM(host)).toBe(editor.view);
  });

  it('行番号と、ブレークポイントの印の列がある', () => {
    const { host } = create();
    expect(host.querySelector('.cm-lineNumbers')).not.toBeNull();
    expect(host.querySelector('.cm-z80-breakpoint-gutter')).not.toBeNull();
  });

  it('最初に入れたソースでは、onChange を呼ばない', () => {
    const { editor, changes } = create();
    expect(editor.source).toBe(DOC);
    expect(changes).toEqual([]);
  });
});

describe('利用者の編集', () => {
  it('編集のたびに、編集後の全文で onChange を呼ぶ', () => {
    const { editor, changes } = create('AB');
    type(editor, 1, 'x');
    type(editor, 0, '\n');
    expect(changes).toEqual(['AxB', '\nAxB']);
    expect(editor.source).toBe('\nAxB');
  });

  it('カーソルの移動だけでは呼ばない', () => {
    const { editor, changes } = create();
    editor.view.dispatch({ selection: { anchor: 3 } });
    expect(changes).toEqual([]);
  });

  it('元に戻す・やり直すでも呼ぶ', () => {
    const { editor, changes } = create('AB');
    type(editor, 2, 'C');
    expect(undo(editor.view)).toBe(true);
    expect(redo(editor.view)).toBe(true);
    expect(changes).toEqual(['ABC', 'AB', 'ABC']);
  });
});

describe('setSource', () => {
  it('文書を入れ替える。onChange は呼ばない', () => {
    const { editor, changes } = create();
    editor.setSource('new\nsource');
    expect(editor.source).toBe('new\nsource');
    expect(changes).toEqual([]);
  });

  it('今の内容と同じなら、何もしない（カーソルも履歴もそのまま）', () => {
    const { editor } = create('AB');
    type(editor, 2, 'C');
    editor.view.dispatch({ selection: { anchor: 1 } });
    const before = editor.view.state;
    editor.setSource('ABC');
    expect(editor.view.state).toBe(before);
    expect(undo(editor.view)).toBe(true);
    expect(editor.source).toBe('AB');
  });

  it('入れ替えた後は、前の文書へは「元に戻す」で戻らない', () => {
    const { editor, changes } = create('AB');
    type(editor, 2, 'C');
    editor.setSource('other');
    expect(undo(editor.view)).toBe(false);
    expect(editor.source).toBe('other');
    expect(changes).toEqual(['ABC']);
  });

  it('入れ替えた後の編集も、onChange に届く', () => {
    const { editor, changes } = create('AB');
    editor.setSource('other');
    type(editor, 5, '!');
    expect(changes).toEqual(['other!']);
  });

  it('実行に関わる印は引き継ぎ、エラーの印は消す', () => {
    const { editor } = create();
    editor.setExecutionMarks(marks({ currentLine: 2, breakpointLines: [3], breakableLines: [2, 3] }));
    editor.setErrorLines([4]);
    editor.setSource('a\nb\nc');
    expect(executionMarksOf(editor.view.state).currentLine).toBe(2);
    expect(decoratedLines(editor.view.state, CURRENT)).toEqual([2]);
    expect(gutterMarkersIn(editor.view.state)).toEqual([
      [2, false],
      [3, true],
    ]);
    expect(errorLinesIn(editor.view.state)).toEqual([]);
  });

  it('空のソースにもできる', () => {
    const { editor } = create();
    editor.setSource('');
    expect(editor.source).toBe('');
    expect(editor.view.state.doc.lines).toBe(1);
  });
});

describe('setLabel（言語の切り替え）', () => {
  it('その場で読み上げ用の名前だけを入れ替える（エディタ・文書・カーソル・元に戻す履歴・印はそのまま）', () => {
    const { editor, changes } = create('AB\nCD');
    const content = editor.view.contentDOM;
    type(editor, 2, '!');
    editor.setExecutionMarks(marks({ currentLine: 2, breakpointLines: [2], breakableLines: [1, 2] }));
    editor.setErrorLines([1]);
    editor.view.dispatch({ selection: { anchor: 1 } });

    editor.setLabel('Assembly source');
    expect(editor.view.contentDOM).toBe(content);
    expect(content.getAttribute('aria-label')).toBe('Assembly source');
    expect(content.getAttribute('spellcheck')).toBe('false');
    expect(content.getAttribute('autocapitalize')).toBe('off');
    expect(content.getAttribute('autocorrect')).toBe('off');
    expect(editor.source).toBe('AB!\nCD');
    expect(editor.view.state.selection.main.head).toBe(1);
    expect(executionMarksOf(editor.view.state).currentLine).toBe(2);
    expect(errorLinesIn(editor.view.state)).toEqual([1]);
    expect(changes).toEqual(['AB!\nCD']);

    expect(undo(editor.view)).toBe(true);
    expect(editor.source).toBe('AB\nCD');
  });

  it('今の名前と同じなら、何もしない（状態も同じもの）', () => {
    const { editor } = create();
    const before = editor.view.state;
    editor.setLabel('テスト用のエディタ');
    expect(editor.view.state).toBe(before);
  });

  it('入れ替えた後に setSource で文書を入れ替えても、新しい名前のまま', () => {
    const { editor } = create();
    editor.setLabel('Assembly source');
    editor.setSource('other');
    expect(editor.view.contentDOM.getAttribute('aria-label')).toBe('Assembly source');
    editor.setLabel('テスト用のエディタ');
    editor.setSource('again');
    expect(editor.view.contentDOM.getAttribute('aria-label')).toBe('テスト用のエディタ');
  });
});

describe('setExecutionMarks', () => {
  it('印を入れ替える', () => {
    const { editor } = create();
    editor.setExecutionMarks(marks({ currentLine: 3, breakpointLines: [5], breakableLines: [3, 5] }));
    expect(decoratedLines(editor.view.state, CURRENT)).toEqual([3]);
    expect(gutterMarkersIn(editor.view.state)).toEqual([
      [3, false],
      [5, true],
    ]);
  });

  it('画面にも出る（実行中の行のクラスが、その行に付く）', () => {
    const { editor, host } = create();
    editor.setExecutionMarks(marks({ currentLine: 3 }));
    const lines = Array.from(host.querySelectorAll('.cm-z80-current-line'), (line) => line.textContent);
    expect(lines).toEqual(['line3']);
  });

  it('行番号の横に、ブレークポイントの印と、置ける行の印が出る', () => {
    const { editor, host } = create();
    editor.setExecutionMarks(marks({ currentLine: 2, breakpointLines: [4], breakableLines: [2, 3, 4] }));
    // 幅を決めるための見えない印（cm-gutterElement のうち、行に対応しないもの）は数えない。
    const visible = (selector: string): number =>
      Array.from(host.querySelectorAll(`.cm-z80-breakpoint-gutter ${selector}`)).filter(
        (marker) => (marker.closest<HTMLElement>('.cm-gutterElement')?.style.visibility ?? '') !== 'hidden',
      ).length;
    expect(visible('.cm-z80-breakpoint')).toBe(1);
    expect(visible('.cm-z80-breakable')).toBe(2);
  });

  it('実行中の行は、行番号にも印が付く', () => {
    const { editor, host } = create();
    editor.setExecutionMarks(marks({ currentLine: 3 }));
    const numbers = Array.from(
      host.querySelectorAll('.cm-lineNumbers .cm-z80-current-gutter'),
      (element) => element.textContent,
    );
    expect(numbers).toEqual(['3']);
    expect(host.querySelectorAll('.cm-z80-error-gutter')).toHaveLength(0);
  });

  it('中身が同じ印なら、何もしない（連続実行中に毎フレーム呼ばれるため）', () => {
    const { editor } = create();
    editor.setExecutionMarks(marks({ currentLine: 3, breakpointLines: [5] }));
    const before = editor.view.state;
    editor.setExecutionMarks(marks({ currentLine: 3, breakpointLines: [5] }));
    expect(editor.view.state).toBe(before);
    editor.setExecutionMarks(marks({ currentLine: 4, breakpointLines: [5] }));
    expect(editor.view.state).not.toBe(before);
  });

  it('onChange は呼ばない', () => {
    const { editor, changes } = create();
    editor.setExecutionMarks(marks({ currentLine: 3 }));
    editor.setExecutionMarks(NO_EXECUTION_MARKS);
    expect(changes).toEqual([]);
    expect(decoratedLines(editor.view.state, CURRENT)).toEqual([]);
  });

  it('文書に無い行を渡しても壊れない', () => {
    const { editor } = create();
    editor.setExecutionMarks(marks({ currentLine: 99, breakpointLines: [0, 99] }));
    expect(decoratedLines(editor.view.state, CURRENT)).toEqual([]);
    expect(gutterMarkersIn(editor.view.state)).toEqual([]);
  });
});

describe('実行中の行を見せるスクロール', () => {
  // happy-dom には配置が無いので、枠の高さと、文書の先頭の位置（スクロールした分だけ上へずれる）を
  // 決めておく。行の位置は、CodeMirror の見積もり（lineBlockAt）をそのまま使う。
  // 連続実行中は印がフレームの処理の中で届くので、スクロールは測り直しを待たず、その場で行う。
  // そのため、ここでは測り直しを動かさずに確かめる。
  const FRAME_HEIGHT = 120;
  /** CodeMirror の既定のスクロールの目標の決め方（カーソルの移動などで使う値）。 */
  const DEFAULT_SCROLL = { x: 'nearest', y: 'nearest', xMargin: 5, yMargin: 5 } as const;

  /** スクロールの目標（`EditorView.scrollIntoView` の効果の値と、`scrollHandler` に渡るもの）。 */
  interface ScrollRequest {
    readonly range: SelectionRange;
    readonly x: 'nearest' | 'start' | 'end' | 'center';
    readonly y: 'nearest' | 'start' | 'end' | 'center';
    readonly xMargin: number;
    readonly yMargin: number;
  }

  function isScrollRequest(value: unknown): value is ScrollRequest {
    return (
      typeof value === 'object' &&
      value !== null &&
      'range' in value &&
      value.range instanceof SelectionRange &&
      'xMargin' in value &&
      typeof value.xMargin === 'number'
    );
  }

  function stubLayout(view: EditorView, height = FRAME_HEIGHT): void {
    const scroller = view.scrollDOM;
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: height });
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 400, height);
    Object.defineProperty(view, 'documentTop', { configurable: true, get: () => -scroller.scrollTop });
  }

  function numberedLines(count: number): string {
    return Array.from({ length: count }, (_, index) => `line${index + 1}`).join('\n');
  }

  function blockOf(view: EditorView, line: number): { top: number; bottom: number; height: number } {
    return view.lineBlockAt(view.state.doc.line(line).from);
  }

  function renderedLines(host: HTMLElement): (string | null)[] {
    return Array.from(host.querySelectorAll('.cm-line'), (line) => line.textContent);
  }

  /** CodeMirror に渡されたスクロールの目標を集める。 */
  function collectScrollTargets(view: EditorView): ScrollRequest[] {
    const requests: ScrollRequest[] = [];
    view.dispatch({
      effects: StateEffect.appendConfig.of(
        EditorView.updateListener.of((update) => {
          for (const transaction of update.transactions) {
            for (const effect of transaction.effects) {
              const value: unknown = effect.value;
              if (isScrollRequest(value)) {
                requests.push(value);
              }
            }
          }
        }),
      ),
    });
    return requests;
  }

  /**
   * CodeMirror が次の測り直しで処理するために持っている目標（文書が変われば、写し直したもの）。
   * CodeMirror の内部（6.44.3 の `viewState.scrollTarget`）を読む。形が変わったら、ここで失敗する。
   */
  function pendingScrollTarget(view: EditorView): ScrollRequest | null {
    const viewState: unknown = Reflect.get(view, 'viewState');
    if (typeof viewState !== 'object' || viewState === null || !('scrollTarget' in viewState)) {
      throw new Error('CodeMirror の内部の形が変わった（viewState.scrollTarget が無い）');
    }
    const target: unknown = viewState.scrollTarget;
    if (target === null) {
      return null;
    }
    if (!isScrollRequest(target)) {
      throw new Error('CodeMirror の内部の形が変わった（scrollTarget の形）');
    }
    return target;
  }

  function onlyTarget(targets: readonly ScrollRequest[]): ScrollRequest {
    expect(targets).toHaveLength(1);
    const target = targets[0];
    if (target === undefined) {
      throw new Error('目標が無い');
    }
    return target;
  }

  /** CodeMirror が測り直しで目標を処理するときと同じように、`scrollHandler` を呼ぶ。 */
  function handleScroll(view: EditorView, request: ScrollRequest): boolean {
    return view.state.facet(EditorView.scrollHandler).some((handler) => handler(view, request.range, request));
  }

  it('枠の下へ外れたら、印を付け替えたその場で、行と余白（1 行分）を見せる量だけ動かす', () => {
    const { editor } = create(numberedLines(100));
    const { view } = editor;
    stubLayout(view);
    editor.setExecutionMarks(marks({ currentLine: 50 }));
    const block = blockOf(view, 50);
    expect(view.scrollDOM.scrollTop).toBe(block.bottom + block.height - FRAME_HEIGHT);
  });

  it('上へ外れたときも、その場で、行と余白を見せる量だけ戻す', () => {
    const { editor } = create(numberedLines(100));
    const { view } = editor;
    stubLayout(view);
    view.scrollDOM.scrollTop = blockOf(view, 60).top;
    editor.setExecutionMarks(marks({ currentLine: 10 }));
    const block = blockOf(view, 10);
    expect(view.scrollDOM.scrollTop).toBe(block.top - block.height);
  });

  it('枠の中に見えていれば動かさない。実行中の行が変わらなければ、枠の外にあっても動かさない', () => {
    const { editor } = create(numberedLines(100));
    const { view } = editor;
    stubLayout(view);
    const targets = collectScrollTargets(view);
    editor.setExecutionMarks(marks({ currentLine: 2 }));
    expect(view.scrollDOM.scrollTop).toBe(0);
    expect(targets).toEqual([]);

    editor.setExecutionMarks(marks({ currentLine: 50 }));
    view.scrollDOM.scrollTop = 0; // 利用者が上へ戻した
    editor.setExecutionMarks(marks({ currentLine: 50, breakpointLines: [3] }));
    expect(view.scrollDOM.scrollTop).toBe(0);
  });

  it('枠の高さが測れない（0）ときは動かさず、目標も渡さない', () => {
    const { editor } = create(numberedLines(100));
    const { view } = editor;
    stubLayout(view, 0);
    const targets = collectScrollTargets(view);
    editor.setExecutionMarks(marks({ currentLine: 50 }));
    expect(view.scrollDOM.scrollTop).toBe(0);
    expect(targets).toEqual([]);
  });

  it('動かした先の行と余白の行を、その場で描く（描く範囲を CodeMirror に決め直させる）', () => {
    const { editor, host } = create(numberedLines(400));
    const { view } = editor;
    stubLayout(view);
    expect(renderedLines(host)).not.toContain('line300');

    editor.setExecutionMarks(marks({ currentLine: 300 }));
    expect(renderedLines(host)).toEqual(expect.arrayContaining(['line300', 'line301']));
    expect(host.querySelector(`.${CURRENT}`)?.textContent).toBe('line300');

    editor.setExecutionMarks(marks({ currentLine: 20 }));
    expect(renderedLines(host)).toEqual(expect.arrayContaining(['line19', 'line20']));
    expect(view.scrollDOM.scrollTop).toBe(blockOf(view, 19).top);
  });

  it('余白の行は文書の中に収める（先頭の行・最後の行では、その行を目標にする）', () => {
    const { editor } = create(numberedLines(400));
    const { view } = editor;
    stubLayout(view);
    const targets = collectScrollTargets(view);
    editor.setExecutionMarks(marks({ currentLine: 400 }));
    view.scrollDOM.scrollTop = blockOf(view, 200).top;
    editor.setExecutionMarks(marks({ currentLine: 1 }));
    expect(targets.map((target) => target.range.head)).toEqual([view.state.doc.line(400).from, 0]);
    // 先頭の行が枠に入る（ブラウザはスクロール位置を 0 で止めるが、happy-dom は負の値のまま持つ）。
    expect(view.scrollDOM.scrollTop).toBeLessThanOrEqual(blockOf(view, 1).top);
  });

  it('渡した目標は、後で CodeMirror から届いたときに引き受け、枠の中だけを確かめる（ページは動かさない）', () => {
    const { editor } = create(numberedLines(100));
    const { view } = editor;
    stubLayout(view);
    const targets = collectScrollTargets(view);
    editor.setExecutionMarks(marks({ currentLine: 50 }));
    const revealed = view.scrollDOM.scrollTop;
    const target = onlyTarget(targets);
    // 余白の行（下へ動かしたので、次の行）を目標にする。
    expect(target.range.head).toBe(view.state.doc.line(51).from);
    // 動かした後の配置のままなら、引き受けて、何もしない。
    expect(handleScroll(view, target)).toBe(true);
    expect(view.scrollDOM.scrollTop).toBe(revealed);

    // 届くまでのあいだに枠が動いていたら、もう一度見せる。
    view.scrollDOM.scrollTop = 0;
    expect(handleScroll(view, target)).toBe(true);
    expect(view.scrollDOM.scrollTop).toBe(revealed);
  });

  it('目標を処理する前に文書が変わっても（字下げなど）、CodeMirror が写し直した目標を引き受ける', () => {
    const { editor } = create(numberedLines(400));
    const { view } = editor;
    stubLayout(view);
    editor.setExecutionMarks(marks({ currentLine: 300 }));
    const before = pendingScrollTarget(view);
    const revealed = view.scrollDOM.scrollTop;

    // Mod-] と同じコマンド。文書を変えるが、自分ではスクロールの目標を渡さない。
    expect(indentMore(view)).toBe(true);
    const after = pendingScrollTarget(view);
    if (before === null || after === null) {
      throw new Error('目標が無い');
    }
    expect(after.range).not.toBe(before.range);
    expect(after.range.head).toBeGreaterThan(before.range.head);
    // CodeMirror の既定の処理（ページ全体もスクロールする）へ回さない。
    expect(handleScroll(view, after)).toBe(true);
    expect(view.scrollDOM.scrollTop).toBe(revealed);
  });

  it('編集で実行中の印が消えた後に届いても、引き受けて、何もしない', () => {
    const { editor } = create(numberedLines(400));
    const { view } = editor;
    stubLayout(view);
    editor.setExecutionMarks(marks({ currentLine: 300 }));
    view.dispatch({ changes: { from: 0, insert: '; comment\n' } });
    editor.setExecutionMarks(NO_EXECUTION_MARKS);
    const pending = pendingScrollTarget(view);
    if (pending === null) {
      throw new Error('目標が無い');
    }
    view.scrollDOM.scrollTop = 0;
    expect(handleScroll(view, pending)).toBe(true);
    expect(view.scrollDOM.scrollTop).toBe(0);
  });

  it('ほかの目標（カーソルの移動、エラーの行へ移るとき）は、同じ位置でも CodeMirror に任せる', () => {
    const { editor } = create(numberedLines(100));
    const { view } = editor;
    stubLayout(view);
    const targets = collectScrollTargets(view);
    editor.setExecutionMarks(marks({ currentLine: 50 }));
    const revealed = view.scrollDOM.scrollTop;
    const follow = onlyTarget(targets);

    expect(handleScroll(view, { ...DEFAULT_SCROLL, range: EditorSelection.cursor(0) })).toBe(false);
    expect(handleScroll(view, { ...DEFAULT_SCROLL, range: follow.range })).toBe(false);
    expect(handleScroll(view, { ...DEFAULT_SCROLL, y: 'center', range: follow.range })).toBe(false);
    expect(view.scrollDOM.scrollTop).toBe(revealed);

    // 実際にカーソルを同じ位置へ動かしたときに CodeMirror が持つ目標も、任せる。
    view.dispatch({ selection: EditorSelection.single(follow.range.head), scrollIntoView: true });
    const cursor = pendingScrollTarget(view);
    if (cursor === null) {
      throw new Error('目標が無い');
    }
    expect(cursor.range.head).toBe(follow.range.head);
    expect(handleScroll(view, cursor)).toBe(false);
  });

  it.each([
    ['下', 0, 200],
    ['上', 300, 200],
  ] as const)('枠が 1.5 行分しか無くても、%sへ追うときに行を通り越さず、届いた目標で逆へ動かさない', (_, from, line) => {
    const { editor } = create(numberedLines(400));
    const { view } = editor;
    const block = blockOf(view, line);
    const height = block.height * 1.5;
    stubLayout(view, height);
    view.scrollDOM.scrollTop = blockOf(view, from + 1).top;
    const targets = collectScrollTargets(view);
    editor.setExecutionMarks(marks({ currentLine: line }));
    const first = view.scrollDOM.scrollTop;
    expect(first).toBeLessThanOrEqual(block.top);
    expect(first + height).toBeGreaterThanOrEqual(block.bottom);
    expect(handleScroll(view, onlyTarget(targets))).toBe(true);
    expect(view.scrollDOM.scrollTop).toBe(first);
  });
});

describe('setErrorLines', () => {
  it('エラーの行に印を付け、画面にも出る', () => {
    const { editor, host } = create();
    editor.setErrorLines([2, 4]);
    expect(errorLinesIn(editor.view.state)).toEqual([2, 4]);
    const lines = Array.from(host.querySelectorAll('.cm-z80-error-line'), (line) => line.textContent);
    expect(lines).toEqual(['line2', 'line4']);
    const numbers = Array.from(
      host.querySelectorAll('.cm-lineNumbers .cm-z80-error-gutter'),
      (element) => element.textContent,
    );
    expect(numbers).toEqual(['2', '4']);
  });

  it('編集すると、印が文に付いたまま動く', () => {
    const { editor } = create();
    editor.setErrorLines([3]);
    type(editor, 0, '; new line\n');
    expect(errorLinesIn(editor.view.state)).toEqual([4]);
  });

  it('同じ行番号をもう一度渡すと、その行番号に付け直す（アセンブルし直したとき）', () => {
    const { editor } = create();
    editor.setErrorLines([3]);
    type(editor, 0, '; new line\n');
    editor.setErrorLines([3]);
    expect(errorLinesIn(editor.view.state)).toEqual([3]);
  });

  it('空にすると消える。もともと無ければ何もしない', () => {
    const { editor } = create();
    const before = editor.view.state;
    editor.setErrorLines([]);
    expect(editor.view.state).toBe(before);
    editor.setErrorLines([2]);
    editor.setErrorLines([]);
    expect(errorLinesIn(editor.view.state)).toEqual([]);
  });
});

describe('色分け', () => {
  const SOURCE = '; title\nLOOP:   LD   A,0x12\n        DB   "hi"\n';

  function classesOf(host: HTMLElement): string[] {
    return Array.from(host.querySelectorAll('.cm-content [class*="cm-z80-"]'), (element) => {
      const kind = Array.from(element.classList).find((name) => name.startsWith('cm-z80-')) ?? '';
      return `${kind.replace('cm-z80-', '')}:${element.textContent}`;
    });
  }

  it('字句ごとに、種類を表すクラスが付く', () => {
    const { host } = create(SOURCE);
    expect(classesOf(host)).toEqual([
      'comment:; title',
      'label:LOOP:',
      'mnemonic:LD',
      'number:0x12',
      'directive:DB',
      'string:"hi"',
    ]);
  });

  it('編集すると、色分けもやり直す', () => {
    const { editor, host } = create(SOURCE);
    type(editor, editor.view.state.doc.length, '        HALT\n');
    expect(classesOf(host)).toContain('mnemonic:HALT');
    // 先頭の ; を消すと、コメントではなくなる。
    type(editor, 0, '', 1);
    expect(classesOf(host)).not.toContain('comment:; title');
    expect(classesOf(host)).toContain('mnemonic:LD');
  });

  it('長さの変わらない書き換えでも、色分けをやり直す', () => {
    const { editor, host } = create(SOURCE);
    const from = SOURCE.indexOf('LD');
    type(editor, from, 'XX', from + 2);
    expect(editor.source).toContain('LOOP:   XX   A,0x12');
    expect(classesOf(host)).toEqual([
      'comment:; title',
      'label:LOOP:',
      'number:0x12',
      'directive:DB',
      'string:"hi"',
    ]);
  });

  it('文書を入れ替えても、色分けされる', () => {
    const { editor, host } = create(SOURCE);
    editor.setSource('        NOP\n');
    expect(classesOf(host)).toEqual(['mnemonic:NOP']);
  });
});

describe('revealLine', () => {
  it('その行の先頭にカーソルを置く', () => {
    const { editor } = create();
    editor.revealLine(4);
    const { head, empty } = editor.view.state.selection.main;
    expect(editor.view.state.doc.lineAt(head).number).toBe(4);
    expect(head).toBe(editor.view.state.doc.line(4).from);
    expect(empty).toBe(true);
  });

  it.each([
    [0, 1],
    [-3, 1],
    [6, 5],
    [1000, 5],
    [2.5, 1],
    [Number.NaN, 1],
  ])('文書に無い行 %s は、%i 行目として扱う', (line, expected) => {
    const { editor } = create();
    editor.revealLine(line);
    expect(editor.view.state.doc.lineAt(editor.view.state.selection.main.head).number).toBe(expected);
  });

  it('文書は変えない', () => {
    const { editor, changes } = create();
    editor.revealLine(2);
    expect(editor.source).toBe(DOC);
    expect(changes).toEqual([]);
  });
});

describe('画面の上に残る帯と、行を見せる動き（docs/architecture.md SU1-3）', () => {
  /** エディタの枠の位置を偽り、ページのスクロールの余白を入れて、CodeMirror に伝える余白を読む。 */
  function margins(padding: string | undefined, top: number, height = 528) {
    const { editor } = create();
    const root = document.documentElement;
    if (padding === undefined) {
      root.style.removeProperty('scroll-padding-top');
    } else {
      root.style.setProperty('scroll-padding-top', padding);
    }
    editor.view.dom.getBoundingClientRect = () =>
      ({ x: 0, y: top, top, left: 0, right: 800, bottom: top + height, width: 800, height, toJSON: () => ({}) }) as DOMRect;
    try {
      const providers = editor.view.state.facet(EditorView.scrollMargins);
      expect(providers).toHaveLength(1);
      return providers[0]!(editor.view);
    } finally {
      root.style.removeProperty('scroll-padding-top');
    }
  }

  it('帯がエディタの上を覆っていれば、覆っている高さを、上の余白として伝える', () => {
    expect(margins('94px', -250)).toEqual({ top: 344 });
    expect(margins('94px', 0)).toEqual({ top: 94 });
    expect(margins('173px', 100)).toEqual({ top: 73 });
  });

  it('エディタがすっかり上へ出ていても、余白は枠の高さまで', () => {
    expect(margins('94px', -1000)).toEqual({ top: 528 });
  });

  it('帯がエディタを覆っていなければ、何も伝えない（今までの動きのまま）', () => {
    expect(margins('94px', 444)).toBeNull();
    expect(margins('94px', 94)).toBeNull();
  });

  it('ページにスクロールの余白が無ければ、何も伝えない', () => {
    expect(margins(undefined, -250)).toBeNull();
    expect(margins('0px', -250)).toBeNull();
  });
});

describe('キー操作', () => {
  it('F9 は、カーソルのある行でブレークポイントを切り替える', () => {
    const { editor, toggles } = create();
    editor.view.dispatch({ selection: { anchor: editor.view.state.doc.line(4).from + 2 } });
    expect(press(editor, { key: 'F9' })).toBe(true);
    expect(toggles).toEqual([4]);
    editor.view.dispatch({ selection: { anchor: 0 } });
    press(editor, { key: 'F9' });
    expect(toggles).toEqual([4, 1]);
    expect(editor.source).toBe(DOC);
  });

  it('Ctrl+Enter（macOS は Cmd+Enter）でアセンブルする', () => {
    const harness = create();
    // どちらの修飾キーが効くかは実行環境で決まるので、両方押して 1 回だけ効くことを確かめる。
    const handled = [
      press(harness.editor, { key: 'Enter', ctrlKey: true }),
      press(harness.editor, { key: 'Enter', metaKey: true }),
    ];
    expect(handled.filter(Boolean)).toHaveLength(1);
    expect(harness.assembles).toBe(1);
    expect(harness.editor.source).toBe(DOC);
  });

  it('Enter だけではアセンブルしない（改行になる）', () => {
    const harness = create('AB');
    harness.editor.view.dispatch({ selection: { anchor: 2 } });
    press(harness.editor, { key: 'Enter' });
    expect(harness.assembles).toBe(0);
    expect(harness.editor.source).toBe('AB\n');
  });

  it('Tab は、次のタブ位置までの空白を入れる', () => {
    const { editor, changes } = create('LOOP:');
    editor.view.dispatch({ selection: { anchor: 5 } });
    expect(press(editor, { key: 'Tab' })).toBe(true);
    expect(editor.source).toBe('LOOP:   ');
    expect(changes).toEqual(['LOOP:   ']);
    expect(editor.view.state.selection.main.head).toBe(8);
  });

  it('Ctrl+Z / Cmd+Z で元に戻せる', () => {
    const { editor } = create('AB');
    type(editor, 2, 'C');
    const handled = [
      press(editor, { key: 'z', ctrlKey: true }),
      press(editor, { key: 'z', metaKey: true }),
    ];
    expect(handled.filter(Boolean)).toHaveLength(1);
    expect(editor.source).toBe('AB');
  });
});

describe('行番号の横のクリック', () => {
  it('行番号をクリックすると、onToggleBreakpoint が呼ばれる', () => {
    const { host, toggles } = create();
    const gutter = host.querySelector('.cm-lineNumbers');
    expect(gutter).not.toBeNull();
    gutter?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientY: 0 }));
    expect(toggles).toHaveLength(1);
    expect(toggles[0]).toBeGreaterThanOrEqual(1);
    expect(toggles[0]).toBeLessThanOrEqual(5);
  });

  it('ブレークポイントの印の列をクリックしても呼ばれる', () => {
    const { host, toggles } = create();
    host
      .querySelector('.cm-z80-breakpoint-gutter')
      ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientY: 0 }));
    expect(toggles).toHaveLength(1);
  });
});
