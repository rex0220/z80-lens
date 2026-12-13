// オペコード表。
//
// 巨大な switch を作らず、256 要素の表に「命令の処理」を登録する。
// 命令グループごとのモジュール（instructions/*.ts）が、自分の担当オペコードを登録する。

import type { InstructionContext } from './context';

/**
 * 命令 1 つの処理。オペコードは取り出し済み（`PC` はオペコードの次を指している）の状態で
 * 呼ばれ、消費した T ステート数を返す。
 *
 * 条件付きの命令は、条件が成立したか否かで実際にたどった経路の T ステート数を返すこと。
 */
export type InstructionHandler = (cpu: InstructionContext) => number;

export interface InstructionDefinition {
  readonly opcode: number;
  /**
   * 表示用のニーモニック（例: `'LD B,C'`、`'JP NZ,nn'`）。
   * レジスタと条件は具体的な名前、即値は `n` / `nn` / `e` のまま。
   */
  readonly mnemonic: string;
  readonly execute: InstructionHandler;
}

function hex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(2, '0')}`;
}

export class OpcodeTable {
  private readonly definitions: (InstructionDefinition | undefined)[] = new Array<
    InstructionDefinition | undefined
  >(0x100).fill(undefined);

  /**
   * オペコードに命令を登録する。
   *
   * @throws オペコードが 0x00–0xFF の整数でない場合、またはすでに登録済みの場合
   *         （担当の重複を、表を組み立てる時点で検出する）。
   */
  define(opcode: number, mnemonic: string, execute: InstructionHandler): void {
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
  lookup(opcode: number): InstructionDefinition | undefined {
    return this.definitions[opcode & 0xFF];
  }

  /** 登録済みの命令を、オペコードの昇順で返す。 */
  defined(): InstructionDefinition[] {
    return this.definitions.filter((definition) => definition !== undefined);
  }
}
