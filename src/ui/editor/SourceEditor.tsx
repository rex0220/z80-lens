import { useEffect, useImperativeHandle, useRef } from 'react';
import type { Ref } from 'react';
import type { ExecutionMarks } from './marks';
import { createSourceEditorView } from './source-editor-view';
import type { SourceEditorCallbacks, SourceEditorController } from './source-editor-view';

export interface SourceEditorHandle {
  /** `line` 行目（1 始まり）にカーソルを置いて、見えるように動かす。 */
  revealLine(line: number): void;
}

interface SourceEditorProps extends SourceEditorCallbacks {
  /** 表示するソース。編集されると `onChange` で新しい全文が届くので、それを渡し直す。 */
  readonly value: string;
  /** 実行に関わる印（実行中の行、ブレークポイント）。 */
  readonly marks: ExecutionMarks;
  /**
   * エラーの行（1 始まり）。配列が別のものに変わったときだけ、印を付け直す
   * （編集のあいだは、エディタが印を文に合わせて動かす）。
   */
  readonly errorLines: readonly number[];
  /** 読み上げ用の名前。変わっても、エディタは作り直さない（名前だけを入れ替える）。 */
  readonly label: string;
  readonly ref?: Ref<SourceEditorHandle>;
}

/** アセンブリのソースのエディタ（CodeMirror）。 */
export function SourceEditor({
  value,
  marks,
  errorLines,
  label,
  onChange,
  onToggleBreakpoint,
  onAssemble,
  ref,
}: SourceEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<SourceEditorController | null>(null);

  // エディタは作り直さず、呼ばれた時点の最新の関数へ取り次ぐ。
  const callbacksRef = useRef<SourceEditorCallbacks>({ onChange, onToggleBreakpoint, onAssemble });
  useEffect(() => {
    callbacksRef.current = { onChange, onToggleBreakpoint, onAssemble };
  });

  // エディタは一度だけ作る。名前は、作るときに今の名前を使い、その後は下の効果で入れ替える。
  const labelRef = useRef(label);
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const controller = createSourceEditorView(
      host,
      {
        onChange: (source) => callbacksRef.current.onChange(source),
        onToggleBreakpoint: (line) => callbacksRef.current.onToggleBreakpoint(line),
        onAssemble: () => callbacksRef.current.onAssemble(),
      },
      { label: labelRef.current },
    );
    controllerRef.current = controller;
    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    labelRef.current = label;
    controllerRef.current?.setLabel(label);
  }, [label]);

  // 以下の 3 つは、この順に反映する（文書を入れ替えてから、その文書に印を付ける）。
  useEffect(() => {
    controllerRef.current?.setSource(value);
  }, [value]);

  useEffect(() => {
    controllerRef.current?.setExecutionMarks(marks);
  }, [marks]);

  useEffect(() => {
    controllerRef.current?.setErrorLines(errorLines);
  }, [errorLines]);

  useImperativeHandle(
    ref,
    () => ({
      revealLine: (line) => controllerRef.current?.revealLine(line),
    }),
    [],
  );

  return <div ref={hostRef} className="z80-editor h-full min-h-0 overflow-hidden rounded border border-line" />;
}
