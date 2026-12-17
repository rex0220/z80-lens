// z80_reset: 最新へ戻してから `Board.reset()`（メモリと DIP スイッチは残り、履歴は消える）。

import { fail, succeed } from '../errors';
import type { ToolOutcome } from '../errors';
import { boardSummaryJson } from '../json';
import type { BoardSummaryJson } from '../json';
import type { Session } from '../session';

export function reset(session: Session): Promise<ToolOutcome<BoardSummaryJson>> {
  const noProgram = session.requireProgram();
  if (noProgram !== undefined) {
    return Promise.resolve(fail(noProgram));
  }
  session.seekLatest();
  session.board.reset();
  return Promise.resolve(succeed(boardSummaryJson(session.board)));
}
