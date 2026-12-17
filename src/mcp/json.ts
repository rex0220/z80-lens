// ボードの値を、ツールの結果に入れる JSON の値に直す（docs/architecture.md S2c2-5 (a)・(b)）。
//
// `undefined` は null、バイト列は数の並びにする。core の型（`StepResult` など）は、決めた項目だけを
// 写して返す（中の作りの項目を、そのまま外に出さない）。解説（`explainStep`）は、言語によらない
// データなので、形を保ったまま直す（`toJsonValue`）。

import { CPU_STATE_KEYS, FLAG_C, FLAG_H, FLAG_N, FLAG_PV, FLAG_S, FLAG_Z } from '../core';
import type { Board, CpuState, StepResult, WatchHit } from '../core';
import type { StepExplanation } from '../explain';

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export type JsonObject = { readonly [key: string]: JsonValue };

/**
 * 値を JSON の値に直す。`undefined` は null、配列と型付き配列は並び、ふつうのオブジェクトは
 * 同じキーのオブジェクトにする。
 *
 * @throws 直せない値（関数・`Map`・`Set`・有限でない数・`bigint`・記号・循環）がある場合。
 */
export function toJsonValue(value: unknown): JsonValue {
  return convert(value, []);
}

function convert(value: unknown, path: readonly unknown[]): JsonValue {
  if (value === undefined || value === null) {
    return null;
  }
  switch (typeof value) {
    case 'boolean':
    case 'string':
      return value;
    case 'number':
      if (!Number.isFinite(value)) {
        throw new TypeError(`Not a finite number: ${value}`);
      }
      return value;
    case 'object':
      break;
    default:
      throw new TypeError(`Cannot convert a ${typeof value} to JSON`);
  }
  if (path.includes(value)) {
    throw new TypeError('Cannot convert a circular structure to JSON');
  }
  const inner = [...path, value];
  if (Array.isArray(value)) {
    return value.map((item: unknown) => convert(item, inner));
  }
  if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
    return Array.from(value as unknown as ArrayLike<number>, (item) => convert(item, inner));
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`Cannot convert a ${(value as object).constructor.name} to JSON`);
  }
  const result: { [key: string]: JsonValue } = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = convert(item, inner);
  }
  return result;
}

// ---------------------------------------------------------------------------
// StepResult
// ---------------------------------------------------------------------------

export type StateChangeJson = {
  readonly key: string;
  readonly oldValue: number;
  readonly newValue: number;
};

export type MemoryReadJson = {
  readonly address: number;
  readonly value: number;
  readonly kind: 'fetch' | 'data';
};

export type MemoryWriteJson = {
  readonly address: number;
  readonly oldValue: number;
  readonly newValue: number;
  readonly status: string;
};

export type IOEventJson = {
  readonly direction: 'in' | 'out';
  readonly port: number;
  readonly value: number;
};

/** `StepResult` の JSON の形（項目は core と同じ名前・同じ意味。`interrupt` の無いものは null）。 */
export type StepResultJson = {
  readonly status: StepResult['status'];
  readonly interrupt: 'INT' | 'NMI' | null;
  readonly pc: number;
  readonly bytes: readonly number[];
  readonly tStates: number;
  readonly halted: boolean;
  readonly stateChanges: readonly StateChangeJson[];
  readonly changedFlags: number;
  readonly memoryReads: readonly MemoryReadJson[];
  readonly memoryWrites: readonly MemoryWriteJson[];
  readonly ioEvents: readonly IOEventJson[];
};

export function stepResultJson(result: StepResult): StepResultJson {
  return {
    status: result.status,
    interrupt: result.interrupt ?? null,
    pc: result.pc,
    bytes: [...result.bytes],
    tStates: result.tStates,
    halted: result.halted,
    stateChanges: result.stateChanges.map(({ key, oldValue, newValue }) => ({ key, oldValue, newValue })),
    changedFlags: result.changedFlags,
    memoryReads: result.memoryReads.map(({ address, value, kind }) => ({ address, value, kind })),
    memoryWrites: result.memoryWrites.map(({ address, oldValue, newValue, status }) => ({
      address,
      oldValue,
      newValue,
      status,
    })),
    ioEvents: result.ioEvents.map(({ direction, port, value }) => ({ direction, port, value })),
  };
}

/** 解説（`StepExplanation`）の JSON の形。 */
export function explanationJson(explanation: StepExplanation): JsonValue {
  return toJsonValue(explanation);
}

// ---------------------------------------------------------------------------
// CPU とボード
// ---------------------------------------------------------------------------

/** CPU の状態（`CpuState` のすべての項目。`CPU_STATE_KEYS` の順。真偽の項目は真偽値）。 */
export type CpuStateJson = { readonly [key: string]: number | boolean };

export function cpuStateJson(state: Readonly<CpuState>): CpuStateJson {
  const result: { [key: string]: number | boolean } = {};
  for (const key of CPU_STATE_KEYS) {
    result[key] = state[key];
  }
  return result;
}

export type FlagsJson = {
  readonly S: boolean;
  readonly Z: boolean;
  readonly H: boolean;
  readonly PV: boolean;
  readonly N: boolean;
  readonly C: boolean;
};

/** F レジスタのフラグ（S・Z・H・P/V・N・C）。 */
export function flagsJson(f: number): FlagsJson {
  return {
    S: (f & FLAG_S) !== 0,
    Z: (f & FLAG_Z) !== 0,
    H: (f & FLAG_H) !== 0,
    PV: (f & FLAG_PV) !== 0,
    N: (f & FLAG_N) !== 0,
    C: (f & FLAG_C) !== 0,
  };
}

export type WatchHitJson = {
  readonly index: number;
  readonly access: WatchHit['access'];
  readonly address: number | null;
  readonly value: number | null;
  readonly writeStatus: string | null;
};

export function watchHitJson(hit: WatchHit): WatchHitJson {
  return {
    index: hit.index,
    access: hit.access,
    address: hit.address ?? null,
    value: hit.value ?? null,
    writeStatus: hit.writeStatus ?? null,
  };
}

export type HistoryPositionJson = {
  readonly position: number;
  readonly length: number;
  readonly atLatest: boolean;
};

export function historyPositionJson(board: Board): HistoryPositionJson {
  const { history } = board;
  return { position: history.position, length: history.length, atLatest: history.isAtLatest };
}

/** ボードの要約（docs/architecture.md S2c2-5 (f) の `z80_reset`・`z80_step`・`z80_run`）。 */
export type BoardSummaryJson = {
  readonly pc: number;
  readonly halted: boolean;
  readonly history: HistoryPositionJson;
  readonly totalSteps: number;
  readonly totalTStates: number;
};

export function boardSummaryJson(board: Board): BoardSummaryJson {
  return {
    pc: board.cpu.pc,
    halted: board.cpu.halted,
    history: historyPositionJson(board),
    totalSteps: board.totalSteps,
    totalTStates: board.totalTStates,
  };
}

/** バイト列を、1 バイト 2 文字の 16 進（大文字）の文字列にする。 */
export function hexOf(bytes: ArrayLike<number>): string {
  let text = '';
  for (let index = 0; index < bytes.length; index++) {
    text += ((bytes[index] ?? 0) & 0xFF).toString(16).toUpperCase().padStart(2, '0');
  }
  return text;
}
