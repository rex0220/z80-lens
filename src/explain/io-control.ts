// 入出力と制御のグループ（docs/architecture.md S2b-3 (c)）。

import { evenParity, isZero, signBit } from './bits';
import type { Explainer } from './explainer';

/**
 * 入出力（`IN A,(n)`・`IN r,(C)`・`OUT (n),A`・`OUT (C),r`）。
 * `IN r,(C)` だけはフラグを決める: `S`・`Z`・`P/V`（パリティ）は読んだ値、`H`・`N` は 0。
 */
export function explainIo(x: Explainer): void {
  const destination = x.operand(0);
  const source = x.operand(1);
  const read = x.read(source, 8);
  const write = x.write(destination, 8);
  x.transfer(read, write);
  if (x.parsed?.operation === 'in' && source.kind === 'port-c') {
    x.setFlag('S', signBit(read.value, 8), 'sign');
    x.setFlag('Z', isZero(read.value, 8), 'zero');
    x.setFlag('H', 0, 'fixed-reset');
    x.setFlag('PV', evenParity(read.value), 'parity');
    x.setFlag('N', 0, 'fixed-reset');
  }
}

/** 制御（`NOP`・`HALT`・`DI`・`EI`・`IM 0/1/2`）。レジスタは変えず、CPU の状態だけを変える。 */
export function explainControl(x: Explainer): void {
  switch (x.parsed?.operation) {
    case 'halt':
      x.writeCpuState('halted');
      return;
    case 'di':
    case 'ei':
      x.writeCpuState('IFF1');
      x.writeCpuState('IFF2');
      return;
    case 'im':
      x.writeCpuState('IM');
      return;
    default:
      // NOP: 何も変えない。
      return;
  }
}
