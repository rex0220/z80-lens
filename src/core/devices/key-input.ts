// 8bit のキー入力（既定のポートは 0x20、読み出し専用。Stage 3a）。

import type { BoardGate, Gated } from '../gate';
import { GatedDevice, assertValidByte, assertValidPort } from './device';
import type { Device, DeviceInternal } from './device';
import { PORT_KEY_INPUT } from './ports';

/** キーのビット。押されている間、そのビットが 1 になる。 */
export const KEY_UP = 0x01;
export const KEY_DOWN = 0x02;
export const KEY_LEFT = 0x04;
export const KEY_RIGHT = 0x08;
export const KEY_A = 0x10;
export const KEY_B = 0x20;
export const KEY_C = 0x40;
export const KEY_D = 0x80;

/** キーの数（ビット 0〜7）。 */
export const KEY_COUNT = 8;

export interface KeyInputState {
  /** 押されているキー。bit0 が上、bit1 が下、bit2 が左、bit3 が右、bit4〜bit7 が A〜D。1 で押されている。 */
  readonly value: number;
}

export interface KeyInputOptions {
  /** 割り当てるポート。既定は 0x20。 */
  port?: number;
}

/**
 * ホスト側（UI）が押したキーの状態を、CPU が読み出す入力デバイス。
 *
 * 押している間だけビットが 1 になる（押した出来事を溜めない。読むのは、その時の状態）。割り込みは出さない。
 * `write` を持たないので、CPU がこのポートへ書いても何も起きない。
 */
export class KeyInput extends GatedDevice implements Device<KeyInputState> {
  readonly ports: readonly number[];
  private current = 0x00;

  constructor(options: KeyInputOptions = {}) {
    super();
    const port = options.port ?? PORT_KEY_INPUT;
    assertValidPort(port, 'Key input port');
    this.ports = Object.freeze([port]);
  }

  /**
   * 門に従うキー入力と、その内部の道を作る（ボードの組み立て用）。`options` は、コンストラクターと同じ。
   * 状態を変える公開の入口は、`gate` が開いていなければ、何も変えずに例外を投げる。
   */
  static gated(options: KeyInputOptions, gate: BoardGate): Gated<KeyInput, DeviceInternal> {
    return GatedDevice.link(new KeyInput(options), gate);
  }

  read(): number {
    return this.current;
  }

  /** 現在の値。 */
  get value(): number {
    return this.current;
  }

  /**
   * 8 個のキーをまとめて設定する（1 のビットが、押されているキー）。
   *
   * @throws `value` が 0x00–0xFF の整数でない場合（値は変わらない）。
   */
  setValue(value: number): void {
    assertValidByte(value, 'Key input value');
    this.gate.assertOpen('KeyInput.setValue');
    this.change(value);
  }

  /**
   * キー `bit`（0〜7）を押す・離す。
   *
   * @throws `bit` が 0〜7 の整数でない場合（値は変わらない）。
   */
  setKey(bit: number, pressed: boolean): void {
    assertValidKey(bit);
    this.gate.assertOpen('KeyInput.setKey');
    const mask = 1 << bit;
    this.change(pressed ? this.current | mask : this.current & ~mask & 0xFF);
  }

  /**
   * キー `bit`（0〜7）が押されているか。
   *
   * @throws `bit` が 0〜7 の整数でない場合。
   */
  isPressed(bit: number): boolean {
    assertValidKey(bit);
    return ((this.current >> bit) & 1) === 1;
  }

  /** 値を変え、変わったなら変化を届ける。 */
  private change(newValue: number): void {
    const oldValue = this.current;
    this.current = newValue;

    const listener = this.listener;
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
   * すべてのキーを離した状態に戻す。
   *
   * キーは人が押しているものなので、ボードの Reset はこれを呼ばない（DIP スイッチと同じ）。
   */
  reset(): void {
    this.gate.assertOpen('KeyInput.reset');
    this.resetState();
  }

  protected resetState(): void {
    this.current = 0x00;
  }

  getState(): KeyInputState {
    return { value: this.current };
  }
}

function assertValidKey(bit: number): void {
  if (!Number.isInteger(bit) || bit < 0 || bit >= KEY_COUNT) {
    throw new RangeError(`Key number must be an integer in 0-7: ${bit}`);
  }
}
