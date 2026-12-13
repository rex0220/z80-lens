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
import type { EmittedLine } from './program-builder';
import type { AssembleError, AssembleResult, AssemblerAdapter } from './types';

const CPU_NAME = 'z80';
const SOURCE_NAME = 'source.z80';

/** ライブラリが、本当の理由を失ったときに返す汎用のメッセージの先頭。 */
const GENERIC_MESSAGE_PREFIX = 'Cannot evaluate line';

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

/** ソースの中で、そのファイルを取り込もうとしている最初の行（1 始まり）。 */
function findInclusionLine(source: string, fileName: string): number | undefined {
  const lines = source.split('\n');
  const index = lines.findIndex(
    (line) => /\.inc(lude|bin)\b/i.test(line) && line.includes(fileName),
  );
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
    // `_PC`（現在位置）、`__PRAGMAS`、`NAME$`（定義位置）、`NAME$$seg`（区画名）は内部用。
    if (name === '_PC' || name.startsWith('__') || name.includes('$')) {
      continue;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      symbols.set(name, value);
    }
  }
  return symbols;
}

/** ライブラリの結果を確かめ、プログラムを組み立てる。 */
function readCompileResult(result: unknown): AssembleResult {
  if (!isRecord(result) || !Array.isArray(result['dump'])) {
    return unexpectedOutput('no dump');
  }

  const lines: EmittedLine[] = [];
  let entryLine: number | undefined;
  for (const row of result['dump'] as unknown[]) {
    if (!isRecord(row)) {
      return unexpectedOutput('a dump row is not an object');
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

    // `lens` が出力するバイト列。DS（領域の確保）などバイトを出力しない行には無い。
    const values = row['lens'];
    if (!Array.isArray(values) || values.length === 0) {
      continue;
    }
    if (line === undefined) {
      return unexpectedOutput('a line that emits bytes has no line number');
    }
    const address = row['addr'];
    if (typeof address !== 'number') {
      return unexpectedOutput('a line that emits bytes has no address', line);
    }
    if (!values.every((value): value is number => typeof value === 'number')) {
      return unexpectedOutput('unresolved value', line);
    }
    lines.push({ line, address, values, mnemonic });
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
 *   `buildProgram` が見つける。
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
