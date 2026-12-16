import { describe, expect, it } from 'vitest';
import { buildProgram } from '../../src/assembler/program-builder';
import type {
  EmittedLine,
  OriginLine,
  ProgramSource,
  RejectedLine,
} from '../../src/assembler/program-builder';
import type { AssembledProgram, AssembleError } from '../../src/assembler';

function emitted(
  line: number,
  address: number,
  values: readonly number[],
  mnemonic = 'DB',
): EmittedLine {
  return { line, address, values, mnemonic };
}

/** `ORG` の行。 */
function origin(line: number | undefined, address: number): OriginLine {
  return { line, origin: address };
}

/** アダプタが受け付けなかった行。 */
function rejected(line: number | undefined, error: string): RejectedLine {
  return { line, error };
}

type Line = EmittedLine | OriginLine | RejectedLine;

function source(lines: readonly Line[], extra: Partial<ProgramSource> = {}): ProgramSource {
  return { lines, entry: undefined, entryLine: undefined, symbols: new Map(), ...extra };
}

function build(lines: readonly Line[], extra: Partial<ProgramSource> = {}): AssembledProgram {
  const result = buildProgram(source(lines, extra));
  if (!result.ok) {
    throw new Error(`unexpected error: ${JSON.stringify(result.errors)}`);
  }
  return result.program;
}

function buildError(lines: readonly Line[], extra: Partial<ProgramSource> = {}): AssembleError {
  const result = buildProgram(source(lines, extra));
  if (result.ok) {
    throw new Error('unexpected success');
  }
  expect(result.errors).toHaveLength(1);
  return result.errors[0]!;
}

function plain(program: AssembledProgram): { address: number; bytes: number[] }[] {
  return program.segments.map(({ address, bytes }) => ({ address, bytes: [...bytes] }));
}

describe('buildProgram: セグメント', () => {
  it('隣り合う行を 1 つのセグメントにつなぐ', () => {
    const program = build([
      emitted(1, 0x0000, [0x3E, 0x01], 'LD'),
      emitted(2, 0x0002, [0x76], 'HALT'),
    ]);
    expect(plain(program)).toEqual([{ address: 0x0000, bytes: [0x3E, 0x01, 0x76] }]);
    expect(program.segments[0]!.bytes).toBeInstanceOf(Uint8Array);
  });

  it('すき間があれば別のセグメントにする（1 バイトのすき間でも）', () => {
    const program = build([
      emitted(1, 0x0000, [0x01, 0x02]),
      emitted(2, 0x0003, [0x03]),
      emitted(3, 0x8000, [0x04]),
    ]);
    expect(plain(program)).toEqual([
      { address: 0x0000, bytes: [0x01, 0x02] },
      { address: 0x0003, bytes: [0x03] },
      { address: 0x8000, bytes: [0x04] },
    ]);
  });

  it('ソースの順序によらず、アドレスの昇順になる', () => {
    const program = build([
      emitted(1, 0x8000, [0x80]),
      emitted(2, 0x0010, [0x10]),
      emitted(3, 0x4000, [0x40]),
      emitted(4, 0x0011, [0x11]),
    ]);
    expect(plain(program)).toEqual([
      { address: 0x0010, bytes: [0x10, 0x11] },
      { address: 0x4000, bytes: [0x40] },
      { address: 0x8000, bytes: [0x80] },
    ]);
  });

  it('離れた場所から書いて後ですき間が埋まれば、1 つのセグメントになる', () => {
    const program = build([
      emitted(1, 0x0000, [0x01]),
      emitted(2, 0x0002, [0x03]),
      emitted(3, 0x0001, [0x02]),
    ]);
    expect(plain(program)).toEqual([{ address: 0x0000, bytes: [0x01, 0x02, 0x03] }]);
  });

  it('アドレス空間の両端に置ける', () => {
    const program = build([emitted(1, 0x0000, [0xAA]), emitted(2, 0xFFFE, [0xBB, 0xCC])]);
    expect(plain(program)).toEqual([
      { address: 0x0000, bytes: [0xAA] },
      { address: 0xFFFE, bytes: [0xBB, 0xCC] },
    ]);
  });

  it('64KB を埋め尽くすプログラムも 1 つのセグメントになる', () => {
    const lines: EmittedLine[] = [];
    for (let address = 0; address < 0x10000; address += 4) {
      lines.push(emitted(address / 4 + 1, address, [address & 0xFF, 1, 2, 3]));
    }
    const program = build(lines);
    expect(program.segments).toHaveLength(1);
    expect(program.segments[0]!.address).toBe(0x0000);
    expect(program.segments[0]!.bytes).toHaveLength(0x10000);
    expect(program.segments[0]!.bytes[0xFFFC]).toBe(0xFC);
    expect(program.sourceMap.entries).toHaveLength(0x4000);
  });

  it('行が無ければ、セグメントも対応表も空', () => {
    const program = build([]);
    expect(program.segments).toEqual([]);
    expect(program.sourceMap.entries).toEqual([]);
    expect(program.entry).toBe(0x0000);
  });

  it('セグメントのバイト列は、それぞれ自分だけのバッファを持つ（64KB の作業領域を引きずらない）', () => {
    const program = build([emitted(1, 0x0000, [0x01, 0x02]), emitted(2, 0x0010, [0x03])]);
    for (const { bytes } of program.segments) {
      expect(bytes.byteOffset).toBe(0);
      expect(bytes.buffer.byteLength).toBe(bytes.length);
    }
    program.segments[0]!.bytes.fill(0xFF);
    expect([...program.segments[1]!.bytes]).toEqual([0x03]);
  });
});

describe('buildProgram: 値', () => {
  it('0x00〜0xFF はそのまま', () => {
    const program = build([emitted(1, 0, [0x00, 0x7F, 0x80, 0xFF])]);
    expect(plain(program)[0]!.bytes).toEqual([0x00, 0x7F, 0x80, 0xFF]);
  });

  it('-1〜-128 は 2 の補数の 1 バイトにする', () => {
    const program = build([emitted(1, 0, [-1, -2, -127, -128])]);
    expect(plain(program)[0]!.bytes).toEqual([0xFF, 0xFE, 0x81, 0x80]);
  });

  it.each([256, 291, 0x1234, -129, -32768, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '%d はエラー（その行を指す）',
    (value) => {
      const error = buildError([emitted(1, 0, [0x01]), emitted(7, 1, [0x21, 0x45, value], 'LD')]);
      expect(error).toEqual({ line: 7, message: `Value out of range (${value})` });
    },
  );

  it('バイトを 1 つも持たない行はエラー', () => {
    expect(buildError([emitted(3, 0, [])]).line).toBe(3);
  });
});

describe('buildProgram: アドレス', () => {
  it.each([
    { address: -1, text: '-1' },
    { address: 0x10000, text: '0x10000' },
    { address: 0x12345, text: '0x12345' },
    { address: 0.5, text: '0.5' },
    { address: Number.NaN, text: 'NaN' },
  ])('アドレス $text はエラー', ({ address, text }) => {
    expect(buildError([emitted(4, address, [0x00])])).toEqual({
      line: 4,
      message: `Address out of range: ${text}`,
    });
  });

  it('0xFFFF を越える出力はエラー（0xFFFF ちょうどで終わるものは通る）', () => {
    expect(plain(build([emitted(1, 0xFFFD, [1, 2, 3])]))).toEqual([
      { address: 0xFFFD, bytes: [1, 2, 3] },
    ]);
    expect(buildError([emitted(9, 0xFFFE, [1, 2, 3])])).toEqual({
      line: 9,
      message: 'Output extends past 0xFFFF (3 bytes at 0xFFFE)',
    });
  });

  it('行番号が不正なら、行不明のエラー', () => {
    for (const line of [0, -1, 1.5, Number.NaN]) {
      expect(buildError([emitted(line, 0, [0x00])]).line).toBeUndefined();
    }
  });
});

describe('buildProgram: ORG の指定', () => {
  it('範囲内の指定は、プログラムに何も足さない（バイトも対応表の行も無い）', () => {
    const program = build([
      origin(1, 0x0000),
      origin(2, 0xFFFF),
      emitted(3, 0x0010, [0x76], 'HALT'),
      origin(4, 0x8000),
    ]);
    expect(plain(program)).toEqual([{ address: 0x0010, bytes: [0x76] }]);
    expect(program.sourceMap.entries).toEqual([{ line: 3, address: 0x0010, length: 1, kind: 'code' }]);
    expect(program.entry).toBe(0x0010);
  });

  it('指定だけのソースは、空のプログラム', () => {
    const program = build([origin(1, 0x8000)]);
    expect(program.segments).toEqual([]);
    expect(program.entry).toBe(0x0000);
  });

  it.each([
    [0x10000, 'Address out of range: 0x10000'],
    [0x12345, 'Address out of range: 0x12345'],
    [-1, 'Address out of range: -1'],
    [1.5, 'Address out of range: 1.5'],
    [Number.NaN, 'Address out of range: NaN'],
  ])('範囲外の指定 %s は、その行のエラー', (address, message) => {
    expect(buildError([origin(2, address)])).toEqual({ line: 2, message });
  });

  it('後ろの指定で範囲内へ戻していても、範囲外の指定はエラー', () => {
    expect(
      buildError([origin(1, 0x10000), origin(2, 0x0000), emitted(3, 0x0000, [0x00], 'NOP')]),
    ).toEqual({ line: 1, message: 'Address out of range: 0x10000' });
  });

  it('行が分からない指定の誤りは、行不明のエラー', () => {
    expect(buildError([origin(undefined, -1)])).toEqual({
      line: undefined,
      message: 'Address out of range: -1',
    });
  });

  it('ほかの誤りとは、ソースの順で先のほうを返す', () => {
    expect(buildError([emitted(1, 0x0000, [256]), origin(2, 0x10000)])).toEqual({
      line: 1,
      message: 'Value out of range (256)',
    });
    expect(buildError([origin(1, 0x10000), emitted(2, 0x0000, [256])])).toEqual({
      line: 1,
      message: 'Address out of range: 0x10000',
    });
  });

  it('指定の誤りは、開始アドレスの誤りより先に返す', () => {
    expect(buildError([origin(3, -1)], { entry: 0x10000, entryLine: 1 }).line).toBe(3);
  });
});

describe('buildProgram: 重なり', () => {
  it('先に出力した行と 1 バイトでも重なればエラー（後の行を指し、相手の行と場所を示す）', () => {
    const error = buildError([
      emitted(2, 0x0000, [1, 2, 3]),
      emitted(4, 0x0002, [9, 9]),
    ]);
    expect(error).toEqual({ line: 4, message: 'Output overlaps line 2 at 0x0002' });
  });

  it('後の行が前へ回り込んで重なる場合も、ソースで後の行を指す', () => {
    const error = buildError([
      emitted(2, 0x0010, [1, 2]),
      emitted(5, 0x000E, [7, 8, 9]),
    ]);
    expect(error).toEqual({ line: 5, message: 'Output overlaps line 2 at 0x0010' });
  });

  it('同じアドレス・含まれる・含む、のどれもエラー', () => {
    expect(buildError([emitted(1, 0x10, [1]), emitted(2, 0x10, [2])]).line).toBe(2);
    expect(buildError([emitted(1, 0x10, [1, 2, 3, 4]), emitted(2, 0x11, [9])]).line).toBe(2);
    expect(buildError([emitted(1, 0x11, [9]), emitted(2, 0x10, [1, 2, 3, 4])]).line).toBe(2);
  });

  it('隣り合うだけなら重なりではない', () => {
    expect(plain(build([emitted(1, 0x10, [1, 2]), emitted(2, 0x12, [3]), emitted(3, 0x0F, [0])]))).toEqual([
      { address: 0x0F, bytes: [0, 1, 2, 3] },
    ]);
  });

  it('同じ値を重ねて書いてもエラー（黙って通さない）', () => {
    expect(buildError([emitted(1, 0, [0x00]), emitted(2, 0, [0x00])]).line).toBe(2);
  });
});

describe('buildProgram: 誤りは最初の 1 件', () => {
  it('ソースの順で最初の誤りを返す', () => {
    const error = buildError([
      emitted(1, 0x0000, [0x01]),
      emitted(2, 0x0000, [0x02]), // 重なり
      emitted(3, 0x0010, [999]), // 値
      emitted(4, -1, [0x00]), // アドレス
    ]);
    expect(error.line).toBe(2);
  });

  it('1 行の中では、値 → アドレス → 重なりの順に調べる', () => {
    expect(buildError([emitted(1, -1, [999])]).message).toBe('Value out of range (999)');
    expect(buildError([emitted(1, 0, [1]), emitted(2, 0xFFFF, [1, 2])]).message).toContain('extends past');
  });

  it('行の誤りは、開始アドレスの誤りより先に返す', () => {
    const error = buildError([emitted(3, -1, [0x00])], { entry: 0x10000, entryLine: 1 });
    expect(error.line).toBe(3);
  });
});

describe('buildProgram: アダプタが受け付けなかった行（S2a-12 (j)）', () => {
  it('その行の、渡された文のエラーにする（行が分からなければ行不明）', () => {
    expect(buildError([emitted(1, 0, [0x00]), rejected(2, 'bad operands')])).toEqual({
      line: 2,
      message: 'bad operands',
    });
    expect(buildError([rejected(undefined, 'bad operands')])).toEqual({
      line: undefined,
      message: 'bad operands',
    });
  });

  it('ほかの誤りとは、ソースの順で先のほうを返す', () => {
    expect(buildError([emitted(1, 0, [256]), rejected(2, 'bad operands')]).line).toBe(1);
    expect(buildError([origin(1, 0x10000), rejected(2, 'bad operands')]).line).toBe(1);
    expect(buildError([rejected(1, 'bad operands'), emitted(2, -1, [0x00])]).line).toBe(1);
    expect(buildError([rejected(1, 'bad'), rejected(2, 'worse')]).message).toBe('bad');
  });

  it('開始アドレスの誤りより先に返す', () => {
    expect(buildError([rejected(3, 'bad operands')], { entry: 0x10000, entryLine: 1 }).line).toBe(3);
  });
});

describe('buildProgram: 開始アドレス', () => {
  it('指定があればその値（命令の行より優先）', () => {
    const program = build([emitted(1, 0x0000, [0x00], 'NOP')], { entry: 0x8000, entryLine: 5 });
    expect(program.entry).toBe(0x8000);
  });

  it('指定 0x0000 も「指定あり」として扱う', () => {
    const program = build([emitted(1, 0x4000, [0x00], 'NOP')], { entry: 0x0000, entryLine: 2 });
    expect(program.entry).toBe(0x0000);
  });

  it('指定が無ければ、最初に命令を出力した行のアドレス（データの行は数えない）', () => {
    const program = build([
      emitted(1, 0x8000, [0x01, 0x02], 'DB'),
      emitted(2, 0x8002, [0x34, 0x12], 'DW'),
      emitted(3, 0x8004, [0x3E, 0x01], 'LD'),
      emitted(4, 0x8006, [0x76], 'HALT'),
    ]);
    expect(program.entry).toBe(0x8004);
  });

  it('「最初」はソースの順で決める（アドレスの小さい順ではない）', () => {
    const program = build([
      emitted(1, 0x9000, [0x00], 'NOP'),
      emitted(2, 0x0100, [0x76], 'HALT'),
    ]);
    expect(program.entry).toBe(0x9000);
  });

  it('命令が 1 つも無ければ 0x0000', () => {
    expect(build([emitted(1, 0x8000, [0x01], 'DB')]).entry).toBe(0x0000);
  });

  it.each([
    { entry: -1, text: '-1' },
    { entry: 0x10000, text: '0x10000' },
    { entry: 0x12345, text: '0x12345' },
    { entry: 1.5, text: '1.5' },
  ])('指定 $text はエラー（指定した行を指す）', ({ entry, text }) => {
    expect(buildError([emitted(1, 0, [0x00], 'NOP')], { entry, entryLine: 6 })).toEqual({
      line: 6,
      message: `Entry address out of range: ${text}`,
    });
  });

  it('指定した行が分からなければ、行不明のエラー', () => {
    expect(buildError([], { entry: 0x10000 }).line).toBeUndefined();
  });

  it('0xFFFF は指定できる', () => {
    expect(build([], { entry: 0xFFFF, entryLine: 1 }).entry).toBe(0xFFFF);
  });
});

describe('buildProgram: 対応表と種別', () => {
  it('行ごとに、アドレス・バイト数・種別を持つ', () => {
    const program = build([
      emitted(3, 0x0000, [0x21, 0x10, 0x00], 'LD'),
      emitted(4, 0x0003, [0x76], 'HALT'),
      emitted(7, 0x0010, [0x48, 0x49, 0x00], 'DB'),
    ]);
    expect(program.sourceMap.entries).toEqual([
      { line: 3, address: 0x0000, length: 3, kind: 'code' },
      { line: 4, address: 0x0003, length: 1, kind: 'code' },
      { line: 7, address: 0x0010, length: 3, kind: 'data' },
    ]);
  });

  it('ニーモニックは大文字・小文字を問わず命令として扱う。それ以外はデータ', () => {
    const program = build([
      emitted(1, 0, [0x00], 'nop'),
      emitted(2, 1, [0x00], 'Halt'),
      emitted(3, 2, [0x00], 'DW'),
      emitted(4, 3, [0x00], '.CSTR'),
      emitted(5, 4, [0x00], ''),
      emitted(6, 5, [0x00], 'LDX'),
    ]);
    expect(program.sourceMap.entries.map(({ kind }) => kind)).toEqual([
      'code',
      'code',
      'data',
      'data',
      'data',
      'data',
    ]);
  });

  it('同じ行が何度も出力してよい（マクロの展開）', () => {
    const program = build([
      emitted(2, 0x0000, [0xD3, 0x10], 'OUT'),
      emitted(9, 0x0002, [0x3C], 'INC'),
      emitted(2, 0x0003, [0xD3, 0x10], 'OUT'),
    ]);
    expect(program.sourceMap.entries.map(({ line }) => line)).toEqual([2, 9, 2]);
    expect(program.sourceMap.addressOfLine(2)).toBe(0x0000);
  });
});

describe('buildProgram: シンボル', () => {
  it('渡した表のコピーを返す', () => {
    const symbols = new Map([
      ['START', 0x0000],
      ['COUNT', 5],
    ]);
    const program = build([], { symbols });
    expect([...program.symbols]).toEqual([
      ['START', 0x0000],
      ['COUNT', 5],
    ]);
    symbols.set('LATER', 1);
    expect(program.symbols.has('LATER')).toBe(false);
  });
});
