// explain の表と実際の動きの突き合わせ（docs/architecture.md S2b-3 (e)）。
//
// 命令の表のすべての並び（850）を、でたらめな状態（レジスタ・フラグ・メモリ・即値・変位・置く番地）で
// 1 命令ずつ実行し、explainStep の答えを、実行の記録と、実行の前後の状態に照らす。

import { describe, expect, it } from 'vitest';
import { STANDARD_MEMORY_MAP } from '../../src/core';
import type { CpuState, InterruptSource, StepResult } from '../../src/core';
import { explainStep } from '../../src/explain';
import type {
  AddressSource,
  DataFlow,
  FlagName,
  Place,
  RegisterName,
  StepExplanation,
  ValueWrite,
} from '../../src/explain';
import { boundarySteps } from '../helpers/explain-boundaries';
import { SEQUENCE_PREFIXES, tableSequences } from '../helpers/instruction-table';
import type { TableSequence } from '../helpers/instruction-table';
import { createTestMachine } from '../helpers/machine';
import type { TestMachine } from '../helpers/machine';

/** 1 つの並びを試す回数。0〜2 回目は、条件とくり返しの両側と、比較で見つかる場合を必ず通るように決める（`trialState`）。 */
const TRIALS = 16;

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
 * 試す回ごとの状態。0 回目は条件の 4 つのフラグがすべて 0 で `B` = 1（`DJNZ`・`INIR` などが終わり、`LDIR` などは続く）、
 * 1 回目はすべて 1 で `BC` = 1（`LDIR` などが終わり、`DJNZ`・`INIR` などは続く）、2 回目は A を `(HL)` の値にする
 * （`CPIR` などが見つかる）。3 回目からは、でたらめ。
 */
function trialState(trial: number, random: (limit: number) => number, machine: TestMachine): Partial<CpuState> {
  const state = randomState(random);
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

  // 元: レジスタの値は実行前の値（R は取り出しで進んだ後、命令の PC は次の命令の番地）。CPU の状態も実行前の値。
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
      check(input.width === registerWidth(place.name), `input width ${place.name}`);
    } else if (place.kind === 'cpu-state') {
      check(input.value === cpuStateValue(before, place.name), `input ${place.name}`);
      check(input.width === 8, `input width ${place.name}`);
    }
  }
  // 矢印の元にならないレジスタ・CPU の状態の元は、命令ごとに決めた表（ARROWLESS_INPUTS）のものだけ。表のものは、
  // 決めた幅で必ず挙げる（RETN が IFF1 へ写す IFF2、ブロック命令が減らすカウンタ。S2b-12）。判定の矢印は、書いた後の
  // 値（`DJNZ` の減らした後の `B`）を運ぶので、元の矢印に数えない。
  const operation = explanation.instruction?.operation ?? explanation.kind;
  const required = ARROWLESS_INPUTS[operation] ?? [];
  const arrowStarts = new Set<string>(
    explanation.flows.flatMap((flow) => (flow.from.kind === 'register' && flow.role !== 'condition' ? [flow.from.name] : [])),
  );
  const named = explanation.inputs.flatMap((input) => {
    const name = placeKey(input.place);
    return name === undefined ? [] : [{ name, entry: `${name}/${input.width}` }];
  });
  for (const entry of required) {
    check(named.some((input) => input.entry === entry), `required input ${entry}`);
  }
  for (const input of named) {
    check(arrowStarts.has(input.name) || required.includes(input.entry), `input ${input.entry} without an arrow`);
  }
  // 判定の矢印が運ぶレジスタ（書いた後の値）は、書く前の値も元に挙げる。判定の矢印を元の矢印に数えないので、元と
  // その矢印がいっしょに消えても上の見方では分からない（`DJNZ` の `B`、くり返すブロック命令のカウンタ。S2b-12）。
  for (const flow of explanation.flows) {
    if (flow.role === 'condition' && flow.from.kind === 'register') {
      const name = flow.from.name;
      check(named.some((input) => input.name === name), `condition ${name} without an input`);
    }
  }
  // 即値の元: 命令の表の `n`・`nn`・`e` の数だけ、命令の終わりのバイトの値（S2b-12）。
  if (explanation.instruction !== undefined) {
    const immediates = explanation.inputs.filter((input) => input.place.kind === 'immediate');
    const symbols = operandsOf(explanation.instruction.mnemonic).filter((operand) => /^(n|nn|e)$/.test(operand));
    check(immediates.length === symbols.length, 'immediate inputs');
    const bytes = step.bytes;
    for (const [at, input] of immediates.entries()) {
      const width = symbols[at] === 'nn' ? 16 : 8;
      const value = width === 8 ? bytes.at(-1) : ((bytes.at(-2) ?? 0) | ((bytes.at(-1) ?? 0) << 8));
      check(input.width === width && input.value === value, 'immediate value');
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
      check(flag.changed === (((before.F ^ after.F) & bit) !== 0), `changed (used) ${flag.flag}`);
    }
    if (flag.reason === 'fixed-set' || flag.reason === 'fixed-reset') {
      check(flag.value === (flag.reason === 'fixed-set' ? 1 : 0), `fixed ${flag.flag}`);
    }
  }
  // 2'. フラグと理由: マニュアルから書いた表（expectedFlags）と同じ（S2b-12）。
  const mnemonic = explanation.instruction?.mnemonic;
  const flagKeys = explanation.flags.map((flag) => `${flag.role}:${flag.flag}:${flag.reason}`);
  check(sorted(flagKeys).join() === sorted(mnemonic === undefined ? [] : expectedFlags(mnemonic)).join(), 'flag reasons');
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
      // バイトごとの書き込み（下位のバイトから）も、記録と同じ（S2b-12）。
      const recordedBytes = bytesOf(output.place.address, output.newValue, output.width).map(([address]) => {
        const write = step.memoryWrites.find((entry) => entry.address === address);
        return `${address}:${areaOf(address)}:${write?.oldValue}:${write?.newValue}:${write?.status}`;
      });
      const bytes = (output.bytes ?? []).map((byte) => `${byte.address}:${byte.area}:${byte.oldValue}:${byte.newValue}:${byte.status}`);
      check(bytes.join() === recordedBytes.join(), 'write bytes');
    } else {
      check(output.bytes === undefined, 'write bytes (not memory)');
    }
  }
  // 矢印のメモリの箱は、番地の領域。16bit の値の矢印は、2 バイトが同じ領域のときだけ（またぐと 2 本）。
  for (const flow of explanation.flows) {
    for (const end of [flow.from, flow.to]) {
      if (end.kind === 'memory') {
        check(end.area === areaOf(end.address), 'flow area');
        check(flow.width === 8 || areaOf(end.address) === areaOf((end.address + 1) & 0xFFFF), 'flow across areas');
      }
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

  // 矢印の端のレジスタ: 元は入力（条件の矢印は、減らした後の書き先）、行き先は書き先と、値と幅が同じ。
  // 16bit の値が ROM と RAM の境目をまたぐ矢印は、バイトごとの 2 本（値はレジスタのどちらかのバイト）（S2b-12）。
  const branchKind = explanation.instruction?.branch?.kind;
  for (const flow of explanation.flows) {
    check(ROLE_ENDS[flow.role].includes(`${flow.from.kind}>${flow.to.kind}`), `flow role ${flow.role} ${flow.from.kind}>${flow.to.kind}`);
    if ((flow.role === 'jump' || flow.role === 'vector') && flow.to.kind === 'register') {
      check(flow.to.name === 'PC', `${flow.role} to ${flow.to.name}`);
    }
    for (const [end, side] of [[flow.from, 'from'], [flow.to, 'to']] as const) {
      if (end.kind !== 'register' || flow.role === 'fetch') {
        continue;
      }
      const split = flow.width === 8 && registerWidth(end.name) === 16;
      const memoryEnd = flow.from.kind === 'memory' ? flow.from : flow.to.kind === 'memory' ? flow.to : undefined;
      check(!split || memoryEnd !== undefined, `flow width ${end.name}`);
      // 分けるのは、メモリの端の番地と隣の番地が別の領域のときだけ（同じ領域の中で分けない）。
      const address = memoryEnd?.address ?? 0;
      check(
        !split || areaOf(address) !== areaOf((address + 1) & 0xFFFF) || areaOf((address - 1) & 0xFFFF) !== areaOf(address),
        `split flow inside an area ${end.name}`,
      );
      // 分けた矢印の値: メモリの端が 16bit の値の番地なら下位のバイト、次の番地なら上位のバイト。値の場所は、
      // レジスタから出る矢印なら書き先、レジスタへ入る矢印なら元（`EX (SP)` と、IM 2 の表と積み込みが重なるとき）。
      const words = (side === 'from' ? explanation.outputs : explanation.inputs).flatMap((value) =>
        value.place.kind === 'memory' && value.width === 16 ? [value.place.address] : [],
      );
      const byteOf = (value: number): number[] =>
        words.flatMap((word) => (address === word ? [value & 0xFF] : address === ((word + 1) & 0xFFFF) ? [value >> 8] : []));
      const values =
        side === 'from' && flow.role !== 'condition'
          ? explanation.inputs.flatMap((input) => (placeKey(input.place) === end.name ? [input.value] : []))
          : explanation.outputs.flatMap((output) => (placeKey(output.place) === end.name ? [output.newValue] : []));
      if (side === 'to' && end.name === 'PC' && flow.role === 'jump' && branchKind === 'repeat') {
        continue; // ブロック命令が先頭へ戻す PC は、書き先に挙げない（下の 4.）。
      }
      const matches = values.some((value) =>
        split ? byteOf(value).includes(flow.value) : flow.value === value && flow.width === registerWidth(end.name),
      );
      check(matches, `flow ${side} ${end.name}`);
    }
  }
  // 16bit のメモリの値の番地の決め方は、命令から別に求めたものと同じ: `(nn)` の形は命令の中の番地、割り込みの
  // 受け付けで読むのは IM 2 の表（実行前の `I`）、ほかは `SP`（読むのと `EX (SP)` は実行前の `SP`、積むのは 2 つ下）。
  // 下の矢印の役目は、この決め方から求める（S2b-12）。
  const absolute = explanation.instruction !== undefined && operandsOf(explanation.instruction.mnemonic).includes('(nn)');
  for (const [values, reads] of [[explanation.inputs, true], [explanation.outputs, false]] as const) {
    for (const value of values) {
      const { place } = value;
      if (place.kind !== 'memory' || value.width !== 16) {
        continue;
      }
      const { source } = place;
      if (absolute) {
        const nn = (step.bytes.at(-2) ?? 0) | ((step.bytes.at(-1) ?? 0) << 8);
        check(source.kind === 'immediate' && place.address === nn, 'word source (nn)');
      } else if (explanation.kind === 'interrupt' && reads) {
        check(
          source.kind === 'interrupt-table' && source.i === before.I && place.address === ((before.I << 8) | source.busValue),
          'word source (table)',
        );
      } else {
        const base = reads || operation === 'ex' ? before.SP : (before.SP - 2) & 0xFFFF;
        check(
          source.kind === 'register' &&
            source.register === 'SP' &&
            source.base === base &&
            source.displacement === undefined &&
            place.address === base,
          'word source (SP)',
        );
      }
    }
  }
  // 16bit のレジスタとメモリのあいだの矢印: 役目は、メモリの番地の決め方から（`(nn)` は転送、`SP` はスタック
  // （`EX (SP)` は入れ替え）、IM 2 の表は割り込み）。境目をまたいで分けた 2 本は、下位の番地の矢印、上位の番地の
  // 矢印の順に続けて並び、向き・役目・レジスタが同じ（S2b-12）。
  for (const [index, flow] of explanation.flows.entries()) {
    const reads = flow.from.kind === 'memory';
    const memoryEnd = reads ? flow.from : flow.to;
    const registerEnd = reads ? flow.to : flow.from;
    if (memoryEnd.kind !== 'memory' || registerEnd.kind !== 'register' || registerWidth(registerEnd.name) !== 16) {
      continue;
    }
    const address = memoryEnd.address;
    const word = (reads ? explanation.inputs : explanation.outputs)
      .flatMap((value) => (value.place.kind === 'memory' && value.width === 16 ? [value.place] : []))
      .find((place) => address === place.address || address === ((place.address + 1) & 0xFFFF));
    if (word === undefined) {
      problems.push(`word flow ${registerEnd.name} without a place`);
      continue;
    }
    check(flow.role === wordRole(word.source, operation), `word flow role ${flow.role}`);
    if (flow.width === 8) {
      const low = address === word.address;
      const partner = explanation.flows[low ? index + 1 : index - 1];
      const partnerMemory = reads ? partner?.from : partner?.to;
      const partnerRegister = reads ? partner?.to : partner?.from;
      check(
        partner?.role === flow.role &&
          partner.width === 8 &&
          partnerMemory?.kind === 'memory' &&
          partnerMemory.address === (low ? (word.address + 1) & 0xFFFF : word.address) &&
          partnerRegister?.kind === 'register' &&
          partnerRegister.name === registerEnd.name,
        'split flow order',
      );
    }
  }

  // 判定・演算に使ったフラグは、フラグの箱から出る矢印（→ 制御部・ALU）と、順と値が同じ。
  const usedValues = explanation.flags.filter((flag) => flag.role === 'used').map((flag) => flag.value);
  const flagFlows = explanation.flows.filter((flow) => flow.from.kind === 'flags').map((flow) => flow.value);
  check(usedValues.join() === flagFlows.join(), 'used flag flows');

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
      // 成立したかは、実行前のフラグ・B から別に求める（飛び先が次の命令の番地でも区別できるように。S2b-12）。
      check(branch.taken === branchTaken(explanation.instruction?.mnemonic ?? '', before), 'branch taken');
      check(outputsPc === branch.taken, 'PC output');
      const used = explanation.flags.filter((flag) => flag.role === 'used').map((flag) => flag.flag);
      const condition = branch.kind === 'jump' ? branch.condition : undefined;
      check(used.join() === (condition === undefined ? '' : CONDITION_FLAGS[condition]), 'condition flag');
      if (branch.kind === 'djnz') {
        check(branch.counter === after.B, 'DJNZ counter');
      }
    } else {
      // ブロック命令: 続けるなら PC を命令の先頭へ戻す。
      // PC は実行の前と同じか、次の命令へ進むだけなので、書き先には挙げない。
      check(after.PC === (branch.repeating ? step.pc : next), 'repeat PC');
      check(!outputsPc, 'PC output');
      const backFlows = explanation.flows.filter((flow) => flow.role === 'jump');
      check(backFlows.length === (branch.repeating ? 1 : 0) && backFlows.every((flow) => flow.value === step.pc), 'repeat flow');
      const counter = branch.counterRegister === 'BC' ? (after.B << 8) | after.C : after.B;
      check(branch.counter === counter, 'repeat counter');
      const operation = explanation.instruction?.operation ?? '';
      const compares = ['cpi', 'cpd', 'cpir', 'cpdr'].includes(operation);
      check(branch.found === (compares ? (after.F & FLAG_BITS.Z) !== 0 : undefined), 'found');
      check(branch.repeats === operation.endsWith('r'), 'repeats');
    }
  }
  return problems;
}

/**
 * 矢印の元にならない元（レジスタ・CPU の状態。`名前/幅`）。命令の名前（`operation`）か、命令以外のステップの種類
 * ごと。RETN は IFF2 を IFF1 へ写す（矢印は無い）。ブロック命令は、カウンタ（BC か B）を 1 減らす（くり返す形は、
 * 減らした後の値を判定の矢印に出すが、元は減らす前の値）。S2b-12。
 */
const ARROWLESS_INPUTS: Readonly<Record<string, readonly string[]>> = {
  retn: ['IFF2/8'],
  ...Object.fromEntries(['ldi', 'ldd', 'ldir', 'lddr', 'cpi', 'cpd', 'cpir', 'cpdr'].map((name) => [name, ['BC/16']])),
  ...Object.fromEntries(['ini', 'ind', 'inir', 'indr', 'outi', 'outd', 'otir', 'otdr'].map((name) => [name, ['B/8']])),
};

/** 矢印の役目ごとの、両端の箱の組（S2b-3 (d)。ほかの組は誤り）。 */
const ROLE_ENDS: Readonly<Record<DataFlow['role'], readonly string[]>> = {
  fetch: ['memory>control'],
  transfer: [
    'control>register',
    'control>memory',
    'register>register',
    'register>memory',
    'memory>register',
    'memory>memory',
    'io>register',
    'io>memory',
    'register>io',
    'memory>io',
  ],
  operand: ['register>alu', 'memory>alu', 'control>alu', 'flags>alu'],
  result: ['alu>register', 'alu>memory', 'alu>flags'],
  condition: ['flags>control', 'register>control'],
  jump: ['control>register', 'register>register'],
  stack: ['register>memory', 'memory>register'],
  exchange: ['register>register', 'register>memory', 'memory>register'],
  vector: ['interrupt>control', 'memory>register'],
};

/** 命令の表のニーモニックの被演算子（`LD A,(IX+d)` → `A`・`(IX+d)`）。 */
function operandsOf(mnemonic: string): string[] {
  const text = mnemonic.split(' ')[1] ?? '';
  return text === '' ? [] : text.split(',');
}

/** 条件つきの分岐の条件（`JP NZ,nn` → `NZ`）。条件が無ければ undefined。 */
function conditionOf(mnemonic: string): string | undefined {
  const name = mnemonic.split(' ')[0] ?? '';
  const operands = operandsOf(mnemonic);
  const first = operands[0];
  const hasCondition = name === 'RET' ? operands.length === 1 : ['JP', 'JR', 'CALL'].includes(name) && operands.length === 2;
  return hasCondition && first !== undefined && first in CONDITION_FLAGS ? first : undefined;
}

/** 分岐が成立するか（実行前のフラグと B から。`DJNZ` は B を 1 減らして 0 でなければ）。 */
function branchTaken(mnemonic: string, before: Readonly<CpuState>): boolean {
  if (mnemonic.startsWith('DJNZ')) {
    return ((before.B - 1) & 0xFF) !== 0;
  }
  const condition = conditionOf(mnemonic);
  if (condition === undefined) {
    return true;
  }
  const flag = CONDITION_FLAGS[condition];
  const set = flag !== undefined && (before.F & FLAG_BITS[flag]) !== 0;
  return ['Z', 'C', 'PE', 'M'].includes(condition) ? set : !set;
}

/**
 * 命令が決めるフラグと理由、判定・演算に使うフラグ（`役目:フラグ:理由`）。Z80 のマニュアル（フラグの表）から書く
 * （src/explain/ とは別に書く。S2b-12）。
 */
function expectedFlags(mnemonic: string): string[] {
  const name = mnemonic.split(' ')[0] ?? '';
  const operands = operandsOf(mnemonic);
  const wide = /^(BC|DE|HL|SP|IX|IY)$/.test(operands[0] ?? '');
  const set = (reasons: Partial<Record<FlagName, string>>): string[] =>
    Object.entries(reasons).map(([flag, reason]) => `set:${flag}:${reason}`);
  const used = (...flags: FlagName[]): string[] => flags.map((flag) => `used:${flag}:operand`);
  const all = (reason: string): string[] => set({ S: reason, Z: reason, H: reason, PV: reason, N: reason, C: reason });
  const sz = { S: 'sign', Z: 'zero' };
  const add = { ...sz, H: 'half-carry', PV: 'overflow', N: 'fixed-reset', C: 'carry' };
  const subtract = { ...sz, H: 'half-borrow', PV: 'overflow', N: 'fixed-set', C: 'borrow' };
  const logic = (h: string) => ({ ...sz, H: h, PV: 'parity', N: 'fixed-reset', C: 'fixed-reset' });
  const shift = { ...sz, H: 'fixed-reset', PV: 'parity', N: 'fixed-reset', C: 'shifted-out' };
  const accumulatorShift = { H: 'fixed-reset', N: 'fixed-reset', C: 'shifted-out' };
  switch (name) {
    case 'ADD':
      return wide ? set({ H: 'half-carry', N: 'fixed-reset', C: 'carry' }) : set(add);
    case 'ADC':
      return [...used('C'), ...set(add)];
    case 'SUB':
    case 'CP':
    case 'NEG':
      return set(subtract);
    case 'SBC':
      return [...used('C'), ...set(subtract)];
    case 'AND':
      return set(logic('fixed-set'));
    case 'OR':
    case 'XOR':
      return set(logic('fixed-reset'));
    case 'INC':
      return wide ? [] : set({ ...sz, H: 'half-carry', PV: 'overflow', N: 'fixed-reset' });
    case 'DEC':
      return wide ? [] : set({ ...sz, H: 'half-borrow', PV: 'overflow', N: 'fixed-set' });
    case 'DAA':
      return [...used('N', 'H', 'C'), ...set({ ...sz, H: 'daa-adjust', PV: 'parity', C: 'daa-adjust' })];
    case 'CPL':
      return set({ H: 'fixed-set', N: 'fixed-set' });
    case 'SCF':
      return set({ H: 'fixed-reset', N: 'fixed-reset', C: 'fixed-set' });
    case 'CCF':
      return [...used('C'), ...set({ H: 'copied-carry', N: 'fixed-reset', C: 'complemented' })];
    case 'RLCA':
    case 'RRCA':
      return set(accumulatorShift);
    case 'RLA':
    case 'RRA':
      return [...used('C'), ...set(accumulatorShift)];
    case 'RLC':
    case 'RRC':
    case 'SLA':
    case 'SRA':
    case 'SLL':
    case 'SRL':
      return set(shift);
    case 'RL':
    case 'RR':
      return [...used('C'), ...set(shift)];
    case 'RLD':
    case 'RRD':
      return set({ ...sz, H: 'fixed-reset', PV: 'parity', N: 'fixed-reset' });
    case 'BIT':
      return set({ S: 'unspecified', Z: 'bit-zero', H: 'fixed-set', PV: 'unspecified', N: 'fixed-reset' });
    case 'IN':
      return operands.at(-1) === '(C)' ? set({ ...sz, H: 'fixed-reset', PV: 'parity', N: 'fixed-reset' }) : [];
    case 'LD':
      return operands[0] === 'A' && (operands[1] === 'I' || operands[1] === 'R')
        ? set({ ...sz, H: 'fixed-reset', PV: 'copied-iff2', N: 'fixed-reset' })
        : [];
    case 'LDI':
    case 'LDD':
    case 'LDIR':
    case 'LDDR':
      return set({ H: 'fixed-reset', PV: 'counter-not-zero', N: 'fixed-reset' });
    case 'CPI':
    case 'CPD':
    case 'CPIR':
    case 'CPDR':
      return set({ ...sz, H: 'half-borrow', PV: 'counter-not-zero', N: 'fixed-set' });
    case 'INI':
    case 'IND':
    case 'INIR':
    case 'INDR':
    case 'OUTI':
    case 'OUTD':
    case 'OTIR':
    case 'OTDR':
      return set({ Z: 'counter-zero', N: 'fixed-set' });
    case 'POP':
      return operands[0] === 'AF' ? all('loaded') : [];
    case 'EX':
      return operands[0] === 'AF' ? all('exchanged') : [];
    case 'JP':
    case 'JR':
    case 'CALL':
    case 'RET': {
      const condition = conditionOf(mnemonic);
      const flag = condition === undefined ? undefined : CONDITION_FLAGS[condition];
      return flag === undefined ? [] : [`used:${flag}:condition`];
    }
    default:
      return [];
  }
}

/** 16bit の値をメモリと読み書きする矢印の役目（メモリの番地の決め方と、命令の名前から）。 */
function wordRole(source: AddressSource, operation: string): DataFlow['role'] {
  switch (source.kind) {
    case 'interrupt-table':
      return 'vector';
    case 'immediate':
      return 'transfer';
    case 'register':
      return source.register !== 'SP' ? 'transfer' : operation === 'ex' ? 'exchange' : 'stack';
  }
}

/** 番地の領域（ボードのメモリの割り当て: 0x0000–0x3FFF が ROM、ほかは RAM）。 */
function areaOf(address: number): 'rom' | 'ram' {
  return address < 0x4000 ? 'rom' : 'ram';
}

function registerWidth(name: RegisterName): 8 | 16 {
  return /^(AF|BC|DE|HL|IX|IY|SP|PC)'?$/.test(name) ? 16 : 8;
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

  it('すべての並びで、書き先・フラグ・メモリ・I/O・分岐が記録と合う', () => {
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
        const executed = run(machine, { ...trialState(trial, random, machine), PC: origin });
        const instruction = executed.explanation.instruction;
        if (instruction === undefined) {
          failures.push(`[${executed.step.bytes.join(' ')}]: not an instruction`);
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
        const seen = outcomes.get(instruction.mnemonic) ?? new Set<string>();
        if (branch?.kind === 'jump' || branch?.kind === 'djnz') {
          seen.add(branch.taken ? 'taken' : 'not taken');
        } else if (branch?.kind === 'repeat' && branch.repeats) {
          seen.add(branch.repeating ? 'repeating' : 'ended');
          if (branch.found === true) {
            seen.add('found');
          }
        }
        outcomes.set(instruction.mnemonic, seen);
      }
    }

    expect(failures.slice(0, 20)).toEqual([]);
    expect(checked).toBe(sequences.length * TRIALS);

    // 5. 書き先が広すぎない: 挙げたレジスタ・状態は、どれかの回で実際に変わる
    //    （同じ値を書き戻す形を除く: 同じレジスタへの転送 11 形と、`AND A`・`OR A`）。
    const neverChanged = [...changedOutputs].flatMap(([mnemonic, outputs]) =>
      [...outputs].filter(([, changed]) => !changed).map(([key]) => `${mnemonic}: ${key}`),
    );
    const sameValue = neverChanged.filter((entry) => /^LD (\w+),\1: \1$|^(AND|OR) A: A$/.test(entry));
    expect(neverChanged).toEqual(sameValue);
    expect(sameValue.length).toBe(13);

    // 条件つきの命令は成立と不成立の両方を、くり返す形は続ける場合と終わる場合の両方を通った。
    // 比較のくり返し（CPIR・CPDR）は、見つかる場合も通った。
    const missing = [...outcomes].flatMap(([mnemonic, seen]) => {
      const expected = /^(JP|JR|CALL) (NZ|Z|NC|C|PO|PE|P|M),|^RET (NZ|Z|NC|C|PO|PE|P|M)$|^DJNZ/.test(mnemonic)
        ? ['taken', 'not taken']
        : /^(LDIR|LDDR|INIR|INDR|OTIR|OTDR)$/.test(mnemonic)
          ? ['repeating', 'ended']
          : /^(CPIR|CPDR)$/.test(mnemonic)
            ? ['repeating', 'ended', 'found']
            : [];
      return expected.filter((outcome) => !seen.has(outcome)).map((outcome) => `${mnemonic}: ${outcome}`);
    });
    expect(missing).toEqual([]);
    expect([...outcomes.keys()].filter((mnemonic) => /^(LDIR|CPDR|OTDR|DJNZ e|JR NZ,e|RET PE)$/.test(mnemonic))).toHaveLength(6);
  });
});

describe('番地の境目での突き合わせ（S2b-12）', () => {
  it('命令が 0xFFFF から 0x0000 へまたがる配置でも、すべての並びで記録と合う', () => {
    const random = createRandom(0x2B04);
    const machine = createMachine(random);
    const failures: string[] = [];
    let wrapped = 0;
    for (const sequence of tableSequences()) {
      for (const origin of [0xFFFF, 0xFFFE]) {
        for (let trial = 0; trial < 2; trial++) {
          const bytes = randomBytes(sequence, random);
          bytes.forEach((byte, at) => machine.memory.load((origin + at) & 0xFFFF, [byte]));
          const executed = run(machine, { ...trialState(trial, random, machine), PC: origin });
          const { explanation } = executed;
          if (explanation.instruction?.mnemonic !== sequence.info.mnemonic || explanation.bytes.join() !== bytes.join()) {
            failures.push(`${sequence.info.mnemonic} at ${origin}: not the instruction`);
            continue;
          }
          wrapped += origin + bytes.length > 0x10000 ? 1 : 0;
          for (const problem of mismatches(executed)) {
            failures.push(`${sequence.info.mnemonic} at ${origin} [${bytes.join(' ')}]: ${problem}`);
          }
        }
      }
    }
    expect(failures.slice(0, 20)).toEqual([]);
    // 0xFFFF からは 2 バイト以上の並び、0xFFFE からは 3 バイト以上の並びが、0x0000 へまたがる。
    expect(wrapped).toBeGreaterThan(1500);
  });

  it('16bit の値をメモリと読み書きする命令と割り込みの受け付け: 境目をまたぐときだけ、バイトごとの矢印に分ける', () => {
    // `(nn)`・スタック・`EX (SP)`・割り込みを、境目をまたぐ番地・またがない番地で（tests/helpers/explain-boundaries.ts）。
    const failures: string[] = [];
    const steps = boundarySteps();
    for (const { name, crossing, ...executed } of steps) {
      for (const problem of mismatches(executed)) {
        failures.push(`${name}: ${problem}`);
      }
      const split = executed.explanation.flows.some(
        (flow) =>
          flow.role !== 'fetch' &&
          flow.width === 8 &&
          (flow.from.kind === 'memory' || flow.to.kind === 'memory') &&
          [flow.from, flow.to].some((end) => end.kind === 'register' && registerWidth(end.name) === 16),
      );
      if (split !== crossing) {
        failures.push(`${name}: ${split ? 'split' : 'not split'}`);
      }
    }
    expect(failures.slice(0, 20)).toEqual([]);
    expect(steps.filter((item) => item.crossing).length).toBeGreaterThan(100);
    expect(steps.filter((item) => !item.crossing).length).toBeGreaterThan(200);
  });
});

describe('境目の値での突き合わせ', () => {
  /** `program` を、決めた状態で 1 命令実行して突き合わせる。 */
  function expectMatches(machine: TestMachine, program: readonly number[], state: Partial<CpuState>): void {
    machine.memory.load(0x8000, program);
    const executed = run(machine, { ...state, PC: 0x8000 });
    expect(mismatches(executed), `${program.join(' ')} ${JSON.stringify(state)}`).toEqual([]);
  }

  const BYTES = [0x00, 0x01, 0x0F, 0x10, 0x7F, 0x80, 0x81, 0xFE, 0xFF];
  const WORDS = [0x0000, 0x0001, 0x0FFF, 0x1000, 0x7FFF, 0x8000, 0xFFFE, 0xFFFF];

  it('飛び先が次の命令の番地と同じ分岐（JR・JP・CALL・RET・DJNZ）: 成立と不成立を、実行前のフラグ・B と照らす（S2b-12）', () => {
    const random = createRandom(0x2B54);
    const machine = createMachine(random);
    for (const flags of [0x00, 0xFF]) {
      const state = (): Partial<CpuState> => ({ ...randomState(random), F: flags, SP: 0x9000 });
      // JR e・JR cc,e（e = 0）。
      for (const opcode of [0x18, 0x20, 0x28, 0x30, 0x38]) {
        expectMatches(machine, [opcode, 0x00], state());
      }
      for (let condition = 0; condition < 8; condition++) {
        expectMatches(machine, [0xC2 | (condition << 3), 0x03, 0x80], state()); // JP cc,0x8003
        expectMatches(machine, [0xC4 | (condition << 3), 0x03, 0x80], state()); // CALL cc,0x8003
        machine.memory.load(0x9000, [0x01, 0x80]);
        expectMatches(machine, [0xC0 | (condition << 3)], state()); // RET cc（積んであるのは 0x8001）
      }
    }
    for (const b of [0x01, 0x02]) {
      expectMatches(machine, [0x10, 0x00], { ...randomState(random), B: b }); // DJNZ +0
    }
  });

  it('INC B・DEC B: 256 のすべての値', () => {
    const random = createRandom(0x2B50);
    const machine = createMachine(random);
    for (let value = 0; value < 0x100; value++) {
      for (const program of [[0x04], [0x05]]) {
        expectMatches(machine, program, { ...randomState(random), B: value });
      }
    }
  });

  it('DAA: A と N・H・C のすべての組', () => {
    const random = createRandom(0x2B51);
    const machine = createMachine(random);
    for (let a = 0; a < 0x100; a++) {
      for (let flags = 0; flags < 8; flags++) {
        // N（0x02）・H（0x10）・C（0x01）。
        const f = (flags & 1 ? 0x02 : 0) | (flags & 2 ? 0x10 : 0) | (flags & 4 ? 0x01 : 0);
        expectMatches(machine, [0x27], { ...randomState(random), A: a, F: f });
      }
    }
  });

  it('8bit の算術（ADD・ADC・SUB・SBC・CP A,B）: 境目の値の組と、C の両方', () => {
    const random = createRandom(0x2B52);
    const machine = createMachine(random);
    for (const a of BYTES) {
      for (const b of BYTES) {
        for (const carry of [0x00, 0x01]) {
          for (const opcode of [0x80, 0x88, 0x90, 0x98, 0xB8]) {
            expectMatches(machine, [opcode], { ...randomState(random), A: a, B: b, F: carry });
          }
        }
      }
    }
  });

  it('16bit の算術（ADD・ADC・SBC HL,BC）: 境目の値の組と、C の両方', () => {
    const random = createRandom(0x2B53);
    const machine = createMachine(random);
    for (const hl of WORDS) {
      for (const bc of WORDS) {
        for (const carry of [0x00, 0x01]) {
          for (const program of [[0x09], [0xED, 0x4A], [0xED, 0x42]]) {
            const state = { H: hl >> 8, L: hl & 0xFF, B: bc >> 8, C: bc & 0xFF, F: carry };
            expectMatches(machine, program, { ...randomState(random), ...state });
          }
        }
      }
    }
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
