import { useId, useMemo, useState } from 'react';
import { useMessages } from '../hooks/use-lang';
import { buildExplainBand } from '../model/explain-text';
import type { ExplainSource } from '../model/explain-text';

interface ExplainPanelProps {
  readonly snapshot: ExplainSource;
}

/**
 * 命令の解説の帯（docs/architecture.md S2b-6）。今の状態へ着いたステップを、意味・実際の値・フラグの理由・
 * T ステートの行で説明する。
 *
 * - 既定で開く。開閉は覚えない（見出しのボタン。`aria-expanded`、開いているときだけ `aria-controls`）
 * - 閉じているあいだは、説明を作らない
 * - 読み上げの知らせ（`aria-live`）にはしない（Step のたびに読み上げると、ほかの知らせとぶつかるため）
 */
export function ExplainPanel({ snapshot }: ExplainPanelProps) {
  const t = useMessages();
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  const { running, speedId, lastStep, cpu } = snapshot;
  const band = useMemo(
    () => (open ? buildExplainBand({ running, speedId, lastStep, cpu }, t.explain) : undefined),
    [open, running, speedId, lastStep, cpu, t],
  );

  return (
    <section aria-label={t.explainPanel.title} className="rounded-lg border border-line bg-panel">
      <header className={`flex items-center justify-between gap-3 px-3 py-2 ${open ? 'border-b border-line' : ''}`}>
        <h2 className="text-sm font-semibold text-muted">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? bodyId : undefined}
            onClick={() => setOpen((current) => !current)}
            className="rounded px-1 text-sm font-semibold text-muted hover:bg-raised hover:text-ink"
          >
            <span aria-hidden="true">{open ? '▾ ' : '▸ '}</span>
            {t.explainPanel.title}
          </button>
        </h2>
      </header>
      {band === undefined ? null : (
        <div id={bodyId} data-explain-state={band.kind} className="flex flex-col gap-1 px-3 py-2 text-sm">
          {band.kind === 'explained' ? (
            <>
              <p data-explain="meaning" className="m-0 flex flex-wrap items-baseline gap-x-3">
                <span data-explain="title" className="font-mono font-semibold text-ink">
                  {band.lines.title}
                </span>
                {/* 読み上げとコピーで、見出しと意味がつながらないように（見た目の間は gap で空ける）。 */}{' '}
                <span>{band.lines.meaning}</span>
              </p>
              {band.lines.values.length === 0 ? null : (
                <ul
                  aria-label={t.explainPanel.values}
                  data-explain="values"
                  className="m-0 flex list-none flex-wrap gap-x-5 gap-y-0.5 p-0 font-mono"
                >
                  {band.lines.values.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              )}
              {band.lines.flags.length === 0 ? null : (
                <ul
                  aria-label={t.explainPanel.flags}
                  data-explain="flags"
                  className="m-0 flex list-none flex-wrap gap-x-5 gap-y-0.5 p-0"
                >
                  {band.lines.flags.map((flag, index) => (
                    <li
                      key={index}
                      data-changed={flag.changed ? 'true' : undefined}
                      className={flag.changed ? 'text-changed' : 'text-muted'}
                    >
                      {flag.text}
                      {flag.changed ? <span className="sr-only"> {t.explainPanel.changed}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              {band.lines.tStates === undefined ? null : (
                <p data-explain="t-states" className="m-0 font-mono text-muted">
                  {band.lines.tStates}
                </p>
              )}
            </>
          ) : (
            <p data-explain="notice" className={`m-0 ${band.kind === 'failed' ? 'text-error' : 'text-muted'}`}>
              {band.text}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
