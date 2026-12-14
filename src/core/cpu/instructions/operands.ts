// オペコードに埋め込まれるオペランドのコード（Z80 マニュアルの r など）。
//
// 規則的な命令は、ここの一覧をループして登録する。

import type { InstructionContext } from '../context';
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

// ---------------------------------------------------------------------------
// インデックスレジスタ（DD / FD の表）
// ---------------------------------------------------------------------------

/** 8bit のレジスタ（または 16bit レジスタの半分）1 つの読み書き。 */
export interface Register8 {
  /** 表記（`'B'`、`'IXH'` など）。 */
  readonly name: string;
  get(state: CpuState): number;
  /** 下位 8bit だけを書く。 */
  set(state: CpuState, value: number): void;
}

/**
 * インデックスレジスタ 1 つ（`IX` または `IY`）。
 *
 * `DD` / `FD` の表は、プレフィックスなしの命令の `HL` をこれに読み替えたもの。同じ登録の関数を、
 * `INDEX_IX` と `INDEX_IY` で 2 回呼んで作る（P4-3 (a)）。
 */
export interface IndexRegister {
  readonly name: 'IX' | 'IY';
  /** 16bit の全体（`HL` にあたる）。 */
  readonly pair: Operand16;
  /** 上位バイト（`H` にあたる。マニュアルに無い `IXH` / `IYH`）。 */
  readonly high: Register8;
  /** 下位バイト（`L` にあたる。マニュアルに無い `IXL` / `IYL`）。 */
  readonly low: Register8;
}

function indexRegister(name: 'IX' | 'IY'): IndexRegister {
  return Object.freeze({
    name,
    pair: Object.freeze({
      name,
      get: (state: CpuState) => state[name],
      set: (state: CpuState, value: number) => {
        state[name] = value & 0xFFFF;
      },
    }),
    high: Object.freeze({
      name: `${name}H`,
      get: (state: CpuState) => (state[name] >> 8) & 0xFF,
      set: (state: CpuState, value: number) => {
        state[name] = ((value & 0xFF) << 8) | (state[name] & 0x00FF);
      },
    }),
    low: Object.freeze({
      name: `${name}L`,
      get: (state: CpuState) => state[name] & 0xFF,
      set: (state: CpuState, value: number) => {
        state[name] = (state[name] & 0xFF00) | (value & 0xFF);
      },
    }),
  });
}

export const INDEX_IX: IndexRegister = indexRegister('IX');
export const INDEX_IY: IndexRegister = indexRegister('IY');

/**
 * `DD` / `FD` の表で、メモリを使わない命令の 8bit レジスタ `r` が指すもの:
 * `H` は `IXH`、`L` は `IXL` に読み替え、ほかはそのまま。
 *
 * `(IX+d)` を使う命令では読み替えない（`LD H,(IX+d)` の `H` は `H` のまま）。
 * そちらは、この関数を通さずに `CpuState` のフィールドを直接使う。
 */
export function indexedRegister8(index: IndexRegister, register: Reg8): Register8 {
  if (register === 'H') {
    return index.high;
  }
  if (register === 'L') {
    return index.low;
  }
  return Object.freeze({
    name: register,
    get: (state: CpuState) => state[register],
    set: (state: CpuState, value: number) => {
      state[register] = value & 0xFF;
    },
  });
}

/**
 * `ADD IX,pp` の 2bit のコード `pp` が指す 16bit レジスタ（`BC`=0, `DE`=1, `IX`=2, `SP`=3）。
 * `ss` の `HL` の位置が、インデックスレジスタ自身になる（`IY` なら `rr`）。
 */
export function operands16Of(index: IndexRegister): readonly Operand16[] {
  return Object.freeze([BC, DE, index.pair, SP]);
}

/**
 * `(IX+d)` / `(IY+d)` の番地を求める: `PC` の位置から変位 `d`（符号付き 8bit）を取り出し、
 * インデックスレジスタに足す。番地は 16bit で一周する。
 */
export function fetchIndexedAddress(cpu: InstructionContext, index: IndexRegister): number {
  const displacement = cpu.fetch8();
  const signed = displacement >= 0x80 ? displacement - 0x100 : displacement;
  return (index.pair.get(cpu.state) + signed) & 0xFFFF;
}
