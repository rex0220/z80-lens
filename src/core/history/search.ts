// 履歴の検索の条件（docs/architecture.md S2a-4）。照合そのものは `History.find` が、記録の型付き配列を
// 直接読んで行う（オブジェクトを作らない）。ここには、条件の形と検査、レジスタの表を置く。

import { IO_PORT_COUNT, MEMORY_SIZE } from '../bus/types';
import { FLAG_C, FLAG_H, FLAG_N, FLAG_PV, FLAG_S, FLAG_Z } from '../cpu/flags';
import { CPU_STATE_KEYS } from '../cpu/state';
import type { CpuStateKey } from '../cpu/state';
import { describeValue } from '../describe-value';

/** 変化を探すレジスタとフラグ。 */
export type RegisterTarget =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'H'
  | 'L'
  | 'BC'
  | 'DE'
  | 'HL'
  | 'IX'
  | 'IY'
  | 'SP'
  | 'flag-S'
  | 'flag-Z'
  | 'flag-H'
  | 'flag-PV'
  | 'flag-N'
  | 'flag-C';

/** 探す条件（1 つだけ。組み合わせない）。 */
export type HistoryQuery =
  /** 命令を実行したステップ（停止中のサイクルと割り込みの受け付けは除く）で、実行前の `PC` が `address`。 */
  | { readonly kind: 'pc'; readonly address: number }
  /** 取り出しを除く読み出し、または書き込み（書けなかったものも含む）で、番地が `start`〜`end`。 */
  | {
      readonly kind: 'memory';
      readonly access: 'read' | 'write';
      readonly start: number;
      readonly end: number;
    }
  /** I/O の入力か出力で、ポートが `port`。 */
  | { readonly kind: 'io'; readonly direction: 'in' | 'out'; readonly port: number }
  /** 割り込みの受け付け。 */
  | { readonly kind: 'interrupt'; readonly interrupt: 'INT' | 'NMI' | 'both' }
  /** ステップの前と後で、値が変わった。 */
  | { readonly kind: 'register'; readonly target: RegisterTarget };

/** レジスタの、詰めた状態（`packState` の形）の中での位置と、比べるビット。 */
export interface RegisterField {
  readonly indexes: readonly number[];
  readonly mask: number;
}

function field(keys: readonly CpuStateKey[], mask: number): RegisterField {
  return Object.freeze({ indexes: Object.freeze(keys.map((key) => CPU_STATE_KEYS.indexOf(key))), mask });
}

/** 条件のレジスタから、比べる場所への表。16 ビットの組は、2 つのどちらかが変われば当たる。 */
const REGISTER_FIELDS: Readonly<Record<RegisterTarget, RegisterField>> = Object.freeze({
  A: field(['A'], 0xFF),
  B: field(['B'], 0xFF),
  C: field(['C'], 0xFF),
  D: field(['D'], 0xFF),
  E: field(['E'], 0xFF),
  H: field(['H'], 0xFF),
  L: field(['L'], 0xFF),
  BC: field(['B', 'C'], 0xFF),
  DE: field(['D', 'E'], 0xFF),
  HL: field(['H', 'L'], 0xFF),
  IX: field(['IX'], 0xFFFF),
  IY: field(['IY'], 0xFFFF),
  SP: field(['SP'], 0xFFFF),
  'flag-S': field(['F'], FLAG_S),
  'flag-Z': field(['F'], FLAG_Z),
  'flag-H': field(['F'], FLAG_H),
  'flag-PV': field(['F'], FLAG_PV),
  'flag-N': field(['F'], FLAG_N),
  'flag-C': field(['F'], FLAG_C),
});

/** レジスタの比べる場所。 */
export function registerFieldOf(target: RegisterTarget): RegisterField {
  return REGISTER_FIELDS[target];
}

function isAddress(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MEMORY_SIZE;
}

function isPort(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < IO_PORT_COUNT;
}

/**
 * 条件を 1 度だけ読み、検査して写す。
 *
 * @throws 番地・ポートが範囲外か整数でない、`start > end`、種類・レジスタが不正な場合（RangeError）。
 */
export function checkHistoryQuery(query: HistoryQuery): HistoryQuery {
  // 型では防げない値（JavaScript からの呼び出し・壊れた入力）も、ここで断る。
  const kind: unknown = (query as { readonly kind?: unknown } | undefined)?.kind;
  switch (kind) {
    case 'pc': {
      const { address } = query as Extract<HistoryQuery, { kind: 'pc' }>;
      if (!isAddress(address)) {
        throw new RangeError(`History query: address must be an integer in 0x0000-0xFFFF: ${describeValue(address)}`);
      }
      return { kind, address };
    }
    case 'memory': {
      const { access, start, end } = query as Extract<HistoryQuery, { kind: 'memory' }>;
      if (access !== 'read' && access !== 'write') {
        throw new RangeError(`History query: unknown memory access: ${describeValue(access)}`);
      }
      if (!isAddress(start) || !isAddress(end)) {
        throw new RangeError(
          `History query: addresses must be integers in 0x0000-0xFFFF: ${describeValue(start)}-${describeValue(end)}`,
        );
      }
      if (start > end) {
        throw new RangeError(`History query: start is after end: ${start}-${end}`);
      }
      return { kind, access, start, end };
    }
    case 'io': {
      const { direction, port } = query as Extract<HistoryQuery, { kind: 'io' }>;
      if (direction !== 'in' && direction !== 'out') {
        throw new RangeError(`History query: unknown I/O direction: ${describeValue(direction)}`);
      }
      if (!isPort(port)) {
        throw new RangeError(`History query: port must be an integer in 0x00-0xFF: ${describeValue(port)}`);
      }
      return { kind, direction, port };
    }
    case 'interrupt': {
      const { interrupt } = query as Extract<HistoryQuery, { kind: 'interrupt' }>;
      if (interrupt !== 'INT' && interrupt !== 'NMI' && interrupt !== 'both') {
        throw new RangeError(`History query: unknown interrupt: ${describeValue(interrupt)}`);
      }
      return { kind, interrupt };
    }
    case 'register': {
      const { target } = query as Extract<HistoryQuery, { kind: 'register' }>;
      if (typeof target !== 'string' || !Object.hasOwn(REGISTER_FIELDS, target)) {
        throw new RangeError(`History query: unknown register: ${describeValue(target)}`);
      }
      return { kind, target };
    }
    default:
      throw new RangeError(`History query: unknown kind: ${describeValue(kind)}`);
  }
}
