import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { DISK_FILE_CAPACITY, DISK_IMAGE_SIZE, buildDisk, createBlankDisk, diskUsage, listFiles, recordOffset } from '../../../src/disk';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { encodeSharedSource } from '../../../src/share';
import { CpmApp } from '../../../src/ui/CpmApp';
import type { LeaveCpmRequest } from '../../../src/ui/CpmApp';
import { DOWNLOAD_URL_LIFETIME_MS } from '../../../src/ui/browser-disk-file';
import type { BinaryFile } from '../../../src/ui/browser-disk-file';
import { useWorkbench } from '../../../src/ui/hooks/use-workbench';
import type { Lang } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { DISK_IMAGE_ACCEPT } from '../../../src/ui/model/disk-view';
import { isInPast } from '../../../src/ui/model/history-view';
import { Workbench } from '../../../src/ui/model/workbench';
import { DiskPanel } from '../../../src/ui/panels/DiskPanel';
import { FakeClock } from '../../helpers/fake-clock';
import { INITIAL_DISK_NAMES } from '../../helpers/initial-disk';
import { langWrapper } from '../../helpers/lang-wrapper';

// 「ディスク」のパネルと、ディスクに保存していない変更があるときの確かめ（docs/architecture.md S3b-8 (b)(c)）。
// 本物の Workbench・本物の OS のイメージ・偽の時計・偽のファイル。

const KIT = buildCpmKit(CPM_PARTS);
const INITIAL_FILES = listFiles(KIT.createInitialDisk());
const INITIAL_FREE_KB = Math.trunc(diskUsage(KIT.createInitialDisk()).freeBytes / 1024);
const LED = PRESET_PROGRAMS.find(({ id }) => id === 'led-counter')!;

/** コマンドが終わるまで待つフレームの数（4 MHz で 1 秒ほど）。 */
const SETTLE_FRAMES = 60;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  document.documentElement.lang = '';
  window.history.replaceState(null, '', '/');
});

function bytesOf(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

/** ファイルを 1 つ入れた、256,256 バイトのイメージ。 */
const WORK_IMAGE = buildDisk([{ name: 'NOTE.TXT', data: bytesOf('hello\r\n') }]);

interface FakeFile extends BinaryFile {
  /** 中身を読まれた回数。 */
  reads(): number;
}

/** すぐに読めるファイル。`size` を渡すと、中身と違う大きさを名乗る。 */
function fileOf(name: string, bytes: Uint8Array, size = bytes.length): FakeFile {
  let reads = 0;
  return {
    name,
    size,
    arrayBuffer: () => {
      reads += 1;
      return Promise.resolve(bytes.slice().buffer);
    },
    reads: () => reads,
  };
}

/** 読めないファイル。 */
function brokenFile(name: string, size = 1): FakeFile {
  let reads = 0;
  return {
    name,
    size,
    arrayBuffer: () => {
      reads += 1;
      return Promise.reject(new Error('unreadable'));
    },
    reads: () => reads,
  };
}

/** `finish` を呼ぶまで、読み終わらないファイル。 */
function slowFile(name: string, bytes: Uint8Array, size = bytes.length) {
  let finishRead: (buffer: ArrayBuffer) => void = () => undefined;
  let failRead: (error: unknown) => void = () => undefined;
  let reads = 0;
  const file: FakeFile = {
    name,
    size,
    arrayBuffer: () => {
      reads += 1;
      return new Promise<ArrayBuffer>((resolve, reject) => {
        finishRead = resolve;
        failRead = reject;
      });
    },
    reads: () => reads,
  };
  return {
    file,
    finish: async () => {
      await act(async () => {
        finishRead(bytes.slice().buffer);
        await Promise.resolve();
        await Promise.resolve();
      });
    },
    fail: async () => {
      await act(async () => {
        failRead(new Error('unreadable'));
        await Promise.resolve();
        await Promise.resolve();
      });
    },
  };
}

interface Saved {
  readonly name: string;
  readonly bytes: Uint8Array;
}

interface PanelOptions {
  /** イメージを渡す先（無ければ、`saved` に記録する）。 */
  readonly download?: (name: string, bytes: Uint8Array) => void;
  /** 渡せなかった理由を渡す先（無ければ、パネルの既定）。 */
  readonly report?: (error: unknown) => void;
}

interface HarnessProps {
  readonly workbench: Workbench;
  readonly saved: Saved[];
  readonly options: PanelOptions;
}

function Harness({ workbench, saved, options }: HarnessProps) {
  const snapshot = useWorkbench(workbench);
  return (
    <DiskPanel
      workbench={workbench}
      disks={snapshot.disks}
      inPast={isInPast(snapshot.history)}
      download={options.download ?? ((name, bytes) => saved.push({ name, bytes }))}
      report={options.report}
    />
  );
}

function renderPanel(lang: Lang = 'ja', options: PanelOptions = {}) {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
  const saved: Saved[] = [];
  const { unmount } = render(
    <StrictMode>
      <Harness workbench={workbench} saved={saved} options={options} />
    </StrictMode>,
    { wrapper: langWrapper(lang) },
  );
  return {
    clock,
    workbench,
    saved,
    unmount,
    names: (drive: number) => listFiles(workbench.readDisk(drive)).map(({ name }) => name),
    /** コマンドを打って、終わるまで進める。 */
    command: (line: string) => {
      act(() => {
        workbench.typeText(`${line}\r`);
        clock.frames(SETTLE_FRAMES);
      });
    },
  };
}

/** 過去の位置を表示している状態にする（2 命令進めて、1 つ戻る）。 */
function goToPast(workbench: Workbench): void {
  act(() => {
    workbench.step();
    workbench.step();
    workbench.stepBack();
  });
  expect(workbench.board.history.isAtLatest).toBe(false);
}

function card(letter: string): HTMLElement {
  return screen.getByRole('region', { name: new RegExp(`^(ドライブ|Drive) ${letter}:$`) });
}

function button(letter: string, name: string): HTMLButtonElement {
  return within(card(letter)).getByRole('button', { name }) as HTMLButtonElement;
}

/** 操作のボタンの文（一覧の行ごとの「保存」は、除く）。 */
function buttonNames(letter: string): string[] {
  return within(card(letter))
    .getAllByRole('button')
    .filter((item) => !item.hasAttribute('data-disk-save-file'))
    .map((item) => item.textContent ?? '');
}

/** 一覧の行ごとの「保存」のボタン（一覧の順）。 */
function saveButtons(letter: string): HTMLButtonElement[] {
  return Array.from(card(letter).querySelectorAll<HTMLButtonElement>('button[data-disk-save-file]'));
}

/** ファイル `name` の行の「保存」のボタン（読み上げの名前で探す）。 */
function saveButton(letter: string, name: string): HTMLButtonElement {
  const found = within(card(letter)).getByRole('button', { name: new RegExp(`^(${name} を保存|Save ${name})$`) });
  expect(found.getAttribute('data-disk-save-file')).toBe(name);
  return found as HTMLButtonElement;
}

function origin(letter: string): { kind: string | null; text: string } {
  const element = card(letter).querySelector('[data-disk-origin]');
  return { kind: element?.getAttribute('data-disk-origin') ?? null, text: element?.textContent ?? '' };
}

function dirtyBadge(letter: string): HTMLElement | null {
  return card(letter).querySelector<HTMLElement>('[data-disk-dirty]');
}

/** 一覧の行（名前と、バイト数の表示）。ファイルが無いときは、その文。 */
function files(letter: string): string | string[][] {
  const table = card(letter).querySelector('table[data-disk-files]');
  if (table === null) {
    return card(letter).querySelector('[data-disk-files="none"]')?.textContent ?? '(nothing)';
  }
  // 3 つ目の欄は「保存」のボタン（下の「ファイルを 1 つずつ保存する」で見る）。
  return Array.from(table.querySelectorAll('tbody tr'), (row) =>
    Array.from(row.children, (cell) => cell.textContent ?? '').slice(0, 2),
  );
}

function summary(letter: string): string {
  return card(letter).querySelector('[data-disk-summary]')?.textContent ?? '';
}

function message(letter: string): { kind: string | null; role: string | null; text: string } | undefined {
  const element = card(letter).querySelector('[data-disk-message]');
  return element === null
    ? undefined
    : {
        kind: element.getAttribute('data-disk-message'),
        role: element.getAttribute('role'),
        text: element.textContent ?? '',
      };
}

function confirm(letter: string): HTMLElement | null {
  return within(card(letter)).queryByRole('alertdialog');
}

function input(letter: string, kind: 'image' | 'file'): HTMLInputElement {
  return card(letter).querySelector<HTMLInputElement>(`[data-disk-input="${kind}"]`)!;
}

/**
 * ファイルの欄で選ぶ。happy-dom のファイルの欄は、値がいつも空なので、ブラウザと同じに振る舞わせる
 * （選ぶと値に名前が入り、値を空にすると、選んだファイルの一覧も空になる）。
 */
async function choose(letter: string, kind: 'image' | 'file', file: BinaryFile | undefined): Promise<void> {
  const element = input(letter, kind);
  let chosen: readonly BinaryFile[] = file === undefined ? [] : [file];
  let value = file === undefined ? '' : `C:\\fakepath\\${file.name}`;
  Object.defineProperty(element, 'files', { get: () => chosen, configurable: true });
  Object.defineProperty(element, 'value', {
    get: () => value,
    set: (next: string) => {
      value = next;
      if (next === '') {
        chosen = [];
      }
    },
    configurable: true,
  });
  await act(async () => {
    fireEvent.change(element);
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** B: に、保存していない変更を作る。 */
function makeDirty(workbench: Workbench, drive = 1): void {
  act(() => {
    expect(workbench.addDiskFile(drive, 'mine.txt', bytesOf('mine'))).toMatchObject({ ok: true });
  });
}

const EXPECTED_INITIAL_ROWS = INITIAL_FILES.map(({ name, size }) => [name, size.toLocaleString('en-US')]);

describe('ドライブの表示', () => {
  it('パネルの名前と、ポートの場所', () => {
    renderPanel();
    const panel = screen.getByRole('region', { name: 'ディスク' });
    expect(panel.textContent).toContain('ポート 0x30–0x34');
    expect(within(panel).getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual([
      'ドライブ A:',
      'ドライブ B:',
    ]);
    expect(card('A').getAttribute('data-disk-drive')).toBe('A');
    expect(card('B').getAttribute('data-disk-drive')).toBe('B');
    expect(within(card('A')).getByRole('heading', { level: 3 }).textContent).toBe('A:');
    expect(within(card('B')).getByRole('heading', { level: 3 }).textContent).toBe('B:');
  });

  it('A: は初期ディスク。ファイルの名前・バイト数と、個数・空き', () => {
    renderPanel();
    expect(origin('A')).toEqual({ kind: 'initial', text: '初期ディスク' });
    expect(INITIAL_FILES.map(({ name }) => name)).toEqual(INITIAL_DISK_NAMES);
    expect(files('A')).toEqual(EXPECTED_INITIAL_ROWS);
    expect(within(card('A')).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['ファイル', 'バイト数', '保存']);
    expect(summary('A')).toBe(`${INITIAL_DISK_NAMES.length} 個のファイル、空き ${INITIAL_FREE_KB} KB`);
    expect(dirtyBadge('A')).toBeNull();
    expect(message('A')).toBeUndefined();
    expect(confirm('A')).toBeNull();
  });

  it('B: は空のディスク', () => {
    renderPanel();
    expect(origin('B')).toEqual({ kind: 'blank', text: '空のディスク' });
    expect(files('B')).toBe('ファイルはありません');
    expect(summary('B')).toBe('0 個のファイル、空き 241 KB');
    expect(dirtyBadge('B')).toBeNull();
  });

  it('ボタン。「初期ディスクに戻す」は A: だけ', () => {
    renderPanel();
    expect(buttonNames('A')).toEqual(['イメージを開く…', 'イメージを保存', 'ファイルを入れる…', '空のディスクにする', '初期ディスクに戻す']);
    expect(buttonNames('B')).toEqual(['イメージを開く…', 'イメージを保存', 'ファイルを入れる…', '空のディスクにする']);
    expect(button('A', 'イメージを開く…').title).toBe('ディスクのイメージ（.img / .dsk。256,256 バイト）を、このドライブに入れます。');
    expect(button('A', 'イメージを保存').title).toBe(
      '今の中身を、ディスクのイメージとしてダウンロードします。ダウンロードを始めたところで「変更あり」は消えます。ダウンロードを取りやめたときは、もう一度保存してください。',
    );
    expect(button('A', 'ファイルを入れる…').title).toBe(
      'ファイルを 1 つ、このディスクに書きます（名前は、8 文字 + 3 文字の大文字になります）。',
    );
    for (const item of within(card('A')).getAllByRole('button')) {
      expect(item.getAttribute('type')).toBe('button');
      expect((item as HTMLButtonElement).disabled).toBe(false);
    }
  });

  it('ファイルの欄は見えない。イメージの欄は .img / .dsk、ファイルの欄は何でも', () => {
    renderPanel();
    for (const letter of ['A', 'B']) {
      const image = input(letter, 'image');
      const file = input(letter, 'file');
      expect([image.type, image.hidden, image.tabIndex, image.getAttribute('aria-hidden')]).toEqual(['file', true, -1, 'true']);
      expect([file.type, file.hidden, file.tabIndex, file.getAttribute('aria-hidden')]).toEqual(['file', true, -1, 'true']);
      expect(image.getAttribute('accept')).toBe(DISK_IMAGE_ACCEPT);
      expect(DISK_IMAGE_ACCEPT).toBe('.img,.dsk');
      expect(file.hasAttribute('accept')).toBe(false);
      expect(image.multiple).toBe(false);
      expect(file.multiple).toBe(false);
    }
  });

  it.each([
    ['イメージを開く…', 'image'],
    ['ファイルを入れる…', 'file'],
  ] as const)('「%s」は、そのドライブの欄を開く', (name, kind) => {
    renderPanel();
    const opened: string[] = [];
    for (const letter of ['A', 'B']) {
      for (const each of ['image', 'file'] as const) {
        input(letter, each).click = () => opened.push(`${letter} ${each}`);
      }
    }
    fireEvent.click(button('B', name));
    expect(opened).toEqual([`B ${kind}`]);
    fireEvent.click(button('A', name));
    expect(opened).toEqual([`B ${kind}`, `A ${kind}`]);
  });

  it('英語の表示', async () => {
    renderPanel('en');
    expect(screen.getByRole('region', { name: 'Disks' }).textContent).toContain('Ports 0x30–0x34');
    expect(origin('A').text).toBe('Initial disk');
    expect(origin('B').text).toBe('Blank disk');
    expect(files('B')).toBe('No files');
    expect(summary('B')).toBe('0 files, 241 KB free');
    expect(within(card('A')).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['File', 'Bytes', 'Save']);
    expect(buttonNames('A')).toEqual(['Open image…', 'Save image', 'Add file…', 'Make blank', 'Restore initial disk']);
    expect(button('A', 'Save image').title).toBe(
      'Download the current contents as a disk image. "Modified" is cleared as soon as the download starts; if you cancel the download, save again.',
    );
    await choose('B', 'file', fileOf('note.txt', bytesOf('hello')));
    expect(message('B')?.text).toBe('Added NOTE.TXT.');
    expect(dirtyBadge('B')?.textContent).toBe('Modified');
    fireEvent.click(button('B', 'Make blank'));
    expect(confirm('B')?.getAttribute('aria-label')).toBe('Confirm replacing the disk in B:');
    expect(confirm('B')?.textContent).toContain('Unsaved changes on B: will be lost.');
    expect(within(confirm('B')!).getAllByRole('button').map((item) => item.textContent)).toEqual(['Replace', 'Cancel']);
  });
});

describe('ディスクの中身が変わったとき', () => {
  it('OS が書くと、一覧・空き・「変更あり」が変わる（書いたドライブだけ）', () => {
    const { clock, command, workbench } = renderPanel();
    act(() => {
      workbench.run();
      clock.frames(SETTLE_FRAMES);
    });
    command('ERA README.TXT');
    expect(files('A')).toEqual(EXPECTED_INITIAL_ROWS.filter(([name]) => name !== 'README.TXT'));
    expect(summary('A')).toMatch(/^8 個のファイル、空き \d+ KB$/);
    expect(dirtyBadge('A')?.textContent).toBe('変更あり');
    expect(dirtyBadge('A')?.title).toBe('入れてから（保存してから）後に、中身が変わっています。「イメージを保存」で残せます。');
    expect(origin('A')).toEqual({ kind: 'initial', text: '初期ディスク' });
    expect(dirtyBadge('B')).toBeNull();
    command('COPY HELLO.COM B:HI.COM');
    expect(files('B')).toEqual([['HI.COM', EXPECTED_INITIAL_ROWS.find(([name]) => name === 'HELLO.COM')![1]]]);
    expect(dirtyBadge('B')?.textContent).toBe('変更あり');
  });

  it('すでに「変更あり」のディスクがまた変わっても、一覧は変わる', () => {
    const { workbench } = renderPanel();
    makeDirty(workbench);
    expect(files('B')).toEqual([['MINE.TXT', '128']]);
    act(() => {
      workbench.addDiskFile(1, 'more.txt', bytesOf('more'));
    });
    expect(files('B')).toEqual([
      ['MINE.TXT', '128'],
      ['MORE.TXT', '128'],
    ]);
    expect(summary('B')).toBe('2 個のファイル、空き 239 KB');
  });

  it('ディスクが変わらないあいだは、中身を読み直さない', () => {
    const { workbench } = renderPanel();
    const read = vi.spyOn(workbench, 'readDisk');
    act(() => {
      workbench.step();
      workbench.setSpeed('max');
      workbench.step();
    });
    expect(read).not.toHaveBeenCalled();
    act(() => {
      workbench.addDiskFile(1, 'a.txt', bytesOf('a'));
    });
    expect(read.mock.calls.every(([drive]) => drive === 1)).toBe(true);
    expect(read.mock.calls.length).toBeGreaterThan(0);
    expect(files('B')).toEqual([['A.TXT', '128']]);
  });

  it('空きは、1 KB に満たない分を切り捨てる。大きい数は、3 桁ごとに区切る', () => {
    const { workbench } = renderPanel();
    act(() => {
      workbench.addDiskFile(1, 'big.bin', new Uint8Array(100_000));
    });
    expect(files('B')).toEqual([['BIG.BIN', '100,096']]);
    expect(summary('B')).toBe('1 個のファイル、空き 143 KB');
  });
});

describe('イメージを開く', () => {
  it('ドライブに入れて、ファイルの名前をもととして出す', async () => {
    const { names } = renderPanel();
    const file = fileOf('work.img', WORK_IMAGE);
    await choose('B', 'image', file);
    expect(file.reads()).toBe(1);
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(origin('B')).toEqual({ kind: 'image', text: 'work.img' });
    expect(files('B')).toEqual([['NOTE.TXT', '128']]);
    expect(dirtyBadge('B')).toBeNull();
    expect(message('B')).toEqual({ kind: 'done', role: 'status', text: '「work.img」を入れました。' });
    // もう片方のドライブには、何も出ない。
    expect(message('A')).toBeUndefined();
    expect(origin('A').kind).toBe('initial');
  });

  it('A: にも入れられる', async () => {
    const { names } = renderPanel();
    await choose('A', 'image', fileOf('work.dsk', WORK_IMAGE));
    expect(names(0)).toEqual(['NOTE.TXT']);
    expect(names(1)).toEqual([]);
    expect(origin('A')).toEqual({ kind: 'image', text: 'work.dsk' });
    expect(message('A')?.text).toBe('「work.dsk」を入れました。');
    expect(message('B')).toBeUndefined();
  });

  it.each([0, 100, DISK_IMAGE_SIZE - 1, DISK_IMAGE_SIZE + 1])('%i バイトのファイルは、読まずに断る', async (size) => {
    const { names } = renderPanel();
    const file = fileOf('bad.img', new Uint8Array(0), size);
    await choose('A', 'image', file);
    expect(file.reads()).toBe(0);
    expect(message('A')).toEqual({
      kind: 'error',
      role: 'alert',
      text: `「bad.img」は、ディスクのイメージとして開けません（${size.toLocaleString('en-US')} バイト。開けるのは 256,256 バイトのイメージだけです）。ディスクはそのままです。`,
    });
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    expect(origin('A').kind).toBe('initial');
  });

  it('名乗った大きさは合っていても、読んだ中身の大きさが違えば断る', async () => {
    const { names } = renderPanel();
    const file = fileOf('liar.img', new Uint8Array(10), DISK_IMAGE_SIZE);
    await choose('A', 'image', file);
    expect(file.reads()).toBe(1);
    expect(message('A')).toMatchObject({ kind: 'error', role: 'alert' });
    expect(message('A')?.text).toContain('「liar.img」は、ディスクのイメージとして開けません（10 バイト。');
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
  });

  it('読めなければ、知らせる', async () => {
    const { names } = renderPanel();
    await choose('B', 'image', brokenFile('work.img', DISK_IMAGE_SIZE));
    expect(message('B')).toEqual({ kind: 'error', role: 'alert', text: '「work.img」を読めませんでした。ディスクはそのままです。' });
    expect(names(1)).toEqual([]);
    expect(origin('B').kind).toBe('blank');
  });

  it('選ばずに閉じたら、何もしない', async () => {
    renderPanel();
    await choose('B', 'file', fileOf('note.txt', bytesOf('a')));
    const before = message('B');
    // 欄の中で例外が起きても、React が受けて画面は変わらない。起きていないことを、別に確かめる。
    const errors: unknown[] = [];
    const onError = (event: Event): void => {
      event.preventDefault();
      errors.push(event);
    };
    window.addEventListener('error', onError);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await choose('B', 'image', undefined);
    await choose('B', 'file', undefined);
    window.removeEventListener('error', onError);
    expect(errors).toEqual([]);
    expect(logged).not.toHaveBeenCalled();
    expect(message('B')).toEqual(before);
    expect(confirm('B')).toBeNull();
  });

  it('同じファイルを続けて選んでも、どちらも届く（欄の値を空に戻す）', async () => {
    renderPanel();
    const file = fileOf('work.img', WORK_IMAGE);
    await choose('B', 'image', file);
    expect(input('B', 'image').value).toBe('');
    await choose('B', 'image', file);
    expect(file.reads()).toBe(2);
  });
});

describe('保存していない変更があるディスクを、入れ替えるとき', () => {
  it('イメージを開く前に確かめる。「やめる」なら、読まない・変えない', async () => {
    const { names, workbench } = renderPanel();
    makeDirty(workbench);
    const file = fileOf('work.img', WORK_IMAGE);
    await choose('B', 'image', file);
    const dialog = confirm('B')!;
    expect(dialog.getAttribute('aria-label')).toBe('B: のディスクを入れ替える前の確認');
    expect(dialog.textContent).toContain('B: の保存していない変更は失われます。');
    expect(within(dialog).getAllByRole('button').map((item) => item.textContent)).toEqual(['入れ替える', 'やめる']);
    expect(file.reads()).toBe(0);
    expect(names(1)).toEqual(['MINE.TXT']);
    expect(confirm('A')).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: 'やめる' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(confirm('B')).toBeNull();
    expect(file.reads()).toBe(0);
    expect(names(1)).toEqual(['MINE.TXT']);
    expect(dirtyBadge('B')).not.toBeNull();
    expect(message('B')).toBeUndefined();
  });

  it('「入れ替える」で、イメージを入れる', async () => {
    const { names, workbench } = renderPanel();
    makeDirty(workbench);
    const file = fileOf('work.img', WORK_IMAGE);
    await choose('B', 'image', file);
    await act(async () => {
      fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(confirm('B')).toBeNull();
    expect(file.reads()).toBe(1);
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(dirtyBadge('B')).toBeNull();
    expect(message('B')?.text).toBe('「work.img」を入れました。');
  });

  it('大きさの違うイメージは、確かめる前に断る', async () => {
    const { workbench } = renderPanel();
    makeDirty(workbench);
    await choose('B', 'image', fileOf('bad.img', new Uint8Array(0), 5));
    expect(confirm('B')).toBeNull();
    expect(message('B')?.kind).toBe('error');
  });

  it.each([
    ['A', '空のディスクにする', '空のディスクにしました。', []],
    ['B', '空のディスクにする', '空のディスクにしました。', []],
    ['A', '初期ディスクに戻す', '初期ディスクに戻しました。', INITIAL_DISK_NAMES],
  ] as const)('%s: の「%s」も、先に確かめる', (letter, name, done, after) => {
    const { names, workbench } = renderPanel();
    const drive = letter === 'A' ? 0 : 1;
    makeDirty(workbench, drive);
    fireEvent.click(button(letter, name));
    expect(confirm(letter)?.getAttribute('aria-label')).toBe(`${letter}: のディスクを入れ替える前の確認`);
    expect(confirm(letter)?.textContent).toContain(`${letter}: の保存していない変更は失われます。`);
    expect(names(drive)).toContain('MINE.TXT');
    fireEvent.click(within(confirm(letter)!).getByRole('button', { name: 'やめる' }));
    expect(confirm(letter)).toBeNull();
    expect(names(drive)).toContain('MINE.TXT');
    expect(message(letter)).toBeUndefined();

    fireEvent.click(button(letter, name));
    fireEvent.click(within(confirm(letter)!).getByRole('button', { name: '入れ替える' }));
    expect(confirm(letter)).toBeNull();
    expect(names(drive)).toEqual(after);
    expect(dirtyBadge(letter)).toBeNull();
    expect(message(letter)).toEqual({ kind: 'done', role: 'status', text: done });
  });

  it('変更が無ければ、確かめずに入れ替える', () => {
    const { names, workbench } = renderPanel();
    fireEvent.click(button('A', '空のディスクにする'));
    expect(confirm('A')).toBeNull();
    expect(names(0)).toEqual([]);
    expect(origin('A')).toEqual({ kind: 'blank', text: '空のディスク' });
    expect(message('A')?.text).toBe('空のディスクにしました。');
    fireEvent.click(button('A', '初期ディスクに戻す'));
    expect(confirm('A')).toBeNull();
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    expect(origin('A')).toEqual({ kind: 'initial', text: '初期ディスク' });
    expect(message('A')?.text).toBe('初期ディスクに戻しました。');
    expect(workbench.getSnapshot().disks.map(({ dirty }) => dirty)).toEqual([false, false]);
  });

  it('確かめを出すときに、前の結果の文を消す。確かめているのは、後から選んだ操作', () => {
    const { names, workbench } = renderPanel();
    makeDirty(workbench, 0);
    fireEvent.click(button('A', 'イメージを保存'));
    act(() => {
      workbench.addDiskFile(0, 'more.txt', bytesOf('more'));
    });
    expect(message('A')?.kind).toBe('done');
    fireEvent.click(button('A', '空のディスクにする'));
    expect(message('A')).toBeUndefined();
    fireEvent.click(button('A', '初期ディスクに戻す'));
    fireEvent.click(within(confirm('A')!).getByRole('button', { name: '入れ替える' }));
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    expect(message('A')?.text).toBe('初期ディスクに戻しました。');
  });

  it('確かめているあいだに、ほかの操作を始めたら、確かめを閉じる', async () => {
    const { names, saved, workbench } = renderPanel();
    makeDirty(workbench);
    fireEvent.click(button('B', '空のディスクにする'));
    expect(confirm('B')).not.toBeNull();
    fireEvent.click(button('B', 'イメージを保存'));
    expect(confirm('B')).toBeNull();
    expect(saved).toHaveLength(1);
    expect(names(1)).toEqual(['MINE.TXT']);

    makeDirty(workbench);
    fireEvent.click(button('B', '空のディスクにする'));
    await choose('B', 'file', fileOf('bad name.txt', bytesOf('a')));
    expect(confirm('B')).toBeNull();
    expect(message('B')?.kind).toBe('error');

    fireEvent.click(button('B', '空のディスクにする'));
    await choose('B', 'image', fileOf('bad.img', new Uint8Array(0), 1));
    expect(confirm('B')).toBeNull();

    fireEvent.click(button('B', '空のディスクにする'));
    await choose('B', 'file', fileOf('ok.txt', bytesOf('a')));
    expect(confirm('B')).toBeNull();
    expect(names(1)).toEqual(['MINE.TXT', 'OK.TXT']);
  });
});

describe('ファイルを入れる', () => {
  it('ディスクに書いて、入れた名前を知らせる。「変更あり」になる', async () => {
    const { names } = renderPanel();
    const file = fileOf('note.txt', bytesOf('hello'));
    await choose('B', 'file', file);
    expect(file.reads()).toBe(1);
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(files('B')).toEqual([['NOTE.TXT', '128']]);
    expect(summary('B')).toBe('1 個のファイル、空き 240 KB');
    expect(message('B')).toEqual({ kind: 'done', role: 'status', text: 'NOTE.TXT を入れました。' });
    expect(dirtyBadge('B')?.textContent).toBe('変更あり');
    expect(origin('B')).toEqual({ kind: 'blank', text: '空のディスク' });
    expect(confirm('B')).toBeNull();
    expect(message('A')).toBeUndefined();
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
  });

  it('同じ名前のファイルは置き換える（確かめない）', async () => {
    const { names } = renderPanel();
    const file = fileOf('readme.txt', bytesOf('new'));
    await choose('A', 'file', file);
    expect(message('A')).toEqual({ kind: 'done', role: 'status', text: 'README.TXT を置き換えました。' });
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    await choose('A', 'file', file);
    expect(file.reads()).toBe(2);
    expect(input('A', 'file').value).toBe('');
  });

  it.each([
    ['名前が長い', 'long-name-here.txt', 1, '「long-name-here.txt」は入れられません。名前は 8 文字まで、'],
    ['空白がある', 'my file.txt', 1, '「my file.txt」は入れられません。'],
    ['241 KB を超える', 'big.bin', DISK_FILE_CAPACITY + 1, '「big.bin」は入りません（ディスクの空きが足りません）。ディスクはそのままです。'],
  ])('%s: 読まずに断る', async (_, name, size, text) => {
    const { names } = renderPanel();
    const file = fileOf(name, new Uint8Array(0), size);
    await choose('B', 'file', file);
    expect(file.reads()).toBe(0);
    expect(message('B')).toMatchObject({ kind: 'error', role: 'alert' });
    expect(message('B')?.text).toContain(text);
    expect(names(1)).toEqual([]);
    expect(dirtyBadge('B')).toBeNull();
  });

  it('名前も大きさも合わないときは、名前のことを知らせる', async () => {
    renderPanel();
    await choose('B', 'file', fileOf('my file.txt', new Uint8Array(0), DISK_FILE_CAPACITY + 1));
    expect(message('B')?.text).toContain('は入れられません。');
  });

  it('読んでから、空きが足りないと分かったとき（ディスクに、もうファイルがある）', async () => {
    const { names } = renderPanel();
    const file = fileOf('big.bin', new Uint8Array(DISK_FILE_CAPACITY));
    await choose('A', 'file', file);
    expect(file.reads()).toBe(1);
    expect(message('A')).toEqual({
      kind: 'error',
      role: 'alert',
      text: '「big.bin」は入りません（ディスクの空きが足りません）。ディスクはそのままです。',
    });
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    expect(dirtyBadge('A')).toBeNull();
  });

  it('ディレクトリがいっぱいのとき', async () => {
    const { names, workbench } = renderPanel();
    act(() => {
      for (let index = 0; index < 64; index++) {
        workbench.addDiskFile(1, `F${index}.TXT`, new Uint8Array(0));
      }
    });
    expect(summary('B')).toBe('64 個のファイル、空き 241 KB');
    await choose('B', 'file', fileOf('last.txt', new Uint8Array(0)));
    expect(message('B')).toEqual({
      kind: 'error',
      role: 'alert',
      text: '「last.txt」は入りません（ディレクトリがいっぱいです）。ディスクはそのままです。',
    });
    expect(names(1)).toHaveLength(64);
  });

  it('読めなければ、知らせる', async () => {
    const { names } = renderPanel();
    await choose('B', 'file', brokenFile('note.txt'));
    expect(message('B')).toEqual({ kind: 'error', role: 'alert', text: '「note.txt」を読めませんでした。ディスクはそのままです。' });
    expect(names(1)).toEqual([]);
  });

  it('誤りの後にうまくいけば、誤りの文は消える', async () => {
    renderPanel();
    await choose('B', 'file', fileOf('bad name.txt', bytesOf('a')));
    expect(message('B')?.kind).toBe('error');
    await choose('B', 'file', fileOf('good.txt', bytesOf('a')));
    expect(message('B')).toEqual({ kind: 'done', role: 'status', text: 'GOOD.TXT を入れました。' });
    expect(card('B').querySelectorAll('[data-disk-message]')).toHaveLength(1);
  });
});

describe('イメージを保存する', () => {
  it('今の中身を渡して、保存した名前を知らせる。「変更あり」は消え、もとは保存したファイル', () => {
    const { saved, workbench } = renderPanel();
    makeDirty(workbench, 0);
    expect(dirtyBadge('A')).not.toBeNull();
    fireEvent.click(button('A', 'イメージを保存'));
    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toBe('z80-lens-a.img');
    expect(saved[0]?.bytes).toHaveLength(DISK_IMAGE_SIZE);
    expect(listFiles(saved[0]!.bytes).map(({ name }) => name)).toEqual([...INITIAL_DISK_NAMES, 'MINE.TXT'].sort());
    expect(message('A')).toEqual({ kind: 'done', role: 'status', text: '「z80-lens-a.img」のダウンロードを始めました。' });
    expect(dirtyBadge('A')).toBeNull();
    expect(origin('A')).toEqual({ kind: 'image', text: 'z80-lens-a.img' });
    expect(message('B')).toBeUndefined();
  });

  it('B: は z80-lens-b.img。開いたイメージは、その名前で保存する', async () => {
    const { saved } = renderPanel();
    fireEvent.click(button('B', 'イメージを保存'));
    await choose('B', 'image', fileOf('work.dsk', WORK_IMAGE));
    fireEvent.click(button('B', 'イメージを保存'));
    expect(saved.map(({ name }) => name)).toEqual(['z80-lens-b.img', 'work.dsk']);
    expect(Array.from(saved[1]!.bytes)).toEqual(Array.from(WORK_IMAGE));
    expect(message('B')?.text).toBe('「work.dsk」のダウンロードを始めました。');
  });

  it('英語の文', () => {
    renderPanel('en');
    fireEvent.click(button('B', 'Save image'));
    expect(message('B')?.text).toBe('Started downloading "z80-lens-b.img".');
  });
});

describe('イメージを、ブラウザに渡せなかったとき', () => {
  const SAVE_FAILED = 'ダウンロードを始められませんでした。ディスクと、保存していない変更は、そのままです。';

  it('「変更あり」も、ディスクのもとも、そのまま。誤りを出して、理由を渡す', () => {
    const failure = new Error('blocked');
    const reported: unknown[] = [];
    const { names, saved, workbench } = renderPanel('ja', {
      download: () => {
        throw failure;
      },
      report: (error) => reported.push(error),
    });
    makeDirty(workbench);
    const before = workbench.getSnapshot().disks;
    fireEvent.click(button('B', 'イメージを保存'));
    expect(message('B')).toEqual({ kind: 'error', role: 'alert', text: SAVE_FAILED });
    expect(reported).toEqual([failure]);
    expect(workbench.getSnapshot().disks).toBe(before);
    expect(dirtyBadge('B')?.textContent).toBe('変更あり');
    expect(origin('B')).toEqual({ kind: 'blank', text: '空のディスク' });
    expect(names(1)).toEqual(['MINE.TXT']);
    expect(saved).toEqual([]);
    expect(message('A')).toBeUndefined();
    // ディスクを変えずに、次の知らせを出させても、「変更あり」のまま（中で、保存したことにしていない）。
    act(() => workbench.clearTerminal());
    expect(workbench.getSnapshot().disks).toBe(before);
    expect(dirtyBadge('B')?.textContent).toBe('変更あり');
    expect(origin('B')).toEqual({ kind: 'blank', text: '空のディスク' });
  });

  it('入れ替える前の確かめは、そのまま働く（変更は、まだ保存していない）', () => {
    const { names, workbench } = renderPanel('ja', {
      download: () => {
        throw new Error('blocked');
      },
      report: () => undefined,
    });
    makeDirty(workbench);
    fireEvent.click(button('B', 'イメージを保存'));
    fireEvent.click(button('B', '空のディスクにする'));
    expect(confirm('B')).not.toBeNull();
    expect(names(1)).toEqual(['MINE.TXT']);
  });

  it('もう一度押して渡せたら、保存になる', () => {
    let blocked = true;
    const delivered: string[] = [];
    const { workbench } = renderPanel('ja', {
      download: (name) => {
        if (blocked) {
          throw new Error('blocked');
        }
        delivered.push(name);
      },
      report: () => undefined,
    });
    makeDirty(workbench);
    fireEvent.click(button('B', 'イメージを保存'));
    expect(message('B')?.kind).toBe('error');
    blocked = false;
    fireEvent.click(button('B', 'イメージを保存'));
    expect(delivered).toEqual(['z80-lens-b.img']);
    expect(message('B')).toEqual({ kind: 'done', role: 'status', text: '「z80-lens-b.img」のダウンロードを始めました。' });
    expect(dirtyBadge('B')).toBeNull();
    expect(origin('B')).toEqual({ kind: 'image', text: 'z80-lens-b.img' });
  });

  it('理由の渡し先を決めなければ、コンソールに出す', () => {
    const failure = new Error('blocked');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderPanel('ja', {
      download: () => {
        throw failure;
      },
    });
    fireEvent.click(button('A', 'イメージを保存'));
    expect(logged.mock.calls).toEqual([[failure]]);
    expect(message('A')?.text).toBe(SAVE_FAILED);
  });

  it('英語の文', () => {
    renderPanel('en', {
      download: () => {
        throw new Error('blocked');
      },
      report: () => undefined,
    });
    fireEvent.click(button('A', 'Save image'));
    expect(message('A')?.text).toBe('Could not start the download. The disk and its unsaved changes are unchanged.');
  });
});

describe('履歴の過去の位置', () => {
  it('注意を出し、操作のボタンを止める。一覧は、今の中身のまま', () => {
    const { workbench } = renderPanel();
    expect(document.querySelector('[data-disk-notice]')).toBeNull();
    makeDirty(workbench);
    goToPast(workbench);
    const notice = document.querySelector('[data-disk-notice]');
    expect(notice?.getAttribute('data-disk-notice')).toBe('past');
    expect(notice?.textContent).toBe(
      'ディスクの中身は巻き戻りません（今の中身を出しています）。履歴の過去の位置では、ディスクを変える操作と「イメージを保存」はできません。ファイルごとの「保存」はできます。',
    );
    for (const letter of ['A', 'B']) {
      // ファイルごとの「保存」だけは、押せる（何も変えないので。S3c-5）。
      for (const item of within(card(letter)).getAllByRole<HTMLButtonElement>('button')) {
        expect(item.disabled).toBe(!item.hasAttribute('data-disk-save-file'));
      }
    }
    expect(saveButtons('A')).toHaveLength(INITIAL_DISK_NAMES.length);
    expect(saveButtons('B')).toHaveLength(1);
    expect(files('A')).toEqual(EXPECTED_INITIAL_ROWS);
    expect(files('B')).toEqual([['MINE.TXT', '128']]);
    expect(dirtyBadge('B')).not.toBeNull();

    act(() => workbench.goToLatest());
    expect(document.querySelector('[data-disk-notice]')).toBeNull();
    for (const item of within(card('A')).getAllByRole('button')) {
      expect((item as HTMLButtonElement).disabled).toBe(false);
    }
  });

  it.each([
    ['イメージ', 'image', () => slowFile('work.img', WORK_IMAGE)],
    ['ファイル', 'file', () => slowFile('note.txt', bytesOf('a'))],
  ] as const)('%sを読んでいるあいだに過去の位置へ動いたら、入れずに知らせる', async (_, kind, make) => {
    const { names, workbench } = renderPanel();
    const slow = make();
    await choose('B', kind, slow.file);
    goToPast(workbench);
    await slow.finish();
    expect(names(1)).toEqual([]);
    expect(message('B')).toEqual({
      kind: 'error',
      role: 'alert',
      text: '履歴の過去の位置では、ディスクを変える操作と「イメージを保存」はできません（この操作は、行いませんでした）。最新の位置で、もう一度操作してください。ファイルごとの「保存」は、過去の位置でもできます。',
    });
    expect(origin('B').kind).toBe('blank');
  });

  it('確かめているあいだに過去の位置へ動いたら、「入れ替える」を押しても入れ替えない', () => {
    const { names, workbench } = renderPanel();
    makeDirty(workbench);
    fireEvent.click(button('B', '空のディスクにする'));
    goToPast(workbench);
    fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
    expect(names(1)).toEqual(['MINE.TXT']);
    expect(confirm('B')).toBeNull();
    expect(message('B')?.text).toBe('履歴の過去の位置では、ディスクを変える操作と「イメージを保存」はできません（この操作は、行いませんでした）。最新の位置で、もう一度操作してください。ファイルごとの「保存」は、過去の位置でもできます。');
  });

  it.each([
    ['イメージ', 'image', () => slowFile('work.img', WORK_IMAGE)],
    ['ファイル', 'file', () => slowFile('note.txt', bytesOf('a'))],
  ] as const)('%sを読んでいるあいだに過去の位置へ行って、最新の位置へ戻っても、入れずに知らせる', async (_, kind, make) => {
    const { names, workbench } = renderPanel();
    const slow = make();
    await choose('B', kind, slow.file);
    goToPast(workbench);
    act(() => workbench.goToLatest());
    expect(workbench.board.history.isAtLatest).toBe(true);
    await slow.finish();
    expect(names(1)).toEqual([]);
    expect(origin('B').kind).toBe('blank');
    expect(message('B')).toEqual({ kind: 'error', role: 'alert', text: '履歴の過去の位置では、ディスクを変える操作と「イメージを保存」はできません（この操作は、行いませんでした）。最新の位置で、もう一度操作してください。ファイルごとの「保存」は、過去の位置でもできます。' });
  });

  it('描き直しをはさまずに、過去の位置へ行って戻っても、入れない', async () => {
    const { names, workbench } = renderPanel();
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    act(() => {
      workbench.step();
      workbench.step();
      workbench.stepBack();
      workbench.goToLatest();
    });
    expect(workbench.board.history.isAtLatest).toBe(true);
    await slow.finish();
    expect(names(1)).toEqual([]);
    expect(message('B')?.text).toBe('履歴の過去の位置では、ディスクを変える操作と「イメージを保存」はできません（この操作は、行いませんでした）。最新の位置で、もう一度操作してください。ファイルごとの「保存」は、過去の位置でもできます。');
  });

  it('過去の位置で読み始めたファイルは、読み終わる前に最新の位置へ戻っても、入れない', async () => {
    const { names, workbench } = renderPanel();
    goToPast(workbench);
    // ボタンは止まっているが、ファイルを選ぶ窓を開いた後で、過去の位置になることはある。
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    act(() => workbench.goToLatest());
    await slow.finish();
    expect(names(1)).toEqual([]);
    expect(message('B')?.text).toBe('履歴の過去の位置では、ディスクを変える操作と「イメージを保存」はできません（この操作は、行いませんでした）。最新の位置で、もう一度操作してください。ファイルごとの「保存」は、過去の位置でもできます。');
  });

  it('読み始める前に過去の位置へ行って戻ったのなら、入れる（読んでいるあいだだけを見る）', async () => {
    const { names, workbench } = renderPanel();
    goToPast(workbench);
    act(() => workbench.goToLatest());
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    await slow.finish();
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(message('B')?.text).toBe('「work.img」を入れました。');
  });

  it('読み終わった後に過去の位置へ動いても、次の読み込みには響かない', async () => {
    const { names, workbench } = renderPanel();
    const first = slowFile('first.txt', bytesOf('1'));
    await choose('B', 'file', first.file);
    await first.finish();
    goToPast(workbench);
    act(() => workbench.goToLatest());
    const second = slowFile('second.txt', bytesOf('2'));
    await choose('B', 'file', second.file);
    await second.finish();
    expect(names(1)).toEqual(['FIRST.TXT', 'SECOND.TXT']);
    expect(message('B')?.text).toBe('SECOND.TXT を入れました。');
  });

  it('イメージを確かめているあいだに過去の位置へ動いたら、「入れ替える」を押しても、読み始めない', async () => {
    const { names, workbench } = renderPanel();
    makeDirty(workbench);
    const file = fileOf('work.img', WORK_IMAGE);
    await choose('B', 'image', file);
    goToPast(workbench);
    await act(async () => {
      fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(file.reads()).toBe(0);
    expect(names(1)).toEqual(['MINE.TXT']);
    expect(confirm('B')).toBeNull();
    expect(message('B')).toEqual({ kind: 'error', role: 'alert', text: '履歴の過去の位置では、ディスクを変える操作と「イメージを保存」はできません（この操作は、行いませんでした）。最新の位置で、もう一度操作してください。ファイルごとの「保存」は、過去の位置でもできます。' });
    // 最新の位置へ戻っても、読み始めない（もう一度、選び直す）。
    act(() => workbench.goToLatest());
    await act(async () => {
      await Promise.resolve();
    });
    expect(file.reads()).toBe(0);
    expect(names(1)).toEqual(['MINE.TXT']);
  });
});

describe('読んでいる途中のファイル', () => {
  it('読み終わるまでは、何も変えない・何も出さない', async () => {
    const { names } = renderPanel();
    const slow = slowFile('note.txt', bytesOf('a'));
    await choose('B', 'file', slow.file);
    expect(slow.file.reads()).toBe(1);
    expect(names(1)).toEqual([]);
    expect(message('B')).toBeUndefined();
    await slow.finish();
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(message('B')?.text).toBe('NOTE.TXT を入れました。');
  });

  it('読み終わる前に次のファイルを選んだら、前のファイルは入れない', async () => {
    const { names } = renderPanel();
    const slow = slowFile('first.txt', bytesOf('1'));
    await choose('B', 'file', slow.file);
    await choose('B', 'file', fileOf('second.txt', bytesOf('2')));
    expect(message('B')?.text).toBe('SECOND.TXT を入れました。');
    await slow.finish();
    expect(names(1)).toEqual(['SECOND.TXT']);
    expect(message('B')?.text).toBe('SECOND.TXT を入れました。');
  });

  it('読み終わる前に次のファイルを選んだら、前のファイルが読めなくても、誤りを出さない', async () => {
    renderPanel();
    const slow = slowFile('first.txt', bytesOf('1'));
    await choose('B', 'file', slow.file);
    await choose('B', 'file', fileOf('second.txt', bytesOf('2')));
    await slow.fail();
    expect(message('B')?.text).toBe('SECOND.TXT を入れました。');
  });

  it.each([
    ['空のディスクにする', '空のディスクにしました。'],
    ['イメージを保存', '「z80-lens-b.img」のダウンロードを始めました。'],
  ])('読み終わる前に「%s」を押したら、ファイルは入れない', async (name, text) => {
    const { names } = renderPanel();
    const slow = slowFile('first.txt', bytesOf('1'));
    await choose('B', 'file', slow.file);
    fireEvent.click(button('B', name));
    await slow.finish();
    expect(names(1)).toEqual([]);
    expect(message('B')?.text).toBe(text);
  });

  it('読み終わる前に、入れ替える前の確かめを出したら、ファイルは入れない', async () => {
    const { names, workbench } = renderPanel();
    makeDirty(workbench);
    const slow = slowFile('first.txt', bytesOf('1'));
    await choose('B', 'file', slow.file);
    fireEvent.click(button('B', '空のディスクにする'));
    await slow.finish();
    expect(names(1)).toEqual(['MINE.TXT']);
    expect(confirm('B')).not.toBeNull();
    expect(message('B')).toBeUndefined();
  });

  it('もう片方のドライブの操作では、捨てない', async () => {
    const { names } = renderPanel();
    const slow = slowFile('first.txt', bytesOf('1'));
    await choose('B', 'file', slow.file);
    fireEvent.click(button('A', 'イメージを保存'));
    await choose('A', 'file', fileOf('other.txt', bytesOf('2')));
    await slow.finish();
    expect(names(1)).toEqual(['FIRST.TXT']);
    expect(message('B')?.text).toBe('FIRST.TXT を入れました。');
  });

  /**
   * Workbench の知らせを聞いている数を、数える。`reading` は、画面そのものの分を除いた数（読んでいる
   * ファイルの数になる）。`total` は、画面の分も入れた数。
   */
  function countListeners(workbench: Workbench): { reading(): number; total(): number } {
    const subscribe = workbench.subscribe;
    let active = 0;
    vi.spyOn(workbench, 'subscribe').mockImplementation((listener) => {
      active += 1;
      const stop = subscribe(listener);
      return () => {
        active -= 1;
        stop();
      };
    });
    // 画面は、描き直しのときに聞き直す。先に描き直させて、その分を数に入れておく。
    act(() => workbench.clearTerminal());
    const screenListeners = active;
    expect(screenListeners).toBe(1);
    return { reading: () => active - screenListeners, total: () => active };
  }

  it.each(['finish', 'fail'] as const)('読んでいるあいだだけ、Workbench の知らせを聞く（%s で、聞くのをやめる）', async (end) => {
    const { workbench } = renderPanel();
    const listeners = countListeners(workbench);
    const slow = slowFile('first.txt', bytesOf('1'));
    await choose('B', 'file', slow.file);
    expect(listeners.reading()).toBe(1);
    await slow[end]();
    expect(listeners.reading()).toBe(0);
  });

  it('捨てた読み込みも、読み終わったら、聞くのをやめる（外した後でも）', async () => {
    const { unmount, workbench } = renderPanel();
    const listeners = countListeners(workbench);
    const first = slowFile('first.txt', bytesOf('1'));
    const second = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'file', first.file);
    await choose('B', 'image', second.file);
    expect(listeners.reading()).toBe(2);
    await first.finish();
    expect(listeners.reading()).toBe(1);
    // 外すと、画面は聞くのをやめる。読んでいるファイルの分は、読み終わるまで残る。
    unmount();
    expect(listeners.total()).toBe(1);
    await second.fail();
    expect(listeners.total()).toBe(0);
  });

  it.each(['finish', 'fail'] as const)('パネルを外した後に読み終わっても（%s）、何もしない', async (end) => {
    const { names, unmount, workbench } = renderPanel();
    const slow = slowFile('first.txt', bytesOf('1'));
    await choose('B', 'file', slow.file);
    const before = workbench.getSnapshot().disks;
    unmount();
    await slow[end]();
    expect(names(1)).toEqual([]);
    expect(workbench.getSnapshot().disks).toBe(before);
  });
});

describe('イメージを読んでいるあいだに、ディスクが変わったとき', () => {
  it('OS が書いたら、入れる前に確かめる。「やめる」で、ディスクも変更も、そのまま', async () => {
    const { clock, command, names, workbench } = renderPanel();
    act(() => {
      workbench.run();
      clock.frames(SETTLE_FRAMES);
    });
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('A', 'image', slow.file);
    expect(confirm('A')).toBeNull();
    command('ERA README.TXT');
    expect(dirtyBadge('A')).not.toBeNull();
    await slow.finish();
    // 黙って入れ替えない。
    expect(names(0)).toEqual(INITIAL_DISK_NAMES.filter((name) => name !== 'README.TXT'));
    expect(origin('A').kind).toBe('initial');
    expect(message('A')).toBeUndefined();
    const dialog = confirm('A')!;
    expect(dialog.getAttribute('aria-label')).toBe('A: のディスクを入れ替える前の確認');
    expect(dialog.textContent).toContain('A: の保存していない変更は失われます。');

    fireEvent.click(within(dialog).getByRole('button', { name: 'やめる' }));
    expect(confirm('A')).toBeNull();
    expect(names(0)).toEqual(INITIAL_DISK_NAMES.filter((name) => name !== 'README.TXT'));
    expect(dirtyBadge('A')).not.toBeNull();
    expect(message('A')).toBeUndefined();
    expect(slow.file.reads()).toBe(1);
  });

  it('ファイルを入れたときも、確かめる。「入れ替える」で、読み直さずに入れる', async () => {
    const { names, workbench } = renderPanel();
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    makeDirty(workbench);
    await slow.finish();
    expect(names(1)).toEqual(['MINE.TXT']);
    // 確かめているあいだに、また変わっても、押せば入れ替える。
    act(() => {
      expect(workbench.addDiskFile(1, 'more.txt', bytesOf('more'))).toMatchObject({ ok: true });
    });
    await act(async () => {
      fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(slow.file.reads()).toBe(1);
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(Array.from(workbench.readDisk(1))).toEqual(Array.from(WORK_IMAGE));
    expect(message('B')).toEqual({ kind: 'done', role: 'status', text: '「work.img」を入れました。' });
    expect(origin('B')).toEqual({ kind: 'image', text: 'work.img' });
    expect(dirtyBadge('B')).toBeNull();
    expect(confirm('B')).toBeNull();
  });

  it('先に確かめてある読み込みは、読んでいるあいだに変更が増えても、もう確かめない', async () => {
    const { names, workbench } = renderPanel();
    makeDirty(workbench);
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    expect(slow.file.reads()).toBe(0);
    await act(async () => {
      fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
      await Promise.resolve();
    });
    expect(slow.file.reads()).toBe(1);
    act(() => {
      expect(workbench.addDiskFile(1, 'more.txt', bytesOf('more'))).toMatchObject({ ok: true });
    });
    await slow.finish();
    expect(confirm('B')).toBeNull();
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(message('B')?.text).toBe('「work.img」を入れました。');
  });

  it('もう片方のドライブが変わっただけなら、確かめずに入れる', async () => {
    const { names, workbench } = renderPanel();
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    makeDirty(workbench, 0);
    await slow.finish();
    expect(confirm('B')).toBeNull();
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(names(0)).toContain('MINE.TXT');
  });

  it('読んでいるあいだに変わって、保存し直してあれば、確かめずに入れる', async () => {
    const { names, workbench } = renderPanel();
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    act(() => {
      expect(workbench.addDiskFile(1, 'mine.txt', bytesOf('mine'))).toMatchObject({ ok: true });
      workbench.saveDiskImage(1);
    });
    await slow.finish();
    expect(confirm('B')).toBeNull();
    expect(names(1)).toEqual(['NOTE.TXT']);
  });

  it('確かめているあいだに過去の位置へ動いたら、「入れ替える」を押しても、入れない', async () => {
    const { names, workbench } = renderPanel();
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    makeDirty(workbench);
    await slow.finish();
    goToPast(workbench);
    fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
    expect(names(1)).toEqual(['MINE.TXT']);
    expect(confirm('B')).toBeNull();
    expect(message('B')?.kind).toBe('error');
    expect(dirtyBadge('B')).not.toBeNull();
  });

  it('確かめの後で入れられなかったら（大きさが違う）、誤りを出して、ディスクはそのまま', async () => {
    const { names, workbench } = renderPanel();
    // 名乗る大きさは合っているが、読んだ中身が短い。
    const slow = slowFile('short.img', WORK_IMAGE.subarray(0, 100), DISK_IMAGE_SIZE);
    await choose('B', 'image', slow.file);
    makeDirty(workbench);
    await slow.finish();
    fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
    expect(names(1)).toEqual(['MINE.TXT']);
    expect(dirtyBadge('B')).not.toBeNull();
    expect(message('B')).toEqual({
      kind: 'error',
      role: 'alert',
      text: '「short.img」は、ディスクのイメージとして開けません（100 バイト。開けるのは 256,256 バイトのイメージだけです）。ディスクはそのままです。',
    });
  });

  it('確かめているあいだに、ほかの操作を始めたら、読んだイメージは捨てる', async () => {
    const { names, workbench } = renderPanel();
    const slow = slowFile('work.img', WORK_IMAGE);
    await choose('B', 'image', slow.file);
    makeDirty(workbench);
    await slow.finish();
    expect(confirm('B')).not.toBeNull();
    await choose('B', 'file', fileOf('other.txt', bytesOf('o')));
    expect(confirm('B')).toBeNull();
    expect(names(1)).toEqual(['MINE.TXT', 'OTHER.TXT']);
    expect(message('B')?.text).toBe('OTHER.TXT を入れました。');
  });
});

// ─── CP/M モードの画面（CpmApp）の中で ───────────────────────────────────────

function renderApp(lang: Lang = 'ja') {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
  const leaves: LeaveCpmRequest[] = [];
  const { unmount } = render(
    <StrictMode>
      <CpmApp workbench={workbench} initialLang={lang} onLeave={(request) => leaves.push(request)} />
    </StrictMode>,
  );
  return { clock, workbench, leaves, unmount };
}

function standardButton(): HTMLElement {
  return within(screen.getByRole('group', { name: /^(ボードのモード|Board mode)$/ })).getByRole('button', {
    name: /^(標準|Standard)$/,
  });
}

function noteBackButton(): HTMLElement {
  return within(screen.getByRole('region', { name: /^(ソース|Source)$/ })).getByRole('button', {
    name: /^(標準モードへ戻る|Back to Standard mode)$/,
  });
}

function switchConfirm(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: /標準モードへ切り替える前の確認|Confirm switching to Standard mode/ });
}

function sampleSelect(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: /^(サンプル|Sample)$/ }) as HTMLSelectElement;
}

function changeHash(hash: string): void {
  act(() => {
    window.history.replaceState(null, '', `/${hash}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

/** ページを離れようとする。ブラウザに確かめさせたか（`preventDefault`）と、`returnValue` に入れた値。 */
function tryUnload(): { prevented: boolean; values: unknown[] } {
  const event = new Event('beforeunload', { cancelable: true });
  const values: unknown[] = [];
  Object.defineProperty(event, 'returnValue', {
    get: () => values.at(-1),
    set: (value: unknown) => {
      values.push(value);
    },
    configurable: true,
  });
  window.dispatchEvent(event);
  return { prevented: event.defaultPrevented, values };
}

describe('CP/M モードの画面のディスクのパネル', () => {
  it('過去の位置では、注意を出してボタンを止める', () => {
    const { workbench } = renderApp();
    expect(document.querySelector('[data-disk-notice]')).toBeNull();
    goToPast(workbench);
    expect(document.querySelector('[data-disk-notice="past"]')).not.toBeNull();
    expect(button('A', 'イメージを開く…').disabled).toBe(true);
  });

  it('言語を切り替えると、出ている結果の文も切り替わる', async () => {
    renderApp();
    await choose('B', 'file', fileOf('note.txt', bytesOf('a')));
    expect(message('B')?.text).toBe('NOTE.TXT を入れました。');
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(message('B')?.text).toBe('Added NOTE.TXT.');
    expect(origin('A').text).toBe('Initial disk');
    expect(dirtyBadge('B')?.textContent).toBe('Modified');
  });

  it('「イメージを保存」は、ブラウザのダウンロードで保存する', () => {
    vi.useFakeTimers();
    const blobs: Blob[] = [];
    const created = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:fake/1';
    });
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(`${this.download} ${this.getAttribute('href') ?? ''} attached=${String(this.isConnected)}`);
    });
    renderApp();
    fireEvent.click(button('A', 'イメージを保存'));
    expect(created).toHaveBeenCalledTimes(1);
    expect(blobs[0]?.size).toBe(DISK_IMAGE_SIZE);
    expect(clicked).toEqual(['z80-lens-a.img blob:fake/1 attached=true']);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revoked).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DOWNLOAD_URL_LIFETIME_MS);
    expect(revoked).toHaveBeenCalledWith('blob:fake/1');
    expect(message('A')?.text).toBe('「z80-lens-a.img」のダウンロードを始めました。');
  });
});

describe('ディスクに保存していない変更があるまま、標準モードへ戻る', () => {
  it.each([
    ['モードの切り替えの「標準」', standardButton],
    ['案内の「標準モードへ戻る」', noteBackButton],
  ])('%s: 変更が無ければ、そのまま戻る', (_, find) => {
    const { leaves } = renderApp();
    fireEvent.click(find());
    expect(leaves).toEqual([{ kind: 'plain' }]);
    expect(switchConfirm()).toBeNull();
  });

  it.each([
    ['モードの切り替えの「標準」', standardButton],
    ['案内の「標準モードへ戻る」', noteBackButton],
  ])('%s: 変更があれば、戻る前に確かめる', (_, find) => {
    const { leaves, workbench } = renderApp();
    makeDirty(workbench);
    fireEvent.click(find());
    expect(leaves).toEqual([]);
    const dialog = switchConfirm()!;
    // 失われることは、文が言っている（足す文は付けない）。
    expect(dialog.querySelector('span')?.textContent).toBe(
      'ディスクに保存していない変更があります。標準モードへ戻ると、失われます。',
    );
    expect(within(dialog).getAllByRole('button').map((item) => item.textContent)).toEqual(['標準モードへ戻る', 'やめる']);

    fireEvent.click(within(dialog).getByRole('button', { name: 'やめる' }));
    expect(switchConfirm()).toBeNull();
    expect(leaves).toEqual([]);
    expect(workbench.getSnapshot().disks[1]?.dirty).toBe(true);

    fireEvent.click(find());
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '標準モードへ戻る' }));
    expect(leaves).toEqual([{ kind: 'plain' }]);
  });

  it('A: だけに変更があっても、確かめる', () => {
    const { leaves, workbench } = renderApp();
    makeDirty(workbench, 0);
    fireEvent.click(standardButton());
    expect(leaves).toEqual([]);
    expect(switchConfirm()).not.toBeNull();
  });

  it('OS が書いた変更でも、確かめる', () => {
    const { clock, leaves, workbench } = renderApp();
    act(() => {
      workbench.run();
      clock.frames(SETTLE_FRAMES);
      workbench.typeText('ERA README.TXT\r');
      clock.frames(SETTLE_FRAMES);
    });
    fireEvent.click(standardButton());
    expect(leaves).toEqual([]);
    expect(switchConfirm()).not.toBeNull();
  });

  it('保存した後は、確かめずに戻る', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake/1');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.useFakeTimers();
    const { leaves, workbench } = renderApp();
    makeDirty(workbench);
    fireEvent.click(button('B', 'イメージを保存'));
    fireEvent.click(standardButton());
    expect(switchConfirm()).toBeNull();
    expect(leaves).toEqual([{ kind: 'plain' }]);
  });

  it('確かめているあいだに保存して、変更が無くなったら、確かめを閉じる（標準モードへは戻らない）', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake/1');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.useFakeTimers();
    const { leaves, workbench } = renderApp();
    makeDirty(workbench);
    makeDirty(workbench, 0);
    fireEvent.click(standardButton());
    expect(switchConfirm()).not.toBeNull();
    // 片方を保存しても、もう片方に変更があるあいだは、出したまま。
    fireEvent.click(button('B', 'イメージを保存'));
    expect(switchConfirm()?.querySelector('span')?.textContent).toBe(
      'ディスクに保存していない変更があります。標準モードへ戻ると、失われます。',
    );
    expect(tryUnload().prevented).toBe(true);
    fireEvent.click(button('A', 'イメージを保存'));
    expect(switchConfirm()).toBeNull();
    expect(screen.queryAllByRole('alertdialog')).toEqual([]);
    expect(leaves).toEqual([]);
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
    // 後からまた変わっても、閉じた確かめは出直さない。押せば、また確かめる。
    makeDirty(workbench, 0);
    expect(switchConfirm()).toBeNull();
    fireEvent.click(standardButton());
    expect(switchConfirm()).not.toBeNull();
    expect(leaves).toEqual([]);
  });

  it('確かめているあいだに、入れ替えて変更が無くなったときも、閉じる', () => {
    const { leaves, workbench } = renderApp();
    makeDirty(workbench);
    fireEvent.click(noteBackButton());
    expect(switchConfirm()).not.toBeNull();
    fireEvent.click(button('B', '空のディスクにする'));
    fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
    expect(switchConfirm()).toBeNull();
    expect(leaves).toEqual([]);
  });

  it('英語の表示', () => {
    const { workbench } = renderApp('en');
    makeDirty(workbench);
    fireEvent.click(standardButton());
    const dialog = switchConfirm()!;
    expect(dialog.querySelector('span')?.textContent).toBe(
      'The disks have unsaved changes. They will be lost if you go back to Standard mode.',
    );
    expect(within(dialog).getAllByRole('button').map((item) => item.textContent)).toEqual(['Back to Standard mode', 'Cancel']);
  });
});

describe('サンプル・URL のソースを開く前の確かめに、ディスクのことを足す', () => {
  it('サンプル: 変更が無ければ、足さない', () => {
    renderApp();
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    expect(switchConfirm()?.querySelector('span')?.textContent).toBe(
      `標準モードへ切り替えて、「${LED.title.ja}」を開きますか。`,
    );
  });

  it('サンプル: 変更があれば、失われることを足す。「切り替えて開く」で、サンプルを開く', () => {
    const { leaves, workbench } = renderApp();
    makeDirty(workbench);
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    expect(switchConfirm()?.querySelector('span')?.textContent).toBe(
      `標準モードへ切り替えて、「${LED.title.ja}」を開きますか。ディスクの保存していない変更は失われます。`,
    );
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    expect(leaves).toEqual([{ kind: 'sample', id: LED.id }]);
  });

  it('サンプル: 確かめているあいだに変更ができたら、文に足す', () => {
    const { workbench } = renderApp();
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    makeDirty(workbench);
    expect(switchConfirm()?.textContent).toContain('ディスクの保存していない変更は失われます。');
  });

  it('サンプル: 確かめているあいだに保存したら、足した文だけが消える（確かめは残る）', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake/1');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.useFakeTimers();
    const { leaves, workbench } = renderApp();
    makeDirty(workbench);
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    fireEvent.click(button('B', 'イメージを保存'));
    expect(switchConfirm()?.querySelector('span')?.textContent).toBe(
      `標準モードへ切り替えて、「${LED.title.ja}」を開きますか。`,
    );
    expect(leaves).toEqual([]);
  });

  it('URL のソース: 確かめているあいだに保存したら、足した文だけが消える（確かめは残る）', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake/1');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const hash = `#code=${await encodeSharedSource('        HALT\n')}`;
    vi.useFakeTimers();
    const { leaves, workbench } = renderApp();
    makeDirty(workbench);
    changeHash(hash);
    fireEvent.click(button('B', 'イメージを保存'));
    expect(switchConfirm()?.querySelector('span')?.textContent).toBe(
      'URL のソースが届きました。標準モードへ切り替えて開きますか。',
    );
    expect(leaves).toEqual([]);
  });

  it('URL のソース: 変更が無ければ、足さない', async () => {
    renderApp();
    changeHash(`#code=${await encodeSharedSource('        HALT\n')}`);
    expect(switchConfirm()?.querySelector('span')?.textContent).toBe(
      'URL のソースが届きました。標準モードへ切り替えて開きますか。',
    );
  });

  it('URL のソース: 変更があれば、失われることを足す。「切り替えて開く」で、ソースを開く', async () => {
    const { leaves, workbench } = renderApp();
    makeDirty(workbench);
    changeHash(`#code=${await encodeSharedSource('        HALT\n')}`);
    expect(switchConfirm()?.querySelector('span')?.textContent).toBe(
      'URL のソースが届きました。標準モードへ切り替えて開きますか。ディスクの保存していない変更は失われます。',
    );
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    expect(leaves).toEqual([{ kind: 'code' }]);
  });

  it('英語: 文のあいだに空白を入れて足す', () => {
    const { workbench } = renderApp('en');
    makeDirty(workbench);
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    expect(switchConfirm()?.querySelector('span')?.textContent).toBe(
      `Switch to Standard mode and open "${LED.title.en}"? Unsaved disk changes will be lost.`,
    );
  });

  it('確かめは一度に 1 つ（戻る確かめの後にサンプルを選ぶと、サンプルの確かめだけ。逆も）', async () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    fireEvent.click(standardButton());
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(switchConfirm()?.textContent).toContain(LED.title.ja);
    fireEvent.click(noteBackButton());
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(switchConfirm()?.textContent).toContain('標準モードへ戻ると、失われます。');
    expect(sampleSelect().value).toBe('');
    changeHash(`#code=${await encodeSharedSource('        HALT\n')}`);
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(switchConfirm()?.textContent).toContain('URL のソースが届きました。');
    // `#code=` が消えたら、URL のソースの確かめを閉じる。戻る確かめは、`#code=` が消えても閉じない。
    changeHash('');
    expect(switchConfirm()).toBeNull();
    fireEvent.click(standardButton());
    changeHash('#other');
    expect(switchConfirm()?.textContent).toContain('標準モードへ戻ると、失われます。');
  });
});

describe('ページを離れる前の確かめ（beforeunload）', () => {
  it('変更が無ければ、確かめさせない', () => {
    renderApp();
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
  });

  it('変更があるあいだだけ、ブラウザに確かめさせる', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake/1');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.useFakeTimers();
    const { workbench } = renderApp();
    makeDirty(workbench);
    expect(tryUnload()).toEqual({ prevented: true, values: [''] });
    // 保存したら、確かめさせない。
    fireEvent.click(button('B', 'イメージを保存'));
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
    // また変えたら、確かめさせる。
    makeDirty(workbench, 0);
    expect(tryUnload()).toEqual({ prevented: true, values: [''] });
    // 入れ替えて変更が無くなったら、確かめさせない。
    fireEvent.click(button('A', '初期ディスクに戻す'));
    fireEvent.click(within(confirm('A')!).getByRole('button', { name: '入れ替える' }));
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
  });

  it('画面を外したら、確かめさせない', () => {
    const { unmount, workbench } = renderApp();
    makeDirty(workbench);
    expect(tryUnload().prevented).toBe(true);
    unmount();
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
  });

  it('変更があるあいだ、聞き手は 1 つだけ（描き直しても増えない）', () => {
    const { workbench } = renderApp();
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const live = (): number =>
      added.mock.calls.filter(([type]) => type === 'beforeunload').length -
      removed.mock.calls.filter(([type]) => type === 'beforeunload').length;
    makeDirty(workbench);
    expect(live()).toBe(1);
    act(() => {
      workbench.step();
      workbench.addDiskFile(0, 'more.txt', bytesOf('more'));
    });
    expect(live()).toBe(1);
  });
});

describe('ファイルを 1 つずつ保存する（S3c-5）', () => {
  it('一覧の行ごとに「保存」。読み上げの名前は「README.TXT を保存」', () => {
    renderPanel();
    expect(within(card('A')).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'ファイル',
      'バイト数',
      '保存',
    ]);
    expect(saveButtons('A').map((item) => [item.textContent, item.getAttribute('aria-label'), item.disabled])).toEqual(
      INITIAL_DISK_NAMES.map((name) => ['保存', `${name} を保存`, false]),
    );
    expect(saveButton('A', 'README.TXT').title).toBe(
      'このファイルを、ディスクにあるままダウンロードします（128 バイトの倍数。最後のレコードの詰め物も、そのまま）。ディスクは変わりません。',
    );
    expect(saveButton('A', 'README.TXT').type).toBe('button');
    // 行の 3 つ目の欄にある。
    expect(saveButton('A', 'README.TXT').closest('tr')?.children[2]?.contains(saveButton('A', 'README.TXT'))).toBe(true);
    // ファイルの無いドライブには、一覧が無い。
    expect(saveButtons('B')).toEqual([]);
  });

  it('押すと、ディスクにあるままの中身を、ディスクの上の名前で渡す', () => {
    const { saved, workbench } = renderPanel();
    fireEvent.click(saveButton('A', 'README.TXT'));
    expect(saved).toHaveLength(1);
    expect(saved[0]?.name).toBe('README.TXT');
    const text = CPM_PARTS.texts.find(({ name }) => name === 'README.TXT')?.text.replace(/\r\n?|\n/g, '\r\n') ?? '';
    expect(text.length).toBeGreaterThan(0);
    const bytes = saved[0]!.bytes;
    // 128 バイトの倍数。テキストの後ろは、0x1A の詰め物。
    expect(bytes.length).toBe(Math.ceil(text.length / 128) * 128);
    expect(bytes.length).toBe(INITIAL_FILES.find(({ name }) => name === 'README.TXT')?.size);
    expect(String.fromCharCode(...bytes.subarray(0, text.length))).toBe(text);
    expect(Array.from(bytes.subarray(text.length)).every((byte) => byte === 0x1A)).toBe(true);
    expect(bytes.length).toBeGreaterThan(text.length);
    expect(message('A')).toEqual({ kind: 'done', role: 'status', text: '「README.TXT」のダウンロードを始めました。' });
    expect(message('B')).toBeUndefined();
    expect(Array.from(workbench.readDisk(0))).toEqual(Array.from(KIT.createInitialDisk()));
  });

  it('大文字と小文字だけが違う名前のファイルも、押した行のファイルを渡す', () => {
    const { saved, workbench } = renderPanel();
    const image = buildDisk([
      { name: 'A.TXT', data: Uint8Array.of(0x41) },
      { name: 'B.TXT', data: Uint8Array.of(0x42) },
    ]);
    // プログラムが小文字の名前で作ったファイル: ディレクトリの 2 つ目の件の 1 文字目を a にする。
    image[recordOffset(0) + 32 + 1] = 0x61;
    act(() => {
      expect(workbench.loadDiskImage(1, 'names.img', image)).toEqual({ ok: true });
    });
    expect(saveButtons('B').map((button) => button.getAttribute('aria-label'))).toEqual(['A.TXT を保存', 'a.TXT を保存']);
    fireEvent.click(saveButton('B', 'a.TXT'));
    fireEvent.click(saveButton('B', 'A.TXT'));
    expect(saved.map(({ name }) => name)).toEqual(['a.TXT', 'A.TXT']);
    expect(saved[0]?.bytes[0]).toBe(0x42);
    expect(saved[1]?.bytes[0]).toBe(0x41);
    expect(saved[0]?.bytes).toHaveLength(128);
    expect(message('B')).toEqual({ kind: 'done', role: 'status', text: '「A.TXT」のダウンロードを始めました。' });
  });

  it('プログラムも、そのまま渡す（押した行のファイル）', () => {
    const { saved, workbench } = renderPanel();
    fireEvent.click(saveButton('A', 'HELLO.COM'));
    fireEvent.click(saveButton('A', 'COPY.COM'));
    expect(saved.map(({ name }) => name)).toEqual(['HELLO.COM', 'COPY.COM']);
    expect(Array.from(saved[0]!.bytes)).toEqual(Array.from(workbench.readDiskFile(0, 'HELLO.COM')!));
    expect(Array.from(saved[1]!.bytes)).toEqual(Array.from(workbench.readDiskFile(0, 'COPY.COM')!));
    expect(saved[0]!.bytes.length).not.toBe(saved[1]!.bytes.length);
    expect(message('A')?.text).toBe('「COPY.COM」のダウンロードを始めました。');
  });

  it('何も変えない: 「変更あり」も、もとも、写しも、そのまま', () => {
    const { saved, workbench } = renderPanel();
    makeDirty(workbench);
    const before = workbench.getSnapshot();
    fireEvent.click(saveButton('B', 'MINE.TXT'));
    expect(saved.map(({ name }) => name)).toEqual(['MINE.TXT']);
    expect(String.fromCharCode(...saved[0]!.bytes.subarray(0, 4))).toBe('mine');
    expect(workbench.getSnapshot()).toBe(before);
    expect(dirtyBadge('B')?.textContent).toBe('変更あり');
    expect(origin('B')).toEqual({ kind: 'blank', text: '空のディスク' });
    expect(files('B')).toEqual([['MINE.TXT', '128']]);
  });

  it('履歴の過去の位置でも、保存できる（ほかのボタンは止まったまま）', () => {
    const { saved, workbench } = renderPanel();
    goToPast(workbench);
    expect(saveButton('A', 'README.TXT').disabled).toBe(false);
    expect(button('A', 'イメージを保存').disabled).toBe(true);
    fireEvent.click(saveButton('A', 'README.TXT'));
    expect(saved.map(({ name }) => name)).toEqual(['README.TXT']);
    expect(message('A')).toEqual({ kind: 'done', role: 'status', text: '「README.TXT」のダウンロードを始めました。' });
    expect(workbench.board.history.isAtLatest).toBe(false);
  });

  it('OS が動いているあいだも、保存できる。OS が作ったファイルも', () => {
    const { clock, command, saved, workbench } = renderPanel();
    act(() => {
      workbench.run();
      clock.frames(SETTLE_FRAMES);
    });
    command('COPY README.TXT B:R.TXT');
    expect(workbench.getSnapshot().running).toBe(true);
    fireEvent.click(saveButton('B', 'R.TXT'));
    fireEvent.click(saveButton('A', 'README.TXT'));
    expect(saved.map(({ name }) => name)).toEqual(['R.TXT', 'README.TXT']);
    expect(Array.from(saved[0]!.bytes)).toEqual(Array.from(saved[1]!.bytes));
    expect(workbench.getSnapshot().running).toBe(true);
  });

  it('後から入れたファイルにも、ボタンが付く', async () => {
    const { saved } = renderPanel();
    await choose('B', 'file', fileOf('note.txt', bytesOf('hello')));
    expect(saveButtons('B').map((item) => item.getAttribute('aria-label'))).toEqual(['NOTE.TXT を保存']);
    fireEvent.click(saveButton('B', 'NOTE.TXT'));
    expect(saved[0]?.name).toBe('NOTE.TXT');
    expect(saved[0]?.bytes.length).toBe(128);
    expect(message('B')?.text).toBe('「NOTE.TXT」のダウンロードを始めました。');
  });

  it('押したときに、もう無いファイル: 知らせて、何も渡さない', () => {
    const { saved, workbench } = renderPanel();
    // 一覧を描いた後に、プログラムが消した（まだ、画面には知らせが届いていない）。
    workbench.board.disk?.setMedium(0, createBlankDisk());
    fireEvent.click(saveButton('A', 'README.TXT'));
    expect(saved).toEqual([]);
    expect(message('A')).toEqual({ kind: 'error', role: 'alert', text: 'README.TXT は、もうありません。' });
  });

  it('ブラウザに渡せなかったとき: 理由を report へ渡し、知らせる', () => {
    const reported: unknown[] = [];
    const failure = new Error('blocked');
    const { workbench } = renderPanel('ja', {
      download: () => {
        throw failure;
      },
      report: (error) => reported.push(error),
    });
    makeDirty(workbench);
    fireEvent.click(saveButton('B', 'MINE.TXT'));
    expect(reported).toEqual([failure]);
    expect(message('B')).toEqual({
      kind: 'error',
      role: 'alert',
      text: 'ダウンロードを始められませんでした。ディスクと、保存していない変更は、そのままです。',
    });
    expect(dirtyBadge('B')).not.toBeNull();
  });

  it('入れ替える前の確かめを出したままでも、保存できる（確かめは、閉じない）', () => {
    const { saved, workbench, names } = renderPanel();
    makeDirty(workbench);
    fireEvent.click(button('B', '空のディスクにする'));
    expect(confirm('B')).not.toBeNull();
    fireEvent.click(saveButton('B', 'MINE.TXT'));
    expect(saved.map(({ name }) => name)).toEqual(['MINE.TXT']);
    expect(confirm('B')).not.toBeNull();
    expect(message('B')?.text).toBe('「MINE.TXT」のダウンロードを始めました。');
    fireEvent.click(within(confirm('B')!).getByRole('button', { name: '入れ替える' }));
    expect(names(1)).toEqual([]);
    expect(message('B')?.text).toBe('空のディスクにしました。');
  });

  it('読んでいる途中のファイルを、捨てない（読み終わったら、入る）', async () => {
    const { saved, workbench, names } = renderPanel();
    makeDirty(workbench);
    const slow = slowFile('note.txt', bytesOf('hello'));
    await choose('B', 'file', slow.file);
    fireEvent.click(saveButton('B', 'MINE.TXT'));
    expect(saved.map(({ name }) => name)).toEqual(['MINE.TXT']);
    await slow.finish();
    expect(names(1)).toEqual(['MINE.TXT', 'NOTE.TXT']);
    expect(message('B')?.text).toBe('NOTE.TXT を入れました。');
  });

  it('英語の表示', () => {
    const { saved } = renderPanel('en');
    expect(saveButtons('A').map((item) => [item.textContent, item.getAttribute('aria-label')])).toEqual(
      INITIAL_DISK_NAMES.map((name) => ['Save', `Save ${name}`]),
    );
    expect(saveButton('A', 'README.TXT').title).toBe(
      'Downloads this file as it is on the disk (a multiple of 128 bytes; any padding in the last record is kept). The disk is not changed.',
    );
    fireEvent.click(saveButton('A', 'README.TXT'));
    expect(saved.map(({ name }) => name)).toEqual(['README.TXT']);
    expect(message('A')?.text).toBe('Started downloading "README.TXT".');
  });

  it('英語の、過去の位置の注意と、無いファイルの知らせ', () => {
    const { workbench } = renderPanel('en');
    goToPast(workbench);
    expect(document.querySelector('[data-disk-notice]')?.textContent).toBe(
      'Disk contents do not rewind (the current contents are shown). At a past history position, operations that change a disk and "Save image" are not available. Saving a single file still works.',
    );
    workbench.board.disk?.setMedium(0, createBlankDisk());
    fireEvent.click(saveButton('A', 'README.TXT'));
    expect(message('A')?.text).toBe('README.TXT is no longer on the disk.');
  });
});

describe('ファイルを足して始めたディスク（「CP/M へ送る…」。S3c-3 (c)）', () => {
  function renderWithProgram(lang: Lang = 'ja') {
    const workbench = new Workbench({
      clock: new FakeClock(),
      assembler: createAsm80Adapter(),
      cpm: KIT,
      cpmFiles: [{ name: 'PROG.COM', data: Uint8Array.from([0xC9]) }],
    });
    render(
      <StrictMode>
        <Harness workbench={workbench} saved={[]} options={{}} />
      </StrictMode>,
      { wrapper: langWrapper(lang) },
    );
    return workbench;
  }

  it('もとは「初期ディスク + PROG.COM」。一覧にあり、「変更あり」は出ない', () => {
    renderWithProgram();
    expect(origin('A')).toEqual({ kind: 'initial', text: '初期ディスク + PROG.COM' });
    expect(files('A')).toContainEqual(['PROG.COM', '128']);
    expect(dirtyBadge('A')).toBeNull();
    expect(origin('B')).toEqual({ kind: 'blank', text: '空のディスク' });
  });

  it('英語でも、同じ形', () => {
    renderWithProgram('en');
    expect(origin('A')).toEqual({ kind: 'initial', text: 'Initial disk + PROG.COM' });
  });

  it('「初期ディスクに戻す」は、確かめずに、素の初期ディスクに戻す', () => {
    const workbench = renderWithProgram();
    fireEvent.click(button('A', '初期ディスクに戻す'));
    expect(origin('A')).toEqual({ kind: 'initial', text: '初期ディスク' });
    expect(listFiles(workbench.readDisk(0)).map(({ name }) => name)).toEqual(INITIAL_FILES.map(({ name }) => name));
    expect(dirtyBadge('A')).toBeNull();
  });
});
