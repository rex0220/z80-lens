import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import { findUnsupportedNumber } from '../../src/assembler/number-check';

// 数の書き方を、アセンブルした結果で確かめる（docs/architecture.md AN-4）。
//
// ライブラリは、`0b1010` や `12B` を誤りにせずに別の値にする。アダプタがその行のエラーにすることと、
// 正しい書き方・名前・文字列・コメントを誤ってエラーにしないことを見る。

const assembler = createAsm80Adapter();

/** 出力したバイト列の全部（番地の順）。 */
async function bytesOf(source: string): Promise<number[]> {
  const result = await assembler.assemble(source);
  if (!result.ok) {
    throw new Error(`${JSON.stringify(source.slice(0, 200))}: ${JSON.stringify(result.errors)}`);
  }
  return result.program.segments.flatMap(({ bytes }) => [...bytes]);
}

/** エラーの [行, 文]。 */
async function errorOf(source: string): Promise<[number | undefined, string]> {
  const result = await assembler.assemble(source);
  if (result.ok) {
    throw new Error(`unexpected success: ${JSON.stringify(source)}`);
  }
  expect(result.errors).toHaveLength(1);
  return [result.errors[0]!.line, result.errors[0]!.message];
}

const unsupported = (text: string): unknown => expect.stringMatching(new RegExp(`^Unsupported number "${text.replace(/[$.]/g, '\\$&')}"\\. .`));

describe('別の値になる書き方は、その行のエラーにする', () => {
  it('エラーの文の全体（行番号・書いた数・直し方）', async () => {
    expect(await errorOf(' NOP\n LD A,0b1010\n')).toEqual([2, 'Unsupported number "0b1010". Write 1010B or %1010 for binary.']);
  });

  const WRITTEN = [
    '0b1010', '0B1010', '0b1', '0b12', '0o17', '0O17', '0q17', '12B', '102B', '78Q', '18O', '%1012', '%2', '1.5', '12abc',
  ];

  it.each(WRITTEN)('8bit の即値・DB・16bit の即値・DW: %s', async (text) => {
    expect(await errorOf(` NOP\n LD A,${text}\n`)).toEqual([2, unsupported(text)]);
    expect(await errorOf(` NOP\n DB 1,${text}\n`)).toEqual([2, unsupported(text)]);
    expect(await errorOf(` NOP\n DW ${text}\n`)).toEqual([2, unsupported(text)]);
    if (text !== '%2') {
      // `LD HL,%2` は、ライブラリがエラーにする（値が NaN になるため）。
      expect(await errorOf(` NOP\n LD HL,${text}\n`)).toEqual([2, unsupported(text)]);
    }
  });

  it.each([
    ['I/O のポート', ' OUT (0b10000),A\n', 1, '0b10000'],
    ['メモリの番地', ' LD A,(0b1111)\n', 1, '0b1111'],
    ['インデックスの変位', ' LD (IX+0b11),A\n', 1, '0b11'],
    ['変位の後ろの即値', ' LD (IY-1),0b11\n', 1, '0b11'],
    ['DDCB の変位', ' BIT 7,(IX+0b11)\n', 1, '0b11'],
    ['飛び先', ' JP NZ,0b100\n', 1, '0b100'],
    ['EQU', 'M EQU 0b11\n LD A,M\n', 1, '0b11'],
    ['使った行より後ろの EQU', ' LD A,M\nM EQU 0b11\n', 2, '0b11'],
    ['=', 'M = 0b11\n LD A,M\n', 1, '0b11'],
    ['.SET', 'M: .SET 0b11\n LD A,M\n', 1, '0b11'],
    ['ORG', ' NOP\n ORG 0b100\n NOP\n', 2, '0b100'],
    ['.ENT', ' .ENT 0b1\n NOP\n NOP\n', 1, '0b1'],
    ['DS の大きさ', ' DS 0b11\n NOP\n', 1, '0b11'],
    ['DS の大きさ（埋める値つき）', ' DS 0b11,0\n NOP\n', 1, '0b11'],
    ['DS の埋める値', ' DS 3,0b11\n', 1, '0b11'],
    ['DEFB・DEFW・.DB', ' DEFB 0b11\n', 1, '0b11'],
    ['ALIGN', ' NOP\n ALIGN 0b100\n', 2, '0b100'],
    ['DD', ' DD 0b11\n', 1, '0b11'],
    ['.IF', ' .IF 0b1\n NOP\n .ENDIF\n NOP\n', 1, '0b1'],
    ['.IFN', ' .IFN 0b1\n NOP\n .ENDIF\n', 1, '0b1'],
    ['式の左', ' LD A,0b1010+1\n', 1, '0b1010'],
    ['式の右', ' LD A,1+0b1010\n', 1, '0b1010'],
    ['LOW()', ' LD A,LOW(0b1010)\n', 1, '0b1010'],
    ['マクロの本体', 'W: .MACRO\n DB 0b11\n .ENDM\n W\n', 2, '0b11'],
    ['マクロの引数（本体の行を指す）', 'W: .MACRO\n DB %%1\n .ENDM\n NOP\n W 0b11\n', 2, '0b11'],
    ['マクロの引数（命令）', 'W: .MACRO\n LD A,%%1\n .ENDM\n W 0b11\n', 2, '0b11'],
    ['DUP', ' DB 3 DUP (0b11)\n', 1, '0b11'],
    ['.REPT の本体（.ENDM の行を指す）', ' .REPT 2\n DB 0b11\n .ENDM\n', 3, '0b11'],
    ['コロンの無いラベルの行', 'L DB 0b11\n', 1, '0b11'],
    ['CRLF', ' NOP\r\n LD A,0b1\r\n', 2, '0b1'],
    ["EX AF,AF' の次の行", " EX AF,AF'\n LD A,0b1\n", 2, '0b1'],
    ["EX AF,AF' と、後ろの行の '", " EX AF,AF'\n LD A,0b1\n DB 'x'\n", 2, '0b1'],
    ['RST（照合より先に、数の直し方を書く）', ' RST 0b111000\n', 1, '0b111000'],
    ['IM', ' IM 0b1\n', 1, '0b1'],
  ] as const)('%s', async (_, source, line, text) => {
    expect(await errorOf(source)).toEqual([line, unsupported(text)]);
  });

  // アダプタの `EXPRESSION_DIRECTIVES` の全部。1 つでも抜けると、その疑似命令だけ、黙って別の値になる。
  it.each([
    ' .IF 12B\n .ENDIF\n', ' .IFN 12B\n .ENDIF\n', ' DF 12B\n', ' DFF 12B\n', ' DFZXS 12B\n', 'X EQU 12B\n', 'X = 12B\n', 'X := 12B\n',
    'X: .SET 12B\n', ' ORG 12B\n', ' .ENT 12B\n', ' .PHASE 12B\n', ' ALIGN 12B\n', ' DB 12B\n', ' DW 12B\n', ' DD 12B\n',
    ' DS 12B\n', ' .CSTR 12B\n', ' .PSTR 12B\n', ' .ISTR 12B\n', ' FCB 12B\n', ' FDB 12B\n', ' RMB 12B\n', ' FILL 12B,2\n',
    ' FILL 0,12B\n', ' BSZ 12B\n', ' ZMB 12B\n', ' SETDP 12B\n', ' .BINFROM 12B\n', ' .BINTO 12B\n',
  ])('被演算子が式の疑似命令: %j', async (source) => {
    expect(await errorOf(` NOP\n${source}`)).toEqual([2, unsupported('12B')]);
    expect(await errorOf(` .PRAGMA FLOAT\n${source}`)).toEqual([2, unsupported('12B')]);
  });

  it('比較の演算子の後ろの数', async () => {
    expect(await errorOf(' DB 1?<12B\n')).toEqual([1, unsupported('12B')]);
    // ライブラリは `?<>` を 1 つの演算子として読む。`>0b1` という名前ではない。
    expect(await errorOf(' DB 1?<>0b1\n')).toEqual([1, unsupported('0b1')]);
  });

  it('数字で始まるラベルへ飛ぶと、数として読まれるので、ラベルの名前のことを書く', async () => {
    expect(await errorOf('12B: NOP\n JP 12B\n')).toEqual([
      2,
      'Unsupported number "12B". A label used in an expression cannot start with a digit.',
    ]);
    // 使わなければ、エラーにしない。
    expect(await bytesOf('12B: NOP\n')).toEqual([0x00]);
  });

  it('.REPT の回数は、.REPT の行のエラーにする', async () => {
    expect(await errorOf(' NOP\n .REPT 12B\n NOP\n .ENDM\n')).toEqual([2, unsupported('12B')]);
    expect(await errorOf(' .rept 102B ; note\n NOP\n .endm\n')).toEqual([1, unsupported('102B')]);
    expect(await errorOf(' .REPT 2\n NOP\n .ENDM\n .REPT 1+0b1\n NOP\n .ENDM\n')).toEqual([4, unsupported('0b1')]);
    // ライブラリは、行を読む前に、`&lt;` と `&gt;` を `<` と `>` に戻す。
    expect(await errorOf(' .REPT 1?&lt;12B+1\n NOP\n .ENDM\n')).toEqual([1, unsupported('12B')]);
    expect(await bytesOf(' .REPT 10B\n NOP\n .ENDM\n')).toEqual([0x00, 0x00]);
    expect(await bytesOf('; .REPT 12B\n .REPT 2 ; 12B\n NOP\n .ENDM\n')).toEqual([0x00, 0x00]);
    // 回数はプリプロセッサが読むので、ラベルは使えない。ラベルの書き方の直し方は出さない。
    expect(await errorOf('12B: NOP\n .REPT 12B\n NOP\n .ENDM\n')).toEqual([
      2,
      'Unsupported number "12B". Binary digits are 0 and 1. For hexadecimal, write 12BH or 0x12B.',
    ]);
  });

  it('ほかの誤りとは、出力の順で最初の 1 件を返す', async () => {
    expect(await errorOf(' LD A,0b1\n LD HL,0x12345\n')).toEqual([1, unsupported('0b1')]);
    expect(await errorOf(' LD HL,0x12345\n LD A,0b1\n')).toEqual([1, expect.stringMatching(/^Value out of range/)]);
    expect(await errorOf(' .REPT 12B\n LD A,(HL\n .ENDM\n')).toEqual([1, unsupported('12B')]);
  });
});

describe('.IF で組み立てない行は、エラーにしない', () => {
  it.each([
    ['命令とデータ', ' .IF 0\n LD A,0b1\n DB 12B\n ORG 0b1\nX EQU 1.5\n .ENDIF\n NOP\n'],
    ['.ELSE の側', ' .IF 1\n NOP\n .ELSE\n LD A,0b1\n .ENDIF\n'],
    ['.REPT の回数', ' .IF 0\n .REPT 12B\n NOP\n .ENDM\n .ENDIF\n NOP\n'],
    ['中の .IF', ' .IF 0\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n NOP\n'],
    ['中の .IFN', ' .IF 0\n .IFN 0b1\n HALT\n .ENDIF\n .ENDIF\n NOP\n'],
    ['中の中の .IF', ' .IF 0\n .IF 1\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n .ENDIF\n NOP\n'],
    ['名前で書いた条件', 'X EQU 0\n .IF X\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n NOP\n'],
    ['行を分ける文字（U+2028）がコメントにある', ' .IF 0 ; a\u2028b\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n NOP\n'],
    ['.ELSE の側の .IF', ' .IF 1\n NOP\n .ELSE\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n'],
    ['マクロの本体の .IF', 'W: .MACRO\n .IF 0\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n NOP\n .ENDM\n W\n'],
    ['マクロの引数が、命令や疑似命令の名前の一部', 'W: .MACRO S\n .IF 0\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n .ENDM\n W 3\n NOP\n'],
    ['.REPT の本体の .IF', ' .REPT 1\n .IF 0\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n NOP\n .ENDM\n'],
    ['コロンの無いラベルと、点の無い IF', ' IF 0\nL IF 0b1\n HALT\n ENDIF\n ENDIF\n NOP\n'],
  ])('%s', async (_, source) => {
    expect(await bytesOf(source)).toEqual([0x00]);
  });

  it.each([
    ['真の .IF の中の .IF', ' .IF 1\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n NOP\n', 2],
    ['偽の .IF の .ELSE の側の .IF', ' .IF 0\n HALT\n .ELSE\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n', 4],
    ['飛ばした .IF の後ろの .IF', ' .IF 0\n .IF 0b1\n HALT\n .ENDIF\n .ENDIF\n .IF 0b11\n NOP\n .ENDIF\n', 6],
  ])('組み立てる側の .IF は、エラーにする: %s', async (_, source, line) => {
    expect((await errorOf(source))[0]).toBe(line);
  });
});

describe('< と >（下位と上位のバイト）', () => {
  it.each([
    [' LD A,<X\n', 'undefined variable: X'],
    [' LD A,>x\n', 'undefined variable: X'],
    [' DB 1,<X\n', 'undefined variable: X'],
    [' DW >X\n', 'undefined variable: X'],
    ['Y EQU <X\n LD A,Y\n', 'undefined variable: X'],
    [' LD (IX+<X),A\n', 'undefined variable: X'],
    [' LD A,1+<X\n', 'undefined variable: X'],
    [' .IF <X\n .ENDIF\n', 'undefined variable: X'],
    [' LD A,<\n', 'undefined variable: <'],
    [' LD A,<0x1234\n', 'Unsupported number "<0x1234". Write LOW(0x1234).'],
    [' LD A,>1234H\n', 'Unsupported number ">1234H". Write HIGH(1234H).'],
    [' LD A,<12B\n', 'Unsupported number "12B". Binary digits are 0 and 1. For hexadecimal, write 12BH or 0x12B.'],
  ])('定義の無い名前と数は、エラー: %j', async (source, message) => {
    expect(await errorOf(source)).toEqual([1, message]);
  });

  it('定義してある名前は、今までどおり（後ろの定義、.BLOCK の中、数字で始まるラベルも）', async () => {
    expect(await bytesOf(' DB <X,>X,<x+1\nX EQU 0x1234\n')).toEqual([0x34, 0x12, 0x35]);
    expect(await bytesOf(' NOP\n .BLOCK\nIN: NOP\n LD A,<IN\n .ENDBLOCK\n')).toEqual([0x00, 0x00, 0x3E, 0x01]);
    expect(await bytesOf(' NOP\n12B: NOP\n LD A,<12B\n')).toEqual([0x00, 0x00, 0x3E, 0x01]);
    expect(await bytesOf(' .IF 0\n LD A,<X\n .ENDIF\n DB LOW(0x1234),HIGH(0x1234)\n')).toEqual([0x34, 0x12]);
  });
});

describe('今までどおり動く書き方', () => {
  it.each([
    ['1010b', 0x0A], ['0101B', 0x05], ['%00011111', 0x1F], ['37O', 0x1F], ['37Q', 0x1F], ['0x0b', 0x0B], ['$0b', 0x0B],
    ['0BH', 0x0B], ['1BH', 0x1B], ['07', 7], ['010', 10], ['0B1H', 0xB1], ['0b1h', 0xB1],
    ['0b', 0], ['0B', 0], ['0o', 0], ['1B', 1], ['0x1FH', 0x1F], ['$1FH', 0x1F], ['%101B', 5],
    ['17 % 5', 2], ["'0'", 0x30], ['LOW(1010B)', 0x0A], ['5/*12B*/+1', 6],
  ])('LD A,%s', async (text, value) => {
    expect(await bytesOf(` LD A,${text}\n`)).toEqual([0x3E, value]);
    expect(await bytesOf(` DB ${text}\n`)).toEqual([value]);
  });

  it('16bit の値、現在の番地、剰余の後ろの名前', async () => {
    expect(await bytesOf(' LD HL,1F0H\n')).toEqual([0x21, 0xF0, 0x01]);
    expect(await bytesOf(' NOP\n JP $\n')).toEqual([0x00, 0xC3, 0x01, 0x00]);
    expect(await bytesOf('FF EQU 5\n LD A,17 %FF\n DB (17) %FF,* %FF\n')).toEqual([0x3E, 0x02, 0x02, 0x02]);
  });

  it('名前の一部の数字、文字列、コメント', async () => {
    expect(await bytesOf('L0b1 EQU 1\nA12B EQU 2\n_12B EQU 3\n DB L0b1,A12B,_12B\n')).toEqual([1, 2, 3]);
    expect(await bytesOf(' DB "0b11"\n DB \'0b1\'\n DB 5,"12B"\n')).toEqual([...'0b110b1'].map((c) => c.charCodeAt(0)).concat([5, 0x31, 0x32, 0x42]));
    expect(await bytesOf(' NOP ; 0b11 12B 1.5\n; 0b11\n')).toEqual([0x00]);
    expect(await bytesOf(" EX AF,AF'\n LD A,1010B\n")).toEqual([0x08, 0x3E, 0x0A]);
  });

  it('名前を書く疑似命令の、数に見える名前', async () => {
    expect(await bytesOf(' .FILE 1,"12B"\n .FILE 2,12B.c\n .LOC 1,5\n NOP\n')).toEqual([0x00]);
    expect(await bytesOf(' .IFDEF 12B\n HALT\n .ENDIF\n .IFNDEF 0b1\n NOP\n .ENDIF\n')).toEqual([0x00]);
  });

  it('.PRAGMA FLOAT があれば、浮動小数点のデータと名前の定義に、小数を書ける。無ければ、1.5 は 1 になるのでエラー', async () => {
    const floatBytes = (value: number): number[] => [...new Uint8Array(new Float32Array([value]).buffer)];
    expect(await bytesOf(' .PRAGMA FLOAT\n DF 1.5,-.25\n')).toEqual([...floatBytes(1.5), ...floatBytes(-0.25)]);
    expect(await bytesOf(' .PRAGMA FLOAT\nX EQU 1.5\n DF X*2\n')).toEqual(floatBytes(3));
    for (const source of [' DF 1.5\n', ' DFF 1.5\n', ' .PRAGMA ROUNDFLOAT\n DF 1.5\n', ' .PRAGMA FLOAT\n .PRAGMA ROUNDFLOAT\n DF 1.5\n']) {
      expect((await errorOf(source))[1]).toEqual(unsupported('1.5'));
    }
    expect(await errorOf(' .PRAGMA FLOAT\n DB 1.5\n')).toEqual([2, unsupported('1.5')]);
    expect(await errorOf(' .PRAGMA FLOAT\n LD A,1.5\n')).toEqual([2, unsupported('1.5')]);
    expect(await errorOf(' .PRAGMA FLOAT\n DF 0b1\n')).toEqual([2, unsupported('0b1')]);
    expect(await bytesOf(' DF 1\n')).toEqual(floatBytes(1));
    // 小数を書けるところでも、書き方が違えばエラー。「整数で書く」とは言わない。
    expect(await errorOf(' .PRAGMA FLOAT\n DF 1.2.3\n')).toEqual([
      2,
      'Unsupported number "1.2.3". Numbers are written like 26, 0x1A, $1A, 1AH, 11010B, %11010, 32O or 32Q.',
    ]);
  });

  it('.PRAGMA FLOAT があれば小数を書ける、ほかの疑似命令', async () => {
    expect(await bytesOf(' .PRAGMA FLOAT\n DFF 1.5\n')).toEqual([...new Uint8Array(new Float64Array([1.5]).buffer)]);
    expect(await bytesOf(' .PRAGMA FLOAT\n DFZXS 1.5\n')).toEqual([0x81, 0x40, 0x00, 0x00, 0x00]);
    for (const definition of ['X = 1.5', 'X := 1.5', 'X: .SET 1.5']) {
      expect(await bytesOf(` .PRAGMA FLOAT\n${definition}\n DF X\n`)).toEqual([0x00, 0x00, 0xC0, 0x3F]);
    }
  });

  it('整数を書くところの小数は、式の値が整数になっても、エラーにする（値を計算しないので、見分けない）', async () => {
    expect(await errorOf(' DB 1.0\n')).toEqual([1, unsupported('1.0')]);
    expect(await errorOf(' DB 1.5*2\n')).toEqual([1, unsupported('1.5')]);
  });

  it('代表の文字を 4 文字まで並べた数は、正しい書き方だけが検査を通り、どれも書いたとおりの値になる', async () => {
    // 検査とは別に書いた、正しい値。前と後ろの印を取り除き、残りを 1 桁ずつ読む（`parseInt` は、読めない桁を黙って捨てる
    // ので使わない）。桁が無い、基数に無い桁がある、前と後ろの印の基数が違うものは undefined。
    const valueOf = (text: string): number | undefined => {
      const [, prefix, rest] = /^(0X|\$|%|)(.*)$/.exec(text.toUpperCase())!;
      const prefixRadix = prefix === '' ? undefined : prefix === '%' ? 2 : 16;
      const suffixRadix = { H: 16, B: prefixRadix === 16 ? undefined : 2, O: 8, Q: 8 }[rest!.at(-1) ?? ''];
      if (prefixRadix !== undefined && suffixRadix !== undefined && prefixRadix !== suffixRadix) {
        return undefined;
      }
      const radix = prefixRadix ?? suffixRadix ?? 10;
      const digits = [...(suffixRadix === undefined ? rest! : rest!.slice(0, -1))].map((digit) => '0123456789ABCDEF'.indexOf(digit));
      return digits.length > 0 && digits.every((digit) => digit >= 0 && digit < radix)
        ? digits.reduce((value, digit) => value * radix + digit, 0)
        : undefined;
    };
    const texts: string[] = [];
    const extend = (text: string, length: number): void => {
      // `0x` のほかの X は名前の文字で、数の後ろに名前が続く並びになる（ライブラリがエラーにする）。
      if (/[^$%]/.test(text) && !/X/.test(text.replace(/^0X/, ''))) {
        texts.push(text);
      }
      if (length > 0) {
        for (const character of text === '' ? '01789.$%' : '01789AbCFhOqX.') {
          extend(text + character, length - 1);
        }
      }
    };
    extend('', 4);
    const supported = texts.filter((text) => findUnsupportedNumber(text) === undefined);
    expect(supported).toEqual(texts.filter((text) => valueOf(text) !== undefined));
    expect(supported.length).toBeGreaterThan(1_000);
    const bytes = await bytesOf(supported.map((text) => ` DW ${text}\n`).join(''));
    const wrong = supported.filter((text, at) => (bytes[at * 2]! | (bytes[at * 2 + 1]! << 8)) !== valueOf(text));
    expect(wrong).toEqual([]);
  });
});

describe('前からエラーのものは、エラーのまま', () => {
  it.each([
    ' BIT 0b1,A\n', ' BIT 12B,A\n', ' RST 0b111000\n', ' IM 12B\n', ' .REPT 0b11\n NOP\n .ENDM\n', ' LD A,0x\n', ' LD A,0xG1\n',
    ' LD A,1F\n', ' LD A,12D\n', ' DB %2\n', ' LD HL,%2\n', ' LD A,17%5\n',
    // 印が二重の数は、値としては受け付けるが、数だけを書く RST と IM の照合では、前から受け付けていない。
    ' RST 0x38H\n', ' RST $38H\n', ' IM %1B\n',
  ])('%j', async (source) => {
    expect((await errorOf(source))[0]).toBe(1);
  });

  it('ビット番号は、2 進の書き方を勧めない（10 進だけ）', async () => {
    expect(await errorOf(' BIT 0b1,A\n')).toEqual([1, 'Bit number must be a decimal number 0-7']);
  });
});
