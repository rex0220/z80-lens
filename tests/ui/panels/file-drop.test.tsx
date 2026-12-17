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
