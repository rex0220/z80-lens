// MCP のサーバーのセッション（docs/architecture.md S2c2-5 (a)・(d)）。
//
// 1 プロセスにボード 1 つ（要件）。履歴はいつも記録する（10,000 件）。ツールの関数は、ここを受けて動く。

import { createAsm80Adapter } from '../assembler';
import type { AssemblerAdapter } from '../assembler';
import { Board } from '../core';
import type { ToolError } from './errors';

export type ProgramFormat = 'assembly' | 'intel-hex';

/** 載せたプログラムの情報。 */
export type LoadedProgramJson = {
  readonly format: ProgramFormat;
  readonly entry: number;
  readonly segments: readonly { readonly address: number; readonly length: number }[];
  readonly byteCount: number;
};

export class Session {
  readonly board = new Board();
  readonly assembler: AssemblerAdapter = createAsm80Adapter();
  /** 載せたプログラム。載せる前は undefined。 */
  program: LoadedProgramJson | undefined = undefined;

  /** 載せたものが要るツールの前に呼ぶ。載せる前なら `no-program`。 */
  requireProgram(): ToolError | undefined {
    return this.program === undefined ? { kind: 'no-program' } : undefined;
  }

  /** 履歴の過去の位置なら `past-position`（UART の入力・Break・DIP スイッチ・キーの前に呼ぶ）。 */
  requireLatest(): ToolError | undefined {
    const { history } = this.board;
    return history.isAtLatest
      ? undefined
      : { kind: 'past-position', position: history.position, length: history.length };
  }

  /** 履歴の過去の位置なら、最新へ戻す（読み込みと Reset の前。UI と同じ）。 */
  seekLatest(): void {
    const { history } = this.board;
    if (!history.isAtLatest) {
      history.seek(history.length);
    }
  }
}
