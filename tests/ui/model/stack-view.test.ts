import { describe, expect, it } from 'vitest';
import type { MemoryAccessKind } from '../../../src/ui/model/memory-access';
import {
  STACK_DEFAULT_SP_ROW,
  STACK_ROW_COUNT,
  buildStackRows,
  formatStackOffset,
  nextStackAnchor,
} from '../../../src/ui/model/stack-view';

const NO_ACCESS = new Map<number, MemoryAccessKind>();

/** 指定したアドレスだけ値を持つメモリ（ほかは 0）。 */
function memoryOf(values: Readonly<Record<number, number>>): (address: number) => number {
  return (address) => values[address] ?? 0;
}

describe('定数', () => {
  it('12 行を表示し、範囲を決め直すときは SP を上から 4 行目に置く', () => {
    expect(STACK_ROW_COUNT).toBe(12);
    expect(STACK_DEFAULT_SP_ROW).toBe(3);
  });
});

describe('nextStackAnchor', () => {
  it('前の範囲が無ければ、SP が上から 4 行目に来るように決める', () => {
    expect(nextStackAnchor(undefined, 0x8000)).toBe(0x8006);
    expect(nextStackAnchor(undefined, 0x0000)).toBe(0x0006);
  });

  it('0xFFFF を越えたら、0x0000 側へ回り込む', () => {
    expect(nextStackAnchor(undefined, 0xFFFE)).toBe(0x0004);
    expect(nextStackAnchor(undefined, 0xFFFF)).toBe(0x0005);
  });

  it('SP が範囲の中（上下に 1 行ずつ余裕がある）なら、範囲を動かさない', () => {
    // 0x8006 から 12 行: 0x8006（0 行目）〜 0x7FF0（11 行目）。
    expect(nextStackAnchor(0x8006, 0x8004)).toBe(0x8006); // 1 行目
    expect(nextStackAnchor(0x8006, 0x8000)).toBe(0x8006); // 3 行目
    expect(nextStackAnchor(0x8006, 0x7FFE)).toBe(0x8006); // 4 行目
    expect(nextStackAnchor(0x8006, 0x7FF2)).toBe(0x8006); // 10 行目
  });

  it('SP がいちばん上の行に来たら、決め直す', () => {
    expect(nextStackAnchor(0x8006, 0x8006)).toBe(0x800C);
  });

  it('SP がいちばん下の行に来たら、決め直す', () => {
    expect(nextStackAnchor(0x8006, 0x7FF0)).toBe(0x7FF6);
  });

  it('SP が範囲の外へ出たら、決め直す', () => {
    expect(nextStackAnchor(0x8006, 0x8008)).toBe(0x800E);
    expect(nextStackAnchor(0x8006, 0x7FEE)).toBe(0x7FF4);
    expect(nextStackAnchor(0x8006, 0x4000)).toBe(0x4006);
  });

  it('SP の偶奇が範囲の行とずれたら、決め直す', () => {
    expect(nextStackAnchor(0x8006, 0x8001)).toBe(0x8007);
    expect(nextStackAnchor(0x8006, 0x7FFF)).toBe(0x8005);
  });

  it('範囲が 0x0000 をまたいでいても、中にあれば動かさない', () => {
    // 0x0006 から 12 行: 0x0006、0x0004、0x0002、0x0000、0xFFFE、…、0xFFF0。
    expect(nextStackAnchor(0x0006, 0x0000)).toBe(0x0006);
    expect(nextStackAnchor(0x0006, 0xFFFE)).toBe(0x0006);
    expect(nextStackAnchor(0x0006, 0xFFF2)).toBe(0x0006);
    expect(nextStackAnchor(0x0006, 0xFFF0)).toBe(0xFFF6);
  });

  it('入力は 16bit に丸める', () => {
    expect(nextStackAnchor(undefined, 0x1_8000)).toBe(0x8006);
    expect(nextStackAnchor(0x1_8006, 0x1_8000)).toBe(0x8006);
    expect(nextStackAnchor(0x8006, 0x1_8000)).toBe(0x8006);
  });

  it('PUSH を続けても、SP が下の端に着くまでは範囲が動かない', () => {
    let anchor = nextStackAnchor(undefined, 0x8000);
    const anchors: number[] = [];
    for (let sp = 0x8000; sp >= 0x7FEC; sp -= 2) {
      anchor = nextStackAnchor(anchor, sp);
      anchors.push(anchor);
    }
    // SP = 0x8000 〜 0x7FF2（8 回）は 0x8006 のまま。0x7FF0 で決め直し、その後はまた動かない。
    expect(anchors).toEqual([
      ...Array.from({ length: 8 }, () => 0x8006),
      0x7FF6,
      0x7FF6,
      0x7FF6,
    ]);
  });
});

describe('buildStackRows', () => {
  it('上（大きい番地）から 2 バイトずつ、12 行を作る', () => {
    const rows = buildStackRows(memoryOf({}), 0x8000, 0x8006, NO_ACCESS);
    expect(rows).toHaveLength(12);
    expect(rows.map(({ address }) => address)).toEqual([
      0x8006, 0x8004, 0x8002, 0x8000, 0x7FFE, 0x7FFC, 0x7FFA, 0x7FF8, 0x7FF6, 0x7FF4, 0x7FF2, 0x7FF0,
    ]);
    expect(rows.map(({ offset }) => offset)).toEqual([6, 4, 2, 0, -2, -4, -6, -8, -10, -12, -14, -16]);
    expect(rows.map(({ position }) => position)).toEqual([
      'above', 'above', 'above', 'sp', 'below', 'below', 'below', 'below', 'below', 'below', 'below', 'below',
    ]);
    expect(rows.every(({ wrapsBelow }) => !wrapsBelow)).toBe(true);
    expect(rows.every(({ access }) => access === undefined)).toBe(true);
  });

  it('値はリトルエンディアンの 16bit（番地が下位、番地 + 1 が上位）', () => {
    const peek = memoryOf({ 0x8000: 0x34, 0x8001: 0x12, 0x7FFE: 0xCD, 0x7FFF: 0xAB });
    const rows = buildStackRows(peek, 0x8000, 0x8006, NO_ACCESS);
    expect(rows[3]).toMatchObject({ address: 0x8000, value: 0x1234 });
    expect(rows[4]).toMatchObject({ address: 0x7FFE, value: 0xABCD });
    expect(rows[2]).toMatchObject({ address: 0x8002, value: 0x0000 });
  });

  it('読んだ値は 8bit に丸める', () => {
    const peek = memoryOf({ 0x8000: 0x134, 0x8001: 0x112 });
    expect(buildStackRows(peek, 0x8000, 0x8006, NO_ACCESS)[3]?.value).toBe(0x1234);
  });

  it('SP が範囲の中のどこにあっても、その行が sp になる', () => {
    const rows = buildStackRows(memoryOf({}), 0x7FFA, 0x8006, NO_ACCESS);
    expect(rows.map(({ position }) => position)).toEqual([
      'above', 'above', 'above', 'above', 'above', 'above', 'sp', 'below', 'below', 'below', 'below', 'below',
    ]);
    expect(rows[0]?.offset).toBe(12);
    expect(rows[11]?.offset).toBe(-10);
  });

  it('SP は 16bit に丸める', () => {
    const rows = buildStackRows(memoryOf({}), 0x1_8000, 0x8006, NO_ACCESS);
    expect(rows[3]).toMatchObject({ address: 0x8000, offset: 0, position: 'sp' });
  });

  describe('直前の命令のアクセス', () => {
    it('2 バイトのどちらかに触れていれば、その行に付く', () => {
      const low = buildStackRows(memoryOf({}), 0x8000, 0x8006, new Map([[0x7FFE, 'write']]));
      expect(low.map(({ access }) => access ?? '-')).toEqual([
        '-', '-', '-', '-', 'write', '-', '-', '-', '-', '-', '-', '-',
      ]);
      const high = buildStackRows(memoryOf({}), 0x8000, 0x8006, new Map([[0x7FFF, 'read']]));
      expect(high[4]?.access).toBe('read');
      expect(high[3]?.access).toBeUndefined();
      expect(high[5]?.access).toBeUndefined();
    });

    it('2 バイトで種類が違えば、強いほうを残す', () => {
      const accessMap = new Map<number, MemoryAccessKind>([
        [0x8000, 'read'],
        [0x8001, 'write'],
        [0x7FFE, 'blocked'],
        [0x7FFF, 'fetch'],
      ]);
      const rows = buildStackRows(memoryOf({}), 0x8000, 0x8006, accessMap);
      expect(rows[3]?.access).toBe('write');
      expect(rows[4]?.access).toBe('blocked');
    });
  });

  describe('番地の回り込み', () => {
    it('0x0000 の行のすぐ下で、0xFFFE へ回り込む', () => {
      const peek = memoryOf({ 0xFFFE: 0x0B, 0xFFFF: 0x00, 0x0000: 0x31 });
      const rows = buildStackRows(peek, 0xFFFE, 0x0004, NO_ACCESS);
      expect(rows.map(({ address }) => address).slice(0, 5)).toEqual([0x0004, 0x0002, 0x0000, 0xFFFE, 0xFFFC]);
      expect(rows.map(({ offset }) => offset).slice(0, 5)).toEqual([6, 4, 2, 0, -2]);
      expect(rows.map(({ position }) => position).slice(0, 5)).toEqual(['above', 'above', 'above', 'sp', 'below']);
      expect(rows.map(({ wrapsBelow }) => wrapsBelow)).toEqual([
        false, false, true, false, false, false, false, false, false, false, false, false,
      ]);
      expect(rows[3]?.value).toBe(0x000B);
    });

    it('SP = 0x0000（何も積んでいない）なら、SP より下が 0xFFFE 側になる', () => {
      const rows = buildStackRows(memoryOf({}), 0x0000, 0x0006, NO_ACCESS);
      expect(rows[3]).toMatchObject({ address: 0x0000, offset: 0, position: 'sp', wrapsBelow: true });
      expect(rows[4]).toMatchObject({ address: 0xFFFE, offset: -2, position: 'below', wrapsBelow: false });
      expect(rows[11]).toMatchObject({ address: 0xFFF0, offset: -16, position: 'below' });
    });

    it('奇数の番地: 0x0001 の行のすぐ下で 0xFFFF へ回り込み、0xFFFF の行の上位バイトは 0x0000 から読む', () => {
      const peek = memoryOf({ 0xFFFF: 0x34, 0x0000: 0x12 });
      const rows = buildStackRows(peek, 0xFFFF, 0x0005, new Map([[0x0000, 'fetch']]));
      expect(rows.map(({ address }) => address).slice(0, 4)).toEqual([0x0005, 0x0003, 0x0001, 0xFFFF]);
      expect(rows.map(({ wrapsBelow }) => wrapsBelow).slice(0, 4)).toEqual([false, false, true, false]);
      expect(rows[3]).toMatchObject({ value: 0x1234, position: 'sp', access: 'fetch' });
    });

    it('0x0002 の行の下では回り込まない', () => {
      const rows = buildStackRows(memoryOf({}), 0x0004, 0x000A, NO_ACCESS);
      expect(rows.find(({ address }) => address === 0x0002)?.wrapsBelow).toBe(false);
      expect(rows.find(({ address }) => address === 0x0000)?.wrapsBelow).toBe(true);
    });

    it('いちばん下の行が 0x0000 でも、その下に行が無いので区切りは付けない', () => {
      const even = buildStackRows(memoryOf({}), 0x0010, 0x0016, NO_ACCESS);
      expect(even[11]).toMatchObject({ address: 0x0000, wrapsBelow: false });
      const odd = buildStackRows(memoryOf({}), 0x0011, 0x0017, NO_ACCESS);
      expect(odd[11]).toMatchObject({ address: 0x0001, wrapsBelow: false });
      // 1 行ずれて、0x0000 が下から 2 行目なら付く。
      const shifted = buildStackRows(memoryOf({}), 0x0010, 0x0014, NO_ACCESS);
      expect(shifted[10]).toMatchObject({ address: 0x0000, wrapsBelow: true });
    });
  });
});

describe('formatStackOffset', () => {
  it.each([
    [0, 'SP'],
    [2, 'SP+2'],
    [6, 'SP+6'],
    [-2, 'SP-2'],
    [-16, 'SP-16'],
    [1, 'SP+1'],
    [-1, 'SP-1'],
  ])('%i は %s', (offset, expected) => {
    expect(formatStackOffset(offset)).toBe(expected);
  });
});
