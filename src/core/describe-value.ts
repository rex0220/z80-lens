/**
 * 例外の文に入れる、受け取った値の書き方。
 *
 * 数・文字列・真偽値などは、そのまま文字列にする。オブジェクトと関数は種類だけを書き、
 * `toString` や `Symbol.toPrimitive` を呼ばない（文字列にできないオブジェクトを渡されても、
 * 約束した種類の例外を投げられるように）。配列かどうかを判定できないもの（取り消した Proxy）は
 * `<object>` とする。
 *
 * 型で数と決まっていない値（JavaScript からの呼び出し・壊れた入力）を文に入れるときに使う。
 */
export function describeValue(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'object') {
    try {
      return Array.isArray(value) ? '<array>' : '<object>';
    } catch {
      // 取り消した Proxy は、配列かどうかを判定できない（TypeError）。
      return '<object>';
    }
  }
  if (typeof value === 'function') {
    return '<function>';
  }
  return String(value);
}
