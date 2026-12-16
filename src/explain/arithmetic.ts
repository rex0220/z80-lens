// 算術と論理のグループ: 8bit の算術・論理、8bit の増減、16bit の算術、16bit の増減、A の操作
// （docs/architecture.md S2b-3 (c)・(d)）。
//
// フラグの値は、実行前の値から意味のとおりに求める（core の ALU は使わない）。実際の F と合うことは、
// 突き合わせのテストが確かめる。

import { addOverflow, evenParity, halfBorrow, halfCarry, isZero, signBit, subOverflow } from './bits';
import type { Explainer } from './explainer';

/** 8bit の算術・論理（`ADD`・`ADC`・`SUB`・`SBC`・`AND`・`XOR`・`OR`・`CP`。A と、`r`・`n`・`(HL)`・`(IX+d)`）。 */
export function explainAlu8(x: Explainer): void {
  const operation = x.operation;
  // `ADD A,s`・`ADC A,s`・`SBC A,s` は A を書き、ほかは `SUB s` のように A を書かない。
  const withA = operation === 'add' || operation === 'adc' || operation === 'sbc';
  const a = x.readRegister('A');
  const operand = x.read(x.operand(withA ? 1 : 0), 8);
  x.toAlu(a, operand);
  const carry = operation === 'adc' || operation === 'sbc' ? x.useOperandFlag('C') : 0;

  let result: number;
  switch (operation) {
    case 'add':
    case 'adc':
      result = addFlags(x, a.value, operand.value, carry, 8);
      break;
    case 'sub':
    case 'sbc':
    case 'cp':
      result = subtractFlags(x, a.value, operand.value, carry, 8);
      break;
    case 'and':
      result = logicFlags(x, a.value & operand.value, true);
      break;
    case 'xor':
      result = logicFlags(x, a.value ^ operand.value, false);
      break;
    default:
      result = logicFlags(x, a.value | operand.value, false);
      break;
  }
  if (operation === 'cp') {
    // CP は比べるだけで、A を変えない。
    x.fromAlu();
    return;
  }
  const write = x.writeRegister('A');
  x.expectResult(write, result);
  x.fromAlu(write);
}

/** 8bit の増減（`INC`・`DEC`。`r`・`(HL)`・`(IX+d)`）。`C` は変えない。 */
export function explainIncDec8(x: Explainer): void {
  const target = x.operand(0);
  const read = x.read(target, 8);
  x.toAlu(read);
  const value = read.value;
  let result: number;
  if (x.operation === 'inc') {
    result = (value + 1) & 0xFF;
    x.setFlag('S', signBit(result, 8), 'sign');
    x.setFlag('Z', isZero(result, 8), 'zero');
    x.setFlag('H', halfCarry(value, 1, 0, 8), 'half-carry');
    x.setFlag('PV', value === 0x7F, 'overflow');
    x.setFlag('N', 0, 'fixed-reset');
  } else {
    result = (value - 1) & 0xFF;
    x.setFlag('S', signBit(result, 8), 'sign');
    x.setFlag('Z', isZero(result, 8), 'zero');
    x.setFlag('H', halfBorrow(value, 1, 0, 8), 'half-borrow');
    x.setFlag('PV', value === 0x80, 'overflow');
    x.setFlag('N', 1, 'fixed-set');
  }
  const write = x.write(target, 8);
  x.expectResult(write, result);
  x.fromAlu(write);
}

/**
 * 16bit の算術（`ADD HL,ss`・`ADC HL,ss`・`SBC HL,ss`・`ADD IX,pp`・`ADD IY,rr`）。
 * `ADD` は `H`・`N`・`C` だけを決め、`S`・`Z`・`P/V` を変えない。
 */
export function explainAlu16(x: Explainer): void {
  const target = x.operand(0);
  const left = x.read(target, 16);
  const right = x.read(x.operand(1), 16);
  x.toAlu(left, right);
  let result: number;
  if (x.operation === 'add') {
    const sum = left.value + right.value;
    result = sum & 0xFFFF;
    x.setFlag('H', halfCarry(left.value, right.value, 0, 16), 'half-carry');
    x.setFlag('N', 0, 'fixed-reset');
    x.setFlag('C', sum > 0xFFFF, 'carry');
  } else {
    const carry = x.useOperandFlag('C');
    result =
      x.operation === 'adc'
        ? addFlags(x, left.value, right.value, carry, 16)
        : subtractFlags(x, left.value, right.value, carry, 16);
  }
  const write = x.write(target, 16);
  x.expectResult(write, result);
  x.fromAlu(write);
}

/** 16bit の増減（`INC ss`・`DEC ss`。`IX`・`IY` を含む）。フラグは変えない。 */
export function explainIncDec16(x: Explainer): void {
  const target = x.operand(0);
  const read = x.read(target, 16);
  x.toAlu(read);
  const result = (read.value + (x.operation === 'inc' ? 1 : -1)) & 0xFFFF;
  const write = x.write(target, 16);
  x.expectResult(write, result);
  x.fromAlu(write);
}

/** A の操作（`DAA`・`CPL`・`NEG`・`SCF`・`CCF`）。 */
export function explainAccumulator(x: Explainer): void {
  switch (x.operation) {
    case 'daa':
      explainDaa(x);
      return;
    case 'cpl': {
      const a = x.readRegister('A');
      x.toAlu(a);
      x.setFlag('H', 1, 'fixed-set');
      x.setFlag('N', 1, 'fixed-set');
      const write = x.writeRegister('A');
      x.expectResult(write, ~a.value & 0xFF);
      x.fromAlu(write);
      return;
    }
    case 'neg': {
      // 0 - A。
      const a = x.readRegister('A');
      x.toAlu(a);
      const result = subtractFlags(x, 0, a.value, 0, 8);
      const write = x.writeRegister('A');
      x.expectResult(write, result);
      x.fromAlu(write);
      return;
    }
    case 'scf':
      x.setFlag('H', 0, 'fixed-reset');
      x.setFlag('N', 0, 'fixed-reset');
      x.setFlag('C', 1, 'fixed-set');
      x.fromAlu();
      return;
    default: {
      // CCF: C を反転し、反転する前の C を H に写す。
      const carry = x.useOperandFlag('C');
      x.setFlag('H', carry, 'copied-carry');
      x.setFlag('N', 0, 'fixed-reset');
      x.setFlag('C', carry === 0, 'complemented');
      x.fromAlu();
    }
  }
}

/**
 * `DAA`: 直前の足し算・引き算の結果（A）を、BCD（1 桁を 4 ビットで表した 10 進数）に直す。
 * 補正のしかたを、`N`（足し算か引き算か）・`H`・`C` と A の値から決める。`N` は変えない。
 */
function explainDaa(x: Explainer): void {
  const a = x.readRegister('A');
  x.toAlu(a);
  const subtract = x.useOperandFlag('N');
  const half = x.useOperandFlag('H');
  let carry = x.useOperandFlag('C') === 1;
  let correction = 0x00;
  if (half === 1 || (a.value & 0x0F) > 0x09) {
    correction |= 0x06;
  }
  if (carry || a.value > 0x99) {
    correction |= 0x60;
    carry = true;
  }
  const result = (subtract === 1 ? a.value - correction : a.value + correction) & 0xFF;
  x.setFlag('S', signBit(result, 8), 'sign');
  x.setFlag('Z', isZero(result, 8), 'zero');
  // 下の桁の補正で、ビット 4 が変われば、ビット 3 からの桁上がり（引き算では桁借り）があった。
  x.setFlag('H', ((a.value ^ result) & 0x10) !== 0, 'daa-adjust');
  x.setFlag('PV', evenParity(result), 'parity');
  x.setFlag('C', carry, 'daa-adjust');
  const write = x.writeRegister('A');
  x.expectResult(write, result);
  x.fromAlu(write);
}

/** 足し算（`a + b + carry`）のフラグを決め、結果を返す。8bit の `N` は 0。 */
function addFlags(x: Explainer, a: number, b: number, carry: number, width: 8 | 16): number {
  const sum = a + b + carry;
  const result = sum & (width === 8 ? 0xFF : 0xFFFF);
  x.setFlag('S', signBit(result, width), 'sign');
  x.setFlag('Z', isZero(result, width), 'zero');
  x.setFlag('H', halfCarry(a, b, carry, width), 'half-carry');
  x.setFlag('PV', addOverflow(a, b, result, width), 'overflow');
  x.setFlag('N', 0, 'fixed-reset');
  x.setFlag('C', sum > (width === 8 ? 0xFF : 0xFFFF), 'carry');
  return result;
}

/** 引き算（`a - b - borrow`）のフラグを決め、結果を返す。`N` は 1。 */
function subtractFlags(x: Explainer, a: number, b: number, borrow: number, width: 8 | 16): number {
  const difference = a - b - borrow;
  const result = difference & (width === 8 ? 0xFF : 0xFFFF);
  x.setFlag('S', signBit(result, width), 'sign');
  x.setFlag('Z', isZero(result, width), 'zero');
  x.setFlag('H', halfBorrow(a, b, borrow, width), 'half-borrow');
  x.setFlag('PV', subOverflow(a, b, result, width), 'overflow');
  x.setFlag('N', 1, 'fixed-set');
  x.setFlag('C', difference < 0, 'borrow');
  return result;
}

/** 論理演算のフラグを決め、結果を返す。`AND` だけ `H` が 1。`C` は 0。 */
function logicFlags(x: Explainer, value: number, and: boolean): number {
  const result = value & 0xFF;
  x.setFlag('S', signBit(result, 8), 'sign');
  x.setFlag('Z', isZero(result, 8), 'zero');
  x.setFlag('H', and, and ? 'fixed-set' : 'fixed-reset');
  x.setFlag('PV', evenParity(result), 'parity');
  x.setFlag('N', 0, 'fixed-reset');
  x.setFlag('C', 0, 'fixed-reset');
  return result;
}
