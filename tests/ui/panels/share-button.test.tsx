import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { TINY_BASIC } from '../../../src/roms/basic';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { App } from '../../../src/ui/App';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { COPIED_NOTICE_MS, ShareButton } from '../../../src/ui/panels/ShareButton';
import type { ShareBrowser } from '../../../src/ui/panels/ShareButton';
import { MAX_SOURCE_BYTES, decodeSharedSource, readShareParams } from '../../../src/ui/url-share';
import { FakeClock } from '../../helpers/fake-clock';
import { langWrapper } from '../../helpers/lang-wrapper';

// ソースのパネルの共有のボタン（docs/architecture.md S1-4 (e)）。

const BASE = 'https://example.test/z80-lens/';
const LED = PRESET_PROGRAMS[0]!;
const EDITED = '; my program\n        NOP\n        HALT\n';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** 呼ばれた URL を記録する、偽のクリップボード。`result` で、成功・失敗・待たせるを決める。 */
function fakeBrowser(result: () => Promise<void> = () => Promise.resolve()) {
  const written: string[] = [];
  const browser: ShareBrowser = {
    location: { origin: 'https://example.test', pathname: '/z80-lens/' },
    navigator: {
      clipboard: {
        writeText: (text: string) => {
          written.push(text);
          return result();
        },
      },
    },
  };
  return { browser, written };
}

function renderButton(source: string, browser: ShareBrowser, lang: Lang = 'ja') {
  return render(<ShareButton source={source} browser={browser} />, { wrapper: langWrapper(lang) });
}

function shareButton(name = 'URL をコピー'): HTMLButtonElement {
  return screen.getByRole('button', { name });
}

/** 結果の枠（無ければ null）。 */
function result(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-share-state]');
}

async function press(name?: string): Promise<void> {
  await act(async () => {
    fireEvent.click(shareButton(name));
  });
}

async function sharedSourceOf(url: string): Promise<string> {
  const code = readShareParams(new URL(url)).code;
  if (code === undefined) {
    throw new Error(`no code: ${url}`);
  }
  const decoded = await decodeSharedSource(code);
  if (!decoded.ok) {
    throw new Error(decoded.reason);
  }
  return decoded.source;
}

describe('共有のボタン', () => {
  it('表示とツールチップ（日英）', () => {
    const { browser } = fakeBrowser();
    renderButton(LED.source, browser, 'ja');
    expect(shareButton().title).toBe('今のソースを開く URL をコピーします。手を加えていないサンプルは、サンプルの名前で渡します。');
    cleanup();
    renderButton(LED.source, browser, 'en');
    expect(shareButton('Copy URL').title).toBe(
      'Copy a URL that opens the current source. An unchanged sample is shared by its name.',
    );
    expect(result()).toBeNull();
  });

  it('手を加えていないサンプルは ?sample= の URL をコピーし、「コピーしました」を 2 秒出す', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { browser, written } = fakeBrowser();
    renderButton(LED.source, browser);
    await press();
    expect(written).toEqual([`${BASE}?sample=led-counter`]);
    expect(result()?.dataset.shareState).toBe('copied');
    expect(result()?.textContent).toBe('コピーしました');
    // 「コピーしました」には、閉じるボタンを付けない（すぐに消える）。
    expect(within(result()!).queryByRole('button')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(COPIED_NOTICE_MS - 1);
    });
    expect(result()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result()).toBeNull();
  });

  it('「コピーしました」の間にもう一度押すと、2 秒を数え直す', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { browser } = fakeBrowser();
    renderButton(LED.source, browser);
    await press();
    act(() => {
      vi.advanceTimersByTime(COPIED_NOTICE_MS - 500);
    });
    await press();
    act(() => {
      vi.advanceTimersByTime(COPIED_NOTICE_MS - 1);
    });
    expect(result()?.dataset.shareState).toBe('copied');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result()).toBeNull();
  });

  it('同じ瞬間に 2 回押しても、コピーするのは後の 1 回だけ', async () => {
    const { browser, written } = fakeBrowser();
    renderButton(LED.source, browser);
    await act(async () => {
      fireEvent.click(shareButton());
      fireEvent.click(shareButton());
    });
    expect(written).toHaveLength(1);
    expect(result()?.dataset.shareState).toBe('copied');
  });

  it('結果の文は、読み上げに伝わる場所（aria-live）に出す', async () => {
    const { browser } = fakeBrowser();
    renderButton(LED.source, browser);
    await press();
    expect(result()?.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('手を加えたソースは #code= の URL をコピーする（ほどくと同じソース）', async () => {
    const { browser, written } = fakeBrowser();
    renderButton(EDITED, browser, 'en');
    fireEvent.click(shareButton('Copy URL'));
    expect(await screen.findByText('Copied')).toBeDefined();
    expect(written).toHaveLength(1);
    expect(written[0]!.startsWith(`${BASE}#code=1.`)).toBe(true);
    expect(await sharedSourceOf(written[0]!)).toBe(EDITED);
  });

  it('コピーできなければ、URL を選んだ状態の欄に出す。閉じるとボタンにフォーカスが戻る', async () => {
    const { browser, written } = fakeBrowser(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
    renderButton(LED.source, browser);
    await press();
    expect(result()?.dataset.shareState).toBe('manual');
    expect(within(result()!).getByText('自動でコピーできませんでした。下の URL をコピーしてください。')).toBeDefined();
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: '共有する URL' });
    expect(input.value).toBe(written[0]);
    expect(input.readOnly).toBe(true);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, input.value.length]);

    fireEvent.click(within(result()!).getByRole('button', { name: '閉じる' }));
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(shareButton());
  });

  it('clipboard が無い（安全でない接続など）ときも、手でコピーする欄', async () => {
    const browser: ShareBrowser = { location: { origin: 'http://192.0.2.1:4173', pathname: '/' }, navigator: {} };
    renderButton(LED.source, browser);
    await press();
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('http://192.0.2.1:4173/?sample=led-counter');
  });

  it('Escape で、手でコピーする欄を閉じる', async () => {
    const { browser } = fakeBrowser(() => Promise.reject(new Error('no')));
    renderButton(LED.source, browser);
    await press();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(shareButton());
  });

  it('上限を越えるソースは、URL を作らずに理由を出す（コピーしない）', async () => {
    const { browser, written } = fakeBrowser();
    renderButton('A'.repeat(MAX_SOURCE_BYTES + 1), browser);
    fireEvent.click(shareButton());
    expect(await screen.findByText('ソースが大きすぎるため、URL にできません（上限は UTF-8 で 256 KiB）。')).toBeDefined();
    expect(written).toEqual([]);
    expect(result()?.dataset.shareState).toBe('codeTooLarge');
    fireEvent.click(within(result()!).getByRole('button', { name: '閉じる' }));
    expect(result()).toBeNull();
  });

  it('フォーカスがボタンに残る結果（大きすぎる）も、Escape で閉じる', async () => {
    const { browser } = fakeBrowser();
    renderButton('A'.repeat(MAX_SOURCE_BYTES + 1), browser);
    shareButton().focus();
    fireEvent.click(shareButton());
    await waitFor(() => expect(result()?.dataset.shareState).toBe('codeTooLarge'));
    expect(document.activeElement).toBe(shareButton());
    fireEvent.keyDown(shareButton(), { key: 'Escape' });
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(shareButton());
  });

  it('「コピーしました」は Escape では閉じない（2 秒で消える）', async () => {
    const { browser } = fakeBrowser();
    renderButton(LED.source, browser);
    await press();
    expect(result()?.dataset.shareState).toBe('copied');
    fireEvent.keyDown(shareButton(), { key: 'Escape' });
    expect(result()?.dataset.shareState).toBe('copied');
  });

  it('上限ちょうどのソースは、URL を作ってコピーする', async () => {
    const { browser, written } = fakeBrowser();
    const source = 'A'.repeat(MAX_SOURCE_BYTES);
    renderButton(source, browser);
    fireEvent.click(shareButton());
    expect(await screen.findByText('コピーしました')).toBeDefined();
    expect(await sharedSourceOf(written[0]!)).toBe(source);
  });

  it('圧縮の機能が無いブラウザーでは、作れなかったことを出す', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    try {
      const { browser, written } = fakeBrowser();
      renderButton(EDITED, browser);
      fireEvent.click(shareButton());
      expect(await screen.findByText('このブラウザーでは URL を作れませんでした。')).toBeDefined();
      expect(written).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('ソースに手を加えたら、前の結果を消す', async () => {
    const { browser } = fakeBrowser(() => Promise.reject(new Error('no')));
    const view = renderButton(LED.source, browser);
    await press();
    expect(result()?.dataset.shareState).toBe('manual');
    view.rerender(<ShareButton source={`${LED.source};`} browser={browser} />);
    expect(result()).toBeNull();
  });

  it('続けて押したときは、最後に押した分の結果だけを出す', async () => {
    const pending: { resolve: () => void; reject: (error: Error) => void }[] = [];
    const { browser, written } = fakeBrowser(
      () =>
        new Promise<void>((resolve, reject) => {
          pending.push({ resolve, reject });
        }),
    );
    renderButton(LED.source, browser);
    await press();
    await press();
    expect(written).toHaveLength(2);
    await act(async () => {
      pending[1]!.resolve();
    });
    expect(result()?.dataset.shareState).toBe('copied');
    // 先に押した分が、後から失敗しても、手でコピーする欄は出さない。
    await act(async () => {
      pending[0]!.reject(new Error('late'));
    });
    expect(result()?.dataset.shareState).toBe('copied');
  });

  it('押した時点で、前の結果を消す（次の結果が出るまで、前の欄は出さない）', async () => {
    const pending: { reject: (error: Error) => void }[] = [];
    let calls = 0;
    const { browser } = fakeBrowser(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error('no'))
        : new Promise<void>((_resolve, reject) => {
            pending.push({ reject });
          });
    });
    renderButton(LED.source, browser);
    await press();
    expect(result()?.dataset.shareState).toBe('manual');
    await press();
    expect(result()).toBeNull();
    await act(async () => {
      pending[0]!.reject(new Error('again'));
    });
    expect(result()?.dataset.shareState).toBe('manual');
  });

  it('英語の画面では、理由も英語', async () => {
    const { browser } = fakeBrowser(() => Promise.reject(new Error('no')));
    renderButton(LED.source, browser, 'en');
    await press('Copy URL');
    expect(within(result()!).getByText('Could not copy automatically. Copy the URL below.')).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'URL to share' })).toBeDefined();
    expect(within(result()!).getByRole('button', { name: 'Close' })).toBeDefined();
  });
});

describe('ソースのパネルの中', () => {
  it('見出しの右にあり、エディタの今のソース（反映していない変更も）を共有する', async () => {
    const written: string[] = [];
    const clipboard = {
      writeText: (text: string) => {
        written.push(text);
        return Promise.resolve();
      },
    };
    const original = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    Object.defineProperty(window.navigator, 'clipboard', { value: clipboard, configurable: true });
    try {
      const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
      expect((await workbench.loadSource(TINY_BASIC.source)).status).toBe('loaded');
      render(<App workbench={workbench} initialLang="ja" />);
      const panel = screen.getByRole('region', { name: 'ソース' });
      const header = panel.querySelector('header')!;
      const button = within(header).getByRole('button', { name: 'URL をコピー' });
      // 並び: 状態の文、URL をコピー、Assemble。
      expect(within(header).getAllByRole('button').map((element) => element.textContent)).toEqual([
        'URL をコピー',
        'Assemble',
      ]);

      await act(async () => {
        fireEvent.click(button);
      });
      const base = `${window.location.origin}${window.location.pathname}`;
      expect(written).toEqual([`${base}?sample=tiny-basic`]);

      act(() => {
        workbench.setSource(`${TINY_BASIC.source}; edited\n`);
      });
      fireEvent.click(button);
      expect(await screen.findByText('コピーしました')).toBeDefined();
      expect(written).toHaveLength(2);
      expect(await sharedSourceOf(written[1]!)).toBe(`${TINY_BASIC.source}; edited\n`);
    } finally {
      if (original === undefined) {
        Reflect.deleteProperty(window.navigator, 'clipboard');
      } else {
        Object.defineProperty(window.navigator, 'clipboard', original);
      }
    }
  });
});

describe('押せないとき（Intel HEX を出しているあいだ。docs/architecture.md S2c1-5 (e)）', () => {
  const NO_CLIPBOARD: ShareBrowser = { location: { origin: 'https://example.test', pathname: '/z80-lens/' }, navigator: {} };

  function renderWith(disabled: boolean, browser: ShareBrowser = NO_CLIPBOARD) {
    return render(<ShareButton source={EDITED} browser={browser} disabled={disabled} describedBy={disabled ? 'why' : undefined} />, {
      wrapper: langWrapper('ja'),
    });
  }

  it('押せず、理由の文を指す', () => {
    renderWith(true);
    expect(shareButton().disabled).toBe(true);
    expect(shareButton().getAttribute('aria-describedby')).toBe('why');
  });

  it('出していた結果を隠し、押せるようになっても、古い結果は出さない', async () => {
    const view = renderWith(false);
    await press();
    await waitFor(() => expect(result()?.dataset.shareState).toBe('manual'));
    view.rerender(<ShareButton source={EDITED} browser={NO_CLIPBOARD} disabled describedBy="why" />);
    expect(result()).toBeNull();
    view.rerender(<ShareButton source={EDITED} browser={NO_CLIPBOARD} />);
    expect(result()).toBeNull();
    expect(shareButton().getAttribute('aria-describedby')).toBeNull();
  });

  it('待っている結果も、押せなくなったら捨てる', async () => {
    let finish: () => void = () => undefined;
    const { browser, written } = fakeBrowser(() => new Promise<void>((resolve) => (finish = resolve)));
    const view = renderWith(false, browser);
    await press();
    await waitFor(() => expect(written).toHaveLength(1));
    view.rerender(<ShareButton source={EDITED} browser={browser} disabled />);
    view.rerender(<ShareButton source={EDITED} browser={browser} />);
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(result()).toBeNull();
  });
});
