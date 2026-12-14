import { Fragment, useMemo, useState } from 'react';
import { hex16 } from '../model/format';
import { MEMORY_ACCESS_LABELS, buildAccessMap } from '../model/memory-access';
import { buildStackRows, formatStackOffset, nextStackAnchor } from '../model/stack-view';
import type { StackRowPosition } from '../model/stack-view';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';
import { Panel } from './Panel';
import { accessClass } from './access-style';

interface StackPanelProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

const POSITION_TEXT: Readonly<Record<StackRowPosition, string>> = {
  above: 'text-ink',
  sp: 'font-semibold text-current',
  below: 'text-faint',
};

/**
 * スタック: `SP` の周辺のメモリを 16bit 単位で並べ、`SP` の位置を示す。
 * 上の行ほど大きい番地で、PUSH / CALL で `SP` の印が下へ、POP / RET で上へ動く。
 */
export function StackPanel({ workbench, snapshot }: StackPanelProps) {
  const sp = snapshot.cpu.SP;
  const { lastStep } = snapshot;
  const accessMap = useMemo(() => buildAccessMap(lastStep), [lastStep]);

  // 表示する番地の範囲は、SP が端に近づくまで動かさない（SP の印のほうが動いて見えるように）。
  const [anchor, setAnchor] = useState(() => nextStackAnchor(undefined, sp));
  const nextAnchor = nextStackAnchor(anchor, sp);
  if (nextAnchor !== anchor) {
    setAnchor(nextAnchor);
  }

  const { memory } = workbench.board;
  const rows = buildStackRows((address) => memory.peek(address), sp, nextAnchor, accessMap);

  return (
    <Panel
      title="スタック"
      aside={<span className="font-mono text-xs text-muted">SP = {hex16(sp)}</span>}
    >
      <table className="w-full border-collapse font-mono text-sm whitespace-nowrap">
        <thead className="text-xs text-muted">
          <tr>
            <th scope="col" className="w-5 p-0">
              <span className="sr-only">SP の位置</span>
            </th>
            <th scope="col" className="py-1 pr-3 text-left font-normal">
              位置
            </th>
            <th scope="col" className="py-1 pr-3 text-left font-normal">
              番地
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-normal">
              値（16bit）
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Fragment key={row.address}>
              <tr
                data-stack-address={hex16(row.address)}
                data-position={row.position}
                data-access={row.access}
                aria-current={row.position === 'sp' ? 'true' : undefined}
                className={`${POSITION_TEXT[row.position]} ${
                  row.position === 'sp' ? 'bg-current/15 shadow-[inset_3px_0_0_var(--color-current)]' : ''
                }`}
              >
                <td className="w-5 p-0 pl-1" aria-hidden="true">
                  {row.position === 'sp' ? '▶' : ''}
                </td>
                <td className="py-0.5 pr-3">
                  {formatStackOffset(row.offset)}
                  {row.position === 'sp' ? <span className="sr-only">（スタックの一番上）</span> : null}
                </td>
                <th scope="row" className="py-0.5 pr-3 text-left font-normal">
                  {hex16(row.address)}
                </th>
                <td className="py-0.5 pr-2 text-right">
                  <span
                    className={`rounded px-1 ${accessClass(row.access)}`}
                    title={row.access === undefined ? undefined : MEMORY_ACCESS_LABELS[row.access]}
                  >
                    {hex16(row.value)}
                  </span>
                </td>
              </tr>
              {row.wrapsBelow ? (
                <tr data-stack-wrap="true">
                  <td
                    colSpan={4}
                    className="border-y border-dashed border-line py-0.5 text-center font-sans text-xs text-faint"
                  >
                    番地の端（上が 0000 側、下が FFFF 側）
                  </td>
                </tr>
              ) : null}
            </Fragment>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-2 text-xs text-muted">
        上ほど大きい番地。PUSH・CALL で SP は下へ、POP・RET で上へ動く。SP より下（薄い行）は、次に積む場所。
      </p>
    </Panel>
  );
}
