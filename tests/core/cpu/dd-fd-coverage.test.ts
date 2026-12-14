import { describe, expect, it } from 'vitest';
import type { CpuState } from '../../../src/core';
import { createIndexOpcodeTable, INSTRUCTION_SET } from '../../../src/core/cpu/instructions/index';
import { INDEX_IX, INDEX_IY } from '../../../src/core/cpu/instructions/operands';
import { MAX_STEP_ACCESSES } from '../../../src/core/cpu/step-trace';
import { DISTINCT_STATE } from '../../helpers/instruction';
import { createTestMachine } from '../../helpers/machine';

// ---------------------------------------------------------------------------
// DD xx の 256 オペコードの一覧（Z80 のオペコード表を書き写したもの）
//
// 実装は「プレフィックスなしの命令の HL を読み替える」ループで登録しているので、ここでは
// ループを使わず、256 個を並べて書く。null は命令なし（実行すると「未実装」で止まる）。
// FD xx は、この表の IX を IY に置き換えたもの。
//
// マニュアルに無い命令で入っているもの（ZEXDOC が検査する。P4-2 (b)）:
// - IXH / IXL を使う命令（LD IXH,n、INC IXL、ADD A,IXH、LD B,IXL など）
// - H も L も (HL) も使わない LD r,r'（DD 41 = LD B,C など。プレフィックスなしと同じ動き）
// ---------------------------------------------------------------------------

const _ = null;

const EXPECTED_DD: readonly (string | null)[] = [
  // DD 00–07
  _, _, _, _, _, _, _, _,
  // DD 08–0F
  _, 'ADD IX,BC', _, _, _, _, _, _,
  // DD 10–17
  _, _, _, _, _, _, _, _,
  // DD 18–1F
  _, 'ADD IX,DE', _, _, _, _, _, _,
  // DD 20–27
  _, 'LD IX,nn', 'LD (nn),IX', 'INC IX', 'INC IXH', 'DEC IXH', 'LD IXH,n', _,
  // DD 28–2F
  _, 'ADD IX,IX', 'LD IX,(nn)', 'DEC IX', 'INC IXL', 'DEC IXL', 'LD IXL,n', _,
  // DD 30–37
  _, _, _, _, 'INC (IX+d)', 'DEC (IX+d)', 'LD (IX+d),n', _,
  // DD 38–3F
  _, 'ADD IX,SP', _, _, _, _, _, _,
  // DD 40–47
  'LD B,B', 'LD B,C', 'LD B,D', 'LD B,E', 'LD B,IXH', 'LD B,IXL', 'LD B,(IX+d)', 'LD B,A',
  // DD 48–4F
  'LD C,B', 'LD C,C', 'LD C,D', 'LD C,E', 'LD C,IXH', 'LD C,IXL', 'LD C,(IX+d)', 'LD C,A',
  // DD 50–57
  'LD D,B', 'LD D,C', 'LD D,D', 'LD D,E', 'LD D,IXH', 'LD D,IXL', 'LD D,(IX+d)', 'LD D,A',
  // DD 58–5F
  'LD E,B', 'LD E,C', 'LD E,D', 'LD E,E', 'LD E,IXH', 'LD E,IXL', 'LD E,(IX+d)', 'LD E,A',
  // DD 60–67（(IX+d) を使う DD 66 だけは、H を読み替えない）
  'LD IXH,B', 'LD IXH,C', 'LD IXH,D', 'LD IXH,E', 'LD IXH,IXH', 'LD IXH,IXL', 'LD H,(IX+d)', 'LD IXH,A',
  // DD 68–6F（(IX+d) を使う DD 6E だけは、L を読み替えない）
  'LD IXL,B', 'LD IXL,C', 'LD IXL,D', 'LD IXL,E', 'LD IXL,IXH', 'LD IXL,IXL', 'LD L,(IX+d)', 'LD IXL,A',
  // DD 70–77（H と L は読み替えない。DD 76 は HALT の位置で、命令なし）
  'LD (IX+d),B', 'LD (IX+d),C', 'LD (IX+d),D', 'LD (IX+d),E', 'LD (IX+d),H', 'LD (IX+d),L', _, 'LD (IX+d),A',
  // DD 78–7F
  'LD A,B', 'LD A,C', 'LD A,D', 'LD A,E', 'LD A,IXH', 'LD A,IXL', 'LD A,(IX+d)', 'LD A,A',
  // DD 80–87
  _, _, _, _, 'ADD A,IXH', 'ADD A,IXL', 'ADD A,(IX+d)', _,
  // DD 88–8F
  _, _, _, _, 'ADC A,IXH', 'ADC A,IXL', 'ADC A,(IX+d)', _,
  // DD 90–97
  _, _, _, _, 'SUB IXH', 'SUB IXL', 'SUB (IX+d)', _,
  // DD 98–9F
  _, _, _, _, 'SBC A,IXH', 'SBC A,IXL', 'SBC A,(IX+d)', _,
  // DD A0–A7
  _, _, _, _, 'AND IXH', 'AND IXL', 'AND (IX+d)', _,
  // DD A8–AF
  _, _, _, _, 'XOR IXH', 'XOR IXL', 'XOR (IX+d)', _,
  // DD B0–B7
  _, _, _, _, 'OR IXH', 'OR IXL', 'OR (IX+d)', _,
  // DD B8–BF
  _, _, _, _, 'CP IXH', 'CP IXL', 'CP (IX+d)', _,
  // DD C0–C7
  _, _, _, _, _, _, _, _,
  // DD C8–CF（DD CB は、DD CB d xx の表へ進む。この表には入れない）
  _, _, _, _, _, _, _, _,
  // DD D0–D7
  _, _, _, _, _, _, _, _,
  // DD D8–DF
  _, _, _, _, _, _, _, _,
  // DD E0–E7
  _, 'POP IX', _, 'EX (SP),IX', _, 'PUSH IX', _, _,
  // DD E8–EF
  _, 'JP (IX)', _, _, _, _, _, _,
  // DD F0–F7
  _, _, _, _, _, _, _, _,
  // DD F8–FF
  _, 'LD SP,IX', _, _, _, _, _, _,
];

/** マニュアルに載っている命令（公開されている命令）のオペコード。 */
const DOCUMENTED: readonly number[] = [
  0x09, 0x19, 0x21, 0x22, 0x23, 0x29, 0x2A, 0x2B, 0x34, 0x35, 0x36, 0x39,
  0x46, 0x4E, 0x56, 0x5E, 0x66, 0x6E, 0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x77, 0x7E,
  0x86, 0x8E, 0x96, 0x9E, 0xA6, 0xAE, 0xB6, 0xBE,
  0xE1, 0xE3, 0xE5, 0xE9, 0xF9,
];

interface Variant {
  readonly name: 'IX' | 'IY';
  readonly other: 'IX' | 'IY';
  readonly prefix: number;
  readonly expected: readonly (string | null)[];
}

const VARIANTS: readonly Variant[] = [
  { name: 'IX', other: 'IY', prefix: 0xDD, expected: EXPECTED_DD },
  {
    name: 'IY',
    other: 'IX',
    prefix: 0xFD,
    expected: EXPECTED_DD.map((mnemonic) => mnemonic?.replaceAll('IX', 'IY') ?? null),
  },
];

function hex(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

/**
 * ニーモニックから読み取った、命令の形（Z80 マニュアルの、長さと T ステートの表のとおり）。
 * `index` は `'IX'` または `'IY'`。
 */
function shapeOf(mnemonic: string, index: string) {
  const usesMemory = mnemonic.includes(`(${index}+d)`);
  const hasN = /\bn\b/.test(mnemonic);
  const hasNn = /\bnn\b/.test(mnemonic);
  const length = 2 + (usesMemory ? 1 : 0) + (hasN ? 1 : 0) + (hasNn ? 2 : 0);

  let tStates: number;
  if (usesMemory) {
    tStates = /^(INC|DEC) /.test(mnemonic) ? 23 : 19;
  } else if (mnemonic.startsWith(`ADD ${index},`)) {
    tStates = 15;
  } else if (mnemonic === `LD ${index},nn`) {
    tStates = 14;
  } else if (mnemonic === `LD ${index},(nn)` || mnemonic === `LD (nn),${index}`) {
    tStates = 20;
  } else if (mnemonic === `INC ${index}` || mnemonic === `DEC ${index}` || mnemonic === `LD SP,${index}`) {
    tStates = 10;
  } else if (mnemonic === `PUSH ${index}`) {
    tStates = 15;
  } else if (mnemonic === `POP ${index}`) {
    tStates = 14;
  } else if (mnemonic === `EX (SP),${index}`) {
    tStates = 23;
  } else if (mnemonic === `JP (${index})`) {
    tStates = 8;
  } else if (hasN) {
    tStates = 11; // LD IXH,n / LD IXL,n
  } else {
    tStates = 8; // レジスタだけの命令（もとの命令の 4 T + プレフィックスの 4 T）
  }

  // PC と R のほかに、変わってよい状態
  const changes = new Set<string>();
  const half = (name: string): string => (name === `${index}H` || name === `${index}L` ? index : name);
  const [operation, operandText = ''] = mnemonic.split(' ');
  const [first = '', second] = operandText.split(',');
  if (operation === 'LD') {
    if (!first.startsWith('(')) {
      changes.add(half(first));
    }
  } else if (operation === 'INC' || operation === 'DEC') {
    if (first === index) {
      changes.add(index); // 16bit の INC / DEC はフラグを変えない
    } else {
      changes.add('F');
      if (!first.startsWith('(')) {
        changes.add(half(first));
      }
    }
  } else if (operation === 'ADD' && first === index) {
    changes.add(index).add('F');
  } else if (operation === 'CP') {
    changes.add('F');
  } else if (['ADD', 'ADC', 'SUB', 'SBC', 'AND', 'XOR', 'OR'].includes(operation ?? '')) {
    changes.add('A').add('F');
  } else if (operation === 'PUSH') {
    changes.add('SP');
  } else if (operation === 'POP') {
    changes.add('SP').add(index);
  } else if (operation === 'EX') {
    changes.add(index);
  } else if (operation !== 'JP') {
    throw new Error(`Unexpected mnemonic: ${mnemonic}`);
  }
  void second;

  return { usesMemory, length, tStates, changes, isJump: operation === 'JP' };
}

/** `prefix opcode` と、変位・即値のつもりの 2 バイトを置いたマシン。`(IX+d)` の `d` は +5。 */
function machineFor(prefix: number, opcode: number, state: Partial<CpuState> = DISTINCT_STATE, origin = 0x0100) {
  return createTestMachine({ origin, program: [prefix, opcode, 0x05, 0x90], state: { ...state } });
}

describe('期待値の表そのものの確認', () => {
  it('256 個ぶんあり、命令は 110 個（公開 39、非公開 71）', () => {
    expect(EXPECTED_DD).toHaveLength(256);
    expect(EXPECTED_DD.filter((mnemonic) => mnemonic !== null)).toHaveLength(110);
    expect(DOCUMENTED).toHaveLength(39);
    expect(DOCUMENTED.every((opcode) => EXPECTED_DD[opcode] !== null)).toBe(true);
  });

  it('同じニーモニックが 2 つのオペコードに割り当たっていない', () => {
    const mnemonics = EXPECTED_DD.filter((mnemonic) => mnemonic !== null);
    expect(new Set(mnemonics).size).toBe(mnemonics.length);
  });

  it('公開されている命令は IXH / IXL を使わず、非公開の命令は (IX+d) を使わない', () => {
    for (const [opcode, mnemonic] of EXPECTED_DD.entries()) {
      if (mnemonic === null) {
        continue;
      }
      if (DOCUMENTED.includes(opcode)) {
        expect(mnemonic, hex(opcode)).not.toMatch(/IX[HL]/);
        expect(mnemonic, hex(opcode)).toMatch(/IX/);
      } else {
        expect(mnemonic, hex(opcode)).not.toMatch(/IX\+d|IX$|IX,/);
      }
    }
  });

  it('HL という表記は、どの命令にも残っていない（読み替えの漏れが無い）', () => {
    for (const mnemonic of EXPECTED_DD) {
      expect(mnemonic ?? '').not.toMatch(/HL/);
    }
  });
});

describe.each(VARIANTS)('$name の表（プレフィックス $prefix）の網羅', ({ name, prefix, expected }) => {
  const table = prefix === 0xDD ? INSTRUCTION_SET.dd : INSTRUCTION_SET.fd;

  it('256 オペコードすべてが、期待どおり（命令、または命令なし）になっている', () => {
    const mismatches: string[] = [];
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      const actual = table.lookup(opcode)?.mnemonic ?? null;
      if (actual !== expected[opcode]) {
        mismatches.push(`${hex(prefix)} ${hex(opcode)}: expected ${String(expected[opcode])}, got ${String(actual)}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('登録済みの命令は、ちょうど 110 個', () => {
    expect(table.defined()).toHaveLength(110);
  });

  it('グループごとの数: 8bit の転送 66 / 8bit の算術・論理 30 / 16bit の転送とスタック 6 / 16bit の演算 6 / ほか 2', () => {
    const count = (pattern: RegExp): number =>
      table.defined().filter((definition) => pattern.test(definition.mnemonic)).length;

    // LD r,r' と LD r,(IX+d) / LD (IX+d),r の 63、LD (IX+d),n、LD IXH,n / LD IXL,n
    expect(count(new RegExp(`^LD (?!${name},|SP,|\\(nn\\))`))).toBe(63 + 1 + 2);
    expect(count(/^(ADD A,|ADC A,|SUB |SBC A,|AND |XOR |OR |CP )/)).toBe(24);
    expect(count(new RegExp(`^(INC|DEC) (\\(${name}\\+d\\)|${name}[HL])$`))).toBe(6);
    expect(count(new RegExp(`^(LD ${name},|LD SP,|LD \\(nn\\),|PUSH |POP )`))).toBe(6);
    expect(count(new RegExp(`^(ADD ${name},|INC ${name}$|DEC ${name}$)`))).toBe(6);
    expect(count(/^(EX |JP )/)).toBe(2);
  });

  it('作り直した表も、同じ中身になる（DD と FD は、同じ登録をレジスタを替えて呼んだもの）', () => {
    const rebuilt = createIndexOpcodeTable(prefix === 0xDD ? INDEX_IX : INDEX_IY);
    expect(rebuilt.defined().map(({ opcode, mnemonic }) => [opcode, mnemonic])).toEqual(
      table.defined().map(({ opcode, mnemonic }) => [opcode, mnemonic]),
    );
  });

  it('命令が無い 145 個（CB を除く）は、どれも 2 バイトの「未実装」で止まり、何も変えない', () => {
    const problems: string[] = [];
    let count = 0;
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      if (expected[opcode] !== null || opcode === 0xCB) {
        continue;
      }
      count += 1;
      const machine = machineFor(prefix, opcode);
      const before = machine.state();
      const result = machine.step();
      if (result.status !== 'unimplemented' || result.bytes.join() !== [prefix, opcode].join()) {
        problems.push(`${hex(opcode)}: status=${result.status} bytes=${result.bytes.join()}`);
      }
      if (JSON.stringify(machine.state()) !== JSON.stringify(before) || result.tStates !== 0) {
        problems.push(`${hex(opcode)}: state changed`);
      }
    }
    expect(count).toBe(145);
    expect(problems).toEqual([]);
  });

  it('プレフィックスが続く並び（DD DD、DD FD、DD ED）も、2 バイトの「未実装」', () => {
    for (const second of [0xDD, 0xFD, 0xED]) {
      const result = machineFor(prefix, second).step();
      expect([result.status, result.bytes], hex(second)).toEqual(['unimplemented', [prefix, second]]);
    }
  });
});

describe.each(VARIANTS)('$name の 110 命令を 1 つずつ実行する', ({ name, other, prefix, expected }) => {
  const instructions = expected.flatMap((mnemonic, opcode) =>
    mnemonic === null ? [] : [{ opcode, mnemonic, ...shapeOf(mnemonic, name) }],
  );

  it('すべて executed になり、長さどおりのバイトを取り出す', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, length, isJump } of instructions) {
      const machine = machineFor(prefix, opcode);
      const before = machine.state();
      const result = machine.step();

      if (result.status !== 'executed') {
        problems.push(`${mnemonic}: status=${result.status}`);
      }
      if (result.bytes.join() !== [prefix, opcode, 0x05, 0x90].slice(0, length).join()) {
        problems.push(`${mnemonic}: bytes=${result.bytes.join()}`);
      }
      const expectedPc = isJump ? before[name] : 0x0100 + length;
      if (result.pc !== 0x0100 || machine.state().PC !== expectedPc) {
        problems.push(`${mnemonic}: pc=${result.pc} -> ${machine.state().PC}`);
      }
      const fetches = result.memoryReads.filter(({ kind }) => kind === 'fetch');
      if (fetches.map(({ address }) => address).join() !== [0x0100, 0x0101, 0x0102, 0x0103].slice(0, length).join()) {
        problems.push(`${mnemonic}: fetches=${fetches.map(({ address }) => address).join()}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('T ステートは、マニュアルの表のとおり', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, tStates } of instructions) {
      const result = machineFor(prefix, opcode).step();
      if (result.tStates !== tStates) {
        problems.push(`${mnemonic}: tStates=${result.tStates} (expected ${tStates})`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('R はちょうど 2 進む（プレフィックスとオペコードの取り出し）。変位と即値では進まない', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic } of instructions) {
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

  it('変わる状態は、PC・R と、ニーモニックのとおりのものだけ（もう一方のインデックスレジスタと HL は変わらない）', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, changes } of instructions) {
      const allowed = new Set(['PC', 'R', ...changes]);
      for (const state of [
        { ...DISTINCT_STATE },
        { ...DISTINCT_STATE, A: 0x00, B: 0x00, C: 0x00, D: 0x00, E: 0x00, H: 0x00, L: 0x00, F: 0xFF, IX: 0x9000, IY: 0x9000 },
        { ...DISTINCT_STATE, A: 0xFF, B: 0xFF, C: 0xFF, D: 0xFF, E: 0xFF, H: 0xFF, L: 0xFF, F: 0x00, IX: 0x90FF, IY: 0x90FF },
      ]) {
        const machine = machineFor(prefix, opcode, state);
        machine.memory.load(0x9000, [0x12, 0x34]);
        const result = machine.step();
        const changed = result.stateChanges.map(({ key }) => key);
        const unexpected = changed.filter((key) => !allowed.has(key));
        if (unexpected.length > 0) {
          problems.push(`${mnemonic}: ${unexpected.join()}`);
        }
        if (changed.includes(other)) {
          problems.push(`${mnemonic}: ${other} changed`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('ニーモニックに書いた状態は、実際に変わることがある（書きすぎていない）', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, changes } of instructions) {
      // 自分自身への転送（LD B,B、LD IXH,IXH など）は、値が変わらない
      if (/^LD (\w+),\1$/.test(mnemonic)) {
        continue;
      }
      const seen = new Set<string>();
      for (const state of [
        { ...DISTINCT_STATE },
        { ...DISTINCT_STATE, A: 0x01, F: 0xFF, IX: 0x8FFB, IY: 0x8FFB },
        { ...DISTINCT_STATE, A: 0x80, B: 0x01, C: 0x02, D: 0x03, E: 0x04, F: 0x00, IX: 0x8FFB, IY: 0x8FFB },
      ]) {
        const machine = machineFor(prefix, opcode, state);
        machine.memory.load(0x9000, [0x12, 0x34]);
        machine.memory.load(0xF000, [0x56, 0x78]);
        for (const { key } of machine.step().stateChanges) {
          seen.add(key);
        }
      }
      const never = [...changes].filter((key) => !seen.has(key));
      if (never.length > 0) {
        problems.push(`${mnemonic}: ${never.join()}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('(IX+d) を使う命令は、IX + d の 1 バイトだけを読み書きする。ほかの命令は、変位を取り出さない', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic, usesMemory } of instructions) {
      const machine = machineFor(prefix, opcode);
      const target = (machine.state()[name] + 0x05) & 0xFFFF;
      const result = machine.step();
      const touched = [
        ...result.memoryReads.filter(({ kind }) => kind === 'data').map(({ address }) => address),
        ...result.memoryWrites.map(({ address }) => address),
      ];
      if (usesMemory) {
        if (touched.length === 0 || touched.some((address) => address !== target)) {
          problems.push(`${mnemonic}: touched=${touched.map((address) => address.toString(16)).join()}`);
        }
      } else if (touched.includes(target)) {
        problems.push(`${mnemonic}: touched IX+d`);
      }
      if (result.ioEvents.length > 0) {
        problems.push(`${mnemonic}: io`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('状態のどのフィールドも、幅からはみ出さない（マスク漏れが無い）', () => {
    const extremes = [
      { A: 0xFF, F: 0xFF, B: 0xFF, C: 0xFF, D: 0xFF, E: 0xFF, H: 0xFF, L: 0xFF, SP: 0xFFFF, IX: 0xFFFF, IY: 0xFFFF },
      { A: 0x00, F: 0x00, B: 0x00, C: 0x00, D: 0x00, E: 0x00, H: 0x00, L: 0x00, SP: 0x0000, IX: 0x0000, IY: 0x0000 },
    ];
    const problems: string[] = [];
    for (const { opcode, mnemonic, length, isJump } of instructions) {
      for (const state of extremes) {
        // 0xFFFD–0xFFFF は、命令の途中でアドレスが回り込む
        for (const origin of [0x0000, 0x8000, 0xFFFD, 0xFFFE, 0xFFFF]) {
          for (const operand of [[0x00, 0x00], [0x7F, 0xFF], [0x80, 0x00], [0xFF, 0xFF]]) {
            const machine = createTestMachine({ origin, state: { ...state, R: 0x7F } });
            for (const [offset, byte] of [prefix, opcode, ...operand].entries()) {
              machine.memory.load((origin + offset) & 0xFFFF, [byte]);
            }
            const result = machine.step();

            const expectedPc = isJump ? state[name] : (origin + length) & 0xFFFF;
            if (result.status !== 'executed' || machine.state().PC !== expectedPc) {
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
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('メモリ・I/O アクセスの数は、どの命令も記録の上限（8 回）に収まる。いちばん多いのは 6 回', () => {
    const counts = instructions.map(({ opcode, mnemonic }) => {
      const result = machineFor(prefix, opcode).step();
      return { mnemonic, count: result.memoryReads.length + result.memoryWrites.length + result.ioEvents.length };
    });
    expect(counts.filter(({ count }) => count > MAX_STEP_ACCESSES)).toEqual([]);
    expect(Math.max(...counts.map(({ count }) => count))).toBe(6);
    expect(counts.filter(({ count }) => count === 6).map(({ mnemonic }) => mnemonic)).toEqual([
      `LD (nn),${name}`,
      `LD ${name},(nn)`,
      `EX (SP),${name}`,
    ]);
  });
});
