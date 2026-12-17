// z80_get_state: ボードの今の状態を読む（何も変えない）。プログラムを載せる前にも使える。

import { MEMORY_SIZE } from '../../core';
import type { UartState } from '../../core';
import { fail, succeed } from '../errors';
import type { ToolOutcome } from '../errors';
import { cpuStateJson, flagsJson, hexOf, historyPositionJson } from '../json';
import type { CpuStateJson, FlagsJson, HistoryPositionJson } from '../json';
import type { GetStateArgs } from '../schemas';
import type { LoadedProgramJson, Session } from '../session';

export type GetStateResultJson = {
  readonly registers: CpuStateJson;
  readonly flags: FlagsJson;
  readonly interrupts: {
    /** UART が INT を求めているか。 */
    readonly intRequested: boolean;
    /** 次のステップで割り込みを受け付けるか。 */
    readonly pending: boolean;
  };
  readonly devices: {
    readonly leds: number;
    readonly dipSwitch: number;
    /** 押されているキー（ポート 0x20 の値）。 */
    readonly keys: number;
    /** 添字 0 が左端の桁。 */
    readonly sevenSegment: readonly number[];
    readonly uart: UartState;
  };
  readonly history: HistoryPositionJson & { readonly capacity: number };
  readonly totals: { readonly steps: number; readonly tStates: number };
  /** 載せたプログラム。載せる前は null。 */
  readonly program: LoadedProgramJson | null;
  /** 読んだメモリ。`memory` を省いたら null。 */
  readonly memory: { readonly start: number; readonly length: number; readonly hex: string } | null;
};

export function getState(session: Session, args: GetStateArgs): Promise<ToolOutcome<GetStateResultJson>> {
  const range = args.memory;
  if (range !== undefined && range.start + range.length > MEMORY_SIZE) {
    return Promise.resolve(fail({ kind: 'memory-range', start: range.start, length: range.length }));
  }
  const { board } = session;
  const { cpu } = board;
  const state = cpu.getState();
  let memory: GetStateResultJson['memory'] = null;
  if (range !== undefined) {
    const bytes = Array.from({ length: range.length }, (_, offset) => board.memory.peek(range.start + offset));
    memory = { start: range.start, length: range.length, hex: hexOf(bytes) };
  }
  return Promise.resolve(
    succeed({
      registers: cpuStateJson(state),
      flags: flagsJson(state.F),
      interrupts: { intRequested: board.uart.interruptRequested, pending: cpu.interruptPending },
      devices: {
        leds: board.leds.value,
        dipSwitch: board.dip.value,
        keys: board.keys.value,
        sevenSegment: [...board.sevenSegment.getState().digits],
        uart: { ...board.uart.getState() },
      },
      history: { ...historyPositionJson(board), capacity: board.history.capacity },
      totals: { steps: board.totalSteps, tStates: board.totalTStates },
      program: session.program ?? null,
      memory,
    }),
  );
}
