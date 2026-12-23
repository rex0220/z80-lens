import { describe, expect, it } from 'vitest';
import { compile } from '@asm80/core';
import { createAsm80Adapter } from '../../src/assembler';
import { checkInstruction } from '../../src/assembler/instruction-check';
import { decodeInstruction } from '../../src/core';

// Stage 2a の再レビュー 3 回目で足した、命令の照合の回帰（docs/architecture.md S2a-12 (n)）。
// Codex のテストを入れたもの。どちらの直し方でも通るように書かれていたところは、選んだ直し方
// （エラーの文）に合わせて厳しくした。

const adapter = createAsm80Adapter();

const NOT_IMPLEMENTED = (bytes: readonly number[]) =>
  `Operands not understood (the assembler produced ${bytes
    .map((byte) => `0x${byte.toString(16).toUpperCase().padStart(2, '0')}`)
    .join(' ')}, which the CPU does not implement)`;
const PRODUCED = (instruction: string) => `Operands not understood (the assembler produced ${instruction})`;

const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface LibraryRow {
  opcode?: string;
  lens?: number[];
}

interface LibraryOutput {
  dump: LibraryRow[];
}

async function libraryBytes(source: string): Promise<number[]> {
  const result = (await compile(source, fileSystem, {
    assembler: 'z80',
  })) as LibraryOutput;

  return result.dump.flatMap(({ lens }) =>
    (lens ?? []).map((value) => value & 0xFF),
  );
}

async function adapterBytes(source: string): Promise<number[]> {
  const result = await adapter.assemble(source);

  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }

  expect(result.program.segments).toHaveLength(1);

  return [...result.program.segments[0]!.bytes];
}

async function expectRejected(
  source: string,
  line: number,
  message: string,
): Promise<void> {
  const result = await adapter.assemble(source);

  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error('Unexpected assembly success');
  }

  expect(result.errors).toEqual([{ line, message }]);
}

describe('Stage 2a 再レビュー 3 回目: 空の変位と、メモリどうしの転送の組み合わせ', () => {
  const cases = [
    {
      instruction: 'LD (HL),(IX+)',
      operands: ['(HL)', '(IX+)'],
      bytes: [0xDD, 0x76],
    },
    {
      instruction: 'LD (HL),(IY+)',
      operands: ['(HL)', '(IY+)'],
      bytes: [0xFD, 0x76],
    },
    {
      instruction: 'LD (IX+),(HL)',
      operands: ['(IX+)', '(HL)'],
      bytes: [0xDD, 0x76],
    },
    {
      instruction: 'LD (IY+),(HL)',
      operands: ['(IY+)', '(HL)'],
      bytes: [0xFD, 0x76],
    },
  ];

  it.each(cases)(
    '$instruction は長さだけが一致する未実装命令になる',
    async ({ instruction, bytes }) => {
      const source = ` ${instruction}\n`;
      const actual = await libraryBytes(source);

      expect(actual).toEqual(bytes);

      const decoded = decodeInstruction(
        (address) => actual[address] ?? 0,
        0,
      );

      expect(decoded.info).toBeUndefined();
      expect(decoded.length).toBe(actual.length);
    },
  );

  it.each(cases)(
    '$instruction は未実装命令として受け付けない',
    async ({ instruction, bytes }) => {
      await expectRejected(` ${instruction}\n`, 1, NOT_IMPLEMENTED(bytes));
    },
  );

  it.each(cases)(
    '$instruction は照合単体でも拒否する',
    ({ operands, bytes }) => {
      const error = checkInstruction(
        'LD',
        operands,
        bytes,
        0x4000,
      );

      expect(error).toBe(NOT_IMPLEMENTED(bytes));
    },
  );

  it('後続の命令があっても誤った行で拒否する', async () => {
    const source = [
      ' ORG 0x4000',
      ' NOP',
      ' LD (HL),(IX+)',
      ' INC A',
      ' HALT',
      '',
    ].join('\n');

    expect(await libraryBytes(source)).toEqual([
      0x00,
      0xDD, 0x76,
      0x3C,
      0x76,
    ]);

    await expectRejected(source, 3, NOT_IMPLEMENTED([0xDD, 0x76]));
  });
});

describe('Stage 2a 再レビュー 3 回目: レジスタと同じ名前の定数と、括弧の中の空白', () => {
  const cases = [
    {
      symbol: 'HL',
      value: 42,
      compact: 'LD A,(HL)',
      spaced: 'LD A,( HL )',
      registerBytes: [0x7E],
      absoluteBytes: [0x3A, 0x2A, 0x00],
      produced: 'LD A,(0x002A)',
    },
    {
      symbol: 'C',
      value: 1,
      compact: 'IN A,(C)',
      spaced: 'IN A,( C )',
      registerBytes: [0xED, 0x78],
      absoluteBytes: [0xDB, 0x01],
      produced: 'IN A,(0x01)',
    },
    {
      symbol: 'C',
      value: 1,
      compact: 'OUT (C),A',
      spaced: 'OUT ( C ),A',
      registerBytes: [0xED, 0x79],
      absoluteBytes: [0xD3, 0x01],
      produced: 'OUT (0x01),A',
    },
  ];

  it.each(cases)(
    '$spaced でライブラリのアドレッシングが変わる',
    async ({
      symbol,
      value,
      compact,
      spaced,
      registerBytes,
      absoluteBytes,
    }) => {
      const definition = `${symbol} EQU ${value}\n`;

      const regular = await libraryBytes(
        `${definition} ${compact}\n`,
      );
      const altered = await libraryBytes(
        `${definition} ${spaced}\n`,
      );

      expect(regular).toEqual(registerBytes);
      expect(altered).toEqual(absoluteBytes);
      expect(altered).not.toEqual(regular);
    },
  );

  it.each(cases)(
    '$compact は同名の定数があってもレジスタ指定になる',
    async ({ symbol, value, compact, registerBytes }) => {
      const source = `${symbol} EQU ${value}\n ${compact}\n`;

      expect(await adapterBytes(source)).toEqual(registerBytes);
    },
  );

  it.each(cases)(
    '$spaced を別のアドレッシングとして載せない（読み方が 2 通りあるので、その行のエラー）',
    async ({ symbol, value, spaced, produced }) => {
      await expectRejected(`${symbol} EQU ${value}\n ${spaced}\n`, 2, PRODUCED(produced));
    },
  );

  it('B と同名の定数があっても LD A,B は転送命令', async () => {
    const source = 'B EQU 3\n LD A,B\n';

    expect(await libraryBytes(source)).toEqual([0x78]);
    expect(await adapterBytes(source)).toEqual([0x78]);
  });
});

describe('Stage 2a 再レビュー 3 回目: RST と IM の数の書き方', () => {
  const cases = [
    {
      instruction: 'RST 111000B',
      bytes: [0xFF],
    },
    {
      instruction: 'RST 1000b',
      bytes: [0xCF],
    },
    {
      instruction: 'RST 70Q',
      bytes: [0xFF],
    },
    {
      instruction: 'RST 70O',
      bytes: [0xFF],
    },
    {
      instruction: 'IM 10B',
      bytes: [0xED, 0x5E],
    },
    {
      instruction: 'IM 1B',
      bytes: [0xED, 0x56],
    },
  ];

  it.each(cases)(
    '$instruction は正しい命令を生成するため受け付ける',
    async ({ instruction, bytes }) => {
      const source = ` ${instruction}\n`;

      // ライブラリが本当に期待した命令を生成するかを
      // アダプタとは独立に検査する。
      expect(await libraryBytes(source)).toEqual(bytes);
      expect(await adapterBytes(source)).toEqual(bytes);
    },
  );

  it('0b の読み違いで別の RST になる場合は拒否する', async () => {
    const source = ' RST 0b111000\n';

    const bytes = await libraryBytes(source);

    expect(bytes).toEqual([0xC7]);
    expect(bytes).not.toEqual([0xFF]);

    const decoded = decodeInstruction(
      (address) => bytes[address] ?? 0,
      0,
    );

    expect(decoded.info?.mnemonic).toBe('RST 0x00');

    // 数の書き方の検査が、照合より先に、直し方つきの文にする（AN-3）。
    await expectRejected(source, 1, 'Unsupported number "0b111000". Write 111000B or %111000 for binary.');
  });

  it.each([
    {
      mnemonic: 'RST',
      operand: '111000B',
      bytes: [0xC7],
      produced: 'RST 0x00',
    },
    {
      mnemonic: 'RST',
      operand: '70Q',
      bytes: [0xCF],
      produced: 'RST 0x08',
    },
    {
      mnemonic: 'IM',
      operand: '10B',
      bytes: [0xED, 0x56],
      produced: 'IM 1',
    },
  ])(
    '$mnemonic $operand の数値が合わなければ拒否する',
    ({ mnemonic, operand, bytes, produced }) => {
      const error = checkInstruction(
        mnemonic,
        [operand],
        bytes,
        0x0000,
      );

      expect(error).toBe(PRODUCED(produced));
    },
  );
});
