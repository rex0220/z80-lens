import { describe, expect, it } from 'vitest';
import { LAYOUT_STORAGE_KEYS, readLayoutChoice, rememberLayoutChoice } from '../../src/ui/browser-layout';
import type { LayoutBrowser } from '../../src/ui/browser-layout';
import { layoutChoices } from '../../src/ui/model/layout';
import type { BoardMode } from '../../src/ui/model/layout';

// 選んだ並びについて、ブラウザとの間の薄い層（docs/architecture.md SU3-3 (f)）。
// 偽のブラウザ（localStorage）を渡して調べる。

interface FakeBrowser extends LayoutBrowser {
  readonly stored: Map<string, string>;
}

function fakeBrowser(stored: Readonly<Record<string, string>> = {}, mode: 'ok' | 'access' | 'calls' = 'ok'): FakeBrowser {
  const map = new Map(Object.entries(stored));
  const fail = (): never => {
    throw new Error('SecurityError: storage is disabled');
  };
  const storage: Pick<Storage, 'getItem' | 'setItem'> =
    mode === 'calls'
      ? { getItem: fail, setItem: fail }
      : {
          getItem: (key) => map.get(key) ?? null,
          setItem: (key, value) => {
            map.set(key, value);
          },
        };
  return {
    stored: map,
    get localStorage(): Pick<Storage, 'getItem' | 'setItem'> {
      return mode === 'access' ? fail() : storage;
    },
  };
}

const MODES: readonly BoardMode[] = ['standard', 'cpm'];

describe('LAYOUT_STORAGE_KEYS', () => {
  it('モードごとに、別のキー', () => {
    expect(LAYOUT_STORAGE_KEYS).toEqual({ standard: 'z80-lens.layout.standard', cpm: 'z80-lens.layout.cpm' });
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
    expect(readLayoutChoice('standard', fakeBrowser({ [LAYOUT_STORAGE_KEYS.cpm]: 'learn' }))).toBe('debug');
    expect(readLayoutChoice('cpm', fakeBrowser({ [LAYOUT_STORAGE_KEYS.standard]: 'learn' }))).toBe('debug');
  });

  it.each(MODES)('localStorage が例外を出したら、デバッグ用（%s）', (mode) => {
    expect(readLayoutChoice(mode, fakeBrowser({}, 'access'))).toBe('debug');
    expect(readLayoutChoice(mode, fakeBrowser({ [LAYOUT_STORAGE_KEYS[mode]]: 'learn' }, 'calls'))).toBe('debug');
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

  it('ほかのモードの値は、変えない', () => {
    const browser = fakeBrowser({ [LAYOUT_STORAGE_KEYS.cpm]: 'os' });
    rememberLayoutChoice('standard', 'learn', browser);
    expect(browser.stored.get(LAYOUT_STORAGE_KEYS.cpm)).toBe('os');
    expect(browser.stored.get(LAYOUT_STORAGE_KEYS.standard)).toBe('learn');
  });

  it('localStorage が例外を出しても落ちない', () => {
    expect(() => rememberLayoutChoice('standard', 'learn', fakeBrowser({}, 'access'))).not.toThrow();
    expect(() => rememberLayoutChoice('cpm', 'os', fakeBrowser({}, 'calls'))).not.toThrow();
  });
});
