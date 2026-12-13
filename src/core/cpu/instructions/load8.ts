// 8bit 転送命令: LD
//
// どの命令もフラグを変えない。

import type { OpcodeTable } from '../opcode-table';
import { getBC, getDE, getHL } from '../state';
import { OPERANDS8 } from './operands';

export function registerLoad8(table: OpcodeTable): void {
  registerRegisterToRegister(table);
  registerImmediate(table);
  registerAccumulatorIndirect(table);
}

/**
 * `LD r,r'` / `LD r,(HL)` / `LD (HL),r`: `01 ddd sss`（0x40–0x7F）。
 *
 * `ddd` が転送先、`sss` が転送元。両方が `(HL)` になる 0x76 は LD ではなく HALT なので、
 * ここでは登録しない。
 */
function registerRegisterToRegister(table: OpcodeTable): void {
  for (const [destinationCode, destination] of OPERANDS8.entries()) {
    for (const [sourceCode, source] of OPERANDS8.entries()) {
      const opcode = 0x40 | (destinationCode << 3) | sourceCode;
      const mnemonic = `LD ${destination},${source}`;

      if (destination === '(HL)') {
        if (source === '(HL)') {
          continue; // 0x76 は LD (HL),(HL) ではなく HALT
        }
        table.define(opcode, mnemonic, (cpu) => {
          cpu.write8(getHL(cpu.state), cpu.state[source]);
          return 7;
        });
      } else if (source === '(HL)') {
        table.define(opcode, mnemonic, (cpu) => {
          cpu.state[destination] = cpu.read8(getHL(cpu.state));
          return 7;
        });
      } else {
        table.define(opcode, mnemonic, (cpu) => {
          cpu.state[destination] = cpu.state[source];
          return 4;
        });
      }
    }
  }
}

/** `LD r,n` / `LD (HL),n`: `00 ddd 110` の後に即値 `n`。 */
function registerImmediate(table: OpcodeTable): void {
  for (const [destinationCode, destination] of OPERANDS8.entries()) {
    const opcode = 0x06 | (destinationCode << 3);
    const mnemonic = `LD ${destination},n`;

    if (destination === '(HL)') {
      table.define(opcode, mnemonic, (cpu) => {
        const value = cpu.fetch8();
        cpu.write8(getHL(cpu.state), value);
        return 10;
      });
    } else {
      table.define(opcode, mnemonic, (cpu) => {
        cpu.state[destination] = cpu.fetch8();
        return 7;
      });
    }
  }
}

/** A レジスタと、BC・DE・即値アドレス `nn` が指すメモリとの間の転送。 */
function registerAccumulatorIndirect(table: OpcodeTable): void {
  table.define(0x0A, 'LD A,(BC)', (cpu) => {
    cpu.state.A = cpu.read8(getBC(cpu.state));
    return 7;
  });

  table.define(0x1A, 'LD A,(DE)', (cpu) => {
    cpu.state.A = cpu.read8(getDE(cpu.state));
    return 7;
  });

  table.define(0x02, 'LD (BC),A', (cpu) => {
    cpu.write8(getBC(cpu.state), cpu.state.A);
    return 7;
  });

  table.define(0x12, 'LD (DE),A', (cpu) => {
    cpu.write8(getDE(cpu.state), cpu.state.A);
    return 7;
  });

  table.define(0x3A, 'LD A,(nn)', (cpu) => {
    const address = cpu.fetch16();
    cpu.state.A = cpu.read8(address);
    return 13;
  });

  table.define(0x32, 'LD (nn),A', (cpu) => {
    const address = cpu.fetch16();
    cpu.write8(address, cpu.state.A);
    return 13;
  });
}
