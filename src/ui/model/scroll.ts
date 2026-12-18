// 枠の中のスクロール量の計算。DOM には触らない（測った数値を受け取るだけ）。

/**
 * `top`〜`bottom` の行を、`visibleTop`〜`visibleBottom` の中に入れるためのスクロール量。
 * すでに入っていれば 0。入れるときは、行の外側に `margin` の余白を取る。
 *
 * 動かした後にもう一度呼ぶと 0 になる（行が枠に入っている）。そのため、枠が低いときは、余白を、
 * 行を入れた残りの高さまでに抑える（余白のせいで行が反対側へはみ出すと、次に呼んだときに逆へ動くため）。
 * 行が枠より高いときは、行の上の端を枠の上に合わせる。
 */
export function scrollDeltaToReveal(
  top: number,
  bottom: number,
  visibleTop: number,
  visibleBottom: number,
  margin: number,
): number {
  const visibleHeight = visibleBottom - visibleTop;
  if (visibleHeight <= 0) {
    // 高さが測れていない（表示されていない）ときは動かさない。
    return 0;
  }
  const lineHeight = bottom - top;
  if (lineHeight >= visibleHeight) {
    return top - visibleTop;
  }
  const room = Math.min(margin, visibleHeight - lineHeight);
  if (top < visibleTop) {
    return top - room - visibleTop;
  }
  if (bottom > visibleBottom) {
    return bottom + room - visibleBottom;
  }
  return 0;
}
