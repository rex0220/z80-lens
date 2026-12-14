// 割り込みを制御する命令: DI / EI
//
// 割り込みを受け付けるかどうかは、IFF1 が決める（IFF2 は、NMI のあいだ IFF1 を覚えておく控え）。
//
// いまは、2 つのフリップフロップを書き換えるだけ。割り込みの受け付け、`EI` の直後の 1 命令の
// あいだ受け付けない決まり、`IM` / `RETI` / `RETN` / `LD A,I` などは、Phase 4 のステップ 5 で足す。

import type { OpcodeTable } from '../opcode-table';

export function registerInterruptControl(table: OpcodeTable): void {
  // DI: 割り込みを禁止する。フラグ（F）は変えない。
  table.define(0xF3, 'DI', (cpu) => {
    cpu.state.IFF1 = false;
    cpu.state.IFF2 = false;
    return 4;
  });

  // EI: 割り込みを許可する。フラグ（F）は変えない。
  table.define(0xFB, 'EI', (cpu) => {
    cpu.state.IFF1 = true;
    cpu.state.IFF2 = true;
    return 4;
  });
}
