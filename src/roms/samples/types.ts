// プリセットのサンプルプログラムの型。
//
// src/roms/ はデータだけを置く。core・assembler・UI のどれも import しない
// （tests/roms/boundaries.test.ts が検査する）。

export interface SampleProgram {
  /** 一意な名前（英小文字・数字・ハイフン）。URL や保存データのキーに使える。 */
  readonly id: string;
  /** 一覧に表示する名前。 */
  readonly title: string;
  /** 何を見せるサンプルかの、1〜2 文の説明。 */
  readonly description: string;
  /** Z80 アセンブリのソース。Phase 2 までに実装した命令だけで書く。 */
  readonly source: string;
}
