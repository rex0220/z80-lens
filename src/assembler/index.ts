// アセンブラ層の公開 API。
//
// src/assembler/ も純粋な TypeScript で、DOM・ブラウザ API・Node.js API に依存しない。
// アセンブラライブラリ（@asm80/core）を import するのは asm80-adapter.ts だけ。

export { createAsm80Adapter } from './asm80-adapter';
export { MAX_DATA_BYTES_PER_LINE, disassemble, disassembleRange } from './disassembler';
export type {
  DisassembledLine,
  DisassembledLineKind,
  DisassembleRangeOptions,
  PeekFunction,
} from './disassembler';
export { createSourceMap } from './source-map';
export { Z80_MNEMONICS, isZ80Mnemonic } from './z80-mnemonics';
export type {
  AssembledProgram,
  AssembledSegment,
  AssembleError,
  AssembleResult,
  AssemblerAdapter,
  SourceMap,
  SourceMapEntry,
  SourceMapEntryKind,
} from './types';
