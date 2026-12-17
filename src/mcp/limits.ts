// MCP のツールの上限（docs/architecture.md S2c2-5 (f)。要件の「安全上限」）。
//
// 引数の形（schemas.ts）・ツールの関数（tools/）・ボードの仕様（spec.ts）が、ここの値を使う。
// UI と同じ値にするもの（Watchpoint の数・HEX の大きさ）は、テストで UI の定数と突き合わせる
// （src/mcp/ は UI を import しない）。

import { MAX_SOURCE_BYTES } from '../share';

/** `z80_step` の 1 回に進めるステップ数の上限。 */
export const MAX_STEP_COUNT = 1_000;

/** `z80_run` の `maxSteps` の上限。 */
export const MAX_RUN_STEPS = 10_000_000;

/** `z80_run` のブレークポイントの数の上限。 */
export const MAX_RUN_BREAKPOINTS = 256;

/** `z80_run` の Watchpoint の数の上限（UI の `MAX_WATCHPOINTS` と同じ）。 */
export const MAX_RUN_WATCHPOINTS = 16;

/**
 * `z80_run` の区切りのステップ数。区切りごとに UART の出力を引き取り、取り消しを見る。
 *
 * 1 ステップで UART へ送るのは 1 バイトまでなので、区切りの中の出力は、送信のバッファ（65,536 バイト）に
 * 収まる（上書きで失わない）。
 */
export const RUN_CHUNK_STEPS = 65_536;

/** `z80_get_state` で読むメモリの大きさの上限（バイト）。 */
export const MAX_MEMORY_READ_LENGTH = 4_096;

/** `z80_history` の `back`・`forward` の 1 回に動く数の上限（履歴の容量と同じ）。 */
export const MAX_HISTORY_MOVE = 10_000;

/** UART の出力を返す大きさの上限（バイト）。越えた分は切り、`truncated` を立てる。 */
export const MAX_UART_OUTPUT_BYTES = 64 * 1024;

/** アセンブリのソースの大きさの上限（UTF-8 のバイト数。共有の URL の上限と同じ）。 */
export const MAX_ASSEMBLY_SOURCE_BYTES = MAX_SOURCE_BYTES;

/** Intel HEX の文字の大きさの上限（UTF-8 のバイト数。UI のファイルの読み込みと同じ 1 MiB）。 */
export const MAX_INTEL_HEX_BYTES = 1024 * 1024;
