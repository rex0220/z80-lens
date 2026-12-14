// 16bit 演算命令: INC ss / DEC ss / ADD HL,ss と、ED の ADC HL,ss / SBC HL,ss

import { adc16, add16, sbc16 } from '../alu';
import { FLAG_C } from '../flags';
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

/**
 * `ED` の表に、C つきの 16bit 演算を登録する。
 *
 * - `SBC HL,ss`: `ED 01 ss0 010`（`ED 42` / `52` / `62` / `72`）
 * - `ADC HL,ss`: `ED 01 ss1 010`（`ED 4A` / `5A` / `6A` / `7A`）
 *
 * `ADD HL,ss` と違い、S・Z・P/V も結果から決まる。T ステートは 15。
 */
export function registerArithmetic16Ed(table: OpcodeTable): void {
  const operations = [
    { name: 'SBC', baseOpcode: 0x42, calculate: sbc16 },
    { name: 'ADC', baseOpcode: 0x4A, calculate: adc16 },
  ] as const;

  for (const { name, baseOpcode, calculate } of operations) {
    for (const [code, register] of OPERANDS16_DD.entries()) {
      table.define(baseOpcode | (code << 4), `${name} HL,${register.name}`, (cpu) => {
        const carry = (cpu.state.F & FLAG_C) !== 0;
        const result = calculate(getHL(cpu.state), register.get(cpu.state), carry);
        setHL(cpu.state, result.value);
        cpu.state.F = result.flags;
        return 15;
      });
    }
  }
}
