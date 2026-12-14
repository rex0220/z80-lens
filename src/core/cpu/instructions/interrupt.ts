// 割り込みまわりの命令:
// DI / EI（プレフィックスなし）と、ED の IM 0/1/2、RETI / RETN、LD A,I / LD A,R / LD I,A / LD R,A
//
// 割り込みを受け付けるかどうかは、IFF1 が決める（IFF2 は、NMI のあいだ IFF1 を覚えておく控え）。
// 受け付けそのもの（戻り先を積んで、割り込み処理へ飛ぶ）は、命令ではないので、`Z80Cpu` が行う。

import { loadIRFlags } from '../alu';
import type { OpcodeTable } from '../opcode-table';

export function registerInterruptControl(table: OpcodeTable): void {
  // DI: 割り込みを禁止する。フラグ（F）は変えない。
  table.define(0xF3, 'DI', (cpu) => {
    cpu.state.IFF1 = false;
    cpu.state.IFF2 = false;
    return 4;
  });

  // EI: 割り込みを許可する。フラグ（F）は変えない。
  // 次の 1 命令が終わるまでは、INT を受け付けない（`eiDelay`。`EI` / `RET` と並べた割り込み処理の
  // 終わりで、戻る前にもう一度割り込まれないようにするための決まり）。
  table.define(0xFB, 'EI', (cpu) => {
    cpu.state.IFF1 = true;
    cpu.state.IFF2 = true;
    cpu.state.eiDelay = true;
    return 4;
  });
}

/**
 * `ED` の表に、割り込みまわりの命令を登録する。
 *
 * | オペコード | 命令 | T |
 * | :--- | :--- | :--- |
 * | `ED 46` / `ED 56` / `ED 5E` | `IM 0` / `IM 1` / `IM 2` | 8 |
 * | `ED 45` | `RETN` | 14 |
 * | `ED 4D` | `RETI` | 14 |
 * | `ED 47` / `ED 4F` | `LD I,A` / `LD R,A` | 9 |
 * | `ED 57` / `ED 5F` | `LD A,I` / `LD A,R` | 9 |
 *
 * マニュアルに無い写し（`ED 4E` = `IM 0`、`ED 55` = `RETN` など）は登録しない（P4-2 (b)）。
 */
export function registerInterruptEd(table: OpcodeTable): void {
  // IM n: 割り込みモードを選ぶ。フラグは変えない。
  for (const [opcode, mode] of [
    [0x46, 0],
    [0x56, 1],
    [0x5E, 2],
  ] as const) {
    table.define(opcode, `IM ${mode}`, (cpu) => {
      cpu.state.IM = mode;
      return 8;
    });
  }

  // RETN: NMI の処理から戻る。NMI を受け付けたときに下ろした IFF1 を、IFF2 の値へ戻す。
  table.define(0x45, 'RETN', (cpu) => {
    cpu.state.PC = cpu.pop16();
    cpu.state.IFF1 = cpu.state.IFF2;
    return 14;
  });

  // RETI: INT の処理から戻る。CPU の動きは RET と同じ（IFF は変えない。続けて割り込みを
  // 受けるには、戻る前に EI を実行する）。実機では、周辺 IC がこの命令を見て、処理の終わりを知る。
  table.define(0x4D, 'RETI', (cpu) => {
    cpu.state.PC = cpu.pop16();
    return 14;
  });

  // LD I,A / LD R,A: フラグは変えない。R は 8 ビットすべてを書く
  // （bit7 は、この後のオペコードの取り出しでも変わらない）。
  table.define(0x47, 'LD I,A', (cpu) => {
    cpu.state.I = cpu.state.A;
    return 9;
  });
  table.define(0x4F, 'LD R,A', (cpu) => {
    cpu.state.R = cpu.state.A;
    return 9;
  });

  // LD A,I / LD A,R: フラグが変わる（P/V が IFF2 になる）。
  // R は、この命令の 2 回の取り出し（ED とオペコード）で進んだ後の値。
  table.define(0x57, 'LD A,I', (cpu) => {
    const state = cpu.state;
    state.A = state.I;
    state.F = loadIRFlags(state.A, state.IFF2, state.F);
    return 9;
  });
  table.define(0x5F, 'LD A,R', (cpu) => {
    const state = cpu.state;
    state.A = state.R;
    state.F = loadIRFlags(state.A, state.IFF2, state.F);
    return 9;
  });
}
