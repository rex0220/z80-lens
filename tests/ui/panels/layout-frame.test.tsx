import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { LAYOUT_STORAGE_KEYS } from '../../../src/ui/browser-layout';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { App } from '../../../src/ui/App';
import { CpmApp } from '../../../src/ui/CpmApp';
import { LrexosApp } from '../../../src/ui/LrexosApp';
import { MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { hex16 } from '../../../src/ui/model/format';
import { DEBUG_LAYOUT, LEARN_LAYOUT, MODE_SLOTS, OS_LAYOUT, gridLines, regionOf } from '../../../src/ui/model/layout';
import type { BoardMode, SlotId } from '../../../src/ui/model/layout';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { FakeMedia, MEDIUM_QUERY, OS_QUERY, WIDE_QUERY } from '../../helpers/fake-media';
import { lrexosBench } from '../../helpers/lrexos-workbench';

// 1 画面の並びの枠（docs/architecture.md SU2-3 (a)〜(d)）。ブラウザへの問い合わせ（matchMedia）を偽って、
// 画面の大きさを変えたことにする。happy-dom は、位置と大きさを計算しないので、ここでは、指定と属性、
// 部品が作り直されないこと、切り替えの動きを確かめる。見た目と大きさは、実際のブラウザで見る。

const KIT = buildCpmKit(CPM_PARTS);
const WIDE = DEBUG_LAYOUT.shapes[0]!;
const MEDIUM = DEBUG_LAYOUT.shapes[1]!;
const MODES: readonly BoardMode[] = ['standard', 'cpm'];
/** 1 画面の並びの形（3 列・2 列）を確かめるモード。lrexos モードの画面も、同じ表で確かめる（S4b-5 (c)）。 */
const FRAME_MODES: readonly BoardMode[] = [...MODES, 'lrexos'];

/** 0x0000: XOR A / 0x0001: INC A / 0x0002: OUT (0x10),A / 0x0004: JR 0x0001 */
const COUNTER = `
        ORG  0x0000
START:  XOR  A
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
`;

const media = new FakeMedia();

beforeEach(() => {
  localStorage.clear();
  media.install();
});

afterEach(() => {
  cleanup();
  media.restore();
  localStorage.clear();
});

async function renderMode(mode: BoardMode, lang: Lang = 'ja'): Promise<Workbench> {
  const clock = new FakeClock();
  if (mode === 'cpm') {
    const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
    render(<CpmApp workbench={workbench} initialLang={lang} onLeave={() => undefined} />);
    return workbench;
  }
  if (mode === 'lrexos') {
    const { workbench } = lrexosBench();
    render(<LrexosApp workbench={workbench} initialLang={lang} onLeave={() => undefined} />);
    return workbench;
  }
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(COUNTER)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang={lang} />);
  return workbench;
}

function only<T extends Element>(selector: string): T {
  const elements = document.querySelectorAll<T>(selector);
  expect([selector, elements.length]).toEqual([selector, 1]);
  return elements[0]!;
}

const page = (): HTMLElement => only('[data-layout]');
const main = (): HTMLElement => only('main');
const slot = (id: SlotId): HTMLElement => only(`[data-slot="${id}"]`);
const tabLists = (): HTMLElement[] => screen.queryAllByRole('tablist');
const tabList = (region: string): HTMLElement => only(`[data-slot-tabs="${region}"]`);
const tab = (id: SlotId): HTMLElement => only(`[data-slot-tab="${id}"]`);

function tabs(region: string): HTMLElement[] {
  return within(tabList(region)).getAllByRole('tab');
}

/** 区画の切り替えの行で、選ばれているもの（`1`）と、いないもの（`0`）。 */
function selected(region: string): string {
  return tabs(region)
    .map((button) => (button.getAttribute('aria-selected') === 'true' ? '1' : '0'))
    .join('');
}

/** 見えなくしてある置き場所（画面の部品の順）。 */
function hidden(mode: BoardMode): SlotId[] {
  return MODE_SLOTS[mode].filter((id) => slot(id).hasAttribute('inert'));
}

function placement(element: HTMLElement): [string, string] {
  return [element.style.gridColumn, element.style.gridRow];
}

/**
 * 要素が、前と同じもの（作り直されていない）であること。`toEqual` は、DOM の要素を中身で比べる
 * （同じ形の別の要素でも通る）ので、1 つずつ `toBe` で比べる。
 */
function expectSame(after: readonly Element[], before: readonly Element[]): void {
  expect(after).toHaveLength(before.length);
  after.forEach((element, index) => {
    expect(element).toBe(before[index]);
  });
}

/** 逆アセンブルの、次に実行する行の番地。 */
function currentRow(): string | null {
  return only('[data-slot="disassembly"] tr[data-current="true"]').getAttribute('data-address');
}

/** LED の点き方（ビット 0〜7）を、値にする。 */
function ledValue(): number {
  let value = 0;
  for (let bit = 0; bit < 8; bit += 1) {
    const on = only(`[data-slot="devices"] [data-led="${String(bit)}"]`).getAttribute('data-on');
    expect(['true', 'false']).toContain(on);
    if (on === 'true') {
      value |= 1 << bit;
    }
  }
  return value;
}

/** 中に Tab で入るもの（ボタン・入力）が無い置き場所。1 画面の並びで、見えているあいだ、Tab の順に入る。 */
const FOCUSABLE: ReadonlySet<SlotId> = new Set<SlotId>(['cpu', 'stack']);
/** 過去の位置で、中のボタンが止まる置き場所。過去の位置のあいだだけ、FOCUSABLE と同じに扱う。 */
const FOCUSABLE_IN_PAST: ReadonlySet<SlotId> = new Set<SlotId>(['devices', 'disk']);

/**
 * 置き場所の `tabindex` の属性（happy-dom の `tabIndex` は、属性が無くても -1 を返すので、属性で見る）。
 * 1 画面の並びでは、Tab の順に入るものが '0'、ほかは '-1'。縦に積む並びでは、付けない（null）。
 */
const slotTabIndex = (id: SlotId): string | null => slot(id).getAttribute('tabindex');

const PAGE_STACKED = 'mx-auto flex min-h-screen max-w-[112rem] flex-col p-3 [&>*+*]:mt-3';
const PAGE_FRAME = 'relative mx-auto flex h-dvh max-w-[112rem] flex-col overflow-hidden p-3 [&>*+*]:mt-3';
// 置き場所は、中の要素の位置の基準（区画の外に置かれた要素が、ページをスクロールできるようにしないように）。
const BASE = 'relative min-h-0 min-w-0 overflow-auto';
const GROUP = `${BASE} grid content-start gap-3`;

describe.each(MODES)('縦に積む並びのまま（%s）', (mode) => {
  it('どの条件にも当てはまらなければ、縦に積む並び', async () => {
    await renderMode(mode);
    expect(page().getAttribute('data-layout')).toBe('stacked');
    // 選んだ並びは、既定のデバッグ用（画面に入らないので、縦に積んでいる）。
    expect(page().getAttribute('data-layout-choice')).toBe('debug');
    expect(page().getAttribute('class')).toBe(PAGE_STACKED);
    expect(main().getAttribute('class')).toBe('flex flex-col gap-3');
    expect(main().hasAttribute('style')).toBe(false);
    expect(tabLists()).toHaveLength(0);
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
    expect(document.querySelectorAll('[role="tabpanel"]')).toHaveLength(0);
  });

  it('問い合わせの口が無い環境では、縦に積む並び', async () => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: undefined });
    await renderMode(mode);
    expect(page().getAttribute('data-layout')).toBe('stacked');
    expect(page().getAttribute('class')).toBe(PAGE_STACKED);
  });
});

interface Expected {
  readonly id: SlotId;
  readonly className: string;
  /** 切り替えて見る区画なら、その区画の名前。 */
  readonly tabbed?: string;
}

const EXPECTED: Readonly<Record<BoardMode, readonly Expected[]>> = {
  standard: [
    { id: 'explain', className: BASE },
    { id: 'source', className: `${BASE} mt-10`, tabbed: 'main' },
    { id: 'disassembly', className: BASE },
    { id: 'cpu', className: GROUP },
    { id: 'terminal', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'devices', className: `${GROUP} mt-10 invisible`, tabbed: 'side' },
    { id: 'screen', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'memory', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'stack', className: `${BASE} mt-10`, tabbed: 'side' },
  ],
  cpm: [
    { id: 'explain', className: BASE },
    { id: 'source', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'disassembly', className: BASE },
    { id: 'cpu', className: GROUP },
    { id: 'terminal', className: `${BASE} mt-10`, tabbed: 'main' },
    { id: 'devices', className: `${GROUP} mt-10 invisible`, tabbed: 'side' },
    { id: 'disk', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'memory', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'stack', className: `${BASE} mt-10`, tabbed: 'side' },
  ],
  lrexos: [
    { id: 'explain', className: BASE },
    { id: 'source', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'disassembly', className: BASE },
    { id: 'cpu', className: GROUP },
    { id: 'terminal', className: `${BASE} mt-10`, tabbed: 'main' },
    { id: 'devices', className: `${GROUP} mt-10 invisible`, tabbed: 'side' },
    { id: 'files', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'memory', className: `${BASE} mt-10 invisible`, tabbed: 'main' },
    { id: 'stack', className: `${BASE} mt-10`, tabbed: 'side' },
  ],
};

/** 置き場所の入る区画（3 列の形。設計の図のとおり）。 */
const REGION: Readonly<Record<SlotId, string>> = {
  explain: 'explain',
  source: 'main',
  disassembly: 'code',
  cpu: 'cpu',
  terminal: 'main',
  devices: 'side',
  screen: 'main',
  disk: 'main',
  files: 'main',
  memory: 'main',
  stack: 'side',
};

/** 切り替えの行の文（日本語）。区画ごとに、表の順。 */
const TAB_LABELS: Readonly<Record<BoardMode, Readonly<Record<string, readonly string[]>>>> = {
  standard: { main: ['ソース', 'UART ターミナル', 'メモリ', '画面とキー'], side: ['スタック', 'デバイス'] },
  cpm: { main: ['UART ターミナル', 'メモリ', 'ディスク', 'ソース'], side: ['スタック', 'デバイス'] },
  lrexos: { main: ['UART ターミナル', 'メモリ', 'ファイル', 'ソース'], side: ['スタック', 'デバイス'] },
};

/** 切り替えの行を、すぐ前に置く置き場所（画面の部品の順で、区画の初めのもの）。 */
const LEADING: Readonly<Record<string, SlotId>> = { main: 'source', side: 'devices' };

describe.each(FRAME_MODES)('1 画面の並び: 3 列の形（%s）', (mode) => {
  beforeEach(() => {
    media.install([WIDE_QUERY]);
  });

  it('ページの入れ物は画面の高さ。<main> は、表の列と行を持つ格子', async () => {
    await renderMode(mode);
    expect(page().getAttribute('data-layout')).toBe('wide');
    expect(page().getAttribute('class')).toBe(PAGE_FRAME);
    expect(main().getAttribute('class')).toBe('grid min-h-0 flex-1 gap-3');
    expect(main().style.gridTemplateColumns).toBe('minmax(0, 1fr) 22rem 39rem');
    // 解説の行は、中身の高さ。ただし、区画全体の 45% まで。
    expect(main().style.gridTemplateRows).toBe('fit-content(45%) minmax(0, 1fr) minmax(0, 1fr)');
    // ヘッダーと <main> は、今までどおり、ページの入れ物の直接の中身。
    expect(Array.from(page().children, (child) => child.tagName)).toEqual(['HEADER', 'MAIN']);
  });

  it('段の入れ物は箱を作らず、置き場所が、表の区画に入る', async () => {
    await renderMode(mode);
    const rows = Array.from(main().children).filter(
      (child) => !child.hasAttribute('data-slot') && !child.hasAttribute('data-slot-tabs'),
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.getAttribute('class')).toBe('contents');
    }
    expect(EXPECTED[mode].map((expected) => expected.id)).toEqual(MODE_SLOTS[mode]);
    for (const expected of EXPECTED[mode]) {
      const element = slot(expected.id);
      const region = regionOf(WIDE, mode, expected.id);
      expect([expected.id, element.getAttribute('class')]).toEqual([expected.id, expected.className]);
      expect([expected.id, region?.id]).toEqual([expected.id, REGION[expected.id]]);
      expect([expected.id, ...placement(element)]).toEqual([
        expected.id,
        gridLines(region!.column),
        gridLines(region!.row),
      ]);
    }
    // 表から引いた値が、設計の図のとおりであること（左の列の下 2 行、中の列の上 2 行、右の列の全部）。
    expect(placement(slot('explain'))).toEqual(['1 / 2', '1 / 2']);
    expect(placement(slot('terminal'))).toEqual(['1 / 2', '2 / 4']);
    expect(placement(slot('disassembly'))).toEqual(['2 / 3', '1 / 3']);
    expect(placement(slot('stack'))).toEqual(['2 / 3', '3 / 4']);
    expect(placement(slot('cpu'))).toEqual(['3 / 4', '1 / 4']);
  });

  it('切り替えて見る区画の置き場所は、タブの中身。選ばれていないものは、見えず、フォーカスが入らない', async () => {
    await renderMode(mode);
    for (const expected of EXPECTED[mode]) {
      const element = slot(expected.id);
      const shown = !expected.className.endsWith(' invisible');
      expect([expected.id, element.hasAttribute('inert')]).toEqual([expected.id, !shown]);
      // 置き場所は、フォーカスを受けられる（形が変わった時の、フォーカスの移し先）。中に Tab で入るものの
      // 無い置き場所は、見えているあいだ、Tab の順にも入る。
      expect([expected.id, slotTabIndex(expected.id)]).toEqual([
        expected.id,
        FOCUSABLE.has(expected.id) && shown ? '0' : '-1',
      ]);
      if (expected.tabbed === undefined) {
        expect([expected.id, element.getAttributeNames().sort()]).toEqual([
          expected.id,
          ['class', 'data-slot', 'style', 'tabindex'],
        ]);
        continue;
      }
      expect([expected.id, element.getAttribute('role')]).toEqual([expected.id, 'tabpanel']);
      const button = tab(expected.id);
      expect(tabList(expected.tabbed).contains(button)).toBe(true);
      expect(element.getAttribute('aria-labelledby')).toBe(button.id);
      expect(button.getAttribute('aria-controls')).toBe(element.id);
      expect(document.getElementById(element.id)).toBe(element);
      expect(document.getElementById(button.id)).toBe(button);
      expect(button.getAttribute('aria-selected')).toBe(String(shown));
      expect(button.tabIndex).toBe(shown ? 0 : -1);
    }
    const ids = Array.from(document.querySelectorAll('[id]'), (element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('切り替えの行は 2 つ。区画の上に、区画の初めの置き場所のすぐ前に置く。文は、パネルの見出し', async () => {
    await renderMode(mode);
    expect(tabLists().map((list) => list.getAttribute('data-slot-tabs'))).toEqual(['main', 'side']);
    // 行の名前（読み上げ）は、区画ごとに違う（docs/architecture.md SU3-3 (e)）。
    const names: Readonly<Record<string, string>> = { main: '主なパネルの切り替え', side: 'ほかのパネルの切り替え' };
    for (const region of ['main', 'side']) {
      const list = tabList(region);
      const leading = slot(LEADING[region]!);
      expect(list.getAttribute('aria-label')).toBe(names[region]);
      expect(list.nextElementSibling).toBe(leading);
      expect(placement(list)).toEqual(placement(leading));
      expect(list.getAttribute('class')).toBe(
        'flex h-8 min-w-0 gap-1 self-start overflow-x-auto rounded-lg border border-line bg-panel p-1 [scrollbar-width:none]',
      );
      expect(tabs(region).map((button) => button.textContent)).toEqual(TAB_LABELS[mode][region]);
      expect(tabs(region).every((button) => button.tagName === 'BUTTON' && button.getAttribute('type') === 'button')).toBe(
        true,
      );
    }
    expect(selected('main')).toBe('1000');
    expect(selected('side')).toBe('10');
    // 選ばれているボタンと、いないボタンの見た目。
    expect(tabs('side').map((button) => button.getAttribute('class'))).toEqual([
      'shrink-0 rounded px-2 text-xs font-semibold whitespace-nowrap bg-raised text-ink shadow-[inset_0_-2px_0_var(--color-accent)]',
      'shrink-0 rounded px-2 text-xs font-semibold whitespace-nowrap text-muted hover:bg-raised hover:text-ink',
    ]);
  });

  it('英語の画面では、切り替えの行の名前と文も英語', async () => {
    await renderMode(mode, 'en');
    const en = MESSAGES.en;
    expect(tabLists().map((list) => list.getAttribute('aria-label'))).toEqual(['Main panels', 'Other panels']);
    expect(tabs('side').map((button) => button.textContent)).toEqual([en.stackPanel.title, 'Devices']);
    expect(tabs('main').map((button) => button.textContent)).toEqual(
      mode === 'standard'
        ? [en.source.title, en.terminal.title, en.memoryPanel.title, en.screen.title]
        : mode === 'cpm'
          ? [en.terminal.title, en.memoryPanel.title, en.disk.title, en.source.title]
          : [en.terminal.title, en.memoryPanel.title, en.files.title, en.source.title],
    );
  });

  it('ボタンを押すと、その置き場所だけが見える（ほかの区画は、変わらない）', async () => {
    await renderMode(mode);
    const before = hidden(mode);
    fireEvent.click(tab('memory'));
    expect(slot('memory').hasAttribute('inert')).toBe(false);
    expect(slot('memory').getAttribute('class')).toBe(`${BASE} mt-10`);
    expect(hidden(mode)).toEqual(MODE_SLOTS[mode].filter((id) => (before.includes(id) || regionOf(WIDE, mode, id)?.id === 'main') && id !== 'memory'));
    expect(selected('main')).toBe(mode === 'standard' ? '0010' : '0100');
    expect(selected('side')).toBe('10');
    expect(tab('memory').tabIndex).toBe(0);

    fireEvent.click(tab('devices'));
    expect(selected('side')).toBe('01');
    expect(slot('devices').hasAttribute('inert')).toBe(false);
    expect(slot('devices').getAttribute('class')).toBe(`${GROUP} mt-10`);
    expect(slot('stack').hasAttribute('inert')).toBe(true);
    expect(slot('stack').getAttribute('class')).toBe(`${BASE} mt-10 invisible`);
    // 左の区画は、そのまま。
    expect(slot('memory').hasAttribute('inert')).toBe(false);

    // 選ばれているボタンを押しても、変わらない。
    fireEvent.click(tab('memory'));
    expect(selected('main')).toBe(mode === 'standard' ? '0010' : '0100');
  });

  it('左右の矢印・Home・End で、選ぶものとフォーカスが移る（端では、反対の端へ）', async () => {
    await renderMode(mode);
    const order = [...WIDE.regions.find((region) => region.id === 'main')!.slots[mode]];
    const press = (key: string): boolean => fireEvent.keyDown(document.activeElement ?? document.body, { key });
    const current = (): string | null | undefined => document.activeElement?.getAttribute('data-slot-tab');
    act(() => tab(order[0]!).focus());

    expect(press('ArrowRight')).toBe(false);
    expect(current()).toBe(order[1]);
    expect(selected('main')).toBe('0100');
    expect(slot(order[1]!).hasAttribute('inert')).toBe(false);
    expect(slot(order[0]!).hasAttribute('inert')).toBe(true);

    press('End');
    expect(current()).toBe(order[3]);
    expect(selected('main')).toBe('0001');
    press('ArrowRight');
    expect(current()).toBe(order[0]);
    expect(selected('main')).toBe('1000');
    press('ArrowLeft');
    expect(current()).toBe(order[3]);
    press('ArrowLeft');
    expect(current()).toBe(order[2]);
    expect(selected('main')).toBe('0010');
    press('Home');
    expect(current()).toBe(order[0]);
    expect(selected('main')).toBe('1000');
    // ほかの区画は、動かない。
    expect(selected('side')).toBe('10');
  });

  it('ほかのキーと、修飾キーを押しながらのキーは、何もしない', async () => {
    await renderMode(mode);
    const first = tabs('main')[0]!;
    act(() => first.focus());
    for (const init of [
      { key: 'ArrowDown' },
      { key: 'ArrowUp' },
      { key: 'a' },
      { key: 'ArrowRight', altKey: true },
      { key: 'ArrowRight', ctrlKey: true },
      { key: 'ArrowRight', metaKey: true },
      { key: 'End', shiftKey: true },
    ]) {
      // 既定の動きを止めていない（true が返る）。
      expect([init, fireEvent.keyDown(first, init)]).toEqual([init, true]);
      expect(selected('main')).toBe('1000');
      expect(document.activeElement).toBe(first);
    }
  });
});

/** 2 列の形の、切り替えの行の文（日本語）。表の順。 */
const MEDIUM_TAB_LABELS: Readonly<Record<BoardMode, readonly string[]>> = {
  standard: ['ソース', '逆アセンブル', 'UART ターミナル', 'メモリ', 'スタック', 'デバイス', '画面とキー'],
  cpm: ['UART ターミナル', '逆アセンブル', 'メモリ', 'スタック', 'デバイス', 'ディスク', 'ソース'],
  lrexos: ['UART ターミナル', '逆アセンブル', 'メモリ', 'スタック', 'デバイス', 'ファイル', 'ソース'],
};

describe.each(FRAME_MODES)('1 画面の並び: 2 列の形（%s）', (mode) => {
  // 幅 1280〜1439 px の画面（デバッグ用の 2 列の条件にだけ当てはまる。1440 px からは、OS 用の条件にも当てはまる）。
  beforeEach(() => {
    media.install([MEDIUM_QUERY]);
  });

  /** 始めに選ばれている置き場所（標準モードはソース、CP/M モードはターミナル）。 */
  const first: SlotId = mode === 'standard' ? 'source' : 'terminal';

  it('<main> は 2 列の格子。左の列に、解説と、切り替えて見る区画。右の列に、フラグとレジスタ', async () => {
    await renderMode(mode);
    expect(page().getAttribute('data-layout')).toBe('medium');
    expect(page().getAttribute('class')).toBe(PAGE_FRAME);
    expect(main().getAttribute('class')).toBe('grid min-h-0 flex-1 gap-3');
    expect(main().style.gridTemplateColumns).toBe('minmax(0, 1fr) 39rem');
    expect(main().style.gridTemplateRows).toBe('fit-content(45%) minmax(0, 1fr)');
    for (const id of MODE_SLOTS[mode]) {
      const element = slot(id);
      const region = regionOf(MEDIUM, mode, id)!;
      const expected =
        id === 'explain' ? ['explain', '1 / 2', '1 / 2'] : id === 'cpu' ? ['cpu', '2 / 3', '1 / 3'] : ['main', '1 / 2', '2 / 3'];
      expect([id, region.id, ...placement(element)]).toEqual([id, ...expected]);
      const group = id === 'cpu' || id === 'devices' ? GROUP : BASE;
      const className =
        region.id === 'main' ? `${group} mt-10${id === first ? '' : ' invisible'}` : group;
      expect([id, element.getAttribute('class')]).toEqual([id, className]);
      expect([id, element.hasAttribute('inert')]).toEqual([id, region.id === 'main' && id !== first]);
      expect([id, element.getAttribute('role')]).toEqual([id, region.id === 'main' ? 'tabpanel' : null]);
    }
  });

  it('切り替えの行は 1 つ（7 つの置き場所）。ソースの置き場所のすぐ前に置く', async () => {
    await renderMode(mode);
    expect(tabLists().map((list) => list.getAttribute('data-slot-tabs'))).toEqual(['main']);
    const list = tabList('main');
    expect(list.getAttribute('aria-label')).toBe('主なパネルの切り替え');
    expect(list.nextElementSibling).toBe(slot('source'));
    expect(placement(list)).toEqual(['1 / 2', '2 / 3']);
    expect(tabs('main').map((button) => button.textContent)).toEqual(MEDIUM_TAB_LABELS[mode]);
    expect(selected('main')).toBe('1000000');
    for (const id of MEDIUM.regions.find((region) => region.id === 'main')!.slots[mode]) {
      expect(tab(id).getAttribute('aria-controls')).toBe(slot(id).id);
      expect(slot(id).getAttribute('aria-labelledby')).toBe(tab(id).id);
    }
  });

  it('ボタンとキーで、7 つのどれでも選べる', async () => {
    await renderMode(mode);
    fireEvent.click(tab('stack'));
    expect(hidden(mode)).toEqual(MODE_SLOTS[mode].filter((id) => !['explain', 'cpu', 'stack'].includes(id)));
    act(() => tab('stack').focus());
    fireEvent.keyDown(tab('stack'), { key: 'End' });
    const last = MEDIUM.regions.find((region) => region.id === 'main')!.slots[mode][6]!;
    expect(document.activeElement).toBe(tab(last));
    expect(selected('main')).toBe('0000001');
    fireEvent.keyDown(tab(last), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tab(first));
    expect(selected('main')).toBe('1000000');
  });

  it('見えていない逆アセンブルは、Step しても前のまま。選ぶと、その時の値になる', async () => {
    const workbench = await renderMode(mode);
    // 始めに選ばれていない置き場所のうち、Step で変わるもの（次に実行する行の印）。
    const before = slot('disassembly').innerHTML;
    const pcBefore = hex16(workbench.getSnapshot().cpu.PC);
    expect(currentRow()).toBe(pcBefore);
    act(() => {
      workbench.step();
    });
    expect(slot('disassembly').innerHTML).toBe(before);
    expect(currentRow()).toBe(pcBefore);
    fireEvent.click(tab('disassembly'));
    expect(slot('disassembly').innerHTML).not.toBe(before);
    // 選んだ時の値（次に実行する行の印は、今の PC の行）。
    const pc = hex16(workbench.getSnapshot().cpu.PC);
    expect(pc).not.toBe(pcBefore);
    expect(currentRow()).toBe(pc);
  });
});

describe.each(MODES)('3 列の形 ⇔ 2 列の形（%s）', (mode) => {
  const both = [WIDE_QUERY, MEDIUM_QUERY];

  it('形が変わっても、部品は同じ。区画の中で選んだものは、新しい形でも選ばれている', async () => {
    media.install(both);
    await renderMode(mode);
    expect(page().getAttribute('data-layout')).toBe('wide');
    const slots = MODE_SLOTS[mode].map(slot);
    const sections = Array.from(main().querySelectorAll('section'));
    fireEvent.click(tab('memory'));
    fireEvent.click(tab('devices'));

    media.set([MEDIUM_QUERY]);
    expect(page().getAttribute('data-layout')).toBe('medium');
    expectSame(MODE_SLOTS[mode].map(slot), slots);
    expectSame(Array.from(main().querySelectorAll('section')), sections);
    // 2 列の形では、区画は 1 つ。後から選んだデバイスが、選ばれている。
    expect(tab('devices').getAttribute('aria-selected')).toBe('true');
    expect(hidden(mode)).toEqual(MODE_SLOTS[mode].filter((id) => !['explain', 'cpu', 'devices'].includes(id)));

    media.set(both);
    expect(page().getAttribute('data-layout')).toBe('wide');
    expectSame(MODE_SLOTS[mode].map(slot), slots);
    // 3 列の形に戻ると、左の区画はメモリ、中の列の下の区画はデバイス。
    expect(tab('memory').getAttribute('aria-selected')).toBe('true');
    expect(tab('devices').getAttribute('aria-selected')).toBe('true');
    expect(slot('memory').hasAttribute('inert')).toBe(false);
    expect(slot('devices').hasAttribute('inert')).toBe(false);
  });

  it('3 列の形で、いつも見えている逆アセンブルにフォーカスがあれば、2 列の形でも、逆アセンブルを選ぶ', async () => {
    media.install(both);
    await renderMode(mode);
    const button = within(slot('disassembly')).getAllByRole('button')[0]!;
    act(() => button.focus());
    media.set([MEDIUM_QUERY]);
    expect(slot('disassembly').hasAttribute('inert')).toBe(false);
    expect(tab('disassembly').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(button);
  });

  it('切り替えのボタンにあったフォーカスは、新しい形の、同じ置き場所のボタンへ移る', async () => {
    media.install(both);
    await renderMode(mode);
    // 3 列の形の、中の列の下の区画（スタック｜デバイス）のボタン。2 列の形では、左の区画の行に入る。
    fireEvent.click(tab('devices'));
    act(() => tab('devices').focus());
    const wideTab = tab('devices');
    expect(tabList('side').contains(wideTab)).toBe(true);

    media.set([MEDIUM_QUERY]);
    const mediumTab = tab('devices');
    expect(mediumTab).not.toBe(wideTab);
    expect(tabList('main').contains(mediumTab)).toBe(true);
    expect(document.activeElement).toBe(mediumTab);
    expect(mediumTab.getAttribute('aria-selected')).toBe('true');

    // 逆の向き。2 列の形でスタックを選んで、3 列の形へ。
    fireEvent.keyDown(mediumTab, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tab('stack'));
    media.set(both);
    expect(tabList('side').contains(tab('stack'))).toBe(true);
    expect(document.activeElement).toBe(tab('stack'));
    expect(tab('stack').getAttribute('aria-selected')).toBe('true');
  });

  it('新しい形に、同じ置き場所のボタンが無ければ（1 つだけの区画）、置き場所そのものへ移す。後から、奪い返さない', async () => {
    media.install([MEDIUM_QUERY]);
    const workbench = await renderMode(mode);
    // 2 列の形では、逆アセンブルは、左の区画の切り替えの中。3 列の形では、1 つだけの区画。
    fireEvent.click(tab('disassembly'));
    act(() => tab('disassembly').focus());
    const target = slot('disassembly');

    media.set(both);
    expect(document.querySelector('[data-slot-tab="disassembly"]')).toBeNull();
    expect(slot('disassembly')).toBe(target);
    expect(target.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(target);

    // 利用者が、別の所へ移したフォーカスは、描き直しや、選び直しで、奪い返さない。
    act(() => tab('memory').focus());
    fireEvent.click(tab('memory'));
    act(() => {
      workbench.step();
    });
    expect(document.activeElement).toBe(tab('memory'));
    media.set(both);
    expect(document.activeElement).toBe(tab('memory'));
  });

  it('中に Tab で入るものの無い置き場所（フラグとレジスタ、スタック）は、見えているあいだ、Tab の順に入る', async () => {
    media.install([MEDIUM_QUERY]);
    await renderMode(mode);
    expect(slotTabIndex('cpu')).toBe('0');
    expect(slotTabIndex('stack')).toBe('-1');
    fireEvent.click(tab('stack'));
    expect(slotTabIndex('stack')).toBe('0');
    expect(slot('stack').getAttribute('role')).toBe('tabpanel');
    for (const id of MODE_SLOTS[mode].filter((name) => !FOCUSABLE.has(name))) {
      expect([id, slotTabIndex(id)]).toEqual([id, '-1']);
    }
    // 縦に積む並びでは、置き場所にフォーカスは入らない（v1.8.0 と同じ）。
    media.set([]);
    for (const id of MODE_SLOTS[mode]) {
      expect([id, slotTabIndex(id)]).toEqual([id, null]);
    }
  });

  it.each([
    ['3 列', true],
    ['2 列', false],
  ] as const)(
    '過去の位置では、中のボタンが止まる置き場所（デバイス、ディスク）も、見えているあいだ、Tab の順に入る（%s の形）',
    async (_name, wide) => {
      media.install(wide ? both : [MEDIUM_QUERY]);
      const workbench = await renderMode(mode);
      const pastSlots = MODE_SLOTS[mode].filter((id) => FOCUSABLE_IN_PAST.has(id));
      expect(pastSlots).toEqual(mode === 'cpm' ? ['devices', 'disk'] : ['devices']);
      const dips = (): HTMLButtonElement[] =>
        Array.from(slot('devices').querySelectorAll<HTMLButtonElement>('[data-dip]'));
      /** すべての置き場所の属性。区画の切り替えのボタンを 1 つずつ押して、見えている時と、いない時を見る。 */
      const checkAll = (past: boolean): void => {
        const check = (): void => {
          for (const id of MODE_SLOTS[mode]) {
            const shown = !slot(id).hasAttribute('inert');
            const inOrder = shown && (FOCUSABLE.has(id) || (past && FOCUSABLE_IN_PAST.has(id)));
            expect([id, slotTabIndex(id)]).toEqual([id, inOrder ? '0' : '-1']);
          }
        };
        check();
        for (const button of document.querySelectorAll<HTMLElement>('[data-slot-tab]')) {
          fireEvent.click(button);
          check();
        }
      };

      // 最新の位置: DIP スイッチ（ディスクの操作）が押せるので、置き場所は Tab の順に入らない。
      fireEvent.click(tab('devices'));
      expect(dips()).toHaveLength(8);
      expect(dips().filter((button) => button.disabled)).toEqual([]);
      checkAll(false);

      act(() => {
        workbench.step();
        workbench.step();
        workbench.stepBack();
      });
      fireEvent.click(tab('devices'));
      expect(dips()).toHaveLength(8);
      expect(dips().filter((button) => !button.disabled)).toEqual([]);
      checkAll(true);
      // 空回りしていないこと: 選べば、見えて、Tab の順に入る。
      for (const id of pastSlots) {
        const button = document.querySelector<HTMLElement>(`[data-slot-tab="${id}"]`);
        if (button !== null) {
          fireEvent.click(button);
        }
        expect([id, slot(id).hasAttribute('inert'), slotTabIndex(id)]).toEqual([id, false, '0']);
      }
      // 縦に積む並びでは、過去の位置でも、置き場所にフォーカスは入らない（v1.8.0 と同じ）。
      media.set([]);
      for (const id of MODE_SLOTS[mode]) {
        expect([id, slotTabIndex(id)]).toEqual([id, null]);
      }
    },
  );
});

describe.each(MODES)('並びが切り替わっても、部品は同じ（%s）', (mode) => {
  it('縦に積む並び ⇔ 1 画面の並びで、置き場所とパネルが作り直されない', async () => {
    await renderMode(mode);
    const slots = MODE_SLOTS[mode].map(slot);
    const sections = Array.from(main().querySelectorAll('section'));
    const header = only('[data-layout] > header');
    const rest = only('[data-control="rest"]');

    media.set([WIDE_QUERY]);
    expect(page().getAttribute('data-layout')).toBe('wide');
    expectSame(MODE_SLOTS[mode].map(slot), slots);
    expectSame(Array.from(main().querySelectorAll('section')), sections);
    expect(only('[data-layout] > header')).toBe(header);
    expect(only('[data-control="rest"]')).toBe(rest);

    fireEvent.click(tab('memory'));
    media.set([]);
    expect(page().getAttribute('data-layout')).toBe('stacked');
    expectSame(MODE_SLOTS[mode].map(slot), slots);
    expectSame(Array.from(main().querySelectorAll('section')), sections);
    expect(tabLists()).toHaveLength(0);
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
    // 縦に積む並びの指定に戻る（位置の指定も、消える）。
    expect(slot('memory').getAttribute('class')).toBe('min-w-0');
    expect(slot('memory').getAttributeNames().sort()).toEqual(['class', 'data-slot']);
    expect(page().getAttribute('class')).toBe(PAGE_STACKED);
    expect(main().getAttribute('class')).toBe('flex flex-col gap-3');
    expect(main().style.gridTemplateColumns).toBe('');
  });

  it('パネルの表示の状態（メモリの番地の欄、解説の開閉、検索の欄）が残る。区画の中の選択も残る', async () => {
    await renderMode(mode);
    const t = MESSAGES.ja;
    const address = within(slot('memory')).getAllByRole('textbox')[0] as HTMLInputElement;
    fireEvent.change(address, { target: { value: '12AB' } });
    const follow = within(slot('memory')).getByRole('checkbox', { name: t.memoryPanel.follow }) as HTMLInputElement;
    expect(follow.checked).toBe(true);
    fireEvent.click(follow);
    expect(follow.checked).toBe(false);
    const explain = within(slot('explain')).getByRole('button', { name: t.explainPanel.title });
    fireEvent.click(explain);
    expect(explain.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: t.historySearch.toggle }));
    const searchField = within(only('[data-history="search"]')).getAllByRole('textbox')[0] as HTMLInputElement;
    fireEvent.change(searchField, { target: { value: '0042' } });

    media.set([WIDE_QUERY]);
    // メモリは、見えていない置き場所の中。
    expect(slot('memory').hasAttribute('inert')).toBe(true);
    expect(address.isConnected).toBe(true);
    expect(address.value).toBe('12AB');
    expect(follow.isConnected).toBe(true);
    expect(follow.checked).toBe(false);
    expect(explain.getAttribute('aria-expanded')).toBe('false');
    expect(searchField.isConnected).toBe(true);
    expect(searchField.value).toBe('0042');

    fireEvent.click(tab('memory'));
    expect(address.value).toBe('12AB');
    media.set([MEDIUM_QUERY]);
    expect(within(slot('memory')).getAllByRole('textbox')[0]).toBe(address);
    expect(follow.checked).toBe(false);
    media.set([]);
    expect(address.isConnected).toBe(true);
    expect(address.value).toBe('12AB');
    expect(within(slot('memory')).getByRole('checkbox', { name: t.memoryPanel.follow })).toBe(follow);
    expect(follow.checked).toBe(false);
    expect(searchField.value).toBe('0042');
    // もう一度 1 画面の並びにすると、前に選んだメモリが、選ばれている。
    media.set([WIDE_QUERY]);
    expect(slot('memory').hasAttribute('inert')).toBe(false);
    expect(tab('memory').getAttribute('aria-selected')).toBe('true');
  });

  it('フォーカスのあるものが、見えなくなる置き場所の中にあれば、その置き場所を選ぶ', async () => {
    await renderMode(mode);
    // 始めに選ばれない置き場所（左の区画のメモリ、中の列のデバイス）。
    const address = within(slot('memory')).getAllByRole('textbox')[0] as HTMLInputElement;
    act(() => address.focus());
    media.set([WIDE_QUERY]);
    expect(slot('memory').hasAttribute('inert')).toBe(false);
    expect(tab('memory').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(address);
    // ほかの区画は、始めの選択のまま。
    expect(selected('side')).toBe('10');

    media.set([]);
    const dip = within(slot('devices')).getAllByRole('switch')[0]!;
    act(() => dip.focus());
    media.set([WIDE_QUERY]);
    expect(slot('devices').hasAttribute('inert')).toBe(false);
    expect(selected('side')).toBe('01');
    expect(document.activeElement).toBe(dip);
    // 前に選んだメモリも、そのまま。
    expect(tab('memory').getAttribute('aria-selected')).toBe('true');
  });

  it('前に選んだものと同じ区画の、別の置き場所にフォーカスがあれば、フォーカスのある方を選ぶ', async () => {
    media.install([WIDE_QUERY]);
    await renderMode(mode);
    fireEvent.click(tab('memory'));
    media.set([]);
    const input = within(slot('terminal')).getByLabelText(MESSAGES.ja.terminal.input);
    act(() => input.focus());
    media.set([WIDE_QUERY]);
    expect(slot('terminal').hasAttribute('inert')).toBe(false);
    expect(tab('terminal').getAttribute('aria-selected')).toBe('true');
    expect(slot('memory').hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(input);
  });

  it('そのモードにだけある置き場所（画面とキー / ディスク）でも、フォーカスのある置き場所を選ぶ', async () => {
    await renderMode(mode);
    const own: SlotId = mode === 'standard' ? 'screen' : 'disk';
    const button = within(slot(own)).getAllByRole('button')[0]!;
    act(() => button.focus());
    media.set([WIDE_QUERY]);
    expect(slot(own).hasAttribute('inert')).toBe(false);
    expect(tab(own).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(button);
  });

  it('フォーカスが置き場所の外にあれば、選択は変えない', async () => {
    await renderMode(mode);
    const step = screen.getByRole('button', { name: 'Step' });
    act(() => step.focus());
    media.set([WIDE_QUERY]);
    expect(selected('main')).toBe('1000');
    expect(selected('side')).toBe('10');
    expect(document.activeElement).toBe(step);
  });

  it('切り替えのボタンにフォーカスがあるまま、縦に積む並びになったら、その置き場所を選んだことにする', async () => {
    media.install([WIDE_QUERY]);
    await renderMode(mode);
    // 選ばれていないボタンにも、プログラムからはフォーカスを置ける。
    act(() => tab('memory').focus());
    expect(tab('memory').getAttribute('aria-selected')).toBe('false');
    media.set([]);
    expect(tabLists()).toHaveLength(0);
    media.set([WIDE_QUERY]);
    expect(tab('memory').getAttribute('aria-selected')).toBe('true');
    expect(slot('memory').hasAttribute('inert')).toBe(false);
  });
});

describe('CP/M モード: 両方のドライブにファイルが無いとき（過去の位置で、ディスクの中に Tab で入るものが無くなる）', () => {
  it.each([
    ['3 列', [WIDE_QUERY, MEDIUM_QUERY]],
    ['2 列', [MEDIUM_QUERY]],
  ] as const)('過去の位置では、ディスクの置き場所が、見えているあいだ、Tab の順に入る（%s の形）', (_name, queries) => {
    media.install(queries);
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: KIT });
    expect(workbench.resetDisk(0, 'blank')).toBe(true);
    expect(workbench.resetDisk(1, 'blank')).toBe(true);
    render(<CpmApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />);
    const disk = slot('disk');
    const buttons = (): HTMLButtonElement[] => Array.from(disk.querySelectorAll<HTMLButtonElement>('button'));
    const expectEmpty = (): void => {
      expect(disk.querySelectorAll('[data-disk-drive]')).toHaveLength(2);
      expect(disk.querySelectorAll('[data-disk-files="none"]')).toHaveLength(2);
      expect(disk.querySelectorAll('[data-disk-save-file]')).toHaveLength(0);
    };

    // 最新の位置: ディスクの操作が押せるので、置き場所は Tab の順に入らない。
    fireEvent.click(tab('disk'));
    expectEmpty();
    expect(buttons().filter((button) => !button.disabled).length).toBeGreaterThan(0);
    expect([disk.hasAttribute('inert'), slotTabIndex('disk')]).toEqual([false, '-1']);

    // 見えていないあいだに、過去の位置へ移る。
    fireEvent.click(tab('terminal'));
    act(() => {
      workbench.step();
      workbench.step();
      workbench.stepBack();
    });
    expect([disk.hasAttribute('inert'), slotTabIndex('disk')]).toEqual([true, '-1']);

    // 選ぶと、中のボタンはすべて止まっていて、置き場所そのものが Tab の順に入る（前回の再現の手順）。
    fireEvent.click(tab('disk'));
    expect(slot('disk')).toBe(disk);
    expectEmpty();
    expect(buttons().length).toBeGreaterThan(0);
    expect(buttons().filter((button) => !button.disabled)).toEqual([]);
    expect([disk.hasAttribute('inert'), slotTabIndex('disk')]).toEqual([false, '0']);

    // 最新へ戻れば、中の操作がまた押せるので、外れる。
    act(() => {
      workbench.goToLatest();
    });
    expectEmpty();
    expect(buttons().filter((button) => !button.disabled).length).toBeGreaterThan(0);
    expect([disk.hasAttribute('inert'), slotTabIndex('disk')]).toEqual([false, '-1']);
  });
});

describe('CP/M モード: 戻る前の確かめを、やめたとき', () => {
  /** ディスクに、保存していない変更を作る（戻る前に、確かめを出すように）。 */
  function makeDirty(workbench: Workbench): void {
    act(() => {
      expect(workbench.addDiskFile(1, 'mine.txt', Uint8Array.from([0x41]))).toMatchObject({ ok: true });
    });
  }
  const back = (): HTMLElement => within(slot('source')).getByRole('button', { name: '標準モードへ戻る' });
  const confirm = (): HTMLElement | null =>
    screen.queryByRole('alertdialog', { name: /標準モードへ切り替える前の確認/ });
  const cancel = (): HTMLElement => within(confirm()!).getByRole('button', { name: 'やめる' });

  it('帯を出した後に、別のタブを選んでいても、押したボタンの置き場所を選んで、フォーカスを戻す', async () => {
    media.install([WIDE_QUERY]);
    const workbench = await renderMode('cpm');
    makeDirty(workbench);
    fireEvent.click(tab('source'));
    const opener = back();
    act(() => opener.focus());
    fireEvent.click(opener);
    expect(document.activeElement).toBe(cancel());
    fireEvent.click(tab('memory'));
    expect(slot('source').hasAttribute('inert')).toBe(true);

    fireEvent.click(cancel());
    expect(confirm()).toBeNull();
    expect(slot('source').hasAttribute('inert')).toBe(false);
    expect(tab('source').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(opener);
    expect(workbench.getSnapshot().disks[1]?.dirty).toBe(true);
  });

  it('縦に積む並びで帯を出して、1 画面の並びになってから、やめても、フォーカスを戻す', async () => {
    const workbench = await renderMode('cpm');
    makeDirty(workbench);
    const opener = back();
    act(() => opener.focus());
    fireEvent.click(opener);
    // フォーカスは帯の中（置き場所の外）なので、形が変わっても、始めの選択（ターミナル）のまま。
    media.set([WIDE_QUERY]);
    expect(slot('source').hasAttribute('inert')).toBe(true);

    fireEvent.click(cancel());
    expect(slot('source').hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('ヘッダーの「標準」から出した帯なら、区画の選択は変えずに、フォーカスを戻す', async () => {
    media.install([WIDE_QUERY]);
    const workbench = await renderMode('cpm');
    makeDirty(workbench);
    const opener = within(screen.getByRole('group', { name: 'ボードのモード' })).getByRole('button', { name: '標準' });
    act(() => opener.focus());
    fireEvent.click(opener);
    fireEvent.click(cancel());
    expect(confirm()).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(selected('main')).toBe('1000');
  });
});

describe('見えていない置き場所は、描き直さない', () => {
  it('Step しても、見えていないデバイスは前のまま。選ぶと、その時の値になる', async () => {
    media.install([WIDE_QUERY]);
    const workbench = await renderMode('standard');
    const devices = (): string => slot('devices').innerHTML;
    const before = { devices: devices(), cpu: slot('cpu').innerHTML };
    // XOR A / INC A / OUT (0x10),A で、LED が 0x01 になる。
    for (let count = 0; count < 3; count += 1) {
      act(() => {
        workbench.step();
      });
    }
    expect(workbench.getSnapshot().devices.leds).toBe(0x01);
    expect(slot('cpu').innerHTML).not.toBe(before.cpu);
    expect(devices()).toBe(before.devices);
    expect(ledValue()).toBe(0x00);

    fireEvent.click(tab('devices'));
    const shown = devices();
    expect(shown).not.toBe(before.devices);
    expect(ledValue()).toBe(0x01);
    // 見えているあいだは、今までどおり、Step のたびに変わる（INC A / OUT で、LED が 0x02）。
    for (let count = 0; count < 3; count += 1) {
      act(() => {
        workbench.step();
      });
    }
    expect(workbench.getSnapshot().devices.leds).toBe(0x02);
    expect(devices()).not.toBe(shown);
    expect(ledValue()).toBe(0x02);

    // 見えていないあいだに何度も変わっても、選んだ時は、いちばん新しい値。
    fireEvent.click(tab('stack'));
    for (let count = 0; count < 6; count += 1) {
      act(() => {
        workbench.step();
      });
    }
    expect(workbench.getSnapshot().devices.leds).toBe(0x04);
    expect(ledValue()).toBe(0x02);
    fireEvent.click(tab('devices'));
    expect(ledValue()).toBe(0x04);
  });

  it('縦に積む並びに戻ると、見えていなかった置き場所も、その時の値になる', async () => {
    media.install([WIDE_QUERY]);
    const workbench = await renderMode('standard');
    const before = slot('devices').innerHTML;
    for (let count = 0; count < 3; count += 1) {
      act(() => {
        workbench.step();
      });
    }
    expect(slot('devices').innerHTML).toBe(before);
    expect(ledValue()).toBe(0x00);
    media.set([]);
    expect(slot('devices').innerHTML).not.toBe(before);
    expect(ledValue()).toBe(0x01);
  });
});

describe.each(MODES)('上の部分（%s）', (mode) => {
  const rest = (): HTMLElement => only('[data-control="rest"]');
  const STRIP =
    'grid max-h-[13.75rem] auto-rows-[minmax(0,auto)] grid-cols-[auto_auto_minmax(0,1fr)] grid-rows-[auto] items-center gap-x-4 gap-y-2 rounded-b-lg border border-t-0 border-line bg-panel px-4 py-1.5';
  const STACKED_REST = 'flex flex-col gap-3 rounded-b-lg border border-t-0 border-line bg-panel px-4 py-3';
  const t = MESSAGES.ja;

  function parts() {
    const searchToggle = within(rest()).getByRole('button', { name: t.historySearch.toggle });
    const watch = only<HTMLElement>('[data-watchpoints]');
    return {
      search: searchToggle.parentElement!,
      watch,
      watchToggle: within(watch).getByRole('button', { name: /ウォッチポイント/ }),
      status: only<HTMLElement>('[data-control="rest"] > dl'),
    };
  }

  it('1 画面の並びでは、流れる部分を、細い 1 行に並べる（同じ部品のまま）', async () => {
    await renderMode(mode);
    const stacked = parts();
    expect(rest().getAttribute('class')).toBe(STACKED_REST);
    expect(stacked.search.hasAttribute('class')).toBe(false);
    expect(stacked.watch.getAttribute('class')).toBe('flex flex-col gap-2');
    expect(stacked.watchToggle.getAttribute('class')).toBe(
      'self-start rounded px-1 text-sm font-semibold text-ink hover:bg-raised',
    );
    expect(stacked.status.getAttribute('class')).toBe('m-0 flex flex-wrap gap-x-6 gap-y-1');

    media.set([WIDE_QUERY]);
    const strip = parts();
    expect(strip).toEqual(stacked);
    expect(rest().getAttribute('class')).toBe(STRIP);
    expect(Array.from(rest().children)).toEqual([strip.search, strip.watch, strip.status]);
    expect(strip.search.getAttribute('class')).toBe('col-start-1 row-start-1');
    // Watchpoint の一覧の入れ物は箱を作らず、開閉のボタンが、行の 2 つ目に入る。
    expect(strip.watch.getAttribute('class')).toBe('contents');
    expect(strip.watchToggle.getAttribute('class')).toBe(
      'col-start-2 row-start-1 rounded px-1 text-sm font-semibold text-ink hover:bg-raised',
    );
    expect(strip.status.getAttribute('class')).toBe('m-0 flex flex-wrap gap-x-6 gap-y-1 col-start-3 row-start-1');
  });

  it('開いた検索の欄と Watchpoint の一覧は、行の下に、横いっぱいに入る。高さの上限を越えるぶんは、中でスクロールする', async () => {
    await renderMode(mode);
    const { watchToggle } = parts();
    fireEvent.click(within(rest()).getByRole('button', { name: t.historySearch.toggle }));
    fireEvent.click(watchToggle);
    const form = only<HTMLElement>('[data-history="search"]');
    const list = document.getElementById(watchToggle.getAttribute('aria-controls') ?? '')!;
    const box = 'flex flex-col gap-2 rounded border border-line p-2';
    expect(form.getAttribute('class')).toBe(box);
    expect(list.getAttribute('class')).toBe(box);

    media.set([WIDE_QUERY]);
    expect(only('[data-history="search"]')).toBe(form);
    // 行の高さに合わせて伸び縮みし（上限を越えると縮む）、はみ出したぶんは、中でスクロールする。
    const row = 'col-span-full min-h-0 self-stretch overflow-auto';
    expect(form.getAttribute('class')).toBe(`${box} ${row}`);
    expect(list.isConnected).toBe(true);
    expect(list.getAttribute('class')).toBe(`${box} ${row}`);
    // 並ぶ順（文書の中の順）は、検索のボタン、検索の欄、Watchpoint、状態。
    expect(Array.from(rest().children)).toEqual([parts().search, form, parts().watch, parts().status]);

    media.set([]);
    expect(form.getAttribute('class')).toBe(box);
    expect(list.getAttribute('class')).toBe(box);
  });
});

describe.each(MODES)('パネルの高さを、区画に合わせる（%s）', (mode) => {
  // docs/architecture.md SU2-3 (e)。1 画面の並びのあいだだけ、行を出す枠の「決まった高さ」と
  // 「最小の高さ」を外して、区画の残りの高さを取らせる。縦に積む並びの指定は、v1.8.0 と同じ。
  const PANEL = ['rounded-lg', 'border', 'border-line', 'bg-panel'];
  const FILL = [...PANEL, 'flex', 'h-full', 'min-w-0', 'flex-col'];
  const BODY = 'p-3';
  const FILL_BODY = 'flex min-h-0 flex-1 flex-col gap-2 p-3';

  function panel(id: SlotId) {
    const section = only<HTMLElement>(`[data-slot="${id}"] > section`);
    const body = section.children[1] as HTMLElement;
    return { section: Array.from(section.classList), body: body.getAttribute('class'), bodyElement: body };
  }

  function terminal() {
    const screenBox = only<HTMLElement>('[data-terminal="screen"]');
    return {
      ...panel('terminal'),
      inner: screenBox.parentElement!.parentElement!.getAttribute('class'),
      box: screenBox.parentElement!.getAttribute('class'),
      screen: screenBox.getAttribute('class'),
    };
  }

  function memory() {
    const table = within(slot('memory')).getByRole('group', { name: MESSAGES.ja.memoryPanel.contents });
    return { ...panel('memory'), inner: table.parentElement!.getAttribute('class'), table: table.getAttribute('class') };
  }

  /** 逆アセンブルとソースの、行を出す枠（パネルの中身の、位置の基準になる入れ物）。 */
  function listBox(id: SlotId): string | null {
    const boxes = Array.from(panel(id).bodyElement.children).filter((child) => child.classList.contains('relative'));
    expect([id, boxes.length]).toEqual([id, 1]);
    return boxes[0]!.getAttribute('class');
  }

  const SCREEN_BOX =
    'group relative rounded border border-line bg-canvas focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent';
  const SCREEN_REST = 'overflow-auto px-2 py-1 font-mono text-sm leading-5 text-ink cursor-text';

  const STACKED = {
    terminal: { section: PANEL, body: BODY, inner: 'flex flex-col gap-2', box: SCREEN_BOX, screen: `h-72 ${SCREEN_REST}` },
    memory: {
      section: PANEL,
      body: BODY,
      inner: 'flex flex-col gap-2',
      table: 'h-[23.5rem] overflow-auto rounded border border-line',
    },
    disassembly: 'relative min-h-80 flex-1 lg:min-h-0 xl:min-h-80 2xl:min-h-0',
    source: 'relative min-h-[26rem] flex-1',
  };
  const FRAMED = {
    terminal: {
      section: FILL,
      body: FILL_BODY,
      inner: 'flex min-h-0 flex-1 flex-col gap-2',
      box: `flex min-h-40 flex-1 flex-col ${SCREEN_BOX}`,
      screen: `min-h-0 flex-1 ${SCREEN_REST}`,
    },
    memory: {
      section: FILL,
      body: FILL_BODY,
      inner: 'flex min-h-0 flex-1 flex-col gap-2',
      table: 'min-h-40 flex-1 overflow-auto rounded border border-line',
    },
    disassembly: 'relative min-h-40 flex-1',
    source: 'relative min-h-40 flex-1',
  };

  function current() {
    const { bodyElement: _terminalBody, ...terminalClasses } = terminal();
    const { bodyElement: _memoryBody, ...memoryClasses } = memory();
    return {
      terminal: terminalClasses,
      memory: memoryClasses,
      disassembly: listBox('disassembly'),
      // CP/M モードの「ソース」は、エディタの代わりの案内（枠は無い）。
      source: mode === 'standard' ? listBox('source') : undefined,
    };
  }

  function expected(layout: typeof STACKED) {
    return { ...layout, source: mode === 'standard' ? layout.source : undefined };
  }

  it('縦に積む並びでは、今までの高さの指定のまま', async () => {
    await renderMode(mode);
    expect(current()).toEqual(expected(STACKED));
  });

  it('1 画面の並びでは、ターミナル・メモリ・逆アセンブル・ソースが、区画の高さいっぱいに広がる', async () => {
    media.install([WIDE_QUERY]);
    await renderMode(mode);
    expect(current()).toEqual(expected(FRAMED));
    // 逆アセンブルとソースのパネルは、もとから、置かれた場所の高さいっぱいに広がる。
    expect(panel('disassembly').section).toEqual(FILL);
    if (mode === 'standard') {
      expect(panel('source').section).toEqual(FILL);
    }
    // ほかのパネルは、中身の高さのまま（区画より高ければ、区画の中でスクロールする）。
    expect(Array.from(only(`[data-slot="stack"] > section`).classList)).toEqual(PANEL);
  });

  it('並びが切り替わると、指定だけが替わる（行を出す枠の要素は同じ）', async () => {
    await renderMode(mode);
    const screenBox = only('[data-terminal="screen"]');
    const table = within(slot('memory')).getByRole('group', { name: MESSAGES.ja.memoryPanel.contents });
    media.set([WIDE_QUERY]);
    expect(current()).toEqual(expected(FRAMED));
    expect(only('[data-terminal="screen"]')).toBe(screenBox);
    expect(within(slot('memory')).getByRole('group', { name: MESSAGES.ja.memoryPanel.contents })).toBe(table);
    media.set([]);
    expect(current()).toEqual(expected(STACKED));
  });
});

/** 選んだ並びを、そのモードのキーに覚えておく（画面を作る前に）。 */
function storeChoice(mode: BoardMode, value: string): void {
  localStorage.setItem(LAYOUT_STORAGE_KEYS[mode], value);
}

/** 区画の切り替えの行（区画の名前と、読み上げの名前）。 */
function tabListNames(): (string | null)[][] {
  return tabLists().map((list) => [list.getAttribute('data-slot-tabs'), list.getAttribute('aria-label')]);
}

/** 切り替えのボタンの文（フラグとレジスタは、2 つの見出しをつなぐ）。 */
function tabTexts(region: string): (string | null)[] {
  return tabs(region).map((button) => button.textContent);
}

const CPU_TAB = `${MESSAGES.ja.flagPanel.title} / ${MESSAGES.ja.registerPanel.title}`;

describe.each(MODES)('覚えた並びで始まる（%s。docs/architecture.md SU3-3 (f)）', (mode) => {
  const t = MESSAGES.ja;
  const other: BoardMode = mode === 'standard' ? 'cpm' : 'standard';
  const LEARN = LEARN_LAYOUT.shapes[0]!;

  it('覚えていなければ、デバッグ用。読んだだけでは書かず、形が変わっても書かない', async () => {
    media.install([WIDE_QUERY, MEDIUM_QUERY]);
    await renderMode(mode);
    expect(page().getAttribute('data-layout-choice')).toBe('debug');
    expect(page().getAttribute('data-layout')).toBe('wide');
    expect(main().style.gridTemplateColumns).toBe(WIDE.columns);
    media.set([MEDIUM_QUERY]);
    expect(page().getAttribute('data-layout')).toBe('medium');
    media.set([]);
    expect(page().getAttribute('data-layout')).toBe('stacked');
    expect(page().getAttribute('data-layout-choice')).toBe('debug');
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS.standard)).toBeNull();
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS.cpm)).toBeNull();
  });

  it('CPU の学習用を覚えていれば、学習用の表の格子と区画。始めは、区画の初めのもの', async () => {
    storeChoice(mode, 'learn');
    media.install([WIDE_QUERY, MEDIUM_QUERY]);
    await renderMode(mode);
    expect(page().getAttribute('data-layout-choice')).toBe('learn');
    expect(page().getAttribute('data-layout')).toBe('wide');
    expect(page().getAttribute('class')).toBe(PAGE_FRAME);
    expect(main().style.gridTemplateColumns).toBe('minmax(0, 1fr) 37rem 35rem');
    expect(main().style.gridTemplateRows).toBe('fit-content(65%) minmax(0, 1fr)');
    expect(tabListNames()).toEqual([
      ['code', '主なパネルの切り替え'],
      ['side', 'ほかのパネルの切り替え'],
    ]);
    for (const id of MODE_SLOTS[mode]) {
      const region = regionOf(LEARN, mode, id)!;
      expect([id, ...placement(slot(id))]).toEqual([id, gridLines(region.column), gridLines(region.row)]);
    }
    // 表から引いた値が、設計の図のとおりであること（左の列の高さいっぱいにコード、中の列の上に解説、
    // 下に切り替え、右の列の高さいっぱいにフラグとレジスタ）。
    expect(placement(slot('memory'))).toEqual(['1 / 2', '1 / 3']);
    expect(placement(slot('explain'))).toEqual(['2 / 3', '1 / 2']);
    expect(placement(slot('stack'))).toEqual(['2 / 3', '2 / 3']);
    expect(placement(slot('cpu'))).toEqual(['3 / 4', '1 / 3']);
    expect(slot('explain').hasAttribute('role')).toBe(false);
    expect(slot('cpu').hasAttribute('role')).toBe(false);
    expect(tabTexts('code')).toEqual(
      mode === 'standard'
        ? [t.source.title, t.disassembly.title, t.memoryPanel.title, t.terminal.title]
        : [t.disassembly.title, t.source.title, t.memoryPanel.title, t.terminal.title],
    );
    expect(tabTexts('side')).toEqual([t.stackPanel.title, t.layout.devices, mode === 'standard' ? t.screen.title : t.disk.title]);
    expect(selected('code')).toBe('1000');
    expect(selected('side')).toBe('100');
    expect(hidden(mode)).toEqual(
      MODE_SLOTS[mode].filter((id) => !['explain', 'cpu', 'stack', mode === 'standard' ? 'source' : 'disassembly'].includes(id)),
    );

    // 学習用には 2 列の形が無いので、狭い画面では、縦に積む並び（選んだ並びは、学習用のまま。書かない）。
    media.set([MEDIUM_QUERY]);
    expect(page().getAttribute('data-layout')).toBe('stacked');
    expect(page().getAttribute('data-layout-choice')).toBe('learn');
    expect(tabLists()).toHaveLength(0);
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS[mode])).toBe('learn');
  });

  it('英語の画面でも、区画ごとに、行の名前が違う', async () => {
    storeChoice(mode, 'learn');
    media.install([WIDE_QUERY]);
    await renderMode(mode, 'en');
    expect(tabListNames()).toEqual([
      ['code', 'Main panels'],
      ['side', 'Other panels'],
    ]);
  });

  it('縦に積むを覚えていれば、広い画面でも、縦に積む並び', async () => {
    storeChoice(mode, 'stacked');
    media.install([WIDE_QUERY, MEDIUM_QUERY, OS_QUERY]);
    await renderMode(mode);
    expect(page().getAttribute('data-layout-choice')).toBe('stacked');
    expect(page().getAttribute('data-layout')).toBe('stacked');
    expect(page().getAttribute('class')).toBe(PAGE_STACKED);
    expect(main().hasAttribute('style')).toBe(false);
    expect(tabLists()).toHaveLength(0);
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
    media.set([MEDIUM_QUERY]);
    media.set([WIDE_QUERY, MEDIUM_QUERY]);
    expect(page().getAttribute('data-layout')).toBe('stacked');
  });

  // 標準モードの `os` は、OS の操作用の名前だが、標準モードでは選べない。
  const invalid = mode === 'standard' ? ['wide', 'Learn', 'os'] : ['wide', 'Learn', 'OS'];
  it.each(invalid)('知らない名前や、そのモードで選べない名前（%s）なら、デバッグ用。覚えた値は、そのまま', async (value) => {
    storeChoice(mode, value);
    media.install([WIDE_QUERY, MEDIUM_QUERY, OS_QUERY]);
    await renderMode(mode);
    expect(page().getAttribute('data-layout-choice')).toBe('debug');
    expect(page().getAttribute('data-layout')).toBe('wide');
    expect(main().style.gridTemplateColumns).toBe(WIDE.columns);
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS[mode])).toBe(value);
  });

  it('ほかのモードで覚えた並びは、使わない', async () => {
    storeChoice(other, 'learn');
    media.install([WIDE_QUERY, MEDIUM_QUERY]);
    await renderMode(mode);
    expect(page().getAttribute('data-layout-choice')).toBe('debug');
    expect(main().style.gridTemplateColumns).toBe(WIDE.columns);
  });
});

describe('CP/M モード: OS の操作用を覚えていれば（docs/architecture.md SU3-3 (c)）', () => {
  const t = MESSAGES.ja;
  const OS = OS_LAYOUT.shapes[0]!;

  it('OS 用の表の格子と区画。始めは、ターミナルと逆アセンブル', async () => {
    storeChoice('cpm', 'os');
    // 幅 1440〜1535 px の画面（OS 用と、デバッグ用の 2 列の条件に当てはまる。学習用の条件には当てはまらない）。
    media.install([OS_QUERY, MEDIUM_QUERY]);
    await renderMode('cpm');
    expect(page().getAttribute('data-layout-choice')).toBe('os');
    expect(page().getAttribute('data-layout')).toBe('wide');
    expect(main().style.gridTemplateColumns).toBe('minmax(0, 1fr) 39rem');
    expect(main().style.gridTemplateRows).toBe('fit-content(60%) minmax(0, 1fr)');
    expect(tabListNames()).toEqual([
      ['terminal', '主なパネルの切り替え'],
      ['side', 'ほかのパネルの切り替え'],
    ]);
    for (const id of MODE_SLOTS.cpm) {
      const region = regionOf(OS, 'cpm', id)!;
      expect([id, ...placement(slot(id))]).toEqual([id, gridLines(region.column), gridLines(region.row)]);
    }
    expect(placement(slot('terminal'))).toEqual(['1 / 2', '1 / 3']);
    expect(placement(slot('explain'))).toEqual(['1 / 2', '1 / 3']);
    expect(placement(slot('disk'))).toEqual(['2 / 3', '1 / 2']);
    expect(placement(slot('cpu'))).toEqual(['2 / 3', '2 / 3']);
    expect(slot('disk').hasAttribute('role')).toBe(false);
    expect(slot('explain').getAttribute('role')).toBe('tabpanel');
    expect(tabTexts('terminal')).toEqual([t.terminal.title, t.explainPanel.title, t.source.title]);
    expect(tabTexts('side')).toEqual([t.disassembly.title, CPU_TAB, t.memoryPanel.title, t.stackPanel.title, t.layout.devices]);
    expect(selected('terminal')).toBe('100');
    expect(selected('side')).toBe('10000');
    expect(hidden('cpm')).toEqual(MODE_SLOTS.cpm.filter((id) => !['terminal', 'disk', 'disassembly'].includes(id)));
    // 切り替えの行は、区画の初めの置き場所（画面の部品の順）のすぐ前。
    expect(tabList('terminal').nextElementSibling).toBe(slot('explain'));
    expect(tabList('side').nextElementSibling).toBe(slot('disassembly'));

    media.set([MEDIUM_QUERY]);
    expect(page().getAttribute('data-layout')).toBe('stacked');
    expect(page().getAttribute('data-layout-choice')).toBe('os');
  });

  it('英語の画面', async () => {
    storeChoice('cpm', 'os');
    media.install([OS_QUERY]);
    await renderMode('cpm', 'en');
    expect(tabListNames()).toEqual([
      ['terminal', 'Main panels'],
      ['side', 'Other panels'],
    ]);
  });
});
