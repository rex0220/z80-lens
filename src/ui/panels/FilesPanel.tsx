import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { downloadBytes, readBytes } from '../browser-disk-file';
import type { BinaryFile } from '../browser-disk-file';
import { useMessages } from '../hooks/use-lang';
import type { Messages } from '../i18n';
import {
  describeFilesMessage,
  describeFilesRefusal,
  describeHostError,
  downloadMessage,
  isFilesError,
  replaceMessage,
  uploadMessage,
} from '../model/files-text';
import type { FilesMessage, FilesRefusal } from '../model/files-text';
import {
  FS_IMAGE_ACCEPT,
  IMPORT_IMAGE_LIMIT_BYTES,
  ROOT_PATH,
  UPLOAD_FILE_LIMIT_BYTES,
  exceedsLimit,
  joinPath,
  parentPath,
  resolveDirectoryInput,
} from '../model/files-view';
import type { FilesSnapshot, ListFilesResult } from '../model/files-view';
import { formatCount } from '../model/format';
import { isRepeatClick, recheckFiles, recheckFilesAfterRead, seeFiles } from '../model/mode-switch';
import type { SeenFiles } from '../model/mode-switch';
import type { Workbench } from '../model/workbench';
import { Panel } from './Panel';

// lrexos モードの「ファイル」のパネル（docs/architecture.md S4b-6）。
//
// HostFS のファイルの一覧と、ファイルの操作（ダウンロード・ファイルを置く・Export・Import・初期 FS に戻す）。
// ファイルは巻き戻らない（過去の位置でも、最新の中身を出す。UI-08）。操作の可否は、core の判定（写しの
// `uploadRefusal`・`replaceRefusal`）と、連続実行中か（ダウンロード・Export）で決める（HIS-05）。

/** LrexOS の著作権の表示（`dist/lrexos-LICENSE.txt`。docs/architecture.md S4b-3 (c)）の、サイトの中の名前。 */
export const LREXOS_LICENSE_FILE = 'lrexos-LICENSE.txt';

/** 著作権の表示へのリンクの文（ライセンスの名前）。言語によらず同じ。 */
export const LREXOS_LICENSE_NAME = 'MIT License';

/** Export・Import のボタンの表示。どちらの言語でも、そのまま書く（docs/architecture.md S4b-5 (d)）。 */
export const EXPORT_LABEL = 'Export';
export const IMPORT_LABEL = 'Import…';

/** 一覧の、ディレクトリの大きさの欄。言語によらず同じ。 */
const NO_SIZE = '—';

interface FilesPanelProps {
  /** lrexos モードの Workbench。 */
  readonly workbench: Workbench;
  /** 写しの `files`。 */
  readonly files: FilesSnapshot;
  /** 写しの `version`（`revision` が読めない間は、写しが新しくなるたびに一覧を読み直す。S4b-6 (a)）。 */
  readonly snapshotVersion: number;
  /** 連続実行中か（ダウンロード・Export を断る）。 */
  readonly running: boolean;
  /** 履歴の過去の位置を表示中か（ファイルは巻き戻らない、と添える）。 */
  readonly inPast: boolean;
  /** 取り込んだ LrexOS の版（`Workbench.lrexosVersion`）。 */
  readonly version: string;
  /** サイトの置き場所（`import.meta.env.BASE_URL`。公開のサイトは、ベースのパスの下にある。末尾は `/`）。 */
  readonly baseUrl: string;
  /** ファイル 1 つか、FS イメージを保存する（ブラウザのダウンロード）。渡せなければ、例外を投げる。テストでは偽物。 */
  readonly download?: ((name: string, bytes: Uint8Array) => void) | undefined;
  /** ブラウザに渡せなかった理由を渡す先。 */
  readonly report?: ((error: unknown) => void) | undefined;
}

/**
 * ファイルを置き換える前に、確かめているもの（Export していない変更があるとき）。`request` は、確かめを出した
 * 要求の番号。`seen` は、確かめの文と、その時の `revision`（押した時に比べる。S4b-6 (c)）。Import の `bytes` は、
 * もう読み終えた中身（読み終えた後に確かめ直すとき。読み直さない）。`focus` は、出した時に「やめる」へフォーカスを
 * 移すか（`'always'`: 押した操作の中で出す確かめ。いつも移す。`'if-free'`: 読み終わりで出す確かめ。移す時に、
 * ほかの所で打っている途中なら移さない。S4b-6 (c)。4B14-M01・4B15-M01）。
 */
type PendingReplace =
  | {
      readonly kind: 'import';
      readonly request: number;
      readonly file: BinaryFile;
      readonly bytes: Uint8Array | undefined;
      readonly seen: SeenFiles;
      readonly focus: ConfirmFocus;
    }
  | { readonly kind: 'reset'; readonly request: number; readonly seen: SeenFiles; readonly focus: ConfirmFocus };

type ConfirmFocus = 'always' | 'if-free';

const BUTTON_CLASS =
  'rounded border border-line px-2 py-1 text-sm text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint';

/** 「ファイル」のパネル。 */
export function FilesPanel({
  workbench,
  files,
  snapshotVersion,
  running,
  inPast,
  version,
  baseUrl,
  download = downloadBytes,
  report = console.error,
}: FilesPanelProps) {
  const t = useMessages();
  const baseId = useId();
  const [directory, setDirectory] = useState(ROOT_PATH);
  const [directoryInput, setDirectoryInput] = useState(ROOT_PATH);
  const [message, setMessage] = useState<FilesMessage>();
  const [pending, setPending] = useState<PendingReplace>();
  // フォーカスを移さずに知らせた確かめの、要求の番号（4B15-M01）。今の確かめの番号と同じ間だけ、知らせを出す
  // （確かめ直す・閉じると、今の確かめが替わるので、知らせは空になる）。要求の番号は、確かめごとに違う（1 つの
  // 要求から出す確かめは 1 つだけ）。確かめそのものは覚えない（読んだ中身を、閉じた後まで残さない。4B16-m01）。
  const [announced, setAnnounced] = useState<number>();
  const uploadInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  // 確かめを出すボタンと、確かめの「やめる」（フォーカスを移す先。S4b-6 (c)。4B13-M04）。
  const importButton = useRef<HTMLButtonElement>(null);
  const resetButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  // フォーカスを戻す先のボタンが止まっているときの、代わりの戻し先（4B14-m02）。
  const pathInput = useRef<HTMLInputElement>(null);
  // 「開く」を押した回（同じパスでも、一覧を読み直す。4B13-m02）。
  const [reload, setReload] = useState(0);

  // 別の Workbench を受け取ったら（モードを替えた）、前の確かめ・結果・ディレクトリを捨てる。
  const [owner, setOwner] = useState(workbench);
  if (owner !== workbench) {
    setOwner(workbench);
    setPending(undefined);
    setMessage(undefined);
    setDirectory(ROOT_PATH);
    setDirectoryInput(ROOT_PATH);
  }

  // 要求の番号（docs/architecture.md S4b-6 (c)）。操作を始める・確かめを押す・やめる・Workbench が替わる・
  // パネルを外すと進める。読み終わったときに、番号が今のものでなければ、使わない（結果も出さない）。
  // Workbench が替わる・外すときは、描き替えを画面に出すのと同じ時（レイアウトの後始末）に進める（後の
  // 受け身の後始末を待つ間に、古い読み込みが終わっても、使わないように。4B13-M02）。
  const requests = useRef(0);
  useLayoutEffect(
    () => () => {
      requests.current += 1;
    },
    [workbench],
  );
  const isCurrent = (request: number): boolean => request === requests.current;
  /** 新しい要求を始める（出している確かめと、読んでいる途中の要求を捨てる）。 */
  const begin = (): number => {
    setPending(undefined);
    requests.current += 1;
    return requests.current;
  };
  /** 今のファイルの状態（確かめを出す時・押した時に読む。描いた時の値を使わない）。 */
  const filesNow = () => workbench.getSnapshot().files;

  // 一覧は、Workbench・パス・`revision`・「開く」を押した回が変わったときだけ読み直す。`revision` が読めない間は、
  // 写しの版で。
  const listKey = files.revision === undefined ? `v${snapshotVersion}` : `r${files.revision}`;
  const listing = useMemo(
    () => readList(workbench, directory, `${listKey}:${reload}`),
    [workbench, directory, listKey, reload],
  );

  // 確かめを出した時と、確かめ直した時に、「やめる」へフォーカスを移す（消えるものがある操作なので、Enter で
  // そのまま進まないほう。S4b-6 (c)。4B13-M04）。読み終わりで出した確かめ（`'if-free'`）は、移す今、フォーカスが
  // 空いているときだけ移し、空いていなければ知らせる（読み終えた時に見ると、描くまでの間に利用者が移ったときに
  // 奪う。4B14-M01・4B15-M01）。
  useEffect(() => {
    if (pending === undefined) {
      return;
    }
    if (pending.focus === 'always' || focusIsFree(importButton.current)) {
      cancelButton.current?.focus();
    } else {
      setAnnounced(pending.request);
    }
  }, [pending]);
  /**
   * 「やめる」「置き換える」を押した後に、確かめを出したボタンへフォーカスを戻す。そのボタンが止まっていれば
   * （実行中など。止まったボタンはフォーカスを受けない）、パスの入力欄へ（4B14-m02）。
   */
  const returnFocus = (shown: PendingReplace): void => {
    const opener = (shown.kind === 'import' ? importButton : resetButton).current;
    (opener !== null && !opener.disabled ? opener : pathInput.current)?.focus();
  };

  const openDirectory = (path: string): void => {
    setDirectory(path);
    setDirectoryInput(path);
  };

  /**
   * 置き換える。確かめた後にファイルが変わっていれば、置き換えずに、もう一度確かめる（S4b-6 (c)）。`check` は
   * 見直し方（読み終えた直後の Import は `recheckFilesAfterRead`。4B13-C01）。
   */
  const replaceAfterCheck = (target: PendingReplace, check = recheckFiles): void => {
    const again = check(target.seen, filesNow());
    if (again !== undefined) {
      setMessage(undefined);
      setPending({ ...target, seen: again });
      return;
    }
    if (target.kind === 'reset') {
      setMessage(replaceMessage(undefined, workbench.resetFs()));
    } else if (target.bytes !== undefined) {
      setMessage(replaceMessage(target.file.name, workbench.importFs(target.file.name, target.bytes)));
    }
  };

  /** Import のファイルを読み、読み終えたら、確かめを見直して置き換える。 */
  const readImport = (request: number, file: BinaryFile, seen: SeenFiles): void => {
    void readBytes(file).then(
      (bytes) => {
        if (isCurrent(request)) {
          replaceAfterCheck(
            { kind: 'import', request, file, bytes, seen, focus: 'if-free' },
            recheckFilesAfterRead,
          );
        }
      },
      () => {
        if (isCurrent(request)) {
          setMessage({ kind: 'error', error: 'read-failed', name: file.name });
        }
      },
    );
  };

  const chooseUpload = (file: BinaryFile | undefined): void => {
    if (file === undefined) {
      return;
    }
    // 選択の画面を開いている間に、断る状態になったかもしれない。断るなら読まない（前の要求も捨てない。4B13-M03）。
    const refusal = filesNow()?.uploadRefusal;
    if (refusal !== undefined) {
      setMessage({ kind: 'error', error: 'refused', reason: refusal });
      return;
    }
    const request = begin();
    // 置く先は、選んだ時に決める（読んでいる間に、別のディレクトリを開いても変わらない）。
    const path = joinPath(directory, file.name);
    if (exceedsLimit(file, UPLOAD_FILE_LIMIT_BYTES)) {
      setMessage({ kind: 'error', error: 'too-large', name: file.name, limit: UPLOAD_FILE_LIMIT_BYTES });
      return;
    }
    void readBytes(file).then(
      (bytes) => {
        if (isCurrent(request)) {
          setMessage(uploadMessage(path, workbench.uploadFile(path, bytes)));
        }
      },
      () => {
        if (isCurrent(request)) {
          setMessage({ kind: 'error', error: 'read-failed', name: file.name });
        }
      },
    );
  };

  const chooseImport = (file: BinaryFile | undefined): void => {
    if (file === undefined) {
      return;
    }
    const refusal = filesNow()?.replaceRefusal;
    if (refusal !== undefined) {
      setMessage({ kind: 'error', error: 'refused', reason: refusal });
      return;
    }
    const request = begin();
    if (exceedsLimit(file, IMPORT_IMAGE_LIMIT_BYTES)) {
      setMessage({ kind: 'error', error: 'too-large', name: file.name, limit: IMPORT_IMAGE_LIMIT_BYTES });
      return;
    }
    const seen = seeFiles(filesNow());
    if (seen.loss !== undefined) {
      setMessage(undefined);
      setPending({ kind: 'import', request, file, bytes: undefined, seen, focus: 'always' });
      return;
    }
    readImport(request, file, seen);
  };

  const resetToInitial = (): void => {
    const request = begin();
    const seen = seeFiles(filesNow());
    if (seen.loss !== undefined) {
      setMessage(undefined);
      setPending({ kind: 'reset', request, seen, focus: 'always' });
      return;
    }
    setMessage(replaceMessage(undefined, workbench.resetFs()));
  };

  const exportAll = (): void => {
    begin();
    try {
      // ブラウザに渡せてから、変更の印を消す（渡せなければ、Workbench は何も変えない）。
      setMessage(downloadMessage(undefined, workbench.exportFs(download)));
    } catch (error) {
      report(error);
      setMessage({ kind: 'error', error: 'save-failed' });
    }
  };

  /**
   * ファイルを 1 つダウンロードする。何も変えないので、出している確かめも、読んでいる途中の要求も、そのままにする
   * （CP/M のディスクのパネルの、ファイルごとの「保存」と同じ）。
   */
  const downloadOne = (path: string): void => {
    try {
      setMessage(downloadMessage(path, workbench.downloadFile(path, download)));
    } catch (error) {
      report(error);
      setMessage({ kind: 'error', error: 'save-failed' });
    }
  };

  /**
   * 確かめで「置き換える」を押した。押した確かめは使い終わり、続きは新しい要求で行う。フォーカスは、確かめを出した
   * ボタンへ戻す（確かめ直すときは、また「やめる」へ移す）。
   */
  const confirmPending = (shown: PendingReplace): void => {
    if (!isCurrent(shown.request)) {
      return;
    }
    const request = begin();
    returnFocus(shown);
    if (shown.kind === 'import' && shown.bytes === undefined) {
      readImport(request, shown.file, shown.seen);
      return;
    }
    // 押した操作の中で確かめ直すので、確かめ直しは「やめる」へフォーカスを移す。
    replaceAfterCheck({ ...shown, request, focus: 'always' });
  };

  const cancelPending = (shown: PendingReplace): void => {
    if (isCurrent(shown.request)) {
      begin();
      returnFocus(shown);
    }
  };

  // 断る理由（S4b-6 (b)(d)）。違う理由ごとに 1 行。ボタンの説明は、そのボタンを断る理由の行を指す。
  const downloadRefusal: FilesRefusal | undefined = running ? 'cpu-running' : undefined;
  const { uploadRefusal, replaceRefusal } = files;
  const refusals = [...new Set([downloadRefusal, uploadRefusal, replaceRefusal])].filter(
    (reason): reason is FilesRefusal => reason !== undefined,
  );
  const reasonId = (reason: FilesRefusal | undefined): string | undefined =>
    reason === undefined ? undefined : `${baseId}-refusal-${reason}`;

  return (
    <Panel title={t.files.title} aside={<span className="text-xs text-muted">{t.files.location}</span>}>
      <div className="flex flex-col gap-2 text-sm">
        {files.changes === 'changed' ? (
          <p data-files="changes" data-changes="changed" className="m-0 font-semibold text-changed">
            {t.files.changed}
          </p>
        ) : files.changes === 'unknown' ? (
          <p data-files="changes" data-changes="unknown" className="m-0 font-semibold text-changed">
            {t.files.unknown}
          </p>
        ) : null}
        <p data-files="note" className="m-0 text-muted">
          {t.files.note}
        </p>
        {inPast ? (
          <p data-files="past-notice" className="m-0 text-changed">
            {t.files.pastNotice}
          </p>
        ) : null}

        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            openDirectory(resolveDirectoryInput(directory, directoryInput));
            setReload((count) => count + 1);
          }}
        >
          <label className="flex min-w-0 items-center gap-2 text-muted">
            {t.files.directory}
            <input
              ref={pathInput}
              type="text"
              value={directoryInput}
              spellCheck={false}
              onChange={(event) => setDirectoryInput(event.target.value)}
              className="w-56 min-w-0 rounded border border-line bg-raised px-2 py-1 font-mono text-sm text-ink"
            />
          </label>
          <button type="submit" className={BUTTON_CLASS}>
            {t.files.open}
          </button>
          <button
            type="button"
            title={t.files.upTitle}
            disabled={directory === ROOT_PATH}
            onClick={() => openDirectory(parentPath(directory))}
            className={BUTTON_CLASS}
          >
            {t.files.up}
          </button>
        </form>

        <FileList
          directory={directory}
          listing={listing}
          t={t.files}
          downloadRefusalId={reasonId(downloadRefusal)}
          onOpen={(name) => openDirectory(joinPath(directory, name))}
          onDownload={downloadOne}
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            title={t.files.uploadTitle(directory)}
            disabled={uploadRefusal !== undefined}
            aria-describedby={reasonId(uploadRefusal)}
            onClick={() => uploadInput.current?.click()}
            className={BUTTON_CLASS}
          >
            {t.files.upload}
          </button>
          <button
            type="button"
            title={t.files.exportTitle}
            disabled={downloadRefusal !== undefined}
            aria-describedby={reasonId(downloadRefusal)}
            onClick={exportAll}
            className={BUTTON_CLASS}
          >
            {EXPORT_LABEL}
          </button>
          <button
            type="button"
            ref={importButton}
            title={t.files.importTitle}
            disabled={replaceRefusal !== undefined}
            aria-describedby={reasonId(replaceRefusal)}
            onClick={() => importInput.current?.click()}
            className={BUTTON_CLASS}
          >
            {IMPORT_LABEL}
          </button>
          <button
            type="button"
            ref={resetButton}
            title={t.files.resetFsTitle}
            disabled={replaceRefusal !== undefined}
            aria-describedby={reasonId(replaceRefusal)}
            onClick={resetToInitial}
            className={BUTTON_CLASS}
          >
            {t.files.resetFs}
          </button>
          <FileInput inputRef={uploadInput} kind="upload" accept={undefined} onFile={chooseUpload} />
          <FileInput inputRef={importInput} kind="import" accept={FS_IMAGE_ACCEPT} onFile={chooseImport} />
        </div>

        {refusals.map((reason) => (
          <p key={reason} id={reasonId(reason)} data-files-refusal={reason} className="m-0 text-xs text-changed">
            {describeFilesRefusal(reason, t.files.refusals)}
          </p>
        ))}

        {/* フォーカスを移さずに出した確かめの知らせ（読み終わりの確かめ。S4b-6 (c)。4B14-M01）。いつも置く。 */}
        <p role="status" data-files-announce="" className="sr-only">
          {pending !== undefined && announced === pending.request ? t.files.confirmWaiting(confirmText(pending, t.files)) : ''}
        </p>

        {pending === undefined ? null : (
          <div
            role="alertdialog"
            aria-label={t.files.confirmLabel}
            aria-describedby={`${baseId}-confirm`}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                cancelPending(pending);
              }
            }}
            className="flex flex-wrap items-center gap-2 text-sm"
          >
            <span id={`${baseId}-confirm`} className="text-changed">
              {confirmText(pending, t.files)}
            </span>
            {/* 続けて押したクリックは受けない（確かめ直しに当たらないように。S4b-6 (c)。4B13-M01）。 */}
            <button
              type="button"
              disabled={replaceRefusal !== undefined}
              aria-describedby={reasonId(replaceRefusal)}
              onClick={(event) => {
                if (!isRepeatClick(event.detail)) {
                  confirmPending(pending);
                }
              }}
              className="rounded border border-changed px-2 py-1 font-semibold text-changed enabled:hover:bg-changed/15 disabled:cursor-not-allowed disabled:border-line disabled:text-faint"
            >
              {t.files.replace}
            </button>
            <button
              type="button"
              ref={cancelButton}
              onClick={() => cancelPending(pending)}
              className="rounded border border-line px-2 py-1 text-ink hover:bg-raised"
            >
              {t.files.cancel}
            </button>
          </div>
        )}

        {/* 操作の結果。誤りは、すぐに読み上げる。ほかは、急がない読み上げ。 */}
        {message === undefined ? null : isFilesError(message) ? (
          <p role="alert" data-files-message="error" className="m-0 break-words text-sm text-error">
            {describeFilesMessage(message, t.files)}
          </p>
        ) : (
          <p role="status" data-files-message="done" className="m-0 break-words text-sm text-muted">
            {describeFilesMessage(message, t.files)}
          </p>
        )}

        <p data-files="about" className="m-0 flex flex-wrap gap-x-3 text-xs text-muted">
          <span>{t.files.version(version)}</span>
          <a
            href={`${baseUrl}${LREXOS_LICENSE_FILE}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent underline"
          >
            {LREXOS_LICENSE_NAME}
          </a>
        </p>
      </div>
    </Panel>
  );
}

/**
 * 確かめの文: 何を置き換えるかと、失うもの（確かめを出すのは、ファイルの失うものがあるときだけ。S4b-6 (c)。
 * 4B13-M04）。
 */
function confirmText(shown: PendingReplace, t: Messages['files']): string {
  const target = shown.kind === 'import' ? t.confirmTarget.import(shown.file.name) : t.confirmTarget.reset;
  const loss = shown.seen.loss;
  return t.confirmText(
    target,
    loss === 'files-unknown' || loss === 'files-changed-since' ? t.confirm[loss] : t.confirm.files,
  );
}

/** ディレクトリ `directory` の一覧。`key` は、読み直す合図（中身は、Workbench が持つ）。 */
function readList(workbench: Workbench, directory: string, key: string): ListFilesResult {
  void key;
  return workbench.listFiles(directory);
}

interface FileListProps {
  readonly directory: string;
  readonly listing: ListFilesResult;
  readonly t: Messages['files'];
  /** ダウンロードを断る理由の行の id（断らなければ undefined）。 */
  readonly downloadRefusalId: string | undefined;
  readonly onOpen: (name: string) => void;
  readonly onDownload: (path: string) => void;
}

/**
 * 読み終わりで出す確かめで、「やめる」へフォーカスを移してよいか（4B14-M01）。フォーカスが「Import…」にあるか、
 * どこにも無いときだけ（ほかの所で打っている途中を止めない）。移す時に見る（4B15-M01）。
 */
function focusIsFree(importButton: HTMLButtonElement | null): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || active === importButton;
}

/**
 * 一覧（名前・大きさ・ダウンロード）。ディレクトリは、名前の後に `/`。押すと、その中を出す。一覧の誤りと
 * 「空のディレクトリです。」は、いつも置いた 1 つの急がない読み上げの要素に出す（一覧があるときは空。文だけを
 * 替える。S4b-6 (a)。4B14-m01）。
 */
function FileList({ directory, listing, t, downloadRefusalId, onOpen, onDownload }: FileListProps) {
  const notice = !listing.ok
    ? {
        kind: 'error' as const,
        text: listing.error === 'failed' ? t.listFailed : describeHostError(listing.error, directory, t.hostErrors),
      }
    : listing.value.length === 0
      ? { kind: 'empty' as const, text: t.empty }
      : undefined;
  return (
    <>
      <p
        role="status"
        data-files-list-status=""
        data-files-list={notice?.kind}
        className={
          notice === undefined
            ? 'sr-only'
            : notice.kind === 'error'
              ? 'm-0 break-words text-sm text-changed'
              : 'm-0 text-sm text-faint'
        }
      >
        {notice?.text}
      </p>
      {listing.ok && listing.value.length > 0 ? (
        <FileTable
          directory={directory}
          entries={listing.value}
          t={t}
          downloadRefusalId={downloadRefusalId}
          onOpen={onOpen}
          onDownload={onDownload}
        />
      ) : null}
    </>
  );
}

interface FileTableProps {
  readonly directory: string;
  readonly entries: Extract<ListFilesResult, { readonly ok: true }>['value'];
  readonly t: Messages['files'];
  readonly downloadRefusalId: string | undefined;
  readonly onOpen: (name: string) => void;
  readonly onDownload: (path: string) => void;
}

/** 一覧の表（名前・大きさ・ダウンロード）。 */
function FileTable({ directory, entries, t, downloadRefusalId, onOpen, onDownload }: FileTableProps) {
  return (
    <div className="max-h-48 overflow-y-auto rounded border border-line">
      <table
        aria-label={t.listLabel(directory)}
        data-files-list=""
        className="w-full border-collapse font-mono text-sm whitespace-nowrap"
      >
        <thead className="sticky top-0 bg-raised text-xs text-muted">
          <tr>
            <th scope="col" className="py-0.5 pr-3 pl-2 text-left font-normal">
              {t.columns.name}
            </th>
            <th scope="col" className="py-0.5 pr-3 text-right font-normal">
              {t.columns.size}
            </th>
            <th scope="col" className="py-0.5 pr-2 text-right font-normal">
              {t.columns.download}
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const path = joinPath(directory, entry.name);
            return (
              <tr key={entry.name} data-files-entry={entry.kind}>
                <th scope="row" className="py-0.5 pr-3 pl-2 text-left font-normal text-ink">
                  {entry.kind === 'directory' ? (
                    <button
                      type="button"
                      aria-label={t.openDirectoryLabel(path)}
                      onClick={() => onOpen(entry.name)}
                      className="text-accent underline"
                    >
                      {entry.name}/
                    </button>
                  ) : (
                    entry.name
                  )}
                </th>
                <td className="py-0.5 pr-3 text-right text-muted">
                  {entry.kind === 'directory' ? NO_SIZE : formatCount(entry.size)}
                </td>
                <td className="py-0.5 pr-2 text-right">
                  {entry.kind === 'file' ? (
                    <button
                      type="button"
                      aria-label={t.downloadLabel(path)}
                      title={t.downloadTitle}
                      disabled={downloadRefusalId !== undefined}
                      aria-describedby={downloadRefusalId}
                      onClick={() => onDownload(path)}
                      className="rounded border border-line px-2 font-sans text-xs text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint"
                    >
                      {t.download}
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface FileInputProps {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  /** どちらの欄か（テストが見分ける）。 */
  readonly kind: 'upload' | 'import';
  readonly accept: string | undefined;
  /** 選んだファイル（1 つ目。選ばずに閉じたときは undefined のことがある）。 */
  readonly onFile: (file: BinaryFile | undefined) => void;
}

/** 見えないファイルの欄（ボタンが開く。ディスクのパネルと同じ形）。 */
function FileInput({ inputRef, kind, accept, onFile }: FileInputProps) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept={accept}
      hidden
      tabIndex={-1}
      aria-hidden="true"
      data-files-input={kind}
      onChange={(event) => {
        // 欄の値を空にすると選んだファイルの一覧も空になるので、先に取る。
        const file = event.currentTarget.files?.[0];
        // 同じファイルを続けて選んでも、次の選択が届くように。
        event.currentTarget.value = '';
        onFile(file);
      }}
    />
  );
}
