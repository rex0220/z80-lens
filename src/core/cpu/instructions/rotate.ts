// CB のローテート・シフト命令: RLC / RRC / RL / RR / SLA / SRA / SLL / SRL
// （CB の `r` / `(HL)` と、DD CB / FD CB の `(IX+d)` / `(IY+d)`）と、
// ED の、4 ビット単位のローテート: RLD / RRD
//
// 演算とフラグの計算は alu.ts の純粋関数が行う。A だけを回す 1 バイトの命令
// （RLCA / RRCA / RLA / RRA）は accumulator.ts にある。

import { rl8, rlc8, rld, rr8, rrc8, rrd, sla8, sll8, sra8, srl8 } from '../alu';
import type { AluResult } from '../alu';
import type { IndexedBitHandler, OpcodeTable } from '../opcode-table';
import { getHL } from '../state';
import { OPERANDS8 } from './operands';
import type { IndexRegister } from './operands';

/** ローテート・シフト 1 種類。 */
interface ShiftOperation {
  /** ニーモニックのうち、オペランドの手前まで（`'RLC'` など）。 */
  readonly name: string;
  /** 値と現在の F から、結果と新しい F を求める（`alu.ts` の関数）。 */
  calculate(operand: number, flags: number): AluResult;
}

/**
 * ローテート・シフトの一覧。添字がオペコード中の 3bit のコードに対応する
 * （`RLC`=0, `RRC`=1, `RL`=2, `RR`=3, `SLA`=4, `SRA`=5, `SLL`=6, `SRL`=7）。
 *
 * `SLL` はマニュアルに無い命令だが、実機にあり、`ZEXDOC` が検査する（P4-1）。
 */
const SHIFT_OPERATIONS: readonly ShiftOperation[] = Object.freeze([
  { name: 'RLC', calculate: rlc8 },
  { name: 'RRC', calculate: rrc8 },
  { name: 'RL', calculate: rl8 },
  { name: 'RR', calculate: rr8 },
  { name: 'SLA', calculate: sla8 },
  { name: 'SRA', calculate: sra8 },
  { name: 'SLL', calculate: sll8 },
  { name: 'SRL', calculate: srl8 },
]);

/**
 * `CB` の表に、ローテート・シフトを登録する: `CB 00 ooo rrr`（`CB 00`–`CB 3F`）。
 *
 * `ooo` が演算の種類、`rrr` がオペランド（`r` または `(HL)`）。
 * T ステートは、プレフィックスの分を含めて `r` が 8、`(HL)` が 15。
 */
export function registerRotateShift(table: OpcodeTable): void {
  for (const [operationCode, { name, calculate }] of SHIFT_OPERATIONS.entries()) {
    for (const [operandCode, operand] of OPERANDS8.entries()) {
      const opcode = (operationCode << 3) | operandCode;
      const mnemonic = `${name} ${operand}`;

      if (operand === '(HL)') {
        table.define(opcode, mnemonic, (cpu) => {
          const address = getHL(cpu.state);
          const result = calculate(cpu.read8(address), cpu.state.F);
          cpu.write8(address, result.value);
          cpu.state.F = result.flags;
          return 15;
        });
      } else {
        table.define(opcode, mnemonic, (cpu) => {
          const result = calculate(cpu.state[operand], cpu.state.F);
          cpu.state[operand] = result.value;
          cpu.state.F = result.flags;
          return 8;
        });
      }
    }
  }
}

/**
 * `ED` の表に、4 ビット単位のローテートを登録する: `RRD`（`ED 67`）と `RLD`（`ED 6F`）。
 *
 * A の下位 4 ビットと `(HL)` の 8 ビットを、1 桁（4 ビット）ずつ回す。18 T ステート。
 */
export function registerDigitRotate(table: OpcodeTable): void {
  const operations = [
    { opcode: 0x67, mnemonic: 'RRD', calculate: rrd },
    { opcode: 0x6F, mnemonic: 'RLD', calculate: rld },
  ] as const;

  for (const { opcode, mnemonic, calculate } of operations) {
    table.define(opcode, mnemonic, (cpu) => {
      const address = getHL(cpu.state);
      const result = calculate(cpu.state.A, cpu.read8(address), cpu.state.F);
      cpu.write8(address, result.memory);
      cpu.state.A = result.a;
      cpu.state.F = result.flags;
      return 18;
    });
  }
}

/**
 * `DD CB` / `FD CB` の表に、`(IX+d)` / `(IY+d)` のローテート・シフトを登録する:
 * `DD CB d 00 ooo 110`（最後のバイトが `06` `0E` … `3E`）。23 T。
 *
 * 番地（`IX + d`）は、取り出す側が作って渡す（`IndexedBitHandler`）。
 * 結果をレジスタにも入れる形（最後のバイトの下位 3bit が 6 以外。マニュアルに無い命令）は登録しない。
 */
export function registerRotateShiftIndexed(
  table: OpcodeTable<IndexedBitHandler>,
  index: IndexRegister,
): void {
  for (const [operationCode, { name, calculate }] of SHIFT_OPERATIONS.entries()) {
    table.define((operationCode << 3) | 0x06, `${name} (${index.name}+d)`, (cpu, address) => {
      const result = calculate(cpu.read8(address), cpu.state.F);
      cpu.write8(address, result.value);
      cpu.state.F = result.flags;
      return 23;
    });
  }
}
