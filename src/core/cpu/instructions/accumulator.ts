// A レジスタとフラグだけを操作する命令: CPL / SCF / CCF
//
// Phase 4 の RLCA / RRCA / RLA / RRA / DAA もここに置く。

import { ccf, cpl8, scf } from '../alu';
import type { OpcodeTable } from '../opcode-table';

export function registerAccumulator(table: OpcodeTable): void {
  table.define(0x2F, 'CPL', (cpu) => {
    const result = cpl8(cpu.state.A, cpu.state.F);
    cpu.state.A = result.value;
    cpu.state.F = result.flags;
    return 4;
  });

  table.define(0x37, 'SCF', (cpu) => {
    cpu.state.F = scf(cpu.state.A, cpu.state.F);
    return 4;
  });

  table.define(0x3F, 'CCF', (cpu) => {
    cpu.state.F = ccf(cpu.state.A, cpu.state.F);
    return 4;
  });
}
