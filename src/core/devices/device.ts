// 仮想デバイスに共通の形。

import type { IODevice } from '../bus/port-io-bus';

/**
 * ボードに載る仮想デバイス。
 *
 * CPU からは `IODevice`（`read` / `write`）として見える。それ以外はホスト側
 * （ボードの組み立て、UI、テスト）が使う。
 *
 * @typeParam State `getState()` が返す、素のデータだけの状態。
 */
export interface Device<State> extends IODevice {
  /** このデバイスを割り当てるポート番号。`PortIOBus.attach(device.ports, device)` に渡す。 */
  readonly ports: readonly number[];

  /** 電源投入時の状態に戻す。 */
  reset(): void;

  /**
   * 現在の状態のコピーを返す（UI の描画用）。
   *
   * 返したオブジェクトを書き換えても、デバイスには影響しない。
   */
  getState(): State;
}

/**
 * ポート番号を検査する（ホスト側の設定の誤りを早く見つけるため）。
 *
 * @throws 0x00–0xFF の整数でない場合。
 */
export function assertValidPort(port: number, label: string): void {
  if (!Number.isInteger(port) || port < 0x00 || port > 0xFF) {
    throw new RangeError(`${label} must be an integer in 0x00-0xFF: ${port}`);
  }
}

/**
 * 8bit の値を検査する（ホスト側から渡された値を黙ってマスクしないため）。
 *
 * @throws 0x00–0xFF の整数でない場合。
 */
export function assertValidByte(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0x00 || value > 0xFF) {
    throw new RangeError(`${label} must be an integer in 0x00-0xFF: ${value}`);
  }
}
