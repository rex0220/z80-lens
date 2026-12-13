// プレフィックスなし命令のオペコード表を組み立てる。

import { OpcodeTable } from '../opcode-table';
import { registerAccumulator } from './accumulator';
import { registerArithmetic16 } from './arithmetic16';
import { registerArithmetic8 } from './arithmetic8';
import { registerControl } from './control';
import { registerExchange } from './exchange';
import { registerIO } from './io';
import { registerJump } from './jump';
import { registerLoad16 } from './load16';
import { registerLoad8 } from './load8';

/**
 * プレフィックスなしの命令をすべて登録した表を作る。
 *
 * 命令グループの担当オペコードが重なっていると、ここで例外になる。
 */
export function createMainOpcodeTable(): OpcodeTable {
  const table = new OpcodeTable();
  registerControl(table);
  registerLoad8(table);
  registerLoad16(table);
  registerArithmetic8(table);
  registerArithmetic16(table);
  registerJump(table);
  registerIO(table);
  registerExchange(table);
  registerAccumulator(table);
  return table;
}

/**
 * プレフィックスなし命令の表。
 *
 * 組み立て後は変更しない。CPU（実行）と `getInstructionInfo`（逆アセンブラ用の情報）が、
 * この 1 つの表を共有する。
 */
export const MAIN_OPCODE_TABLE: OpcodeTable = createMainOpcodeTable();
