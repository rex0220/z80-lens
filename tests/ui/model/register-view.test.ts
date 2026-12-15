import { describe, expect, it } from 'vitest';
import {
  CPU_STATE_KEYS,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  REGISTER_LABELS,
  createResetState,
} from '../../../src/core';
import type { CpuState, CpuStateKey, StepResult } from '../../../src/core';
import { ja } from '../../../src/ui/i18n/ja';
import {
  INT_LINE_LABEL,
  buildFlagBadges,
  buildRegisterGroups,
  buildStatusItems,
} from '../../../src/ui/model/register-view';

/** 直前の命令の結果。`keys` のレジスタが変わり、`changedFlags` のフラグが変わったことにする。 */
function stepWith(keys: readonly CpuStateKey[], changedFlags = 0): StepResult {
  return {
    status: 'executed',
    interrupt: undefined,
    pc: 0x0000,
    bytes: [0x00],
    tStates: 4,
    halted: false,
    stateChanges: keys.map((key) => ({ key, oldValue: 0, newValue: 1 })),
    changedFlags,
    memoryReads: [],
    memoryWrites: [],
    ioEvents: [],
  };
}

/** すべてのレジスタに、互いに違う値を入れた状態。 */
function distinctState(): CpuState {
  return {
    ...createResetState(),
    A: 0x01,
    F: 0x02,
    B: 0x03,
    C: 0x04,
    D: 0x05,
    E: 0x06,
    H: 0x07,
    L: 0x08,
    A_: 0x11,
    F_: 0x12,
    B_: 0x13,
    C_: 0x14,
    D_: 0x15,
    E_: 0x16,
    H_: 0x17,
    L_: 0x18,
    IX: 0x2122,
    IY: 0x2324,
    SP: 0x2526,
    PC: 0x2728,
    I: 0x31,
    R: 0x32,
  };
}

function labelsOf(cpu: CpuState, lastStep?: StepResult): string[][] {
  return buildRegisterGroups(cpu, lastStep, ja.registerGroups).map(({ rows }) => rows.map(({ label }) => label));
}

function changedLabels(cpu: CpuState, lastStep?: StepResult): string[] {
  return buildRegisterGroups(cpu, lastStep, ja.registerGroups)
    .flatMap(({ rows }) => rows)
    .filter(({ changed }) => changed)
    .map(({ label }) => label);
}

describe('buildRegisterGroups', () => {
  it('主レジスタ・裏レジスタ・16bit・特殊の 4 組を、この順に出す', () => {
    const groups = buildRegisterGroups(createResetState(), undefined, ja.registerGroups);
    expect(groups.map(({ id }) => id)).toEqual(['main', 'shadow', 'wide', 'special']);
    expect(groups.every(({ title }) => title.length > 0)).toBe(true);
    expect(new Set(groups.map(({ title }) => title)).size).toBe(4);
  });

  it('並び順は Z80 のマニュアルの表記どおり', () => {
    expect(labelsOf(createResetState())).toEqual([
      ['A', 'F', 'B', 'C', 'D', 'E', 'H', 'L'],
      ["A'", "F'", "B'", "C'", "D'", "E'", "H'", "L'"],
      ['BC', 'DE', 'HL', 'IX', 'IY', 'SP', 'PC'],
      ['I', 'R'],
    ]);
  });

  it('それぞれの値とビット幅', () => {
    const groups = buildRegisterGroups(distinctState(), undefined, ja.registerGroups);
    expect(groups.map(({ rows }) => rows.map(({ value, bits }) => [value, bits]))).toEqual([
      [
        [0x01, 8],
        [0x02, 8],
        [0x03, 8],
        [0x04, 8],
        [0x05, 8],
        [0x06, 8],
        [0x07, 8],
        [0x08, 8],
      ],
      [
        [0x11, 8],
        [0x12, 8],
        [0x13, 8],
        [0x14, 8],
        [0x15, 8],
        [0x16, 8],
        [0x17, 8],
        [0x18, 8],
      ],
      [
        [0x0304, 16],
        [0x0506, 16],
        [0x0708, 16],
        [0x2122, 16],
        [0x2324, 16],
        [0x2526, 16],
        [0x2728, 16],
      ],
      [
        [0x31, 8],
        [0x32, 8],
      ],
    ]);
  });

  it('組にした 16bit は、上位が B・D・H、下位が C・E・L', () => {
    const cpu = { ...createResetState(), B: 0xFF, C: 0x00, D: 0x00, E: 0xFF, H: 0x80, L: 0x01 };
    const wide = buildRegisterGroups(cpu, undefined, ja.registerGroups)[2];
    expect(wide?.rows.slice(0, 3).map(({ value }) => value)).toEqual([0xFF00, 0x00FF, 0x8001]);
  });

  it('リセット直後の値', () => {
    const groups = buildRegisterGroups(createResetState(), undefined, ja.registerGroups);
    const values = Object.fromEntries(
      groups.flatMap(({ rows }) => rows.map(({ label, value }) => [label, value])),
    );
    expect(values).toMatchObject({ A: 0xFF, F: 0xFF, B: 0x00, SP: 0xFFFF, PC: 0x0000, "A'": 0x00 });
  });

  it('直前の命令が無ければ、どれも強調しない', () => {
    expect(changedLabels(distinctState())).toEqual([]);
    expect(changedLabels(distinctState(), stepWith([]))).toEqual([]);
  });

  it.each([
    ['A', ['A']],
    ['F', ['F']],
    ['A_', ["A'"]],
    ['L_', ["L'"]],
    ['IX', ['IX']],
    ['IY', ['IY']],
    ['SP', ['SP']],
    ['PC', ['PC']],
    ['I', ['I']],
    ['R', ['R']],
  ] as const)('%s が変わったら、%j だけを強調する', (key, expected) => {
    expect(changedLabels(distinctState(), stepWith([key]))).toEqual(expected);
  });

  it.each([
    ['B', ['B', 'BC']],
    ['C', ['C', 'BC']],
    ['D', ['D', 'DE']],
    ['E', ['E', 'DE']],
    ['H', ['H', 'HL']],
    ['L', ['L', 'HL']],
  ] as const)('%s が変わったら、組にした 16bit も強調する（%j）', (key, expected) => {
    expect(changedLabels(distinctState(), stepWith([key]))).toEqual(expected);
  });

  it('裏レジスタが変わっても、表の 16bit の組は強調しない', () => {
    expect(changedLabels(distinctState(), stepWith(['B_', 'C_', 'H_']))).toEqual(["B'", "C'", "H'"]);
  });

  it('複数が変わったら、すべて強調する（EXX の例）', () => {
    const keys = ['B', 'C', 'D', 'E', 'H', 'L', 'B_', 'C_', 'D_', 'E_', 'H_', 'L_', 'PC', 'R'] as const;
    expect(changedLabels(distinctState(), stepWith(keys))).toEqual([
      'B',
      'C',
      'D',
      'E',
      'H',
      'L',
      "B'",
      "C'",
      "D'",
      "E'",
      "H'",
      "L'",
      'BC',
      'DE',
      'HL',
      'PC',
      'R',
    ]);
  });

  it('レジスタではない状態（IFF1 など）が変わっても、レジスタは強調しない', () => {
    expect(changedLabels(distinctState(), stepWith(['IFF1', 'IFF2', 'IM', 'halted']))).toEqual([]);
  });

  it('CPU の状態が、レジスタか状態表示のどちらかに 1 回ずつ出ている（状態表示には、ほかに INT の線がある）', () => {
    const cpu = createResetState();
    const registers = buildRegisterGroups(cpu, undefined, ja.registerGroups)
      .flatMap(({ rows }) => rows)
      .map(({ label }) => label)
      .filter((label) => !['BC', 'DE', 'HL'].includes(label));
    const statuses = buildStatusItems(cpu, undefined, false, ja.statusItems)
      .map(({ label }) => label)
      .filter((label) => label !== INT_LINE_LABEL);
    const shown = [...registers, ...statuses];
    expect(shown.length).toBe(CPU_STATE_KEYS.length);
    expect(new Set(shown).size).toBe(shown.length);
    expect(shown.sort()).toEqual(CPU_STATE_KEYS.map((key) => REGISTER_LABELS[key]).sort());
  });
});

describe('buildStatusItems', () => {
  it('IFF1・IFF2・IM・HALT・INT・EI delay・NMI pending の順。どれにも説明が付く', () => {
    const items = buildStatusItems(createResetState(), undefined, false, ja.statusItems);
    expect(items.map(({ label, text, changed }) => ({ label, text, changed }))).toEqual([
      { label: 'IFF1', text: '0', changed: false },
      { label: 'IFF2', text: '0', changed: false },
      { label: 'IM', text: '0', changed: false },
      { label: 'HALT', text: '0', changed: false },
      { label: 'INT', text: '0', changed: false },
      { label: 'EI delay', text: '0', changed: false },
      { label: 'NMI pending', text: '0', changed: false },
    ]);
    expect(INT_LINE_LABEL).toBe('INT');
    for (const { description } of items) {
      expect(description.length).toBeGreaterThan(10);
    }
    expect(new Set(items.map(({ description }) => description)).size).toBe(items.length);
  });

  it('値を 0 / 1 と割り込みモードの番号で出す', () => {
    const cpu: CpuState = {
      ...createResetState(),
      IFF1: true,
      IFF2: false,
      IM: 2,
      halted: true,
      eiDelay: true,
      nmiPending: false,
    };
    expect(buildStatusItems(cpu, undefined, true, ja.statusItems).map(({ text }) => text)).toEqual([
      '1', '0', '2', '1', '1', '1', '0',
    ]);
    const other: CpuState = { ...createResetState(), eiDelay: false, nmiPending: true };
    expect(buildStatusItems(other, undefined, false, ja.statusItems).map(({ text }) => text).slice(4)).toEqual(['0', '0', '1']);
  });

  it('INT の線は、CPU の状態と関係なく、渡した値を出す', () => {
    for (const requested of [false, true]) {
      for (const iff1 of [false, true]) {
        const cpu: CpuState = { ...createResetState(), IFF1: iff1 };
        const line = buildStatusItems(cpu, undefined, requested, ja.statusItems).find(({ label }) => label === 'INT');
        expect(line?.text).toBe(requested ? '1' : '0');
      }
    }
  });

  it.each([
    ['IFF1', 'IFF1'],
    ['IFF2', 'IFF2'],
    ['IM', 'IM'],
    ['halted', 'HALT'],
    ['eiDelay', 'EI delay'],
    ['nmiPending', 'NMI pending'],
  ] as const)('%s が変わったら、%s だけを強調する', (key, label) => {
    const items = buildStatusItems(createResetState(), stepWith([key]), true, ja.statusItems);
    expect(items.filter(({ changed }) => changed).map((item) => item.label)).toEqual([label]);
  });

  it('レジスタが変わっても強調しない。INT の線は強調しない（CPU の状態の変化ではない）', () => {
    const items = buildStatusItems(createResetState(), stepWith(['A', 'F', 'PC', 'I', 'R']), true, ja.statusItems);
    expect(items.some(({ changed }) => changed)).toBe(false);
  });
});

describe('buildFlagBadges', () => {
  it('S Z H P/V N C の順に、F のビットと対応する', () => {
    const badges = buildFlagBadges(createResetState(), undefined, ja.flags);
    expect(badges.map(({ name, mask }) => [name, mask])).toEqual([
      ['S', FLAG_S],
      ['Z', FLAG_Z],
      ['H', FLAG_H],
      ['P/V', FLAG_PV],
      ['N', FLAG_N],
      ['C', FLAG_C],
    ]);
    expect(badges.map(({ mask }) => mask)).toEqual([0x80, 0x40, 0x10, 0x04, 0x02, 0x01]);
  });

  it('説明がそれぞれにあり、重複しない', () => {
    const badges = buildFlagBadges(createResetState(), undefined, ja.flags);
    expect(badges.every(({ description }) => description.length > 0)).toBe(true);
    expect(new Set(badges.map(({ description }) => description)).size).toBe(6);
  });

  it('H の説明は、8bit の演算と 16bit の加算の両方に合う（ADD HL,rr は bit 11 からの桁上がり）', () => {
    const h = buildFlagBadges(createResetState(), undefined, ja.flags).find(({ name }) => name === 'H');
    expect(h?.description).toBe(
      'ハーフキャリー（Half carry）: 下位 4 ビットからの桁上がり・桁借り（16bit の加減算では下位 12 ビットから）',
    );
  });

  it.each([
    [0x00, []],
    [0xFF, ['S', 'Z', 'H', 'P/V', 'N', 'C']],
    [0x80, ['S']],
    [0x40, ['Z']],
    [0x10, ['H']],
    [0x04, ['P/V']],
    [0x02, ['N']],
    [0x01, ['C']],
    [0x28, []],
    [0x45, ['Z', 'P/V', 'C']],
  ])('F = %i のとき立っているのは %j（未定義のビット 5・3 はバッジにしない）', (f, expected) => {
    const badges = buildFlagBadges({ ...createResetState(), F: f }, undefined, ja.flags);
    expect(badges.filter(({ on }) => on).map(({ name }) => name)).toEqual(expected);
  });

  it('直前の命令が無ければ、どれも強調しない', () => {
    const badges = buildFlagBadges(createResetState(), undefined, ja.flags);
    expect(badges.some(({ changed }) => changed)).toBe(false);
  });

  it.each([
    [FLAG_S, ['S']],
    [FLAG_Z, ['Z']],
    [FLAG_H, ['H']],
    [FLAG_PV, ['P/V']],
    [FLAG_N, ['N']],
    [FLAG_C, ['C']],
    [FLAG_Z | FLAG_C, ['Z', 'C']],
    [0xFF, ['S', 'Z', 'H', 'P/V', 'N', 'C']],
    [0x28, []],
    [0x00, []],
  ])('変化したビットが %i なら、強調するのは %j', (changedFlags, expected) => {
    const badges = buildFlagBadges(createResetState(), stepWith(['F'], changedFlags), ja.flags);
    expect(badges.filter(({ changed }) => changed).map(({ name }) => name)).toEqual(expected);
  });

  it('強調は「変化した」ことで、「立っている」こととは別', () => {
    // Z が 1 → 0 に変わった: 立ってはいないが、強調する。
    const badges = buildFlagBadges({ ...createResetState(), F: FLAG_C }, stepWith(['F'], FLAG_Z), ja.flags);
    expect(badges.find(({ name }) => name === 'Z')).toMatchObject({ on: false, changed: true });
    expect(badges.find(({ name }) => name === 'C')).toMatchObject({ on: true, changed: false });
  });
});
