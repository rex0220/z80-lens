// 表のニーモニック（`LD (IX+d),n` など）を、名前と被演算子の種類に分け、グループを決める
// （docs/architecture.md S2b-3 (c)）。

import { CONDITIONS } from '../core';
import type { Condition } from '../core';
import type { InstructionGroup, Operation, RegisterName } from './types';

/** 間接の番地に使うレジスタ。 */
export type PointerRegister = 'BC' | 'DE' | 'HL' | 'SP' | 'IX' | 'IY';

/** 被演算子の種類。 */
export type OperandSpec =
  /** レジスタ（8bit・16bit。`AF'` を含む）。 */
  | { readonly kind: 'register'; readonly name: RegisterName }
  /** 8bit の即値 `n`。 */
  | { readonly kind: 'imm8' }
  /** 16bit の即値 `nn`。 */
  | { readonly kind: 'imm16' }
  /** 相対ジャンプの変位 `e`。 */
  | { readonly kind: 'relative' }
  /** レジスタの値の番地（`(HL)`・`(BC)`・`(DE)`・`(SP)`・`JP (IX)` の `(IX)` など）。 */
  | { readonly kind: 'indirect'; readonly register: PointerRegister }
  /** `(IX+d)` / `(IY+d)`。 */
  | { readonly kind: 'indexed'; readonly register: 'IX' | 'IY' }
  /** 命令の中の番地 `(nn)`。 */
  | { readonly kind: 'absolute' }
  /** I/O のポート `(n)`。 */
  | { readonly kind: 'port-immediate' }
  /** I/O のポート `(C)`。 */
  | { readonly kind: 'port-c' }
  /** 条件（`NZ`・`C` など）。 */
  | { readonly kind: 'condition'; readonly condition: Condition }
  /** 数（`BIT` などのビット番号、`RST` の番地、`IM` のモード）。 */
  | { readonly kind: 'number'; readonly value: number };

export interface ParsedMnemonic {
  readonly operation: Operation;
  readonly operands: readonly OperandSpec[];
  readonly group: InstructionGroup;
}

const REGISTERS: ReadonlySet<string> = new Set<RegisterName>([
  'A',
  'F',
  'B',
  'C',
  'D',
  'E',
  'H',
  'L',
  'IXH',
  'IXL',
  'IYH',
  'IYL',
  'I',
  'R',
  'AF',
  'BC',
  'DE',
  'HL',
  'IX',
  'IY',
  'SP',
  'PC',
  "AF'",
  "BC'",
  "DE'",
  "HL'",
]);

const POINTER_REGISTERS: ReadonlySet<string> = new Set<PointerRegister>(['BC', 'DE', 'HL', 'SP', 'IX', 'IY']);

const OPERATIONS: ReadonlySet<string> = new Set<Operation>([
  'adc', 'add', 'and', 'bit', 'call', 'ccf', 'cp', 'cpd', 'cpdr', 'cpi', 'cpir', 'cpl', 'daa', 'dec', 'di',
  'djnz', 'ei', 'ex', 'exx', 'halt', 'im', 'in', 'inc', 'ind', 'indr', 'ini', 'inir', 'jp', 'jr', 'ld', 'ldd',
  'lddr', 'ldi', 'ldir', 'neg', 'nop', 'or', 'otdr', 'otir', 'out', 'outd', 'outi', 'pop', 'push', 'res', 'ret',
  'reti', 'retn', 'rl', 'rla', 'rlc', 'rlca', 'rld', 'rr', 'rra', 'rrc', 'rrca', 'rrd', 'rst', 'sbc', 'scf',
  'set', 'sla', 'sll', 'sra', 'srl', 'sub', 'xor',
]);

const CONDITION_NAMES: ReadonlySet<string> = new Set<string>(CONDITIONS);

/** 条件を書ける命令（最初の被演算子が条件になりうる）。 */
const BRANCHES: ReadonlySet<Operation> = new Set<Operation>(['jp', 'jr', 'call', 'ret']);

/**
 * 表のニーモニックを分ける。
 *
 * @throws 表に無い形の場合（表の命令はすべて分けられることを、テストで確かめる）。
 */
export function parseMnemonic(mnemonic: string): ParsedMnemonic {
  const space = mnemonic.indexOf(' ');
  const name = (space < 0 ? mnemonic : mnemonic.slice(0, space)).toLowerCase();
  if (!OPERATIONS.has(name)) {
    throw new Error(`Unknown instruction name: "${mnemonic}"`);
  }
  const operation = name as Operation;
  const texts = space < 0 ? [] : mnemonic.slice(space + 1).split(',');
  const operands = texts.map((text, index) => parseOperand(operation, text, index, mnemonic));
  return { operation, operands, group: groupOf(operation, operands) };
}

function parseOperand(
  operation: Operation,
  text: string,
  index: number,
  mnemonic: string,
): OperandSpec {
  // 条件は、分岐の命令の最初の被演算子（`JP cc,nn`・`JR cc,e`・`CALL cc,nn`・`RET cc`）。
  // `C` はレジスタと同じ名前なので、ここで先に見る。
  if (BRANCHES.has(operation) && index === 0 && CONDITION_NAMES.has(text)) {
    return { kind: 'condition', condition: text as Condition };
  }
  if (operation === 'bit' || operation === 'set' || operation === 'res' || operation === 'im') {
    if (index === 0 && /^[0-7]$/.test(text)) {
      return { kind: 'number', value: Number(text) };
    }
  }
  if (operation === 'rst' && /^0x[0-9A-F]{2}$/.test(text)) {
    return { kind: 'number', value: Number.parseInt(text.slice(2), 16) };
  }
  switch (text) {
    case 'n':
      return { kind: 'imm8' };
    case 'nn':
      return { kind: 'imm16' };
    case 'e':
      return { kind: 'relative' };
    case '(nn)':
      return { kind: 'absolute' };
    case '(n)':
      return { kind: 'port-immediate' };
    case '(C)':
      return { kind: 'port-c' };
    case '(IX+d)':
      return { kind: 'indexed', register: 'IX' };
    case '(IY+d)':
      return { kind: 'indexed', register: 'IY' };
  }
  const inner = /^\((\w+)\)$/.exec(text)?.[1];
  if (inner !== undefined && POINTER_REGISTERS.has(inner)) {
    return { kind: 'indirect', register: inner as PointerRegister };
  }
  if (REGISTERS.has(text)) {
    return { kind: 'register', name: text as RegisterName };
  }
  throw new Error(`Unknown operand "${text}" in "${mnemonic}"`);
}

/** 16bit の演算の最初の被演算子（`ADD HL,ss` など）。 */
const WIDE_ACCUMULATORS: ReadonlySet<string> = new Set(['HL', 'IX', 'IY']);

function groupOf(operation: Operation, operands: readonly OperandSpec[]): InstructionGroup {
  const first = operands[0];
  switch (operation) {
    case 'ld':
      return loadGroup(operands);
    case 'push':
    case 'pop':
      return 'stack';
    case 'ex':
    case 'exx':
      return 'exchange';
    case 'add':
    case 'adc':
    case 'sbc':
      return first?.kind === 'register' && WIDE_ACCUMULATORS.has(first.name) ? 'alu16' : 'alu8';
    case 'sub':
    case 'and':
    case 'xor':
    case 'or':
    case 'cp':
      return 'alu8';
    case 'inc':
    case 'dec':
      return first?.kind === 'register' && registerIs16(first.name) ? 'incdec16' : 'incdec8';
    case 'daa':
    case 'cpl':
    case 'neg':
    case 'scf':
    case 'ccf':
      return 'accumulator';
    case 'rlca':
    case 'rrca':
    case 'rla':
    case 'rra':
      return 'rotate-a';
    case 'rlc':
    case 'rrc':
    case 'rl':
    case 'rr':
    case 'sla':
    case 'sra':
    case 'sll':
    case 'srl':
      return 'rotate-shift';
    case 'rld':
    case 'rrd':
      return 'rotate-digit';
    case 'bit':
      return 'bit-test';
    case 'set':
    case 'res':
      return 'bit-change';
    case 'jp':
    case 'jr':
      return 'jump';
    case 'djnz':
      return 'djnz';
    case 'call':
    case 'ret':
    case 'reti':
    case 'retn':
    case 'rst':
      return 'call-return';
    case 'in':
    case 'out':
      return 'io';
    case 'ldi':
    case 'ldd':
    case 'ldir':
    case 'lddr':
    case 'cpi':
    case 'cpd':
    case 'cpir':
    case 'cpdr':
    case 'ini':
    case 'ind':
    case 'inir':
    case 'indr':
    case 'outi':
    case 'outd':
    case 'otir':
    case 'otdr':
      return 'block';
    case 'nop':
    case 'halt':
    case 'di':
    case 'ei':
    case 'im':
      return 'control';
  }
}

function loadGroup(operands: readonly OperandSpec[]): InstructionGroup {
  if (operands.some((operand) => operand.kind === 'register' && (operand.name === 'I' || operand.name === 'R'))) {
    return 'load-special';
  }
  const wide = operands.some(
    (operand) => operand.kind === 'imm16' || (operand.kind === 'register' && registerIs16(operand.name)),
  );
  return wide ? 'load16' : 'load8';
}

function registerIs16(name: RegisterName): boolean {
  return (
    name === 'AF' ||
    name === 'BC' ||
    name === 'DE' ||
    name === 'HL' ||
    name === 'IX' ||
    name === 'IY' ||
    name === 'SP' ||
    name === 'PC' ||
    name.endsWith("'")
  );
}
