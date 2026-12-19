// 呼び出し元から受け取るバイト列を、サービスの持ち物にする（docs/architecture.md S4a-7 (d)・(e)）。
//
// サービスの入口は、受け取ったバイト列を、始めに 1 度だけ、ふつうの `Uint8Array` に写す。その後は、
// 写しだけを使う（受け取ったものは、2 度と読まない）。写すときに、呼び出し元のコードを動かさない:
//
// * 受け取るのは、本物の `Uint8Array`（派生クラスのインスタンスを含む）だけ。`Proxy` で包んだものは、
//   断る（`Proxy` は、型付き配列の中身を持たないので、下の読み方で見分けられる）。
// * 長さと中身は、言語が持つ、型付き配列の元の読み方（`%TypedArray%.prototype` のアクセサーと `set`）で
//   読む。受け取ったものの `length`・`slice`・`subarray`・`constructor`・イテレーターは、読まない
//   （派生クラスが差し替えていても、`Symbol.species` が別の領域を返すようにしてあっても、関わらない。
//   Node.js の `Buffer` の `slice` は、写しではなく、同じ領域の別の見え方を返す）。
// * 切り離された（detached）領域の上の配列は、受け取らない。長さは 0 と読めるが、写すときに、元の `set` が
//   `TypeError` を投げる（空のバイト列としては、扱わない）。
//
// 元の読み方は、このモジュールを読み込んだときに取っておく。

const TYPED_ARRAY_PROTOTYPE = Object.getPrototypeOf(Uint8Array.prototype) as object;

function accessorOf(key: string | symbol): () => unknown {
  const accessor = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTOTYPE, key)?.get;
  if (accessor === undefined) {
    throw new Error(`%TypedArray%.prototype has no accessor: ${String(key)}`);
  }
  return accessor;
}

/** 型付き配列の種類の名前（型付き配列でなければ undefined）。 */
const readTag = accessorOf(Symbol.toStringTag);
/** 型付き配列の、要素の数。 */
const readLength = accessorOf('length');
/** 型付き配列から型付き配列への、中身の写し。 */
const setBytes = Uint8Array.prototype.set;

/**
 * 本物の `Uint8Array`（派生クラスのインスタンスを含む）なら、その長さ。そうでなければ -1。
 *
 * 呼び出し元のコードは、動かない。
 */
export function byteLengthOf(value: unknown): number {
  if (Reflect.apply(readTag, value, []) !== 'Uint8Array') {
    return -1;
  }
  return Reflect.apply(readLength, value, []) as number;
}

/**
 * `source` の中身を、新しい、ふつうの `Uint8Array` に写す。
 *
 * @param source `byteLengthOf` が 0 以上を返したもの。
 * @param length `byteLengthOf(source)` の値。
 * @throws `source` の領域が切り離されている場合（`TypeError`。長さが 0 でも）。
 */
export function copyBytes(source: Uint8Array, length: number): Uint8Array {
  const copy = new Uint8Array(length);
  Reflect.apply(setBytes, copy, [source]);
  return copy;
}
