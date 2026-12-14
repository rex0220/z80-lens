import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { AssembleResult, AssemblerAdapter } from '../../../src/assembler';
import { createResetState } from '../../../src/core';
import { SAMPLE_PROGRAMS } from '../../../src/roms/samples';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Workbench を、本物のボード・本物のアセンブラ・偽の時計で動かす（docs/architecture.md P2-8.2）。

/** 0x0000: XOR A / 0x0001: INC A / 0x0002: OUT (0x10),A / 0x0004: JR 0x0001（1 周 3 命令・27 T ステート） */
const COUNTER = `
        ORG  0x0000
START:  XOR  A
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
`;
const COUNTER_LOOP = 0x0001;
const COUNTER_OUT = 0x0002;
const COUNTER_JR = 0x0004;

/** 0x0000: LD A,0x12 / 0x0002: LD B,0x34 / 0x0004: HALT */
const HALTING = `
        ORG  0x0000
        LD   A,0x12
        LD   B,0x34
        HALT
`;

/** 0x0000: NOP / 0x0001: 未実装の ED プレフィックス */
const UNIMPLEMENTED = `
        ORG  0x0000
        NOP
        DB   0xED,0xB0
`;

const BROKEN = `
        ORG  0x0000
        LD   A,
`;

interface Harness {
  readonly clock: FakeClock;
  readonly workbench: Workbench;
  /** 購読している側が呼ばれた回数。 */
  notifications(): number;
  snapshot(): WorkbenchSnapshot;
}

function createHarness(assembler: AssemblerAdapter = createAsm80Adapter()): Harness {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler });
  let count = 0;
  workbench.subscribe(() => {
    count++;
  });
  return {
    clock,
    workbench,
    notifications: () => count,
    snapshot: () => workbench.getSnapshot(),
  };
}

async function loaded(source: string): Promise<Harness> {
  const harness = createHarness();
  const outcome = await harness.workbench.loadSource(source);
  expect(outcome.status).toBe('loaded');
  return harness;
}

/** 好きなときに結果を返せる、偽のアセンブラ。 */
function createDeferredAssembler(): {
  readonly assembler: AssemblerAdapter;
  /** `index` 番目（0 始まり）の呼び出しに、本物のアセンブラの結果を返す。 */
  finish(index: number): Promise<void>;
  readonly sources: string[];
} {
  const real = createAsm80Adapter();
  const sources: string[] = [];
  const resolvers: ((result: AssembleResult) => void)[] = [];
  return {
    sources,
    assembler: {
      name: 'deferred',
      assemble: (source) => {
        sources.push(source);
        return new Promise<AssembleResult>((resolve) => {
          resolvers.push(resolve);
        });
      },
    },
    finish: async (index) => {
      const source = sources[index];
      const resolve = resolvers[index];
      if (source === undefined || resolve === undefined) {
        throw new Error(`No such call: ${index}`);
      }
      resolve(await real.assemble(source));
    },
  };
}

describe('最初の状態', () => {
  it('リセット直後の CPU、停止中、プログラムなし', () => {
    const { snapshot } = createHarness();
    expect(snapshot()).toEqual({
      version: 0,
      cpu: createResetState(),
      lastStep: undefined,
      running: false,
      stop: undefined,
      totalSteps: 0,
      totalTStates: 0,
      speedId: '100',
      measuredSpeed: undefined,
      breakpoints: new Set(),
      program: undefined,
    });
  });

  it('作っただけでは、フレームを予約しない', () => {
    const { clock } = createHarness();
    expect(clock.pendingCount).toBe(0);
  });
});

describe('スナップショット', () => {
  it('作り直すまでは、何度読んでも同じオブジェクト（useSyncExternalStore の前提）', async () => {
    const { workbench } = await loaded(COUNTER);
    const first = workbench.getSnapshot();
    expect(workbench.getSnapshot()).toBe(first);
    expect(workbench.getSnapshot()).toBe(first);
  });

  it('操作すると新しいオブジェクトになり、version が 1 増える', async () => {
    const { workbench } = await loaded(COUNTER);
    const before = workbench.getSnapshot();
    workbench.step();
    const after = workbench.getSnapshot();
    expect(after).not.toBe(before);
    expect(after.version).toBe(before.version + 1);
  });

  it('前のスナップショットは、後の操作で変わらない', async () => {
    const { workbench } = await loaded(COUNTER);
    const before = workbench.getSnapshot();
    // program は関数（ソースマップ）を含むので、複製の対象から外して別に確かめる。
    const { program } = before;
    const copy = structuredClone({ ...before, program: undefined });
    workbench.step();
    workbench.step();
    workbench.toggleBreakpoint(0x0004);
    workbench.setSpeed('max');
    expect({ ...before, program: undefined }).toEqual(copy);
    expect(before.program).toBe(program);
    expect(workbench.getSnapshot().version).toBe(before.version + 4);
  });

  it('書き換えられない', async () => {
    const { workbench } = await loaded(COUNTER);
    workbench.step();
    const snapshot = workbench.getSnapshot();
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.cpu)).toBe(true);
    expect(Object.isFrozen(snapshot.program)).toBe(true);
  });

  it('getSnapshot と subscribe は、取り出して単独で呼べる', async () => {
    const { workbench } = await loaded(COUNTER);
    const { getSnapshot, subscribe } = workbench;
    let called = 0;
    const unsubscribe = subscribe(() => {
      called++;
    });
    workbench.step();
    expect(called).toBe(1);
    expect(getSnapshot().totalSteps).toBe(1);
    unsubscribe();
  });
});

describe('購読', () => {
  it('操作 1 回につき、1 回だけ知らせる', async () => {
    const { workbench, notifications } = await loaded(COUNTER);
    const start = notifications();
    workbench.step();
    expect(notifications()).toBe(start + 1);
    workbench.reset();
    expect(notifications()).toBe(start + 2);
    workbench.toggleBreakpoint(0x0001);
    expect(notifications()).toBe(start + 3);
    workbench.setSpeed('1k');
    expect(notifications()).toBe(start + 4);
  });

  it('知らせる時点で、新しいスナップショットが読める', async () => {
    const { workbench } = await loaded(COUNTER);
    const seen: number[] = [];
    workbench.subscribe(() => {
      seen.push(workbench.getSnapshot().totalSteps);
    });
    workbench.step();
    workbench.step();
    expect(seen).toEqual([1, 2]);
  });

  it('解除した後は知らせない', async () => {
    const { workbench } = await loaded(COUNTER);
    let called = 0;
    const unsubscribe = workbench.subscribe(() => {
      called++;
    });
    workbench.step();
    unsubscribe();
    unsubscribe();
    workbench.step();
    expect(called).toBe(1);
  });

  it('知らせの中で解除・追加しても、その回の知らせは乱れない', async () => {
    const { workbench } = await loaded(COUNTER);
    const order: string[] = [];
    const unsubscribeFirst = workbench.subscribe(() => {
      order.push('first');
      unsubscribeFirst();
      workbench.subscribe(() => {
        order.push('added');
      });
    });
    workbench.subscribe(() => {
      order.push('second');
    });
    workbench.step();
    expect(order).toEqual(['first', 'second']);
    workbench.step();
    expect(order).toEqual(['first', 'second', 'second', 'added']);
  });
});

describe('loadSource', () => {
  it('アセンブルしてボードに載せ、PC を開始アドレスにする', async () => {
    const { workbench, snapshot, notifications } = createHarness();
    const outcome = await workbench.loadSource(COUNTER);
    expect(outcome.status).toBe('loaded');
    expect(notifications()).toBe(1);
    expect(snapshot().cpu.PC).toBe(0x0000);
    expect(snapshot().program?.source).toBe(COUNTER);
    expect(snapshot().program?.assembled.symbols.get('LOOP')).toBe(COUNTER_LOOP);
    // AF（XOR A）、3C（INC A）、D3 10（OUT）、18 FB（JR）
    expect([0, 1, 2, 3, 4, 5].map((address) => workbench.board.memory.peek(address))).toEqual([
      0xAF, 0x3C, 0xD3, 0x10, 0x18, 0xFB,
    ]);
  });

  it('結果の program は、スナップショットの program と同じもの', async () => {
    const { workbench, snapshot } = createHarness();
    const outcome = await workbench.loadSource(COUNTER);
    expect(outcome).toEqual({ status: 'loaded', program: snapshot().program });
    if (outcome.status === 'loaded') {
      expect(outcome.program).toBe(snapshot().program);
    }
  });

  it('.ENT で指定した開始アドレスから始まる', async () => {
    const { workbench, snapshot } = createHarness();
    await workbench.loadSource('        ORG 0x0100\n        NOP\nMAIN:   HALT\n        .ENT MAIN\n');
    expect(snapshot().cpu.PC).toBe(0x0101);
    workbench.step();
    workbench.reset();
    expect(snapshot().cpu.PC).toBe(0x0101);
  });

  it('エラーがあれば、理由を返し、ボードも状態も変えず、知らせもしない', async () => {
    const { workbench, snapshot, notifications } = await loaded(COUNTER);
    workbench.step();
    workbench.toggleBreakpoint(COUNTER_JR);
    const before = snapshot();
    const count = notifications();

    const outcome = await workbench.loadSource(BROKEN);
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.errors.length).toBeGreaterThan(0);
      expect(outcome.errors[0]?.line).toBe(3);
    }
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);
    expect(workbench.board.memory.peek(0x0000)).toBe(0xAF);
  });

  it('エラーがあっても、連続実行は止めない', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    clock.frame();
    await workbench.loadSource(BROKEN);
    expect(snapshot().running).toBe(true);
    expect(clock.pendingCount).toBe(1);
  });

  it('載せ直すと、前のプログラム・実行の記録・ブレークポイントが消える', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.step();
    workbench.step();
    workbench.step();
    workbench.toggleBreakpoint(COUNTER_JR);
    expect(workbench.board.leds.value).toBe(0x01);

    await workbench.loadSource(HALTING);
    expect(snapshot()).toMatchObject({
      lastStep: undefined,
      stop: undefined,
      totalSteps: 0,
      totalTStates: 0,
      running: false,
    });
    expect(snapshot().breakpoints.size).toBe(0);
    expect(snapshot().cpu).toEqual(createResetState());
    expect(snapshot().program?.source).toBe(HALTING);
    expect(workbench.board.leds.value).toBe(0x00);
    // 前のプログラムの 6 バイト目（JR の飛び先）は、新しいプログラムに無いので消えている。
    expect(workbench.board.memory.peek(0x0005)).toBe(0x00);
  });

  it('HALT で止まった後に載せ直すと、止まった理由が消える', async () => {
    const { workbench, snapshot } = await loaded(HALTING);
    workbench.step();
    workbench.step();
    workbench.step();
    expect(snapshot().stop?.cause).toBe('halted');
    await workbench.loadSource(COUNTER);
    expect(snapshot().stop).toBeUndefined();
    expect(snapshot().cpu.halted).toBe(false);
  });

  it('速度の選択は変えない', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('10k');
    await workbench.loadSource(HALTING);
    expect(snapshot().speedId).toBe('10k');
  });

  it('連続実行中に載せると、実行を止める', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    clock.frames(5);
    expect(snapshot().running).toBe(true);

    await workbench.loadSource(HALTING);
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toBeUndefined();
    expect(clock.pendingCount).toBe(0);
    expect(snapshot().totalSteps).toBe(0);
  });

  it('アセンブルの間に次が呼ばれたら、前の結果は捨てる', async () => {
    const deferred = createDeferredAssembler();
    const { workbench, snapshot, notifications } = createHarness(deferred.assembler);
    const first = workbench.loadSource(COUNTER);
    const second = workbench.loadSource(HALTING);

    // 後から呼んだほうが先に終わる。
    await deferred.finish(1);
    expect(await second).toMatchObject({ status: 'loaded' });
    expect(snapshot().program?.source).toBe(HALTING);

    await deferred.finish(0);
    expect(await first).toEqual({ status: 'superseded' });
    expect(snapshot().program?.source).toBe(HALTING);
    expect(workbench.board.memory.peek(0x0000)).toBe(0x3E);
    expect(notifications()).toBe(1);
  });

  it('先に呼んだほうが先に終わっても、前の結果は捨てる', async () => {
    const deferred = createDeferredAssembler();
    const { workbench, snapshot } = createHarness(deferred.assembler);
    const first = workbench.loadSource(COUNTER);
    const second = workbench.loadSource(HALTING);
    await deferred.finish(0);
    expect(await first).toEqual({ status: 'superseded' });
    expect(snapshot().program).toBeUndefined();
    await deferred.finish(1);
    expect(await second).toMatchObject({ status: 'loaded' });
    expect(snapshot().program?.source).toBe(HALTING);
  });

  it('後から呼んだほうがエラーでも、前の結果は載せない', async () => {
    const deferred = createDeferredAssembler();
    const { workbench, snapshot } = createHarness(deferred.assembler);
    const first = workbench.loadSource(COUNTER);
    const second = workbench.loadSource(BROKEN);
    await deferred.finish(0);
    await deferred.finish(1);
    expect(await first).toEqual({ status: 'superseded' });
    expect(await second).toMatchObject({ status: 'failed' });
    expect(snapshot().program).toBeUndefined();
  });

  it('アセンブラが返したプログラムをボードが拒否したら、エラーとして返し、状態は変えない', async () => {
    const real = createAsm80Adapter();
    const assembler: AssemblerAdapter = {
      name: 'broken',
      assemble: async (source) => {
        const result = await real.assemble(source);
        return result.ok ? { ok: true, program: { ...result.program, entry: 0x10000 } } : result;
      },
    };
    const { workbench, snapshot, notifications } = createHarness(assembler);
    const outcome = await workbench.loadSource(COUNTER);
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.errors).toHaveLength(1);
      expect(outcome.errors[0]?.line).toBeUndefined();
      expect(outcome.errors[0]?.message).not.toBe('');
    }
    expect(snapshot().version).toBe(0);
    expect(notifications()).toBe(0);
    expect(workbench.board.memory.peek(0x0000)).toBe(0x00);
  });
});

describe('step', () => {
  it('1 命令だけ実行し、結果と累計を記録する', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.step();
    expect(snapshot()).toMatchObject({ totalSteps: 1, totalTStates: 4, running: false });
    expect(snapshot().stop).toBeUndefined();
    expect(snapshot().cpu.A).toBe(0x00);
    expect(snapshot().cpu.PC).toBe(COUNTER_LOOP);
    expect(snapshot().lastStep).toMatchObject({ status: 'executed', pc: 0x0000, bytes: [0xAF] });

    workbench.step();
    workbench.step();
    // XOR A（4）+ INC A（4）+ OUT（11）
    expect(snapshot()).toMatchObject({ totalSteps: 3, totalTStates: 19 });
    expect(snapshot().lastStep?.ioEvents).toEqual([{ direction: 'out', port: 0x10, value: 0x01 }]);
    expect(workbench.board.leds.value).toBe(0x01);
  });

  it('フレームを予約しない', async () => {
    const { workbench, clock } = await loaded(COUNTER);
    workbench.step();
    expect(clock.pendingCount).toBe(0);
  });

  it('連続実行中は何もしない（知らせもしない）', async () => {
    const { workbench, clock, snapshot, notifications } = await loaded(COUNTER);
    workbench.run();
    clock.frame();
    const before = snapshot();
    const count = notifications();
    workbench.step();
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);
  });

  it('HALT を実行すると、止まった理由が halted になる', async () => {
    const { workbench, snapshot } = await loaded(HALTING);
    workbench.step();
    workbench.step();
    expect(snapshot().stop).toBeUndefined();
    workbench.step();
    expect(snapshot().cpu.halted).toBe(true);
    expect(snapshot().stop).toEqual({
      cause: 'halted',
      address: snapshot().cpu.PC,
      opcode: undefined,
    });
    expect(snapshot()).toMatchObject({ totalSteps: 3, totalTStates: 7 + 7 + 4 });
  });

  it('停止した CPU では、何も実行しない（累計も R も進まない）が、理由は知らせる', async () => {
    const { workbench, snapshot, notifications } = await loaded(HALTING);
    workbench.step();
    workbench.step();
    workbench.step();
    const halted = snapshot();
    const count = notifications();

    workbench.step();
    expect(notifications()).toBe(count + 1);
    expect(snapshot().cpu).toEqual(halted.cpu);
    expect(snapshot()).toMatchObject({ totalSteps: 3, totalTStates: 18 });
    expect(snapshot().stop?.cause).toBe('halted');
    expect(snapshot().lastStep).toBe(halted.lastStep);
  });

  it('未実装の命令では、実行せずに止まり、オペコードとアドレスを知らせる', async () => {
    const { workbench, snapshot } = await loaded(UNIMPLEMENTED);
    workbench.step();
    expect(snapshot().stop).toBeUndefined();
    const before = snapshot().cpu;

    workbench.step();
    expect(snapshot().stop).toEqual({ cause: 'unimplemented', address: 0x0001, opcode: 0xED });
    expect(snapshot().cpu).toEqual(before);
    expect(snapshot()).toMatchObject({ totalSteps: 1, totalTStates: 4 });
    expect(snapshot().lastStep?.status).toBe('unimplemented');

    // 何度押しても同じ。
    workbench.step();
    expect(snapshot().stop).toEqual({ cause: 'unimplemented', address: 0x0001, opcode: 0xED });
    expect(snapshot()).toMatchObject({ totalSteps: 1, totalTStates: 4 });
  });

  it('プログラムを載せていなくても動く（メモリは 0 なので NOP）', () => {
    const { workbench, snapshot } = createHarness();
    workbench.step();
    expect(snapshot()).toMatchObject({ totalSteps: 1, totalTStates: 4 });
    expect(snapshot().cpu.PC).toBe(0x0001);
  });

  it('ブレークポイントの上でも実行する（止めるのは連続実行だけ）', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.toggleBreakpoint(0x0000);
    workbench.toggleBreakpoint(COUNTER_LOOP);
    workbench.step();
    workbench.step();
    expect(snapshot().totalSteps).toBe(2);
    expect(snapshot().stop).toBeUndefined();
  });
});

describe('run / pause', () => {
  it('run は実行中にして知らせ、フレームを 1 つ予約する。その場では実行しない', async () => {
    const { workbench, clock, snapshot, notifications } = await loaded(COUNTER);
    const count = notifications();
    workbench.run();
    expect(snapshot()).toMatchObject({ running: true, totalSteps: 0 });
    expect(notifications()).toBe(count + 1);
    expect(clock.pendingCount).toBe(1);
  });

  it('実行中の run は何もしない', async () => {
    const { workbench, clock, snapshot, notifications } = await loaded(COUNTER);
    workbench.run();
    const before = snapshot();
    const count = notifications();
    workbench.run();
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);
    expect(clock.pendingCount).toBe(1);
  });

  it('既定の速度（100 inst/s）では、1 秒で約 100 命令進む', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    clock.frame();
    clock.frames(125, 8);
    // 開始時の 1 命令 + 100 命令。
    expect(snapshot().totalSteps).toBe(101);
    expect(snapshot().running).toBe(true);
  });

  it('スナップショットを作り直すのは、1 フレームに 1 回まで（1 命令ごとではない）', async () => {
    const { workbench, clock, snapshot, notifications } = await loaded(COUNTER);
    workbench.setSpeed('10k');
    workbench.run();
    const count = notifications();
    const version = snapshot().version;
    clock.frame();
    clock.frames(60, 16);
    expect(snapshot().totalSteps).toBe(1 + 9600);
    expect(notifications() - count).toBe(61);
    expect(snapshot().version - version).toBe(61);
  });

  it('1 命令も実行しなかったフレームでは、知らせない', async () => {
    const { workbench, clock, notifications, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1');
    workbench.run();
    clock.frame();
    expect(snapshot().totalSteps).toBe(1);
    const count = notifications();
    const before = snapshot();

    // 16 ミリ秒 × 20 フレーム = 320 ミリ秒。1 inst/s では 1 命令も進まず、実測の値も出ない。
    clock.frames(20, 16);
    expect(notifications()).toBe(count);
    expect(snapshot()).toBe(before);
  });

  it('遅い速度でも、実測の速度が出たフレームでは知らせる', async () => {
    const { workbench, clock, notifications, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1');
    workbench.run();
    clock.frame();
    const count = notifications();
    // 16 ミリ秒 × 32 フレーム = 512 ミリ秒で、実測の値が 1 回出る（1 命令も進んでいない）。
    const { lastStep } = snapshot();
    clock.frames(32, 16);
    expect(notifications()).toBe(count + 1);
    expect(snapshot().totalSteps).toBe(1);
    expect(snapshot().measuredSpeed).toEqual({ instructionsPerSecond: 0, tStatesPerSecond: 0 });
    // 1 命令も実行していないフレームでは、直前の命令の結果（強調の元）を消さない。
    expect(lastStep?.pc).toBe(0x0000);
    expect(snapshot().lastStep).toBe(lastStep);
  });

  it('直前の命令の結果は、そのフレームで最後に実行した命令のもの', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame();
    expect(snapshot().lastStep?.pc).toBe(0x0000);
    // 16 命令: 0x0001 から 3 命令で 1 周するので、16 命令目は INC A（0x0001）。
    clock.frame(16);
    expect(snapshot().totalSteps).toBe(17);
    expect(snapshot().lastStep?.pc).toBe(COUNTER_LOOP);
    expect(snapshot().cpu.PC).toBe(COUNTER_OUT);
  });

  it('pause は実行を止め、理由と PC を知らせる', async () => {
    const { workbench, clock, snapshot, notifications } = await loaded(COUNTER);
    workbench.run();
    clock.frames(10);
    const steps = snapshot().totalSteps;
    const count = notifications();

    workbench.pause();
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({
      cause: 'paused',
      address: snapshot().cpu.PC,
      opcode: undefined,
    });
    expect(notifications()).toBe(count + 1);
    expect(clock.pendingCount).toBe(0);

    clock.frames(10);
    expect(snapshot().totalSteps).toBe(steps);
  });

  it('止まっているときの pause は何もしない', async () => {
    const { workbench, snapshot, notifications } = await loaded(COUNTER);
    const before = snapshot();
    const count = notifications();
    workbench.pause();
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);
  });

  it('pause の後で run すると続きから進み、止まった理由は消える', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    clock.frames(10);
    workbench.pause();
    const steps = snapshot().totalSteps;
    const pc = snapshot().cpu.PC;

    workbench.run();
    expect(snapshot().stop).toBeUndefined();
    clock.frame();
    expect(snapshot().totalSteps).toBe(steps + 1);
    expect(snapshot().lastStep?.pc).toBe(pc);
  });

  it('HALT まで進むと止まり、理由が halted になる', async () => {
    const { workbench, clock, snapshot } = await loaded(HALTING);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame();
    clock.frame(16);
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({
      cause: 'halted',
      address: snapshot().cpu.PC,
      opcode: undefined,
    });
    expect(snapshot()).toMatchObject({ totalSteps: 3, totalTStates: 18 });
    expect(snapshot().cpu).toMatchObject({ A: 0x12, B: 0x34, halted: true });
    expect(clock.pendingCount).toBe(0);
  });

  it('停止した CPU で run しても、実行は始まらない（理由だけ知らせる）', async () => {
    const { workbench, clock, snapshot, notifications } = await loaded(HALTING);
    workbench.step();
    workbench.step();
    workbench.step();
    const count = notifications();
    workbench.run();
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop?.cause).toBe('halted');
    expect(clock.pendingCount).toBe(0);
    expect(notifications()).toBe(count + 1);
  });

  it('未実装の命令で止まり、オペコードとアドレスを知らせる', async () => {
    const { workbench, clock, snapshot } = await loaded(UNIMPLEMENTED);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame();
    clock.frame(16);
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({ cause: 'unimplemented', address: 0x0001, opcode: 0xED });
    expect(snapshot()).toMatchObject({ totalSteps: 1, totalTStates: 4 });
    expect(snapshot().lastStep?.status).toBe('unimplemented');
  });

  it('最初の命令が未実装でも、同じように止まる', async () => {
    const { workbench, clock, snapshot } = await loaded('        ORG 0\n        DB 0xDD,0x21\n');
    workbench.run();
    clock.frame();
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({ cause: 'unimplemented', address: 0x0000, opcode: 0xDD });
    expect(snapshot().totalSteps).toBe(0);
  });
});

describe('速度', () => {
  it('選ぶと、スナップショットに反映して知らせる', async () => {
    const { workbench, snapshot, notifications } = await loaded(COUNTER);
    const count = notifications();
    workbench.setSpeed('4mhz');
    expect(snapshot().speedId).toBe('4mhz');
    expect(notifications()).toBe(count + 1);
  });

  it('同じ速度を選び直しても、何もしない', async () => {
    const { workbench, snapshot, notifications } = await loaded(COUNTER);
    const before = snapshot();
    const count = notifications();
    workbench.setSpeed('100');
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);
  });

  it.each(['', '100 inst/s', 'MAX', '2'])('無い速度 "%s" は拒否し、状態を変えない', async (id) => {
    const { workbench, snapshot } = await loaded(COUNTER);
    const before = snapshot();
    expect(() => workbench.setSpeed(id)).toThrow(RangeError);
    expect(snapshot()).toBe(before);
  });

  it('4MHz では、1 秒で約 4,000,000 T ステート進む', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('4mhz');
    workbench.run();
    clock.frame();
    clock.frames(10, 100);
    const { totalTStates } = snapshot();
    expect(totalTStates).toBeGreaterThanOrEqual(4_000_000);
    // 開始時の 1 命令と、最後の命令で越える分だけ多くなりうる（1 命令は最大 12 T ステート）。
    expect(totalTStates).toBeLessThan(4_000_000 + 24);
  });

  it('最高速では、時計が進むまで実行し続ける', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('max');
    // 命令を実行するたびではなく、時計を読むたびに 3 ミリ秒進める。
    const now = clock.now.bind(clock);
    clock.now = () => {
      clock.time += 3;
      return now();
    };
    workbench.run();
    clock.frame();
    // 開始の時刻から 8 ミリ秒を越えるまで: 2000 命令 × 3 回。
    expect(snapshot().totalSteps).toBe(6000);
    expect(snapshot().running).toBe(true);
  });

  it('実行中に変えると、次のフレームから効く', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    clock.frame();
    clock.frame(100);
    expect(snapshot().totalSteps).toBe(11);
    workbench.setSpeed('10k');
    expect(snapshot().running).toBe(true);
    clock.frame(100);
    expect(snapshot().totalSteps).toBe(11 + 1000);
  });
});

describe('実測の速度', () => {
  it('実行を始めて 500 ミリ秒ぶんたまると出る', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame();
    clock.frames(4, 100);
    expect(snapshot().measuredSpeed).toBeUndefined();
    clock.frame(100);
    expect(snapshot().measuredSpeed?.instructionsPerSecond).toBeCloseTo(1000, 6);
    // 1 周 3 命令で 27 T ステートなので、1 命令あたり 9 T ステート。
    expect(snapshot().measuredSpeed?.tStatesPerSecond).toBeGreaterThan(8900);
    expect(snapshot().measuredSpeed?.tStatesPerSecond).toBeLessThan(9100);
  });

  it('止めた後も、最後の値を出したままにする', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame();
    clock.frames(5, 100);
    workbench.pause();
    expect(snapshot().measuredSpeed?.instructionsPerSecond).toBeCloseTo(1000, 6);
  });

  it('run し直す・速度を変える・Reset する、のどれでも消える', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    const measure = (): void => {
      workbench.run();
      clock.frame();
      clock.frames(5, 100);
      expect(snapshot().measuredSpeed).toBeDefined();
    };
    workbench.setSpeed('1k');

    measure();
    workbench.pause();
    workbench.run();
    expect(snapshot().measuredSpeed).toBeUndefined();
    workbench.pause();

    measure();
    workbench.setSpeed('10k');
    expect(snapshot().measuredSpeed).toBeUndefined();
    workbench.pause();

    measure();
    workbench.reset();
    expect(snapshot().measuredSpeed).toBeUndefined();
  });
});

describe('reset', () => {
  it('CPU を初期化して PC を開始アドレスに戻し、実行の記録を消す', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.step();
    workbench.step();
    workbench.step();
    workbench.reset();
    expect(snapshot()).toMatchObject({
      lastStep: undefined,
      stop: undefined,
      totalSteps: 0,
      totalTStates: 0,
      running: false,
    });
    expect(snapshot().cpu).toEqual(createResetState());
    expect(workbench.board.leds.value).toBe(0x00);
  });

  it('Pause で止まった理由も消える', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    clock.frames(3);
    workbench.pause();
    expect(snapshot().stop?.cause).toBe('paused');
    workbench.reset();
    expect(snapshot().stop).toBeUndefined();
  });

  it('未実装の命令で止まった理由も消える（Step で止まった場合）', async () => {
    const { workbench, snapshot } = await loaded(UNIMPLEMENTED);
    workbench.step();
    workbench.step();
    expect(snapshot().stop?.cause).toBe('unimplemented');
    workbench.reset();
    expect(snapshot().stop).toBeUndefined();
    expect(snapshot().lastStep).toBeUndefined();
  });

  it('メモリ・プログラム・ブレークポイント・速度は変えない', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.toggleBreakpoint(COUNTER_JR);
    workbench.setSpeed('1k');
    const { program, breakpoints } = snapshot();
    workbench.step();
    workbench.reset();
    expect(snapshot().program).toBe(program);
    expect(snapshot().breakpoints).toBe(breakpoints);
    expect(snapshot().speedId).toBe('1k');
    expect(workbench.board.memory.peek(0x0000)).toBe(0xAF);
  });

  it('連続実行中なら止める', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    clock.frames(10);
    workbench.reset();
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toBeUndefined();
    expect(clock.pendingCount).toBe(0);
    clock.frames(10);
    expect(snapshot().totalSteps).toBe(0);
  });

  it('HALT で止まった CPU を、もう一度動かせるようにする', async () => {
    const { workbench, clock, snapshot } = await loaded(HALTING);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame();
    clock.frame(16);
    expect(snapshot().stop?.cause).toBe('halted');

    workbench.reset();
    workbench.run();
    expect(snapshot().running).toBe(true);
    clock.frame();
    clock.frame(16);
    expect(snapshot()).toMatchObject({ totalSteps: 3, running: false });
  });
});

describe('ブレークポイント', () => {
  it('置いて、外せる。変えるたびに新しい集合になる', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    const empty = snapshot().breakpoints;
    workbench.toggleBreakpoint(COUNTER_JR);
    const one = snapshot().breakpoints;
    expect(Array.from(one)).toEqual([COUNTER_JR]);
    expect(one).not.toBe(empty);
    expect(empty.size).toBe(0);

    workbench.toggleBreakpoint(COUNTER_LOOP);
    expect(new Set(snapshot().breakpoints)).toEqual(new Set([COUNTER_JR, COUNTER_LOOP]));
    expect(one.size).toBe(1);

    workbench.toggleBreakpoint(COUNTER_JR);
    expect(Array.from(snapshot().breakpoints)).toEqual([COUNTER_LOOP]);
  });

  it.each([0x0000, 0xFFFF])('両端のアドレス 0x%s に置ける', async (address) => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.toggleBreakpoint(address);
    expect(snapshot().breakpoints.has(address)).toBe(true);
  });

  it.each([-1, 0x10000, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'アドレス %s は拒否し、状態を変えない',
    async (address) => {
      const { workbench, snapshot } = await loaded(COUNTER);
      const before = snapshot();
      expect(() => workbench.toggleBreakpoint(address)).toThrow(RangeError);
      expect(snapshot()).toBe(before);
    },
  );

  it('連続実行は、ブレークポイントの命令を実行する前に止まる', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.toggleBreakpoint(COUNTER_JR);
    workbench.run();
    clock.frame();
    clock.frame(16);
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({ cause: 'breakpoint', address: COUNTER_JR, opcode: undefined });
    expect(snapshot().cpu.PC).toBe(COUNTER_JR);
    // XOR A、INC A、OUT の 3 命令だけ実行した。
    expect(snapshot().totalSteps).toBe(3);
    expect(workbench.board.leds.value).toBe(0x01);
    expect(clock.pendingCount).toBe(0);
  });

  it('ブレークポイントの上から run すると、その命令を実行して先へ進み、次の周でまた止まる', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.toggleBreakpoint(COUNTER_JR);
    workbench.run();
    clock.frame();
    clock.frame(16);
    expect(snapshot().totalSteps).toBe(3);

    for (let round = 2; round <= 5; round++) {
      workbench.run();
      expect(snapshot().stop).toBeUndefined();
      clock.frame();
      clock.frame(16);
      expect(snapshot().stop?.cause).toBe('breakpoint');
      expect(snapshot().cpu.PC).toBe(COUNTER_JR);
      expect(snapshot().totalSteps).toBe(3 * round);
      expect(workbench.board.leds.value).toBe(round);
    }
  });

  it('開始アドレスに置いても、run の最初の 1 命令は実行する', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.toggleBreakpoint(0x0000);
    workbench.run();
    clock.frame();
    expect(snapshot().totalSteps).toBe(1);
    expect(snapshot().running).toBe(true);
  });

  it('実行中に置いたブレークポイントも、次のフレームから効く', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(5);
    workbench.toggleBreakpoint(COUNTER_OUT);
    clock.frame(16);
    expect(snapshot().stop).toEqual({ cause: 'breakpoint', address: COUNTER_OUT, opcode: undefined });
  });

  it('外した後は止まらない', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.toggleBreakpoint(COUNTER_JR);
    workbench.toggleBreakpoint(COUNTER_JR);
    workbench.run();
    clock.frames(10);
    expect(snapshot().running).toBe(true);
  });

  it('clearBreakpoints は全部外す。無ければ何もしない', async () => {
    const { workbench, snapshot, notifications } = await loaded(COUNTER);
    const before = snapshot();
    const count = notifications();
    workbench.clearBreakpoints();
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);

    workbench.toggleBreakpoint(0x0001);
    workbench.toggleBreakpoint(0x0002);
    workbench.clearBreakpoints();
    expect(snapshot().breakpoints.size).toBe(0);
    expect(notifications()).toBe(count + 3);
  });
});

describe('dispose', () => {
  it('連続実行を止め、その後は知らせない', async () => {
    const { workbench, clock, notifications } = await loaded(COUNTER);
    workbench.run();
    clock.frames(3);
    const count = notifications();
    workbench.dispose();
    expect(clock.pendingCount).toBe(0);
    clock.frames(3);
    workbench.step();
    expect(notifications()).toBe(count);
  });
});

describe('サンプルを載せて動かす', () => {
  it.each(SAMPLE_PROGRAMS.map((sample) => [sample.id, sample] as const))(
    '%s: 載せて、最高速で 30 フレーム動かしても、未実装の命令で止まらない',
    async (_id, sample) => {
      const { workbench, clock, snapshot } = createHarness();
      const now = clock.now.bind(clock);
      clock.now = () => {
        clock.time += 4;
        return now();
      };
      expect((await workbench.loadSource(sample.source)).status).toBe('loaded');
      workbench.setSpeed('max');
      workbench.run();
      clock.frames(30);
      expect(snapshot().stop?.cause).not.toBe('unimplemented');
      expect(snapshot().totalSteps).toBeGreaterThan(0);
      if (snapshot().stop !== undefined) {
        expect(snapshot().stop?.cause).toBe('halted');
      }
    },
  );

  it('LED カウンタ: 100 inst/s で 1 秒動かすと、LED が 4 回ほど進む', async () => {
    const { workbench, clock } = createHarness();
    const sample = SAMPLE_PROGRAMS.find(({ id }) => id === 'led-counter');
    await workbench.loadSource(sample?.source ?? '');
    workbench.run();
    clock.frame();
    clock.frames(125, 8);
    // 101 命令。最初の OUT は 3 命令目、その後は 26 命令ごと: 3、29、55、81 命令目の 4 回。
    expect(workbench.board.leds.value).toBe(3);
  });
});
