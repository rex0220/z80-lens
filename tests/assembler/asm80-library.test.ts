import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compile } from '@asm80/core';
import { parseLine } from '@asm80/core/parseLine.js';
import { Z80_MNEMONICS } from '../../src/assembler';

// @asm80/core について、アダプタ（src/assembler/asm80-adapter.ts）が前提にしていることを確かめる。
//
// このライブラリは型定義が無く、アダプタは文書に無いフィールドやオプションも使っている。
// 版を上げてここのテストが落ちたら、アダプタの前提を見直すこと。
// 「ライブラリが検査しない」ことを確かめるテストが落ちた場合は、ライブラリ側が直ったということなので、
// アダプタの検査（src/assembler/program-builder.ts と、asm80-adapter.ts の命令の行の検査）と
// 重複していないかを見直す。

const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface DumpRow {
  numline?: number;
  addr?: number;
  lens?: unknown[];
  opcode?: string;
  ifskip?: boolean;
  macro?: string | null;
  params?: unknown;
  paramstring?: unknown;
  remark?: unknown;
  line?: unknown;
  oldline?: unknown;
}

interface CompileResult {
  dump: DumpRow[];
  vars: Record<string, unknown>;
  opts: { ENT: number | null };
}

interface LibraryLine {
  numline?: number;
}

interface LibraryError {
  msg?: string;
  s?: LibraryLine | string;
  wline?: LibraryLine;
}

async function compileOk(source: string): Promise<CompileResult> {
  return (await compile(source, fileSystem, { assembler: 'z80' })) as CompileResult;
}

async function compileThrown(source: string, relaxed = false): Promise<unknown> {
  try {
    await compile(source, fileSystem, { assembler: 'z80', relaxed });
  } catch (thrown) {
    return thrown;
  }
  throw new Error('unexpected success');
}

/** バイトを出力する行だけを、[行, アドレス, バイト列] にする。 */
function emitted(result: CompileResult): [number | undefined, number | undefined, unknown[]][] {
  return result.dump
    .filter((row) => Array.isArray(row.lens) && row.lens.length > 0)
    .map((row) => [row.numline, row.addr, row.lens!]);
}

function readJson(relativePath: string): Record<string, unknown> {
  const path = fileURLToPath(new URL(relativePath, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

describe('@asm80/core: 版の固定', () => {
  it('package.json は、範囲ではなく 1 つの版を指定している', () => {
    const dependencies = readJson('../../package.json')['dependencies'] as Record<string, string>;
    expect(dependencies['@asm80/core']).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('入っている版は、package.json の指定と同じ', () => {
    const dependencies = readJson('../../package.json')['dependencies'] as Record<string, string>;
    const installed = readJson('../../node_modules/@asm80/core/package.json');
    expect(installed['version']).toBe(dependencies['@asm80/core']);
    expect(installed['license']).toBe('MIT');
  });
});

describe('@asm80/core: 成功したときの形', () => {
  it('dump の行は numline（1 始まり）・addr・lens を持つ', async () => {
    const result = await compileOk('; comment\n ORG 0x10\nGO: LD A,1\n\n HALT\n');
    expect(emitted(result)).toEqual([
      [3, 0x10, [0x3E, 0x01]],
      [5, 0x12, [0x76]],
    ]);
  });

  it('バイトを出力しない行（ORG・EQU・DS・ラベルだけ）は、lens を持たない', async () => {
    const result = await compileOk(' ORG 0x10\nX: EQU 5\nBUF: DS 3\nL:\n');
    expect(emitted(result)).toEqual([]);
  });

  it('opcode は大文字のニーモニック。DEFB / DEFW は DB / DW になる', async () => {
    const result = await compileOk(' ld a,1\n defb 1\n defw 1\n db 1\n');
    expect(result.dump.filter((row) => row.lens).map((row) => row.opcode)).toEqual([
      'LD',
      'DB',
      'DW',
      'DB',
    ]);
  });

  it('16bit の値を並べる疑似命令は、どの書き方でも opcode が DW になる', async () => {
    const result = await compileOk(' DW 1\n DEFW 1\n .DW 1\n .WORD 1\n dw 1\n');
    expect(result.dump.map((row) => row.opcode)).toEqual(['DW', 'DW', 'DW', 'DW', 'DW']);
  });

  it('ORG の行は、opcode が .ORG になり、指定したアドレスを addr に持つ', async () => {
    const result = await compileOk(' ORG 0x8000\n NOP\n .ORG 0x10\n org 0x20\n');
    expect(
      result.dump
        .filter((row) => row.opcode === '.ORG')
        .map((row) => [row.numline, row.addr, row.lens]),
    ).toEqual([
      [1, 0x8000, undefined],
      [3, 0x0010, undefined],
      [4, 0x0020, undefined],
    ]);
  });

  it('.ENT の値は opts.ENT に入り、行の opcode は .ENT。無ければ null', async () => {
    const withEntry = await compileOk(' ORG 0x8000\n NOP\n .ENT $\n');
    expect(withEntry.opts.ENT).toBe(0x8001);
    expect(withEntry.dump.find((row) => row.opcode === '.ENT')?.numline).toBe(3);
    expect((await compileOk(' NOP\n')).opts.ENT).toBeNull();
  });

  it('vars は、ラベルの値のほかに内部用の項目（_PC、__PRAGMAS、NAME$、NAME$$seg）を持つ', async () => {
    const { vars } = await compileOk('START: NOP\nTEN: EQU 10\n');
    expect(vars).toMatchObject({ START: 0, TEN: 10 });
    expect(Object.keys(vars).sort()).toEqual(
      ['__PRAGMAS', '_PC', 'START', 'START$', 'START$$seg', 'TEN', 'TEN$'].sort(),
    );
  });

  it('`__` で始まるラベルも定義でき、vars にそのままの名前で入る', async () => {
    const { vars } = await compileOk(' ORG 0x4567\n__USER: NOP\n JP __USER\n');
    expect(vars).toMatchObject({ __USER: 0x4567 });
  });

  it('条件付きアセンブルで飛ばした行にも lens が付き、ifskip が真になる', async () => {
    const result = await compileOk(' .IF 0\n NOP\n .ENDIF\n HALT\n');
    expect(result.dump.filter((row) => row.lens).map((row) => [row.numline, row.ifskip === true])).toEqual([
      [2, true],
      [4, false],
    ]);
  });

  it('マクロを展開した行の numline は、マクロの本体の行', async () => {
    const result = await compileOk('M: .MACRO\n INC A\n .ENDM\n M\n M\n');
    expect(emitted(result)).toEqual([
      [2, 0, [0x3C]],
      [2, 1, [0x3C]],
    ]);
  });

  it('params は、分けた被演算子。コメントは除かれ、文字・文字列の定数は "…" に書き直される', async () => {
    const result = await compileOk(" LD A,')' ; (\n EX AF,AF'\n NOP\n LD A,(IX+'(')\n CP \"(\"\n");
    expect(result.dump.map((row) => [row.numline, row.params])).toEqual([
      [1, ['A', '")"']],
      [2, ['AF', "AF'"]],
      [3, []],
      [4, ['A', '(IX+"(")']],
      [5, ['"("']],
    ]);
  });

  it('文字・文字列の定数の中に " は書けない（params の定数の中に " は無い）', async () => {
    for (const source of [` LD A,'"'\n`, ` LD A,"\\""\n`, ` CP '"'+1\n`]) {
      expect(await compileThrown(source), source).toMatchObject({ error: { msg: expect.any(String) } });
    }
  });

  it('Z80 の命令表のニーモニックは、アダプタ側の表と一致する', async () => {
    const library = (await import('@asm80/core')) as unknown as {
      asm: { cpus: { cpu: string; set: object; set2: object }[] };
    };
    const z80 = library.asm.cpus.find(({ cpu }) => cpu === 'z80')!;
    // CAL2 / JP2 / JR2 は、ライブラリの内部用の項目
    const names = [...Object.keys(z80.set), ...Object.keys(z80.set2)].filter(
      (name) => !/2$/.test(name),
    );
    expect(names.sort()).toEqual([...Z80_MNEMONICS].sort());
  });
});

describe('@asm80/core: ライブラリが検査しないこと（アダプタが検査する理由）', () => {
  it('0xFFFF を越えるアドレス・負のアドレスを、そのまま返す', async () => {
    expect(emitted(await compileOk(' ORG 0x10000\n NOP\n'))).toEqual([[2, 0x10000, [0x00]]]);
    expect(emitted(await compileOk(' ORG -1\n NOP\n'))).toEqual([[2, -1, [0x00]]]);
  });

  it('重なる出力を、そのまま返す', async () => {
    expect(emitted(await compileOk(' ORG 0\n DB 1,2,3\n ORG 1\n DB 9\n'))).toEqual([
      [2, 0, [1, 2, 3]],
      [4, 1, [9]],
    ]);
  });

  it('16bit に収まらない値は、上位バイトが 255 を越えたまま返る', async () => {
    expect(emitted(await compileOk(' LD HL,0x12345\n'))).toEqual([[1, 0, [0x21, 0x45, 0x123]]]);
    expect(emitted(await compileOk(' DW 65536\n'))).toEqual([[1, 0, [0x00, 0x100]]]);
  });

  it('負の値は、負のまま返ることがある（-128〜-1 は 2 の補数として受け取る）', async () => {
    expect(emitted(await compileOk(' DB -1\n DW -1\n LD HL,-1\n'))).toEqual([
      [1, 0, [-1]],
      [2, 1, [-1, -1]],
      [3, 3, [0x21, 0xFF, -1]],
    ]);
  });

  it('DW の負の値は「下位 = 値 % 256、上位 = floor(値 / 256)」で返り、下位は -255 まで下がる', async () => {
    expect(emitted(await compileOk(' DW -129\n DW -32767\n DW -256,-32768\n DW -32769\n'))).toEqual([
      [1, 0, [-129, -1]],
      [2, 2, [-255, -128]],
      [3, 4, [-0, -1, -0, -128]],
      [4, 8, [-1, -129]],
    ]);
    // 命令の 16bit の即値は、下位が 0〜255 になっている（直すのは DW だけでよい）。
    expect(emitted(await compileOk(' LD HL,-129\n LD (-32767),HL\n'))).toEqual([
      [1, 0, [0x21, 0x7F, -1]],
      [2, 3, [0x22, 0x01, -128]],
    ]);
  });

  it('後ろの ORG で範囲内へ戻すと、範囲外の ORG は出力のアドレスに現れない', async () => {
    const result = await compileOk(' ORG 0x10000\n ORG 0\n NOP\n');
    expect(emitted(result)).toEqual([[3, 0, [0x00]]]);
    expect(result.dump[0]).toMatchObject({ opcode: '.ORG', numline: 1, addr: 0x10000 });
  });

  it('範囲外の .ENT を、そのまま返す', async () => {
    expect((await compileOk(' .ENT 0x12345\n NOP\n')).opts.ENT).toBe(0x12345);
  });

  it('ビット番号を 10 進の数字としてだけ読み、0〜7 かを確かめない（名前なら 0 のバイト 1 つ）', async () => {
    const result = await compileOk('B3 EQU 3\n BIT 0x07,A\n BIT 1+1,A\n BIT 8,A\n BIT 07,A\n BIT B3,A\n');
    expect(emitted(result)).toEqual([
      [2, 0, [0xCB, 0x47]], // BIT 0,A
      [3, 2, [0xCB, 0x4F]], // BIT 1,A
      [4, 4, [0xCB, 0x87]], // RES 0,A
      [5, 6, [0xCB, 0x7F]], // BIT 7,A（正しい）
      [6, 8, [0x00]], // NOP
    ]);
  });

  it('DUP は被演算子を丸ごと置き換え、paramstring にだけ残る（データの行では、並べる値を繰り返す）', async () => {
    const result = await compileOk(' LD A,1 DUP (A,2)(\n DB 3 DUP (1)\n');
    expect(result.dump.map((row) => [row.numline, row.params, row.paramstring, row.lens])).toEqual([
      [1, ['A', '2'], 'A,1 DUP (A,2)(', [0x3E, 0x02]],
      [2, ['1', '1', '1'], '3 DUP (1)', [0x01, 0x01, 0x01]],
    ]);
  });

  it('被演算子を読み違えて、違う命令や、1 つの命令にならないバイト列を返す', async () => {
    const result = await compileOk(
      ' LD A,(IX+)\n BIT 0,(BC)\n RES 1,(DE)\n BIT 2,( HL )\n LD (HL),(HL)\n JP (IX+1)\n LD A,(IX)+1\n JP ()\n CALL (0x1234)\n LD A,()\n',
    );
    expect(result.dump.map((row) => [row.numline, row.lens ?? null])).toEqual([
      [1, [0xDD, 0x7E]], // 変位が無い（次のバイトを変位として読む）
      [2, [0xCB, 0x3F]], // SRL A
      [3, [0xCB, 0x87]], // RES 0,A
      [4, [0xCB, 0x4F]], // BIT 1,A
      [5, [0x76]], // HALT
      [6, [0xDD, 0xE9]], // JP (IX)
      [7, [0xDD, 0x7E, 0x00]], // +1 を捨てる
      [8, [0xC3, 0x00, 0x00]], // JP 0
      [9, [0xCD, 0x34, 0x12]], // CALL 0x1234（括弧を外す）
      [10, null], // バイトを出力しない
    ]);
  });

  it('レジスタと同じ名前の定数があると、括弧の中の空白で、レジスタの間接の指定を番地・ポートの指定にする', async () => {
    const result = await compileOk('HL EQU 0x4000\nC EQU 5\n LD A,(HL)\n LD A,( HL )\n IN A,(C)\n IN A,( C )\n');
    expect(emitted(result)).toEqual([
      [3, 0, [0x7E]],
      [4, 1, [0x3A, 0x00, 0x40]], // LD A,(0x4000)
      [5, 4, [0xED, 0x78]],
      [6, 6, [0xDB, 0x05]], // IN A,(0x05)
    ]);
  });

  it('CPU が実装しない ED 70・ED 71 は IN F,(C)・OUT (C),F と書く。空の変位とメモリどうしの転送は DD 76 になる', async () => {
    const result = await compileOk(' IN F,(C)\n OUT (C),F\n LD (HL),(IX+)\n');
    expect(emitted(result)).toEqual([
      [1, 0, [0xED, 0x70]],
      [2, 2, [0xED, 0x71]],
      [3, 4, [0xDD, 0x76]],
    ]);
  });

  it('数の後ろの B・Q・O は 2 進・8 進。0b で始まる書き方や、桁に使えない数字は、別の値に読む', async () => {
    const result = await compileOk(' RST 111000B\n RST 70Q\n RST 70o\n IM 10b\n RST 0b111000\n IM 12B\n IM 18Q\n');
    expect(emitted(result)).toEqual([
      [1, 0, [0xFF]],
      [2, 1, [0xFF]],
      [3, 2, [0xFF]],
      [4, 3, [0xED, 0x5E]],
      [5, 5, [0xC7]], // RST 0x00
      [6, 6, [0xED, 0x56]], // IM 1
      [7, 8, [0xED, 0x56]], // IM 1
    ]);
  });

  it('マクロの呼び出しの引数の DUP は、展開する前に置き換える。呼び出しの行は「*Macro unroll:」の行に残る', async () => {
    const result = await compileOk('M1: .MACRO\n BIT %%1,%%2\n .ENDM\n M1 7,1 DUP (2,A) ; note\n NOP\n');
    const index = result.dump.findIndex((row) => typeof row.remark === 'string' && row.remark.startsWith('*Macro unroll:'));
    expect(result.dump[index]?.remark).toBe('*Macro unroll:  M1 7,1 DUP (2,A) ; note');
    expect(result.dump.slice(index + 1).map((row) => [row.numline, row.macro ?? null, row.paramstring ?? null, row.lens])).toEqual([
      [2, 'M1', '2,A', [0xCB, 0x57]], // BIT 2,A（本体の行。呼び出しの DUP は残らない）
      [5, null, null, [0x00]],
    ]);
  });

  it('命令の行は、被演算子があれば paramstring を持つ（マクロ・.REPT・.IF・.PHASE の中も）。被演算子の無い命令には無い', async () => {
    const result = await compileOk(
      'M1: .MACRO\n LD A,%%1\n .ENDM\n M1 5\n .REPT 2\n ADD A,B\n .ENDM\n .IF 1\n OUT (0x10),A\n .ENDIF\n .PHASE 0x8000\n JP $\n .DEPHASE\n NOP\n',
    );
    const instructions = result.dump.filter((row) => typeof row.opcode === 'string' && Z80_MNEMONICS.has(row.opcode));
    expect(instructions.map((row) => [row.opcode, typeof row.paramstring])).toEqual([
      ['LD', 'string'],
      ['ADD', 'string'],
      ['ADD', 'string'],
      ['OUT', 'string'],
      ['JP', 'string'],
      ['NOP', 'undefined'],
    ]);
  });

  it('.REPT の本体の行は、.ENDM の行の番号で返る', async () => {
    const result = await compileOk(' NOP\n .REPT 2\n BIT 7,A\n .ENDM\n');
    expect(emitted(result)).toEqual([
      [1, 0, [0x00]],
      [4, 1, [0xCB, 0x7F]],
      [4, 3, [0xCB, 0x7F]],
    ]);
  });

  it('マクロの印の行には、行番号・行の文・名前が無い（.IF 0 の中では ifskip が付く）', async () => {
    const result = await compileOk('M1: .MACRO\n NOP\n .ENDM\n M1\n .IF 0\n M1\n .ENDIF\n');
    const markers = result.dump.filter((row) => typeof row.remark === 'string' && row.remark.startsWith('*Macro unroll: '));
    expect(markers.map((row) => [row.numline, row.line, row.opcode, row.ifskip === true])).toEqual([
      [undefined, undefined, undefined, false],
      [undefined, undefined, undefined, true],
    ]);
  });

  it('コロンの無いラベルの行は、DUP を置き換えた後で「J: …」と読み直すので、出力に DUP が残らない', async () => {
    const result = await compileOk('J 1 DUP (DB 3),9\n');
    const row = result.dump.find((item) => item.opcode === 'DB');
    expect([row?.numline, row?.line, row?.oldline, row?.paramstring, row?.lens]).toEqual([
      1,
      'J: DB 3',
      'J 1 DUP (DB 3),9', // 9 は消える
      '3',
      [0x03],
    ]);
  });

  it('被演算子の括弧が釣り合わない命令を、違うバイト列にする（または、バイトを出力しない）', async () => {
    const result = await compileOk(
      ' LD A,(IX+1\n LD (IY+1,5\n BIT 0,(HL\n BIT 0,(HL))\n RES 1,(HL\n LD A,(IX))\n LD A,(0x8000\n LD A,(HL)(\n NOP\n',
    );
    expect(result.dump.map((row) => [row.numline, row.lens ?? null])).toEqual([
      [1, [0xDD, 0x7E]], // 正しくは DD 7E 01（変位が抜けた）
      [2, [0xFD, 0x36, 0x05]], // 正しくは FD 36 01 05
      [3, [0xCB, 0x3F]], // SRL A（正しくは CB 46）
      [4, [0xCB, 0x3F]],
      [5, [0xCB, 0x87]], // RES 0,A（正しくは CB 8E）
      [6, [0xDD, 0x7E, 0x00]], // 余分な閉じ括弧は、たまたま正しいバイト列
      [7, null], // 3 バイトの場所だけ取って、何も出力しない
      [8, null],
      [9, [0x00]],
    ]);
  });
});

describe('@asm80/core: parseLine（アダプタが、ライブラリと同じ読み方で DUP を探すために使う）', () => {
  // アダプタと同じく、命令を知らない CPU と、どの名前もマクロとして答える表を渡す。
  const noInstructions = { parseOpcode: (): null => null };
  const anyNameIsMacro: unknown = new Proxy({}, { get: () => [[]] });

  function read(line: string): unknown[] {
    const statement: Record<string, unknown> = { line, numline: 1, addr: null };
    parseLine(statement, anyNameIsMacro, { assembler: noInstructions });
    return [statement['opcode'], statement['paramstring'], statement['params']];
  }

  it.each<[string, unknown, unknown, unknown]>([
    // ラベルと名前を除いた被演算子。DUP があれば、被演算子の全体を繰り返しに置き換える（前後の値は消える）。
    [' DB 5,2 DUP (3)', 'DB', '5,2 DUP (3)', ['3', '3']],
    ['@L: M1 1 DUP (2,A)', 'M1', '1 DUP (2,A)', ['2', 'A']],
    ['L 7,1 DUP (M1 2,A),9', 'L', '7,1 DUP (M1 2,A),9', ['M1 2', 'A']],
    // {…} と "…" は記号に置き換えてから見る。{005} の記号は数字で終わるので、DUP の回数になる。
    [' M1 7,{005} DUP (2,A)', 'M1', '7,00bbMDA1 DUP (2,A)', ['2', 'A']],
    [' M1 7,A,{;},1 DUP (2,A)', 'M1', '7,A,00bbOw==,1 DUP (2,A)', ['2', 'A']],
    [' M1 7,A,{1 DUP (2,A)}', 'M1', '7,A,00bbMSBEVVAgKDIsQSk=', ['7', 'A', '00bbMSBEVVAgKDIsQSk=']],
    [' M1 "x" DUP (3)', 'M1', '00ssIngi! DUP (3)', ['"x" DUP (3)']],
    ['M1DUP (3)', 'M1DUP', '(3)', ['(3)']],
    // ; から後ろは被演算子に入らない。
    [' DB 2 DUP (1,2) ; c', 'DB', '2 DUP (1,2) ', ['1', '2', '1', '2']],
    [' NOP ; 1 DUP (2)', 'NOP', undefined, []],
    [';*Macro unroll: M1 1 DUP (2,A)', undefined, undefined, []],
    // 別名は、名前をそろえる（DEFM は DS になる）。
    [' DEFB 2 DUP (3)', 'DB', '2 DUP (3)', ['3', '3']],
    [' .WORD 2 DUP (3)', 'DW', '2 DUP (3)', ['3', '3']],
    [' DEFM 2 DUP (3)', 'DS', '2 DUP (3)', ['3', '3']],
  ])('%s', (line, opcode, paramstring, params) => {
    expect(read(line)).toEqual([opcode, paramstring, params]);
  });

  it('名前が命令でもマクロでもなく例外を投げても、paramstring は先に書き込まれている', () => {
    const statement: Record<string, unknown> = { line: ' FOO 1 DUP (2)', numline: 1, addr: null };
    expect(() => parseLine(statement, {}, { assembler: noInstructions })).toThrow();
    expect(statement['paramstring']).toBe('1 DUP (2)');
  });
});

describe('@asm80/core: 失敗したときの形', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('{ error: { msg, s, wline } } を投げる（Error ではない）。s は誤りのあった行', async () => {
    const thrown = (await compileThrown(' NOP\n FOO\n NOP\n')) as { error: LibraryError };
    expect(thrown).not.toBeInstanceOf(Error);
    expect(thrown.error.msg).toBe('Unrecognized instruction FOO');
    expect((thrown.error.s as LibraryLine).numline).toBe(2);
  });

  it('2 パス目の誤りでは、wline は無関係な行（1 パス目の最後の行）を指す。s が正しい', async () => {
    const thrown = (await compileThrown(' NOP\n JP NOWHERE\n NOP\n NOP\n')) as { error: LibraryError };
    expect(thrown.error.msg).toBe('undefined variable: NOWHERE');
    expect((thrown.error.s as LibraryLine).numline).toBe(2);
    expect(thrown.error.wline?.numline).toBe(4);
  });

  it('届かない相対ジャンプは、汎用のメッセージと無関係な行番号になり、理由はコンソールに出る', async () => {
    const thrown = (await compileThrown(' JR FAR\n DS 300\nFAR: HALT\n')) as { error: LibraryError };
    expect(thrown.error.msg).toMatch(/^Cannot evaluate line 3,/);
    expect(thrown.error.s).toBeUndefined();
    expect(thrown.error.wline?.numline).toBe(3);
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('relaxed では { errors: [...] } を投げ、届かない相対ジャンプの理由と行番号が残る', async () => {
    const thrown = (await compileThrown(' JR FAR\n DS 300\nFAR: HALT\n', true)) as {
      errors: LibraryError[];
    };
    expect(thrown.errors).toHaveLength(1);
    expect(thrown.errors[0]!.msg).toBe('Target is out of relative jump reach');
    expect(thrown.errors[0]!.wline?.numline).toBe(1);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('0xFFFF をまたいで回り込む相対ジャンプは、届かない扱いになる（16bit で回り込まない）', async () => {
    // 逆アセンブラは `0xFFFE` の `18 00` を `JR 0x0000` と表示するが、それを元の番地で
    // アセンブルし直すことはできない。
    for (const source of [' ORG 0xFFFE\n JR 0x0000\n', ' ORG 0\n DJNZ 0xFFFF\n']) {
      const thrown = (await compileThrown(source, true)) as { errors: LibraryError[] };
      expect(thrown.errors[0]!.msg, source).toBe('Target is out of relative jump reach');
    }
  });

  it('relaxed はラベルの二重定義を見逃す（だから成功・失敗の判定には使わない）', async () => {
    const source = 'X: NOP\nX: NOP\n';
    const strict = (await compileThrown(source)) as { error: LibraryError };
    expect(strict.error.msg).toBe('Redefine label X at line 2');
    await expect(compile(source, fileSystem, { assembler: 'z80', relaxed: true })).resolves.toBeDefined();
  });

  it('.INCLUDE と .INCBIN は readFile を呼び、その失敗の msg がエラーになる', async () => {
    const include = (await compileThrown(' NOP\n .INCLUDE a.asm\n')) as { error: LibraryError };
    expect(include.error.msg).toBe('no file: a.asm');
    // .INCLUDE はパスの前に処理されるので、行番号が付かない
    expect(include.error.wline).toBeUndefined();

    const incbin = (await compileThrown(' NOP\n .INCBIN b.bin\n')) as { error: LibraryError };
    expect(incbin.error.msg).toBe('no file: b.bin');
    expect(incbin.error.wline?.numline).toBe(2);
  });

  it('エラーの後も、次の呼び出しは正常に動く', async () => {
    await compileThrown(' FOO\n');
    expect(emitted(await compileOk(' NOP\n'))).toEqual([[1, 0, [0x00]]]);
  });
});
