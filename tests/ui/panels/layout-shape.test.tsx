import { act, cleanup, render } from '@testing-library/react';
import { Profiler, StrictMode, useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLayoutShape } from '../../../src/ui/hooks/use-layout-shape';
import { DEBUG_LAYOUT, LEARN_LAYOUT, OS_LAYOUT } from '../../../src/ui/model/layout';
import type { LayoutDef } from '../../../src/ui/model/layout';

// 今の画面の大きさで使う、並びの形（docs/architecture.md SU2-3 (g)）。ブラウザへの問い合わせ（matchMedia）を偽る。

const WIDE = '(min-width: 96rem) and (min-height: 50rem)';
const MEDIUM = '(min-width: 80rem) and (min-height: 50rem)';
/** OS の操作用の並びの、ただ 1 つの形の条件。 */
const OS_WIDE = '(min-width: 90rem) and (min-height: 50rem)';

class FakeQueryList {
  readonly media: string;
  readonly listeners = new Set<() => void>();
  constructor(media: string) {
    this.media = media;
  }
  get matches(): boolean {
    reads += 1;
    return matching.has(this.media);
  }
  addEventListener(type: string, listener: () => void): void {
    expect(type).toBe('change');
    this.listeners.add(listener);
  }
  removeEventListener(type: string, listener: () => void): void {
    expect(type).toBe('change');
    this.listeners.delete(listener);
  }
}

/** 今、当てはまっている条件。 */
let matching: Set<string>;
/** 作った問い合わせ（すべて）。 */
let lists: FakeQueryList[];
/** 描いた回数。 */
let renders: number;
/** 問い合わせの答え（`matches`）を読んだ回数。 */
let reads: number;
/** 画面に出した（コミットした）時の形。 */
let committed: string[];

function listening(): FakeQueryList[] {
  return lists.filter((list) => list.listeners.size > 0);
}

/** 当てはまる条件を変えて、聞いているものに知らせる。 */
function setMatching(queries: readonly string[]): void {
  act(() => {
    matching = new Set(queries);
    for (const list of lists) {
      for (const listener of [...list.listeners]) {
        listener();
      }
    }
  });
}

function Probe() {
  const shape = useLayoutShape(DEBUG_LAYOUT);
  return <p data-shape={shape?.id ?? 'stacked'} />;
}

/** 渡された並びの形。形の名前と、列の指定（同じ名前の形でも、並びごとに表が違う）を出す。 */
function LayoutProbe({ layout }: { readonly layout: LayoutDef | undefined }) {
  const shape = useLayoutShape(layout);
  return <p data-shape={shape?.id ?? 'stacked'} data-columns={shape?.columns ?? ''} />;
}

function columns(): string | undefined {
  return document.querySelector<HTMLElement>('[data-shape]')?.dataset.columns;
}

/**
 * 画面に出した直後（聞き始める前）に、当てはまる条件を、知らせずに変える（描いてから聞き始めるまでの
 * あいだに、ウィンドウの大きさが変わった。その知らせは、まだ誰も聞いていないので、届かない）。
 */
function ResizeBeforeSubscribe() {
  useLayoutEffect(() => {
    matching = new Set([WIDE, MEDIUM]);
  }, []);
  return null;
}

/** 画面に出すたびに、その時の形を書き留める。 */
function Recorder() {
  const shape = useLayoutShape(DEBUG_LAYOUT);
  useLayoutEffect(() => {
    committed.push(shape?.id ?? 'stacked');
  });
  return null;
}

/** Probe を、描いた回数を数えながら出す。 */
function Counted() {
  return (
    <Profiler
      id="probe"
      onRender={() => {
        renders += 1;
      }}
    >
      <Probe />
    </Profiler>
  );
}

function shown(): string | undefined {
  return document.querySelector<HTMLElement>('[data-shape]')?.dataset.shape;
}

const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');

beforeEach(() => {
  matching = new Set();
  lists = [];
  renders = 0;
  reads = 0;
  committed = [];
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (media: string) => {
      const list = new FakeQueryList(media);
      lists.push(list);
      return list;
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (originalMatchMedia === undefined) {
    Reflect.deleteProperty(window, 'matchMedia');
  } else {
    Object.defineProperty(window, 'matchMedia', originalMatchMedia);
  }
});

describe('今の画面の大きさで使う形', () => {
  it('どの条件にも当てはまらなければ、縦に積む並び', () => {
    render(<Probe />);
    expect(shown()).toBe('stacked');
  });

  it('問い合わせるのは、表の 2 つの条件', () => {
    render(<Probe />);
    expect(new Set(lists.map((list) => list.media))).toEqual(new Set([WIDE, MEDIUM]));
    expect(new Set(listening().map((list) => list.media))).toEqual(new Set([WIDE, MEDIUM]));
  });

  it('広い条件に当てはまれば 3 列（2 列の条件にも当てはまるが、表の順で、先のほう）', () => {
    matching = new Set([WIDE, MEDIUM]);
    render(<Probe />);
    expect(shown()).toBe('wide');
  });

  it('2 列の条件だけに当てはまれば 2 列', () => {
    matching = new Set([MEDIUM]);
    render(<Probe />);
    expect(shown()).toBe('medium');
  });

  it('条件が変わった知らせで、形が変わる', () => {
    render(<Probe />);
    expect(shown()).toBe('stacked');
    setMatching([MEDIUM]);
    expect(shown()).toBe('medium');
    setMatching([WIDE, MEDIUM]);
    expect(shown()).toBe('wide');
    setMatching([]);
    expect(shown()).toBe('stacked');
  });

  it('同じ形のままなら、知らせが来ても、描き直さない', () => {
    matching = new Set([WIDE, MEDIUM]);
    render(<Counted />);
    const before = renders;
    expect(before).toBeGreaterThan(0);
    // 当てはまる条件は同じ（知らせだけが来た）。
    setMatching([WIDE, MEDIUM]);
    expect(shown()).toBe('wide');
    expect(renders).toBe(before);
    // 形が変われば、描き直す（数え方が効いていることの確かめ）。
    setMatching([MEDIUM]);
    expect(renders).toBe(before + 1);
  });

  it.each([
    [[WIDE, MEDIUM], 'wide'],
    [[MEDIUM], 'medium'],
    [[], 'stacked'],
  ] as const)('初めの描画から、今の形で描く（%j → %s。縦に積む並びで描いてから、切り替えない）', (queries, expected) => {
    matching = new Set(queries);
    render(
      <StrictMode>
        <Recorder />
      </StrictMode>,
    );
    expect(committed.length).toBeGreaterThan(0);
    expect(new Set(committed)).toEqual(new Set([expected]));
  });

  it('親が描き直しても、問い合わせを作り直さず、答えも読まない（調べ直すのは、知らせを受けた時だけ）', () => {
    matching = new Set([MEDIUM]);
    const view = render(<Counted />);
    expect(shown()).toBe('medium');
    const before = { lists: lists.length, reads, renders };
    for (let count = 0; count < 5; count += 1) {
      view.rerender(<Counted />);
    }
    expect(renders).toBeGreaterThan(before.renders);
    expect(lists.length).toBe(before.lists);
    expect(reads).toBe(before.reads);
    // 知らせは、今までどおり受ける。
    setMatching([WIDE, MEDIUM]);
    expect(shown()).toBe('wide');
    setMatching([]);
    expect(shown()).toBe('stacked');
  });

  it('問い合わせを作るのは、条件ごとに 1 つだけ（初めに描いた時も、知らせを何度受けても、増えない）', () => {
    // StrictMode は、入れ物を 2 度作ることがあるので、使わない。作った問い合わせを、すべて数える。
    matching = new Set([MEDIUM]);
    const view = render(<Probe />);
    expect(shown()).toBe('medium');
    expect(lists.map((list) => list.media).sort()).toEqual([MEDIUM, WIDE].sort());
    const changes = [
      [[WIDE, MEDIUM], 'wide'],
      [[], 'stacked'],
      [[MEDIUM], 'medium'],
      [[WIDE, MEDIUM], 'wide'],
      [[MEDIUM], 'medium'],
    ] as const;
    for (const [queries, expected] of changes) {
      setMatching(queries);
      expect(shown()).toBe(expected);
      view.rerender(<Probe />);
      expect(shown()).toBe(expected);
    }
    expect(lists.map((list) => list.media).sort()).toEqual([MEDIUM, WIDE].sort());
  });

  it('描いてから聞き始めるまでのあいだに条件が変わっても、取りこぼさない', () => {
    render(
      <>
        <Probe />
        <ResizeBeforeSubscribe />
      </>,
    );
    expect(shown()).toBe('wide');
  });

  it('外したら、聞くのをやめる', () => {
    const { unmount } = render(<Probe />);
    expect(listening().length).toBeGreaterThan(0);
    unmount();
    expect(listening()).toEqual([]);
  });

  it('StrictMode（つないで、外して、つなぎ直す）でも、聞いているのは 1 組だけ', () => {
    render(
      <StrictMode>
        <Probe />
      </StrictMode>,
    );
    expect(listening().map((list) => list.media).sort()).toEqual([MEDIUM, WIDE].sort());
    setMatching([MEDIUM]);
    expect(shown()).toBe('medium');
  });

  it('問い合わせの口が無い環境では、縦に積む並び（落ちない）', () => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: undefined });
    render(<Probe />);
    expect(shown()).toBe('stacked');
  });
});

describe('並びが無いとき・並びを替えたとき（docs/architecture.md SU3-3 (d)）', () => {
  it('並びが無ければ（縦に積む並びを選んだ）、条件に当てはまっていても、問い合わせを作らずに、縦に積む並び', () => {
    matching = new Set([WIDE, MEDIUM, OS_WIDE]);
    render(
      <StrictMode>
        <LayoutProbe layout={undefined} />
      </StrictMode>,
    );
    expect(shown()).toBe('stacked');
    expect(lists).toEqual([]);
    expect(reads).toBe(0);
  });

  it('並びを替えると、その並びの問い合わせを作り、聞くのは、その問い合わせだけ', () => {
    matching = new Set([WIDE, MEDIUM]);
    const view = render(<LayoutProbe layout={DEBUG_LAYOUT} />);
    expect(shown()).toBe('wide');
    expect(columns()).toBe(DEBUG_LAYOUT.shapes[0]!.columns);
    expect(listening().map((list) => list.media).sort()).toEqual([MEDIUM, WIDE].sort());

    // 学習用の形は 1 つ（デバッグ用の 3 列と同じ条件）。同じ名前でも、学習用の表の形になる。
    view.rerender(<LayoutProbe layout={LEARN_LAYOUT} />);
    expect(shown()).toBe('wide');
    expect(columns()).toBe(LEARN_LAYOUT.shapes[0]!.columns);
    expect(columns()).not.toBe(DEBUG_LAYOUT.shapes[0]!.columns);
    expect(lists.map((list) => list.media)).toEqual([WIDE, MEDIUM, WIDE]);
    // 聞くのは、学習用の新しい問い合わせ（同じ条件の、デバッグ用の古い問い合わせではない）。
    expect(listening()).toHaveLength(1);
    expect(listening()[0]).toBe(lists[2]);
    expect(lists.map((list) => list.listeners.size)).toEqual([0, 0, 1]);

    view.rerender(<LayoutProbe layout={undefined} />);
    expect(shown()).toBe('stacked');
    expect(listening()).toEqual([]);
    expect(lists).toHaveLength(3);

    // OS の操作用。条件に当てはまらなければ縦に積む並び。当てはまれば、OS 用の表の形。
    view.rerender(<LayoutProbe layout={OS_LAYOUT} />);
    expect(shown()).toBe('stacked');
    expect(listening().map((list) => list.media)).toEqual([OS_WIDE]);
    expect(listening()[0]).toBe(lists[3]);
    setMatching([OS_WIDE]);
    expect(shown()).toBe('wide');
    expect(columns()).toBe(OS_LAYOUT.shapes[0]!.columns);
    expect(lists).toHaveLength(4);
  });

  it('同じ並びのまま描き直しても、問い合わせを作り直さない。替えた後の知らせは、新しい並びで受ける', () => {
    matching = new Set([MEDIUM]);
    const view = render(<LayoutProbe layout={DEBUG_LAYOUT} />);
    expect(shown()).toBe('medium');
    view.rerender(<LayoutProbe layout={DEBUG_LAYOUT} />);
    expect(lists).toHaveLength(2);

    // 学習用には 2 列の形が無いので、縦に積む並び。
    view.rerender(<LayoutProbe layout={LEARN_LAYOUT} />);
    expect(shown()).toBe('stacked');
    view.rerender(<LayoutProbe layout={LEARN_LAYOUT} />);
    expect(lists).toHaveLength(3);
    setMatching([WIDE, MEDIUM]);
    expect(shown()).toBe('wide');
    expect(columns()).toBe(LEARN_LAYOUT.shapes[0]!.columns);
    setMatching([MEDIUM]);
    expect(shown()).toBe('stacked');

    // デバッグ用に戻すと、作り直した問い合わせで、今の形（2 列）になる。
    view.rerender(<LayoutProbe layout={DEBUG_LAYOUT} />);
    expect(shown()).toBe('medium');
    expect(lists).toHaveLength(5);
    expect(listening().map((list) => list.media).sort()).toEqual([MEDIUM, WIDE].sort());
    // 聞くのは、作り直した 2 つ（学習用の、同じ条件の問い合わせではない）。
    expect(lists.map((list) => list.listeners.size)).toEqual([0, 0, 0, 1, 1]);
  });
});
