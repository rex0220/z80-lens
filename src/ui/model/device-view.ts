// デバイス（LED・DIP スイッチ・7 セグメント LED・UART・キー入力）の表示内容。
//
// デバイスの状態はスナップショットに写しを入れる（どれも数バイト）。変わっていない部分は
// 前の写しをそのまま使い回して、変わったパネルだけを描き直せるようにする。

import {
  SEGMENT_A,
  SEGMENT_B,
  SEGMENT_C,
  SEGMENT_D,
  SEGMENT_DP,
  SEGMENT_E,
  SEGMENT_F,
  SEGMENT_G,
} from '../../core';
import type { Board, UartState } from '../../core';
import type { Messages } from '../i18n';
import { formatCount } from './format';
import type { InputBlock } from './workbench';

/** ある時点のデバイスの状態。作った後は変わらない。 */
export interface DeviceSnapshot {
  /** LED の点灯状態（bit0 が LED 0）。 */
  readonly leds: number;
  /** DIP スイッチの値（bit0 がスイッチ 0）。 */
  readonly dip: number;
  /** 7 セグメント LED の桁ごとのセグメントビット。添字 0 が左端。 */
  readonly sevenSegment: readonly number[];
  readonly uart: UartState;
  /** 押されているキー（bit0 が上 … bit7 が D。1 で押されている）。 */
  readonly keys: number;
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function sameUartState(a: UartState, b: UartState): boolean {
  return (
    a.rxCount === b.rxCount &&
    a.rxCapacity === b.rxCapacity &&
    a.rxDroppedCount === b.rxDroppedCount &&
    a.breakDetected === b.breakDetected &&
    a.rxInterruptEnabled === b.rxInterruptEnabled &&
    a.txCount === b.txCount &&
    a.txDroppedCount === b.txDroppedCount
  );
}

/**
 * ボードのデバイスの状態を写し取る。
 *
 * `previous` と同じ内容の部分は、`previous` のオブジェクトをそのまま返す
 * （全部同じなら `previous` そのもの）。
 */
export function readDevices(board: Board, previous?: DeviceSnapshot): DeviceSnapshot {
  const leds = board.leds.value;
  const dip = board.dip.value;
  // getState() は呼ぶたびに新しい配列を返すので、そのまま凍結して持つ。
  const digits = board.sevenSegment.getState().digits;
  const uart = board.uart.getState();
  const keys = board.keys.value;
  if (previous === undefined) {
    return Object.freeze({
      leds,
      dip,
      sevenSegment: Object.freeze(digits),
      uart: Object.freeze(uart),
      keys,
    });
  }
  const sameDigits = sameNumbers(digits, previous.sevenSegment);
  const sameUart = sameUartState(uart, previous.uart);
  if (leds === previous.leds && dip === previous.dip && keys === previous.keys && sameDigits && sameUart) {
    return previous;
  }
  return Object.freeze({
    leds,
    dip,
    sevenSegment: sameDigits ? previous.sevenSegment : Object.freeze(digits),
    uart: sameUart ? previous.uart : Object.freeze(uart),
    keys,
  });
}

/** 8bit の値の 1 ビット。 */
export interface BitView {
  /** ビット番号（0〜7）。 */
  readonly bit: number;
  readonly on: boolean;
}

/**
 * 8bit の値を、画面に並べる順（左が bit7、右が bit0。2 進数の書き方と同じ）のビットにする。
 */
export function bitsOf(value: number): BitView[] {
  const bits: BitView[] = [];
  for (let bit = 7; bit >= 0; bit--) {
    bits.push({ bit, on: ((value >> bit) & 1) === 1 });
  }
  return bits;
}

/** 7 セグメント LED のセグメントの名前。 */
export type SegmentName = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'dp';

/** セグメントの名前と、対応するビット（bit0 = a … bit6 = g、bit7 = dp）。 */
export const SEGMENT_BITS: readonly (readonly [SegmentName, number])[] = [
  ['a', SEGMENT_A],
  ['b', SEGMENT_B],
  ['c', SEGMENT_C],
  ['d', SEGMENT_D],
  ['e', SEGMENT_E],
  ['f', SEGMENT_F],
  ['g', SEGMENT_G],
  ['dp', SEGMENT_DP],
];

/** セグメントビットのうち、点灯しているセグメントの名前（a から順）。 */
export function litSegments(value: number): SegmentName[] {
  return SEGMENT_BITS.filter(([, mask]) => (value & mask) !== 0).map(([name]) => name);
}

/** よく使う形（小数点を除いた 7 ビット）と、それが表す文字。 */
const SEGMENT_CHARACTERS: ReadonlyMap<number, string> = new Map([
  [0x3F, '0'],
  [0x06, '1'],
  [0x5B, '2'],
  [0x4F, '3'],
  [0x66, '4'],
  [0x6D, '5'],
  [0x7D, '6'],
  [0x07, '7'],
  [0x7F, '8'],
  [0x6F, '9'],
  [0x77, 'A'],
  [0x7C, 'b'],
  [0x39, 'C'],
  [0x5E, 'd'],
  [0x79, 'E'],
  [0x71, 'F'],
  [0x40, '-'],
]);

/**
 * セグメントビットを、読み上げ用の言葉にする。
 *
 * 0〜9・A〜F・`-` の形なら、その文字（小数点が点いていれば `.` を付ける）。
 * 何も点いていなければ「消灯」。それ以外の形は、点いているセグメントの名前を並べる。
 */
export function describeSegments(value: number, t: Messages['devices']): string {
  const masked = value & 0xFF;
  if (masked === 0x00) {
    return t.segmentsOff;
  }
  const point = (masked & SEGMENT_DP) !== 0;
  const shape = masked & ~SEGMENT_DP & 0xFF;
  if (shape === 0x00) {
    return '.';
  }
  const character = SEGMENT_CHARACTERS.get(shape);
  if (character !== undefined) {
    return point ? `${character}.` : character;
  }
  return t.segments(litSegments(masked).join(' '));
}

/** UART の受信バッファにたまっている量（`12 / 4,096 バイト`）。 */
export function describeUartQueue(uart: UartState, t: Messages['devices']): string {
  return t.uartQueue(formatCount(uart.rxCount), formatCount(uart.rxCapacity));
}

/**
 * UART で捨てたデータについての警告。捨てていなければ undefined。
 *
 * 数は Reset するまでの累計。
 */
export function describeUartDrops(uart: UartState, t: Messages['devices']): string | undefined {
  const parts: string[] = [];
  if (uart.rxDroppedCount > 0) {
    parts.push(t.uartRxDropped(formatCount(uart.rxDroppedCount)));
  }
  if (uart.txDroppedCount > 0) {
    parts.push(t.uartTxDropped(formatCount(uart.txDroppedCount)));
  }
  return parts.length === 0 ? undefined : t.joinWarnings(parts);
}

/**
 * 入力（ターミナル・Break・Ctrl+D・DIP スイッチ）を受けない理由（docs/architecture.md S4b-4 (c)）。写しの
 * `inputBlocked` を渡されたら、それ（lrexos モード。「Reset が要る」も含む）。渡されなければ、過去の位置か
 * （標準・CP/M モード。今のまま）。
 */
export function inputBlockOf(inPast: boolean, inputBlocked: InputBlock | undefined): InputBlock | undefined {
  return inputBlocked ?? (inPast ? 'past' : undefined);
}
