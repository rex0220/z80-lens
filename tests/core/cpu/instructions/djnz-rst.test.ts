// DJNZ と RST（実装は jump.ts）。

import { describe, expect, it } from 'vitest';
import type { MemoryRegion } from '../../../../src/core';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';

const DJNZ = 0x10;
const ORIGIN = 0x1000;

const STANDARD_MAP: readonly MemoryRegion[] = [
  { start: 0x0000, size: 0x4000, kind: 'rom' },
  { start: 0x4000, size: 0xC000, kind: 'ram' },
];

const RESTARTS = [
  { opcode: 0xC7, target: 0x00, mnemonic: 'RST 0x00' },
  { opcode: 0xCF, target: 0x08, mnemonic: 'RST 0x08' },
  { opcode: 0xD7, target: 0x10, mnemonic: 'RST 0x10' },
  { opcode: 0xDF, target: 0x18, mnemonic: 'RST 0x18' },
  { opcode: 0xE7, target: 0x20, mnemonic: 'RST 0x20' },
  { opcode: 0xEF, target: 0x28, mnemonic: 'RST 0x28' },
  { opcode: 0xF7, target: 0x30, mnemonic: 'RST 0x30' },
  { opcode: 0xFF, target: 0x38, mnemonic: 'RST 0x38' },
] as const;

describe('DJNZ / RST: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it('0x10 は DJNZ e', () => {
    expect(table.lookup(DJNZ)?.mnemonic).toBe('DJNZ e');
  });

  it.each(RESTARTS)('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });
});

// ---------------------------------------------------------------------------
// DJNZ
// ---------------------------------------------------------------------------

describe('DJNZ e', () => {
  it('B を 1 減らし、0 でなければ飛ぶ。2 バイト、成立 13 T ステート', () => {
    // B = 0xB0 → 0xAF。飛び先は次の命令（ORIGIN + 2）から +5
    const { before, after, result } = executeOne({ origin: ORIGIN, program: [DJNZ, 0x05] });

    expect(after).toEqual(expectedAfter(before, 2, { B: 0xAF, PC: ORIGIN + 2 + 5 }));
    expect(result.tStates).toBe(13);
    expect(result.bytes).toEqual([DJNZ, 0x05]);
  });

  it('B が 1 なら 0 になって飛ばない。不成立 8 T ステート', () => {
    const { before, after, result } = executeOne({
      origin: ORIGIN,
      program: [DJNZ, 0x05],
      state: { B: 0x01 },
    });

    expect(after).toEqual(expectedAfter(before, 2, { B: 0x00 }));
    expect(result.tStates).toBe(8);
    // 飛ばない場合も変位バイトは読み飛ばす
    expect(result.bytes).toEqual([DJNZ, 0x05]);
  });

  it('B が 0 なら 0xFF になって飛ぶ（256 回まわる）', () => {
    const { after, result } = executeOne({
      origin: ORIGIN,
      program: [DJNZ, 0x05],
      state: { B: 0x00 },
    });

    expect(after.B).toBe(0xFF);
    expect(after.PC).toBe(ORIGIN + 7);
    expect(result.tStates).toBe(13);
  });

  it('B が 2 なら 1 になって飛ぶ（0 になる 1 つ手前）', () => {
    const { after, result } = executeOne({
      origin: ORIGIN,
      program: [DJNZ, 0x05],
      state: { B: 0x02 },
    });
    expect(after.B).toBe(0x01);
    expect(result.tStates).toBe(13);
  });

  it.each([
    { e: 0x00, displacement: 0 }, //    次の命令
    { e: 0x7F, displacement: 127 }, //  前方の最大
    { e: 0x80, displacement: -128 }, // 後方の最大
    { e: 0xFE, displacement: -2 }, //   自分自身
    { e: 0xFF, displacement: -1 }, //   変位バイト
  ])('変位 $e は $displacement として扱う', ({ e, displacement }) => {
    const { after } = executeOne({ origin: ORIGIN, program: [DJNZ, e] });
    expect(after.PC).toBe(ORIGIN + 2 + displacement);
  });

  it('フラグを変えない（B が 0 になっても Z は立たない）', () => {
    for (const b of [0x01, 0x02, 0x00, 0x80]) {
      for (const flags of [0x00, 0xFF, 0x55, 0xAA]) {
        const { after, result } = executeOne({
          origin: ORIGIN,
          program: [DJNZ, 0x05],
          state: { B: b, F: flags },
        });
        expect(after.F).toBe(flags);
        expect(result.changedFlags).toBe(0x00);
      }
    }
  });

  it('前方へ飛んで 0xFFFF を越えると、0x0000 側に折り返す', () => {
    const { after } = executeOne({ origin: 0xFFF0, program: [DJNZ, 0x7F] });
    expect(after.PC).toBe((0xFFF2 + 127) & 0xFFFF);
    expect(after.PC).toBe(0x0071);
  });

  it('後方へ飛んで 0x0000 を下回ると、0xFFFF 側に折り返す', () => {
    const { after } = executeOne({ origin: 0x0000, program: [DJNZ, 0x80] });
    expect(after.PC).toBe(0xFF82);
  });

  it('命令が 0xFFFF をまたぐ場合、変位は 0x0000 から読み、基準は 0x0001', () => {
    const { after, result } = executeOne({
      origin: 0xFFFF,
      program: [DJNZ],
      memory: { 0x0000: [0x10] },
    });
    expect(result.bytes).toEqual([DJNZ, 0x10]);
    expect(after.PC).toBe(0x0011);
  });

  it('不成立で命令がメモリの末尾にあると、PC は 0x0000 に戻る', () => {
    const { after, result } = executeOne({
      origin: 0xFFFE,
      program: [DJNZ, 0x05],
      state: { B: 0x01 },
    });
    expect(after.PC).toBe(0x0000);
    expect(result.tStates).toBe(8);
  });

  it('メモリのデータは読み書きしない（取り出しだけ）', () => {
    const { result } = executeOne({ origin: ORIGIN, program: [DJNZ, 0x05] });
    expect(result.memoryReads.every((read) => read.kind === 'fetch')).toBe(true);
    expect(result.memoryWrites).toEqual([]);
  });
});

describe('DJNZ: ループ', () => {
  it('5 から 1 までを合計する（成立 4 回・不成立 1 回の T ステート）', () => {
    const machine = createTestMachine({
      program: [
        0x06, 0x05, // 0000: LD B,5
        0xAF, //       0002: XOR A
        0x80, //       0003: ADD A,B      ← loop
        0x10, 0xFD, // 0004: DJNZ 0x0003
        0x76, //       0006: HALT
      ],
    });

    const summary = machine.runUntilHalt();

    expect(machine.state().A).toBe(15);
    expect(machine.state().B).toBe(0);
    expect(summary.steps).toBe(2 + 2 * 5 + 1);
    expect(summary.tStates).toBe(7 + 4 + (4 + 13) * 4 + (4 + 8) + 4);
  });

  it('B = 0 から始めると、ちょうど 256 回まわる', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x00, // 0000: LD HL,0x0000
        0x06, 0x00, //       0003: LD B,0
        0x23, //             0005: INC HL       ← loop
        0x10, 0xFD, //       0006: DJNZ 0x0005
        0x76, //             0008: HALT
      ],
    });

    const summary = machine.runUntilHalt();

    expect([machine.state().H, machine.state().L]).toEqual([0x01, 0x00]);
    expect(summary.steps).toBe(2 + 2 * 256 + 1);
  });

  it('入れ子のループ（外側は C、内側は B）で 3 × 4 回まわる', () => {
    const machine = createTestMachine({
      program: [
        0xAF, //       0000: XOR A
        0x0E, 0x03, // 0001: LD C,3
        0x06, 0x04, // 0003: LD B,4       ← outer
        0x3C, //       0005: INC A        ← inner
        0x10, 0xFD, // 0006: DJNZ 0x0005
        0x0D, //       0008: DEC C
        0x20, 0xF8, // 0009: JR NZ,0x0003
        0x76, //       000B: HALT
      ],
    });
    machine.runUntilHalt();
    expect(machine.state().A).toBe(12);
  });
});

// ---------------------------------------------------------------------------
// RST
// ---------------------------------------------------------------------------

describe('RST p', () => {
  it.each(RESTARTS)(
    '$mnemonic: 次の命令のアドレスを積んで $target へ飛ぶ。1 バイト、11 T ステート',
    ({ opcode, target }) => {
      // SP = 0xF000
      const { machine, before, after, result } = executeOne({ origin: ORIGIN, program: [opcode] });

      expect(after).toEqual(expectedAfter(before, 1, { PC: target, SP: 0xEFFE }));
      // 戻り先 0x1001 は、下位バイトが低位アドレス
      expect(machine.memory.peek(0xEFFE)).toBe(0x01);
      expect(machine.memory.peek(0xEFFF)).toBe(0x10);
      expect(result.tStates).toBe(11);
      expect(result.bytes).toEqual([opcode]);
    },
  );

  it('スタックへは、上位バイト → 下位バイトの順に書く', () => {
    const { result } = executeOne({ origin: ORIGIN, program: [0xFF] });
    expect(result.memoryWrites).toEqual([
      { address: 0xEFFF, oldValue: 0x00, newValue: 0x10, status: 'written' },
      { address: 0xEFFE, oldValue: 0x00, newValue: 0x01, status: 'written' },
    ]);
  });

  it('フラグを変えない', () => {
    for (const { opcode } of RESTARTS) {
      for (const flags of [0x00, 0xFF, 0x55, 0xAA]) {
        const { after, result } = executeOne({
          origin: ORIGIN,
          program: [opcode],
          state: { F: flags },
        });
        expect(after.F).toBe(flags);
        expect(result.changedFlags).toBe(0x00);
      }
    }
  });

  it('命令が 0xFFFF にあると、戻り先は 0x0000 になる', () => {
    const { machine, after } = executeOne({
      origin: 0xFFFF,
      program: [0xEF],
      memory: { 0xEFFE: [0xAA, 0xAA] },
    });
    expect(after.PC).toBe(0x0028);
    expect(machine.memory.peek(0xEFFE)).toBe(0x00);
    expect(machine.memory.peek(0xEFFF)).toBe(0x00);
  });

  it('SP = 0x0001 から積むと、0x0000 と 0xFFFF に書いて SP は 0xFFFF になる', () => {
    const { machine, after } = executeOne({
      origin: 0x1234,
      program: [0xFF],
      state: { SP: 0x0001 },
    });
    expect(after.SP).toBe(0xFFFF);
    expect(machine.memory.peek(0x0000)).toBe(0x12);
    expect(machine.memory.peek(0xFFFF)).toBe(0x35);
  });

  it('スタックが ROM を指していると、戻り先は失われるが、飛びはする', () => {
    const { machine, after, result } = executeOne({
      regions: STANDARD_MAP,
      origin: 0x4000,
      program: [0xD7],
      state: { SP: 0x2000 },
    });

    expect(after.PC).toBe(0x0010);
    expect(after.SP).toBe(0x1FFE);
    expect(machine.memory.peek(0x1FFE)).toBe(0x00);
    expect(result.memoryWrites.map((write) => write.status)).toEqual([
      'rom-protected',
      'rom-protected',
    ]);
  });
});

describe('RST: サブルーチンとして使う', () => {
  it('RST 0x08 に置いた 1 文字出力ルーチンを、1 バイトの命令で呼ぶ', () => {
    const program = new Array<number>(0x17).fill(0x00);
    program.splice(
      0x0000,
      5,
      0x31, 0x00, 0x00, // 0000: LD SP,0x0000
      0x18, 0x0B, //       0003: JR 0x0010      ; ルーチンを飛び越える
    );
    program.splice(
      0x0008,
      3,
      0xD3, 0x00, //       0008: OUT (0x00),A   ; RST 0x08 の飛び先
      0xC9, //             000A: RET
    );
    program.splice(
      0x0010,
      7,
      0x3E, 0x48, //       0010: LD A,'H'
      0xCF, //             0012: RST 0x08
      0x3E, 0x69, //       0013: LD A,'i'
      0xCF, //             0015: RST 0x08
      0x76, //             0016: HALT
    );
    const machine = createTestMachine({ program });

    const summary = machine.runUntilHalt();

    expect(machine.ioDevice.writes).toEqual([
      { port: 0x00, value: 0x48 },
      { port: 0x00, value: 0x69 },
    ]);
    expect(machine.state().SP).toBe(0x0000);
    expect(machine.state().PC).toBe(0x0017);
    // LD SP / JR / (LD A / RST / OUT / RET) × 2 / HALT
    expect(summary.tStates).toBe(10 + 12 + (7 + 11 + 11 + 10) * 2 + 4);
  });

  it('RST 0x38 から RET で戻ると、RST の次の命令から続く', () => {
    const program = new Array<number>(0x39).fill(0x00);
    program.splice(0x0000, 6, 0x31, 0x00, 0x90, 0xFF, 0x3C, 0x76); // LD SP / RST 0x38 / INC A / HALT
    program.splice(0x0038, 1, 0xC9); //                               0038: RET
    const machine = createTestMachine({ program, state: { A: 0x10 } });

    machine.runUntilHalt();

    expect(machine.state().A).toBe(0x11);
    expect(machine.state().SP).toBe(0x9000);
  });
});
