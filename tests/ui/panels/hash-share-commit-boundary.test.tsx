import { useLayoutEffect } from 'react';
import {
  act,
  cleanup,
  render,
  renderHook,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { useHashShare } from '../../../src/ui/hooks/use-hash-share';
import type {
  HashBrowser,
  HashShare,
} from '../../../src/ui/hooks/use-hash-share';
import { Workbench } from '../../../src/ui/model/workbench';
import * as share from '../../../src/ui/url-share';
import { FakeClock } from '../../helpers/fake-clock';

// Codex の第 5 回の再レビュー（docs/architecture.md S1-16）。親が useHashShare を呼び、子がその関数を持つ形で、
// コミットの境目と、ほどく処理の失敗の寿命を見る。「開く」は、描き終えた後の操作（クリックなど）から呼ぶもの
// なので、子の layout effect の後片付けから呼ぶ・通知先を替えた同じコミットの子の layout effect から呼ぶ場合は、
// 保証の外（S1-4 (g)。App は onClick だけで呼ぶ）。ここでは、保証の中の道を確かめる。

type Plan = Awaited<ReturnType<typeof share.planHashChange>>;
type Notice = (notice: share.ShareNotice | undefined) => void;

const START = 'https://example.test/';
const EDITED = '; edited\n        HALT\n';
const OTHER = '; other\n        LD A,0x80\n';
const SHARED = '; shared\n        LD A,0xFF\n';

afterEach(() => {
  try {
    cleanup();
  } finally {
    vi.restoreAllMocks();
  }
});

function board(source: string): Workbench {
  const workbench = new Workbench({
    clock: new FakeClock(),
    assembler: createAsm80Adapter(),
  });

  workbench.setSource(source);
  return workbench;
}

function navigation() {
  const location = { href: START };
  const listeners = new Set<() => void>();

  const browser: HashBrowser = {
    location,
    addEventListener: (_, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_, listener) => {
      listeners.delete(listener);
    },
  };

  return {
    browser,
    count: () => listeners.size,
    change(hash: string) {
      location.href = `${START}${hash}`;
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
}

function deferred() {
  let resolve!: (plan: Plan) => void;
  let reject!: (reason: unknown) => void;

  const promise = new Promise<Plan>((done, fail) => {
    resolve = done;
    reject = fail;
  });

  return { promise, resolve, reject };
}

/** `old`: 替えたコミットの子の layout effect の準備から、替える前の「開く」を呼ぶ。`cleanup`: 外すときの後片付けから。 */
type Mode = 'cleanup' | 'old';

interface ChildProps {
  active: boolean;
  mode: Mode;
  oldOpen: () => void;
  record: () => void;
}

function Child({
  active,
  mode,
  oldOpen,
  record,
}: ChildProps) {
  useLayoutEffect(() => {
    if (active && mode === 'old') {
      record();
      oldOpen();
    }
  }, [active, mode, oldOpen, record]);

  // 親ごと外すときの、子の後片付けを調べる。
  // 確認を表示するための再描画では走らせない。
  useLayoutEffect(() => {
    return () => {
      if (!active && mode === 'cleanup') {
        record();
        oldOpen();
      }
    };
  }, [active, mode, oldOpen, record]);

  return null;
}

interface ParentProps {
  workbench: Workbench;
  notice: Notice;
  active: boolean;
}

async function mountParent(mode: Mode) {
  const nav = navigation();
  const a = board(EDITED);
  const b = board(OTHER);
  const first = vi.fn<Notice>();
  const next = vi.fn<Notice>();
  const plan = vi.spyOn(share, 'planHashChange');

  let saved: HashShare | undefined;
  let current: HashShare | undefined;
  let called = false;

  // コミット中の状態更新で描き直されても一度だけ呼ぶ。
  const record = vi.fn(() => {
    called = true;
  });

  const oldOpen = () => {
    saved?.openPending();
  };

  function Parent({ workbench, notice, active }: ParentProps) {
    const value = useHashShare(workbench, notice, {}, nav.browser);

    useLayoutEffect(() => {
      current = value;

      if (!active && value.pendingSource !== undefined) {
        saved = value;
      }
    }, [active, value]);

    return (
      <Child
        active={active && !called}
        mode={mode}
        oldOpen={oldOpen}
        record={record}
      />
    );
  }

  const initial: ParentProps = {
    workbench: a,
    notice: first,
    active: false,
  };

  const view = render(<Parent {...initial} />);

  plan.mockResolvedValueOnce({
    kind: 'confirm',
    source: SHARED,
  });

  await act(async () => {
    nav.change('#code=a');
  });

  expect(saved?.pendingSource).toBe(SHARED);
  expect(record).not.toHaveBeenCalled();
  first.mockClear();

  return {
    a,
    b,
    first,
    next,
    record,
    plan,
    current: () => current,
    swap(workbench: Workbench, notice: Notice) {
      view.rerender(
        <Parent workbench={workbench} notice={notice} active />,
      );
    },
    unmount: view.unmount,
  };
}

describe('親子の layout effect と URL の確認', () => {
  it('交換後の子の layout effect から旧ボードを開けない', async () => {
    const h = await mountParent('old');

    h.swap(h.b, h.next);

    expect(h.record).toHaveBeenCalledTimes(1);
    expect(h.a.getSnapshot().source).toBe(EDITED);
    expect(h.b.getSnapshot().source).toBe(OTHER);
    expect(h.first).not.toHaveBeenCalled();
    expect(h.next).not.toHaveBeenCalled();
    expect(h.current()?.pendingSource).toBeUndefined();
  });

  it('親ごと外す場合は子の後片付けから開けない', async () => {
    const h = await mountParent('cleanup');

    h.unmount();

    expect(h.record).toHaveBeenCalledTimes(1);
    expect(h.a.getSnapshot().source).toBe(EDITED);
    expect(h.first).not.toHaveBeenCalled();
    expect(h.next).not.toHaveBeenCalled();
  });
});

describe('ボードの再利用と復号失敗の寿命', () => {
  it('ボード A → B → A で以前の確認を復活させない', async () => {
    const nav = navigation();
    const a = board(EDITED);
    const b = board(OTHER);
    const notice = vi.fn<Notice>();
    const plan = vi.spyOn(share, 'planHashChange');

    const h = renderHook(
      (workbench: Workbench) =>
        useHashShare(workbench, notice, {}, nav.browser),
      { initialProps: a },
    );

    plan.mockResolvedValueOnce({ kind: 'confirm', source: SHARED });

    await act(async () => {
      nav.change('#code=a');
    });

    const old = h.result.current;
    expect(old.pendingSource).toBe(SHARED);
    notice.mockClear();

    h.rerender(b);
    expect(h.result.current.pendingSource).toBeUndefined();

    h.rerender(a);
    expect(h.result.current.pendingSource).toBeUndefined();

    act(() => {
      old.openPending();
      old.cancelPending();
      h.result.current.openPending();
    });

    expect(a.getSnapshot().source).toBe(EDITED);
    expect(b.getSnapshot().source).toBe(OTHER);
    expect(notice).not.toHaveBeenCalled();
    expect(plan).toHaveBeenCalledTimes(1);
  });

  it('同じ hash の受け取り直しでは最新の失敗だけを記録する', async () => {
    const nav = navigation();
    const a = board(EDITED);
    const first = vi.fn<Notice>();
    const next = vi.fn<Notice>();
    const old = deferred();
    const latest = deferred();
    const failure = new Error('最新の失敗');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const plan = vi.spyOn(share, 'planHashChange')
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(latest.promise)
      .mockResolvedValue({ kind: 'none' });

    const h = renderHook(
      (notice: Notice) => useHashShare(a, notice, {}, nav.browser),
      { initialProps: first as Notice },
    );

    act(() => nav.change('#code=a'));
    h.rerender(next);

    expect(plan).toHaveBeenCalledTimes(2);

    await act(async () => {
      old.reject(new Error('旧受信先の失敗'));
      await old.promise.catch(() => undefined);
    });

    expect(error).not.toHaveBeenCalled();

    await act(async () => {
      latest.reject(failure);
      await latest.promise.catch(() => undefined);
    });

    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(failure);

    h.rerender(first);

    await act(async () => {
      nav.change('#code=a');
    });

    expect(plan).toHaveBeenCalledTimes(2);
    expect(first).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(a.getSnapshot().source).toBe(EDITED);

    await act(async () => {
      nav.change('#code=b');
    });

    expect(plan).toHaveBeenCalledTimes(3);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('unmount 後の reject は記録せず、通知も変更もしない', async () => {
    const nav = navigation();
    const a = board(EDITED);
    const notice = vi.fn<Notice>();
    const pending = deferred();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const plan = vi.spyOn(share, 'planHashChange')
      .mockReturnValueOnce(pending.promise);

    const h = renderHook(() =>
      useHashShare(a, notice, {}, nav.browser),
    );

    act(() => nav.change('#code=a'));
    expect(plan).toHaveBeenCalledTimes(1);

    h.unmount();
    expect(nav.count()).toBe(0);

    await act(async () => {
      pending.reject(new Error('外した後の失敗'));
      await pending.promise.catch(() => undefined);
    });

    expect(error).not.toHaveBeenCalled();
    expect(notice).not.toHaveBeenCalled();
    expect(a.getSnapshot().source).toBe(EDITED);
  });
});
