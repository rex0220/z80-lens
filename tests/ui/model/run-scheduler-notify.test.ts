import { describe, expect, it } from 'vitest';
import type { RunSummary, StopReason } from '../../../src/core';
import { RunScheduler } from '../../../src/ui/model/run-scheduler';
import type { RunSchedulerOptions, SpeedSetting } from '../../../src/ui/model/run-scheduler';
import { FakeClock } from '../../helpers/fake-clock';

// RunScheduler の 2 つの知らせ（`onRunningChange`・`onError`。docs/architecture.md S4b-4 (d)・S4b-9 (a)）。
// 要件は、LrexOS の HIS-05（CPU の実行中は、ファイルを変えさせない）と、Z80-Lens の Stage 4b の「実行の失敗の表示」。
// 渡さないとき（標準・CP/M モード）は、今のまま（REL-07）。

/** 次のフレームの予約を、失敗させられる偽の時計。 */
class FailingClock extends FakeClock {
  /** 入れてある間、`requestFrame` は、これを投げる。 */
  failRequest: Error | undefined;
  /** 入れてある間、`cancelFrame` は、これを投げる。 */
  failCancel: Error | undefined;
  /** 入れてある間、`now` は、時刻を読んだ回数がこれを超えたら投げる。 */
  failNowAfter: number | undefined;
  /** `now` が投げる値（無ければ `Error('clock failed')`）。 */
  nowThrows: (() => unknown) | undefined;
  private nowCount = 0;

  override now(): number {
    this.nowCount += 1;
    if (this.failNowAfter !== undefined && this.nowCount > this.failNowAfter) {
      throw this.nowThrows === undefined ? new Error('clock failed') : this.nowThrows();
    }
    return super.now();
  }

  override requestFrame(callback: () => void): number {
    if (this.failRequest !== undefined) {
      throw this.failRequest;
    }
    return super.requestFrame(callback);
  }

  override cancelFrame(handle: number): void {
    if (this.failCancel !== undefined) {
      throw this.failCancel;
    }
    super.cancelFrame(handle);
  }
}

interface Harness {
  readonly clock: FailingClock;
  readonly scheduler: RunScheduler;
  /** 起きた順の記録（`running:true`・`running:false`・`running:false:frame-request-failed`・`frame:…`・`error:…`）。 */
  readonly events: string[];
  /** 次の `execute` の結果を差し替える（1 回使うと消える）。`Error` なら、投げる。 */
  respondWith(response: Partial<RunSummary> | Error): void;
  /** 知らせの中で、`running` を読んだ値（呼ばれた順）。 */
  readonly runningSeen: boolean[];
  /** `onRunningChange` の中で投げる例外。 */
  listenerThrows: Error | undefined;
  /** `onFrame` の中で投げる例外。 */
  frameThrows: Error | undefined;
  /** `onError` の中で投げる例外。 */
  errorThrows: Error | undefined;
}

type Notify = 'both' | 'running-only' | 'error-only' | 'none';

const PER_SECOND: SpeedSetting = { kind: 'instructions', perSecond: 1000 };
const MAX: SpeedSetting = { kind: 'max' };

function createHarness(notify: Notify = 'both', speed: SpeedSetting = PER_SECOND): Harness {
  const clock = new FailingClock();
  const events: string[] = [];
  const runningSeen: boolean[] = [];
  const responses: (Partial<RunSummary> | Error)[] = [];
  const harness: Harness = {
    clock,
    events,
    runningSeen,
    listenerThrows: undefined,
    frameThrows: undefined,
    errorThrows: undefined,
    respondWith: (response) => {
      responses.push(response);
    },
    scheduler: undefined as unknown as RunScheduler,
  };
  const options: RunSchedulerOptions = {
    onRunningChange:
      notify === 'both' || notify === 'running-only'
        ? (running, cause) => {
            events.push(cause === undefined ? `running:${running}` : `running:${running}:${cause}`);
            runningSeen.push(harness.scheduler.running);
            if (harness.listenerThrows !== undefined) {
              throw harness.listenerThrows;
            }
          }
        : undefined,
    onError:
      notify === 'both' || notify === 'error-only'
        ? (error) => {
            events.push(`error:${(error as Error).message}`);
            if (harness.errorThrows !== undefined) {
              throw harness.errorThrows;
            }
          }
        : undefined,
  };
  const scheduler = new RunScheduler(
    clock,
    (limits) => {
      events.push('execute');
      const response = responses.shift();
      if (response instanceof Error) {
        throw response;
      }
      const steps = limits.maxSteps ?? 1;
      return { steps, tStates: steps * 4, stopReason: 'limit', last: undefined, watch: undefined, ...response };
    },
    (report) => {
      events.push(`frame:${report.stopReason ?? 'continue'}`);
      if (harness.frameThrows !== undefined) {
        throw harness.frameThrows;
      }
    },
    speed,
    notify === 'none' ? undefined : options,
  );
  (harness as { scheduler: RunScheduler }).scheduler = scheduler;
  return harness;
}

describe('onRunningChange: 変わり目ごとに 1 回ずつ', () => {
  it('Run を始めると、真にした直後に true（フレームの予約より前）', () => {
    const { scheduler, clock, events, runningSeen } = createHarness();
    scheduler.start();
    expect(events).toEqual(['running:true']);
    expect(runningSeen).toEqual([true]);
    expect(clock.requestCount).toBe(1);
  });

  it('知らせの中で、予約はまだ（知らせ → 予約の順）', () => {
    const harness = createHarness();
    const counts: number[] = [];
    const scheduler = new RunScheduler(
      harness.clock,
      () => ({ steps: 1, tStates: 4, stopReason: 'limit', last: undefined, watch: undefined }),
      () => undefined,
      PER_SECOND,
      { onRunningChange: () => counts.push(harness.clock.requestCount) },
    );
    scheduler.start();
    expect(counts).toEqual([0]);
    expect(harness.clock.requestCount).toBe(1);
  });

  it('実行中の start は、知らせない', () => {
    const { scheduler, events } = createHarness();
    scheduler.start();
    scheduler.start();
    expect(events).toEqual(['running:true']);
  });

  it('stop は false を 1 回。止まっているときの stop は、知らせない', () => {
    const { scheduler, events, runningSeen, clock } = createHarness();
    scheduler.stop();
    expect(events).toEqual([]);
    scheduler.start();
    clock.frame();
    scheduler.stop();
    scheduler.stop();
    expect(events).toEqual(['running:true', 'execute', 'frame:continue', 'running:false']);
    expect(runningSeen).toEqual([true, false]);
    expect(clock.pendingCount).toBe(0);
  });

  it('1 フレームの上限（limit）と入力待ち（waiting）は、知らせない（実行中のまま）', () => {
    const harness = createHarness();
    const { scheduler, events, clock } = harness;
    scheduler.start();
    clock.frame();
    harness.respondWith({ steps: 0, tStates: 0, stopReason: 'waiting' });
    clock.frame();
    harness.respondWith({ steps: 3, tStates: 12, stopReason: 'waiting' });
    clock.frame();
    clock.frame();
    expect(events.filter((event) => event.startsWith('running'))).toEqual(['running:true']);
    expect(scheduler.running).toBe(true);
  });

  it.each(['breakpoint', 'watchpoint', 'halted', 'unimplemented'] as const)(
    '%s で止まると、onFrame の前に false を 1 回',
    (stopReason: StopReason) => {
      const harness = createHarness();
      const { scheduler, events, runningSeen, clock } = harness;
      scheduler.start();
      clock.frame();
      harness.respondWith({ steps: 2, tStates: 8, stopReason });
      clock.frame();
      expect(events).toEqual([
        'running:true',
        'execute',
        'frame:continue',
        'execute',
        'running:false',
        `frame:${stopReason}`,
      ]);
      expect(runningSeen).toEqual([true, false]);
      // 止まった後の stop・フレームは、知らせない。
      scheduler.stop();
      expect(clock.frame()).toBe(0);
      expect(events).toHaveLength(6);
    },
  );

  it('止めた後に、もう一度 Run を始めると、また true', () => {
    const { scheduler, events } = createHarness();
    scheduler.start();
    scheduler.stop();
    scheduler.start();
    expect(events).toEqual(['running:true', 'running:false', 'running:true']);
  });

  it('取り消し（cancelFrame）が投げても、false（frame-cancel-failed）を知らせてから、例外を投げる', () => {
    const { scheduler, events, clock, runningSeen } = createHarness();
    scheduler.start();
    clock.failCancel = new Error('cancel failed');
    expect(() => scheduler.stop()).toThrow('cancel failed');
    expect(events).toEqual(['running:true', 'running:false:frame-cancel-failed']);
    expect(runningSeen).toEqual([true, false]);
    expect(scheduler.running).toBe(false);
  });

  it('取り消しが投げて古い予約が残っても、次の Run のフレームは二重にならない（4B7-M02）', () => {
    const { scheduler, events, clock } = createHarness();
    scheduler.start();
    clock.failCancel = new Error('cancel failed');
    expect(() => scheduler.stop()).toThrow('cancel failed');
    clock.failCancel = undefined;
    // 古い予約は、時計に残っている。
    expect(clock.pendingCount).toBe(1);
    scheduler.start();
    expect(clock.pendingCount).toBe(2);
    clock.frame();
    // 古い予約は何もしない。新しい予約だけが 1 回実行し、次の予約も 1 つだけ。
    expect(events).toEqual([
      'running:true',
      'running:false:frame-cancel-failed',
      'running:true',
      'execute',
      'frame:continue',
    ]);
    expect(clock.pendingCount).toBe(1);
    clock.frame();
    expect(events.filter((event) => event === 'execute')).toHaveLength(2);
    expect(clock.pendingCount).toBe(1);
  });

  it('止めずに続いている予約は、ふつうに動く（世代は stop でだけ進む）', () => {
    const { scheduler, events, clock } = createHarness();
    scheduler.start();
    clock.frame();
    clock.frame();
    clock.frame();
    expect(events.filter((event) => event === 'execute')).toHaveLength(3);
    expect(clock.pendingCount).toBe(1);
  });
});

describe('onError: execute の例外だけを受ける', () => {
  it('execute が投げたら、止めて（false）、onError。そのフレームの onFrame は呼ばない', () => {
    const harness = createHarness();
    const { scheduler, events, runningSeen, clock } = harness;
    scheduler.start();
    clock.frame();
    harness.respondWith(new Error('boom'));
    expect(() => clock.frame()).not.toThrow();
    expect(events).toEqual(['running:true', 'execute', 'frame:continue', 'execute', 'running:false', 'error:boom']);
    expect(runningSeen).toEqual([true, false]);
    expect(scheduler.running).toBe(false);
    expect(clock.pendingCount).toBe(0);
    // 止まっているので、stop は知らせない。もう一度始められる。
    scheduler.stop();
    scheduler.start();
    expect(events.at(-1)).toBe('running:true');
  });

  it('最初のフレームで投げても、同じ', () => {
    const harness = createHarness();
    harness.respondWith(new Error('first'));
    harness.scheduler.start();
    harness.clock.frame();
    expect(harness.events).toEqual(['running:true', 'execute', 'running:false', 'error:first']);
  });

  it('最高速の、2 つ目のまとまりで投げても、同じ（そのフレームの onFrame は呼ばない）', () => {
    const harness = createHarness('both', MAX);
    harness.scheduler.start();
    harness.respondWith({});
    harness.respondWith(new Error('second chunk'));
    harness.clock.frame();
    expect(harness.events).toEqual(['running:true', 'execute', 'execute', 'running:false', 'error:second chunk']);
    expect(harness.scheduler.running).toBe(false);
  });

  it('文字列など、Error でない例外も、そのまま渡す', () => {
    const errors: unknown[] = [];
    const clock = new FakeClock();
    const scheduler = new RunScheduler(
      clock,
      () => {
        throw 'not an error';
      },
      () => undefined,
      PER_SECOND,
      { onError: (error) => errors.push(error) },
    );
    scheduler.start();
    clock.frame();
    expect(errors).toEqual(['not an error']);
    expect(scheduler.running).toBe(false);
  });

  it('onFrame の例外は、onError に渡さない（そのまま投げる）', () => {
    const harness = createHarness();
    harness.frameThrows = new Error('frame listener');
    harness.scheduler.start();
    expect(() => harness.clock.frame()).toThrow('frame listener');
    expect(harness.events).toEqual(['running:true', 'execute', 'frame:continue']);
  });

  it('止まるフレームの onFrame の例外も、onError に渡さない（申告は、もう下りている）', () => {
    const harness = createHarness();
    harness.scheduler.start();
    harness.frameThrows = new Error('frame listener');
    harness.respondWith({ stopReason: 'halted' });
    expect(() => harness.clock.frame()).toThrow('frame listener');
    expect(harness.events).toEqual(['running:true', 'execute', 'running:false', 'frame:halted']);
    expect(harness.scheduler.running).toBe(false);
  });

  it('onRunningChange の例外は、onError に渡さない（execute の例外の後でも）', () => {
    const harness = createHarness();
    harness.scheduler.start();
    harness.listenerThrows = new Error('listener');
    harness.respondWith(new Error('boom'));
    expect(() => harness.clock.frame()).toThrow('listener');
    expect(harness.events).toEqual(['running:true', 'execute', 'running:false']);
    expect(harness.scheduler.running).toBe(false);
  });

  it('onError 自身の例外は、そのまま投げる', () => {
    const harness = createHarness();
    harness.errorThrows = new Error('error listener');
    harness.respondWith(new Error('boom'));
    harness.scheduler.start();
    expect(() => harness.clock.frame()).toThrow('error listener');
    expect(harness.events).toEqual(['running:true', 'execute', 'running:false', 'error:boom']);
    expect(harness.scheduler.running).toBe(false);
  });

});

describe('フレームの途中の、onError が受けない例外（4B7-C01）', () => {
  it('時計（now）が、まとまりの間で投げたら、止めて false（frame-failed）。onError には渡さず、例外を投げる', () => {
    const harness = createHarness('both', MAX);
    harness.scheduler.start();
    // 最高速のフレームは、時刻を、始めに 1 回と、まとまりごとに 1 回読む。2 回目で投げる。
    harness.clock.failNowAfter = 1;
    expect(() => harness.clock.frame()).toThrow('clock failed');
    expect(harness.events).toEqual(['running:true', 'execute', 'running:false:frame-failed']);
    expect(harness.runningSeen).toEqual([true, false]);
    expect(harness.scheduler.running).toBe(false);
    expect(harness.clock.pendingCount).toBe(0);
    // 止まっているので、stop は知らせない。直れば、また始められる。
    harness.scheduler.stop();
    expect(harness.events).toHaveLength(3);
    harness.clock.failNowAfter = undefined;
    harness.scheduler.start();
    harness.clock.frame();
    // 最高速なので、時計が進まない偽の時計では、まとまりの上限まで実行する。
    expect(harness.events[3]).toBe('running:true');
    expect(harness.events[4]).toBe('execute');
    expect(harness.events.at(-1)).toBe('frame:continue');
    expect(harness.scheduler.running).toBe(true);
  });

  it('フレームの始めの時刻で投げても同じ（何も実行しない）', () => {
    const harness = createHarness('both');
    harness.scheduler.start();
    harness.clock.failNowAfter = 0;
    expect(() => harness.clock.frame()).toThrow('clock failed');
    expect(harness.events).toEqual(['running:true', 'running:false:frame-failed']);
    expect(harness.scheduler.running).toBe(false);
  });

  it('onRunningChange だけを渡したとき、execute の例外も、止めてから（frame-failed）、そのまま投げる', () => {
    const harness = createHarness('running-only');
    harness.scheduler.start();
    harness.respondWith(new Error('boom'));
    expect(() => harness.clock.frame()).toThrow('boom');
    expect(harness.events).toEqual(['running:true', 'execute', 'running:false:frame-failed']);
    expect(harness.scheduler.running).toBe(false);
  });

  it('onFrame の例外は、ここに入らない（続けるフレームは、予約が済んでいて、実行中のまま）', () => {
    const harness = createHarness('both');
    harness.scheduler.start();
    harness.frameThrows = new Error('frame listener');
    expect(() => harness.clock.frame()).toThrow('frame listener');
    expect(harness.events).toEqual(['running:true', 'execute', 'frame:continue']);
    expect(harness.scheduler.running).toBe(true);
    expect(harness.clock.pendingCount).toBe(1);
  });

  it('onError だけを渡したときの時計の例外は、今のまま（running は真のまま）', () => {
    const harness = createHarness('error-only', MAX);
    harness.scheduler.start();
    harness.clock.failNowAfter = 1;
    expect(() => harness.clock.frame()).toThrow('clock failed');
    expect(harness.scheduler.running).toBe(true);
    expect(harness.events).toEqual(['execute']);
  });
});

describe('投げられた値の見分け方（4B8-C02）', () => {
  /** プロトタイプを読むと投げる Proxy（`instanceof` が、それ自体で投げる）。 */
  function trapProxy(): unknown {
    return new Proxy(new Error('clock'), {
      getPrototypeOf() {
        throw new Error('trap');
      },
    });
  }

  /** 取り消した Proxy（`instanceof` が TypeError を投げる）。 */
  function revokedProxy(): unknown {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    return proxy;
  }

  const VALUES: ReadonlyArray<readonly [string, () => unknown]> = [
    ['プロトタイプを読むと投げる Proxy', trapProxy],
    ['取り消した Proxy', revokedProxy],
    ['文字列', () => 'clock string'],
    ['null', () => null],
  ];

  /** フレームを進め、投げられた値を返す（投げなければ、テストの失敗）。 */
  function thrownBy(frame: () => void): unknown {
    try {
      frame();
    } catch (error) {
      return error;
    }
    throw new Error('投げなかった');
  }

  for (const [label, make] of VALUES) {
    it(`${label}: 知らせを渡したとき、止めて false（frame-failed）を知らせ、その値をそのまま投げる`, () => {
      const harness = createHarness('both', MAX);
      harness.scheduler.start();
      const value = make();
      harness.clock.failNowAfter = 1;
      harness.clock.nowThrows = () => value;
      expect(thrownBy(() => harness.clock.frame())).toBe(value);
      expect(harness.events).toEqual(['running:true', 'execute', 'running:false:frame-failed']);
      expect(harness.scheduler.running).toBe(false);
      expect(harness.clock.pendingCount).toBe(0);
    });

    it(`${label}: 知らせを渡さないときと、onError だけのときは、今のまま（その値を投げ、running は真のまま）`, () => {
      for (const notify of ['none', 'error-only'] as const) {
        const harness = createHarness(notify, MAX);
        harness.scheduler.start();
        const value = make();
        harness.clock.failNowAfter = 1;
        harness.clock.nowThrows = () => value;
        expect(thrownBy(() => harness.clock.frame())).toBe(value);
        expect(harness.events).toEqual(['execute']);
        expect(harness.scheduler.running).toBe(true);
      }
    });
  }

  it('execute が投げた Proxy も、包んで onError に渡す（見分けるのは、包みのほう）', () => {
    const clock = new FakeClock();
    const value = trapProxy();
    const reported: unknown[] = [];
    const changes: string[] = [];
    const scheduler = new RunScheduler(
      clock,
      () => {
        throw value;
      },
      () => {
        changes.push('frame');
      },
      PER_SECOND,
      {
        onRunningChange: (running, cause) => {
          changes.push(cause === undefined ? `running:${running}` : `running:${running}:${cause}`);
        },
        onError: (error) => {
          reported.push(error);
        },
      },
    );
    scheduler.start();
    clock.frame();
    expect(reported).toHaveLength(1);
    expect(reported[0]).toBe(value);
    expect(changes).toEqual(['running:true', 'running:false']);
    expect(scheduler.running).toBe(false);
    expect(clock.pendingCount).toBe(0);
  });
});

describe('次のフレームの予約の失敗', () => {
  it('Run の始めの予約が投げたら、true → false（frame-request-failed）。例外をそのまま投げ、onError には渡さない', () => {
    const { scheduler, events, runningSeen, clock } = createHarness();
    clock.failRequest = new Error('no frames');
    expect(() => scheduler.start()).toThrow('no frames');
    expect(events).toEqual(['running:true', 'running:false:frame-request-failed']);
    expect(runningSeen).toEqual([true, false]);
    expect(scheduler.running).toBe(false);
    // 直れば、また始められる。
    clock.failRequest = undefined;
    scheduler.start();
    expect(events.at(-1)).toBe('running:true');
    expect(clock.pendingCount).toBe(1);
  });

  it('フレームの後の予約が投げたら、false（frame-request-failed）。そのフレームの onFrame は呼ばない', () => {
    const { scheduler, events, clock } = createHarness();
    scheduler.start();
    clock.frame();
    clock.failRequest = new Error('no frames');
    expect(() => clock.frame()).toThrow('no frames');
    expect(events).toEqual([
      'running:true',
      'execute',
      'frame:continue',
      'execute',
      'running:false:frame-request-failed',
    ]);
    expect(scheduler.running).toBe(false);
    expect(clock.pendingCount).toBe(0);
    // 止まっているので、stop は知らせない。
    scheduler.stop();
    expect(events).toHaveLength(5);
  });

  it('止まる理由のあるフレームは、予約しないので、予約の失敗にならない', () => {
    const harness = createHarness();
    harness.scheduler.start();
    harness.clock.failRequest = new Error('no frames');
    harness.respondWith({ stopReason: 'breakpoint' });
    harness.clock.frame();
    expect(harness.events).toEqual(['running:true', 'execute', 'running:false', 'frame:breakpoint']);
  });

  it('onError だけを渡したとき、予約の失敗は今のまま（例外を投げ、running は真のまま）', () => {
    const harness = createHarness('error-only');
    harness.clock.failRequest = new Error('no frames');
    expect(() => harness.scheduler.start()).toThrow('no frames');
    expect(harness.scheduler.running).toBe(true);
    expect(harness.events).toEqual([]);
  });
});

describe('知らせを渡さないとき（標準・CP/M モード）は、今のまま', () => {
  it('execute の例外は、フレームの外へ、そのまま投げる（running は真のまま。onFrame は呼ばない）', () => {
    const harness = createHarness('none');
    harness.scheduler.start();
    harness.clock.frame();
    harness.respondWith(new Error('boom'));
    expect(() => harness.clock.frame()).toThrow('boom');
    expect(harness.events).toEqual(['execute', 'frame:continue', 'execute']);
    expect(harness.scheduler.running).toBe(true);
  });

  it('時計（now）の例外は、そのまま投げる（running は真のまま）', () => {
    const harness = createHarness('none', MAX);
    harness.scheduler.start();
    harness.clock.failNowAfter = 1;
    expect(() => harness.clock.frame()).toThrow('clock failed');
    expect(harness.events).toEqual(['execute']);
    expect(harness.scheduler.running).toBe(true);
  });

  it('予約の失敗は、例外を投げ、running は真のまま', () => {
    const harness = createHarness('none');
    harness.clock.failRequest = new Error('no frames');
    expect(() => harness.scheduler.start()).toThrow('no frames');
    expect(harness.scheduler.running).toBe(true);
  });

  it('止まる・止めるの順と結果は、知らせを渡したときと同じ', () => {
    const plain = createHarness('none');
    const notified = createHarness('both');
    for (const harness of [plain, notified]) {
      harness.scheduler.start();
      harness.clock.frame();
      harness.respondWith({ stopReason: 'halted' });
      harness.clock.frame();
      harness.scheduler.start();
      harness.scheduler.stop();
    }
    expect(plain.events).toEqual(notified.events.filter((event) => !event.startsWith('running')));
    expect(plain.scheduler.running).toBe(notified.scheduler.running);
  });
});
