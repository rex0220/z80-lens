// 画面に出す文の組み立て。React にも DOM にも依存しない。
// 文そのものは、画面の言語の辞書（src/ui/i18n/）から受け取る（docs/architecture.md S1-3 (b)）。

import { disassemble } from '../../assembler';
import type { CpuState, StepResult } from '../../core';
import type { Messages } from '../i18n';
import { formatCount, formatRate, hex16, hex8 } from './format';
import type { MeasuredSpeed } from './run-scheduler';
import type { StopNotice, WatchStop } from './workbench';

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
      return stop.watch === undefined ? t.watchpoint(address) : describeWatchStop(stop.watch, t);
    case 'halted':
      return t.halted;
    case 'unimplemented':
      // プレフィックスつきの並びは、CPU が見たバイトをすべて出す（`0xED 0x00`）。
      return stop.bytes === undefined || stop.bytes.length === 0
        ? t.unimplemented(address)
        : t.unimplementedBytes(stop.bytes.map((byte) => `0x${hex8(byte)}`).join(' '), address);
    case 'failed':
      return t.failed;
  }
}

/**
 * Watchpoint で止まった理由（docs/architecture.md S2a-5 (c)）。
 *
 * 何をしたか（番地・ポートと値）と、それをしたもの（命令の番地と文、または割り込みの受け付け）を出す。
 * 命令の文は、記録したバイト列から逆アセンブルする（メモリは、その後で書き換わっていることがある）。
 */
export function describeWatchStop(watch: WatchStop, t: Messages['runState']): string {
  const { hit } = watch;
  const value = `0x${hex8(hit.value ?? 0)}`;
  let detail: string;
  switch (hit.access) {
    case 'INT':
    case 'NMI':
      return t.watchAccepted(hit.access, `0x${hex16(watch.pc)}`);
    case 'read':
      detail = t.watchRead(value, `0x${hex16(hit.address ?? 0)}`);
      break;
    case 'write':
      detail = t.watchWrite(value, `0x${hex16(hit.address ?? 0)}`);
      break;
    case 'in':
      detail = t.watchIn(value, `0x${hex8(hit.address ?? 0)}`);
      break;
    case 'out':
      detail = t.watchOut(value, `0x${hex8(hit.address ?? 0)}`);
      break;
  }
  const source =
    watch.interrupt === undefined
      ? t.watchInstruction(`0x${hex16(watch.pc)}`, instructionText(watch.pc, watch.bytes))
      : t.watchInterrupt(watch.interrupt);
  return hit.writeStatus === undefined || hit.writeStatus === 'written'
    ? t.watchStop(detail, source)
    : t.watchStopNotWritten(detail, t.watchNotWritten[hit.writeStatus], source);
}

/** 記録したバイト列の命令の文（`LD (HL),A`）。 */
function instructionText(address: number, bytes: readonly number[]): string {
  return disassemble((at) => bytes[(at - address) & 0xFFFF] ?? 0x00, address).text;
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
