import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import { ConditionTracker, Marks, rewriteConditions } from '../../src/assembler/conditions';
import { NameJournal } from '../../src/assembler/name-journal';

// 条件付きアセンブルを、アセンブルした結果で確かめる（docs/architecture.md AN-8）。
//
// ライブラリは、入れ子の条件と、後ろで定義した名前の条件で、行を黙って落とす（その前提は asm80-library.test.ts）。

const MACRO_STRING = 'Added lines can change %%M in a string: pass a fixed string as a macro argument instead';
const assembler = createAsm80Adapter();

async function bytesOf(source: string): Promise<number[]> {
  const result = await assembler.assemble(source);
  if (!result.ok) {
    throw new Error(`${JSON.stringify(source.slice(0, 400))}: ${JSON.stringify(result.errors)}`);
  }
  // 途中に隙間があれば（行を落としたのに番地だけ進んだ）、まとまりが分かれるか、0 番地から始まらない。
  expect(result.program.segments.length).toBeLessThanOrEqual(1);
  expect(result.program.segments[0]?.address ?? 0).toBe(0);
  return result.program.segments.flatMap(({ bytes }) => [...bytes]);
}

async function errorOf(source: string): Promise<[number | undefined, string]> {
  const result = await assembler.assemble(source);
  if (result.ok) {
    throw new Error(`unexpected success: ${JSON.stringify(source)}`);
  }
  expect(result.errors).toHaveLength(1);
  return [result.errors[0]!.line, result.errors[0]!.message];
}

describe('入れ子の条件', () => {
  it('2 段の入れ子の、全部の形', async () => {
    const wrong: string[] = [];
    let count = 0;
    const bits = [0, 1];
    for (const outer of bits) for (const outerElse of bits) for (const inElse of outerElse === 1 ? bits : [0]) {
      for (const inner of bits) for (const innerElse of bits) for (const before of bits) for (const after of bits) {
        const lines: string[] = [];
        const expected: number[] = [];
        const put = (value: number, assembled: boolean): void => {
          lines.push(` DB ${value}`);
          if (assembled) {
            expected.push(value);
          }
        };
        const nested = (assembled: boolean): void => {
          if (before === 1) put(1, assembled);
          lines.push(` .IF ${inner}`);
          put(2, assembled && inner === 1);
          if (innerElse === 1) {
            lines.push(' .ELSE');
            put(3, assembled && inner === 0);
          }
          lines.push(' .ENDIF');
          if (after === 1) put(4, assembled);
        };
        lines.push(` .IF ${outer}`);
        if (inElse === 1) put(5, outer === 1);
        else nested(outer === 1);
        if (outerElse === 1) {
          lines.push(' .ELSE');
          if (inElse === 1) nested(outer === 0);
          else put(6, outer === 0);
        }
        lines.push(' .ENDIF');
        put(9, true);
        count++;
        const source = lines.join('\n');
        if (JSON.stringify(await bytesOf(source)) !== JSON.stringify(expected)) {
          wrong.push(source);
        }
      }
    }
    expect(count).toBe(96);
    expect(wrong).toEqual([]);
  });

  it('いろいろな条件（定数・名前・後ろで定義する名前・現在の番地・IFN・IFDEF・IFNDEF）を 3 段まで重ねた、300 のソース', async () => {
    let seed = 20261223;
    const random = (count: number): number => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7FFFFFFF;
      return (seed >>> 8) % count;
    };
    const sources = new Set<string>();
    const kinds = new Map<number, number>();
    for (let round = 0; round < 300; round++) {
      const lines = ['ONE EQU 1', 'ZERO EQU 0'];
      const later: string[] = [];
      const expected: number[] = [];
      let value = 0;
      const put = (assembled: boolean): void => {
        value = (value % 250) + 1;
        const [text, bytes] = (
          [[` LD A,${value}`, [0x3E, value]], [` DW ${value}`, [value, 0]], [`L${lines.length}: DB ${value}`, [value]]] as const
        )[random(3)]!;
        lines.push(text);
        if (assembled) {
          expected.push(...bytes);
        }
      };
      const condition = (taken: boolean): string => {
        const name = `V${later.length}`;
        const kind = random(9);
        kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        switch (kind) {
          case 0: return ` .IF ${taken ? 1 + random(9) : 0}`;
          case 1: return ` IFN ${taken ? 0 : 1} ; note`;
          case 2: return `Q${lines.length} .IF ${taken ? 'ONE' : 'ZERO'}`;
          case 3: return taken ? ' .ifdef ONE' : ' .IFDEF NEVER';
          case 4: later.push(`${name} EQU ${taken ? 1 : 0}`); return ` .IF ${name}`;
          case 5: return taken ? ' .IFNDEF NEVER' : ' .ifndef ZERO';
          case 6: later.push(`${name} EQU 1`); return ` ${taken ? '.IFNDEF' : '.IFDEF'} ${name}`; // 後ろの定義は数えない
          case 7: return taken ? ' .IF $?>=0' : ' .IF $?<0';
          default: later.push(`${name} EQU ${taken ? 0 : 1}`); return ` .IFN ${name}+0`;
        }
      };
      const block = (assembled: boolean, depth: number): void => {
        for (let count = (depth === 3 ? 3 : 1) + random(3); count > 0; count--) {
          if (depth === 0 || random(5) > 2) {
            put(assembled);
            continue;
          }
          const taken = random(2) === 1;
          lines.push(condition(taken));
          block(assembled && taken, depth - 1);
          if (random(2) === 1) {
            lines.push(' .ELSE');
            block(assembled && !taken, depth - 1);
          }
          lines.push(' .ENDIF');
        }
      };
      block(true, 3);
      const source = [...lines, ...later].join('\n');
      sources.add(source);
      expect([source, await bytesOf(source)]).toEqual([source, expected]);
    }
    // 乱数が偏って、同じソースばかりになっていないか。
    expect(sources.size).toBeGreaterThan(290);
    expect([...kinds.values()].filter((count) => count > 20)).toHaveLength(9);
  });

  it('マクロと .REPT の本体の条件', async () => {
    const nested = ' .IF S\n .IF 0\n DB 1\n .ENDIF\n DB 2\n .ELSE\n DB 3\n .ENDIF\n';
    expect(await bytesOf(`W: .MACRO S\n${nested} .ENDM\n W 1\n .IF 1\n W 0\n DB 4\n .ENDIF\n`)).toEqual([2, 3, 4]);
    expect(await bytesOf(`S EQU 1\n .REPT 2\n${nested} .ENDM\n`)).toEqual([2, 2]);
    expect(await bytesOf(' .IF 0\n .REPT 2\n .IF 1\n DB 1\n .ENDIF\n .ENDM\n .ELSE\n DB 5\n .ENDIF\n')).toEqual([5]);
    // 引数の名前が、疑似命令の名前の一部でもよい。
    for (const name of ['N', 'I', 'E', 'IF', 'F']) {
      expect(await bytesOf(`W: .MACRO ${name === 'IF' ? 'IFX' : name}\n .IF 1\n DB 7\n .ENDIF\n .ENDM\n W 3\n`)).toEqual([7]);
    }
    expect(await bytesOf('N := 0\n .REPT 3\n .IF N=1\n DB N\n .ENDIF\nN := N+1\n .ENDM\n')).toEqual([1]);
  });

  it('飛ばす側の .ERROR と未定義の名前は、入れ子の後ろでも誤りにしない', async () => {
    expect(await bytesOf(' .IF 0\n .IF 1\n .ENDIF\n .ERROR "x"\n LD A,UNDEF\n .ENDIF\n NOP\n')).toEqual([0]);
    expect(await errorOf(' .IF 1\n .IF 0\n .ENDIF\n .ERROR "x"\n .ENDIF\n')).toEqual([4, '"x"']);
  });
});

/** 2 つの `.BLOCK` の後に、`X` の条件。 */
const AFTER_BLOCKS = (first: string, second: string, condition: string): string =>
  ` .BLOCK\n${first}\n .ENDBLOCK\n .BLOCK\n${second}\n .ENDBLOCK\n ${condition} X\n DB 1\n .ELSE\n DB 2\n .ENDIF\n`;

describe('条件の名前', () => {
  it.each([
    ['後ろで定義した名前', ' .IF X\n DB 7\n .ENDIF\nX EQU 1\n DB 9\n', [7, 9]],
    ['後ろで定義した名前の .ELSE', ' .IF X\n DB 7\n .ELSE\n DB 8\n .ENDIF\nX EQU 1\n DB 9\n', [7, 9]],
    ['後ろで定義した名前の .IFN', ' .IFN X\n DB 7\n .ENDIF\nX EQU 1\n DB 9\n', [9]],
    ['後ろの後ろで定義した名前', ' .IF X\n DB 7\n .IF Y\n DB 8\n .ENDIF\n .ENDIF\nX EQU Y\nY EQU 1\n', [7, 8]],
    ['後ろのラベルの差', ' .IF E-S\n DB 7\n .ENDIF\nS: DB 1\nE: DB 2\n', [7, 1, 2]],
    ['現在の番地', ' .IF $=0\n DB 1\n .ENDIF\n .IF $=1\n DB 2\n .ENDIF\n', [1, 2]],
    ['途中で変わる名前', 'X := 0\n .IF X\n DB 1\n .ENDIF\nX := 1\n .IF X\n DB 2\n .ENDIF\nX := 0\n', [2]],
    ['条件の中で定義して、後ろの条件で使う', ' .IF X\nY EQU 1\n .ENDIF\n .IF Y\n DB 5\n .ENDIF\nX EQU 1\n', [5]],
    ['.IFDEF は、その行までに定義してあるか', ' .IFDEF X\n DB 1\n .ELSE\n DB 2\n .ENDIF\nX EQU 1\n .IFDEF X\n DB 3\n .ENDIF\n', [2, 3]],
    ['.IFNDEF も、その行までに定義してあるか', ' .IFNDEF X\n DB 1\n .ENDIF\nX EQU 1\n .IFNDEF X\n DB 3\n .ENDIF\n', [1]],
    ['無ければ定義する書き方', ' .IFNDEF X\nX EQU 5\n DB 1\n .ENDIF\n DB X\n', [1, 5]],
    ['名前の大文字と小文字は区別しない', 'Abc EQU 1\n .ifdef aBC\n .if abc\n DB 1\n .endif\n .endif\n', [1]],
    ['値が 0 でも、定義してある', 'X EQU 0\nL: DB 3\n .IFDEF X\n DB 1\n .ENDIF\n .IFNDEF L\n DB 2\n .ENDIF\n', [3, 1]],
    ['.BLOCK の中の名前は、外では定義していない', ' .BLOCK\nX: DB 0\n .IFDEF X\n DB 3\n .ENDIF\n .ENDBLOCK\n .IFDEF X\n DB 1\n .ELSE\n DB 2\n .ENDIF\n', [0, 3, 2]],
    ['外の名前は、値が 0 で、同じ名前が .BLOCK の中にあっても、定義してある', 'X EQU 0\n .BLOCK\nX: DB 0\n .ENDBLOCK\n .IFDEF X\n DB 1\n .ENDIF\n', [0, 1]],
    ['@ を付けた名前は、別の .BLOCK に同じ名前があっても、定義してある', AFTER_BLOCKS('@X: DB 3', 'X: DB 4', '.IFDEF'), [3, 4, 1]],
    ['@ を付けた名前の .IFNDEF', AFTER_BLOCKS('@X: DB 3', 'X: DB 4', '.IFNDEF'), [3, 4, 2]],
    ['@ を付けた、番地の EQU', AFTER_BLOCKS('@X: EQU $', 'X EQU 1', '.IFDEF'), [1]],
    ['@ の無い名前だけなら、定義していない', AFTER_BLOCKS('X: DB 3', 'X: DB 4', '.IFDEF'), [3, 4, 2]],
    ['.EXTERN の名前は、.BLOCK に同じ名前があっても、定義してある', ' .PRAGMA MODULE\n .EXTERN X\n .BLOCK\nX: DB 3\n .ENDBLOCK\n .IFDEF X\n DB 1\n .ENDIF\n', [3, 1]],
    ['.EXTERN の名前は、前の .BLOCK に同じ名前があっても、定義してある', ' .PRAGMA MODULE\n .BLOCK\nX: DB 3\n .ENDBLOCK\n .EXTERN X\n .IFDEF X\n DB 1\n .ENDIF\n', [3, 1]],
    ['内側と外側の .BLOCK の同じ名前は、外では定義していない', ' DB 9\n .BLOCK\nX: DB 3\n .BLOCK\nX: DB 4\n .ENDBLOCK\n .ENDBLOCK\n .IFNDEF X\n DB 1\n .ENDIF\n', [9, 3, 4, 1]],
    ['3 段以上外の定義', ' .BLOCK\nX EQU 0\n .BLOCK\nX: DB 0\n .ENDBLOCK\n .BLOCK\n .BLOCK\n .IFDEF X\n DB 7\n .ENDIF\n .ENDBLOCK\n .ENDBLOCK\n .ENDBLOCK\n', [0, 7]],
    ['.BLOCK の行番号から作る名前は、定義していない', ' .BLOCK\n .ENDBLOCK\nW: .MACRO\n .IFDEF __%%1\n DB 7\n .ENDIF\n .ENDM\n W 3\n W 1\n DB 1\n', [1]],
    ['.EXTERN の名前も、定義してある', ' .PRAGMA MODULE\n .EXTERN X\n .IFDEF X\n DB 1\n .ENDIF\n', [1]],
    [
      '3 回以上のアセンブルで決まる',
      ' .IF X\nY EQU 1\n .ENDIF\n .IFDEF Y\nZ EQU 1\n .ELSE\nZ EQU 0\n .ENDIF\n .IF Z\nV EQU 1\n .ENDIF\n .IFDEF V\nW EQU 1\n .ELSE\nW EQU 0\n .ENDIF\n .IF W\n DB 7\n .ENDIF\nX EQU 1\n',
      [7],
    ],
    ['外で使った名前が、.BLOCK の中で定義してあっても、.IFDEF は外の定義だけを見る', 'X EQU 1\n .BLOCK\n .IFDEF X\n DB 1\n .ENDIF\nX: DB 2\n .ENDBLOCK\n', [1, 2]],
    [
      '内側の .BLOCK を抜けた後も、外の .BLOCK の名前は定義してある',
      ' .BLOCK\nX EQU 0\n .BLOCK\nX: DB 4\n .ENDBLOCK\n .IFDEF X\n DB 1\n .ENDIF\n .ENDBLOCK\n .IFNDEF X\n DB 2\n .ENDIF\n',
      [4, 1, 2],
    ],
    [
      '内側の .BLOCK で 2 回定義しても、外の .BLOCK の名前は定義してある',
      ' .BLOCK\nX EQU 3\n .BLOCK\nX := 1\nX := 2\n .IFDEF X\n DB 5\n .ENDIF\n .ENDBLOCK\n .IFDEF X\n DB 1\n .ENDIF\n .ENDBLOCK\n',
      [5, 1],
    ],
    ['繰り返した .BLOCK の名前は、次の .BLOCK では定義していない', ' .REPT 2\n .BLOCK\n .IFDEF X\n DB 1\n .ENDIF\nX := 2\n .IFDEF X\n DB X\n .ENDIF\n .ENDBLOCK\n .ENDM\n', [2, 2]],
    ['あれば定義しない', 'X EQU 6\n .IFNDEF X\nX EQU 5\n .ENDIF\n DB X\n', [6]],
  ])('%s', async (_, source, expected) => {
    expect(await bytesOf(source)).toEqual(expected);
  });

  /** 1 つずつしか決まらない条件が `count` 個続く。 */
  const cascade = (count: number): string =>
    Array.from({ length: count }, (_, at) => ` .IF X${at}\nY${at} EQU 1\n .ENDIF\n .IFDEF Y${at}\nX${at + 1} EQU 1\n .ELSE\nX${at + 1} EQU 0\n .ENDIF\n`).join('') +
    ` .IF X${count}\n DB 7\n .ENDIF\nX0 EQU 1\n`;

  it('条件が次の条件を決めることが、何段も続いてもよい。上限を越えたら、決まらない条件のエラー', async () => {
    expect(await bytesOf(cascade(7))).toEqual([7]);
    expect(await bytesOf(cascade(62))).toEqual([7]);
    expect((await errorOf(cascade(63)))[1]).toBe('The condition cannot be resolved: it depends on too many other conditions. Define its names before it');
  });

  it('値が、条件で組み立てる行の長さで変わって決まらなければ、その条件のエラー', async () => {
    const message = 'The condition cannot be resolved: its value depends on the lines it controls';
    expect(await errorOf(' NOP\n .IF E=1\n NOP\n .ENDIF\nE: HALT\n')).toEqual([2, message]);
  });

  it('後ろで定義する名前が長くつながって、ライブラリが値を決めきれない EQU は、使った行のエラー', async () => {
    const chain = (depth: number): string =>
      Array.from({ length: depth }, (_, at) => `V${at} EQU ${at === depth - 1 ? '1' : `V${at + 1}`}\n`).join('');
    const unresolved = 'cannot be resolved here: its value depends on itself, or on too many names that are defined later';
    expect(await bytesOf(` LD A,V0\n .IF V0\n DB 7\n .ENDIF\n${chain(4)}`)).toEqual([0x3E, 1, 7]);
    expect(await errorOf(` .IF V0\n DB 7\n .ENDIF\n${chain(6)}`)).toEqual([1, `V0 ${unresolved}`]);
    expect(await errorOf(` LD HL,V0\n${chain(5)}`)).toEqual([1, `V0 ${unresolved}`]);
  });

  it.each(['DB UNDEF', 'LD A,UNDEF', '.ERROR wrong', 'DS UNDEF', 'ORG UNDEF', 'Y := UNDEF', 'JR $+1000', 'FOO: NOP'])(
    '名前が決まる前だけ組み立てる側の誤りでは、止まらない: %s',
    async (statement) => {
      const line = /^\S+(?::|\s+:=)\s/.test(statement) ? statement : ` ${statement}`;
      const source = ` .IF X\n DB 1\n .ELSE\n${line}\n .ENDIF\n`;
      expect(await bytesOf(`${source}FOO: DB 2\nX EQU 1\n`)).toEqual([1, 2]);
      expect(await bytesOf(`${source}FOO: DB 2\nX EQU V1\nV1 EQU V2\nV2 EQU V3\nV3 EQU 1\n`)).toEqual([1, 2]);
      // 組み立てる側にあれば、誤り。
      expect((await errorOf(`${source}FOO: DB 2\nX EQU 0\n`))[0]).toBe(statement === 'FOO: NOP' ? 6 : 4);
    },
  );

  it('条件が決まらないまま、どちらの側にも誤りがあれば、その誤り', async () => {
    expect(await errorOf(' .IF X\n DS UNDEF\n .ELSE\n DS UNDEF\n .ENDIF\nX EQU 1\n')).toEqual([2, 'undefined variable: UNDEF']);
    expect(await errorOf(' .IF UNDEF\n DS UNDEF\n .ELSE\n DS OTHER\n .ENDIF\n')).toEqual([4, 'undefined variable: OTHER']);
  });

  it('条件の中の二重のラベルは、名前が後ろで定義されていても見つける', async () => {
    expect(await errorOf(' .IF X\nL: NOP\n .ENDIF\nL: NOP\nX EQU 1\n')).toEqual([4, 'Redefine label L at line 4']);
    expect(await bytesOf(' .IF X\nL: DB 1\n .ELSE\nL: DB 2\n .ENDIF\n DB L\nX EQU 1\n')).toEqual([1, 0]);
  });
});

describe('エラーの行番号と、前からの動き', () => {
  it.each([
    [' .IF 1\nL: NOP\nL: NOP\n .ENDIF\n', 3, 'Redefine label L at line 3'],
    [' NOP\n .IF 1\n FOO 1\n .ENDIF\n', 3, 'Unrecognized instruction FOO'],
    [' .IF 1\n JR X\n .ENDIF\n DS 200\nX: NOP\n', 2, 'Target is out of relative jump reach'],
    [' .IF X\n JR $+1000\n .ENDIF\nX EQU 1\n', 2, 'Target is out of relative jump reach'],
    [' .IF X\nY EQU 1\n .ENDIF\n .IFDEF Y\n JR $+1000\n .ENDIF\nX EQU 1\n', 5, 'Target is out of relative jump reach'],
    [' .IF 1\n .ENDIF\n .ENDM\n', 3, 'ENDM without MACRO at line 3'],
    [' .IF 1\n .INCLUDE lib.asm\n .ENDIF\n', 2, 'File inclusion is not supported (INCLUDE / INCBIN): lib.asm'],
    [' .IF 1\n DB 5,2 DUP (3)\n .ENDIF\n', 2, 'DUP is supported only as the entire operand list of DB or DW'],
    ['W: .MACRO\n NOP\n .ENDM\n .IF 1\n W 5,1 DUP (2)\n .ENDIF\n', 5, 'DUP is supported only as the entire operand list of DB or DW'],
    [' .IF 1 DUP (2)\n .ENDIF\n', 1, 'DUP is supported only as the entire operand list of DB or DW'],
    [' .IF 1\n ORG 0x10000\n .ENDIF\n', 2, 'Address out of range: 0x10000'],
    [' .IF 1\n .ERROR "at line 5"\n .ENDIF\n', 2, '"at line 5"'],
    [' .IF 1\n .ERROR Redefine label L at line 5\n .ENDIF\n', 2, 'Redefine label L at line 5'],
    [' .IF 1\n .REPT 2\n DB 1\n', undefined, 'MACRO *REPT2 has no appropriate ENDM'],
    [' .IF 1\nW .MACRO N\n DB 1\n', undefined, 'MACRO W has no appropriate ENDM'],
    [' .IF 1\n DB Ω\n .ENDIF\n', 2, 'undefined variable: Ω'],
    ['W: .MACRO\n %%1 1\n DB 2\n .ENDM\n W .IF\n', 2, 'IF, IFN, IFDEF, IFNDEF, ELSE and ENDIF cannot be written through a macro argument'],
    ['W: .MACRO\n %%1 1\n DB 2\n .ENDIF\n .ENDM\n W .IF\n', 2, 'IF, IFN, IFDEF, IFNDEF, ELSE and ENDIF cannot be written through a macro argument'],
    ['V: .MACRO -\n DB 3\n .ENDM\nW: .MACRO N,-.\n .IF 0\n DB 7\n .ENDIF\n .ENDM\n W 1,4\n', 4, 'The macro parameter "-." cannot be used in a macro that contains .IF: rename it'],
    [' .IF 1\n -.7\n -.-.... \n .ENDIF\n', 2, 'Unrecognized instruction -.7'],
    [' .IF 1\n -.-....\n .ENDIF\n', 2, 'Unrecognized instruction -.-....'],
    // 決まらない条件が、その側の .ERROR を呼ぶ。
    [' NOP\n .IF E=1\n NOP\n .ELSE\n .ERROR bad\n .ENDIF\nE: HALT\n', 2, 'The condition cannot be resolved: its value depends on the lines it controls'],
    [' .IF 1\n.MACRO\n.ENDM\n .ENDIF\n', 2, 'Bad macro name at line 2'],
    // マクロの引数をつないで、目印に似た名前を作る。
    [' .IF 1\n .ENDIF\nW: .MACRO\n -%%1....\n .ENDM\n W .-\n DB 7\n', 4, 'Unrecognized instruction -.-....'],
    // 1 つ目の語がマクロの引数で変わる行は、展開するまで条件か分からない。
    ['W: .MACRO OP\n OP IF 1\n DB 2\n .ENDM\n W L\n', 2, 'IF, IFN, IFDEF, IFNDEF, ELSE and ENDIF cannot be written through a macro argument'],
    ['__7 EQU 1\n .IF 1\n .BLOCK\n .ENDBLOCK\n .ENDIF\n LD A,UNDEF\n', 6, 'undefined variable: UNDEF'],
    [' NOP\n .ENDIF\n', 2, 'ENDIF without IF'],
    [' NOP\n .ELSE\n .ENDIF\n', 2, 'ELSE without IF'],
    [' NOP\n .IF UNDEF\n .ENDIF\n', 2, 'undefined variable: UNDEF'],
    [' NOP\n .IF\n .ENDIF\n', 2, 'Empty expression, probably missing argument'],
    [' NOP\n .IFDEF\n .ENDIF\n', 2, 'IFDEF needs a symbol name'],
  ] as const)('%j', async (source, line, message) => {
    expect(await errorOf(source)).toEqual([line, message]);
  });

  it('ソースマップは、元のソースの行を指す。シンボルは、書いたものだけ', async () => {
    const result = await assembler.assemble('A1: NOP\n .IF 1\nB1: LD A,1\n .IF 0\n .ENDIF\nC1: NOP\n .ENDIF\n');
    if (!result.ok) {
      throw new Error(JSON.stringify(result.errors));
    }
    expect(result.program.sourceMap.entries.map(({ line, address }) => [line, address])).toEqual([[1, 0], [3, 1], [6, 3]]);
    expect([...result.program.symbols]).toEqual([['A1', 0], ['B1', 1], ['C1', 3]]);
  });

  it.each([
    ['閉じていない条件', ' .IF 1\n DB 1\n .IF 0\n DB 2\n', [1]],
    ['.ELSE を 2 つ書くと、書くたびに入れ替わる', ' .IF 1\n DB 1\n .ELSE\n DB 2\n .ELSE\n DB 3\n .ENDIF\n', [1, 3]],
    ['行頭から・タブ・小文字・コメント・括弧', '.if (1);c\n\tDB 1\n\t.endif\t; c\n .IF(0)\n DB 2\n ENDIF\n', [1]],
    ['CRLF', ' .IF 1\r\n .IF 0\r\n .ENDIF\r\n DB 1\r\n .ENDIF\r\n', [1]],
    ['区画の中', ' .BSSEG\n .IF 1\n DS 1\n .ENDIF\n .CSEG\n DB 1\n', [1]],
    ['マクロの引数の、条件と同じ名前', '.MACRO W,N\n DB N\n.ENDM\nIF: DB 9\n W IF+1\n DB 4\n', [9, 1, 4]],
    ['条件の無いマクロの、数字の引数', 'W: .MACRO 3\n DB 3\n .ENDM\n .IF 1\n W 7\n .ENDIF\n', [7]],
    ['条件のあるマクロの、数字の引数', 'W: .MACRO 3\n .IF 1\n DB 3\n .ENDIF\n .ENDM\n W 7\n', [7]],
    ['条件の無いマクロの、目印と同じ文字の引数', 'V: .MACRO -\n DB 1\n .ENDM\n .IF 1\n DB 2\n .ENDIF\n', [2]],
    ['目印に似た名前のマクロ', '.MACRO -.7\n DB 9\n.ENDM\n.MACRO -.-....\n DB 8\n.ENDM\n .IF 1\n -.7\n -.-....\n .ELSE\n DB 4\n .ENDIF\n', [9, 8]],
    ...([['DB', [1, 0x76]], ['JP', [0xC3, 1, 0, 0x76]]] as const).map(
      ([opcode, bytes]): [string, string, number[]] => [`命令の名前がマクロの引数で、条件に見える行: ${opcode}`, `W: .MACRO OP\n OP IF+1\n .ENDM\nIF:\n W ${opcode}\n HALT\n`, [...bytes]]),
    ['語の一部がマクロの引数', 'W: .MACRO P\n DP IF+1\n .ENDM\nIF:\n W B\n HALT\n', [1, 0x76]],
    ['マクロの本体の、引数で変わらないラベルの後ろの条件', 'W: .MACRO N\nL IF N\n DB 1\n .ENDIF\n .ENDM\n W 1\nL .IF 1\n DB 2\n .ENDIF\n', [1, 2]],
    ['条件に見える、データの行', 'IF:\n FCB IF+1\n HALT\n', [1, 0x76]],
    ...['LD A,__%%1', 'DB 62,__%%1'].map(
      (statement): [string, string, number[]] => [`マクロで作った、行番号から作る内部の名前と同じ名前: ${statement}`, `W: .MACRO\n__%%1 = 42\n .BLOCK\n .ENDBLOCK\n ${statement}\n .ENDM\n .IF 1\n W 5\n .ENDIF\n`, [62, 42]]),
    ['飛ばすことになる側だけで、内部の名前とぶつかる', 'W: .MACRO\n__%%1 = 42\n .BLOCK\n .ENDBLOCK\n .ENDM\n .IF X\n DB 7\n .ELSE\n W 5\n .ENDIF\nX EQU 1\n', [7]],
    ['誤りで止まった後ろで、内部の名前とぶつかる', 'W: .MACRO\n__%%1 = 42\n .BLOCK\n .ENDBLOCK\n .ENDM\n .IF X\n DB 7\n .ELSE\n .ORG UNDEF\n W 5\n .ENDIF\nX EQU 1\n', [7]],
    ['誤りで止まった後ろで、内部の名前とぶつかり、条件の値も変わる', 'W: .MACRO\n__%%1 = 42\n .BLOCK\n .ENDBLOCK\n .ENDM\n .IF X\n DB 7\n .ELSE\n .ORG UNDEF\n .ENDIF\n W 5\nX EQU __5=42\n', [7]],
    ['行番号から作る内部の名前と、同じ名前', '__10 EQU 42\n__11 EQU 43\n .IF 1\n .ENDIF\n .BLOCK\n .ENDBLOCK\n DB __10,__11\n', [42, 43]],
    ['モジュールの指定', ' .PRAGMA MODULE\n .IF 1\n DB 1\n .ENDIF\n', [1]],
  ] as [string, string, number[]][])('%s', async (_, source, expected) => {
    expect(await bytesOf(source)).toEqual(expected);
  });

  it('条件の行のラベルは、前から定義されない', async () => {
    expect(await errorOf('L: .IF 1\n NOP\n .ENDIF\n JP L\n')).toEqual([4, 'undefined variable: L']);
  });
});

describe('rewriteConditions: 条件の行の見分け方', () => {
  const found = (line: string): boolean => rewriteConditions(line) !== undefined;

  it.each([
    ' .IF 1', '.IF 1', ' IF 1', '\t.ifn X', ' .IFDEF X', ' .IFNDEF X', ' .ELSE', ' .ENDIF', ' .ENDIF;c', 'L: .IF 1', '@L: IF 1', ' : .IF 1',
    'L .IF 1', 'L ENDIF', ' .IF(X)', ' .IF "A"', ' .IF',
  ])('条件の行: %j', (line) => {
    expect(found(line)).toBe(true);
  });

  it.each([
    '', ' NOP', '; .IF 1', ' NOP ; .IF 1', ' DB ".IF 1"', 'IF: NOP', 'ELSE: NOP', ' JP IF', ' JP Z,IF', ' DB IF', ' DW ELSE', 'IFX EQU 1', ' .IFX 1',
    'IF_1: NOP', 'X EQU IF', 'W .MACRO IF', 'W: .MACRO\n W IF', ' .MACRO W,N\n W ELSE', '.MACRO W,N\n W IF+1', '\t.macro w:,N\n W IF', '.MACRO W;c\n W IF',
  ])('条件ではない行: %j', (line) => {
    expect(found(line)).toBe(false);
  });

  it('コメントの中の .MACRO は、マクロの定義ではない', () => {
    expect(found('; .MACRO W\n W IF')).toBe(true);
    expect(found(';.MACRO W\n W IF')).toBe(true);
    expect(found('  ;W .MACRO\n W IF')).toBe(true);
  });

  it('条件の行が無ければ書き換えない。あれば、行番号を元に戻す表を付ける', () => {
    expect(rewriteConditions(' NOP\n HALT')).toBeUndefined();
    const { text, sourceLines } = rewriteConditions(' NOP\n .IF X ; c\n HALT')!;
    const lines = text.split('\n');
    expect(sourceLines).toHaveLength(lines.length + 1); // 行番号は 1 から
    expect(lines.map((line, at) => [sourceLines[at + 1], line]).filter(([, line]) => !/^ [-.]+$/.test(String(line)))).toEqual([
      [1, ' NOP'],
      [2, expect.stringMatching(/^ [-.]+ X ; c$/)],
      [3, ' HALT'],
    ]);
  });

  it('目印の行には、英字も数字も使わない（名前つきのマクロの引数に置き換えられるため）', () => {
    const text = rewriteConditions(' .IF\n .IFN\n .IFDEF\n .IFNDEF\n .ELSE\n .ENDIF')!.text;
    expect(text).toMatch(/^[-.\s]+$/);
  });

  it('目印の名前は、ソースから決まる。種類ごとに違う', () => {
    const kinds = ['start', 'close', 'open', 'IF', 'IFN', 'IFDEF', 'IFNDEF', 'ELSE', 'ENDIF'] as const;
    const all = new Set<string>();
    const sources = ['', ' ', 'A', 'B', 'AB', 'BA', ' .IF 1\n .ENDIF', ' .IF 2\n .ENDIF'];
    for (const source of sources) {
      const marks = new Marks(source);
      const names = kinds.map((kind) => marks.nameOf(kind));
      expect(names.map((name) => marks.kindOf(name))).toEqual(kinds);
      names.forEach((name) => all.add(name).add(name.slice(0, -4)));
      expect(new Marks(source).nameOf('start')).toBe(names[0]); // 同じソースなら、いつも同じ
      expect(names[0]).toMatch(/^-[-.]{36}$/);
    }
    expect(all.size).toBe(sources.length * (kinds.length + 1)); // ソースが変われば、始まりから違う
  });

  it('とても長い行でも、すぐに終わる', () => {
    const started = performance.now();
    for (const line of [' '.repeat(200_000), 'A'.repeat(200_000), `${'A'.repeat(100_000)} ${' '.repeat(100_000)}X`, ':'.repeat(200_000)]) {
      expect(found(line)).toBe(false);
    }
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe('ConditionTracker', () => {
  it('最後まで計算できなかった条件は「決まらない」としない。次に試す案にもならない', () => {
    const { text, marks } = rewriteConditions(' .IF X\n .ENDIF')!;
    const tracker = new ConditionTracker(marks, new NameJournal());
    const lines = text.split('\n');
    const evaluate = (): never => {
      throw new Error('undefined variable: X');
    };
    const statements = lines.map((line, index) => {
      const [opcode, operand] = line.trim().split(' ');
      return { opcode, params: operand === undefined ? [] : [operand], numline: index + 1 };
    });
    for (const statement of statements) {
      tracker.visit(statement, {}, evaluate);
    }
    expect(tracker.unsettled()).toBeUndefined();
    expect(tracker.nextPlan()).toEqual([undefined]);
  });
});

describe('マクロと条件の行（AN-13）', () => {
  it.each([
    ['IF', 'IF 7', 'DB', [7]], ['IFDEF', 'IFDEF 7', 'DB', [7]],
    ['I', 'IF 1', 'D', [0, 0, 0x80, 0x3F]], ['I', '.IF 1', 'D', [0, 0, 0x80, 0x3F]],
    ['F', 'IF A,(1)', 'N', [0xDB, 1]],
    ['.IF', '.IF 7', 'DB', [7]], ['.I', '.IF 1', 'D', [0, 0, 0x80, 0x3F]],
  ] as const)('引数 %s で %s が命令やデータに変わる', async (name, body, argument, bytes) => {
    expect(await bytesOf(`W: .MACRO ${name}\n ${body}\n .ENDM\n W ${argument}\n HALT`)).toEqual([...bytes, 0x76]);
  });

  it.each([['N', ''], ['N', '.'], ['I', '.']])('引数 %s を条件の式で使う（%sIF）', async (name, dot) => {
    const source = `W: .MACRO ${name}\n ${dot}IF ${name}=1\n DB 2\n ${dot}ENDIF\n .ENDM\n W 1\n W 0\n HALT`;
    expect(await bytesOf(source)).toEqual([2, 0x76]);
  });

  it.each(['L IF', 'L .IF'])('%s の行が原因', async (body) => {
    for (const value of ['K', 'L']) {
      expect(await errorOf(`W: .MACRO L\n${body} 1\n DB 2\n .ENDIF\n .ENDM\n W ${value}`))
        .toEqual([2, 'IF, IFN, IFDEF, IFNDEF, ELSE and ENDIF cannot be written through a macro argument']);
    }
  });

  it('目印と同じ名前の命令とマクロを取り違えない', async () => {
    const name = '-'.repeat(33) + '....';
    expect(await errorOf(` .IF 1\n .ENDIF\n ${name}\n DB 7\n;12哣䰴`)).toEqual([3, `Unrecognized instruction ${name}`]);
    expect(await errorOf(` .IF 1\n .ENDIF\nW: .MACRO\n -%%1....\n .ENDM\n W ${'-'.repeat(32)}\n DB 7\n;4蹙㖠`))
      .toEqual([4, `Unrecognized instruction ${name}`]);
    expect(await bytesOf(`.MACRO ${name}\n DB 9\n.ENDM\n .IF 1\n ${name}\n .ENDIF\n HALT\n;35韒翴`)).toEqual([9, 0x76]);
  });

  it.each(['FOO$1', 'FOO/BAR', 'X$'])('外部名 %s は全体で 1 つの名前', async (name) => {
    const other = name.slice(0, -1);
    expect(await bytesOf(` .PRAGMA MODULE\n .EXTERN ${name}\n .IFDEF ${name}\n DB 7\n .ENDIF\n .IFDEF ${other}\n DB 8\n .ENDIF\n HALT`)).toEqual([7, 0x76]);
  });

  it.each(['X: .EXTERN', 'X: .EXTERN X'])('%s は外から見える', async (line) => {
    expect(await bytesOf(` .PRAGMA MODULE\n .BLOCK\n${line}\n .ENDBLOCK\n .IFNDEF X\n DB 7\n .ENDIF\n HALT`)).toEqual([0x76]);
  });

  it('目印を足した後の衝突でも元の行を指す', async () => {
    const source = [0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, -1].map((n) => `__${15 + n} EQU 5\n`).join('');
    expect(await errorOf(source + ' .BLOCK\n .ENDBLOCK\n')).toEqual([14, 'The assembler uses the name __1039 for this .BLOCK: rename your __1039']);
  });

  it('衝突を避けても、文字列の番号を変えたまま返さない', async () => {
    const source = '__2 = 42\n .BLOCK\n .ENDBLOCK\nW: .MACRO\n DB "%%M"\n .ENDM\n;\n;\n W\n HALT\n';
    expect(await errorOf(source)).toEqual([5, MACRO_STRING]);
  });

  it('衝突を避けるためにラベルの番号を変えても、命令の番地は同じ', async () => {
    const source = '__2 = 42\n .BLOCK\n .ENDBLOCK\nW: .MACRO\n%%m: NOP\n .ENDM\n;\n;\n W\n HALT\n';
    expect(await bytesOf(source)).toEqual([0, 0x76]);
  });
});

describe('マクロを展開した行（AN-13）', () => {
  it('固定のラベルに続く IF も DF に変わる', async () => {
    expect(await bytesOf('W: .MACRO I\nL IF 1\n .ENDM\n W D\n HALT')).toEqual([0, 0, 0x80, 0x3F, 0x76]);
  });

  it('引数から作った条件は、その行を指す', async () => {
    expect(await errorOf('W: .MACRO IF\n IF 1\n .ENDIF\n .ENDM\n W .IF'))
      .toEqual([2, 'IF, IFN, IFDEF, IFNDEF, ELSE and ENDIF cannot be written through a macro argument']);
  });

  it('引数 N に N を渡しても ENDIF は条件のまま', async () => {
    expect(await bytesOf('W: .MACRO N\n IF 1\n DB 2\n ENDIF\n .ENDM\n W N')).toEqual([2]);
  });

  it('条件の書き換えで文字列の番号が変わる場合も、変わった値を返さない', async () => {
    const macro = 'W: .MACRO\n DB "%%M"\n .ENDM\n';
    expect(await errorOf(macro + ' .IF 1\n W\n .ENDIF')).toEqual([2, MACRO_STRING]);
    expect(await bytesOf(macro + ' .IF 0\n W\n .ENDIF\n HALT')).toEqual([0x76]);
    expect(await bytesOf(macro + ' X EQU 1\n W')).toEqual([77, 95, 53, 83, 53]);
  });

  it('目印の追加で生成ラベルを変えない', async () => {
    const result = await assembler.assemble('W: .MACRO\n%%M: DB 1\n .ENDM\n W');
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(Object.fromEntries(result.program.symbols)).toEqual({ M_4S4: 0 });
  });

  it('AN-13: IF という引数に IF を渡しても、引数から作った条件', async () => {
    expect(await errorOf('W: .MACRO IF\n IF 1\n .ENDM\n W IF'))
      .toEqual([2, 'IF, IFN, IFDEF, IFNDEF, ELSE and ENDIF cannot be written through a macro argument']);
  });
});

describe('マクロと条件（AN-14）', () => {
  const wait = 'WAIT: .MACRO CNT\n LD B,CNT\n%%M:\n DJNZ %%M\n .ENDM\n';
  const condition = ' .IF 1\n .ENDIF\n';

  it('R1 条件のあるソースでも、呼び出しごとに別の待ちループになる', async () => {
    expect(await bytesOf(condition + wait + ' WAIT 3\n WAIT 5')).toEqual([6, 3, 0x10, 0xFE, 6, 5, 0x10, 0xFE]);
    expect(await bytesOf(condition + 'W: .MACRO\n%%M:\n DW %%M\n NOP ; %%M\n .ENDM\n W')).toEqual([0, 0, 0]);
  });

  it('R1 空行を足してもコメントとラベルは通す', async () => {
    expect(await bytesOf('__2 = 42 ; %%M\n .BLOCK\nQ: NOP\n .ENDBLOCK\n DB __2')).toEqual([0, 42]);
    expect(await bytesOf('__8: NOP\n' + wait + ' WAIT 3\n .BLOCK\nQ: NOP\n .ENDBLOCK')).toEqual([0, 6, 3, 0x10, 0xFE, 0]);
  });

  it.each([['"P"', '%%M'], ['P', '"%%m"']])('R2 引数が文字列になる行を指す（DB %s）', async (operand, argument) => {
    const source = condition + `V: .MACRO P\n DB ${operand}\n .ENDM\nW: .MACRO\n V ${argument}\n .ENDM\n W`;
    expect(await errorOf(source)).toEqual([4, MACRO_STRING]);
  });

  it('S2 FCC でも展開で変わる文字列だけを知らせる', async () => {
    const macro = 'W: .MACRO\n FCC "%%M"\n .ENDM\n';
    expect(await errorOf(condition + macro + ' W')).toEqual([4, MACRO_STRING]);
    expect(await bytesOf(condition + ' FCC "M_7S7"')).toEqual([77, 95, 55, 83, 55]);
    expect(await bytesOf(macro + ' .IF 0\n W\n .ENDIF\n NOP')).toEqual([0]);
  });

  it('R1 引数で渡した固定の文字列と、コメントに同じ番号がある展開を区別する', async () => {
    expect(await bytesOf(condition + 'W: .MACRO P\n%%M: DB P\n .ENDM\n W "M_7S7"')).toEqual([77, 95, 55, 83, 55]);
    expect(await errorOf(condition + 'W: .MACRO\n DB "%%M" ; "M_12S12"\n .ENDM\n W')).toEqual([4, MACRO_STRING]);
  });

  it.each(['X := Y', 'X: .SET Y'])('R4 値の決まらない %s はブロックの外から見えない', async (definition) => {
    const source = `Y EQU L\n .BLOCK\n${definition}\n .ENDBLOCK\n`;
    expect(await bytesOf(source + ' .IFDEF X\n DB 7\n .ENDIF\nL: NOP')).toEqual([0]);
    expect(await bytesOf(source + ' .IFNDEF X\n DB 7\n .ENDIF\nL: NOP')).toEqual([7, 0]);
  });

  it.each([['ENDIF', ' ORG UNDEF'], ['ELSE', 'L: NOP\nL: NOP'], ['ENDIF', ' .IF UNDEF\n .ENDIF']])(
    'R5 対の無い %s を後ろの誤りより先に知らせる（%s）', async (word, after) => {
      expect(await errorOf(` NOP\n .${word}\n${after}`)).toEqual([2, `${word} without IF`]);
    },
  );

  it('R6 試しの展開が止まっても、引数の足りない行を指す', async () => {
    const macro = 'W: .MACRO N\n .IF N=1\n DB 2\n .ENDIF\n .ENDM\n W 1\n';
    expect(await errorOf(macro + ' W')).toEqual([7, 'Too few parameters for macro unrolling']);
    expect(await errorOf(macro + 'V: .MACRO P\n DB P\n .ENDM\n V')).toEqual([10, 'Too few parameters for macro unrolling']);
  });

  it('R6 ENDIF が未知の命令になったら、対の IF も守る', async () => {
    const macro = 'W: .MACRO I\n .IF 1\n LD A,I\n .ENDIF\n .ENDM\n';
    expect(await bytesOf(macro + ' W D')).toEqual([0x7A]);
    expect(await bytesOf(macro + ' W B\n W D')).toEqual([0x78, 0x7A]);
    const data = 'DATA: .MACRO I\n .IF 1\n .ENDM\n';
    expect(await bytesOf(data + macro + ' DATA D\n W D')).toEqual([0, 0, 0x80, 0x3F, 0x7A]);
  });

  const macro = 'W: .MACRO\n DB "%%M"\n .ENDM\n';

  it('固定の文字列を比べるときも、飛ばした DB は比べない', async () => {
    expect(await bytesOf(macro + ' .IF 1\n DB "M_7S7"\n .ENDIF\n .IF 0\n W\n .ENDIF\n')).toEqual([77, 95, 55, 83, 55]);
  });

  it('条件の式の文字列が変われば、その行を指す', async () => {
    expect(await errorOf('W: .MACRO\n .IF "%%M"="M_8S7"\n DB 1\n .ELSE\n DB 2\n .ENDIF\n .ENDM\n W\n')).toEqual([2, MACRO_STRING]);
  });

  it('飛ばした条件の式の文字列は比べない', async () => {
    const source = 'W: .MACRO\n .IF "%%M"="A"\n DB 1\n .ENDIF\n .ENDM\n DB "M_7S7"\n .IF 0\n W\n .ENDIF\n';
    expect(await bytesOf(source)).toEqual([77, 95, 55, 83, 55]);
  });

  it('入れ子の呼び出しの番号も文字列の中で見つける', async () => {
    expect(await errorOf(condition + macro + 'V: .MACRO\n W\n .ENDM\n V\n')).toEqual([4, MACRO_STRING]);
  });

  it('比較のために足した空行で内部名がぶつかったら、番号を含む文字列は通さない', async () => {
    expect(await errorOf(condition + macro + ' W\n .BLOCK\n .ENDBLOCK\n@__14: NOP\n')).toEqual([4, MACRO_STRING]);
  });

  it('外部名 FOO/BAR を宣言しても BAR は定義されない', async () => {
    expect(await bytesOf(' .PRAGMA MODULE\n .EXTERN FOO/BAR\n .IFDEF BAR\n DB 8\n .ENDIF\n HALT\n')).toEqual([0x76]);
  });

  it('ブロック内で X: .EXTERN 3/X と書いてもブロック外では X は定義されない', async () => {
    const source = ' .PRAGMA MODULE\n .BLOCK\nX: .EXTERN 3/X\n .ENDBLOCK\n .IFDEF X\n DB 7\n .ENDIF\n HALT\n';
    expect(await bytesOf(source)).toEqual([0x76]);
  });

  it('ブロック内で X を定義してもブロック外では 3/X は定義されない', async () => {
    const source = ' .BLOCK\nX: NOP\n .ENDBLOCK\n .IFDEF 3/X\n DB 7\n .ENDIF\n HALT\n';
    expect(await bytesOf(source)).toEqual([0x00, 0x76]);
  });

  it('引数を置き換えて IF がマクロ名になれば、そのマクロを呼ぶ', async () => {
    expect(await bytesOf('XF: .MACRO Q\n DB Q\n .ENDM\nW: .MACRO I\n IF 1\n .ENDM\n W X\n HALT\n')).toEqual([1, 0x76]);
  });

  it.each(['.IF', 'IF'])('引数名が %s なら、引数で条件を書いた行を指す', async (name) => {
    expect(await errorOf('W: .MACRO ' + name + '\n .IF 1\n .ENDM\n W ' + name + '\n'))
      .toEqual([2, 'IF, IFN, IFDEF, IFNDEF, ELSE and ENDIF cannot be written through a macro argument']);
  });
});
