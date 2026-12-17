import { afterEach, describe, expect, it } from 'vitest';
import { listenForFileDrop } from '../../../src/ui/browser-file';
import type { HexFile } from '../../../src/ui/browser-file';

// ページに落とされたファイルを受ける層（src/ui/browser-file.ts。docs/architecture.md S2c1-5 (b)）。
// 外の要素（ページでは window）で受け、中の要素（エディタなど）に向けて出来事を出す。
// ドラッグの出来事は、運んでいるものを後から付ける（happy-dom の出来事には、運んでいるものが無い）。

function file(name: string): HexFile {
  return { name, size: 1, text: () => Promise.resolve('') };
}

interface FakeTransfer {
  readonly types: readonly string[];
  readonly files: readonly HexFile[];
  dropEffect: string;
}

type DragLike = Event & { readonly dataTransfer: FakeTransfer };

function dragEvent(type: string, types: readonly string[], files: readonly HexFile[] = []): DragLike {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types, files, dropEffect: 'none' } });
  return event as DragLike;
}

interface Harness {
  readonly inner: HTMLElement;
  readonly dragging: boolean[];
  readonly drops: (readonly string[])[];
  /** 中の要素に届いた出来事の種類。 */
  readonly reached: string[];
  stop(): void;
}

const hosts: HTMLElement[] = [];
afterEach(() => {
  for (const host of hosts.splice(0)) {
    host.remove();
  }
});

function harness(): Harness {
  const outer = document.createElement('div');
  const inner = document.createElement('div');
  outer.append(inner);
  document.body.append(outer);
  hosts.push(outer);
  const dragging: boolean[] = [];
  const drops: (readonly string[])[] = [];
  const reached: string[] = [];
  const stop = listenForFileDrop(outer, {
    onDraggingChange: (value) => dragging.push(value),
    onDrop: (files) => drops.push(files.map(({ name }) => name)),
  });
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    inner.addEventListener(type, () => reached.push(type));
  }
  return { inner, dragging, drops, reached, stop };
}

const FILES = ['Files'];

describe('listenForFileDrop', () => {
  it('ファイルを運び込むと案内を出し、出ていくと消す。中の要素の出入りでは消さず、中の要素へは伝えない', () => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    h.inner.dispatchEvent(dragEvent('dragleave', FILES));
    expect(h.dragging).toEqual([true]);
    h.inner.dispatchEvent(dragEvent('dragleave', FILES));
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual([]);
    // 余った dragleave では、何もしない（中の要素へも、そのまま伝わる）。
    h.inner.dispatchEvent(dragEvent('dragleave', FILES));
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual(['dragleave']);
  });

  it('運んでいる途中の dragleave は、運んでいるものの種類が読めなくても数える（枠を残さない。S2c1-12 の m-3）', () => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    h.inner.dispatchEvent(dragEvent('dragleave', []));
    expect(h.dragging).toEqual([true]);
    h.inner.dispatchEvent(new Event('dragleave', { bubbles: true, cancelable: true }));
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual([]);
  });

  it('運んでいる途中でも、種類が読めてファイルの無い dragleave は数えず、中の要素へ伝える（S2c1-12 の再レビュー）', () => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    h.inner.dispatchEvent(dragEvent('dragleave', ['text/plain']));
    expect(h.dragging).toEqual([true]);
    expect(h.reached).toEqual(['dragleave']);
    // ファイルと文字の両方を運んでいるものは、ファイルとして数える。
    h.inner.dispatchEvent(dragEvent('dragleave', ['text/plain', 'Files']));
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual(['dragleave']);
  });

  it.each([
    ['types の無いもの', { files: [] }],
    ['types が null のもの', { types: null, files: [] }],
    // 文字列を 1 文字ずつに分けて、文字だけを運ぶものと取り違えない（3 回目の再レビューの Minor-2）。
    ['types が文字列 Files のもの', { types: 'Files', files: [] }],
    ['types が文字列 text/plain のもの', { types: 'text/plain', files: [] }],
  ])('運んでいるものが %s でも、例外にせず、種類の読めないものとして数える（2 回目の再レビューの Minor-3）', (_label, transfer) => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    const leave = new Event('dragleave', { bubbles: true, cancelable: true });
    Object.defineProperty(leave, 'dataTransfer', { value: transfer });
    h.inner.dispatchEvent(leave);
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual([]);
    // dragenter・dragover・drop でも、ファイルを運んでいないものとして、何もしない。
    for (const type of ['dragenter', 'dragover', 'drop']) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: transfer });
      h.inner.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(h.dragging).toEqual([true, false]);
    expect(h.drops).toEqual([]);
  });

  it.each([
    ['files の無いもの', { types: ['Files'] }],
    ['files が null のもの', { types: ['Files'], files: null }],
    ['files が文字列のもの', { types: ['Files'], files: 'a.ihx' }],
  ])('ファイルを運ぶ印があって、%s を落としても、例外にせず、0 個のファイルとして渡す（3 回目の再レビューの Minor-1）', (_label, transfer) => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: transfer });
    h.inner.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(h.drops).toEqual([[]]);
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual([]);
  });

  /** 送るだけの出来事（運んでいるものは `transfer` のまま）。 */
  function send(target: HTMLElement, type: string, transfer: unknown): Event {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: transfer });
    target.dispatchEvent(event);
    return event;
  }

  /** どの添え字も `value` を返す、`length` の並び（大きな並びを、作らずに表す）。 */
  function filled(length: number, value: unknown): object {
    return new Proxy({ length }, { get: (target, key) => (key === 'length' ? target.length : value) });
  }

  // 読めない・形の合わない並び（4 回目の再レビューの Minor-1・Minor-2）。どれも合成の出来事だけ。
  const BROKEN_LISTS: readonly (readonly [string, () => unknown])[] = [
    [
      'length の読み取りが例外を投げる',
      () => ({
        get length(): number {
          throw new Error('unreadable length');
        },
      }),
    ],
    ['反復子だけで length が無い', () => new Set(['Files'])],
    [
      '要素の読み取りが例外を投げる',
      () =>
        new Proxy(
          { length: 1 },
          {
            get: (target, key) => {
              if (key === '0') {
                throw new Error('unreadable element');
              }
              return Reflect.get(target, key) as unknown;
            },
          },
        ),
    ],
    ['length は 1 で、要素が無い', () => ({ length: 1 })],
    ['length が 2^32', () => ({ length: 0x100000000 })],
    ['length が整数でない', () => ({ length: 1.5, 0: 'Files' })],
    ['length が数でない', () => ({ length: '1', 0: 'Files' })],
  ];

  it.each([
    ...BROKEN_LISTS,
    ['要素に文字でないもの', () => ['Files', 1]],
    ['要素が null', () => [null]],
    // 上限（65,536）を 1 つ越える。上限が無いと、文字だけを運ぶものとして枠を残す。
    ['上限を越える長さ（どの要素も text/plain）', () => filled(0x10001, 'text/plain')],
  ] as const)('types が %s なら、例外にせず、種類の読めないものとして数える', (_label, make) => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    expect(() => send(h.inner, 'dragleave', { types: make(), files: [] })).not.toThrow();
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual([]);
    // 次のドラッグも、いつもどおり。
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    h.inner.dispatchEvent(dragEvent('dragleave', FILES));
    expect(h.dragging).toEqual([true, false, true, false]);
  });

  it.each([
    ...BROKEN_LISTS,
    ['要素が null', () => [null]],
    ['一部が形の合わないもの', () => [file('a.ihx'), 'b.ihx']],
    ['text の無いもの', () => [{ name: 'a.ihx', size: 1 }]],
    ['上限を越える長さ', () => filled(0x10001, file('a.ihx'))],
  ] as const)('落としたファイルが %s なら、例外にせず、0 個のファイルとして渡す', (_label, make) => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    const drop = send(h.inner, 'drop', { types: FILES, files: make() });
    expect(drop.defaultPrevented).toBe(true);
    expect(h.drops).toEqual([[]]);
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual([]);
  });

  it('配列でない並び（length と添え字。FileList・DOMStringList の形）も、そのまま読む', () => {
    const h = harness();
    const types = Object.freeze({ length: 2, 0: 'text/plain', 1: 'Files' });
    const enter = send(h.inner, 'dragenter', { types });
    expect(enter.defaultPrevented).toBe(true);
    expect(h.dragging).toEqual([true]);
    const drop = send(h.inner, 'drop', { types, files: Object.freeze({ length: 2, 0: file('a.ihx'), 1: file('b.hex') }) });
    expect(drop.defaultPrevented).toBe(true);
    expect(h.drops).toEqual([['a.ihx', 'b.hex']]);
    // 上限ちょうどの長さは読む（どの要素も text/plain なので、文字だけを運ぶものとして数えない）。
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    send(h.inner, 'dragleave', { types: filled(0x10000, 'text/plain') });
    expect(h.dragging).toEqual([true, false, true]);
    expect(h.reached).toEqual(['dragleave']);
  });

  it('dragover で既定の動きを止め（落とせる場所にする）、写す印にし、中の要素へは伝えない', () => {
    const h = harness();
    const over = dragEvent('dragover', ['text/plain', 'Files']);
    h.inner.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    expect(over.dataTransfer.dropEffect).toBe('copy');
    expect(h.reached).toEqual([]);
  });

  it('落とすと、ファイルを渡し、案内を消し、既定の動きと中の要素への伝わりを止める', () => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    const drop = dragEvent('drop', FILES, [file('a.ihx'), file('b.hex')]);
    h.inner.dispatchEvent(drop);
    expect(h.drops).toEqual([['a.ihx', 'b.hex']]);
    expect(h.dragging).toEqual([true, false]);
    expect(drop.defaultPrevented).toBe(true);
    expect(h.reached).toEqual([]);
    // 落とした後は、数え直す。
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    expect(h.dragging).toEqual([true, false, true]);
  });

  it('ファイルの無いもの（文字など）を運んでいるときは、何もしない（エディタへの文字のドロップは今までどおり）', () => {
    const h = harness();
    const events = ['dragenter', 'dragover', 'dragleave', 'drop'].map((type) => dragEvent(type, ['text/plain']));
    for (const event of events) {
      h.inner.dispatchEvent(event);
    }
    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false, false]);
    expect(h.dragging).toEqual([]);
    expect(h.drops).toEqual([]);
    expect(h.reached).toEqual(['dragenter', 'dragover', 'dragleave', 'drop']);
  });

  it('運んでいるものの無い出来事も、何もしない', () => {
    const h = harness();
    const event = new Event('drop', { bubbles: true, cancelable: true });
    h.inner.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(h.drops).toEqual([]);
    expect(h.reached).toEqual(['drop']);
  });

  it('やめると、受けない', () => {
    const h = harness();
    h.stop();
    const drop = dragEvent('drop', FILES, [file('a.ihx')]);
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    h.inner.dispatchEvent(drop);
    expect(h.dragging).toEqual([]);
    expect(h.drops).toEqual([]);
    expect(drop.defaultPrevented).toBe(false);
    expect(h.reached).toEqual(['dragenter', 'drop']);
  });
});
