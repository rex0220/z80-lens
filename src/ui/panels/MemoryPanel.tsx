import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMessages } from '../hooks/use-lang';
import { EFFECT_RING_CLASS, effectClass, effectKey, pendingEffect } from '../model/effects';
import { formatCount, hex16, hex8 } from '../model/format';
import { describeLastStep } from '../model/messages';
import {
  buildAccessMap,
  buildWriteDetails,
  followTarget,
  formatAddressRange,
  summarizeAccesses,
} from '../model/memory-access';
import type { MemoryAccessKind } from '../model/memory-access';
import {
  MEMORY_BYTES_PER_ROW,
  MEMORY_ROW_COUNT,
  MEMORY_ROW_HEIGHT,
  buildMemoryRow,
  createRegionLookup,
  isDataAccess,
  namedRegions,
  parseAddressInput,
  rowOfAddress,
  rowRegion,
  scrollTopOfRow,
  scrollTopToReveal,
  topAddressOfScroll,
  visibleRowWindow,
} from '../model/memory-view';
import type { MemoryCellKind, MemoryRow } from '../model/memory-view';
import type { LrexosRegion } from '../../explain';
import { MAX_WATCHPOINTS, sameWatchTarget } from '../model/watchpoints';
import type { AddWatchpointResult, Watchpoint } from '../model/watchpoints';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { Panel } from './Panel';
import { useOneScreen } from './Slot';
import { accessClass } from './access-style';

interface MemoryPanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

/** 番地・領域・16 バイト・ASCII。 */
const COLUMN_COUNT = MEMORY_BYTES_PER_ROW + 3;

const COLUMN_OFFSETS = Array.from({ length: MEMORY_BYTES_PER_ROW }, (_, offset) => offset);

const KIND_TEXT: Readonly<Record<MemoryCellKind, string>> = {
  rom: 'text-rom',
  ram: 'text-ink',
  unmapped: 'text-faint',
};

const KIND_LABELS: Readonly<Record<MemoryCellKind, string>> = {
  rom: 'ROM',
  ram: 'RAM',
  unmapped: '—',
};

/** 文字で出す順（命令の流れの順: 取り出して、読んで、書く）。 */
const SUMMARY_ORDER: readonly MemoryAccessKind[] = ['fetch', 'read', 'write', 'blocked'];

interface RowProps {
  readonly row: MemoryRow;
  /** この行の中にある、移動先として指定されたアドレス。無ければ undefined。 */
  readonly target: number | undefined;
  /** 1 命令ぶんの動きの番号。番号があるときだけ、読み書きしたバイトを短く縁取る。 */
  readonly effect: number | undefined;
  /** 名前のある番地の領域（lrexos モード。「領域」の列に、種類の代わりに出す）。ほかのモードは undefined。 */
  readonly region: LrexosRegion | undefined;
}

/**
 * メモリダンプの 1 行。内容が変わった行だけを描き直す（連続実行中は毎フレーム届くため）。
 * 1 命令ぶんの動きの番号が変わったときも描き直す（連続実行中は番号が無いので、変わらない）。
 */
const MemoryTableRow = memo(
  function MemoryTableRow({ row, target, effect, region }: RowProps) {
    const t = useMessages();
    const kind = row.cells[0]?.kind ?? 'unmapped';
    return (
      <tr data-row-address={hex16(row.address)} style={{ height: MEMORY_ROW_HEIGHT }}>
        <th scope="row" className={`px-2 py-0 text-left font-semibold ${KIND_TEXT[kind]}`}>
          {hex16(row.address)}
        </th>
        <td
          title={region === undefined ? undefined : KIND_LABELS[kind]}
          className={`py-0 pr-2 font-sans text-xs ${KIND_TEXT[kind]}`}
        >
          {region === undefined ? KIND_LABELS[kind] : t.memoryPanel.regions[region]}
        </td>
        {row.cells.map((cell, offset) => (
          <td
            key={effectKey(String(cell.address), effect, isDataAccess(cell.access))}
            data-address={hex16(cell.address)}
            data-kind={cell.kind}
            data-access={cell.access}
            data-target={cell.address === target ? 'true' : undefined}
            title={
              cell.access === undefined
                ? undefined
                : `${hex16(cell.address)}: ${t.memoryAccess[cell.access]}`
            }
            className={`px-1 py-0 text-center ${offset === 8 ? 'border-l border-line' : ''} ${
              KIND_TEXT[cell.kind]
            } ${accessClass(cell.access)} ${cell.address === target ? 'ring-2 ring-accent ring-inset' : ''} ${effectClass(
              EFFECT_RING_CLASS,
              effect,
              isDataAccess(cell.access),
            )}`}
          >
            {hex8(cell.value)}
          </td>
        ))}
        <td className="py-0 pr-2 pl-3 whitespace-pre text-muted">{row.ascii}</td>
      </tr>
    );
  },
  (previous, next) =>
    previous.row.address === next.row.address &&
    previous.row.signature === next.row.signature &&
    previous.target === next.target &&
    previous.effect === next.effect &&
    previous.region === next.region,
);

interface JumpButtonProps {
  readonly label: string;
  readonly address: number;
  readonly onJump: (address: number) => void;
}

function JumpButton({ label, address, onJump }: JumpButtonProps) {
  const t = useMessages();
  return (
    <button
      type="button"
      onClick={() => onJump(address)}
      title={t.memoryPanel.jumpTo(hex16(address))}
      className="rounded border border-line px-2 py-1 font-mono text-xs text-ink hover:bg-raised"
    >
      {label}
    </button>
  );
}

// 1 画面の並びでは、パネルを区画の高さいっぱいに広げ、行を出す枠が、残りの高さを取る
// （docs/architecture.md SU2-3 (e)）。区画が低くても、枠は数行ぶんの高さ（10rem）を保つ。
const BODY_CLASS = 'flex flex-col gap-2';
const FRAME_BODY_CLASS = 'flex min-h-0 flex-1 flex-col gap-2';
const TABLE_BOX_CLASS = 'h-[23.5rem] overflow-auto rounded border border-line';
const FRAME_TABLE_BOX_CLASS = 'min-h-40 flex-1 overflow-auto rounded border border-line';

/**
 * メモリダンプ: 64KB を 16 進と ASCII で表示する。
 * 見えている行だけを描き、ROM / RAM を区別し、直前の命令が読み書きしたバイトを強調する。
 */
export function MemoryPanel({ workbench, snapshot }: MemoryPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [addressText, setAddressText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [target, setTarget] = useState<number>();
  const [follow, setFollow] = useState(true);
  /** 縁取りの動きが終わった演出の番号（`pendingEffect`）。 */
  const [finishedEffect, setFinishedEffect] = useState<number>();
  /**
   * 「書き込みを監視」の結果（文は描くときに、今の言語で作る）。`'disabled'` は、同じ条件が一覧に
   * あるが無効のとき。結果は一覧で決まるので、そのときの一覧と、今の一覧が同じあいだだけ出す。
   */
  const [watchResult, setWatchResult] = useState<{
    result: AddWatchpointResult | 'disabled';
    address: number;
    watchpoints: readonly Watchpoint[];
  }>();

  const { memory } = workbench.board;
  const { lastStep, cpu, running } = snapshot;
  const effect = pendingEffect(snapshot.effect, finishedEffect);
  const regions = memory.regions();
  const named = namedRegions(snapshot.mode);
  const kindOf = useMemo(() => createRegionLookup(regions), [regions]);
  const accessMap = useMemo(() => buildAccessMap(lastStep), [lastStep]);
  const summary = useMemo(() => summarizeAccesses(accessMap), [accessMap]);
  const t = useMessages();
  const oneScreen = useOneScreen();
  const writes = useMemo(() => buildWriteDetails(lastStep, t.writeDetail), [lastStep, t]);

  // 行が見えている部分の高さ（見出しの行を除く）を測る。枠の大きさが変わったら測り直す。
  useEffect(() => {
    const container = scrollRef.current;
    if (container === null) {
      return;
    }
    const measure = (): void => {
      const header = container.querySelector('thead')?.getBoundingClientRect().height ?? 0;
      setViewportHeight(Math.max(container.clientHeight - header, 0));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  /** 枠をスクロールする。端を越える位置は、枠が実際に動いた位置に直して覚える。 */
  const scrollTo = useCallback((top: number) => {
    const container = scrollRef.current;
    if (container === null) {
      return;
    }
    container.scrollTop = top;
    setScrollTop(container.scrollTop);
  }, []);

  /** `address` の行を枠のいちばん上に出し、そのバイトに印を付ける。 */
  const jumpTo = useCallback(
    (address: number) => {
      setTarget(address & 0xFFFF);
      scrollTo(scrollTopOfRow(rowOfAddress(address)));
    },
    [scrollTo],
  );

  // 直前の命令が読み書きした場所が見えていなければ、そこへ移動する。
  // 命令も追いかけの設定も変わらず、枠の高さだけが変わったとき（1 画面の並びで、区画の高さが変わった。
  // docs/architecture.md SU2-8 (a)）は、前の高さで、その場所が見えていた時だけ、見え続けるように動かす。
  // 見えていなければ（番地の欄や、スクロールで、利用者が動かした）、そのままにする。
  const followed = useRef<{ readonly lastStep: typeof lastStep; readonly follow: boolean; readonly height: number }>(
    undefined,
  );
  useEffect(() => {
    const previous = followed.current;
    followed.current = { lastStep, follow, height: viewportHeight };
    const address = follow ? followTarget(lastStep) : undefined;
    const container = scrollRef.current;
    if (address === undefined || container === null) {
      return;
    }
    const sameStep = previous !== undefined && previous.lastStep === lastStep && previous.follow === follow;
    if (sameStep && scrollTopToReveal(address, container.scrollTop, previous.height) !== undefined) {
      return;
    }
    const top = scrollTopToReveal(address, container.scrollTop, viewportHeight);
    if (top !== undefined) {
      scrollTo(top);
    }
  }, [lastStep, follow, viewportHeight, scrollTo]);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const address = parseAddressInput(addressText);
    setInvalid(address === undefined);
    if (address !== undefined) {
      jumpTo(address);
    }
  };

  /**
   * 番地の欄の番地（空なら、枠のいちばん上に見えている行の先頭の番地）への、書き込みの Watchpoint を
   * 足す（docs/architecture.md S2a-6 (c)）。読み出しや範囲は、実行コントロールの一覧から足す。
   */
  const watchWrites = (): void => {
    const top = topAddressOfScroll(scrollRef.current?.scrollTop ?? scrollTop);
    const address = addressText.trim() === '' ? top : parseAddressInput(addressText);
    setInvalid(address === undefined);
    if (address === undefined) {
      setWatchResult(undefined);
      return;
    }
    const watchTarget = { kind: 'memory', access: 'write', start: address, end: address } as const;
    const result = workbench.addWatchpoint(watchTarget);
    // 足した後の一覧（足せなければ、今の一覧のまま）。
    const { watchpoints } = workbench.getSnapshot();
    // 同じ条件が無効になっていれば、「もう監視しています」とは言わない（その書き込みでは止まらない）。
    const disabled =
      result === 'duplicate' &&
      watchpoints.some((watchpoint) => !watchpoint.enabled && sameWatchTarget(watchpoint.target, watchTarget));
    setWatchResult({ result: disabled ? 'disabled' : result, address, watchpoints });
  };

  // 一覧が変わったら（消す・切り替える・ほかから足す・プリセットで空になる）、前の結果は出さない。
  const shownWatchResult = watchResult?.watchpoints === snapshot.watchpoints ? watchResult : undefined;
  const watchNotice = (() => {
    if (shownWatchResult === undefined) {
      return undefined;
    }
    const address = `0x${hex16(shownWatchResult.address)}`;
    switch (shownWatchResult.result) {
      case 'added':
        return t.memoryPanel.watchAdded(address);
      case 'duplicate':
        return t.memoryPanel.watchDuplicate(address);
      case 'disabled':
        return t.memoryPanel.watchDisabled(address);
      case 'full':
        return t.watchpointList.full(formatCount(MAX_WATCHPOINTS));
    }
  })();

  // メモリは実行で書き換わるので、スナップショットごとに、見えている行だけを読み直す。
  const rowWindow = visibleRowWindow(scrollTop, viewportHeight);
  const rows = Array.from({ length: rowWindow.count }, (_, index) =>
    buildMemoryRow((address) => memory.peek(address), kindOf, accessMap, rowWindow.first + index),
  );
  const rowsAfter = MEMORY_ROW_COUNT - rowWindow.first - rowWindow.count;
  const shownKinds = SUMMARY_ORDER.filter((kind) => summary[kind].length > 0);
  // 表の下の 2 つの文は、止まっているあいだは、幅に入りきらなければ折り返す。連続実行中は、
  // 命令ごとに長さが変わって行数が増減し、パネルの高さが揺れるので、1 行に固定する
  // （入りきらない分は、止めるまで見えない）。
  const lineLayout = running ? 'h-5 flex-nowrap overflow-hidden whitespace-nowrap' : 'flex-wrap';

  return (
    <Panel title={t.memoryPanel.title} fill={oneScreen}>
      <div className={oneScreen ? FRAME_BODY_CLASS : BODY_CLASS}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <form onSubmit={submit} className="flex items-center gap-2" noValidate>
            <label className="flex items-center gap-2 text-sm text-muted">
              {t.memoryPanel.address}
              <input
                type="text"
                value={addressText}
                onChange={(event) => {
                  setAddressText(event.target.value);
                  setInvalid(false);
                  setWatchResult(undefined);
                }}
                placeholder="4000"
                maxLength={6}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={invalid}
                aria-describedby={invalid ? 'memory-address-error' : undefined}
                className={`w-20 rounded border bg-raised px-2 py-1 font-mono text-sm text-ink ${
                  invalid ? 'border-error' : 'border-line'
                }`}
              />
            </label>
            <button
              type="submit"
              className="rounded border border-line px-3 py-1 text-sm font-semibold text-ink hover:bg-raised"
            >
              {t.memoryPanel.go}
            </button>
            <button
              type="button"
              onClick={watchWrites}
              title={t.memoryPanel.watchWritesTitle}
              className="rounded border border-line px-3 py-1 text-sm font-semibold text-ink hover:bg-raised"
            >
              {t.memoryPanel.watchWrites}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <JumpButton label="PC" address={cpu.PC} onJump={jumpTo} />
            <JumpButton label="SP" address={cpu.SP} onJump={jumpTo} />
            {/* lrexos モードは、名前のある 5 つの領域（docs/architecture.md S4b-7）。ほかは、メモリの割り当て。 */}
            {named === undefined
              ? regions.map((region) => (
                  <JumpButton
                    key={region.start}
                    label={`${region.name ?? KIND_LABELS[region.kind]} ${hex16(region.start)}`}
                    address={region.start}
                    onJump={jumpTo}
                  />
                ))
              : named.map((region) => (
                  <JumpButton
                    key={region.start}
                    label={`${t.memoryPanel.regions[region.name]} ${hex16(region.start)}`}
                    address={region.start}
                    onJump={jumpTo}
                  />
                ))}
          </div>

          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={follow}
              onChange={(event) => setFollow(event.target.checked)}
              className="accent-accent"
            />
            {t.memoryPanel.follow}
          </label>
        </div>

        {invalid ? (
          <p id="memory-address-error" role="alert" className="m-0 text-sm text-error">
            {t.memoryPanel.invalidAddress}
          </p>
        ) : null}
        {/*
          「書き込みを監視」の結果。知らせの枠はいつも置き、中身だけを変える（中身が変わったときに
          読み上げられるように）。空のあいだは見えなくして、場所も取らない。
          role="status" は実行の状態の表示が使っているので、aria-live で（ShareButton と同じ）。
        */}
        <p
          aria-live="polite"
          data-memory-watch={shownWatchResult?.result}
          className={
            watchNotice === undefined
              ? 'sr-only'
              : `m-0 text-sm ${shownWatchResult?.result === 'added' ? 'text-ok' : 'text-changed'}`
          }
        >
          {watchNotice ?? ''}
        </p>

        <div
          ref={scrollRef}
          role="group"
          aria-label={t.memoryPanel.contents}
          tabIndex={0}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
          className={oneScreen ? FRAME_TABLE_BOX_CLASS : TABLE_BOX_CLASS}
        >
          <table
            aria-rowcount={MEMORY_ROW_COUNT + 1}
            className="border-collapse font-mono text-sm whitespace-nowrap"
          >
            <thead className="sticky top-0 z-10 bg-raised text-xs text-muted">
              <tr>
                <th scope="col" className="px-2 py-1 text-left font-normal">
                  {t.memoryPanel.columns.address}
                </th>
                <th scope="col" className="py-1 pr-2 text-left font-normal">
                  {t.memoryPanel.columns.region}
                </th>
                {COLUMN_OFFSETS.map((offset) => (
                  <th
                    key={offset}
                    scope="col"
                    className={`px-1 py-1 text-center font-normal ${offset === 8 ? 'border-l border-line' : ''}`}
                  >
                    +{offset.toString(16).toUpperCase()}
                  </th>
                ))}
                <th scope="col" className="py-1 pr-2 pl-3 text-left font-normal">
                  ASCII
                </th>
              </tr>
            </thead>
            <tbody
              onAnimationEnd={(event) => {
                if (event.animationName === EFFECT_RING_CLASS) {
                  setFinishedEffect(snapshot.effect);
                }
              }}
            >
              {/* 描いていない行のぶんの高さ。スクロールバーの長さと位置を、4096 行ぶんに保つ。 */}
              {rowWindow.first > 0 ? (
                <tr aria-hidden="true" style={{ height: rowWindow.first * MEMORY_ROW_HEIGHT }}>
                  <td colSpan={COLUMN_COUNT} className="p-0" />
                </tr>
              ) : null}
              {rows.map((row) => (
                <MemoryTableRow
                  key={row.address}
                  row={row}
                  effect={effect}
                  region={rowRegion(row.address, snapshot.mode)}
                  target={
                    target !== undefined && rowOfAddress(target) === rowOfAddress(row.address)
                      ? target
                      : undefined
                  }
                />
              ))}
              {rowsAfter > 0 ? (
                <tr aria-hidden="true" style={{ height: rowsAfter * MEMORY_ROW_HEIGHT }}>
                  <td colSpan={COLUMN_COUNT} className="p-0" />
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <p data-memory-access="summary" className={`m-0 flex items-center gap-x-3 gap-y-1 text-sm ${lineLayout}`}>
          <span className="text-muted">{describeLastStep(lastStep, t.lastStep)}:</span>
          {shownKinds.length === 0 ? <span className="text-faint">{t.memoryPanel.noAccess}</span> : null}
          {shownKinds.map((kind) => (
            <span
              key={kind}
              data-access-kind={kind}
              className={`flex items-center gap-1 ${running ? 'shrink-0' : 'flex-wrap'}`}
            >
              <span className={`rounded px-1 font-mono ${accessClass(kind)}`}>00</span>
              <span className="text-muted">{t.memoryAccess[kind]}</span>
              {summary[kind].map((range) => (
                <button
                  key={range.start}
                  type="button"
                  onClick={() => jumpTo(range.start)}
                  title={t.memoryPanel.jumpTo(hex16(range.start))}
                  className="rounded px-1 font-mono text-ink underline hover:bg-raised"
                >
                  {formatAddressRange(range)}
                </button>
              ))}
            </span>
          ))}
        </p>

        {/* 書き込みが無いときも 1 行ぶんの高さを取る（連続実行中に、パネルの高さが揺れないように）。 */}
        <p
          data-memory-access="writes"
          className={`m-0 flex min-h-5 items-center gap-x-3 gap-y-1 text-sm ${lineLayout}`}
        >
          {writes.length === 0 ? null : <span className="text-muted">{t.memoryPanel.writes}</span>}
          {writes.map((write, index) => (
            <span
              // 同じ番地に 2 回書く命令は無いが、起きた順をそのまま key にする。
              key={index}
              data-write-address={hex16(write.address)}
              data-written={write.written ? 'true' : 'false'}
              className={`rounded px-1 font-mono text-ink ${running ? 'shrink-0' : ''} ${accessClass(
                write.written ? 'write' : 'blocked',
              )}`}
            >
              {write.text}
            </span>
          ))}
        </p>
      </div>
    </Panel>
  );
}
