// 8bit LED アレイ（既定のポートは 0x10、書き込み専用）。

import type { BoardGate, Gated } from '../gate';
import { DeviceCore, assertValidPort } from './device';
import type { Device, DeviceChangeListener, DeviceInternal } from './device';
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
 * 門に従う `LedArray` の、状態を変える公開の入口の中身。本物のインスタンスを閉じ込めた関数の組
 * （docs/architecture.md S4a-3 (c) の「本物のインスタンスで動かす」）。
 */
type LedArrayEntries = Pick<LedArray, 'write' | 'reset'>;

/**
 * 書き込まれた 8bit 値を保持する出力デバイス。
 *
 * `read` を持たないので、CPU がこのポートを読むと `PortIOBus` が 0xFF を返す。
 */
export class LedArray implements Device<LedArrayState> {
  /** 門と、変化の届け先。このクラスの中からしか、届かない。 */
  private readonly core = new DeviceCore<LedArrayEntries>();

  readonly ports: readonly number[];
  private latch = 0x00;

  constructor(options: LedArrayOptions = {}) {
    const port = options.port ?? PORT_LED;
    assertValidPort(port, 'LED port');
    this.ports = Object.freeze([port]);
  }

  /**
   * 門に従う LED と、その内部の道を作る（ボードの組み立て用）。`options` は、コンストラクターと同じ。
   * 状態を変える公開の入口は、`gate` が開いていなければ、何も変えずに例外を投げる。
   */
  static gated(options: LedArrayOptions, gate: BoardGate): Gated<LedArray, DeviceInternal> {
    const device = new LedArray(options);
    return {
      part: device,
      internal: device.core.link(
        gate,
        {
          write: (_port, value) => {
            device.writeNow(_port, value);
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

  write(_port: number, value: number): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.writeNow(_port, value);
    } else {
      entries.write(_port, value);
    }
  }

  /** `write` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private writeNow(_port: number, value: number): void {
    // 数への変換（呼び出し元のコードが動きうる）を先に済ませ、門は、その後で確かめる。
    const newValue = value & 0xFF;
    this.core.gate.assertOpen('LedArray.write');
    const oldValue = this.latch;
    this.latch = newValue;

    const listener = this.core.listener;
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
    this.core.gate.assertOpen('LedArray.reset');
    this.resetState();
  }

  private resetState(): void {
    this.latch = 0x00;
  }

  getState(): LedArrayState {
    return { value: this.latch };
  }
}
