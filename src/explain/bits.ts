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

/** ビット 3 から（16bit はビット 11 から）桁上がりするか（`a + b + carry`）。 */
export function halfCarry(a: number, b: number, carry: number, width: 8 | 16): boolean {
  const low = width === 8 ? 0x0F : 0x0FFF;
  return (a & low) + (b & low) + carry > low;
}

/** ビット 4 から（16bit はビット 12 から）桁借りするか（`a - b - borrow`）。 */
export function halfBorrow(a: number, b: number, borrow: number, width: 8 | 16): boolean {
  const low = width === 8 ? 0x0F : 0x0FFF;
  return (a & low) < (b & low) + borrow;
}

/** 足し算で、符号つきの範囲を越えたか（2 つの元の符号が同じで、結果の符号が違う）。 */
export function addOverflow(a: number, b: number, result: number, width: 8 | 16): boolean {
  return signBit(~(a ^ b) & (a ^ result), width);
}

/** 引き算で、符号つきの範囲を越えたか（2 つの元の符号が違い、結果の符号が引かれる数と違う）。 */
export function subOverflow(a: number, b: number, result: number, width: 8 | 16): boolean {
  return signBit((a ^ b) & (a ^ result), width);
}
