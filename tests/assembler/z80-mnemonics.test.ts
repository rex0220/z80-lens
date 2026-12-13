import { describe, expect, it } from 'vitest';
import { isZ80Mnemonic, Z80_MNEMONICS } from '../../src/assembler';

describe('Z80 のニーモニック', () => {
  it('公式の 67 個と、非公式の SLL を持つ', () => {
    expect(Z80_MNEMONICS.size).toBe(68);
    for (const name of ['LD', 'JR', 'DJNZ', 'HALT', 'LDIR', 'RETN', 'SLL', 'EX', 'EXX', 'IM']) {
      expect(Z80_MNEMONICS.has(name), name).toBe(true);
    }
  });

  it('すべて大文字で、重複が無い', () => {
    for (const name of Z80_MNEMONICS) {
      expect(name).toMatch(/^[A-Z]{2,4}$/);
    }
  });

  it('isZ80Mnemonic は大文字・小文字を問わない', () => {
    expect(isZ80Mnemonic('LD')).toBe(true);
    expect(isZ80Mnemonic('ld')).toBe(true);
    expect(isZ80Mnemonic('Halt')).toBe(true);
  });

  it('疑似命令・レジスタ名・似た綴りは命令ではない', () => {
    for (const name of ['DB', 'DW', 'DS', 'ORG', '.ORG', 'EQU', '.ENT', 'A', 'HL', 'NZ', '', ' LD', 'LD ', 'LDX', 'L', 'MOV', 'JMP']) {
      expect(isZ80Mnemonic(name), JSON.stringify(name)).toBe(false);
    }
  });
});
