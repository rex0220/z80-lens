import { cursorPageDown, cursorPageUp, standardKeymap } from '@codemirror/commands';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAGE_MOVE_KEYS, keepCursorVisible, revealEditorTop } from '../../../src/ui/editor/covered-margins';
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

const ORIGINAL_INNER_HEIGHT = window.innerHeight;
const ORIGINAL_VISUAL_VIEWPORT = Object.getOwnPropertyDescriptor(window, 'visualViewport');

/** 画面の高さを偽る。`visual` を渡すと、見えている範囲の高さ（`visualViewport`）も偽る。 */
function setViewport(height: number, visual?: number): void {
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height });
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    writable: true,
    value: visual === undefined ? undefined : { height: visual },
  });
}

function restoreViewport(): void {
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: ORIGINAL_INNER_HEIGHT });
  if (ORIGINAL_VISUAL_VIEWPORT === undefined) {
    Reflect.deleteProperty(window, 'visualViewport');
  } else {
    Object.defineProperty(window, 'visualViewport', ORIGINAL_VISUAL_VIEWPORT);
  }
}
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
  restoreViewport();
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
//
// - そのとき CodeMirror は、枠の上の端を「覆われていない」ものとして数えるので、枠の上が帯の下に入って
//   いると、覆われたぶんだけ下にずれて、カーソルが枠の外に出る。先にページを動かして、枠の上の端を帯の
//   すぐ下に出す
// - CodeMirror は、その後、カーソルが枠の中の同じ高さに来るように、ページも動かす。画面の高さが低いと、
//   カーソルが帯の下に入る・画面の下の外に出る（Codex の再レビューの指摘）。描き直しの後で、カーソルの
//   位置を確かめて、ページを要るぶんだけ動かす
//
// happy-dom は配置を計算しないので、縦に動いた先（`moveVertically`）と、カーソルの位置（`coordsAtPos`）を偽る。
// CodeMirror のもとの動き（`cursorPageUp` / `cursorPageDown`、Shift を押した版）は、本物が走る。
function press(view: EditorView, key: string, init: KeyboardEventInit = {}): boolean {
  return runScopeHandlers(view, new KeyboardEvent('keydown', { key, ...init }), 'editor');
}

/** 文書の真ん中あたり。ここから、下へは文書の終わり、上へは文書の頭へ動く（偽った動き）。 */
const START = 4;

interface Rig {
  readonly view: EditorView;
  /** ページを動かした量（`scrollBy` に渡した `top`）。呼んだ順。 */
  readonly scrolled: number[];
  /** 起きたことを、順に（`scroll <量>`・`up`・`down`）。 */
  readonly log: string[];
  /** カーソルの位置（画面の座標）を偽る。`null` は、読めないとき。どの文字の位置を聞かれても、同じ答え。 */
  cursorAt(position: { top: number; bottom: number } | null): void;
  /** 文字の位置ごとに、違う座標を偽る（どの文字の位置を測ったかを、見分ける）。 */
  cursorBy(read: (position: number) => { top: number; bottom: number }): void;
  /** 描き直しのときに走るものを、すべて走らせる。 */
  runFrames(): void;
}

function rig(kind: Kind, padding: string | undefined, frameTop: number): Rig {
  const view = create(kind);
  setPadding(padding);
  setFrame(view, frameTop);
  setViewport(900);
  view.dispatch({ selection: { anchor: START } });
  const scrolled: number[] = [];
  const log: string[] = [];
  vi.spyOn(window, 'scrollBy').mockImplementation(((options: ScrollToOptions) => {
    expect(options.behavior).toBe('instant');
    expect(options.left).toBeUndefined();
    scrolled.push(options.top ?? Number.NaN);
    log.push(`scroll ${String(options.top)}`);
  }) as typeof window.scrollBy);
  vi.spyOn(view, 'moveVertically').mockImplementation((_range, forward) => {
    log.push(forward ? 'down' : 'up');
    return EditorSelection.cursor(forward ? view.state.doc.length : 0);
  });
  // 初めは、帯より下・画面の中（見えている）。
  let cursor: { top: number; bottom: number } | null = { top: 300, bottom: 317 };
  let byPosition: ((position: number) => { top: number; bottom: number }) | null = null;
  vi.spyOn(view, 'coordsAtPos').mockImplementation((position) => {
    const at = byPosition === null ? cursor : byPosition(position);
    return at === null ? null : { top: at.top, bottom: at.bottom, left: 10, right: 10 };
  });
  const frames: FrameRequestCallback[] = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback);
    return frames.length;
  });
  return {
    view,
    scrolled,
    log,
    cursorAt: (position) => {
      cursor = position;
      byPosition = null;
    },
    cursorBy: (read) => {
      byPosition = read;
    },
    runFrames: () => {
      for (let round = 0; round < 20 && frames.length > 0; round += 1) {
        for (const callback of frames.splice(0)) {
          callback(0);
        }
      }
      expect(frames).toHaveLength(0);
    },
  };
}

describe.each(KINDS)('ページ単位のカーソルの移動の前に、枠の上の端を出す（%s）', (kind) => {
  it.each([
    ['PageUp', 'up'],
    ['PageDown', 'down'],
  ])('枠の上が帯の下に入っていたら、%s で、先に、入っているぶんだけページを戻す', (key, direction) => {
    const { view, log, runFrames } = rig(kind, '94px', -250);
    expect(press(view, key)).toBe(true);
    runFrames();
    // 先にページを戻し、その後で、もとの動きが 1 回だけ走る（キーは、ここで受ける。標準のキーが、もう 1 回走らない）。
    expect(log).toEqual(['scroll -344', direction]);
  });

  it.each([
    [93, -1],
    [93.5, -0.5],
    [0, -94],
    [-600, -694],
  ])('枠の上の端が %d px なら、%d px 動かす', (frameTop, expected) => {
    const { view, scrolled, runFrames } = rig(kind, '94px', frameTop);
    press(view, 'PageDown');
    runFrames();
    expect(scrolled).toEqual([expected]);
  });

  it.each([94, 95, 444])('枠の上の端が帯の下の端より下（%d px）なら、ページを動かさない', (frameTop) => {
    const { view, scrolled, log, runFrames } = rig(kind, '94px', frameTop);
    press(view, 'PageDown');
    press(view, 'PageUp');
    runFrames();
    expect(scrolled).toEqual([]);
    expect(log).toEqual(['down', 'up']);
  });

  it('もとの動きが走って、カーソルが動く', () => {
    const { view, runFrames } = rig(kind, '94px', -250);
    const end = view.state.doc.length;
    expect(view.state.selection.main.head).toBe(START);
    expect(press(view, 'PageDown')).toBe(true);
    expect(view.state.selection.main).toMatchObject({ anchor: end, head: end });
    expect(press(view, 'PageUp')).toBe(true);
    expect(view.state.selection.main).toMatchObject({ anchor: 0, head: 0 });
    runFrames();
  });

  it.each([undefined, '0px', 'auto'])(
    'ページにスクロールの余白が無い（%s）なら、ページを動かさない（もとの動きだけが走る）',
    (padding) => {
      const { view, scrolled, log, cursorAt, runFrames } = rig(kind, padding, -250);
      // カーソルが、画面の上の外にあっても（帯が無いころからの動き）、ページを動かさない。
      cursorAt({ top: -40, bottom: -23 });
      expect(press(view, 'PageDown')).toBe(true);
      expect(view.state.selection.main.head).toBe(view.state.doc.length);
      expect(press(view, 'PageUp')).toBe(true);
      runFrames();
      expect(scrolled).toEqual([]);
      expect(log).toEqual(['down', 'up']);
    },
  );

  it('Shift を押した版（選択を伸ばす）では、ページを動かさない。選択は伸びる', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', -250);
    cursorAt({ top: 62, bottom: 78 });
    expect(press(view, 'PageDown', { shiftKey: true })).toBe(true);
    expect(view.state.selection.main).toMatchObject({ anchor: START, head: view.state.doc.length });
    expect(press(view, 'PageUp', { shiftKey: true })).toBe(true);
    expect(view.state.selection.main).toMatchObject({ anchor: START, head: 0 });
    runFrames();
    expect(scrolled).toEqual([]);
  });

  it('ほかのキー（↑・↓・End）では、ページを動かさない', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', -250);
    cursorAt({ top: 62, bottom: 78 });
    press(view, 'ArrowDown');
    press(view, 'ArrowUp');
    press(view, 'End');
    runFrames();
    expect(scrolled).toEqual([]);
  });

  it('カーソルが動かなかったとき（文書の端）は、「扱っていない」を返し、後からページを動かさない', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    cursorAt({ top: 62, bottom: 78 });
    expect(press(view, 'PageDown')).toBe(false);
    runFrames();
    expect(scrolled).toEqual([]);
  });
});

describe.each(KINDS)('ページ単位のカーソルの移動の後で、カーソルを見える所に出す（%s）', (kind) => {
  it('カーソルが帯の下に入ったら、描き直しの後で、帯のすぐ下（5 px 空ける）までページを戻す', () => {
    // Codex の再レビューで分かった形: 画面の高さ 450 px。ページ送りの後、カーソルは 62〜78 px（帯は 94 px まで）。
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(450);
    cursorAt({ top: 62, bottom: 78 });
    expect(press(view, 'PageDown')).toBe(true);
    // キーを受けた時点では、まだ動かさない（CodeMirror のスクロールは、描き直しのときに済む）。
    expect(scrolled).toEqual([]);
    runFrames();
    expect(scrolled).toEqual([62 - 99]);
  });

  it('カーソルが画面の下の外に出たら、描き直しの後で、下の端（5 px 空ける）までページを進める', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(450);
    cursorAt({ top: 476, bottom: 497 });
    press(view, 'PageUp');
    expect(scrolled).toEqual([]);
    runFrames();
    expect(scrolled).toEqual([497 - 445]);
  });

  it.each([
    // [カーソルの上の端, 下の端, 動かす量（無ければ undefined）]
    [99, 116, undefined], // 帯の下の端 + 5 px ちょうど。
    [98.5, 115.5, -0.5],
    [428, 445, undefined], // 画面の下の端 − 5 px ちょうど。
    [428.5, 445.5, 0.5],
    [-300, -283, -399], // 画面の上の外。
    [900, 917, 472], // 画面の下の外。
  ])('画面の高さ 450 px・帯 94 px で、カーソルが %d〜%d px なら、%s', (top, bottom, expected) => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(450);
    cursorAt({ top, bottom });
    press(view, 'PageDown');
    runFrames();
    expect(scrolled).toEqual(expected === undefined ? [] : [expected]);
  });

  it('帯の高さと、画面の高さを、そのときに読む', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '143px', 200);
    setViewport(600);
    cursorAt({ top: 100, bottom: 117 });
    press(view, 'PageDown');
    runFrames();
    expect(scrolled).toEqual([100 - 148]);
    cursorAt({ top: 590, bottom: 607 });
    press(view, 'PageUp');
    runFrames();
    expect(scrolled).toEqual([100 - 148, 607 - 595]);
  });

  it('見えている範囲の高さ（`visualViewport`）があれば、そちらを使う（CodeMirror と同じ）', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(900, 450);
    cursorAt({ top: 476, bottom: 497 });
    press(view, 'PageDown');
    runFrames();
    expect(scrolled).toEqual([497 - 445]);
  });

  it('上にも下にも収まらないほど低い画面では、帯の下に出すほうを取る', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(100);
    cursorAt({ top: 80, bottom: 97 });
    press(view, 'PageDown');
    runFrames();
    expect(scrolled).toEqual([80 - 99]);
  });

  it.each([
    // [画面の高さ, カーソルの上の端, 下の端, 動かす量（無ければ undefined）]
    // 高さ 17 px のカーソルが収まるのは、画面の高さ 121 px から（94 + 5 + 17 + 5）。
    [100, 99, 116, undefined], // もう帯のすぐ下にある。下の端が画面の外でも、動かさない（行き来しない）。
    [115, 99, 116, undefined],
    [115, 93, 110, -6], // 下の端に合わせた位置（帯の下に 1 px 入る）からは、帯のすぐ下へ戻す。
    [115, 120, 137, 21], // 下にあるときも、下の端ではなく、帯のすぐ下に合わせる。
    [120.5, 99, 116, undefined], // 0.5 px 足りない。
    [120.5, 104, 121, 5],
    [121, 99, 116, undefined], // ちょうど収まる。
    [121, 100, 117, 1], // ちょうど収まる高さでは、下の端に合わせる。
    [121, 98, 115, -1],
  ])('画面の高さ %d px・帯 94 px で、カーソルが %d〜%d px なら、%s', (height, top, bottom, expected) => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(height);
    cursorAt({ top, bottom });
    press(view, 'PageDown');
    runFrames();
    expect(scrolled).toEqual(expected === undefined ? [] : [expected]);
  });

  it('収まらないほど低い画面で、続けて確かめても、ページは行き来しない', () => {
    const { view, scrolled, cursorAt } = rig(kind, '94px', 200);
    setViewport(100);
    let cursor = { top: 80, bottom: 97 };
    for (let round = 0; round < 4; round += 1) {
      cursorAt(cursor);
      const before = scrolled.length;
      keepCursorVisible(view);
      // 動かしたぶんだけ、カーソルの位置が変わる（ページを進めると、カーソルは上がる）。
      const moved = scrolled.slice(before).reduce((sum, amount) => sum + amount, 0);
      cursor = { top: cursor.top - moved, bottom: cursor.bottom - moved };
    }
    expect(scrolled).toEqual([80 - 99]);
    expect(cursor).toEqual({ top: 99, bottom: 116 });
  });

  it('読むのは、描き直しのときのカーソルの位置（キーを受けた時点の位置ではない）', () => {
    // キーを受けた時点では見えていて、描き直しの後（CodeMirror がページを動かした後）は、帯の下。
    const hidden = rig(kind, '94px', 200);
    setViewport(450);
    hidden.cursorAt({ top: 300, bottom: 317 });
    press(hidden.view, 'PageDown');
    hidden.cursorAt({ top: 62, bottom: 78 });
    hidden.runFrames();
    expect(hidden.scrolled).toEqual([62 - 99]);

    // 逆: キーを受けた時点では帯の下で、描き直しの後は、見えている。
    const shown = rig(kind, '94px', 200);
    setViewport(450);
    shown.cursorAt({ top: 62, bottom: 78 });
    press(shown.view, 'PageDown');
    shown.cursorAt({ top: 300, bottom: 317 });
    shown.runFrames();
    expect(shown.scrolled).toEqual([]);
  });

  it('描き直しまでに文書が入れ替わったら、前の文書のための確かめは、やめる', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(450);
    cursorAt({ top: 62, bottom: 78 });
    expect(press(view, 'PageDown')).toBe(true);
    // 別の HEX・別のソースを出すときと同じく、状態を作り直す。
    view.setState(EditorState.create({ doc: view.state.doc.toString() }));
    runFrames();
    expect(scrolled).toEqual([]);
  });

  it('描き直しまでに、文書を変えない変化（選択の移動）があっても、確かめる', () => {
    const { view, scrolled, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(450);
    cursorAt({ top: 62, bottom: 78 });
    press(view, 'PageDown');
    view.dispatch({ selection: { anchor: 1 } });
    runFrames();
    expect(scrolled).toEqual([62 - 99]);
  });

  it.each([
    ['PageDown', 300, 62, [62 - 99]],
    ['PageDown', 62, 300, []],
    ['PageUp', 300, 476, [476 + 17 - 445]],
    ['PageUp', 476, 300, []],
  ] as const)(
    '%s の後、描き直しまでに選択が動いたら、測るのは、今の選択の位置（キーの時の位置 %i px ではなく、今の位置 %i px）',
    (key, staleTop, currentTop, expected) => {
      const { view, scrolled, cursorBy, runFrames } = rig(kind, '94px', 200);
      setViewport(450);
      expect(press(view, key)).toBe(true);
      const stale = view.state.selection.main.head;
      const current = 1;
      expect(stale).not.toBe(current);
      const { doc } = view.state;
      view.dispatch({ selection: { anchor: current } });
      expect(view.state.doc).toBe(doc);
      // キーの時の文字の位置と、今の文字の位置とで、座標を変える。
      cursorBy((position) => {
        const top = position === current ? currentTop : staleTop;
        return { top, bottom: top + 17 };
      });
      expect(scrolled).toEqual([]);
      runFrames();
      expect(scrolled).toEqual(expected);
    },
  );

  it('描き直しの前に、続けてキーが来ても、動かすのは 1 回', () => {
    const { view, scrolled, log, cursorAt, runFrames } = rig(kind, '94px', 200);
    setViewport(450);
    view.dispatch({ selection: { anchor: 0 } });
    press(view, 'PageDown');
    press(view, 'PageUp');
    expect(log).toEqual(['down', 'up']);
    let cursor = { top: 62, bottom: 78 };
    cursorAt(cursor);
    vi.mocked(window.scrollBy).mockImplementation(((options: ScrollToOptions) => {
      const amount = options.top ?? 0;
      scrolled.push(amount);
      cursor = { top: cursor.top - amount, bottom: cursor.bottom - amount };
      cursorAt(cursor);
    }) as typeof window.scrollBy);
    runFrames();
    expect(scrolled).toEqual([62 - 99]);
  });

  it('枠の上を出した後で、カーソルを確かめる（順は、戻す → もとの動き → 確かめて動かす）', () => {
    const { view, log, cursorAt, runFrames } = rig(kind, '94px', -250);
    setViewport(450);
    cursorAt({ top: 62, bottom: 78 });
    press(view, 'PageDown');
    expect(log).toEqual(['scroll -344', 'down']);
    runFrames();
    expect(log).toEqual(['scroll -344', 'down', 'scroll -37']);
  });

  it('カーソルの位置が読めないとき・画面から外した後は、何もしない', () => {
    const first = rig(kind, '94px', 200);
    first.cursorAt(null);
    press(first.view, 'PageDown');
    first.runFrames();
    expect(first.scrolled).toEqual([]);

    first.cursorAt({ top: 62, bottom: 78 });
    press(first.view, 'PageUp');
    first.view.dom.remove();
    expect(() => first.runFrames()).not.toThrow();
    expect(first.scrolled).toEqual([]);
  });
});

describe('ページ単位のカーソルの移動（しくみ）', () => {
  it('枠の上を出す動きは、帯が無い・枠が帯より下なら、何もしない', () => {
    const { view, scrolled } = rig('source', '94px', 444);
    revealEditorTop(view);
    setPadding(undefined);
    setFrame(view, -250);
    revealEditorTop(view);
    expect(scrolled).toEqual([]);
    setPadding('94px');
    revealEditorTop(view);
    expect(scrolled).toEqual([-344]);
  });

  it('カーソルを確かめる動きは、帯が無いなら、何もしない', () => {
    const { view, scrolled, cursorAt } = rig('source', undefined, 200);
    setViewport(450);
    cursorAt({ top: -40, bottom: -23 });
    keepCursorVisible(view);
    expect(scrolled).toEqual([]);
    setPadding('94px');
    keepCursorVisible(view);
    expect(scrolled).toEqual([-40 - 99]);
  });

  it('カーソルを確かめる動きは、選択の、動かす側の端（head）の位置を読む', () => {
    const { view, scrolled } = rig('source', '94px', 200);
    view.dispatch({ selection: { anchor: 2, head: 9 } });
    const positions: number[] = [];
    // 選択の始まりの側（2）は、帯の下。動かす側（9）は、見えている。
    vi.spyOn(view, 'coordsAtPos').mockImplementation((position) => {
      positions.push(position);
      return position === 9 ? { top: 300, bottom: 317, left: 10, right: 10 } : { top: 40, bottom: 57, left: 10, right: 10 };
    });
    keepCursorVisible(view);
    expect(positions).toEqual([9]);
    expect(scrolled).toEqual([]);
  });

  it('CodeMirror の標準のキーのうち、ページ単位でカーソルを動かすものを、向きも含めて、すべて拾う', () => {
    const name = (binding: { key?: string; mac?: string }, forward: boolean): string =>
      `${binding.mac === undefined ? `key:${String(binding.key)}` : `mac:${binding.mac}`} ${forward ? 'down' : 'up'}`;
    const standard = standardKeymap
      .filter((binding) => binding.run === cursorPageUp || binding.run === cursorPageDown)
      .map((binding) => name(binding, binding.run === cursorPageDown))
      .sort();
    const ours = PAGE_MOVE_KEYS.map((binding) => name(binding, binding.forward)).sort();
    expect(standard).toEqual([
      'key:PageDown down',
      'key:PageUp up',
      'mac:Ctrl-ArrowDown down',
      'mac:Ctrl-ArrowUp up',
      'mac:Ctrl-v down',
    ]);
    expect(ours).toEqual(standard);
  });
});
