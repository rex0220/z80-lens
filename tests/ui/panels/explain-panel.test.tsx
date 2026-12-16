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
    expect(main?.firstElementChild).toBe(band());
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
    expect(part('title')).toBe('0x0000 の LD SP,0x8000');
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
    expect(part('title')).toBe('0x0000 の LD SP,0x8000');
    expect(part('meaning')).toBe('0x0000 の LD SP,0x8000 SP に 0x8000 を入れる');
    expect(listItems('values')).toEqual(['SP = 0x8000']);
    expect(part('flags')).toBeUndefined();
    expect(part('t-states')).toBe('10 T');
  });

  it('フラグの行: 変わったものを先に、色と読み上げの「変化」で示す。値とフラグの並びに名前を付ける', async () => {
    await renderApp();
    // ADD A,0x01（0x7F + 1 = 0x80）。リセットの直後の F は 0xFF なので、Z・N・C が変わる。
    click('Step', 3);
    expect(part('title')).toBe('0x0005 の ADD A,0x01');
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
    expect(part('title')).toBe('0x0000 の未実装の命令 0xED 0x00');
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
    expect(part('title')).toBe('0x0000 の LD SP,0x8000');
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
    expect(part('title')).toBe('0x0000 の LD SP,0x8000');
    act(() => {
      // 10 inst/s で 100 ミリ秒: 1 命令。
      clock.frame(100);
    });
    expect(part('title')).toBe('0x0003 の LD A,0x7F');
    expect(part('t-states')).toBe('7 T');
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
    expect(part('title')).toBe('0x0003 の LD A,0x7F');
    expect(listItems('values')).toEqual(['A = 0x7F']);

    const slider = screen.getByRole('slider', { name: '履歴の位置' });
    fireEvent.change(slider, { target: { value: '0' } });
    expect(state()).toBe('guide');
    fireEvent.change(slider, { target: { value: '1' } });
    expect(part('title')).toBe('0x0000 の LD SP,0x8000');

    act(() => {
      expect(workbench.searchHistory({ kind: 'pc', address: 0x0005 }, 'forward')).toBe('moved');
    });
    expect(part('title')).toBe('0x0005 の ADD A,0x01');
  });
});

describe('英語の画面', () => {
  it('帯の名前・案内・解説が英語になる（日本語が残らない）', async () => {
    await renderApp(PROGRAM, 'en');
    const name = 'Instruction explanation';
    expect(part('notice', name)).toBe('Press Step to see the executed instruction explained here');
    click('Step', 3);
    expect(part('title', name)).toBe('ADD A,0x01 at 0x0005');
    expect(within(band(name)).getByRole('list', { name: 'Flags' })).toBeDefined();
    expect(within(band(name)).getByRole('list', { name: 'Values' })).toBeDefined();
    expect(band(name).querySelector('[data-changed] .sr-only')?.textContent).toBe(' (changed)');
    expect(band(name).textContent).not.toMatch(JAPANESE);
  });

  it('言語を切り替えると、帯の文も切り替わる', async () => {
    await renderApp();
    click('Step');
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(part('title', 'Instruction explanation')).toBe('LD SP,0x8000 at 0x0000');
    expect(part('meaning', 'Instruction explanation')).toBe('LD SP,0x8000 at 0x0000 Load SP with 0x8000');
    fireEvent.click(screen.getByRole('button', { name: 'JA' }));
    expect(part('title')).toBe('0x0000 の LD SP,0x8000');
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
    render(<ExplainPanel snapshot={{ running: false, speedId: '100', lastStep: step, cpu: createResetState() }} />, {
      wrapper: langWrapper('ja'),
    });
    expect(state()).toBe('failed');
    expect(part('notice')).toBe('このステップは説明できませんでした');
    expect(band().querySelector('[data-explain="notice"]')?.className).toContain('text-error');
  });
});
