// スタックの表示内容: SP の周辺のメモリを、16bit 単位で並べる。
//
// 上の行ほど大きい番地。PUSH / CALL で SP が小さくなると、SP の印が下へ進む。
// 表示する番地の範囲は、SP が端に近づくまで動かさない（SP の印のほうが動いて見えるように）。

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

/**
 * スタックの行を、上（大きい番地）から順に組み立てる。
 *
 * @param anchor 一番上の行のアドレス（`nextStackAnchor` の戻り値）。
 */
export function buildStackRows(
  peek: (address: number) => number,
  sp: number,
  anchor: number,
  accessMap: MemoryAccessMap,
): StackRow[] {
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
