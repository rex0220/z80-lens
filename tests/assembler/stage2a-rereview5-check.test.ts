import { compile } from '@asm80/core';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import { checkInstruction } from '../../src/assembler/instruction-check';

// Stage 2a の再レビュー 5 回目で足した、照合と DUP の回帰（docs/architecture.md S2a-12 (p)）。
// Codex のテスト（単位 2）を入れたもの。選んだ直し方（ライブラリが行を読むその場で DUP を見る、.ERROR の行は
// 見ない、DUP の誤りをすべて先に返す）に合わせて、3 件の期待を直した（各テストの注）。

const adapter = createAsm80Adapter();

const DUP_MESSAGE =
  'DUP is supported only as the entire operand list of DB or DW';


const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface DumpRow {
  numline?: number;
  line?: string;
  oldline?: string;
  opcode?: string;
  paramstring?: string;
  remark?: string;
  macro?: string | null;
  lens?: number[];
  ifskip?: boolean;
}

async function libraryDump(source: string): Promise<DumpRow[]> {
  const result = (await compile(
    source,
    fileSystem,
    { assembler: 'z80' },
  )) as { dump: DumpRow[] };

  return result.dump;
}

function libraryBytes(rows: readonly DumpRow[]): number[] {
  return rows
    .filter((row) => row.ifskip !== true)
    .flatMap((row) => row.lens ?? [])
    .map((value) => value & 0xFF);
}

async function expectBytes(
  source: string,
  expected: readonly number[],
): Promise<void> {
  const result = await adapter.assemble(source);

  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }

  expect(
    result.program.segments.flatMap(
      (segment) => Array.from(segment.bytes),
    ),
  ).toEqual(expected);
}

async function expectDupError(
  source: string,
  line: number | undefined,
): Promise<void> {
  const result = await adapter.assemble(source);

  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error('unexpected assembly success');
  }

  expect(result.errors).toEqual([
    { line, message: DUP_MESSAGE },
  ]);
}

const labeledMacro = (argument: string): string =>
  [
    'M1 .MACRO',
    'L %%1',
    '.ENDM',
    `M1 {${argument}}`,
  ].join('\n');

describe('Stage 2a 再レビュー 5 回目: 展開後のコロンなしラベル', () => {
  it.each([
    {
      argument: '1 DUP (BIT 2,A),9',
      oldline: 'L 1 DUP (BIT 2,A),9',
      line: 'L: BIT 2,A',
      paramstring: '2,A',
      bytes: [0xCB, 0x57],
    },
    {
      argument: '1 DUP (LD A,2),9',
      oldline: 'L 1 DUP (LD A,2),9',
      line: 'L: LD A,2',
      paramstring: 'A,2',
      bytes: [0x3E, 0x02],
    },
    {
      argument: '1 DUP (DB 3),9',
      oldline: 'L 1 DUP (DB 3),9',
      line: 'L: DB 3',
      paramstring: '3',
      bytes: [0x03],
    },
  ])(
    '再解析前にだけ残った DUP を拒否する: $argument',
    async ({ argument, oldline, line, paramstring, bytes }) => {
      const source = labeledMacro(argument);
      const rows = await libraryDump(source);

      // 実ライブラリは末尾の 9 を捨てて成功する。
      expect(libraryBytes(rows)).toEqual(bytes);

      const emitted = rows.find(
        (row) => row.numline === 2 && row.lens !== undefined,
      );

      expect(emitted).toMatchObject({
        numline: 2,
        oldline,
        line,
        paramstring,
        lens: bytes,
      });

      expect(emitted?.paramstring).not.toMatch(/DUP/i);

      await expectDupError(source, 2);
    },
  );

  it('oldline があるだけでは正常なデータを拒否しない', async () => {
    const source = labeledMacro('DB 3');
    const rows = await libraryDump(source);

    expect(libraryBytes(rows)).toEqual([0x03]);

    expect(rows.find((row) => row.opcode === 'DB')).toMatchObject({
      oldline: 'L DB 3',
      line: 'L: DB 3',
      paramstring: '3',
    });

    await expectBytes(source, [0x03]);
  });

  it('内側の印にも残らない DUP を見逃さない', async () => {
    const source = [
      'M2 .MACRO',
      'BIT %%1,%%2',
      '.ENDM',
      'M1 .MACRO',
      'L %%1',
      '.ENDM',
      'M1 {7,1 DUP (M2 2,A),9}',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(libraryBytes(rows)).toEqual([0xCB, 0x57]);

    const markers = rows
      .map((row) => row.remark)
      .filter((remark) => remark?.startsWith('*Macro unroll: '));

    expect(markers).toEqual([
      '*Macro unroll: M1 {7,1 DUP (M2 2,A),9}',
      '*Macro unroll: L: M2 2,A',
    ]);

    const result = await adapter.assemble(source);

    expect(result.ok).toBe(false);

    if (result.ok) {
      throw new Error('DUP was lost during nested expansion');
    }

    // 情報の取得方法により行番号は変わりうる。
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.message).toBe(DUP_MESSAGE);
  });
});

describe('Stage 2a 再レビュー 5 回目: .ERROR の文字列', () => {
  it('飛ばした .ERROR の文字列は DUP の展開ではない', async () => {
    const source = [
      '.IF 0',
      '.ERROR "1 DUP (3)"',
      '.ENDIF',
      'NOP',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(libraryBytes(rows)).toEqual([0x00]);

    // .ERROR は内部記号を paramstring に復元する。
    expect(rows.find((row) => row.opcode === '.ERROR')).toMatchObject({
      numline: 2,
      paramstring: '"1 DUP (3)"',
      ifskip: true,
    });

    await expectBytes(source, [0x00]);
  });

  it('未使用マクロの .ERROR の文字列も拒否しない', async () => {
    const source = [
      'M1 .MACRO',
      '.ERROR "1 DUP (2)"',
      '.ENDM',
      'NOP',
    ].join('\n');

    expect(libraryBytes(await libraryDump(source))).toEqual([0x00]);

    await expectBytes(source, [0x00]);
  });

  // Codex の期待はエラー（行 2）だった。(p) では .ERROR の行を見ない。ライブラリは .ERROR の被演算子を
  // 値として使わない（文として誤りの文にするだけ）ので、DUP を置き換えても何も消えない。
  it('引用符の外の DUP でも、.ERROR の行は見ない', async () => {
    const source = [
      '.IF 0',
      '.ERROR 1 DUP (3)',
      '.ENDIF',
      'NOP',
    ].join('\n');

    expect(libraryBytes(await libraryDump(source))).toEqual([0x00]);

    await expectBytes(source, [0x00]);
  });
});

describe('Stage 2a 再レビュー 5 回目: マクロの仮引数と繰り返し回数', () => {
  it('展開後に DB の全体の DUP になる回数を受け付ける', async () => {
    const source = [
      'M1 .MACRO',
      'DB %%1 DUP (3)',
      '.ENDM',
      'M1 2',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(libraryBytes(rows)).toEqual([0x03, 0x03]);

    expect(rows.find((row) => row.opcode === 'DB')).toMatchObject({
      numline: 2,
      paramstring: '2 DUP (3)',
      lens: [0x03, 0x03],
    });

    await expectBytes(source, [0x03, 0x03]);
  });

  it('仮引数を使っても末尾の値が消える DUP は拒否する', async () => {
    const source = [
      'M1 .MACRO',
      'DB %%1 DUP (3),9',
      '.ENDM',
      'M1 2',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(libraryBytes(rows)).toEqual([0x03, 0x03]);

    await expectDupError(source, 2);
  });
});

describe('Stage 2a 再レビュー 5 回目: 空の内側マクロの行番号', () => {
  // Codex の期待は「行不明」だった。(p) では、外側の本体で空の内側を呼んだ行（4）を指す。
  it('外側マクロの NOP ではなく、外側の本体で空の内側を呼んだ行を指す', async () => {
    const source = [
      'M2 .MACRO',
      '.ENDM',
      'M1 .MACRO',
      'M2 %%1',
      'NOP',
      '.ENDM',
      'M1 {1 DUP (3)}',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(libraryBytes(rows)).toEqual([0x00]);

    const marker = rows.findIndex(
      (row) => row.remark === '*Macro unroll: M2 1 DUP (3)',
    );

    expect(marker).toBeGreaterThanOrEqual(0);

    expect(rows[marker + 1]).toMatchObject({
      numline: 5,
      opcode: 'NOP',
      macro: 'M1',
    });

    // M2 の本体は空。行5は M1 の行。DUP の入った引数で M2 を呼んだのは行4。
    await expectDupError(source, 4);
  });
});

describe('Stage 2a 再レビュー 5 回目: ソース検査と出力検査の順序', () => {
  // Codex の期待は、前の行のビット番号のエラー（行 1）だった。(p) では、DUP の誤りをすべて、ほかの誤りより先に返す。
  it('展開後にだけ現れる DUP も、前の行の命令の誤りより先に返す', async () => {
    const source = [
      'BIT 8,A',
      'M1 .MACRO',
      'DB %%1',
      '.ENDM',
      'M1 {5,2 DUP (3)}',
    ].join('\n');

    expect(libraryBytes(await libraryDump(source))).toEqual([
      0xCB, 0x87, 0x03, 0x03,
    ]);

    expect(await adapter.assemble(source)).toEqual({
      ok: false,
      errors: [{ line: 3, message: DUP_MESSAGE }],
    });
  });
});

describe('Stage 2a 再レビュー 5 回目: 照合の正規化とインデックスの競合', () => {
  it.each([
    { name: 'in', operands: [' f ', '( c )'], opcode: 0x70 },
    { name: 'out', operands: ['( c )', ' f '], opcode: 0x71 },
  ])('$name は空白と大小文字を正規化して照合する', ({
    name,
    operands,
    opcode,
  }) => {
    expect(
      checkInstruction(name, operands, [0xED, opcode], 0),
    ).toBeUndefined();

    // 正規化しても、被演算子の境界は失わない。
    expect(
      checkInstruction(name, [operands.join(',')], [0xED, opcode], 0),
    ).toMatch(/CPU does not implement/);
  });

  it.each([
    { operand: '(IX+(1))', prefix: 0xDD },
    { operand: '( iy + ( 1 ) )', prefix: 0xFD },
  ])('$operand はインデックス命令とだけ合う', ({
    operand,
    prefix,
  }) => {
    expect(
      checkInstruction('LD', ['A', operand], [prefix, 0x7E, 0x01], 0),
    ).toBeUndefined();

    expect(
      checkInstruction('LD', ['A', operand], [0x3A, 0x01, 0x00], 0),
    ).toMatch(/Operands not understood/);
  });
});
