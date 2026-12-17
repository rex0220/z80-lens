// z80_history: 履歴の位置を動かす・探す・解説を読む。
//
// - back・forward: 記録の中だけ動く（端で止まる。動いた数を返す）
// - seek: 位置へ動く。latest: 最新へ動く
// - find: 条件に当たるステップを探し、その直後の位置へ動く（当たらなければ動かない）
// - explain: その位置へ着いたステップの結果と解説。位置は動かさない（中で、その位置へ動いて読み、元へ戻る）

import type { HistoryQuery } from '../../core';
import { explainStep } from '../../explain';
import { fail, succeed } from '../errors';
import type { ToolOutcome } from '../errors';
import { explanationJson, historyPositionJson, stepResultJson } from '../json';
import type { HistoryPositionJson, JsonValue, StepResultJson } from '../json';
import type { HistoryArgs, HistoryQueryInput } from '../schemas';
import type { Session } from '../session';

export type HistoryResultJson = HistoryPositionJson & {
  readonly action: HistoryArgs['action'];
  /**
   * 今の位置へ着いたステップの結果（履歴の記録から。最新の位置で未実装の命令に出会った後でも、その結果でなく
   * 記録のステップ）。位置 0 なら null。
   */
  readonly step: StepResultJson | null;
  /** back・forward で動いた数。 */
  readonly moved?: number;
  /** find で当たったか。 */
  readonly found?: boolean;
  /** explain の位置・結果・解説。 */
  readonly explained?: {
    readonly position: number;
    readonly result: StepResultJson;
    readonly explanation: JsonValue;
  };
};

export function historyQueryOf(input: HistoryQueryInput): HistoryQuery {
  return input.kind === 'memory'
    ? { kind: 'memory', access: input.access, start: input.start, end: input.end ?? input.start }
    : input;
}

function resultOf(session: Session, action: HistoryArgs['action'], extra: Partial<HistoryResultJson> = {}): HistoryResultJson {
  const { board } = session;
  const last = board.history.resultAt(board.history.position);
  return {
    action,
    ...historyPositionJson(board),
    step: last === undefined ? null : stepResultJson(last),
    ...extra,
  };
}

export function history(session: Session, args: HistoryArgs): Promise<ToolOutcome<HistoryResultJson>> {
  const noProgram = session.requireProgram();
  if (noProgram !== undefined) {
    return Promise.resolve(fail(noProgram));
  }
  const { board } = session;
  const { history: record } = board;
  const position = record.position;
  const length = record.length;
  const { action } = args;
  switch (action) {
    case 'back': {
      const moved = Math.min(args.count ?? 1, position);
      record.seek(position - moved);
      return Promise.resolve(succeed(resultOf(session, action, { moved })));
    }
    case 'forward': {
      const moved = Math.min(args.count ?? 1, length - position);
      record.seek(position + moved);
      return Promise.resolve(succeed(resultOf(session, action, { moved })));
    }
    case 'seek': {
      const target = args.position;
      if (target === undefined) {
        return Promise.resolve(fail({ kind: 'missing-argument', argument: 'position' }));
      }
      if (target > length) {
        return Promise.resolve(fail({ kind: 'history-range', position: target, length }));
      }
      record.seek(target);
      return Promise.resolve(succeed(resultOf(session, action)));
    }
    case 'latest':
      record.seek(length);
      return Promise.resolve(succeed(resultOf(session, action)));
    case 'find': {
      if (args.query === undefined) {
        return Promise.resolve(fail({ kind: 'missing-argument', argument: 'query' }));
      }
      const found = record.find(historyQueryOf(args.query), args.direction ?? 'backward');
      if (found !== undefined) {
        record.seek(found);
      }
      return Promise.resolve(succeed(resultOf(session, action, { found: found !== undefined })));
    }
    case 'explain': {
      const target = args.position ?? position;
      if (target < 1 || target > length) {
        return Promise.resolve(fail({ kind: 'history-range', position: target, length }));
      }
      // 結果は記録から読む（最新の位置で未実装の命令に出会った後も、その位置へ着いた記録のステップ）。
      // 実行後の状態は、その位置へ動いて読む（今の位置なら動かない）。
      const result = record.resultAt(target);
      let after = board.cpu.getState();
      if (target !== position) {
        record.seek(target);
        after = board.cpu.getState();
        record.seek(position);
      }
      if (result === undefined) {
        throw new Error(`No step reached history position ${target}`);
      }
      const explained = {
        position: target,
        result: stepResultJson(result),
        explanation: explanationJson(explainStep(result, after)),
      };
      return Promise.resolve(succeed(resultOf(session, action, { explained })));
    }
  }
}
