import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter, Z80_MNEMONICS } from '../../src/assembler';
import type { AssembledProgram, AssembleError, SourceMapEntry } from '../../src/assembler';
import { Board, decodeInstruction, runBatch } from '../../src/core';
import { sourceOf, tableInstructions } from '../helpers/instruction-table';

const assembler = createAsm80Adapter();

async function assembleOk(source: string): Promise<AssembledProgram> {
  const result = await assembler.assemble(source);
  if (!result.ok) {
    throw new Error(`unexpected error: ${JSON.stringify(result.errors)}`);
  }
  return result.program;
}

async function assembleError(source: string): Promise<AssembleError> {
  const result = await assembler.assemble(source);
  if (result.ok) {
    throw new Error('unexpected success');
  }
  expect(result.errors).toHaveLength(1);
  return result.errors[0]!;
}

function segmentsOf(program: AssembledProgram): { address: number; bytes: number[] }[] {
  return program.segments.map(({ address, bytes }) => ({ address, bytes: [...bytes] }));
}

/** 比較しやすい素のデータにする。 */
function summarize(program: AssembledProgram) {
  return {
    segments: segmentsOf(program),
    entry: program.entry,
    entries: program.sourceMap.entries,
    symbols: [...program.symbols],
  };
}

/** 1 つ目のセグメントのバイト列（1 か所にまとまるプログラム用）。 */
async function bytesOf(source: string): Promise<number[]> {
  const program = await assembleOk(source);
  expect(program.segments).toHaveLength(1);
  return [...program.segments[0]!.bytes];
}

function code(line: number, address: number, length: number): SourceMapEntry {
  return { line, address, length, kind: 'code' };
}

function data(line: number, address: number, length: number): SourceMapEntry {
  return { line, address, length, kind: 'data' };
}

function ascii(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

const HELLO = `; Hello
        ORG  0x0000
START:  LD   SP,0x0000
        LD   HL,MSG        ; 前方参照
LOOP:   LD   A,(HL)
        OR   A
        JR   Z,DONE
        OUT  (0x00),A
        INC  HL
        JR   LOOP
DONE:   HALT

        ORG  0x0020
MSG:    DB   "HELLO",0
COUNT:  EQU  5
        DW   0x1234, START
BUF:    DS   3
        DB   0xFF
`;

// ---------------------------------------------------------------------------
// 基本
// ---------------------------------------------------------------------------

describe('Asm80Adapter: 基本', () => {
  it('表示用の名前を持つ', () => {
    expect(assembler.name).toBe('asm80');
  });

  it('バイト列を、連続したまとまりごとのセグメントにして返す', async () => {
    const program = await assembleOk(HELLO);

    expect(segmentsOf(program)).toEqual([
      {
        address: 0x0000,
        bytes: [
          0x31, 0x00, 0x00, // LD SP,0x0000
          0x21, 0x20, 0x00, // LD HL,MSG
          0x7E, //             LD A,(HL)
          0xB7, //             OR A
          0x28, 0x05, //       JR Z,DONE
          0xD3, 0x00, //       OUT (0x00),A
          0x23, //             INC HL
          0x18, 0xF7, //       JR LOOP
          0x76, //             HALT
        ],
      },
      // DB "HELLO",0 と DW 0x1234,START（リトルエンディアン）
      { address: 0x0020, bytes: [...ascii('HELLO'), 0x00, 0x34, 0x12, 0x00, 0x00] },
      // DS 3 はバイトを出力しないので、ここで切れる
      { address: 0x002D, bytes: [0xFF] },
    ]);
    for (const segment of program.segments) {
      expect(segment.bytes).toBeInstanceOf(Uint8Array);
    }
  });

  it('行ごとのアドレス・バイト数・種別を返す', async () => {
    const program = await assembleOk(HELLO);

    expect(program.sourceMap.entries).toEqual([
      code(3, 0x0000, 3),
      code(4, 0x0003, 3),
      code(5, 0x0006, 1),
      code(6, 0x0007, 1),
      code(7, 0x0008, 2),
      code(8, 0x000A, 2),
      code(9, 0x000C, 1),
      code(10, 0x000D, 2),
      code(11, 0x000F, 1),
      data(14, 0x0020, 6),
      data(16, 0x0026, 4),
      data(18, 0x002D, 1),
    ]);
  });

  it('バイトを出力しない行（コメント・空行・ORG・EQU・DS）は対応表に無い', async () => {
    const { sourceMap } = await assembleOk(HELLO);
    for (const line of [1, 2, 12, 13, 15, 17, 19, 20]) {
      expect(sourceMap.addressOfLine(line), `line ${line}`).toBeUndefined();
    }
    expect(sourceMap.addressOfLine(3)).toBe(0x0000);
    expect(sourceMap.addressOfLine(11)).toBe(0x000F);
    expect(sourceMap.addressOfLine(14)).toBe(0x0020);
  });

  it('アドレスから行を引ける（命令の途中のアドレスでも）', async () => {
    const { sourceMap } = await assembleOk(HELLO);
    expect(sourceMap.entryAt(0x0000)?.line).toBe(3);
    expect(sourceMap.entryAt(0x0002)?.line).toBe(3);
    expect(sourceMap.entryAt(0x0003)?.line).toBe(4);
    expect(sourceMap.entryAt(0x000F)?.line).toBe(11);
    expect(sourceMap.entryAt(0x0025)?.line).toBe(14);
    expect(sourceMap.entryAt(0x0029)?.line).toBe(16);
    // プログラムの無い場所と、DS で確保しただけの場所
    for (const address of [0x0010, 0x001F, 0x002A, 0x002C, 0x002E, 0xFFFF]) {
      expect(sourceMap.entryAt(address), `address ${address}`).toBeUndefined();
    }
  });

  it('ラベルと定数の表を返す（ライブラリの内部用の項目は含まない）', async () => {
    const { symbols } = await assembleOk(HELLO);
    expect([...symbols].sort()).toEqual(
      [
        ['START', 0x0000],
        ['LOOP', 0x0006],
        ['DONE', 0x000F],
        ['MSG', 0x0020],
        ['COUNT', 5],
        ['BUF', 0x002A],
      ].sort(),
    );
  });

  it('開始アドレスは、最初に命令を出力した行のアドレス', async () => {
    expect((await assembleOk(HELLO)).entry).toBe(0x0000);
  });
});

// ---------------------------------------------------------------------------
// 書式
// ---------------------------------------------------------------------------

describe('Asm80Adapter: 書式', () => {
  it('数値は 0x・$・h・%・10 進・文字で書ける', async () => {
    expect(
      await bytesOf(
        [' LD A,0x1F', ' LD B,$2A', ' LD C,1Fh', ' LD D,%1010', ' LD E,10', " LD H,'A'"].join('\n'),
      ),
    ).toEqual([0x3E, 0x1F, 0x06, 0x2A, 0x0E, 0x1F, 0x16, 0x0A, 0x1E, 0x0A, 0x26, 0x41]);
  });

  it('ニーモニックとラベルは大文字・小文字を問わない（表の名前は大文字）', async () => {
    const program = await assembleOk('Start: ld a,1\n jp START\n Jp start\n');
    expect(segmentsOf(program)[0]!.bytes).toEqual([0x3E, 0x01, 0xC3, 0x00, 0x00, 0xC3, 0x00, 0x00]);
    expect([...program.symbols]).toEqual([['START', 0x0000]]);
  });

  it('ラベルはコロンなしでも、ラベルだけの行でも書ける', async () => {
    const program = await assembleOk('LOOP NOP\n JR LOOP\nHERE:\n HALT\n JP HERE\n');
    expect(segmentsOf(program)[0]!.bytes).toEqual([0x00, 0x18, 0xFD, 0x76, 0xC3, 0x03, 0x00]);
    expect(program.symbols.get('LOOP')).toBe(0x0000);
    expect(program.symbols.get('HERE')).toBe(0x0003);
    // ラベルだけの行はバイトを出力しない
    expect(program.sourceMap.addressOfLine(3)).toBeUndefined();
  });

  it('$ は、その行の先頭アドレス', async () => {
    expect(await bytesOf(' ORG 0x10\n JR $\n JP $+3\n DW $\n')).toEqual([
      0x18, 0xFE, // JR $
      0xC3, 0x15, 0x00, // JP 0x0015
      0x15, 0x00, // DW 0x0015
    ]);
  });

  it('EQU と = の定数を使える', async () => {
    const program = await assembleOk('TEN EQU 10\nPORT: EQU 0x10\nX = 5\n LD A,TEN\n OUT (PORT),A\n LD B,X\n');
    expect(segmentsOf(program)[0]!.bytes).toEqual([0x3E, 0x0A, 0xD3, 0x10, 0x06, 0x05]);
    expect(Object.fromEntries(program.symbols)).toEqual({ TEN: 10, PORT: 0x10, X: 5 });
  });

  it('`_` や `__` で始まるラベルも、シンボルの表に入る', async () => {
    const program = await assembleOk(' ORG 0x4567\n__USER: NOP\n_ONE: JP __USER\n__: EQU 9\n');
    expect(segmentsOf(program)[0]!.bytes).toEqual([0x00, 0xC3, 0x67, 0x45]);
    expect(Object.fromEntries(program.symbols)).toEqual({ __USER: 0x4567, _ONE: 0x4568, __: 9 });
  });

  it('DB は数値・文字列・式を並べられ、DW はリトルエンディアン', async () => {
    expect(await bytesOf(` DB "A",13,10,'$'\n DB 'A'+1\n DW 0x1234,0xABCD\n`)).toEqual([
      0x41, 0x0D, 0x0A, 0x24, 0x42, 0x34, 0x12, 0xCD, 0xAB,
    ]);
  });

  it('DEFB / DEFW / DEFS は DB / DW / DS と同じ', async () => {
    const program = await assembleOk('A1: DEFB 1,2\nA2: DEFW 0x1234\nA3: DEFS 2\nA4: DEFB 0xFF\n');
    expect(segmentsOf(program)).toEqual([
      { address: 0x0000, bytes: [0x01, 0x02, 0x34, 0x12] },
      { address: 0x0006, bytes: [0xFF] },
    ]);
    expect(program.sourceMap.entries.map(({ kind }) => kind)).toEqual(['data', 'data', 'data']);
  });

  it('負の値は 2 の補数になる（8bit も 16bit も）', async () => {
    expect(
      await bytesOf(
        [
          ' LD A,-1',
          ' LD A,-128',
          ' LD HL,-1',
          ' LD HL,-32768',
          ' ADD A,-2',
          ' DB -1,-128',
          ' DW -1,-32768,-2',
        ].join('\n'),
      ),
    ).toEqual([
      0x3E, 0xFF, // LD A,-1
      0x3E, 0x80, // LD A,-128
      0x21, 0xFF, 0xFF, // LD HL,-1
      0x21, 0x00, 0x80, // LD HL,-32768
      0xC6, 0xFE, // ADD A,-2
      0xFF, 0x80, // DB
      0xFF, 0xFF, 0x00, 0x80, 0xFE, 0xFF, // DW
    ]);
  });

  it.each(['DW', 'DEFW', '.DW', '.WORD', 'dw'])(
    '%s の負の値は、下位バイトが 0x80 以上になる値も 2 の補数になる',
    async (directive) => {
      expect(
        await bytesOf(` ${directive} -32768,-32767,-257,-256,-255,-129,-128,-127,-1\n`),
      ).toEqual([
        0x00, 0x80, // -32768
        0x01, 0x80, // -32767
        0xFF, 0xFE, // -257
        0x00, 0xFF, // -256
        0x01, 0xFF, // -255
        0x7F, 0xFF, // -129
        0x80, 0xFF, // -128
        0x81, 0xFF, // -127
        0xFF, 0xFF, // -1
      ]);
    },
  );

  it('DW の負の値は、同じ値の命令の即値と同じバイト列になる', async () => {
    for (const value of [-32768, -32767, -4097, -1000, -256, -129, -128, -1]) {
      const [, low, high] = await bytesOf(` LD HL,${value}\n`);
      expect(await bytesOf(` DW ${value}\n`), String(value)).toEqual([low, high]);
    }
  });

  it('式とラベルで決まる負の DW も通る', async () => {
    expect(await bytesOf('BASE: EQU 100\n DW BASE-229, 0-BASE*3\n')).toEqual([0x7F, 0xFF, 0xD4, 0xFE]);
  });

  it('上限ちょうどの値は通る', async () => {
    expect(await bytesOf(' LD A,255\n LD BC,65535\n DB 255\n DW 65535\n OUT (255),A\n')).toEqual([
      0x3E, 0xFF, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xD3, 0xFF,
    ]);
  });

  it('相対ジャンプは、届く範囲の端（+127 / -128）まで使える', async () => {
    const program = await assembleOk(' JR T\n DS 127\nT: NOP\nB: DS 125\n JR B\n');
    expect(segmentsOf(program)).toEqual([
      { address: 0x0000, bytes: [0x18, 0x7F] }, // JR +127
      { address: 0x0081, bytes: [0x00] },
      { address: 0x00FF, bytes: [0x18, 0x81] }, // JR -127（0x0101 → 0x0082）
    ]);
  });

  it('DS に埋める値を付けると、その値のバイト列を出力する', async () => {
    const program = await assembleOk(' DS 3,0xAA\n DB 1\n');
    expect(segmentsOf(program)).toEqual([{ address: 0x0000, bytes: [0xAA, 0xAA, 0xAA, 0x01] }]);
    expect(program.sourceMap.entries).toEqual([data(1, 0x0000, 3), data(2, 0x0003, 1)]);
  });

  it('何も出力しない DB / DW（空の文字列など）は、対応表に入らない', async () => {
    const program = await assembleOk(' DB ""\n NOP\n DB\n HALT\n');
    expect(segmentsOf(program)).toEqual([{ address: 0x0000, bytes: [0x00, 0x76] }]);
    expect(program.sourceMap.entries).toEqual([code(2, 0x0000, 1), code(4, 0x0001, 1)]);
  });

  it('タブ・行末のコメント・最後の改行なし、でも同じ結果になる', async () => {
    const expected = [0x3E, 0x01, 0x76];
    expect(await bytesOf(' LD A,1\n HALT\n')).toEqual(expected);
    expect(await bytesOf('\tLD\tA,1\t; コメント\n\tHALT')).toEqual(expected);
    expect(await bytesOf('\n\n LD A,1 ; 日本語のコメント\n\n HALT\n\n')).toEqual(expected);
  });

  it('改行が CRLF でも CR でも、LF と同じ結果になる（行番号も同じ）', async () => {
    const lf = summarize(await assembleOk(HELLO));
    expect(summarize(await assembleOk(HELLO.replace(/\n/g, '\r\n')))).toEqual(lf);
    expect(summarize(await assembleOk(HELLO.replace(/\n/g, '\r')))).toEqual(lf);
  });

  it('Phase 2 で足した命令をアセンブルできる', async () => {
    expect(
      await bytesOf(
        [
          ' DJNZ $',
          ' RST 0x38',
          ' RST 8',
          ' EX DE,HL',
          " EX AF,AF'",
          ' EXX',
          ' EX (SP),HL',
          ' CPL',
          ' SCF',
          ' CCF',
        ].join('\n'),
      ),
    ).toEqual([0x10, 0xFE, 0xFF, 0xCF, 0xEB, 0x08, 0xD9, 0xE3, 0x2F, 0x37, 0x3F]);
  });

  it('Phase 4 のプレフィックス命令もアセンブルできる（実行はまだできない）', async () => {
    expect(await bytesOf(' LD A,(IX+5)\n LD (IY-1),B\n LDIR\n RLC B\n')).toEqual([
      0xDD, 0x7E, 0x05, 0xFD, 0x70, 0xFF, 0xED, 0xB0, 0xCB, 0x00,
    ]);
  });
});

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

describe('Asm80Adapter: 配置', () => {
  it('複数の ORG は、ソースの順序によらずアドレスの昇順のセグメントになる', async () => {
    const program = await assembleOk(
      [' ORG 0x8000', ' DB 0x80', ' ORG 0x0010', ' DB 0x10', ' ORG 0x4000', ' DB 0x40'].join('\n'),
    );
    expect(segmentsOf(program)).toEqual([
      { address: 0x0010, bytes: [0x10] },
      { address: 0x4000, bytes: [0x40] },
      { address: 0x8000, bytes: [0x80] },
    ]);
    expect(program.sourceMap.entries.map(({ line }) => line)).toEqual([4, 6, 2]);
  });

  it('別々の ORG でも、隣り合っていれば 1 つのセグメントになる', async () => {
    const program = await assembleOk(' ORG 0x0002\n DB 3,4\n ORG 0x0000\n DB 1,2\n');
    expect(segmentsOf(program)).toEqual([{ address: 0x0000, bytes: [1, 2, 3, 4] }]);
  });

  it('範囲の両端（0x0000 と 0xFFFF）への ORG は通る', async () => {
    const program = await assembleOk(' ORG 0xFFFF\n HALT\n ORG 0x0000\n NOP\n');
    expect(segmentsOf(program)).toEqual([
      { address: 0x0000, bytes: [0x00] },
      { address: 0xFFFF, bytes: [0x76] },
    ]);
  });

  it('条件付きアセンブルで飛ばした側の ORG は、範囲外でも誤りにしない', async () => {
    const program = await assembleOk(' .IF 0\n ORG 0x10000\n .ENDIF\n NOP\n');
    expect(segmentsOf(program)).toEqual([{ address: 0x0000, bytes: [0x00] }]);
  });

  it('アドレス空間の最後のバイトまで置ける', async () => {
    const program = await assembleOk(' ORG 0xFFFE\n NOP\n HALT\n');
    expect(segmentsOf(program)).toEqual([{ address: 0xFFFE, bytes: [0x00, 0x76] }]);
  });

  it('ROM と RAM の境界をまたぐプログラムも 1 つのセグメント', async () => {
    const program = await assembleOk(' ORG 0x3FFF\n LD A,0x12\n HALT\n');
    expect(segmentsOf(program)).toEqual([{ address: 0x3FFF, bytes: [0x3E, 0x12, 0x76] }]);
  });

  it('空のソース・コメントだけ・空白だけは、空のプログラムになる', async () => {
    for (const source of ['', '\n', '; nothing\n', '   \n\t\n', ' ORG 0x8000\n', 'X: EQU 1\n']) {
      const program = await assembleOk(source);
      expect(program.segments, JSON.stringify(source)).toEqual([]);
      expect(program.sourceMap.entries).toEqual([]);
      expect(program.entry).toBe(0x0000);
    }
  });
});

describe('Asm80Adapter: 開始アドレス', () => {
  it('.ENT にラベルを書ける', async () => {
    const program = await assembleOk(' ORG 0x8000\nD: DB 1,2\nGO: LD A,1\n HALT\n .ENT GO\n');
    expect(program.entry).toBe(0x8002);
  });

  it('.ENT $ は、その場所のアドレス', async () => {
    const program = await assembleOk(' ORG 0x8000\n DB 0\n .ENT $\n LD A,1\n HALT\n');
    expect(program.entry).toBe(0x8001);
  });

  it('.ENT は、プログラムの無いアドレスも指せる（0x0000 を含む）', async () => {
    expect((await assembleOk(' ORG 0x8000\n .ENT 0\n NOP\n')).entry).toBe(0x0000);
    expect((await assembleOk(' .ENT 0xFFFF\n NOP\n')).entry).toBe(0xFFFF);
  });

  it('.ENT が 2 つあれば、後のものが有効', async () => {
    expect((await assembleOk(' .ENT 5\n NOP\n .ENT 9\n')).entry).toBe(9);
  });

  it('.ENT が無ければ、最初に命令を出力した行（データが先にあっても、命令のほう）', async () => {
    const program = await assembleOk(' ORG 0x8000\nMSG: DB "HI",0\nSTART: LD HL,MSG\n HALT\n');
    expect(program.entry).toBe(0x8003);
  });

  it('「最初」はソースの順で決める', async () => {
    const program = await assembleOk(' ORG 0x9000\n NOP\n ORG 0x0100\n HALT\n');
    expect(program.entry).toBe(0x9000);
  });

  it('命令が無く、データだけなら 0x0000', async () => {
    expect((await assembleOk(' ORG 0x8000\n DB 1,2,3\n')).entry).toBe(0x0000);
  });
});

// ---------------------------------------------------------------------------
// 命令とデータの区別
// ---------------------------------------------------------------------------

describe('Asm80Adapter: 命令とデータの区別', () => {
  const samples: Record<string, string> = {
    ADC: 'ADC A,B', ADD: 'ADD A,B', AND: 'AND B', BIT: 'BIT 0,B', CALL: 'CALL 0x1234',
    CCF: 'CCF', CP: 'CP B', CPD: 'CPD', CPDR: 'CPDR', CPI: 'CPI', CPIR: 'CPIR', CPL: 'CPL',
    DAA: 'DAA', DEC: 'DEC B', DI: 'DI', DJNZ: 'DJNZ $', EI: 'EI', EX: 'EX DE,HL', EXX: 'EXX',
    HALT: 'HALT', IM: 'IM 1', IN: 'IN A,(0x10)', INC: 'INC B', IND: 'IND', INDR: 'INDR',
    INI: 'INI', INIR: 'INIR', JP: 'JP 0x1234', JR: 'JR $', LD: 'LD A,B', LDD: 'LDD',
    LDDR: 'LDDR', LDI: 'LDI', LDIR: 'LDIR', NEG: 'NEG', NOP: 'NOP', OR: 'OR B', OTDR: 'OTDR',
    OTIR: 'OTIR', OUT: 'OUT (0x10),A', OUTD: 'OUTD', OUTI: 'OUTI', POP: 'POP BC',
    PUSH: 'PUSH BC', RES: 'RES 0,B', RET: 'RET', RETI: 'RETI', RETN: 'RETN', RL: 'RL B',
    RLA: 'RLA', RLC: 'RLC B', RLCA: 'RLCA', RLD: 'RLD', RR: 'RR B', RRA: 'RRA', RRC: 'RRC B',
    RRCA: 'RRCA', RRD: 'RRD', RST: 'RST 0x38', SBC: 'SBC A,B', SCF: 'SCF', SET: 'SET 0,B',
    SLA: 'SLA B', SLL: 'SLL B', SRA: 'SRA B', SRL: 'SRL B', SUB: 'SUB B', XOR: 'XOR B',
  };

  it('見本は、ニーモニックの表のすべてを含む（検査の漏れを防ぐ）', () => {
    expect(Object.keys(samples).sort()).toEqual([...Z80_MNEMONICS].sort());
  });

  it.each(Object.entries(samples))('%s は命令', async (_mnemonic, instruction) => {
    const upper = await assembleOk(` ${instruction}\n`);
    expect(upper.sourceMap.entries.map(({ kind }) => kind)).toEqual(['code']);
    const lower = await assembleOk(` ${instruction.toLowerCase()}\n`);
    expect(lower.sourceMap.entries.map(({ kind }) => kind)).toEqual(['code']);
    expect(segmentsOf(lower)).toEqual(segmentsOf(upper));
  });

  it.each([
    'DB 1',
    'DW 1',
    'DEFB 1',
    'DEFW 1',
    'DS 2,0',
    'DB "text"',
    '.CSTR "AB"',
  ])('%s はデータ', async (directive) => {
    const program = await assembleOk(` ${directive}\n`);
    expect(program.sourceMap.entries.map(({ kind }) => kind)).toEqual(['data']);
  });

  it('データの中に命令と同じバイトがあっても、種別は書き方で決まる', async () => {
    const program = await assembleOk(' DB 0x76\n HALT\n');
    expect(program.sourceMap.entries).toEqual([data(1, 0x0000, 1), code(2, 0x0001, 1)]);
  });
});

// ---------------------------------------------------------------------------
// 条件付きアセンブルとマクロ
// ---------------------------------------------------------------------------

describe('Asm80Adapter: 条件付きアセンブル', () => {
  const conditional = (flag: number) =>
    [
      `DEBUG:  EQU ${flag}`,
      '        .IF DEBUG',
      '        LD A,0xAA',
      '        .ELSE',
      '        LD A,0x55',
      '        .ENDIF',
      '        HALT',
    ].join('\n');

  it('条件が偽の側は、バイト列にも対応表にも入らない', async () => {
    const program = await assembleOk(conditional(0));
    expect(segmentsOf(program)).toEqual([{ address: 0x0000, bytes: [0x3E, 0x55, 0x76] }]);
    expect(program.sourceMap.entries).toEqual([code(5, 0x0000, 2), code(7, 0x0002, 1)]);
  });

  it('条件が真なら、.ELSE の側が入らない', async () => {
    const program = await assembleOk(conditional(1));
    expect(segmentsOf(program)).toEqual([{ address: 0x0000, bytes: [0x3E, 0xAA, 0x76] }]);
    expect(program.sourceMap.entries).toEqual([code(3, 0x0000, 2), code(7, 0x0002, 1)]);
  });

  it('飛ばした側の .ENT は無視する', async () => {
    const skipped = await assembleOk(' .IF 0\n .ENT 0x1234\n .ENDIF\n ORG 0x0100\n NOP\n');
    expect(skipped.entry).toBe(0x0100);
    const taken = await assembleOk(' .IF 1\n .ENT 0x1234\n .ENDIF\n ORG 0x0100\n NOP\n');
    expect(taken.entry).toBe(0x1234);
  });

  it('飛ばした側の範囲外の .ENT は、誤りにしない', async () => {
    const program = await assembleOk(' .IF 0\n .ENT 0x12345\n .ENDIF\n NOP\n');
    expect(program.entry).toBe(0x0000);
  });
});

describe('Asm80Adapter: マクロ', () => {
  const source = [
    'OUTA:   .MACRO',
    '        OUT (0x10),A',
    '        INC A',
    '        .ENDM',
    '        LD A,1',
    '        OUTA',
    '        OUTA',
    '        HALT',
  ].join('\n');

  it('展開したバイト列を出力する', async () => {
    expect(await bytesOf(source)).toEqual([0x3E, 0x01, 0xD3, 0x10, 0x3C, 0xD3, 0x10, 0x3C, 0x76]);
  });

  it('展開した命令は、マクロの本体の行に対応する（呼び出しの行ではない）', async () => {
    const { sourceMap } = await assembleOk(source);
    expect(sourceMap.entries).toEqual([
      code(5, 0x0000, 2),
      code(2, 0x0002, 2),
      code(3, 0x0004, 1),
      code(2, 0x0005, 2),
      code(3, 0x0007, 1),
      code(8, 0x0008, 1),
    ]);
    // 本体の行は展開のたびに項目が増え、先頭アドレスは最初の展開のもの
    expect(sourceMap.addressOfLine(2)).toBe(0x0002);
    expect(sourceMap.addressOfLine(3)).toBe(0x0004);
    // 呼び出しの行そのものは、バイトを出力した行として記録されない
    expect(sourceMap.addressOfLine(6)).toBeUndefined();
    expect(sourceMap.addressOfLine(7)).toBeUndefined();
  });
});

describe('Asm80Adapter: 被演算子の括弧', () => {
  // 釣り合わない括弧はエラーにする（エラーの表）。ここでは、誤りにしてはいけない書き方を確かめる。
  it.each([
    { source: "LD A,'('", bytes: [0x3E, 0x28] },
    { source: "CP ')'", bytes: [0xFE, 0x29] },
    { source: "LD A,')'+1", bytes: [0x3E, 0x2A] },
    { source: 'LD A,"("', bytes: [0x3E, 0x28] },
    { source: "LD A,(IX+')')", bytes: [0xDD, 0x7E, 0x29] },
    { source: "LD A,(IX+'(')", bytes: [0xDD, 0x7E, 0x28] },
    { source: 'LD A,(1+(2*3))', bytes: [0x3A, 0x07, 0x00] },
    { source: 'LD (IX+(1)),A', bytes: [0xDD, 0x77, 0x01] },
    { source: "EX AF,AF'", bytes: [0x08] },
    { source: "EX AF,AF' ; (", bytes: [0x08] },
    { source: 'LD A,(HL) ; ) (', bytes: [0x7E] },
    { source: 'NOP ; ((', bytes: [0x00] },
  ])('釣り合っていれば通る: $source', async ({ source, bytes }) => {
    expect(await bytesOf(` ${source}\n`)).toEqual(bytes);
  });

  it('括弧を閉じれば、正しいバイト列になる', async () => {
    expect(await bytesOf(' LD A,(IX+1)\n BIT 0,(HL)\n LD A,(0x8000)\n')).toEqual([
      0xDD, 0x7E, 0x01, 0xCB, 0x46, 0x3A, 0x00, 0x80,
    ]);
  });

  it('条件付きアセンブルで飛ばした側は、括弧を見ない（ライブラリも組み立てない）', async () => {
    expect(await bytesOf(' .IF 0\n LD A,(1\n .ENDIF\n NOP\n')).toEqual([0x00]);
  });
});

describe('Asm80Adapter: 命令の照合（CPU の命令の表で見比べる）', () => {
  /** ライブラリが受け付けない、IXH / IXL どうし（IYH / IYL どうし）の転送。 */
  const libraryRejects = ['IXH', 'IXL', 'IYH', 'IYL'].flatMap((to) =>
    ['IXH', 'IXL', 'IYH', 'IYL']
      .filter((from) => from.slice(0, 2) === to.slice(0, 2))
      .flatMap((from) => [`LD ${to},${from}`, `ld ${to.toLowerCase()},${from.toLowerCase()}`]),
  );

  it('CPU の命令の表のすべての命令を、表どおりに書けば、その命令にアセンブルできる（大文字でも小文字でも）', async () => {
    const failures: string[] = [];
    for (const { mnemonic } of tableInstructions()) {
      const { name, operands } = sourceOf(mnemonic);
      const line = operands.length === 0 ? name : `${name} ${operands.join(',')}`;
      for (const written of [line, line.toLowerCase()]) {
        const result = await assembler.assemble(` ${written}\n`);
        if (!result.ok) {
          failures.push(`${written}: ${result.errors[0]?.message ?? ''}`);
          continue;
        }
        // 照合とは別に、出力をもう一度読んで、書いた命令そのものか（長さも）を確かめる。
        const bytes = [...(result.program.segments[0]?.bytes ?? [])];
        const { info, length } = decodeInstruction((at) => bytes[at] ?? 0, 0);
        if (info?.mnemonic !== mnemonic || length !== bytes.length) {
          failures.push(`${written}: produced ${info?.mnemonic ?? 'nothing'} (${length} of ${bytes.length} bytes)`);
        }
      }
    }
    expect(failures.sort()).toEqual(
      libraryRejects.map((written) => `${written}: Invalid parameters - two prefixed`).sort(),
    );
  }, 60_000);

  it.each<{ source: string; bytes: number[] }>([
    { source: 'IN F,(C)', bytes: [0xED, 0x70] }, // CPU が実装しない並び（実行するとそこで止まる）
    { source: 'OUT (C),F', bytes: [0xED, 0x71] }, // 同じ
    { source: 'BIT 07,A', bytes: [0xCB, 0x7F] },
    { source: 'RST 38h', bytes: [0xFF] },
    { source: 'LD A,(IX)', bytes: [0xDD, 0x7E, 0x00] },
    { source: 'JP (IX)', bytes: [0xDD, 0xE9] },
    { source: 'LD A,(1)+(2)', bytes: [0x3A, 0x03, 0x00] },
    { source: 'LD HL,(1+2)*3', bytes: [0x21, 0x09, 0x00] },
    { source: 'JR $', bytes: [0x18, 0xFE] },
    { source: 'DB 3 DUP (1)', bytes: [0x01, 0x01, 0x01] }, // データの DUP は使える
  ])('今までどおり通る: $source', async ({ source, bytes }) => {
    expect(await bytesOf(` ${source}\n`)).toEqual(bytes);
  });

  it('レジスタや条件と同じ名前のラベルも、値として使える', async () => {
    const program = await assembleOk('M EQU 0x4000\nR EQU 0x4001\n JP M\n LD A,(R)\n');
    expect(segmentsOf(program)).toEqual([{ address: 0x0000, bytes: [0xC3, 0x00, 0x40, 0x3A, 0x01, 0x40] }]);
  });
});

// ---------------------------------------------------------------------------
// エラー
// ---------------------------------------------------------------------------

describe('Asm80Adapter: エラー', () => {
  // ライブラリは、本当の理由を失う一部の誤りで、理由をコンソールへ出力する。テストの出力を汚さない。
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const cases: { name: string; source: string; line: number; message: string }[] = [
    // --- ライブラリが見つける誤り
    { name: '知らない命令', source: ' LD A,1\n FOO B,C\n HALT\n', line: 2, message: 'Unrecognized instruction FOO' },
    { name: '知らない命令（オペランドなし）', source: ' NOP\n NOP\n FOO\n', line: 3, message: 'Unrecognized instruction FOO' },
    { name: '無いオペランドの組み合わせ', source: ' NOP\n LD Q,1\n', line: 2, message: 'Unrecognized instruction LD' },
    { name: '未定義のラベル（後ろに行が続く）', source: ' LD A,1\n JP NOWHERE\n HALT\n NOP\n', line: 2, message: 'undefined variable: NOWHERE' },
    { name: 'ラベルの二重定義', source: 'X: NOP\n NOP\nX: NOP\n', line: 3, message: 'Redefine label X' },
    { name: '8bit に収まらない即値', source: ' LD A,300\n HALT\n', line: 1, message: 'Param out of bound (300)' },
    { name: '8bit に収まらない負の即値', source: ' NOP\n LD A,-129\n HALT\n', line: 2, message: 'Param out of bound (-129)' },
    { name: '範囲外のポート番号', source: ' NOP\n OUT (256),A\n NOP\n', line: 2, message: 'Param out of bound (256)' },
    { name: 'オペランドの書き忘れ', source: ' NOP\n LD A,\n HALT\n', line: 2, message: 'Empty expression' },
    { name: '数値の書き間違い', source: ' NOP\n NOP\n LD A,0xZZ\n HALT\n', line: 3, message: 'parse error' },
    { name: '閉じていない文字列', source: ' DB "abc\n HALT\n', line: 1, message: 'parse error' },
    { name: '無い RST の番地', source: ' NOP\n RST 5\n', line: 2, message: 'Invalid RST' },
    { name: '.ENT の未定義のラベル', source: ' NOP\n .ENT NOPE\n NOP\n', line: 2, message: 'undefined variable: NOPE' },
    // --- ライブラリが本当の理由を失う誤り（アダプタが取り直す）
    { name: '届かない相対ジャンプ（前方）', source: ' JR FAR\n DS 128\nFAR: HALT\n', line: 1, message: 'Target is out of relative jump reach' },
    { name: '届かない相対ジャンプ（後方）', source: 'B: DS 127\n JR B\n NOP\n NOP\n', line: 2, message: 'Target is out of relative jump reach' },
    { name: '届かない DJNZ', source: ' NOP\n DJNZ FAR\n DS 200\nFAR: HALT\n', line: 2, message: 'Target is out of relative jump reach' },
    { name: '届かない条件付き相対ジャンプ', source: ' NOP\n NOP\n JR NZ,FAR\n DS 200\nFAR: HALT\n NOP\n', line: 3, message: 'Target is out of relative jump reach' },
    { name: '範囲外のインデックス変位', source: ' LD A,1\n LD A,(IX+300)\n NOP\n NOP\n', line: 2, message: 'Index out of range (300)' },
    { name: '範囲外のインデックス変位（+128）', source: ' NOP\n LD (IX+128),A\n NOP\n', line: 2, message: 'Index out of range (128)' },
    { name: '範囲外のインデックス変位（-129）', source: ' LD (IY-129),A\n NOP\n NOP\n', line: 1, message: 'Index out of range (-129)' },
    // --- ファイルの取り込み（未対応）
    { name: '.INCLUDE', source: ' NOP\n .INCLUDE other.asm\n HALT\n', line: 2, message: 'File inclusion is not supported (INCLUDE / INCBIN): other.asm' },
    { name: '.INCBIN', source: ' NOP\n NOP\n .INCBIN data.bin\n', line: 3, message: 'File inclusion is not supported (INCLUDE / INCBIN): data.bin' },
    { name: '.INCLUDE（前の行のコメントに同じ書き方がある）', source: '; .INCLUDE other.asm\n NOP ; .include other.asm\n .INCLUDE other.asm\n', line: 3, message: 'File inclusion is not supported (INCLUDE / INCBIN): other.asm' },
    { name: '.INCBIN（前の行のコメントに同じ書き方がある）', source: '; .INCBIN data.bin\n .INCBIN data.bin\n', line: 2, message: 'File inclusion is not supported (INCLUDE / INCBIN): data.bin' },
    // --- ライブラリが検査しない誤り（アダプタが見つける）
    { name: '0xFFFF を越える ORG', source: ' NOP\n ORG 0x10000\n NOP\n', line: 2, message: 'Address out of range: 0x10000' },
    { name: '0xFFFF を越える ORG（後ろの ORG で戻す）', source: ' ORG 0x10000\n ORG 0\n NOP\n', line: 1, message: 'Address out of range: 0x10000' },
    { name: '0xFFFF を越える ORG（後ろに何も無い）', source: ' NOP\n NOP\n ORG 0x10000\n', line: 3, message: 'Address out of range: 0x10000' },
    { name: '0xFFFF を越える .ORG（小文字）', source: ' .org 0x12345\n', line: 1, message: 'Address out of range: 0x12345' },
    { name: '0xFFFF を越えて続く出力', source: ' ORG 0xFFFE\n NOP\n NOP\n NOP\n', line: 4, message: 'Address out of range: 0x10000' },
    { name: '0xFFFF をまたぐ命令', source: ' ORG 0xFFFF\n LD A,1\n', line: 2, message: 'Output extends past 0xFFFF (2 bytes at 0xFFFF)' },
    { name: '負の ORG', source: ' NOP\n NOP\n ORG -1\n NOP\n', line: 3, message: 'Address out of range: -1' },
    { name: '負の ORG（後ろの ORG で戻す）', source: ' ORG -1\n ORG 0\n NOP\n', line: 1, message: 'Address out of range: -1' },
    { name: '範囲外の ORG より前の行の誤り', source: ' LD HL,0x12345\n ORG 0x10000\n', line: 1, message: 'Value out of range (291)' },
    { name: '範囲外の ORG より後ろの行の誤り', source: ' ORG 0x10000\n ORG 0\n LD HL,0x12345\n', line: 1, message: 'Address out of range: 0x10000' },
    { name: '重なる ORG', source: ' ORG 0\n DB 1,2,3\n ORG 2\n DB 9\n', line: 4, message: 'Output overlaps line 2 at 0x0002' },
    { name: '同じ ORG を 2 回', source: ' ORG 0x100\n NOP\n ORG 0x100\n HALT\n', line: 4, message: 'Output overlaps line 2 at 0x0100' },
    { name: '16bit に収まらない即値', source: ' LD HL,0x12345\n', line: 1, message: 'Value out of range (291)' },
    { name: '16bit に収まらない飛び先', source: ' NOP\n JP 0x10000\n', line: 2, message: 'Value out of range (256)' },
    { name: '16bit に収まらない DW', source: ' NOP\n DW 65536\n', line: 2, message: 'Value out of range (256)' },
    { name: '16bit に収まらない負の即値', source: ' LD HL,-32769\n', line: 1, message: 'Value out of range (-129)' },
    { name: '16bit に収まらない負の DW', source: ' NOP\n DW -32769\n', line: 2, message: 'Value out of range (-129)' },
    { name: '16bit に収まらない負の DW（2 つ目の値）', source: ' DW -129,-65536\n', line: 1, message: 'Value out of range (-256)' },
    { name: '16bit に収まらない負の DW（下位が 0x80 以上）', source: ' DW -65535\n', line: 1, message: 'Value out of range (-256)' },
    { name: '8bit に収まらない負の DB', source: ' NOP\n DB -129\n', line: 2, message: 'Value out of range (-129)' },
    { name: 'ASCII でない文字の DB', source: ' NOP\n DB "あ"\n', line: 2, message: 'Value out of range (12354)' },
    { name: '範囲外の .ENT', source: ' NOP\n .ENT 0x12345\n', line: 2, message: 'Entry address out of range: 0x12345' },
    { name: '負の .ENT', source: ' .ENT -1\n NOP\n', line: 1, message: 'Entry address out of range: -1' },
    // --- ライブラリが誤りにせずに、違うバイト列にする括弧（アダプタが見つける。S2a-12 (j)）
    { name: '閉じていない括弧（バイトを出力しなかった）', source: ' NOP\n LD A,(0x8000\n HALT\n', line: 2, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧（LD A,(HL）', source: ' LD A,(HL\n NOP\n', line: 1, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧（中身なし）', source: ' NOP\n NOP\n LD A,(\n', line: 3, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧（変位が抜けた）', source: ' NOP\n LD A,(IX+1\n NOP\n', line: 2, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧（書き込み先の変位）', source: ' LD (IY+1,5\n HALT\n', line: 1, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧（別の命令になった BIT）', source: ' NOP\n BIT 0,(HL\n', line: 2, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧（別の命令になった RES）', source: ' RES 1,(HL\n NOP\n', line: 1, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧（小文字）', source: ' NOP\n ld a,(ix+1\n', line: 2, message: 'Unmatched parentheses in the operands' },
    { name: '余分な閉じ括弧（別の命令になった BIT）', source: ' NOP\n BIT 0,(HL))\n NOP\n', line: 2, message: 'Unmatched parentheses in the operands' },
    { name: '余分な閉じ括弧（同じバイト列だった）', source: ' LD A,(IX))\n', line: 1, message: 'Unmatched parentheses in the operands' },
    { name: '余分な開き括弧（バイトを出力しなかった）', source: ' NOP\n LD A,(HL)(\n', line: 2, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧（マクロの本体の行）', source: 'M1: .MACRO\n LD A,(HL\n .ENDM\n NOP\n M1\n', line: 2, message: 'Unmatched parentheses in the operands' },
    { name: '閉じていない括弧より前の行の誤り（範囲外の ORG）', source: ' ORG 0x10000\n LD A,(HL\n', line: 1, message: 'Address out of range: 0x10000' },
    { name: '閉じていない括弧より前の行の誤り（収まらない値）', source: ' LD HL,0x12345\n LD A,(IX+1\n', line: 1, message: 'Value out of range (291)' },
    { name: '閉じていない括弧より後ろの行の誤り', source: ' LD A,(IX+1\n ORG 0x10000\n LD HL,0x12345\n', line: 1, message: 'Unmatched parentheses in the operands' },
    // --- ライブラリが被演算子を読み違えた命令（アダプタが CPU の命令の表で見比べる。S2a-12 (k)）
    { name: '空の変位（次の命令のバイトを変位に取り込んでいた）', source: ' NOP\n LD A,(IX+)\n HALT\n', line: 2, message: 'Operands not understood (the assembler produced 0xDD 0x7E, which is not exactly one instruction)' },
    { name: '書き込み先の空の変位', source: ' LD (IY+),5\n HALT\n', line: 1, message: 'which is not exactly one instruction' },
    { name: 'BIT の対象が (BC)（SRL A になっていた）', source: ' NOP\n BIT 0,(BC)\n', line: 2, message: 'Operands not understood (the assembler produced SRL A)' },
    { name: 'RES の対象が (DE)（RES 0,A になっていた）', source: ' RES 1,(DE)\n NOP\n', line: 1, message: 'Operands not understood (the assembler produced RES 0,A)' },
    { name: 'BIT の対象の括弧の中の空白', source: ' BIT 2,( HL )\n', line: 1, message: 'Operands not understood (the assembler produced BIT 1,A)' },
    { name: 'SET の対象の書き忘れ', source: ' NOP\n NOP\n SET 2,\n', line: 3, message: 'Operands not understood (the assembler produced SET 1,A)' },
    { name: 'メモリからメモリへの LD（HALT になっていた）', source: ' NOP\n LD (HL),(HL)\n NOP\n', line: 2, message: 'Operands not understood (the assembler produced HALT)' },
    { name: 'メモリからメモリへの LD（インデックス）', source: ' LD (HL),(IX+1)\n', line: 1, message: 'Operands not understood (the assembler produced 0xDD 0x76 0x01, which is not exactly one instruction)' },
    { name: '変位のある JP（変位を捨てていた）', source: ' JP (IX+1)\n', line: 1, message: 'Operands not understood (the assembler produced JP (IX))' },
    { name: '(IX) の後ろの式（捨てていた）', source: ' LD A,(IX)+1\n', line: 1, message: 'Operands not understood (the assembler produced LD A,(IX+0x00))' },
    { name: '空の飛び先（0 になっていた）', source: ' NOP\n JP ()\n', line: 2, message: 'Operands not understood (the assembler produced JP 0x0000)' },
    { name: '括弧で囲んだ飛び先', source: ' CALL (0x1234)\n', line: 1, message: 'Operands not understood (the assembler produced CALL 0x1234)' },
    { name: '16 進のビット番号（BIT 0,A になっていた）', source: ' BIT 0x07,A\n', line: 1, message: 'Bit number must be a decimal number 0-7' },
    { name: '式のビット番号', source: ' NOP\n BIT 1+1,A\n', line: 2, message: 'Bit number must be a decimal number 0-7' },
    { name: '名前のビット番号（NOP になっていた）', source: 'B3 EQU 3\n SET B3,A\n', line: 2, message: 'Bit number must be a decimal number 0-7' },
    { name: '範囲外のビット番号（RES 0,A になっていた）', source: ' BIT 8,A\n', line: 1, message: 'Bit number must be a decimal number 0-7' },
    { name: '命令の被演算子の DUP', source: ' LD A,1 DUP (A,2)(\n HALT\n', line: 1, message: 'DUP is supported only as the entire operand list of DB or DW' },
    { name: '括弧が釣り合っていても、バイトを出力しない（空の番地）', source: ' LD A,()\n HALT\n', line: 1, message: 'Unexpected assembler output: an instruction emitted no bytes' },
    { name: '括弧が釣り合っていても、バイトを出力しない（番地の後ろの式）', source: ' NOP\n LD A,(1)+2\n', line: 2, message: 'Unexpected assembler output: an instruction emitted no bytes' },
    { name: '見比べた誤りより前の行の誤り', source: ' LD HL,0x12345\n BIT 0,(BC)\n', line: 1, message: 'Value out of range (291)' },
  ];

  it.each(cases)('$name → $line 行目', async ({ source, line, message }) => {
    const error = await assembleError(source);
    expect(error.message).toContain(message);
    expect(error.line).toBe(line);
  });

  it.each(cases)('$name: 改行が CRLF でも同じエラーになる', async ({ source }) => {
    const lf = await assembleError(source);
    expect(await assembleError(source.replace(/\n/g, '\r\n'))).toEqual(lf);
  });

  it('どの場合も、行番号はソースの行数に収まっている', async () => {
    for (const { name, source } of cases) {
      const error = await assembleError(source);
      const lineCount = source.split('\n').length;
      expect(error.line, name).toBeGreaterThanOrEqual(1);
      expect(error.line, name).toBeLessThanOrEqual(lineCount);
    }
  });

  it('誤りが複数あっても、返すのは最初の 1 件', async () => {
    const result = await assembler.assemble(' FOO\n LD A,300\n JP NOWHERE\n BAR 1\n');
    expect(result).toEqual({
      ok: false,
      errors: [{ line: 1, message: expect.stringContaining('FOO') }],
    });
  });

  it('条件付きアセンブルで飛ばした側と重なっても、誤りにしない', async () => {
    const program = await assembleOk(' .IF 0\n DB 1,2,3\n .ENDIF\n DB 9\n');
    expect(segmentsOf(program)).toEqual([{ address: 0x0000, bytes: [9] }]);
  });

  it('どんな文字列を渡しても、Promise は reject しない', async () => {
    const sources = [
      '???',
      ':::',
      '"',
      "'",
      '(((',
      ' LD',
      ' LD ,',
      ' ORG',
      ' .ENT',
      ' DB',
      ' .MACRO',
      ' .ENDM',
      ' .IF',
      ' .ENDIF',
      ' .ELSE',
      ' .INCLUDE',
      ' .INCBIN',
      ' .PRAGMA MODULE\n NOP',
      ' .CPU 6502\n NOP',
      '\u0000',
      '🙂',
      'A: B: C:',
      '1: NOP',
      ' JP (BC)',
      ' LD A,1/0',
      'X: EQU X',
      'X: EQU Y\nY: EQU X',
      ' DS -1',
      ' DS 0x20000\n NOP',
      ' ORG 0xFFFF\n DS 5\n NOP',
      'LONG: ' + 'DB 1\n'.repeat(3),
    ];
    for (const source of sources) {
      const result = await assembler.assemble(source);
      expect(typeof result.ok, JSON.stringify(source)).toBe('boolean');
      if (!result.ok) {
        expect(result.errors, JSON.stringify(source)).toHaveLength(1);
        expect(typeof result.errors[0]!.message).toBe('string');
        expect(result.errors[0]!.message.length).toBeGreaterThan(0);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 繰り返しの呼び出し
// ---------------------------------------------------------------------------

describe('Asm80Adapter: 繰り返しの呼び出し', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('同じソースは、何度アセンブルしても同じ結果になる', async () => {
    const first = summarize(await assembleOk(HELLO));
    for (let i = 0; i < 3; i++) {
      expect(summarize(await assembleOk(HELLO))).toEqual(first);
    }
  });

  it('エラーの後も、正しいソースをアセンブルできる（前の呼び出しの状態が残らない）', async () => {
    const before = summarize(await assembleOk(HELLO));
    await assembleError(' FOO\n');
    await assembleError(' JR FAR\n DS 300\nFAR: HALT\n');
    await assembleError('X: NOP\nX: NOP\n');
    await assembleError(' .INCLUDE a.asm\n');
    expect(summarize(await assembleOk(HELLO))).toEqual(before);
  });

  it('前のソースのラベルは、次のソースからは見えない', async () => {
    await assembleOk('ONLYHERE: NOP\n');
    const error = await assembleError(' JP ONLYHERE\n');
    expect(error.message).toContain('undefined variable: ONLYHERE');
  });

  it('同時に呼んでも、順に呼んだときと同じ結果になる', async () => {
    const sources = Array.from(
      { length: 12 },
      (_, i) => ` ORG ${i * 16}\nL${i}: LD A,${i}\n JP L${i}\n DB "s${i}"\n`,
    );
    const sequential = [];
    for (const source of sources) {
      sequential.push(summarize(await assembleOk(source)));
    }
    const concurrent = await Promise.all(sources.map((source) => assembleOk(source)));
    expect(concurrent.map(summarize)).toEqual(sequential);
  });

  it('成功と失敗を同時に呼んでも、互いに影響しない', async () => {
    const [bad, good, far] = await Promise.all([
      assembler.assemble(' FOO\n'),
      assembler.assemble(HELLO),
      assembler.assemble(' JR FAR\n DS 300\nFAR: HALT\n'),
    ]);
    expect(bad).toMatchObject({ ok: false, errors: [{ line: 1 }] });
    expect(far).toMatchObject({ ok: false, errors: [{ line: 1 }] });
    expect(good.ok && summarize(good.program)).toEqual(summarize(await assembleOk(HELLO)));
  });

  it('返したバイト列を書き換えても、次の結果に影響しない', async () => {
    const first = await assembleOk(HELLO);
    first.segments[0]!.bytes.fill(0xEE);
    const second = await assembleOk(HELLO);
    expect(second.segments[0]!.bytes[0]).toBe(0x31);
  });

  it('別々に作ったアダプタも、同じ結果を返す', async () => {
    const other = createAsm80Adapter();
    const result = await other.assemble(HELLO);
    expect(result.ok && summarize(result.program)).toEqual(summarize(await assembleOk(HELLO)));
  });
});

// ---------------------------------------------------------------------------
// ボードとの結合
// ---------------------------------------------------------------------------

describe('Asm80Adapter: ボードで実行する', () => {
  it('アセンブルした結果を、そのまま Board.loadProgram に渡して実行できる', async () => {
    const board = new Board();
    board.loadProgram(await assembleOk(HELLO));

    const summary = runBatch(board, { maxSteps: 1000 });

    expect(summary.stopReason).toBe('halted');
    expect(board.uart.takeOutput()).toEqual(ascii('HELLO'));
    // DW と DB もメモリに置かれている
    expect(board.memory.peek(0x0026)).toBe(0x34);
    expect(board.memory.peek(0x002D)).toBe(0xFF);
  });

  it('実行中の PC は、いつも対応表の「命令」の行の先頭を指している', async () => {
    const program = await assembleOk(HELLO);
    const board = new Board();
    board.loadProgram(program);

    const visited = new Set<number>();
    for (let i = 0; i < 1000 && !board.cpu.halted; i++) {
      const entry = program.sourceMap.entryAt(board.cpu.pc);
      expect(entry).toMatchObject({ address: board.cpu.pc, kind: 'code' });
      visited.add(entry!.line);
      board.step();
    }

    expect(board.cpu.halted).toBe(true);
    expect([...visited].sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('RAM に置いたプログラムは .ENT から始まり、ラベルの値でメモリを読める', async () => {
    const program = await assembleOk(
      [
        '        ORG  0x8000',
        'TABLE:  DB   0x3F,0x06,0x5B,0x4F',
        'RESULT: DB   0',
        'START:  LD   HL,TABLE+2',
        '        LD   A,(HL)',
        '        OUT  (0x12),A',
        '        LD   (RESULT),A',
        '        HALT',
        '        .ENT START',
      ].join('\n'),
    );
    const board = new Board();
    board.loadProgram(program);
    expect(board.cpu.pc).toBe(0x8005);

    expect(runBatch(board, { maxSteps: 100 }).stopReason).toBe('halted');

    expect(board.sevenSegment.digitAt(0)).toBe(0x5B);
    expect(board.memory.peek(program.symbols.get('RESULT')!)).toBe(0x5B);
  });

  it('ブレークポイントを、行番号から引いたアドレスに置ける', async () => {
    const program = await assembleOk(HELLO);
    const board = new Board();
    board.loadProgram(program);
    const address = program.sourceMap.addressOfLine(8)!; // OUT (0x00),A

    const summary = runBatch(board, { maxSteps: 1000, breakpoints: new Set([address]) });

    expect(summary.stopReason).toBe('breakpoint');
    expect(board.cpu.pc).toBe(0x000A);
    expect(board.cpu.getState().A).toBe('H'.charCodeAt(0));
    expect(board.uart.takeOutput()).toEqual([]);
  });

  it('ROM に置いたプログラムは、自分のデータを書き換えられない', async () => {
    const program = await assembleOk(
      [' ORG 0x0000', ' LD A,0x99', ' LD (VALUE),A', ' HALT', 'VALUE: DB 0x11'].join('\n'),
    );
    const board = new Board();
    board.loadProgram(program);

    runBatch(board, { maxSteps: 100 });

    expect(board.memory.peek(program.symbols.get('VALUE')!)).toBe(0x11);
  });
});
