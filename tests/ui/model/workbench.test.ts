import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { AssembleResult, AssemblerAdapter } from '../../../src/assembler';
import { createResetState } from '../../../src/core';
import { SAMPLE_PROGRAMS } from '../../../src/roms/samples';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { assembledProgram } from '../../helpers/loaded-program';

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
        DB   0xED,0x00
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
      mode: 'standard',
      disks: [],
      // lrexos モードの分（docs/architecture.md S4b-4 (c)・(f)）。標準モードの門は、いつも開。
      gate: 'open',
      inputBlocked: undefined,
      files: undefined,
      cpu: createResetState(),
      lastStep: undefined,
      effect: undefined,
      history: { recording: true, capacity: 10_000, length: 0, position: 0 },
      running: false,
      interruptRequested: false,
      stop: undefined,
      totalSteps: 0,
      totalTStates: 0,
      speedId: '100',
      measuredSpeed: undefined,
      breakpoints: new Set(),
      watchpoints: [],
      program: undefined,
      source: '',
      sourceView: 'editor',
      dirty: false,
      assembleErrors: [],
      // デバイスとターミナルの中身は、workbench-devices.test.ts で確かめる。
      devices: expect.any(Object) as unknown,
      terminal: expect.any(Object) as unknown,
      terminalSettings: expect.any(Object) as unknown,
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
    // エディタの表示の切り替えで 1 回、載せ終えて 1 回。
    expect(notifications()).toBe(2);
    expect(snapshot().cpu.PC).toBe(0x0000);
    expect(assembledProgram(snapshot().program)?.source).toBe(COUNTER);
    expect(assembledProgram(snapshot().program)?.assembled.symbols.get('LOOP')).toBe(COUNTER_LOOP);
    expect(snapshot()).toMatchObject({ source: COUNTER, dirty: false, assembleErrors: [] });
    // AF（XOR A）、3C（INC A）、D3 10（OUT）、18 FB（JR）
    expect([0, 1, 2, 3, 4, 5].map((address) => workbench.board.memory.peek(address))).toEqual([
      0xAF, 0x3C, 0xD3, 0x10, 0x18, 0xFB,
    ]);
  });

  it('アセンブルを待たずに、エディタのソースを先に切り替える', async () => {
    const { workbench, snapshot, notifications } = createHarness();
    const pending = workbench.loadSource(COUNTER);
    expect(notifications()).toBe(1);
    expect(snapshot()).toMatchObject({ source: COUNTER, dirty: true, program: undefined });
    await pending;
    expect(snapshot().dirty).toBe(false);
  });

  it('エディタと同じソースを載せるときは、載せ終えたときだけ知らせる', async () => {
    const { workbench, notifications } = createHarness();
    workbench.setSource(COUNTER);
    const count = notifications();
    await workbench.loadSource(COUNTER);
    expect(notifications()).toBe(count + 1);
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

  it('エラーがあれば、理由を返して残し、ボードと実行状態は変えない', async () => {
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
      expect(outcome.errors).toBe(snapshot().assembleErrors);
    }
    // エディタの表示の切り替えで 1 回、エラーで 1 回。
    expect(notifications()).toBe(count + 2);
    expect(snapshot()).toMatchObject({ source: BROKEN, dirty: true });
    expect(Object.isFrozen(snapshot().assembleErrors)).toBe(true);

    // ボードに載っているのは、前のプログラムのまま。
    expect(snapshot().program).toBe(before.program);
    expect(snapshot().breakpoints).toBe(before.breakpoints);
    expect(snapshot().lastStep).toBe(before.lastStep);
    expect(snapshot().cpu).toEqual(before.cpu);
    expect(snapshot()).toMatchObject({ totalSteps: 1, totalTStates: 4, stop: undefined });
    expect(workbench.board.memory.peek(0x0000)).toBe(0xAF);
  });

  it('次に成功すると、エラーは消える', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    await workbench.loadSource(BROKEN);
    expect(snapshot().assembleErrors).not.toEqual([]);
    await workbench.loadSource(HALTING);
    expect(snapshot()).toMatchObject({ assembleErrors: [], dirty: false, source: HALTING });
  });

  it('次も失敗すると、エラーは新しいものに置き換わる', async () => {
    const { workbench, snapshot } = createHarness();
    await workbench.loadSource(BROKEN);
    const first = snapshot().assembleErrors;
    await workbench.loadSource('        ORG 0\n\n\n\n        JP UNDEFINED_LABEL\n');
    expect(snapshot().assembleErrors).not.toBe(first);
    expect(snapshot().assembleErrors.map(({ line }) => line)).toEqual([5]);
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
    expect(assembledProgram(snapshot().program)?.source).toBe(HALTING);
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
    expect(snapshot().source).toBe(HALTING);

    // 後から呼んだほうが先に終わる。
    await deferred.finish(1);
    expect(await second).toMatchObject({ status: 'loaded' });
    expect(assembledProgram(snapshot().program)?.source).toBe(HALTING);

    await deferred.finish(0);
    expect(await first).toEqual({ status: 'superseded' });
    expect(assembledProgram(snapshot().program)?.source).toBe(HALTING);
    expect(snapshot()).toMatchObject({ source: HALTING, dirty: false });
    expect(workbench.board.memory.peek(0x0000)).toBe(0x3E);
    // エディタの表示の切り替えが 2 回、載せ終えて 1 回。捨てた結果では知らせない。
    expect(notifications()).toBe(3);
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
    expect(assembledProgram(snapshot().program)?.source).toBe(HALTING);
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

  it('アセンブラが返したプログラムをボードが拒否したら、エラーとして返して残し、ボードは変えない', async () => {
    const real = createAsm80Adapter();
    const assembler: AssemblerAdapter = {
      name: 'broken',
      assemble: async (source) => {
        const result = await real.assemble(source);
        return result.ok ? { ok: true, program: { ...result.program, entry: 0x10000 } } : result;
      },
    };
    const { workbench, snapshot } = createHarness(assembler);
    const outcome = await workbench.loadSource(COUNTER);
    expect(outcome.status).toBe('failed');
    if (outcome.status === 'failed') {
      expect(outcome.errors).toHaveLength(1);
      expect(outcome.errors[0]?.line).toBeUndefined();
      expect(outcome.errors[0]?.message).not.toBe('');
    }
    expect(snapshot().assembleErrors).toHaveLength(1);
    expect(snapshot()).toMatchObject({ program: undefined, dirty: true, totalSteps: 0 });
    expect(workbench.board.memory.peek(0x0000)).toBe(0x00);
  });
});

describe('ソースの編集と未反映の変更', () => {
  it('setSource はソースを書き換えて知らせる。ボードは変えない', async () => {
    const { workbench, snapshot, notifications } = await loaded(COUNTER);
    const before = snapshot();
    const count = notifications();
    workbench.setSource(`${COUNTER}; comment\n`);
    expect(notifications()).toBe(count + 1);
    expect(snapshot()).toMatchObject({ source: `${COUNTER}; comment\n`, dirty: true });
    expect(snapshot().program).toBe(before.program);
    expect(snapshot().cpu).toEqual(before.cpu);
    expect(workbench.board.memory.peek(0x0000)).toBe(0xAF);
  });

  it('同じソースなら何もしない', async () => {
    const { workbench, snapshot, notifications } = await loaded(COUNTER);
    const before = snapshot();
    const count = notifications();
    workbench.setSource(COUNTER);
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);
  });

  it('元のソースに戻すと、未反映の変更は無くなる', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.setSource('');
    expect(snapshot().dirty).toBe(true);
    workbench.setSource(COUNTER);
    expect(snapshot().dirty).toBe(false);
  });

  it('1 文字の違い（末尾の改行）でも、未反映の変更として扱う', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.setSource(`${COUNTER}\n`);
    expect(snapshot().dirty).toBe(true);
  });

  it('プログラムを載せる前は、ソースが空でなければ未反映', () => {
    const { workbench, snapshot } = createHarness();
    expect(snapshot().dirty).toBe(false);
    workbench.setSource(' ');
    expect(snapshot().dirty).toBe(true);
    workbench.setSource('');
    expect(snapshot().dirty).toBe(false);
  });

  it('連続実行中でも編集でき、実行は続く', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    clock.frames(3);
    workbench.setSource('; editing');
    expect(snapshot()).toMatchObject({ running: true, dirty: true });
    const steps = snapshot().totalSteps;
    clock.frame(100);
    expect(snapshot().totalSteps).toBeGreaterThan(steps);
  });

  it('assemble は、エディタのソースをアセンブルして載せる', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.setSource(HALTING);
    const outcome = await workbench.assemble();
    expect(outcome.status).toBe('loaded');
    expect(snapshot()).toMatchObject({ source: HALTING, dirty: false });
    expect(assembledProgram(snapshot().program)?.source).toBe(HALTING);
    expect(workbench.board.memory.peek(0x0000)).toBe(0x3E);
  });

  it('assemble が失敗しても、エディタのソースはそのまま残る', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.setSource(BROKEN);
    expect((await workbench.assemble()).status).toBe('failed');
    expect(snapshot()).toMatchObject({ source: BROKEN, dirty: true });
    expect(assembledProgram(snapshot().program)?.source).toBe(COUNTER);
  });

  it('アセンブルの間に編集したら、載ったプログラムに対して未反映になる', async () => {
    const deferred = createDeferredAssembler();
    const { workbench, snapshot } = createHarness(deferred.assembler);
    const pending = workbench.loadSource(COUNTER);
    workbench.setSource(`${COUNTER}; typed while assembling\n`);
    await deferred.finish(0);
    expect((await pending).status).toBe('loaded');
    expect(assembledProgram(snapshot().program)?.source).toBe(COUNTER);
    expect(snapshot()).toMatchObject({ source: `${COUNTER}; typed while assembling\n`, dirty: true });
  });

  it('エラーの行番号は、ソースの行数に収める', async () => {
    const assembler: AssemblerAdapter = {
      name: 'out-of-range',
      assemble: () =>
        Promise.resolve({
          ok: false,
          errors: [
            { line: 0, message: 'zero' },
            { line: 99, message: 'beyond' },
            { line: 2, message: 'inside' },
            { line: undefined, message: 'unknown' },
          ],
        }),
    };
    const { workbench, snapshot } = createHarness(assembler);
    await workbench.loadSource('one\ntwo\nthree');
    expect(snapshot().assembleErrors).toEqual([
      { line: 1, message: 'zero' },
      { line: 3, message: 'beyond' },
      { line: 2, message: 'inside' },
      { line: undefined, message: 'unknown' },
    ]);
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
      bytes: undefined,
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

  it('未実装の命令では、実行せずに止まり、バイト列とアドレスを知らせる', async () => {
    const { workbench, snapshot } = await loaded(UNIMPLEMENTED);
    workbench.step();
    expect(snapshot().stop).toBeUndefined();
    const before = snapshot().cpu;

    workbench.step();
    expect(snapshot().stop).toEqual({ cause: 'unimplemented', address: 0x0001, bytes: [0xED, 0x00] });
    expect(snapshot().cpu).toEqual(before);
    expect(snapshot()).toMatchObject({ totalSteps: 1, totalTStates: 4 });
    expect(snapshot().lastStep?.status).toBe('unimplemented');

    // 何度押しても同じ。
    workbench.step();
    expect(snapshot().stop).toEqual({ cause: 'unimplemented', address: 0x0001, bytes: [0xED, 0x00] });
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
      bytes: undefined,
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
      bytes: undefined,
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

  it('未実装の命令で止まり、バイト列とアドレスを知らせる', async () => {
    const { workbench, clock, snapshot } = await loaded(UNIMPLEMENTED);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame();
    clock.frame(16);
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({ cause: 'unimplemented', address: 0x0001, bytes: [0xED, 0x00] });
    expect(snapshot()).toMatchObject({ totalSteps: 1, totalTStates: 4 });
    expect(snapshot().lastStep?.status).toBe('unimplemented');
  });

  it('最初の命令が未実装でも、同じように止まる', async () => {
    const { workbench, clock, snapshot } = await loaded('        ORG 0\n        DB 0xDD,0x00\n');
    workbench.run();
    clock.frame();
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({ cause: 'unimplemented', address: 0x0000, bytes: [0xDD, 0x00] });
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

  it('Run の直後、最初のフレームの前に遅い速度へ変えても、最初のフレームで 1 命令を実行する', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.run();
    workbench.setSpeed('1');
    clock.frame(16);
    expect(snapshot()).toMatchObject({ totalSteps: 1, running: true });
    // その後は 1 inst/s: 次の命令は 1 秒後（62.5 ミリ秒 × 16 フレーム）。
    clock.frames(15, 62.5);
    expect(snapshot().totalSteps).toBe(1);
    clock.frame(62.5);
    expect(snapshot().totalSteps).toBe(2);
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

describe('命令数と T ステート数の累計', () => {
  it('履歴の容量を超えて実行しても、数え続ける（履歴に残っている数ではない）', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    const { history } = workbench.board;
    workbench.setSpeed('4mhz');
    workbench.run();
    clock.frames(5);
    workbench.pause();

    const { totalSteps, totalTStates } = snapshot();
    expect(history.length).toBe(history.capacity);
    expect(totalSteps).toBeGreaterThan(history.capacity * 2);
    // 止めた位置によって端数は出るが、COUNTER は 3 命令で 27 T ステートの繰り返し
    expect(totalTStates / totalSteps).toBeCloseTo(9, 2);
  });

  it('履歴の記録を止めていても、数える', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.board.history.setRecording(false);
    workbench.step();
    workbench.step();

    // XOR A (4) + INC A (4)
    expect(snapshot()).toMatchObject({ totalSteps: 2, totalTStates: 8 });
    expect(workbench.board.history.length).toBe(0);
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
    expect(snapshot().stop).toEqual({ cause: 'breakpoint', address: COUNTER_JR, bytes: undefined });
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
    expect(snapshot().stop).toEqual({ cause: 'breakpoint', address: COUNTER_OUT, bytes: undefined });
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

describe('ソースの行のブレークポイント', () => {
  // COUNTER の行: 1 空行、2 ORG、3 XOR A、4 INC A、5 OUT、6 JR
  const LINE_ORG = 2;
  const LINE_INC = 4;
  const LINE_JR = 6;

  it('命令の行に置くと、その命令のアドレスのブレークポイントになる', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    expect(workbench.toggleBreakpointAtLine(LINE_JR)).toBe(true);
    expect(Array.from(snapshot().breakpoints)).toEqual([COUNTER_JR]);
    expect(workbench.toggleBreakpointAtLine(LINE_INC)).toBe(true);
    expect(new Set(snapshot().breakpoints)).toEqual(new Set([COUNTER_JR, COUNTER_LOOP]));
  });

  it('もう一度呼ぶと外れる', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.toggleBreakpointAtLine(LINE_JR);
    expect(workbench.toggleBreakpointAtLine(LINE_JR)).toBe(true);
    expect(snapshot().breakpoints.size).toBe(0);
  });

  it('アドレスで置いたブレークポイントを、行から外せる（逆も同じ）', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.toggleBreakpoint(COUNTER_JR);
    workbench.toggleBreakpointAtLine(LINE_JR);
    expect(snapshot().breakpoints.size).toBe(0);

    workbench.toggleBreakpointAtLine(LINE_INC);
    workbench.toggleBreakpoint(COUNTER_LOOP);
    expect(snapshot().breakpoints.size).toBe(0);
  });

  it.each([0, 1, LINE_ORG, 7, 100, -1, 1.5])(
    '命令の無い行 %s には置けない（何もせず、知らせもしない）',
    async (line) => {
      const { workbench, snapshot, notifications } = await loaded(COUNTER);
      const before = snapshot();
      const count = notifications();
      expect(workbench.toggleBreakpointAtLine(line)).toBe(false);
      expect(snapshot()).toBe(before);
      expect(notifications()).toBe(count);
    },
  );

  it('データの行（DB）には置けない', async () => {
    const { workbench, snapshot } = await loaded('        ORG 0\n        NOP\n        DB 1,2,3\n');
    expect(workbench.toggleBreakpointAtLine(3)).toBe(false);
    expect(workbench.toggleBreakpointAtLine(2)).toBe(true);
    expect(Array.from(snapshot().breakpoints)).toEqual([0x0000]);
  });

  it('未反映の変更があるあいだは、置くことも外すこともできない', async () => {
    const { workbench, snapshot } = await loaded(COUNTER);
    workbench.toggleBreakpointAtLine(LINE_JR);
    workbench.setSource(`\n${COUNTER}`);
    expect(workbench.toggleBreakpointAtLine(LINE_JR)).toBe(false);
    expect(workbench.toggleBreakpointAtLine(LINE_INC)).toBe(false);
    expect(Array.from(snapshot().breakpoints)).toEqual([COUNTER_JR]);

    // アドレスで指定するブレークポイントは、メモリと対応しているので、そのまま使える。
    workbench.toggleBreakpoint(COUNTER_LOOP);
    expect(snapshot().breakpoints.size).toBe(2);
  });

  it('プログラムを載せる前は置けない', () => {
    const { workbench } = createHarness();
    expect(workbench.toggleBreakpointAtLine(1)).toBe(false);
  });

  it('行に置いたブレークポイントで、連続実行が止まる', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.toggleBreakpointAtLine(LINE_JR);
    workbench.run();
    clock.frame();
    clock.frame(16);
    expect(snapshot().stop).toEqual({ cause: 'breakpoint', address: COUNTER_JR, bytes: undefined });
  });

  it('マクロの本体の行は、展開したすべての場所の印をまとめて外す', async () => {
    const source = [
      'BUMP:   .MACRO',
      '        INC  A',
      '        .ENDM',
      '        BUMP',
      '        NOP',
      '        BUMP',
      '        HALT',
    ].join('\n');
    const { workbench, snapshot } = await loaded(source);
    // 本体の行（2 行目）は 0x0000 と 0x0002 の 2 か所に展開される。置くのは最も小さいアドレス。
    expect(workbench.toggleBreakpointAtLine(2)).toBe(true);
    expect(Array.from(snapshot().breakpoints)).toEqual([0x0000]);
    workbench.toggleBreakpoint(0x0002);
    expect(workbench.toggleBreakpointAtLine(2)).toBe(true);
    expect(snapshot().breakpoints.size).toBe(0);

    // 2 か所目だけに置かれているときも、置き足さずに外す（その行の印を消す操作なので）。
    workbench.toggleBreakpoint(0x0002);
    expect(workbench.toggleBreakpointAtLine(2)).toBe(true);
    expect(snapshot().breakpoints.size).toBe(0);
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
