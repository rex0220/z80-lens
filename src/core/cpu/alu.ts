// 算術・論理演算。
//
// すべて純粋関数で、CPU の状態に触れない。命令の処理は「オペランドを取り出す →
// ここの関数を呼ぶ → 結果を書く」だけを行う。
//
// フラグの規則（Z80 マニュアル準拠）は docs/architecture.md の 5.6 を参照。
// 未定義ビット 5 / 3 には、実機と同じく結果の bit5 / bit3 を写す
// （CP だけはオペランドから、ADD HL,ss は結果の上位バイトから、
//   CPL / SCF / CCF は実行後の A から）。

import {
  FLAG_3,
  FLAG_5,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  hasEvenParity,
} from './flags';

/** 演算の結果（`value`）と、演算後の F レジスタの値（`flags`）。 */
export interface AluResult {
  readonly value: number;
  readonly flags: number;
}

const FLAGS_53 = FLAG_5 | FLAG_3;

/**
 * 8bit の結果から決まる S・Z・ビット 5・ビット 3。
 *
 * S（0x80）とビット 5 / 3 は、F の中での位置が結果の bit7 / bit5 / bit3 と同じなので、
 * 結果をそのままマスクすれば得られる。
 */
function signZero53(value: number): number {
  return (value & (FLAG_S | FLAGS_53)) | (value === 0 ? FLAG_Z : 0);
}

/**
 * `ADD A,s`（`carryIn` = false）と `ADC A,s`（`carryIn` = 現在の C フラグ）。
 *
 * H: bit3 からの桁上げ / P/V: 符号付きオーバーフロー / N: 0 / C: bit7 からの桁上げ。
 */
export function add8(a: number, b: number, carryIn = false): AluResult {
  const left = a & 0xFF;
  const right = b & 0xFF;
  const sum = left + right + (carryIn ? 1 : 0);
  const value = sum & 0xFF;

  // left ^ right ^ value の各ビットは「その桁への桁上げ」を表す。
  // bit4 への桁上げ = bit3 からの桁上げで、FLAG_H（0x10）と同じ位置にある。
  const halfCarry = (left ^ right ^ value) & FLAG_H;
  // 2 つのオペランドの符号がどちらも結果の符号と違えば、符号付きの範囲を越えている。
  const overflow = ((left ^ value) & (right ^ value) & 0x80) !== 0;

  const flags =
    signZero53(value) | halfCarry | (overflow ? FLAG_PV : 0) | (sum > 0xFF ? FLAG_C : 0);
  return { value, flags };
}

/**
 * `SUB s`（`carryIn` = false）と `SBC A,s`（`carryIn` = 現在の C フラグ）。`a - b - carryIn` を計算する。
 *
 * H: bit4 からの借り / P/V: 符号付きオーバーフロー / N: 1 / C: 借り。
 */
export function sub8(a: number, b: number, carryIn = false): AluResult {
  const left = a & 0xFF;
  const right = b & 0xFF;
  const difference = left - right - (carryIn ? 1 : 0);
  const value = difference & 0xFF;

  // 加算と同じく、left ^ right ^ value の bit4 が「bit4 からの借り」を表す。
  const halfBorrow = (left ^ right ^ value) & FLAG_H;
  // オペランドの符号が互いに違い、かつ結果の符号が左オペランドと違えば、範囲を越えている。
  const overflow = ((left ^ right) & (left ^ value) & 0x80) !== 0;

  const flags =
    signZero53(value) |
    halfBorrow |
    (overflow ? FLAG_PV : 0) |
    FLAG_N |
    (difference < 0 ? FLAG_C : 0);
  return { value, flags };
}

/**
 * `CP s`。`a - b` を計算して結果を捨て、F レジスタの値だけを返す。
 *
 * フラグは `SUB` と同じだが、ビット 5 / 3 だけは結果ではなくオペランド `b` から写る。
 */
export function cp8(a: number, b: number): number {
  return (sub8(a, b).flags & ~FLAGS_53) | (b & FLAGS_53);
}

/** `AND s`。H: 1 / P/V: パリティ / N: 0 / C: 0。 */
export function and8(a: number, b: number): AluResult {
  const value = a & b & 0xFF;
  const flags = signZero53(value) | FLAG_H | (hasEvenParity(value) ? FLAG_PV : 0);
  return { value, flags };
}

/** `OR s`。H: 0 / P/V: パリティ / N: 0 / C: 0。 */
export function or8(a: number, b: number): AluResult {
  const value = (a | b) & 0xFF;
  const flags = signZero53(value) | (hasEvenParity(value) ? FLAG_PV : 0);
  return { value, flags };
}

/** `XOR s`。H: 0 / P/V: パリティ / N: 0 / C: 0。 */
export function xor8(a: number, b: number): AluResult {
  const value = (a ^ b) & 0xFF;
  const flags = signZero53(value) | (hasEvenParity(value) ? FLAG_PV : 0);
  return { value, flags };
}

/**
 * `INC r` / `INC (HL)`。
 *
 * H: bit3 からの桁上げ / P/V: 元の値が 0x7F（+127 から -128 へ越える）/ N: 0 / C: 変えない。
 *
 * @param flags 現在の F レジスタの値（C を引き継ぐために必要）。
 */
export function inc8(operand: number, flags: number): AluResult {
  const before = operand & 0xFF;
  const value = (before + 1) & 0xFF;
  const newFlags =
    (flags & FLAG_C) |
    signZero53(value) |
    ((value & 0x0F) === 0x00 ? FLAG_H : 0) |
    (before === 0x7F ? FLAG_PV : 0);
  return { value, flags: newFlags };
}

/**
 * `DEC r` / `DEC (HL)`。
 *
 * H: bit4 からの借り / P/V: 元の値が 0x80（-128 から +127 へ越える）/ N: 1 / C: 変えない。
 *
 * @param flags 現在の F レジスタの値（C を引き継ぐために必要）。
 */
export function dec8(operand: number, flags: number): AluResult {
  const before = operand & 0xFF;
  const value = (before - 1) & 0xFF;
  const newFlags =
    (flags & FLAG_C) |
    signZero53(value) |
    ((before & 0x0F) === 0x00 ? FLAG_H : 0) |
    (before === 0x80 ? FLAG_PV : 0) |
    FLAG_N;
  return { value, flags: newFlags };
}

/**
 * `ADD HL,ss`。16bit の加算。
 *
 * S・Z・P/V: 変えない / H: bit11 からの桁上げ / N: 0 / C: bit15 からの桁上げ。
 * ビット 5 / 3 には結果の上位バイトの bit5 / bit3（結果の bit13 / bit11）が写る。
 *
 * @param flags 現在の F レジスタの値（S・Z・P/V を引き継ぐために必要）。
 */
export function add16(a: number, b: number, flags: number): AluResult {
  const left = a & 0xFFFF;
  const right = b & 0xFFFF;
  const sum = left + right;
  const value = sum & 0xFFFF;

  // 8bit と同じ考え方で、bit12 への桁上げ = bit11 からの桁上げ。
  const halfCarry = ((left ^ right ^ value) & 0x1000) !== 0;

  const newFlags =
    (flags & (FLAG_S | FLAG_Z | FLAG_PV)) |
    ((value >> 8) & FLAGS_53) |
    (halfCarry ? FLAG_H : 0) |
    (sum > 0xFFFF ? FLAG_C : 0);
  return { value, flags: newFlags };
}

/**
 * `CPL`: A の全ビットを反転する。
 *
 * H: 1 / N: 1 / S・Z・P/V・C: 不変（`flags` から引き継ぐ）。ビット 5 / 3 は結果から写す。
 *
 * @param flags 現在の F レジスタ。
 */
export function cpl8(a: number, flags: number): AluResult {
  const value = ~a & 0xFF;
  const kept = flags & (FLAG_S | FLAG_Z | FLAG_PV | FLAG_C);
  return { value, flags: kept | FLAG_H | FLAG_N | (value & FLAGS_53) };
}

/**
 * `SCF`: キャリーフラグを立てる。戻り値は演算後の F レジスタ。
 *
 * C: 1 / H: 0 / N: 0 / S・Z・P/V: 不変。ビット 5 / 3 は A から写す
 * （実機は直前の命令にも左右されるが、そこまでは再現しない）。
 *
 * @param a 現在の A レジスタ（変化しない）。
 * @param flags 現在の F レジスタ。
 */
export function scf(a: number, flags: number): number {
  const kept = flags & (FLAG_S | FLAG_Z | FLAG_PV);
  return kept | FLAG_C | (a & FLAGS_53);
}

/**
 * `CCF`: キャリーフラグを反転する。戻り値は演算後の F レジスタ。
 *
 * C: 反転 / H: 反転前の C / N: 0 / S・Z・P/V: 不変。ビット 5 / 3 は A から写す。
 *
 * @param a 現在の A レジスタ（変化しない）。
 * @param flags 現在の F レジスタ。
 */
export function ccf(a: number, flags: number): number {
  const kept = flags & (FLAG_S | FLAG_Z | FLAG_PV);
  const carryWasSet = (flags & FLAG_C) !== 0;
  return kept | (carryWasSet ? FLAG_H : FLAG_C) | (a & FLAGS_53);
}
