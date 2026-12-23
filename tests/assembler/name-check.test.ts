import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';

// 名前が、使う行によって定義と違う値になるところを、アセンブルした結果で確かめる（docs/architecture.md AN-8）。
// ライブラリがどう間違えるか（前提）は、asm80-library.test.ts。

const assembler = createAsm80Adapter();

/** 番地ごとのバイト。エラーなら `行番号: 文`。 */
async function run(source: string): Promise<Record<number, number> | string> {
  const result = await assembler.assemble(source);
  if (!result.ok) {
    return `${result.errors[0]!.line}: ${result.errors[0]!.message}`;
  }
  return Object.fromEntries(result.program.segments.flatMap(({ address, bytes }) => [...bytes].map((byte, at) => [address + at, byte])));
}

async function bytesOf(source: string): Promise<number[] | string> {
  const memory = await run(source);
  return typeof memory === 'string' ? memory : Object.values(memory);
}

const UNRESOLVED = 'cannot be resolved here: its value depends on itself, or on too many names that are defined later';
const FORWARD = 'is used before its definition in this .BLOCK: move the definition up';
const SIZE = 'The size of this line cannot be resolved: a name in it does not have its final value when addresses are assigned. Define the name earlier, or write NAME+0';
const CHANGED = 'changes later, so its value cannot be used here: write every definition of it with :=';
const REUSED = 'depends on a := that uses its own name, which has another value while addresses are assigned: use a new name for the new value';
const LOST = (name: string): string => `loses its value because a .BLOCK has a local name ${name}: rename one of them`;

describe('別の値になる名前は、使った行のエラー', () => {
  it.each<[string, unknown]>([
    // 後ろの行へ何段もたどる EQU（途中に計算があると、0 でない別の値になる）。
    [' LD HL,V0\nV0 EQU V1\nV1 EQU V2\nV2 EQU V3\nV3 EQU V4\nV4 EQU 9\n', `1: V0 ${UNRESOLVED}`],
    [' LD HL,V0\nV0 EQU V1+1\nV1 EQU V2\nV2 EQU V3\nV3 EQU V4\nV4 EQU 9\n', `1: V0 ${UNRESOLVED}`],
    [' .IF V0\n DB 7\n .ENDIF\nV0 EQU V1+0\nV1 EQU V2\nV2 EQU V3\nV3 EQU V4\nV4 EQU 9\n', `1: V0 ${UNRESOLVED}`],
    // 自分に戻る定義。
    ['X EQU Y+1\nY EQU X+1\n LD A,X\n', `1: Y ${UNRESOLVED}`],
    ['K EQU X\nX = K+0\n DB K\n', `1: X ${UNRESOLVED}`],
    ['X EQU X+1\n', '1: X is used in its own definition'],
    ['N := N+1\n DB N\n', '1: N is used in its own definition'],
    // `.BLOCK` の中の名前。
    [' .BLOCK\n LD A,V\nV EQU 5\n .ENDBLOCK\n', `2: V ${FORWARD}`],
    [' .BLOCK\n .IF V=7\n DB 3\n .ENDIF\nV EQU 7\n .ENDBLOCK\n', `2: V ${FORWARD}`],
    ['V EQU 3\n .BLOCK\n LD A,V\nV := 5\n .ENDBLOCK\n', `3: V ${FORWARD}`],
    [' .BLOCK\n .BLOCK\n LD A,(IX+V)\n .ENDBLOCK\nV EQU 5\n .ENDBLOCK\n', `3: V ${FORWARD}`],
    ['L EQU 3\n .BLOCK\n DS L\nL: NOP\n NOP\n .ENDBLOCK\n DB L-3\n .BLOCK\n DS L\nL: NOP\n .ENDBLOCK\n', `9: L ${FORWARD}`],
    [' .BLOCK\nV = 5\n LD A,V\n .ENDBLOCK\n', '3: V is defined with = in a .BLOCK: use EQU or := instead'],
    [' NOP\n .BLOCK\n@X: EQU 5\n .ENDBLOCK\n LD A,X\n', '5: X does not keep its value outside its .BLOCK: define it outside'],
    // 後ろの `:=` で変わる名前。
    ['X = 0\n DB X\nX := 1\n', `2: X ${CHANGED}`],
    ['X = 0\n .IF X\n DB 1\n .ELSE\n DB 2\n .ENDIF\nX := 1\n', `2: X ${CHANGED}`],
    [' NOP\nX: DW X\nX := 5\n', `2: X ${CHANGED}`],
    // 番地を決めるときの値を使う疑似命令。`N := N+1` は、そのとき、番地 + 1 になっている。
    [' DB 9,9,9\nN := 1\nN := N+1\n DS N\n', `4: N ${REUSED}`],
    [' DB 9,9,9\nN := 1\nN := N+1\nM = N\n ORG M\n', `4: N ${REUSED}`],
    [' DB 9,9,9\nN := 1\nN := N+1\nM := N\nM := M\nN := 0\n FILL 1,M\n', `7: M ${REUSED}`],
    [' LD A,X\nX EQU Y\nY := 1\nY := Y+1\n', `1: X ${REUSED}`],
    ...['ORG N', '.PHASE N', 'ALIGN N', 'DS N', 'DS 1,N', 'RMB N', 'FILL N,1', 'FILL 1,N', 'BSZ N', 'ZMB N'].map(
      (statement): [string, unknown] => [` DB 9,9,9\nN := 1\nN := N+1\n ${statement}\n`, `4: N ${REUSED}`],
    ),
    // `.BLOCK` の中の後ろの名前を使う EQU は、番地を決めるとき、決まらない。
    [' .BLOCK\nX EQU L+1\n DS X+1\nL: NOP\n .ENDBLOCK\n', `2: L ${UNRESOLVED}`],
    // 同じ名前が `.BLOCK` の中にもあって、外の値が無くなる。
    ['X: NOP\n DW X\n .BLOCK\nX: NOP\n .ENDBLOCK\n', `2: X ${LOST('X')}`],
    ['X EQU 5\n .BLOCK\nX := 1\nX := 2\n .ENDBLOCK\n DB X\n', `6: X ${LOST('X')}`],
    [' .BLOCK\nX := 1\nX := 2\n .ENDBLOCK\n DB X\nX EQU 5\n', `5: X ${LOST('X')}`],
    [' NOP\nX: NOP\n DW X\n .BLOCK\nX := 1\nX := 2\n .ENDBLOCK\n', `3: X ${LOST('X')}`],
    [' .BLOCK\nX: NOP\n .BLOCK\nX := 1\nX := 2\n .ENDBLOCK\n DW X\n .ENDBLOCK\n', `7: X ${LOST('X')}`],
    ['X EQU 0\n .BLOCK\nX: NOP\n .ENDBLOCK\nY EQU X+1\n DS Y\n', `6: Y ${UNRESOLVED}`],
    // 見えない名前（`.BLOCK` の中だけ、飛ばした側だけ）。
    [' DB X\n .BLOCK\nX: NOP\n .ENDBLOCK\n', '1: undefined variable: X'],
    [' .BLOCK\nX := 1\nX := 2\n .ENDBLOCK\n DB X\n', '5: undefined variable: X'],
    [' .BLOCK\nX: DB 2\n .ENDBLOCK\n LD A,<X\n', '4: undefined variable: X'],
    [' .IF 0\nX: NOP\n .ENDIF\n LD A,>X\n', '4: undefined variable: X'],
    [' .IF 0\nX EQU 3\n .ENDIF\n DB <X\n DB 4\n', '4: undefined variable: X'],
    ['L: .BLOCK\n NOP\n .ENDBLOCK\n LD A,<L\n', '4: undefined variable: L'],
    [' .REPT <X\n NOP\n .ENDM\nX EQU 1\n', expect.stringMatching(/^1: /)],
    // 番地が、その番地を使う行の長さで変わる。
    ['X EQU Z+2\n ORG X\nZ: NOP\n', `2: X ${UNRESOLVED}`],
    ['X EQU Z+2\n ORG X\nZ EQU *\n DB X,Z\n', `2: X ${UNRESOLVED}`],
    ['Z EQU Y\n DS Z+0,1\n DS 1,1\nY := $\n', `2: Z ${UNRESOLVED}`],
    ['X EQU Z+2\n ORG X\n .DSEG\n ORG 100H\n .CSEG\nZ: DB X,Z\n', `2: X ${UNRESOLVED}`],
    ['X EQU Z+2\n ORG X\n .PHASE 100H\n ORG 101H\n .DEPHASE\nZ: DB X,Z\n', `2: X ${UNRESOLVED}`],
    // 名前の値で、命令の長さが変わる。
    ['Q EQU Z\n .PRAGMA JPOPT\n JP W\nZ: NOP\n DS 1,Q\nW EQU V1\nV1 EQU V2\nV2 EQU 500\n', `5: Q ${UNRESOLVED}`],
    ['Q EQU Z\n .PRAGMA JPOPT\n JP NZ,W\nZ: NOP\n DS 1,Q\nW EQU V1\nV1 EQU V2\nV2 EQU 500\n', `5: Q ${UNRESOLVED}`],
    // 値の無い名前だけのデータ（前に `+` があっても、後ろにコメントがあっても）。
    ...[[' DB +W', 'V1'], [' DB W /*hi*/', 'V1'], [' DB W', '+V1']].map(([data, value]): [string, unknown] =>
      [`Q EQU Z\n${data}\nZ: NOP\n DS 1,Q\nW EQU ${value}\nV1 EQU V2\nV2 EQU 5\n`, `4: Q ${UNRESOLVED}`]),
    [' .BLOCK\nW EQU X+3\nX: NOP\nY = W\n .ENDBLOCK\n', `4: W ${UNRESOLVED}`],
    // 値の無い名前だけのデータの行は、番地を決めるときに 0 バイトになる回があり、後ろの番地が決まるのが遅れる。
    ...['DB', 'DW', 'DD', 'DF', 'DFF', 'DFZXS', '.CSTR', '.PSTR', '.ISTR', 'FCB', 'FDB'].map(
      (directive): [string, unknown] => [`Q EQU Z\n ${directive} W\nZ: NOP\n DS Q+0,1\nW EQU V1\nV1 EQU V2\nV2 EQU 5\n`, `4: Q ${UNRESOLVED}`],
    ),
    ['D EQU C\nC EQU B\nB EQU K\n .BLOCK\nX EQU L+1\n DB X\nL: NOP\n .ENDBLOCK\nK: NOP\n DS D+0,1\n', `10: D ${UNRESOLVED}`],
    [' DB Y\nY EQU X\n .BLOCK\nX: NOP\n .ENDBLOCK\n', '2: undefined variable: X'],
    // 番地を決めるときに 0 バイトとみなされる行。
    [' .BLOCK\n DW L\n DB 1\nL: NOP\n .ENDBLOCK\n', `2: ${SIZE}`],
    ['X EQU 0\n .BLOCK\nX EQU 5\n .ENDBLOCK\n DB X\n', `5: ${SIZE}`],
    [' .PRAGMA FLOAT\n DS 3/2,1\n', '2: The size of this line is not an integer'],
    ['X = 0\n .BLOCK\nX: NOP\n .ENDBLOCK\n DS X+1\nX := 2\n', `5: X ${LOST('X')}`],
    ['X EQU 5\n .BLOCK\nX := 1\nX := 2\n .ENDBLOCK\n DB X\nX := 9\n', `6: X ${LOST('X')}`],
    [' .BLOCK\n LD A,X\n@X: EQU 5\n .ENDBLOCK\n', `2: X ${FORWARD}`],
    // 頼っている名前が、もっと後ろの定義で決まらない。
    ['X EQU Y\nY EQU Z\nZ EQU Y+1\n LD A,X\n', `1: Y ${UNRESOLVED}`],
    // `.EXTERN` と同じ名前。
    [' .PRAGMA MODULE\nX = 5\n .EXTERN X\n LD A,X\n', '4: X is also declared with .EXTERN: rename one of them'],
    // ライブラリが使う名前。
    [' NOP\n_PC: NOP\n', '2: The name _PC is reserved by the assembler: rename it'],
    [' .BLOCK\n .ENDBLOCK\n LD HL,__1\n', '3: undefined variable: __1'],
    // 行番号から作る名前と、どうずらしてもぶつかる。
    [` NOP\n${[0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024].map((padding) => `__${14 + padding} EQU 5\n`).join('')} .BLOCK\n .ENDBLOCK\n`,
      '14: The assembler uses the name __1038 for this .BLOCK: rename your __1038'],
    // コロンだけのラベルの行で、ライブラリが書き換える名前。
    ['ANON_PREV_1 EQU 9\n: LD A,ANON_PREV_1\n', '2: The name ANON_PREV_1 is reserved by the assembler: rename it'],
    ['ANON_PREV_1 EQU 9\n: NOP\n', '1: The name ANON_PREV_1 is reserved by the assembler: rename it'],
    [': LD A,ANON_PREV_2\n', '1: undefined variable: ANON_PREV_2'],
    // 出力が 0 バイトの行も、番地を決めたときの長さと違えば。
    ['X := ""\nX := X\n DB X\nZ: DW Z\n', `3: ${SIZE}`],
    ['X := ""\nX := X||""\n DB X\nZ: DW Z\n', `3: ${SIZE}`],
    // 長さが整数でない行。埋める値があっても、無くても。
    ...[' DS 3/2\n DS 1/2\n', ' RMB 3/2\n RMB 1/2\n', ' DS 3/2,1\n', ' BSZ 3/2\n'].map(
      (data): [string, unknown] => [` .PRAGMA FLOAT\n${data}Z: DW Z\n`, '2: The size of this line is not an integer']),
    // 使う行が無くても、シンボルの値が定義と違えば、定義の行のエラー。
    [' .BLOCK\n@X: EQU 5\n LD A,X\n .ENDBLOCK\n', '2: X does not keep its value outside its .BLOCK: define it outside'],
    ['ANON_PREV_1 := 1\nANON_PREV_1 := 2\n: NOP\n', '2: The name ANON_PREV_1 is reserved by the assembler: rename it'],
    [' .BLOCK\n .ENT X\nX EQU 5\n .ENDBLOCK\n', `2: X ${FORWARD}`],
    // 式の初めが、現在の番地。
    ['X = 0\n DB $+X\nX := 1\n', `2: X ${CHANGED}`],
    // 名前の定義の誤りは、使った行ではなく、定義の行のエラー。
    [' DB Y\nY EQU X+1\nX EQU X+1\n', '3: X is used in its own definition'],
    // 深くつながる定義。
    [` DB V0\n${Array.from({ length: 3_000 }, (_, at) => `V${at} EQU V${at + 1}\n`).join('')}V3000 EQU 1\n`, `1: V0 ${UNRESOLVED}`],
  ])('%.200j', async (source, expected) => {
    expect(await run(source)).toEqual(expected);
  });

  // 名前を値として読む命令。レジスタや条件と同じ綴りでも、括弧の中でも、名前として読まれる。
  it.each([
    'JP M', 'CALL Z', 'JP NC', 'JR C', 'DJNZ B', 'JP Z,M', 'LD A,P', 'LD A,NZ', 'LD A,(R)', 'LD A,(L)', 'LD (R),A', 'LD HL,(M)', 'LD (Z),HL', 'LD BC,(M)', 'LD (P),SP',
    'LD HL,P', 'LD IX,M', 'LD (HL),P', 'LD (IX+M),1', 'LD (IX+1),M', 'LD B,(IY+Z)', 'ADD A,M', 'CP Z', 'AND P', 'SUB (IX+M)', 'BIT 1,(IX+M)', 'IN A,(M)', 'OUT (Z),A', 'CALL PO,PE', 'JR NZ,M',
  ])('.BLOCK の中の後ろの名前を使う命令: %s', async (statement) => {
    const names = ['M', 'Z', 'NC', 'C', 'B', 'P', 'NZ', 'R', 'L', 'PE'].map((name) => `${name} EQU 7\n`).join('');
    expect(await run(` .BLOCK\n ${statement}\n${names} .ENDBLOCK\n`)).toMatch(/^2: \w+ is used before its definition in this \.BLOCK/);
    // 前で定義してあれば、正しい値になる。
    expect(await run(` ORG 0\n .BLOCK\n${names} ${statement}\n .ENDBLOCK\n`)).toBeTypeOf('object');
  });
});

describe('正しい値になる書き方は、今までどおり通す', () => {
  it.each([
    ['5 段の EQU も、後ろの行だけで使うなら', 'V0 EQU V1\nV1 EQU V2\nV2 EQU V3\nV3 EQU V4\nV4 EQU 9\n LD A,V0\n', [0x3E, 9]],
    ['5 段の EQU に計算があっても、後ろの行だけで使うなら', 'V0 EQU V1+1\nV1 EQU V2\nV2 EQU V3\nV3 EQU V4\nV4 EQU 9\n DB V0\n', [10]],
    ['4 段の EQU', ' LD HL,V0\nV0 EQU V1+1\nV1 EQU V2\nV2 EQU V3\nV3 EQU 9\n', [0x21, 10, 0]],
    ['後ろで定義した EQU の番地から始める', 'X EQU Y\nY EQU 5\n ORG X\n DB 1\n', [1]],
    ['ブロックごとの同じラベル（自分の行・前・後ろ）', 'S: NOP\n .BLOCK\nL: DJNZ L\n JR E\nE: NOP\n .ENDBLOCK\n .BLOCK\nL: DJNZ L\n JR E\nE: NOP\n .ENDBLOCK\n', [0, 0x10, 0xFE, 0x18, 0, 0, 0x10, 0xFE, 0x18, 0, 0]],
    ['外のラベルと同じ名前のブロックのラベル', ' NOP\nL: NOP\n .BLOCK\nL: DJNZ L\n .ENDBLOCK\n DW L\n', [0, 0, 0x10, 0xFE, 1, 0]],
    ['ブロックごとの同じ EQU', ' .BLOCK\nV EQU 1\n DB V\n .ENDBLOCK\n .BLOCK\nV EQU 2\n DB V\n .ENDBLOCK\n', [1, 2]],
    ['ブロックの中の EQU が、後ろのラベルを使う', ' .BLOCK\nX EQU L+1\n LD HL,X\nL: NOP\n .ENDBLOCK\n', [0x21, 4, 0, 0]],
    ['ブロックの中の、番地の名前', ' NOP\n .BLOCK\n LD A,E1\nE1 EQU $\nF1 = $\n LD A,F1\n .ENDBLOCK\n', [0, 0x3E, 3, 0x3E, 3]],
    ['ブロックの中の、後ろのラベルの表', ' .BLOCK\n DW L+0\nL: NOP\n .ENDBLOCK\n', [2, 0, 0]],
    ['レジスタと同じ名前の EQU', ' .BLOCK\n LD A,C\n JP C,0\n LD A,(DE)\nC EQU 5\nDE EQU 6\n .ENDBLOCK\n', [0x79, 0xDA, 0, 0, 0x1A]],
    ['@ を付けたラベル', ' NOP\n .BLOCK\n@X: NOP\n .ENDBLOCK\n DW X\n LD A,<X\n', [0, 0, 1, 0, 0x3E, 1]],
    ['@ を付けた、番地の EQU', ' DW X\n .BLOCK\n@X: EQU $\n .ENDBLOCK\n DW X\nY EQU X\n DS Y,1\n', [2, 0, 2, 0, 1, 1]],
    ['番地を決め直す ORG の後ろ', 'Z EQU Y\n ORG Z\n ORG 2+3\nY := $\n DB Y\n', [5]],
    ['ブロックの中の、後ろのラベルを使う EQU の表と、その後ろのラベル', ' .BLOCK\nX EQU L+1\n DB X\nL: NOP\n .ENDBLOCK\nK: NOP\n DW K\n', [2, 0, 0, 2, 0]],
    [':= で書き換える', 'X := 0\n DB X\nX := X+1\n DB X\nX := X+1\n DB X\n', [0, 1, 2]],
    ['EQU の後の :=', 'X EQU 0\n DB X\nX := 1\n DB X\n', [0, 1]],
    ['繰り返しの中で数える', 'N := 0\n .REPT 3\nN := N+1\n DB N\n .ENDM\n', [1, 2, 3]],
    ['= だけの名前', ' DB X\nX = 5\n DB X\n DS X-4,1\n', [5, 5, 1]],
    ['後ろの := で変わる = も、番地を決めるときは正しい', 'X = 2\n DS X,1\nX := 9\n', [1, 1]],
    ['値が 0 の名前と、前のブロックの同じ名前', ' .BLOCK\nX: DB 1\n .ENDBLOCK\nX = 0\n DB X\n', [1, 0]],
    ['外のブロックの名前と、後ろの内側のブロックの同じ名前', ' DB 9\n .BLOCK\n DW X+0\nX: NOP\n DW X\n .BLOCK\nX := 1\nX := 2\n DB X\n .ENDBLOCK\n .ENDBLOCK\n', [9, 3, 0, 0, 3, 0, 2]],
    ['ブロックの後の DS', 'X EQU 2\n .BLOCK\nX: DB 7\n .ENDBLOCK\n DS X,1\n', [7, 1, 1]],
    ['.EXTERN の名前の下位のバイト', ' .PRAGMA MODULE\n .EXTERN X\n LD A,<X\n', [0x3E, 0]],
    ['先に終わった別のブロックで、2 回定義した名前', ' .BLOCK\nX := 1\nX := 2\n .ENDBLOCK\n .BLOCK\n DB 9\nX: NOP\n JR X\n .ENDBLOCK\n', [9, 0, 0x18, 0xFD]],
    ['ブロックの中の、番地の名前（* と括弧）', ' .BLOCK\n DW X+0\n JR Y\nX EQU *\nY EQU ($)\n .ENDBLOCK\n', [4, 0, 0x18, 0]],
    ['$ で始まる 16 進数は、番地ではない', 'X EQU Z-10H\n ORG X\nZ EQU $10\n DB Z\n', [0x10]],
    ['演算子・レジスタと同じ名前', ' .BLOCK\nLOW: NOP\nHIGH: NOP\nIX: NOP\nF: NOP\n .ENDBLOCK\n DB LOW(1234H),HIGH(1234H)\n LD A,(IX+1)\n IN F,(C)\n', [0, 0, 0, 0, 0x34, 0x12, 0xDD, 0x7E, 1, 0xED, 0x70]],
    ['ブロックの中で、後ろに演算子と同じ名前', ' .BLOCK\n DB HIGH(1234H)\nHIGH EQU 7\n .ENDBLOCK\n', [0x12]],
    ['外の値が 0 で、同じ名前がブロックの中にある命令', 'X EQU 0\n .BLOCK\nX EQU 5\n .ENDBLOCK\n LD A,X\n DB X+0\n', [0x3E, 0, 0]],
    ['区画ごとの番地', 'X EQU Z+2\n DB 1,X\n .DSEG\nZ: DS 0\n .CSEG\n DW Z\n', [1, 2, 0, 0]],
    ['.PHASE の中の番地', ' .PHASE 10H\nZ: DB X,Z\n .DEPHASE\n DB $\nX EQU Z+2\n', [2, 0x12, 0x10]],
    ['短い分岐に替わらない JP', ' .PRAGMA JPOPT\n JP E\n DS 200\nE: DW E\n', [0xC3, 203, 0, 203, 0]],
    ['コロンだけのラベル', ': NOP\n JR ANON_PREV_1\n', [0, 0x18, 0xFD]],
    ['コロンだけのラベルを、その行で使う', ' NOP\n: JR ANON_PREV_1\n: DJNZ ANON_PREV_1\n', [0, 0x18, 0xFE, 0x10, 0xFE]],
    ['コロンだけのラベルが無ければ、ふつうの名前', 'ANON_PREV_1 EQU 9\n LD A,ANON_PREV_1\n', [0x3E, 9]],
    ['.BLOCK の行番号から作る名前と同じ名前', '\n__3 EQU 5\n .BLOCK\n NOP\n .ENDBLOCK\n LD A,__3\n', [0, 0x3E, 5]],
    ['.BLOCK の行番号から作る名前と同じ名前で、すぐ止まる', ' NOP\n__3 EQU 2\n .BLOCK\n .ENDBLOCK\n DS __3,1\n', [0, 1, 1]],
    ['閉じていない .BLOCK', 'X EQU 1\n .BLOCK\nX EQU 5\n LD A,X\n', [0x3E, 5]],
    ['.BLOCK の行番号から作る名前と同じ名前で、CPU に渡る行が無い', '__2 EQU 2\n .BLOCK\n .ENDBLOCK\n DS __2,1\n', [1, 1]],
    ['.BLOCK の中の、行番号から作る名前と同じ名前', ' .BLOCK\n .BLOCK\n__1: NOP\n DW __1\n .ENDBLOCK\n .ENDBLOCK\n', [0, 0, 0]],
    ['初めから空の文字列', 'X := ""\n DB X\nZ: DW Z\n', [0, 0]],
    ['負の長さの DS は、番地を戻す', ' ORG 5\n DS -2,0\n DB $\n DS -4\n DB $\n', [0, 3]],
    ['ライブラリが読まない、余分な被演算子', ' ORG 0,ROM\n .ENT 0,START\n ALIGN 1,UNDEF\nX EQU 5,UNDEF\n DB X\n', [5]],
    ['無くなった名前も、使わなければ', 'X EQU 5\n .BLOCK\nX := 1\nX := 2\n .ENDBLOCK\n DB 1\n', [1]],
    ['CPU に渡る行の無いソース', 'X EQU 3\n .BLOCK\nY EQU 5\n DS X,Y\n .ENDBLOCK\n', [5, 5, 5]],
    ['内側の名前と外側の名前の値が、同じ', 'L EQU 2\n DB 9,9\n .BLOCK\n DS 0,L\nL: NOP\n .ENDBLOCK\n', [9, 9, 0]],
    ['定義の値が、番地と同じ', ' DB 9\n .BLOCK\n LD A,V\n NOP\nV EQU 4\n .ENDBLOCK\n', [9, 0x3E, 4, 0]],
    ['後ろの、長くつながる定義の終わり', ` DB N299&255\nN0 EQU 1\n${Array.from({ length: 299 }, (_, at) => `N${at + 1} EQU N${at}+1\n`).join('')}`, [300 & 255]],
    ['自分の番地に戻る ORG でも、つじつまが合えば', 'X EQU Z+0\n ORG X\nZ EQU $\n DB 1,Z\n', [1, 0]],
    ['番地が最後に決まった行の、自分のラベル', 'Q EQU V1\nV1 EQU V2\nV2 EQU V3\nV3 EQU 2\n DS Q+0,1\nL: DS L-1,2\n', [1, 1, 2]],
    ['.EXTERN の名前を使う EQU', ' .PRAGMA MODULE\n .EXTERN X\nY EQU X\n LD HL,Y\n', [0x21, 0, 0]],
    ['.EXTERN と同じ名前が、ブロックの中にある', ' .PRAGMA MODULE\n .BLOCK\nX: NOP\n .ENDBLOCK\n .EXTERN X\n LD HL,X\n', [0, 0x21, 0, 0]],
    ['.EXTERN の名前', ' .PRAGMA MODULE\n .EXTERN X\n LD HL,X\n', [0x21, 0, 0]],
  ])('%s', async (_, source, expected) => {
    expect(await bytesOf(source)).toEqual(expected);
  });

  it('定義がたくさんあっても、手間が 2 乗に増えない', async () => {
    const started = performance.now();
    expect(await run(' .BLOCK\nN := 0\n .REPT 5000\nN := N+1\n DB N&255\n .ENDM\n .ENDBLOCK\n')).toHaveProperty('4999', 5000 & 255);
    expect(await run(' .BLOCK\nN := 1\nN := 2\n DB N\n .ENDBLOCK\n'.repeat(2_000))).toHaveProperty('1999', 2);
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

// ─── 別に書いた正しい答えとの突き合わせ ───

type Row =
  | { readonly type: 'define'; readonly kind: 'label' | 'EQU' | '=' | ':='; readonly name: string; readonly value: string; /** `@` を付けて、外からも見えるようにしたか。 */ readonly exported: boolean }
  | { readonly type: 'DB' | 'DW'; readonly value: string }
  /** `fill` は、埋める値を書くか。書かなければ、番地だけが進む。 */
  | { readonly type: 'DS'; readonly value: string; readonly fill: boolean }
  | { readonly type: 'code'; readonly code: Code; readonly value: string }
  /** `.IFDEF` と、名前があれば 1、無ければ 2 の `DB`。 */
  | { readonly type: 'ifdef'; readonly name: string }
  | { readonly type: 'open' }
  | { readonly type: 'close' };

/** 被演算子が 1 つの命令。`{}` に式が入る。`size` は、値のバイト数。 */
interface Code { readonly text: string; readonly opcode: readonly number[]; readonly size: 1 | 2 }

const CODES: readonly Code[] = [
  { text: 'JP {}', opcode: [0xC3], size: 2 },
  { text: 'CALL {}', opcode: [0xCD], size: 2 },
  { text: 'LD A,({})', opcode: [0x3A], size: 2 },
  { text: 'LD ({}),HL', opcode: [0x22], size: 2 },
  { text: 'LD BC,{}', opcode: [0x01], size: 2 },
  { text: 'LD A,(IX+{})', opcode: [0xDD, 0x7E], size: 1 },
  { text: 'ADD A,{}', opcode: [0xC6], size: 1 },
];

function textOf(row: Row): string {
  switch (row.type) {
    case 'define': {
      const name = row.exported ? `@${row.name}:` : row.kind === 'label' ? `${row.name}:` : row.name;
      return row.kind === 'label' ? `${name} NOP` : `${name} ${row.kind} ${row.value}`;
    }
    case 'open': return ' .BLOCK';
    case 'close': return ' .ENDBLOCK';
    case 'DS': return ` DS ${row.value}${row.fill ? ',0AAH' : ''}`;
    case 'code': return ` ${row.code.text.replace('{}', row.value)}`;
    case 'ifdef': return ` .IFDEF ${row.name}\n DB 1\n .ELSE\n DB 2\n .ENDIF`;
    default: return ` ${row.type} ${row.value}`;
  }
}

/**
 * 正しい答え: 名前は、いちばん内側の、定義のある範囲のものを指す。値は、その行までの最後の定義。無ければ、後ろの
 * 最後の定義。`@` を付けた定義は、全体の範囲にもある。番地は、前の行の番地と長さ。答えが無ければ（見えない名前、自分に
 * 戻る定義や番地）undefined。`symbols` は、全体の範囲の名前の、最後の値。
 */
function solve(rows: readonly Row[]): { readonly memory: Record<number, number>; readonly symbols: Record<string, number> } | undefined {
  interface Scope { readonly parent: Scope | undefined; readonly names: Map<string, number[]> }
  const global: Scope = { parent: undefined, names: new Map() };
  let scope = global;
  const scopes: Scope[] = [];
  for (const [index, row] of rows.entries()) {
    scopes.push(scope);
    if (row.type === 'open') {
      scope = { parent: scope, names: new Map() };
    } else if (row.type === 'close') {
      scope = scope.parent!;
    } else if (row.type === 'define') {
      for (const target of new Set([scope, row.exported ? global : scope])) {
        target.names.set(row.name, [...(target.names.get(row.name) ?? []), index]);
      }
    }
  }
  scopes.push(global);
  /** 計算した番地（`busy` は、計算している途中）。 */
  const addresses: (number | 'busy' | undefined)[] = [0];
  const addressOf = (index: number): number => {
    const known = addresses[index];
    if (known === 'busy') {
      throw new RangeError('no answer');
    }
    if (known === undefined) {
      addresses[index] = 'busy';
      addresses[index] = addressOf(index - 1) + sizeOf(index - 1);
      return addressOf(index);
    }
    return known;
  };
  const sizeOf = (index: number): number => {
    const row = rows[index]!;
    switch (row.type) {
      case 'define': return row.kind === 'label' ? 1 : 0;
      case 'DB':
      case 'ifdef': return 1;
      case 'DW': return 2;
      case 'code': return row.code.opcode.length + row.code.size;
      case 'DS': return evaluate(row.value, index);
      default: return 0;
    }
  };
  const busy = new Set<number>();
  const evaluate = (value: string, index: number): number =>
    value.split('+').reduce((sum, term) => sum + (term === '$' ? addressOf(index) : /^\d/.test(term) ? Number(term) : read(term, index)), 0);
  const read = (name: string, index: number): number => {
    for (let at: Scope | undefined = scopes[index]; at !== undefined; at = at.parent) {
      const all = at.names.get(name);
      if (all === undefined) {
        continue;
      }
      const found = all.filter((place) => place < index).at(-1) ?? all.at(-1)!;
      const row = rows[found]!;
      if (row.type !== 'define' || busy.has(found) || (found >= index && all.includes(index))) {
        throw new RangeError('no answer');
      }
      if (row.kind === 'label') {
        return addressOf(found);
      }
      busy.add(found);
      const value = evaluate(row.value, found);
      busy.delete(found);
      return value;
    }
    throw new RangeError('no answer');
  };
  /** その行までに定義した、見える名前か。 */
  const isDefined = (name: string, index: number): boolean => {
    let at: Scope | undefined = scopes[index];
    while (at !== undefined && at.names.get(name)?.some((place) => place < index) !== true) {
      at = at.parent;
    }
    return at !== undefined;
  };
  try {
    const memory: Record<number, number> = {};
    for (const [index, row] of rows.entries()) {
      if (row.type === 'define' && row.kind === 'label') {
        memory[addressOf(index)] = 0;
      } else if (row.type === 'ifdef') {
        memory[addressOf(index)] = isDefined(row.name, index) ? 1 : 2;
      } else if (row.type !== 'open' && row.type !== 'close') {
        const value = evaluate(row.value, index);
        const address = addressOf(index);
        if (row.type === 'DS') {
          for (let at = 0; row.fill && at < value; at++) {
            memory[address + at] = 0xAA;
          }
        } else if (row.type !== 'define') {
          const opcode = row.type === 'code' ? row.code.opcode : [];
          const size = row.type === 'code' ? row.code.size : row.type === 'DW' ? 2 : 1;
          for (const [at, byte] of [...opcode, value & 0xFF, value >> 8].slice(0, opcode.length + size).entries()) {
            memory[address + at] = byte;
          }
        }
      }
    }
    return { memory, symbols: Object.fromEntries([...global.names.keys()].map((name) => [name, read(name, rows.length)])) };
  } catch (error) {
    if (error instanceof RangeError) {
      return undefined;
    }
    throw error;
  }
}

describe('名前とブロックを混ぜた、いろいろなソース', () => {
  it('アセンブルできたら、いつも正しい答えと同じ', async () => {
    let seed = 20261223;
    const random = (count: number): number => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7FFFFFFF;
      return (seed >>> 8) % count;
    };
    const sources = new Set<string>();
    let solved = 0;
    let passed = 0;
    for (let round = 0; round < 3_000; round++) {
      const names = ['M', 'Y', 'Z', 'P'].slice(0, 2 + random(3)); // レジスタや条件と同じ名前も
      const term = (): string => (random(6) === 0 ? '$' : random(3) === 0 ? String(random(4)) : names[random(names.length)]!);
      const value = (): string => (random(3) === 0 ? `${term()}+${random(3) === 0 ? term() : random(4)}` : term());
      const rows: Row[] = [];
      const kinds: Map<string, string>[] = [new Map()]; // 開いている範囲ごとの、定義した名前
      for (let count = 4 + random(9); count > 0; count--) {
        const choice = random(16);
        const name = names[random(names.length)]!;
        const known = kinds.at(-1)!.get(name);
        if (choice < 6) {
          // 同じ範囲で 2 つ目からの定義には、`:=` しか使えない。
          const kind = known === undefined ? (['label', 'EQU', 'EQU', '=', ':=', 'label'] as const)[choice]! : ':=';
          kinds.at(-1)!.set(name, kind);
          const exported = kinds.length > 1 && (kind === 'label' || kind === 'EQU') && random(5) === 0;
          rows.push({ type: 'define', kind, name, exported, value: known !== undefined && random(2) === 0 ? `${name}+1` : value() });
        } else if (choice === 12) {
          rows.push({ type: 'ifdef', name });
        } else if (choice > 12) {
          rows.push({ type: 'code', code: CODES[random(CODES.length)]!, value: value() });
        } else if (choice === 6 && kinds.length < 3) {
          kinds.push(new Map());
          rows.push({ type: 'open' });
        } else if (choice === 7 && kinds.length > 1) {
          kinds.pop();
          rows.push({ type: 'close' });
        } else {
          rows.push(choice === 8 || choice === 9 ? { type: 'DS', value: value(), fill: random(3) > 0 } : { type: choice < 8 ? 'DB' : 'DW', value: value() });
        }
      }
      for (; kinds.length > 1; kinds.pop()) {
        rows.push({ type: 'close' });
      }
      const source = rows.map(textOf).join('\n');
      const expected = solve(rows);
      const result = await assembler.assemble(source);
      sources.add(source);
      solved += expected === undefined ? 0 : 1;
      if (result.ok) {
        passed++;
        const { segments, symbols } = result.program;
        const memory = Object.fromEntries(segments.flatMap(({ address, bytes }) => [...bytes].map((byte, at) => [address + at, byte])));
        expect([source, memory]).toEqual([source, expected?.memory]);
        // ライブラリが値を失った名前は、シンボルの表に無い。あるものは、正しい値。
        expect([source, expected?.symbols]).toMatchObject([source, Object.fromEntries(symbols)]);
      }
    }
    // 種は固定なので、数も決まる。通る数が減ったら、正しいソースをエラーにしている。
    expect({ sources: sources.size, solved, passed }).toMatchInlineSnapshot(`
      {
        "passed": 321,
        "solved": 702,
        "sources": 3000,
      }
    `);
  });
});

describe('定義と残った値（AN-13）', () => {
  it('ブロックの配列に @ の名前を書く前に止まる', async () => {
    const source = ' .BLOCK\n .ENDBLOCK\n NOP\n@__1: NOP\n DW __1\n';
    expect(await bytesOf(source)).toEqual([0, 0, 1, 0]);
    expect(await bytesOf(source + '@__1: NOP')).toBe('6: Redefine label __1 at line 6');
  });

  it.each(['DB 1', 'X EQU 5', 'W'])(': %s より前の番地を使わない', async (line) => {
    const prefix = line === 'W' ? 'W: .MACRO\n DB 1\n .ENDM\n' : '';
    for (const op of ['JR', 'LD HL,']) {
      expect(await bytesOf(`${prefix}: NOP\n: ${line}\n ${op} ANON_PREV_1`))
        .toBe(`${prefix ? 6 : 3}: ANON_PREV_1 does not point to the latest anonymous label: use a named label`);
    }
  });

  it('別の展開で定義したローカル名は返さない', async () => {
    const result = await assembler.assemble('W: .MACRO P\n .BLOCK\nP EQU 9\n .ENDBLOCK\n .ENDM\n W X\n W Y\n .IFDEF X\n DB 7\n .ENDIF\n HALT');
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(Object.fromEntries(result.program.symbols)).toEqual({});
    expect([...result.program.segments[0]!.bytes]).toEqual([0x76]);
  });

  it('匿名ラベルが無ければ予約名ではない', async () => {
    expect(await bytesOf('ANON_PREV_1 = 1\n DB ANON_PREV_1\nANON_PREV_1 := 2')).toBe(`2: ANON_PREV_1 ${CHANGED}`);
  });

  it.each(['DS', 'RMB'])('%s は引数が 2 個のときだけ埋める値を読む', async (op) => {
    for (const value of ['UNDEF', '0b1']) {
      expect(await run(` ${op} 2,${value},ROM\n HALT`)).toEqual({ 2: 0x76 });
    }
    expect(await run(` ${op} 2,0b1`)).toContain('Unsupported number');
    expect(await run(' FILL 2,0b1,ROM')).toContain('Unsupported number');
  });
});

describe('匿名ラベルの番地（AN-14）', () => {
  it('R3 ORG の後の番地を使う', async () => {
    expect(await run(': NOP\n: ORG 10H\n JR ANON_PREV_1')).toEqual({ 0: 0, 16: 0x18, 17: 0xFE });
    expect(await run(' NOP\n: ORG $+3\n LD HL,ANON_PREV_1')).toEqual({ 0: 0, 4: 0x21, 5: 4, 6: 0 });
  });

  it('R3 切り替えた先のセグメントの番地を使う', async () => {
    expect(await run(' .DSEG\n ORG 8000H\n .CSEG\n: NOP\n: .DSEG\n LD HL,ANON_PREV_1'))
      .toEqual({ 0: 0, 32768: 0x21, 32769: 0, 32770: 0x80 });
    expect(await run(' NOP\n .DSEG\n ORG 8000H\n NOP\n: .CSEG\n LD HL,ANON_PREV_1'))
      .toEqual({ 0: 0, 1: 0x21, 2: 1, 3: 0, 32768: 0 });
  });

  it.each([
    ': .IFDEF X\n NOP\n .ENDIF', ': .IFNDEF X\n NOP\n .ENDIF',
    ' .IF 1\n: .ELSE\n .ENDIF', ' .IF 1\n NOP\n: .ENDIF',
  ])('S1 条件の行に着いたときに組み立てる側なら、: を数える（%s）', async (body) => {
    expect(await run(`X EQU 1\n: NOP\n${body}\n JP ANON_PREV_1`))
      .toBe('6: ANON_PREV_1 does not point to the latest anonymous label: use a named label');
  });

  it('S1 飛ばす側の条件の : は数えない', async () => {
    expect(await run(': NOP\n .IF 0\n: .IFDEF X\n: .ENDIF\n: .ELSE\n NOP\n .ENDIF\n JP ANON_PREV_1'))
      .toEqual({ 0: 0, 1: 0, 2: 0xC3, 3: 0, 4: 0 });
  });

  it('S1 .REPT の本体でも条件の行の : を数える', async () => {
    expect(await run(': NOP\n .REPT 2\n: .IF 1\n NOP\n .ENDIF\n .ENDM\n JP ANON_PREV_1'))
      .toBe('7: ANON_PREV_1 does not point to the latest anonymous label: use a named label');
  });

  it.each(['.IF 1\n NOP\n .ENDIF', '.REPT 2\n NOP\n .ENDM'])('R7 : %s より前の番地を使わない', async (body) => {
    expect(await run(`: NOP\n: ${body}\n JR ANON_PREV_1`))
      .toBe('5: ANON_PREV_1 does not point to the latest anonymous label: use a named label');
  });
});
