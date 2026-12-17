import { describe, expect, it } from 'vitest';
import { parseIntelHex } from '../../../src/loader';
import type { IntelHexError } from '../../../src/loader';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';
import {
  HEX_FILE_ACCEPT,
  MAX_HEX_FILE_BYTES,
  checkHexFiles,
  describeHexError,
  describeHexLoadFailure,
} from '../../../src/ui/model/hex-load-text';
import type { HexFileProblem, HexLoadFailure } from '../../../src/ui/model/hex-load-text';
import { EOF_RECORD, dataRecord } from '../../helpers/intel-hex';

// Intel HEX の読み込みの、読む前のファイルの確かめと、読めなかったときの文（docs/architecture.md S2c1-5）。

const JAPANESE = /[぀-ヿ㐀-鿿＀-￯]/u;

function file(name: string, size = 100) {
  return { name, size };
}

describe('checkHexFiles: 読む前のファイルの確かめ', () => {
  it('ファイルが無ければ、何もしない（undefined）', () => {
    expect(checkHexFiles([])).toBeUndefined();
  });

  it('1 つの .ihx・.hex（大文字・小文字を問わない）で、上限までなら読む。渡したものをそのまま返す', () => {
    for (const name of ['hello.ihx', 'a.hex', 'B.IHX', 'c.Hex', '.ihx', 'x.y.hex']) {
      const candidate = file(name);
      const check = checkHexFiles([candidate]);
      expect(check).toEqual({ ok: true, file: candidate });
      expect(check?.ok === true ? check.file : undefined).toBe(candidate);
    }
    const limit = file('max.ihx', MAX_HEX_FILE_BYTES);
    expect(checkHexFiles([limit])).toEqual({ ok: true, file: limit });
  });

  it('2 つ以上なら、名前を出さずに断る（名前の終わりや大きさより先）', () => {
    expect(checkHexFiles([file('a.ihx'), file('b.ihx')])).toEqual({
      ok: false,
      failure: { kind: 'file', problem: 'tooMany', name: undefined },
    });
    expect(checkHexFiles([file('a.txt', MAX_HEX_FILE_BYTES + 1), file('b.txt')])).toEqual({
      ok: false,
      failure: { kind: 'file', problem: 'tooMany', name: undefined },
    });
  });

  it('名前の終わりが違えば断る（大きさより先）', () => {
    for (const name of ['hello.txt', 'hello.ihx.txt', 'hello', 'hello.ih', 'hellohex', 'hello.hex ', 'hello.i86']) {
      expect(checkHexFiles([file(name, MAX_HEX_FILE_BYTES + 1)])).toEqual({
        ok: false,
        failure: { kind: 'file', problem: 'extension', name },
      });
    }
  });

  it('上限を越えれば断る', () => {
    expect(checkHexFiles([file('big.hex', MAX_HEX_FILE_BYTES + 1)])).toEqual({
      ok: false,
      failure: { kind: 'file', problem: 'tooLarge', name: 'big.hex' },
    });
    expect(MAX_HEX_FILE_BYTES).toBe(1024 * 1024);
  });

  it('選択の欄の accept は、確かめと同じ 2 つの終わり', () => {
    expect(HEX_FILE_ACCEPT).toBe('.ihx,.hex');
  });
});

/** 種類ごとの誤りと、日英の理由（行は 7）。 */
const ERROR_CASES: readonly (readonly [IntelHexError, string, string])[] = [
  [{ kind: 'not-record', line: 7 }, '行が「:」で始まっていません。', 'The line does not start with ":".'],
  [
    { kind: 'syntax', line: 7 },
    'レコードに 16 進の数字でない文字があるか、桁の数が奇数か、短すぎます。',
    'The record has a character that is not hexadecimal or an odd number of digits, or is too short.',
  ],
  [
    { kind: 'length', line: 7, declared: 16, actual: 15 },
    '長さの欄は 16 バイトですが、データは 15 バイトです。',
    'The length field says 16 bytes, but the record has 15 bytes of data.',
  ],
  [
    { kind: 'length', line: 7, declared: 1, actual: 0 },
    '長さの欄は 1 バイトですが、データは 0 バイトです。',
    'The length field says 1 byte, but the record has 0 bytes of data.',
  ],
  [
    { kind: 'length', line: 7, declared: 0, actual: 1 },
    '長さの欄は 0 バイトですが、データは 1 バイトです。',
    'The length field says 0 bytes, but the record has 1 byte of data.',
  ],
  [
    { kind: 'checksum', line: 7, written: 0x0A, expected: 0xF5 },
    'チェックサムが合いません（書かれた値 0x0A、正しい値 0xF5）。',
    'The checksum does not match (written 0x0A, correct value 0xF5).',
  ],
  [
    { kind: 'after-eof', line: 7 },
    '終わりのレコード（01）の後ろに、レコードがあります。',
    'There is a record after the end-of-file record (01).',
  ],
  [
    { kind: 'record-type', line: 7, type: 0x06 },
    '知らない種類のレコードです（0x06）。',
    'Unknown record type (0x06).',
  ],
  [
    { kind: 'record-length', line: 7, type: 0x01, length: 1 },
    '種類 0x01 のレコードのデータは 0 バイトですが、1 バイトあります。',
    'A record of type 0x01 must have 0 bytes of data, but this one has 1.',
  ],
  [
    { kind: 'record-length', line: 7, type: 0x02, length: 3 },
    '種類 0x02 のレコードのデータは 2 バイトですが、3 バイトあります。',
    'A record of type 0x02 must have 2 bytes of data, but this one has 3.',
  ],
  [
    { kind: 'record-length', line: 7, type: 0x03, length: 2 },
    '種類 0x03 のレコードのデータは 4 バイトですが、2 バイトあります。',
    'A record of type 0x03 must have 4 bytes of data, but this one has 2.',
  ],
  [
    { kind: 'record-length', line: 7, type: 0x04, length: 0 },
    '種類 0x04 のレコードのデータは 2 バイトですが、0 バイトあります。',
    'A record of type 0x04 must have 2 bytes of data, but this one has 0.',
  ],
  [
    { kind: 'record-length', line: 7, type: 0x05, length: 5 },
    '種類 0x05 のレコードのデータは 4 バイトですが、5 バイトあります。',
    'A record of type 0x05 must have 4 bytes of data, but this one has 5.',
  ],
  [
    { kind: 'extended-address', line: 7, type: 0x04, value: 0x0001 },
    '拡張アドレスのレコード（0x04）の値が 0x0001 です。0xFFFF を越える番地は使えないので、0 だけを受け付けます。',
    'The extended address record (0x04) has the value 0x0001. Only 0 is accepted, because addresses beyond 0xFFFF cannot be used.',
  ],
  [
    { kind: 'extended-address', line: 7, type: 0x02, value: 0xF000 },
    '拡張アドレスのレコード（0x02）の値が 0xF000 です。0xFFFF を越える番地は使えないので、0 だけを受け付けます。',
    'The extended address record (0x02) has the value 0xF000. Only 0 is accepted, because addresses beyond 0xFFFF cannot be used.',
  ],
  [
    { kind: 'beyond-64k', line: 7, target: 'data', first: 0xFFF8, last: 0x10007 },
    'データの番地 0xFFF8〜0x10007 が 0xFFFF を越えます。',
    'The data at 0xFFF8–0x10007 goes beyond 0xFFFF.',
  ],
  [
    { kind: 'beyond-64k', line: 7, target: 'start', first: 0x12345, last: 0x12345 },
    '開始番地 0x12345 が 0xFFFF を越えます。',
    'The start address 0x12345 is beyond 0xFFFF.',
  ],
  [
    { kind: 'overlap', line: 7, address: 0x00AB, previousLine: 2 },
    '番地 0x00AB には、2 行目で書いています。',
    'Address 0x00AB was already written on line 2.',
  ],
  [
    { kind: 'start-twice', line: 7 },
    '開始番地のレコード（03・05）が 2 つ以上あります。',
    'There is more than one start address record (03 / 05).',
  ],
  [{ kind: 'no-eof', line: 7 }, '終わりのレコード（01）がありません。', 'The end-of-file record (01) is missing.'],
  [{ kind: 'empty', line: 7 }, '載せるデータがありません。', 'There is no data to load.'],
];

describe('describeHexError: 読み込みの誤りの文', () => {
  it.each(ERROR_CASES)('%o', (error, japanese, english) => {
    expect(describeHexError(error, ja.hexLoad)).toBe(`7 行目: ${japanese}`);
    expect(describeHexError(error, en.hexLoad)).toBe(`Line 7: ${english}`);
    expect(describeHexError(error, en.hexLoad)).not.toMatch(JAPANESE);
  });

  it('誤りの種類を、すべて書き分ける', () => {
    const kinds = new Set(ERROR_CASES.map(([error]) => error.kind));
    expect([...kinds].sort()).toEqual(
      [
        'after-eof',
        'beyond-64k',
        'checksum',
        'empty',
        'extended-address',
        'length',
        'no-eof',
        'not-record',
        'overlap',
        'record-length',
        'record-type',
        'start-twice',
        'syntax',
      ].sort(),
    );
    const reasons = new Set(ERROR_CASES.map(([error]) => describeHexError(error, en.hexLoad)));
    expect(reasons.size).toBe(ERROR_CASES.length);
  });

  it('読み込みの返した誤りを、そのまま文にできる（行の番号は 1 始まり）', () => {
    const result = parseIntelHex([dataRecord(0x0100, [1, 2]), dataRecord(0x0101, [3]), EOF_RECORD].join('\n'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(describeHexError(result.error, ja.hexLoad)).toBe('2 行目: 番地 0x0101 には、1 行目で書いています。');
      expect(describeHexError(result.error, en.hexLoad)).toBe('Line 2: Address 0x0101 was already written on line 1.');
    }
  });
});

const FILE_CASES: readonly (readonly [HexFileProblem, string, string])[] = [
  ['extension', '読み込めるのは Intel HEX のファイル（.ihx / .hex）だけです。', 'Only Intel HEX files (.ihx / .hex) can be loaded.'],
  ['tooLarge', 'ファイルが大きすぎます（1 MiB まで）。', 'The file is too large (the limit is 1 MiB).'],
  ['unreadable', 'ファイルを読めませんでした。', 'The file could not be read.'],
];

describe('describeHexLoadFailure: 帯の文', () => {
  it('Intel HEX として読めなければ、名前・行・理由・ボードはそのまま', () => {
    const failure: HexLoadFailure = { kind: 'hex', name: 'hello.ihx', error: { kind: 'no-eof', line: 12 } };
    expect(describeHexLoadFailure(failure, ja.hexLoad)).toBe(
      'hello.ihx を読み込めませんでした。12 行目: 終わりのレコード（01）がありません。ボードはそのままです。',
    );
    expect(describeHexLoadFailure(failure, en.hexLoad)).toBe(
      'Could not load hello.ihx. Line 12: The end-of-file record (01) is missing. The board is unchanged.',
    );
  });

  it.each(FILE_CASES)('ファイルの理由（%s）は、名前と理由', (problem, japanese, english) => {
    const failure: HexLoadFailure = { kind: 'file', problem, name: 'data.bin' };
    expect(describeHexLoadFailure(failure, ja.hexLoad)).toBe(
      `data.bin を読み込めませんでした。${japanese}ボードはそのままです。`,
    );
    expect(describeHexLoadFailure(failure, en.hexLoad)).toBe(
      `Could not load data.bin. ${english} The board is unchanged.`,
    );
  });

  it('2 つ以上なら、名前を出さない', () => {
    const failure: HexLoadFailure = { kind: 'file', problem: 'tooMany', name: undefined };
    expect(describeHexLoadFailure(failure, ja.hexLoad)).toBe(
      'ファイルを読み込めませんでした。ファイルは 1 つだけ落としてください。ボードはそのままです。',
    );
    expect(describeHexLoadFailure(failure, en.hexLoad)).toBe(
      'Could not load the files. Drop only one file. The board is unchanged.',
    );
  });

  it('確かめの結果を、そのまま帯の文にできる', () => {
    const check = checkHexFiles([file('notes.txt')]);
    expect(check?.ok).toBe(false);
    if (check?.ok === false) {
      expect(describeHexLoadFailure(check.failure, en.hexLoad)).toBe(
        'Could not load notes.txt. Only Intel HEX files (.ihx / .hex) can be loaded. The board is unchanged.',
      );
    }
  });

  it('ソースのパネルの、ファイルの名前とバイト数（英語は単数・複数を選ぶ）', () => {
    expect(ja.source.hexFile('hello.ihx', '258')).toBe('hello.ihx · 258 バイト');
    expect(en.source.hexFile('hello.ihx', '258')).toBe('hello.ihx · 258 bytes');
    expect(en.source.hexFile('one.ihx', '1')).toBe('one.ihx · 1 byte');
  });

  it('英語の画面の文に、日本語は無い', () => {
    const texts = [
      en.hexLoad.open,
      en.hexLoad.openTitle,
      en.hexLoad.dropHint,
      en.hexLoad.failedLabel,
      en.hexLoad.dismiss,
      en.source.hexLabel,
      en.source.hexFile('hello.ihx', '1'),
      en.source.hexFile('hello.ihx', '258'),
      en.source.hexOnBoard('hello.ihx'),
      en.source.showEditor,
      en.source.showHex,
      en.source.hexHint,
      en.sampleSelect.hex,
      en.historySearch.draftErrors.lineHex,
    ];
    for (const text of texts) {
      expect(text).not.toMatch(JAPANESE);
    }
  });
});
