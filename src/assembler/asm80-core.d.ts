// @asm80/core（型定義を持たない JavaScript のライブラリ）のうち、使う部分だけの型宣言。
//
// 戻り値と例外の中身は unknown にしてある。文書に無いフィールドを含むので、
// asm80-adapter.ts が実行時に形を確かめてから使う。

declare module '@asm80/core' {
  export interface Asm80FileSystem {
    /** `.INCLUDE` / `.INCBIN` のたびに呼ばれる。 */
    readFile(name: string): Promise<string>;
  }

  export interface Asm80Options {
    /** CPU の名前（Z80 は `'z80'`）か、CPU そのもの（`asm.cpus` の 1 つ。それを包んだものでもよい）。 */
    assembler: string | object;
    /**
     * 真なら、最初の誤りで止まらずに集め、`{ errors: [...] }` を投げる。
     * ライブラリの文書には無いオプション。
     */
    relaxed?: boolean;
  }

  /**
   * ソースをアセンブルする。
   *
   * 成功すると `{ dump, vars, xref, opts }` を返す。
   * 失敗すると Error ではないオブジェクト（`{ error: { msg, s, wline } }` など）を投げる。
   */
  export function compile(
    source: string,
    fileSystem: Asm80FileSystem,
    opts: Asm80Options,
    filename?: string,
  ): Promise<unknown>;

  /**
   * ライブラリの道具をまとめたもの。アダプタが使うのは CPU の一覧（`cpus`。それぞれ `cpu`（名前）と
   * `parseOpcode` などを持つ）だけ。形はアダプタが実行時に確かめる（docs/architecture.md P2-5.3）。
   */
  export const asm: unknown;
}
