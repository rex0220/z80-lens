import { describe, expect, it } from 'vitest';

import {
  Board,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  UART_CONTROL_CLEAR_BREAK,
  UART_CONTROL_CLEAR_RX,
  UART_CONTROL_RX_INTERRUPT_ENABLE,
  UART_STATUS_BREAK,
  UART_STATUS_RX_READY,
  UART_STATUS_TX_READY,
  Uart,
} from '../../../src/core';

import type { DeviceChange } from '../../../src/core';

function listen(uart: Uart): DeviceChange[] {
  const changes: DeviceChange[] = [];

  uart.changeListener = (change) => {
    changes.push(change);
  };

  return changes;
}

function snapshot(uart: Uart) {
  return {
    state: uart.getState(),
    received: uart.peekReceived(),
    status: uart.read(PORT_UART_STATUS),
  };
}

function undoAll(changes: readonly DeviceChange[]): void {
  for (const change of [...changes].reverse()) {
    change.undo();
  }
}

function redoAll(changes: readonly DeviceChange[]): void {
  for (const change of changes) {
    change.redo();
  }
}

describe('Phase 3: UART の複合操作', () => {
  it('容量 1 で 0x00、満杯 Break、全消去、部分受信を繰り返せる', () => {
    const uart = new Uart({ rxCapacity: 1 });

    uart.receive(0x00);

    const before = snapshot(uart);
    const changes = listen(uart);

    uart.sendBreak();

    expect(uart.peekReceived()).toEqual([0x00]);
    expect(uart.getState().rxDroppedCount).toBe(1);

    expect(uart.read(PORT_UART_STATUS)).toBe(
      UART_STATUS_RX_READY |
        UART_STATUS_TX_READY |
        UART_STATUS_BREAK,
    );

    uart.write(
      PORT_UART_STATUS,
      UART_CONTROL_CLEAR_RX |
        UART_CONTROL_CLEAR_BREAK |
        UART_CONTROL_RX_INTERRUPT_ENABLE,
    );

    expect(uart.receive([0xFF, 0x00])).toBe(1);

    const after = snapshot(uart);

    expect(after.received).toEqual([0xFF]);

    expect(after.state).toMatchObject({
      rxCount: 1,
      rxDroppedCount: 2,
      breakDetected: false,
      rxInterruptEnabled: true,
    });

    // Break のフラグ、全量破棄、制御、部分受信
    expect(changes).toHaveLength(4);

    for (let round = 0; round < 5; round++) {
      undoAll(changes);
      expect(snapshot(uart)).toEqual(before);

      redoAll(changes);
      expect(snapshot(uart)).toEqual(after);

      // undo / redo 自体は新しい変化を発生させない
      expect(changes).toHaveLength(4);
    }
  });

  it('FIFO の物理的な端をまたいだ状態から部分受信と全消去を戻せる', () => {
    const uart = new Uart({ rxCapacity: 4 });

    uart.receive([0x10, 0x20, 0x30, 0x40]);

    expect(uart.read(PORT_UART_DATA)).toBe(0x10);
    expect(uart.read(PORT_UART_DATA)).toBe(0x20);
    expect(uart.read(PORT_UART_DATA)).toBe(0x30);

    uart.receive([0x50, 0x60]);

    const before = snapshot(uart);
    const changes = listen(uart);

    expect(before.received).toEqual([0x40, 0x50, 0x60]);

    expect(uart.receive([0x70, 0x80, 0x90])).toBe(1);

    const full = snapshot(uart);

    expect(full.received).toEqual([
      0x40, 0x50, 0x60, 0x70,
    ]);

    expect(full.state.rxDroppedCount).toBe(2);

    uart.write(PORT_UART_STATUS, UART_CONTROL_CLEAR_RX);

    const cleared = snapshot(uart);

    expect(cleared.received).toEqual([]);
    expect(changes).toHaveLength(2);

    for (let round = 0; round < 5; round++) {
      changes[1]!.undo();
      expect(snapshot(uart)).toEqual(full);

      changes[0]!.undo();
      expect(snapshot(uart)).toEqual(before);

      changes[0]!.redo();
      expect(snapshot(uart)).toEqual(full);

      changes[1]!.redo();
      expect(snapshot(uart)).toEqual(cleared);
    }
  });

  it('最後の実データ 0x00 と空読み 0x00 を区別して記録する', () => {
    const uart = new Uart({ rxCapacity: 1 });
    const changes = listen(uart);

    uart.receive(0x00);

    expect(uart.read(PORT_UART_DATA)).toBe(0x00);
    expect(uart.read(PORT_UART_DATA)).toBe(0x00);
    expect(uart.read(PORT_UART_DATA)).toBe(0x00);

    expect(changes).toHaveLength(2);

    changes[1]!.undo();

    expect(uart.peekReceived()).toEqual([0x00]);
    expect(uart.read(PORT_UART_STATUS)).toBe(
      UART_STATUS_RX_READY | UART_STATUS_TX_READY,
    );

    changes[1]!.redo();

    expect(uart.peekReceived()).toEqual([]);
    expect(uart.read(PORT_UART_STATUS)).toBe(
      UART_STATUS_TX_READY,
    );
  });

  it('届け先の付け替え後も、記録済みの変化を別の届け先へ再通知しない', () => {
    const uart = new Uart({ rxCapacity: 3 });

    uart.receive(0x41);

    const first = listen(uart);
    uart.receive(0x42);

    expect(first).toHaveLength(1);

    uart.changeListener = undefined;

    first[0]!.undo();
    expect(uart.peekReceived()).toEqual([0x41]);

    const second = listen(uart);

    first[0]!.redo();

    expect(uart.peekReceived()).toEqual([0x41, 0x42]);
    expect(second).toHaveLength(0);

    uart.sendBreak();

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(2);

    undoAll(second);

    expect(uart.peekReceived()).toEqual([0x41, 0x42]);
    expect(uart.getState().breakDetected).toBe(false);

    redoAll(second);

    expect(uart.peekReceived()).toEqual([
      0x41, 0x42, 0x03,
    ]);

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(2);
  });

  it('TX の上書き・引き取りと RX の巻き戻しが干渉しない', () => {
    const uart = new Uart({
      rxCapacity: 1,
      txCapacity: 1,
    });

    const changes = listen(uart);

    uart.receive(0x00);
    uart.sendBreak();

    uart.write(PORT_UART_DATA, 0x41);
    uart.write(PORT_UART_DATA, 0x42);

    expect(uart.getState().txDroppedCount).toBe(1);
    expect(changes).toHaveLength(3);

    undoAll(changes);

    expect(uart.peekReceived()).toEqual([]);
    expect(uart.getState().rxDroppedCount).toBe(0);
    expect(uart.takeOutput()).toEqual([0x42]);

    redoAll(changes);

    expect(uart.peekReceived()).toEqual([0x00]);
    expect(uart.getState().rxDroppedCount).toBe(1);
    expect(uart.getState().txDroppedCount).toBe(1);

    // 再生で送信文字が復活してはいけない
    expect(uart.takeOutput()).toEqual([]);
  });
});

describe('Phase 3: 履歴と人の入力の境界', () => {
  it('容量 1 の履歴が一周しても、直前の入力だけを戻す', () => {
    const board = new Board({ historyCapacity: 1 });

    board.memory.load(0x8000, [
      0x00,       // NOP
      0xDB, 0x00, // IN A,(0x00)
    ]);

    board.cpu.setState({ PC: 0x8000 });

    board.step();
    board.uart.receive([0x41, 0x42]);

    board.step();
    board.uart.sendBreak();

    expect(board.history.length).toBe(1);
    expect(board.uart.peekReceived()).toEqual([0x42, 0x03]);

    board.history.seek(0);

    // 最初の NOP の記録は破棄済み。
    // 位置 0 は IN を実行する直前になる
    expect(board.cpu.pc).toBe(0x8001);
    expect(board.uart.peekReceived()).toEqual([0x41, 0x42]);
    expect(board.uart.getState().breakDetected).toBe(false);

    board.history.seek(1);

    expect(board.cpu.getState().A).toBe(0x41);
    expect(board.uart.peekReceived()).toEqual([0x42, 0x03]);
    expect(board.uart.getState().breakDetected).toBe(true);
  });
});

describe('Phase 3: UART の防御的検査', () => {
  // M-1
  it('複数バイトの redo が失敗しても FIFO を部分変更しない', () => {
    const uart = new Uart({ rxCapacity: 3 });
    const changes = listen(uart);

    uart.receive([0x01, 0x02]);

    const before = snapshot(uart);

    expect(() => changes[0]!.redo()).toThrow();
    expect(snapshot(uart)).toEqual(before);
  });

  // M-1
  it('複数バイトの undo が失敗しても残りのバイトを消さない', () => {
    const uart = new Uart({ rxCapacity: 3 });
    const changes = listen(uart);

    uart.receive([0x11, 0x22]);

    // 後から起きた読み出しを戻さず、先の受信を戻そうとする
    expect(uart.read(PORT_UART_DATA)).toBe(0x11);

    const before = snapshot(uart);

    expect(() => changes[0]!.undo()).toThrow();
    expect(snapshot(uart)).toEqual(before);
  });

  // M-1
  it('FIFO クリアの復元失敗時に途中まで書き戻さない', () => {
    const uart = new Uart({ rxCapacity: 3 });

    uart.receive([0x11, 0x22]);

    const changes = listen(uart);

    uart.write(PORT_UART_STATUS, UART_CONTROL_CLEAR_RX);
    uart.receive([0xAA, 0xBB]);

    const before = snapshot(uart);

    expect(() => changes[0]!.undo()).toThrow();
    expect(snapshot(uart)).toEqual(before);
  });

  // m-1
  it('全量破棄された入力の二重 undo で破棄数を負にしない', () => {
    const uart = new Uart({ rxCapacity: 1 });

    uart.receive(0x41);

    const changes = listen(uart);

    expect(uart.receive(0x42)).toBe(0);

    changes[0]!.undo();

    expect(uart.getState().rxDroppedCount).toBe(0);

    const before = snapshot(uart);

    expect(() => changes[0]!.undo()).toThrow();
    expect(snapshot(uart)).toEqual(before);
  });

  // M-2
  it('Break フラグの変化を届ける時点でフラグが立っている', () => {
    const uart = new Uart();

    const observed: {
      breakDetected: boolean;
      received: number[];
    }[] = [];

    uart.changeListener = () => {
      observed.push({
        breakDetected: uart.getState().breakDetected,
        received: uart.peekReceived(),
      });
    };

    uart.sendBreak();

    expect(observed).toEqual([
      {
        breakDetected: true,
        received: [],
      },
      {
        breakDetected: true,
        received: [0x03],
      },
    ]);
  });
});
