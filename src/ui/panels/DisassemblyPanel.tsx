import { Fragment, memo, useCallback, useEffect, useRef } from 'react';
import type { DisassembledLineKind } from '../../assembler';
import { buildDisassemblyView } from '../model/code-view';
import { formatByteList, hex16 } from '../model/format';
import { scrollDeltaToReveal } from '../model/scroll';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { Panel } from './Panel';

interface DisassemblyPanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

interface RowProps {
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

/** 逆アセンブルの 1 行。値が変わった行だけを描き直す（連続実行中は、毎フレーム全体が届くため）。 */
const DisassemblyTableRow = memo(function DisassemblyTableRow({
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
  const label = hex16(address);
  const tone =
    kind === 'instruction' ? 'text-ink' : kind === 'data' ? 'text-muted' : 'text-error';
  return (
    <tr
      data-address={label}
      data-kind={kind}
      data-current={current ? 'true' : undefined}
      aria-current={current ? 'true' : undefined}
      className={current ? 'bg-current/15 shadow-[inset_3px_0_0_var(--color-current)]' : ''}
    >
      <td className="w-6 p-0 text-center">
        <button
          type="button"
          aria-pressed={breakpoint}
          aria-label={`0x${label} のブレークポイント`}
          onClick={() => onToggle(address)}
          className={`group w-6 rounded leading-none ${
            breakpoint ? 'text-breakpoint' : 'text-transparent hover:text-breakpoint/45'
          }`}
        >
          <span aria-hidden="true">●</span>
        </button>
      </td>
      <td className="w-5 p-0 pr-1 text-current" aria-hidden="true">
        {current ? '▶' : ''}
      </td>
      <th scope="row" className={`py-0.5 pr-3 text-left font-normal ${current ? 'font-semibold text-current' : 'text-faint'}`}>
        {label}
      </th>
      <td className="py-0.5 pr-3 text-muted" title={bytes === allBytes ? undefined : allBytes}>
        {bytes}
      </td>
      <td className={`py-0.5 pr-3 ${tone} ${current ? 'font-semibold' : ''}`}>
        {text}
        {kind === 'unimplemented' ? <span className="ml-2 font-sans text-xs">未実装</span> : null}
        {current ? <span className="sr-only">（次に実行する命令）</span> : null}
      </td>
      <td className="py-0.5 pr-2 text-right text-faint">{sourceLine ?? ''}</td>
    </tr>
  );
});

/**
 * 逆アセンブル: メモリの内容を命令として表示し、次に実行する行を強調する。
 * 行の左端をクリックすると、アドレス単位のブレークポイントを置ける。
 */
export function DisassemblyPanel({ workbench, snapshot }: DisassemblyPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { program, cpu, breakpoints } = snapshot;

  // メモリは実行で書き換わることがあるので、スナップショットごとに読み直す。
  const view = buildDisassemblyView((address) => workbench.board.memory.peek(address), {
    program,
    cpu,
    breakpoints,
  });
  const toggle = useCallback((address: number) => workbench.toggleBreakpoint(address), [workbench]);

  // 次に実行する行が枠の外に出たら、枠の中だけをスクロールして見えるようにする。
  const pc = cpu.PC;
  useEffect(() => {
    const container = scrollRef.current;
    const row = container?.querySelector<HTMLElement>('tr[data-current="true"]');
    if (container === null || row === null || row === undefined) {
      return;
    }
    const frame = container.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    const headerHeight = container.querySelector('thead')?.getBoundingClientRect().height ?? 0;
    container.scrollTop += scrollDeltaToReveal(
      rowBox.top,
      rowBox.bottom,
      frame.top + headerHeight,
      frame.top + container.clientHeight,
      rowBox.height,
    );
  }, [pc, program]);

  return (
    <Panel
      title="逆アセンブル"
      fill
      aside={
        view.truncated ? (
          <span className="text-xs text-muted">PC の周辺だけを表示</span>
        ) : undefined
      }
    >
      <div className="relative min-h-80 flex-1 lg:min-h-0 xl:min-h-80 2xl:min-h-0">
        <div ref={scrollRef} className="absolute inset-0 overflow-auto rounded border border-line">
          <table className="w-full border-collapse font-mono text-sm whitespace-nowrap">
            <thead className="sticky top-0 bg-raised text-xs text-muted">
              <tr>
                <th scope="col" className="w-6 p-0">
                  <span className="sr-only">ブレークポイント</span>
                </th>
                <th scope="col" className="w-5 p-0">
                  <span className="sr-only">実行位置</span>
                </th>
                <th scope="col" className="py-1 pr-3 text-left font-normal">
                  番地
                </th>
                <th scope="col" className="py-1 pr-3 text-left font-normal">
                  バイト
                </th>
                <th scope="col" className="py-1 pr-3 text-left font-normal">
                  命令
                </th>
                <th scope="col" className="py-1 pr-2 text-right font-normal">
                  行
                </th>
              </tr>
            </thead>
            {view.blocks.map((block, index) => (
              <Fragment key={block.rows[0]?.address ?? `empty-${index}`}>
                {index === 0 ? null : (
                  <tbody aria-hidden="true">
                    <tr data-gap="true">
                      <td colSpan={COLUMN_COUNT} className="py-0.5 text-center text-faint">
                        ⋮
                      </td>
                    </tr>
                  </tbody>
                )}
                <tbody>
                  {block.rows.map((row) => (
                    <DisassemblyTableRow
                      key={row.address}
                      address={row.address}
                      bytes={formatByteList(row.bytes, MAX_SHOWN_BYTES)}
                      allBytes={formatByteList(row.bytes)}
                      text={row.text}
                      kind={row.kind}
                      current={row.current}
                      breakpoint={row.breakpoint}
                      sourceLine={row.sourceLine}
                      onToggle={toggle}
                    />
                  ))}
                </tbody>
              </Fragment>
            ))}
          </table>
        </div>
      </div>
    </Panel>
  );
}
