import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { downloadBytes, readBytes } from '../browser-disk-file';
import type { BinaryFile } from '../browser-disk-file';
import { useMessages } from '../hooks/use-lang';
import { describeDiskMessage, describeDiskOrigin, isDiskError } from '../model/disk-text';
import type { DiskMessage } from '../model/disk-text';
import { DISK_IMAGE_ACCEPT, buildDiskView, checkHostFile, checkImageFile, driveLetter } from '../model/disk-view';
import type { DiskDriveSnapshot } from '../model/disk-view';
import { formatCount } from '../model/format';
import { isInPast } from '../model/history-view';
import type { DiskResetKind, Workbench } from '../model/workbench';
import { Panel } from './Panel';

interface DiskPanelProps {
  /** CP/M モードの Workbench。 */
  readonly workbench: Workbench;
  /** ドライブごとの状態（`WorkbenchSnapshot.disks`）。 */
  readonly disks: readonly DiskDriveSnapshot[];
  /** 履歴の過去の位置を表示しているか（操作は受けない）。 */
  readonly inPast: boolean;
  /** イメージか、ファイル 1 つを保存する（ブラウザのダウンロード）。渡せなければ、例外を投げる。テストでは偽物を渡す。 */
  readonly download?: ((name: string, bytes: Uint8Array) => void) | undefined;
  /** イメージをブラウザに渡せなかった理由を渡す先。 */
  readonly report?: ((error: unknown) => void) | undefined;
}

/**
 * 「ディスク」のパネル（docs/architecture.md S3b-8 (b)）。CP/M モードで、「画面とキー」のパネルの場所に置く。
 * A:・B: を並べ、ドライブごとに、入っているディスクのもと・ファイルの一覧・空きと、操作のボタンを出す。
 *
 * ディスクの中身は巻き戻らない。履歴の過去の位置では、今の中身を出したまま、ディスクを変える操作と
 * 「イメージを保存」（「変更あり」を消す）のボタンを止める。ファイルごとの「保存」は、何も変えないので、
 * 過去の位置でも押せる（docs/architecture.md S3c-5）。
 */
export function DiskPanel({ workbench, disks, inPast, download = downloadBytes, report = console.error }: DiskPanelProps) {
  const t = useMessages();
  return (
    <Panel title={t.disk.title} aside={<span className="text-xs text-muted">{t.disk.location}</span>}>
      {inPast ? (
        <p data-disk-notice="past" className="m-0 mb-3 text-xs text-changed">
          {t.disk.pastNotice}
        </p>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {disks.map((state, drive) => (
          <DriveCard
            key={driveLetter(drive)}
            workbench={workbench}
            drive={drive}
            state={state}
            inPast={inPast}
            download={download}
            report={report}
          />
        ))}
      </div>
    </Panel>
  );
}

/**
 * ディスクを入れ替える前に、確かめているもの（保存していない変更があるとき）。イメージの `bytes` は、
 * もう読み終えた中身（読んでいる間に変更ができて、入れる前に確かめるとき）。
 */
type PendingReplace =
  | { readonly kind: 'image'; readonly file: BinaryFile; readonly bytes?: Uint8Array | undefined }
  | { readonly kind: DiskResetKind };

interface DriveCardProps {
  readonly workbench: Workbench;
  readonly drive: number;
  readonly state: DiskDriveSnapshot;
  readonly inPast: boolean;
  readonly download: (name: string, bytes: Uint8Array) => void;
  readonly report: (error: unknown) => void;
}

const BUTTON_CLASS =
  'rounded border border-line px-2 py-1 text-sm text-ink enabled:hover:bg-raised disabled:cursor-not-allowed disabled:text-faint';

/** ドライブ 1 つ。 */
function DriveCard({ workbench, drive, state, inPast, download, report }: DriveCardProps) {
  const t = useMessages();
  const letter = driveLetter(drive);
  const { origin, version, dirty } = state;
  // 一覧は、版の番号が変わったときだけ作り直す（中身は、Workbench から読む）。
  const view = useMemo(() => readView(workbench, drive, version), [workbench, drive, version]);
  const [message, setMessage] = useState<DiskMessage>();
  const [pending, setPending] = useState<PendingReplace>();
  const imageInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // 読んでいる途中のファイルの番号。読み終わる前に次の操作を始めたら、前の結果は使わない。外した後も使わない。
  const reading = useRef(0);
  useEffect(
    () => () => {
      reading.current += 1;
    },
    [],
  );

  /** 新しい操作を始める（出している確かめと、読んでいる途中のファイルを捨てる）。 */
  const begin = (): number => {
    setPending(undefined);
    reading.current += 1;
    return reading.current;
  };

  /**
   * ファイルを読んでから、`apply` して、結果を出す（undefined なら、出している結果を消す）。読めなければ、誤りを出す。
   *
   * 読んでいる間に、履歴の過去の位置を通ったら、入れずに知らせる（読み終わったときに、最新の位置へ戻って
   * いても）。描き直しを待たずに分かるように、読んでいる間は、Workbench の知らせをじかに聞く。
   */
  const readThen = (file: BinaryFile, apply: (bytes: Uint8Array) => DiskMessage | undefined): void => {
    const id = begin();
    let visitedPast = isInPast(workbench.getSnapshot().history);
    const stopWatching = workbench.subscribe(() => {
      visitedPast ||= isInPast(workbench.getSnapshot().history);
    });
    void readBytes(file).then(
      (bytes) => {
        stopWatching();
        if (id === reading.current) {
          setMessage(visitedPast ? { kind: 'error', error: 'in-past' } : apply(bytes));
        }
      },
      () => {
        stopWatching();
        if (id === reading.current) {
          setMessage({ kind: 'error', error: 'read-failed', name: file.name });
        }
      },
    );
  };

  /** 読み終えたイメージを、ドライブに入れる。 */
  const insertImage = (file: BinaryFile, bytes: Uint8Array): DiskMessage => {
    const result = workbench.loadDiskImage(drive, file.name, bytes);
    if (result.ok) {
      return { kind: 'opened', name: file.name };
    }
    return result.error === 'size'
      ? { kind: 'error', error: 'size', name: file.name, expected: result.expected, actual: result.actual }
      : { kind: 'error', error: result.error };
  };

  /**
   * イメージを読んで、ドライブに入れる。`confirmed`（保存していない変更を捨てることを、確かめてある）で
   * なければ、読んでいる間に変更ができていたら（OS が書いた・ファイルを入れた）、入れる前に確かめる。
   */
  const openImage = (file: BinaryFile, confirmed: boolean): void => {
    readThen(file, (bytes) => {
      if (!confirmed && workbench.getSnapshot().disks[drive]?.dirty === true) {
        setPending({ kind: 'image', file, bytes });
        return undefined;
      }
      return insertImage(file, bytes);
    });
  };

  const reset = (kind: DiskResetKind): void => {
    begin();
    setMessage(workbench.resetDisk(drive, kind) ? { kind: 'reset', to: kind } : { kind: 'error', error: 'in-past' });
  };

  /** 入れ替える操作。保存していない変更があれば、先に確かめる。 */
  const replace = (next: PendingReplace): void => {
    if (dirty) {
      begin();
      setMessage(undefined);
      setPending(next);
    } else if (next.kind === 'image') {
      openImage(next.file, false);
    } else {
      reset(next.kind);
    }
  };

  const chooseImage = (file: BinaryFile | undefined): void => {
    if (file === undefined) {
      return;
    }
    const problem = checkImageFile(file);
    if (problem !== undefined) {
      begin();
      setMessage({ kind: 'error', error: 'size', name: file.name, ...problem });
      return;
    }
    replace({ kind: 'image', file });
  };

  const chooseFile = (file: BinaryFile | undefined): void => {
    if (file === undefined) {
      return;
    }
    const checked = checkHostFile(file);
    if (!checked.ok) {
      begin();
      setMessage({ kind: 'error', error: checked.error, name: file.name });
      return;
    }
    readThen(file, (bytes) => {
      const result = workbench.addDiskFile(drive, file.name, bytes);
      if (result.ok) {
        return { kind: 'added', name: result.name, replaced: result.replaced };
      }
      return result.error === 'in-past'
        ? { kind: 'error', error: 'in-past' }
        : { kind: 'error', error: result.error, name: file.name };
    });
  };

  const save = (): void => {
    begin();
    try {
      // ブラウザに渡せてから、「変更あり」を消す（渡せなければ、Workbench は何も変えない）。
      const saved = workbench.saveDiskImage(drive, download);
      setMessage(saved === undefined ? { kind: 'error', error: 'in-past' } : { kind: 'saved', name: saved.name });
    } catch (error) {
      report(error);
      setMessage({ kind: 'error', error: 'save-failed' });
    }
  };

  /**
   * 一覧のファイルを 1 つ、ディスクにあるまま保存する（ブラウザのダウンロード）。何も変えないので、
   * 過去の位置でも受け、出している確かめも、読んでいる途中のファイルも、そのままにする。
   */
  const saveFile = (name: string): void => {
    const bytes = workbench.readDiskFile(drive, name);
    if (bytes === undefined) {
      // 一覧を描いた後に、プログラムが消した。
      setMessage({ kind: 'error', error: 'file-missing', name });
      return;
    }
    try {
      download(name, bytes);
      setMessage({ kind: 'saved', name });
    } catch (error) {
      report(error);
      setMessage({ kind: 'error', error: 'save-failed' });
    }
  };

  const confirmPending = (): void => {
    if (pending === undefined) {
      return;
    }
    if (inPast) {
      // 確かめを出した後で、過去の位置へ動いた: ファイルを読み始めない。
      begin();
      setMessage({ kind: 'error', error: 'in-past' });
    } else if (pending.kind !== 'image') {
      reset(pending.kind);
    } else if (pending.bytes === undefined) {
      openImage(pending.file, true);
    } else {
      begin();
      setMessage(insertImage(pending.file, pending.bytes));
    }
  };

  return (
    <section
      aria-label={t.disk.drive(letter)}
      data-disk-drive={letter}
      className="flex min-w-0 flex-col gap-2 rounded border border-line p-3"
    >
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="m-0 font-mono text-sm font-semibold text-ink">{letter}:</h3>
        <span data-disk-origin={origin.kind} className="min-w-0 break-all text-sm text-muted">
          {describeDiskOrigin(origin, t.disk.origins)}
        </span>
        {dirty ? (
          <span data-disk-dirty="" title={t.disk.dirtyTitle} className="text-xs font-semibold text-changed">
            {t.disk.dirty}
          </span>
        ) : null}
      </header>

      {view.files.length === 0 ? (
        <p data-disk-files="none" className="m-0 text-sm text-faint">
          {t.disk.noFiles}
        </p>
      ) : (
        <div className="max-h-40 overflow-y-auto rounded border border-line">
          <table data-disk-files="" className="w-full border-collapse font-mono text-sm whitespace-nowrap">
            <thead className="sticky top-0 bg-raised text-xs text-muted">
              <tr>
                <th scope="col" className="py-0.5 pr-3 pl-2 text-left font-normal">
                  {t.disk.columns.name}
                </th>
                <th scope="col" className="py-0.5 pr-3 text-right font-normal">
                  {t.disk.columns.size}
                </th>
                <th scope="col" className="py-0.5 pr-2 text-right font-normal">
                  {t.disk.columns.save}
                </th>
              </tr>
            </thead>
            <tbody>
              {view.files.map((file) => (
                <tr key={file.name}>
                  <th scope="row" className="py-0.5 pr-3 pl-2 text-left font-normal text-ink">
                    {file.name}
                  </th>
                  <td className="py-0.5 pr-3 text-right text-muted">{formatCount(file.size)}</td>
                  <td className="py-0.5 pr-2 text-right">
                    <button
                      type="button"
                      data-disk-save-file={file.name}
                      aria-label={t.disk.saveFileLabel(file.name)}
                      title={t.disk.saveFileTitle}
                      onClick={() => saveFile(file.name)}
                      className="rounded border border-line px-2 font-sans text-xs text-ink hover:bg-raised"
                    >
                      {t.disk.saveFile}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p data-disk-summary="" className="m-0 text-xs text-muted">
        {t.disk.summary(formatCount(view.files.length), formatCount(view.freeBytes / 1024))}
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          title={t.disk.openImageTitle}
          disabled={inPast}
          onClick={() => imageInput.current?.click()}
          className={BUTTON_CLASS}
        >
          {t.disk.openImage}
        </button>
        <button type="button" title={t.disk.saveImageTitle} disabled={inPast} onClick={save} className={BUTTON_CLASS}>
          {t.disk.saveImage}
        </button>
        <button
          type="button"
          title={t.disk.addFileTitle}
          disabled={inPast}
          onClick={() => fileInput.current?.click()}
          className={BUTTON_CLASS}
        >
          {t.disk.addFile}
        </button>
        <button type="button" disabled={inPast} onClick={() => replace({ kind: 'blank' })} className={BUTTON_CLASS}>
          {t.disk.makeBlank}
        </button>
        {drive === 0 ? (
          <button type="button" disabled={inPast} onClick={() => replace({ kind: 'initial' })} className={BUTTON_CLASS}>
            {t.disk.restoreInitial}
          </button>
        ) : null}
        <FileInput inputRef={imageInput} kind="image" accept={DISK_IMAGE_ACCEPT} onFile={chooseImage} />
        <FileInput inputRef={fileInput} kind="file" accept={undefined} onFile={chooseFile} />
      </div>

      {pending === undefined ? null : (
        <div
          role="alertdialog"
          aria-label={t.disk.confirmLabel(letter)}
          className="flex flex-wrap items-center gap-2 text-sm"
        >
          <span className="text-changed">{t.disk.willLose(letter)}</span>
          <button
            type="button"
            onClick={confirmPending}
            className="rounded border border-changed px-2 py-1 font-semibold text-changed hover:bg-changed/15"
          >
            {t.disk.replace}
          </button>
          <button
            type="button"
            onClick={() => setPending(undefined)}
            className="rounded border border-line px-2 py-1 text-ink hover:bg-raised"
          >
            {t.disk.cancel}
          </button>
        </div>
      )}

      {/* 操作の結果。誤りは、すぐに読み上げる。ほかは、急がない読み上げ。 */}
      {message === undefined ? null : isDiskError(message) ? (
        <p role="alert" data-disk-message="error" className="m-0 break-words text-sm text-error">
          {describeDiskMessage(message, t.disk.messages)}
        </p>
      ) : (
        <p role="status" data-disk-message="done" className="m-0 break-words text-sm text-muted">
          {describeDiskMessage(message, t.disk.messages)}
        </p>
      )}
    </section>
  );
}

/** ドライブ `drive` の今の中身から、一覧を作る。`version` は、作り直す合図（中身は、Workbench が持つ）。 */
function readView(workbench: Workbench, drive: number, version: number) {
  void version;
  return buildDiskView(workbench.readDisk(drive));
}

interface FileInputProps {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  /** どちらの欄か（テストが見分ける）。 */
  readonly kind: 'image' | 'file';
  readonly accept: string | undefined;
  /** 選んだファイル（1 つ目。選ばずに閉じたときは undefined のことがある）。 */
  readonly onFile: (file: BinaryFile | undefined) => void;
}

/** 見えないファイルの欄（ボタンが開く。「Intel HEX を開く…」と同じ形）。 */
function FileInput({ inputRef, kind, accept, onFile }: FileInputProps) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept={accept}
      hidden
      tabIndex={-1}
      aria-hidden="true"
      data-disk-input={kind}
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
