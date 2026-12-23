import { useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useMessages } from '../hooks/use-lang';
import { useScrollPadding } from '../hooks/use-scroll-padding';
import { buildHistoryControls } from '../model/history-view';
import { describeMeasuredSpeed, describeRunState, describeTotals } from '../model/messages';
import { SPEED_OPTIONS, speedLabel } from '../model/run-scheduler';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { HistorySearchBar } from './HistorySearchBar';
import { useOneScreen } from './Slot';
import { WatchpointList } from './WatchpointList';

interface ControlPanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

interface ControlBarProps extends ControlPanelProps {
  /** Run か Step を押したときに呼ぶ（Step Back では呼ばない）。 */
  readonly onExecute?: (() => void) | undefined;
  /** 実行の行の最後（ボタンのすぐ下）に出す知らせ。無ければ、何も置かない。 */
  readonly notice?: ReactNode;
}

interface ControlButtonProps {
  readonly onClick: () => void;
  readonly disabled?: boolean;
  /** ボタンの説明（ツールチップ）。 */
  readonly title?: string | undefined;
  /** 主な操作（Run）を目立たせる。 */
  readonly primary?: boolean;
  readonly children: ReactNode;
}

function ControlButton({ onClick, disabled = false, title, primary = false, children }: ControlButtonProps) {
  const tone = primary
    ? 'border-ok text-ok enabled:hover:bg-ok/15'
    : 'border-line text-ink enabled:hover:bg-raised';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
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

/*
 * 上に残す部分の見た目（docs/architecture.md SU1-3）。ヘッダーの 3 つの部分（題・残す部分・流れる部分）は、
 * すき間なしで縦につながって、1 つの枠に見える。
 *
 * - 幅 1024px 以上（lg）: 残す部分（実行の行と履歴の行）が、まとめて画面の上に残る
 * - それより狭い画面: 残す部分は箱を作らず、実行の行だけが残る。履歴の行は、その下で流れる
 *
 * 残る帯は、表示の領域を取りすぎないように、上下の余白を、ほかの部分より小さくする。
 * 重なりの順（100）: パネルの中で残る表の見出し（10）より上、共有の結果の吹き出し（300）と、
 * ファイルを運んでいるあいだの案内（400）より下。
 */
const BAR_CLASS =
  'contents lg:sticky lg:top-0 lg:z-[100] lg:flex lg:flex-col lg:gap-3 lg:border lg:border-line lg:bg-panel lg:px-4 lg:py-2';
const RUN_ROW_CLASS =
  'flex flex-wrap items-center gap-2 max-lg:sticky max-lg:top-0 max-lg:z-[100] max-lg:border max-lg:border-line max-lg:bg-panel max-lg:px-4 max-lg:py-2';
const HISTORY_ROW_CLASS =
  'flex flex-wrap items-center gap-x-3 gap-y-2 max-lg:border-x max-lg:border-line max-lg:bg-panel max-lg:px-4 max-lg:pt-3';
const REST_CLASS = 'flex flex-col gap-3 rounded-b-lg border border-t-0 border-line bg-panel px-4 py-3';
/**
 * 流れる部分の、1 画面の並びでの指定（docs/architecture.md SU2-3 (c)）。同じ部品を、細い 1 行に並べる:
 * 「検索」のボタン｜Watchpoint の開閉のボタン｜状態。開いた検索の欄と Watchpoint の一覧は、
 * その下の行に、横いっぱいに入る（開いた順ではなく、検索の欄が上）。
 *
 * 下に伸びる高さには、上限がある（全体で 13.75rem = 220 px。1 行目は中身の高さで、測ると 43 px なので、
 * 下に伸びるのは、残りの約 177 px。docs/architecture.md SU2-7 のステップ 4）。
 * 1 行目は中身の高さのまま、下の行は、上限を越えるぶんだけ縮み、その中でスクロールする
 * （Watchpoint を足しても、下の区画は、それ以上は押されない）。
 */
const REST_STRIP_CLASS =
  'grid max-h-[13.75rem] auto-rows-[minmax(0,auto)] grid-cols-[auto_auto_minmax(0,1fr)] grid-rows-[auto] items-center gap-x-4 gap-y-2 rounded-b-lg border border-t-0 border-line bg-panel px-4 py-1.5';
const STRIP_SEARCH_CLASS = 'col-start-1 row-start-1';
const STATUS_CLASS = 'm-0 flex flex-wrap gap-x-6 gap-y-1';
const STRIP_STATUS_CLASS = `${STATUS_CLASS} col-start-3 row-start-1`;

/**
 * 実行コントロール: Run / Pause / Step Back / Step / Reset、速度の選択、履歴の位置と検索の欄、
 * Watchpoint の一覧、実行の状態の表示。
 *
 * 2 つの部分を、続けて出す。**残す部分**（実行の行と履歴の行）は、ページをスクロールしても画面の上に残る。
 * **流れる部分**（検索・Watchpoint・状態）は、ページと一緒に流れる。置く場所は、箱を作らない `<header>` の中
 * （残す部分が、ページ全体の高さの中で残るように。docs/architecture.md SU1-3 (b)）。
 */
export function ControlPanel({ workbench, snapshot, onExecute, notice }: ControlBarProps) {
  return (
    <>
      <ControlBar workbench={workbench} snapshot={snapshot} onExecute={onExecute} notice={notice} />
      <ControlRest workbench={workbench} snapshot={snapshot} />
    </>
  );
}

/** 残す部分: 実行の行（Run / Pause / Step Back / Step / Reset、速度、過去を表示中のしるし、知らせ）と、履歴の行。 */
function ControlBar({ workbench, snapshot, onExecute, notice }: ControlBarProps) {
  const { running, history } = snapshot;
  const t = useMessages();
  const controls = buildHistoryControls(history, running, t.history);
  // lrexos モードで門が「Reset が要る」の間は、Step・Run と、履歴の記録の切り替えを止める（docs/architecture.md
  // S4b-4 (c)・S4b-5 (b)。記録の切り替えは、過去位置では止めない）。標準・CP/M モードの門は、いつも開。
  const resetRequired = snapshot.gate === 'reset-required';
  // フォーカスの移った先が、残っている帯の下に隠れないように、帯の高さを、ページのスクロールの余白にする。
  // 1 画面の並びでは、ページがスクロールせず、何も隠れないので、余白は入れない。
  const oneScreen = useOneScreen();
  const bar = useRef<HTMLDivElement>(null);
  const runRow = useRef<HTMLDivElement>(null);
  useScrollPadding(bar, runRow, !oneScreen);
  const run = (): void => {
    onExecute?.();
    workbench.run();
  };
  const step = (): void => {
    onExecute?.();
    workbench.step();
  };

  return (
    <div ref={bar} data-control="bar" className={BAR_CLASS}>
      <div ref={runRow} data-control="run" className={RUN_ROW_CLASS}>
        <ControlButton primary onClick={run} disabled={running || resetRequired}>
          ▶ Run
        </ControlButton>
        <ControlButton onClick={() => workbench.pause()} disabled={!running}>
          ⏸ Pause
        </ControlButton>
        <ControlButton onClick={() => workbench.stepBack()} disabled={!controls.canStepBack}>
          Step Back
        </ControlButton>
        <ControlButton onClick={step} disabled={running || resetRequired}>
          Step
        </ControlButton>
        <ControlButton
          onClick={() => workbench.reset()}
          title={snapshot.mode === 'lrexos' ? t.controls.resetTitleLrexos : undefined}
        >
          Reset
        </ControlButton>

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
        {notice}
      </div>

      {/* 履歴: スライダーの左端がいちばん古い位置、右端が最新。 */}
      <div data-history="controls" className={HISTORY_ROW_CLASS}>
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
            disabled={!controls.canToggleRecording || resetRequired}
            onChange={(event) => workbench.setHistoryRecording(event.target.checked)}
            className="accent-accent disabled:cursor-not-allowed"
          />
          {t.controls.recordHistory}
        </label>
      </div>
    </div>
  );
}

/**
 * 流れる部分: 履歴の検索（開閉のボタンと欄）、Watchpoint の一覧、実行の状態の表示。
 * 開閉のボタンは、開く欄のすぐ上に置く（残す部分に置くと、ページをスクロールした先で押したときに、
 * 開いた欄が画面の外になる。docs/architecture.md SU1-6 の 1）。
 */
function ControlRest({ workbench, snapshot }: ControlPanelProps) {
  const { running, stop } = snapshot;
  const stopped = !running && stop !== undefined;
  const t = useMessages();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchId = useId();
  const strip = useOneScreen();

  return (
    <div data-control="rest" className={strip ? REST_STRIP_CLASS : REST_CLASS}>
      <div className={strip ? STRIP_SEARCH_CLASS : undefined}>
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

      <dl className={strip ? STRIP_STATUS_CLASS : STATUS_CLASS}>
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
