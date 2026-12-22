import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { ledCounter } from '../../../src/roms/samples/led-counter';
import { ModeShell } from '../../../src/ui/ModeShell';
import { LANGS, MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { HELP_TEXTS } from '../../../src/ui/i18n/help';
import type { HelpTabId } from '../../../src/ui/i18n/help';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import * as helpModel from '../../../src/ui/model/help';
import { HELP_TABS, parseHelpText } from '../../../src/ui/model/help';
import type { BoardMode } from '../../../src/ui/model/layout';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { lrexosBench } from '../../helpers/lrexos-workbench';

// 使い方の案内のボタンとダイアログ（docs/architecture.md HL-3 (a)〜(g)・HL-5 (d)(e)）。3 つのモードを、ModeShell で描く。
//
// happy-dom の `<dialog>` は、`open` の属性と `close` の出来事だけを持つ。後ろを操作できないこと・Escape・真ん中に
// 出ることは、本物のブラウザで見る（HL-9）。Escape は、ブラウザがすること（`close()` を呼ぶこと）で表す。

// 描いた回数を数えるために、印を読む関数だけを、本物を呼ぶ見張りにする。
vi.mock('../../../src/ui/model/help', async (original) => {
  const actual = await original<typeof helpModel>();
  return { ...actual, parseHelpText: vi.fn(actual.parseHelpText) };
});

const KIT = buildCpmKit(CPM_PARTS);
const MODES: readonly BoardMode[] = ['standard', 'cpm', 'lrexos'];
const CASES = MODES.flatMap((mode) => LANGS.map((lang) => [mode, lang] as const));

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  consoleError = vi.spyOn(console, 'error');
});

afterEach(() => {
  cleanup();
  // React の警告（鍵の重なり・誤った入れ子など）が、1 つも無い。
  expect(consoleError.mock.calls).toEqual([]);
  vi.restoreAllMocks();
  localStorage.clear();
});

interface Shell {
  /** 初めに出しているモードの Workbench と、その時計。 */
  readonly workbench: Workbench;
  readonly clock: FakeClock;
  /** 待たせている CP/M・LrexOS の読み込みを終わらせる。 */
  finishCpm(): Promise<void>;
  finishLrexos(): Promise<void>;
}

async function renderShell(mode: BoardMode = 'standard', lang: Lang = 'ja'): Promise<Shell> {
  const clock = new FakeClock();
  const options = { clock, assembler: createAsm80Adapter() };
  const standard = new Workbench(options);
  expect((await standard.loadPreset(ledCounter.source)).status).toBe('loaded');
  const cpm = mode === 'cpm' ? new Workbench({ ...options, cpm: KIT }) : undefined;
  const bench = mode === 'lrexos' ? lrexosBench() : undefined;
  const waiting: ((workbench: Workbench) => void)[] = [];
  const waitingLrexos: ((workbench: Workbench) => void)[] = [];
  const finish = async (resolve: ((workbench: Workbench) => void) | undefined, made: Workbench): Promise<void> => {
    await act(async () => {
      resolve?.(made);
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  render(
    <StrictMode>
      <ModeShell
        standard={standard}
        initialLang={lang}
        loadCpm={() => new Promise((resolve) => waiting.push(resolve))}
        loadLrexos={() => new Promise((resolve) => waitingLrexos.push(resolve))}
        initialCpm={cpm}
        initialLrexos={{ workbench: bench?.workbench }}
      />
    </StrictMode>,
  );
  return {
    workbench: cpm ?? bench?.workbench ?? standard,
    clock,
    finishCpm: () => finish(waiting.shift(), new Workbench({ ...options, cpm: KIT })),
    finishLrexos: () => finish(waitingLrexos.shift(), lrexosBench().workbench),
  };
}

function helpButton(lang: Lang = 'ja'): HTMLElement {
  return screen.getByRole('button', { name: HELP_TEXTS[lang].open });
}

function dialogOrNull(): HTMLDialogElement | null {
  return document.querySelector('dialog');
}

function dialog(): HTMLDialogElement {
  const found = dialogOrNull();
  if (found === null) {
    throw new Error('the dialog is not shown');
  }
  return found;
}

/** `?` を押す（押す前に、フォーカスは移さない。クリックでボタンにフォーカスが移らないブラウザと同じ）。 */
function open(lang: Lang = 'ja'): HTMLDialogElement {
  fireEvent.click(helpButton(lang));
  return dialog();
}

function title(): string | undefined {
  const id = dialog().getAttribute('aria-labelledby');
  return id === null ? undefined : document.getElementById(id)?.textContent;
}

function tab(id: HelpTabId, lang: Lang = 'ja'): HTMLElement {
  return within(dialog()).getByRole('tab', { name: HELP_TEXTS[lang].tabs[id] });
}

/** 選んでいるタブの名前。 */
function selectedTabs(): string[] {
  return within(dialog())
    .getAllByRole('tab')
    .filter((each) => each.getAttribute('aria-selected') === 'true')
    .map((each) => each.textContent);
}

function content(): HTMLElement {
  return within(dialog()).getByRole('tabpanel');
}

function scrollTo(top: number): void {
  content().scrollTop = top;
  fireEvent.scroll(content());
}

/** Escape で閉じる（ブラウザが `close()` を呼ぶ）。 */
function pressEscape(): void {
  act(() => dialog().close());
}

/** 印を外した文。 */
function plain(text: string): string {
  return parseHelpText(text)
    .map((part) => part.text)
    .join('');
}

describe('`?` のボタン', () => {
  it.each(CASES)('%s（%s）: ヘッダーの最後にあり、初めは開いていない', async (mode, lang) => {
    await renderShell(mode, lang);
    const button = helpButton(lang);
    expect(button.textContent).toBe('?');
    expect(button.title).toBe(HELP_TEXTS[lang].open);
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    const languages = screen.getByRole('group', { name: MESSAGES[lang].lang.switcher });
    expect(languages.nextElementSibling).toBe(button);
    expect(button.nextElementSibling).toBeNull();
    expect(document.querySelector('[data-control="title"]')?.contains(button)).toBe(true);
    expect(dialogOrNull()).toBeNull();
  });

  it('言語を切り替えると、名前とツールチップと、開いた中身も変わる', async () => {
    await renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(helpButton('en').title).toBe('Help');
    open('en');
    expect(title()).toBe(HELP_TEXTS.en.titles.standard);
    expect(content().textContent).toContain(plain(HELP_TEXTS.en.start.intro.standard));
  });
});

describe('開く・閉じる', () => {
  it.each(CASES)('%s（%s）: 開くと、題はモードの名前で、選んでいるタブにフォーカスがある', async (mode, lang) => {
    await renderShell(mode, lang);
    const element = open(lang);
    expect(element.open).toBe(true);
    expect(title()).toBe(HELP_TEXTS[lang].titles[mode]);
    expect(selectedTabs()).toEqual([HELP_TEXTS[lang].tabs.start]);
    expect(document.activeElement).toBe(tab('start', lang));
    expect(within(element).getByRole('tablist').getAttribute('aria-label')).toBe(HELP_TEXTS[lang].tabList);
  });

  const press = (at: Element, release: Element, click: Element): void => {
    fireEvent.pointerDown(at);
    fireEvent.pointerUp(release);
    fireEvent.click(click);
  };
  const inside = (): Element => content().querySelector('code') ?? content();
  const closers: readonly (readonly [string, () => void])[] = [
    ['×', () => fireEvent.click(within(dialog()).getAllByRole('button', { name: '閉じる' })[0]!)],
    ['「閉じる」', () => fireEvent.click(within(dialog()).getByText('閉じる'))],
    ['背景のクリック', () => press(dialog(), dialog(), dialog())],
    ['Escape', pressEscape],
  ];

  it('閉じるボタンは、× と「閉じる」の 2 つ', async () => {
    await renderShell();
    open();
    expect(within(dialog()).getAllByRole('button', { name: '閉じる' }).map((each) => each.textContent)).toEqual([
      '×',
      '閉じる',
    ]);
  });

  it.each(closers)('%s で閉じ、`?` にフォーカスが戻る。もう一度開ける', async (_label, close) => {
    await renderShell();
    open();
    close();
    expect(dialogOrNull()).toBeNull();
    expect(document.activeElement).toBe(helpButton());
    expect(open().open).toBe(true);
    close();
    expect(dialogOrNull()).toBeNull();
  });

  it('中で押して背景で離しても、背景で押して中で離しても、中のクリックでも、閉じない', async () => {
    await renderShell();
    const element = open();
    // 押した所と離した所が違うと、クリックは、両方を含むダイアログそのものに届く。
    press(inside(), element, element);
    expect(element.open).toBe(true);
    press(element, inside(), element);
    expect(element.open).toBe(true);
    press(inside(), inside(), inside());
    expect(element.open).toBe(true);
    // 前の回の、背景で押した印は残らない。
    press(element, element, element);
    expect(dialogOrNull()).toBeNull();
  });
});

describe('タブ', () => {
  it('← → は端で回り、Home・End は端へ。フォーカスも移り、フォーカスを受けるのは、選んでいるタブだけ', async () => {
    await renderShell();
    open();
    const names = HELP_TABS.map((id) => HELP_TEXTS.ja.tabs[id]);
    const steps: readonly (readonly [string, number])[] = [
      ['ArrowLeft', 4],
      ['ArrowRight', 0],
      ['ArrowRight', 1],
      ['End', 4],
      ['ArrowLeft', 3],
      ['Home', 0],
    ];
    for (const [key, index] of steps) {
      const event = fireEvent.keyDown(document.activeElement!, { key });
      expect([key, event, selectedTabs()]).toEqual([key, false, [names[index]]]);
      expect(document.activeElement?.textContent).toBe(names[index]);
      expect(within(dialog()).getAllByRole('tab').map((each) => each.tabIndex)).toEqual(
        names.map((_name, each) => (each === index ? 0 : -1)),
      );
    }
  });

  it('ほかのキーと、Ctrl・Alt・Shift・⌘ と一緒の矢印では、替えない（既定の動きも止めない）', async () => {
    await renderShell();
    open();
    const keys = [
      { key: 'ArrowDown' },
      { key: 'a' },
      { key: 'ArrowRight', ctrlKey: true },
      { key: 'ArrowRight', altKey: true },
      { key: 'ArrowRight', shiftKey: true },
      { key: 'ArrowRight', metaKey: true },
    ];
    for (const init of keys) {
      expect(fireEvent.keyDown(document.activeElement!, init)).toBe(true);
    }
    expect(selectedTabs()).toEqual([HELP_TEXTS.ja.tabs.start]);
  });

  it.each(CASES)('%s（%s）: どのタブも、中身だけが替わる。大きさの指定は同じ', async (mode, lang) => {
    await renderShell(mode, lang);
    const element = open(lang);
    const texts = HELP_TEXTS[lang];
    const classes = new Set<string>();
    // それぞれのタブにだけある文。
    const first: Readonly<Record<HelpTabId, string>> = {
      start: texts.start.intro[mode],
      screen: texts.screen.rows.explain.text,
      time: texts.time.sections[0]!.rows[1]!.text,
      modes: texts.modes.sections[0]!.rows[0]!.text,
      keys: texts.keys.rows[0]!.action,
    };
    for (const id of HELP_TABS) {
      fireEvent.click(tab(id, lang));
      expect(selectedTabs()).toEqual([texts.tabs[id]]);
      expect(content().getAttribute('aria-labelledby')).toBe(tab(id, lang).id);
      expect(tab(id, lang).getAttribute('aria-controls')).toBe(content().id);
      expect(content().tabIndex).toBe(0);
      const shown = HELP_TABS.filter((other) => content().textContent.includes(plain(first[other])));
      expect(shown).toEqual([id]);
      // 印は、文字として残らない。
      expect(content().textContent).not.toMatch(/[`{}]/);
      classes.add([element, element.firstElementChild!, content()].map((each) => each.className).join('|'));
    }
    expect(classes.size).toBe(1);
  });

  it('手順は番号の並び、画面の見かたは名前と説明の並び、キー操作は 3 列の表', async () => {
    await renderShell();
    open();
    const { start, keys } = HELP_TEXTS.ja;
    expect(within(content()).getAllByRole('list')[0]?.tagName).toBe('OL');
    expect(content().querySelectorAll('ol > li')).toHaveLength(start.steps.standard.length);
    fireEvent.click(tab('screen'));
    expect([...content().querySelectorAll('dt')].map((each) => each.textContent)).toEqual(
      helpModel.HELP_SCREEN_ROWS.standard.map((id) => plain(HELP_TEXTS.ja.screen.rows[id].name)),
    );
    fireEvent.click(tab('keys'));
    expect(content().querySelectorAll('th')).toHaveLength(3);
    expect(content().querySelectorAll('tbody tr')).toHaveLength(keys.rows.length);
    expect(content().querySelectorAll('kbd').length).toBeGreaterThan(keys.rows.length);
  });

  it.each([
    ['standard', ['くわしい説明']],
    ['cpm', ['くわしい説明']],
    ['lrexos', ['くわしい説明', 'マニュアル']],
  ] as const)('%s: リンクは、新しいタブで開く', async (mode, names) => {
    await renderShell(mode);
    open();
    const links = within(dialog()).getAllByRole('link') as HTMLAnchorElement[];
    expect(links.map((link) => link.getAttribute('href'))).toEqual(helpModel.helpLinks('ja', mode).map(({ url }) => url));
    expect(links).toHaveLength(names.length);
    for (const link of links) {
      expect([link.target, link.rel]).toEqual(['_blank', 'noopener noreferrer']);
      expect(link.textContent).toContain(HELP_TEXTS.ja.links.newTab);
    }
  });
});

describe('開き直したとき', () => {
  it('前に見ていたタブと、読んでいた所を出す', async () => {
    await renderShell();
    open();
    fireEvent.click(tab('keys'));
    scrollTo(120);
    pressEscape();
    open();
    expect(selectedTabs()).toEqual([HELP_TEXTS.ja.tabs.keys]);
    expect(document.activeElement).toBe(tab('keys'));
    expect(content().scrollTop).toBe(120);
    // スクロールせずに閉じても、残る。
    pressEscape();
    open();
    expect(content().scrollTop).toBe(120);
  });

  it('タブを替えたら、頭から。閉じた時の所は、そのタブのもの', async () => {
    await renderShell();
    open();
    scrollTo(80);
    fireEvent.click(tab('screen'));
    expect(content().scrollTop).toBe(0);
    pressEscape();
    open();
    expect([selectedTabs(), content().scrollTop]).toEqual([[HELP_TEXTS.ja.tabs.screen], 0]);
    // 選んでいるタブを、もう一度押しても、動かない。
    scrollTo(50);
    fireEvent.click(tab('screen'));
    expect(content().scrollTop).toBe(50);
    pressEscape();
    open();
    expect(content().scrollTop).toBe(50);
  });

  it('言語を替えると、同じタブを、頭から', async () => {
    await renderShell();
    open();
    fireEvent.click(tab('time'));
    scrollTo(90);
    pressEscape();
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    open('en');
    expect([selectedTabs(), content().scrollTop]).toEqual([[HELP_TEXTS.en.tabs.time], 0]);
  });

  it('モードを切り替えると、同じタブで、中身は新しいモードのものを、頭から', async () => {
    const { finishCpm } = await renderShell();
    open();
    fireEvent.click(tab('screen'));
    scrollTo(90);
    pressEscape();
    fireEvent.click(screen.getByRole('button', { name: 'CP/M' }));
    await finishCpm();
    expect(dialogOrNull()).toBeNull();
    open();
    expect(title()).toBe(HELP_TEXTS.ja.titles.cpm);
    expect([selectedTabs(), content().scrollTop]).toEqual([[HELP_TEXTS.ja.tabs.screen], 0]);
    expect(content().textContent).toContain(plain(HELP_TEXTS.ja.screen.rows.disk.text));
    expect(content().textContent).not.toContain(plain(HELP_TEXTS.ja.screen.rows.source.text));
  });
});

describe('後ろの画面', () => {
  it('読み込みの間に開いたまま、モードが切り替わっても、新しいモードの案内が開いている', async () => {
    const { finishCpm } = await renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'CP/M' }));
    const before = open();
    fireEvent.click(tab('modes'));
    await finishCpm();
    const after = dialog();
    expect(after).not.toBe(before);
    expect(after.open).toBe(true);
    expect(title()).toBe(HELP_TEXTS.ja.titles.cpm);
    expect(document.activeElement).toBe(tab('modes'));
    pressEscape();
    expect(dialogOrNull()).toBeNull();
    expect(document.activeElement).toBe(helpButton());
    expect(helpButton().isConnected).toBe(true);
  });

  it('失うものの確かめが要る切り替えなら、確かめは後ろに出て、案内は今のモードのまま。閉じると、確かめに答えられる', async () => {
    const { workbench, finishLrexos } = await renderShell('cpm');
    act(() => {
      expect(workbench.addDiskFile(0, 'NOTE.TXT', Uint8Array.of(0x41))).toMatchObject({ ok: true });
    });
    fireEvent.click(screen.getByRole('button', { name: 'LrexOS' }));
    open();
    await finishLrexos();
    const band = (): Element | null => document.querySelector('[data-mode-switch]');
    expect(dialog().open).toBe(true);
    expect(title()).toBe(HELP_TEXTS.ja.titles.cpm);
    expect(band()).not.toBeNull();
    expect(dialog().contains(band())).toBe(false);
    pressEscape();
    expect(dialogOrNull()).toBeNull();
    expect(band()).not.toBeNull();
    fireEvent.click(within(band() as HTMLElement).getByRole('button', { name: MESSAGES.ja.mode.switchConfirm }));
    open();
    expect(title()).toBe(HELP_TEXTS.ja.titles.lrexos);
  });

  it.each(MODES)('%s: 開く・タブを替える・閉じる、のどれも、ボードと画面の状態を変えない', async (mode) => {
    const { workbench, clock } = await renderShell(mode);
    act(() => workbench.step());
    const before = workbench.getSnapshot();
    const requests = clock.requestCount;
    open();
    for (const id of HELP_TABS) {
      fireEvent.click(tab(id));
    }
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    pressEscape();
    open();
    pressEscape();
    // 写しは、何かが変わるたびに新しく作られる。同じものなら、実行・履歴・ソース・ターミナル・ファイルのどれも同じ。
    expect(workbench.getSnapshot()).toBe(before);
    expect(clock.requestCount).toBe(requests);
  });

  it('連続実行中に開いても、実行は続く。画面がフレームごとに描き直されても、案内は描き直されない', async () => {
    const { workbench, clock } = await renderShell();
    act(() => workbench.run());
    open();
    act(() => clock.frames(2));
    const drawn = vi.mocked(parseHelpText);
    drawn.mockClear();
    const executed = (): number => workbench.getSnapshot().totalSteps;
    const registers = (): string | null => screen.getByRole('region', { name: 'レジスタ' }).textContent;
    const start = [executed(), registers()] as const;
    for (let frame = 0; frame < 20; frame += 1) {
      act(() => {
        clock.frame();
      });
    }
    expect(workbench.getSnapshot().running).toBe(true);
    expect(executed()).toBeGreaterThan(start[0]);
    expect(registers()).not.toBe(start[1]);
    expect(drawn).not.toHaveBeenCalled();
    // 数え方の空振りを防ぐ: タブを替えれば、描く。
    fireEvent.click(tab('screen'));
    expect(drawn).toHaveBeenCalled();
    pressEscape();
    expect(workbench.getSnapshot().running).toBe(true);
  });

  it.each(MODES)('%s: 案内の中と背景に落としたファイルは受けない。閉じれば、今までどおり受ける', async (mode) => {
    const { workbench } = await renderShell(mode);
    const file = new File([':0100000042BD\n:00000001FF\n'], 'a.hex');
    const send = (target: Element, type: string): Event => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [file], dropEffect: 'copy' } });
      act(() => {
        target.dispatchEvent(event);
      });
      return event;
    };
    const received = (): boolean =>
      screen.queryByRole('alert', { name: 'ファイルのドロップについての知らせ' }) !== null ||
      workbench.getSnapshot().program?.kind === 'hex';
    open();
    for (const target of [content(), dialog()]) {
      expect(['dragenter', 'dragover', 'drop'].map((type) => send(target, type).defaultPrevented)).toEqual([true, true, true]);
      await act(async () => {
        await file.text();
      });
      expect(received()).toBe(false);
    }
    pressEscape();
    send(document.body, 'drop');
    await waitFor(() => expect(received()).toBe(true));
  });
});
