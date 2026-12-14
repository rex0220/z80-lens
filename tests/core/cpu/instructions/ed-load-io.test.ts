import { describe, expect, it } from 'vitest';
import type { CpuState } from '../../../../src/core';
import { in8Flags } from '../../../../src/core/cpu/alu';
import { executeOne, expectedAfterEd } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

// ED の転送と入出力: LD (nn),dd / LD dd,(nn) / IN r,(C) / OUT (C),r

const ED = 0xED;

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

/** `dd`: 2bit のコード（Z80 マニュアルの表）と、16bit の値の入れ方・`DISTINCT_STATE` での値。 */
const DD: readonly {
  name: string;
  code: number;
  value: number;
  set: (value: number) => Partial<CpuState>;
}[] = [
  { name: 'BC', code: 0b00, value: 0xB0C0, set: (value) => ({ B: value >> 8, C: value & 0xFF }) },
  { name: 'DE', code: 0b01, value: 0xD0E0, set: (value) => ({ D: value >> 8, E: value & 0xFF }) },
  { name: 'HL', code: 0b10, value: 0x8010, set: (value) => ({ H: value >> 8, L: value & 0xFF }) },
  { name: 'SP', code: 0b11, value: 0xF000, set: (value) => ({ SP: value }) },
];

type Reg8 = 'B' | 'C' | 'D' | 'E' | 'H' | 'L' | 'A';

/** レジスタと、オペコードに埋め込まれる 3bit のコード（Z80 マニュアルの表）。 */
const REGISTERS: readonly { name: Reg8; code: number }[] = [
  { name: 'B', code: 0b000 },
  { name: 'C', code: 0b001 },
  { name: 'D', code: 0b010 },
  { name: 'E', code: 0b011 },
  { name: 'H', code: 0b100 },
  { name: 'L', code: 0b101 },
  { name: 'A', code: 0b111 },
];

// ---------------------------------------------------------------------------
// LD (nn),dd / LD dd,(nn)
// ---------------------------------------------------------------------------

describe('LD (nn),dd（ED 43 / 53 / 63 / 73）', () => {
  it.each(DD)(
    'LD (nn),$name: 下位を (nn) へ、上位を (nn+1) へ書く。レジスタもフラグも変えない。4 バイト、20 T',
    ({ code, value }) => {
      const opcode = 0x43 | (code << 4);
      for (const flags of [0x00, 0xFF]) {
        const { machine, before, after, result } = executeOne({
          program: [ED, opcode, 0x00, 0x90],
          state: { F: flags },
        });

        expect([machine.memory.peek(0x9000), machine.memory.peek(0x9001)]).toEqual([
          value & 0xFF,
          value >> 8,
        ]);
        expect(after).toEqual(expectedAfterEd(before, 4));
        expect(result.tStates).toBe(20);
        expect(result.bytes).toEqual([ED, opcode, 0x00, 0x90]);
        expect(result.memoryReads).toEqual([
          { address: 0x0000, value: ED, kind: 'fetch' },
          { address: 0x0001, value: opcode, kind: 'fetch' },
          { address: 0x0002, value: 0x00, kind: 'fetch' },
          { address: 0x0003, value: 0x90, kind: 'fetch' },
        ]);
        expect(result.memoryWrites).toEqual([
          { address: 0x9000, oldValue: 0x00, newValue: value & 0xFF, status: 'written' },
          { address: 0x9001, oldValue: 0x00, newValue: value >> 8, status: 'written' },
        ]);
      }
    },
  );

  it('前後のバイト（nn-1 と nn+2）は変えない', () => {
    const { machine } = executeOne({
      program: [ED, 0x43, 0x01, 0x90], // LD (0x9001),BC
      memory: { 0x9000: [0x11, 0x22, 0x33, 0x44] },
    });
    expect([0x9000, 0x9001, 0x9002, 0x9003].map((address) => machine.memory.peek(address))).toEqual([
      0x11, 0xC0, 0xB0, 0x44,
    ]);
  });

  it('nn = 0xFFFF のとき、上位バイトは 0x0000 へ書く', () => {
    const { machine } = executeOne({ origin: 0x0100, program: [ED, 0x53, 0xFF, 0xFF] }); // LD (0xFFFF),DE
    expect([machine.memory.peek(0xFFFF), machine.memory.peek(0x0000)]).toEqual([0xE0, 0xD0]);
  });

  it('ROM と RAM の境界をまたぐと、ROM 側の 1 バイトだけが無視される', () => {
    const { machine, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [ED, 0x73, 0xFF, 0x3F], // LD (0x3FFF),SP
    });

    expect([machine.memory.peek(0x3FFF), machine.memory.peek(0x4000)]).toEqual([0x00, 0xF0]);
    expect(result.memoryWrites).toEqual([
      { address: 0x3FFF, oldValue: 0x00, newValue: 0x00, status: 'rom-protected' },
      { address: 0x4000, oldValue: 0x00, newValue: 0xF0, status: 'written' },
    ]);
  });
});

describe('LD dd,(nn)（ED 4B / 5B / 6B / 7B）', () => {
  it.each(DD)(
    'LD $name,(nn): (nn) を下位へ、(nn+1) を上位へ読む。そのレジスタだけを変える。4 バイト、20 T',
    ({ code, set }) => {
      const opcode = 0x4B | (code << 4);
      for (const flags of [0x00, 0xFF]) {
        const { machine, before, after, result } = executeOne({
          program: [ED, opcode, 0x00, 0x90],
          state: { F: flags },
          memory: { 0x9000: [0x34, 0x12] },
        });

        expect(after).toEqual(expectedAfterEd(before, 4, set(0x1234)));
        expect(result.tStates).toBe(20);
        expect(result.bytes).toEqual([ED, opcode, 0x00, 0x90]);
        expect(result.memoryReads.slice(4)).toEqual([
          { address: 0x9000, value: 0x34, kind: 'data' },
          { address: 0x9001, value: 0x12, kind: 'data' },
        ]);
        expect(result.memoryWrites).toEqual([]);
        expect([machine.memory.peek(0x9000), machine.memory.peek(0x9001)]).toEqual([0x34, 0x12]);
      }
    },
  );

  it('nn = 0xFFFF のとき、上位バイトは 0x0000 から読む', () => {
    const { after } = executeOne({
      origin: 0x0100,
      program: [ED, 0x4B, 0xFF, 0xFF], // LD BC,(0xFFFF)
      memory: { 0xFFFF: [0xCD], 0x0000: [0xAB] },
    });
    expect([after.B, after.C]).toEqual([0xAB, 0xCD]);
  });

  it('命令が 0xFFFF をまたぐと、続きを 0x0000 から読む', () => {
    const machine = createTestMachine({ origin: 0xFFFE, state: { SP: 0x0000 } });
    machine.memory.load(0xFFFE, [ED, 0x7B]); //   LD SP,(0x9000)
    machine.memory.load(0x0000, [0x00, 0x90]);
    machine.memory.load(0x9000, [0x78, 0x56]);

    const result = machine.step();

    expect(machine.state().SP).toBe(0x5678);
    expect(machine.state().PC).toBe(0x0002);
    expect(result.bytes).toEqual([ED, 0x7B, 0x00, 0x90]);
  });
});

describe('LD (nn),dd と LD dd,(nn) の組み合わせ', () => {
  it('SP を退避して、別の値にしてから、元に戻す（ZEXDOC の枠組みが使う書き方）', () => {
    const machine = createTestMachine({
      program: [
        ED, 0x73, 0x00, 0x90, // LD (0x9000),SP
        0x31, 0x34, 0x12, //     LD SP,0x1234
        ED, 0x7B, 0x00, 0x90, // LD SP,(0x9000)
        0x76, //                 HALT
      ],
      state: { SP: 0xF000 },
    });
    const summary = machine.runUntilHalt();

    expect(machine.state().SP).toBe(0xF000);
    expect([machine.memory.peek(0x9000), machine.memory.peek(0x9001)]).toEqual([0x00, 0xF0]);
    expect(summary.tStates).toBe(20 + 10 + 20 + 4);
  });

  it('HL の長い形（ED 63 / ED 6B）は、短い形（22 / 2A）と同じ動きで、長さと T ステートだけが違う', () => {
    const long = executeOne({ program: [ED, 0x63, 0x00, 0x90] }); //  LD (0x9000),HL
    const short = executeOne({ program: [0x22, 0x00, 0x90] });
    expect([long.machine.memory.peek(0x9000), long.machine.memory.peek(0x9001)]).toEqual([
      short.machine.memory.peek(0x9000),
      short.machine.memory.peek(0x9001),
    ]);
    expect([long.result.tStates, short.result.tStates]).toEqual([20, 16]);
    expect([long.after.PC, short.after.PC]).toEqual([4, 3]);

    const longLoad = executeOne({ program: [ED, 0x6B, 0x00, 0x90], memory: { 0x9000: [0x34, 0x12] } });
    const shortLoad = executeOne({ program: [0x2A, 0x00, 0x90], memory: { 0x9000: [0x34, 0x12] } });
    expect([longLoad.after.H, longLoad.after.L]).toEqual([shortLoad.after.H, shortLoad.after.L]);
    expect([longLoad.result.tStates, shortLoad.result.tStates]).toEqual([20, 16]);
  });
});

// ---------------------------------------------------------------------------
// IN r,(C) / OUT (C),r
// ---------------------------------------------------------------------------

describe('IN r,(C)（ED 40 / 48 / 50 / 58 / 60 / 68 / 78）', () => {
  it('IN B,(C): ポート C の値を B へ読み、値からフラグを決める。2 バイト、12 T', () => {
    const machine = createTestMachine({ program: [ED, 0x40], state: { B: 0x00, C: 0x11, F: 0x13 } });
    machine.ioDevice.setInput(0x11, 0x80);
    const before = machine.state();

    const result = machine.step();

    // S と、引き継いだ C。H と N は消える
    expect(machine.state()).toEqual(expectedAfterEd(before, 2, { B: 0x80, F: 0x81 }));
    expect(result.tStates).toBe(12);
    expect(result.bytes).toEqual([ED, 0x40]);
    expect(result.ioEvents).toEqual([{ direction: 'in', port: 0x11, value: 0x80 }]);
    expect(machine.ioDevice.reads).toEqual([0x11]);
    expect(machine.ioDevice.writes).toEqual([]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: ED, kind: 'fetch' },
      { address: 0x0001, value: 0x40, kind: 'fetch' },
    ]);
    expect(result.memoryWrites).toEqual([]);
  });

  it.each(REGISTERS)('IN $name,(C): 名前どおりのレジスタへ読む。フラグは in8Flags と一致する', ({ name, code }) => {
    for (const input of [0x00, 0x01, 0x7F, 0x80, 0xFF]) {
      for (const flags of [0x00, 0xFF]) {
        const machine = createTestMachine({
          program: [ED, 0x40 | (code << 3)],
          state: { B: 0xB0, C: 0x22, D: 0xD0, E: 0xE0, H: 0x80, L: 0x10, A: 0xA5, F: flags },
        });
        machine.ioDevice.setInput(0x22, input);
        const before = machine.state();

        const result = machine.step();

        expect(machine.state(), `input=${input} F=${flags}`).toEqual(
          expectedAfterEd(before, 2, { [name]: input, F: in8Flags(input, flags) }),
        );
        expect(result.tStates).toBe(12);
        // IN C,(C) でも、ポート番号は読む前の C
        expect(machine.ioDevice.reads).toEqual([0x22]);
      }
    }
  });

  it('IN A,(n) と違い、0x00 を読むと Z が立つ', () => {
    const machine = createTestMachine({ program: [ED, 0x78], state: { C: 0x33, A: 0x55, F: 0x00 } });
    machine.ioDevice.setInput(0x33, 0x00);
    machine.step();
    expect([machine.state().A, machine.state().F]).toEqual([0x00, 0x44]); // Z, P/V
  });

  it('ポート番号は C だけで決まり、B の値は関係しない', () => {
    const machine = createTestMachine({ program: [ED, 0x78], state: { B: 0x12, C: 0x34 } });
    machine.ioDevice.setInput(0x34, 0x77);
    machine.ioDevice.setInput(0x12, 0x99);

    machine.step();

    expect(machine.state().A).toBe(0x77);
    expect(machine.ioDevice.reads).toEqual([0x34]);
  });
});

describe('OUT (C),r（ED 41 / 49 / 51 / 59 / 61 / 69 / 79）', () => {
  it.each(REGISTERS)('OUT (C),$name: 名前どおりのレジスタの値を、ポート C へ出す。何も変えない。2 バイト、12 T', ({ name, code }) => {
    for (const flags of [0x00, 0xFF]) {
      const { machine, before, after, result } = executeOne({
        program: [ED, 0x41 | (code << 3)],
        state: { F: flags },
      });

      // DISTINCT_STATE では C = 0xC0
      expect(machine.ioDevice.writes).toEqual([{ port: 0xC0, value: before[name] }]);
      expect(machine.ioDevice.reads).toEqual([]);
      expect(after).toEqual(expectedAfterEd(before, 2));
      expect(result.tStates).toBe(12);
      expect(result.ioEvents).toEqual([{ direction: 'out', port: 0xC0, value: before[name] }]);
      expect(result.memoryReads).toHaveLength(2);
      expect(result.memoryWrites).toEqual([]);
    }
  });

  it('小さなプログラム: C にポート番号を入れて、IN で読んだ値をそのまま OUT で返す', () => {
    const machine = createTestMachine({
      program: [
        0x0E, 0x11, // LD C,0x11
        ED, 0x78, //   IN A,(C)
        0x0E, 0x10, // LD C,0x10
        ED, 0x79, //   OUT (C),A
        0x76, //       HALT
      ],
    });
    machine.ioDevice.setInput(0x11, 0x5A);
    machine.runUntilHalt();

    expect(machine.ioDevice.reads).toEqual([0x11]);
    expect(machine.ioDevice.writes).toEqual([{ port: 0x10, value: 0x5A }]);
  });
});
