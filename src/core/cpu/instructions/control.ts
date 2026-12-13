// 制御命令: NOP / HALT

import type { OpcodeTable } from '../opcode-table';

export function registerControl(table: OpcodeTable): void {
  table.define(0x00, 'NOP', () => 4);

  // HALT: 停止状態に入る。PC はすでに HALT の次を指しており、そのまま進めておく
  // （割り込みで復帰するとき、スタックへ積む戻り先が HALT の次になる）。
  // 停止中の動作は Z80Cpu.step() が扱う。
  table.define(0x76, 'HALT', (cpu) => {
    cpu.state.halted = true;
    return 4;
  });
}
