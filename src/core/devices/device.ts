// 仮想デバイスに共通の形。

import type { IODevice } from '../bus/port-io-bus';
import { OPEN_GATE } from '../gate';
import type { BoardGate, Gated } from '../gate';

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
   *
   * 履歴の分岐を禁止するボード（lrexos モード）のデバイスでは、届け先は、そのボードの履歴に
   * 固定してある。代入すると例外になり、読むと undefined が返る（docs/architecture.md S4a-3 (d)）。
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
 * デバイスの内部の道（門を見ない操作）。デバイスの `gated()` で作った側だけが持つ
 * （ボードの Reset と、履歴の記録の切り替え。docs/architecture.md S4a-3 (c)）。
 */
export interface DeviceInternal {
  /** 門を見ない `reset()`。 */
  reset(): void;
  /** 変化の届け先を入れる（固定した後も使える）。 */
  setChangeListener(listener: DeviceChangeListener | undefined): void;
  /** 公開の `changeListener` を固定する（代入は例外、読むと undefined）。元には戻せない。 */
  lockChangeListener(): void;
}

/**
 * ボードに載るデバイスの土台: 門と、変化の届け先を持つ。
 *
 * 状態を変える公開の入口は、変える前に `this.gate.assertOpen(...)` を呼ぶ。状態を変えない読み出しは
 * 呼ばない。変化を届けるときは、公開の `changeListener` ではなく、`this.listener` を使う
 * （固定したデバイスの `changeListener` は、undefined を返すため）。
 */
export abstract class GatedDevice {
  /** 単体で作ったデバイスでは、いつも開いている。 */
  protected gate: BoardGate = OPEN_GATE;
  /** 変化の届け先。 */
  protected listener: DeviceChangeListener | undefined = undefined;
  private listenerLocked = false;
  private linked = false;

  get changeListener(): DeviceChangeListener | undefined {
    return this.listenerLocked ? undefined : this.listener;
  }

  /**
   * @throws 届け先を固定したデバイスの場合（何も変わらない）。
   */
  set changeListener(listener: DeviceChangeListener | undefined) {
    if (this.listenerLocked) {
      throw new Error('The change listener of this device is fixed by its board');
    }
    this.listener = listener;
  }

  /** 門を見ずに、電源投入時の状態に戻す（公開の `reset()` と、内部の道が使う）。 */
  protected abstract resetState(): void;

  /**
   * 作ったばかりのデバイスに門を付け、内部の道を返す（各デバイスの `gated()` が使う）。
   *
   * @throws すでに門を付けたデバイスの場合（ボードのデバイスの門を、付け替えさせない）。
   */
  protected static link<D extends GatedDevice>(device: D, gate: BoardGate): Gated<D, DeviceInternal> {
    if (device.linked) {
      throw new Error('Device is already linked to a gate');
    }
    device.linked = true;
    device.gate = gate;
    return {
      part: device,
      internal: {
        reset: () => {
          device.resetState();
        },
        setChangeListener: (listener) => {
          device.listener = listener;
        },
        lockChangeListener: () => {
          device.listenerLocked = true;
        },
      },
    };
  }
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
