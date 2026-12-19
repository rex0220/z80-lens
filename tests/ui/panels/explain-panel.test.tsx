import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { createResetState } from '../../../src/core';
import type { StepResult } from '../../../src/core';
import { App } from '../../../src/ui/App';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { ExplainPanel } from '../../../src/ui/panels/ExplainPanel';
import { FakeClock } from '../../helpers/fake-clock';
import { langWrapper } from '../../helpers/lang-wrapper';

// 命令の解説の帯（docs/architecture.md S2b-6・S2b-7、S2b-8 の「画面」）。
// 文の中身は tests/ui/model/explain-text.test.ts が確かめる。ここでは、場所・開閉・連続実行中・過去の位置・
// 英語の画面・説明できないときを確かめる。

/** 0x0000: LD SP,0x8000 / 0x0003: LD A,0x7F / 0x0005: ADD A,0x01 / 0x0007: INC B / 0x0008: JR 0x0007 */
const PROGRAM = `
        ORG  0x0000
        LD   SP,0x8000
        LD   A,0x7F
        ADD  A,0x01
LOOP:   INC  B
        JR   LOOP
`;

const JAPANESE = /[぀-ヿ㐀-鿿＀-￯]/u;

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

interface Screen {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderApp(source: string = PROGRAM, lang: Lang = 'ja'): Promise<Screen> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang={lang} />);
  return { workbench, clock };
}

function click(name: RegExp | string, times = 1): void {
  for (let count = 0; count < times; count++) {
    fireEvent.click(screen.getByRole('button', { name }));
  }
}

function band(name = '命令の解説'): HTMLElement {
  return screen.getByRole('region', { name });
}

function toggle(name = '命令の解説'): HTMLElement {
  return within(band(name)).getByRole('button', { name });
}

/** 帯の中身の種類（`guide`・`running`・`failed`・`explained`）。閉じていれば undefined。 */
function state(name?: string): string | undefined {
  return band(name).querySelector('[data-explain-state]')?.getAttribute('data-explain-state') ?? undefined;
}

function part(key: string, name?: string): string | undefined {
  return band(name).querySelector(`[data-explain="${key}"]`)?.textContent ?? undefined;
}

function listItems(key: string, name?: string): string[] {
  return Array.from(band(name).querySelectorAll(`[data-explain="${key}"] li`), (item) => item.textContent ?? '');
}

describe('場所と開閉', () => {
  it('<main> の先頭（実行コントロールの下、ソースと逆アセンブルの上）に置く', async () => {
    await renderApp();
    const main = document.querySelector('main');
    const first = main?.firstElementChild;
    expect(first?.getAttribute('data-slot')).toBe('explain');
    expect(Array.from(first?.children ?? [])).toEqual([band()]);
    expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label')).slice(0, 3)).toEqual([
      '命令の解説',
      'ソース',
      '逆アセンブル',
    ]);
    // 実行コントロール（画面の最初の header）の後。
    const header = document.querySelector('header');
    expect(within(header ?? document.body).getByRole('button', { name: /Run/ })).toBeDefined();
    expect((header?.compareDocumentPosition(band()) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('既定で開き、見出しのボタンで閉じる・開く（aria-expanded。aria-controls は開いているときだけ）', async () => {
    await renderApp();
    const button = toggle();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const controls = button.getAttribute('aria-controls');
    expect(controls).not.toBeNull();
    expect(document.getElementById(controls ?? '')?.getAttribute('data-explain-state')).toBe('guide');

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.hasAttribute('aria-controls')).toBe(false);
    expect(state()).toBeUndefined();
    expect(document.getElementById(controls ?? '')).toBeNull();

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(state()).toBe('guide');
  });

  it('開閉は覚えない（localStorage に書かず、描き直すと開いている）', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    await renderApp();
    fireEvent.click(toggle());
    expect(state()).toBeUndefined();
    expect(setItem).not.toHaveBeenCalled();
    cleanup();
    await renderApp();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  });

  it('閉じていても、開けば今のステップの解説を出す', async () => {
    await renderApp();
    fireEvent.click(toggle());
    click('Step');
    fireEvent.click(toggle());
    expect(part('title')).toBe('0x0000  LD SP,0x8000');
  });

  it('読み上げの知らせ（aria-live）にしない', async () => {
    await renderApp();
    click('Step', 3);
    const root = band();
    expect(root.hasAttribute('aria-live')).toBe(false);
    expect(root.querySelectorAll('[aria-live], [role="status"], [role="log"], [role="alert"]')).toHaveLength(0);
  });
});

describe('解説', () => {
  it('対象が無いときは案内の文。Step すると、実行した命令の意味・値・T ステート', async () => {
    await renderApp();
    expect(state()).toBe('guide');
    expect(part('notice')).toBe('Step を押すと、実行した命令をここで説明します');

    click('Step');
    expect(state()).toBe('explained');
    expect(part('title')).toBe('0x0000  LD SP,0x8000');
    expect(part('meaning')).toBe('0x0000  LD SP,0x8000 : SP に 0x8000 を入れる');
    expect(listItems('values')).toEqual(['SP = 0x8000']);
    expect(part('flags')).toBeUndefined();
    expect(part('t-states')).toBe('10 T');
  });

  it('1 行目: 番地と命令を空白 2 つで分け、見出しの後ろに区切りの「:」。区切りは見出しと同じまとまりで、読み上げない（S2b-14）', async () => {
    await renderApp();
    click('Step');
    const title = band().querySelector('[data-explain="title"]');
    const separator = band().querySelector('[data-explain="separator"]');
    expect(title?.textContent).toBe('0x0000  LD SP,0x8000');
    expect(separator?.textContent).toBe(' :');
    expect(separator?.getAttribute('aria-hidden')).toBe('true');
    // 見出しのすぐ後ろで、同じまとまり（意味の文は、まとまりの外の次の要素）。
    expect(separator?.previousElementSibling).toBe(title);
    expect(separator?.parentElement?.nextElementSibling?.textContent).toBe('SP に 0x8000 を入れる');
    expect(separator?.parentElement?.parentElement?.getAttribute('data-explain')).toBe('meaning');
  });

  it('フラグの行: 変わったものを先に、色と読み上げの「変化」で示す。値とフラグの並びに名前を付ける', async () => {
    await renderApp();
    // ADD A,0x01（0x7F + 1 = 0x80）。リセットの直後の F は 0xFF なので、Z・N・C が変わる。
    click('Step', 3);
    expect(part('title')).toBe('0x0005  ADD A,0x01');
    expect(listItems('values')).toEqual(['A(0x7F) + 0x01 → A = 0x80']);
    const flags = within(band()).getByRole('list', { name: 'フラグ' });
    const items = within(flags).getAllByRole('listitem');
    expect(items.map((item) => item.getAttribute('data-changed'))).toEqual(['true', 'true', 'true', null, null, null]);
    expect(items[0]?.textContent).toBe('ゼロ Z = 0: 結果が 0 でない （変化）');
    expect(items[0]?.className).toContain('text-changed');
    expect(items[0]?.querySelector('.sr-only')?.textContent).toBe(' （変化）');
    expect(items[3]?.textContent).toBe('サイン S = 1: 結果の bit 7 が 1（負の数）');
    expect(items[3]?.className).toContain('text-muted');
    expect(within(band()).getByRole('list', { name: '実際の値' })).toBeDefined();
  });

  it('未実装の並び: 見出しと意味だけ（T ステートは出さない）', async () => {
    await renderApp(`
        ORG  0x0000
        DB   0xED,0x00
`);
    click('Step');
    expect(part('title')).toBe('0x0000  未実装の命令 0xED 0x00');
    expect(part('t-states')).toBeUndefined();
  });
});

describe('連続実行中（S2b-7）', () => {
  it('ふつうの速度では、解説を作らずに案内を出す。止めると、最後に実行した命令を説明する', async () => {
    const { clock } = await renderApp();
    click(/Run/);
    expect(state()).toBe('running');
    act(() => {
      clock.frame();
    });
    expect(state()).toBe('running');
    expect(part('notice')).toBe('連続実行中。止めると、最後に実行した命令を説明します');
    click(/Pause/);
    expect(state()).toBe('explained');
    expect(part('title')).toBe('0x0000  LD SP,0x8000');
  });

  it('毎秒 10 命令以下の速度では、連続実行中も、フレームの最後の命令を説明する', async () => {
    const { clock } = await renderApp();
    fireEvent.change(screen.getByRole('combobox', { name: '速度' }), { target: { value: '10' } });
    click(/Run/);
    // 最初の命令の前は案内。
    expect(state()).toBe('running');
    act(() => {
      clock.frame();
    });
    expect(screen.getByRole('button', { name: /Pause/ }).hasAttribute('disabled')).toBe(false);
    expect(part('title')).toBe('0x0000  LD SP,0x8000');
    act(() => {
      // 10 inst/s で 100 ミリ秒: 1 命令。
      clock.frame(100);
    });
    expect(part('title')).toBe('0x0003  LD A,0x7F');
    expect(part('t-states')).toBe('7 T');
  });

  it('Step の後に毎秒 10 命令以下で Run すると、最初のフレームまでは今の位置の説明と図のまま（帯の高さを変えない。S2b-12）', async () => {
    localStorage.setItem('z80-lens.flow', 'open');
    const { clock } = await renderApp();
    click('Step');
    expect(part('title')).toBe('0x0000  LD SP,0x8000');
    fireEvent.change(screen.getByRole('combobox', { name: '速度' }), { target: { value: '1' } });
    click(/Run/);
    // CPU はまだ動いていないので、今の状態へ着いた命令の説明のまま（案内に替えて、帯を 1 フレームだけ縮めない）。
    expect(state()).toBe('explained');
    expect(part('title')).toBe('0x0000  LD SP,0x8000');
    expect(band().querySelector('svg[role="img"]')).not.toBeNull();
    // 最初のフレームで 1 命令進む。
    act(() => {
      clock.frame();
    });
    expect(part('title')).toBe('0x0003  LD A,0x7F');
    click(/Pause/);
  });

  it('連続実行中に速度を変えると、帯もそれに合わせる', async () => {
    const { clock } = await renderApp();
    click(/Run/);
    act(() => {
      clock.frame();
    });
    expect(state()).toBe('running');
    fireEvent.change(screen.getByRole('combobox', { name: '速度' }), { target: { value: '1' } });
    expect(state()).toBe('explained');
  });
});

describe('過去の位置（Step Back・スライダー・検索）', () => {
  it('その位置へ着いた命令を説明する。位置 0 では案内', async () => {
    const { workbench } = await renderApp();
    click('Step', 3);
    click('Step Back');
    expect(part('title')).toBe('0x0003  LD A,0x7F');
    expect(listItems('values')).toEqual(['A = 0x7F']);

    const slider = screen.getByRole('slider', { name: '履歴の位置' });
    fireEvent.change(slider, { target: { value: '0' } });
    expect(state()).toBe('guide');
    fireEvent.change(slider, { target: { value: '1' } });
    expect(part('title')).toBe('0x0000  LD SP,0x8000');

    act(() => {
      expect(workbench.searchHistory({ kind: 'pc', address: 0x0005 }, 'forward')).toBe('moved');
    });
    expect(part('title')).toBe('0x0005  ADD A,0x01');
  });
});

describe('英語の画面', () => {
  it('帯の名前・案内・解説が英語になる（日本語が残らない）', async () => {
    await renderApp(PROGRAM, 'en');
    const name = 'Instruction explanation';
    expect(part('notice', name)).toBe('Press Step to see the executed instruction explained here');
    click('Step', 3);
    expect(part('title', name)).toBe('0x0005  ADD A,0x01');
    expect(within(band(name)).getByRole('list', { name: 'Flags' })).toBeDefined();
    expect(within(band(name)).getByRole('list', { name: 'Values' })).toBeDefined();
    expect(band(name).querySelector('[data-changed] .sr-only')?.textContent).toBe(' (changed)');
    expect(band(name).textContent).not.toMatch(JAPANESE);
  });

  it('言語を切り替えると、帯の文も切り替わる', async () => {
    await renderApp();
    click('Step');
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(part('title', 'Instruction explanation')).toBe('0x0000  LD SP,0x8000');
    expect(part('meaning', 'Instruction explanation')).toBe('0x0000  LD SP,0x8000 : Load SP with 0x8000');
    fireEvent.click(screen.getByRole('button', { name: 'JA' }));
    expect(part('title')).toBe('0x0000  LD SP,0x8000');
  });
});

describe('図（S2b-5 (c)、S2b-6）', () => {
  function diagramButton(name = '命令の解説', label = 'データの流れの図'): HTMLElement {
    return within(band(name)).getByRole('button', { name: label });
  }

  function diagram(name = '命令の解説'): Element | null {
    return band(name).querySelector('svg[role="img"]');
  }

  function arrowKeys(name?: string): string[] {
    return Array.from(diagram(name)?.querySelectorAll('[data-arrow]') ?? [], (item) => item.getAttribute('data-arrow') ?? '');
  }

  it('既定で閉じる。開くと文の下に図を描き、開閉を localStorage に覚える', async () => {
    await renderApp();
    const button = diagramButton();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.hasAttribute('aria-controls')).toBe(false);
    expect(diagram()).toBeNull();

    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(localStorage.getItem('z80-lens.flow')).toBe('open');
    const container = document.getElementById(button.getAttribute('aria-controls') ?? '');
    expect(container).not.toBeNull();
    // 対象のステップが無いあいだは、図を描かない。
    expect(diagram()).toBeNull();

    click('Step');
    const svg = screen.getByRole('img', { name: 'データの流れの図: SP に 0x8000 を入れる' });
    expect(container?.contains(svg)).toBe(true);
    expect(arrowKeys()).toEqual(['rom>control', 'control>sp']);
    expect(svg.querySelector('[data-box="sp"]')?.getAttribute('data-state')).toBe('written');
    // 訳す箱の名前（ALU・PC・SP・ROM・RAM・CPU は英語のまま）。
    expect(Array.from(svg.querySelectorAll('[data-box] > text:first-of-type'), (text) => text.textContent)).toEqual([
      'SP',
      'PC',
      '制御部',
      'ALU',
      'フラグ',
      'レジスタ',
      'INT / NMI',
      'ROM',
      'RAM',
      'I/O ポート',
    ]);
    // 図は文の後。
    expect((band().querySelector('[data-explain="t-states"]')?.compareDocumentPosition(svg) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(button);
    expect(localStorage.getItem('z80-lens.flow')).toBe('closed');
    expect(diagram()).toBeNull();
    expect(button.hasAttribute('aria-controls')).toBe(false);
  });

  it('覚えた開閉で始まる。localStorage が読めなければ閉じている', async () => {
    localStorage.setItem('z80-lens.flow', 'open');
    await renderApp();
    expect(diagramButton().getAttribute('aria-expanded')).toBe('true');
    click('Step');
    expect(diagram()).not.toBeNull();
    cleanup();

    // 覚えた値（`open`）は残したまま、localStorage に触れると例外を出す。
    const denied = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError: storage is disabled');
    });
    try {
      await renderApp();
      expect(diagramButton().getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(diagramButton());
      expect(diagramButton().getAttribute('aria-expanded')).toBe('true');
    } finally {
      denied.mockRestore();
    }
  });

  it('帯を閉じると、図のボタンも図も出さない（図の開閉は覚えたまま）', async () => {
    localStorage.setItem('z80-lens.flow', 'open');
    await renderApp();
    click('Step');
    fireEvent.click(toggle());
    expect(within(band()).queryByRole('button', { name: 'データの流れの図' })).toBeNull();
    expect(diagram()).toBeNull();
    fireEvent.click(toggle());
    expect(diagram()).not.toBeNull();
    expect(localStorage.getItem('z80-lens.flow')).toBe('open');
  });

  it('Step のたびに、矢印を 1 回だけ動かす（実線は線を引く、点線と札は浮かび上がる）', async () => {
    localStorage.setItem('z80-lens.flow', 'open');
    await renderApp();
    click('Step');
    const fetch = diagram()?.querySelector('[data-arrow="rom>control"]');
    const load = diagram()?.querySelector('[data-arrow="control>sp"]');
    expect(fetch?.getAttribute('class')).toBe('flow-fade');
    expect(fetch?.querySelector('path')?.getAttribute('class')).not.toContain('flow-draw');
    expect(load?.querySelector('path')?.getAttribute('class')).toContain('flow-draw');
    expect(load?.querySelector('path')?.getAttribute('pathLength')).toBe('1');
    click('Step');
    // 作り直すので、動きが最初から始まる。
    expect(diagram()?.querySelector('[data-arrow="rom>control"]')).not.toBe(fetch);
    expect(arrowKeys()).toEqual(['rom>control', 'control>registers']);
  });

  it('図・帯を開き直しても、同じステップの動きを出し直さない。次の Step では動かす（S2b-12）', async () => {
    localStorage.setItem('z80-lens.flow', 'open');
    await renderApp();
    click('Step');
    expect(diagram()?.querySelector('.flow-fade')).not.toBeNull();
    fireEvent.click(diagramButton());
    fireEvent.click(diagramButton());
    expect(diagram()).not.toBeNull();
    expect(diagram()?.querySelector('.flow-fade, .flow-draw')).toBeNull();
    // 帯の開き直しも（図の開き直しとは別の Step で）。
    click('Step');
    expect(diagram()?.querySelector('.flow-fade')).not.toBeNull();
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(diagram()).not.toBeNull();
    expect(diagram()?.querySelector('.flow-fade, .flow-draw')).toBeNull();
    click('Step');
    expect(diagram()?.querySelector('.flow-fade')).not.toBeNull();
    expect(diagram()?.querySelector('.flow-draw')).not.toBeNull();
  });

  it('図を閉じたまま Step してから開いても、動かさない（動きは、Step などで動かしたときだけ。S2b-12）', async () => {
    await renderApp();
    click('Step');
    fireEvent.click(diagramButton());
    expect(arrowKeys()).toEqual(['rom>control', 'control>sp']);
    expect(diagram()?.querySelector('.flow-fade, .flow-draw')).toBeNull();
  });

  it('連続実行中は図を描かない（毎秒 10 命令以下を除く）。連続実行の後は動かさない', async () => {
    localStorage.setItem('z80-lens.flow', 'open');
    const { clock } = await renderApp();
    click(/Run/);
    act(() => {
      clock.frame();
    });
    expect(diagram()).toBeNull();
    click(/Pause/);
    expect(arrowKeys()).toEqual(['rom>control', 'control>sp']);
    expect(diagram()?.querySelector('[data-arrow]')?.getAttribute('class') ?? '').toBe('');

    fireEvent.change(screen.getByRole('combobox', { name: '速度' }), { target: { value: '10' } });
    click(/Run/);
    act(() => {
      clock.frame(100);
    });
    expect(diagram()).not.toBeNull();
    expect(diagram()?.querySelector('.flow-fade, .flow-draw')).toBeNull();
  });

  it('過去の位置でも、その位置へ着いた命令の図', async () => {
    localStorage.setItem('z80-lens.flow', 'open');
    await renderApp();
    click('Step', 3);
    expect(arrowKeys()).toEqual(['rom>control', 'registers>alu', 'control>alu', 'alu>registers', 'alu>flags']);
    click('Step Back');
    expect(arrowKeys()).toEqual(['rom>control', 'control>registers']);
    expect(diagram()?.querySelector('[data-slot="A"]')?.getAttribute('data-state')).toBe('written');
    fireEvent.change(screen.getByRole('slider', { name: '履歴の位置' }), { target: { value: '0' } });
    expect(diagram()).toBeNull();
  });

  it('英語の画面: 箱の名前と読み上げが英語（ALU・PC・SP・ROM・RAM は同じ）', async () => {
    localStorage.setItem('z80-lens.flow', 'open');
    await renderApp(PROGRAM, 'en');
    const name = 'Instruction explanation';
    expect(diagramButton(name, 'Data flow diagram').getAttribute('aria-expanded')).toBe('true');
    click('Step');
    const svg = screen.getByRole('img', { name: 'Data flow diagram: Load SP with 0x8000' });
    const texts = Array.from(svg.querySelectorAll('[data-box] > text:first-of-type'), (text) => text.textContent);
    expect(texts).toEqual(['SP', 'PC', 'Control Unit', 'ALU', 'Flags', 'Registers', 'INT / NMI', 'ROM', 'RAM', 'I/O Ports']);
    expect(svg.textContent).not.toMatch(JAPANESE);
  });
});

describe('説明できないとき', () => {
  it('ステップと状態が組でなくても、画面を止めずに「説明できない」を出す', () => {
    const step: StepResult = {
      status: 'executed',
      interrupt: undefined,
      pc: 0x0000,
      bytes: [0xDD],
      tStates: 4,
      halted: false,
      stateChanges: [],
      changedFlags: 0,
      memoryReads: [],
      memoryWrites: [],
      ioEvents: [],
    };
    render(
      <ExplainPanel
        snapshot={{ mode: 'standard', running: false, speedId: '100', lastStep: step, cpu: createResetState(), effect: undefined }}
      />,
      { wrapper: langWrapper('ja') },
    );
    expect(state()).toBe('failed');
    expect(part('notice')).toBe('このステップは説明できませんでした');
    expect(band().querySelector('[data-explain="notice"]')?.className).toContain('text-error');
  });
});
