// 共有の層の公開 API（docs/architecture.md S2c2-4）。画面（src/ui/）と MCP のサーバー（src/mcp/）は、ここからだけ
// import する。

export {
  MAX_CODE_LENGTH,
  MAX_SOURCE_BYTES,
  SHARE_CODE_VERSION,
  decodeSharedSource,
  encodeSharedSource,
  readLimited,
} from './share-code';
export type { DecodeResult, EncodeResult, LimitedRead, ShareWarning } from './share-code';
export { CODE_PARAM, DEFAULT_SHARE_BASE, SAMPLE_PARAM, buildCodeShareUrl, readShareParams } from './share-url';
export type { CodeShareUrlResult, ShareParams } from './share-url';
