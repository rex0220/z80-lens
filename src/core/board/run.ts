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
 * - `'halted'`: `HALT` で停止していて、割り込みでは起きない（`IFF1` が 0）。`reset()` まで動かない
 * - `'waiting'`: `HALT` で停止していて、割り込みを待っている（`IFF1` が 1 で、まだ来ていない）。
 *   何も進めずに戻る。割り込みが来た後で呼べば、受け付けて続きを実行する
 * - `'unimplemented'`: 未実装のオペコードに出会った（状態は変わっていない）
 */
export type StopReason = 'limit' | 'breakpoint' | 'halted' | 'waiting' | 'unimplemented';

/** 停止（`HALT`）していて、受け付けられる割り込みも来ていない CPU の、止まった理由。 */
function haltReason(cpu: Board['cpu']): 'halted' | 'waiting' {
  return cpu.iff1 ? 'waiting' : 'halted';
}

export interface RunSummary {
  /** 実行した命令数。 */
  readonly steps: number;
  /** 消費した T ステート数の合計。 */
  readonly tStates: number;
  readonly stopReason: StopReason;
  /**
   * 最後に進めた命令の結果（UI のハイライト用）。1 命令も進めなかった場合は undefined。
   * `stopReason` が `'unimplemented'` なら、未実装のオペコードを示す結果が入る。
   *
   * 結果のオブジェクトは命令ごとには作らず、戻るときに 1 度だけ作る。
   */
  readonly last: StepResult | undefined;
}

function validateLimits(maxSteps: number | undefined, maxTStates: number | undefined): void {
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
 * 3. 命令を実行し（割り込みが来ていれば、受け付ける。これも 1 命令に数える）、未実装・停止
 *    （`HALT`）を確認
 *
 * 停止（`HALT`）した CPU は、受け付けられる割り込みが来ていれば、受け付けて続ける。
 * 来ていなければ、何も進めずに戻る（`'waiting'` / `'halted'`）。待っているあいだ、命令数も
 * T ステートも `R` も進めず、履歴にも記録しない（実機は 4 T ずつ進むが、再現しない。
 * `Board.step()` は、停止中の 1 サイクルを進める）。
 *
 * ブレークポイントを上限より先に見るので、上限ちょうどでブレークポイントに着いた場合も
 * `'breakpoint'` を返す。
 *
 * 履歴の過去の位置から呼んだ場合は、記録を当てながら同じ確認をして進み、最新の位置に着いたら
 * そのまま実行を続ける（`Board.advance()`）。確認に使う `PC` と停止状態は、その位置のもの。
 *
 * @throws 上限が 1 つも指定されていない、または上限の値が不正な場合
 *         （無限ループで戻ってこない呼び出しを作らないため、上限は必須）。
 */
export function runBatch(board: Board, limits: RunLimits): RunSummary {
  // 上限は 1 度だけ読み、検査した値をそのまま使う（読むたびに値の変わるオブジェクトを渡されても、
  // 検査していない値では進めない）。
  const givenMaxSteps = limits.maxSteps;
  const givenMaxTStates = limits.maxTStates;
  validateLimits(givenMaxSteps, givenMaxTStates);
  const maxSteps = givenMaxSteps ?? Number.POSITIVE_INFINITY;
  const maxTStates = givenMaxTStates ?? Number.POSITIVE_INFINITY;
  const breakpoints =
    limits.breakpoints !== undefined && limits.breakpoints.size > 0
      ? limits.breakpoints
      : undefined;
  const ignoreBreakpointAtStart = limits.ignoreBreakpointAtStart === true;
  const cpu = board.cpu;

  let steps = 0;
  let tStates = 0;

  // 停止した CPU は、割り込みが来ていなければ動かない。何も実行せずに返す。
  if (cpu.halted && !cpu.interruptPending) {
    return { steps, tStates, stopReason: haltReason(cpu), last: undefined };
  }

  // このループは必ず終わる: 1 周ごとに return するか、steps が 1、tStates が 4 以上増え、
  // 上限のどちらかは有限（validateLimits で確認済み）。
  for (;;) {
    if (
      breakpoints !== undefined &&
      breakpoints.has(cpu.pc) &&
      !(steps === 0 && ignoreBreakpointAtStart)
    ) {
      return { steps, tStates, stopReason: 'breakpoint', last: lastOf(board, steps) };
    }
    if (steps >= maxSteps || tStates >= maxTStates) {
      return { steps, tStates, stopReason: 'limit', last: lastOf(board, steps) };
    }

    const consumed = board.advance();
    if (consumed === 0) {
      // 未実装のオペコード。何も進めていなくても、そのオペコードを示す結果を返す。
      return { steps, tStates, stopReason: 'unimplemented', last: board.lastStep };
    }
    steps++;
    tStates += consumed;
    if (cpu.halted && !cpu.interruptPending) {
      return { steps, tStates, stopReason: haltReason(cpu), last: board.lastStep };
    }
  }
}

/** この呼び出しで 1 命令でも進めていれば、最後の命令の結果。 */
function lastOf(board: Board, steps: number): StepResult | undefined {
  return steps > 0 ? board.lastStep : undefined;
}
