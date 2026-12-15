import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { LANG_STORAGE_KEY } from '../../../src/ui/browser-lang';
import { useLang, useMessages } from '../../../src/ui/hooks/use-lang';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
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
