// I/O 命令: IN A,(n) / OUT (n),A と、ED の IN r,(C) / OUT (C),r
//
// `IN A,(n)` と `OUT` はフラグを変えない。`IN r,(C)` だけは、読んだ値でフラグが変わる。
//
// 実機は I/O のときに 16bit のアドレス（上位に A または B の値）をバスへ出すが、
// このシミュレーターの I/O 空間は 256 ポートなので、即値 n、または C の値だけをポート番号として使う。

import { in8Flags } from '../alu';
import type { OpcodeTable } from '../opcode-table';
import { OPERANDS8 } from './operands';

export function registerIO(table: OpcodeTable): void {
  table.define(0xDB, 'IN A,(n)', (cpu) => {
    const port = cpu.fetch8();
    cpu.state.A = cpu.ioRead(port);
    return 11;
  });

  table.define(0xD3, 'OUT (n),A', (cpu) => {
    const port = cpu.fetch8();
    cpu.ioWrite(port, cpu.state.A);
    return 11;
  });
}

/**
 * `ED` の表に、ポート番号を C で指定する入出力を登録する。
 *
 * - `IN r,(C)`: `ED 01 rrr 000`。読んだ値を `r` に入れ、S・Z・P/V（パリティ）を値から決める。12 T
 * - `OUT (C),r`: `ED 01 rrr 001`。フラグを変えない。12 T
 *
 * `rrr` = 6（`(HL)` の位置）の 2 つ（`ED 70` / `ED 71`）は、マニュアルに無い命令なので登録しない（P4-2 (b)）。
 */
export function registerIOEd(table: OpcodeTable): void {
  for (const [code, register] of OPERANDS8.entries()) {
    if (register === '(HL)') {
      continue;
    }

    table.define(0x40 | (code << 3), `IN ${register},(C)`, (cpu) => {
      const value = cpu.ioRead(cpu.state.C);
      cpu.state[register] = value;
      cpu.state.F = in8Flags(value, cpu.state.F);
      return 12;
    });

    table.define(0x41 | (code << 3), `OUT (C),${register}`, (cpu) => {
      cpu.ioWrite(cpu.state.C, cpu.state[register]);
      return 12;
    });
  }
}
