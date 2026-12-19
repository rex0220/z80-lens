// 7 セグメント LED 4 桁（既定のポートは 0x12〜0x15、書き込み専用）。

import type { BoardGate, Gated } from '../gate';
import { GatedDevice, assertValidPort } from './device';
import type { Device, DeviceInternal } from './device';
import { PORT_SEVEN_SEGMENT_BASE, SEVEN_SEGMENT_DIGIT_COUNT } from './ports';

/** セグメントのビット割り当て（1 で点灯）。 */
export const SEGMENT_A = 0x01;
export const SEGMENT_B = 0x02;
export const SEGMENT_C = 0x04;
export const SEGMENT_D = 0x08;
export const SEGMENT_E = 0x10;
export const SEGMENT_F = 0x20;
export const SEGMENT_G = 0x40;
/** 小数点。 */
export const SEGMENT_DP = 0x80;

export interface SevenSegmentDisplayState {
  /**
   * 桁ごとのセグメントビット。添字 0 が左端の桁（ポート 0x12）、3 が右端（ポート 0x15）。
   *
   * ```
   *   aaa
   *  f   b      bit0 = a   bit4 = e
   *   ggg       bit1 = b   bit5 = f
   *  e   c      bit2 = c   bit6 = g
   *   ddd  dp   bit3 = d   bit7 = dp
   * ```
   */
  readonly digits: readonly number[];
}

export interface SevenSegmentDisplayOptions {
  /** 左端の桁のポート。既定は 0x12。ここから 4 ポートを使う。 */
  basePort?: number;
}

/**
 * 1 ポートが 1 桁に対応する出力デバイス。書かれた値をセグメントビットとしてそのまま保持する
 * （数字への変換はしない。数字の形はプログラム側が表で持つ）。
 *
 * `read` を持たないので、CPU がこのポートを読むと `PortIOBus` が 0xFF を返す。
 */
export class SevenSegmentDisplay extends GatedDevice implements Device<SevenSegmentDisplayState> {
  readonly ports: readonly number[];
  private readonly basePort: number;
  private readonly segments = new Uint8Array(SEVEN_SEGMENT_DIGIT_COUNT);

  constructor(options: SevenSegmentDisplayOptions = {}) {
    super();
    const basePort = options.basePort ?? PORT_SEVEN_SEGMENT_BASE;
    assertValidPort(basePort, '7-segment base port');
    assertValidPort(basePort + SEVEN_SEGMENT_DIGIT_COUNT - 1, '7-segment last port');

    this.basePort = basePort;
    this.ports = Object.freeze(
      Array.from({ length: SEVEN_SEGMENT_DIGIT_COUNT }, (_, digit) => basePort + digit),
    );
  }

  /**
   * 門に従う 7 セグメントと、その内部の道を作る（ボードの組み立て用）。`options` は、コンストラクターと同じ。
   * 状態を変える公開の入口は、`gate` が開いていなければ、何も変えずに例外を投げる。
   */
  static gated(options: SevenSegmentDisplayOptions, gate: BoardGate): Gated<SevenSegmentDisplay, DeviceInternal> {
    return GatedDevice.link(new SevenSegmentDisplay(options), gate);
  }

  write(port: number, value: number): void {
    const digit = port - this.basePort;
    if (digit < 0 || digit >= SEVEN_SEGMENT_DIGIT_COUNT) {
      return;
    }
    this.gate.assertOpen('SevenSegmentDisplay.write');
    const segments = this.segments;
    const oldValue = segments[digit] ?? 0;
    const newValue = value & 0xFF;
    segments[digit] = newValue;

    const listener = this.listener;
    if (listener !== undefined && newValue !== oldValue) {
      listener({
        undo: () => {
          segments[digit] = oldValue;
        },
        redo: () => {
          segments[digit] = newValue;
        },
      });
    }
  }

  /**
   * 桁 `digit`（0 = 左端 〜 3 = 右端）のセグメントビット。
   *
   * @throws `digit` が 0〜3 の整数でない場合。
   */
  digitAt(digit: number): number {
    if (!Number.isInteger(digit) || digit < 0 || digit >= SEVEN_SEGMENT_DIGIT_COUNT) {
      throw new RangeError(`7-segment digit must be an integer in 0-3: ${digit}`);
    }
    return this.segments[digit] ?? 0;
  }

  /** すべての桁を消灯（0x00）に戻す。 */
  reset(): void {
    this.gate.assertOpen('SevenSegmentDisplay.reset');
    this.resetState();
  }

  protected resetState(): void {
    this.segments.fill(0x00);
  }

  getState(): SevenSegmentDisplayState {
    return { digits: Array.from(this.segments) };
  }
}
