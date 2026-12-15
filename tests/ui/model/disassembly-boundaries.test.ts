import { describe, expect, it } from 'vitest';
import {
  DISASSEMBLY_DEFAULT_VISIBLE_ROWS,
  DISASSEMBLY_OVERSCAN_ROWS,
  DISASSEMBLY_ROW_HEIGHT,
  visibleDisassemblyWindow,
} from '../../../src/ui/model/code-view';
import { scrollDeltaToReveal } from '../../../src/ui/model/scroll';

const H = DISASSEMBLY_ROW_HEIGHT;
const EXTRA = DISASSEMBLY_OVERSCAN_ROWS;

describe('逆アセンブル: 仮想化の高さと範囲', () => {
  it('すべての行数・スクロール位置で高さの総和が一致する', () => {
    const counts = [0, 1, 7, 8, 9, 40, 41, 150, 640, 1024];

    const positions = [
      -1,
      0,
      0.5,
      H - 0.5,
      H,
      H + 0.5,
      200 * H,
      100_000 * H,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];

    const heights = [
      0,
      1,
      H - 1,
      H,
      H + 1,
      12 * H,
      12.5 * H,
      Number.NaN,
    ];

    for (const count of counts) {
      for (const top of positions) {
        for (const height of heights) {
          const window = visibleDisassemblyWindow(
            count,
            top,
            height,
          );

          const before = window.first;
          const after = count - before - window.count;

          expect(Number.isInteger(before)).toBe(true);
          expect(Number.isInteger(window.count)).toBe(true);

          expect(before).toBeGreaterThanOrEqual(0);
          expect(window.count).toBeGreaterThanOrEqual(0);
          expect(after).toBeGreaterThanOrEqual(0);

          expect(
            before * H + window.count * H + after * H,
          ).toBe(count * H);
        }
      }
    }
  });

  it('行の途中からスクロールした場合も最下部の部分行を描く', () => {
    const top = 100 * H + 0.5;
    const height = 10 * H;

    const window = visibleDisassemblyWindow(
      640,
      top,
      height,
    );

    expect(window.first).toBe(100 - EXTRA);

    // 100〜110 行目の計 11 行が部分的に見える。
    expect(window.first + window.count)
      .toBeGreaterThanOrEqual(111);
  });

  it('高さを測れない場合も途中の位置で既定行数を維持する', () => {
    for (const height of [
      0,
      -1,
      Number.NaN,
      Number.NEGATIVE_INFINITY,
    ]) {
      const window = visibleDisassemblyWindow(
        640,
        100 * H,
        height,
      );

      expect(window).toEqual({
        first: 100 - EXTRA,
        count: DISASSEMBLY_DEFAULT_VISIBLE_ROWS + 2 * EXTRA,
      });
    }
  });

  it('大きな表から小さな表に替わっても末尾の可視行を欠落させない', () => {
    const newLineCount = 100;
    const oldScrollTop = 400 * H;
    const viewportHeight = 20 * H;

    const window = visibleDisassemblyWindow(
      newLineCount,
      oldScrollTop,
      viewportHeight,
    );

    // ブラウザが補正できる最大位置は 80 行目。
    // 80〜99 行目がすべて描かれていなければならない。
    expect(window.first).toBeLessThanOrEqual(80);
    expect(window.first + window.count).toBe(100);
  });

  it('表より枠の方が大きくなったら全行を描く', () => {
    const window = visibleDisassemblyWindow(
      15,
      600 * H,
      30 * H,
    );

    expect(window).toEqual({
      first: 0,
      count: 15,
    });
  });

  it('末尾の端数を含む高さでも実際の可視範囲を包含する', () => {
    const lineCount = 100;
    const height = 12 * H + 1;
    const maxTop = lineCount * H - height;

    const window = visibleDisassemblyWindow(
      lineCount,
      500 * H,
      height,
    );

    const firstVisible = Math.floor(maxTop / H);

    expect(window.first).toBeLessThanOrEqual(firstVisible);
    expect(window.first + window.count).toBe(lineCount);
  });
});

describe('逆アセンブル: Step Back と自動スクロール', () => {
  it('Step Back で上へ戻ると現在行の上に 1 行残す', () => {
    const visibleTop = 300 * H;
    const visibleBottom = 320 * H;
    const currentTop = 100 * H;

    const delta = scrollDeltaToReveal(
      currentTop,
      currentTop + H,
      visibleTop,
      visibleBottom,
      H,
    );

    expect(delta).toBe(-201 * H);

    const nextTop = visibleTop + delta;
    expect(nextTop).toBe(99 * H);

    const window = visibleDisassemblyWindow(
      640,
      nextTop,
      visibleBottom - visibleTop,
    );

    expect(window.first).toBeLessThanOrEqual(100);
    expect(window.first + window.count).toBeGreaterThan(100);
  });

  it('先頭行への移動は負のスクロール位置を 0 に補正できる', () => {
    const oldTop = 500 * H;

    const delta = scrollDeltaToReveal(
      0,
      H,
      oldTop,
      oldTop + 10 * H,
      H,
    );

    // 実ブラウザの scrollTop の下限を再現する。
    const actualTop = Math.max(0, oldTop + delta);

    expect(actualTop).toBe(0);

    expect(
      visibleDisassemblyWindow(50, actualTop, 10 * H).first,
    ).toBe(0);
  });

  it('現在行が枠の上下端にぴったり収まるなら移動しない', () => {
    const top = 50 * H;
    const bottom = 60 * H;

    expect(
      scrollDeltaToReveal(top, top + H, top, bottom, H),
    ).toBe(0);

    expect(
      scrollDeltaToReveal(
        bottom - H,
        bottom,
        top,
        bottom,
        H,
      ),
    ).toBe(0);
  });

  it('高さが 0 の間は移動せず、測定後に現在行を表示する', () => {
    const currentTop = 300 * H;

    expect(
      scrollDeltaToReveal(
        currentTop,
        currentTop + H,
        0,
        0,
        H,
      ),
    ).toBe(0);

    const delta = scrollDeltaToReveal(
      currentTop,
      currentTop + H,
      0,
      20 * H,
      H,
    );

    expect(delta).toBe(282 * H);

    const window = visibleDisassemblyWindow(
      640,
      delta,
      20 * H,
    );

    expect(window.first).toBeLessThanOrEqual(300);
    expect(window.first + window.count).toBeGreaterThan(300);
  });
});
