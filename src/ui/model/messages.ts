// 画面に出す文の組み立て。React にも DOM にも依存しない。

import { disassemble } from '../../assembler';
import type { PeekFunction } from '../../assembler';
import { formatCount, formatRate, hex16, hex8 } from './format';
import type { MeasuredSpeed } from './run-scheduler';
import type { StopNotice } from './workbench';

/** 実行の状態を 1 文で表す。 */
export function describeRunState(running: boolean, stop: StopNotice | undefined): string {
  if (running) {
    return '実行中';
  }
  if (stop === undefined) {
    return '停止中';
  }
  const address = `0x${hex16(stop.address)}`;
  switch (stop.cause) {
    case 'paused':
      return `Pause で停止（PC = ${address}）`;
    case 'breakpoint':
      return `ブレークポイントで停止（${address}）`;
    case 'halted':
      return 'HALT で停止（Reset で最初から実行できます）';
    case 'unimplemented': {
      const opcode = stop.opcode === undefined ? '' : ` 0x${hex8(stop.opcode)} `;
      return `未実装の命令${opcode}で停止（${address}）`;
    }
  }
}

/** 実測の速度。単位が 2 種類あるので、両方を単位つきで出す。 */
export function describeMeasuredSpeed(measured: MeasuredSpeed | undefined): string {
  if (measured === undefined) {
    return '-';
  }
  const instructions = formatRate(measured.instructionsPerSecond);
  const tStates = formatRate(measured.tStatesPerSecond);
  return `${instructions} inst/s・${tStates} T-states/s`;
}

/** 累計の命令数と T ステート数。 */
export function describeTotals(totalSteps: number, totalTStates: number): string {
  return `${formatCount(totalSteps)} 命令・${formatCount(totalTStates)} T ステート`;
}

/**
 * 次に実行する命令（`PC` の位置）を 1 行で表す。
 * 例: `0003  D3 10     OUT (0x10),A`
 */
export function describeNextInstruction(peek: PeekFunction, pc: number): string {
  const line = disassemble(peek, pc);
  const bytes = line.bytes.map(hex8).join(' ');
  return `${hex16(line.address)}  ${bytes.padEnd(8)}  ${line.text}`;
}
