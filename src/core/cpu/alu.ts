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

/**
 * A を回す 4 命令（`RLCA` / `RRCA` / `RLA` / `RRA`）に共通のフラグ。
 *
 * C: 押し出されたビット / H: 0 / N: 0 / S・Z・P/V: 不変（`flags` から引き継ぐ）。
 * ビット 5 / 3 は結果から写す。`CB` の `RLC A` などと違い、結果が 0 でも Z は立たない。
 */
function rotateAccumulatorFlags(value: number, carryOut: number, flags: number): number {
  return (flags & (FLAG_S | FLAG_Z | FLAG_PV)) | (value & FLAGS_53) | (carryOut ? FLAG_C : 0);
}

/**
 * `RLCA`: A を左へ 1 ビット回す。bit7 は、bit0 と C の両方へ入る。
 *
 * @param flags 現在の F レジスタ。
 */
export function rlca(a: number, flags: number): AluResult {
  const before = a & 0xFF;
  const carryOut = before >> 7;
  const value = ((before << 1) | carryOut) & 0xFF;
  return { value, flags: rotateAccumulatorFlags(value, carryOut, flags) };
}

/**
 * `RRCA`: A を右へ 1 ビット回す。bit0 は、bit7 と C の両方へ入る。
 *
 * @param flags 現在の F レジスタ。
 */
export function rrca(a: number, flags: number): AluResult {
  const before = a & 0xFF;
  const carryOut = before & 0x01;
  const value = (before >> 1) | (carryOut << 7);
  return { value, flags: rotateAccumulatorFlags(value, carryOut, flags) };
}

/**
 * `RLA`: A と C を合わせた 9 ビットを、左へ 1 ビット回す。bit7 は C へ、元の C は bit0 へ入る。
 *
 * @param flags 現在の F レジスタ（C を、回す値の一部として使う）。
 */
export function rla(a: number, flags: number): AluResult {
  const before = a & 0xFF;
  const carryOut = before >> 7;
  const value = ((before << 1) | (flags & FLAG_C)) & 0xFF;
  return { value, flags: rotateAccumulatorFlags(value, carryOut, flags) };
}

/**
 * `RRA`: A と C を合わせた 9 ビットを、右へ 1 ビット回す。bit0 は C へ、元の C は bit7 へ入る。
 *
 * @param flags 現在の F レジスタ（C を、回す値の一部として使う）。
 */
export function rra(a: number, flags: number): AluResult {
  const before = a & 0xFF;
  const carryOut = before & 0x01;
  const value = (before >> 1) | ((flags & FLAG_C) << 7);
  return { value, flags: rotateAccumulatorFlags(value, carryOut, flags) };
}

/**
 * `DAA`: 直前の加算・減算の結果（A）を、BCD（1 桁を 4 ビットで表した 10 進数）に直す。
 *
 * 直前が加算か減算かは N、桁上がり・借りは H と C から知る。
 *
 * - 下の桁の補正（0x06）: H が立っている、または下の桁が 9 を越えている
 * - 上の桁の補正（0x60）: C が立っている、または A が 0x99 を越えている
 * - N = 0 なら補正を足し、N = 1 なら引く
 *
 * S・Z: 結果から / P/V: パリティ / N: 不変 / C: 上の桁を補正したら 1（一度立った C は消えない）/
 * H: 下の桁の補正で、bit4 への桁上がり（または bit4 からの借り）があったら 1。
 * ビット 5 / 3 は結果から写す。
 *
 * @param flags 現在の F レジスタ。
 */
export function daa(a: number, flags: number): AluResult {
  const before = a & 0xFF;
  let correction = 0x00;
  let carry = (flags & FLAG_C) !== 0;
  if ((flags & FLAG_H) !== 0 || (before & 0x0F) > 0x09) {
    correction |= 0x06;
  }
  if (carry || before > 0x99) {
    correction |= 0x60;
    carry = true;
  }

  const subtract = (flags & FLAG_N) !== 0;
  const value = (subtract ? before - correction : before + correction) & 0xFF;

  // 上の桁の補正（0x60）は bit4 を変えないので、bit4 が変わっていれば、
  // 下の桁の補正が bit4 へ桁上がりした（または bit4 から借りた）ということ。
  const halfCarry = (before ^ value) & FLAG_H;

  const newFlags =
    signZero53(value) |
    halfCarry |
    (hasEvenParity(value) ? FLAG_PV : 0) |
    (flags & FLAG_N) |
    (carry ? FLAG_C : 0);
  return { value, flags: newFlags };
}

/**
 * `CB` のローテート・シフト 8 種に共通のフラグ。
 *
 * S・Z: 結果から / P/V: パリティ / H: 0 / N: 0 / C: 押し出されたビット。
 * ビット 5 / 3 は結果から写す。A を回す 4 命令（`RLCA` など）と違い、S・Z・P/V も結果から決まる。
 */
function shiftFlags(value: number, carryOut: number): number {
  return signZero53(value) | (hasEvenParity(value) ? FLAG_PV : 0) | (carryOut ? FLAG_C : 0);
}

/**
 * `RLC m`: 左へ 1 ビット回す。bit7 は、bit0 と C の両方へ入る。
 *
 * ローテート・シフトの 8 つの関数のうち、現在の F を受け取るのは、C を回す値の一部にする
 * `RL` と `RR` だけ。ほかの 6 つは、値だけから結果と新しい F が決まる。
 */
export function rlc8(operand: number): AluResult {
  const before = operand & 0xFF;
  const carryOut = before >> 7;
  const value = ((before << 1) | carryOut) & 0xFF;
  return { value, flags: shiftFlags(value, carryOut) };
}

/** `RRC m`: 右へ 1 ビット回す。bit0 は、bit7 と C の両方へ入る。 */
export function rrc8(operand: number): AluResult {
  const before = operand & 0xFF;
  const carryOut = before & 0x01;
  const value = (before >> 1) | (carryOut << 7);
  return { value, flags: shiftFlags(value, carryOut) };
}

/**
 * `RL m`: 値と C を合わせた 9 ビットを、左へ 1 ビット回す。bit7 は C へ、元の C は bit0 へ入る。
 *
 * @param flags 現在の F レジスタ（C を、回す値の一部として使う）。
 */
export function rl8(operand: number, flags: number): AluResult {
  const before = operand & 0xFF;
  const carryOut = before >> 7;
  const value = ((before << 1) | (flags & FLAG_C)) & 0xFF;
  return { value, flags: shiftFlags(value, carryOut) };
}

/**
 * `RR m`: 値と C を合わせた 9 ビットを、右へ 1 ビット回す。bit0 は C へ、元の C は bit7 へ入る。
 *
 * @param flags 現在の F レジスタ（C を、回す値の一部として使う）。
 */
export function rr8(operand: number, flags: number): AluResult {
  const before = operand & 0xFF;
  const carryOut = before & 0x01;
  const value = (before >> 1) | ((flags & FLAG_C) << 7);
  return { value, flags: shiftFlags(value, carryOut) };
}

/** `SLA m`: 左へ 1 ビットずらす（符号なし・符号付きのどちらでも 2 倍）。bit7 は C へ、bit0 には 0 が入る。 */
export function sla8(operand: number): AluResult {
  const before = operand & 0xFF;
  const value = (before << 1) & 0xFF;
  return { value, flags: shiftFlags(value, before >> 7) };
}

/** `SRA m`: 右へ 1 ビットずらす（符号付きの 1/2）。bit0 は C へ入り、bit7（符号）は元のまま残る。 */
export function sra8(operand: number): AluResult {
  const before = operand & 0xFF;
  const value = (before >> 1) | (before & 0x80);
  return { value, flags: shiftFlags(value, before & 0x01) };
}

/**
 * `SLL m`（非公開の命令）: 左へ 1 ビットずらし、bit0 には 1 が入る。bit7 は C へ入る。
 *
 * マニュアルには無いが、実機にあり、`ZEXDOC` が検査する（P4-1）。
 */
export function sll8(operand: number): AluResult {
  const before = operand & 0xFF;
  const value = ((before << 1) | 0x01) & 0xFF;
  return { value, flags: shiftFlags(value, before >> 7) };
}

/** `SRL m`: 右へ 1 ビットずらす（符号なしの 1/2）。bit0 は C へ、bit7 には 0 が入る。 */
export function srl8(operand: number): AluResult {
  const before = operand & 0xFF;
  const value = before >> 1;
  return { value, flags: shiftFlags(value, before & 0x01) };
}

/**
 * `BIT b,m`: 値の bit `b` を調べ、結果をフラグだけに残す（値は変えない）。新しい F を返す。
 *
 * Z: 調べたビットが 0 なら 1 / H: 1 / N: 0 / C: 不変（`flags` から引き継ぐ）。
 * マニュアルで「不定」の 2 つは、実機と同じ値にする: P/V は Z と同じ、S は bit7 を調べて
 * 立っていたときだけ 1。
 *
 * ビット 5 / 3 は、調べた値から写す。実機も `BIT b,r` ではそうなる。`BIT b,(HL)` では、実機は
 * CPU の中の別のレジスタ（外から見えない）の値を写すので、ここだけは実機と一致しない
 * （その状態を持たない方針。5.6）。
 *
 * @param bit 調べるビットの番号（0〜7。下位 3bit だけを使う）。
 * @param flags 現在の F レジスタ。
 */
export function bit8(bit: number, operand: number, flags: number): number {
  // 1 ビットだけを取り出すので、`tested` は 0 か、そのビットの重み（0x01〜0x80）になる。
  const tested = operand & (1 << (bit & 0x07));
  return (
    (tested & FLAG_S) |
    (tested === 0 ? FLAG_Z | FLAG_PV : 0) |
    (operand & FLAGS_53) |
    FLAG_H |
    (flags & FLAG_C)
  );
}

/**
 * `BIT b,(IX+d)` / `BIT b,(IY+d)`: `bit8` と同じだが、ビット 5 / 3 だけは、調べた番地
 * （`IX + d`）の上位バイトから写す。実機の決まりで、追加の状態が要らない（5.6）。
 *
 * @param address 調べた番地（`IX + d` / `IY + d`。下位 16bit だけを使う）。
 */
export function bit8Indexed(bit: number, operand: number, address: number, flags: number): number {
  return (bit8(bit, operand, flags) & ~FLAGS_53 & 0xFF) | ((address >> 8) & FLAGS_53);
}

/** `RES b,m`: 値の bit `b`（0〜7。下位 3bit だけを使う）を 0 にする。フラグは変えない。 */
export function res8(bit: number, operand: number): number {
  return operand & ~(1 << (bit & 0x07)) & 0xFF;
}

/** `SET b,m`: 値の bit `b`（0〜7。下位 3bit だけを使う）を 1 にする。フラグは変えない。 */
export function set8(bit: number, operand: number): number {
  return (operand | (1 << (bit & 0x07))) & 0xFF;
}

/**
 * `ADC HL,ss`。16bit の、C つきの加算。`ADD HL,ss` と違い、S・Z・P/V も結果から決まる。
 *
 * S: 結果の bit15 / Z: 結果（16bit）が 0 / H: bit11 からの桁上げ /
 * P/V: 符号付き 16bit のオーバーフロー / N: 0 / C: bit15 からの桁上げ。
 * ビット 5 / 3 には結果の上位バイトの bit5 / bit3 が写る。
 *
 * @param carryIn 現在の C フラグ。
 */
export function adc16(a: number, b: number, carryIn: boolean): AluResult {
  const left = a & 0xFFFF;
  const right = b & 0xFFFF;
  const sum = left + right + (carryIn ? 1 : 0);
  const value = sum & 0xFFFF;

  // 8bit の add8 と同じ考え方を、上位バイトに当てはめる。
  const halfCarry = ((left ^ right ^ value) & 0x1000) !== 0;
  const overflow = ((left ^ value) & (right ^ value) & 0x8000) !== 0;

  const flags =
    ((value >> 8) & (FLAG_S | FLAGS_53)) |
    (value === 0 ? FLAG_Z : 0) |
    (halfCarry ? FLAG_H : 0) |
    (overflow ? FLAG_PV : 0) |
    (sum > 0xFFFF ? FLAG_C : 0);
  return { value, flags };
}

/**
 * `SBC HL,ss`。16bit の、C つきの減算。
 *
 * S: 結果の bit15 / Z: 結果（16bit）が 0 / H: bit12 からの借り /
 * P/V: 符号付き 16bit のオーバーフロー / N: 1 / C: 借り。
 * ビット 5 / 3 には結果の上位バイトの bit5 / bit3 が写る。
 *
 * @param carryIn 現在の C フラグ。
 */
export function sbc16(a: number, b: number, carryIn: boolean): AluResult {
  const left = a & 0xFFFF;
  const right = b & 0xFFFF;
  const difference = left - right - (carryIn ? 1 : 0);
  const value = difference & 0xFFFF;

  const halfBorrow = ((left ^ right ^ value) & 0x1000) !== 0;
  // 2 つのオペランドの符号が違い、結果の符号が引かれる数の符号と違えば、範囲を越えている。
  const overflow = ((left ^ right) & (left ^ value) & 0x8000) !== 0;

  const flags =
    ((value >> 8) & (FLAG_S | FLAGS_53)) |
    (value === 0 ? FLAG_Z : 0) |
    (halfBorrow ? FLAG_H : 0) |
    (overflow ? FLAG_PV : 0) |
    FLAG_N |
    (difference < 0 ? FLAG_C : 0);
  return { value, flags };
}

/**
 * `NEG`: A の符号を反転する（`0 - A`）。フラグは `SUB` と同じ決まり。
 *
 * P/V は A が `0x80` のとき（反転しても `0x80` のまま）、C は A が 0 でないときに立つ。
 */
export function neg8(a: number): AluResult {
  return sub8(0, a);
}

/**
 * 値から S・Z・P/V（パリティ）を決め、H と N を消し、C を引き継ぐ。ビット 5 / 3 は値から写す。
 *
 * `IN r,(C)` と、`RLD` / `RRD`（A について）に共通の決まり。
 */
function signZeroParityKeepCarry(value: number, flags: number): number {
  return signZero53(value) | (hasEvenParity(value) ? FLAG_PV : 0) | (flags & FLAG_C);
}

/**
 * `IN r,(C)` のフラグ。`IN A,(n)` と違い、読んだ値でフラグが変わる。新しい F を返す。
 *
 * S・Z: 読んだ値から / P/V: パリティ / H: 0 / N: 0 / C: 不変。
 *
 * @param value ポートから読んだ値。
 * @param flags 現在の F レジスタ。
 */
export function in8Flags(value: number, flags: number): number {
  return signZeroParityKeepCarry(value & 0xFF, flags);
}

/**
 * `LD A,I` / `LD A,R` のフラグ。ほかの `LD` と違い、フラグが変わる。新しい F を返す。
 *
 * S・Z: 読んだ値から / P/V: `IFF2` の値 / H: 0 / N: 0 / C: 不変。
 * 割り込みが許可されているか（NMI の処理の中では、NMI の前に許可されていたか）を、
 * プログラムが P/V で調べるための命令。
 *
 * @param value `I` または `R` から読んだ値。
 * @param iff2 `IFF2` の値。
 * @param flags 現在の F レジスタ。
 */
export function loadIRFlags(value: number, iff2: boolean, flags: number): number {
  return signZero53(value & 0xFF) | (iff2 ? FLAG_PV : 0) | (flags & FLAG_C);
}

/** `RLD` / `RRD` の結果: 新しい A、`(HL)` に書く値、新しい F。 */
export interface DigitRotateResult {
  readonly a: number;
  readonly memory: number;
  readonly flags: number;
}

/**
 * `RLD`: A の下位 4 ビットと `(HL)` の 8 ビット、合わせて 3 桁（1 桁 = 4 ビット）を、左へ 1 桁回す。
 *
 * `(HL)` の下の桁 → `(HL)` の上の桁 → A の下の桁 → `(HL)` の下の桁。A の上の桁は変わらない。
 * BCD の数を 1 桁ずらす（10 倍する）ための命令。
 *
 * S・Z: 新しい A から / P/V: 新しい A のパリティ / H: 0 / N: 0 / C: 不変。
 *
 * @param memory `(HL)` の値。
 * @param flags 現在の F レジスタ。
 */
export function rld(a: number, memory: number, flags: number): DigitRotateResult {
  const operand = memory & 0xFF;
  const newA = (a & 0xF0) | (operand >> 4);
  const newMemory = ((operand << 4) | (a & 0x0F)) & 0xFF;
  return { a: newA, memory: newMemory, flags: signZeroParityKeepCarry(newA, flags) };
}

/**
 * `RRD`: A の下位 4 ビットと `(HL)` の 8 ビット、合わせて 3 桁を、右へ 1 桁回す（`RLD` の逆）。
 *
 * A の下の桁 → `(HL)` の上の桁 → `(HL)` の下の桁 → A の下の桁。A の上の桁は変わらない。
 *
 * S・Z: 新しい A から / P/V: 新しい A のパリティ / H: 0 / N: 0 / C: 不変。
 *
 * @param memory `(HL)` の値。
 * @param flags 現在の F レジスタ。
 */
export function rrd(a: number, memory: number, flags: number): DigitRotateResult {
  const operand = memory & 0xFF;
  const newA = (a & 0xF0) | (operand & 0x0F);
  const newMemory = ((a & 0x0F) << 4) | (operand >> 4);
  return { a: newA, memory: newMemory, flags: signZeroParityKeepCarry(newA, flags) };
}

/**
 * 非公開のビット 5 / 3 を、ブロック転送・比較の決まりで作る:
 * `value` の bit1 がビット 5 へ、bit3 がビット 3 へ入る。
 */
function blockFlags53(value: number): number {
  return ((value & 0x02) !== 0 ? FLAG_5 : 0) | (value & FLAG_3);
}

/**
 * ブロック転送（`LDI` / `LDD` / `LDIR` / `LDDR`）の 1 回ぶんのフラグ。新しい F を返す。
 *
 * H: 0 / N: 0 / P/V: `BC` がまだ 0 でなければ 1 / S・Z・C: 不変。
 * ビット 5 / 3 は、実機と同じく「A + 転送した値」の bit1 / bit3 から作る。
 *
 * @param value 転送した 1 バイト。
 * @param remaining 1 減らした後の `BC`。
 * @param flags 現在の F レジスタ。
 */
export function blockTransferFlags(a: number, value: number, remaining: number, flags: number): number {
  return (
    (flags & (FLAG_S | FLAG_Z | FLAG_C)) |
    blockFlags53((a + value) & 0xFF) |
    ((remaining & 0xFFFF) !== 0 ? FLAG_PV : 0)
  );
}

/**
 * ブロック比較（`CPI` / `CPD` / `CPIR` / `CPDR`）の 1 回ぶんのフラグ。新しい F を返す。
 *
 * S・Z・H: `A - value` の比較（`CP`）と同じ / N: 1 / P/V: `BC` がまだ 0 でなければ 1 / C: 不変。
 * ビット 5 / 3 は、実機と同じく「A - value - H」の bit1 / bit3 から作る。
 *
 * @param value `(HL)` から読んだ 1 バイト。
 * @param remaining 1 減らした後の `BC`。
 * @param flags 現在の F レジスタ。
 */
export function blockCompareFlags(a: number, value: number, remaining: number, flags: number): number {
  const compared = sub8(a, value);
  const halfBorrow = (compared.flags & FLAG_H) !== 0 ? 1 : 0;
  return (
    (compared.flags & (FLAG_S | FLAG_Z | FLAG_H)) |
    blockFlags53((compared.value - halfBorrow) & 0xFF) |
    ((remaining & 0xFFFF) !== 0 ? FLAG_PV : 0) |
    FLAG_N |
    (flags & FLAG_C)
  );
}

/**
 * ブロック入出力（`INI` / `IND` / `OUTI` / `OUTD` と、くり返す形）の 1 回ぶんのフラグ。新しい F を返す。
 *
 * Z: `B` が 0 になったら 1 / N: 1。マニュアルで「不定」の S・H・P/V と、C、ビット 5 / 3 は変えない
 * （実機は込み入った決まりで変えるが、再現しない。P4-4）。
 *
 * @param remaining 1 減らした後の `B`。
 * @param flags 現在の F レジスタ。
 */
export function blockIoFlags(remaining: number, flags: number): number {
  return (flags & ~FLAG_Z & 0xFF) | ((remaining & 0xFF) === 0 ? FLAG_Z : 0) | FLAG_N;
}
