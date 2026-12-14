import { describe, expect, it } from 'vitest';
import { bit8, res8, set8 } from '../../../../src/core/cpu/alu';
import { executeOne, expectedAfterCb } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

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
const HL_CODE = 0b110;
const BITS = [0, 1, 2, 3, 4, 5, 6, 7];

/** `DISTINCT_STATE` での HL の値。 */
const HL = 0x8010;

const CB = 0xCB;

/** `CB` の次のバイトの上位 2 ビット（Z80 マニュアルの表）。下位は `bbb rrr`。 */
const BIT = 0b01_000_000;
const RES = 0b10_000_000;
const SET = 0b11_000_000;

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

// ---------------------------------------------------------------------------
// BIT
//
// F の並び: S=0x80 Z=0x40 5=0x20 H=0x10 3=0x08 P/V=0x04 N=0x02 C=0x01
// ---------------------------------------------------------------------------

describe('BIT b,r: 手計算の期待値', () => {
  it.each([
    // 調べたビットが 1: Z = 0、H = 1
    { name: 'BIT 0,B', opcode: 0x40, value: { B: 0x01 }, f: 0x00, F: 0x10 },
    { name: 'BIT 6,D', opcode: 0x72, value: { D: 0x40 }, f: 0x00, F: 0x10 },
    // 調べたビットが 0: Z = 1。P/V も同じ値になる
    { name: 'BIT 0,B', opcode: 0x40, value: { B: 0x00 }, f: 0x00, F: 0x54 },
    { name: 'BIT 4,E', opcode: 0x63, value: { E: 0x00 }, f: 0x00, F: 0x54 },
    // bit7 を調べて立っていたときだけ、S が立つ
    { name: 'BIT 7,A', opcode: 0x7F, value: { A: 0x80 }, f: 0x00, F: 0x90 },
    { name: 'BIT 7,A', opcode: 0x7F, value: { A: 0x40 }, f: 0x00, F: 0x54 },
    // C は元のまま、N は消える
    { name: 'BIT 1,C', opcode: 0x49, value: { C: 0x02 }, f: 0x03, F: 0x11 },
    { name: 'BIT 1,C', opcode: 0x49, value: { C: 0x00 }, f: 0xC3, F: 0x55 },
    // 未定義ビット 5 / 3 は、調べた値から写す
    { name: 'BIT 2,L', opcode: 0x55, value: { L: 0x2C }, f: 0x00, F: 0x38 },
  ])(
    '$name（$value、F = $f）: F = $F。変えるのは F だけ。2 バイト、8 T ステート',
    ({ opcode, value, f, F }) => {
      const { before, after, result } = executeOne({ program: [CB, opcode], state: { ...value, F: f } });

      expect(after).toEqual(expectedAfterCb(before, { F }));
      expect(result.tStates).toBe(8);
      expect(result.bytes).toEqual([CB, opcode]);
      expect(result.memoryReads).toEqual([
        { address: 0x0000, value: CB, kind: 'fetch' },
        { address: 0x0001, value: opcode, kind: 'fetch' },
      ]);
      expect(result.memoryWrites).toEqual([]);
      expect(result.ioEvents).toEqual([]);
    },
  );
});

describe('BIT b,r: 8 ビット × 7 レジスタ', () => {
  it.each(BITS)('BIT %i,r: 指定したレジスタの、指定したビットを調べる。変えるのは F だけ', (bit) => {
    for (const register of REGISTERS) {
      // そのビットだけが 1 の値と、そのビットだけが 0 の値
      for (const value of [1 << bit, 0xFF ^ (1 << bit)]) {
        for (const flags of [0x00, 0xFF]) {
          const { before, after, result } = executeOne({
            program: [CB, BIT | (bit << 3) | register.code],
            state: { [register.name]: value, F: flags },
          });

          expect(after, `${register.name}=${value} F=${flags}`).toEqual(
            expectedAfterCb(before, { F: bit8(bit, value, flags) }),
          );
          expect((after.F & 0x40) !== 0, `${register.name}=${value}`).toBe(value !== 1 << bit);
          expect(result.tStates).toBe(8);
          expect(result.memoryWrites).toEqual([]);
        }
      }
    }
  });
});

describe('BIT b,(HL)', () => {
  it('BIT 7,(HL): メモリを読むだけで書かない。12 T ステート', () => {
    const { machine, before, after, result } = executeOne({
      program: [CB, 0x7E],
      state: { F: 0x01 },
      memory: { [HL]: [0x80] },
    });

    expect(after).toEqual(expectedAfterCb(before, { F: 0x91 })); // S, H, 引き継いだ C
    expect(machine.memory.peek(HL)).toBe(0x80);
    expect(result.tStates).toBe(12);
    expect(result.bytes).toEqual([CB, 0x7E]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: CB, kind: 'fetch' },
      { address: 0x0001, value: 0x7E, kind: 'fetch' },
      { address: HL, value: 0x80, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([]);
  });

  it.each(BITS)('BIT %i,(HL): レジスタ版と同じフラグになる', (bit) => {
    for (const value of [1 << bit, 0xFF ^ (1 << bit), 0x00, 0xFF]) {
      for (const flags of [0x00, 0xFF]) {
        const { before, after, result } = executeOne({
          program: [CB, BIT | (bit << 3) | HL_CODE],
          state: { F: flags },
          memory: { [HL]: [value] },
        });

        expect(after, `value=${value} F=${flags}`).toEqual(
          expectedAfterCb(before, { F: bit8(bit, value, flags) }),
        );
        expect(result.tStates).toBe(12);
        expect(result.memoryWrites).toEqual([]);
      }
    }
  });

  it('ROM の中の値も調べられる（書かないので、書き込みの記録は残らない）', () => {
    const { after, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [CB, 0x46], // BIT 0,(HL)
      state: { H: 0x00, L: 0x10, F: 0x00 },
      memory: { 0x0010: [0x01] },
    });

    expect(after.F).toBe(0x10);
    expect(result.memoryWrites).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// RES / SET
// ---------------------------------------------------------------------------

describe('RES b,r / SET b,r: 手計算の期待値', () => {
  it.each([
    { name: 'RES 0,B', opcode: 0x80, value: { B: 0xFF }, f: 0x00, changes: { B: 0xFE } },
    { name: 'RES 7,A', opcode: 0xBF, value: { A: 0xFF }, f: 0xFF, changes: { A: 0x7F } },
    { name: 'RES 3,E', opcode: 0x9B, value: { E: 0x0F }, f: 0x00, changes: { E: 0x07 } },
    { name: 'SET 0,B', opcode: 0xC0, value: { B: 0x00 }, f: 0x00, changes: { B: 0x01 } },
    { name: 'SET 7,A', opcode: 0xFF, value: { A: 0x00 }, f: 0xFF, changes: { A: 0x80 } },
    { name: 'SET 3,E', opcode: 0xDB, value: { E: 0xF0 }, f: 0x00, changes: { E: 0xF8 } },
  ])(
    '$name（$value、F = $f）: $changes。フラグは変えない。2 バイト、8 T ステート',
    ({ opcode, value, f, changes }) => {
      const { before, after, result } = executeOne({ program: [CB, opcode], state: { ...value, F: f } });

      expect(after).toEqual(expectedAfterCb(before, changes));
      expect(after.F).toBe(f);
      expect(result.changedFlags).toBe(0);
      expect(result.tStates).toBe(8);
      expect(result.bytes).toEqual([CB, opcode]);
      expect(result.memoryReads).toHaveLength(2);
      expect(result.memoryWrites).toEqual([]);
      expect(result.ioEvents).toEqual([]);
    },
  );

  it('もともとその値だったビットには、何も起きない（状態の変化は PC と R だけ）', () => {
    const res = executeOne({ program: [CB, 0x80], state: { B: 0xFE } }); // RES 0,B
    expect(res.result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R']);

    const set = executeOne({ program: [CB, 0xC0], state: { B: 0x01 } }); // SET 0,B
    expect(set.result.stateChanges.map(({ key }) => key)).toEqual(['PC', 'R']);
  });
});

describe('RES b,r / SET b,r: 8 ビット × 7 レジスタ', () => {
  it.each(BITS)('RES %i,r / SET %i,r: 指定したレジスタの、指定したビットだけを変える', (bit) => {
    for (const register of REGISTERS) {
      for (const value of [0x00, 0xFF, 0xA5, 0x5A]) {
        for (const flags of [0x00, 0xFF]) {
          const state = { [register.name]: value, F: flags };

          const res = executeOne({ program: [CB, RES | (bit << 3) | register.code], state });
          expect(res.after, `RES ${bit},${register.name} value=${value}`).toEqual(
            expectedAfterCb(res.before, { [register.name]: res8(bit, value) }),
          );
          expect(res.result.tStates).toBe(8);

          const set = executeOne({ program: [CB, SET | (bit << 3) | register.code], state });
          expect(set.after, `SET ${bit},${register.name} value=${value}`).toEqual(
            expectedAfterCb(set.before, { [register.name]: set8(bit, value) }),
          );
          expect(set.result.tStates).toBe(8);
        }
      }
    }
  });
});

describe('RES b,(HL) / SET b,(HL)', () => {
  it('RES 7,(HL): メモリを読んでビットを消して書き戻し、15 T ステート。レジスタもフラグも変えない', () => {
    const { machine, before, after, result } = executeOne({
      program: [CB, 0xBE],
      state: { F: 0xFF },
      memory: { [HL]: [0xFF] },
    });

    expect(machine.memory.peek(HL)).toBe(0x7F);
    expect(after).toEqual(expectedAfterCb(before));
    expect(result.tStates).toBe(15);
    expect(result.bytes).toEqual([CB, 0xBE]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: CB, kind: 'fetch' },
      { address: 0x0001, value: 0xBE, kind: 'fetch' },
      { address: HL, value: 0xFF, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0xFF, newValue: 0x7F, status: 'written' },
    ]);
  });

  it('SET 0,(HL): メモリを読んでビットを立てて書き戻し、15 T ステート。レジスタもフラグも変えない', () => {
    const { machine, before, after, result } = executeOne({
      program: [CB, 0xC6],
      state: { F: 0x00 },
      memory: { [HL]: [0x00] },
    });

    expect(machine.memory.peek(HL)).toBe(0x01);
    expect(after).toEqual(expectedAfterCb(before));
    expect(result.tStates).toBe(15);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x00, newValue: 0x01, status: 'written' },
    ]);
  });

  it.each(BITS)('RES %i,(HL) / SET %i,(HL): HL が指す 1 バイトの、指定したビットだけを変える', (bit) => {
    for (const value of [0x00, 0xFF, 0xA5, 0x5A]) {
      const memory = { [HL - 1]: [0x11, value, 0x33] };

      const res = executeOne({ program: [CB, RES | (bit << 3) | HL_CODE], memory });
      expect([HL - 1, HL, HL + 1].map((address) => res.machine.memory.peek(address))).toEqual([
        0x11,
        res8(bit, value),
        0x33,
      ]);
      expect(res.after).toEqual(expectedAfterCb(res.before));
      expect(res.result.tStates).toBe(15);

      const set = executeOne({ program: [CB, SET | (bit << 3) | HL_CODE], memory });
      expect([HL - 1, HL, HL + 1].map((address) => set.machine.memory.peek(address))).toEqual([
        0x11,
        set8(bit, value),
        0x33,
      ]);
      expect(set.after).toEqual(expectedAfterCb(set.before));
      expect(set.result.tStates).toBe(15);
    }
  });

  it('もともとその値だったビットでも、同じ値を書き戻す（書き込みは起きる）', () => {
    const { result } = executeOne({ program: [CB, 0xC6], memory: { [HL]: [0x01] } }); // SET 0,(HL)
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x01, newValue: 0x01, status: 'written' },
    ]);
  });

  it('ROM を指していると、メモリは変わらず rom-protected が記録される', () => {
    const { machine, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [CB, 0xFE], // SET 7,(HL)
      state: { H: 0x00, L: 0x10 },
      memory: { 0x0010: [0x01] },
    });

    expect(machine.memory.peek(0x0010)).toBe(0x01);
    expect(result.memoryWrites).toEqual([
      { address: 0x0010, oldValue: 0x01, newValue: 0x81, status: 'rom-protected' },
    ]);
    expect(result.tStates).toBe(15);
  });
});

// ---------------------------------------------------------------------------
// 結合
// ---------------------------------------------------------------------------

describe('BIT / RES / SET: 小さなプログラム', () => {
  it('SET で立てたビットを BIT で調べ、JR で分かれる', () => {
    const machine = createTestMachine({
      program: [
        0x06, 0x00, //       LD B,0x00
        CB, 0xD8, //         SET 3,B      B = 0x08
        CB, 0x58, //         BIT 3,B      Z = 0
        0x28, 0x02, //       JR Z,skip    （飛ばない）
        0x0E, 0x11, //       LD C,0x11
        CB, 0x98, //   skip: RES 3,B      B = 0x00
        CB, 0x58, //         BIT 3,B      Z = 1
        0x20, 0x02, //       JR NZ,end    （飛ばない）
        0x16, 0x22, //       LD D,0x22
        0x76, //        end: HALT
      ],
      state: { C: 0x00, D: 0x00 },
    });
    const summary = machine.runUntilHalt();

    expect(machine.state().B).toBe(0x00);
    expect(machine.state().C).toBe(0x11);
    expect(machine.state().D).toBe(0x22);
    expect(summary.steps).toBe(10);
    // LD 7 ×3、CB の命令 8 ×4、JR（飛ばない）7 ×2、HALT 4
    expect(summary.tStates).toBe(7 * 3 + 8 * 4 + 7 * 2 + 4);
  });

  it('メモリ上のフラグ（1 バイトに 8 個）を、SET / RES / BIT で操作する', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x90, // LD HL,0x9000
        0x36, 0x00, //       LD (HL),0x00
        CB, 0xC6, //         SET 0,(HL)
        CB, 0xFE, //         SET 7,(HL)
        CB, 0xEE, //         SET 5,(HL)   0xA1
        CB, 0x86, //         RES 0,(HL)   0xA0
        CB, 0x7E, //         BIT 7,(HL)   Z = 0、S = 1
        0x76, //             HALT
      ],
    });
    machine.runUntilHalt();

    expect(machine.memory.peek(0x9000)).toBe(0xA0);
    expect(machine.state().F & 0xC0).toBe(0x80);
  });
});
