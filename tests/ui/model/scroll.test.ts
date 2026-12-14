import { describe, expect, it } from 'vitest';
import { scrollDeltaToReveal } from '../../../src/ui/model/scroll';

// 見えている範囲が 100〜300、行の高さが 20、余白が 20 の場合で確かめる。
const reveal = (top: number, bottom: number): number => scrollDeltaToReveal(top, bottom, 100, 300, 20);

describe('scrollDeltaToReveal', () => {
  it('見えている行は動かさない', () => {
    expect(reveal(150, 170)).toBe(0);
  });

  it('ちょうど端に接している行も動かさない', () => {
    expect(reveal(100, 120)).toBe(0);
    expect(reveal(280, 300)).toBe(0);
  });

  it('上にはみ出した行は、上に余白を取って見せる（負の量）', () => {
    expect(reveal(99, 119)).toBe(-21);
    expect(reveal(40, 60)).toBe(-80);
    expect(reveal(-500, -480)).toBe(-620);
  });

  it('下にはみ出した行は、下に余白を取って見せる（正の量）', () => {
    expect(reveal(281, 301)).toBe(21);
    expect(reveal(400, 420)).toBe(140);
  });

  it('動かした後は、行と余白が見えている範囲に入る', () => {
    for (const top of [-300, 0, 90, 290, 310, 900]) {
      const bottom = top + 20;
      const delta = reveal(top, bottom);
      // スクロールすると、行の位置は delta だけ手前へ動く。
      expect(top - delta).toBeGreaterThanOrEqual(100 + 20);
      expect(bottom - delta).toBeLessThanOrEqual(300 - 20);
    }
  });

  it('余白が 0 なら、端にぴったり合わせる', () => {
    expect(scrollDeltaToReveal(40, 60, 100, 300, 0)).toBe(-60);
    expect(scrollDeltaToReveal(400, 420, 100, 300, 0)).toBe(120);
  });

  it('高さが測れていない（見えている範囲が空）ときは動かさない', () => {
    expect(scrollDeltaToReveal(40, 60, 0, 0, 20)).toBe(0);
    expect(scrollDeltaToReveal(400, 420, 100, 100, 20)).toBe(0);
    expect(scrollDeltaToReveal(400, 420, 100, 50, 20)).toBe(0);
  });
});
