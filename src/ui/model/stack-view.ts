// スタックの表示内容: SP の周辺のメモリを、16bit 単位で並べる。
//
// 上の行ほど大きい番地。PUSH / CALL で SP が小さくなると、SP の印が下へ進む。
// 表示する番地の範囲は、SP が端に近づくまで動かさない（SP の印のほうが動いて見えるように）。

import type { StepResult } from '../../core';
import { hex16 } from './format';
import type { MemoryAccessKind, MemoryAccessMap } from './memory-access';
import { strongerAccess } from './memory-access';

/** 表示する行数（1 行が 16bit）。 */
export const STACK_ROW_COUNT = 12;

/** 表示する範囲を決め直すときに、SP を置く行（0 始まり。上から 4 行目）。 */
export const STACK_DEFAULT_SP_ROW = 3;

/** SP の行から見た位置。 */
export type StackRowPosition = 'above' | 'sp' | 'below';

export interface StackRow {
  /** 下位バイトのアドレス。 */
  readonly address: number;
  /** リトルエンディアンで読んだ 16bit の値（`address` が下位、`address + 1` が上位）。 */
  readonly value: number;
  /** SP からのずれ（バイト数）。SP の行は 0、上の行は正、下の行は負。 */
  readonly offset: number;
  /**
   * - `'sp'`: SP が指している行（スタックの一番上の値）
   * - `'above'`: SP より大きい番地（積まれている値、またはスタックの外）
   * - `'below'`: SP より小さい番地（次に PUSH すると使われる場所）
   */
  readonly position: StackRowPosition;
  /** 直前の命令がこの 2 バイトに対して行ったこと。 */
  readonly access: MemoryAccessKind | undefined;
  /**
   * 直前の命令が、この行（のどちらかのバイト）をスタックに積んだ（`'pushed'`）か、
   * スタックから取り出した（`'popped'`）か。どちらでもなければ undefined。
   */
  readonly mark: StackMark | undefined;
  /**
   * この行と次の行（すぐ下の行）のあいだで、番地が 0x0000 から 0xFFFF 側へ回り込む。
   * Z80 の番地は 16bit で一周するので、`SP = 0x0000` から PUSH すると 0xFFFE に積まれる。
   * 画面では、ここに区切りを入れて、番地がつながっていないことを示す。
   */
  readonly wrapsBelow: boolean;
}

/**
 * `anchor` をいちばん上の行としたとき、SP の行が何行目か（0 始まり）。
 * 範囲より上や下にあれば `STACK_ROW_COUNT` 以上の数になる。
 * SP の偶奇が行とずれていて、どの行にも当たらなければ undefined。
 */
function spRowOf(anchor: number, sp: number): number | undefined {
  const distance = (anchor - sp) & 0xFFFF;
  return distance % 2 === 0 ? distance / 2 : undefined;
}

/**
 * 表示する範囲の、一番上の行のアドレスを決める。
 *
 * 前の範囲（`previous`）の中に SP があり、上下に 1 行ずつ余裕があれば、範囲を動かさない。
 * そうでなければ、SP が上から 4 行目に来るように決め直す。
 */
export function nextStackAnchor(previous: number | undefined, sp: number): number {
  if (previous !== undefined) {
    const row = spRowOf(previous, sp);
    if (row !== undefined && row >= 1 && row <= STACK_ROW_COUNT - 2) {
      return previous & 0xFFFF;
    }
  }
  return (sp + STACK_DEFAULT_SP_ROW * 2) & 0xFFFF;
}

/** スタックの行に付ける印。 */
export type StackMark = 'pushed' | 'popped';

/** 画面に出す名前。 */
export const STACK_MARK_LABELS: Readonly<Record<StackMark, string>> = {
  pushed: '積んだ',
  popped: '取り出した',
};

/**
 * 直前の命令での、スタックの動き。
 *
 * - `'push'`: `SP` が減り、新しい `SP` から古い `SP` の手前までのすべてのバイトに書こうとして、
 *   1 バイト以上が書けた（`PUSH`、`CALL` など）
 * - `'pop'`: `SP` が増え、古い `SP` から新しい `SP` の手前までのすべてのバイトを読んだ
 *   （`POP`、`RET` など）
 * - `'move'`: `SP` が変わったが、積んでも取り出してもいない（`LD SP,nn`、`INC SP` など）。
 *   積もうとしたバイトがどれも書けなかった場合（スタックが ROM にある）も、こちら
 */
export interface StackMotion {
  readonly kind: 'push' | 'pop' | 'move';
  /** 命令を実行する前の `SP`。 */
  readonly from: number;
  /** 命令を実行した後の `SP`。 */
  readonly to: number;
  /** 積んだ、または取り出したバイト数。`'move'` では 0。 */
  readonly bytes: number;
  /**
   * 積んだ、または取り出したバイトのアドレス。`'move'` では空。
   * 積もうとして書けなかったバイト（ROM など）は含めない（メモリの表とスタックの表では
   * 「書けなかった書き込み」として見える）。
   */
  readonly addresses: ReadonlySet<number>;
}

const NO_ADDRESSES: ReadonlySet<number> = new Set();

/** `addresses` のうち、`base` から `size` バイトの範囲（0xFFFF をまたいでもよい）に入っているもの。 */
function addressesWithin(addresses: readonly number[], base: number, size: number): Set<number> {
  return new Set(
    addresses.map((address) => address & 0xFFFF).filter((address) => ((address - base) & 0xFFFF) < size),
  );
}

/**
 * 直前の命令での、スタックの動き。`SP` が変わっていなければ（直前の命令が無い場合も）undefined。
 */
export function buildStackMotion(lastStep: StepResult | undefined): StackMotion | undefined {
  if (lastStep === undefined) {
    return undefined;
  }
  const change = lastStep.stateChanges.find(({ key }) => key === 'SP');
  if (change === undefined) {
    return undefined;
  }
  const from = change.oldValue & 0xFFFF;
  const to = change.newValue & 0xFFFF;
  // 0x0000 から PUSH して 0xFFFE になった場合も、2 バイト下がったと数える。
  const down = (from - to) & 0xFFFF;
  const up = (to - from) & 0xFFFF;

  const writes = lastStep.memoryWrites;
  const attempted = addressesWithin(writes.map(({ address }) => address), to, down);
  if (attempted.size === down) {
    const written = addressesWithin(
      writes.filter(({ status }) => status === 'written').map(({ address }) => address),
      to,
      down,
    );
    if (written.size > 0) {
      return { kind: 'push', from, to, bytes: down, addresses: written };
    }
  }

  const read = addressesWithin(
    lastStep.memoryReads.filter(({ kind }) => kind === 'data').map(({ address }) => address),
    from,
    up,
  );
  if (read.size === up) {
    return { kind: 'pop', from, to, bytes: up, addresses: read };
  }
  return { kind: 'move', from, to, bytes: 0, addresses: NO_ADDRESSES };
}

/**
 * スタックの動きを 1 文で表す。動いていなければ undefined。
 *
 * - 積んだ: `SP −2（積んだ）` / 取り出した: `SP +2（取り出した）`
 * - それ以外: `SP FFFF → 8000`（値を入れ直す命令では、動いた量に意味が無いので、前後の値を出す）
 */
export function formatStackMotion(motion: StackMotion | undefined): string | undefined {
  if (motion === undefined) {
    return undefined;
  }
  switch (motion.kind) {
    case 'push':
      return `SP −${motion.bytes}（${STACK_MARK_LABELS.pushed}）`;
    case 'pop':
      return `SP +${motion.bytes}（${STACK_MARK_LABELS.popped}）`;
    case 'move':
      return `SP ${hex16(motion.from)} → ${hex16(motion.to)}`;
  }
}

/**
 * スタックの行を、上（大きい番地）から順に組み立てる。
 *
 * @param anchor 一番上の行のアドレス（`nextStackAnchor` の戻り値）。
 * @param motion 直前の命令でのスタックの動き（`buildStackMotion` の戻り値）。行の印に使う。
 */
export function buildStackRows(
  peek: (address: number) => number,
  sp: number,
  anchor: number,
  accessMap: MemoryAccessMap,
  motion?: StackMotion,
): StackRow[] {
  const mark: StackMark | undefined =
    motion?.kind === 'push' ? 'pushed' : motion?.kind === 'pop' ? 'popped' : undefined;
  const marked = motion?.addresses ?? NO_ADDRESSES;
  const rows: StackRow[] = [];
  for (let index = 0; index < STACK_ROW_COUNT; index++) {
    const address = (anchor - index * 2) & 0xFFFF;
    const high = (address + 1) & 0xFFFF;
    // 16bit の符号つきの差にして、0xFFFF をまたいでも「上 / 下」が崩れないようにする。
    const offset = (((address - sp) & 0xFFFF) ^ 0x8000) - 0x8000;
    rows.push({
      address,
      value: ((peek(high) & 0xFF) << 8) | (peek(address) & 0xFF),
      offset,
      position: offset === 0 ? 'sp' : offset > 0 ? 'above' : 'below',
      access: strongerAccess(accessMap.get(address), accessMap.get(high)),
      mark: marked.has(address) || marked.has(high) ? mark : undefined,
      wrapsBelow: address < 2 && index < STACK_ROW_COUNT - 1,
    });
  }
  return rows;
}

/** SP からのずれを `SP`、`SP+2`、`SP-4` の形で表す。 */
export function formatStackOffset(offset: number): string {
  if (offset === 0) {
    return 'SP';
  }
  return offset > 0 ? `SP+${offset}` : `SP-${-offset}`;
}
