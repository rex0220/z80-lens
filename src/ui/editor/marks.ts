// ソースのエディタに出す印: 実行中の行、ブレークポイント、エラーの行。
//
// 印はエディタの状態（StateField）として持ち、行の装飾と行番号の横の印を組み立てる。
// 「どの行に印を出すか」は model/code-view.ts が決め、ここは受け取った行番号を表示するだけ。

import { RangeSet, StateEffect, StateField } from '@codemirror/state';
import type { EditorState, Extension, Range, Text } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, gutter, gutterLineClass, lineNumbers } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';

/** 実行に関わる印。行番号は 1 始まり。 */
export interface ExecutionMarks {
  /** 次に実行する命令の行。 */
  readonly currentLine: number | undefined;
  /** ブレークポイントが置かれている行。 */
  readonly breakpointLines: readonly number[];
  /** ブレークポイントを置ける行。 */
  readonly breakableLines: readonly number[];
}

export const NO_EXECUTION_MARKS: ExecutionMarks = Object.freeze({
  currentLine: undefined,
  breakpointLines: Object.freeze([]),
  breakableLines: Object.freeze([]),
});

/** 実行に関わる印を入れ替える。 */
export const setExecutionMarks = StateEffect.define<ExecutionMarks>();

/** エラーの行（1 始まり）を入れ替える。 */
export const setErrorLines = StateEffect.define<readonly number[]>();

interface MarkState {
  readonly execution: ExecutionMarks;
  /**
   * エラーの行の中の位置。行番号ではなく位置で持ち、編集に合わせて動かす
   * （エラーの行より上に行を足しても、印が同じ文に付いたままになる）。
   */
  readonly errorPositions: readonly number[];
  readonly lineDecorations: DecorationSet;
  readonly gutterMarkers: RangeSet<GutterMarker>;
  readonly gutterLineClasses: RangeSet<GutterMarker>;
}

const currentLineDecoration = Decoration.line({ class: 'cm-z80-current-line' });
const errorLineDecoration = Decoration.line({ class: 'cm-z80-error-line' });

class BreakpointMarker extends GutterMarker {
  constructor(private readonly active: boolean) {
    super();
  }

  override eq(other: GutterMarker): boolean {
    return other instanceof BreakpointMarker && other.active === this.active;
  }

  override toDOM(): Node {
    const marker = document.createElement('span');
    marker.className = this.active ? 'cm-z80-breakpoint' : 'cm-z80-breakable';
    marker.textContent = '●';
    return marker;
  }
}

class LineClassMarker extends GutterMarker {
  constructor(override readonly elementClass: string) {
    super();
  }
}

const activeBreakpoint = new BreakpointMarker(true);
const breakableLine = new BreakpointMarker(false);
const currentGutterLine = new LineClassMarker('cm-z80-current-gutter');
const errorGutterLine = new LineClassMarker('cm-z80-error-gutter');

/** `line` 行目（1 始まり）の先頭の位置。文書に無い行なら undefined。 */
function lineStart(doc: Text, line: number): number | undefined {
  return Number.isInteger(line) && line >= 1 && line <= doc.lines ? doc.line(line).from : undefined;
}

/** 位置の一覧を、それぞれが含まれる行の番号（昇順、重複なし）にする。 */
function linesAt(doc: Text, positions: readonly number[]): number[] {
  const lines = new Set<number>();
  for (const position of positions) {
    lines.add(doc.lineAt(position).number);
  }
  return Array.from(lines).sort((a, b) => a - b);
}

function buildMarkState(
  doc: Text,
  execution: ExecutionMarks,
  errorPositions: readonly number[],
): MarkState {
  const lineDecorations: Range<Decoration>[] = [];
  const gutterMarkers: Range<GutterMarker>[] = [];
  const gutterLineClasses: Range<GutterMarker>[] = [];

  const breakpointLines = new Set(execution.breakpointLines);
  for (const line of new Set([...execution.breakableLines, ...execution.breakpointLines])) {
    const from = lineStart(doc, line);
    if (from !== undefined) {
      gutterMarkers.push((breakpointLines.has(line) ? activeBreakpoint : breakableLine).range(from));
    }
  }

  const current =
    execution.currentLine === undefined ? undefined : lineStart(doc, execution.currentLine);
  if (current !== undefined) {
    lineDecorations.push(currentLineDecoration.range(current));
    gutterLineClasses.push(currentGutterLine.range(current));
  }

  for (const line of linesAt(doc, errorPositions)) {
    const from = doc.line(line).from;
    lineDecorations.push(errorLineDecoration.range(from));
    gutterLineClasses.push(errorGutterLine.range(from));
  }

  return {
    execution,
    errorPositions,
    lineDecorations: Decoration.set(lineDecorations, true),
    gutterMarkers: RangeSet.of(gutterMarkers, true),
    gutterLineClasses: RangeSet.of(gutterLineClasses, true),
  };
}

const markField = StateField.define<MarkState>({
  create: (state) => buildMarkState(state.doc, NO_EXECUTION_MARKS, []),

  update(value, transaction) {
    let { execution, errorPositions } = value;
    let changed = transaction.docChanged;

    if (transaction.docChanged) {
      // 行頭に文字を足したときも、行の内容と一緒に動くよう、後ろ側に寄せる。
      errorPositions = errorPositions.map((position) => transaction.changes.mapPos(position, 1));
    }
    for (const effect of transaction.effects) {
      if (effect.is(setExecutionMarks)) {
        execution = effect.value;
        changed = true;
      } else if (effect.is(setErrorLines)) {
        const doc = transaction.newDoc;
        errorPositions = effect.value.flatMap((line) => lineStart(doc, line) ?? []);
        changed = true;
      }
    }
    return changed ? buildMarkState(transaction.newDoc, execution, errorPositions) : value;
  },

  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.lineDecorations),
    gutterLineClass.from(field, (value) => value.gutterLineClasses),
  ],
});

/** いま出している、実行に関わる印。 */
export function executionMarksOf(state: EditorState): ExecutionMarks {
  return state.field(markField).execution;
}

/** いまエラーの印が付いている行（1 始まり、昇順）。編集で動いた後の行番号。 */
export function errorLinesIn(state: EditorState): number[] {
  return linesAt(state.doc, state.field(markField).errorPositions);
}

/** 実行中の行の装飾が付いている行（1 始まり）。テストと確認用。 */
export function decoratedLines(state: EditorState, className: string): number[] {
  const lines: number[] = [];
  const cursor = state.field(markField).lineDecorations.iter();
  for (; cursor.value !== null; cursor.next()) {
    if (cursor.value.spec.class === className) {
      lines.push(state.doc.lineAt(cursor.from).number);
    }
  }
  return lines;
}

/** 行番号の横の印を、`[行番号, 置かれているか]` の一覧にする。テストと確認用。 */
export function gutterMarkersIn(state: EditorState): [line: number, active: boolean][] {
  const markers: [number, boolean][] = [];
  const cursor = state.field(markField).gutterMarkers.iter();
  for (; cursor.value !== null; cursor.next()) {
    markers.push([state.doc.lineAt(cursor.from).number, cursor.value === activeBreakpoint]);
  }
  return markers;
}

export function sameExecutionMarks(a: ExecutionMarks, b: ExecutionMarks): boolean {
  const sameLines = (x: readonly number[], y: readonly number[]): boolean =>
    x.length === y.length && x.every((line, index) => line === y[index]);
  return (
    a.currentLine === b.currentLine &&
    sameLines(a.breakpointLines, b.breakpointLines) &&
    sameLines(a.breakableLines, b.breakableLines)
  );
}

/**
 * 印の表示一式。
 *
 * @param onToggleLine 行番号の横をクリックしたときに、その行番号（1 始まり）で呼ばれる。
 * @param initial 最初から出しておく印（文書を入れ替えるときに、前の印を引き継ぐために使う）。
 */
export function sourceMarks(
  onToggleLine: (line: number) => void,
  initial: ExecutionMarks = NO_EXECUTION_MARKS,
): Extension {
  const toggleAt = (view: EditorView, position: number): boolean => {
    onToggleLine(view.state.doc.lineAt(position).number);
    return true;
  };
  return [
    markField.init((state) => buildMarkState(state.doc, initial, [])),
    gutter({
      class: 'cm-z80-breakpoint-gutter',
      markers: (view) => view.state.field(markField).gutterMarkers,
      initialSpacer: () => activeBreakpoint,
      domEventHandlers: {
        mousedown: (view, line) => toggleAt(view, line.from),
      },
    }),
    lineNumbers({
      domEventHandlers: {
        mousedown: (view, line) => toggleAt(view, line.from),
      },
    }),
  ];
}
