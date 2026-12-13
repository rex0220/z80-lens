import { describe, expect, it } from 'vitest';
import type { CpuState } from '../../../../src/core';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

/** `dd`（`LD dd,nn`）: 2bit のコードと、値 0x1234 を入れたときに変わるフィールド。 */
const DD: readonly { name: string; code: number; loaded: Partial<CpuState> }[] = [
  { name: 'BC', code: 0b00, loaded: { B: 0x12, C: 0x34 } },
  { name: 'DE', code: 0b01, loaded: { D: 0x12, E: 0x34 } },
  { name: 'HL', code: 0b10, loaded: { H: 0x12, L: 0x34 } },
  { name: 'SP', code: 0b11, loaded: { SP: 0x1234 } },
];

/**
 * `qq`（`PUSH qq` / `POP qq`）: 2bit のコード、`DISTINCT_STATE` での上位・下位バイト、
 * 値 0x1234 を入れたときに変わるフィールド。
 */
const QQ: readonly {
  name: string;
  code: number;
  high: number;
  low: number;
  loaded: Partial<CpuState>;
}[] = [
  { name: 'BC', code: 0b00, high: 0xB0, low: 0xC0, loaded: { B: 0x12, C: 0x34 } },
  { name: 'DE', code: 0b01, high: 0xD0, low: 0xE0, loaded: { D: 0x12, E: 0x34 } },
  { name: 'HL', code: 0b10, high: 0x80, low: 0x10, loaded: { H: 0x12, L: 0x34 } },
  { name: 'AF', code: 0b11, high: 0xA5, low: 0x00, loaded: { A: 0x12, F: 0x34 } },
];

// ---------------------------------------------------------------------------
// オペコードの割り当て
// ---------------------------------------------------------------------------

describe('16bit 転送とスタック: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it.each([
    { opcode: 0x01, mnemonic: 'LD BC,nn' },
    { opcode: 0x11, mnemonic: 'LD DE,nn' },
    { opcode: 0x21, mnemonic: 'LD HL,nn' },
    { opcode: 0x31, mnemonic: 'LD SP,nn' },
    { opcode: 0x2A, mnemonic: 'LD HL,(nn)' },
    { opcode: 0x22, mnemonic: 'LD (nn),HL' },
    { opcode: 0xF9, mnemonic: 'LD SP,HL' },
    { opcode: 0xC5, mnemonic: 'PUSH BC' },
    { opcode: 0xD5, mnemonic: 'PUSH DE' },
    { opcode: 0xE5, mnemonic: 'PUSH HL' },
    { opcode: 0xF5, mnemonic: 'PUSH AF' },
    { opcode: 0xC1, mnemonic: 'POP BC' },
    { opcode: 0xD1, mnemonic: 'POP DE' },
    { opcode: 0xE1, mnemonic: 'POP HL' },
    { opcode: 0xF1, mnemonic: 'POP AF' },
  ])('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });

  it('PUSH と POP は 4 個ずつ', () => {
    const mnemonics = table.defined().map((definition) => definition.mnemonic);
    expect(mnemonics.filter((mnemonic) => mnemonic.startsWith('PUSH '))).toHaveLength(4);
    expect(mnemonics.filter((mnemonic) => mnemonic.startsWith('POP '))).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// LD dd,nn
// ---------------------------------------------------------------------------

describe('LD dd,nn', () => {
  it.each(DD)(
    'LD $name,nn: 即値（下位バイトが先）を入れ、PC が 3 進み、10 T ステート',
    ({ code, loaded }) => {
      const opcode = 0x01 | (code << 4);
      const { before, after, result } = executeOne({ program: [opcode, 0x34, 0x12] });

      expect(after).toEqual(expectedAfter(before, 3, loaded));
      expect(result.tStates).toBe(10);
      expect(result.bytes).toEqual([opcode, 0x34, 0x12]);
      expect(result.memoryReads).toEqual([
        { address: 0x0000, value: opcode, kind: 'fetch' },
        { address: 0x0001, value: 0x34, kind: 'fetch' },
        { address: 0x0002, value: 0x12, kind: 'fetch' },
      ]);
      expect(result.memoryWrites).toEqual([]);
    },
  );

  it('即値の両端（0x0000 と 0xFFFF）を入れられ、フラグは変わらない', () => {
    const zero = executeOne({ program: [0x21, 0x00, 0x00], state: { F: 0x00 } });
    expect([zero.after.H, zero.after.L]).toEqual([0x00, 0x00]);
    expect(zero.after.F).toBe(0x00); // 0 を入れても Z は立たない

    const max = executeOne({ program: [0x31, 0xFF, 0xFF], state: { F: 0xFF } });
    expect(max.after.SP).toBe(0xFFFF);
    expect(max.after.F).toBe(0xFF);
  });

  it('命令が 0xFFFF をまたぐと、即値の残りを 0x0000 から読む', () => {
    const { after } = executeOne({
      origin: 0xFFFE,
      program: [0x01, 0x34],
      memory: { 0x0000: [0x12] },
    });
    expect([after.B, after.C]).toEqual([0x12, 0x34]);
    expect(after.PC).toBe(0x0001);
  });
});

// ---------------------------------------------------------------------------
// LD HL,(nn) / LD (nn),HL / LD SP,HL
// ---------------------------------------------------------------------------

describe('LD HL,(nn)', () => {
  it('(nn) を L へ、(nn+1) を H へ読み、16 T ステート', () => {
    const { before, after, result } = executeOne({
      program: [0x2A, 0x00, 0x90],
      memory: { 0x9000: [0x34, 0x12] },
    });

    expect(after).toEqual(expectedAfter(before, 3, { H: 0x12, L: 0x34 }));
    expect(result.tStates).toBe(16);
    expect(result.bytes).toEqual([0x2A, 0x00, 0x90]);
    expect(result.memoryReads.slice(3)).toEqual([
      { address: 0x9000, value: 0x34, kind: 'data' },
      { address: 0x9001, value: 0x12, kind: 'data' },
    ]);
  });

  it('nn = 0xFFFF のとき、上位バイトは 0x0000 から読む', () => {
    const { after } = executeOne({
      origin: 0x0100,
      program: [0x2A, 0xFF, 0xFF],
      memory: { 0xFFFF: [0x34], 0x0000: [0x12] },
    });
    expect([after.H, after.L]).toEqual([0x12, 0x34]);
  });
});

describe('LD (nn),HL', () => {
  it('L を (nn) へ、H を (nn+1) へ書き、16 T ステート', () => {
    const { machine, before, after, result } = executeOne({
      program: [0x22, 0x00, 0x90],
      memory: { 0x9000: [0xAA, 0xBB] },
    });

    expect(after).toEqual(expectedAfter(before, 3));
    expect(machine.memory.peek(0x9000)).toBe(0x10); // L
    expect(machine.memory.peek(0x9001)).toBe(0x80); // H
    expect(result.tStates).toBe(16);
    // 下位バイト → 上位バイトの順に書く
    expect(result.memoryWrites).toEqual([
      { address: 0x9000, oldValue: 0xAA, newValue: 0x10, status: 'written' },
      { address: 0x9001, oldValue: 0xBB, newValue: 0x80, status: 'written' },
    ]);
  });

  it('nn = 0xFFFF のとき、上位バイトは 0x0000 へ書く', () => {
    const { machine } = executeOne({ origin: 0x0100, program: [0x22, 0xFF, 0xFF] });
    expect(machine.memory.peek(0xFFFF)).toBe(0x10);
    expect(machine.memory.peek(0x0000)).toBe(0x80);
  });

  it('ROM と RAM の境界をまたぐと、ROM 側の 1 バイトだけが無視される', () => {
    const { machine, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [0x22, 0xFF, 0x3F], // LD (0x3FFF),HL
      state: { H: 0x12, L: 0x34 },
    });

    expect(machine.memory.peek(0x3FFF)).toBe(0x00); // ROM: 変わらない
    expect(machine.memory.peek(0x4000)).toBe(0x12); // RAM: H が書かれる
    expect(result.memoryWrites).toEqual([
      { address: 0x3FFF, oldValue: 0x00, newValue: 0x34, status: 'rom-protected' },
      { address: 0x4000, oldValue: 0x00, newValue: 0x12, status: 'written' },
    ]);
  });

  it('LD (nn),HL で書いた値を LD HL,(nn) で読み戻せる', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0xCD, 0xAB, // LD HL,0xABCD
        0x22, 0x00, 0x90, // LD (0x9000),HL
        0x21, 0x00, 0x00, // LD HL,0x0000
        0x2A, 0x00, 0x90, // LD HL,(0x9000)
        0x76, //             HALT
      ],
    });
    machine.runUntilHalt();
    const state = machine.state();
    expect([state.H, state.L]).toEqual([0xAB, 0xCD]);
    expect(machine.memory.peek(0x9000)).toBe(0xCD);
    expect(machine.memory.peek(0x9001)).toBe(0xAB);
  });
});

describe('LD SP,HL', () => {
  it('HL の値を SP へ入れ、6 T ステート。メモリには触れない', () => {
    const { before, after, result } = executeOne({ program: [0xF9] });

    expect(after).toEqual(expectedAfter(before, 1, { SP: 0x8010 }));
    expect(result.tStates).toBe(6);
    expect(result.memoryReads).toHaveLength(1); // オペコードの取り出しだけ
    expect(result.memoryWrites).toEqual([]);
  });

  it('H が上位、L が下位になる', () => {
    const { after } = executeOne({ program: [0xF9], state: { H: 0x12, L: 0x34 } });
    expect(after.SP).toBe(0x1234);
  });
});

// ---------------------------------------------------------------------------
// PUSH qq
// ---------------------------------------------------------------------------

describe('PUSH qq', () => {
  it.each(QQ)(
    'PUSH $name: SP-1 に上位、SP-2 に下位を書き、SP が 2 減り、11 T ステート',
    ({ code, high, low }) => {
      const opcode = 0xC5 | (code << 4);
      const { machine, before, after, result } = executeOne({
        program: [opcode],
        memory: { 0xEFFE: [0x11, 0x22] },
      });

      // レジスタは SP 以外変わらない
      expect(after).toEqual(expectedAfter(before, 1, { SP: 0xEFFE }));
      expect(machine.memory.peek(0xEFFF)).toBe(high);
      expect(machine.memory.peek(0xEFFE)).toBe(low);
      expect(result.tStates).toBe(11);
      // 上位バイト → 下位バイトの順に書く
      expect(result.memoryWrites).toEqual([
        { address: 0xEFFF, oldValue: 0x22, newValue: high, status: 'written' },
        { address: 0xEFFE, oldValue: 0x11, newValue: low, status: 'written' },
      ]);
    },
  );

  it('PUSH AF は A を上位、F を下位として積む（F は 8bit すべて）', () => {
    const { machine } = executeOne({ program: [0xF5], state: { A: 0x12, F: 0xFF } });
    expect(machine.memory.peek(0xEFFF)).toBe(0x12);
    expect(machine.memory.peek(0xEFFE)).toBe(0xFF);
  });

  it('SP の前後（SP と SP-3）のメモリを変えない', () => {
    const { machine } = executeOne({
      program: [0xC5],
      memory: { 0xEFFD: [0x01, 0x02, 0x03, 0x04] },
    });
    expect(machine.memory.peek(0xEFFD)).toBe(0x01);
    expect(machine.memory.peek(0xF000)).toBe(0x04);
  });

  it('SP = 0x0001 から積むと、0x0000 と 0xFFFF に書いて SP は 0xFFFF になる', () => {
    const { machine, after } = executeOne({
      origin: 0x0100,
      program: [0xC5],
      state: { SP: 0x0001 },
    });
    expect(after.SP).toBe(0xFFFF);
    expect(machine.memory.peek(0x0000)).toBe(0xB0);
    expect(machine.memory.peek(0xFFFF)).toBe(0xC0);
  });

  it('リセット直後の SP（0xFFFF）から積める', () => {
    const { machine, after } = executeOne({ program: [0xC5], state: { SP: 0xFFFF } });
    expect(after.SP).toBe(0xFFFD);
    expect(machine.memory.peek(0xFFFE)).toBe(0xB0);
    expect(machine.memory.peek(0xFFFD)).toBe(0xC0);
  });

  it('ROM へ向けて積むと、SP だけが進み、書き込みは rom-protected として記録される', () => {
    const { machine, after, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [0xC5],
      state: { SP: 0x2000 },
    });
    expect(after.SP).toBe(0x1FFE);
    expect(machine.memory.peek(0x1FFF)).toBe(0x00);
    expect(machine.memory.peek(0x1FFE)).toBe(0x00);
    expect(result.memoryWrites.map((write) => write.status)).toEqual([
      'rom-protected',
      'rom-protected',
    ]);
  });
});

// ---------------------------------------------------------------------------
// POP qq
// ---------------------------------------------------------------------------

describe('POP qq', () => {
  it.each(QQ)(
    'POP $name: SP から下位、SP+1 から上位を読み、SP が 2 増え、10 T ステート',
    ({ code, loaded }) => {
      const opcode = 0xC1 | (code << 4);
      const { before, after, result } = executeOne({
        program: [opcode],
        memory: { 0xF000: [0x34, 0x12] },
      });

      expect(after).toEqual(expectedAfter(before, 1, { ...loaded, SP: 0xF002 }));
      expect(result.tStates).toBe(10);
      expect(result.memoryReads.slice(1)).toEqual([
        { address: 0xF000, value: 0x34, kind: 'data' },
        { address: 0xF001, value: 0x12, kind: 'data' },
      ]);
      expect(result.memoryWrites).toEqual([]);
    },
  );

  it('POP AF は F を 8bit すべて読み込む（未定義ビット 5 / 3 を含む）', () => {
    for (const flags of [0x00, 0xFF, 0x28, 0xD7, 0x55, 0xAA]) {
      const { after, result } = executeOne({
        program: [0xF1],
        state: { F: 0x00 },
        memory: { 0xF000: [flags, 0x99] },
      });
      expect(after.F).toBe(flags);
      expect(after.A).toBe(0x99);
      expect(result.changedFlags).toBe(flags);
    }
  });

  it('POP AF 以外は F を変えない', () => {
    for (const opcode of [0xC1, 0xD1, 0xE1]) {
      for (const flags of [0x00, 0xFF]) {
        const { after } = executeOne({
          program: [opcode],
          state: { F: flags },
          memory: { 0xF000: [0x55, 0xAA] },
        });
        expect(after.F).toBe(flags);
      }
    }
  });

  it('スタックのメモリを書き換えない', () => {
    const { machine } = executeOne({ program: [0xC1], memory: { 0xF000: [0x34, 0x12] } });
    expect(machine.memory.peek(0xF000)).toBe(0x34);
    expect(machine.memory.peek(0xF001)).toBe(0x12);
  });

  it('SP = 0xFFFF から取り出すと、上位は 0x0000 から読み、SP は 0x0001 になる', () => {
    const { after } = executeOne({
      origin: 0x0100,
      program: [0xD1],
      state: { SP: 0xFFFF },
      memory: { 0xFFFF: [0x34], 0x0000: [0x12] },
    });
    expect([after.D, after.E]).toEqual([0x12, 0x34]);
    expect(after.SP).toBe(0x0001);
  });

  it('SP = 0xFFFE から取り出すと、SP はちょうど 0x0000 に戻る', () => {
    const { after } = executeOne({
      origin: 0x0100,
      program: [0xE1],
      state: { SP: 0xFFFE },
      memory: { 0xFFFE: [0x34, 0x12] },
    });
    expect([after.H, after.L]).toEqual([0x12, 0x34]);
    expect(after.SP).toBe(0x0000);
  });
});

// ---------------------------------------------------------------------------
// フラグ
// ---------------------------------------------------------------------------

describe('16bit 転送とスタック: フラグ', () => {
  it('POP AF 以外の 14 命令は F を変えない', () => {
    const opcodes = [
      0x01, 0x11, 0x21, 0x31, 0x2A, 0x22, 0xF9, 0xC5, 0xD5, 0xE5, 0xF5, 0xC1, 0xD1, 0xE1,
    ];
    for (const opcode of opcodes) {
      for (const flags of [0x00, 0xFF]) {
        const { after, result } = executeOne({
          program: [opcode, 0x00, 0x90],
          state: { F: flags },
          memory: { 0xF000: [0x55, 0xAA] },
        });
        expect(after.F, `opcode ${opcode.toString(16)}`).toBe(flags);
        expect(result.changedFlags).toBe(0x00);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 結合: スタックの積み下ろし
// ---------------------------------------------------------------------------

describe('スタックの積み下ろし', () => {
  it('PUSH した値を同じレジスタへ POP すると、元の値と SP に戻る', () => {
    for (const { name, code } of QQ) {
      const machine = createTestMachine({
        program: [0xC5 | (code << 4), 0xC1 | (code << 4), 0x76],
        state: { A: 0x12, F: 0x34, B: 0x56, C: 0x78, D: 0x9A, E: 0xBC, H: 0xDE, L: 0xF0, SP: 0x9000 },
      });
      const before = machine.state();
      machine.runUntilHalt();
      const after = machine.state();
      expect(
        { ...after, PC: before.PC, R: before.R, halted: before.halted },
        `PUSH/POP ${name}`,
      ).toEqual(before);
    }
  });

  it('PUSH BC → POP DE で、BC の値が DE へ移る', () => {
    const machine = createTestMachine({
      program: [0xC5, 0xD1, 0x76],
      state: { B: 0x12, C: 0x34, D: 0x00, E: 0x00, SP: 0x9000 },
    });
    machine.runUntilHalt();
    const state = machine.state();
    expect([state.D, state.E]).toEqual([0x12, 0x34]);
    expect([state.B, state.C]).toEqual([0x12, 0x34]);
    expect(state.SP).toBe(0x9000);
  });

  it('後から積んだものが先に出る（LIFO）。SP は積むと下がり、下ろすと上がる', () => {
    const machine = createTestMachine({
      program: [
        0x31, 0x00, 0x90, // LD SP,0x9000
        0x01, 0x11, 0x11, // LD BC,0x1111
        0x11, 0x22, 0x22, // LD DE,0x2222
        0x21, 0x33, 0x33, // LD HL,0x3333
        0xC5, //             PUSH BC
        0xD5, //             PUSH DE
        0xE5, //             PUSH HL
        0xC1, //             POP BC   ← 0x3333
        0xD1, //             POP DE   ← 0x2222
        0xE1, //             POP HL   ← 0x1111
        0x76, //             HALT
      ],
    });

    const results = machine.stepN(10);
    const spAfterEachStep = results.map(
      (result) => result.stateChanges.find((change) => change.key === 'SP')?.newValue,
    );
    expect(spAfterEachStep).toEqual([
      0x9000, undefined, undefined, undefined, // LD SP,nn と 16bit の LD 3 つ
      0x8FFE, 0x8FFC, 0x8FFA, //                 PUSH × 3
      0x8FFC, 0x8FFE, 0x9000, //                 POP × 3
    ]);

    const state = machine.state();
    expect([state.B, state.C]).toEqual([0x33, 0x33]);
    expect([state.D, state.E]).toEqual([0x22, 0x22]);
    expect([state.H, state.L]).toEqual([0x11, 0x11]);

    // スタックに積んだ値は、下ろした後もメモリに残っている
    expect(machine.memory.peek(0x8FFF)).toBe(0x11);
    expect(machine.memory.peek(0x8FFE)).toBe(0x11);
    expect(machine.memory.peek(0x8FFD)).toBe(0x22);
    expect(machine.memory.peek(0x8FFB)).toBe(0x33);
  });

  it('T ステートの合計: LD dd,nn 10 / PUSH 11 / POP 10 / LD SP,HL 6', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x90, // LD HL,0x9000   10
        0xF9, //             LD SP,HL        6
        0xE5, //             PUSH HL        11
        0xC1, //             POP BC         10
        0x76, //             HALT            4
      ],
    });
    const summary = machine.runUntilHalt();
    expect(summary.steps).toBe(5);
    expect(summary.tStates).toBe(10 + 6 + 11 + 10 + 4);
    const state = machine.state();
    expect([state.B, state.C]).toEqual([0x90, 0x00]);
    expect(state.SP).toBe(0x9000);
  });

  it('PUSH AF → POP BC で、A が B に、F が C に入る', () => {
    const machine = createTestMachine({
      program: [0xF5, 0xC1, 0x76],
      state: { A: 0x12, F: 0xD7, SP: 0x9000 },
    });
    machine.runUntilHalt();
    const state = machine.state();
    expect([state.B, state.C]).toEqual([0x12, 0xD7]);
  });
});
