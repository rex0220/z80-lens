import { describe, expect, it } from 'vitest';
import { SCREEN_STORAGE_KEY, readScreenOpen, rememberScreenOpen } from '../../src/ui/browser-screen';
import type { ScreenBrowser } from '../../src/ui/browser-screen';

// 画面とキーのパネルの開閉について、ブラウザとの間の薄い層（docs/architecture.md S3a-4 (a)）。
// 偽のブラウザ（localStorage）を渡して調べる。

interface FakeBrowser extends ScreenBrowser {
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

describe('readScreenOpen', () => {
  it('覚えていなければ閉じている。`open` のときだけ開いている', () => {
    expect(SCREEN_STORAGE_KEY).toBe('z80-lens.screen');
    expect(readScreenOpen(fakeBrowser())).toBe(false);
    expect(readScreenOpen(fakeBrowser({ [SCREEN_STORAGE_KEY]: 'open' }))).toBe(true);
    expect(readScreenOpen(fakeBrowser({ [SCREEN_STORAGE_KEY]: 'closed' }))).toBe(false);
    expect(readScreenOpen(fakeBrowser({ [SCREEN_STORAGE_KEY]: 'yes' }))).toBe(false);
  });

  it('localStorage が例外を出したら、閉じているものとする', () => {
    expect(readScreenOpen(fakeBrowser({}, 'access'))).toBe(false);
    expect(readScreenOpen(fakeBrowser({}, 'calls'))).toBe(false);
  });
});

describe('rememberScreenOpen', () => {
  it('開閉を `open` / `closed` で覚える', () => {
    const browser = fakeBrowser();
    rememberScreenOpen(true, browser);
    expect(browser.stored.get(SCREEN_STORAGE_KEY)).toBe('open');
    expect(readScreenOpen(browser)).toBe(true);
    rememberScreenOpen(false, browser);
    expect(browser.stored.get(SCREEN_STORAGE_KEY)).toBe('closed');
  });

  it('localStorage が例外を出しても落ちない', () => {
    expect(() => rememberScreenOpen(true, fakeBrowser({}, 'access'))).not.toThrow();
    expect(() => rememberScreenOpen(true, fakeBrowser({}, 'calls'))).not.toThrow();
  });
});
