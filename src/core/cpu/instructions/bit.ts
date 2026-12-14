// CB のビット操作命令: BIT / RES / SET
//
// 演算とフラグの計算は alu.ts の純粋関数が行う。

import { bit8, res8, set8 } from '../alu';
import type { OpcodeTable } from '../opcode-table';
import { getHL } from '../state';
import { OPERANDS8 } from './operands';

/** ビットの番号 `b`（0〜7）。オペコード中の 3bit のコードと同じ。 */
const BITS: readonly number[] = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7]);

export function registerBit(table: OpcodeTable): void {
  registerBitTest(table);
  registerBitChange(table);
}

/**
 * `BIT b,r` / `BIT b,(HL)`: `CB 01 bbb rrr`（`CB 40`–`CB 7F`）。
 *
 * 値は変えず、フラグだけを変える。T ステートは `r` が 8、`(HL)` が 12
 * （書き戻さないので、`RES` / `SET` の 15 より短い）。
 */
function registerBitTest(table: OpcodeTable): void {
  for (const bit of BITS) {
    for (const [operandCode, operand] of OPERANDS8.entries()) {
      const opcode = 0x40 | (bit << 3) | operandCode;
      const mnemonic = `BIT ${bit},${operand}`;

      if (operand === '(HL)') {
        table.define(opcode, mnemonic, (cpu) => {
          cpu.state.F = bit8(bit, cpu.read8(getHL(cpu.state)), cpu.state.F);
          return 12;
        });
      } else {
        table.define(opcode, mnemonic, (cpu) => {
          cpu.state.F = bit8(bit, cpu.state[operand], cpu.state.F);
          return 8;
        });
      }
    }
  }
}

/**
 * `RES b,r` / `RES b,(HL)`: `CB 10 bbb rrr`（`CB 80`–`CB BF`）、
 * `SET b,r` / `SET b,(HL)`: `CB 11 bbb rrr`（`CB C0`–`CB FF`）。
 *
 * フラグは変えない。T ステートは `r` が 8、`(HL)` が 15。
 */
function registerBitChange(table: OpcodeTable): void {
  const operations = [
    { name: 'RES', baseOpcode: 0x80, calculate: res8 },
    { name: 'SET', baseOpcode: 0xC0, calculate: set8 },
  ] as const;

  for (const { name, baseOpcode, calculate } of operations) {
    for (const bit of BITS) {
      for (const [operandCode, operand] of OPERANDS8.entries()) {
        const opcode = baseOpcode | (bit << 3) | operandCode;
        const mnemonic = `${name} ${bit},${operand}`;

        if (operand === '(HL)') {
          table.define(opcode, mnemonic, (cpu) => {
            const address = getHL(cpu.state);
            cpu.write8(address, calculate(bit, cpu.read8(address)));
            return 15;
          });
        } else {
          table.define(opcode, mnemonic, (cpu) => {
            cpu.state[operand] = calculate(bit, cpu.state[operand]);
            return 8;
          });
        }
      }
    }
  }
}
