// 転送・スタック・交換のグループ（docs/architecture.md S2b-3 (c)）。

import { isZero, signBit } from './bits';
import { FLAG_NAMES, flagOf } from './explainer';
import type { Explainer } from './explainer';
import type { RegisterName } from './types';

/** 8bit の転送（`LD r,r'`・`LD r,n`・`LD r,(HL)`・`LD (IX+d),n`・`LD A,(BC)`・`LD (nn),A` など）。 */
export function explainLoad8(x: Explainer): void {
  const read = x.read(x.operand(1), 8);
  const write = x.write(x.operand(0), 8);
  x.transfer(read, write);
}

/** 16bit の転送（`LD dd,nn`・`LD HL,(nn)`・`LD (nn),dd`・`LD SP,HL`・`LD SP,IX` など）。 */
export function explainLoad16(x: Explainer): void {
  const read = x.read(x.operand(1), 16);
  const write = x.write(x.operand(0), 16);
  x.transfer(read, write);
}

/**
 * 特別なレジスタの転送（`LD A,I`・`LD A,R`・`LD I,A`・`LD R,A`）。
 * `LD A,I`・`LD A,R` だけはフラグを決める: `S`・`Z` は読んだ値、`H`・`N` は 0、`P/V` は `IFF2` の写し。
 */
export function explainLoadSpecial(x: Explainer): void {
  const destination = x.operand(0);
  const read = x.read(x.operand(1), 8);
  const write = x.write(destination, 8);
  x.transfer(read, write);
  if (destination.kind === 'register' && destination.name === 'A') {
    x.setFlag('S', signBit(read.value, 8), 'sign');
    x.setFlag('Z', isZero(read.value, 8), 'zero');
    x.setFlag('H', 0, 'fixed-reset');
    x.setFlag('PV', x.before.IFF2, 'copied-iff2');
    x.setFlag('N', 0, 'fixed-reset');
  }
}

/** スタック（`PUSH qq`・`POP qq`）。`POP AF` は、6 つのフラグをスタックから読み込む。 */
export function explainStack(x: Explainer): void {
  const operand = x.operand(0);
  if (operand.kind !== 'register') {
    throw new Error(`Unexpected stack operand in "${x.info?.mnemonic ?? ''}"`);
  }
  if (x.parsed?.operation === 'push') {
    // SP を 2 減らし、その番地（下位バイト）と次の番地（上位バイト）へ書く。
    const read = x.readRegister(operand.name);
    const write = x.writePlace(x.stackPlace(x.before.SP - 2), 16);
    x.writeRegister('SP');
    x.transfer(read, write, 'stack');
    return;
  }
  const read = x.readPlace(x.stackPlace(x.before.SP), 16);
  const write = x.writeRegister(operand.name);
  x.writeRegister('SP');
  x.transfer(read, write, 'stack');
  if (operand.name === 'AF') {
    for (const flag of FLAG_NAMES) {
      x.setFlag(flag, flagOf(read.value & 0xFF, flag), 'loaded');
    }
  }
}

/** 交換（`EX DE,HL`・`EX AF,AF'`・`EXX`・`EX (SP),HL`・`EX (SP),IX`・`EX (SP),IY`）。 */
export function explainExchange(x: Explainer): void {
  if (x.parsed?.operation === 'exx') {
    exchangeRegisters(x, 'BC', "BC'");
    exchangeRegisters(x, 'DE', "DE'");
    exchangeRegisters(x, 'HL', "HL'");
    return;
  }
  const first = x.operand(0);
  const second = x.operand(1);
  if (first.kind === 'register' && second.kind === 'register') {
    exchangeRegisters(x, first.name, second.name);
    if (first.name === 'AF') {
      // F は、裏の F' にあった値になる。
      for (const flag of FLAG_NAMES) {
        x.setFlag(flag, flagOf(x.before.F_, flag), 'exchanged');
      }
    }
    return;
  }
  // EX (SP),HL / IX / IY: スタックの一番上の 16bit とレジスタを入れ替える（SP は動かない）。
  const memoryRead = x.read(first, 16);
  const registerRead = x.read(second, 16);
  const registerWrite = x.write(second, 16);
  const memoryWrite = x.write(first, 16);
  x.transfer(memoryRead, registerWrite, 'exchange');
  x.transfer(registerRead, memoryWrite, 'exchange');
}

function exchangeRegisters(x: Explainer, first: RegisterName, second: RegisterName): void {
  const firstRead = x.readRegister(first);
  const secondRead = x.readRegister(second);
  const firstWrite = x.writeRegister(first);
  const secondWrite = x.writeRegister(second);
  x.transfer(firstRead, secondWrite, 'exchange');
  x.transfer(secondRead, firstWrite, 'exchange');
}
