import { describe, expect, it } from 'vitest';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import type { StepResult } from '../../../../src/core';
import { DISTINCT_STATE, executeOne, expectedAfter } from '../../../helpers/instruction';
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

/** `DISTINCT_STATE` での HL・BC・DE の値。 */
const HL = 0x8010;
const BC = 0xB0C0;
const DE = 0xD0E0;

function hex(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

/** 8bit 転送のニーモニックか（16bit の `LD HL,nn` などを除く）。 */
function is8bitLoad(mnemonic: string): boolean {
  return (
    /^LD ([BCDEHLA]|\(HL\)),([BCDEHLA]|\(HL\)|n)$/.test(mnemonic) ||
    /^LD A,\((BC|DE|nn)\)$/.test(mnemonic) ||
    /^LD \((BC|DE|nn)\),A$/.test(mnemonic)
  );
}

// ---------------------------------------------------------------------------
// オペコードの割り当て
// ---------------------------------------------------------------------------

describe('8bit 転送: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it.each([
    // マニュアルやアセンブラの出力でよく見る、代表的なオペコード
    { opcode: 0x40, mnemonic: 'LD B,B' },
    { opcode: 0x41, mnemonic: 'LD B,C' },
    { opcode: 0x47, mnemonic: 'LD B,A' },
    { opcode: 0x4E, mnemonic: 'LD C,(HL)' },
    { opcode: 0x53, mnemonic: 'LD D,E' },
    { opcode: 0x5F, mnemonic: 'LD E,A' },
    { opcode: 0x65, mnemonic: 'LD H,L' },
    { opcode: 0x6C, mnemonic: 'LD L,H' },
    { opcode: 0x6E, mnemonic: 'LD L,(HL)' },
    { opcode: 0x70, mnemonic: 'LD (HL),B' },
    { opcode: 0x74, mnemonic: 'LD (HL),H' },
    { opcode: 0x75, mnemonic: 'LD (HL),L' },
    { opcode: 0x77, mnemonic: 'LD (HL),A' },
    { opcode: 0x78, mnemonic: 'LD A,B' },
    { opcode: 0x7E, mnemonic: 'LD A,(HL)' },
    { opcode: 0x7F, mnemonic: 'LD A,A' },
    { opcode: 0x06, mnemonic: 'LD B,n' },
    { opcode: 0x0E, mnemonic: 'LD C,n' },
    { opcode: 0x16, mnemonic: 'LD D,n' },
    { opcode: 0x1E, mnemonic: 'LD E,n' },
    { opcode: 0x26, mnemonic: 'LD H,n' },
    { opcode: 0x2E, mnemonic: 'LD L,n' },
    { opcode: 0x36, mnemonic: 'LD (HL),n' },
    { opcode: 0x3E, mnemonic: 'LD A,n' },
    { opcode: 0x0A, mnemonic: 'LD A,(BC)' },
    { opcode: 0x1A, mnemonic: 'LD A,(DE)' },
    { opcode: 0x02, mnemonic: 'LD (BC),A' },
    { opcode: 0x12, mnemonic: 'LD (DE),A' },
    { opcode: 0x3A, mnemonic: 'LD A,(nn)' },
    { opcode: 0x32, mnemonic: 'LD (nn),A' },
  ])('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });

  it('0x40–0x7F は 0x76（HALT）を除いてすべて LD', () => {
    for (let opcode = 0x40; opcode <= 0x7F; opcode++) {
      const mnemonic = table.lookup(opcode)?.mnemonic;
      if (opcode === 0x76) {
        expect(mnemonic).toBe('HALT');
      } else {
        expect(mnemonic, `opcode ${hex(opcode)}`).toMatch(/^LD /);
      }
    }
  });

  it('8bit 転送の命令は、ちょうど 77 個', () => {
    const loads = table.defined().filter((definition) => is8bitLoad(definition.mnemonic));
    // LD r,r' 49 + LD r,(HL) 7 + LD (HL),r 7 + LD r,n 7 + LD (HL),n 1 + A と (BC)/(DE)/(nn) 6
    expect(loads).toHaveLength(77);
  });
});

// ---------------------------------------------------------------------------
// LD r,r'
// ---------------------------------------------------------------------------

describe("LD r,r'", () => {
  const cases = REGISTERS.flatMap((destination) =>
    REGISTERS.map((source) => ({
      name: `LD ${destination.name},${source.name}`,
      opcode: 0x40 | (destination.code << 3) | source.code,
      destination: destination.name,
      source: source.name,
    })),
  );

  it('組み合わせは 49 通り', () => {
    expect(cases).toHaveLength(49);
  });

  it.each(cases)('$name: 転送先だけが変わり、4 T ステート', ({ opcode, destination, source }) => {
    const { before, after, result } = executeOne({ program: [opcode] });

    expect(after).toEqual(expectedAfter(before, 1, { [destination]: before[source] }));
    expect(result.tStates).toBe(4);
    expect(result.bytes).toEqual([opcode]);
    expect(result.memoryReads).toEqual([{ address: 0x0000, value: opcode, kind: 'fetch' }]);
    expect(result.memoryWrites).toEqual([]);
    expect(result.changedFlags).toBe(0x00);
  });

  it('StepResult の stateChanges は、変わったレジスタと PC・R だけ', () => {
    const { result } = executeOne({ program: [0x41] }); // LD B,C
    expect(result.stateChanges).toEqual([
      { key: 'B', oldValue: 0xB0, newValue: 0xC0 },
      { key: 'PC', oldValue: 0x0000, newValue: 0x0001 },
      { key: 'R', oldValue: 0x20, newValue: 0x21 },
    ]);
  });

  it('同じレジスタへの転送（LD A,A など）は値を変えない', () => {
    for (const { name, code } of REGISTERS) {
      const { result } = executeOne({ program: [0x40 | (code << 3) | code] });
      expect(
        result.stateChanges.map((change) => change.key),
        `LD ${name},${name}`,
      ).toEqual(['PC', 'R']);
    }
  });

  it('F が 0xFF でも 0x00 でも、フラグを変えない', () => {
    for (const flags of [0x00, 0xFF, 0x55, 0xAA]) {
      const { after, result } = executeOne({ program: [0x78], state: { F: flags } }); // LD A,B
      expect(after.F).toBe(flags);
      expect(result.changedFlags).toBe(0x00);
    }
  });

  it('裏レジスタ・IX・IY・SP を変えない', () => {
    const { before, after } = executeOne({ program: [0x67] }); // LD H,A
    for (const key of ['A_', 'F_', 'B_', 'C_', 'D_', 'E_', 'H_', 'L_', 'IX', 'IY', 'SP'] as const) {
      expect(after[key]).toBe(before[key]);
    }
  });
});

// ---------------------------------------------------------------------------
// LD r,(HL) / LD (HL),r
// ---------------------------------------------------------------------------

describe('LD r,(HL)', () => {
  it.each(REGISTERS)('LD $name,(HL): HL が指すメモリを読み、7 T ステート', ({ name, code }) => {
    const opcode = 0x40 | (code << 3) | HL_CODE;
    const { before, after, result } = executeOne({
      program: [opcode],
      memory: { [HL]: [0x5A] },
    });

    expect(after).toEqual(expectedAfter(before, 1, { [name]: 0x5A }));
    expect(result.tStates).toBe(7);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: opcode, kind: 'fetch' },
      { address: HL, value: 0x5A, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([]);
  });

  it('LD H,(HL) と LD L,(HL) は、実行前の HL が指すメモリを読む', () => {
    const loadH = executeOne({ program: [0x66], memory: { [HL]: [0x12] } });
    expect(loadH.after.H).toBe(0x12);
    expect(loadH.after.L).toBe(0x10);

    const loadL = executeOne({ program: [0x6E], memory: { [HL]: [0x34] } });
    expect(loadL.after.H).toBe(0x80);
    expect(loadL.after.L).toBe(0x34);
  });

  it('HL = 0xFFFF と 0x0000 のメモリを読める', () => {
    const top = executeOne({
      program: [0x7E],
      origin: 0x0100,
      state: { H: 0xFF, L: 0xFF },
      memory: { 0xFFFF: [0x99] },
    });
    expect(top.after.A).toBe(0x99);

    const bottom = executeOne({
      program: [0x7E],
      origin: 0x0100,
      state: { H: 0x00, L: 0x00 },
      memory: { 0x0000: [0x77] },
    });
    expect(bottom.after.A).toBe(0x77);
  });

  it('ROM と未割り当て領域からも読める', () => {
    const regions = [
      { start: 0x0000, size: 0x1000, kind: 'rom' as const },
      { start: 0x8000, size: 0x1000, kind: 'ram' as const },
    ];
    const rom = executeOne({
      program: [0x7E],
      origin: 0x8000,
      regions,
      state: { H: 0x00, L: 0x10 },
      memory: { 0x0010: [0xC3] },
    });
    expect(rom.after.A).toBe(0xC3);

    const unmapped = executeOne({
      program: [0x7E],
      origin: 0x8000,
      regions,
      state: { H: 0x40, L: 0x00 },
    });
    expect(unmapped.after.A).toBe(0xFF);
  });
});

describe('LD (HL),r', () => {
  it.each(REGISTERS)('LD (HL),$name: HL が指すメモリへ書き、7 T ステート', ({ name, code }) => {
    const opcode = 0x40 | (HL_CODE << 3) | code;
    const { machine, before, after, result } = executeOne({
      program: [opcode],
      memory: { [HL]: [0x11] },
    });

    // レジスタは何も変わらない（PC と R だけ）
    expect(after).toEqual(expectedAfter(before, 1));
    expect(machine.memory.peek(HL)).toBe(before[name]);
    expect(result.tStates).toBe(7);
    expect(result.memoryReads).toEqual([{ address: 0x0000, value: opcode, kind: 'fetch' }]);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x11, newValue: before[name], status: 'written' },
    ]);
  });

  it('LD (HL),H は H の値（0x80）、LD (HL),L は L の値（0x10）を書く', () => {
    const storeH = executeOne({ program: [0x74] });
    expect(storeH.machine.memory.peek(HL)).toBe(0x80);

    const storeL = executeOne({ program: [0x75] });
    expect(storeL.machine.memory.peek(HL)).toBe(0x10);
  });

  it('隣のバイトを変えない', () => {
    const { machine } = executeOne({
      program: [0x77],
      memory: { [HL - 1]: [0x01, 0x02, 0x03] },
    });
    expect(machine.memory.peek(HL - 1)).toBe(0x01);
    expect(machine.memory.peek(HL)).toBe(0xA5);
    expect(machine.memory.peek(HL + 1)).toBe(0x03);
  });

  it('ROM への書き込みは無視され、rom-protected として記録される', () => {
    const { machine, before, after, result } = executeOne({
      program: [0x77], // LD (HL),A
      origin: 0x8000,
      regions: [
        { start: 0x0000, size: 0x4000, kind: 'rom' },
        { start: 0x4000, size: 0xC000, kind: 'ram' },
      ],
      state: { H: 0x00, L: 0x10 },
      memory: { 0x0010: [0xC3] },
    });

    expect(machine.memory.peek(0x0010)).toBe(0xC3);
    expect(result.memoryWrites).toEqual([
      { address: 0x0010, oldValue: 0xC3, newValue: 0xA5, status: 'rom-protected' },
    ]);
    // 命令そのものは通常どおり完了する
    expect(result.status).toBe('executed');
    expect(result.tStates).toBe(7);
    expect(after).toEqual(expectedAfter(before, 1));
  });

  it('未割り当て領域への書き込みは unmapped として記録される', () => {
    const { result } = executeOne({
      program: [0x70], // LD (HL),B
      origin: 0x8000,
      regions: [{ start: 0x8000, size: 0x1000, kind: 'ram' }],
      state: { H: 0x40, L: 0x00 },
    });
    expect(result.memoryWrites).toEqual([
      { address: 0x4000, oldValue: 0xFF, newValue: 0xB0, status: 'unmapped' },
    ]);
  });
});

describe('0x76', () => {
  it('LD (HL),(HL) ではなく HALT として動く', () => {
    const machine = createTestMachine({ program: [0x76], state: { ...DISTINCT_STATE } });
    const result = machine.step();
    expect(result.halted).toBe(true);
    expect(result.tStates).toBe(4);
    expect(result.memoryWrites).toEqual([]);
    expect(result.memoryReads).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// LD r,n / LD (HL),n
// ---------------------------------------------------------------------------

describe('LD r,n', () => {
  it.each(REGISTERS)('LD $name,n: 即値を入れ、PC が 2 進み、7 T ステート', ({ name, code }) => {
    const opcode = 0x06 | (code << 3);
    const { before, after, result } = executeOne({ program: [opcode, 0x42] });

    expect(after).toEqual(expectedAfter(before, 2, { [name]: 0x42 }));
    expect(result.tStates).toBe(7);
    expect(result.bytes).toEqual([opcode, 0x42]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: opcode, kind: 'fetch' },
      { address: 0x0001, value: 0x42, kind: 'fetch' },
    ]);
  });

  it('即値の両端（0x00 と 0xFF）を入れられ、フラグは変わらない', () => {
    const zero = executeOne({ program: [0x3E, 0x00], state: { F: 0x00 } });
    expect(zero.after.A).toBe(0x00);
    expect(zero.after.F).toBe(0x00); // 0 を入れても Z は立たない

    const max = executeOne({ program: [0x3E, 0xFF], state: { F: 0xFF } });
    expect(max.after.A).toBe(0xFF);
    expect(max.after.F).toBe(0xFF);
  });

  it('R は 1 だけ進む（即値の取り出しでは進まない）', () => {
    const { before, after } = executeOne({ program: [0x3E, 0x12] });
    expect(after.R).toBe(before.R + 1);
  });

  it('命令が 0xFFFF をまたぐと、即値は 0x0000 から読み、PC は 0x0001 になる', () => {
    const { after, result } = executeOne({
      origin: 0xFFFF,
      program: [0x3E],
      memory: { 0x0000: [0x99] },
    });
    expect(after.A).toBe(0x99);
    expect(after.PC).toBe(0x0001);
    expect(result.pc).toBe(0xFFFF);
    expect(result.memoryReads.map((read) => read.address)).toEqual([0xFFFF, 0x0000]);
  });
});

describe('LD (HL),n', () => {
  it('即値を HL が指すメモリへ書き、10 T ステート', () => {
    const { machine, before, after, result } = executeOne({
      program: [0x36, 0x42],
      memory: { [HL]: [0x11] },
    });

    expect(after).toEqual(expectedAfter(before, 2));
    expect(machine.memory.peek(HL)).toBe(0x42);
    expect(result.tStates).toBe(10);
    expect(result.bytes).toEqual([0x36, 0x42]);
    expect(result.memoryWrites).toEqual([
      { address: HL, oldValue: 0x11, newValue: 0x42, status: 'written' },
    ]);
  });

  it('ROM への書き込みは無視される', () => {
    const { machine, result } = executeOne({
      program: [0x36, 0x42],
      origin: 0x8000,
      regions: [
        { start: 0x0000, size: 0x4000, kind: 'rom' },
        { start: 0x4000, size: 0xC000, kind: 'ram' },
      ],
      state: { H: 0x3F, L: 0xFF },
    });
    expect(machine.memory.peek(0x3FFF)).toBe(0x00);
    expect(result.memoryWrites[0]?.status).toBe('rom-protected');
  });
});

// ---------------------------------------------------------------------------
// LD A,(BC) / LD A,(DE) / LD (BC),A / LD (DE),A
// ---------------------------------------------------------------------------

describe('A と (BC) / (DE) の間の転送', () => {
  it('LD A,(BC): BC が指すメモリを A へ読み、7 T ステート', () => {
    const { before, after, result } = executeOne({
      program: [0x0A],
      memory: { [BC]: [0x5A], [DE]: [0x66], [HL]: [0x77] },
    });
    expect(after).toEqual(expectedAfter(before, 1, { A: 0x5A }));
    expect(result.tStates).toBe(7);
    expect(result.memoryReads[1]).toEqual({ address: BC, value: 0x5A, kind: 'data' });
  });

  it('LD A,(DE): DE が指すメモリを A へ読み、7 T ステート', () => {
    const { before, after, result } = executeOne({
      program: [0x1A],
      memory: { [BC]: [0x5A], [DE]: [0x66], [HL]: [0x77] },
    });
    expect(after).toEqual(expectedAfter(before, 1, { A: 0x66 }));
    expect(result.tStates).toBe(7);
    expect(result.memoryReads[1]).toEqual({ address: DE, value: 0x66, kind: 'data' });
  });

  it('LD (BC),A: A を BC が指すメモリへ書き、7 T ステート', () => {
    const { machine, before, after, result } = executeOne({ program: [0x02] });
    expect(after).toEqual(expectedAfter(before, 1));
    expect(machine.memory.peek(BC)).toBe(0xA5);
    expect(machine.memory.peek(DE)).toBe(0x00);
    expect(machine.memory.peek(HL)).toBe(0x00);
    expect(result.tStates).toBe(7);
    expect(result.memoryWrites).toEqual([
      { address: BC, oldValue: 0x00, newValue: 0xA5, status: 'written' },
    ]);
  });

  it('LD (DE),A: A を DE が指すメモリへ書き、7 T ステート', () => {
    const { machine, before, after, result } = executeOne({ program: [0x12] });
    expect(after).toEqual(expectedAfter(before, 1));
    expect(machine.memory.peek(DE)).toBe(0xA5);
    expect(machine.memory.peek(BC)).toBe(0x00);
    expect(machine.memory.peek(HL)).toBe(0x00);
    expect(result.tStates).toBe(7);
    expect(result.memoryWrites).toEqual([
      { address: DE, oldValue: 0x00, newValue: 0xA5, status: 'written' },
    ]);
  });

  it('BC は B が上位、C が下位のアドレスになる', () => {
    const { after } = executeOne({
      program: [0x0A],
      origin: 0x0100,
      state: { B: 0x12, C: 0x34 },
      memory: { 0x1234: [0xAA], 0x3412: [0xBB] },
    });
    expect(after.A).toBe(0xAA);
  });
});

// ---------------------------------------------------------------------------
// LD A,(nn) / LD (nn),A
// ---------------------------------------------------------------------------

describe('A と (nn) の間の転送', () => {
  it('LD A,(nn): アドレスは下位バイトが先。13 T ステートで PC が 3 進む', () => {
    const { before, after, result } = executeOne({
      program: [0x3A, 0x34, 0x12],
      memory: { 0x1234: [0x5A], 0x3412: [0xBB] },
    });
    expect(after).toEqual(expectedAfter(before, 3, { A: 0x5A }));
    expect(result.tStates).toBe(13);
    expect(result.bytes).toEqual([0x3A, 0x34, 0x12]);
    expect(result.memoryReads).toEqual([
      { address: 0x0000, value: 0x3A, kind: 'fetch' },
      { address: 0x0001, value: 0x34, kind: 'fetch' },
      { address: 0x0002, value: 0x12, kind: 'fetch' },
      { address: 0x1234, value: 0x5A, kind: 'data' },
    ]);
  });

  it('LD (nn),A: アドレスは下位バイトが先。13 T ステートで PC が 3 進む', () => {
    const { machine, before, after, result } = executeOne({
      program: [0x32, 0x34, 0x12],
      memory: { 0x1234: [0x11] },
    });
    expect(after).toEqual(expectedAfter(before, 3));
    expect(machine.memory.peek(0x1234)).toBe(0xA5);
    expect(machine.memory.peek(0x3412)).toBe(0x00);
    expect(result.tStates).toBe(13);
    expect(result.memoryWrites).toEqual([
      { address: 0x1234, oldValue: 0x11, newValue: 0xA5, status: 'written' },
    ]);
  });

  it('アドレスの両端（0x0000 と 0xFFFF）を扱える', () => {
    const top = executeOne({
      program: [0x3A, 0xFF, 0xFF],
      origin: 0x0100,
      memory: { 0xFFFF: [0x99] },
    });
    expect(top.after.A).toBe(0x99);

    const bottom = executeOne({ program: [0x32, 0x00, 0x00], origin: 0x0100 });
    expect(bottom.machine.memory.peek(0x0000)).toBe(0xA5);
  });

  it('命令が 0xFFFF をまたぐと、アドレスの残りを 0x0000 から読む', () => {
    const { after } = executeOne({
      origin: 0xFFFE,
      program: [0x3A, 0x34],
      memory: { 0x0000: [0x12], 0x1234: [0x5A] },
    });
    expect(after.A).toBe(0x5A);
    expect(after.PC).toBe(0x0001);
  });

  it('LD (nn),A で ROM を指すと、書き込みは無視される', () => {
    const { machine, result } = executeOne({
      program: [0x32, 0x00, 0x10],
      origin: 0x8000,
      regions: [
        { start: 0x0000, size: 0x4000, kind: 'rom' },
        { start: 0x4000, size: 0xC000, kind: 'ram' },
      ],
    });
    expect(machine.memory.peek(0x1000)).toBe(0x00);
    expect(result.memoryWrites).toEqual([
      { address: 0x1000, oldValue: 0x00, newValue: 0xA5, status: 'rom-protected' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// フラグと結合
// ---------------------------------------------------------------------------

describe('8bit 転送: フラグ', () => {
  it('このグループの全 77 命令が、F を変えない', () => {
    const table = createMainOpcodeTable();
    const loads = table.defined().filter((definition) => is8bitLoad(definition.mnemonic));
    expect(loads).toHaveLength(77);
    const changed: string[] = [];
    for (const { opcode, mnemonic } of loads) {
      for (const flags of [0x00, 0xFF]) {
        const { after, result } = executeOne({
          program: [opcode, 0x00, 0x90],
          state: { F: flags },
        });
        // LD F 相当の命令は無いので、どの命令でも F は元のまま。
        if (after.F !== flags || result.changedFlags !== 0x00) {
          changed.push(`${mnemonic} (F=${hex(flags)})`);
        }
      }
    }
    expect(changed).toEqual([]);
  });
});

describe('8bit 転送: 小さなプログラム', () => {
  it('即値・レジスタ・メモリを経由して値を運ぶ', () => {
    const machine = createTestMachine({
      program: [
        0x26, 0x90, // LD H,0x90
        0x2E, 0x00, // LD L,0x00
        0x36, 0x42, // LD (HL),0x42
        0x7E, //       LD A,(HL)
        0x47, //       LD B,A
        0x48, //       LD C,B
        0x32, 0x01, 0x90, // LD (0x9001),A
        0x3A, 0x01, 0x90, // LD A,(0x9001)
        0x57, //       LD D,A
        0x76, //       HALT
      ],
    });

    const summary = machine.runUntilHalt();
    const state = machine.state();

    expect(state.H).toBe(0x90);
    expect(state.L).toBe(0x00);
    expect(state.A).toBe(0x42);
    expect(state.B).toBe(0x42);
    expect(state.C).toBe(0x42);
    expect(state.D).toBe(0x42);
    expect(machine.memory.peek(0x9000)).toBe(0x42);
    expect(machine.memory.peek(0x9001)).toBe(0x42);
    // HALT を含めて 10 命令
    expect(summary.steps).toBe(10);
    // LD H,n 7 / LD L,n 7 / LD (HL),n 10 / LD A,(HL) 7 / LD B,A 4 / LD C,B 4 /
    // LD (nn),A 13 / LD A,(nn) 13 / LD D,A 4 / HALT 4
    expect(summary.tStates).toBe(7 + 7 + 10 + 7 + 4 + 4 + 13 + 13 + 4 + 4);
    // リセット直後の F（0xFF）のまま
    expect(state.F).toBe(0xFF);
  });

  it('StepResult を順に見ると、実行した命令のアドレスとバイト列が並ぶ', () => {
    const machine = createTestMachine({
      program: [0x3E, 0x12, 0x47, 0x32, 0x00, 0x90, 0x76],
    });
    const results: StepResult[] = machine.stepN(4);
    expect(results.map((result) => result.pc)).toEqual([0x0000, 0x0002, 0x0003, 0x0006]);
    expect(results.map((result) => result.bytes)).toEqual([
      [0x3E, 0x12],
      [0x47],
      [0x32, 0x00, 0x90],
      [0x76],
    ]);
  });
});
