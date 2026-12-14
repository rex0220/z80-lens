import { describe, expect, it } from 'vitest';
import type { CpuState } from '../../../src/core';
import { createIndexBitOpcodeTable, INSTRUCTION_SET } from '../../../src/core/cpu/instructions/index';
import { INDEX_IX, INDEX_IY } from '../../../src/core/cpu/instructions/operands';
import { MAX_STEP_ACCESSES } from '../../../src/core/cpu/step-trace';
import { DISTINCT_STATE } from '../../helpers/instruction';
import { createTestMachine } from '../../helpers/machine';

// ---------------------------------------------------------------------------
// DD CB d xx の命令の一覧（Z80 のオペコード表を書き写したもの）
//
// 命令があるのは、最後のバイト xx の下位 3bit が 6 のものだけ（32 個）。ほかの形（結果を
// レジスタにも入れる、マニュアルに無い命令）は入れない。SLL（36）はマニュアルに無いが、
// ZEXDOC が検査するので入れる。FD CB d xx は、IX を IY に置き換えたもの。
// ---------------------------------------------------------------------------

const EXPECTED_DDCB: readonly (readonly [number, string])[] = [
  [0x06, 'RLC (IX+d)'],
  [0x0E, 'RRC (IX+d)'],
  [0x16, 'RL (IX+d)'],
  [0x1E, 'RR (IX+d)'],
  [0x26, 'SLA (IX+d)'],
  [0x2E, 'SRA (IX+d)'],
  [0x36, 'SLL (IX+d)'],
  [0x3E, 'SRL (IX+d)'],
  [0x46, 'BIT 0,(IX+d)'],
  [0x4E, 'BIT 1,(IX+d)'],
  [0x56, 'BIT 2,(IX+d)'],
  [0x5E, 'BIT 3,(IX+d)'],
  [0x66, 'BIT 4,(IX+d)'],
  [0x6E, 'BIT 5,(IX+d)'],
  [0x76, 'BIT 6,(IX+d)'],
  [0x7E, 'BIT 7,(IX+d)'],
  [0x86, 'RES 0,(IX+d)'],
  [0x8E, 'RES 1,(IX+d)'],
  [0x96, 'RES 2,(IX+d)'],
  [0x9E, 'RES 3,(IX+d)'],
  [0xA6, 'RES 4,(IX+d)'],
  [0xAE, 'RES 5,(IX+d)'],
  [0xB6, 'RES 6,(IX+d)'],
  [0xBE, 'RES 7,(IX+d)'],
  [0xC6, 'SET 0,(IX+d)'],
  [0xCE, 'SET 1,(IX+d)'],
  [0xD6, 'SET 2,(IX+d)'],
  [0xDE, 'SET 3,(IX+d)'],
  [0xE6, 'SET 4,(IX+d)'],
  [0xEE, 'SET 5,(IX+d)'],
  [0xF6, 'SET 6,(IX+d)'],
  [0xFE, 'SET 7,(IX+d)'],
];

interface Variant {
  readonly name: 'IX' | 'IY';
  readonly other: 'IX' | 'IY';
  readonly prefix: number;
  readonly expected: ReadonlyMap<number, string>;
}

const VARIANTS: readonly Variant[] = [
  { name: 'IX', other: 'IY', prefix: 0xDD, expected: new Map(EXPECTED_DDCB) },
  {
    name: 'IY',
    other: 'IX',
    prefix: 0xFD,
    expected: new Map(EXPECTED_DDCB.map(([opcode, mnemonic]) => [opcode, mnemonic.replace('IX', 'IY')])),
  },
];

const CB = 0xCB;

function hex(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

/** `prefix CB d xx` を置いたマシン。変位 `d` は +5。 */
function machineFor(prefix: number, last: number, state: Partial<CpuState> = DISTINCT_STATE, displacement = 0x05) {
  return createTestMachine({
    origin: 0x0100,
    program: [prefix, CB, displacement, last, 0x76],
    state: { ...state },
  });
}

describe('期待値の表そのものの確認', () => {
  it('32 個あり、オペコードの順に並び、どれも下位 3bit が 6', () => {
    expect(EXPECTED_DDCB).toHaveLength(32);
    const opcodes = EXPECTED_DDCB.map(([opcode]) => opcode);
    expect(opcodes).toEqual([...new Set(opcodes)].sort((a, b) => a - b));
    expect(opcodes.every((opcode) => (opcode & 0x07) === 6)).toBe(true);
  });

  it('同じニーモニックが 2 つのオペコードに割り当たっていない', () => {
    expect(new Set(EXPECTED_DDCB.map(([, mnemonic]) => mnemonic)).size).toBe(32);
  });

  it('CB の表の (HL) の命令と、同じオペコード・同じ名前（(HL) を (IX+d) に読み替えたもの）', () => {
    for (const [opcode, mnemonic] of EXPECTED_DDCB) {
      expect(INSTRUCTION_SET.cb.lookup(opcode)?.mnemonic, hex(opcode)).toBe(mnemonic.replace('(IX+d)', '(HL)'));
    }
  });
});

describe.each(VARIANTS)('$name のビット操作の表（プレフィックス $prefix CB）の網羅', ({ name, other, prefix, expected }) => {
  const table = prefix === 0xDD ? INSTRUCTION_SET.ddcb : INSTRUCTION_SET.fdcb;

  it('256 オペコードすべてが、期待どおり（命令、または命令なし）になっている', () => {
    const mismatches: string[] = [];
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      const actual = table.lookup(opcode)?.mnemonic ?? null;
      const wanted = expected.get(opcode) ?? null;
      if (actual !== wanted) {
        mismatches.push(`${hex(prefix)} CB d ${hex(opcode)}: expected ${String(wanted)}, got ${String(actual)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('登録済みの命令は、ちょうど 32 個。作り直した表も同じ中身になる', () => {
    expect(table.defined()).toHaveLength(32);
    const rebuilt = createIndexBitOpcodeTable(prefix === 0xDD ? INDEX_IX : INDEX_IY);
    expect(rebuilt.defined().map(({ opcode, mnemonic }) => [opcode, mnemonic])).toEqual(
      table.defined().map(({ opcode, mnemonic }) => [opcode, mnemonic]),
    );
  });

  it('命令が無い 224 個は、どれも 4 バイトの「未実装」で止まり、何も変えない', () => {
    const problems: string[] = [];
    let count = 0;
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      if (expected.has(opcode)) {
        continue;
      }
      count += 1;
      const machine = machineFor(prefix, opcode);
      const before = machine.state();
      const result = machine.step();
      if (result.status !== 'unimplemented' || result.bytes.join() !== [prefix, CB, 0x05, opcode].join()) {
        problems.push(`${hex(opcode)}: status=${result.status} bytes=${result.bytes.join()}`);
      }
      if (JSON.stringify(machine.state()) !== JSON.stringify(before) || result.tStates !== 0) {
        problems.push(`${hex(opcode)}: state changed`);
      }
    }
    expect(count).toBe(224);
    expect(problems).toEqual([]);
  });

  it('32 命令のすべてが executed になり、4 バイトを順に取り出す。PC は 4 進む', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of expected) {
      const machine = machineFor(prefix, opcode);
      const result = machine.step();
      if (result.status !== 'executed' || result.bytes.join() !== [prefix, CB, 0x05, opcode].join()) {
        problems.push(`${mnemonic}: status=${result.status} bytes=${result.bytes.join()}`);
      }
      if (result.pc !== 0x0100 || machine.state().PC !== 0x0104) {
        problems.push(`${mnemonic}: pc=${result.pc} -> ${machine.state().PC}`);
      }
      const fetches = result.memoryReads.filter(({ kind }) => kind === 'fetch').map(({ address }) => address);
      if (fetches.join() !== [0x0100, 0x0101, 0x0102, 0x0103].join()) {
        problems.push(`${mnemonic}: fetches=${fetches.join()}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('T ステートは、BIT が 20、ほかが 23', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of expected) {
      const result = machineFor(prefix, opcode).step();
      const wanted = mnemonic.startsWith('BIT') ? 20 : 23;
      if (result.tStates !== wanted) {
        problems.push(`${mnemonic}: tStates=${result.tStates}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('R はちょうど 2 進む（変位と、最後のオペコードの取り出しでは進まない）', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of expected) {
      for (const [before, after] of [
        [0x20, 0x22],
        [0x7E, 0x00],
        [0x7F, 0x01],
        [0xFF, 0x81],
      ] as const) {
        const machine = machineFor(prefix, opcode, { ...DISTINCT_STATE, R: before });
        machine.step();
        if (machine.state().R !== after) {
          problems.push(`${mnemonic}: R ${before} -> ${machine.state().R}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('変わる状態は、PC・R と、RES / SET 以外の F だけ（レジスタは、どれも変わらない）', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of expected) {
      const allowed = new Set(/^(RES|SET)/.test(mnemonic) ? ['PC', 'R'] : ['PC', 'R', 'F']);
      for (const [state, memory] of [
        [{ ...DISTINCT_STATE }, 0x00],
        [{ ...DISTINCT_STATE, F: 0xFF }, 0xFF],
        [{ ...DISTINCT_STATE, F: 0x00 }, 0x81],
      ] as const) {
        const machine = machineFor(prefix, opcode, state);
        machine.memory.load((state[name] ?? 0) + 5, [memory]);
        const result = machine.step();
        const unexpected = result.stateChanges.map(({ key }) => key).filter((key) => !allowed.has(key));
        if (unexpected.length > 0) {
          problems.push(`${mnemonic}: ${unexpected.join()}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('読むのは IX + d の 1 バイトだけ。BIT は書かず、ほかは同じ番地へ 1 回書く。もう一方のレジスタは使わない', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of expected) {
      for (const [displacement, offset] of [
        [0x00, 0],
        [0x05, 5],
        [0x7F, 127],
        [0x80, -128],
        [0xFF, -1],
      ] as const) {
        const state = { ...DISTINCT_STATE, [name]: 0x9000, [other]: 0xA000 };
        const machine = machineFor(prefix, opcode, state, displacement);
        const result = machine.step();
        const target = 0x9000 + offset;
        const reads = result.memoryReads.filter(({ kind }) => kind === 'data').map(({ address }) => address);
        const writes = result.memoryWrites.map(({ address }) => address);
        const wantedWrites = mnemonic.startsWith('BIT') ? [] : [target];
        if (reads.join() !== [target].join() || writes.join() !== wantedWrites.join()) {
          problems.push(`${mnemonic} d=${hex(displacement)}: reads=${reads.join()} writes=${writes.join()}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('番地は 16bit で一周する（IX = 0xFFFF で d = +1 は 0x0000、IX = 0x0000 で d = -1 は 0xFFFF）', () => {
    for (const [opcode, mnemonic] of expected) {
      const up = machineFor(prefix, opcode, { ...DISTINCT_STATE, [name]: 0xFFFF }, 0x01);
      expect(up.step().memoryReads.at(-1)?.address, mnemonic).toBe(0x0000);

      const down = machineFor(prefix, opcode, { ...DISTINCT_STATE, [name]: 0x0000 }, 0xFF);
      expect(down.step().memoryReads.at(-1)?.address, mnemonic).toBe(0xFFFF);
    }
  });

  it('命令が 0xFFFF をまたいでも、4 バイトを順に取り出して実行する', () => {
    const problems: string[] = [];
    for (const [opcode, mnemonic] of expected) {
      for (const origin of [0xFFFD, 0xFFFE, 0xFFFF]) {
        const machine = createTestMachine({ origin, state: { ...DISTINCT_STATE, [name]: 0x9000, R: 0x7F } });
        for (const [offset, byte] of [prefix, CB, 0x05, opcode].entries()) {
          machine.memory.load((origin + offset) & 0xFFFF, [byte]);
        }
        const result = machine.step();
        if (result.status !== 'executed' || machine.state().PC !== ((origin + 4) & 0xFFFF)) {
          problems.push(`${mnemonic} (origin=${hex(origin)}): ${result.status} PC=${machine.state().PC}`);
        }
        if (result.memoryReads.at(-1)?.address !== 0x9005) {
          problems.push(`${mnemonic} (origin=${hex(origin)}): read=${result.memoryReads.at(-1)?.address}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('メモリアクセスの数は、BIT が 5 回、ほかが 6 回（記録の上限 8 回に収まる）', () => {
    for (const [opcode, mnemonic] of expected) {
      const result = machineFor(prefix, opcode).step();
      const count = result.memoryReads.length + result.memoryWrites.length + result.ioEvents.length;
      expect(count, mnemonic).toBe(mnemonic.startsWith('BIT') ? 5 : 6);
      expect(count).toBeLessThanOrEqual(MAX_STEP_ACCESSES);
    }
  });
});
