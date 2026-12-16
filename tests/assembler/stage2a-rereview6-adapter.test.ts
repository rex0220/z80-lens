import { asm, compile } from '@asm80/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a 再レビュー 6 回目（S2a-12 (q)）: 単位 1（アダプタの DUP の検査）。
// Codex のテスト（単位 1）を入れたもの。同じ DUP の誤りを大量に見つけても、例外で終わらずに、いちばん小さい
// 行番号のエラーを返すこと（M-1）と、Z80 の CPU の探し方（m-1）。普段は本物のライブラリを使い、防御のテストだけ
// CPU の一覧と compile を差し替える。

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

interface TestCpu {
  cpu: string;
  endian?: boolean;
  parseOpcode(
    statement: unknown,
    ...rest: unknown[]
  ): unknown;
}

interface TestOptions {
  assembler: string | TestCpu;
  relaxed?: boolean;
}

// 通常は本物の compile と asm.cpus を使う。
// 防御テストだけ CPU 一覧や compile を差し替える。
vi.mock('@asm80/core', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@asm80/core')>();

  const originalAsm = original.asm as {
    cpus: TestCpu[];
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

function bytesOf(rows: readonly DumpRow[]): number[] {
  return rows
    .filter((row) => row.ifskip !== true)
    .flatMap((row) => row.lens ?? [])
    .map((value) => value & 0xFF);
}

function realZ80(): TestCpu {
  const found = originalCpus.find((candidate) => {
    if (typeof candidate !== 'object' || candidate === null) {
      return false;
    }

    const cpu = candidate as Partial<TestCpu>;

    return (
      typeof cpu.cpu === 'string' &&
      cpu.cpu.toUpperCase() === 'Z80' &&
      typeof cpu.parseOpcode === 'function'
    );
  });

  if (found === undefined) {
    throw new Error('The installed library has no usable Z80');
  }

  return found as TestCpu;
}

async function expectDupError(
  source: string,
  line: number,
): Promise<void> {
  const adapter = createAsm80Adapter();

  // reject された場合もテストを失敗させる。
  await expect(adapter.assemble(source)).resolves.toEqual({
    ok: false,
    errors: [{ line, message: DUP_MESSAGE }],
  });
}

describe('Stage 2a 再レビュー 6 回目: 大量の DUP', () => {
  it(
    '.REPT で同じ誤りが繰り返されても例外を投げない',
    async () => {
      const count = 30_000;
      const source = [
        `.REPT ${count}`,
        'BIT 1 DUP (2,A)',
        '.ENDM',
      ].join('\n');

      // ライブラリは失敗せず、BIT 2,A を 30,000 個生成する。
      const rows = await libraryDump(source);
      const bytes = bytesOf(rows);

      expect(bytes).toHaveLength(count * 2);

      expect(
        bytes.every(
          (value, index) =>
            value === (index % 2 === 0 ? 0xCB : 0x57),
        ),
      ).toBe(true);

      const instructions = rows.filter(
        (row) => row.opcode === 'BIT',
      );

      expect(instructions).toHaveLength(count);

      expect(
        instructions.every(
          (row) =>
            row.numline === 3 &&
            row.paramstring === '1 DUP (2,A)',
        ),
      ).toBe(true);

      // .REPT の本体は .ENDM の行番号を持つ。
      await expectDupError(source, 3);
    },
    30_000,
  );

  it('大量の通知を受けても、最小行番号を安全に選ぶ', async () => {
    const count = 200_000;
    let calls = 0;

    library.cpus = [
      {
        cpu: 'Z80',
        parseOpcode() {
          calls += 1;
          return null;
        },
      },
    ];

    compileMock.mockImplementationOnce(
      async (_source, _fileSystem, options) => {
        const cpu = (options as TestOptions).assembler;

        if (typeof cpu === 'string') {
          throw new Error('Expected a wrapped CPU');
        }

        const repeated = {
          numline: 80,
          opcode: 'M1',
          paramstring: '7,1 DUP (2,A)',
        };

        for (let index = 0; index < count; index += 1) {
          cpu.parseOpcode(repeated);
        }

        cpu.parseOpcode({
          opcode: 'M1',
          paramstring: '1 DUP (3)',
        });

        cpu.parseOpcode({
          numline: 12,
          opcode: 'M1',
          paramstring: '1 DUP (3)',
        });

        return {
          dump: [
            {
              numline: 4,
              opcode: 'DB',
              paramstring: '5,1 DUP (3)',
              params: ['3'],
              addr: 0,
              lens: [0x03],
            },
          ],
        };
      },
    );

    // エンジンごとの関数引数上限に依存しないよう、
    // 大量の引数展開を明示的に検出する。
    const originalMin = Math.min;
    let oversizedCall = false;

    const min = vi.spyOn(Math, 'min').mockImplementation(
      (...values: number[]): number => {
        if (values.length > 10_000) {
          oversizedCall = true;
          throw new RangeError('Too many Math.min arguments');
        }

        return originalMin(...values);
      },
    );

    try {
      const adapter = createAsm80Adapter();
      const result = await adapter.assemble('');

      expect(result).toEqual({
        ok: false,
        errors: [{ line: 4, message: DUP_MESSAGE }],
      });

      expect(calls).toBe(count + 2);
      expect(oversizedCall).toBe(false);
    } finally {
      min.mockRestore();
    }
  });
});

describe('Stage 2a 再レビュー 6 回目: Z80 の探索', () => {
  it('最初の同名 CPU が不完全でも正常な候補を選ぶ', async () => {
    const z80 = realZ80();

    // 本物のライブラリでは正常に NOP を生成できる。
    expect(bytesOf(await libraryDump('NOP'))).toEqual([0x00]);

    library.cpus = [
      { cpu: 'z80', parseOpcode: undefined },
      z80,
    ];

    const result = await createAsm80Adapter().assemble('NOP');

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error(JSON.stringify(result.errors));
    }

    expect(
      result.program.segments.flatMap((segment) =>
        Array.from(segment.bytes),
      ),
    ).toEqual([0x00]);
  });

  it('parseOpcode がプロトタイプにある CPU も利用できる', async () => {
    const z80 = realZ80();
    const derived = Object.create(z80) as TestCpu;

    expect(
      Object.prototype.hasOwnProperty.call(
        derived,
        'parseOpcode',
      ),
    ).toBe(false);

    expect(typeof derived.parseOpcode).toBe('function');

    library.cpus = [derived];

    const source = 'LD HL,0x1234\nDW 2 DUP (0xABCD)';
    const expected = [
      0x21, 0x34, 0x12,
      0xCD, 0xAB, 0xCD, 0xAB,
    ];

    expect(bytesOf(await libraryDump(source))).toEqual(expected);

    const result = await createAsm80Adapter().assemble(source);

    if (!result.ok) {
      throw new Error(JSON.stringify(result.errors));
    }

    expect(
      result.program.segments.flatMap((segment) =>
        Array.from(segment.bytes),
      ),
    ).toEqual(expected);
  });
});

describe('Stage 2a 再レビュー 6 回目: 展開順と行番号', () => {
  it('後から展開されたデータ行のほうが小さい行番号を持つ', async () => {
    const source = [
      'M1 .MACRO',
      'DB %%1',
      '.ENDM',
      'BIT 1 DUP (2,A)',
      'M1 {5,1 DUP (3)}',
    ].join('\n');

    const rows = await libraryDump(source);

    expect(bytesOf(rows)).toEqual([0xCB, 0x57, 0x03]);

    expect(
      rows
        .filter(
          (row) => row.opcode === 'BIT' || row.opcode === 'DB',
        )
        .map((row) => row.numline),
    ).toEqual([4, 2]);

    await expectDupError(source, 2);
  });

  it('名前付き仮引数が DW の回数になっても拒否しない', async () => {
    const source = [
      'M1 .MACRO n',
      'DW n DUP (0x1234)',
      '.ENDM',
      'M1 2',
    ].join('\n');

    const expected = [0x34, 0x12, 0x34, 0x12];
    const rows = await libraryDump(source);

    expect(bytesOf(rows)).toEqual(expected);

    expect(rows.find((row) => row.opcode === 'DW')).toMatchObject({
      numline: 2,
      paramstring: '2 DUP (0x1234)',
    });

    const result = await createAsm80Adapter().assemble(source);

    if (!result.ok) {
      throw new Error(JSON.stringify(result.errors));
    }

    expect(
      result.program.segments.flatMap((segment) =>
        Array.from(segment.bytes),
      ),
    ).toEqual(expected);
  });
});
