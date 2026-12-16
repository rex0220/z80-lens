import { compile } from '@asm80/core';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// Stage 2a の再レビュー 4 回目で、直し方の案を Codex に評価させたときの確かめの入力 30 件
// （docs/architecture.md S2a-12 (o)）。本物のライブラリの出力と、アダプタの結果を両方確かめる。
// エラーの文は 1 つにまとめたので、Codex の表の M・D・I の記号は、どれも DUP_MESSAGE にした。
// 28 番は、Codex の表ではビット番号のエラー（行 1）だったが、`DUP` の誤りを先に返すと決めたので行 2。
// 5 番（`.REPT` の中の呼び出し）は、S2a-12 (p) で、ライブラリが行を読むその場で見るようにしたので、
// `.REPT` の本体の行の決まり（P2-5.1）どおり `.ENDM` の行（6）。

const adapter = createAsm80Adapter();

const DUP_MESSAGE = 'DUP is supported only as the entire operand list of DB or DW';
const BIT_MESSAGE = 'Bit number must be a decimal number 0-7';

const fileSystem = {
  readFile: (name: string): Promise<string> => Promise.reject({ msg: `no file: ${name}`, s: 'test' }),
};

/** 本物のライブラリが出力するバイト列（飛ばす行を除く）。 */
async function libraryBytes(source: string): Promise<number[]> {
  const result = (await compile(source, fileSystem, { assembler: 'z80' })) as {
    dump: { lens?: number[]; ifskip?: boolean }[];
  };
  return result.dump.filter((row) => row.ifskip !== true).flatMap((row) => row.lens ?? []).map((value) => value & 0xFF);
}

/** 3 行のマクロの定義（`M1 .MACRO` / 本体 / `.ENDM`）。 */
const define = (body: string) => `M1 .MACRO\n${body}\n.ENDM`;
const B = define('BIT %%1,%%2');
const N = define('NOP');
const D = define('DB %%1,%%2');

type Expected = { bytes: readonly number[] } | { line: number; message: string };

const CASES: readonly { no: number; source: string; library: readonly number[]; expected: Expected }[] = [
  { no: 1, source: 'M1 .MACRO\nDB 0\nBIT %%1,%%2\n.ENDM\nM1 7,1 DUP (2,A)', library: [0x00, 0xCB, 0x57], expected: { line: 5, message: DUP_MESSAGE } },
  { no: 2, source: 'M1 .MACRO\n.IF 1\nBIT %%1,%%2\n.ENDIF\n.ENDM\nM1 7,1 DUP (2,A)', library: [0xCB, 0x57], expected: { line: 6, message: DUP_MESSAGE } },
  { no: 3, source: 'M2 .MACRO\nBIT %%1,%%2\n.ENDM\nM1 .MACRO\nM2 %%1,%%2\n.ENDM\nM1 7,1 DUP (2,A)', library: [0xCB, 0x57], expected: { line: 7, message: DUP_MESSAGE } },
  { no: 4, source: '.MACRO M1\nBIT %%1,%%2\n.ENDM\nM1 7,1 DUP (2,A)', library: [0xCB, 0x57], expected: { line: 4, message: DUP_MESSAGE } },
  { no: 5, source: `${N}\n.REPT 2\n M1 1 DUP (2,A)\n.ENDM`, library: [0x00, 0x00], expected: { line: 6, message: DUP_MESSAGE } },
  { no: 6, source: `${B}\nM1 {;},1 DUP (2,A)`, library: [0xCB, 0x57], expected: { line: 4, message: DUP_MESSAGE } },
  { no: 7, source: `${N}\nM1 {1 DUP (2)}`, library: [0x00], expected: { bytes: [0x00] } },
  { no: 8, source: 'M1DUP .MACRO\nNOP\n.ENDM\nM1DUP (3)', library: [0x00], expected: { bytes: [0x00] } },
  { no: 9, source: ';*Macro unroll: M1 1 DUP (2,A)\nNOP', library: [0x00], expected: { bytes: [0x00] } },
  { no: 10, source: `${B}\nM1 7,1 DUP (2,A) ;*Macro unroll: M1 7,A`, library: [0xCB, 0x57], expected: { line: 4, message: DUP_MESSAGE } },
  { no: 11, source: `${D}\nM1 5,2 DUP (3)`, library: [0x03, 0x03], expected: { line: 4, message: DUP_MESSAGE } },
  { no: 12, source: 'M1 .MACRO\nDB %%1\n.ENDM\nM1 {2 DUP (3)}', library: [0x03, 0x03], expected: { bytes: [0x03, 0x03] } },
  { no: 13, source: 'M1 .MACRO\nBIT %%1 DUP (2,A)\n.ENDM\nM1 1', library: [0xCB, 0x57], expected: { line: 2, message: DUP_MESSAGE } },
  { no: 14, source: `${B}\nM1 7,{005} DUP (2,A)`, library: [0xCB, 0x57], expected: { line: 4, message: DUP_MESSAGE } },
  { no: 15, source: `${B}\nL 7,1 DUP (M1 2,A),9`, library: [0xCB, 0x57], expected: { line: 4, message: DUP_MESSAGE } },
  { no: 16, source: 'M1 .MACRO\n.ELSE\nBIT %%1,%%2\n.ENDM\n.IF 0\nM1 7,1 DUP (2,A)\n.ENDIF', library: [0xCB, 0x57], expected: { line: 6, message: DUP_MESSAGE } },
  { no: 17, source: 'DB 5,2 DUP (3)', library: [0x03, 0x03], expected: { line: 1, message: DUP_MESSAGE } },
  { no: 18, source: 'DB 2 DUP (3),9', library: [0x03, 0x03], expected: { line: 1, message: DUP_MESSAGE } },
  { no: 19, source: 'DW 2 DUP (0x1234),7', library: [0x34, 0x12, 0x34, 0x12], expected: { line: 1, message: DUP_MESSAGE } },
  { no: 20, source: 'X1 EQU 4\nDB X1 DUP (2)', library: [0x02], expected: { line: 2, message: DUP_MESSAGE } },
  { no: 21, source: 'L 1 DUP (DB 3),9', library: [0x03], expected: { line: 1, message: DUP_MESSAGE } },
  { no: 22, source: 'DB 2 DUP (1)+(2)', library: [0x03, 0x03], expected: { line: 1, message: DUP_MESSAGE } },
  { no: 23, source: 'DB 2 DUP ((1)+(2))', library: [0x03, 0x03], expected: { bytes: [0x03, 0x03] } },
  { no: 24, source: 'DB 2 DUP (1,2)', library: [0x01, 0x02, 0x01, 0x02], expected: { bytes: [0x01, 0x02, 0x01, 0x02] } },
  { no: 25, source: 'DB 2 DUP (")")', library: [0x29, 0x29], expected: { bytes: [0x29, 0x29] } },
  { no: 26, source: 'DEFM 2 DUP (3)', library: [0x03, 0x03, 0x03], expected: { line: 1, message: DUP_MESSAGE } },
  { no: 27, source: 'ORG 5,1 DUP (3)\nNOP', library: [0x00], expected: { line: 1, message: DUP_MESSAGE } },
  { no: 28, source: 'BIT 8,A\nDB 5,2 DUP (3)', library: [0xCB, 0x87, 0x03, 0x03], expected: { line: 2, message: DUP_MESSAGE } },
  { no: 29, source: 'DB 5,2 DUP (3)\nBIT 8,A', library: [0x03, 0x03, 0xCB, 0x87], expected: { line: 1, message: DUP_MESSAGE } },
  { no: 30, source: 'IX EQU 10\nIXA EQU 4\nLD A,(IX*2)', library: [0x3A, 0x14, 0x00], expected: { bytes: [0x3A, 0x14, 0x00] } },
];

describe('Stage 2a 再レビュー 4 回目: 直し方の評価の確かめの入力', () => {
  it('30 件ある', () => {
    expect(CASES.map((item) => item.no)).toEqual(Array.from({ length: 30 }, (_, index) => index + 1));
  });

  it.each(CASES)('$no: $source', async ({ source, library, expected }) => {
    // 前提: ライブラリ自身は誤りにせず、このバイト列を出す。
    expect(await libraryBytes(source)).toEqual(library);

    const result = await adapter.assemble(source);
    if ('bytes' in expected) {
      if (!result.ok) {
        throw new Error(JSON.stringify(result.errors));
      }
      expect(result.program.segments.flatMap((segment) => Array.from(segment.bytes))).toEqual(expected.bytes);
    } else {
      expect(result.ok ? result.program : result.errors).toEqual([expected]);
    }
  });

  it('DUP の無い行の誤りは、今までどおり出力の順（28 番の DUP を除くと、ビット番号の誤り）', async () => {
    expect(await adapter.assemble('BIT 8,A\nDB 2 DUP (3)')).toEqual({
      ok: false,
      errors: [{ line: 1, message: BIT_MESSAGE }],
    });
  });
});
