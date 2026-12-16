import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a の再レビュー 2 回目で足したアセンブラの回帰（docs/architecture.md S2a-12 (k)）。
// Codex のテストを入れたもの。ビット番号の 16 進・式は、正しいバイト列にする代わりに
// エラーにする（ライブラリは 10 進の数字しか読まず、バイト列を作り直すのはアセンブラの自作になるため）。

const adapter = createAsm80Adapter();

async function assembleOk(source: string) {
  const result = await adapter.assemble(source);

  if (!result.ok) {
    throw new Error(
      `Expected successful assembly:\n${source}\n${JSON.stringify(result.errors)}`,
    );
  }

  return result.program;
}

async function assembleError(source: string, line: number) {
  const result = await adapter.assemble(source);

  if (result.ok) {
    const output = result.program.segments.map((segment) => ({
      address: segment.address,
      bytes: Array.from(segment.bytes),
    }));

    throw new Error(
      `Expected assembly failure:\n${source}\n${JSON.stringify(output)}`,
    );
  }

  expect(result.errors).toHaveLength(1);

  const error = result.errors[0];
  if (error === undefined) {
    throw new Error('Expected one assembler error');
  }

  expect(error.line).toBe(line);
  expect(error.message.trim().length).toBeGreaterThan(0);

  return error;
}

async function expectBytes(source: string, expected: number[]) {
  const program = await assembleOk(source);

  expect(program.segments).toHaveLength(1);

  const segment = program.segments[0];
  if (segment === undefined) {
    throw new Error('Expected one segment');
  }

  expect(segment.address).toBe(0x0000);
  expect(Array.from(segment.bytes)).toEqual(expected);

  return program;
}

describe('Stage 2a 再レビュー 2 回目: 空のインデックス変位', () => {
  it.each([
    'LD A,(IX+)',
    'LD B,(IX+)',
    'LD (IY+),5',
    'LD A,(IX+())',
  ])('%s: 後続の HALT を変位や即値に取り込まない', async (instruction) => {
    await assembleError(` NOP\n ${instruction}\n HALT\n`, 2);
  });

  it('マクロ引数の空の変位も本体の行で拒否する', async () => {
    const source = [
      'M1: .MACRO',
      ' LD A,%%1',
      ' .ENDM',
      ' M1 (IX+)',
      ' HALT',
      '',
    ].join('\r\n');

    await assembleError(source, 2);
  });

  it.each([
    {
      instruction: 'LD A,(IX)',
      bytes: [0xDD, 0x7E, 0x00],
    },
    {
      instruction: 'LD A,(IX+0)',
      bytes: [0xDD, 0x7E, 0x00],
    },
    {
      instruction: 'LD A,(IX+(2-2))',
      bytes: [0xDD, 0x7E, 0x00],
    },
    {
      instruction: 'LD (IY+0),5',
      bytes: [0xFD, 0x36, 0x00, 0x05],
    },
  ])('$instruction: 値がゼロの変位は省略しない', async ({
    instruction,
    bytes,
  }) => {
    const program = await expectBytes(
      ` ${instruction}\n HALT\n`,
      [...bytes, 0x76],
    );

    expect(program.sourceMap.entries).toEqual([
      {
        line: 1,
        address: 0x0000,
        length: bytes.length,
        kind: 'code',
      },
      {
        line: 2,
        address: bytes.length,
        length: 1,
        kind: 'code',
      },
    ]);
  });
});

describe('Stage 2a 再レビュー 2 回目: BIT / RES / SET の対象', () => {
  it.each([
    'BIT 0,()',
    'BIT 0,(BC)',
    'BIT 0,ZZ',
    'BIT 0,',
    'RES 1,(DE)',
    'SET 2,',
    'BIT 1,(HL)()',
  ])('%s: 不正な対象を別の CB 命令にしない', async (instruction) => {
    await assembleError(` NOP\n ${instruction}\n HALT\n`, 2);
  });

  it('BIT 2,( HL ) を受理する場合は BIT 2,(HL) と一致する', async () => {
    const result = await adapter.assemble(' BIT 2,( HL )\n');

    if (!result.ok) {
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]?.line).toBe(1);
      expect(result.errors[0]?.message).toBeTruthy();
      return;
    }

    expect(result.program.segments).toHaveLength(1);
    expect(Array.from(result.program.segments[0]!.bytes)).toEqual([
      0xCB, 0x56,
    ]);
  });

  it('BIT 8,A を RES 0,A として載せない', async () => {
    await assembleError(' BIT 8,A\n HALT\n', 1);
  });

  it.each(['BIT 0x07,A', 'BIT 0x07,(HL)', 'BIT 1+1,A'])(
    '%s: ビット番号の先頭だけを読んだ命令を載せない（10 進の 0〜7 だけを受け付ける）',
    async (instruction) => {
      const error = await assembleError(` ${instruction}\n`, 1);
      expect(error.message).toBe('Bit number must be a decimal number 0-7');
    },
  );

  it('10 進のビット番号は、正しいバイト列になる', async () => {
    await expectBytes(' BIT 7,A\n BIT 7,(HL)\n BIT 2,A\n', [0xCB, 0x7F, 0xCB, 0x7E, 0xCB, 0x57]);
  });
});

describe('Stage 2a 再レビュー 2 回目: 間接指定の形', () => {
  it.each([
    'LD (HL),(HL)',
    'LD (HL),(IX+1)',
    'JP (IX+1)',
    'JP (IY-1)',
    'LD A,(IX)+1',
    'LD A,(IX)xxx',
    'LD HL,()',
    'JP ()',
    'IN A,()',
  ])('%s: 存在しない形式や空の式を拒否する', async (instruction) => {
    await assembleError(` NOP\n ${instruction}\n HALT\n`, 2);
  });

  it('インデックスレジスタへの正しい間接ジャンプは通す', async () => {
    await expectBytes(
      ' JP (IX)\n JP (IY)\n',
      [0xDD, 0xE9, 0xFD, 0xE9],
    );
  });

  it('入れ子の部分式を含む正しい変位は通す', async () => {
    await expectBytes(
      ' LD A,(IX+(1+2))\n HALT\n',
      [0xDD, 0x7E, 0x03, 0x76],
    );
  });
});

describe('Stage 2a 再レビュー 2 回目: params の前処理', () => {
  it.each([
    'LD A,1 DUP (A,2)(',
    'BIT 0,1 DUP (1,A)(',
    'LD A,1 DUP (A,2)junk',
  ])('%s: DUP 展開で失われた末尾を見逃さない', async (instruction) => {
    await assembleError(` ${instruction}\n HALT\n`, 1);
  });

  it('マクロ引数の文字定数とインデックス指定を区別する', async () => {
    const source = [
      'M1: .MACRO',
      ' LD A,%%1',
      ' .ENDM',
      " M1 '('",
      ' M1 (IX+1)',
      '',
    ].join('\r\n');

    const program = await expectBytes(source, [
      0x3E, 0x28,
      0xDD, 0x7E, 0x01,
    ]);

    expect(program.sourceMap.entries).toEqual([
      { line: 2, address: 0x0000, length: 2, kind: 'code' },
      { line: 2, address: 0x0002, length: 3, kind: 'code' },
    ]);
  });

  it('マクロ引数で閉じ忘れた括弧は本体の行を指す', async () => {
    const source = [
      'M1: .MACRO',
      ' LD A,%%1',
      ' .ENDM',
      ' M1 (IX+1',
      '',
    ].join('\r\n');

    const error = await assembleError(source, 2);

    expect(error.message).toBe('Unmatched parentheses in the operands');
  });

  it('繰り返しの中の文字定数の括弧を数えない', async () => {
    await expectBytes(
      " .REPT 2\n LD A,'('\n .ENDM\n HALT\n",
      [0x3E, 0x28, 0x3E, 0x28, 0x76],
    );
  });

  it('飛ばした側に空の変位があっても有効な命令だけを載せる', async () => {
    const source = [
      ' .IF 0',
      ' LD A,(IX+)',
      ' .ENDIF',
      ' LD A,(IX+0)',
      ' LD (IY+0),5',
      ' JP (IY)',
      '',
    ].join('\n');

    await expectBytes(source, [
      0xDD, 0x7E, 0x00,
      0xFD, 0x36, 0x00, 0x05,
      0xFD, 0xE9,
    ]);
  });
});

describe('Stage 2a 再レビュー 2 回目: バイト列なしとエラーの順序', () => {
  it('実ライブラリで括弧が釣り合ってもバイト列が無い命令を拒否する', async () => {
    const error = await assembleError(' LD A,()\n HALT\n', 1);

    expect(error.message).toBe(
      'Unexpected assembler output: an instruction emitted no bytes',
    );
  });

  it('範囲外の .ENT より後のバイト列なしを先に返す', async () => {
    const error = await assembleError(
      ' .ENT 0x10000\r\n LD A,()\r\n HALT\r\n',
      2,
    );

    expect(error.message).toBe(
      'Unexpected assembler output: an instruction emitted no bytes',
    );
  });

  it('ライブラリ自身が投げた未定義ラベルの誤りを優先する', async () => {
    const error = await assembleError(
      ' LD A,()\n JP nowhere\n',
      2,
    );

    expect(error.message).toMatch(/undefined variable.*NOWHERE/i);
  });

  it('マクロの定義行番号より展開した順を優先する', async () => {
    const source = [
      'M1: .MACRO',
      ' LD A,(HL',
      ' .ENDM',
      ' ORG 0x10000',
      ' M1',
      '',
    ].join('\r\n');

    const error = await assembleError(source, 4);

    expect(error.message).toBe('Address out of range: 0x10000');
  });
});
