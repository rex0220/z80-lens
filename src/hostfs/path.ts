// パスの形の検査（正本 docs/hostfs-protocol.md 3.3。docs/architecture.md S4a-7 (f)）。
//
// 正本の表を、上の行から順に、パス全体に当て、最初に当たった行のエラーを返す（1 行をパス全体に当ててから、
// 次の行へ進む。名前ごとに、すべての行を当てるのではない）。

import { ERROR, HOST_FS_MAX_NAME_BYTES, HOST_FS_MAX_PATH_BYTES } from './limits';
import { decodeUtf8, encodeUtf8 } from './utf8';

const SLASH = 0x2F;
const DOT = 0x2E;

/** パスの形の誤り（EINVAL か ENAMETOOLONG）。 */
export type PathError = typeof ERROR.EINVAL | typeof ERROR.ENAMETOOLONG;

/** 形の検査を通ったパス。 */
export interface ParsedPath {
  /** パスの全体（文字列）。ルートは `/`。 */
  readonly text: string;
  /** パスの全体（UTF-8）。渡されたバイト列の写し。 */
  readonly bytes: Uint8Array;
  /** 名前（ルートから順）。ルートは、空の並び。 */
  readonly names: readonly string[];
  /** 名前（UTF-8）。`names` と同じ順。 */
  readonly nameBytes: readonly Uint8Array[];
}

/**
 * パス（UTF-8 のバイト列。NUL は付かない）の形を確かめ、名前に分ける。
 *
 * @param bytes サービスの持ち物の、ふつうの `Uint8Array`（入口が `bytes.ts` で写したものか、`encodeUtf8` が
 *   作ったもの）。呼び出し元から受け取ったものを、そのまま渡さない（派生クラスの `slice` は、写しを返すとは
 *   限らない。Node.js の `Buffer` は、同じ領域の別の見え方を返す）。
 * @returns 形が正しくなければ、エラーのコード。
 */
export function parsePath(bytes: Uint8Array): ParsedPath | PathError {
  const length = bytes.length;
  // 1 行目: 長さは 1〜127 バイト。
  if (length === 0) {
    return ERROR.EINVAL;
  }
  if (length > HOST_FS_MAX_PATH_BYTES) {
    return ERROR.ENAMETOOLONG;
  }
  // 2 行目: `/` で始まる。
  if (bytes[0] !== SLASH) {
    return ERROR.EINVAL;
  }
  if (length === 1) {
    return { text: '/', bytes: bytes.slice(), names: [], nameBytes: [] };
  }
  // 3 行目: `//` を含まない。`/` で終わらない。
  if (bytes[length - 1] === SLASH) {
    return ERROR.EINVAL;
  }
  /** 各名前の始まり（`/` の次）。 */
  const starts: number[] = [];
  for (let at = 0; at < length; at++) {
    if (bytes[at] === SLASH) {
      if (bytes[at + 1] === SLASH) {
        return ERROR.EINVAL;
      }
      starts.push(at + 1);
    }
  }
  const nameBytes = starts.map((start, index) => bytes.slice(start, (starts[index + 1] ?? length + 1) - 1));
  // 4 行目: 各名前は 1〜63 バイト（0 バイトの名前は、3 行目で無くなっている）。
  for (const name of nameBytes) {
    if (name.length > HOST_FS_MAX_NAME_BYTES) {
      return ERROR.ENAMETOOLONG;
    }
  }
  // 5 行目: 名前に 0x00〜0x1F・0x7F を含まない。
  for (let at = 0; at < length; at++) {
    const byte = bytes[at]!;
    if (byte < 0x20 || byte === 0x7F) {
      return ERROR.EINVAL;
    }
  }
  // 6 行目: 名前が `.`・`..` でない。
  for (const name of nameBytes) {
    if (name[0] === DOT && (name.length === 1 || (name.length === 2 && name[1] === DOT))) {
      return ERROR.EINVAL;
    }
  }
  // 7 行目: 正しい UTF-8。`/` は ASCII なので、パスの全体を確かめれば、各名前も確かめたことになる。
  const text = decodeUtf8(bytes);
  if (text === undefined) {
    return ERROR.EINVAL;
  }
  return { text, bytes: bytes.slice(), names: text.slice(1).split('/'), nameBytes };
}

/**
 * 文字列のパスの形を確かめる（ホスト側の入口と、FS イメージのエントリー）。
 *
 * 孤立したサロゲートのある文字列は、UTF-8 にできないので、EINVAL（正本 9.3 の 6）。
 */
export function parsePathText(text: string): ParsedPath | PathError {
  const bytes = encodeUtf8(text);
  return bytes === undefined ? ERROR.EINVAL : parsePath(bytes);
}
