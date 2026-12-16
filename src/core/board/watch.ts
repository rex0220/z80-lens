// Watchpoint（データブレークポイント）の照合。
//
// 連続実行は 1 秒に数十万〜数百万命令を進めるので、1 ステップの照合は表を数回引くだけにする。
// 条件は作るときに 1 度だけ表へ広げ、作った後は変えない。

import { IO_PORT_COUNT, MEMORY_SIZE } from '../bus/types';
import type { MemoryWriteStatus } from '../bus/types';
import type { InterruptKind, StepStatus } from '../cpu/step-result';
import { describeValue } from '../describe-value';
import {
  ACCESS_IO_IN,
  ACCESS_IO_OUT,
  ACCESS_READ,
  ACCESS_WRITE,
  ACCESS_WRITE_ROM_PROTECTED,
  ACCESS_WRITE_UNMAPPED,
} from '../cpu/step-trace';

/** Watchpoint の条件 1 つ。 */
export type WatchTarget =
  | {
      readonly kind: 'memory';
      readonly access: 'read' | 'write' | 'readwrite';
      /** 範囲の始め（0x0000〜0xFFFF）。 */
      readonly start: number;
      /** 範囲の終わり（`start`〜0xFFFF。この番地も含む）。1 番地なら `start` と同じ。 */
      readonly end: number;
    }
  | {
      readonly kind: 'io';
      readonly direction: 'in' | 'out' | 'both';
      /** ポート（0x00〜0xFF）。 */
      readonly port: number;
    }
  | { readonly kind: 'interrupt'; readonly interrupt: 'INT' | 'NMI' | 'both' };

/** 当たったもの。 */
export interface WatchHit {
  /** 当たった条件の、渡した並びの中の場所（0 始まり）。 */
  readonly index: number;
  /** 当たったアクセス。割り込みの受け付けなら、その種類。 */
  readonly access: 'read' | 'write' | 'in' | 'out' | InterruptKind;
  /** メモリの番地か、I/O のポート。割り込みでは undefined。 */
  readonly address: number | undefined;
  /** 読んだ値・書こうとした値・I/O の値。割り込みでは undefined。 */
  readonly value: number | undefined;
  /** 書き込みのとき、書けたか（`'written'` / `'rom-protected'` / `'unmapped'`）。ほかでは undefined。 */
  readonly writeStatus: MemoryWriteStatus | undefined;
}

/** 照合に使う、1 ステップのアクセスの記録（`StepTrace` がこの形を持つ）。 */
export interface StepAccesses {
  readonly accessKind: ArrayLike<number>;
  readonly accessAddress: ArrayLike<number>;
  readonly accessValue: ArrayLike<number>;
  readonly accessNewValue: ArrayLike<number>;
  readonly accessCount: number;
  readonly status: StepStatus;
  /** 受け付けた割り込みの種類。`status` が `'interrupt'` のときだけ見る。 */
  readonly interrupt: InterruptKind;
}

/** 表に入れられる条件の数（表の値は「並びの場所 + 1」を 1 バイトで持つ）。 */
const MAX_TARGETS = 0xFF;

/** 書き込みのアクセスの種類から、書けたかどうかへの対応。 */
function writeStatusOf(kind: number): MemoryWriteStatus | undefined {
  switch (kind) {
    case ACCESS_WRITE:
      return 'written';
    case ACCESS_WRITE_ROM_PROTECTED:
      return 'rom-protected';
    case ACCESS_WRITE_UNMAPPED:
      return 'unmapped';
    default:
      return undefined;
  }
}

function isAddress(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MEMORY_SIZE;
}

function isPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < IO_PORT_COUNT;
}

/**
 * 条件を、1 ステップごとに素早く照合できる形にしたもの。作った後は変わらない
 * （表は作るときに埋めるので、渡した並びや条件を後で書き換えても、照合は変わらない）。
 *
 * 照合の決まり:
 * - 割り込みの受け付けなら、まず割り込みの条件を見る。次に、アクセスを起きた順に見て、最初に
 *   当たったものを返す。同じアクセスに当てはまる条件がいくつもあれば、並びの早いもの
 * - 取り出し（オペコードと即値）は、読み出しに数えない
 * - 書き込みは、書けなかったもの（ROM・割り当ての無い番地）も書き込みとして数える。割り込みの
 *   受け付けで戻り先を積む書き込みも数える
 * - I/O のポートは、記録の値（下位 8 ビット）と比べる
 */
export class WatchSet {
  /** 条件の数。 */
  readonly size: number;

  // 表の値は、当てはまる条件の「並びの場所 + 1」（0 は無し）。
  private readonly memoryRead: Uint8Array;
  private readonly memoryWrite: Uint8Array;
  private readonly ioIn: Uint8Array;
  private readonly ioOut: Uint8Array;
  private readonly int: number;
  private readonly nmi: number;

  /**
   * @throws 条件が 255 件を越える、番地・ポートが範囲外か整数でない、`start > end`、
   *         種類が不正な場合（RangeError。表は作らない）。
   */
  constructor(targets: readonly WatchTarget[]) {
    // 条件は 1 度だけ読み、検査した値で表を埋める。数の上限は写しながら見て、多すぎる並びを
    // 最後まで写さない。表は、すべての条件を検査してから作る。
    const checked = Array.from(targets, (target, index) => {
      if (index >= MAX_TARGETS) {
        throw new RangeError(`A WatchSet holds at most ${MAX_TARGETS} targets`);
      }
      return checkTarget(target, index);
    });
    this.size = checked.length;
    this.memoryRead = new Uint8Array(MEMORY_SIZE);
    this.memoryWrite = new Uint8Array(MEMORY_SIZE);
    this.ioIn = new Uint8Array(IO_PORT_COUNT);
    this.ioOut = new Uint8Array(IO_PORT_COUNT);

    // 後ろから埋め、早いものが上書きする（重なる番地には、並びの早いものが残る）。
    let int = 0;
    let nmi = 0;
    for (let index = checked.length - 1; index >= 0; index--) {
      const target = checked[index];
      if (target === undefined) {
        continue;
      }
      const slot = index + 1;
      switch (target.kind) {
        case 'memory':
          if (target.access !== 'write') {
            this.memoryRead.fill(slot, target.start, target.end + 1);
          }
          if (target.access !== 'read') {
            this.memoryWrite.fill(slot, target.start, target.end + 1);
          }
          break;
        case 'io':
          if (target.direction !== 'out') {
            this.ioIn[target.port] = slot;
          }
          if (target.direction !== 'in') {
            this.ioOut[target.port] = slot;
          }
          break;
        case 'interrupt':
          if (target.interrupt !== 'NMI') {
            int = slot;
          }
          if (target.interrupt !== 'INT') {
            nmi = slot;
          }
          break;
      }
    }
    this.int = int;
    this.nmi = nmi;
  }

  /**
   * 1 ステップの記録が当たるか。
   *
   * @returns 当たれば最初のもの（決まりはクラスの説明）。当たらなければ undefined。
   *          当たったときだけオブジェクトを作る。
   */
  match(step: StepAccesses): WatchHit | undefined {
    if (step.status === 'interrupt') {
      const interrupt = step.interrupt;
      const slot = interrupt === 'NMI' ? this.nmi : this.int;
      if (slot !== 0) {
        return {
          index: slot - 1,
          access: interrupt,
          address: undefined,
          value: undefined,
          writeStatus: undefined,
        };
      }
    }

    const count = step.accessCount;
    for (let index = 0; index < count; index++) {
      const kind = step.accessKind[index];
      const address = step.accessAddress[index] ?? 0;
      switch (kind) {
        case ACCESS_READ: {
          const slot = this.memoryRead[address & 0xFFFF] ?? 0;
          if (slot !== 0) {
            return hitOf(slot, 'read', address & 0xFFFF, step.accessValue[index], undefined);
          }
          break;
        }
        case ACCESS_WRITE:
        case ACCESS_WRITE_ROM_PROTECTED:
        case ACCESS_WRITE_UNMAPPED: {
          const slot = this.memoryWrite[address & 0xFFFF] ?? 0;
          if (slot !== 0) {
            return hitOf(
              slot,
              'write',
              address & 0xFFFF,
              step.accessNewValue[index],
              writeStatusOf(kind),
            );
          }
          break;
        }
        case ACCESS_IO_IN: {
          const slot = this.ioIn[address & 0xFF] ?? 0;
          if (slot !== 0) {
            return hitOf(slot, 'in', address & 0xFF, step.accessValue[index], undefined);
          }
          break;
        }
        case ACCESS_IO_OUT: {
          const slot = this.ioOut[address & 0xFF] ?? 0;
          if (slot !== 0) {
            return hitOf(slot, 'out', address & 0xFF, step.accessValue[index], undefined);
          }
          break;
        }
        default:
          // 取り出し（オペコードと即値）は数えない。
          break;
      }
    }
    return undefined;
  }
}

function hitOf(
  slot: number,
  access: 'read' | 'write' | 'in' | 'out',
  address: number,
  value: number | undefined,
  writeStatus: MemoryWriteStatus | undefined,
): WatchHit {
  return { index: slot - 1, access, address, value: (value ?? 0) & 0xFF, writeStatus };
}

/** 条件を 1 度だけ読み、検査して写す。 */
function checkTarget(target: WatchTarget, index: number): WatchTarget {
  const where = `Watch target ${index}`;
  // 型では防げない値（JavaScript からの呼び出し・壊れた入力）も、ここで断る。
  const kind: unknown = (target as { readonly kind?: unknown } | undefined)?.kind;
  switch (kind) {
    case 'memory': {
      const { access, start, end } = target as Extract<WatchTarget, { kind: 'memory' }>;
      if (access !== 'read' && access !== 'write' && access !== 'readwrite') {
        throw new RangeError(`${where}: unknown memory access: ${describeValue(access)}`);
      }
      if (!isAddress(start) || !isAddress(end)) {
        throw new RangeError(
          `${where}: addresses must be integers in 0x0000-0xFFFF: ${describeValue(start)}-${describeValue(end)}`,
        );
      }
      if (start > end) {
        throw new RangeError(`${where}: start is after end: ${start}-${end}`);
      }
      return { kind, access, start, end };
    }
    case 'io': {
      const { direction, port } = target as Extract<WatchTarget, { kind: 'io' }>;
      if (direction !== 'in' && direction !== 'out' && direction !== 'both') {
        throw new RangeError(`${where}: unknown I/O direction: ${describeValue(direction)}`);
      }
      if (!isPort(port)) {
        throw new RangeError(`${where}: port must be an integer in 0x00-0xFF: ${describeValue(port)}`);
      }
      return { kind, direction, port };
    }
    case 'interrupt': {
      const { interrupt } = target as Extract<WatchTarget, { kind: 'interrupt' }>;
      if (interrupt !== 'INT' && interrupt !== 'NMI' && interrupt !== 'both') {
        throw new RangeError(`${where}: unknown interrupt: ${describeValue(interrupt)}`);
      }
      return { kind, interrupt };
    }
    default:
      throw new RangeError(`${where}: unknown kind: ${describeValue(kind)}`);
  }
}
