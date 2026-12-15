import { memo } from 'react';
import { PORT_SEVEN_SEGMENT_BASE } from '../../core';
import { useMessages } from '../hooks/use-lang';
import { describeSegments, litSegments } from '../model/device-view';
import type { SegmentName } from '../model/device-view';
import { hex8 } from '../model/format';
import { Panel } from './Panel';

interface SevenSegmentPanelProps {
  /** 桁ごとのセグメントビット。添字 0 が左端。 */
  readonly digits: readonly number[];
}

/**
 * セグメントの形（viewBox は 0 0 64 100）。
 *
 * ```
 *   aaa
 *  f   b
 *   ggg
 *  e   c
 *   ddd  dp
 * ```
 */
const SEGMENT_SHAPES: readonly (readonly [SegmentName, string])[] = [
  ['a', 'M13 4 H43 L47 8 L43 12 H13 L9 8 Z'],
  ['b', 'M48 9 L52 13 V43 L48 47 L44 43 V13 Z'],
  ['c', 'M48 53 L52 57 V87 L48 91 L44 87 V57 Z'],
  ['d', 'M13 88 H43 L47 92 L43 96 H13 L9 92 Z'],
  ['e', 'M8 53 L12 57 V87 L8 91 L4 87 V57 Z'],
  ['f', 'M8 9 L12 13 V43 L8 47 L4 43 V13 Z'],
  ['g', 'M13 46 H43 L47 50 L43 54 H13 L9 50 Z'],
];

interface DigitProps {
  /** 左から何桁目か（0 始まり）。 */
  readonly index: number;
  readonly value: number;
}

function Digit({ index, value }: DigitProps) {
  const t = useMessages();
  const lit = new Set(litSegments(value));
  const port = hex8(PORT_SEVEN_SEGMENT_BASE + index);
  return (
    <li
      data-digit={index}
      data-value={hex8(value)}
      className="flex flex-col items-center gap-1 font-mono"
      title={t.sevenSegment.lastValue(port, hex8(value))}
    >
      <svg
        viewBox="0 0 64 100"
        role="img"
        aria-label={t.sevenSegment.digit(String(index + 1), describeSegments(value, t.devices))}
        className="h-20 w-auto rounded bg-canvas p-1"
      >
        <g transform="skewX(-4) translate(4 0)">
          {SEGMENT_SHAPES.map(([name, path]) => (
            <path
              key={name}
              d={path}
              data-segment={name}
              data-on={lit.has(name) ? 'true' : 'false'}
              className={lit.has(name) ? 'fill-segment' : 'fill-line/60'}
            />
          ))}
          <circle
            cx="58"
            cy="92"
            r="4"
            data-segment="dp"
            data-on={lit.has('dp') ? 'true' : 'false'}
            className={lit.has('dp') ? 'fill-segment' : 'fill-line/60'}
          />
        </g>
      </svg>
      <span className="text-xs text-muted">
        <span className="text-faint">{port}:</span> {hex8(value)}
      </span>
    </li>
  );
}

/**
 * 7 セグメント LED 4 桁（ポート 0x12〜0x15。0x12 が左端）。
 * 書かれた値をセグメントのビットとしてそのまま表示し、下にポートと値（16 進）を出す。
 */
export const SevenSegmentPanel = memo(function SevenSegmentPanel({ digits }: SevenSegmentPanelProps) {
  const t = useMessages();
  return (
    <Panel
      title={t.sevenSegment.title}
      aside={<span className="font-mono text-xs text-muted">{t.sevenSegment.ports}</span>}
    >
      <ul className="m-0 flex list-none justify-center gap-3 p-0">
        {digits.map((value, index) => (
          // 桁の数と並びは変わらないので、位置を鍵にする。
          // oxlint-disable-next-line react/no-array-index-key
          <Digit key={index} index={index} value={value} />
        ))}
      </ul>
    </Panel>
  );
});
