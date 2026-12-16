// 表のすべての並びを、でたらめな状態で実行して説明する（docs/architecture.md S2b-8 の model）。
//
// 解説の文（tests/ui/model/explain-text.test.ts）と図（tests/ui/model/flow-view.test.ts）が使う。状態の作り方は、
// explain の突き合わせ（tests/explain/consistency.test.ts）と同じ考え方。

import { STANDARD_MEMORY_MAP } from '../../src/core';
import type { CpuState, StepResult } from '../../src/core';
import { explainStep } from '../../src/explain';
import type { StepExplanation } from '../../src/explain';
import { tableSequences } from './instruction-table';
import type { TableSequence } from './instruction-table';
import { createTestMachine } from './machine';
import type { TestMachine } from './machine';

/** 決まった種から、同じ並びの乱数を出す（`limit` 未満の整数）。 */
export function createRandom(seed: number): (limit: number) => number {
  let state = seed >>> 0;
  return (limit) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * limit);
  };
}

/** 条件のフラグ（S Z P/V C）。 */
const CONDITION_BITS = 0x80 | 0x40 | 0x04 | 0x01;

/**
 * 試す回ごとの状態。0 回目は条件のフラグが 0 で `B` = 1、1 回目は 1 で `BC` = 1、2 回目は A を `(HL)` の値に
 * する（条件つきの命令・`DJNZ`・`CPIR` が、どちらの場合も必ず通る）。3 回目からは、でたらめ。
 */
function trialState(trial: number, random: (limit: number) => number, machine: TestMachine): Partial<CpuState> {
  const byte = (): number => random(0x100);
  const state: Partial<CpuState> = {
    A: byte(), F: byte(), B: byte(), C: byte(), D: byte(), E: byte(), H: byte(), L: byte(),
    A_: byte(), F_: byte(), B_: byte(), C_: byte(), D_: byte(), E_: byte(), H_: byte(), L_: byte(),
    IX: random(0x10000), IY: random(0x10000), SP: random(0x10000), I: byte(), R: byte(),
    IFF1: random(2) === 1, IFF2: random(2) === 1, IM: random(3) === 1 ? 1 : random(2) === 1 ? 2 : 0,
    halted: false, eiDelay: false, nmiPending: false,
  };
  if (trial === 0) {
    return { ...state, F: (state.F ?? 0) & ~CONDITION_BITS & 0xFF, B: 0x01 };
  }
  if (trial === 1) {
    return { ...state, F: (state.F ?? 0) | CONDITION_BITS, B: 0x00, C: 0x01 };
  }
  if (trial === 2) {
    return { ...state, A: machine.memory.peek(((state.H ?? 0) << 8) | (state.L ?? 0)) };
  }
  return state;
}

function randomBytes(sequence: TableSequence, random: (limit: number) => number): number[] {
  const bytes = [...sequence.bytes];
  for (const operand of sequence.info.operands) {
    const size = operand.symbol === 'nn' ? 2 : 1;
    for (let at = 0; at < size; at++) {
      bytes[operand.offset + at] = random(0x100);
    }
  }
  return bytes;
}

/** 実行した 1 ステップと、その直後の状態と、説明。 */
export interface SweptStep {
  readonly step: StepResult;
  readonly after: Readonly<CpuState>;
  readonly explanation: StepExplanation;
}

/** 表のすべての並びを、`trials` 回ずつ、でたらめな状態（ROM と RAM のボードの割り当て）で実行して説明する。 */
export function sweepTable(trials: number): SweptStep[] {
  const random = createRandom(0x2B03);
  const machine = createTestMachine({ regions: STANDARD_MEMORY_MAP });
  machine.memory.load(0x0000, Array.from({ length: 0x10000 }, () => random(0x100)));
  for (let port = 0; port < 0x100; port++) {
    machine.ioDevice.setInput(port, random(0x100));
  }
  const swept: SweptStep[] = [];
  for (const sequence of tableSequences()) {
    for (let trial = 0; trial < trials; trial++) {
      const origin = random(0x10000 - sequence.bytes.length);
      machine.memory.load(origin, randomBytes(sequence, random));
      machine.cpu.setState({ ...trialState(trial, random, machine), PC: origin });
      const step = machine.step();
      const after = machine.state();
      swept.push({ step, after, explanation: explainStep(step, after) });
    }
  }
  return swept;
}
