import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { App } from '../../../src/ui/App';
import { LAYOUT_STORAGE_KEYS } from '../../../src/ui/browser-layout';
import { CpmApp } from '../../../src/ui/CpmApp';
import { LrexosApp } from '../../../src/ui/LrexosApp';
import { MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { DEBUG_LAYOUT, LEARN_LAYOUT, OS_LAYOUT } from '../../../src/ui/model/layout';
import type { BoardMode, LayoutChoice } from '../../../src/ui/model/layout';
import { Workbench } from '../../../src/ui/model/workbench';
import { ModeToggle } from '../../../src/ui/panels/ModeToggle';
import { FakeClock } from '../../helpers/fake-clock';
import { FakeMedia, MEDIUM_QUERY, OS_QUERY, WIDE_QUERY } from '../../helpers/fake-media';
import { lrexosBench } from '../../helpers/lrexos-workbench';

// 並びの選ぶ欄と、入らない画面での文（docs/architecture.md SU3-3 (a)・(g)）。ブラウザへの問い合わせ（matchMedia）を
// 偽って、画面の大きさを変えたことにする。

const KIT = buildCpmKit(CPM_PARTS);
const MODES: readonly BoardMode[] = ['standard', 'cpm', 'lrexos'];
/** どの並びの形にも入る、広くて高い画面。 */
const ALL = [WIDE_QUERY, MEDIUM_QUERY, OS_QUERY];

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
  media.install(ALL);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  media.restore();
  localStorage.clear();
});

interface Rendered {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderMode(mode: BoardMode, lang: Lang = 'ja'): Promise<Rendered> {
  const clock = new FakeClock();
  if (mode === 'cpm') {
    const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
    render(<CpmApp workbench={workbench} initialLang={lang} onLeave={() => undefined} />);
    return { workbench, clock };
  }
  if (mode === 'lrexos') {
    const bench = lrexosBench();
    render(<LrexosApp workbench={bench.workbench} initialLang={lang} onLeave={() => undefined} />);
    return { workbench: bench.workbench, clock: bench.clock };
  }
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(COUNTER)).status).toBe('loaded');
  // 実際の画面（ModeShell）と同じく、モードの切り替えを題の部分に入れる。
  render(
    <App
      workbench={workbench}
      initialLang={lang}
      modeControl={<ModeToggle mode="standard" onSelect={() => undefined} />}
    />,
  );
  return { workbench, clock };
}

function only<T extends Element>(selector: string): T {
  const elements = document.querySelectorAll<T>(selector);
  expect([selector, elements.length]).toEqual([selector, 1]);
  return elements[0]!;
}

const page = (): HTMLElement => only('[data-layout]');
const main = (): HTMLElement => only('main');
const select = (name = '並び'): HTMLSelectElement => screen.getByRole('combobox', { name }) as HTMLSelectElement;
const note = (): HTMLElement | null => document.querySelector('[data-layout-note]');
const tab = (id: string): HTMLElement => only(`[data-slot-tab="${id}"]`);

/** 選ぶ欄で選ぶ。値を入れるだけでは、選べない選択肢でも入ってしまうので、先に、選べる状態かを確かめる。 */
function choose(value: LayoutChoice): void {
  const box = select();
  expect(box.disabled).toBe(false);
  expect(Array.from(box.options, (option) => [option.value, option.disabled]).filter(([name]) => name === value)).toEqual([
    [value, false],
  ]);
  fireEvent.change(box, { target: { value } });
}

/** 区画の切り替えの行で、選ばれているもの（`1`）と、いないもの（`0`）。 */
function selected(region: string): string {
  return within(only(`[data-slot-tabs="${region}"]`))
    .getAllByRole('tab')
    .map((button) => (button.getAttribute('aria-selected') === 'true' ? '1' : '0'))
    .join('');
}

/** 今の並び（選んだもの、形、格子の列）。 */
function layout(): [string | null, string | null, string] {
  return [page().getAttribute('data-layout-choice'), page().getAttribute('data-layout'), main().style.gridTemplateColumns];
}

const OPTIONS: Readonly<Record<BoardMode, readonly LayoutChoice[]>> = {
  standard: ['debug', 'learn', 'stacked'],
  cpm: ['debug', 'learn', 'os', 'stacked'],
  lrexos: ['debug', 'learn', 'os', 'stacked'],
};

describe.each(MODES)('並びの選ぶ欄（%s）', (mode) => {
  const t = MESSAGES.ja;

  it('題の部分の、モードの切り替えのすぐ前。見える名前は「並び」。選べるものは、モードごと', async () => {
    await renderMode(mode);
    const box = select();
    expect(only('[data-control="title"]').contains(box)).toBe(true);
    // 選ぶ欄の入れ物の、次がモードの切り替え（その次が言語）。
    const wrapper = box.closest('label')!.parentElement!;
    const modeGroup = screen.getByRole('group', { name: t.mode.switcher });
    expect(wrapper.nextElementSibling?.contains(modeGroup)).toBe(true);
    expect(Array.from(box.options, (option) => option.value)).toEqual(OPTIONS[mode]);
    expect(Array.from(box.options, (option) => option.textContent)).toEqual(
      OPTIONS[mode].map((choice) => t.layout.choice.options[choice]),
    );
    expect(Array.from(box.options, (option) => option.textContent)).toEqual(
      mode === 'standard' ? ['デバッグ', 'CPU の学習', '縦に積む'] : ['デバッグ', 'CPU の学習', 'OS の操作', '縦に積む'],
    );
    expect(box.value).toBe('debug');
    expect(box.getAttribute('class')).toBe('rounded border border-line bg-raised px-2 py-1.5 text-sm text-ink');
  });

  it('英語の画面', async () => {
    await renderMode(mode, 'en');
    const box = select('Layout');
    expect(Array.from(box.options, (option) => option.textContent)).toEqual(
      mode === 'standard' ? ['Debug', 'CPU learning', 'Stacked'] : ['Debug', 'CPU learning', 'OS', 'Stacked'],
    );
  });

  it('選ぶと、並びが変わる。覚えるのは、選んだ時だけ。フォーカスは、選ぶ欄のまま', async () => {
    const setItem = vi.spyOn(localStorage, 'setItem');
    await renderMode(mode);
    const key = LAYOUT_STORAGE_KEYS[mode];
    expect(layout()).toEqual(['debug', 'wide', DEBUG_LAYOUT.shapes[0]!.columns]);
    expect(setItem.mock.calls.filter(([name]) => name === key)).toEqual([]);
    act(() => select().focus());

    choose('learn');
    expect(layout()).toEqual(['learn', 'wide', LEARN_LAYOUT.shapes[0]!.columns]);
    expect(select().value).toBe('learn');
    expect(localStorage.getItem(key)).toBe('learn');
    expect(document.activeElement).toBe(select());
    expect(note()).toBeNull();
    expect(select().hasAttribute('aria-describedby')).toBe(false);

    choose('stacked');
    expect(layout()).toEqual(['stacked', 'stacked', '']);
    expect(localStorage.getItem(key)).toBe('stacked');
    // 縦に積むを選んだのだから、文は出さない。
    expect(note()).toBeNull();
    expect(document.activeElement).toBe(select());

    choose('debug');
    expect(layout()).toEqual(['debug', 'wide', DEBUG_LAYOUT.shapes[0]!.columns]);
    expect(setItem.mock.calls.filter(([name]) => name === key).map(([, value]) => value)).toEqual([
      'learn',
      'stacked',
      'debug',
    ]);
    // ほかのモードのキーには、書かない。
    expect(setItem.mock.calls.filter(([name]) => name !== key && name.startsWith('z80-lens.layout'))).toEqual([]);
  });

  it('覚えた並びが、選ぶ欄の始めの値', async () => {
    localStorage.setItem(LAYOUT_STORAGE_KEYS[mode], 'learn');
    await renderMode(mode);
    expect(select().value).toBe('learn');
    expect(layout()).toEqual(['learn', 'wide', LEARN_LAYOUT.shapes[0]!.columns]);
  });

  it('並びを替えると、区画の中の選択は始めに戻る。パネルの部品と状態は残る', async () => {
    await renderMode(mode);
    fireEvent.click(tab('memory'));
    fireEvent.click(tab('devices'));
    const memory = only<HTMLElement>('[data-slot="memory"]');
    const address = within(memory).getAllByRole('textbox')[0] as HTMLInputElement;
    fireEvent.change(address, { target: { value: '12AB' } });
    const sections = Array.from(main().querySelectorAll('section'));

    choose('learn');
    expect(selected('code')).toBe('1000');
    expect(selected('side')).toBe('100');
    expect(only('[data-slot="memory"]')).toBe(memory);
    expect(address.isConnected).toBe(true);
    expect(address.value).toBe('12AB');
    const after = Array.from(main().querySelectorAll('section'));
    expect(after).toHaveLength(sections.length);
    after.forEach((section, index) => {
      expect(section).toBe(sections[index]);
    });
  });

  it('入らない画面では、縦に積み、隣に文を出して、選ぶ欄の説明にする。選ぶ欄は、選んだまま', async () => {
    // 幅 1280〜1439 px（デバッグ用の 2 列にだけ入る）。
    media.install([MEDIUM_QUERY]);
    await renderMode(mode);
    expect(layout()).toEqual(['debug', 'medium', DEBUG_LAYOUT.shapes[1]!.columns]);
    expect(note()).toBeNull();

    choose('learn');
    expect(layout()).toEqual(['learn', 'stacked', '']);
    expect(select().value).toBe('learn');
    const shown = note()!;
    expect(shown.textContent).toBe('画面が小さいので、縦に積んでいます');
    expect(shown.getAttribute('class')).toBe('text-sm text-muted');
    expect(select().getAttribute('aria-describedby')).toBe(shown.id);
    expect(document.getElementById(shown.id)).toBe(shown);
    // 選ぶ欄の入れ物の中の、選ぶ欄の隣。
    expect(shown.previousElementSibling).toBe(select().closest('label'));
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS[mode])).toBe('learn');

    // 画面が広がって入れば、選んだ並びになり、文は消える。
    media.set(ALL);
    expect(layout()).toEqual(['learn', 'wide', LEARN_LAYOUT.shapes[0]!.columns]);
    expect(note()).toBeNull();
    expect(select().hasAttribute('aria-describedby')).toBe(false);

    // デバッグ用でも、どの形にも入らなければ、文を出す。縦に積むを選べば、出さない。
    media.set([]);
    choose('debug');
    expect(layout()).toEqual(['debug', 'stacked', '']);
    expect(note()).not.toBeNull();
    choose('stacked');
    expect(note()).toBeNull();
    expect(select().hasAttribute('aria-describedby')).toBe(false);
  });

  it('英語の画面の文', async () => {
    media.install([]);
    await renderMode(mode, 'en');
    expect(note()?.textContent).toBe('Stacked: the window is too small');
    expect(select('Layout').getAttribute('aria-describedby')).toBe(note()?.id);
  });

  it('連続実行のあいだも、並びを替えられる（止まらず、替えた後も命令が進む。選ぶだけでは、進めない）', async () => {
    const { workbench, clock } = await renderMode(mode);
    act(() => {
      workbench.run();
      clock.frames(3);
    });
    expect(workbench.getSnapshot().running).toBe(true);
    // 選んだ並びの、実際の枠（選んだもの、形、格子の列）。どの形にも入る大きさ。
    const framed: Readonly<Record<LayoutChoice, ReturnType<typeof layout>>> = {
      debug: ['debug', 'wide', DEBUG_LAYOUT.shapes[0]!.columns],
      learn: ['learn', 'wide', LEARN_LAYOUT.shapes[0]!.columns],
      os: ['os', 'wide', OS_LAYOUT.shapes[0]!.columns],
      stacked: ['stacked', 'stacked', ''],
    };
    expect(layout()).toEqual(framed.debug);
    // デバッグ用で始まるので、ほかの並びを順に選んでから、デバッグ用に戻す。
    const order: readonly LayoutChoice[] = [...OPTIONS[mode].filter((choice) => choice !== 'debug'), 'debug'];
    for (const next of order) {
      const before = workbench.getSnapshot();
      choose(next);
      // 選んだ名前だけでなく、実際の枠も替わる（選んだ直後と、命令が進んで描き直した後）。
      expect(layout()).toEqual(framed[next]);
      expect(workbench.getSnapshot().totalSteps).toBe(before.totalSteps);
      act(() => clock.frames(3));
      const after = workbench.getSnapshot();
      expect([next, after.running, after.totalSteps > before.totalSteps]).toEqual([next, true, true]);
      expect(layout()).toEqual(framed[next]);
    }
    act(() => workbench.pause());
  });

  it('覚えた並びが入らなくなっても、また入っても、書かない（同じ値も書き直さない）', async () => {
    const key = LAYOUT_STORAGE_KEYS[mode];
    const cases: readonly [LayoutChoice, readonly string[], readonly string[]][] =
      mode !== 'standard'
        ? [
            ['learn', ALL, [MEDIUM_QUERY, OS_QUERY]],
            ['os', [MEDIUM_QUERY, OS_QUERY], [MEDIUM_QUERY]],
          ]
        : [['learn', ALL, [MEDIUM_QUERY, OS_QUERY]]];
    for (const [stored, fits, tooSmall] of cases) {
      cleanup();
      localStorage.setItem(key, stored);
      media.install(fits);
      const setItem = vi.spyOn(localStorage, 'setItem');
      const writes = (): unknown[] => setItem.mock.calls.filter(([name]) => name.startsWith('z80-lens.layout'));
      await renderMode(mode);
      expect(layout()[0]).toBe(stored);
      expect(layout()[1]).toBe('wide');
      media.set(tooSmall);
      expect(layout()[1]).toBe('stacked');
      expect(note()).not.toBeNull();
      media.set([]);
      media.set(fits);
      expect(layout()[1]).toBe('wide');
      expect(note()).toBeNull();
      expect([stored, writes()]).toEqual([stored, []]);
      setItem.mockRestore();
    }
  });
});

describe('CP/M モード: OS の操作', () => {
  it('OS の操作を選ぶと、OS 用の並び。幅 1440〜1535 px では、学習用は入らない', async () => {
    media.install([OS_QUERY, MEDIUM_QUERY]);
    await renderMode('cpm');
    choose('os');
    expect(layout()).toEqual(['os', 'wide', OS_LAYOUT.shapes[0]!.columns]);
    expect(note()).toBeNull();
    expect(selected('terminal')).toBe('100');
    choose('learn');
    expect(layout()).toEqual(['learn', 'stacked', '']);
    expect(note()).not.toBeNull();
    choose('debug');
    expect(layout()).toEqual(['debug', 'medium', DEBUG_LAYOUT.shapes[1]!.columns]);
    expect(note()).toBeNull();
  });
});
