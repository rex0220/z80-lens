// CPU の命令の表にある命令を書き出す、テストの道具（アセンブラの照合のテストと、explain の突き合わせのテストが使う）。

import { decodeInstruction } from '../../src/core';
import type { InstructionInfo } from '../../src/core';

export interface TableInstruction {
  readonly bytes: number[];
  /** 表のニーモニック（`'LD (IX+d),n'` など）。 */
  readonly mnemonic: string;
}

/** CPU の命令の表にある命令を、ニーモニックごとに 1 つ（即値と変位は 0）。 */
export function tableInstructions(): TableInstruction[] {
  const found = new Map<string, number[]>();
  const add = (prefix: number[]): void => {
    const { info, length } = decodeInstruction((at) => prefix[at] ?? 0, 0);
    if (info !== undefined && !found.has(info.mnemonic)) {
      found.set(info.mnemonic, Array.from({ length }, (_, at) => prefix[at] ?? 0));
    }
  };
  for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
    add([opcode]);
    add([0xCB, opcode]);
    add([0xED, opcode]);
    add([0xDD, opcode]);
    add([0xFD, opcode]);
    add([0xDD, 0xCB, 0x00, opcode]);
    add([0xFD, 0xCB, 0x00, opcode]);
  }
  return [...found].map(([mnemonic, bytes]) => ({ mnemonic, bytes }));
}

export interface TableSequence {
  /** 命令のバイト列（即値と変位は 0）。 */
  readonly bytes: number[];
  readonly info: InstructionInfo;
}

/** 並びのプレフィックス（`[]`・`[0xCB]`・`[0xED]`・`[0xDD]`・`[0xFD]`・`[0xDD, 0xCB]`・`[0xFD, 0xCB]`）。 */
export const SEQUENCE_PREFIXES: readonly (readonly number[])[] = [
  [],
  [0xCB],
  [0xED],
  [0xDD],
  [0xFD],
  [0xDD, 0xCB],
  [0xFD, 0xCB],
];

/**
 * CPU の命令の表にある、すべての並び（計 850。`DD 41` のように、同じニーモニックの別の並びも含む）。
 * docs/architecture.md S2b-3 (e)。
 */
export function tableSequences(): TableSequence[] {
  const sequences: TableSequence[] = [];
  for (const prefix of SEQUENCE_PREFIXES) {
    for (let opcode = 0x00; opcode <= 0xFF; opcode++) {
      // DD CB d op / FD CB d op は、変位がオペコードの前にある。
      const template = prefix.length === 2 ? [...prefix, 0x00, opcode] : [...prefix, opcode];
      const { info, length } = decodeInstruction((at) => template[at] ?? 0, 0);
      const samePrefix =
        info !== undefined &&
        info.prefix.length === prefix.length &&
        info.prefix.every((byte, at) => byte === prefix[at]);
      if (info !== undefined && samePrefix && info.opcode === opcode) {
        sequences.push({ bytes: Array.from({ length }, (_, at) => template[at] ?? 0), info });
      }
    }
  }
  return sequences;
}

/** 表のニーモニックを、ソースの書き方（名前と被演算子）にする。変位は 5、即値は 0x12 / 0x1234、相対ジャンプは `$`。 */
export function sourceOf(mnemonic: string): { name: string; operands: string[] } {
  const [name = '', rest = ''] = mnemonic.split(/ (.*)/s);
  const text = rest
    .replace('+d)', '+5)')
    .replace(/\bnn\b/, '0x1234')
    .replace(/\bn\b/, '0x12')
    .replace(/\be\b/, '$');
  return { name, operands: text === '' ? [] : text.split(',') };
}
