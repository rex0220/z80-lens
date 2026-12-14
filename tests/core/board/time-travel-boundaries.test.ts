import { describe, expect, it, vi } from 'vitest';
import {
  Board,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  MEMORY_SIZE,
  UART_DEFAULT_RX_CAPACITY,
  runBatch,
} from '../../../src/core';

function boot(
  bytes: number[],
  capacity = 8,
  entry = 0x0100,
): Board {
  const board = new Board({ historyCapacity: capacity });
  board.loadProgram({
    entry,
    segments: [{ address: entry, bytes }],
  });
  return board;
}

function snapshot(board: Board) {
  return {
    cpu: board.cpu.getState(),
    memory: Uint8Array.from(
      { length: MEMORY_SIZE },
      (_, address) => board.memory.peek(address),
    ),
    uart: board.uart.getState(),
    received: board.uart.peekReceived(),
    leds: board.leds.getState(),
    dip: board.dip.getState(),
    sevenSegment: board.sevenSegment.getState(),
    steps: board.totalSteps,
    tStates: board.totalTStates,
  };
}

describe('履歴の適用失敗と累計', () => {
  it('M-1: redo に失敗した命令は累計に加えない', () => {
    const board = boot([0x32, 0x00, 0x40]);
    board.cpu.setState({ A: 0xA5 });
    board.advance();
    board.history.stepBack();

    const before = snapshot(board);
    const write = vi.spyOn(board.memory, 'write')
      .mockReturnValue('unmapped');

    try {
      expect(() => board.advance()).toThrow();
    } finally {
      write.mockRestore();
    }

    expect(board.history.length).toBe(0);
    expect(board.history.position).toBe(0);
    expect(snapshot(board)).toEqual(before);
  });

  it('M-1: undo に失敗した命令は累計から引かない', () => {
    const board = boot([0x32, 0x00, 0x40]);
    board.cpu.setState({ A: 0x55 });
    board.advance();

    const before = snapshot(board);
    const write = vi.spyOn(board.memory, 'write')
      .mockReturnValue('rom-protected');

    try {
      expect(() => board.history.stepBack()).toThrow();
    } finally {
      write.mockRestore();
    }

    expect(board.history.length).toBe(0);
    expect(snapshot(board)).toEqual(before);
  });

  it('M-1: 複数命令の seek 失敗後も CPU と累計が対応する', () => {
    const board = boot([0x32, 0x00, 0x40, 0x00, 0x00]);
    runBatch(board, { maxSteps: 3 });

    const before = snapshot(board);
    const write = vi.spyOn(board.memory, 'write')
      .mockReturnValue('unmapped');

    try {
      expect(() => board.history.seek(0)).toThrow();
    } finally {
      write.mockRestore();
    }

    expect(board.history.length).toBe(0);
    expect(snapshot(board)).toEqual(before);
  });
});

describe('検査した設定値を一度だけ使う', () => {
  it('M-2: maxSteps が読み取りごとに変化しても上限を守る', () => {
    const board = boot([0x00, 0x76]);
    let reads = 0;

    const result = runBatch(board, {
      get maxSteps() {
        return ++reads === 1 ? 1 : 2;
      },
    });

    expect(result).toMatchObject({
      steps: 1,
      tStates: 4,
      stopReason: 'limit',
    });
    expect(reads).toBe(1);
    expect(board.cpu.pc).toBe(0x0101);
  });

  it('M-2: maxTStates の検査後に上限を変更できない', () => {
    const board = boot([0x00, 0x00, 0x76]);
    let reads = 0;

    const result = runBatch(board, {
      get maxTStates() {
        return ++reads === 1 ? 4 : 8;
      },
    });

    expect(result.steps).toBe(1);
    expect(result.tStates).toBe(4);
    expect(reads).toBe(1);
  });

  it('m-2: historyCapacity を一度だけ読む', () => {
    let reads = 0;

    const board = new Board({
      get historyCapacity() {
        return ++reads === 1 ? 1 : 2;
      },
    });

    expect(board.history.capacity).toBe(1);
    expect(reads).toBe(1);
  });
});

describe('容量 1 のリングと算術フラグ', () => {
  const mask = FLAG_S | FLAG_Z | FLAG_H | FLAG_PV | FLAG_N | FLAG_C;

  it.each([
    { a: 0x0F, op: 0xC6, result: 0x10, flags: FLAG_H },
    { a: 0x7F, op: 0xC6, result: 0x80, flags: FLAG_S | FLAG_H | FLAG_PV },
    { a: 0x80, op: 0xD6, result: 0x7F, flags: FLAG_H | FLAG_PV | FLAG_N },
    { a: 0xFF, op: 0xC6, result: 0x00, flags: FLAG_Z | FLAG_H | FLAG_C },
  ])('A=$a の演算をあふれた後も正確に復元する', ({
    a, op, result, flags,
  }) => {
    const board = boot([0x3E, a, op, 0x01], 1);
    board.advance();
    const before = snapshot(board);
    const executed = board.step();
    const after = snapshot(board);

    expect(after.cpu.A).toBe(result);
    expect(after.cpu.F & mask).toBe(flags);
    expect(board.history.length).toBe(1);

    expect(board.history.stepBack()).toBe(true);
    expect(snapshot(board)).toEqual(before);
    expect(board.history.stepBack()).toBe(false);
    expect(board.history.resultAt(1)).toEqual(executed);

    expect(board.step()).toEqual(executed);
    expect(snapshot(board)).toEqual(after);
  });
});

describe('スタック・ROM・裏レジスタの複合境界', () => {
  it('SP=0x0001 の PUSH と SP=0xFFFF の POP を往復する', () => {
    const board = boot([0xE5, 0xD1]); // PUSH HL, POP DE
    board.memory.load(0x0000, [0xAB]);
    board.memory.load(0xFFFF, [0xEE]);
    board.cpu.setState({ SP: 0x0001, H: 0x12, L: 0x34 });

    const initial = snapshot(board);
    board.advance();
    const pushed = snapshot(board);

    expect(pushed.cpu.SP).toBe(0xFFFF);
    expect(board.memory.peek(0xFFFF)).toBe(0x34);
    expect(board.memory.peek(0x0000)).toBe(0xAB);

    board.advance();
    const popped = snapshot(board);
    expect(popped.cpu).toMatchObject({ SP: 0x0001, D: 0xAB, E: 0x34 });

    board.history.seek(0);
    expect(snapshot(board)).toEqual(initial);
    board.history.seek(2);
    expect(snapshot(board)).toEqual(popped);
    board.history.seek(1);
    expect(snapshot(board)).toEqual(pushed);
  });

  it('EX (SP),HL の片側だけ ROM、その直後に EXX と EX AF,AF’', () => {
    const board = boot([0xE3, 0xD9, 0x08]);
    board.memory.load(0x3FFF, [0x56, 0x78]);
    board.cpu.setState({
      SP: 0x3FFF, H: 0x12, L: 0x34,
      H_: 0xAB, L_: 0xCD, A: 0xA5, F: 0xFF,
      A_: 0x5A, F_: 0x00,
    });

    const states = [snapshot(board)];
    for (let i = 0; i < 3; i++) {
      board.advance();
      states.push(snapshot(board));
    }

    expect(states[1]?.cpu).toMatchObject({ H: 0x78, L: 0x56 });
    expect(board.memory.peek(0x3FFF)).toBe(0x56);
    expect(board.memory.peek(0x4000)).toBe(0x12);
    expect(board.cpu.getState()).toMatchObject({
      H: 0xAB, L: 0xCD, H_: 0x78, L_: 0x56,
      A: 0x5A, F: 0x00, A_: 0xA5, F_: 0xFF,
    });

    for (const position of [0, 3, 1, 2, 0, 3]) {
      board.history.seek(position);
      expect(snapshot(board)).toEqual(states[position]);
    }
  });
});

describe('リングのあふれと外部入力の分岐', () => {
  it('満杯直前の受信、溢れ、Break をまとめて戻して再生する', () => {
    const board = boot([0x00, 0x00, 0x00, 0xDB, 0x00, 0xD3, 0x01], 2);
    const bytes = new Uint8Array(UART_DEFAULT_RX_CAPACITY).fill(0x41);
    board.uart.receive(bytes);
    runBatch(board, { maxSteps: 5 });

    board.history.seek(0);
    const initial = snapshot(board);
    board.advance();

    expect(board.uart.receive([0x42, 0x43])).toBe(1);
    board.uart.sendBreak();
    board.dip.setValue(0xA5);

    const branched = snapshot(board);
    expect(board.history.length).toBe(1);
    expect(board.history.position).toBe(1);
    expect(branched.steps).toBe(4);
    expect(branched.tStates).toBe(23);
    expect(branched.uart.rxDroppedCount).toBe(2);
    expect(branched.uart.breakDetected).toBe(true);
    expect(branched.received.at(-1)).toBe(0x42);

    board.history.stepBack();
    expect(snapshot(board)).toEqual(initial);
    board.advance();
    expect(snapshot(board)).toEqual(branched);
  });

  it('過去で記録を切り、停止中の入力を新しい履歴に混ぜない', () => {
    const board = boot([0x00, 0x00, 0x00], 2);
    runBatch(board, { maxSteps: 3 });
    board.history.seek(1);
    board.history.setRecording(false);

    board.uart.receive([0x11, 0x22]);
    board.uart.sendBreak();
    board.dip.setValue(0x81);
    board.advance();

    const base = snapshot(board);
    board.history.setRecording(true);
    board.advance();
    board.uart.receive(0x33);
    board.history.stepBack();

    expect(snapshot(board)).toEqual(base);
    expect(board.history.stepBack()).toBe(false);
  });
});

describe('Board と runBatch の複合境界', () => {
  it('再生、実行、未実装の順で止まり UART 出力を重複させない', () => {
    const board = boot([0xD3, 0x00, 0x00, 0xED, 0x00]);
    board.cpu.setState({ A: 0x41 });
    board.advance();
    expect(board.uart.takeOutput()).toEqual([0x41]);
    board.history.seek(0);

    const result = runBatch(board, { maxSteps: 4 });

    expect(result).toMatchObject({
      steps: 2, tStates: 15, stopReason: 'unimplemented',
      last: { status: 'unimplemented', pc: 0x0103, bytes: [0xED, 0x00] },
    });
    expect(board.uart.takeOutput()).toEqual([]);
    expect(board.history.length).toBe(2);
    expect(board.totalSteps).toBe(2);
    expect(board.totalTStates).toBe(15);
  });

  it('再生の終端で上限とブレークポイントが同時に成立する', () => {
    const board = boot([0x00, 0x00, 0x76]);
    const step = board.step();
    board.history.seek(0);

    expect(runBatch(board, {
      maxSteps: 1, maxTStates: 4, breakpoints: new Set([0x0101]),
    })).toEqual({
      steps: 1, tStates: 4, stopReason: 'breakpoint', last: step,
    });
    expect(board.history.isAtLatest).toBe(true);
    expect(board.totalSteps).toBe(1);
  });

  it('過去での配置失敗は未来を残し、その後の Reset は現在の RAM と DIP を保持する', () => {
    const board = boot([0x32, 0x00, 0x40, 0x3C, 0x32, 0x00, 0x40]);
    board.cpu.setState({ A: 0x41 });
    board.advance();
    board.dip.setValue(0x55);
    board.advance();
    board.advance();
    board.dip.setValue(0xAA);
    board.history.seek(1);

    const before = snapshot(board);
    const future = board.history.resultAt(3);

    expect(() => board.loadProgram({
      entry: 0x0000, segments: [{ address: 0xFFFF, bytes: [0x00, 0x76] }],
    })).toThrow(RangeError);

    expect(snapshot(board)).toEqual(before);
    expect(board.history.resultAt(3)).toEqual(future);
    expect(board.history.length).toBe(3);

    board.reset();
    expect(board.memory.peek(0x4000)).toBe(0x41);
    expect(board.dip.value).toBe(0x55);
    expect(board.cpu.pc).toBe(0x0100);
    expect(board.history.length).toBe(0);
    expect(board.totalSteps).toBe(0);
    expect(board.totalTStates).toBe(0);
    expect(board.lastStep).toBeUndefined();
  });
});
