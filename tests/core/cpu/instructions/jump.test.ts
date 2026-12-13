import { describe, expect, it } from 'vitest';
import { createMainOpcodeTable } from '../../../../src/core/cpu/instructions/index';
import { executeOne, expectedAfter } from '../../../helpers/instruction';
import { createTestMachine } from '../../../helpers/machine';
import type { TestMachine } from '../../../helpers/machine';

/** 命令を置くアドレス。0x0000 以外にして、相対・絶対の取り違えが現れるようにする。 */
const ORIGIN = 0x0100;

const ROM_RAM = [
  { start: 0x0000, size: 0x4000, kind: 'rom' as const },
  { start: 0x4000, size: 0xC000, kind: 'ram' as const },
];

/**
 * 条件 `cc`: 3bit のコード、見るフラグ、「そのフラグが立っているときに成立するか」。
 * Z80 マニュアルの表（NZ=0, Z=1, NC=2, C=3, PO=4, PE=5, P=6, M=7）。
 */
const CONDITIONS: readonly { name: string; code: number; flag: number; whenSet: boolean }[] = [
  { name: 'NZ', code: 0b000, flag: 0x40, whenSet: false },
  { name: 'Z', code: 0b001, flag: 0x40, whenSet: true },
  { name: 'NC', code: 0b010, flag: 0x01, whenSet: false },
  { name: 'C', code: 0b011, flag: 0x01, whenSet: true },
  { name: 'PO', code: 0b100, flag: 0x04, whenSet: false },
  { name: 'PE', code: 0b101, flag: 0x04, whenSet: true },
  { name: 'P', code: 0b110, flag: 0x80, whenSet: false },
  { name: 'M', code: 0b111, flag: 0x80, whenSet: true },
];

/**
 * 条件を成立させる（または不成立にする）F の値を 2 通り返す。
 *
 * 1 つは「見るフラグ以外がすべて 0」、もう 1 つは「見るフラグ以外がすべて 1」。
 * 両方で同じ結果になれば、その条件が対応するフラグ 1 つだけを見ていると分かる。
 */
function flagsFor(condition: { flag: number; whenSet: boolean }, taken: boolean): number[] {
  const flagMustBeSet = condition.whenSet === taken;
  return flagMustBeSet ? [condition.flag, 0xFF] : [0x00, 0xFF & ~condition.flag];
}

/** 成立・不成立の両方を並べる。 */
const BOTH = [
  { taken: true, label: '成立' },
  { taken: false, label: '不成立' },
] as const;

function withBoth<T>(items: readonly T[]): (T & { taken: boolean; label: string })[] {
  return items.flatMap((item) => BOTH.map((both) => ({ ...item, ...both })));
}

// ---------------------------------------------------------------------------
// オペコードの割り当て
// ---------------------------------------------------------------------------

describe('分岐: オペコードの割り当て', () => {
  const table = createMainOpcodeTable();

  it.each([
    { opcode: 0xC3, mnemonic: 'JP nn' },
    { opcode: 0xC2, mnemonic: 'JP NZ,nn' },
    { opcode: 0xCA, mnemonic: 'JP Z,nn' },
    { opcode: 0xD2, mnemonic: 'JP NC,nn' },
    { opcode: 0xDA, mnemonic: 'JP C,nn' },
    { opcode: 0xE2, mnemonic: 'JP PO,nn' },
    { opcode: 0xEA, mnemonic: 'JP PE,nn' },
    { opcode: 0xF2, mnemonic: 'JP P,nn' },
    { opcode: 0xFA, mnemonic: 'JP M,nn' },
    { opcode: 0xE9, mnemonic: 'JP (HL)' },
    { opcode: 0x18, mnemonic: 'JR e' },
    { opcode: 0x20, mnemonic: 'JR NZ,e' },
    { opcode: 0x28, mnemonic: 'JR Z,e' },
    { opcode: 0x30, mnemonic: 'JR NC,e' },
    { opcode: 0x38, mnemonic: 'JR C,e' },
    { opcode: 0xCD, mnemonic: 'CALL nn' },
    { opcode: 0xC4, mnemonic: 'CALL NZ,nn' },
    { opcode: 0xCC, mnemonic: 'CALL Z,nn' },
    { opcode: 0xD4, mnemonic: 'CALL NC,nn' },
    { opcode: 0xDC, mnemonic: 'CALL C,nn' },
    { opcode: 0xE4, mnemonic: 'CALL PO,nn' },
    { opcode: 0xEC, mnemonic: 'CALL PE,nn' },
    { opcode: 0xF4, mnemonic: 'CALL P,nn' },
    { opcode: 0xFC, mnemonic: 'CALL M,nn' },
    { opcode: 0xC9, mnemonic: 'RET' },
    { opcode: 0xC0, mnemonic: 'RET NZ' },
    { opcode: 0xC8, mnemonic: 'RET Z' },
    { opcode: 0xD0, mnemonic: 'RET NC' },
    { opcode: 0xD8, mnemonic: 'RET C' },
    { opcode: 0xE0, mnemonic: 'RET PO' },
    { opcode: 0xE8, mnemonic: 'RET PE' },
    { opcode: 0xF0, mnemonic: 'RET P' },
    { opcode: 0xF8, mnemonic: 'RET M' },
  ])('$mnemonic', ({ opcode, mnemonic }) => {
    expect(table.lookup(opcode)?.mnemonic).toBe(mnemonic);
  });

  it('分岐命令は 33 個', () => {
    const jumps = table
      .defined()
      .filter((definition) => /^(JP|JR|CALL|RET)\b/.test(definition.mnemonic));
    expect(jumps).toHaveLength(33);
  });

  it('JR の条件は NZ・Z・NC・C だけ（PO・PE・P・M は無い）', () => {
    const relative = table
      .defined()
      .map((definition) => definition.mnemonic)
      .filter((mnemonic) => mnemonic.startsWith('JR '));
    expect(relative).toEqual(['JR e', 'JR NZ,e', 'JR Z,e', 'JR NC,e', 'JR C,e']);
  });
});

// ---------------------------------------------------------------------------
// JP
// ---------------------------------------------------------------------------

describe('JP nn', () => {
  it('飛び先（下位バイトが先）を PC に入れ、10 T ステート', () => {
    const { before, after, result } = executeOne({
      origin: ORIGIN,
      program: [0xC3, 0x34, 0x12],
    });

    expect(after).toEqual(expectedAfter(before, 3, { PC: 0x1234 }));
    expect(result.tStates).toBe(10);
    expect(result.pc).toBe(ORIGIN);
    expect(result.bytes).toEqual([0xC3, 0x34, 0x12]);
    expect(result.memoryWrites).toEqual([]);
  });

  it('飛び先の両端（0x0000 と 0xFFFF）へ飛べる', () => {
    const bottom = executeOne({ origin: ORIGIN, program: [0xC3, 0x00, 0x00] });
    expect(bottom.after.PC).toBe(0x0000);
    const top = executeOne({ origin: ORIGIN, program: [0xC3, 0xFF, 0xFF] });
    expect(top.after.PC).toBe(0xFFFF);
  });

  it('自分自身へ飛ぶと、同じ命令を繰り返す', () => {
    const machine = createTestMachine({ origin: ORIGIN, program: [0xC3, 0x00, 0x01] });
    const results = machine.stepN(3);
    expect(results.map((result) => result.pc)).toEqual([ORIGIN, ORIGIN, ORIGIN]);
  });

  it('命令が 0xFFFF をまたぐと、飛び先の残りを 0x0000 から読む', () => {
    const { after } = executeOne({
      origin: 0xFFFE,
      program: [0xC3, 0x34],
      memory: { 0x0000: [0x12] },
    });
    expect(after.PC).toBe(0x1234);
  });
});

describe('JP cc,nn', () => {
  it.each(withBoth(CONDITIONS))(
    'JP $name,nn（$label）: 10 T ステート',
    ({ code, flag, whenSet, taken }) => {
      const opcode = 0xC2 | (code << 3);
      for (const flags of flagsFor({ flag, whenSet }, taken)) {
        const { before, after, result } = executeOne({
          origin: ORIGIN,
          program: [opcode, 0x34, 0x12],
          state: { F: flags },
        });

        // 成立なら飛び先へ、不成立なら次の命令へ。F を含め、ほかは変わらない
        expect(after).toEqual(expectedAfter(before, 3, taken ? { PC: 0x1234 } : {}));
        // JP cc は成立・不成立で T ステートが変わらない
        expect(result.tStates).toBe(10);
        // 不成立でも飛び先の 2 バイトは読み飛ばす
        expect(result.bytes).toEqual([opcode, 0x34, 0x12]);
      }
    },
  );
});

describe('JP (HL)', () => {
  it('HL の値を PC に入れ、4 T ステート。メモリは読まない', () => {
    const { before, after, result } = executeOne({
      origin: ORIGIN,
      program: [0xE9],
      // HL（0x8010）が指すメモリに別の値を置いても、そこへは飛ばない
      memory: { 0x8010: [0x34, 0x12] },
    });

    expect(after).toEqual(expectedAfter(before, 1, { PC: 0x8010 }));
    expect(result.tStates).toBe(4);
    expect(result.memoryReads).toEqual([{ address: ORIGIN, value: 0xE9, kind: 'fetch' }]);
  });

  it('H が上位、L が下位になる', () => {
    const { after } = executeOne({ origin: ORIGIN, program: [0xE9], state: { H: 0x12, L: 0x34 } });
    expect(after.PC).toBe(0x1234);
  });
});

// ---------------------------------------------------------------------------
// JR
// ---------------------------------------------------------------------------

describe('JR e', () => {
  it.each([
    { e: 0x00, displacement: 0 }, //    次の命令へ
    { e: 0x05, displacement: 5 }, //    前方
    { e: 0x7F, displacement: 127 }, //  前方の最大
    { e: 0xFE, displacement: -2 }, //   自分自身へ
    { e: 0xFB, displacement: -5 }, //   後方
    { e: 0x80, displacement: -128 }, // 後方の最大
  ])('e = $e は、次の命令のアドレスから $displacement だけ飛び、12 T ステート', ({ e, displacement }) => {
    const { before, after, result } = executeOne({ origin: ORIGIN, program: [0x18, e] });

    // 基準は変位バイトの次（ORIGIN + 2）
    expect(after).toEqual(expectedAfter(before, 2, { PC: ORIGIN + 2 + displacement }));
    expect(result.tStates).toBe(12);
    expect(result.bytes).toEqual([0x18, e]);
  });

  it('前方へ飛んで 0xFFFF を越えると、0x0000 側に折り返す', () => {
    const { after } = executeOne({ origin: 0xFFFC, program: [0x18, 0x05] });
    // 0xFFFE + 5 = 0x10003 → 0x0003
    expect(after.PC).toBe(0x0003);
  });

  it('後方へ飛んで 0x0000 を下回ると、0xFFFF 側に折り返す', () => {
    const { after } = executeOne({ origin: 0x0000, program: [0x18, 0xFB] });
    // 0x0002 - 5 = -3 → 0xFFFD
    expect(after.PC).toBe(0xFFFD);
  });

  it('命令が 0xFFFF をまたぐ場合も、基準は変位バイトの次（0x0000）', () => {
    const { after } = executeOne({
      origin: 0xFFFF,
      program: [0x18],
      memory: { 0x0000: [0x10] },
    });
    // 変位バイトは 0x0000 にあり、基準は 0x0001
    expect(after.PC).toBe(0x0011);
  });
});

describe('JR cc,e', () => {
  it.each(withBoth(CONDITIONS.slice(0, 4)))(
    'JR $name,e（$label）: 成立 12 / 不成立 7 T ステート',
    ({ code, flag, whenSet, taken }) => {
      const opcode = 0x20 | (code << 3);
      for (const flags of flagsFor({ flag, whenSet }, taken)) {
        for (const { e, displacement } of [
          { e: 0x10, displacement: 16 },
          { e: 0xF0, displacement: -16 },
        ]) {
          const { before, after, result } = executeOne({
            origin: ORIGIN,
            program: [opcode, e],
            state: { F: flags },
          });

          expect(after).toEqual(
            expectedAfter(before, 2, taken ? { PC: ORIGIN + 2 + displacement } : {}),
          );
          expect(result.tStates).toBe(taken ? 12 : 7);
          // 不成立でも変位の 1 バイトは読み飛ばす
          expect(result.bytes).toEqual([opcode, e]);
        }
      }
    },
  );
});

describe('JR cc,e: アドレスの折り返し', () => {
  it.each(CONDITIONS.slice(0, 4))(
    'JR $name,e: 成立して 0xFFFF を越えると 0x0000 側に、0x0000 を下回ると 0xFFFF 側に折り返す',
    ({ code, flag, whenSet }) => {
      const opcode = 0x20 | (code << 3);
      const [flags] = flagsFor({ flag, whenSet }, true);

      const forward = executeOne({
        origin: 0xFFFC,
        program: [opcode, 0x05],
        state: { F: flags },
      });
      // 0xFFFE + 5 = 0x10003 → 0x0003
      expect(forward.after.PC).toBe(0x0003);
      expect(forward.result.tStates).toBe(12);

      const backward = executeOne({
        origin: 0x0000,
        program: [opcode, 0xFB],
        state: { F: flags },
      });
      // 0x0002 - 5 = -3 → 0xFFFD
      expect(backward.after.PC).toBe(0xFFFD);
      expect(backward.result.tStates).toBe(12);
    },
  );

  it('不成立で命令がメモリの末尾にあると、PC は 0x0000 に戻る', () => {
    // JR Z,e を Z = 0 で実行（不成立）
    const { after, result } = executeOne({
      origin: 0xFFFE,
      program: [0x28, 0x10],
      state: { F: 0x00 },
    });
    expect(after.PC).toBe(0x0000);
    expect(result.tStates).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// CALL
// ---------------------------------------------------------------------------

describe('CALL nn', () => {
  it('戻り先（次の命令のアドレス）を積んでから飛び、17 T ステート', () => {
    const { machine, before, after, result } = executeOne({
      origin: ORIGIN,
      program: [0xCD, 0x34, 0x12],
      memory: { 0xEFFE: [0xAA, 0xBB] },
    });

    expect(after).toEqual(expectedAfter(before, 3, { PC: 0x1234, SP: 0xEFFE }));
    // 戻り先は 0x0103: 上位（0x01）が SP-1、下位（0x03）が SP-2
    expect(machine.memory.peek(0xEFFF)).toBe(0x01);
    expect(machine.memory.peek(0xEFFE)).toBe(0x03);
    expect(result.tStates).toBe(17);
    expect(result.bytes).toEqual([0xCD, 0x34, 0x12]);
    expect(result.memoryWrites).toEqual([
      { address: 0xEFFF, oldValue: 0xBB, newValue: 0x01, status: 'written' },
      { address: 0xEFFE, oldValue: 0xAA, newValue: 0x03, status: 'written' },
    ]);
  });

  it('命令がメモリの末尾にあると、戻り先は 0x0000 になる', () => {
    const { machine, after } = executeOne({
      origin: 0xFFFD,
      program: [0xCD, 0x34, 0x12],
      state: { SP: 0x9000 },
      memory: { 0x8FFE: [0xAA, 0xBB] },
    });
    expect(after.PC).toBe(0x1234);
    expect(machine.memory.peek(0x8FFF)).toBe(0x00);
    expect(machine.memory.peek(0x8FFE)).toBe(0x00);
  });

  it('SP = 0x0001 から積むと、0x0000 と 0xFFFF に書いて SP は 0xFFFF になる', () => {
    const { machine, after } = executeOne({
      origin: ORIGIN,
      program: [0xCD, 0x34, 0x12],
      state: { SP: 0x0001 },
    });
    expect(after.SP).toBe(0xFFFF);
    expect(machine.memory.peek(0x0000)).toBe(0x01);
    expect(machine.memory.peek(0xFFFF)).toBe(0x03);
  });

  it('スタックが ROM を指していると、戻り先は失われる（書き込みは rom-protected）', () => {
    const { machine, after, result } = executeOne({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [0xCD, 0x10, 0x80],
      state: { SP: 0x2000 },
    });
    expect(after.PC).toBe(0x8010);
    expect(after.SP).toBe(0x1FFE);
    expect(machine.memory.peek(0x1FFF)).toBe(0x00);
    expect(machine.memory.peek(0x1FFE)).toBe(0x00);
    expect(result.memoryWrites.map((write) => write.status)).toEqual([
      'rom-protected',
      'rom-protected',
    ]);
  });
});

describe('CALL cc,nn', () => {
  it.each(withBoth(CONDITIONS))(
    'CALL $name,nn（$label）: 成立 17 / 不成立 10 T ステート',
    ({ code, flag, whenSet, taken }) => {
      const opcode = 0xC4 | (code << 3);
      for (const flags of flagsFor({ flag, whenSet }, taken)) {
        const { machine, before, after, result } = executeOne({
          origin: ORIGIN,
          program: [opcode, 0x34, 0x12],
          state: { F: flags },
          memory: { 0xEFFE: [0xAA, 0xBB] },
        });

        expect(after).toEqual(
          expectedAfter(before, 3, taken ? { PC: 0x1234, SP: 0xEFFE } : {}),
        );
        expect(result.tStates).toBe(taken ? 17 : 10);
        expect(result.bytes).toEqual([opcode, 0x34, 0x12]);

        if (taken) {
          expect(machine.memory.peek(0xEFFF)).toBe(0x01);
          expect(machine.memory.peek(0xEFFE)).toBe(0x03);
          expect(result.memoryWrites).toHaveLength(2);
        } else {
          // 不成立ならスタックに触れない
          expect(machine.memory.peek(0xEFFF)).toBe(0xBB);
          expect(machine.memory.peek(0xEFFE)).toBe(0xAA);
          expect(result.memoryWrites).toEqual([]);
        }
      }
    },
  );
});

// ---------------------------------------------------------------------------
// RET
// ---------------------------------------------------------------------------

describe('RET', () => {
  it('スタックから戻り先（下位バイトが先）を取り出して PC に入れ、10 T ステート', () => {
    const { before, after, result } = executeOne({
      origin: ORIGIN,
      program: [0xC9],
      memory: { 0xF000: [0x34, 0x12] },
    });

    expect(after).toEqual(expectedAfter(before, 1, { PC: 0x1234, SP: 0xF002 }));
    expect(result.tStates).toBe(10);
    expect(result.memoryReads).toEqual([
      { address: ORIGIN, value: 0xC9, kind: 'fetch' },
      { address: 0xF000, value: 0x34, kind: 'data' },
      { address: 0xF001, value: 0x12, kind: 'data' },
    ]);
    expect(result.memoryWrites).toEqual([]);
  });

  it('SP = 0xFFFF から取り出すと、上位は 0x0000 から読み、SP は 0x0001 になる', () => {
    const { after } = executeOne({
      origin: ORIGIN,
      program: [0xC9],
      state: { SP: 0xFFFF },
      memory: { 0xFFFF: [0x34], 0x0000: [0x12] },
    });
    expect(after.PC).toBe(0x1234);
    expect(after.SP).toBe(0x0001);
  });
});

describe('RET cc', () => {
  it.each(withBoth(CONDITIONS))(
    'RET $name（$label）: 成立 11 / 不成立 5 T ステート',
    ({ code, flag, whenSet, taken }) => {
      const opcode = 0xC0 | (code << 3);
      for (const flags of flagsFor({ flag, whenSet }, taken)) {
        const { before, after, result } = executeOne({
          origin: ORIGIN,
          program: [opcode],
          state: { F: flags },
          memory: { 0xF000: [0x34, 0x12] },
        });

        expect(after).toEqual(
          expectedAfter(before, 1, taken ? { PC: 0x1234, SP: 0xF002 } : {}),
        );
        expect(result.tStates).toBe(taken ? 11 : 5);
        // 不成立ならスタックを読まない（オペコードの取り出しだけ）
        expect(result.memoryReads).toHaveLength(taken ? 3 : 1);
      }
    },
  );
});

// ---------------------------------------------------------------------------
// フラグ
// ---------------------------------------------------------------------------

describe('分岐: フラグ', () => {
  it('33 命令すべてが、成立・不成立にかかわらず F を変えない', () => {
    const table = createMainOpcodeTable();
    const jumps = table
      .defined()
      .filter((definition) => /^(JP|JR|CALL|RET)\b/.test(definition.mnemonic));
    expect(jumps).toHaveLength(33);

    const changed: string[] = [];
    for (const { opcode, mnemonic } of jumps) {
      for (const flags of [0x00, 0xFF, 0x55, 0xAA]) {
        const { after, result } = executeOne({
          origin: ORIGIN,
          program: [opcode, 0x10, 0x20],
          state: { F: flags },
          memory: { 0xF000: [0x00, 0x30] },
        });
        if (after.F !== flags || result.changedFlags !== 0x00) {
          changed.push(`${mnemonic} (F=${flags.toString(16)})`);
        }
      }
    }
    expect(changed).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 結合: ループ
// ---------------------------------------------------------------------------

describe('ループ', () => {
  it('JR NZ で 5 から 1 までを合計する（成立 4 回・不成立 1 回の T ステート）', () => {
    const machine = createTestMachine({
      program: [
        0x3E, 0x00, // 0000: LD A,0
        0x06, 0x05, // 0002: LD B,5
        0x80, //       0004: ADD A,B        ← loop
        0x05, //       0005: DEC B
        0x20, 0xFC, // 0006: JR NZ,loop     （0x0008 - 4 = 0x0004）
        0x76, //       0008: HALT
      ],
    });

    const summary = machine.runUntilHalt();

    expect(machine.state().A).toBe(15);
    expect(machine.state().B).toBe(0);
    // LD ×2、ループ本体 3 命令 × 5 回、HALT
    expect(summary.steps).toBe(2 + 3 * 5 + 1);
    // LD r,n 7 ×2 / (ADD 4 + DEC 4) ×5 / JR 成立 12 ×4 + 不成立 7 ×1 / HALT 4
    expect(summary.tStates).toBe(7 * 2 + (4 + 4) * 5 + 12 * 4 + 7 * 1 + 4);
  });

  it('JP NZ とポインタで、配列の合計を求める', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x00, 0x90, // 0000: LD HL,0x9000
        0x06, 0x04, //       0003: LD B,4
        0xAF, //             0005: XOR A
        0x86, //             0006: ADD A,(HL)     ← loop
        0x23, //             0007: INC HL
        0x05, //             0008: DEC B
        0xC2, 0x06, 0x00, // 0009: JP NZ,loop
        0x32, 0x10, 0x90, // 000C: LD (0x9010),A
        0x76, //             000F: HALT
      ],
    });
    machine.memory.load(0x9000, [0x11, 0x22, 0x33, 0x44]);

    const summary = machine.runUntilHalt();

    expect(machine.state().A).toBe(0xAA);
    expect(machine.memory.peek(0x9010)).toBe(0xAA);
    const state = machine.state();
    expect([state.H, state.L]).toEqual([0x90, 0x04]);
    // 準備 3 命令、ループ本体 4 命令 × 4 回、後始末 2 命令
    expect(summary.steps).toBe(3 + 4 * 4 + 2);
    // LD HL,nn 10 / LD B,n 7 / XOR A 4 / (ADD A,(HL) 7 + INC HL 6 + DEC B 4 + JP 10) ×4 /
    // LD (nn),A 13 / HALT 4
    expect(summary.tStates).toBe(10 + 7 + 4 + (7 + 6 + 4 + 10) * 4 + 13 + 4);
  });

  it('CP と JR NC で、2 つの値の大きいほうを選ぶ', () => {
    const max = (a: number, b: number): number => {
      const machine = createTestMachine({
        program: [
          0x3E, a, //    0000: LD A,a
          0x06, b, //    0002: LD B,b
          0xB8, //       0004: CP B
          0x30, 0x01, // 0005: JR NC,done     A >= B なら飛ぶ
          0x78, //       0007: LD A,B
          0x76, //       0008: HALT           ← done
        ],
      });
      machine.runUntilHalt();
      return machine.state().A;
    };

    expect(max(3, 5)).toBe(5);
    expect(max(5, 3)).toBe(5);
    expect(max(4, 4)).toBe(4);
    expect(max(0x00, 0xFF)).toBe(0xFF); // 符号なしの比較
  });

  it('止まらないループは、runUntilHalt が上限で検出する', () => {
    const jrSelf = createTestMachine({ program: [0x18, 0xFE] }); // JR -2
    expect(() => jrSelf.runUntilHalt(1000)).toThrow(/did not halt within 1000 steps/);
    expect(jrSelf.state().PC).toBe(0x0000);

    const jpSelf = createTestMachine({ program: [0xC3, 0x00, 0x00] }); // JP 0x0000
    expect(() => jpSelf.runUntilHalt(1000)).toThrow(/did not halt/);
  });

  it('JP (HL) で、レジスタに入れたアドレスへ飛ぶ', () => {
    const machine = createTestMachine({
      program: [
        0x21, 0x10, 0x00, // 0000: LD HL,0x0010
        0xE9, //             0003: JP (HL)
        0x76, //             0004: HALT（ここは通らない）
      ],
    });
    machine.memory.load(0x0010, [0x3E, 0x99, 0x76]); // LD A,0x99 / HALT

    machine.runUntilHalt();

    expect(machine.state().A).toBe(0x99);
    expect(machine.state().PC).toBe(0x0013);
  });
});

// ---------------------------------------------------------------------------
// 結合: サブルーチン
// ---------------------------------------------------------------------------

/** アドレスごとのバイト列をメモリへ置いたマシンを作る。PC は 0x0000 から。 */
function machineWith(blocks: Readonly<Record<number, readonly number[]>>): TestMachine {
  const machine = createTestMachine();
  for (const [address, bytes] of Object.entries(blocks)) {
    machine.memory.load(Number(address), bytes);
  }
  return machine;
}

describe('サブルーチン', () => {
  it('CALL と RET の入れ子: 呼んだ順と逆の順に戻り、SP も元に戻る', () => {
    const machine = machineWith({
      0x0000: [
        0x31, 0x00, 0x90, // 0000: LD SP,0x9000
        0x3E, 0x01, //       0003: LD A,0x01
        0xCD, 0x10, 0x00, // 0005: CALL outer
        0x76, //             0008: HALT
      ],
      0x0010: [
        0xC6, 0x10, //       0010: ADD A,0x10     ← outer
        0xCD, 0x20, 0x00, // 0012: CALL inner
        0xC6, 0x10, //       0015: ADD A,0x10
        0xC9, //             0017: RET
      ],
      0x0020: [
        0xC6, 0x01, //       0020: ADD A,0x01     ← inner
        0xC9, //             0022: RET
      ],
    });

    // 正しく動けば 10 命令で止まる。戻り先が壊れても固まらないよう、上限を付ける。
    const results = [];
    for (let i = 0; i < 100; i++) {
      const result = machine.step();
      results.push(result);
      if (result.halted) {
        break;
      }
    }

    // 実行した命令のアドレスの並び
    expect(results.map((result) => result.pc)).toEqual([
      0x0000, 0x0003, 0x0005, // main
      0x0010, 0x0012, //         outer の前半
      0x0020, 0x0022, //         inner
      0x0015, 0x0017, //         outer の後半
      0x0008, //                 main に戻って HALT
    ]);

    // SP の動き（変わった step だけ）
    const spChanges = results.flatMap((result) =>
      result.stateChanges.filter((change) => change.key === 'SP').map((change) => change.newValue),
    );
    expect(spChanges).toEqual([
      0x9000, // LD SP,nn
      0x8FFE, // CALL outer
      0x8FFC, // CALL inner
      0x8FFE, // RET（inner から）
      0x9000, // RET（outer から）
    ]);

    expect(machine.state().A).toBe(0x01 + 0x10 + 0x01 + 0x10);
    expect(machine.state().SP).toBe(0x9000);

    // スタックに残った戻り先: outer への呼び出しは 0x0008、inner への呼び出しは 0x0015
    expect([machine.memory.peek(0x8FFE), machine.memory.peek(0x8FFF)]).toEqual([0x08, 0x00]);
    expect([machine.memory.peek(0x8FFC), machine.memory.peek(0x8FFD)]).toEqual([0x15, 0x00]);

    // LD SP,nn 10 / LD A,n 7 / CALL 17 ×2 / ADD A,n 7 ×3 / RET 10 ×2 / HALT 4
    const total = results.reduce((sum, result) => sum + result.tStates, 0);
    expect(total).toBe(10 + 7 + 17 * 2 + 7 * 3 + 10 * 2 + 4);
  });

  it('サブルーチンの中で PUSH / POP すれば、呼び出し側のレジスタが保たれる', () => {
    const machine = machineWith({
      0x0000: [
        0x31, 0x00, 0x90, // 0000: LD SP,0x9000
        0x01, 0x34, 0x12, // 0003: LD BC,0x1234
        0xCD, 0x10, 0x00, // 0006: CALL sub
        0x76, //             0009: HALT
      ],
      0x0010: [
        0xC5, //             0010: PUSH BC        ← sub
        0x01, 0x00, 0x00, // 0011: LD BC,0x0000
        0x3E, 0x77, //       0014: LD A,0x77
        0xC1, //             0016: POP BC
        0xC9, //             0017: RET
      ],
    });

    machine.runUntilHalt();

    const state = machine.state();
    expect([state.B, state.C]).toEqual([0x12, 0x34]);
    expect(state.A).toBe(0x77);
    expect(state.SP).toBe(0x9000);
    expect(state.PC).toBe(0x000A);
  });

  it('RET cc: 条件が成立すれば途中で戻る（絶対値を求めるサブルーチン）', () => {
    const run = (value: number) => {
      const machine = machineWith({
        0x0000: [
          0x31, 0x00, 0x90, // 0000: LD SP,0x9000
          0x3E, value, //      0003: LD A,value
          0xCD, 0x10, 0x00, // 0005: CALL abs
          0x76, //             0008: HALT
        ],
        0x0010: [
          0xB7, // 0010: OR A          ← abs: A の符号を S に反映
          0xF0, // 0011: RET P         正ならそのまま戻る
          0x47, // 0012: LD B,A
          0xAF, // 0013: XOR A
          0x90, // 0014: SUB B         A = 0 - A
          0xC9, // 0015: RET
        ],
      });
      const summary = machine.runUntilHalt();
      return { a: machine.state().A, sp: machine.state().SP, tStates: summary.tStates };
    };

    // 正の値: RET P が成立（11 T ステート）
    // LD SP,nn 10 / LD A,n 7 / CALL 17 / OR A 4 / RET P 成立 11 / HALT 4
    expect(run(0x05)).toEqual({ a: 0x05, sp: 0x9000, tStates: 10 + 7 + 17 + 4 + 11 + 4 });

    // 負の値（-5）: RET P が不成立（5 T ステート）で先へ進む
    // … / RET P 不成立 5 / LD B,A 4 / XOR A 4 / SUB B 4 / RET 10 / HALT 4
    expect(run(0xFB)).toEqual({
      a: 0x05,
      sp: 0x9000,
      tStates: 10 + 7 + 17 + 4 + 5 + 4 + 4 + 4 + 10 + 4,
    });
  });

  it('CALL cc: 条件が成立したときだけ呼ぶ（10 以上なら 10 を引く）', () => {
    const run = (value: number) => {
      const machine = machineWith({
        0x0000: [
          0x31, 0x00, 0x90, // 0000: LD SP,0x9000
          0x3E, value, //      0003: LD A,value
          0xFE, 0x0A, //       0005: CP 10
          0xD4, 0x10, 0x00, // 0007: CALL NC,sub    A >= 10 なら呼ぶ
          0x76, //             000A: HALT
        ],
        0x0010: [
          0xD6, 0x0A, //       0010: SUB 10         ← sub
          0xC9, //             0012: RET
        ],
      });
      const summary = machine.runUntilHalt();
      return {
        a: machine.state().A,
        tStates: summary.tStates,
        stackTouched: machine.memory.peek(0x8FFE) !== 0x00 || machine.memory.peek(0x8FFF) !== 0x00,
      };
    };

    // 15: 呼ぶ。LD SP,nn 10 / LD A,n 7 / CP n 7 / CALL 成立 17 / SUB n 7 / RET 10 / HALT 4
    expect(run(15)).toEqual({ a: 5, tStates: 10 + 7 + 7 + 17 + 7 + 10 + 4, stackTouched: true });
    // 3: 呼ばない。… / CALL 不成立 10 / HALT 4
    expect(run(3)).toEqual({ a: 3, tStates: 10 + 7 + 7 + 10 + 4, stackTouched: false });
    // 10: 境界。等しい場合も C は立たないので呼ぶ
    expect(run(10).a).toBe(0);
  });

  it('スタックが ROM を指していると、RET は ROM の内容を戻り先として読む', () => {
    const machine = createTestMachine({
      origin: 0x8000,
      regions: ROM_RAM,
      program: [
        0x31, 0x00, 0x20, // 8000: LD SP,0x2000（ROM の中）
        0xCD, 0x10, 0x80, // 8003: CALL 0x8010    戻り先 0x8006 は書けない
        0x76, //             8006: HALT（ここには戻らない）
      ],
    });
    machine.memory.load(0x8010, [0xC9]); //         8010: RET
    machine.memory.load(0x1FFE, [0x00, 0x90]); //   ROM に元からある値: 0x9000
    machine.memory.load(0x9000, [0x76]); //         9000: HALT

    machine.runUntilHalt();

    expect(machine.state().PC).toBe(0x9001);
    expect(machine.state().SP).toBe(0x2000);
  });
});
