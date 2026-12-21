import { memo, useId } from 'react';
import { useMessages } from '../hooks/use-lang';
import { bitsOf, inputBlockOf } from '../model/device-view';
import { formatBinary, hex8 } from '../model/format';
import type { InputBlock, Workbench } from '../model/workbench';
import { Panel } from './Panel';

interface DipSwitchPanelProps {
  readonly workbench: Workbench;
  /** スイッチの値（bit0 がスイッチ 0）。 */
  readonly value: number;
  /** 履歴の過去の位置を表示中か（そのあいだは切り替えられない）。 */
  readonly inPast: boolean;
  /**
   * 入力を受けない理由（写しの `inputBlocked`。lrexos モード。docs/architecture.md S4b-4 (c)）。渡したときは、
   * これで止める（「Reset が要る」の間も止まる）。標準・CP/M モードでは渡さない（`inPast` で止める）。
   */
  readonly inputBlocked?: InputBlock | undefined;
}

/**
 * DIP スイッチ 8 個（ポート 0x11）。左が bit7、右が bit0。押すと切り替わる。
 * つまみが上なら ON（1）、下なら OFF（0）。つまみの中にも値を出す（色と位置だけに頼らない）。
 */
export const DipSwitchPanel = memo(function DipSwitchPanel({
  workbench,
  value,
  inPast,
  inputBlocked,
}: DipSwitchPanelProps) {
  // 押せない理由の文を、スイッチから参照する（読み上げで、スイッチと一緒に伝わる）。
  const noticeId = useId();
  const t = useMessages();
  const block = inputBlockOf(inPast, inputBlocked);
  const blocked = block !== undefined;
  return (
    <Panel
      title={t.dip.title}
      aside={
        <span className="font-mono text-xs text-muted" title={t.dip.valueTitle}>
          0x11 → {t.ports.hexWithBinary(hex8(value), formatBinary(value, 8))}
        </span>
      }
    >
      <ul className="m-0 flex list-none justify-between p-0">
        {bitsOf(value).map(({ bit, on }) => (
          <li key={bit} className="flex flex-col items-center gap-1 font-mono">
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label={t.dip.switchLabel(String(bit))}
              data-dip={bit}
              disabled={blocked}
              aria-describedby={blocked ? noticeId : undefined}
              onClick={() => workbench.toggleDipSwitch(bit)}
              className={`flex h-12 w-7 flex-col rounded border bg-raised p-0.5 disabled:cursor-not-allowed disabled:opacity-60 ${
                on ? 'justify-start border-ok' : 'justify-end border-line'
              }`}
            >
              <span
                className={`flex h-5 w-full items-center justify-center rounded-sm text-xs leading-none font-bold ${
                  on ? 'bg-ok text-canvas' : 'bg-line text-ink'
                }`}
              >
                {on ? '1' : '0'}
              </span>
            </button>
            <span aria-hidden="true" className="text-xs text-faint">
              {bit}
            </span>
          </li>
        ))}
      </ul>
      {block === 'reset-required' ? (
        <p id={noticeId} data-dip-notice="reset-required" className="m-0 mt-2 text-xs text-changed">
          {t.dip.resetRequiredNotice}
        </p>
      ) : block === 'past' ? (
        <p id={noticeId} data-dip-notice="past" className="m-0 mt-2 text-xs text-changed">
          {t.history.pastInputNotice}
        </p>
      ) : null}
    </Panel>
  );
});
