// 履歴エンジン: どの位置へ移っても、その時点のボードと丸ごと一致すること。
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HISTORY_CAPACITY,
  DipSwitch,
  History,
  LedArray,
  MEMORY_SIZE,
  MappedMemory,
  PortIOBus,
  STANDARD_MEMORY_MAP,
  SevenSegmentDisplay,
  Uart,
  Z80Cpu,
} from '../../../src/core';
import type { MemoryBus, MemoryRegion, StepResult } from '../../../src/core';
import { createMainOpcodeTable } from '../../../src/core/cpu/instructions/index';

// ---------------------------------------------------------------------------
// テスト用のマシン: メモリ・I/O・4 つのデバイス・CPU を手で結線する。
// ---------------------------------------------------------------------------

/**
 * UART から読んだ文字をメモリ・LED・7 セグ・スタックへ流すループ（5 周）。
 * RAM への書き込み、ROM への書き込み（無視される）、PUSH / CALL / RET / POP、
 * 4 つのデバイスすべての読み書き、受信 FIFO を消す制御の書き込み、HALT を含む。81 命令。
 */
const PROGRAM = [
  ...[0x31, 0x00, 0x90], // 0000 LD   SP,0x9000
  ...[0x21, 0x00, 0x80], // 0003 LD   HL,0x8000
  ...[0x06, 0x05], //       0006 LD   B,5
  ...[0xDB, 0x00], //       0008 IN   A,(0x00)   ; UART の受信
  0x77, //                  000A LD   (HL),A
  ...[0xD3, 0x10], //       000B OUT  (0x10),A   ; LED
  ...[0xD3, 0x12], //       000D OUT  (0x12),A   ; 7 セグの左端
  0xF5, //                  000F PUSH AF
  ...[0xCD, 0x30, 0x00], // 0010 CALL 0x0030
  0xF1, //                  0013 POP  AF
  0x23, //                  0014 INC  HL
  ...[0x32, 0x00, 0x00], // 0015 LD   (0x0000),A ; ROM への書き込み
  ...[0xD3, 0x00], //       0018 OUT  (0x00),A   ; UART の送信
  ...[0x10, 0xEC], //       001A DJNZ 0x0008
  ...[0x3E, 0x07], //       001C LD   A,0x07
  ...[0xD3, 0x01], //       001E OUT  (0x01),A   ; FIFO と Break を消し、割り込みを許可
  0x76, //                  0020 HALT
];
/** サブルーチン: A を 1 増やして 7 セグの 2 桁目に出し、DIP スイッチを読む。 */
const SUBROUTINE = [
  0x3C, //                  0030 INC  A
  ...[0xD3, 0x13], //       0031 OUT  (0x13),A
  ...[0xDB, 0x11], //       0033 IN   A,(0x11)   ; DIP スイッチ
  0xC9, //                  0035 RET
];
const PROGRAM_STEPS = 81;

interface MachineOptions {
  /** 履歴の容量。`'none'` なら履歴を作らない（`cpu.step()` で進める比較用）。 */
  capacity?: number | 'none';
  regions?: readonly MemoryRegion[];
}

function createMachine(options: MachineOptions = {}) {
  const memory = new MappedMemory(options.regions ?? STANDARD_MEMORY_MAP);
  const io = new PortIOBus();
  const uart = new Uart({ rxCapacity: 8 });
  const leds = new LedArray();
  const dip = new DipSwitch({ initialValue: 0x5A });
  const display = new SevenSegmentDisplay();
  const devices = [uart, leds, dip, display];
  for (const device of devices) {
    io.attach(device.ports, device);
  }
  const cpu = new Z80Cpu(memory, io);
  memory.load(0x0000, PROGRAM);
  memory.load(0x0030, SUBROUTINE);
  const history =
    options.capacity === 'none'
      ? undefined
      : new History(cpu, memory, devices, { capacity: options.capacity ?? 1000 });
  return { memory, io, uart, leds, dip, display, devices, cpu, history };
}
type Machine = ReturnType<typeof createMachine>;
type MachineWithHistory = Machine & { history: History };

function createRecorded(options: MachineOptions = {}): MachineWithHistory {
  const machine = createMachine(options);
  if (machine.history === undefined) {
    throw new Error('history is required');
  }
  return machine as MachineWithHistory;
}

/** 巻き戻しの対象になる、ボードの状態のすべて。 */
interface BoardSnapshot {
  readonly cpu: unknown;
  readonly memory: Uint8Array;
  readonly devices: unknown;
}

function snapshot(machine: Machine): BoardSnapshot {
  const memory = new Uint8Array(MEMORY_SIZE);
  for (let address = 0; address < MEMORY_SIZE; address++) {
    memory[address] = machine.memory.peek(address);
  }
  const { rxCount, rxDroppedCount, breakDetected, rxInterruptEnabled } = machine.uart.getState();
  return {
    cpu: machine.cpu.getState(),
    memory,
    devices: {
      // UART の送信側（txCount など）は、巻き戻しの対象ではない
      uart: { received: machine.uart.peekReceived(), rxCount, rxDroppedCount, breakDetected, rxInterruptEnabled },
      leds: machine.leds.getState(),
      dip: machine.dip.getState(),
      display: machine.display.getState(),
    },
  };
}

/** メモリの、最初に食い違う番地（一致していれば -1）。 */
function firstDifference(actual: Uint8Array, expected: Uint8Array): number {
  for (let address = 0; address < MEMORY_SIZE; address++) {
    if (actual[address] !== expected[address]) {
      return address;
    }
  }
  return -1;
}

function expectSameBoard(machine: Machine, expected: BoardSnapshot | undefined, label: string): void {
  expect(expected, label).toBeDefined();
  if (expected === undefined) {
    return;
  }
  const actual = snapshot(machine);
  expect(actual.cpu, `${label}: cpu`).toEqual(expected.cpu);
  expect(actual.devices, `${label}: devices`).toEqual(expected.devices);
  expect(firstDifference(actual.memory, expected.memory), `${label}: memory`).toBe(-1);
}

/** 命令の番号（その命令を実行する前）ごとの、人の入力。 */
type Inputs = Readonly<Record<number, (machine: Machine) => void>>;

/** 実行の途中で、4 種類の入力（文字、あふれる文字、DIP スイッチ、Break）を入れる。 */
const INPUTS: Inputs = {
  0: (m) => m.uart.receive([0x48, 0x49]),
  20: (m) => m.uart.receive([0x58, 0x59, 0x5A]),
  33: (m) => m.dip.toggle(2),
  47: (m) => m.uart.sendBreak(),
  48: (m) => {
    m.dip.setValue(0xF0);
    m.uart.receive([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  },
  70: (m) => m.dip.toggle(0),
};

/**
 * `steps` 命令を実行し、位置ごとの写しを返す。`snapshots[n]` は、n 命令を実行し、
 * その位置での入力を入れた直後のボード。
 */
function run(machine: MachineWithHistory, steps: number, inputs: Inputs = INPUTS): BoardSnapshot[] {
  const snapshots: BoardSnapshot[] = [];
  for (let step = 0; step < steps; step++) {
    inputs[step]?.(machine);
    snapshots.push(snapshot(machine));
    machine.history.advance();
  }
  inputs[steps]?.(machine);
  snapshots.push(snapshot(machine));
  return snapshots;
}

/** 固定の種の疑似乱数（0 以上 limit 未満の整数）。 */
function createRandom(seed: number): (limit: number) => number {
  let state = seed >>> 0;
  return (limit) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * limit);
  };
}

// ---------------------------------------------------------------------------

describe('History: 構築', () => {
  it('空で、最新の位置から始まり、記録はオン', () => {
    const { history } = createRecorded({ capacity: 16 });
    expect(history.capacity).toBe(16);
    expect(history.length).toBe(0);
    expect(history.position).toBe(0);
    expect(history.isAtLatest).toBe(true);
    expect(history.recording).toBe(true);
  });

  it('容量の既定は 10,000', () => {
    const machine = createMachine({ capacity: 'none' });
    const history = new History(machine.cpu, machine.memory, machine.devices);
    expect(DEFAULT_HISTORY_CAPACITY).toBe(10_000);
    expect(history.capacity).toBe(10_000);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('容量 %s は例外になる', (capacity) => {
    const machine = createMachine({ capacity: 'none' });
    const create = () => new History(machine.cpu, machine.memory, machine.devices, { capacity });
    expect(create).toThrow(RangeError);
    expect(create).toThrow('History capacity must be a positive integer');
  });

  it('渡したデバイスすべてに、変化の届け先を付ける', () => {
    const machine = createRecorded();
    for (const device of machine.devices) {
      expect(device.changeListener).toBeDefined();
    }
  });
});

describe('History: 実行して記録する（最新の位置での advance）', () => {
  it('CPU が返す T ステート数を返し、1 命令ごとに記録と位置が 1 つ増える', () => {
    const machine = createRecorded();
    expect(machine.history.advance()).toBe(10); // LD SP,nn
    expect(machine.history.length).toBe(1);
    expect(machine.history.position).toBe(1);
    expect(machine.history.advance()).toBe(10); // LD HL,nn
    expect(machine.history.advance()).toBe(7); // LD B,n
    expect(machine.history.length).toBe(3);
    expect(machine.history.position).toBe(3);
    expect(machine.history.isAtLatest).toBe(true);
    expect(machine.cpu.pc).toBe(0x0008);
  });

  it('履歴なしで cpu.step() で進めたマシンと、同じ状態になる', () => {
    const recorded = createRecorded();
    const plain = createMachine({ capacity: 'none' });
    for (let step = 0; step < PROGRAM_STEPS + 3; step++) {
      INPUTS[step]?.(recorded);
      INPUTS[step]?.(plain);
      const result = plain.cpu.step();
      expect(recorded.history.advance(), `step ${step}`).toBe(result.tStates);
    }
    expectSameBoard(recorded, snapshot(plain), 'end');
    expect(recorded.uart.takeOutput()).toEqual(plain.uart.takeOutput());
    expect(recorded.cpu.halted).toBe(true);
  });

  it('未実装のオペコードでは 0 を返し、記録しない', () => {
    const machine = createRecorded();
    machine.memory.load(0x0003, [0xED, 0x00]); // ED 00（未実装）
    machine.history.advance();
    const before = snapshot(machine);

    expect(machine.history.advance()).toBe(0);
    expect(machine.history.advance()).toBe(0);

    expect(machine.history.length).toBe(1);
    expect(machine.history.position).toBe(1);
    expectSameBoard(machine, before, 'after unimplemented');
  });

  it('停止中の 1 サイクルも記録し、戻せる', () => {
    const machine = createRecorded();
    const snapshots = run(machine, PROGRAM_STEPS + 2);
    expect(machine.cpu.halted).toBe(true);
    expect(machine.history.length).toBe(PROGRAM_STEPS + 2);
    expect(machine.history.resultAt(PROGRAM_STEPS + 2)?.status).toBe('halted');
    expect(machine.history.resultAt(PROGRAM_STEPS)?.status).toBe('executed');

    machine.history.stepBack();
    expectSameBoard(machine, snapshots[PROGRAM_STEPS + 1], 'one halted cycle back');
    machine.history.seek(PROGRAM_STEPS - 1);
    expectSameBoard(machine, snapshots[PROGRAM_STEPS - 1], 'before HALT');
    expect(machine.cpu.halted).toBe(false);
  });
});

describe('History: 戻す・進める', () => {
  it('1 つずつ最初まで戻し、1 つずつ最新まで進めると、どの位置でもその時点のボードと一致する', () => {
    const machine = createRecorded();
    const snapshots = run(machine, PROGRAM_STEPS);
    const { history } = machine;

    for (let position = PROGRAM_STEPS - 1; position >= 0; position--) {
      expect(history.stepBack(), `back to ${position}`).toBe(true);
      expect(history.position).toBe(position);
      expect(history.isAtLatest).toBe(false);
      expectSameBoard(machine, snapshots[position], `back to ${position}`);
    }
    for (let position = 1; position <= PROGRAM_STEPS; position++) {
      expect(history.stepForward(), `forward to ${position}`).toBe(true);
      expect(history.position).toBe(position);
      expectSameBoard(machine, snapshots[position], `forward to ${position}`);
    }
    expect(history.isAtLatest).toBe(true);
    expect(history.length).toBe(PROGRAM_STEPS);
  });

  it('位置 0 では戻せず、最新の位置では進められない（何も変わらない）', () => {
    const machine = createRecorded();
    const snapshots = run(machine, 12);
    const { history } = machine;

    expect(history.stepForward()).toBe(false);
    expect(history.position).toBe(12);
    expectSameBoard(machine, snapshots[12], 'latest');

    history.seek(0);
    expect(history.stepBack()).toBe(false);
    expect(history.position).toBe(0);
    expectSameBoard(machine, snapshots[0], 'oldest');
  });

  it('空の履歴では、戻すことも進めることもできない', () => {
    const { history } = createRecorded();
    expect(history.stepBack()).toBe(false);
    expect(history.stepForward()).toBe(false);
    expect(history.position).toBe(0);
  });

  it('戻した書き込みは旧値に、進めた書き込みは新値になる（RAM とスタック）', () => {
    const machine = createRecorded();
    run(machine, 9); // 1 周目の PUSH AF と CALL まで
    expect(machine.memory.peek(0x8000)).toBe(0x48);
    expect(machine.memory.peek(0x8FFF)).toBe(0x48); // PUSH した A
    expect(machine.memory.peek(0x8FFC)).toBe(0x13); // 戻り番地 0x0013 の下位
    expect(machine.cpu.getState().SP).toBe(0x8FFC);

    machine.history.seek(4); // LD (HL),A の前
    expect(machine.memory.peek(0x8000)).toBe(0x00);
    expect(machine.memory.peek(0x8FFF)).toBe(0x00);
    expect(machine.memory.peek(0x8FFC)).toBe(0x00);
    expect(machine.cpu.getState().SP).toBe(0x9000);

    machine.history.seek(8); // PUSH AF の後、CALL の前
    expect(machine.memory.peek(0x8000)).toBe(0x48);
    expect(machine.memory.peek(0x8FFF)).toBe(0x48);
    expect(machine.memory.peek(0x8FFC)).toBe(0x00);
    expect(machine.cpu.getState().SP).toBe(0x8FFE);

    machine.history.seek(9);
    expect(machine.memory.peek(0x8FFD)).toBe(0x00); // 戻り番地の上位
    expect(machine.memory.peek(0x8FFC)).toBe(0x13);
    expect(machine.cpu.getState().SP).toBe(0x8FFC);
  });

  it('ROM への書き込み（無視された書き込み）は、戻すときも進めるときも触らない', () => {
    const machine = createRecorded();
    const snapshots = run(machine, 30);
    // 16 番目の命令が LD (0x0000),A
    expect(machine.history.resultAt(16)?.memoryWrites).toEqual([
      { address: 0x0000, oldValue: 0x31, newValue: 0x48, status: 'rom-protected' },
    ]);
    machine.history.seek(15);
    expect(machine.memory.peek(0x0000)).toBe(0x31);
    machine.history.seek(16);
    expect(machine.memory.peek(0x0000)).toBe(0x31);
    expectSameBoard(machine, snapshots[16], 'after ROM write');
  });
});

describe('History: 任意の位置へ移る', () => {
  it('でたらめな順に 300 回移っても、どの位置でもその時点のボードと一致する', () => {
    const machine = createRecorded();
    const snapshots = run(machine, PROGRAM_STEPS + 4);
    const random = createRandom(0x5EED);

    for (let move = 0; move < 300; move++) {
      const position = random(PROGRAM_STEPS + 5);
      machine.history.seek(position);
      expect(machine.history.position).toBe(position);
      expectSameBoard(machine, snapshots[position], `move ${move} to ${position}`);
    }
  });

  it('両端のあいだを行き来できる', () => {
    const machine = createRecorded();
    const snapshots = run(machine, PROGRAM_STEPS);
    for (let round = 0; round < 3; round++) {
      machine.history.seek(0);
      expectSameBoard(machine, snapshots[0], 'oldest');
      machine.history.seek(PROGRAM_STEPS);
      expectSameBoard(machine, snapshots[PROGRAM_STEPS], 'latest');
    }
  });

  it('今の位置への移動は何もしない', () => {
    const machine = createRecorded();
    const snapshots = run(machine, 10);
    machine.history.seek(10);
    expect(machine.cpu.lastResult()).toBeDefined(); // CPU の状態を入れ直していない
    machine.history.seek(4);
    machine.history.seek(4);
    expectSameBoard(machine, snapshots[4], 'same position');
  });

  it.each([-1, 11, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '範囲の外の位置 %s は RangeError で、何も変わらない',
    (position) => {
      const machine = createRecorded();
      const snapshots = run(machine, 10);
      machine.history.seek(6);
      expect(() => machine.history.seek(position)).toThrow(RangeError);
      expect(machine.history.position).toBe(6);
      expect(machine.history.length).toBe(10);
      expectSameBoard(machine, snapshots[6], 'unchanged');
    },
  );
});

describe('History: 過去の位置での advance（記録をなぞる）', () => {
  it('実行したときと同じ T ステート数を返し、同じ状態をたどって最新に着き、続きを実行する', () => {
    const machine = createRecorded();
    const twin = createMachine({ capacity: 'none' });
    const snapshots = run(machine, 40);
    const tStates: number[] = [];
    for (let step = 0; step < 60; step++) {
      INPUTS[step]?.(twin);
      tStates.push(twin.cpu.step().tStates);
    }

    machine.history.seek(5);
    for (let step = 5; step < 40; step++) {
      expect(machine.history.advance(), `replay ${step}`).toBe(tStates[step]);
      expect(machine.history.position).toBe(step + 1);
      expect(machine.history.length).toBe(40);
      expectSameBoard(machine, snapshots[step + 1], `replay ${step}`);
    }
    expect(machine.history.isAtLatest).toBe(true);

    // 最新に着いたら、続きを実行して記録する
    for (let step = 40; step < 60; step++) {
      INPUTS[step]?.(machine);
      expect(machine.history.advance(), `live ${step}`).toBe(tStates[step]);
    }
    expect(machine.history.length).toBe(60);
    expectSameBoard(machine, snapshot(twin), 'after continuing');
  });

  it('なぞっているあいだは、デバイスを読み書きしない（UART の出力が増えない）', () => {
    const machine = createRecorded();
    run(machine, 40);
    const output = machine.uart.takeOutput();
    expect(output.length).toBeGreaterThan(0);

    machine.history.seek(0);
    while (!machine.history.isAtLatest) {
      machine.history.advance();
    }
    expect(machine.uart.takeOutput()).toEqual([]);
  });

  it('なぞっているあいだは、バスの read を呼ばない', () => {
    const inner = new MappedMemory(STANDARD_MEMORY_MAP);
    inner.load(0x0000, PROGRAM);
    inner.load(0x0030, SUBROUTINE);
    let reads = 0;
    const bus: MemoryBus = {
      read: (address) => (reads++, inner.read(address)),
      peek: (address) => inner.peek(address),
      write: (address, value) => inner.write(address, value),
    };
    const cpu = new Z80Cpu(bus, new PortIOBus());
    const history = new History(cpu, bus, []);
    for (let step = 0; step < 10; step++) {
      history.advance();
    }
    history.seek(2);
    reads = 0;
    history.advance();
    history.advance();
    expect(reads).toBe(0);
    history.seek(10);
    history.advance();
    expect(reads).toBeGreaterThan(0);
  });
});

describe('History: 人の入力', () => {
  it('入力は、その時点でいちばん新しい記録と一緒に戻り、一緒に入る', () => {
    const machine = createRecorded();
    run(machine, 5, {});
    machine.uart.receive([0x41, 0x42]);
    machine.dip.toggle(7);
    machine.uart.sendBreak();
    const withInput = snapshot(machine);
    expect(machine.history.length).toBe(5);

    machine.history.stepBack();
    expect(machine.uart.peekReceived()).toEqual([]);
    expect(machine.uart.getState().breakDetected).toBe(false);
    expect(machine.dip.value).toBe(0x5A);

    machine.history.stepForward();
    expectSameBoard(machine, withInput, 'input restored');
    expect(machine.uart.peekReceived()).toEqual([0x41, 0x42, 0x03]);
    expect(machine.dip.value).toBe(0xDA);
  });

  it('同じ記録に付いた入力は、新しい順に戻し、古い順に入れ直す', () => {
    const machine = createRecorded();
    run(machine, 5, {});
    machine.dip.setValue(0x01);
    machine.dip.setValue(0x02);
    machine.dip.setValue(0x03);

    machine.history.stepBack();
    expect(machine.dip.value).toBe(0x5A);
    machine.history.stepForward();
    expect(machine.dip.value).toBe(0x03);
  });

  it('履歴が空のときの入力は記録せず、そのまま出発点の状態になる', () => {
    const machine = createRecorded();
    machine.uart.receive([0x41]);
    machine.dip.toggle(0);
    expect(machine.history.length).toBe(0);
    const base = snapshot(machine);

    machine.history.advance();
    machine.history.advance();
    machine.history.seek(0);
    expectSameBoard(machine, base, 'base includes the input');
    expect(machine.uart.peekReceived()).toEqual([0x41]);
  });

  it('最新の位置へ戻ってから入れた入力も、次に離れて戻ったときに残っている', () => {
    const machine = createRecorded();
    run(machine, 12, {});
    machine.history.seek(3);
    machine.history.seek(12);
    machine.uart.receive([0x51]);
    const withInput = snapshot(machine);
    expect(machine.history.length).toBe(12);

    machine.history.seek(0);
    expect(machine.uart.peekReceived()).toEqual([]);
    machine.history.seek(12);
    expectSameBoard(machine, withInput, 'latest with input');
  });

  it('過去の位置で入力が入ると、その位置より先の記録を捨てる', () => {
    const machine = createRecorded();
    const twin = createMachine({ capacity: 'none' });
    const snapshots = run(machine, 30, {});
    machine.history.seek(10);

    machine.uart.receive([0x77]);

    expect(machine.history.length).toBe(10);
    expect(machine.history.position).toBe(10);
    expect(machine.history.isAtLatest).toBe(true);
    expect(machine.history.stepForward()).toBe(false);

    // そこからは実行になる: 10 命令目の後に同じ入力を入れた、履歴なしのマシンと同じ動き
    for (let step = 0; step < 10; step++) {
      twin.cpu.step();
    }
    twin.uart.receive([0x77]);
    for (let step = 0; step < 20; step++) {
      twin.cpu.step();
      machine.history.advance();
    }
    expectSameBoard(machine, snapshot(twin), 'after the new input');
    expect(machine.history.length).toBe(30);

    // 捨てたのは先だけで、手前は残っている。入力は 10 番目の記録に付く
    machine.history.seek(9);
    expectSameBoard(machine, snapshots[9], 'before the input');
    machine.history.seek(10);
    expect(machine.uart.peekReceived()).toEqual([0x77]);
  });

  it('位置 0 で入力が入ると、履歴が空になり、入力は出発点の状態になる', () => {
    const machine = createRecorded();
    run(machine, 10, {});
    machine.history.seek(0);
    machine.dip.toggle(1);
    expect(machine.history.length).toBe(0);
    expect(machine.history.position).toBe(0);
    expect(machine.dip.value).toBe(0x58);
    expect(machine.history.stepBack()).toBe(false);
    expect(machine.dip.value).toBe(0x58);
  });
});

describe('History: 容量とリング', () => {
  it('いっぱいになったら古い記録から捨て、残っている範囲ではどの位置とも一致する', () => {
    const capacity = 16;
    const machine = createRecorded({ capacity });
    const snapshots = run(machine, PROGRAM_STEPS);
    const { history } = machine;
    expect(history.length).toBe(capacity);
    expect(history.position).toBe(capacity);

    /** 位置 p は、通しで (PROGRAM_STEPS - capacity + p) 命令を実行した時点。 */
    const at = (position: number) => snapshots[PROGRAM_STEPS - capacity + position];
    for (let position = capacity - 1; position >= 0; position--) {
      expect(history.stepBack()).toBe(true);
      expectSameBoard(machine, at(position), `back to ${position}`);
    }
    expect(history.stepBack()).toBe(false);
    expectSameBoard(machine, at(0), 'oldest kept');

    const random = createRandom(0xC0FFEE);
    for (let move = 0; move < 100; move++) {
      const position = random(capacity + 1);
      history.seek(position);
      expectSameBoard(machine, at(position), `move ${move} to ${position}`);
    }
  });

  it('ちょうど容量ぶんでは、何も捨てない', () => {
    const machine = createRecorded({ capacity: 20 });
    const snapshots = run(machine, 20);
    expect(machine.history.length).toBe(20);
    machine.history.seek(0);
    expectSameBoard(machine, snapshots[0], 'the very beginning');
  });

  it('容量を 1 つ越えると、いちばん古い 1 件だけを捨てる', () => {
    const machine = createRecorded({ capacity: 20 });
    const snapshots = run(machine, 21);
    expect(machine.history.length).toBe(20);
    machine.history.seek(0);
    expectSameBoard(machine, snapshots[1], 'one step after the beginning');
    machine.history.seek(20);
    expectSameBoard(machine, snapshots[21], 'latest');
  });

  it('容量 1 でも、直前の 1 命令を戻せる', () => {
    const machine = createRecorded({ capacity: 1 });
    const snapshots = run(machine, 30);
    const { history } = machine;
    expect(history.length).toBe(1);

    expect(history.stepBack()).toBe(true);
    expectSameBoard(machine, snapshots[29], 'one back');
    expect(history.stepBack()).toBe(false);
    expect(history.stepForward()).toBe(true);
    expectSameBoard(machine, snapshots[30], 'latest');

    history.advance();
    expect(history.length).toBe(1);
    history.stepBack();
    expectSameBoard(machine, snapshots[30], 'one back after another step');
  });

  it('リングを何周もした後に戻って実行を続けても、記録がずれない', () => {
    const machine = createRecorded({ capacity: 7 });
    const twin = createMachine({ capacity: 'none' });
    const random = createRandom(0xBEEF);
    let executed = 0;
    const stepBoth = () => {
      INPUTS[executed]?.(machine);
      INPUTS[executed]?.(twin);
      twin.cpu.step();
      machine.history.advance();
      executed++;
    };

    for (let round = 0; round < 25; round++) {
      for (let count = 1 + random(5); count > 0 && executed < PROGRAM_STEPS; count--) {
        stepBoth();
      }
      // 戻ってから最新へ帰る（記録をなぞる）
      machine.history.seek(random(machine.history.length + 1));
      machine.history.seek(machine.history.length);
      expectSameBoard(machine, snapshot(twin), `round ${round}`);
    }
    expect(executed).toBeGreaterThan(40);
  });
});

describe('History: resultAt', () => {
  /** 履歴なしのマシンで、同じ入力を入れながら step() を呼んだ結果。 */
  function expectedResults(steps: number): StepResult[] {
    const twin = createMachine({ capacity: 'none' });
    const results: StepResult[] = [];
    for (let step = 0; step < steps; step++) {
      INPUTS[step]?.(twin);
      results.push(twin.cpu.step());
    }
    return results;
  }

  it('どの位置でも、実行したときに step() が返す結果と同じ中身になる', () => {
    const steps = PROGRAM_STEPS + 3;
    const machine = createRecorded();
    run(machine, steps);
    const expected = expectedResults(steps);

    for (let position = 1; position <= steps; position++) {
      expect(machine.history.resultAt(position), `position ${position}`).toEqual(
        expected[position - 1],
      );
    }
  });

  it('過去の位置にいるときも、同じ結果を返す（最後の記録を含む）', () => {
    const steps = 40;
    const machine = createRecorded();
    run(machine, steps);
    const expected = expectedResults(steps);

    for (const from of [0, 1, 17, steps - 1]) {
      machine.history.seek(from);
      for (const position of [1, 2, 18, steps - 1, steps]) {
        expect(machine.history.resultAt(position), `from ${from}: ${position}`).toEqual(
          expected[position - 1],
        );
      }
    }
  });

  it('古い記録を捨てた後は、残っている記録の結果を、新しい位置の番号で返す', () => {
    const capacity = 10;
    const machine = createRecorded({ capacity });
    run(machine, 50);
    const expected = expectedResults(50);
    for (let position = 1; position <= capacity; position++) {
      expect(machine.history.resultAt(position)).toEqual(expected[50 - capacity + position - 1]);
    }
  });

  it('位置 0 と、範囲の外・整数でない位置では undefined', () => {
    const machine = createRecorded();
    run(machine, 5);
    expect(machine.history.resultAt(0)).toBeUndefined();
    expect(machine.history.resultAt(-1)).toBeUndefined();
    expect(machine.history.resultAt(6)).toBeUndefined();
    expect(machine.history.resultAt(1.5)).toBeUndefined();
    expect(machine.history.resultAt(Number.NaN)).toBeUndefined();
    expect(machine.history.resultAt(5)).toBeDefined();
  });

  it('返した結果は、後の実行や移動で書き換わらない', () => {
    const machine = createRecorded();
    run(machine, 20);
    const result = machine.history.resultAt(11);
    const copy = structuredClone(result);
    machine.history.resultAt(16);
    machine.history.seek(3);
    machine.history.seek(20);
    machine.history.advance();
    expect(result).toEqual(copy);
  });

  it('ボードの状態を変えない', () => {
    const machine = createRecorded();
    const snapshots = run(machine, 20);
    machine.history.seek(8);
    machine.history.resultAt(20);
    machine.history.resultAt(1);
    expect(machine.history.position).toBe(8);
    expectSameBoard(machine, snapshots[8], 'unchanged');
  });
});

describe('History: 記録の切り替えと消去', () => {
  it('切ると履歴を消し、デバイスの届け先を外す。実行はそのまま進む', () => {
    const machine = createRecorded();
    const twin = createMachine({ capacity: 'none' });
    run(machine, 10, {});
    machine.history.setRecording(false);

    expect(machine.history.recording).toBe(false);
    expect(machine.history.length).toBe(0);
    expect(machine.history.position).toBe(0);
    for (const device of machine.devices) {
      expect(device.changeListener).toBeUndefined();
    }

    for (let step = 0; step < 10; step++) {
      twin.cpu.step();
    }
    for (let step = 10; step < 40; step++) {
      expect(machine.history.advance()).toBe(twin.cpu.step().tStates);
    }
    machine.uart.receive([0x41]);
    twin.uart.receive([0x41]);
    expect(machine.history.length).toBe(0);
    expect(machine.history.stepBack()).toBe(false);
    expectSameBoard(machine, snapshot(twin), 'runs without recording');
  });

  it('入れ直すと、その時点を出発点にして記録を始める', () => {
    const machine = createRecorded();
    run(machine, 10, {});
    machine.history.setRecording(false);
    machine.history.advance();
    machine.history.setRecording(true);

    expect(machine.history.recording).toBe(true);
    expect(machine.history.length).toBe(0);
    for (const device of machine.devices) {
      expect(device.changeListener).toBeDefined();
    }
    const base = snapshot(machine);
    for (let step = 0; step < 20; step++) {
      machine.history.advance();
    }
    machine.uart.receive([0x41]);
    expect(machine.history.length).toBe(20);
    machine.history.seek(0);
    expectSameBoard(machine, base, 'new base');
  });

  it('同じ値への切り替えは何もしない（履歴を消さない）', () => {
    const machine = createRecorded();
    run(machine, 10, {});
    machine.history.setRecording(true);
    expect(machine.history.length).toBe(10);
    machine.history.setRecording(false);
    machine.history.setRecording(false);
    expect(machine.history.recording).toBe(false);
  });

  it('過去の位置で切ると、ボードはその位置の状態のまま、そこから実行が続く', () => {
    const machine = createRecorded();
    const twin = createMachine({ capacity: 'none' });
    const snapshots = run(machine, 30, {});
    machine.history.seek(12);
    machine.history.setRecording(false);
    expectSameBoard(machine, snapshots[12], 'stays at the past position');

    for (let step = 0; step < 12; step++) {
      twin.cpu.step();
    }
    for (let step = 0; step < 10; step++) {
      twin.cpu.step();
      machine.history.advance();
    }
    expectSameBoard(machine, snapshot(twin), 'continues from there');
  });

  it('clear は記録を捨て、ボードは変えない。過去の位置なら、そこが出発点になる', () => {
    const machine = createRecorded();
    const snapshots = run(machine, 30, {});
    machine.history.seek(7);
    machine.history.clear();

    expect(machine.history.length).toBe(0);
    expect(machine.history.position).toBe(0);
    expect(machine.history.isAtLatest).toBe(true);
    expect(machine.history.recording).toBe(true);
    expect(machine.history.resultAt(1)).toBeUndefined();
    expectSameBoard(machine, snapshots[7], 'board unchanged');

    machine.history.advance();
    expect(machine.history.length).toBe(1);
    machine.history.stepBack();
    expectSameBoard(machine, snapshots[7], 'new base');
  });

  it('clear の後は、捨てた記録に付いていた入力を戻さない', () => {
    const machine = createRecorded();
    run(machine, 5, {});
    machine.uart.receive([0x41]);
    machine.history.clear();
    machine.history.advance();
    machine.history.advance();
    machine.history.seek(0);
    expect(machine.uart.peekReceived()).toEqual([0x41]);
  });
});

describe('History: ボードが履歴の外で変わった・壊れた場合', () => {
  /** 書き込みを途中から拒むようにできるメモリ。 */
  function createFailingMachine() {
    const inner = new MappedMemory(STANDARD_MEMORY_MAP);
    inner.load(0x0000, PROGRAM);
    inner.load(0x0030, SUBROUTINE);
    const control = { protect: false, fail: false };
    const bus: MemoryBus = {
      read: (address) => inner.read(address),
      peek: (address) => inner.peek(address),
      write: (address, value) => {
        if (control.fail) {
          throw new Error('bus failure');
        }
        return control.protect ? 'rom-protected' : inner.write(address, value);
      },
    };
    const cpu = new Z80Cpu(bus, new PortIOBus());
    return { cpu, control, history: new History(cpu, bus, []) };
  }

  it('戻す先の番地に書けなくなっていたら、例外にして履歴を消す', () => {
    const { history, control } = createFailingMachine();
    for (let step = 0; step < 12; step++) {
      history.advance();
    }
    control.protect = true;
    // いちばん新しい書き込み（CALL が積んだ戻り番地の下位）から戻す
    expect(() => history.seek(0)).toThrow(
      'History is out of sync with memory: write to 0x8FFC was rom-protected',
    );
    expect(history.length).toBe(0);
    expect(history.position).toBe(0);
  });

  it('進める先の番地に書けなくなっていても、同じ', () => {
    const { history, control } = createFailingMachine();
    for (let step = 0; step < 12; step++) {
      history.advance();
    }
    history.seek(0);
    control.protect = true;
    expect(() => history.advance()).not.toThrow(); // LD SP,nn は書き込みが無い
    expect(() => history.seek(12)).toThrow('out of sync with memory');
    expect(history.length).toBe(0);
  });

  it('なぞっている最中の advance でも、例外にして履歴を消す', () => {
    const { history, control } = createFailingMachine();
    for (let step = 0; step < 12; step++) {
      history.advance();
    }
    history.seek(4); // 次は LD (HL),A
    control.protect = true;
    expect(() => history.advance()).toThrow('out of sync with memory');
    expect(history.length).toBe(0);
  });

  // Codex レビュー（Phase 3）ユニット 2 の M-1: 記録を当てられなかったとき、CPU の状態は移る前の
  // 位置のままなので、累計も移る前の値のままにする。
  describe('記録を当てられなかったときの CPU の状態と累計', () => {
    function recorded() {
      const machine = createFailingMachine();
      for (let step = 0; step < 12; step++) {
        machine.history.advance();
      }
      return machine;
    }

    function totals(machine: ReturnType<typeof createFailingMachine>) {
      return {
        state: machine.cpu.getState(),
        steps: machine.history.totalSteps,
        tStates: machine.history.totalTStates,
      };
    }

    it('戻せなかった: 最新の位置のまま', () => {
      const machine = recorded();
      const before = totals(machine);
      expect(before.steps).toBe(12);
      expect(before.tStates).toBeGreaterThan(12);

      machine.control.protect = true;
      expect(() => machine.history.seek(0)).toThrow('out of sync with memory');
      expect(totals(machine)).toEqual(before);
    });

    it('進められなかった（seek）: 書き込みの無い記録を当てた後で失敗しても、移る前の位置のまま', () => {
      const machine = recorded();
      machine.history.seek(1);
      const before = totals(machine);
      expect(before.steps).toBe(1);

      machine.control.protect = true;
      expect(() => machine.history.seek(12)).toThrow('out of sync with memory');
      expect(totals(machine)).toEqual(before);
    });

    it('進められなかった（なぞっている最中の advance）: 移る前の位置のまま', () => {
      const machine = recorded();
      machine.history.seek(4); // 次は LD (HL),A
      const before = totals(machine);
      expect(before.steps).toBe(4);
      // 命令数と T ステート数が同じ値だと、取り違えに気づけない。
      expect(before.tStates).not.toBe(before.steps);

      machine.control.protect = true;
      expect(() => machine.history.advance()).toThrow('out of sync with memory');
      expect(totals(machine)).toEqual(before);
    });

    it('その後も、今の状態を出発点にして使える', () => {
      const machine = recorded();
      machine.history.seek(4);
      machine.control.protect = true;
      expect(() => machine.history.advance()).toThrow('out of sync with memory');

      machine.control.protect = false;
      const consumed = machine.history.advance();
      expect(consumed).toBeGreaterThan(0);
      expect(machine.history.length).toBe(1);
      expect(machine.history.totalSteps).toBe(5);
      expect(machine.history.stepBack()).toBe(true);
      expect(machine.history.totalSteps).toBe(4);
    });
  });

  it('命令の実行中にバスが例外を出したら、履歴を消して投げ直す', () => {
    const { history, control, cpu } = createFailingMachine();
    for (let step = 0; step < 4; step++) {
      history.advance();
    }
    control.fail = true;
    expect(() => history.advance()).toThrow('bus failure');
    expect(history.length).toBe(0);
    expect(history.position).toBe(0);

    // その後も使える
    control.fail = false;
    cpu.setState({ PC: 0x0006 });
    expect(history.advance()).toBe(7);
    expect(history.length).toBe(1);
    expect(history.stepBack()).toBe(true);
    expect(cpu.pc).toBe(0x0006);
  });

  it('命令の実行中に出た例外の後の入力を、消えた命令の変化として抱え込まない', () => {
    const machine = createRecorded();
    const failing = { ports: [0x20], read: (): number => {
      throw new Error('device failure');
    } };
    machine.io.attach(failing.ports, failing);
    machine.memory.load(0x0008, [0xD3, 0x10, 0xDB, 0x20]); // OUT (0x10),A / IN A,(0x20)
    for (let step = 0; step < 4; step++) {
      machine.history.advance();
    }
    expect(machine.leds.value).toBe(0xFF);
    expect(() => machine.history.advance()).toThrow('device failure');
    expect(machine.history.length).toBe(0);

    machine.cpu.setState({ PC: 0x0000 });
    machine.history.advance();
    machine.uart.receive([0x41]);
    machine.history.stepBack();
    expect(machine.uart.peekReceived()).toEqual([]);
    expect(machine.leds.value).toBe(0xFF);
  });
});

describe('History: 変化を届けた後で例外を出すデバイス', () => {
  it('例外で消えた命令の変化を、次の命令の記録に持ち越さない', () => {
    const machine = createRecorded();
    const calls = { undo: 0, redo: 0 };
    const faulty = {
      ports: [0x20],
      write: (): void => {
        machine.leds.changeListener?.({
          undo: () => {
            calls.undo++;
          },
          redo: () => {
            calls.redo++;
          },
        });
        throw new Error('device failure');
      },
    };
    machine.io.attach(faulty.ports, faulty);
    machine.memory.load(0x0000, [0xD3, 0x20, 0x00, 0x00]); // OUT (0x20),A / NOP / NOP

    expect(() => machine.history.advance()).toThrow('device failure');
    expect(machine.history.length).toBe(0);

    // 例外の後の 2 命令（NOP）を記録して戻す。消えた命令の変化は、どこにも付いていない
    machine.history.advance();
    machine.history.advance();
    machine.history.seek(0);
    machine.history.seek(2);
    expect(calls).toEqual({ undo: 0, redo: 0 });
  });
});

describe('History: でたらめなプログラム', () => {
  it('実装済みの命令をでたらめに並べたメモリを実行し、残っているどの位置へ移っても一致する', () => {
    const capacity = 300;
    const random = createRandom(0x2026);
    // HALT を除く実装済みのオペコード。即値にも同じ集合のバイトが入る
    const opcodes = createMainOpcodeTable()
      .defined()
      .map(({ opcode }) => opcode)
      .filter((opcode) => opcode !== 0x76);

    const machine = createRecorded({
      capacity,
      regions: [{ start: 0x0000, size: 0x10000, kind: 'ram' }],
    });
    const image = new Uint8Array(MEMORY_SIZE);
    for (let address = 0; address < MEMORY_SIZE; address++) {
      image[address] = opcodes[random(opcodes.length)] ?? 0x00;
    }
    machine.memory.load(0x0000, image);

    /** 通しの命令数 → その時点の写し。履歴に残っている範囲だけを持つ。 */
    const snapshots = new Map<number, BoardSnapshot>();
    const maxSteps = 1500;
    let executed = 0;
    for (; executed < maxSteps; executed++) {
      // ときどき人の入力を入れる
      const dice = random(40);
      if (dice === 0) {
        machine.uart.receive(Array.from({ length: 1 + random(4) }, () => random(256)));
      } else if (dice === 1) {
        machine.dip.toggle(random(8));
      } else if (dice === 2) {
        machine.uart.sendBreak();
      }
      snapshots.set(executed, snapshot(machine));
      snapshots.delete(executed - capacity - 1);
      if (machine.history.advance() === 0) {
        break; // 書き換わったメモリの中の、未実装のオペコードに着いた
      }
    }
    snapshots.set(executed, snapshot(machine));
    // 空回りの検査にならないよう、十分な数を実行できていることを確かめる
    expect(executed).toBeGreaterThan(capacity * 2);
    expect(machine.history.length).toBe(capacity);

    const at = (position: number) => snapshots.get(executed - capacity + position);
    for (let position = capacity - 1; position >= 0; position--) {
      machine.history.stepBack();
      expectSameBoard(machine, at(position), `back to ${position}`);
    }
    for (let move = 0; move < 150; move++) {
      const position = random(capacity + 1);
      machine.history.seek(position);
      expectSameBoard(machine, at(position), `move ${move} to ${position}`);
    }
    machine.history.seek(capacity);
    expectSameBoard(machine, at(capacity), 'latest');
  });
});

// ---------------------------------------------------------------------------
// 命令数と T ステート数の累計
// ---------------------------------------------------------------------------

describe('History: 命令数と T ステート数の累計', () => {
  /** `steps` 命令を実行し、位置ごとの累計（`totals[n]` は n 命令を実行した後）を返す。 */
  function runCounting(machine: MachineWithHistory, steps: number): { steps: number; tStates: number }[] {
    const totals = [{ steps: 0, tStates: 0 }];
    let tStates = 0;
    for (let step = 1; step <= steps; step++) {
      tStates += machine.history.advance();
      totals.push({ steps: step, tStates });
    }
    return totals;
  }

  function totalsOf(history: History): { steps: number; tStates: number } {
    return { steps: history.totalSteps, tStates: history.totalTStates };
  }

  it('最初は 0', () => {
    const { history } = createRecorded();
    expect(totalsOf(history)).toEqual({ steps: 0, tStates: 0 });
  });

  it('実行するたびに、命令数は 1、T ステート数は advance の戻り値だけ増える', () => {
    const machine = createRecorded();
    machine.uart.receive([0x48]);
    const { history } = machine;

    expect(history.advance()).toBe(10); // LD SP,nn
    expect(totalsOf(history)).toEqual({ steps: 1, tStates: 10 });
    expect(history.advance()).toBe(10); // LD HL,nn
    expect(history.advance()).toBe(7); // LD B,n
    expect(history.advance()).toBe(11); // IN A,(n)
    expect(totalsOf(history)).toEqual({ steps: 4, tStates: 38 });
  });

  it('停止中のサイクル（4 T ステート）も数える', () => {
    const machine = createRecorded();
    const totals = runCounting(machine, PROGRAM_STEPS);
    expect(machine.cpu.halted).toBe(true);

    machine.history.advance();
    machine.history.advance();

    const atHalt = totals[PROGRAM_STEPS];
    expect(totalsOf(machine.history)).toEqual({
      steps: PROGRAM_STEPS + 2,
      tStates: (atHalt?.tStates ?? Number.NaN) + 8,
    });
  });

  it('位置を動かすと、その位置の値になる（どの位置でも、実行したときの値と一致する）', () => {
    const machine = createRecorded();
    const totals = runCounting(machine, PROGRAM_STEPS);
    const { history } = machine;
    const random = createRandom(7);

    for (let trial = 0; trial < 200; trial++) {
      const position = random(PROGRAM_STEPS + 1);
      history.seek(position);
      expect(totalsOf(history), `position ${position}`).toEqual(totals[position]);
    }
    history.seek(0);
    expect(totalsOf(history)).toEqual({ steps: 0, tStates: 0 });
  });

  it('stepBack / stepForward は、1 命令ぶんだけ増減する', () => {
    const machine = createRecorded();
    const totals = runCounting(machine, 20);
    const { history } = machine;

    history.stepBack();
    expect(totalsOf(history)).toEqual(totals[19]);
    history.stepBack();
    expect(totalsOf(history)).toEqual(totals[18]);
    history.stepForward();
    expect(totalsOf(history)).toEqual(totals[19]);
    // 端では動かない
    history.seek(0);
    history.stepBack();
    expect(totalsOf(history)).toEqual(totals[0]);
    history.seek(20);
    history.stepForward();
    expect(totalsOf(history)).toEqual(totals[20]);
  });

  it('過去の位置での advance は、なぞった命令の分だけ増やす（二重には数えない）', () => {
    const machine = createRecorded();
    const totals = runCounting(machine, 30);
    const { history } = machine;

    history.seek(10);
    for (let position = 11; position <= 30; position++) {
      history.advance();
      expect(totalsOf(history), `position ${position}`).toEqual(totals[position]);
    }
    // 最新の位置に着いたら、そのまま実行して数え続ける
    const consumed = history.advance();
    expect(totalsOf(history)).toEqual({
      steps: 31,
      tStates: (totals[30]?.tStates ?? Number.NaN) + consumed,
    });
  });

  it('容量からあふれて古い記録を捨てても、累計は減らない', () => {
    const machine = createRecorded({ capacity: 8 });
    const totals = runCounting(machine, 40);
    const { history } = machine;
    expect(history.length).toBe(8);
    expect(totalsOf(history)).toEqual(totals[40]);

    // 戻れるいちばん古い位置は、32 命令を実行した時点
    history.seek(0);
    expect(totalsOf(history)).toEqual(totals[32]);
    history.seek(8);
    expect(totalsOf(history)).toEqual(totals[40]);
  });

  it('過去の位置で人の入力があって未来を切り捨てたら、累計はその位置の値から続く', () => {
    const machine = createRecorded();
    const totals = runCounting(machine, 30);
    const { history } = machine;

    history.seek(12);
    machine.dip.toggle(0);
    expect(history.length).toBe(12);
    expect(totalsOf(history)).toEqual(totals[12]);

    const consumed = history.advance();
    expect(totalsOf(history)).toEqual({
      steps: 13,
      tStates: (totals[12]?.tStates ?? Number.NaN) + consumed,
    });
  });

  it('未実装のオペコードは数えない', () => {
    const machine = createRecorded();
    machine.memory.load(0x0003, [0xED, 0x00]); // ED 00（未実装）
    const { history } = machine;
    history.advance();
    const before = totalsOf(history);

    expect(history.advance()).toBe(0);
    expect(history.advance()).toBe(0);

    expect(totalsOf(history)).toEqual(before);
    expect(before).toEqual({ steps: 1, tStates: 10 });
  });

  it('記録を止めていても数える', () => {
    const recorded = createRecorded();
    const totals = runCounting(recorded, 40);

    const machine = createRecorded();
    machine.history.setRecording(false);
    for (let step = 0; step < 40; step++) {
      machine.history.advance();
    }

    expect(machine.history.length).toBe(0);
    expect(totalsOf(machine.history)).toEqual(totals[40]);
  });

  it('記録を止めていて未実装のオペコードに当たっても、数えない', () => {
    const machine = createRecorded();
    machine.memory.load(0x0003, [0xED, 0x00]);
    machine.history.setRecording(false);
    machine.history.advance();

    expect(machine.history.advance()).toBe(0);

    expect(totalsOf(machine.history)).toEqual({ steps: 1, tStates: 10 });
  });

  it('記録の切り替えと clear では、累計は変わらない', () => {
    const machine = createRecorded();
    const totals = runCounting(machine, 25);
    const { history } = machine;

    history.setRecording(false);
    expect(totalsOf(history)).toEqual(totals[25]);
    history.setRecording(true);
    expect(totalsOf(history)).toEqual(totals[25]);
    history.advance();
    history.clear();
    expect(history.length).toBe(0);
    expect(history.totalSteps).toBe(26);
    expect(history.totalTStates).toBeGreaterThan(totals[25]?.tStates ?? Number.NaN);
  });

  it('過去の位置で clear すると、累計はその位置の値のまま残る', () => {
    const machine = createRecorded();
    const totals = runCounting(machine, 25);
    const { history } = machine;

    history.seek(9);
    history.clear();

    expect(totalsOf(history)).toEqual(totals[9]);
  });

  it('reset は、記録を捨てて累計を 0 に戻す。記録するかどうかは変えない', () => {
    const machine = createRecorded();
    runCounting(machine, 25);
    const { history } = machine;

    history.reset();

    expect(history.length).toBe(0);
    expect(history.position).toBe(0);
    expect(history.recording).toBe(true);
    expect(totalsOf(history)).toEqual({ steps: 0, tStates: 0 });
    expect(history.resultAt(0)).toBeUndefined();

    // その後の実行は、0 から数え直す。記録も続く
    const consumed = history.advance();
    expect(totalsOf(history)).toEqual({ steps: 1, tStates: consumed });
    expect(history.length).toBe(1);

    history.setRecording(false);
    history.advance();
    history.reset();
    expect(history.recording).toBe(false);
    expect(totalsOf(history)).toEqual({ steps: 0, tStates: 0 });
  });

  it('reset の後は、前の記録へ戻れない（戻しても何も変わらない）', () => {
    const machine = createRecorded();
    run(machine, 25);
    const before = snapshot(machine);

    machine.history.reset();
    machine.history.stepBack();
    machine.history.seek(0);

    expectSameBoard(machine, before, 'after reset');
  });

  it('reset の後は、人の入力を前の記録に結び付けない', () => {
    const machine = createRecorded();
    run(machine, 25, {});
    machine.history.reset();

    machine.dip.setValue(0x11);
    machine.history.advance();
    machine.history.stepBack();

    // 記録が無いときの入力は、戻す対象にならない
    expect(machine.dip.value).toBe(0x11);
  });
});
