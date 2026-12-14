import { describe, expect, it } from 'vitest';
import { formatInstruction } from '../../src/assembler/disassembler';
import type { InstructionInfo, OperandSymbol } from '../../src/core';

/** 手で作った命令の情報（逆アセンブラの表記だけを、命令の実装より先に確かめる）。 */
function info(
  mnemonic: string,
  prefix: readonly number[],
  length: number,
  operands: readonly (readonly [OperandSymbol, number])[],
): InstructionInfo {
  return {
    prefix,
    opcode: 0x00,
    mnemonic,
    length,
    operands: operands.map(([symbol, offset]) => ({ symbol, offset })),
  };
}

describe('formatInstruction: (IX+d) / (IY+d) の変位', () => {
  const loadIndexed = info('LD A,(IX+d)', [0xDD], 3, [['d', 2]]);

  it.each([
    [0x00, 'LD A,(IX+0x00)'],
    [0x01, 'LD A,(IX+0x01)'],
    [0x05, 'LD A,(IX+0x05)'],
    [0x7F, 'LD A,(IX+0x7F)'],
    [0x80, 'LD A,(IX-0x80)'],
    [0xFD, 'LD A,(IX-0x03)'],
    [0xFF, 'LD A,(IX-0x01)'],
  ])('変位 0x%s → %s（符号付き 8bit）', (displacement, text) => {
    expect(formatInstruction(loadIndexed, [0xDD, 0x7E, displacement], 0x4000)).toBe(text);
  });

  it('変位は、命令のアドレスに関係しない（相対ジャンプと違う）', () => {
    for (const address of [0x0000, 0x4000, 0xFFFE]) {
      expect(formatInstruction(loadIndexed, [0xDD, 0x7E, 0x05], address)).toBe('LD A,(IX+0x05)');
    }
  });

  it('変位と即値の両方を持つ命令（LD (IY+d),n）', () => {
    const store = info('LD (IY+d),n', [0xFD], 4, [
      ['d', 2],
      ['n', 3],
    ]);
    expect(formatInstruction(store, [0xFD, 0x36, 0x05, 0x12], 0)).toBe('LD (IY+0x05),0x12');
    expect(formatInstruction(store, [0xFD, 0x36, 0xFD, 0xFF], 0)).toBe('LD (IY-0x03),0xFF');
    // 値に、記号と同じ文字（16 進の D / E）が出ても、置き換えを誤らない
    expect(formatInstruction(store, [0xFD, 0x36, 0x0D, 0xDE], 0)).toBe('LD (IY+0x0D),0xDE');
    expect(formatInstruction(store, [0xFD, 0x36, 0xF2, 0xED], 0)).toBe('LD (IY-0x0E),0xED');
  });

  it('DD CB d xx の形は、変位が最後のオペコードの前にある', () => {
    const bit = info('BIT 3,(IX+d)', [0xDD, 0xCB], 4, [['d', 2]]);
    expect(formatInstruction(bit, [0xDD, 0xCB, 0x05, 0x5E], 0)).toBe('BIT 3,(IX+0x05)');
    expect(formatInstruction(bit, [0xDD, 0xCB, 0xFB, 0x5E], 0)).toBe('BIT 3,(IX-0x05)');
  });

  it('レジスタの D・E と、変位つきの命令（LD D,(IX+d) / LD (IX+d),E）', () => {
    expect(formatInstruction(info('LD D,(IX+d)', [0xDD], 3, [['d', 2]]), [0xDD, 0x56, 0x0E], 0)).toBe(
      'LD D,(IX+0x0E)',
    );
    expect(formatInstruction(info('LD (IX+d),E', [0xDD], 3, [['d', 2]]), [0xDD, 0x73, 0xF3], 0)).toBe(
      'LD (IX-0x0D),E',
    );
  });
});

describe('formatInstruction: プレフィックスつきの命令の即値', () => {
  it('即値の位置は、プレフィックスの分だけ後ろになる', () => {
    expect(formatInstruction(info('LD IX,nn', [0xDD], 4, [['nn', 2]]), [0xDD, 0x21, 0x34, 0x12], 0)).toBe(
      'LD IX,0x1234',
    );
    expect(
      formatInstruction(info('LD (nn),BC', [0xED], 4, [['nn', 2]]), [0xED, 0x43, 0x00, 0x40], 0),
    ).toBe('LD (0x4000),BC');
    expect(formatInstruction(info('LD IXH,n', [0xDD], 3, [['n', 2]]), [0xDD, 0x26, 0x0A], 0)).toBe(
      'LD IXH,0x0A',
    );
  });

  it('即値も変位も無い命令は、ニーモニックのまま', () => {
    expect(formatInstruction(info('JP (IX)', [0xDD], 2, []), [0xDD, 0xE9], 0)).toBe('JP (IX)');
    expect(formatInstruction(info('RLC B', [0xCB], 2, []), [0xCB, 0x00], 0)).toBe('RLC B');
    expect(formatInstruction(info('LDIR', [0xED], 2, []), [0xED, 0xB0], 0)).toBe('LDIR');
  });
});

describe('formatInstruction: プレフィックスなしの命令（今までと同じ）', () => {
  it('即値と相対ジャンプ', () => {
    expect(formatInstruction(info('LD B,n', [], 2, [['n', 1]]), [0x06, 0x12], 0)).toBe('LD B,0x12');
    expect(formatInstruction(info('JP NZ,nn', [], 3, [['nn', 1]]), [0xC2, 0x34, 0x12], 0)).toBe(
      'JP NZ,0x1234',
    );
    // 相対ジャンプの基準は、次の命令のアドレス
    expect(formatInstruction(info('JR e', [], 2, [['e', 1]]), [0x18, 0x05], 0x0100)).toBe('JR 0x0107');
    expect(formatInstruction(info('JR e', [], 2, [['e', 1]]), [0x18, 0xFE], 0x0100)).toBe('JR 0x0100');
    expect(formatInstruction(info('DJNZ e', [], 2, [['e', 1]]), [0x10, 0xFD], 0x0000)).toBe(
      'DJNZ 0xFFFF',
    );
  });
});
