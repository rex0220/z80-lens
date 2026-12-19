import { useMemo, useSyncExternalStore } from 'react';
import { shapeQuery } from '../model/layout';
import type { LayoutDef, ShapeDef, ShapeId } from '../model/layout';

/** 形の名前を持つ入れ物（`useSyncExternalStore` に渡す、聞く口と、読む口）。 */
interface ShapeStore {
  readonly subscribe: (onChange: () => void) => () => void;
  readonly read: () => ShapeId | undefined;
}

/** 問い合わせの口が無い環境と、縦に積む並びを選んだ時の入れ物（いつも、縦に積む並び）。 */
const STACKED_STORE: ShapeStore = {
  subscribe: () => () => undefined,
  read: () => undefined,
};

/**
 * 並びの表から、形の名前を覚える入れ物を作る。問い合わせは、ここで、形ごとに 1 つ作る。形の名前を
 * 調べるのは、作った時、聞き始める時、条件が変わった知らせを受けた時だけ。読む口は、覚えた名前を
 * 返すだけにする（描き直しのたびには、問い合わせない）。
 */
function createShapeStore(layout: LayoutDef): ShapeStore {
  if (typeof window.matchMedia !== 'function') {
    return STACKED_STORE;
  }
  const lists = layout.shapes.map((shape) => window.matchMedia(shapeQuery(shape)));
  const evaluate = (): ShapeId | undefined =>
    layout.shapes.find((_shape, index) => lists[index]?.matches === true)?.id;
  let current = evaluate();
  return {
    subscribe: (onChange) => {
      const listener = (): void => {
        current = evaluate();
        onChange();
      };
      for (const list of lists) {
        list.addEventListener('change', listener);
      }
      // 作ってから聞き始めるまでのあいだに変わっていれば、知らせる。
      if (evaluate() !== current) {
        listener();
      }
      return () => {
        for (const list of lists) {
          list.removeEventListener('change', listener);
        }
      };
    },
    read: () => current,
  };
}

/**
 * 今の画面の大きさで使う、並びの形（docs/architecture.md SU2-3 (g)・SU3-3 (d)）。どの形にも当てはまらなければ
 * `undefined`（縦に積む並び）。並びが無いとき（縦に積む並びを選んだ）は、問い合わせを作らずに `undefined`。
 *
 * ブラウザに、CSS の条件（形ごとの、最小の幅と高さ）を問い合わせる。条件は、文字の大きさに合わせた単位で
 * 書いてあるので、ブラウザの既定の文字の大きさを変えている利用者では、境目も同じ割合で動く。
 *
 * - 問い合わせ（`MediaQueryList`）は、入れ物を作る時に、形ごとに 1 つ作る。表が同じあいだの、ふつうの
 *   描き直しでは、同じ入れ物を使う。並びを替えた時は、その並びの入れ物を作る（聞くのは、新しい入れ物だけ）（開発中の StrictMode では 2 度作ることがあり、React が覚えた値を捨てた時
 *   （開発中の Fast Refresh など）は作り直す。どの場合も、聞くのは、使っている入れ物だけ）
 * - 形を調べ直すのは、聞き始める時と、条件が変わった知らせを受けた時だけ（スクロールや、連続実行の
 *   描き直しのたびには、調べない）
 * - 初めの描画から、今の形で描く（縦に積む並びで描いてから切り替える、ということはしない）
 * - 問い合わせの口（`matchMedia`）が無い環境では、縦に積む並びにする
 */
export function useLayoutShape(layout: LayoutDef | undefined): ShapeDef | undefined {
  const store = useMemo(() => (layout === undefined ? STACKED_STORE : createShapeStore(layout)), [layout]);
  // 返すのは、形の名前（文字列）。同じ形のあいだは、同じ値なので、描き直さない。並びごとに、同じ名前の形が
  // 違う表を持つので、形は、今の並びの表から引く。
  const id = useSyncExternalStore(store.subscribe, store.read);
  return layout?.shapes.find((shape) => shape.id === id);
}
