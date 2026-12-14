// CB のビット操作命令: BIT / RES / SET
// （CB の `r` / `(HL)` と、DD CB / FD CB の `(IX+d)` / `(IY+d)`）
//
// 演算とフラグの計算は alu.ts の純粋関数が行う。

import { bit8, bit8Indexed, res8, set8 } from '../alu';
import type { IndexedBitHandler, OpcodeTable } from '../opcode-table';
import { getHL } from '../state';
import { OPERANDS8 } from './operands';
import type { IndexRegister } from './operands';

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

/** `RES` / `SET`。オペコードは `baseOpcode | (bbb << 3) | rrr`。 */
const BIT_CHANGES = [
  { name: 'RES', baseOpcode: 0x80, calculate: res8 },
  { name: 'SET', baseOpcode: 0xC0, calculate: set8 },
] as const;

/**
 * `RES b,r` / `RES b,(HL)`: `CB 10 bbb rrr`（`CB 80`–`CB BF`）、
 * `SET b,r` / `SET b,(HL)`: `CB 11 bbb rrr`（`CB C0`–`CB FF`）。
 *
 * フラグは変えない。T ステートは `r` が 8、`(HL)` が 15。
 */
function registerBitChange(table: OpcodeTable): void {
  for (const { name, baseOpcode, calculate } of BIT_CHANGES) {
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

/**
 * `DD CB` / `FD CB` の表に、`(IX+d)` / `(IY+d)` のビット操作を登録する。
 *
 * - `BIT b,(IX+d)`: `DD CB d 01 bbb 110`。20 T。値は変えない。
 * - `RES b,(IX+d)`: `DD CB d 10 bbb 110`、`SET b,(IX+d)`: `DD CB d 11 bbb 110`。23 T。
 *
 * 番地（`IX + d`）は、取り出す側が作って渡す（`IndexedBitHandler`）。
 * 最後のバイトの下位 3bit が 6 以外の形（マニュアルに無い命令）は登録しない。
 */
export function registerBitIndexed(table: OpcodeTable<IndexedBitHandler>, index: IndexRegister): void {
  const memory = `(${index.name}+d)`;

  for (const bit of BITS) {
    table.define(0x46 | (bit << 3), `BIT ${bit},${memory}`, (cpu, address) => {
      cpu.state.F = bit8Indexed(bit, cpu.read8(address), address, cpu.state.F);
      return 20;
    });

    for (const { name, baseOpcode, calculate } of BIT_CHANGES) {
      table.define(baseOpcode | (bit << 3) | 0x06, `${name} ${bit},${memory}`, (cpu, address) => {
        cpu.write8(address, calculate(bit, cpu.read8(address)));
        return 23;
      });
    }
  }
}
