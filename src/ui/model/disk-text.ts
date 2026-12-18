// ディスクのパネルに出す、操作の結果の文（docs/architecture.md S3b-8 (b)）。
//
// React・DOM を使わない。結果は値として持ち、文は、描くたびに今の言語の辞書から作る
// （言語を切り替えると、出している文も変わる）。

import type { WriteFileError } from '../../disk';
import type { Messages } from '../i18n';
import type { DiskOrigin } from './disk-view';
import type { DiskResetKind } from './workbench';
import { formatCount } from './format';

/** ドライブごとに出す、最後の操作の結果。 */
export type DiskMessage =
  /** イメージを開いて、入れた。 */
  | { readonly kind: 'opened'; readonly name: string }
  /** イメージか、ファイル 1 つをブラウザに渡した（ダウンロードが始まった。保存できたかは、分からない）。 */
  | { readonly kind: 'saved'; readonly name: string }
  /** ファイルを入れた（`name` は、ディスクでの名前）。 */
  | { readonly kind: 'added'; readonly name: string; readonly replaced: boolean }
  /** 初期ディスク・空のディスクにした。 */
  | { readonly kind: 'reset'; readonly to: DiskResetKind }
  /** イメージの大きさが違う（`name` は、ホストのファイルの名前）。 */
  | { readonly kind: 'error'; readonly error: 'size'; readonly name: string; readonly expected: number; readonly actual: number }
  /** ファイルを入れられない・読めない（`name` は、ホストのファイルの名前）。 */
  | { readonly kind: 'error'; readonly error: WriteFileError | 'read-failed'; readonly name: string }
  /** 過去の位置を表示中なので、受けなかった。 */
  | { readonly kind: 'error'; readonly error: 'in-past' }
  /** イメージか、ファイル 1 つをブラウザに渡せなかった（保存していない変更は、そのまま）。 */
  | { readonly kind: 'error'; readonly error: 'save-failed' }
  /** 保存しようとしたファイルが、もうディスクに無い（一覧を出した後に、消えた。`name` は、ディスクでの名前）。 */
  | { readonly kind: 'error'; readonly error: 'file-missing'; readonly name: string };

/**
 * ドライブに入っているディスクのもとの表示。開いたイメージは、ファイルの名前。ファイルを足して始めた
 * 初期ディスクは「初期ディスク + PROG.COM」の形。
 */
export function describeDiskOrigin(origin: DiskOrigin, t: Messages['disk']['origins']): string {
  if (origin.kind === 'image') {
    return origin.name;
  }
  const label = t[origin.kind];
  const added = origin.kind === 'initial' ? (origin.added ?? []) : [];
  return added.length > 0 ? `${label} + ${added.join(', ')}` : label;
}

/** 誤り（何も変えなかった）の知らせか。 */
export function isDiskError(message: DiskMessage): boolean {
  return message.kind === 'error';
}

/** 結果を、今の言語の文にする。 */
export function describeDiskMessage(message: DiskMessage, t: Messages['disk']['messages']): string {
  switch (message.kind) {
    case 'opened':
      return t.opened(message.name);
    case 'saved':
      return t.saved(message.name);
    case 'added':
      return message.replaced ? t.replaced(message.name) : t.added(message.name);
    case 'reset':
      return message.to === 'initial' ? t.resetInitial : t.resetBlank;
    case 'error':
      switch (message.error) {
        case 'size':
          return t.size(message.name, formatCount(message.expected), formatCount(message.actual));
        case 'bad-name':
          return t.badName(message.name);
        case 'disk-full':
          return t.diskFull(message.name);
        case 'directory-full':
          return t.directoryFull(message.name);
        case 'read-failed':
          return t.readFailed(message.name);
        case 'in-past':
          return t.inPast;
        case 'save-failed':
          return t.saveFailed;
        case 'file-missing':
          return t.fileMissing(message.name);
      }
  }
}
