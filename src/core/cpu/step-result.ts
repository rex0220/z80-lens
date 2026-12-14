// 1 回の step() で起きたことの記録。
//
// UI のハイライト（Phase 2）と巻き戻し用の履歴（Phase 3）の両方がこの型から作れるよう、
// 変更はすべて「旧値と新値の組」で持つ。
//
// 実行中の記録は `StepTrace`（step-trace.ts）が型付き配列に取り、ここの `StepResult` は
// 求められたときにそこから組み立てる。

import type { MemoryWriteStatus } from '../bus/types';
import { CPU_STATE_KEYS } from './state';
import type { CpuStateKey } from './state';

/**
 * step() の結果の種類。
 *
 * - `'executed'`: 1 命令を実行した（`HALT` 命令そのものの実行を含む）
 * - `'halted'`: 停止中だったので命令を取り出さず、1 サイクルだけ進めた
 * - `'unimplemented'`: 未実装の命令だったので何もしていない（状態は一切変わっていない）
 * - `'interrupt'`: 割り込みを受け付けた（命令は実行していない。戻り先を積んで、割り込み処理の
 *   先頭へ `PC` を移した）
 */
export type StepStatus = 'executed' | 'halted' | 'unimplemented' | 'interrupt';

/** 割り込みの種類: マスクできる割り込み（`'INT'`）と、マスクできない割り込み（`'NMI'`）。 */
export type InterruptKind = 'INT' | 'NMI';

/** 状態フィールド 1 つの変化。真偽値のフィールドは 0 / 1 で表す。 */
export interface StateChange {
  readonly key: CpuStateKey;
  readonly oldValue: number;
  readonly newValue: number;
}

/** メモリの読み出し 1 回。 */
export interface MemoryRead {
  readonly address: number;
  readonly value: number;
  /** `'fetch'`: オペコードと即値の取り出し / `'data'`: それ以外。 */
  readonly kind: 'fetch' | 'data';
}

/** メモリへの書き込み 1 回。 */
export interface MemoryWrite {
  readonly address: number;
  /** 書き込み直前の値。 */
  readonly oldValue: number;
  /** 書き込もうとした値。`status` が `'written'` 以外なら、メモリは `oldValue` のまま。 */
  readonly newValue: number;
  readonly status: MemoryWriteStatus;
}

/** I/O ポートの読み書き 1 回。 */
export interface IOEvent {
  readonly direction: 'in' | 'out';
  readonly port: number;
  readonly value: number;
}

export interface StepResult {
  readonly status: StepStatus;
  /** 受け付けた割り込みの種類。`status` が `'interrupt'` のときだけ入る。 */
  readonly interrupt: InterruptKind | undefined;
  /**
   * この step の開始時の PC。`'executed'` なら実行した命令の先頭アドレス、
   * `'interrupt'` ならスタックへ積んだ戻り先。
   */
  readonly pc: number;
  /**
   * 命令のバイト列（プレフィックス・オペコード・即値と変位）。
   * `'halted'` と `'interrupt'` では空（命令を取り出していない）。`'unimplemented'` では、CPU が命令を決めるために見たバイト列
   * （プレフィックスなしは 1 バイト、`CB xx` / `ED xx` / `DD xx` / `FD xx` は 2 バイト、
   * `DD CB d xx` / `FD CB d xx` は 4 バイト）。
   */
  readonly bytes: readonly number[];
  /** 消費した T ステート数。`'unimplemented'` では 0。 */
  readonly tStates: number;
  /** step 後に CPU が停止状態か。連続実行ループの停止判定に使う。 */
  readonly halted: boolean;
  /** 値が変わった状態フィールド（PC・R・halted を含む）。`CPU_STATE_KEYS` の順に並ぶ。 */
  readonly stateChanges: readonly StateChange[];
  /** F レジスタのうち変化したビット（旧 F XOR 新 F）。フラグバッジの強調用。 */
  readonly changedFlags: number;
  /** 発生した順に並ぶ。 */
  readonly memoryReads: readonly MemoryRead[];
  /** 発生した順に並ぶ。ROM や未割り当て領域への書き込みも `status` つきで残る。 */
  readonly memoryWrites: readonly MemoryWrite[];
  /** 発生した順に並ぶ。 */
  readonly ioEvents: readonly IOEvent[];
}

/**
 * 詰めた状態（`packState` の形）を 2 つ比べ、値が違うフィールドを `CPU_STATE_KEYS` の順に返す。
 *
 * @param before 実行前の状態が入っている配列。`beforeOffset` から読む。
 * @param after 実行後の状態が入っている配列。`afterOffset` から読む。
 */
export function diffPackedState(
  before: Uint16Array,
  beforeOffset: number,
  after: Uint16Array,
  afterOffset: number,
): StateChange[] {
  const changes: StateChange[] = [];
  for (const [index, key] of CPU_STATE_KEYS.entries()) {
    const oldValue = before[beforeOffset + index] ?? 0;
    const newValue = after[afterOffset + index] ?? 0;
    if (oldValue !== newValue) {
      changes.push({ key, oldValue, newValue });
    }
  }
  return changes;
}
