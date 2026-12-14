import { formatBinary, formatHex, formatSigned, formatUnsigned } from '../model/format';
import { buildRegisterGroups, buildStatusItems } from '../model/register-view';
import type { RegisterGroup, RegisterRow } from '../model/register-view';
import type { WorkbenchSnapshot } from '../model/workbench';
import { Panel } from './Panel';

interface RegisterPanelProps {
  readonly snapshot: WorkbenchSnapshot;
}

function RegisterTableRow({ row }: { readonly row: RegisterRow }) {
  const { label, bits, value, changed } = row;
  const tone = changed ? 'bg-changed/15 text-changed font-semibold' : '';
  return (
    <tr data-register={label} data-changed={changed ? 'true' : undefined} className={tone}>
      <th scope="row" className="py-0.5 pr-2 pl-2 text-left font-semibold whitespace-nowrap">
        {label}
        {/* 色だけに頼らず、変化したことを文字でも示す。 */}
        <span aria-hidden="true" className="ml-1 inline-block w-2 text-changed">
          {changed ? '•' : ''}
        </span>
        {changed ? <span className="sr-only">（変化）</span> : null}
      </th>
      <td className="py-0.5 pr-2 text-right">{formatHex(value, bits / 4)}</td>
      <td className="py-0.5 pr-2 text-right" title={`符号つき: ${formatSigned(value, bits)}`}>
        {formatUnsigned(value, bits)}
      </td>
      <td className="py-0.5 pr-2 text-right whitespace-nowrap">{formatBinary(value, bits)}</td>
    </tr>
  );
}

function RegisterTable({ group }: { readonly group: RegisterGroup }) {
  return (
    <table className="w-full border-collapse font-mono text-sm">
      <caption className="pb-1 text-left font-sans text-xs text-muted">{group.title}</caption>
      <thead>
        <tr className="text-xs text-muted">
          <th scope="col" className="pr-2 pl-2 text-left font-normal">
            名前
          </th>
          <th scope="col" className="pr-2 text-right font-normal">
            16 進
          </th>
          <th scope="col" className="pr-2 text-right font-normal">
            10 進
          </th>
          <th scope="col" className="pr-2 text-right font-normal">
            2 進
          </th>
        </tr>
      </thead>
      <tbody>
        {group.rows.map((row) => (
          <RegisterTableRow key={row.label} row={row} />
        ))}
      </tbody>
    </table>
  );
}

/** レジスタ: 主・裏・16bit・特殊レジスタを 16 進・10 進・2 進で表示し、変化したものを強調する。 */
export function RegisterPanel({ snapshot }: RegisterPanelProps) {
  const groups = buildRegisterGroups(snapshot.cpu, snapshot.lastStep);
  const statusItems = buildStatusItems(snapshot.cpu, snapshot.lastStep);

  return (
    <Panel title="レジスタ">
      {/* 左の列（主レジスタ・16bit）は 2 進が 16 桁ぶん要るので、右の列より広く取る。 */}
      <div className="grid gap-x-4 gap-y-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {groups.map((group) => (
          <div key={group.id} className="min-w-0 overflow-x-auto">
            <RegisterTable group={group} />
            {group.id === 'special' ? (
              <dl className="mt-4 mb-0 flex flex-wrap gap-2 font-mono text-sm">
                {statusItems.map((item) => (
                  <div
                    key={item.label}
                    data-status={item.label}
                    data-changed={item.changed ? 'true' : undefined}
                    className={`flex items-baseline gap-2 rounded border px-2 py-1 ${
                      item.changed ? 'border-changed text-changed' : 'border-line'
                    }`}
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
    </Panel>
  );
}
