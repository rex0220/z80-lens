import { describe, expect, it } from 'vitest';
import { PACKED_STATE_LENGTH, createResetState, packState } from '../../../src/core/cpu/state';
import type { CpuState } from '../../../src/core/cpu/state';
import { diffPackedState } from '../../../src/core/cpu/step-result';

/** 2 つの状態を詰めてから比べる。 */
function diffState(before: CpuState, after: CpuState) {
  const packedBefore = new Uint16Array(PACKED_STATE_LENGTH);
  const packedAfter = new Uint16Array(PACKED_STATE_LENGTH);
  packState(before, packedBefore, 0);
  packState(after, packedAfter, 0);
  return diffPackedState(packedBefore, 0, packedAfter, 0);
}

describe('diffPackedState', () => {
  it('同じ状態なら空', () => {
    expect(diffState(createResetState(), createResetState())).toEqual([]);
  });

  it('変わったフィールドだけを、旧値と新値つきで返す', () => {
    const before = createResetState();
    const after = { ...before, A: 0x12, PC: 0x0003 };
    expect(diffState(before, after)).toEqual([
      { key: 'A', oldValue: 0xFF, newValue: 0x12 },
      { key: 'PC', oldValue: 0x0000, newValue: 0x0003 },
    ]);
  });

  it('CPU_STATE_KEYS の順に並べる', () => {
    const before = createResetState();
    const after = { ...before, R: 0x01, L_: 0x02, SP: 0x1234, B: 0x03, halted: true };
    expect(diffState(before, after).map((change) => change.key)).toEqual([
      'B',
      'L_',
      'SP',
      'R',
      'halted',
    ]);
  });

  it('真偽値のフィールドは 0 / 1 で表す', () => {
    const before = createResetState();
    const after = { ...before, IFF1: true, halted: true };
    expect(diffState(before, after)).toEqual([
      { key: 'IFF1', oldValue: 0, newValue: 1 },
      { key: 'halted', oldValue: 0, newValue: 1 },
    ]);
    expect(diffState(after, before)).toEqual([
      { key: 'IFF1', oldValue: 1, newValue: 0 },
      { key: 'halted', oldValue: 1, newValue: 0 },
    ]);
  });

  it('IM の変化を返す', () => {
    const before = createResetState();
    const after = { ...before, IM: 2 as const };
    expect(diffState(before, after)).toEqual([{ key: 'IM', oldValue: 0, newValue: 2 }]);
  });

  it('全フィールドが変わっていれば全フィールドを返す', () => {
    const before = createResetState();
    const after = {
      ...before,
      ...{ A: 0x01, F: 0x02, B: 0x03, C: 0x04, D: 0x05, E: 0x06, H: 0x07, L: 0x08 },
      ...{ A_: 0x11, F_: 0x12, B_: 0x13, C_: 0x14, D_: 0x15, E_: 0x16, H_: 0x17, L_: 0x18 },
      ...{ IX: 0x1111, IY: 0x2222, SP: 0x3333, PC: 0x4444, I: 0x21, R: 0x22 },
      ...{ IFF1: true, IFF2: true, IM: 1 as const, halted: true, eiDelay: true, nmiPending: true },
    };
    expect(diffState(before, after)).toHaveLength(Object.keys(before).length);
    expect(Object.keys(before)).toHaveLength(28);
  });
});

describe('diffPackedState: 配列の途中に詰めた状態', () => {
  it('それぞれの offset から読む（履歴のリングの中の 2 件を比べる使い方）', () => {
    const before = createResetState();
    const after = { ...before, A: 0x12, SP: 0x8000, halted: true };
    const ring = new Uint16Array(PACKED_STATE_LENGTH * 3).fill(0xAAAA);
    packState(after, ring, 0);
    packState(before, ring, PACKED_STATE_LENGTH * 2);

    expect(diffPackedState(ring, PACKED_STATE_LENGTH * 2, ring, 0)).toEqual([
      { key: 'A', oldValue: 0xFF, newValue: 0x12 },
      { key: 'SP', oldValue: 0xFFFF, newValue: 0x8000 },
      { key: 'halted', oldValue: 0, newValue: 1 },
    ]);
    expect(diffPackedState(ring, 0, ring, PACKED_STATE_LENGTH * 2)).toEqual([
      { key: 'A', oldValue: 0x12, newValue: 0xFF },
      { key: 'SP', oldValue: 0x8000, newValue: 0xFFFF },
      { key: 'halted', oldValue: 1, newValue: 0 },
    ]);
  });

  it('同じ場所どうしなら空', () => {
    const ring = new Uint16Array(PACKED_STATE_LENGTH * 2);
    packState({ ...createResetState(), B: 0x55 }, ring, PACKED_STATE_LENGTH);
    expect(diffPackedState(ring, PACKED_STATE_LENGTH, ring, PACKED_STATE_LENGTH)).toEqual([]);
  });
});
