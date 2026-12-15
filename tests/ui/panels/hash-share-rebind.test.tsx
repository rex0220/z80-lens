import { useLayoutEffect } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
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

// Codex の第 4 回の再レビュー（docs/architecture.md S1-15）。ボードを替えた描画と後片付けの間、通知先を替えた後の
// 「開く」、ほどく処理の失敗。

type Plan = Awaited<ReturnType<typeof share.planHashChange>>;
type Notice = (notice: share.ShareNotice | undefined) => void;

const START = 'https://example.test/';
const EDITED = '; edited\n        HALT\n';
const A = '; A\n        LD A,0x7F\n';
const B = '; B\n        LD A,0x80\n';
const C = '; C\n        LD A,0xFF\n';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function board(source = EDITED): Workbench {
  const workbench = new Workbench({
    clock: new FakeClock(),
    assembler: createAsm80Adapter(),
  });
  workbench.setSource(source);
  return workbench;
}

function navigation(hash = '') {
  const location = { href: `${START}${hash}` };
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
    change(next: string) {
      location.href = `${START}${next}`;
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
}

function deferred() {
  let resolve!: (plan: Plan) => void;
  const promise = new Promise<Plan>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

interface Props {
  workbench: Workbench;
  browser: HashBrowser;
  notice: Notice;
  close: () => void;
  startupHref?: string | undefined;
  inspect?: ((value: HashShare) => void) | undefined;
}

function fixture() {
  const nav = navigation();
  const workbench = board();
  const notice = vi.fn<Notice>();
  const close = vi.fn<() => void>();
  const plan = vi.spyOn(share, 'planHashChange');

  const initial: Props = {
    workbench,
    browser: nav.browser,
    notice,
    close,
  };

  const hook = renderHook(
    (props: Props) => {
      const value = useHashShare(
        props.workbench,
        props.notice,
        {
          startupHref: props.startupHref,
          closeOtherConfirm: props.close,
        },
        props.browser,
      );

      // 呼び出し側の layout effect（このフックの layout effect の後に走る）で、そのときの値を見る。
      const { inspect } = props;
      useLayoutEffect(() => {
        inspect?.(value);
      }, [inspect, value]);

      return value;
    },
    { initialProps: initial },
  );

  async function confirm() {
    plan.mockResolvedValueOnce({ kind: 'confirm', source: A });

    await act(async () => {
      nav.change('#code=a');
    });

    expect(hook.result.current.pendingSource).toBe(A);
  }

  return {
    ...hook,
    nav,
    workbench,
    notice,
    close,
    plan,
    initial,
    confirm,
  };
}

describe('ボード交換のコミットと後片付けの境界', () => {
  it.each(['old', 'new'] as const)(
    '差し替え直後の layout effect で %s の「開く」を無効にする',
    async (which) => {
      const h = fixture();
      await h.confirm();

      const oldOpen = h.result.current.openPending;
      const other = board(B);

      let called = false;
      let observed: string | undefined;

      h.notice.mockClear();

      h.rerender({
        ...h.initial,
        workbench: other,
        inspect(value) {
          if (called) return;
          called = true;
          observed = value.pendingSource;

          if (which === 'old') {
            oldOpen();
          } else {
            value.openPending();
          }
        },
      });

      expect(called).toBe(true);
      expect(h.workbench.getSnapshot().source).toBe(EDITED);
      expect(other.getSnapshot().source).toBe(B);
      expect(observed).toBeUndefined();
      expect(h.notice).not.toHaveBeenCalled();
      expect(h.result.current.pendingSource).toBeUndefined();
    },
  );

  it('確認を残して通知先を替えたら、古い「開く」も新しい通知先を使う', async () => {
    const h = fixture();
    await h.confirm();

    const open = h.result.current.openPending;
    const nextNotice = vi.fn<Notice>();

    h.notice.mockClear();
    h.rerender({ ...h.initial, notice: nextNotice });

    act(() => open());

    expect(h.workbench.getSnapshot().source).toBe(A);
    expect(h.notice).not.toHaveBeenCalled();
    expect(nextNotice).toHaveBeenCalledTimes(1);
    expect(nextNotice).toHaveBeenCalledWith(
      share.SOURCE_IN_EDITOR_NOTICE,
    );
    expect(h.plan).toHaveBeenCalledTimes(1);
  });
});

describe('展開中に受け取り先を替える', () => {
  it('同じ hash の再展開では、旧ボードの先着結果を使用しない', async () => {
    const h = fixture();
    const old = deferred();
    const current = deferred();
    const other = board(B);
    const notice = vi.fn<Notice>();
    const close = vi.fn<() => void>();

    h.plan
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);

    act(() => h.nav.change('#code=a'));

    h.rerender({
      ...h.initial,
      workbench: other,
      notice,
      close,
      startupHref: `${START}#code=a`,
    });

    expect(h.plan).toHaveBeenCalledTimes(2);

    await act(async () => {
      old.resolve({ kind: 'open', source: A });
      await old.promise;
    });

    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(other.getSnapshot().source).toBe(B);
    expect(h.notice).not.toHaveBeenCalled();
    expect(h.close).not.toHaveBeenCalled();
    expect(notice).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();

    await act(async () => {
      current.resolve({ kind: 'confirm', source: C });
      await current.promise;
    });

    expect(h.result.current.pendingSource).toBe(C);
    expect(close).toHaveBeenCalledTimes(1);
    expect(notice).toHaveBeenCalledWith(undefined);
  });

  it('古い結果の後着は、新しい処理の展開中状態を消さない', async () => {
    const h = fixture();
    const first = deferred();
    const second = deferred();
    const third = deferred();

    h.plan
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);

    act(() => h.nav.change('#code=a'));
    act(() => h.nav.change('#code=b'));

    await act(async () => {
      first.resolve({ kind: 'warning', warning: 'codeInvalid' });
      await first.promise;
    });

    h.rerender({ ...h.initial, close: vi.fn() });

    expect(h.plan).toHaveBeenCalledTimes(3);
    expect(h.plan.mock.calls[2]?.[0]).toBe(`${START}#code=b`);

    await act(async () => {
      third.resolve({ kind: 'confirm', source: C });
      await third.promise;
      second.resolve({ kind: 'open', source: B });
      await second.promise;
    });

    expect(h.result.current.pendingSource).toBe(C);
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(h.notice).toHaveBeenCalledTimes(1);
    expect(h.notice).toHaveBeenCalledWith(undefined);
  });

  it('browser を交換したら、新しい URL を扱い、旧 listener を外す', async () => {
    const h = fixture();
    const next = navigation('#code=b');
    const old = deferred();

    h.plan
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ kind: 'confirm', source: B });

    act(() => h.nav.change('#code=a'));

    await act(async () => {
      h.rerender({ ...h.initial, browser: next.browser });
    });

    expect(h.nav.count()).toBe(0);
    expect(next.count()).toBe(1);
    expect(h.result.current.pendingSource).toBe(B);

    await act(async () => {
      h.nav.change('#code=c');
      old.resolve({ kind: 'open', source: A });
      await old.promise;
    });

    expect(h.plan).toHaveBeenCalledTimes(2);
    expect(h.result.current.pendingSource).toBe(B);
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
  });
});

describe('完了した hash の保持', () => {
  const completed: Plan[] = [
    { kind: 'none' },
    { kind: 'warning', warning: 'codeInvalid' },
    { kind: 'open', source: A },
  ];

  it.each(completed)(
    '$kind 完了後は通知先・起動 URL・browser を替えても再処理しない',
    async (plan) => {
      const h = fixture();
      const next = navigation('#code=a');
      const notice = vi.fn<Notice>();
      const close = vi.fn<() => void>();

      h.plan.mockResolvedValue(plan);

      await act(async () => {
        h.nav.change('#code=a');
      });

      const source = h.workbench.getSnapshot().source;
      const setSource = vi.spyOn(h.workbench, 'setSource');

      await act(async () => {
        h.rerender({
          ...h.initial,
          browser: next.browser,
          startupHref: `${START}#code=unrelated`,
          notice,
          close,
        });
      });

      await act(async () => {
        next.change('#code=a');
      });

      expect(h.plan).toHaveBeenCalledTimes(1);
      expect(setSource).not.toHaveBeenCalled();
      expect(h.workbench.getSnapshot().source).toBe(source);
      expect(notice).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      expect(h.result.current.pendingSource).toBeUndefined();
    },
  );
});

describe('ほどく処理の失敗', () => {
  it('コンソールに出して、エディタは変えない。受け取り直しても、ほどき直さない', async () => {
    const h = fixture();
    const failure = new Error('内部の誤り');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    h.plan.mockRejectedValueOnce(failure);

    await act(async () => {
      h.nav.change('#code=a');
    });

    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(failure);
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
    expect(h.result.current.pendingSource).toBeUndefined();
    expect(h.notice).not.toHaveBeenCalled();
    expect(h.close).not.toHaveBeenCalled();

    // 展開中の印が残っていれば、受け取り直したときに、同じ URL をもう一度ほどいてしまう。
    await act(async () => {
      h.rerender({ ...h.initial, close: vi.fn() });
    });

    expect(h.plan).toHaveBeenCalledTimes(1);
  });

  it('前の変化の失敗が後から届いても、何もしない（いまの確かめを残す）', async () => {
    const h = fixture();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail!: (reason: unknown) => void;
    const old = new Promise<Plan>((_resolve, reject) => {
      fail = reject;
    });

    h.plan.mockReturnValueOnce(old).mockResolvedValueOnce({ kind: 'confirm', source: B });

    act(() => h.nav.change('#code=a'));

    await act(async () => {
      h.nav.change('#code=b');
    });

    expect(h.result.current.pendingSource).toBe(B);

    await act(async () => {
      fail(new Error('前の変化'));
      await old.catch(() => undefined);
    });

    expect(error).not.toHaveBeenCalled();
    expect(h.result.current.pendingSource).toBe(B);
    expect(h.workbench.getSnapshot().source).toBe(EDITED);
  });

  it('前の変化の失敗の後着は、新しい変化の展開中の印を消さない', async () => {
    const h = fixture();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail!: (reason: unknown) => void;
    const old = new Promise<Plan>((_resolve, reject) => {
      fail = reject;
    });
    const second = deferred();
    const third = deferred();

    h.plan.mockReturnValueOnce(old).mockReturnValueOnce(second.promise).mockReturnValueOnce(third.promise);

    act(() => h.nav.change('#code=a'));
    act(() => h.nav.change('#code=b'));

    await act(async () => {
      fail(new Error('前の変化'));
      await old.catch(() => undefined);
    });

    // #code=b はまだほどいている途中。受け取り直したら、いまの URL をもう一度ほどく。
    h.rerender({ ...h.initial, close: vi.fn() });

    expect(h.plan).toHaveBeenCalledTimes(3);
    expect(h.plan.mock.calls[2]?.[0]).toBe(`${START}#code=b`);

    await act(async () => {
      third.resolve({ kind: 'confirm', source: C });
      await third.promise;
    });

    expect(h.result.current.pendingSource).toBe(C);
  });
});
