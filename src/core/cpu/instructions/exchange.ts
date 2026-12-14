// 交換命令: EX DE,HL / EX AF,AF' / EXX / EX (SP),HL と、DD / FD の EX (SP),IX / EX (SP),IY
//
// どの命令も演算をしない。EX AF,AF' では F が F' の値に入れ替わるが、
// それ以外の命令はフラグを変えない。

import type { OpcodeTable } from '../opcode-table';
import type { CpuState } from '../state';
import type { IndexRegister } from './operands';

/** 入れ替えの対象になる 8bit レジスタ（主レジスタと裏レジスタ）。 */
type ByteRegister =
  | 'A' | 'F' | 'B' | 'C' | 'D' | 'E' | 'H' | 'L'
  | 'A_' | 'F_' | 'B_' | 'C_' | 'D_' | 'E_' | 'H_' | 'L_';

function swap(state: CpuState, first: ByteRegister, second: ByteRegister): void {
  const value = state[first];
  state[first] = state[second];
  state[second] = value;
}

export function registerExchange(table: OpcodeTable): void {
  table.define(0xEB, 'EX DE,HL', (cpu) => {
    swap(cpu.state, 'D', 'H');
    swap(cpu.state, 'E', 'L');
    return 4;
  });

  table.define(0x08, "EX AF,AF'", (cpu) => {
    swap(cpu.state, 'A', 'A_');
    swap(cpu.state, 'F', 'F_');
    return 4;
  });

  // EXX: BC・DE・HL を裏レジスタと入れ替える。AF と IX・IY は対象外。
  table.define(0xD9, 'EXX', (cpu) => {
    swap(cpu.state, 'B', 'B_');
    swap(cpu.state, 'C', 'C_');
    swap(cpu.state, 'D', 'D_');
    swap(cpu.state, 'E', 'E_');
    swap(cpu.state, 'H', 'H_');
    swap(cpu.state, 'L', 'L_');
    return 4;
  });

  // EX (SP),HL: スタックの一番上の 16bit と HL を入れ替える。SP は動かない。
  // メモリアクセスの順は実機と同じ: 下位を読む → 上位を読む → 上位を書く → 下位を書く。
  // スタックが ROM を指していると書き込みは無視されるが、HL には読んだ値が入る。
  table.define(0xE3, 'EX (SP),HL', (cpu) => {
    const state = cpu.state;
    const low = cpu.read8(state.SP);
    const high = cpu.read8(state.SP + 1);
    cpu.write8(state.SP + 1, state.H);
    cpu.write8(state.SP, state.L);
    state.H = high;
    state.L = low;
    return 19;
  });
}

/**
 * `DD` / `FD` の表に、`EX (SP),IX` / `EX (SP),IY`（`DD E3` / `FD E3`）を登録する。23 T。
 *
 * メモリアクセスの順は `EX (SP),HL` と同じ。`EX DE,HL` と `EXX` は読み替えない
 * （`DD` / `FD` の表には登録しない）。
 */
export function registerExchangeIndexed(table: OpcodeTable, index: IndexRegister): void {
  const { pair, high, low } = index;

  table.define(0xE3, `EX (SP),${pair.name}`, (cpu) => {
    const state = cpu.state;
    const lowByte = cpu.read8(state.SP);
    const highByte = cpu.read8(state.SP + 1);
    cpu.write8(state.SP + 1, high.get(state));
    cpu.write8(state.SP, low.get(state));
    pair.set(state, (highByte << 8) | lowByte);
    return 23;
  });
}
