import { describe, expect, it } from 'vitest';
import { FLOW_STORAGE_KEY, readFlowOpen, rememberFlowOpen } from '../../src/ui/browser-flow';
import type { FlowBrowser } from '../../src/ui/browser-flow';

// 図の開閉について、ブラウザとの間の薄い層（docs/architecture.md S2b-5 (c)）。
// 偽のブラウザ（localStorage）を渡して調べる。

interface FakeBrowser extends FlowBrowser {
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

describe('readFlowOpen', () => {
  it('覚えていなければ閉じている。`open` のときだけ開いている', () => {
    expect(FLOW_STORAGE_KEY).toBe('z80-lens.flow');
    expect(readFlowOpen(fakeBrowser())).toBe(false);
    expect(readFlowOpen(fakeBrowser({ [FLOW_STORAGE_KEY]: 'open' }))).toBe(true);
    expect(readFlowOpen(fakeBrowser({ [FLOW_STORAGE_KEY]: 'closed' }))).toBe(false);
    expect(readFlowOpen(fakeBrowser({ [FLOW_STORAGE_KEY]: 'yes' }))).toBe(false);
  });

  it('localStorage が例外を出したら、閉じているものとする', () => {
    expect(readFlowOpen(fakeBrowser({}, 'access'))).toBe(false);
    expect(readFlowOpen(fakeBrowser({}, 'calls'))).toBe(false);
  });
});

describe('rememberFlowOpen', () => {
  it('開閉を `open` / `closed` で覚える', () => {
    const browser = fakeBrowser();
    rememberFlowOpen(true, browser);
    expect(browser.stored.get(FLOW_STORAGE_KEY)).toBe('open');
    expect(readFlowOpen(browser)).toBe(true);
    rememberFlowOpen(false, browser);
    expect(browser.stored.get(FLOW_STORAGE_KEY)).toBe('closed');
  });

  it('localStorage が例外を出しても落ちない', () => {
    expect(() => rememberFlowOpen(true, fakeBrowser({}, 'access'))).not.toThrow();
    expect(() => rememberFlowOpen(true, fakeBrowser({}, 'calls'))).not.toThrow();
  });
});
