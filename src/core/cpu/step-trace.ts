// 1 命令ぶんの記録を取る作業領域。
//
// 連続実行では 1 秒に数十万〜数千万命令を実行するので、命令ごとにオブジェクトを作らない。
// 実行前の状態と、命令が行ったメモリ・I/O アクセスを、決まった大きさの型付き配列に書く。
// UI に渡す `StepResult` は、求められたときにここから組み立てる。
//
// 記録はここ 1 か所に閉じている。命令の処理は記録を意識せず、`ExecutionContext` の操作を
// 呼ぶだけでよい。

import type { MemoryWriteStatus } from '../bus/types';
import { CPU_STATE_KEYS, PACKED_STATE_LENGTH, packState } from './state';
import type { CpuState } from './state';
import { diffPackedState } from './step-result';
import type {
  InterruptKind,
  IOEvent,
  MemoryRead,
  MemoryWrite,
  StepResult,
  StepStatus,
} from './step-result';

/**
 * 1 命令が行うメモリ・I/O アクセスの上限。
 *
 * 命令で最も多いのは 6 回（`LD (nn),IX`、`EX (SP),IX`、`RLC (IX+d)` など）。
 * 割り込みの受け付けは 4 回（戻り先を積む 2 回と、`IM 2` の表を読む 2 回）。
 */
export const MAX_STEP_ACCESSES = 8;

/** アクセスの種類: オペコードと即値の取り出し。 */
export const ACCESS_FETCH = 0;
/** アクセスの種類: 取り出し以外のメモリの読み出し。 */
export const ACCESS_READ = 1;
/** アクセスの種類: メモリへの書き込み（書けた）。 */
export const ACCESS_WRITE = 2;
/** アクセスの種類: ROM への書き込み（メモリは変わっていない）。 */
export const ACCESS_WRITE_ROM_PROTECTED = 3;
/** アクセスの種類: 未割り当て領域への書き込み（メモリは変わっていない）。 */
export const ACCESS_WRITE_UNMAPPED = 4;
/** アクセスの種類: I/O ポートからの入力。 */
export const ACCESS_IO_IN = 5;
/** アクセスの種類: I/O ポートへの出力。 */
export const ACCESS_IO_OUT = 6;

/** 書き込みの結果から、アクセスの種類への対応。 */
const WRITE_KINDS: Readonly<Record<MemoryWriteStatus, number>> = Object.freeze({
  written: ACCESS_WRITE,
  'rom-protected': ACCESS_WRITE_ROM_PROTECTED,
  unmapped: ACCESS_WRITE_UNMAPPED,
});

/** アクセスの種類から、書き込みの結果への対応（書き込みでない種類は undefined）。 */
const WRITE_STATUSES: readonly (MemoryWriteStatus | undefined)[] = Object.freeze([
  undefined,
  undefined,
  'written',
  'rom-protected',
  'unmapped',
  undefined,
  undefined,
]);

/** 詰めた状態（`packState` の形）の中での、`F`・`PC`・`halted` の位置。 */
const PACKED_F = CPU_STATE_KEYS.indexOf('F');
const PACKED_PC = CPU_STATE_KEYS.indexOf('PC');
const PACKED_HALTED = CPU_STATE_KEYS.indexOf('halted');

/**
 * 記録と、実行後の状態から、`StepResult` を組み立てる（`status` が `'unimplemented'` 以外の記録用）。
 *
 * CPU（直前の 1 命令）と履歴（過去の命令）が、同じ組み立てを使う。
 *
 * @param after 実行後の状態（`packState` の形）が入っている配列。`afterOffset` から読む。
 */
export function buildStepResult(
  trace: StepTrace,
  after: Uint16Array,
  afterOffset: number,
): StepResult {
  const before = trace.before;
  return {
    status: trace.status,
    interrupt: trace.status === 'interrupt' ? trace.interrupt : undefined,
    pc: before[PACKED_PC] ?? 0,
    bytes: trace.bytes,
    tStates: trace.tStates,
    halted: (after[afterOffset + PACKED_HALTED] ?? 0) !== 0,
    stateChanges: diffPackedState(before, 0, after, afterOffset),
    changedFlags: ((before[PACKED_F] ?? 0) ^ (after[afterOffset + PACKED_F] ?? 0)) & 0xFF,
    memoryReads: trace.memoryReads,
    memoryWrites: trace.memoryWrites,
    ioEvents: trace.ioEvents,
  };
}

export class StepTrace {
  /** 実行前の状態（`packState` の形）。 */
  readonly before = new Uint16Array(PACKED_STATE_LENGTH);

  /** アクセスの種類（`ACCESS_*`）。発生した順に、`accessCount` 個が入っている。 */
  readonly accessKind = new Uint8Array(MAX_STEP_ACCESSES);
  /** メモリのアドレス、または I/O のポート。 */
  readonly accessAddress = new Uint16Array(MAX_STEP_ACCESSES);
  /** 読んだ値、書き込み直前の値、または I/O の値。 */
  readonly accessValue = new Uint8Array(MAX_STEP_ACCESSES);
  /** 書こうとした値（書き込みのときだけ意味を持つ）。 */
  readonly accessNewValue = new Uint8Array(MAX_STEP_ACCESSES);
  /** この命令で記録したアクセスの数。 */
  accessCount = 0;

  /** 命令の結果の種類。`Z80Cpu` が実行の終わりに入れる。 */
  status: StepStatus = 'executed';
  /** 消費した T ステート数。`Z80Cpu` が実行の終わりに入れる。 */
  tStates = 0;
  /**
   * 受け付けた割り込みの種類。`status` が `'interrupt'` のときだけ意味を持つ
   * （ほかの命令では書き換えないので、前の値が残っている）。
   */
  interrupt: InterruptKind = 'INT';

  /** 新しい命令の記録を始める: 実行前の状態を控え、アクセスを空にする。 */
  begin(state: Readonly<CpuState>): void {
    packState(state, this.before, 0);
    this.accessCount = 0;
  }

  /** オペコードまたは即値の取り出し。 */
  recordFetch(address: number, value: number): void {
    this.add(ACCESS_FETCH, address, value, 0);
  }

  recordRead(address: number, value: number): void {
    this.add(ACCESS_READ, address, value, 0);
  }

  recordWrite(
    address: number,
    oldValue: number,
    newValue: number,
    status: MemoryWriteStatus,
  ): void {
    this.add(WRITE_KINDS[status], address, oldValue, newValue);
  }

  recordIO(direction: 'in' | 'out', port: number, value: number): void {
    this.add(direction === 'in' ? ACCESS_IO_IN : ACCESS_IO_OUT, port, value, 0);
  }

  /**
   * @throws アクセスが `MAX_STEP_ACCESSES` を越えた場合。黙って捨てると、巻き戻しで
   *         メモリが元に戻らなくなるので、命令の実装の誤りとして止める。
   */
  private add(kind: number, address: number, value: number, newValue: number): void {
    const index = this.accessCount;
    if (index >= this.accessKind.length) {
      throw new Error(`An instruction made more than ${MAX_STEP_ACCESSES} bus accesses`);
    }
    this.accessKind[index] = kind;
    this.accessAddress[index] = address;
    this.accessValue[index] = value;
    this.accessNewValue[index] = newValue;
    this.accessCount = index + 1;
  }

  // -------------------------------------------------------------------------
  // StepResult の部品の組み立て。呼ぶたびに新しい配列を作る。
  // -------------------------------------------------------------------------

  /** 命令のバイト列（取り出したオペコードと即値）。 */
  get bytes(): number[] {
    const bytes: number[] = [];
    for (let index = 0; index < this.accessCount; index++) {
      if (this.accessKind[index] === ACCESS_FETCH) {
        bytes.push(this.accessValue[index] ?? 0);
      }
    }
    return bytes;
  }

  /** メモリの読み出し（取り出しを含む）。発生した順に並ぶ。 */
  get memoryReads(): MemoryRead[] {
    const reads: MemoryRead[] = [];
    for (let index = 0; index < this.accessCount; index++) {
      const kind = this.accessKind[index];
      if (kind === ACCESS_FETCH || kind === ACCESS_READ) {
        reads.push({
          address: this.accessAddress[index] ?? 0,
          value: this.accessValue[index] ?? 0,
          kind: kind === ACCESS_FETCH ? 'fetch' : 'data',
        });
      }
    }
    return reads;
  }

  /** メモリへの書き込み。発生した順に並ぶ。 */
  get memoryWrites(): MemoryWrite[] {
    const writes: MemoryWrite[] = [];
    for (let index = 0; index < this.accessCount; index++) {
      const status = WRITE_STATUSES[this.accessKind[index] ?? ACCESS_FETCH];
      if (status !== undefined) {
        writes.push({
          address: this.accessAddress[index] ?? 0,
          oldValue: this.accessValue[index] ?? 0,
          newValue: this.accessNewValue[index] ?? 0,
          status,
        });
      }
    }
    return writes;
  }

  /** I/O ポートの読み書き。発生した順に並ぶ。 */
  get ioEvents(): IOEvent[] {
    const events: IOEvent[] = [];
    for (let index = 0; index < this.accessCount; index++) {
      const kind = this.accessKind[index];
      if (kind === ACCESS_IO_IN || kind === ACCESS_IO_OUT) {
        events.push({
          direction: kind === ACCESS_IO_IN ? 'in' : 'out',
          port: this.accessAddress[index] ?? 0,
          value: this.accessValue[index] ?? 0,
        });
      }
    }
    return events;
  }
}
