// Intel HEX の文字列を読み、ボードに載せる形にする（docs/architecture.md S2c1-3）。
//
// 64 KB の番地の空間（0x0000–0xFFFF）だけを扱う。拡張アドレスのレコード（`02`・`04`）は、値が 0 の
// ときだけ受け付ける（S2c1-10 の 2）。最初の誤りで止める。

import type { IntelHexError, IntelHexProgram, IntelHexResult, IntelHexSegment } from './types';

const ADDRESS_SPACE_SIZE = 0x10000;

/** レコードの種類。 */
const DATA = 0x00;
const END_OF_FILE = 0x01;
const EXTENDED_SEGMENT_ADDRESS = 0x02;
const START_SEGMENT_ADDRESS = 0x03;
const EXTENDED_LINEAR_ADDRESS = 0x04;
const START_LINEAR_ADDRESS = 0x05;

/** 長さ・番地（2 バイト）・種類・チェックサムの 5 バイト。 */
const RECORD_OVERHEAD = 5;

/** 種類ごとの、決まった長さ（データのレコードは決まっていない）。 */
const FIXED_LENGTHS: ReadonlyMap<number, number> = new Map([
  [END_OF_FILE, 0],
  [EXTENDED_SEGMENT_ADDRESS, 2],
  [START_SEGMENT_ADDRESS, 4],
  [EXTENDED_LINEAR_ADDRESS, 2],
  [START_LINEAR_ADDRESS, 4],
]);

/** 行の前後で取る空白（空白とタブ）。 */
const SPACE = 0x20;
const TAB = 0x09;
const HEX_DIGITS = /^[0-9A-Fa-f]*$/;
const BYTE_ORDER_MARK = '﻿';

/** 1 行（行番号は 1 始まり）。 */
interface TextLine {
  readonly line: number;
  readonly text: string;
}

/**
 * 改行（LF・CRLF・CR）で分ける。エディタ・アセンブラと同じ数え方（`countLines`）。
 * 1 行ずつ渡す（最初の誤りで止めるので、後ろの行は作らない）。
 */
function* splitLines(text: string): Generator<TextLine> {
  let start = 0;
  let line = 1;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code === 0x0A || code === 0x0D) {
      yield { line, text: text.slice(start, index) };
      if (code === 0x0D && text.charCodeAt(index + 1) === 0x0A) {
        index++;
      }
      start = index + 1;
      line++;
    }
  }
  yield { line, text: text.slice(start) };
}

/**
 * 前後の空白とタブを取る。両端から数えるので、行の途中に長い空白があっても、行の長さに比例した手間で済む
 * （正規表現の `[ \t]+$` は、途中の空白のそれぞれから行の終わりまでを試し、2 乗の手間になる）。
 * BOM・NBSP・全角の空白などは取らない（`String.prototype.trim` と違う）。
 */
function trimEdgeBlanks(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && isBlank(text.charCodeAt(start))) {
    start++;
  }
  while (end > start && isBlank(text.charCodeAt(end - 1))) {
    end--;
  }
  return text.slice(start, end);
}

function isBlank(code: number): boolean {
  return code === SPACE || code === TAB;
}

/** 書式とチェックサムを確かめた 1 つのレコード。 */
interface HexRecord {
  readonly type: number;
  readonly offset: number;
  readonly data: readonly number[];
}

type RecordResult = { readonly ok: true; readonly record: HexRecord } | { readonly ok: false; readonly error: IntelHexError };

/** `:` から始まる 1 行を読む（書式・長さ・チェックサムまで）。 */
function readRecord(text: string, line: number): RecordResult {
  if (!text.startsWith(':')) {
    return { ok: false, error: { kind: 'not-record', line } };
  }
  const digits = text.slice(1);
  if (!HEX_DIGITS.test(digits) || digits.length % 2 !== 0 || digits.length < RECORD_OVERHEAD * 2) {
    return { ok: false, error: { kind: 'syntax', line } };
  }
  // 長さの欄は 1 バイトなので、データは 255 バイトまで。バイトに直す前に、文字の数で比べる（巨大な行を配列にしない）。
  const declared = Number.parseInt(digits.slice(0, 2), 16);
  const actual = digits.length / 2 - RECORD_OVERHEAD;
  if (declared !== actual) {
    return { ok: false, error: { kind: 'length', line, declared, actual } };
  }
  const bytes: number[] = [];
  for (let index = 0; index < digits.length; index += 2) {
    bytes.push(Number.parseInt(digits.slice(index, index + 2), 16));
  }
  const written = bytes[bytes.length - 1] ?? 0;
  const sum = bytes.slice(0, -1).reduce((total, byte) => (total + byte) & 0xFF, 0);
  const expected = (0x100 - sum) & 0xFF;
  if (written !== expected) {
    return { ok: false, error: { kind: 'checksum', line, written, expected } };
  }
  return {
    ok: true,
    record: {
      offset: (((bytes[1] ?? 0) << 8) | (bytes[2] ?? 0)) & 0xFFFF,
      type: bytes[3] ?? 0,
      data: bytes.slice(4, -1),
    },
  };
}

/** `data` の `index` から 2 バイト（上位が先）。 */
function word(data: readonly number[], index: number): number {
  return (((data[index] ?? 0) << 8) | (data[index + 1] ?? 0)) & 0xFFFF;
}

/**
 * Intel HEX の文字列を読み、ボードに載せる形にする。最初の誤りで止める。
 *
 * - 空の行と、空白（空白・タブ）だけの行は読み飛ばす。行の前後の空白は取る。文字の先頭の BOM も読み飛ばす
 * - 開始番地のレコードが無ければ、いちばん小さい番地を開始番地にする
 * - 書いた番地を昇順に並べ、続いているものを 1 つのセグメントにまとめる（レコードの順は問わない）
 */
export function parseIntelHex(text: string): IntelHexResult {
  const memory = new Uint8Array(ADDRESS_SPACE_SIZE);
  /** 番地ごとの、書いた行（0 は、まだ書いていない）。 */
  const writtenBy = new Int32Array(ADDRESS_SPACE_SIZE);
  let byteCount = 0;
  let entry: number | undefined;
  let endLine: number | undefined;
  let lastLine = 1;

  const source = text.startsWith(BYTE_ORDER_MARK) ? text.slice(BYTE_ORDER_MARK.length) : text;
  for (const { line, text: raw } of splitLines(source)) {
    const trimmed = trimEdgeBlanks(raw);
    if (trimmed === '') {
      continue;
    }
    lastLine = line;
    const read = readRecord(trimmed, line);
    if (!read.ok) {
      return fail(read.error);
    }
    if (endLine !== undefined) {
      return fail({ kind: 'after-eof', line });
    }
    const { type, offset, data } = read.record;
    const fixedLength = FIXED_LENGTHS.get(type);
    if (type !== DATA && fixedLength === undefined) {
      return fail({ kind: 'record-type', line, type });
    }
    if (fixedLength !== undefined && data.length !== fixedLength) {
      return fail({ kind: 'record-length', line, type, length: data.length });
    }

    switch (type) {
      case DATA: {
        if (data.length === 0) {
          break;
        }
        const last = offset + data.length - 1;
        if (last > 0xFFFF) {
          return fail({ kind: 'beyond-64k', line, target: 'data', first: offset, last });
        }
        for (let index = 0; index < data.length; index++) {
          const address = offset + index;
          const previousLine = writtenBy[address] ?? 0;
          if (previousLine !== 0) {
            return fail({ kind: 'overlap', line, address, previousLine });
          }
        }
        data.forEach((byte, index) => {
          memory[offset + index] = byte;
          writtenBy[offset + index] = line;
        });
        byteCount += data.length;
        break;
      }
      case END_OF_FILE:
        endLine = line;
        break;
      case EXTENDED_SEGMENT_ADDRESS:
      case EXTENDED_LINEAR_ADDRESS: {
        const value = word(data, 0);
        if (value !== 0) {
          const extended = type === EXTENDED_SEGMENT_ADDRESS ? 0x02 : 0x04;
          return fail({ kind: 'extended-address', line, type: extended, value });
        }
        break;
      }
      case START_SEGMENT_ADDRESS:
      case START_LINEAR_ADDRESS: {
        const high = word(data, 0);
        const low = word(data, 2);
        // 03 は CS × 16 + IP、05 は 32 ビットの値。
        const start = type === START_SEGMENT_ADDRESS ? high * 16 + low : high * 0x10000 + low;
        // レコードの中身の誤り（範囲）を、前のレコードとの関係の誤り（2 つ目）より先に見る（S2c1-3 (c) の表の順）。
        if (start > 0xFFFF) {
          return fail({ kind: 'beyond-64k', line, target: 'start', first: start, last: start });
        }
        if (entry !== undefined) {
          return fail({ kind: 'start-twice', line });
        }
        entry = start;
        break;
      }
    }
  }

  if (endLine === undefined) {
    return fail({ kind: 'no-eof', line: lastLine });
  }
  if (byteCount === 0) {
    return fail({ kind: 'empty', line: endLine });
  }

  const segments = collectSegments(memory, writtenBy);
  const lowest = segments[0]?.address ?? 0;
  const program: IntelHexProgram = Object.freeze({
    segments: Object.freeze(segments),
    entry: entry ?? lowest,
    entrySource: entry === undefined ? 'lowest-address' : 'start-record',
    byteCount,
  });
  return Object.freeze({ ok: true, program });
}

/** 書いた番地の、続いているまとまり（番地の昇順）。 */
function collectSegments(memory: Uint8Array, writtenBy: Int32Array): IntelHexSegment[] {
  const segments: IntelHexSegment[] = [];
  let address = 0;
  while (address < ADDRESS_SPACE_SIZE) {
    if ((writtenBy[address] ?? 0) === 0) {
      address++;
      continue;
    }
    const start = address;
    while (address < ADDRESS_SPACE_SIZE && (writtenBy[address] ?? 0) !== 0) {
      address++;
    }
    segments.push(Object.freeze({ address: start, bytes: memory.slice(start, address) }));
  }
  return segments;
}

function fail(error: IntelHexError): IntelHexResult {
  return Object.freeze({ ok: false, error: Object.freeze(error) });
}
