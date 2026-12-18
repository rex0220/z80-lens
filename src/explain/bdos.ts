// CP/M モードの BDOS の呼び出しを見分ける（docs/architecture.md S3c-4）。
//
// CP/M モードのボードで動くのは、Z80 Lens DOS（os/cpm/）。プログラムは、機能の番号を `C` に入れて
// `0x0005` を呼ぶ。ここは、その番号と名前の一覧だけを持つ（OS のコードは import しない。一覧が
// os/cpm/src/bdos.c の振り分けと同じことは、テストが比べる）。標準モードのボードには BDOS が無いので、
// 標準モードでは見分けない。

import type { BoardMode } from '../core';
import type { BdosCall, BranchOutcome, Operation } from './types';

/** BDOS の入口の番地（ページ 0 の `JP`）。 */
export const BDOS_ENTRY = 0x0005;

/**
 * Z80 Lens DOS が持つ BDOS の機能: 番号 → 名前（`os/cpm/README.md` の表と同じ、英語の名前）。
 * ここに無い番号を呼ぶと、OS は何もせずに `A` = `0xFF` を返す。
 */
export const BDOS_FUNCTIONS: ReadonlyMap<number, string> = new Map([
  [0, 'System Reset'],
  [1, 'Console Input'],
  [2, 'Console Output'],
  [6, 'Direct Console I/O'],
  [9, 'Print String'],
  [10, 'Read Console Buffer'],
  [11, 'Console Status'],
  [12, 'Return Version'],
  [13, 'Reset Disk System'],
  [14, 'Select Disk'],
  [15, 'Open File'],
  [16, 'Close File'],
  [17, 'Search First'],
  [18, 'Search Next'],
  [19, 'Delete File'],
  [20, 'Read Sequential'],
  [21, 'Write Sequential'],
  [22, 'Make File'],
  [23, 'Rename File'],
  [25, 'Return Current Disk'],
  [26, 'Set DMA Address'],
]);

/**
 * 実行した命令が BDOS の呼び出しなら、その機能を返す。
 *
 * BDOS の呼び出しとするのは、CP/M モードで、`CALL`（条件付きも）が実際に `BDOS_ENTRY` を呼んだときだけ。
 * 標準モード、呼ばなかった条件付きの `CALL`、`JP 0x0005`、ほかの番地への `CALL` では undefined。
 *
 * @param c 実行の前の `C`（`CALL` は `C` を変えない）。
 */
export function bdosCallOf(
  mode: BoardMode,
  operation: Operation,
  branch: BranchOutcome | undefined,
  c: number,
): BdosCall | undefined {
  if (mode !== 'cpm' || operation !== 'call') {
    return undefined;
  }
  if (branch?.kind !== 'jump' || !branch.taken || branch.target !== BDOS_ENTRY) {
    return undefined;
  }
  const number = c & 0xFF;
  return { number, name: BDOS_FUNCTIONS.get(number) };
}
