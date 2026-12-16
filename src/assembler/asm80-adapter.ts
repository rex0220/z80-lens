/// <reference path="./asm80-core.d.ts" />
// @asm80/core を包むアダプタ。
//
// このライブラリを import してよいのは、このファイルだけ（tests/assembler/boundaries.test.ts が検査する）。
//
// ライブラリの出力は型が無く、文書に無いフィールドも使うので、形を実行時に確かめてから使う。
// 前提が崩れた場合（ライブラリの版が変わった場合など）は、黙って誤った結果を返さずに、
// 「Unexpected assembler output」のエラーにする。

import { compile } from '@asm80/core';
import type { Asm80FileSystem } from '@asm80/core';
import { buildProgram } from './program-builder';
import type { EmittedLine, OriginLine, RejectedLine } from './program-builder';
import { checkInstruction } from './instruction-check';
import type { AssembleError, AssembleResult, AssemblerAdapter } from './types';
import { isZ80Mnemonic } from './z80-mnemonics';

const CPU_NAME = 'z80';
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
 * ライブラリが被演算子の `DUP` を展開する書き方（ライブラリの `parseLine.js` と同じ式）。
 * `paramstring` の文字・文字列の定数は記号に置き換えてあり、括弧を含まないので、当たるのは定数の外だけ。
 */
const DUP_PATTERN = /[0-9]+\s*DUP\s*\(.*\)/i;

/**
 * マクロを展開するときに、ライブラリが呼び出しの行の前に置く行の `remark` の先頭。後ろに呼び出しの行
 * そのもの（コメントも含む）が続き、その後の行（`macro` にマクロの名前が入る）が展開した本体になる。
 */
const MACRO_UNROLL_PREFIX = '*Macro unroll:';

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
 * 誤りを集めるモード（`relaxed`）でもう一度アセンブルし、最初の誤りを返す。
 *
 * 通常のモードは、2 パス目の一部の誤り（届かない相対ジャンプ、範囲外のインデックス変位）で
 * 本当の理由と行番号を失い、汎用のメッセージと最後の行の番号を返す。`relaxed` では
 * 理由と行番号が残るので、その場合に限ってこちらの結果を使う。
 *
 * `relaxed` はライブラリの文書に無く、ラベルの二重定義を見逃すなど通常のモードと結果が
 * 違う場合があるので、成功・失敗の判定には使わない。
 */
async function diagnoseRelaxed(source: string): Promise<AssembleError | undefined> {
  let thrown: unknown;
  try {
    await compile(source, createFileSystem([]), { assembler: CPU_NAME, relaxed: true }, SOURCE_NAME);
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

/** ライブラリが投げたものを、1 件のエラーにそろえる。 */
async function diagnose(
  thrown: unknown,
  source: string,
  requestedFiles: readonly string[],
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
    const precise = await diagnoseRelaxed(source);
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
 * マクロの呼び出しの行に、ライブラリが展開する `DUP` があるか。
 *
 * ライブラリは、呼び出しの引数の `DUP` を、本体に渡す前に展開する（`M1 7,1 DUP (2,A)` → 引数は `2,A`）。
 * 展開した本体の行には `DUP` が残らないので、呼び出しの行を見る。ライブラリと同じく、文字・文字列の
 * 定数（`"…"`・`'…'`）の中と、`;` から後ろ（コメント）は見ない。
 */
function callHasDup(callLine: string): boolean {
  const statement = callLine.replace(/"(.*?)"/g, '0').replace(/'(.*?)'/g, '0').split(';', 1)[0] ?? '';
  return DUP_PATTERN.test(statement);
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
 * - その行を展開したマクロの呼び出しの引数に `DUP` がある（`callHasDup`）
 * - 被演算子に `DUP` がある（ライブラリが被演算子を丸ごと置き換え、`params` に残らない。
 *   `LD A,1 DUP (A,2)(` → `LD A,2`）
 * - 被演算子の括弧が釣り合っていない（`hasUnbalancedParentheses`）
 * - `BIT` / `SET` / `RES` のビット番号が 10 進の 0〜7 でない（`BIT 0x07,A` → `BIT 0,A`、
 *   `BIT 8,A` → `RES 0,A`、名前で書くと `NOP`）
 * - バイト列が無い（`LD A,()`、`LD A,(1)+2` など。ライブラリが場所だけ取って何も出力しない）
 */
function rejectInstruction(
  mnemonic: string,
  paramstring: unknown,
  operands: readonly string[],
  values: unknown,
  dupInMacroCall: boolean,
): string | undefined {
  if (dupInMacroCall) {
    return 'DUP is not supported in instruction operands (passed as a macro argument)';
  }
  if (typeof paramstring === 'string' && DUP_PATTERN.test(paramstring)) {
    return 'DUP is not supported in instruction operands';
  }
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

/** ライブラリの結果を確かめ、プログラムを組み立てる。 */
function readCompileResult(result: unknown): AssembleResult {
  if (!isRecord(result) || !Array.isArray(result['dump'])) {
    return unexpectedOutput('no dump');
  }

  const lines: (EmittedLine | OriginLine | RejectedLine)[] = [];
  let entryLine: number | undefined;
  // 今の行が、引数に `DUP` のあるマクロの呼び出しを展開したものか。
  let inDupMacroCall = false;
  for (const row of result['dump'] as unknown[]) {
    if (!isRecord(row)) {
      return unexpectedOutput('a dump row is not an object');
    }
    const remark = row['remark'];
    if (typeof remark === 'string' && remark.startsWith(MACRO_UNROLL_PREFIX)) {
      inDupMacroCall = callHasDup(remark.slice(MACRO_UNROLL_PREFIX.length));
    } else if (typeof row['macro'] !== 'string') {
      inDupMacroCall = false;
    }
    // 条件付きアセンブル（.IF）で飛ばした行にも、バイト列が付いている。
    if (row['ifskip'] === true) {
      continue;
    }
    const line = lineOf(row);
    const mnemonic = typeof row['opcode'] === 'string' ? row['opcode'] : '';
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
      const error = rejectInstruction(mnemonic, row['paramstring'], operands, values, inDupMacroCall);
      if (error !== undefined) {
        lines.push({ line, error });
        continue;
      }
    }
    if (!Array.isArray(values) || values.length === 0) {
      continue;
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
 * - エラーは 1 回に 1 件（ライブラリが最初の誤りで止まるため）。
 * - `.INCLUDE` / `.INCBIN` は使えない（エラーになる）。
 * - ライブラリが検査しない誤り（範囲外のアドレス、重なる出力、収まらない値）は
 *   `buildProgram` が見つける。`DW` の負の値は、その前に 1 バイトずつの値に直す。
 */
export function createAsm80Adapter(): AssemblerAdapter {
  return {
    name: 'asm80',

    async assemble(source: string): Promise<AssembleResult> {
      const normalized = source.replace(/\r\n?/g, '\n');
      const requestedFiles: string[] = [];
      let result: unknown;
      try {
        result = await compile(
          normalized,
          createFileSystem(requestedFiles),
          { assembler: CPU_NAME },
          SOURCE_NAME,
        );
      } catch (thrown) {
        return { ok: false, errors: [await diagnose(thrown, normalized, requestedFiles)] };
      }
      return readCompileResult(result);
    },
  };
}
