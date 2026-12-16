import { describe, expect, it } from 'vitest';
import { checkInstruction } from '../../src/assembler/instruction-check';
import { sourceOf, tableInstructions } from '../helpers/instruction-table';

// 出力した命令のバイト列を、CPU の命令の表で読み直してソースと見比べる（docs/architecture.md P2-5.3、
// S2a-12 (k)）。ライブラリを使わずに、照合そのものを確かめる。本物のライブラリを通したテストは
// asm80-adapter.test.ts にある。

const INCOMPLETE = (bytes: string) =>
  `Operands not understood (the assembler produced ${bytes}, which is not exactly one instruction)`;
const PRODUCED = (instruction: string) =>
  `Operands not understood (the assembler produced ${instruction})`;
const NOT_IMPLEMENTED = (bytes: string) =>
  `Operands not understood (the assembler produced ${bytes}, which the CPU does not implement)`;

describe('checkInstruction: 表どおりに書いた命令', () => {
  const instructions = tableInstructions();

  it('表のすべての命令を集めた（取りこぼしの検査）', () => {
    expect(instructions).toHaveLength(798);
    expect(instructions.map(({ mnemonic }) => mnemonic)).toEqual(
      expect.arrayContaining(['NOP', 'LD (IX+d),n', 'BIT 7,(IY+d)', 'RST 0x38', 'IM 2', "EX AF,AF'", 'LD IXH,n']),
    );
  });

  it('表のすべての命令が、書いたとおりの形と合う（大文字でも小文字でも）', () => {
    const mismatches: string[] = [];
    for (const { mnemonic, bytes } of instructions) {
      const { name, operands } = sourceOf(mnemonic);
      for (const [written, list] of [
        [name, operands],
        [name.toLowerCase(), operands.map((operand) => operand.toLowerCase())],
      ] as const) {
        const error = checkInstruction(written, list, bytes, 0x0100);
        if (error !== undefined) {
          mismatches.push(`${written} ${list.join(',')}: ${error}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });
});

describe('checkInstruction: 合わないもの', () => {
  it.each<{ name: string; mnemonic: string; operands: string[]; bytes: number[]; error: string }>([
    { name: '空の変位（変位のバイトが無い）', mnemonic: 'LD', operands: ['A', '(IX+)'], bytes: [0xDD, 0x7E], error: INCOMPLETE('0xDD 0x7E') },
    { name: '空の変位（書き込み先）', mnemonic: 'LD', operands: ['(IY+)', '5'], bytes: [0xFD, 0x36, 0x05], error: INCOMPLETE('0xFD 0x36 0x05') },
    { name: '1 つの命令より長い', mnemonic: 'NOP', operands: [], bytes: [0x00, 0x00], error: INCOMPLETE('0x00 0x00') },
    { name: '実装しない並びで、長さが違う', mnemonic: 'LD', operands: ['(HL)', '(IX+1)'], bytes: [0xDD, 0x76, 0x01], error: INCOMPLETE('0xDD 0x76 0x01') },
    { name: '別の命令（BIT → SRL）', mnemonic: 'BIT', operands: ['0', '(BC)'], bytes: [0xCB, 0x3F], error: PRODUCED('SRL A') },
    { name: '別の命令（LD → HALT）', mnemonic: 'LD', operands: ['(HL)', '(HL)'], bytes: [0x76], error: PRODUCED('HALT') },
    { name: '別のレジスタとビット', mnemonic: 'RES', operands: ['1', '(DE)'], bytes: [0xCB, 0x87], error: PRODUCED('RES 0,A') },
    { name: 'ビット番号の値', mnemonic: 'BIT', operands: ['0x07', 'A'], bytes: [0xCB, 0x47], error: PRODUCED('BIT 0,A') },
    { name: '被演算子が少ない', mnemonic: 'LD', operands: ['A'], bytes: [0x78], error: PRODUCED('LD A,B') },
    { name: '被演算子が多い', mnemonic: 'INC', operands: ['A', 'B'], bytes: [0x3C], error: PRODUCED('INC A') },
    { name: '名前だけが違う', mnemonic: 'ADD', operands: ['A', 'B'], bytes: [0x88], error: PRODUCED('ADC A,B') },
    { name: 'インデックスの変位を捨てた JP', mnemonic: 'JP', operands: ['(IX+1)'], bytes: [0xDD, 0xE9], error: PRODUCED('JP (IX)') },
    { name: '(IX) の後ろの式', mnemonic: 'LD', operands: ['A', '(IX)+1'], bytes: [0xDD, 0x7E, 0x00], error: PRODUCED('LD A,(IX+0x00)') },
    { name: '(IX) の後ろの文字', mnemonic: 'LD', operands: ['A', '(IX)XXX'], bytes: [0xDD, 0x7E, 0x00], error: PRODUCED('LD A,(IX+0x00)') },
    { name: '変位の空の括弧', mnemonic: 'LD', operands: ['A', '(IX+())'], bytes: [0xDD, 0x7E, 0x00], error: PRODUCED('LD A,(IX+0x00)') },
    { name: '変位の閉じていない括弧', mnemonic: 'LD', operands: ['A', '(IX+(1)'], bytes: [0xDD, 0x7E, 0x01], error: PRODUCED('LD A,(IX+0x01)') },
    { name: '空の番地', mnemonic: 'JP', operands: ['()'], bytes: [0xC3, 0x00, 0x00], error: PRODUCED('JP 0x0000') },
    { name: '空の即値', mnemonic: 'LD', operands: ['HL', '()'], bytes: [0x21, 0x00, 0x00], error: PRODUCED('LD HL,0x0000') },
    { name: '空のポート', mnemonic: 'IN', operands: ['A', '()'], bytes: [0xDB, 0x00], error: PRODUCED('IN A,(0x00)') },
    { name: '空の被演算子', mnemonic: 'LD', operands: ['A', ''], bytes: [0x3E, 0x00], error: PRODUCED('LD A,0x00') },
    { name: '括弧で囲んだ飛び先', mnemonic: 'JP', operands: ['(0x1234)'], bytes: [0xC3, 0x34, 0x12], error: PRODUCED('JP 0x1234') },
    { name: '括弧で囲んだ相対ジャンプの飛び先（飛び先はその番地から）', mnemonic: 'JR', operands: ['(L1)'], bytes: [0x18, 0xFE], error: PRODUCED('JR 0x0010') },
    { name: '番地の指定でない被演算子に、番地の命令', mnemonic: 'LD', operands: ['A', '5'], bytes: [0x3A, 0x05, 0x00], error: PRODUCED('LD A,(0x0005)') },
    { name: '括弧の中が空の番地', mnemonic: 'LD', operands: ['A', '(())'], bytes: [0x3A, 0x00, 0x00], error: PRODUCED('LD A,(0x0000)') },
    { name: '閉じ括弧が先の式（数は合っている）', mnemonic: 'LD', operands: ['A', ')1('], bytes: [0x3E, 0x01], error: PRODUCED('LD A,0x01') },
    { name: '+ でも - でもないインデックスの式', mnemonic: 'LD', operands: ['A', '(IX*2)'], bytes: [0xDD, 0x7E, 0x02], error: PRODUCED('LD A,(IX+0x02)') },
    { name: '外の括弧が途中で閉じるインデックスの式', mnemonic: 'LD', operands: ['A', '(IX+1)+(2)'], bytes: [0xDD, 0x7E, 0x03], error: PRODUCED('LD A,(IX+0x03)') },
    { name: '閉じ括弧で終わらないインデックスの式', mnemonic: 'LD', operands: ['A', '(IX+12'], bytes: [0xDD, 0x7E, 0x0C], error: PRODUCED('LD A,(IX+0x0C)') },
    { name: '括弧で終わらない番地', mnemonic: 'LD', operands: ['A', '(1)+2'], bytes: [0x3A, 0x03, 0x00], error: PRODUCED('LD A,(0x0003)') },
    { name: '名前', mnemonic: 'ADD', operands: ['A', 'B'], bytes: [0x90], error: PRODUCED('SUB B') },
    { name: 'RST の番地', mnemonic: 'RST', operands: ['0x30'], bytes: [0xFF], error: PRODUCED('RST 0x38') },
    { name: 'RST の番地を名前で', mnemonic: 'RST', operands: ['VEC'], bytes: [0xFF], error: PRODUCED('RST 0x38') },
    { name: 'IM のモードを、桁に使えない数字で（ライブラリは 12B を 1 と読む）', mnemonic: 'IM', operands: ['12B'], bytes: [0xED, 0x56], error: PRODUCED('IM 1') },
    { name: 'RST の番地を、桁に使えない数字で', mnemonic: 'RST', operands: ['78Q'], bytes: [0xFF], error: PRODUCED('RST 0x38') },
    { name: 'IM のモードを、8 進の桁に使えない数字で（ライブラリは 18Q を 1 と読む）', mnemonic: 'IM', operands: ['18Q'], bytes: [0xED, 0x56], error: PRODUCED('IM 1') },
    // CPU が実装していない並び（決めた書き方だけを受け付ける）
    { name: '実装しない並び（空の変位とメモリどうしの転送）', mnemonic: 'LD', operands: ['(HL)', '(IX+)'], bytes: [0xDD, 0x76], error: NOT_IMPLEMENTED('0xDD 0x76') },
    { name: '実装しない並び（DDCB の結果をレジスタにも入れる形）', mnemonic: 'RES', operands: ['0', '(IX+1)', 'B'], bytes: [0xDD, 0xCB, 0x01, 0x80], error: NOT_IMPLEMENTED('0xDD 0xCB 0x01 0x80') },
    { name: '決めた書き方でも、違う並び', mnemonic: 'IN', operands: ['F', '(C)'], bytes: [0xED, 0x71], error: NOT_IMPLEMENTED('0xED 0x71') },
    { name: '決めた並びでも、違う書き方', mnemonic: 'OUT', operands: ['(C)', 'F'], bytes: [0xED, 0x70], error: NOT_IMPLEMENTED('0xED 0x70') },
    // 値を書く被演算子に、同じ命令の別の形のレジスタ（ソースの読み方が 2 通りある）
    { name: '(HL) を番地として読んだ', mnemonic: 'LD', operands: ['A', '(HL)'], bytes: [0x3A, 0x2A, 0x00], error: PRODUCED('LD A,(0x002A)') },
    { name: '( hl ) を番地として読んだ（空白と小文字）', mnemonic: 'ld', operands: ['a', '( hl )'], bytes: [0x3A, 0x2A, 0x00], error: PRODUCED('LD A,(0x002A)') },
    { name: '(BC) を番地として読んだ（書き込み先）', mnemonic: 'LD', operands: ['(BC)', 'A'], bytes: [0x32, 0x05, 0x00], error: PRODUCED('LD (0x0005),A') },
    { name: '(C) をポートとして読んだ（IN）', mnemonic: 'IN', operands: ['A', '(C)'], bytes: [0xDB, 0x01], error: PRODUCED('IN A,(0x01)') },
    { name: '(C) をポートとして読んだ（OUT）', mnemonic: 'OUT', operands: ['(C)', 'A'], bytes: [0xD3, 0x01], error: PRODUCED('OUT (0x01),A') },
    { name: 'B を即値として読んだ', mnemonic: 'LD', operands: ['A', 'B'], bytes: [0x3E, 0x03], error: PRODUCED('LD A,0x03') },
    // 値を書く被演算子に、インデックス（表の (IX+d) の形）を書いた（S2a-12 (o)）
    { name: '(IX+式) を番地として読んだ', mnemonic: 'LD', operands: ['A', '(IX+1)'], bytes: [0x3A, 0x01, 0x00], error: PRODUCED('LD A,(0x0001)') },
    { name: '( iy - 1 ) を番地として読んだ（空白と小文字）', mnemonic: 'ld', operands: ['a', '( iy - 1 )'], bytes: [0x3A, 0xFF, 0xFF], error: PRODUCED('LD A,(0xFFFF)') },
    { name: '(IX+式) を番地として読んだ（書き込み先）', mnemonic: 'LD', operands: ['(IX+1)', 'A'], bytes: [0x32, 0x01, 0x00], error: PRODUCED('LD (0x0001),A') },
    // 決めた 2 つの書き方は、被演算子を 1 つずつ比べる（つないだ文字列が同じでも、数が違えば合わない）
    { name: '決めた書き方 IN F,(C) と、被演算子の数が違う', mnemonic: 'IN', operands: ['F,(C)'], bytes: [0xED, 0x70], error: NOT_IMPLEMENTED('0xED 0x70') },
    { name: '決めた書き方 OUT (C),F と、被演算子の数が違う', mnemonic: 'OUT', operands: ['(C)', 'F', ''], bytes: [0xED, 0x71], error: NOT_IMPLEMENTED('0xED 0x71') },
  ])('$name', ({ mnemonic, operands, bytes, error }) => {
    expect(checkInstruction(mnemonic, operands, bytes, 0x0010)).toBe(error);
  });

  it('文の中の番地は、16bit に収める', () => {
    expect(checkInstruction('JR', ['(L1)'], [0x18, 0x00], 0x1FFFE)).toBe(PRODUCED('JR 0x0000'));
  });
});

describe('checkInstruction: 合うもの', () => {
  it.each<{ name: string; mnemonic: string; operands: string[]; bytes: number[] }>([
    { name: '即値の値は比べない', mnemonic: 'LD', operands: ['A', '0x12'], bytes: [0x3E, 0x99] },
    { name: '(IX) は (IX+d)', mnemonic: 'LD', operands: ['A', '(IX)'], bytes: [0xDD, 0x7E, 0x00] },
    { name: '(IY-1) は (IY+d)', mnemonic: 'SET', operands: ['0', '(IY-1)'], bytes: [0xFD, 0xCB, 0xFF, 0xC6] },
    { name: '変位の中の括弧', mnemonic: 'LD', operands: ['(IX+(1+2))', 'A'], bytes: [0xDD, 0x77, 0x03] },
    { name: '変位の中の定数', mnemonic: 'LD', operands: ['A', '(IX+")")'], bytes: [0xDD, 0x7E, 0x29] },
    { name: '括弧で始まり括弧で終わる番地（アセンブラの決まり）', mnemonic: 'LD', operands: ['A', '(1)+(2)'], bytes: [0x3A, 0x03, 0x00] },
    { name: '二重の括弧の番地', mnemonic: 'LD', operands: ['A', '((1))'], bytes: [0x3A, 0x01, 0x00] },
    { name: '全体を囲んでいない括弧の式', mnemonic: 'JP', operands: ['(1+2)*(3+4)'], bytes: [0xC3, 0x15, 0x00] },
    { name: '括弧で始まる式', mnemonic: 'LD', operands: ['HL', '(1+2)*3'], bytes: [0x21, 0x09, 0x00] },
    { name: '括弧の文字の定数', mnemonic: 'LD', operands: ['A', '"("'], bytes: [0x3E, 0x28] },
    { name: '囲まれて見える定数', mnemonic: 'CP', operands: ['"(x)"'], bytes: [0xFE, 0x78] },
    { name: 'レジスタと同じ名前のラベル', mnemonic: 'JP', operands: ['M'], bytes: [0xC3, 0x00, 0x40] },
    { name: 'レジスタと同じ名前のラベルの番地', mnemonic: 'LD', operands: ['A', '(R)'], bytes: [0x3A, 0x01, 0x00] },
    { name: '定数の外の空白と小文字', mnemonic: 'ld', operands: [' a ', ' ( hl ) '], bytes: [0x7E] },
    { name: '定数の中の空白', mnemonic: 'LD', operands: ['A', '" "'], bytes: [0x3E, 0x20] },
    { name: '定数の中の閉じ括弧が先', mnemonic: 'LD', operands: ['A', '")("'], bytes: [0x3E, 0x29] },
    { name: '負の値（下位 8bit を見る）', mnemonic: 'LD', operands: ['HL', '-1'], bytes: [0x21, 0xFF, -1] },
    { name: 'RST の番地（0x）', mnemonic: 'RST', operands: ['0x38'], bytes: [0xFF] },
    { name: 'RST の番地（$）', mnemonic: 'RST', operands: ['$38'], bytes: [0xFF] },
    { name: 'RST の番地（h）', mnemonic: 'RST', operands: ['38h'], bytes: [0xFF] },
    { name: 'RST の番地（%）', mnemonic: 'RST', operands: ['%111000'], bytes: [0xFF] },
    { name: 'RST の番地（10 進）', mnemonic: 'RST', operands: ['56'], bytes: [0xFF] },
    { name: 'ビット番号の先頭の 0', mnemonic: 'BIT', operands: ['07', 'A'], bytes: [0xCB, 0x7F] },
    { name: 'RST の番地（B）', mnemonic: 'RST', operands: ['111000B'], bytes: [0xFF] },
    { name: 'RST の番地（b）', mnemonic: 'RST', operands: ['111000b'], bytes: [0xFF] },
    { name: 'RST の番地（Q）', mnemonic: 'RST', operands: ['70Q'], bytes: [0xFF] },
    { name: 'RST の番地（o）', mnemonic: 'RST', operands: ['70o'], bytes: [0xFF] },
    { name: 'IM のモード（B）', mnemonic: 'IM', operands: ['10B'], bytes: [0xED, 0x5E] },
    { name: 'CPU が実装していない並び（決めた書き方: IN F,(C)）', mnemonic: 'IN', operands: ['F', '(C)'], bytes: [0xED, 0x70] },
    { name: 'CPU が実装していない並び（決めた書き方: OUT (C),F。空白と小文字）', mnemonic: 'out', operands: ['( c )', ' f '], bytes: [0xED, 0x71] },
    { name: 'レジスタと同じ名前のラベルの番地（表に LD A,(C) は無い）', mnemonic: 'LD', operands: ['A', '(C)'], bytes: [0x3A, 0x05, 0x00] },
    { name: 'レジスタと同じ名前のラベルの飛び先（表に JP C は無い）', mnemonic: 'JP', operands: ['C'], bytes: [0xC3, 0x05, 0x00] },
    { name: 'レジスタの名前を含む式', mnemonic: 'LD', operands: ['A', '(HL+1)'], bytes: [0x3A, 0x01, 0x40] },
    { name: 'IX で始まる名前の番地（(IX+d) の形ではない）', mnemonic: 'LD', operands: ['A', '(IXA)'], bytes: [0x3A, 0x04, 0x00] },
    { name: 'IX を含む式の番地（(IX+d) の形ではない）', mnemonic: 'LD', operands: ['A', '(IX*2)'], bytes: [0x3A, 0x14, 0x00] },
    { name: 'インデックスの形の位置は、インデックスと合う', mnemonic: 'LD', operands: ['(IX-2)', '5'], bytes: [0xDD, 0x36, 0xFE, 0x05] },
  ])('$name', ({ mnemonic, operands, bytes }) => {
    expect(checkInstruction(mnemonic, operands, bytes, 0x0000)).toBeUndefined();
  });
});
