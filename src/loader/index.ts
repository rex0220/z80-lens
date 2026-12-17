// 読み込み層の公開 API（docs/architecture.md S2c1-3）。
//
// src/loader/ は純粋な TypeScript で、DOM・ブラウザ API・Node.js API に依存しない。
// import するのは、src/core/index.ts の型だけ。UI（と Stage 2c-2 の src/mcp/）は、ここからだけ import する。

export { parseIntelHex } from './intel-hex';
export type {
  IntelHexError,
  IntelHexErrorKind,
  IntelHexPlainErrorKind,
  IntelHexProgram,
  IntelHexResult,
  IntelHexSegment,
} from './types';
