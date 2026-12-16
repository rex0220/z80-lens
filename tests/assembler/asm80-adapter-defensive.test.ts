import { beforeEach, describe, expect, it, vi } from 'vitest';

// ライブラリが、前提と違うものを返した・投げた場合のアダプタの動きを確かめる。
// 本物のライブラリではこの経路を通せないので、ここでは @asm80/core を差し替える。
// 本物のライブラリを使ったテストは asm80-adapter.test.ts にある。

const compile = vi.hoisted(() => vi.fn());
vi.mock('@asm80/core', () => ({ compile }));

const { createAsm80Adapter } = await import('../../src/assembler');

const assembler = createAsm80Adapter();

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
  return { numline, addr, lens, opcode, params };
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

  it.each<{ name: string; params: string[] }>([
    { name: '括弧なし', params: ['A', 'B'] },
    { name: '入れ子', params: ['A', '((1)+(2))'] },
    { name: '定数の中の開き括弧', params: ['A', '"("'] },
    { name: '定数の中の閉じ括弧', params: ['")"'] },
    { name: '括弧の中の定数', params: ['A', '(IX+")")'] },
    { name: '定数が 2 つ', params: ['A', '"("+")"'] },
    { name: "AF'", params: ['AF', "AF'"] },
  ])('被演算子の括弧が釣り合っていれば通る（$name）', async ({ params }) => {
    compile.mockResolvedValue(output([row(1, 0, [0x7E], 'LD', params)]));
    const result = await assembler.assemble('');
    expect(result.ok && [...result.program.segments[0]!.bytes]).toEqual([0x7E]);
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

  it('受け付けなかった行の行番号が無ければ、行不明のエラーにする', async () => {
    compile.mockResolvedValue(output([{ addr: 0, lens: [0x7E], opcode: 'LD', params: ['(HL'] }]));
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
