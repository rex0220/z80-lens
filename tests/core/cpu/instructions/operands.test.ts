import { describe, expect, it } from 'vitest';
import type { InstructionContext } from '../../../../src/core/cpu/context';
import {
  fetchIndexedAddress,
  INDEX_IX,
  INDEX_IY,
  indexedRegister8,
  OPERANDS16_DD,
  OPERANDS16_QQ,
  OPERANDS8,
  operands16Of,
} from '../../../../src/core/cpu/instructions/operands';
import { createResetState } from '../../../../src/core/cpu/state';
import type { CpuState } from '../../../../src/core/cpu/state';

/** 全レジスタが互いに違う値の状態。 */
function distinctState(): CpuState {
  return {
    ...createResetState(),
    ...{ A: 0x0A, F: 0x0F, B: 0x0B, C: 0x0C, D: 0x0D, E: 0x0E, H: 0x08, L: 0x01 },
    SP: 0x5350,
  };
}

describe('OPERANDS8', () => {
  it('添字が 3bit のコード r に対応する（6 は (HL)）', () => {
    expect(OPERANDS8).toEqual(['B', 'C', 'D', 'E', 'H', 'L', '(HL)', 'A']);
  });
});

describe('OPERANDS16_DD（dd / ss）', () => {
  it('添字が 2bit のコードに対応する（3 は SP）', () => {
    expect(OPERANDS16_DD.map((operand) => operand.name)).toEqual(['BC', 'DE', 'HL', 'SP']);
  });

  it('get は名前どおりのレジスタを読む', () => {
    const state = distinctState();
    expect(OPERANDS16_DD.map((operand) => operand.get(state))).toEqual([
      0x0B0C, 0x0D0E, 0x0801, 0x5350,
    ]);
  });

  it('set は名前どおりのレジスタだけを書く', () => {
    const expectedChanges: Partial<CpuState>[] = [
      { B: 0x12, C: 0x34 },
      { D: 0x12, E: 0x34 },
      { H: 0x12, L: 0x34 },
      { SP: 0x1234 },
    ];
    for (const [code, operand] of OPERANDS16_DD.entries()) {
      const state = distinctState();
      operand.set(state, 0x1234);
      expect(state, operand.name).toEqual({ ...distinctState(), ...expectedChanges[code] });
    }
  });

  it('set は下位 16bit だけを書く（0x10000 は 0x0000、-1 は 0xFFFF）', () => {
    for (const operand of OPERANDS16_DD) {
      const state = distinctState();
      operand.set(state, 0x1_0000);
      expect(operand.get(state), operand.name).toBe(0x0000);
      operand.set(state, -1);
      expect(operand.get(state), operand.name).toBe(0xFFFF);
      operand.set(state, 0x1_2345);
      expect(operand.get(state), operand.name).toBe(0x2345);
    }
  });
});

describe('OPERANDS16_QQ（qq）', () => {
  it('添字が 2bit のコードに対応する（3 は SP ではなく AF）', () => {
    expect(OPERANDS16_QQ.map((operand) => operand.name)).toEqual(['BC', 'DE', 'HL', 'AF']);
  });

  it('get は名前どおりのレジスタを読む（AF は A が上位、F が下位）', () => {
    const state = distinctState();
    expect(OPERANDS16_QQ.map((operand) => operand.get(state))).toEqual([
      0x0B0C, 0x0D0E, 0x0801, 0x0A0F,
    ]);
  });

  it('set は名前どおりのレジスタだけを書く', () => {
    const expectedChanges: Partial<CpuState>[] = [
      { B: 0x12, C: 0x34 },
      { D: 0x12, E: 0x34 },
      { H: 0x12, L: 0x34 },
      { A: 0x12, F: 0x34 },
    ];
    for (const [code, operand] of OPERANDS16_QQ.entries()) {
      const state = distinctState();
      operand.set(state, 0x1234);
      expect(state, operand.name).toEqual({ ...distinctState(), ...expectedChanges[code] });
    }
  });

  it('set は下位 16bit だけを書く', () => {
    for (const operand of OPERANDS16_QQ) {
      const state = distinctState();
      operand.set(state, 0x1_2345);
      expect(operand.get(state), operand.name).toBe(0x2345);
      operand.set(state, -1);
      expect(operand.get(state), operand.name).toBe(0xFFFF);
    }
  });
});

describe.each([
  { index: INDEX_IX, name: 'IX', other: 'IY' },
  { index: INDEX_IY, name: 'IY', other: 'IX' },
] as const)('インデックスレジスタ $name', ({ index, name, other }) => {
  /** IX = 0x1234、IY = 0x5678 と、互いに違う値のレジスタ。 */
  function indexState(): CpuState {
    return { ...distinctState(), IX: 0x1234, IY: 0x5678 };
  }

  it('名前は、全体が IX / IY、半分が IXH / IXL（IYH / IYL）', () => {
    expect([index.name, index.pair.name, index.high.name, index.low.name]).toEqual([
      name,
      name,
      `${name}H`,
      `${name}L`,
    ]);
  });

  it('get: 全体・上位バイト・下位バイトを読む', () => {
    const state = indexState();
    const value = state[name];
    expect(index.pair.get(state)).toBe(value);
    expect(index.high.get(state)).toBe(value >> 8);
    expect(index.low.get(state)).toBe(value & 0xFF);
    expect(state).toEqual(indexState());
  });

  it('set: 全体を書く。そのレジスタだけが変わり、16bit を越える分は捨てる', () => {
    const state = indexState();
    index.pair.set(state, 0xBEEF);
    expect(state).toEqual({ ...indexState(), [name]: 0xBEEF });
    index.pair.set(state, 0x1BEEF);
    expect(state[name]).toBe(0xBEEF);
    index.pair.set(state, -1);
    expect(state[name]).toBe(0xFFFF);
    expect(state[other]).toBe(indexState()[other]);
  });

  it('set: 上位バイトだけを書く。下位バイトは残り、8bit を越える分は捨てる', () => {
    const state = indexState();
    const low = state[name] & 0xFF;
    index.high.set(state, 0xAB);
    expect(state).toEqual({ ...indexState(), [name]: 0xAB00 | low });
    index.high.set(state, 0x1CD);
    expect(state[name]).toBe(0xCD00 | low);
    index.high.set(state, -1);
    expect(state[name]).toBe(0xFF00 | low);
  });

  it('set: 下位バイトだけを書く。上位バイトは残り、8bit を越える分は捨てる', () => {
    const state = indexState();
    const high = state[name] & 0xFF00;
    index.low.set(state, 0xAB);
    expect(state).toEqual({ ...indexState(), [name]: high | 0xAB });
    index.low.set(state, 0x1CD);
    expect(state[name]).toBe(high | 0xCD);
    index.low.set(state, -1);
    expect(state[name]).toBe(high | 0xFF);
  });

  it('indexedRegister8: H は上位バイト、L は下位バイト、ほかはレジスタそのもの', () => {
    expect(indexedRegister8(index, 'H')).toBe(index.high);
    expect(indexedRegister8(index, 'L')).toBe(index.low);

    for (const register of ['B', 'C', 'D', 'E', 'A'] as const) {
      const state = indexState();
      const accessor = indexedRegister8(index, register);
      expect(accessor.name).toBe(register);
      expect(accessor.get(state)).toBe(indexState()[register]);
      accessor.set(state, 0x99);
      expect(state).toEqual({ ...indexState(), [register]: 0x99 });
      // 8bit を越える分は捨てる
      accessor.set(state, 0x1FE);
      expect(state[register]).toBe(0xFE);
    }
  });

  it('operands16Of: ADD IX,pp の pp は BC / DE / 自分自身 / SP（HL は入らない）', () => {
    const operands = operands16Of(index);
    expect(operands.map((operand) => operand.name)).toEqual(['BC', 'DE', name, 'SP']);
    expect(operands[2]).toBe(index.pair);
    const state = indexState();
    expect(operands.map((operand) => operand.get(state))).toEqual([0x0B0C, 0x0D0E, state[name], 0x5350]);
  });

  it('fetchIndexedAddress: 変位を 1 バイト取り出し、符号付きで足す。番地は 16bit に収める', () => {
    const addressOf = (base: number, displacement: number): number => {
      let fetches = 0;
      const state = { ...indexState(), [name]: base };
      const cpu = {
        state,
        fetch8: () => {
          fetches++;
          return displacement;
        },
      } as unknown as InstructionContext;
      const address = fetchIndexedAddress(cpu, index);
      expect(fetches).toBe(1);
      // レジスタは変えない
      expect(state).toEqual({ ...indexState(), [name]: base });
      return address;
    };

    expect(addressOf(0x9000, 0x00)).toBe(0x9000);
    expect(addressOf(0x9000, 0x05)).toBe(0x9005);
    expect(addressOf(0x9000, 0x7F)).toBe(0x907F);
    expect(addressOf(0x9000, 0x80)).toBe(0x8F80);
    expect(addressOf(0x9000, 0x81)).toBe(0x8F81);
    expect(addressOf(0x9000, 0xFF)).toBe(0x8FFF);
    // 16bit で一周する
    expect(addressOf(0xFFFF, 0x01)).toBe(0x0000);
    expect(addressOf(0xFF90, 0x7F)).toBe(0x000F);
    expect(addressOf(0x0000, 0xFF)).toBe(0xFFFF);
    expect(addressOf(0x007F, 0x80)).toBe(0xFFFF);
  });
});
