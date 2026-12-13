// オペコードに埋め込まれるオペランドのコード（Z80 マニュアルの r など）。
//
// 規則的な命令は、ここの一覧をループして登録する。

import { getAF, getBC, getDE, getHL, setAF, setBC, setDE, setHL } from '../state';
import type { CpuState } from '../state';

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

/** 16bit のレジスタ（またはレジスタペア）1 つの読み書き。 */
export interface Operand16 {
  /** マニュアルの表記（`'BC'`、`'SP'` など）。 */
  readonly name: string;
  get(state: CpuState): number;
  /** 下位 16bit だけを書く。 */
  set(state: CpuState, value: number): void;
}

const BC: Operand16 = Object.freeze({ name: 'BC', get: getBC, set: setBC });
const DE: Operand16 = Object.freeze({ name: 'DE', get: getDE, set: setDE });
const HL: Operand16 = Object.freeze({ name: 'HL', get: getHL, set: setHL });
const AF: Operand16 = Object.freeze({ name: 'AF', get: getAF, set: setAF });
const SP: Operand16 = Object.freeze({
  name: 'SP',
  get: (state: CpuState) => state.SP,
  set: (state: CpuState, value: number) => {
    state.SP = value & 0xFFFF;
  },
});

/**
 * 2bit のコード `dd` / `ss` が指す 16bit レジスタ（`BC`=0, `DE`=1, `HL`=2, `SP`=3）。
 * `LD dd,nn`・`INC ss`・`DEC ss`・`ADD HL,ss` で使う。
 */
export const OPERANDS16_DD: readonly Operand16[] = Object.freeze([BC, DE, HL, SP]);

/**
 * 2bit のコード `qq` が指す 16bit レジスタ（`BC`=0, `DE`=1, `HL`=2, `AF`=3）。
 * `PUSH qq`・`POP qq` で使う。`dd` との違いは、3 が `SP` ではなく `AF` であること。
 */
export const OPERANDS16_QQ: readonly Operand16[] = Object.freeze([BC, DE, HL, AF]);
