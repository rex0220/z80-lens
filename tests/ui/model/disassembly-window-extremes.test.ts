import { describe, expect, it } from 'vitest';
import {
  DISASSEMBLY_OVERSCAN_ROWS,
  DISASSEMBLY_ROW_HEIGHT,
  visibleDisassemblyWindow,
} from '../../../src/ui/model/code-view';

const H = DISASSEMBLY_ROW_HEIGHT;
const EXTRA = DISASSEMBLY_OVERSCAN_ROWS;

describe('逆アセンブルの仮想化範囲の境界', () => {
  it('高さが行の整数倍でない場合も、縮小後の最上部の部分行を残す', () => {
    const lines = 100;
    const height = 10 * H + 0.5;
    const maxTop = lines * H - height;

    // 最上部には添字89の行の末尾0.5pxが見えている。
    const expectedFirst = 89 - EXTRA;

    const window = visibleDisassemblyWindow(
      lines,
      Number.MAX_VALUE,
      height,
    );

    expect(window.first).toBe(expectedFirst);
    expect(window.first + window.count).toBe(lines);

    expect(window).toEqual(
      visibleDisassemblyWindow(lines, maxTop, height),
    );
  });

  it('1pxだけ表示できる枠で行境界をまたいでも、両方の行を描く', () => {
    const top = 100 * H - 0.5;

    const window = visibleDisassemblyWindow(500, top, 1);
    const end = window.first + window.count;

    expect(window.first).toBeLessThanOrEqual(99);
    expect(end).toBeGreaterThan(100);
  });

  it('枠と表の高さが0.5pxだけ異なる場合も全行を覆う', () => {
    const lines = 40;
    const total = lines * H;

    for (const height of [total - 0.5, total, total + 0.5]) {
      expect(
        visibleDisassemblyWindow(lines, Number.MAX_VALUE, height),
      ).toEqual({
        first: 0,
        count: lines,
      });
    }
  });

  it('測定できない高さから測定済みに切り替われば、古い位置を再補正する', () => {
    const lines = 100;
    const staleTop = 900 * H;

    const unmeasured = visibleDisassemblyWindow(lines, staleTop, 0);
    const measured = visibleDisassemblyWindow(
      lines,
      staleTop,
      17.5 * H,
    );

    const firstVisible = Math.floor(lines - 17.5);

    expect(measured.first).toBe(firstVisible - EXTRA);
    expect(measured.first).toBeLessThan(unmeasured.first);
    expect(measured.first + measured.count).toBe(lines);
  });

  it('同じ最大位置を超えた有限値では常に同じ範囲になる', () => {
    const lines = 257;
    const height = 9.25 * H;
    const maxTop = lines * H - height;

    const expected = visibleDisassemblyWindow(
      lines,
      maxTop,
      height,
    );

    for (const top of [
      maxTop + 0.25,
      maxTop + H,
      0xFFFF * H,
      Number.MAX_SAFE_INTEGER,
      Number.MAX_VALUE,
    ]) {
      expect(visibleDisassemblyWindow(lines, top, height)).toEqual(
        expected,
      );
    }
  });

  it('部分行を含め、実際に見えるすべての行を必ず描画範囲に含める', () => {
    // 入力数を固定しておく。乱数や終了条件依存のループは使わない。
    const lineCounts = [1, 8, 9, 17, 41, 257, 1024];
    const heights = [
      0.5,
      1,
      H - 0.5,
      H + 0.5,
      9.5 * H,
      40.25 * H,
      1024 * H + 1,
    ];

    for (const lines of lineCounts) {
      for (const height of heights) {
        const total = lines * H;
        const maxTop = Math.max(total - height, 0);

        const positions = [
          -0.5,
          0,
          0.5,
          H - 0.5,
          H,
          H + 0.5,
          maxTop / 2,
          maxTop - 0.5,
          maxTop,
          maxTop + 0.5,
          Number.MAX_VALUE,
        ];

        for (const position of positions) {
          const { first, count } = visibleDisassemblyWindow(
            lines,
            position,
            height,
          );

          const top = Math.min(Math.max(position, 0), maxTop);
          const bottom = Math.min(top + height, total);

          // [top, bottom) と交差する行の範囲。
          const firstVisible = Math.floor(top / H);
          const endVisible = Math.ceil(bottom / H);

          const context = JSON.stringify({
            lines,
            height,
            position,
          });

          expect(Number.isInteger(first), context).toBe(true);
          expect(Number.isInteger(count), context).toBe(true);

          expect(first, context).toBeGreaterThanOrEqual(0);
          expect(count, context).toBeGreaterThan(0);

          expect(first + count, context).toBeLessThanOrEqual(lines);

          expect(first, context).toBeLessThanOrEqual(firstVisible);

          expect(first + count, context).toBeGreaterThanOrEqual(
            endVisible,
          );

          // 表全体を描くような退行も検出する。
          const upperBound = Math.ceil(height / H) + 1 + 2 * EXTRA;

          expect(count, context).toBeLessThanOrEqual(upperBound);
        }
      }
    }
  });
});
