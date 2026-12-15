import { describe, expect, it } from 'vitest';
import {
  MAX_DATA_BYTES_PER_LINE,
  createAsm80Adapter,
  createSourceMap,
  disassemble,
  disassembleRange,
} from '../../src/assembler';
import type { DisassembledLine, SourceMapEntry } from '../../src/assembler';
import { Board, decodeInstruction } from '../../src/core';

/** 64KB のメモリ（初期値 0x00）に、アドレスごとのバイト列を置く。 */
function memoryWith(chunks: Record<number, readonly number[]> = {}) {
  const bytes = new Uint8Array(0x10000);
  for (const [address, values] of Object.entries(chunks)) {
    bytes.set(values, Number(address));
  }
  const reads: number[] = [];
  const peek = (address: number): number => {
    reads.push(address);
    return bytes[address]!;
  };
  return { bytes, peek, reads };
}

function one(address: number, values: readonly number[]): DisassembledLine {
  return disassemble(memoryWith({ [address]: values }).peek, address);
}

function texts(lines: readonly DisassembledLine[]): string[] {
  return lines.map(({ address, text }) => `${address.toString(16).toUpperCase().padStart(4, '0')} ${text}`);
}

function code(line: number, address: number, length: number): SourceMapEntry {
  return { line, address, length, kind: 'code' };
}

function data(line: number, address: number, length: number): SourceMapEntry {
  return { line, address, length, kind: 'data' };
}

// ---------------------------------------------------------------------------
// 1 命令
// ---------------------------------------------------------------------------

describe('disassemble: 書式', () => {
  it('即値なしの命令は、ニーモニックのまま', () => {
    expect(one(0x0000, [0x00])).toEqual({ address: 0x0000, bytes: [0x00], text: 'NOP', kind: 'instruction' });
    expect(one(0x1234, [0x41]).text).toBe('LD B,C');
    expect(one(0x0000, [0x76]).text).toBe('HALT');
    expect(one(0x0000, [0xE9]).text).toBe('JP (HL)');
    expect(one(0x0000, [0x08]).text).toBe("EX AF,AF'");
    expect(one(0x0000, [0xFF]).text).toBe('RST 0x38');
    expect(one(0x0000, [0xC7]).text).toBe('RST 0x00');
  });

  it('8bit の即値は 0x と 2 桁の大文字の 16 進', () => {
    expect(one(0x0000, [0x06, 0x12])).toEqual({
      address: 0x0000,
      bytes: [0x06, 0x12],
      text: 'LD B,0x12',
      kind: 'instruction',
    });
    expect(one(0x0000, [0x3E, 0x00]).text).toBe('LD A,0x00');
    expect(one(0x0000, [0x3E, 0x0A]).text).toBe('LD A,0x0A');
    expect(one(0x0000, [0x3E, 0xFF]).text).toBe('LD A,0xFF');
    expect(one(0x0000, [0x36, 0xAB]).text).toBe('LD (HL),0xAB');
    expect(one(0x0000, [0xFE, 0x03]).text).toBe('CP 0x03');
    expect(one(0x0000, [0xD3, 0x10]).text).toBe('OUT (0x10),A');
    expect(one(0x0000, [0xDB, 0x01]).text).toBe('IN A,(0x01)');
  });

  it('16bit の即値はリトルエンディアンで読み、4 桁にする', () => {
    expect(one(0x0000, [0x21, 0x34, 0x12])).toEqual({
      address: 0x0000,
      bytes: [0x21, 0x34, 0x12],
      text: 'LD HL,0x1234',
      kind: 'instruction',
    });
    expect(one(0x0000, [0x01, 0x00, 0x00]).text).toBe('LD BC,0x0000');
    expect(one(0x0000, [0x31, 0xFF, 0xFF]).text).toBe('LD SP,0xFFFF');
    expect(one(0x0000, [0x11, 0x0B, 0x00]).text).toBe('LD DE,0x000B');
    expect(one(0x0000, [0xC3, 0xCD, 0xAB]).text).toBe('JP 0xABCD');
    expect(one(0x0000, [0xC2, 0x00, 0x80]).text).toBe('JP NZ,0x8000');
    expect(one(0x0000, [0xCD, 0x10, 0x00]).text).toBe('CALL 0x0010');
    expect(one(0x0000, [0x22, 0x00, 0x40]).text).toBe('LD (0x4000),HL');
    expect(one(0x0000, [0x3A, 0xFF, 0x7F]).text).toBe('LD A,(0x7FFF)');
  });

  it('レジスタ名の E や DE を、変位の記号 e と取り違えない', () => {
    expect(one(0x0000, [0x1E, 0x12]).text).toBe('LD E,0x12');
    expect(one(0x0000, [0x11, 0x34, 0x12]).text).toBe('LD DE,0x1234');
    expect(one(0x0000, [0x5B]).text).toBe('LD E,E');
    expect(one(0x0000, [0xEB]).text).toBe('EX DE,HL');
    expect(one(0x0000, [0xEA, 0x34, 0x12]).text).toBe('JP PE,0x1234');
  });
});

describe('disassemble: 相対ジャンプ', () => {
  it('飛び先の絶対アドレスにする（基準は次の命令のアドレス）', () => {
    expect(one(0x0000, [0x18, 0x00]).text).toBe('JR 0x0002');
    expect(one(0x0000, [0x18, 0x05]).text).toBe('JR 0x0007');
    expect(one(0x0100, [0x18, 0x7F]).text).toBe('JR 0x0181');
    expect(one(0x0100, [0x20, 0x10]).text).toBe('JR NZ,0x0112');
    expect(one(0x0100, [0x38, 0x01]).text).toBe('JR C,0x0103');
    expect(one(0x0100, [0x10, 0x02]).text).toBe('DJNZ 0x0104');
  });

  it('0x80 以上の変位は負（後方）', () => {
    expect(one(0x0100, [0x18, 0xFE]).text).toBe('JR 0x0100'); // 自分自身
    expect(one(0x0100, [0x18, 0xFF]).text).toBe('JR 0x0101');
    expect(one(0x0100, [0x18, 0x80]).text).toBe('JR 0x0082'); // -128
    expect(one(0x0100, [0x10, 0xFD]).text).toBe('DJNZ 0x00FF');
    expect(one(0x000D, [0x18, 0xF7]).text).toBe('JR 0x0006');
  });

  it('飛び先は 16bit で回り込む', () => {
    expect(one(0x0000, [0x18, 0x80]).text).toBe('JR 0xFF82');
    expect(one(0xFFF0, [0x18, 0x7F]).text).toBe('JR 0x0071');
    expect(one(0xFFFE, [0x18, 0x00]).text).toBe('JR 0x0000');
  });

  it('バイト列は変位のまま返す', () => {
    expect(one(0x0100, [0x18, 0xFE]).bytes).toEqual([0x18, 0xFE]);
  });
});

describe('disassemble: CB の命令（CB xx）', () => {
  it('2 バイトの命令として読む（その先のバイトは読まない）', () => {
    expect(one(0x0200, [0xCB, 0x00, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xCB, 0x00],
      text: 'RLC B',
      kind: 'instruction',
    });
  });

  it('ローテート・シフト、BIT / RES / SET の書式', () => {
    expect(one(0x0000, [0xCB, 0x0E]).text).toBe('RRC (HL)');
    expect(one(0x0000, [0xCB, 0x17]).text).toBe('RL A');
    expect(one(0x0000, [0xCB, 0x2A]).text).toBe('SRA D');
    expect(one(0x0000, [0xCB, 0x36]).text).toBe('SLL (HL)');
    expect(one(0x0000, [0xCB, 0x3F]).text).toBe('SRL A');
    expect(one(0x0000, [0xCB, 0x7E]).text).toBe('BIT 7,(HL)');
    expect(one(0x0000, [0xCB, 0x40]).text).toBe('BIT 0,B');
    expect(one(0x0000, [0xCB, 0x86]).text).toBe('RES 0,(HL)');
    expect(one(0x0000, [0xCB, 0xFF]).text).toBe('SET 7,A');
  });

  it('レジスタ名の D や E を、変位の記号 d・e と取り違えない（ビットの番号も即値ではない）', () => {
    expect(one(0x0000, [0xCB, 0x9B, 0x12])).toMatchObject({ bytes: [0xCB, 0x9B], text: 'RES 3,E' });
    expect(one(0x0000, [0xCB, 0xD2, 0x12])).toMatchObject({ bytes: [0xCB, 0xD2], text: 'SET 2,D' });
    expect(one(0x0000, [0xCB, 0x23, 0x12])).toMatchObject({ bytes: [0xCB, 0x23], text: 'SLA E' });
  });

  it('0xFFFF に CB があれば、続きを 0x0000 から読む。範囲で読むときは、命令とみなさず DB にする', () => {
    const memory = memoryWith({ 0xFFFF: [0xCB], 0x0000: [0x00] });
    expect(disassemble(memory.peek, 0xFFFF)).toEqual({
      address: 0xFFFF,
      bytes: [0xCB, 0x00],
      text: 'RLC B',
      kind: 'instruction',
    });
    expect(disassembleRange(memory.peek, 0xFFFF, 0x10000)).toEqual([
      { address: 0xFFFF, bytes: [0xCB], text: 'DB 0xCB', kind: 'data' },
    ]);
  });
});

describe('disassemble: ED の命令（ED xx）', () => {
  it('即値の無い命令は 2 バイト（その先のバイトは読まない）', () => {
    expect(one(0x0200, [0xED, 0xB0, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xED, 0xB0],
      text: 'LDIR',
      kind: 'instruction',
    });
  });

  it('nn を持つ命令は 4 バイト。nn はリトルエンディアンで読み、16 進 4 桁で書く', () => {
    expect(one(0x0200, [0xED, 0x43, 0x34, 0x12, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xED, 0x43, 0x34, 0x12],
      text: 'LD (0x1234),BC',
      kind: 'instruction',
    });
    expect(one(0x0000, [0xED, 0x7B, 0xCD, 0xAB]).text).toBe('LD SP,(0xABCD)');
    expect(one(0x0000, [0xED, 0x5B, 0x05, 0x00]).text).toBe('LD DE,(0x0005)');
    expect(one(0x0000, [0xED, 0x73, 0xFF, 0xFF]).text).toBe('LD (0xFFFF),SP');
  });

  it('入出力、16bit の演算、NEG、桁のローテート、ブロック命令の書式', () => {
    expect(one(0x0000, [0xED, 0x40]).text).toBe('IN B,(C)');
    expect(one(0x0000, [0xED, 0x78]).text).toBe('IN A,(C)');
    expect(one(0x0000, [0xED, 0x41]).text).toBe('OUT (C),B');
    expect(one(0x0000, [0xED, 0x69]).text).toBe('OUT (C),L');
    expect(one(0x0000, [0xED, 0x4A]).text).toBe('ADC HL,BC');
    expect(one(0x0000, [0xED, 0x72]).text).toBe('SBC HL,SP');
    expect(one(0x0000, [0xED, 0x44]).text).toBe('NEG');
    expect(one(0x0000, [0xED, 0x67]).text).toBe('RRD');
    expect(one(0x0000, [0xED, 0x6F]).text).toBe('RLD');
    expect(one(0x0000, [0xED, 0xA0]).text).toBe('LDI');
    expect(one(0x0000, [0xED, 0xB9]).text).toBe('CPDR');
    expect(one(0x0000, [0xED, 0xB3]).text).toBe('OTIR');
    expect(one(0x0000, [0xED, 0xAB]).text).toBe('OUTD');
  });

  it('ポートの (C) を、条件やレジスタの C、即値と取り違えない', () => {
    expect(one(0x0000, [0xED, 0x48, 0x12])).toMatchObject({ bytes: [0xED, 0x48], text: 'IN C,(C)' });
    expect(one(0x0000, [0xED, 0x49, 0x12])).toMatchObject({ bytes: [0xED, 0x49], text: 'OUT (C),C' });
    expect(one(0x0000, [0xED, 0x50, 0x12])).toMatchObject({ bytes: [0xED, 0x50], text: 'IN D,(C)' });
    expect(one(0x0000, [0xED, 0x59, 0x12])).toMatchObject({ bytes: [0xED, 0x59], text: 'OUT (C),E' });
  });

  it('HL の長い形（ED 63 / ED 6B）は、短い形（22 / 2A）と同じ表記になる', () => {
    expect(one(0x0000, [0xED, 0x63, 0x34, 0x12])).toMatchObject({
      bytes: [0xED, 0x63, 0x34, 0x12],
      text: 'LD (0x1234),HL',
    });
    expect(one(0x0000, [0x22, 0x34, 0x12]).text).toBe('LD (0x1234),HL');
    expect(one(0x0000, [0xED, 0x6B, 0x34, 0x12])).toMatchObject({
      bytes: [0xED, 0x6B, 0x34, 0x12],
      text: 'LD HL,(0x1234)',
    });
    expect(one(0x0000, [0x2A, 0x34, 0x12]).text).toBe('LD HL,(0x1234)');
  });

  it('割り込みまわりの命令の書式（IM n、RETI / RETN、I・R との転送）', () => {
    expect(one(0x0200, [0xED, 0x46, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xED, 0x46],
      text: 'IM 0',
      kind: 'instruction',
    });
    expect(one(0x0000, [0xED, 0x56]).text).toBe('IM 1');
    expect(one(0x0000, [0xED, 0x5E]).text).toBe('IM 2');
    expect(one(0x0000, [0xED, 0x4D, 0x99])).toMatchObject({ bytes: [0xED, 0x4D], text: 'RETI' });
    expect(one(0x0000, [0xED, 0x45]).text).toBe('RETN');
    expect(one(0x0000, [0xED, 0x47]).text).toBe('LD I,A');
    expect(one(0x0000, [0xED, 0x4F]).text).toBe('LD R,A');
    expect(one(0x0000, [0xED, 0x57]).text).toBe('LD A,I');
    expect(one(0x0000, [0xED, 0x5F]).text).toBe('LD A,R');
  });

  it('ED の先に命令が無ければ、2 バイトを 1 行の DB にする（ED 00、非公開の ED 70、RETN の写しの ED 55）', () => {
    expect(one(0x0200, [0xED, 0x00, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xED, 0x00],
      text: 'DB 0xED,0x00',
      kind: 'unimplemented',
    });
    expect(one(0x0000, [0xED, 0x70]).text).toBe('DB 0xED,0x70');
    expect(one(0x0000, [0xED, 0x55]).text).toBe('DB 0xED,0x55');
  });

  it('命令が 0xFFFF をまたげば、続きを 0x0000 から読む。範囲で読むときは、命令とみなさず DB にする', () => {
    const memory = memoryWith({ 0xFFFE: [0xED, 0x4B], 0x0000: [0x34, 0x12] });
    expect(disassemble(memory.peek, 0xFFFE)).toEqual({
      address: 0xFFFE,
      bytes: [0xED, 0x4B, 0x34, 0x12],
      text: 'LD BC,(0x1234)',
      kind: 'instruction',
    });
    expect(disassembleRange(memory.peek, 0xFFFE, 0x10000)).toEqual([
      { address: 0xFFFE, bytes: [0xED, 0x4B], text: 'DB 0xED,0x4B', kind: 'data' },
    ]);
  });
});

describe('disassemble: IX / IY の命令（DD xx / FD xx、DD CB d xx / FD CB d xx）', () => {
  it('変位を持つ命令は 3 バイト。変位は符号付きで、16 進 2 桁の大きさに符号を付けて書く', () => {
    expect(one(0x0200, [0xDD, 0x7E, 0x05, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xDD, 0x7E, 0x05],
      text: 'LD A,(IX+0x05)',
      kind: 'instruction',
    });
    expect(one(0x0000, [0xFD, 0x70, 0xFD]).text).toBe('LD (IY-0x03),B');
    expect(one(0x0000, [0xDD, 0x86, 0x00]).text).toBe('ADD A,(IX+0x00)');
    expect(one(0x0000, [0xDD, 0x96, 0x7F]).text).toBe('SUB (IX+0x7F)');
    expect(one(0x0000, [0xFD, 0xBE, 0x80]).text).toBe('CP (IY-0x80)');
    expect(one(0x0000, [0xFD, 0x34, 0xFF]).text).toBe('INC (IY-0x01)');
    expect(one(0x0000, [0xDD, 0x35, 0x81]).text).toBe('DEC (IX-0x7F)');
  });

  it('LD (IX+d),n は 4 バイト。変位が先、即値が後', () => {
    expect(one(0x0200, [0xDD, 0x36, 0x05, 0x12, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xDD, 0x36, 0x05, 0x12],
      text: 'LD (IX+0x05),0x12',
      kind: 'instruction',
    });
    expect(one(0x0000, [0xFD, 0x36, 0xFD, 0x80]).text).toBe('LD (IY-0x03),0x80');
    // 変位と即値が同じ値でも、取り違えない
    expect(one(0x0000, [0xFD, 0x36, 0x80, 0x80]).text).toBe('LD (IY-0x80),0x80');
  });

  it('16bit の転送・演算・スタック・交換・ジャンプの書式', () => {
    expect(one(0x0200, [0xDD, 0x21, 0x34, 0x12, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xDD, 0x21, 0x34, 0x12],
      text: 'LD IX,0x1234',
      kind: 'instruction',
    });
    expect(one(0x0000, [0xFD, 0x2A, 0xCD, 0xAB]).text).toBe('LD IY,(0xABCD)');
    expect(one(0x0000, [0xDD, 0x22, 0x05, 0x00]).text).toBe('LD (0x0005),IX');
    expect(one(0x0000, [0xDD, 0xF9, 0x99])).toMatchObject({ bytes: [0xDD, 0xF9], text: 'LD SP,IX' });
    expect(one(0x0000, [0xDD, 0x09]).text).toBe('ADD IX,BC');
    expect(one(0x0000, [0xDD, 0x29]).text).toBe('ADD IX,IX');
    expect(one(0x0000, [0xFD, 0x29]).text).toBe('ADD IY,IY');
    expect(one(0x0000, [0xFD, 0x39]).text).toBe('ADD IY,SP');
    expect(one(0x0000, [0xDD, 0x23]).text).toBe('INC IX');
    expect(one(0x0000, [0xFD, 0x2B]).text).toBe('DEC IY');
    expect(one(0x0000, [0xDD, 0xE5]).text).toBe('PUSH IX');
    expect(one(0x0000, [0xFD, 0xE1]).text).toBe('POP IY');
    expect(one(0x0000, [0xDD, 0xE3]).text).toBe('EX (SP),IX');
    expect(one(0x0000, [0xFD, 0xE9, 0x05])).toMatchObject({ bytes: [0xFD, 0xE9], text: 'JP (IY)' });
  });

  it('マニュアルに無い IXH / IXL / IYH / IYL の命令の書式', () => {
    expect(one(0x0000, [0xDD, 0x26, 0x12, 0x99])).toMatchObject({ bytes: [0xDD, 0x26, 0x12], text: 'LD IXH,0x12' });
    expect(one(0x0000, [0xFD, 0x2E, 0xFF]).text).toBe('LD IYL,0xFF');
    expect(one(0x0000, [0xDD, 0x44, 0x99])).toMatchObject({ bytes: [0xDD, 0x44], text: 'LD B,IXH' });
    expect(one(0x0000, [0xFD, 0x6F]).text).toBe('LD IYL,A');
    expect(one(0x0000, [0xDD, 0x65]).text).toBe('LD IXH,IXL');
    expect(one(0x0000, [0xDD, 0x84]).text).toBe('ADD A,IXH');
    expect(one(0x0000, [0xFD, 0xBD]).text).toBe('CP IYL');
    expect(one(0x0000, [0xDD, 0x24]).text).toBe('INC IXH');
    expect(one(0x0000, [0xFD, 0x2D]).text).toBe('DEC IYL');
  });

  it('(IX+d) を使う命令の H / L は、そのまま H / L と書く（IXH / IXL にしない）', () => {
    expect(one(0x0000, [0xDD, 0x66, 0x01]).text).toBe('LD H,(IX+0x01)');
    expect(one(0x0000, [0xDD, 0x6E, 0x01]).text).toBe('LD L,(IX+0x01)');
    expect(one(0x0000, [0xFD, 0x74, 0x01]).text).toBe('LD (IY+0x01),H');
    expect(one(0x0000, [0xFD, 0x75, 0x01]).text).toBe('LD (IY+0x01),L');
  });

  it('レジスタ名の D や DE を、変位の記号 d と取り違えない', () => {
    expect(one(0x0000, [0xDD, 0x56, 0x05]).text).toBe('LD D,(IX+0x05)');
    expect(one(0x0000, [0xDD, 0x72, 0xFB]).text).toBe('LD (IX-0x05),D');
    expect(one(0x0000, [0xDD, 0x19, 0x05])).toMatchObject({ bytes: [0xDD, 0x19], text: 'ADD IX,DE' });
    expect(one(0x0000, [0xDD, 0x54, 0x05])).toMatchObject({ bytes: [0xDD, 0x54], text: 'LD D,IXH' });
  });

  it('H も L も使わない LD r,r\'（DD 41 など）は、プレフィックスなしと同じ表記で、2 バイト', () => {
    expect(one(0x0200, [0xDD, 0x41, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xDD, 0x41],
      text: 'LD B,C',
      kind: 'instruction',
    });
    expect(one(0x0000, [0xFD, 0x7A]).text).toBe('LD A,D');
  });

  it('DD CB d xx / FD CB d xx は 4 バイト。変位は 3 バイト目、オペコードは 4 バイト目', () => {
    expect(one(0x0200, [0xDD, 0xCB, 0x01, 0x06, 0x99])).toEqual({
      address: 0x0200,
      bytes: [0xDD, 0xCB, 0x01, 0x06],
      text: 'RLC (IX+0x01)',
      kind: 'instruction',
    });
    expect(one(0x0000, [0xFD, 0xCB, 0xFF, 0x7E]).text).toBe('BIT 7,(IY-0x01)');
    expect(one(0x0000, [0xDD, 0xCB, 0x7F, 0x86]).text).toBe('RES 0,(IX+0x7F)');
    expect(one(0x0000, [0xFD, 0xCB, 0x80, 0xDE]).text).toBe('SET 3,(IY-0x80)');
    expect(one(0x0000, [0xDD, 0xCB, 0x00, 0x36]).text).toBe('SLL (IX+0x00)');
    expect(one(0x0000, [0xDD, 0xCB, 0x02, 0x3E]).text).toBe('SRL (IX+0x02)');
    // 変位が、命令のオペコードに見える値（06 = RLC (HL)、CB）でも、変位として読む
    expect(one(0x0000, [0xDD, 0xCB, 0x06, 0x46]).text).toBe('BIT 0,(IX+0x06)');
    expect(one(0x0000, [0xFD, 0xCB, 0xCB, 0x16]).text).toBe('RL (IY-0x35)');
  });

  it('命令が 0xFFFF をまたげば、続きを 0x0000 から読む。範囲で読むときは、命令とみなさず DB にする', () => {
    const indexed = memoryWith({ 0xFFFF: [0xDD], 0x0000: [0x36, 0x05, 0x12] });
    expect(disassemble(indexed.peek, 0xFFFF)).toEqual({
      address: 0xFFFF,
      bytes: [0xDD, 0x36, 0x05, 0x12],
      text: 'LD (IX+0x05),0x12',
      kind: 'instruction',
    });
    expect(disassembleRange(indexed.peek, 0xFFFF, 0x10000)).toEqual([
      { address: 0xFFFF, bytes: [0xDD], text: 'DB 0xDD', kind: 'data' },
    ]);

    const bit = memoryWith({ 0xFFFD: [0xFD, 0xCB, 0xFE], 0x0000: [0xC6] });
    expect(disassemble(bit.peek, 0xFFFD)).toEqual({
      address: 0xFFFD,
      bytes: [0xFD, 0xCB, 0xFE, 0xC6],
      text: 'SET 0,(IY-0x02)',
      kind: 'instruction',
    });
    expect(disassembleRange(bit.peek, 0xFFFD, 0x10000)).toEqual([
      { address: 0xFFFD, bytes: [0xFD, 0xCB, 0xFE], text: 'DB 0xFD,0xCB,0xFE', kind: 'data' },
    ]);
  });

  it('プレフィックスが続く並び（DD DD、DD FD、DD ED）は命令ではない。2 バイトを 1 行の DB にする', () => {
    for (const bytes of [
      [0xDD, 0xDD],
      [0xDD, 0xFD],
      [0xFD, 0xDD],
      [0xFD, 0xFD],
      [0xDD, 0xED],
      [0xFD, 0xED],
    ]) {
      expect(one(0x0000, [...bytes, 0x21, 0x34, 0x12])).toMatchObject({ bytes, kind: 'unimplemented' });
    }
  });

  it('HL を使わない命令にプレフィックスを付けた並び（DD 00、DD 3E、DD C3 など）と、DD 76 は命令ではない', () => {
    for (const opcode of [0x00, 0x01, 0x3E, 0x76, 0xC3, 0xCD, 0xEB, 0xD9]) {
      expect(one(0x0000, [0xDD, opcode, 0x34, 0x12]), `${opcode}`).toMatchObject({
        bytes: [0xDD, opcode],
        kind: 'unimplemented',
      });
      expect(one(0x0000, [0xFD, opcode, 0x34, 0x12]).kind, `${opcode}`).toBe('unimplemented');
    }
  });
});

describe('disassemble: 未実装のオペコード', () => {
  it('プレフィックスなしの 1 バイトに、未実装のものは無い（プレフィックスの 4 つ以外は、すべて命令）', () => {
    for (let opcode = 0; opcode <= 0xFF; opcode++) {
      if ([0xCB, 0xDD, 0xED, 0xFD].includes(opcode)) {
        continue;
      }
      expect(one(0x0200, [opcode, 0x7E, 0x05]).kind, `opcode ${opcode}`).toBe('instruction');
    }
    expect(one(0x0200, [0xF3, 0x7E, 0x05])).toEqual({
      address: 0x0200,
      bytes: [0xF3],
      text: 'DI',
      kind: 'instruction',
    });
    expect(one(0x0200, [0xFB, 0x7E, 0x05]).text).toBe('EI');
  });

  it.each([0xDD, 0xED, 0xFD])(
    'プレフィックス 0x%s の先が未実装なら、次のバイトまでの 2 バイトを 1 行の DB にする',
    (prefix) => {
      // DD 00 / FD 00 は、読み替えの起きない命令（NOP）にプレフィックスが付いた並び
      const line = one(0x0200, [prefix, 0x00, 0x05]);
      expect(line).toEqual({
        address: 0x0200,
        bytes: [prefix, 0x00],
        text: `DB 0x${prefix.toString(16).toUpperCase()},0x00`,
        kind: 'unimplemented',
      });
    },
  );

  it.each([0xDD, 0xFD])(
    '0x%s CB d xx の先が未実装なら、4 バイトを 1 行の DB にする',
    (prefix) => {
      // 最後のバイトが 00: 結果をレジスタにも入れる形（RLC (IX+d),B）。マニュアルに無く、実装しない
      const line = one(0x0200, [prefix, 0xCB, 0x05, 0x00, 0x99]);
      expect(line).toEqual({
        address: 0x0200,
        bytes: [prefix, 0xCB, 0x05, 0x00],
        text: `DB 0x${prefix.toString(16).toUpperCase()},0xCB,0x05,0x00`,
        kind: 'unimplemented',
      });
    },
  );

  it('未実装の並びが 0xFFFF をまたぐなら、続きを 0x0000 から読む', () => {
    const memory = memoryWith({ 0xFFFE: [0xDD, 0xCB], 0x0000: [0x05, 0x00] });
    expect(disassemble(memory.peek, 0xFFFE)).toEqual({
      address: 0xFFFE,
      bytes: [0xDD, 0xCB, 0x05, 0x00],
      text: 'DB 0xDD,0xCB,0x05,0x00',
      kind: 'unimplemented',
    });
  });

  it('実装済みかどうかと長さは、CPU の命令の表（decodeInstruction）と一致する', () => {
    for (let opcode = 0; opcode <= 0xFF; opcode++) {
      const memory = memoryWith({ 0x0000: [opcode, 0x01, 0x02, 0x03] });
      const line = disassemble(memory.peek, 0x0000);
      const { info, length } = decodeInstruction(memory.peek, 0x0000);
      expect(line.kind, `opcode ${opcode}`).toBe(info === undefined ? 'unimplemented' : 'instruction');
      expect(line.bytes.length, `opcode ${opcode}`).toBe(length);
    }
  });

  it('CPU がその場所で止まることと一致する', () => {
    const board = new Board();
    board.loadProgram({ entry: 0x4000, segments: [{ address: 0x4000, bytes: [0x00, 0xED, 0x00] }] });
    const peek = (address: number) => board.memory.peek(address);

    board.step();
    expect(disassemble(peek, board.cpu.pc).kind).toBe('unimplemented');
    expect(board.step().status).toBe('unimplemented');
    expect(board.cpu.pc).toBe(0x4001);
  });
});

describe('disassemble: メモリの読み方', () => {
  it('その命令のバイトだけを読む（先読みしない）', () => {
    for (const [values, expected] of [
      [[0x00], [0x0100]],
      [[0x3E, 0x01], [0x0100, 0x0101]],
      [[0xC3, 0x00, 0x00], [0x0100, 0x0101, 0x0102]],
      [[0xF3], [0x0100]],
      [[0xCB, 0x00], [0x0100, 0x0101]],
      [[0xED, 0x00], [0x0100, 0x0101]],
      [[0xDD, 0x00, 0x05], [0x0100, 0x0101]],
      [[0xDD, 0x7E, 0x05], [0x0100, 0x0101, 0x0102]],
      [[0xDD, 0x36, 0x05, 0x12], [0x0100, 0x0101, 0x0102, 0x0103]],
      [[0xFD, 0xE9, 0x05], [0x0100, 0x0101]],
      [[0xFD, 0xCB, 0x05, 0x06], [0x0100, 0x0101, 0x0102, 0x0103]],
      [[0xFD, 0xCB, 0x05, 0x00], [0x0100, 0x0101, 0x0102, 0x0103]],
    ] as const) {
      const memory = memoryWith({ 0x0100: values });
      disassemble(memory.peek, 0x0100);
      expect([...new Set(memory.reads)].sort((a, b) => a - b)).toEqual(expected);
    }
  });

  it('0xFFFF をまたぐ命令は、続きを 0x0000 から読む', () => {
    const jump = memoryWith({ 0xFFFF: [0xC3], 0x0000: [0x34, 0x12] });
    expect(disassemble(jump.peek, 0xFFFF)).toEqual({
      address: 0xFFFF,
      bytes: [0xC3, 0x34, 0x12],
      text: 'JP 0x1234',
      kind: 'instruction',
    });
    const load = memoryWith({ 0xFFFE: [0x21, 0xCD], 0x0000: [0xAB] });
    expect(disassemble(load.peek, 0xFFFE).text).toBe('LD HL,0xABCD');
    const relative = memoryWith({ 0xFFFF: [0x18], 0x0000: [0x02] });
    expect(disassemble(relative.peek, 0xFFFF).text).toBe('JR 0x0003');
    for (const memory of [jump, load, relative]) {
      expect(memory.reads.every((address) => address >= 0 && address <= 0xFFFF)).toBe(true);
    }
  });

  it('読み出しが 8bit を越える値を返しても、下位 8bit を使う', () => {
    const line = disassemble((address) => [0x13E, 0x1FF][address] ?? 0, 0x0000);
    expect(line).toEqual({ address: 0, bytes: [0x3E, 0xFF], text: 'LD A,0xFF', kind: 'instruction' });
  });

  it.each([-1, 0x10000, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'アドレス %d は例外になる（メモリを読まない）',
    (address) => {
      const memory = memoryWith();
      expect(() => disassemble(memory.peek, address)).toThrow(RangeError);
      expect(memory.reads).toEqual([]);
    },
  );
});

// ---------------------------------------------------------------------------
// 範囲（対応表なし）
// ---------------------------------------------------------------------------

describe('disassembleRange: 対応表なし', () => {
  const program = [0x3E, 0x01, 0x06, 0x02, 0x80, 0x76];

  it('先頭から順に解読する', () => {
    const { peek } = memoryWith({ 0x0100: program });
    expect(disassembleRange(peek, 0x0100, 0x0106)).toEqual([
      { address: 0x0100, bytes: [0x3E, 0x01], text: 'LD A,0x01', kind: 'instruction' },
      { address: 0x0102, bytes: [0x06, 0x02], text: 'LD B,0x02', kind: 'instruction' },
      { address: 0x0104, bytes: [0x80], text: 'ADD A,B', kind: 'instruction' },
      { address: 0x0105, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('1 行ずつ disassemble したものと同じ', () => {
    const { peek } = memoryWith({ 0x0100: program });
    const lines = disassembleRange(peek, 0x0100, 0x0106);
    for (const line of lines) {
      expect(line).toEqual(disassemble(peek, line.address));
    }
  });

  it('end より前から始まる行だけを返し、最後の行は end を越えてよい（途中で切らない）', () => {
    const { peek } = memoryWith({ 0x0100: program });
    expect(texts(disassembleRange(peek, 0x0100, 0x0101))).toEqual(['0100 LD A,0x01']);
    expect(texts(disassembleRange(peek, 0x0100, 0x0102))).toEqual(['0100 LD A,0x01']);
    expect(texts(disassembleRange(peek, 0x0100, 0x0103))).toEqual(['0100 LD A,0x01', '0102 LD B,0x02']);
  });

  it('命令の途中から始めると、ずれた解読になる（対応表も PC も無ければ防げない）', () => {
    const { peek } = memoryWith({ 0x0100: program });
    // 0x0101 の 01 06 02 を LD BC,nn として読む
    expect(texts(disassembleRange(peek, 0x0101, 0x0106))).toEqual([
      '0101 LD BC,0x0206',
      '0104 ADD A,B',
      '0105 HALT',
    ]);
  });

  it('未実装の並びは 1 行の DB にして、その次のバイトから続ける', () => {
    const { peek } = memoryWith({ 0x0000: [0x00, 0xED, 0x00, 0xDD, 0x10, 0x76] });
    expect(disassembleRange(peek, 0x0000, 0x0006).map(({ text, kind }) => [text, kind])).toEqual([
      ['NOP', 'instruction'],
      ['DB 0xED,0x00', 'unimplemented'],
      ['DB 0xDD,0x10', 'unimplemented'],
      ['HALT', 'instruction'],
    ]);
  });

  it('未実装の並びが次の切れ目（PC）をまたぐなら、切れ目までの半端なバイトをデータにする', () => {
    // DD CB 00 00（未実装の並び）の途中（3 バイト目）に PC がある
    const { peek } = memoryWith({ 0x0000: [0xDD, 0xCB, 0x00, 0x00, 0x76] });
    expect(disassembleRange(peek, 0x0000, 0x0005, { pc: 0x0002 })).toEqual([
      { address: 0, bytes: [0xDD, 0xCB], text: 'DB 0xDD,0xCB', kind: 'data' },
      { address: 2, bytes: [0x00], text: 'NOP', kind: 'instruction' },
      { address: 3, bytes: [0x00], text: 'NOP', kind: 'instruction' },
      { address: 4, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('アドレス空間の終わりをまたぐ命令は、命令とみなさず DB にする', () => {
    const { peek } = memoryWith({ 0xFFFD: [0x00, 0x3E, 0xC3], 0x0000: [0x34, 0x12] });
    // 0xFFFE の LD A,n は収まる。次は 0x10000 なので、0xFFFF の C3 は読まれない
    expect(texts(disassembleRange(peek, 0xFFFD, 0x10000))).toEqual(['FFFD NOP', 'FFFE LD A,0xC3']);

    const tail = memoryWith({ 0xFFFE: [0x00, 0xC3], 0x0000: [0x34, 0x12] });
    expect(disassembleRange(tail.peek, 0xFFFE, 0x10000)).toEqual([
      { address: 0xFFFE, bytes: [0x00], text: 'NOP', kind: 'instruction' },
      { address: 0xFFFF, bytes: [0xC3], text: 'DB 0xC3', kind: 'data' },
    ]);
  });

  it('全域（0x0000〜0xFFFF）を一度に解読できる', () => {
    const { peek } = memoryWith({ 0x8000: [0xC3, 0x00, 0x80] });
    const lines = disassembleRange(peek, 0x0000, 0x10000);
    // 3 バイト命令が 1 つあるので、65536 - 2 行
    expect(lines).toHaveLength(0x10000 - 2);
    expect(lines[0x8000]).toMatchObject({ address: 0x8000, text: 'JP 0x8000' });
    expect(lines.at(-1)).toMatchObject({ address: 0xFFFF, text: 'NOP' });
  });

  it.each<{ name: string; start: number; end: number; pc?: number }>([
    { name: 'start が負', start: -1, end: 10 },
    { name: 'start が 0x10000', start: 0x10000, end: 0x10001 },
    { name: 'start が整数でない', start: 0.5, end: 10 },
    { name: 'end が start と同じ', start: 10, end: 10 },
    { name: 'end が start より小さい', start: 10, end: 9 },
    { name: 'end が 0x10000 を越える', start: 0, end: 0x10001 },
    { name: 'end が整数でない', start: 0, end: 1.5 },
    { name: 'end が NaN', start: 0, end: Number.NaN },
    { name: 'pc が負', start: 0, end: 10, pc: -1 },
    { name: 'pc が 0x10000', start: 0, end: 10, pc: 0x10000 },
    { name: 'pc が整数でない', start: 0, end: 10, pc: 2.5 },
  ])('$name なら例外になる（メモリを読まない）', ({ start, end, pc }) => {
    const memory = memoryWith();
    expect(() => disassembleRange(memory.peek, start, end, { pc })).toThrow(RangeError);
    expect(memory.reads).toEqual([]);
  });
});

describe('disassembleRange: PC', () => {
  const program = [0x3E, 0x01, 0x06, 0x02, 0x80, 0x76];

  it('PC が切れ目に乗っていれば、結果は変わらない', () => {
    const { peek } = memoryWith({ 0x0100: program });
    const plain = disassembleRange(peek, 0x0100, 0x0106);
    for (const pc of [0x0100, 0x0102, 0x0104, 0x0105]) {
      expect(disassembleRange(peek, 0x0100, 0x0106, { pc })).toEqual(plain);
    }
  });

  it('ずれた解読が PC をまたぐ場合は、PC の手前を DB にして、PC から解読し直す', () => {
    const { peek } = memoryWith({ 0x0100: program });
    // 0x0101 から読むと LD BC,nn（3 バイト）が PC = 0x0102 をまたぐ
    expect(disassembleRange(peek, 0x0101, 0x0106, { pc: 0x0102 })).toEqual([
      { address: 0x0101, bytes: [0x01], text: 'DB 0x01', kind: 'data' },
      { address: 0x0102, bytes: [0x06, 0x02], text: 'LD B,0x02', kind: 'instruction' },
      { address: 0x0104, bytes: [0x80], text: 'ADD A,B', kind: 'instruction' },
      { address: 0x0105, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('PC の手前の半端が 2 バイトのこともある', () => {
    const { peek } = memoryWith({ 0x0000: [0xC3, 0x21, 0x76] });
    expect(texts(disassembleRange(peek, 0x0000, 0x0003, { pc: 0x0002 }))).toEqual([
      '0000 DB 0xC3,0x21',
      '0002 HALT',
    ]);
  });

  it('範囲の外の PC は影響しない', () => {
    const { peek } = memoryWith({ 0x0100: program });
    const plain = disassembleRange(peek, 0x0100, 0x0106);
    for (const pc of [0x0000, 0x00FF, 0x0106, 0xFFFF]) {
      expect(disassembleRange(peek, 0x0100, 0x0106, { pc })).toEqual(plain);
    }
  });

  it('PC がアドレス空間の最後にあれば、0x0000 へ回り込む命令として見せる', () => {
    const { peek } = memoryWith({ 0xFFFE: [0x00, 0xC3], 0x0000: [0x34, 0x12] });
    expect(disassembleRange(peek, 0xFFFE, 0x10000, { pc: 0xFFFF })).toEqual([
      { address: 0xFFFE, bytes: [0x00], text: 'NOP', kind: 'instruction' },
      { address: 0xFFFF, bytes: [0xC3, 0x34, 0x12], text: 'JP 0x1234', kind: 'instruction' },
    ]);
  });

  it('PC にある未実装の並びは、CPU が見るバイト列の DB（未実装）', () => {
    const { peek } = memoryWith({ 0x0000: [0x00, 0xDD, 0x00, 0x05] });
    expect(disassembleRange(peek, 0x0000, 0x0002, { pc: 0x0001 })[1]).toEqual({
      address: 0x0001,
      bytes: [0xDD, 0x00],
      text: 'DB 0xDD,0x00',
      kind: 'unimplemented',
    });
  });
});

// ---------------------------------------------------------------------------
// 範囲（対応表あり）
// ---------------------------------------------------------------------------

describe('disassembleRange: 対応表の切れ目に従う', () => {
  it('命令の行は命令として、データの行は DB として表示する', () => {
    // 0000: LD A,(0x0005) / HALT / DB 0xC3,0x00,0x10 / LD A,0x01 / HALT
    const { peek } = memoryWith({ 0x0000: [0x3A, 0x05, 0x00, 0x76, 0xC3, 0x00, 0x10, 0x3E, 0x01, 0x76] });
    const sourceMap = createSourceMap([
      code(1, 0x0000, 3),
      code(2, 0x0003, 1),
      data(3, 0x0004, 3),
      code(4, 0x0007, 2),
      code(5, 0x0009, 1),
    ]);

    expect(disassembleRange(peek, 0x0000, 0x000A, { sourceMap })).toEqual([
      { address: 0x0000, bytes: [0x3A, 0x05, 0x00], text: 'LD A,(0x0005)', kind: 'instruction' },
      { address: 0x0003, bytes: [0x76], text: 'HALT', kind: 'instruction' },
      { address: 0x0004, bytes: [0xC3, 0x00, 0x10], text: 'DB 0xC3,0x00,0x10', kind: 'data' },
      { address: 0x0007, bytes: [0x3E, 0x01], text: 'LD A,0x01', kind: 'instruction' },
      { address: 0x0009, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
    // 対応表が無いと、データを JP として読んでしまう
    expect(texts(disassembleRange(peek, 0x0004, 0x000A))[0]).toBe('0004 JP 0x1000');
  });

  it(`長いデータは、1 行 ${MAX_DATA_BYTES_PER_LINE} バイトまでに分ける`, () => {
    const values = Array.from({ length: 19 }, (_, index) => index + 1);
    const { peek } = memoryWith({ 0x0100: values });
    const sourceMap = createSourceMap([data(1, 0x0100, 19)]);

    const lines = disassembleRange(peek, 0x0100, 0x0113, { sourceMap });

    expect(lines.map(({ address, bytes }) => [address, bytes.length])).toEqual([
      [0x0100, 8],
      [0x0108, 8],
      [0x0110, 3],
    ]);
    expect(lines[0]!.text).toBe('DB 0x01,0x02,0x03,0x04,0x05,0x06,0x07,0x08');
    expect(lines[2]!.text).toBe('DB 0x11,0x12,0x13');
    expect(lines.every(({ kind }) => kind === 'data')).toBe(true);
    expect(lines.flatMap(({ bytes }) => bytes)).toEqual(values);
  });

  it(`ちょうど ${MAX_DATA_BYTES_PER_LINE} バイトのデータは 1 行、1 バイト多ければ 2 行`, () => {
    const { peek } = memoryWith();
    const exact = createSourceMap([data(1, 0, MAX_DATA_BYTES_PER_LINE)]);
    expect(disassembleRange(peek, 0, MAX_DATA_BYTES_PER_LINE, { sourceMap: exact })).toHaveLength(1);
    const over = createSourceMap([data(1, 0, MAX_DATA_BYTES_PER_LINE + 1)]);
    expect(
      disassembleRange(peek, 0, MAX_DATA_BYTES_PER_LINE + 1, { sourceMap: over }).map(
        ({ bytes }) => bytes.length,
      ),
    ).toEqual([MAX_DATA_BYTES_PER_LINE, 1]);
  });

  it('隣り合うデータの行は、つなげずに行ごとに分ける', () => {
    const { peek } = memoryWith({ 0x0000: [1, 2, 3, 4, 5] });
    const sourceMap = createSourceMap([data(1, 0, 2), data(2, 2, 3)]);
    expect(texts(disassembleRange(peek, 0, 5, { sourceMap }))).toEqual([
      '0000 DB 0x01,0x02',
      '0002 DB 0x03,0x04,0x05',
    ]);
  });

  it('対応表に無いアドレスは順に解読し、対応表の行の先頭をまたぐものは DB にする', () => {
    // 0x0FFD: NOP / 0x0FFE: 21 xx xx（LD HL,nn に見えるが、0x1000 から対応表の行が始まる）
    const { peek } = memoryWith({ 0x0FFD: [0x00, 0x21, 0x21], 0x1000: [0x3E, 0x01, 0x76] });
    const sourceMap = createSourceMap([code(1, 0x1000, 2), code(2, 0x1002, 1)]);

    expect(disassembleRange(peek, 0x0FFD, 0x1003, { sourceMap })).toEqual([
      { address: 0x0FFD, bytes: [0x00], text: 'NOP', kind: 'instruction' },
      { address: 0x0FFE, bytes: [0x21, 0x21], text: 'DB 0x21,0x21', kind: 'data' },
      { address: 0x1000, bytes: [0x3E, 0x01], text: 'LD A,0x01', kind: 'instruction' },
      { address: 0x1002, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('対応表に無いアドレスの命令が、対応表の行の手前にちょうど収まれば命令のまま', () => {
    const { peek } = memoryWith({ 0x0FFD: [0x21, 0x34, 0x12], 0x1000: [0x76] });
    const sourceMap = createSourceMap([code(1, 0x1000, 1)]);
    expect(texts(disassembleRange(peek, 0x0FFD, 0x1001, { sourceMap }))).toEqual([
      '0FFD LD HL,0x1234',
      '1000 HALT',
    ]);
  });

  it('行と行のすき間（対応表に無い場所）は、順に解読する', () => {
    const { peek } = memoryWith({ 0x0000: [0x76], 0x0001: [0x3E, 0x07], 0x0003: [0x01, 0x02] });
    const sourceMap = createSourceMap([code(1, 0x0000, 1), data(5, 0x0003, 2)]);
    expect(texts(disassembleRange(peek, 0x0000, 0x0005, { sourceMap }))).toEqual([
      '0000 HALT',
      '0001 LD A,0x07',
      '0003 DB 0x01,0x02',
    ]);
  });

  it('行の途中から始めた場合、その行の残りは DB にする', () => {
    const { peek } = memoryWith({ 0x0000: [0x31, 0x00, 0x80, 0x76] });
    const sourceMap = createSourceMap([code(1, 0x0000, 3), code(2, 0x0003, 1)]);
    expect(disassembleRange(peek, 0x0001, 0x0004, { sourceMap })).toEqual([
      { address: 0x0001, bytes: [0x00, 0x80], text: 'DB 0x00,0x80', kind: 'data' },
      { address: 0x0003, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('範囲の終わりがデータの途中でも、行は切らない', () => {
    const { peek } = memoryWith({ 0x0000: [1, 2, 3, 4] });
    const sourceMap = createSourceMap([data(1, 0, 4)]);
    expect(texts(disassembleRange(peek, 0, 2, { sourceMap }))).toEqual(['0000 DB 0x01,0x02,0x03,0x04']);
  });
});

describe('disassembleRange: 対応表の命令の行と、メモリの内容が合わない場合', () => {
  it('未実装のオペコードの行は、行全体を 1 行の DB（未実装）にする', () => {
    // 対応表では 3 バイトの命令の行だが、中身は未実装の並び（ED 00。CPU が見るのは 2 バイト）/
    // 未実装の並び（DD 10）/ HALT
    const { peek } = memoryWith({ 0x0000: [0xED, 0x00, 0x05, 0xDD, 0x10, 0x76] });
    const sourceMap = createSourceMap([code(1, 0, 3), code(2, 3, 2), code(3, 5, 1)]);

    expect(disassembleRange(peek, 0, 6, { sourceMap })).toEqual([
      { address: 0, bytes: [0xED, 0x00, 0x05], text: 'DB 0xED,0x00,0x05', kind: 'unimplemented' },
      { address: 3, bytes: [0xDD, 0x10], text: 'DB 0xDD,0x10', kind: 'unimplemented' },
      { address: 5, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('PC がその行にあれば、CPU が見た並びを 1 行の DB にし、行の残りを DB（データ）にする', () => {
    // 対応表では 3 バイトの命令の行。CPU が見るのは DD 00 の 2 バイト（停止の文と同じ並び）
    const { peek } = memoryWith({ 0x0000: [0xDD, 0x00, 0x05, 0x76] });
    const sourceMap = createSourceMap([code(1, 0, 3), code(2, 3, 1)]);
    expect(disassembleRange(peek, 0, 4, { sourceMap, pc: 0 })).toEqual([
      { address: 0, bytes: [0xDD, 0x00], text: 'DB 0xDD,0x00', kind: 'unimplemented' },
      { address: 2, bytes: [0x05], text: 'DB 0x05', kind: 'data' },
      { address: 3, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('PC の未実装の並びが行より長ければ、行の切れ目をまたいで見せる', () => {
    // 対応表では 1 バイトの命令の行が 4 つ。CPU が見るのは DD CB 80 00 の 4 バイト
    const { peek } = memoryWith({ 0x4000: [0xDD, 0xCB, 0x80, 0x00, 0x76] });
    const sourceMap = createSourceMap([
      code(1, 0x4000, 1),
      code(2, 0x4001, 1),
      code(3, 0x4002, 1),
      code(4, 0x4003, 1),
      code(5, 0x4004, 1),
    ]);
    expect(disassembleRange(peek, 0x4000, 0x4005, { sourceMap, pc: 0x4000 })).toEqual([
      {
        address: 0x4000,
        bytes: [0xDD, 0xCB, 0x80, 0x00],
        text: 'DB 0xDD,0xCB,0x80,0x00',
        kind: 'unimplemented',
      },
      { address: 0x4004, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
    // PC が無ければ、行ごとに切る（DD と CB は 1 バイトでは未実装、80 は ADD A,B、00 は NOP）
    expect(
      disassembleRange(peek, 0x4000, 0x4005, { sourceMap }).map((line) => line.text),
    ).toEqual(['DB 0xDD', 'DB 0xCB', 'ADD A,B', 'NOP', 'HALT']);
  });

  it('PC の未実装の並びが行と同じ長さなら、PC が無いときと同じ', () => {
    const { peek } = memoryWith({ 0x0000: [0xED, 0x00, 0x76] });
    const sourceMap = createSourceMap([code(1, 0, 2), code(2, 2, 1)]);
    expect(disassembleRange(peek, 0, 3, { sourceMap, pc: 0 })).toEqual(
      disassembleRange(peek, 0, 3, { sourceMap }),
    );
  });

  it('行より短い命令に書き換わっていたら、命令と、残りの DB にする', () => {
    // 対応表は 2 バイトの命令（LD A,n）だが、メモリは NOP NOP
    const { peek } = memoryWith({ 0x4000: [0x00, 0x00, 0x76] });
    const sourceMap = createSourceMap([code(1, 0x4000, 2), code(2, 0x4002, 1)]);
    expect(disassembleRange(peek, 0x4000, 0x4003, { sourceMap })).toEqual([
      { address: 0x4000, bytes: [0x00], text: 'NOP', kind: 'instruction' },
      { address: 0x4001, bytes: [0x00], text: 'DB 0x00', kind: 'data' },
      { address: 0x4002, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('行より長い命令に書き換わっていて、次の行にかかるなら、行の分だけ DB にする', () => {
    // 対応表は 2 バイトの命令だが、メモリは JP nn（3 バイト）
    const { peek } = memoryWith({ 0x4000: [0xC3, 0x00, 0x76] });
    const sourceMap = createSourceMap([code(1, 0x4000, 2), code(2, 0x4002, 1)]);
    expect(disassembleRange(peek, 0x4000, 0x4003, { sourceMap })).toEqual([
      { address: 0x4000, bytes: [0xC3, 0x00], text: 'DB 0xC3,0x00', kind: 'data' },
      { address: 0x4002, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('PC がそこにあれば、次の行にかかっても命令として見せる', () => {
    const { peek } = memoryWith({ 0x4000: [0xC3, 0x00, 0x76, 0x00] });
    const sourceMap = createSourceMap([code(1, 0x4000, 2), code(2, 0x4002, 1), code(3, 0x4003, 1)]);
    expect(texts(disassembleRange(peek, 0x4000, 0x4004, { sourceMap, pc: 0x4000 }))).toEqual([
      '4000 JP 0x7600',
      '4003 NOP',
    ]);
  });

  it('同じ長さの別の命令に書き換わっていたら、今の内容を命令として表示する', () => {
    const { peek } = memoryWith({ 0x4000: [0x06, 0x99] });
    const sourceMap = createSourceMap([code(1, 0x4000, 2)]);
    expect(texts(disassembleRange(peek, 0x4000, 0x4002, { sourceMap }))).toEqual(['4000 LD B,0x99']);
  });
});

describe('disassembleRange: 対応表と PC', () => {
  it('PC がデータの行の途中にあれば、手前を DB、PC を命令、残りを DB にする', () => {
    // DB "HELLO",0 の 3 文字目（0x4C = LD C,H）に PC がある
    const { peek } = memoryWith({ 0x0020: [0x48, 0x45, 0x4C, 0x4C, 0x4F, 0x00, 0x76] });
    const sourceMap = createSourceMap([data(1, 0x0020, 6), code(2, 0x0026, 1)]);

    expect(disassembleRange(peek, 0x0020, 0x0027, { sourceMap, pc: 0x0022 })).toEqual([
      { address: 0x0020, bytes: [0x48, 0x45], text: 'DB 0x48,0x45', kind: 'data' },
      { address: 0x0022, bytes: [0x4C], text: 'LD C,H', kind: 'instruction' },
      { address: 0x0023, bytes: [0x4C, 0x4F, 0x00], text: 'DB 0x4C,0x4F,0x00', kind: 'data' },
      { address: 0x0026, bytes: [0x76], text: 'HALT', kind: 'instruction' },
    ]);
  });

  it('PC がデータの行の先頭にあれば、そこを命令として見せる', () => {
    const { peek } = memoryWith({ 0x0020: [0x3E, 0x45, 0x4C] });
    const sourceMap = createSourceMap([data(1, 0x0020, 3)]);
    expect(texts(disassembleRange(peek, 0x0020, 0x0023, { sourceMap, pc: 0x0020 }))).toEqual([
      '0020 LD A,0x45',
      '0022 DB 0x4C',
    ]);
  });

  it('PC が命令の行の途中にあれば、手前を DB、PC を命令、残りを DB にする', () => {
    // LD SP,0x7600 の 2 バイト目（0x00 = NOP）に PC がある
    const { peek } = memoryWith({ 0x0000: [0x31, 0x00, 0x76, 0x3C] });
    const sourceMap = createSourceMap([code(1, 0x0000, 3), code(2, 0x0003, 1)]);

    expect(disassembleRange(peek, 0x0000, 0x0004, { sourceMap, pc: 0x0001 })).toEqual([
      { address: 0x0000, bytes: [0x31], text: 'DB 0x31', kind: 'data' },
      { address: 0x0001, bytes: [0x00], text: 'NOP', kind: 'instruction' },
      { address: 0x0002, bytes: [0x76], text: 'DB 0x76', kind: 'data' },
      { address: 0x0003, bytes: [0x3C], text: 'INC A', kind: 'instruction' },
    ]);
  });

  it('PC の命令が次の行にかかっても切らず、その先は次の切れ目から続ける', () => {
    // NOP / DB 0xC3 / LD A,0x01 / HALT で、PC がデータの 0xC3（JP nn）にある
    const { peek } = memoryWith({ 0x0000: [0x00, 0xC3, 0x3E, 0x01, 0x76] });
    const sourceMap = createSourceMap([code(1, 0, 1), data(2, 1, 1), code(3, 2, 2), code(4, 4, 1)]);

    expect(texts(disassembleRange(peek, 0, 5, { sourceMap, pc: 1 }))).toEqual([
      '0000 NOP',
      '0001 JP 0x013E',
      '0004 HALT',
    ]);
  });

  it('PC が命令の行の先頭にあれば、結果は変わらない', () => {
    const { peek } = memoryWith({ 0x0000: [0x3E, 0x01, 0x76, 0x01, 0x02] });
    const sourceMap = createSourceMap([code(1, 0, 2), code(2, 2, 1), data(3, 3, 2)]);
    const plain = disassembleRange(peek, 0, 5, { sourceMap });
    expect(disassembleRange(peek, 0, 5, { sourceMap, pc: 0 })).toEqual(plain);
    expect(disassembleRange(peek, 0, 5, { sourceMap, pc: 2 })).toEqual(plain);
  });
});

// ---------------------------------------------------------------------------
// アセンブルしたプログラムと合わせて使う
// ---------------------------------------------------------------------------

describe('disassembleRange: アセンブルしたプログラム', () => {
  const source = [
    '        ORG  0x0000',
    'START:  LD   SP,0x0000',
    '        LD   HL,MSG',
    'LOOP:   LD   A,(HL)',
    '        OR   A',
    '        JR   Z,DONE',
    '        OUT  (0x00),A',
    '        INC  HL',
    '        JR   LOOP',
    'DONE:   HALT',
    'MSG:    DB   "HELLO, Z80!",0',
    '        DW   0x1234',
  ].join('\n');

  async function load() {
    const result = await createAsm80Adapter().assemble(source);
    if (!result.ok) {
      throw new Error(JSON.stringify(result.errors));
    }
    const board = new Board();
    board.loadProgram(result.program);
    return { board, program: result.program, peek: (address: number) => board.memory.peek(address) };
  }

  it('ソースと同じ切れ目・同じ内容で表示する', async () => {
    const { program, peek } = await load();

    const lines = disassembleRange(peek, 0x0000, 0x001E, { sourceMap: program.sourceMap });

    expect(texts(lines)).toEqual([
      '0000 LD SP,0x0000',
      '0003 LD HL,0x0010',
      '0006 LD A,(HL)',
      '0007 OR A',
      '0008 JR Z,0x000F',
      '000A OUT (0x00),A',
      '000C INC HL',
      '000D JR 0x0006',
      '000F HALT',
      '0010 DB 0x48,0x45,0x4C,0x4C,0x4F,0x2C,0x20,0x5A', // "HELLO, Z"
      '0018 DB 0x38,0x30,0x21,0x00', //                    "80!",0
      '001C DB 0x34,0x12',
    ]);
    expect(lines.map(({ kind }) => kind)).toEqual([
      ...new Array<string>(9).fill('instruction'),
      'data',
      'data',
      'data',
    ]);
  });

  it('各行の先頭アドレスから、対応表でソースの行を引ける', async () => {
    const { program, peek } = await load();
    const lines = disassembleRange(peek, 0x0000, 0x001E, { sourceMap: program.sourceMap });
    expect(lines.map(({ address }) => program.sourceMap.entryAt(address)?.line)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 11, 12,
    ]);
  });

  it('実行のどの時点でも、PC の行は CPU が次に実行する命令と一致する', async () => {
    const { board, program, peek } = await load();

    for (let i = 0; i < 500 && !board.cpu.halted; i++) {
      const pc = board.cpu.pc;
      const lines = disassembleRange(peek, 0x0000, 0x001E, { sourceMap: program.sourceMap, pc });
      const current = lines.find(({ address }) => address === pc);
      const result = board.step();
      expect(current?.kind).toBe('instruction');
      expect(current?.bytes).toEqual(result.bytes);
    }
    expect(board.cpu.halted).toBe(true);
  });

  it('行のバイト列をつなぐと、メモリの内容と一致する（抜けも重なりも無い）', async () => {
    const { program, peek } = await load();
    for (const pc of [undefined, 0x0000, 0x0001, 0x0008, 0x0012, 0x001D]) {
      const lines = disassembleRange(peek, 0x0000, 0x001E, { sourceMap: program.sourceMap, pc });
      let cursor = 0x0000;
      for (const line of lines) {
        expect(line.address, `pc=${pc}`).toBe(cursor);
        expect(line.bytes).toEqual(line.bytes.map((_, offset) => peek(cursor + offset)));
        cursor += line.bytes.length;
      }
      expect(cursor).toBeGreaterThanOrEqual(0x001E);
    }
  });
});
