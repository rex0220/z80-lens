// 命令の処理がメモリと I/O に触れるための操作。
//
// アドレスと値のマスク、リトルエンディアン、アクセスの記録をここ 1 か所に集める。
// 命令の処理（instructions/*.ts）はバスを直接呼ばず、必ずこの操作を通す。

import type { IOBus, MemoryBus } from '../bus/types';
import type { CpuState } from './state';
import type { StepRecorder } from './step-result';

/** 命令の処理に渡される操作の一覧。 */
export interface InstructionContext {
  /**
   * CPU の状態。命令の処理が直接読み書きする。
   * 書き込む値は、書く側が `& 0xFF` / `& 0xFFFF` でマスクすること。
   */
  readonly state: CpuState;

  /** `PC` の位置から 1 バイト読み、`PC` を 1 進める（即値 `n`・変位 `e` の取り出し）。 */
  fetch8(): number;
  /** `PC` の位置から 2 バイト読み、`PC` を 2 進める（即値 `nn`）。下位バイトが先。 */
  fetch16(): number;

  read8(address: number): number;
  write8(address: number, value: number): void;
  /** 下位バイトを `address`、上位バイトを `address + 1` から読む。 */
  read16(address: number): number;
  /** 下位バイトを `address`、上位バイトを `address + 1` に書く（この順に書く）。 */
  write16(address: number, value: number): void;

  /** `SP - 1` に上位バイト、`SP - 2` に下位バイトを書き、`SP` を 2 減らす。 */
  push16(value: number): void;
  /** `SP` から下位バイト、`SP + 1` から上位バイトを読み、`SP` を 2 増やす。 */
  pop16(): number;

  ioRead(port: number): number;
  ioWrite(port: number, value: number): void;
}

/** `InstructionContext` の実装。バスを呼び、アクセスを `StepRecorder` に記録する。 */
export class ExecutionContext implements InstructionContext {
  constructor(
    readonly state: CpuState,
    private readonly memory: MemoryBus,
    private readonly io: IOBus,
    private readonly recorder: StepRecorder,
  ) {}

  fetch8(): number {
    const address = this.state.PC & 0xFFFF;
    const value = this.memory.read(address) & 0xFF;
    this.state.PC = (address + 1) & 0xFFFF;
    this.recorder.recordFetch(address, value);
    return value;
  }

  fetch16(): number {
    const low = this.fetch8();
    const high = this.fetch8();
    return (high << 8) | low;
  }

  read8(address: number): number {
    const maskedAddress = address & 0xFFFF;
    const value = this.memory.read(maskedAddress) & 0xFF;
    this.recorder.recordRead(maskedAddress, value);
    return value;
  }

  write8(address: number, value: number): void {
    const maskedAddress = address & 0xFFFF;
    const newValue = value & 0xFF;
    // 旧値は peek で取る。read を使うと、読むだけで状態が変わるデバイスを
    // メモリ空間に置いたときに副作用が出てしまう。
    const oldValue = this.memory.peek(maskedAddress) & 0xFF;
    const status = this.memory.write(maskedAddress, newValue);
    this.recorder.recordWrite(maskedAddress, oldValue, newValue, status);
  }

  read16(address: number): number {
    const low = this.read8(address);
    const high = this.read8(address + 1);
    return (high << 8) | low;
  }

  write16(address: number, value: number): void {
    this.write8(address, value & 0xFF);
    this.write8(address + 1, (value >> 8) & 0xFF);
  }

  push16(value: number): void {
    const state = this.state;
    state.SP = (state.SP - 1) & 0xFFFF;
    this.write8(state.SP, (value >> 8) & 0xFF);
    state.SP = (state.SP - 1) & 0xFFFF;
    this.write8(state.SP, value & 0xFF);
  }

  pop16(): number {
    const state = this.state;
    const low = this.read8(state.SP);
    state.SP = (state.SP + 1) & 0xFFFF;
    const high = this.read8(state.SP);
    state.SP = (state.SP + 1) & 0xFFFF;
    return (high << 8) | low;
  }

  ioRead(port: number): number {
    const maskedPort = port & 0xFF;
    const value = this.io.read(maskedPort) & 0xFF;
    this.recorder.recordIO('in', maskedPort, value);
    return value;
  }

  ioWrite(port: number, value: number): void {
    const maskedPort = port & 0xFF;
    const maskedValue = value & 0xFF;
    this.io.write(maskedPort, maskedValue);
    this.recorder.recordIO('out', maskedPort, maskedValue);
  }
}
