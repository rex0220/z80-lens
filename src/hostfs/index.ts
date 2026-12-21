// HostFS のサービスの層の公開 API（docs/architecture.md S4a-7）。
//
// src/hostfs/ は純粋な TypeScript で、DOM・ブラウザ API・Node.js API に依存しない（TextEncoder・atob なども
// 使わない）。import するのは、src/core/index.ts の型だけ。約束の正本は、LrexOS のリポジトリの
// docs/hostfs-protocol.md（プロトコルの版 1）。

export { createHostFs } from './host-fs';
export {
  HOST_FS_MAX_DEPTH,
  HOST_FS_MAX_ENTRIES,
  HOST_FS_MAX_FILE_BYTES,
  HOST_FS_MAX_IMAGE_BYTES,
  HOST_FS_MAX_NAME_BYTES,
  HOST_FS_MAX_PATH_BYTES,
  HOST_FS_MAX_TOTAL_BYTES,
  LREXOS_RESERVED_DIRECTORIES,
} from './limits';
export { FS_IMAGE_FORMAT, FS_IMAGE_VERSION } from './image';
// 画面の lrexos モードの部品（src/ui/model/lrexos-kit.ts）が、初期 FS の JSON をバイト列にするのに使う
// （画面のモデルも ES2022 だけで書くので、TextEncoder を使わない。docs/architecture.md S4b-3 (c)）。
export { encodeUtf8 } from './utf8';
export type {
  FsImageError,
  FsImageErrorKind,
  FsImageResult,
  HostFs,
  HostFsEntry,
  HostFsHostErrorKind,
  HostFsHostResult,
  HostFsOptions,
} from './types';
