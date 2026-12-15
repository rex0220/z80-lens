import { Fragment, useMemo, useState } from 'react';
import { useMessages } from '../hooks/use-lang';
import { EFFECT_FLASH_CLASS, effectClass, effectKey } from '../model/effects';
import { hex16 } from '../model/format';
import { buildAccessMap } from '../model/memory-access';
import { describeLastStep } from '../model/messages';
import {
  buildStackMotion,
  buildStackRows,
  formatStackMark,
  formatStackMotion,
  formatStackOffset,
  nextStackAnchor,
} from '../model/stack-view';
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
  const { lastStep, effect } = snapshot;
  const accessMap = useMemo(() => buildAccessMap(lastStep), [lastStep]);
  const motion = useMemo(() => buildStackMotion(lastStep), [lastStep]);
  const t = useMessages();
  const motionText = formatStackMotion(motion, t.stack);

  // 表示する番地の範囲は、SP が端に近づくまで動かさない（SP の印のほうが動いて見えるように）。
  const [anchor, setAnchor] = useState(() => nextStackAnchor(undefined, sp));
  const nextAnchor = nextStackAnchor(anchor, sp);
  if (nextAnchor !== anchor) {
    setAnchor(nextAnchor);
  }

  const { memory } = workbench.board;
  const rows = buildStackRows((address) => memory.peek(address), sp, nextAnchor, accessMap, motion);

  return (
    <Panel
      title={t.stackPanel.title}
      aside={
        <span className="font-mono text-xs text-muted">
          {motionText === undefined ? null : (
            <span data-stack="motion" className="mr-3 font-semibold text-changed">
              {motionText}
            </span>
          )}
          SP = {hex16(sp)}
        </span>
      }
    >
      <table className="w-full border-collapse font-mono text-sm whitespace-nowrap">
        <thead className="text-xs text-muted">
          <tr>
            <th scope="col" className="w-5 p-0">
              <span className="sr-only">{t.stackPanel.columns.spPosition}</span>
            </th>
            <th scope="col" className="py-1 pr-3 text-left font-normal">
              {t.stackPanel.columns.position}
            </th>
            <th scope="col" className="py-1 pr-3 text-left font-normal">
              {t.stackPanel.columns.address}
            </th>
            <th scope="col" className="py-1 pr-2 text-right font-normal">
              {t.stackPanel.columns.value}
            </th>
            <th scope="col" className="w-24 py-1 pr-2 text-left font-normal">
              <span className="sr-only">{describeLastStep(lastStep, t.lastStep)}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Fragment key={effectKey(String(row.address), effect, row.mark !== undefined)}>
              <tr
                data-stack-address={hex16(row.address)}
                data-position={row.position}
                data-access={row.access}
                data-mark={row.mark}
                data-partial={row.partial ? 'true' : undefined}
                aria-current={row.position === 'sp' ? 'true' : undefined}
                className={`${POSITION_TEXT[row.position]} ${
                  row.position === 'sp' ? 'bg-current/15 shadow-[inset_3px_0_0_var(--color-current)]' : ''
                } ${effectClass(EFFECT_FLASH_CLASS, effect, row.mark !== undefined)}`}
              >
                <td className="w-5 p-0 pl-1" aria-hidden="true">
                  {row.position === 'sp' ? '▶' : ''}
                </td>
                <td className="py-0.5 pr-3">
                  {formatStackOffset(row.offset)}
                  {row.position === 'sp' ? <span className="sr-only"> {t.stackPanel.top}</span> : null}
                </td>
                <th scope="row" className="py-0.5 pr-3 text-left font-normal">
                  {hex16(row.address)}
                </th>
                <td className="py-0.5 pr-2 text-right">
                  <span
                    className={`rounded px-1 ${accessClass(row.access)}`}
                    title={row.access === undefined ? undefined : t.memoryAccess[row.access]}
                  >
                    {hex16(row.value)}
                  </span>
                </td>
                <td className="w-24 py-0.5 pr-2 text-left font-sans text-xs font-semibold text-changed">
                  {formatStackMark(row, t.stack)}
                </td>
              </tr>
              {row.wrapsBelow ? (
                <tr data-stack-wrap="true">
                  <td
                    colSpan={5}
                    className="border-y border-dashed border-line py-0.5 text-center font-sans text-xs text-faint"
                  >
                    {t.stackPanel.wrapEdge}
                  </td>
                </tr>
              ) : null}
            </Fragment>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-2 text-xs text-muted">
        {t.stackPanel.hint}
      </p>
    </Panel>
  );
}
