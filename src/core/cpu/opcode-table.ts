// オペコード表。
//
// 巨大な switch を作らず、256 要素の表に「命令の処理」を登録する。
// 命令グループごとのモジュール（instructions/*.ts）が、自分の担当オペコードを登録する。
//
// 表は、プレフィックスごとに 1 つずつある（instructions/index.ts の `InstructionSet`）。

import type { InstructionContext } from './context';

/**
 * 命令 1 つの処理。オペコードは取り出し済み（`PC` はオペコードの次を指している）の状態で
 * 呼ばれ、消費した T ステート数を返す。
 *
 * 条件付きの命令は、条件が成立したか否かで実際にたどった経路の T ステート数を返すこと。
 */
export type InstructionHandler = (cpu: InstructionContext) => number;

/**
 * `DD CB d xx` / `FD CB d xx` の命令 1 つの処理。
 *
 * この形の命令は、変位 `d` が最後のオペコードの前にある。取り出す側（`Z80Cpu`）が 4 バイトを
 * すべて取り出し、`IX + d` / `IY + d` の番地（0x0000–0xFFFF）を作って渡す。
 * 返すのは、プレフィックスの分を含めた T ステート数。
 */
export type IndexedBitHandler = (cpu: InstructionContext, address: number) => number;

export interface InstructionDefinition<Handler = InstructionHandler> {
  /** プレフィックスを除いた、最後のオペコード。 */
  readonly opcode: number;
  /**
   * 表示用のニーモニック（例: `'LD B,C'`、`'JP NZ,nn'`、`'LD A,(IX+d)'`）。
   * レジスタと条件は具体的な名前、即値と変位は `n` / `nn` / `e` / `d` のまま。
   */
  readonly mnemonic: string;
  readonly execute: Handler;
}

function hex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(2, '0')}`;
}

export class OpcodeTable<Handler = InstructionHandler> {
  private readonly definitions: (InstructionDefinition<Handler> | undefined)[] = new Array<
    InstructionDefinition<Handler> | undefined
  >(0x100).fill(undefined);

  /**
   * オペコードに命令を登録する。
   *
   * @throws オペコードが 0x00–0xFF の整数でない場合、またはすでに登録済みの場合
   *         （担当の重複を、表を組み立てる時点で検出する）。
   */
  define(opcode: number, mnemonic: string, execute: Handler): void {
    if (!Number.isInteger(opcode) || opcode < 0x00 || opcode > 0xFF) {
      throw new RangeError(`Opcode must be an integer in 0x00-0xFF: ${opcode} (${mnemonic})`);
    }
    const existing = this.definitions[opcode];
    if (existing !== undefined) {
      throw new Error(
        `Opcode ${hex(opcode)} is already defined as "${existing.mnemonic}" ` +
          `(tried to define "${mnemonic}")`,
      );
    }
    this.definitions[opcode] = Object.freeze({ opcode, mnemonic, execute });
  }

  /** 登録済みの命令を返す。未登録（未実装）なら `undefined`。 */
  lookup(opcode: number): InstructionDefinition<Handler> | undefined {
    return this.definitions[opcode & 0xFF];
  }

  /** 登録済みの命令を、オペコードの昇順で返す。 */
  defined(): InstructionDefinition<Handler>[] {
    return this.definitions.filter((definition) => definition !== undefined);
  }
}
