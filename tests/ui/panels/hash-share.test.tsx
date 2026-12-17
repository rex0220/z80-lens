import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { TINY_BASIC } from '../../../src/roms/basic';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { App } from '../../../src/ui/App';
import { useHashShare } from '../../../src/ui/hooks/use-hash-share';
import type { HashBrowser } from '../../../src/ui/hooks/use-hash-share';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import * as share from '../../../src/ui/url-share';
import { encodeSharedSource } from '../../../src/ui/url-share';
import type { ShareNotice } from '../../../src/ui/url-share';
import { FakeClock } from '../../helpers/fake-clock';
import { assembledProgram } from '../../helpers/loaded-program';

// 開いた後に URL の `#` の後ろが変わったとき（docs/architecture.md S1-4 (g)）。
// 同じタブのアドレス欄に共有の URL を貼ると、ブラウザはページを読み直さず、hashchange だけが届く。
// URL のソースはエディタに入れるだけで、アセンブルしない（起動のときと同じ。S1-4 (b)）。

const LED = PRESET_PROGRAMS[0]!;

const SHARED = `; Shared program
        ORG  0x0000
        LD   A,0x2A
        HALT
`;

const OTHER = `; Other program
        ORG  0x0000
        LD   A,0x55
        HALT
`;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

/** renderApp で作ったボードの、アセンブラの呼び出し（最初に載せた分は数えない）。 */
let assemble: MockInstance<(source: string) => Promise<unknown>>;

/** `#` の後ろの変化をほどく関数を、本物のまま見張る。返す関数で、ほどき終わるのを待てる。 */
function watchPlans(): { readonly plan: MockInstance<typeof share.planHashChange>; readonly settled: () => Promise<void> } {
  const plan = vi.spyOn(share, 'planHashChange');
  return {
    plan,
    settled: async () => {
      await act(async () => {
        await Promise.all(plan.mock.results.map(({ value }) => value));
      });
    },
  };
}

async function codeOf(source: string): Promise<string> {
  const result = await encodeSharedSource(source);
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return result.code;
}

async function renderApp(
  source: string,
  lang: Lang = 'ja',
  startupNotice?: ShareNotice,
  startupHref?: string,
): Promise<Workbench> {
  const assembler = createAsm80Adapter();
  assemble = vi.spyOn(assembler, 'assemble');
  const workbench = new Workbench({ clock: new FakeClock(), assembler });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  assemble.mockClear();
  render(<App workbench={workbench} initialLang={lang} startupNotice={startupNotice} startupHref={startupHref} />);
  return workbench;
}

/** 「Assemble を押すと載る」帯。 */
function sourceNote(): HTMLElement | null {
  return screen.queryByRole('note', { name: /URL のソース|Source from the URL/ });
}

function sampleConfirm(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: /サンプルの読み込みの確認|Confirm loading a sample/ });
}

function sampleSelect(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: 'サンプル' }) as HTMLSelectElement;
}

/** 後片付けで外す、hashchange を止める受け取り手。 */
let swallowing: (() => void) | undefined;

afterEach(() => {
  swallowing?.();
  swallowing = undefined;
});

/**
 * 画面を描く前に、URL の `#` の後ろを変えておく（起動の処理の間に変わったとき）。ブラウザでは、受け取り始める
 * 前の変化は届かない。happy-dom は replaceState でも少し後に hashchange を送るので、この後の hashchange は、
 * 画面より先に付けた受け取り手が止める（届いても届かなくても、同じに試せる）。
 */
function changeHashBeforeRender(path: string): void {
  const swallow = (event: Event): void => event.stopImmediatePropagation();
  window.addEventListener('hashchange', swallow);
  swallowing = () => window.removeEventListener('hashchange', swallow);
  window.history.replaceState(null, '', path);
}

/** `#` の後ろの変化を、手で送るブラウザ（フックだけを試すとき）。`href` は、受け取り始めるときの URL。 */
function fakeBrowser(href = 'https://example.test/'): { readonly browser: HashBrowser; readonly change: (hash: string) => void } {
  const listeners = new Set<() => void>();
  const location = { href };
  return {
    browser: {
      location,
      addEventListener: (_type, listener) => listeners.add(listener),
      removeEventListener: (_type, listener) => listeners.delete(listener),
    },
    change: (hash) => {
      location.href = `https://example.test/${hash}`;
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
}

/** アドレス欄で `#` の後ろだけを変えたときと同じ: URL を変えて、hashchange を送る。 */
function changeHash(hash: string): void {
  act(() => {
    window.history.replaceState(null, '', `/${hash}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

function confirmDialog(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: /URL のソースを開く前の確認|Confirm opening the source in the URL/ });
}

describe('# の後ろが変わったとき', () => {
  it('手を加えていないサンプルなら、確かめずにエディタに入れる（アセンブルしない。速度は変えない）', async () => {
    const workbench = await renderApp(LED.source);
    const program = workbench.getSnapshot().program;
    workbench.setSpeed('4mhz');
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(workbench.getSnapshot().source).toBe(SHARED));
    // アセンブルするなら、エディタに入れるのと同じときに呼ぶ（アセンブラは、呼ばれた時点で数える）。
    expect(assemble).not.toHaveBeenCalled();
    expect(workbench.getSnapshot().program).toBe(program);
    expect(workbench.getSnapshot().dirty).toBe(true);
    expect(workbench.getSnapshot().speedId).toBe('4mhz');
    expect(confirmDialog()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(sourceNote()!).getByText('URL のソースをエディタに入れました。Assemble を押すと、ボードに載ります。')).toBeDefined();
    expect(sourceNote()!.getAttribute('aria-live')).toBe('polite');
  });

  it('Assemble を押すとボードに載り、「Assemble を押すと載る」帯は消える', async () => {
    const workbench = await renderApp(LED.source);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(sourceNote()).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Assemble' }));
    await waitFor(() => expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(SHARED));
    await waitFor(() => expect(sourceNote()).toBeNull());
  });

  it('開いたら、起動のときの警告の帯は消す（「Assemble を押すと載る」帯に替わる）', async () => {
    const workbench = await renderApp(LED.source, 'ja', {
      kind: 'warning',
      warnings: ['unknownSample'],
      fallbackTitle: LED.title,
    });
    expect(screen.getByRole('alert')).toBeDefined();
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(workbench.getSnapshot().source).toBe(SHARED));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(sourceNote()).not.toBeNull();
  });

  it('手を加えたソースなら確かめる。「やめる」でエディタはそのまま', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(within(confirmDialog()!).getByText('URL のソースを開くと、エディタの内容は失われます。')).toBeDefined();
    expect(workbench.getSnapshot().source).toBe(OTHER);

    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: 'やめる' }));
    expect(confirmDialog()).toBeNull();
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  it('確かめを出すときも、前の警告の帯は消す（「やめる」でも戻らない）', async () => {
    await renderApp(OTHER, 'ja', { kind: 'warning', warnings: ['unknownSample'], fallbackTitle: LED.title });
    expect(screen.getByRole('alert')).toBeDefined();
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: 'やめる' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('確かめている間に読めない code が届いたら、確かめを消して、帯を出す', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    changeHash('#code=1.%25%25');
    await screen.findByRole('alert');
    expect(confirmDialog()).toBeNull();
    expect(within(screen.getByRole('alert')).getByText('エディタの内容は、そのままです。')).toBeDefined();
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  it('「開く」でエディタに入れる（アセンブルはしない）', async () => {
    const workbench = await renderApp(OTHER);
    const program = workbench.getSnapshot().program;
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: '開く' }));
    expect(confirmDialog()).toBeNull();
    expect(workbench.getSnapshot().source).toBe(SHARED);
    expect(assemble).not.toHaveBeenCalled();
    expect(workbench.getSnapshot().program).toBe(program);
    expect(sourceNote()).not.toBeNull();
  });

  it('次の変化が届いたら、前の確かめはすぐに消す（ほどき終わるのを待たない）', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    // 先の分は大きなソース（ほどくのに時間がかかる）。
    const slow = await codeOf(TINY_BASIC.source.replace('; Palo Alto Tiny BASIC 2.0', '; edited'));
    changeHash(`#code=${slow}`);
    expect(confirmDialog()).toBeNull();
    expect(workbench.getSnapshot().source).toBe(OTHER);
    // 後の分の確かめが出る。
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
  });

  it('確かめている間に # の後ろが code の無いものに変わったら、確かめを消す', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    changeHash('#top');
    await waitFor(() => expect(confirmDialog()).toBeNull());
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  it('読めない code は、理由と「そのまま」を帯に出す（エディタは変えない）', async () => {
    const workbench = await renderApp(OTHER);
    changeHash('#code=2.AwA');
    const banner = await screen.findByRole('alert');
    expect(
      within(banner)
        .getAllByText(/./, { selector: 'p' })
        .map((element) => element.textContent),
    ).toEqual(['この URL のコードは、この版の Z80 Lens では読めない形で書かれています。', 'エディタの内容は、そのままです。']);
    expect(workbench.getSnapshot().source).toBe(OTHER);
    expect(confirmDialog()).toBeNull();
  });

  it('英語の画面では、確かめも帯も英語', async () => {
    await renderApp(OTHER, 'en');
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(within(confirmDialog()!).getByText('Opening the source in the URL will discard the editor contents.')).toBeDefined();
    expect(within(confirmDialog()!).getByRole('button', { name: 'Open' })).toBeDefined();
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: 'Cancel' }));
    changeHash('#code=1.%%%');
    expect(await screen.findByText('The editor was left unchanged.')).toBeDefined();
  });

  it('code の無い # や、今と同じソースでは、何もしない', async () => {
    const workbench = await renderApp(OTHER);
    const before = workbench.getSnapshot();
    const { plan, settled } = watchPlans();
    changeHash('#top');
    changeHash(`#code=${await codeOf(OTHER)}`);
    // ほどき終わるのを待つ（同じソースなので、何も変わらない）。
    expect(plan).toHaveBeenCalledTimes(2);
    await settled();
    expect(workbench.getSnapshot()).toBe(before);
    expect(confirmDialog()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('続けて変わったときは、最後の変化の分だけを使う（先の分のほどきが後から終わっても使わない）', async () => {
    const workbench = await renderApp(LED.source);
    // 先の分は大きなソース（ほどくのに時間がかかる）、後の分は版の違う code（すぐに読めないと分かる）。
    const slow = await codeOf(TINY_BASIC.source.replace('; Palo Alto Tiny BASIC 2.0', '; edited'));
    const { plan, settled } = watchPlans();
    changeHash(`#code=${slow}`);
    changeHash('#code=2.AwA');
    expect(await screen.findByText('エディタの内容は、そのままです。')).toBeDefined();
    // 先の分のほどきも終わってから見る。
    expect(plan).toHaveBeenCalledTimes(2);
    await settled();
    expect(workbench.getSnapshot().source).toBe(LED.source);
    expect(screen.getByRole('alert')).toBeDefined();
  });

  it('画面を外した後は、受け取らない', async () => {
    const workbench = await renderApp(LED.source);
    cleanup();
    const { plan } = watchPlans();
    changeHash(`#code=${await codeOf(SHARED)}`);
    expect(plan).not.toHaveBeenCalled();
    expect(workbench.getSnapshot().source).toBe(LED.source);
  });
});

describe('古い確かめの「開く」', () => {
  it('押す前に # の後ろが変わっていれば、描き直す前の「開く」でも何もしない', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect((await workbench.loadSource(OTHER)).status).toBe('loaded');
    const setNotice = vi.fn();
    const { result } = renderHook(() => useHashShare(workbench, setNotice));
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(result.current.pendingSource).toBe(SHARED));
    // 描き直す前に押された「開く」（古い確かめの関数）を、次の変化の後に呼ぶ。
    const staleOpen = result.current.openPending;
    changeHash('#code=2.AwA');
    act(() => staleOpen());
    expect(workbench.getSnapshot().source).toBe(OTHER);
    await waitFor(() =>
      expect(setNotice).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'warning', keptCurrent: true })),
    );
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  /** 手を加えたソースのボードと、手で送るブラウザで、フックだけを描く。 */
  function renderHashShare() {
    const assembler = createAsm80Adapter();
    const assembleSpy = vi.spyOn(assembler, 'assemble');
    const workbench = new Workbench({ clock: new FakeClock(), assembler });
    workbench.setSource(OTHER);
    const setNotice = vi.fn();
    const navigation = fakeBrowser();
    const hook = renderHook(() => useHashShare(workbench, setNotice, {}, navigation.browser));
    return { workbench, setNotice, assembleSpy, ...navigation, ...hook };
  }

  /** 次の変化を、確かめになる結果でほどいたことにして送る。 */
  async function confirmFor(change: (hash: string) => void, hash: string, source: string): Promise<void> {
    vi.spyOn(share, 'planHashChange').mockResolvedValueOnce({ kind: 'confirm', source });
    await act(async () => change(hash));
  }

  it('「やめる」で閉じた確かめの「開く」を後から呼んでも、何もしない', async () => {
    const { workbench, setNotice, assembleSpy, change, result } = renderHashShare();
    await confirmFor(change, '#code=a', SHARED);
    expect(result.current.pendingSource).toBe(SHARED);
    const staleOpen = result.current.openPending;
    act(() => result.current.cancelPending());
    expect(result.current.pendingSource).toBeUndefined();
    setNotice.mockClear();
    act(() => staleOpen());
    expect(workbench.getSnapshot().source).toBe(OTHER);
    expect(setNotice).not.toHaveBeenCalled();
    expect(assembleSpy).not.toHaveBeenCalled();
  });

  it('前の変化の確かめの「開く」「やめる」は、いま出している確かめを消さない', async () => {
    const { workbench, change, result } = renderHashShare();
    await confirmFor(change, '#code=a', SHARED);
    const staleOpen = result.current.openPending;
    const staleCancel = result.current.cancelPending;
    await confirmFor(change, '#code=b', LED.source);
    expect(result.current.pendingSource).toBe(LED.source);
    act(() => staleOpen());
    act(() => staleCancel());
    expect(workbench.getSnapshot().source).toBe(OTHER);
    expect(result.current.pendingSource).toBe(LED.source);
    // いまの確かめの「開く」は効く。
    act(() => result.current.openPending());
    expect(workbench.getSnapshot().source).toBe(LED.source);
    expect(result.current.pendingSource).toBeUndefined();
  });

  it('サンプルの選択から閉じるときは、描き直す前に次の確かめを出すことにしていても、それも閉じる', async () => {
    const { workbench, change, result } = renderHashShare();
    await confirmFor(change, '#code=a', SHARED);
    // サンプルの選択が持っている、前に描いたときの関数。
    const closeForSample = result.current.closePending;
    let resolveNext: (plan: Awaited<ReturnType<typeof share.planHashChange>>) => void = () => undefined;
    vi.spyOn(share, 'planHashChange').mockReturnValueOnce(new Promise((resolve) => (resolveNext = resolve)));
    await act(async () => {
      change('#code=b');
      resolveNext({ kind: 'confirm', source: LED.source });
      await Promise.resolve();
      // 次の確かめを出すことにした後、描き直す前。
      closeForSample();
    });
    expect(result.current.pendingSource).toBeUndefined();
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  it('前の確かめの「やめる」は、描き直す前に次の確かめを出すことにしていれば、それを消さない', async () => {
    const { change, result } = renderHashShare();
    await confirmFor(change, '#code=a', SHARED);
    const staleCancel = result.current.cancelPending;
    let resolveNext: (plan: Awaited<ReturnType<typeof share.planHashChange>>) => void = () => undefined;
    vi.spyOn(share, 'planHashChange').mockReturnValueOnce(new Promise((resolve) => (resolveNext = resolve)));
    await act(async () => {
      change('#code=b');
      resolveNext({ kind: 'confirm', source: LED.source });
      await Promise.resolve();
      staleCancel();
    });
    expect(result.current.pendingSource).toBe(LED.source);
  });

  it('確かめを出していないときの「やめる」は、描き直す前に出すことにした確かめを消さない', async () => {
    const { change, result } = renderHashShare();
    const staleCancel = result.current.cancelPending;
    let resolveNext: (plan: Awaited<ReturnType<typeof share.planHashChange>>) => void = () => undefined;
    vi.spyOn(share, 'planHashChange').mockReturnValueOnce(new Promise((resolve) => (resolveNext = resolve)));
    await act(async () => {
      change('#code=b');
      resolveNext({ kind: 'confirm', source: LED.source });
      await Promise.resolve();
      staleCancel();
    });
    expect(result.current.pendingSource).toBe(LED.source);
  });

  it('画面を外した後は、残った「開く」「やめる」「閉じる」を呼んでも何もしない', async () => {
    const { workbench, setNotice, assembleSpy, change, result, unmount } = renderHashShare();
    await confirmFor(change, '#code=a', SHARED);
    const { openPending, cancelPending, closePending } = result.current;
    unmount();
    act(() => workbench.setSource(`${OTHER}; edited later\n`));
    setNotice.mockClear();
    act(() => openPending());
    act(() => cancelPending());
    act(() => closePending());
    expect(workbench.getSnapshot().source).toBe(`${OTHER}; edited later\n`);
    expect(setNotice).not.toHaveBeenCalled();
    expect(assembleSpy).not.toHaveBeenCalled();
  });

  it('受け取り直しても（effect の再実行）、出している確かめの「開く」は効く', async () => {
    const assembler = createAsm80Adapter();
    const workbench = new Workbench({ clock: new FakeClock(), assembler });
    workbench.setSource(OTHER);
    const navigation = fakeBrowser();
    const { result, rerender } = renderHook(
      ({ close }: { close: () => void }) => useHashShare(workbench, vi.fn(), { closeOtherConfirm: close }, navigation.browser),
      { initialProps: { close: () => undefined } },
    );
    await confirmFor(navigation.change, '#code=a', SHARED);
    // 渡す関数が変わると、受け取り直す。
    rerender({ close: () => undefined });
    expect(result.current.pendingSource).toBe(SHARED);
    act(() => result.current.openPending());
    expect(workbench.getSnapshot().source).toBe(SHARED);
  });

  it('一度開いた確かめの「開く」をもう一度呼んでも、その後の書き換えを消さない', async () => {
    const { workbench, assembleSpy, change, result } = renderHashShare();
    await confirmFor(change, '#code=a', SHARED);
    const open = result.current.openPending;
    act(() => open());
    expect(workbench.getSnapshot().source).toBe(SHARED);
    act(() => workbench.setSource(`${SHARED}; edited again\n`));
    act(() => open());
    expect(workbench.getSnapshot().source).toBe(`${SHARED}; edited again\n`);
    expect(assembleSpy).not.toHaveBeenCalled();
  });
});

describe('起動の処理の間に # の後ろが変わったとき', () => {
  it('受け取り始めたときに、起動のときの URL と # の後ろが違えば、変わったときと同じように扱う', async () => {
    const startupHref = window.location.href;
    changeHashBeforeRender(`/#code=${await codeOf(SHARED)}`);
    const workbench = await renderApp(LED.source, 'ja', undefined, startupHref);
    await waitFor(() => expect(workbench.getSnapshot().source).toBe(SHARED));
    expect(sourceNote()).not.toBeNull();
  });

  it('手を加えたソースなら、確かめる', async () => {
    const startupHref = window.location.href;
    changeHashBeforeRender(`/#code=${await codeOf(SHARED)}`);
    const workbench = await renderApp(OTHER, 'ja', undefined, startupHref);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  it('# の後ろが同じなら、何もしない（? の部分の違いは見ない）', async () => {
    const hash = `#code=${await codeOf(SHARED)}`;
    changeHashBeforeRender(`/?lang=en${hash}`);
    const startupHref = new URL(`/?lang=ja${hash}`, window.location.href).href;
    const { plan } = watchPlans();
    const workbench = await renderApp(LED.source, 'ja', undefined, startupHref);
    // 受け取り始めたときの確かめで、ほどきもしない。
    expect(plan).not.toHaveBeenCalled();
    expect(workbench.getSnapshot().source).toBe(LED.source);
    expect(sourceNote()).toBeNull();
  });

  it('hashchange が届かなくても、受け取り始めたときに扱う（フックだけ。手で送るブラウザ）', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    workbench.setSource(LED.source);
    const setNotice = vi.fn();
    const { plan, settled } = watchPlans();
    const navigation = fakeBrowser(`https://example.test/#code=${await codeOf(SHARED)}`);
    renderHook(() => useHashShare(workbench, setNotice, { startupHref: 'https://example.test/' }, navigation.browser));
    expect(plan).toHaveBeenCalledTimes(1);
    await settled();
    expect(workbench.getSnapshot().source).toBe(SHARED);
    expect(setNotice).toHaveBeenLastCalledWith(share.SOURCE_IN_EDITOR_NOTICE);
  });

  it('起動のときの URL が無ければ、受け取り始めたときの URL をもとにする（ほどかない）', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    workbench.setSource(LED.source);
    const { plan } = watchPlans();
    const navigation = fakeBrowser(`https://example.test/#code=${await codeOf(SHARED)}`);
    renderHook(() => useHashShare(workbench, vi.fn(), {}, navigation.browser));
    expect(plan).not.toHaveBeenCalled();
    expect(workbench.getSnapshot().source).toBe(LED.source);
  });
});

describe('読み込む前の確かめは、一度に 1 つだけ', () => {
  it('サンプルの確かめの間に URL の確かめが出たら、サンプルの確かめを閉じ、一覧の表示も戻す', async () => {
    const workbench = await renderApp(OTHER);
    fireEvent.change(sampleSelect(), { target: { value: TINY_BASIC.id } });
    expect(sampleConfirm()).not.toBeNull();
    expect(sampleSelect().value).toBe(TINY_BASIC.id);

    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(sampleConfirm()).toBeNull();
    expect(sampleSelect().value).toBe('');

    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: '開く' }));
    expect(workbench.getSnapshot().source).toBe(SHARED);
    expect(sampleConfirm()).toBeNull();
    expect(sampleSelect().value).toBe('');
  });

  it('URL の確かめの間にサンプルを選んだら、URL の確かめを閉じる', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());

    fireEvent.change(sampleSelect(), { target: { value: TINY_BASIC.id } });
    expect(sampleConfirm()).not.toBeNull();
    expect(confirmDialog()).toBeNull();

    fireEvent.click(within(sampleConfirm()!).getByRole('button', { name: '読み込む' }));
    await waitFor(() => expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(TINY_BASIC.source));
    expect(confirmDialog()).toBeNull();
  });

  it('サンプルの確かめの後に、エディタをサンプルに戻してから URL のソースが届いても、サンプルの確かめを閉じる', async () => {
    const workbench = await renderApp(OTHER);
    fireEvent.change(sampleSelect(), { target: { value: TINY_BASIC.id } });
    expect(sampleConfirm()).not.toBeNull();
    // 手で書き戻して、失われても困らないソースにする（URL のソースは、確かめずに入る）。
    act(() => workbench.setSource(LED.source));
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(workbench.getSnapshot().source).toBe(SHARED));
    expect(sampleConfirm()).toBeNull();
    expect(confirmDialog()).toBeNull();
  });

  it('URL の確かめを出すことにした直後（描き直す前）にサンプルを選んでも、確かめは 1 つだけ', async () => {
    await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    let resolveNext: (plan: Awaited<ReturnType<typeof share.planHashChange>>) => void = () => undefined;
    vi.spyOn(share, 'planHashChange').mockReturnValueOnce(new Promise((resolve) => (resolveNext = resolve)));
    await act(async () => {
      window.history.replaceState(null, '', '/#code=b');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      resolveNext({ kind: 'confirm', source: LED.source });
      await Promise.resolve();
      // 前に描いたときの一覧（と、その関数）で選ぶ。
      fireEvent.change(sampleSelect(), { target: { value: TINY_BASIC.id } });
    });
    expect(sampleConfirm()).not.toBeNull();
    expect(confirmDialog()).toBeNull();
  });

  it('URL の確かめの後に、エディタをサンプルに戻してからサンプルを読み込んでも、URL の確かめを閉じる', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    // 手で書き戻すと、サンプルは確かめずに読み込む。
    act(() => workbench.setSource(LED.source));
    fireEvent.change(sampleSelect(), { target: { value: TINY_BASIC.id } });
    expect(sampleConfirm()).toBeNull();
    expect(confirmDialog()).toBeNull();
    await waitFor(() => expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(TINY_BASIC.source));
  });

  it('サンプルを読み込むと、「Assemble を押すと載る」帯は消える', async () => {
    const workbench = await renderApp(LED.source);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(sourceNote()).not.toBeNull());
    fireEvent.change(sampleSelect(), { target: { value: TINY_BASIC.id } });
    fireEvent.click(within(sampleConfirm()!).getByRole('button', { name: '読み込む' }));
    await waitFor(() => expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(TINY_BASIC.source));
    await waitFor(() => expect(sourceNote()).toBeNull());
  });
});
