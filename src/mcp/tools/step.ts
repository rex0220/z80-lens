// z80_step: 1 ステップずつ進め、ステップごとの結果と解説を返す。
//
// 最新の位置で、HALT で止まっていて受け付けられる割り込みが無ければ、進めずに止める（`runBatch` と同じ判定。
// 履歴の過去の位置では、停止中の記録もなぞって進む）。未実装の命令でも止まる（その結果も返す）。

import { explainStep } from '../../explain';
import { fail, succeed } from '../errors';
import type { ToolOutcome } from '../errors';
import { boardSummaryJson, explanationJson, stepResultJson } from '../json';
import type { BoardSummaryJson, JsonValue, StepResultJson } from '../json';
import type { StepArgs } from '../schemas';
import type { Session } from '../session';
import { UartOutputCollector } from '../uart-text';
import type { UartOutputJson } from '../uart-text';

export type StepEntryJson = {
  readonly result: StepResultJson;
  readonly explanation: JsonValue;
};

export type StepToolResultJson = {
  readonly steps: readonly StepEntryJson[];
  readonly stopReason: 'count' | 'halted' | 'waiting' | 'unimplemented';
  readonly uart: UartOutputJson;
  readonly board: BoardSummaryJson;
};

export function step(session: Session, args: StepArgs): Promise<ToolOutcome<StepToolResultJson>> {
  const noProgram = session.requireProgram();
  if (noProgram !== undefined) {
    return Promise.resolve(fail(noProgram));
  }
  const { board } = session;
  const { cpu } = board;
  const output = new UartOutputCollector();
  output.drain(board);
  const steps: StepEntryJson[] = [];
  let stopReason: StepToolResultJson['stopReason'] = 'count';
  for (let index = 0; index < args.count; index++) {
    if (cpu.halted && !cpu.interruptPending && board.history.isAtLatest) {
      stopReason = cpu.iff1 ? 'waiting' : 'halted';
      break;
    }
    const result = board.step();
    steps.push({
      result: stepResultJson(result),
      explanation: explanationJson(explainStep(result, cpu.getState())),
    });
    if (result.status === 'unimplemented') {
      stopReason = 'unimplemented';
      break;
    }
  }
  output.drain(board);
  return Promise.resolve(succeed({ steps, stopReason, uart: output.result(), board: boardSummaryJson(board) }));
}
