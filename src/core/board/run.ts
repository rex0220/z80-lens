// 連続実行: 上限とブレークポイントを見ながら、ボードを複数命令ぶん進める。
//
// 時刻や requestAnimationFrame はここでは扱わない。「1 フレームに何命令ぶん進めるか」は
// 呼ぶ側（UI）が決め、この関数は言われた分だけ進める。

import type { StepResult } from '../cpu/step-result';
import type { Board } from './board';

export interface RunLimits {
  /** 実行する命令数の上限（0 以上の整数）。 */
  readonly maxSteps?: number;
  /**
   * 消費する T ステート数の上限（0 以上の数）。
   *
   * 合計がこの値に達するまで命令を実行するので、最後の命令の分だけ上限を越えることがある
   * （命令の途中では止められない）。
   */
  readonly maxTStates?: number;
  /** ブレークポイントのアドレス。これから実行する命令の `PC` と照合する。 */
  readonly breakpoints?: ReadonlySet<number>;
  /**
   * 真なら、この呼び出しで最初に実行する命令に限り、ブレークポイントを無視する。
   * ブレークポイントで止まっている状態から実行を再開するときに使う。
   */
  readonly ignoreBreakpointAtStart?: boolean;
}

/**
 * 連続実行が止まった理由。
 *
 * - `'limit'`: `maxSteps` または `maxTStates` に達した（続きは次の呼び出しで実行できる）
 * - `'breakpoint'`: 次に実行する命令がブレークポイントだった（その命令はまだ実行していない）
 * - `'halted'`: `HALT` 命令を実行した、または最初から停止状態だった
 * - `'unimplemented'`: 未実装のオペコードに出会った（状態は変わっていない）
 */
export type StopReason = 'limit' | 'breakpoint' | 'halted' | 'unimplemented';

export interface RunSummary {
  /** 実行した命令数。 */
  readonly steps: number;
  /** 消費した T ステート数の合計。 */
  readonly tStates: number;
  readonly stopReason: StopReason;
  /**
   * 最後の `step()` の結果（UI のハイライト用）。1 命令も実行しなかった場合は undefined。
   * `stopReason` が `'unimplemented'` なら、未実装のオペコードを示す結果が入る。
   */
  readonly last: StepResult | undefined;
}

function validateLimits(limits: RunLimits): void {
  const { maxSteps, maxTStates } = limits;
  if (maxSteps === undefined && maxTStates === undefined) {
    throw new RangeError('runBatch requires maxSteps or maxTStates');
  }
  if (maxSteps !== undefined && (!Number.isInteger(maxSteps) || maxSteps < 0)) {
    throw new RangeError(`maxSteps must be a non-negative integer: ${maxSteps}`);
  }
  if (maxTStates !== undefined && (!Number.isFinite(maxTStates) || maxTStates < 0)) {
    throw new RangeError(`maxTStates must be a non-negative finite number: ${maxTStates}`);
  }
}

/**
 * ボードを、上限に達するか、止まる理由ができるまで進める。
 *
 * 1 命令ごとの確認の順序:
 * 1. ブレークポイント（次に実行する命令のアドレス）
 * 2. 上限（`maxSteps` / `maxTStates`）
 * 3. 命令を実行し、未実装・停止（`HALT`）を確認
 *
 * ブレークポイントを上限より先に見るので、上限ちょうどでブレークポイントに着いた場合も
 * `'breakpoint'` を返す。
 *
 * @throws 上限が 1 つも指定されていない、または上限の値が不正な場合
 *         （無限ループで戻ってこない呼び出しを作らないため、上限は必須）。
 */
export function runBatch(board: Board, limits: RunLimits): RunSummary {
  validateLimits(limits);
  const maxSteps = limits.maxSteps ?? Number.POSITIVE_INFINITY;
  const maxTStates = limits.maxTStates ?? Number.POSITIVE_INFINITY;
  const breakpoints =
    limits.breakpoints !== undefined && limits.breakpoints.size > 0
      ? limits.breakpoints
      : undefined;
  const ignoreBreakpointAtStart = limits.ignoreBreakpointAtStart === true;
  const cpu = board.cpu;

  let steps = 0;
  let tStates = 0;
  let last: StepResult | undefined;

  // 停止した CPU は、Phase 2 では reset() まで動かない。何も実行せずに返す。
  if (cpu.halted) {
    return { steps, tStates, stopReason: 'halted', last };
  }

  // このループは必ず終わる: 1 周ごとに return するか、steps が 1、tStates が 4 以上増え、
  // 上限のどちらかは有限（validateLimits で確認済み）。
  for (;;) {
    if (
      breakpoints !== undefined &&
      breakpoints.has(cpu.pc) &&
      !(steps === 0 && ignoreBreakpointAtStart)
    ) {
      return { steps, tStates, stopReason: 'breakpoint', last };
    }
    if (steps >= maxSteps || tStates >= maxTStates) {
      return { steps, tStates, stopReason: 'limit', last };
    }

    const result = board.step();
    last = result;
    if (result.status === 'unimplemented') {
      return { steps, tStates, stopReason: 'unimplemented', last };
    }
    steps++;
    tStates += result.tStates;
    if (result.halted) {
      return { steps, tStates, stopReason: 'halted', last };
    }
  }
}
