// ブロック命令のグループ: 転送（`LDI`〜`LDDR`）・比較（`CPI`〜`CPDR`）・入出力（`INI`〜`OTDR`）
// （docs/architecture.md S2b-3 (c)・(d)）。
//
// 1 回のステップは 1 回ぶん。くり返す形は、続けるときに PC を命令の先頭へ戻す（次のステップで、同じ命令を
// もう一度実行する）。分岐の結果（`BranchOutcome` の `repeat`）に、カウンタ・見つかったか・続けるかを入れる。

import { halfBorrow, isZero, signBit } from './bits';
import { CONTROL } from './explainer';
import type { Explainer } from './explainer';
import type { Operation, ValueWrite } from './types';

const HL = { kind: 'indirect', register: 'HL' } as const;

/** くり返す形。 */
const REPEATING: ReadonlySet<Operation> = new Set<Operation>([
  'ldir',
  'lddr',
  'cpir',
  'cpdr',
  'inir',
  'indr',
  'otir',
  'otdr',
]);

export function explainBlock(x: Explainer): void {
  const operation = x.operation;
  const repeats = REPEATING.has(operation);
  let counter: ValueWrite;
  let found: boolean | undefined;

  switch (operation) {
    case 'ldi':
    case 'ldd':
    case 'ldir':
    case 'lddr': {
      // (HL) → (DE)。HL と DE を動かし、BC を 1 減らす。
      const read = x.read(HL, 8);
      const write = x.write({ kind: 'indirect', register: 'DE' }, 8);
      x.transfer(read, write);
      x.readRegister('BC');
      x.writeRegister('HL');
      x.writeRegister('DE');
      counter = x.writeRegister('BC');
      x.setFlag('H', 0, 'fixed-reset');
      x.setFlag('PV', counter.newValue !== 0, 'counter-not-zero');
      x.setFlag('N', 0, 'fixed-reset');
      break;
    }
    case 'cpi':
    case 'cpd':
    case 'cpir':
    case 'cpdr': {
      // A と (HL) を比べる（CP と同じ引き算。C は変えない）。HL を動かし、BC を 1 減らす。
      const a = x.readRegister('A');
      const read = x.read(HL, 8);
      x.readRegister('BC');
      x.toAlu(a, read);
      const result = (a.value - read.value) & 0xFF;
      found = result === 0;
      x.writeRegister('HL');
      counter = x.writeRegister('BC');
      x.setFlag('S', signBit(result, 8), 'sign');
      x.setFlag('Z', isZero(result, 8), 'zero');
      x.setFlag('H', halfBorrow(a.value, read.value, 0, 8), 'half-borrow');
      x.setFlag('PV', counter.newValue !== 0, 'counter-not-zero');
      x.setFlag('N', 1, 'fixed-set');
      x.fromAlu();
      break;
    }
    case 'ini':
    case 'ind':
    case 'inir':
    case 'indr': {
      // ポート (C) → (HL)。HL を動かし、B を 1 減らす。
      const read = x.read({ kind: 'port-c' }, 8);
      const write = x.write(HL, 8);
      x.transfer(read, write);
      x.readRegister('B');
      x.writeRegister('HL');
      counter = x.writeRegister('B');
      blockIoFlags(x, counter.newValue);
      break;
    }
    default: {
      // OUTI・OUTD・OTIR・OTDR: (HL) → ポート (C)。HL を動かし、B を 1 減らす。
      const read = x.read(HL, 8);
      const write = x.write({ kind: 'port-c' }, 8);
      x.transfer(read, write);
      x.readRegister('B');
      x.writeRegister('HL');
      counter = x.writeRegister('B');
      blockIoFlags(x, counter.newValue);
      break;
    }
  }

  const repeating = repeats && counter.newValue !== 0 && found !== true;
  x.branch = {
    kind: 'repeat',
    counterRegister: counter.width === 16 ? 'BC' : 'B',
    counter: counter.newValue,
    found,
    repeats,
    repeating,
  };
  if (repeats) {
    x.flow(counter.place, CONTROL, counter.newValue, counter.width, 'condition');
  }
  if (repeating) {
    // 命令の先頭へ戻す。PC は実行の前と同じ値になるので、書き先には挙げない（変わった状態ではない）。
    x.flow(CONTROL, { kind: 'register', name: 'PC' }, x.step.pc & 0xFFFF, 16, 'jump');
  }
}

/**
 * ブロックの入出力のフラグ: `Z` は `B` が 0 になったか、`N` は 1。マニュアルで不定の `S`・`H`・`P/V` と `C` は、
 * この CPU は変えない（P4-4）ので、決めたフラグに入れない。
 */
function blockIoFlags(x: Explainer, remaining: number): void {
  x.setFlag('Z', remaining === 0, 'counter-zero');
  x.setFlag('N', 1, 'fixed-set');
}
