import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { MemoryRead, MemoryWrite, MemoryWriteStatus, StepResult } from '../../../src/core';
import { ja } from '../../../src/ui/i18n/ja';
import {
  buildAccessMap,
  followTarget,
  formatAddressRange,
  strongerAccess,
  summarizeAccesses,
} from '../../../src/ui/model/memory-access';
import type { MemoryAccessKind } from '../../../src/ui/model/memory-access';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

function stepOf(memoryReads: MemoryRead[], memoryWrites: MemoryWrite[] = []): StepResult {
  return {
    status: 'executed',
    interrupt: undefined,
    pc: 0,
    bytes: [],
    tStates: 4,
    halted: false,
    stateChanges: [],
    changedFlags: 0,
    memoryReads,
    memoryWrites,
    ioEvents: [],
  };
}

const fetch = (address: number): MemoryRead => ({ address, value: 0, kind: 'fetch' });
const data = (address: number): MemoryRead => ({ address, value: 0, kind: 'data' });
const write = (address: number, status: MemoryWriteStatus = 'written'): MemoryWrite => ({
  address,
  oldValue: 0,
  newValue: 1,
  status,
});

/** Map の中身を、アドレスの昇順の `[アドレス, 種類]` にする。 */
function entries(map: ReadonlyMap<number, MemoryAccessKind>): [number, MemoryAccessKind][] {
  return Array.from(map).sort(([a], [b]) => a - b);
}

describe('strongerAccess', () => {
  const ORDER: readonly MemoryAccessKind[] = ['fetch', 'read', 'write', 'blocked'];

  it('片方が無ければ、もう片方', () => {
    for (const kind of ORDER) {
      expect(strongerAccess(kind, undefined)).toBe(kind);
      expect(strongerAccess(undefined, kind)).toBe(kind);
    }
    expect(strongerAccess(undefined, undefined)).toBeUndefined();
  });

  it('取り出し < 読み出し < 書けなかった書き込み < 書き込み の順で、強いほうを残す', () => {
    for (const [i, a] of ORDER.entries()) {
      for (const [j, b] of ORDER.entries()) {
        expect(strongerAccess(a, b), `${a} / ${b}`).toBe(ORDER[Math.max(i, j)]);
      }
    }
  });
});

describe('アクセスの種類の名前（辞書の memoryAccess）', () => {
  it('画面に出す名前（日本語）', () => {
    expect(ja.memoryAccess).toEqual({
      fetch: '命令の取り出し',
      read: '読み出し',
      write: '書き込み',
      blocked: '書けなかった書き込み',
    });
  });
});

describe('buildAccessMap', () => {
  it('直前の命令が無ければ空', () => {
    expect(buildAccessMap(undefined).size).toBe(0);
  });

  it('メモリに触れない命令なら空', () => {
    expect(buildAccessMap(stepOf([])).size).toBe(0);
  });

  it('取り出し・読み出し・書き込みを、アドレスごとに記録する', () => {
    const map = buildAccessMap(stepOf([fetch(0x0000), fetch(0x0001), data(0x4000)], [write(0x4005)]));
    expect(entries(map)).toEqual([
      [0x0000, 'fetch'],
      [0x0001, 'fetch'],
      [0x4000, 'read'],
      [0x4005, 'write'],
    ]);
  });

  it.each<MemoryWriteStatus>(['rom-protected', 'unmapped'])(
    '書き換わらなかった書き込み（%s）は blocked',
    (status) => {
      expect(entries(buildAccessMap(stepOf([], [write(0x0010, status)])))).toEqual([[0x0010, 'blocked']]);
    },
  );

  it('同じアドレスを読んでから書いたら、書き込みを残す', () => {
    expect(entries(buildAccessMap(stepOf([data(0x4005)], [write(0x4005)])))).toEqual([[0x4005, 'write']]);
  });

  it('同じアドレスを読んでから書けなかったら、blocked を残す', () => {
    expect(entries(buildAccessMap(stepOf([data(0x0010)], [write(0x0010, 'rom-protected')])))).toEqual([
      [0x0010, 'blocked'],
    ]);
  });

  it('同じアドレスを取り出しとデータの両方で読んだら、読み出しを残す（順番によらない）', () => {
    expect(entries(buildAccessMap(stepOf([fetch(0x0003), data(0x0003)])))).toEqual([[0x0003, 'read']]);
    expect(entries(buildAccessMap(stepOf([data(0x0003), fetch(0x0003)])))).toEqual([[0x0003, 'read']]);
  });

  // 実際の命令では起きない組み合わせ（書けるかどうかは番地で決まる）。まとめる順だけを確かめる。
  // この順が効くのは、スタックの 1 行（2 バイト）をまとめるとき（片方だけ書けなかった PUSH）。
  it('同じアドレスへの書き込みが、成功と失敗の両方なら、書けなかったほうを残す（順番によらない）', () => {
    expect(
      entries(buildAccessMap(stepOf([], [write(0x4000), write(0x4000, 'unmapped')]))),
    ).toEqual([[0x4000, 'blocked']]);
    expect(
      entries(buildAccessMap(stepOf([], [write(0x4000, 'unmapped'), write(0x4000)]))),
    ).toEqual([[0x4000, 'blocked']]);
  });

  it('アドレスは 16bit に丸める', () => {
    expect(entries(buildAccessMap(stepOf([data(0x1_4000)], [write(0x1_0002)])))).toEqual([
      [0x0002, 'write'],
      [0x4000, 'read'],
    ]);
  });

  it('実際の命令: PUSH は 2 バイトを書き、INC (HL) は読んで書く', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const source = `
        ORG  0x0000
        LD   SP,0x8000
        PUSH BC
        LD   HL,0x4005
        INC  (HL)
        LD   (0x0020),A
`;
    expect((await workbench.loadSource(source)).status).toBe('loaded');
    const accesses = (): [number, MemoryAccessKind][] => {
      workbench.step();
      return entries(buildAccessMap(workbench.getSnapshot().lastStep));
    };
    expect(accesses()).toEqual([
      [0x0000, 'fetch'],
      [0x0001, 'fetch'],
      [0x0002, 'fetch'],
    ]);
    expect(accesses()).toEqual([
      [0x0003, 'fetch'],
      [0x7FFE, 'write'],
      [0x7FFF, 'write'],
    ]);
    expect(accesses()).toHaveLength(3);
    expect(accesses()).toEqual([
      [0x0007, 'fetch'],
      [0x4005, 'write'],
    ]);
    expect(accesses()).toEqual([
      [0x0008, 'fetch'],
      [0x0009, 'fetch'],
      [0x000A, 'fetch'],
      [0x0020, 'blocked'],
    ]);
  });
});

describe('summarizeAccesses', () => {
  it('何も無ければ、どの種類も空', () => {
    expect(summarizeAccesses(new Map())).toEqual({ fetch: [], read: [], write: [], blocked: [] });
  });

  it('連続したアドレスを 1 つの範囲にまとめ、種類ごとに分ける', () => {
    const map = buildAccessMap(
      stepOf(
        [fetch(0x0000), fetch(0x0001), fetch(0x0002), data(0x4000)],
        [write(0xFFFE), write(0xFFFF), write(0x0010, 'rom-protected')],
      ),
    );
    expect(summarizeAccesses(map)).toEqual({
      fetch: [{ start: 0x0000, end: 0x0002 }],
      read: [{ start: 0x4000, end: 0x4000 }],
      write: [{ start: 0xFFFE, end: 0xFFFF }],
      blocked: [{ start: 0x0010, end: 0x0010 }],
    });
  });

  it('離れたアドレスは別の範囲にし、アドレスの昇順に並べる（触れた順によらない）', () => {
    const map = buildAccessMap(stepOf([data(0x5001), data(0x4003), data(0x5000), data(0x4001), data(0x4002)]));
    expect(summarizeAccesses(map).read).toEqual([
      { start: 0x4001, end: 0x4003 },
      { start: 0x5000, end: 0x5001 },
    ]);
  });

  it('1 つ飛ばしのアドレスはまとめない', () => {
    const map = buildAccessMap(stepOf([data(0x4000), data(0x4002)]));
    expect(summarizeAccesses(map).read).toEqual([
      { start: 0x4000, end: 0x4000 },
      { start: 0x4002, end: 0x4002 },
    ]);
  });

  it('種類の違うアドレスが隣り合っていても、まとめない', () => {
    const map = buildAccessMap(stepOf([data(0x4000)], [write(0x4001)]));
    expect(summarizeAccesses(map)).toEqual({
      fetch: [],
      read: [{ start: 0x4000, end: 0x4000 }],
      write: [{ start: 0x4001, end: 0x4001 }],
      blocked: [],
    });
  });
});

describe('formatAddressRange', () => {
  it.each([
    [0x4000, 0x4000, '4000'],
    [0xFFFE, 0xFFFF, 'FFFE–FFFF'],
    [0x0000, 0x0002, '0000–0002'],
    [0x000A, 0x000A, '000A'],
  ])('%i〜%i は %s', (start, end, expected) => {
    expect(formatAddressRange({ start, end })).toBe(expected);
  });
});

describe('followTarget', () => {
  it('直前の命令が無ければ undefined', () => {
    expect(followTarget(undefined)).toBeUndefined();
  });

  it('命令の取り出しだけなら undefined', () => {
    expect(followTarget(stepOf([fetch(0x0000), fetch(0x0001)]))).toBeUndefined();
  });

  it('書き込みがあれば、最初に書いたアドレス', () => {
    expect(followTarget(stepOf([fetch(0x0000)], [write(0x7FFF), write(0x7FFE)]))).toBe(0x7FFF);
  });

  it('書けなかった書き込みも追う', () => {
    expect(followTarget(stepOf([], [write(0x0010, 'rom-protected')]))).toBe(0x0010);
  });

  it('読み出しより書き込みを優先する', () => {
    expect(followTarget(stepOf([data(0x4000)], [write(0x5000)]))).toBe(0x5000);
  });

  it('書き込みが無ければ、最初にデータを読んだアドレス（取り出しは飛ばす）', () => {
    expect(followTarget(stepOf([fetch(0x0000), data(0x4002), data(0x4001)]))).toBe(0x4002);
  });

  it('アドレスは 16bit に丸める', () => {
    expect(followTarget(stepOf([], [write(0x1_0010)]))).toBe(0x0010);
    expect(followTarget(stepOf([data(0x1_4000)]))).toBe(0x4000);
  });
});
