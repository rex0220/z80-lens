import { memo } from 'react';
import { useMessages } from '../hooks/use-lang';
import { bitsOf } from '../model/device-view';
import { formatBinary, hex8 } from '../model/format';
import { Panel } from './Panel';

interface LedPanelProps {
  /** LED の点灯状態（bit0 が LED 0）。 */
  readonly value: number;
}

/**
 * LED 8 個（ポート 0x10）。左が bit7、右が bit0（2 進数の書き方と同じ並び）。
 * 点灯は塗りつぶし、消灯は枠だけで示す（色だけに頼らない）。
 */
export const LedPanel = memo(function LedPanel({ value }: LedPanelProps) {
  const t = useMessages();
  return (
    <Panel
      title="LED"
      aside={
        <span className="font-mono text-xs text-muted" title={t.led.valueTitle}>
          0x10 ← {t.ports.hexWithBinary(hex8(value), formatBinary(value, 8))}
        </span>
      }
    >
      <ul className="m-0 flex list-none justify-between p-0">
        {bitsOf(value).map(({ bit, on }) => (
          <li
            key={bit}
            data-led={bit}
            data-on={on ? 'true' : 'false'}
            className="flex flex-col items-center gap-1 font-mono"
          >
            <span
              aria-hidden="true"
              className={`block h-6 w-6 rounded-full border-2 ${
                on ? 'border-led bg-led shadow-[0_0_10px_var(--color-led)]' : 'border-line bg-raised'
              }`}
            />
            <span aria-hidden="true" className={`text-xs ${on ? 'text-ink' : 'text-faint'}`}>
              {bit}
            </span>
            <span className="sr-only">
              LED {bit}: {on ? t.led.on : t.led.off}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
});
