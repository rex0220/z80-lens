// ディスクの中のファイルの読み書き（docs/architecture.md S3b-5）。

import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import {
  DISK_FILE_CAPACITY,
  DISK_IMAGE_SIZE,
  buildDisk,
  checkDiskImage,
  createBlankDisk,
  deleteFile,
  diskUsage,
  listFiles,
  readFile,
  readListedFile,
  recordOffset,
  toCpmFileName,
  writeFile,
} from '../../src/disk';
import type { WriteFileResult } from '../../src/disk';

/** 位置ごとに違う値の中身（どこに置いたかが、中身で分かる）。0x1A と 0xE5 は使わない。 */
function content(length: number, seed: number): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index++) {
    bytes[index] = ((index * 31 + (index >> 8) * 7 + seed) % 200) + 0x20;
  }
  return bytes;
}

/** 128 バイトの倍数になるよう、0x1A で埋めたもの。 */
function padded(data: Uint8Array): Uint8Array {
  const result = new Uint8Array(Math.ceil(data.length / 128) * 128).fill(0x1A);
  result.set(data);
  return result;
}

function written(result: WriteFileResult): Uint8Array {
  if (!result.ok) {
    throw new Error(`write failed: ${result.error}`);
  }
  return result.image;
}

/** ディレクトリの `index` 番目の件（32 バイト）。 */
function entry(image: Uint8Array, index: number): number[] {
  const offset = recordOffset(Math.floor(index / 4)) + (index % 4) * 32;
  return [...image.subarray(offset, offset + 32)];
}

function text(value: string): number[] {
  return [...value].map((character) => character.charCodeAt(0));
}

describe('名前（toCpmFileName）', () => {
  it.each([
    ['hello.com', 'HELLO.COM'],
    ['HELLO.COM', 'HELLO.COM'],
    ['ReadMe.txt', 'README.TXT'],
    ['a', 'A'],
    ['notes.', 'NOTES'],
    ['12345678.abc', '12345678.ABC'],
    ['my_prg-1.c', 'MY_PRG-1.C'],
    ['$$$.sub', '$$$.SUB'],
    ['a#b!c.x', 'A#B!C.X'],
  ])('%s → %s', (name, expected) => {
    expect(toCpmFileName(name)).toBe(expected);
  });

  it.each([
    ['名前が空', ''],
    ['名前が空（拡張子だけ）', '.com'],
    ['名前が 9 文字', '123456789.com'],
    ['拡張子が 4 文字', 'page.html'],
    ['`.` が 2 つ', 'a.b.c'],
    ['空白', 'my file.txt'],
    ['ワイルドカード *', 'a*.com'],
    ['ワイルドカード ?', 'a?.com'],
    ['区切り :', 'b:x.com'],
    ['区切り ;', 'a;b'],
    ['区切り =', 'a=b'],
    ['区切り ,', 'a,b'],
    ['区切り <', 'a<b'],
    ['区切り >', 'a>b'],
    ['区切り [', 'a[b'],
    ['区切り ]', 'a]b'],
    ['拡張子に使えない文字', 'a.b c'],
    ['ASCII でない文字', 'メモ.txt'],
    ['大文字にすると SS になる文字', '\u00DF.txt'],
    ['大文字にすると S になる文字', '\u017F.txt'],
    ['大文字にすると I になる文字', '\u0131.com'],
    ['大文字にすると FF になる文字', '\uFB00.bin'],
    ['拡張子の、大文字にすると SS になる文字', 'A.\u00DF'],
    ['8 文字に収まるように見える、大文字にすると増える文字', '123456\u00DF.ABC'],
    ['制御文字', 'a\tb.txt'],
    ['DEL', 'a\u007Fb'],
  ])('使えない: %s', (_name, value) => {
    expect(toCpmFileName(value)).toBeUndefined();
  });
});

describe('イメージの検査と、空のディスク', () => {
  it('大きさが 256,256 バイトのものだけを受ける', () => {
    expect(checkDiskImage(new Uint8Array(DISK_IMAGE_SIZE))).toBeUndefined();
    for (const length of [0, 1, DISK_IMAGE_SIZE - 1, DISK_IMAGE_SIZE + 1, 512_512]) {
      expect(checkDiskImage(new Uint8Array(length))).toEqual({ kind: 'size', expected: 256_256, actual: length });
    }
  });

  it('空のディスクは、全部 0xE5 で、ファイルが無い', () => {
    const disk = createBlankDisk();
    expect(disk).toHaveLength(256_256);
    expect(disk.every((byte) => byte === 0xE5)).toBe(true);
    expect(listFiles(disk)).toEqual([]);
    expect(diskUsage(disk)).toEqual({ usedBlocks: 0, freeBlocks: 241, freeBytes: 246_784, usedEntries: 0, freeEntries: 64 });
  });

  it('大きさの違うイメージを渡すと、どの関数も例外', () => {
    const bad = new Uint8Array(1024);
    expect(() => listFiles(bad)).toThrow(RangeError);
    expect(() => diskUsage(bad)).toThrow(RangeError);
    expect(() => readFile(bad, 'A')).toThrow(RangeError);
    expect(() => deleteFile(bad, 'A')).toThrow(RangeError);
    expect(() => writeFile(bad, 'A', new Uint8Array(1))).toThrow(RangeError);
  });
});

describe('writeFile と readFile', () => {
  it('小さいファイル: ディレクトリの先頭の件と、ブロック 2 に入る', () => {
    const blank = createBlankDisk();
    const data = content(300, 1);
    const result = writeFile(blank, 'hello.com', data);
    expect(result).toMatchObject({ ok: true, name: 'HELLO.COM', replaced: false });
    const disk = written(result);

    expect(entry(disk, 0)).toEqual([
      0x00,
      ...text('HELLO   COM'),
      0, // 件の番号（下位）
      0,
      0, // 件の番号（上位）
      3, // レコードの数（300 バイト = 3 レコード）
      2, // ブロック 2（0・1 はディレクトリ）
      ...new Array<number>(15).fill(0),
    ]);
    expect(entry(disk, 1)).toEqual(new Array<number>(32).fill(0xE5));
    // 中身は、ブロック 2 の先頭（データの領域の 17 番目のレコード）から。終わりは 0x1A で埋める。
    const first = recordOffset(16);
    expect([...disk.subarray(first, first + 128)]).toEqual([...data.subarray(0, 128)]);
    const third = recordOffset(18);
    expect([...disk.subarray(third, third + 128)]).toEqual([...data.subarray(256, 300), ...new Array<number>(84).fill(0x1A)]);
    // 4 番目のレコードからは、手を付けない。
    expect(disk[recordOffset(19)]).toBe(0xE5);

    expect(readFile(disk, 'HELLO.COM')).toEqual(padded(data));
    expect(readFile(disk, 'hello.com')).toEqual(padded(data));
    expect(listFiles(disk)).toEqual([{ name: 'HELLO.COM', size: 384, records: 3 }]);
    expect(diskUsage(disk)).toEqual({ usedBlocks: 1, freeBlocks: 240, freeBytes: 245_760, usedEntries: 1, freeEntries: 63 });
  });

  it('大文字にすると ASCII になる名前で、別のファイルを置き換えない・読まない・消さない', () => {
    // `'\u00DF.txt'.toUpperCase()` は `SS.TXT`。
    expect('\u00DF.txt'.toUpperCase()).toBe('SS.TXT');
    const disk = written(writeFile(createBlankDisk(), 'SS.TXT', content(10, 1)));
    const before = disk.slice();
    expect(writeFile(disk, '\u00DF.txt', content(10, 2))).toEqual({ ok: false, error: 'bad-name' });
    expect(readFile(disk, '\u00DF.txt')).toBeUndefined();
    expect(deleteFile(disk, '\u00DF.txt')).toBeUndefined();
    expect(disk).toEqual(before);
  });

  describe('渡したイメージが Buffer（slice が同じメモリを指す型）でも、書き換えない', () => {
    const original = (): Buffer => Buffer.from(written(writeFile(createBlankDisk(), 'A.TXT', content(10, 1))));

    it('入らなかった置き換え（ディスクがいっぱい）', () => {
      const disk = original();
      const before = new Uint8Array(disk);
      expect(writeFile(disk, 'A.TXT', new Uint8Array(DISK_FILE_CAPACITY + 1))).toEqual({ ok: false, error: 'disk-full' });
      expect(new Uint8Array(disk)).toEqual(before);
      expect(listFiles(disk)).toEqual([{ name: 'A.TXT', size: 128, records: 1 }]);
    });

    it('入った書き込み。返したイメージは、別のメモリ', () => {
      const disk = original();
      const before = new Uint8Array(disk);
      const next = written(writeFile(disk, 'A.TXT', content(10, 2)));
      expect(new Uint8Array(disk)).toEqual(before);
      expect(readFile(next, 'A.TXT')?.[0]).toBe(content(10, 2)[0]);
      next[0] = 0x12;
      expect(new Uint8Array(disk)).toEqual(before);
    });

    it('消す。返したイメージは、別のメモリ', () => {
      const disk = original();
      const before = new Uint8Array(disk);
      const next = deleteFile(disk, 'A.TXT');
      expect(next === undefined ? undefined : listFiles(next)).toEqual([]);
      expect(new Uint8Array(disk)).toEqual(before);
      if (next !== undefined) {
        next[0] = 0x12;
      }
      expect(new Uint8Array(disk)).toEqual(before);
    });
  });

  it('渡したイメージは書き換えない', () => {
    const blank = createBlankDisk();
    const disk = written(writeFile(blank, 'A.TXT', content(10, 1)));
    expect(blank.every((byte) => byte === 0xE5)).toBe(true);
    const copy = disk.slice();
    written(writeFile(disk, 'B.TXT', content(10, 2)));
    expect(deleteFile(disk, 'A.TXT')).toBeDefined();
    expect(disk).toEqual(copy);
  });

  it.each([0, 1, 127, 128, 129, 1023, 1024, 1025, 8192, 16_383, 16_384])('%i バイトの往復', (length) => {
    const data = content(length, 3);
    const disk = written(writeFile(createBlankDisk(), 'F.BIN', data));
    expect(readFile(disk, 'F.BIN')).toEqual(padded(data));
    const records = Math.ceil(length / 128);
    expect(listFiles(disk)).toEqual([{ name: 'F.BIN', size: records * 128, records }]);
    expect(diskUsage(disk).usedBlocks).toBe(Math.ceil(length / 1024));
    expect(diskUsage(disk).usedEntries).toBe(1);
  });

  it('空のファイルは、件が 1 つで、ブロックは無い', () => {
    const disk = written(writeFile(createBlankDisk(), 'EMPTY', new Uint8Array(0)));
    expect(entry(disk, 0)).toEqual([0x00, ...text('EMPTY      '), 0, 0, 0, 0, ...new Array<number>(16).fill(0)]);
    expect(readFile(disk, 'EMPTY')).toEqual(new Uint8Array(0));
  });

  it('16 KB ちょうどは 1 件（レコードの数 128、ブロック 16 個）', () => {
    const disk = written(writeFile(createBlankDisk(), 'FULL.BIN', content(16_384, 5)));
    expect(entry(disk, 0).slice(12)).toEqual([0, 0, 0, 128, ...Array.from({ length: 16 }, (_, at) => 2 + at)]);
    expect(entry(disk, 1)[0]).toBe(0xE5);
  });

  it('16 KB を越えると、件を足す（件の番号が 1 ずつ上がる）', () => {
    const data = content(16_384 * 2 + 1500, 7);
    const disk = written(writeFile(createBlankDisk(), 'BIG.DAT', data));
    expect(entry(disk, 0).slice(12)).toEqual([0, 0, 0, 128, ...Array.from({ length: 16 }, (_, at) => 2 + at)]);
    expect(entry(disk, 1).slice(12)).toEqual([1, 0, 0, 128, ...Array.from({ length: 16 }, (_, at) => 18 + at)]);
    // 1,500 バイト = 12 レコード = 2 ブロック。
    expect(entry(disk, 2).slice(12)).toEqual([2, 0, 0, 12, 34, 35, ...new Array<number>(14).fill(0)]);
    expect(entry(disk, 2).slice(0, 12)).toEqual([0x00, ...text('BIG     DAT')]);
    expect(readFile(disk, 'BIG.DAT')).toEqual(padded(data));
    expect(listFiles(disk)).toEqual([{ name: 'BIG.DAT', size: (256 + 12) * 128, records: 268 }]);
    expect(diskUsage(disk)).toMatchObject({ usedBlocks: 34, usedEntries: 3 });
  });

  it('ディスクいっぱい（241 KB）のファイルが入り、1 バイトでも多いと入らない', () => {
    const data = content(246_784, 9);
    const disk = written(writeFile(createBlankDisk(), 'MAX.BIN', data));
    expect(readFile(disk, 'MAX.BIN')).toEqual(data);
    expect(diskUsage(disk)).toEqual({ usedBlocks: 241, freeBlocks: 0, freeBytes: 0, usedEntries: 16, freeEntries: 48 });
    // 最後の件: 番号 15、241 − 240 = 1 ブロック（8 レコード）。
    expect(entry(disk, 15).slice(12)).toEqual([15, 0, 0, 8, 242, ...new Array<number>(15).fill(0)]);

    expect(writeFile(createBlankDisk(), 'MAX.BIN', content(246_785, 9))).toEqual({ ok: false, error: 'disk-full' });
    expect(writeFile(disk, 'ONE.BIN', content(1, 1))).toEqual({ ok: false, error: 'disk-full' });
    // 空のファイルは、ブロックが要らないので入る。
    expect(writeFile(disk, 'ZERO', new Uint8Array(0))).toMatchObject({ ok: true });
  });

  it('件の番号が 32 以上になる大きさは、このディスクには入らない（上位は、いつも 0）', () => {
    // 32 件 = 512 KB が要る。241 KB のディスクでは、番号は 15 まで。
    const disk = written(writeFile(createBlankDisk(), 'MAX.BIN', content(246_784, 9)));
    for (let index = 0; index < 16; index++) {
      expect(entry(disk, index)[12]).toBe(index);
      expect(entry(disk, index)[14]).toBe(0);
    }
  });

  it('いくつものファイル: 空いているブロックと件を、番号の小さい順に使う', () => {
    let disk = createBlankDisk();
    const a = content(2000, 1); // 2 ブロック
    const b = content(500, 2); // 1 ブロック
    const c = content(3000, 3); // 3 ブロック
    disk = written(writeFile(disk, 'A.BIN', a));
    disk = written(writeFile(disk, 'B.BIN', b));
    disk = written(writeFile(disk, 'C.BIN', c));
    expect(entry(disk, 0).slice(16, 19)).toEqual([2, 3, 0]);
    expect(entry(disk, 1).slice(16, 18)).toEqual([4, 0]);
    expect(entry(disk, 2).slice(16, 20)).toEqual([5, 6, 7, 0]);
    expect(listFiles(disk).map((file) => file.name)).toEqual(['A.BIN', 'B.BIN', 'C.BIN']);

    // B を消すと、件 1 とブロック 4 が空く。次のファイルは、そこから使う。
    const without = deleteFile(disk, 'B.BIN');
    if (without === undefined) {
      throw new Error('B.BIN was not found');
    }
    const d = content(2500, 4); // 3 ブロック
    disk = written(writeFile(without, 'D.BIN', d));
    expect(entry(disk, 1).slice(0, 12)).toEqual([0x00, ...text('D       BIN')]);
    expect(entry(disk, 1).slice(16, 20)).toEqual([4, 8, 9, 0]);
    expect(readFile(disk, 'A.BIN')).toEqual(padded(a));
    expect(readFile(disk, 'C.BIN')).toEqual(padded(c));
    expect(readFile(disk, 'D.BIN')).toEqual(padded(d));
    expect(readFile(disk, 'B.BIN')).toBeUndefined();
  });

  it('同じ名前は置き換える（前のブロックと件は空き、ほかのファイルは変わらない）', () => {
    let disk = createBlankDisk();
    const other = content(1500, 1);
    disk = written(writeFile(disk, 'KEEP.TXT', other));
    disk = written(writeFile(disk, 'DATA.TXT', content(20_000, 2)));
    expect(diskUsage(disk)).toMatchObject({ usedBlocks: 22, usedEntries: 3 });

    const replacement = content(100, 3);
    const result = writeFile(disk, 'data.txt', replacement);
    expect(result).toMatchObject({ ok: true, name: 'DATA.TXT', replaced: true });
    disk = written(result);
    expect(readFile(disk, 'DATA.TXT')).toEqual(padded(replacement));
    expect(readFile(disk, 'KEEP.TXT')).toEqual(padded(other));
    expect(diskUsage(disk)).toMatchObject({ usedBlocks: 3, usedEntries: 2 });
    expect(listFiles(disk)).toEqual([
      { name: 'DATA.TXT', size: 128, records: 1 },
      { name: 'KEEP.TXT', size: 1536, records: 12 },
    ]);
  });

  it('置き換えは、前のファイルの分を空けてから数える（ディスクがいっぱいでも、同じ名前なら書ける）', () => {
    const disk = written(writeFile(createBlankDisk(), 'MAX.BIN', content(246_784, 1)));
    const result = writeFile(disk, 'MAX.BIN', content(246_784, 2));
    expect(result).toMatchObject({ ok: true, replaced: true });
    expect(readFile(written(result), 'MAX.BIN')).toEqual(content(246_784, 2));
  });

  it('ディレクトリがいっぱい（64 件）だと入らない。何も変わらない', () => {
    let disk = createBlankDisk();
    for (let index = 0; index < 64; index++) {
      disk = written(writeFile(disk, `F${index}.X`, content(1, index)));
    }
    expect(diskUsage(disk)).toMatchObject({ usedEntries: 64, freeEntries: 0, usedBlocks: 64 });
    expect(writeFile(disk, 'ONE.MOR', content(1, 1))).toEqual({ ok: false, error: 'directory-full' });
    // 同じ名前の置き換えは、件が空くので入る。
    expect(writeFile(disk, 'F10.X', content(5, 1))).toMatchObject({ ok: true, replaced: true });
    // 2 件が要る大きさは、置き換えでも入らない（空くのは 1 件）。
    expect(writeFile(disk, 'F10.X', content(16_385, 1))).toEqual({ ok: false, error: 'directory-full' });
  });

  it('ブロックが足りても、件が足りなければ入らない', () => {
    let disk = createBlankDisk();
    for (let index = 0; index < 63; index++) {
      disk = written(writeFile(disk, `F${index}.X`, new Uint8Array(0)));
    }
    expect(writeFile(disk, 'TWO.EXT', content(16_385, 1))).toEqual({ ok: false, error: 'directory-full' });
    expect(writeFile(disk, 'ONE.EXT', content(16_384, 1))).toMatchObject({ ok: true });
  });

  it('使えない名前は断る', () => {
    expect(writeFile(createBlankDisk(), 'toolongname.txt', content(1, 1))).toEqual({ ok: false, error: 'bad-name' });
    expect(writeFile(createBlankDisk(), 'a*.txt', content(1, 1))).toEqual({ ok: false, error: 'bad-name' });
    expect(readFile(createBlankDisk(), 'a*.txt')).toBeUndefined();
    expect(deleteFile(createBlankDisk(), 'toolongname.txt')).toBeUndefined();
  });

  it('中身の 0x1A と 0xE5 も、そのまま入る', () => {
    const data = new Uint8Array(256).fill(0xE5);
    data[0] = 0x1A;
    data[255] = 0x1A;
    const disk = written(writeFile(createBlankDisk(), 'RAW.BIN', data));
    expect(readFile(disk, 'RAW.BIN')).toEqual(data);
  });
});

describe('deleteFile', () => {
  it('件の先頭を 0xE5 にするだけ（名前とブロックの中身は残る）', () => {
    const data = content(20_000, 1);
    const disk = written(writeFile(createBlankDisk(), 'GONE.TXT', data));
    const after = deleteFile(disk, 'gone.txt');
    if (after === undefined) {
      throw new Error('not found');
    }
    expect(entry(after, 0)).toEqual([0xE5, ...entry(disk, 0).slice(1)]);
    expect(entry(after, 1)).toEqual([0xE5, ...entry(disk, 1).slice(1)]);
    expect(listFiles(after)).toEqual([]);
    expect(readFile(after, 'GONE.TXT')).toBeUndefined();
    expect(diskUsage(after)).toMatchObject({ usedBlocks: 0, usedEntries: 0 });
    // ディレクトリの 2 つの件の先頭のほかは、何も変わらない。
    let differences = 0;
    for (let index = 0; index < disk.length; index++) {
      if (disk[index] !== after[index]) {
        differences++;
      }
    }
    expect(differences).toBe(2);
  });

  it('無いファイルは undefined', () => {
    const disk = written(writeFile(createBlankDisk(), 'A.TXT', content(1, 1)));
    expect(deleteFile(disk, 'B.TXT')).toBeUndefined();
    expect(deleteFile(disk, 'A')).toBeUndefined();
    expect(deleteFile(disk, 'A.TX')).toBeUndefined();
  });
});

describe('ほかの道具が作ったディスクの読み方', () => {
  /** ディレクトリの `index` 番目に、件をそのまま書く。 */
  function putEntry(image: Uint8Array, index: number, bytes: readonly number[]): void {
    image.set(bytes, recordOffset(Math.floor(index / 4)) + (index % 4) * 32);
  }

  function rawEntry(user: number, name: string, extent: number, records: number, blocks: readonly number[]): number[] {
    return [user, ...text(name), extent % 32, 0, Math.floor(extent / 32), records, ...blocks, ...new Array<number>(16 - blocks.length).fill(0)];
  }

  function putBlock(image: Uint8Array, block: number, fill: number): void {
    for (let index = 0; index < 8; index++) {
      image.fill(fill, recordOffset(block * 8 + index), recordOffset(block * 8 + index) + 128);
    }
  }

  it('ユーザー番号 0 でない件は、一覧に出さず、読まず、消さないが、使っているものとして数える', () => {
    const disk = createBlankDisk();
    putEntry(disk, 0, rawEntry(1, 'OTHER   TXT', 0, 8, [2]));
    putEntry(disk, 1, rawEntry(0, 'MINE    TXT', 0, 8, [3]));
    putBlock(disk, 2, 0x41);
    putBlock(disk, 3, 0x42);
    expect(listFiles(disk)).toEqual([{ name: 'MINE.TXT', size: 1024, records: 8 }]);
    expect(readFile(disk, 'OTHER.TXT')).toBeUndefined();
    expect(deleteFile(disk, 'OTHER.TXT')).toBeUndefined();
    expect(diskUsage(disk)).toMatchObject({ usedBlocks: 2, usedEntries: 2 });

    // 同じ名前をユーザー番号 0 で書いても、ユーザー番号 1 の件とブロックは、そのまま。
    const next = written(writeFile(disk, 'OTHER.TXT', content(2000, 1)));
    expect(entry(next, 0)).toEqual(entry(disk, 0));
    expect(entry(next, 2).slice(16, 19)).toEqual([4, 5, 0]);
    expect(next[recordOffset(16)]).toBe(0x41);
  });

  it('属性のビット（名前のバイトの最上位）は、名前を比べるときに落とす', () => {
    const disk = createBlankDisk();
    const raw = rawEntry(0, 'SYS     COM', 0, 8, [2]);
    raw[9] = (raw[9] ?? 0) | 0x80; // 読み取り専用
    raw[10] = (raw[10] ?? 0) | 0x80; // システム
    putEntry(disk, 0, raw);
    putBlock(disk, 2, 0x55);
    expect(listFiles(disk)).toEqual([{ name: 'SYS.COM', size: 1024, records: 8 }]);
    expect(readFile(disk, 'SYS.COM')).toEqual(new Uint8Array(1024).fill(0x55));
    expect(deleteFile(disk, 'SYS.COM')).toBeDefined();
  });

  it('件がディレクトリの中で逆の順に並んでいても、番号の順に読む', () => {
    const disk = createBlankDisk();
    putEntry(disk, 5, rawEntry(0, 'REV     DAT', 1, 8, [20]));
    putEntry(disk, 9, rawEntry(0, 'REV     DAT', 0, 128, Array.from({ length: 16 }, (_, at) => 30 + at)));
    for (let block = 30; block < 46; block++) {
      putBlock(disk, block, 0x30);
    }
    putBlock(disk, 20, 0x31);
    const data = readFile(disk, 'REV.DAT');
    expect(data).toHaveLength(136 * 128);
    expect(data?.subarray(0, 16_384).every((byte) => byte === 0x30)).toBe(true);
    expect(data?.subarray(16_384).every((byte) => byte === 0x31)).toBe(true);
    expect(listFiles(disk)).toEqual([{ name: 'REV.DAT', size: 136 * 128, records: 136 }]);
  });

  it('件が抜けている・ブロックの番号が無い（0・範囲の外）ところは、0 で埋めて読む', () => {
    const disk = createBlankDisk();
    // 件 0 が無く、件 1 だけ。ブロックは、ディレクトリ（1）・無い（0）・範囲の外（243）・正しい（10）。
    putEntry(disk, 0, rawEntry(0, 'HOLE    DAT', 1, 32, [1, 0, 243, 10]));
    putBlock(disk, 10, 0x77);
    const data = readFile(disk, 'HOLE.DAT');
    expect(data).toHaveLength((128 + 32) * 128);
    expect(data?.subarray(0, (128 + 24) * 128).every((byte) => byte === 0x00)).toBe(true);
    expect(data?.subarray((128 + 24) * 128).every((byte) => byte === 0x77)).toBe(true);
    // 使っているブロックとして数えるのは、正しい番号だけ。
    expect(diskUsage(disk)).toMatchObject({ usedBlocks: 1, usedEntries: 1 });
  });

  it('件の番号は、下位（0〜31）+ 32 × 上位', () => {
    const disk = createBlankDisk();
    putEntry(disk, 0, rawEntry(0, 'HIGH    DAT', 33, 4, [2]));
    expect(entry(disk, 0).slice(12, 16)).toEqual([1, 0, 1, 4]);
    putBlock(disk, 2, 0x66);
    expect(listFiles(disk)).toEqual([{ name: 'HIGH.DAT', size: (33 * 128 + 4) * 128, records: 33 * 128 + 4 }]);
    const data = readFile(disk, 'HIGH.DAT');
    expect(data).toHaveLength((33 * 128 + 4) * 128);
    expect(data?.subarray(0, 33 * 128 * 128).every((byte) => byte === 0x00)).toBe(true);
    expect(data?.subarray(33 * 128 * 128).every((byte) => byte === 0x66)).toBe(true);
  });

  it('レコードの数が 128 を越える値は、128 として読む', () => {
    const disk = createBlankDisk();
    putEntry(disk, 0, rawEntry(0, 'OVER    DAT', 0, 200, [2]));
    expect(listFiles(disk)).toEqual([{ name: 'OVER.DAT', size: 16_384, records: 128 }]);
    expect(readFile(disk, 'OVER.DAT')).toHaveLength(16_384);
  });

  it('でたらめな中身のイメージでも、例外を出さない', () => {
    let seed = 12_345;
    const random = (): number => {
      seed = (seed * 1_103_515_245 + 12_345) & 0x7FFF_FFFF;
      return (seed >> 16) & 0xFF;
    };
    for (let round = 0; round < 20; round++) {
      const disk = new Uint8Array(DISK_IMAGE_SIZE);
      for (let index = 0; index < disk.length; index++) {
        disk[index] = random();
      }
      const files = listFiles(disk);
      for (const file of files) {
        expect(file.size).toBe(file.records * 128);
        readFile(disk, file.name);
      }
      const usage = diskUsage(disk);
      expect(usage.usedBlocks + usage.freeBlocks).toBe(241);
      expect(usage.usedEntries + usage.freeEntries).toBe(64);
      const result = writeFile(disk, 'NEW.TXT', content(100, round));
      if (result.ok) {
        expect(readFile(result.image, 'NEW.TXT')).toEqual(padded(content(100, round)));
      }
    }
  });
});

describe('readListedFile（一覧の名前そのままで読む）', () => {
  /** ディレクトリの `index` 番目の件の名前の、`at` 文字目（0 から）を書き換える。 */
  function renameAt(image: Uint8Array, index: number, at: number, code: number): void {
    image[recordOffset(Math.floor(index / 4)) + (index % 4) * 32 + 1 + at] = code;
  }

  it('大文字の名前は、readFile と同じ中身', () => {
    const data = content(300, 5);
    const disk = buildDisk([{ name: 'DATA.BIN', data }]);
    expect(readListedFile(disk, 'DATA.BIN')).toEqual(padded(data));
    expect(readListedFile(disk, 'DATA.BIN')).toEqual(readFile(disk, 'DATA.BIN'));
    expect(readListedFile(disk, 'DATA.BIN')).not.toBe(readListedFile(disk, 'DATA.BIN'));
  });

  it('名前を大文字にしない（一覧に無い書き方では、読めない）', () => {
    const disk = buildDisk([{ name: 'DATA.BIN', data: content(10, 1) }]);
    expect(readFile(disk, 'data.bin')).toBeDefined();
    expect(readListedFile(disk, 'data.bin')).toBeUndefined();
    expect(readListedFile(disk, 'DATA')).toBeUndefined();
    expect(readListedFile(disk, '')).toBeUndefined();
    expect(readListedFile(createBlankDisk(), 'DATA.BIN')).toBeUndefined();
  });

  it('大文字と小文字だけが違う 2 つのファイルを、取り違えない', () => {
    const disk = buildDisk([
      { name: 'A.TXT', data: Uint8Array.of(0x41) },
      { name: 'B.TXT', data: Uint8Array.of(0x42) },
    ]);
    // プログラムが、小文字の名前で作ったファイル（BDOS は、FCB の名前を大文字にしない）。
    renameAt(disk, 1, 0, 0x61);
    expect(listFiles(disk).map(({ name }) => name)).toEqual(['A.TXT', 'a.TXT']);
    expect(readListedFile(disk, 'A.TXT')?.[0]).toBe(0x41);
    expect(readListedFile(disk, 'a.TXT')?.[0]).toBe(0x42);
    expect(readListedFile(disk, 'a.TXT')).toHaveLength(128);
    // readFile は、どちらの書き方でも、大文字のほう。
    expect(readFile(disk, 'a.TXT')?.[0]).toBe(0x41);
  });

  it('小文字の名前のファイルしか無くても、読める', () => {
    const data = content(200, 9);
    const disk = buildDisk([{ name: 'LOWER.TXT', data }]);
    for (let at = 0; at < 5; at++) {
      renameAt(disk, 0, at, 'lower'.charCodeAt(at));
    }
    expect(listFiles(disk).map(({ name }) => name)).toEqual(['lower.TXT']);
    expect(readFile(disk, 'lower.TXT')).toBeUndefined();
    expect(readListedFile(disk, 'LOWER.TXT')).toBeUndefined();
    expect(readListedFile(disk, 'lower.TXT')).toEqual(padded(data));
  });

  it('一覧のどの名前でも、一覧の大きさと同じ長さを読む（件が 2 つ以上のファイルも）', () => {
    const big = content(16 * 1024 + 300, 3);
    const disk = buildDisk([
      { name: 'BIG.DAT', data: big },
      { name: 'EMPTY', data: new Uint8Array(0) },
      { name: 'ONE.TXT', data: content(128, 7) },
    ]);
    for (const { name, size } of listFiles(disk)) {
      expect(readListedFile(disk, name), name).toHaveLength(size);
    }
    expect(readListedFile(disk, 'BIG.DAT')).toEqual(padded(big));
    expect(readListedFile(disk, 'EMPTY')).toEqual(new Uint8Array(0));
  });

  it('ユーザー番号 0 でない件は、読まない。イメージは変えない。大きさの違うイメージは例外', () => {
    const disk = buildDisk([{ name: 'MINE.TXT', data: content(10, 2) }]);
    const before = Uint8Array.from(disk);
    expect(readListedFile(disk, 'MINE.TXT')).toBeDefined();
    expect(disk).toEqual(before);
    disk[recordOffset(0)] = 1;
    expect(readListedFile(disk, 'MINE.TXT')).toBeUndefined();
    expect(() => readListedFile(new Uint8Array(10), 'MINE.TXT')).toThrow();
  });
});

describe('buildDisk', () => {
  it('渡した順に書いたディスクを作る', () => {
    const files = [
      { name: 'hello.com', data: content(700, 1) },
      { name: 'readme.txt', data: content(90, 2) },
    ];
    const disk = buildDisk(files);
    expect(listFiles(disk)).toEqual([
      { name: 'HELLO.COM', size: 768, records: 6 },
      { name: 'README.TXT', size: 128, records: 1 },
    ]);
    expect(readFile(disk, 'README.TXT')).toEqual(padded(content(90, 2)));
    expect(entry(disk, 0).slice(1, 12)).toEqual(text('HELLO   COM'));
  });

  it('何も渡さなければ、空のディスク', () => {
    expect(buildDisk([])).toEqual(createBlankDisk());
  });

  it('入らないものがあれば例外', () => {
    expect(() => buildDisk([{ name: 'bad name', data: new Uint8Array(1) }])).toThrow(/bad name.*bad-name/);
    expect(() => buildDisk([{ name: 'big.bin', data: new Uint8Array(246_785) }])).toThrow(/disk-full/);
  });
});
