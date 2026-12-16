// ローテート・シフトとビット操作のグループ: A のローテート、ローテート・シフト、4 ビットのローテート、
// ビットの検査、ビットのセット・リセット（docs/architecture.md S2b-3 (c)・(d)）。

import { evenParity, isZero, signBit } from './bits';
import type { Explainer } from './explainer';
import type { Operation } from './types';

/** 1 ビット回す・ずらした結果と、押し出されたビット。 */
interface Shifted {
  readonly value: number;
  readonly out: number;
}

/**
 * 回す・ずらす（`carry` は、`RL`・`RR`・`RLA`・`RRA` が回す値の一部にする、実行前の `C`）。
 *
 * @throws ローテート・シフトでない命令の名前の場合。
 */
function shift(operation: Operation, value: number, carry: number): Shifted {
  const top = (value >> 7) & 1;
  const bottom = value & 1;
  switch (operation) {
    case 'rlc':
    case 'rlca':
      return { value: ((value << 1) | top) & 0xFF, out: top };
    case 'rrc':
    case 'rrca':
      return { value: (value >> 1) | (bottom << 7), out: bottom };
    case 'rl':
    case 'rla':
      return { value: ((value << 1) | carry) & 0xFF, out: top };
    case 'rr':
    case 'rra':
      return { value: (value >> 1) | (carry << 7), out: bottom };
    case 'sla':
      return { value: (value << 1) & 0xFF, out: top };
    case 'sra':
      return { value: (value >> 1) | (value & 0x80), out: bottom };
    case 'sll':
      return { value: ((value << 1) | 0x01) & 0xFF, out: top };
    case 'srl':
      return { value: value >> 1, out: bottom };
    default:
      throw new Error(`"${operation}" is not a rotate or shift`);
  }
}

/** 回す値の一部に `C` を使うか（`RL`・`RR`・`RLA`・`RRA`）。 */
function usesCarry(operation: Operation): boolean {
  return operation === 'rl' || operation === 'rr' || operation === 'rla' || operation === 'rra';
}

/**
 * A のローテート（`RLCA`・`RRCA`・`RLA`・`RRA`）。`C` は押し出されたビット、`H`・`N` は 0。
 * `CB` のローテートと違い、`S`・`Z`・`P/V` は変えない。
 */
export function explainRotateA(x: Explainer): void {
  const operation = x.operation;
  const a = x.readRegister('A');
  x.toAlu(a);
  const carry = usesCarry(operation) ? x.useOperandFlag('C') : 0;
  const result = shift(operation, a.value, carry);
  x.setFlag('H', 0, 'fixed-reset');
  x.setFlag('N', 0, 'fixed-reset');
  x.setFlag('C', result.out === 1, 'shifted-out');
  const write = x.writeRegister('A');
  x.expectResult(write, result.value);
  x.fromAlu(write);
}

/**
 * ローテート・シフト（`RLC`・`RRC`・`RL`・`RR`・`SLA`・`SRA`・`SLL`・`SRL`。`r`・`(HL)`・`(IX+d)`）。
 * `S`・`Z`・`P/V`（パリティ）は結果から、`C` は押し出されたビット、`H`・`N` は 0。
 */
export function explainRotateShift(x: Explainer): void {
  const operation = x.operation;
  const target = x.operand(0);
  const read = x.read(target, 8);
  x.toAlu(read);
  const carry = usesCarry(operation) ? x.useOperandFlag('C') : 0;
  const result = shift(operation, read.value, carry);
  x.setFlag('S', signBit(result.value, 8), 'sign');
  x.setFlag('Z', isZero(result.value, 8), 'zero');
  x.setFlag('H', 0, 'fixed-reset');
  x.setFlag('PV', evenParity(result.value), 'parity');
  x.setFlag('N', 0, 'fixed-reset');
  x.setFlag('C', result.out === 1, 'shifted-out');
  const write = x.write(target, 8);
  x.expectResult(write, result.value);
  x.fromAlu(write);
}

/**
 * 4 ビットのローテート（`RLD`・`RRD`）: A の下の桁と `(HL)` の 2 桁、合わせて 3 桁を 1 桁回す。
 * A の上の桁は変わらない。`S`・`Z`・`P/V`（パリティ）は新しい A から、`H`・`N` は 0、`C` は変えない。
 */
export function explainRotateDigit(x: Explainer): void {
  const a = x.readRegister('A');
  const memory = { kind: 'indirect', register: 'HL' } as const;
  const read = x.read(memory, 8);
  x.toAlu(a, read);
  const left = x.operation === 'rld';
  const newA = (a.value & 0xF0) | (left ? read.value >> 4 : read.value & 0x0F);
  const newMemory = left
    ? ((read.value << 4) | (a.value & 0x0F)) & 0xFF
    : ((a.value & 0x0F) << 4) | (read.value >> 4);
  x.setFlag('S', signBit(newA, 8), 'sign');
  x.setFlag('Z', isZero(newA, 8), 'zero');
  x.setFlag('H', 0, 'fixed-reset');
  x.setFlag('PV', evenParity(newA), 'parity');
  x.setFlag('N', 0, 'fixed-reset');
  const aWrite = x.writeRegister('A');
  const memoryWrite = x.write(memory, 8);
  x.expectResult(aWrite, newA);
  x.expectResult(memoryWrite, newMemory);
  x.fromAlu(aWrite, memoryWrite);
}

/**
 * ビットの検査（`BIT b,m`）: 値は変えず、フラグだけを決める。`Z` は調べたビットが 0 か、`H` は 1、`N` は 0、`C` は変えない。
 * マニュアルが値を決めていない `S`・`P/V` は、この CPU は実機と同じ値にする（`S` は bit 7 を調べて 1 だったとき、`P/V` は `Z` と同じ）。
 */
export function explainBitTest(x: Explainer): void {
  const bit = bitNumber(x);
  const read = x.read(x.operand(1), 8);
  x.toAlu(read);
  const tested = (read.value >> bit) & 1;
  x.setFlag('S', bit === 7 && tested === 1, 'unspecified');
  x.setFlag('Z', tested === 0, 'bit-zero');
  x.setFlag('H', 1, 'fixed-set');
  x.setFlag('PV', tested === 0, 'unspecified');
  x.setFlag('N', 0, 'fixed-reset');
  x.fromAlu();
}

/** ビットのセット・リセット（`SET b,m`・`RES b,m`）。フラグは変えない。 */
export function explainBitChange(x: Explainer): void {
  const bit = bitNumber(x);
  const target = x.operand(1);
  const read = x.read(target, 8);
  x.toAlu(read);
  const result = x.operation === 'set' ? read.value | (1 << bit) : read.value & ~(1 << bit) & 0xFF;
  const write = x.write(target, 8);
  x.expectResult(write, result);
  x.fromAlu(write);
}

function bitNumber(x: Explainer): number {
  const operand = x.operand(0);
  if (operand.kind !== 'number') {
    throw new Error(`Unexpected bit operand in "${x.info?.mnemonic ?? ''}"`);
  }
  return operand.value;
}
