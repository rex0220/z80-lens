import { describe, expect, it } from 'vitest';
import type { InstructionGroup } from '../../src/explain';
import { parseMnemonic } from '../../src/explain/mnemonic';
import { tableInstructions } from '../helpers/instruction-table';

describe('parseMnemonic: 表の 798 の形', () => {
  const forms = tableInstructions().map(({ mnemonic }) => mnemonic);

  it('798 の形が、どれも分けられ、ちょうど 1 つのグループに入る', () => {
    expect(forms).toHaveLength(798);
    const counts = new Map<InstructionGroup, number>();
    for (const form of forms) {
      const { group } = parseMnemonic(form);
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    expect(Object.fromEntries(counts)).toEqual({
      load8: 159,
      load16: 21,
      'load-special': 4,
      stack: 12,
      exchange: 6,
      alu8: 120,
      incdec8: 28,
      alu16: 20,
      incdec16: 12,
      accumulator: 5,
      'rotate-a': 4,
      'rotate-shift': 80,
      'rotate-digit': 2,
      'bit-test': 80,
      'bit-change': 160,
      jump: 17,
      djnz: 1,
      'call-return': 28,
      io: 16,
      block: 16,
      control: 7,
    });
  });

  it('68 の命令の名前を、すべて使う', () => {
    expect(new Set(forms.map((form) => parseMnemonic(form).operation)).size).toBe(68);
  });
});

describe('parseMnemonic: 被演算子の種類', () => {
  it.each([
    ['LD (IX+d),n', 'load8', [{ kind: 'indexed', register: 'IX' }, { kind: 'imm8' }]],
    ['LD A,(BC)', 'load8', [{ kind: 'register', name: 'A' }, { kind: 'indirect', register: 'BC' }]],
    ['LD (nn),A', 'load8', [{ kind: 'absolute' }, { kind: 'register', name: 'A' }]],
    ['LD IXH,n', 'load8', [{ kind: 'register', name: 'IXH' }, { kind: 'imm8' }]],
    ['LD HL,(nn)', 'load16', [{ kind: 'register', name: 'HL' }, { kind: 'absolute' }]],
    ['LD (nn),SP', 'load16', [{ kind: 'absolute' }, { kind: 'register', name: 'SP' }]],
    ['LD SP,IY', 'load16', [{ kind: 'register', name: 'SP' }, { kind: 'register', name: 'IY' }]],
    ['LD A,R', 'load-special', [{ kind: 'register', name: 'A' }, { kind: 'register', name: 'R' }]],
    ["EX AF,AF'", 'exchange', [{ kind: 'register', name: 'AF' }, { kind: 'register', name: "AF'" }]],
    ['EX (SP),IX', 'exchange', [{ kind: 'indirect', register: 'SP' }, { kind: 'register', name: 'IX' }]],
    ['EXX', 'exchange', []],
    ['JP (HL)', 'jump', [{ kind: 'indirect', register: 'HL' }]],
    ['JP PE,nn', 'jump', [{ kind: 'condition', condition: 'PE' }, { kind: 'imm16' }]],
    ['JR C,e', 'jump', [{ kind: 'condition', condition: 'C' }, { kind: 'relative' }]],
    ['CALL M,nn', 'call-return', [{ kind: 'condition', condition: 'M' }, { kind: 'imm16' }]],
    ['RET C', 'call-return', [{ kind: 'condition', condition: 'C' }]],
    ['RST 0x38', 'call-return', [{ kind: 'number', value: 0x38 }]],
    ['IN A,(n)', 'io', [{ kind: 'register', name: 'A' }, { kind: 'port-immediate' }]],
    ['OUT (C),C', 'io', [{ kind: 'port-c' }, { kind: 'register', name: 'C' }]],
    ['IM 2', 'control', [{ kind: 'number', value: 2 }]],
    ['ADD A,C', 'alu8', [{ kind: 'register', name: 'A' }, { kind: 'register', name: 'C' }]],
    ['SBC HL,SP', 'alu16', [{ kind: 'register', name: 'HL' }, { kind: 'register', name: 'SP' }]],
    ['ADD IY,IY', 'alu16', [{ kind: 'register', name: 'IY' }, { kind: 'register', name: 'IY' }]],
    ['INC (IY+d)', 'incdec8', [{ kind: 'indexed', register: 'IY' }]],
    ['DEC IX', 'incdec16', [{ kind: 'register', name: 'IX' }]],
    ['BIT 7,(IX+d)', 'bit-test', [{ kind: 'number', value: 7 }, { kind: 'indexed', register: 'IX' }]],
    ['SET 0,A', 'bit-change', [{ kind: 'number', value: 0 }, { kind: 'register', name: 'A' }]],
  ])('%s', (mnemonic, group, operands) => {
    const parsed = parseMnemonic(mnemonic);
    expect(parsed.group).toBe(group);
    expect(parsed.operands).toEqual(operands);
  });

  it.each(['FOO', 'LD A,(XY)', 'LD A,Q', 'LD A,(IX+e)', 'LD A, B'])('表に無い形 %s は例外', (mnemonic) => {
    expect(() => parseMnemonic(mnemonic)).toThrow();
  });
});
