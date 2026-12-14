// バイト列から命令を引く（逆アセンブラのための読み出し口）。
//
// CPU（z80.ts の `advance()`）と同じ順で表をたどる:
//
//   xx            → main
//   CB xx         → cb
//   ED xx         → ed
//   DD xx / FD xx → dd / fd
//   DD CB d xx / FD CB d xx → ddcb / fdcb（最後のバイトで決まる）
//
// CPU の側は、1 命令ごとにオブジェクトを作らないよう、同じたどり方を自分で持っている。
// 2 つが食い違わないことは、テスト（tests/core/cpu/decode.test.ts）で突き合わせる。

import { buildInstructionInfos } from './instruction-info';
import type { InstructionInfo } from './instruction-info';
import { INSTRUCTION_SET, PREFIX_CB, PREFIX_DD, PREFIX_ED, PREFIX_FD } from './instructions/index';
import { assertValidInstructionSet } from './instructions/index';
import type { InstructionSet } from './instructions/index';

/** `address` から始まるバイト列を、CPU がどう読むか。 */
export interface DecodedInstruction {
  /** 命令の情報。CPU が実行できない並び（未実装）なら undefined。 */
  readonly info: InstructionInfo | undefined;
  /**
   * バイト数。命令なら命令全体の長さ（1〜4）。未実装なら、CPU が命令を決めるために見た
   * バイト数（プレフィックスなしは 1、`CB xx` / `ED xx` / `DD xx` / `FD xx` は 2、
   * `DD CB d xx` / `FD CB d xx` は 4）。
   */
  readonly length: number;
}

/** メモリの副作用のない読み出し（`MemoryBus.peek`）。アドレスは 0x0000–0xFFFF で渡される。 */
export type PeekFunction = (address: number) => number;

/** バイト列から命令を引く関数。 */
export type InstructionDecoder = (peek: PeekFunction, address: number) => DecodedInstruction;

const UNIMPLEMENTED: readonly DecodedInstruction[] = Object.freeze(
  [0, 1, 2, 3, 4].map((length) => Object.freeze({ info: undefined, length })),
);
const UNIMPLEMENTED_1 = UNIMPLEMENTED[1]!;
const UNIMPLEMENTED_2 = UNIMPLEMENTED[2]!;
const UNIMPLEMENTED_4 = UNIMPLEMENTED[4]!;

type DecodedTable = readonly (DecodedInstruction | undefined)[];

function decodedTable(infos: readonly (InstructionInfo | undefined)[]): DecodedTable {
  return infos.map((info) =>
    info === undefined ? undefined : Object.freeze({ info, length: info.length }),
  );
}

/**
 * 表の組から、バイト列を引く関数を作る。
 *
 * 情報は作るときにすべて用意するので、引くたびにオブジェクトを作らない
 * （同じ命令には、同じオブジェクトを返す）。
 *
 * @throws 表の組が前提を満たさない場合（`assertValidInstructionSet`）、
 *         ニーモニックの記号の並びが誤っている場合。
 */
export function createInstructionDecoder(set: InstructionSet): InstructionDecoder {
  assertValidInstructionSet(set);
  const main = decodedTable(buildInstructionInfos(set.main, []));
  const cb = decodedTable(buildInstructionInfos(set.cb, [PREFIX_CB]));
  const ed = decodedTable(buildInstructionInfos(set.ed, [PREFIX_ED]));
  const dd = decodedTable(buildInstructionInfos(set.dd, [PREFIX_DD]));
  const fd = decodedTable(buildInstructionInfos(set.fd, [PREFIX_FD]));
  const ddcb = decodedTable(buildInstructionInfos(set.ddcb, [PREFIX_DD, PREFIX_CB], true));
  const fdcb = decodedTable(buildInstructionInfos(set.fdcb, [PREFIX_FD, PREFIX_CB], true));

  return (peek, address) => {
    const at = (offset: number): number => peek((address + offset) & 0xFFFF) & 0xFF;

    const first = at(0);
    const unprefixed = main[first];
    if (unprefixed !== undefined) {
      return unprefixed;
    }
    if (first === PREFIX_CB) {
      return cb[at(1)] ?? UNIMPLEMENTED_2;
    }
    if (first === PREFIX_ED) {
      return ed[at(1)] ?? UNIMPLEMENTED_2;
    }
    if (first === PREFIX_DD || first === PREFIX_FD) {
      const second = at(1);
      if (second === PREFIX_CB) {
        return (first === PREFIX_DD ? ddcb : fdcb)[at(3)] ?? UNIMPLEMENTED_4;
      }
      return (first === PREFIX_DD ? dd : fd)[second] ?? UNIMPLEMENTED_2;
    }
    return UNIMPLEMENTED_1;
  };
}

/**
 * `address` から始まるバイト列を、CPU が既定の表で読むとおりに引く。
 *
 * @param address 先頭アドレス。0xFFFF を越える分は 0x0000 から読む。
 */
export const decodeInstruction: InstructionDecoder = createInstructionDecoder(INSTRUCTION_SET);

/**
 * プレフィックスなしのオペコード 1 つの情報を返す。未実装のオペコードと、プレフィックスの
 * 4 つ（`0xCB` / `0xDD` / `0xED` / `0xFD`。これだけでは命令が決まらない）は undefined。
 *
 * @param opcode 0x00–0xFF。範囲外の値は下位 8bit を使う。
 */
export function getInstructionInfo(opcode: number): InstructionInfo | undefined {
  const first = opcode & 0xFF;
  // プレフィックスを渡されると、後ろに同じバイトが続くものとして引くことになる。
  // その結果（プレフィックスつきの命令）は、求められているものではない。
  const info = decodeInstruction(() => first, 0).info;
  return info?.prefix.length === 0 ? info : undefined;
}
