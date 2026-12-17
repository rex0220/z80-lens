import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { AssemblerAdapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { LANG_STORAGE_KEY } from '../../../src/ui/browser-lang';
import { useLang, useMessages } from '../../../src/ui/hooks/use-lang';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { FakeClock } from '../../helpers/fake-clock';

// ヘッダーの言語の切り替え（docs/architecture.md S1-3 (c)(d)）。

const PROGRAM = `
        ORG  0x0000
        LD   A,0x7F
        ADD  A,0x01
        HALT
`;

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.lang = '';
  window.history.replaceState(null, '', '/');
});

async function renderApp(initialLang: Lang): Promise<Workbench> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang={initialLang} />);
  return workbench;
}

function switcher(): HTMLElement {
  return screen.getByRole('group', { name: /表示の言語|Display language/ });
}

function langButton(label: 'JA' | 'EN'): HTMLButtonElement {
  return screen.getByRole('button', { name: label });
}

function pressed(): string[] {
  return (['JA', 'EN'] as const).filter((label) => langButton(label).getAttribute('aria-pressed') === 'true');
}

/** 日本語の文字（かな・漢字・全角の記号）。 */
const JAPANESE = /[\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]/u;

/** パネルの見出し（`<section aria-label>`）。画面の並びの順。 */
const PANEL_TITLES: Readonly<Record<Lang, readonly string[]>> = {
  ja: ['命令の解説', 'ソース', '逆アセンブル', 'フラグ', 'レジスタ', 'UART ターミナル', 'LED', 'DIP スイッチ', '7 セグメント LED', '画面とキー', 'メモリ', 'スタック'],
  en: ['Instruction explanation', 'Source', 'Disassembly', 'Flags', 'Registers', 'UART terminal', 'LED', 'DIP switches', '7-segment LED', 'Screen and keys', 'Memory', 'Stack'],
};

function panelTitles(): string[] {
  return screen.getAllByRole('region').map((region) => region.getAttribute('aria-label') ?? '');
}

function editorContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>('.cm-content');
  if (content === null) {
    throw new Error('エディタが無い');
  }
  return content;
}

/** 読み上げや表示に出る属性の値。 */
const TEXT_ATTRIBUTES = ['title', 'aria-label', 'aria-valuetext', 'placeholder', 'alt'] as const;

/**
 * 画面に出る文（文字と、`TEXT_ATTRIBUTES` の値）のうち、日本語の文字を含むもの。
 * `skip` に当たる要素（とその中）は見ない。
 */
function japaneseTexts(skip: (element: Element) => boolean): string[] {
  const found: string[] = [];
  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      if (JAPANESE.test(text)) {
        found.push(text);
      }
      return;
    }
    if (!(node instanceof Element) || skip(node)) {
      return;
    }
    for (const name of TEXT_ATTRIBUTES) {
      const value = node.getAttribute(name);
      if (value !== null && JAPANESE.test(value)) {
        found.push(`${name}=${value}`);
      }
    }
    node.childNodes.forEach(visit);
  };
  visit(document.body);
  return found;
}

describe('言語の切り替え', () => {
  it('最初の言語で描く（日本語）', async () => {
    await renderApp('ja');
    expect(switcher().getAttribute('aria-label')).toBe('表示の言語');
    expect(pressed()).toEqual(['JA']);
    expect(document.documentElement.lang).toBe('ja');
  });

  it('最初の言語で描く（英語）', async () => {
    await renderApp('en');
    expect(switcher().getAttribute('aria-label')).toBe('Display language');
    expect(pressed()).toEqual(['EN']);
    expect(document.documentElement.lang).toBe('en');
  });

  it('ボタンは JA、EN の順で、ツールチップはその言語の名前', async () => {
    await renderApp('ja');
    const buttons = Array.from(switcher().querySelectorAll('button'));
    expect(buttons.map((button) => button.textContent)).toEqual(['JA', 'EN']);
    expect(buttons.map((button) => button.title)).toEqual(['日本語', 'English']);
  });

  it('EN を押すと、文・押されたボタン・<html lang>・覚えた言語が変わる。JA で戻る', async () => {
    await renderApp('ja');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBeNull();

    fireEvent.click(langButton('EN'));
    expect(switcher().getAttribute('aria-label')).toBe('Display language');
    expect(pressed()).toEqual(['EN']);
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('en');

    fireEvent.click(langButton('JA'));
    expect(switcher().getAttribute('aria-label')).toBe('表示の言語');
    expect(pressed()).toEqual(['JA']);
    expect(document.documentElement.lang).toBe('ja');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('ja');
  });

  it('今の言語のボタンを押しても、何も書かない', async () => {
    await renderApp('ja');
    fireEvent.click(langButton('JA'));
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBeNull();
    expect(pressed()).toEqual(['JA']);
  });

  it('切り替えても、ボードと実行の状態は変わらない（スナップショットが同じもののまま）', async () => {
    const workbench = await renderApp('ja');
    workbench.step();
    workbench.step();
    const before = workbench.getSnapshot();

    fireEvent.click(langButton('EN'));
    fireEvent.click(langButton('JA'));
    expect(workbench.getSnapshot()).toBe(before);
    expect(before.cpu.PC).toBe(0x0004);
  });

  it('EN にすると、model が作る文（状態・累計・履歴・速度の名前・フラグの説明）も英語になり、JA で戻る', async () => {
    await renderApp('ja');
    const maxOption = (): string | null | undefined => document.querySelector('option[value="max"]')?.textContent;
    const japanese = ['停止中', '0 命令・0 T ステート', '履歴 0 / 0（まだ記録がありません）'];
    const english = ['Stopped', '0 instructions · 0 T-states', 'History 0 / 0 (nothing recorded yet)'];
    for (const text of japanese) {
      expect(screen.getByText(text)).toBeDefined();
    }
    expect(maxOption()).toBe('最高速');
    expect(document.querySelector('[title="ゼロ（Zero）: 結果が 0"]')).not.toBeNull();

    fireEvent.click(langButton('EN'));
    for (const text of english) {
      expect(screen.getByText(text)).toBeDefined();
    }
    for (const text of japanese) {
      expect(screen.queryByText(text)).toBeNull();
    }
    expect(maxOption()).toBe('Max');
    expect(document.querySelector('[title="Zero: the result is 0"]')).not.toBeNull();

    fireEvent.click(langButton('JA'));
    for (const text of japanese) {
      expect(screen.getByText(text)).toBeDefined();
    }
    expect(maxOption()).toBe('最高速');
  });

  it('EN にすると、パネルの見出し・ラベル・ツールチップ・読み上げの文も英語になり、JA で戻る', async () => {
    const workbench = await renderApp('ja');
    act(() => workbench.step());
    expect(panelTitles()).toEqual(PANEL_TITLES.ja);
    expect(screen.getByRole('switch', { name: 'スイッチ 7' })).toBeDefined();
    expect(screen.getByRole('slider', { name: '履歴の位置' })).toBeDefined();

    fireEvent.click(langButton('EN'));
    expect(panelTitles()).toEqual(PANEL_TITLES.en);
    // 実行コントロールとサンプル。
    expect(screen.getByRole('slider', { name: 'History position' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Go to latest' })).toBeDefined();
    expect(screen.getByRole('checkbox', { name: 'Record history' }).parentElement?.title).toMatch(/^Turning this off/);
    expect(screen.getByText('Status')).toBeDefined();
    expect(screen.getByText('Total')).toBeDefined();
    expect(screen.getByText('Measured speed')).toBeDefined();
    expect(screen.getByRole('combobox', { name: /^Sample/ })).toBeDefined();
    // ソースと逆アセンブル。
    expect(editorContent().getAttribute('aria-label')).toBe('Assembly source');
    expect(screen.getByText(/^Click a line number or press F9/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Breakpoint at 0x0000' })).toBeDefined();
    expect(document.querySelector('tr[data-current="true"]')?.textContent).toContain(' (next instruction)');
    // レジスタとフラグ。
    const registers = within(screen.getByRole('region', { name: 'Registers' }));
    expect(registers.getAllByRole('columnheader').map((cell) => cell.textContent).slice(0, 4)).toEqual([
      'Name', 'Hex', 'Dec', 'Bin',
    ]);
    expect(document.querySelector('tr[data-register="A"]')?.getAttribute('title')).toBe('Previous: FF');
    expect(document.querySelector('tr[data-register="A"] th')?.textContent).toBe('A• (changed; previous FF)');
    expect(document.querySelector('[data-register-change="A"]')?.textContent).toBe('A FF → to 7F');
    // デバイス。
    expect(screen.getByRole('switch', { name: 'Switch 7' })).toBeDefined();
    expect(screen.getByTitle('Value returned when port 0x11 is read').textContent).toBe('0x11 → 00 (0000 0000)');
    expect(document.querySelector('[data-led="0"]')?.textContent).toBe('0LED 0: off');
    expect(document.querySelector('[data-digit="0"] svg')?.getAttribute('aria-label')).toBe('Digit 1 from the left: off');
    expect(document.querySelector('[data-digit="0"]')?.getAttribute('title')).toBe('Last value written to port 0x12: 00');
    expect(screen.getByRole('log', { name: 'UART output' })).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'UART input' })).toBeDefined();
    expect(document.querySelector('[data-uart="break"]')?.textContent).toBe('Break flag 0');
    // メモリとスタック。
    expect(screen.getByRole('group', { name: 'Memory contents' })).toBeDefined();
    expect(screen.getByRole('checkbox', { name: 'Follow memory accesses' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'PC' }).title).toBe('Go to 0002');
    expect(document.querySelector('tr[data-position="sp"]')?.textContent).toContain(' (top of stack)');
    // ADD A,0x01（7F + 1 = 80）で Z が 1 から 0 に変わる（リセットの直後の F は FF）。
    // 読み上げでは、説明の後に空白を空けて「変化」を添える。
    act(() => workbench.step());
    const zero = document.querySelector('[data-flag="Z"]');
    expect(zero?.getAttribute('data-changed')).toBe('true');
    expect(zero?.querySelector('.sr-only')?.textContent).toBe('Zero: the result is 0 (changed)');

    fireEvent.click(langButton('JA'));
    expect(panelTitles()).toEqual(PANEL_TITLES.ja);
    expect(screen.getByRole('switch', { name: 'スイッチ 7' })).toBeDefined();
    expect(editorContent().getAttribute('aria-label')).toBe('アセンブリのソース');
    expect(document.querySelector('[data-register-change="A"]')?.textContent).toBe('A 7F → から 80');
    expect(document.querySelector('[data-flag="Z"] .sr-only')?.textContent).toBe('ゼロ（Zero）: 結果が 0 （変化）');
  });

  it('切り替えても、エディタは作り直さず、読み上げ用の名前だけを入れ替える', async () => {
    await renderApp('ja');
    const content = editorContent();
    expect(content.getAttribute('aria-label')).toBe('アセンブリのソース');

    fireEvent.click(langButton('EN'));
    expect(editorContent()).toBe(content);
    expect(content.getAttribute('aria-label')).toBe('Assembly source');

    fireEvent.click(langButton('JA'));
    expect(editorContent()).toBe(content);
    expect(content.getAttribute('aria-label')).toBe('アセンブリのソース');
  });

  it('EN の画面には、日本語の文字が残らない（言語の切り替えのボタンを除く）', async () => {
    const workbench = await renderApp('en');
    act(() => workbench.step());
    // 読み込みの確認と、アセンブルエラーの一覧も出しておく。
    fireEvent.change(screen.getByRole('combobox', { name: /^Sample/ }), { target: { value: PRESET_PROGRAMS[0]?.id } });
    expect(screen.getByRole('alertdialog', { name: 'Confirm loading a sample' })).toBeDefined();
    act(() => workbench.setSource('        ORG  0x0000\n        BOGUS A\n'));
    await act(async () => {
      await workbench.assemble();
    });
    expect(screen.getByText(/^Assembly errors: 1 \(the program on the board is unchanged\)$/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Line 2' })).toBeDefined();
    expect(screen.getByText('Unapplied changes')).toBeDefined();

    // 言語の切り替えのボタンのツールチップは、それぞれの言語で書いた名前（JA は「日本語」）。
    const skipped = (element: Element): boolean => element === switcher();
    expect(japaneseTexts(skipped)).toEqual([]);
    // 除いたものが本当に日本語を含む（除き方が広すぎない）ことも確かめる。
    expect(japaneseTexts(() => false)).toEqual(['title=日本語']);
  });

  it.each(PRESET_PROGRAMS.map((sample) => [sample.id, sample] as const))(
    'プリセット %s を読み込んだ EN の画面にも、日本語の文字が残らない（エディタの中のソースも）',
    async (_id, sample) => {
      const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
      expect((await workbench.loadSource(sample.source)).status).toBe('loaded');
      render(<App workbench={workbench} initialLang="en" />);
      expect(editorContent().textContent).toContain(`; ${sample.title.en}`);
      expect(japaneseTexts((element) => element === switcher())).toEqual([]);
    },
  );

  it('サンプルの表示名と説明（ツールチップ）は、今の言語で出す', async () => {
    const sample = PRESET_PROGRAMS[0];
    if (sample === undefined) {
      throw new Error('サンプルが無い');
    }
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect((await workbench.loadSource(sample.source)).status).toBe('loaded');
    render(<App workbench={workbench} initialLang="ja" />);
    const select = (): HTMLSelectElement => screen.getByRole('combobox', { name: /^(サンプル|Sample)/ });
    const titles = (): (string | null)[] => Array.from(select().options).slice(1).map((option) => option.textContent);
    expect(select().value).toBe(sample.id);
    expect(titles()).toEqual(PRESET_PROGRAMS.map(({ title }) => title.ja));
    expect(select().title).toBe(sample.description.ja);

    fireEvent.click(langButton('EN'));
    expect(titles()).toEqual(PRESET_PROGRAMS.map(({ title }) => title.en));
    expect(select().title).toBe(sample.description.en);
    expect(select().value).toBe(sample.id);

    fireEvent.click(langButton('JA'));
    expect(titles()).toEqual(PRESET_PROGRAMS.map(({ title }) => title.ja));
    expect(select().title).toBe(sample.description.ja);
  });

  it('アセンブルエラーの件数と行を、今の言語で出す（行の分からないエラーも）', async () => {
    // 実際のアセンブラは最初の誤りで止まる（1 件）。件数の数え方を確かめるため、2 件を返すものに替える。
    const real = createAsm80Adapter();
    const assembler: AssemblerAdapter = {
      name: 'two-errors',
      assemble: async (source) =>
        source.includes('BOGUS')
          ? { ok: false, errors: [{ line: 2, message: 'unknown instruction' }, { line: undefined, message: 'other' }] }
          : real.assemble(source),
    };
    const workbench = new Workbench({ clock: new FakeClock(), assembler });
    expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
    render(<App workbench={workbench} initialLang="en" />);
    act(() => workbench.setSource('        NOP\n        BOGUS\n'));
    await act(async () => {
      await workbench.assemble();
    });

    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('Assembly errors: 2 (the program on the board is unchanged)')).toBeDefined();
    expect(within(alert).getByRole('button', { name: 'Line 2' })).toBeDefined();
    expect(within(alert).getByText('Line ?')).toBeDefined();

    fireEvent.click(langButton('JA'));
    expect(within(alert).getByText('アセンブルエラー: 2 件（ボードのプログラムは変わっていません）')).toBeDefined();
    expect(within(alert).getByRole('button', { name: '行 2' })).toBeDefined();
    expect(within(alert).getByText('行不明')).toBeDefined();
  });

  it('URL に lang があれば書き換え、ほかの部分は残す', async () => {
    window.history.replaceState(null, '', '/?sample=led-counter&lang=ja#code=1.abc');
    await renderApp('ja');
    fireEvent.click(langButton('EN'));
    expect(window.location.search).toBe('?sample=led-counter&lang=en');
    expect(window.location.hash).toBe('#code=1.abc');
  });
});

describe('言語の文脈', () => {
  it('文脈の外で使うと、例外を出す（黙ってどちらかの言語にならない）', () => {
    expect(() => renderHook(() => useLang())).toThrow('useLang must be called inside LangContext');
    expect(() => renderHook(() => useMessages())).toThrow('useLang must be called inside LangContext');
  });
});
