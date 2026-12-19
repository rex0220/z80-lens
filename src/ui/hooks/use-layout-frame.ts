import { useCallback, useId, useLayoutEffect, useMemo, useState } from 'react';
import { DEBUG_LAYOUT, MODE_SLOTS, placeSlots, selectSlot } from '../model/layout';
import type { BoardMode, LayoutDef, ShapeDef, SlotId, SlotPlacement } from '../model/layout';
import { useLayoutShape } from './use-layout-shape';

/** 1 画面の並びの枠が、画面の部品に伝えること（docs/architecture.md SU2-3）。 */
export interface LayoutFrame {
  /** 今の形（列と行、区画）。 */
  readonly shape: ShapeDef;
  readonly mode: BoardMode;
  /** 置き場所ごとの置き方（区画、切り替えて見るか、今選ばれているか）。 */
  readonly placements: ReadonlyMap<SlotId, SlotPlacement>;
  /** 区画の中で、置き場所を選ぶ。 */
  readonly select: (slot: SlotId) => void;
  /** 切り替えのボタンと、置き場所の `id` の、頭に付ける文字列。 */
  readonly idBase: string;
}

/**
 * 今、1 画面の並びとして使う形。3 列の形だけ（2 列の形は、表にはあるが、まだ使わない。
 * docs/architecture.md SU2-5 のステップ 5）。
 */
const ONE_SCREEN: LayoutDef = {
  id: DEBUG_LAYOUT.id,
  shapes: DEBUG_LAYOUT.shapes.filter((shape) => shape.id === 'wide'),
};

/** 切り替えのボタンに付ける属性（値は、置き場所の名前）。 */
export const TAB_ATTRIBUTE = 'data-slot-tab';

function slotNamed(mode: BoardMode, name: string | null | undefined): SlotId | undefined {
  return MODE_SLOTS[mode].find((slot) => slot === name);
}

/**
 * 画面の並びの枠。1 画面の並びを使う画面の大きさなら、その枠。そうでなければ `undefined`（縦に積む並び）。
 *
 * - 区画の中で選んだ置き場所は、新しい順に 1 本の並びとして持つ。形が変わっても、同じ並びから決める
 * - **フォーカスを失わない**: 形が変わる時に、フォーカスのあるものが置き場所の中（か、切り替えのボタン）に
 *   あれば、その置き場所を選んだことにする（見えなくなる置き場所に、フォーカスを残さない）。
 *   切り替えのボタンにあったフォーカスは、新しい形の、同じ置き場所のボタンへ移す
 */
export function useLayoutFrame(mode: BoardMode): LayoutFrame | undefined {
  const shape = useLayoutShape(ONE_SCREEN);
  const idBase = useId();
  const [recent, setRecent] = useState<readonly SlotId[]>([]);
  const [seenShape, setSeenShape] = useState(shape?.id);
  const [refocus, setRefocus] = useState<{ readonly tab: SlotId }>();

  // 形が変わった描画で、まだ画面が前の形のうちに、フォーカスの場所を見る（描いている途中に状態を直す
  // React の書き方。画面を書き換えた後では、見えなくなった置き場所から、フォーカスが外れている）。
  let current = recent;
  if (seenShape !== shape?.id) {
    setSeenShape(shape?.id);
    const focused = document.activeElement;
    const tab = slotNamed(mode, focused?.getAttribute(TAB_ATTRIBUTE));
    const inside = slotNamed(mode, focused?.closest('[data-slot]')?.getAttribute('data-slot'));
    const kept = tab ?? inside;
    if (kept !== undefined) {
      current = selectSlot(recent, kept);
      setRecent(current);
    }
    if (tab !== undefined) {
      setRefocus({ tab });
    }
  }

  useLayoutEffect(() => {
    if (refocus !== undefined) {
      document.querySelector<HTMLElement>(`[${TAB_ATTRIBUTE}="${refocus.tab}"]`)?.focus();
    }
  }, [refocus]);

  const select = useCallback((slot: SlotId) => {
    setRecent((previous) => selectSlot(previous, slot));
  }, []);

  return useMemo(
    () =>
      shape === undefined
        ? undefined
        : { shape, mode, placements: placeSlots(shape, mode, current), select, idBase },
    [shape, mode, current, select, idBase],
  );
}
