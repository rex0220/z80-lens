import type { FrameClock } from '../../src/ui/model/run-scheduler';

/**
 * テスト用の偽の時計。時刻は自分で進め、予約されたフレームは `frame()` で実行する。
 */
export class FakeClock implements FrameClock {
  /** 現在時刻（ミリ秒）。直接書き換えてもよい。 */
  time = 0;
  /** 取り消されたフレームの番号（取り消された順）。 */
  readonly cancelled: number[] = [];
  /** `requestFrame` が呼ばれた回数。 */
  requestCount = 0;

  private nextHandle = 1;
  private readonly pending = new Map<number, () => void>();

  now(): number {
    return this.time;
  }

  requestFrame(callback: () => void): number {
    const handle = this.nextHandle++;
    this.requestCount++;
    this.pending.set(handle, callback);
    return handle;
  }

  cancelFrame(handle: number): void {
    this.cancelled.push(handle);
    this.pending.delete(handle);
  }

  /** 予約されていて、まだ実行も取り消しもされていないフレームの数。 */
  get pendingCount(): number {
    return this.pending.size;
  }

  /**
   * 時刻を `elapsedMs` 進めて、その時点で予約されていたフレームを実行する。
   * 実行中に新しく予約されたフレームは、次の `frame()` まで実行しない。
   *
   * @returns 実行したフレームの数。
   */
  frame(elapsedMs = 16): number {
    this.time += elapsedMs;
    const callbacks = Array.from(this.pending.values());
    this.pending.clear();
    for (const callback of callbacks) {
      callback();
    }
    return callbacks.length;
  }

  /** `frame(elapsedMs)` を `count` 回くり返す。 */
  frames(count: number, elapsedMs = 16): void {
    for (let index = 0; index < count; index++) {
      this.frame(elapsedMs);
    }
  }
}
