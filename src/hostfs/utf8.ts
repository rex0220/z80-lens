// UTF-8 の厳しい検査と、文字列との変換（docs/architecture.md S4a-7 (f)）。
//
// 正本（docs/hostfs-protocol.md）3.3 の「正しい UTF-8」: 最短の形で符号化されている、サロゲートを含まない、
// U+10FFFF 以下。ブラウザーと Node.js の API（TextEncoder・TextDecoder）は使わない（この層は、ES2022 だけで書く）。

/** `String.fromCharCode` に一度に渡す数（引数の数の上限を越えないように、分けて文字にする）。 */
const CHUNK = 8192;

/** 符号単位の並び（先頭の `count` 個）を、文字列にする。 */
export function stringFromCodeUnits(units: Uint8Array | Uint16Array, count: number): string {
  let text = '';
  for (let at = 0; at < count; at += CHUNK) {
    text += String.fromCharCode(...units.subarray(at, Math.min(at + CHUNK, count)));
  }
  return text;
}

/**
 * UTF-8 のバイト列 `bytes[start, end)` を、文字列にする。
 *
 * @returns 正しい UTF-8 でなければ undefined（長すぎる形、サロゲート、U+10FFFF より上、途中で切れた並び、
 *   先頭になれないバイト）。BOM（U+FEFF）は、ふつうの文字として残す。
 */
export function decodeUtf8(bytes: Uint8Array, start = 0, end = bytes.length): string | undefined {
  // UTF-16 の符号単位の数は、バイトの数を超えない。
  const units = new Uint16Array(end - start);
  let count = 0;
  let at = start;
  while (at < end) {
    const lead = bytes[at]!;
    if (lead < 0x80) {
      units[count++] = lead;
      at += 1;
      continue;
    }
    let extra: number;
    let codePoint: number;
    let minimum: number;
    if (lead >= 0xC2 && lead <= 0xDF) {
      extra = 1;
      codePoint = lead & 0x1F;
      minimum = 0x80;
    } else if (lead >= 0xE0 && lead <= 0xEF) {
      extra = 2;
      codePoint = lead & 0x0F;
      minimum = 0x800;
    } else if (lead >= 0xF0 && lead <= 0xF4) {
      extra = 3;
      codePoint = lead & 0x07;
      minimum = 0x10000;
    } else {
      // 0x80–0xBF（続きのバイト）、0xC0・0xC1（長すぎる形）、0xF5 より上（U+10FFFF より上）。
      return undefined;
    }
    if (at + extra >= end) {
      return undefined;
    }
    for (let k = 1; k <= extra; k++) {
      const next = bytes[at + k]!;
      if ((next & 0xC0) !== 0x80) {
        return undefined;
      }
      codePoint = (codePoint << 6) | (next & 0x3F);
    }
    if (codePoint < minimum || codePoint > 0x10FFFF || (codePoint >= 0xD800 && codePoint <= 0xDFFF)) {
      return undefined;
    }
    if (codePoint >= 0x10000) {
      const offset = codePoint - 0x10000;
      units[count++] = 0xD800 | (offset >> 10);
      units[count++] = 0xDC00 | (offset & 0x3FF);
    } else {
      units[count++] = codePoint;
    }
    at += extra + 1;
  }
  return stringFromCodeUnits(units, count);
}

/**
 * 文字列の `at` から始まる 1 文字のコードポイント。
 *
 * @returns 孤立したサロゲート（対になっていない U+D800〜U+DFFF）なら -1。
 */
function codePointAt(text: string, at: number): number {
  const unit = text.charCodeAt(at);
  if (unit < 0xD800 || unit > 0xDFFF) {
    return unit;
  }
  if (unit > 0xDBFF || at + 1 >= text.length) {
    return -1;
  }
  const low = text.charCodeAt(at + 1);
  if (low < 0xDC00 || low > 0xDFFF) {
    return -1;
  }
  return 0x10000 + ((unit - 0xD800) << 10) + (low - 0xDC00);
}

/** UTF-8 にしたときのバイト数。孤立したサロゲートがあれば -1。 */
function utf8Length(text: string): number {
  let length = 0;
  for (let at = 0; at < text.length; at++) {
    const codePoint = codePointAt(text, at);
    if (codePoint < 0) {
      return -1;
    }
    if (codePoint < 0x80) {
      length += 1;
    } else if (codePoint < 0x800) {
      length += 2;
    } else if (codePoint < 0x10000) {
      length += 3;
    } else {
      length += 4;
      at++;
    }
  }
  return length;
}

/**
 * 文字列を、UTF-8 のバイト列にする。
 *
 * @returns 孤立したサロゲートがあれば undefined（UTF-8 にできない）。
 */
export function encodeUtf8(text: string): Uint8Array | undefined {
  const length = utf8Length(text);
  if (length < 0) {
    return undefined;
  }
  const bytes = new Uint8Array(length);
  let to = 0;
  for (let at = 0; at < text.length; at++) {
    const codePoint = codePointAt(text, at);
    if (codePoint < 0x80) {
      bytes[to++] = codePoint;
    } else if (codePoint < 0x800) {
      bytes[to++] = 0xC0 | (codePoint >> 6);
      bytes[to++] = 0x80 | (codePoint & 0x3F);
    } else if (codePoint < 0x10000) {
      bytes[to++] = 0xE0 | (codePoint >> 12);
      bytes[to++] = 0x80 | ((codePoint >> 6) & 0x3F);
      bytes[to++] = 0x80 | (codePoint & 0x3F);
    } else {
      bytes[to++] = 0xF0 | (codePoint >> 18);
      bytes[to++] = 0x80 | ((codePoint >> 12) & 0x3F);
      bytes[to++] = 0x80 | ((codePoint >> 6) & 0x3F);
      bytes[to++] = 0x80 | (codePoint & 0x3F);
      at++;
    }
  }
  return bytes;
}

/**
 * バイト列を、バイトの値の順で比べる（正本 HP-02。名前とパスの比べ方と並べ方）。
 *
 * 先頭から同じで、片方が短ければ、短いほうが先。JavaScript の文字列の順（UTF-16 の符号単位の順）は、
 * 補助面の文字で UTF-8 のバイトの順と食い違うので、使わない。
 *
 * @returns `a` が先なら負、後なら正、同じなら 0。
 */
export function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const shared = Math.min(a.length, b.length);
  for (let at = 0; at < shared; at++) {
    const difference = a[at]! - b[at]!;
    if (difference !== 0) {
      return difference;
    }
  }
  return a.length - b.length;
}
