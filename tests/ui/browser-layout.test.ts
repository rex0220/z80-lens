import { describe, expect, it } from 'vitest';
import { LAYOUT_STORAGE_KEYS, readLayoutChoice, rememberLayoutChoice } from '../../src/ui/browser-layout';
import type { LayoutBrowser } from '../../src/ui/browser-layout';
import { layoutChoices } from '../../src/ui/model/layout';
import type { BoardMode } from '../../src/ui/model/layout';

// 選んだ並びについて、ブラウザとの間の薄い層（docs/architecture.md SU3-3 (f)）。
// 偽のブラウザ（localStorage）を渡して調べる。

interface FakeBrowser extends LayoutBrowser {
  readonly stored: Map<string, string>;
  /**
   * localStorage に触った順（取り出しは `localStorage`、呼び出しは `get キー`・`set キー 値`）。例外を出したものも入る
   * （取り出しや呼び出しを、やり直せば、ここに残る）。
   */
  readonly calls: string[];
}

function fakeBrowser(stored: Readonly<Record<string, string>> = {}, mode: 'ok' | 'access' | 'calls' = 'ok'): FakeBrowser {
  const map = new Map(Object.entries(stored));
  const calls: string[] = [];
  const fail = (): never => {
    throw new Error('SecurityError: storage is disabled');
  };
  const storage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (key) => {
      calls.push(`get ${key}`);
      return mode === 'calls' ? fail() : (map.get(key) ?? null);
    },
    setItem: (key, value) => {
      calls.push(`set ${key} ${value}`);
      if (mode === 'calls') {
        fail();
      }
      map.set(key, value);
    },
  };
  return {
    stored: map,
    calls,
    get localStorage(): Pick<Storage, 'getItem' | 'setItem'> {
      calls.push('localStorage');
      return mode === 'access' ? fail() : storage;
    },
  };
}

const MODES: readonly BoardMode[] = ['standard', 'cpm'];

describe('LAYOUT_STORAGE_KEYS', () => {
  it('モードごとに、別のキー', () => {
    expect(LAYOUT_STORAGE_KEYS).toEqual({
      standard: 'z80-lens.layout.standard',
      cpm: 'z80-lens.layout.cpm',
      lrexos: 'z80-lens.layout.lrexos',
    });
  });
});

describe('readLayoutChoice', () => {
  it.each(MODES)('覚えていなければ、デバッグ用（%s）', (mode) => {
    expect(readLayoutChoice(mode, fakeBrowser())).toBe('debug');
  });

  it.each(MODES)('そのモードで選べる名前なら、それ（%s）', (mode) => {
    for (const choice of layoutChoices(mode)) {
      expect([choice, readLayoutChoice(mode, fakeBrowser({ [LAYOUT_STORAGE_KEYS[mode]]: choice }))]).toEqual([
        choice,
        choice,
      ]);
    }
  });

  it('OS の操作用は、CP/M モードだけ。標準モードで覚えていたら、デバッグ用', () => {
    expect(readLayoutChoice('cpm', fakeBrowser({ [LAYOUT_STORAGE_KEYS.cpm]: 'os' }))).toBe('os');
    expect(readLayoutChoice('standard', fakeBrowser({ [LAYOUT_STORAGE_KEYS.standard]: 'os' }))).toBe('debug');
  });

  it.each(['', 'wide', 'medium', 'Learn', 'learn ', 'DEBUG', 'null'])('知らない名前（%j）なら、デバッグ用', (value) => {
    for (const mode of MODES) {
      expect([mode, readLayoutChoice(mode, fakeBrowser({ [LAYOUT_STORAGE_KEYS[mode]]: value }))]).toEqual([
        mode,
        'debug',
      ]);
    }
  });

  it('読むのは、そのモードのキーだけ（ほかのモードの値は使わない）', () => {
    const browser = fakeBrowser({ [LAYOUT_STORAGE_KEYS.cpm]: 'learn', [LAYOUT_STORAGE_KEYS.standard]: 'stacked' });
    expect(readLayoutChoice('standard', browser)).toBe('stacked');
    expect(readLayoutChoice('cpm', browser)).toBe('learn');
    expect(browser.calls).toEqual([
      'localStorage',
      `get ${LAYOUT_STORAGE_KEYS.standard}`,
      'localStorage',
      `get ${LAYOUT_STORAGE_KEYS.cpm}`,
    ]);
    expect(readLayoutChoice('standard', fakeBrowser({ [LAYOUT_STORAGE_KEYS.cpm]: 'learn' }))).toBe('debug');
    expect(readLayoutChoice('cpm', fakeBrowser({ [LAYOUT_STORAGE_KEYS.standard]: 'learn' }))).toBe('debug');
  });

  it.each(MODES)('読むのは、そのモードのキーを 1 回だけ。読むだけでは、書かない（直さない）（%s）', (mode) => {
    const key = LAYOUT_STORAGE_KEYS[mode];
    const other = LAYOUT_STORAGE_KEYS[mode === 'standard' ? 'cpm' : 'standard'];
    for (const value of [undefined, 'learn', 'stacked', 'os', 'Learn', '']) {
      const initial: Record<string, string> = { [other]: 'learn' };
      if (value !== undefined) {
        initial[key] = value;
      }
      const browser = fakeBrowser(initial);
      readLayoutChoice(mode, browser);
      expect([value, browser.calls]).toEqual([value, ['localStorage', `get ${key}`]]);
      expect(Object.fromEntries(browser.stored)).toEqual(initial);
    }
  });

  it.each(MODES)('localStorage が例外を出したら、デバッグ用。やり直さず、ほかのキーも読まない（%s）', (mode) => {
    // 取り出すだけで例外: 取り出しは 1 回。
    const access = fakeBrowser({}, 'access');
    expect(readLayoutChoice(mode, access)).toBe('debug');
    expect(access.calls).toEqual(['localStorage']);
    // 呼ぶと例外: 取り出しも呼び出しも 1 回。
    const calls = fakeBrowser({ [LAYOUT_STORAGE_KEYS.standard]: 'learn', [LAYOUT_STORAGE_KEYS.cpm]: 'learn' }, 'calls');
    expect(readLayoutChoice(mode, calls)).toBe('debug');
    expect(calls.calls).toEqual(['localStorage', `get ${LAYOUT_STORAGE_KEYS[mode]}`]);
  });
});

describe('rememberLayoutChoice', () => {
  it.each(MODES)('選んだ並びの名前を、そのモードのキーに覚える（%s）', (mode) => {
    const browser = fakeBrowser();
    for (const choice of layoutChoices(mode)) {
      rememberLayoutChoice(mode, choice, browser);
      expect([...browser.stored]).toEqual([[LAYOUT_STORAGE_KEYS[mode], choice]]);
      expect(readLayoutChoice(mode, browser)).toBe(choice);
    }
  });

  it.each(MODES)('覚える時は、そのモードのキーに 1 回書くだけ（前の値を読まない。同じ値でも書く）（%s）', (mode) => {
    const key = LAYOUT_STORAGE_KEYS[mode];
    const browser = fakeBrowser({ [key]: 'learn' });
    rememberLayoutChoice(mode, 'learn', browser);
    rememberLayoutChoice(mode, 'stacked', browser);
    expect(browser.calls).toEqual(['localStorage', `set ${key} learn`, 'localStorage', `set ${key} stacked`]);
  });

  it('ほかのモードの値は、変えない', () => {
    const browser = fakeBrowser({ [LAYOUT_STORAGE_KEYS.cpm]: 'os' });
    rememberLayoutChoice('standard', 'learn', browser);
    expect(browser.stored.get(LAYOUT_STORAGE_KEYS.cpm)).toBe('os');
    expect(browser.stored.get(LAYOUT_STORAGE_KEYS.standard)).toBe('learn');
  });

  it.each(MODES)('localStorage が例外を出しても落ちない。取り出しも書き込みも、やり直さない（%s。選べる並びのすべて）', (mode) => {
    // 選んだ並びによって、扱いが変わらないこと（CP/M モードだけの OS 用も含める）。並びごとに、新しい偽物で見る。
    expect(layoutChoices(mode)).toHaveLength(mode === 'standard' ? 3 : 4);
    for (const choice of layoutChoices(mode)) {
      // 取り出すだけで例外: 取り出しは 1 回。
      const access = fakeBrowser({}, 'access');
      expect(() => rememberLayoutChoice(mode, choice, access)).not.toThrow();
      expect([choice, access.calls]).toEqual([choice, ['localStorage']]);
      // 呼ぶと例外: 取り出しも書き込みも 1 回。
      const calls = fakeBrowser({}, 'calls');
      expect(() => rememberLayoutChoice(mode, choice, calls)).not.toThrow();
      expect([choice, calls.calls]).toEqual([choice, ['localStorage', `set ${LAYOUT_STORAGE_KEYS[mode]} ${choice}`]]);
      expect(calls.stored.size).toBe(0);
    }
  });
});
