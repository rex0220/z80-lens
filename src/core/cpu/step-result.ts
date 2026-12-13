// 1 回の step() で起きたことの記録。
//
// UI のハイライト（Phase 2）と巻き戻し用の履歴（Phase 3）の両方がこの型から作れるよう、
// 変更はすべて「旧値と新値の組」で持つ。

import type { MemoryWriteStatus } from '../bus/types';
import { CPU_STATE_KEYS } from './state';
import type { CpuState, CpuStateKey } from './state';

/**
 * step() の結果の種類。
 *
 * - `'executed'`: 1 命令を実行した（`HALT` 命令そのものの実行を含む）
 * - `'halted'`: 停止中だったので命令を取り出さず、1 サイクルだけ進めた
 * - `'unimplemented'`: 未実装のオペコードだったので何もしていない（状態は一切変わっていない）
 */
export type StepStatus = 'executed' | 'halted' | 'unimplemented';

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
  /** この step の開始時の PC。`'executed'` なら実行した命令の先頭アドレス。 */
  readonly pc: number;
  /**
   * 命令のバイト列（オペコードと即値）。
   * `'halted'` では空、`'unimplemented'` では未実装のオペコード 1 バイト。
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

/** 2 つの状態を比べ、値が違うフィールドを `CPU_STATE_KEYS` の順に返す。 */
export function diffState(before: Readonly<CpuState>, after: Readonly<CpuState>): StateChange[] {
  const changes: StateChange[] = [];
  for (const key of CPU_STATE_KEYS) {
    const oldValue = Number(before[key]);
    const newValue = Number(after[key]);
    if (oldValue !== newValue) {
      changes.push({ key, oldValue, newValue });
    }
  }
  return changes;
}

/**
 * 1 回の step の間に起きたメモリ・I/O アクセスを集める記録係。
 *
 * 記録はここ 1 か所に閉じている。命令の処理は記録を意識せず、
 * `ExecutionContext` の操作を呼ぶだけでよい。
 */
export class StepRecorder {
  private fetchedBytes: number[] = [];
  private reads: MemoryRead[] = [];
  private writes: MemoryWrite[] = [];
  private events: IOEvent[] = [];

  /**
   * 新しい step の記録を始める。
   *
   * 配列を作り直すので、前回までの step が返した `StepResult` の中身は変わらない。
   */
  begin(): void {
    this.fetchedBytes = [];
    this.reads = [];
    this.writes = [];
    this.events = [];
  }

  /** オペコードまたは即値の取り出し。 */
  recordFetch(address: number, value: number): void {
    this.fetchedBytes.push(value);
    this.reads.push({ address, value, kind: 'fetch' });
  }

  recordRead(address: number, value: number): void {
    this.reads.push({ address, value, kind: 'data' });
  }

  recordWrite(
    address: number,
    oldValue: number,
    newValue: number,
    status: MemoryWriteStatus,
  ): void {
    this.writes.push({ address, oldValue, newValue, status });
  }

  recordIO(direction: 'in' | 'out', port: number, value: number): void {
    this.events.push({ direction, port, value });
  }

  get bytes(): readonly number[] {
    return this.fetchedBytes;
  }

  get memoryReads(): readonly MemoryRead[] {
    return this.reads;
  }

  get memoryWrites(): readonly MemoryWrite[] {
    return this.writes;
  }

  get ioEvents(): readonly IOEvent[] {
    return this.events;
  }
}
