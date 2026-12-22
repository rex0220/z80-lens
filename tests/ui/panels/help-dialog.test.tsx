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
import { HelpDialog } from '../../../src/ui/panels/HelpDialog';
import { FakeClock } from '../../helpers/fake-clock';
import { lrexosBench } from '../../helpers/lrexos-workbench';

// 使い方の案内のボタンとダイアログ（docs/architecture.md HL-3 (a)〜(g)・HL-5 (d)(e)）。3 つのモードを、ModeShell で描く。
//
// happy-dom の `<dialog>` は、`open` の属性と `close` の出来事だけを持つ。後ろを操作できないこと・Escape・真ん中に
// 出ることは、本物のブラウザで見る（HL-9）。Escape は、ブラウザがすること（`cancel` を出し、止められなければ
// `close()` を呼ぶこと）で表す。happy-dom の `close()` は、`close` をその場で出す。本物のブラウザは、後の別の仕事で
// 出すので、ここでは出さずにためておき、`deliverClose()` で届ける（どのテストも、最後には届ける）。

// 描いた回数を数えるために、印を読む関数だけを、本物を呼ぶ見張りにする。
vi.mock('../../../src/ui/model/help', async (original) => {
  const actual = await original<typeof helpModel>();
  return { ...actual, parseHelpText: vi.fn(actual.parseHelpText) };
});

const KIT = buildCpmKit(CPM_PARTS);
const MODES: readonly BoardMode[] = ['standard', 'cpm', 'lrexos'];
const CASES = MODES.flatMap((mode) => LANGS.map((lang) => [mode, lang] as const));

/** ダイアログの四角（テストの中だけの大きさ）。 */
const RECT = new DOMRect(100, 50, 400, 300);

let consoleError: ReturnType<typeof vi.spyOn>;
let showModal: ReturnType<typeof vi.spyOn>;
/** まだ届いていない `close`。 */
const closing: HTMLDialogElement[] = [];

/** ためておいた `close` を届ける。 */
function deliverClose(): void {
  act(() => {
    for (const element of closing.splice(0)) {
      element.dispatchEvent(new Event('close'));
    }
  });
}

beforeEach(() => {
  localStorage.clear();
  consoleError = vi.spyOn(console, 'error');
  showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
  vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (this: HTMLDialogElement) {
    if (this.open) {
      this.removeAttribute('open');
      closing.push(this);
    }
  });
  vi.spyOn(HTMLDialogElement.prototype, 'getBoundingClientRect').mockReturnValue(RECT);
});

afterEach(() => {
  // 遅れて届いても、開いているかも、フォーカスも変わらない。
  const before = [dialogOrNull(), document.activeElement];
  deliverClose();
  expect([dialogOrNull(), document.activeElement]).toEqual(before);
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

/** Escape で閉じる。`cancel` を止めなければ、ブラウザが `close()` を呼ぶ。 */
function pressEscape(): void {
  const element = dialog();
  act(() => {
    if (element.dispatchEvent(new Event('cancel', { cancelable: true }))) {
      element.close();
    }
  });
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
    // 後ろを操作できない開き方（`showModal`）で、1 回だけ（StrictMode が、処理を 2 回行っても）。
    expect(showModal.mock.contexts).toEqual([element]);
    expect(title()).toBe(HELP_TEXTS[lang].titles[mode]);
    expect(selectedTabs()).toEqual([HELP_TEXTS[lang].tabs.start]);
    expect(document.activeElement).toBe(tab('start', lang));
    expect(within(element).getByRole('tablist').getAttribute('aria-label')).toBe(HELP_TEXTS[lang].tabList);
  });

  it('閉じたことは、その場で 1 回だけ知らせる（遅れて届く `close` では、知らせない）', () => {
    const onClose = vi.fn();
    render(
      <HelpDialog mode="standard" lang="ja" tab="start" startTop={30} onTabChange={vi.fn()} onClose={onClose} />,
    );
    pressEscape();
    expect(onClose.mock.calls).toEqual([[30]]);
    deliverClose();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  type Point = readonly [x: number, y: number];
  const OUTSIDE: Point = [RECT.left - 10, 200];
  const INSIDE: Point = [300, 200];
  /** その場所にある要素（背景は、ダイアログの要素そのもの）。 */
  const elementAt = ([x, y]: Point): Element =>
    x >= RECT.left && x < RECT.right && y >= RECT.top && y < RECT.bottom ? content() : dialog();
  /**
   * マウスで押して、離す。クリックは、押した所と離した所の、両方を含む要素に届く。`captured` は、指とペンの動き:
   * 離した出来事が、離した所ではなく、押した所の要素に届く。
   */
  const press = (from: Point, to: Point, captured = false): void => {
    const [down, up] = [elementAt(from), elementAt(to)];
    fireEvent.pointerDown(down, { isPrimary: true, clientX: from[0], clientY: from[1] });
    fireEvent.pointerUp(captured ? down : up, { isPrimary: true, clientX: to[0], clientY: to[1] });
    fireEvent.click(down === up ? down : dialog(), { clientX: to[0], clientY: to[1] });
  };
  const closers: readonly (readonly [string, () => void])[] = [
    ['×', () => fireEvent.click(within(dialog()).getAllByRole('button', { name: '閉じる' })[0]!)],
    ['「閉じる」', () => fireEvent.click(within(dialog()).getByText('閉じる'))],
    ['背景のクリック', () => press(OUTSIDE, OUTSIDE)],
    ['Escape', pressEscape],
    ['`cancel` の無い閉じ方（守り）', () => {
      act(() => dialog().close());
      deliverClose();
    }],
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

  it('中で押して背景で離しても、背景で押して中で離しても（指でも）、中のクリックでも、閉じない', async () => {
    await renderShell();
    const element = open();
    for (const captured of [false, true]) {
      press(INSIDE, OUTSIDE, captured);
      expect(element.open).toBe(true);
      press(OUTSIDE, INSIDE, captured);
      expect(element.open).toBe(true);
    }
    press(INSIDE, INSIDE);
    expect(element.open).toBe(true);
    // 背景で押したまま終わった回の後でも、中のボタンをキーで押すと、そのボタンの動きだけ。
    press(OUTSIDE, INSIDE);
    fireEvent.click(tab('screen'));
    expect(element.open).toBe(true);
    // 前の回の印は残らない。
    press(OUTSIDE, OUTSIDE, true);
    expect(dialogOrNull()).toBeNull();
  });

  it.each([
    ['中', INSIDE, OUTSIDE, true],
    ['背景', OUTSIDE, INSIDE, false],
  ] as const)('初めの指を%sに置いているあいだに、2 本目の指が触れても、初めの指だけで決める', async (_label, first, second, stays) => {
    await renderShell();
    const element = open();
    const at = ([clientX, clientY]: Point, isPrimary: boolean) => ({ isPrimary, clientX, clientY });
    fireEvent.pointerDown(elementAt(first), at(first, true));
    fireEvent.pointerDown(elementAt(second), at(second, false));
    fireEvent.pointerUp(elementAt(second), at(second, false));
    fireEvent.pointerUp(elementAt(first), at(OUTSIDE, true));
    fireEvent.click(element, at(OUTSIDE, true));
    expect(dialogOrNull() !== null).toBe(stays);
  });

  it.each([
    ['左の外', [RECT.left - 1, 200], false],
    ['左の端', [RECT.left, 200], true],
    ['右の端', [RECT.right - 1, 200], true],
    ['右の外', [RECT.right, 200], false],
    ['上の外', [300, RECT.top - 1], false],
    ['上の端', [300, RECT.top], true],
    ['下の端', [300, RECT.bottom - 1], true],
    ['下の外', [300, RECT.bottom], false],
  ] as const)('四角の%s（%s）を押すと、開いたままか: %s', async (_label, [clientX, clientY], stays) => {
    await renderShell();
    const element = open();
    // 箱の角は丸いので、四角の中でも、ダイアログの要素そのものに届く所がある。要素ではなく、座標で決める。
    fireEvent.pointerDown(element, { isPrimary: true, clientX, clientY });
    fireEvent.pointerUp(element, { isPrimary: true, clientX, clientY });
    fireEvent.click(element, { clientX, clientY });
    expect(dialogOrNull() !== null).toBe(stays);
  });

  it.each(closers.slice(0, 4))(
    '%s で閉じた直後、`close` の出来事が届く前にモードが切り替わっても、また開かない',
    async (_label, close) => {
      const { finishCpm } = await renderShell();
      fireEvent.click(screen.getByRole('button', { name: 'CP/M' }));
      open();
      close();
      expect(closing).toHaveLength(1);
      await finishCpm();
      expect(document.querySelector('[data-control="title"]')?.textContent).toContain('CP/M');
      expect(screen.getByRole('button', { name: 'CP/M' }).getAttribute('aria-pressed')).toBe('true');
      expect(dialogOrNull()).toBeNull();
      deliverClose();
      expect(dialogOrNull()).toBeNull();
      open();
      expect(title()).toBe(HELP_TEXTS.ja.titles.cpm);
    },
  );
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

  it('クリックでボタンにフォーカスが移らないブラウザでも、クリックしたタブから、続けて ← → で替えられる', async () => {
    await renderShell();
    open();
    // `fireEvent.click` は、フォーカスを動かさない。
    fireEvent.click(tab('time'));
    expect(document.activeElement).toBe(tab('time'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(selectedTabs()).toEqual([HELP_TEXTS.ja.tabs.modes]);
    expect(document.activeElement).toBe(tab('modes'));
    // 選んでいるタブを押したときも、フォーカスはそのタブへ。
    content().focus();
    fireEvent.click(tab('modes'));
    expect(document.activeElement).toBe(tab('modes'));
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
    // 狭い幅で欄を縦に積んでも、表として、見出しも読み上げる（`display` を変えても残る `role`。見出しは隠さない）。
    const table = within(content()).getByRole('table');
    const headings = [...table.querySelectorAll('th')];
    expect(headings.map((each) => each.textContent)).toEqual([keys.columns.where, keys.columns.key, keys.columns.action]);
    expect(headings.map((each) => [each.getAttribute('role'), each.scope])).toEqual(headings.map(() => ['columnheader', 'col']));
    expect(table.getAttribute('role')).toBe('table');
    expect([...table.querySelectorAll('thead, tbody')].map((each) => each.getAttribute('role'))).toEqual(['rowgroup', 'rowgroup']);
    expect(table.querySelector('thead')?.className).toContain('max-sm:sr-only');
    expect(table.querySelectorAll('tbody > tr[role="row"]')).toHaveLength(keys.rows.length);
    expect(table.querySelectorAll('tbody td[role="cell"]')).toHaveLength(keys.rows.length * 3);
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
