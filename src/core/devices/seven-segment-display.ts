// 7 セグメント LED 4 桁（既定のポートは 0x12〜0x15、書き込み専用）。

import type { BoardGate, Gated } from '../gate';
import { DeviceCore, assertValidPort } from './device';
import type { Device, DeviceChangeListener, DeviceInternal } from './device';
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
 * 門に従う `SevenSegmentDisplay` の、状態を変える公開の入口の中身。本物のインスタンスを閉じ込めた関数の組
 * （docs/architecture.md S4a-3 (c) の「本物のインスタンスで動かす」）。
 */
type SevenSegmentDisplayEntries = Pick<SevenSegmentDisplay, 'write' | 'reset'>;

/**
 * 1 ポートが 1 桁に対応する出力デバイス。書かれた値をセグメントビットとしてそのまま保持する
 * （数字への変換はしない。数字の形はプログラム側が表で持つ）。
 *
 * `read` を持たないので、CPU がこのポートを読むと `PortIOBus` が 0xFF を返す。
 */
export class SevenSegmentDisplay implements Device<SevenSegmentDisplayState> {
  /** 門と、変化の届け先。このクラスの中からしか、届かない。 */
  private readonly core = new DeviceCore<SevenSegmentDisplayEntries>();

  readonly ports: readonly number[];
  private readonly basePort: number;
  private readonly segments = new Uint8Array(SEVEN_SEGMENT_DIGIT_COUNT);

  constructor(options: SevenSegmentDisplayOptions = {}) {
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
    const device = new SevenSegmentDisplay(options);
    return {
      part: device,
      internal: device.core.link(
        gate,
        {
          write: (port, value) => {
            device.writeNow(port, value);
          },
          reset: () => {
            device.resetNow();
          },
        },
        () => {
          device.resetState();
        },
      ),
    };
  }

  get changeListener(): DeviceChangeListener | undefined {
    return this.core.publicListener;
  }

  /**
   * @throws 届け先を固定したデバイスの場合（何も変わらない）。
   */
  set changeListener(listener: DeviceChangeListener | undefined) {
    this.core.setPublicListener(listener);
  }

  write(port: number, value: number): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.writeNow(port, value);
    } else {
      entries.write(port, value);
    }
  }

  /** `write` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private writeNow(port: number, value: number): void {
    const digit = port - this.basePort;
    if (digit < 0 || digit >= SEVEN_SEGMENT_DIGIT_COUNT) {
      return;
    }
    // 数への変換（呼び出し元のコードが動きうる）を先に済ませ、門は、その後で確かめる。
    const newValue = value & 0xFF;
    this.core.gate.assertOpen('SevenSegmentDisplay.write');
    const segments = this.segments;
    const oldValue = segments[digit] ?? 0;
    segments[digit] = newValue;

    const listener = this.core.listener;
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
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.resetNow();
    } else {
      entries.reset();
    }
  }

  /** `reset` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private resetNow(): void {
    this.core.gate.assertOpen('SevenSegmentDisplay.reset');
    this.resetState();
  }

  private resetState(): void {
    this.segments.fill(0x00);
  }

  getState(): SevenSegmentDisplayState {
    return { digits: Array.from(this.segments) };
  }
}
