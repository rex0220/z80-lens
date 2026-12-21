// lrexos モードのファイル（HostFS）の、写しと操作の結果の形と、表示のための組み立て
// （docs/architecture.md S4b-4 (e)・(f)、S4b-6 (e)）。React・DOM を使わない。
//
// src/hostfs/ からは、型だけを読む（値を読むのは src/ui/model/lrexos-kit.ts だけ。tests/hostfs/boundaries.test.ts）。

import type { HostFsChangeRefusal } from '../../core';
import type { FsImageError, HostFsEntry, HostFsHostErrorKind, HostFsHostResult } from '../../hostfs';

/** 今の FS のもと（初期 FS か、Import したファイルか）。 */
export type LrexosFsOrigin = { readonly kind: 'initial' } | { readonly kind: 'imported'; readonly name: string };

/**
 * Export していない変更（LrexOS の UI-07）。
 *
 * - `'none'`: 変更の基準（初期 FS の読み込み・Import・初期化・Export のときの `revision`）と、今の `revision` が同じ
 * - `'changed'`: 違う（ゲストの書き込み・アップロード）
 * - `'unknown'`: 今の `revision` が読めない、基準が無い、または、木を替えたか決められない失敗の後で「分からない」に
 *   固定している（失うものの確かめでは、`'changed'` と同じに扱う）
 */
export type FileChanges = 'none' | 'changed' | 'unknown';

/** ファイルの写し（`WorkbenchSnapshot.files`）。変わっていなければ、前の写しと同じオブジェクト。 */
export interface FilesSnapshot {
  readonly origin: LrexosFsOrigin;
  /** 木の変更の数（`HostFs.revision()`）。読めないときは undefined（画面は、毎回「変わった」と見る）。 */
  readonly revision: number | undefined;
  readonly changes: FileChanges;
  /** アップロードを、今は断る理由（`Board.hostFsChangeRefusal('upload')`。「立て直しが要る」の間は `'reset-required'`）。 */
  readonly uploadRefusal: HostFsChangeRefusal | undefined;
  /** Import・初期化を、今は断る理由（`Board.hostFsChangeRefusal('replace')`。同上）。 */
  readonly replaceRefusal: HostFsChangeRefusal | undefined;
}

/**
 * 予想しない例外で失敗した変える操作が、ファイルの木を変えたか（呼ぶ前と後の `revision` で決める）。
 *
 * - `'unchanged'`: どちらも読めて、同じ
 * - `'changed'`: どちらも読めて、違う
 * - `'unknown'`: どちらかが読めない
 */
export type FileChangeEvidence = 'unchanged' | 'changed' | 'unknown';

/** `Workbench.listFiles` の結果。サービスが例外を投げたら `'failed'`（コンソールに出す）。 */
export type ListFilesResult =
  | HostFsHostResult<readonly HostFsEntry[]>
  | { readonly ok: false; readonly error: 'failed' };

/**
 * `Workbench.uploadFile` の結果。
 *
 * - `'done'`: 置いた（`replaced` は、同じ名前のファイルを置き換えたか）
 * - `'refused'`: 今は変えられない（サービスを呼ばずに断った。確かめた後のサービスが `HostFsChangeError` を投げた
 *   ときは、その理由）。何も変わっていない
 * - `'invalid'`: サービスが、誤りを値で返した（名前・上限・ゲストが開いている）。何も変わっていない
 * - `'failed'`: サービスが、予想しない例外を投げた（コンソールに出す）。変更の基準ともとは変えない
 */
export type UploadFileResult =
  | { readonly status: 'done'; readonly replaced: boolean }
  | { readonly status: 'refused'; readonly reason: HostFsChangeRefusal }
  | { readonly status: 'invalid'; readonly error: HostFsHostErrorKind }
  | { readonly status: 'failed'; readonly change: FileChangeEvidence };

/**
 * `Workbench.importFs` の結果（S4b-4 (e) の表）。
 *
 * - `'done'`: 木を替え、OS を起動し直した
 * - `'refused'`: 今は替えられない。何も変わっていない
 * - `'invalid'`: FS イメージの誤り。何も変わっていない
 * - `'reboot-failed'`: 木を替えたが、起動し直しに失敗した（門は「Reset が要る」）
 * - `'failed'`: サービスが、予想しない例外を投げた。`change` は、木を替えたか
 */
export type ImportFsResult =
  | { readonly status: 'done' }
  | { readonly status: 'refused'; readonly reason: HostFsChangeRefusal }
  | { readonly status: 'invalid'; readonly error: FsImageError }
  | { readonly status: 'reboot-failed' }
  | { readonly status: 'failed'; readonly change: FileChangeEvidence };

/** `Workbench.resetFs` の結果（`'invalid'` を除く 4 つ）。 */
export type ResetFsResult = Exclude<ImportFsResult, { readonly status: 'invalid' }>;

/**
 * `Workbench.downloadFile` の結果。
 *
 * - `'done'`: 名前（パスの最後の名前）と中身を、渡す先に渡した
 * - `'refused'`: 連続実行中
 * - `'invalid'`: サービスが、誤りを値で返した（無い・ディレクトリ・パスの誤り）
 * - `'failed'`: サービスが、例外を投げた（コンソールに出す）
 */
export type DownloadFileResult =
  | { readonly status: 'done'; readonly name: string }
  | { readonly status: 'refused'; readonly reason: 'cpu-running' }
  | { readonly status: 'invalid'; readonly error: HostFsHostErrorKind }
  | { readonly status: 'failed' };

/** `Workbench.exportFs` の結果（`'done'` の `name` は、渡したファイルの名前）。 */
export type ExportFsResult =
  | { readonly status: 'done'; readonly name: string }
  | { readonly status: 'refused'; readonly reason: 'cpu-running' }
  | { readonly status: 'failed' };

/** FS イメージの拡張子。 */
export const FS_IMAGE_EXTENSION = '.json';

/** 初期 FS の、Export の名前。 */
export const DEFAULT_FS_IMAGE_NAME = 'lrexos-fs.json';

/**
 * Export するときの名前（S4b-6 (c)）。Import したファイルの名前（`.json` で終わらなければ足す。大文字と小文字は
 * 区別しない）。初期 FS なら `lrexos-fs.json`。
 */
export function fsImageFileName(origin: LrexosFsOrigin): string {
  if (origin.kind !== 'imported') {
    return DEFAULT_FS_IMAGE_NAME;
  }
  return origin.name.toLowerCase().endsWith(FS_IMAGE_EXTENSION) ? origin.name : `${origin.name}${FS_IMAGE_EXTENSION}`;
}

/** パスの最後の名前（ダウンロードの名前。`/home/a.txt` → `a.txt`）。 */
export function lastPathName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}
