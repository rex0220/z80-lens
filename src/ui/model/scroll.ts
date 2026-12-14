// 枠の中のスクロール量の計算。DOM には触らない（測った数値を受け取るだけ）。

/**
 * `top`〜`bottom` の行を、`visibleTop`〜`visibleBottom` の中に入れるためのスクロール量。
 * すでに入っていれば 0。入れるときは、行の外側に `margin` の余白を取る。
 */
export function scrollDeltaToReveal(
  top: number,
  bottom: number,
  visibleTop: number,
  visibleBottom: number,
  margin: number,
): number {
  if (visibleBottom <= visibleTop) {
    // 高さが測れていない（表示されていない）ときは動かさない。
    return 0;
  }
  if (top < visibleTop) {
    return top - margin - visibleTop;
  }
  if (bottom > visibleBottom) {
    return bottom + margin - visibleBottom;
  }
  return 0;
}
