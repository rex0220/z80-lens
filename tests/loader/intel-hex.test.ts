import { describe, expect, it } from 'vitest';
import { Board } from '../../src/core';
import { parseIntelHex } from '../../src/loader';
import type { IntelHexError, IntelHexProgram, IntelHexResult } from '../../src/loader';
import { createRandom } from '../helpers/explain-sweep';
import {
  EOF_RECORD,
  dataRecord,
  dataRecords,
  hexRecord,
  startRecord,
  wordRecord,
} from '../helpers/intel-hex';

// Intel HEX の読み込み（docs/architecture.md S2c1-3、S2c1-8）。

function program(result: IntelHexResult): IntelHexProgram {
  if (!result.ok) {
    throw new Error(`読めなかった: ${JSON.stringify(result.error)}`);
  }
  return result.program;
}

function error(result: IntelHexResult): IntelHexError {
  if (result.ok) {
    throw new Error('読めてしまった');
  }
  return result.error;
}

/** セグメントを、番地と数の並びにする（比べやすくする）。 */
function plain(segments: IntelHexProgram['segments']): { address: number; bytes: number[] }[] {
  return segments.map(({ address, bytes }) => ({ address, bytes: Array.from(bytes) }));
}

const lines = (...rows: string[]): string => rows.join('\n');

describe('正しい HEX', () => {
  it('チェックサムが手で確かめた値のレコード（Wikipedia の例と同じ形）を読める', () => {
    // 03 + 00 + 30 + 00 + 02 + 33 + 7A = 0xE2。0x100 − 0xE2 = 0x1E。
    const read = program(parseIntelHex(lines(':0300300002337A1E', ':00000001FF')));
    expect(plain(read.segments)).toEqual([{ address: 0x0030, bytes: [0x02, 0x33, 0x7A] }]);
    expect(read.entry).toBe(0x0030);
    expect(read.entrySource).toBe('lowest-address');
    expect(read.byteCount).toBe(3);
  });

  it('SDCC の形（値 0 の 04、データ、終わり）を読み、開始番地はいちばん小さい番地', () => {
    const text = lines(
      wordRecord(0x04, 0x0000),
      dataRecord(0x0000, [0xF3, 0x31, 0x00, 0x00]),
      dataRecord(0x0100, [0x3E, 0x41, 0xD3, 0x00, 0xC9]),
      EOF_RECORD,
      '',
    );
    const read = program(parseIntelHex(text));
    expect(plain(read.segments)).toEqual([
      { address: 0x0000, bytes: [0xF3, 0x31, 0x00, 0x00] },
      { address: 0x0100, bytes: [0x3E, 0x41, 0xD3, 0x00, 0xC9] },
    ]);
    expect(read.entry).toBe(0x0000);
    expect(read.byteCount).toBe(9);
  });

  it('値 0 の 02 も受け付ける', () => {
    const read = program(parseIntelHex(lines(wordRecord(0x02, 0), dataRecord(0x8000, [1, 2]), EOF_RECORD)));
    expect(plain(read.segments)).toEqual([{ address: 0x8000, bytes: [1, 2] }]);
  });

  it('小文字の 16 進も読める', () => {
    const read = program(parseIntelHex(lines(dataRecord(0x1234, [0xAB, 0xCD]).toLowerCase(), EOF_RECORD)));
    expect(plain(read.segments)).toEqual([{ address: 0x1234, bytes: [0xAB, 0xCD] }]);
  });

  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
    ['CR', '\r'],
  ])('改行が %s でも読める', (_name, newline) => {
    const text = [dataRecord(0x4000, [9]), EOF_RECORD].join(newline);
    expect(plain(program(parseIntelHex(text)).segments)).toEqual([{ address: 0x4000, bytes: [9] }]);
  });

  it('空の行・空白だけの行・前後の空白とタブ・先頭の BOM は読み飛ばす（終わりの後ろも）', () => {
    const text = `﻿\n  \t\n\t${dataRecord(0x0010, [7, 8])}  \n\n ${EOF_RECORD}\t\n\n   \n`;
    const read = program(parseIntelHex(text));
    expect(plain(read.segments)).toEqual([{ address: 0x0010, bytes: [7, 8] }]);
  });

  it('長さ 0 のデータのレコードは何も置かない', () => {
    const read = program(parseIntelHex(lines(dataRecord(0x9000, []), dataRecord(0x0001, [5]), EOF_RECORD)));
    expect(plain(read.segments)).toEqual([{ address: 0x0001, bytes: [5] }]);
    expect(read.byteCount).toBe(1);
  });

  it('レコードの順は問わず、続いている番地は 1 つにまとめ、離れていれば分ける', () => {
    const text = lines(
      dataRecord(0x0010, [0x10, 0x11]),
      dataRecord(0x0000, Array.from({ length: 16 }, (_, index) => index)),
      dataRecord(0x0013, [0x13]),
      EOF_RECORD,
    );
    const read = program(parseIntelHex(text));
    expect(plain(read.segments)).toEqual([
      { address: 0x0000, bytes: [...Array.from({ length: 16 }, (_, index) => index), 0x10, 0x11] },
      { address: 0x0013, bytes: [0x13] },
    ]);
    expect(read.entry).toBe(0x0000);
  });

  it('03 は CS × 16 + IP を開始番地にする', () => {
    const read = program(parseIntelHex(lines(dataRecord(0x0000, [0]), startRecord(0x03, 0x0010, 0x0005), EOF_RECORD)));
    expect(read.entry).toBe(0x0105);
    expect(read.entrySource).toBe('start-record');
  });

  it('05 は 32 ビットの値を開始番地にする（データより前にあってもよい）', () => {
    const read = program(parseIntelHex(lines(startRecord(0x05, 0x0000, 0x8123), dataRecord(0x8000, [0]), EOF_RECORD)));
    expect(read.entry).toBe(0x8123);
    expect(read.entrySource).toBe('start-record');
  });

  it('開始番地のレコードは、データの外を指してもよい（ボードは、そこから始める）', () => {
    expect(program(parseIntelHex(lines(dataRecord(0x4000, [0]), startRecord(0x05, 0, 0x0000), EOF_RECORD))).entry).toBe(0);
  });

  it('境目: 0xFFFF で終わるデータ、開始番地 0xFFFF（05 と 03）は通る', () => {
    const atEnd = program(parseIntelHex(lines(dataRecord(0xFFF0, Array.from({ length: 16 }, () => 0xAA)), EOF_RECORD)));
    expect(plain(atEnd.segments)).toEqual([{ address: 0xFFF0, bytes: Array.from({ length: 16 }, () => 0xAA) }]);
    const linear = program(parseIntelHex(lines(dataRecord(0, [0]), startRecord(0x05, 0x0000, 0xFFFF), EOF_RECORD)));
    expect(linear.entry).toBe(0xFFFF);
    const segment = program(parseIntelHex(lines(dataRecord(0, [0]), startRecord(0x03, 0x0FFF, 0x000F), EOF_RECORD)));
    expect(segment.entry).toBe(0xFFFF);
  });

  it('読んだものを Board.loadProgram に渡せ、置いたバイトと開始番地が同じ', () => {
    const text = lines(
      dataRecord(0x0000, [0x3E, 0x2A, 0x76]),
      dataRecord(0x4000, [0x11, 0x22]),
      startRecord(0x05, 0, 0x0000),
      EOF_RECORD,
    );
    const board = new Board();
    board.loadProgram(program(parseIntelHex(text)));
    expect([0, 1, 2].map((address) => board.memory.peek(address))).toEqual([0x3E, 0x2A, 0x76]);
    expect([0x4000, 0x4001].map((address) => board.memory.peek(address))).toEqual([0x11, 0x22]);
    expect(board.cpu.pc).toBe(0x0000);
    board.step();
    board.step();
    expect(board.cpu.getState().A).toBe(0x2A);
    expect(board.cpu.halted).toBe(true);
  });
});

describe('誤り（種類・行・数）', () => {
  it.each<[string, string, IntelHexError]>([
    ['`:` で始まらない', lines(dataRecord(0, [1]), 'hello', EOF_RECORD), { kind: 'not-record', line: 2 }],
    ['16 進でない文字', lines(':0G000000F0', EOF_RECORD), { kind: 'syntax', line: 1 }],
    ['桁の数が奇数', lines(`${dataRecord(0, [1])}0`, EOF_RECORD), { kind: 'syntax', line: 1 }],
    ['5 バイトに足りない', lines(':00000001', EOF_RECORD), { kind: 'syntax', line: 1 }],
    ['`:` だけ', lines(':', EOF_RECORD), { kind: 'syntax', line: 1 }],
    ['途中の空白', lines(':00 000001FF'), { kind: 'syntax', line: 1 }],
    ['長さの欄が多い', lines(':0300000001FC', EOF_RECORD), { kind: 'length', line: 1, declared: 3, actual: 1 }],
    ['長さの欄が少ない', lines(':0000000001020300', EOF_RECORD), { kind: 'length', line: 1, declared: 0, actual: 3 }],
    ['チェックサム', lines(':0300300002337A1F', EOF_RECORD), { kind: 'checksum', line: 1, written: 0x1F, expected: 0x1E }],
    ['終わりの後ろのデータ', lines(EOF_RECORD, '', dataRecord(0, [1])), { kind: 'after-eof', line: 3 }],
    ['終わりの後ろの終わり', lines(dataRecord(0, [1]), EOF_RECORD, EOF_RECORD), { kind: 'after-eof', line: 3 }],
    ['終わりの後ろの開始番地', lines(dataRecord(0, [1]), EOF_RECORD, startRecord(0x05, 0, 0)), { kind: 'after-eof', line: 3 }],
    ['知らない種類', lines(hexRecord(0x06, 0, []), EOF_RECORD), { kind: 'record-type', line: 1, type: 0x06 }],
    ['知らない種類（0xFF）', lines(dataRecord(0, [1]), hexRecord(0xFF, 0, [1, 2])), { kind: 'record-type', line: 2, type: 0xFF }],
    ['長さ 1 の終わり', lines(dataRecord(0, [1]), hexRecord(0x01, 0, [0])), { kind: 'record-length', line: 2, type: 0x01, length: 1 }],
    ['長さ 1 の 02', lines(hexRecord(0x02, 0, [0]), EOF_RECORD), { kind: 'record-length', line: 1, type: 0x02, length: 1 }],
    ['長さ 3 の 04', lines(hexRecord(0x04, 0, [0, 0, 0]), EOF_RECORD), { kind: 'record-length', line: 1, type: 0x04, length: 3 }],
    ['長さ 2 の 03', lines(hexRecord(0x03, 0, [0, 0]), EOF_RECORD), { kind: 'record-length', line: 1, type: 0x03, length: 2 }],
    ['長さ 5 の 05', lines(hexRecord(0x05, 0, [0, 0, 0, 0, 0]), EOF_RECORD), { kind: 'record-length', line: 1, type: 0x05, length: 5 }],
    ['値が 0 でない 02', lines(wordRecord(0x02, 0x1000), EOF_RECORD), { kind: 'extended-address', line: 1, type: 0x02, value: 0x1000 }],
    ['値が 1 の 02', lines(dataRecord(0, [1]), wordRecord(0x02, 0x0001), EOF_RECORD), { kind: 'extended-address', line: 2, type: 0x02, value: 0x0001 }],
    ['値が 0 でない 04', lines(wordRecord(0x04, 0x0001), dataRecord(0, [1]), EOF_RECORD), { kind: 'extended-address', line: 1, type: 0x04, value: 0x0001 }],
    [
      '0xFFFF を越えるデータ',
      lines(dataRecord(0xFFF8, Array.from({ length: 16 }, () => 0)), EOF_RECORD),
      { kind: 'beyond-64k', line: 1, target: 'data', first: 0xFFF8, last: 0x10007 },
    ],
    [
      '1 バイトだけ越えるデータ',
      lines(dataRecord(0xFFFF, [1, 2]), EOF_RECORD),
      { kind: 'beyond-64k', line: 1, target: 'data', first: 0xFFFF, last: 0x10000 },
    ],
    [
      '0x10000 の開始番地（05）',
      lines(dataRecord(0, [1]), startRecord(0x05, 0x0001, 0x0000), EOF_RECORD),
      { kind: 'beyond-64k', line: 2, target: 'start', first: 0x10000, last: 0x10000 },
    ],
    [
      '0x10000 の開始番地（03）',
      lines(dataRecord(0, [1]), startRecord(0x03, 0x1000, 0x0000), EOF_RECORD),
      { kind: 'beyond-64k', line: 2, target: 'start', first: 0x10000, last: 0x10000 },
    ],
    [
      '32 ビットいっぱいの開始番地（05）',
      lines(dataRecord(0, [1]), startRecord(0x05, 0xFFFF, 0xFFFF), EOF_RECORD),
      { kind: 'beyond-64k', line: 2, target: 'start', first: 0xFFFFFFFF, last: 0xFFFFFFFF },
    ],
    [
      '同じ番地（値も同じ）',
      lines(dataRecord(0x0100, [1, 2]), dataRecord(0x0100, [1, 2]), EOF_RECORD),
      { kind: 'overlap', line: 2, address: 0x0100, previousLine: 1 },
    ],
    [
      '一部が重なる（最初に重なった番地と、前に書いた行）',
      lines(dataRecord(0x0104, [4, 5]), dataRecord(0x0000, [0]), '', dataRecord(0x0100, [0, 1, 2, 3, 4, 5]), EOF_RECORD),
      { kind: 'overlap', line: 4, address: 0x0104, previousLine: 1 },
    ],
    [
      '開始番地が 2 つ（値が同じでも）',
      lines(startRecord(0x05, 0, 0), dataRecord(0, [1]), startRecord(0x05, 0, 0), EOF_RECORD),
      { kind: 'start-twice', line: 3 },
    ],
    ['03 と 05', lines(startRecord(0x03, 0, 0), startRecord(0x05, 0, 0), EOF_RECORD), { kind: 'start-twice', line: 2 }],
    ['終わりが無い', lines(dataRecord(0, [1]), dataRecord(1, [2]), '', '  '), { kind: 'no-eof', line: 2 }],
    ['空の文字', '', { kind: 'no-eof', line: 1 }],
    ['空白だけ', '\n \n\t', { kind: 'no-eof', line: 1 }],
    ['終わりだけ', lines('', EOF_RECORD), { kind: 'empty', line: 2 }],
    ['長さ 0 のデータと終わり', lines(dataRecord(0x1000, []), wordRecord(0x04, 0), EOF_RECORD), { kind: 'empty', line: 3 }],
  ])('%s', (_name, text, expected) => {
    expect(error(parseIntelHex(text))).toEqual(expected);
  });

  it('1 行の中の順: 長さはチェックサムより先、チェックサムは終わりの後ろより先、終わりの後ろは種類より先、範囲は 2 つ目の開始番地より先、範囲は重なりより先', () => {
    // 長さもチェックサムも違う。
    expect(error(parseIntelHex(':0300000001FF')).kind).toBe('length');
    // 終わりの後ろで、チェックサムが違う。
    expect(error(parseIntelHex(lines(dataRecord(0, [1]), EOF_RECORD, ':00000001FE'))).kind).toBe('checksum');
    // 終わりの後ろの、知らない種類。
    expect(error(parseIntelHex(lines(dataRecord(0, [1]), EOF_RECORD, hexRecord(0x09, 0, []))))).toEqual({
      kind: 'after-eof',
      line: 3,
    });
    // 2 つ目の開始番地で、範囲の外（範囲が先。S2c1-3 (c) の表の順。S2c1-12 で直した）。
    expect(error(parseIntelHex(lines(startRecord(0x05, 0, 0), startRecord(0x05, 0x0001, 0), EOF_RECORD)))).toEqual({
      kind: 'beyond-64k',
      line: 2,
      target: 'start',
      first: 0x10000,
      last: 0x10000,
    });
    expect(error(parseIntelHex(lines(startRecord(0x05, 0, 0), startRecord(0x03, 0x0FFF, 0x0010), EOF_RECORD)))).toEqual({
      kind: 'beyond-64k',
      line: 2,
      target: 'start',
      first: 0x10000,
      last: 0x10000,
    });
    // 2 つ目の開始番地で、範囲の中（2 つ目の誤り）。
    expect(error(parseIntelHex(lines(startRecord(0x05, 0, 0), startRecord(0x03, 0x0FFF, 0x000F), EOF_RECORD)))).toEqual({
      kind: 'start-twice',
      line: 2,
    });
    // 範囲の外で、前のデータと重なる（範囲が先）。
    expect(
      error(parseIntelHex(lines(dataRecord(0xFFFF, [1]), dataRecord(0xFFFF, [1, 2]), EOF_RECORD))).kind,
    ).toBe('beyond-64k');
  });

  it('最初の誤りで止める（後ろの誤りは返さない）', () => {
    const text = lines(dataRecord(0, [1]), 'oops', ':0300300002337A1F');
    expect(error(parseIntelHex(text))).toEqual({ kind: 'not-record', line: 2 });
  });

  it('行番号は、改行（LF・CRLF・CR）を 1 つずつ数える', () => {
    const text = `${dataRecord(0, [1])}\r\n\r${dataRecord(1, [2])}\n\r\nbad`;
    expect(error(parseIntelHex(text))).toEqual({ kind: 'not-record', line: 5 });
  });
});

describe('往復（でたらめなプログラムを書いて、読み戻す）', () => {
  it('セグメントが同じになる（レコードの大きさ・順・拡張アドレス・開始番地を変えて）', () => {
    const random = createRandom(0x2C1);
    for (let trial = 0; trial < 300; trial++) {
      // 重ならない、でたらめな範囲（離れているものも、隣り合うものも）。
      const image = new Map<number, number>();
      const pieces: { address: number; bytes: number[] }[] = [];
      const count = 1 + random(6);
      for (let piece = 0; piece < count; piece++) {
        const address = trial % 7 === 0 && piece === 0 ? 0x10000 - (1 + random(40)) : random(0x10000);
        const length = 1 + random(80);
        const bytes: number[] = [];
        for (let index = 0; index < length && address + index <= 0xFFFF; index++) {
          if (image.has(address + index)) {
            break;
          }
          const byte = random(0x100);
          image.set(address + index, byte);
          bytes.push(byte);
        }
        if (bytes.length > 0) {
          pieces.push({ address, bytes });
        }
      }

      const records = dataRecords(pieces, 1 + random(32));
      // 順を入れ替える。
      for (let index = records.length - 1; index > 0; index--) {
        const other = random(index + 1);
        [records[index], records[other]] = [records[other] ?? '', records[index] ?? ''];
      }
      const withStart = random(2) === 0;
      const start = random(0x10000);
      const rows = [
        ...(random(2) === 0 ? [wordRecord(0x04, 0)] : []),
        ...records,
        ...(withStart ? [startRecord(0x05, 0, start)] : []),
        EOF_RECORD,
      ];
      const text = rows.map((row) => (random(3) === 0 ? row.toLowerCase() : row)).join(random(2) === 0 ? '\n' : '\r\n');

      const read = program(parseIntelHex(text));
      const addresses = Array.from(image.keys()).sort((a, b) => a - b);
      const expected: { address: number; bytes: number[] }[] = [];
      for (const address of addresses) {
        const last = expected[expected.length - 1];
        if (last !== undefined && last.address + last.bytes.length === address) {
          last.bytes.push(image.get(address) ?? -1);
        } else {
          expected.push({ address, bytes: [image.get(address) ?? -1] });
        }
      }
      expect(plain(read.segments)).toEqual(expected);
      expect(read.byteCount).toBe(image.size);
      expect(read.entry).toBe(withStart ? start : addresses[0]);
      expect(read.entrySource).toBe(withStart ? 'start-record' : 'lowest-address');
    }
  });
});

describe('返すもの', () => {
  const text = lines(dataRecord(0x0000, [1, 2, 3]), dataRecord(0x8000, [4]), EOF_RECORD);

  it('結果・プログラム・セグメントの並びと各セグメント・誤りは凍っている', () => {
    const result = parseIntelHex(text);
    const read = program(result);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(read)).toBe(true);
    expect(Object.isFrozen(read.segments)).toBe(true);
    expect(read.segments.every((segment) => Object.isFrozen(segment))).toBe(true);
    const failed = parseIntelHex('nope');
    expect(Object.isFrozen(failed)).toBe(true);
    expect(Object.isFrozen(error(failed))).toBe(true);
  });

  it('返したバイト列を書き換えても、次の結果に響かない（読むたびに新しく作る）', () => {
    const first = program(parseIntelHex(text));
    first.segments[0]?.bytes.fill(0xEE);
    const second = program(parseIntelHex(text));
    expect(plain(second.segments)).toEqual([
      { address: 0x0000, bytes: [1, 2, 3] },
      { address: 0x8000, bytes: [4] },
    ]);
    expect(second.segments[0]?.bytes).not.toBe(first.segments[0]?.bytes);
  });
});

describe('レビューで足した境目（S2c1-12）', () => {
  const record = dataRecord(0x1234, [0xAB]);

  it.each([
    ['BOM が 2 つ', `\uFEFF\uFEFF${record}`, 1],
    ['空白の後ろの BOM', ` \uFEFF${record}`, 1],
    ['2 行目の BOM', `\n\uFEFF${record}`, 2],
    ['先頭の NBSP', `\u00A0${record}`, 1],
    ['先頭の全角の空白', `\u3000${record}`, 1],
  ])('%s は、レコードの始まりと認めない', (_name, text, line) => {
    expect(error(parseIntelHex(lines(text, EOF_RECORD)))).toEqual({ kind: 'not-record', line });
  });

  it.each([
    ['終わりの BOM', `${record}\uFEFF`],
    ['終わりの NBSP', `${record}\u00A0`],
    ['途中のタブ', ':0100\t0000FF00'],
    ['途中の垂直タブ', ':0100\u000B0000FF00'],
    ['Unicode の行の区切り（改行に数えない）', `${record}\u2028${EOF_RECORD}`],
  ])('%s は書式の誤り', (_name, text) => {
    expect(error(parseIntelHex(text))).toEqual({ kind: 'syntax', line: 1 });
  });

  it('行の途中の長い空白でも、手間は行の長さに比例する（前後の空白を取る処理）', () => {
    // 2 乗の手間なら、10 万文字で数秒かかる（直す前の正規表現。S2c1-12 の M-01）。
    const text = `:${' '.repeat(100_000)}0`;
    const started = performance.now();
    expect(error(parseIntelHex(text))).toEqual({ kind: 'syntax', line: 1 });
    expect(performance.now() - started).toBeLessThan(500);
    // 前後の長い空白は取る。
    expect(program(parseIntelHex(lines(`${' \t'.repeat(50_000)}${record}${'\t '.repeat(50_000)}`, EOF_RECORD))).byteCount).toBe(1);
  });

  it('巨大な行でも、長さの欄は 8 ビットに丸めずに比べ、書式の誤りを先に返す', () => {
    expect(error(parseIntelHex(`:${'00'.repeat(100_005)}`))).toEqual({
      kind: 'length',
      line: 1,
      declared: 0,
      actual: 100_000,
    });
    expect(error(parseIntelHex(`:${'00'.repeat(100_005)}GG`))).toEqual({ kind: 'syntax', line: 1 });
    // 終わりの後ろでも、長さが先。
    expect(error(parseIntelHex(lines(EOF_RECORD, ':0300000001FF')))).toEqual({
      kind: 'length',
      line: 2,
      declared: 3,
      actual: 1,
    });
  });

  it('チェックサムの正しい値が 0x00 でも、その値を返す', () => {
    expect(error(parseIntelHex(':01000000FF01'))).toEqual({ kind: 'checksum', line: 1, written: 0x01, expected: 0x00 });
    expect(Array.from(program(parseIntelHex(lines(':01000000FF00', EOF_RECORD))).segments[0]?.bytes ?? [])).toEqual([0xFF]);
  });

  it('開始番地: 明示した 0 はいちばん小さい番地で置き換えない。03 と 05 の大きな値を 16 ビットに切り詰めない', () => {
    const zero = program(parseIntelHex(lines(dataRecord(0x8000, [0x76]), startRecord(0x03, 0, 0), EOF_RECORD)));
    expect([zero.entry, zero.entrySource]).toEqual([0, 'start-record']);
    expect(error(parseIntelHex(startRecord(0x03, 0xFFFF, 0xFFFF)))).toEqual({
      kind: 'beyond-64k',
      line: 1,
      target: 'start',
      first: 0x10FFEF,
      last: 0x10FFEF,
    });
    expect(error(parseIntelHex(startRecord(0x05, 0x8000, 0)))).toEqual({
      kind: 'beyond-64k',
      line: 1,
      target: 'start',
      first: 0x80000000,
      last: 0x80000000,
    });
  });

  it('前の行の 2 つ以上と重なるときは、いちばん小さい番地と、そこを書いた行を返す', () => {
    const text = lines(
      dataRecord(0x4004, [0xA0]),
      dataRecord(0x4002, [0xB0]),
      dataRecord(0x4003, [0xC0]),
      dataRecord(0x4000, [0, 1, 2, 3, 4]),
      EOF_RECORD,
    );
    expect(error(parseIntelHex(text))).toEqual({ kind: 'overlap', line: 4, address: 0x4002, previousLine: 2 });
  });

  it('255 バイトのレコードで 0xFFFF ちょうどまで置ける（1 つ後ろからは範囲の外）', () => {
    const bytes = Array.from({ length: 0xFF }, (_, index) => index);
    const image = program(parseIntelHex(lines(dataRecord(0xFF01, bytes), EOF_RECORD)));
    expect(plain(image.segments)).toEqual([{ address: 0xFF01, bytes }]);
    expect(error(parseIntelHex(lines(dataRecord(0xFF02, bytes), EOF_RECORD)))).toEqual({
      kind: 'beyond-64k',
      line: 1,
      target: 'data',
      first: 0xFF02,
      last: 0x10000,
    });
  });
});
