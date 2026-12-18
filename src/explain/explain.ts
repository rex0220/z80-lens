// 入口: 今の状態へ着いたステップを説明する（docs/architecture.md S2b-3 (a)）。

import { disassemble } from '../assembler';
import { decodeInstruction } from '../core';
import type { BoardMode, CpuState, StepResult } from '../core';
import { explainAccumulator, explainAlu8, explainAlu16, explainIncDec8, explainIncDec16 } from './arithmetic';
import { bdosCallOf } from './bdos';
import { explainBlock } from './block';
import { explainCallReturn, explainDjnz, explainJump } from './branch';
import { Explainer, hex } from './explainer';
import { explainControl, explainIo } from './io-control';
import { parseMnemonic } from './mnemonic';
import type { ParsedMnemonic } from './mnemonic';
import { explainHaltCycle, explainInterrupt } from './other-steps';
import {
  explainBitChange,
  explainBitTest,
  explainRotateA,
  explainRotateDigit,
  explainRotateShift,
} from './rotate-bit';
import { stateBefore } from './state';
import { explainExchange, explainLoad8, explainLoad16, explainLoadSpecial, explainStack } from './transfer';
import type { InstructionGroup, StepExplanation } from './types';

type GroupExplainer = (x: Explainer) => void;

const GROUP_EXPLAINERS: Readonly<Record<InstructionGroup, GroupExplainer>> = {
  load8: explainLoad8,
  load16: explainLoad16,
  'load-special': explainLoadSpecial,
  stack: explainStack,
  exchange: explainExchange,
  alu8: explainAlu8,
  incdec8: explainIncDec8,
  alu16: explainAlu16,
  incdec16: explainIncDec16,
  accumulator: explainAccumulator,
  'rotate-a': explainRotateA,
  'rotate-shift': explainRotateShift,
  'rotate-digit': explainRotateDigit,
  'bit-test': explainBitTest,
  'bit-change': explainBitChange,
  jump: explainJump,
  djnz: explainDjnz,
  'call-return': explainCallReturn,
  io: explainIo,
  block: explainBlock,
  control: explainControl,
};

/** 分けたニーモニック（表の形は 798 なので、すべて覚えておく）。 */
const parsedMnemonics = new Map<string, ParsedMnemonic>();

function parsed(mnemonic: string): ParsedMnemonic {
  let result = parsedMnemonics.get(mnemonic);
  if (result === undefined) {
    result = parseMnemonic(mnemonic);
    parsedMnemonics.set(mnemonic, result);
  }
  return result;
}

/**
 * 今の状態へ着いたステップを説明する。言語によらないデータを返す。
 *
 * 純粋な関数で、呼ぶたびに新しいオブジェクトを返す。
 *
 * @param step 説明するステップ（スナップショットの `lastStep`）。
 * @param after `step` の直後の状態（スナップショットの `cpu`）。
 * @param mode ボードのモード（`board.mode`）。番地の領域（ROM・RAM）とポートの機器を、このモードの
 *             割り当てで答える。CP/M モードでは、`CALL 0x0005` を BDOS の呼び出しとして見分ける
 *             （`instruction.bdos`）。既定は標準モード。
 * @throws `step` と `after` が組でない場合（記録に無い読み書きを意味の表が求めたとき）。
 */
export function explainStep(
  step: StepResult,
  after: Readonly<CpuState>,
  mode: BoardMode = 'standard',
): StepExplanation {
  const before = stateBefore(step, after);
  const base = {
    address: step.pc & 0xFFFF,
    bytes: [...step.bytes],
    tStates: step.tStates,
  };

  switch (step.status) {
    case 'executed': {
      const { info, length } = decodeInstruction((offset) => step.bytes[offset] ?? 0, 0);
      if (info === undefined || length !== step.bytes.length) {
        throw new Error(`The recorded bytes are not one instruction: ${bytesText(step.bytes)}`);
      }
      const mnemonic = parsed(info.mnemonic);
      const x = new Explainer(step, before, after, info, mnemonic, mode);
      x.fetchFlows();
      GROUP_EXPLAINERS[mnemonic.group](x);
      const text = disassemble((address) => step.bytes[(address - step.pc) & 0xFFFF] ?? 0, step.pc & 0xFFFF).text;
      return {
        kind: 'instruction',
        ...base,
        instruction: {
          text,
          mnemonic: info.mnemonic,
          group: mnemonic.group,
          operation: mnemonic.operation,
          branch: x.branch,
          bdos: bdosCallOf(mode, mnemonic.operation, x.branch, before.C),
        },
        interrupt: undefined,
        inputs: x.inputs,
        outputs: x.outputs,
        flows: x.flows,
        flags: x.flags,
      };
    }
    case 'interrupt': {
      const x = new Explainer(step, before, after, undefined, undefined, mode);
      const interrupt = explainInterrupt(x);
      return {
        kind: 'interrupt',
        ...base,
        instruction: undefined,
        interrupt,
        inputs: x.inputs,
        outputs: x.outputs,
        flows: x.flows,
        flags: x.flags,
      };
    }
    case 'halted': {
      const x = new Explainer(step, before, after, undefined, undefined, mode);
      explainHaltCycle(x);
      return {
        kind: 'halted',
        ...base,
        instruction: undefined,
        interrupt: undefined,
        inputs: x.inputs,
        outputs: x.outputs,
        flows: x.flows,
        flags: x.flags,
      };
    }
    case 'unimplemented':
      // CPU が実行できない並び。何も変えずに止まった。
      return {
        kind: 'unimplemented',
        ...base,
        instruction: undefined,
        interrupt: undefined,
        inputs: [],
        outputs: [],
        flows: [],
        flags: [],
      };
  }
}

function bytesText(bytes: readonly number[]): string {
  return bytes.map((byte) => hex(byte, 2)).join(' ');
}
