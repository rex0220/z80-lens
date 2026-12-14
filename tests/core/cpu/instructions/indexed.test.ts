import { describe, expect, it } from 'vitest';
import { Board } from '../../../../src/core';
import type { CpuState } from '../../../../src/core';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

// DD / FD の命令（IX / IY）と、DD CB / FD CB の命令。
//
// ここでは、Z80 マニュアルの例と、手で計算した値で確かめる。命令の全部の組み合わせは、
// 表の網羅（dd-fd-coverage、ddcb-fdcb-coverage）と、プレフィックスなしの命令との突き合わせ
// （indexed-equivalence）で確かめている。

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

interface Variant {
  readonly name: 'IX' | 'IY';
  readonly other: 'IX' | 'IY';
  readonly prefix: number;
}

const VARIANTS: readonly Variant[] = [
  { name: 'IX', other: 'IY', prefix: 0xDD },
  { name: 'IY', other: 'IX', prefix: 0xFD },
];

/** プレフィックスつきの命令（オペコードの取り出し 2 回）の後に期待する状態。 */
function after(before: CpuState, length: number, changes: Partial<CpuState> = {}): CpuState {
  return expectedAfter(before, length, changes, 2);
}

describe.each(VARIANTS)('8bit の転送（$name）', ({ name, other, prefix }) => {
  it('LD r,(IX+d): IX + d の 1 バイトを読む（マニュアルの例）。3 バイト、19 T。フラグは変えない', () => {
    for (const flags of [0x00, 0xFF]) {
      const { before, after: state, result } = executeOne({
        program: [prefix, 0x46, 0x19], // LD B,(IX+0x19)
        state: { [name]: 0x25AF, F: flags },
        memory: { 0x25C8: [0x39] },
      });

      expect(state).toEqual(after(before, 3, { B: 0x39 }));
      expect(result.tStates).toBe(19);
      expect(result.bytes).toEqual([prefix, 0x46, 0x19]);
      expect(result.memoryReads).toEqual([
        { address: 0x0000, value: prefix, kind: 'fetch' },
        { address: 0x0001, value: 0x46, kind: 'fetch' },
        { address: 0x0002, value: 0x19, kind: 'fetch' },
        { address: 0x25C8, value: 0x39, kind: 'data' },
      ]);
      expect(result.memoryWrites).toEqual([]);
    }
  });

  it('LD (IX+d),r: IX + d へ 1 バイトを書く（マニュアルの例）。3 バイト、19 T', () => {
    const { machine, before, after: state, result } = executeOne({
      program: [prefix, 0x71, 0x06], // LD (IX+0x06),C
      state: { [name]: 0x3100, C: 0x1C },
    });

    expect(machine.memory.peek(0x3106)).toBe(0x1C);
    expect(state).toEqual(after(before, 3));
    expect(result.tStates).toBe(19);
    expect(result.memoryWrites).toEqual([
      { address: 0x3106, oldValue: 0x00, newValue: 0x1C, status: 'written' },
    ]);
  });

  it('LD (IX+d),n: 変位が先、即値が後（マニュアルの例）。4 バイト、19 T', () => {
    const { machine, before, after: state, result } = executeOne({
      program: [prefix, 0x36, 0x05, 0x5A], // LD (IX+0x05),0x5A
      state: { [name]: 0x219A },
    });

    expect(machine.memory.peek(0x219F)).toBe(0x5A);
    // 取り違えると、0x219A + 0x5A = 0x21F4 へ 0x05 を書く
    expect(machine.memory.peek(0x21F4)).toBe(0x00);
    expect(state).toEqual(after(before, 4));
    expect(result.tStates).toBe(19);
    expect(result.bytes).toEqual([prefix, 0x36, 0x05, 0x5A]);
  });

  it('変位は符号付き 8bit: 0x7F は +127、0x80 は -128、0xFF は -1', () => {
    for (const [displacement, address] of [
      [0x00, 0x9000],
      [0x7F, 0x907F],
      [0x80, 0x8F80],
      [0xFF, 0x8FFF],
    ] as const) {
      const { after: state } = executeOne({
        program: [prefix, 0x7E, displacement], // LD A,(IX+d)
        state: { [name]: 0x9000, A: 0x00 },
        memory: { [address]: [0x77] },
      });
      expect(state.A, `d=${displacement}`).toBe(0x77);
    }
  });

  it('番地は 16bit で一周する', () => {
    const up = executeOne({
      origin: 0x0100,
      program: [prefix, 0x7E, 0x01],
      state: { [name]: 0xFFFF },
      memory: { 0x0000: [0x11] },
    });
    expect(up.after.A).toBe(0x11);

    const down = executeOne({
      origin: 0x0100,
      program: [prefix, 0x77, 0xFF], // LD (IX-1),A
      state: { [name]: 0x0000, A: 0x22 },
    });
    expect(down.machine.memory.peek(0xFFFF)).toBe(0x22);
  });

  it('(IX+d) を使う命令の H と L は、本物の H / L（IXH / IXL ではない）', () => {
    const load = executeOne({
      program: [prefix, 0x66, 0x01], // LD H,(IX+1)
      state: { [name]: 0x9000, H: 0x12, L: 0x34 },
      memory: { 0x9001: [0xAB] },
    });
    expect([load.after.H, load.after.L, load.after[name]]).toEqual([0xAB, 0x34, 0x9000]);

    const store = executeOne({
      program: [prefix, 0x75, 0x01], // LD (IX+1),L
      state: { [name]: 0x9000, H: 0x12, L: 0x34 },
    });
    expect(store.machine.memory.peek(0x9001)).toBe(0x34);
  });

  it('もう一方のインデックスレジスタと、HL が指す番地は使わない', () => {
    const { after: state, result } = executeOne({
      program: [prefix, 0x7E, 0x00],
      state: { [name]: 0x9000, [other]: 0xA000, H: 0xB0, L: 0x00 },
      memory: { 0x9000: [0x01], 0xA000: [0x02], 0xB000: [0x03] },
    });
    expect(state.A).toBe(0x01);
    expect(result.memoryReads.at(-1)?.address).toBe(0x9000);
  });

  it('ROM への LD (IX+d),r は無視される', () => {
    const { machine, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [prefix, 0x77, 0x02],
      state: { [name]: 0x1000, A: 0x99 },
    });
    expect(machine.memory.peek(0x1002)).toBe(0x00);
    expect(result.memoryWrites[0]?.status).toBe('rom-protected');
  });

  it('LD IXH,n / LD IXL,n（マニュアルに無い命令）: 半分だけを書き換える。3 バイト、11 T', () => {
    const high = executeOne({ program: [prefix, 0x26, 0xAB], state: { [name]: 0x1234 } });
    expect(high.after).toEqual(after(high.before, 3, { [name]: 0xAB34 }));
    expect(high.result.tStates).toBe(11);

    const low = executeOne({ program: [prefix, 0x2E, 0xCD], state: { [name]: 0x1234 } });
    expect(low.after).toEqual(after(low.before, 3, { [name]: 0x12CD }));
    expect(low.result.tStates).toBe(11);
  });

  it('LD r,IXH / LD IXL,r / LD IXH,IXL（マニュアルに無い命令）: 2 バイト、8 T。本物の H / L は変わらない', () => {
    const state = { [name]: 0x1234, H: 0x55, L: 0x66, B: 0x77 };

    const fromHigh = executeOne({ program: [prefix, 0x44], state }); // LD B,IXH
    expect(fromHigh.after).toEqual(after(fromHigh.before, 2, { B: 0x12 }));
    expect(fromHigh.result.tStates).toBe(8);

    const fromLow = executeOne({ program: [prefix, 0x7D], state }); // LD A,IXL
    expect(fromLow.after).toEqual(after(fromLow.before, 2, { A: 0x34 }));

    const toLow = executeOne({ program: [prefix, 0x68], state }); // LD IXL,B
    expect(toLow.after).toEqual(after(toLow.before, 2, { [name]: 0x1277 }));

    const toHigh = executeOne({ program: [prefix, 0x67], state }); // LD IXH,A（A = 0xA5）
    expect(toHigh.after).toEqual(after(toHigh.before, 2, { [name]: 0xA534 }));

    const between = executeOne({ program: [prefix, 0x65], state }); // LD IXH,IXL
    expect(between.after).toEqual(after(between.before, 2, { [name]: 0x3434 }));

    const reverse = executeOne({ program: [prefix, 0x6C], state }); // LD IXL,IXH
    expect(reverse.after).toEqual(after(reverse.before, 2, { [name]: 0x1212 }));
  });

  it('H も L も使わない LD r,r\'（DD 41 など）: プレフィックスなしと同じ動きで、2 バイト、8 T', () => {
    const { before, after: state, result } = executeOne({ program: [prefix, 0x41] }); // LD B,C
    expect(state).toEqual(after(before, 2, { B: before.C }));
    expect(result.tStates).toBe(8);
    expect(result.bytes).toEqual([prefix, 0x41]);
  });
});

describe.each(VARIANTS)('8bit の算術・論理（$name）', ({ name, prefix }) => {
  it('ADD A,(IX+d)（マニュアルの例）: 0x11 + 0x22 = 0x33。3 バイト、19 T', () => {
    const { before, after: state, result } = executeOne({
      program: [prefix, 0x86, 0x05],
      state: { [name]: 0x1000, A: 0x11, F: 0xFF },
      memory: { 0x1005: [0x22] },
    });
    // 0x33 = 0011 0011: S = 0、Z = 0、H = 0、P/V = 0、N = 0、C = 0。ビット 5 は 1、ビット 3 は 0
    expect(state).toEqual(after(before, 3, { A: 0x33, F: 0x20 }));
    expect(result.tStates).toBe(19);
  });

  it('ADC / SUB / SBC / AND / XOR / OR / CP も、IX + d の値を使う', () => {
    const run = (opcode: number, flags: number) =>
      executeOne({
        program: [prefix, opcode, 0xFE], // (IX-2)
        state: { [name]: 0x9002, A: 0x3C, F: flags },
        memory: { 0x9000: [0x0F] },
      }).after;

    expect([run(0x8E, 0x01).A, run(0x8E, 0x01).F]).toEqual([0x4C, 0x18]); // ADC: 0x3C + 0x0F + 1。H、ビット 3
    expect([run(0x96, 0x00).A, run(0x96, 0x00).F]).toEqual([0x2D, 0x3A]); // SUB: H、N、ビット 5 / 3
    expect([run(0x9E, 0x01).A, run(0x9E, 0x01).F]).toEqual([0x2C, 0x3A]); // SBC: 0x3C - 0x0F - 1
    expect([run(0xA6, 0x00).A, run(0xA6, 0x00).F]).toEqual([0x0C, 0x1C]); // AND: H、P/V、ビット 3
    expect([run(0xAE, 0x00).A, run(0xAE, 0x00).F]).toEqual([0x33, 0x24]); // XOR: P/V、ビット 5
    expect([run(0xB6, 0x00).A, run(0xB6, 0x00).F]).toEqual([0x3F, 0x2C]); // OR: P/V、ビット 5 / 3
    expect([run(0xBE, 0x00).A, run(0xBE, 0x00).F]).toEqual([0x3C, 0x1A]); // CP: A は変えない。ビット 5 / 3 は 0x0F から
  });

  it('A と IXH / IXL の演算（マニュアルに無い命令）: 2 バイト、8 T', () => {
    const high = executeOne({ program: [prefix, 0x84], state: { [name]: 0x2201, A: 0x11, F: 0x00 } }); // ADD A,IXH
    expect(high.after).toEqual(after(high.before, 2, { A: 0x33, F: 0x20 }));
    expect(high.result.tStates).toBe(8);

    const low = executeOne({ program: [prefix, 0x95], state: { [name]: 0x2201, A: 0x11, F: 0x00 } }); // SUB IXL
    // 0x11 - 0x01 = 0x10: N だけ
    expect(low.after).toEqual(after(low.before, 2, { A: 0x10, F: 0x02 }));

    const compare = executeOne({ program: [prefix, 0xBC], state: { [name]: 0x1100, A: 0x11, F: 0x00 } }); // CP IXH
    expect(compare.after).toEqual(after(compare.before, 2, { F: 0x42 })); // 一致: Z、N
  });

  it('INC (IX+d)（マニュアルの例）: 0x34 → 0x35。3 バイト、23 T。C は変えない', () => {
    for (const [flags, expected] of [
      [0x00, 0x20],
      [0xFF, 0x21],
    ] as const) {
      const { machine, before, after: state, result } = executeOne({
        program: [prefix, 0x34, 0x10],
        state: { [name]: 0x2020, F: flags },
        memory: { 0x2030: [0x34] },
      });
      expect(machine.memory.peek(0x2030)).toBe(0x35);
      expect(state).toEqual(after(before, 3, { F: expected }));
      expect(result.tStates).toBe(23);
      expect(result.memoryReads.at(-1)).toEqual({ address: 0x2030, value: 0x34, kind: 'data' });
      expect(result.memoryWrites).toEqual([
        { address: 0x2030, oldValue: 0x34, newValue: 0x35, status: 'written' },
      ]);
    }
  });

  it('DEC (IX+d): 0x00 → 0xFF。23 T。ROM なら値は変わらず、フラグは計算どおり', () => {
    const ram = executeOne({ program: [prefix, 0x35, 0xFF], state: { [name]: 0x9001, F: 0x00 } });
    expect(ram.machine.memory.peek(0x9000)).toBe(0xFF);
    expect(ram.after.F).toBe(0xBA); // S、H、N、ビット 5 / 3
    expect(ram.result.tStates).toBe(23);

    const rom = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [prefix, 0x35, 0x00],
      state: { [name]: 0x1000, F: 0x00 },
    });
    expect(rom.machine.memory.peek(0x1000)).toBe(0x00);
    expect(rom.after.F).toBe(0xBA);
    expect(rom.result.memoryWrites[0]?.status).toBe('rom-protected');
  });

  it('INC IXL / DEC IXH（マニュアルに無い命令）: 半分だけが変わり、もう半分へ桁が伝わらない。8 T', () => {
    const increment = executeOne({ program: [prefix, 0x2C], state: { [name]: 0x12FF, F: 0x01 } }); // INC IXL
    // 0xFF + 1 = 0x00: Z、H。C は元のまま。IXH は 0x12 のまま（16bit の INC IX なら 0x1300）
    expect(increment.after).toEqual(after(increment.before, 2, { [name]: 0x1200, F: 0x51 }));
    expect(increment.result.tStates).toBe(8);

    const decrement = executeOne({ program: [prefix, 0x25], state: { [name]: 0x0034, F: 0x00 } }); // DEC IXH
    // 0x00 - 1 = 0xFF: S、H、N、ビット 5 / 3
    expect(decrement.after).toEqual(after(decrement.before, 2, { [name]: 0xFF34, F: 0xBA }));

    const high = executeOne({ program: [prefix, 0x24], state: { [name]: 0x7F00, F: 0x00 } }); // INC IXH
    // 0x7F + 1 = 0x80: S、H、P/V（符号付きのあふれ）
    expect(high.after).toEqual(after(high.before, 2, { [name]: 0x8000, F: 0x94 }));

    const low = executeOne({ program: [prefix, 0x2D], state: { [name]: 0x1201, F: 0x00 } }); // DEC IXL
    expect(low.after).toEqual(after(low.before, 2, { [name]: 0x1200, F: 0x42 })); // Z、N
  });
});

describe.each(VARIANTS)('16bit の演算・転送・スタック（$name）', ({ name, other, prefix }) => {
  it('ADD IX,BC（マニュアルの例）: 0x0333 + 0x5555 = 0x5888。2 バイト、15 T。S・Z・P/V は変えない', () => {
    for (const [flags, expected] of [
      [0x00, 0x08], // 結果の上位バイト 0x58 のビット 3
      [0xFF, 0xCC], // S・Z・P/V を引き継ぎ、H・N・C は 0
    ] as const) {
      const { before, after: state, result } = executeOne({
        program: [prefix, 0x09],
        state: { [name]: 0x0333, B: 0x55, C: 0x55, F: flags },
      });
      expect(state).toEqual(after(before, 2, { [name]: 0x5888, F: expected }));
      expect(result.tStates).toBe(15);
    }
  });

  it('ADD IX,DE / ADD IX,SP / ADD IX,IX: 足す相手は、コードのとおり。HL は使わない', () => {
    const state = { [name]: 0x1000, D: 0x02, E: 0x00, SP: 0x0300, H: 0x40, L: 0x00, F: 0x00 };
    expect(executeOne({ program: [prefix, 0x19], state }).after[name]).toBe(0x1200);
    expect(executeOne({ program: [prefix, 0x39], state }).after[name]).toBe(0x1300);
    expect(executeOne({ program: [prefix, 0x29], state }).after[name]).toBe(0x2000);
    expect(executeOne({ program: [prefix, 0x29], state }).after.H).toBe(0x40);
  });

  it('ADD IX,IX: 0x8800 + 0x8800 = 0x1000 で C と H', () => {
    const { after: state } = executeOne({ program: [prefix, 0x29], state: { [name]: 0x8800, F: 0x00 } });
    expect([state[name], state.F]).toEqual([0x1000, 0x11]);
  });

  it('LD IX,nn（マニュアルの例）: 4 バイト、14 T', () => {
    const { before, after: state, result } = executeOne({ program: [prefix, 0x21, 0xA2, 0x45] });
    expect(state).toEqual(after(before, 4, { [name]: 0x45A2 }));
    expect(result.tStates).toBe(14);
  });

  it('LD IX,(nn)（マニュアルの例）: (nn) が下位、(nn+1) が上位。4 バイト、20 T', () => {
    const { before, after: state, result } = executeOne({
      program: [prefix, 0x2A, 0x66, 0x66],
      memory: { 0x6666: [0x92, 0xDA] },
    });
    expect(state).toEqual(after(before, 4, { [name]: 0xDA92 }));
    expect(result.tStates).toBe(20);
  });

  it('LD (nn),IX（マニュアルの例）: 下位を (nn) へ、上位を (nn+1) へ。4 バイト、20 T', () => {
    const { machine, before, after: state, result } = executeOne({
      program: [prefix, 0x22, 0x92, 0x43],
      state: { [name]: 0x5A30 },
    });
    expect([machine.memory.peek(0x4392), machine.memory.peek(0x4393)]).toEqual([0x30, 0x5A]);
    expect(state).toEqual(after(before, 4));
    expect(result.tStates).toBe(20);
  });

  it('LD SP,IX（マニュアルの例）: 2 バイト、10 T', () => {
    const { before, after: state, result } = executeOne({ program: [prefix, 0xF9], state: { [name]: 0x98DA } });
    expect(state).toEqual(after(before, 2, { SP: 0x98DA }));
    expect(result.tStates).toBe(10);
  });

  it('INC IX / DEC IX（マニュアルの例）: 2 バイト、10 T。フラグは変えず、16bit で一周する', () => {
    const increment = executeOne({ program: [prefix, 0x23], state: { [name]: 0x3300, F: 0xFF } });
    expect(increment.after).toEqual(after(increment.before, 2, { [name]: 0x3301 }));
    expect(increment.result.tStates).toBe(10);

    const decrement = executeOne({ program: [prefix, 0x2B], state: { [name]: 0x2006, F: 0x00 } });
    expect(decrement.after).toEqual(after(decrement.before, 2, { [name]: 0x2005 }));
    expect(decrement.result.tStates).toBe(10);

    expect(executeOne({ program: [prefix, 0x23], state: { [name]: 0xFFFF } }).after[name]).toBe(0x0000);
    expect(executeOne({ program: [prefix, 0x2B], state: { [name]: 0x0000 } }).after[name]).toBe(0xFFFF);
    // 下位バイトからの桁上がりが、上位バイトへ伝わる（INC IXL との違い）
    expect(executeOne({ program: [prefix, 0x23], state: { [name]: 0x12FF } }).after[name]).toBe(0x1300);
  });

  it('PUSH IX（マニュアルの例）: SP-1 に上位、SP-2 に下位。2 バイト、15 T', () => {
    const { machine, before, after: state, result } = executeOne({
      program: [prefix, 0xE5],
      state: { [name]: 0x2233, SP: 0x1007 },
    });
    expect([machine.memory.peek(0x1006), machine.memory.peek(0x1005)]).toEqual([0x22, 0x33]);
    expect(state).toEqual(after(before, 2, { SP: 0x1005 }));
    expect(result.tStates).toBe(15);
    expect(result.memoryWrites.map(({ address, newValue }) => [address, newValue])).toEqual([
      [0x1006, 0x22],
      [0x1005, 0x33],
    ]);
  });

  it('POP IX（マニュアルの例）: SP から下位、SP+1 から上位。2 バイト、14 T', () => {
    const { before, after: state, result } = executeOne({
      program: [prefix, 0xE1],
      state: { SP: 0x1000 },
      memory: { 0x1000: [0x55, 0x33] },
    });
    expect(state).toEqual(after(before, 2, { [name]: 0x3355, SP: 0x1002 }));
    expect(result.tStates).toBe(14);
  });

  it('PUSH IX → POP IY で、値がもう一方へ移る（ZEXDOC の枠組みが使う書き方）', () => {
    const otherPrefix = prefix === 0xDD ? 0xFD : 0xDD;
    const machine = createTestMachine({
      program: [prefix, 0xE5, otherPrefix, 0xE1, 0x76],
      state: { [name]: 0xBEEF, [other]: 0x0000, SP: 0xF000 },
    });
    const summary = machine.runUntilHalt();
    expect(machine.state()[other]).toBe(0xBEEF);
    expect(machine.state().SP).toBe(0xF000);
    expect(summary.tStates).toBe(15 + 14 + 4);
  });

  it('EX (SP),IX（マニュアルの例）: スタックの一番上と入れ替える。2 バイト、23 T。SP は動かない', () => {
    const { machine, before, after: state, result } = executeOne({
      origin: 0x0200,
      program: [prefix, 0xE3],
      state: { [name]: 0x3988, SP: 0x0100 },
      memory: { 0x0100: [0x90, 0x48] },
    });
    expect([machine.memory.peek(0x0100), machine.memory.peek(0x0101)]).toEqual([0x88, 0x39]);
    expect(state).toEqual(after(before, 2, { [name]: 0x4890 }));
    expect(result.tStates).toBe(23);
    // アクセスの順: 下位を読む → 上位を読む → 上位を書く → 下位を書く（EX (SP),HL と同じ）
    expect(result.memoryReads.slice(2).map(({ address }) => address)).toEqual([0x0100, 0x0101]);
    expect(result.memoryWrites.map(({ address, newValue }) => [address, newValue])).toEqual([
      [0x0101, 0x39],
      [0x0100, 0x88],
    ]);
  });

  it('EX (SP),IX: スタックが ROM なら、書き込みは無視されるが、IX には読んだ値が入る', () => {
    const { machine, after: state } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [prefix, 0xE3],
      state: { [name]: 0x1234, SP: 0x1000 },
    });
    expect(state[name]).toBe(0x0000);
    expect([machine.memory.peek(0x1000), machine.memory.peek(0x1001)]).toEqual([0x00, 0x00]);
  });

  it('JP (IX)（マニュアルの例）: IX の値そのものへ飛ぶ。メモリは読まない。2 バイト、8 T', () => {
    const { before, after: state, result } = executeOne({
      program: [prefix, 0xE9],
      state: { [name]: 0x4800 },
      memory: { 0x4800: [0x34, 0x12] },
    });
    expect(state).toEqual({ ...after(before, 2), PC: 0x4800 });
    expect(result.tStates).toBe(8);
    expect(result.memoryReads).toHaveLength(2);
  });
});

describe.each(VARIANTS)('ローテート・シフトとビット操作（$name）', ({ name, prefix }) => {
  it('RLC (IX+d)（マニュアルの例）: 0x88 → 0x11、C = 1。4 バイト、23 T', () => {
    const { machine, before, after: state, result } = executeOne({
      program: [prefix, 0xCB, 0x02, 0x06],
      state: { [name]: 0x1000, F: 0x00 },
      memory: { 0x1002: [0x88] },
    });
    expect(machine.memory.peek(0x1002)).toBe(0x11);
    // 0x11 = 0001 0001: P/V（1 が 2 個）と C
    expect(state).toEqual(after(before, 4, { F: 0x05 }));
    expect(result.tStates).toBe(23);
    expect(result.bytes).toEqual([prefix, 0xCB, 0x02, 0x06]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: prefix, kind: 'fetch' },
      { address: 0x0001, value: 0xCB, kind: 'fetch' },
      { address: 0x0002, value: 0x02, kind: 'fetch' },
      { address: 0x0003, value: 0x06, kind: 'fetch' },
      { address: 0x1002, value: 0x88, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([
      { address: 0x1002, oldValue: 0x88, newValue: 0x11, status: 'written' },
    ]);
  });

  it('RL (IX+d)（マニュアルの例）: 0x8F、C = 0 → 0x1E、C = 1', () => {
    const { machine, after: state } = executeOne({
      program: [prefix, 0xCB, 0x02, 0x16],
      state: { [name]: 0x4000, F: 0x00 },
      memory: { 0x4002: [0x8F] },
    });
    expect(machine.memory.peek(0x4002)).toBe(0x1E);
    expect(state.F).toBe(0x0D); // 0x1E = 0001 1110: P/V（1 が 4 個）、ビット 3、C
  });

  it('SRL (IX+d) と、マニュアルに無い SLL (IX+d)', () => {
    const srl = executeOne({
      program: [prefix, 0xCB, 0xFF, 0x3E],
      state: { [name]: 0x9001, F: 0x00 },
      memory: { 0x9000: [0x81] },
    });
    expect(srl.machine.memory.peek(0x9000)).toBe(0x40);
    expect(srl.after.F).toBe(0x01); // 1 が 1 個なので P/V = 0、押し出された bit0 が C

    const sll = executeOne({
      program: [prefix, 0xCB, 0x00, 0x36],
      state: { [name]: 0x9000, F: 0x00 },
      memory: { 0x9000: [0x40] },
    });
    expect(sll.machine.memory.peek(0x9000)).toBe(0x81);
    expect(sll.after.F).toBe(0x84); // S、P/V（1 が 2 個）
  });

  it('BIT 6,(IX+d)（マニュアルの例）: ビットが 1 なら Z = 0。値は変えない。4 バイト、20 T', () => {
    const { machine, before, after: state, result } = executeOne({
      program: [prefix, 0xCB, 0x04, 0x76],
      state: { [name]: 0x2000, F: 0x01 },
      memory: { 0x2004: [0x40] },
    });
    // H と、引き継いだ C。ビット 5 / 3 は番地の上位 0x20 から（ビット 5 だけ）
    expect(state).toEqual(after(before, 4, { F: 0x31 }));
    expect(machine.memory.peek(0x2004)).toBe(0x40);
    expect(result.tStates).toBe(20);
    expect(result.memoryWrites).toEqual([]);
  });

  it('BIT b,(IX+d): ビットが 0 なら Z と P/V。BIT 7 で立っていれば S', () => {
    const zero = executeOne({
      program: [prefix, 0xCB, 0x00, 0x46], // BIT 0
      state: { [name]: 0x4000, F: 0x00 },
      memory: { 0x4000: [0xFE] },
    });
    expect(zero.after.F).toBe(0x54); // Z、H、P/V。番地の上位 0x40 はビット 5 / 3 とも 0

    const sign = executeOne({
      program: [prefix, 0xCB, 0x00, 0x7E], // BIT 7
      state: { [name]: 0x4000, F: 0x00 },
      memory: { 0x4000: [0x80] },
    });
    expect(sign.after.F).toBe(0x90); // S、H
  });

  it('SET 0,(IX+d)（マニュアルの例）と RES: フラグは変えない。4 バイト、23 T', () => {
    for (const flags of [0x00, 0xFF]) {
      const set = executeOne({
        program: [prefix, 0xCB, 0x03, 0xC6],
        state: { [name]: 0x2000, F: flags },
        memory: { 0x2003: [0x80] },
      });
      expect(set.machine.memory.peek(0x2003)).toBe(0x81);
      expect(set.after).toEqual(after(set.before, 4));
      expect(set.result.tStates).toBe(23);

      const res = executeOne({
        program: [prefix, 0xCB, 0x03, 0xBE], // RES 7
        state: { [name]: 0x2000, F: flags },
        memory: { 0x2003: [0xFF] },
      });
      expect(res.machine.memory.peek(0x2003)).toBe(0x7F);
      expect(res.after).toEqual(after(res.before, 4));
      expect(res.result.tStates).toBe(23);
    }
  });

  it('ROM への SET は無視される', () => {
    const { machine, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [prefix, 0xCB, 0x00, 0xC6],
      state: { [name]: 0x1000 },
    });
    expect(machine.memory.peek(0x1000)).toBe(0x00);
    expect(result.memoryWrites[0]).toMatchObject({ address: 0x1000, newValue: 0x01, status: 'rom-protected' });
  });
});

describe('IX / IY を使う小さなプログラム', () => {
  it('IX で配列をたどって合計する', () => {
    const machine = createTestMachine({
      program: [
        0xDD, 0x21, 0x00, 0x90, // LD IX,0x9000
        0x06, 0x04, //             LD B,4
        0xAF, //                   XOR A
        0xDD, 0x86, 0x00, //       ADD A,(IX+0)   ← 0x0007
        0xDD, 0x23, //             INC IX
        0x10, 0xF9, //             DJNZ 0x0007
        0x76, //                   HALT
      ],
    });
    machine.memory.load(0x9000, [0x10, 0x20, 0x30, 0x04, 0xFF]);
    const summary = machine.runUntilHalt();

    expect(machine.state().A).toBe(0x64);
    expect(machine.state().IX).toBe(0x9004);
    // LD IX,nn 14 + LD B,n 7 + XOR 4 + 4 回 ×（19 + 10）+ DJNZ（13 × 3 + 8）+ HALT 4
    expect(summary.tStates).toBe(14 + 7 + 4 + 4 * (19 + 10) + (13 * 3 + 8) + 4);
  });

  it('IY を構造体の先頭にして、正と負の変位でフィールドを読み書きする', () => {
    const machine = createTestMachine({
      program: [
        0xFD, 0x21, 0x10, 0x90, // LD IY,0x9010
        0xFD, 0x7E, 0x02, //       LD A,(IY+2)
        0xFD, 0x86, 0xFF, //       ADD A,(IY-1)
        0xFD, 0x77, 0x03, //       LD (IY+3),A
        0xFD, 0x34, 0x03, //       INC (IY+3)
        0xFD, 0xCB, 0x03, 0xFE, // SET 7,(IY+3)
        0xFD, 0xCB, 0x03, 0x46, // BIT 0,(IY+3)
        0x76, //                   HALT
      ],
    });
    machine.memory.load(0x900F, [0x05]);
    machine.memory.load(0x9012, [0x10]);
    machine.runUntilHalt();

    // 0x10 + 0x05 = 0x15 → +1 で 0x16 → ビット 7 を立てて 0x96
    expect(machine.memory.peek(0x9013)).toBe(0x96);
    expect(machine.state().IY).toBe(0x9010);
    // BIT 0: 0x96 の bit0 は 0 なので Z
    expect(machine.state().F & 0x40).toBe(0x40);
  });

  it('IX と IY は独立している（片方の命令が、もう片方を変えない）', () => {
    const machine = createTestMachine({
      program: [
        0xDD, 0x21, 0x11, 0x11, // LD IX,0x1111
        0xFD, 0x21, 0x22, 0x22, // LD IY,0x2222
        0xDD, 0x23, //             INC IX
        0xFD, 0x2B, //             DEC IY
        0xDD, 0x09, //             ADD IX,BC
        0xFD, 0x29, //             ADD IY,IY
        0x76,
      ],
      state: { B: 0x10, C: 0x00, H: 0x77, L: 0x88 },
    });
    machine.runUntilHalt();
    const state = machine.state();
    expect([state.IX, state.IY, state.H, state.L]).toEqual([0x2112, 0x4442, 0x77, 0x88]);
  });

  it('JP (IX) で、表から引いた番地へ飛ぶ', () => {
    const machine = createTestMachine({
      program: [
        0xDD, 0x2A, 0x10, 0x00, // LD IX,(0x0010)
        0xDD, 0xE9, //             JP (IX)
        0x3E, 0x01, //             LD A,1（通らない）
        0x76, //                   HALT（通らない）
      ],
      state: { A: 0x00 },
    });
    machine.memory.load(0x0010, [0x20, 0x00]);
    machine.memory.load(0x0020, [0x3E, 0x02, 0x76]); // LD A,2 / HALT
    machine.runUntilHalt();
    expect(machine.state().A).toBe(0x02);
    expect(machine.state().PC).toBe(0x0023);
  });
});

describe('IX / IY の命令と、ボードの履歴', () => {
  it('IX の命令をまたいで Step Back しても、IX とメモリが元に戻る', () => {
    const board = new Board({ historyCapacity: 16 });
    board.loadProgram({
      entry: 0x0100,
      segments: [
        {
          address: 0x0100,
          bytes: [
            0xDD, 0x21, 0x00, 0x40, // LD IX,0x4000
            0xDD, 0x36, 0x05, 0xAA, // LD (IX+5),0xAA
            0xDD, 0xCB, 0x05, 0x06, // RLC (IX+5)
            0xDD, 0x23, //             INC IX
            0x76, //                   HALT
          ],
        },
      ],
    });
    const view = () => ({
      cpu: board.cpu.getState(),
      memory: board.memory.peek(0x4005),
      steps: board.totalSteps,
      tStates: board.totalTStates,
    });

    const views = [view()];
    for (let i = 0; i < 5; i++) {
      board.advance();
      views.push(view());
    }
    expect(views.map(({ cpu, memory }) => [cpu.IX, memory])).toEqual([
      [0x0000, 0x00],
      [0x4000, 0x00],
      [0x4000, 0xAA],
      [0x4000, 0x55],
      [0x4001, 0x55],
      [0x4001, 0x55],
    ]);
    expect(views[5]?.tStates).toBe(14 + 19 + 23 + 10 + 4);

    for (let position = 4; position >= 0; position--) {
      expect(board.history.stepBack()).toBe(true);
      expect(view()).toEqual(views[position]);
    }
    for (let position = 1; position <= 5; position++) {
      board.advance();
      expect(view()).toEqual(views[position]);
    }
  });
});
