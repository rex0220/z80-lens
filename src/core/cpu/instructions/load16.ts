// 16bit 転送命令とスタック操作: LD（16bit）/ PUSH / POP と、ED の LD (nn),dd / LD dd,(nn)、
// DD / FD の IX / IY の形
//
// POP AF（F を丸ごと読み込む）を除き、どの命令もフラグを変えない。
// メモリ上の 16bit データは、すべて下位バイトが低位アドレス（リトルエンディアン）。

import type { OpcodeTable } from '../opcode-table';
import { getHL, setHL } from '../state';
import { OPERANDS16_DD, OPERANDS16_QQ } from './operands';
import type { IndexRegister } from './operands';

export function registerLoad16(table: OpcodeTable): void {
  registerLoad(table);
  registerStack(table);
}

function registerLoad(table: OpcodeTable): void {
  // LD dd,nn: `00 dd0 001` の後に即値 `nn`（下位バイトが先）。
  for (const [code, register] of OPERANDS16_DD.entries()) {
    table.define(0x01 | (code << 4), `LD ${register.name},nn`, (cpu) => {
      register.set(cpu.state, cpu.fetch16());
      return 10;
    });
  }

  // LD HL,(nn): (nn) を L へ、(nn+1) を H へ読む。
  table.define(0x2A, 'LD HL,(nn)', (cpu) => {
    const address = cpu.fetch16();
    setHL(cpu.state, cpu.read16(address));
    return 16;
  });

  // LD (nn),HL: L を (nn) へ、H を (nn+1) へ書く。
  table.define(0x22, 'LD (nn),HL', (cpu) => {
    const address = cpu.fetch16();
    cpu.write16(address, getHL(cpu.state));
    return 16;
  });

  table.define(0xF9, 'LD SP,HL', (cpu) => {
    cpu.state.SP = getHL(cpu.state);
    return 6;
  });
}

function registerStack(table: OpcodeTable): void {
  for (const [code, register] of OPERANDS16_QQ.entries()) {
    // PUSH qq: `11 qq0 101`。SP-1 に上位、SP-2 に下位を書き、SP を 2 減らす。
    table.define(0xC5 | (code << 4), `PUSH ${register.name}`, (cpu) => {
      cpu.push16(register.get(cpu.state));
      return 11;
    });

    // POP qq: `11 qq0 001`。SP から下位、SP+1 から上位を読み、SP を 2 増やす。
    table.define(0xC1 | (code << 4), `POP ${register.name}`, (cpu) => {
      register.set(cpu.state, cpu.pop16());
      return 10;
    });
  }
}

/**
 * `ED` の表に、16bit レジスタとメモリのあいだの転送を登録する。
 *
 * - `LD (nn),dd`: `ED 01 dd0 011`（`ED 43` / `53` / `63` / `73`）。下位を `(nn)` へ、上位を `(nn+1)` へ書く
 * - `LD dd,(nn)`: `ED 01 dd1 011`（`ED 4B` / `5B` / `6B` / `7B`）。`(nn)` を下位へ、`(nn+1)` を上位へ読む
 *
 * どれも 4 バイト、20 T ステートで、フラグを変えない。
 *
 * `dd` = `HL` の 2 つ（`ED 63` / `ED 6B`）は、プレフィックスなしの `LD (nn),HL`（`22`）/ `LD HL,(nn)`（`2A`）と
 * 同じ動きの、長い形。マニュアルの表に載っているので実装する。ニーモニックが同じなので、
 * 逆アセンブルした結果をアセンブルし直すと、短い形（3 バイト）になる。
 */
export function registerLoad16Ed(table: OpcodeTable): void {
  for (const [code, register] of OPERANDS16_DD.entries()) {
    table.define(0x43 | (code << 4), `LD (nn),${register.name}`, (cpu) => {
      const address = cpu.fetch16();
      cpu.write16(address, register.get(cpu.state));
      return 20;
    });

    table.define(0x4B | (code << 4), `LD ${register.name},(nn)`, (cpu) => {
      const address = cpu.fetch16();
      register.set(cpu.state, cpu.read16(address));
      return 20;
    });
  }
}

/**
 * `DD` / `FD` の表に、インデックスレジスタの 16bit 転送とスタック操作を登録する。
 *
 * - `LD IX,nn`: `DD 21 nn`。14 T。
 * - `LD IX,(nn)`: `DD 2A nn`、`LD (nn),IX`: `DD 22 nn`。20 T。
 * - `LD SP,IX`: `DD F9`。10 T。
 * - `PUSH IX`: `DD E5`（15 T）、`POP IX`: `DD E1`（14 T）。
 */
export function registerLoad16Indexed(table: OpcodeTable, index: IndexRegister): void {
  const { pair } = index;

  table.define(0x21, `LD ${pair.name},nn`, (cpu) => {
    pair.set(cpu.state, cpu.fetch16());
    return 14;
  });

  table.define(0x2A, `LD ${pair.name},(nn)`, (cpu) => {
    const address = cpu.fetch16();
    pair.set(cpu.state, cpu.read16(address));
    return 20;
  });

  table.define(0x22, `LD (nn),${pair.name}`, (cpu) => {
    const address = cpu.fetch16();
    cpu.write16(address, pair.get(cpu.state));
    return 20;
  });

  table.define(0xF9, `LD SP,${pair.name}`, (cpu) => {
    cpu.state.SP = pair.get(cpu.state);
    return 10;
  });

  table.define(0xE5, `PUSH ${pair.name}`, (cpu) => {
    cpu.push16(pair.get(cpu.state));
    return 15;
  });

  table.define(0xE1, `POP ${pair.name}`, (cpu) => {
    pair.set(cpu.state, cpu.pop16());
    return 14;
  });
}
