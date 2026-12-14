import { EditorState } from '@codemirror/state';
import type { TransactionSpec } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
  NO_EXECUTION_MARKS,
  decoratedLines,
  errorLinesIn,
  executionMarksOf,
  gutterMarkersIn,
  sameExecutionMarks,
  setErrorLines,
  setExecutionMarks,
  sourceMarks,
} from '../../../src/ui/editor/marks';
import type { ExecutionMarks } from '../../../src/ui/editor/marks';

// 印の状態は DOM が無くても作れるので、Node.js 上で直接確かめる。

const CURRENT = 'cm-z80-current-line';
const ERROR = 'cm-z80-error-line';

/** 5 行の文書（行の内容は `line1`〜`line5`）。 */
const DOC = 'line1\nline2\nline3\nline4\nline5';

function create(doc = DOC, initial?: ExecutionMarks): EditorState {
  return EditorState.create({ doc, extensions: sourceMarks(() => undefined, initial) });
}

function apply(state: EditorState, ...specs: TransactionSpec[]): EditorState {
  return specs.reduce((current, spec) => current.update(spec).state, state);
}

function marks(partial: Partial<ExecutionMarks>): ExecutionMarks {
  return { ...NO_EXECUTION_MARKS, ...partial };
}

/** `line` 行目（1 始まり）の先頭の位置。 */
function startOf(state: EditorState, line: number): number {
  return state.doc.line(line).from;
}

describe('最初の状態', () => {
  it('印が無い', () => {
    const state = create();
    expect(executionMarksOf(state)).toEqual(NO_EXECUTION_MARKS);
    expect(decoratedLines(state, CURRENT)).toEqual([]);
    expect(decoratedLines(state, ERROR)).toEqual([]);
    expect(gutterMarkersIn(state)).toEqual([]);
    expect(errorLinesIn(state)).toEqual([]);
  });

  it('最初から出しておく印を渡せる（文書を入れ替えるときの引き継ぎ）', () => {
    const state = create(DOC, marks({ currentLine: 2, breakpointLines: [4], breakableLines: [2, 4] }));
    expect(decoratedLines(state, CURRENT)).toEqual([2]);
    expect(gutterMarkersIn(state)).toEqual([
      [2, false],
      [4, true],
    ]);
  });
});

describe('実行に関わる印', () => {
  it('実行中の行に装飾が付く', () => {
    const state = apply(create(), { effects: setExecutionMarks.of(marks({ currentLine: 3 })) });
    expect(decoratedLines(state, CURRENT)).toEqual([3]);
    expect(decoratedLines(state, ERROR)).toEqual([]);
  });

  it('入れ替えると、前の印は消える', () => {
    const state = apply(
      create(),
      { effects: setExecutionMarks.of(marks({ currentLine: 3, breakpointLines: [1] })) },
      { effects: setExecutionMarks.of(marks({ currentLine: 5 })) },
    );
    expect(decoratedLines(state, CURRENT)).toEqual([5]);
    expect(gutterMarkersIn(state)).toEqual([]);
  });

  it('ブレークポイントの行と、置ける行を、行番号の横に出す', () => {
    const state = apply(create(), {
      effects: setExecutionMarks.of(marks({ breakpointLines: [2, 5], breakableLines: [1, 2, 4, 5] })),
    });
    expect(gutterMarkersIn(state)).toEqual([
      [1, false],
      [2, true],
      [4, false],
      [5, true],
    ]);
  });

  it('置ける行の一覧に無い行のブレークポイントも出す', () => {
    const state = apply(create(), {
      effects: setExecutionMarks.of(marks({ breakpointLines: [3], breakableLines: [] })),
    });
    expect(gutterMarkersIn(state)).toEqual([[3, true]]);
  });

  it('順不同や重複のある行番号でも、行の順に 1 つずつ出す', () => {
    const state = apply(create(), {
      effects: setExecutionMarks.of(marks({ breakpointLines: [5, 2, 5], breakableLines: [4, 2, 1, 4] })),
    });
    expect(gutterMarkersIn(state)).toEqual([
      [1, false],
      [2, true],
      [4, false],
      [5, true],
    ]);
  });

  it.each([0, -1, 6, 100, 1.5, Number.NaN])('文書に無い行 %s は無視する', (line) => {
    const state = apply(create(), {
      effects: setExecutionMarks.of(
        marks({ currentLine: line, breakpointLines: [line], breakableLines: [line] }),
      ),
    });
    expect(decoratedLines(state, CURRENT)).toEqual([]);
    expect(gutterMarkersIn(state)).toEqual([]);
  });

  it('最後の行と、空の文書の 1 行目にも付けられる', () => {
    const last = apply(create(), { effects: setExecutionMarks.of(marks({ currentLine: 5 })) });
    expect(decoratedLines(last, CURRENT)).toEqual([5]);
    const empty = apply(create(''), {
      effects: setExecutionMarks.of(marks({ currentLine: 1, breakpointLines: [1] })),
    });
    expect(decoratedLines(empty, CURRENT)).toEqual([1]);
    expect(gutterMarkersIn(empty)).toEqual([[1, true]]);
  });

  it('文書が変わっても、行番号はそのまま（付け直すのは外の役目）', () => {
    const marked = apply(create(), {
      effects: setExecutionMarks.of(marks({ currentLine: 3, breakpointLines: [4] })),
    });
    const edited = apply(marked, { changes: { from: 0, insert: 'new\n' } });
    expect(executionMarksOf(edited).currentLine).toBe(3);
    expect(decoratedLines(edited, CURRENT)).toEqual([3]);
    expect(edited.doc.line(3).text).toBe('line2');
    expect(gutterMarkersIn(edited)).toEqual([[4, true]]);
  });

  it('行が減って、印の行が無くなったら出さない', () => {
    const marked = apply(create(), {
      effects: setExecutionMarks.of(marks({ currentLine: 5, breakpointLines: [5] })),
    });
    const shortened = apply(marked, { changes: { from: 0, to: marked.doc.length, insert: 'only' } });
    expect(decoratedLines(shortened, CURRENT)).toEqual([]);
    expect(gutterMarkersIn(shortened)).toEqual([]);
  });

  it('印に関係のない操作では、状態を作り直さない', () => {
    const marked = apply(create(), { effects: setExecutionMarks.of(marks({ currentLine: 3 })) });
    const moved = apply(marked, { selection: { anchor: 4 } });
    expect(executionMarksOf(moved)).toBe(executionMarksOf(marked));
    expect(decoratedLines(moved, CURRENT)).toEqual([3]);
  });
});

describe('エラーの行', () => {
  it('エラーの行に装飾が付く', () => {
    const state = apply(create(), { effects: setErrorLines.of([2, 4]) });
    expect(errorLinesIn(state)).toEqual([2, 4]);
    expect(decoratedLines(state, ERROR)).toEqual([2, 4]);
    expect(decoratedLines(state, CURRENT)).toEqual([]);
  });

  it('順不同や重複のある行番号でも、行の順に 1 つずつ付ける', () => {
    const state = apply(create(), { effects: setErrorLines.of([4, 2, 4, 1]) });
    expect(errorLinesIn(state)).toEqual([1, 2, 4]);
    expect(decoratedLines(state, ERROR)).toEqual([1, 2, 4]);
  });

  it('実行中の行と同じ行にも付けられる', () => {
    const state = apply(create(), {
      effects: [setErrorLines.of([3]), setExecutionMarks.of(marks({ currentLine: 3 }))],
    });
    expect(decoratedLines(state, ERROR)).toEqual([3]);
    expect(decoratedLines(state, CURRENT)).toEqual([3]);
  });

  it('入れ替えると前の印は消え、空にすると全部消える', () => {
    const first = apply(create(), { effects: setErrorLines.of([2, 4]) });
    const second = apply(first, { effects: setErrorLines.of([5]) });
    expect(errorLinesIn(second)).toEqual([5]);
    expect(errorLinesIn(apply(second, { effects: setErrorLines.of([]) }))).toEqual([]);
  });

  it.each([0, -1, 6, 1.5, Number.NaN])('文書に無い行 %s は無視する', (line) => {
    const state = apply(create(), { effects: setErrorLines.of([line, 2]) });
    expect(errorLinesIn(state)).toEqual([2]);
  });

  it('実行に関わる印を入れ替えても、エラーの印は残る', () => {
    const state = apply(
      create(),
      { effects: setErrorLines.of([4]) },
      { effects: setExecutionMarks.of(marks({ currentLine: 1 })) },
    );
    expect(errorLinesIn(state)).toEqual([4]);
  });

  describe('編集に合わせて動く', () => {
    const withError = (): EditorState => apply(create(), { effects: setErrorLines.of([3]) });

    it('上に行を足すと、1 行下がる（同じ文に付いたまま）', () => {
      const state = apply(withError(), { changes: { from: 0, insert: '; comment\n' } });
      expect(errorLinesIn(state)).toEqual([4]);
      expect(state.doc.line(4).text).toBe('line3');
      expect(decoratedLines(state, ERROR)).toEqual([4]);
    });

    it('上の行を消すと、1 行上がる', () => {
      const base = withError();
      const state = apply(base, { changes: { from: 0, to: startOf(base, 2) } });
      expect(errorLinesIn(state)).toEqual([2]);
      expect(state.doc.line(2).text).toBe('line3');
    });

    it('下の行を変えても動かない', () => {
      const base = withError();
      const state = apply(base, { changes: { from: startOf(base, 5), insert: 'x\ny\n' } });
      expect(errorLinesIn(state)).toEqual([3]);
    });

    it('その行の中を書き換えても、その行に付いたまま', () => {
      const base = withError();
      const from = startOf(base, 3);
      const state = apply(
        base,
        { changes: { from: from + 2, insert: 'XYZ' } },
        { changes: { from, insert: '  ' } },
        { changes: { from, to: from + 1 } },
      );
      expect(errorLinesIn(state)).toEqual([3]);
      expect(state.doc.line(3).text).toBe(' liXYZne3');
    });

    it('その行の先頭で改行すると、内容と一緒に下の行へ動く', () => {
      const base = withError();
      const state = apply(base, { changes: { from: startOf(base, 3), insert: '\n' } });
      expect(errorLinesIn(state)).toEqual([4]);
      expect(state.doc.line(4).text).toBe('line3');
    });

    it('その行を前の行につなげると、つながった行に付く', () => {
      const base = withError();
      const from = startOf(base, 3);
      const state = apply(base, { changes: { from: from - 1, to: from } });
      expect(errorLinesIn(state)).toEqual([2]);
      expect(state.doc.line(2).text).toBe('line2line3');
    });

    it('2 つのエラーの行が 1 行になったら、印も 1 つになる', () => {
      const base = apply(create(), { effects: setErrorLines.of([2, 3]) });
      const from = startOf(base, 3);
      const state = apply(base, { changes: { from: from - 1, to: from } });
      expect(errorLinesIn(state)).toEqual([2]);
      expect(decoratedLines(state, ERROR)).toEqual([2]);
    });

    it('文書を全部消しても壊れない', () => {
      const base = withError();
      const state = apply(base, { changes: { from: 0, to: base.doc.length } });
      expect(state.doc.lines).toBe(1);
      expect(errorLinesIn(state)).toEqual([1]);
    });

    it('編集と同時に入れ替えたときは、編集後の文書の行番号として扱う', () => {
      const state = apply(withError(), {
        changes: { from: 0, insert: 'a\nb\n' },
        effects: setErrorLines.of([7]),
      });
      expect(state.doc.lines).toBe(7);
      expect(errorLinesIn(state)).toEqual([7]);
    });
  });
});

describe('sameExecutionMarks', () => {
  const base = marks({ currentLine: 3, breakpointLines: [1, 2], breakableLines: [1, 2, 3] });

  it('中身が同じなら、別の配列でも同じ', () => {
    expect(sameExecutionMarks(base, { ...base, breakpointLines: [1, 2], breakableLines: [1, 2, 3] })).toBe(true);
    expect(sameExecutionMarks(NO_EXECUTION_MARKS, marks({}))).toBe(true);
  });

  it.each<[string, Partial<ExecutionMarks>]>([
    ['実行中の行が違う', { currentLine: 4 }],
    ['実行中の行が無い', { currentLine: undefined }],
    ['ブレークポイントの行が違う', { breakpointLines: [1, 3] }],
    ['ブレークポイントの行が少ない', { breakpointLines: [1] }],
    ['ブレークポイントの行が多い', { breakpointLines: [1, 2, 3] }],
    ['置ける行が違う', { breakableLines: [1, 2, 4] }],
    ['置ける行が少ない', { breakableLines: [1, 2] }],
    ['置ける行が無い', { breakableLines: [] }],
  ])('%s', (_name, difference) => {
    expect(sameExecutionMarks(base, { ...base, ...difference })).toBe(false);
    expect(sameExecutionMarks({ ...base, ...difference }, base)).toBe(false);
  });
});
