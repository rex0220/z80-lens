import { describe, expect, it } from 'vitest';
import type { MemoryRegion } from '../../../../src/core';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

const EX_AF = 0x08;
const EXX = 0xD9;
const EX_DE_HL = 0xEB;
const EX_SP_HL = 0xE3;

const STANDARD_MAP: readonly MemoryRegion[] = [
  { start: 0x0000, size: 0x4000, kind: 'rom' },
  { start: 0x4000, size: 0xC000, kind: 'ram' },
];

describe('交換命令: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it.each([
    { opcode: EX_AF, mnemonic: "EX AF,AF'" },
    { opcode: EXX, mnemonic: 'EXX' },
    { opcode: EX_DE_HL, mnemonic: 'EX DE,HL' },
    { opcode: EX_SP_HL, mnemonic: 'EX (SP),HL' },
  ])('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });
});

describe('EX DE,HL', () => {
  it('DE と HL を入れ替える。1 バイト、4 T ステート', () => {
    // DISTINCT_STATE: DE = 0xD0E0、HL = 0x8010
    const { before, after, result } = executeOne({ program: [EX_DE_HL] });

    expect(after).toEqual(expectedAfter(before, 1, { D: 0x80, E: 0x10, H: 0xD0, L: 0xE0 }));
    expect(result.tStates).toBe(4);
    expect(result.memoryWrites).toEqual([]);
  });

  it('2 回続けると元に戻る', () => {
    const machine = createTestMachine({
      program: [EX_DE_HL, EX_DE_HL],
      state: { D: 0x12, E: 0x34, H: 0x56, L: 0x78 },
    });
    machine.stepN(2);
    expect(machine.state()).toMatchObject({ D: 0x12, E: 0x34, H: 0x56, L: 0x78 });
  });
});

describe("EX AF,AF'", () => {
  it("AF と AF' を入れ替える。1 バイト、4 T ステート", () => {
    // DISTINCT_STATE: A = 0xA5, F = 0x00, A' = 0x1A, F' = 0x1F
    const { before, after, result } = executeOne({ program: [EX_AF] });

    expect(after).toEqual(expectedAfter(before, 1, { A: 0x1A, F: 0x1F, A_: 0xA5, F_: 0x00 }));
    expect(result.tStates).toBe(4);
  });

  it("F は F' の値になり、StepResult にはその差が現れる", () => {
    const { result } = executeOne({ program: [EX_AF] });

    expect(result.changedFlags).toBe(0x00 ^ 0x1F);
    expect(result.stateChanges).toEqual([
      { key: 'A', oldValue: 0xA5, newValue: 0x1A },
      { key: 'F', oldValue: 0x00, newValue: 0x1F },
      { key: 'A_', oldValue: 0x1A, newValue: 0xA5 },
      { key: 'F_', oldValue: 0x1F, newValue: 0x00 },
      { key: 'PC', oldValue: 0x0000, newValue: 0x0001 },
      { key: 'R', oldValue: 0x20, newValue: 0x21 },
    ]);
  });

  it('F は 8bit すべてが入れ替わる（未定義ビットも失われない）', () => {
    const { after } = executeOne({ program: [EX_AF], state: { F: 0xFF, F_: 0x28 } });
    expect(after.F).toBe(0x28);
    expect(after.F_).toBe(0xFF);
  });

  it('2 回続けると元に戻る', () => {
    const machine = createTestMachine({
      program: [EX_AF, EX_AF],
      state: { A: 0x12, F: 0x34, A_: 0x56, F_: 0x78 },
    });
    machine.stepN(2);
    expect(machine.state()).toMatchObject({ A: 0x12, F: 0x34, A_: 0x56, F_: 0x78 });
  });
});

describe('EXX', () => {
  it('BC・DE・HL を裏レジスタと入れ替える。AF・IX・IY・SP には触れない。1 バイト、4 T ステート', () => {
    const { before, after, result } = executeOne({ program: [EXX] });

    expect(after).toEqual(
      expectedAfter(before, 1, {
        B: 0x1B, C: 0x1C, D: 0x1D, E: 0x1E, H: 0x18, L: 0x11,
        B_: 0xB0, C_: 0xC0, D_: 0xD0, E_: 0xE0, H_: 0x80, L_: 0x10,
      }),
    );
    expect(result.tStates).toBe(4);
    expect(result.changedFlags).toBe(0x00);
    expect(result.memoryWrites).toEqual([]);
  });

  it('StepResult には、入れ替わった 12 レジスタがすべて現れる', () => {
    const { result } = executeOne({ program: [EXX] });
    expect(result.stateChanges.map((change) => change.key)).toEqual([
      'B', 'C', 'D', 'E', 'H', 'L',
      'B_', 'C_', 'D_', 'E_', 'H_', 'L_',
      'PC', 'R',
    ]);
  });

  it('2 回続けると元に戻る', () => {
    const machine = createTestMachine({ program: [EXX, EXX] });
    const before = machine.state();
    machine.stepN(2);
    expect(machine.state()).toEqual(expectedAfter(expectedAfter(before, 1), 1));
  });
});

describe('EX (SP),HL', () => {
  it('スタックの一番上の 16bit と HL を入れ替える。SP は動かない。1 バイト、19 T ステート', () => {
    // SP = 0xF000、HL = 0x8010
    const { machine, before, after, result } = executeOne({
      program: [EX_SP_HL],
      memory: { 0xF000: [0x34, 0x12] },
    });

    expect(after).toEqual(expectedAfter(before, 1, { H: 0x12, L: 0x34 }));
    expect(machine.memory.peek(0xF000)).toBe(0x10); // L
    expect(machine.memory.peek(0xF001)).toBe(0x80); // H
    expect(result.tStates).toBe(19);
  });

  it('メモリアクセスの順は、下位を読む → 上位を読む → 上位を書く → 下位を書く', () => {
    const { result } = executeOne({
      program: [EX_SP_HL],
      memory: { 0xF000: [0x34, 0x12] },
    });

    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: EX_SP_HL, kind: 'fetch' },
      { address: 0xF000, value: 0x34, kind: 'data' },
      { address: 0xF001, value: 0x12, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([
      { address: 0xF001, oldValue: 0x12, newValue: 0x80, status: 'written' },
      { address: 0xF000, oldValue: 0x34, newValue: 0x10, status: 'written' },
    ]);
  });

  it('SP = 0xFFFF なら、上位バイトは 0x0000 を読み書きする', () => {
    const { machine, after } = executeOne({
      origin: 0x0100,
      program: [EX_SP_HL],
      state: { SP: 0xFFFF },
      memory: { 0xFFFF: [0x34], 0x0000: [0x12] },
    });

    expect([after.H, after.L]).toEqual([0x12, 0x34]);
    expect(after.SP).toBe(0xFFFF);
    expect(machine.memory.peek(0xFFFF)).toBe(0x10);
    expect(machine.memory.peek(0x0000)).toBe(0x80);
  });

  it('スタックが ROM を指していると、HL には読んだ値が入るが、ROM は変わらない', () => {
    const { machine, after, result } = executeOne({
      regions: STANDARD_MAP,
      origin: 0x4000,
      program: [EX_SP_HL],
      state: { SP: 0x1000 },
      memory: { 0x1000: [0x34, 0x12] },
    });

    expect([after.H, after.L]).toEqual([0x12, 0x34]);
    expect(machine.memory.peek(0x1000)).toBe(0x34);
    expect(machine.memory.peek(0x1001)).toBe(0x12);
    expect(result.memoryWrites).toEqual([
      { address: 0x1001, oldValue: 0x12, newValue: 0x80, status: 'rom-protected' },
      { address: 0x1000, oldValue: 0x34, newValue: 0x10, status: 'rom-protected' },
    ]);
  });

  it('2 回続けると、HL もスタックも元に戻る', () => {
    const machine = createTestMachine({
      program: [EX_SP_HL, EX_SP_HL],
      state: { H: 0xAB, L: 0xCD, SP: 0x9000 },
    });
    machine.memory.load(0x9000, [0x34, 0x12]);

    machine.stepN(2);

    expect(machine.state()).toMatchObject({ H: 0xAB, L: 0xCD, SP: 0x9000 });
    expect(machine.memory.peek(0x9000)).toBe(0x34);
    expect(machine.memory.peek(0x9001)).toBe(0x12);
  });
});

describe('交換命令: フラグ', () => {
  it("EX DE,HL・EXX・EX (SP),HL は F を変えない（F が動くのは EX AF,AF' だけ）", () => {
    for (const opcode of [EX_DE_HL, EXX, EX_SP_HL]) {
      for (const flags of [0x00, 0xFF, 0x55, 0xAA]) {
        const { after, result } = executeOne({ program: [opcode], state: { F: flags } });
        expect(after.F).toBe(flags);
        expect(result.changedFlags).toBe(0x00);
      }
    }
  });
});

describe('交換命令: 小さなプログラム', () => {
  it('EXX で、表のレジスタを保ったまま裏のレジスタを作業用に使う', () => {
    const machine = createTestMachine({
      program: [
        0x01, 0x11, 0x11, // LD BC,0x1111
        EXX, //              EXX
        0x01, 0x22, 0x22, // LD BC,0x2222   ; 裏だったほうに入る
        EXX, //              EXX
        0x76, //             HALT
      ],
    });
    machine.runUntilHalt();
    expect(machine.state()).toMatchObject({ B: 0x11, C: 0x11, B_: 0x22, C_: 0x22 });
  });

  it('PUSH DE / EX (SP),HL / POP DE で、DE と HL が入れ替わる', () => {
    const machine = createTestMachine({
      program: [
        0x31, 0x00, 0x90, // LD SP,0x9000
        0x21, 0x11, 0x11, // LD HL,0x1111
        0x11, 0x22, 0x22, // LD DE,0x2222
        0xD5, //             PUSH DE
        EX_SP_HL, //         EX (SP),HL     ; HL = 0x2222、スタックに 0x1111
        0xD1, //             POP DE         ; DE = 0x1111
        0x76, //             HALT
      ],
    });
    machine.runUntilHalt();
    expect(machine.state()).toMatchObject({ H: 0x22, L: 0x22, D: 0x11, E: 0x11, SP: 0x9000 });
  });

  it('EX DE,HL で、DE に対して ADD HL,ss 相当の計算をする', () => {
    const machine = createTestMachine({
      program: [
        0x11, 0x00, 0x10, // LD DE,0x1000
        0x01, 0x34, 0x02, // LD BC,0x0234
        EX_DE_HL, //         EX DE,HL
        0x09, //             ADD HL,BC
        EX_DE_HL, //         EX DE,HL      ; DE = 0x1234
        0x76, //             HALT
      ],
      state: { H: 0xAB, L: 0xCD },
    });
    machine.runUntilHalt();
    expect(machine.state()).toMatchObject({ D: 0x12, E: 0x34, H: 0xAB, L: 0xCD });
  });
});
