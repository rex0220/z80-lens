// 16bit 演算命令: INC ss / DEC ss / ADD HL,ss

import { add16 } from '../alu';
import type { OpcodeTable } from '../opcode-table';
import { getHL, setHL } from '../state';
import { OPERANDS16_DD } from './operands';

export function registerArithmetic16(table: OpcodeTable): void {
  for (const [code, register] of OPERANDS16_DD.entries()) {
    // INC ss: `00 ss0 011`。8bit の INC と違い、フラグを一切変えない。
    table.define(0x03 | (code << 4), `INC ${register.name}`, (cpu) => {
      register.set(cpu.state, (register.get(cpu.state) + 1) & 0xFFFF);
      return 6;
    });

    // DEC ss: `00 ss1 011`。フラグを一切変えない。
    table.define(0x0B | (code << 4), `DEC ${register.name}`, (cpu) => {
      register.set(cpu.state, (register.get(cpu.state) - 1) & 0xFFFF);
      return 6;
    });

    // ADD HL,ss: `00 ss1 001`。S・Z・P/V は変えない（alu.ts が現在の F から引き継ぐ）。
    table.define(0x09 | (code << 4), `ADD HL,${register.name}`, (cpu) => {
      const result = add16(getHL(cpu.state), register.get(cpu.state), cpu.state.F);
      setHL(cpu.state, result.value);
      cpu.state.F = result.flags;
      return 11;
    });
  }
}
