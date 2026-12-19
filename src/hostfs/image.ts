// FS イメージ（JSON）の読み込みの検査と、正規の形の書き出し（正本 docs/hostfs-protocol.md 9 章。
// docs/architecture.md S4a-7 (i)）。
//
// 読み込みは、正本 9.3 の番号の順に検査し、最初に当たった誤りを返す。番号 1 つを、すべてのエントリーに、
// 並びの順に当ててから、次の番号へ進む。JSON は、`JSON.parse` と同じ解釈で読む（HP-13）。

import { decodeBase64, encodeBase64 } from './base64';
import {
  ERROR,
  HOST_FS_MAX_DEPTH,
  HOST_FS_MAX_ENTRIES,
  HOST_FS_MAX_FILE_BYTES,
  HOST_FS_MAX_IMAGE_BYTES,
  HOST_FS_MAX_TOTAL_BYTES,
} from './limits';
import { parsePathText } from './path';
import type { ParsedPath } from './path';
import type { FsImageError, FsImageErrorKind } from './types';
import { compareBytes, decodeUtf8, encodeUtf8 } from './utf8';

/** FS イメージの `format` の値。 */
export const FS_IMAGE_FORMAT = 'lrexos-fs';
/** FS イメージの `version` の値。 */
export const FS_IMAGE_VERSION = 1;

/** 検査を通ったエントリー 1 つ。 */
export interface ImageEntry {
  readonly path: ParsedPath;
  readonly kind: 'file' | 'directory';
  /** ファイルの内容（ディレクトリは undefined）。 */
  readonly content: Uint8Array | undefined;
}

/** 読み込みの結果。`entries` は、パスの UTF-8 のバイト順（親が、必ず子より先に並ぶ）。 */
export type ParsedImage =
  | { readonly ok: true; readonly entries: readonly ImageEntry[] }
  | { readonly ok: false; readonly error: FsImageError };

/** 書き出すエントリー 1 つ。 */
export interface ImageSourceEntry {
  readonly path: string;
  /** ファイルの内容（ディレクトリは undefined）。 */
  readonly content: Uint8Array | undefined;
}

function fail(kind: FsImageErrorKind, index?: number, path?: unknown): ParsedImage {
  const error: { kind: FsImageErrorKind; index?: number; path?: string } = { kind };
  if (index !== undefined) {
    error.index = index;
  }
  if (typeof path === 'string') {
    error.path = path;
  }
  return { ok: false, error };
}

/** 配列でも `null` でもない、オブジェクトか。 */
function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `value` の自分のキーが、ちょうど `keys` か（順は問わない）。 */
function hasExactKeys(value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

const ROOT_KEYS = ['format', 'version', 'entries'] as const;
const FILE_KEYS = ['path', 'type', 'content'] as const;
const DIRECTORY_KEYS = ['path', 'type'] as const;

/** パスの、親のパス（`/a` の親は `/`）。 */
function parentOf(path: ParsedPath): string {
  const at = path.text.lastIndexOf('/');
  return at === 0 ? '/' : path.text.slice(0, at);
}

/**
 * FS イメージ（JSON のバイト列）を検査して、エントリーの並びにする（正本 9.3）。
 *
 * @param reserved 予約のディレクトリのパス（検査 11。空なら、何も確かめない）。
 */
export function parseFsImage(image: Uint8Array, reserved: readonly string[]): ParsedImage {
  // 1: 大きさ（読む前に確かめる）。
  if (image.length > HOST_FS_MAX_IMAGE_BYTES) {
    return fail('too-large');
  }
  // 2: UTF-8（先頭の BOM は取り除く）と、JSON。
  const hasBom = image.length >= 3 && image[0] === 0xEF && image[1] === 0xBB && image[2] === 0xBF;
  const text = decodeUtf8(image, hasBom ? 3 : 0);
  if (text === undefined) {
    return fail('invalid-utf8');
  }
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return fail('invalid-json');
  }
  // 3: 最上位の形。
  if (!isPlainObject(root)) {
    return fail('invalid-root');
  }
  if (!hasExactKeys(root, ROOT_KEYS)) {
    return fail('invalid-root-keys');
  }
  if (root.format !== FS_IMAGE_FORMAT) {
    return fail('invalid-format');
  }
  // 厳密な比較なので、数値でないもの（文字列の "1" など）は、等しくならない。
  if (root.version !== FS_IMAGE_VERSION) {
    return fail('invalid-version');
  }
  // 4: エントリーの並び。
  const list: unknown = root.entries;
  if (!Array.isArray(list)) {
    return fail('invalid-entries');
  }
  if (list.length > HOST_FS_MAX_ENTRIES) {
    return fail('too-many-entries');
  }
  // 配列の穴（JSON.parse の結果には無い）を undefined として読む、写し。
  const raw: unknown[] = Array.from(list);
  // 5: 各エントリーの形。
  const shaped: { readonly record: Readonly<Record<string, unknown>>; readonly isFile: boolean }[] = [];
  for (const [index, entry] of raw.entries()) {
    if (!isPlainObject(entry)) {
      return fail('invalid-entry', index);
    }
    if (entry.type !== 'file' && entry.type !== 'dir') {
      return fail('invalid-type', index, entry.path);
    }
    const isFile = entry.type === 'file';
    if (!hasExactKeys(entry, isFile ? FILE_KEYS : DIRECTORY_KEYS)) {
      return fail('invalid-entry-keys', index, entry.path);
    }
    shaped.push({ record: entry, isFile });
  }
  // 6: パス。
  const paths: ParsedPath[] = [];
  for (const [index, { record }] of shaped.entries()) {
    const path = record.path;
    if (typeof path !== 'string') {
      return fail('invalid-path', index, path);
    }
    // 孤立したサロゲートのある文字列は、UTF-8 にできないので、ここで EINVAL になる（3.3 の規則より先）。
    const parsed = parsePathText(path);
    if (typeof parsed === 'number') {
      return fail(parsed === ERROR.ENAMETOOLONG ? 'name-too-long' : 'invalid-path', index, path);
    }
    if (parsed.names.length === 0) {
      // ルート `/` は、書かない。
      return fail('invalid-path', index, path);
    }
    paths.push(parsed);
  }
  // 7: ファイルの内容。
  const entries: ImageEntry[] = [];
  for (const [index, { record, isFile }] of shaped.entries()) {
    const path = paths[index]!;
    if (!isFile) {
      entries.push({ path, kind: 'directory', content: undefined });
      continue;
    }
    const content = typeof record.content === 'string' ? decodeBase64(record.content) : undefined;
    if (content === undefined) {
      return fail('invalid-content', index, path.text);
    }
    if (content.length > HOST_FS_MAX_FILE_BYTES) {
      return fail('file-too-large', index, path.text);
    }
    entries.push({ path, kind: 'file', content });
  }
  // 8: 同じパスが無い。
  const seen = new Set<string>();
  const directories = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    if (seen.has(entry.path.text)) {
      return fail('duplicate-path', index, entry.path.text);
    }
    seen.add(entry.path.text);
    if (entry.kind === 'directory') {
      directories.add(entry.path.text);
    }
  }
  // 9: 親が、ルートか、ディレクトリのエントリーとしてある。
  for (const [index, entry] of entries.entries()) {
    const parent = parentOf(entry.path);
    if (parent !== '/' && !directories.has(parent)) {
      return fail('missing-parent', index, entry.path.text);
    }
  }
  // 10: ディレクトリの深さと、ファイルの大きさの合計。
  for (const [index, entry] of entries.entries()) {
    if (entry.kind === 'directory' && entry.path.names.length > HOST_FS_MAX_DEPTH) {
      return fail('too-deep', index, entry.path.text);
    }
  }
  let total = 0;
  for (const entry of entries) {
    total += entry.content?.length ?? 0;
  }
  if (total > HOST_FS_MAX_TOTAL_BYTES) {
    return fail('no-space');
  }
  // 11: 予約のディレクトリが、空のディレクトリとしてある（LrexOS では `/dev`）。
  for (const path of reserved) {
    if (!directories.has(path)) {
      return fail('reserved-missing', undefined, path);
    }
  }
  // 「中にエントリーが無いか」も、エントリーの並びの順に当てる（予約のディレクトリが 2 つ以上あっても、
  // 返すのは、並びの中で最初のエントリー）。
  for (const [index, entry] of entries.entries()) {
    if (reserved.includes(parentOf(entry.path))) {
      return fail('reserved-not-empty', index, entry.path.text);
    }
  }
  return { ok: true, entries: entries.sort((a, b) => compareBytes(a.path.bytes, b.path.bytes)) };
}

/**
 * JSON の文字列の中身にする（正本 9.2）。エスケープするのは、`"`・`\` と、制御文字（`\u00xx` の形）だけ。
 * ASCII 以外の文字は、そのまま書く。
 */
export function escapeJsonString(text: string): string {
  let out = '';
  for (let at = 0; at < text.length; at++) {
    const unit = text.charCodeAt(at);
    if (unit === 0x22 || unit === 0x5C) {
      out += `\\${text[at]!}`;
    } else if (unit < 0x20) {
      out += `\\u00${unit < 0x10 ? '0' : ''}${unit.toString(16)}`;
    } else {
      out += text[at]!;
    }
  }
  return out;
}

/**
 * エントリーの並びを、正規の形の FS イメージ（JSON、UTF-8、BOM なし、改行は LF）にする（正本 9.2）。
 *
 * @param entries パスの UTF-8 のバイト順に並べたもの。パスは、形の検査を通ったもの。
 */
export function serializeFsImage(entries: readonly ImageSourceEntry[]): Uint8Array {
  const lines = entries.map(({ path, content }) => {
    const head = `    {"path": "${escapeJsonString(path)}", "type": `;
    return content === undefined ? `${head}"dir"}` : `${head}"file", "content": "${encodeBase64(content)}"}`;
  });
  const body = lines.length === 0 ? '  "entries": []\n' : `  "entries": [\n${lines.join(',\n')}\n  ]\n`;
  const text = `{\n  "format": "${FS_IMAGE_FORMAT}",\n  "version": ${FS_IMAGE_VERSION},\n${body}}\n`;
  // パスは、形の検査を通っているので、必ず UTF-8 にできる。
  return encodeUtf8(text)!;
}
