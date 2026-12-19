import { describe, expect, it } from 'vitest';
import {
  DEBUG_LAYOUT,
  MODE_SLOTS,
  activeSlot,
  chooseShape,
  layoutProblems,
  regionOf,
  selectSlot,
  shapeQuery,
  gridLines,
  placeSlots,
  tabKeyTarget,
  visibleSlots,
} from '../../../src/ui/model/layout';
import type { BoardMode, LayoutDef, RegionDef, ShapeDef, SlotId } from '../../../src/ui/model/layout';

// 画面の並びの定義の表と、どの並びを使うかの判定（docs/architecture.md SU2-3 (g)・(h)）。

const MODES: readonly BoardMode[] = ['standard', 'cpm'];

function shape(id: 'wide' | 'medium'): ShapeDef {
  const found = DEBUG_LAYOUT.shapes.find((candidate) => candidate.id === id);
  if (found === undefined) {
    throw new Error(`no shape ${id}`);
  }
  return found;
}

function region(of: ShapeDef, id: string): RegionDef {
  const found = of.regions.find((candidate) => candidate.id === id);
  if (found === undefined) {
    throw new Error(`no region ${id}`);
  }
  return found;
}

/** 表の写しを、少し変えたものを作る（もとの表は変えない）。 */
function changed(edit: (shapes: ShapeDef[]) => ShapeDef[]): LayoutDef {
  return { id: DEBUG_LAYOUT.id, shapes: edit(DEBUG_LAYOUT.shapes.map((each) => ({ ...each }))) };
}

function withRegions(id: 'wide' | 'medium', edit: (regions: RegionDef[]) => RegionDef[]): LayoutDef {
  return changed((shapes) =>
    shapes.map((each) => (each.id === id ? { ...each, regions: edit(each.regions.map((r) => ({ ...r }))) } : each)),
  );
}

describe('デバッグ用の並びの表', () => {
  it('表に誤りは無い', () => {
    expect(layoutProblems(DEBUG_LAYOUT)).toEqual([]);
  });

  it('形は 2 つ。3 列（幅 96rem 以上）が先で、2 列（幅 80rem 以上）が後。どちらも高さ 50rem 以上', () => {
    expect(DEBUG_LAYOUT.shapes.map((each) => [each.id, each.minWidthRem, each.minHeightRem, each.columnCount])).toEqual([
      ['wide', 96, 50, 3],
      ['medium', 80, 50, 2],
    ]);
  });

  it('列の幅は、縦に積む並びのコードの段と同じ（逆アセンブル 22rem、フラグとレジスタ 39rem）', () => {
    expect(shape('wide').columns).toBe('minmax(0, 1fr) 22rem 39rem');
    expect(shape('medium').columns).toBe('minmax(0, 1fr) 39rem');
  });

  it('行は、解説の高さの 1 行と、残り（3 列は 2 つに分ける）', () => {
    expect(shape('wide').rows).toBe('fit-content(45%) minmax(0, 1fr) minmax(0, 1fr)');
    expect(shape('wide').rowCount).toBe(3);
    expect(shape('medium').rows).toBe('fit-content(45%) minmax(0, 1fr)');
    expect(shape('medium').rowCount).toBe(2);
  });

  it.each(MODES)('モードの置き場所は 9 つで、どの形でも、ちょうど 1 回ずつ割り当てられている（%s）', (mode) => {
    expect(MODE_SLOTS[mode]).toHaveLength(9);
    for (const each of DEBUG_LAYOUT.shapes) {
      const assigned = each.regions.flatMap((r) => r.slots[mode]);
      expect([...assigned].sort()).toEqual([...MODE_SLOTS[mode]].sort());
    }
  });

  it('画面とキーは標準モードだけ、ディスクは CP/M モードだけ', () => {
    expect(MODE_SLOTS.standard).toContain('screen');
    expect(MODE_SLOTS.standard).not.toContain('disk');
    expect(MODE_SLOTS.cpm).toContain('disk');
    expect(MODE_SLOTS.cpm).not.toContain('screen');
  });

  it('3 列の区画の場所と、割り当て', () => {
    const wide = shape('wide');
    expect(wide.regions.map((r) => [r.id, r.column, r.row])).toEqual([
      ['explain', [1, 2], [1, 2]],
      ['main', [1, 2], [2, 4]],
      ['code', [2, 3], [1, 3]],
      ['side', [2, 3], [3, 4]],
      ['cpu', [3, 4], [1, 4]],
    ]);
    expect(region(wide, 'main').slots).toEqual({
      standard: ['source', 'terminal', 'memory', 'screen'],
      cpm: ['terminal', 'memory', 'disk', 'source'],
    });
    expect(region(wide, 'code').slots).toEqual({ standard: ['disassembly'], cpm: ['disassembly'] });
    expect(region(wide, 'side').slots).toEqual({ standard: ['stack', 'devices'], cpm: ['stack', 'devices'] });
    expect(region(wide, 'cpu').slots).toEqual({ standard: ['cpu'], cpm: ['cpu'] });
  });

  it('2 列の区画の場所と、割り当て', () => {
    const medium = shape('medium');
    expect(medium.regions.map((r) => [r.id, r.column, r.row])).toEqual([
      ['explain', [1, 2], [1, 2]],
      ['main', [1, 2], [2, 3]],
      ['cpu', [2, 3], [1, 3]],
    ]);
    expect(region(medium, 'main').slots).toEqual({
      standard: ['source', 'disassembly', 'terminal', 'memory', 'stack', 'devices', 'screen'],
      cpm: ['terminal', 'disassembly', 'memory', 'stack', 'devices', 'disk', 'source'],
    });
  });
});

describe('表を確かめる関数', () => {
  it('置き場所が抜けていたら、誤り', () => {
    const broken = withRegions('wide', (regions) =>
      regions.map((r) => (r.id === 'side' ? { ...r, slots: { standard: ['stack'], cpm: ['stack', 'devices'] } } : r)),
    );
    expect(layoutProblems(broken)).toEqual(['debug/wide: devices is assigned 0 times in standard mode']);
  });

  it('置き場所が 2 回あったら、誤り', () => {
    const broken = withRegions('medium', (regions) =>
      regions.map((r) => (r.id === 'cpu' ? { ...r, slots: { standard: ['cpu'], cpm: ['cpu', 'stack'] } } : r)),
    );
    expect(layoutProblems(broken)).toEqual(['debug/medium: stack is assigned 2 times in cpm mode']);
  });

  it('ほかのモードの置き場所があったら、誤り', () => {
    const broken = withRegions('wide', (regions) =>
      regions.map((r) =>
        r.id === 'side' ? { ...r, slots: { standard: ['stack', 'devices', 'disk'], cpm: ['stack', 'devices'] } } : r,
      ),
    );
    expect(layoutProblems(broken)).toEqual(['debug/wide: disk does not exist in standard mode']);
  });

  it('区画が重なっていたら、誤り', () => {
    const broken = withRegions('wide', (regions) =>
      regions.map((r) => (r.id === 'side' ? { ...r, row: [2, 4] as const } : r)),
    );
    expect(layoutProblems(broken)).toEqual(['debug/wide/side: overlaps code']);
  });

  it('となり合う区画（線を共にするだけ）は、重なりではない', () => {
    // 表そのものが、となり合う区画でできている。
    expect(layoutProblems(DEBUG_LAYOUT).filter((problem) => problem.includes('overlaps'))).toEqual([]);
  });

  it.each([
    ['列が格子の外（終わりが大きい）', { column: [3, 5] as const }, 'debug/wide/cpu: column out of the grid'],
    ['列が格子の外（始まりが 0）', { column: [0, 4] as const }, 'debug/wide/cpu: column out of the grid'],
    ['列の向きが逆', { column: [4, 3] as const }, 'debug/wide/cpu: column out of the grid'],
    ['列の幅が 0', { column: [3, 3] as const }, 'debug/wide/cpu: column out of the grid'],
    ['行が格子の外（終わりが大きい）', { row: [1, 5] as const }, 'debug/wide/cpu: row out of the grid'],
    ['行が格子の外（始まりが 0）', { row: [0, 4] as const }, 'debug/wide/cpu: row out of the grid'],
    ['行の高さが 0', { row: [2, 2] as const }, 'debug/wide/cpu: row out of the grid'],
  ])('%s は、誤り', (_name, patch, problem) => {
    const broken = withRegions('wide', (regions) => regions.map((r) => (r.id === 'cpu' ? { ...r, ...patch } : r)));
    expect(layoutProblems(broken)).toContain(problem);
  });

  it('格子の端ちょうどまでの区画は、誤りではない', () => {
    // cpu は、列 3〜4（3 列の最後）、行 1〜4（3 行の全部）。
    expect(region(shape('wide'), 'cpu')).toMatchObject({ column: [3, 4], row: [1, 4] });
    expect(layoutProblems(DEBUG_LAYOUT)).toEqual([]);
  });

  it('同じ名前の区画が 2 つあったら、誤り', () => {
    const broken = withRegions('medium', (regions) => regions.map((r) => (r.id === 'cpu' ? { ...r, id: 'main' } : r)));
    expect(layoutProblems(broken)).toEqual(['debug/medium/main: same id twice']);
  });

  it('空の区画があったら、誤り', () => {
    const broken = withRegions('medium', (regions) =>
      regions.map((r) => (r.id === 'cpu' ? { ...r, slots: { standard: ['cpu'], cpm: [] } } : r)),
    );
    expect(layoutProblems(broken)).toEqual([
      'debug/medium: cpu is assigned 0 times in cpm mode',
      'debug/medium/cpu: empty in cpm mode',
    ]);
  });

  it('前の形に隠れて、選ばれない形があったら、誤り', () => {
    const reversed = changed((shapes) => [...shapes].reverse());
    expect(layoutProblems(reversed)).toEqual(['debug/wide: never chosen (medium comes first)']);
    // 幅が同じでも、高さが低ければ、選ばれうる。
    const lower = changed((shapes) => [...shapes].reverse().map((s) => (s.id === 'wide' ? { ...s, minHeightRem: 40 } : s)));
    expect(layoutProblems(lower)).toEqual([]);
  });
});

describe('画面の大きさから、形を選ぶ', () => {
  // 幅と高さは rem。16 px の文字の大きさで、96rem = 1536 px、80rem = 1280 px、50rem = 800 px。
  it.each([
    [96, 50, 'wide'],
    [120, 67.5, 'wide'],
    [95.9375, 50, 'medium'], // 1535 px
    [80, 50, 'medium'],
    [79.9375, 50, undefined], // 1279 px
    [96, 49.9375, undefined], // 高さ 799 px
    [80, 49.9375, undefined],
    [200, 49, undefined],
    [64, 100, undefined],
    [0, 0, undefined],
  ])('幅 %f rem・高さ %f rem → %s', (width, height, expected) => {
    expect(chooseShape(DEBUG_LAYOUT, width, height)?.id).toBe(expected);
  });

  it('文字の大きさを 20 px にしている利用者では、境目が 1.25 倍（3 列は 1920 px から）', () => {
    const rem = (px: number): number => px / 20;
    expect(chooseShape(DEBUG_LAYOUT, rem(1919), rem(1000))?.id).toBe('medium');
    expect(chooseShape(DEBUG_LAYOUT, rem(1920), rem(1000))?.id).toBe('wide');
    expect(chooseShape(DEBUG_LAYOUT, rem(1920), rem(999))?.id).toBeUndefined();
  });

  it('初めに当てはまった形を返す（表の順）', () => {
    const reversed = changed((shapes) => [...shapes].reverse());
    expect(chooseShape(reversed, 120, 60)?.id).toBe('medium');
  });

  it('CSS の問い合わせの文', () => {
    expect(shapeQuery(shape('wide'))).toBe('(min-width: 96rem) and (min-height: 50rem)');
    expect(shapeQuery(shape('medium'))).toBe('(min-width: 80rem) and (min-height: 50rem)');
  });
});

describe('区画の中の切り替え', () => {
  const wide = shape('wide');
  const medium = shape('medium');

  it('始めは、区画の初めの置き場所（標準モードはソース、CP/M モードはターミナル）', () => {
    expect(activeSlot(region(wide, 'main'), 'standard', [])).toBe('source');
    expect(activeSlot(region(wide, 'main'), 'cpm', [])).toBe('terminal');
    expect(activeSlot(region(wide, 'side'), 'standard', [])).toBe('stack');
    expect(activeSlot(region(medium, 'main'), 'standard', [])).toBe('source');
    expect(activeSlot(region(medium, 'main'), 'cpm', [])).toBe('terminal');
  });

  it('選んだものが、選ばれる。区画ごとに別', () => {
    const recent = selectSlot(selectSlot([], 'memory'), 'devices');
    expect(recent).toEqual(['devices', 'memory']);
    expect(activeSlot(region(wide, 'main'), 'standard', recent)).toBe('memory');
    expect(activeSlot(region(wide, 'side'), 'standard', recent)).toBe('devices');
  });

  it('同じ区画で選び直すと、新しいほうが選ばれる', () => {
    const recent = selectSlot(selectSlot(selectSlot([], 'memory'), 'terminal'), 'memory');
    expect(recent).toEqual(['memory', 'terminal']);
    expect(activeSlot(region(wide, 'main'), 'standard', recent)).toBe('memory');
  });

  it('同じものを続けて選んでも、並びは変わらない（同じ配列を返す）', () => {
    const recent = selectSlot([], 'memory');
    expect(selectSlot(recent, 'memory')).toBe(recent);
  });

  it('そのモードに無い置き場所は、数えない', () => {
    // 標準モードで「画面とキー」を選んだ並びを、CP/M モードで使っても、ターミナルが選ばれる。
    expect(activeSlot(region(wide, 'main'), 'cpm', ['screen'])).toBe('terminal');
    expect(activeSlot(region(wide, 'main'), 'standard', ['disk'])).toBe('source');
  });

  it('形が変わっても、見ていたものが残る', () => {
    // 3 列で、左はターミナル、中はデバイスを見ていた。2 列では、左の区画に全部が入る。新しく選んだほうが残る。
    const recent = selectSlot(selectSlot([], 'terminal'), 'devices');
    expect(activeSlot(region(medium, 'main'), 'standard', recent)).toBe('devices');
    // 2 列で逆アセンブルを見ていた。3 列に戻ると、左は、その前に見ていたもの。
    const later = selectSlot(recent, 'disassembly');
    expect(activeSlot(region(medium, 'main'), 'standard', later)).toBe('disassembly');
    expect(activeSlot(region(wide, 'main'), 'standard', later)).toBe('terminal');
    expect(activeSlot(region(wide, 'side'), 'standard', later)).toBe('devices');
  });

  it('置き場所が入っている区画', () => {
    expect(regionOf(wide, 'standard', 'memory')?.id).toBe('main');
    expect(regionOf(wide, 'standard', 'devices')?.id).toBe('side');
    expect(regionOf(medium, 'standard', 'devices')?.id).toBe('main');
    expect(regionOf(wide, 'standard', 'disk')).toBeUndefined();
    expect(regionOf(wide, 'cpm', 'disk')?.id).toBe('main');
    expect(regionOf(wide, 'cpm', 'screen')).toBeUndefined();
  });

  it.each(MODES)('見えている置き場所は、区画ごとに 1 つ（%s）', (mode) => {
    const extra: SlotId = mode === 'standard' ? 'screen' : 'disk';
    const first: SlotId = mode === 'standard' ? 'source' : 'terminal';
    expect([...visibleSlots(wide, mode, [])].sort()).toEqual(['cpu', 'disassembly', 'explain', first, 'stack'].sort());
    expect([...visibleSlots(wide, mode, [extra, 'devices'])].sort()).toEqual(
      ['cpu', 'devices', 'disassembly', 'explain', extra].sort(),
    );
    expect([...visibleSlots(medium, mode, [])].sort()).toEqual(['cpu', 'explain', first].sort());
    expect([...visibleSlots(medium, mode, ['stack'])].sort()).toEqual(['cpu', 'explain', 'stack'].sort());
  });

  it('置き場所の無い区画は、誤り（表を確かめる関数が見つけるもの）', () => {
    const empty: RegionDef = { id: 'none', column: [1, 2], row: [1, 2], slots: { standard: [], cpm: ['cpu'] } };
    expect(() => activeSlot(empty, 'standard', [])).toThrow('region none has no slot in standard mode');
    expect(activeSlot(empty, 'cpm', [])).toBe('cpu');
  });
});

describe('置き場所ごとの置き方', () => {
  const [wide, medium] = DEBUG_LAYOUT.shapes as [ShapeDef, ShapeDef];

  /** 置き場所ごとに、区画の名前と、切り替えて見るか・選ばれているか・区画の初めか（`T` / `A` / `L`）。 */
  function summary(shape: ShapeDef, mode: BoardMode, recent: readonly SlotId[]): Record<string, string> {
    const placements = placeSlots(shape, mode, recent);
    return Object.fromEntries(
      [...placements].map(([slot, placement]) => [
        slot,
        `${placement.region.id}:${placement.tabbed ? 'T' : '-'}${placement.active ? 'A' : '-'}${placement.leading ? 'L' : '-'}`,
      ]),
    );
  }

  it('3 列の形・標準モード: 始めは、ソースとスタックが選ばれている', () => {
    expect(summary(wide, 'standard', [])).toEqual({
      explain: 'explain:-AL',
      source: 'main:TAL',
      terminal: 'main:T--',
      memory: 'main:T--',
      screen: 'main:T--',
      disassembly: 'code:-AL',
      stack: 'side:TA-',
      devices: 'side:T-L',
      cpu: 'cpu:-AL',
    });
  });

  it('3 列の形・CP/M モード: 始めは、ターミナルが選ばれている。切り替えの行を前に置くのは、画面の部品の順で初めのソース', () => {
    expect(summary(wide, 'cpm', [])).toEqual({
      explain: 'explain:-AL',
      terminal: 'main:TA-',
      memory: 'main:T--',
      disk: 'main:T--',
      source: 'main:T-L',
      disassembly: 'code:-AL',
      stack: 'side:TA-',
      devices: 'side:T-L',
      cpu: 'cpu:-AL',
    });
  });

  it('選んだ置き場所が、その区画で選ばれる（ほかの区画は、そのまま）', () => {
    const chosen = summary(wide, 'standard', ['devices', 'memory']);
    expect(chosen.memory).toBe('main:TA-');
    expect(chosen.source).toBe('main:T-L');
    expect(chosen.devices).toBe('side:TAL');
    expect(chosen.stack).toBe('side:T--');
    expect(chosen.disassembly).toBe('code:-AL');
  });

  it('2 列の形: 切り替えて見る区画は 1 つ。区画の初めは、画面の部品の順で初めのソース', () => {
    for (const mode of MODES) {
      const placements = summary(medium, mode, []);
      expect(Object.keys(placements).sort()).toEqual([...MODE_SLOTS[mode]].sort());
      expect(Object.values(placements).filter((value) => value.endsWith('L')).sort()).toEqual(
        ['cpu:-AL', 'explain:-AL', mode === 'standard' ? 'main:TAL' : 'main:T-L'].sort(),
      );
      expect(placements.source).toBe(mode === 'standard' ? 'main:TAL' : 'main:T-L');
      expect(placements.terminal).toBe(mode === 'standard' ? 'main:T--' : 'main:TA-');
    }
  });

  it('どの形・どのモードでも、すべての置き場所に置き方がある。区画ごとに、選ばれているものと、初めのものは 1 つずつ', () => {
    for (const shape of DEBUG_LAYOUT.shapes) {
      for (const mode of MODES) {
        for (const recent of [[], ['memory'], ['stack', 'screen', 'disk']] as const) {
          const placements = placeSlots(shape, mode, recent);
          expect([...placements.keys()].sort()).toEqual([...MODE_SLOTS[mode]].sort());
          for (const region of shape.regions) {
            const inRegion = [...placements.values()].filter((placement) => placement.region === region);
            expect(inRegion).toHaveLength(region.slots[mode].length);
            expect(inRegion.filter((placement) => placement.active)).toHaveLength(1);
            expect(inRegion.filter((placement) => placement.leading)).toHaveLength(1);
            expect(inRegion.every((placement) => placement.tabbed === region.slots[mode].length > 1)).toBe(true);
          }
          expect(new Set([...placements].filter(([, placement]) => placement.active).map(([slot]) => slot))).toEqual(
            visibleSlots(shape, mode, recent),
          );
        }
      }
    }
  });
});

describe('格子の場所の値', () => {
  it('線の番号の組を、「始め / 終わり」にする', () => {
    expect(gridLines([1, 2])).toBe('1 / 2');
    expect(gridLines([2, 4])).toBe('2 / 4');
    expect(gridLines([3, 10])).toBe('3 / 10');
  });
});

describe('切り替えの行のキー', () => {
  const slots: readonly SlotId[] = ['source', 'terminal', 'memory', 'screen'];

  it('左右の矢印は隣へ。端では、反対の端へ回る', () => {
    expect(tabKeyTarget(slots, 'source', 'ArrowRight')).toBe('terminal');
    expect(tabKeyTarget(slots, 'memory', 'ArrowRight')).toBe('screen');
    expect(tabKeyTarget(slots, 'screen', 'ArrowRight')).toBe('source');
    expect(tabKeyTarget(slots, 'screen', 'ArrowLeft')).toBe('memory');
    expect(tabKeyTarget(slots, 'terminal', 'ArrowLeft')).toBe('source');
    expect(tabKeyTarget(slots, 'source', 'ArrowLeft')).toBe('screen');
  });

  it('Home と End は、初めと終わり', () => {
    for (const current of slots) {
      expect(tabKeyTarget(slots, current, 'Home')).toBe('source');
      expect(tabKeyTarget(slots, current, 'End')).toBe('screen');
    }
  });

  it('ほかのキーと、区画に無い置き場所は、何も選ばない', () => {
    for (const key of ['ArrowUp', 'ArrowDown', 'Enter', ' ', 'a', 'home', 'PageDown', '']) {
      expect([key, tabKeyTarget(slots, 'terminal', key)]).toEqual([key, undefined]);
    }
    for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
      expect([key, tabKeyTarget(slots, 'stack', key)]).toEqual([key, undefined]);
      expect([key, tabKeyTarget([], 'stack', key)]).toEqual([key, undefined]);
    }
  });

  it('置き場所が 1 つなら、どのキーでも、その 1 つ', () => {
    for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
      expect(tabKeyTarget(['cpu'], 'cpu', key)).toBe('cpu');
    }
  });
});
