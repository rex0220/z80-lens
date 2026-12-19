import { useCallback, useSyncExternalStore } from 'react';
import { shapeQuery } from '../model/layout';
import type { LayoutDef, ShapeDef } from '../model/layout';

/**
 * 今の画面の大きさで使う、並びの形（docs/architecture.md SU2-3 (g)）。どの形にも当てはまらなければ
 * `undefined`（縦に積む並び）。
 *
 * ブラウザに、CSS の条件（形ごとの、最小の幅と高さ）を問い合わせる。条件は、文字の大きさに合わせた単位で
 * 書いてあるので、ブラウザの既定の文字の大きさを変えている利用者では、境目も同じ割合で動く。
 *
 * - 調べ直すのは、条件が変わった知らせを受けたときだけ（スクロールや、連続実行の描き直しのたびには、調べない）
 * - 問い合わせの口（`matchMedia`）が無い環境では、縦に積む並びにする
 */
export function useLayoutShape(layout: LayoutDef): ShapeDef | undefined {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') {
        return () => undefined;
      }
      const lists = layout.shapes.map((shape) => window.matchMedia(shapeQuery(shape)));
      for (const list of lists) {
        list.addEventListener('change', onChange);
      }
      return () => {
        for (const list of lists) {
          list.removeEventListener('change', onChange);
        }
      };
    },
    [layout],
  );
  // 返すのは、形の名前（文字列）。同じ形のあいだは、同じ値なので、描き直さない。
  const id = useSyncExternalStore(subscribe, () => {
    if (typeof window.matchMedia !== 'function') {
      return undefined;
    }
    return layout.shapes.find((shape) => window.matchMedia(shapeQuery(shape)).matches)?.id;
  });
  return layout.shapes.find((shape) => shape.id === id);
}
