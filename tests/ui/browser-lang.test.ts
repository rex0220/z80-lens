import { describe, expect, it } from 'vitest';
import {
  LANG_STORAGE_KEY,
  detectInitialLang,
  rememberLang,
} from '../../src/ui/browser-lang';
import type { LangBrowser } from '../../src/ui/browser-lang';

// 言語について、ブラウザとの間の薄い層（docs/architecture.md S1-3 (c)）。
// 偽のブラウザ（URL・localStorage・ブラウザの言語・履歴）を渡して調べる。

interface FakeBrowser extends LangBrowser {
  readonly stored: Map<string, string>;
  readonly replaced: string[];
}

interface FakeOptions {
  readonly href?: string;
  readonly stored?: Readonly<Record<string, string>>;
  readonly language?: string;
  /** localStorage に触れると例外を出す（保存を禁止した設定など）。 */
  readonly storageThrows?: boolean;
}

function fakeBrowser(options: FakeOptions = {}): FakeBrowser {
  const stored = new Map(Object.entries(options.stored ?? {}));
  const replaced: string[] = [];
  const location = { href: options.href ?? 'https://example.test/z80-lens/' };
  const storage: Pick<Storage, 'getItem' | 'setItem'> = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => {
      stored.set(key, value);
    },
  };
  return {
    stored,
    replaced,
    location,
    get localStorage(): Pick<Storage, 'getItem' | 'setItem'> {
      if (options.storageThrows === true) {
        throw new Error('SecurityError: storage is disabled');
      }
      return storage;
    },
    navigator: { language: options.language },
    history: {
      state: { marker: 1 },
      replaceState: (_data, _unused, url) => {
        const next = String(url);
        replaced.push(next);
        location.href = next;
      },
    },
  };
}

describe('detectInitialLang', () => {
  it('URL の lang を、覚えた言語とブラウザの言語より先に使う', () => {
    const browser = fakeBrowser({
      href: 'https://example.test/z80-lens/?sample=led-counter&lang=ja',
      stored: { [LANG_STORAGE_KEY]: 'en' },
      language: 'en-US',
    });
    expect(detectInitialLang(browser)).toBe('ja');
  });

  it('URL に無ければ覚えた言語、それも無ければブラウザの言語', () => {
    expect(detectInitialLang(fakeBrowser({ stored: { [LANG_STORAGE_KEY]: 'ja' }, language: 'en' }))).toBe('ja');
    expect(detectInitialLang(fakeBrowser({ language: 'ja-JP' }))).toBe('ja');
    expect(detectInitialLang(fakeBrowser({ language: 'de-DE' }))).toBe('en');
    expect(detectInitialLang(fakeBrowser())).toBe('en');
  });

  it('#code= の後ろにある lang は読まない（URL の ? の部分だけ）', () => {
    expect(detectInitialLang(fakeBrowser({ href: 'https://example.test/#lang=ja', language: 'en' }))).toBe('en');
  });

  it('localStorage が例外を出しても落ちず、ブラウザの言語で決める', () => {
    expect(detectInitialLang(fakeBrowser({ storageThrows: true, language: 'ja' }))).toBe('ja');
  });
});

describe('rememberLang', () => {
  it('localStorage に書く。URL に lang が無ければ、URL は変えない', () => {
    const browser = fakeBrowser({ href: 'https://example.test/z80-lens/?sample=tiny-basic' });
    rememberLang('ja', browser);
    expect(browser.stored.get(LANG_STORAGE_KEY)).toBe('ja');
    expect(browser.replaced).toEqual([]);
  });

  it('URL に lang があれば、ほかの部分（sample と #code=）を残して書き換える', () => {
    const browser = fakeBrowser({
      href: 'https://example.test/z80-lens/?sample=tiny-basic&lang=ja#code=1.abc',
    });
    rememberLang('en', browser);
    expect(browser.replaced).toEqual(['https://example.test/z80-lens/?sample=tiny-basic&lang=en#code=1.abc']);
    expect(detectInitialLang(browser)).toBe('en');
  });

  it('URL の lang が使えない値でも、選んだ言語に書き換える', () => {
    const browser = fakeBrowser({ href: 'https://example.test/?lang=fr' });
    rememberLang('ja', browser);
    expect(browser.replaced).toEqual(['https://example.test/?lang=ja']);
  });

  it('URL の lang がもう同じ言語なら、書き換えない', () => {
    const browser = fakeBrowser({ href: 'https://example.test/?lang=en' });
    rememberLang('en', browser);
    expect(browser.replaced).toEqual([]);
  });

  it('localStorage が例外を出しても落ちず、URL は書き換える', () => {
    const browser = fakeBrowser({ href: 'https://example.test/?lang=ja', storageThrows: true });
    expect(() => rememberLang('en', browser)).not.toThrow();
    expect(browser.replaced).toEqual(['https://example.test/?lang=en']);
  });
});
