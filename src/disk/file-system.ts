// ディスクのイメージの中のファイルの読み書き（CP/M 2.2 のディレクトリの形。docs/architecture.md S3b-5）。
//
// ディレクトリの 1 件（32 バイト）:
//   +0      ユーザー番号（0〜15）。0xE5 なら空き
//   +1〜8   名前、+9〜11 拡張子（空白で埋める。各バイトの最上位は属性。`writeFile` が書く名前は大文字。
//           プログラムが BDOS で作った件は、FCB の名前のまま〈小文字のこともある〉）
//   +12     件の番号の下位（0〜31）、+14 件の番号の上位（番号 = 下位 + 32 × 上位）
//   +15     この件のレコードの数（0〜128）
//   +16〜31 ブロックの番号（8 ビット × 16。0 は「無い」）
// 1 件で 16 KB（128 レコード）まで。大きいファイルは、番号を 1 ずつ上げた件を足す。
//
// どの関数も、渡したイメージを書き換えない（変えるものは、新しいイメージを返す）。ユーザー番号 0 のファイル
// だけを扱う。ほかの番号の件は、一覧に出さず、消さないが、使っているブロックと件としては数える。

import { FILE_NAME_FIELD_LENGTH, decodeFileName, encodeFileName } from './file-name';
import {
  DISK_BLOCKS_PER_EXTENT,
  DISK_BLOCK_COUNT,
  DISK_BLOCK_SIZE,
  DISK_DIRECTORY_BLOCKS,
  DISK_DIRECTORY_ENTRIES,
  DISK_DIRECTORY_ENTRY_SIZE,
  DISK_EMPTY_BYTE,
  DISK_IMAGE_SIZE,
  DISK_PADDING_BYTE,
  DISK_RECORDS_PER_BLOCK,
  DISK_RECORDS_PER_EXTENT,
  DISK_RECORD_SIZE,
  blockRecordOffset,
  recordOffset,
} from './format';

const ENTRY_USER = 0;
const ENTRY_NAME = 1;
const ENTRY_EXTENT_LOW = 12;
const ENTRY_EXTENT_HIGH = 14;
const ENTRY_RECORD_COUNT = 15;
const ENTRY_BLOCKS = 16;

/** 件の番号の下位に入る数（0〜31）。 */
const EXTENT_LOW_COUNT = 32;

/** 扱うユーザー番号。 */
const USER = 0;

/** イメージとして使えない理由。 */
export interface DiskImageProblem {
  /** 大きさが違う。 */
  readonly kind: 'size';
  readonly expected: number;
  readonly actual: number;
}

/** ディスクの中のファイル 1 つ。 */
export interface DiskFile {
  /**
   * `NAME.EXT` の形（拡張子が空なら `NAME`）。ディレクトリにある文字のまま: 大文字と小文字を変えない
   * （`out.txt` と `OUT.TXT` は、別のファイル）。
   */
  readonly name: string;
  /** バイト数（レコードの数 × 128。CP/M は、128 バイトの単位でしか大きさを持たない）。 */
  readonly size: number;
  /** レコードの数。 */
  readonly records: number;
}

/** ディスクの使われ方。 */
export interface DiskUsage {
  /** ファイルが使っているブロックの数（ディレクトリの 2 つは含まない）。 */
  readonly usedBlocks: number;
  /** 空いているブロックの数。 */
  readonly freeBlocks: number;
  /** 空いているバイト数（空いているブロック × 1,024）。 */
  readonly freeBytes: number;
  /** 使っているディレクトリの件の数。 */
  readonly usedEntries: number;
  /** 空いているディレクトリの件の数。 */
  readonly freeEntries: number;
}

/** 書けなかった理由。 */
export type WriteFileError =
  /** 名前が、8 文字 + 3 文字に収まらない、使えない文字がある。 */
  | 'bad-name'
  /** 空いているブロックが足りない。 */
  | 'disk-full'
  /** 空いているディレクトリの件が足りない。 */
  | 'directory-full';

export type WriteFileResult =
  | {
      readonly ok: true;
      /** 書いた後のイメージ（新しい配列）。 */
      readonly image: Uint8Array;
      /** 書いた名前（`NAME.EXT` の形）。 */
      readonly name: string;
      /** 同じ名前のファイルがあって、置き換えたか。 */
      readonly replaced: boolean;
    }
  | { readonly ok: false; readonly error: WriteFileError };

/**
 * イメージとして使えるかを見る。見るのは大きさだけ（中身が別の形でも、見分ける印が無い）。
 *
 * @returns 使えるなら undefined。
 */
export function checkDiskImage(bytes: ArrayLike<number>): DiskImageProblem | undefined {
  return bytes.length === DISK_IMAGE_SIZE
    ? undefined
    : { kind: 'size', expected: DISK_IMAGE_SIZE, actual: bytes.length };
}

/** 空のディスク（全部 `0xE5`）。 */
export function createBlankDisk(): Uint8Array {
  return new Uint8Array(DISK_IMAGE_SIZE).fill(DISK_EMPTY_BYTE);
}

function assertImage(image: Uint8Array): void {
  if (image.length !== DISK_IMAGE_SIZE) {
    throw new RangeError(`Disk image must be ${DISK_IMAGE_SIZE} bytes: ${image.length}`);
  }
}

/**
 * イメージの写し（別のメモリの、普通の `Uint8Array`）。`slice()` は使わない: `Uint8Array` を継いだ型
 * （Node.js の `Buffer`）の `slice()` は、同じメモリを指すので、渡したイメージを書き換えてしまう。
 */
function copyOf(image: Uint8Array): Uint8Array {
  return new Uint8Array(image);
}

/** ディレクトリの `index` 番目（0〜63）の件の、イメージの中の位置。 */
function entryOffset(index: number): number {
  const position = index * DISK_DIRECTORY_ENTRY_SIZE;
  return recordOffset(Math.floor(position / DISK_RECORD_SIZE)) + (position % DISK_RECORD_SIZE);
}

interface Entry {
  /** イメージの中の位置。 */
  readonly offset: number;
  readonly user: number;
  /** 件の番号（下位 + 32 × 上位）。 */
  readonly extent: number;
  /** レコードの数（128 を越える値は 128 として読む）。 */
  readonly records: number;
  /** ブロックの番号（16 個）。 */
  readonly blocks: readonly number[];
}

/** 使っている件（先頭が `0xE5` でないもの）を、ディレクトリの順に読む。 */
function readEntries(image: Uint8Array): Entry[] {
  const entries: Entry[] = [];
  for (let index = 0; index < DISK_DIRECTORY_ENTRIES; index++) {
    const offset = entryOffset(index);
    const user = image[offset + ENTRY_USER] ?? DISK_EMPTY_BYTE;
    if (user === DISK_EMPTY_BYTE) {
      continue;
    }
    const low = (image[offset + ENTRY_EXTENT_LOW] ?? 0) & (EXTENT_LOW_COUNT - 1);
    const high = (image[offset + ENTRY_EXTENT_HIGH] ?? 0) & 0x3F;
    entries.push({
      offset,
      user,
      extent: low + EXTENT_LOW_COUNT * high,
      records: Math.min(image[offset + ENTRY_RECORD_COUNT] ?? 0, DISK_RECORDS_PER_EXTENT),
      blocks: Array.from({ length: DISK_BLOCKS_PER_EXTENT }, (_, at) => image[offset + ENTRY_BLOCKS + at] ?? 0),
    });
  }
  return entries;
}

/** 件の名前（11 バイト。属性のビットは落とす）が `field` と同じか。 */
function hasName(image: Uint8Array, entry: Entry, field: Uint8Array): boolean {
  for (let index = 0; index < FILE_NAME_FIELD_LENGTH; index++) {
    if (((image[entry.offset + ENTRY_NAME + index] ?? 0) & 0x7F) !== field[index]) {
      return false;
    }
  }
  return true;
}

function nameOf(image: Uint8Array, entry: Entry): string {
  return decodeFileName(image.subarray(entry.offset + ENTRY_NAME, entry.offset + ENTRY_NAME + FILE_NAME_FIELD_LENGTH));
}

/** ファイルのブロックとして数える番号か（ディレクトリのブロックと、範囲の外は数えない）。 */
function isDataBlock(block: number): boolean {
  return block >= DISK_DIRECTORY_BLOCKS && block < DISK_BLOCK_COUNT;
}

/** 使われているブロックの表（添字がブロックの番号）。ディレクトリのブロックは、使われている。 */
function usedBlocks(entries: readonly Entry[]): boolean[] {
  const used = new Array<boolean>(DISK_BLOCK_COUNT).fill(false);
  for (let block = 0; block < DISK_DIRECTORY_BLOCKS; block++) {
    used[block] = true;
  }
  // どのユーザー番号の件も数える（ほかの番号のファイルを、上書きしないように）。
  for (const entry of entries) {
    for (const block of entry.blocks) {
      if (isDataBlock(block)) {
        used[block] = true;
      }
    }
  }
  return used;
}

/**
 * ファイルの一覧（ユーザー番号 0。名前の順）。
 *
 * 大きさは、番号のいちばん大きい件までを数える（その件の番号 × 128 + その件のレコードの数）。
 *
 * @throws `image` の大きさが違う場合。
 */
export function listFiles(image: Uint8Array): DiskFile[] {
  assertImage(image);
  const files = new Map<string, { extent: number; records: number }>();
  for (const entry of readEntries(image)) {
    if (entry.user !== USER) {
      continue;
    }
    const name = nameOf(image, entry);
    const last = files.get(name);
    if (last === undefined || entry.extent >= last.extent) {
      files.set(name, { extent: entry.extent, records: entry.records });
    }
  }
  return [...files]
    .map(([name, last]) => {
      const records = last.extent * DISK_RECORDS_PER_EXTENT + last.records;
      return { name, size: records * DISK_RECORD_SIZE, records };
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/**
 * ディスクの使われ方。
 *
 * @throws `image` の大きさが違う場合。
 */
export function diskUsage(image: Uint8Array): DiskUsage {
  assertImage(image);
  const entries = readEntries(image);
  const used = usedBlocks(entries).filter(Boolean).length - DISK_DIRECTORY_BLOCKS;
  const freeBlocks = DISK_BLOCK_COUNT - DISK_DIRECTORY_BLOCKS - used;
  return {
    usedBlocks: used,
    freeBlocks,
    freeBytes: freeBlocks * DISK_BLOCK_SIZE,
    usedEntries: entries.length,
    freeEntries: DISK_DIRECTORY_ENTRIES - entries.length,
  };
}

/**
 * ファイルの中身（レコードの数 × 128 バイト。終わりの埋め草 `0x1A` も含む）。
 *
 * 件が抜けているところと、ブロックの番号が無い（0・範囲の外）ところは、0 で埋める。
 *
 * @returns その名前のファイルが無い、名前が使えない場合は undefined。
 * @throws `image` の大きさが違う場合。
 */
export function readFile(image: Uint8Array, name: string): Uint8Array | undefined {
  assertImage(image);
  const field = encodeFileName(name);
  if (field === undefined) {
    return undefined;
  }
  return contentOf(
    image,
    readEntries(image).filter((entry) => entry.user === USER && hasName(image, entry, field)),
  );
}

/**
 * 一覧（`listFiles`）に出ている名前 `name` のファイルの中身（`readFile` と同じ形）。
 *
 * `readFile` は、名前を大文字にしてから探す（`readme.txt` で `README.TXT` を読む）。こちらは、一覧の名前と
 * そのまま比べる。プログラムが、小文字の名前のファイルを作ることがある（CP/M は、FCB の名前を大文字に
 * しない）。そのファイルは、一覧には `a.TXT` と出るが、`readFile` では読めない（`A.TXT` があれば、そちらを
 * 読んでしまう）。一覧の行から中身を取り出すときは、こちらを使う。
 *
 * @returns 一覧に、その名前のファイルが無い場合は undefined。
 * @throws `image` の大きさが違う場合。
 */
export function readListedFile(image: Uint8Array, name: string): Uint8Array | undefined {
  assertImage(image);
  return contentOf(
    image,
    readEntries(image).filter((entry) => entry.user === USER && nameOf(image, entry) === name),
  );
}

/** 1 つのファイルの件 `entries` から、中身を組み立てる。件が無ければ undefined。 */
function contentOf(image: Uint8Array, entries: readonly Entry[]): Uint8Array | undefined {
  if (entries.length === 0) {
    return undefined;
  }
  // 同じ番号の件が 2 つあれば（壊れたディスク）、ディレクトリで後にあるものを使う。
  const byExtent = new Map<number, Entry>();
  for (const entry of entries) {
    byExtent.set(entry.extent, entry);
  }
  const lastExtent = Math.max(...byExtent.keys());
  const lastRecords = byExtent.get(lastExtent)?.records ?? 0;
  const data = new Uint8Array((lastExtent * DISK_RECORDS_PER_EXTENT + lastRecords) * DISK_RECORD_SIZE);
  for (const [extent, entry] of byExtent) {
    for (let record = 0; record < entry.records; record++) {
      const block = entry.blocks[Math.floor(record / DISK_RECORDS_PER_BLOCK)] ?? 0;
      if (!isDataBlock(block)) {
        continue;
      }
      const from = blockRecordOffset(block, record % DISK_RECORDS_PER_BLOCK);
      const to = (extent * DISK_RECORDS_PER_EXTENT + record) * DISK_RECORD_SIZE;
      data.set(image.subarray(from, from + DISK_RECORD_SIZE), to);
    }
  }
  return data;
}

/** 名前が `field` のファイル（ユーザー番号 0）の件を、空きにする。消した件の数を返す。 */
function eraseEntries(image: Uint8Array, field: Uint8Array): number {
  let erased = 0;
  for (const entry of readEntries(image)) {
    if (entry.user === USER && hasName(image, entry, field)) {
      image[entry.offset + ENTRY_USER] = DISK_EMPTY_BYTE;
      erased++;
    }
  }
  return erased;
}

/**
 * ファイルを消す（ディレクトリの件を空きにする。ブロックの中身は残る）。
 *
 * @returns 消した後のイメージ（新しい配列）。その名前のファイルが無い、名前が使えない場合は undefined。
 * @throws `image` の大きさが違う場合。
 */
export function deleteFile(image: Uint8Array, name: string): Uint8Array | undefined {
  assertImage(image);
  const field = encodeFileName(name);
  if (field === undefined) {
    return undefined;
  }
  const next = copyOf(image);
  return eraseEntries(next, field) > 0 ? next : undefined;
}

/**
 * ファイルを書く。同じ名前のファイルがあれば、置き換える。
 *
 * 中身は、128 バイトの倍数になるよう、終わりを `0x1A` で埋める。空（0 バイト）のファイルも書ける
 * （件が 1 つ、レコードは 0）。書けなかったときは、何も変わらない（返すのは理由だけ）。
 *
 * @param name ファイルの名前（`hello.com` など。大文字にする）。
 * @throws `image` の大きさが違う場合。
 */
export function writeFile(image: Uint8Array, name: string, data: Uint8Array): WriteFileResult {
  assertImage(image);
  const field = encodeFileName(name);
  if (field === undefined) {
    return { ok: false, error: 'bad-name' };
  }
  const next = copyOf(image);
  const replaced = eraseEntries(next, field) > 0;

  const records = Math.ceil(data.length / DISK_RECORD_SIZE);
  const blocksNeeded = Math.ceil(records / DISK_RECORDS_PER_BLOCK);
  const entriesNeeded = Math.max(1, Math.ceil(records / DISK_RECORDS_PER_EXTENT));

  const entries = readEntries(next);
  const used = usedBlocks(entries);
  const freeBlocks: number[] = [];
  for (let block = DISK_DIRECTORY_BLOCKS; block < DISK_BLOCK_COUNT; block++) {
    if (used[block] !== true) {
      freeBlocks.push(block);
    }
  }
  if (freeBlocks.length < blocksNeeded) {
    return { ok: false, error: 'disk-full' };
  }
  const taken = new Set(entries.map((entry) => entry.offset));
  const freeEntries: number[] = [];
  for (let index = 0; index < DISK_DIRECTORY_ENTRIES; index++) {
    const offset = entryOffset(index);
    if (!taken.has(offset)) {
      freeEntries.push(offset);
    }
  }
  if (freeEntries.length < entriesNeeded) {
    return { ok: false, error: 'directory-full' };
  }

  // 中身を、空いているブロックに、番号の小さい順に置く。
  for (let record = 0; record < records; record++) {
    const block = freeBlocks[Math.floor(record / DISK_RECORDS_PER_BLOCK)] ?? 0;
    const to = blockRecordOffset(block, record % DISK_RECORDS_PER_BLOCK);
    const from = record * DISK_RECORD_SIZE;
    const chunk = data.subarray(from, from + DISK_RECORD_SIZE);
    next.fill(DISK_PADDING_BYTE, to, to + DISK_RECORD_SIZE);
    next.set(chunk, to);
  }

  for (let extent = 0; extent < entriesNeeded; extent++) {
    const offset = freeEntries[extent] ?? 0;
    const firstRecord = extent * DISK_RECORDS_PER_EXTENT;
    const count = Math.min(records - firstRecord, DISK_RECORDS_PER_EXTENT);
    next.fill(0x00, offset, offset + DISK_DIRECTORY_ENTRY_SIZE);
    next[offset + ENTRY_USER] = USER;
    next.set(field, offset + ENTRY_NAME);
    next[offset + ENTRY_EXTENT_LOW] = extent % EXTENT_LOW_COUNT;
    next[offset + ENTRY_EXTENT_HIGH] = Math.floor(extent / EXTENT_LOW_COUNT);
    next[offset + ENTRY_RECORD_COUNT] = count;
    const blocksHere = Math.ceil(count / DISK_RECORDS_PER_BLOCK);
    for (let at = 0; at < blocksHere; at++) {
      next[offset + ENTRY_BLOCKS + at] = freeBlocks[extent * DISK_BLOCKS_PER_EXTENT + at] ?? 0;
    }
  }
  return { ok: true, image: next, name: decodeFileName(field), replaced };
}

/**
 * ファイルを入れたディスクを作る（初期ディスクの組み立て）。
 *
 * @throws 名前が使えない、入りきらない場合（渡す中身の誤り）。
 */
export function buildDisk(files: readonly { readonly name: string; readonly data: Uint8Array }[]): Uint8Array {
  let image = createBlankDisk();
  for (const file of files) {
    const result = writeFile(image, file.name, file.data);
    if (!result.ok) {
      throw new Error(`Cannot put "${file.name}" on the disk: ${result.error}`);
    }
    image = result.image;
  }
  return image;
}
