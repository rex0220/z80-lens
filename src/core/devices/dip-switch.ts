// 8bit DIP スイッチ（既定のポートは 0x11、読み出し専用）。

import type { BoardGate, Gated } from '../gate';
import { DeviceCore, assertValidByte, assertValidPort } from './device';
import type { Device, DeviceChangeListener, DeviceInternal } from './device';
import { PORT_DIP_SWITCH } from './ports';

export interface DipSwitchState {
  /** スイッチの値。bit0 がスイッチ 0、bit7 がスイッチ 7。1 で ON。 */
  readonly value: number;
}

export interface DipSwitchOptions {
  /** 割り当てるポート。既定は 0x11。 */
  port?: number;
  /** 最初の値。既定は 0x00（すべて OFF）。`reset()` でもこの値に戻る。 */
  initialValue?: number;
}

/**
 * 門に従う `DipSwitch` の、状態を変える公開の入口の中身。本物のインスタンスを閉じ込めた関数の組
 * （docs/architecture.md S4a-3 (c) の「本物のインスタンスで動かす」）。
 */
type DipSwitchEntries = Pick<DipSwitch, 'setValue' | 'toggle' | 'reset'>;

/**
 * ホスト側（UI）が切り替えた値を、CPU が読み出す入力デバイス。
 *
 * `write` を持たないので、CPU がこのポートへ書いても何も起きない。
 */
export class DipSwitch implements Device<DipSwitchState> {
  /** 門と、変化の届け先。このクラスの中からしか、届かない。 */
  private readonly core = new DeviceCore<DipSwitchEntries>();

  readonly ports: readonly number[];
  private readonly initialValue: number;
  private current: number;

  constructor(options: DipSwitchOptions = {}) {
    const port = options.port ?? PORT_DIP_SWITCH;
    assertValidPort(port, 'DIP switch port');
    const initialValue = options.initialValue ?? 0x00;
    assertValidByte(initialValue, 'DIP switch initial value');

    this.ports = Object.freeze([port]);
    this.initialValue = initialValue;
    this.current = initialValue;
  }

  /**
   * 門に従う DIP スイッチと、その内部の道を作る（ボードの組み立て用）。`options` は、コンストラクターと同じ。
   * 状態を変える公開の入口は、`gate` が開いていなければ、何も変えずに例外を投げる。
   */
  static gated(options: DipSwitchOptions, gate: BoardGate): Gated<DipSwitch, DeviceInternal> {
    const device = new DipSwitch(options);
    return {
      part: device,
      internal: device.core.link(
        gate,
        {
          setValue: (value) => {
            device.setValueNow(value);
          },
          toggle: (bit) => {
            device.toggleNow(bit);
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

  read(): number {
    return this.current;
  }

  /** 現在の値。 */
  get value(): number {
    return this.current;
  }

  /**
   * 8 個のスイッチをまとめて設定する。
   *
   * @throws `value` が 0x00–0xFF の整数でない場合（値は変わらない）。
   */
  setValue(value: number): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.setValueNow(value);
    } else {
      entries.setValue(value);
    }
  }

  /** `setValue` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private setValueNow(value: number): void {
    assertValidByte(value, 'DIP switch value');
    // 今と同じ値を置く（状態が変わらない）ときも、同じ種類の操作として門を確かめる。
    this.core.gate.assertOpen('DipSwitch.setValue');
    this.change(value);
  }

  /**
   * スイッチ `bit`（0〜7）を切り替える。
   *
   * @throws `bit` が 0〜7 の整数でない場合（値は変わらない）。
   */
  toggle(bit: number): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.toggleNow(bit);
    } else {
      entries.toggle(bit);
    }
  }

  /** `toggle` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private toggleNow(bit: number): void {
    assertValidSwitch(bit);
    this.core.gate.assertOpen('DipSwitch.toggle');
    this.change(this.current ^ (1 << bit));
  }

  /** 値を変え、変わったなら変化を届ける。 */
  private change(newValue: number): void {
    const oldValue = this.current;
    this.current = newValue;

    const listener = this.core.listener;
    if (listener !== undefined && newValue !== oldValue) {
      listener({
        undo: () => {
          this.current = oldValue;
        },
        redo: () => {
          this.current = newValue;
        },
      });
    }
  }

  /**
   * スイッチ `bit`（0〜7）が ON か。
   *
   * @throws `bit` が 0〜7 の整数でない場合。
   */
  isOn(bit: number): boolean {
    assertValidSwitch(bit);
    return ((this.current >> bit) & 1) === 1;
  }

  /**
   * 構築時の値に戻す。
   *
   * 物理スイッチは人が動かすまで変わらないので、ボードの Reset はこれを呼ばない。
   */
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
    this.core.gate.assertOpen('DipSwitch.reset');
    this.resetState();
  }

  private resetState(): void {
    this.current = this.initialValue;
  }

  getState(): DipSwitchState {
    return { value: this.current };
  }
}

function assertValidSwitch(bit: number): void {
  if (!Number.isInteger(bit) || bit < 0 || bit > 7) {
    throw new RangeError(`DIP switch number must be an integer in 0-7: ${bit}`);
  }
}
