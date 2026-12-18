// 標準モードのアセンブルの結果を、CP/M のプログラム（`.COM`）にする（docs/architecture.md S3c-3）。
//
// React・DOM を使わない。`.COM` は、TPA の先頭（0x0100）に読み込まれる、ひと続きのバイト列。

import type { AssembledSegment } from '../../assembler';
import { toCpmFileName } from '../../disk';
import { CPM_OS_BASE, CPM_TPA_START } from './cpm-kit';

/** TPA の最後の番地（OS の 1 つ手前）。`.COM` は、ここまでに収まること。 */
export const CPM_TPA_END = CPM_OS_BASE - 1;

/** プログラムの拡張子。 */
export const COM_EXTENSION = 'COM';

/** 「CP/M へ送る…」の名前の欄の、初めの値。 */
export const DEFAULT_COM_NAME = 'PROG';

/**
 * CCP の組み込みのコマンド（`os/cpm/src/ccp.c` の振り分けと同じ。テストが比べる）。この名前の `.COM` は、
 * 打っても組み込みのほうが動くので、入れない。
 */
export const CCP_BUILT_IN_COMMANDS: readonly string[] = Object.freeze(['DIR', 'TYPE', 'ERA', 'REN', 'HELP']);

/**
 * `comImageOf` の結果。
 *
 * - `empty`: 機械語が 1 バイトも無い
 * - `start`: いちばん小さい番地（`address`）が、0x0100 でない
 * - `too-large`: 最後のバイトの番地（`end`）が、TPA の終わり（0xCFFF）を越える
 */
export type ComImageResult =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly reason: 'empty' }
  | { readonly ok: false; readonly reason: 'start'; readonly address: number }
  | { readonly ok: false; readonly reason: 'too-large'; readonly end: number };

/**
 * アセンブルの結果の区切りを、`.COM` のバイト列（0x0100 からのひと続き）にする。
 *
 * 区切りの間の隙間（ソースの途中の、埋める値を付けない `DS`、2 つ目以降の `ORG`）は、0x00 で埋める。
 * 終わりの、埋める値を付けない `DS` は、アセンブラが何も出さないので、ファイルには入らない。埋める値を
 * 付けた `DS`（`DS 3,0xAA`。`DS 3,0` も）は、アセンブラがその値のバイトを出すので、終わりに置いても入る。
 */
export function comImageOf(segments: readonly AssembledSegment[]): ComImageResult {
  const filled = segments.filter(({ bytes }) => bytes.length > 0);
  if (filled.length === 0) {
    return { ok: false, reason: 'empty' };
  }
  const address = Math.min(...filled.map((segment) => segment.address));
  if (address !== CPM_TPA_START) {
    return { ok: false, reason: 'start', address };
  }
  const end = Math.max(...filled.map((segment) => segment.address + segment.bytes.length - 1));
  if (end > CPM_TPA_END) {
    return { ok: false, reason: 'too-large', end };
  }
  // 新しいバイト列は 0x00 で始まるので、区切りの無いところは 0x00 のまま残る。
  const bytes = new Uint8Array(end - address + 1);
  for (const segment of filled) {
    bytes.set(segment.bytes, segment.address - address);
  }
  return { ok: true, bytes };
}

/** 「CP/M へ送る…」で、A: に入れるプログラム。 */
export interface ComProgram {
  /** ターミナルで打つ名前（`PROG`）。 */
  readonly command: string;
  /** ディスクでの名前（`PROG.COM`）。 */
  readonly fileName: string;
  readonly bytes: Uint8Array;
}

/** A: に入れて始めたプログラムの名前（CP/M モードの画面の知らせに出す）。 */
export type SentProgram = Pick<ComProgram, 'command' | 'fileName'>;

/**
 * `comFileNameOf` の結果。
 *
 * - `bad-name`: 1〜8 文字でない、使えない文字がある
 * - `built-in`: CCP の組み込みのコマンドの名前
 */
export type ComNameResult =
  | {
      readonly ok: true;
      /** ターミナルで打つ名前（`PROG`。大文字）。 */
      readonly command: string;
      /** ディスクでの名前（`PROG.COM`）。 */
      readonly fileName: string;
    }
  | { readonly ok: false; readonly reason: 'bad-name' | 'built-in' };

/**
 * 利用者が打った名前（拡張子は付けない。前後の空白は落とす）を、プログラムの名前にする。使える文字は、
 * ディスクに入れるファイルの名前と同じ（`toCpmFileName`）。`.` は使えないので、`PROG.COM` と打つと断る。
 */
export function comFileNameOf(input: string): ComNameResult {
  const fileName = toCpmFileName(`${input.trim()}.${COM_EXTENSION}`);
  if (fileName === undefined) {
    return { ok: false, reason: 'bad-name' };
  }
  const command = fileName.slice(0, -(COM_EXTENSION.length + 1));
  if (CCP_BUILT_IN_COMMANDS.includes(command)) {
    return { ok: false, reason: 'built-in' };
  }
  return { ok: true, command, fileName };
}
