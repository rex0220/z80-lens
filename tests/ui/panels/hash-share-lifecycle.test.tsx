import { StrictMode } from 'react';
import type { PropsWithChildren } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { useHashShare } from '../../../src/ui/hooks/use-hash-share';
import type { HashBrowser } from '../../../src/ui/hooks/use-hash-share';
import { Workbench } from '../../../src/ui/model/workbench';
import * as share from '../../../src/ui/url-share';
import { FakeClock } from '../../helpers/fake-clock';

// Codex の第 3 回の再レビュー（docs/architecture.md S1-14）。useHashShare の effect が再び走ったとき
// （受け取り直し）と、ボードを替えたときの確かめ。

type Plan = Awaited<ReturnType<typeof share.planHashChange>>;

const START = 'https://example.test/';
const EDITED = '; edited\n        HALT\n';
const A = '; A\n        LD A,0x7F\n        HALT\n';
const B = '; B\n        LD A,0x80\n        HALT\n';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makeWorkbench(source = EDITED): Workbench {
  const workbench = new Workbench({
    clock: new FakeClock(),
    assembler: createAsm80Adapter(),
  });
  workbench.setSource(source);
  return workbench;
}

function navigation(initial = START) {
  const listeners = new Set<() => void>();
  const location = { href: initial };

  const browser: HashBrowser = {
    location,
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
  };

  function change(hash: string): void {
    location.href = `${START}${hash}`;
    for (const listener of [...listeners]) {
      listener();
    }
  }

  return {
    browser,
    change,
    listenerCount: () => listeners.size,
  };
}

function deferredPlan() {
  let resolve!: (plan: Plan) => void;
  const promise = new Promise<Plan>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function strictWrapper({ children }: PropsWithChildren) {
  return <StrictMode>{children}</StrictMode>;
}

function fixture(startupHref?: string) {
  const workbench = makeWorkbench();
  const nav = navigation();
  const setNotice = vi.fn();
  const close = vi.fn();
  const plan = vi.spyOn(share, 'planHashChange');

  const hook = renderHook(
    ({ board, onClose }: {
      board: Workbench;
      onClose: () => void;
    }) =>
      useHashShare(
        board,
        setNotice,
        { startupHref, closeOtherConfirm: onClose },
        nav.browser,
      ),
    { initialProps: { board: workbench, onClose: close } },
  );

  async function confirm(hash: string, source: string) {
    plan.mockResolvedValueOnce({ kind: 'confirm', source });
    await act(async () => {
      nav.change(hash);
    });
    expect(hook.result.current.pendingSource).toBe(source);
  }

  return {
    ...hook,
    ...nav,
    workbench,
    setNotice,
    close,
    plan,
    confirm,
  };
}

describe('URL の確認と effect の寿命', () => {
  it('起動時の URL があっても、やめた確認を再表示しない', async () => {
    const h = fixture(START);
    await h.confirm('#code=a', A);

    act(() => h.result.current.cancelPending());
    expect(h.result.current.pendingSource).toBeUndefined();

    h.plan.mockResolvedValue({ kind: 'confirm', source: A });
    await act(async () => {
      h.rerender({ board: h.workbench, onClose: vi.fn() });
    });

    expect(h.plan).toHaveBeenCalledTimes(1);
    expect(h.result.current.pendingSource).toBeUndefined();
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(h.listenerCount()).toBe(1);
  });

  it('起動時の URL があっても、表示済みの確認を作り直さない', async () => {
    const h = fixture(START);
    await h.confirm('#code=a', A);
    const open = h.result.current.openPending;

    h.plan.mockResolvedValue({ kind: 'confirm', source: A });
    await act(async () => {
      h.rerender({ board: h.workbench, onClose: vi.fn() });
    });

    expect(h.plan).toHaveBeenCalledTimes(1);
    expect(h.result.current.pendingSource).toBe(A);

    act(() => open());
    expect(h.workbench.getSnapshot().source).toBe(A);
    expect(h.result.current.pendingSource).toBeUndefined();
  });

  it('起動時の URL を省略しても、展開中の変更を失わない', async () => {
    const h = fixture();
    const pending = deferredPlan();

    // 再展開する実装でも、同じ結果を受け取れるようにする。
    h.plan.mockReturnValue(pending.promise);
    act(() => h.change('#code=a'));

    h.rerender({ board: h.workbench, onClose: vi.fn() });

    await act(async () => {
      pending.resolve({ kind: 'confirm', source: A });
      await pending.promise;
    });

    expect(h.listenerCount()).toBe(1);
    expect(h.result.current.pendingSource).toBe(A);
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
  });

  it('Workbench の交換前の「開く」は、古いボードを変更しない', async () => {
    const h = fixture();
    await h.confirm('#code=a', A);
    const staleOpen = h.result.current.openPending;
    const other = makeWorkbench(B);

    h.rerender({ board: other, onClose: h.close });
    h.setNotice.mockClear();

    act(() => staleOpen());

    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(other.getSnapshot().source).toBe(B);
    expect(h.setNotice).not.toHaveBeenCalled();
  });

  it('画面を外した後に直接反映の結果が届いても無視する', async () => {
    const h = fixture();
    const pending = deferredPlan();
    h.plan.mockReturnValueOnce(pending.promise);

    act(() => h.change('#code=a'));
    expect(h.plan).toHaveBeenCalledTimes(1);
    h.unmount();

    await act(async () => {
      pending.resolve({ kind: 'open', source: A });
      await pending.promise;
    });

    expect(h.listenerCount()).toBe(0);
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(h.close).not.toHaveBeenCalled();
    expect(h.setNotice).not.toHaveBeenCalled();
  });

  it('StrictMode の初回処理が後着しても、新しい URL を上書きしない', async () => {
    const workbench = makeWorkbench();
    const nav = navigation(`${START}#code=a`);
    const setNotice = vi.fn();
    const old = deferredPlan();

    const plan = vi.spyOn(share, 'planHashChange')
      .mockImplementation((href) =>
        new URL(href).hash === '#code=a'
          ? old.promise
          : Promise.resolve({ kind: 'confirm', source: B }),
      );

    const { result } = renderHook(
      () => useHashShare(
        workbench, setNotice, { startupHref: START }, nav.browser,
      ),
      { wrapper: strictWrapper },
    );

    expect(plan).toHaveBeenCalled();
    expect(nav.listenerCount()).toBe(1);

    await act(async () => {
      nav.change('#code=b');
    });
    expect(result.current.pendingSource).toBe(B);

    await act(async () => {
      old.resolve({ kind: 'open', source: A });
      await old.promise;
    });

    expect(result.current.pendingSource).toBe(B);
    expect(workbench.getSnapshot().source).toBe(EDITED);

    act(() => result.current.openPending());
    expect(workbench.getSnapshot().source).toBe(B);
  });

  it('起動時の URL があっても、展開中に受け取り直した変化を失わない', async () => {
    const h = fixture(START);
    const pending = deferredPlan();
    h.plan.mockReturnValue(pending.promise);
    act(() => h.change('#code=a'));

    h.rerender({ board: h.workbench, onClose: vi.fn() });

    await act(async () => {
      pending.resolve({ kind: 'confirm', source: A });
      await pending.promise;
    });

    // 受け取り直したときに、いまの URL をもう一度ほどく（前の結果は使わない）。
    expect(h.plan).toHaveBeenCalledTimes(2);
    expect(h.result.current.pendingSource).toBe(A);
    expect(h.listenerCount()).toBe(1);
  });

  it('ボードを替えたら、出している確かめを閉じる（新しい「開く」も何もしない）', async () => {
    const h = fixture();
    await h.confirm('#code=a', A);
    const other = makeWorkbench(B);

    h.rerender({ board: other, onClose: h.close });

    expect(h.result.current.pendingSource).toBeUndefined();
    act(() => h.result.current.openPending());
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(other.getSnapshot().source).toBe(B);
    // 同じ URL を出し直さない（扱ったものを覚えている）。
    expect(h.plan).toHaveBeenCalledTimes(1);
  });

  it('展開中にボードを替えたら、新しいボードについてほどき直す', async () => {
    const h = fixture();
    const pending = deferredPlan();
    h.plan.mockReturnValue(pending.promise);
    act(() => h.change('#code=a'));
    const other = makeWorkbench(B);

    h.rerender({ board: other, onClose: h.close });

    await act(async () => {
      pending.resolve({ kind: 'open', source: A });
      await pending.promise;
    });

    expect(h.plan).toHaveBeenCalledTimes(2);
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(other.getSnapshot().source).toBe(A);
  });
});

describe('URL の世代とサンプル選択の操作順序', () => {
  it('A → B → A では、最初の A の後着も無視する', async () => {
    const h = fixture();
    const first = deferredPlan();

    h.plan.mockReturnValueOnce(first.promise);
    act(() => h.change('#code=a'));

    await h.confirm('#code=b', B);
    await h.confirm('#code=a', A);
    h.setNotice.mockClear();

    await act(async () => {
      first.resolve({ kind: 'open', source: A });
      await first.promise;
    });

    expect(h.plan).toHaveBeenCalledTimes(3);
    expect(h.result.current.pendingSource).toBe(A);
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(h.setNotice).not.toHaveBeenCalled();

    act(() => h.result.current.openPending());
    expect(h.workbench.getSnapshot().source).toBe(A);
  });

  it('展開中の closePending は、後から決まる確認を止めない', async () => {
    const h = fixture();
    const pending = deferredPlan();
    h.plan.mockReturnValueOnce(pending.promise);

    act(() => h.change('#code=a'));
    act(() => h.result.current.closePending());

    expect(h.close).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({ kind: 'confirm', source: A });
      await pending.promise;
    });

    expect(h.close).toHaveBeenCalledTimes(1);
    expect(h.result.current.pendingSource).toBe(A);

    act(() => h.result.current.cancelPending());
    expect(h.result.current.pendingSource).toBeUndefined();
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
  });

  it('同じ描画の「閉じる」→「開く」では反映しない', async () => {
    const h = fixture();
    await h.confirm('#code=a', A);
    const { closePending, openPending } = h.result.current;
    h.setNotice.mockClear();

    act(() => {
      closePending();
      openPending();
    });

    expect(h.result.current.pendingSource).toBeUndefined();
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(h.setNotice).not.toHaveBeenCalled();
  });

  it('同じ描画の「開く」→「閉じる」では一度だけ反映する', async () => {
    const h = fixture();
    await h.confirm('#code=a', A);
    const { closePending, openPending } = h.result.current;
    h.setNotice.mockClear();

    act(() => {
      openPending();
      closePending();
      openPending();
    });

    expect(h.result.current.pendingSource).toBeUndefined();
    expect(h.workbench.getSnapshot().source).toBe(A);
    expect(h.setNotice).toHaveBeenCalledTimes(1);
    expect(h.setNotice).toHaveBeenCalledWith(
      share.SOURCE_IN_EDITOR_NOTICE,
    );
  });
});
