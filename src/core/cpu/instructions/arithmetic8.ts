// 8bit 算術・論理命令: ADD / ADC / SUB / SBC / AND / XOR / OR / CP / INC / DEC
// （プレフィックスなしと、DD / FD の IX / IY の形）
//
// 演算とフラグの計算は alu.ts の純粋関数が行う。ここでは「オペランドを取り出す →
// 関数を呼ぶ → 結果を書く」だけを行う。

import { add8, and8, cp8, dec8, inc8, or8, sub8, xor8 } from '../alu';
import type { AluResult } from '../alu';
import { FLAG_C } from '../flags';
import type { OpcodeTable } from '../opcode-table';
import { getHL } from '../state';
import type { CpuState } from '../state';
import { fetchIndexedAddress, OPERANDS8 } from './operands';
import type { IndexRegister } from './operands';

export function registerArithmetic8(table: OpcodeTable): void {
  registerAccumulatorOperations(table);
  registerIncrementDecrement(table);
}

/** A レジスタとオペランドの間の演算 1 種類。 */
interface AccumulatorOperation {
  /** ニーモニックのうちオペランドの手前まで（`'ADD A,'`、`'SUB '` など）。 */
  readonly prefix: string;
  /** A と `operand` で演算し、結果を A と F に反映する。 */
  apply(state: CpuState, operand: number): void;
}

/** 演算結果を A と F に書く。 */
function storeToAccumulator(state: CpuState, result: AluResult): void {
  state.A = result.value;
  state.F = result.flags;
}

function carryOf(state: CpuState): boolean {
  return (state.F & FLAG_C) !== 0;
}

/**
 * A レジスタに対する演算の一覧。添字がオペコード中の 3bit のコードに対応する
 * （`ADD`=0, `ADC`=1, `SUB`=2, `SBC`=3, `AND`=4, `XOR`=5, `OR`=6, `CP`=7）。
 */
const ACCUMULATOR_OPERATIONS: readonly AccumulatorOperation[] = Object.freeze([
  {
    prefix: 'ADD A,',
    apply: (state, operand) => storeToAccumulator(state, add8(state.A, operand)),
  },
  {
    prefix: 'ADC A,',
    apply: (state, operand) => storeToAccumulator(state, add8(state.A, operand, carryOf(state))),
  },
  {
    prefix: 'SUB ',
    apply: (state, operand) => storeToAccumulator(state, sub8(state.A, operand)),
  },
  {
    prefix: 'SBC A,',
    apply: (state, operand) => storeToAccumulator(state, sub8(state.A, operand, carryOf(state))),
  },
  {
    prefix: 'AND ',
    apply: (state, operand) => storeToAccumulator(state, and8(state.A, operand)),
  },
  {
    prefix: 'XOR ',
    apply: (state, operand) => storeToAccumulator(state, xor8(state.A, operand)),
  },
  {
    prefix: 'OR ',
    apply: (state, operand) => storeToAccumulator(state, or8(state.A, operand)),
  },
  {
    // CP は比較だけを行い、A を変えない。
    prefix: 'CP ',
    apply: (state, operand) => {
      state.F = cp8(state.A, operand);
    },
  },
]);

/**
 * A レジスタとオペランド `s`（`r` / `(HL)` / `n`）の演算。
 *
 * - `r` と `(HL)`: `10 ooo sss`（0x80–0xBF）
 * - `n`: `11 ooo 110` の後に即値
 *
 * `ooo` が演算の種類、`sss` がオペランド。
 */
function registerAccumulatorOperations(table: OpcodeTable): void {
  for (const [operationCode, operation] of ACCUMULATOR_OPERATIONS.entries()) {
    for (const [operandCode, operand] of OPERANDS8.entries()) {
      const opcode = 0x80 | (operationCode << 3) | operandCode;
      const mnemonic = `${operation.prefix}${operand}`;

      if (operand === '(HL)') {
        table.define(opcode, mnemonic, (cpu) => {
          operation.apply(cpu.state, cpu.read8(getHL(cpu.state)));
          return 7;
        });
      } else {
        table.define(opcode, mnemonic, (cpu) => {
          operation.apply(cpu.state, cpu.state[operand]);
          return 4;
        });
      }
    }

    table.define(0xC6 | (operationCode << 3), `${operation.prefix}n`, (cpu) => {
      operation.apply(cpu.state, cpu.fetch8());
      return 7;
    });
  }
}

/** `INC` / `DEC`。オペコードは `baseOpcode | (rrr << 3)`。 */
const INCREMENT_DECREMENT = [
  { name: 'INC', baseOpcode: 0x04, calculate: inc8 },
  { name: 'DEC', baseOpcode: 0x05, calculate: dec8 },
] as const;

/**
 * `INC r` / `INC (HL)`: `00 rrr 100`、`DEC r` / `DEC (HL)`: `00 rrr 101`。
 *
 * C フラグは変えない（alu.ts が現在の F から引き継ぐ）。
 */
function registerIncrementDecrement(table: OpcodeTable): void {
  for (const { name, baseOpcode, calculate } of INCREMENT_DECREMENT) {
    for (const [operandCode, operand] of OPERANDS8.entries()) {
      const opcode = baseOpcode | (operandCode << 3);
      const mnemonic = `${name} ${operand}`;

      if (operand === '(HL)') {
        table.define(opcode, mnemonic, (cpu) => {
          const address = getHL(cpu.state);
          const result = calculate(cpu.read8(address), cpu.state.F);
          cpu.write8(address, result.value);
          cpu.state.F = result.flags;
          return 11;
        });
      } else {
        table.define(opcode, mnemonic, (cpu) => {
          const result = calculate(cpu.state[operand], cpu.state.F);
          cpu.state[operand] = result.value;
          cpu.state.F = result.flags;
          return 4;
        });
      }
    }
  }
}

/**
 * `DD` / `FD` の表に、8bit の算術・論理を登録する（`index` が `IX` なら `DD`、`IY` なら `FD`）。
 *
 * - A と `(IX+d)` の演算: `DD 10 ooo 110 d`。19 T。
 * - `INC (IX+d)` / `DEC (IX+d)`: `DD 34 d` / `DD 35 d`。23 T。
 * - A と `IXH` / `IXL` の演算、`INC` / `DEC IXH`・`IXL`（マニュアルに無い命令。P4-2 (b)）。8 T。
 *
 * 演算とフラグは、プレフィックスなしの命令と同じ（同じ一覧を使う）。
 */
export function registerArithmetic8Indexed(table: OpcodeTable, index: IndexRegister): void {
  const memory = `(${index.name}+d)`;
  // `H` / `L` のコード（4 / 5）の位置が、`IXH` / `IXL` になる。
  const halves = [
    { code: 4, half: index.high },
    { code: 5, half: index.low },
  ] as const;

  for (const [operationCode, operation] of ACCUMULATOR_OPERATIONS.entries()) {
    table.define(0x86 | (operationCode << 3), `${operation.prefix}${memory}`, (cpu) => {
      operation.apply(cpu.state, cpu.read8(fetchIndexedAddress(cpu, index)));
      return 19;
    });

    for (const { code, half } of halves) {
      table.define(0x80 | (operationCode << 3) | code, `${operation.prefix}${half.name}`, (cpu) => {
        operation.apply(cpu.state, half.get(cpu.state));
        return 8;
      });
    }
  }

  for (const { name, baseOpcode, calculate } of INCREMENT_DECREMENT) {
    table.define(baseOpcode | (6 << 3), `${name} ${memory}`, (cpu) => {
      const address = fetchIndexedAddress(cpu, index);
      const result = calculate(cpu.read8(address), cpu.state.F);
      cpu.write8(address, result.value);
      cpu.state.F = result.flags;
      return 23;
    });

    for (const { code, half } of halves) {
      table.define(baseOpcode | (code << 3), `${name} ${half.name}`, (cpu) => {
        const result = calculate(half.get(cpu.state), cpu.state.F);
        half.set(cpu.state, result.value);
        cpu.state.F = result.flags;
        return 8;
      });
    }
  }
}
