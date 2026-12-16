import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { useMessages } from '../hooks/use-lang';
import { buildHistoryControls } from '../model/history-view';
import { describeMeasuredSpeed, describeRunState, describeTotals } from '../model/messages';
import { SPEED_OPTIONS, speedLabel } from '../model/run-scheduler';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { HistorySearchBar } from './HistorySearchBar';
import { WatchpointList } from './WatchpointList';

interface ControlPanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

interface ControlButtonProps {
  readonly onClick: () => void;
  readonly disabled?: boolean;
  /** 主な操作（Run）を目立たせる。 */
  readonly primary?: boolean;
  readonly children: ReactNode;
}

function ControlButton({ onClick, disabled = false, primary = false, children }: ControlButtonProps) {
  const tone = primary
    ? 'border-ok text-ok enabled:hover:bg-ok/15'
    : 'border-line text-ink enabled:hover:bg-raised';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`min-w-18 rounded border px-3 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:border-line disabled:text-faint ${tone}`}
    >
      {children}
    </button>
  );
}

interface StatusProps {
  readonly label: string;
  readonly children: ReactNode;
}

function Status({ label, children }: StatusProps) {
  return (
    <div className="flex min-w-0 items-baseline gap-2">
      <dt className="shrink-0 text-xs text-muted">{label}</dt>
      <dd className="m-0 min-w-0 font-mono text-sm break-words">{children}</dd>
    </div>
  );
}

/**
 * 実行コントロール: Run / Pause / Step Back / Step / Reset、速度の選択、履歴の位置と検索の欄、
 * Watchpoint の一覧、実行の状態の表示。
 */
export function ControlPanel({ workbench, snapshot }: ControlPanelProps) {
  const { running, stop, history } = snapshot;
  const stopped = !running && stop !== undefined;
  const t = useMessages();
  const controls = buildHistoryControls(history, running, t.history);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchId = useId();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ControlButton primary onClick={() => workbench.run()} disabled={running}>
          ▶ Run
        </ControlButton>
        <ControlButton onClick={() => workbench.pause()} disabled={!running}>
          ⏸ Pause
        </ControlButton>
        <ControlButton onClick={() => workbench.stepBack()} disabled={!controls.canStepBack}>
          Step Back
        </ControlButton>
        <ControlButton onClick={() => workbench.step()} disabled={running}>
          Step
        </ControlButton>
        <ControlButton onClick={() => workbench.reset()}>Reset</ControlButton>

        <label className="ml-2 flex items-center gap-2 text-sm text-muted">
          {t.controls.speed}
          <select
            value={snapshot.speedId}
            onChange={(event) => workbench.setSpeed(event.target.value)}
            className="rounded border border-line bg-raised px-2 py-1.5 font-mono text-sm text-ink"
          >
            {SPEED_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {speedLabel(option, t.speed)}
              </option>
            ))}
          </select>
        </label>

        {controls.pastLabel === undefined ? null : (
          <span
            data-history="past"
            className="rounded border border-changed px-2 py-1 text-sm font-semibold text-changed"
          >
            {controls.pastLabel}
          </span>
        )}
      </div>

      {/* 履歴: スライダーの左端がいちばん古い位置、右端が最新。 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-history="controls">
        <input
          type="range"
          aria-label={t.controls.historyPosition}
          aria-valuetext={controls.text}
          min={0}
          max={controls.sliderMax}
          step={1}
          value={controls.sliderValue}
          disabled={!controls.canSeek}
          onChange={(event) => workbench.seekHistory(Number(event.target.value))}
          className="min-w-40 flex-1 accent-accent disabled:cursor-not-allowed disabled:opacity-50"
        />
        {/*
          幅を決めておく: 文の長さでスライダーの幅が変わると、ドラッグ中につまみがずれる。
          どちらの言語の文も、いちばん長いときにこの幅（等幅で約 43 文字）に収める（english-text.test.ts）。
          並びの幅より広くはしない（狭い画面では、スライダーが 1 行を使い、この枠は次の行で折り返す。
          23rem のままだと、幅 390px 以下の画面で、ページ全体が横にはみ出す）。
        */}
        <span data-history="position" className="min-w-[min(23rem,100%)] font-mono text-sm text-ink">
          {controls.text}
        </span>
        <button
          type="button"
          onClick={() => workbench.goToLatest()}
          disabled={!controls.canGoToLatest}
          className="rounded border border-line px-3 py-1 text-sm font-semibold text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint"
        >
          {t.controls.goToLatest}
        </button>
        <label
          className="flex items-center gap-2 text-sm text-muted"
          title={t.controls.recordHistoryTitle}
        >
          <input
            type="checkbox"
            checked={history.recording}
            disabled={!controls.canToggleRecording}
            onChange={(event) => workbench.setHistoryRecording(event.target.checked)}
            className="accent-accent disabled:cursor-not-allowed"
          />
          {t.controls.recordHistory}
        </label>
        <button
          type="button"
          aria-expanded={searchOpen}
          aria-controls={searchOpen ? searchId : undefined}
          onClick={() => setSearchOpen((current) => !current)}
          className="rounded border border-line px-3 py-1 text-sm font-semibold text-ink hover:bg-raised"
        >
          <span aria-hidden="true">{searchOpen ? '▾ ' : '▸ '}</span>
          {t.historySearch.toggle}
        </button>
      </div>

      <HistorySearchBar workbench={workbench} snapshot={snapshot} open={searchOpen} id={searchId} />

      <WatchpointList workbench={workbench} snapshot={snapshot} />

      <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1">
        <Status label={t.controls.status}>
          <span
            role="status"
            className={running ? 'text-ok' : stopped ? 'text-changed' : 'text-ink'}
          >
            {describeRunState(snapshot, t.runState)}
          </span>
        </Status>
        <Status label={t.controls.totals}>{describeTotals(snapshot.totalSteps, snapshot.totalTStates, t.runInfo)}</Status>
        <Status label={t.controls.measuredSpeed}>{describeMeasuredSpeed(snapshot.measuredSpeed, t.runInfo)}</Status>
      </dl>
    </div>
  );
}
