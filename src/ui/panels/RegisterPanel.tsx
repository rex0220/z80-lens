import {
  EFFECT_FLASH_CLASS,
  EFFECT_SWAP_FROM_LEFT_CLASS,
  EFFECT_SWAP_FROM_RIGHT_CLASS,
  effectClass,
  effectKey,
} from '../model/effects';
import { useMessages } from '../hooks/use-lang';
import { formatBinary, formatHex, formatSigned, formatUnsigned } from '../model/format';
import { describeLastStep } from '../model/messages';
import { buildRegisterChanges, buildRegisterGroups, buildStatusItems } from '../model/register-view';
import type { RegisterGroup, RegisterRow } from '../model/register-view';
import type { WorkbenchSnapshot } from '../model/workbench';
import { Panel } from './Panel';

interface RegisterPanelProps {
  readonly snapshot: WorkbenchSnapshot;
}

interface RegisterTableRowProps {
  readonly row: RegisterRow;
  /** 表と裏が入れ替わったときの動き（表の側と裏の側で、入ってくる向きが違う）。 */
  readonly swapClass: string;
  /** 1 命令ぶんの動きの番号。番号があるときだけ、動きを出す。 */
  readonly effect: number | undefined;
}

function RegisterTableRow({ row, swapClass, effect }: RegisterTableRowProps) {
  const t = useMessages();
  const { label, bits, value, changed, previous, swapped } = row;
  const tone = changed ? 'bg-changed/15 text-changed font-semibold' : '';
  const before = previous === undefined ? undefined : formatHex(previous, bits / 4);
  const motion = effectClass(swapped ? swapClass : EFFECT_FLASH_CLASS, effect, changed || swapped);
  return (
    <tr
      data-register={label}
      data-changed={changed ? 'true' : undefined}
      data-swapped={swapped ? 'true' : undefined}
      title={before === undefined ? undefined : t.registerPanel.previous(before)}
      className={`${tone} ${motion}`}
    >
      <th scope="row" className="py-0.5 pr-2 pl-2 text-left font-semibold whitespace-nowrap">
        {label}
        {/* 色だけに頼らず、変化したこと・入れ替わったことを文字でも示す。 */}
        <span aria-hidden="true" className="ml-1 inline-block w-3 text-changed">
          {swapped ? '⇄' : changed ? '•' : ''}
        </span>
        {swapped ? <span className="sr-only"> {t.registerPanel.swapped}</span> : null}
        {before === undefined ? null : <span className="sr-only"> {t.registerPanel.changed(before)}</span>}
      </th>
      <td className="py-0.5 pr-2 text-right">{formatHex(value, bits / 4)}</td>
      <td className="py-0.5 pr-2 text-right" title={t.registerPanel.signed(formatSigned(value, bits))}>
        {formatUnsigned(value, bits)}
      </td>
      <td className="py-0.5 pr-2 text-right whitespace-nowrap">{formatBinary(value, bits)}</td>
    </tr>
  );
}

interface RegisterTableProps {
  readonly group: RegisterGroup;
  readonly effect: number | undefined;
}

function RegisterTable({ group, effect }: RegisterTableProps) {
  const t = useMessages();
  // 裏レジスタの表は右の列にあるので、裏の行は左から、表の行は右から入ってくる。
  const swapClass = group.id === 'shadow' ? EFFECT_SWAP_FROM_LEFT_CLASS : EFFECT_SWAP_FROM_RIGHT_CLASS;
  return (
    <table className="w-full border-collapse font-mono text-sm">
      <caption className="pb-1 text-left font-sans text-xs text-muted">{group.title}</caption>
      <thead>
        <tr className="text-xs text-muted">
          <th scope="col" className="pr-2 pl-2 text-left font-normal">
            {t.registerPanel.columns.name}
          </th>
          <th scope="col" className="pr-2 text-right font-normal">
            {t.registerPanel.columns.hex}
          </th>
          <th scope="col" className="pr-2 text-right font-normal">
            {t.registerPanel.columns.dec}
          </th>
          <th scope="col" className="pr-2 text-right font-normal">
            {t.registerPanel.columns.bin}
          </th>
        </tr>
      </thead>
      <tbody>
        {group.rows.map((row) => (
          <RegisterTableRow
            key={effectKey(row.label, effect, row.changed || row.swapped)}
            row={row}
            swapClass={swapClass}
            effect={effect}
          />
        ))}
      </tbody>
    </table>
  );
}

/**
 * レジスタ: 主・裏・16bit・特殊レジスタを 16 進・10 進・2 進で表示し、変化したものを強調する。
 * 変化したものは、表の下に前の値と今の値を並べる。
 */
export function RegisterPanel({ snapshot }: RegisterPanelProps) {
  const { effect } = snapshot;
  const t = useMessages();
  const groups = buildRegisterGroups(snapshot.cpu, snapshot.lastStep, t.registerGroups);
  const statusItems = buildStatusItems(
    snapshot.cpu,
    snapshot.lastStep,
    snapshot.interruptRequested,
    t.statusItems,
  );
  const changes = buildRegisterChanges(snapshot.lastStep);

  return (
    <Panel title={t.registerPanel.title}>
      {/* 左の列（主レジスタ・16bit）は 2 進が 16 桁ぶん要るので、右の列より広く取る。 */}
      <div className="grid gap-x-4 gap-y-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {groups.map((group) => (
          <div key={group.id} className="min-w-0 overflow-x-auto">
            <RegisterTable group={group} effect={effect} />
            {group.id === 'special' ? (
              <dl className="mt-4 mb-0 flex flex-wrap gap-2 font-mono text-sm">
                {statusItems.map((item) => (
                  <div
                    key={effectKey(item.label, effect, item.changed)}
                    data-status={item.label}
                    data-changed={item.changed ? 'true' : undefined}
                    title={item.description}
                    className={`flex items-baseline gap-2 rounded border px-2 py-1 ${
                      item.changed ? 'border-changed text-changed' : 'border-line'
                    } ${effectClass(EFFECT_FLASH_CLASS, effect, item.changed)}`}
                  >
                    <dt className="text-xs text-muted">{item.label}</dt>
                    <dd className="m-0 font-semibold">{item.text}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        ))}
      </div>
      {/*
        高さを 2 行ぶん取っておく（変化の数でパネルの高さが揺れないように）。2 行を越えるのは EXX くらい。
        止まっているときは全部が見えるように伸ばし、連続実行中は 2 行のままにして、枠の中で送って読む。
      */}
      <div
        data-register-changes="list"
        className={`mt-3 flex flex-wrap content-start items-baseline gap-x-3 gap-y-1 text-sm ${
          snapshot.running ? 'h-[3.25rem] overflow-y-auto' : 'min-h-[3.25rem]'
        }`}
      >
        <span className="text-muted">{describeLastStep(snapshot.lastStep, t.registerChanges)}:</span>
        {changes.length === 0 ? <span className="text-faint">{t.registerPanel.none}</span> : null}
        {changes.map((change) => (
          <span key={change.label} data-register-change={change.label} className="font-mono whitespace-nowrap">
            <span className="font-semibold text-changed">{change.label}</span>{' '}
            <span className="text-muted">{change.before}</span>
            <span aria-hidden="true"> →</span>
            <span className="sr-only"> {t.registerPanel.to}</span>{' '}
            <span className="text-ink">{change.after}</span>
          </span>
        ))}
      </div>
    </Panel>
  );
}
