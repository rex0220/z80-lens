import { describe, expect, it } from 'vitest';
import type { CpuState } from '../../../../src/core';
import { createEdOpcodeTable, createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter, expectedAfterEd } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

// 割り込みまわりの命令:
// DI / EI（プレフィックスなし）と、ED の IM 0/1/2、RETI / RETN、LD A,I / LD A,R / LD I,A / LD R,A
//
// 割り込みの受け付けそのもの（戻り先を積んで、処理へ飛ぶ）は、tests/core/cpu/interrupts.test.ts。

const DI = 0xF3;
const EI = 0xFB;
const ED = 0xED;

/** 即値の無い `ED xx` の命令（2 バイト、オペコードの取り出し 2 回）の後に期待する状態。 */
const afterEd = (before: CpuState, changes: Partial<CpuState> = {}): CpuState =>
  expectedAfterEd(before, 2, changes);

describe('割り込みの制御: オペコードの割り当て', () => {
  it('0xF3 は DI、0xFB は EI', () => {
    const table = createMainOpcodeTable();
    expect(table.lookup(DI)?.mnemonic).toBe('DI');
    expect(table.lookup(EI)?.mnemonic).toBe('EI');
  });

  it('ED の 9 個: IM 0/1/2、RETN、RETI、LD I,A、LD R,A、LD A,I、LD A,R', () => {
    const table = createEdOpcodeTable();
    expect(
      [0x46, 0x56, 0x5E, 0x45, 0x4D, 0x47, 0x4F, 0x57, 0x5F].map((opcode) => table.lookup(opcode)?.mnemonic),
    ).toEqual(['IM 0', 'IM 1', 'IM 2', 'RETN', 'RETI', 'LD I,A', 'LD R,A', 'LD A,I', 'LD A,R']);
  });
});

describe('DI / EI', () => {
  it('DI: IFF1 と IFF2 を 0 にする。ほかは何も変えない。1 バイト、4 T ステート', () => {
    for (const flags of [0x00, 0xFF]) {
      const { before, after, result } = executeOne({
        program: [DI],
        state: { IFF1: true, IFF2: true, F: flags },
      });

      expect(after).toEqual(expectedAfter(before, 1, { IFF1: false, IFF2: false }));
      expect(result.tStates).toBe(4);
      expect(result.bytes).toEqual([DI]);
      expect(result.changedFlags).toBe(0);
      expect(result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R', 'IFF1', 'IFF2']);
      expect(result.memoryReads).toEqual([{ address: 0x0000, value: DI, kind: 'fetch' }]);
      expect(result.memoryWrites).toEqual([]);
      expect(result.ioEvents).toEqual([]);
    }
  });

  it('EI: IFF1 と IFF2 を 1 にし、「直前の命令が EI」の印（eiDelay）を立てる。1 バイト、4 T ステート', () => {
    for (const flags of [0x00, 0xFF]) {
      const { before, after, result } = executeOne({
        program: [EI],
        state: { IFF1: false, IFF2: false, F: flags },
      });

      expect(after).toEqual(expectedAfter(before, 1, { IFF1: true, IFF2: true, eiDelay: true }));
      expect(result.tStates).toBe(4);
      expect(result.bytes).toEqual([EI]);
      expect(result.changedFlags).toBe(0);
      expect(result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R', 'IFF1', 'IFF2', 'eiDelay']);
      expect(result.memoryReads).toEqual([{ address: 0x0000, value: EI, kind: 'fetch' }]);
      expect(result.memoryWrites).toEqual([]);
      expect(result.ioEvents).toEqual([]);
    }
  });

  it('2 つのフリップフロップが食い違っていても、両方をそろえる', () => {
    const di = executeOne({ program: [DI], state: { IFF1: false, IFF2: true } });
    expect([di.after.IFF1, di.after.IFF2]).toEqual([false, false]);
    const di2 = executeOne({ program: [DI], state: { IFF1: true, IFF2: false } });
    expect([di2.after.IFF1, di2.after.IFF2]).toEqual([false, false]);

    const ei = executeOne({ program: [EI], state: { IFF1: false, IFF2: true } });
    expect([ei.after.IFF1, ei.after.IFF2]).toEqual([true, true]);
    const ei2 = executeOne({ program: [EI], state: { IFF1: true, IFF2: false } });
    expect([ei2.after.IFF1, ei2.after.IFF2]).toEqual([true, true]);
  });

  it('もともとその状態なら、変化は PC と R（EI は、それに eiDelay）だけ', () => {
    const di = executeOne({ program: [DI], state: { IFF1: false, IFF2: false } });
    expect(di.result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R']);
    const ei = executeOne({ program: [EI], state: { IFF1: true, IFF2: true } });
    expect(ei.result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R', 'eiDelay']);
  });

  it('eiDelay は、EI の次の 1 命令を実行すると消える。その命令が EI なら、立ったまま', () => {
    const machine = createTestMachine({ program: [EI, 0x00, EI, EI, 0x00, 0x00, 0x76] });
    const delays: boolean[] = [];
    const changes: string[][] = [];
    for (let i = 0; i < 6; i++) {
      const result = machine.step();
      delays.push(machine.state().eiDelay);
      changes.push(result.stateChanges.map(({ key }) => key).filter((key) => key === 'eiDelay'));
    }
    //              EI    NOP    EI    EI    NOP    NOP
    expect(delays).toEqual([true, false, true, true, false, false]);
    expect(changes).toEqual([['eiDelay'], ['eiDelay'], ['eiDelay'], [], ['eiDelay'], []]);
  });

  it('DI は、EI の直後でも、すぐに効く（eiDelay も消える）', () => {
    const machine = createTestMachine({ program: [EI, DI, 0x76] });
    machine.step();
    machine.step();
    const state = machine.state();
    expect([state.IFF1, state.IFF2, state.eiDelay]).toEqual([false, false, false]);
  });

  it('リセット直後は割り込み禁止（IFF1 = IFF2 = 0）。EI → DI で、許可してから禁止に戻る', () => {
    const machine = createTestMachine({ program: [EI, 0x00, DI, 0x76] });
    expect([machine.state().IFF1, machine.state().IFF2]).toEqual([false, false]);

    machine.step();
    expect([machine.state().IFF1, machine.state().IFF2]).toEqual([true, true]);
    machine.step();
    expect([machine.state().IFF1, machine.state().IFF2]).toEqual([true, true]);
    machine.step();
    expect([machine.state().IFF1, machine.state().IFF2]).toEqual([false, false]);
  });

  it('INT の線がつながっていなければ、EI の後も、命令は順に実行される', () => {
    const machine = createTestMachine({
      program: [
        EI, //         EI
        0x3E, 0x12, // LD A,0x12
        0x76, //       HALT
      ],
    });
    const summary = machine.runUntilHalt();

    expect(summary.steps).toBe(3);
    expect(machine.state().A).toBe(0x12);
    expect(machine.state().PC).toBe(0x0004);
    expect(machine.state().halted).toBe(true);
    expect(machine.cpu.interruptPending).toBe(false);
  });
});

describe('IM 0 / IM 1 / IM 2', () => {
  it.each([
    { name: 'IM 0', opcode: 0x46, mode: 0 },
    { name: 'IM 1', opcode: 0x56, mode: 1 },
    { name: 'IM 2', opcode: 0x5E, mode: 2 },
  ] as const)('$name: 割り込みモードを $mode にする。ほかは何も変えない。2 バイト、8 T ステート', ({ opcode, mode }) => {
    for (const from of [0, 1, 2] as const) {
      for (const flags of [0x00, 0xFF]) {
        const { before, after, result } = executeOne({
          program: [ED, opcode],
          state: { IM: from, F: flags, IFF1: true, IFF2: false },
        });

        expect(after, `IM ${from}`).toEqual(afterEd(before, { IM: mode }));
        expect(result.tStates).toBe(8);
        expect(result.bytes).toEqual([ED, opcode]);
        expect(result.stateChanges.map(({ key }) => key)).toEqual(
          from === mode ? ['PC', 'R'] : ['PC', 'R', 'IM'],
        );
        expect(result.memoryReads).toHaveLength(2);
        expect(result.memoryWrites).toEqual([]);
      }
    }
  });
});

describe('RETN / RETI', () => {
  const IFF_PAIRS = [
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ] as const;

  it('RETN: 戻り先を取り出し、IFF2 を IFF1 へ写す。IFF2 は変えない。2 バイト、14 T ステート', () => {
    for (const [iff1, iff2] of IFF_PAIRS) {
      const { before, after, result } = executeOne({
        origin: 0x0066,
        program: [ED, 0x45],
        state: { SP: 0xEFFE, IFF1: iff1, IFF2: iff2, F: 0xFF },
        memory: { 0xEFFE: [0x34, 0x12] },
      });

      expect(after, `${iff1},${iff2}`).toEqual({
        ...afterEd(before, { SP: 0xF000, IFF1: iff2 }),
        PC: 0x1234,
      });
      expect(result.tStates).toBe(14);
      expect(result.bytes).toEqual([ED, 0x45]);
      // 下位バイトが先（SP）、上位バイトが後（SP + 1）
      expect(result.memoryReads.slice(2)).toEqual([
        { address: 0xEFFE, value: 0x34, kind: 'data' },
        { address: 0xEFFF, value: 0x12, kind: 'data' },
      ]);
      expect(result.memoryWrites).toEqual([]);
    }
  });

  it('RETI: 戻り先を取り出すだけ（RET と同じ）。IFF1 も IFF2 も変えない。2 バイト、14 T ステート', () => {
    for (const [iff1, iff2] of IFF_PAIRS) {
      const { before, after, result } = executeOne({
        origin: 0x0038,
        program: [ED, 0x4D],
        state: { SP: 0xEFFE, IFF1: iff1, IFF2: iff2, F: 0xFF },
        memory: { 0xEFFE: [0x34, 0x12] },
      });

      expect(after, `${iff1},${iff2}`).toEqual({ ...afterEd(before, { SP: 0xF000 }), PC: 0x1234 });
      expect(result.tStates).toBe(14);
      expect(result.bytes).toEqual([ED, 0x4D]);
      expect(result.memoryReads.slice(2)).toEqual([
        { address: 0xEFFE, value: 0x34, kind: 'data' },
        { address: 0xEFFF, value: 0x12, kind: 'data' },
      ]);
    }
  });

  it.each([
    ['RETN', 0x45],
    ['RETI', 0x4D],
  ])('%s: スタックが 0xFFFF をまたいでも、番地は 16bit で一周する', (_, opcode) => {
    const { after } = executeOne({
      origin: 0x0100,
      program: [ED, opcode],
      state: { SP: 0xFFFF },
      memory: { 0xFFFF: [0xCD], 0x0000: [0xAB] },
    });
    expect([after.PC, after.SP]).toEqual([0xABCD, 0x0001]);
  });

  it('EI / RETI と並べた終わり方: 戻った後は、割り込みが許可されている', () => {
    const machine = createTestMachine({
      origin: 0x0038,
      program: [EI, ED, 0x4D],
      state: { SP: 0xEFFE, IFF1: false, IFF2: false },
    });
    machine.memory.load(0xEFFE, [0x00, 0x40]);
    machine.step();
    machine.step();
    const state = machine.state();
    expect([state.PC, state.IFF1, state.IFF2, state.eiDelay]).toEqual([0x4000, true, true, false]);
  });
});

describe('LD I,A / LD R,A', () => {
  it('LD I,A: A を I へ。フラグは変えない。2 バイト、9 T ステート', () => {
    for (const flags of [0x00, 0xFF]) {
      const { before, after, result } = executeOne({
        program: [ED, 0x47],
        state: { A: 0x9C, I: 0x00, F: flags },
      });
      expect(after).toEqual(afterEd(before, { I: 0x9C }));
      expect(result.tStates).toBe(9);
      expect(result.changedFlags).toBe(0);
      expect(result.memoryReads).toHaveLength(2);
    }
  });

  it('LD R,A: A を R へ（8 ビットすべて）。フラグは変えない。2 バイト、9 T ステート', () => {
    for (const [a, flags] of [
      [0x00, 0xFF],
      [0x7F, 0x00],
      [0x80, 0xFF],
      [0xFF, 0x00],
      [0x5A, 0x00],
    ] as const) {
      const { before, after, result } = executeOne({
        program: [ED, 0x4F],
        state: { A: a, R: 0x33, F: flags },
      });
      // この命令の 2 回の取り出しで進んだぶんは、上書きされる
      expect(after, `A=${a}`).toEqual({ ...afterEd(before), R: a });
      expect(result.tStates).toBe(9);
      expect(result.changedFlags).toBe(0);
    }
  });

  it('LD R,A で書いた bit7 は、その後の取り出しでも変わらない（下位 7 ビットだけが進む）', () => {
    const machine = createTestMachine({ program: [ED, 0x4F, 0x00, 0x00, 0x76], state: { A: 0xFE } });
    const values: number[] = [];
    for (let i = 0; i < 3; i++) {
      machine.step();
      values.push(machine.state().R);
    }
    // bit7 は 1 のまま、下位 7 ビットが 0x7E → 0x7F → 0x00
    expect(values).toEqual([0xFE, 0xFF, 0x80]);
  });
});

describe('LD A,I / LD A,R', () => {
  it('LD A,I: I を A へ。S・Z は値から、P/V は IFF2、H = N = 0、C は変えない。2 バイト、9 T ステート', () => {
    for (const [i, iff2, flags, expected] of [
      // 0x00: Z。IFF2 = 0 なので P/V = 0。C は元のまま
      [0x00, false, 0xFF, 0x41],
      // 0x80: S。IFF2 = 1 なので P/V = 1
      [0x80, true, 0x00, 0x84],
      // 0x28: ビット 5 / 3 は値から。P/V = 1、C は元のまま
      [0x28, true, 0x01, 0x2D],
      // 0x7F: ビット 5 / 3 が立つ。H と N は、元が 1 でも 0 になる
      [0x7F, false, 0x12, 0x28],
      [0xFF, true, 0xFF, 0xAD],
    ] as const) {
      const { before, after, result } = executeOne({
        program: [ED, 0x57],
        state: { A: 0x55, I: i, IFF1: !iff2, IFF2: iff2, F: flags },
      });
      expect(after, `I=${i}`).toEqual(afterEd(before, { A: i, F: expected }));
      expect(result.tStates).toBe(9);
      expect(result.memoryReads).toHaveLength(2);
    }
  });

  it('LD A,I の P/V は IFF2（IFF1 ではない）', () => {
    const one = executeOne({ program: [ED, 0x57], state: { I: 0x01, IFF1: true, IFF2: false, F: 0x00 } });
    expect(one.after.F & 0x04).toBe(0x00);
    const other = executeOne({ program: [ED, 0x57], state: { I: 0x01, IFF1: false, IFF2: true, F: 0x00 } });
    expect(other.after.F & 0x04).toBe(0x04);
  });

  it('LD A,R: R を A へ。R は、この命令の 2 回の取り出しで進んだ後の値。フラグは LD A,I と同じ決まり', () => {
    for (const [r, iff2, flags, a, expected] of [
      [0x20, false, 0x00, 0x22, 0x20],
      // 下位 7 ビットが一周して 0x00: Z
      [0x7E, true, 0x01, 0x00, 0x45],
      // bit7 は変わらない: 0xFE → 0x80。S
      [0xFE, true, 0x00, 0x80, 0x84],
      [0x7F, false, 0xFF, 0x01, 0x01],
    ] as const) {
      const { before, after, result } = executeOne({
        program: [ED, 0x5F],
        state: { A: 0x55, R: r, IFF2: iff2, F: flags },
      });
      expect(after, `R=${r}`).toEqual(afterEd(before, { A: a, F: expected }));
      expect(after.R).toBe(a);
      expect(result.tStates).toBe(9);
    }
  });

  it('LD R,A → LD A,R: 書いた値から、次の命令の取り出し 2 回ぶん進んだ値が読める', () => {
    const machine = createTestMachine({ program: [ED, 0x4F, ED, 0x5F, 0x76], state: { A: 0x10 } });
    machine.stepN(2);
    expect(machine.state().A).toBe(0x12);
  });

  it('割り込みが許可されているかを、LD A,I の P/V で調べるプログラム', () => {
    //        LD A,I / JP PE,ENABLED / LD B,0 / HALT / ENABLED: LD B,1 / HALT
    const program = [ED, 0x57, 0xEA, 0x08, 0x00, 0x06, 0x00, 0x76, 0x06, 0x01, 0x76];
    const disabled = createTestMachine({ program });
    disabled.runUntilHalt();
    expect(disabled.state().B).toBe(0);

    const enabled = createTestMachine({ program: [EI, ...program.map((byte, index) => (index === 3 ? 0x09 : byte))] });
    enabled.runUntilHalt();
    expect(enabled.state().B).toBe(1);
  });
});
