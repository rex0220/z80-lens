// ED のブロック命令: 転送（LDI / LDD / LDIR / LDDR）、比較（CPI / CPD / CPIR / CPDR）、
// 入力（INI / IND / INIR / INDR）、出力（OUTI / OUTD / OTIR / OTDR）
//
// どれも「1 バイトを扱い、ポインタ（HL、転送は DE も）を 1 動かし、カウンタ（BC または B）を
// 1 減らす」命令。くり返す形（`LDIR` など）は、1 回のステップでは 1 回ぶんだけ実行し、続けるなら
// PC を命令の先頭へ戻す（次のステップで、同じ命令をもう一度取り出して実行する）。実機と同じ進み方で、
// Step で 1 バイトずつ動くのが見え、あいだに割り込みも入る（P4-4）。
//
// 入出力のポート番号は C（8bit）。実機が上位に出す B は使わない。

import { blockCompareFlags, blockIoFlags, blockTransferFlags } from '../alu';
import { FLAG_Z } from '../flags';
import type { InstructionContext } from '../context';
import type { OpcodeTable } from '../opcode-table';
import { getBC, getDE, getHL, setBC, setDE, setHL } from '../state';

/** ブロック命令 1 種類（転送・比較・入力・出力）。 */
interface BlockOperation {
  /**
   * ニーモニック。並びは、オペコードの bit4（くり返す）・bit3（減らす）の順:
   * 1 回だけ・増やす、1 回だけ・減らす、くり返す・増やす、くり返す・減らす。
   */
  readonly names: readonly [string, string, string, string];
  /**
   * 1 回ぶんを実行する。
   *
   * @param delta ポインタの動く向き（+1 または -1）。
   * @returns くり返す形が、もう 1 回実行するべきなら真。
   */
  execute(cpu: InstructionContext, delta: 1 | -1): boolean;
}

/** `(HL)` → `(DE)` へ 1 バイト転送し、HL と DE を動かし、BC を 1 減らす。BC が 0 になるまで続ける。 */
function transfer(cpu: InstructionContext, delta: 1 | -1): boolean {
  const { state } = cpu;
  const source = getHL(state);
  const destination = getDE(state);
  const value = cpu.read8(source);
  cpu.write8(destination, value);

  const remaining = (getBC(state) - 1) & 0xFFFF;
  setHL(state, (source + delta) & 0xFFFF);
  setDE(state, (destination + delta) & 0xFFFF);
  setBC(state, remaining);
  state.F = blockTransferFlags(state.A, value, remaining, state.F);
  return remaining !== 0;
}

/** A と `(HL)` を比べ、HL を動かし、BC を 1 減らす。一致するか、BC が 0 になるまで続ける。 */
function compare(cpu: InstructionContext, delta: 1 | -1): boolean {
  const { state } = cpu;
  const address = getHL(state);
  const value = cpu.read8(address);

  const remaining = (getBC(state) - 1) & 0xFFFF;
  setHL(state, (address + delta) & 0xFFFF);
  setBC(state, remaining);
  state.F = blockCompareFlags(state.A, value, remaining, state.F);
  return remaining !== 0 && (state.F & FLAG_Z) === 0;
}

/** ポート C から読んだ 1 バイトを `(HL)` へ書き、HL を動かし、B を 1 減らす。B が 0 になるまで続ける。 */
function input(cpu: InstructionContext, delta: 1 | -1): boolean {
  const { state } = cpu;
  const address = getHL(state);
  cpu.write8(address, cpu.ioRead(state.C));

  const remaining = (state.B - 1) & 0xFF;
  setHL(state, (address + delta) & 0xFFFF);
  state.B = remaining;
  state.F = blockIoFlags(remaining, state.F);
  return remaining !== 0;
}

/** `(HL)` の 1 バイトをポート C へ出し、HL を動かし、B を 1 減らす。B が 0 になるまで続ける。 */
function output(cpu: InstructionContext, delta: 1 | -1): boolean {
  const { state } = cpu;
  const address = getHL(state);
  cpu.ioWrite(state.C, cpu.read8(address));

  const remaining = (state.B - 1) & 0xFF;
  setHL(state, (address + delta) & 0xFFFF);
  state.B = remaining;
  state.F = blockIoFlags(remaining, state.F);
  return remaining !== 0;
}

/** ブロック命令の一覧。添字がオペコードの下位 2 ビットに対応する（転送=0, 比較=1, 入力=2, 出力=3）。 */
const BLOCK_OPERATIONS: readonly BlockOperation[] = Object.freeze([
  { names: ['LDI', 'LDD', 'LDIR', 'LDDR'], execute: transfer },
  { names: ['CPI', 'CPD', 'CPIR', 'CPDR'], execute: compare },
  { names: ['INI', 'IND', 'INIR', 'INDR'], execute: input },
  { names: ['OUTI', 'OUTD', 'OTIR', 'OTDR'], execute: output },
]);

/**
 * `ED` の表に、ブロック命令を登録する: `ED 101 r d 0 kk`（`ED A0`–`A3`、`A8`–`AB`、`B0`–`B3`、`B8`–`BB`）。
 *
 * `r` = 1 でくり返す形、`d` = 1 でポインタを減らす形、`kk` が命令の種類。
 * T ステートは 16。くり返す形が PC を戻すときは 21。
 */
export function registerBlock(table: OpcodeTable): void {
  for (const [kind, operation] of BLOCK_OPERATIONS.entries()) {
    for (const [direction, delta] of ([1, -1] as const).entries()) {
      const once = 0xA0 | (direction << 3) | kind;
      const [increment, decrement, incrementRepeat, decrementRepeat] = operation.names;

      table.define(once, direction === 0 ? increment : decrement, (cpu) => {
        operation.execute(cpu, delta);
        return 16;
      });

      table.define(once | 0x10, direction === 0 ? incrementRepeat : decrementRepeat, (cpu) => {
        if (operation.execute(cpu, delta)) {
          // 命令の先頭（ED の位置）へ戻す。次のステップで、同じ命令をもう一度実行する。
          cpu.state.PC = (cpu.state.PC - 2) & 0xFFFF;
          return 21;
        }
        return 16;
      });
    }
  }
}
