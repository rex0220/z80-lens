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

/**
 * 画面の上に残る帯（高さ `overlay`。画面の上の端から）が、枠（上の端が画面の `top`、高さ `height`）を
 * 覆っている高さ。覆っていなければ 0。枠の高さより大きくはならない。数として読めない値は、0 として扱う。
 */
export function coveredTop(overlay: number, top: number, height: number): number {
  if (!(overlay > 0) || !(height > 0) || !Number.isFinite(top)) {
    return 0;
  }
  return Math.min(Math.max(overlay - top, 0), height);
}
