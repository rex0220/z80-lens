import { describe, expect, it } from 'vitest';
import { getInstructionInfo } from '../../../src/core';
import type { InstructionInfo, OperandSymbol } from '../../../src/core';
import { buildInstructionInfos, operandsOf } from '../../../src/core/cpu/instruction-info';
import { createMainOpcodeTable } from '../../../src/core/cpu/instructions/index';
import { OpcodeTable } from '../../../src/core/cpu/opcode-table';
import type { IndexedBitHandler } from '../../../src/core/cpu/opcode-table';
import { createTestMachine } from '../../helpers/machine';

const ALL_OPCODES = Array.from({ length: 0x100 }, (_, opcode) => opcode);

/** Phase 4 まで実装しないオペコード（ローテート、DAA、DI / EI、プレフィックス）。 */
const UNIMPLEMENTED = [0x07, 0x0F, 0x17, 0x1F, 0x27, 0xCB, 0xDD, 0xED, 0xF3, 0xFB, 0xFD];

function defined(): InstructionInfo[] {
  return ALL_OPCODES.map((opcode) => getInstructionInfo(opcode)).filter(
    (info) => info !== undefined,
  );
}

/** プレフィックスなしの命令は、記号を 0 個か 1 個だけ持つ。その 1 個（無ければ `'none'`）。 */
type MainOperand = OperandSymbol | 'none';

function operandOf(info: InstructionInfo): MainOperand {
  expect(info.operands.length, info.mnemonic).toBeLessThanOrEqual(1);
  return info.operands[0]?.symbol ?? 'none';
}

function opcodesWith(operand: MainOperand): number[] {
  return defined()
    .filter((info) => operandOf(info) === operand)
    .map((info) => info.opcode);
}

describe('getInstructionInfo: 対象の範囲', () => {
  it('実装済みの 245 オペコードの情報を返し、未実装の 11 オペコードは undefined', () => {
    expect(defined()).toHaveLength(245);
    expect(ALL_OPCODES.filter((opcode) => getInstructionInfo(opcode) === undefined)).toEqual(
      UNIMPLEMENTED,
    );
  });

  it('CPU が実行に使う表と、オペコードもニーモニックも一致する', () => {
    const table = createMainOpcodeTable();
    for (const opcode of ALL_OPCODES) {
      const definition = table.lookup(opcode);
      const info = getInstructionInfo(opcode);
      expect(info?.opcode, `opcode ${opcode}`).toBe(definition?.opcode);
      expect(info?.mnemonic, `opcode ${opcode}`).toBe(definition?.mnemonic);
    }
  });

  it('範囲外の値は、下位 8bit を使う', () => {
    expect(getInstructionInfo(0x100)).toBe(getInstructionInfo(0x00));
    expect(getInstructionInfo(0x13E)).toBe(getInstructionInfo(0x3E));
    expect(getInstructionInfo(-1)).toBe(getInstructionInfo(0xFF));
    expect(getInstructionInfo(0x1CB)).toBeUndefined();
  });

  it('プレフィックスの 4 つは、1 バイトでは命令が決まらないので undefined', () => {
    for (const prefix of [0xCB, 0xDD, 0xED, 0xFD]) {
      expect(getInstructionInfo(prefix), `prefix ${prefix}`).toBeUndefined();
    }
  });

  it('同じオペコードには同じオブジェクトを返し、それは変更できない', () => {
    const info = getInstructionInfo(0x3E)!;
    expect(getInstructionInfo(0x3E)).toBe(info);
    expect(Object.isFrozen(info)).toBe(true);
  });
});

describe('getInstructionInfo: 即値の種類と長さ', () => {
  it.each<[number, string, MainOperand, number]>([
    [0x00, 'NOP', 'none', 1],
    [0x76, 'HALT', 'none', 1],
    [0x41, 'LD B,C', 'none', 1],
    [0x1E, 'LD E,n', 'n', 2],
    [0x36, 'LD (HL),n', 'n', 2],
    [0xFE, 'CP n', 'n', 2],
    [0xD3, 'OUT (n),A', 'n', 2],
    [0xDB, 'IN A,(n)', 'n', 2],
    [0x11, 'LD DE,nn', 'nn', 3],
    [0x22, 'LD (nn),HL', 'nn', 3],
    [0x3A, 'LD A,(nn)', 'nn', 3],
    [0xC3, 'JP nn', 'nn', 3],
    [0xEC, 'CALL PE,nn', 'nn', 3],
    [0x18, 'JR e', 'e', 2],
    [0x20, 'JR NZ,e', 'e', 2],
    [0x10, 'DJNZ e', 'e', 2],
    [0xE9, 'JP (HL)', 'none', 1],
    [0x08, "EX AF,AF'", 'none', 1],
    [0xFF, 'RST 0x38', 'none', 1],
    [0xC9, 'RET', 'none', 1],
    [0xE0, 'RET PO', 'none', 1],
  ])('0x%s は %s（即値 %s、%d バイト）', (opcode, mnemonic, operand, length) => {
    expect(getInstructionInfo(opcode)).toEqual({
      prefix: [],
      opcode,
      mnemonic,
      length,
      // プレフィックスなしの命令の即値は、オペコードのすぐ後（先頭から 1 バイト目）にある
      operands: operand === 'none' ? [] : [{ symbol: operand, offset: 1 }],
    });
  });

  it('即値の種類ごとのオペコードは、ちょうどこの一覧', () => {
    expect(opcodesWith('n')).toEqual([
      0x06, 0x0E, 0x16, 0x1E, 0x26, 0x2E, 0x36, 0x3E, // LD r,n / LD (HL),n
      0xC6, 0xCE, 0xD3, 0xD6, 0xDB, 0xDE, 0xE6, 0xEE, 0xF6, 0xFE, // 算術・論理と OUT / IN
    ]);
    expect(opcodesWith('nn')).toEqual([
      0x01, 0x11, 0x21, 0x22, 0x2A, 0x31, 0x32, 0x3A, // 16bit 転送
      0xC2, 0xC3, 0xC4, 0xCA, 0xCC, 0xCD, 0xD2, 0xD4, 0xDA, 0xDC, // JP / CALL
      0xE2, 0xE4, 0xEA, 0xEC, 0xF2, 0xF4, 0xFA, 0xFC,
    ]);
    expect(opcodesWith('e')).toEqual([0x10, 0x18, 0x20, 0x28, 0x30, 0x38]);
    expect(opcodesWith('none')).toHaveLength(245 - 18 - 26 - 6);
  });

  it('長さは、即値の種類から決まる（none: 1、n / e: 2、nn: 3）', () => {
    const lengths = { none: 1, n: 2, e: 2, nn: 3, d: 2 };
    for (const info of defined()) {
      expect(info.length, info.mnemonic).toBe(lengths[operandOf(info)]);
    }
  });

  it('ニーモニックは、即値の記号をちょうど 1 つ（即値なしなら 0 個）含む', () => {
    for (const info of defined()) {
      const symbols: string[] = info.mnemonic.match(/\b(nn|n|e|d)\b/g) ?? [];
      expect(symbols, info.mnemonic).toEqual(info.operands.map((operand) => operand.symbol));
      expect(symbols.includes('d'), info.mnemonic).toBe(false);
    }
  });

  it('長さは、CPU が実際に読むバイト数と一致する（条件の成立・不成立によらない）', () => {
    const problems: string[] = [];
    for (const info of defined()) {
      // フラグが全部 0 と全部 1 で、条件付き命令の両方の経路を通す
      for (const F of [0x00, 0xFF]) {
        const machine = createTestMachine({
          origin: 0x0100,
          program: [info.opcode, 0x10, 0x20],
          state: { F, B: 0x02, SP: 0x8000 },
        });
        const result = machine.step();
        if (result.status !== 'executed' || result.bytes.length !== info.length) {
          problems.push(`${info.mnemonic} (F=${F}): ${result.status}, ${result.bytes.length} bytes`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('operandsOf: ニーモニックから即値と変位の記号を取り出す', () => {
  it.each<[string, OperandSymbol[]]>([
    ['NOP', []],
    ['LD B,C', []],
    ['LD B,n', ['n']],
    ['OUT (n),A', ['n']],
    ['IN A,(n)', ['n']],
    ['LD (nn),HL', ['nn']],
    ['JP NZ,nn', ['nn']],
    ['JR e', ['e']],
    ['DJNZ e', ['e']],
    // レジスタ名・条件名の中の大文字の N / E / D は、記号ではない
    ['LD E,E', []],
    ['LD D,D', []],
    ['JP NC,nn', ['nn']],
    ['RET NZ', []],
    ['LD E,n', ['n']],
    ['LD D,n', ['n']],
    ['ADD HL,DE', []],
    // 16 進の数値の中の文字は、記号ではない
    ['RST 0x38', []],
    ['RST 0x0e', []],
    ['RST 0x0d', []],
    // 変位（Phase 4 の IX / IY の命令）
    ['LD A,(IX+d)', ['d']],
    ['LD (IY+d),D', ['d']],
    ['LD D,(IX+d)', ['d']],
    ['LD (IX+d),n', ['d', 'n']],
    ['BIT 3,(IY+d)', ['d']],
    ['JP (IX)', []],
    ['LD IXH,n', ['n']],
    ['LD (nn),IX', ['nn']],
  ])('%s → %j', (mnemonic, symbols) => {
    expect(operandsOf(mnemonic)).toEqual(symbols);
  });

  it('Z80 の命令にあり得ない記号の並びは例外にする（表の誤りを起動時に見つける）', () => {
    for (const mnemonic of [
      'LD (nn),n',
      'LD n,n',
      'JR e,e',
      'LD (nn),nn',
      'CALL nn,e',
      'LD n,(IX+d)', // 変位と即値は、この順（d, n）でしか現れない
      'LD (IX+d),nn',
      'LD (IX+d),(IY+d)',
      'JR (IX+d),e',
    ]) {
      expect(() => operandsOf(mnemonic), mnemonic).toThrow(/invalid operand sequence/);
    }
  });
});

describe('buildInstructionInfos: 表 1 つぶんの情報', () => {
  const noop = (): number => 4;

  it('プレフィックスの長さだけ、即値の位置と命令の長さがずれる', () => {
    const table = new OpcodeTable();
    table.define(0x46, 'LD B,(IX+d)', noop);
    table.define(0x36, 'LD (IX+d),n', noop);
    table.define(0x21, 'LD IX,nn', noop);
    table.define(0xE9, 'JP (IX)', noop);

    const infos = buildInstructionInfos(table, [0xDD]);
    expect(infos).toHaveLength(0x100);
    expect(infos[0x46]).toEqual({
      prefix: [0xDD],
      opcode: 0x46,
      mnemonic: 'LD B,(IX+d)',
      length: 3,
      operands: [{ symbol: 'd', offset: 2 }],
    });
    expect(infos[0x36]).toEqual({
      prefix: [0xDD],
      opcode: 0x36,
      mnemonic: 'LD (IX+d),n',
      length: 4,
      operands: [
        { symbol: 'd', offset: 2 },
        { symbol: 'n', offset: 3 },
      ],
    });
    expect(infos[0x21]).toMatchObject({ length: 4, operands: [{ symbol: 'nn', offset: 2 }] });
    expect(infos[0xE9]).toMatchObject({ length: 2, operands: [] });
    expect(infos.filter((info) => info !== undefined)).toHaveLength(4);
  });

  it('DD CB d xx の表は、変位が最後のオペコードの前（先頭から 2 バイト目）で、長さは 4', () => {
    const table = new OpcodeTable<IndexedBitHandler>();
    table.define(0x06, 'RLC (IX+d)', noop);
    table.define(0x5E, 'BIT 3,(IX+d)', noop);

    const infos = buildInstructionInfos(table, [0xDD, 0xCB], true);
    expect(infos[0x06]).toEqual({
      prefix: [0xDD, 0xCB],
      opcode: 0x06,
      mnemonic: 'RLC (IX+d)',
      length: 4,
      operands: [{ symbol: 'd', offset: 2 }],
    });
    expect(infos[0x5E]).toMatchObject({ length: 4, operands: [{ symbol: 'd', offset: 2 }] });
  });

  it('DD CB d xx の表に、変位をちょうど 1 つ持たない命令があれば例外にする', () => {
    for (const mnemonic of ['RLC B', 'LD (IX+d),n', 'LD A,n']) {
      const table = new OpcodeTable<IndexedBitHandler>();
      table.define(0x00, mnemonic, noop);
      expect(() => buildInstructionInfos(table, [0xDD, 0xCB], true), mnemonic).toThrow(
        /exactly one "d"/,
      );
    }
  });

  it('返した情報は変更できず、渡したプレフィックスの配列とは別物', () => {
    const table = new OpcodeTable();
    table.define(0x36, 'LD (IX+d),n', noop);
    const prefix = [0xDD];
    const info = buildInstructionInfos(table, prefix)[0x36]!;
    prefix[0] = 0xFD;

    expect(info.prefix).toEqual([0xDD]);
    expect(Object.isFrozen(info)).toBe(true);
    expect(Object.isFrozen(info.prefix)).toBe(true);
    expect(Object.isFrozen(info.operands)).toBe(true);
    expect(Object.isFrozen(info.operands[0])).toBe(true);
  });
});
