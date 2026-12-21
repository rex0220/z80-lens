// ファイルのパネルに出す、操作の結果と、断る理由の文（docs/architecture.md S4b-6 (c)(d)）。
//
// React・DOM を使わない。結果は値として持ち、文は、描くたびに今の言語の辞書から作る（言語を切り替えると、
// 出している文も変わる。CP/M の disk-text.ts と同じ）。src/hostfs/ からは、型だけを読む。

import type { HostFsChangeRefusal } from '../../core';
import type { FsImageError, HostFsHostErrorKind } from '../../hostfs';
import type { Messages } from '../i18n';
import type {
  DownloadFileResult,
  ExportFsResult,
  FileChangeEvidence,
  ImportFsResult,
  ResetFsResult,
  UploadFileResult,
} from './files-view';
import { formatLimit } from './files-view';

/** ファイルの操作を断る理由（core の判定と、連続実行中のダウンロード・Export）。 */
export type FilesRefusal = HostFsChangeRefusal;

/** パネルに 1 つだけ出す、最後の操作の結果。 */
export type FilesMessage =
  /** ファイルを置いた（`replaced` は、同じ名前のファイルを置き換えたか）。 */
  | { readonly kind: 'uploaded'; readonly path: string; readonly replaced: boolean }
  /** FS イメージを読み込み、OS を起動の入口に戻した（Run で起動する）。 */
  | { readonly kind: 'imported'; readonly name: string }
  /** 初期 FS に戻し、OS を起動の入口に戻した（Run で起動する）。 */
  | { readonly kind: 'reset' }
  /** ダウンロード（ファイル 1 つか、Export）を始めた（保存できたかは、分からない。UI-06）。 */
  | { readonly kind: 'download-started'; readonly name: string }
  /** 今は、その操作をできない（何も変わっていない）。 */
  | { readonly kind: 'error'; readonly error: 'refused'; readonly reason: FilesRefusal }
  /** サービスが、パスかファイルについての誤りを値で返した（何も変わっていない）。 */
  | { readonly kind: 'error'; readonly error: 'host'; readonly host: HostFsHostErrorKind; readonly path: string }
  /** FS イメージの誤り（UI-05。何も変わっていない）。 */
  | { readonly kind: 'error'; readonly error: 'image'; readonly image: FsImageError; readonly name: string }
  /** 木を替えたが、OS の起動に失敗した（`name` は Import したファイル。初期 FS に戻したときは undefined）。 */
  | { readonly kind: 'error'; readonly error: 'reboot-failed'; readonly name: string | undefined }
  /** Import・初期化で、予想しない例外（`change` は、木を替えたか。`name` は上と同じ）。 */
  | {
      readonly kind: 'error';
      readonly error: 'replace-failed';
      readonly change: FileChangeEvidence;
      readonly name: string | undefined;
    }
  /** ファイルを置く途中で、予想しない例外（`change` は、ファイルが変わったか）。 */
  | { readonly kind: 'error'; readonly error: 'upload-failed'; readonly path: string; readonly change: FileChangeEvidence }
  /** 読む前に、大きさの上限を超えた（`limit` はバイト）。 */
  | { readonly kind: 'error'; readonly error: 'too-large'; readonly name: string; readonly limit: number }
  /** 選んだファイルを読めなかった。 */
  | { readonly kind: 'error'; readonly error: 'read-failed'; readonly name: string }
  /** ダウンロードを、ブラウザに渡せなかった。 */
  | { readonly kind: 'error'; readonly error: 'save-failed' }
  /** ダウンロード・Export で、サービスが予想しない例外を投げた（コンソールに出してある）。 */
  | { readonly kind: 'error'; readonly error: 'failed' };

/** 誤り（何も変えなかった・失敗した）の知らせか（すぐに読み上げる）。 */
export function isFilesError(message: FilesMessage): boolean {
  return message.kind === 'error';
}

/** ファイルを置いた結果（`path` は、置く先）。 */
export function uploadMessage(path: string, result: UploadFileResult): FilesMessage {
  switch (result.status) {
    case 'done':
      return { kind: 'uploaded', path, replaced: result.replaced };
    case 'refused':
      return { kind: 'error', error: 'refused', reason: result.reason };
    case 'invalid':
      return { kind: 'error', error: 'host', host: result.error, path };
    case 'failed':
      return { kind: 'error', error: 'upload-failed', path, change: result.change };
  }
}

/** Import（`name` は、選んだファイルの名前）と、初期 FS に戻した（`name` は undefined）結果。 */
export function replaceMessage(name: string | undefined, result: ImportFsResult | ResetFsResult): FilesMessage {
  switch (result.status) {
    case 'done':
      return name === undefined ? { kind: 'reset' } : { kind: 'imported', name };
    case 'refused':
      return { kind: 'error', error: 'refused', reason: result.reason };
    case 'invalid':
      // 初期 FS に戻すときは来ない（Workbench が `'failed'` にする）。
      return { kind: 'error', error: 'image', image: result.error, name: name ?? '' };
    case 'reboot-failed':
      return { kind: 'error', error: 'reboot-failed', name };
    case 'failed':
      return { kind: 'error', error: 'replace-failed', change: result.change, name };
  }
}

/** ファイル 1 つのダウンロード（`path` は、そのファイル）と、Export の結果。 */
export function downloadMessage(path: string | undefined, result: DownloadFileResult | ExportFsResult): FilesMessage {
  switch (result.status) {
    case 'done':
      return { kind: 'download-started', name: result.name };
    case 'refused':
      return { kind: 'error', error: 'refused', reason: result.reason };
    case 'invalid':
      return { kind: 'error', error: 'host', host: result.error, path: path ?? '' };
    case 'failed':
      return { kind: 'error', error: 'failed' };
  }
}

/** 断る理由の文（S4b-6 (d)）。 */
export function describeFilesRefusal(reason: FilesRefusal, t: Messages['files']['refusals']): string {
  return t[reason];
}

/** サービスの誤りの文（パス `path` を添える）。 */
export function describeHostError(kind: HostFsHostErrorKind, path: string, t: Messages['files']['hostErrors']): string {
  return t[kind](path);
}

/** FS イメージの誤りの文（種類ごとの文と、エントリーの番号とパス。S4b-6 (c)）。 */
export function describeImageError(name: string, error: FsImageError, t: Messages['files']['messages']): string {
  const reason = t.imageErrors[error.kind];
  if (error.index !== undefined) {
    return t.imageInvalidAt(name, reason, error.index, error.path);
  }
  return error.path === undefined ? t.imageInvalid(name, reason) : t.imageInvalidPath(name, reason, error.path);
}

/** 結果を、今の言語の文にする。 */
export function describeFilesMessage(message: FilesMessage, t: Messages['files']): string {
  const m = t.messages;
  switch (message.kind) {
    case 'uploaded':
      return message.replaced ? m.replacedFile(message.path) : m.uploaded(message.path);
    case 'imported':
      return m.imported(message.name);
    case 'reset':
      return m.reset;
    case 'download-started':
      return m.downloadStarted(message.name);
    case 'error':
      switch (message.error) {
        case 'refused':
          return describeFilesRefusal(message.reason, t.refusals);
        case 'host':
          return describeHostError(message.host, message.path, t.hostErrors);
        case 'image':
          return describeImageError(message.name, message.image, m);
        case 'reboot-failed':
          return message.name === undefined ? m.resetRebootFailed : m.importRebootFailed(message.name);
        case 'replace-failed':
          return message.name === undefined
            ? m.resetFailed[message.change]
            : m.importFailed[message.change](message.name);
        case 'upload-failed':
          return m.uploadFailed(message.path, m.uploadChange[message.change]);
        case 'too-large':
          return m.tooLarge(message.name, formatLimit(message.limit));
        case 'read-failed':
          return m.readFailed(message.name);
        case 'save-failed':
          return m.saveFailed;
        case 'failed':
          return m.failed;
      }
  }
}
