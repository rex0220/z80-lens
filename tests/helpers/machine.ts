// テスト用のマシン（メモリ + I/O + CPU）を組み立てる道具。
//
// アセンブラは Phase 2 なので、プログラムは機械語のバイト列で渡す。

import { MappedMemory, PortIOBus, Z80Cpu } from '../../src/core';
import type {
  CpuState,
  InterruptSource,
  IODevice,
  MemoryRegion,
  StepResult,
} from '../../src/core';
import type { InstructionSet } from '../../src/core/cpu/instructions/index';

/**
 * 全ポートに割り当てる記録用の I/O デバイス。
 *
 * 読み出しは `setInput` で決めた値（未設定のポートは 0xFF）を返し、
 * 読み書きを発生順に `reads` / `writes` へ記録する。
 */
export class RecordingIODevice implements IODevice {
  readonly reads: number[] = [];
  readonly writes: { port: number; value: number }[] = [];
  private readonly inputs = new Map<number, number>();

  /** `port` を読んだときに返す値を決める。 */
  setInput(port: number, value: number): void {
    this.inputs.set(port, value);
  }

  read(port: number): number {
    this.reads.push(port);
    return this.inputs.get(port) ?? 0xFF;
  }

  write(port: number, value: number): void {
    this.writes.push({ port, value });
  }
}

/**
 * 既定の命令の表で、未実装で止まるバイト列の例（`ED 00`。`ED` の表の、最後まで命令が入らない場所）。
 *
 * プレフィックスなしの 1 バイトは、プレフィックスの 4 つを除いてすべて命令なので、
 * 未実装の例は 2 バイト以上になる。
 */
export const UNIMPLEMENTED_BYTES: readonly number[] = Object.freeze([0xED, 0x00]);

export interface TestMachineOptions {
  /** 機械語のバイト列。`origin` から配置する。 */
  program?: ArrayLike<number>;
  /** プログラムの配置先。既定は 0x0000。`state.PC` を指定しなければ、PC もここから始まる。 */
  origin?: number;
  /** メモリマップ。既定は全域 RAM。 */
  regions?: readonly MemoryRegion[];
  /** リセット直後の状態に上書きする値。 */
  state?: Partial<CpuState>;
  /** 命令の表の組。既定は、実装済みの命令すべて。取り出しの流れを仮の命令で確かめるときに渡す。 */
  instructionSet?: InstructionSet;
  /** INT の線。既定は、つながない（INT は来ない）。 */
  interrupts?: InterruptSource;
}

export interface RunSummary {
  /** 実行した step の数（最後の HALT 命令を含む）。 */
  steps: number;
  /** 消費した T ステート数の合計。 */
  tStates: number;
  /** 最後の step の結果（HALT 命令の実行）。 */
  last: StepResult;
}

export interface TestMachine {
  readonly cpu: Z80Cpu;
  readonly memory: MappedMemory;
  readonly io: PortIOBus;
  /** 全ポートに割り当て済みの記録用デバイス。 */
  readonly ioDevice: RecordingIODevice;

  /** `cpu.getState()` の短縮形。 */
  state(): CpuState;
  /** `cpu.step()` の短縮形。 */
  step(): StepResult;
  /**
   * ちょうど `count` 回 step を実行し、すべての結果を返す。
   *
   * @throws 途中で未実装のオペコードに出会った場合。
   */
  stepN(count: number): StepResult[];
  /**
   * HALT 命令を実行するまで step を繰り返す。
   *
   * @throws `maxSteps` 回実行しても停止しない場合（無限ループでテストが固まるのを防ぐ）、
   *         または未実装のオペコードに出会った場合。
   */
  runUntilHalt(maxSteps?: number): RunSummary;
}

const ALL_RAM: readonly MemoryRegion[] = [{ start: 0x0000, size: 0x10000, kind: 'ram' }];
const ALL_PORTS: readonly number[] = Array.from({ length: 0x100 }, (_, port) => port);
const DEFAULT_MAX_STEPS = 10_000;

function hex(value: number, digits: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(digits, '0')}`;
}

function unimplementedError(result: StepResult): Error {
  const bytes = result.bytes.map((byte) => hex(byte, 2)).join(' ');
  return new Error(`Unimplemented opcode ${bytes} at ${hex(result.pc, 4)}`);
}

export function createTestMachine(options: TestMachineOptions = {}): TestMachine {
  const origin = options.origin ?? 0x0000;

  const memory = new MappedMemory(options.regions ?? ALL_RAM);
  if (options.program !== undefined) {
    memory.load(origin, options.program);
  }

  const io = new PortIOBus();
  const ioDevice = new RecordingIODevice();
  io.attach(ALL_PORTS, ioDevice);

  const cpu = new Z80Cpu(memory, io, {
    instructionSet: options.instructionSet,
    interrupts: options.interrupts,
  });
  cpu.setState({ PC: origin, ...options.state });

  const step = (): StepResult => cpu.step();

  return {
    cpu,
    memory,
    io,
    ioDevice,
    state: () => cpu.getState(),
    step,
    stepN(count) {
      const results: StepResult[] = [];
      for (let i = 0; i < count; i++) {
        const result = step();
        if (result.status === 'unimplemented') {
          throw unimplementedError(result);
        }
        results.push(result);
      }
      return results;
    },
    runUntilHalt(maxSteps = DEFAULT_MAX_STEPS) {
      let tStates = 0;
      for (let steps = 1; steps <= maxSteps; steps++) {
        const result = step();
        if (result.status === 'unimplemented') {
          throw unimplementedError(result);
        }
        tStates += result.tStates;
        if (result.halted) {
          return { steps, tStates, last: result };
        }
      }
      throw new Error(`CPU did not halt within ${maxSteps} steps`);
    },
  };
}
