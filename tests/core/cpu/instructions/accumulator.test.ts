import { describe, expect, it } from 'vitest';
import { FLAG_C, FLAG_H, FLAG_N, FLAG_PV, FLAG_S, FLAG_Z } from '../../../../src/core';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

const RLCA = 0x07;
const RRCA = 0x0F;
const RLA = 0x17;
const RRA = 0x1F;
const DAA = 0x27;
const CPL = 0x2F;
const SCF = 0x37;
const CCF = 0x3F;

describe('A とフラグの命令: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it.each([
    { opcode: RLCA, mnemonic: 'RLCA' },
    { opcode: RRCA, mnemonic: 'RRCA' },
    { opcode: RLA, mnemonic: 'RLA' },
    { opcode: RRA, mnemonic: 'RRA' },
    { opcode: DAA, mnemonic: 'DAA' },
    { opcode: CPL, mnemonic: 'CPL' },
    { opcode: SCF, mnemonic: 'SCF' },
    { opcode: CCF, mnemonic: 'CCF' },
  ])('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });
});

describe('RLCA / RRCA / RLA / RRA', () => {
  it.each([
    // A = 0x81、C = 0
    { name: 'RLCA', opcode: RLCA, F: 0x00, A: 0x03, after: FLAG_C },
    { name: 'RRCA', opcode: RRCA, F: 0x00, A: 0xC0, after: FLAG_C },
    { name: 'RLA', opcode: RLA, F: 0x00, A: 0x02, after: FLAG_C },
    { name: 'RRA', opcode: RRA, F: 0x00, A: 0x40, after: FLAG_C },
    // A = 0x81、C = 1: RLA / RRA だけ、元の C が入ってくる
    { name: 'RLCA', opcode: RLCA, F: FLAG_C, A: 0x03, after: FLAG_C },
    { name: 'RRCA', opcode: RRCA, F: FLAG_C, A: 0xC0, after: FLAG_C },
    { name: 'RLA', opcode: RLA, F: FLAG_C, A: 0x03, after: FLAG_C },
    { name: 'RRA', opcode: RRA, F: FLAG_C, A: 0xC0, after: FLAG_C },
  ])('$name（A = 0x81、F = $F）: A = $A。変えるのは A と F だけ。1 バイト、4 T ステート', ({ opcode, F, A, after }) => {
    const { before, after: state, result } = executeOne({ program: [opcode], state: { A: 0x81, F } });

    expect(state).toEqual(expectedAfter(before, 1, { A, F: after }));
    expect(result.tStates).toBe(4);
    expect(result.bytes).toEqual([opcode]);
    expect(result.memoryReads).toEqual([{ address: 0x0000, value: opcode, kind: 'fetch' }]);
    expect(result.memoryWrites).toEqual([]);
    expect(result.ioEvents).toEqual([]);
  });

  it('押し出されたビットが 0 なら、C を消す', () => {
    for (const [opcode, a, expected] of [
      [RLCA, 0x41, 0x82],
      [RRCA, 0x82, 0x41],
      [RLA, 0x41, 0x83],
      [RRA, 0x82, 0xC1],
    ] as const) {
      const { after } = executeOne({ program: [opcode], state: { A: a, F: FLAG_C } });
      expect(after.A, `opcode ${opcode}`).toBe(expected);
      expect(after.F & FLAG_C, `opcode ${opcode}`).toBe(0);
    }
  });

  it('H と N を消し、S・Z・P/V は変えない（結果が 0 でも Z を立てない）', () => {
    for (const opcode of [RLCA, RRCA, RLA, RRA]) {
      const zero = executeOne({ program: [opcode], state: { A: 0x00, F: FLAG_H | FLAG_N } });
      expect(zero.after.A, `opcode ${opcode}`).toBe(0x00);
      expect(zero.after.F, `opcode ${opcode}`).toBe(0x00);
      expect(zero.result.changedFlags, `opcode ${opcode}`).toBe(FLAG_H | FLAG_N);

      const kept = executeOne({
        program: [opcode],
        state: { A: 0x00, F: FLAG_S | FLAG_Z | FLAG_PV | FLAG_H | FLAG_N },
      });
      expect(kept.after.F, `opcode ${opcode}`).toBe(FLAG_S | FLAG_Z | FLAG_PV);
    }
  });

  it('RLCA を 8 回、RLA を 9 回で、A は元に戻る', () => {
    const rlca = createTestMachine({ program: Array<number>(8).fill(RLCA), state: { A: 0xB5 } });
    rlca.stepN(8);
    expect(rlca.state().A).toBe(0xB5);

    const rla = createTestMachine({ program: Array<number>(9).fill(RLA), state: { A: 0xB5, F: 0x00 } });
    expect(rla.stepN(8).at(-1)?.status).toBe('executed');
    expect(rla.state().A).not.toBe(0xB5);
    rla.stepN(1);
    expect(rla.state().A).toBe(0xB5);
    expect(rla.state().F & FLAG_C).toBe(0);
  });
});

describe('DAA', () => {
  it('加算の後: 0x3C（15 + 27 の結果）を 0x42 に直す。1 バイト、4 T ステート', () => {
    const { before, after, result } = executeOne({ program: [DAA], state: { A: 0x3C, F: 0x00 } });

    // 下の桁が 9 を越えているので 0x06 を足す。bit4 へ桁上がりするので H が立つ
    expect(after).toEqual(expectedAfter(before, 1, { A: 0x42, F: FLAG_H | FLAG_PV }));
    expect(result.tStates).toBe(4);
    expect(result.bytes).toEqual([DAA]);
    expect(result.memoryReads).toEqual([{ address: 0x0000, value: DAA, kind: 'fetch' }]);
    expect(result.memoryWrites).toEqual([]);
  });

  it('減算の後（N = 1）: 0x2D（42 - 15 の結果）を 0x27 に直す。N は立ったまま', () => {
    const { after } = executeOne({ program: [DAA], state: { A: 0x2D, F: FLAG_N | FLAG_H } });
    expect(after.A).toBe(0x27);
    expect(after.F).toBe(FLAG_N | FLAG_PV | 0x20);
  });

  it('上の桁が 9 を越えていたら 0x60 を足し、C を立てる', () => {
    const { after } = executeOne({ program: [DAA], state: { A: 0xB0, F: 0x00 } });
    expect(after.A).toBe(0x10);
    expect(after.F).toBe(FLAG_C);
  });

  it('99 + 1: 結果は 00 で、Z と C が立つ', () => {
    const { after } = executeOne({ program: [DAA], state: { A: 0x9A, F: 0x00 } });
    expect(after.A).toBe(0x00);
    expect(after.F).toBe(FLAG_Z | FLAG_H | FLAG_PV | FLAG_C);
  });

  it('補正の要らない値は変えない（フラグは、S・Z・P/V を A から決め直す）', () => {
    const { after } = executeOne({
      program: [DAA],
      state: { A: 0x42, F: FLAG_S | FLAG_Z },
    });
    expect(after.A).toBe(0x42);
    expect(after.F).toBe(FLAG_PV);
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

  it('DAA で、BCD の足し算をする（27 + 15 = 42）', () => {
    const machine = createTestMachine({
      program: [
        0x3E, 0x27, //  LD A,0x27
        0xC6, 0x15, //  ADD A,0x15   ; 0x3C
        DAA, //         DAA          ; 0x42
        0x76, //        HALT
      ],
    });
    const summary = machine.runUntilHalt();
    expect(machine.state().A).toBe(0x42);
    expect(machine.state().F & FLAG_C).toBe(0);
    expect(summary.tStates).toBe(7 + 7 + 4 + 4);
  });

  it('DAA で、2 桁を越える BCD の足し算をする（0199 + 0001 = 0200）', () => {
    const machine = createTestMachine({
      program: [
        0x3E, 0x99, //  LD A,0x99    ; 下の 2 桁
        0xC6, 0x01, //  ADD A,0x01
        DAA, //         DAA          ; 0x00、C = 1
        0x47, //        LD B,A
        0x3E, 0x01, //  LD A,0x01    ; 上の 2 桁
        0xCE, 0x00, //  ADC A,0x00   ; 桁上がりを足す
        DAA, //         DAA          ; 0x02
        0x76, //        HALT
      ],
    });
    machine.runUntilHalt();
    expect(machine.state().B).toBe(0x00);
    expect(machine.state().A).toBe(0x02);
  });

  it('DAA で、BCD の引き算をする（42 - 15 = 27、10 - 20 = 90 で借り）', () => {
    const run = (left: number, right: number) => {
      const machine = createTestMachine({
        program: [
          0x3E, left, //   LD A,left
          0xD6, right, //  SUB right
          DAA, //          DAA
          0x76, //         HALT
        ],
      });
      machine.runUntilHalt();
      return { a: machine.state().A, borrow: (machine.state().F & FLAG_C) !== 0 };
    };
    expect(run(0x42, 0x15)).toEqual({ a: 0x27, borrow: false });
    expect(run(0x10, 0x20)).toEqual({ a: 0x90, borrow: true });
  });

  it('RLA で、16bit の値（DE）を 1 ビット左へずらす', () => {
    const machine = createTestMachine({
      program: [
        0x11, 0x81, 0x40, // LD DE,0x4081
        0xB7, //             OR A         ; C = 0
        0x7B, //             LD A,E
        RLA, //              RLA          ; 下位: 0x02、C = 1
        0x5F, //             LD E,A
        0x7A, //             LD A,D
        RLA, //              RLA          ; 上位: 0x81、C = 0
        0x57, //             LD D,A
        0x76, //             HALT
      ],
    });
    machine.runUntilHalt();
    expect(machine.state().D).toBe(0x81);
    expect(machine.state().E).toBe(0x02);
    expect(machine.state().F & FLAG_C).toBe(0);
  });

  it('RRCA を 4 回で、A の上位 4 ビットと下位 4 ビットを入れ替える', () => {
    const machine = createTestMachine({
      program: [0x3E, 0xA5 ^ 0xFF, RRCA, RRCA, RRCA, RRCA, 0x76], // LD A,0x5A
    });
    machine.runUntilHalt();
    expect(machine.state().A).toBe(0xA5);
  });
});
