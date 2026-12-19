import { useEffect } from 'react';
import type { RefObject } from 'react';

/** ページの根の要素に入れる、スクロールの余白の名前。 */
const PROPERTY = 'scroll-padding-top';

/**
 * 画面の上に残る帯（操作の帯）の高さを、ページのスクロールの余白にする（docs/architecture.md SU1-3 (e)）。
 *
 * キーボードでフォーカスを移すと、ブラウザは、移った先が見える位置までスクロールする。上に帯が残っていると、
 * 移った先が帯の下に入っていても「見えている」と数えられて、スクロールされない。ページの根の要素に
 * 「上の端から、この高さぶんは空ける」と伝えると、帯の下に入った先は、帯のすぐ下まで出てくる。
 *
 * - `bar` は、広い画面で残る部分。狭い画面では箱を作らない（高さは 0）ので、そのときは `row`（実行の行）の高さを使う
 * - 高さは、折り返しで変わるので、`ResizeObserver` で測り直す。`ResizeObserver` の無い環境では、何もしない
 * - 画面を外すとき（モードの切り替えを含む）に、入れた余白を消す
 */
export function useScrollPadding(
  bar: RefObject<HTMLElement | null>,
  row: RefObject<HTMLElement | null>,
  enabled: boolean,
): void {
  useEffect(() => {
    const barElement = bar.current;
    const rowElement = row.current;
    if (!enabled || barElement === null || rowElement === null || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const root = document.documentElement;
    const measure = (): void => {
      const height = Math.max(barElement.getBoundingClientRect().height, rowElement.getBoundingClientRect().height);
      if (height > 0) {
        // 端数は切り上げる（1px に満たない重なりも残さない）。
        root.style.setProperty(PROPERTY, `${Math.ceil(height)}px`);
      } else {
        root.style.removeProperty(PROPERTY);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(barElement);
    observer.observe(rowElement);
    return () => {
      observer.disconnect();
      root.style.removeProperty(PROPERTY);
    };
  }, [bar, row, enabled]);
}
