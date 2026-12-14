import { describe, expect, it } from 'vitest';
import { createCbOpcodeTable, INSTRUCTION_SET } from '../../../src/core/cpu/instructions/index';
import { MAX_STEP_ACCESSES } from '../../../src/core/cpu/step-trace';
import { DISTINCT_STATE } from '../../helpers/instruction';
import { createTestMachine } from '../../helpers/machine';

// ---------------------------------------------------------------------------
// CB xx の 256 オペコードの一覧（Z80 のオペコード表を書き写したもの）
//
// 実装は式（`00 ooo rrr` など）で登録しているので、ここでは式を使わず、256 個を並べて書く。
// `SLL`（CB 30–37）はマニュアルに無い命令だが、実機にあり、ZEXDOC が検査する。
// ---------------------------------------------------------------------------

const EXPECTED: readonly string[] = [
  // CB 00–07
  'RLC B', 'RLC C', 'RLC D', 'RLC E', 'RLC H', 'RLC L', 'RLC (HL)', 'RLC A',
  // CB 08–0F
  'RRC B', 'RRC C', 'RRC D', 'RRC E', 'RRC H', 'RRC L', 'RRC (HL)', 'RRC A',
  // CB 10–17
  'RL B', 'RL C', 'RL D', 'RL E', 'RL H', 'RL L', 'RL (HL)', 'RL A',
  // CB 18–1F
  'RR B', 'RR C', 'RR D', 'RR E', 'RR H', 'RR L', 'RR (HL)', 'RR A',
  // CB 20–27
  'SLA B', 'SLA C', 'SLA D', 'SLA E', 'SLA H', 'SLA L', 'SLA (HL)', 'SLA A',
  // CB 28–2F
  'SRA B', 'SRA C', 'SRA D', 'SRA E', 'SRA H', 'SRA L', 'SRA (HL)', 'SRA A',
  // CB 30–37
  'SLL B', 'SLL C', 'SLL D', 'SLL E', 'SLL H', 'SLL L', 'SLL (HL)', 'SLL A',
  // CB 38–3F
  'SRL B', 'SRL C', 'SRL D', 'SRL E', 'SRL H', 'SRL L', 'SRL (HL)', 'SRL A',
  // CB 40–47
  'BIT 0,B', 'BIT 0,C', 'BIT 0,D', 'BIT 0,E', 'BIT 0,H', 'BIT 0,L', 'BIT 0,(HL)', 'BIT 0,A',
  // CB 48–4F
  'BIT 1,B', 'BIT 1,C', 'BIT 1,D', 'BIT 1,E', 'BIT 1,H', 'BIT 1,L', 'BIT 1,(HL)', 'BIT 1,A',
  // CB 50–57
  'BIT 2,B', 'BIT 2,C', 'BIT 2,D', 'BIT 2,E', 'BIT 2,H', 'BIT 2,L', 'BIT 2,(HL)', 'BIT 2,A',
  // CB 58–5F
  'BIT 3,B', 'BIT 3,C', 'BIT 3,D', 'BIT 3,E', 'BIT 3,H', 'BIT 3,L', 'BIT 3,(HL)', 'BIT 3,A',
  // CB 60–67
  'BIT 4,B', 'BIT 4,C', 'BIT 4,D', 'BIT 4,E', 'BIT 4,H', 'BIT 4,L', 'BIT 4,(HL)', 'BIT 4,A',
  // CB 68–6F
  'BIT 5,B', 'BIT 5,C', 'BIT 5,D', 'BIT 5,E', 'BIT 5,H', 'BIT 5,L', 'BIT 5,(HL)', 'BIT 5,A',
  // CB 70–77
  'BIT 6,B', 'BIT 6,C', 'BIT 6,D', 'BIT 6,E', 'BIT 6,H', 'BIT 6,L', 'BIT 6,(HL)', 'BIT 6,A',
  // CB 78–7F
  'BIT 7,B', 'BIT 7,C', 'BIT 7,D', 'BIT 7,E', 'BIT 7,H', 'BIT 7,L', 'BIT 7,(HL)', 'BIT 7,A',
  // CB 80–87
  'RES 0,B', 'RES 0,C', 'RES 0,D', 'RES 0,E', 'RES 0,H', 'RES 0,L', 'RES 0,(HL)', 'RES 0,A',
  // CB 88–8F
  'RES 1,B', 'RES 1,C', 'RES 1,D', 'RES 1,E', 'RES 1,H', 'RES 1,L', 'RES 1,(HL)', 'RES 1,A',
  // CB 90–97
  'RES 2,B', 'RES 2,C', 'RES 2,D', 'RES 2,E', 'RES 2,H', 'RES 2,L', 'RES 2,(HL)', 'RES 2,A',
  // CB 98–9F
  'RES 3,B', 'RES 3,C', 'RES 3,D', 'RES 3,E', 'RES 3,H', 'RES 3,L', 'RES 3,(HL)', 'RES 3,A',
  // CB A0–A7
  'RES 4,B', 'RES 4,C', 'RES 4,D', 'RES 4,E', 'RES 4,H', 'RES 4,L', 'RES 4,(HL)', 'RES 4,A',
  // CB A8–AF
  'RES 5,B', 'RES 5,C', 'RES 5,D', 'RES 5,E', 'RES 5,H', 'RES 5,L', 'RES 5,(HL)', 'RES 5,A',
  // CB B0–B7
  'RES 6,B', 'RES 6,C', 'RES 6,D', 'RES 6,E', 'RES 6,H', 'RES 6,L', 'RES 6,(HL)', 'RES 6,A',
  // CB B8–BF
  'RES 7,B', 'RES 7,C', 'RES 7,D', 'RES 7,E', 'RES 7,H', 'RES 7,L', 'RES 7,(HL)', 'RES 7,A',
  // CB C0–C7
  'SET 0,B', 'SET 0,C', 'SET 0,D', 'SET 0,E', 'SET 0,H', 'SET 0,L', 'SET 0,(HL)', 'SET 0,A',
  // CB C8–CF
  'SET 1,B', 'SET 1,C', 'SET 1,D', 'SET 1,E', 'SET 1,H', 'SET 1,L', 'SET 1,(HL)', 'SET 1,A',
  // CB D0–D7
  'SET 2,B', 'SET 2,C', 'SET 2,D', 'SET 2,E', 'SET 2,H', 'SET 2,L', 'SET 2,(HL)', 'SET 2,A',
  // CB D8–DF
  'SET 3,B', 'SET 3,C', 'SET 3,D', 'SET 3,E', 'SET 3,H', 'SET 3,L', 'SET 3,(HL)', 'SET 3,A',
  // CB E0–E7
  'SET 4,B', 'SET 4,C', 'SET 4,D', 'SET 4,E', 'SET 4,H', 'SET 4,L', 'SET 4,(HL)', 'SET 4,A',
  // CB E8–EF
  'SET 5,B', 'SET 5,C', 'SET 5,D', 'SET 5,E', 'SET 5,H', 'SET 5,L', 'SET 5,(HL)', 'SET 5,A',
  // CB F0–F7
  'SET 6,B', 'SET 6,C', 'SET 6,D', 'SET 6,E', 'SET 6,H', 'SET 6,L', 'SET 6,(HL)', 'SET 6,A',
  // CB F8–FF
  'SET 7,B', 'SET 7,C', 'SET 7,D', 'SET 7,E', 'SET 7,H', 'SET 7,L', 'SET 7,(HL)', 'SET 7,A',
];

const CB = 0xCB;

function hex(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

/** ニーモニックから読み取った、オペランドと命令の種類。 */
function shapeOf(mnemonic: string): { operand: string; isBitTest: boolean; changesFlags: boolean } {
  const operand = mnemonic.slice(mnemonic.search(/[^ ,]+$/));
  const name = mnemonic.slice(0, mnemonic.indexOf(' '));
  return { operand, isBitTest: name === 'BIT', changesFlags: name !== 'RES' && name !== 'SET' };
}

describe('期待値の表そのものの確認', () => {
  it('256 個あり、同じニーモニックが 2 つのオペコードに割り当たっていない', () => {
    expect(EXPECTED).toHaveLength(256);
    expect(new Set(EXPECTED).size).toBe(256);
  });

  it('オペランドは、下位 3 ビットの順に B C D E H L (HL) A', () => {
    const operands = ['B', 'C', 'D', 'E', 'H', 'L', '(HL)', 'A'];
    for (const [opcode, mnemonic] of EXPECTED.entries()) {
      expect(shapeOf(mnemonic).operand, mnemonic).toBe(operands[opcode % 8]);
    }
  });
});

describe('CB の表の網羅', () => {
  const table = createCbOpcodeTable();

  it('256 オペコードすべてが、期待どおりの命令になっている', () => {
    const mismatches: string[] = [];
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      const actual = table.lookup(opcode)?.mnemonic ?? null;
      if (actual !== EXPECTED[opcode]) {
        mismatches.push(`CB ${hex(opcode)}: expected ${EXPECTED[opcode]}, got ${String(actual)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('登録済みの命令は、ちょうど 256 個（未実装の並びが無い）', () => {
    expect(table.defined()).toHaveLength(256);
  });

  it('グループごとの数: ローテート・シフト 64 / BIT 64 / RES 64 / SET 64', () => {
    const count = (pattern: RegExp): number =>
      table.defined().filter((definition) => pattern.test(definition.mnemonic)).length;

    expect(count(/^(RLC|RRC|RL|RR|SLA|SRA|SLL|SRL) /)).toBe(64);
    expect(count(/^BIT /)).toBe(64);
    expect(count(/^RES /)).toBe(64);
    expect(count(/^SET /)).toBe(64);
  });

  it('CPU が既定で使う表の組にも、同じ 256 個が入っている', () => {
    expect(INSTRUCTION_SET.cb.defined().map(({ opcode, mnemonic }) => [opcode, mnemonic])).toEqual(
      table.defined().map(({ opcode, mnemonic }) => [opcode, mnemonic]),
    );
  });

  it('CB の命令は、ほかの表に入っていない（DD・FD・DD CB・FD CB は、まだ空）', () => {
    const cbMnemonics = new Set(EXPECTED);
    expect(INSTRUCTION_SET.ed.defined().filter(({ mnemonic }) => cbMnemonics.has(mnemonic))).toEqual([]);
    expect(INSTRUCTION_SET.dd.defined()).toEqual([]);
    expect(INSTRUCTION_SET.fd.defined()).toEqual([]);
    expect(INSTRUCTION_SET.ddcb.defined()).toEqual([]);
    expect(INSTRUCTION_SET.fdcb.defined()).toEqual([]);
  });
});

describe('CB の 256 命令を 1 つずつ実行する', () => {
  it('すべて executed になり、ちょうど 2 バイトを読む', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of EXPECTED.entries()) {
      const machine = createTestMachine({
        origin: 0x0100,
        program: [CB, opcode, 0x10, 0x20],
        state: { ...DISTINCT_STATE },
      });
      const result = machine.step();

      if (result.status !== 'executed') {
        problems.push(`${mnemonic}: status=${result.status}`);
      }
      if (result.bytes.join() !== [CB, opcode].join()) {
        problems.push(`${mnemonic}: bytes=${result.bytes.join()}`);
      }
      if (result.pc !== 0x0100 || machine.state().PC !== 0x0102) {
        problems.push(`${mnemonic}: pc=${result.pc} -> ${machine.state().PC}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('T ステートは、レジスタが 8、(HL) が 15、BIT b,(HL) だけ 12', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of EXPECTED.entries()) {
      const { operand, isBitTest } = shapeOf(mnemonic);
      const expected = operand !== '(HL)' ? 8 : isBitTest ? 12 : 15;
      const machine = createTestMachine({ program: [CB, opcode], state: { ...DISTINCT_STATE } });
      const result = machine.step();
      if (result.tStates !== expected) {
        problems.push(`${mnemonic}: tStates=${result.tStates}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('R はちょうど 2 進む（オペコードの取り出しが 2 回）。bit7 は変えず、下位 7 ビットで回る', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of EXPECTED.entries()) {
      for (const [before, after] of [
        [0x20, 0x22],
        [0x7E, 0x00],
        [0x7F, 0x01],
        [0xFF, 0x81],
      ] as const) {
        const machine = createTestMachine({
          program: [CB, opcode],
          state: { ...DISTINCT_STATE, R: before },
        });
        machine.step();
        if (machine.state().R !== after) {
          problems.push(`${mnemonic}: R ${before} -> ${machine.state().R}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('変わる状態は、PC・R と、ニーモニックのとおりのもの（レジスタ 1 つ、F）だけ', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of EXPECTED.entries()) {
      const { operand, isBitTest, changesFlags } = shapeOf(mnemonic);
      const allowed = new Set(['PC', 'R']);
      if (changesFlags) {
        allowed.add('F');
      }
      if (operand !== '(HL)' && !isBitTest) {
        allowed.add(operand);
      }
      for (const state of [
        { ...DISTINCT_STATE },
        { ...DISTINCT_STATE, A: 0x00, B: 0x00, C: 0x00, D: 0x00, E: 0x00, H: 0x90, L: 0x00, F: 0xFF },
        { ...DISTINCT_STATE, A: 0xFF, B: 0xFF, C: 0xFF, D: 0xFF, E: 0xFF, H: 0x90, L: 0xFF, F: 0x00 },
      ]) {
        const machine = createTestMachine({ program: [CB, opcode], state });
        const result = machine.step();
        const unexpected = result.stateChanges.map(({ key }) => key).filter((key) => !allowed.has(key));
        if (unexpected.length > 0) {
          problems.push(`${mnemonic}: ${unexpected.join()}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('メモリを読むのは (HL) の命令だけ、書くのは BIT 以外の (HL) の命令だけ。I/O は使わない', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of EXPECTED.entries()) {
      const { operand, isBitTest } = shapeOf(mnemonic);
      const machine = createTestMachine({ program: [CB, opcode], state: { ...DISTINCT_STATE } });
      const result = machine.step();

      const dataReads = result.memoryReads.filter(({ kind }) => kind === 'data');
      const expectedReads = operand === '(HL)' ? [0x8010] : [];
      const expectedWrites = operand === '(HL)' && !isBitTest ? [0x8010] : [];
      if (dataReads.map(({ address }) => address).join() !== expectedReads.join()) {
        problems.push(`${mnemonic}: reads=${dataReads.map(({ address }) => address).join()}`);
      }
      if (result.memoryWrites.map(({ address }) => address).join() !== expectedWrites.join()) {
        problems.push(`${mnemonic}: writes=${result.memoryWrites.map(({ address }) => address).join()}`);
      }
      if (result.ioEvents.length > 0 || machine.ioDevice.reads.length > 0 || machine.ioDevice.writes.length > 0) {
        problems.push(`${mnemonic}: io`);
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
    for (const [opcode, mnemonic] of EXPECTED.entries()) {
      for (const state of extremes) {
        // 0xFFFF は、CB と次のバイトのあいだでアドレスが回り込む
        for (const origin of [0x0000, 0xFFFE, 0xFFFF]) {
          const machine = createTestMachine({ origin, state: { ...state, R: 0x7F } });
          machine.memory.load(origin, [CB]);
          machine.memory.load((origin + 1) & 0xFFFF, [opcode]);
          const result = machine.step();

          if (result.status !== 'executed' || machine.state().PC !== ((origin + 2) & 0xFFFF)) {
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
          for (const address of [0x0000, 0xFFFF]) {
            const value = machine.memory.peek(address);
            if (!Number.isInteger(value) || value < 0 || value > 0xFF) {
              problems.push(`${mnemonic} (origin=${hex(origin)}): memory[${hex(address)}]=${value}`);
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('CB の 1 命令のメモリ・I/O アクセスの数', () => {
  function accessCounts(): { mnemonic: string; count: number }[] {
    return EXPECTED.map((mnemonic, opcode) => {
      const machine = createTestMachine({ program: [CB, opcode], state: { ...DISTINCT_STATE } });
      const result = machine.step();
      return {
        mnemonic,
        count: result.memoryReads.length + result.memoryWrites.length + result.ioEvents.length,
      };
    });
  }

  it('どの命令も、記録の上限（8 回）に収まる', () => {
    expect(accessCounts().filter(({ count }) => count > MAX_STEP_ACCESSES)).toEqual([]);
  });

  it('レジスタは 2 回（取り出しだけ）、BIT b,(HL) は 3 回、ほかの (HL) は 4 回', () => {
    const problems = accessCounts().filter(({ mnemonic, count }) => {
      const { operand, isBitTest } = shapeOf(mnemonic);
      return count !== (operand !== '(HL)' ? 2 : isBitTest ? 3 : 4);
    });
    expect(problems).toEqual([]);
  });
});
