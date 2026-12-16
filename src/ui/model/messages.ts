// 画面に出す文の組み立て。React にも DOM にも依存しない。
// 文そのものは、画面の言語の辞書（src/ui/i18n/）から受け取る（docs/architecture.md S1-3 (b)）。

import type { CpuState, StepResult } from '../../core';
import type { Messages } from '../i18n';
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
export function describeRunState(source: RunStateSource, t: Messages['runState']): string {
  const { running, stop, cpu, lastStep } = source;
  if (running) {
    // 連続実行は、HALT で割り込みを待っているあいだも続く（何も進めずに、フレームごとに見に行く）。
    return cpu.halted ? t.runningHalted : t.running;
  }
  if (stop === undefined) {
    if (lastStep?.status === 'interrupt') {
      return lastStep.interrupt === 'NMI' ? t.acceptedNmi : t.acceptedInt(String(cpu.IM));
    }
    return cpu.halted ? t.waitingHalt : t.stopped;
  }
  const address = `0x${hex16(stop.address)}`;
  switch (stop.cause) {
    case 'paused':
      return cpu.halted ? t.pausedHalted(address) : t.paused(address);
    case 'breakpoint':
      return t.breakpoint(address);
    case 'watchpoint':
      return t.watchpoint(address);
    case 'halted':
      return t.halted;
    case 'unimplemented':
      // プレフィックスつきの並びは、CPU が見たバイトをすべて出す（`0xED 0x00`）。
      return stop.bytes === undefined || stop.bytes.length === 0
        ? t.unimplemented(address)
        : t.unimplementedBytes(stop.bytes.map((byte) => `0x${hex8(byte)}`).join(' '), address);
  }
}

/** 実測の速度。単位が 2 種類あるので、両方を単位つきで出す。 */
export function describeMeasuredSpeed(
  measured: MeasuredSpeed | undefined,
  t: Messages['runInfo'],
): string {
  if (measured === undefined) {
    return '-';
  }
  return t.measuredSpeed(formatRate(measured.instructionsPerSecond), formatRate(measured.tStatesPerSecond));
}

/** 累計の命令数と T ステート数。 */
export function describeTotals(totalSteps: number, totalTStates: number, t: Messages['runInfo']): string {
  return t.totals(formatCount(totalSteps), formatCount(totalTStates));
}

/** 今の状態へ着いたステップの種類で選ぶ、2 つの言い方（辞書の `lastStep`・`registerChanges`）。 */
export interface LastStepPhrases {
  readonly instruction: string;
  readonly interrupt: string;
}

/**
 * 「直前の〜」と呼ぶ言い方を、今の状態へ着いたステップの種類で選ぶ。
 * 割り込みの受け付けは命令ではないので、呼び分ける（停止中の 1 サイクルは、今までどおり「命令」）。
 */
export function describeLastStep(
  lastStep: Pick<StepResult, 'status'> | undefined,
  phrases: LastStepPhrases,
): string {
  return lastStep?.status === 'interrupt' ? phrases.interrupt : phrases.instruction;
}
