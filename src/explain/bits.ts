// フラグの理由から値を求めるための、ビットの計算（docs/architecture.md S2b-3 (d)）。
// core の ALU は公開していないので使わず、ここで意味のとおりに求める。

/** 最上位ビット（8bit はビット 7、16bit はビット 15）。 */
export function signBit(value: number, width: 8 | 16): boolean {
  return (value & (width === 8 ? 0x80 : 0x8000)) !== 0;
}

/** 幅の中で 0 か。 */
export function isZero(value: number, width: 8 | 16): boolean {
  return (value & (width === 8 ? 0xFF : 0xFFFF)) === 0;
}

/** 8bit の値の 1 のビットが偶数個か（パリティ）。 */
export function evenParity(value: number): boolean {
  let bits = value & 0xFF;
  bits ^= bits >> 4;
  bits ^= bits >> 2;
  bits ^= bits >> 1;
  return (bits & 1) === 0;
}
