// 文字の引数の大きさの上限（docs/architecture.md S2c2-5 (f) の終わり）。

import type { ToolError } from './errors';

/** UTF-8 のバイト数（ひとりの代用対は、置き換え文字の 3 バイト。`TextEncoder` と同じ）。 */
export function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** `text` が上限を越えれば `too-large`。越えなければ undefined。 */
export function checkTextSize(text: string, limit: number): ToolError | undefined {
  const actual = utf8Length(text);
  return actual > limit ? { kind: 'too-large', limit, actual } : undefined;
}
