// アセンブラが出力した行の並びから、AssembledProgram を組み立てる。
//
// ここは特定のアセンブラライブラリを知らない。ライブラリが検査しない誤り
// （範囲外のアドレス、重なる出力、命令に収まらない値）を、ここで見つける。

import { createSourceMap } from './source-map';
import type {
  AssembledSegment,
  AssembleError,
  AssembleResult,
  SourceMapEntry,
} from './types';
import { isZ80Mnemonic } from './z80-mnemonics';

const ADDRESS_SPACE_SIZE = 0x10000;

/** バイトを出力した、ソースの 1 行。 */
export interface EmittedLine {
  /** ソースの行番号（1 始まり）。 */
  readonly line: number;
  /** 出力先の先頭アドレス。範囲の検査は `buildProgram` が行う。 */
  readonly address: number;
  /**
   * 出力する値（1 個以上）。-128〜255 の整数を受け付け、負の値は 2 の補数の 1 バイトにする
   * （`DB -1` → 0xFF）。それ以外はエラーにする。
   */
  readonly values: readonly number[];
  /** 命令または疑似命令の名前（`'LD'`、`'DB'` など）。命令とデータの区別に使う。 */
  readonly mnemonic: string;
}

/** 配置アドレスを指定した、ソースの 1 行（`ORG`）。バイトは出力しない。 */
export interface OriginLine {
  /** ソースの行番号（1 始まり）。分からなければ undefined。 */
  readonly line: number | undefined;
  /** 指定されたアドレス。範囲の検査は `buildProgram` が行う。 */
  readonly origin: number;
}

/**
 * アセンブラのアダプタが受け付けなかった、ソースの 1 行（ライブラリが誤りにせずに通した書き方）。
 * ほかの誤りと同じく、ソースの順で最初の 1 件をエラーにする。
 */
export interface RejectedLine {
  /** ソースの行番号（1 始まり）。分からなければ undefined。 */
  readonly line: number | undefined;
  /** エラーの文。 */
  readonly error: string;
}

export interface ProgramSource {
  /** ソースに現れた順（マクロは展開した順）。 */
  readonly lines: readonly (EmittedLine | OriginLine | RejectedLine)[];
  /** 開始アドレスの指定（`.ENT`）。無ければ undefined。 */
  readonly entry: number | undefined;
  /** 開始アドレスを指定した行。エラーの表示に使う。 */
  readonly entryLine: number | undefined;
  readonly symbols: ReadonlyMap<string, number>;
}

function formatAddress(address: number): string {
  if (!Number.isInteger(address) || address < 0) {
    return String(address);
  }
  return `0x${address.toString(16).toUpperCase().padStart(4, '0')}`;
}

function failure(line: number | undefined, message: string): AssembleResult {
  const error: AssembleError = { line, message };
  return { ok: false, errors: [error] };
}

function isAddress(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < ADDRESS_SPACE_SIZE;
}

/**
 * 行の並びを検査し、プログラムを組み立てる。
 *
 * 誤りは、ソースの順で最初に見つかった 1 件だけを返す:
 * - アダプタが受け付けなかった行（`RejectedLine`）
 * - 値が -128〜255 の整数でない（16bit の即値が 0xFFFF を越えた場合など）
 * - アドレス（出力先、`ORG` の指定）が 0x0000–0xFFFF の外、または出力が 0xFFFF を越える
 * - 出力が、先に出力した行と重なる
 * - 開始アドレスの指定が 0x0000–0xFFFF の外
 */
export function buildProgram(source: ProgramSource): AssembleResult {
  // アドレスごとに、そこへ出力した行の番号（まだ無ければ 0）。重なりの検出に使う。
  const ownerLine = new Int32Array(ADDRESS_SPACE_SIZE);
  const memory = new Uint8Array(ADDRESS_SPACE_SIZE);
  const entries: SourceMapEntry[] = [];
  let firstCodeAddress: number | undefined;

  for (const item of source.lines) {
    if ('error' in item) {
      return failure(item.line, item.error);
    }
    if ('origin' in item) {
      // 後ろの `ORG` で範囲内へ戻していても、範囲外の指定はその行の誤りにする。
      if (!isAddress(item.origin)) {
        return failure(item.line, `Address out of range: ${formatAddress(item.origin)}`);
      }
      continue;
    }
    const { line, address, values, mnemonic } = item;
    if (!Number.isInteger(line) || line < 1) {
      return failure(undefined, `Unexpected assembler output: invalid line number ${line}`);
    }
    if (values.length === 0) {
      return failure(line, 'Unexpected assembler output: a line emitted no bytes');
    }
    for (const value of values) {
      if (!Number.isInteger(value) || value < -128 || value > 0xFF) {
        return failure(line, `Value out of range (${value})`);
      }
    }
    if (!isAddress(address)) {
      return failure(line, `Address out of range: ${formatAddress(address)}`);
    }
    if (address + values.length > ADDRESS_SPACE_SIZE) {
      return failure(
        line,
        `Output extends past 0xFFFF (${values.length} bytes at ${formatAddress(address)})`,
      );
    }
    for (let offset = 0; offset < values.length; offset++) {
      const owner = ownerLine[address + offset]!;
      if (owner !== 0) {
        return failure(
          line,
          `Output overlaps line ${owner} at ${formatAddress(address + offset)}`,
        );
      }
    }
    for (let offset = 0; offset < values.length; offset++) {
      ownerLine[address + offset] = line;
      memory[address + offset] = values[offset]! & 0xFF;
    }

    const kind = isZ80Mnemonic(mnemonic) ? 'code' : 'data';
    if (kind === 'code' && firstCodeAddress === undefined) {
      firstCodeAddress = address;
    }
    entries.push({ line, address, length: values.length, kind });
  }

  if (source.entry !== undefined && !isAddress(source.entry)) {
    return failure(
      source.entryLine,
      `Entry address out of range: ${formatAddress(source.entry)}`,
    );
  }

  const sourceMap = createSourceMap(entries);

  // アドレスの昇順に並んだ項目を、隣り合うものどうしつないでセグメントにする。
  const segments: AssembledSegment[] = [];
  let start: number | undefined;
  let end = 0;
  for (const entry of sourceMap.entries) {
    if (start !== undefined && entry.address !== end) {
      segments.push({ address: start, bytes: memory.slice(start, end) });
      start = undefined;
    }
    start ??= entry.address;
    end = entry.address + entry.length;
  }
  if (start !== undefined) {
    segments.push({ address: start, bytes: memory.slice(start, end) });
  }

  return {
    ok: true,
    program: {
      segments,
      entry: source.entry ?? firstCodeAddress ?? 0x0000,
      sourceMap,
      symbols: new Map(source.symbols),
    },
  };
}
