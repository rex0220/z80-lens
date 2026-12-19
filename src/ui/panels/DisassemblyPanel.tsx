import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DisassembledLineKind } from '../../assembler';
import { useMessages } from '../hooks/use-lang';
import {
  DISASSEMBLY_HEADER_ROW_INDEX,
  DISASSEMBLY_ROW_HEIGHT,
  buildDisassemblyView,
  disassemblyTableLines,
  visibleDisassemblyWindow,
} from '../model/code-view';
import { formatByteList, hex16 } from '../model/format';
import { scrollDeltaToReveal } from '../model/scroll';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { Panel } from './Panel';
import { useOneScreen } from './Slot';

interface DisassemblyPanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

interface RowProps {
  /** 読み上げ用の表の中での行の番号（`aria-rowindex`）。見えている行だけを描くので、行ごとに付ける。 */
  readonly rowIndex: number;
  readonly address: number;
  /** バイト列を 16 進で並べたもの（`D3 10`）。長いデータは途中まで。 */
  readonly bytes: string;
  /** 省かずに並べたバイト列（ツールチップに出す）。 */
  readonly allBytes: string;
  readonly text: string;
  readonly kind: DisassembledLineKind;
  readonly current: boolean;
  readonly breakpoint: boolean;
  readonly sourceLine: number | undefined;
  readonly onToggle: (address: number) => void;
}

const COLUMN_COUNT = 6;

/** バイトの列に並べる数。命令は最長 4 バイトなので、省かれるのはデータの行だけ。 */
const MAX_SHOWN_BYTES = 4;

/** 行の高さ。描く行の範囲の計算と合わせるため、どの行にも同じ高さを付ける。 */
const ROW_STYLE = { height: DISASSEMBLY_ROW_HEIGHT } as const;

/** 逆アセンブルの 1 行。値が変わった行だけを描き直す（連続実行中は、毎フレーム全体が届くため）。 */
const DisassemblyTableRow = memo(function DisassemblyTableRow({
  rowIndex,
  address,
  bytes,
  allBytes,
  text,
  kind,
  current,
  breakpoint,
  sourceLine,
  onToggle,
}: RowProps) {
  const t = useMessages();
  const label = hex16(address);
  const tone =
    kind === 'instruction' ? 'text-ink' : kind === 'data' ? 'text-muted' : 'text-error';
  return (
    <tr
      aria-rowindex={rowIndex}
      data-address={label}
      data-kind={kind}
      data-current={current ? 'true' : undefined}
      aria-current={current ? 'true' : undefined}
      style={ROW_STYLE}
      className={current ? 'bg-here/15 shadow-[inset_3px_0_0_var(--color-here)]' : ''}
    >
      <td className="w-6 p-0 text-center">
        <button
          type="button"
          aria-pressed={breakpoint}
          aria-label={t.disassembly.breakpointFor(label)}
          onClick={() => onToggle(address)}
          className={`group w-6 rounded leading-none ${
            breakpoint ? 'text-breakpoint' : 'text-transparent hover:text-breakpoint/45'
          }`}
        >
          <span aria-hidden="true">●</span>
        </button>
      </td>
      <td className="w-5 p-0 pr-1 text-here" aria-hidden="true">
        {current ? '▶' : ''}
      </td>
      <th scope="row" className={`py-0.5 pr-3 text-left font-normal ${current ? 'font-semibold text-here' : 'text-faint'}`}>
        {label}
      </th>
      <td className="py-0.5 pr-3 text-muted" title={bytes === allBytes ? undefined : allBytes}>
        {bytes}
      </td>
      <td className={`py-0.5 pr-3 ${tone} ${current ? 'font-semibold' : ''}`}>
        {text}
        {kind === 'unimplemented' ? <span className="ml-2 font-sans text-xs">{t.disassembly.unimplemented}</span> : null}
        {current ? <span className="sr-only"> {t.disassembly.current}</span> : null}
      </td>
      <td className="py-0.5 pr-2 text-right text-faint">{sourceLine ?? ''}</td>
    </tr>
  );
});

/** 描いていない行のぶんの高さだけを持つ行（スクロールバーの長さと位置を、全部の行のぶんに保つ）。 */
function SpacerRow({ lines }: { readonly lines: number }) {
  return (
    <tr aria-hidden="true" style={{ height: lines * DISASSEMBLY_ROW_HEIGHT }}>
      <td colSpan={COLUMN_COUNT} className="p-0" />
    </tr>
  );
}

// 行を出す枠。1 画面の並びでは、幅ごとの最小の高さをやめて、区画の高さに合わせる（docs/architecture.md SU2-3 (e)）。
const LIST_BOX_CLASS = 'relative min-h-80 flex-1 lg:min-h-0 xl:min-h-80 2xl:min-h-0';
const FRAME_LIST_BOX_CLASS = 'relative min-h-40 flex-1';

/**
 * 逆アセンブル: メモリの内容を命令として表示し、次に実行する行を強調する。
 * 行の左端をクリックすると、アドレス単位のブレークポイントを置ける。
 * 見えている行（と、その前後の少し）だけを描く。
 */
export function DisassemblyPanel({ workbench, snapshot }: DisassemblyPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const { program, cpu } = snapshot;
  const t = useMessages();
  const oneScreen = useOneScreen();

  // メモリは実行で書き換わることがあるので、スナップショットごとに読み直す。
  // スクロールだけで描き直すとき（スナップショットは同じ）は、作り直さない。
  const { view, lines, rowCount, currentIndex } = useMemo(() => {
    const built = buildDisassemblyView((address) => workbench.board.memory.peek(address), {
      program: snapshot.program,
      cpu: snapshot.cpu,
      breakpoints: snapshot.breakpoints,
    });
    const tableLines = disassemblyTableLines(built);
    return {
      view: built,
      lines: tableLines,
      rowCount: tableLines.filter((line) => line.kind === 'row').length,
      currentIndex: tableLines.findIndex((line) => line.kind === 'row' && line.row.current),
    };
  }, [workbench, snapshot]);
  const lineWindow = visibleDisassemblyWindow(lines.length, scrollTop, viewportHeight);
  const shown = lines.slice(lineWindow.first, lineWindow.first + lineWindow.count);
  const linesAfter = lines.length - lineWindow.first - shown.length;
  const toggle = useCallback((address: number) => workbench.toggleBreakpoint(address), [workbench]);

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

  // 次に実行する行が枠の外に出たら、枠の中だけをスクロールして見えるようにする。
  // その行を描いているとは限らないので、DOM ではなく行の位置から計算する。
  // 画面に出す前に直す（useLayoutEffect）。描いた後に直すと、プログラムを切り替えた直後の
  // 1 フレームを、古いスクロール位置で選んだ行の範囲のまま描いてしまう（枠の上が空になる）。
  // 動かさなかったときも、描く範囲を決めるスクロール位置（state）を、枠の今の位置に合わせる。
  // スクロールのイベントは急がない更新として後で反映されるので、連続実行のスナップショットが
  // 先に描かれると、state だけが古いままになり、見えている行（実行中の行も）を描かないことがある。
  // 次に実行する行が変わらず、枠の高さだけが変わったとき（1 画面の並びで、区画の高さが変わった。
  // docs/architecture.md SU2-8 (a)）は、前の高さで、その行が見えていた時だけ、見え続けるように動かす
  // （利用者がスクロールで動かしていれば、そのままにする）。
  const pc = cpu.PC;
  const followed = useRef<{
    readonly pc: number;
    readonly program: typeof program;
    readonly currentIndex: number;
    readonly height: number;
  }>(undefined);
  useLayoutEffect(() => {
    const previous = followed.current;
    followed.current = { pc, program, currentIndex, height: viewportHeight };
    const container = scrollRef.current;
    if (container === null || currentIndex < 0) {
      return;
    }
    const top = currentIndex * DISASSEMBLY_ROW_HEIGHT;
    const deltaFor = (height: number): number =>
      scrollDeltaToReveal(
        top,
        top + DISASSEMBLY_ROW_HEIGHT,
        container.scrollTop,
        container.scrollTop + height,
        DISASSEMBLY_ROW_HEIGHT,
      );
    const sameLine =
      previous !== undefined &&
      previous.pc === pc &&
      previous.program === program &&
      previous.currentIndex === currentIndex;
    const delta = sameLine && deltaFor(previous.height) !== 0 ? 0 : deltaFor(viewportHeight);
    if (delta !== 0) {
      container.scrollTop += delta;
    }
    setScrollTop(container.scrollTop);
  }, [pc, program, currentIndex, viewportHeight]);

  return (
    <Panel
      title={t.disassembly.title}
      fill
      aside={
        view.truncated ? (
          <span className="text-xs text-muted">{t.disassembly.truncated}</span>
        ) : undefined
      }
    >
      <div className={oneScreen ? FRAME_LIST_BOX_CLASS : LIST_BOX_CLASS}>
        <div
          ref={scrollRef}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
          // 枠の中の行を、ページのスクロール位置の目印（scroll anchoring）にさせない。プログラムの対応の
          // 無いメモリ（CP/M モード）では、一覧が PC から始まるので、連続実行中は、フレームごとに行が
          // 1〜2 行ずれる。ページの上端がこの枠にかかっていると、ブラウザが枠の中の行を目印に選び、
          // 行がずれたぶんだけページをスクロールし直すので、ページ全体が細かく上下に揺れる。
          className="absolute inset-0 overflow-auto rounded border border-line [overflow-anchor:none]"
        >
          <table
            aria-rowcount={rowCount + 1}
            className="w-full border-collapse font-mono text-sm whitespace-nowrap"
          >
            <thead className="sticky top-0 bg-raised text-xs text-muted">
              <tr aria-rowindex={DISASSEMBLY_HEADER_ROW_INDEX}>
                <th scope="col" className="w-6 p-0">
                  <span className="sr-only">{t.disassembly.columns.breakpoint}</span>
                </th>
                <th scope="col" className="w-5 p-0">
                  <span className="sr-only">{t.disassembly.columns.pc}</span>
                </th>
                <th scope="col" className="py-1 pr-3 text-left font-normal">
                  {t.disassembly.columns.address}
                </th>
                <th scope="col" className="py-1 pr-3 text-left font-normal">
                  {t.disassembly.columns.bytes}
                </th>
                <th scope="col" className="py-1 pr-3 text-left font-normal">
                  {t.disassembly.columns.instruction}
                </th>
                <th scope="col" className="py-1 pr-2 text-right font-normal">
                  {t.disassembly.columns.line}
                </th>
              </tr>
            </thead>
            <tbody>
              {lineWindow.first > 0 ? <SpacerRow lines={lineWindow.first} /> : null}
              {shown.map((line, offset) =>
                line.kind === 'gap' ? (
                  // まとまりの間の区切り（表示していないアドレスがある）。
                  <tr
                    key={`gap-${lineWindow.first + offset}`}
                    aria-hidden="true"
                    data-gap="true"
                    style={ROW_STYLE}
                  >
                    <td colSpan={COLUMN_COUNT} className="py-0.5 text-center text-faint">
                      ⋮
                    </td>
                  </tr>
                ) : (
                  <DisassemblyTableRow
                    key={line.row.address}
                    rowIndex={line.rowIndex}
                    address={line.row.address}
                    bytes={formatByteList(line.row.bytes, MAX_SHOWN_BYTES)}
                    allBytes={formatByteList(line.row.bytes)}
                    text={line.row.text}
                    kind={line.row.kind}
                    current={line.row.current}
                    breakpoint={line.row.breakpoint}
                    sourceLine={line.row.sourceLine}
                    onToggle={toggle}
                  />
                ),
              )}
              {linesAfter > 0 ? <SpacerRow lines={linesAfter} /> : null}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}
