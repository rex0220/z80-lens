// 命令以外のステップ: 割り込みの受け付け、停止中の 1 サイクル（docs/architecture.md S2b-4）。
// 未実装の並びは何も変えないので、ここでは扱わない（explain.ts が空の説明を返す）。

import { CONTROL } from './explainer';
import type { Explainer } from './explainer';
import type { InterruptExplanation } from './types';

/**
 * 割り込みの受け付け（INT の IM 0・1・2 と NMI）。戻り先（`step.pc`）をスタックへ積み、割り込みの処理の先頭へ飛ぶ。
 *
 * データバスの値（`busValue`）: IM 2 は、表の番地の下位バイト（読み出しの記録から）。IM 0 は、実行した `RST` の命令の
 * バイト（この CPU は `RST` だけを受け付け、ほかの値は `RST 38H` として扱うので、飛び先から決まる）。
 */
export function explainInterrupt(x: Explainer): InterruptExplanation {
  const { step, before, after } = x;
  const interrupt = step.interrupt;
  if (interrupt === undefined) {
    throw new Error('The interrupt step has no interrupt kind');
  }
  const mode = interrupt === 'INT' ? before.IM : undefined;
  const target = after.PC & 0xFFFF;
  const source = { kind: 'interrupt', interrupt } as const;

  let busValue: number | undefined;
  if (mode === 2) {
    const vectorRead = step.memoryReads.find((entry) => entry.kind === 'data');
    if (vectorRead === undefined) {
      throw new Error('The IM 2 interrupt step has no vector read');
    }
    busValue = vectorRead.address & 0xFF;
  } else if (mode === 0) {
    busValue = 0xC7 | (target & 0x38);
  }
  if (busValue !== undefined) {
    x.flow(source, CONTROL, busValue, 8, 'vector');
  }

  const pcRead = x.readRegister('PC');
  const stackWrite = x.writePlace(x.stackPlace(before.SP - 2), 16);
  x.writeRegister('SP');
  x.transfer(pcRead, stackWrite, 'stack');

  if (mode === 2 && busValue !== undefined) {
    const tableAddress = ((before.I << 8) | busValue) & 0xFFFF;
    const vector = x.readPlace(
      x.memoryPlace(tableAddress, { kind: 'interrupt-table', i: before.I, busValue }),
      16,
    );
    const pc = x.writeRegister('PC');
    x.transfer(vector, pc, 'vector');
  } else {
    const pc = x.writeRegister('PC');
    x.flow(CONTROL, pc.place, target, 16, 'jump');
  }

  x.writeCpuState('IFF1');
  if (interrupt === 'INT') {
    x.writeCpuState('IFF2');
  }
  if (before.halted) {
    x.writeCpuState('halted');
  }
  return {
    interrupt,
    mode,
    returnAddress: step.pc & 0xFFFF,
    target,
    busValue,
    wasHalted: before.halted,
  };
}

/** 停止中の 1 サイクル: `HALT` で止まっていて、割り込みか Reset を待っている。`R` だけが 1 進む。 */
export function explainHaltCycle(x: Explainer): void {
  x.writeRegister('R');
}
