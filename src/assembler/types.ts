// アセンブラ層の公開インターフェース。
//
// UI もテストも、特定のアセンブラライブラリではなく、ここの型だけを使う。
// ライブラリを差し替えるときは、AssemblerAdapter の実装を 1 つ足せば済む。

/** アセンブラライブラリを包むアダプタ。 */
export interface AssemblerAdapter {
  /** 表示用の名前（例: 'asm80'）。 */
  readonly name: string;
  /**
   * ソースをアセンブルする。
   *
   * ソースの誤りは例外ではなく `{ ok: false }` で返す（Promise は reject しない）。
   */
  assemble(source: string): Promise<AssembleResult>;
}

export type AssembleResult =
  | { readonly ok: true; readonly program: AssembledProgram }
  | { readonly ok: false; readonly errors: readonly AssembleError[] };

/** メモリに置く、連続したバイト列 1 つ。 */
export interface AssembledSegment {
  /** 先頭アドレス（0x0000–0xFFFF）。 */
  readonly address: number;
  readonly bytes: Uint8Array;
}

/**
 * アセンブルの結果。
 *
 * `segments` と `entry` は、そのまま `Board.loadProgram` に渡せる形にしてある。
 */
export interface AssembledProgram {
  /** 連続したバイト列ごとのまとまり。アドレスの昇順で、重ならず、隣り合わない。 */
  readonly segments: readonly AssembledSegment[];
  /**
   * 実行を始めるアドレス。
   * `.ENT` の値。無ければ最初に命令を出力した行のアドレス、それも無ければ 0x0000。
   */
  readonly entry: number;
  readonly sourceMap: SourceMap;
  /**
   * ラベル・定数の名前 → 値。
   *
   * 名前は大文字にそろえてある（アセンブラが大文字・小文字を区別しないため）。
   * `EQU` の定数も入るので、値がアドレスの範囲に収まるとは限らない。
   */
  readonly symbols: ReadonlyMap<string, number>;
}

/** ソースの 1 行が出力したバイト列の位置。 */
export interface SourceMapEntry {
  /** ソースの行番号（1 始まり）。 */
  readonly line: number;
  /** 出力した先頭アドレス（0x0000–0xFFFF）。 */
  readonly address: number;
  /** 出力したバイト数（1 以上）。 */
  readonly length: number;
  /** `'code'`: Z80 の命令 / `'data'`: `DB`・`DW` などのデータ定義。 */
  readonly kind: SourceMapEntryKind;
}

export type SourceMapEntryKind = 'code' | 'data';

/** 行番号とアドレスの対応表。 */
export interface SourceMap {
  /**
   * アドレスの昇順。範囲は互いに重ならない。
   *
   * 1 つの行が複数の項目を持つことがある（マクロの本体の行は、展開のたびに 1 項目ずつ増える）。
   */
  readonly entries: readonly SourceMapEntry[];
  /**
   * その行が出力した先頭アドレス。バイトを出力しない行は undefined。
   * 行が複数の項目を持つ場合は、最も小さいアドレス。
   */
  addressOfLine(line: number): number | undefined;
  /** そのアドレスを含む項目。どの行の出力でもなければ undefined。 */
  entryAt(address: number): SourceMapEntry | undefined;
}

export interface AssembleError {
  /**
   * ソースの行番号（1 始まり）。分からなければ undefined。
   *
   * アセンブラライブラリから届いた値で、ソースの行数を越えていることもありうる。
   * 表示する側が `1〜総行数` に収めること。
   */
  readonly line: number | undefined;
  readonly message: string;
}
