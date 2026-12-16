import { compile } from '@asm80/core';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a 再レビュー 6 回目（S2a-12 (q)）: 単位 2（外から見た動き）。
// Codex のテスト（単位 2）を入れたもの。本物のライブラリの出力と、アダプタの外から見た結果を比べる。

const adapter = createAsm80Adapter();

const DUP_MESSAGE =
  'DUP is supported only as the entire operand list of DB or DW';

const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface DumpRow {
  numline?: number;
  opcode?: string;
  paramstring?: string;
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

async function expectDupError(
  source: string,
  line: number,
): Promise<void> {
  // assemble 自体が reject した場合も失敗させる。
  await expect(adapter.assemble(source)).resolves.toEqual({
    ok: false,
    errors: [{ line, message: DUP_MESSAGE }],
  });
}

async function expectBothBytes(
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
    result.program.segments.flatMap(
      (segment) => Array.from(segment.bytes),
    ),
  ).toEqual(expected);
}

describe('Stage 2a 再レビュー 6 回目: DUP の大量展開とエラーの集計', () => {
  it(
    '32KB に収まる繰り返し命令でも、DUP エラーを通常の結果で返す',
    async () => {
      const count = 32_768;

      const source = [
        `.REPT ${count}`,
        'INC 1 DUP (A)',
        '.ENDM',
      ].join('\n');

      // ライブラリは INC A として全命令を出力する。
      // 無限ループやアドレス空間超過を利用しない。
      const rows = await libraryDump(source);

      const instructions = rows.filter(
        (row) => row.opcode === 'INC',
      );

      expect(instructions).toHaveLength(count);

      expect(
        instructions.every(
          (row) =>
            row.numline === 3 &&
            row.paramstring === '1 DUP (A)' &&
            row.lens?.length === 1 &&
            row.lens[0] === 0x3C,
        ),
      ).toBe(true);

      expect(emittedBytes(rows)).toHaveLength(count);

      // 5094175 では Math.min(...lines) が
      // RangeError を投げる環境がある。
      // .REPT 本体の行番号は .ENDM の行。
      await expectDupError(source, 3);
    },
    20_000,
  );

  it('未使用の巨大な DUP が実際のエラー行を隠さない', async () => {
    const source = [
      'M1 .MACRO',
      'DB 5,100000 DUP (3)',
      '.ENDM',
      'DB 4,1 DUP (6)',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(emittedBytes(rows)).toEqual([0x06]);

    // 未使用の本体はデータ行として出力されない。
    expect(
      rows.filter((row) => row.opcode === 'DB')
        .map((row) => row.numline),
    ).toEqual([4]);

    await expectDupError(source, 4);
  });

  it('繰り返し内の飛ばされたデータ行にも .ENDM の行番号を使う', async () => {
    const source = [
      '.REPT 3',
      '.IF 0',
      'DB 5,1 DUP (3)',
      '.ENDIF',
      '.ENDM',
      'NOP',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(emittedBytes(rows)).toEqual([0x00]);

    const skipped = rows.filter(
      (row) => row.opcode === 'DB',
    );

    expect(skipped).toHaveLength(3);

    expect(
      skipped.every(
        (row) =>
          row.numline === 5 &&
          row.ifskip === true &&
          row.paramstring === '5,1 DUP (3)',
      ),
    ).toBe(true);

    await expectDupError(source, 5);
  });
});

describe('Stage 2a 再レビュー 6 回目: 展開後に成立する正しい DUP', () => {
  it('名前付き引数、%%M、.word、大小文字混在を同時に扱える', async () => {
    const source = [
      'M1 .MACRO n',
      '%%M: .word n dUp (0x1234)',
      '.ENDM',
      'M1 2',
      'M1 1',
    ].join('\n');

    // 2 語と 1 語。各語はリトルエンディアン。
    await expectBothBytes(source, [
      0x34, 0x12,
      0x34, 0x12,
      0x34, 0x12,
    ]);
  });

  it('飛ばした .ERROR と有効な .ELSE の全体 DUP を区別する', async () => {
    const source = [
      'M1 .MACRO',
      '.IF 0',
      '.ERROR "1 DUP (2)"',
      '.ELSE',
      'DB %%1',
      '.ENDIF',
      '.ENDM',
      'M1 {2 DUP (3)}',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(
      rows.find((row) => row.opcode === '.ERROR'),
    ).toMatchObject({
      numline: 3,
      ifskip: true,
      paramstring: '"1 DUP (2)"',
    });

    expect(
      rows.find((row) => row.opcode === 'DB'),
    ).toMatchObject({
      numline: 5,
      paramstring: '2 DUP (3)',
      lens: [0x03, 0x03],
    });

    await expectBothBytes(source, [0x03, 0x03]);
  });

  it('同じ本体を正しい引数と不正な引数で順に呼び出す', async () => {
    const source = [
      'm1 .macro',
      '%%M: DB %%1',
      '.endm',
      'm1 {2 dUp (3)}',
      'm1 {5,1 dUp (3)}',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(emittedBytes(rows)).toEqual([
      0x03, 0x03, 0x03,
    ]);

    expect(
      rows.filter((row) => row.opcode === 'DB')
        .map((row) => row.paramstring),
    ).toEqual([
      '2 dUp (3)',
      '5,1 dUp (3)',
    ]);

    // 2 回目だけが誤り。同じ本体の行番号を使う。
    await expectDupError(source, 2);
  });

  it('定数名と文字列と文字定数とコメントを混同しない', async () => {
    const source = [
      'DUP1: EQU 2',
      'DB DUP1, "1 DUP (2)",\'D\' ;1 DUP (2)',
    ].join('\n');

    await expectBothBytes(source, [
      0x02,
      0x31, 0x20, 0x44, 0x55, 0x50,
      0x20, 0x28, 0x32, 0x29,
      0x44,
    ]);
  });
});

describe('Stage 2a 再レビュー 6 回目: 複数の検査経路と DUP の優先順位', () => {
  it('解析時に見つけた行より小さい展開後のデータ行を選ぶ', async () => {
    const source = [
      'M1 .MACRO',
      'DB %%1',
      '.ENDM',
      'BIT 8,A',
      'M1 {5,2 DUP (3)}',
      'INC 1 DUP (A)',
    ].join('\n');

    expect(emittedBytes(await libraryDump(source))).toEqual([
      0xCB, 0x87, 0x03, 0x03, 0x3C,
    ]);

    // 行 2 は出力の検査で見つかる。
    // 行 6 は parseOpcode で先に見つかる。
    // 行 4 のビット番号の誤りよりも DUP が先。
    await expectDupError(source, 2);
  });

  it('展開後の不正な DUP よりライブラリの例外が先になる', async () => {
    const source = [
      'M1 .MACRO',
      'DB %%1',
      '.ENDM',
      'M1 {5,1 DUP (2)}',
      '.ERROR "fail"',
    ].join('\n');

    // 例外を起こす入力が実際に失敗することを確認する。
    await expect(
      compile(
        source,
        fileSystem,
        { assembler: 'z80' },
        'source.z80',
      ),
    ).rejects.toMatchObject({
      error: { msg: '"fail"' },
    });

    await expect(adapter.assemble(source)).resolves.toEqual({
      ok: false,
      errors: [{ line: 5, message: '"fail"' }],
    });
  });

  it('開始アドレスの範囲外より DUP が先になる', async () => {
    const invalidEntry = '.ENT 65536\nNOP';

    // DUP が無ければ開始アドレスのエラーになる。
    await expect(adapter.assemble(invalidEntry)).resolves.toEqual({
      ok: false,
      errors: [{
        line: 1,
        message: 'Entry address out of range: 0x10000',
      }],
    });

    const source = '.ENT 65536\nDB 5,1 DUP (3)';

    expect(emittedBytes(await libraryDump(source))).toEqual([
      0x03,
    ]);

    await expectDupError(source, 2);
  });
});
