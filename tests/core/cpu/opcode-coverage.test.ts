import { describe, expect, it } from 'vitest';
import { createMainOpcodeTable } from '../../../src/core/cpu/instructions/index';
import { MAX_STEP_ACCESSES } from '../../../src/core/cpu/step-trace';
import { DISTINCT_STATE } from '../../helpers/instruction';
import { createTestMachine } from '../../helpers/machine';

// ---------------------------------------------------------------------------
// プレフィックスなしの 256 オペコードの一覧（Z80 のオペコード表を書き写したもの）
//
// 実装と同じ式で作ると誤りを見逃すので、規則的でない 0x00–0x3F と 0xC0–0xFF は
// 1 つずつ手で書く。null はまだ実装していないオペコード（DI / EI と、プレフィックスの 4 つ）。
// ---------------------------------------------------------------------------

type Row = readonly (string | null)[];

const ROW_00: Row = [
  'NOP', 'LD BC,nn', 'LD (BC),A', 'INC BC', 'INC B', 'DEC B', 'LD B,n', 'RLCA',
  "EX AF,AF'", 'ADD HL,BC', 'LD A,(BC)', 'DEC BC', 'INC C', 'DEC C', 'LD C,n', 'RRCA',
];
const ROW_10: Row = [
  'DJNZ e', 'LD DE,nn', 'LD (DE),A', 'INC DE', 'INC D', 'DEC D', 'LD D,n', 'RLA',
  'JR e', 'ADD HL,DE', 'LD A,(DE)', 'DEC DE', 'INC E', 'DEC E', 'LD E,n', 'RRA',
];
const ROW_20: Row = [
  'JR NZ,e', 'LD HL,nn', 'LD (nn),HL', 'INC HL', 'INC H', 'DEC H', 'LD H,n', 'DAA',
  'JR Z,e', 'ADD HL,HL', 'LD HL,(nn)', 'DEC HL', 'INC L', 'DEC L', 'LD L,n', 'CPL',
];
const ROW_30: Row = [
  'JR NC,e', 'LD SP,nn', 'LD (nn),A', 'INC SP', 'INC (HL)', 'DEC (HL)', 'LD (HL),n', 'SCF',
  'JR C,e', 'ADD HL,SP', 'LD A,(nn)', 'DEC SP', 'INC A', 'DEC A', 'LD A,n', 'CCF',
];
const ROW_C0: Row = [
  'RET NZ', 'POP BC', 'JP NZ,nn', 'JP nn', 'CALL NZ,nn', 'PUSH BC', 'ADD A,n', 'RST 0x00',
  'RET Z', 'RET', 'JP Z,nn', null, 'CALL Z,nn', 'CALL nn', 'ADC A,n', 'RST 0x08',
];
const ROW_D0: Row = [
  'RET NC', 'POP DE', 'JP NC,nn', 'OUT (n),A', 'CALL NC,nn', 'PUSH DE', 'SUB n', 'RST 0x10',
  'RET C', 'EXX', 'JP C,nn', 'IN A,(n)', 'CALL C,nn', null, 'SBC A,n', 'RST 0x18',
];
const ROW_E0: Row = [
  'RET PO', 'POP HL', 'JP PO,nn', 'EX (SP),HL', 'CALL PO,nn', 'PUSH HL', 'AND n', 'RST 0x20',
  'RET PE', 'JP (HL)', 'JP PE,nn', 'EX DE,HL', 'CALL PE,nn', null, 'XOR n', 'RST 0x28',
];
const ROW_F0: Row = [
  'RET P', 'POP AF', 'JP P,nn', null, 'CALL P,nn', 'PUSH AF', 'OR n', 'RST 0x30',
  'RET M', 'LD SP,HL', 'JP M,nn', null, 'CALL M,nn', null, 'CP n', 'RST 0x38',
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

/**
 * まだ実装していない 6 オペコード。Phase 4 の後のステップで実装する（DI / EI は割り込みのステップ）。
 * プレフィックスの 4 つは、プレフィックスなしの表には最後まで登録しない（その先の表へ進む入り口）。
 */
const DEFERRED: readonly { opcode: number; mnemonic: string; phase: 4 }[] = [
  { opcode: 0xF3, mnemonic: 'DI', phase: 4 },
  { opcode: 0xFB, mnemonic: 'EI', phase: 4 },
  { opcode: 0xCB, mnemonic: 'プレフィックス CB', phase: 4 },
  { opcode: 0xDD, mnemonic: 'プレフィックス DD', phase: 4 },
  { opcode: 0xED, mnemonic: 'プレフィックス ED', phase: 4 },
  { opcode: 0xFD, mnemonic: 'プレフィックス FD', phase: 4 },
];

/** Phase 4 のステップ 1 で足した 5 オペコード（それまでは未実装だった）。 */
const ADDED_IN_PHASE_4_STEP_1: readonly number[] = [0x07, 0x0F, 0x17, 0x1F, 0x27];

/** Phase 2 の冒頭で足した 16 オペコード（それまでは未実装だった）。 */
const ADDED_IN_PHASE_2: readonly number[] = [
  0x10, // DJNZ e
  0xC7, 0xCF, 0xD7, 0xDF, 0xE7, 0xEF, 0xF7, 0xFF, // RST p
  0x08, 0xD9, 0xEB, 0xE3, // EX AF,AF' / EXX / EX DE,HL / EX (SP),HL
  0x2F, 0x37, 0x3F, // CPL / SCF / CCF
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

  it('実装済みの命令は 250 個、まだ実装していないオペコードは 6 個', () => {
    expect(EXPECTED.filter((mnemonic) => mnemonic !== null)).toHaveLength(250);
    expect(EXPECTED.filter((mnemonic) => mnemonic === null)).toHaveLength(6);
  });

  it('まだ実装していないオペコードの一覧（6 個）と、表の null の位置が一致する', () => {
    expect(DEFERRED).toHaveLength(6);
    const nullOpcodes = EXPECTED.flatMap((mnemonic, opcode) => (mnemonic === null ? [opcode] : []));
    expect(DEFERRED.map((entry) => entry.opcode).sort((a, b) => a - b)).toEqual(nullOpcodes);
  });

  it('Phase 2 の冒頭で足した 16 個は、すべて実装済みの側に入っている', () => {
    expect(ADDED_IN_PHASE_2).toHaveLength(16);
    expect(new Set(ADDED_IN_PHASE_2).size).toBe(16);
    for (const opcode of ADDED_IN_PHASE_2) {
      expect(EXPECTED[opcode], hex(opcode)).not.toBeNull();
    }
  });

  it('Phase 4 のステップ 1 で足した 5 個（RLCA / RRCA / RLA / RRA / DAA）も、実装済みの側に入っている', () => {
    expect(ADDED_IN_PHASE_4_STEP_1.map((opcode) => EXPECTED[opcode])).toEqual([
      'RLCA',
      'RRCA',
      'RLA',
      'RRA',
      'DAA',
    ]);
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

  it('登録済みの命令は、ちょうど 250 個', () => {
    expect(table.defined()).toHaveLength(250);
  });

  it('グループごとの数: 8bit 転送 77 / 16bit 転送とスタック 15 / 算術・論理 100 / 分岐 42 / I/O 2 / 制御 2 / 交換 4 / A とフラグ 8', () => {
    const count = (pattern: RegExp): number =>
      table.defined().filter((definition) => pattern.test(definition.mnemonic)).length;

    const load16 = /^LD (BC|DE|HL|SP),nn$|^LD HL,\(nn\)$|^LD \(nn\),HL$|^LD SP,HL$/;
    expect(count(/^LD /) - count(load16)).toBe(77);
    expect(count(load16) + count(/^(PUSH|POP) /)).toBe(15);
    expect(count(/^(ADD|ADC|SUB|SBC|AND|XOR|OR|CP|INC|DEC) /)).toBe(100);
    expect(count(/^(JP|JR|DJNZ|CALL|RET|RST)\b/)).toBe(42);
    expect(count(/^(IN|OUT) /)).toBe(2);
    expect(count(/^(NOP|HALT)$/)).toBe(2);
    expect(count(/^(EX|EXX)\b/)).toBe(4);
    expect(count(/^(RLCA|RRCA|RLA|RRA|DAA|CPL|SCF|CCF)$/)).toBe(8);
    expect(77 + 15 + 100 + 42 + 2 + 2 + 4 + 8).toBe(250);
  });
});

describe('実装済みの 250 命令を 1 つずつ実行する', () => {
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

  it('T ステートは 4〜19 の整数で、R はちょうど 1 進む', () => {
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

      // 最大は EX (SP),HL の 19
      if (!Number.isInteger(result.tStates) || result.tStates < 4 || result.tStates > 19) {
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

describe('1 命令のメモリ・I/O アクセスの数', () => {
  const table = createMainOpcodeTable();

  /** 条件つきの命令が成立する場合としない場合の両方を通すため、F を 2 通りにして数える。 */
  function accessCounts(): { mnemonic: string; count: number }[] {
    const counts: { mnemonic: string; count: number }[] = [];
    for (const { opcode, mnemonic } of table.defined()) {
      for (const F of [0x00, 0xFF]) {
        const machine = createTestMachine({
          origin: 0x0100,
          program: [opcode, 0x10, 0x20],
          state: { ...DISTINCT_STATE, F },
        });
        const result = machine.step();
        counts.push({
          mnemonic,
          count: result.memoryReads.length + result.memoryWrites.length + result.ioEvents.length,
        });
      }
    }
    return counts;
  }

  it('どの命令も、記録の上限（8 回）に収まる', () => {
    expect(accessCounts().filter(({ count }) => count > MAX_STEP_ACCESSES)).toEqual([]);
  });

  it('最も多い命令で 5 回（3 バイトの取り出しと 2 バイトの読み書き、または 1 + 2 + 2）', () => {
    const counts = accessCounts();
    const max = Math.max(...counts.map(({ count }) => count));
    expect(max).toBe(5);
    const heaviest = new Set(counts.filter(({ count }) => count === max).map((c) => c.mnemonic));
    expect(heaviest).toContain('CALL nn');
    expect(heaviest).toContain('EX (SP),HL');
    expect(heaviest).toContain('LD (nn),HL');
    expect(heaviest).toContain('LD HL,(nn)');
  });

  it('どの命令も、少なくともオペコードの取り出し 1 回がある', () => {
    expect(accessCounts().filter(({ count }) => count < 1)).toEqual([]);
  });
});

describe('まだ実装していない 6 オペコード', () => {
  // CB の先（CB xx）は 256 個すべて実装済みなので、止まる並びが無い（cb-coverage.test.ts）
  const stillStopping = DEFERRED.filter(({ opcode }) => opcode !== 0xCB);

  it('CB 以外の 5 個は、次のバイトが 0x10 のとき、まだ止まる', () => {
    expect(stillStopping.map(({ opcode }) => opcode)).toEqual([0xF3, 0xFB, 0xDD, 0xED, 0xFD]);
  });

  it.each(stillStopping)(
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
      // プレフィックスは、次のバイトまで見て「未実装」と決まる（その 2 バイトを返す）
      const isPrefix = [0xDD, 0xED, 0xFD].includes(opcode);
      expect(result.bytes).toEqual(isPrefix ? [opcode, 0x10] : [opcode]);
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
