import { useId, useMemo, useState } from 'react';
import type { BoardMode } from '../../core';
import { readFlowOpen, rememberFlowOpen } from '../browser-flow';
import { useMessages } from '../hooks/use-lang';
import { pendingEffect } from '../model/effects';
import { buildExplainBand } from '../model/explain-text';
import type { ExplainSource } from '../model/explain-text';
import { buildFlowView } from '../model/flow-view';
import { FlowDiagram } from './FlowDiagram';

/** 帯が使う、スナップショットの部分。 */
export interface ExplainPanelSnapshot extends ExplainSource {
  /** ボードのモード（番地の領域・ポートの機器・図の番地の範囲を、ボードの形から出す）。 */
  readonly mode: BoardMode;
  /** 演出の合図。図の動きに使う。 */
  readonly effect: number | undefined;
}

interface ExplainPanelProps {
  readonly snapshot: ExplainPanelSnapshot;
}

/**
 * 命令の解説の帯（docs/architecture.md S2b-6）。今の状態へ着いたステップを、意味・実際の値・フラグの理由・
 * T ステートの行で説明する。
 *
 * - 既定で開く。開閉は覚えない（見出しのボタン。`aria-expanded`、開いているときだけ `aria-controls`）
 * - 閉じているあいだは、説明を作らない
 * - 読み上げの知らせ（`aria-live`）にはしない（Step のたびに読み上げると、ほかの知らせとぶつかるため）
 * - 帯が開いているとき、見出しの行に図の開閉のボタン。図は既定で閉じ、開閉を localStorage に覚える
 *   （S2b-5 (c)）。図は、説明があるときだけ、文の下に描く
 * - 図の動きは、Step などで動かしたときだけ。図・帯を開いたとき（開き直したときも）は、そのときの `effect` の
 *   動きを出さない（前の Step の動きを出し直さない）
 */
export function ExplainPanel({ snapshot }: ExplainPanelProps) {
  const t = useMessages();
  const [open, setOpen] = useState(true);
  const [flowOpen, setFlowOpen] = useState(() => readFlowOpen());
  const bodyId = useId();
  const diagramId = useId();
  const { running, speedId, lastStep, cpu, effect, mode } = snapshot;
  /** 図を描き始めたときの `effect`（その番号の動きは出さない）。 */
  const [shownEffect, setShownEffect] = useState(effect);
  const band = useMemo(
    () => (open ? buildExplainBand({ running, speedId, lastStep, cpu, mode }, t.explain) : undefined),
    [open, running, speedId, lastStep, cpu, mode, t],
  );
  const flow = useMemo(
    () => (flowOpen && band?.kind === 'explained' ? buildFlowView(band.explanation, cpu) : undefined),
    [flowOpen, band, cpu],
  );

  const toggleBand = (): void => {
    if (!open) {
      setShownEffect(effect);
    }
    setOpen(!open);
  };

  const toggleFlow = (): void => {
    const next = !flowOpen;
    if (next) {
      setShownEffect(effect);
    }
    setFlowOpen(next);
    rememberFlowOpen(next);
  };

  return (
    <section aria-label={t.explainPanel.title} className="rounded-lg border border-line bg-panel">
      <header className={`flex items-center justify-between gap-3 px-3 py-2 ${open ? 'border-b border-line' : ''}`}>
        <h2 className="text-sm font-semibold text-muted">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? bodyId : undefined}
            onClick={toggleBand}
            className="rounded px-1 text-sm font-semibold text-muted hover:bg-raised hover:text-ink"
          >
            <span aria-hidden="true">{open ? '▾ ' : '▸ '}</span>
            {t.explainPanel.title}
          </button>
        </h2>
        {open ? (
          <button
            type="button"
            aria-expanded={flowOpen}
            aria-controls={flowOpen ? diagramId : undefined}
            onClick={toggleFlow}
            className="rounded px-1 text-xs text-muted hover:bg-raised hover:text-ink"
          >
            <span aria-hidden="true">{flowOpen ? '▾ ' : '▸ '}</span>
            {t.explainPanel.diagram}
          </button>
        ) : null}
      </header>
      {band === undefined ? null : (
        <div id={bodyId} data-explain-state={band.kind} className="flex flex-col gap-1 px-3 py-2 text-sm">
          {band.kind === 'explained' ? (
            <>
              <p data-explain="meaning" className="m-0 flex flex-wrap items-baseline gap-x-2">
                {/* 見出しと区切りの「:」は、離して折り返さない。番地と命令のあいだの空白 2 つを残す。 */}
                <span className="whitespace-nowrap">
                  <span data-explain="title" className="font-mono font-semibold whitespace-pre text-ink">
                    {band.lines.title}
                  </span>
                  {/* 区切りは見た目だけ（読み上げは、見出しと意味のあいだの空白で分ける）。コピーには入る。 */}
                  <span data-explain="separator" aria-hidden="true" className="text-muted">
                    {' :'}
                  </span>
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
          {flowOpen ? (
            <div id={diagramId} className="overflow-x-auto pt-1">
              {flow === undefined || band.kind !== 'explained' ? null : (
                <FlowDiagram
                  view={flow}
                  label={t.explainPanel.diagramLabel(band.lines.meaning)}
                  effect={pendingEffect(effect, shownEffect)}
                  mode={mode}
                />
              )}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
