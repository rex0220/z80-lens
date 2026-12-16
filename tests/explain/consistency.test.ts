// explain の表と実際の動きの突き合わせ（docs/architecture.md S2b-3 (e)）。
//
// 命令の表のすべての並び（850）を、でたらめな状態（レジスタ・フラグ・メモリ・即値・変位・置く番地）で
// 1 命令ずつ実行し、explainStep の答えを、実行の記録と、実行の前後の状態に照らす。

import { describe, expect, it } from 'vitest';
import { STANDARD_MEMORY_MAP } from '../../src/core';
import type { CpuState, InterruptSource, StepResult } from '../../src/core';
import { explainStep } from '../../src/explain';
import type {
  FlagName,
  InstructionGroup,
  Place,
  RegisterName,
  StepExplanation,
  ValueWrite,
} from '../../src/explain';
import { SEQUENCE_PREFIXES, tableSequences } from '../helpers/instruction-table';
import type { TableSequence } from '../helpers/instruction-table';
import { createTestMachine } from '../helpers/machine';
import type { TestMachine } from '../helpers/machine';

/** 意味を入れたグループ（S2b-9 のステップ 1）。ステップ 2 で、残りのグループを足す。 */
const CHECKED_GROUPS: ReadonlySet<InstructionGroup> = new Set<InstructionGroup>([
  'load8',
  'load16',
  'load-special',
  'stack',
  'exchange',
  'jump',
  'djnz',
  'call-return',
  'io',
  'control',
]);

/** 1 つの並びを試す回数。0 回目と 1 回目は、条件とくり返しの両側を必ず通るように決める（`trialState`）。 */
const TRIALS = 6;

const FLAG_BITS: Readonly<Record<FlagName, number>> = { S: 0x80, Z: 0x40, H: 0x10, PV: 0x04, N: 0x02, C: 0x01 };
/** 条件が調べるフラグ（S・Z・P/V・C）。 */
const CONDITION_BITS = 0x80 | 0x40 | 0x04 | 0x01;
/** ビット 3・5 を除いたフラグ。 */
const DOCUMENTED_FLAGS = 0xD7;
/** 条件が調べるフラグ（src/explain/branch.ts とは別に書く）。 */
const CONDITION_FLAGS: Readonly<Record<string, FlagName>> = {
  NZ: 'Z', Z: 'Z', NC: 'C', C: 'C', PO: 'PV', PE: 'PV', P: 'S', M: 'S',
};

function createRandom(seed: number): (limit: number) => number {
  let state = seed >>> 0;
  return (limit) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * limit);
  };
}

// ---- レジスタの読み書き（src/explain/state.ts とは別に書く） ----

function readRegister(state: Readonly<CpuState>, name: RegisterName): number {
  const pair = (high: number, low: number): number => (high << 8) | low;
  switch (name) {
    case 'IXH':
      return state.IX >> 8;
    case 'IXL':
      return state.IX & 0xFF;
    case 'IYH':
      return state.IY >> 8;
    case 'IYL':
      return state.IY & 0xFF;
    case 'AF':
      return pair(state.A, state.F);
    case 'BC':
      return pair(state.B, state.C);
    case 'DE':
      return pair(state.D, state.E);
    case 'HL':
      return pair(state.H, state.L);
    case "AF'":
      return pair(state.A_, state.F_);
    case "BC'":
      return pair(state.B_, state.C_);
    case "DE'":
      return pair(state.D_, state.E_);
    case "HL'":
      return pair(state.H_, state.L_);
    default:
      return state[name];
  }
}

function writeRegister(state: CpuState, name: RegisterName, value: number): void {
  const high = (value >> 8) & 0xFF;
  const low = value & 0xFF;
  switch (name) {
    case 'IXH':
      state.IX = (value << 8) | (state.IX & 0xFF);
      return;
    case 'IXL':
      state.IX = (state.IX & 0xFF00) | value;
      return;
    case 'IYH':
      state.IY = (value << 8) | (state.IY & 0xFF);
      return;
    case 'IYL':
      state.IY = (state.IY & 0xFF00) | value;
      return;
    case 'AF':
      [state.A, state.F] = [high, low];
      return;
    case 'BC':
      [state.B, state.C] = [high, low];
      return;
    case 'DE':
      [state.D, state.E] = [high, low];
      return;
    case 'HL':
      [state.H, state.L] = [high, low];
      return;
    case "AF'":
      [state.A_, state.F_] = [high, low];
      return;
    case "BC'":
      [state.B_, state.C_] = [high, low];
      return;
    case "DE'":
      [state.D_, state.E_] = [high, low];
      return;
    case "HL'":
      [state.H_, state.L_] = [high, low];
      return;
    default:
      state[name] = value;
  }
}

function cpuStateValue(state: Readonly<CpuState>, name: 'IFF1' | 'IFF2' | 'IM' | 'halted'): number {
  return name === 'IM' ? state.IM : state[name] ? 1 : 0;
}

// ---- 状態と機械 ----

function randomState(random: (limit: number) => number): Partial<CpuState> {
  const byte = (): number => random(0x100);
  return {
    A: byte(), F: byte(), B: byte(), C: byte(), D: byte(), E: byte(), H: byte(), L: byte(),
    A_: byte(), F_: byte(), B_: byte(), C_: byte(), D_: byte(), E_: byte(), H_: byte(), L_: byte(),
    IX: random(0x10000), IY: random(0x10000), SP: random(0x10000), I: byte(), R: byte(),
    IFF1: random(2) === 1, IFF2: random(2) === 1, IM: random(3) === 1 ? 1 : random(2) === 1 ? 2 : 0,
    halted: false, eiDelay: false, nmiPending: false,
  };
}

/**
 * 試す回ごとの状態。0 回目は条件の 4 つのフラグがすべて 0 で `B` = 1（`DJNZ` が終わる）、
 * 1 回目はすべて 1 で `BC` = 1（`LDIR` などが終わる。`DJNZ` は続く）。2 回目からは、でたらめ。
 */
function trialState(trial: number, random: (limit: number) => number): Partial<CpuState> {
  const state = randomState(random);
  if (trial === 0) {
    return { ...state, F: (state.F ?? 0) & ~CONDITION_BITS & 0xFF, B: 0x01 };
  }
  if (trial === 1) {
    return { ...state, F: (state.F ?? 0) | CONDITION_BITS, B: 0x00, C: 0x01 };
  }
  return state;
}

function createMachine(random: (limit: number) => number, interrupts?: InterruptSource): TestMachine {
  const machine = createTestMachine({ regions: STANDARD_MEMORY_MAP, interrupts });
  machine.memory.load(0x0000, Array.from({ length: 0x10000 }, () => random(0x100)));
  for (let port = 0; port < 0x100; port++) {
    machine.ioDevice.setInput(port, random(0x100));
  }
  return machine;
}

/** 即値と変位をでたらめにした、並びのバイト列。 */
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

interface Executed {
  readonly before: CpuState;
  readonly step: StepResult;
  readonly after: CpuState;
  readonly explanation: StepExplanation;
}

function run(machine: TestMachine, state: Partial<CpuState>): Executed {
  machine.cpu.setState(state);
  const before = machine.state();
  const step = machine.step();
  const after = machine.state();
  return { before, step, after, explanation: explainStep(step, after) };
}

// ---- 突き合わせ ----

function placeKey(place: Place): string | undefined {
  switch (place.kind) {
    case 'register':
      return place.name;
    case 'cpu-state':
      return place.name;
    default:
      return undefined;
  }
}

/** 16bit の値を、バイトごとに（下位が先）。 */
function bytesOf(address: number, value: number, width: 8 | 16): [number, number][] {
  return width === 8
    ? [[address, value & 0xFF]]
    : [
        [address, value & 0xFF],
        [(address + 1) & 0xFFFF, (value >> 8) & 0xFF],
      ];
}

function sorted(entries: readonly string[]): string[] {
  return [...entries].sort();
}

/** S2b-3 (e) の 1〜4 を確かめ、食い違いを文で返す（無ければ空）。 */
function mismatches(executed: Executed): string[] {
  const { before, step, after, explanation } = executed;
  const problems: string[] = [];
  const check = (ok: boolean, message: string): void => {
    if (!ok) {
      problems.push(message);
    }
  };

  // 元: レジスタの値は実行前の値（R は取り出しで進んだ後、命令の PC は次の命令の番地）。
  const next = (step.pc + step.bytes.length) & 0xFFFF;
  for (const input of explanation.inputs) {
    const { place } = input;
    if (place.kind === 'register') {
      const value =
        place.name === 'R'
          ? after.R
          : place.name === 'PC' && explanation.kind === 'instruction'
            ? next
            : readRegister(before, place.name);
      check(input.value === value, `input ${place.name}`);
    }
  }

  // 1. 書き先: 旧値は実行前の値。実行前の状態に書き先とフラグを当てると、実行後の状態になる。
  const expected: CpuState = { ...before };
  for (const output of explanation.outputs) {
    const { place } = output;
    if (place.kind === 'register') {
      check(output.oldValue === readRegister(before, place.name), `old ${place.name}`);
      check(output.newValue === readRegister(after, place.name), `new ${place.name}`);
      writeRegister(expected, place.name, output.newValue);
    } else if (place.kind === 'cpu-state') {
      check(output.oldValue === cpuStateValue(before, place.name), `old ${place.name}`);
      check(output.newValue === cpuStateValue(after, place.name), `new ${place.name}`);
      const value = output.newValue;
      if (place.name === 'IM') {
        expected.IM = value === 1 ? 1 : value === 2 ? 2 : 0;
      } else {
        expected[place.name] = value !== 0;
      }
    }
  }
  for (const flag of explanation.flags) {
    const bit = FLAG_BITS[flag.flag];
    if (flag.role === 'set') {
      expected.F = flag.value === 1 ? expected.F | bit : expected.F & ~bit & 0xFF;
      check(flag.changed === (((before.F & bit) !== 0) !== (flag.value === 1)), `changed ${flag.flag}`);
    } else {
      check(flag.value === ((before.F & bit) === 0 ? 0 : 1), `used ${flag.flag}`);
    }
  }
  const outputsR = explanation.outputs.some((output) => placeKey(output.place) === 'R');
  for (const key of Object.keys(after) as (keyof CpuState)[]) {
    if (key === 'PC' || key === 'eiDelay' || key === 'nmiPending' || (key === 'R' && !outputsR)) {
      continue;
    }
    if (key === 'F') {
      check((expected.F & DOCUMENTED_FLAGS) === (after.F & DOCUMENTED_FLAGS), 'F');
    } else {
      check(expected[key] === after[key], `state ${key}`);
    }
  }

  // 3. メモリと I/O: 元・書き先・矢印が、記録と同じ（メモリは 1 命令の中の順を問わない。I/O は順も）。
  const recordedReads = step.memoryReads
    .filter((read) => read.kind === 'data')
    .map((read) => `${read.address}:${read.value}`);
  const inputReads = explanation.inputs.flatMap((input) =>
    input.place.kind === 'memory'
      ? bytesOf(input.place.address, input.value, input.width).map(([address, value]) => `${address}:${value}`)
      : [],
  );
  check(sorted(inputReads).join() === sorted(recordedReads).join(), 'memory reads (inputs)');

  const recordedWrites = step.memoryWrites.map((write) => `${write.address}:${write.oldValue}:${write.newValue}`);
  const outputWrites = explanation.outputs.flatMap((output) => memoryWriteEntries(output));
  check(sorted(outputWrites).join() === sorted(recordedWrites).join(), 'memory writes (outputs)');
  for (const output of explanation.outputs) {
    if (output.place.kind === 'memory') {
      check(output.writeStatus === combinedStatus(step, output), 'write status');
    }
  }

  const flowReads: string[] = [];
  const flowWrites: string[] = [];
  const flowIo: string[] = [];
  const fetches: string[] = [];
  for (const flow of explanation.flows) {
    if (flow.role === 'fetch') {
      check(flow.from.kind === 'memory' && flow.to.kind === 'control', 'fetch flow');
      if (flow.from.kind === 'memory') {
        fetches.push(`${flow.from.address}:${flow.value}`);
      }
      continue;
    }
    if (flow.from.kind === 'memory') {
      flowReads.push(...bytesOf(flow.from.address, flow.value, flow.width).map(([a, v]) => `${a}:${v}`));
    }
    if (flow.to.kind === 'memory') {
      flowWrites.push(...bytesOf(flow.to.address, flow.value, flow.width).map(([a, v]) => `${a}:${v}`));
    }
    if (flow.from.kind === 'io') {
      flowIo.push(`in:${flow.from.port}:${flow.value}`);
    }
    if (flow.to.kind === 'io') {
      flowIo.push(`out:${flow.to.port}:${flow.value}`);
    }
  }
  const recordedFetches = step.memoryReads
    .filter((read) => read.kind === 'fetch')
    .map((read) => `${read.address}:${read.value}`);
  check(fetches.join() === recordedFetches.join(), 'fetch flows');
  check(sorted(flowReads).join() === sorted(recordedReads).join(), 'memory reads (flows)');
  const recordedNewValues = step.memoryWrites.map((write) => `${write.address}:${write.newValue}`);
  check(sorted(flowWrites).join() === sorted(recordedNewValues).join(), 'memory writes (flows)');
  const recordedIo = step.ioEvents.map((event) => `${event.direction}:${event.port}:${event.value}`);
  check(flowIo.join() === recordedIo.join(), 'I/O (flows)');
  const placeIo = [
    ...explanation.inputs.flatMap((input) =>
      input.place.kind === 'io' ? [`in:${input.place.port}:${input.value}`] : [],
    ),
    ...explanation.outputs.flatMap((output) =>
      output.place.kind === 'io' ? [`out:${output.place.port}:${output.newValue}`] : [],
    ),
  ];
  check(sorted(placeIo).join() === sorted(recordedIo).join(), 'I/O (places)');

  // 4. 分岐と T ステート。
  check(explanation.tStates === step.tStates, 'T-states');
  check(explanation.address === step.pc && explanation.bytes.join() === step.bytes.join(), 'address and bytes');
  const branch = explanation.instruction?.branch;
  const outputsPc = explanation.outputs.some((output) => placeKey(output.place) === 'PC');
  if (explanation.kind === 'instruction') {
    if (branch === undefined) {
      check(after.PC === next && !outputsPc, 'PC without a branch');
    } else if (branch.kind === 'jump' || branch.kind === 'djnz') {
      check(branch.taken ? after.PC === branch.target : after.PC === next, 'branch target');
      check(outputsPc === branch.taken, 'PC output');
      const used = explanation.flags.filter((flag) => flag.role === 'used').map((flag) => flag.flag);
      const condition = branch.kind === 'jump' ? branch.condition : undefined;
      check(used.join() === (condition === undefined ? '' : CONDITION_FLAGS[condition]), 'condition flag');
      if (branch.kind === 'djnz') {
        check(branch.counter === after.B, 'DJNZ counter');
      }
    }
  }
  return problems;
}

function memoryWriteEntries(output: ValueWrite): string[] {
  if (output.place.kind !== 'memory') {
    return [];
  }
  const olds = bytesOf(output.place.address, output.oldValue ?? -1, output.width);
  const news = bytesOf(output.place.address, output.newValue, output.width);
  return olds.map(([address, oldValue], at) => `${address}:${oldValue}:${news[at]?.[1]}`);
}

function combinedStatus(step: StepResult, output: ValueWrite): string | undefined {
  if (output.place.kind !== 'memory') {
    return undefined;
  }
  const statuses = bytesOf(output.place.address, output.newValue, output.width).map(
    ([address]) => step.memoryWrites.find((write) => write.address === address)?.status,
  );
  return statuses.find((status) => status !== 'written') ?? 'written';
}

// ---- テスト ----

describe('命令の表の並び', () => {
  it('850 の並び（プレフィックスごとの数も設計どおり）', () => {
    const sequences = tableSequences();
    expect(sequences).toHaveLength(850);
    const counts = SEQUENCE_PREFIXES.map(
      (prefix) =>
        sequences.filter(
          ({ info }) => info.prefix.length === prefix.length && info.prefix.every((byte, at) => byte === prefix[at]),
        ).length,
    );
    expect(counts).toEqual([252, 256, 58, 110, 110, 32, 32]);
    expect(new Set(sequences.map(({ info }) => info.mnemonic)).size).toBe(798);
  });
});

describe('explainStep と実際の実行の突き合わせ（S2b-3 (e)）', () => {
  const sequences = tableSequences();

  it('すべての並びで、例外を出さずに説明を返す', () => {
    const random = createRandom(0x2B01);
    const machine = createMachine(random);
    for (const sequence of sequences) {
      const origin = random(0x10000 - sequence.bytes.length);
      machine.memory.load(origin, randomBytes(sequence, random));
      const { explanation } = run(machine, { ...randomState(random), PC: origin });
      expect(explanation.kind).toBe('instruction');
      expect(explanation.instruction?.mnemonic).toBe(sequence.info.mnemonic);
    }
  });

  it('意味を入れたグループの並びは、書き先・フラグ・メモリ・I/O・分岐が記録と合う', () => {
    const random = createRandom(0x2B02);
    const machine = createMachine(random);
    const failures: string[] = [];
    /** 形ごとに、書き先のレジスタ・状態が、どれかの回で実際に変わったか（S2b-3 (e) の 5）。 */
    const changedOutputs = new Map<string, Map<string, boolean>>();
    const outcomes = new Map<string, Set<string>>();
    let checked = 0;

    for (const sequence of sequences) {
      for (let trial = 0; trial < TRIALS; trial++) {
        const origin = random(0x10000 - sequence.bytes.length);
        machine.memory.load(origin, randomBytes(sequence, random));
        const executed = run(machine, { ...trialState(trial, random), PC: origin });
        const instruction = executed.explanation.instruction;
        if (instruction === undefined || !CHECKED_GROUPS.has(instruction.group)) {
          break;
        }
        checked++;
        for (const problem of mismatches(executed)) {
          failures.push(`${instruction.mnemonic} [${executed.step.bytes.join(' ')}]: ${problem}`);
        }
        const outputs = changedOutputs.get(instruction.mnemonic) ?? new Map<string, boolean>();
        for (const output of executed.explanation.outputs) {
          const key = placeKey(output.place);
          if (key !== undefined) {
            outputs.set(key, (outputs.get(key) ?? false) || output.oldValue !== output.newValue);
          }
        }
        changedOutputs.set(instruction.mnemonic, outputs);
        const branch = instruction.branch;
        if (branch !== undefined && (branch.kind === 'jump' || branch.kind === 'djnz')) {
          const seen = outcomes.get(instruction.mnemonic) ?? new Set<string>();
          seen.add(branch.taken ? 'taken' : 'not taken');
          outcomes.set(instruction.mnemonic, seen);
        }
      }
    }

    expect(failures.slice(0, 20)).toEqual([]);
    expect(checked).toBeGreaterThan(0);

    // 5. 書き先が広すぎない: 挙げたレジスタ・状態は、どれかの回で実際に変わる（同じレジスタへの転送を除く）。
    const neverChanged = [...changedOutputs].flatMap(([mnemonic, outputs]) =>
      [...outputs].filter(([, changed]) => !changed).map(([key]) => `${mnemonic}: ${key}`),
    );
    const selfLoads = neverChanged.filter((entry) => /^LD (\w+),\1: \1$/.test(entry));
    expect(neverChanged).toEqual(selfLoads);
    expect(selfLoads.length).toBe(11);

    // 条件つきの命令は、成立と不成立の両方を通った。
    const oneSided = [...outcomes]
      .filter(([mnemonic, seen]) => / (NZ|Z|NC|C|PO|PE|P|M),|^RET (NZ|Z|NC|C|PO|PE|P|M)$|^DJNZ/.test(mnemonic) && seen.size < 2)
      .map(([mnemonic]) => mnemonic);
    expect(oneSided).toEqual([]);
  });
});

describe('命令以外のステップの突き合わせ（S2b-4）', () => {
  it.each([0, 1, 2] as const)('INT の IM %i の受け付け', (mode) => {
    const random = createRandom(0x2B10 + mode);
    for (let trial = 0; trial < 20; trial++) {
      const busValue = mode === 0 ? 0xC7 | (random(8) << 3) : random(0x100);
      const machine = createMachine(random, { intRequested: true, busValue });
      const halted = random(2) === 1;
      const executed = run(machine, { ...randomState(random), IFF1: true, IM: mode, halted, PC: random(0x10000) });
      expect(executed.step.status).toBe('interrupt');
      expect(mismatches(executed)).toEqual([]);
      const interrupt = executed.explanation.interrupt;
      expect(interrupt).toEqual({
        interrupt: 'INT',
        mode,
        returnAddress: executed.before.PC,
        target: executed.after.PC,
        busValue: mode === 1 ? undefined : busValue,
        wasHalted: halted,
      });
      expect(executed.explanation.kind).toBe('interrupt');
    }
  });

  it('NMI の受け付け', () => {
    const random = createRandom(0x2B20);
    for (let trial = 0; trial < 20; trial++) {
      const machine = createMachine(random);
      const halted = random(2) === 1;
      const executed = run(machine, { ...randomState(random), nmiPending: true, halted, PC: random(0x10000) });
      expect(executed.step.status).toBe('interrupt');
      expect(mismatches(executed)).toEqual([]);
      expect(executed.explanation.interrupt).toEqual({
        interrupt: 'NMI',
        mode: undefined,
        returnAddress: executed.before.PC,
        target: 0x0066,
        busValue: undefined,
        wasHalted: halted,
      });
    }
  });

  it('停止中の 1 サイクルは、R だけを書き先に挙げる', () => {
    const random = createRandom(0x2B30);
    const machine = createMachine(random);
    const executed = run(machine, { ...randomState(random), halted: true, IFF1: false, PC: 0x8000 });
    expect(executed.step.status).toBe('halted');
    expect(mismatches(executed)).toEqual([]);
    expect(executed.explanation.kind).toBe('halted');
    expect(executed.explanation.outputs.map((output) => placeKey(output.place))).toEqual(['R']);
    expect(executed.explanation.flows).toEqual([]);
  });

  it('未実装の並びは、何も挙げない', () => {
    const random = createRandom(0x2B40);
    const machine = createMachine(random);
    machine.memory.load(0x8000, [0xED, 0x00]);
    const executed = run(machine, { ...randomState(random), PC: 0x8000 });
    expect(executed.step.status).toBe('unimplemented');
    expect(executed.explanation).toEqual({
      kind: 'unimplemented',
      address: 0x8000,
      bytes: [0xED, 0x00],
      tStates: 0,
      instruction: undefined,
      interrupt: undefined,
      inputs: [],
      outputs: [],
      flows: [],
      flags: [],
    });
  });
});
