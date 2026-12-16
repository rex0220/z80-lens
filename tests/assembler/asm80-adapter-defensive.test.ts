import { beforeEach, describe, expect, it, vi } from 'vitest';

// ライブラリが、前提と違うものを返した・投げた場合のアダプタの動きを確かめる。
// 本物のライブラリではこの経路を通せないので、ここでは @asm80/core を差し替える。
// 本物のライブラリを使ったテストは asm80-adapter.test.ts にある。

const compile = vi.hoisted(() => vi.fn());
vi.mock('@asm80/core', () => ({ compile }));

const { createAsm80Adapter } = await import('../../src/assembler');

const assembler = createAsm80Adapter();

/** `DUP` の誤り（S2a-12 (o)）。 */
const DUP_MESSAGE = 'DUP is supported only as the entire operand list of DB or DW';

interface CallOptions {
  assembler: string;
  relaxed?: boolean;
}

/** 本物のライブラリと同じく、行には分けた被演算子（`params`）が付いている。 */
function row(
  numline: unknown,
  addr: unknown,
  lens: unknown,
  opcode: unknown = 'DB',
  params: unknown = [],
) {
  // 本物のライブラリと同じく、被演算子のある行には、分ける前の被演算子（`paramstring`）を付ける。
  return Array.isArray(params) && params.length > 0
    ? { numline, addr, lens, opcode, params, paramstring: params.join(',') }
    : { numline, addr, lens, opcode, params };
}

function output(dump: unknown, extra: Record<string, unknown> = {}) {
  return { dump, vars: {}, opts: { ENT: null }, ...extra };
}

async function errorOf(source = ' NOP\n') {
  const result = await assembler.assemble(source);
  if (result.ok) {
    throw new Error('unexpected success');
  }
  expect(result.errors).toHaveLength(1);
  return result.errors[0]!;
}

beforeEach(() => {
  compile.mockReset();
});

describe('Asm80Adapter: ライブラリの呼び出し方', () => {
  it('Z80 を指定し、ファイルの読み出しを渡して 1 回だけ呼ぶ', async () => {
    compile.mockResolvedValue(output([]));

    await assembler.assemble(' NOP\n');

    expect(compile).toHaveBeenCalledTimes(1);
    const [source, fileSystem, options] = compile.mock.calls[0] as [
      string,
      { readFile: (name: string) => Promise<string> },
      CallOptions,
    ];
    expect(source).toBe(' NOP\n');
    expect(options).toEqual({ assembler: 'z80' });
    await expect(fileSystem.readFile('x.asm')).rejects.toEqual({
      msg: 'File inclusion is not supported (INCLUDE / INCBIN): x.asm',
      s: 'Unsupported',
    });
  });

  it('改行を LF にそろえてから渡す', async () => {
    compile.mockResolvedValue(output([]));
    await assembler.assemble(' NOP\r\n HALT\r DI\n\r\n');
    expect(compile.mock.calls[0]![0]).toBe(' NOP\n HALT\n DI\n\n');
  });

  it('呼び出しのたびに、新しいオプションのオブジェクトを渡す（ライブラリが書き換えるため）', async () => {
    compile.mockResolvedValue(output([]));
    await assembler.assemble('');
    await assembler.assemble('');
    expect(compile.mock.calls[0]![2]).not.toBe(compile.mock.calls[1]![2]);
    expect(compile.mock.calls[0]![1]).not.toBe(compile.mock.calls[1]![1]);
  });
});

describe('Asm80Adapter: 前提と違う出力', () => {
  it.each<{ name: string; result: unknown }>([
    { name: 'undefined', result: undefined },
    { name: 'null', result: null },
    { name: '文字列', result: 'ok' },
    { name: 'dump が無い', result: { vars: {}, opts: {} } },
    { name: 'dump が配列でない', result: { dump: {}, vars: {}, opts: {} } },
  ])('結果が $name なら、エラーにする', async ({ result }) => {
    compile.mockResolvedValue(result);
    expect(await errorOf()).toEqual({
      line: undefined,
      message: 'Unexpected assembler output: no dump',
    });
  });

  it('dump の行がオブジェクトでなければ、エラーにする', async () => {
    compile.mockResolvedValue(output([row(1, 0, [0x00]), 'row']));
    expect(await errorOf()).toEqual({
      line: undefined,
      message: 'Unexpected assembler output: a dump row is not an object',
    });
  });

  it.each([undefined, null, 0, -1, 1.5, '3'])(
    'バイトを出力する行の行番号が %s なら、エラーにする',
    async (numline) => {
      compile.mockResolvedValue(output([row(numline, 0, [0x00])]));
      expect(await errorOf()).toEqual({
        line: undefined,
        message: 'Unexpected assembler output: a line that emits bytes has no line number',
      });
    },
  );

  it.each([undefined, null, '0'])(
    'バイトを出力する行のアドレスが %s なら、その行のエラーにする',
    async (addr) => {
      compile.mockResolvedValue(output([row(4, addr, [0x00])]));
      expect(await errorOf()).toEqual({
        line: 4,
        message: 'Unexpected assembler output: a line that emits bytes has no address',
      });
    },
  );

  it.each<{ name: string; value: unknown }>([
    { name: '関数（未解決の式）', value: () => 0 },
    { name: 'null', value: null },
    { name: '文字列', value: 'A' },
    { name: 'undefined', value: undefined },
  ])('バイト列の中に $name があれば、その行のエラーにする', async ({ value }) => {
    compile.mockResolvedValue(output([row(1, 0, [0x00]), row(6, 1, [0x18, value])]));
    expect(await errorOf()).toEqual({
      line: 6,
      message: 'Unexpected assembler output: unresolved value',
    });
  });

  it.each(['0x8000', true, {}])('.ENT の値が数値でなければ、エラーにする（%s）', async (ENT) => {
    compile.mockResolvedValue(
      output([row(1, 0, [0x00], 'NOP'), { numline: 2, addr: 1, opcode: '.ENT' }], { opts: { ENT } }),
    );
    expect(await errorOf()).toEqual({
      line: 2,
      message: 'Unexpected assembler output: entry address is not a number',
    });
  });

  it('行番号の無い行・バイト列の無い行・空のバイト列の行は、出力しない行として読み飛ばす', async () => {
    compile.mockResolvedValue(
      output([
        { addr: 0 },
        { numline: 1, addr: 0, opcode: '.ORG' },
        { numline: 2, addr: 0, lens: [], opcode: 'DB' },
        { numline: 3, addr: 0, lens: 'not an array', opcode: 'DB' },
        row(4, 0, [0x76], 'HALT'),
      ]),
    );
    const result = await assembler.assemble('');
    expect(result.ok && result.program.sourceMap.entries).toEqual([
      { line: 4, address: 0, length: 1, kind: 'code' },
    ]);
  });

  it.each([
    { name: '下位が -129（DW -129）', lens: [-129, -1], bytes: [0x7F, 0xFF] },
    { name: '下位が -255（DW -32767）', lens: [-255, -128], bytes: [0x01, 0x80] },
    { name: '下位が -1', lens: [-1, -1], bytes: [0xFF, 0xFF] },
    { name: '下位が -0', lens: [-0, -1], bytes: [0x00, 0xFF] },
    { name: '2 つ目の値の下位', lens: [0x34, 0x12, -200, -2], bytes: [0x34, 0x12, 0x38, 0xFE] },
  ])('DW の行は、$name を下位 8bit のバイトにする', async ({ lens, bytes }) => {
    compile.mockResolvedValue(output([row(1, 0x10, lens, 'DW')]));
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.segments[0]!.bytes]).toEqual(bytes);
  });

  it.each([
    { name: '上位が -129（DW -32769）', lens: [-1, -129], value: -129 },
    { name: '上位が 256（DW 65536）', lens: [0, 256], value: 256 },
    { name: '下位が -256', lens: [-256, 0], value: -256 },
    { name: '下位が 256', lens: [256, 0], value: 256 },
    { name: '下位が整数でない', lens: [-128.5, 0], value: -128.5 },
    { name: '2 つ目の値の上位', lens: [-129, -1, 0, -200], value: -200 },
  ])('DW の行でも、$name は誤りのまま', async ({ lens, value }) => {
    compile.mockResolvedValue(output([row(3, 0, lens, 'DW')]));
    expect(await errorOf()).toEqual({ line: 3, message: `Value out of range (${value})` });
  });

  it.each(['DB', 'LD', 'dw', 'DWX', undefined])(
    'DW でない行（opcode が %s）の -129 は、誤りのまま',
    async (opcode) => {
      compile.mockResolvedValue(output([row(2, 0, [-129, -1], opcode)]));
      expect(await errorOf()).toEqual({ line: 2, message: 'Value out of range (-129)' });
    },
  );

  it('範囲外の .ORG の行は、その行のエラーにする（後ろの行が範囲内でも）', async () => {
    compile.mockResolvedValue(
      output([
        row(1, 0, [0x00], 'NOP'),
        { numline: 2, addr: 0x10000, opcode: '.ORG' },
        { numline: 3, addr: 0, opcode: '.ORG' },
        row(4, 1, [0x76], 'HALT'),
      ]),
    );
    expect(await errorOf()).toEqual({ line: 2, message: 'Address out of range: 0x10000' });
  });

  it('行番号の無い .ORG の行が範囲外なら、行不明のエラーにする', async () => {
    compile.mockResolvedValue(output([{ addr: -1, opcode: '.ORG' }]));
    expect(await errorOf()).toEqual({ line: undefined, message: 'Address out of range: -1' });
  });

  it.each<{ name: string; dumpRow: Record<string, unknown> }>([
    { name: '条件付きアセンブルで飛ばした行', dumpRow: { numline: 1, addr: 0x10000, opcode: '.ORG', ifskip: true } },
    { name: 'アドレスが数値でない行', dumpRow: { numline: 1, addr: '0x10000', opcode: '.ORG' } },
    { name: 'アドレスの無い行', dumpRow: { numline: 1, opcode: '.ORG' } },
    { name: 'opcode が .ORG でない行', dumpRow: { numline: 1, addr: 0x10000, opcode: 'ORG' } },
  ])('範囲外でも検査しない .ORG: $name', async ({ dumpRow }) => {
    compile.mockResolvedValue(output([dumpRow, row(2, 0, [0x76], 'HALT')]));
    const result = await assembler.assemble('');
    expect(result.ok && result.program.sourceMap.entries).toEqual([
      { line: 2, address: 0, length: 1, kind: 'code' },
    ]);
  });

  it('.ORG の行は、バイト列が付いていても出力しない', async () => {
    compile.mockResolvedValue(
      output([{ numline: 1, addr: 0x20, opcode: '.ORG', lens: [0xEE] }, row(2, 0x20, [0x76], 'HALT')]),
    );
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.segments[0]!.bytes]).toEqual([0x76]);
  });

  it('opcode が文字列でない行は、データとして扱う', async () => {
    compile.mockResolvedValue(output([row(1, 0, [0x00], undefined), row(2, 1, [0x00], 42)]));
    const result = await assembler.assemble('');
    expect(result.ok && result.program.sourceMap.entries.map(({ kind }) => kind)).toEqual([
      'data',
      'data',
    ]);
  });

  it('opts が無ければ、.ENT の指定なしとして扱う', async () => {
    compile.mockResolvedValue({ dump: [row(1, 0x10, [0x00], 'NOP')], vars: {} });
    const result = await assembler.assemble('');
    expect(result.ok && result.program.entry).toBe(0x10);
  });

  it('vars がオブジェクトでなければ、空の表にする', async () => {
    for (const vars of [undefined, null, 'x', 1]) {
      compile.mockResolvedValue({ dump: [], vars, opts: { ENT: null } });
      const result = await assembler.assemble('');
      expect(result.ok && result.program.symbols.size).toBe(0);
    }
  });

  it('vars のうち、数値でない項目と内部用の項目は表に入れない', async () => {
    compile.mockResolvedValue(
      output([], {
        vars: {
          __PRAGMAS: [],
          __AX: 16,
          __MX: 8,
          _PC: 5,
          GO: 0x100,
          GO$: 0x100,
          GO$$seg: 'CSEG',
          $: 3,
          _USER: 7,
          __USER: 8,
          __PRAGMAS2: 9,
          _PCX: 10,
          TEXT: 'abc',
          NAN: Number.NaN,
          INF: Number.POSITIVE_INFINITY,
          NEG: -1,
        },
      }),
    );
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.symbols]).toEqual([
      ['GO', 0x100],
      ['_USER', 7],
      ['__USER', 8],
      ['__PRAGMAS2', 9],
      ['_PCX', 10],
      ['NEG', -1],
    ]);
  });

  it('内部用の名前は、値が数値でも表に入れない', async () => {
    compile.mockResolvedValue(output([], { vars: { __PRAGMAS: 1, __AX: 16, __MX: 8, _PC: 5 } }));
    const result = await assembler.assemble('');
    expect(result.ok && result.program.symbols.size).toBe(0);
  });
});

describe('Asm80Adapter: 命令の行の検査（S2a-12 (j)）', () => {
  const UNMATCHED = 'Unmatched parentheses in the operands';

  it.each<{ name: string; lens: unknown; opcode: string }>([
    { name: 'バイト列が無い', lens: undefined, opcode: 'LD' },
    { name: '空のバイト列', lens: [], opcode: 'LD' },
    { name: 'バイト列が配列でない', lens: 'x', opcode: 'LD' },
    { name: '小文字の命令', lens: undefined, opcode: 'ld' },
  ])('命令の行で $name なら、その行のエラーにする', async ({ lens, opcode }) => {
    compile.mockResolvedValue(
      output([row(1, 0, [0x00], 'NOP'), row(2, 1, lens, opcode, ['A', '(0x8000)'])]),
    );
    expect(await errorOf()).toEqual({
      line: 2,
      message: 'Unexpected assembler output: an instruction emitted no bytes',
    });
  });

  it.each<{ name: string; params: unknown }>([
    { name: '無い', params: undefined },
    { name: 'null', params: null },
    { name: '文字列', params: 'A,B' },
    { name: '数値を含む', params: ['A', 2] },
  ])('命令の行の被演算子（params）が $name なら、その行のエラーにする', async ({ params }) => {
    compile.mockResolvedValue(
      output([row(1, 0, [0x00], 'NOP'), { numline: 3, addr: 1, lens: [0x78], opcode: 'LD', params }]),
    );
    expect(await errorOf()).toEqual({
      line: 3,
      message: 'Unexpected assembler output: an instruction has no operand list',
    });
  });

  it('データの行は、被演算子もバイト列も無くてよい', async () => {
    compile.mockResolvedValue(
      output([
        { numline: 1, addr: 0, opcode: 'DS' },
        { numline: 2, addr: 0, lens: [0x01], opcode: 'DB' },
        { numline: 3, addr: 1, lens: [0x02], opcode: 'DB', params: 'x' },
      ]),
    );
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.segments[0]!.bytes]).toEqual([0x01, 0x02]);
  });

  it.each<{ name: string; params: string[] }>([
    { name: '閉じていない', params: ['A', '(IX+1'] },
    { name: '余分な閉じ括弧', params: ['(HL))'] },
    { name: '閉じ括弧が先（数は合っている）', params: ['A', ')(HL'] },
    { name: '2 つの被演算子に分かれた括弧', params: ['(1', '2)'] },
    { name: '定数の外の閉じていない括弧', params: ['A', '(")"'] },
  ])('被演算子の括弧が釣り合わない（$name）なら、その行のエラーにする', async ({ params }) => {
    compile.mockResolvedValue(output([row(1, 0, [0x00], 'NOP'), row(2, 1, [0x7E], 'LD', params)]));
    expect(await errorOf()).toEqual({ line: 2, message: UNMATCHED });
  });

  it.each<{ name: string; opcode: string; params: string[]; lens: number[] }>([
    { name: '括弧なし', opcode: 'LD', params: ['A', 'B'], lens: [0x78] },
    { name: '入れ子', opcode: 'LD', params: ['A', '((1)+(2))'], lens: [0x3A, 0x03, 0x00] },
    { name: '定数の中の開き括弧', opcode: 'LD', params: ['A', '"("'], lens: [0x3E, 0x28] },
    { name: '定数の中の閉じ括弧', opcode: 'CP', params: ['")"'], lens: [0xFE, 0x29] },
    { name: '括弧の中の定数', opcode: 'LD', params: ['A', '(IX+")")'], lens: [0xDD, 0x7E, 0x29] },
    { name: '定数が 2 つ', opcode: 'LD', params: ['A', '"("+")"'], lens: [0x3E, 0x51] },
    { name: "AF'", opcode: 'EX', params: ['AF', "AF'"], lens: [0x08] },
  ])('被演算子の括弧が釣り合っていれば通る（$name）', async ({ opcode, params, lens }) => {
    compile.mockResolvedValue(output([row(1, 0, lens, opcode, params)]));
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.segments[0]!.bytes]).toEqual(lens);
  });

  it('括弧が釣り合わなければ、バイト列が無くても括弧のエラーにする', async () => {
    compile.mockResolvedValue(output([row(4, 0, undefined, 'LD', ['A', '(HL'])]));
    expect(await errorOf()).toEqual({ line: 4, message: UNMATCHED });
  });

  it('ソースの順で最初の誤りを返す（前の行の、組み立てで見つける誤りが先）', async () => {
    compile.mockResolvedValue(
      output([row(1, 0x10000, [0x00], 'NOP'), row(2, 0, [0x7E], 'LD', ['A', '(HL'])]),
    );
    expect(await errorOf()).toEqual({ line: 1, message: 'Address out of range: 0x10000' });
  });

  it('ソースの順で最初の誤りを返す（後ろの行の、組み立てで見つける誤りより先）', async () => {
    compile.mockResolvedValue(
      output([row(1, 0, undefined, 'LD', ['A', '(HL']), row(2, 0x10000, [0x00], 'NOP')]),
    );
    expect(await errorOf()).toEqual({ line: 1, message: UNMATCHED });
  });

  it('被演算子（params）に穴があれば、形が違う出力として、その行のエラーにする', async () => {
    const params = new Array<string>(2);
    params[0] = 'A';
    compile.mockResolvedValue(output([{ numline: 2, addr: 0, lens: [0x78], opcode: 'LD', params }]));
    expect(await errorOf()).toEqual({
      line: 2,
      message: 'Unexpected assembler output: an instruction has no operand list',
    });
  });

  it.each([
    { opcode: 'LD', params: ['A', '1'] },
    { opcode: 'DB', params: ['0x3E', '1'] },
  ])('バイト列に穴があれば、値の決まらない出力として、その行のエラーにする（$opcode）', async ({ opcode, params }) => {
    const lens = new Array<number>(2);
    lens[0] = 0x3E;
    compile.mockResolvedValue(output([row(3, 0, lens, opcode, params)]));
    expect(await errorOf()).toEqual({ line: 3, message: 'Unexpected assembler output: unresolved value' });
  });

  it.each(['1 DUP (A,2)(', '3dup(1)', 'A,2 DUP (B)'])(
    '命令の paramstring に DUP（%s）があれば、その行のエラーにする',
    async (paramstring) => {
      compile.mockResolvedValue(
        output([
          row(1, 0, [0x00], 'NOP'),
          { ...row(2, 1, [0x3E, 0x02], 'LD', ['A', '2']), paramstring },
        ]),
      );
      expect(await errorOf()).toEqual({ line: 2, message: DUP_MESSAGE });
    },
  );

  it.each([undefined, 42, null])(
    '被演算子のある命令の行に、文字列の paramstring が無ければ（%s）、前提と違う出力にする',
    async (paramstring) => {
      compile.mockResolvedValue(
        output([{ numline: 2, addr: 0, lens: [0x3E, 0x02], opcode: 'LD', params: ['A', '2'], paramstring }]),
      );
      expect(await errorOf()).toEqual({
        line: 2,
        message: 'Unexpected assembler output: an instruction has no operand text',
      });
    },
  );

  it('データの行の DUP と、DUP の形でない paramstring は通す', async () => {
    compile.mockResolvedValue(
      output([
        { ...row(1, 0, [0x01, 0x01, 0x01], 'DB', ['1', '1', '1']), paramstring: '3 DUP (1)' },
        { ...row(2, 3, [0x3E, 0x02], 'LD', ['A', 'DUP']), paramstring: 'A,DUP' },
        { ...row(3, 5, [0x3E, 0x03], 'LD', ['A', '3']), paramstring: 'A,3 DUP' },
        { ...row(4, 7, [0x3E, 0x04], 'LD', ['A', 'DUP(4)']), paramstring: 'A,DUP(4)' },
        { ...row(5, 9, [0x00], 'NOP', []), paramstring: 42 },
      ]),
    );
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.segments[0]!.bytes]).toEqual([
      0x01, 0x01, 0x01, 0x3E, 0x02, 0x3E, 0x03, 0x3E, 0x04, 0x00,
    ]);
  });

  describe('マクロの引数を入れてはじめて現れる DUP（S2a-12 (o)）', () => {
    // ソースに書いた行の `DUP` は、出力を読む前に `findDupMisuse` が断る（本物のライブラリのテストは
    // asm80-adapter.test.ts と stage2a-rereview4-*.test.ts）。ここで渡すソース（' NOP\n'）には `DUP` が無いので、
    // 出力の側の検査だけを見る。
    /** ライブラリがマクロを展開するときに、呼び出しの前に置く行（印の行）。行番号・行の文・名前が無い。 */
    const unroll = (call: string, extra: Record<string, unknown> = {}) => ({
      remark: `*Macro unroll: ${call}`,
      addr: 0,
      bytes: 0,
      ...extra,
    });
    /** マクロを展開した本体の行。本物のライブラリは、本体の最初の行だけに名前を入れ、2 行目からは null にする。 */
    const expanded = (
      line: number,
      addr: number,
      lens: number[],
      opcode: string,
      params: string[],
      macro: string | null = 'M2',
    ) => ({ ...row(line, addr, lens, opcode, params), macro });

    it.each([' M2 1 DUP (2,A)', 'LOOP: M2 1 dup(2,A) ; note', " M2 '(',2 DUP (A)", ' M2 7,{005} DUP (2,A)'])(
      '入れ子の呼び出し（%s）は、展開した本体の最初の行のエラーにする',
      async (call) => {
        compile.mockResolvedValue(
          output([row(1, 0, [0x00], 'NOP'), unroll(call), expanded(5, 1, [0xCB, 0x57], 'BIT', ['2', 'A'])]),
        );
        expect(await errorOf()).toEqual({ line: 5, message: DUP_MESSAGE });
      },
    );

    it('本体の 2 行目からの行（macro が null）も、展開した行として行番号に使う', async () => {
      compile.mockResolvedValue(output([unroll(' M2 1 DUP (2,A)'), expanded(6, 0, [0xCB, 0x57], 'BIT', ['2', 'A'], null)]));
      expect(await errorOf()).toEqual({ line: 6, message: DUP_MESSAGE });
    });

    it('本体が空なら（次の行が展開した行でなければ）、行番号は無い', async () => {
      compile.mockResolvedValue(output([unroll(' M2 1 DUP (3)'), row(7, 0, [0x00], 'NOP')]));
      expect(await errorOf()).toEqual({ line: undefined, message: DUP_MESSAGE });
    });

    it('データだけの本体も、飛ばす印の行（ifskip）も断る', async () => {
      compile.mockResolvedValue(output([unroll(' M2 2 DUP (3)'), expanded(2, 0, [0x03, 0x03], 'DB', ['3', '3'])]));
      expect(await errorOf()).toEqual({ line: 2, message: DUP_MESSAGE });

      compile.mockResolvedValue(
        output([unroll(' M2 1 DUP (2,A)', { ifskip: true }), expanded(3, 0, [0xCB, 0x57], 'BIT', ['2', 'A'])]),
      );
      expect(await errorOf()).toEqual({ line: 3, message: DUP_MESSAGE });
    });

    it('出力の行の DUP の誤りも、すぐには返さず、ほかの誤りと出力の順で比べる（前の行の誤りが先）', async () => {
      const mismatch = row(1, 0, [0x7E], 'LD', ['A', 'B']);
      const produced = 'Operands not understood (the assembler produced LD A,(HL))';
      compile.mockResolvedValue(output([mismatch, unroll(' M2 1 DUP (2,A)'), expanded(2, 1, [0xCB, 0x57], 'BIT', ['2', 'A'])]));
      expect(await errorOf()).toEqual({ line: 1, message: produced });

      compile.mockResolvedValue(output([mismatch, { ...expanded(2, 1, [0x03, 0x03], 'DB', ['3', '3']), paramstring: '5,2 DUP (3)' }]));
      expect(await errorOf()).toEqual({ line: 1, message: produced });
    });

    it('印の行の DUP の誤りは、展開した行の括弧の誤りより先に返す', async () => {
      compile.mockResolvedValue(output([unroll(' M2 1 DUP (2,A)'), expanded(2, 0, [0xCB, 0x57], 'BIT', ['2', '(A'])]));
      expect(await errorOf()).toEqual({ line: 2, message: DUP_MESSAGE });
    });

    it.each([
      ' M2 7,A ; 1 DUP (2,A)',
      ' M2 "1 DUP (2)",A',
      " M2 '1 DUP (2)',A",
      ' M2 7,A,{1 DUP (2,A)}',
      ' M2 "x" DUP (3)',
      'M1DUP (3)',
    ])('ライブラリが展開しない DUP（%s）は見ない', async (call) => {
      compile.mockResolvedValue(output([unroll(call), expanded(2, 0, [0xCB, 0x7F], 'BIT', ['7', 'A'])]));
      expect((await assembler.assemble(' NOP\n')).ok).toBe(true);
    });

    // 名前だけがある行は、命令でない名前（`EQU`）にする（命令の名前なら、命令の行として形を確かめるため）。
    it.each([{ numline: 1 }, { line: ' NOP ;*Macro unroll: M2 1 DUP (2,A)' }, { opcode: 'EQU' }])(
      '行番号・行の文・名前のどれかがある行（%o）は、印の行ではない（利用者のコメント）',
      async (field) => {
        compile.mockResolvedValue(output([unroll(' M2 1 DUP (2,A)', field), row(2, 0, [0x00], 'NOP')]));
        expect((await assembler.assemble(' NOP\n')).ok).toBe(true);
      },
    );

    it.each([
      { opcode: 'DB', paramstring: '5,2 DUP (3)', lens: [0x03, 0x03] },
      { opcode: 'DB', paramstring: '2 DUP (1)+(2)', lens: [0x03, 0x03] },
      { opcode: 'DS', paramstring: '2 DUP (3)', lens: [0x03, 0x03, 0x03] },
      { opcode: 'LD', paramstring: 'A,1 DUP (2)', lens: [0x3E, 0x02] },
    ])('展開した本体の行の paramstring（$opcode $paramstring）も断る', async ({ opcode, paramstring, lens }) => {
      compile.mockResolvedValue(output([{ ...expanded(2, 0, lens, opcode, ['3', '3']), paramstring }]));
      expect(await errorOf()).toEqual({ line: 2, message: DUP_MESSAGE });
    });

    it('ORG の行と、飛ばす行（ifskip）の paramstring の DUP も断る', async () => {
      compile.mockResolvedValue(
        output([{ numline: 1, opcode: '.ORG', addr: 5, params: ['3'], paramstring: '5,1 DUP (3)' }]),
      );
      expect(await errorOf()).toEqual({ line: 1, message: DUP_MESSAGE });

      compile.mockResolvedValue(output([{ ...row(4, 0, [0x03], 'DB', ['3']), paramstring: '5,1 DUP (3)', ifskip: true }]));
      expect(await errorOf()).toEqual({ line: 4, message: DUP_MESSAGE });
    });

    it.each(['2 DUP (3)', '2 DUP ((1)+(2)) ', '2dup(3)'])(
      'DB・DW の被演算子の全体の DUP（%s）は通す',
      async (paramstring) => {
        compile.mockResolvedValue(
          output([
            { ...row(1, 0, [0x03, 0x03], 'DB', ['3', '3']), paramstring },
            { ...row(2, 2, [0x03, 0x00, 0x03, 0x00], 'DW', ['3', '3']), paramstring },
          ]),
        );
        expect((await assembler.assemble(' NOP\n')).ok).toBe(true);
      },
    );
  });

  it.each([undefined, 42, null])(
    'バイト列を出すデータの行に、被演算子があるのに文字列の paramstring が無ければ（%s）、前提と違う出力にする',
    async (paramstring) => {
      compile.mockResolvedValue(output([{ numline: 3, addr: 0, lens: [0x01], opcode: 'DB', params: ['1'], paramstring }]));
      expect(await errorOf()).toEqual({ line: 3, message: 'Unexpected assembler output: a data line has no operand text' });
    },
  );

  it('ソースに書いた行の DUP は、出力のほかの誤りより先に返す。ライブラリが投げた誤りは、それより先', async () => {
    compile.mockResolvedValue(output([row(1, 0, [0x7E], 'LD', ['A', 'B']), row(2, 1, [0x03, 0x03], 'DB', ['3', '3'])]));
    expect(await errorOf(' LD A,B\n DB 5,2 DUP (3)\n')).toEqual({ line: 2, message: DUP_MESSAGE });

    compile.mockRejectedValue({ error: { msg: 'Unrecognized instruction BAD', s: { numline: 3 } } });
    expect(await errorOf(' DB 5,2 DUP (3)\n NOP\n BAD\n')).toEqual({ line: 3, message: 'Unrecognized instruction BAD' });
  });

  it('出力した命令が書いた命令と違えば、その行のエラーにする（CPU の命令の表で見比べる）', async () => {
    compile.mockResolvedValue(output([row(1, 0, [0x00], 'NOP'), row(2, 1, [0x7E], 'LD', ['A', 'B'])]));
    expect(await errorOf()).toEqual({
      line: 2,
      message: 'Operands not understood (the assembler produced LD A,(HL))',
    });
  });

  it('見比べた誤りの文の相対ジャンプの飛び先は、その行のアドレスから数える', async () => {
    compile.mockResolvedValue(output([row(1, 0x20, [0x18, 0x00], 'JR', ['(L1)'])]));
    expect(await errorOf()).toEqual({
      line: 1,
      message: 'Operands not understood (the assembler produced JR 0x0022)',
    });
  });

  it.each([
    { lens: [0x21, 0x45, 0x123], params: ['HL', '0x12345'], value: 291 },
    { lens: [0x3E, -129], params: ['A', '-129'], value: -129 },
    { lens: [0x3E, 1.5], params: ['A', '1.5'], value: 1.5 },
    { lens: [0x17E], params: ['A', '5'], value: 382 }, // 下位 8bit なら LD A,(HL) で、形が違う
  ])('1 バイトに収まらない値（$value）のある命令は、見比べずに「Value out of range」にする', async ({ lens, params, value }) => {
    compile.mockResolvedValue(output([row(1, 0, lens, 'LD', params)]));
    expect(await errorOf()).toEqual({ line: 1, message: `Value out of range (${value})` });
  });

  it('-128〜-1 の値のある命令は、下位 8bit で見比べる', async () => {
    compile.mockResolvedValue(output([row(1, 0, [0x21, 0xFF, -1], 'LD', ['HL', '-1'])]));
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.segments[0]!.bytes]).toEqual([0x21, 0xFF, 0xFF]);

    compile.mockResolvedValue(output([row(2, 0, [0x21, 0xFF, -1], 'LD', ['A', 'B'])]));
    expect(await errorOf()).toEqual({
      line: 2,
      message: 'Operands not understood (the assembler produced LD HL,0xFFFF)',
    });
  });

  it.each<{ opcode: string; params: string[] }>([
    { opcode: 'BIT', params: ['0x07', 'A'] },
    { opcode: 'BIT', params: ['1+1', 'A'] },
    { opcode: 'SET', params: ['8', 'A'] },
    { opcode: 'RES', params: ['B3', 'A'] },
    { opcode: 'bit', params: ['-1', 'A'] },
    { opcode: 'BIT', params: ['', 'A'] },
    { opcode: 'BIT', params: [] },
  ])('$opcode のビット番号が $params.0 なら、その行のエラーにする', async ({ opcode, params }) => {
    compile.mockResolvedValue(output([row(1, 0, [0x00], 'NOP'), row(2, 1, [0xCB, 0x47], opcode, params)]));
    expect(await errorOf()).toEqual({ line: 2, message: 'Bit number must be a decimal number 0-7' });
  });

  it.each(['0', '7', '07', ' 3 '])('ビット番号 "%s" は通る', async (bit) => {
    const opcode = 0x47 | (parseInt(bit, 10) << 3);
    compile.mockResolvedValue(output([row(1, 0, [0xCB, opcode], 'BIT', [bit, 'A'])]));
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.segments[0]!.bytes]).toEqual([0xCB, opcode]);
  });

  it('受け付けなかった行の行番号が無ければ、行不明のエラーにする', async () => {
    compile.mockResolvedValue(output([{ addr: 0, lens: [0x7E], opcode: 'LD', params: ['(HL'], paramstring: '(HL' }]));
    expect(await errorOf()).toEqual({ line: undefined, message: UNMATCHED });
  });
});

describe('Asm80Adapter: 前提と違う例外', () => {
  it.each<{ name: string; thrown: unknown; message: string }>([
    { name: 'Error', thrown: new TypeError('boom'), message: 'Assembler failed: TypeError: boom' },
    { name: '文字列', thrown: 'plain text', message: 'Assembler failed: plain text' },
    { name: 'undefined', thrown: undefined, message: 'Assembler failed: unknown error' },
    { name: '数値', thrown: 42, message: 'Assembler failed: unknown error' },
    { name: 'error を持たないオブジェクト', thrown: { msg: 'x' }, message: 'Assembler failed: unknown error' },
    { name: 'msg の無い error', thrown: { error: { s: 'x' } }, message: 'Assembler failed: unknown error' },
    { name: 'msg が文字列でない error', thrown: { error: { msg: 1 } }, message: 'Assembler failed: unknown error' },
  ])('$name を投げられたら、行不明のエラーにする', async ({ thrown, message }) => {
    compile.mockRejectedValue(thrown);
    expect(await errorOf()).toEqual({ line: undefined, message });
    // 汎用のメッセージではないので、取り直しはしない
    expect(compile).toHaveBeenCalledTimes(1);
  });

  it('s が行なら、wline より s の行番号を使う', async () => {
    compile.mockRejectedValue({ error: { msg: 'bad', s: { numline: 2 }, wline: { numline: 9 } } });
    expect(await errorOf()).toEqual({ line: 2, message: 'bad' });
  });

  it('s が行でなければ、wline の行番号を使う', async () => {
    compile.mockRejectedValue({ error: { msg: 'bad', s: 'Some error', wline: { numline: 9 } } });
    expect(await errorOf()).toEqual({ line: 9, message: 'bad' });
    // 汎用のメッセージではないので、取り直しはしない
    expect(compile).toHaveBeenCalledTimes(1);
  });

  it('s の行番号が不正なら、wline の行番号を使う', async () => {
    compile.mockRejectedValue({ error: { msg: 'bad', s: { numline: 0 }, wline: { numline: 3 } } });
    expect(await errorOf()).toEqual({ line: 3, message: 'bad' });
  });

  it('どちらも無ければ、行不明', async () => {
    compile.mockRejectedValue({ error: { msg: 'bad' } });
    expect(await errorOf()).toEqual({ line: undefined, message: 'bad' });
    expect(compile).toHaveBeenCalledTimes(1);
  });
});

describe('Asm80Adapter: 汎用のメッセージの取り直し', () => {
  const generic = {
    error: { msg: 'Cannot evaluate line 3, there is some unspecified error', wline: { numline: 3 } },
  };

  function failWith(relaxedOutcome: () => Promise<unknown>) {
    compile.mockImplementation((_source: string, _fs: unknown, options: CallOptions) =>
      options.relaxed === true ? relaxedOutcome() : Promise.reject(generic),
    );
  }

  it('relaxed でもう一度呼び、最初の（行の分かる）誤りを返す', async () => {
    failWith(() =>
      Promise.reject({
        errors: [
          { msg: 'Internal error', s: 'Fatal error' },
          { msg: 'Target is out of relative jump reach', s: 'Pass2 error', wline: { numline: 1 } },
          { msg: 'second', s: 'Pass2 error', wline: { numline: 2 } },
        ],
      }),
    );

    expect(await errorOf(' JR FAR\r\n')).toEqual({
      line: 1,
      message: 'Target is out of relative jump reach',
    });
    expect(compile).toHaveBeenCalledTimes(2);
    // 2 回目も、改行をそろえた同じソースを渡している
    expect(compile.mock.calls[1]![0]).toBe(' JR FAR\n');
    expect(compile.mock.calls[1]![2]).toEqual({ assembler: 'z80', relaxed: true });
  });

  it('relaxed の誤りに wline が無ければ、s の行番号を使う', async () => {
    failWith(() => Promise.reject({ errors: [{ msg: 'parse', s: { numline: 2 } }] }));
    expect(await errorOf()).toEqual({ line: 2, message: 'parse' });
  });

  it.each<{ name: string; outcome: () => Promise<unknown> }>([
    { name: '成功した', outcome: () => Promise.resolve(output([])) },
    { name: 'errors を持たないものを投げた', outcome: () => Promise.reject(new Error('x')) },
    { name: 'errors が配列でない', outcome: () => Promise.reject({ errors: 'x' }) },
    { name: 'errors が空', outcome: () => Promise.reject({ errors: [] }) },
    { name: '行の分かる誤りが無い', outcome: () => Promise.reject({ errors: [{ msg: 'x', s: 'y' }, null, { wline: { numline: 1 } }] }) },
  ])('relaxed が $name 場合は、元のエラー（届いた行番号のまま）を返す', async ({ outcome }) => {
    failWith(outcome);
    expect(await errorOf()).toEqual({ line: 3, message: generic.error.msg });
    expect(compile).toHaveBeenCalledTimes(2);
  });

  it('s が行のときは、汎用のメッセージでも取り直さない', async () => {
    compile.mockRejectedValue({
      error: { msg: 'Cannot evaluate line 3, something', s: { numline: 2 } },
    });
    expect(await errorOf()).toEqual({ line: 2, message: 'Cannot evaluate line 3, something' });
    expect(compile).toHaveBeenCalledTimes(1);
  });
});

describe('Asm80Adapter: ファイルの取り込みの行番号', () => {
  /** readFile を呼んでから、その失敗をライブラリと同じ形で投げる。 */
  function includeFails(fileName: string, wline?: { numline: number }) {
    compile.mockImplementation(
      async (_source: string, fileSystem: { readFile: (name: string) => Promise<string> }) => {
        try {
          await fileSystem.readFile(fileName);
        } catch (thrown) {
          const { msg, s } = thrown as { msg: string; s: string };
          throw { error: { msg, s, wline } };
        }
        return output([]);
      },
    );
  }

  it('ライブラリが行番号を返さなければ、ソースから取り込みの行を探す', async () => {
    includeFails('lib.asm');
    const error = await errorOf(' NOP\n NOP\n .INCLUDE lib.asm\n .INCLUDE lib.asm\n');
    expect(error).toEqual({
      line: 3,
      message: 'File inclusion is not supported (INCLUDE / INCBIN): lib.asm',
    });
  });

  it('コメントの中の同じ書き方は選ばない（行全体がコメントでも、行の後ろのコメントでも）', async () => {
    includeFails('lib.asm');
    expect(
      (await errorOf('; .include lib.asm\n NOP ; .INCLUDE lib.asm\n .INCLUDE lib.asm ; lib.asm\n')).line,
    ).toBe(3);
  });

  it('ファイル名がコメントにしか無い行は選ばない', async () => {
    includeFails('lib.asm');
    expect((await errorOf(' .INCLUDE a.asm ; lib.asm\n .INCLUDE lib.asm\n')).line).toBe(2);
  });

  it('指令がコメントにしか無い行は、ファイル名が文の側にあっても選ばない', async () => {
    includeFails('lib.asm');
    expect((await errorOf(' DB "lib.asm" ; .INCLUDE here\n .INCLUDE lib.asm\n')).line).toBe(2);
  });

  it('コメントにしか書かれていなければ、行不明', async () => {
    includeFails('lib.asm');
    expect((await errorOf('; .INCLUDE lib.asm\n NOP\n')).line).toBeUndefined();
  });

  it('ファイル名が書いてあるだけの行（取り込みでない行）は選ばない', async () => {
    includeFails('lib.asm');
    expect((await errorOf(' DB "lib.asm"\n NOP\n .INCLUDE lib.asm\n')).line).toBe(3);
  });

  it('大文字・小文字と、.INCBIN も探す', async () => {
    includeFails('data.bin');
    expect((await errorOf(' NOP\n NOP\n .incbin data.bin\n')).line).toBe(3);
  });

  it('別のファイル名の取り込みの行は選ばない', async () => {
    includeFails('b.asm');
    expect((await errorOf(' .INCLUDE a.asm\n NOP\n .INCLUDE b.asm\n')).line).toBe(3);
  });

  it('見つからなければ、行不明', async () => {
    includeFails('ghost.asm');
    expect((await errorOf(' NOP\n')).line).toBeUndefined();
  });

  it('ライブラリが行番号を返したら、そちらを使う', async () => {
    includeFails('lib.asm', { numline: 7 });
    expect((await errorOf(' .INCLUDE lib.asm\n')).line).toBe(7);
  });
});
