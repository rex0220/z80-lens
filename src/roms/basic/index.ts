// BASIC の ROM（docs/architecture.md P4-8）。
//
// サンプルと同じ形（`SampleProgram`）で、アセンブリのソースを文字列で持つ。
// tests/roms/tiny-basic.test.ts が「アセンブルが通る・ROM と RAM の置き場所・BASIC として動く」ことを確かめる。

export { tinyBasic as TINY_BASIC } from './tiny-basic';
