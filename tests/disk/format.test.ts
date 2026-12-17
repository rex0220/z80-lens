// ディスクの形（docs/architecture.md S3b-5）。

import { describe, expect, it } from 'vitest';
import { DISK_BLANK_BYTE, DISK_MEDIUM_SIZE, DISK_SECTORS_PER_TRACK as CORE_SECTORS, DISK_SECTOR_SIZE, DISK_TRACK_COUNT } from '../../src/core';
import {
  DISK_BLOCKS_PER_EXTENT,
  DISK_BLOCK_COUNT,
  DISK_BLOCK_SIZE,
  DISK_DIRECTORY_BLOCKS,
  DISK_DIRECTORY_ENTRIES,
  DISK_DIRECTORY_ENTRY_SIZE,
  DISK_EMPTY_BYTE,
  DISK_FILE_CAPACITY,
  DISK_IMAGE_SIZE,
  DISK_PADDING_BYTE,
  DISK_RECORDS_PER_BLOCK,
  DISK_RECORDS_PER_EXTENT,
  DISK_RECORD_SIZE,
  DISK_RESERVED_TRACKS,
  DISK_SECTORS_PER_TRACK,
  DISK_SKEW,
  DISK_SKEW_TABLE,
  DISK_TRACKS,
  blockRecordOffset,
  recordOffset,
} from '../../src/disk';

describe('ディスクの形', () => {
  it('8 インチ・片面・単密度の値', () => {
    expect({
      tracks: DISK_TRACKS,
      sectors: DISK_SECTORS_PER_TRACK,
      record: DISK_RECORD_SIZE,
      image: DISK_IMAGE_SIZE,
      reserved: DISK_RESERVED_TRACKS,
      blockSize: DISK_BLOCK_SIZE,
      blocks: DISK_BLOCK_COUNT,
      entries: DISK_DIRECTORY_ENTRIES,
      entrySize: DISK_DIRECTORY_ENTRY_SIZE,
      directoryBlocks: DISK_DIRECTORY_BLOCKS,
      blocksPerExtent: DISK_BLOCKS_PER_EXTENT,
      recordsPerBlock: DISK_RECORDS_PER_BLOCK,
      recordsPerExtent: DISK_RECORDS_PER_EXTENT,
      capacity: DISK_FILE_CAPACITY,
      empty: DISK_EMPTY_BYTE,
      padding: DISK_PADDING_BYTE,
      skew: DISK_SKEW,
    }).toEqual({
      tracks: 77,
      sectors: 26,
      record: 128,
      image: 256_256,
      reserved: 2,
      blockSize: 1024,
      blocks: 243,
      entries: 64,
      entrySize: 32,
      directoryBlocks: 2,
      blocksPerExtent: 16,
      recordsPerBlock: 8,
      recordsPerExtent: 128,
      capacity: 246_784,
      empty: 0xE5,
      padding: 0x1A,
      skew: 6,
    });
  });

  it('ブロックの数は、データの領域（75 トラック）に入る 1 KB の数（端数は捨てる）', () => {
    const dataBytes = (DISK_TRACKS - DISK_RESERVED_TRACKS) * DISK_SECTORS_PER_TRACK * DISK_RECORD_SIZE;
    expect(dataBytes).toBe(249_600);
    expect(DISK_BLOCK_COUNT).toBe(Math.floor(dataBytes / DISK_BLOCK_SIZE));
    // 8 ビットのブロックの番号で足りる（ディレクトリの 1 件に 16 個）。
    expect(DISK_BLOCK_COUNT).toBeLessThan(256);
  });

  it('仮想ディスクのデバイス（core）と、大きさ・セクタ・空きの値が同じ', () => {
    expect(DISK_IMAGE_SIZE).toBe(DISK_MEDIUM_SIZE);
    expect(DISK_TRACKS).toBe(DISK_TRACK_COUNT);
    expect(DISK_SECTORS_PER_TRACK).toBe(CORE_SECTORS);
    expect(DISK_RECORD_SIZE).toBe(DISK_SECTOR_SIZE);
    expect(DISK_EMPTY_BYTE).toBe(DISK_BLANK_BYTE);
  });
});

describe('スキューの表', () => {
  it('8 インチの CP/M の標準の表', () => {
    expect(DISK_SKEW_TABLE).toEqual([
      1, 7, 13, 19, 25, 5, 11, 17, 23, 3, 9, 15, 21, 2, 8, 14, 20, 26, 6, 12, 18, 24, 4, 10, 16, 22,
    ]);
    expect(Object.isFrozen(DISK_SKEW_TABLE)).toBe(true);
  });

  it('作り方の式（6 つ先へ進み、使ったセクタに当たったら次の空きへ）から出したものと同じ', () => {
    const used = new Array<boolean>(DISK_SECTORS_PER_TRACK).fill(false);
    const table: number[] = [];
    let at = 0;
    for (let index = 0; index < DISK_SECTORS_PER_TRACK; index++) {
      while (used[at] === true) {
        at = (at + 1) % DISK_SECTORS_PER_TRACK;
      }
      used[at] = true;
      table.push(at + 1);
      at = (at + DISK_SKEW) % DISK_SECTORS_PER_TRACK;
    }
    expect(table).toEqual([...DISK_SKEW_TABLE]);
  });

  it('1〜26 を、ちょうど 1 回ずつ', () => {
    expect([...DISK_SKEW_TABLE].sort((a, b) => a - b)).toEqual(Array.from({ length: 26 }, (_, index) => index + 1));
  });
});

describe('recordOffset（データの領域のレコードの位置）', () => {
  it('先頭のレコードは、トラック 2 のセクタ 1', () => {
    expect(recordOffset(0)).toBe(2 * 26 * 128);
  });

  it('次のレコードは、スキューで、セクタ 7', () => {
    expect(recordOffset(1)).toBe((2 * 26 + 6) * 128);
    expect(recordOffset(13)).toBe((2 * 26 + 1) * 128); // 14 番目はセクタ 2
    expect(recordOffset(25)).toBe((2 * 26 + 21) * 128); // 26 番目はセクタ 22
  });

  it('27 番目のレコードは、次のトラックのセクタ 1', () => {
    expect(recordOffset(26)).toBe(3 * 26 * 128);
    expect(recordOffset(27)).toBe((3 * 26 + 6) * 128);
  });

  it('すべてのレコードが、データの領域の別々のセクタに入る', () => {
    const count = 75 * 26;
    const offsets = new Set<number>();
    for (let record = 0; record < count; record++) {
      const offset = recordOffset(record);
      expect(offset % 128).toBe(0);
      expect(offset).toBeGreaterThanOrEqual(2 * 26 * 128);
      expect(offset).toBeLessThan(DISK_IMAGE_SIZE);
      offsets.add(offset);
    }
    expect(offsets.size).toBe(count);
  });

  it('範囲の外は断る', () => {
    for (const record of [-1, 75 * 26, 1.5, Number.NaN]) {
      expect(() => recordOffset(record)).toThrow(RangeError);
    }
    expect(recordOffset(75 * 26 - 1)).toBe((76 * 26 + 21) * 128);
  });

  it('ブロックは 8 レコード（ブロック 1 の先頭は、9 番目のレコード）', () => {
    expect(blockRecordOffset(0, 0)).toBe(recordOffset(0));
    expect(blockRecordOffset(1, 0)).toBe(recordOffset(8));
    expect(blockRecordOffset(2, 7)).toBe(recordOffset(23));
    expect(blockRecordOffset(242, 7)).toBe(recordOffset(1943));
  });
});
