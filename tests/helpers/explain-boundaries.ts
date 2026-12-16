// 番地の境目と割り込みの、決めた入力（docs/architecture.md S2b-8、S2b-12）。
//
// でたらめな状態の全並び（explain-sweep.ts）では、16bit のメモリの読み書きが ROM と RAM の境目
// （`0x3FFF`→`0x4000`、`0xFFFF`→`0x0000`）をまたぐことも、割り込みの受け付けも、まず起きない。
// そこで、16bit の値をメモリと読み書きする命令（`(nn)`・スタック・`EX (SP)`）と割り込みの受け付けを、境目を
// またぐ番地・またがない番地で、ROM と RAM の両方の置き場所から実行する。解析層の突き合わせ
// （tests/explain/consistency.test.ts）と、文（tests/ui/model/explain-text.test.ts）と図
// （tests/ui/model/flow-view.test.ts）の、全並びの見方に足して使う。

import { INTERRUPT_BUS_VALUE, STANDARD_MEMORY_MAP } from '../../src/core';
import type { CpuState, InterruptSource } from '../../src/core';
import { explainStep } from '../../src/explain';
import type { SweptStep } from './explain-sweep';
import { createRandom } from './explain-sweep';
import { createTestMachine } from './machine';
import type { TestMachine } from './machine';

export interface BoundaryCase {
  readonly name: string;
  readonly program: readonly number[];
  readonly origin: number;
  readonly state: Partial<CpuState>;
  readonly interrupts: InterruptSource | undefined;
  /** 16bit の値のメモリの読み書きが、ROM と RAM の境目をまたぐか。 */
  readonly crossing: boolean;
}

function area(address: number): 'rom' | 'ram' {
  return (address & 0xFFFF) < 0x4000 ? 'rom' : 'ram';
}

/** `address` と次の番地が、別の領域か。 */
export function crossesAreas(address: number): boolean {
  return area(address) !== area((address + 1) & 0xFFFF);
}

function hex(value: number, digits = 4): string {
  return `0x${value.toString(16).toUpperCase().padStart(digits, '0')}`;
}

/** レジスタは決めた値（どの値でも、境目の見方は変わらない）。 */
const BASE: Partial<CpuState> = {
  A: 0x2A, F: 0x00, B: 0x56, C: 0x78, D: 0x9A, E: 0xBC, H: 0x12, L: 0x34,
  IX: 0x1357, IY: 0x2468, I: 0x90, R: 0x00,
  IFF1: false, IFF2: false, IM: 0, halted: false, eiDelay: false, nmiPending: false,
};

/** 命令を置く場所: RAM と ROM（取り出しの矢印の元の箱が変わる）。 */
const ORIGINS = [0x8000, 0x1000];
/** 16bit の値の番地: またぐ 2 つと、そのそばのまたがない 4 つ。 */
const WORDS = [0x3FFF, 0xFFFF, 0x3FFE, 0x4000, 0xFFFE, 0x0000];
/** 積む前の SP: 積む 2 バイト（SP − 2 と SP − 1）が、またぐ 2 つと、またがない 4 つ。 */
const PUSH_SP = [0x4001, 0x0001, 0x4002, 0x4000, 0x0002, 0x0000];
/** 割り込みの受け付けの SP（積む 2 バイト）と、IM 2 の I（表の番地は I × 256 + データバスの値）。 */
const INTERRUPT_SP = [0x4001, 0x0001, 0x9000, 0x3000];
const IM2_I = [0x3F, 0xFF, 0x90, 0x20];

/** `(nn)` と 16bit のレジスタを読み書きする命令（オペコードまで。後ろに nn）。 */
const ABSOLUTE: readonly (readonly [string, readonly number[]])[] = [
  ['LD (nn),HL', [0x22]], ['LD HL,(nn)', [0x2A]],
  ['LD (nn),BC', [0xED, 0x43]], ['LD BC,(nn)', [0xED, 0x4B]],
  ['LD (nn),DE', [0xED, 0x53]], ['LD DE,(nn)', [0xED, 0x5B]],
  ['LD (nn),HL (ED)', [0xED, 0x63]], ['LD HL,(nn) (ED)', [0xED, 0x6B]],
  ['LD (nn),SP', [0xED, 0x73]], ['LD SP,(nn)', [0xED, 0x7B]],
  ['LD (nn),IX', [0xDD, 0x22]], ['LD IX,(nn)', [0xDD, 0x2A]],
  ['LD (nn),IY', [0xFD, 0x22]], ['LD IY,(nn)', [0xFD, 0x2A]],
];

/** 積む命令（`CALL Z` は Z = 1 で成立させる）。 */
const PUSHING: readonly (readonly [string, readonly number[], Partial<CpuState>])[] = [
  ['PUSH BC', [0xC5], {}], ['PUSH DE', [0xD5], {}], ['PUSH HL', [0xE5], {}], ['PUSH AF', [0xF5], {}],
  ['PUSH IX', [0xDD, 0xE5], {}], ['PUSH IY', [0xFD, 0xE5], {}],
  ['CALL nn', [0xCD, 0x00, 0x90], {}], ['CALL Z,nn', [0xCC, 0x00, 0x90], { F: 0x40 }],
  ...Array.from({ length: 8 }, (_, index) => [`RST ${hex(index * 8, 2)}`, [0xC7 | (index << 3)], {}] as const),
];

/** スタックから読む命令と、スタックと入れ替える命令（`RET Z` は Z = 1 で成立させる。`RETN` は IFF2 = 1）。 */
const POPPING: readonly (readonly [string, readonly number[], Partial<CpuState>])[] = [
  ['POP BC', [0xC1], {}], ['POP DE', [0xD1], {}], ['POP HL', [0xE1], {}], ['POP AF', [0xF1], {}],
  ['POP IX', [0xDD, 0xE1], {}], ['POP IY', [0xFD, 0xE1], {}],
  ['RET', [0xC9], {}], ['RET Z', [0xC8], { F: 0x40 }], ['RETI', [0xED, 0x4D], {}], ['RETN', [0xED, 0x45], { IFF2: true }],
  ['EX (SP),HL', [0xE3], {}], ['EX (SP),IX', [0xDD, 0xE3], {}], ['EX (SP),IY', [0xFD, 0xE3], {}],
];

/** 番地の境目と割り込みの、決めた入力のすべて。 */
export function boundaryCases(): BoundaryCase[] {
  const cases: BoundaryCase[] = [];
  const instruction = (name: string, program: readonly number[], origin: number, state: Partial<CpuState>, crossing: boolean): void => {
    cases.push({ name: `${name} at ${hex(origin)}`, program, origin, state: { ...BASE, ...state }, interrupts: undefined, crossing });
  };
  for (const origin of ORIGINS) {
    for (const [name, opcode] of ABSOLUTE) {
      for (const nn of WORDS) {
        instruction(`${name.replace('nn', hex(nn))}`, [...opcode, nn & 0xFF, nn >> 8], origin, {}, crossesAreas(nn));
      }
    }
    for (const [name, program, state] of PUSHING) {
      for (const sp of PUSH_SP) {
        instruction(`${name} (SP = ${hex(sp)})`, program, origin, { ...state, SP: sp }, crossesAreas(sp - 2));
      }
    }
    for (const [name, program, state] of POPPING) {
      for (const sp of WORDS) {
        instruction(`${name} (SP = ${hex(sp)})`, program, origin, { ...state, SP: sp }, crossesAreas(sp));
      }
    }
  }
  for (const halted of [false, true]) {
    for (const sp of INTERRUPT_SP) {
      const pushes = crossesAreas(sp - 2);
      const base = { ...BASE, SP: sp, halted };
      const tail = `SP = ${hex(sp)}${halted ? ', halted' : ''}`;
      for (const busValue of [0xFF, 0xC7]) {
        cases.push({
          name: `INT IM 0 (bus ${hex(busValue, 2)}, ${tail})`,
          program: [0x00], origin: 0x8000, state: { ...base, IFF1: true, IFF2: true, IM: 0 },
          interrupts: { intRequested: true, busValue }, crossing: pushes,
        });
      }
      cases.push({
        name: `INT IM 1 (${tail})`,
        program: [0x00], origin: 0x8000, state: { ...base, IFF1: true, IFF2: true, IM: 1 },
        interrupts: { intRequested: true, busValue: INTERRUPT_BUS_VALUE }, crossing: pushes,
      });
      for (const i of IM2_I) {
        const table = (i << 8) | INTERRUPT_BUS_VALUE;
        cases.push({
          name: `INT IM 2 (I = ${hex(i, 2)}, ${tail})`,
          program: [0x00], origin: 0x8000, state: { ...base, I: i, IFF1: true, IFF2: true, IM: 2 },
          interrupts: { intRequested: true, busValue: INTERRUPT_BUS_VALUE }, crossing: pushes || crossesAreas(table),
        });
      }
      cases.push({
        name: `NMI (${tail})`,
        program: [0x00], origin: 0x8000, state: { ...base, IFF1: true, IFF2: true, nmiPending: true },
        interrupts: undefined, crossing: pushes,
      });
    }
  }
  return cases;
}

/** メモリとポートの入力を埋める、決まった種のでたらめな値（どのマシンも同じ）。 */
const FILL = (() => {
  const random = createRandom(0x2B60);
  return {
    memory: Array.from({ length: 0x10000 }, () => random(0x100)),
    ports: Array.from({ length: 0x100 }, () => random(0x100)),
  };
})();

/** ボードと同じ ROM と RAM の割り当てで、メモリとポートの入力を `FILL` で埋めたマシン。 */
export function boundaryMachine(interrupts: InterruptSource | undefined): TestMachine {
  const machine = createTestMachine({ regions: STANDARD_MEMORY_MAP, interrupts });
  machine.memory.load(0x0000, FILL.memory);
  FILL.ports.forEach((value, port) => machine.ioDevice.setInput(port, value));
  return machine;
}

/** 決めた入力を 1 つずつ実行して説明する（全並びの見方に足す。`before` は実行前の状態）。 */
export function boundarySteps(): (SweptStep & { readonly name: string; readonly crossing: boolean; readonly before: CpuState })[] {
  return boundaryCases().map((boundary) => {
    const machine = boundaryMachine(boundary.interrupts);
    machine.memory.load(boundary.origin, boundary.program);
    machine.cpu.setState({ ...boundary.state, PC: boundary.origin });
    const before = machine.state();
    const step = machine.step();
    const after = machine.state();
    return { name: boundary.name, crossing: boundary.crossing, before, step, after, explanation: explainStep(step, after) };
  });
}
