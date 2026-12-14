// 仮想デバイスに共通の形。

import type { IODevice } from '../bus/port-io-bus';

/**
 * デバイスの状態の変化 1 つ。履歴（Phase 3）が、巻き戻しとやり直しに使う。
 *
 * `undo` は変化の直後の状態で、`redo` は変化の直前の状態で呼ぶこと（履歴は、変化を
 * 新しい順に戻し、古い順にやり直す）。どちらも、変化の届け先を呼ばない。
 */
export interface DeviceChange {
  /** 変化の直前の状態に戻す。 */
  undo(): void;
  /** 変化の直後の状態にする。 */
  redo(): void;
}

/** デバイスの状態の変化の届け先。 */
export type DeviceChangeListener = (change: DeviceChange) => void;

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

  /**
   * 状態の変化の届け先。CPU の読み書きやホスト側の操作で状態が変わるたびに、
   * 戻し方とやり直し方を届ける。
   *
   * undefined のあいだは、変化を作らない（履歴を記録しないときの負担を無くす）。
   * 状態が変わらない操作（同じ値の書き込みなど）と `reset()` は、変化を届けない。
   */
  changeListener: DeviceChangeListener | undefined;

  /** 電源投入時の状態に戻す。変化は届けない（呼ぶ側が、履歴ごと消すこと）。 */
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
