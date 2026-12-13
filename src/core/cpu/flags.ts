// F レジスタのフラグ。名前は Z80 マニュアルの表記（S, Z, H, P/V, N, C）に合わせる。

/** Sign: 結果の bit7。 */
export const FLAG_S = 0x80;
/** Zero: 結果が 0。 */
export const FLAG_Z = 0x40;
/** 未定義ビット 5。演算命令では結果の bit5 が写る。 */
export const FLAG_5 = 0x20;
/** Half carry: bit3 からの桁上げ、または bit4 からの借り。 */
export const FLAG_H = 0x10;
/** 未定義ビット 3。演算命令では結果の bit3 が写る。 */
export const FLAG_3 = 0x08;
/** Parity / Overflow: 論理演算ではパリティ（偶数で 1）、算術演算では符号付きオーバーフロー。 */
export const FLAG_PV = 0x04;
/** Add / Subtract: 直前の演算が減算なら 1。 */
export const FLAG_N = 0x02;
/** Carry: bit7 からの桁上げ、または借り。 */
export const FLAG_C = 0x01;

/** 条件付き命令（`JP cc`・`CALL cc`・`RET cc`・`JR cc`）の条件。 */
export type Condition = 'NZ' | 'Z' | 'NC' | 'C' | 'PO' | 'PE' | 'P' | 'M';

/**
 * 条件の一覧。添字が、オペコードに埋め込まれる 3bit の条件コード `cc` に対応する
 * （`NZ`=0, `Z`=1, `NC`=2, `C`=3, `PO`=4, `PE`=5, `P`=6, `M`=7）。
 */
export const CONDITIONS: readonly Condition[] = Object.freeze([
  'NZ',
  'Z',
  'NC',
  'C',
  'PO',
  'PE',
  'P',
  'M',
] as const);

/** F レジスタの値 `flags` のもとで、条件 `condition` が成立するか。 */
export function testCondition(condition: Condition, flags: number): boolean {
  switch (condition) {
    case 'NZ':
      return (flags & FLAG_Z) === 0;
    case 'Z':
      return (flags & FLAG_Z) !== 0;
    case 'NC':
      return (flags & FLAG_C) === 0;
    case 'C':
      return (flags & FLAG_C) !== 0;
    case 'PO': // Parity Odd: P/V = 0
      return (flags & FLAG_PV) === 0;
    case 'PE': // Parity Even: P/V = 1
      return (flags & FLAG_PV) !== 0;
    case 'P': // Plus: S = 0
      return (flags & FLAG_S) === 0;
    case 'M': // Minus: S = 1
      return (flags & FLAG_S) !== 0;
  }
}

/** 8bit 値のうち 1 のビットが偶数個（0 個を含む）か。P/V をパリティとして使う命令用。 */
export function hasEvenParity(value: number): boolean {
  // 上位と下位を XOR で畳んでいくと、最下位ビットに「1 の個数が奇数か」が残る。
  let folded = value & 0xFF;
  folded ^= folded >> 4;
  folded ^= folded >> 2;
  folded ^= folded >> 1;
  return (folded & 1) === 0;
}
