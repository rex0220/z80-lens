import { describe, expect, it } from 'vitest';
import { DISK_FILE_CAPACITY, DISK_IMAGE_SIZE, createBlankDisk } from '../../../src/disk';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import {
  DISK_IMAGE_ACCEPT,
  DISK_IMAGE_EXTENSIONS,
  DRIVE_LETTERS,
  buildDiskView,
  checkHostFile,
  checkImageFile,
  diskImageFileName,
  driveLetter,
} from '../../../src/ui/model/disk-view';
import { INITIAL_DISK_NAMES } from '../../helpers/initial-disk';

// ディスクのパネルに出すものと、ホストのファイルの確かめ（docs/architecture.md S3b-8 (a)(b)）。

const KIT = buildCpmKit(CPM_PARTS);

describe('ドライブの文字', () => {
  it('0 が A、1 が B。範囲の外は ?', () => {
    expect(DRIVE_LETTERS).toEqual(['A', 'B']);
    expect([0, 1, 2, -1, 0.5].map(driveLetter)).toEqual(['A', 'B', '?', '?', '?']);
  });
});

describe('保存するときの名前', () => {
  it('初期ディスク・空のディスクは、ドライブの文字（小文字）を入れた名前', () => {
    expect(diskImageFileName({ kind: 'initial' }, 0)).toBe('z80-lens-a.img');
    expect(diskImageFileName({ kind: 'blank' }, 1)).toBe('z80-lens-b.img');
    expect(diskImageFileName({ kind: 'blank' }, 0)).toBe('z80-lens-a.img');
  });

  it.each([
    ['work.img', 'work.img'],
    ['WORK.IMG', 'WORK.IMG'],
    ['games.dsk', 'games.dsk'],
    ['Games.DSK', 'Games.DSK'],
    ['disk', 'disk.img'],
    ['disk.bin', 'disk.bin.img'],
    ['img', 'img.img'],
    ['a.img.txt', 'a.img.txt.img'],
  ])('開いたイメージ %s は %s（イメージの拡張子が無ければ .img を足す）', (name, expected) => {
    expect(diskImageFileName({ kind: 'image', name }, 0)).toBe(expected);
    expect(diskImageFileName({ kind: 'image', name }, 1)).toBe(expected);
  });

  it('イメージの拡張子は .img と .dsk（欄の accept も同じ）', () => {
    expect(DISK_IMAGE_EXTENSIONS).toEqual(['.img', '.dsk']);
    expect(DISK_IMAGE_ACCEPT).toBe('.img,.dsk');
  });
});

describe('ディスクの中身', () => {
  it('初期ディスク: ファイル（名前の順）と、空き', () => {
    const view = buildDiskView(KIT.createInitialDisk());
    expect(view.files.map(({ name }) => name)).toEqual(INITIAL_DISK_NAMES);
    for (const file of view.files) {
      expect(file.size).toBeGreaterThan(0);
      expect(file.size % 128).toBe(0);
    }
    const blocks = view.files.reduce((sum, file) => sum + Math.ceil(file.size / 1024), 0);
    expect(view.freeBytes).toBe(DISK_FILE_CAPACITY - blocks * 1024);
  });

  it('空のディスク: ファイルは無く、空きは 241 KB', () => {
    expect(buildDiskView(createBlankDisk())).toEqual({ files: [], freeBytes: 241 * 1024 });
    expect(DISK_FILE_CAPACITY).toBe(241 * 1024);
  });

  it('でたらめな中身のイメージでも、例外を出さずに作る', () => {
    const image = new Uint8Array(DISK_IMAGE_SIZE);
    let seed = 12345;
    for (let index = 0; index < image.length; index++) {
      seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF;
      image[index] = seed >>> 16;
    }
    const view = buildDiskView(image);
    expect(view.freeBytes).toBeGreaterThanOrEqual(0);
    expect(view.freeBytes).toBeLessThanOrEqual(DISK_FILE_CAPACITY);
    for (const file of view.files) {
      expect(file.name).toMatch(/^[\x21-\x7E]+$/);
      expect(Number.isInteger(file.size)).toBe(true);
    }
    // 全部 0 のイメージ（ユーザー 0 の、名前が 0x00 の件が並ぶ）も。
    expect(() => buildDiskView(new Uint8Array(DISK_IMAGE_SIZE))).not.toThrow();
  });
});

describe('開く前の確かめ（イメージ）', () => {
  it('大きさが 256,256 バイトなら開ける（名前は見ない）', () => {
    expect(DISK_IMAGE_SIZE).toBe(256_256);
    expect(checkImageFile({ name: 'a.img', size: 256_256 })).toBeUndefined();
    expect(checkImageFile({ name: 'notes.txt', size: 256_256 })).toBeUndefined();
  });

  it.each([0, 256_255, 256_257, 1_474_560])('%i バイトは開けない（決まった大きさと、実際の大きさを返す）', (size) => {
    expect(checkImageFile({ name: 'a.img', size })).toEqual({ expected: 256_256, actual: size });
  });
});

describe('入れる前の確かめ（ファイル）', () => {
  it.each([
    ['hello.com', 'HELLO.COM'],
    ['README', 'README'],
    ['a.b', 'A.B'],
    ['12345678.123', '12345678.123'],
    ['my-file_.txt', 'MY-FILE_.TXT'],
  ])('%s は %s として入れられる', (name, expected) => {
    expect(checkHostFile({ name, size: 100 })).toEqual({ ok: true, name: expected });
  });

  it.each(['123456789.txt', 'a.html', '', '.txt', 'a b.txt', 'a*.txt', 'メモ.txt', 'a.b.c'])(
    '%j は、名前が使えない',
    (name) => {
      expect(checkHostFile({ name, size: 100 })).toEqual({ ok: false, error: 'bad-name' });
    },
  );

  it('空のディスクに入る大きさ（241 KB）までは通し、越えたら入らない', () => {
    expect(checkHostFile({ name: 'a.bin', size: 0 })).toEqual({ ok: true, name: 'A.BIN' });
    expect(checkHostFile({ name: 'a.bin', size: DISK_FILE_CAPACITY })).toEqual({ ok: true, name: 'A.BIN' });
    expect(checkHostFile({ name: 'a.bin', size: DISK_FILE_CAPACITY + 1 })).toEqual({ ok: false, error: 'disk-full' });
  });

  it('名前が使えず、大きすぎもするときは、名前のほうを知らせる', () => {
    expect(checkHostFile({ name: 'too-long-name.txt', size: DISK_FILE_CAPACITY + 1 })).toEqual({ ok: false, error: 'bad-name' });
  });
});
