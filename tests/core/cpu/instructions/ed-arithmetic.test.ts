import { describe, expect, it } from 'vitest';
import type { CpuState } from '../../../../src/core';
import { adc16, neg8, rld, rrd, sbc16 } from '../../../../src/core/cpu/alu';
import { executeOne, expectedAfterEd } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

// ED の演算命令: ADC HL,ss / SBC HL,ss / NEG / RLD / RRD
//
// 演算そのものの正しさは alu.test.ts が確かめているので、ここでは、手計算の例と、
// 「どのオペコードがどの演算を、どのオペランドで呼ぶか」の配線を確かめる。
// F の並び: S=0x80 Z=0x40 5=0x20 H=0x10 3=0x08 P/V=0x04 N=0x02 C=0x01

const ED = 0xED;

/** `DISTINCT_STATE` での HL の値。 */
const HL = 0x8010;

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

/** `ss`: 2bit のコード（Z80 マニュアルの表）と、`DISTINCT_STATE` での値の読み方。 */
const SS: readonly { name: string; code: number; get: (state: CpuState) => number }[] = [
  { name: 'BC', code: 0b00, get: (state) => (state.B << 8) | state.C },
  { name: 'DE', code: 0b01, get: (state) => (state.D << 8) | state.E },
  { name: 'HL', code: 0b10, get: (state) => (state.H << 8) | state.L },
  { name: 'SP', code: 0b11, get: (state) => state.SP },
];

// ---------------------------------------------------------------------------
// ADC HL,ss / SBC HL,ss
// ---------------------------------------------------------------------------

describe('ADC HL,ss / SBC HL,ss: 手計算の期待値', () => {
  it('ADC HL,BC（ED 4A）: 0x7FFF + 0x0001 = 0x8000。S・H・P/V。変えるのは H・L・F だけ。2 バイト、15 T', () => {
    const { before, after, result } = executeOne({
      program: [ED, 0x4A],
      state: { H: 0x7F, L: 0xFF, B: 0x00, C: 0x01, F: 0x00 },
    });

    expect(after).toEqual(expectedAfterEd(before, 2, { H: 0x80, L: 0x00, F: 0x94 }));
    expect(result.tStates).toBe(15);
    expect(result.bytes).toEqual([ED, 0x4A]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: ED, kind: 'fetch' },
      { address: 0x0001, value: 0x4A, kind: 'fetch' },
    ]);
    expect(result.memoryWrites).toEqual([]);
    expect(result.ioEvents).toEqual([]);
  });

  it('ADC HL,DE（ED 5A）: 元の C を足す（0x00FF + 0x0000 + 1 = 0x0100）', () => {
    const { before, after } = executeOne({
      program: [ED, 0x5A],
      state: { H: 0x00, L: 0xFF, D: 0x00, E: 0x00, F: 0x01 },
    });
    expect(after).toEqual(expectedAfterEd(before, 2, { H: 0x01, L: 0x00, F: 0x00 }));
  });

  it('SBC HL,DE（ED 52）: 0x1000 - 0x0001 - C(1) = 0x0FFE。H・N と、上位バイトから写るビット 3', () => {
    const { before, after, result } = executeOne({
      program: [ED, 0x52],
      state: { H: 0x10, L: 0x00, D: 0x00, E: 0x01, F: 0x01 },
    });

    expect(after).toEqual(expectedAfterEd(before, 2, { H: 0x0F, L: 0xFE, F: 0x1A }));
    expect(result.tStates).toBe(15);
  });

  it('SBC HL,BC（ED 42）: 等しければ 0 になり Z。ADD HL,ss と違い、16bit の結果で Z が決まる', () => {
    const { after } = executeOne({
      program: [ED, 0x42],
      state: { H: 0x12, L: 0x34, B: 0x12, C: 0x34, F: 0x00 },
    });
    expect([after.H, after.L, after.F]).toEqual([0x00, 0x00, 0x42]); // Z, N
  });

  it('SBC HL,HL（ED 62）: C = 0 なら 0x0000、C = 1 なら 0xFFFF（C を 16bit に広げる定番の書き方）', () => {
    const clear = executeOne({ program: [ED, 0x62], state: { F: 0x00 } });
    expect([clear.after.H, clear.after.L, clear.after.F]).toEqual([0x00, 0x00, 0x42]);

    const set = executeOne({ program: [ED, 0x62], state: { F: 0x01 } });
    expect([set.after.H, set.after.L, set.after.F]).toEqual([0xFF, 0xFF, 0xBB]); // S,5,H,3,N,C
  });
});

describe('ADC HL,ss / SBC HL,ss: 4 レジスタ × C の有無', () => {
  it.each(SS)('ADC HL,$name / SBC HL,$name: 名前どおりのレジスタと、元の C を使う', ({ code, get }) => {
    for (const flags of [0x00, 0x01, 0xFE, 0xFF]) {
      const carry = (flags & 0x01) !== 0;

      const adc = executeOne({ program: [ED, 0x4A | (code << 4)], state: { F: flags } });
      const sum = adc16(HL, get(adc.before), carry);
      expect(adc.after, `ADC F=${flags}`).toEqual(
        expectedAfterEd(adc.before, 2, { H: sum.value >> 8, L: sum.value & 0xFF, F: sum.flags }),
      );
      expect(adc.result.tStates).toBe(15);
      expect(adc.result.memoryReads).toHaveLength(2);

      const sbc = executeOne({ program: [ED, 0x42 | (code << 4)], state: { F: flags } });
      const difference = sbc16(HL, get(sbc.before), carry);
      expect(sbc.after, `SBC F=${flags}`).toEqual(
        expectedAfterEd(sbc.before, 2, {
          H: difference.value >> 8,
          L: difference.value & 0xFF,
          F: difference.flags,
        }),
      );
      expect(sbc.result.tStates).toBe(15);
    }
  });
});

describe('ADC HL,ss / SBC HL,ss: 小さなプログラム', () => {
  it('32bit の足し算: 下位 16bit を ADD HL,DE、上位 16bit を ADC HL,BC で足す', () => {
    // 0x0001_FFFF + 0x0002_0001 = 0x0004_0000
    const machine = createTestMachine({
      program: [
        0x21, 0xFF, 0xFF, // LD HL,0xFFFF   下位
        0x11, 0x01, 0x00, // LD DE,0x0001
        0x19, //             ADD HL,DE      HL = 0x0000、C = 1
        0x22, 0x00, 0x90, // LD (0x9000),HL
        0x21, 0x01, 0x00, // LD HL,0x0001   上位
        0x01, 0x02, 0x00, // LD BC,0x0002
        ED, 0x4A, //         ADC HL,BC      HL = 0x0004
        0x22, 0x02, 0x90, // LD (0x9002),HL
        0x76, //             HALT
      ],
    });
    machine.runUntilHalt();

    expect([0x9000, 0x9001, 0x9002, 0x9003].map((address) => machine.memory.peek(address))).toEqual([
      0x00, 0x00, 0x04, 0x00,
    ]);
  });

  it('16bit の大小比較: OR A で C を消してから SBC HL,DE（HL < DE なら C）', () => {
    const compare = (hl: number, de: number): number => {
      const machine = createTestMachine({
        program: [
          0x21, hl & 0xFF, hl >> 8, // LD HL,hl
          0x11, de & 0xFF, de >> 8, // LD DE,de
          0xB7, //                     OR A
          ED, 0x52, //                 SBC HL,DE
          0x76, //                     HALT
        ],
        state: { F: 0xFF },
      });
      machine.runUntilHalt();
      return machine.state().F & 0x41; // Z と C
    };

    expect(compare(0x1234, 0x1234)).toBe(0x40); // 等しい: Z
    expect(compare(0x1233, 0x1234)).toBe(0x01); // 小さい: C
    expect(compare(0x1235, 0x1234)).toBe(0x00); // 大きい
    expect(compare(0x0100, 0x00FF)).toBe(0x00);
    expect(compare(0x00FF, 0x0100)).toBe(0x01);
  });
});

// ---------------------------------------------------------------------------
// NEG
// ---------------------------------------------------------------------------

describe('NEG（ED 44）', () => {
  it.each([
    { a: 0x01, f: 0x00, A: 0xFF, F: 0xBB }, // S,5,H,3,N,C
    { a: 0x00, f: 0xFF, A: 0x00, F: 0x42 }, // Z,N
    { a: 0x80, f: 0x00, A: 0x80, F: 0x87 }, // S,P/V,N,C
    { a: 0x10, f: 0x01, A: 0xF0, F: 0xA3 }, // S,5,N,C（元の C は引かない）
  ])('A = $a（F = $f）: A = $A、F = $F。変えるのは A と F だけ。2 バイト、8 T', ({ a, f, A, F }) => {
    const { before, after, result } = executeOne({ program: [ED, 0x44], state: { A: a, F: f } });

    expect(after).toEqual(expectedAfterEd(before, 2, { A, F }));
    expect(result.tStates).toBe(8);
    expect(result.bytes).toEqual([ED, 0x44]);
    expect(result.memoryReads).toHaveLength(2);
    expect(result.memoryWrites).toEqual([]);
  });

  it('全入力（A 256 通り）が neg8 と一致する', () => {
    for (let a = 0; a <= 0xFF; a++) {
      const { after } = executeOne({ program: [ED, 0x44], state: { A: a, F: 0xFF } });
      expect([after.A, after.F], `A=${a}`).toEqual([neg8(a).value, neg8(a).flags]);
    }
  });
});

// ---------------------------------------------------------------------------
// RLD / RRD
// ---------------------------------------------------------------------------

describe('RLD（ED 6F）/ RRD（ED 67）', () => {
  it('RLD: A = 0x7A、(HL) = 0x31 → A = 0x73、(HL) = 0x1A。変えるのは A・F と (HL) だけ。2 バイト、18 T', () => {
    const { machine, before, after, result } = executeOne({
      program: [ED, 0x6F],
      state: { A: 0x7A, F: 0x01 },
      memory: { [HL]: [0x31] },
    });

    expect(machine.memory.peek(HL)).toBe(0x1A);
    expect(after).toEqual(expectedAfterEd(before, 2, { A: 0x73, F: 0x21 })); // 5 と、引き継いだ C
    expect(result.tStates).toBe(18);
    expect(result.bytes).toEqual([ED, 0x6F]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: ED, kind: 'fetch' },
      { address: 0x0001, value: 0x6F, kind: 'fetch' },
      { address: HL, value: 0x31, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x31, newValue: 0x1A, status: 'written' },
    ]);
  });

  it('RRD: A = 0x84、(HL) = 0x20 → A = 0x80、(HL) = 0x42。18 T', () => {
    const { machine, before, after, result } = executeOne({
      program: [ED, 0x67],
      state: { A: 0x84, F: 0x00 },
      memory: { [HL]: [0x20] },
    });

    expect(machine.memory.peek(HL)).toBe(0x42);
    expect(after).toEqual(expectedAfterEd(before, 2, { A: 0x80, F: 0x80 }));
    expect(result.tStates).toBe(18);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x20, newValue: 0x42, status: 'written' },
    ]);
  });

  it('A・(HL)・F の組み合わせで、rld / rrd と一致する', () => {
    for (const a of [0x00, 0x0F, 0x5A, 0xF0, 0xFF]) {
      for (const value of [0x00, 0x09, 0x90, 0xA5, 0xFF]) {
        for (const flags of [0x00, 0xFF]) {
          const left = executeOne({ program: [ED, 0x6F], state: { A: a, F: flags }, memory: { [HL]: [value] } });
          const wantLeft = rld(a, value, flags);
          expect([left.after.A, left.machine.memory.peek(HL), left.after.F]).toEqual([
            wantLeft.a,
            wantLeft.memory,
            wantLeft.flags,
          ]);

          const right = executeOne({ program: [ED, 0x67], state: { A: a, F: flags }, memory: { [HL]: [value] } });
          const wantRight = rrd(a, value, flags);
          expect([right.after.A, right.machine.memory.peek(HL), right.after.F]).toEqual([
            wantRight.a,
            wantRight.memory,
            wantRight.flags,
          ]);
        }
      }
    }
  });

  it('ROM を指していると、メモリは変わらず rom-protected が記録され、A と F は計算結果どおり', () => {
    const { machine, after, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [ED, 0x6F], // RLD
      state: { H: 0x00, L: 0x10, A: 0x7A, F: 0x00 },
      memory: { 0x0010: [0x31] },
    });

    expect(machine.memory.peek(0x0010)).toBe(0x31);
    expect(result.memoryWrites).toEqual([
      { address: 0x0010, oldValue: 0x31, newValue: 0x1A, status: 'rom-protected' },
    ]);
    expect([after.A, after.F]).toEqual([0x73, 0x20]);
  });

  it('小さなプログラム: BCD 4 桁（2 バイト）を、RLD で 1 桁ぶん左へずらす（× 10）', () => {
    // 0x9000: 下の 2 桁 0x34、0x9001: 上の 2 桁 0x12 → 1234 × 10 = 2340（あふれた 1 は A に残る）
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x90, // LD HL,0x9000
        0xAF, //             XOR A          入ってくる桁は 0
        ED, 0x6F, //         RLD            (0x9000) = 0x40、A = 0x03
        0x23, //             INC HL
        ED, 0x6F, //         RLD            (0x9001) = 0x23、A = 0x01
        0x76, //             HALT
      ],
    });
    machine.memory.load(0x9000, [0x34, 0x12]);
    machine.runUntilHalt();

    expect([machine.memory.peek(0x9001), machine.memory.peek(0x9000)]).toEqual([0x23, 0x40]);
    expect(machine.state().A).toBe(0x01);
  });
});
