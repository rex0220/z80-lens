import { describe, expect, it } from 'vitest';
import { STANDARD_MEMORY_MAP } from '../../../src/core';
import type { MemoryRegion } from '../../../src/core';
import type { MemoryAccessKind } from '../../../src/ui/model/memory-access';
import {
  MEMORY_BYTES_PER_ROW,
  MEMORY_DEFAULT_VISIBLE_ROWS,
  MEMORY_OVERSCAN_ROWS,
  MEMORY_ROW_COUNT,
  MEMORY_ROW_HEIGHT,
  asciiCharacter,
  buildMemoryRow,
  createRegionLookup,
  parseAddressInput,
  rowOfAddress,
  scrollTopOfRow,
  scrollTopToReveal,
  topAddressOfScroll,
  visibleRowWindow,
} from '../../../src/ui/model/memory-view';
import { namedRegions, rowRegion } from '../../../src/ui/model/memory-view';
import type { MemoryCellKind } from '../../../src/ui/model/memory-view';

/** 枠の高さ: ちょうど 16 行ぶん。 */
const SIXTEEN_ROWS = 16 * MEMORY_ROW_HEIGHT;

describe('定数', () => {
  it('64KB を 16 バイト × 4096 行として扱う', () => {
    expect(MEMORY_BYTES_PER_ROW).toBe(16);
    expect(MEMORY_ROW_COUNT).toBe(4096);
    expect(MEMORY_ROW_HEIGHT).toBe(22);
    expect(MEMORY_DEFAULT_VISIBLE_ROWS).toBe(16);
    expect(MEMORY_OVERSCAN_ROWS).toBe(4);
  });
});

describe('createRegionLookup', () => {
  it('標準のメモリマップ: 0x0000〜0x3FFF が ROM、0x4000〜0xFFFF が RAM', () => {
    const kindOf = createRegionLookup(STANDARD_MEMORY_MAP);
    expect(kindOf(0x0000)).toBe('rom');
    expect(kindOf(0x3FFF)).toBe('rom');
    expect(kindOf(0x4000)).toBe('ram');
    expect(kindOf(0xFFFF)).toBe('ram');
  });

  it('どの領域にも入らないアドレスは unmapped（領域の先頭は含み、終わりは含まない）', () => {
    const regions: MemoryRegion[] = [
      { start: 0x1000, size: 0x0100, kind: 'rom' },
      { start: 0x8000, size: 0x0010, kind: 'ram' },
    ];
    const kindOf = createRegionLookup(regions);
    expect(kindOf(0x0FFF)).toBe('unmapped');
    expect(kindOf(0x1000)).toBe('rom');
    expect(kindOf(0x10FF)).toBe('rom');
    expect(kindOf(0x1100)).toBe('unmapped');
    expect(kindOf(0x7FFF)).toBe('unmapped');
    expect(kindOf(0x8000)).toBe('ram');
    expect(kindOf(0x800F)).toBe('ram');
    expect(kindOf(0x8010)).toBe('unmapped');
  });

  it('領域が無ければ、すべて unmapped', () => {
    expect(createRegionLookup([])(0x0000)).toBe('unmapped');
  });
});

describe('asciiCharacter', () => {
  it.each([
    [0x00, '.'],
    [0x1F, '.'],
    [0x20, ' '],
    [0x30, '0'],
    [0x41, 'A'],
    [0x7E, '~'],
    [0x7F, '.'],
    [0x80, '.'],
    [0xFF, '.'],
  ])('0x%s は %j', (value, expected) => {
    expect(asciiCharacter(value)).toBe(expected);
  });
});

describe('buildMemoryRow', () => {
  const kindOf = createRegionLookup(STANDARD_MEMORY_MAP);
  const NO_ACCESS = new Map<number, MemoryAccessKind>();
  /** アドレスの下位 8bit に 0x40 を足した値（0x4000 の行なら "@ABC…"）。 */
  const peek = (address: number): number => ((address & 0x0F) + 0x40) & 0xFF;

  it('行の先頭のアドレス、16 個のセル、ASCII の欄を作る', () => {
    const row = buildMemoryRow(peek, kindOf, NO_ACCESS, 0x400);
    expect(row.address).toBe(0x4000);
    expect(row.cells).toHaveLength(16);
    expect(row.cells.map(({ address }) => address)).toEqual(
      Array.from({ length: 16 }, (_, offset) => 0x4000 + offset),
    );
    expect(row.cells.map(({ value }) => value)).toEqual(
      Array.from({ length: 16 }, (_, offset) => 0x40 + offset),
    );
    expect(row.cells.every(({ kind }) => kind === 'ram')).toBe(true);
    expect(row.cells.every(({ access }) => access === undefined)).toBe(true);
    expect(row.ascii).toBe('@ABCDEFGHIJKLMNO');
  });

  it('最初の行と最後の行', () => {
    expect(buildMemoryRow(peek, kindOf, NO_ACCESS, 0).address).toBe(0x0000);
    const last = buildMemoryRow(peek, kindOf, NO_ACCESS, MEMORY_ROW_COUNT - 1);
    expect(last.address).toBe(0xFFF0);
    expect(last.cells.at(-1)?.address).toBe(0xFFFF);
  });

  it('値は 8bit に丸め、表示できない文字は "." にする', () => {
    const row = buildMemoryRow((address) => (address === 0x0001 ? 0x141 : 0x00), kindOf, NO_ACCESS, 0);
    expect(row.cells[1]?.value).toBe(0x41);
    expect(row.ascii).toBe('.A..............');
  });

  it('セルごとに、領域の種類と直前の命令のアクセスを持つ', () => {
    const mixed = (address: number): MemoryCellKind =>
      address < 0x0004 ? 'rom' : address < 0x0008 ? 'ram' : 'unmapped';
    const accessMap = new Map<number, MemoryAccessKind>([
      [0x0000, 'fetch'],
      [0x0005, 'read'],
      [0x0006, 'write'],
      [0x000F, 'blocked'],
      [0x0010, 'write'],
    ]);
    const row = buildMemoryRow(peek, mixed, accessMap, 0);
    expect(row.cells.map(({ kind }) => kind)).toEqual([
      ...Array.from({ length: 4 }, () => 'rom'),
      ...Array.from({ length: 4 }, () => 'ram'),
      ...Array.from({ length: 8 }, () => 'unmapped'),
    ]);
    expect(row.cells.map(({ access }) => access ?? '-')).toEqual([
      'fetch', '-', '-', '-', '-', 'read', 'write', '-', '-', '-', '-', '-', '-', '-', '-', 'blocked',
    ]);
  });

  describe('signature（行を描き直すかどうかの判定に使う）', () => {
    const base = buildMemoryRow(peek, kindOf, NO_ACCESS, 0x400).signature;

    it('内容が同じなら同じ', () => {
      expect(buildMemoryRow(peek, kindOf, new Map(), 0x400).signature).toBe(base);
    });

    it.each([0x4000, 0x4007, 0x400F])('値が 1 バイト変われば変わる（0x%s）', (changed) => {
      const other = (address: number): number => (address === changed ? 0x99 : peek(address));
      expect(buildMemoryRow(other, kindOf, NO_ACCESS, 0x400).signature).not.toBe(base);
    });

    it('0x01 と 0x10 のように、桁の並びだけが違う値も区別する', () => {
      const one = buildMemoryRow((address) => (address === 0x4000 ? 0x01 : 0x10), kindOf, NO_ACCESS, 0x400);
      const other = buildMemoryRow((address) => (address === 0x4000 ? 0x10 : 0x01), kindOf, NO_ACCESS, 0x400);
      expect(one.signature).not.toBe(other.signature);
    });

    it.each<MemoryAccessKind>(['fetch', 'read', 'write', 'blocked'])(
      'アクセス（%s）が付けば変わり、種類ごとに違う',
      (kind) => {
        const signatures = (['fetch', 'read', 'write', 'blocked'] as const).map(
          (each) => buildMemoryRow(peek, kindOf, new Map([[0x4003, each]]), 0x400).signature,
        );
        const signature = buildMemoryRow(peek, kindOf, new Map([[0x4003, kind]]), 0x400).signature;
        expect(signature).not.toBe(base);
        expect(signatures.filter((each) => each === signature)).toHaveLength(1);
      },
    );

    it('領域の種類が変われば変わり、種類ごとに違う', () => {
      const signatures = (['rom', 'ram', 'unmapped'] as const).map(
        (kind) => buildMemoryRow(peek, () => kind, NO_ACCESS, 0x400).signature,
      );
      expect(new Set(signatures).size).toBe(3);
    });

    it('ほかの行のアクセスでは変わらない', () => {
      expect(buildMemoryRow(peek, kindOf, new Map([[0x4010, 'write']]), 0x400).signature).toBe(base);
    });
  });
});

describe('topAddressOfScroll', () => {
  it('枠のいちばん上に見えている行の、先頭の番地', () => {
    expect(topAddressOfScroll(0)).toBe(0x0000);
    expect(topAddressOfScroll(MEMORY_ROW_HEIGHT - 1)).toBe(0x0000);
    expect(topAddressOfScroll(MEMORY_ROW_HEIGHT)).toBe(0x0010);
    expect(topAddressOfScroll(MEMORY_ROW_HEIGHT * 0x800 + 3)).toBe(0x8000);
  });

  it('端を越える値・数でない値は、端に寄せる', () => {
    expect(topAddressOfScroll(-100)).toBe(0x0000);
    expect(topAddressOfScroll(Number.NaN)).toBe(0x0000);
    expect(topAddressOfScroll(MEMORY_ROW_HEIGHT * 0x2000)).toBe(0xFFF0);
    expect(topAddressOfScroll(Number.POSITIVE_INFINITY)).toBe(0x0000);
  });
});

describe('visibleRowWindow', () => {
  it('高さが測れなければ、16 行と、後ろの余分の 4 行', () => {
    expect(visibleRowWindow(0, 0)).toEqual({ first: 0, count: 20 });
  });

  it.each([Number.NaN, -1, Number.POSITIVE_INFINITY])('高さが %d のときも、測れない扱い', (height) => {
    expect(visibleRowWindow(0, height)).toEqual({ first: 0, count: 20 });
  });

  it('高さから見えている行数を決める（端数の行と、スクロール途中の 1 行を足す）', () => {
    // 16 行ちょうど: 16 + 1 行、後ろの余分 4 行。
    expect(visibleRowWindow(0, SIXTEEN_ROWS)).toEqual({ first: 0, count: 21 });
    // 1 ピクセルでも越えれば、もう 1 行。
    expect(visibleRowWindow(0, SIXTEEN_ROWS + 1)).toEqual({ first: 0, count: 22 });
    expect(visibleRowWindow(0, 1)).toEqual({ first: 0, count: 6 });
  });

  it('スクロール位置の行から、前後に余分を付ける', () => {
    expect(visibleRowWindow(100 * MEMORY_ROW_HEIGHT, SIXTEEN_ROWS)).toEqual({ first: 96, count: 25 });
  });

  it('行の途中までスクロールしていても、その行から始める', () => {
    expect(visibleRowWindow(100 * MEMORY_ROW_HEIGHT - 1, SIXTEEN_ROWS).first).toBe(95);
    expect(visibleRowWindow(100 * MEMORY_ROW_HEIGHT + 21, SIXTEEN_ROWS).first).toBe(96);
    expect(visibleRowWindow(101 * MEMORY_ROW_HEIGHT, SIXTEEN_ROWS).first).toBe(97);
  });

  it('先頭の近くでは、前の余分を 0 行目で止める', () => {
    expect(visibleRowWindow(2 * MEMORY_ROW_HEIGHT, SIXTEEN_ROWS)).toEqual({ first: 0, count: 23 });
    expect(visibleRowWindow(4 * MEMORY_ROW_HEIGHT, SIXTEEN_ROWS)).toEqual({ first: 0, count: 25 });
    expect(visibleRowWindow(5 * MEMORY_ROW_HEIGHT, SIXTEEN_ROWS)).toEqual({ first: 1, count: 25 });
  });

  it('末尾の近くでは、最後の行（4095 行目）で止める', () => {
    // 4080 行目がいちばん上: 4076 行目から最後まで。
    expect(visibleRowWindow(4080 * MEMORY_ROW_HEIGHT, SIXTEEN_ROWS)).toEqual({ first: 4076, count: 20 });
    expect(visibleRowWindow(4095 * MEMORY_ROW_HEIGHT, SIXTEEN_ROWS)).toEqual({ first: 4091, count: 5 });
  });

  it('範囲の外のスクロール位置は、端に寄せる', () => {
    expect(visibleRowWindow(-500, SIXTEEN_ROWS)).toEqual({ first: 0, count: 21 });
    expect(visibleRowWindow(Number.NaN, SIXTEEN_ROWS)).toEqual({ first: 0, count: 21 });
    expect(visibleRowWindow(Number.POSITIVE_INFINITY, SIXTEEN_ROWS)).toEqual({ first: 0, count: 21 });
    expect(visibleRowWindow(10_000_000, SIXTEEN_ROWS)).toEqual({ first: 4091, count: 5 });
  });

  it('どの位置でも、範囲は 0〜4095 行目に収まる', () => {
    for (let scrollTop = 0; scrollTop <= MEMORY_ROW_COUNT * MEMORY_ROW_HEIGHT; scrollTop += 997) {
      const { first, count } = visibleRowWindow(scrollTop, SIXTEEN_ROWS);
      expect(first).toBeGreaterThanOrEqual(0);
      expect(count).toBeGreaterThan(0);
      expect(first + count).toBeLessThanOrEqual(MEMORY_ROW_COUNT);
    }
  });
});

describe('rowOfAddress', () => {
  it.each([
    [0x0000, 0],
    [0x000F, 0],
    [0x0010, 1],
    [0x4005, 0x400],
    [0xFFF0, 4095],
    [0xFFFF, 4095],
    [0x1_0000, 0],
    [-1, 4095],
  ])('アドレス %i は %i 行目', (address, row) => {
    expect(rowOfAddress(address)).toBe(row);
  });
});

describe('scrollTopOfRow', () => {
  it.each([
    [0, 0],
    [1, 22],
    [0x400, 0x400 * 22],
    [4095, 4095 * 22],
    [4096, 4095 * 22],
    [-2, 0],
  ])('%i 行目は %i', (row, expected) => {
    expect(scrollTopOfRow(row)).toBe(expected);
  });
});

describe('scrollTopToReveal', () => {
  // 10 行目がいちばん上で、16 行が見えている（10〜25 行目）。
  const TOP = 10 * MEMORY_ROW_HEIGHT;

  it('見えている行なら undefined（動かさない）', () => {
    expect(scrollTopToReveal(0x00A0, TOP, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x00AF, TOP, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x0190, TOP, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x019F, TOP, SIXTEEN_ROWS)).toBeUndefined();
  });

  it('上に外れていたら、その行の 2 行上をいちばん上にする', () => {
    expect(scrollTopToReveal(0x009F, TOP, SIXTEEN_ROWS)).toBe(7 * MEMORY_ROW_HEIGHT);
    expect(scrollTopToReveal(0x0030, TOP, SIXTEEN_ROWS)).toBe(1 * MEMORY_ROW_HEIGHT);
  });

  it('下に外れていたら、その行の 2 行上をいちばん上にする', () => {
    expect(scrollTopToReveal(0x01A0, TOP, SIXTEEN_ROWS)).toBe(24 * MEMORY_ROW_HEIGHT);
    expect(scrollTopToReveal(0x4005, TOP, SIXTEEN_ROWS)).toBe(0x3FE * MEMORY_ROW_HEIGHT);
    expect(scrollTopToReveal(0xFFFE, TOP, SIXTEEN_ROWS)).toBe(4093 * MEMORY_ROW_HEIGHT);
  });

  it('先頭の 2 行は、0 より上へは行かない', () => {
    expect(scrollTopToReveal(0x0000, TOP, SIXTEEN_ROWS)).toBe(0);
    expect(scrollTopToReveal(0x0010, TOP, SIXTEEN_ROWS)).toBe(0);
    expect(scrollTopToReveal(0x0020, TOP, SIXTEEN_ROWS)).toBe(0);
  });

  it('上の端が欠けている行は、見えていない扱い', () => {
    // 10 行目が 1 ピクセルだけ隠れている: 11 行目からが見えている行。
    expect(scrollTopToReveal(0x00A0, TOP + 1, SIXTEEN_ROWS)).toBe(8 * MEMORY_ROW_HEIGHT);
    expect(scrollTopToReveal(0x00B0, TOP + 1, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x01B0, TOP + 1, SIXTEEN_ROWS)).toBe(25 * MEMORY_ROW_HEIGHT);
  });

  it('行の途中までスクロールしているとき、下の端が欠けている行も、見えていない扱い', () => {
    // 見えている範囲は TOP + 1 から 16 行ぶん: 25 行目までが全体で、26 行目は上の 1 ピクセルだけ。
    expect(scrollTopToReveal(0x0190, TOP + 1, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x01A0, TOP + 1, SIXTEEN_ROWS)).toBe(24 * MEMORY_ROW_HEIGHT);
    // 26 行目の下の端まで、ちょうど入る。
    expect(scrollTopToReveal(0x01A0, TOP + MEMORY_ROW_HEIGHT, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x01A0, TOP + MEMORY_ROW_HEIGHT - 1, SIXTEEN_ROWS)).toBe(24 * MEMORY_ROW_HEIGHT);
    // 高さが測れないとき（16 行とみなす）も同じ。
    expect(scrollTopToReveal(0x01A0, TOP + 1, 0)).toBe(24 * MEMORY_ROW_HEIGHT);
    expect(scrollTopToReveal(0x0190, TOP + 1, 0)).toBeUndefined();
  });

  it('高さに端数があれば、全体が見えている行だけを数える', () => {
    expect(scrollTopToReveal(0x0190, TOP, SIXTEEN_ROWS + 21)).toBeUndefined();
    expect(scrollTopToReveal(0x01A0, TOP, SIXTEEN_ROWS + 21)).toBe(24 * MEMORY_ROW_HEIGHT);
    expect(scrollTopToReveal(0x01A0, TOP, SIXTEEN_ROWS + 22)).toBeUndefined();
  });

  // スクロールの位置と高さの、両方に端数があるとき（実際のブラウザの高さは、行の高さの倍数とは限らない）。
  // 26 行目の下の端は 27 行ぶん。見えている範囲の下の端（位置 + 高さ）と、ピクセルで比べる。
  const ROW_26_BOTTOM = 27 * MEMORY_ROW_HEIGHT;
  it.each([1, 5, 11, 21, 0.25, 21.75])('位置の端数が %d px で、高さの端数と打ち消し合って、下の端にちょうど届く', (offset) => {
    const top = TOP + offset;
    const height = ROW_26_BOTTOM - top;
    expect(Number.isInteger(height / MEMORY_ROW_HEIGHT)).toBe(false);
    expect(scrollTopToReveal(0x01A0, top, height)).toBeUndefined();
    expect(scrollTopToReveal(0x01A0, top, height + 1)).toBeUndefined();
    expect(scrollTopToReveal(0x01A0, top, height - 1)).toBe(24 * MEMORY_ROW_HEIGHT);
    expect(scrollTopToReveal(0x01A0, top, height - 0.25)).toBe(24 * MEMORY_ROW_HEIGHT);
  });

  it('表の最後の行でも、高さの端数を切り捨てない', () => {
    const top = (0xFFF - 16) * MEMORY_ROW_HEIGHT + 1;
    const height = 0x1000 * MEMORY_ROW_HEIGHT - top;
    expect(scrollTopToReveal(0xFFFF, top, height)).toBeUndefined();
    expect(scrollTopToReveal(0xFFFF, top, height - 1)).toBe((0xFFF - 2) * MEMORY_ROW_HEIGHT);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    '高さが測れない（%d）ときは、16 行が見えているとみなす',
    (height) => {
      expect(scrollTopToReveal(0x0190, TOP, height)).toBeUndefined();
      expect(scrollTopToReveal(0x01A0, TOP, height)).toBe(24 * MEMORY_ROW_HEIGHT);
    },
  );

  it('1 行ぶんに満たない高さでも、いちばん上の行は見えている扱い', () => {
    expect(scrollTopToReveal(0x00A0, TOP, 10)).toBeUndefined();
    expect(scrollTopToReveal(0x00B0, TOP, 10)).toBe(9 * MEMORY_ROW_HEIGHT);
    // 行の途中までスクロールしていれば、どの行も全体は入らない。
    expect(scrollTopToReveal(0x00B0, TOP + 1, 10)).toBe(9 * MEMORY_ROW_HEIGHT);
  });

  it('アドレスは 16bit に丸める', () => {
    expect(scrollTopToReveal(0x1_00A0, TOP, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x1_01A0, TOP, SIXTEEN_ROWS)).toBe(24 * MEMORY_ROW_HEIGHT);
  });

  it('負のスクロール位置は 0 として扱う', () => {
    expect(scrollTopToReveal(0x0000, -50, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x00F0, -50, SIXTEEN_ROWS)).toBeUndefined();
    expect(scrollTopToReveal(0x0100, -50, SIXTEEN_ROWS)).toBe(14 * MEMORY_ROW_HEIGHT);
  });
});

describe('parseAddressInput', () => {
  it.each([
    ['4000', 0x4000],
    ['  4000  ', 0x4000],
    ['0x4000', 0x4000],
    ['0X4000', 0x4000],
    ['$4000', 0x4000],
    ['4000h', 0x4000],
    ['4000H', 0x4000],
    ['ff', 0x00FF],
    ['FfFe', 0xFFFE],
    ['0', 0x0000],
    ['0000', 0x0000],
    ['FFFF', 0xFFFF],
    ['10', 0x0010],
    ['0xA', 0x000A],
  ])('%j は %i', (text, expected) => {
    expect(parseAddressInput(text)).toBe(expected);
  });

  it.each(['', '   ', 'g', '40g0', '10000', '0x', '$', 'h', '-1', '40 00', '4000,', '0x10000', '#4000', '12.5'])(
    '%j は読めない',
    (text) => {
      expect(parseAddressInput(text)).toBeUndefined();
    },
  );
});

describe('rowRegion・namedRegions（lrexos モードの番地の領域。docs/architecture.md S4b-7・S4b-12）', () => {
  // 要件: Stage 4b の Z-07（メモリのパネルの領域の名前）。
  it('lrexos モード: 行の先頭の番地の領域。境（0x00F0/0x0100、0x9FF0/0xA000、0xEFF0/0xF000、0xFBF0/0xFC00）と両端', () => {
    expect(
      [0x0000, 0x00F0, 0x0100, 0x9FF0, 0xA000, 0xEFF0, 0xF000, 0xFBF0, 0xFC00, 0xFFF0].map((address) =>
        rowRegion(address, 'lrexos'),
      ),
    ).toEqual([
      'zero-page',
      'zero-page',
      'application',
      'application',
      'os-code',
      'os-code',
      'os-data',
      'os-data',
      'os-stack',
      'os-stack',
    ]);
  });

  it('ほかのモードでは undefined（「領域」の列は、今のまま種類を出す）', () => {
    expect(rowRegion(0xF000, 'standard')).toBeUndefined();
    expect(rowRegion(0x0000, 'cpm')).toBeUndefined();
  });

  it('跳ぶボタン: lrexos モードは 5 つの領域（先頭の番地の順）。ほかのモードは undefined', () => {
    expect(namedRegions('lrexos')?.map(({ name, start }) => [name, start])).toEqual([
      ['zero-page', 0x0000],
      ['application', 0x0100],
      ['os-code', 0xA000],
      ['os-data', 0xF000],
      ['os-stack', 0xFC00],
    ]);
    expect(namedRegions('standard')).toBeUndefined();
    expect(namedRegions('cpm')).toBeUndefined();
  });
});
