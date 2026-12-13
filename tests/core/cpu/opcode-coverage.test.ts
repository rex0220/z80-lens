import { describe, expect, it } from 'vitest';
import { createMainOpcodeTable } from '../../../src/core/cpu/instructions/index';
import { DISTINCT_STATE } from '../../helpers/instruction';
import { createTestMachine } from '../../helpers/machine';

// ---------------------------------------------------------------------------
// プレフィックスなしの 256 オペコードの一覧（Z80 のオペコード表を書き写したもの）
//
// 実装と同じ式で作ると誤りを見逃すので、規則的でない 0x00–0x3F と 0xC0–0xFF は
// 1 つずつ手で書く。null は Phase 1 では実装しないオペコード。
// ---------------------------------------------------------------------------

type Row = readonly (string | null)[];

const ROW_00: Row = [
  'NOP', 'LD BC,nn', 'LD (BC),A', 'INC BC', 'INC B', 'DEC B', 'LD B,n', null,
  null, 'ADD HL,BC', 'LD A,(BC)', 'DEC BC', 'INC C', 'DEC C', 'LD C,n', null,
];
const ROW_10: Row = [
  null, 'LD DE,nn', 'LD (DE),A', 'INC DE', 'INC D', 'DEC D', 'LD D,n', null,
  'JR e', 'ADD HL,DE', 'LD A,(DE)', 'DEC DE', 'INC E', 'DEC E', 'LD E,n', null,
];
const ROW_20: Row = [
  'JR NZ,e', 'LD HL,nn', 'LD (nn),HL', 'INC HL', 'INC H', 'DEC H', 'LD H,n', null,
  'JR Z,e', 'ADD HL,HL', 'LD HL,(nn)', 'DEC HL', 'INC L', 'DEC L', 'LD L,n', null,
];
const ROW_30: Row = [
  'JR NC,e', 'LD SP,nn', 'LD (nn),A', 'INC SP', 'INC (HL)', 'DEC (HL)', 'LD (HL),n', null,
  'JR C,e', 'ADD HL,SP', 'LD A,(nn)', 'DEC SP', 'INC A', 'DEC A', 'LD A,n', null,
];
const ROW_C0: Row = [
  'RET NZ', 'POP BC', 'JP NZ,nn', 'JP nn', 'CALL NZ,nn', 'PUSH BC', 'ADD A,n', null,
  'RET Z', 'RET', 'JP Z,nn', null, 'CALL Z,nn', 'CALL nn', 'ADC A,n', null,
];
const ROW_D0: Row = [
  'RET NC', 'POP DE', 'JP NC,nn', 'OUT (n),A', 'CALL NC,nn', 'PUSH DE', 'SUB n', null,
  'RET C', null, 'JP C,nn', 'IN A,(n)', 'CALL C,nn', null, 'SBC A,n', null,
];
const ROW_E0: Row = [
  'RET PO', 'POP HL', 'JP PO,nn', null, 'CALL PO,nn', 'PUSH HL', 'AND n', null,
  'RET PE', 'JP (HL)', 'JP PE,nn', null, 'CALL PE,nn', null, 'XOR n', null,
];
const ROW_F0: Row = [
  'RET P', 'POP AF', 'JP P,nn', null, 'CALL P,nn', 'PUSH AF', 'OR n', null,
  'RET M', 'LD SP,HL', 'JP M,nn', null, 'CALL M,nn', null, 'CP n', null,
];

/** 0x40–0x7F: `LD 行,列`。ただし 0x76 は HALT。 */
const OPERANDS = ['B', 'C', 'D', 'E', 'H', 'L', '(HL)', 'A'] as const;
const ROWS_40_TO_7F: Row = OPERANDS.flatMap((destination) =>
  OPERANDS.map((source) =>
    destination === '(HL)' && source === '(HL)' ? 'HALT' : `LD ${destination},${source}`,
  ),
);

/** 0x80–0xBF: `演算 列`。 */
const OPERATIONS = ['ADD A,', 'ADC A,', 'SUB ', 'SBC A,', 'AND ', 'XOR ', 'OR ', 'CP '] as const;
const ROWS_80_TO_BF: Row = OPERATIONS.flatMap((operation) =>
  OPERANDS.map((operand) => `${operation}${operand}`),
);

const EXPECTED: Row = [
  ...ROW_00,
  ...ROW_10,
  ...ROW_20,
  ...ROW_30,
  ...ROWS_40_TO_7F,
  ...ROWS_80_TO_BF,
  ...ROW_C0,
  ...ROW_D0,
  ...ROW_E0,
  ...ROW_F0,
];

/** Phase 1 では実装しない 27 オペコードと、実装する Phase（requirements.md の 6 節）。 */
const DEFERRED: readonly { opcode: number; mnemonic: string; phase: 2 | 4 }[] = [
  { opcode: 0x10, mnemonic: 'DJNZ e', phase: 2 },
  { opcode: 0xC7, mnemonic: 'RST 00H', phase: 2 },
  { opcode: 0xCF, mnemonic: 'RST 08H', phase: 2 },
  { opcode: 0xD7, mnemonic: 'RST 10H', phase: 2 },
  { opcode: 0xDF, mnemonic: 'RST 18H', phase: 2 },
  { opcode: 0xE7, mnemonic: 'RST 20H', phase: 2 },
  { opcode: 0xEF, mnemonic: 'RST 28H', phase: 2 },
  { opcode: 0xF7, mnemonic: 'RST 30H', phase: 2 },
  { opcode: 0xFF, mnemonic: 'RST 38H', phase: 2 },
  { opcode: 0x08, mnemonic: "EX AF,AF'", phase: 2 },
  { opcode: 0xD9, mnemonic: 'EXX', phase: 2 },
  { opcode: 0xEB, mnemonic: 'EX DE,HL', phase: 2 },
  { opcode: 0xE3, mnemonic: 'EX (SP),HL', phase: 2 },
  { opcode: 0x2F, mnemonic: 'CPL', phase: 2 },
  { opcode: 0x37, mnemonic: 'SCF', phase: 2 },
  { opcode: 0x3F, mnemonic: 'CCF', phase: 2 },
  { opcode: 0x07, mnemonic: 'RLCA', phase: 4 },
  { opcode: 0x0F, mnemonic: 'RRCA', phase: 4 },
  { opcode: 0x17, mnemonic: 'RLA', phase: 4 },
  { opcode: 0x1F, mnemonic: 'RRA', phase: 4 },
  { opcode: 0x27, mnemonic: 'DAA', phase: 4 },
  { opcode: 0xF3, mnemonic: 'DI', phase: 4 },
  { opcode: 0xFB, mnemonic: 'EI', phase: 4 },
  { opcode: 0xCB, mnemonic: 'プレフィックス CB', phase: 4 },
  { opcode: 0xDD, mnemonic: 'プレフィックス DD', phase: 4 },
  { opcode: 0xED, mnemonic: 'プレフィックス ED', phase: 4 },
  { opcode: 0xFD, mnemonic: 'プレフィックス FD', phase: 4 },
];

function hex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(2, '0')}`;
}

/** ニーモニックの即値の記号から、命令の長さ（バイト数）を求める。 */
function lengthOf(mnemonic: string): number {
  if (/\bnn\b/.test(mnemonic)) {
    return 3;
  }
  if (/\b[ne]\b/.test(mnemonic)) {
    return 2;
  }
  return 1;
}

// ---------------------------------------------------------------------------

describe('期待値の表そのものの確認', () => {
  it('256 個ある', () => {
    expect(EXPECTED).toHaveLength(256);
  });

  it('実装する命令は 229 個、実装しないオペコードは 27 個', () => {
    expect(EXPECTED.filter((mnemonic) => mnemonic !== null)).toHaveLength(229);
    expect(EXPECTED.filter((mnemonic) => mnemonic === null)).toHaveLength(27);
  });

  it('実装しないオペコードの一覧（27 個）と、表の null の位置が一致する', () => {
    expect(DEFERRED).toHaveLength(27);
    const nullOpcodes = EXPECTED.flatMap((mnemonic, opcode) => (mnemonic === null ? [opcode] : []));
    expect(DEFERRED.map((entry) => entry.opcode).sort((a, b) => a - b)).toEqual(nullOpcodes);
  });

  it('Phase 2 冒頭に回すのは 16 個、Phase 4 に回すのは 11 個', () => {
    expect(DEFERRED.filter((entry) => entry.phase === 2)).toHaveLength(16);
    expect(DEFERRED.filter((entry) => entry.phase === 4)).toHaveLength(11);
  });

  it('同じニーモニックが 2 つのオペコードに割り当たっていない', () => {
    const mnemonics = EXPECTED.filter((mnemonic) => mnemonic !== null);
    expect(new Set(mnemonics).size).toBe(mnemonics.length);
  });
});

describe('オペコード表の網羅', () => {
  const table = createMainOpcodeTable();

  it('256 オペコードすべてが、期待どおりの命令（または未実装）になっている', () => {
    const mismatches: string[] = [];
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      const expected = EXPECTED[opcode] ?? null;
      const actual = table.lookup(opcode)?.mnemonic ?? null;
      if (actual !== expected) {
        mismatches.push(`${hex(opcode)}: expected ${String(expected)}, got ${String(actual)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('登録済みの命令は、ちょうど 229 個', () => {
    expect(table.defined()).toHaveLength(229);
  });

  it('グループごとの数: 8bit 転送 77 / 16bit 転送とスタック 15 / 算術・論理 100 / 分岐 33 / I/O 2 / 制御 2', () => {
    const count = (pattern: RegExp): number =>
      table.defined().filter((definition) => pattern.test(definition.mnemonic)).length;

    const load16 = /^LD (BC|DE|HL|SP),nn$|^LD HL,\(nn\)$|^LD \(nn\),HL$|^LD SP,HL$/;
    expect(count(/^LD /) - count(load16)).toBe(77);
    expect(count(load16) + count(/^(PUSH|POP) /)).toBe(15);
    expect(count(/^(ADD|ADC|SUB|SBC|AND|XOR|OR|CP|INC|DEC) /)).toBe(100);
    expect(count(/^(JP|JR|CALL|RET)\b/)).toBe(33);
    expect(count(/^(IN|OUT) /)).toBe(2);
    expect(count(/^(NOP|HALT)$/)).toBe(2);
    expect(77 + 15 + 100 + 33 + 2 + 2).toBe(229);
  });
});

describe('実装済みの 229 命令を 1 つずつ実行する', () => {
  const table = createMainOpcodeTable();

  it('すべて executed になり、ニーモニックの即値の記号どおりの長さだけバイトを読む', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic } of table.defined()) {
      const machine = createTestMachine({
        origin: 0x0100,
        program: [opcode, 0x10, 0x20],
        state: { ...DISTINCT_STATE },
      });
      const result = machine.step();

      if (result.status !== 'executed') {
        problems.push(`${mnemonic}: status=${result.status}`);
      }
      if (result.bytes.length !== lengthOf(mnemonic)) {
        problems.push(`${mnemonic}: read ${result.bytes.length} bytes`);
      }
      if (result.pc !== 0x0100) {
        problems.push(`${mnemonic}: pc=${result.pc}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('T ステートは 4〜17 の整数で、R はちょうど 1 進む', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic } of table.defined()) {
      const machine = createTestMachine({
        origin: 0x0100,
        program: [opcode, 0x10, 0x20],
        state: { ...DISTINCT_STATE },
      });
      const before = machine.state();
      const result = machine.step();
      const after = machine.state();

      if (!Number.isInteger(result.tStates) || result.tStates < 4 || result.tStates > 17) {
        problems.push(`${mnemonic}: tStates=${result.tStates}`);
      }
      if (after.R !== before.R + 1) {
        problems.push(`${mnemonic}: R ${before.R} -> ${after.R}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('状態のどのフィールドも、幅からはみ出さない（マスク漏れが無い）', () => {
    // 境界をまたぎやすい値: 全レジスタ 0xFF / 0xFFFF と、全レジスタ 0x00 / 0x0000
    const extremes = [
      { A: 0xFF, F: 0xFF, B: 0xFF, C: 0xFF, D: 0xFF, E: 0xFF, H: 0xFF, L: 0xFF, SP: 0xFFFF },
      { A: 0x00, F: 0x00, B: 0x00, C: 0x00, D: 0x00, E: 0x00, H: 0x00, L: 0x00, SP: 0x0000 },
    ];
    const problems: string[] = [];
    for (const { opcode, mnemonic } of table.defined()) {
      for (const state of extremes) {
        for (const origin of [0x0000, 0xFFFD, 0xFFFF]) {
          const machine = createTestMachine({ origin, state: { ...state, R: 0x7F } });
          machine.memory.load(origin, [opcode]);
          // 即値は 0xFF（JR の変位なら -1、アドレスなら 0xFFFF）
          machine.memory.load((origin + 1) & 0xFFFF, [0xFF]);
          machine.memory.load((origin + 2) & 0xFFFF, [0xFF]);
          machine.step();

          for (const [key, value] of Object.entries(machine.state())) {
            if (typeof value !== 'number') {
              continue;
            }
            const max = ['IX', 'IY', 'SP', 'PC'].includes(key) ? 0xFFFF : 0xFF;
            if (!Number.isInteger(value) || value < 0 || value > max) {
              problems.push(`${mnemonic} (origin=${hex(origin)}): ${key}=${value}`);
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('実装しない 27 オペコード', () => {
  it.each(DEFERRED)(
    '$mnemonic（Phase $phase で実装）: unimplemented を返し、状態を一切変えない',
    ({ opcode }) => {
      const machine = createTestMachine({
        origin: 0x0100,
        program: [opcode, 0x10, 0x20],
        state: { ...DISTINCT_STATE },
      });
      const before = machine.state();
      const memoryBefore = [0x00FF, 0x0100, 0x0101, 0x0102, 0xEFFE, 0xEFFF, 0xF000].map((address) =>
        machine.memory.peek(address),
      );

      const result = machine.cpu.step();

      expect(result.status).toBe('unimplemented');
      expect(result.pc).toBe(0x0100);
      expect(result.bytes).toEqual([opcode]);
      expect(result.tStates).toBe(0);
      expect(result.stateChanges).toEqual([]);
      expect(result.memoryReads).toEqual([]);
      expect(result.memoryWrites).toEqual([]);
      expect(result.ioEvents).toEqual([]);
      // PC はフェッチ前の値のまま
      expect(machine.state()).toEqual(before);
      expect(
        [0x00FF, 0x0100, 0x0101, 0x0102, 0xEFFE, 0xEFFF, 0xF000].map((address) =>
          machine.memory.peek(address),
        ),
      ).toEqual(memoryBefore);
      expect(machine.ioDevice.reads).toEqual([]);
      expect(machine.ioDevice.writes).toEqual([]);
    },
  );
});
