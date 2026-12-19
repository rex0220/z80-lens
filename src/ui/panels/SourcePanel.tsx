import { useId, useMemo, useRef, useState } from 'react';
import { HexViewer } from '../editor/HexViewer';
import { SourceEditor } from '../editor/SourceEditor';
import type { SourceEditorHandle } from '../editor/SourceEditor';
import { useMessages } from '../hooks/use-lang';
import { buildSourceMarks, errorLinesOf } from '../model/code-view';
import { formatCount } from '../model/format';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { ComSendForm } from './ComSendForm';
import type { ComSendControl } from './ComSendForm';
import { Panel } from './Panel';
import { useOneScreen } from './Slot';
import { ShareButton } from './ShareButton';

interface SourcePanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
  /** 「CP/M へ送る…」のつなぎ（docs/architecture.md S3c-3）。無ければ、ボタンを置かない。 */
  readonly comSend?: ComSendControl | undefined;
}

/** ソースのパネルの状態の表示の種類（`data-source-state`）。 */
type SourceState = 'clean' | 'dirty' | 'hex' | 'hexOnBoard';

// エディタの枠。1 画面の並びでは、最小の高さを小さくして、区画の高さに合わせる（docs/architecture.md SU2-3 (e)）。
const EDITOR_BOX_CLASS = 'relative min-h-[26rem] flex-1';
const FRAME_EDITOR_BOX_CLASS = 'relative min-h-40 flex-1';

/**
 * ソース: アセンブリの編集、Assemble、エラーの表示、共有の URL のコピー。
 * 実行中の行を強調し、行番号の横をクリックするとブレークポイントを置ける。
 *
 * Intel HEX が載っているあいだ（docs/architecture.md S2c1-5 (e)）:
 * - HEX を出しているなら、エディタの代わりに HEX を読み取り専用で出し、Assemble と共有を押せなくする
 *   （理由はパネルの下の案内の文）。エディタは隠すだけで消さない（元に戻す操作の履歴・カーソルを残す）
 * - エディタを出しているなら、ボードに HEX が載っていることを出す（Assemble でエディタのソースを載せる）
 * - 2 つの表示は、1 つのボタンで行き来する（押した後も、フォーカスがボタンに残るように、同じボタンの文を替える）
 *
 * 「CP/M へ送る…」（docs/architecture.md S3c-3 (a)）は、パネルの中に名前の欄を開く。HEX を出しているあいだは
 * 押せず、開いていた欄は閉じる。
 */
export function SourcePanel({ workbench, snapshot, comSend }: SourcePanelProps) {
  const editorRef = useRef<SourceEditorHandle>(null);
  const sendButtonRef = useRef<HTMLButtonElement>(null);
  const sendFormId = useId();
  const [sendOpen, setSendOpen] = useState(false);
  const { program, dirty, cpu, breakpoints, assembleErrors, sourceView } = snapshot;
  const t = useMessages();
  const hintId = useId();
  const oneScreen = useOneScreen();
  const hex = program?.kind === 'hex' ? program : undefined;
  const showingHex = hex !== undefined && sourceView === 'hex';
  if (sendOpen && showingHex) {
    setSendOpen(false);
  }

  const marks = useMemo(
    () => buildSourceMarks({ program, dirty, cpu, breakpoints, assembleErrors }),
    [program, dirty, cpu, breakpoints, assembleErrors],
  );
  // エラーの印は、アセンブルし直したときだけ付け直す（Step のたびに付け直さない）。
  const errorLines = useMemo(() => errorLinesOf(assembleErrors), [assembleErrors]);

  const stateKind: SourceState = showingHex ? 'hex' : hex !== undefined ? 'hexOnBoard' : dirty ? 'dirty' : 'clean';
  const state =
    hex === undefined
      ? dirty
        ? t.source.dirty
        : program === undefined
          ? ''
          : t.source.applied
      : showingHex
        ? t.source.hexFile(hex.fileName, formatCount(hex.hex.byteCount))
        : t.source.hexOnBoard(hex.fileName);

  return (
    <Panel
      title={t.source.title}
      fill
      aside={
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          <span
            data-source-state={stateKind}
            className={`min-w-0 break-all text-xs ${stateKind === 'dirty' ? 'font-semibold text-changed' : 'text-muted'}`}
          >
            {stateKind === 'dirty' ? <span aria-hidden="true">● </span> : null}
            {state}
          </span>
          {hex === undefined ? null : (
            <button
              type="button"
              data-source-toggle={showingHex ? 'editor' : 'hex'}
              onClick={() => (showingHex ? workbench.showEditor() : workbench.showHex())}
              className="rounded border border-line px-3 py-1 text-sm text-ink hover:bg-raised"
            >
              {showingHex ? t.source.showEditor : t.source.showHex}
            </button>
          )}
          <ShareButton source={snapshot.source} disabled={showingHex} describedBy={showingHex ? hintId : undefined} />
          {comSend === undefined ? null : (
            <button
              type="button"
              ref={sendButtonRef}
              data-com-send-toggle=""
              aria-expanded={sendOpen}
              aria-controls={sendOpen ? sendFormId : undefined}
              onClick={() => setSendOpen((open) => !open)}
              disabled={showingHex}
              aria-describedby={showingHex ? hintId : undefined}
              className="rounded border border-line px-3 py-1 text-sm text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint"
            >
              {t.source.sendToCpm}
            </button>
          )}
          <button
            type="button"
            onClick={() => void workbench.assemble()}
            disabled={showingHex}
            aria-describedby={showingHex ? hintId : undefined}
            className={`rounded border px-3 py-1 text-sm font-semibold enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint ${
              dirty ? 'border-changed text-changed' : 'border-line text-ink'
            }`}
          >
            Assemble
          </button>
        </div>
      }
    >
      {comSend !== undefined && sendOpen ? (
        <ComSendForm
          id={sendFormId}
          workbench={workbench}
          source={snapshot.source}
          control={comSend}
          onClose={() => {
            setSendOpen(false);
            sendButtonRef.current?.focus();
          }}
        />
      ) : null}

      {/* 中身の行数でパネルが伸びないよう、枠を決めてから、その中にエディタを置く。 */}
      <div className={oneScreen ? FRAME_EDITOR_BOX_CLASS : EDITOR_BOX_CLASS}>
        <div className="absolute inset-0" hidden={showingHex}>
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
        {/* HEX が載っているあいだは置いたままにする（エディタと行き来しても、スクロールの位置を残す）。 */}
        {hex === undefined ? null : (
          <div className="absolute inset-0" hidden={!showingHex}>
            <HexViewer text={hex.text} label={t.source.hexLabel} />
          </div>
        )}
      </div>

      {/* アセンブルの誤りは、エディタのソースのもの。HEX を出しているあいだは隠す（エディタに戻れば、また出す）。 */}
      {showingHex || assembleErrors.length === 0 ? null : (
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

      <p id={hintId} className="m-0 text-xs text-muted">
        {showingHex ? t.source.hexHint : hex !== undefined ? t.source.hexOnBoardHint : t.source.hint}
      </p>
    </Panel>
  );
}
