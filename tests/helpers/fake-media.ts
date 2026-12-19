import { act } from '@testing-library/react';

// ブラウザへの、CSS の条件の問い合わせ（`window.matchMedia`）を偽る。画面の並び（docs/architecture.md SU2-3）の
// テストで、画面の大きさを変えたことにするために使う。

/**
 * 1 画面の並びの、形ごとの条件（`shapeQuery` が作る文と同じ）。`WIDE_QUERY` は、デバッグ用の 3 列の形と、
 * CPU の学習用の形の条件。`MEDIUM_QUERY` は、デバッグ用の 2 列の形。`OS_QUERY` は、OS の操作用の形。
 */
export const WIDE_QUERY = '(min-width: 96rem) and (min-height: 50rem)';
export const MEDIUM_QUERY = '(min-width: 80rem) and (min-height: 50rem)';
export const OS_QUERY = '(min-width: 90rem) and (min-height: 50rem)';

class FakeQueryList {
  readonly media: string;
  readonly listeners = new Set<(event: { type: string; media: string; matches: boolean }) => void>();
  private readonly owner: FakeMedia;
  constructor(owner: FakeMedia, media: string) {
    this.owner = owner;
    this.media = media;
  }
  get matches(): boolean {
    return this.owner.matching.has(this.media);
  }
  addEventListener(_type: string, listener: (event: { type: string; media: string; matches: boolean }) => void): void {
    this.listeners.add(listener);
  }
  removeEventListener(
    _type: string,
    listener: (event: { type: string; media: string; matches: boolean }) => void,
  ): void {
    this.listeners.delete(listener);
  }
}

/** にせの問い合わせの口。`install()` で入れ、`restore()` で戻す。 */
export class FakeMedia {
  /** 今、当てはまっている条件。 */
  matching = new Set<string>();
  private readonly lists: FakeQueryList[] = [];
  private readonly original = Object.getOwnPropertyDescriptor(window, 'matchMedia');

  /** `window.matchMedia` を、にせのものにする。初めに当てはまる条件を渡せる。 */
  install(queries: readonly string[] = []): void {
    this.matching = new Set(queries);
    this.lists.length = 0;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (media: string) => {
        const list = new FakeQueryList(this, media);
        this.lists.push(list);
        return list;
      },
    });
  }

  /**
   * 当てはまる条件を変えて、答えの変わった問い合わせを聞いているものに知らせる（画面の大きさが変わった）。
   * ブラウザと同じく、答えの変わらない問い合わせ（エディタが聞いている、印刷の条件など）には、知らせない。
   */
  set(queries: readonly string[]): void {
    act(() => {
      const before = this.matching;
      this.matching = new Set(queries);
      for (const list of this.lists) {
        if (before.has(list.media) === this.matching.has(list.media)) {
          continue;
        }
        for (const listener of [...list.listeners]) {
          listener({ type: 'change', media: list.media, matches: list.matches });
        }
      }
    });
  }

  restore(): void {
    if (this.original === undefined) {
      Reflect.deleteProperty(window, 'matchMedia');
    } else {
      Object.defineProperty(window, 'matchMedia', this.original);
    }
  }
}
