import { useMemo, useRef } from 'react';
import { SourceEditor } from '../editor/SourceEditor';
import type { SourceEditorHandle } from '../editor/SourceEditor';
import { useMessages } from '../hooks/use-lang';
import { buildSourceMarks, errorLinesOf } from '../model/code-view';
import { formatCount } from '../model/format';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { Panel } from './Panel';
import { ShareButton } from './ShareButton';

interface SourcePanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

/**
 * ソース: アセンブリの編集、Assemble、エラーの表示、共有の URL のコピー。
 * 実行中の行を強調し、行番号の横をクリックするとブレークポイントを置ける。
 */
export function SourcePanel({ workbench, snapshot }: SourcePanelProps) {
  const editorRef = useRef<SourceEditorHandle>(null);
  const { program, dirty, cpu, breakpoints, assembleErrors } = snapshot;
  const t = useMessages();

  const marks = useMemo(
    () => buildSourceMarks({ program, dirty, cpu, breakpoints, assembleErrors }),
    [program, dirty, cpu, breakpoints, assembleErrors],
  );
  // エラーの印は、アセンブルし直したときだけ付け直す（Step のたびに付け直さない）。
  const errorLines = useMemo(() => errorLinesOf(assembleErrors), [assembleErrors]);

  const state = dirty ? t.source.dirty : program === undefined ? '' : t.source.applied;

  return (
    <Panel
      title={t.source.title}
      fill
      aside={
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          <span
            data-source-state={dirty ? 'dirty' : 'clean'}
            className={`text-xs ${dirty ? 'font-semibold text-changed' : 'text-muted'}`}
          >
            {dirty ? <span aria-hidden="true">● </span> : null}
            {state}
          </span>
          <ShareButton source={snapshot.source} />
          <button
            type="button"
            onClick={() => void workbench.assemble()}
            className={`rounded border px-3 py-1 text-sm font-semibold hover:bg-raised ${
              dirty ? 'border-changed text-changed' : 'border-line text-ink'
            }`}
          >
            Assemble
          </button>
        </div>
      }
    >
      {/* 中身の行数でパネルが伸びないよう、枠を決めてから、その中にエディタを置く。 */}
      <div className="relative min-h-[26rem] flex-1">
        <div className="absolute inset-0">
          <SourceEditor
            ref={editorRef}
            label={t.source.editorLabel}
            value={snapshot.source}
            marks={marks}
            errorLines={errorLines}
            onChange={(source) => workbench.setSource(source)}
            onToggleBreakpoint={(line) => workbench.toggleBreakpointAtLine(line)}
            onAssemble={() => void workbench.assemble()}
          />
        </div>
      </div>

      {assembleErrors.length === 0 ? null : (
        <div
          role="alert"
          className="max-h-40 overflow-y-auto rounded border border-error/60 bg-error/10 px-3 py-2 text-sm"
        >
          <p className="m-0 font-semibold text-error">
            {t.source.errors(formatCount(assembleErrors.length))}
          </p>
          <ul className="m-0 mt-1 list-none p-0 font-mono">
            {assembleErrors.map((error, index) => (
              // 同じ行に同じ文のエラーが重なることがあるので、順番も鍵に入れる。
              <li key={`${index}:${error.line ?? '-'}:${error.message}`} className="flex gap-2 py-0.5">
                {error.line === undefined ? (
                  <span className="shrink-0 text-muted">{t.source.unknownLine}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => editorRef.current?.revealLine(error.line ?? 1)}
                    className="shrink-0 rounded text-error underline hover:bg-error/15"
                  >
                    {t.source.line(String(error.line))}
                  </button>
                )}
                <span className="min-w-0 break-words">{error.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="m-0 text-xs text-muted">
        {t.source.hint}
      </p>
    </Panel>
  );
}
