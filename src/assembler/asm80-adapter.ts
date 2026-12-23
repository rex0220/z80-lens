/// <reference path="./asm80-core.d.ts" />
// @asm80/core を包むアダプタ。
//
// このライブラリを import してよいのは、このファイルだけ（tests/assembler/boundaries.test.ts が検査する）。
// パッケージの入口（`@asm80/core`）だけを使い、中のファイルは import しない。
//
// ライブラリの出力は型が無く、文書に無いフィールドも使うので、形を実行時に確かめてから使う。
// 前提が崩れた場合（ライブラリの版が変わった場合など）は、黙って誤った結果を返さずに、
// 「Unexpected assembler output」のエラーにする。

import { asm, compile } from '@asm80/core';
import type { Asm80FileSystem } from '@asm80/core';
import { buildProgram } from './program-builder';
import type { EmittedLine, OriginLine, RejectedLine } from './program-builder';
import { ConditionTracker, isActiveCondition, isConditionRow, isEvaluatedCondition, isUnreadCondition, Marks, rewriteConditions } from './conditions';
import type { ConditionPlan, RewrittenSource } from './conditions';
import { checkInstruction } from './instruction-check';
import { NameTable } from './name-check';
import { NameJournal } from './name-journal';
import type { Evaluate } from './name-journal';
import { changesMacroString, describeUndefinedByteName, describeUnsupportedNumber, findByteNames, findUnsupportedNumber, macroStrings } from './number-check';
import type { AssembleError, AssembleResult, AssemblerAdapter } from './types';
import { isZ80Mnemonic } from './z80-mnemonics';

const SOURCE_NAME = 'source.z80';

/** ライブラリが、本当の理由を失ったときに返す汎用のメッセージの先頭。 */
const GENERIC_MESSAGE_PREFIX = 'Cannot evaluate line';

/**
 * ライブラリが自分のために表へ入れる名前（現在位置、プラグマ、65816 用のレジスタ幅）。
 * このほかに、`$` を含む名前（`NAME$` は定義位置、`NAME$$seg` は区画名）も内部用。
 */
const INTERNAL_SYMBOLS: ReadonlySet<string> = new Set(['_PC', '__PRAGMAS', '__AX', '__MX']);

/** 16bit の値を並べる疑似命令。`DEFW` / `.DW` / `.WORD` も、ライブラリがこの名前にそろえる。 */
const WORD_DIRECTIVE = 'DW';

/** 配置アドレスを変える疑似命令。`ORG` も、ライブラリがこの名前にそろえる。 */
const ORIGIN_DIRECTIVE = '.ORG';

/**
 * ライブラリが被演算子の `DUP` を展開する書き方。
 * `paramstring` の文字・文字列の定数と `{…}` は記号に置き換えてあり、括弧を含まないので、当たるのは
 * それらの外だけ。ライブラリは、当たると被演算子の全体を `n` 回の繰り返しに置き換える（`paramstring` は
 * 置き換える前のまま残る）。
 *
 * ライブラリの `parseLine.js` の式は `/([0-9]+)\s*DUP\s*\((.*)\)/i` で、回数を取り出すために数字を `[0-9]+` と書く。
 * ここでは当たるかどうか（`test`）だけを見るので、数字は 1 桁にする。当たる文はライブラリの式と同じ（当たる所の
 * 最後の数字から当たる）で、何千桁もの数字があっても、時間が桁数の 2 乗で伸びない（S2a-12 (r)）。
 */
const DUP_PATTERN = /[0-9]\s*DUP\s*\(.*\)/i;

/** `DUP` を被演算子の全体に書いてよい疑似命令。`DEFB` / `.BYTE` / `.DB`、`DEFW` / `.DW` / `.WORD` も、ライブラリがこの名前にそろえる。 */
const DUP_DIRECTIVES: ReadonlySet<string> = new Set(['DB', 'DW']);

/** 被演算子の全体を `n DUP (…)` と書いたときの先頭（`n DUP (`）。 */
const WHOLE_DUP_HEAD = /^\s*[0-9]+\s*DUP\s*\(/i;

/** `DUP` の誤り。ライブラリが正しく展開するのは、この書き方だけ。 */
const DUP_MESSAGE = 'DUP is supported only as the entire operand list of DB or DW';

/**
 * 被演算子の文（`paramstring`）を、`DUP` を見たときの文から書き換える疑似命令。ライブラリは、`.ERROR` の文だけ、
 * 記号に置き換えた文字・文字列の定数を元に戻す（`.ERROR "1 DUP (2)"` の `DUP` は、ライブラリが展開しない）。
 */
const ERROR_DIRECTIVE = '.ERROR';

/**
 * `.PRAGMA FLOAT` があれば、式の値を小数のまま使う疑似命令（浮動小数点のデータと、名前の定義）。無ければ、式の値の
 * 小数を切り捨てる。`X := 1` は、ライブラリが `.SET` にそろえる。
 */
const FRACTION_DIRECTIVES: ReadonlySet<string> = new Set(['DF', 'DFF', 'DFZXS', 'EQU', '=', '.SET']);

/**
 * ライブラリが被演算子を式として読む疑似命令（別名は、ライブラリがそろえた後の名前）と、読む被演算子の数。後ろに余分な
 * ものがあっても、ライブラリは読まない。名前・文・ファイルを書くもの（`.PRAGMA`・`.BLOCK`・`.INCLUDE` など）は、数に
 * 見える名前があるので入れない。`.IF`・`.IFN` は、`conditions.ts` で書き換えるので、別に見る。
 */
const EXPRESSION_DIRECTIVES: ReadonlyMap<string, number> = new Map([
  ...['DB', WORD_DIRECTIVE, 'DD', 'DF', 'DFF', 'DFZXS', '.CSTR', '.PSTR', '.ISTR', 'FCB', 'FDB'].map((name) => [name, Infinity] as const),
  ...['DS', 'RMB', 'FILL'].map((name) => [name, 2] as const),
  ...['EQU', '=', '.SET', ORIGIN_DIRECTIVE, '.ENT', '.PHASE', 'ALIGN', 'BSZ', 'ZMB', 'SETDP', '.BINFROM', '.BINTO'].map((name) => [name, 1] as const),
]);

/** 条件の値が決まるまでに、アセンブルを繰り返す回数の上限。ふつうは 1 回、条件の名前が後ろで定義されていれば 2 回。 */
const MAX_CONDITION_ROUNDS = 64;

/**
 * ソースの名前（`__5`）が、ライブラリが `.BLOCK` の行番号から作る名前とぶつかったときに、前に置く空の行の数の上限。
 * 1、2、4 … と増やして、ぶつからない行番号を探す。
 */
const MAX_PADDING = 1_024;

/** 条件の値が決まらない（条件が、その条件で組み立てる行の長さで変わる）。 */
const UNSETTLED_MESSAGE = 'The condition cannot be resolved: its value depends on the lines it controls';

/** 条件の値が、繰り返しの上限までに決まらない。 */
const TOO_MANY_ROUNDS_MESSAGE = 'The condition cannot be resolved: it depends on too many other conditions. Define its names before it';

/** 条件の行を書き換えられなかった。 */
const UNREAD_CONDITION_MESSAGE = 'IF, IFN, IFDEF, IFNDEF, ELSE and ENDIF cannot be written through a macro argument';

/** 番地を決めたときの行の長さと、出力したバイト数が違う。 */
const UNSETTLED_SIZE_MESSAGE = 'The size of this line cannot be resolved: a name in it does not have its final value when addresses are assigned. Define the name earlier, or write NAME+0';

/** 行の長さが整数でない（`.PRAGMA FLOAT` のときの `DS 3/2`）。 */
const FRACTIONAL_SIZE_MESSAGE = 'The size of this line is not an integer';

/** ライブラリの文のうち、行番号が入るもの。 */
const LINE_IN_MESSAGE = /^((?:Redefine label|ENDM without MACRO|Bad macro name|Macro (?:\S+ )?redefinition|No file name given|Cannot evaluate)\b.*?\bline |MACRO \*REPT)(\d+)/;

/** ライブラリの CPU のうち、使う部分。`parseOpcode` の後ろの 2 つは、名前の表と、式の評価器（`Parser`）。 */
interface Asm80Cpu {
  readonly cpu: string;
  parseOpcode(statement: unknown, variables?: unknown, parser?: unknown, ...rest: unknown[]): unknown;
}

/** ライブラリに渡すソース。条件の行があれば、書き換えてある（`conditions.ts`）。 */
interface PreparedSource {
  readonly text: string;
  /** 目印の行番号を決めた後で、前に足した空行の数。 */
  readonly offset: number;
  /** 渡したソースの行番号から、元のソースの行番号へ。 */
  toSourceLine(line: number | undefined): number | undefined;
  /** 書き換えたときの目印。条件の行が無ければ undefined。 */
  readonly marks: Marks | undefined;
}

/** 前に行を足す。`header` の行は、どれも改行で終わる。 */
function prepend(header: string, { text, marks, toSourceLine, offset }: PreparedSource): PreparedSource {
  const count = header.split('\n').length - 1;
  return { text: header + text, marks, offset: offset + count, toSourceLine: (line) => toSourceLine(line === undefined ? undefined : line - count) };
}

/** 目印の行を足す。ライブラリがその行を CPU に渡すので、名前の表を見られる。 */
function addMark(source: string, prepared: PreparedSource): PreparedSource {
  const marks = new Marks(source);
  // マクロを呼ぶと、その行が CPU に渡るので、%%M を展開するソースには目印を足さない。
  marks.allow(1, 'start');
  return { ...prepend(` ${marks.nameOf('start')}\n`, { ...prepared, marks }), offset: 0 };
}

/**
 * 見つけた `DUP` の誤り。命令の行は、ライブラリが何度も `parseOpcode` に渡す（読んだ後も、1 パス目（`pass1`）の
 * 繰り返しで。今の版では 1 行につき 5 回。`.IF` で飛ばす行は、`pass1` が飛ばすので、最初に読む 1 回だけ）ので、
 * 同じ誤りを何度も見る。行番号は貯めず、見つけたかと、いちばん小さい行番号だけを覚える（`.REPT 30000` の本体の
 * 誤りでも、覚えるものは増えない）。
 */
interface DupFinding {
  found: boolean;
  line: number | undefined;
}

/** ビット番号を取る命令。ライブラリは、ビット番号を 10 進の数字としてだけ読み、0〜7 かを確かめない。 */
const BIT_INSTRUCTIONS: ReadonlySet<string> = new Set(['BIT', 'SET', 'RES']);

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null;
}

/** ライブラリの「行」のオブジェクト（`numline` を持つ）から、行番号を取り出す。 */
function lineOf(value: unknown): number | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const line = value['numline'];
  return typeof line === 'number' && Number.isInteger(line) && line >= 1 ? line : undefined;
}

function describeThrown(thrown: unknown): string {
  if (thrown instanceof Error) {
    return `${thrown.name}: ${thrown.message}`;
  }
  if (typeof thrown === 'string') {
    return thrown;
  }
  return 'unknown error';
}

function unexpectedOutput(detail: string, line?: number): AssembleResult {
  return { ok: false, errors: [{ line, message: `Unexpected assembler output: ${detail}` }] };
}

/**
 * `.INCLUDE` / `.INCBIN` のためにライブラリが呼ぶファイルの読み出し。
 *
 * Phase 2 ではファイルを扱わないので、必ず失敗させる。投げるのは Error ではなく、
 * ライブラリが自分のエラーとして扱える形（`{ msg, s }`）のオブジェクト。
 */
function createFileSystem(requestedFiles: string[]): Asm80FileSystem {
  return {
    readFile(name: string): Promise<string> {
      requestedFiles.push(String(name));
      return Promise.reject({
        msg: `File inclusion is not supported (INCLUDE / INCBIN): ${String(name)}`,
        s: 'Unsupported',
      });
    },
  };
}

/**
 * ソースの中で、そのファイルを取り込もうとしている最初の行（1 始まり）。
 *
 * コメント（`;` より後ろ）は見ない。コメントに同じ書き方があっても、その行を指さないようにする。
 * 見つからなければ undefined（「行不明」として表示される）。
 */
function findInclusionLine(source: string, fileName: string): number | undefined {
  const index = source.split('\n').findIndex((line) => {
    const statement = line.split(';', 1)[0] ?? '';
    return /\.inc(lude|bin)\b/i.test(statement) && statement.includes(fileName);
  });
  return index === -1 ? undefined : index + 1;
}

/**
 * 誤りを集めるモード（`relaxed`）でもう一度アセンブルし、最初の誤りを返す（行番号は、渡したソースのもの）。`cpu` は、
 * 通常のモードで使ったのと同じ Z80 の CPU（条件のほかは包まない。ここでは `DUP` を見ない）。
 *
 * 通常のモードは、2 パス目の一部の誤り（届かない相対ジャンプ、範囲外のインデックス変位）で
 * 本当の理由と行番号を失い、汎用のメッセージと最後の行の番号を返す。`relaxed` では
 * 理由と行番号が残るので、その場合に限ってこちらの結果を使う。
 *
 * `relaxed` はライブラリの文書に無く、ラベルの二重定義を見逃すなど通常のモードと結果が
 * 違う場合があるので、成功・失敗の判定には使わない。
 */
async function diagnoseRelaxed({ text, marks, offset }: PreparedSource, plan: ConditionPlan, cpu: Asm80Cpu): Promise<AssembleError | undefined> {
  let thrown: unknown;
  try {
    const journal = new NameJournal();
    const assembler = marks === undefined ? cpu : watchReading(cpu, { journal, tracker: new ConditionTracker(marks, journal, plan, offset) });
    await compile(text, createFileSystem([]), { assembler, relaxed: true }, SOURCE_NAME);
    return undefined;
  } catch (caught) {
    thrown = caught;
  }
  if (!isRecord(thrown) || !Array.isArray(thrown['errors'])) {
    return undefined;
  }
  for (const item of thrown['errors'] as unknown[]) {
    if (!isRecord(item) || typeof item['msg'] !== 'string') {
      continue;
    }
    const line = lineOf(item['wline']) ?? lineOf(item['s']);
    if (line !== undefined) {
      return { line, message: item['msg'] };
    }
  }
  return undefined;
}

/** ライブラリが投げたものを、1 件のエラーにそろえる。`source` は元のソース、`cpu` は通常のモードで使った Z80 の CPU。 */
async function diagnose(
  thrown: unknown,
  source: string,
  prepared: PreparedSource,
  plan: ConditionPlan,
  requestedFiles: readonly string[],
  cpu: Asm80Cpu,
): Promise<AssembleError> {
  const { line, message } = await describeError(thrown, source, prepared, plan, requestedFiles, cpu);
  const error = isRecord(thrown) && isRecord(thrown['error']) ? thrown['error'] : undefined;
  if (isRecord(error?.['s']) && error['s']['opcode'] === ERROR_DIRECTIVE) {
    return { line, message }; // `.ERROR` の文は、ソースに書いたもの
  }
  return {
    line,
    message: message.replace(LINE_IN_MESSAGE, (_, head: string, digits: string) => `${head}${prepared.toSourceLine(Number(digits)) ?? digits}`),
  };
}

async function describeError(
  thrown: unknown,
  source: string,
  prepared: PreparedSource,
  plan: ConditionPlan,
  requestedFiles: readonly string[],
  cpu: Asm80Cpu,
): Promise<AssembleError> {
  const error = isRecord(thrown) && isRecord(thrown['error']) ? thrown['error'] : undefined;
  if (error === undefined || typeof error['msg'] !== 'string') {
    return { line: undefined, message: `Assembler failed: ${describeThrown(thrown)}` };
  }
  const message = error['msg'];

  // `s` は誤りのあった行そのもの。`wline` は 1 パス目で最後に処理した行で、
  // 2 パス目の誤りでは無関係な行を指すので、`s` が行でないときにだけ使う。
  const statementLine = lineOf(error['s']);
  if (statementLine !== undefined) {
    return { line: prepared.toSourceLine(statementLine), message };
  }

  if (message.startsWith(GENERIC_MESSAGE_PREFIX)) {
    const precise = await diagnoseRelaxed(prepared, plan, cpu);
    if (precise !== undefined) {
      return { line: prepared.toSourceLine(precise.line), message: precise.message };
    }
  }

  const requestedFile = requestedFiles.at(-1);
  const line =
    prepared.toSourceLine(lineOf(error['wline'])) ??
    (requestedFile === undefined ? undefined : findInclusionLine(source, requestedFile));
  return { line, message };
}

/** ラベル・定数の表から、ライブラリの内部用の項目を除く。 */
function readSymbols(vars: unknown): Map<string, number> {
  const symbols = new Map<string, number>();
  if (!isRecord(vars)) {
    return symbols;
  }
  for (const [name, value] of Object.entries(vars)) {
    // `__` で始まる名前でも、内部用と決まっているもの以外は、ソースで定義したラベルとして残す。
    if (INTERNAL_SYMBOLS.has(name) || name.includes('$')) {
      continue;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      symbols.set(name, value);
    }
  }
  return symbols;
}

/**
 * `DW` の行の値を、1 バイトずつの値に直す。
 *
 * ライブラリは `DW` の 16bit の値を「下位 = 値 % 256、上位 = floor(値 / 256)」の順に返すので、
 * 負の値では下位が -255〜-1 になる（`DW -129` → `-129, -1`）。下位は 256 で割った余りなので、
 * 下位 8bit を取り出せば正しいバイトになる。16bit に収まるかどうかは上位（-128〜255）で決まり、
 * そちらは `buildProgram` が検査する（`DW -32769` → `-1, -129` はエラーのまま）。
 */
function normalizeWordValues(values: readonly number[]): number[] {
  return values.map((value, index) =>
    index % 2 === 0 && Number.isInteger(value) && value < 0 && value >= -0xFF
      ? value & 0xFF
      : value,
  );
}

/**
 * 命令の被演算子の括弧が釣り合っていないか。
 *
 * ライブラリは、閉じていない・余分な括弧のある命令を、誤りにせずに違うバイト列にすることがある
 * （`LD A,(IX+1` → `DD 7E`、`BIT 0,(HL` → `CB 3F`、`LD A,(HL` → バイトを出力しない）。
 * 被演算子は、ライブラリが分けた後のもの（`params`）を見る。コメントは取り除いてあり、
 * 文字・文字列の定数は `"…"` に書き直してある（`'('` → `"("`。中に `"` は書けない）ので、
 * 定数の中の括弧は数えない。`AF'` の `'` は定数の始まりではない。
 */
function hasUnbalancedParentheses(operand: string): boolean {
  let depth = 0;
  let inLiteral = false;
  for (const char of operand) {
    if (char === '"') {
      inLiteral = !inLiteral;
    } else if (inLiteral) {
      continue;
    } else if (char === '(') {
      depth++;
    } else if (char === ')') {
      depth--;
      if (depth < 0) {
        return true;
      }
    }
  }
  return depth !== 0;
}

/**
 * 被演算子の全体が `n DUP (…)` か（`(` に対応する `)` が最後にある。`DB 2 DUP ((1)+(2))` は全体で、
 * `DB 2 DUP (1)+(2)` は違う）。`paramstring` の定数と `{…}` は記号に置き換えてあるので、括弧はそれらの外だけ。
 */
function isWholeDup(paramstring: string): boolean {
  const head = WHOLE_DUP_HEAD.exec(paramstring);
  if (head === null) {
    return false;
  }
  let depth = 0;
  for (let at = head[0].length - 1; at < paramstring.length; at++) {
    const char = paramstring[at];
    if (char === '(') {
      depth++;
    } else if (char === ')' && --depth === 0) {
      return paramstring.slice(at + 1).trim() === '';
    }
  }
  return false;
}

/**
 * ライブラリが `DUP` を展開するのに、正しく展開しない行か。
 *
 * ライブラリは、被演算子に `n DUP (…)` があると、被演算子の全体を `n` 回の繰り返しに置き換える。ほかの値は
 * 黙って消える（`DB 5,2 DUP (3)` → `03 03`、`M1 7,1 DUP (2,A)` → 引数は `2,A`）。正しく展開されるのは、
 * `DB`・`DW` の被演算子の全体が `n DUP (…)` のときだけ。
 */
function misusesDup(opcode: string, paramstring: unknown): boolean {
  return (
    typeof paramstring === 'string' &&
    DUP_PATTERN.test(paramstring) &&
    !(DUP_DIRECTIVES.has(opcode.toUpperCase()) && isWholeDup(paramstring))
  );
}

/**
 * ライブラリの CPU の一覧（`asm.cpus`）から、使える Z80（名前が大文字・小文字を問わず `Z80` で、`parseOpcode` の
 * ある最初のもの）を探す。名前が同じでも `parseOpcode` の無いものは飛ばす。無ければ undefined。
 */
function findZ80(): Asm80Cpu | undefined {
  const cpus: unknown = isRecord(asm) ? asm['cpus'] : undefined;
  if (!Array.isArray(cpus)) {
    return undefined;
  }
  const found: unknown = (cpus as unknown[]).find(
    (cpu) =>
      isRecord(cpu) &&
      typeof cpu['cpu'] === 'string' &&
      cpu['cpu'].toUpperCase() === 'Z80' &&
      typeof cpu['parseOpcode'] === 'function',
  );
  return isRecord(found) ? (found as unknown as Asm80Cpu) : undefined;
}

/** ライブラリの式の評価器（`parseOpcode` に渡されるもの）。 */
function evaluatorOf(parser: unknown): Evaluate {
  return (expression, variables) => (parser as { evaluate: Evaluate }).evaluate(expression, variables);
}

/** 1 回のアセンブルで、ライブラリが行を読むその場で調べるもの。 */
interface Watcher {
  /** 名前の表への書き込みの記録。 */
  readonly journal: NameJournal;
  /** 条件の状態。条件の行が無ければ undefined。 */
  readonly tracker: ConditionTracker | undefined;
  /** 見つけた `DUP` の誤り。見なければ undefined。 */
  readonly dupFinding?: DupFinding;
}

/**
 * Z80 の CPU を包み、ライブラリが行を読むその場で、`DUP`・条件の行・名前の表を見る。それ以外は、そのまま本物の CPU に
 * 任せる。
 *
 * ライブラリは、知らない名前の行を読むとき（名前の表は空）と、番地を決めるために行を見るたび（名前の表に現在の番地
 * `_PC` がある）に、CPU の `parseOpcode` を呼ぶ。
 *
 * - `DUP`: ライブラリは、命令・マクロの呼び出し・コロンの無いラベルの行を読むたびに、命令を探すためにここを呼ぶ。マクロの
 *   表を探す前、コロンの無いラベルとして読み直す前で、渡す行には、`DUP` を置き換える前の被演算子の文（`paramstring`）が
 *   ある。マクロの引数を本体に入れた行、入れ子の呼び出し、`.IF` で飛ばす行も、同じく読む（マクロの引数の `DUP` は、展開した
 *   本体には残らない。コロンの無いラベルの行は、置き換えた後で `L: …` と読み直すので、出力からは見分けられない）。ここで
 *   当たった行の番号（ライブラリがその文を読んだ行）を覚える。データの行（`DB` など）はここを通らないので、出力の行で見る。
 * - 条件の行（`conditions.ts` で書き換えた目印の行）は `tracker` に渡す。番地を決めるときに null を返すと、ライブラリは、行を
 *   変えず、何も出力しない。
 * - 名前の表は、ここで初めて手に入る。後の書き込みは `journal` が記録する。
 */
function watchReading(cpu: Asm80Cpu, { journal, tracker, dupFinding }: Watcher): Asm80Cpu {
  return Object.create(cpu, {
    parseOpcode: {
      value: (statement: unknown, variables: unknown, parser: unknown, ...rest: unknown[]): unknown => {
        if (isRecord(statement)) {
          const opcode = typeof statement['opcode'] === 'string' ? statement['opcode'] : '';
          if (dupFinding !== undefined && misusesDup(opcode, statement['paramstring'])) {
            recordDup(dupFinding, lineOf(statement));
          }
          if (isRecord(variables)) {
            const evaluate = evaluatorOf(parser);
            if (Object.hasOwn(variables, '_PC')) {
              const options = rest[0];
              const xref = isRecord(options) ? options['xref'] : undefined;
              journal.watch(variables, evaluate, isRecord(xref) ? xref : undefined);
              if (tracker?.visit(statement, variables, evaluate) === true) {
                return null;
              }
            } else {
              const row = tracker?.read(statement, evaluate);
              if (row !== undefined) {
                return row;
              }
            }
          }
        }
        const result = cpu.parseOpcode(statement, variables, parser, ...rest);
        if (isRecord(result)) {
          journal.watchReaders(result['lens']);
        }
        return result;
      },
    },
  }) as Asm80Cpu;
}

/** `DUP` の誤りを 1 つ覚える。行番号は、いちばん小さいものを残す（行番号が無ければ、見つけたことだけ）。 */
function recordDup(finding: DupFinding, line: number | undefined): void {
  finding.found = true;
  if (line !== undefined && (finding.line === undefined || line < finding.line)) {
    finding.line = line;
  }
}

/** `BIT` / `SET` / `RES` のビット番号として、ライブラリが正しく読める書き方（10 進の 0〜7）か。 */
function isBitNumber(operand: string | undefined): boolean {
  return operand !== undefined && /^\s*[0-9]+\s*$/.test(operand) && parseInt(operand, 10) <= 7;
}

/** `params` を文字列の配列として読む。穴（`[, 'A']`）も文字列でないものとして扱う。形が違えば undefined。 */
function readOperands(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const operands = Array.from(value as unknown[]);
  return operands.every((operand): operand is string => typeof operand === 'string')
    ? operands
    : undefined;
}

/**
 * 命令の行を、ライブラリが誤りにしなかった書き方で受け付けない理由。受け付けるなら undefined。
 * バイト列そのものを命令の表で見比べるのは、この後（`checkInstruction`）。
 *
 * （`DUP` は、この前に、命令でない行と合わせて断る。`readCompileResult`。）
 *
 * - 被演算子の括弧が釣り合っていない（`hasUnbalancedParentheses`）
 * - `BIT` / `SET` / `RES` のビット番号が 10 進の 0〜7 でない（`BIT 0x07,A` → `BIT 0,A`、
 *   `BIT 8,A` → `RES 0,A`、名前で書くと `NOP`）
 * - バイト列が無い（`LD A,()`、`LD A,(1)+2` など。ライブラリが場所だけ取って何も出力しない）
 */
function rejectInstruction(mnemonic: string, operands: readonly string[], values: unknown): string | undefined {
  if (operands.some(hasUnbalancedParentheses)) {
    return 'Unmatched parentheses in the operands';
  }
  if (BIT_INSTRUCTIONS.has(mnemonic.toUpperCase()) && !isBitNumber(operands[0])) {
    return 'Bit number must be a decimal number 0-7';
  }
  if (!Array.isArray(values) || values.length === 0) {
    return 'Unexpected assembler output: an instruction emitted no bytes';
  }
  return undefined;
}

/** ライブラリが小数を切り捨てずに計算する指定（`.PRAGMA FLOAT`。丸める `ROUNDFLOAT` が無いとき）があるか。 */
function keepsFractions(vars: unknown): boolean {
  const pragmas = isRecord(vars) ? vars['__PRAGMAS'] : undefined;
  return Array.isArray(pragmas) && pragmas.includes('FLOAT') && !pragmas.includes('ROUNDFLOAT');
}

/** 被演算子を確かめるときの、行のこと。 */
interface OperandContext {
  /** その行から見える名前か（大文字）。 */
  isDefined(name: string): boolean;
  /** 小数を受け付けるか。 */
  readonly allowFraction?: boolean;
}

/**
 * 被演算子に、ライブラリが誤りにせずに別の値に読む書き方があれば、その理由。
 *
 * - 書き方の悪い数（`0b1010` → 0）
 * - `<`・`>`（下位・上位のバイト）の後ろの、定義の無い名前（`LD A,<X` → 0、`DB <X` → 何も出力しない）。数を書いたものも、
 *   名前として読まれる（`<0x1234`）
 */
function rejectOperands(operands: readonly string[], context: OperandContext): string | undefined {
  const { allowFraction = false } = context;
  const isDefined = (name: string): boolean => context.isDefined(name);
  for (const operand of operands) {
    const text = findUnsupportedNumber(operand, allowFraction);
    if (text !== undefined) {
      return describeUnsupportedNumber(text, isDefined(text.toUpperCase()));
    }
    const undefinedName = findByteNames(operand).find((name) => !isDefined(name.slice(1).toUpperCase()));
    if (undefinedName !== undefined) {
      return describeUndefinedByteName(undefinedName);
    }
  }
  return undefined;
}

/** `.REPT` の回数の中の名前。プリプロセッサが読むので、ソースの名前はどれも使えない。 */
const REPEAT_COUNT_CONTEXT: OperandContext = { isDefined: () => false };

/**
 * `.REPT` の回数の式を、対になる `.ENDM` の行番号ごとに返す。
 *
 * 回数はプリプロセッサが読み、出力の行には残らないので、ソースの行で見る。見分け方は、ライブラリの `utils.js`（`norm`）と
 * `preprocessor.js` と同じ: `&lt;`・`&gt;` を 1 つずつ `<`・`>` に戻し、`;` で始まらない行の、最初の `.` で始まる語を取る
 * （行の途中の `;` は見ない）。
 */
function findRepeatCounts(source: string): Map<number, { readonly line: number; readonly count: string }> {
  const counts = new Map<number, { readonly line: number; readonly count: string }>();
  let open: { readonly line: number; readonly count: string } | undefined;
  for (const [index, text] of source.split('\n').entries()) {
    const decoded = text.replace('&lt;', '<').replace('&gt;', '>');
    const match = /^\s*;/.test(decoded) ? null : /(\.\S+)(.*)/.exec(decoded);
    const directive = match?.[1]?.toUpperCase();
    if (directive === '.REPT') {
      open = { line: index + 1, count: match![2]!.split(/[;,]/, 1)[0]!.trim() };
    } else if (directive === '.ENDM' && open !== undefined) {
      counts.set(index + 1, open);
      open = undefined;
    }
  }
  return counts;
}

/** `buildProgram` が 1 バイトとして受け付ける値か（-128〜255 の整数）。 */
function isByteValue(value: number): boolean {
  return Number.isInteger(value) && value >= -128 && value <= 0xFF;
}

/**
 * ライブラリの結果を確かめ、プログラムを組み立てる。
 *
 * `dupFinding` は、ライブラリが行を読むその場で見つけた `DUP` の誤り（`watchReading`）。`DUP` の行では、ライブラリの
 * 出力そのもの（どの値が消えたか、どの引数が渡ったか）が信用できないので、出力の行で見つけたものと合わせて、
 * ほかの誤りより先に返す（行番号のいちばん小さい行。どれにも行番号が無ければ、行不明）。
 */
function readCompileResult(
  result: unknown,
  source: string,
  { toSourceLine }: PreparedSource,
  dupFinding: Readonly<DupFinding>,
  names: NameTable,
  repeatCounts: ReturnType<typeof findRepeatCounts>,
  comparison: readonly unknown[] | undefined,
  tracker: ConditionTracker | undefined,
): AssembleResult {
  if (!isRecord(result) || !Array.isArray(result['dump'])) {
    return unexpectedOutput('no dump');
  }

  const rows = result['dump'] as unknown[];
  const sourceLineOf = (row: unknown): number | undefined => toSourceLine(lineOf(row));
  // データの行（`DB`・`DW`・`DS`・`ORG`・`EQU` など）は `parseOpcode` を通らないので、出力の行の `paramstring`
  // （`DUP` を置き換える前の文が残る）で見る。マクロの引数を入れた本体の行と、`.IF` で飛ばす行も。
  const finding: DupFinding = { found: dupFinding.found, line: toSourceLine(dupFinding.line) };
  for (const row of rows) {
    if (!isRecord(row)) {
      continue;
    }
    const opcode = typeof row['opcode'] === 'string' ? row['opcode'] : '';
    if (opcode !== ERROR_DIRECTIVE && misusesDup(opcode, row['paramstring'])) {
      recordDup(finding, sourceLineOf(row));
    }
  }
  if (finding.found) {
    return { ok: false, errors: [{ line: finding.line, message: DUP_MESSAGE }] };
  }

  // 条件の行を書き換えられなかったときは、どの行を飛ばしたかも、名前の値も、信用できない。
  const unread = rows.find((row) => isRecord(row) && isUnreadCondition(row));
  if (unread !== undefined) {
    return { ok: false, errors: [{ line: sourceLineOf(unread), message: UNREAD_CONDITION_MESSAGE }] };
  }
  if (tracker?.unmatched !== undefined) {
    const { line, message } = tracker.unmatched;
    return { ok: false, errors: [{ line: toSourceLine(lineOf({ numline: line })), message }] };
  }
  if (names.reserved !== undefined) {
    const { index, message } = names.reserved;
    return { ok: false, errors: [{ line: sourceLineOf(rows[index]), message }] };
  }
  if (names.hasDefinitions && !names.isConsistent(rows)) {
    return unexpectedOutput('the values of names could not be followed');
  }

  const lines: (EmittedLine | OriginLine | RejectedLine)[] = [];
  const symbols = readSymbols(result['vars']);
  const fractions = keepsFractions(result['vars']);
  /** 行の名前の誤り。直すのが別の行（名前の定義）なら、その行の誤りにする。 */
  const findNameError = (index: number, opcode: string, operands?: readonly string[]): RejectedLine | undefined => {
    const problem = names.findProblem(index, opcode, operands);
    return problem && { line: sourceLineOf(rows[problem.index]), error: problem.message };
  };
  let entryLine: number | undefined;
  for (const [index, row] of rows.entries()) {
    if (!isRecord(row)) {
      return unexpectedOutput('a dump row is not an object');
    }
    const line = sourceLineOf(row);
    const mnemonic = typeof row['opcode'] === 'string' ? row['opcode'] : '';
    // FCC など、式を計算しない行でも、文字列が変わるとバイト列や長さが変わる。
    const conditionRow = isConditionRow(row);
    if (comparison !== undefined && (conditionRow ? isActiveCondition(row) : row['ifskip'] !== true)) {
      const other = comparison[index];
      const params = isRecord(other) ? readOperands(other['params']) : undefined;
      if (readOperands(row['params'])?.some((operand, i) => operand !== params?.[i] && changesMacroString(operand, params?.[i] ?? ''))) {
        lines.push({ line, error: 'Added lines can change %%M in a string: pass a fixed string as a macro argument instead' });
        continue;
      }
    }
    const context: OperandContext = {
      isDefined: (name) => names.isDefined(name, index),
      allowFraction: fractions && FRACTION_DIRECTIVES.has(mnemonic),
    };
    if (conditionRow) {
      const condition = isEvaluatedCondition(row) ? (readOperands(row['params']) ?? []).slice(0, 1) : [];
      const error = rejectOperands(condition, context);
      const rejected = error === undefined ? findNameError(index, mnemonic, condition) : { line, error };
      if (rejected !== undefined) {
        lines.push(rejected);
      }
      continue;
    }
    // 条件付きアセンブル（.IF）で飛ばした行にも、バイト列が付いている。
    const skipped = row['ifskip'] === true;
    // `.REPT` を展開した行は、どれも `.ENDM` の行番号で返る。その最初の行のところで、回数の数を確かめる。
    const repeat = line === undefined ? undefined : repeatCounts.get(line);
    if (repeat !== undefined) {
      repeatCounts.delete(line!);
      const error = skipped ? undefined : rejectOperands([repeat.count], REPEAT_COUNT_CONTEXT);
      if (error !== undefined) {
        lines.push({ line: repeat.line, error });
      }
    }
    if (skipped) {
      continue;
    }
    if (mnemonic === '.ENT') {
      entryLine = line;
    }
    const operandCount = EXPRESSION_DIRECTIVES.get(mnemonic);
    if (operandCount !== undefined) {
      const params = readOperands(row['params']) ?? [];
      // DS と RMB は、ちょうど 2 個のときだけ埋める値を読む。FILL はいつも 2 個。
      const count = (mnemonic === 'DS' || mnemonic === 'RMB') && params.length !== 2 ? 1 : operandCount;
      const expressions = params.slice(0, count);
      const error = rejectOperands(expressions, context);
      const rejected = error === undefined ? findNameError(index, mnemonic, expressions) : { line, error };
      if (rejected !== undefined) {
        lines.push(rejected);
        continue;
      }
    }
    const address = row['addr'];
    // `ORG` の行はバイトを出力しないが、指定したアドレスを持っている。後ろの `ORG` で
    // 範囲内へ戻した場合も、範囲外の指定を見逃さないよう、指定そのものを検査に回す。
    if (mnemonic === ORIGIN_DIRECTIVE && typeof address === 'number') {
      lines.push({ line, origin: address });
      continue;
    }

    // `lens` が出力するバイト列。DS（領域の確保）などバイトを出力しない行には無い。
    const values = row['lens'];

    // 命令の行は、ライブラリが黙って誤ったバイト列にした（または消した）書き方を、その行の誤りにする。
    // ほかの誤りとソースの順で比べるので、すぐには返さず `buildProgram` に渡す。
    let operands: string[] | undefined;
    if (isZ80Mnemonic(mnemonic)) {
      operands = readOperands(row['params']);
      if (operands === undefined) {
        return unexpectedOutput('an instruction has no operand list', line);
      }
      // 被演算子を書いた命令の行には、分ける前の被演算子（`DUP` を見る）がある。被演算子の無い命令には無い。
      if (operands.length > 0 && typeof row['paramstring'] !== 'string') {
        return unexpectedOutput('an instruction has no operand text', line);
      }
      const error = rejectInstruction(mnemonic, operands, values) ?? rejectOperands(operands, context);
      const rejected = error === undefined ? findNameError(index, mnemonic) : { line, error };
      if (rejected !== undefined) {
        lines.push(rejected);
        continue;
      }
    }
    // 番地を決めたときの行の長さ。後ろで定義した名前だけを書いた `DB`・`DW` は、0 バイトとみなされることがある（`.BLOCK` の
    // 中など）。出力が 0 バイトの行も見る（空の文字列になる名前）。`DS` の負の長さは、番地を戻す。
    const size = row['bytes'];
    if (typeof size === 'number' && !Number.isInteger(size)) {
      lines.push({ line, error: FRACTIONAL_SIZE_MESSAGE });
      continue;
    }
    if (typeof size === 'number' && Array.isArray(values) && values.length !== Math.max(size, 0)) {
      lines.push({ line, error: UNSETTLED_SIZE_MESSAGE });
      continue;
    }
    if (!Array.isArray(values) || values.length === 0) {
      continue;
    }
    // バイト列を出すデータの行も、被演算子があれば、分ける前の被演算子（`DUP` を見る）がある。
    const params = row['params'];
    if (operands === undefined && Array.isArray(params) && params.length > 0 && typeof row['paramstring'] !== 'string') {
      return unexpectedOutput('a data line has no operand text', line);
    }
    if (line === undefined) {
      return unexpectedOutput('a line that emits bytes has no line number');
    }
    if (typeof address !== 'number') {
      return unexpectedOutput('a line that emits bytes has no address', line);
    }
    // 穴（`[0x3E, , 0x01]`）も、数でないものとして扱う。
    const bytes = Array.from(values as unknown[]);
    if (!bytes.every((value): value is number => typeof value === 'number')) {
      return unexpectedOutput('unresolved value', line);
    }
    // 命令は、CPU の命令の表で読み直して、ソースと見比べる。1 バイトに収まらない値のある行は、
    // `buildProgram` が「Value out of range」にするので、見比べない。
    if (operands !== undefined && bytes.every(isByteValue)) {
      const error = checkInstruction(mnemonic, operands, bytes, address);
      if (error !== undefined) {
        lines.push({ line, error });
        continue;
      }
    }
    lines.push({
      line,
      address,
      values: mnemonic === WORD_DIRECTIVE ? normalizeWordValues(bytes) : bytes,
      mnemonic,
    });
  }

  const problem = names.findSymbolProblem(symbols);
  if (problem !== undefined) {
    lines.push({ line: sourceLineOf(rows[problem.index]), error: problem.message });
  }

  // `.ENT` の値。指定が無ければ null。
  const options = result['opts'];
  const entry = isRecord(options) ? options['ENT'] : undefined;
  if (entry !== undefined && entry !== null && typeof entry !== 'number') {
    return unexpectedOutput('entry address is not a number', entryLine);
  }

  return buildProgram({
    lines,
    entry: entry ?? undefined,
    entryLine,
    symbols,
  });
}

/**
 * アセンブルが失敗したときに、最後の番地と名前での条件の値を調べる。
 *
 * 条件の名前が後ろで定義されていると、値が決まる前に組み立てた側の誤りで、アセンブルが止まることがある（最後には
 * 飛ばす行でも）。誤りがあっても先へ進むモード（`relaxed`）で、計算できるところまで計算する。
 */
async function retrace({ text, marks, offset }: PreparedSource, plan: ConditionPlan, cpu: Asm80Cpu): Promise<Pick<Attempt, 'collision' | 'tracker'>> {
  if (marks === undefined) {
    return { collision: undefined, tracker: undefined };
  }
  const journal = new NameJournal();
  const tracker = new ConditionTracker(marks, journal, plan, offset);
  try {
    await compile(text, createFileSystem([]), { assembler: watchReading(cpu, { journal, tracker }), relaxed: true }, SOURCE_NAME);
  } catch {
    // 誤りがあれば、最後に投げる。
  }
  return { collision: journal.collision, tracker };
}

/** ソースの名前（`__5`）が、ライブラリが `.BLOCK` の行番号から作る名前と同じ。その `.BLOCK` の行の誤りにする。 */
function rejectCollision(name: string, { toSourceLine }: PreparedSource): AssembleResult {
  const line = toSourceLine(Number(/\d+$/.exec(name)?.[0]));
  return { ok: false, errors: [{ line, message: `The assembler uses the name ${name} for this .BLOCK: rename your ${name}` }] };
}

/**
 * 行を前に足したときだけ、文字列の中の M_12S12 などが、呼び出しの位置で変わるかを調べる。
 * 同じ文字が引数やコメントにあっても見分けられるよう、空行をもう 1 行足し、同じ位置の文字列を比べる。
 */
async function compareMacroStrings(
  rows: readonly unknown[], prepared: PreparedSource, plan: ConditionPlan, cpu: Asm80Cpu,
): Promise<readonly unknown[] | undefined> {
  const needsComparison = rows.some((row) => isRecord(row) && row['ifskip'] !== true &&
    readOperands(row['params'])?.some((operand) => macroStrings(operand).length > 0));
  if (!needsComparison) {
    return undefined;
  }
  const { text, marks, offset } = prepend('\n', prepared);
  const journal = new NameJournal();
  const tracker = marks === undefined ? undefined : new ConditionTracker(marks, journal, plan, offset);
  try {
    const result = await compile(text, createFileSystem([]), { assembler: watchReading(cpu, { journal, tracker }) }, SOURCE_NAME);
    if (isRecord(result) && Array.isArray(result['dump']) && result['dump'].length === rows.length) {
      return result['dump'];
    }
  } catch {
    // 空行で内部名がぶつかることもある。比べられなければ、番号を含む文字列は通さない。
  }
  return [];
}

/** 1 回のアセンブルの結果。 */
interface Attempt {
  /** この回に実際に渡したソース。誤りの行番号を戻すために使う。 */
  readonly prepared: PreparedSource;
  /** ソースの名前とぶつかった、ライブラリの `.BLOCK` の名前（`__5`）。あれば、名前の値も条件の値も信用できない。 */
  readonly collision: string | undefined;
  /** 最後の番地と名前で計算した、条件の値を持つもの。条件の行が無ければ undefined。 */
  readonly tracker: ConditionTracker | undefined;
  /** 名前がぶつからず、条件の値が決まったときに、結果を作る。 */
  finish(): AssembleResult | Promise<AssembleResult>;
}

/** 条件の値の案 `plan` で、1 回アセンブルする。`source` は元のソース。 */
async function attempt(source: string, prepared: PreparedSource, plan: ConditionPlan, z80: Asm80Cpu): Promise<Attempt> {
  const { text, marks, offset } = prepared;
  /** CPU に渡る行（命令・データ・ラベルだけの行）が 1 つも無く、名前の表を見ていないとき、目印の行を足してやり直す。 */
  const retry = (): Promise<Attempt> => attempt(source, addMark(source, prepared), plan, z80);
  const requestedFiles: string[] = [];
  const dupFinding: DupFinding = { found: false, line: undefined };
  const journal = new NameJournal();
  const tracker = marks === undefined ? undefined : new ConditionTracker(marks, journal, plan, offset);
  const assembler = watchReading(z80, { journal, tracker, dupFinding });
  let result: unknown;
  try {
    result = await compile(text, createFileSystem(requestedFiles), { assembler }, SOURCE_NAME);
  } catch (thrown) {
    if (!journal.isWatching && marks === undefined && source.includes('__')) {
      return retry(); // ソースの名前（`__5`）が `.BLOCK` の名前とぶつかって、止まったのかもしれない
    }
    const traced = await retrace(prepared, plan, z80);
    // @ のあるラベルは、同名の配列があると、書き込む前に再定義で止まる。
    const error = isRecord(thrown) ? thrown['error'] : undefined;
    const row = isRecord(error) && String(error['msg']).startsWith('Redefine label ') ? error['s'] : undefined;
    const name = isRecord(row) && row['beGlobal'] === true ? String(row['label']) : '';
    const unmatched = tracker?.unmatched;
    return {
      prepared,
      collision: journal.collision ?? (journal.usesBlockName(name) ? name : traced.collision),
      tracker: traced.tracker,
      finish: async () => {
        const error = unmatched === undefined
          ? await diagnose(thrown, source, prepared, plan, requestedFiles, z80)
          : { line: prepared.toSourceLine(lineOf({ numline: unmatched.line })), message: unmatched.message };
        return { ok: false, errors: [error] };
      },
    };
  }
  const rows = isRecord(result) && Array.isArray(result['dump']) ? (result['dump'] as unknown[]) : [];
  const repeatCounts = findRepeatCounts(source);
  // .REPT の展開で消えた : は、元の行で確かめる。
  const original = /^\s*:/m.test(source) ? source.split('\n') : undefined;
  const names = new NameTable(rows, journal, (row) => {
    if (row['conditionLabel'] === true) {
      return isActiveCondition(row);
    }
    if (original === undefined || row['line'] !== ';rept unroll') {
      return false;
    }
    const line = prepared.toSourceLine(lineOf(row));
    if (line === undefined) {
      return false;
    }
    const at = repeatCounts.get(line)?.line;
    return at !== undefined && /^\s*:/.test(original[at - 1]!);
  });
  if (names.hasDefinitions && !journal.isWatching && marks === undefined) {
    return retry();
  }
  return {
    prepared, collision: journal.collision, tracker,
    finish: async () => {
      // 末尾に目印を足しただけなら、呼び出しの位置は変わらない。
      const comparison = text.startsWith(source) ? undefined : await compareMacroStrings(rows, prepared, plan, z80);
      return readCompileResult(result, source, prepared, dupFinding, names, repeatCounts, comparison, tracker);
    },
  };
}

/**
 * 引数で IF が DB や DF に変わることがある。該当するマクロだけ、本体の行の直前に印を置いてライブラリに展開させる。
 * 疑似命令なら CPU に来ない。未知の命令が 1 つでもあれば、対の IF と ENDIF を一緒に守る。
 * それ以外は元の行を渡す。引数で条件になったときは、出力の行で見つける。
 */
async function macroInstructions(source: string, { ambiguous, marks, macroNames }: RewrittenSource, cpu: Asm80Cpu): Promise<Set<number>> {
  const marker = marks.nameOf('start');
  const lines = [` ${marker}`]; // 展開が終わったら、最初の行で止める
  const candidates = new Map<number, number>();
  for (const [index, line] of source.split('\n').entries()) {
    const condition = ambiguous.get(index + 1);
    if (condition === undefined) {
      lines.push(line);
    } else {
      lines.push(` ${marker} ${condition.word}`);
      candidates.set(lines.length, index + 1);
      lines.push(condition.line);
    }
  }
  const leave = new Set<number>();
  const rewrite = new Set<number>();
  let pending: number | undefined;
  let expanded = false;
  const assembler = Object.create(cpu, {
    parseOpcode: {
      value: (row: UnknownRecord, vars: UnknownRecord, ...rest: unknown[]): unknown => {
        if (Object.hasOwn(vars, '_PC')) {
          expanded = true;
          throw { msg: 'End of macro expansion' };
        }
        const line = Number(row['numline']);
        const opcode = String(row['opcode']);
        const candidate = candidates.get(line);
        const mark = opcode === marker && (line === 1 || candidate !== undefined);
        const result = mark ? row : cpu.parseOpcode(row, vars, ...rest);
        if (pending !== undefined) {
          const original = candidates.get(pending)!;
          if (pending === line - 1 && result === null && !macroNames.has(opcode)) {
            rewrite.add(ambiguous.get(original)!.macro);
            pending = undefined;
            return row; // ほかのマクロも最後まで調べる。
          }
          leave.add(original);
        }
        // 引数 N に N を渡したときなど、元の条件名のままなら書き換えてよい。
        const params = row['params'];
        pending = mark && candidate !== undefined && Array.isArray(params) && params[0] !== ambiguous.get(candidate)?.word ? line : undefined;
        return result;
      },
    },
  }) as Asm80Cpu;
  try {
    await compile(lines.join('\n'), createFileSystem([]), { assembler }, SOURCE_NAME);
  } catch {
    // 展開の後は不要。ソースの誤りは、本番のアセンブルで知らせる。
  }
  if (!expanded) {
    return new Set(); // 引数不足など。条件名を守り、本番で元の誤りを知らせる。
  }
  if (pending !== undefined) {
    leave.add(candidates.get(pending)!);
  }
  // 別のマクロで正しく DF になった行まで、条件に戻さない。
  for (const line of leave) {
    if (rewrite.has(ambiguous.get(line)!.macro)) {
      leave.delete(line);
    }
  }
  return leave;
}

/**
 * `@asm80/core` を使うアセンブラ。
 *
 * - 改行は LF にそろえてから渡す（行番号は変わらない）。
 * - `compile` には、CPU の名前の代わりに、ライブラリの Z80 の CPU を包んだもの（`watchReading`）を渡す。誤りを集めるモードで調べ直すときも、同じ Z80 の CPU を使う（`DUP` は見ない）。
 * - エラーは 1 回に 1 件（ライブラリが最初の誤りで止まるため）。順序: ライブラリが投げた誤り →
 *   `DUP` を正しく展開しない行（行番号のいちばん小さいもの）→ ほかの誤り（出力の順で最初の 1 件）。
 * - ライブラリが誤りにせずに別の値に読む書き方の数（`0b1010` → 0、`12B` → 1）は、その行のエラーにする
 *   （`number-check.ts`）。
 * - 条件の行（`.IF` など）は、書き換えてから渡す（`conditions.ts`）。条件の名前が後ろで定義してあれば、値が決まるまで
 *   アセンブルを繰り返す。
 * - ソースの名前が、ライブラリが行番号から作る名前（`__5`）とぶつかれば、前に空の行を置いてやり直す。
 * - 名前が、使う行によって定義と違う値になるときは、その行のエラーにする（`name-check.ts`）。
 * - `.INCLUDE` / `.INCBIN` は使えない（エラーになる）。
 * - ライブラリが検査しない誤り（範囲外のアドレス、重なる出力、収まらない値）は
 *   `buildProgram` が見つける。`DW` の負の値は、その前に 1 バイトずつの値に直す。
 */
export function createAsm80Adapter(): AssemblerAdapter {
  return {
    name: 'asm80',

    async assemble(source: string): Promise<AssembleResult> {
      const normalized = source.replace(/\r\n?/g, '\n');
      const z80 = findZ80();
      if (z80 === undefined) {
        return unexpectedOutput('the library has no Z80 CPU');
      }
      let rewritten = rewriteConditions(normalized);
      if (rewritten !== undefined && rewritten.conflict === undefined && rewritten.ambiguous.size > 0) {
        const leave = await macroInstructions(normalized, rewritten, z80);
        if (leave.size > 0) {
          rewritten = rewriteConditions(normalized, leave);
        }
      }
      if (rewritten?.conflict !== undefined) {
        const { line, parameter } = rewritten.conflict;
        return { ok: false, errors: [{ line, message: `The macro parameter "${parameter}" cannot be used in a macro that contains .IF: rename it` }] };
      }
      const unshifted: PreparedSource = {
        offset: 0,
        text: rewritten?.text ?? normalized,
        marks: rewritten?.marks,
        toSourceLine: (line) => (line === undefined || rewritten === undefined ? line : rewritten.sourceLines[line]),
      };
      let padding = 0;
      let plan: ConditionPlan = [];
      const tried = new Set<string>();
      for (;;) {
        const { prepared, collision, tracker, finish } = await attempt(normalized, prepend('\n'.repeat(padding), unshifted), plan, z80);
        if (collision !== undefined) {
          if (padding >= MAX_PADDING) {
            return rejectCollision(collision, prepared);
          }
          padding = padding * 2 || 1;
          continue;
        }
        const unsettled = tracker?.unsettled();
        if (tracker === undefined || unsettled === undefined) {
          return finish();
        }
        tried.add(JSON.stringify(plan));
        plan = tracker.nextPlan();
        // 前に試した案に戻ったら、いくら繰り返しても決まらない。
        const isCircular = tried.has(JSON.stringify(plan));
        if (isCircular || tried.size === MAX_CONDITION_ROUNDS) {
          const line = prepared.toSourceLine(lineOf({ numline: unsettled.line }));
          return { ok: false, errors: [{ line, message: isCircular ? UNSETTLED_MESSAGE : TOO_MANY_ROUNDS_MESSAGE }] };
        }
      }
    },
  };
}
