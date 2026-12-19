import { act, cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { App } from '../../../src/ui/App';
import { CpmApp } from '../../../src/ui/CpmApp';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { FakeMedia, MEDIUM_QUERY, WIDE_QUERY } from '../../helpers/fake-media';

// 画面の上に残る帯の高さを、ページのスクロールの余白にする（docs/architecture.md SU1-3 (e)）。
// フォーカスの移った先が、帯の下に隠れないようにするためのもの。happy-dom は大きさを計算しないので、
// 帯と実行の行の高さを偽り、にせの ResizeObserver で「大きさが変わった」を起こす。
// 余白が効くこと（移った先が帯の下から出てくること）は、実際のブラウザで見る。

const KIT = buildCpmKit(CPM_PARTS);

type Mode = 'standard' | 'cpm';
const MODES: readonly Mode[] = ['standard', 'cpm'];

class FakeResizeObserver {
  static readonly all: FakeResizeObserver[] = [];
  readonly observed: Element[] = [];
  disconnected = false;
  readonly callback: () => void;
  constructor(callback: () => void) {
    this.callback = callback;
    FakeResizeObserver.all.push(this);
  }
  observe(element: Element): void {
    this.observed.push(element);
  }
  unobserve(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
}

/** 偽る高さ（`data-control` の値ごと）。 */
let heights: { bar: number; run: number };

function padding(): string {
  return document.documentElement.style.getPropertyValue('scroll-padding-top');
}

function screenOf(mode: Mode) {
  const clock = new FakeClock();
  if (mode === 'cpm') {
    const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
    return <CpmApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />;
  }
  return <App workbench={new Workbench({ clock, assembler: createAsm80Adapter() })} initialLang="ja" />;
}

function part(name: 'bar' | 'run'): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-control="${name}"]`);
  if (element === null) {
    throw new Error(`no ${name}`);
  }
  return element;
}

/** 操作の帯を見張っている、まだ止めていない見張り。 */
function liveObservers(): FakeResizeObserver[] {
  return FakeResizeObserver.all.filter((observer) => !observer.disconnected && observer.observed.includes(part('bar')));
}

beforeEach(() => {
  heights = { bar: 94, run: 34 };
  FakeResizeObserver.all.length = 0;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const name = this.getAttribute('data-control');
    const height = name === 'bar' ? heights.bar : name === 'run' ? heights.run : 0;
    return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, width: 0, height, toJSON: () => ({}) };
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty('scroll-padding-top');
});

describe.each(MODES)('残る帯の高さを、ページのスクロールの余白にする（%s）', (mode) => {
  it('広い画面: 残す部分（2 つの行）の高さが入る', () => {
    render(screenOf(mode));
    expect(padding()).toBe('94px');
  });

  it('狭い画面: 残す部分は箱を作らない（高さ 0）ので、実行の行の高さが入る', () => {
    heights = { bar: 0, run: 143 };
    render(screenOf(mode));
    expect(padding()).toBe('143px');
  });

  it('見張るのは、残す部分と実行の行。大きさが変わると、入れ直す', () => {
    render(screenOf(mode));
    const observers = liveObservers();
    expect(observers).toHaveLength(1);
    expect(observers[0]!.observed).toEqual([part('bar'), part('run')]);

    heights = { bar: 132, run: 72 }; // 実行の行が 2 行に折り返した。
    act(() => observers[0]!.callback());
    expect(padding()).toBe('132px');

    heights = { bar: 0, run: 60 }; // 狭い画面になった。
    act(() => observers[0]!.callback());
    expect(padding()).toBe('60px');
  });

  it('端数は切り上げる', () => {
    heights = { bar: 93.25, run: 34 };
    render(screenOf(mode));
    expect(padding()).toBe('94px');
  });

  it('高さが取れない（どちらも 0）なら、余白を入れない。入れてあったものは消す', () => {
    render(screenOf(mode));
    expect(padding()).toBe('94px');
    heights = { bar: 0, run: 0 };
    act(() => liveObservers()[0]!.callback());
    expect(padding()).toBe('');
  });

  it('画面を外すと、見張りをやめて、余白を消す', () => {
    const { unmount } = render(screenOf(mode));
    const observer = liveObservers()[0]!;
    expect(padding()).toBe('94px');
    unmount();
    expect(observer.disconnected).toBe(true);
    expect(padding()).toBe('');
  });

  it('StrictMode（effect が 2 度走る）でも、見張りは 1 つで、余白が入っている', () => {
    render(<StrictMode>{screenOf(mode)}</StrictMode>);
    expect(liveObservers()).toHaveLength(1);
    expect(padding()).toBe('94px');
  });

  it('ResizeObserver の無い環境では、何もしない', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(screenOf(mode));
    expect(padding()).toBe('');
  });
});

describe.each(MODES)('1 画面の並びでは、余白を入れない（%s）', (mode) => {
  // ページがスクロールせず、何も帯の下に隠れないので（docs/architecture.md SU2-3 (c)）。
  const media = new FakeMedia();

  afterEach(() => {
    media.restore();
  });

  it.each([
    ['3 列の形', [WIDE_QUERY, MEDIUM_QUERY]],
    ['2 列の形', [MEDIUM_QUERY]],
  ])('始めから 1 画面の並び（%s）なら、余白を入れず、見張りもしない', (_name, queries) => {
    media.install(queries);
    render(screenOf(mode));
    expect(padding()).toBe('');
    expect(liveObservers()).toHaveLength(0);
  });

  it('1 画面の並びになったら、余白を消して、見張りをやめる。縦に積む並びに戻ったら、入れ直す', () => {
    media.install();
    render(screenOf(mode));
    expect(padding()).toBe('94px');
    const first = liveObservers()[0]!;

    media.set([WIDE_QUERY]);
    expect(padding()).toBe('');
    expect(first.disconnected).toBe(true);
    expect(liveObservers()).toHaveLength(0);

    heights = { bar: 132, run: 72 };
    media.set([]);
    expect(padding()).toBe('132px');
    expect(liveObservers()).toHaveLength(1);
  });
});

describe('モードの切り替え', () => {
  it('画面を取り替えると、前の画面の見張りは止まり、新しい画面の帯の高さが入る', () => {
    const { rerender } = render(screenOf('standard'));
    const before = liveObservers()[0]!;
    expect(padding()).toBe('94px');

    heights = { bar: 110, run: 34 };
    rerender(screenOf('cpm'));
    expect(before.disconnected).toBe(true);
    expect(liveObservers()).toHaveLength(1);
    expect(liveObservers()[0]).not.toBe(before);
    expect(padding()).toBe('110px');
  });
});
