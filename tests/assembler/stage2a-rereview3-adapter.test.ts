import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a の再レビュー 3 回目で足した、アダプタの回帰（docs/architecture.md S2a-12 (n)）。
// Codex のテストを入れたもの。どちらの直し方でも通るように書かれていたところは、選んだ直し方
// （エラーの行と文）に合わせて厳しくした。マクロの引数の `DUP` は、再レビュー 4 回目（S2a-12 (o)）で、
// 呼び出しの行のエラーにし、データだけのマクロも断ることにしたので、それに合わせて直した。

const adapter = createAsm80Adapter();

const DUP_MESSAGE = 'DUP is supported only as the entire operand list of DB or DW';
const PRODUCED = (instruction: string) => `Operands not understood (the assembler produced ${instruction})`;

async function expectBytes(
  source: string,
  expected: readonly number[],
): Promise<void> {
  const result = await adapter.assemble(source);

  if (!result.ok) {
    throw new Error(
      `Unexpected assembly error: ${JSON.stringify(result.errors)}`,
    );
  }

  expect(result.program.segments).toHaveLength(1);

  const segment = result.program.segments[0];

  if (segment === undefined) {
    throw new Error('Missing assembled segment');
  }

  expect(segment.address).toBe(0x0000);
  expect(Array.from(segment.bytes)).toEqual(expected);
}

async function expectError(
  source: string,
  line: number,
  message: RegExp,
): Promise<void> {
  const result = await adapter.assemble(source);

  if (result.ok) {
    const bytes = result.program.segments.flatMap(
      (segment) => Array.from(segment.bytes),
    );

    throw new Error(
      `Expected an assembly error, got ${JSON.stringify(bytes)}`,
    );
  }

  expect(result.errors).toHaveLength(1);
  expect(result.errors[0]).toMatchObject({
    line,
    message: expect.stringMatching(message),
  });
}

function bitMacro(call: string): string {
  return [
    'M1: .MACRO',
    ' BIT %%1,%%2',
    ' .ENDM',
    ` M1 ${call}`,
    '',
  ].join('\r\n');
}

describe('Stage 2a 再レビュー 3 回目: マクロの引数の DUP', () => {
  it('通常のマクロ呼び出しで第1引数のビット番号を保つ', async () => {
    await expectBytes(bitMacro('7,A'), [0xCB, 0x7F]);
  });

  it('コメント中のDUPはマクロ引数を書き換えない', async () => {
    await expectBytes(
      bitMacro('7,A ; 1 DUP (2,A)'),
      [0xCB, 0x7F],
    );
  });

  it.each([
    '7,1 DUP (2,A)',
    '7,1 DUP (2,A)(',
  ])(
    'マクロの第1引数までDUPで置き換わる入力を拒否する: %s',
    async (args) => {
      const result = await adapter.assemble(bitMacro(args));

      if (result.ok) {
        throw new Error(
          'DUP silently replaced the macro bit number',
        );
      }

      expect(result.errors).toHaveLength(1);

      const error = result.errors[0];

      if (error === undefined) {
        throw new Error('Missing assembly error');
      }

      // マクロの引数の `DUP` は、呼び出しの行を指す（S2a-12 (o)）。
      expect(error).toEqual({ line: 4, message: DUP_MESSAGE });
    },
  );

  it('データ定義用マクロのDUPも断る（ライブラリは前の引数を黙って捨てる。S2a-12 (o)）', async () => {
    const source = [
      'M1: .MACRO',
      ' DB %%1,%%2',
      ' .ENDM',
      ' M1 2 DUP (3)',
      '',
    ].join('\n');

    await expectError(source, 4, /^DUP is supported only as the entire operand list of DB or DW$/);
  });

  it('DUPを含む定数名とコメントを区別する', async () => {
    await expectBytes(
      'DUP1 EQU 3\n LD A,DUP1 ; 1 DUP (A,9)\n',
      [0x3E, 0x03],
    );
  });

  it('DWのDUPはリトルエンディアンを保つ', async () => {
    await expectBytes(
      ' DW 2 DUP (1)\n',
      [0x01, 0x00, 0x01, 0x00],
    );
  });
});

describe('Stage 2a 再レビュー 3 回目: レジスタと同じ名前の定数と、間接の指定', () => {
  it.each([
    {
      symbol: 'HL',
      value: '0x4000',
      canonical: 'LD A,(HL)',
      spaced: 'LD A,( HL )',
      bytes: [0x7E],
      produced: 'LD A,(0x4000)',
    },
    {
      symbol: 'HL',
      value: '0x4000',
      canonical: 'LD (HL),A',
      spaced: 'LD ( HL ),A',
      bytes: [0x77],
      produced: 'LD (0x4000),A',
    },
    {
      symbol: 'BC',
      value: '5',
      canonical: 'LD (BC),A',
      spaced: 'LD ( BC ),A',
      bytes: [0x02],
      produced: 'LD (0x0005),A',
    },
    {
      symbol: 'C',
      value: '5',
      canonical: 'IN A,(C)',
      spaced: 'IN A,( C )',
      bytes: [0xED, 0x78],
      produced: 'IN A,(0x05)',
    },
    {
      symbol: 'C',
      value: '5',
      canonical: 'OUT (C),A',
      spaced: 'OUT ( C ),A',
      bytes: [0xED, 0x79],
      produced: 'OUT (0x05),A',
    },
  ])(
    '$spaced を絶対番地・即値ポートの命令に変えない（その行のエラー）',
    async ({ symbol, value, canonical, spaced, bytes, produced }) => {
      const definition = `${symbol} EQU ${value}\n`;

      // 比較の基準が実際に成功することを先に確かめる。
      await expectBytes(
        `${definition} ${canonical}\n`,
        bytes,
      );

      const result = await adapter.assemble(`${definition} ${spaced}\n`);
      expect(result.ok ? 'ok' : result.errors).toEqual([{ line: 2, message: PRODUCED(produced) }]);
    },
  );

  it('同名定数を含む明示的な番地式は引き続き使える', async () => {
    await expectBytes(
      'HL EQU 0x4000\n LD A,(HL+1)\n',
      [0x3A, 0x01, 0x40],
    );
  });
});

describe('Stage 2a 再レビュー 3 回目: RST と IM の数の書き方', () => {
  it.each([
    {
      source: 'RST 111000b',
      bytes: [0xFF],
    },
    {
      source: 'RST 70q',
      bytes: [0xFF],
    },
    {
      source: 'RST 70o',
      bytes: [0xFF],
    },
    {
      source: 'IM 10b',
      bytes: [0xED, 0x5E],
    },
  ])(
    'ライブラリが正しく読める接尾辞を許容する: $source',
    async ({ source, bytes }) => {
      await expectBytes(` ${source}\n`, bytes);
    },
  );

  it('2進接頭辞として誤読されるRSTを0番地にしない', async () => {
    await expectError(
      ' RST 0b111000\n',
      1,
      /^Unsupported number "0b111000"\. Write 111000B/,
    );
  });

  it('8進接頭辞として誤読されるRSTを0番地にしない', async () => {
    await expectError(
      ' RST 0o70\n',
      1,
      /^Unsupported number "0o70"\. Write 70O/,
    );
  });

  it('数値表記の拡張後もRSTの式は拒否する', async () => {
    await expectError(
      ' RST 7*8\n',
      1,
      /Operands not understood/,
    );
  });

  it('数値表記の拡張後もIMの式は拒否する', async () => {
    await expectError(
      ' IM 1+1\n',
      1,
      /Operands not understood/,
    );
  });
});

describe('Stage 2a 再レビュー 3 回目: ビット番号と、展開・順序', () => {
  it('マクロで渡す先頭ゼロ付きSETを正しく読む', async () => {
    const source = [
      'M1: .MACRO',
      ' SET %%1,(IX+1)',
      ' .ENDM',
      ' M1 07',
      '',
    ].join('\r\n');

    await expectBytes(source, [0xDD, 0xCB, 0x01, 0xFE]);
  });

  it('マクロで渡す16進ビット番号は本体の行で拒否する', async () => {
    const source = [
      'M1: .MACRO',
      ' SET %%1,(IX+1)',
      ' .ENDM',
      ' M1 0x07',
      '',
    ].join('\r\n');

    await expectError(
      source,
      2,
      /Bit number must be a decimal number 0-7/,
    );
  });

  it('FDCBのRESで先頭ゼロと負の変位を保つ', async () => {
    await expectBytes(
      ' RES 07,(IY-1)\n',
      [0xFD, 0xCB, 0xFF, 0xBE],
    );
  });

  it('DDCBの16進ビット番号を拒否する', async () => {
    await expectError(
      ' BIT 0x07,(IX+1)\n',
      1,
      /Bit number must be a decimal number 0-7/,
    );
  });

  it.each([
    'RES 0,(IX+1),B',
    'SET 7,(IY-1),A',
    'BIT',
    'SET 2',
  ])(
    'ライブラリが対応しない被演算子数を成功にしない: %s',
    async (instruction) => {
      await expectError(
        ` ${instruction}\n`,
        1,
        /Two parameters needed/,
      );
    },
  );

  it('IFで飛ばした不正なビット番号を検査しない', async () => {
    await expectBytes(
      ' .IF 0\n BIT 0x07,A\n .ENDIF\n NOP\n',
      [0x00],
    );
  });

  it('PHASE内のビット番号エラーはソース行を指す', async () => {
    await expectError(
      ' .PHASE 0x8000\n BIT 8,A\n .DEPHASE\n',
      2,
      /Bit number must be a decimal number 0-7/,
    );
  });

  it('後続のライブラリエラーは先行する照合エラーより優先する', async () => {
    await expectError(
      ' BIT 0,(HL)\n BIT 0x07,A\n JP NOWHERE\n',
      3,
      /undefined variable.*NOWHERE/i,
    );
  });
});
