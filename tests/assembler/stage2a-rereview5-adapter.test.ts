import { compile } from '@asm80/core';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a の再レビュー 5 回目で足した、アダプタの回帰（docs/architecture.md S2a-12 (p)）。
// Codex のテスト（単位 1）を入れたもの。本体が空の入れ子の呼び出しだけ、選んだ直し方（ライブラリが行を読む
// その場で DUP を見る）に合わせて、期待する行を直した。

const adapter = createAsm80Adapter();

const DUP_MESSAGE =
  'DUP is supported only as the entire operand list of DB or DW';

const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface DumpRow {
  line?: string;
  oldline?: string;
  numline?: number;
  opcode?: string;
  paramstring?: string;
  remark?: string;
  macro?: string | null;
  ifskip?: boolean;
  lens?: number[];
}

async function libraryDump(source: string): Promise<DumpRow[]> {
  const result = (await compile(
    source,
    fileSystem,
    { assembler: 'z80' },
    'source.z80',
  )) as { dump: DumpRow[] };

  expect(Array.isArray(result.dump)).toBe(true);
  return result.dump;
}

function emittedBytes(rows: readonly DumpRow[]): number[] {
  return rows
    .filter((row) => row.ifskip !== true)
    .flatMap((row) => row.lens ?? [])
    .map((value) => value & 0xFF);
}

async function expectDupRejected(
  source: string,
  libraryBytes: readonly number[],
  line: number | undefined,
): Promise<void> {
  // ライブラリは成功し、実際に問題のバイト列を出す。
  const rows = await libraryDump(source);
  expect(emittedBytes(rows)).toEqual(libraryBytes);

  const result = await adapter.assemble(source);
  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error(
      `DUP was accepted: ${JSON.stringify(
        result.program.segments.map((segment) =>
          Array.from(segment.bytes),
        ),
      )}`,
    );
  }

  expect(result.errors).toHaveLength(1);
  expect(result.errors[0]?.message).toBe(DUP_MESSAGE);
  expect(result.errors[0]?.line).toBe(line);
}

async function expectAccepted(
  source: string,
  expected: readonly number[],
): Promise<void> {
  const rows = await libraryDump(source);
  expect(emittedBytes(rows)).toEqual(expected);

  const result = await adapter.assemble(source);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }

  expect(
    result.program.segments.flatMap((segment) =>
      Array.from(segment.bytes),
    ),
  ).toEqual(expected);
}

const macro = (body: string, call: string): string =>
  ['M1 .MACRO', body, '.ENDM', call].join('\n');

describe('Stage 2a 再レビュー 5 回目: 展開後のコロンなしラベル', () => {
  it('読み直す前のDUPはoldlineだけに残る', async () => {
    const source = macro('L %%1', 'M1 {1 DUP (DB 3),9}');
    const rows = await libraryDump(source);

    expect(emittedBytes(rows)).toEqual([0x03]);

    const row = rows.find((item) => item.opcode === 'DB');

    expect(row).toMatchObject({
      numline: 2,
      line: 'L: DB 3',
      oldline: 'L 1 DUP (DB 3),9',
      paramstring: '3',
      macro: 'M1',
      lens: [0x03],
    });
  });

  it('展開後の読み直しで末尾のデータが消える', async () => {
    await expectDupRejected(
      macro('L %%1', 'M1 {1 DUP (DB 3),9}'),
      [0x03],
      2,
    );
  });

  it('展開後の読み直しで先頭のデータが消える', async () => {
    await expectDupRejected(
      macro('L 5,%%1', 'M1 {1 DUP (DB 3)}'),
      [0x03],
      2,
    );
  });

  it('本体に書かれたDBも置き換えられる', async () => {
    await expectDupRejected(
      macro('L DB %%1', 'M1 {5,1 DUP (DB 3),9}'),
      [0x03],
      2,
    );
  });

  it('本体のBITと元のビット番号の両方が消える', async () => {
    await expectDupRejected(
      macro('L BIT %%1', 'M1 {7,1 DUP (BIT 2,A)}'),
      [0xCB, 0x57],
      2,
    );
  });

  it('正しいLDのバイト列に変換されても拒否する', async () => {
    await expectDupRejected(
      macro('L %%1', 'M1 {1 DUP (LD A,3),9}'),
      [0x3E, 0x03],
      2,
    );
  });

  it('DUPのないコロンなしラベルの読み直しは通す', async () => {
    await expectAccepted(
      macro('L %%1', 'M1 {DB 3}'),
      [0x03],
    );
  });
});

describe('Stage 2a 再レビュー 5 回目: 読み直しと入れ子の組み合わせ', () => {
  const source = [
    'M2 .MACRO',
    'BIT %%1,%%2',
    '.ENDM',
    'M1 .MACRO',
    'L %%1',
    '.ENDM',
    'M1 {1 DUP (M2 2,A),9}',
  ].join('\n');

  it('内側の展開マーカーにもoldlineにもDUPが残らない', async () => {
    const rows = await libraryDump(source);

    expect(emittedBytes(rows)).toEqual([0xCB, 0x57]);

    const markers = rows
      .map((row) => row.remark)
      .filter((remark) => remark?.startsWith('*Macro unroll: '));

    expect(markers).toEqual([
      '*Macro unroll: M1 {1 DUP (M2 2,A),9}',
      '*Macro unroll: L: M2 2,A',
    ]);

    expect(rows.some((row) => row.oldline?.includes('DUP'))).toBe(
      false,
    );
  });

  it('読み直された呼び出しで引数が消えても成功させない', async () => {
    const rows = await libraryDump(source);
    expect(emittedBytes(rows)).toEqual([0xCB, 0x57]);

    const result = await adapter.assemble(source);
    expect(result.ok).toBe(false);

    if (result.ok) {
      throw new Error('Nested DUP silently produced BIT 2,A');
    }

    // 行番号は、展開前の行を取得する方法に依存するため固定しない。
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.message).toBe(DUP_MESSAGE);
  });
});

describe('Stage 2a 再レビュー 5 回目: compileの行の正規化', () => {
  it('&lt;のセミコロンをコメントとして扱わない', async () => {
    await expectDupRejected(
      'L 5&lt;1,1 DUP (DB 3),9',
      [0x03],
      1,
    );
  });

  it('&gt;の後ろから別の命令が現れる', async () => {
    await expectDupRejected(
      'L 5&gt;1,1 DUP (BIT 2,A),9',
      [0xCB, 0x57],
      1,
    );
  });

  it('正規化後のソースのDUPも命令の照合より先になる', async () => {
    await expectDupRejected(
      'BIT 8,A\nDB 5&lt;1,2 DUP (3)',
      [0xCB, 0x87, 0x03, 0x03],
      2,
    );
  });
});

describe('Stage 2a 再レビュー 5 回目: 引用文字列の復元', () => {
  it('.ERRORでは引用文字列がparamstringに復元される', async () => {
    const source = '.IF 0\n.ERROR "1 DUP (2)"\n.ENDIF\nNOP';
    const rows = await libraryDump(source);

    expect(emittedBytes(rows)).toEqual([0x00]);
    expect(rows.find((row) => row.opcode === '.ERROR')).toMatchObject({
      numline: 2,
      paramstring: '"1 DUP (2)"',
    });
  });

  it('飛ばされた.ERRORの引用文字列をDUPと誤判定しない', async () => {
    await expectAccepted(
      '.IF 0\n.ERROR "1 DUP (2)"\n.ENDIF\nNOP',
      [0x00],
    );
  });

  it('引用文字列の後ろの本物のDUPを最初の誤りにする', async () => {
    await expectDupRejected(
      '.IF 0\n.ERROR "1 DUP (2)"\n.ENDIF\nDB 5,1 DUP (3)',
      [0x03],
      4,
    );
  });
});

describe('Stage 2a 再レビュー 5 回目: マクロの回数の位置引数', () => {
  it('位置引数が展開後にDBの回数全体になる', async () => {
    await expectAccepted(
      macro('DB %%1 DUP (3)', 'M1 2'),
      [0x03, 0x03],
    );
  });

  it('回数と繰り返す値の両方を位置引数で指定する', async () => {
    await expectAccepted(
      macro('DB %%1 DUP (%%2)', 'M1 2,5'),
      [0x05, 0x05],
    );
  });
});

describe('Stage 2a 再レビュー 5 回目: 空の入れ子マクロ', () => {
  // Codex の期待は「行不明」（S2a-12 (o) の決まり）だった。(p) で、ライブラリが行を読むその場で見るようにしたので、
  // 外側の本体で、DUP の入った引数で内側を呼んだ行（4）を指す。
  it('外側の後続のNOPではなく、外側の本体で空の内側を呼んだ行を指す', async () => {
    const source = [
      'M2 .MACRO',
      '.ENDM',
      'M1 .MACRO',
      'M2 %%1',
      'NOP',
      '.ENDM',
      'M1 {1 DUP (3)}',
    ].join('\n');

    await expectDupRejected(source, [0x00], 4);
  });
});
