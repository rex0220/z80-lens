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
import { checkInstruction } from './instruction-check';
import type { AssembleError, AssembleResult, AssemblerAdapter } from './types';
import { isZ80Mnemonic } from './z80-mnemonics';

const SOURCE_NAME = 'source.z80';

/** ライブラリが、本当の理由を失ったときに返す汎用のメッセージの先頭。 */
const GENERIC_MESSAGE_PREFIX = 'Cannot evaluate line';

/**
 * ライブラリが自分のために表へ入れる名前: 現在位置、プラグマ、65816 用のレジスタ幅。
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

/** ライブラリの CPU のうち、使う部分。 */
interface Asm80Cpu {
  readonly cpu: string;
  parseOpcode(statement: unknown, ...rest: unknown[]): unknown;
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
 * 誤りを集めるモード（`relaxed`）でもう一度アセンブルし、最初の誤りを返す。`cpu` は、通常のモードで使ったのと
 * 同じ Z80 の CPU（包まない。ここでは `DUP` を見ない）。
 *
 * 通常のモードは、2 パス目の一部の誤り（届かない相対ジャンプ、範囲外のインデックス変位）で
 * 本当の理由と行番号を失い、汎用のメッセージと最後の行の番号を返す。`relaxed` では
 * 理由と行番号が残るので、その場合に限ってこちらの結果を使う。
 *
 * `relaxed` はライブラリの文書に無く、ラベルの二重定義を見逃すなど通常のモードと結果が
 * 違う場合があるので、成功・失敗の判定には使わない。
 */
async function diagnoseRelaxed(source: string, cpu: Asm80Cpu): Promise<AssembleError | undefined> {
  let thrown: unknown;
  try {
    await compile(source, createFileSystem([]), { assembler: cpu, relaxed: true }, SOURCE_NAME);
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

/** ライブラリが投げたものを、1 件のエラーにそろえる。`cpu` は、通常のモードで使った Z80 の CPU。 */
async function diagnose(
  thrown: unknown,
  source: string,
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
    return { line: statementLine, message };
  }

  if (message.startsWith(GENERIC_MESSAGE_PREFIX)) {
    const precise = await diagnoseRelaxed(source, cpu);
    if (precise !== undefined) {
      return precise;
    }
  }

  const requestedFile = requestedFiles.at(-1);
  const line =
    lineOf(error['wline']) ??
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

/**
 * Z80 の CPU を包み、ライブラリが行を読むその場で `DUP` を見る。
 *
 * ライブラリは、命令・マクロの呼び出し・コロンの無いラベルの行を読むたびに、命令を探すために CPU の
 * `parseOpcode` を呼ぶ。マクロの表を探す前、コロンの無いラベルとして読み直す前で、渡す行には、`DUP` を
 * 置き換える前の被演算子の文（`paramstring`）がある。マクロの引数を本体に入れた行、入れ子の呼び出し、
 * `.IF` で飛ばす行も、同じく読む（マクロの引数の `DUP` は、展開した本体には残らない。コロンの無いラベルの行は、
 * 置き換えた後で `L: …` と読み直すので、出力からは見分けられない）。ここで当たった行の番号（ライブラリが
 * その文を読んだ行）を `finding` に覚える。データの行（`DB` など）は `parseOpcode` を通らないので、出力の行で見る。
 * それ以外は、そのまま本物の CPU に任せる。
 */
function watchDup(cpu: Asm80Cpu, finding: DupFinding): Asm80Cpu {
  return Object.create(cpu, {
    parseOpcode: {
      value: (statement: unknown, ...rest: unknown[]): unknown => {
        if (isRecord(statement)) {
          const opcode = typeof statement['opcode'] === 'string' ? statement['opcode'] : '';
          if (misusesDup(opcode, statement['paramstring'])) {
            recordDup(finding, lineOf(statement));
          }
        }
        return cpu.parseOpcode(statement, ...rest);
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

/** `buildProgram` が 1 バイトとして受け付ける値か（-128〜255 の整数）。 */
function isByteValue(value: number): boolean {
  return Number.isInteger(value) && value >= -128 && value <= 0xFF;
}

/**
 * ライブラリの結果を確かめ、プログラムを組み立てる。
 *
 * `dupFinding` は、ライブラリが行を読むその場で見つけた `DUP` の誤り（`watchDup`）。`DUP` の行では、ライブラリの
 * 出力そのもの（どの値が消えたか、どの引数が渡ったか）が信用できないので、出力の行で見つけたものと合わせて、
 * ほかの誤りより先に返す（行番号のいちばん小さい行。どれにも行番号が無ければ、行不明）。
 */
function readCompileResult(result: unknown, dupFinding: Readonly<DupFinding>): AssembleResult {
  if (!isRecord(result) || !Array.isArray(result['dump'])) {
    return unexpectedOutput('no dump');
  }

  const rows = result['dump'] as unknown[];
  // データの行（`DB`・`DW`・`DS`・`ORG`・`EQU`・`.IF` など）は `parseOpcode` を通らないので、出力の行の
  // `paramstring`（`DUP` を置き換える前の文が残る）で見る。マクロの引数を入れた本体の行と、`.IF` で飛ばす行も。
  const finding: DupFinding = { ...dupFinding };
  for (const row of rows) {
    if (!isRecord(row)) {
      continue;
    }
    const opcode = typeof row['opcode'] === 'string' ? row['opcode'] : '';
    if (opcode !== ERROR_DIRECTIVE && misusesDup(opcode, row['paramstring'])) {
      recordDup(finding, lineOf(row));
    }
  }
  if (finding.found) {
    return { ok: false, errors: [{ line: finding.line, message: DUP_MESSAGE }] };
  }

  const lines: (EmittedLine | OriginLine | RejectedLine)[] = [];
  let entryLine: number | undefined;
  for (const row of rows) {
    if (!isRecord(row)) {
      return unexpectedOutput('a dump row is not an object');
    }
    const line = lineOf(row);
    const mnemonic = typeof row['opcode'] === 'string' ? row['opcode'] : '';
    // 条件付きアセンブル（.IF）で飛ばした行にも、バイト列が付いている。
    if (row['ifskip'] === true) {
      continue;
    }
    if (mnemonic === '.ENT') {
      entryLine = line;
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
      const error = rejectInstruction(mnemonic, operands, values);
      if (error !== undefined) {
        lines.push({ line, error });
        continue;
      }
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
    symbols: readSymbols(result['vars']),
  });
}

/**
 * `@asm80/core` を使うアセンブラ。
 *
 * - 改行は LF にそろえてから渡す（行番号は変わらない）。
 * - `compile` には、CPU の名前の代わりに、ライブラリの Z80 の CPU を包んだもの（`watchDup`）を渡す。誤りを
 *   集めるモードで理由を調べ直すときも、同じ Z80 の CPU（包まない）を使う。
 * - エラーは 1 回に 1 件（ライブラリが最初の誤りで止まるため）。順序: ライブラリが投げた誤り →
 *   `DUP` を正しく展開しない行（行番号のいちばん小さいもの）→ ほかの誤り（出力の順で最初の 1 件）。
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
      const requestedFiles: string[] = [];
      const dupFinding: DupFinding = { found: false, line: undefined };
      let result: unknown;
      try {
        result = await compile(
          normalized,
          createFileSystem(requestedFiles),
          { assembler: watchDup(z80, dupFinding) },
          SOURCE_NAME,
        );
      } catch (thrown) {
        return { ok: false, errors: [await diagnose(thrown, normalized, requestedFiles, z80)] };
      }
      return readCompileResult(result, dupFinding);
    },
  };
}
