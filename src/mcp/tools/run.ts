// z80_run: DIP スイッチを置き、UART に送ってから、`runBatch` で走らせる。
//
// 始めの番地のブレークポイントでは止まらない（UI の Run と同じ）。`RUN_CHUNK_STEPS` ごとに区切り、区切りごとに
// UART の出力を引き取り（送信のバッファが上書きされないように）、呼び出しの取り消しを見る（取り消されたら、
// 区切りで止める。止まった理由は `'limit'`）。ブレークポイントと Watchpoint は、この呼び出しの中だけで使う。

import { setImmediate as nextTurn } from 'node:timers/promises';
import { WatchSet, runBatch } from '../../core';
import type { StepResult, StopReason, WatchHit, WatchTarget } from '../../core';
import { fail, succeed } from '../errors';
import type { ToolOutcome } from '../errors';
import { boardSummaryJson, stepResultJson, watchHitJson } from '../json';
import type { BoardSummaryJson, StepResultJson, WatchHitJson } from '../json';
import { RUN_CHUNK_STEPS } from '../limits';
import type { RunArgs, WatchTargetInput } from '../schemas';
import type { Session } from '../session';
import { UartOutputCollector, checkUartRoom, uartBytesOf } from '../uart-text';
import type { UartOutputJson } from '../uart-text';
import type { ToolContext } from './context';

export type RunToolResultJson = {
  readonly steps: number;
  readonly tStates: number;
  readonly stopReason: StopReason;
  /**
   * 最後に進めたステップの結果。1 つも進めなかったら null（ただし、初めの命令が未実装なら、その未実装の結果。
   * `runBatch` と同じ）。
   */
  readonly last: StepResultJson | null;
  /** `stopReason` が `'watchpoint'` のときの、当たったもの。ほかでは null。 */
  readonly watch: WatchHitJson | null;
  readonly uart: UartOutputJson;
  readonly board: BoardSummaryJson;
};

export function watchTargetOf(input: WatchTargetInput): WatchTarget {
  return input.kind === 'memory'
    ? { kind: 'memory', access: input.access, start: input.start, end: input.end ?? input.start }
    : input;
}

/** 呼び出しが取り消されたか（走っている間に変わるので、呼ぶたびに読む）。 */
function isCancelled(context: ToolContext): boolean {
  return context.signal?.aborted === true;
}

export async function run(session: Session, args: RunArgs, context: ToolContext = {}): Promise<ToolOutcome<RunToolResultJson>> {
  const noProgram = session.requireProgram();
  if (noProgram !== undefined) {
    return fail(noProgram);
  }
  const { board } = session;
  let input: number[] = [];
  if (args.uartInput !== undefined || args.dipSwitch !== undefined) {
    const past = session.requireLatest();
    if (past !== undefined) {
      return fail(past);
    }
  }
  if (args.uartInput !== undefined) {
    const bytes = uartBytesOf(args.uartInput);
    if (!Array.isArray(bytes)) {
      return fail(bytes);
    }
    const overflow = checkUartRoom(board, bytes.length);
    if (overflow !== undefined) {
      return fail(overflow);
    }
    input = bytes;
  }
  const breakpoints = new Set(args.breakpoints ?? []);
  const watchpoints = new WatchSet((args.watchpoints ?? []).map(watchTargetOf));
  // 始める前に取り消されていたら、ボードを変えずに返す（サーバーは、始める前に取り消された呼び出しを呼ばない）。
  if (isCancelled(context)) {
    return succeed({
      steps: 0,
      tStates: 0,
      stopReason: 'limit',
      last: null,
      watch: null,
      uart: new UartOutputCollector().result(),
      board: boardSummaryJson(board),
    });
  }

  // ここから先はボードを変える（検査はすべて済んだ）。
  if (args.dipSwitch !== undefined) {
    board.dip.setValue(args.dipSwitch);
  }
  if (input.length > 0) {
    board.uart.receive(input);
  }

  const output = new UartOutputCollector();
  output.drain(board);
  let steps = 0;
  let tStates = 0;
  let last: StepResult | undefined;
  let watch: WatchHit | undefined;
  let stopReason: StopReason;
  for (;;) {
    const summary = runBatch(board, {
      maxSteps: Math.min(RUN_CHUNK_STEPS, args.maxSteps - steps),
      breakpoints,
      ignoreBreakpointAtStart: steps === 0,
      watchpoints,
    });
    steps += summary.steps;
    tStates += summary.tStates;
    last = summary.last ?? last;
    watch = summary.watch;
    stopReason = summary.stopReason;
    output.drain(board);
    if (stopReason !== 'limit' || steps >= args.maxSteps) {
      break;
    }
    // 取り消しの知らせを受け取れるように、区切りごとに手を離す。
    await nextTurn();
    if (isCancelled(context)) {
      break;
    }
  }
  return succeed({
    steps,
    tStates,
    stopReason,
    last: last === undefined ? null : stepResultJson(last),
    watch: watch === undefined ? null : watchHitJson(watch),
    uart: output.result(),
    board: boardSummaryJson(board),
  });
}
