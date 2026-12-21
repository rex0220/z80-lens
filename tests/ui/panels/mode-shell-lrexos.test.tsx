import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { LREXOS_PARTS } from '../../../src/roms/lrexos';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { encodeSharedSource } from '../../../src/share';
import { ModeShell } from '../../../src/ui/ModeShell';
import type { StartupWorkbench } from '../../../src/ui/ModeShell';
import { MESSAGES } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { buildLrexosKit } from '../../../src/ui/model/lrexos-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { utf8 } from '../../helpers/host-fs';
import { lrexosBench, withFailedAllocation } from '../../helpers/lrexos-workbench';
import type { LrexosBench } from '../../helpers/lrexos-workbench';

// 3 つのモードの切り替え（docs/architecture.md S4b-5 (a)・S4b-9 (a) の「画面」）。本物の Workbench（CP/M は本物の OS、
// lrexos は小さなプログラムを OS の代わりにした部品）と偽の時計で、ModeShell の切り替えの状態（idle・loading・
// confirming）を確かめる。要件: Stage 4b の UI-01（モードの切り替え）・UI-07（離れる前の確かめ）、4B1-M06・
// 4B2-C01・4B2-M06・4B2-M07・4B2-m04・4B3-C01・4B3-M01。

const t = MESSAGES.ja;
const KIT = buildCpmKit(CPM_PARTS);
const LED = PRESET_PROGRAMS.find(({ id }) => id === 'led-counter')!;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

type OsKind = 'cpm' | 'lrexos';

interface Made {
  readonly kind: OsKind;
  readonly workbench: Workbench;
  /** lrexos モードなら、ベンチ（ファイルのサービスを差し替えられる）。 */
  readonly bench: LrexosBench | undefined;
  /** `dispose` が呼ばれた回数。 */
  disposals: number;
}

interface Loader {
  /** ModeShell に渡す関数（`loadCpm`・`loadLrexos`）。 */
  readonly load: () => Promise<Workbench>;
  /** 作った Workbench（作った順）。 */
  readonly made: Made[];
  /** `load` を通さずに作る（起動のときに読んでおいたもの）。 */
  create(): Workbench;
  calls(): number;
  /** 待たせているときに、いちばん古い呼び出しを終わらせる。 */
  finish(): Promise<void>;
  fail(error: unknown): Promise<void>;
  /** いちばん古い呼び出しを終わらせるだけ（続きの処理は、まだ走らない）。 */
  resolveNow(): void;
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** `kind` のモードの Workbench を作る関数。`hold` なら、`finish`・`fail` を呼ぶまで待たせる。 */
function loader(kind: OsKind, hold: boolean): Loader {
  const made: Made[] = [];
  const waiting: { resolve(workbench: Workbench): void; reject(error: unknown): void }[] = [];
  let calls = 0;
  const create = (): Workbench => {
    const bench = kind === 'lrexos' ? lrexosBench() : undefined;
    const workbench =
      bench?.workbench ?? new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: KIT });
    const entry: Made = { kind, workbench, bench, disposals: 0 };
    const dispose = workbench.dispose.bind(workbench);
    workbench.dispose = () => {
      entry.disposals += 1;
      dispose();
    };
    made.push(entry);
    return workbench;
  };
  return {
    load: () => {
      calls += 1;
      if (!hold) {
        return Promise.resolve(create());
      }
      return new Promise<Workbench>((resolve, reject) => waiting.push({ resolve, reject }));
    },
    made,
    create,
    calls: () => calls,
    finish: async () => {
      waiting.shift()?.resolve(create());
      await settle();
    },
    fail: async (error) => {
      waiting.shift()?.reject(error);
      await settle();
    },
    resolveNow: () => {
      waiting.shift()?.resolve(create());
    },
  };
}

interface Shell {
  readonly standard: Workbench;
  readonly cpm: Loader;
  readonly lrexos: Loader;
  readonly container: StartupWorkbench;
  readonly reported: unknown[];
  /** 標準モードの Workbench の `dispose`・`reset` の見張り。 */
  readonly standardDispose: ReturnType<typeof vi.spyOn>;
  readonly standardReset: ReturnType<typeof vi.spyOn>;
  unmount(): void;
}

interface ShellOptions {
  readonly hold?: boolean;
  readonly startIn?: OsKind;
  /** `loadLrexos` を渡さない。 */
  readonly noLrexosLoader?: boolean;
}

async function renderShell(options: ShellOptions = {}): Promise<Shell> {
  const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await standard.loadSource(LED.source)).status).toBe('loaded');
  const standardDispose = vi.spyOn(standard, 'dispose');
  const standardReset = vi.spyOn(standard, 'reset');
  const cpm = loader('cpm', options.hold === true);
  const lrexos = loader('lrexos', options.hold === true);
  const reported: unknown[] = [];
  const container: StartupWorkbench = { workbench: options.startIn === 'lrexos' ? lrexos.create() : undefined };
  const { unmount } = render(
    <StrictMode>
      <ModeShell
        standard={standard}
        initialLang="ja"
        loadCpm={cpm.load}
        loadLrexos={options.noLrexosLoader === true ? undefined : lrexos.load}
        initialCpm={options.startIn === 'cpm' ? cpm.create() : undefined}
        initialLrexos={container}
        report={(error) => reported.push(error)}
      />
    </StrictMode>,
  );
  return { standard, cpm, lrexos, container, reported, standardDispose, standardReset, unmount };
}

function modeGroup(): HTMLElement {
  return screen.getByRole('group', { name: t.mode.switcher });
}

function modeButton(name: string): HTMLButtonElement {
  return within(modeGroup()).getByRole('button', { name }) as HTMLButtonElement;
}

function pressedMode(): string[] {
  return within(modeGroup())
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent ?? '');
}

/** モードのボタンの、止まっているか（標準・CP/M・LrexOS の順）。 */
function disabledButtons(): boolean[] {
  return within(modeGroup())
    .getAllByRole('button')
    .map((button) => (button as HTMLButtonElement).disabled);
}

function loadingText(): string {
  return document.querySelector('[data-mode-loading], [aria-live="polite"][class*="text-muted"]')?.textContent ?? '';
}

function modeNotice(): HTMLElement | null {
  return screen.queryByRole('alert', { name: t.mode.noticeLabel });
}

/** CP/M と lrexos の間の切り替えの帯。 */
function switchBand(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-mode-switch]');
}

/** 確かめの文（`aria-describedby` でつないだもの）。 */
function confirmText(dialog: HTMLElement): string {
  const id = dialog.getAttribute('aria-describedby');
  return (id === null ? null : document.getElementById(id)?.textContent) ?? '';
}

function switchDialog(): HTMLElement {
  return within(switchBand()!).getByRole('alertdialog', { name: t.mode.switchLabel });
}

/** 標準モードへ戻る確かめ（子の画面の帯）。 */
function leaveDialog(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: t.mode.confirmLabel });
}

function panelTitles(): string[] {
  return screen.getAllByRole('region').map((region) => region.getAttribute('aria-label') ?? '');
}

/** 編集の案内の「標準モードへ戻る」（ソースの置き場所の中）。 */
function editorBack(): HTMLButtonElement {
  return within(document.querySelector<HTMLElement>('[data-slot="source"]')!).getByRole('button', {
    name: t.mode.backToStandard,
  }) as HTMLButtonElement;
}

async function select(mode: 'CP/M' | 'LrexOS'): Promise<void> {
  fireEvent.click(modeButton(mode));
  await settle();
}

/** CP/M モードのディスクに、保存していない変更を作る。 */
function dirtyDisk(made: Made): void {
  act(() => {
    expect(made.workbench.addDiskFile(0, 'NOTE.TXT', Uint8Array.of(0x41))).toMatchObject({ ok: true });
  });
  expect(made.workbench.getSnapshot().disks.some((drive) => drive.dirty)).toBe(true);
}

/** lrexos モードのファイルに、Export していない変更を作る（アップロード）。 */
function changeFiles(made: Made, name = '/a.txt'): void {
  act(() => {
    expect(made.workbench.uploadFile(name, utf8('a'))).toMatchObject({ status: 'done' });
  });
  expect(made.workbench.getSnapshot().files?.changes).toBe('changed');
}

/** lrexos モードの `revision` を読めなくして、写しを作り直す（Step）。観察の例外は、コンソールに出る。 */
function breakRevision(made: Made): void {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  made.bench!.hooks.host.revision = () => {
    throw new Error('revision failed');
  };
  act(() => made.workbench.step());
  expect(made.workbench.getSnapshot().files).toMatchObject({ revision: undefined, changes: 'unknown' });
}

describe('6 つの向き（失うものが無ければ、確かめずに切り替える）', () => {
  it('標準 → LrexOS: 読み込み中は「LrexOS モードを読み込み中…」と、全部のボタンを止める。読めたら切り替え、標準を Reset する', async () => {
    const shell = await renderShell({ hold: true });
    fireEvent.click(modeButton('LrexOS'));
    expect(loadingText()).toBe(t.mode.loadingLrexos);
    expect(disabledButtons()).toEqual([true, true, true]);
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.lrexos.calls()).toBe(1);
    expect(shell.cpm.calls()).toBe(0);
    await shell.lrexos.finish();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(disabledButtons()).toEqual([false, false, false]);
    expect(loadingText()).toBe('');
    expect(panelTitles()).toContain(t.files.title);
    expect(panelTitles()).not.toContain(t.disk.title);
    expect(shell.standardReset).toHaveBeenCalledTimes(1);
    expect(shell.standardDispose).not.toHaveBeenCalled();
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([0]);
  });

  it('LrexOS → 標準: lrexos の Workbench を 1 回だけ捨てる。標準の側（エディタのソース）は残る', async () => {
    const shell = await renderShell();
    await select('LrexOS');
    fireEvent.click(modeButton(t.mode.standard));
    await settle();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.standard.getSnapshot().source).toBe(LED.source);
    expect(shell.standardDispose).not.toHaveBeenCalled();
  });

  it('CP/M → LrexOS: CP/M の Workbench を捨て、標準を Reset して、lrexos を出す', async () => {
    const shell = await renderShell({ startIn: 'cpm' });
    expect(pressedMode()).toEqual(['CP/M']);
    await select('LrexOS');
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([0]);
    expect(shell.standardReset).toHaveBeenCalledTimes(1);
    expect(shell.standardDispose).not.toHaveBeenCalled();
  });

  it('LrexOS → CP/M: lrexos の Workbench を捨てて、CP/M を出す', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    expect(pressedMode()).toEqual(['LrexOS']);
    await select('CP/M');
    expect(pressedMode()).toEqual(['CP/M']);
    expect(panelTitles()).toContain(t.disk.title);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([0]);
    expect(shell.standardReset).toHaveBeenCalledTimes(1);
  });

  it('CP/M → 標準・標準 → CP/M は、今のまま（読み込み中の文は「CP/M モードを読み込み中…」）', async () => {
    const shell = await renderShell({ hold: true });
    fireEvent.click(modeButton('CP/M'));
    expect(loadingText()).toBe(t.mode.loading);
    expect(disabledButtons()).toEqual([true, true, true]);
    await shell.cpm.finish();
    expect(pressedMode()).toEqual(['CP/M']);
    fireEvent.click(modeButton(t.mode.standard));
    await settle();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.standardDispose).not.toHaveBeenCalled();
  });

  it('今のモードのボタンは、何もしない（読まない）', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    fireEvent.click(modeButton('LrexOS'));
    await settle();
    expect(shell.lrexos.calls()).toBe(0);
    expect(pressedMode()).toEqual(['LrexOS']);
  });
});

describe('出る側に失うものがあれば、出る側の画面の帯で確かめる', () => {
  it('CP/M（ディスクの変更）→ LrexOS: 帯の文・ボタンは止まる（読み込み中の文は出さない）・「やめる」へフォーカス', async () => {
    const shell = await renderShell({ startIn: 'cpm' });
    dirtyDisk(shell.cpm.made[0]!);
    await select('LrexOS');
    expect(pressedMode()).toEqual(['CP/M']);
    expect(switchBand()?.getAttribute('data-mode-switch')).toBe('lrexos');
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossDisk('LrexOS'));
    expect(disabledButtons()).toEqual([true, true, true]);
    expect(loadingText()).toBe('');
    expect(document.activeElement).toBe(within(switchDialog()).getByRole('button', { name: t.mode.cancel }));
    // 候補は、確かめの間、ModeShell が持つ（捨てない）。
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([0]);
  });

  it('「やめる」: 候補だけを 1 回捨て、今のモードのまま。ボタンが動き、押したボタンへフォーカスが戻る', async () => {
    const shell = await renderShell({ startIn: 'cpm' });
    dirtyDisk(shell.cpm.made[0]!);
    await select('LrexOS');
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.cancel }));
    await settle();
    expect(switchBand()).toBeNull();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(disabledButtons()).toEqual([false, false, false]);
    expect(document.activeElement).toBe(modeButton('LrexOS'));
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([0]);
    expect(shell.standardReset).not.toHaveBeenCalled();
  });

  it('Esc でも、やめる', async () => {
    const shell = await renderShell({ startIn: 'cpm' });
    dirtyDisk(shell.cpm.made[0]!);
    await select('LrexOS');
    fireEvent.keyDown(switchDialog(), { key: 'Escape' });
    await settle();
    expect(switchBand()).toBeNull();
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
  });

  it('「切り替える」: 出発元を 1 回捨て、候補を出す。二度押しても、二度目は何も捨てない', async () => {
    const shell = await renderShell({ startIn: 'cpm' });
    dirtyDisk(shell.cpm.made[0]!);
    await select('LrexOS');
    const confirm = within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm });
    // 押した処理の例外は、ページの error の知らせになる（二度目が、何もせずに止まることを確かめる）。
    const failures: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      failures.push(event.error);
    };
    window.addEventListener('error', onError);
    act(() => {
      confirm.click();
      confirm.click();
    });
    window.removeEventListener('error', onError);
    expect(failures).toEqual([]);
    await settle();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([0]);
    expect(shell.standardReset).toHaveBeenCalledTimes(1);
    expect(shell.standardDispose).not.toHaveBeenCalled();
  });

  it('LrexOS（Export していない変更）→ CP/M: 文は「Export していないファイルの変更は失われます」', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    changeFiles(shell.lrexos.made[0]!);
    await select('CP/M');
    expect(switchBand()?.getAttribute('data-mode-switch')).toBe('cpm');
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossFiles('CP/M'));
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
    await settle();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
  });

  it('LrexOS（実行中）: 帯に「Pause してから切り替えてください」を添える', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    const made = shell.lrexos.made[0]!;
    changeFiles(made);
    act(() => made.workbench.run());
    await select('CP/M');
    expect(confirmText(switchDialog())).toBe(t.mode.withPauseFirst(t.mode.switchLossFiles('CP/M')));
    act(() => made.workbench.pause());
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossFiles('CP/M'));
  });

  it('読んでいる間にできた変更も、確かめる（失うものは、作った後に見る）', async () => {
    const shell = await renderShell({ startIn: 'lrexos', hold: true });
    fireEvent.click(modeButton('CP/M'));
    changeFiles(shell.lrexos.made[0]!);
    await shell.cpm.finish();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossFiles('CP/M'));
  });
});

describe('確かめた後の変更（4B2-C01・4B3-C01）', () => {
  it('確かめの後にファイルが変わると、確定せずに「確かめた後に、ファイルが変わりました」で確かめ直す。次に押すと確定', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    const made = shell.lrexos.made[0]!;
    changeFiles(made);
    await select('CP/M');
    changeFiles(made, '/b.txt');
    const confirm = within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm });
    // 押したボタンにフォーカスがある（キーボードで押した）ときも、「やめる」へ移し直す。
    act(() => confirm.focus());
    fireEvent.click(confirm);
    await settle();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossChangedSince('CP/M'));
    // 確かめ直しても、候補はそのまま（捨てない・作り直さない）。「やめる」へフォーカスを移し直す。
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([0]);
    expect(shell.cpm.calls()).toBe(1);
    expect(document.activeElement).toBe(within(switchDialog()).getByRole('button', { name: t.mode.cancel }));
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
    await settle();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([0]);
  });

  it('確かめ直した「切り替える」に、続けて押したクリック（ダブルクリックの 2 回目）が当たっても、確定しない（4B13-M01）', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    const made = shell.lrexos.made[0]!;
    changeFiles(made);
    await select('CP/M');
    changeFiles(made, '/b.txt');
    const confirm = () => within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm });
    fireEvent.click(confirm(), { detail: 1 });
    await settle();
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossChangedSince('CP/M'));
    fireEvent.click(confirm(), { detail: 2 });
    await settle();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([0]);
    fireEvent.click(confirm(), { detail: 1 });
    await settle();
    expect(pressedMode()).toEqual(['CP/M']);
  });

  it.each(['changed', 'unreadable'] as const)(
    '確かめ直した後、描き直す前に、古い帯の「切り替える」がもう一度届いても、確定しない（%s。4B9-C01）',
    async (how) => {
      const shell = await renderShell({ startIn: 'lrexos' });
      const made = shell.lrexos.made[0]!;
      changeFiles(made);
      await select('CP/M');
      if (how === 'changed') {
        changeFiles(made, '/b.txt');
      } else {
        breakRevision(made);
      }
      const confirm = within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm });
      // 同じ処理の中で二度押す（1 回目で確かめ直し、2 回目は、描き直す前の古い帯から）。
      act(() => {
        confirm.click();
        confirm.click();
      });
      await settle();
      expect(pressedMode()).toEqual(['LrexOS']);
      expect(confirmText(switchDialog())).toBe(
        how === 'changed' ? t.mode.switchLossChangedSince('CP/M') : t.mode.switchLossUnknown('CP/M'),
      );
      expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([0]);
      expect(made.disposals).toBe(0);
      expect(shell.standardReset).not.toHaveBeenCalled();
      // 描き直した帯（新しい文）で押すと、確定する。
      fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
      await settle();
      expect(pressedMode()).toEqual(['CP/M']);
      expect(made.disposals).toBe(1);
    },
  );

  it('確かめた後に変わり続けると、押すたびに確かめ直す', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    const made = shell.lrexos.made[0]!;
    changeFiles(made);
    await select('CP/M');
    for (const name of ['/b', '/c', '/d']) {
      changeFiles(made, name);
      fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
      await settle();
      expect([name, pressedMode()]).toEqual([name, ['LrexOS']]);
      expect(confirmText(switchDialog())).toBe(t.mode.switchLossChangedSince('CP/M'));
    }
  });

  it('確かめの後に revision が読めなくなると、「分からない」の文で確かめ直す。その文で押すと確定', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    const made = shell.lrexos.made[0]!;
    changeFiles(made);
    await select('CP/M');
    breakRevision(made);
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
    await settle();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossUnknown('CP/M'));
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
    await settle();
    expect(pressedMode()).toEqual(['CP/M']);
  });

  it('始めから「分からない」の文なら、押すと確定する（その後に変わっても、比べられないことを見て押した）', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    const made = shell.lrexos.made[0]!;
    breakRevision(made);
    await select('CP/M');
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossUnknown('CP/M'));
    // 読めるように戻して、ファイルを変えても、確定する。
    made.bench!.hooks.host.revision = undefined;
    changeFiles(made);
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
    await settle();
    expect(pressedMode()).toEqual(['CP/M']);
  });

  it('確かめの後に変わらなければ、すぐに確定する', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    changeFiles(shell.lrexos.made[0]!);
    await select('CP/M');
    act(() => shell.lrexos.made[0]!.workbench.step());
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
    await settle();
    expect(pressedMode()).toEqual(['CP/M']);
  });
});

describe('子の画面の確かめと、親の要求（4B3-M01）', () => {
  it('標準モードへ戻る確かめの間に、モードのボタンで切り替えを頼むと、確かめは閉じ、古い確かめは確定できない', async () => {
    const shell = await renderShell({ startIn: 'cpm', hold: true });
    dirtyDisk(shell.cpm.made[0]!);
    fireEvent.click(modeButton(t.mode.standard));
    const leave = within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard });
    // 同じ処理の中で、LrexOS を押した後に、古い確かめの「標準モードへ戻る」を押す。
    act(() => {
      modeButton('LrexOS').click();
      leave.click();
    });
    await settle();
    expect(leaveDialog()).toBeNull();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(loadingText()).toBe(t.mode.loadingLrexos);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([0]);
    await shell.lrexos.finish();
    // ディスクの変更があるので、切り替えの帯で確かめる。
    expect(confirmText(switchDialog())).toBe(t.mode.switchLossDisk('LrexOS'));
  });

  it('読み込みの途中に、標準モードへ戻る要求（編集の案内）を始めると、切り替えをやめ、後から読み終わったものは捨てる', async () => {
    const shell = await renderShell({ startIn: 'cpm', hold: true });
    fireEvent.click(modeButton('LrexOS'));
    expect(loadingText()).toBe(t.mode.loadingLrexos);
    fireEvent.click(editorBack());
    await settle();
    // ディスクに変更が無いので、すぐに標準モードへ戻る。
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(loadingText()).toBe('');
    await shell.lrexos.finish();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(modeNotice()).toBeNull();
  });

  it('確かめの間に、サンプルを選ぶと、切り替えの確かめをやめて候補を捨て、サンプルの確かめを出す', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    changeFiles(shell.lrexos.made[0]!);
    await select('CP/M');
    expect(switchBand()).not.toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
    await settle();
    expect(switchBand()).toBeNull();
    expect(disabledButtons()).toEqual([false, false, false]);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([1]);
    const sample = screen.getByRole('alertdialog', { name: t.mode.confirmLabel });
    expect(confirmText(sample)).toBe(t.mode.withFilesLoss(t.mode.switchForSample(LED.title.ja)));
    fireEvent.click(within(sample).getByRole('button', { name: t.mode.switchAndOpen }));
    await settle();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
  });

  it('確かめの間に、URL のソースが届くと、切り替えの確かめをやめて候補を捨て、URL の確かめを出す', async () => {
    const shell = await renderShell({ startIn: 'cpm' });
    dirtyDisk(shell.cpm.made[0]!);
    await select('LrexOS');
    const encoded = await encodeSharedSource('NOP\n');
    if (!encoded.ok) {
      throw new Error(encoded.reason);
    }
    act(() => {
      window.history.replaceState(null, '', `/#code=${encoded.code}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await settle();
    expect(switchBand()).toBeNull();
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(confirmText(leaveDialog()!)).toBe(t.mode.withDiskLoss(t.mode.switchForCode));
  });
});

describe('子の画面の確かめは、自分の番号で確定する（4B9-C02）', () => {
  /** `#code=` のソースを届ける（`hashchange` は、その場で子の画面に知らせる）。 */
  async function codeHref(): Promise<string> {
    const encoded = await encodeSharedSource('NOP\n');
    if (!encoded.ok) {
      throw new Error(encoded.reason);
    }
    return `/#code=${encoded.code}`;
  }

  it.each(['cpm', 'lrexos'] as const)(
    '%s: 標準モードへ戻る確かめの後に URL のソースが届き、描き直す前に古い確かめで押しても、戻らない',
    async (startIn) => {
      const shell = await renderShell({ startIn });
      const made = (startIn === 'cpm' ? shell.cpm : shell.lrexos).made[0]!;
      if (startIn === 'cpm') {
        dirtyDisk(made);
      } else {
        changeFiles(made);
      }
      fireEvent.click(modeButton(t.mode.standard));
      const back = within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard });
      const href = await codeHref();
      act(() => {
        window.history.replaceState(null, '', href);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        back.click();
      });
      await settle();
      // 古い確かめの番号は、URL のソースの要求で古くなっている。今のモードのまま、URL の確かめを出す。
      expect(pressedMode()).toEqual([startIn === 'cpm' ? 'CP/M' : 'LrexOS']);
      expect(made.disposals).toBe(0);
      expect(confirmText(leaveDialog()!)).toBe(
        startIn === 'cpm' ? t.mode.withDiskLoss(t.mode.switchForCode) : t.mode.withFilesLoss(t.mode.switchForCode),
      );
      fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.switchAndOpen }));
      await settle();
      expect(pressedMode()).toEqual([t.mode.standard]);
      expect(made.disposals).toBe(1);
      // URL のソースを開いた（標準モードのエディタに入る。4B11-m02）。
      await waitFor(() => expect(shell.standard.getSnapshot().source).toBe('NOP\n'));
    },
  );

  it.each(['cpm', 'lrexos'] as const)(
    '%s: サンプルの確かめの後に URL のソースが届き、描き直す前に古いサンプルの確かめで押しても、開かない',
    async (startIn) => {
      const shell = await renderShell({ startIn });
      const made = (startIn === 'cpm' ? shell.cpm : shell.lrexos).made[0]!;
      fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
      const open = within(screen.getByRole('alertdialog', { name: t.mode.confirmLabel })).getByRole('button', {
        name: t.mode.switchAndOpen,
      });
      const href = await codeHref();
      act(() => {
        window.history.replaceState(null, '', href);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
        open.click();
      });
      await settle();
      expect(pressedMode()).toEqual([startIn === 'cpm' ? 'CP/M' : 'LrexOS']);
      expect(made.disposals).toBe(0);
      expect(confirmText(leaveDialog()!)).toBe(t.mode.switchForCode);
    },
  );
});

describe('子の画面の確かめの有効な間（閉じた確かめ・古い確かめ。4B10-M01・M02・4B11-M01）', () => {
  async function codeHref(): Promise<string> {
    const encoded = await encodeSharedSource('NOP\n');
    if (!encoded.ok) {
      throw new Error(encoded.reason);
    }
    return `/#code=${encoded.code}`;
  }

  function setHash(href: string): void {
    window.history.replaceState(null, '', href);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }

  const SHOWN = { cpm: 'CP/M', lrexos: 'LrexOS' } as const;

  /** 出る側に、失うものを作る（CP/M はディスク、lrexos はファイル）。 */
  function makeLoss(shell: Shell, startIn: OsKind): Made {
    const made = (startIn === 'cpm' ? shell.cpm : shell.lrexos).made[0]!;
    if (startIn === 'cpm') {
      dirtyDisk(made);
    } else {
      changeFiles(made);
    }
    return made;
  }

  /** URL の確かめの文（失うものを添える）。 */
  function codeText(startIn: OsKind): string {
    return startIn === 'cpm' ? t.mode.withDiskLoss(t.mode.switchForCode) : t.mode.withFilesLoss(t.mode.switchForCode);
  }

  it.each(['leave', 'sample'] as const)(
    'lrexos: 古い確かめ（%s）で押して確かめ直しになるときも、後に届いた URL の確かめを上書きしない（4B10-M01）',
    async (kind) => {
      const shell = await renderShell({ startIn: 'lrexos' });
      const made = makeLoss(shell, 'lrexos');
      if (kind === 'leave') {
        fireEvent.click(modeButton(t.mode.standard));
      } else {
        fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
      }
      const old = within(leaveDialog()!).getByRole('button', {
        name: kind === 'leave' ? t.mode.backToStandard : t.mode.switchAndOpen,
      });
      // 古い確かめで押すと、確かめ直しになる（確かめを出した後に、ファイルが変わった）。
      changeFiles(made, '/b.txt');
      const href = await codeHref();
      act(() => {
        setHash(href);
        old.click();
      });
      await settle();
      expect(pressedMode()).toEqual(['LrexOS']);
      expect(confirmText(leaveDialog()!)).toBe(codeText('lrexos'));
      fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.switchAndOpen }));
      await settle();
      expect(pressedMode()).toEqual([t.mode.standard]);
      expect(made.disposals).toBe(1);
      // URL のソースを開いた（標準モードのエディタに入る。4B11-m02）。
      await waitFor(() => expect(shell.standard.getSnapshot().source).toBe('NOP\n'));
    },
  );

  it.each(['cpm', 'lrexos'] as const)(
    '%s: 標準モードへ戻る確かめを「やめる」と、描き直す前の古い「標準モードへ戻る」で押しても戻らない（4B10-M02）',
    async (startIn) => {
      const shell = await renderShell({ startIn });
      const made = makeLoss(shell, startIn);
      fireEvent.click(modeButton(t.mode.standard));
      const back = within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard });
      const cancel = within(leaveDialog()!).getByRole('button', { name: t.mode.cancel });
      act(() => {
        cancel.click();
        back.click();
      });
      await settle();
      expect(pressedMode()).toEqual([SHOWN[startIn]]);
      expect(leaveDialog()).toBeNull();
      expect(made.disposals).toBe(0);
      // 確かめ直して押せば、戻る（新しい確かめの番号は、今のもの）。
      fireEvent.click(modeButton(t.mode.standard));
      fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard }));
      await settle();
      expect(pressedMode()).toEqual([t.mode.standard]);
      expect(made.disposals).toBe(1);
    },
  );

  it.each(['cpm', 'lrexos'] as const)(
    '%s: サンプルの確かめを「やめる」と、描き直す前の古い確かめで押しても開かない（4B10-M02）',
    async (startIn) => {
      const shell = await renderShell({ startIn });
      const made = (startIn === 'cpm' ? shell.cpm : shell.lrexos).made[0]!;
      fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
      const open = within(leaveDialog()!).getByRole('button', { name: t.mode.switchAndOpen });
      const cancel = within(leaveDialog()!).getByRole('button', { name: t.mode.cancel });
      act(() => {
        cancel.click();
        open.click();
      });
      await settle();
      expect(pressedMode()).toEqual([SHOWN[startIn]]);
      expect(leaveDialog()).toBeNull();
      expect(made.disposals).toBe(0);
    },
  );

  it.each(['cpm', 'lrexos'] as const)(
    '%s: URL のソースが消えた後に、描き直す前の古い URL の確かめで押しても戻らない（4B10-M02）',
    async (startIn) => {
      const shell = await renderShell({ startIn });
      const made = (startIn === 'cpm' ? shell.cpm : shell.lrexos).made[0]!;
      const href = await codeHref();
      act(() => setHash(href));
      await settle();
      const open = within(leaveDialog()!).getByRole('button', { name: t.mode.switchAndOpen });
      act(() => {
        setHash('/');
        open.click();
      });
      await settle();
      expect(pressedMode()).toEqual([SHOWN[startIn]]);
      expect(leaveDialog()).toBeNull();
      expect(made.disposals).toBe(0);
    },
  );

  it.each(['cpm', 'lrexos'] as const)(
    '%s: 古い確かめの「やめる」は、後に届いた URL の確かめを閉じず、その番号も古くしない（4B10-M02）',
    async (startIn) => {
      const shell = await renderShell({ startIn });
      const made = makeLoss(shell, startIn);
      fireEvent.click(modeButton(t.mode.standard));
      const cancel = within(leaveDialog()!).getByRole('button', { name: t.mode.cancel });
      const href = await codeHref();
      act(() => {
        setHash(href);
        cancel.click();
      });
      await settle();
      expect(confirmText(leaveDialog()!)).toBe(codeText(startIn));
      fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.switchAndOpen }));
      await settle();
      expect(pressedMode()).toEqual([t.mode.standard]);
      expect(made.disposals).toBe(1);
      // URL のソースを開いた（標準モードのエディタに入る。4B11-m02）。
      await waitFor(() => expect(shell.standard.getSnapshot().source).toBe('NOP\n'));
    },
  );

  it.each(['leave', 'sample', 'code'] as const)(
    'lrexos: 確かめ直した後に、描き直す前の古い「やめる」が届くと、確かめ直した確かめも閉じる（%s。4B11-M01）',
    async (kind) => {
      const shell = await renderShell({ startIn: 'lrexos' });
      const made = makeLoss(shell, 'lrexos');
      if (kind === 'leave') {
        fireEvent.click(modeButton(t.mode.standard));
      } else if (kind === 'sample') {
        fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
      } else {
        const href = await codeHref();
        act(() => setHash(href));
        await settle();
      }
      const dialog = leaveDialog()!;
      const press = within(dialog).getByRole('button', {
        name: kind === 'leave' ? t.mode.backToStandard : t.mode.switchAndOpen,
      });
      const cancel = within(dialog).getByRole('button', { name: t.mode.cancel });
      // 押すと、確かめ直しになる（確かめを出した後に、ファイルが変わった）。同じ要求なので、番号は同じ。
      changeFiles(made, '/b.txt');
      act(() => {
        press.click();
        cancel.click();
      });
      await settle();
      // 「やめる」が番号を古くしたので、確かめ直した確かめも閉じる（押しても戻れない帯を残さない）。
      expect(leaveDialog()).toBeNull();
      expect(pressedMode()).toEqual(['LrexOS']);
      expect(made.disposals).toBe(0);
      // 新しく確かめを出して押せば、戻る（新しい確かめの番号は、今のもの）。
      fireEvent.click(modeButton(t.mode.standard));
      fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard }));
      await settle();
      expect(pressedMode()).toEqual([t.mode.standard]);
      expect(made.disposals).toBe(1);
    },
  );
});

describe('子の画面の確かめと、親の要求（LrexOS の画面）', () => {
  it('確かめの間に、URL のソースが届くと、切り替えの確かめをやめて候補を捨て、URL の確かめを出す', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    changeFiles(shell.lrexos.made[0]!);
    await select('CP/M');
    expect(switchBand()).not.toBeNull();
    const encoded = await encodeSharedSource('NOP\n');
    if (!encoded.ok) {
      throw new Error(encoded.reason);
    }
    act(() => {
      window.history.replaceState(null, '', `/#code=${encoded.code}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await settle();
    expect(switchBand()).toBeNull();
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(confirmText(leaveDialog()!)).toBe(t.mode.withFilesLoss(t.mode.switchForCode));
    fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.switchAndOpen }));
    await settle();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
  });

  it('標準モードへ戻る確かめの間に、CP/M を選ぶと、確かめは閉じる', async () => {
    const shell = await renderShell({ startIn: 'lrexos', hold: true });
    changeFiles(shell.lrexos.made[0]!);
    fireEvent.click(modeButton(t.mode.standard));
    expect(confirmText(leaveDialog()!)).toBe(t.mode.leaveUnexported);
    fireEvent.click(modeButton('CP/M'));
    await settle();
    expect(leaveDialog()).toBeNull();
    expect(loadingText()).toBe(t.mode.loading);
  });
});

describe('古い要求と、外すとき', () => {
  it('やめた回の読み込みが、新しい回より後に終わっても、新しい回の切り替えに使わない（捨てる）', async () => {
    const shell = await renderShell({ startIn: 'cpm', hold: true });
    fireEvent.click(modeButton('LrexOS'));
    fireEvent.click(editorBack());
    await settle();
    expect(pressedMode()).toEqual([t.mode.standard]);
    // 標準モードから、もう一度 LrexOS を選ぶ（2 回目の読み込み）。1 回目の読み込みが、先に終わる。
    fireEvent.click(modeButton('LrexOS'));
    expect(loadingText()).toBe(t.mode.loadingLrexos);
    await shell.lrexos.finish();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(loadingText()).toBe(t.mode.loadingLrexos);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    await shell.lrexos.finish();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1, 0]);
    expect(shell.standardReset).toHaveBeenCalledTimes(1);
  });

  it('やめた回の読み込みが、新しい回より後に失敗しても、新しい回の読み込み中を消さない', async () => {
    const shell = await renderShell({ startIn: 'cpm', hold: true });
    fireEvent.click(modeButton('LrexOS'));
    fireEvent.click(editorBack());
    await settle();
    fireEvent.click(modeButton('LrexOS'));
    await shell.lrexos.fail(new Error('old'));
    expect(loadingText()).toBe(t.mode.loadingLrexos);
    expect(modeNotice()).toBeNull();
    await shell.lrexos.finish();
    expect(pressedMode()).toEqual(['LrexOS']);
  });

  it('読み込みの途中に外すと、後から読み終わったものは捨てる（標準は捨てない）', async () => {
    const shell = await renderShell({ hold: true });
    fireEvent.click(modeButton('LrexOS'));
    shell.unmount();
    await settle();
    await shell.lrexos.finish();
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.standardDispose).not.toHaveBeenCalled();
  });

  it('読み終わった直後（続きの処理より前）に外しても、切り替えず（標準を Reset しない）、読み終わったものを捨てる', async () => {
    const shell = await renderShell({ hold: true });
    fireEvent.click(modeButton('LrexOS'));
    shell.lrexos.resolveNow();
    shell.unmount();
    await settle();
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.standardReset).not.toHaveBeenCalled();
    expect(shell.standardDispose).not.toHaveBeenCalled();
  });

  it('確かめの間に外すと、表示中の Workbench と候補を、どちらも 1 回だけ捨てる', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    changeFiles(shell.lrexos.made[0]!);
    await select('CP/M');
    shell.unmount();
    await settle();
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.cpm.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.standardDispose).not.toHaveBeenCalled();
  });

  it('lrexos モードを出しているときに外すと、1 回だけ捨てる（StrictMode のつなぎ直しでは捨てない）', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    await settle();
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([0]);
    shell.unmount();
    await settle();
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
  });

  it('読めなかった回でも、やめた回の失敗は知らせない（理由は report へ）', async () => {
    const shell = await renderShell({ startIn: 'cpm', hold: true });
    fireEvent.click(modeButton('LrexOS'));
    fireEvent.click(editorBack());
    await settle();
    const failure = new Error('late');
    await shell.lrexos.fail(failure);
    expect(modeNotice()).toBeNull();
    expect(shell.reported).toEqual([failure]);
  });
});

describe('URL で lrexos モードから始める（4B2-M07）', () => {
  it('入れ物の Workbench で始め、つないだ後に入れ物を空にする。モードを出ると、1 回だけ捨てる', async () => {
    const shell = await renderShell({ startIn: 'lrexos' });
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(shell.container.workbench).toBeUndefined();
    expect(shell.lrexos.calls()).toBe(0);
    fireEvent.click(modeButton(t.mode.standard));
    await settle();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.lrexos.made.map(({ disposals }) => disposals)).toEqual([1]);
    expect(shell.container.workbench).toBeUndefined();
  });

  it('入れ物が空なら、標準モードで始める', async () => {
    const shell = await renderShell();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.container).toEqual({ workbench: undefined });
  });
});

describe('読み込めなかった知らせ（行き先と今のモードの 4 つの組。4B2-m04）', () => {
  it.each([
    [undefined, 'CP/M', 'cpmLoadFailed', t.mode.standard],
    [undefined, 'LrexOS', 'lrexosLoadFailed', t.mode.standard],
    ['cpm', 'LrexOS', 'lrexosLoadFailedStayCpm', 'CP/M'],
    ['lrexos', 'CP/M', 'cpmLoadFailedStayLrexos', 'LrexOS'],
  ] as const)('%s から %s: %s。今のモードのまま', async (startIn, target, kind, stay) => {
    const shell = await renderShell({ startIn, hold: true });
    fireEvent.click(modeButton(target));
    const failure = new Error('offline');
    await (target === 'CP/M' ? shell.cpm : shell.lrexos).fail(failure);
    expect(pressedMode()).toEqual([stay]);
    expect(disabledButtons()).toEqual([false, false, false]);
    expect(loadingText()).toBe('');
    const notice = modeNotice()!;
    expect(notice.getAttribute('data-mode-notice')).toBe(kind);
    expect(notice.textContent).toContain(t.mode.notices[kind]);
    expect(notice.querySelector('p')?.getAttribute('class')).toContain('text-error');
    expect(shell.reported).toEqual([failure]);
    // 閉じられる。
    fireEvent.click(within(notice).getByRole('button', { name: t.mode.dismiss }));
    expect(modeNotice()).toBeNull();
  });

  it('LrexOS の 2 つの文は、部品を読めないときにも、履歴を確保できないときにも合う（接続のことを書かない）。CP/M の文は今のまま（S4b-5 (a)。4B18）', () => {
    expect(MESSAGES.ja.mode.notices.lrexosLoadFailed).toBe(
      'LrexOS モードを開始できませんでした。標準モードのままです。もう一度選んでください。',
    );
    expect(MESSAGES.ja.mode.notices.lrexosLoadFailedStayCpm).toBe(
      'LrexOS モードを開始できませんでした。CP/M モードのままです。もう一度選んでください。',
    );
    expect(MESSAGES.en.mode.notices.lrexosLoadFailed).toBe(
      'Could not start LrexOS mode. Still in Standard mode. Choose LrexOS again.',
    );
    expect(MESSAGES.en.mode.notices.lrexosLoadFailedStayCpm).toBe(
      'Could not start LrexOS mode. Still in CP/M mode. Choose LrexOS again.',
    );
    expect(MESSAGES.ja.mode.notices.cpmLoadFailed).toBe(
      'CP/M モードの部品を読み込めませんでした。標準モードのままです。接続を確かめて、もう一度選んでください。',
    );
    expect(MESSAGES.en.mode.notices.cpmLoadFailed).toBe(
      'Could not load the CP/M mode files. Still in Standard mode. Check your connection and choose it again.',
    );
    expect(MESSAGES.ja.mode.notices.cpmLoadFailedStayLrexos).toBe(
      'CP/M モードの部品を読み込めませんでした。LrexOS モードのままです。接続を確かめて、もう一度選んでください。',
    );
    expect(MESSAGES.en.mode.notices.cpmLoadFailedStayLrexos).toBe(
      'Could not load the CP/M mode files. Still in LrexOS mode. Check your connection and choose it again.',
    );
  });

  it('次に選び直すと、知らせを消す', async () => {
    const shell = await renderShell({ hold: true });
    fireEvent.click(modeButton('LrexOS'));
    await shell.lrexos.fail(new Error('offline'));
    expect(modeNotice()).not.toBeNull();
    fireEvent.click(modeButton('LrexOS'));
    expect(modeNotice()).toBeNull();
    await shell.lrexos.finish();
    expect(pressedMode()).toEqual(['LrexOS']);
  });

  it.each([
    ['cpm', 'LrexOS', 'lrexosLoadFailedStayCpm'],
    ['lrexos', 'CP/M', 'cpmLoadFailedStayLrexos'],
  ] as const)('%s から %s が読めず、知らせを閉じずに標準モードへ戻ると、知らせを消す（4B9-M02）', async (startIn, target, kind) => {
    const shell = await renderShell({ startIn, hold: true });
    fireEvent.click(modeButton(target));
    await (target === 'CP/M' ? shell.cpm : shell.lrexos).fail(new Error('offline'));
    expect(modeNotice()?.getAttribute('data-mode-notice')).toBe(kind);
    fireEvent.click(modeButton(t.mode.standard));
    await settle();
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(modeNotice()).toBeNull();
  });

  it('標準モードへ戻る確かめを「やめる」ときは、知らせを消さない（今のモードのまま）', async () => {
    const shell = await renderShell({ startIn: 'lrexos', hold: true });
    changeFiles(shell.lrexos.made[0]!);
    fireEvent.click(modeButton('CP/M'));
    await shell.cpm.fail(new Error('offline'));
    fireEvent.click(modeButton(t.mode.standard));
    fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.cancel }));
    await settle();
    expect(leaveDialog()).toBeNull();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(modeNotice()?.getAttribute('data-mode-notice')).toBe('cpmLoadFailedStayLrexos');
  });

  it('loadLrexos が無ければ、読めないときと同じ（lrexosLoadFailed。理由は report へ）', async () => {
    const shell = await renderShell({ noLrexosLoader: true });
    await select('LrexOS');
    await waitFor(() => expect(modeNotice()?.getAttribute('data-mode-notice')).toBe('lrexosLoadFailed'));
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(shell.reported).toHaveLength(1);
  });
});

describe('履歴の確保に失敗したとき（S4b-8。4B17-M05）', () => {
  it('lrexos モードの Workbench を作れない（履歴の配列の確保が RangeError）と、読めないときと同じ。標準モードのまま、選び直すと入れる', async () => {
    const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect((await standard.loadSource(LED.source)).status).toBe('loaded');
    const standardReset = vi.spyOn(standard, 'reset');
    const standardDispose = vi.spyOn(standard, 'dispose');
    let failing = true;
    let built = 0;
    // 本物の loadLrexos と同じく async（構築の例外は、断られた Promise になる）。
    const loadLrexos = async (): Promise<Workbench> => {
      await Promise.resolve();
      const workbench = failing ? withFailedAllocation(() => lrexosBench().workbench) : lrexosBench().workbench;
      built += 1;
      return workbench;
    };
    const reported: unknown[] = [];
    render(
      <StrictMode>
        <ModeShell
          standard={standard}
          initialLang="ja"
          loadCpm={() => Promise.reject(new Error('not used'))}
          loadLrexos={loadLrexos}
          initialLrexos={{ workbench: undefined }}
          report={(error) => reported.push(error)}
        />
      </StrictMode>,
    );
    fireEvent.click(modeButton('LrexOS'));
    await waitFor(() => expect(modeNotice()?.getAttribute('data-mode-notice')).toBe('lrexosLoadFailed'));
    expect(built).toBe(0);
    expect(pressedMode()).toEqual([t.mode.standard]);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toBeInstanceOf(RangeError);
    expect(String(reported[0])).toContain('Array buffer allocation failed');
    // 標準モードの Workbench は、Reset も捨てもしない（載せたプログラムが、そのまま残る）。
    expect(standardReset).not.toHaveBeenCalled();
    expect(standardDispose).not.toHaveBeenCalled();
    expect(standard.getSnapshot().mode).toBe('standard');
    // 確保できるようになれば、選び直して入れる。
    failing = false;
    fireEvent.click(modeButton('LrexOS'));
    await waitFor(() => expect(pressedMode()).toEqual(['LrexOS']));
    expect(built).toBe(1);
    expect(modeNotice()).toBeNull();
  });
});

describe('確かめた後の、ゲストの書き込み（本物の LrexOS。S4b-5 (a)。4B9-M03）', () => {
  const PROMPT = 'lrex:/$ ';
  /** プロンプトを待つフレームの上限（4 MHz で 6 秒ほど。tests/ui/model/workbench-lrexos-os.test.ts と同じ）。 */
  const MAX_FRAMES = 400;

  it('切り替えの帯を出した後に、実行中のゲストがファイルを書くと、押した時に確かめ直す（候補・出発元・標準のボードは、そのまま）', async () => {
    const clock = new FakeClock();
    const real = new Workbench({ clock, assembler: createAsm80Adapter(), lrexos: buildLrexosKit(LREXOS_PARTS) });
    const realDispose = vi.spyOn(real, 'dispose');
    const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const standardReset = vi.spyOn(standard, 'reset');
    const cpm = loader('cpm', false);
    render(
      <StrictMode>
        <ModeShell
          standard={standard}
          initialLang="ja"
          loadCpm={cpm.load}
          initialLrexos={{ workbench: real }}
          report={() => undefined}
        />
      </StrictMode>,
    );
    const prompts = (): number => real.getSnapshot().terminal.lines.join('\n').split(PROMPT).length - 1;
    const atPrompt = (): boolean => real.getSnapshot().terminal.lines.at(-1)?.trimEnd() === PROMPT.trimEnd();
    /** プロンプトの数が `count` を超え、最後の行がプロンプトになるまで、フレームを進める。 */
    const untilPrompt = (count: number): void => {
      act(() => {
        for (let frame = 0; frame < MAX_FRAMES && !(prompts() > count && atPrompt()); frame++) {
          clock.frame();
        }
      });
      expect([prompts() > count, atPrompt()]).toEqual([true, true]);
    };
    act(() => real.run());
    untilPrompt(0);
    act(() => real.typeText('echo a > /home/a.txt\r'));
    untilPrompt(1);
    expect(real.getSnapshot().files?.changes).toBe('changed');
    await select('CP/M');
    expect(confirmText(switchDialog())).toBe(t.mode.withPauseFirst(t.mode.switchLossFiles('CP/M')));
    const seen = real.getSnapshot().files?.revision;

    // 帯を出した後に、ゲストが書く（アップロードではない。フレームの終わりの写しで、revision が進む）。
    act(() => real.typeText('echo b > /home/b.txt\r'));
    untilPrompt(2);
    expect(real.getSnapshot().files?.revision).not.toBe(seen);
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
    await settle();
    expect(pressedMode()).toEqual(['LrexOS']);
    expect(confirmText(switchDialog())).toBe(t.mode.withPauseFirst(t.mode.switchLossChangedSince('CP/M')));
    expect(cpm.made.map(({ disposals }) => disposals)).toEqual([0]);
    expect(realDispose).not.toHaveBeenCalled();
    expect(standardReset).not.toHaveBeenCalled();

    // プロンプトで待つ間は、書き込みが無い。次に押すと、確定する。
    act(() => clock.frame());
    fireEvent.click(within(switchDialog()).getByRole('button', { name: t.mode.switchConfirm }));
    await settle();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(realDispose).toHaveBeenCalledTimes(1);
    expect(standardReset).toHaveBeenCalledTimes(1);
    expect(cpm.made.map(({ disposals }) => disposals)).toEqual([0]);
  });
});
