// 8bit 転送命令: LD（プレフィックスなしと、DD / FD の IX / IY の形）
//
// どの命令もフラグを変えない。

import type { OpcodeTable } from '../opcode-table';
import { getBC, getDE, getHL } from '../state';
import { fetchIndexedAddress, indexedRegister8, OPERANDS8 } from './operands';
import type { IndexRegister } from './operands';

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

/**
 * `DD` / `FD` の表に、8bit の転送を登録する（`index` が `IX` なら `DD`、`IY` なら `FD`）。
 *
 * - `LD r,(IX+d)`: `DD 01 rrr 110 d`、`LD (IX+d),r`: `DD 01 110 rrr d`。19 T。
 *   この 2 つの `r` は読み替えない（`LD H,(IX+d)` の `H` は `H` のまま）。
 * - `LD (IX+d),n`: `DD 36 d n`。19 T。
 * - `LD r,r'`: `DD 01 ddd sss`。`H` / `L` を `IXH` / `IXL` に読み替える。8 T。
 *   マニュアルに無い命令で、`H` も `L` も含まないもの（`DD 41` = `LD B,C` など）は、
 *   プレフィックスなしと同じ動きになる（`ZEXDOC` が検査するので登録する。P4-2 (b)）。
 * - `LD IXH,n` / `LD IXL,n`: `DD 26 n` / `DD 2E n`（マニュアルに無い命令）。11 T。
 *
 * `DD 76`（`HALT` の位置）は登録しない。
 */
export function registerLoad8Indexed(table: OpcodeTable, index: IndexRegister): void {
  const memory = `(${index.name}+d)`;

  for (const [destinationCode, destination] of OPERANDS8.entries()) {
    for (const [sourceCode, source] of OPERANDS8.entries()) {
      const opcode = 0x40 | (destinationCode << 3) | sourceCode;

      if (destination === '(HL)') {
        if (source === '(HL)') {
          continue;
        }
        table.define(opcode, `LD ${memory},${source}`, (cpu) => {
          cpu.write8(fetchIndexedAddress(cpu, index), cpu.state[source]);
          return 19;
        });
      } else if (source === '(HL)') {
        table.define(opcode, `LD ${destination},${memory}`, (cpu) => {
          cpu.state[destination] = cpu.read8(fetchIndexedAddress(cpu, index));
          return 19;
        });
      } else {
        const to = indexedRegister8(index, destination);
        const from = indexedRegister8(index, source);
        table.define(opcode, `LD ${to.name},${from.name}`, (cpu) => {
          to.set(cpu.state, from.get(cpu.state));
          return 8;
        });
      }
    }
  }

  table.define(0x36, `LD ${memory},n`, (cpu) => {
    // 変位 d が先、即値 n が後。
    const address = fetchIndexedAddress(cpu, index);
    cpu.write8(address, cpu.fetch8());
    return 19;
  });

  for (const [opcode, half] of [
    [0x26, index.high],
    [0x2E, index.low],
  ] as const) {
    table.define(opcode, `LD ${half.name},n`, (cpu) => {
      half.set(cpu.state, cpu.fetch8());
      return 11;
    });
  }
}
