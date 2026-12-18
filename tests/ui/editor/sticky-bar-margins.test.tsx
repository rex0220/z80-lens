import { cursorPageDown, cursorPageUp, standardKeymap } from '@codemirror/commands';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAGE_MOVE_KEYS, revealEditorTop, stickyBarMargins } from '../../../src/ui/editor/covered-margins';
import { createHexViewerView } from '../../../src/ui/editor/hex-viewer-view';
import { createSourceEditorView } from '../../../src/ui/editor/source-editor-view';

// 画面の上に残る帯（操作の帯）と、CodeMirror の「見えている範囲」（docs/architecture.md SU1-8）。
// ソースのエディタと HEX の表示の両方で、帯の下の端を、画面の座標で CodeMirror に伝える。
//
// happy-dom は配置を計算しないので、枠の位置を偽り、CodeMirror が余白を使うときの決まり
// （@codemirror/view の getCoveredMargins と clipMargins）を、ここでなぞって、見えている範囲の上の端を出す。
// 渡した数だけを見ると、「画面の外へ出たぶんまで足してしまう」誤りを見逃す（Codex のレビューの指摘）。
// 行が実際に帯の下から出てくることは、実際のブラウザで見る。

type Kind = 'source' | 'hex';
const KINDS: readonly Kind[] = ['source', 'hex'];

interface Controller {
  readonly view: EditorView;
  destroy(): void;
}

const created: { controller: Controller; host: HTMLElement }[] = [];

const FRAME_HEIGHT = 528;
const PROPERTY = 'scroll-padding-top';

function create(kind: Kind): EditorView {
  const host = document.createElement('div');
  document.body.appendChild(host);
  let controller: Controller;
  if (kind === 'hex') {
    controller = createHexViewerView(host, ':0100000000FF\n:00000001FF', 'テスト用の HEX の表示');
  } else {
    const editor = createSourceEditorView(
      host,
      { onChange: () => undefined, onToggleBreakpoint: () => undefined, onAssemble: () => undefined },
      { label: 'テスト用のエディタ' },
    );
    editor.setSource('NOP\nNOP\nHALT');
    controller = editor;
  }
  created.push({ controller, host });
  return controller.view;
}

/** エディタの枠（スクロールの枠も同じ位置）を、画面の `top` から `FRAME_HEIGHT` の高さに偽る。 */
function setFrame(view: EditorView, top: number): void {
  const bounds = {
    x: 0,
    y: top,
    top,
    left: 0,
    right: 800,
    bottom: top + FRAME_HEIGHT,
    width: 800,
    height: FRAME_HEIGHT,
    toJSON: () => ({}),
  };
  vi.spyOn(view.dom, 'getBoundingClientRect').mockReturnValue(bounds);
  vi.spyOn(view.scrollDOM, 'getBoundingClientRect').mockReturnValue(bounds);
}

function setPadding(value: string | undefined): void {
  const { style } = document.documentElement;
  if (value === undefined) {
    style.removeProperty(PROPERTY);
  } else {
    style.setProperty(PROPERTY, value);
  }
}

/**
 * CodeMirror が、エディタのスクロールの枠について「見えている」と数える範囲の、上の端（画面の座標）。
 *
 * - 前からの口（`scrollMargins`。非推奨）の値は、画面の中に切り詰めた枠の上の端からの距離として足される
 * - 新しい口（`coveredMargins`）の値は、画面の座標そのもの
 */
function visibleTop(view: EditorView): number {
  const frameTop = view.scrollDOM.getBoundingClientRect().top;
  const clipped = Math.max(0, frameTop);
  let top = frameTop;
  for (const provider of view.state.facet(EditorView.scrollMargins)) {
    const margin = provider(view);
    if (margin?.top !== undefined) {
      top = Math.max(top, clipped + margin.top);
    }
  }
  for (const provider of view.state.facet(EditorView.coveredMargins)) {
    const margin = provider(view);
    if (margin?.top !== undefined) {
      top = Math.max(top, margin.top);
    }
  }
  return top;
}

/**
 * 上の端について伝えられたもの（`coveredMargins`）。CodeMirror 自身も、同じ口で、行番号の列のぶん（左）を
 * 伝えるので、上の端を持つものだけを集める。
 */
function topMargins(view: EditorView): { top?: number; elt: Element }[] {
  return view.state
    .facet(EditorView.coveredMargins)
    .map((provider) => provider(view))
    .filter((margin) => margin !== null && margin.top !== undefined) as { top?: number; elt: Element }[];
}

afterEach(() => {
  for (const { controller, host } of created.splice(0)) {
    controller.destroy();
    host.remove();
  }
  vi.restoreAllMocks();
  document.documentElement.style.removeProperty(PROPERTY);
});

describe.each(KINDS)('画面の上に残る帯と、CodeMirror の見えている範囲（%s）', (kind) => {
  it.each([
    // [帯の高さ, 枠の上の端, 見えている範囲の上の端]
    [94, 444, 444], // 枠は、帯より下にある（何も変わらない）。
    [94, 94.5, 94.5],
    [94, 94, 94],
    [94, 93, 94],
    [94, 50, 94],
    [94, 0, 94],
    [94, -0.5, 94],
    [94, -100, 94], // 枠の上が画面の外へ出ていても、帯の下の端より下へは行かない。
    [94, -250, 94],
    [94, -433, 94],
    [173, 100, 173],
    [173, -100, 173],
  ])('帯 %d・枠の上の端 %d → 見えている範囲は %d から', (overlay, frameTop, expected) => {
    const view = create(kind);
    setPadding(`${overlay}px`);
    setFrame(view, frameTop);
    expect(visibleTop(view)).toBe(expected);
  });

  it('画面の外へ出たぶんを、帯の高さに重ねて足さない（帯の下に見えている所は、見えていると数える）', () => {
    const view = create(kind);
    setPadding('94px');
    setFrame(view, -250);
    const bottom = view.scrollDOM.getBoundingClientRect().bottom;
    // 枠の下の端は 278。94〜278 の 184px が見えている。
    expect(bottom).toBe(278);
    expect(bottom - visibleTop(view)).toBe(184);
  });

  it('渡すのは、帯の下の端（画面の座標）と、エディタの要素。枠の位置では変わらない', () => {
    const view = create(kind);
    setPadding('94px');
    for (const frameTop of [444, 0, -250]) {
      setFrame(view, frameTop);
      expect(topMargins(view)).toEqual([{ top: 94, elt: view.dom }]);
    }
  });

  it('前からの口（非推奨。ページ単位のカーソルの移動の量にも使われる）には、何も渡さない', () => {
    const view = create(kind);
    setPadding('94px');
    setFrame(view, -250);
    expect(view.state.facet(EditorView.scrollMargins)).toEqual([]);
  });

  it.each([undefined, '0px', 'auto'])('ページにスクロールの余白が無い（%s）なら、何も伝えない', (padding) => {
    const view = create(kind);
    setPadding(padding);
    setFrame(view, -100);
    expect(topMargins(view)).toEqual([]);
    expect(visibleTop(view)).toBe(-100);
  });

  it('帯の高さが変わると、次に読んだときに、その値になる。余白を消すと、元に戻る', () => {
    const view = create(kind);
    setFrame(view, 20);
    setPadding('94px');
    expect(visibleTop(view)).toBe(94);
    setPadding('143px');
    expect(visibleTop(view)).toBe(143);
    setPadding('60px');
    expect(visibleTop(view)).toBe(60);
    setPadding(undefined);
    expect(visibleTop(view)).toBe(20);
  });
});

describe('HEX の表示', () => {
  it('中身を入れ替えた後（状態を作り直した後）も、余白を伝える', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const controller = createHexViewerView(host, ':00000001FF', 'テスト用の HEX の表示');
    created.push({ controller, host });
    controller.setText(':0100000000FF\n:00000001FF');
    setPadding('94px');
    setFrame(controller.view, -10);
    expect(visibleTop(controller.view)).toBe(94);
  });
});

// ページ単位のカーソルの移動（PageUp・PageDown など）は、カーソルを、枠の上の端から同じ距離に保とうとする。
// そのとき CodeMirror は、枠の上の端を「覆われていない」ものとして数えるので、枠の上が帯の下に入って
// いると、覆われたぶんだけ下にずれて、カーソルが枠の外に出る（実際のブラウザで見つけた）。
// 先にページを動かして、枠の上の端を帯のすぐ下に出す。
function press(view: EditorView, key: string, init: KeyboardEventInit = {}): boolean {
  return runScopeHandlers(view, new KeyboardEvent('keydown', { key, ...init }), 'editor');
}

function spyScrollBy(): ReturnType<typeof vi.fn> {
  const spy = vi.fn();
  vi.spyOn(window, 'scrollBy').mockImplementation(spy);
  return spy;
}

describe.each(KINDS)('ページ単位のカーソルの移動の前に、枠の上の端を出す（%s）', (kind) => {
  it.each(['PageUp', 'PageDown'])('枠の上が帯の下に入っていたら、%s で、入っているぶんだけページを戻す', (key) => {
    const view = create(kind);
    setPadding('94px');
    setFrame(view, -250);
    const scrollBy = spyScrollBy();
    press(view, key);
    expect(scrollBy.mock.calls).toEqual([[{ top: -344, behavior: 'instant' }]]);
  });

  it.each([
    [93, -1],
    [0, -94],
    [-600, -694],
  ])('枠の上の端が %d px なら、%d px 動かす', (frameTop, expected) => {
    const view = create(kind);
    setPadding('94px');
    setFrame(view, frameTop);
    const scrollBy = spyScrollBy();
    press(view, 'PageDown');
    expect(scrollBy.mock.calls).toEqual([[{ top: expected, behavior: 'instant' }]]);
  });

  it.each([94, 95, 444])('枠の上の端が帯の下の端より下（%d px）なら、ページを動かさない', (frameTop) => {
    const view = create(kind);
    setPadding('94px');
    setFrame(view, frameTop);
    const scrollBy = spyScrollBy();
    press(view, 'PageDown');
    press(view, 'PageUp');
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it.each([undefined, '0px', 'auto'])('ページにスクロールの余白が無い（%s）なら、ページを動かさない', (padding) => {
    const view = create(kind);
    setPadding(padding);
    setFrame(view, -250);
    const scrollBy = spyScrollBy();
    press(view, 'PageDown');
    press(view, 'PageUp');
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('Shift を押した版（選択を伸ばす）と、ほかのキーでは、ページを動かさない', () => {
    const view = create(kind);
    setPadding('94px');
    setFrame(view, -250);
    const scrollBy = spyScrollBy();
    press(view, 'PageDown', { shiftKey: true });
    press(view, 'PageUp', { shiftKey: true });
    press(view, 'ArrowDown');
    press(view, 'ArrowUp');
    press(view, 'End');
    expect(scrollBy).not.toHaveBeenCalled();
  });
});

describe('ページ単位のカーソルの移動の前に、枠の上の端を出す（しくみ）', () => {
  it('ページを動かした後で、同じキーの元の動きが走る（キーを取ってしまわない）', () => {
    const order: string[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const view = new EditorView({
      parent: host,
      doc: 'NOP',
      extensions: [
        // 元の動きの代わりに置く、後ろの順位のキー。
        keymap.of([
          {
            key: 'PageDown',
            run: () => {
              order.push('元の動き');
              return true;
            },
          },
        ]),
        stickyBarMargins,
      ],
    });
    created.push({ controller: { view, destroy: () => view.destroy() }, host });
    setPadding('94px');
    setFrame(view, -250);
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {
      order.push('ページを動かす');
    });
    expect(press(view, 'PageDown')).toBe(true);
    expect(order).toEqual(['ページを動かす', '元の動き']);
  });

  it('枠の上を出す動きは、いつも「扱っていない」を返す', () => {
    const view = create('source');
    spyScrollBy();
    for (const [padding, frameTop] of [
      ['94px', -250],
      ['94px', 444],
      [undefined, -250],
    ] as const) {
      setPadding(padding);
      setFrame(view, frameTop);
      expect(revealEditorTop(view)).toBe(false);
    }
  });

  it('CodeMirror の標準のキーのうち、ページ単位でカーソルを動かすものを、すべて拾う', () => {
    const standard = standardKeymap
      .filter((binding) => binding.run === cursorPageUp || binding.run === cursorPageDown)
      .map((binding) => (binding.mac === undefined ? `key:${String(binding.key)}` : `mac:${binding.mac}`))
      .sort();
    const ours = PAGE_MOVE_KEYS.map((binding) =>
      binding.mac === undefined ? `key:${String(binding.key)}` : `mac:${binding.mac}`,
    ).sort();
    expect(standard).toEqual(['key:PageDown', 'key:PageUp', 'mac:Ctrl-ArrowDown', 'mac:Ctrl-ArrowUp', 'mac:Ctrl-v']);
    expect(ours).toEqual(standard);
    for (const binding of PAGE_MOVE_KEYS) {
      expect(binding.run).toBe(revealEditorTop);
      expect(binding.shift).toBeUndefined();
    }
  });
});
