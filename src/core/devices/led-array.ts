// 8bit LED アレイ（既定のポートは 0x10、書き込み専用）。

import type { BoardGate, Gated } from '../gate';
import { GatedDevice, assertValidPort } from './device';
import type { Device, DeviceInternal } from './device';
import { PORT_LED } from './ports';

export interface LedArrayState {
  /** 最後に書かれた値。bit0 が LED 0、bit7 が LED 7。1 で点灯。 */
  readonly value: number;
}

export interface LedArrayOptions {
  /** 割り当てるポート。既定は 0x10。 */
  port?: number;
}

/**
 * 書き込まれた 8bit 値を保持する出力デバイス。
 *
 * `read` を持たないので、CPU がこのポートを読むと `PortIOBus` が 0xFF を返す。
 */
export class LedArray extends GatedDevice implements Device<LedArrayState> {
  readonly ports: readonly number[];
  private latch = 0x00;

  constructor(options: LedArrayOptions = {}) {
    super();
    const port = options.port ?? PORT_LED;
    assertValidPort(port, 'LED port');
    this.ports = Object.freeze([port]);
  }

  /**
   * 門に従う LED と、その内部の道を作る（ボードの組み立て用）。`options` は、コンストラクターと同じ。
   * 状態を変える公開の入口は、`gate` が開いていなければ、何も変えずに例外を投げる。
   */
  static gated(options: LedArrayOptions, gate: BoardGate): Gated<LedArray, DeviceInternal> {
    return GatedDevice.link(new LedArray(options), gate);
  }

  write(_port: number, value: number): void {
    this.gate.assertOpen('LedArray.write');
    const oldValue = this.latch;
    const newValue = value & 0xFF;
    this.latch = newValue;

    const listener = this.listener;
    if (listener !== undefined && newValue !== oldValue) {
      listener({
        undo: () => {
          this.latch = oldValue;
        },
        redo: () => {
          this.latch = newValue;
        },
      });
    }
  }

  /** 最後に書かれた値。 */
  get value(): number {
    return this.latch;
  }

  /** LED `bit`（0〜7）が点灯しているか。範囲外の番号は false。 */
  isOn(bit: number): boolean {
    return Number.isInteger(bit) && bit >= 0 && bit <= 7 && ((this.latch >> bit) & 1) === 1;
  }

  /** すべて消灯（0x00）に戻す。 */
  reset(): void {
    this.gate.assertOpen('LedArray.reset');
    this.resetState();
  }

  protected resetState(): void {
    this.latch = 0x00;
  }

  getState(): LedArrayState {
    return { value: this.latch };
  }
}
