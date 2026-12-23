import { describe, expect, it } from 'vitest';
import { compile } from '@asm80/core';
import { createAsm80Adapter } from '../../src/assembler';
import { checkInstruction } from '../../src/assembler/instruction-check';
import { decodeInstruction } from '../../src/core';

// Stage 2a の再レビュー 4 回目で足した、照合とアダプタの回帰（docs/architecture.md S2a-12 (o)）。
// Codex のテスト（単位 1）を入れたもの。マクロの引数の `DUP` は、選んだ直し方（呼び出しの行のエラーにする）に
// 合わせて、エラーの行と文を直した。見つけ方は、5 回目（S2a-12 (p)）で、ソースの読み直しから、ライブラリが
// 行を読むその場で見るやり方に変えた（期待は変わらない）。

const adapter = createAsm80Adapter();

const fileSystem = {
  readFile: (name: string): Promise<string> =>
    Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

interface DumpRow {
  readonly lens?: readonly number[];
  readonly ifskip?: boolean;
}

interface CompileResult {
  readonly dump: readonly DumpRow[];
}

async function libraryBytes(source: string): Promise<number[]> {
  const result = (await compile(source, fileSystem, {
    assembler: 'z80',
  })) as CompileResult;

  return result.dump
    .filter((row) => row.ifskip !== true)
    .flatMap((row) => row.lens ?? [])
    .map((value) => value & 0xFF);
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
    throw new Error('Missing assembled segment');
  }

  expect(Array.from(segment.bytes)).toEqual(expected);
}

async function expectRejected(
  source: string,
  line: number,
  message: string,
): Promise<void> {
  const result = await adapter.assemble(source);

  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error('The invalid source was accepted');
  }

  expect(result.errors).toEqual([{ line, message }]);
}

const PRODUCED = (instruction: string): string =>
  `Operands not understood (the assembler produced ${instruction})`;

const DUP_MESSAGE = 'DUP is supported only as the entire operand list of DB or DW';

describe('Stage 2a 再レビュー 4 回目: インデックス間接と絶対アドレス', () => {
  it.each<{
    source: string;
    operands: string[];
    correct: number[];
    incorrect: number[];
    produced: string;
  }>([
    {
      source: 'LD A,(IX+5)',
      operands: ['A', '(IX+5)'],
      correct: [0xDD, 0x7E, 0x05],
      incorrect: [0x3A, 0x05, 0x00],
      produced: 'LD A,(0x0005)',
    },
    {
      source: 'LD A,(IY-1)',
      operands: ['A', '(IY-1)'],
      correct: [0xFD, 0x7E, 0xFF],
      incorrect: [0x3A, 0xFF, 0xFF],
      produced: 'LD A,(0xFFFF)',
    },
    {
      source: 'LD (IY),A',
      operands: ['(IY)', 'A'],
      correct: [0xFD, 0x77, 0x00],
      incorrect: [0x32, 0x00, 0x00],
      produced: 'LD (0x0000),A',
    },
    {
      source: 'LD (IX),A',
      operands: ['(IX)', 'A'],
      correct: [0xDD, 0x77, 0x00],
      incorrect: [0x32, 0x00, 0x00],
      produced: 'LD (0x0000),A',
    },
  ])(
    '$source を絶対アドレス命令に取り違えない',
    async ({ source, operands, correct, incorrect, produced }) => {
      // 実ライブラリが正常なインデックス命令を生成することも確認。
      await expectAccepted(` ${source}\n`, correct);

      const decoded = decodeInstruction(
        (at) => incorrect[at] ?? 0,
        0,
      );

      expect(decoded.info).toBeDefined();
      expect(decoded.length).toBe(incorrect.length);

      expect(checkInstruction('LD', operands, correct, 0))
        .toBeUndefined();

      // 絶対アドレス命令も合法だが、ソースとは違う命令。
      expect(checkInstruction('LD', operands, incorrect, 0))
        .toBe(PRODUCED(produced));
    },
  );

  it('IX を定数として使う乗算式は絶対アドレスとして通す', async () => {
    await expectAccepted(
      'IX EQU 42\n LD A,(IX*2)\n',
      [0x3A, 0x54, 0x00],
    );
  });

  it('2つの値位置がある LD でも転送元のレジスタを見逃さない', () => {
    const immediate = [0xDD, 0x36, 0x05, 0x03];
    const transfer = [0xDD, 0x70, 0x05];

    expect(
      checkInstruction('LD', ['(IX+5)', 'B'], transfer, 0),
    ).toBeUndefined();

    expect(
      checkInstruction('LD', ['(IX+5)', 'B'], immediate, 0),
    ).toMatch(/^Operands not understood/);
  });

  it('E と同名の飛び先を相対ジャンプで使用できる', async () => {
    await expectAccepted(
      'E EQU 2\n JR E\n',
      [0x18, 0x00],
    );
  });
});

describe('Stage 2a 再レビュー 4 回目: 未実装命令の被演算子数', () => {
  it.each<{
    mnemonic: string;
    correct: string[];
    merged: string[];
    bytes: number[];
    hex: string;
  }>([
    {
      mnemonic: 'IN',
      correct: ['F', '(C)'],
      merged: ['F,(C)'],
      bytes: [0xED, 0x70],
      hex: '0xED 0x70',
    },
    {
      mnemonic: 'OUT',
      correct: ['(C)', 'F'],
      merged: ['(C),F'],
      bytes: [0xED, 0x71],
      hex: '0xED 0x71',
    },
  ])(
    '$mnemonic の被演算子1個を2個と同一視しない',
    ({ mnemonic, correct, merged, bytes, hex }) => {
      expect(merged).toHaveLength(1);
      expect(correct).toHaveLength(2);
      expect(merged.join(',')).toBe(correct.join(','));

      const decoded = decodeInstruction(
        (at) => bytes[at] ?? 0,
        0,
      );

      expect(decoded.info).toBeUndefined();
      expect(decoded.length).toBe(2);

      expect(checkInstruction(mnemonic, correct, bytes, 0))
        .toBeUndefined();

      expect(checkInstruction(mnemonic, merged, bytes, 0))
        .toBe(
          `Operands not understood (the assembler produced ${hex}, ` +
          'which the CPU does not implement)',
        );
    },
  );

  it('F と同名の定数があっても許可した2命令を保持する', async () => {
    await expectAccepted(
      'F EQU 9\n IN F , (C)\n out (c),f\n',
      [0xED, 0x70, 0xED, 0x71],
    );
  });

  it.each([
    { source: 'IN F,( C )', name: 'IN' },
    { source: 'OUT ( C ),F', name: 'OUT' },
  ])('$source はライブラリ自身が拒否する', async ({ source, name }) => {
    const text = ` ${source}\n`;

    await expect(
      compile(text, fileSystem, { assembler: 'z80' }),
    ).rejects.toMatchObject({
      error: { msg: `Unrecognized instruction ${name}` },
    });

    await expectRejected(text, 1, `Unrecognized instruction ${name}`);
  });
});

describe('Stage 2a 再レビュー 4 回目: 数値表記の境界', () => {
  it.each([
    { source: 'IM 00010b', bytes: [0xED, 0x5E] },
    { source: 'IM 0Q', bytes: [0xED, 0x46] },
    { source: 'RST 00070q', bytes: [0xFF] },
    { source: 'RST 070o', bytes: [0xFF] },
  ])('$source の先頭ゼロと基数を保持する', async ({ source, bytes }) => {
    await expectAccepted(` ${source}\n`, bytes);
  });

  it('0B1 を2進数の接尾辞表記として誤認しない', async () => {
    const source = ' RST 0B1\n';

    // ライブラリは0として読み、RST 0x00になる。
    expect(await libraryBytes(source)).toEqual([0xC7]);

    // 数の書き方の検査が、照合より先に、直し方つきの文にする（AN-3）。
    await expectRejected(source, 1, 'Unsupported number "0B1". Write 1B or %1 for binary.');
  });

  it('0BH は16進の11なのでIMの有効なモードにならない', async () => {
    const source = ' IM 0BH\n';

    await expect(
      compile(source, fileSystem, { assembler: 'z80' }),
    ).rejects.toMatchObject({
      error: { msg: 'Invalid interrupt mode' },
    });

    await expectRejected(source, 1, 'Invalid interrupt mode');
  });
});

describe('Stage 2a 再レビュー 4 回目: 入れ子のマクロとDUP', () => {
  function nestedBit(call: string): string {
    return [
      'M2: .MACRO',
      ' BIT %%1,%%2',
      ' .ENDM',
      'M1: .MACRO',
      ' M2 %%1,%%2',
      ' .ENDM',
      ` M1 ${call}`,
      '',
    ].join('\n');
  }

  it('通常の入れ子では元のビット番号を維持する', async () => {
    await expectAccepted(nestedBit('7,A'), [0xCB, 0x7F]);
  });

  it('内側の展開で外側のDUP検出結果を消さない', async () => {
    const regular = await libraryBytes(nestedBit('7,A'));
    const source = nestedBit('7,1 DUP (2,A)');
    const altered = await libraryBytes(source);

    expect(regular).toEqual([0xCB, 0x7F]);
    expect(altered).toEqual([0xCB, 0x57]);
    expect(altered).not.toEqual(regular);

    const decoded = decodeInstruction(
      (at) => altered[at] ?? 0,
      0,
    );

    expect(decoded.info?.mnemonic).toBe('BIT 2,A');

    // 呼び出しの行（7 行目）を指す（S2a-12 (o)）。
    await expectRejected(source, 7, DUP_MESSAGE);
  });

  it('データだけの内側マクロから戻った後もDUPを検出する', async () => {
    const source = [
      'M2: .MACRO',
      ' DB 1',
      ' .ENDM',
      'M1: .MACRO',
      ' M2',
      ' BIT %%1,%%2',
      ' .ENDM',
      ' M1 7,1 DUP (2,A)',
      '',
    ].join('\n');

    expect(await libraryBytes(source)).toEqual([
      0x01, 0xCB, 0x57,
    ]);

    // 呼び出しの行（8 行目）を指す（S2a-12 (o)）。
    await expectRejected(source, 8, DUP_MESSAGE);
  });
});

describe('Stage 2a 再レビュー 4 回目: 命令表収集の前提', () => {
  it.each([0xDD, 0xFD])(
    'prefix %i のCB命令は変位に依存しない',
    (prefix) => {
      for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
        const decode = (displacement: number) => {
          const bytes = [prefix, 0xCB, displacement, opcode];

          return decodeInstruction((at) => bytes[at] ?? 0, 0);
        };

        const reference = decode(0x00);

        for (const displacement of [0x7F, 0x80, 0xFF]) {
          const actual = decode(displacement);

          expect(actual.info?.mnemonic)
            .toBe(reference.info?.mnemonic);

          expect(actual.length).toBe(reference.length);
        }
      }
    },
  );
});
