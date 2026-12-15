// ZEXDOC を、CP/M の代わりをしながら CPU コアに実行させる道具。
//
// ZEXDOC は CP/M 用のプログラムで、0x0100 から始まり、文字の出力に BDOS（0x0005 への CALL）を
// 使い、0x0000 へ飛んで終わる。ここでは、メモリを 64KB すべて RAM にして CPU を直接動かし、
// PC が 0x0005 に来たら BDOS の代わりに文字を受け取り、0x0000 に来たら終わりとする。
//
// src/ は ZEXDOC のことを何も知らない（ここはテストだけの道具）。

import { readFileSync } from 'node:fs';
import { MappedMemory, PortIOBus, Z80Cpu } from '../../src/core';

/** プログラムを置く場所（CP/M の TPA の先頭）。 */
export const CPM_LOAD_ADDRESS = 0x0100;
/** BDOS の入り口。ここへの CALL を、ハーネスが受ける。 */
export const CPM_BDOS_ENTRY = 0x0005;
/** ウォームブートの入り口。ここへ飛んだら、プログラムの終わり。 */
export const CPM_WARM_BOOT = 0x0000;
/** `0x0006` に置く値（使えるメモリの終わり）。ZEXDOC は、これを `SP` の初期値にする。 */
export const CPM_MEMORY_TOP = 0xF000;

const BDOS_CONSOLE_OUTPUT = 2;
const BDOS_PRINT_STRING = 9;
const OPCODE_RET = 0xC9;
/** 文字コードを文字列にするとき、1 度に渡す数（関数の引数の数の上限より十分に小さく）。 */
const STRING_CHUNK = 0x1000;

const FIXTURE = new URL('../fixtures/zexdoc/zexdoc.com', import.meta.url);

/** ZEXDOC のバイナリを読む。 */
export function loadZexdocBinary(): Uint8Array {
  return new Uint8Array(readFileSync(FIXTURE));
}

/** ZEXDOC の検査 1 件。 */
export interface ZexTest {
  /** 検査の一覧の中での順番（0 から）。 */
  readonly index: number;
  /** 検査の名前（プログラムの中のメッセージ。例: `'<adc,sbc> hl,<bc,de,hl,sp>'`）。 */
  readonly name: string;
  /** 検査の記述（フラグのマスク・命令・期待する CRC・メッセージ）があるアドレス。 */
  readonly descriptor: number;
}

function word(binary: Uint8Array, address: number): number {
  const offset = address - CPM_LOAD_ADDRESS;
  const low = binary[offset];
  const high = binary[offset + 1];
  if (low === undefined || high === undefined) {
    throw new RangeError(`Address 0x${address.toString(16)} is outside the binary`);
  }
  return low | (high << 8);
}

function expectByte(binary: Uint8Array, address: number, expected: number): void {
  const actual = binary[address - CPM_LOAD_ADDRESS];
  if (actual !== expected) {
    throw new Error(
      `Unexpected byte at 0x${address.toString(16)}: 0x${actual?.toString(16)} ` +
        `(expected 0x${expected.toString(16)}). Is this the ZEXDOC binary?`,
    );
  }
}

/**
 * 検査の一覧（`tests:`）のアドレスを、プログラムの先頭のコードから読み取る。
 *
 * ```
 *         jp   start
 * start:  ld   hl,(6)      ; 2A 06 00
 *         ld   sp,hl       ; F9
 *         ld   de,msg1     ; 11 lo hi
 *         ld   c,9         ; 0E 09
 *         call bdos        ; CD lo hi
 *         ld   hl,tests    ; 21 lo hi   ← これ
 * ```
 *
 * @throws 先頭のコードが、この形でない場合（別のプログラムを渡された）。
 */
export function findTestTable(binary: Uint8Array): number {
  expectByte(binary, CPM_LOAD_ADDRESS, 0xC3);
  const start = word(binary, CPM_LOAD_ADDRESS + 1);
  expectByte(binary, start, 0x2A);
  expectByte(binary, start + 3, 0xF9);
  expectByte(binary, start + 4, 0x11);
  expectByte(binary, start + 7, 0x0E);
  expectByte(binary, start + 9, 0xCD);
  expectByte(binary, start + 12, 0x21);
  return word(binary, start + 13);
}

/** 検査の記述の中での、メッセージの位置: マスク 1 + ベクトル 20 × 3 + CRC 4。 */
const DESCRIPTOR_MESSAGE_OFFSET = 1 + 20 * 3 + 4;
/** メッセージの長さ（`.` で埋めてある。その後に `$`）。 */
const DESCRIPTOR_MESSAGE_LENGTH = 30;

/** プログラムの中の検査の一覧を読む。 */
export function listZexTests(binary: Uint8Array): ZexTest[] {
  const table = findTestTable(binary);
  const tests: ZexTest[] = [];
  for (let index = 0; ; index++) {
    const descriptor = word(binary, table + index * 2);
    if (descriptor === 0) {
      return tests;
    }
    const start = descriptor - CPM_LOAD_ADDRESS + DESCRIPTOR_MESSAGE_OFFSET;
    const message = binary.subarray(start, start + DESCRIPTOR_MESSAGE_LENGTH);
    const name = String.fromCharCode(...message).replace(/\.+$/, '');
    tests.push({ index, name, descriptor });
  }
}

export interface CpmRunOptions {
  /**
   * 検査の一覧のうち、実行する 1 件の番号（`ZexTest.index`）。省くと、全件を順に実行する。
   * ZEXDOC のバイナリを渡したときだけ使える（メモリの上の一覧を、その 1 件だけに書き換える）。
   */
  readonly only?: number;
  /** 実行する命令数の上限。既定は無制限。 */
  readonly maxInstructions?: number;
  /**
   * 出力する文字数の上限。既定は無制限。CPU の誤りで出力を続けるようになったとき、命令数の上限に
   * 届く前にメモリを使い切らないようにする（`$` の無い文字列の出力は、1 回で 65,536 文字になる）。
   */
  readonly maxOutput?: number;
}

/**
 * 止まった理由。
 *
 * - `'completed'`: プログラムが `0x0000` へ飛んで終わった
 * - `'unimplemented'`: 未実装の命令に出会った
 * - `'halted'`: `HALT` で止まった
 * - `'limit'`: 命令数の上限に達した
 * - `'output-limit'`: 出力が文字数の上限を越えた（返す出力は、上限の文字数まで）
 */
export type CpmStopReason = 'completed' | 'unimplemented' | 'halted' | 'limit' | 'output-limit';

export interface CpmRunResult {
  /** プログラムが BDOS で出力した文字。 */
  readonly output: string;
  readonly stop: CpmStopReason;
  /** 止まったときの `PC`。 */
  readonly pc: number;
  /** 実行した命令数。 */
  readonly instructions: number;
  /** 消費した T ステート数。 */
  readonly tStates: number;
  /** `'unimplemented'` のときの、命令が決まらなかったバイト列。 */
  readonly unimplemented?: readonly number[];
}

/**
 * CP/M 用のプログラムを、`0x0100` に置いて実行する。
 *
 * BDOS の機能は、`C` = 2（`E` の 1 文字を出力）と `C` = 9（`DE` から `$` の手前までを出力）だけ。
 * それ以外の機能は、何もせずに戻る。
 *
 * @throws `only` が、検査の一覧の範囲に無い場合。
 */
export function runCpmProgram(binary: Uint8Array, options: CpmRunOptions = {}): CpmRunResult {
  const memory = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
  memory.load(CPM_LOAD_ADDRESS, binary);
  // BDOS の入り口には RET だけを置く。出力は、CPU がここへ来たときにハーネスが行う。
  memory.load(CPM_BDOS_ENTRY, [OPCODE_RET, CPM_MEMORY_TOP & 0xFF, CPM_MEMORY_TOP >> 8]);

  if (options.only !== undefined) {
    const test = listZexTests(binary)[options.only];
    if (test === undefined) {
      throw new RangeError(`No such test: ${options.only}`);
    }
    // 一覧を「この 1 件、終わり」に書き換える。
    memory.load(findTestTable(binary), [test.descriptor & 0xFF, test.descriptor >> 8, 0x00, 0x00]);
  }

  const cpu = new Z80Cpu(memory, new PortIOBus());
  cpu.setState({ PC: CPM_LOAD_ADDRESS });

  const maxInstructions = options.maxInstructions ?? Number.POSITIVE_INFINITY;
  const maxOutput = options.maxOutput ?? Number.POSITIVE_INFINITY;
  const output: number[] = [];
  let instructions = 0;
  let tStates = 0;
  let stop: CpmStopReason;

  for (;;) {
    const pc = cpu.pc;
    if (pc === CPM_WARM_BOOT) {
      stop = 'completed';
      break;
    }
    if (pc === CPM_BDOS_ENTRY) {
      const state = cpu.getState();
      if (state.C === BDOS_CONSOLE_OUTPUT) {
        output.push(state.E);
      } else if (state.C === BDOS_PRINT_STRING) {
        let address = (state.D << 8) | state.E;
        // `$` が無い（壊れた）文字列で止まらなくならないよう、1 周で打ち切る。
        // 出力の上限を越えたら、そこで読むのをやめる（下で止める）。
        for (let count = 0; count < 0x10000 && output.length <= maxOutput; count++) {
          const character = memory.peek(address);
          if (character === 0x24) {
            break;
          }
          output.push(character);
          address = (address + 1) & 0xFFFF;
        }
      }
      if (output.length > maxOutput) {
        output.length = maxOutput;
        stop = 'output-limit';
        break;
      }
    }
    if (instructions >= maxInstructions) {
      stop = 'limit';
      break;
    }
    const spent = cpu.advance();
    if (spent === 0) {
      stop = 'unimplemented';
      break;
    }
    instructions++;
    tStates += spent;
    if (cpu.halted) {
      stop = 'halted';
      break;
    }
  }

  return {
    output: charactersToString(output),
    stop,
    pc: cpu.pc,
    instructions,
    tStates,
    ...(stop === 'unimplemented' ? { unimplemented: cpu.lastResult()?.bytes ?? [] } : {}),
  };
}

/**
 * 文字コードの並びを文字列にする。出力が長くても（BDOS の文字列の出力を何度も呼んだ場合など）、
 * 関数の引数の数の上限を越えないよう、分けて変換する。
 */
function charactersToString(codes: readonly number[]): string {
  let text = '';
  for (let start = 0; start < codes.length; start += STRING_CHUNK) {
    text += String.fromCharCode(...codes.slice(start, start + STRING_CHUNK));
  }
  return text;
}
