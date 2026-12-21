import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BinaryFile } from '../../../src/ui/browser-disk-file';
import { LangContext } from '../../../src/ui/hooks/use-lang';
import { useWorkbench } from '../../../src/ui/hooks/use-workbench';
import { MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { isInPast } from '../../../src/ui/model/history-view';
import type { Workbench } from '../../../src/ui/model/workbench';
import { EXPORT_LABEL, FilesPanel, IMPORT_LABEL } from '../../../src/ui/panels/FilesPanel';
import { utf8 } from '../../helpers/host-fs';
import { FAILING_UNDO, lrexosBench, plantChange } from '../../helpers/lrexos-workbench';
import type { LrexosBench } from '../../helpers/lrexos-workbench';

// lrexos モードの「ファイル」のパネル（docs/architecture.md S4b-6・S4b-12 の「ステップ 5 で選んだ点」）。
// 要件: Stage 4b の UI-03（ファイルを置く）・UI-04（ダウンロード）・UI-05（Import・初期 FS に戻す）・UI-06（Export）・
// UI-07（変更の印と、失うものの確かめ）・UI-08（過去位置の注意）・UI-12（ブラウザのファイルの選択だけ）・HIS-05（操作の可否）。
//
// サービスは src/hostfs/ の本物（tests/helpers/lrexos-workbench.ts。OS の代わりに、小さなプログラム）。

const t = MESSAGES.ja;

/** `/home` と `/home/a.txt`（中身は `hello`）がある FS イメージ。 */
const HOME_IMAGE = JSON.stringify({
  format: 'lrexos-fs',
  version: 1,
  entries: [
    { path: '/dev', type: 'dir' },
    { path: '/home', type: 'dir' },
    { path: '/home/a.txt', type: 'file', content: 'aGVsbG8=' },
  ],
});

let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

interface HarnessProps {
  readonly workbench: Workbench;
  readonly lang: Lang;
  readonly download: (name: string, bytes: Uint8Array) => void;
  readonly report: (error: unknown) => void;
}

/** LrexosApp と同じ渡し方で、パネルだけを描く。 */
function Harness({ workbench, lang, download, report }: HarnessProps) {
  const snapshot = useWorkbench(workbench);
  return (
    <LangContext value={{ lang, messages: MESSAGES[lang], setLang: () => undefined }}>
      {snapshot.files === undefined ? null : (
        <FilesPanel
          workbench={workbench}
          files={snapshot.files}
          snapshotVersion={snapshot.version}
          running={snapshot.running}
          inPast={isInPast(snapshot.history)}
          version="0.5.0"
          baseUrl="/"
          download={download}
          report={report}
        />
      )}
    </LangContext>
  );
}

interface Rendered {
  readonly bench: LrexosBench;
  readonly workbench: Workbench;
  /** ダウンロードに渡した名前と、中身（UTF-8 の文字列）。 */
  readonly downloads: { readonly name: string; readonly text: string }[];
  readonly reported: unknown[];
  /** 別の Workbench か、別の言語で描き直す。 */
  readonly rerender: (options: { workbench?: Workbench; lang?: Lang }) => void;
  readonly unmount: () => void;
}

function renderPanel(
  options: { bench?: LrexosBench; lang?: Lang; download?: (name: string, bytes: Uint8Array) => void } = {},
): Rendered {
  const bench = options.bench ?? lrexosBench();
  const downloads: { name: string; text: string }[] = [];
  const reported: unknown[] = [];
  const download =
    options.download ??
    ((name: string, bytes: Uint8Array) => {
      downloads.push({ name, text: new TextDecoder().decode(bytes) });
    });
  const report = (error: unknown) => reported.push(error);
  const element = (workbench: Workbench, lang: Lang) => (
    <StrictMode>
      <Harness workbench={workbench} lang={lang} download={download} report={report} />
    </StrictMode>
  );
  const view = render(element(bench.workbench, options.lang ?? 'ja'));
  return {
    bench,
    workbench: bench.workbench,
    downloads,
    reported,
    rerender: ({ workbench = bench.workbench, lang = options.lang ?? 'ja' }) => view.rerender(element(workbench, lang)),
    unmount: view.unmount,
  };
}

/** `/home` のある FS にする（Import。変更の基準も新しくなる）。 */
function withHome(workbench: Workbench): void {
  act(() => {
    expect(workbench.importFs('setup.json', utf8(HOME_IMAGE))).toEqual({ status: 'done' });
  });
}

/** Export していない変更を作る（アップロード）。 */
function changeFiles(workbench: Workbench, name = '/changed.txt'): void {
  act(() => {
    expect(workbench.uploadFile(name, utf8('x'))).toMatchObject({ status: 'done' });
  });
}

function filesPanel(): HTMLElement {
  return screen.getByRole('region', { name: t.files.title });
}

function button(name: string, lang: Lang = 'ja'): HTMLButtonElement {
  void lang;
  return within(filesPanel()).getByRole<HTMLButtonElement>('button', { name });
}

function pathInput(): HTMLInputElement {
  return within(filesPanel()).getByRole<HTMLInputElement>('textbox', { name: t.files.directory });
}

/** パスの入力欄に書いて、開く。 */
function openPath(text: string): void {
  fireEvent.change(pathInput(), { target: { value: text } });
  fireEvent.click(button(t.files.open));
}

/** 一覧の名前（ディレクトリは `/` 付き）。 */
function listed(): string[] {
  return Array.from(filesPanel().querySelectorAll('[data-files-entry] th')).map((cell) => cell.textContent ?? '');
}

/** 一覧の大きさの欄。 */
function sizes(): string[] {
  return Array.from(filesPanel().querySelectorAll('[data-files-entry] td:first-of-type')).map(
    (cell) => cell.textContent ?? '',
  );
}

function listNotice(): string | null {
  return filesPanel().querySelector('[data-files-list="error"], [data-files-list="empty"]')?.textContent ?? null;
}

/** 結果の知らせ（1 つ）。誤りは、すぐに読み上げる（`alert`）。ほかは、急がない読み上げ（`status`）。 */
function message(): { kind: string | null; text: string } | null {
  const element = filesPanel().querySelector<HTMLElement>('[data-files-message]');
  if (element === null) {
    return null;
  }
  expect(filesPanel().querySelectorAll('[data-files-message]')).toHaveLength(1);
  expect(element.getAttribute('role')).toBe(element.dataset.filesMessage === 'error' ? 'alert' : 'status');
  return { kind: element.dataset.filesMessage ?? null, text: element.textContent ?? '' };
}

function confirmDialog(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: t.files.confirmLabel });
}

/** 確かめの文（何を置き換えるかと、失うもの）。確かめの説明（`aria-describedby`）が指す文を読む。 */
function confirmText(): string {
  const dialog = confirmDialog();
  return dialog === null ? '' : (describedBy(dialog) ?? '');
}

/** フォーカスを移さずに出した確かめの知らせ（見えない読み上げの要素）。 */
function announce(): string | null {
  return filesPanel().querySelector('[data-files-announce]')?.textContent ?? null;
}

/** 確かめの「置き換える」。 */
function replaceButton(): HTMLButtonElement {
  return within(confirmDialog()!).getByRole<HTMLButtonElement>('button', { name: t.files.replace });
}

/** 確かめの「やめる」。 */
function cancelButton(): HTMLButtonElement {
  return within(confirmDialog()!).getByRole<HTMLButtonElement>('button', { name: t.files.cancel });
}

function refusalLines(): [string, string][] {
  return Array.from(filesPanel().querySelectorAll<HTMLElement>('[data-files-refusal]')).map((line) => [
    line.dataset.filesRefusal ?? '',
    line.textContent ?? '',
  ]);
}

/** ボタンの説明（`aria-describedby` が指す行の文）。 */
function describedBy(element: HTMLElement): string | null {
  const id = element.getAttribute('aria-describedby');
  return id === null ? null : (document.getElementById(id)?.textContent ?? null);
}

function choose(kind: 'upload' | 'import', file: BinaryFile): void {
  const input = filesPanel().querySelector<HTMLInputElement>(`[data-files-input="${kind}"]`)!;
  fireEvent.change(input, { target: { files: [file] } });
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

interface FakeFile extends BinaryFile {
  /** 中身を読まれた回数。 */
  reads(): number;
}

/** すぐに読めるファイル。`size` を渡すと、中身と違う大きさを名乗る。 */
function fileOf(name: string, text: string, size?: number): FakeFile {
  const bytes = utf8(text);
  let reads = 0;
  return {
    name,
    size: size ?? bytes.length,
    arrayBuffer: () => {
      reads += 1;
      return Promise.resolve(bytes.slice().buffer);
    },
    reads: () => reads,
  };
}

/** 読めないファイル。 */
function brokenFile(name: string): FakeFile {
  let reads = 0;
  return {
    name,
    size: 1,
    arrayBuffer: () => {
      reads += 1;
      return Promise.reject(new Error('unreadable'));
    },
    reads: () => reads,
  };
}

/**
 * `finish` を呼ぶまで、読み終わらないファイル。`finish` に渡した `afterRead` は、読み終わりの処理（パネルの
 * `then`）の後、描き替えの前に呼ぶ（同じ `act` の中）。
 */
function slowFile(
  name: string,
  text: string,
): { file: FakeFile; finish: (afterRead?: () => void) => Promise<void> } {
  const bytes = utf8(text);
  let finishRead: (buffer: ArrayBuffer) => void = () => {
    throw new Error(`${name} は、まだ読み始めていない`);
  };
  let reads = 0;
  const file: FakeFile = {
    name,
    size: bytes.length,
    arrayBuffer: () => {
      reads += 1;
      return new Promise<ArrayBuffer>((resolve) => {
        finishRead = resolve;
      });
    },
    reads: () => reads,
  };
  return {
    file,
    finish: async (afterRead) => {
      await act(async () => {
        finishRead(bytes.slice().buffer);
        await Promise.resolve();
        await Promise.resolve();
        afterRead?.();
      });
    },
  };
}

/** `fail` を呼ぶまで、読み終わらず、呼ぶと読めないファイル。 */
function slowBrokenFile(name: string): { file: FakeFile; fail: () => Promise<void> } {
  let failRead: (error: Error) => void = () => {
    throw new Error(`${name} は、まだ読み始めていない`);
  };
  let reads = 0;
  const file: FakeFile = {
    name,
    size: 1,
    arrayBuffer: () => {
      reads += 1;
      return new Promise<ArrayBuffer>((_resolve, reject) => {
        failRead = reject;
      });
    },
    reads: () => reads,
  };
  return {
    file,
    fail: async () => {
      await act(async () => {
        failRead(new Error('unreadable'));
        await Promise.resolve();
        await Promise.resolve();
      });
    },
  };
}

/** `path` のディレクトリにある名前（パネルを通さずに、Workbench から読む）。 */
function namesIn(workbench: Workbench, path: string): string[] {
  const result = workbench.listFiles(path);
  return result.ok ? result.value.map(({ name }) => name) : [];
}

/** 過去の位置へ動く。 */
function goPast(workbench: Workbench): void {
  act(() => {
    workbench.step();
    workbench.step();
    workbench.stepBack();
  });
  expect(isInPast(workbench.getSnapshot().history)).toBe(true);
}

describe('一覧と、ディレクトリの移動（S4b-6 (a)）', () => {
  it('初めは / の一覧。ディレクトリは名前の後に /、大きさは「—」。押すと、その中を出し、「上へ」で戻る（ルートでは止める）', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    expect(pathInput().value).toBe('/');
    expect(listed()).toEqual(['dev/', 'home/']);
    expect(sizes()).toEqual(['—', '—']);
    expect(button(t.files.up).disabled).toBe(true);
    fireEvent.click(button(t.files.openDirectoryLabel('/home')));
    expect(pathInput().value).toBe('/home');
    expect(listed()).toEqual(['a.txt']);
    expect(sizes()).toEqual(['5']);
    expect(within(filesPanel()).getByRole('table', { name: t.files.listLabel('/home') })).toBeTruthy();
    fireEvent.click(button(t.files.up));
    expect(pathInput().value).toBe('/');
    expect(listed()).toEqual(['dev/', 'home/']);
  });

  it('パスの入力欄: 相対のパスは今のディレクトリにつなぐ。終わりの / は除く（ルートは除かない）。空なら /', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    openPath('home/');
    expect(pathInput().value).toBe('/home');
    expect(listed()).toEqual(['a.txt']);
    openPath('');
    expect(pathInput().value).toBe('/');
    openPath('/home///');
    expect(pathInput().value).toBe('/home');
    openPath('/');
    expect(listed()).toEqual(['dev/', 'home/']);
  });

  it('無いディレクトリは「… はありません」。「上へ」で戻れる。ファイル・形の正しくないパスは、サービスの誤りの文', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    openPath('/home/nope');
    expect(listNotice()).toBe('「/home/nope」はありません。');
    expect(listed()).toEqual([]);
    fireEvent.click(button(t.files.up));
    expect(listed()).toEqual(['a.txt']);
    openPath('/home/a.txt');
    expect(listNotice()).toBe(t.files.hostErrors['not-directory']('/home/a.txt'));
    openPath('/a//b');
    expect(listNotice()).toBe(t.files.hostErrors['invalid-path']('/a//b'));
  });

  it('空のディレクトリは「空のディレクトリです。」', () => {
    renderPanel();
    openPath('/dev');
    expect(listNotice()).toBe('空のディレクトリです。');
  });

  it('ファイルの木が変わると、読み直す。今のディレクトリが消えたら「… はありません」', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    openPath('/home');
    changeFiles(bench.workbench, '/home/b.txt');
    expect(listed()).toEqual(['a.txt', 'b.txt']);
    // 初期 FS に戻すと、/home は無くなる。
    act(() => {
      expect(bench.workbench.resetFs()).toEqual({ status: 'done' });
    });
    expect(listNotice()).toBe('「/home」はありません。');
  });

  it('revision が読めない間は、写しが新しくなるたびに読み直す。読み直しの失敗は「一覧を読めませんでした」', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const list = vi.fn(bench.fs.list);
    bench.hooks.host.list = list;
    bench.hooks.host.revision = () => {
      throw new Error('revision failed');
    };
    act(() => bench.workbench.step());
    const afterFirst = list.mock.calls.length;
    expect(afterFirst).toBeGreaterThan(0);
    act(() => bench.workbench.step());
    expect(list.mock.calls.length).toBeGreaterThan(afterFirst);
    bench.hooks.host.list = () => {
      throw new Error('list failed');
    };
    act(() => bench.workbench.step());
    expect(listNotice()).toBe('一覧を読めませんでした（詳しくは、ブラウザのコンソール）。');
  });

  it('revision が変わらなければ、写しが新しくなっても読み直さない', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const list = vi.fn(bench.fs.list);
    bench.hooks.host.list = list;
    act(() => bench.workbench.step());
    act(() => bench.workbench.step());
    expect(list).not.toHaveBeenCalled();
  });
});

describe('ダウンロードと Export（UI-04・UI-06・HIS-05）', () => {
  it('ダウンロード: パスの最後の名前と、生のバイトを渡す。過去の位置でも押せる', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    const shown = renderPanel({ bench });
    openPath('/home');
    goPast(bench.workbench);
    const download = button(t.files.downloadLabel('/home/a.txt'));
    expect(download.disabled).toBe(false);
    fireEvent.click(download);
    expect(shown.downloads).toEqual([{ name: 'a.txt', text: 'hello' }]);
    expect(message()).toEqual({ kind: 'done', text: '「a.txt」のダウンロードを始めました。' });
  });

  it('Export: Import したファイルの名前と FS イメージを渡し、変更の印が消える', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    const shown = renderPanel({ bench });
    changeFiles(bench.workbench);
    expect(filesPanel().querySelector('[data-files="changes"]')).not.toBeNull();
    fireEvent.click(button(EXPORT_LABEL));
    expect(shown.downloads.map(({ name }) => name)).toEqual(['setup.json']);
    expect(JSON.parse(shown.downloads[0]!.text)).toMatchObject({ format: 'lrexos-fs', version: 1 });
    expect(shown.downloads[0]!.text).toContain('/changed.txt');
    expect(message()).toEqual({ kind: 'done', text: '「setup.json」のダウンロードを始めました。' });
    expect(filesPanel().querySelector('[data-files="changes"]')).toBeNull();
  });

  it('渡せなければ、誤りを出し、理由を渡す。変更の印は残る（Export・ダウンロード）', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    const failure = new Error('no download');
    const shown = renderPanel({
      bench,
      download: () => {
        throw failure;
      },
    });
    changeFiles(bench.workbench);
    fireEvent.click(button(EXPORT_LABEL));
    expect(message()).toEqual({ kind: 'error', text: t.files.messages.saveFailed });
    expect(filesPanel().querySelector('[data-files="changes"]')).not.toBeNull();
    openPath('/home');
    fireEvent.click(button(t.files.downloadLabel('/home/a.txt')));
    expect(message()).toEqual({ kind: 'error', text: t.files.messages.saveFailed });
    expect(shown.reported).toEqual([failure, failure]);
  });

  it('一覧を出した後にファイルが無くなっていたら、ダウンロードは「… はありません」。サービスの例外は「操作に失敗しました」', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    openPath('/home');
    bench.hooks.host.readFile = () => ({ ok: false, error: 'not-found' });
    fireEvent.click(button(t.files.downloadLabel('/home/a.txt')));
    expect(message()).toEqual({ kind: 'error', text: '「/home/a.txt」はありません。' });
    bench.hooks.host.exportImage = () => {
      throw new Error('export failed');
    };
    fireEvent.click(button(EXPORT_LABEL));
    expect(message()).toEqual({ kind: 'error', text: '操作に失敗しました（詳しくは、ブラウザのコンソール）。' });
    expect(errors).toHaveBeenCalled();
  });
});

describe('操作の可否と、断る理由（HIS-05・S4b-6 (b)(d)）', () => {
  it('連続実行中は、どの操作も止め、理由を 1 行に出す（ボタンの説明は、その行）。止めると戻る', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    openPath('/home');
    act(() => bench.workbench.run());
    const buttons = [
      button(t.files.upload),
      button(EXPORT_LABEL),
      button(IMPORT_LABEL),
      button(t.files.resetFs),
      button(t.files.downloadLabel('/home/a.txt')),
    ];
    expect(buttons.map((item) => item.disabled)).toEqual([true, true, true, true, true]);
    expect(refusalLines()).toEqual([['cpu-running', '実行中です。Pause してください。']]);
    expect(buttons.map(describedBy)).toEqual(new Array(5).fill('実行中です。Pause してください。'));
    act(() => bench.workbench.pause());
    expect(buttons.map((item) => item.disabled)).toEqual([false, false, false, false, false]);
    expect(refusalLines()).toEqual([]);
    expect(buttons.map((item) => item.getAttribute('aria-describedby'))).toEqual([null, null, null, null, null]);
  });

  it('過去の位置では、ファイルを置く・Import・初期 FS に戻すを止める（ダウンロード・Export は押せる）。「ファイルは巻き戻りません」も出す', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    goPast(bench.workbench);
    expect(filesPanel().querySelector('[data-files="past-notice"]')?.textContent).toBe(t.files.pastNotice);
    expect([button(t.files.upload), button(IMPORT_LABEL), button(t.files.resetFs)].map((b) => b.disabled)).toEqual([
      true,
      true,
      true,
    ]);
    expect(button(EXPORT_LABEL).disabled).toBe(false);
    expect(refusalLines()).toEqual([['past', '過去の位置を見ています。最新の位置へ戻ってから行ってください。']]);
    expect(describedBy(button(IMPORT_LABEL))).toBe('過去の位置を見ています。最新の位置へ戻ってから行ってください。');
    expect(button(EXPORT_LABEL).getAttribute('aria-describedby')).toBeNull();
  });

  it('「Reset が要る」の間は、変える操作を止める（理由は「Reset が要ります。」）', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    act(() => {
      bench.workbench.step();
      bench.workbench.step();
      plantChange(bench.workbench, FAILING_UNDO);
      bench.workbench.stepBack();
    });
    expect(bench.workbench.getSnapshot().gate).toBe('reset-required');
    expect(button(t.files.upload).disabled).toBe(true);
    expect(button(t.files.resetFs).disabled).toBe(true);
    expect(refusalLines()).toEqual([['reset-required', 'Reset が要ります。']]);
  });
});

describe('ファイルを置く（UI-03・UI-12）', () => {
  it('選んだファイルを、今のディレクトリに置く。同じ名前は置き換える', async () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    openPath('/home');
    choose('upload', fileOf('b.txt', 'bee'));
    await settle();
    expect(message()).toEqual({ kind: 'done', text: '/home/b.txt を置きました。' });
    expect(listed()).toEqual(['a.txt', 'b.txt']);
    choose('upload', fileOf('b.txt', 'bee2'));
    await settle();
    expect(message()).toEqual({ kind: 'done', text: '/home/b.txt を置き換えました。' });
    expect(filesPanel().querySelector('[data-files="changes"]')?.textContent).toBe(t.files.changed);
  });

  it('1 MiB を超えるファイルは、読む前に断る。ちょうど 1 MiB は読んで置く', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const big = fileOf('big.bin', 'x', 1024 * 1024 + 1);
    choose('upload', big);
    await settle();
    expect(big.reads()).toBe(0);
    expect(message()).toEqual({ kind: 'error', text: '「big.bin」は大きすぎます（1 MiB まで）。' });
    const exact = fileOf('exact.bin', 'x'.repeat(1024 * 1024));
    choose('upload', exact);
    await settle();
    expect(exact.reads()).toBe(1);
    expect(message()).toEqual({ kind: 'done', text: '/exact.bin を置きました。' });
  });

  it('読めなければ「「…」を読めませんでした。」（何も置かない）', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    choose('upload', brokenFile('broken.txt'));
    await settle();
    expect(message()).toEqual({ kind: 'error', text: '「broken.txt」を読めませんでした。' });
    expect(namesIn(bench.workbench, '/')).toEqual(['dev']);
  });

  it('サービスの誤りは、種類ごとの文（予約のディレクトリ・名前が長すぎる・ゲストが開いている）', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    openPath('/dev');
    choose('upload', fileOf('x.txt', 'x'));
    await settle();
    expect(message()).toEqual({ kind: 'error', text: '「/dev/x.txt」は、予約のディレクトリの中なので、置けません。' });
    openPath('/');
    const long = 'a'.repeat(64);
    choose('upload', fileOf(long, 'x'));
    await settle();
    expect(message()?.text).toBe(t.files.hostErrors['name-too-long'](`/${long}`));
    bench.hooks.host.writeFile = () => ({ ok: false, error: 'busy' });
    choose('upload', fileOf('open.txt', 'x'));
    await settle();
    expect(message()).toEqual({ kind: 'error', text: 'ゲストが開いているファイルは、置き換えられません（/open.txt）。' });
  });

  it('置く途中の予想しない例外は、ファイルが変わったかを添える（比べて同じなら「変わっていません」）', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    bench.hooks.host.writeFile = () => {
      throw new Error('write failed');
    };
    choose('upload', fileOf('a.txt', 'x'));
    await settle();
    expect(message()).toEqual({ kind: 'error', text: '/a.txt を置く途中で誤りが起きました。ファイルは変わっていません。' });
  });

  it('置く先は、選んだ時に決める（読んでいる間に、別のディレクトリを開いても変わらない。4B1-M13）', async () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    openPath('/home');
    const slow = slowFile('b.txt', 'bee');
    choose('upload', slow.file);
    openPath('/');
    await slow.finish();
    expect(namesIn(bench.workbench, '/home')).toEqual(['a.txt', 'b.txt']);
    expect(namesIn(bench.workbench, '/')).toEqual(['dev', 'home']);
    expect(message()).toEqual({ kind: 'done', text: '/home/b.txt を置きました。' });
  });

  it('読んでいる間に次の操作を始めたら、前の要求は使わない（置かない・結果を出さない）', async () => {
    const bench = lrexosBench();
    const shown = renderPanel({ bench });
    const slow = slowFile('b.txt', 'bee');
    choose('upload', slow.file);
    fireEvent.click(button(EXPORT_LABEL));
    await slow.finish();
    expect(namesIn(bench.workbench, '/')).toEqual(['dev']);
    expect(shown.downloads.map(({ name }) => name)).toEqual(['lrexos-fs.json']);
    expect(message()).toEqual({ kind: 'done', text: '「lrexos-fs.json」のダウンロードを始めました。' });
  });

  it('ダウンロードとディレクトリの移動は、読んでいる途中の要求を捨てない', async () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    openPath('/home');
    const slow = slowFile('b.txt', 'bee');
    choose('upload', slow.file);
    fireEvent.click(button(t.files.downloadLabel('/home/a.txt')));
    fireEvent.click(button(t.files.up));
    await slow.finish();
    expect(namesIn(bench.workbench, '/home')).toEqual(['a.txt', 'b.txt']);
  });

  it('パネルを外した後に読み終わっても、置かない', async () => {
    const bench = lrexosBench();
    const shown = renderPanel({ bench });
    const slow = slowFile('b.txt', 'bee');
    choose('upload', slow.file);
    shown.unmount();
    await slow.finish();
    expect(namesIn(bench.workbench, '/')).toEqual(['dev']);
  });

  it('Workbench が替わった後に読み終わっても、どちらにも置かない。ディレクトリは / に戻る', async () => {
    const first = lrexosBench();
    withHome(first.workbench);
    const shown = renderPanel({ bench: first });
    openPath('/home');
    const slow = slowFile('b.txt', 'bee');
    choose('upload', slow.file);
    const second = lrexosBench();
    shown.rerender({ workbench: second.workbench });
    expect(pathInput().value).toBe('/');
    await slow.finish();
    expect(namesIn(first.workbench, '/home')).toEqual(['a.txt']);
    expect(namesIn(second.workbench, '/')).toEqual(['dev']);
    expect(message()).toBeNull();
  });
});

describe('Import と初期 FS に戻す（UI-05・UI-07）', () => {
  it('変更が無ければ、確かめずに読み込み、OS を起動し直す', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    choose('import', fileOf('backup.json', HOME_IMAGE));
    await settle();
    expect(confirmDialog()).toBeNull();
    expect(message()).toEqual({ kind: 'done', text: '「backup.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。' });
    expect(listed()).toEqual(['dev/', 'home/']);
    expect(bench.workbench.getSnapshot().files?.origin).toEqual({ kind: 'imported', name: 'backup.json' });
  });

  it('変更があれば、読む前にパネルの中で確かめる。「置き換える」で読み込む。「やめる」は何もしない', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    const cancelled = fileOf('backup.json', HOME_IMAGE);
    choose('import', cancelled);
    expect(confirmText()).toBe('「backup.json」を読み込みます。Export していない変更は失われます。');
    expect(cancelled.reads()).toBe(0);
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: t.files.cancel }));
    await settle();
    expect(confirmDialog()).toBeNull();
    expect(cancelled.reads()).toBe(0);
    expect(namesIn(bench.workbench, '/')).toEqual(['changed.txt', 'dev']);
    const file = fileOf('backup.json', HOME_IMAGE);
    choose('import', file);
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: t.files.replace }));
    await settle();
    expect(file.reads()).toBe(1);
    expect(message()?.text).toBe('「backup.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
    expect(namesIn(bench.workbench, '/')).toEqual(['dev', 'home']);
  });

  it('8 MiB を超えるファイルは、確かめを出さずに、読む前に断る。ちょうど 8 MiB は確かめる', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    const big = fileOf('big.json', HOME_IMAGE, 8 * 1024 * 1024 + 1);
    choose('import', big);
    await settle();
    expect(confirmDialog()).toBeNull();
    expect(big.reads()).toBe(0);
    expect(message()).toEqual({ kind: 'error', text: '「big.json」は大きすぎます（8 MiB まで）。' });
    choose('import', fileOf('edge.json', HOME_IMAGE, 8 * 1024 * 1024));
    expect(confirmDialog()).not.toBeNull();
    expect(message()).toBeNull();
  });

  it('確かめの後にファイルが変わると、読み込まずに確かめ直す。読んだ中身は読み直さない', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    const file = fileOf('backup.json', HOME_IMAGE);
    choose('import', file);
    changeFiles(bench.workbench, '/later.txt');
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: t.files.replace }));
    await settle();
    expect(confirmText()).toBe('「backup.json」を読み込みます。確かめた後に、ファイルが変わりました。Export していない変更は失われます。');
    expect(namesIn(bench.workbench, '/')).toEqual(['changed.txt', 'dev', 'later.txt']);
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: t.files.replace }));
    await settle();
    expect(file.reads()).toBe(1);
    expect(namesIn(bench.workbench, '/')).toEqual(['dev', 'home']);
  });

  it('変更が無いと見て読んでいる間に変わると、読み終えた後に確かめる', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const slow = slowFile('backup.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(confirmDialog()).toBeNull();
    changeFiles(bench.workbench);
    await slow.finish();
    expect(confirmText()).toBe('「backup.json」を読み込みます。確かめた後に、ファイルが変わりました。Export していない変更は失われます。');
    expect(namesIn(bench.workbench, '/')).toEqual(['changed.txt', 'dev']);
  });

  it('「変更あり」の文で押した後に revision が読めなくなると、「分からない」の文で確かめ直す。その文で押すと進む', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    choose('import', fileOf('backup.json', HOME_IMAGE));
    bench.hooks.host.revision = () => {
      throw new Error('revision failed');
    };
    // 写しが新しくなると、読めないことが分かる（確かめは、知らせた写しを読む。モードの切り替えと同じ）。
    act(() => bench.workbench.step());
    expect(confirmText()).toBe('「backup.json」を読み込みます。Export していない変更は失われます。');
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: t.files.replace }));
    await settle();
    expect(confirmText()).toBe('「backup.json」を読み込みます。変更があるか確かめられません。Export していない変更は失われます。');
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: t.files.replace }));
    await settle();
    expect(confirmDialog()).toBeNull();
    expect(message()?.text).toBe('「backup.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
  });

  it('始めから「分からない」なら、その文で確かめる', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    bench.hooks.host.revision = () => {
      throw new Error('revision failed');
    };
    act(() => bench.workbench.step());
    fireEvent.click(button(t.files.resetFs));
    expect(confirmText()).toBe('初期 FS に戻します。変更があるか確かめられません。Export していない変更は失われます。');
  });

  it('確かめの「置き換える」を、描き直す前に二度押しても、読み込みは 1 回', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    const importFs = vi.spyOn(bench.workbench, 'importFs');
    const file = fileOf('backup.json', HOME_IMAGE);
    choose('import', file);
    const replace = within(confirmDialog()!).getByRole('button', { name: t.files.replace });
    act(() => {
      replace.click();
      replace.click();
    });
    await settle();
    expect(file.reads()).toBe(1);
    expect(importFs).toHaveBeenCalledTimes(1);
  });

  it('古い確かめの「やめる」「置き換える」は、後の確かめを閉じない・使わない', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    const file = fileOf('backup.json', HOME_IMAGE);
    choose('import', file);
    const oldCancel = within(confirmDialog()!).getByRole('button', { name: t.files.cancel });
    const oldReplace = within(confirmDialog()!).getByRole('button', { name: t.files.replace });
    const reset = button(t.files.resetFs);
    act(() => {
      reset.click();
      oldCancel.click();
      oldReplace.click();
    });
    await settle();
    expect(file.reads()).toBe(0);
    expect(confirmText()).toBe('初期 FS に戻します。Export していない変更は失われます。');
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: t.files.replace }));
    expect(message()?.text).toBe('初期 FS に戻し、OS を起動の入口に戻しました。Run で起動します。');
    expect(namesIn(bench.workbench, '/')).toEqual(['dev']);
  });

  it('Import の誤りは、種類ごとの文と、entries の番号とパス。何も変わらない', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const revision = bench.workbench.getSnapshot().files?.revision;
    const badType = JSON.stringify({
      format: 'lrexos-fs',
      version: 1,
      entries: [
        { path: '/dev', type: 'dir' },
        { path: '/x', type: 'link' },
      ],
    });
    choose('import', fileOf('bad.json', badType));
    await settle();
    expect(message()).toEqual({
      kind: 'error',
      text: '「bad.json」は読み込めません。type が "file"・"dir" ではありません。（entries[1]: /x）',
    });
    choose('import', fileOf('broken.json', '{'));
    await settle();
    expect(message()?.text).toBe('「broken.json」は読み込めません。JSON として正しくありません。');
    choose('import', fileOf('nodev.json', '{"format":"lrexos-fs","version":1,"entries":[]}'));
    await settle();
    expect(message()?.text).toBe('「nodev.json」は読み込めません。予約のディレクトリがありません。（/dev）');
    expect(bench.workbench.getSnapshot().files?.revision).toBe(revision);
    expect(bench.workbench.getSnapshot().files?.origin).toEqual({ kind: 'initial' });
  });

  it('起動し直しに失敗したら、誤りとして、Reset を促す（Import・初期 FS に戻す）', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    bench.hooks.guest.reset = () => {
      throw new Error('service reset failed');
    };
    choose('import', fileOf('backup.json', HOME_IMAGE));
    await settle();
    expect(message()).toEqual({
      kind: 'error',
      text: '「backup.json」を読み込みましたが、OS の起動に失敗しました。Reset を押してください。',
    });
  });

  it('置き換えの予想しない例外は、木を替えたかで文を変える（比べて同じなら「変わっていません」）', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    bench.hooks.host.importImage = () => {
      throw new Error('import failed');
    };
    choose('import', fileOf('backup.json', HOME_IMAGE));
    await settle();
    expect(message()).toEqual({ kind: 'error', text: '読み込みに失敗しました。ファイルは変わっていません。' });
    fireEvent.click(button(t.files.resetFs));
    expect(message()).toEqual({ kind: 'error', text: '初期 FS に戻せませんでした。ファイルは変わっていません。' });
  });

  it('初期 FS に戻す: 変更が無ければ、すぐに戻す。変更があれば確かめる', () => {
    const bench = lrexosBench();
    withHome(bench.workbench);
    renderPanel({ bench });
    fireEvent.click(button(t.files.resetFs));
    expect(confirmDialog()).toBeNull();
    expect(message()).toEqual({ kind: 'done', text: '初期 FS に戻し、OS を起動の入口に戻しました。Run で起動します。' });
    expect(listed()).toEqual(['dev/']);
    changeFiles(bench.workbench);
    fireEvent.click(button(t.files.resetFs));
    expect(message()).toBeNull();
    expect(confirmText()).toBe('初期 FS に戻します。Export していない変更は失われます。');
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: t.files.replace }));
    expect(message()?.text).toBe('初期 FS に戻し、OS を起動の入口に戻しました。Run で起動します。');
    expect(listed()).toEqual(['dev/']);
  });

  it('Workbench が替わると、出している確かめを閉じる', () => {
    const bench = lrexosBench();
    const shown = renderPanel({ bench });
    changeFiles(bench.workbench);
    fireEvent.click(button(t.files.resetFs));
    expect(confirmDialog()).not.toBeNull();
    shown.rerender({ workbench: lrexosBench().workbench });
    expect(confirmDialog()).toBeNull();
  });
});

describe('Import の要求の固定（S4b-6 (c)。4B13-M05）', () => {
  it('読んでいる途中に Export・初期 FS に戻す・別の Import を始めると、古い Import は、読み終わっても使わない', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const importFs = vi.spyOn(bench.workbench, 'importFs');
    let slow = slowFile('old.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    fireEvent.click(button(EXPORT_LABEL));
    await slow.finish();
    expect(importFs).not.toHaveBeenCalled();
    expect(message()?.text).toBe('「lrexos-fs.json」のダウンロードを始めました。');
    slow = slowFile('old.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    fireEvent.click(button(t.files.resetFs));
    await slow.finish();
    expect(importFs).not.toHaveBeenCalled();
    expect(message()?.text).toBe('初期 FS に戻し、OS を起動の入口に戻しました。Run で起動します。');
    slow = slowFile('old.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    choose('import', fileOf('new.json', HOME_IMAGE));
    await settle();
    await slow.finish();
    expect(importFs.mock.calls.map(([name]) => name)).toEqual(['new.json']);
    expect(message()?.text).toBe('「new.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
  });

  it('Workbench が替わる・パネルを外すと、読んでいる途中の Import は、前の Workbench も新しい Workbench も変えない', async () => {
    const bench = lrexosBench();
    const other = lrexosBench();
    const shown = renderPanel({ bench });
    const oldImport = vi.spyOn(bench.workbench, 'importFs');
    const newImport = vi.spyOn(other.workbench, 'importFs');
    const slow = slowFile('old.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    shown.rerender({ workbench: other.workbench });
    await slow.finish();
    expect(message()).toBeNull();
    const later = slowFile('later.json', HOME_IMAGE);
    choose('import', later.file);
    expect(later.file.reads()).toBe(1);
    shown.unmount();
    await later.finish();
    expect(oldImport).not.toHaveBeenCalled();
    expect(newImport).not.toHaveBeenCalled();
    expect(bench.workbench.getSnapshot().files?.origin).toEqual({ kind: 'initial' });
    expect(other.workbench.getSnapshot().files?.origin).toEqual({ kind: 'initial' });
  });

  it('古い Import の読み込みの失敗は、後の操作の結果を上書きしない', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const broken = slowBrokenFile('old.json');
    choose('import', broken.file);
    expect(broken.file.reads()).toBe(1);
    choose('import', fileOf('new.json', HOME_IMAGE));
    await settle();
    expect(message()?.text).toBe('「new.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
    await broken.fail();
    expect(message()?.text).toBe('「new.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
  });
});

describe('読む前の「分からない」の確かめ（S4b-6 (c)。4B13-C01）', () => {
  const UNKNOWN = '「backup.json」を読み込みます。変更があるか確かめられません。Export していない変更は失われます。';

  it('読む前に「分からない」の文で押すと、読み終えた後に、もう一度確かめる（読んでいる間の変更を、黙って消さない）。その確かめで押すと、読み直さずに 1 回だけ読み込む', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    bench.hooks.host.revision = () => {
      throw new Error('revision failed');
    };
    act(() => bench.workbench.step());
    const importFs = vi.spyOn(bench.workbench, 'importFs');
    const slow = slowFile('backup.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(confirmText()).toBe(UNKNOWN);
    fireEvent.click(replaceButton());
    expect(confirmDialog()).toBeNull();
    // 読んでいる間の変更（revision が読めないので、比べられない）。
    act(() => {
      expect(bench.workbench.uploadFile('/during.txt', utf8('d'))).toMatchObject({ status: 'done' });
    });
    await slow.finish();
    expect(importFs).not.toHaveBeenCalled();
    expect(confirmText()).toBe(UNKNOWN);
    fireEvent.click(cancelButton());
    expect(namesIn(bench.workbench, '/')).toEqual(['dev', 'during.txt']);
    const again = slowFile('backup.json', HOME_IMAGE);
    choose('import', again.file);
    fireEvent.click(replaceButton());
    await again.finish();
    expect(confirmText()).toBe(UNKNOWN);
    fireEvent.click(replaceButton());
    expect(importFs).toHaveBeenCalledTimes(1);
    expect(again.file.reads()).toBe(1);
    expect(confirmDialog()).toBeNull();
    expect(message()?.text).toBe('「backup.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
  });

  it('読んでいる間に revision が読めるようになったら、今の写しで決める: 変更が無ければ、そのまま読み込む。変更があれば「変更あり」の文で確かめる', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const unreadable = (): void => {
      bench.hooks.host.revision = () => {
        throw new Error('revision failed');
      };
      act(() => bench.workbench.step());
    };
    unreadable();
    const first = slowFile('backup.json', HOME_IMAGE);
    choose('import', first.file);
    fireEvent.click(replaceButton());
    bench.hooks.host.revision = undefined;
    act(() => bench.workbench.step());
    expect(bench.workbench.getSnapshot().files?.changes).toBe('none');
    await first.finish();
    expect(confirmDialog()).toBeNull();
    expect(message()?.text).toBe('「backup.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
    unreadable();
    const second = slowFile('second.json', HOME_IMAGE);
    choose('import', second.file);
    fireEvent.click(replaceButton());
    bench.hooks.host.revision = undefined;
    changeFiles(bench.workbench, '/during.txt');
    await second.finish();
    expect(confirmText()).toBe('「second.json」を読み込みます。Export していない変更は失われます。');
    expect(namesIn(bench.workbench, '/')).toEqual(['dev', 'during.txt', 'home']);
    fireEvent.click(replaceButton());
    expect(message()?.text).toBe('「second.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
    expect(namesIn(bench.workbench, '/')).toEqual(['dev', 'home']);
  });
});

describe('続けて押したクリック（S4b-6 (c)。4B13-M01）', () => {
  it('確かめ直しを出した「置き換える」に、続けて押したクリック（ダブルクリックの 2 回目）が当たっても、置き換えない', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    fireEvent.click(button(t.files.resetFs));
    changeFiles(bench.workbench, '/later.txt');
    fireEvent.click(replaceButton(), { detail: 1 });
    expect(confirmText()).toBe(
      '初期 FS に戻します。確かめた後に、ファイルが変わりました。Export していない変更は失われます。',
    );
    fireEvent.click(replaceButton(), { detail: 2 });
    fireEvent.click(replaceButton(), { detail: 3 });
    expect(confirmDialog()).not.toBeNull();
    expect(namesIn(bench.workbench, '/')).toEqual(['changed.txt', 'dev', 'later.txt']);
    fireEvent.click(replaceButton(), { detail: 1 });
    expect(confirmDialog()).toBeNull();
    expect(namesIn(bench.workbench, '/')).toEqual(['dev']);
  });

  it('キーボードで押したとき（detail が 0）は受ける', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    fireEvent.click(button(t.files.resetFs));
    fireEvent.click(replaceButton(), { detail: 0 });
    expect(namesIn(bench.workbench, '/')).toEqual(['dev']);
  });
});

describe('操作の可否（S4b-6 (b)。4B13-M03）', () => {
  it('確かめの「置き換える」も、実行中は止める（理由の行を指す）。Pause すると押せる', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    fireEvent.click(button(t.files.resetFs));
    act(() => bench.workbench.run());
    expect(replaceButton().disabled).toBe(true);
    expect(describedBy(replaceButton())).toBe('実行中です。Pause してください。');
    fireEvent.click(replaceButton());
    expect(namesIn(bench.workbench, '/')).toEqual(['changed.txt', 'dev']);
    act(() => bench.workbench.pause());
    expect(replaceButton().disabled).toBe(false);
    expect(replaceButton().hasAttribute('aria-describedby')).toBe(false);
    fireEvent.click(replaceButton());
    expect(namesIn(bench.workbench, '/')).toEqual(['dev']);
  });

  it('ファイルを選び終えた時に断る状態なら、読まずに理由を出す（出している確かめは捨てない）', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    fireEvent.click(button(t.files.resetFs));
    act(() => bench.workbench.run());
    const upload = fileOf('a.txt', 'abc');
    choose('upload', upload);
    expect(upload.reads()).toBe(0);
    expect(message()).toEqual({ kind: 'error', text: '実行中です。Pause してください。' });
    const image = fileOf('backup.json', HOME_IMAGE);
    choose('import', image);
    expect(image.reads()).toBe(0);
    expect(confirmText()).toBe('初期 FS に戻します。Export していない変更は失われます。');
    act(() => bench.workbench.pause());
    fireEvent.click(replaceButton());
    expect(message()?.text).toBe('初期 FS に戻し、OS を起動の入口に戻しました。Run で起動します。');
  });
});

describe('確かめの形（S4b-6 (c)。4B13-M04）', () => {
  it('確かめを出すと「やめる」へフォーカス。確かめ直しでも移し直す。Esc でやめて、出したボタンへ戻す', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    fireEvent.click(button(t.files.resetFs));
    expect(document.activeElement).toBe(cancelButton());
    changeFiles(bench.workbench, '/later.txt');
    act(() => replaceButton().focus());
    fireEvent.click(replaceButton());
    expect(confirmText()).toBe(
      '初期 FS に戻します。確かめた後に、ファイルが変わりました。Export していない変更は失われます。',
    );
    expect(document.activeElement).toBe(cancelButton());
    fireEvent.keyDown(confirmDialog()!, { key: 'Escape' });
    expect(confirmDialog()).toBeNull();
    expect(document.activeElement).toBe(button(t.files.resetFs));
    expect(namesIn(bench.workbench, '/')).toEqual(['changed.txt', 'dev', 'later.txt']);
  });

  it('Import の確かめ: 「やめる」「置き換える」の後は「Import…」へフォーカスを戻す', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    choose('import', fileOf('backup.json', HOME_IMAGE));
    expect(document.activeElement).toBe(cancelButton());
    fireEvent.click(cancelButton());
    expect(document.activeElement).toBe(button(IMPORT_LABEL));
    choose('import', fileOf('backup.json', HOME_IMAGE));
    expect(document.activeElement).toBe(cancelButton());
    fireEvent.click(replaceButton());
    expect(document.activeElement).toBe(button(IMPORT_LABEL));
    await settle();
    expect(message()?.text).toBe('「backup.json」を読み込み、OS を起動の入口に戻しました。Run で起動します。');
  });

  it('確かめの文の頭は、何を置き換えるか（Import と初期 FS に戻すで違う。英語も）', () => {
    const bench = lrexosBench();
    const shown = renderPanel({ bench });
    changeFiles(bench.workbench);
    choose('import', fileOf('backup.json', HOME_IMAGE));
    expect(confirmText()).toBe('「backup.json」を読み込みます。Export していない変更は失われます。');
    fireEvent.click(button(t.files.resetFs));
    expect(confirmText()).toBe('初期 FS に戻します。Export していない変更は失われます。');
    const en = MESSAGES.en;
    const englishText = (): string | null =>
      describedBy(screen.getByRole('alertdialog', { name: en.files.confirmLabel }));
    shown.rerender({ lang: 'en' });
    expect(englishText()).toBe('This restores the initial FS. Unexported changes will be lost.');
    shown.rerender({ lang: 'ja' });
    choose('import', fileOf('backup.json', HOME_IMAGE));
    shown.rerender({ lang: 'en' });
    expect(englishText()).toBe('This imports "backup.json". Unexported changes will be lost.');
  });
});

describe('一覧の読み上げと読み直し（S4b-6 (a)。4B13-m01・m02）', () => {
  it('一覧の誤りと「空のディレクトリです。」は、急がない読み上げ（status）', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    openPath('/nope');
    expect(filesPanel().querySelector('[data-files-list="error"]')?.getAttribute('role')).toBe('status');
    openPath('/dev');
    expect(filesPanel().querySelector('[data-files-list="empty"]')?.getAttribute('role')).toBe('status');
  });

  it('一覧の予想しない例外の後に、同じパスで「開く」を押すと、読み直す', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    let failures = 1;
    bench.hooks.host.list = (path) => {
      if (failures > 0) {
        failures -= 1;
        throw new Error('list failed');
      }
      return bench.fs.list(path);
    };
    openPath('/');
    expect(listNotice()).toBe(t.files.listFailed);
    openPath('/');
    expect(listNotice()).toBeNull();
    expect(listed()).toEqual(['dev/']);
  });
});

describe('読み終わりで出す確かめのフォーカス（S4b-6 (c)。4B14-M01・m02・4B15-M01）', () => {
  const CHANGED = '「backup.json」を読み込みます。確かめた後に、ファイルが変わりました。Export していない変更は失われます。';

  it('ほかの所（パスの入力欄）で打っている途中なら、フォーカスを移さず、見えない読み上げで知らせる。閉じると空にする', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const status = filesPanel().querySelector('[data-files-announce]');
    expect(announce()).toBe('');
    const slow = slowFile('backup.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    act(() => pathInput().focus());
    changeFiles(bench.workbench);
    await slow.finish();
    expect(confirmText()).toBe(CHANGED);
    expect(document.activeElement).toBe(pathInput());
    expect(announce()).toBe(`ファイルのパネルに確かめがあります。${CHANGED}`);
    expect(filesPanel().querySelector('[data-files-announce]')).toBe(status);
    expect(filesPanel().querySelector('[data-files-announce]')?.getAttribute('role')).toBe('status');
    fireEvent.click(cancelButton());
    expect(announce()).toBe('');
    expect(namesIn(bench.workbench, '/')).toEqual(['changed.txt', 'dev']);
  });

  it('押した操作の中で出す確かめは、押したボタンにフォーカスがあっても、「やめる」へ移す（4B15-M01）', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    act(() => button(t.files.resetFs).focus());
    fireEvent.click(button(t.files.resetFs));
    expect(confirmText()).toMatch(/^初期 FS に戻します。/);
    expect(document.activeElement).toBe(cancelButton());
    expect(announce()).toBe('');
  });

  it('ファイルを選び終えた時の確かめは、フォーカスがどこにあっても（閉じた後の行き先はブラウザによる）、「やめる」へ移す（4B15-M01）', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    act(() => pathInput().focus());
    choose('import', fileOf('backup.json', HOME_IMAGE));
    expect(confirmText()).toMatch(/^「backup\.json」を読み込みます。/);
    expect(document.activeElement).toBe(cancelButton());
    expect(announce()).toBe('');
  });

  it('読み終えた時に「Import…」にあっても、確かめを描いて移す時に、ほかの所へ移っていれば、移さずに知らせる（4B15-M01）', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const slow = slowFile('backup.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    act(() => button(IMPORT_LABEL).focus());
    changeFiles(bench.workbench);
    await slow.finish(() => {
      // 読み終わりの処理の後、確かめを描く前に、利用者がパスの入力欄へ移る。
      expect(confirmDialog()).toBeNull();
      pathInput().focus();
    });
    expect(confirmText()).toBe(CHANGED);
    expect(document.activeElement).toBe(pathInput());
    expect(announce()).toBe(`ファイルのパネルに確かめがあります。${CHANGED}`);
  });

  it('読み終えた時にほかの所にあっても、確かめを描いて移す時に「Import…」へ戻っていれば、「やめる」へ移す（4B15-M01）', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const slow = slowFile('backup.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    act(() => pathInput().focus());
    changeFiles(bench.workbench);
    await slow.finish(() => {
      expect(confirmDialog()).toBeNull();
      button(IMPORT_LABEL).focus();
    });
    expect(confirmText()).toBe(CHANGED);
    expect(document.activeElement).toBe(cancelButton());
    expect(announce()).toBe('');
  });

  it('フォーカスが「Import…」にあるか、どこにも無ければ、「やめる」へ移す（知らせは空のまま）', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const first = slowFile('backup.json', HOME_IMAGE);
    choose('import', first.file);
    expect(first.file.reads()).toBe(1);
    act(() => button(IMPORT_LABEL).focus());
    changeFiles(bench.workbench);
    await first.finish();
    expect(confirmText()).toBe(CHANGED);
    expect(document.activeElement).toBe(cancelButton());
    expect(announce()).toBe('');
    fireEvent.click(cancelButton());
    fireEvent.click(button(EXPORT_LABEL));
    expect(bench.workbench.getSnapshot().files?.changes).toBe('none');
    const second = slowFile('backup.json', HOME_IMAGE);
    choose('import', second.file);
    expect(second.file.reads()).toBe(1);
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(document.activeElement).toBe(document.body);
    changeFiles(bench.workbench, '/later.txt');
    await second.finish();
    expect(document.activeElement).toBe(cancelButton());
    expect(announce()).toBe('');
  });

  it('知らせた確かめで「置き換える」を押し、また変わっていれば、押した操作の中で確かめ直すので、「やめる」へ移す', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const importFs = vi.spyOn(bench.workbench, 'importFs');
    const slow = slowFile('backup.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    act(() => pathInput().focus());
    changeFiles(bench.workbench);
    await slow.finish();
    expect(document.activeElement).toBe(pathInput());
    changeFiles(bench.workbench, '/later.txt');
    fireEvent.click(replaceButton());
    expect(importFs).not.toHaveBeenCalled();
    expect(confirmText()).toBe(CHANGED);
    expect(document.activeElement).toBe(cancelButton());
    expect(announce()).toBe('');
  });

  it('読む前の確かめで押した後（フォーカスは「Import…」へ戻る）に、読み終わりで確かめ直すと、「やめる」へ移す', async () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    const slow = slowFile('backup.json', HOME_IMAGE);
    choose('import', slow.file);
    fireEvent.click(replaceButton());
    expect(document.activeElement).toBe(button(IMPORT_LABEL));
    changeFiles(bench.workbench, '/later.txt');
    await slow.finish();
    expect(confirmText()).toBe(CHANGED);
    expect(document.activeElement).toBe(cancelButton());
  });

  it('やめた時に、確かめを出したボタンが止まっていれば（実行中）、パスの入力欄へ戻す（Esc でも）', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    changeFiles(bench.workbench);
    fireEvent.click(button(t.files.resetFs));
    act(() => bench.workbench.run());
    expect(button(t.files.resetFs).disabled).toBe(true);
    fireEvent.click(cancelButton());
    expect(confirmDialog()).toBeNull();
    expect(document.activeElement).toBe(pathInput());
    act(() => bench.workbench.pause());
    fireEvent.click(button(t.files.resetFs));
    act(() => bench.workbench.run());
    fireEvent.keyDown(confirmDialog()!, { key: 'Escape' });
    expect(confirmDialog()).toBeNull();
    expect(document.activeElement).toBe(pathInput());
    act(() => bench.workbench.pause());
  });
});

describe('Import を読んでいる間に断る状態になる（S4b-6 (b)。4B14-M02）', () => {
  it.each([
    ['実行中', 'run', '実行中です。Pause してください。'],
    ['過去の位置', 'past', '過去の位置を見ています。最新の位置へ戻ってから行ってください。'],
    ['「Reset が要る」', 'reset-required', 'Reset が要ります。'],
  ] as const)('%s になると、読み終えても置き換えず、理由を出す（ファイルと origin はそのまま）', async (_label, state, text) => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const importFs = vi.spyOn(bench.workbench, 'importFs');
    const before = bench.workbench.getSnapshot().files?.revision;
    const slow = slowFile('backup.json', HOME_IMAGE);
    choose('import', slow.file);
    expect(slow.file.reads()).toBe(1);
    if (state === 'run') {
      act(() => bench.workbench.run());
    } else if (state === 'past') {
      goPast(bench.workbench);
    } else {
      act(() => {
        bench.workbench.step();
        bench.workbench.step();
        plantChange(bench.workbench, FAILING_UNDO);
        bench.workbench.stepBack();
      });
      expect(bench.workbench.getSnapshot().gate).toBe('reset-required');
    }
    await slow.finish();
    expect(importFs).toHaveBeenCalledTimes(1);
    expect(confirmDialog()).toBeNull();
    expect(message()).toEqual({ kind: 'error', text });
    expect(namesIn(bench.workbench, '/')).toEqual(['dev']);
    expect(bench.workbench.getSnapshot().files).toMatchObject({ origin: { kind: 'initial' }, revision: before });
    if (state === 'run') {
      act(() => bench.workbench.pause());
    }
  });
});

describe('一覧の読み上げの要素（S4b-6 (a)。4B14-m01）', () => {
  it('いつも置いた 1 つの要素の文だけを替える（一覧があるときは空）', () => {
    const bench = lrexosBench();
    renderPanel({ bench });
    const status = filesPanel().querySelector('[data-files-list-status]');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.textContent).toBe('');
    expect(listed()).toEqual(['dev/']);
    openPath('/nope');
    expect(filesPanel().querySelector('[data-files-list-status]')).toBe(status);
    expect(status?.textContent).toBe('「/nope」はありません。');
    openPath('/dev');
    expect(filesPanel().querySelector('[data-files-list-status]')).toBe(status);
    expect(status?.textContent).toBe('空のディレクトリです。');
    openPath('/');
    expect(filesPanel().querySelector('[data-files-list-status]')).toBe(status);
    expect(status?.textContent).toBe('');
    expect(listed()).toEqual(['dev/']);
  });
});

describe('言語', () => {
  it('言語を替えると、出している文も替わる（英語）', () => {
    const bench = lrexosBench();
    const shown = renderPanel({ bench });
    fireEvent.click(button(t.files.resetFs));
    expect(message()?.text).toBe('初期 FS に戻し、OS を起動の入口に戻しました。Run で起動します。');
    shown.rerender({ lang: 'en' });
    const en = MESSAGES.en;
    expect(within(screen.getByRole('region', { name: en.files.title })).getByText(en.files.messages.reset)).toBeTruthy();
  });
});
