import { act, cleanup, render } from '@testing-library/react';
import { Profiler, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLayoutShape } from '../../../src/ui/hooks/use-layout-shape';
import { DEBUG_LAYOUT } from '../../../src/ui/model/layout';

// 今の画面の大きさで使う、並びの形（docs/architecture.md SU2-3 (g)）。ブラウザへの問い合わせ（matchMedia）を偽る。

const WIDE = '(min-width: 96rem) and (min-height: 50rem)';
const MEDIUM = '(min-width: 80rem) and (min-height: 50rem)';

class FakeQueryList {
  readonly media: string;
  readonly listeners = new Set<() => void>();
  constructor(media: string) {
    this.media = media;
  }
  get matches(): boolean {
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
