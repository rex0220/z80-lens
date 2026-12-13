import { describe, expect, it } from 'vitest';
import { FLAG_C, FLAG_H, FLAG_N, FLAG_PV, FLAG_S, FLAG_Z } from '../../../../src/core';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

const CPL = 0x2F;
const SCF = 0x37;
const CCF = 0x3F;

describe('A とフラグの命令: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it.each([
    { opcode: CPL, mnemonic: 'CPL' },
    { opcode: SCF, mnemonic: 'SCF' },
    { opcode: CCF, mnemonic: 'CCF' },
  ])('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });
});

describe('CPL', () => {
  it('A を反転し、H と N を立てる。1 バイト、4 T ステート', () => {
    // A = 0xA5 → 0x5A。ビット 3 は結果（0x5A）から写るので立つ
    const { before, after, result } = executeOne({ program: [CPL], state: { F: 0x00 } });

    expect(after).toEqual(expectedAfter(before, 1, { A: 0x5A, F: FLAG_H | FLAG_N | 0x08 }));
    expect(result.tStates).toBe(4);
    expect(result.bytes).toEqual([CPL]);
    expect(result.changedFlags).toBe(FLAG_H | FLAG_N | 0x08);
  });

  it('S・Z・P/V・C は変えない（結果が 0x00 でも Z を立てず、0xFF でも S を立てない）', () => {
    const zero = executeOne({ program: [CPL], state: { A: 0xFF, F: 0x00 } });
    expect(zero.after.A).toBe(0x00);
    expect(zero.after.F).toBe(FLAG_H | FLAG_N);

    const ones = executeOne({ program: [CPL], state: { A: 0x00, F: 0x00 } });
    expect(ones.after.A).toBe(0xFF);
    expect(ones.after.F).toBe(FLAG_H | FLAG_N | 0x28);

    const kept = executeOne({
      program: [CPL],
      state: { A: 0xFF, F: FLAG_S | FLAG_Z | FLAG_PV | FLAG_C },
    });
    expect(kept.after.F).toBe(FLAG_S | FLAG_Z | FLAG_PV | FLAG_C | FLAG_H | FLAG_N);
  });

  it('2 回続けると A は元に戻る', () => {
    const machine = createTestMachine({ program: [CPL, CPL], state: { A: 0x3C } });
    machine.stepN(2);
    expect(machine.state().A).toBe(0x3C);
  });

  it('メモリを読み書きしない', () => {
    const { result } = executeOne({ program: [CPL] });
    expect(result.memoryReads).toEqual([{ address: 0x0000, value: CPL, kind: 'fetch' }]);
    expect(result.memoryWrites).toEqual([]);
  });
});

describe('SCF', () => {
  it('C を立てる。A は変えない。1 バイト、4 T ステート', () => {
    // A = 0xA5 なので、ビット 5 が A から写る
    const { before, after, result } = executeOne({ program: [SCF], state: { F: 0x00 } });

    expect(after).toEqual(expectedAfter(before, 1, { F: FLAG_C | 0x20 }));
    expect(result.tStates).toBe(4);
    expect(result.changedFlags).toBe(FLAG_C | 0x20);
  });

  it('H と N を消し、S・Z・P/V は変えない', () => {
    const { after } = executeOne({ program: [SCF], state: { A: 0x00, F: 0xFF } });
    expect(after.F).toBe(FLAG_S | FLAG_Z | FLAG_PV | FLAG_C);
  });

  it('すでに C が立っていても立ったまま', () => {
    const { after } = executeOne({ program: [SCF], state: { A: 0x00, F: FLAG_C } });
    expect(after.F).toBe(FLAG_C);
  });
});

describe('CCF', () => {
  it('C が 0 なら立てる。A は変えない。1 バイト、4 T ステート', () => {
    const { before, after, result } = executeOne({ program: [CCF], state: { F: 0x00 } });

    expect(after).toEqual(expectedAfter(before, 1, { F: FLAG_C | 0x20 }));
    expect(result.tStates).toBe(4);
  });

  it('C が 1 なら消し、H に元の C が入る', () => {
    const { after } = executeOne({ program: [CCF], state: { A: 0x00, F: FLAG_C } });
    expect(after.F).toBe(FLAG_H);
  });

  it('元の H は結果に関係しない（C が 0 なら H は 0 になる）', () => {
    const { after } = executeOne({ program: [CCF], state: { A: 0x00, F: FLAG_H } });
    expect(after.F).toBe(FLAG_C);
  });

  it('N を消し、S・Z・P/V は変えない', () => {
    const { after } = executeOne({ program: [CCF], state: { A: 0x00, F: 0xFF } });
    // C は 1 → 0、H は元の C（1）
    expect(after.F).toBe(FLAG_S | FLAG_Z | FLAG_PV | FLAG_H);
  });
});

describe('A とフラグの命令: 小さなプログラム', () => {
  it('SCF → CCF で、キャリーを確実に消してから ADC する', () => {
    const machine = createTestMachine({
      program: [
        SCF, //         SCF
        CCF, //         CCF          ; C = 0
        0x3E, 0x10, //  LD A,0x10
        0xCE, 0x05, //  ADC A,0x05   ; 0x10 + 0x05 + 0
        0x76, //        HALT
      ],
      state: { F: 0xFF },
    });
    machine.runUntilHalt();
    expect(machine.state().A).toBe(0x15);
  });

  it('SCF で立てたキャリーは、ADC で 1 として足される', () => {
    const machine = createTestMachine({
      program: [
        0x3E, 0x10, //  LD A,0x10
        SCF, //         SCF
        0xCE, 0x05, //  ADC A,0x05   ; 0x10 + 0x05 + 1
        0x76, //        HALT
      ],
      state: { F: 0x00 },
    });
    machine.runUntilHalt();
    expect(machine.state().A).toBe(0x16);
  });

  it('CPL と INC A で、符号を反転する（2 の補数）', () => {
    const machine = createTestMachine({
      program: [
        0x3E, 0x05, //  LD A,5
        CPL, //         CPL
        0x3C, //        INC A        ; A = -5
        0x76, //        HALT
      ],
    });
    machine.runUntilHalt();
    expect(machine.state().A).toBe(0xFB);
  });
});
