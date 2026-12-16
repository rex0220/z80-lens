// ジャンプ・DJNZ・コールとリターンのグループ（docs/architecture.md S2b-3 (c)）。
//
// 条件は、実行前の F を core の `testCondition` で調べる。成立したときだけ PC への書き込みを挙げる
// （成立しなかったときは、PC は次の命令へ進むだけ）。

import { testCondition } from '../core';
import type { Condition } from '../core';
import { ALU, CONTROL, FLAGS } from './explainer';
import type { Explainer } from './explainer';
import type { FlagName } from './types';

/** 条件が調べるフラグ。 */
const CONDITION_FLAGS: Readonly<Record<Condition, FlagName>> = {
  NZ: 'Z',
  Z: 'Z',
  NC: 'C',
  C: 'C',
  PO: 'PV',
  PE: 'PV',
  P: 'S',
  M: 'S',
};

/** ジャンプ（`JP nn`・`JP cc,nn`・`JP (HL)`・`JP (IX)`・`JP (IY)`・`JR e`・`JR cc,e`）。 */
export function explainJump(x: Explainer): void {
  const condition = conditionOf(x);
  const last = x.operand(condition === undefined ? 0 : 1);
  if (last.kind === 'indirect') {
    // JP (HL) / (IX) / (IY): 番地のメモリではなく、レジスタの値そのものへ飛ぶ。
    const read = x.readRegister(last.register);
    x.branch = { kind: 'jump', condition: undefined, taken: true, target: read.value };
    const write = x.writeRegister('PC');
    x.transfer(read, write, 'jump');
    return;
  }
  let target: number;
  if (last.kind === 'relative') {
    x.readRelative();
    target = x.relativeTarget();
  } else {
    target = x.read(last, 16).value;
  }
  const taken = judge(x, condition);
  x.branch = { kind: 'jump', condition, taken, target };
  if (taken) {
    const write = x.writeRegister('PC');
    x.flow(CONTROL, write.place, target, 16, 'jump');
  }
}

/** `DJNZ e`: `B` を 1 減らし、0 でなければ飛ぶ。 */
export function explainDjnz(x: Explainer): void {
  const read = x.readRegister('B');
  x.readRelative();
  const write = x.writeRegister('B');
  x.flow(read.place, ALU, read.value, 8, 'operand');
  x.flow(ALU, write.place, write.newValue, 8, 'result');
  x.flow(write.place, CONTROL, write.newValue, 8, 'condition');
  const target = x.relativeTarget();
  const taken = write.newValue !== 0;
  x.branch = { kind: 'djnz', counter: write.newValue, taken, target };
  if (taken) {
    const pc = x.writeRegister('PC');
    x.flow(CONTROL, pc.place, target, 16, 'jump');
  }
}

/** コールとリターン（`CALL`・`CALL cc`・`RET`・`RET cc`・`RETI`・`RETN`・`RST`）。 */
export function explainCallReturn(x: Explainer): void {
  switch (x.parsed?.operation) {
    case 'call':
      explainCall(x);
      return;
    case 'rst': {
      const operand = x.operand(0);
      if (operand.kind !== 'number') {
        throw new Error(`Unexpected RST operand in "${x.info?.mnemonic ?? ''}"`);
      }
      x.branch = { kind: 'jump', condition: undefined, taken: true, target: operand.value };
      pushAndJump(x, operand.value);
      return;
    }
    default:
      explainReturn(x);
  }
}

function explainCall(x: Explainer): void {
  const condition = conditionOf(x);
  const target = x.read(x.operand(condition === undefined ? 0 : 1), 16).value;
  const taken = judge(x, condition);
  x.branch = { kind: 'jump', condition, taken, target };
  if (taken) {
    pushAndJump(x, target);
  }
}

/** 戻り先（次の命令の番地）をスタックへ積み、`target` へ飛ぶ。 */
function pushAndJump(x: Explainer, target: number): void {
  const read = x.readReturnAddress();
  const write = x.writePlace(x.stackPlace(x.before.SP - 2), 16);
  x.writeRegister('SP');
  const pc = x.writeRegister('PC');
  x.transfer(read, write, 'stack');
  x.flow(CONTROL, pc.place, target, 16, 'jump');
}

function explainReturn(x: Explainer): void {
  const condition = conditionOf(x);
  const taken = judge(x, condition);
  if (!taken) {
    x.branch = { kind: 'jump', condition, taken, target: undefined };
    return;
  }
  const read = x.readPlace(x.stackPlace(x.before.SP), 16);
  const pc = x.writeRegister('PC');
  x.writeRegister('SP');
  x.transfer(read, pc, 'stack');
  x.branch = { kind: 'jump', condition, taken, target: read.value };
  if (x.parsed?.operation === 'retn') {
    // RETN: NMI の前の IFF1 を、控えの IFF2 から戻す。
    x.readCpuState('IFF2');
    x.writeCpuState('IFF1');
  }
}

function conditionOf(x: Explainer): Condition | undefined {
  const first = x.parsed?.operands[0];
  return first?.kind === 'condition' ? first.condition : undefined;
}

/** 条件を調べる（条件なしは成立）。調べたフラグを「判定に使った」として挙げ、フラグ → 制御部の矢印を足す。 */
function judge(x: Explainer, condition: Condition | undefined): boolean {
  if (condition === undefined) {
    return true;
  }
  const value = x.useFlag(CONDITION_FLAGS[condition], 'condition');
  x.flow(FLAGS, CONTROL, value, 8, 'condition');
  return testCondition(condition, x.before.F);
}
