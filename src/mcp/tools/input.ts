// z80_input: DIP スイッチ → キー → UART の文字 → Break の順に入れる。履歴の最新の位置だけ。

import { fail, succeed } from '../errors';
import type { ToolOutcome } from '../errors';
import type { InputArgs } from '../schemas';
import type { Session } from '../session';
import { checkUartRoom, uartBytesOf } from '../uart-text';

export type InputResultJson = {
  /** 置いた DIP スイッチの値。置かなかったら null。 */
  readonly dipSwitch: number | null;
  /** 置いたキーの値（押されているキーのビットが 1）。置かなかったら null。 */
  readonly keys: number | null;
  /** 受信の FIFO に入れた文字のバイト数（Break の 0x03 は数えない）。 */
  readonly uartBytes: number;
  readonly sendBreak: boolean;
  /** 入れた後の、受信の FIFO のバイト数。 */
  readonly rxCount: number;
};

export function input(session: Session, args: InputArgs): Promise<ToolOutcome<InputResultJson>> {
  const sendBreak = args.sendBreak === true;
  if (args.uartText === undefined && !sendBreak && args.dipSwitch === undefined && args.keys === undefined) {
    return Promise.resolve(fail({ kind: 'missing-argument', argument: 'uartText, sendBreak, dipSwitch or keys' }));
  }
  const noProgram = session.requireProgram();
  if (noProgram !== undefined) {
    return Promise.resolve(fail(noProgram));
  }
  const past = session.requireLatest();
  if (past !== undefined) {
    return Promise.resolve(fail(past));
  }
  const bytes = uartBytesOf(args.uartText ?? '');
  if (!Array.isArray(bytes)) {
    return Promise.resolve(fail(bytes));
  }
  const { board } = session;
  const overflow = checkUartRoom(board, bytes.length + (sendBreak ? 1 : 0));
  if (overflow !== undefined) {
    return Promise.resolve(fail(overflow));
  }

  // ここから先はボードを変える（検査はすべて済んだ）。
  if (args.dipSwitch !== undefined) {
    board.dip.setValue(args.dipSwitch);
  }
  if (args.keys !== undefined) {
    board.keys.setValue(args.keys);
  }
  if (bytes.length > 0) {
    board.uart.receive(bytes);
  }
  if (sendBreak) {
    board.uart.sendBreak();
  }
  return Promise.resolve(
    succeed({
      dipSwitch: args.dipSwitch ?? null,
      keys: args.keys ?? null,
      uartBytes: bytes.length,
      sendBreak,
      rxCount: board.uart.getState().rxCount,
    }),
  );
}
