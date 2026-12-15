import { describe, expect, it } from 'vitest';
import {
  Board,
  DEFAULT_HISTORY_CAPACITY,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  runBatch,
} from '../../../src/core';

const PUBLIC_FLAGS =
  FLAG_S | FLAG_Z | FLAG_H | FLAG_PV | FLAG_N | FLAG_C;

function waitingBoard(): Board {
  const board = new Board();

  board.loadProgram({
    entry: 0x0000,
    segments: [
      {
        address: 0x0000,
        bytes: [
          0xFB, // EI
          0x76, // HALT
          0x00, // NOP
        ],
      },
      {
        address: 0x0038,
        bytes: [
          0xDB, 0x00, // IN A,(0x00)
          0xFB,       // EI
          0xED, 0x4D, // RETI
        ],
      },
    ],
  });

  board.cpu.setState({ SP: 0x0000, IM: 1 });
  board.uart.write(0x01, 0x04);

  expect(runBatch(board, { maxSteps: 8 })).toMatchObject({
    steps: 2,
    tStates: 8,
    stopReason: 'waiting',
  });

  return board;
}

describe('NMI と実行済み StepResult の不変性', () => {
  it('外部 NMI 要求を直前の HALT の変化に混入させない', () => {
    const board = waitingBoard();
    const halt = board.lastStep;

    board.cpu.requestNmi();

    expect(board.cpu.lastResult()).toBeUndefined();
    expect(board.cpu.getState().nmiPending).toBe(true);

    expect(board.history.resultAt(2)).toEqual(halt);
    expect(board.lastStep).toEqual(halt);

    const nmi = board.step();

    expect(nmi.interrupt).toBe('NMI');
    expect(board.history.resultAt(2)).toEqual(halt);

    board.history.seek(2);

    expect(board.cpu.getState().nmiPending).toBe(true);
    expect(board.lastStep).toEqual(halt);
    expect(board.step()).toEqual(nmi);
  });

  it('NMI の再要求で直前の NMI 受け付けの差分が消えない', () => {
    const board = new Board();

    board.cpu.requestNmi();
    const first = board.step();

    expect(first.stateChanges).toContainEqual({
      key: 'nmiPending',
      oldValue: 1,
      newValue: 0,
    });

    board.cpu.requestNmi();

    expect(board.history.resultAt(1)).toEqual(first);

    const second = board.step();

    expect(second.interrupt).toBe('NMI');
    expect(board.history.resultAt(1)).toEqual(first);

    board.history.seek(1);

    expect(board.cpu.getState().nmiPending).toBe(true);
    expect(board.step()).toEqual(second);
  });
});

describe('停止中の履歴再生とブレークポイント', () => {
  it.each([false, true])(
    '停止中のサイクルでは次の命令の BP に当たらない: IFF1=%s',
    (enabled) => {
      const board = new Board();

      board.memory.load(0x0000, [0x76, 0x00]);

      board.cpu.setState({
        IFF1: enabled,
        IFF2: enabled,
        R: 0xFE,
      });

      board.step();
      board.step();
      const lastCycle = board.step();
      const latest = board.cpu.getState();

      board.history.seek(1);

      const result = runBatch(board, {
        maxSteps: 8,
        breakpoints: new Set([0x0001]),
      });

      expect(result).toEqual({
        steps: 2,
        tStates: 8,
        stopReason: enabled ? 'waiting' : 'halted',
        last: lastCycle,
      });

      expect(board.cpu.getState()).toEqual(latest);
      expect(board.cpu.getState().R).toBe(0x81);
      expect(board.history.position).toBe(3);
    },
  );

  it('停止サイクルと INT を通過し、RETI 後に一度だけ止まる', () => {
    const board = waitingBoard();
    const breakpoints = new Set([0x0002]);

    board.step();
    board.step();

    board.uart.receive(0x41);

    const accepted = board.step();
    board.step(); // IN
    board.step(); // EI
    const returned = board.step(); // RETI

    const latest = board.cpu.getState();

    board.history.seek(2);

    const first = runBatch(board, {
      maxSteps: 2,
      breakpoints,
    });

    expect(first).toMatchObject({
      steps: 2,
      tStates: 8,
      stopReason: 'limit',
      last: { status: 'halted' },
    });

    expect(board.cpu.interruptPending).toBe(true);

    const second = runBatch(board, {
      maxSteps: 1,
      breakpoints,
    });

    expect(second).toEqual({
      steps: 1,
      tStates: 13,
      stopReason: 'limit',
      last: accepted,
    });

    const third = runBatch(board, {
      maxSteps: 8,
      breakpoints,
    });

    expect(third).toEqual({
      steps: 3,
      tStates: 29,
      stopReason: 'breakpoint',
      last: returned,
    });

    expect(board.cpu.getState()).toEqual(latest);
    expect(board.cpu.pc).toBe(0x0002);
    expect(board.uart.interruptRequested).toBe(false);
  });
});

describe('割り込みとアドレス空間の境界', () => {
  it('IM 2 の表とスタックが重なり、表の上位が ROM に一周する', () => {
    const board = new Board();

    board.memory.load(0x0000, [0x56]);
    board.memory.load(0xFFFE, [0xAA, 0xBB]);

    board.cpu.setState({
      PC: 0x1234,
      SP: 0x0000,
      IM: 2,
      I: 0xFF,
      R: 0xFF,
      F: 0xFF,
      IFF1: true,
      IFF2: true,
      halted: true,
    });

    board.uart.write(0x01, 0x04);
    board.uart.receive(0x41);

    const before = board.cpu.getState();
    const result = board.step();

    expect(result).toMatchObject({
      status: 'interrupt',
      interrupt: 'INT',
      pc: 0x1234,
      bytes: [],
      tStates: 19,
      halted: false,
      changedFlags: 0,
      ioEvents: [],
      memoryWrites: [
        {
          address: 0xFFFF,
          oldValue: 0xBB,
          newValue: 0x12,
          status: 'written',
        },
        {
          address: 0xFFFE,
          oldValue: 0xAA,
          newValue: 0x34,
          status: 'written',
        },
      ],
      memoryReads: [
        { address: 0xFFFF, value: 0x12, kind: 'data' },
        { address: 0x0000, value: 0x56, kind: 'data' },
      ],
    });

    const after = board.cpu.getState();

    expect(after).toEqual({
      ...before,
      PC: 0x5612,
      SP: 0xFFFE,
      R: 0x80,
      IFF1: false,
      IFF2: false,
      halted: false,
    });

    board.history.seek(0);

    expect(board.cpu.getState()).toEqual(before);
    expect(board.memory.peek(0xFFFF)).toBe(0xBB);
    expect(board.memory.peek(0xFFFE)).toBe(0xAA);
    expect(board.uart.interruptRequested).toBe(true);

    expect(board.step()).toEqual(result);
    expect(board.cpu.getState()).toEqual(after);
    expect(board.memory.peek(0x0000)).toBe(0x56);
  });

  it('NMI の push が RAM と ROM にまたがる場合も undo/redo できる', () => {
    const board = new Board();

    board.memory.load(0x3FFF, [0x55, 0x66]);

    board.cpu.setState({
      PC: 0xABCD,
      SP: 0x4001,
      IFF1: false,
      IFF2: true,
      R: 0x7F,
    });

    board.cpu.requestNmi();

    const before = board.cpu.getState();
    const result = board.step();

    expect(result.memoryWrites).toEqual([
      {
        address: 0x4000,
        oldValue: 0x66,
        newValue: 0xAB,
        status: 'written',
      },
      {
        address: 0x3FFF,
        oldValue: 0x55,
        newValue: 0xCD,
        status: 'rom-protected',
      },
    ]);

    expect(board.cpu.getState()).toMatchObject({
      PC: 0x0066,
      SP: 0x3FFF,
      R: 0x00,
      IFF2: true,
    });

    board.history.seek(0);

    expect(board.cpu.getState()).toEqual(before);
    expect(board.memory.peek(0x4000)).toBe(0x66);

    expect(board.step()).toEqual(result);
    expect(board.memory.peek(0x4000)).toBe(0xAB);
    expect(board.memory.peek(0x3FFF)).toBe(0x55);
  });
});

describe('EI の直後の算術命令と割り込み', () => {
  it.each([
    [0x0F, 0xC6, 0x10, FLAG_H],
    [0x7F, 0xC6, 0x80, FLAG_S | FLAG_H | FLAG_PV],
    [0x80, 0xD6, 0x7F, FLAG_H | FLAG_PV | FLAG_N],
    [0xFF, 0xC6, 0x00, FLAG_Z | FLAG_H | FLAG_C],
    [0x00, 0xD6, 0xFF, FLAG_S | FLAG_H | FLAG_N | FLAG_C],
  ] as const)(
    'A=%i opcode=%i の演算結果と公開フラグを INT 前後で保持する',
    (a, opcode, expectedA, expectedFlags) => {
      const board = new Board();

      board.memory.load(0x0000, [0xFB, opcode, 0x01]);
      board.cpu.setState({ A: a, F: 0xFF, SP: 0x0000 });

      board.uart.write(0x01, 0x04);
      board.uart.receive(0x41);

      board.step(); // EI

      expect(board.cpu.interruptPending).toBe(false);

      const arithmetic = board.step();
      const beforeInt = board.cpu.getState();

      expect(arithmetic.status).toBe('executed');
      expect(beforeInt.A).toBe(expectedA);
      expect(beforeInt.F & PUBLIC_FLAGS).toBe(expectedFlags);
      expect(board.cpu.interruptPending).toBe(true);

      const accepted = board.step();

      expect(accepted.interrupt).toBe('INT');
      expect(accepted.changedFlags).toBe(0);
      expect(board.cpu.getState().F).toBe(beforeInt.F);
      expect(board.cpu.getState().A).toBe(expectedA);

      board.history.seek(2);

      expect(board.cpu.getState()).toEqual(beforeInt);
      expect(board.history.resultAt(2)).toEqual(arithmetic);
      expect(board.step()).toEqual(accepted);
    },
  );
});

describe('UART の満杯・Break・履歴', () => {
  it('満杯で捨てた Break 文字と Break フラグを区別して復元する', () => {
    const board = new Board();
    const uart = board.uart;
    const capacity = uart.getState().rxCapacity;

    board.memory.load(0x0000, [
      0x00,       // NOP
      0xD3, 0x01, // OUT (0x01),A
    ]);

    board.cpu.setState({ A: 0x05 });
    uart.write(0x01, 0x04);

    expect(uart.receive(new Uint8Array(capacity).fill(0x41)))
      .toBe(capacity);

    board.step();

    uart.sendBreak();

    expect(uart.getState()).toMatchObject({
      rxCount: capacity,
      rxDroppedCount: 1,
      breakDetected: true,
      rxInterruptEnabled: true,
    });

    expect(uart.read(0x01)).toBe(0x07);
    expect(uart.read(0x01)).toBe(0x07);
    expect(uart.interruptRequested).toBe(true);

    board.step(); // FIFO のみクリアし、割り込み許可は維持

    expect(uart.read(0x01)).toBe(0x06);
    expect(uart.interruptRequested).toBe(false);

    board.history.seek(1);

    expect(uart.interruptRequested).toBe(true);
    expect(uart.peekReceived()).toEqual(
      new Array<number>(capacity).fill(0x41),
    );

    board.history.seek(0);

    expect(uart.getState()).toMatchObject({
      rxCount: capacity,
      rxDroppedCount: 0,
      breakDetected: false,
    });

    board.history.seek(2);

    expect(uart.getState()).toMatchObject({
      rxCount: 0,
      rxDroppedCount: 1,
      breakDetected: true,
      rxInterruptEnabled: true,
    });

    expect(uart.read(0x00)).toBe(0x00);
    expect(uart.interruptRequested).toBe(false);

    uart.receive(0x42);

    expect(uart.interruptRequested).toBe(true);

    uart.write(0x01, 0x06);

    expect(uart.read(0x01)).toBe(0x03);
    expect(uart.read(0x00)).toBe(0x42);
    expect(uart.interruptRequested).toBe(false);
  });
});

describe('割り込み後の Board Reset', () => {
  it('過去の位置で Reset しても RAM・ROM・DIP と entry を保持する', () => {
    const board = new Board();

    board.loadProgram({
      entry: 0x8000,
      segments: [
        { address: 0x0000, bytes: [0xA5] },
        { address: 0x8000, bytes: [0xFB, 0x76] },
        { address: 0xFFFF, bytes: [0xCC] },
      ],
    });

    board.cpu.setState({ SP: 0x0000 });
    board.dip.setValue(0xA5);

    board.uart.write(0x01, 0x04);
    board.leds.write(0x10, 0xFF);
    board.sevenSegment.write(0x12, 0x81);
    board.sevenSegment.write(0x15, 0x7F);

    board.step();
    board.step();

    board.uart.sendBreak();

    expect(board.step().interrupt).toBe('INT');
    expect(board.memory.peek(0xFFFF)).toBe(0x80);

    board.history.seek(2);

    expect(board.memory.peek(0xFFFF)).toBe(0xCC);

    board.reset();

    expect(board.cpu.getState()).toMatchObject({
      PC: 0x8000,
      IFF1: false,
      IFF2: false,
      halted: false,
      eiDelay: false,
      nmiPending: false,
      R: 0x00,
    });

    expect(board.memory.peek(0x0000)).toBe(0xA5);
    expect(board.memory.peek(0x8000)).toBe(0xFB);
    expect(board.memory.peek(0xFFFF)).toBe(0xCC);
    expect(board.dip.value).toBe(0xA5);

    expect(board.leds.getState().value).toBe(0x00);
    expect(board.sevenSegment.getState().digits)
      .toEqual([0, 0, 0, 0]);

    expect(board.uart.read(0x01)).toBe(0x02);
    expect(board.uart.interruptRequested).toBe(false);

    expect(board.history.length).toBe(0);
    expect(board.history.position).toBe(0);
    expect(board.totalSteps).toBe(0);
    expect(board.totalTStates).toBe(0);
    expect(board.lastStep).toBeUndefined();
  });
});

describe('履歴容量の実際の境界', () => {
  it('10,000 件から INT が押し出されても新しい位置 0 が正しい', () => {
    const board = new Board();

    expect(DEFAULT_HISTORY_CAPACITY).toBe(10_000);

    board.memory.load(0x0038, [0x76]);

    board.cpu.setState({
      PC: 0xABCD,
      SP: 0x0000,
      IM: 1,
      IFF1: true,
      IFF2: true,
    });

    board.uart.write(0x01, 0x04);
    board.uart.receive(0x41);

    const accepted = board.step();
    const afterInt = board.cpu.getState();
    const halt = board.step();

    for (let i = 0; i < DEFAULT_HISTORY_CAPACITY - 2; i++) {
      board.advance();
    }

    expect(board.history.length).toBe(10_000);
    expect(board.history.resultAt(1)).toEqual(accepted);

    board.advance();

    expect(board.history.length).toBe(10_000);
    expect(board.history.resultAt(1)).toEqual(halt);

    const latest = board.cpu.getState();

    board.history.seek(0);

    expect(board.cpu.getState()).toEqual(afterInt);
    expect(board.totalSteps).toBe(1);
    expect(board.totalTStates).toBe(13);

    expect(board.memory.peek(0xFFFF)).toBe(0xAB);
    expect(board.memory.peek(0xFFFE)).toBe(0xCD);
    expect(board.uart.interruptRequested).toBe(true);

    expect(board.step()).toEqual(halt);

    board.history.seek(DEFAULT_HISTORY_CAPACITY);

    expect(board.cpu.getState()).toEqual(latest);
    expect(board.totalSteps).toBe(10_001);
    expect(board.totalTStates).toBe(40_013);
  });
});
