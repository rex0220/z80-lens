import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { encodeSharedSource } from '../../../src/share';
import { ModeShell } from '../../../src/ui/ModeShell';
import type { StandardStartup } from '../../../src/ui/ModeShell';
import { MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import type { CpmStartFile } from '../../../src/ui/model/workbench';
import type { ModeNoticeKind } from '../../../src/ui/url-mode';
import { FakeClock } from '../../helpers/fake-clock';

// ボードのモードの切り替え（docs/architecture.md S3b-8）。本物の Workbench・本物の OS のイメージ・偽の時計で、
// 標準モードの画面（App）と CP/M モードの画面（CpmApp）の入れ替わりを確かめる。

const KIT = buildCpmKit(CPM_PARTS);
const LED = PRESET_PROGRAMS.find(({ id }) => id === 'led-counter')!;
const STAR = PRESET_PROGRAMS.find(({ id }) => id === 'star-catch')!;

/** 利用者が書いたソース（どのサンプルとも違う。失われると困る）。 */
const EDITED = `; My program
        ORG  0x0000
LOOP:   INC  A
        JR   LOOP
`;

const SHARED = `; Shared program
        ORG  0x0000
        LD   A,0x2A
        HALT
`;

/** コマンドが終わるまで待つフレームの数（4 MHz で 1 秒ほど）。 */
const SETTLE_FRAMES = 60;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.lang = '';
  window.history.replaceState(null, '', '/');
});

interface Made {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
  disposed: boolean;
  /** `dispose` が呼ばれた回数。 */
  disposals: number;
}

interface Loader {
  /** `loadCpm` として渡す関数。 */
  readonly load: (files?: readonly CpmStartFile[]) => Promise<Workbench>;
  /** `load` に渡された、足して始めるファイル（呼ばれた順。渡されなければ undefined）。 */
  readonly files: (readonly CpmStartFile[] | undefined)[];
  /** 作った CP/M モードの Workbench（作った順）。 */
  readonly made: Made[];
  /** `load` が呼ばれた回数。 */
  calls(): number;
  /** 待たせているときに、いちばん古い呼び出しを終わらせる。 */
  finish(): Promise<void>;
  fail(error: unknown): Promise<void>;
  /** 待たせているときに、いちばん新しい呼び出しを終わらせる（終わる順を、始めた順と逆にする）。 */
  finishLatest(): Promise<void>;
  failLatest(error: unknown): Promise<void>;
}

/** CP/M モードの Workbench を作る関数。`hold` なら、`finish`・`fail` を呼ぶまで待たせる。 */
function loader(hold = false): Loader {
  const made: Made[] = [];
  const files: (readonly CpmStartFile[] | undefined)[] = [];
  const waiting: { resolve(workbench: Workbench): void; reject(error: unknown): void; create(): Workbench }[] = [];
  let calls = 0;
  const create = (cpmFiles?: readonly CpmStartFile[]): Workbench => {
    const clock = new FakeClock();
    const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT, cpmFiles });
    const entry: Made = { workbench, clock, disposed: false, disposals: 0 };
    const dispose = workbench.dispose.bind(workbench);
    workbench.dispose = () => {
      entry.disposed = true;
      entry.disposals += 1;
      dispose();
    };
    made.push(entry);
    return workbench;
  };
  const settle = async (): Promise<void> => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  return {
    load: (cpmFiles) => {
      calls += 1;
      files.push(cpmFiles);
      if (!hold) {
        return Promise.resolve(create(cpmFiles));
      }
      return new Promise<Workbench>((resolve, reject) =>
        waiting.push({ resolve, reject, create: () => create(cpmFiles) }),
      );
    },
    made,
    files,
    calls: () => calls,
    finish: async () => {
      const next = waiting.shift();
      next?.resolve(next.create());
      await settle();
    },
    fail: async (error) => {
      waiting.shift()?.reject(error);
      await settle();
    },
    finishLatest: async () => {
      const next = waiting.pop();
      next?.resolve(next.create());
      await settle();
    },
    failLatest: async (error) => {
      waiting.pop()?.reject(error);
      await settle();
    },
  };
}

interface Shell {
  readonly standard: Workbench;
  readonly clock: FakeClock;
  readonly cpm: Loader;
  readonly reported: unknown[];
  unmount(): void;
}

interface ShellOptions {
  readonly source?: string;
  readonly lang?: Lang;
  readonly hold?: boolean;
  readonly startup?: StandardStartup;
  readonly startInCpm?: boolean;
  readonly notice?: ModeNoticeKind;
  /** 描いた直後（StrictMode のつなぎ直しの確かめが、まだ走っていないうち）に、画面を外す。 */
  readonly unmountAtOnce?: boolean;
}

async function renderShell(options: ShellOptions = {}): Promise<Shell> {
  const clock = new FakeClock();
  const standard = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await standard.loadSource(options.source ?? LED.source)).status).toBe('loaded');
  const cpm = loader(options.hold);
  const reported: unknown[] = [];
  const initialCpm = options.startInCpm === true ? await cpm.load() : undefined;
  const { unmount } = render(
    <StrictMode>
      <ModeShell
        standard={standard}
        initialLang={options.lang ?? 'ja'}
        startup={options.startup}
        loadCpm={cpm.load}
        initialCpm={initialCpm}
        initialModeNotice={options.notice}
        report={(error) => reported.push(error)}
      />
    </StrictMode>,
  );
  if (options.unmountAtOnce === true) {
    unmount();
  }
  return { standard, clock, cpm, reported, unmount };
}

function modeGroup(): HTMLElement {
  return screen.getByRole('group', { name: /^(ボードのモード|Board mode)$/ });
}

function modeButton(name: string): HTMLButtonElement {
  return within(modeGroup()).getByRole('button', { name }) as HTMLButtonElement;
}

/** 押されている（今のモードの）ボタンの表示。 */
function pressedMode(): string[] {
  return within(modeGroup())
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent ?? '');
}

function loadingText(): string {
  return document.querySelector('[aria-live="polite"][class*="text-muted"]')?.textContent ?? '';
}

function panelTitles(): string[] {
  return screen.getAllByRole('region').map((region) => region.getAttribute('aria-label') ?? '');
}

function terminalText(): string {
  return Array.from(document.querySelectorAll('[data-terminal-line]'), (line) => line.textContent ?? '')
    .join('\n')
    .trimEnd();
}

function modeNotice(): HTMLElement | null {
  return screen.queryByRole('alert', { name: /^(モードについての知らせ|Mode notice)$/ });
}

function switchConfirm(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: /標準モードへ切り替える前の確認|Confirm switching to Standard mode/ });
}

function sampleConfirm(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: 'サンプルの読み込みの確認' });
}

function sampleSelect(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: /^(サンプル|Sample)$/ }) as HTMLSelectElement;
}

function dropNotice(): HTMLElement | null {
  return screen.queryByRole('alert', { name: /ファイルのドロップについての知らせ|File drop notice/ });
}

/** CP/M のボタンを押して、読み終わるのを待つ。 */
async function enterCpm(): Promise<void> {
  fireEvent.click(modeButton('CP/M'));
  await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
}

function changeHash(hash: string): void {
  act(() => {
    window.history.replaceState(null, '', `/${hash}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

async function codeOf(source: string): Promise<string> {
  const result = await encodeSharedSource(source);
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return result.code;
}

const STANDARD_PANELS = ['命令の解説', 'ソース', '逆アセンブル', 'フラグ', 'レジスタ', 'UART ターミナル', 'LED', 'DIP スイッチ', '7 セグメント LED', '画面とキー', 'メモリ', 'スタック'];
const CPM_PANELS = ['命令の解説', 'ソース', '逆アセンブル', 'フラグ', 'レジスタ', 'UART ターミナル', 'LED', 'DIP スイッチ', '7 セグメント LED', 'ディスク', 'ドライブ A:', 'ドライブ B:', 'メモリ', 'スタック'];

describe('始めの画面', () => {
  it('標準モード。切り替えは「標準」が押されていて、「標準」「CP/M」「LrexOS」の順', async () => {
    const { cpm } = await renderShell();
    expect(within(modeGroup()).getAllByRole('button').map((button) => button.textContent)).toEqual(['標準', 'CP/M', 'LrexOS']);
    expect(pressedMode()).toEqual(['標準']);
    expect(modeButton('標準').disabled).toBe(false);
    expect(modeButton('CP/M').disabled).toBe(false);
    expect(loadingText()).toBe('');
    expect(panelTitles()).toEqual(STANDARD_PANELS);
    expect(screen.getByRole('button', { name: 'Assemble' })).toBeDefined();
    expect(modeNotice()).toBeNull();
    // 部品は、選ぶまで読まない。
    expect(cpm.calls()).toBe(0);
  });

  it('切り替えのボタンには、モードの説明のツールチップ', async () => {
    await renderShell();
    expect(modeButton('標準').title).toContain('標準モード');
    expect(modeButton('標準').title).toContain('ROM');
    expect(modeButton('CP/M').title).toContain('CP/M モード');
    expect(modeButton('CP/M').title).toContain('Z80 Lens DOS');
    // OS は、ディスクからではなく、メモリに置いて始める。「ディスクから動く」とは言わない。
    expect(modeButton('CP/M').title).toBe('CP/M モード（64 KB すべてが RAM。Z80 Lens DOS と、2 台の仮想ディスクドライブ）');
  });

  it('ツールチップの英語', async () => {
    await renderShell({ lang: 'en' });
    expect(modeButton('Standard').title).toBe('Standard mode (16 KB ROM and 48 KB RAM, with the editor and the samples)');
    expect(modeButton('CP/M').title).toBe('CP/M mode (all 64 KB is RAM; Z80 Lens DOS with two virtual disk drives)');
  });

  it('図の番地の範囲は、標準モードのもの（ROM と RAM）', async () => {
    await renderShell();
    fireEvent.click(screen.getByRole('button', { name: /^Step$/ }));
    const explain = screen.getByRole('region', { name: '命令の解説' });
    fireEvent.click(within(explain).getByRole('button', { name: /データの流れの図/ }));
    expect(explain.textContent).toContain('0x0000–0x3FFF');
    expect(explain.textContent).toContain('0x4000–0xFFFF');
  });

  it('今のモードのボタンを押しても、何も起きない', async () => {
    const { cpm } = await renderShell();
    fireEvent.click(modeButton('標準'));
    expect(cpm.calls()).toBe(0);
    expect(pressedMode()).toEqual(['標準']);
  });
});

describe('CP/M モードへ入る', () => {
  it('読んでいる間は「読み込み中」を出し、ボタンを止める。読めたら切り替える', async () => {
    const { cpm } = await renderShell({ hold: true });
    fireEvent.click(modeButton('CP/M'));
    expect(loadingText()).toBe('CP/M モードを読み込み中…');
    expect(modeButton('標準').disabled).toBe(true);
    expect(modeButton('CP/M').disabled).toBe(true);
    // まだ標準モード。
    expect(pressedMode()).toEqual(['標準']);
    expect(panelTitles()).toEqual(STANDARD_PANELS);
    await cpm.finish();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(loadingText()).toBe('');
    expect(modeButton('標準').disabled).toBe(false);
    expect(cpm.calls()).toBe(1);
  });

  it('読んでいる間に続けて押しても、読むのは 1 回（止めたボタンは、押しても効かない）', async () => {
    const { cpm } = await renderShell({ hold: true });
    const button = modeButton('CP/M');
    fireEvent.click(button);
    act(() => {
      button.click();
    });
    expect(cpm.calls()).toBe(1);
    await cpm.finish();
    expect(cpm.made).toHaveLength(1);
    expect(pressedMode()).toEqual(['CP/M']);
  });

  it('CP/M モードの画面: エディタ・Assemble・共有・Intel HEX・画面とキーは無く、案内がある', async () => {
    await renderShell();
    await enterCpm();
    expect(panelTitles()).toEqual(CPM_PANELS);
    expect(screen.queryByRole('button', { name: 'Assemble' })).toBeNull();
    expect(screen.queryByRole('button', { name: /URL をコピー/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Intel HEX/ })).toBeNull();
    expect(document.querySelector('.cm-editor')).toBeNull();
    const note = screen.getByRole('region', { name: 'ソース' });
    expect(note.textContent).toContain('CP/M モードでは、エディタは使えません。');
    expect(within(note).getByRole('button', { name: '標準モードへ戻る' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 1, name: 'Z80 Lens' })).toBeDefined();
  });

  it('ボードは、OS を置いて止まっている（4 MHz）。Run で、ターミナルにプロンプトが出る', async () => {
    const { cpm } = await renderShell();
    await enterCpm();
    const { workbench, clock } = cpm.made[0]!;
    expect(workbench.getSnapshot()).toMatchObject({ mode: 'cpm', running: false, speedId: '4mhz' });
    expect(workbench.getSnapshot().cpu.PC).toBe(0xD003);
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => clock.frames(SETTLE_FRAMES));
    expect(terminalText()).toContain('Z80 Lens DOS (CP/M 2.2 compatible subset)');
    expect(terminalText()).toMatch(/\nA>$/);
  });

  it('メモリのパネルと図は、全部 RAM として出す（ROM は無い）', async () => {
    await renderShell();
    await enterCpm();
    const memory = screen.getByRole('region', { name: 'メモリ' });
    expect(within(memory).getByRole('button', { name: 'RAM 0000' })).toBeDefined();
    expect(within(memory).queryByRole('button', { name: /^ROM/ })).toBeNull();
    // 1 命令進めて図を開くと、RAM の箱に、ボードの形の範囲が出る。
    fireEvent.click(screen.getByRole('button', { name: /^Step$/ }));
    const explain = screen.getByRole('region', { name: '命令の解説' });
    fireEvent.click(within(explain).getByRole('button', { name: /データの流れの図/ }));
    expect(explain.textContent).toContain('0x0000–0xFFFF');
    expect(explain.textContent).not.toContain('0x4000–0xFFFF');
  });

  it('解説と図は、番地の領域をボードの形から出す（ページ 0 への書き込みは、RAM）', async () => {
    // OS は、起動してすぐにページ 0 を書く。そこまでの命令の数を、別のボードで数える。
    const probe = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: KIT });
    let steps = 1;
    while (!probe.board.step().memoryWrites.some(({ address }) => address < 0x0100)) {
      steps += 1;
    }
    const { cpm } = await renderShell();
    await enterCpm();
    const { workbench } = cpm.made[0]!;
    for (let step = 1; step < steps; step++) {
      workbench.board.step();
    }
    fireEvent.click(screen.getByRole('button', { name: /^Step$/ }));
    expect(workbench.getSnapshot().lastStep?.memoryWrites.some(({ address }) => address < 0x0100)).toBe(true);
    const explain = screen.getByRole('region', { name: '命令の解説' });
    fireEvent.click(within(explain).getByRole('button', { name: /データの流れの図/ }));
    const state = (box: string) => explain.querySelector(`[data-box="${box}"]`)?.getAttribute('data-state');
    expect(state('rom')).toBe('idle');
    expect(state('ram')).not.toBe('idle');
    expect(state('ram')).toBeDefined();
  });

  it('標準モードのボードを Reset する（実行を止め、履歴を消す）。ソース・ブレークポイント・メモリは残る', async () => {
    const { standard, clock } = await renderShell({ source: EDITED });
    standard.step();
    standard.step();
    standard.step();
    act(() => {
      standard.run();
      clock.frames(3);
    });
    expect(standard.getSnapshot().running).toBe(true);
    expect(standard.getSnapshot().history.length).toBeGreaterThan(3);
    act(() => standard.toggleBreakpoint(0x0001));
    await enterCpm();
    const snapshot = standard.getSnapshot();
    expect(snapshot.running).toBe(false);
    expect(snapshot.cpu.PC).toBe(0x0000);
    expect(snapshot.history.length).toBe(0);
    expect(snapshot.source).toBe(EDITED);
    expect(Array.from(snapshot.breakpoints)).toEqual([0x0001]);
    expect(standard.board.memory.peek(0x0000)).toBe(0x3C);
    // 止めた標準モードのボードは、もうフレームを待っていない。
    expect(clock.pendingCount).toBe(0);
  });

  it('URL も、ブラウザの覚えも変えない', async () => {
    window.history.replaceState(null, '', '/?lang=ja');
    await renderShell();
    await enterCpm();
    expect(window.location.search).toBe('?lang=ja');
    expect(window.location.hash).toBe('');
    expect(localStorage.length).toBe(0);
    fireEvent.click(modeButton('標準'));
    expect(window.location.search).toBe('?lang=ja');
    expect(localStorage.length).toBe(0);
  });
});

describe('部品を読めなかったとき', () => {
  it('標準モードのまま、知らせを出す（理由は report へ）。標準モードのボードは変えない', async () => {
    const { standard, cpm, reported } = await renderShell({ hold: true, source: EDITED });
    standard.step();
    fireEvent.click(modeButton('CP/M'));
    const failure = new Error('offline');
    await cpm.fail(failure);
    expect(pressedMode()).toEqual(['標準']);
    expect(loadingText()).toBe('');
    expect(modeButton('CP/M').disabled).toBe(false);
    expect(modeNotice()?.textContent).toContain('CP/M モードの部品を読み込めませんでした。標準モードのままです。');
    expect(modeNotice()?.getAttribute('data-mode-notice')).toBe('cpmLoadFailed');
    expect(reported).toEqual([failure]);
    // Reset していない。
    expect(standard.getSnapshot().history.length).toBe(1);
    expect(panelTitles()).toEqual(STANDARD_PANELS);
  });

  it('知らせは閉じられる。もう一度選ぶと、知らせを消して読み直す', async () => {
    const { cpm } = await renderShell({ hold: true });
    fireEvent.click(modeButton('CP/M'));
    await cpm.fail(new Error('offline'));
    fireEvent.click(within(modeNotice()!).getByRole('button', { name: '閉じる' }));
    expect(modeNotice()).toBeNull();

    fireEvent.click(modeButton('CP/M'));
    await cpm.fail(new Error('offline'));
    expect(modeNotice()).not.toBeNull();
    fireEvent.click(modeButton('CP/M'));
    expect(modeNotice()).toBeNull();
    expect(loadingText()).toBe('CP/M モードを読み込み中…');
    await cpm.finish();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(cpm.calls()).toBe(3);
  });

  it('読んでいる間に画面を外したら、読み終わった Workbench は捨てる', async () => {
    const { standard, cpm, unmount } = await renderShell({ hold: true, source: EDITED });
    standard.step();
    fireEvent.click(modeButton('CP/M'));
    unmount();
    await cpm.finish();
    expect(cpm.made).toHaveLength(1);
    expect(cpm.made[0]!.disposed).toBe(true);
    // 標準モードのボードは、Reset しない。
    expect(standard.getSnapshot().history.length).toBe(1);
  });

  it('読んでいる間に画面を外して、読めなかったときも、理由は report へ', async () => {
    const { cpm, reported, unmount } = await renderShell({ hold: true });
    fireEvent.click(modeButton('CP/M'));
    unmount();
    const failure = new Error('offline');
    await cpm.fail(failure);
    expect(reported).toEqual([failure]);
  });
});

/** 今の処理の後に回した仕事（外した後の後始末）を、終わらせる。 */
async function settleMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('画面を外すとき', () => {
  it('CP/M モードを出していたら、その Workbench を捨てる（連続実行のフレームの予約を残さない）', async () => {
    const { cpm, standard, unmount } = await renderShell();
    const standardDisposed = vi.spyOn(standard, 'dispose');
    await enterCpm();
    const made = cpm.made[0]!;
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    expect(made.clock.pendingCount).toBe(1);
    expect(made.disposals).toBe(0);
    unmount();
    await settleMicrotasks();
    expect(made.disposals).toBe(1);
    expect(made.clock.pendingCount).toBe(0);
    // 標準モードの Workbench は、ここでは捨てない（作った側が持つ）。
    expect(standardDisposed).not.toHaveBeenCalled();
  });

  it('CP/M モードで始めた（initialCpm）ときも、捨てる。開発のときのつなぎ直し（StrictMode）では、捨てない', async () => {
    const { cpm, unmount } = await renderShell({ startInCpm: true });
    await settleMicrotasks();
    const made = cpm.made[0]!;
    expect(pressedMode()).toEqual(['CP/M']);
    expect(made.disposals).toBe(0);
    // つなぎ直した後も、動く。
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => made.clock.frames(SETTLE_FRAMES));
    expect(terminalText()).toContain('A>');
    expect(made.clock.pendingCount).toBe(1);
    unmount();
    await settleMicrotasks();
    expect(made.disposals).toBe(1);
    expect(made.clock.pendingCount).toBe(0);
  });

  it('描いた直後に外しても、捨てるのは 1 回（StrictMode のつなぎ直しの確かめと、外したときの確かめが、両方残る）', async () => {
    const { cpm } = await renderShell({ startInCpm: true, unmountAtOnce: true });
    await settleMicrotasks();
    expect(cpm.made[0]!.disposals).toBe(1);
    expect(cpm.made[0]!.clock.pendingCount).toBe(0);
  });

  it('標準モードを出していたら、何も捨てない', async () => {
    const { cpm, standard, unmount } = await renderShell();
    const standardDisposed = vi.spyOn(standard, 'dispose');
    unmount();
    await settleMicrotasks();
    expect(cpm.made).toEqual([]);
    expect(standardDisposed).not.toHaveBeenCalled();
  });

  it('標準モードへ戻った後に外しても、二度は捨てない', async () => {
    const { cpm, unmount } = await renderShell();
    await enterCpm();
    fireEvent.click(modeButton('標準'));
    expect(cpm.made[0]!.disposals).toBe(1);
    unmount();
    await settleMicrotasks();
    expect(cpm.made[0]!.disposals).toBe(1);
  });
});

describe('CP/M モードの履歴の検索', () => {
  it.each(['ja', 'en'] as const)('「ソースの行」では探せない。理由は、CP/M モードのもの（%s）', async (lang) => {
    const t = MESSAGES[lang];
    const { cpm } = await renderShell({ lang });
    await enterCpm();
    const { workbench } = cpm.made[0]!;
    act(() => {
      workbench.step();
      workbench.step();
      workbench.step();
    });
    const rest = document.querySelector<HTMLElement>('[data-control="rest"]');
    if (rest === null) {
      throw new Error('no rest part');
    }
    fireEvent.click(within(rest).getByRole('button', { name: t.historySearch.toggle }));
    const form = screen.getByRole('form', { name: t.historySearch.formLabel });
    fireEvent.change(within(form).getByRole('combobox', { name: t.historySearch.kind }), { target: { value: 'line' } });

    const line = within(form).getByRole<HTMLInputElement>('textbox', { name: t.historySearch.line });
    const backward = within(form).getByRole<HTMLButtonElement>('button', { name: t.historySearch.backward });
    const forward = within(form).getByRole<HTMLButtonElement>('button', { name: t.historySearch.forward });
    const reason = within(form).getByText(t.historySearch.draftErrors.lineNoSource);
    expect([line.disabled, backward.disabled, forward.disabled]).toEqual([true, true, true]);
    for (const element of [line, backward, forward]) {
      expect(element.getAttribute('aria-describedby')).toBe(reason.id);
    }
    // エディタも Assemble も Intel HEX の読み込みも無いモードで、その言葉を出さない。
    expect(reason.textContent).toContain('CP/M');
    expect(form.textContent).not.toMatch(/Assemble|Intel HEX/);

    // PC の番地では、探せる（OS の入口 0xD003 から始まる）。
    fireEvent.change(within(form).getByRole('combobox', { name: t.historySearch.kind }), { target: { value: 'pc' } });
    expect(within(form).queryByText(t.historySearch.draftErrors.lineNoSource)).toBeNull();
    expect(within(form).getByRole<HTMLButtonElement>('button', { name: t.historySearch.backward }).disabled).toBe(false);
  });
});

describe('標準モードへ戻る', () => {
  it.each([
    ['切り替えの「標準」', () => fireEvent.click(modeButton('標準'))],
    ['案内の「標準モードへ戻る」', () => fireEvent.click(screen.getByRole('button', { name: '標準モードへ戻る' }))],
  ])('%s: 標準モードの画面に戻り、書きかけのソースが残っている', async (_, leave) => {
    const { standard, cpm } = await renderShell({ source: EDITED });
    await enterCpm();
    leave();
    expect(pressedMode()).toEqual(['標準']);
    expect(panelTitles()).toEqual(STANDARD_PANELS);
    expect(standard.getSnapshot().source).toBe(EDITED);
    expect(document.querySelector('.cm-content')?.textContent).toContain('My program');
    expect(sampleConfirm()).toBeNull();
    expect(switchConfirm()).toBeNull();
    // CP/M モードの Workbench は捨てる。
    expect(cpm.made[0]!.disposed).toBe(true);
  });

  it('実行中の CP/M モードのボードは止まる（フレームを待たない）', async () => {
    const { cpm } = await renderShell();
    await enterCpm();
    const { clock } = cpm.made[0]!;
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    expect(clock.pendingCount).toBe(1);
    fireEvent.click(modeButton('標準'));
    expect(clock.pendingCount).toBe(0);
  });

  it('入るたびに、新しい Workbench を作る（前のディスクの変更は残らない）', async () => {
    const { cpm } = await renderShell();
    await enterCpm();
    const first = cpm.made[0]!;
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => first.clock.frames(SETTLE_FRAMES));
    act(() => {
      first.workbench.typeText('ERA README.TXT\r');
      first.clock.frames(SETTLE_FRAMES);
    });
    // ディスクに保存していない変更があるので、戻る前に確かめる（tests/ui/panels/disk-panel.test.tsx）。
    fireEvent.click(modeButton('標準'));
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '標準モードへ戻る' }));
    await enterCpm();
    expect(cpm.made).toHaveLength(2);
    const second = cpm.made[1]!;
    expect(second.workbench).not.toBe(first.workbench);
    expect(second.disposed).toBe(false);
    // ターミナルも、始めから。
    expect(terminalText()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => second.clock.frames(SETTLE_FRAMES));
    act(() => {
      second.workbench.typeText('DIR\r');
      second.clock.frames(SETTLE_FRAMES);
    });
    expect(terminalText()).toContain('README   TXT');
  });

  it('続けて 2 回戻ろうとしても、画面を作り直すのは 1 回', async () => {
    const { standard } = await renderShell({ source: EDITED });
    await enterCpm();
    const back = screen.getByRole('button', { name: '標準モードへ戻る' });
    const select = sampleSelect();
    fireEvent.change(select, { target: { value: LED.id } });
    const open = within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' });
    act(() => {
      back.click();
      // 描き直す前の「切り替えて開く」。もう標準モードなので、何もしない（サンプルを開かない）。
      open.click();
    });
    expect(pressedMode()).toEqual(['標準']);
    expect(standard.getSnapshot().source).toBe(EDITED);
    expect(sampleConfirm()).toBeNull();
  });
});

describe('ページで受け取るもの（# の後ろの変化・ファイルのドロップ）', () => {
  /** `window` に付いている受け取り手を、種類ごとに数える。 */
  function watchListeners(): { readonly live: (type: string) => number; readonly restore: () => void } {
    const live = new Map<string, Set<unknown>>();
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    window.addEventListener = ((type: string, listener: EventListener, options?: boolean) => {
      live.set(type, (live.get(type) ?? new Set()).add(listener));
      add(type, listener, options);
    }) as typeof window.addEventListener;
    window.removeEventListener = ((type: string, listener: EventListener, options?: boolean) => {
      live.get(type)?.delete(listener);
      remove(type, listener, options);
    }) as typeof window.removeEventListener;
    return {
      live: (type) => live.get(type)?.size ?? 0,
      restore: () => {
        window.addEventListener = add;
        window.removeEventListener = remove;
      },
    };
  }

  it('出している画面のものだけが付いている。画面を外したら、すべて外す', async () => {
    const listeners = watchListeners();
    try {
      const { unmount } = await renderShell();
      expect([listeners.live('hashchange'), listeners.live('drop')]).toEqual([1, 1]);
      await enterCpm();
      expect([listeners.live('hashchange'), listeners.live('drop')]).toEqual([1, 1]);
      fireEvent.click(modeButton('標準'));
      expect([listeners.live('hashchange'), listeners.live('drop')]).toEqual([1, 1]);
      await enterCpm();
      unmount();
      expect([listeners.live('hashchange'), listeners.live('drop'), listeners.live('dragenter')]).toEqual([0, 0, 0]);
    } finally {
      listeners.restore();
    }
  });
});

describe('言語', () => {
  it('CP/M モードで切り替えた言語は、標準モードへ戻っても同じ', async () => {
    await renderShell({ lang: 'ja' });
    await enterCpm();
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByRole('region', { name: 'Source' }).textContent).toContain('The editor is not available in CP/M mode.');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('z80-lens.lang')).toBe('en');
    fireEvent.click(modeButton('Standard'));
    expect(pressedMode()).toEqual(['Standard']);
    expect(screen.getByRole('region', { name: 'Registers' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'EN' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('標準モードで切り替えた言語は、CP/M モードへ入っても同じ', async () => {
    const { cpm } = await renderShell({ lang: 'ja', hold: true });
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    fireEvent.click(modeButton('CP/M'));
    expect(loadingText()).toBe('Loading CP/M mode…');
    await cpm.finish();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(screen.getByRole('button', { name: 'Back to Standard mode' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'EN' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('英語で始めて CP/M モードへ入ると、英語の画面', async () => {
    await renderShell({ lang: 'en' });
    await enterCpm();
    expect(screen.getByRole('button', { name: 'Back to Standard mode' })).toBeDefined();
    expect(sampleSelect().options[0]?.textContent).toBe('Choose one to open in Standard mode');
  });
});

describe('並び（docs/architecture.md SU3-3 (f)）', () => {
  const layoutSelect = (): HTMLSelectElement => screen.getByRole('combobox', { name: '並び' }) as HTMLSelectElement;
  const choice = (): string | null | undefined =>
    document.querySelector('[data-layout]')?.getAttribute('data-layout-choice');

  it('モードごとに覚える。モードを切り替えると、切り替えた先のモードで覚えた並び', async () => {
    localStorage.setItem('z80-lens.layout.cpm', 'os');
    await renderShell();
    expect(layoutSelect().value).toBe('debug');
    fireEvent.change(layoutSelect(), { target: { value: 'learn' } });
    expect(choice()).toBe('learn');

    await enterCpm();
    expect(layoutSelect().value).toBe('os');
    expect(choice()).toBe('os');
    fireEvent.change(layoutSelect(), { target: { value: 'stacked' } });

    fireEvent.click(modeButton('標準'));
    expect(pressedMode()).toEqual(['標準']);
    expect(layoutSelect().value).toBe('learn');
    expect(choice()).toBe('learn');
    expect(localStorage.getItem('z80-lens.layout.standard')).toBe('learn');
    expect(localStorage.getItem('z80-lens.layout.cpm')).toBe('stacked');

    await enterCpm();
    expect(layoutSelect().value).toBe('stacked');
  });
});

describe('CP/M モードでサンプルを選ぶ', () => {
  it('どのサンプルも選んでいない。選ぶと、切り替えるかを確かめる（まだ何も変えない）', async () => {
    const { standard } = await renderShell({ source: EDITED });
    await enterCpm();
    expect(sampleSelect().value).toBe('');
    expect(sampleSelect().options[0]?.textContent).toBe('選ぶと標準モードで開く');
    expect(Array.from(sampleSelect().options, (option) => option.value).slice(1)).toEqual(PRESET_PROGRAMS.map(({ id }) => id));
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    expect(switchConfirm()?.textContent).toContain(`標準モードへ切り替えて、「${LED.title.ja}」を開きますか。`);
    expect(sampleSelect().value).toBe(LED.id);
    expect(pressedMode()).toEqual(['CP/M']);
    expect(standard.getSnapshot().source).toBe(EDITED);
  });

  it('「やめる」と、最初の項目を選び直したときは、確かめを閉じる（CP/M モードのまま）', async () => {
    await renderShell();
    await enterCpm();
    fireEvent.change(sampleSelect(), { target: { value: STAR.id } });
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: 'やめる' }));
    expect(switchConfirm()).toBeNull();
    expect(sampleSelect().value).toBe('');
    fireEvent.change(sampleSelect(), { target: { value: STAR.id } });
    fireEvent.change(sampleSelect(), { target: { value: '' } });
    expect(switchConfirm()).toBeNull();
    expect(pressedMode()).toEqual(['CP/M']);
  });

  it('「切り替えて開く」: 標準モードへ戻り、サンプルを載せる（勧める速度にする）', async () => {
    const { standard } = await renderShell({ source: LED.source });
    await enterCpm();
    fireEvent.change(sampleSelect(), { target: { value: STAR.id } });
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    expect(pressedMode()).toEqual(['標準']);
    expect(standard.getSnapshot().source).toBe(STAR.source);
    expect(standard.getSnapshot().speedId).toBe('4mhz');
    await waitFor(() => expect(standard.getSnapshot().program).toMatchObject({ kind: 'assembly', source: STAR.source }));
    expect(sampleConfirm()).toBeNull();
    // 画面を使うサンプルなので、画面とキーのパネルを開いて始める（覚えはしない）。
    const panel = screen.getByRole('region', { name: '画面とキー' });
    expect(within(panel).getByRole('button', { expanded: true })).toBeDefined();
    expect(localStorage.length).toBe(0);
  });

  it('画面を使わないサンプルなら、画面とキーのパネルは閉じたまま', async () => {
    const { standard } = await renderShell({ source: STAR.source });
    await enterCpm();
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    expect(standard.getSnapshot().source).toBe(LED.source);
    const panel = screen.getByRole('region', { name: '画面とキー' });
    expect(within(panel).getByRole('button', { expanded: false })).toBeDefined();
  });

  it('標準モードのエディタに書いた内容があれば、戻ってから、読み込む前に確かめる', async () => {
    const { standard } = await renderShell({ source: EDITED });
    await enterCpm();
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    expect(pressedMode()).toEqual(['標準']);
    // まだ読み込んでいない。
    expect(standard.getSnapshot().source).toBe(EDITED);
    expect(sampleConfirm()?.textContent).toContain('エディタの内容は失われます。');
    expect(sampleSelect().value).toBe(LED.id);
    fireEvent.click(within(sampleConfirm()!).getByRole('button', { name: '読み込む' }));
    expect(standard.getSnapshot().source).toBe(LED.source);
    expect(sampleConfirm()).toBeNull();
  });

  it('戻ってからの確かめで「やめる」と、エディタの内容はそのまま', async () => {
    const { standard } = await renderShell({ source: EDITED });
    await enterCpm();
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    fireEvent.click(within(sampleConfirm()!).getByRole('button', { name: 'やめる' }));
    expect(standard.getSnapshot().source).toBe(EDITED);
    expect(sampleConfirm()).toBeNull();
    // もう一度 CP/M モードへ入って戻っても、前の確かめは出ない。
    await enterCpm();
    fireEvent.click(modeButton('標準'));
    expect(sampleConfirm()).toBeNull();
  });
});

describe('CP/M モードの間に、URL のソース（#code=）が届く', () => {
  it('切り替えるかを確かめる（ヘッダーの下の帯）。まだ何も変えない', async () => {
    const { standard } = await renderShell({ source: LED.source });
    await enterCpm();
    expect(switchConfirm()).toBeNull();
    changeHash(`#code=${await codeOf(SHARED)}`);
    expect(switchConfirm()?.textContent).toContain('URL のソースが届きました。標準モードへ切り替えて開きますか。');
    expect(switchConfirm()?.closest('header')).toBeNull();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(standard.getSnapshot().source).toBe(LED.source);
  });

  it('「切り替えて開く」: 標準モードへ戻り、ソースをエディタに入れる（アセンブルしない）', async () => {
    const { standard } = await renderShell({ source: LED.source });
    const program = standard.getSnapshot().program;
    await enterCpm();
    changeHash(`#code=${await codeOf(SHARED)}`);
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    expect(pressedMode()).toEqual(['標準']);
    await waitFor(() => expect(standard.getSnapshot().source).toBe(SHARED));
    expect(standard.getSnapshot().program).toBe(program);
    expect(screen.getByRole('note', { name: 'URL のソース' }).textContent).toContain('Assemble を押すと、ボードに載ります。');
    expect(window.location.hash).toContain('#code=');
  });

  it('標準モードのエディタに書いた内容があれば、戻ってから、開く前に確かめる', async () => {
    const { standard } = await renderShell({ source: EDITED });
    await enterCpm();
    changeHash(`#code=${await codeOf(SHARED)}`);
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'URL のソースを開く前の確認' });
    expect(standard.getSnapshot().source).toBe(EDITED);
    fireEvent.click(within(confirm).getByRole('button', { name: '開く' }));
    expect(standard.getSnapshot().source).toBe(SHARED);
  });

  it('読めないソースなら、戻ってから警告を出す（エディタはそのまま）', async () => {
    const { standard } = await renderShell({ source: EDITED });
    await enterCpm();
    changeHash('#code=1.!!!');
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '切り替えて開く' }));
    const warning = await screen.findByRole('alert', { name: 'URL についての警告' });
    expect(warning.textContent).toContain('エディタの内容は、そのままです。');
    expect(standard.getSnapshot().source).toBe(EDITED);
  });

  it.each([
    ['切り替えの「標準」', () => fireEvent.click(modeButton('標準'))],
    ['案内の「標準モードへ戻る」', () => fireEvent.click(screen.getByRole('button', { name: '標準モードへ戻る' }))],
  ])('「やめる」: CP/M モードのまま。後で自分で戻っても（%s）、そのソースは開かない', async (_, leave) => {
    const { standard } = await renderShell({ source: LED.source });
    await enterCpm();
    changeHash(`#code=${await codeOf(SHARED)}`);
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: 'やめる' }));
    expect(switchConfirm()).toBeNull();
    expect(pressedMode()).toEqual(['CP/M']);
    leave();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(standard.getSnapshot().source).toBe(LED.source);
    expect(screen.queryByRole('note', { name: 'URL のソース' })).toBeNull();
  });

  it('#code= の無い変化では、確かめない。出している確かめは、#code= が消えたら閉じる', async () => {
    await renderShell();
    await enterCpm();
    changeHash('#top');
    expect(switchConfirm()).toBeNull();
    changeHash('#code=1.abc');
    expect(switchConfirm()).not.toBeNull();
    changeHash('#top');
    expect(switchConfirm()).toBeNull();
  });

  it('同じ # の後ろへの変化は、やめた確かめを出し直さない', async () => {
    await renderShell();
    await enterCpm();
    changeHash('#code=1.abc');
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: 'やめる' }));
    changeHash('#code=1.abc');
    expect(switchConfirm()).toBeNull();
    changeHash('#code=1.abd');
    expect(switchConfirm()).not.toBeNull();
  });

  it('確かめは一度に 1 つ: サンプルの確かめの間に届いたら、URL のソースの確かめに替える', async () => {
    await renderShell();
    await enterCpm();
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    changeHash('#code=1.abc');
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(switchConfirm()?.textContent).toContain('URL のソースが届きました。');
    expect(sampleSelect().value).toBe('');
    // URL のソースの確かめの間にサンプルを選んだら、サンプルの確かめに替える。
    fireEvent.change(sampleSelect(), { target: { value: STAR.id } });
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(switchConfirm()?.textContent).toContain(STAR.title.ja);
  });

  it('#code= が消えても、サンプルの確かめは閉じない', async () => {
    await renderShell();
    await enterCpm();
    changeHash('#code=1.abc');
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    changeHash('#top');
    expect(switchConfirm()?.textContent).toContain(LED.title.ja);
  });

  it('CP/M モードへ入る前からあった #code= は、確かめない（戻っても開かない）', async () => {
    window.history.replaceState(null, '', `/#code=${await codeOf(SHARED)}`);
    const { standard } = await renderShell({ source: LED.source });
    await enterCpm();
    expect(switchConfirm()).toBeNull();
    fireEvent.click(modeButton('標準'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(standard.getSnapshot().source).toBe(LED.source);
  });
});

describe('CP/M モードで、ページにファイルを落とす', () => {
  function dropFile(): Event {
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', {
      value: { types: ['Files'], files: [{ name: 'a.ihx', size: 26, text: () => Promise.resolve(':010000007689\n:00000001FF\n') }], dropEffect: 'none' },
    });
    act(() => {
      document.body.dispatchEvent(event);
    });
    return event;
  }

  it('読み込まずに、知らせを出す（ブラウザがファイルを開くのは止める）。知らせは閉じられる', async () => {
    const { standard, cpm } = await renderShell({ source: EDITED });
    await enterCpm();
    const program = standard.getSnapshot().program;
    const event = dropFile();
    expect(event.defaultPrevented).toBe(true);
    expect(dropNotice()?.textContent).toContain('CP/M モードでは、ページに落としたファイルは開けません。');
    expect(document.querySelector('[data-hex-load]')).toBeNull();
    expect(standard.getSnapshot().program).toBe(program);
    expect(cpm.made[0]!.workbench.getSnapshot().program).toBeUndefined();
    fireEvent.click(within(dropNotice()!).getByRole('button', { name: '閉じる' }));
    expect(dropNotice()).toBeNull();
  });

  it('運んでいるあいだの案内の枠は出さない', async () => {
    await renderShell();
    await enterCpm();
    const event = new Event('dragenter', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [], dropEffect: 'none' } });
    act(() => {
      document.body.dispatchEvent(event);
    });
    expect(document.querySelector('[data-hex-drop]')).toBeNull();
  });

  it('標準モードへ戻った後は、今までどおり Intel HEX として読み込む（CP/M モードの知らせは出ない）', async () => {
    const { standard } = await renderShell({ source: EDITED });
    await enterCpm();
    fireEvent.click(modeButton('標準'));
    dropFile();
    await waitFor(() => expect(standard.getSnapshot().program?.kind).toBe('hex'));
    expect(dropNotice()).toBeNull();
  });
});

describe('CP/M モードで始める（?mode=cpm）', () => {
  it('始めから CP/M モードの画面。標準モードのボードは、そのまま残っている', async () => {
    const { standard, cpm } = await renderShell({ startInCpm: true, source: EDITED });
    expect(pressedMode()).toEqual(['CP/M']);
    expect(panelTitles()).toEqual(CPM_PANELS);
    expect(cpm.calls()).toBe(1);
    fireEvent.click(modeButton('標準'));
    expect(standard.getSnapshot().source).toBe(EDITED);
    expect(standard.getSnapshot().program).toMatchObject({ kind: 'assembly', source: EDITED });
    expect(panelTitles()).toEqual(STANDARD_PANELS);
  });

  it('起動の処理の間に #code= が届いていたら、描いたときに確かめる', async () => {
    const swallow = (event: Event): void => event.stopImmediatePropagation();
    window.addEventListener('hashchange', swallow);
    try {
      window.history.replaceState(null, '', '/?mode=cpm#code=1.abc');
      await renderShell({ startInCpm: true, startup: { href: 'http://localhost:3000/?mode=cpm' } });
      expect(switchConfirm()?.textContent).toContain('URL のソースが届きました。');
    } finally {
      window.removeEventListener('hashchange', swallow);
    }
  });

  it('起動のときと # の後ろが同じなら、確かめない', async () => {
    window.history.replaceState(null, '', '/?mode=cpm#top');
    await renderShell({ startInCpm: true, startup: { href: window.location.href } });
    expect(switchConfirm()).toBeNull();
  });

  it('戻ったときの標準モードの画面には、起動のときの帯などを渡さない', async () => {
    await renderShell({
      startInCpm: true,
      startup: { href: 'http://localhost:3000/?mode=cpm', notice: { kind: 'sourceInEditor' }, screenOpen: true, pendingSampleId: LED.id },
    });
    fireEvent.click(modeButton('標準'));
    expect(screen.queryByRole('note', { name: 'URL のソース' })).toBeNull();
    expect(sampleConfirm()).toBeNull();
    expect(within(screen.getByRole('region', { name: '画面とキー' })).getByRole('button', { expanded: false })).toBeDefined();
  });
});

describe('標準モードで始めるときの、起動のときに渡すもの', () => {
  it('帯・画面とキーのパネルの開閉を、標準モードの画面に渡す', async () => {
    await renderShell({ startup: { notice: { kind: 'sourceInEditor' }, screenOpen: true } });
    expect(screen.getByRole('note', { name: 'URL のソース' })).toBeDefined();
    expect(within(screen.getByRole('region', { name: '画面とキー' })).getByRole('button', { expanded: true })).toBeDefined();
  });

  it('CP/M モードから戻った後の画面には、もう渡さない', async () => {
    await renderShell({ startup: { notice: { kind: 'sourceInEditor' }, screenOpen: true } });
    await enterCpm();
    fireEvent.click(modeButton('標準'));
    expect(screen.queryByRole('note', { name: 'URL のソース' })).toBeNull();
    expect(within(screen.getByRole('region', { name: '画面とキー' })).getByRole('button', { expanded: false })).toBeDefined();
  });
});

describe('モードについての知らせ（起動のとき）', () => {
  it.each([
    ['unknownMode', 'URL の mode の値が分かりません。標準モードで開きました。', 'The mode value in the URL is not recognized.'],
    ['modeUnused', 'URL に code か sample があるので、mode は使わず、標準モードで開きました。', 'so mode was not used.'],
    ['cpmLoadFailed', 'CP/M モードの部品を読み込めませんでした。', 'Could not load the CP/M mode files.'],
  ] as const)('%s: ヘッダーの下に出し、言語を切り替えると文も変わる。閉じられる', async (kind, japanese, english) => {
    await renderShell({ notice: kind });
    expect(pressedMode()).toEqual(['標準']);
    expect(modeNotice()?.textContent).toContain(japanese);
    expect(modeNotice()?.getAttribute('data-mode-notice')).toBe(kind);
    expect(modeNotice()?.closest('header')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(modeNotice()?.textContent).toContain(english);
    fireEvent.click(within(modeNotice()!).getByRole('button', { name: 'Dismiss' }));
    expect(modeNotice()).toBeNull();
  });

  it('読めなかったときは誤りの色、使わなかった・分からないときは警告の色', async () => {
    const failed = await renderShell({ notice: 'cpmLoadFailed' });
    expect(modeNotice()?.className).toContain('border-error/60');
    expect(modeNotice()?.querySelector('p')?.className).toContain('text-error');
    failed.unmount();
    await renderShell({ notice: 'unknownMode' });
    expect(modeNotice()?.className).toContain('border-changed/60');
    expect(modeNotice()?.className).not.toContain('border-error/60');
    expect(modeNotice()?.querySelector('p')?.className).toContain('text-changed');
  });

  it('CP/M モードへ入って戻ると、知らせは消えている', async () => {
    await renderShell({ notice: 'unknownMode' });
    await enterCpm();
    expect(modeNotice()).toBeNull();
    fireEvent.click(modeButton('標準'));
    expect(modeNotice()).toBeNull();
  });
});

describe('CP/M モードの Reset', () => {
  it('OS を置き直して、コールドブートする（ターミナルの画面は残る）', async () => {
    const { cpm } = await renderShell();
    await enterCpm();
    const { workbench, clock } = cpm.made[0]!;
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => clock.frames(SETTLE_FRAMES));
    const shown = terminalText();
    expect(shown).toMatch(/A>$/);
    fireEvent.click(screen.getByRole('button', { name: /Reset/ }));
    expect(workbench.getSnapshot().running).toBe(false);
    expect(workbench.getSnapshot().cpu.PC).toBe(0xD003);
    expect(terminalText()).toBe(shown);
  });
});

describe('「CP/M へ送る…」（S3c-3）', () => {
  /** CP/M のプログラム（1 行を出して戻る）。 */
  const HELLO_COM = `
BDOS    EQU  0x0005
        ORG  0x0100
        LD   DE,TEXT
        LD   C,9
        CALL BDOS
        RET
TEXT:   DB   "SENT FROM THE EDITOR",0x0D,0x0A,"$"
`;

  function opener(): HTMLButtonElement {
    return screen.getByRole('button', { name: /^(CP\/M へ送る…|Send to CP\/M…)$/ }) as HTMLButtonElement;
  }

  function sendForm(): HTMLFormElement | null {
    return screen.queryByRole('form', { name: /^(CP\/M へ送る|Send to CP\/M)$/ }) as HTMLFormElement | null;
  }

  function nameField(): HTMLInputElement {
    return screen.getByRole('textbox', { name: /^(プログラムの名前|Program name)$/ }) as HTMLInputElement;
  }

  function sentNotice(): HTMLElement | null {
    return screen.queryByRole('status', { name: /^(プログラムについての知らせ|Program notice)$/ });
  }

  function driveOrigin(letter: string): string {
    const card = screen.getByRole('region', { name: new RegExp(`^(ドライブ|Drive) ${letter}:$`) });
    return card.querySelector('[data-disk-origin]')?.textContent ?? '';
  }

  /** 欄を開いて、名前を打って（渡したとき）、送る。アセンブルと、部品の読み込みが終わるまで待つ。 */
  async function send(name?: string): Promise<void> {
    fireEvent.click(opener());
    if (name !== undefined) {
      fireEvent.change(nameField(), { target: { value: name } });
    }
    const form = sendForm()!;
    await act(async () => {
      fireEvent.submit(form);
      for (let turn = 0; turn < 6; turn++) {
        await Promise.resolve();
      }
    });
  }

  it('標準モードのソースのパネルに、ボタンがある（初めの名前は PROG）', async () => {
    await renderShell();
    expect(opener().disabled).toBe(false);
    fireEvent.click(opener());
    expect(nameField().value).toBe('PROG');
  });

  it('送ると、A: に入れた状態で CP/M モードへ入る（入れたことと、動かし方の帯）', async () => {
    const { standard, cpm } = await renderShell();
    act(() => standard.setSource(HELLO_COM));
    await send();
    await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
    expect(cpm.calls()).toBe(1);
    expect(cpm.files[0]?.map(({ name }) => name)).toEqual(['PROG.COM']);
    expect(Array.from(cpm.files[0]?.[0]?.data.subarray(0, 9) ?? [])).toEqual([
      0x11, 0x09, 0x01, 0x0E, 0x09, 0xCD, 0x05, 0x00, 0xC9,
    ]);
    expect(panelTitles()).toEqual(CPM_PANELS);
    expect(sentNotice()?.textContent).toBe(
      'A: に PROG.COM を入れました。Run を押して、ターミナルで PROG と打ってください。プログラムの先頭（0x0100）で止まります。閉じる',
    );
    expect(sentNotice()?.getAttribute('data-com-sent')).toBe('PROG.COM');
    expect(driveOrigin('A')).toBe('初期ディスク + PROG.COM');
    expect(driveOrigin('B')).toBe('空のディスク');
    const { workbench } = cpm.made[0]!;
    expect([...workbench.getSnapshot().breakpoints]).toEqual([0x0100]);
    expect(workbench.getSnapshot()).toMatchObject({ running: false, mode: 'cpm' });
    expect(workbench.getSnapshot().disks.map(({ dirty }) => dirty)).toEqual([false, false]);
  });

  it('自動では Run しない。Run して名前を打つと、プログラムの先頭で止まり、続けると動く', async () => {
    const { standard, cpm } = await renderShell();
    act(() => standard.setSource(HELLO_COM));
    await send();
    await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
    const { workbench, clock } = cpm.made[0]!;
    expect(terminalText()).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => clock.frames(SETTLE_FRAMES));
    act(() => {
      workbench.typeText('prog\r');
      clock.frames(SETTLE_FRAMES);
    });
    expect(workbench.getSnapshot().stop).toMatchObject({ cause: 'breakpoint', address: 0x0100 });
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => clock.frames(SETTLE_FRAMES));
    expect(terminalText()).toMatch(/SENT FROM THE EDITOR\n\nA>$/);
  });

  it('標準モードのボードは、「CP/M」のボタンと同じに Reset する。エディタのソースは残り、ボードには載せない', async () => {
    const { standard, clock } = await renderShell();
    const program = standard.getSnapshot().program;
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => clock.frames(3));
    expect(standard.getSnapshot().running).toBe(true);
    act(() => standard.setSource(HELLO_COM));
    await send();
    await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
    expect(standard.getSnapshot()).toMatchObject({ running: false, totalSteps: 0, source: HELLO_COM, dirty: true });
    expect(standard.getSnapshot().program).toBe(program);
    expect(standard.board.history.length).toBe(0);
    expect(standard.board.memory.peek(0x0100)).not.toBe(0x11);
  });

  it('知らせの帯は、閉じられる', async () => {
    const { standard } = await renderShell();
    act(() => standard.setSource(HELLO_COM));
    await send();
    await waitFor(() => expect(sentNotice()).not.toBeNull());
    fireEvent.click(within(sentNotice()!).getByRole('button', { name: '閉じる' }));
    expect(sentNotice()).toBeNull();
    expect(pressedMode()).toEqual(['CP/M']);
  });

  it('打った名前で入れる。名前は、標準モードへ戻っても覚えている', async () => {
    const { standard, cpm } = await renderShell();
    act(() => standard.setSource(HELLO_COM));
    await send('test1');
    await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
    expect(cpm.files[0]?.map(({ name }) => name)).toEqual(['TEST1.COM']);
    expect(sentNotice()?.textContent).toContain('A: に TEST1.COM を入れました。');
    expect(sentNotice()?.textContent).toContain('ターミナルで TEST1 と打ってください。');
    expect(driveOrigin('A')).toBe('初期ディスク + TEST1.COM');
    // 入れただけなら、保存していない変更は無いので、確かめずに戻れる。
    fireEvent.click(modeButton('標準'));
    expect(switchConfirm()).toBeNull();
    expect(pressedMode()).toEqual(['標準']);
    expect(sendForm()).toBeNull();
    fireEvent.click(opener());
    expect(nameField().value).toBe('test1');
  });

  it('直して送り直すと、新しい Workbench に、新しいプログラムが入る', async () => {
    const { standard, cpm } = await renderShell();
    act(() => standard.setSource(HELLO_COM));
    await send();
    await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
    fireEvent.click(modeButton('標準'));
    act(() => standard.setSource('        ORG  0x0100\n        RET\n'));
    await send();
    await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
    expect(cpm.calls()).toBe(2);
    expect(cpm.made[0]?.disposed).toBe(true);
    expect(Array.from(cpm.files[1]?.[0]?.data ?? [])).toEqual([0xC9]);
    expect(sentNotice()).not.toBeNull();
  });

  it('断られたソースでは、標準モードのまま（部品も読まない）', async () => {
    const { standard, cpm } = await renderShell();
    act(() => standard.setSource('        RET\n'));
    await send();
    expect(pressedMode()).toEqual(['標準']);
    expect(cpm.calls()).toBe(0);
    expect(document.querySelector('[data-com-problem]')?.getAttribute('data-com-problem')).toBe('start');
  });

  it('部品を読んでいる間は「読み込み中」を出し、送るボタンも止める。読めたら切り替える', async () => {
    const { standard, cpm } = await renderShell({ hold: true });
    act(() => standard.setSource(HELLO_COM));
    await send();
    expect(loadingText()).toBe('CP/M モードを読み込み中…');
    expect(modeButton('CP/M').disabled).toBe(true);
    const submit = screen.getByRole('button', { name: 'A: に入れて CP/M モードへ' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await act(async () => {
      fireEvent.submit(sendForm()!);
      await Promise.resolve();
    });
    expect(cpm.calls()).toBe(1);
    await cpm.finish();
    expect(pressedMode()).toEqual(['CP/M']);
    expect(sentNotice()).not.toBeNull();
    expect(cpm.made).toHaveLength(1);
  });

  it('部品を読めなかったら、標準モードのまま知らせを出す（欄は開いたまま。もう一度送れる）', async () => {
    const { standard, cpm, reported } = await renderShell({ hold: true });
    act(() => standard.setSource(HELLO_COM));
    await send();
    const failure = new Error('offline');
    await cpm.fail(failure);
    expect(pressedMode()).toEqual(['標準']);
    expect(modeNotice()?.textContent).toContain('CP/M モードの部品を読み込めませんでした');
    expect(reported).toEqual([failure]);
    expect(sendForm()).not.toBeNull();
    const submit = screen.getByRole('button', { name: 'A: に入れて CP/M モードへ' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    await act(async () => {
      fireEvent.submit(sendForm()!);
      for (let turn = 0; turn < 6; turn++) {
        await Promise.resolve();
      }
    });
    expect(cpm.calls()).toBe(2);
    await cpm.finish();
    expect(pressedMode()).toEqual(['CP/M']);
  });

  it('「CP/M」のボタンで入ったときは、何も足さず、帯も出さない', async () => {
    const { cpm } = await renderShell();
    await enterCpm();
    expect(cpm.files).toEqual([undefined]);
    expect(sentNotice()).toBeNull();
    expect(driveOrigin('A')).toBe('初期ディスク');
    expect(cpm.made[0]?.workbench.getSnapshot().breakpoints.size).toBe(0);
  });

  it('送って入った後、「CP/M」のボタンで入り直すと、帯は出ない（前のプログラムも無い）', async () => {
    const { standard, cpm } = await renderShell();
    act(() => standard.setSource(HELLO_COM));
    await send();
    await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
    fireEvent.click(modeButton('標準'));
    await enterCpm();
    expect(cpm.files[1]).toBeUndefined();
    expect(sentNotice()).toBeNull();
    expect(driveOrigin('A')).toBe('初期ディスク');
  });

  it('CP/M モードで始めた（?mode=cpm）ときは、帯を出さない', async () => {
    await renderShell({ startInCpm: true });
    expect(pressedMode()).toEqual(['CP/M']);
    expect(sentNotice()).toBeNull();
  });

  it('英語の帯', async () => {
    const { standard } = await renderShell({ lang: 'en' });
    act(() => standard.setSource(HELLO_COM));
    await send();
    await waitFor(() => expect(sentNotice()).not.toBeNull());
    expect(sentNotice()?.textContent).toBe(
      'PROG.COM is on A:. Press Run and type PROG in the terminal. Execution stops at the start of the program (0x0100).Dismiss',
    );
    expect(driveOrigin('A')).toBe('Initial disk + PROG.COM');
  });

  it('帯は、急がない知らせ（status）。ヘッダーのすぐ下に置く', async () => {
    const { standard } = await renderShell();
    act(() => standard.setSource(HELLO_COM));
    await send();
    await waitFor(() => expect(sentNotice()).not.toBeNull());
    expect(sentNotice()?.getAttribute('role')).toBe('status');
    expect(sentNotice()?.previousElementSibling?.tagName).toBe('HEADER');
  });

  describe('部品を読んでいる間に、欄を閉じる（送るのを、やめる）', () => {
    const CLOSERS = [
      ['「やめる」', () => fireEvent.click(screen.getByRole('button', { name: 'やめる' }))],
      ['Esc', () => fireEvent.keyDown(nameField(), { key: 'Escape' })],
      ['開くボタン', () => fireEvent.click(opener())],
    ] as const;

    /** 標準モードのボードを少し動かしてから、送って、部品の読み込みで待たせる。 */
    async function sendAndHold() {
      const shell = await renderShell({ hold: true });
      act(() => {
        shell.standard.step();
        shell.standard.step();
        shell.standard.setSource(HELLO_COM);
      });
      const before = {
        totalSteps: shell.standard.getSnapshot().totalSteps,
        history: shell.standard.board.history.length,
        pc: shell.standard.getSnapshot().cpu.PC,
      };
      expect(before.totalSteps).toBe(2);
      expect(before.history).toBeGreaterThan(0);
      await send();
      expect(shell.cpm.calls()).toBe(1);
      expect(loadingText()).toBe('CP/M モードを読み込み中…');
      return { ...shell, before };
    }

    it.each(CLOSERS)('%s で閉じたら、読み終わっても切り替えない。標準モードのボードも、そのまま', async (_, close) => {
      const { standard, cpm, before } = await sendAndHold();
      close();
      expect(sendForm()).toBeNull();
      // 「読み込み中」は消えて、「CP/M」のボタンは、また押せる。
      expect(loadingText()).toBe('');
      expect(modeButton('CP/M').disabled).toBe(false);
      await cpm.finish();
      expect(pressedMode()).toEqual(['標準']);
      expect(panelTitles()).toEqual(STANDARD_PANELS);
      expect(sentNotice()).toBeNull();
      expect(modeNotice()).toBeNull();
      // 読み終わった Workbench は、1 回だけ捨てる。
      expect(cpm.made).toHaveLength(1);
      expect(cpm.made[0]).toMatchObject({ disposed: true, disposals: 1 });
      // Reset していない（実行した数・履歴・PC・ソース）。
      expect(standard.getSnapshot().totalSteps).toBe(before.totalSteps);
      expect(standard.board.history.length).toBe(before.history);
      expect(standard.getSnapshot().cpu.PC).toBe(before.pc);
      expect(standard.getSnapshot().source).toBe(HELLO_COM);
    });

    it('やめた後に読めなかったら、知らせは出さない（理由は、記録へ）', async () => {
      const { cpm, reported } = await sendAndHold();
      fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
      const failure = new Error('offline');
      await cpm.fail(failure);
      expect(pressedMode()).toEqual(['標準']);
      expect(modeNotice()).toBeNull();
      expect(reported).toEqual([failure]);
      expect(loadingText()).toBe('');
    });

    it('やめた後、すぐに「CP/M」のボタンで入れる（前の回は捨てる。入るのは、何も足していない CP/M モード）', async () => {
      const { cpm } = await sendAndHold();
      fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
      fireEvent.click(modeButton('CP/M'));
      expect(cpm.calls()).toBe(2);
      expect(loadingText()).toBe('CP/M モードを読み込み中…');
      // 前の回（送り）が、先に読み終わる。まだ切り替えない。後の回の「読み込み中」も、消さない。
      await cpm.finish();
      expect(pressedMode()).toEqual(['標準']);
      expect(loadingText()).toBe('CP/M モードを読み込み中…');
      expect(modeButton('CP/M').disabled).toBe(true);
      expect(cpm.made[0]).toMatchObject({ disposed: true, disposals: 1 });
      await cpm.finish();
      expect(pressedMode()).toEqual(['CP/M']);
      expect(cpm.files).toEqual([[expect.objectContaining({ name: 'PROG.COM' })], undefined]);
      expect(sentNotice()).toBeNull();
      expect(driveOrigin('A')).toBe('初期ディスク');
      expect(cpm.made[1]?.disposed).toBe(false);
    });

    it('やめた後、もう一度送れる（入るのは、後から送ったほう）', async () => {
      const { cpm } = await sendAndHold();
      fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
      await send('second');
      expect(cpm.calls()).toBe(2);
      await cpm.finish();
      expect(pressedMode()).toEqual(['標準']);
      expect(loadingText()).toBe('CP/M モードを読み込み中…');
      await cpm.finish();
      expect(pressedMode()).toEqual(['CP/M']);
      expect(sentNotice()?.getAttribute('data-com-sent')).toBe('SECOND.COM');
      expect(driveOrigin('A')).toBe('初期ディスク + SECOND.COM');
      expect(cpm.made.map(({ disposed }) => disposed)).toEqual([true, false]);
    });

    it('やめた後で前の回が読めなくても、後から始めた回の「読み込み中」と結果は、そのまま', async () => {
      const { cpm, reported } = await sendAndHold();
      fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
      fireEvent.click(modeButton('CP/M'));
      await cpm.fail(new Error('first'));
      expect(reported).toHaveLength(1);
      expect(modeNotice()).toBeNull();
      expect(loadingText()).toBe('CP/M モードを読み込み中…');
      await cpm.finish();
      expect(pressedMode()).toEqual(['CP/M']);
    });

    // 上の 3 つは、やめた回が先に終わる順。ここは逆: 後から始めた回が先に終わって画面が決まり、その後で、
    // やめた回が終わる（成功でも失敗でも、決まった画面と標準モードのボードに、触らない）。
    const LATE_CASES = [
      { next: '「CP/M」のボタン', resend: false, later: '入る', newOk: true, stale: '読める', oldOk: true },
      { next: '「CP/M」のボタン', resend: false, later: '入る', newOk: true, stale: '読めない', oldOk: false },
      { next: '「CP/M」のボタン', resend: false, later: '読めない', newOk: false, stale: '読める', oldOk: true },
      { next: '「CP/M」のボタン', resend: false, later: '読めない', newOk: false, stale: '読めない', oldOk: false },
      { next: 'もう一度送る', resend: true, later: '入る', newOk: true, stale: '読める', oldOk: true },
      { next: 'もう一度送る', resend: true, later: '入る', newOk: true, stale: '読めない', oldOk: false },
      { next: 'もう一度送る', resend: true, later: '読めない', newOk: false, stale: '読める', oldOk: true },
      { next: 'もう一度送る', resend: true, later: '読めない', newOk: false, stale: '読めない', oldOk: false },
    ] as const;

    it.each(LATE_CASES)(
      'やめた後に $next。後の回が先に終わり（$later）、やめた回が後から終わっても（$stale）、何も変わらない',
      async ({ resend, newOk, oldOk }) => {
        const { standard, cpm, before, reported } = await sendAndHold();
        const reset = vi.spyOn(standard, 'reset');
        fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
        if (resend) {
          await send('second');
        } else {
          fireEvent.click(modeButton('CP/M'));
        }
        expect(cpm.calls()).toBe(2);
        expect(loadingText()).toBe('CP/M モードを読み込み中…');
        const laterFailure = new Error('later');
        const staleFailure = new Error('stale');

        /** 後から始めた回で決まった画面。やめた回が終わる前と後で、同じであること。 */
        const settled = (): void => {
          expect(loadingText()).toBe('');
          if (newOk) {
            expect(pressedMode()).toEqual(['CP/M']);
            expect(modeNotice()).toBeNull();
            expect(sentNotice()?.getAttribute('data-com-sent') ?? null).toBe(resend ? 'SECOND.COM' : null);
            expect(driveOrigin('A')).toBe(resend ? '初期ディスク + SECOND.COM' : '初期ディスク');
            // 入った Workbench は、生きている。標準モードのボードの Reset は、入ったときの 1 回だけ。
            expect(cpm.made[0]).toMatchObject({ disposed: false, disposals: 0 });
            expect(reset).toHaveBeenCalledTimes(1);
          } else {
            expect(pressedMode()).toEqual(['標準']);
            expect(modeNotice()?.getAttribute('data-mode-notice')).toBe('cpmLoadFailed');
            expect(modeButton('CP/M').disabled).toBe(false);
            expect(sentNotice()).toBeNull();
            // 標準モードのボードは、そのまま。
            expect(reset).not.toHaveBeenCalled();
            expect(standard.getSnapshot().totalSteps).toBe(before.totalSteps);
            expect(standard.board.history.length).toBe(before.history);
            expect(standard.getSnapshot().cpu.PC).toBe(before.pc);
          }
          expect(standard.getSnapshot().source).toBe(HELLO_COM);
        };

        // 後から始めた回が、先に終わる。
        if (newOk) {
          await cpm.finishLatest();
        } else {
          await cpm.failLatest(laterFailure);
        }
        expect(cpm.made).toHaveLength(newOk ? 1 : 0);
        expect(cpm.files).toEqual([
          [expect.objectContaining({ name: 'PROG.COM' })],
          resend ? [expect.objectContaining({ name: 'SECOND.COM' })] : undefined,
        ]);
        expect(reported).toEqual(newOk ? [] : [laterFailure]);
        settled();

        // やめた回が、後から終わる。
        if (oldOk) {
          await cpm.finish();
        } else {
          await cpm.fail(staleFailure);
        }
        settled();
        // やめた回の Workbench は、使わずに、1 回だけ捨てる。失敗は、記録にだけ残す。
        expect(cpm.made).toHaveLength((newOk ? 1 : 0) + (oldOk ? 1 : 0));
        if (oldOk) {
          expect(cpm.made.at(-1)).toMatchObject({ disposed: true, disposals: 1 });
        }
        expect(reported).toEqual([...(newOk ? [] : [laterFailure]), ...(oldOk ? [] : [staleFailure])]);
      },
    );

    it('「CP/M」のボタンで始めた読み込みは、欄を閉じても、やめない', async () => {
      const { cpm } = await renderShell({ hold: true });
      fireEvent.click(opener());
      fireEvent.click(modeButton('CP/M'));
      expect(cpm.calls()).toBe(1);
      fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
      expect(sendForm()).toBeNull();
      expect(loadingText()).toBe('CP/M モードを読み込み中…');
      await cpm.finish();
      expect(pressedMode()).toEqual(['CP/M']);
      expect(cpm.made[0]?.disposed).toBe(false);
    });

    it('送って切り替わった（欄が消えた）後も、戻って、また送れる', async () => {
      const { standard, cpm } = await renderShell();
      act(() => standard.setSource(HELLO_COM));
      await send();
      await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
      fireEvent.click(modeButton('標準'));
      expect(pressedMode()).toEqual(['標準']);
      expect(loadingText()).toBe('');
      expect(modeButton('CP/M').disabled).toBe(false);
      await send('again');
      await waitFor(() => expect(pressedMode()).toEqual(['CP/M']));
      expect(cpm.calls()).toBe(2);
      expect(sentNotice()?.getAttribute('data-com-sent')).toBe('AGAIN.COM');
    });

    it('読んでいる間は、名前を変えられない', async () => {
      await sendAndHold();
      expect(nameField().readOnly).toBe(true);
    });
  });

  describe('入れたプログラムの帯は、A: にそのプログラムがあるあいだだけ出す', () => {
    async function sent() {
      const shell = await renderShell();
      act(() => shell.standard.setSource(HELLO_COM));
      await send();
      await waitFor(() => expect(sentNotice()).not.toBeNull());
      return shell.cpm.made[0]!.workbench;
    }

    it('A: の「初期ディスクに戻す」を押したら、帯を閉じる（プログラムは、もう無い）', async () => {
      const workbench = await sent();
      fireEvent.click(screen.getByRole('button', { name: '初期ディスクに戻す' }));
      expect(driveOrigin('A')).toBe('初期ディスク');
      expect(workbench.readDiskFile(0, 'PROG.COM')).toBeUndefined();
      expect(sentNotice()).toBeNull();
    });

    it.each([
      ['空のディスクにする', (workbench: Workbench) => workbench.resetDisk(0, 'blank')],
      ['イメージを開く', (workbench: Workbench) => workbench.loadDiskImage(0, 'other.img', KIT.createInitialDisk())],
    ] as const)('A: を入れ替えたら（%s）、帯を閉じる', async (_, replace) => {
      const workbench = await sent();
      act(() => {
        replace(workbench);
      });
      expect(driveOrigin('A')).not.toContain('PROG.COM');
      expect(sentNotice()).toBeNull();
    });

    it('B: を変えても、Reset しても、A: にファイルを足しても、帯は残る', async () => {
      const workbench = await sent();
      act(() => {
        expect(workbench.addDiskFile(1, 'note.txt', Uint8Array.of(0x41))).toMatchObject({ ok: true });
        expect(workbench.resetDisk(1, 'blank')).toBe(true);
        expect(workbench.addDiskFile(0, 'more.txt', Uint8Array.of(0x42))).toMatchObject({ ok: true });
        workbench.reset();
      });
      expect(driveOrigin('A')).toBe('初期ディスク + PROG.COM');
      expect(sentNotice()).not.toBeNull();
    });

    it('閉じた帯は、出し直さない', async () => {
      const workbench = await sent();
      fireEvent.click(within(sentNotice()!).getByRole('button', { name: '閉じる' }));
      expect(sentNotice()).toBeNull();
      act(() => {
        workbench.reset();
      });
      expect(sentNotice()).toBeNull();
    });
  });
});
