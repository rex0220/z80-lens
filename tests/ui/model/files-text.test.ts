import { describe, expect, it } from 'vitest';
import type { HostFsChangeRefusal } from '../../../src/core';
import type { FsImageErrorKind, HostFsHostErrorKind } from '../../../src/hostfs';
import { MESSAGES } from '../../../src/ui/i18n';
import {
  describeFilesMessage,
  describeImageError,
  downloadMessage,
  isFilesError,
  replaceMessage,
  uploadMessage,
} from '../../../src/ui/model/files-text';
import type { FilesMessage } from '../../../src/ui/model/files-text';

// ファイルのパネルの結果と、断る理由の文（docs/architecture.md S4b-6 (c)(d)・S4b-12 の「ステップ 5 で選んだ点」）。
// 要件: Stage 4b の UI-03〜UI-06（操作の結果）・UI-05（Import の誤り）・HIS-05（断る理由）。

const ja = MESSAGES.ja.files;
const en = MESSAGES.en.files;

const REFUSALS: readonly HostFsChangeRefusal[] = [
  'not-connected',
  'past',
  'reset-required',
  'step-in-progress',
  'cpu-running',
  'transfer-in-progress',
];

const HOST_ERRORS: readonly HostFsHostErrorKind[] = [
  'invalid-path',
  'name-too-long',
  'not-found',
  'not-directory',
  'is-directory',
  'reserved',
  'busy',
  'file-too-large',
  'too-many-entries',
  'no-space',
];

const IMAGE_ERRORS: readonly FsImageErrorKind[] = [
  'too-large',
  'invalid-utf8',
  'invalid-json',
  'invalid-root',
  'invalid-root-keys',
  'invalid-format',
  'invalid-version',
  'invalid-entries',
  'too-many-entries',
  'invalid-entry',
  'invalid-type',
  'invalid-entry-keys',
  'invalid-path',
  'name-too-long',
  'invalid-content',
  'file-too-large',
  'duplicate-path',
  'missing-parent',
  'too-deep',
  'no-space',
  'reserved-missing',
  'reserved-not-empty',
];

describe('結果から、出す値へ', () => {
  it('ファイルを置く: 4 つの結果', () => {
    expect(uploadMessage('/a', { status: 'done', replaced: false })).toEqual({ kind: 'uploaded', path: '/a', replaced: false });
    expect(uploadMessage('/a', { status: 'done', replaced: true })).toEqual({ kind: 'uploaded', path: '/a', replaced: true });
    expect(uploadMessage('/a', { status: 'refused', reason: 'past' })).toEqual({
      kind: 'error',
      error: 'refused',
      reason: 'past',
    });
    expect(uploadMessage('/a', { status: 'invalid', error: 'busy' })).toEqual({
      kind: 'error',
      error: 'host',
      host: 'busy',
      path: '/a',
    });
    expect(uploadMessage('/a', { status: 'failed', change: 'unknown' })).toEqual({
      kind: 'error',
      error: 'upload-failed',
      path: '/a',
      change: 'unknown',
    });
  });

  it('Import（名前あり）と初期 FS に戻す（名前なし）: 5 つの結果', () => {
    expect(replaceMessage('b.json', { status: 'done' })).toEqual({ kind: 'imported', name: 'b.json' });
    expect(replaceMessage(undefined, { status: 'done' })).toEqual({ kind: 'reset' });
    expect(replaceMessage('b.json', { status: 'refused', reason: 'cpu-running' })).toEqual({
      kind: 'error',
      error: 'refused',
      reason: 'cpu-running',
    });
    expect(replaceMessage('b.json', { status: 'invalid', error: { kind: 'invalid-json' } })).toEqual({
      kind: 'error',
      error: 'image',
      image: { kind: 'invalid-json' },
      name: 'b.json',
    });
    expect(replaceMessage('b.json', { status: 'reboot-failed' })).toEqual({
      kind: 'error',
      error: 'reboot-failed',
      name: 'b.json',
    });
    expect(replaceMessage(undefined, { status: 'failed', change: 'changed' })).toEqual({
      kind: 'error',
      error: 'replace-failed',
      change: 'changed',
      name: undefined,
    });
  });

  it('ダウンロード（パスあり）と Export（パスなし）: 4 つの結果', () => {
    expect(downloadMessage('/a', { status: 'done', name: 'a' })).toEqual({ kind: 'download-started', name: 'a' });
    expect(downloadMessage(undefined, { status: 'refused', reason: 'cpu-running' })).toEqual({
      kind: 'error',
      error: 'refused',
      reason: 'cpu-running',
    });
    expect(downloadMessage('/a', { status: 'invalid', error: 'not-found' })).toEqual({
      kind: 'error',
      error: 'host',
      host: 'not-found',
      path: '/a',
    });
    expect(downloadMessage(undefined, { status: 'failed' })).toEqual({ kind: 'error', error: 'failed' });
  });

  it('誤りかどうか（誤りは、すぐに読み上げる）', () => {
    expect(isFilesError({ kind: 'reset' })).toBe(false);
    expect(isFilesError({ kind: 'download-started', name: 'a' })).toBe(false);
    expect(isFilesError({ kind: 'error', error: 'save-failed' })).toBe(true);
    expect(isFilesError({ kind: 'error', error: 'reboot-failed', name: undefined })).toBe(true);
  });
});

describe('文', () => {
  it('成功の文（日本語）', () => {
    const cases: [FilesMessage, string][] = [
      [{ kind: 'uploaded', path: '/home/a.txt', replaced: false }, '/home/a.txt を置きました。'],
      [{ kind: 'uploaded', path: '/home/a.txt', replaced: true }, '/home/a.txt を置き換えました。'],
      [{ kind: 'imported', name: 'b.json' }, '「b.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。'],
      [{ kind: 'reset' }, '初期 FS に戻し、OS を起動の入口に戻しました。Run で起動します。'],
      [{ kind: 'download-started', name: 'lrexos-fs.json' }, '「lrexos-fs.json」のダウンロードを始めました。'],
    ];
    for (const [message, text] of cases) {
      expect(describeFilesMessage(message, ja)).toBe(text);
    }
  });

  it('置き換えの後の文とボタンの説明は、OS が起動の入口で待つことと、Run で起動することを言う（S4b-6 (c)。S4b-37）', () => {
    expect(ja.importTitle).toBe(
      'すべてのファイルを、FS イメージ（JSON。8 MiB まで）の中身に置き換え、OS を起動の入口に戻します。Run で起動します。',
    );
    expect(ja.resetFsTitle).toBe('すべてのファイルを初期 FS に戻し、OS を起動の入口に戻します。Run で起動します。');
    expect(en.importTitle).toBe(
      'Replace all files with an FS image (JSON, up to 8 MiB) and put the OS back at its start. Press Run to boot it.',
    );
    expect(en.resetFsTitle).toBe(
      'Replace all files with the initial FS and put the OS back at its start. Press Run to boot it.',
    );
    expect(describeFilesMessage({ kind: 'imported', name: 'b.json' }, en)).toBe(
      'Loaded "b.json" and put the OS back at its start. Press Run to boot it.',
    );
    expect(describeFilesMessage({ kind: 'reset' }, en)).toBe(
      'Restored the initial FS and put the OS back at its start. Press Run to boot it.',
    );
  });

  it('断る理由は、6 つとも、日英で別の文（S4b-6 (d)）', () => {
    for (const reason of REFUSALS) {
      const message: FilesMessage = { kind: 'error', error: 'refused', reason };
      expect(describeFilesMessage(message, ja)).toBe(ja.refusals[reason]);
      expect(describeFilesMessage(message, en)).toBe(en.refusals[reason]);
      expect(ja.refusals[reason]).not.toBe(en.refusals[reason]);
    }
    expect(ja.refusals['not-connected']).toBe('HostFS がつながっていません。');
    expect(ja.refusals['reset-required']).not.toBe(ja.refusals['not-connected']);
  });

  it('サービスの誤りは、種類ごとに、パスを入れた別の文', () => {
    const texts = HOST_ERRORS.map((host) => describeFilesMessage({ kind: 'error', error: 'host', host, path: '/p' }, ja));
    expect(new Set(texts).size).toBe(HOST_ERRORS.length);
    for (const text of texts) {
      expect(text).toContain('/p');
    }
    expect(texts[HOST_ERRORS.indexOf('not-found')]).toBe('「/p」はありません。');
  });

  it('FS イメージの誤り: 種類ごとの文。番号とパス・パスだけ・どちらも無い（UI-05）', () => {
    const reasons = IMAGE_ERRORS.map((kind) => ja.messages.imageErrors[kind]);
    expect(new Set(reasons).size).toBe(IMAGE_ERRORS.length);
    expect(describeImageError('b.json', { kind: 'invalid-type', index: 0, path: '/x' }, ja.messages)).toBe(
      '「b.json」は読み込めません。type が "file"・"dir" ではありません。（entries[0]: /x）',
    );
    expect(describeImageError('b.json', { kind: 'invalid-entry', index: 7 }, ja.messages)).toBe(
      '「b.json」は読み込めません。エントリーがオブジェクトではありません。（entries[7]）',
    );
    expect(describeImageError('b.json', { kind: 'reserved-missing', path: '/dev' }, ja.messages)).toBe(
      '「b.json」は読み込めません。予約のディレクトリがありません。（/dev）',
    );
    expect(describeImageError('b.json', { kind: 'invalid-json' }, ja.messages)).toBe(
      '「b.json」は読み込めません。JSON として正しくありません。',
    );
    expect(describeImageError('b.json', { kind: 'invalid-entry', index: 7 }, en.messages)).toBe(
      '"b.json" cannot be loaded. An entry is not an object. (entries[7])',
    );
  });

  it('置き換えの失敗: Import と初期 FS に戻すで、それぞれ 3 つ（木を替えたか）と、起動の失敗', () => {
    const changes = ['unchanged', 'changed', 'unknown'] as const;
    const imported = changes.map((change) =>
      describeFilesMessage({ kind: 'error', error: 'replace-failed', change, name: 'b.json' }, ja),
    );
    expect(imported).toEqual([
      '読み込みに失敗しました。ファイルは変わっていません。',
      '「b.json」を読み込みましたが、途中で誤りが起きました。Reset を押してください。',
      '読み込みの途中で誤りが起きました。ファイルが変わったかは分かりません。Reset を押してください。',
    ]);
    const reset = changes.map((change) =>
      describeFilesMessage({ kind: 'error', error: 'replace-failed', change, name: undefined }, ja),
    );
    expect(reset).toEqual([
      '初期 FS に戻せませんでした。ファイルは変わっていません。',
      '初期 FS に戻しましたが、途中で誤りが起きました。Reset を押してください。',
      '初期 FS に戻す途中で誤りが起きました。ファイルが変わったかは分かりません。Reset を押してください。',
    ]);
    expect(describeFilesMessage({ kind: 'error', error: 'reboot-failed', name: 'b.json' }, ja)).toBe(
      '「b.json」を読み込みましたが、OS の起動に失敗しました。Reset を押してください。',
    );
    expect(describeFilesMessage({ kind: 'error', error: 'reboot-failed', name: undefined }, ja)).toBe(
      '初期 FS に戻しましたが、OS の起動に失敗しました。Reset を押してください。',
    );
  });

  it('ファイルを置く途中の失敗: ファイルが変わったかを添える（3 つ）', () => {
    const texts = (['unchanged', 'changed', 'unknown'] as const).map((change) =>
      describeFilesMessage({ kind: 'error', error: 'upload-failed', path: '/a', change }, ja),
    );
    expect(texts).toEqual([
      '/a を置く途中で誤りが起きました。ファイルは変わっていません。',
      '/a を置く途中で誤りが起きました。ファイルが変わったかもしれません。',
      '/a を置く途中で誤りが起きました。ファイルが変わったかは分かりません。',
    ]);
  });

  it('読む前の大きさ・読めない・渡せない・予想しない例外', () => {
    expect(describeFilesMessage({ kind: 'error', error: 'too-large', name: 'a', limit: 1024 * 1024 }, ja)).toBe(
      '「a」は大きすぎます（1 MiB まで）。',
    );
    expect(describeFilesMessage({ kind: 'error', error: 'too-large', name: 'a', limit: 8 * 1024 * 1024 }, en)).toBe(
      '"a" is too large (the limit is 8 MiB).',
    );
    expect(describeFilesMessage({ kind: 'error', error: 'read-failed', name: 'a' }, ja)).toBe('「a」を読めませんでした。');
    expect(describeFilesMessage({ kind: 'error', error: 'save-failed' }, ja)).toBe(ja.messages.saveFailed);
    expect(describeFilesMessage({ kind: 'error', error: 'failed' }, ja)).toBe(
      '操作に失敗しました（詳しくは、ブラウザのコンソール）。',
    );
  });
});
