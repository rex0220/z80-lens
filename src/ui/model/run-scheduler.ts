// 連続実行のスケジューラ: フレームごとに「今回進める量」を計算して、実行を頼む。
//
// 時計とフレームの予約（requestAnimationFrame）は外から受け取るので、DOM に依存しない。
// テストでは偽の時計で動かせる。実行そのもの（runBatch の呼び出し）も外から受け取る。

import type { RunLimits, RunSummary, StopReason } from '../../core';
import type { Messages } from '../i18n';

/**
 * 実行速度。
 *
 * - `'instructions'`: 1 秒あたりの命令数（学習用の遅い速度。1 命令ずつ目で追える）
 * - `'tStates'`: 1 秒あたりの T ステート数（実機のクロックに合わせる速度）
 * - `'max'`: できるだけ速く
 */
export type SpeedSetting =
  | { readonly kind: 'instructions'; readonly perSecond: number }
  | { readonly kind: 'tStates'; readonly perSecond: number }
  | { readonly kind: 'max' };

export interface SpeedOption {
  readonly id: string;
  /**
   * 画面に出す名前。単位が 2 種類あるので、必ず単位を含める。単位つきの名前は言語で変わらないので、
   * ここに持つ。最高速は言語で変わるので持たない（`speedLabel` が辞書から引く）。
   */
  readonly label: string | undefined;
  readonly setting: SpeedSetting;
}

function instructions(id: string, perSecond: number, label: string): SpeedOption {
  return Object.freeze({ id, label, setting: Object.freeze({ kind: 'instructions', perSecond }) });
}

/** 画面で選べる速度。遅い順に並ぶ。 */
export const SPEED_OPTIONS: readonly SpeedOption[] = Object.freeze([
  instructions('1', 1, '1 inst/s'),
  instructions('10', 10, '10 inst/s'),
  instructions('100', 100, '100 inst/s'),
  instructions('1k', 1000, '1,000 inst/s'),
  instructions('10k', 10_000, '10,000 inst/s'),
  Object.freeze({
    id: '4mhz',
    label: '4 MHz (T-states/s)',
    setting: Object.freeze({ kind: 'tStates', perSecond: 4_000_000 }),
  }),
  Object.freeze({ id: 'max', label: undefined, setting: Object.freeze({ kind: 'max' }) }),
]);

/** 速度の選択肢の、画面に出す名前。 */
export function speedLabel(option: SpeedOption, t: Messages['speed']): string {
  return option.label ?? t.max;
}

/** 最初に選ばれている速度。 */
export const DEFAULT_SPEED_ID = '100';

export function findSpeedOption(id: string): SpeedOption | undefined {
  return SPEED_OPTIONS.find((option) => option.id === id);
}

/**
 * 1 フレームの経過時間として数える上限（ミリ秒）。
 * タブが裏に回って長く止まった後に、止まっていた分を一気に実行しないようにする。
 */
export const MAX_FRAME_ELAPSED_MS = 100;

/**
 * 1 フレームの中で実行に使う時間の上限（ミリ秒）。残りは描画に使う。
 *
 * 最高速では、この時間いっぱいまで実行する。T ステート / 秒の速度では、ふつうはこれよりずっと早く
 * 1 フレームぶんを終えるが、CPU が遅い（省電力のコアで動いている、ほかの処理で混んでいる）ときは
 * ここで打ち切る。打ち切らないと、遅れたぶん次のフレームの実行量が増え、画面の更新が止まってしまう。
 */
export const FRAME_BUDGET_MS = 8;

/** 時計を見る間隔（命令数）。最高速と T ステート / 秒の速度では、この命令数ずつ実行する。 */
export const CHUNK_STEPS = 2000;

/**
 * 1 フレームに実行するまとまりの数の上限。
 * 時計が進まない環境（壊れた時計・テストの偽の時計）でも、最高速のフレームが終わるようにする。
 */
export const MAX_CHUNKS_PER_FRAME = 1000;

/** 時計と、次のフレームの予約。ブラウザでは `performance.now` と `requestAnimationFrame`。 */
export interface FrameClock {
  /** 単調に増える現在時刻（ミリ秒）。 */
  now(): number;
  /** 次のフレームで `callback` を呼ぶよう予約し、取り消し用の番号を返す。 */
  requestFrame(callback: () => void): number;
  cancelFrame(handle: number): void;
}

/** スケジューラが実行を頼むときの上限。ブレークポイントの一覧は、実行する側が足す。 */
export type FrameLimits = Pick<RunLimits, 'maxSteps' | 'maxTStates' | 'ignoreBreakpointAtStart'>;

export type ExecuteBatch = (limits: FrameLimits) => RunSummary;

/**
 * 実行中かどうかが変わった理由（`onRunningChange` の 2 つ目の引数）。次のフレームの予約（`clock.requestFrame`）が
 * 投げて止まったときは `'frame-request-failed'`。フレームの途中で、`onError` が受けない例外（時計の `now()` など）
 * が出て止まったときは `'frame-failed'`。`stop()` の予約の取り消し（`clock.cancelFrame`）が投げたときは
 * `'frame-cancel-failed'`。ほかの変わり目では undefined。理由のある停止では、`onFrame` は来ず、例外がそのまま出る
 * （知らせ先は、止まった写しを、ここで知らせる）。
 */
export type RunningChangeCause = 'frame-request-failed' | 'frame-failed' | 'frame-cancel-failed';

/**
 * スケジューラの知らせ（lrexos モードの `Workbench` だけが渡す。docs/architecture.md S4b-4 (d)）。標準・CP/M モード
 * は渡さない。渡さなければ、動き（例外の伝わり方と、知らせの順）は今のまま。
 */
export interface RunSchedulerOptions {
  /**
   * 実行中かどうかが変わった直後に、同期で呼ぶ。Run を始めた（真）、`stop()`・止まる理由のあるフレーム
   * （`onFrame` の前）・`execute` の例外（`onError` の前）・次のフレームの予約の失敗（偽）。1 フレームの上限
   * （`limit`）と入力待ち（`waiting`）では呼ばない（実行中のまま）。
   *
   * 渡したときは、次のフレームの予約が投げたら（`cause` は `'frame-request-failed'`）、またはフレームの途中で
   * `onError` が受けない例外が出たら（`'frame-failed'`）、止めてから、例外をそのまま投げる（`onError` には渡さない）。
   * また、予約に世代の番号を付け、`stop()` の後に来た前の世代の予約では動かない（予約の取り消しが投げても、
   * 次の Run のフレームを二重にしない）。
   */
  readonly onRunningChange?: ((running: boolean, cause?: RunningChangeCause) => void) | undefined;
  /**
   * 渡したときだけ、`execute` の例外を受け、止めてから（`onRunningChange(false)`）、呼ぶ（そのフレームの
   * `onFrame` は呼ばない）。受けるのは `execute` の例外だけ（時計・`onFrame`・知らせ・`onError` 自身の例外は、
   * 受けずに、そのまま投げる）。
   */
  readonly onError?: ((error: unknown) => void) | undefined;
}

/** 1 フレームの結果。 */
export interface FrameReport {
  /** このフレームで実行した命令数。 */
  readonly steps: number;
  /** このフレームで消費した T ステート数。 */
  readonly tStates: number;
  /** 前のフレームからの経過時間（ミリ秒。上限で切る前の値）。開始直後のフレームは 0。 */
  readonly elapsedMs: number;
  /** 実行が止まった理由。続いているなら undefined。 */
  readonly stopReason: Exclude<StopReason, 'limit' | 'waiting'> | undefined;
  /** 最後に実行した命令の結果。このフレームで 1 命令も実行しなかったなら undefined。 */
  readonly last: RunSummary['last'];
  /** `stopReason` が `'watchpoint'` のときの、当たったもの（`RunSummary.watch`）。ほかでは undefined。 */
  readonly watch: RunSummary['watch'];
}

/**
 * フレームごとに実行量を決めて `execute` を呼び、結果を `onFrame` に渡す。
 *
 * - 命令 / 秒: 経過時間 × 速度。1 命令に満たない端数は次のフレームへ繰り越す
 * - T ステート / 秒: 経過時間 × 速度。命令の途中では止められないので、越えた分は次のフレームから引く。
 *   `FRAME_BUDGET_MS` が過ぎても終わらなければ、そこで打ち切り、残りは捨てる
 * - 最高速: 1 フレームの中で `FRAME_BUDGET_MS` が過ぎるまで、まとまった命令数ずつ実行する
 *
 * 開始した最初のフレームでは、待たずに 1 命令（T ステートの速度でも 1 命令）を実行する。
 * 1 inst/s で Run を押してから 1 秒間何も起きない、ということが無いようにするため。
 *
 * `onFrame` は 1 フレームに 1 回だけ呼ぶ。画面の更新（スナップショット）はそこで行う。
 *
 * `options` の知らせ（`RunSchedulerOptions`）は、lrexos モードの `Workbench` だけが渡す。
 */
export class RunScheduler {
  private speedSetting: SpeedSetting;
  private isRunning = false;
  private frameHandle: number | undefined;
  /** 前のフレームの時刻。開始してから最初のフレームまでは undefined。 */
  private previousTime: number | undefined;
  /** まだ実行していない量（命令数または T ステート数）。越えて実行した分は負になる。 */
  private credit = 0;
  /** 開始してから、まだ 1 度も `execute` を呼んでいない。 */
  private isFirstBatch = true;
  private readonly onRunningChange: RunSchedulerOptions['onRunningChange'];
  private readonly onError: RunSchedulerOptions['onError'];
  /** 予約の世代（`onRunningChange` を渡したときだけ使う）。`stop()` のたびに進める。 */
  private frameGeneration = 0;

  constructor(
    private readonly clock: FrameClock,
    private readonly execute: ExecuteBatch,
    private readonly onFrame: (report: FrameReport) => void,
    speed: SpeedSetting,
    options: RunSchedulerOptions = {},
  ) {
    assertValidSpeed(speed);
    this.speedSetting = speed;
    this.onRunningChange = options.onRunningChange;
    this.onError = options.onError;
  }

  get running(): boolean {
    return this.isRunning;
  }

  get speed(): SpeedSetting {
    return this.speedSetting;
  }

  /**
   * 速度を変える。実行中でも変えられる。
   * 繰り越していた端数は捨てる（単位の違う量を持ち越さないため）。
   */
  setSpeed(speed: SpeedSetting): void {
    assertValidSpeed(speed);
    this.speedSetting = speed;
    this.credit = 0;
  }

  /** 連続実行を始める。すでに実行中なら何もしない。 */
  start(): void {
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;
    this.previousTime = undefined;
    this.isFirstBatch = true;
    this.onRunningChange?.(true);
    this.requestNextFrame();
  }

  /** 連続実行を止める。予約済みのフレームは取り消す。止まっているなら何もしない。 */
  stop(): void {
    if (!this.isRunning) {
      return;
    }
    this.isRunning = false;
    // 取り消しが投げて古い予約が残っても、その予約では動かない（知らせを渡したときだけ見る）。
    this.frameGeneration += 1;
    let cancelFailed = true;
    try {
      if (this.frameHandle !== undefined) {
        this.clock.cancelFrame(this.frameHandle);
        this.frameHandle = undefined;
      }
      cancelFailed = false;
    } finally {
      // 取り消しが投げても、申告は下ろす（止まったのに、実行中の申告を残さない）。理由を付けて、呼んだ側の続き
      // （Pause の写しなど）が動かないことを知らせる（4B7-M02）。
      this.onRunningChange?.(false, cancelFailed ? 'frame-cancel-failed' : undefined);
    }
  }

  private requestNextFrame(): void {
    const onRunningChange = this.onRunningChange;
    if (onRunningChange === undefined) {
      // 知らせを渡さないスケジューラ（標準・CP/M モード）は、今のまま。
      this.frameHandle = this.clock.requestFrame(this.handleFrame);
      return;
    }
    const generation = this.frameGeneration;
    try {
      this.frameHandle = this.clock.requestFrame(() => {
        if (generation === this.frameGeneration) {
          this.handleFrame();
        }
      });
    } catch (error) {
      // 次のフレームが来ないので、止まった。申告を下ろしてから、例外をそのまま投げる（onError には渡さない）。
      this.isRunning = false;
      this.frameHandle = undefined;
      onRunningChange(false, 'frame-request-failed');
      throw error;
    }
  }

  private readonly handleFrame = (): void => {
    this.frameHandle = undefined;
    if (!this.isRunning) {
      return;
    }

    let summary: RunSummary;
    let elapsedMs: number;
    try {
      const now = this.clock.now();
      elapsedMs = this.previousTime === undefined ? 0 : Math.max(0, now - this.previousTime);
      this.previousTime = now;
      summary = this.runFrame(Math.min(elapsedMs, MAX_FRAME_ELAPSED_MS), now);
    } catch (error) {
      // `execute` の例外（`onError` を渡したときだけ、包まれて来る）。見分けるのは、投げられた値のコードを動かさない
      // ので、ここでは投げない（知らせを渡さない標準・CP/M モードでも、例外は今のまま出る。4B8-C02）。
      const failure = executeFailureOf(error);
      if (failure !== undefined) {
        this.isRunning = false;
        this.onRunningChange?.(false);
        failure.report(this.onError);
        return;
      }
      // ほかの例外（時計など）は、そのまま投げる。知らせを渡したときは、次の予約が無いので、止めてから投げる
      // （実行中の申告を残さない。4B7-C01）。渡さなければ、今のまま。
      if (this.onRunningChange !== undefined) {
        this.isRunning = false;
        this.onRunningChange(false, 'frame-failed');
      }
      throw error;
    }
    // 割り込み待ち（'waiting'）は、止まった扱いにしない: 次のフレームで、また見に行く。
    const stopReason =
      summary.stopReason === 'limit' || summary.stopReason === 'waiting'
        ? undefined
        : summary.stopReason;

    // 止まった・続けるを先に確定させてから知らせる（onFrame の中から running を読めるように）。
    if (stopReason !== undefined) {
      this.isRunning = false;
      this.onRunningChange?.(false);
    } else {
      this.requestNextFrame();
    }
    this.onFrame({
      steps: summary.steps,
      tStates: summary.tStates,
      elapsedMs,
      stopReason,
      last: summary.last,
      watch: stopReason === 'watchpoint' ? summary.watch : undefined,
    });
  };

  /** 1 フレームぶん実行する。何も実行しなかった場合は、0 命令の `'limit'` を返す。 */
  private runFrame(elapsedMs: number, now: number): RunSummary {
    const speed = this.speedSetting;
    if (speed.kind === 'max') {
      return this.runInChunks(now, undefined);
    }

    this.credit += (elapsedMs * speed.perSecond) / 1000;
    if (this.isFirstBatch) {
      // 開始してから最初の実行では、待たずに 1 命令を実行する。止める前の繰り越しは、ここで捨てる。
      // `start` ではなくここで決めるので、最初のフレームの前に速度を変えても消えない。
      this.credit = 1;
    }
    const budget = Math.floor(this.credit);
    if (budget < 1) {
      return NOTHING_EXECUTED;
    }

    if (speed.kind === 'instructions') {
      const summary = this.executeBatch({ maxSteps: budget });
      // 途中で止まった場合も、残りは持ち越さない（止まれば実行は終わるので、どちらでも同じ）。
      this.credit -= budget;
      return summary;
    }

    const summary = this.runInChunks(now, budget);
    // 最後の命令の分だけ越えることがある。越えた分は負の値として残り、次のフレームから引かれる。
    // 時間切れで上限に届かなかった分は、持ち越さずに捨てる（遅れを取り戻そうとして、
    // 次のフレームがさらに長くならないように）。
    this.credit -= Math.max(summary.tStates, budget);
    return summary;
  }

  /**
   * `CHUNK_STEPS` 命令ずつ、時計を見ながら実行する。
   *
   * @param tStateBudget このフレームで実行する T ステート数。最高速（上限なし）なら undefined。
   *   上限に届くか、`FRAME_BUDGET_MS` が過ぎたら終える。
   */
  private runInChunks(now: number, tStateBudget: number | undefined): RunSummary {
    const deadline = now + FRAME_BUDGET_MS;
    let steps = 0;
    let tStates = 0;
    let last: RunSummary['last'];
    // 必ず終わる: 時計が進まなくても、回数の上限で抜ける。
    for (let chunk = 0; chunk < MAX_CHUNKS_PER_FRAME; chunk++) {
      const summary = this.executeBatch(
        tStateBudget === undefined
          ? { maxSteps: CHUNK_STEPS }
          : { maxSteps: CHUNK_STEPS, maxTStates: tStateBudget - tStates },
      );
      steps += summary.steps;
      tStates += summary.tStates;
      last = summary.last ?? last;
      if (summary.stopReason !== 'limit') {
        return { steps, tStates, stopReason: summary.stopReason, last, watch: summary.watch };
      }
      if (tStateBudget !== undefined && tStates >= tStateBudget) {
        break;
      }
      if (this.clock.now() >= deadline) {
        break;
      }
    }
    return { steps, tStates, stopReason: 'limit', last, watch: undefined };
  }

  private executeBatch(limits: FrameLimits): RunSummary {
    const ignoreBreakpointAtStart = this.isFirstBatch;
    this.isFirstBatch = false;
    if (this.onError === undefined) {
      return this.execute({ ...limits, ignoreBreakpointAtStart });
    }
    try {
      return this.execute({ ...limits, ignoreBreakpointAtStart });
    } catch (error) {
      // `execute` の例外だけを、印を付けて `handleFrame` へ渡す（時計など、ほかの例外と分けるため）。
      throw new ExecuteFailure(error);
    }
  }
}

/** `ExecuteFailure` が作った包み（見分けるため。docs/architecture.md S4b-4 (d)）。 */
const EXECUTE_FAILURES = new WeakSet<object>();

/** `execute` が投げた例外の包み（`RunScheduler` の中だけで使う。外へは出さない）。 */
class ExecuteFailure {
  constructor(private readonly error: unknown) {
    EXECUTE_FAILURES.add(this);
  }

  /** 包んだ例外を、`onError` に渡す。 */
  report(onError: RunSchedulerOptions['onError']): void {
    onError?.(this.error);
  }
}

/**
 * 投げられた値が `ExecuteFailure` の包みなら、それを返す。値のプロトタイプは見ない（`instanceof` は、取り消した
 * Proxy などでは、それ自体が投げるため。見分ける所で投げると、止める前に抜けてしまう。4B8-C02）。
 */
function executeFailureOf(thrown: unknown): ExecuteFailure | undefined {
  if (typeof thrown !== 'object' || thrown === null || !EXECUTE_FAILURES.has(thrown)) {
    return undefined;
  }
  return thrown as ExecuteFailure;
}

const NOTHING_EXECUTED: RunSummary = Object.freeze({
  steps: 0,
  tStates: 0,
  stopReason: 'limit',
  last: undefined,
  watch: undefined,
});

function assertValidSpeed(speed: SpeedSetting): void {
  if (speed.kind === 'max') {
    return;
  }
  if (!Number.isFinite(speed.perSecond) || speed.perSecond <= 0) {
    throw new RangeError(`Speed must be a positive finite number: ${speed.perSecond}`);
  }
}

/** 実測した速度。 */
export interface MeasuredSpeed {
  readonly instructionsPerSecond: number;
  readonly tStatesPerSecond: number;
}

/** 実測の速度を 1 回出すのに集める時間（ミリ秒）。短いと値がちらつき、長いと反応が遅い。 */
export const SPEED_METER_WINDOW_MS = 500;

/**
 * 実際に出ている速度を、フレームの結果から測る。
 *
 * `SPEED_METER_WINDOW_MS` 以上たまるごとに、その間の平均を 1 回出す。
 * 開始直後のフレーム（経過時間 0）で実行した分は、時間が測れないので数えない。
 */
export class SpeedMeter {
  private steps = 0;
  private tStates = 0;
  private elapsedMs = 0;
  private latest: MeasuredSpeed | undefined;

  /** 最後に出した値。まだ 1 回も出していなければ undefined。 */
  get value(): MeasuredSpeed | undefined {
    return this.latest;
  }

  /** フレームの結果を足す。新しい値が出たら true。 */
  add(report: Pick<FrameReport, 'steps' | 'tStates' | 'elapsedMs'>): boolean {
    if (report.elapsedMs <= 0) {
      return false;
    }
    this.steps += report.steps;
    this.tStates += report.tStates;
    this.elapsedMs += report.elapsedMs;
    if (this.elapsedMs < SPEED_METER_WINDOW_MS) {
      return false;
    }
    this.latest = Object.freeze({
      instructionsPerSecond: (this.steps * 1000) / this.elapsedMs,
      tStatesPerSecond: (this.tStates * 1000) / this.elapsedMs,
    });
    this.steps = 0;
    this.tStates = 0;
    this.elapsedMs = 0;
    return true;
  }

  /** 集めている途中の分と、出した値を捨てる。 */
  reset(): void {
    this.steps = 0;
    this.tStates = 0;
    this.elapsedMs = 0;
    this.latest = undefined;
  }
}
