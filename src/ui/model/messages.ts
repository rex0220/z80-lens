// 画面に出す文の組み立て。React にも DOM にも依存しない。

import type { CpuState, StepResult } from '../../core';
import { formatCount, formatRate, hex16, hex8 } from './format';
import type { MeasuredSpeed } from './run-scheduler';
import type { StopNotice } from './workbench';

/** 実行の状態の文を作るのに使う、スナップショットの一部。 */
export interface RunStateSource {
  readonly running: boolean;
  readonly stop: StopNotice | undefined;
  readonly cpu: Pick<CpuState, 'halted' | 'IM'>;
  /** 今の状態へ着いたステップの結果。 */
  readonly lastStep: Pick<StepResult, 'status' | 'interrupt'> | undefined;
}

/**
 * 実行の状態を 1 文で表す。
 *
 * 止まった理由（`stop`）があれば、それを出す。無ければ、今の状態へ着いたステップが割り込みの
 * 受け付けなら、その種類を出す。`HALT` で停止していて止まった理由が無いのは、割り込みを
 * 待っている（割り込みで起きられる）とき。
 */
export function describeRunState(source: RunStateSource): string {
  const { running, stop, cpu, lastStep } = source;
  if (running) {
    // 連続実行は、HALT で割り込みを待っているあいだも続く（何も進めずに、フレームごとに見に行く）。
    return cpu.halted ? '実行中・割り込み待ち（HALT）' : '実行中';
  }
  if (stop === undefined) {
    if (lastStep?.status === 'interrupt') {
      return lastStep.interrupt === 'NMI'
        ? '割り込みを受け付けた（NMI）'
        : `割り込みを受け付けた（INT、IM ${cpu.IM}）`;
    }
    return cpu.halted ? '割り込み待ち（HALT。Run で待ち続け、届いたら処理へ進みます）' : '停止中';
  }
  const address = `0x${hex16(stop.address)}`;
  switch (stop.cause) {
    case 'paused':
      return cpu.halted
        ? `Pause で停止（PC = ${address}。HALT で割り込み待ち）`
        : `Pause で停止（PC = ${address}）`;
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

/**
 * 「直前の〜」と呼ぶときの、今の状態へ着いたステップの名前。
 * 割り込みの受け付けは命令ではないので、呼び分ける（停止中の 1 サイクルは、今までどおり「命令」）。
 */
export function describeLastStepNoun(lastStep: Pick<StepResult, 'status'> | undefined): string {
  return lastStep?.status === 'interrupt' ? '直前の割り込みの受け付け' : '直前の命令';
}
