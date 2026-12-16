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
    /** CPU の名前。Z80 は `'z80'`。 */
    assembler: string;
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
}

// パッケージの中のファイル（`package.json` に `exports` が無いので import できる）。アダプタが、ライブラリと
// 同じ読み方で `DUP` を探すためだけに使う（docs/architecture.md P2-5.3）。
declare module '@asm80/core/parseLine.js' {
  /**
   * ソースの 1 行を読み、`statement`（`{ line, numline, addr }`）に結果（`label`・`opcode`・`paramstring`・
   * `params` など）を書き込む。被演算子の文（`paramstring`）は、名前を読んだすぐ後、例外を投げうる処理より
   * 前に書き込む。名前が `opts.assembler.parseOpcode` の命令でも `macros` のマクロでもなければ、
   * 例外（Error ではないオブジェクト）を投げる。
   */
  export function parseLine(
    statement: Record<string, unknown>,
    macros: unknown,
    opts: { assembler: { parseOpcode(...args: unknown[]): unknown } },
  ): unknown;
}
