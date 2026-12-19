// 正規の base64（RFC 4648 の標準の文字）の符号化と、検査つきの復号（docs/architecture.md S4a-7 (f)）。
//
// 正本（docs/hostfs-protocol.md）9.2・9.3 の 7: 文字は `A–Z a–z 0–9 + /`、`=` で埋める、改行を入れない。
// 読むときは、長さが 4 の倍数、`=` は最後の 1〜2 文字だけ、使わないビットが 0（復号して符号化し直すと、同じ
// 文字列になる）。ブラウザーと Node.js の API（atob・btoa・Buffer）は使わない。

import { stringFromCodeUnits } from './utf8';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const PADDING = 0x3D; // '='

/** 6 ビットの値 → 文字のコード。 */
const ENCODE = new Uint8Array(64);
/** 文字のコード（0〜127）→ 6 ビットの値。base64 の文字でなければ -1。 */
const DECODE = new Int8Array(128).fill(-1);
for (let value = 0; value < 64; value++) {
  const code = ALPHABET.charCodeAt(value);
  ENCODE[value] = code;
  DECODE[code] = value;
}

/** バイト列を、base64 の文字列にする（空のバイト列は、空の文字列）。 */
export function encodeBase64(bytes: Uint8Array): string {
  const length = bytes.length;
  const codes = new Uint8Array(Math.ceil(length / 3) * 4);
  let to = 0;
  for (let at = 0; at < length; at += 3) {
    const rest = length - at;
    const b0 = bytes[at]!;
    const b1 = rest > 1 ? bytes[at + 1]! : 0;
    const b2 = rest > 2 ? bytes[at + 2]! : 0;
    codes[to++] = ENCODE[b0 >> 2]!;
    codes[to++] = ENCODE[((b0 & 0x03) << 4) | (b1 >> 4)]!;
    codes[to++] = rest > 1 ? ENCODE[((b1 & 0x0F) << 2) | (b2 >> 6)]! : PADDING;
    codes[to++] = rest > 2 ? ENCODE[b2 & 0x3F]! : PADDING;
  }
  return stringFromCodeUnits(codes, to);
}

/** `text` の `at` の文字の、6 ビットの値。base64 の文字でなければ -1（`=` も -1）。 */
function valueAt(text: string, at: number): number {
  const code = text.charCodeAt(at);
  return code < 128 ? DECODE[code]! : -1;
}

/**
 * 正規の base64 の文字列を、バイト列にする。
 *
 * @returns 正規の形でなければ undefined（長さが 4 の倍数でない、base64 でない文字、途中の `=`、3 つ以上の `=`、
 *   使わないビットが 0 でない）。
 */
export function decodeBase64(text: string): Uint8Array | undefined {
  const length = text.length;
  if (length % 4 !== 0) {
    return undefined;
  }
  if (length === 0) {
    return new Uint8Array(0);
  }
  let padding = 0;
  if (text.charCodeAt(length - 1) === PADDING) {
    padding = text.charCodeAt(length - 2) === PADDING ? 2 : 1;
  }
  const bytes = new Uint8Array((length / 4) * 3 - padding);
  let to = 0;
  for (let at = 0; at < length; at += 4) {
    const padded = at + 4 === length ? padding : 0;
    const v0 = valueAt(text, at);
    const v1 = valueAt(text, at + 1);
    const v2 = padded === 2 ? 0 : valueAt(text, at + 2);
    const v3 = padded >= 1 ? 0 : valueAt(text, at + 3);
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) {
      return undefined;
    }
    // 埋めたときに、使わないビット（最後の文字の下位）が 0 であること。
    if ((padded === 2 && (v1 & 0x0F) !== 0) || (padded === 1 && (v2 & 0x03) !== 0)) {
      return undefined;
    }
    bytes[to++] = (v0 << 2) | (v1 >> 4);
    if (padded < 2) {
      bytes[to++] = ((v1 & 0x0F) << 4) | (v2 >> 2);
    }
    if (padded < 1) {
      bytes[to++] = ((v2 & 0x03) << 6) | v3;
    }
  }
  return bytes;
}
