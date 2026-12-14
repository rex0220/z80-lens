import { describe, expect, it } from 'vitest';
import { createEdOpcodeTable, INSTRUCTION_SET } from '../../../src/core/cpu/instructions/index';
import { MAX_STEP_ACCESSES } from '../../../src/core/cpu/step-trace';
import { DISTINCT_STATE } from '../../helpers/instruction';
import { createTestMachine } from '../../helpers/machine';

// ---------------------------------------------------------------------------
// ED xx の命令の一覧（Z80 マニュアルの命令表を書き写したもの）
//
// 実装は式（`01 rrr 000` など）で登録しているので、ここでは式を使わず、1 つずつ並べて書く。
// 並べていないオペコードは、命令が無い（実行すると「未実装」で止まる）。
//
// - `tStates`: `DISTINCT_STATE` から 1 回実行したときの T ステート。くり返す形は、続ける回（21）。
// - `advance`: 実行後に PC が進むバイト数。くり返す形は、続ける回は進まない（0）。
//   `RETN` / `RETI` は、スタックから取り出した番地へ飛ぶ（`'return'`）。
// - `changes`: PC と R のほかに、変わってよい状態。
// - `accesses`: メモリの読み書きと I/O の回数（命令の取り出しを含む）。
// ---------------------------------------------------------------------------

interface Expected {
  readonly opcode: number;
  readonly mnemonic: string;
  readonly length: 2 | 4;
  readonly tStates: number;
  readonly advance: 0 | 2 | 4 | 'return';
  readonly changes: readonly string[];
  readonly accesses: number;
  readonly io: 'none' | 'in' | 'out';
}

const HL_F = ['H', 'L', 'F'] as const;
const TRANSFER = ['H', 'L', 'D', 'E', 'B', 'C', 'F'] as const;
const COMPARE = ['H', 'L', 'B', 'C', 'F'] as const;
const BLOCK_IO = ['H', 'L', 'B', 'F'] as const;

const EXPECTED: readonly Expected[] = [
  // ED 40–47
  { opcode: 0x40, mnemonic: 'IN B,(C)', length: 2, tStates: 12, advance: 2, changes: ['B', 'F'], accesses: 3, io: 'in' },
  { opcode: 0x41, mnemonic: 'OUT (C),B', length: 2, tStates: 12, advance: 2, changes: [], accesses: 3, io: 'out' },
  { opcode: 0x42, mnemonic: 'SBC HL,BC', length: 2, tStates: 15, advance: 2, changes: HL_F, accesses: 2, io: 'none' },
  { opcode: 0x43, mnemonic: 'LD (nn),BC', length: 4, tStates: 20, advance: 4, changes: [], accesses: 6, io: 'none' },
  { opcode: 0x44, mnemonic: 'NEG', length: 2, tStates: 8, advance: 2, changes: ['A', 'F'], accesses: 2, io: 'none' },
  { opcode: 0x45, mnemonic: 'RETN', length: 2, tStates: 14, advance: 'return', changes: ['SP', 'IFF1'], accesses: 4, io: 'none' },
  { opcode: 0x46, mnemonic: 'IM 0', length: 2, tStates: 8, advance: 2, changes: ['IM'], accesses: 2, io: 'none' },
  { opcode: 0x47, mnemonic: 'LD I,A', length: 2, tStates: 9, advance: 2, changes: ['I'], accesses: 2, io: 'none' },
  // ED 48–4F
  { opcode: 0x48, mnemonic: 'IN C,(C)', length: 2, tStates: 12, advance: 2, changes: ['C', 'F'], accesses: 3, io: 'in' },
  { opcode: 0x49, mnemonic: 'OUT (C),C', length: 2, tStates: 12, advance: 2, changes: [], accesses: 3, io: 'out' },
  { opcode: 0x4A, mnemonic: 'ADC HL,BC', length: 2, tStates: 15, advance: 2, changes: HL_F, accesses: 2, io: 'none' },
  { opcode: 0x4B, mnemonic: 'LD BC,(nn)', length: 4, tStates: 20, advance: 4, changes: ['B', 'C'], accesses: 6, io: 'none' },
  { opcode: 0x4D, mnemonic: 'RETI', length: 2, tStates: 14, advance: 'return', changes: ['SP'], accesses: 4, io: 'none' },
  // LD R,A: R は、PC と並んで、どの命令でも変わる扱いにしている
  { opcode: 0x4F, mnemonic: 'LD R,A', length: 2, tStates: 9, advance: 2, changes: [], accesses: 2, io: 'none' },
  // ED 50–57
  { opcode: 0x50, mnemonic: 'IN D,(C)', length: 2, tStates: 12, advance: 2, changes: ['D', 'F'], accesses: 3, io: 'in' },
  { opcode: 0x51, mnemonic: 'OUT (C),D', length: 2, tStates: 12, advance: 2, changes: [], accesses: 3, io: 'out' },
  { opcode: 0x52, mnemonic: 'SBC HL,DE', length: 2, tStates: 15, advance: 2, changes: HL_F, accesses: 2, io: 'none' },
  { opcode: 0x53, mnemonic: 'LD (nn),DE', length: 4, tStates: 20, advance: 4, changes: [], accesses: 6, io: 'none' },
  { opcode: 0x56, mnemonic: 'IM 1', length: 2, tStates: 8, advance: 2, changes: ['IM'], accesses: 2, io: 'none' },
  { opcode: 0x57, mnemonic: 'LD A,I', length: 2, tStates: 9, advance: 2, changes: ['A', 'F'], accesses: 2, io: 'none' },
  // ED 58–5F
  { opcode: 0x58, mnemonic: 'IN E,(C)', length: 2, tStates: 12, advance: 2, changes: ['E', 'F'], accesses: 3, io: 'in' },
  { opcode: 0x59, mnemonic: 'OUT (C),E', length: 2, tStates: 12, advance: 2, changes: [], accesses: 3, io: 'out' },
  { opcode: 0x5A, mnemonic: 'ADC HL,DE', length: 2, tStates: 15, advance: 2, changes: HL_F, accesses: 2, io: 'none' },
  { opcode: 0x5B, mnemonic: 'LD DE,(nn)', length: 4, tStates: 20, advance: 4, changes: ['D', 'E'], accesses: 6, io: 'none' },
  { opcode: 0x5E, mnemonic: 'IM 2', length: 2, tStates: 8, advance: 2, changes: ['IM'], accesses: 2, io: 'none' },
  { opcode: 0x5F, mnemonic: 'LD A,R', length: 2, tStates: 9, advance: 2, changes: ['A', 'F'], accesses: 2, io: 'none' },
  // ED 60–67
  { opcode: 0x60, mnemonic: 'IN H,(C)', length: 2, tStates: 12, advance: 2, changes: ['H', 'F'], accesses: 3, io: 'in' },
  { opcode: 0x61, mnemonic: 'OUT (C),H', length: 2, tStates: 12, advance: 2, changes: [], accesses: 3, io: 'out' },
  { opcode: 0x62, mnemonic: 'SBC HL,HL', length: 2, tStates: 15, advance: 2, changes: HL_F, accesses: 2, io: 'none' },
  { opcode: 0x63, mnemonic: 'LD (nn),HL', length: 4, tStates: 20, advance: 4, changes: [], accesses: 6, io: 'none' },
  { opcode: 0x67, mnemonic: 'RRD', length: 2, tStates: 18, advance: 2, changes: ['A', 'F'], accesses: 4, io: 'none' },
  // ED 68–6F
  { opcode: 0x68, mnemonic: 'IN L,(C)', length: 2, tStates: 12, advance: 2, changes: ['L', 'F'], accesses: 3, io: 'in' },
  { opcode: 0x69, mnemonic: 'OUT (C),L', length: 2, tStates: 12, advance: 2, changes: [], accesses: 3, io: 'out' },
  { opcode: 0x6A, mnemonic: 'ADC HL,HL', length: 2, tStates: 15, advance: 2, changes: HL_F, accesses: 2, io: 'none' },
  { opcode: 0x6B, mnemonic: 'LD HL,(nn)', length: 4, tStates: 20, advance: 4, changes: ['H', 'L'], accesses: 6, io: 'none' },
  { opcode: 0x6F, mnemonic: 'RLD', length: 2, tStates: 18, advance: 2, changes: ['A', 'F'], accesses: 4, io: 'none' },
  // ED 70–77（ED 70 / ED 71 は、マニュアルに無い命令なので入れない）
  { opcode: 0x72, mnemonic: 'SBC HL,SP', length: 2, tStates: 15, advance: 2, changes: HL_F, accesses: 2, io: 'none' },
  { opcode: 0x73, mnemonic: 'LD (nn),SP', length: 4, tStates: 20, advance: 4, changes: [], accesses: 6, io: 'none' },
  // ED 78–7F
  { opcode: 0x78, mnemonic: 'IN A,(C)', length: 2, tStates: 12, advance: 2, changes: ['A', 'F'], accesses: 3, io: 'in' },
  { opcode: 0x79, mnemonic: 'OUT (C),A', length: 2, tStates: 12, advance: 2, changes: [], accesses: 3, io: 'out' },
  { opcode: 0x7A, mnemonic: 'ADC HL,SP', length: 2, tStates: 15, advance: 2, changes: HL_F, accesses: 2, io: 'none' },
  { opcode: 0x7B, mnemonic: 'LD SP,(nn)', length: 4, tStates: 20, advance: 4, changes: ['SP'], accesses: 6, io: 'none' },
  // ED A0–A3
  { opcode: 0xA0, mnemonic: 'LDI', length: 2, tStates: 16, advance: 2, changes: TRANSFER, accesses: 4, io: 'none' },
  { opcode: 0xA1, mnemonic: 'CPI', length: 2, tStates: 16, advance: 2, changes: COMPARE, accesses: 3, io: 'none' },
  { opcode: 0xA2, mnemonic: 'INI', length: 2, tStates: 16, advance: 2, changes: BLOCK_IO, accesses: 4, io: 'in' },
  { opcode: 0xA3, mnemonic: 'OUTI', length: 2, tStates: 16, advance: 2, changes: BLOCK_IO, accesses: 4, io: 'out' },
  // ED A8–AB
  { opcode: 0xA8, mnemonic: 'LDD', length: 2, tStates: 16, advance: 2, changes: TRANSFER, accesses: 4, io: 'none' },
  { opcode: 0xA9, mnemonic: 'CPD', length: 2, tStates: 16, advance: 2, changes: COMPARE, accesses: 3, io: 'none' },
  { opcode: 0xAA, mnemonic: 'IND', length: 2, tStates: 16, advance: 2, changes: BLOCK_IO, accesses: 4, io: 'in' },
  { opcode: 0xAB, mnemonic: 'OUTD', length: 2, tStates: 16, advance: 2, changes: BLOCK_IO, accesses: 4, io: 'out' },
  // ED B0–B3
  { opcode: 0xB0, mnemonic: 'LDIR', length: 2, tStates: 21, advance: 0, changes: TRANSFER, accesses: 4, io: 'none' },
  { opcode: 0xB1, mnemonic: 'CPIR', length: 2, tStates: 21, advance: 0, changes: COMPARE, accesses: 3, io: 'none' },
  { opcode: 0xB2, mnemonic: 'INIR', length: 2, tStates: 21, advance: 0, changes: BLOCK_IO, accesses: 4, io: 'in' },
  { opcode: 0xB3, mnemonic: 'OTIR', length: 2, tStates: 21, advance: 0, changes: BLOCK_IO, accesses: 4, io: 'out' },
  // ED B8–BB
  { opcode: 0xB8, mnemonic: 'LDDR', length: 2, tStates: 21, advance: 0, changes: TRANSFER, accesses: 4, io: 'none' },
  { opcode: 0xB9, mnemonic: 'CPDR', length: 2, tStates: 21, advance: 0, changes: COMPARE, accesses: 3, io: 'none' },
  { opcode: 0xBA, mnemonic: 'INDR', length: 2, tStates: 21, advance: 0, changes: BLOCK_IO, accesses: 4, io: 'in' },
  { opcode: 0xBB, mnemonic: 'OTDR', length: 2, tStates: 21, advance: 0, changes: BLOCK_IO, accesses: 4, io: 'out' },
];

/** 割り込みまわりの 9 個: `RETN` `IM 0` `LD I,A` `RETI` `LD R,A` `IM 1` `LD A,I` `IM 2` `LD A,R`。 */
const INTERRUPT_RELATED = [0x45, 0x46, 0x47, 0x4D, 0x4F, 0x56, 0x57, 0x5E, 0x5F];

/** マニュアルに無い命令（`IN F,(C)` と `OUT (C),0`）。入れない。 */
const UNDOCUMENTED = [0x70, 0x71];

/**
 * マニュアルに無い写し（実機では、`NEG`・`RETN`・`IM n` と同じ動きをする場所）。入れない。
 * `ED 4C`〜`7C`（`NEG`）、`ED 55`〜`7D`（`RETN`）、`ED 4E`・`66`・`6E`・`76`・`7E`（`IM n`）。
 */
const UNDOCUMENTED_COPIES = [
  ...[0x4C, 0x54, 0x5C, 0x64, 0x6C, 0x74, 0x7C],
  ...[0x55, 0x5D, 0x65, 0x6D, 0x75, 0x7D],
  ...[0x4E, 0x66, 0x6E, 0x76, 0x7E],
];

const ED = 0xED;
const BY_OPCODE = new Map(EXPECTED.map((entry) => [entry.opcode, entry]));

function hex(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

/** `ED opcode` と、即値のつもりの 2 バイト（`nn` = 0x9000）を置いたマシン。 */
function machineFor(opcode: number, state: Parameters<typeof createTestMachine>[0] = {}) {
  return createTestMachine({ program: [ED, opcode, 0x00, 0x90], state: { ...DISTINCT_STATE }, ...state });
}

describe('期待値の表そのものの確認', () => {
  it('58 個あり、オペコードの順に並び、重複が無い', () => {
    expect(EXPECTED).toHaveLength(58);
    const opcodes = EXPECTED.map(({ opcode }) => opcode);
    expect(opcodes).toEqual([...new Set(opcodes)].sort((a, b) => a - b));
  });

  it('同じニーモニックが 2 つのオペコードに割り当たっていない', () => {
    expect(new Set(EXPECTED.map(({ mnemonic }) => mnemonic)).size).toBe(58);
  });

  it('マニュアルに無い命令と、写しの場所は、表に入れていない', () => {
    for (const opcode of [...UNDOCUMENTED, ...UNDOCUMENTED_COPIES]) {
      expect(BY_OPCODE.has(opcode), hex(opcode)).toBe(false);
    }
    expect(new Set(UNDOCUMENTED_COPIES).size).toBe(18);
  });

  it('割り込みまわりの 9 個は、表に入っている', () => {
    expect(INTERRUPT_RELATED.map((opcode) => BY_OPCODE.get(opcode)?.mnemonic)).toEqual([
      'RETN',
      'IM 0',
      'LD I,A',
      'RETI',
      'LD R,A',
      'IM 1',
      'LD A,I',
      'IM 2',
      'LD A,R',
    ]);
  });

  it('長さが 4 なのは、nn を持つ命令だけ', () => {
    for (const { mnemonic, length } of EXPECTED) {
      expect(length, mnemonic).toBe(mnemonic.includes('nn') ? 4 : 2);
    }
  });
});

describe('ED の表の網羅', () => {
  const table = createEdOpcodeTable();

  it('256 オペコードすべてが、期待どおり（命令、または命令なし）になっている', () => {
    const mismatches: string[] = [];
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      const actual = table.lookup(opcode)?.mnemonic ?? null;
      const expected = BY_OPCODE.get(opcode)?.mnemonic ?? null;
      if (actual !== expected) {
        mismatches.push(`ED ${hex(opcode)}: expected ${String(expected)}, got ${String(actual)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('登録済みの命令は、ちょうど 58 個', () => {
    expect(table.defined()).toHaveLength(58);
  });

  it('グループごとの数: 入出力 14 / 16bit 演算 8 / 16bit 転送 8 / NEG 1 / 桁のローテート 2 / ブロック 16 / 割り込みまわり 9', () => {
    const count = (pattern: RegExp): number =>
      table.defined().filter((definition) => pattern.test(definition.mnemonic)).length;

    expect(count(/^(IN [A-Z],\(C\)|OUT \(C\),[A-Z])$/)).toBe(14);
    expect(count(/^(ADC|SBC) HL,/)).toBe(8);
    expect(count(/^LD (\(nn\),(BC|DE|HL|SP)|(BC|DE|HL|SP),\(nn\))$/)).toBe(8);
    expect(count(/^NEG$/)).toBe(1);
    expect(count(/^(RLD|RRD)$/)).toBe(2);
    expect(count(/^(LD[ID]R?|CP[ID]R?|IN[ID]R?|OUT[ID]|OT[ID]R)$/)).toBe(16);
    expect(count(/^(IM [012]|RET[IN]|LD [IR],A|LD A,[IR])$/)).toBe(9);
  });

  it('CPU が既定で使う表の組にも、同じ 58 個が入っている', () => {
    expect(INSTRUCTION_SET.ed.defined().map(({ opcode, mnemonic }) => [opcode, mnemonic])).toEqual(
      EXPECTED.map(({ opcode, mnemonic }) => [opcode, mnemonic]),
    );
  });

  it('プレフィックスなしの表と重なるニーモニックは、HL の長い形（ED 63 / ED 6B）の 2 つだけ', () => {
    const main = new Set(INSTRUCTION_SET.main.defined().map(({ mnemonic }) => mnemonic));
    expect(EXPECTED.filter(({ mnemonic }) => main.has(mnemonic)).map(({ opcode }) => opcode)).toEqual([0x63, 0x6B]);
    expect(INSTRUCTION_SET.main.lookup(0x22)?.mnemonic).toBe('LD (nn),HL');
    expect(INSTRUCTION_SET.main.lookup(0x2A)?.mnemonic).toBe('LD HL,(nn)');
  });
});

describe('ED の命令が無い場所', () => {
  it('表に無い 198 個は、どれも「未実装」で止まり、何も変えない', () => {
    const problems: string[] = [];
    let count = 0;
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      if (BY_OPCODE.has(opcode)) {
        continue;
      }
      count += 1;
      const machine = machineFor(opcode, { origin: 0x0100 });
      const before = machine.state();
      const result = machine.step();

      if (result.status !== 'unimplemented' || result.bytes.join() !== [ED, opcode].join()) {
        problems.push(`ED ${hex(opcode)}: status=${result.status} bytes=${result.bytes.join()}`);
      }
      if (JSON.stringify(machine.state()) !== JSON.stringify(before) || result.tStates !== 0) {
        problems.push(`ED ${hex(opcode)}: state changed`);
      }
    }
    expect(count).toBe(198);
    expect(problems).toEqual([]);
  });

  it.each([
    ['マニュアルに無い ED 70 / ED 71', UNDOCUMENTED],
    ['マニュアルに無い写し（NEG・RETN・IM n と同じ動きをする場所）の 18 個', UNDOCUMENTED_COPIES],
  ])('%s は、未実装', (_, opcodes) => {
    for (const opcode of opcodes) {
      expect(machineFor(opcode).step().status, hex(opcode)).toBe('unimplemented');
    }
  });
});

describe('ED の 58 命令を 1 つずつ実行する', () => {
  it('すべて executed になり、長さどおりのバイトを読む。PC は、くり返す形の続ける回だけ進まない（RETN / RETI は、積んであった番地へ）', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, length, advance } of EXPECTED) {
      const machine = machineFor(opcode, { origin: 0x0100 });
      // スタックの一番上（SP = 0xF000）に、戻り先 0x4321 を置く
      machine.memory.load(0xF000, [0x21, 0x43]);
      const result = machine.step();

      if (result.status !== 'executed') {
        problems.push(`${mnemonic}: status=${result.status}`);
      }
      if (result.bytes.join() !== [ED, opcode, 0x00, 0x90].slice(0, length).join()) {
        problems.push(`${mnemonic}: bytes=${result.bytes.join()}`);
      }
      const expectedPc = advance === 'return' ? 0x4321 : 0x0100 + advance;
      if (result.pc !== 0x0100 || machine.state().PC !== expectedPc) {
        problems.push(`${mnemonic}: pc=${result.pc} -> ${machine.state().PC}`);
      }
      const fetches = result.memoryReads.filter(({ kind }) => kind === 'fetch').length;
      if (fetches !== length) {
        problems.push(`${mnemonic}: fetches=${fetches}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('T ステートは、表のとおり', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, tStates } of EXPECTED) {
      const result = machineFor(opcode).step();
      if (result.tStates !== tStates) {
        problems.push(`${mnemonic}: tStates=${result.tStates}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('くり返す形の最後の回は、16 T で、PC が 2 進む', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, changes } of EXPECTED.filter(({ advance }) => advance === 0)) {
      // カウンタが「あと 1 回」: 入出力は B = 1、転送と比較は BC = 1
      const counter = changes === BLOCK_IO ? { B: 0x01, C: 0x00 } : { B: 0x00, C: 0x01 };
      const machine = machineFor(opcode, { state: { ...DISTINCT_STATE, ...counter } });
      const result = machine.step();
      if (result.tStates !== 16 || machine.state().PC !== 0x0002) {
        problems.push(`${mnemonic}: tStates=${result.tStates} PC=${machine.state().PC}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('R はちょうど 2 進む（オペコードの取り出しが 2 回）。bit7 は変えず、下位 7 ビットで回る。LD R,A だけは、A の値になる', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic } of EXPECTED) {
      if (mnemonic === 'LD R,A') {
        const machine = machineFor(opcode, { state: { ...DISTINCT_STATE, R: 0x7F } });
        machine.step();
        expect(machine.state().R).toBe(DISTINCT_STATE.A);
        continue;
      }
      for (const [before, after] of [
        [0x20, 0x22],
        [0x7E, 0x00],
        [0x7F, 0x01],
        [0xFF, 0x81],
      ] as const) {
        const machine = machineFor(opcode, { state: { ...DISTINCT_STATE, R: before } });
        machine.step();
        if (machine.state().R !== after) {
          problems.push(`${mnemonic}: R ${before} -> ${machine.state().R}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('変わる状態は、PC・R と、表に書いたものだけ', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, changes } of EXPECTED) {
      const allowed = new Set(['PC', 'R', ...changes]);
      for (const state of [
        { ...DISTINCT_STATE },
        { ...DISTINCT_STATE, A: 0x00, B: 0x00, C: 0x00, D: 0x00, E: 0x00, H: 0x90, L: 0x00, F: 0xFF },
        { ...DISTINCT_STATE, A: 0xFF, B: 0xFF, C: 0xFF, D: 0xFF, E: 0xFF, H: 0x90, L: 0xFF, F: 0x00 },
      ]) {
        const machine = machineFor(opcode, { state });
        machine.memory.load(0x9000, [0x12, 0x34]);
        machine.ioDevice.setInput(state.C ?? 0, 0x5A);
        const result = machine.step();
        const unexpected = result.stateChanges.map(({ key }) => key).filter((key) => !allowed.has(key));
        if (unexpected.length > 0) {
          problems.push(`${mnemonic}: ${unexpected.join()}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('表に書いた状態は、実際に変わることがある（書きすぎていない）', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, changes } of EXPECTED) {
      const seen = new Set<string>();
      for (const state of [
        { ...DISTINCT_STATE },
        { ...DISTINCT_STATE, A: 0x01, F: 0xFF },
        { ...DISTINCT_STATE, H: 0x90, L: 0xFF, D: 0xA0, E: 0xFF, B: 0x01, C: 0x00, F: 0xFF },
        { ...DISTINCT_STATE, H: 0x90, L: 0x00, D: 0xA0, E: 0x00, B: 0x01, C: 0x00, F: 0x00 },
        // 割り込みまわり: IM が 0 でない、IFF1 と IFF2 が食い違っている
        { ...DISTINCT_STATE, IM: 2 as const, IFF1: false, IFF2: true },
      ]) {
        const machine = machineFor(opcode, { state });
        machine.memory.load(0x9000, [0x12, 0x34]);
        machine.ioDevice.setInput(state.C ?? 0, 0x5A);
        for (const { key } of machine.step().stateChanges) {
          seen.add(key);
        }
      }
      const never = changes.filter((key) => !seen.has(key));
      if (never.length > 0) {
        problems.push(`${mnemonic}: ${never.join()}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('I/O を使うのは、IN / OUT と、入出力のブロック命令だけ。回数は 1 回', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, io } of EXPECTED) {
      const machine = machineFor(opcode);
      const result = machine.step();
      const expectedReads = io === 'in' ? 1 : 0;
      const expectedWrites = io === 'out' ? 1 : 0;
      if (
        machine.ioDevice.reads.length !== expectedReads ||
        machine.ioDevice.writes.length !== expectedWrites ||
        result.ioEvents.length !== expectedReads + expectedWrites
      ) {
        problems.push(`${mnemonic}: reads=${machine.ioDevice.reads.length} writes=${machine.ioDevice.writes.length}`);
      }
      // ポート番号は C（DISTINCT_STATE では 0xC0）
      if (result.ioEvents.some(({ port }) => port !== 0xC0)) {
        problems.push(`${mnemonic}: port=${result.ioEvents.map(({ port }) => port).join()}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('状態のどのフィールドも、幅からはみ出さない（マスク漏れが無い）', () => {
    const extremes = [
      { A: 0xFF, F: 0xFF, B: 0xFF, C: 0xFF, D: 0xFF, E: 0xFF, H: 0xFF, L: 0xFF, SP: 0xFFFF },
      { A: 0x00, F: 0x00, B: 0x00, C: 0x00, D: 0x00, E: 0x00, H: 0x00, L: 0x00, SP: 0x0000 },
    ];
    const problems: string[] = [];
    for (const { opcode, mnemonic, length, advance } of EXPECTED) {
      for (const state of extremes) {
        // 0xFFFD–0xFFFF は、命令の途中でアドレスが回り込む
        for (const origin of [0x0000, 0x8000, 0xFFFD, 0xFFFE, 0xFFFF]) {
          for (const operand of [[0x00, 0x00], [0xFF, 0xFF]]) {
            const machine = createTestMachine({ origin, state: { ...state, R: 0x7F } });
            for (const [offset, byte] of [ED, opcode, ...operand].entries()) {
              machine.memory.load((origin + offset) & 0xFFFF, [byte]);
            }
            const result = machine.step();

            // くり返す形は、一致や回数によって、進む回と進まない回がある
            const allowedPc = [(origin + length) & 0xFFFF, ...(advance === 0 ? [origin] : [])];
            // RETN / RETI の飛び先は、スタックの中身で決まる（幅だけを、下で確かめる）
            const pcIsAllowed = advance === 'return' || allowedPc.includes(machine.state().PC);
            if (result.status !== 'executed' || !pcIsAllowed) {
              problems.push(`${mnemonic} (origin=${hex(origin)}): ${result.status} PC=${machine.state().PC}`);
            }
            for (const [key, value] of Object.entries(machine.state())) {
              if (typeof value !== 'number') {
                continue;
              }
              const max = ['IX', 'IY', 'SP', 'PC'].includes(key) ? 0xFFFF : 0xFF;
              if (!Number.isInteger(value) || value < 0 || value > max) {
                problems.push(`${mnemonic} (origin=${hex(origin)}): ${key}=${value}`);
              }
            }
            for (const access of [...result.memoryReads, ...result.memoryWrites]) {
              if (!Number.isInteger(access.address) || access.address < 0 || access.address > 0xFFFF) {
                problems.push(`${mnemonic} (origin=${hex(origin)}): address=${access.address}`);
              }
            }
            for (const write of result.memoryWrites) {
              if (!Number.isInteger(write.newValue) || write.newValue < 0 || write.newValue > 0xFF) {
                problems.push(`${mnemonic} (origin=${hex(origin)}): write=${write.newValue}`);
              }
            }
            for (const event of result.ioEvents) {
              if (event.port < 0 || event.port > 0xFF || event.value < 0 || event.value > 0xFF) {
                problems.push(`${mnemonic} (origin=${hex(origin)}): io=${event.port},${event.value}`);
              }
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('ED の 1 命令のメモリ・I/O アクセスの数', () => {
  function accessCounts(): { mnemonic: string; count: number; expected: number }[] {
    return EXPECTED.map(({ opcode, mnemonic, accesses }) => {
      const result = machineFor(opcode).step();
      return {
        mnemonic,
        count: result.memoryReads.length + result.memoryWrites.length + result.ioEvents.length,
        expected: accesses,
      };
    });
  }

  it('どの命令も、記録の上限（8 回）に収まる', () => {
    expect(accessCounts().filter(({ count }) => count > MAX_STEP_ACCESSES)).toEqual([]);
  });

  it('回数は、表のとおり（いちばん多いのは、16bit の転送の 6 回）', () => {
    expect(accessCounts().filter(({ count, expected }) => count !== expected)).toEqual([]);
    expect(Math.max(...accessCounts().map(({ count }) => count))).toBe(6);
  });
});
