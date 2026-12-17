// Intel HEX の読み込みが返す形（docs/architecture.md S2c1-3）。
//
// 言語によらない数と名前だけを持つ。誤りの文は、画面の辞書が作る。

import type { ProgramImage } from '../core';

/** 読み込んだプログラム。`Board.loadProgram` へそのまま渡せる。 */
export interface IntelHexProgram extends ProgramImage {
  /** 番地の昇順で、重ならず、隣り合わない（続いている番地は 1 つにまとめる）。 */
  readonly segments: readonly IntelHexSegment[];
  readonly entry: number;
  /** 開始番地の決め方: 開始番地のレコード（`03`・`05`）か、いちばん小さい番地か。 */
  readonly entrySource: 'start-record' | 'lowest-address';
  /** データのバイト数の合計。 */
  readonly byteCount: number;
}

export interface IntelHexSegment {
  /** 先頭の番地（0x0000–0xFFFF）。 */
  readonly address: number;
  /** 置くバイト（読むたびに新しく作る）。 */
  readonly bytes: Uint8Array;
}

/** 種類だけで、ほかの数を持たない誤り。 */
export type IntelHexPlainErrorKind =
  /** `:` で始まらない行。 */
  | 'not-record'
  /** 16 進でない文字がある、桁の数が奇数、5 バイトに足りない。 */
  | 'syntax'
  /** 終わりのレコード（`01`）より後ろのレコード。 */
  | 'after-eof'
  /** 2 つ目の開始番地のレコード。 */
  | 'start-twice'
  /** 終わりのレコードが無い（行は、最後の空でない行。空の文字なら 1）。 */
  | 'no-eof'
  /** データのバイトが 1 つも無い（行は、終わりのレコードの行）。 */
  | 'empty';

/**
 * 読めなかった理由。`line` は 1 始まりの行番号（改行は LF・CRLF・CR）。
 * 1 行の中では、`not-record`・`syntax`・`length`・`checksum`・`after-eof`・`record-type`・`record-length`、
 * それから種類ごとの誤り、の順に調べる。
 */
export type IntelHexError =
  | { readonly kind: IntelHexPlainErrorKind; readonly line: number }
  /** 長さの欄（`declared`）と、データのバイト数（`actual`）が違う。 */
  | { readonly kind: 'length'; readonly line: number; readonly declared: number; readonly actual: number }
  /** バイトの和が合わない。`written` は書かれたチェックサム、`expected` は和を 0 にする値。 */
  | { readonly kind: 'checksum'; readonly line: number; readonly written: number; readonly expected: number }
  /** 知らない種類のレコード。 */
  | { readonly kind: 'record-type'; readonly line: number; readonly type: number }
  /** 種類に合わない長さ（`01` は 0、`02`・`04` は 2、`03`・`05` は 4）。 */
  | { readonly kind: 'record-length'; readonly line: number; readonly type: number; readonly length: number }
  /** 値が 0 でない拡張アドレスのレコード（`02`・`04`）。 */
  | { readonly kind: 'extended-address'; readonly line: number; readonly type: 0x02 | 0x04; readonly value: number }
  /**
   * `0xFFFF` を越える番地。データ（`target: 'data'`）なら、レコードの最初と最後のバイトの番地。
   * 開始番地（`'start'`）なら、`first` と `last` はどちらも開始番地。
   */
  | {
      readonly kind: 'beyond-64k';
      readonly line: number;
      readonly target: 'data' | 'start';
      readonly first: number;
      readonly last: number;
    }
  /** 前のレコード（`previousLine` 行目）が書いた番地に、また書く。`address` は最初に重なった番地。 */
  | { readonly kind: 'overlap'; readonly line: number; readonly address: number; readonly previousLine: number };

export type IntelHexErrorKind = IntelHexError['kind'];

export type IntelHexResult =
  | { readonly ok: true; readonly program: IntelHexProgram }
  | { readonly ok: false; readonly error: IntelHexError };
