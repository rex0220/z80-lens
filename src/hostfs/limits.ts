// HostFS の上限と、プロトコルの定数（docs/architecture.md S4a-7 (f)）。
//
// 上限の値は、正本（LrexOS のリポジトリの docs/hostfs-protocol.md）の 7 章と 9.3 のとおりに固定する。
// エラーのコードなどの表は、core の表と同じ値を、ここにも書く（src/hostfs/ は、core から型だけを import する。
// 型を付けてあるので、名前と値が 1 つでも違えば、型のエラーになる）。

import type {
  HostFsErrorTable,
  HostFsNodeKindTable,
  HostFsOpenModeTable,
  HostFsProtocolLimitTable,
} from '../core';

/** エラーのコード（正本 5 章）。 */
export const ERROR: HostFsErrorTable = {
  ENOENT: 2,
  EBADF: 9,
  EBUSY: 16,
  EEXIST: 17,
  ENOTDIR: 20,
  EISDIR: 21,
  EINVAL: 22,
  EMFILE: 24,
  ENOSPC: 28,
  ENAMETOOLONG: 36,
  ENOSYS: 38,
  PROTOCOL: 0x80,
  BAD_COMMAND: 0x81,
  INTERNAL: 0x82,
};

/** OPEN のモードのビット（正本 4.4）。 */
export const OPEN_MODE: HostFsOpenModeTable = {
  READ: 0x01,
  WRITE: 0x02,
  CREATE: 0x04,
  TRUNCATE: 0x08,
  APPEND: 0x10,
};

/** OPEN のモードの、意味のあるビットの全部（これより上のビットがあれば EINVAL）。 */
export const OPEN_MODE_MASK = 0x1F;

/** 種類（正本 4.8）。 */
export const NODE_KIND: HostFsNodeKindTable = {
  FILE: 1,
  DIRECTORY: 2,
};

/** デバイスと共通の上限（正本 7 章）。 */
export const PROTOCOL_LIMITS: HostFsProtocolLimitTable = {
  HANDLES: 16,
  TRANSFER_BYTES: 256,
};

/** FS 全体の内容（ファイルの大きさの合計）の上限。4 MiB。 */
export const HOST_FS_MAX_TOTAL_BYTES = 4 * 1024 * 1024;
/** 1 ファイルの大きさの上限。1 MiB。 */
export const HOST_FS_MAX_FILE_BYTES = 1024 * 1024;
/** ファイルとディレクトリの数（ルートを除く）の上限。 */
export const HOST_FS_MAX_ENTRIES = 1024;
/** ディレクトリの深さ（パスの名前の数）の上限。 */
export const HOST_FS_MAX_DEPTH = 16;
/** 名前のバイト数の上限。 */
export const HOST_FS_MAX_NAME_BYTES = 63;
/** パスのバイト数の上限。 */
export const HOST_FS_MAX_PATH_BYTES = 127;
/** 読み込む FS イメージ（JSON）のバイト数の上限。8 MiB（正本 9.3 の 1）。 */
export const HOST_FS_MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** LrexOS の予約のディレクトリ（中身を空に保つ。正本 3.5、LrexOS の要件 DEV-01）。 */
export const LREXOS_RESERVED_DIRECTORIES: readonly string[] = Object.freeze(['/dev']);
