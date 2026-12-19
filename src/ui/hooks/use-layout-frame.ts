import { useCallback, useId, useLayoutEffect, useMemo, useState } from 'react';
import { MODE_SLOTS, layoutOf, placeSlots, selectSlot } from '../model/layout';
import type { BoardMode, LayoutChoice, ShapeDef, ShapeId, SlotId, SlotPlacement } from '../model/layout';
import { useLayoutShape } from './use-layout-shape';

/** 1 画面の並びの枠が、画面の部品に伝えること（docs/architecture.md SU2-3・SU3-3）。 */
export interface LayoutFrame {
  /** 今の形（列と行、区画）。 */
  readonly shape: ShapeDef;
  readonly mode: BoardMode;
  /** 置き場所ごとの置き方（区画、切り替えて見るか、今選ばれているか）。 */
  readonly placements: ReadonlyMap<SlotId, SlotPlacement>;
  /** 区画の中で、置き場所を選ぶ。 */
  readonly select: (slot: SlotId) => void;
  /**
   * 要素へフォーカスを戻す。要素が、見えていない置き場所の中にあれば、その置き場所を選んで、
   * 描いた後に移す（見えていない置き場所には、フォーカスが入らないため）。
   */
  readonly focusInSlot: (element: HTMLElement) => void;
  /** 切り替えのボタンと、置き場所の `id` の、頭に付ける文字列。 */
  readonly idBase: string;
}

/** 切り替えのボタンに付ける属性（値は、置き場所の名前）。 */
export const TAB_ATTRIBUTE = 'data-slot-tab';

function slotNamed(mode: BoardMode, name: string | null | undefined): SlotId | undefined {
  return MODE_SLOTS[mode].find((slot) => slot === name);
}

/** 要素の入っている置き場所の名前。 */
function slotOf(mode: BoardMode, element: Element | null): SlotId | undefined {
  return slotNamed(mode, element?.closest('[data-slot]')?.getAttribute('data-slot'));
}

/** 描いた後に移すフォーカスの先。切り替えのボタン（置き場所の名前で探す）か、要素そのもの。 */
type Refocus =
  | { readonly kind: 'tab'; readonly slot: SlotId }
  | { readonly kind: 'element'; readonly element: HTMLElement };

/** 前の描画で見た、選んだ並びと形（形が無ければ、縦に積む並び）。 */
interface Seen {
  readonly choice: LayoutChoice;
  readonly shape: ShapeId | undefined;
}

/**
 * 画面の並びの枠。選んだ並び（`choice`）の形のどれかに当てはまる画面の大きさなら、その枠。そうでなければ
 * `undefined`（縦に積む並び）。縦に積む並びを選んだときも `undefined`。
 *
 * - 区画の中で選んだ置き場所は、新しい順に 1 本の並びとして持つ。形が変わっても、同じ並びから決める
 * - **並びを替えたら、区画の中の選択を、その並びの始めに戻す**（docs/architecture.md SU3-3 (a)）。形だけが
 *   変わったとき（3 列 ⇔ 2 列、画面の大きさで縦に積む並びとの行き来）は、選んだものを残す
 * - **フォーカスを失わない**: 並びか形が変わる時に、フォーカスのあるものが置き場所の中（か、切り替えのボタン）に
 *   あれば、その置き場所を選んだことにする（見えなくなる置き場所に、フォーカスを残さない）。
 *   切り替えのボタンにあったフォーカスは、新しい形の、同じ置き場所のボタンへ移す。新しい形で、その置き場所が
 *   1 つだけの区画に入って、ボタンが無ければ、置き場所そのものへ移す（1 画面の並びの置き場所は、
 *   フォーカスを受けられる。縦に積む並びでは受けられないので、外れる）
 */
export function useLayoutFrame(mode: BoardMode, choice: LayoutChoice): LayoutFrame | undefined {
  const shape = useLayoutShape(layoutOf(choice));
  const idBase = useId();
  const [recent, setRecent] = useState<readonly SlotId[]>([]);
  const [seen, setSeen] = useState<Seen>({ choice, shape: shape?.id });
  const [refocus, setRefocus] = useState<Refocus>();

  // 並びか形が変わった描画で、まだ画面が前の並びのうちに、フォーカスの場所を見る（描いている途中に状態を直す
  // React の書き方。画面を書き換えた後では、見えなくなった置き場所から、フォーカスが外れている）。
  let current = recent;
  if (seen.choice !== choice || seen.shape !== shape?.id) {
    setSeen({ choice, shape: shape?.id });
    // 並びを替えたら、始めの選択から。形だけが変わったなら、今までの選択から。
    const base = seen.choice === choice ? recent : [];
    const focused = document.activeElement;
    const tab = slotNamed(mode, focused?.getAttribute(TAB_ATTRIBUTE));
    const inside = slotOf(mode, focused);
    const kept = tab ?? inside;
    current = kept === undefined ? base : selectSlot(base, kept);
    if (current !== recent) {
      setRecent(current);
    }
    if (tab !== undefined) {
      setRefocus({ kind: 'tab', slot: tab });
    }
  }

  useLayoutEffect(() => {
    if (refocus === undefined) {
      return;
    }
    if (refocus.kind === 'element') {
      refocus.element.focus();
      return;
    }
    const target =
      document.querySelector<HTMLElement>(`[${TAB_ATTRIBUTE}="${refocus.slot}"]`) ??
      document.querySelector<HTMLElement>(`[data-slot="${refocus.slot}"]`);
    target?.focus();
  }, [refocus]);

  const select = useCallback((slot: SlotId) => {
    setRecent((previous) => selectSlot(previous, slot));
  }, []);

  const focusInSlot = useCallback(
    (element: HTMLElement) => {
      const slot = slotOf(mode, element);
      if (slot !== undefined) {
        setRecent((previous) => selectSlot(previous, slot));
      }
      setRefocus({ kind: 'element', element });
    },
    [mode],
  );

  return useMemo(
    () =>
      shape === undefined
        ? undefined
        : { shape, mode, placements: placeSlots(shape, mode, current), select, focusInSlot, idBase },
    [shape, mode, current, select, focusInSlot, idBase],
  );
}
