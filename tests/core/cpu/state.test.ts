import { describe, expect, it } from 'vitest';
import {
  CPU_STATE_FIELD_TYPES,
  CPU_STATE_KEYS,
  PACKED_STATE_LENGTH,
  REGISTER_LABELS,
  assertValidStateValue,
  createResetState,
  getAF,
  getBC,
  getDE,
  getHL,
  packState,
  setAF,
  setBC,
  setDE,
  setHL,
  unpackState,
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
      eiDelay: false,
      nmiPending: false,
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

  it('16bit は IX・IY・SP・PC、真偽値は IFF1・IFF2・halted・eiDelay・nmiPending、IM は専用、残りは 8bit', () => {
    const keysOf = (type: string): string[] =>
      CPU_STATE_KEYS.filter((key) => CPU_STATE_FIELD_TYPES[key] === type);
    expect(keysOf('u16')).toEqual(['IX', 'IY', 'SP', 'PC']);
    expect(keysOf('boolean')).toEqual(['IFF1', 'IFF2', 'halted', 'eiDelay', 'nmiPending']);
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

describe('packState', () => {
  /** 全フィールドが互いに違う値（真偽値は真、IM は 2）。 */
  const DISTINCT: CpuState = {
    ...{ A: 0x01, F: 0x02, B: 0x03, C: 0x04, D: 0x05, E: 0x06, H: 0x07, L: 0x08 },
    ...{ A_: 0x11, F_: 0x12, B_: 0x13, C_: 0x14, D_: 0x15, E_: 0x16, H_: 0x17, L_: 0x18 },
    ...{ IX: 0x1234, IY: 0x5678, SP: 0x9ABC, PC: 0xDEF0, I: 0x21, R: 0x22 },
    ...{ IFF1: true, IFF2: true, IM: 2, halted: true, eiDelay: true, nmiPending: true },
  };

  it('要素数は CPU_STATE_KEYS と同じ 28 個', () => {
    expect(PACKED_STATE_LENGTH).toBe(28);
    expect(PACKED_STATE_LENGTH).toBe(CPU_STATE_KEYS.length);
  });

  it('CPU_STATE_KEYS の順に並べ、真偽値は 0 / 1 にする', () => {
    const packed = new Uint16Array(PACKED_STATE_LENGTH);
    packState(DISTINCT, packed, 0);
    expect(Array.from(packed)).toEqual(CPU_STATE_KEYS.map((key) => Number(DISTINCT[key])));
  });

  it('どのフィールドも、そのフィールドの位置だけに書く', () => {
    const base = createResetState();
    const packedBase = new Uint16Array(PACKED_STATE_LENGTH);
    packState(base, packedBase, 0);

    for (const [index, key] of CPU_STATE_KEYS.entries()) {
      const changed = { ...base, [key]: DISTINCT[key] };
      const packed = new Uint16Array(PACKED_STATE_LENGTH);
      packState(changed, packed, 0);
      const differing = Array.from(packed).flatMap((value, at) =>
        value === packedBase[at] ? [] : [at],
      );
      expect(differing, key).toEqual([index]);
    }
  });

  it('偽の真偽値は 0 にする', () => {
    const packed = new Uint16Array(PACKED_STATE_LENGTH).fill(0xAAAA);
    const reset = createResetState();
    packState(reset, packed, 0);
    expect(Array.from(packed)).toEqual(CPU_STATE_KEYS.map((key) => Number(reset[key])));
    expect(packed[CPU_STATE_KEYS.indexOf('IFF1')]).toBe(0);
    expect(packed[CPU_STATE_KEYS.indexOf('IFF2')]).toBe(0);
    expect(packed[CPU_STATE_KEYS.indexOf('halted')]).toBe(0);
    expect(packed[CPU_STATE_KEYS.indexOf('eiDelay')]).toBe(0);
    expect(packed[CPU_STATE_KEYS.indexOf('nmiPending')]).toBe(0);
  });

  it('16bit の値を欠かさずに入れる', () => {
    const packed = new Uint16Array(PACKED_STATE_LENGTH);
    packState({ ...createResetState(), IX: 0xFFFF, IY: 0x8000, SP: 0x0100, PC: 0xFFFE }, packed, 0);
    expect(packed[CPU_STATE_KEYS.indexOf('IX')]).toBe(0xFFFF);
    expect(packed[CPU_STATE_KEYS.indexOf('IY')]).toBe(0x8000);
    expect(packed[CPU_STATE_KEYS.indexOf('SP')]).toBe(0x0100);
    expect(packed[CPU_STATE_KEYS.indexOf('PC')]).toBe(0xFFFE);
  });

  it('offset から書き、その前後には触れない', () => {
    const packed = new Uint16Array(PACKED_STATE_LENGTH * 3).fill(0xAAAA);
    packState(DISTINCT, packed, PACKED_STATE_LENGTH);
    const untouched = new Array<number>(PACKED_STATE_LENGTH).fill(0xAAAA);
    expect(Array.from(packed.subarray(0, PACKED_STATE_LENGTH))).toEqual(untouched);
    expect(Array.from(packed.subarray(PACKED_STATE_LENGTH, PACKED_STATE_LENGTH * 2))).toEqual(
      CPU_STATE_KEYS.map((key) => Number(DISTINCT[key])),
    );
    expect(Array.from(packed.subarray(PACKED_STATE_LENGTH * 2))).toEqual(untouched);
  });

  it('渡した状態を書き換えない', () => {
    const state = { ...DISTINCT };
    packState(state, new Uint16Array(PACKED_STATE_LENGTH), 0);
    expect(state).toEqual(DISTINCT);
  });
});

describe('unpackState', () => {
  const DISTINCT: CpuState = {
    ...{ A: 0x01, F: 0x02, B: 0x03, C: 0x04, D: 0x05, E: 0x06, H: 0x07, L: 0x08 },
    ...{ A_: 0x11, F_: 0x12, B_: 0x13, C_: 0x14, D_: 0x15, E_: 0x16, H_: 0x17, L_: 0x18 },
    ...{ IX: 0x1234, IY: 0x5678, SP: 0x9ABC, PC: 0xDEF0, I: 0x21, R: 0x22 },
    ...{ IFF1: true, IFF2: false, IM: 2, halted: true, eiDelay: false, nmiPending: true },
  };

  it('packState で詰めた状態を、そのまま書き戻す', () => {
    const packed = new Uint16Array(PACKED_STATE_LENGTH);
    packState(DISTINCT, packed, 0);
    const target = createResetState();
    unpackState(packed, 0, target);
    expect(target).toEqual(DISTINCT);
  });

  it('リセット直後の状態、全フィールドが最大の状態、真偽値を入れ替えた状態も往復できる', () => {
    const states: CpuState[] = [
      createResetState(),
      {
        ...{ A: 0xFF, F: 0xFF, B: 0xFF, C: 0xFF, D: 0xFF, E: 0xFF, H: 0xFF, L: 0xFF },
        ...{ A_: 0xFF, F_: 0xFF, B_: 0xFF, C_: 0xFF, D_: 0xFF, E_: 0xFF, H_: 0xFF, L_: 0xFF },
        ...{ IX: 0xFFFF, IY: 0xFFFF, SP: 0xFFFF, PC: 0xFFFF, I: 0xFF, R: 0xFF },
        ...{ IFF1: true, IFF2: true, IM: 1, halted: true, eiDelay: true, nmiPending: true },
      },
      { ...DISTINCT, IFF1: false, IFF2: true, IM: 0, halted: false, eiDelay: true, nmiPending: false },
    ];
    for (const state of states) {
      const packed = new Uint16Array(PACKED_STATE_LENGTH);
      packState(state, packed, 0);
      const target = { ...DISTINCT, A: 0x99 };
      unpackState(packed, 0, target);
      expect(target).toEqual(state);
    }
  });

  it('offset から読む', () => {
    const packed = new Uint16Array(PACKED_STATE_LENGTH * 3).fill(0xAAAA);
    packState(DISTINCT, packed, PACKED_STATE_LENGTH * 2);
    const target = createResetState();
    unpackState(packed, PACKED_STATE_LENGTH * 2, target);
    expect(target).toEqual(DISTINCT);
  });

  it('幅を越える値が入っていても、フィールドの幅は守る', () => {
    const packed = new Uint16Array(PACKED_STATE_LENGTH).fill(0x1234);
    const target = createResetState();
    unpackState(packed, 0, target);
    for (const key of CPU_STATE_KEYS) {
      const fieldType = CPU_STATE_FIELD_TYPES[key];
      if (fieldType === 'u8') {
        expect(target[key], key).toBe(0x34);
      } else if (fieldType === 'u16') {
        expect(target[key], key).toBe(0x1234);
      } else if (fieldType === 'boolean') {
        expect(target[key], key).toBe(true);
      } else {
        expect(target[key], key).toBe(0);
      }
    }
  });

  it('配列を書き換えない', () => {
    const packed = new Uint16Array(PACKED_STATE_LENGTH);
    packState(DISTINCT, packed, 0);
    const copy = Array.from(packed);
    unpackState(packed, 0, createResetState());
    expect(Array.from(packed)).toEqual(copy);
  });
});
