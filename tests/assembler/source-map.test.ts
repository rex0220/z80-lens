import { describe, expect, it } from 'vitest';
import { createSourceMap } from '../../src/assembler';
import type { SourceMapEntry } from '../../src/assembler';

function entry(
  line: number,
  address: number,
  length: number,
  kind: 'code' | 'data' = 'code',
): SourceMapEntry {
  return { line, address, length, kind };
}

describe('createSourceMap: 項目の並び', () => {
  it('アドレスの昇順に並べ替える（渡した配列は変えない）', () => {
    const input = [entry(3, 0x0010, 2), entry(1, 0x0000, 3), entry(2, 0x0003, 1, 'data')];
    const copy = input.map((item) => ({ ...item }));

    const map = createSourceMap(input);

    expect(map.entries).toEqual([
      entry(1, 0x0000, 3),
      entry(2, 0x0003, 1, 'data'),
      entry(3, 0x0010, 2),
    ]);
    expect(input).toEqual(copy);
  });

  it('渡した項目を後から書き換えても影響しない', () => {
    const mutable = { line: 1, address: 0x0000, length: 1, kind: 'code' as const };
    const map = createSourceMap([mutable]);
    mutable.address = 0x1234;
    expect(map.entries).toEqual([entry(1, 0x0000, 1)]);
    expect(map.entryAt(0x0000)).toEqual(entry(1, 0x0000, 1));
  });

  it('返した項目は変更できない', () => {
    const map = createSourceMap([entry(1, 0x0000, 1)]);
    expect(Object.isFrozen(map.entries)).toBe(true);
    expect(Object.isFrozen(map.entries[0])).toBe(true);
  });

  it('空でもよい', () => {
    const map = createSourceMap([]);
    expect(map.entries).toEqual([]);
    expect(map.addressOfLine(1)).toBeUndefined();
    expect(map.entryAt(0x0000)).toBeUndefined();
  });
});

describe('createSourceMap: addressOfLine', () => {
  const map = createSourceMap([
    entry(2, 0x0000, 3),
    entry(4, 0x0003, 1),
    entry(7, 0x8000, 2, 'data'),
  ]);

  it('その行が出力した先頭アドレスを返す', () => {
    expect(map.addressOfLine(2)).toBe(0x0000);
    expect(map.addressOfLine(4)).toBe(0x0003);
    expect(map.addressOfLine(7)).toBe(0x8000);
  });

  it('バイトを出力しない行・存在しない行は undefined', () => {
    for (const line of [0, 1, 3, 5, 6, 8, -1, 1.5, Number.NaN]) {
      expect(map.addressOfLine(line)).toBeUndefined();
    }
  });

  it('1 つの行が複数の項目を持つ場合は、最も小さいアドレス（項目の順序によらない）', () => {
    const forward = createSourceMap([entry(2, 0x0010, 2), entry(2, 0x0020, 2), entry(2, 0x0005, 2)]);
    const backward = createSourceMap([entry(2, 0x0020, 2), entry(2, 0x0010, 2), entry(2, 0x0005, 2)]);
    expect(forward.addressOfLine(2)).toBe(0x0005);
    expect(backward.addressOfLine(2)).toBe(0x0005);
  });
});

describe('createSourceMap: entryAt', () => {
  const first = entry(1, 0x0010, 3);
  const second = entry(2, 0x0013, 1);
  const third = entry(5, 0x0020, 4, 'data');
  const map = createSourceMap([third, first, second]);

  it('範囲の先頭・途中・末尾のアドレスで、その項目を返す', () => {
    expect(map.entryAt(0x0010)).toEqual(first);
    expect(map.entryAt(0x0011)).toEqual(first);
    expect(map.entryAt(0x0012)).toEqual(first);
    expect(map.entryAt(0x0013)).toEqual(second);
    expect(map.entryAt(0x0020)).toEqual(third);
    expect(map.entryAt(0x0023)).toEqual(third);
  });

  it('どの項目にも含まれないアドレスは undefined（前・すき間・後ろ）', () => {
    for (const address of [0x0000, 0x000F, 0x0014, 0x001F, 0x0024, 0xFFFF]) {
      expect(map.entryAt(address)).toBeUndefined();
    }
  });

  it('範囲外・整数でないアドレスは undefined', () => {
    for (const address of [-1, 0x10000, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(map.entryAt(address)).toBeUndefined();
    }
  });

  it('項目の中でも、バイトとバイトの間（小数）のアドレスは undefined', () => {
    const edges = createSourceMap([entry(9, 0x0000, 1), entry(9, 0x0010, 4), entry(9, 0xFFFF, 1)]);
    for (const address of [0x0000, 0x0010, 0x0013, 0xFFFF]) {
      expect(edges.entryAt(address)?.line, String(address)).toBe(9);
    }
    for (const address of [0.5, 0x0010 + 0.5, 0x0012 + 0.25, 0xFFFF + 0.5]) {
      expect(edges.entryAt(address), String(address)).toBeUndefined();
    }
  });

  it('アドレス空間の両端の項目も引ける', () => {
    const edges = createSourceMap([entry(1, 0x0000, 1), entry(2, 0xFFFE, 2)]);
    expect(edges.entryAt(0x0000)).toEqual(entry(1, 0x0000, 1));
    expect(edges.entryAt(0x0001)).toBeUndefined();
    expect(edges.entryAt(0xFFFD)).toBeUndefined();
    expect(edges.entryAt(0xFFFE)).toEqual(entry(2, 0xFFFE, 2));
    expect(edges.entryAt(0xFFFF)).toEqual(entry(2, 0xFFFE, 2));
  });

  it('項目が多くても、全アドレスで総当たりと同じ結果になる', () => {
    // 長さ 1〜4、ときどきすき間のある 2000 項目
    const entries: SourceMapEntry[] = [];
    let address = 0x0003;
    for (let index = 0; index < 2000; index++) {
      const length = (index % 4) + 1;
      entries.push(entry(index + 1, address, length, index % 5 === 0 ? 'data' : 'code'));
      address += length + (index % 7 === 0 ? 3 : 0);
    }
    const large = createSourceMap(entries);

    const expected = new Map<number, SourceMapEntry>();
    for (const item of entries) {
      for (let offset = 0; offset < item.length; offset++) {
        expected.set(item.address + offset, item);
      }
    }
    for (let probe = 0; probe <= address + 8; probe++) {
      if (large.entryAt(probe) !== undefined || expected.has(probe)) {
        expect(large.entryAt(probe), `address ${probe}`).toEqual(expected.get(probe));
      }
    }
    expect(expected.size).toBeGreaterThan(4000);
  });
});

describe('createSourceMap: 不正な項目', () => {
  it.each<{ name: string; entries: SourceMapEntry[] }>([
    { name: '行番号が 0', entries: [entry(0, 0, 1)] },
    { name: '行番号が負', entries: [entry(-1, 0, 1)] },
    { name: '行番号が整数でない', entries: [entry(1.5, 0, 1)] },
    { name: 'アドレスが負', entries: [entry(1, -1, 1)] },
    { name: 'アドレスが 0x10000', entries: [entry(1, 0x10000, 1)] },
    { name: 'アドレスが整数でない', entries: [entry(1, 0.5, 1)] },
    { name: 'バイト数が 0', entries: [entry(1, 0, 0)] },
    { name: 'バイト数が負', entries: [entry(1, 0, -1)] },
    { name: 'バイト数が整数でない', entries: [entry(1, 0, 1.5)] },
    { name: '0xFFFF を越える', entries: [entry(1, 0xFFFF, 2)] },
    { name: '種別が不正', entries: [{ ...entry(1, 0, 1), kind: 'label' as 'code' }] },
    { name: '1 バイト重なる', entries: [entry(1, 0, 3), entry(2, 2, 1)] },
    { name: '同じアドレス', entries: [entry(1, 0x10, 1), entry(2, 0x10, 1)] },
    { name: '含まれる', entries: [entry(2, 1, 1), entry(1, 0, 4)] },
    { name: '2 つ目が不正', entries: [entry(1, 0, 1), entry(2, -5, 1)] },
  ])('$name なら例外になる', ({ entries }) => {
    expect(() => createSourceMap(entries)).toThrow(RangeError);
  });

  it('隣り合う（重ならない）項目、0xFFFF ちょうどで終わる項目は受け付ける', () => {
    const map = createSourceMap([entry(1, 0x0000, 3), entry(2, 0x0003, 1), entry(3, 0xFFFF, 1)]);
    expect(map.entries).toHaveLength(3);
  });
});
