// ツールの誤り（docs/architecture.md S2c2-5 (c)）。
//
// 誤りは種類の名前と数で返し、日英の文は返さない（UI の辞書に依らない。要件）。アセンブラの誤りの文だけは、
// ASM80 の英語の文のまま。誤りを返すときは、ボードを何も変えない（検査をすべて通ってから変える）。

import type { IntelHexError } from '../loader';

/** アセンブラの誤り 1 つ（`line` は 1 始まり。行の分からないものは null）。 */
export interface AssembleErrorJson {
  readonly line: number | null;
  readonly message: string;
}

export type ToolError =
  /** プログラムを載せる前に、載せたものが要るツールを呼んだ。 */
  | { readonly kind: 'no-program' }
  | { readonly kind: 'assemble-failed'; readonly errors: readonly AssembleErrorJson[] }
  /** Intel HEX の誤り（loader の `IntelHexError` のまま）。 */
  | { readonly kind: 'intel-hex-invalid'; readonly error: IntelHexError }
  /** ソースか HEX が上限を越えた（UTF-8 のバイト数）。 */
  | { readonly kind: 'too-large'; readonly limit: number; readonly actual: number }
  /** 履歴の過去の位置で、UART の入力・Break・DIP スイッチ・キーを求めた。 */
  | { readonly kind: 'past-position'; readonly position: number; readonly length: number }
  /** 送る文字に、0x7F を越えるものがある（`index` は最初のものの、UTF-16 の位置）。 */
  | { readonly kind: 'uart-input-not-ascii'; readonly index: number }
  /** 送るバイトが、受信の FIFO の空きより多い（Break の 0x03 も 1 バイトに数える）。 */
  | { readonly kind: 'uart-input-overflow'; readonly free: number; readonly requested: number }
  /** 読むメモリの範囲が 0xFFFF を越える。 */
  | { readonly kind: 'memory-range'; readonly start: number; readonly length: number }
  /** 動く先・読む位置が、履歴の外。 */
  | { readonly kind: 'history-range'; readonly position: number; readonly length: number }
  /** 動作に要る引数が無い。 */
  | { readonly kind: 'missing-argument'; readonly argument: string }
  /** 共有の URL を作れなかった。 */
  | { readonly kind: 'share-failed' };

export type ToolErrorKind = ToolError['kind'];

/** 誤りの種類（足りなくても多くても型の誤り）。 */
const KINDS: Readonly<Record<ToolErrorKind, true>> = {
  'no-program': true,
  'assemble-failed': true,
  'intel-hex-invalid': true,
  'too-large': true,
  'past-position': true,
  'uart-input-not-ascii': true,
  'uart-input-overflow': true,
  'memory-range': true,
  'history-range': true,
  'missing-argument': true,
  'share-failed': true,
};

/** 誤りの種類の一覧（ボードの仕様とテストが使う）。 */
export const TOOL_ERROR_KINDS: readonly ToolErrorKind[] = Object.freeze(Object.keys(KINDS) as ToolErrorKind[]);

/** ツールの関数の結果: 成功の値か、誤り。 */
export type ToolOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ToolError };

export function succeed<T>(value: T): ToolOutcome<T> {
  return { ok: true, value };
}

export function fail(error: ToolError): { readonly ok: false; readonly error: ToolError } {
  return { ok: false, error };
}
