// A レジスタとフラグだけを操作する命令:
// RLCA / RRCA / RLA / RRA / DAA / CPL / SCF / CCF と、ED の NEG

import { ccf, cpl8, daa, neg8, rla, rlca, rra, rrca, scf } from '../alu';
import type { AluResult } from '../alu';
import type { OpcodeTable } from '../opcode-table';

/** A と F から、新しい A と F を求める演算（`alu.ts` の関数）。 */
type AccumulatorOperation = (a: number, flags: number) => AluResult;

/** A と F を書き換える 1 バイト・4 T ステートの命令。 */
const ACCUMULATOR_OPERATIONS: readonly (readonly [number, string, AccumulatorOperation])[] = [
  [0x07, 'RLCA', rlca],
  [0x0F, 'RRCA', rrca],
  [0x17, 'RLA', rla],
  [0x1F, 'RRA', rra],
  [0x27, 'DAA', daa],
  [0x2F, 'CPL', cpl8],
];

export function registerAccumulator(table: OpcodeTable): void {
  for (const [opcode, mnemonic, operation] of ACCUMULATOR_OPERATIONS) {
    table.define(opcode, mnemonic, (cpu) => {
      const result = operation(cpu.state.A, cpu.state.F);
      cpu.state.A = result.value;
      cpu.state.F = result.flags;
      return 4;
    });
  }

  table.define(0x37, 'SCF', (cpu) => {
    cpu.state.F = scf(cpu.state.A, cpu.state.F);
    return 4;
  });

  table.define(0x3F, 'CCF', (cpu) => {
    cpu.state.F = ccf(cpu.state.A, cpu.state.F);
    return 4;
  });
}

/** `ED` の表に、`NEG`（`ED 44`）を登録する。A ← 0 - A。8 T ステート。 */
export function registerAccumulatorEd(table: OpcodeTable): void {
  table.define(0x44, 'NEG', (cpu) => {
    const result = neg8(cpu.state.A);
    cpu.state.A = result.value;
    cpu.state.F = result.flags;
    return 8;
  });
}
