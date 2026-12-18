// ディスクのパネルに出すものと、ホストのファイルの確かめ（docs/architecture.md S3b-8 (a)(b)）。
//
// React・DOM を使わない。ディスクの形とファイルの読み書きは src/disk/。

import { DISK_FILE_CAPACITY, DISK_IMAGE_SIZE, diskUsage, listFiles, toCpmFileName } from '../../disk';
import type { DiskFile, WriteFileError } from '../../disk';

/** ドライブの文字（番号の順）。 */
export const DRIVE_LETTERS: readonly string[] = Object.freeze(['A', 'B']);

/** ドライブ `drive`（0・1）の文字。範囲の外は `?`。 */
export function driveLetter(drive: number): string {
  return DRIVE_LETTERS[drive] ?? '?';
}

/**
 * ドライブに入っているディスクの、もと。
 *
 * - `initial`: 初期ディスク（`HELLO.COM` などが入っている）。`added` があれば、そのファイルを足して始めた
 *   （「CP/M へ送る…」のプログラム。docs/architecture.md S3c-3 (c)。名前は、ディスクでの名前）
 * - `blank`: 空のディスク
 * - `image`: 開いた（か、保存した）イメージのファイル
 */
export type DiskOrigin =
  | { readonly kind: 'initial'; readonly added?: readonly string[] }
  | { readonly kind: 'blank' }
  | { readonly kind: 'image'; readonly name: string };

/** 写し（`WorkbenchSnapshot`）に入れる、ドライブ 1 つの状態。 */
export interface DiskDriveSnapshot {
  readonly origin: DiskOrigin;
  /** ディスクの版の番号（中身が変わりうる操作のたびに進む。巻き戻らない）。一覧を作り直す合図に使う。 */
  readonly version: number;
  /** 入れてから（保存してから）後に、中身が変わったか（保存していない変更）。 */
  readonly dirty: boolean;
}

/** 過去の位置を表示中なので、受けなかった。 */
export interface DiskRefusal {
  readonly ok: false;
  readonly error: 'in-past';
}

/** `Workbench.loadDiskImage` の結果。 */
export type LoadDiskImageResult =
  | { readonly ok: true }
  | DiskRefusal
  /** 大きさが、ディスクの大きさと違う（何も変えていない）。 */
  | { readonly ok: false; readonly error: 'size'; readonly expected: number; readonly actual: number };

/** `Workbench.addDiskFile` の結果。 */
export type AddDiskFileResult =
  | {
      readonly ok: true;
      /** 書いた名前（`NAME.EXT` の形。大文字）。 */
      readonly name: string;
      /** 同じ名前のファイルがあって、置き換えたか。 */
      readonly replaced: boolean;
    }
  | DiskRefusal
  /** 書けなかった（何も変えていない）。 */
  | { readonly ok: false; readonly error: WriteFileError };

/** `Workbench.saveDiskImage` の結果。過去の位置では undefined。 */
export interface SavedDiskImage {
  /** 保存するファイルの名前。 */
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** イメージのファイルの拡張子（「イメージを開く…」で選べるもの。保存するときは、1 つ目）。 */
export const DISK_IMAGE_EXTENSIONS: readonly string[] = Object.freeze(['.img', '.dsk']);

/** ファイルの欄の `accept`。 */
export const DISK_IMAGE_ACCEPT = DISK_IMAGE_EXTENSIONS.join(',');

/**
 * ドライブ `drive` のディスクを保存するときの、ファイルの名前。開いた（保存した）イメージなら、その名前
 * （イメージの拡張子が無ければ `.img` を足す）。初期ディスク・空のディスクなら `z80-lens-a.img` の形。
 */
export function diskImageFileName(origin: DiskOrigin, drive: number): string {
  if (origin.kind !== 'image') {
    return `z80-lens-${driveLetter(drive).toLowerCase()}${DISK_IMAGE_EXTENSIONS[0]}`;
  }
  const lower = origin.name.toLowerCase();
  return DISK_IMAGE_EXTENSIONS.some((extension) => lower.endsWith(extension))
    ? origin.name
    : `${origin.name}${DISK_IMAGE_EXTENSIONS[0]}`;
}

/** ディスクのパネルに出す、ディスク 1 枚の中身。 */
export interface DiskView {
  /** ファイルの一覧（名前の順）。 */
  readonly files: readonly DiskFile[];
  /** 空いているバイト数。 */
  readonly freeBytes: number;
}

/** イメージ（256,256 バイト）から、パネルに出すものを作る。 */
export function buildDiskView(image: Uint8Array): DiskView {
  return { files: listFiles(image), freeBytes: diskUsage(image).freeBytes };
}

/** 読む前に見る、ホストのファイル（`File` が合う）。 */
export interface HostFileCandidate {
  readonly name: string;
  readonly size: number;
}

/**
 * イメージとして開く前の確かめ（読む前に、大きさを見る。大きなファイルを読み込まない）。
 * 見るのは大きさだけ（名前・拡張子は見ない。欄の `accept` は、選ぶときの手がかり）。
 *
 * @returns 開けるなら undefined。
 */
export function checkImageFile(file: HostFileCandidate): { readonly expected: number; readonly actual: number } | undefined {
  return file.size === DISK_IMAGE_SIZE ? undefined : { expected: DISK_IMAGE_SIZE, actual: file.size };
}

/**
 * ディスクに入れる前の確かめ（読む前に、名前と大きさを見る）。
 *
 * - 名前が 8 文字 + 3 文字に収まらない、使えない文字がある: `bad-name`
 * - ディスクに入る大きさ（241 KB）を越える: `disk-full`（空のディスクにも入らない）
 *
 * @returns 入れられそうなら、ディスクでの名前（大きさが足りるかは、書くときに分かる）。
 */
export function checkHostFile(
  file: HostFileCandidate,
): { readonly ok: true; readonly name: string } | { readonly ok: false; readonly error: WriteFileError } {
  const name = toCpmFileName(file.name);
  if (name === undefined) {
    return { ok: false, error: 'bad-name' };
  }
  if (file.size > DISK_FILE_CAPACITY) {
    return { ok: false, error: 'disk-full' };
  }
  return { ok: true, name };
}
