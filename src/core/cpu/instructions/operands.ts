// オペコードに埋め込まれるオペランドのコード（Z80 マニュアルの r など）。
//
// 規則的な命令は、ここの一覧をループして登録する。

/** 8bit レジスタの名前。`CpuState` のフィールド名と同じ。 */
export type Reg8 = 'B' | 'C' | 'D' | 'E' | 'H' | 'L' | 'A';

/** 3bit のコード `r` が指すもの。6 だけはレジスタではなく、HL が指すメモリ。 */
export type Operand8 = Reg8 | '(HL)';

/**
 * 8bit オペランドの一覧。添字がオペコード中の 3bit のコード `r` に対応する
 * （`B`=0, `C`=1, `D`=2, `E`=3, `H`=4, `L`=5, `(HL)`=6, `A`=7）。
 */
export const OPERANDS8: readonly Operand8[] = Object.freeze([
  'B',
  'C',
  'D',
  'E',
  'H',
  'L',
  '(HL)',
  'A',
] as const);
