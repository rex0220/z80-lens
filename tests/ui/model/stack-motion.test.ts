import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { MemoryRead, MemoryWrite, MemoryWriteStatus, StepResult } from '../../../src/core';
import type { MemoryAccessKind } from '../../../src/ui/model/memory-access';
import {
  STACK_MARK_LABELS,
  buildStackMotion,
  buildStackRows,
  formatStackMotion,
} from '../../../src/ui/model/stack-view';
import type { StackMotion } from '../../../src/ui/model/stack-view';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// スタックの動き（積んだ・取り出した・SP の向きと量）の判定（docs/architecture.md P3-8 (c)）。

interface Accesses {
  readonly reads?: MemoryRead[];
  readonly writes?: MemoryWrite[];
}

/** `SP` が `from` から `to` に変わった命令の結果。`from` と `to` が同じなら、`SP` の変化は無い。 */
function stepOf(from: number, to: number, { reads = [], writes = [] }: Accesses = {}): StepResult {
  return {
    status: 'executed',
    pc: 0,
    bytes: [0x00],
    tStates: 4,
    halted: false,
    stateChanges: [
      { key: 'A', oldValue: 0, newValue: 1 },
      ...(from === to ? [] : [{ key: 'SP' as const, oldValue: from, newValue: to }]),
      { key: 'PC', oldValue: 0, newValue: 1 },
    ],
    changedFlags: 0,
    memoryReads: reads,
    memoryWrites: writes,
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

function sorted(motion: StackMotion | undefined): number[] {
  return Array.from(motion?.addresses ?? []).sort((a, b) => a - b);
}

/**
 * 0x0000: LD SP,0x8000 / 0x0003: LD BC,0x1234 / 0x0006: PUSH BC / 0x0007: POP DE
 * 0x0008: CALL 0x0010 / 0x000B: INC SP / 0x000C: DEC SP / 0x000D: LD SP,0x1000 / 0x0010: RET
 * （RET の後は 0x000B へ戻る。0x000D の次は 0x0010 の RET で、0x1000 は ROM）
 */
const PROGRAM = `
        ORG  0x0000
        LD   SP,0x8000
        LD   BC,0x1234
        PUSH BC
        POP  DE
        CALL SUB
        INC  SP
        DEC  SP
        LD   SP,0x1000
SUB:    RET
`;

async function motionAfter(count: number, source: string = PROGRAM): Promise<StackMotion | undefined> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  for (let step = 0; step < count; step++) {
    workbench.step();
  }
  return buildStackMotion(workbench.getSnapshot().lastStep);
}

describe('buildStackMotion', () => {
  it('直前の命令が無い、SP が変わっていない場合は undefined', async () => {
    expect(buildStackMotion(undefined)).toBeUndefined();
    expect(await motionAfter(0)).toBeUndefined();
    expect(await motionAfter(2)).toBeUndefined(); // LD BC,0x1234
  });

  it('SP が変わっていなければ、スタックの場所を読み書きしていても undefined（EX (SP),HL など）', () => {
    const step = stepOf(0x8000, 0x8000, {
      reads: [data(0x8000), data(0x8001)],
      writes: [write(0x8000), write(0x8001)],
    });
    expect(buildStackMotion(step)).toBeUndefined();
  });

  describe('本物の命令', () => {
    it('LD SP,nn は、積んでも取り出してもいない', async () => {
      const motion = await motionAfter(1);
      expect(motion).toEqual({ kind: 'move', from: 0xFFFF, to: 0x8000, bytes: 0, addresses: new Set() });
      expect(formatStackMotion(motion)).toBe('SP FFFF → 8000');
    });

    it('PUSH は 2 バイト積む', async () => {
      const motion = await motionAfter(3);
      expect(motion).toEqual({
        kind: 'push',
        from: 0x8000,
        to: 0x7FFE,
        bytes: 2,
        addresses: new Set([0x7FFE, 0x7FFF]),
      });
      expect(formatStackMotion(motion)).toBe('SP −2（積んだ）');
    });

    it('POP は 2 バイト取り出す', async () => {
      const motion = await motionAfter(4);
      expect(motion).toEqual({
        kind: 'pop',
        from: 0x7FFE,
        to: 0x8000,
        bytes: 2,
        addresses: new Set([0x7FFE, 0x7FFF]),
      });
      expect(formatStackMotion(motion)).toBe('SP +2（取り出した）');
    });

    it('CALL は戻り先を積み、RET は取り出す', async () => {
      const call = await motionAfter(5);
      expect(call).toMatchObject({ kind: 'push', from: 0x8000, to: 0x7FFE, bytes: 2 });
      expect(sorted(call)).toEqual([0x7FFE, 0x7FFF]);
      const ret = await motionAfter(6);
      expect(ret).toMatchObject({ kind: 'pop', from: 0x7FFE, to: 0x8000, bytes: 2 });
      expect(sorted(ret)).toEqual([0x7FFE, 0x7FFF]);
    });

    it('INC SP・DEC SP は、積んでも取り出してもいない', async () => {
      const inc = await motionAfter(7);
      expect(inc).toEqual({ kind: 'move', from: 0x8000, to: 0x8001, bytes: 0, addresses: new Set() });
      expect(formatStackMotion(inc)).toBe('SP 8000 → 8001');
      const dec = await motionAfter(8);
      expect(dec).toEqual({ kind: 'move', from: 0x8001, to: 0x8000, bytes: 0, addresses: new Set() });
      expect(formatStackMotion(dec)).toBe('SP 8001 → 8000');
    });

    it('スタックが ROM にあって 1 バイトも書けなければ、積んだことにしない', async () => {
      const source = `
        ORG  0x0000
        LD   SP,0x1000
        PUSH BC
`;
      const motion = await motionAfter(2, source);
      expect(motion).toEqual({ kind: 'move', from: 0x1000, to: 0x0FFE, bytes: 0, addresses: new Set() });
      expect(formatStackMotion(motion)).toBe('SP 1000 → 0FFE');
    });

    it('ROM と RAM の境目に積むと、書けたバイトだけが積んだバイトになる', async () => {
      const source = `
        ORG  0x0000
        LD   SP,0x4001
        PUSH BC
`;
      const motion = await motionAfter(2, source);
      expect(motion).toMatchObject({ kind: 'push', from: 0x4001, to: 0x3FFF, bytes: 2 });
      expect(sorted(motion)).toEqual([0x4000]);
      expect(formatStackMotion(motion)).toBe('SP −2（積んだ）');
    });

    it('リセット直後（SP = 0xFFFF）の PUSH は、0xFFFE と 0xFFFD に積む', async () => {
      const motion = await motionAfter(1, '        ORG  0x0000\n        PUSH BC\n');
      expect(motion).toMatchObject({ kind: 'push', from: 0xFFFF, to: 0xFFFD, bytes: 2 });
      expect(sorted(motion)).toEqual([0xFFFD, 0xFFFE]);
    });
  });

  describe('番地の端をまたぐ場合', () => {
    it('SP = 0x0000 から積むと、0xFFFF と 0xFFFE に積む（2 バイト下がったと数える）', () => {
      const motion = buildStackMotion(stepOf(0x0000, 0xFFFE, { writes: [write(0xFFFF), write(0xFFFE)] }));
      expect(motion).toMatchObject({ kind: 'push', from: 0x0000, to: 0xFFFE, bytes: 2 });
      expect(sorted(motion)).toEqual([0xFFFE, 0xFFFF]);
      expect(formatStackMotion(motion)).toBe('SP −2（積んだ）');
    });

    it('SP = 0x0001 から積むと、0x0000 と 0xFFFF に積む', () => {
      const motion = buildStackMotion(
        stepOf(0x0001, 0xFFFF, { writes: [write(0x0000, 'rom-protected'), write(0xFFFF)] }),
      );
      expect(motion).toMatchObject({ kind: 'push', bytes: 2 });
      expect(sorted(motion)).toEqual([0xFFFF]);
    });

    it('SP = 0xFFFF から取り出すと、0xFFFF と 0x0000 を取り出す', () => {
      const motion = buildStackMotion(stepOf(0xFFFF, 0x0001, { reads: [data(0xFFFF), data(0x0000)] }));
      expect(motion).toMatchObject({ kind: 'pop', from: 0xFFFF, to: 0x0001, bytes: 2 });
      expect(sorted(motion)).toEqual([0x0000, 0xFFFF]);
      expect(formatStackMotion(motion)).toBe('SP +2（取り出した）');
    });

    it('SP = 0xFFFE から取り出すと、0x0000 になる', () => {
      const motion = buildStackMotion(stepOf(0xFFFE, 0x0000, { reads: [data(0xFFFE), data(0xFFFF)] }));
      expect(motion).toMatchObject({ kind: 'pop', bytes: 2 });
      expect(sorted(motion)).toEqual([0xFFFE, 0xFFFF]);
    });
  });

  describe('積んだ・取り出したと判定しない場合', () => {
    const MOVE = { kind: 'move', bytes: 0, addresses: new Set() };

    it('SP が減っても、その範囲に書いていなければ move', () => {
      expect(buildStackMotion(stepOf(0x8000, 0x7FFE))).toMatchObject(MOVE);
      // 範囲（0x7FFE・0x7FFF）の外に書いた。
      expect(
        buildStackMotion(stepOf(0x8000, 0x7FFE, { writes: [write(0x8000), write(0x8001)] })),
      ).toMatchObject(MOVE);
      expect(
        buildStackMotion(stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFD), write(0x7FFC)] })),
      ).toMatchObject(MOVE);
    });

    it('SP が減った範囲の一部にしか書いていなければ move', () => {
      expect(buildStackMotion(stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFF)] }))).toMatchObject(MOVE);
      expect(buildStackMotion(stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFE)] }))).toMatchObject(MOVE);
      expect(
        buildStackMotion(stepOf(0x8000, 0x7FFC, { writes: [write(0x7FFF), write(0x7FFE)] })),
      ).toMatchObject(MOVE);
    });

    it('古い SP の番地そのものは、積んだ範囲に入らない', () => {
      // 範囲は 0x7FFE・0x7FFF。0x8000 への書き込みを数えると、2 バイト書いたことになってしまう。
      expect(
        buildStackMotion(stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFF), write(0x8000)] })),
      ).toMatchObject(MOVE);
    });

    it('新しい SP の番地そのものは、取り出した範囲に入らない', () => {
      expect(
        buildStackMotion(stepOf(0x7FFE, 0x8000, { reads: [data(0x7FFF), data(0x8000)] })),
      ).toMatchObject(MOVE);
    });

    it('同じ番地に 2 回書いても、1 バイトと数える', () => {
      expect(
        buildStackMotion(stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFF), write(0x7FFF)] })),
      ).toMatchObject(MOVE);
    });

    it('SP が減った範囲を読んだだけなら move', () => {
      expect(
        buildStackMotion(stepOf(0x8000, 0x7FFE, { reads: [data(0x7FFE), data(0x7FFF)] })),
      ).toMatchObject(MOVE);
    });

    it('SP が増えても、その範囲を読んでいなければ move', () => {
      expect(buildStackMotion(stepOf(0x7FFE, 0x8000))).toMatchObject(MOVE);
      // 範囲（0x7FFE・0x7FFF）の外を読んだ。
      expect(
        buildStackMotion(stepOf(0x7FFE, 0x8000, { reads: [data(0x8000), data(0x8001)] })),
      ).toMatchObject(MOVE);
      expect(
        buildStackMotion(stepOf(0x7FFE, 0x8000, { reads: [data(0x7FFC), data(0x7FFD)] })),
      ).toMatchObject(MOVE);
    });

    it('SP が増えた範囲の一部しか読んでいなければ move（SP に別の値を入れる命令）', () => {
      expect(buildStackMotion(stepOf(0x7FFE, 0x8000, { reads: [data(0x7FFE)] }))).toMatchObject(MOVE);
      expect(
        buildStackMotion(stepOf(0x8000, 0x9000, { reads: [data(0x8010), data(0x8011)] })),
      ).toMatchObject(MOVE);
    });

    it('命令の取り出しは、読んだことに数えない', () => {
      expect(
        buildStackMotion(stepOf(0x0000, 0x0002, { reads: [fetch(0x0000), fetch(0x0001)] })),
      ).toMatchObject(MOVE);
      expect(
        buildStackMotion(stepOf(0x0000, 0x0002, { reads: [fetch(0x0000), data(0x0001)] })),
      ).toMatchObject(MOVE);
    });

    it('SP が増えた範囲に書いただけなら move', () => {
      expect(
        buildStackMotion(stepOf(0x7FFE, 0x8000, { writes: [write(0x7FFE), write(0x7FFF)] })),
      ).toMatchObject(MOVE);
    });

    it('書こうとしたバイトがすべて書けなければ move', () => {
      expect(
        buildStackMotion(
          stepOf(0x1000, 0x0FFE, { writes: [write(0x0FFF, 'rom-protected'), write(0x0FFE, 'unmapped')] }),
        ),
      ).toMatchObject(MOVE);
    });
  });

  it('1 バイトだけの積み下ろしも判定できる', () => {
    const push = buildStackMotion(stepOf(0x8000, 0x7FFF, { writes: [write(0x7FFF)] }));
    expect(push).toMatchObject({ kind: 'push', bytes: 1 });
    expect(formatStackMotion(push)).toBe('SP −1（積んだ）');
    const pop = buildStackMotion(stepOf(0x7FFF, 0x8000, { reads: [data(0x7FFF)] }));
    expect(pop).toMatchObject({ kind: 'pop', bytes: 1 });
    expect(formatStackMotion(pop)).toBe('SP +1（取り出した）');
  });
});

describe('formatStackMotion', () => {
  it('動きが無ければ undefined', () => {
    expect(formatStackMotion(undefined)).toBeUndefined();
  });

  it('印の名前', () => {
    expect(STACK_MARK_LABELS).toEqual({ pushed: '積んだ', popped: '取り出した' });
  });
});

describe('buildStackRows の印', () => {
  const NO_ACCESS = new Map<number, MemoryAccessKind>();
  const peek = (): number => 0;
  const marks = (sp: number, anchor: number, motion?: StackMotion): string[] =>
    buildStackRows(peek, sp, anchor, NO_ACCESS, motion)
      .filter((row) => row.mark !== undefined)
      .map((row) => `${row.address.toString(16)}:${row.mark}`);

  it('動きを渡さなければ、どの行にも印が無い', () => {
    expect(marks(0x7FFE, 0x8006)).toEqual([]);
    for (const row of buildStackRows(peek, 0x7FFE, 0x8006, NO_ACCESS)) {
      expect(row.mark).toBeUndefined();
    }
  });

  it('積んだバイトがある行に「積んだ」の印を付ける', () => {
    const motion = buildStackMotion(stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFF), write(0x7FFE)] }));
    expect(marks(0x7FFE, 0x8006, motion)).toEqual(['7ffe:pushed']);
  });

  it('取り出したバイトがある行に「取り出した」の印を付ける（SP の 1 行下）', () => {
    const motion = buildStackMotion(stepOf(0x7FFE, 0x8000, { reads: [data(0x7FFE), data(0x7FFF)] }));
    expect(marks(0x8000, 0x8006, motion)).toEqual(['7ffe:popped']);
  });

  it('move では印を付けない', () => {
    const motion = buildStackMotion(stepOf(0x8000, 0x7FFE));
    expect(marks(0x7FFE, 0x8006, motion)).toEqual([]);
  });

  it('行の下位バイトだけ、上位バイトだけが対象でも、その行に印を付ける', () => {
    const low: StackMotion = { kind: 'push', from: 0x8000, to: 0x7FFE, bytes: 2, addresses: new Set([0x7FFE]) };
    expect(marks(0x7FFE, 0x8006, low)).toEqual(['7ffe:pushed']);
    const high: StackMotion = { kind: 'push', from: 0x8000, to: 0x7FFE, bytes: 2, addresses: new Set([0x7FFF]) };
    expect(marks(0x7FFE, 0x8006, high)).toEqual(['7ffe:pushed']);
  });

  it('行の並びとずれた 2 バイトは、またがる 2 行に印を付ける', () => {
    const motion: StackMotion = {
      kind: 'pop',
      from: 0x7FFD,
      to: 0x7FFF,
      bytes: 2,
      addresses: new Set([0x7FFD, 0x7FFE]),
    };
    expect(marks(0x8000, 0x8006, motion)).toEqual(['7ffe:popped', '7ffc:popped']);
  });

  it('番地の端をまたぐ行（0xFFFF と 0x0000）にも印を付ける', () => {
    const motion: StackMotion = {
      kind: 'push',
      from: 0x0001,
      to: 0xFFFF,
      bytes: 2,
      addresses: new Set([0x0000]),
    };
    expect(marks(0xFFFF, 0x0005, motion)).toEqual(['ffff:pushed']);
  });
});
