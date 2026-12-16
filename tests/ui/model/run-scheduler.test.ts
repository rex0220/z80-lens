import { describe, expect, it } from 'vitest';
import type { RunSummary, StopReason, WatchHit } from '../../../src/core';
import {
  CHUNK_STEPS,
  DEFAULT_SPEED_ID,
  FRAME_BUDGET_MS,
  MAX_CHUNKS_PER_FRAME,
  MAX_FRAME_ELAPSED_MS,
  RunScheduler,
  SPEED_METER_WINDOW_MS,
  SPEED_OPTIONS,
  SpeedMeter,
  findSpeedOption,
} from '../../../src/ui/model/run-scheduler';
import type {
  FrameLimits,
  FrameReport,
  SpeedSetting,
} from '../../../src/ui/model/run-scheduler';
import { FakeClock } from '../../helpers/fake-clock';

// 連続実行のスケジューラを、偽の時計と偽の実行役で確かめる（docs/architecture.md P2-8.3）。
//
// 偽の実行役は、頼まれた上限を記録し、「上限いっぱいまで実行した」という結果を返す。
// 1 命令は 4 T ステートとして数える。

const T_STATES_PER_STEP = 4;

interface Harness {
  readonly clock: FakeClock;
  readonly scheduler: RunScheduler;
  /** `execute` に渡された上限（呼ばれた順）。 */
  readonly calls: FrameLimits[];
  /** `onFrame` に渡された結果（呼ばれた順）。 */
  readonly reports: FrameReport[];
  /** 次の `execute` が返す結果を差し替える。1 回使うと消える。 */
  respondWith(summary: Partial<RunSummary>): void;
  /** `execute` が呼ばれるたびに実行する処理（時計を進めるなど）。 */
  onExecute: (() => void) | undefined;
}

function createHarness(speed: SpeedSetting): Harness {
  const clock = new FakeClock();
  const calls: FrameLimits[] = [];
  const reports: FrameReport[] = [];
  const responses: Partial<RunSummary>[] = [];

  const harness: Harness = {
    clock,
    calls,
    reports,
    onExecute: undefined,
    respondWith: (summary) => {
      responses.push(summary);
    },
    scheduler: new RunScheduler(
      clock,
      (limits) => {
        calls.push(limits);
        harness.onExecute?.();
        // 命令数と T ステートのうち、先に届くほうの上限まで実行したことにする。
        const steps = Math.min(
          limits.maxSteps ?? Number.POSITIVE_INFINITY,
          limits.maxTStates === undefined
            ? Number.POSITIVE_INFINITY
            : Math.ceil(limits.maxTStates / T_STATES_PER_STEP),
        );
        const full: RunSummary = {
          steps,
          tStates: steps * T_STATES_PER_STEP,
          stopReason: 'limit',
          last: undefined,
          watch: undefined,
        };
        return { ...full, ...responses.shift() };
      },
      (report) => {
        reports.push(report);
      },
      speed,
    ),
  };
  return harness;
}

const perSecond = (rate: number): SpeedSetting => ({ kind: 'instructions', perSecond: rate });
const tStatesPerSecond = (rate: number): SpeedSetting => ({ kind: 'tStates', perSecond: rate });
const MAX: SpeedSetting = { kind: 'max' };

/** 命令数の上限の合計。 */
function totalMaxSteps(calls: readonly FrameLimits[]): number {
  return calls.reduce((sum, { maxSteps }) => sum + (maxSteps ?? 0), 0);
}

describe('速度の選択肢', () => {
  it('遅い順に 7 つ', () => {
    expect(SPEED_OPTIONS.map(({ id }) => id)).toEqual(['1', '10', '100', '1k', '10k', '4mhz', 'max']);
  });

  it('命令 / 秒の 5 つは、1・10・100・1,000・10,000', () => {
    expect(SPEED_OPTIONS.slice(0, 5).map(({ setting }) => setting)).toEqual([
      { kind: 'instructions', perSecond: 1 },
      { kind: 'instructions', perSecond: 10 },
      { kind: 'instructions', perSecond: 100 },
      { kind: 'instructions', perSecond: 1000 },
      { kind: 'instructions', perSecond: 10_000 },
    ]);
  });

  it('4MHz は T ステート / 秒、最高速は上限なし', () => {
    expect(findSpeedOption('4mhz')?.setting).toEqual({ kind: 'tStates', perSecond: 4_000_000 });
    expect(findSpeedOption('max')?.setting).toEqual({ kind: 'max' });
  });

  it('名前に単位が入っている（単位が 2 種類あることが分かるように）', () => {
    for (const option of SPEED_OPTIONS) {
      if (option.setting.kind === 'instructions') {
        expect(option.label).toContain('inst/s');
      } else if (option.setting.kind === 'tStates') {
        expect(option.label).toContain('T-states/s');
        expect(option.label).toContain('MHz');
      }
    }
  });

  it('id と名前に重複が無い', () => {
    expect(new Set(SPEED_OPTIONS.map(({ id }) => id)).size).toBe(SPEED_OPTIONS.length);
    expect(new Set(SPEED_OPTIONS.map(({ label }) => label)).size).toBe(SPEED_OPTIONS.length);
  });

  it('既定の速度は 100 inst/s', () => {
    expect(DEFAULT_SPEED_ID).toBe('100');
    expect(findSpeedOption(DEFAULT_SPEED_ID)?.setting).toEqual({
      kind: 'instructions',
      perSecond: 100,
    });
  });

  it('一覧と各項目は書き換えられない', () => {
    expect(Object.isFrozen(SPEED_OPTIONS)).toBe(true);
    for (const option of SPEED_OPTIONS) {
      expect(Object.isFrozen(option)).toBe(true);
      expect(Object.isFrozen(option.setting)).toBe(true);
    }
  });

  it('無い id は undefined', () => {
    expect(findSpeedOption('')).toBeUndefined();
    expect(findSpeedOption('100 inst/s')).toBeUndefined();
    expect(findSpeedOption('MAX')).toBeUndefined();
  });
});

describe('開始と停止', () => {
  it('作っただけでは何も予約しない', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(100));
    expect(scheduler.running).toBe(false);
    expect(clock.pendingCount).toBe(0);
    expect(calls).toEqual([]);
  });

  it('start はフレームを 1 つ予約するだけで、その場では実行しない', () => {
    const { clock, scheduler, calls, reports } = createHarness(perSecond(100));
    scheduler.start();
    expect(scheduler.running).toBe(true);
    expect(clock.pendingCount).toBe(1);
    expect(calls).toEqual([]);
    expect(reports).toEqual([]);
  });

  it('実行中の start は何もしない（フレームを二重に予約しない）', () => {
    const { clock, scheduler } = createHarness(perSecond(100));
    scheduler.start();
    scheduler.start();
    expect(clock.pendingCount).toBe(1);
    expect(clock.requestCount).toBe(1);
  });

  it('stop は予約済みのフレームを取り消す', () => {
    const { clock, scheduler, calls, reports } = createHarness(perSecond(100));
    scheduler.start();
    scheduler.stop();
    expect(scheduler.running).toBe(false);
    expect(clock.pendingCount).toBe(0);
    expect(clock.cancelled).toHaveLength(1);
    expect(clock.frame()).toBe(0);
    expect(calls).toEqual([]);
    expect(reports).toEqual([]);
  });

  it('止まっているときの stop は何もしない', () => {
    const { clock, scheduler } = createHarness(perSecond(100));
    scheduler.stop();
    expect(clock.cancelled).toEqual([]);
    scheduler.start();
    scheduler.stop();
    scheduler.stop();
    expect(clock.cancelled).toHaveLength(1);
  });

  it('上限まで実行したフレームの後は、次のフレームを 1 つ予約する', () => {
    const { clock, scheduler } = createHarness(perSecond(100));
    scheduler.start();
    clock.frame();
    expect(scheduler.running).toBe(true);
    expect(clock.pendingCount).toBe(1);
    clock.frames(10);
    expect(clock.pendingCount).toBe(1);
    expect(clock.requestCount).toBe(12);
  });

  it('取り消しに対応しない時計でも、止めた後のフレームでは何も実行しない', () => {
    const { clock, scheduler, calls, reports } = createHarness(perSecond(100));
    let callback: (() => void) | undefined;
    clock.requestFrame = (next) => {
      callback = next;
      return 1;
    };
    clock.cancelFrame = () => {};
    scheduler.start();
    scheduler.stop();
    callback?.();
    expect(calls).toEqual([]);
    expect(reports).toEqual([]);
    expect(scheduler.running).toBe(false);
  });
});

describe('命令 / 秒', () => {
  it('開始した最初のフレームで、待たずに 1 命令を実行する', () => {
    const { clock, scheduler, calls, reports } = createHarness(perSecond(1));
    scheduler.start();
    clock.frame();
    expect(calls).toEqual([{ maxSteps: 1, ignoreBreakpointAtStart: true }]);
    expect(reports).toEqual([
      { steps: 1, tStates: 4, elapsedMs: 0, stopReason: undefined, last: undefined },
    ]);
  });

  it('最初のフレームの経過時間は 0（開始までに過ぎた時間は数えない）', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(1000));
    clock.time = 123_456;
    scheduler.start();
    clock.frame(5000);
    expect(calls).toEqual([{ maxSteps: 1, ignoreBreakpointAtStart: true }]);
  });

  it('2 フレーム目からは、経過時間 × 速度ぶんを実行する', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(1000));
    scheduler.start();
    clock.frame();
    clock.frame(16);
    clock.frame(32);
    expect(calls.map(({ maxSteps }) => maxSteps)).toEqual([1, 16, 32]);
  });

  it('1 命令に満たない端数は、次のフレームへ繰り越す', () => {
    // 8 inst/s で 31.25 ミリ秒ごと: 1 フレームにつき、ちょうど 0.25 命令ぶん。
    const { clock, scheduler, calls, reports } = createHarness(perSecond(8));
    scheduler.start();
    clock.frame();
    expect(calls).toHaveLength(1);

    clock.frames(3, 31.25);
    expect(calls).toHaveLength(1);
    clock.frame(31.25);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ maxSteps: 1, ignoreBreakpointAtStart: false });

    clock.frames(8, 31.25);
    expect(calls).toHaveLength(4);
    // フレームの結果は、実行しなかったフレームでも 1 回ずつ届く。
    expect(reports).toHaveLength(13);
    expect(reports.filter(({ steps }) => steps > 0)).toHaveLength(4);
  });

  it('端数を繰り越すので、長い目で見た速度が合う（1 秒で 100 命令）', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(100));
    scheduler.start();
    clock.frame();
    // 16 ミリ秒 × 125 フレーム = 2 秒。1 フレームあたり 1.6 命令ぶん。
    clock.frames(125, 16);
    expect(totalMaxSteps(calls)).toBe(1 + 200);
    expect(calls.every(({ maxSteps }) => maxSteps === 1 || maxSteps === 2)).toBe(true);
  });

  it('1 命令も実行しないフレームでは、実行役を呼ばない', () => {
    const { clock, scheduler, calls, reports } = createHarness(perSecond(1));
    scheduler.start();
    clock.frame();
    clock.frames(30, 16);
    expect(calls).toHaveLength(1);
    expect(reports).toHaveLength(31);
    expect(reports[30]).toEqual({
      steps: 0,
      tStates: 0,
      elapsedMs: 16,
      stopReason: undefined,
      last: undefined,
    });
  });

  it(`1 フレームの経過時間は ${MAX_FRAME_ELAPSED_MS} ミリ秒までとして数える`, () => {
    const { clock, scheduler, calls, reports } = createHarness(perSecond(1000));
    scheduler.start();
    clock.frame();
    clock.frame(MAX_FRAME_ELAPSED_MS);
    clock.frame(MAX_FRAME_ELAPSED_MS + 1);
    clock.frame(60_000);
    expect(calls.map(({ maxSteps }) => maxSteps)).toEqual([1, 100, 100, 100]);
    // 知らせる経過時間は、切る前の値（実測の速度の計算に使う）。
    expect(reports.map(({ elapsedMs }) => elapsedMs)).toEqual([0, 100, 101, 60_000]);
  });

  it('時計が戻った場合は、経過時間 0 として扱う', () => {
    const { clock, scheduler, calls, reports } = createHarness(perSecond(1000));
    scheduler.start();
    clock.frame();
    clock.frame(-500);
    expect(calls).toHaveLength(1);
    expect(reports[1]?.elapsedMs).toBe(0);
    clock.frame(16);
    expect(calls[1]?.maxSteps).toBe(16);
  });

  it('上限は必ず 1 以上の整数', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(333));
    scheduler.start();
    clock.frame();
    clock.frames(200, 7.3);
    for (const { maxSteps, maxTStates } of calls) {
      expect(Number.isInteger(maxSteps)).toBe(true);
      expect(maxSteps).toBeGreaterThanOrEqual(1);
      expect(maxTStates).toBeUndefined();
    }
  });
});

describe('T ステート / 秒', () => {
  it('開始した最初のフレームで、待たずに 1 命令を実行する', () => {
    const { clock, scheduler, calls } = createHarness(tStatesPerSecond(4_000_000));
    scheduler.start();
    clock.frame();
    expect(calls).toEqual([{ maxTStates: 1, maxSteps: CHUNK_STEPS, ignoreBreakpointAtStart: true }]);
  });

  it('経過時間 × 速度ぶんの T ステートを上限にする', () => {
    const harness = createHarness(tStatesPerSecond(4_000_000));
    const { clock, scheduler, calls } = harness;
    scheduler.start();
    harness.respondWith({ steps: 1, tStates: 1 });
    clock.frame();
    clock.frame(16);
    expect(calls[1]).toEqual({
      maxTStates: 64_000,
      maxSteps: CHUNK_STEPS,
      ignoreBreakpointAtStart: false,
    });
  });

  it(`${CHUNK_STEPS} 命令ずつに分けて実行し、残りの T ステートを次のまとまりの上限にする`, () => {
    const harness = createHarness(tStatesPerSecond(4_000_000));
    const { clock, scheduler, calls, reports } = harness;
    scheduler.start();
    harness.respondWith({ steps: 1, tStates: 1 });
    clock.frame();
    clock.frame(16);
    // 64,000 T ステート。偽の実行役は 1 まとまりで 2,000 命令（8,000 T ステート）を実行する。
    const frame = calls.slice(1);
    expect(frame.map(({ maxTStates }) => maxTStates)).toEqual([
      64_000, 56_000, 48_000, 40_000, 32_000, 24_000, 16_000, 8_000,
    ]);
    expect(frame.every(({ maxSteps }) => maxSteps === CHUNK_STEPS)).toBe(true);
    // 知らせるのは、フレームに 1 回だけ。
    expect(reports).toHaveLength(2);
    expect(reports[1]).toMatchObject({ steps: 16_000, tStates: 64_000, stopReason: undefined });
  });

  it('最後の命令で越えた分は、次のフレームの上限から引く', () => {
    const harness = createHarness(tStatesPerSecond(4_000_000));
    const { clock, scheduler, calls } = harness;
    scheduler.start();
    harness.respondWith({ steps: 1, tStates: 1 });
    clock.frame();
    harness.respondWith({ steps: 16_000, tStates: 64_007 });
    clock.frame(16);
    harness.respondWith({ steps: 16_000, tStates: 63_993 });
    clock.frame(16);
    harness.respondWith({ steps: 16_000, tStates: 64_000 });
    clock.frame(16);
    expect(calls.map(({ maxTStates }) => maxTStates)).toEqual([1, 64_000, 63_993, 64_000]);
  });

  it('最初の 1 命令で越えた分も、次のフレームから引く', () => {
    const { clock, scheduler, calls } = createHarness(tStatesPerSecond(4_000_000));
    scheduler.start();
    // 偽の実行役は、上限 1 に対して 1 命令（4 T ステート）を実行する。3 T ステートの越え。
    clock.frame();
    clock.frame(16);
    expect(calls[1]?.maxTStates).toBe(64_000 - 3);
  });

  it('越えた分が 1 フレームぶんより大きければ、追いつくまで実行しない', () => {
    const harness = createHarness(tStatesPerSecond(1000));
    const { clock, scheduler, calls } = harness;
    scheduler.start();
    harness.respondWith({ steps: 1, tStates: 23 });
    clock.frame();
    // 16 ミリ秒で 16 T ステートぶん。22 の越えを返すのに 2 フレームかかる。
    clock.frame(16);
    expect(calls).toHaveLength(1);
    clock.frame(16);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.maxTStates).toBe(10);
  });

  it('長い目で見た速度が合う（1 秒で 4,000,000 T ステート）', () => {
    const { clock, scheduler, reports } = createHarness(tStatesPerSecond(4_000_000));
    scheduler.start();
    clock.frame();
    clock.frames(125, 8);
    const total = reports.reduce((sum, { tStates }) => sum + tStates, 0);
    // 開始時の 1 T ステートぶんと、最後の命令で越える分（最大 3）だけ多くなりうる。
    expect(total).toBeGreaterThanOrEqual(4_000_000);
    expect(total).toBeLessThanOrEqual(4_000_000 + 1 + (T_STATES_PER_STEP - 1));
  });

  it(`1 フレームの経過時間は ${MAX_FRAME_ELAPSED_MS} ミリ秒までとして数える`, () => {
    const harness = createHarness(tStatesPerSecond(4_000_000));
    const { clock, scheduler, calls } = harness;
    scheduler.start();
    harness.respondWith({ steps: 1, tStates: 1 });
    clock.frame();
    clock.frame(10_000);
    expect(calls[1]?.maxTStates).toBe(400_000);
  });
});

describe('T ステート / 秒: 1 フレームの時間の上限', () => {
  /** 最初のフレーム（1 命令）を済ませて、2 フレーム目から確かめられるようにする。 */
  function started(): Harness {
    const harness = createHarness(tStatesPerSecond(4_000_000));
    harness.scheduler.start();
    harness.respondWith({ steps: 1, tStates: 1 });
    harness.clock.frame();
    harness.calls.length = 0;
    harness.reports.length = 0;
    return harness;
  }

  it(`${FRAME_BUDGET_MS} ミリ秒が過ぎたら、上限に届いていなくても、そのフレームを終える`, () => {
    const harness = started();
    const { clock, calls, reports } = harness;
    // 1 まとまり（2,000 命令）に 3 ミリ秒かかる、遅い CPU。
    harness.onExecute = () => {
      clock.time += 3;
    };
    clock.frame(16);
    // 3・6・9 ミリ秒。3 まとまり目で 8 ミリ秒を越える。
    expect(calls).toHaveLength(3);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ steps: 3 * CHUNK_STEPS, tStates: 24_000, stopReason: undefined });
    expect(harness.scheduler.running).toBe(true);
  });

  it(`ちょうど ${FRAME_BUDGET_MS} ミリ秒でも終える`, () => {
    const harness = started();
    harness.onExecute = () => {
      harness.clock.time += 4;
    };
    harness.clock.frame(16);
    expect(harness.calls).toHaveLength(2);
  });

  it('1 回の実行が長引いても、次のまとまりには入らない', () => {
    const harness = started();
    harness.onExecute = () => {
      harness.clock.time += 50;
    };
    harness.clock.frame(16);
    expect(harness.calls).toHaveLength(1);
  });

  it('時間切れで実行しなかった分は、次のフレームへ持ち越さない', () => {
    const harness = started();
    const { clock, calls } = harness;
    harness.onExecute = () => {
      clock.time += 3;
    };
    clock.frame(16); // 64,000 のうち 24,000 だけ実行し、9 ミリ秒かかった
    calls.length = 0;
    harness.onExecute = undefined;
    clock.frame(16);
    // 次のフレームの上限は、前のフレームの始まりからの経過時間（9 + 16 ミリ秒）ぶんだけ。
    // 実行しなかった 40,000 は足されない。
    expect(calls[0]?.maxTStates).toBe(25 * 4000);
  });

  it('遅い CPU でも、フレームが長くなり続けない（毎フレーム、同じ量で頭打ちになる）', () => {
    const harness = started();
    const { clock, reports } = harness;
    harness.onExecute = () => {
      clock.time += 3;
    };
    clock.frames(20, 16);
    expect(reports).toHaveLength(20);
    expect(reports.every(({ steps }) => steps === 3 * CHUNK_STEPS)).toBe(true);
  });

  it('時間内に上限まで実行できたら、時間が残っていても終える', () => {
    const harness = started();
    harness.onExecute = () => {
      harness.clock.time += 0.5;
    };
    harness.clock.frame(16);
    // 64,000 T ステート = 8 まとまり（4 ミリ秒）。
    expect(harness.calls).toHaveLength(8);
    expect(harness.reports[0]).toMatchObject({ tStates: 64_000 });
  });

  it('途中で止まったら、そのフレームはそこで終える', () => {
    const harness = started();
    const { clock, calls, reports } = harness;
    harness.respondWith({});
    harness.respondWith({ steps: 30, tStates: 120, stopReason: 'halted' });
    clock.frame(16);
    expect(calls).toHaveLength(2);
    expect(reports[0]).toMatchObject({
      steps: CHUNK_STEPS + 30,
      tStates: CHUNK_STEPS * T_STATES_PER_STEP + 120,
      stopReason: 'halted',
    });
    expect(harness.scheduler.running).toBe(false);
  });

  it('Watchpoint で止まったら、当たったものを報告に渡す', () => {
    const hit: WatchHit = { index: 2, access: 'write', address: 0x8000, value: 0x2A, writeStatus: 'written' };
    const harness = started();
    harness.respondWith({});
    harness.respondWith({ steps: 3, tStates: 12, stopReason: 'watchpoint', watch: hit });
    harness.clock.frame(16);
    expect(harness.reports[0]).toMatchObject({ steps: CHUNK_STEPS + 3, stopReason: 'watchpoint' });
    expect(harness.reports[0]?.watch).toBe(hit);
    expect(harness.scheduler.running).toBe(false);

    // 命令数で数える速度（1 フレームに 1 回だけ実行役を呼ぶ）でも同じ。
    const slow = createHarness(perSecond(1000));
    slow.scheduler.start();
    slow.respondWith({ steps: 1, tStates: 4, stopReason: 'watchpoint', watch: hit });
    slow.clock.frame();
    expect(slow.reports[0]?.watch).toBe(hit);
  });

  it('Watchpoint 以外では、報告の watch は undefined', () => {
    const hit: WatchHit = { index: 0, access: 'INT', address: undefined, value: undefined, writeStatus: undefined };
    const harness = started();
    harness.respondWith({ steps: 3, tStates: 12, stopReason: 'breakpoint', watch: hit });
    harness.clock.frame(16);
    expect(harness.reports[0]?.stopReason).toBe('breakpoint');
    expect(harness.reports[0]?.watch).toBeUndefined();
  });

  it('ブレークポイントを無視するのは、開始して最初のまとまりだけ', () => {
    const harness = createHarness(tStatesPerSecond(4_000_000));
    const { clock, scheduler, calls } = harness;
    scheduler.start();
    clock.frame();
    clock.frame(16);
    expect(calls.map(({ ignoreBreakpointAtStart }) => ignoreBreakpointAtStart)).toEqual([
      true,
      ...new Array<boolean>(calls.length - 1).fill(false),
    ]);
    expect(calls.length).toBeGreaterThan(2);
  });

  it('命令 / 秒の速度は分けない（1 フレームの量が少ないので）', () => {
    const harness = createHarness(perSecond(10_000));
    const { clock, scheduler, calls } = harness;
    harness.onExecute = () => {
      clock.time += 50;
    };
    scheduler.start();
    clock.frame();
    clock.frame(100);
    expect(calls).toEqual([
      { maxSteps: 1, ignoreBreakpointAtStart: true },
      { maxSteps: 1000, ignoreBreakpointAtStart: false },
    ]);
  });
});

describe('最高速', () => {
  it(`${FRAME_BUDGET_MS} ミリ秒が過ぎるまで、${CHUNK_STEPS} 命令ずつ実行する`, () => {
    const harness = createHarness(MAX);
    const { clock, scheduler, calls, reports } = harness;
    harness.onExecute = () => {
      clock.time += 1;
    };
    scheduler.start();
    clock.frame();
    expect(calls).toHaveLength(FRAME_BUDGET_MS);
    expect(calls.every(({ maxSteps }) => maxSteps === CHUNK_STEPS)).toBe(true);
    expect(calls.every(({ maxTStates }) => maxTStates === undefined)).toBe(true);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      steps: FRAME_BUDGET_MS * CHUNK_STEPS,
      tStates: FRAME_BUDGET_MS * CHUNK_STEPS * T_STATES_PER_STEP,
      stopReason: undefined,
    });
  });

  it('1 回の実行が長引いても、次のまとまりには入らない', () => {
    const harness = createHarness(MAX);
    const { clock, scheduler, calls } = harness;
    harness.onExecute = () => {
      clock.time += 50;
    };
    scheduler.start();
    clock.frame();
    expect(calls).toHaveLength(1);
  });

  it('経過時間には左右されない（長く止まった後でも、1 フレームぶんだけ実行する）', () => {
    const harness = createHarness(MAX);
    const { clock, scheduler, calls } = harness;
    harness.onExecute = () => {
      clock.time += 4;
    };
    scheduler.start();
    clock.frame();
    clock.frame(60_000);
    expect(calls).toHaveLength(4);
  });

  it('途中で止まったら、そのフレームはそこで終える', () => {
    const harness = createHarness(MAX);
    const { clock, scheduler, calls, reports } = harness;
    harness.onExecute = () => {
      clock.time += 1;
    };
    scheduler.start();
    harness.respondWith({});
    harness.respondWith({});
    harness.respondWith({ steps: 30, tStates: 120, stopReason: 'halted' });
    clock.frame();
    expect(calls).toHaveLength(3);
    expect(reports).toEqual([
      {
        steps: CHUNK_STEPS * 2 + 30,
        tStates: CHUNK_STEPS * 2 * T_STATES_PER_STEP + 120,
        elapsedMs: 0,
        stopReason: 'halted',
        last: undefined,
      },
    ]);
    expect(scheduler.running).toBe(false);
  });

  it(`時計が進まなくても、${MAX_CHUNKS_PER_FRAME} 回でフレームを終える`, () => {
    const { clock, scheduler, calls, reports } = createHarness(MAX);
    scheduler.start();
    clock.frame();
    expect(calls).toHaveLength(MAX_CHUNKS_PER_FRAME);
    expect(reports).toHaveLength(1);
    expect(scheduler.running).toBe(true);
  });

  it('ブレークポイントを無視するのは、開始して最初のまとまりだけ', () => {
    const harness = createHarness(MAX);
    const { clock, scheduler, calls } = harness;
    harness.onExecute = () => {
      clock.time += 2;
    };
    scheduler.start();
    clock.frame();
    clock.frame();
    expect(calls.map(({ ignoreBreakpointAtStart }) => ignoreBreakpointAtStart)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('最後に実行した命令の結果は、最後に結果を返したまとまりのもの', () => {
    const harness = createHarness(MAX);
    const { clock, scheduler, reports } = harness;
    harness.onExecute = () => {
      clock.time += 4;
    };
    const first = { status: 'executed', pc: 0x0001 } as RunSummary['last'];
    scheduler.start();
    harness.respondWith({ last: first });
    harness.respondWith({ steps: 0, tStates: 0, stopReason: 'breakpoint', last: undefined });
    clock.frame();
    expect(reports[0]?.last).toBe(first);
    expect(reports[0]?.stopReason).toBe('breakpoint');
  });
});

describe('止まる理由', () => {
  it.each(['breakpoint', 'halted', 'unimplemented'] as const)(
    '%s で止まると、次のフレームを予約せず、理由を知らせる',
    (stopReason) => {
      const harness = createHarness(perSecond(1000));
      const { clock, scheduler, reports } = harness;
      scheduler.start();
      clock.frame();
      harness.respondWith({ steps: 5, tStates: 20, stopReason });
      clock.frame(16);
      expect(scheduler.running).toBe(false);
      expect(clock.pendingCount).toBe(0);
      expect(reports[1]).toEqual({
        steps: 5,
        tStates: 20,
        elapsedMs: 16,
        stopReason,
        last: undefined,
      });
      expect(clock.frame()).toBe(0);
      expect(reports).toHaveLength(2);
    },
  );

  it('上限に達しただけ（limit）なら、理由は知らせずに続ける', () => {
    const { clock, scheduler, reports } = createHarness(perSecond(1000));
    scheduler.start();
    clock.frames(5);
    expect(reports.every(({ stopReason }) => stopReason === undefined)).toBe(true);
    expect(scheduler.running).toBe(true);
  });

  it.each([
    ['命令 / 秒', perSecond(1000)],
    ['T ステート / 秒', tStatesPerSecond(4_000_000)],
    ['最高速', MAX],
  ] as const)(
    '割り込み待ち（waiting）は、止まった扱いにしない。フレームごとに 1 回だけ見に行く: %s',
    (_name, speed) => {
      const harness = createHarness(speed);
      const { clock, scheduler, calls, reports } = harness;
      scheduler.start();
      clock.frame();
      const callsBefore = calls.length;

      for (let frame = 0; frame < 3; frame++) {
        harness.respondWith({ steps: 0, tStates: 0, stopReason: 'waiting' });
        clock.frame(16);
      }

      expect(scheduler.running).toBe(true);
      expect(clock.pendingCount).toBe(1);
      // 待っているフレームでは、実行役を 1 回ずつしか呼ばない（空回りしない）
      expect(calls.length - callsBefore).toBe(3);
      expect(reports.slice(1)).toEqual([
        { steps: 0, tStates: 0, elapsedMs: 16, stopReason: undefined, last: undefined },
        { steps: 0, tStates: 0, elapsedMs: 16, stopReason: undefined, last: undefined },
        { steps: 0, tStates: 0, elapsedMs: 16, stopReason: undefined, last: undefined },
      ]);

      // 割り込みが来れば、同じ連続実行の続きとして動く
      clock.frame(16);
      expect(reports.at(-1)?.steps).toBeGreaterThan(0);
      expect(scheduler.running).toBe(true);
    },
  );

  it('割り込みで起きて少し実行し、また待ちに入ったフレームは、実行した分をそのまま知らせる', () => {
    const harness = createHarness(MAX);
    const { clock, scheduler, reports } = harness;
    const last = { status: 'executed', pc: 0x000A } as RunSummary['last'];
    scheduler.start();
    harness.respondWith({ steps: 12, tStates: 115, stopReason: 'waiting', last });
    clock.frame();
    expect(reports).toEqual([{ steps: 12, tStates: 115, elapsedMs: 0, stopReason: undefined, last }]);
    expect(scheduler.running).toBe(true);
  });

  it('待っていた時間のぶんを、起きた後でまとめて実行しない（T ステート / 秒）', () => {
    const harness = createHarness(tStatesPerSecond(4_000_000));
    const { clock, scheduler, calls } = harness;
    scheduler.start();
    clock.frame();
    for (let frame = 0; frame < 10; frame++) {
      harness.respondWith({ steps: 0, tStates: 0, stopReason: 'waiting' });
      clock.frame(16);
    }
    calls.length = 0;
    clock.frame(16);
    // 1 フレーム（16 ミリ秒）ぶんの 64,000 T ステートだけ
    const requested = calls.reduce((sum, { maxTStates }) => Math.max(sum, maxTStates ?? 0), 0);
    expect(requested).toBe(64_000);
  });

  it('待っていた時間のぶんを、起きた後でまとめて実行しない（命令 / 秒）', () => {
    const harness = createHarness(perSecond(1000));
    const { clock, scheduler, calls } = harness;
    scheduler.start();
    clock.frame();
    for (let frame = 0; frame < 10; frame++) {
      harness.respondWith({ steps: 0, tStates: 0, stopReason: 'waiting' });
      clock.frame(16);
    }
    calls.length = 0;
    clock.frame(16);
    expect(calls).toEqual([{ maxSteps: 16, ignoreBreakpointAtStart: false }]);
  });

  it('最初のフレームで止まることもある（1 命令も実行しない停止を含む）', () => {
    const harness = createHarness(perSecond(100));
    const { clock, scheduler, reports } = harness;
    scheduler.start();
    harness.respondWith({ steps: 0, tStates: 0, stopReason: 'unimplemented' });
    clock.frame();
    expect(reports).toEqual([
      { steps: 0, tStates: 0, elapsedMs: 0, stopReason: 'unimplemented', last: undefined },
    ]);
    expect(scheduler.running).toBe(false);
  });

  it('結果を知らせる時点で、running は確定している', () => {
    const clock = new FakeClock();
    const seen: boolean[] = [];
    let stopReason: StopReason = 'limit';
    const scheduler: RunScheduler = new RunScheduler(
      clock,
      () => ({ steps: 1, tStates: 4, stopReason, last: undefined, watch: undefined }),
      () => {
        seen.push(scheduler.running);
      },
      perSecond(1000),
    );
    scheduler.start();
    clock.frame();
    stopReason = 'halted';
    clock.frame(16);
    expect(seen).toEqual([true, false]);
  });

  it('最後に実行した命令の結果を、そのまま知らせる', () => {
    const harness = createHarness(perSecond(1000));
    const { clock, scheduler, reports } = harness;
    const last = { status: 'executed', pc: 0x1234 } as RunSummary['last'];
    scheduler.start();
    harness.respondWith({ last });
    clock.frame();
    expect(reports[0]?.last).toBe(last);
  });
});

describe('結果の知らせの中からの操作', () => {
  it('知らせの中で stop すると、予約したフレームは取り消される', () => {
    const clock = new FakeClock();
    let executed = 0;
    const scheduler: RunScheduler = new RunScheduler(
      clock,
      (limits) => {
        executed++;
        return {
          steps: limits.maxSteps ?? 0,
          tStates: 0,
          stopReason: 'limit',
          last: undefined,
          watch: undefined,
        };
      },
      () => {
        scheduler.stop();
      },
      perSecond(1000),
    );
    scheduler.start();
    clock.frame();
    expect(scheduler.running).toBe(false);
    expect(clock.pendingCount).toBe(0);
    clock.frame(16);
    expect(executed).toBe(1);
  });

  it('止まった知らせの中で start すると、もう一度最初から動く', () => {
    const clock = new FakeClock();
    const calls: FrameLimits[] = [];
    let restarts = 0;
    const scheduler: RunScheduler = new RunScheduler(
      clock,
      (limits) => {
        calls.push(limits);
        return { steps: 1, tStates: 4, stopReason: 'breakpoint', last: undefined, watch: undefined };
      },
      () => {
        if (restarts < 2) {
          restarts++;
          scheduler.start();
        }
      },
      perSecond(1000),
    );
    scheduler.start();
    clock.frame();
    clock.frame(16);
    clock.frame(16);
    expect(calls).toEqual([
      { maxSteps: 1, ignoreBreakpointAtStart: true },
      { maxSteps: 1, ignoreBreakpointAtStart: true },
      { maxSteps: 1, ignoreBreakpointAtStart: true },
    ]);
    expect(scheduler.running).toBe(false);
  });
});

describe('止めてから、もう一度始める', () => {
  it('最初のフレームとして扱い直す（1 命令だけ、ブレークポイントを無視、経過時間 0）', () => {
    const { clock, scheduler, calls, reports } = createHarness(perSecond(1000));
    scheduler.start();
    clock.frame();
    clock.frame(16);
    scheduler.stop();

    clock.time += 10_000;
    scheduler.start();
    clock.frame(16);
    expect(calls[2]).toEqual({ maxSteps: 1, ignoreBreakpointAtStart: true });
    expect(reports[2]?.elapsedMs).toBe(0);
    clock.frame(16);
    expect(calls[3]).toEqual({ maxSteps: 16, ignoreBreakpointAtStart: false });
  });

  it('止める前に繰り越していた端数は、持ち越さない', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(8));
    scheduler.start();
    clock.frame();
    clock.frames(3, 31.25);
    scheduler.stop();
    scheduler.start();
    clock.frame(31.25);
    // 再開の 1 命令だけ。前の 0.75 命令ぶんは足されない。
    expect(calls.map(({ maxSteps }) => maxSteps)).toEqual([1, 1]);
    clock.frames(3, 31.25);
    expect(calls).toHaveLength(2);
    clock.frame(31.25);
    expect(calls).toHaveLength(3);
  });
});

describe('速度の変更', () => {
  it('実行中に変えると、次のフレームから新しい速度になる', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(1000));
    scheduler.start();
    clock.frame();
    clock.frame(16);
    scheduler.setSpeed(perSecond(10_000));
    expect(scheduler.speed).toEqual(perSecond(10_000));
    clock.frame(16);
    expect(calls.map(({ maxSteps }) => maxSteps)).toEqual([1, 16, 160]);
    expect(scheduler.running).toBe(true);
  });

  it('単位の違う速度に変えても、繰り越しを持ち越さない', () => {
    const harness = createHarness(tStatesPerSecond(4_000_000));
    const { clock, scheduler, calls } = harness;
    scheduler.start();
    harness.respondWith({ steps: 1, tStates: 1 });
    clock.frame();
    // 5,000 T ステートの越えを残した状態で、命令 / 秒に切り替える。
    harness.respondWith({ steps: 17_250, tStates: 69_000 });
    clock.frame(16);
    scheduler.setSpeed(perSecond(1000));
    clock.frame(16);
    expect(calls[2]).toEqual({ maxSteps: 16, ignoreBreakpointAtStart: false });
  });

  it.each([
    { name: '命令 / 秒 → 命令 / 秒', from: perSecond(100), to: perSecond(1), first: { maxSteps: 1 } },
    { name: 'T ステート / 秒 → 命令 / 秒', from: tStatesPerSecond(4_000_000), to: perSecond(1), first: { maxSteps: 1 } },
    { name: '最高速 → 命令 / 秒', from: MAX, to: perSecond(1), first: { maxSteps: 1 } },
    {
      name: '命令 / 秒 → T ステート / 秒',
      from: perSecond(100),
      to: tStatesPerSecond(4_000_000),
      first: { maxSteps: CHUNK_STEPS, maxTStates: 1 },
    },
  ])(
    '開始してから最初のフレームまでの間に変えても、最初のフレームで 1 命令を実行する（$name）',
    ({ from, to, first }) => {
      const { clock, scheduler, calls, reports } = createHarness(from);
      scheduler.start();
      scheduler.setSpeed(to);
      clock.frame(16);
      expect(calls).toEqual([{ ...first, ignoreBreakpointAtStart: true }]);
      expect(reports).toHaveLength(1);
      expect(reports[0]).toMatchObject({ steps: 1, elapsedMs: 0 });
    },
  );

  it('最初のフレームの前に何度変えても、最初の 1 命令は 1 回だけ', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(100));
    scheduler.start();
    scheduler.setSpeed(perSecond(10));
    scheduler.setSpeed(perSecond(1000));
    clock.frame();
    clock.frame(16);
    clock.frame(16);
    expect(calls.map(({ maxSteps }) => maxSteps)).toEqual([1, 16, 16]);
    expect(calls.map(({ ignoreBreakpointAtStart }) => ignoreBreakpointAtStart)).toEqual([true, false, false]);
  });

  it('最初の 1 命令は、繰り越しに残らない（次のフレームは経過時間ぶんだけ）', () => {
    const { clock, scheduler, calls } = createHarness(perSecond(10));
    scheduler.start();
    clock.frame();
    // 10 inst/s の 50 ミリ秒は 0.5 命令。最初の 1 命令ぶんが残っていれば、ここで実行してしまう。
    clock.frame(50);
    expect(calls).toHaveLength(1);
    clock.frame(50);
    expect(calls.map(({ maxSteps }) => maxSteps)).toEqual([1, 1]);
  });

  it('止まっているあいだに変えても、実行は始まらない', () => {
    const { clock, scheduler } = createHarness(perSecond(1000));
    scheduler.setSpeed(MAX);
    expect(scheduler.running).toBe(false);
    expect(clock.pendingCount).toBe(0);
    expect(scheduler.speed).toEqual(MAX);
  });

  it('最高速から戻せる', () => {
    const harness = createHarness(MAX);
    const { clock, scheduler, calls } = harness;
    harness.onExecute = () => {
      clock.time += 8;
    };
    scheduler.start();
    clock.frame();
    scheduler.setSpeed(perSecond(1000));
    harness.onExecute = undefined;
    clock.frame(16);
    // 1 フレーム目の実行役が時計を 8 ミリ秒進めたので、経過時間は 24 ミリ秒。
    expect(calls.map(({ maxSteps }) => maxSteps)).toEqual([CHUNK_STEPS, 24]);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('速度 %s は拒否する', (rate) => {
    const { scheduler } = createHarness(perSecond(100));
    expect(() => scheduler.setSpeed(perSecond(rate))).toThrow(RangeError);
    expect(() => scheduler.setSpeed(tStatesPerSecond(rate))).toThrow(RangeError);
    expect(scheduler.speed).toEqual(perSecond(100));
    expect(() => createHarness(perSecond(rate))).toThrow(RangeError);
  });
});

describe('SpeedMeter', () => {
  it('最初は値が無い', () => {
    expect(new SpeedMeter().value).toBeUndefined();
  });

  it(`${SPEED_METER_WINDOW_MS} ミリ秒ぶんたまると、その間の平均を出す`, () => {
    const meter = new SpeedMeter();
    expect(meter.add({ steps: 100, tStates: 400, elapsedMs: 200 })).toBe(false);
    expect(meter.add({ steps: 100, tStates: 400, elapsedMs: 200 })).toBe(false);
    expect(meter.value).toBeUndefined();
    expect(meter.add({ steps: 50, tStates: 200, elapsedMs: 100 })).toBe(true);
    expect(meter.value).toEqual({ instructionsPerSecond: 500, tStatesPerSecond: 2000 });
  });

  it('値を出したら、次の区間を数え直す', () => {
    const meter = new SpeedMeter();
    meter.add({ steps: 1000, tStates: 4000, elapsedMs: 500 });
    expect(meter.value?.instructionsPerSecond).toBe(2000);
    expect(meter.add({ steps: 10, tStates: 40, elapsedMs: 499 })).toBe(false);
    // 次の値が出るまでは、前の値を持ち続ける。
    expect(meter.value?.instructionsPerSecond).toBe(2000);
    expect(meter.add({ steps: 0, tStates: 0, elapsedMs: 1 })).toBe(true);
    expect(meter.value).toEqual({ instructionsPerSecond: 20, tStatesPerSecond: 80 });
  });

  it('経過時間 0 のフレーム（開始直後）は数えない', () => {
    const meter = new SpeedMeter();
    expect(meter.add({ steps: 1, tStates: 4, elapsedMs: 0 })).toBe(false);
    expect(meter.add({ steps: 500, tStates: 2000, elapsedMs: 500 })).toBe(true);
    expect(meter.value).toEqual({ instructionsPerSecond: 1000, tStatesPerSecond: 4000 });
  });

  it('1 フレームが長い場合は、そのフレームだけで値を出す', () => {
    const meter = new SpeedMeter();
    expect(meter.add({ steps: 300, tStates: 1200, elapsedMs: 3000 })).toBe(true);
    expect(meter.value).toEqual({ instructionsPerSecond: 100, tStatesPerSecond: 400 });
  });

  it('reset は、たまっている分と出した値を捨てる', () => {
    const meter = new SpeedMeter();
    meter.add({ steps: 1000, tStates: 4000, elapsedMs: 500 });
    meter.add({ steps: 999, tStates: 999, elapsedMs: 400 });
    meter.reset();
    expect(meter.value).toBeUndefined();
    expect(meter.add({ steps: 10, tStates: 40, elapsedMs: 400 })).toBe(false);
    expect(meter.add({ steps: 10, tStates: 40, elapsedMs: 100 })).toBe(true);
    expect(meter.value).toEqual({ instructionsPerSecond: 40, tStatesPerSecond: 160 });
  });

  it('出した値は書き換えられない', () => {
    const meter = new SpeedMeter();
    meter.add({ steps: 1, tStates: 4, elapsedMs: 500 });
    expect(Object.isFrozen(meter.value)).toBe(true);
  });

  it('スケジューラの知らせをそのまま足せる（100 inst/s で 1 秒ぶん）', () => {
    const meter = new SpeedMeter();
    const clock = new FakeClock();
    const scheduler = new RunScheduler(
      clock,
      (limits) => ({
        steps: limits.maxSteps ?? 0,
        tStates: (limits.maxSteps ?? 0) * 10,
        stopReason: 'limit',
        last: undefined,
        watch: undefined,
      }),
      (report) => {
        meter.add(report);
      },
      perSecond(100),
    );
    scheduler.start();
    clock.frame();
    clock.frames(100, 10);
    expect(meter.value?.instructionsPerSecond).toBeCloseTo(100, 6);
    expect(meter.value?.tStatesPerSecond).toBeCloseTo(1000, 6);
  });
});
