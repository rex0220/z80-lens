// Workbench: ボード・アセンブル結果・ブレークポイント・実行状態を束ねる、UI の中心。
//
// React の外にある変更可能なオブジェクトで、画面には「スナップショット」（その時点の写し）を渡す。
// スナップショットを作り直すのは、連続実行中は 1 フレームに 1 回だけ、停止中は操作のたびに 1 回。
// 1 命令ごとに画面を描き直さないための仕組み（docs/architecture.md P2-8.2）。
//
// React にも DOM にも依存しない。時計とフレームの予約は FrameClock として外から受け取る。

import type { AssembleError, AssembledProgram, AssemblerAdapter } from '../../assembler';
import { Board, runBatch } from '../../core';
import type { CpuState, StepResult } from '../../core';
import {
  DEFAULT_SPEED_ID,
  RunScheduler,
  SpeedMeter,
  findSpeedOption,
} from './run-scheduler';
import type { FrameClock, FrameLimits, FrameReport, MeasuredSpeed } from './run-scheduler';

/**
 * 実行が止まっている理由。
 *
 * - `'paused'`: Pause を押した
 * - `'breakpoint'`: ブレークポイントに着いた（その命令はまだ実行していない）
 * - `'halted'`: `HALT` 命令で CPU が停止した（Reset するまで動かない）
 * - `'unimplemented'`: 未実装の命令に出会った（その命令は実行していない）
 */
export type StopCause = 'paused' | 'breakpoint' | 'halted' | 'unimplemented';

export interface StopNotice {
  readonly cause: StopCause;
  /** 止まったときの `PC`。 */
  readonly address: number;
  /** `'unimplemented'` のときの、未実装のオペコード。それ以外では undefined。 */
  readonly opcode: number | undefined;
}

/** ボードに載っているプログラム。 */
export interface LoadedProgram {
  /** アセンブルしたソース。 */
  readonly source: string;
  readonly assembled: AssembledProgram;
}

/** ある時点の Workbench の写し。作った後は変わらない。 */
export interface WorkbenchSnapshot {
  /** スナップショットを作り直すたびに 1 増える。 */
  readonly version: number;
  readonly cpu: Readonly<CpuState>;
  /**
   * 直前に実行した命令の結果（変化したレジスタやメモリの強調に使う）。
   * Reset・プログラムの配置の直後は undefined。
   */
  readonly lastStep: StepResult | undefined;
  /** 連続実行中か。 */
  readonly running: boolean;
  /** 止まっている理由。知らせることが無ければ undefined（起動直後、Step の後、Reset の後）。 */
  readonly stop: StopNotice | undefined;
  /** Reset・配置の後に実行した命令数。 */
  readonly totalSteps: number;
  /** Reset・配置の後に消費した T ステート数。 */
  readonly totalTStates: number;
  /** 選ばれている速度（`SPEED_OPTIONS` の `id`）。 */
  readonly speedId: string;
  /** 連続実行で実際に出ている速度。測れていなければ undefined。 */
  readonly measuredSpeed: MeasuredSpeed | undefined;
  /** ブレークポイントのアドレス。 */
  readonly breakpoints: ReadonlySet<number>;
  /** ボードに載っているプログラム。まだ何も載せていなければ undefined。 */
  readonly program: LoadedProgram | undefined;
}

/**
 * `loadSource` の結果。
 *
 * - `'loaded'`: アセンブルが通り、ボードに載せた
 * - `'failed'`: エラーがあった。ボードは変わっていない
 * - `'superseded'`: アセンブルの間に次の `loadSource` が呼ばれたので、この結果は捨てた
 */
export type LoadOutcome =
  | { readonly status: 'loaded'; readonly program: LoadedProgram }
  | { readonly status: 'failed'; readonly errors: readonly AssembleError[] }
  | { readonly status: 'superseded' };

export interface WorkbenchOptions {
  readonly clock: FrameClock;
  readonly assembler: AssemblerAdapter;
}

export class Workbench {
  /**
   * 仮想ワンボードマイコン。メモリダンプなど、スナップショットに入れない大きなデータは
   * ここから直接読む（`board.memory.peek`）。状態を変える操作は Workbench のメソッドを通す。
   */
  readonly board = new Board();

  private readonly assembler: AssemblerAdapter;
  private readonly scheduler: RunScheduler;
  private readonly meter = new SpeedMeter();
  private readonly listeners = new Set<() => void>();

  private version = 0;
  private lastStep: StepResult | undefined;
  private stop: StopNotice | undefined;
  private totalSteps = 0;
  private totalTStates = 0;
  private speedId = DEFAULT_SPEED_ID;
  private breakpoints: ReadonlySet<number> = new Set<number>();
  private program: LoadedProgram | undefined;
  /** `loadSource` を呼ぶたびに 1 増える。古いアセンブル結果を捨てるための番号。 */
  private loadGeneration = 0;
  private snapshot: WorkbenchSnapshot;

  constructor(options: WorkbenchOptions) {
    this.assembler = options.assembler;
    this.scheduler = new RunScheduler(
      options.clock,
      this.executeFrame,
      this.handleFrame,
      speedSettingOf(DEFAULT_SPEED_ID),
    );
    this.snapshot = this.createSnapshot();
  }

  // -------------------------------------------------------------------------
  // React とのつなぎ（useSyncExternalStore）
  // -------------------------------------------------------------------------

  /** スナップショットが新しくなるたびに `listener` を呼ぶ。戻り値は解除の関数。 */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** 今のスナップショット。作り直すまでは、何度呼んでも同じオブジェクトを返す。 */
  readonly getSnapshot = (): WorkbenchSnapshot => this.snapshot;

  // -------------------------------------------------------------------------
  // プログラム
  // -------------------------------------------------------------------------

  /**
   * ソースをアセンブルして、ボードに載せる。
   *
   * 成功したら、連続実行を止め、メモリを置き換え、CPU とデバイスを Reset し、
   * 命令数などの累計を 0 に戻す。ブレークポイントはすべて外す（アドレスの意味が変わるため）。
   * エラーがあれば、ボードも実行状態も変えない。
   */
  async loadSource(source: string): Promise<LoadOutcome> {
    const generation = ++this.loadGeneration;
    const result = await this.assembler.assemble(source);
    if (generation !== this.loadGeneration) {
      return { status: 'superseded' };
    }
    if (!result.ok) {
      return { status: 'failed', errors: result.errors };
    }

    const assembled = result.program;
    try {
      // フレームの合間に呼ばれるので、連続実行中でもそのまま置き換えられる。
      this.board.loadProgram({ segments: assembled.segments, entry: assembled.entry });
    } catch (error) {
      // アダプタが検査済みなので、通常はここに来ない。来た場合も、ボードは変わっていない。
      const message = error instanceof Error ? error.message : String(error);
      return { status: 'failed', errors: [{ line: undefined, message }] };
    }
    this.scheduler.stop();

    const program: LoadedProgram = Object.freeze({ source, assembled });
    this.program = program;
    this.breakpoints = new Set<number>();
    this.clearExecutionRecord();
    this.publish();
    return { status: 'loaded', program };
  }

  // -------------------------------------------------------------------------
  // 実行
  // -------------------------------------------------------------------------

  /** 1 命令だけ実行する。連続実行中は何もしない。 */
  step(): void {
    if (this.scheduler.running) {
      return;
    }
    const cpu = this.board.cpu;
    if (cpu.halted) {
      // 停止した CPU は、Phase 2 では Reset するまで動かない（runBatch と同じ扱い）。
      this.stop = { cause: 'halted', address: cpu.pc, opcode: undefined };
      this.publish();
      return;
    }

    const result = this.board.step();
    this.lastStep = result;
    if (result.status === 'unimplemented') {
      this.stop = { cause: 'unimplemented', address: result.pc, opcode: result.bytes[0] };
    } else {
      this.totalSteps += 1;
      this.totalTStates += result.tStates;
      this.stop = result.halted
        ? { cause: 'halted', address: cpu.pc, opcode: undefined }
        : undefined;
    }
    this.publish();
  }

  /** 連続実行を始める。すでに実行中なら何もしない。 */
  run(): void {
    if (this.scheduler.running) {
      return;
    }
    const cpu = this.board.cpu;
    if (cpu.halted) {
      this.stop = { cause: 'halted', address: cpu.pc, opcode: undefined };
      this.publish();
      return;
    }
    this.stop = undefined;
    this.meter.reset();
    this.scheduler.start();
    this.publish();
  }

  /** 連続実行を止める。止まっているなら何もしない。 */
  pause(): void {
    if (!this.scheduler.running) {
      return;
    }
    this.scheduler.stop();
    this.stop = { cause: 'paused', address: this.board.cpu.pc, opcode: undefined };
    this.publish();
  }

  /**
   * ボードの Reset ボタン。連続実行を止め、CPU・UART・LED・7 セグを初期化する。
   * メモリ、DIP スイッチ、ブレークポイント、速度の選択は変えない。
   */
  reset(): void {
    this.scheduler.stop();
    this.board.reset();
    this.clearExecutionRecord();
    this.publish();
  }

  /**
   * 速度を選ぶ。実行中でも変えられる。
   *
   * @throws `id` が `SPEED_OPTIONS` に無い場合。
   */
  setSpeed(id: string): void {
    const setting = speedSettingOf(id);
    if (id === this.speedId) {
      return;
    }
    this.speedId = id;
    this.scheduler.setSpeed(setting);
    this.meter.reset();
    this.publish();
  }

  // -------------------------------------------------------------------------
  // ブレークポイント
  // -------------------------------------------------------------------------

  /**
   * アドレス `address` のブレークポイントを、無ければ置き、あれば外す。
   *
   * @throws `address` が 0x0000–0xFFFF の整数でない場合。
   */
  toggleBreakpoint(address: number): void {
    if (!Number.isInteger(address) || address < 0x0000 || address > 0xFFFF) {
      throw new RangeError(`Breakpoint address must be an integer in 0x0000-0xFFFF: ${address}`);
    }
    // 実行中の runBatch が持っている集合を書き換えないよう、新しい集合に作り直す。
    const next = new Set(this.breakpoints);
    if (!next.delete(address)) {
      next.add(address);
    }
    this.breakpoints = next;
    this.publish();
  }

  /** ブレークポイントをすべて外す。 */
  clearBreakpoints(): void {
    if (this.breakpoints.size === 0) {
      return;
    }
    this.breakpoints = new Set<number>();
    this.publish();
  }

  /** 連続実行を止め、購読をすべて解除する。この後は使わない。 */
  dispose(): void {
    this.scheduler.stop();
    this.listeners.clear();
  }

  // -------------------------------------------------------------------------
  // 内部
  // -------------------------------------------------------------------------

  /** スケジューラから呼ばれる: 言われた量だけボードを進める。画面には知らせない。 */
  private readonly executeFrame = (limits: FrameLimits) =>
    runBatch(this.board, { ...limits, breakpoints: this.breakpoints });

  /** スケジューラから 1 フレームに 1 回呼ばれる: 結果を記録して、画面に知らせる。 */
  private readonly handleFrame = (report: FrameReport): void => {
    this.totalSteps += report.steps;
    this.totalTStates += report.tStates;
    if (report.last !== undefined) {
      this.lastStep = report.last;
    }
    const measured = this.meter.add(report);

    if (report.stopReason !== undefined) {
      const last = report.last;
      this.stop = {
        cause: report.stopReason,
        address: this.board.cpu.pc,
        opcode: report.stopReason === 'unimplemented' ? last?.bytes[0] : undefined,
      };
    } else if (report.steps === 0 && !measured) {
      // 遅い速度では、1 命令も実行しないフレームが続く。何も変わっていないので知らせない。
      return;
    }
    this.publish();
  };

  /** 実行の記録（直前の命令、止まった理由、累計、実測の速度）を消す。 */
  private clearExecutionRecord(): void {
    this.lastStep = undefined;
    this.stop = undefined;
    this.totalSteps = 0;
    this.totalTStates = 0;
    this.meter.reset();
  }

  private createSnapshot(): WorkbenchSnapshot {
    return Object.freeze({
      version: this.version,
      cpu: Object.freeze(this.board.cpu.getState()),
      lastStep: this.lastStep,
      running: this.scheduler.running,
      stop: this.stop,
      totalSteps: this.totalSteps,
      totalTStates: this.totalTStates,
      speedId: this.speedId,
      measuredSpeed: this.meter.value,
      breakpoints: this.breakpoints,
      program: this.program,
    });
  }

  /** スナップショットを作り直して、購読している側に知らせる。 */
  private publish(): void {
    this.version += 1;
    this.snapshot = this.createSnapshot();
    // 呼び出しの途中で購読が増減しても影響しないよう、写しをまわす。
    for (const listener of Array.from(this.listeners)) {
      listener();
    }
  }
}

function speedSettingOf(id: string) {
  const option = findSpeedOption(id);
  if (option === undefined) {
    throw new RangeError(`Unknown speed: ${id}`);
  }
  return option.setting;
}
