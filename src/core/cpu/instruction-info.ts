// オペコード 1 つの情報（ニーモニック・長さ・即値の種類）。
//
// 逆アセンブラのための読み出し口。CPU が実行に使うオペコード表（MAIN_OPCODE_TABLE）から
// 作るので、命令を足せば自動的にここにも現れる（命令の表を二重に持たない）。

import { MAIN_OPCODE_TABLE } from './instructions/index';

/**
 * オペコードの後に続く即値の種類。
 *
 * - `'none'`: 即値なし（1 バイト命令）
 * - `'n'`: 8bit の即値（2 バイト命令）
 * - `'nn'`: 16bit の即値。下位バイトが先（3 バイト命令）
 * - `'e'`: 相対ジャンプの変位。符号付き 8bit で、基準は次の命令のアドレス（2 バイト命令）
 */
export type InstructionOperand = 'none' | 'n' | 'nn' | 'e';

export interface InstructionInfo {
  readonly opcode: number;
  /**
   * ニーモニック。レジスタと条件は具体的な名前、即値は `operand` と同じ記号のまま
   * （例: `'LD B,n'`、`'JP NZ,nn'`、`'JR e'`、`'LD (nn),HL'`）。
   */
  readonly mnemonic: string;
  /** オペコードを含む命令全体のバイト数（1〜3）。 */
  readonly length: number;
  readonly operand: InstructionOperand;
}

const OPERAND_LENGTH: Readonly<Record<InstructionOperand, number>> = {
  none: 0,
  n: 1,
  nn: 2,
  e: 1,
};

/** ニーモニックの中の、即値の記号（単語として現れる `n` / `nn` / `e`）。 */
const OPERAND_PATTERN = /\b(nn|n|e)\b/g;

/**
 * ニーモニックから即値の種類を決める。
 *
 * core の外へは公開しない（`src/core/index.ts` に載せない）。テストから直接確かめるために export している。
 *
 * @throws 即値の記号が 2 つ以上ある場合（プレフィックスなしの命令には無い。
 *         表に誤ったニーモニックが登録されたことを、起動時に検出する）。
 */
export function operandOf(mnemonic: string): InstructionOperand {
  const symbols = mnemonic.match(OPERAND_PATTERN) ?? [];
  if (symbols.length > 1) {
    throw new Error(`Mnemonic has more than one operand symbol: "${mnemonic}"`);
  }
  return (symbols[0] as InstructionOperand | undefined) ?? 'none';
}

const INFO_BY_OPCODE: readonly (InstructionInfo | undefined)[] = (() => {
  const table = new Array<InstructionInfo | undefined>(0x100).fill(undefined);
  for (const { opcode, mnemonic } of MAIN_OPCODE_TABLE.defined()) {
    const operand = operandOf(mnemonic);
    table[opcode] = Object.freeze({
      opcode,
      mnemonic,
      length: 1 + OPERAND_LENGTH[operand],
      operand,
    });
  }
  return table;
})();

/**
 * プレフィックスなしのオペコードの情報を返す。未実装のオペコードは undefined。
 *
 * @param opcode 0x00–0xFF。範囲外の値は下位 8bit を使う。
 */
export function getInstructionInfo(opcode: number): InstructionInfo | undefined {
  return INFO_BY_OPCODE[opcode & 0xFF];
}
