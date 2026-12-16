import { describe, expect, it } from 'vitest';
import { compile } from '@asm80/core';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a の再レビュー 4 回目で足した、アダプタの回帰（docs/architecture.md S2a-12 (o)）。
// Codex のテスト（単位 2）を入れたもの。マクロの引数の `DUP` は、選んだ直し方（呼び出しの行のエラーにし、
// データだけのマクロも断る）に合わせて、エラーの行と文と期待を直した。見つけ方は、5 回目（S2a-12 (p)）で、
// ソースの読み直しから、ライブラリが行を読むその場で見るやり方に変えた（期待は変わらない）。

const adapter = createAsm80Adapter();

const DUP_MESSAGE = 'DUP is supported only as the entire operand list of DB or DW';

const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface DumpRow {
  numline?: number;
  opcode?: string;
  macro?: string | null;
  remark?: string;
  lens?: number[];
  ifskip?: boolean;
}

interface LibraryResult {
  dump: DumpRow[];
}

async function libraryRows(source: string): Promise<DumpRow[]> {
  const result = await compile(
    source,
    fileSystem,
    { assembler: 'z80' },
    'source.z80',
  ) as LibraryResult;

  expect(Array.isArray(result.dump)).toBe(true);
  return result.dump;
}

async function libraryBytes(source: string): Promise<number[]> {
  const rows = await libraryRows(source);
  return rows
    .filter((row) => row.ifskip !== true)
    .flatMap((row) => row.lens ?? []);
}

async function expectAccepted(
  source: string,
  expected: readonly number[],
): Promise<void> {
  expect(await libraryBytes(source)).toEqual(expected);

  const result = await adapter.assemble(source);

  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }

  expect(result.program.segments).toHaveLength(1);

  const segment = result.program.segments[0];
  if (segment === undefined) {
    throw new Error('Missing segment');
  }

  expect(segment.address).toBe(0x0000);
  expect(Array.from(segment.bytes)).toEqual(expected);
}

async function expectMacroDup(
  source: string,
  line: number,
  produced: readonly number[],
): Promise<void> {
  // ライブラリ自身が拒否しただけでは成功させない。
  expect(await libraryBytes(source)).toEqual(produced);

  const result = await adapter.assemble(source);

  if (result.ok) {
    const bytes = result.program.segments.flatMap(
      (segment) => Array.from(segment.bytes),
    );
    throw new Error(
      `DUP silently changed the instruction: ${JSON.stringify(bytes)}`,
    );
  }

  expect(result.errors).toEqual([
    { line, message: DUP_MESSAGE },
  ]);
}

function macro(body: string, call: string): string {
  return [
    'M1: .MACRO',
    body,
    '.ENDM',
    call,
  ].join('\n');
}

const BIT_BODY = 'BIT %%1,%%2';
const DUP_CALL = 'M1 7,1 DUP (2,A)';

describe('Stage 2a 再レビュー 4 回目: 実ライブラリの展開構造', () => {
  it('複数行の本体では2行目のmacroがnullになる', async () => {
    const source = macro(`DB 0\n${BIT_BODY}`, DUP_CALL);
    const rows = await libraryRows(source);

    const marker = rows.findIndex(
      (row) => row.remark?.startsWith('*Macro unroll:') === true,
    );

    expect(marker).toBeGreaterThanOrEqual(0);

    expect(rows[marker + 1]).toMatchObject({
      numline: 2,
      opcode: 'DB',
      macro: 'M1',
      lens: [0x00],
    });

    expect(rows[marker + 2]).toMatchObject({
      numline: 3,
      opcode: 'BIT',
      macro: null,
      lens: [0xCB, 0x57],
    });
  });

  it('実ソース行のコメントにも展開マーカーと同じ文字列が入る', async () => {
    const source = 'NOP ;*Macro unroll: M1 1 DUP (2,A)';
    const rows = await libraryRows(source);

    expect(rows.find((row) => row.opcode === 'NOP')).toMatchObject({
      numline: 1,
      opcode: 'NOP',
      remark: '*Macro unroll: M1 1 DUP (2,A)',
      lens: [0x00],
    });
  });

  it('入れ子の展開では内側の呼び出しからDUPが消えている', async () => {
    const source = [
      'M2: .MACRO',
      BIT_BODY,
      '.ENDM',
      'M1: .MACRO',
      'M2 %%1,%%2',
      '.ENDM',
      DUP_CALL,
    ].join('\n');

    const rows = await libraryRows(source);
    const markers = rows
      .map((row) => row.remark)
      .filter((remark) => remark?.startsWith('*Macro unroll:'));

    expect(markers).toEqual([
      '*Macro unroll: M1 7,1 DUP (2,A)',
      '*Macro unroll: M2 2,A',
    ]);
  });
});

// 以下、エラーの行は呼び出しの行（S2a-12 (o)）。
describe('Stage 2a 再レビュー 4 回目: マクロ引数のDUPの見逃し', () => {
  it('データ定義の後のBITでもDUPを拒否する', async () => {
    await expectMacroDup(
      macro(`DB 0\n${BIT_BODY}`, DUP_CALL),
      5,
      [0x00, 0xCB, 0x57],
    );
  });

  it('条件成立したIF内のBITでもDUPを拒否する', async () => {
    await expectMacroDup(
      macro(`.IF 1\n${BIT_BODY}\n.ENDIF`, DUP_CALL),
      6,
      [0xCB, 0x57],
    );
  });

  it('内側の展開マーカーで外側のDUPを忘れない', async () => {
    const source = [
      'M2: .MACRO',
      BIT_BODY,
      '.ENDM',
      'M1: .MACRO',
      'M2 %%1,%%2',
      '.ENDM',
      DUP_CALL,
    ].join('\n');

    await expectMacroDup(source, 7, [0xCB, 0x57]);
  });

  it('呼び出し元コメントでDUPの検査を解除できない', async () => {
    await expectMacroDup(
      macro(BIT_BODY, `${DUP_CALL} ;*Macro unroll: foo`),
      4,
      [0xCB, 0x57],
    );
  });

  it('グループ内のセミコロンより後ろのDUPも検出する', async () => {
    await expectMacroDup(
      macro(BIT_BODY, 'M1 7,A,{;},1 DUP (2,A)'),
      4,
      [0xCB, 0x57],
    );
  });
});

describe('Stage 2a 再レビュー 4 回目: DUPの誤拒否を防ぐ', () => {
  it('通常命令のコメントを内部マーカーと混同しない', async () => {
    await expectAccepted(
      'NOP ;*Macro unroll: M1 1 DUP (2,A)',
      [0x00],
    );
  });

  it('被演算子のある通常命令のコメントも無視する', async () => {
    await expectAccepted(
      'LD A,(HL) ;*Macro unroll: 1 DUP (X)',
      [0x7E],
    );
  });

  it('展開先へコピーされた呼び出し元コメントを無視する', async () => {
    await expectAccepted(
      macro(BIT_BODY, 'M1 7,A ;*Macro unroll: M1 1 DUP (2,A)'),
      [0xCB, 0x7F],
    );
  });

  it('数字とDUPで終わるマクロ名を引数に含めない', async () => {
    const source = [
      'M1DUP: .MACRO',
      'LD A,%%1',
      '.ENDM',
      'M1DUP (3)',
    ].join('\n');

    await expectAccepted(source, [0x3A, 0x03, 0x00]);
  });

  it('ライブラリが展開しないグループ内のDUPを無視する', async () => {
    await expectAccepted(
      macro(BIT_BODY, 'M1 7,A,{1 DUP (2,A)}'),
      [0xCB, 0x7F],
    );
  });

  it('セミコロンを含む文字定数内のDUPを無視する', async () => {
    await expectAccepted(
      macro(BIT_BODY, "M1 7,A,';1 DUP (2,A)'"),
      [0xCB, 0x7F],
    );
  });
});

// マクロの引数の `DUP` は、本体が空・データだけ・条件不成立でも断る（S2a-12 (o)）。展開の範囲は追わないので、
// 次の行に引き継ぐかどうかの問題は無くなった。
describe('Stage 2a 再レビュー 4 回目: 展開範囲に関わらず呼び出しの行で断る', () => {
  it('空のマクロのDUPも、呼び出しの行で断る', async () => {
    await expectMacroDup(macro('', 'M1 1 DUP (3)\nNOP'), 4, [0x00]);
  });

  it('条件不成立の本体のマクロのDUPも、呼び出しの行で断る', async () => {
    await expectMacroDup(macro('.IF 0\nNOP\n.ENDIF', 'M1 1 DUP (3)\nNOP'), 6, [0x00]);
  });

  it('連続するデータマクロのDUPも、呼び出しの行で断る', async () => {
    await expectMacroDup(macro('DB %%1,%%2', 'M1 2 DUP (3)\nM1 4,5\nNOP'), 4, [0x03, 0x03, 0x04, 0x05, 0x00]);
  });

  it('正常な呼び出しの直後のDUPは検出する', async () => {
    await expectMacroDup(
      macro(BIT_BODY, `M1 7,A\n${DUP_CALL}`),
      5,
      [0xCB, 0x7F, 0xCB, 0x57],
    );
  });
});
