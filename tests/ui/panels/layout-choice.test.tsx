import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAYOUT_STORAGE_KEYS } from '../../../src/ui/browser-layout';
import { LangContext } from '../../../src/ui/hooks/use-lang';
import type { LangState } from '../../../src/ui/hooks/use-lang';
import { useLayoutChoice } from '../../../src/ui/hooks/use-layout-choice';
import { useLayoutFrame } from '../../../src/ui/hooks/use-layout-frame';
import { MESSAGES } from '../../../src/ui/i18n';
import { MODE_SLOTS } from '../../../src/ui/model/layout';
import type { BoardMode, LayoutChoice, SlotId } from '../../../src/ui/model/layout';
import { BoardMain, BoardPage, Slot } from '../../../src/ui/panels/Slot';
import { FakeMedia, MEDIUM_QUERY, OS_QUERY, WIDE_QUERY } from '../../helpers/fake-media';

// 選んだ並びで、枠を作ること（docs/architecture.md SU3-3 (a)・(f)）。選ぶ欄とは別に、並びを外から渡す
// 小さな画面で、枠のフックと置き場所を確かめる（中身は、置き場所ごとのボタン 1 つ）。

const MODES: readonly BoardMode[] = ['standard', 'cpm'];
const ALL = [WIDE_QUERY, MEDIUM_QUERY, OS_QUERY];

const LANG: LangState = { lang: 'ja', messages: MESSAGES.ja, setLang: () => undefined };

function Board({ mode, choice }: { readonly mode: BoardMode; readonly choice: LayoutChoice }) {
  const frame = useLayoutFrame(mode, choice);
  return (
    <LangContext value={LANG}>
      <BoardPage frame={frame} choice={choice}>
        <BoardMain>
          {MODE_SLOTS[mode].map((id) => (
            <Slot key={id} id={id}>
              <button type="button" data-inner={id}>
                {id}
              </button>
            </Slot>
          ))}
        </BoardMain>
      </BoardPage>
    </LangContext>
  );
}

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

function only<T extends Element>(selector: string): T {
  const elements = document.querySelectorAll<T>(selector);
  expect([selector, elements.length]).toEqual([selector, 1]);
  return elements[0]!;
}

const page = (): HTMLElement => only('[data-layout]');
const slot = (id: SlotId): HTMLElement => only(`[data-slot="${id}"]`);
const inner = (id: SlotId): HTMLElement => only(`[data-inner="${id}"]`);
const tab = (id: SlotId): HTMLElement => only(`[data-slot-tab="${id}"]`);
const tabList = (region: string): HTMLElement => only(`[data-slot-tabs="${region}"]`);

/** 区画の切り替えの行で、選ばれているもの（`1`）と、いないもの（`0`）。 */
function selected(region: string): string {
  return within(tabList(region))
    .getAllByRole('tab')
    .map((button) => (button.getAttribute('aria-selected') === 'true' ? '1' : '0'))
    .join('');
}

function renderBoard(mode: BoardMode, choice: LayoutChoice) {
  const view = render(<Board mode={mode} choice={choice} />);
  return { choose: (next: LayoutChoice) => view.rerender(<Board mode={mode} choice={next} />) };
}

/** 要素が、前と同じもの（作り直されていない）であること。 */
function expectSame(after: readonly Element[], before: readonly Element[]): void {
  expect(after).toHaveLength(before.length);
  after.forEach((element, index) => {
    expect(element).toBe(before[index]);
  });
}

describe.each(MODES)('並びを替えたとき（%s）', (mode) => {
  /** デバッグ用の 3 列の、左の区画の始めの選択（標準モードはソース、CP/M モードはターミナル）。 */
  const debugMain = '1000';
  /** 学習用の、左の区画の始めのもの（標準モードはソース、CP/M モードは逆アセンブル）。 */
  const learnFirst: SlotId = mode === 'standard' ? 'source' : 'disassembly';

  it('区画の中の選択は、その並びの始めに戻る。置き場所と中身は、作り直さない', () => {
    const { choose } = renderBoard(mode, 'debug');
    expect(page().getAttribute('data-layout-choice')).toBe('debug');
    const slots = MODE_SLOTS[mode].map(slot);
    const inners = MODE_SLOTS[mode].map(inner);
    fireEvent.click(tab('memory'));
    fireEvent.click(tab('devices'));
    expect(selected('side')).toBe('01');

    choose('learn');
    expect(page().getAttribute('data-layout-choice')).toBe('learn');
    expect(page().getAttribute('data-layout')).toBe('wide');
    expectSame(MODE_SLOTS[mode].map(slot), slots);
    expectSame(MODE_SLOTS[mode].map(inner), inners);
    expect(selected('code')).toBe('1000');
    expect(selected('side')).toBe('100');
    expect(slot(learnFirst).hasAttribute('inert')).toBe(false);
    expect(slot('memory').hasAttribute('inert')).toBe(true);
    expect(slot('devices').hasAttribute('inert')).toBe(true);

    // 学習用で選んでから、デバッグ用に戻しても、デバッグ用の始めの選択。
    fireEvent.click(tab('memory'));
    choose('debug');
    expectSame(MODE_SLOTS[mode].map(slot), slots);
    expect(selected('main')).toBe(debugMain);
    expect(selected('side')).toBe('10');
  });

  it('形だけが変わったとき（画面の大きさで縦に積む並びとの行き来）は、選んだものを残す', () => {
    renderBoard(mode, 'learn');
    fireEvent.click(tab('memory'));
    fireEvent.click(tab('devices'));
    // 学習用には 2 列の形が無いので、縦に積む並び。
    media.set([MEDIUM_QUERY]);
    expect(page().getAttribute('data-layout')).toBe('stacked');
    media.set(ALL);
    expect(page().getAttribute('data-layout')).toBe('wide');
    expect(tab('memory').getAttribute('aria-selected')).toBe('true');
    expect(tab('devices').getAttribute('aria-selected')).toBe('true');
  });

  it('縦に積む並びのあいだに並びを替えても、次に枠ができた時は、その並びの始めの選択', () => {
    const { choose } = renderBoard(mode, 'debug');
    fireEvent.click(tab('memory'));
    media.set([]);
    choose('learn');
    expect(page().getAttribute('data-layout')).toBe('stacked');
    media.set(ALL);
    expect(page().getAttribute('data-layout-choice')).toBe('learn');
    expect(selected('code')).toBe('1000');
    expect(slot('memory').hasAttribute('inert')).toBe(true);
  });

  it('縦に積むを選ぶと、縦に積む並び。学習用に戻すと、始めの選択', () => {
    const { choose } = renderBoard(mode, 'learn');
    const slots = MODE_SLOTS[mode].map(slot);
    fireEvent.click(tab('memory'));
    choose('stacked');
    expect(page().getAttribute('data-layout')).toBe('stacked');
    expect(page().getAttribute('data-layout-choice')).toBe('stacked');
    expect(document.querySelectorAll('[role="tablist"]')).toHaveLength(0);
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
    expectSame(MODE_SLOTS[mode].map(slot), slots);
    choose('learn');
    expect(selected('code')).toBe('1000');
    expectSame(MODE_SLOTS[mode].map(slot), slots);
  });

  it('フォーカスが置き場所の中にあれば、新しい並びでも、その置き場所を選ぶ（ほかの区画は、始めに戻る）', () => {
    const { choose } = renderBoard(mode, 'debug');
    fireEvent.click(tab('devices'));
    fireEvent.click(tab('memory'));
    act(() => inner('memory').focus());
    choose('learn');
    expect(selected('code')).toBe('0010');
    expect(slot('memory').hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(inner('memory'));
    expect(selected('side')).toBe('100');
  });

  it('切り替えのボタンにフォーカスがあれば、新しい並びの、同じ置き場所のボタンへ移す', () => {
    // デバッグ用では左の区画、学習用では中の列の下の区画に入る置き場所（ボタンは、別の行の、別の要素になる）。
    const moving: SlotId = mode === 'standard' ? 'screen' : 'disk';
    const { choose } = renderBoard(mode, 'debug');
    fireEvent.click(tab(moving));
    act(() => tab(moving).focus());
    const before = tab(moving);
    expect(tabList('main').contains(before)).toBe(true);
    choose('learn');
    expect(tab(moving)).not.toBe(before);
    expect(before.isConnected).toBe(false);
    expect(tabList('side').contains(tab(moving))).toBe(true);
    expect(document.activeElement).toBe(tab(moving));
    expect(selected('side')).toBe('001');
    expect(selected('code')).toBe('1000');
  });

  it('フォーカスが置き場所の外にあれば、フォーカスは、そのまま', () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    try {
      const { choose } = renderBoard(mode, 'debug');
      fireEvent.click(tab('memory'));
      act(() => outside.focus());
      choose('learn');
      expect(document.activeElement).toBe(outside);
      expect(selected('code')).toBe('1000');
    } finally {
      outside.remove();
    }
  });
});

describe('CP/M モード: OS の操作用との行き来', () => {
  it('OS 用を選ぶと、OS 用の始めの選択。ディスクのボタンにあったフォーカスは、ディスクの置き場所へ移す', () => {
    const { choose } = renderBoard('cpm', 'debug');
    const slots = MODE_SLOTS.cpm.map(slot);
    // デバッグ用の 3 列では、ディスクは左の区画の切り替えの中。OS 用では、1 つだけの区画。
    fireEvent.click(tab('disk'));
    act(() => tab('disk').focus());
    choose('os');
    expect(page().getAttribute('data-layout-choice')).toBe('os');
    expectSame(MODE_SLOTS.cpm.map(slot), slots);
    expect(document.querySelector('[data-slot-tab="disk"]')).toBeNull();
    expect(document.activeElement).toBe(slot('disk'));
    expect(selected('terminal')).toBe('100');
    expect(selected('side')).toBe('10000');

    // フォーカスは、ディスクの置き場所にあるので、学習用でも、ディスクを選ぶ（ほかの区画は、始めの選択）。
    fireEvent.click(tab('memory'));
    choose('learn');
    expect(document.activeElement).toBe(slot('disk'));
    expect(selected('side')).toBe('001');
    expect(selected('code')).toBe('1000');
  });
});

describe('選んだ並びを覚えること（useLayoutChoice）', () => {
  function Probe({ mode }: { readonly mode: BoardMode }) {
    const [choice, choose] = useLayoutChoice(mode);
    return (
      <>
        <p data-choice={choice} />
        {(['debug', 'learn', 'os', 'stacked'] as const).map((next) => (
          <button key={next} type="button" onClick={() => choose(next)}>
            {next}
          </button>
        ))}
      </>
    );
  }
  const current = (): string | null => only('[data-choice]').getAttribute('data-choice');
  const press = (name: string): void => {
    fireEvent.click(only(`button:nth-of-type(${String(['debug', 'learn', 'os', 'stacked'].indexOf(name) + 1)})`));
  };

  it.each(MODES)('始めは、そのモードで覚えた並び。読んだだけでは書かない（%s）', (mode) => {
    localStorage.setItem(LAYOUT_STORAGE_KEYS[mode], 'learn');
    const setItem = vi.spyOn(localStorage, 'setItem');
    render(<Probe mode={mode} />);
    expect(current()).toBe('learn');
    expect(setItem).not.toHaveBeenCalled();
  });

  it.each(MODES)('選ぶと、そのモードのキーに覚える（%s）', (mode) => {
    const view = render(<Probe mode={mode} />);
    expect(current()).toBe('debug');
    press('learn');
    expect(current()).toBe('learn');
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS[mode])).toBe('learn');
    press('stacked');
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS[mode])).toBe('stacked');
    const other: BoardMode = mode === 'standard' ? 'cpm' : 'standard';
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS[other])).toBeNull();
    // 読むのは、作った時だけ（ほかで書き換えても、描き直しでは読み直さない）。
    localStorage.setItem(LAYOUT_STORAGE_KEYS[mode], 'debug');
    view.rerender(<Probe mode={mode} />);
    expect(current()).toBe('stacked');
    // 作り直せば、覚えた値。
    view.unmount();
    render(<Probe mode={mode} />);
    expect(current()).toBe('debug');
  });

  it.each(MODES)('覚えた値を読むのは、画面を作る時だけ（選ぶ・描き直す・画面の大きさが変わる時は、読まない）（%s）', (mode) => {
    function ChoiceBoard() {
      const [choice, choose] = useLayoutChoice(mode);
      return (
        <>
          <Board mode={mode} choice={choice} />
          <button type="button" data-choose="learn" onClick={() => choose('learn')}>
            learn
          </button>
        </>
      );
    }
    const key = LAYOUT_STORAGE_KEYS[mode];
    localStorage.setItem(key, 'stacked');
    const getItem = vi.spyOn(localStorage, 'getItem');
    const reads = (): number => getItem.mock.calls.filter(([name]) => name === key).length;
    const view = render(<ChoiceBoard />);
    expect(page().getAttribute('data-layout-choice')).toBe('stacked');
    expect(reads()).toBe(1);

    view.rerender(<ChoiceBoard />);
    fireEvent.click(only('[data-choose="learn"]'));
    expect(page().getAttribute('data-layout-choice')).toBe('learn');
    expect(page().getAttribute('data-layout')).toBe('wide');
    // 学習用の形が入らなくなって、また入る。
    media.set([MEDIUM_QUERY]);
    expect(page().getAttribute('data-layout')).toBe('stacked');
    media.set(ALL);
    expect(page().getAttribute('data-layout')).toBe('wide');
    view.rerender(<ChoiceBoard />);
    expect(reads()).toBe(1);

    // 作り直せば、読む。
    view.unmount();
    render(<ChoiceBoard />);
    expect(reads()).toBe(2);
    expect(page().getAttribute('data-layout-choice')).toBe('learn');
  });

  it('書けなくても、その画面のあいだは、選んだ並びのまま', () => {
    localStorage.setItem(LAYOUT_STORAGE_KEYS.cpm, 'learn');
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS.cpm)).toBe('learn');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    render(<Probe mode="cpm" />);
    press('os');
    expect(current()).toBe('os');
    expect(localStorage.getItem(LAYOUT_STORAGE_KEYS.cpm)).toBe('learn');
  });
});
