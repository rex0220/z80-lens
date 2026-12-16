import { asm, compile } from '@asm80/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a 再レビュー 7 回目（S2a-12 (r)）: 単位 1（アダプタのコード）。
// Codex のテスト（単位 1）を入れたもの。読むと例外を投げる CPU（ゲッター・Proxy）の 2 件は、守らないと決めたので
// 除き、飛ばす命令の 1 件は単位 2 のテストと重なるので除いた。何千桁もの数字の被演算子、DUP の式がライブラリと
// 同じ文に当たること（S2a-12 (r) で足した）、行番号にならない numline、relaxed に CPU の名前とオブジェクトを渡す場合。

const DUP_MESSAGE =
  'DUP is supported only as the entire operand list of DB or DW';

const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface TestCpu {
  cpu: string;
  parseOpcode(
    statement: unknown,
    ...rest: unknown[]
  ): unknown;
}

interface DumpRow {
  opcode?: string;
  numline?: number;
  ifskip?: boolean;
  lens?: number[];
}

interface LibraryResult {
  dump: DumpRow[];
}

vi.mock('@asm80/core', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@asm80/core')>();

  const originalAsm = original.asm as {
    cpus: unknown[];
  };

  return {
    ...original,
    asm: {
      ...originalAsm,
      cpus: [...originalAsm.cpus],
    },
    compile: vi.fn(original.compile),
  };
});

const library = asm as { cpus: unknown[] };
const originalCpus = [...library.cpus];
const compileMock = vi.mocked(compile);

afterEach(() => {
  library.cpus = [...originalCpus];
  compileMock.mockReset();
  vi.restoreAllMocks();
});

function realZ80(): TestCpu {
  const found = originalCpus.find((value) => {
    if (typeof value !== 'object' || value === null) {
      return false;
    }

    const cpu = value as Partial<TestCpu>;

    return (
      typeof cpu.cpu === 'string' &&
      cpu.cpu.toUpperCase() === 'Z80' &&
      typeof cpu.parseOpcode === 'function'
    );
  });

  if (found === undefined) {
    throw new Error('The library has no usable Z80');
  }

  return found as TestCpu;
}

async function libraryDump(source: string): Promise<DumpRow[]> {
  const result = (await compile(
    source,
    fileSystem,
    { assembler: 'z80' },
    'source.z80',
  )) as LibraryResult;

  expect(Array.isArray(result.dump)).toBe(true);
  return result.dump;
}

function bytesOf(rows: readonly DumpRow[]): number[] {
  return rows
    .filter((row) => row.ifskip !== true)
    .flatMap((row) => row.lens ?? [])
    .map((value) => value & 0xFF);
}

async function expectBytes(
  source: string,
  expected: number[],
): Promise<void> {
  const result = await createAsm80Adapter().assemble(source);

  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }

  expect(
    result.program.segments.flatMap((segment) =>
      Array.from(segment.bytes),
    ),
  ).toEqual(expected);
}

describe('Stage 2a 再レビュー 7 回目: 長い数字列', () => {
  it('先頭ゼロの長いビット番号を DUP と誤認しない', async () => {
    const source = `BIT ${'0'.repeat(8_000)}1,A`;
    const expected = [0xCB, 0x4F];

    expect(bytesOf(await libraryDump(source))).toEqual(expected);
    await expectBytes(source, expected);
  }, 15_000);
});

describe('Stage 2a 再レビュー 7 回目: DUP の行番号', () => {
  const invalidLines: unknown[] = [
    undefined,
    null,
    0,
    -0,
    -1,
    0.5,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    '1',
    true,
  ];

  function readInvalidLines(
    knownLine: number | undefined,
  ): void {
    library.cpus = [
      {
        cpu: 'Z80',
        parseOpcode: () => null,
      },
    ];

    compileMock.mockImplementationOnce(
      async (_source, _fileSystem, options) => {
        if (typeof options.assembler === 'string') {
          throw new Error('Expected a wrapped CPU');
        }

        const cpu = options.assembler as TestCpu;

        const notify = (numline: unknown): void => {
          cpu.parseOpcode({
            numline,
            opcode: 'M1',
            paramstring: '1 DUP (2)',
          });
        };

        invalidLines.forEach(notify);

        if (knownLine !== undefined) {
          notify(knownLine);
        }

        invalidLines.forEach(notify);

        return {
          dump: invalidLines.map((numline) => ({
            numline,
            opcode: 'DB',
            paramstring: '5,1 DUP (3)',
            params: ['3'],
            addr: 0,
            lens: [0x03],
          })),
        };
      },
    );
  }

  it('不正な行番号が前後と出力行にあっても有効な行を保持する', async () => {
    readInvalidLines(6);

    await expect(
      createAsm80Adapter().assemble(''),
    ).resolves.toEqual({
      ok: false,
      errors: [{ line: 6, message: DUP_MESSAGE }],
    });
  });

  it('すべて不正な行番号でも DUP の検出自体を失わない', async () => {
    readInvalidLines(undefined);

    await expect(
      createAsm80Adapter().assemble(''),
    ).resolves.toEqual({
      ok: false,
      errors: [{ line: undefined, message: DUP_MESSAGE }],
    });
  });
});

describe('Stage 2a 再レビュー 7 回目: relaxed の同等性', () => {
  it('名前と CPU オブジェクトで複数の診断の順序と行が一致する', async () => {
    const source = [
      'JR 200',
      'LD A,(IY-129)',
      'NOP',
    ].join('\n');

    async function diagnostics(
      assembler: string | object,
    ): Promise<unknown[]> {
      const result = await compile(
        source,
        fileSystem,
        { assembler, relaxed: true },
        'source.z80',
      ).then(
        () => undefined,
        (error: unknown) => error,
      );

      // この入力が本当に失敗することを確認する。
      if (
        typeof result !== 'object' ||
        result === null ||
        !('errors' in result) ||
        !Array.isArray(result.errors)
      ) {
        throw new Error('Expected relaxed compilation errors');
      }

      const errors = result.errors as {
        msg?: string;
        wline?: { numline?: number };
        s?: { numline?: number };
      }[];

      return errors.map((error) => ({
        message: error.msg,
        line: error.wline?.numline ?? error.s?.numline,
      }));
    }

    const expected = [
      {
        line: 1,
        message: 'Target is out of relative jump reach',
      },
      {
        line: 2,
        message: 'Index out of range (-129)',
      },
    ];

    expect(await diagnostics('z80')).toEqual(expected);
    expect(await diagnostics(realZ80())).toEqual(expected);

    await expect(
      createAsm80Adapter().assemble(source),
    ).resolves.toEqual({
      ok: false,
      errors: [expected[0]!],
    });
  });
});

describe('Stage 2a 再レビュー 7 回目: DUP の式（S2a-12 (r) で足した）', () => {
  // ライブラリの parseLine.js が DUP を展開する式。アダプタは、当たるかどうかだけを見るので、数字を 1 桁にした式を
  // 使う（何千桁もの数字で時間が伸びないため）。当たる文が同じことを、マクロの呼び出しの引数（名前が DB・DW で
  // ないので、当たれば DUP のエラー）で確かめる。式がライブラリにあることは asm80-library.test.ts で確かめる。
  const LIBRARY_DUP = /([0-9]+)\s*DUP\s*\((.*)\)/i;
  const digits = '0'.repeat(5_000);

  it.each([
    '1 DUP (2)',
    '12DUP(3)',
    '1  DUP  ( )',
    '9\tDUP\t(X)',
    'X1 dup (2)',
    'A1DUP(3)',
    '0x10 DUP (1)',
    '12 3 DUP (4)',
    '5,2 DUP (3),9',
    `${digits}1,1 DUP (2)`,
    `${digits}1,A`,
    `${digits}1 DUP (2)`,
    '1 DUP 2',
    '1 DUPX (2)',
    '1 DUP (2',
    'DUP (1)',
    'X DUP (1)',
  ])('%s', async (operands) => {
    const source = ['M1 .MACRO', ' NOP', '.ENDM', ` M1 ${operands}`].join('\n');
    const result = await createAsm80Adapter().assemble(source);
    const rejected = !result.ok && result.errors[0]?.message === DUP_MESSAGE;

    expect(rejected).toBe(LIBRARY_DUP.test(operands));
    if (rejected) {
      expect(result).toEqual({ ok: false, errors: [{ line: 4, message: DUP_MESSAGE }] });
    } else {
      // 当たらないものは、マクロを展開して NOP だけになる（ライブラリが DUP を置き換えない）。
      expect(result.ok).toBe(true);
    }
  });
});
