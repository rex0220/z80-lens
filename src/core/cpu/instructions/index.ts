// 命令の表（プレフィックスなしと、プレフィックスごとの 6 つ）を組み立てる。

import { OpcodeTable } from '../opcode-table';
import type { IndexedBitHandler } from '../opcode-table';
import { registerAccumulator, registerAccumulatorEd } from './accumulator';
import {
  registerArithmetic16,
  registerArithmetic16Ed,
  registerArithmetic16Indexed,
} from './arithmetic16';
import { registerArithmetic8, registerArithmetic8Indexed } from './arithmetic8';
import { registerBit, registerBitIndexed } from './bit';
import { registerBlock } from './block';
import { registerControl } from './control';
import { registerExchange, registerExchangeIndexed } from './exchange';
import { registerInterruptControl, registerInterruptEd } from './interrupt';
import { registerIO, registerIOEd } from './io';
import { registerJump, registerJumpIndexed } from './jump';
import { registerLoad16, registerLoad16Ed, registerLoad16Indexed } from './load16';
import { registerLoad8, registerLoad8Indexed } from './load8';
import { INDEX_IX, INDEX_IY } from './operands';
import type { IndexRegister } from './operands';
import { registerDigitRotate, registerRotateShift, registerRotateShiftIndexed } from './rotate';

/** プレフィックスのバイト。プレフィックスなしの表（`main`）には、この 4 つを登録しない。 */
export const PREFIX_CB = 0xCB;
export const PREFIX_DD = 0xDD;
export const PREFIX_ED = 0xED;
export const PREFIX_FD = 0xFD;

/**
 * CPU が実行できる命令のすべて。バイト列の形ごとに、表を 1 つずつ持つ。
 *
 * | 表 | バイト列 |
 * | :--- | :--- |
 * | `main` | `xx` |
 * | `cb` | `CB xx` |
 * | `ed` | `ED xx` |
 * | `dd` / `fd` | `DD xx` / `FD xx`（`IX` / `IY` を使う命令） |
 * | `ddcb` / `fdcb` | `DD CB d xx` / `FD CB d xx` |
 *
 * どの表でも、登録されていないオペコードは「未実装」で、CPU はそこで止まる。
 */
export interface InstructionSet {
  readonly main: OpcodeTable;
  readonly cb: OpcodeTable;
  readonly ed: OpcodeTable;
  readonly dd: OpcodeTable;
  readonly fd: OpcodeTable;
  readonly ddcb: OpcodeTable<IndexedBitHandler>;
  readonly fdcb: OpcodeTable<IndexedBitHandler>;
}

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
  registerInterruptControl(table);
  return table;
}

/**
 * `CB xx` の命令をすべて登録した表を作る（256 個すべてが埋まる）。
 *
 * | オペコード | 命令 |
 * | :--- | :--- |
 * | `00`–`3F` | ローテート・シフト（rotate.ts） |
 * | `40`–`FF` | `BIT` / `RES` / `SET`（bit.ts） |
 */
export function createCbOpcodeTable(): OpcodeTable {
  const table = new OpcodeTable();
  registerRotateShift(table);
  registerBit(table);
  return table;
}

/**
 * `ED xx` の命令を登録した表を作る。
 *
 * | オペコード | 命令 |
 * | :--- | :--- |
 * | `40`–`7F` の一部 | `IN r,(C)` / `OUT (C),r`、`ADC HL,ss` / `SBC HL,ss`、`LD (nn),dd` / `LD dd,(nn)`、`NEG`、`RLD` / `RRD` |
 * | `45`–`5F` の一部 | 割り込みまわり: `IM 0/1/2`、`RETI` / `RETN`、`LD A,I` / `LD A,R` / `LD I,A` / `LD R,A`（interrupt.ts） |
 * | `A0`–`BB` の一部 | ブロック命令（block.ts） |
 *
 * 公開されている命令のすべて（58 個）。それ以外の場所（マニュアルに無い並び）は、登録しない
 * （未実装で止まる。P4-2 (b)）。
 */
export function createEdOpcodeTable(): OpcodeTable {
  const table = new OpcodeTable();
  registerIOEd(table);
  registerArithmetic16Ed(table);
  registerLoad16Ed(table);
  registerAccumulatorEd(table);
  registerDigitRotate(table);
  registerBlock(table);
  registerInterruptEd(table);
  return table;
}

/**
 * `DD xx`（`index` が `IX`）/ `FD xx`（`IY`）の表を作る。
 *
 * プレフィックスなしの命令の `HL` / `H` / `L` / `(HL)` を、`IX` / `IXH` / `IXL` / `(IX+d)` に
 * 読み替えた命令だけが入る（110 個。読み替えの起きないオペコードは、未実装で止まる）。
 * `DD` と `FD` は、同じ登録の関数を、レジスタを替えて呼ぶ。
 */
export function createIndexOpcodeTable(index: IndexRegister): OpcodeTable {
  const table = new OpcodeTable();
  registerLoad8Indexed(table, index);
  registerLoad16Indexed(table, index);
  registerArithmetic8Indexed(table, index);
  registerArithmetic16Indexed(table, index);
  registerJumpIndexed(table, index);
  registerExchangeIndexed(table, index);
  return table;
}

/**
 * `DD CB d xx`（`index` が `IX`）/ `FD CB d xx`（`IY`）の表を作る。
 *
 * `(IX+d)` へのローテート・シフトと `BIT` / `RES` / `SET`（32 個。最後のバイトの下位 3bit が 6）。
 */
export function createIndexBitOpcodeTable(index: IndexRegister): OpcodeTable<IndexedBitHandler> {
  const table = new OpcodeTable<IndexedBitHandler>();
  registerRotateShiftIndexed(table, index);
  registerBitIndexed(table, index);
  return table;
}

/**
 * 表の組が、取り出しの流れ（`Z80Cpu` と `decode.ts`）の前提を満たすことを確かめる。
 *
 * - `main` にプレフィックスの 4 つが登録されていない（登録されていると、プレフィックスとして
 *   扱われず、その先の表へ進めなくなる）
 * - `dd` / `fd` に `0xCB` が登録されていない（`DD CB` / `FD CB` は `ddcb` / `fdcb` へ進む）
 *
 * @throws 満たさない場合。
 */
export function assertValidInstructionSet(set: InstructionSet): void {
  for (const prefix of [PREFIX_CB, PREFIX_DD, PREFIX_ED, PREFIX_FD]) {
    const definition = set.main.lookup(prefix);
    if (definition !== undefined) {
      throw new Error(
        `Prefix 0x${prefix.toString(16).toUpperCase()} must not be defined in the main table ` +
          `("${definition.mnemonic}")`,
      );
    }
  }
  for (const [name, table] of [
    ['DD', set.dd],
    ['FD', set.fd],
  ] as const) {
    const definition = table.lookup(PREFIX_CB);
    if (definition !== undefined) {
      throw new Error(
        `Opcode 0xCB must not be defined in the ${name} table ("${definition.mnemonic}")`,
      );
    }
  }
}

/**
 * 命令をすべて登録した、表の組を作る（公開されている命令の全部と、P4-2 (b) で決めた非公開の命令）。
 */
export function createInstructionSet(): InstructionSet {
  const set: InstructionSet = Object.freeze({
    main: createMainOpcodeTable(),
    cb: createCbOpcodeTable(),
    ed: createEdOpcodeTable(),
    dd: createIndexOpcodeTable(INDEX_IX),
    fd: createIndexOpcodeTable(INDEX_IY),
    ddcb: createIndexBitOpcodeTable(INDEX_IX),
    fdcb: createIndexBitOpcodeTable(INDEX_IY),
  });
  assertValidInstructionSet(set);
  return set;
}

/**
 * CPU が既定で使う表の組。
 *
 * 組み立て後は変更しない。CPU（実行）と `decodeInstruction`（逆アセンブラ用の情報）が、
 * この 1 組を共有する。
 */
export const INSTRUCTION_SET: InstructionSet = createInstructionSet();

/** プレフィックスなし命令の表（`INSTRUCTION_SET.main`）。 */
export const MAIN_OPCODE_TABLE: OpcodeTable = INSTRUCTION_SET.main;
