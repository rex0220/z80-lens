import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { MemoryRead, MemoryWrite, MemoryWriteStatus, StepResult } from '../../../src/core';
import { ja } from '../../../src/ui/i18n/ja';
import { buildAccessMap } from '../../../src/ui/model/memory-access';
import type { MemoryAccessKind } from '../../../src/ui/model/memory-access';
import {
  buildStackMotion,
  buildStackRows,
  formatStackMark,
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
    interrupt: undefined,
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
      expect(motion).toEqual({ kind: 'move', from: 0xFFFF, to: 0x8000, bytes: 0, addresses: new Set(), blocked: [] });
      expect(formatStackMotion(motion, ja.stack)).toBe('SP FFFF → 8000');
    });

    it('PUSH は 2 バイト積む', async () => {
      const motion = await motionAfter(3);
      expect(motion).toEqual({
        kind: 'push',
        from: 0x8000,
        to: 0x7FFE,
        bytes: 2,
        addresses: new Set([0x7FFE, 0x7FFF]),
        blocked: [],
      });
      expect(formatStackMotion(motion, ja.stack)).toBe('SP −2（積んだ）');
    });

    it('POP は 2 バイト取り出す', async () => {
      const motion = await motionAfter(4);
      expect(motion).toEqual({
        kind: 'pop',
        from: 0x7FFE,
        to: 0x8000,
        bytes: 2,
        addresses: new Set([0x7FFE, 0x7FFF]),
        blocked: [],
      });
      expect(formatStackMotion(motion, ja.stack)).toBe('SP +2（取り出した）');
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
      expect(inc).toEqual({ kind: 'move', from: 0x8000, to: 0x8001, bytes: 0, addresses: new Set(), blocked: [] });
      expect(formatStackMotion(inc, ja.stack)).toBe('SP 8000 → 8001');
      const dec = await motionAfter(8);
      expect(dec).toEqual({ kind: 'move', from: 0x8001, to: 0x8000, bytes: 0, addresses: new Set(), blocked: [] });
      expect(formatStackMotion(dec, ja.stack)).toBe('SP 8001 → 8000');
    });

    it('スタックが ROM にあって 1 バイトも書けなければ、積んだことにしない', async () => {
      const source = `
        ORG  0x0000
        LD   SP,0x1000
        PUSH BC
`;
      const motion = await motionAfter(2, source);
      expect(motion).toEqual({ kind: 'move', from: 0x1000, to: 0x0FFE, bytes: 0, addresses: new Set(), blocked: [] });
      expect(formatStackMotion(motion, ja.stack)).toBe('SP 1000 → 0FFE');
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
      expect(motion?.blocked).toEqual([0x3FFF]);
      expect(formatStackMotion(motion, ja.stack)).toBe('SP −2（積んだ。3FFF は書けなかった）');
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
      expect(formatStackMotion(motion, ja.stack)).toBe('SP −2（積んだ）');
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
      expect(formatStackMotion(motion, ja.stack)).toBe('SP +2（取り出した）');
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
    expect(formatStackMotion(push, ja.stack)).toBe('SP −1（積んだ）');
    const pop = buildStackMotion(stepOf(0x7FFF, 0x8000, { reads: [data(0x7FFF)] }));
    expect(pop).toMatchObject({ kind: 'pop', bytes: 1 });
    expect(formatStackMotion(pop, ja.stack)).toBe('SP +1（取り出した）');
  });
});

describe('formatStackMotion', () => {
  it('動きが無ければ undefined', () => {
    expect(formatStackMotion(undefined, ja.stack)).toBeUndefined();
  });

  it('印の名前', () => {
    expect(ja.stack).toMatchObject({ pushed: '積んだ', popped: '取り出した' });
  });
});

// Codex レビュー（Phase 3）ユニット 3 の M-1: 片方のバイトだけ書けなかった PUSH を、
// 書けた PUSH と同じに見せない。
describe('一部のバイトが書けなかった PUSH', () => {
  const ROM = 'rom-protected';

  it('書けなかったバイトを blocked に入れ、文に番地を出す', () => {
    const motion = buildStackMotion(
      stepOf(0x4001, 0x3FFF, { writes: [write(0x4000), write(0x3FFF, ROM)] }),
    );
    expect(motion).toEqual({
      kind: 'push',
      from: 0x4001,
      to: 0x3FFF,
      bytes: 2,
      addresses: new Set([0x4000]),
      blocked: [0x3FFF],
    });
    expect(formatStackMotion(motion, ja.stack)).toBe('SP −2（積んだ。3FFF は書けなかった）');
  });

  it('上位のバイトだけ書けなかった場合も同じ（未割り当ての領域でも）', () => {
    const motion = buildStackMotion(
      stepOf(0x4000, 0x3FFE, { writes: [write(0x3FFF, 'unmapped'), write(0x3FFE)] }),
    );
    expect(sorted(motion)).toEqual([0x3FFE]);
    expect(motion?.blocked).toEqual([0x3FFF]);
    expect(formatStackMotion(motion, ja.stack)).toBe('SP −2（積んだ。3FFF は書けなかった）');
  });

  it('書けなかったバイトが複数あれば、書こうとした順に並べる', () => {
    const motion = buildStackMotion(
      stepOf(0x1003, 0x1000, { writes: [write(0x1002, ROM), write(0x1001), write(0x1000, 'unmapped')] }),
    );
    expect(motion?.blocked).toEqual([0x1002, 0x1000]);
    expect(formatStackMotion(motion, ja.stack)).toBe('SP −3（積んだ。1002・1000 は書けなかった）');
  });

  it('番地の端をまたいでも、書けなかったバイトを拾う', () => {
    const motion = buildStackMotion(
      stepOf(0x0001, 0xFFFF, { writes: [write(0x0000, ROM), write(0xFFFF)] }),
    );
    expect(sorted(motion)).toEqual([0xFFFF]);
    expect(motion?.blocked).toEqual([0x0000]);
    expect(formatStackMotion(motion, ja.stack)).toBe('SP −2（積んだ。0000 は書けなかった）');
  });

  it('積んだ範囲の外で書けなかった書き込みは、数えない', () => {
    const motion = buildStackMotion(
      stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFF), write(0x7FFE), write(0x8000, ROM), write(0x7FFD, ROM)] }),
    );
    expect(motion?.blocked).toEqual([]);
    expect(formatStackMotion(motion, ja.stack)).toBe('SP −2（積んだ）');
  });

  it('全部書けた PUSH・POP・move では、blocked は空', () => {
    expect(buildStackMotion(stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFF), write(0x7FFE)] }))?.blocked).toEqual([]);
    expect(buildStackMotion(stepOf(0x7FFE, 0x8000, { reads: [data(0x7FFE), data(0x7FFF)] }))?.blocked).toEqual([]);
    // 1 バイトも書けなければ、積んだことにしない。
    const none = buildStackMotion(stepOf(0x1000, 0x0FFE, { writes: [write(0x0FFF, ROM), write(0x0FFE, ROM)] }));
    expect(none).toMatchObject({ kind: 'move', blocked: [] });
  });

  describe('行', () => {
    const peek = (address: number): number => (address === 0x4000 ? 0x12 : 0x00);
    const step = stepOf(0x4001, 0x3FFF, { writes: [write(0x4000), write(0x3FFF, ROM)] });
    const motion = buildStackMotion(step);
    const rowAt = (address: number, anchor: number) => {
      const row = buildStackRows(peek, 0x3FFF, anchor, buildAccessMap(step), motion).find(
        (candidate) => candidate.address === address,
      );
      if (row === undefined) {
        throw new Error(`No row: ${address.toString(16)}`);
      }
      return row;
    };

    it('書けたバイトと書けなかったバイトの両方がある行は、積んだ行で、一部が書けなかった行', () => {
      const row = rowAt(0x3FFF, 0x4005);
      expect(row).toMatchObject({ value: 0x1200, mark: 'pushed', partial: true, access: 'blocked' });
      expect(formatStackMark(row, ja.stack)).toBe('積んだ（一部は書けず）');
    });

    it('上位のバイトだけが書けなかった行も、一部が書けなかった行', () => {
      const upper = stepOf(0x4000, 0x3FFE, { writes: [write(0x3FFF, 'unmapped'), write(0x3FFE)] });
      const row = buildStackRows(peek, 0x3FFE, 0x4004, buildAccessMap(upper), buildStackMotion(upper)).find(
        (candidate) => candidate.address === 0x3FFE,
      );
      expect(row).toMatchObject({ mark: 'pushed', partial: true, access: 'blocked' });
    });

    it('ほかの行は、一部が書けなかった行にしない', () => {
      for (const row of buildStackRows(peek, 0x3FFF, 0x4005, buildAccessMap(step), motion)) {
        if (row.address !== 0x3FFF) {
          expect(row, row.address.toString(16)).toMatchObject({ mark: undefined, partial: false });
        }
      }
    });

    it('行の並びがずれていて、書けなかったバイトだけの行は、積んだ行にしない（色だけが付く）', () => {
      // 0x3FFE の行は 0x3FFE・0x3FFF、0x4000 の行は 0x4000・0x4001。
      expect(rowAt(0x3FFE, 0x4004)).toMatchObject({ mark: undefined, partial: false, access: 'blocked' });
      expect(rowAt(0x4000, 0x4004)).toMatchObject({ mark: 'pushed', partial: false, access: 'write' });
    });

    it('全部書けた PUSH の行は、一部が書けなかった行にしない', () => {
      const whole = stepOf(0x8000, 0x7FFE, { writes: [write(0x7FFF), write(0x7FFE)] });
      const rows = buildStackRows(peek, 0x7FFE, 0x8006, buildAccessMap(whole), buildStackMotion(whole));
      expect(rows.filter((row) => row.partial)).toEqual([]);
      expect(rows.find((row) => row.address === 0x7FFE)).toMatchObject({ mark: 'pushed', access: 'write' });
    });

    it('動きを渡さなければ、どの行も partial ではない', () => {
      for (const row of buildStackRows(peek, 0x3FFF, 0x4005, buildAccessMap(step))) {
        expect(row.partial).toBe(false);
      }
    });
  });

  it('本物の命令: SP = 0x4001 からの PUSH BC', async () => {
    const source = `
        ORG  0x8000
        LD   SP,0x4001
        LD   BC,0x1234
        PUSH BC
`;
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect((await workbench.loadSource(source)).status).toBe('loaded');
    workbench.step();
    workbench.step();
    workbench.step();
    const { lastStep, cpu } = workbench.getSnapshot();
    const motion = buildStackMotion(lastStep);
    expect(formatStackMotion(motion, ja.stack)).toBe('SP −2（積んだ。3FFF は書けなかった）');

    const { memory } = workbench.board;
    const rows = buildStackRows((address) => memory.peek(address), cpu.SP, 0x4005, buildAccessMap(lastStep), motion);
    const row = rows.find((candidate) => candidate.address === 0x3FFF);
    // 上位の 0x12 は RAM（0x4000）に入り、下位の 0x34 は ROM（0x3FFF）に入らなかった。
    expect(row).toMatchObject({ value: 0x1200, position: 'sp', mark: 'pushed', partial: true, access: 'blocked' });
  });
});

describe('formatStackMark', () => {
  it('印が無ければ空文字列（partial によらない）', () => {
    expect(formatStackMark({ mark: undefined, partial: false }, ja.stack)).toBe('');
    expect(formatStackMark({ mark: undefined, partial: true }, ja.stack)).toBe('');
  });

  it('積んだ・取り出した', () => {
    expect(formatStackMark({ mark: 'pushed', partial: false }, ja.stack)).toBe('積んだ');
    expect(formatStackMark({ mark: 'popped', partial: false }, ja.stack)).toBe('取り出した');
  });

  it('一部が書けなかった行には、そのことを足す', () => {
    expect(formatStackMark({ mark: 'pushed', partial: true }, ja.stack)).toBe('積んだ（一部は書けず）');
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
    const low: StackMotion = { kind: 'push', from: 0x8000, to: 0x7FFE, bytes: 2, addresses: new Set([0x7FFE]), blocked: [] };
    expect(marks(0x7FFE, 0x8006, low)).toEqual(['7ffe:pushed']);
    const high: StackMotion = { kind: 'push', from: 0x8000, to: 0x7FFE, bytes: 2, addresses: new Set([0x7FFF]), blocked: [] };
    expect(marks(0x7FFE, 0x8006, high)).toEqual(['7ffe:pushed']);
  });

  it('行の並びとずれた 2 バイトは、またがる 2 行に印を付ける', () => {
    const motion: StackMotion = {
      kind: 'pop',
      from: 0x7FFD,
      to: 0x7FFF,
      bytes: 2,
      addresses: new Set([0x7FFD, 0x7FFE]),
      blocked: [],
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
      blocked: [],
    };
    expect(marks(0xFFFF, 0x0005, motion)).toEqual(['ffff:pushed']);
  });
});
