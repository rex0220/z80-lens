import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { AssemblerAdapter } from '../../../src/assembler';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Workbench のうち、履歴（タイムトラベル）に関わる部分（docs/architecture.md P3-2、P3-8 (a)）。
// 本物のボード・本物のアセンブラ・偽の時計で動かす。

/** 0x0000: XOR A / 0x0001: INC A / 0x0002: OUT (0x10),A / 0x0004: JR 0x0001（1 周 3 命令） */
const COUNTER = `
        ORG  0x0000
START:  XOR  A
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
`;
const COUNTER_OUT = 0x0002;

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

/** "Hi" を送り、その後は届いた文字を送り返す。 */
const HELLO_ECHO = `
        ORG  0x0000
        LD   A,0x48
        OUT  (0x00),A
        LD   A,0x69
        OUT  (0x00),A
WAIT:   IN   A,(0x01)
        AND  0x01
        JR   Z,WAIT
        IN   A,(0x00)
        OUT  (0x00),A
        JR   WAIT
`;

/** RAM の 0x8000 を数え上げながら、DIP スイッチの値を LED に出し続ける（1 周 4 命令）。 */
const MIRROR = `
        ORG  0x0000
        LD   HL,0x8000
LOOP:   INC  (HL)
        IN   A,(0x11)
        OUT  (0x10),A
        JR   LOOP
`;

const BROKEN = `
        ORG  0x0000
        LD   A,
`;

interface Harness {
  readonly clock: FakeClock;
  readonly workbench: Workbench;
  notifications(): number;
  snapshot(): WorkbenchSnapshot;
  /** ターミナルの画面の文字（行を改行でつないだもの）。 */
  terminalText(): string;
}

async function loaded(source: string): Promise<Harness> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  let count = 0;
  workbench.subscribe(() => {
    count++;
  });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  return {
    clock,
    workbench,
    notifications: () => count,
    snapshot: () => workbench.getSnapshot(),
    terminalText: () => workbench.getSnapshot().terminal.lines.join('\n'),
  };
}

/** `count` 回 Step し、位置ごとのスナップショット（`[n]` は n 回 Step した後）を返す。 */
function stepRecording(harness: Harness, count: number): WorkbenchSnapshot[] {
  const snapshots = [harness.snapshot()];
  for (let step = 0; step < count; step++) {
    harness.workbench.step();
    snapshots.push(harness.snapshot());
  }
  return snapshots;
}

/** 位置によって決まる部分（スナップショットのうち、履歴で戻るもの）。 */
function stateOf(snapshot: WorkbenchSnapshot) {
  return {
    cpu: snapshot.cpu,
    lastStep: snapshot.lastStep,
    totalSteps: snapshot.totalSteps,
    totalTStates: snapshot.totalTStates,
    leds: snapshot.devices.leds,
    dip: snapshot.devices.dip,
    sevenSegment: snapshot.devices.sevenSegment,
    position: snapshot.history.position,
  };
}

// ---------------------------------------------------------------------------
// スナップショットの history
// ---------------------------------------------------------------------------

describe('スナップショットの history', () => {
  it('最初は、記録が有効で、記録は無い。容量は 10,000', async () => {
    const { snapshot } = await loaded(COUNTER);
    expect(snapshot().history).toEqual({ recording: true, capacity: 10_000, length: 0, position: 0 });
    expect(Object.isFrozen(snapshot().history)).toBe(true);
  });

  it('Step のたびに、記録の数と位置が 1 ずつ増える', async () => {
    const harness = await loaded(COUNTER);
    const snapshots = stepRecording(harness, 3);
    expect(snapshots.map(({ history }) => [history.position, history.length])).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });

  it('変わっていなければ、前のスナップショットと同じオブジェクト', async () => {
    const harness = await loaded(COUNTER);
    harness.workbench.step();
    const before = harness.snapshot();

    harness.workbench.setSpeed('1k');
    harness.workbench.toggleBreakpoint(0x0001);

    expect(harness.snapshot()).not.toBe(before);
    expect(harness.snapshot().history).toBe(before.history);
  });

  it('変わったら、新しいオブジェクト（前のものは書き換えない）', async () => {
    const harness = await loaded(COUNTER);
    harness.workbench.step();
    const before = harness.snapshot().history;

    harness.workbench.step();

    expect(harness.snapshot().history).not.toBe(before);
    expect(before).toEqual({ recording: true, capacity: 10_000, length: 1, position: 1 });
  });

  it('容量いっぱいで走り続けているあいだは、同じオブジェクトのまま', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('4mhz');
    workbench.run();
    clock.frames(4);
    const before = snapshot();
    expect(before.history).toMatchObject({ length: 10_000, position: 10_000 });

    clock.frame(16);

    expect(snapshot().totalSteps).toBeGreaterThan(before.totalSteps);
    expect(snapshot().history).toBe(before.history);
  });

  it('連続実行中は、フレームごとに位置が進む', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame(16);
    const first = snapshot().history;
    clock.frame(16);
    const second = snapshot().history;

    expect(second.position).toBeGreaterThan(first.position);
    expect(second.length).toBe(second.position);
    expect(snapshot().totalSteps).toBe(second.position);
  });
});

// ---------------------------------------------------------------------------
// stepBack
// ---------------------------------------------------------------------------

describe('stepBack', () => {
  it('直前の 1 命令を取り消した状態になる（CPU・デバイス・累計・直前の命令）', async () => {
    const harness = await loaded(COUNTER);
    const snapshots = stepRecording(harness, 6);

    harness.workbench.stepBack();

    expect(stateOf(harness.snapshot())).toEqual(stateOf(snapshots[5] as WorkbenchSnapshot));
    expect(harness.snapshot().history).toEqual({
      recording: true,
      capacity: 10_000,
      length: 6,
      position: 5,
    });
  });

  it('続けて戻すと、1 命令ずつ戻る。どの位置も、Step で着いたときと同じ', async () => {
    const harness = await loaded(COUNTER);
    const snapshots = stepRecording(harness, 9);

    for (let position = 8; position >= 0; position--) {
      harness.workbench.stepBack();
      expect(stateOf(harness.snapshot()), `position ${position}`).toEqual(
        stateOf(snapshots[position] as WorkbenchSnapshot),
      );
    }
  });

  it('LED への出力も戻る', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 6); // XOR / INC / OUT(1) / JR / INC / OUT(2)
    expect(harness.snapshot().devices.leds).toBe(0x02);

    harness.workbench.stepBack();
    expect(harness.snapshot().devices.leds).toBe(0x01);
    harness.workbench.stepBack();
    harness.workbench.stepBack();
    harness.workbench.stepBack();
    expect(harness.snapshot().devices.leds).toBe(0x00);
  });

  it('1 回の操作で、スナップショットを 1 つ出す', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 3);
    const count = harness.notifications();
    const version = harness.snapshot().version;

    harness.workbench.stepBack();

    expect(harness.notifications()).toBe(count + 1);
    expect(harness.snapshot().version).toBe(version + 1);
  });

  it('いちばん古い位置では、何もしない（知らせない）', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 2);
    harness.workbench.stepBack();
    harness.workbench.stepBack();
    const before = harness.snapshot();
    const count = harness.notifications();
    expect(before.history.position).toBe(0);

    harness.workbench.stepBack();

    expect(harness.snapshot()).toBe(before);
    expect(harness.notifications()).toBe(count);
  });

  it('記録が無いとき（載せた直後）は、何もしない', async () => {
    const harness = await loaded(COUNTER);
    const before = harness.snapshot();
    harness.workbench.stepBack();
    expect(harness.snapshot()).toBe(before);
  });

  it('いちばん古い位置まで戻ると、直前の命令は無くなる', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 2);

    harness.workbench.stepBack();
    expect(harness.snapshot().lastStep).toMatchObject({ pc: 0x0000 });
    harness.workbench.stepBack();

    expect(harness.snapshot().lastStep).toBeUndefined();
    expect(harness.snapshot().cpu.PC).toBe(0x0000);
    expect(harness.snapshot().totalSteps).toBe(0);
  });

  it('連続実行中は、何もしない', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(3);
    const before = snapshot();

    workbench.stepBack();

    expect(snapshot()).toBe(before);
    expect(workbench.board.history.isAtLatest).toBe(true);
  });

  it('HALT で止まった後に戻すと、止まった理由が消え、また Step できる', async () => {
    const harness = await loaded(HALTING);
    stepRecording(harness, 3);
    expect(harness.snapshot().stop).toMatchObject({ cause: 'halted' });

    harness.workbench.stepBack();

    expect(harness.snapshot().stop).toBeUndefined();
    expect(harness.snapshot().cpu.halted).toBe(false);
    harness.workbench.step();
    expect(harness.snapshot().stop).toMatchObject({ cause: 'halted' });
    expect(harness.snapshot().history).toMatchObject({ length: 3, position: 3 });
  });

  it('Pause やブレークポイントで止まった理由は、戻すと消える', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(3);
    workbench.pause();
    expect(snapshot().stop).toMatchObject({ cause: 'paused' });

    workbench.stepBack();
    expect(snapshot().stop).toBeUndefined();

    workbench.toggleBreakpoint(COUNTER_OUT);
    workbench.run();
    clock.frames(3);
    expect(snapshot().stop).toMatchObject({ cause: 'breakpoint' });
    workbench.stepBack();
    expect(snapshot().stop).toBeUndefined();
  });

  it('未実装の命令で止まった後に戻すと、その手前の命令の結果になる', async () => {
    const harness = await loaded(UNIMPLEMENTED);
    harness.workbench.step();
    harness.workbench.step();
    expect(harness.snapshot().stop).toMatchObject({ cause: 'unimplemented' });
    expect(harness.snapshot().lastStep).toMatchObject({ status: 'unimplemented' });

    harness.workbench.stepBack();

    expect(harness.snapshot().stop).toBeUndefined();
    expect(harness.snapshot().lastStep).toBeUndefined();
    expect(harness.snapshot().cpu.PC).toBe(0x0000);
  });
});

// ---------------------------------------------------------------------------
// seekHistory
// ---------------------------------------------------------------------------

describe('seekHistory', () => {
  it('どの位置へ移っても、Step で着いたときと同じ状態になる', async () => {
    const harness = await loaded(COUNTER);
    const snapshots = stepRecording(harness, 12);

    for (const position of [5, 0, 12, 11, 1, 7, 6, 12, 3]) {
      harness.workbench.seekHistory(position);
      expect(stateOf(harness.snapshot()), `position ${position}`).toEqual(
        stateOf(snapshots[position] as WorkbenchSnapshot),
      );
      expect(harness.snapshot().history.length).toBe(12);
    }
  });

  it('1 回の操作で、スナップショットを 1 つ出す（何件ぶん動いても）', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 12);
    const count = harness.notifications();

    harness.workbench.seekHistory(2);

    expect(harness.notifications()).toBe(count + 1);
  });

  it('今の位置を指したら、何もしない', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 5);
    harness.workbench.seekHistory(3);
    const before = harness.snapshot();
    const count = harness.notifications();

    harness.workbench.seekHistory(3);

    expect(harness.snapshot()).toBe(before);
    expect(harness.notifications()).toBe(count);
  });

  it('範囲の外と整数でない位置は例外になり、何も変わらない', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 5);
    const before = harness.snapshot();

    for (const position of [-1, 6, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => harness.workbench.seekHistory(position), String(position)).toThrow(RangeError);
    }

    expect(harness.snapshot()).toBe(before);
    expect(harness.workbench.board.history.position).toBe(5);
  });

  it('連続実行中は、何もしない', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(3);
    const before = snapshot();

    workbench.seekHistory(1);

    expect(snapshot()).toBe(before);
    expect(workbench.board.history.isAtLatest).toBe(true);
  });

  it('HALT の後の位置へ移ると、止まった理由を出す。その手前では出さない', async () => {
    const harness = await loaded(HALTING);
    stepRecording(harness, 3);

    harness.workbench.seekHistory(1);
    expect(harness.snapshot().stop).toBeUndefined();
    harness.workbench.seekHistory(3);
    expect(harness.snapshot().stop).toEqual({ cause: 'halted', address: 0x0005, opcode: undefined });
  });

  it('容量いっぱいまで走った後でも、いちばん古い位置まで移れる', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('4mhz');
    workbench.run();
    clock.frames(4);
    workbench.pause();
    const latest = snapshot();

    workbench.seekHistory(0);

    expect(snapshot().history).toMatchObject({ length: 10_000, position: 0 });
    expect(snapshot().totalSteps).toBe(latest.totalSteps - 10_000);
    expect(snapshot().lastStep).toBeUndefined();
    workbench.seekHistory(10_000);
    expect(stateOf(snapshot())).toEqual(stateOf(latest));
  });
});

// ---------------------------------------------------------------------------
// goToLatest
// ---------------------------------------------------------------------------

describe('goToLatest', () => {
  it('過去の位置から、最新の位置へ移る', async () => {
    const harness = await loaded(COUNTER);
    const snapshots = stepRecording(harness, 8);
    harness.workbench.seekHistory(2);
    const count = harness.notifications();

    harness.workbench.goToLatest();

    expect(stateOf(harness.snapshot())).toEqual(stateOf(snapshots[8] as WorkbenchSnapshot));
    expect(harness.notifications()).toBe(count + 1);
  });

  it('すでに最新なら、何もしない', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 3);
    const before = harness.snapshot();

    harness.workbench.goToLatest();

    expect(harness.snapshot()).toBe(before);
  });

  it('連続実行中（過去の記録をなぞっている途中）は、何もしない', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('4mhz');
    workbench.run();
    clock.frames(2);
    workbench.pause();
    workbench.seekHistory(0);
    workbench.setSpeed('100');
    workbench.run();
    clock.frame(16);
    const before = snapshot();
    expect(before.history.position).toBe(1);

    workbench.goToLatest();

    expect(snapshot()).toBe(before);
  });

  it('最新の位置で CPU が停止していれば、止まった理由を出す', async () => {
    const harness = await loaded(HALTING);
    stepRecording(harness, 3);
    harness.workbench.seekHistory(0);
    expect(harness.snapshot().stop).toBeUndefined();

    harness.workbench.goToLatest();

    expect(harness.snapshot().stop).toMatchObject({ cause: 'halted' });
  });
});

// ---------------------------------------------------------------------------
// 過去の位置からの Step と Run
// ---------------------------------------------------------------------------

describe('過去の位置での Step', () => {
  it('記録を 1 つ先へ進める。着いた状態は、最初に Step で着いたときと同じ', async () => {
    const harness = await loaded(COUNTER);
    const snapshots = stepRecording(harness, 8);
    harness.workbench.seekHistory(3);

    for (let position = 4; position <= 8; position++) {
      harness.workbench.step();
      expect(stateOf(harness.snapshot()), `position ${position}`).toEqual(
        stateOf(snapshots[position] as WorkbenchSnapshot),
      );
    }
    expect(harness.snapshot().history).toMatchObject({ length: 8, position: 8 });
  });

  it('最新に着いた後の Step は、新しく実行して記録を足す', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 4);
    harness.workbench.stepBack();

    harness.workbench.step();
    harness.workbench.step();

    expect(harness.snapshot().history).toMatchObject({ length: 5, position: 5 });
    expect(harness.snapshot().totalSteps).toBe(5);
  });

  it('実行し直さないので、UART の出力がターミナルに 2 度出ない', async () => {
    const harness = await loaded(HELLO_ECHO);
    stepRecording(harness, 4);
    expect(harness.terminalText()).toBe('Hi');

    harness.workbench.seekHistory(0);
    expect(harness.terminalText()).toBe('Hi');
    for (let step = 0; step < 4; step++) {
      harness.workbench.step();
    }

    expect(harness.terminalText()).toBe('Hi');
    expect(harness.snapshot().history).toMatchObject({ length: 4, position: 4 });
  });
});

describe('過去の位置からの Run', () => {
  /** 4MHz で少し走らせて止め、いちばん古い位置へ戻す。 */
  async function rewound(): Promise<Harness & { latest: WorkbenchSnapshot }> {
    const harness = await loaded(COUNTER);
    harness.workbench.setSpeed('4mhz');
    harness.workbench.run();
    harness.clock.frames(2);
    harness.workbench.pause();
    const latest = harness.snapshot();
    harness.workbench.seekHistory(0);
    return { ...harness, latest };
  }

  it('選んだ速度で、記録を先へ進める', async () => {
    const { workbench, clock, snapshot } = await rewound();
    workbench.setSpeed('1k');
    workbench.run();
    clock.frame(16); // 最初のフレームは 1 命令
    expect(snapshot().history.position).toBe(1);
    clock.frame(16); // 1,000 inst/s × 16 ms = 16 命令

    expect(snapshot().history.position).toBe(17);
    expect(snapshot().running).toBe(true);
    expect(snapshot().history.length).toBe(workbench.board.history.length);
  });

  it('最新に着いたら、そのまま実行を続ける（記録が増えていく）', async () => {
    const { workbench, clock, snapshot, latest } = await rewound();
    const length = latest.history.length;
    expect(length).toBeLessThan(10_000);

    workbench.run();
    clock.frames(4);

    expect(snapshot().running).toBe(true);
    expect(snapshot().history.position).toBe(snapshot().history.length);
    expect(snapshot().totalSteps).toBeGreaterThan(latest.totalSteps);
  });

  it('記録をなぞった先の状態は、最初に実行したときと同じ', async () => {
    const { workbench, clock, snapshot, latest } = await rewound();
    workbench.toggleBreakpoint(latest.cpu.PC);
    workbench.run();
    clock.frames(3);

    // 最新の位置の PC に置いたブレークポイントは、途中の周回でも止まる。止まるたびに再開する
    for (let guard = 0; guard < 20_000 && snapshot().history.position < latest.history.length; guard++) {
      if (!snapshot().running) {
        workbench.run();
      }
      clock.frame(16);
    }

    expect(snapshot().history.position).toBe(latest.history.length);
    expect(snapshot().cpu).toEqual(latest.cpu);
    expect(snapshot().devices.leds).toBe(latest.devices.leds);
    expect(snapshot().totalTStates).toBe(latest.totalTStates);
  });

  it('途中のブレークポイントで止まる（記録をなぞっているあいだも同じに効く）', async () => {
    const { workbench, clock, snapshot } = await rewound();
    workbench.toggleBreakpoint(COUNTER_OUT);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(2);

    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({ cause: 'breakpoint', address: COUNTER_OUT, opcode: undefined });
    expect(workbench.board.history.isAtLatest).toBe(false);
  });

  it('なぞっているあいだは、UART の出力がターミナルに 2 度出ない', async () => {
    const harness = await loaded(HELLO_ECHO);
    harness.workbench.setSpeed('1k');
    harness.workbench.run();
    harness.clock.frames(4);
    harness.workbench.pause();
    expect(harness.terminalText()).toBe('Hi');
    const length = harness.snapshot().history.length;

    harness.workbench.seekHistory(0);
    harness.workbench.run();
    harness.clock.frames(8);

    expect(harness.snapshot().history.length).toBeGreaterThan(length);
    expect(harness.terminalText()).toBe('Hi');
  });
});

// ---------------------------------------------------------------------------
// 演出の合図
// ---------------------------------------------------------------------------

describe('スナップショットの effect', () => {
  it('最初は undefined。Step のたびに新しい番号になる', async () => {
    const harness = await loaded(COUNTER);
    expect(harness.snapshot().effect).toBeUndefined();

    const snapshots = stepRecording(harness, 3);
    const effects = snapshots.slice(1).map(({ effect }) => effect);

    expect(effects.every((effect) => typeof effect === 'number')).toBe(true);
    expect(new Set(effects).size).toBe(3);
    expect(effects).toEqual([...(effects as number[])].sort((a, b) => a - b));
  });

  it('Step Back・位置の移動・「最新へ」でも、新しい番号になる', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 6);
    const seen = [harness.snapshot().effect];

    harness.workbench.stepBack();
    seen.push(harness.snapshot().effect);
    harness.workbench.seekHistory(2);
    seen.push(harness.snapshot().effect);
    harness.workbench.goToLatest();
    seen.push(harness.snapshot().effect);
    harness.workbench.seekHistory(5);
    harness.workbench.step();
    seen.push(harness.snapshot().effect);

    expect(seen.every((effect) => typeof effect === 'number')).toBe(true);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('関係のない操作では変わらない', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 2);
    const effect = harness.snapshot().effect;

    harness.workbench.setSpeed('1k');
    harness.workbench.toggleBreakpoint(0x0004);
    harness.workbench.toggleDipSwitch(1);
    harness.workbench.setSource('; edit');

    expect(harness.snapshot().effect).toBe(effect);
  });

  it('連続実行中と、止めた後は undefined', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.step();
    expect(snapshot().effect).toBeDefined();

    workbench.setSpeed('1k');
    workbench.run();
    expect(snapshot().effect).toBeUndefined();
    clock.frames(3);
    expect(snapshot().effect).toBeUndefined();
    workbench.pause();
    expect(snapshot().effect).toBeUndefined();

    // 止めた後の 1 命令ぶんの動きでは、また出る
    workbench.stepBack();
    expect(snapshot().effect).toBeDefined();
  });

  it('ブレークポイントや HALT で止まった後も undefined', async () => {
    const { workbench, clock, snapshot } = await loaded(HALTING);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(3);

    expect(snapshot().stop).toMatchObject({ cause: 'halted' });
    expect(snapshot().effect).toBeUndefined();
  });

  it('Reset と、プログラムの配置で undefined に戻る', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 2);
    harness.workbench.reset();
    expect(harness.snapshot().effect).toBeUndefined();

    harness.workbench.step();
    expect(harness.snapshot().effect).toBeDefined();
    await harness.workbench.loadSource(HALTING);
    expect(harness.snapshot().effect).toBeUndefined();
  });

  it('Reset の後の番号は、前に使った番号と重ならない', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 2);
    const before = harness.snapshot().effect;
    harness.workbench.reset();

    harness.workbench.step();

    expect(harness.snapshot().effect).toBeGreaterThan(before ?? Number.NaN);
  });

  it('いちばん古い位置へ着いたとき（演出する命令が無い）は undefined', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 3);

    harness.workbench.seekHistory(0);

    expect(harness.snapshot().lastStep).toBeUndefined();
    expect(harness.snapshot().effect).toBeUndefined();
  });

  it('未実装の命令で進めなかった Step では undefined', async () => {
    const harness = await loaded(UNIMPLEMENTED);
    harness.workbench.step();
    expect(harness.snapshot().effect).toBeDefined();

    harness.workbench.step();

    expect(harness.snapshot().stop).toMatchObject({ cause: 'unimplemented' });
    expect(harness.snapshot().effect).toBeUndefined();
  });

  it('停止した CPU での Step（何も進まない）では変わらない', async () => {
    const harness = await loaded(HALTING);
    stepRecording(harness, 3);
    const effect = harness.snapshot().effect;

    harness.workbench.step();

    expect(harness.snapshot().effect).toBe(effect);
    expect(harness.snapshot().history.length).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// 過去の位置での入力
// ---------------------------------------------------------------------------

describe('過去の位置での入力', () => {
  async function inPast(source: string): Promise<Harness> {
    const harness = await loaded(source);
    stepRecording(harness, 8);
    harness.workbench.stepBack();
    return harness;
  }

  it('typeText は何も送らず、refused で知らせる（スナップショットも出さない）', async () => {
    const harness = await inPast(HELLO_ECHO);
    harness.workbench.setTerminalSettings({ localEcho: true });
    const before = harness.snapshot();
    const count = harness.notifications();

    const result = harness.workbench.typeText('abc');

    expect(result).toEqual({ sent: 0, dropped: 0, skipped: 0, refused: true });
    expect(harness.snapshot()).toBe(before);
    expect(harness.notifications()).toBe(count);
    expect(harness.workbench.board.uart.getState().rxCount).toBe(0);
    expect(harness.terminalText()).toBe('Hi');
  });

  it('ASCII でない文字だけでも、refused（数えない）', async () => {
    const harness = await inPast(HELLO_ECHO);
    expect(harness.workbench.typeText('あ')).toEqual({ sent: 0, dropped: 0, skipped: 0, refused: true });
    expect(harness.workbench.typeText('')).toEqual({ sent: 0, dropped: 0, skipped: 0, refused: true });
  });

  it('sendBreak は何もせず、false を返す', async () => {
    const harness = await inPast(HELLO_ECHO);
    harness.workbench.setTerminalSettings({ localEcho: true });
    const before = harness.snapshot();

    expect(harness.workbench.sendBreak()).toBe(false);

    expect(harness.snapshot()).toBe(before);
    expect(harness.workbench.board.uart.getState()).toMatchObject({ rxCount: 0, breakDetected: false });
    expect(harness.terminalText()).toBe('Hi');
  });

  it('toggleDipSwitch は何もしない', async () => {
    const harness = await inPast(MIRROR);
    const before = harness.snapshot();

    harness.workbench.toggleDipSwitch(3);

    expect(harness.snapshot()).toBe(before);
    expect(harness.workbench.board.dip.value).toBe(0x00);
  });

  it('入力しても、先の記録は残る（捨てない）', async () => {
    const harness = await inPast(HELLO_ECHO);

    harness.workbench.typeText('x');
    harness.workbench.sendBreak();
    harness.workbench.toggleDipSwitch(0);

    expect(harness.snapshot().history).toMatchObject({ length: 8, position: 7 });
    harness.workbench.goToLatest();
    expect(harness.snapshot().history).toMatchObject({ length: 8, position: 8 });
  });

  it('最新へ戻ると、入力できる', async () => {
    const harness = await inPast(HELLO_ECHO);
    harness.workbench.goToLatest();

    expect(harness.workbench.typeText('a')).toEqual({ sent: 1, dropped: 0, skipped: 0, refused: false });
    expect(harness.workbench.sendBreak()).toBe(true);
    harness.workbench.toggleDipSwitch(3);

    expect(harness.workbench.board.uart.getState()).toMatchObject({ rxCount: 2, breakDetected: true });
    expect(harness.workbench.board.dip.value).toBe(0x08);
  });

  it('最新の位置では、sendBreak は true を返す', async () => {
    const harness = await loaded(HELLO_ECHO);
    expect(harness.workbench.sendBreak()).toBe(true);
  });

  it('過去の記録をなぞっている連続実行中も、最新に着くまでは受け付けない', async () => {
    const harness = await loaded(HELLO_ECHO);
    harness.workbench.setSpeed('1k');
    harness.workbench.run();
    harness.clock.frames(4);
    harness.workbench.pause();
    const length = harness.snapshot().history.length;
    harness.workbench.seekHistory(0);
    harness.workbench.setSpeed('100');
    harness.workbench.run();
    harness.clock.frame(16);

    expect(harness.workbench.typeText('a').refused).toBe(true);
    harness.workbench.toggleDipSwitch(0);
    expect(harness.workbench.board.dip.value).toBe(0x00);
    expect(harness.snapshot().history.length).toBe(length);

    // 最新に着いた後は、連続実行中でも入力できる
    harness.workbench.setSpeed('4mhz');
    harness.clock.frames(3);
    expect(harness.workbench.board.history.isAtLatest).toBe(true);
    expect(harness.workbench.typeText('a').refused).toBe(false);
  });

  it('最新の位置での入力は、その後で戻すと、入力する前に戻る', async () => {
    const harness = await loaded(MIRROR);
    stepRecording(harness, 5);
    harness.workbench.toggleDipSwitch(2);
    expect(harness.snapshot().devices.dip).toBe(0x04);
    stepRecording(harness, 4);
    expect(harness.snapshot().devices.leds).toBe(0x04);

    harness.workbench.seekHistory(5);
    expect(harness.snapshot().devices.dip).toBe(0x04);
    harness.workbench.seekHistory(4);
    expect(harness.snapshot().devices.dip).toBe(0x00);
    harness.workbench.goToLatest();
    expect(harness.snapshot().devices).toMatchObject({ dip: 0x04, leds: 0x04 });
  });
});

// ---------------------------------------------------------------------------
// 記録の切り替え
// ---------------------------------------------------------------------------

describe('setHistoryRecording', () => {
  it('切ると、持っている履歴を消す。ボードの状態と直前の命令は変わらない', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 6);
    const before = harness.snapshot();
    const count = harness.notifications();

    harness.workbench.setHistoryRecording(false);

    const after = harness.snapshot();
    expect(after.history).toEqual({ recording: false, capacity: 10_000, length: 0, position: 0 });
    expect(after.cpu).toEqual(before.cpu);
    expect(after.lastStep).toBe(before.lastStep);
    expect(after.totalSteps).toBe(6);
    expect(after.devices.leds).toBe(before.devices.leds);
    expect(harness.notifications()).toBe(count + 1);
  });

  it('切っているあいだは、記録が増えず、戻せない。累計は数える', async () => {
    const harness = await loaded(COUNTER);
    harness.workbench.setHistoryRecording(false);

    stepRecording(harness, 5);
    const before = harness.snapshot();
    harness.workbench.stepBack();
    harness.workbench.goToLatest();

    expect(harness.snapshot()).toBe(before);
    expect(before.history).toMatchObject({ recording: false, length: 0, position: 0 });
    expect(before.totalSteps).toBe(5);
    expect(before.lastStep).toMatchObject({ pc: 0x0001 });
  });

  it('切っていても、連続実行できる', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setHistoryRecording(false);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(4);

    expect(snapshot().totalSteps).toBeGreaterThan(30);
    expect(snapshot().history).toMatchObject({ recording: false, length: 0 });
    expect(snapshot().lastStep).toBeDefined();
  });

  it('入れ直すと、そこから記録する（切る前の記録は戻らない）', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 4);
    harness.workbench.setHistoryRecording(false);
    harness.workbench.step();

    harness.workbench.setHistoryRecording(true);
    expect(harness.snapshot().history).toEqual({ recording: true, capacity: 10_000, length: 0, position: 0 });
    stepRecording(harness, 2);
    expect(harness.snapshot().history).toMatchObject({ length: 2, position: 2 });

    harness.workbench.seekHistory(0);
    expect(harness.snapshot().totalSteps).toBe(5);
  });

  it('同じ値を指したら、何もしない', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 3);
    const before = harness.snapshot();

    harness.workbench.setHistoryRecording(true);

    expect(harness.snapshot()).toBe(before);
    expect(harness.snapshot().history.length).toBe(3);
  });

  it('連続実行中は、変えられない', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(3);
    const before = snapshot();

    workbench.setHistoryRecording(false);

    expect(snapshot()).toBe(before);
    expect(workbench.board.history.recording).toBe(true);
    expect(workbench.board.history.length).toBeGreaterThan(0);
  });

  it('過去の位置で切ると、最新へ戻してから消す（最新の状態が残る）', async () => {
    const harness = await loaded(COUNTER);
    const snapshots = stepRecording(harness, 9);
    const latest = snapshots[9] as WorkbenchSnapshot;
    harness.workbench.seekHistory(2);
    const count = harness.notifications();

    harness.workbench.setHistoryRecording(false);

    const after = harness.snapshot();
    expect(after.cpu).toEqual(latest.cpu);
    expect(after.devices.leds).toBe(latest.devices.leds);
    expect(after.totalSteps).toBe(9);
    expect(after.lastStep).toEqual(latest.lastStep);
    expect(after.history).toMatchObject({ recording: false, length: 0, position: 0 });
    expect(harness.notifications()).toBe(count + 1);
  });

  it('Reset と配置では、記録するかどうかは変わらない', async () => {
    const harness = await loaded(COUNTER);
    harness.workbench.setHistoryRecording(false);

    harness.workbench.reset();
    expect(harness.snapshot().history.recording).toBe(false);
    await harness.workbench.loadSource(HALTING);
    expect(harness.snapshot().history.recording).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Reset・配置と履歴
// ---------------------------------------------------------------------------

describe('Reset・配置と履歴', () => {
  it('Reset は履歴を消す（Reset をまたいでは戻れない）', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 6);

    harness.workbench.reset();

    expect(harness.snapshot().history).toEqual({ recording: true, capacity: 10_000, length: 0, position: 0 });
    const before = harness.snapshot();
    harness.workbench.stepBack();
    expect(harness.snapshot()).toBe(before);
  });

  it('いちばん古い位置で Reset しても、記録の数は 0 になる（位置が同じでも、写しを作り直す）', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 6);
    harness.workbench.seekHistory(0);
    expect(harness.snapshot().history).toMatchObject({ length: 6, position: 0 });

    harness.workbench.reset();

    expect(harness.snapshot().history).toEqual({ recording: true, capacity: 10_000, length: 0, position: 0 });
  });

  it('配置（アセンブル、サンプルの読み込み）は履歴を消す', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 6);

    await harness.workbench.loadSource(HALTING);

    expect(harness.snapshot().history).toMatchObject({ length: 0, position: 0 });
    expect(harness.snapshot().totalSteps).toBe(0);
  });

  /** RAM を数え上げ、途中で DIP スイッチを入れてから、入れる前の位置へ戻す。 */
  async function mirrorInPast(): Promise<Harness> {
    const harness = await loaded(MIRROR);
    stepRecording(harness, 5); // LD HL / INC (HL) / IN / OUT / JR
    harness.workbench.toggleDipSwitch(6);
    stepRecording(harness, 8); // 2 周
    expect(harness.workbench.board.memory.peek(0x8000)).toBe(3);
    harness.workbench.seekHistory(3);
    expect(harness.workbench.board.memory.peek(0x8000)).toBe(1);
    expect(harness.snapshot().devices.dip).toBe(0x00);
    return harness;
  }

  it('過去の位置で Reset すると、最新へ戻してから Reset する（メモリと DIP スイッチは最新のもの）', async () => {
    const harness = await mirrorInPast();

    harness.workbench.reset();

    expect(harness.workbench.board.memory.peek(0x8000)).toBe(3);
    expect(harness.snapshot().devices.dip).toBe(0x40);
    expect(harness.snapshot().cpu.PC).toBe(0x0000);
    expect(harness.snapshot().history).toMatchObject({ length: 0, position: 0 });
    expect(harness.snapshot()).toMatchObject({ lastStep: undefined, effect: undefined, stop: undefined });
  });

  it('過去の位置で配置しても、DIP スイッチは最新のもの', async () => {
    const harness = await mirrorInPast();

    await harness.workbench.loadSource(COUNTER);

    expect(harness.snapshot().devices.dip).toBe(0x40);
    expect(harness.snapshot().history).toMatchObject({ length: 0, position: 0 });
  });

  it('過去の位置でのアセンブルがエラーなら、位置も履歴も変わらない', async () => {
    const harness = await mirrorInPast();
    const before = harness.snapshot();

    const outcome = await harness.workbench.loadSource(BROKEN);

    expect(outcome.status).toBe('failed');
    expect(harness.snapshot().history).toBe(before.history);
    expect(harness.snapshot().cpu).toEqual(before.cpu);
    expect(harness.workbench.board.memory.peek(0x8000)).toBe(1);
  });

  it('アセンブルは通ったがボードに断られた配置（重なるセグメント）でも、位置も履歴も変わらない', async () => {
    // 2 回目の呼び出しでは、重なる 2 つのセグメントを返すアセンブラ
    const real = createAsm80Adapter();
    let calls = 0;
    const assembler: AssemblerAdapter = {
      name: 'overlapping',
      assemble: async (source) => {
        const result = await real.assemble(source);
        calls++;
        if (calls < 2 || !result.ok) {
          return result;
        }
        const segments = [
          { address: 0x0000, bytes: Uint8Array.of(0x00, 0x00) },
          { address: 0x0001, bytes: Uint8Array.of(0x00) },
        ];
        return { ok: true, program: { ...result.program, segments } };
      },
    };
    const workbench = new Workbench({ clock: new FakeClock(), assembler });
    expect((await workbench.loadSource(MIRROR)).status).toBe('loaded');
    for (let step = 0; step < 9; step++) {
      workbench.step();
    }
    workbench.seekHistory(3);
    const before = workbench.getSnapshot();

    const outcome = await workbench.loadSource(COUNTER);

    expect(outcome.status).toBe('failed');
    expect(workbench.getSnapshot().history).toBe(before.history);
    expect(workbench.getSnapshot().history).toMatchObject({ length: 9, position: 3 });
    expect(workbench.getSnapshot().cpu).toEqual(before.cpu);
    expect(workbench.board.memory.peek(0x8000)).toBe(1);
    // 先の記録も残っている
    workbench.goToLatest();
    expect(workbench.board.memory.peek(0x8000)).toBe(2);
  });

  it('連続実行中の Reset でも、履歴が消えて止まる', async () => {
    const { workbench, clock, snapshot } = await loaded(COUNTER);
    workbench.setSpeed('1k');
    workbench.run();
    clock.frames(3);

    workbench.reset();

    expect(snapshot()).toMatchObject({ running: false, totalSteps: 0 });
    expect(snapshot().history).toMatchObject({ length: 0, position: 0 });
  });
});

// ---------------------------------------------------------------------------
// 直前の命令（lastStep）
// ---------------------------------------------------------------------------

describe('過去の位置での lastStep', () => {
  it('その位置へ着いた命令の結果（変化したレジスタ、書いたメモリを含む）', async () => {
    const harness = await loaded(MIRROR);
    const snapshots = stepRecording(harness, 6);

    harness.workbench.seekHistory(2); // INC (HL) を実行した直後

    const lastStep = harness.snapshot().lastStep;
    expect(lastStep).toEqual(snapshots[2]?.lastStep);
    expect(lastStep?.memoryWrites).toEqual([
      { address: 0x8000, oldValue: 0, newValue: 1, status: 'written' },
    ]);
  });

  it('位置が変わらない操作では、同じオブジェクトのまま', async () => {
    const harness = await loaded(COUNTER);
    stepRecording(harness, 5);
    harness.workbench.seekHistory(2);
    const before = harness.snapshot().lastStep;

    harness.workbench.setSpeed('1k');
    harness.workbench.toggleBreakpoint(0x0001);
    harness.workbench.typeText('a');

    expect(harness.snapshot().lastStep).toBe(before);
  });
});
