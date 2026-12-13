import { describe, expect, it } from 'vitest';
import {
  CPU_STATE_FIELD_TYPES,
  CPU_STATE_KEYS,
  REGISTER_LABELS,
  assertValidStateValue,
  createResetState,
  getAF,
  getBC,
  getDE,
  getHL,
  setAF,
  setBC,
  setDE,
  setHL,
} from '../../../src/core/cpu/state';
import type { CpuState } from '../../../src/core/cpu/state';

describe('createResetState', () => {
  it('実機のリセットに合わせた値と、それ以外は 0 を返す', () => {
    expect(createResetState()).toEqual({
      A: 0xFF,
      F: 0xFF,
      B: 0x00,
      C: 0x00,
      D: 0x00,
      E: 0x00,
      H: 0x00,
      L: 0x00,
      A_: 0x00,
      F_: 0x00,
      B_: 0x00,
      C_: 0x00,
      D_: 0x00,
      E_: 0x00,
      H_: 0x00,
      L_: 0x00,
      IX: 0x0000,
      IY: 0x0000,
      SP: 0xFFFF,
      PC: 0x0000,
      I: 0x00,
      R: 0x00,
      IFF1: false,
      IFF2: false,
      IM: 0,
      halted: false,
    } satisfies CpuState);
  });

  it('呼ぶたびに別のオブジェクトを返す', () => {
    const first = createResetState();
    const second = createResetState();
    first.A = 0x12;
    expect(second.A).toBe(0xFF);
  });
});

describe('CPU_STATE_KEYS と REGISTER_LABELS', () => {
  it('CPU_STATE_KEYS は CpuState の全フィールドを過不足なく並べる', () => {
    expect([...CPU_STATE_KEYS].sort()).toEqual(Object.keys(createResetState()).sort());
    expect(new Set(CPU_STATE_KEYS).size).toBe(CPU_STATE_KEYS.length);
  });

  it('REGISTER_LABELS は全フィールドの表示名を持ち、互いに重複しない', () => {
    expect(Object.keys(REGISTER_LABELS).sort()).toEqual([...CPU_STATE_KEYS].sort());
    const labels = Object.values(REGISTER_LABELS);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("裏レジスタの表示名は ' つき", () => {
    expect(REGISTER_LABELS.A_).toBe("A'");
    expect(REGISTER_LABELS.F_).toBe("F'");
    expect(REGISTER_LABELS.H_).toBe("H'");
    expect(REGISTER_LABELS.L_).toBe("L'");
    expect(REGISTER_LABELS.A).toBe('A');
    expect(REGISTER_LABELS.PC).toBe('PC');
  });
});

describe('レジスタペア', () => {
  it('get は 1 文字目のレジスタを上位バイト、2 文字目を下位バイトにする', () => {
    const state = createResetState();
    Object.assign(state, {
      A: 0x12,
      F: 0x34,
      B: 0x56,
      C: 0x78,
      D: 0x9A,
      E: 0xBC,
      H: 0xDE,
      L: 0xF0,
    });
    expect(getAF(state)).toBe(0x1234);
    expect(getBC(state)).toBe(0x5678);
    expect(getDE(state)).toBe(0x9ABC);
    expect(getHL(state)).toBe(0xDEF0);
  });

  it('set は上位バイトを 1 文字目、下位バイトを 2 文字目のレジスタに入れる', () => {
    const state = createResetState();
    setAF(state, 0x1234);
    setBC(state, 0x5678);
    setDE(state, 0x9ABC);
    setHL(state, 0xDEF0);
    expect([state.A, state.F]).toEqual([0x12, 0x34]);
    expect([state.B, state.C]).toEqual([0x56, 0x78]);
    expect([state.D, state.E]).toEqual([0x9A, 0xBC]);
    expect([state.H, state.L]).toEqual([0xDE, 0xF0]);
  });

  it('set はほかのレジスタを変えない', () => {
    const state = createResetState();
    const before = { ...state };
    setBC(state, 0xABCD);
    expect(state).toEqual({ ...before, B: 0xAB, C: 0xCD });
  });

  it('set は 16bit を越える値や負の値をマスクする', () => {
    const state = createResetState();
    setHL(state, 0x1_2345);
    expect(getHL(state)).toBe(0x2345);
    setHL(state, -1);
    expect(getHL(state)).toBe(0xFFFF);
    expect([state.H, state.L]).toEqual([0xFF, 0xFF]);
    setBC(state, 0x10000);
    expect(getBC(state)).toBe(0x0000);
    setDE(state, -0x8000);
    expect(getDE(state)).toBe(0x8000);
    setAF(state, 0xFFFF + 2);
    expect(getAF(state)).toBe(0x0001);
  });

  it('両端の値（0x0000 と 0xFFFF）を往復できる', () => {
    const state = createResetState();
    for (const value of [0x0000, 0x00FF, 0xFF00, 0xFFFF, 0x8000, 0x7FFF]) {
      setAF(state, value);
      setBC(state, value);
      setDE(state, value);
      setHL(state, value);
      expect(getAF(state)).toBe(value);
      expect(getBC(state)).toBe(value);
      expect(getDE(state)).toBe(value);
      expect(getHL(state)).toBe(value);
    }
  });
});

describe('CPU_STATE_FIELD_TYPES', () => {
  it('全フィールドの種類を持つ', () => {
    expect(Object.keys(CPU_STATE_FIELD_TYPES).sort()).toEqual([...CPU_STATE_KEYS].sort());
  });

  it('16bit は IX・IY・SP・PC、真偽値は IFF1・IFF2・halted、IM は専用、残りは 8bit', () => {
    const keysOf = (type: string): string[] =>
      CPU_STATE_KEYS.filter((key) => CPU_STATE_FIELD_TYPES[key] === type);
    expect(keysOf('u16')).toEqual(['IX', 'IY', 'SP', 'PC']);
    expect(keysOf('boolean')).toEqual(['IFF1', 'IFF2', 'halted']);
    expect(keysOf('im')).toEqual(['IM']);
    expect(keysOf('u8')).toHaveLength(18);
  });

  it('リセット時の値は、すべて自分の種類の検査を通る', () => {
    for (const [key, value] of Object.entries(createResetState())) {
      expect(() => assertValidStateValue(key, value)).not.toThrow();
    }
  });
});

describe('assertValidStateValue', () => {
  it('8bit のフィールドは 0x00–0xFF の整数だけを受け付ける', () => {
    expect(() => assertValidStateValue('A', 0x00)).not.toThrow();
    expect(() => assertValidStateValue('A', 0xFF)).not.toThrow();
    expect(() => assertValidStateValue('A', 0x100)).toThrow(RangeError);
    expect(() => assertValidStateValue('A', -1)).toThrow(RangeError);
    expect(() => assertValidStateValue('A', 1.5)).toThrow(RangeError);
    expect(() => assertValidStateValue('A', Number.NaN)).toThrow(RangeError);
    expect(() => assertValidStateValue('L_', 0x100)).toThrow(RangeError);
    expect(() => assertValidStateValue('R', 0x100)).toThrow(RangeError);
  });

  it('16bit のフィールドは 0x0000–0xFFFF の整数だけを受け付ける', () => {
    expect(() => assertValidStateValue('PC', 0x0000)).not.toThrow();
    expect(() => assertValidStateValue('PC', 0xFFFF)).not.toThrow();
    expect(() => assertValidStateValue('SP', 0x10000)).toThrow(RangeError);
    expect(() => assertValidStateValue('IX', -1)).toThrow(RangeError);
    expect(() => assertValidStateValue('IY', 0.5)).toThrow(RangeError);
  });

  it('IM は 0・1・2 だけを受け付ける', () => {
    expect(() => assertValidStateValue('IM', 0)).not.toThrow();
    expect(() => assertValidStateValue('IM', 1)).not.toThrow();
    expect(() => assertValidStateValue('IM', 2)).not.toThrow();
    expect(() => assertValidStateValue('IM', 3)).toThrow(RangeError);
    expect(() => assertValidStateValue('IM', -1)).toThrow(RangeError);
  });

  it('真偽値のフィールドは真偽値だけを受け付ける', () => {
    expect(() => assertValidStateValue('halted', true)).not.toThrow();
    expect(() => assertValidStateValue('IFF1', false)).not.toThrow();
    expect(() => assertValidStateValue('halted', 1)).toThrow(TypeError);
    expect(() => assertValidStateValue('IFF2', 0)).toThrow(TypeError);
  });

  it('数値のフィールドは数値以外を受け付けない', () => {
    expect(() => assertValidStateValue('A', true)).toThrow(TypeError);
    expect(() => assertValidStateValue('A', '1')).toThrow(TypeError);
    expect(() => assertValidStateValue('PC', null)).toThrow(TypeError);
  });

  it('存在しないフィールド名は受け付けない', () => {
    expect(() => assertValidStateValue('BC', 0)).toThrow(TypeError);
    expect(() => assertValidStateValue("A'", 0)).toThrow(TypeError);
    expect(() => assertValidStateValue('toString', 0)).toThrow(TypeError);
    expect(() => assertValidStateValue('', 0)).toThrow(TypeError);
  });
});
