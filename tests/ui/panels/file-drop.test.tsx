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

  /** 数の添え字だけが `value` を返す、`length` の並び（大きな並びを、作らずに表す）。ほかのキーは無い。 */
  function filled(length: number, value: unknown): object {
    return new Proxy(
      { length },
      {
        get: (target, key) =>
          key === 'length' ? target.length : typeof key === 'string' && /^\d+$/.test(key) ? value : undefined,
      },
    );
  }

  /**
   * 読めない・形の合わない並び（4 回目の再レビューの Minor-1・Minor-2）。どれも合成の出来事だけ。`element` は、
   * 読めてしまったら結果が変わる要素（ほかの見方を外しても、この見方を外したことが分かる。5 回目の再レビューの
   * Minor-4）。
   */
  const brokenLists = (element: unknown): readonly (readonly [string, () => unknown])[] => [
    [
      'length の読み取りが例外を投げる',
      () => ({
        get length(): number {
          throw new Error('unreadable length');
        },
      }),
    ],
    // 要素は element（読めてしまったら結果が変わる。6 回目の再レビューの Minor-2）。
    ['反復子だけで length が無い', () => new Set([element])],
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
    ['length が整数でない', () => ({ length: 1.5, 0: element, 1: element })],
    ['length が数でない', () => ({ length: '1', 0: element })],
  ];

  // 種類の要素は text/plain（読めてしまったら、文字だけを運ぶものとして枠を残す）。
  it.each([
    ...brokenLists('text/plain'),
    ['要素に文字でないもの', () => ['text/plain', 1]],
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

  // ファイルの要素は形の合うもの（読めてしまったら、そのファイルを渡す）。
  it.each([
    ...brokenLists(file('a.ihx')),
    ['要素が null', () => [null]],
    ['一部が形の合わないもの', () => [file('a.ihx'), 'b.ihx']],
    ['text の無いもの', () => [{ name: 'a.ihx', size: 1 }]],
    ['text が関数でない', () => [{ ...file('a.ihx'), text: 'text' }]],
    ['name の無いもの', () => [{ size: 1, text: file('a.ihx').text }]],
    ['name が文字でない', () => [{ ...file('a.ihx'), name: 1 }]],
    ['size の無いもの', () => [{ name: 'a.ihx', text: file('a.ihx').text }]],
    ['size が数でない', () => [{ ...file('a.ihx'), size: '1' }]],
    // 大きさはバイトの数だけ（5 回目の再レビューの Minor-2）。
    ['size が NaN', () => [{ ...file('a.ihx'), size: Number.NaN }]],
    ['size が負', () => [{ ...file('a.ihx'), size: -1 }]],
    ['size が小数', () => [{ ...file('a.ihx'), size: 0.5 }]],
    ['size が無限', () => [{ ...file('a.ihx'), size: Number.POSITIVE_INFINITY }]],
    ['size が安全な整数を越える', () => [{ ...file('a.ihx'), size: 2 ** 53 }]],
    [
      'size の読み取りが例外を投げる',
      () => [
        file('a.ihx'),
        {
          name: 'b.ihx',
          get size(): number {
            throw new Error('unreadable size');
          },
          text: file('b.ihx').text,
        },
      ],
    ],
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

  it.each([
    ['整数でない', 1.5],
    ['数の文字', '1'],
    ['上限を 1 つ越える', 0x10001],
  ] as const)('length が %s なら、要素を 1 つも読まない', (_label, length) => {
    const h = harness();
    let reads = 0;
    const files = new Proxy(
      { length },
      {
        get: (target, key) => {
          if (typeof key === 'string' && /^\d+$/.test(key)) {
            reads += 1;
            return file('a.ihx');
          }
          return Reflect.get(target, key) as unknown;
        },
      },
    );
    send(h.inner, 'drop', { types: FILES, files });
    expect(reads).toBe(0);
    expect(h.drops).toEqual([[]]);
  });

  it('大きさ 0 と、安全な整数の最大の大きさは、ファイルの形として受ける（大きすぎるかは、読み込みの側が見る）', () => {
    const h = harness();
    send(h.inner, 'drop', {
      types: FILES,
      files: [
        { ...file('empty.ihx'), size: 0 },
        { ...file('huge.ihx'), size: Number.MAX_SAFE_INTEGER },
      ],
    });
    expect(h.drops).toEqual([['empty.ihx', 'huge.ihx']]);
  });

  /** 読むと例外になる getter（合成の出来事）。 */
  function throwing(name: string): () => never {
    return () => {
      throw new Error(`unreadable ${name}`);
    };
  }

  it('types を読むと例外になる dragleave も、種類の読めないものとして数える（5 回目の再レビューの Minor-1）', () => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    const transfer = Object.defineProperty({ files: [] }, 'types', { get: throwing('types') });
    expect(() => send(h.inner, 'dragleave', transfer)).not.toThrow();
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual([]);
  });

  it('dataTransfer を読むと例外になる出来事は、運んでいるものの無い出来事として扱う（5 回目の再レビューの Minor-1）', () => {
    const h = harness();
    const unreadable = (type: string): Event => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { get: throwing('dataTransfer') });
      h.inner.dispatchEvent(event);
      return event;
    };
    // 運んでいない間は、どれも中の要素へ伝え、既定の動きも止めない。
    expect(unreadable('dragenter').defaultPrevented).toBe(false);
    expect(unreadable('drop').defaultPrevented).toBe(false);
    expect(h.reached).toEqual(['dragenter', 'drop']);
    // 運んでいる途中の dragleave は、数える（枠を残さない）。
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    unreadable('dragleave');
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual(['dragenter', 'drop']);
    expect(h.drops).toEqual([]);
  });

  it('files を読むと例外になる drop は、0 個のファイルとして渡す（5 回目の再レビューの Minor-1）', () => {
    const h = harness();
    h.inner.dispatchEvent(dragEvent('dragenter', FILES));
    const drop = send(h.inner, 'drop', Object.defineProperty({ types: FILES }, 'files', { get: throwing('files') }));
    expect(drop.defaultPrevented).toBe(true);
    expect(h.drops).toEqual([[]]);
    expect(h.dragging).toEqual([true, false]);
    expect(h.reached).toEqual([]);
  });

  it('dropEffect に書けない（凍結した）dragover も、例外にせず、落とせる場所にする', () => {
    const h = harness();
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      errors.push(event.error);
    };
    window.addEventListener('error', onError);
    try {
      const over = send(h.inner, 'dragover', Object.freeze({ types: FILES, files: [], dropEffect: 'none' }));
      expect(over.defaultPrevented).toBe(true);
      expect(h.reached).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  /** 落とされたファイルそのものを受ける（名前でなく）。 */
  function dropFiles(files: unknown): readonly HexFile[] {
    const outer = document.createElement('div');
    const received: (readonly HexFile[])[] = [];
    const stop = listenForFileDrop(outer, { onDraggingChange: () => undefined, onDrop: (value) => received.push(value) });
    try {
      send(outer, 'drop', { types: FILES, files });
    } finally {
      stop();
    }
    expect(received).toHaveLength(1);
    return received[0] ?? [];
  }

  it('名前と大きさは、確かめたときに 1 回だけ読み、その値を渡す（6 回目の再レビューの Minor-1）', () => {
    const reads = { name: 0, size: 0 };
    const file = {
      get name(): string {
        reads.name += 1;
        if (reads.name > 1) {
          throw new Error('second read');
        }
        return 'a.hex';
      },
      get size(): number {
        reads.size += 1;
        if (reads.size > 1) {
          throw new Error('second read');
        }
        return 1;
      },
      text: () => Promise.resolve(':00000001FF'),
    };
    const [received] = dropFiles([file]);
    expect(received?.name).toBe('a.hex');
    expect(received?.size).toBe(1);
    expect(reads).toEqual({ name: 1, size: 1 });
  });

  it('text は、元のファイルを this にして呼ぶ（File の text は Blob の上でだけ動く）', async () => {
    class PrototypeFile {
      readonly #text = ':00000001FF';
      get name(): string {
        return 'a.ihx';
      }
      get size(): number {
        return this.#text.length;
      }
      text(): Promise<string> {
        return Promise.resolve(this.#text);
      }
    }
    const [received] = dropFiles(Object.freeze({ length: 1, 0: new PrototypeFile() }));
    expect(received?.name).toBe('a.ihx');
    expect(received?.size).toBe(11);
    await expect(received?.text()).resolves.toBe(':00000001FF');
  });

  it('text も、確かめたときに 1 回だけ読み、その関数を元のファイルの上で呼ぶ（7 回目の再レビューの Minor-1）', async () => {
    const called: string[] = [];
    let reads = 0;
    const file = {
      name: 'once.ihx',
      size: 11,
      get text(): () => Promise<string> {
        reads += 1;
        if (reads > 1) {
          throw new Error('second read');
        }
        return function (this: unknown): Promise<string> {
          called.push(this === file ? 'first on file' : 'first elsewhere');
          return Promise.resolve(':00000001FF');
        };
      },
    };
    const [received] = dropFiles([file]);
    expect(reads).toBe(1);
    expect(called).toEqual([]);
    await expect(received?.text()).resolves.toBe(':00000001FF');
    expect(reads).toBe(1);
    expect(called).toEqual(['first on file']);
  });

  it('落とした後で元のファイルの text を差し替えても、確かめたときの関数を呼ぶ', async () => {
    class ReplaceableFile {
      readonly name = 'replace.ihx';
      readonly size = 11;
      readonly #text = ':00000001FF';
      text(): Promise<string> {
        return Promise.resolve(this.#text);
      }
    }
    const file = new ReplaceableFile();
    const [received] = dropFiles([file]);
    Object.defineProperty(file, 'text', { configurable: true, value: () => Promise.resolve(':0100000042BD') });
    await expect(file.text()).resolves.toBe(':0100000042BD');
    await expect(received?.text()).resolves.toBe(':00000001FF');
  });

  it('本物の File も、名前・大きさ・中身を読める', async () => {
    const [received] = dropFiles([new File([':00000001FF\n'], 'real.ihx')]);
    expect(received?.name).toBe('real.ihx');
    expect(received?.size).toBe(12);
    await expect(received?.text()).resolves.toBe(':00000001FF\n');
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

  describe('使い方の案内を開いているあいだ（docs/architecture.md HL-3 (g)）', () => {
    /** ページの中に、開いたダイアログを足す。 */
    function withDialog(): Harness & { readonly dialog: HTMLDialogElement; readonly text: Text; readonly heard: string[] } {
      const h = harness();
      const dialog = document.createElement('dialog');
      const box = document.createElement('p');
      const text = document.createTextNode('text');
      box.append(text);
      dialog.append(box);
      h.inner.parentElement?.append(dialog);
      dialog.showModal();
      const heard: string[] = [];
      for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
        dialog.addEventListener(type, () => heard.push(type));
      }
      return { ...h, dialog, text, heard };
    }

    /** 出来事を送る先: 背景（ダイアログの要素そのもの）、中の要素、中の文字の節。 */
    const targets = [
      ['背景', (h: ReturnType<typeof withDialog>) => h.dialog],
      ['中の要素', (h: ReturnType<typeof withDialog>) => h.dialog.firstElementChild!],
      ['中の文字', (h: ReturnType<typeof withDialog>) => h.text],
    ] as const;

    it.each(targets)('%s に来たファイルは、受けない（ブラウザがファイルを開くのは止め、落とせないと見せる）', (_label, pick) => {
      const h = withDialog();
      const target = pick(h);
      const enter = dragEvent('dragenter', FILES);
      const over = dragEvent('dragover', FILES);
      over.dataTransfer.dropEffect = 'copy';
      const leave = dragEvent('dragleave', FILES);
      const drop = dragEvent('drop', FILES, [file('a.ihx')]);
      for (const event of [enter, over, leave, drop]) {
        target.dispatchEvent(event);
      }
      expect([enter, over, drop].map((event) => event.defaultPrevented)).toEqual([true, true, true]);
      expect(over.dataTransfer.dropEffect).toBe('none');
      expect(h.dragging).toEqual([]);
      expect(h.drops).toEqual([]);
      // 案内の中の要素へも伝えない（数えていないあいだの dragleave だけは、案内の外と同じく、そのまま通す）。
      expect(h.heard).toEqual(['dragleave']);
    });

    it('閉じれば、今までどおり受ける（案内の中の出入りを、数に残さない）', () => {
      const h = withDialog();
      h.dialog.dispatchEvent(dragEvent('dragenter', FILES));
      h.dialog.close();
      h.inner.dispatchEvent(dragEvent('dragenter', FILES));
      expect(h.dragging).toEqual([true]);
      h.inner.dispatchEvent(dragEvent('dragleave', FILES));
      expect(h.dragging).toEqual([true, false]);
      h.inner.dispatchEvent(dragEvent('drop', FILES, [file('a.ihx')]));
      expect(h.drops).toEqual([['a.ihx']]);
    });

    it('運んでいる途中で案内が開いていても、枠を残さない', () => {
      const h = withDialog();
      // 案内の外で始まったもの（開く前に入った）。案内の中の出入りでは減らさず、落とすと消す。
      h.inner.dispatchEvent(dragEvent('dragenter', FILES));
      h.dialog.dispatchEvent(dragEvent('dragenter', FILES));
      h.dialog.dispatchEvent(dragEvent('dragleave', FILES));
      expect(h.dragging).toEqual([true]);
      h.dialog.dispatchEvent(dragEvent('drop', FILES, [file('a.ihx')]));
      expect(h.dragging).toEqual([true, false]);
      expect(h.drops).toEqual([]);
    });

    it('文字を運んでいるときは、案内の中でも、何もしない', () => {
      const h = withDialog();
      const over = dragEvent('dragover', ['text/plain']);
      h.dialog.dispatchEvent(over);
      expect(over.defaultPrevented).toBe(false);
    });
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
