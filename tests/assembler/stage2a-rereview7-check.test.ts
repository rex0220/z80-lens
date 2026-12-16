import { asm, compile } from '@asm80/core';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a 再レビュー 7 回目（S2a-12 (r)）: 単位 2（外から見た動き）。
// Codex のテスト（単位 2）を入れたもの。.IF で飛ばす命令は parseOpcode に 1 回だけ渡ること、DUP と relaxed での
// 取り直しの順序、64KB の境目、同じアダプタを同時に使う場合。

const DUP_MESSAGE =
  'DUP is supported only as the entire operand list of DB or DW';

const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface Cpu {
  cpu: string;
  parseOpcode(
    statement: unknown,
    ...rest: unknown[]
  ): unknown;
}

interface DumpRow {
  numline?: number;
  opcode?: string;
  paramstring?: string;
  ifskip?: boolean;
  lens?: number[];
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function libraryZ80(): Cpu {
  if (!isRecord(asm) || !Array.isArray(asm['cpus'])) {
    throw new Error('No CPU list');
  }

  const cpus: unknown[] = asm['cpus'];

  const cpu = cpus.find(
    (candidate) =>
      isRecord(candidate) &&
      typeof candidate['cpu'] === 'string' &&
      candidate['cpu'].toUpperCase() === 'Z80' &&
      typeof candidate['parseOpcode'] === 'function',
  );

  if (cpu === undefined) {
    throw new Error('No usable Z80');
  }

  return cpu as Cpu;
}

async function libraryDump(
  source: string,
  assembler: string | object = 'z80',
): Promise<DumpRow[]> {
  const result = (await compile(
    source,
    fileSystem,
    { assembler },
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

function dupError(line: number) {
  return {
    ok: false,
    errors: [{ line, message: DUP_MESSAGE }],
  };
}

describe('Stage 2a 再レビュー 7 回目: pass1 と飛ばす命令', () => {
  it('飛ばす命令は最初の解析だけでも DUP を検出する', async () => {
    const source = [
      '.IF 0',
      'INC 1 DUP (A)',
      '.ENDIF',
      'NOP',
    ].join('\n');

    const cpu = libraryZ80();
    const reads: number[] = [];

    const wrapped = Object.create(cpu, {
      parseOpcode: {
        value: (
          statement: unknown,
          ...rest: unknown[]
        ): unknown => {
          if (
            isRecord(statement) &&
            statement['opcode'] === 'INC' &&
            statement['paramstring'] === '1 DUP (A)' &&
            typeof statement['numline'] === 'number'
          ) {
            reads.push(statement['numline']);
          }

          return cpu.parseOpcode(statement, ...rest);
        },
      },
    }) as Cpu;

    const rows = await libraryDump(source, wrapped);

    expect(emittedBytes(rows)).toEqual([0x00]);

    expect(
      rows.find((row) => row.opcode === 'INC'),
    ).toMatchObject({
      numline: 2,
      ifskip: true,
      paramstring: '1 DUP (A)',
    });

    // 現在のライブラリでは pass1 の4回を飛ばす。
    expect(reads).toEqual([2]);

    await expect(
      createAsm80Adapter().assemble(source),
    ).resolves.toEqual(dupError(2));
  });
});

describe('Stage 2a 再レビュー 7 回目: DUP と取り直し', () => {
  it.each([
    {
      name: '先に命令の DUP、後に届かない JR',
      source: [
        'INC 1 DUP (A)',
        'JR L',
        'DS 200',
        'L: NOP',
      ].join('\n'),
      line: 2,
      message: 'Target is out of relative jump reach',
    },
    {
      name: '先に範囲外の IX、後にデータの DUP',
      source: [
        'LD A,(IX+128)',
        'DB 5,1 DUP (3)',
      ].join('\n'),
      line: 1,
      message: 'Index out of range (128)',
    },
  ])('$name', async ({ source, line, message }) => {
    // 通常モードが実際に失敗することを確認する。
    await expect(
      compile(
        source,
        fileSystem,
        { assembler: 'z80' },
        'source.z80',
      ),
    ).rejects.toMatchObject({
      error: {
        msg: expect.stringContaining('Cannot evaluate line'),
      },
    });

    // CPU の名前とオブジェクトの両方で、
    // relaxed が同じ理由と行番号を取得できる。
    for (const assembler of ['z80', libraryZ80()]) {
      await expect(
        compile(
          source,
          fileSystem,
          { assembler, relaxed: true },
          'source.z80',
        ),
      ).rejects.toMatchObject({
        errors: expect.arrayContaining([
          expect.objectContaining({
            msg: message,
            wline: expect.objectContaining({
              numline: line,
            }),
          }),
        ]),
      });
    }

    await expect(
      createAsm80Adapter().assemble(source),
    ).resolves.toEqual({
      ok: false,
      errors: [{ line, message }],
    });
  });
});

describe('Stage 2a 再レビュー 7 回目: 64KB 境界', () => {
  it(
    '正常な DB の全体 DUP で 64KB を使い切れる',
    async () => {
      const source = 'DB 65536 DUP (1)';

      const bytes = emittedBytes(await libraryDump(source));

      expect(bytes).toHaveLength(0x10000);
      expect(bytes.every((value) => value === 0x01)).toBe(true);

      const result = await createAsm80Adapter().assemble(source);

      if (!result.ok) {
        throw new Error(JSON.stringify(result.errors));
      }

      expect(result.program.segments).toHaveLength(1);

      const segment = result.program.segments[0];

      if (segment === undefined) {
        throw new Error('Missing 64KB segment');
      }

      expect(segment.bytes).toHaveLength(0x10000);
      expect(segment.bytes[0]).toBe(0x01);
      expect(segment.bytes[0xFFFF]).toBe(0x01);
    },
    20_000,
  );

  it(
    '64KB を超えても命令の DUP を先に返す',
    async () => {
      const source = [
        '.REPT 32769',
        'BIT 1 DUP (2,A)',
        '.ENDM',
      ].join('\n');

      const bytes = emittedBytes(await libraryDump(source));

      expect(bytes).toHaveLength(0x10002);
      expect(
        bytes.every(
          (value, index) =>
            value === (index % 2 === 0 ? 0xCB : 0x57),
        ),
      ).toBe(true);

      await expect(
        createAsm80Adapter().assemble(source),
      ).resolves.toEqual(dupError(3));
    },
    20_000,
  );
});

describe('Stage 2a 再レビュー 7 回目: 診断の独立性', () => {
  it('同じアダプタで同時に開始した処理が行番号を共有しない', async () => {
    const adapter = createAsm80Adapter();

    const first = 'INC 1 DUP (A)';

    const second = [
      'NOP',
      'NOP',
      'DB 5,1 DUP (3)',
    ].join('\n');

    const valid = 'DW 1 DUP (0x1234)';

    expect(emittedBytes(await libraryDump(first))).toEqual([
      0x3C,
    ]);

    expect(emittedBytes(await libraryDump(second))).toEqual([
      0x00, 0x00, 0x03,
    ]);

    expect(emittedBytes(await libraryDump(valid))).toEqual([
      0x34, 0x12,
    ]);

    const [one, two, three] = await Promise.all([
      adapter.assemble(first),
      adapter.assemble(second),
      adapter.assemble(valid),
    ]);

    expect(one).toEqual(dupError(1));
    expect(two).toEqual(dupError(3));

    if (!three.ok) {
      throw new Error(JSON.stringify(three.errors));
    }

    expect(
      three.program.segments.flatMap(
        (segment) => Array.from(segment.bytes),
      ),
    ).toEqual([0x34, 0x12]);

    await expect(adapter.assemble('NOP')).resolves.toMatchObject({
      ok: true,
    });
  });
});
