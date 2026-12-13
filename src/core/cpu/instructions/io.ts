// I/O 命令: IN A,(n) / OUT (n),A
//
// どちらもフラグを変えない。
//
// 実機は I/O のときに 16bit のアドレス（上位に A の値）をバスへ出すが、
// このシミュレーターの I/O 空間は 256 ポートなので、即値 n だけをポート番号として使う。

import type { OpcodeTable } from '../opcode-table';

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
