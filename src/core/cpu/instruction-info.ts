// 命令 1 つの情報（ニーモニック・長さ・即値と変位の位置）。
//
// 逆アセンブラのための情報。CPU が実行に使う命令の表（`InstructionSet`）から作るので、
// 命令を足せば自動的にここにも現れる（命令の表を二重に持たない）。
// バイト列から命令を引く入り口は decode.ts にある。

import type { InstructionDefinition, OpcodeTable } from './opcode-table';

/**
 * ニーモニックの中の、即値と変位の記号。
 *
 * - `'n'`: 8bit の即値（1 バイト）
 * - `'nn'`: 16bit の即値。下位バイトが先（2 バイト）
 * - `'e'`: 相対ジャンプの変位。符号付き 8bit で、基準は次の命令のアドレス（1 バイト）
 * - `'d'`: `(IX+d)` / `(IY+d)` の変位。符号付き 8bit（1 バイト）
 */
export type OperandSymbol = 'n' | 'nn' | 'e' | 'd';

/** 即値または変位 1 つの、命令の中での位置。 */
export interface InstructionOperand {
  readonly symbol: OperandSymbol;
  /** 命令の先頭（プレフィックスがあればプレフィックス）から数えた、最初のバイトの位置。 */
  readonly offset: number;
}

export interface InstructionInfo {
  /**
   * プレフィックス。無ければ空、あれば `[0xCB]`、`[0xED]`、`[0xDD]`、`[0xFD]`、
   * `[0xDD, 0xCB]`、`[0xFD, 0xCB]` のどれか。
   */
  readonly prefix: readonly number[];
  /** プレフィックスを除いた、最後のオペコード。 */
  readonly opcode: number;
  /**
   * ニーモニック。レジスタと条件は具体的な名前、即値と変位は記号のまま
   * （例: `'LD B,n'`、`'JP NZ,nn'`、`'JR e'`、`'LD (IX+d),n'`）。
   */
  readonly mnemonic: string;
  /** プレフィックスを含む、命令全体のバイト数（1〜4）。 */
  readonly length: number;
  /** 即値と変位。ニーモニックに現れる順（＝バイト列の順）に、0〜2 個。 */
  readonly operands: readonly InstructionOperand[];
}

const OPERAND_SIZE: Readonly<Record<OperandSymbol, number>> = { n: 1, nn: 2, e: 1, d: 1 };

/** ニーモニックの中の記号（単語として現れる `n` / `nn` / `e` / `d`）。レジスタ名は大文字なので当たらない。 */
const OPERAND_PATTERN = /\b(nn|n|e|d)\b/g;

/** 記号の並びとして、Z80 の命令にあり得るもの。 */
const VALID_OPERAND_SEQUENCES: ReadonlySet<string> = new Set(['', 'n', 'nn', 'e', 'd', 'd,n']);

/**
 * ニーモニックから、即値と変位の記号を、現れる順に取り出す。
 *
 * core の外へは公開しない（`src/core/index.ts` に載せない）。テストから直接確かめるために export している。
 *
 * @throws 記号の並びが、Z80 の命令にあり得ないものの場合（`'LD nn,n'` など。
 *         表に誤ったニーモニックが登録されたことを、起動時に検出する）。
 */
export function operandsOf(mnemonic: string): OperandSymbol[] {
  const symbols = (mnemonic.match(OPERAND_PATTERN) ?? []) as OperandSymbol[];
  if (!VALID_OPERAND_SEQUENCES.has(symbols.join(','))) {
    throw new Error(`Mnemonic has an invalid operand sequence (${symbols.join(',')}): "${mnemonic}"`);
  }
  return symbols;
}

/**
 * 表 1 つぶんの情報を作る（添字は、最後のオペコード）。未登録のオペコードは undefined。
 *
 * @param prefix この表の命令の前に付くプレフィックス。
 * @param indexedBit `DD CB d xx` / `FD CB d xx` の表なら真。変位が最後のオペコードの前
 *                   （先頭から 3 バイト目。offset 2）にあり、ほかに即値は無い。
 * @throws ニーモニックの記号の並びが誤っている場合、`indexedBit` の表の命令が変位 `d`
 *         ちょうど 1 つを持たない場合。
 */
export function buildInstructionInfos(
  table: OpcodeTable<unknown>,
  prefix: readonly number[],
  indexedBit = false,
): (InstructionInfo | undefined)[] {
  const infos = new Array<InstructionInfo | undefined>(0x100).fill(undefined);
  const definitions: InstructionDefinition<unknown>[] = table.defined();
  for (const { opcode, mnemonic } of definitions) {
    const symbols = operandsOf(mnemonic);
    let operands: InstructionOperand[];
    let length: number;
    if (indexedBit) {
      if (symbols.length !== 1 || symbols[0] !== 'd') {
        throw new Error(`Indexed bit instruction must have exactly one "d": "${mnemonic}"`);
      }
      operands = [{ symbol: 'd', offset: prefix.length }];
      length = prefix.length + 2;
    } else {
      let offset = prefix.length + 1;
      operands = symbols.map((symbol) => {
        const operand = { symbol, offset };
        offset += OPERAND_SIZE[symbol];
        return operand;
      });
      length = offset;
    }
    infos[opcode] = Object.freeze({
      prefix: Object.freeze([...prefix]),
      opcode,
      mnemonic,
      length,
      operands: Object.freeze(operands.map((operand) => Object.freeze(operand))),
    });
  }
  return infos;
}
