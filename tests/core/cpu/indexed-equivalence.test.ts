import { describe, expect, it } from 'vitest';
import type { CpuState, StepResult } from '../../../src/core';
import { INSTRUCTION_SET } from '../../../src/core/cpu/instructions/index';
import { DISTINCT_STATE } from '../../helpers/instruction';
import { createTestMachine } from '../../helpers/machine';
import type { TestMachine } from '../../helpers/machine';

// DD / FD の命令は、プレフィックスなしの命令の HL を IX / IY に読み替えたもの。
//
// プレフィックスなしの命令（Phase 1〜3 で確かめ、ZEXDOC でも検査されている）を基準にして、
// 「HL に入れた値を IX に入れて DD つきで実行すると、同じ結果になる」ことを、DD / FD の
// すべての命令で突き合わせる。読み替えの決まり（Z80 マニュアル）:
//
// - (HL) を使う命令 → (IX+d)。このとき、命令の中の H / L は読み替えない。
// - (HL) を使わない命令の HL / H / L → IX / IXH / IXL。本物の HL は変わらない。
//
// DD CB d xx / FD CB d xx は、CB xx の (HL) の命令と突き合わせる。

const POINTERS = [0x8010, 0x80FF, 0x7F00, 0x8000];
const FLAGS = [0x00, 0xFF, 0x01, 0xD6];

/** 突き合わせの前に、両方のマシンに同じ内容を置く番地（ポインタの先、スタック、`nn` の先）。 */
const MEMORY: Readonly<Record<number, readonly number[]>> = {
  0x8010: [0x5A, 0xC3],
  0x80FF: [0xFF, 0x00],
  0x7F00: [0x00, 0x80],
  0x8000: [0x80, 0x7F],
  0xEFFE: [0x11, 0x22, 0x34, 0x12],
  0x9234: [0xCD, 0xAB],
};

function load(machine: TestMachine): void {
  for (const [address, bytes] of Object.entries(MEMORY)) {
    machine.memory.load(Number(address), bytes);
  }
}

function dataAccesses(result: StepResult) {
  return {
    reads: result.memoryReads.filter(({ kind }) => kind === 'data').map(({ address, value }) => [address, value]),
    writes: result.memoryWrites.map(({ address, newValue, status }) => [address, newValue, status]),
    io: result.ioEvents,
  };
}

interface Variant {
  readonly name: 'IX' | 'IY';
  readonly prefix: number;
}

const VARIANTS: readonly Variant[] = [
  { name: 'IX', prefix: 0xDD },
  { name: 'IY', prefix: 0xFD },
];

/** 本物の HL に入れておく値。読み替えた命令が、誤って HL を使うと結果に現れる。 */
const SENTINEL = { H: 0x6B, L: 0x9D };

describe.each(VARIANTS)('$name の命令と、プレフィックスなしの命令の突き合わせ', ({ name, prefix }) => {
  const table = prefix === 0xDD ? INSTRUCTION_SET.dd : INSTRUCTION_SET.fd;
  const definitions = table.defined();

  it('どの命令にも、同じオペコードの、プレフィックスなしの命令がある（名前は HL を読み替えたもの）', () => {
    for (const { opcode, mnemonic } of definitions) {
      const original = INSTRUCTION_SET.main.lookup(opcode)?.mnemonic ?? '';
      const usesMemory = mnemonic.includes('+d)');
      const renamed = usesMemory
        ? original.replace('(HL)', `(${name}+d)`)
        : original
            .replaceAll('HL', name)
            .replace(/\bH\b/g, `${name}H`)
            .replace(/\bL\b/g, `${name}L`);
      expect(renamed, `opcode ${opcode.toString(16)}`).toBe(mnemonic);
    }
  });

  it('(IX+d) を使わない命令: HL の役を IX がして、結果は同じ。本物の HL は変わらない。T ステートは +4', () => {
    const problems: string[] = [];
    let compared = 0;
    for (const { opcode, mnemonic } of definitions.filter(({ mnemonic: text }) => !text.includes('+d)'))) {
      for (const pointer of POINTERS) {
        for (const flags of FLAGS) {
          const base = { ...DISTINCT_STATE, F: flags, SP: 0xEFFE };
          const operands = [0x34, 0x92];

          const main = createTestMachine({
            origin: 0x0100,
            program: [opcode, ...operands],
            state: { ...base, H: pointer >> 8, L: pointer & 0xFF },
          });
          const indexed = createTestMachine({
            origin: 0x0100,
            program: [prefix, opcode, ...operands],
            state: { ...base, ...SENTINEL, [name]: pointer },
          });
          load(main);
          load(indexed);

          const mainResult = main.step();
          const indexedResult = indexed.step();
          compared += 1;

          const mainAfter = main.state();
          const indexedAfter = indexed.state();
          const label = `${mnemonic} ${name}=${pointer.toString(16)} F=${flags.toString(16)}`;

          // HL の役をした IX は、HL と同じ値になる。本物の HL は、入れておいた値のまま
          const mainPointer = (mainAfter.H << 8) | mainAfter.L;
          if (indexedAfter[name] !== mainPointer) {
            problems.push(`${label}: ${name}=${indexedAfter[name].toString(16)} HL=${mainPointer.toString(16)}`);
          }
          if (indexedAfter.H !== SENTINEL.H || indexedAfter.L !== SENTINEL.L) {
            problems.push(`${label}: HL changed`);
          }

          // PC: 飛ばない命令は、プレフィックスの 1 バイトぶん先。JP (IX) は、飛び先が同じ
          const jumped = mainAfter.PC === pointer && opcode === 0xE9;
          const expectedPc = jumped ? mainAfter.PC : mainAfter.PC + 1;
          const expected: CpuState = {
            ...mainAfter,
            H: SENTINEL.H,
            L: SENTINEL.L,
            [name]: mainPointer,
            PC: expectedPc,
            R: (mainAfter.R & 0x80) | ((mainAfter.R + 1) & 0x7F),
          };
          if (JSON.stringify(indexedAfter) !== JSON.stringify(expected)) {
            problems.push(`${label}: state ${JSON.stringify(indexedAfter)} != ${JSON.stringify(expected)}`);
          }
          if (JSON.stringify(dataAccesses(indexedResult)) !== JSON.stringify(dataAccesses(mainResult))) {
            problems.push(`${label}: accesses differ`);
          }
          if (indexedResult.tStates !== mainResult.tStates + 4) {
            problems.push(`${label}: tStates ${indexedResult.tStates} vs ${mainResult.tStates}`);
          }
        }
      }
    }
    // (IX+d) を使う命令は 25 個（LD 15、算術・論理 8、INC / DEC 2）。残りの 85 個がここ
    expect(compared).toBe((110 - 25) * POINTERS.length * FLAGS.length);
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it('(IX+d) を使う命令: d = 0 なら、(HL) の命令と同じ結果になる（H / L は読み替えない）', () => {
    const problems: string[] = [];
    let compared = 0;
    for (const { opcode, mnemonic } of definitions.filter(({ mnemonic: text }) => text.includes('+d)'))) {
      for (const pointer of POINTERS) {
        for (const flags of FLAGS) {
          // H / L は、どちらのマシンでも同じ値（プレフィックスなしの側では、ポインタでもある）
          const base = { ...DISTINCT_STATE, F: flags, H: pointer >> 8, L: pointer & 0xFF };

          const main = createTestMachine({ origin: 0x0100, program: [opcode, 0x34], state: base });
          const indexed = createTestMachine({
            origin: 0x0100,
            program: [prefix, opcode, 0x00, 0x34],
            state: { ...base, [name]: pointer },
          });
          load(main);
          load(indexed);

          const mainResult = main.step();
          const indexedResult = indexed.step();
          compared += 1;

          const mainAfter = main.state();
          const label = `${mnemonic} ${name}=${pointer.toString(16)} F=${flags.toString(16)}`;
          const expected: CpuState = {
            ...mainAfter,
            [name]: pointer,
            PC: mainAfter.PC + 2, // プレフィックスと変位の 2 バイトぶん長い
            R: (mainAfter.R & 0x80) | ((mainAfter.R + 1) & 0x7F),
          };
          if (JSON.stringify(indexed.state()) !== JSON.stringify(expected)) {
            problems.push(`${label}: state ${JSON.stringify(indexed.state())} != ${JSON.stringify(expected)}`);
          }
          if (JSON.stringify(dataAccesses(indexedResult)) !== JSON.stringify(dataAccesses(mainResult))) {
            problems.push(`${label}: accesses differ`);
          }
          // マニュアルの表: (HL) が 7 T の命令は 19、INC / DEC（11）は 23、LD (HL),n（10）は 19
          const expectedT = { 7: 19, 11: 23, 10: 19 }[mainResult.tStates];
          if (indexedResult.tStates !== expectedT) {
            problems.push(`${label}: tStates ${indexedResult.tStates} vs ${mainResult.tStates}`);
          }
        }
      }
    }
    expect(compared).toBe(25 * POINTERS.length * FLAGS.length);
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it('(IX+d) を使う命令: d を変えても、IX + d を指す (HL) の命令と同じ結果になる', () => {
    const problems: string[] = [];
    for (const { opcode, mnemonic } of definitions.filter(({ mnemonic: text }) => text.includes('+d)'))) {
      for (const [displacement, offset] of [
        [0x01, 1],
        [0x7F, 127],
        [0x80, -128],
        [0xFF, -1],
      ] as const) {
        const pointer = 0x8010;
        const indexValue = (pointer - offset) & 0xFFFF;
        // H / L を使う命令（LD H,(IX+d) など）のために、H / L は両方で同じにはできない
        // （プレフィックスなしの側では、ポインタでもある）。H / L を使わない命令だけを比べる
        if (/\b[HL]\b/.test(mnemonic)) {
          continue;
        }
        const base = { ...DISTINCT_STATE, F: 0x01 };
        const main = createTestMachine({
          origin: 0x0100,
          program: [opcode, 0x34],
          state: { ...base, H: pointer >> 8, L: pointer & 0xFF },
        });
        const indexed = createTestMachine({
          origin: 0x0100,
          program: [prefix, opcode, displacement, 0x34],
          state: { ...base, ...SENTINEL, [name]: indexValue },
        });
        load(main);
        load(indexed);
        const mainResult = main.step();
        const indexedResult = indexed.step();

        const mainAfter = main.state();
        const expected: CpuState = {
          ...mainAfter,
          ...SENTINEL,
          [name]: indexValue,
          PC: mainAfter.PC + 2,
          R: (mainAfter.R & 0x80) | ((mainAfter.R + 1) & 0x7F),
        };
        const label = `${mnemonic} d=${displacement.toString(16)}`;
        if (JSON.stringify(indexed.state()) !== JSON.stringify(expected)) {
          problems.push(`${label}: state differs`);
        }
        if (JSON.stringify(dataAccesses(indexedResult)) !== JSON.stringify(dataAccesses(mainResult))) {
          problems.push(`${label}: accesses differ`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe.each(VARIANTS)('$name のビット操作（プレフィックス $prefix CB）と、CB の (HL) の命令の突き合わせ', ({ name, prefix }) => {
  const table = prefix === 0xDD ? INSTRUCTION_SET.ddcb : INSTRUCTION_SET.fdcb;

  it('値・公開されているフラグ・メモリの読み書きが同じ。T ステートは +8', () => {
    const problems: string[] = [];
    let compared = 0;
    for (const { opcode, mnemonic } of table.defined()) {
      for (let value = 0; value <= 0xFF; value++) {
        for (const flags of [0x00, 0xFF]) {
          for (const [displacement, offset] of [
            [0x00, 0],
            [0x7F, 127],
            [0x80, -128],
          ] as const) {
            const pointer = 0x9000;
            const base = { ...DISTINCT_STATE, F: flags };
            const main = createTestMachine({
              origin: 0x0100,
              program: [0xCB, opcode],
              state: { ...base, H: pointer >> 8, L: pointer & 0xFF },
            });
            const indexed = createTestMachine({
              origin: 0x0100,
              program: [prefix, 0xCB, displacement, opcode],
              state: { ...base, ...SENTINEL, [name]: pointer - offset },
            });
            main.memory.load(pointer, [value]);
            indexed.memory.load(pointer, [value]);

            const mainResult = main.step();
            const indexedResult = indexed.step();
            compared += 1;

            const mainAfter = main.state();
            const indexedAfter = indexed.state();
            const label = `${mnemonic} value=${value.toString(16)} F=${flags.toString(16)} d=${displacement.toString(16)}`;

            // BIT のビット 5 / 3 だけは、決まりが違う（番地の上位バイト。alu のテストで確かめている）
            const mask = mnemonic.startsWith('BIT') ? 0xD7 : 0xFF;
            const expected: CpuState = {
              ...mainAfter,
              ...SENTINEL,
              [name]: pointer - offset,
              F: mainAfter.F & mask,
              PC: mainAfter.PC + 2,
            };
            if (JSON.stringify({ ...indexedAfter, F: indexedAfter.F & mask }) !== JSON.stringify(expected)) {
              problems.push(`${label}: state differs`);
            }
            if (JSON.stringify(dataAccesses(indexedResult)) !== JSON.stringify(dataAccesses(mainResult))) {
              problems.push(`${label}: accesses differ`);
            }
            if (indexedResult.tStates !== mainResult.tStates + 8) {
              problems.push(`${label}: tStates ${indexedResult.tStates} vs ${mainResult.tStates}`);
            }
          }
        }
      }
    }
    expect(compared).toBe(32 * 256 * 2 * 3);
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it('BIT b,(IX+d) のビット 5 / 3 は、番地（IX + d）の上位バイト', () => {
    for (const { opcode, mnemonic } of table.defined().filter(({ mnemonic: text }) => text.startsWith('BIT'))) {
      for (const [index, displacement, high] of [
        [0x2800, 0x00, 0x28],
        [0x27FF, 0x01, 0x28], // 変位を足して、上位バイトが変わる
        [0x2800, 0xFF, 0x27], // 変位を引いて、上位バイトが変わる
        [0x0000, 0x05, 0x00],
        [0xFFFF, 0x01, 0x00], // 16bit で一周する
      ] as const) {
        const machine = createTestMachine({
          program: [prefix, 0xCB, displacement, opcode],
          origin: 0x4000,
          state: { ...DISTINCT_STATE, [name]: index, F: 0x00 },
        });
        // 調べる値は、ビット 5 / 3 の立ち方が番地の上位バイトと逆になるもの
        const address = (index + (displacement >= 0x80 ? displacement - 0x100 : displacement)) & 0xFFFF;
        machine.memory.load(address, [~high & 0xFF]);
        machine.step();
        expect(machine.state().F & 0x28, `${mnemonic} ${name}=${index.toString(16)} d=${displacement}`).toBe(
          high & 0x28,
        );
      }
    }
  });
});
