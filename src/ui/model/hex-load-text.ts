// Intel HEX の読み込み: 読む前のファイルの確かめと、読めなかったときの文（docs/architecture.md S2c1-5）。
//
// ブラウザのファイルには触らない（名前と大きさだけを受け取る）。読むのは src/ui/browser-file.ts。

import type { IntelHexError } from '../../loader';
import type { Messages } from '../i18n';
import { hex16, hex8 } from './format';

/** 読み込むファイルの大きさの上限（64 KB をすべて埋めた HEX でも、約 180 KB）。 */
export const MAX_HEX_FILE_BYTES = 1024 * 1024;

/** 上限の書き方（日英で同じ）。 */
const MAX_HEX_FILE_TEXT = '1 MiB';

/** 読み込めるファイルの名前の終わり（大文字・小文字を問わない）。 */
const HEX_FILE_NAME = /\.(?:ihx|hex)$/i;

/** ファイルの選択の欄の `accept`。 */
export const HEX_FILE_ACCEPT = '.ihx,.hex';

/** 読む前の確かめで読めなかった理由（`unreadable` は、読んだときの例外）。 */
export type HexFileProblem = 'tooMany' | 'extension' | 'tooLarge' | 'unreadable';

/** 確かめに要る、ファイルの名前と大きさ（バイト）。 */
export interface HexFileCandidate {
  readonly name: string;
  readonly size: number;
}

export type HexFileCheck<T extends HexFileCandidate> =
  | { readonly ok: true; readonly file: T }
  | { readonly ok: false; readonly failure: HexLoadFailure };

/** 読み込めなかったこと（帯に出す）。 */
export type HexLoadFailure =
  /** 読む前の確かめか、読むときの例外。2 つ以上なら、名前は無い。 */
  | { readonly kind: 'file'; readonly problem: HexFileProblem; readonly name: string | undefined }
  /** 読めたが、Intel HEX として読めなかった。 */
  | { readonly kind: 'hex'; readonly name: string; readonly error: IntelHexError };

/**
 * 落とした・選んだファイルを確かめる: 1 つだけ、名前の終わりが `.ihx`・`.hex`、大きさが上限まで。
 * 1 つも無ければ（ファイルでないものを落としたなど）、何もしないので undefined。
 */
export function checkHexFiles<T extends HexFileCandidate>(files: readonly T[]): HexFileCheck<T> | undefined {
  const [file] = files;
  if (file === undefined) {
    return undefined;
  }
  if (files.length > 1) {
    return { ok: false, failure: { kind: 'file', problem: 'tooMany', name: undefined } };
  }
  if (!HEX_FILE_NAME.test(file.name)) {
    return { ok: false, failure: { kind: 'file', problem: 'extension', name: file.name } };
  }
  if (file.size > MAX_HEX_FILE_BYTES) {
    return { ok: false, failure: { kind: 'file', problem: 'tooLarge', name: file.name } };
  }
  return { ok: true, file };
}

/** 16 進の番地（`0x` と大文字。4 桁に満たなければ 0 で埋め、越える値も切らずに書く）。 */
function address(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** 種類ごとの、データの決まった長さ（`record-length` の誤りに出す）。 */
function requiredLength(type: number): number {
  return type === 0x01 ? 0 : type === 0x03 || type === 0x05 ? 4 : 2;
}

/** 読み込みの誤りの理由（行は付けない）。 */
function describeReason(error: IntelHexError, t: Messages['hexLoad']['errors']): string {
  switch (error.kind) {
    case 'not-record':
      return t.notRecord;
    case 'syntax':
      return t.syntax;
    case 'length':
      return t.length(String(error.declared), String(error.actual));
    case 'checksum':
      return t.checksum(`0x${hex8(error.written)}`, `0x${hex8(error.expected)}`);
    case 'after-eof':
      return t.afterEof;
    case 'record-type':
      return t.recordType(`0x${hex8(error.type)}`);
    case 'record-length':
      return t.recordLength(`0x${hex8(error.type)}`, String(error.length), String(requiredLength(error.type)));
    case 'extended-address':
      return t.extendedAddress(`0x${hex8(error.type)}`, `0x${hex16(error.value)}`);
    case 'beyond-64k':
      return error.target === 'data'
        ? t.beyondData(address(error.first), address(error.last))
        : t.beyondStart(address(error.first));
    case 'overlap':
      return t.overlap(address(error.address), String(error.previousLine));
    case 'start-twice':
      return t.startTwice;
    case 'no-eof':
      return t.noEof;
    case 'empty':
      return t.empty;
  }
}

/** 読み込みの誤りの文（「12 行目: …」）。 */
export function describeHexError(error: IntelHexError, t: Messages['hexLoad']): string {
  return t.atLine(String(error.line), describeReason(error, t.errors));
}

/** 帯の文（「hello.ihx を読み込めませんでした。12 行目: …。ボードはそのままです。」）。 */
export function describeHexLoadFailure(failure: HexLoadFailure, t: Messages['hexLoad']): string {
  if (failure.kind === 'hex') {
    return t.failed(failure.name, describeHexError(failure.error, t));
  }
  const detail =
    failure.problem === 'tooLarge' ? t.files.tooLarge(MAX_HEX_FILE_TEXT) : t.files[failure.problem];
  return failure.name === undefined ? t.failedFiles(detail) : t.failed(failure.name, detail);
}
