// 画面に出す文の組み立て。React にも DOM にも依存しない。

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
      // プレフィックスつきの並びは、CPU が見たバイトをすべて出す（`0xED 0x00`）。
      const bytes =
        stop.bytes === undefined || stop.bytes.length === 0
          ? ''
          : ` ${stop.bytes.map((byte) => `0x${hex8(byte)}`).join(' ')} `;
      return `未実装の命令${bytes}で停止（${address}）`;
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
