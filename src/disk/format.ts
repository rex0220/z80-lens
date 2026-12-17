// ディスクの形（docs/architecture.md S3b-5）。
//
// 8 インチ・片面・単密度の、CP/M の標準の形（cpmtools の定義 `ibm-3740` と同じ並び）。イメージは、
// トラック 0 のセクタ 1 から順に並べた、ヘッダの無い生のセクタ。OS（os/cpm/）と、同じ値を使う。

/** トラックの数。 */
export const DISK_TRACKS = 77;

/** 1 トラックのセクタの数（番号は 1〜26）。 */
export const DISK_SECTORS_PER_TRACK = 26;

/** 1 セクタ（CP/M の 1 レコード）のバイト数。 */
export const DISK_RECORD_SIZE = 128;

/** イメージのバイト数（77 × 26 × 128 = 256,256）。 */
export const DISK_IMAGE_SIZE = DISK_TRACKS * DISK_SECTORS_PER_TRACK * DISK_RECORD_SIZE;

/** 先頭の、ファイルに使わないトラックの数（システム用。この OS は使わない）。 */
export const DISK_RESERVED_TRACKS = 2;

/** 割り当ての単位（ブロック）のバイト数。 */
export const DISK_BLOCK_SIZE = 1024;

/** 1 ブロックのレコードの数。 */
export const DISK_RECORDS_PER_BLOCK = DISK_BLOCK_SIZE / DISK_RECORD_SIZE;

/** ブロックの数（データの領域 75 トラック = 249,600 バイトから、端数を捨てた 243）。 */
export const DISK_BLOCK_COUNT = 243;

/** ディレクトリの件の数。 */
export const DISK_DIRECTORY_ENTRIES = 64;

/** ディレクトリの 1 件のバイト数。 */
export const DISK_DIRECTORY_ENTRY_SIZE = 32;

/** ディレクトリが使うブロックの数（先頭の 2 つ。64 件 × 32 バイト = 2,048 バイト）。 */
export const DISK_DIRECTORY_BLOCKS = (DISK_DIRECTORY_ENTRIES * DISK_DIRECTORY_ENTRY_SIZE) / DISK_BLOCK_SIZE;

/** ディレクトリの 1 件が持つブロックの番号の数（1 件で 16 KB まで）。 */
export const DISK_BLOCKS_PER_EXTENT = 16;

/** ディレクトリの 1 件が持てるレコードの数（128 = 16 KB）。 */
export const DISK_RECORDS_PER_EXTENT = DISK_BLOCKS_PER_EXTENT * DISK_RECORDS_PER_BLOCK;

/** ファイルに使えるバイト数（241 ブロック = 246,784 バイト）。 */
export const DISK_FILE_CAPACITY = (DISK_BLOCK_COUNT - DISK_DIRECTORY_BLOCKS) * DISK_BLOCK_SIZE;

/** 使っていないところを埋める値。ディレクトリの件の先頭がこの値なら、空いている。 */
export const DISK_EMPTY_BYTE = 0xE5;

/** ファイルの終わりを埋める値（CP/M のテキストの終わりの印、Ctrl+Z）。 */
export const DISK_PADDING_BYTE = 0x1A;

/** スキュー（トラックの中で、続きのレコードを、いくつ先のセクタに置くか）。 */
export const DISK_SKEW = 6;

/**
 * スキューの表。トラックの中の `n` 番目（0〜25）のレコードが入る、セクタの番号（1〜26）。
 *
 * 6 つ先へ進み、使ったセクタに当たったら次の空きへずらす、の繰り返し（8 インチの CP/M の標準の表）。
 */
export const DISK_SKEW_TABLE: readonly number[] = Object.freeze([
  1, 7, 13, 19, 25, 5, 11, 17, 23, 3, 9, 15, 21, 2, 8, 14, 20, 26, 6, 12, 18, 24, 4, 10, 16, 22,
]);

/**
 * データの領域の `record` 番目（0 から）のレコードの、イメージの中の位置。
 *
 * @throws `record` が、データの領域（75 トラック × 26 レコード）の外の場合。
 */
export function recordOffset(record: number): number {
  const limit = (DISK_TRACKS - DISK_RESERVED_TRACKS) * DISK_SECTORS_PER_TRACK;
  if (!Number.isInteger(record) || record < 0 || record >= limit) {
    throw new RangeError(`Record must be an integer in 0-${limit - 1}: ${record}`);
  }
  const track = DISK_RESERVED_TRACKS + Math.floor(record / DISK_SECTORS_PER_TRACK);
  const sector = DISK_SKEW_TABLE[record % DISK_SECTORS_PER_TRACK] ?? 1;
  return (track * DISK_SECTORS_PER_TRACK + (sector - 1)) * DISK_RECORD_SIZE;
}

/** ブロック `block` の `index` 番目（0〜7）のレコードの、イメージの中の位置。 */
export function blockRecordOffset(block: number, index: number): number {
  return recordOffset(block * DISK_RECORDS_PER_BLOCK + index);
}
