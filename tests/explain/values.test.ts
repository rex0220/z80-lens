// 代表の命令を、決めた値で確かめる（docs/architecture.md S2b-8 の「explain の値」）。

import { describe, expect, it } from 'vitest';
import { Board, STANDARD_MEMORY_MAP } from '../../src/core';
import type { CpuState, InterruptSource } from '../../src/core';
import { explainStep } from '../../src/explain';
import type { StepExplanation } from '../../src/explain';
import { createTestMachine } from '../helpers/machine';

interface Setup {
  program: number[];
  origin?: number;
  state?: Partial<CpuState>;
  memory?: [number, number[]][];
  inputs?: [number, number][];
  interrupts?: InterruptSource;
}

function explain(setup: Setup): StepExplanation {
  const origin = setup.origin ?? 0x8000;
  const machine = createTestMachine({
    regions: STANDARD_MEMORY_MAP,
    program: setup.program,
    origin,
    state: setup.state,
    interrupts: setup.interrupts,
  });
  for (const [address, bytes] of setup.memory ?? []) {
    machine.memory.load(address, bytes);
  }
  for (const [port, value] of setup.inputs ?? []) {
    machine.ioDevice.setInput(port, value);
  }
  const step = machine.step();
  return explainStep(step, machine.state());
}

/** 取り出しの矢印を除いた矢印。 */
function dataFlows(explanation: StepExplanation): StepExplanation['flows'] {
  return explanation.flows.filter((flow) => flow.role !== 'fetch');
}

describe('転送', () => {
  it('LD (IX+d),n: 即値を、IX + 変位の番地へ書く', () => {
    const result = explain({ program: [0xDD, 0x36, 0xFE, 0x2A], state: { IX: 0x9000 }, memory: [[0x8FFE, [0x11]]] });
    expect(result.instruction).toEqual({
      text: 'LD (IX-0x02),0x2A',
      mnemonic: 'LD (IX+d),n',
      group: 'load8',
      operation: 'ld',
      branch: undefined,
    });
    const place = {
      kind: 'memory',
      address: 0x8FFE,
      area: 'ram',
      source: { kind: 'register', register: 'IX', base: 0x9000, displacement: -2 },
    };
    expect(result.inputs).toEqual([{ place: { kind: 'immediate' }, value: 0x2A, width: 8 }]);
    expect(result.outputs).toEqual([
      {
        place,
        oldValue: 0x11,
        newValue: 0x2A,
        width: 8,
        writeStatus: 'written',
        bytes: [{ address: 0x8FFE, area: 'ram', oldValue: 0x11, newValue: 0x2A, status: 'written' }],
      },
    ]);
    expect(result.flows.filter((flow) => flow.role === 'fetch').map((flow) => flow.value)).toEqual([
      0xDD, 0x36, 0xFE, 0x2A,
    ]);
    expect(dataFlows(result)).toEqual([
      { from: { kind: 'control' }, to: { kind: 'memory', address: 0x8FFE, area: 'ram' }, value: 0x2A, width: 8, role: 'transfer' },
    ]);
    expect(result.flags).toEqual([]);
  });

  it('LD (nn),A: ROM の番地へは書けない（書けなかったことを writeStatus で示す）', () => {
    const result = explain({ program: [0x32, 0x00, 0x10], state: { A: 0x55 }, memory: [[0x1000, [0x99]]] });
    expect(result.outputs).toEqual([
      {
        place: { kind: 'memory', address: 0x1000, area: 'rom', source: { kind: 'immediate' } },
        oldValue: 0x99,
        newValue: 0x55,
        width: 8,
        writeStatus: 'rom-protected',
        bytes: [{ address: 0x1000, area: 'rom', oldValue: 0x99, newValue: 0x55, status: 'rom-protected' }],
      },
    ]);
  });

  it('LD (nn),HL: 上位バイトだけ書けなかったときも、書けなかった理由とバイトごとの書き込みを示す（0xFFFF の次は 0x0000）', () => {
    const result = explain({ program: [0x22, 0xFF, 0xFF], state: { H: 0x12, L: 0x34 }, memory: [[0x0000, [0xAA]], [0xFFFF, [0xBB]]] });
    expect(result.outputs).toEqual([
      {
        place: { kind: 'memory', address: 0xFFFF, area: 'ram', source: { kind: 'immediate' } },
        oldValue: 0xAABB,
        newValue: 0x1234,
        width: 16,
        writeStatus: 'rom-protected',
        bytes: [
          { address: 0xFFFF, area: 'ram', oldValue: 0xBB, newValue: 0x34, status: 'written' },
          { address: 0x0000, area: 'rom', oldValue: 0xAA, newValue: 0x12, status: 'rom-protected' },
        ],
      },
    ]);
    // 2 バイトの箱が違う（RAM と ROM）ので、矢印はバイトごとの 2 本（S2b-12）。
    expect(dataFlows(result)).toEqual([
      { from: { kind: 'register', name: 'HL' }, to: { kind: 'memory', address: 0xFFFF, area: 'ram' }, value: 0x34, width: 8, role: 'transfer' },
      { from: { kind: 'register', name: 'HL' }, to: { kind: 'memory', address: 0x0000, area: 'rom' }, value: 0x12, width: 8, role: 'transfer' },
    ]);
  });

  it('LD (nn),HL: 下位バイトだけ書けなかったとき（0x3FFF の次は RAM の 0x4000）', () => {
    const result = explain({ program: [0x22, 0xFF, 0x3F], state: { H: 0x12, L: 0x34 }, memory: [[0x3FFF, [0xAA, 0xBB]]] });
    expect(result.outputs[0]).toMatchObject({
      writeStatus: 'rom-protected',
      bytes: [
        { address: 0x3FFF, area: 'rom', oldValue: 0xAA, newValue: 0x34, status: 'rom-protected' },
        { address: 0x4000, area: 'ram', oldValue: 0xBB, newValue: 0x12, status: 'written' },
      ],
    });
    expect(dataFlows(result).map((flow) => [flow.to, flow.value, flow.width])).toEqual([
      [{ kind: 'memory', address: 0x3FFF, area: 'rom' }, 0x34, 8],
      [{ kind: 'memory', address: 0x4000, area: 'ram' }, 0x12, 8],
    ]);
  });

  it('LD HL,(nn): 2 バイトの箱が違う（ROM と RAM）ときは、読み出しの矢印もバイトごと', () => {
    const result = explain({ program: [0x2A, 0xFF, 0x3F], memory: [[0x3FFF, [0x34, 0x12]]] });
    expect(result.inputs).toEqual([
      { place: { kind: 'memory', address: 0x3FFF, area: 'rom', source: { kind: 'immediate' } }, value: 0x1234, width: 16 },
    ]);
    expect(dataFlows(result)).toEqual([
      { from: { kind: 'memory', address: 0x3FFF, area: 'rom' }, to: { kind: 'register', name: 'HL' }, value: 0x34, width: 8, role: 'transfer' },
      { from: { kind: 'memory', address: 0x4000, area: 'ram' }, to: { kind: 'register', name: 'HL' }, value: 0x12, width: 8, role: 'transfer' },
    ]);
  });

  it('LD (nn),HL: 2 バイトとも RAM なら、矢印は 16bit の 1 本', () => {
    const result = explain({ program: [0x22, 0x00, 0x90], state: { H: 0x12, L: 0x34 } });
    expect(result.outputs[0]?.bytes?.map((byte) => byte.status)).toEqual(['written', 'written']);
    expect(dataFlows(result)).toEqual([
      { from: { kind: 'register', name: 'HL' }, to: { kind: 'memory', address: 0x9000, area: 'ram' }, value: 0x1234, width: 16, role: 'transfer' },
    ]);
  });

  it('LD HL,(nn): 2 バイトを下位が先で読む', () => {
    const result = explain({ program: [0x2A, 0x00, 0x90], memory: [[0x9000, [0x34, 0x12]]] });
    expect(result.inputs).toEqual([
      { place: { kind: 'memory', address: 0x9000, area: 'ram', source: { kind: 'immediate' } }, value: 0x1234, width: 16 },
    ]);
    expect(result.outputs.map((output) => [output.place, output.newValue])).toEqual([
      [{ kind: 'register', name: 'HL' }, 0x1234],
    ]);
  });

  it('LD A,I: P/V は IFF2 の写し、S・Z は読んだ値、H・N は 0', () => {
    const result = explain({ program: [0xED, 0x57], state: { I: 0x80, IFF2: true, F: 0x00 } });
    expect(result.flags).toEqual([
      { flag: 'S', value: 1, changed: true, role: 'set', reason: 'sign' },
      { flag: 'Z', value: 0, changed: false, role: 'set', reason: 'zero' },
      { flag: 'H', value: 0, changed: false, role: 'set', reason: 'fixed-reset' },
      { flag: 'PV', value: 1, changed: true, role: 'set', reason: 'copied-iff2' },
      { flag: 'N', value: 0, changed: false, role: 'set', reason: 'fixed-reset' },
    ]);
  });

  it('LD A,R: 読む R は、この命令の取り出しで進んだ後の値', () => {
    const result = explain({ program: [0xED, 0x5F], state: { R: 0x7F } });
    expect(result.inputs).toEqual([{ place: { kind: 'register', name: 'R' }, value: 0x01, width: 8 }]);
    expect(result.outputs[0]?.newValue).toBe(0x01);
  });
});

describe('スタックと交換', () => {
  it('PUSH BC: SP を 2 減らした番地へ積む', () => {
    const result = explain({ program: [0xC5], state: { B: 0x12, C: 0x34, SP: 0x9000 } });
    const stack = {
      kind: 'memory',
      address: 0x8FFE,
      area: 'ram',
      source: { kind: 'register', register: 'SP', base: 0x8FFE, displacement: undefined },
    };
    expect(result.outputs.map((output) => [output.place, output.newValue])).toEqual([
      [stack, 0x1234],
      [{ kind: 'register', name: 'SP' }, 0x8FFE],
    ]);
    expect(dataFlows(result)).toEqual([
      { from: { kind: 'register', name: 'BC' }, to: { kind: 'memory', address: 0x8FFE, area: 'ram' }, value: 0x1234, width: 16, role: 'stack' },
    ]);
  });

  it('POP AF: 6 つのフラグをスタックから読み込む', () => {
    const result = explain({ program: [0xF1], state: { SP: 0x9000, F: 0x00 }, memory: [[0x9000, [0xC5, 0x77]]] });
    expect(result.flags.map((flag) => [flag.flag, flag.value, flag.reason])).toEqual([
      ['S', 1, 'loaded'],
      ['Z', 1, 'loaded'],
      ['H', 0, 'loaded'],
      ['PV', 1, 'loaded'],
      ['N', 0, 'loaded'],
      ['C', 1, 'loaded'],
    ]);
  });

  it('EX (SP),IX: スタックの一番上と IX を入れ替える（SP は動かない）', () => {
    const result = explain({
      program: [0xDD, 0xE3],
      state: { IX: 0xABCD, SP: 0x9000 },
      memory: [[0x9000, [0x34, 0x12]]],
    });
    expect(result.outputs.map((output) => [output.place.kind, output.oldValue, output.newValue])).toEqual([
      ['register', 0xABCD, 0x1234],
      ['memory', 0x1234, 0xABCD],
    ]);
    expect(dataFlows(result).map((flow) => [flow.from.kind, flow.to.kind, flow.value, flow.role])).toEqual([
      ['memory', 'register', 0x1234, 'exchange'],
      ['register', 'memory', 0xABCD, 'exchange'],
    ]);
  });

  it("EX AF,AF': フラグは裏の F' から来る", () => {
    const result = explain({ program: [0x08], state: { F: 0x00, F_: 0x41 } });
    expect(result.flags.filter((flag) => flag.value === 1).map((flag) => flag.flag)).toEqual(['Z', 'C']);
    expect(result.flags.every((flag) => flag.reason === 'exchanged')).toBe(true);
  });
});

describe('分岐', () => {
  it('JR e: 後ろへの変位（飛び先は次の命令の番地 + e）', () => {
    const result = explain({ program: [0x18, 0xFE] });
    expect(result.instruction?.branch).toEqual({ kind: 'jump', condition: undefined, taken: true, target: 0x8000 });
    expect(result.inputs).toEqual([{ place: { kind: 'immediate' }, value: 0xFE, width: 8 }]);
  });

  it('JP Z,nn: 判定に使った Z を挙げる（不成立なら PC を書かない）', () => {
    const result = explain({ program: [0xCA, 0x34, 0x12], state: { F: 0x00 } });
    expect(result.instruction?.branch).toEqual({ kind: 'jump', condition: 'Z', taken: false, target: 0x1234 });
    expect(result.flags).toEqual([{ flag: 'Z', value: 0, changed: false, role: 'used', reason: 'condition' }]);
    expect(result.outputs).toEqual([]);
  });

  it('DJNZ: B が 0 にならなければ飛ぶ', () => {
    const taken = explain({ program: [0x10, 0x10], state: { B: 0x02 } });
    expect(taken.instruction?.branch).toEqual({ kind: 'djnz', counter: 0x01, taken: true, target: 0x8012 });
    expect(taken.tStates).toBe(13);
    const ended = explain({ program: [0x10, 0x10], state: { B: 0x01 } });
    expect(ended.instruction?.branch).toEqual({ kind: 'djnz', counter: 0x00, taken: false, target: 0x8012 });
    expect(ended.outputs.map((output) => output.place)).toEqual([{ kind: 'register', name: 'B' }]);
    expect(ended.tStates).toBe(8);
  });

  it('CALL nn: 戻り先を積んで飛ぶ', () => {
    const result = explain({ program: [0xCD, 0x00, 0x90], state: { SP: 0xA000 } });
    expect(result.instruction?.branch).toEqual({ kind: 'jump', condition: undefined, taken: true, target: 0x9000 });
    expect(result.inputs.map((input) => [input.place, input.value])).toEqual([
      [{ kind: 'immediate' }, 0x9000],
      [{ kind: 'register', name: 'PC' }, 0x8003],
    ]);
    expect(result.outputs.map((output) => [output.place.kind, output.newValue])).toEqual([
      ['memory', 0x8003],
      ['register', 0x9FFE],
      ['register', 0x9000],
    ]);
  });

  it('RET NZ の不成立: 戻り先を読まない（飛び先は undefined）', () => {
    const result = explain({ program: [0xC0], state: { F: 0x40, SP: 0x9000 } });
    expect(result.instruction?.branch).toEqual({ kind: 'jump', condition: 'NZ', taken: false, target: undefined });
    expect(result.inputs).toEqual([]);
    expect(result.outputs).toEqual([]);
    expect(result.tStates).toBe(5);
  });

  it('RETN: 戻り、IFF1 を IFF2 から戻す', () => {
    const result = explain({
      program: [0xED, 0x45],
      state: { SP: 0x9000, IFF1: false, IFF2: true },
      memory: [[0x9000, [0x00, 0x50]]],
    });
    expect(result.instruction?.branch).toEqual({ kind: 'jump', condition: undefined, taken: true, target: 0x5000 });
    expect(result.outputs.map((output) => [output.place, output.oldValue, output.newValue])).toEqual([
      [{ kind: 'register', name: 'PC' }, 0x8000, 0x5000],
      [{ kind: 'register', name: 'SP' }, 0x9000, 0x9002],
      [{ kind: 'cpu-state', name: 'IFF1' }, 0, 1],
    ]);
  });

  it('RST 0x38: 戻り先を積んで 0x0038 へ', () => {
    const result = explain({ program: [0xFF], state: { SP: 0x9000 } });
    expect(result.instruction?.branch).toEqual({ kind: 'jump', condition: undefined, taken: true, target: 0x0038 });
  });
});

describe('入出力と制御', () => {
  it('IN B,(C): 読んだ値で S・Z・P/V（パリティ）を決め、H・N は 0', () => {
    const result = explain({ program: [0xED, 0x40], state: { C: 0x11, F: 0xFF }, inputs: [[0x11, 0x00]] });
    expect(result.inputs).toEqual([
      { place: { kind: 'io', port: 0x11, device: 'dip-switch', source: 'C' }, value: 0x00, width: 8 },
    ]);
    expect(result.flags.map((flag) => [flag.flag, flag.value, flag.changed, flag.reason])).toEqual([
      ['S', 0, true, 'sign'],
      ['Z', 1, false, 'zero'],
      ['H', 0, true, 'fixed-reset'],
      ['PV', 1, false, 'parity'],
      ['N', 0, true, 'fixed-reset'],
    ]);
  });

  it('OUT (n),A: ポートには前の値が無い（oldValue は undefined）', () => {
    const result = explain({ program: [0xD3, 0x10], state: { A: 0x0F } });
    expect(result.outputs).toEqual([
      {
        place: { kind: 'io', port: 0x10, device: 'led', source: 'immediate' },
        oldValue: undefined,
        newValue: 0x0F,
        width: 8,
        writeStatus: undefined,
      },
    ]);
    expect(dataFlows(result)).toEqual([
      { from: { kind: 'register', name: 'A' }, to: { kind: 'io', port: 0x10, device: 'led' }, value: 0x0F, width: 8, role: 'transfer' },
    ]);
  });

  it('DI: IFF1 と IFF2 を 0 にする', () => {
    const result = explain({ program: [0xF3], state: { IFF1: true, IFF2: true } });
    expect(result.outputs.map((output) => [output.place, output.oldValue, output.newValue])).toEqual([
      [{ kind: 'cpu-state', name: 'IFF1' }, 1, 0],
      [{ kind: 'cpu-state', name: 'IFF2' }, 1, 0],
    ]);
  });

  it('HALT: 止まる', () => {
    const result = explain({ program: [0x76] });
    expect(result.outputs.map((output) => [output.place, output.newValue])).toEqual([
      [{ kind: 'cpu-state', name: 'halted' }, 1],
    ]);
  });
});

/** フラグを `[名前, 値, 役目, 理由]` の並びにする。 */
function flagsOf(explanation: StepExplanation): [string, number, string, string][] {
  return explanation.flags.map((flag) => [flag.flag, flag.value, flag.role, flag.reason]);
}

describe('演算', () => {
  it('ADD A,B: ハーフキャリーとオーバーフロー', () => {
    const result = explain({ program: [0x80], state: { A: 0x7F, B: 0x01, F: 0x00 } });
    expect(result.instruction?.group).toBe('alu8');
    expect(result.inputs.map((input) => [input.place, input.value])).toEqual([
      [{ kind: 'register', name: 'A' }, 0x7F],
      [{ kind: 'register', name: 'B' }, 0x01],
    ]);
    expect(result.outputs.map((output) => [output.place, output.oldValue, output.newValue])).toEqual([
      [{ kind: 'register', name: 'A' }, 0x7F, 0x80],
    ]);
    expect(flagsOf(result)).toEqual([
      ['S', 1, 'set', 'sign'],
      ['Z', 0, 'set', 'zero'],
      ['H', 1, 'set', 'half-carry'],
      ['PV', 1, 'set', 'overflow'],
      ['N', 0, 'set', 'fixed-reset'],
      ['C', 0, 'set', 'carry'],
    ]);
    expect(dataFlows(result).map((flow) => [flow.from.kind, flow.to.kind, flow.value, flow.role])).toEqual([
      ['register', 'alu', 0x7F, 'operand'],
      ['register', 'alu', 0x01, 'operand'],
      ['alu', 'register', 0x80, 'result'],
      ['alu', 'flags', 0x94, 'result'],
    ]);
  });

  it('CP n: A は変えず、フラグだけを決める', () => {
    const result = explain({ program: [0xFE, 0x10], state: { A: 0x10 } });
    expect(result.outputs).toEqual([]);
    expect(result.flags.find((flag) => flag.flag === 'Z')).toMatchObject({ value: 1, reason: 'zero' });
    expect(result.flags.find((flag) => flag.flag === 'N')).toMatchObject({ value: 1, reason: 'fixed-set' });
  });

  it('SBC HL,DE: C を演算に使い、12 ビット目からの桁借りを H にする', () => {
    const result = explain({ program: [0xED, 0x52], state: { H: 0x10, L: 0x00, D: 0x00, E: 0x01, F: 0x01 } });
    expect(result.outputs.map((output) => [output.place, output.newValue])).toEqual([
      [{ kind: 'register', name: 'HL' }, 0x0FFE],
    ]);
    expect(flagsOf(result)).toEqual([
      ['C', 1, 'used', 'operand'],
      ['S', 0, 'set', 'sign'],
      ['Z', 0, 'set', 'zero'],
      ['H', 1, 'set', 'half-borrow'],
      ['PV', 0, 'set', 'overflow'],
      ['N', 1, 'set', 'fixed-set'],
      ['C', 0, 'set', 'borrow'],
    ]);
  });

  it('ADD HL,BC: S・Z・P/V は変えない', () => {
    const result = explain({ program: [0x09], state: { H: 0x0F, L: 0xFF, B: 0x00, C: 0x01 } });
    expect(flagsOf(result)).toEqual([
      ['H', 1, 'set', 'half-carry'],
      ['N', 0, 'set', 'fixed-reset'],
      ['C', 0, 'set', 'carry'],
    ]);
  });

  it('INC (HL): ROM の番地へは書けない', () => {
    const result = explain({ program: [0x34], state: { H: 0x10, L: 0x00 }, memory: [[0x1000, [0x0F]]] });
    expect(result.outputs).toEqual([
      {
        place: {
          kind: 'memory',
          address: 0x1000,
          area: 'rom',
          source: { kind: 'register', register: 'HL', base: 0x1000, displacement: undefined },
        },
        oldValue: 0x0F,
        newValue: 0x10,
        width: 8,
        writeStatus: 'rom-protected',
        bytes: [{ address: 0x1000, area: 'rom', oldValue: 0x0F, newValue: 0x10, status: 'rom-protected' }],
      },
    ]);
    expect(result.flags.find((flag) => flag.flag === 'H')).toMatchObject({ value: 1, reason: 'half-carry' });
  });

  it('DAA: 足し算の後の下の桁を補正する（N・H・C を判断に使う）', () => {
    const result = explain({ program: [0x27], state: { A: 0x3C, F: 0x00 } });
    expect(result.outputs.map((output) => output.newValue)).toEqual([0x42]);
    expect(flagsOf(result)).toEqual([
      ['N', 0, 'used', 'operand'],
      ['H', 0, 'used', 'operand'],
      ['C', 0, 'used', 'operand'],
      ['S', 0, 'set', 'sign'],
      ['Z', 0, 'set', 'zero'],
      ['H', 1, 'set', 'daa-adjust'],
      ['PV', 1, 'set', 'parity'],
      ['C', 0, 'set', 'daa-adjust'],
    ]);
    expect(dataFlows(result).map((flow) => [flow.from.kind, flow.to.kind, flow.value])).toEqual([
      ['register', 'alu', 0x3C],
      ['flags', 'alu', 0],
      ['flags', 'alu', 0],
      ['flags', 'alu', 0],
      ['alu', 'register', 0x42],
      ['alu', 'flags', 0x14],
    ]);
  });

  it('CCF: C を反転し、前の C を H に写す', () => {
    const result = explain({ program: [0x3F], state: { F: 0x01 } });
    expect(flagsOf(result)).toEqual([
      ['C', 1, 'used', 'operand'],
      ['H', 1, 'set', 'copied-carry'],
      ['N', 0, 'set', 'fixed-reset'],
      ['C', 0, 'set', 'complemented'],
    ]);
  });

  it('NEG: 0 - A', () => {
    const result = explain({ program: [0xED, 0x44], state: { A: 0x80 } });
    expect(result.outputs.map((output) => output.newValue)).toEqual([0x80]);
    expect(result.flags.find((flag) => flag.flag === 'PV')).toMatchObject({ value: 1, reason: 'overflow' });
    expect(result.flags.find((flag) => flag.flag === 'C')).toMatchObject({ value: 1, reason: 'borrow' });
  });
});

describe('ローテート・シフトとビット', () => {
  it('RL C: 実行前の C を bit 0 へ入れ、押し出した bit 7 を C にする', () => {
    const result = explain({ program: [0xCB, 0x11], state: { C: 0x80, F: 0x01 } });
    expect(result.outputs.map((output) => [output.place, output.newValue])).toEqual([
      [{ kind: 'register', name: 'C' }, 0x01],
    ]);
    expect(flagsOf(result)[0]).toEqual(['C', 1, 'used', 'operand']);
    expect(result.flags.at(-1)).toMatchObject({ flag: 'C', value: 1, role: 'set', reason: 'shifted-out' });
  });

  it('RLCA: S・Z・P/V は変えない', () => {
    const result = explain({ program: [0x07], state: { A: 0x81 } });
    expect(flagsOf(result)).toEqual([
      ['H', 0, 'set', 'fixed-reset'],
      ['N', 0, 'set', 'fixed-reset'],
      ['C', 1, 'set', 'shifted-out'],
    ]);
  });

  it('RLD: A の下の桁と (HL) の 2 桁を左へ 1 桁回す', () => {
    const result = explain({ program: [0xED, 0x6F], state: { A: 0x12, H: 0x90, L: 0x00 }, memory: [[0x9000, [0x34]]] });
    expect(result.outputs.map((output) => [output.place.kind, output.newValue])).toEqual([
      ['register', 0x13],
      ['memory', 0x42],
    ]);
  });

  it('BIT 7,(IX+d): S と P/V は、マニュアルが決めていない（この CPU の値）', () => {
    const result = explain({ program: [0xDD, 0xCB, 0x05, 0x7E], state: { IX: 0x9000 }, memory: [[0x9005, [0x80]]] });
    expect(result.instruction?.text).toBe('BIT 7,(IX+0x05)');
    expect(result.outputs).toEqual([]);
    expect(flagsOf(result)).toEqual([
      ['S', 1, 'set', 'unspecified'],
      ['Z', 0, 'set', 'bit-zero'],
      ['H', 1, 'set', 'fixed-set'],
      ['PV', 0, 'set', 'unspecified'],
      ['N', 0, 'set', 'fixed-reset'],
    ]);
  });

  it('SET 3,B: フラグは変えない', () => {
    const result = explain({ program: [0xCB, 0xD8], state: { B: 0x00 } });
    expect(result.outputs.map((output) => output.newValue)).toEqual([0x08]);
    expect(result.flags).toEqual([]);
  });
});

describe('ブロック', () => {
  it('LDIR: BC が 0 でなければ、PC を命令の先頭へ戻して続ける', () => {
    const result = explain({
      program: [0xED, 0xB0],
      state: { H: 0x90, L: 0x00, D: 0xA0, E: 0x00, B: 0x00, C: 0x02 },
      memory: [[0x9000, [0x5A]]],
    });
    expect(result.instruction?.branch).toEqual({
      kind: 'repeat',
      counterRegister: 'BC',
      counter: 0x0001,
      found: undefined,
      repeats: true,
      repeating: true,
    });
    expect(result.tStates).toBe(21);
    expect(result.outputs.map((output) => [output.place.kind, output.newValue])).toEqual([
      ['memory', 0x5A],
      ['register', 0x9001],
      ['register', 0xA001],
      ['register', 0x0001],
    ]);
    expect(dataFlows(result).map((flow) => [flow.from.kind, flow.to.kind, flow.value, flow.role])).toEqual([
      ['memory', 'memory', 0x5A, 'transfer'],
      ['register', 'control', 0x0001, 'condition'],
      ['control', 'register', 0x8000, 'jump'],
    ]);
    expect(result.flags.find((flag) => flag.flag === 'PV')).toMatchObject({ value: 1, reason: 'counter-not-zero' });
  });

  it('LDIR: BC が 0 になったら終わる', () => {
    const result = explain({ program: [0xED, 0xB0], state: { H: 0x90, L: 0x00, D: 0xA0, E: 0x00, B: 0x00, C: 0x01 } });
    expect(result.instruction?.branch).toMatchObject({ counter: 0, repeating: false });
    expect(result.tStates).toBe(16);
    expect(result.flags.find((flag) => flag.flag === 'PV')).toMatchObject({ value: 0, reason: 'counter-not-zero' });
  });

  it('CPIR: 見つかったら、BC が残っていても終わる', () => {
    const result = explain({
      program: [0xED, 0xB1],
      state: { A: 0x42, H: 0x90, L: 0x00, B: 0x00, C: 0x05 },
      memory: [[0x9000, [0x42]]],
    });
    expect(result.instruction?.branch).toEqual({
      kind: 'repeat',
      counterRegister: 'BC',
      counter: 0x0004,
      found: true,
      repeats: true,
      repeating: false,
    });
    expect(result.flags.find((flag) => flag.flag === 'Z')).toMatchObject({ value: 1, reason: 'zero' });
  });

  it('OTIR: (HL) をポート (C) へ出し、B が 0 になったら終わる（Z は B から）', () => {
    const result = explain({
      program: [0xED, 0xB3],
      state: { B: 0x01, C: 0x10, H: 0x90, L: 0x00 },
      memory: [[0x9000, [0x33]]],
    });
    expect(result.instruction?.branch).toMatchObject({ counterRegister: 'B', counter: 0, repeating: false });
    expect(result.outputs.map((output) => output.place)).toContainEqual({
      kind: 'io',
      port: 0x10,
      device: 'led',
      source: 'C',
    });
    expect(flagsOf(result)).toEqual([
      ['Z', 1, 'set', 'counter-zero'],
      ['N', 1, 'set', 'fixed-set'],
    ]);
  });
});

describe('割り込みの受け付け', () => {
  it('IM 2: I × 256 + データバスの値の番地から、飛び先を読む', () => {
    const result = explain({
      program: [0x00],
      state: { IFF1: true, IFF2: true, IM: 2, I: 0x90, SP: 0xA000 },
      memory: [[0x9010, [0x34, 0x12]]],
      interrupts: { intRequested: true, busValue: 0x10 },
    });
    expect(result.kind).toBe('interrupt');
    expect(result.interrupt).toEqual({
      interrupt: 'INT',
      mode: 2,
      returnAddress: 0x8000,
      target: 0x1234,
      busValue: 0x10,
      wasHalted: false,
    });
    expect(result.inputs).toEqual([
      { place: { kind: 'register', name: 'PC' }, value: 0x8000, width: 16 },
      {
        place: { kind: 'memory', address: 0x9010, area: 'ram', source: { kind: 'interrupt-table', i: 0x90, busValue: 0x10 } },
        value: 0x1234,
        width: 16,
      },
    ]);
    expect(result.flows.map((flow) => [flow.from.kind, flow.to.kind, flow.value, flow.role])).toEqual([
      ['interrupt', 'control', 0x10, 'vector'],
      ['register', 'memory', 0x8000, 'stack'],
      ['memory', 'register', 0x1234, 'vector'],
    ]);
    expect(result.tStates).toBe(19);
  });

  it('IM 1: 0x0038 へ（データバスの値は使わない）', () => {
    const result = explain({
      program: [0x00],
      state: { IFF1: true, IFF2: true, IM: 1, SP: 0xA000, halted: true },
      interrupts: { intRequested: true, busValue: 0xFF },
    });
    expect(result.interrupt).toEqual({
      interrupt: 'INT',
      mode: 1,
      returnAddress: 0x8000,
      target: 0x0038,
      busValue: undefined,
      wasHalted: true,
    });
    expect(result.outputs.map((output) => output.place)).toContainEqual({ kind: 'cpu-state', name: 'halted' });
  });
});

describe('返す説明と、ポートの向き（S2b-12）', () => {
  it('返した説明を書き換えても、次の説明に響かない（制御部・ALU・フラグの箱を使い回さない）', () => {
    const machine = createTestMachine({ program: [0x88], origin: 0x8000, state: { A: 0x7F, B: 0x00, F: 0x01 } });
    const step = machine.step();
    const after = machine.state();
    const first = explainStep(step, after);
    const nodes = first.flows.flatMap((flow) => [flow.from, flow.to]);
    expect(nodes.map((node) => node.kind)).toEqual(expect.arrayContaining(['control', 'alu', 'flags']));
    const second = explainStep(step, after);
    expect(second).toEqual(first);
    for (const node of second.flows.flatMap((flow) => [flow.from, flow.to])) {
      expect(nodes).not.toContain(node);
    }
    // 書き換えてみる（返す型は readonly なので、型を外して）。
    for (const node of nodes) {
      (node as { kind: string }).kind = 'register';
    }
    expect(explainStep(step, after)).toEqual(second);
  });

  it('割り込みの発生元の箱も、呼ぶたびに新しい', () => {
    const run = (): StepExplanation =>
      explain({
        program: [0x00],
        state: { IFF1: true, IM: 2, I: 0x90, SP: 0xA000 },
        interrupts: { intRequested: true, busValue: 0x10 },
      });
    const first = run();
    const second = run();
    expect(second.flows[0]?.from).toEqual({ kind: 'interrupt', interrupt: 'INT' });
    expect(second.flows[0]?.from).not.toBe(first.flows[0]?.from);
  });

  it('命令が決めたフラグが、実行後の F と合わなければ例外（step と after が別のステップのもの）', () => {
    const machine = createTestMachine({ program: [0x37], origin: 0x8000, state: { F: 0x00 } });
    const step = machine.step();
    const after = machine.state();
    expect(after.F & 0x01).toBe(1);
    expect(explainStep(step, after).flags).toContainEqual({ flag: 'C', value: 1, changed: true, role: 'set', reason: 'fixed-set' });
    expect(() => explainStep(step, { ...after, F: after.F & 0xFE })).toThrow(/flag C/);
  });

  it('ポート 0x01: 読むと UART のステータス、書くと UART の制御（IN・OUT・ブロックの入出力）', () => {
    const device = (setup: Setup): string[] =>
      explain(setup).flows.flatMap((flow) => [flow.from, flow.to]).flatMap((node) => (node.kind === 'io' ? [node.device] : []));
    expect(device({ program: [0xDB, 0x01] })).toEqual(['uart-status']);
    expect(device({ program: [0xD3, 0x01] })).toEqual(['uart-control']);
    expect(device({ program: [0xED, 0x78], state: { C: 0x01 } })).toEqual(['uart-status']);
    expect(device({ program: [0xED, 0x79], state: { C: 0x01 } })).toEqual(['uart-control']);
    expect(device({ program: [0xED, 0xA2], state: { B: 0x02, C: 0x01, H: 0x90, L: 0x00 } })).toEqual(['uart-status']);
    expect(device({ program: [0xED, 0xA3], state: { B: 0x02, C: 0x01, H: 0x90, L: 0x00 } })).toEqual(['uart-control']);
    // 書き先・元の場所も同じ。
    expect(explain({ program: [0xD3, 0x01] }).outputs[0]?.place).toEqual({
      kind: 'io',
      port: 0x01,
      device: 'uart-control',
      source: 'immediate',
    });
  });
});

describe('ROM と RAM の境目をまたぐ 16bit の値（S2b-12）', () => {
  const memory = (address: number) => ({ kind: 'memory', address, area: address < 0x4000 ? 'rom' : 'ram' });
  const pc = { kind: 'register', name: 'PC' };

  it('RETN・RETI: 積んであった戻り先が境目をまたぐと、スタックの矢印はバイトごと（IFF2 は RETN の元）', () => {
    for (const opcode of [0x45, 0x4D]) {
      for (const SP of [0x3FFF, 0xFFFF]) {
        const result = explain({
          program: [0xED, opcode],
          state: { SP, IFF1: false, IFF2: true },
          memory: [
            [SP, [0xCD]],
            [(SP + 1) & 0xFFFF, [0xAB]],
          ],
        });
        expect(dataFlows(result)).toEqual([
          { from: memory(SP), to: pc, value: 0xCD, width: 8, role: 'stack' },
          { from: memory((SP + 1) & 0xFFFF), to: pc, value: 0xAB, width: 8, role: 'stack' },
        ]);
        expect(result.inputs.some((input) => input.place.kind === 'cpu-state' && input.place.name === 'IFF2')).toBe(
          opcode === 0x45,
        );
      }
    }
  });

  it('IM 2: 戻り先を積んだ番地と表の番地が重なると、表の書けたバイトは積んだ値、書けなかった ROM のバイトは元の値', () => {
    for (const [I, SP, table, target] of [
      [0x3F, 0x4001, 0x3FFF, 0x8234],
      [0xFF, 0x0001, 0xFFFF, 0x1210],
    ] as const) {
      const next = (table + 1) & 0xFFFF;
      const result = explain({
        program: [0x00],
        origin: 0x8210,
        state: { IFF1: true, IFF2: true, IM: 2, I, SP },
        memory: [
          [table, [0x34]],
          [next, [0x12]],
        ],
        interrupts: { intRequested: true, busValue: 0xFF },
      });
      expect(result.interrupt).toMatchObject({ mode: 2, returnAddress: 0x8210, target, busValue: 0xFF });
      expect(dataFlows(result).slice(1)).toEqual([
        { from: pc, to: memory(table), value: 0x10, width: 8, role: 'stack' },
        { from: pc, to: memory(next), value: 0x82, width: 8, role: 'stack' },
        { from: memory(table), to: pc, value: target & 0xFF, width: 8, role: 'vector' },
        { from: memory(next), to: pc, value: target >> 8, width: 8, role: 'vector' },
      ]);
      expect(result.outputs.find((output) => output.place.kind === 'memory')?.bytes).toEqual(
        [
          [table, 0x34, 0x10],
          [next, 0x12, 0x82],
        ].map(([address = 0, oldValue, newValue]) => ({
          address,
          area: address < 0x4000 ? 'rom' : 'ram',
          oldValue,
          newValue,
          status: address < 0x4000 ? 'rom-protected' : 'written',
        })),
      );
    }
  });

  it('履歴を戻した位置でも、一部だけ書けた書き込みの説明は、実行した直後と同じ', () => {
    const board = new Board({ historyCapacity: 8 });
    board.memory.load(0x8000, [0xDD, 0xE3, 0x37]); // EX (SP),IX・SCF
    board.memory.load(0x3FFF, [0xCD, 0xAB]);
    board.cpu.setState({ PC: 0x8000, SP: 0x3FFF, IX: 0x1234 });
    board.history.clear();
    const first = board.step();
    const original = explainStep(first, board.cpu.getState());
    expect(original.outputs.find((output) => output.place.kind === 'memory')?.writeStatus).toBe('rom-protected');
    board.step();
    expect(board.history.stepBack()).toBe(true);
    const step = board.lastStep;
    expect(step).toBeDefined();
    if (step !== undefined) {
      expect(explainStep(step, board.cpu.getState())).toEqual(original);
    }
    expect([board.cpu.getState().IX, board.memory.peek(0x3FFF), board.memory.peek(0x4000)]).toEqual([0xABCD, 0xCD, 0x12]);
  });
});
