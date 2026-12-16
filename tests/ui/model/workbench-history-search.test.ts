import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { HistoryQuery } from '../../../src/core';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Workbench の履歴の検索（docs/architecture.md S2a-5 (b)）。当たりの決まりそのものは
// tests/core/history/find.test.ts で確かめている。ここは、位置の移動と、その後の始末。

/**
 * 0x8000 を足し、読み、ポート 0x10 へ出すのをくり返す。Step を 9 回押すと、位置と命令は
 * 1: LD HL / 2: INC (HL) / 3: LD A,(HL) / 4: OUT / 5: JR / 6: INC (HL) / 7: LD A,(HL) / 8: OUT / 9: JR。
 */
const LOOP = `
        ORG  0x0000
        LD   HL,0x8000
LOOP:   INC  (HL)        ; 0x0003
        LD   A,(HL)      ; 0x0004
        OUT  (0x10),A    ; 0x0005
        JR   LOOP        ; 0x0007
`;

const PC_LOOP: HistoryQuery = { kind: 'pc', address: 0x0003 };

interface Harness {
  readonly clock: FakeClock;
  readonly workbench: Workbench;
  snapshot(): WorkbenchSnapshot;
  notifications(): number;
}

async function stepped(steps: number): Promise<Harness> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  let count = 0;
  workbench.subscribe(() => {
    count++;
  });
  expect((await workbench.loadSource(LOOP)).status).toBe('loaded');
  for (let i = 0; i < steps; i++) {
    workbench.step();
  }
  return { clock, workbench, snapshot: () => workbench.getSnapshot(), notifications: () => count };
}

describe('Workbench.searchHistory: 当たる', () => {
  it('前を探すと、当たったステップの直後の位置へ移り、続けて押すと順にたどる', async () => {
    const { workbench, snapshot } = await stepped(9);
    expect(workbench.searchHistory(PC_LOOP, 'backward')).toBe('moved');
    expect(snapshot().history.position).toBe(6);
    expect(workbench.searchHistory(PC_LOOP, 'backward')).toBe('moved');
    expect(snapshot().history.position).toBe(2);
    expect(workbench.searchHistory(PC_LOOP, 'backward')).toBe('notFound');
    expect(snapshot().history.position).toBe(2);
  });

  it('次を探すと、最新へ向かって移る', async () => {
    const { workbench, snapshot } = await stepped(9);
    workbench.seekHistory(1);
    expect(workbench.searchHistory(PC_LOOP, 'forward')).toBe('moved');
    expect(snapshot().history.position).toBe(2);
    expect(workbench.searchHistory(PC_LOOP, 'forward')).toBe('moved');
    expect(snapshot().history.position).toBe(6);
    expect(workbench.searchHistory(PC_LOOP, 'forward')).toBe('notFound');
    expect(snapshot().history.position).toBe(6);
  });

  it('移った後は、スライダーで移ったときと同じ（直前の命令・演出・CPU の状態）', async () => {
    const { workbench, snapshot } = await stepped(9);
    const viaSearch = (() => {
      workbench.searchHistory(PC_LOOP, 'backward');
      return snapshot();
    })();
    const viaSlider = await (async () => {
      const other = await stepped(9);
      other.workbench.seekHistory(6);
      return other.snapshot();
    })();
    expect(viaSearch.history).toEqual(viaSlider.history);
    expect(viaSearch.cpu).toEqual(viaSlider.cpu);
    expect(viaSearch.lastStep?.pc).toBe(0x0003);
    expect(viaSearch.lastStep).toEqual(viaSlider.lastStep);
    expect(viaSearch.cpu.PC).toBe(0x0004);
    expect(viaSearch.effect).not.toBeUndefined();
    expect(viaSearch.stop).toBeUndefined();
  });

  it('メモリ・I/O・レジスタの条件でも移る', async () => {
    const cases: readonly (readonly [HistoryQuery, number])[] = [
      [{ kind: 'memory', access: 'write', start: 0x8000, end: 0x8000 }, 6],
      [{ kind: 'memory', access: 'read', start: 0x8000, end: 0x8000 }, 7],
      [{ kind: 'io', direction: 'out', port: 0x10 }, 8],
      [{ kind: 'register', target: 'A' }, 7],
      [{ kind: 'register', target: 'HL' }, 1],
    ];
    for (const [query, position] of cases) {
      const { workbench, snapshot } = await stepped(9);
      expect(workbench.searchHistory(query, 'backward')).toBe('moved');
      expect(snapshot().history.position).toBe(position);
    }
  });

  it('移ると 1 回だけ知らせる。当たらなければ知らせない', async () => {
    const { workbench, notifications } = await stepped(9);
    const before = notifications();
    workbench.searchHistory(PC_LOOP, 'backward');
    expect(notifications()).toBe(before + 1);
    expect(workbench.searchHistory({ kind: 'interrupt', interrupt: 'both' }, 'backward')).toBe('notFound');
    expect(notifications()).toBe(before + 1);
  });

  it('止まった理由（ブレークポイント）は、移ると消える', async () => {
    const { workbench, clock, snapshot } = await stepped(5);
    workbench.toggleBreakpoint(0x0005);
    workbench.setSpeed('max');
    workbench.run();
    clock.frames(2);
    expect(snapshot().stop?.cause).toBe('breakpoint');
    expect(workbench.searchHistory(PC_LOOP, 'backward')).toBe('moved');
    expect(snapshot().stop).toBeUndefined();
  });
});

describe('Workbench.searchHistory: 探せない', () => {
  it('履歴が空・記録を切っている・実行中なら unavailable（位置も知らせも変えない）', async () => {
    const empty = await stepped(0);
    expect(empty.workbench.searchHistory(PC_LOOP, 'backward')).toBe('unavailable');

    const off = await stepped(9);
    off.workbench.setHistoryRecording(false);
    const offCount = off.notifications();
    expect(off.workbench.searchHistory(PC_LOOP, 'backward')).toBe('unavailable');
    expect(off.notifications()).toBe(offCount);

    const running = await stepped(9);
    running.workbench.run();
    const runningCount = running.notifications();
    expect(running.workbench.searchHistory(PC_LOOP, 'backward')).toBe('unavailable');
    expect(running.snapshot().history.position).toBe(9);
    expect(running.notifications()).toBe(runningCount);
    running.workbench.pause();
  });

  it('不正な条件・向きは、探せないときも RangeError（位置は変えない）', async () => {
    const empty = await stepped(0);
    expect(() => empty.workbench.searchHistory({ kind: 'pc', address: 0x10000 }, 'backward')).toThrow(RangeError);

    const { workbench, snapshot } = await stepped(9);
    expect(() =>
      workbench.searchHistory({ kind: 'memory', access: 'write', start: 0x8001, end: 0x8000 }, 'backward'),
    ).toThrow(RangeError);
    expect(() => workbench.searchHistory(PC_LOOP, 'sideways' as 'backward')).toThrow(RangeError);
    expect(snapshot().history.position).toBe(9);
  });
});
