// 命令 1 つを実行して、前後の状態を比べるための道具。

import type { CpuState, StepResult } from '../../src/core';
import { createTestMachine } from './machine';
import type { TestMachine, TestMachineOptions } from './machine';

/**
 * 命令テストの初期状態。
 *
 * どのレジスタも互いに違う値にしてあるので、取り違え（B と C、主と裏など）があれば
 * 結果に現れる。`HL`（0x8010）・`BC`（0xB0C0）・`DE`（0xD0E0）は、既定の全域 RAM の
 * 構成で読み書きできるアドレスを指す。
 */
export const DISTINCT_STATE: Readonly<Partial<CpuState>> = Object.freeze({
  A: 0xA5,
  F: 0x00,
  B: 0xB0,
  C: 0xC0,
  D: 0xD0,
  E: 0xE0,
  H: 0x80,
  L: 0x10,
  A_: 0x1A,
  F_: 0x1F,
  B_: 0x1B,
  C_: 0x1C,
  D_: 0x1D,
  E_: 0x1E,
  H_: 0x18,
  L_: 0x11,
  IX: 0x1234,
  IY: 0x5678,
  SP: 0xF000,
  I: 0x3C,
  R: 0x20,
});

export interface ExecutedInstruction {
  machine: TestMachine;
  /** 実行前の状態。 */
  before: CpuState;
  /** 実行後の状態。 */
  after: CpuState;
  result: StepResult;
}

export interface ExecuteOptions extends TestMachineOptions {
  /** 実行前にメモリへ置くデータ（アドレス → バイト列）。 */
  memory?: Readonly<Record<number, readonly number[]>>;
}

/**
 * マシンを組み立てて命令を 1 つだけ実行し、前後の状態と結果を返す。
 *
 * 初期状態は `DISTINCT_STATE` に `options.state` を重ねたもの。
 *
 * @throws 命令が実行されなかった場合（未実装、または停止中だった場合）。
 */
export function executeOne(options: ExecuteOptions): ExecutedInstruction {
  const machine = createTestMachine({
    ...options,
    state: { ...DISTINCT_STATE, ...options.state },
  });
  for (const [address, bytes] of Object.entries(options.memory ?? {})) {
    machine.memory.load(Number(address), bytes);
  }

  const before = machine.state();
  const result = machine.step();
  if (result.status !== 'executed') {
    throw new Error(`Instruction was not executed: status=${result.status}`);
  }
  return { machine, before, after: machine.state(), result };
}

/**
 * 命令を 1 つ実行した後に期待する状態を作る。
 *
 * `before` から、`PC` を命令の長さ `length` だけ進め、`R` をオペコードの取り出しの回数
 * `opcodeFetches` だけ進め、`changes` を重ねる。
 * これと実行後の状態を `toEqual` で比べれば、「指定したもの以外は何も変わっていない」
 * （フラグを含む）ことまで確かめられる。
 *
 * @param opcodeFetches オペコードの取り出し（M1 サイクル）の回数。プレフィックスなしの命令は 1、
 *                      プレフィックスつきの命令（`CB xx` など）は 2。
 */
export function expectedAfter(
  before: CpuState,
  length: number,
  changes: Partial<CpuState> = {},
  opcodeFetches = 1,
): CpuState {
  return {
    ...before,
    PC: (before.PC + length) & 0xFFFF,
    R: (before.R & 0x80) | ((before.R + opcodeFetches) & 0x7F),
    ...changes,
  };
}

/** `CB xx` の命令（2 バイト、オペコードの取り出し 2 回）を 1 つ実行した後に期待する状態を作る。 */
export function expectedAfterCb(before: CpuState, changes: Partial<CpuState> = {}): CpuState {
  return expectedAfter(before, 2, changes, 2);
}

/**
 * `ED xx` の命令（オペコードの取り出し 2 回）を 1 つ実行した後に期待する状態を作る。
 *
 * @param length 命令全体のバイト数（即値が無ければ 2、`nn` があれば 4）。
 */
export function expectedAfterEd(
  before: CpuState,
  length: number,
  changes: Partial<CpuState> = {},
): CpuState {
  return expectedAfter(before, length, changes, 2);
}
