// デバイスの状態の変化（DeviceChange）: 戻す・やり直すで、状態がちょうど元に戻ること。
import { describe, expect, it } from 'vitest';
import {
  DipSwitch,
  LedArray,
  PortIOBus,
  SevenSegmentDisplay,
  UART_BREAK_CHARACTER,
  UART_CONTROL_CLEAR_BREAK,
  UART_CONTROL_CLEAR_RX,
  UART_CONTROL_RX_INTERRUPT_ENABLE,
  Uart,
} from '../../../src/core';
import type { Device, DeviceChange } from '../../../src/core';

const DATA = 0x00;
const STATUS = 0x01;

/** デバイスが届けた変化を、届いた順に集める。 */
function collect(device: Device<unknown>): DeviceChange[] {
  const changes: DeviceChange[] = [];
  device.changeListener = (change) => {
    changes.push(change);
  };
  return changes;
}

/** 変化を新しい順に並べた写し（戻すときの順）。 */
function newestFirst(changes: readonly DeviceChange[]): DeviceChange[] {
  return [...changes].reverse();
}

/** UART の、巻き戻しの対象になる状態のすべて（送信側を除く）。 */
function uartState(uart: Uart) {
  const { rxCount, rxDroppedCount, breakDetected, rxInterruptEnabled } = uart.getState();
  return { received: uart.peekReceived(), rxCount, rxDroppedCount, breakDetected, rxInterruptEnabled };
}

/**
 * 操作を 1 つ行い、変化が 1 つ届くこと、戻すと前の状態、やり直すと後の状態になること、
 * それを繰り返しても変わらないこと、戻す・やり直すが新しい変化を届けないことを確かめる。
 */
function expectReversible<State>(
  device: Device<unknown>,
  read: () => State,
  operate: () => void,
): { before: State; after: State } {
  const changes = collect(device);
  const before = read();
  operate();
  const after = read();

  expect(changes).toHaveLength(1);
  const [change] = changes;
  for (let round = 0; round < 3; round++) {
    change?.undo();
    expect(read()).toEqual(before);
    change?.redo();
    expect(read()).toEqual(after);
  }
  expect(changes).toHaveLength(1);
  return { before, after };
}

describe('LedArray の変化', () => {
  it('値が変わる書き込みを届け、戻す・やり直すができる', () => {
    const leds = new LedArray();
    leds.write(0x10, 0x0F);
    const { before, after } = expectReversible(
      leds,
      () => leds.getState(),
      () => leds.write(0x10, 0xA5),
    );
    expect(before).toEqual({ value: 0x0F });
    expect(after).toEqual({ value: 0xA5 });
  });

  it('同じ値の書き込みは届けない', () => {
    const leds = new LedArray();
    leds.write(0x10, 0x55);
    const changes = collect(leds);
    leds.write(0x10, 0x55);
    leds.write(0x10, 0x155);
    expect(changes).toEqual([]);
    expect(leds.value).toBe(0x55);
  });

  it('マスクした後の値で比べ、戻す・やり直すもマスクした後の値になる', () => {
    const leds = new LedArray();
    const changes = collect(leds);
    leds.write(0x10, 0x1FF);
    expect(changes).toHaveLength(1);
    changes[0]?.undo();
    expect(leds.value).toBe(0x00);
    changes[0]?.redo();
    expect(leds.value).toBe(0xFF);
  });

  it('続けて書いた変化を新しい順に戻すと、1 つずつ前の値になる', () => {
    const leds = new LedArray();
    const changes = collect(leds);
    leds.write(0x10, 0x01);
    leds.write(0x10, 0x02);
    leds.write(0x10, 0x03);
    expect(changes).toHaveLength(3);

    changes[2]?.undo();
    expect(leds.value).toBe(0x02);
    changes[1]?.undo();
    expect(leds.value).toBe(0x01);
    changes[0]?.undo();
    expect(leds.value).toBe(0x00);
    changes[0]?.redo();
    changes[1]?.redo();
    expect(leds.value).toBe(0x02);
  });

  it('reset は届けない', () => {
    const leds = new LedArray();
    leds.write(0x10, 0xFF);
    const changes = collect(leds);
    leds.reset();
    expect(changes).toEqual([]);
    expect(leds.value).toBe(0x00);
  });

  it('届け先が無ければ、今までどおり値を保持するだけ', () => {
    const leds = new LedArray();
    expect(leds.changeListener).toBeUndefined();
    leds.write(0x10, 0x3C);
    expect(leds.value).toBe(0x3C);
  });

  it('届け先を外した後は届けない', () => {
    const leds = new LedArray();
    const changes = collect(leds);
    leds.write(0x10, 0x01);
    leds.changeListener = undefined;
    leds.write(0x10, 0x02);
    expect(changes).toHaveLength(1);
    expect(leds.value).toBe(0x02);
  });
});

describe('SevenSegmentDisplay の変化', () => {
  it('書いた桁だけを戻す・やり直す', () => {
    const display = new SevenSegmentDisplay();
    display.write(0x12, 0x11);
    display.write(0x13, 0x22);
    display.write(0x14, 0x33);
    display.write(0x15, 0x44);
    const { before, after } = expectReversible(
      display,
      () => display.getState(),
      () => display.write(0x14, 0x7F),
    );
    expect(before).toEqual({ digits: [0x11, 0x22, 0x33, 0x44] });
    expect(after).toEqual({ digits: [0x11, 0x22, 0x7F, 0x44] });
  });

  it.each([0x12, 0x13, 0x14, 0x15])('ポート 0x%s の桁の変化を届ける', (port) => {
    const display = new SevenSegmentDisplay();
    const changes = collect(display);
    display.write(port, 0x5B);
    expect(changes).toHaveLength(1);
    changes[0]?.undo();
    expect(display.getState()).toEqual({ digits: [0, 0, 0, 0] });
    changes[0]?.redo();
    expect(display.digitAt(port - 0x12)).toBe(0x5B);
  });

  it('同じ値の書き込みと、桁の無いポートへの書き込みは届けない', () => {
    const display = new SevenSegmentDisplay();
    display.write(0x12, 0x3F);
    const changes = collect(display);
    display.write(0x12, 0x3F);
    display.write(0x11, 0xFF);
    display.write(0x16, 0xFF);
    expect(changes).toEqual([]);
    expect(display.getState()).toEqual({ digits: [0x3F, 0, 0, 0] });
  });

  it('別の桁への変化を、新しい順に戻せる', () => {
    const display = new SevenSegmentDisplay();
    const changes = collect(display);
    display.write(0x12, 0x01);
    display.write(0x15, 0x02);
    display.write(0x12, 0x03);
    for (const change of newestFirst(changes)) {
      change.undo();
    }
    expect(display.getState()).toEqual({ digits: [0, 0, 0, 0] });
    for (const change of changes) {
      change.redo();
    }
    expect(display.getState()).toEqual({ digits: [0x03, 0, 0, 0x02] });
  });

  it('reset は届けない', () => {
    const display = new SevenSegmentDisplay();
    display.write(0x12, 0xFF);
    const changes = collect(display);
    display.reset();
    expect(changes).toEqual([]);
  });
});

describe('DipSwitch の変化', () => {
  it('toggle を届け、戻す・やり直すができる', () => {
    const dip = new DipSwitch({ initialValue: 0x81 });
    const { before, after } = expectReversible(
      dip,
      () => dip.getState(),
      () => dip.toggle(3),
    );
    expect(before).toEqual({ value: 0x81 });
    expect(after).toEqual({ value: 0x89 });
  });

  it('ON のスイッチを OFF にする toggle も戻せる', () => {
    const dip = new DipSwitch({ initialValue: 0xFF });
    const { after } = expectReversible(
      dip,
      () => dip.value,
      () => dip.toggle(7),
    );
    expect(after).toBe(0x7F);
  });

  it('setValue を届け、戻す・やり直すができる', () => {
    const dip = new DipSwitch({ initialValue: 0x0F });
    const { before, after } = expectReversible(
      dip,
      () => dip.value,
      () => dip.setValue(0xF0),
    );
    expect(before).toBe(0x0F);
    expect(after).toBe(0xF0);
  });

  it('同じ値の setValue、例外になる操作、CPU の読み出し、reset は届けない', () => {
    const dip = new DipSwitch({ initialValue: 0x22 });
    const changes = collect(dip);
    dip.setValue(0x22);
    expect(() => dip.setValue(0x100)).toThrow(RangeError);
    expect(() => dip.toggle(8)).toThrow(RangeError);
    expect(dip.read()).toBe(0x22);
    dip.setValue(0x33);
    expect(changes).toHaveLength(1);
    dip.reset();
    expect(changes).toHaveLength(1);
    expect(dip.value).toBe(0x22);
  });

  it('同じスイッチを 2 回切り替えた変化を、新しい順に戻せる', () => {
    const dip = new DipSwitch();
    const changes = collect(dip);
    dip.toggle(0);
    dip.toggle(0);
    dip.toggle(5);
    expect(dip.value).toBe(0x20);
    changes[2]?.undo();
    expect(dip.value).toBe(0x00);
    changes[1]?.undo();
    expect(dip.value).toBe(0x01);
    changes[0]?.undo();
    expect(dip.value).toBe(0x00);
  });
});

describe('Uart の変化: CPU がデータを読む', () => {
  it('読んだバイトを先頭へ戻す・また取り出す', () => {
    const uart = new Uart();
    uart.receive([0x41, 0x42, 0x43]);
    let value = -1;
    const { before, after } = expectReversible(
      uart,
      () => uartState(uart),
      () => {
        value = uart.read(DATA);
      },
    );
    expect(value).toBe(0x41);
    expect(before.received).toEqual([0x41, 0x42, 0x43]);
    expect(after.received).toEqual([0x42, 0x43]);
  });

  it('最後の 1 バイトを読んだ変化も戻せる（空 ↔ 1 バイト）', () => {
    const uart = new Uart();
    uart.receive(0x5A);
    const { before, after } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.read(DATA),
    );
    expect(before.rxCount).toBe(1);
    expect(after.rxCount).toBe(0);
  });

  it('満杯の FIFO から読んだ変化を戻すと、また満杯になる', () => {
    const uart = new Uart({ rxCapacity: 3 });
    uart.receive([1, 2, 3]);
    const { before } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.read(DATA),
    );
    expect(before.received).toEqual([1, 2, 3]);
  });

  it('空の FIFO の読み出しと、ステータスの読み出しは届けない', () => {
    const uart = new Uart();
    const changes = collect(uart);
    expect(uart.read(DATA)).toBe(0x00);
    expect(uart.read(STATUS)).toBe(0x02);
    uart.receive(0x41);
    changes.length = 0;
    uart.read(STATUS);
    uart.read(0x7F);
    expect(changes).toEqual([]);
  });

  it('続けて読んだ変化を新しい順に戻すと、元の並びになる', () => {
    const uart = new Uart();
    uart.receive([0x10, 0x20, 0x30]);
    const changes = collect(uart);
    uart.read(DATA);
    uart.read(DATA);
    uart.read(DATA);
    for (const change of newestFirst(changes)) {
      change.undo();
    }
    expect(uart.peekReceived()).toEqual([0x10, 0x20, 0x30]);
    changes[0]?.redo();
    changes[1]?.redo();
    expect(uart.peekReceived()).toEqual([0x30]);
  });
});

describe('Uart の変化: CPU が制御を書く', () => {
  it('受信 FIFO を消す書き込みを戻すと、中身が同じ並びで戻る', () => {
    const uart = new Uart();
    uart.receive([0x41, 0x42, 0x43]);
    const { before, after } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.write(STATUS, UART_CONTROL_CLEAR_RX),
    );
    expect(before.received).toEqual([0x41, 0x42, 0x43]);
    expect(after.received).toEqual([]);
  });

  it('満杯の FIFO を消す書き込みも戻せる', () => {
    const uart = new Uart({ rxCapacity: 4 });
    uart.receive([1, 2, 3, 4]);
    uart.read(DATA);
    uart.receive(5);
    const { before } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.write(STATUS, UART_CONTROL_CLEAR_RX),
    );
    expect(before.received).toEqual([2, 3, 4, 5]);
  });

  it('Break を消す書き込みを戻す・やり直す', () => {
    const uart = new Uart();
    uart.sendBreak();
    const { before, after } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.write(STATUS, UART_CONTROL_CLEAR_BREAK),
    );
    expect(before.breakDetected).toBe(true);
    expect(after.breakDetected).toBe(false);
    expect(after.received).toEqual([UART_BREAK_CHARACTER]);
  });

  it('割り込みの許可を立てる書き込みと、下ろす書き込みを戻す・やり直す', () => {
    const uart = new Uart();
    const enabled = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE),
    );
    expect(enabled.before.rxInterruptEnabled).toBe(false);
    expect(enabled.after.rxInterruptEnabled).toBe(true);

    const disabled = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.write(STATUS, 0x00),
    );
    expect(disabled.before.rxInterruptEnabled).toBe(true);
    expect(disabled.after.rxInterruptEnabled).toBe(false);
  });

  it('3 つのビットを同時に書いた変化を、1 つの変化として戻す・やり直す', () => {
    const uart = new Uart();
    uart.receive([0x31, 0x32]);
    uart.sendBreak();
    const { before, after } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.write(STATUS, 0x07),
    );
    expect(before).toMatchObject({
      received: [0x31, 0x32, UART_BREAK_CHARACTER],
      breakDetected: true,
      rxInterruptEnabled: false,
    });
    expect(after).toMatchObject({ received: [], breakDetected: false, rxInterruptEnabled: true });
  });

  it('何も変わらない書き込みは届けない', () => {
    const uart = new Uart();
    const changes = collect(uart);
    uart.write(STATUS, 0x00);
    uart.write(STATUS, UART_CONTROL_CLEAR_RX);
    uart.write(STATUS, UART_CONTROL_CLEAR_BREAK);
    uart.write(STATUS, 0xF8);
    expect(changes).toEqual([]);

    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    changes.length = 0;
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    uart.write(STATUS, 0x07);
    expect(changes).toEqual([]);
  });

  it('届け先が無くても、FIFO は今までどおり消える', () => {
    const uart = new Uart();
    uart.receive([1, 2, 3]);
    uart.write(STATUS, UART_CONTROL_CLEAR_RX);
    expect(uart.peekReceived()).toEqual([]);
  });
});

describe('Uart の変化: 人が文字を送る', () => {
  it('入ったバイトを末尾から除く・入れ直す', () => {
    const uart = new Uart();
    uart.receive([0x41]);
    const { before, after } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.receive([0x42, 0x43]),
    );
    expect(before.received).toEqual([0x41]);
    expect(after.received).toEqual([0x41, 0x42, 0x43]);
  });

  it('1 バイトの送信（数値の指定）も戻せる', () => {
    const uart = new Uart();
    const { after } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.receive(0x7E),
    );
    expect(after.received).toEqual([0x7E]);
  });

  it('途中であふれた送信は、入った分だけを除き、捨てた数も戻す', () => {
    const uart = new Uart({ rxCapacity: 4 });
    uart.receive([1, 2]);
    const { before, after } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.receive([3, 4, 5, 6, 7]),
    );
    expect(before).toMatchObject({ received: [1, 2], rxDroppedCount: 0 });
    expect(after).toMatchObject({ received: [1, 2, 3, 4], rxDroppedCount: 3 });
  });

  it('満杯で 1 バイトも入らなかった送信も、捨てた数の変化として届ける', () => {
    const uart = new Uart({ rxCapacity: 2 });
    uart.receive([1, 2, 3]);
    const { before, after } = expectReversible(
      uart,
      () => uartState(uart),
      () => uart.receive([4, 5]),
    );
    expect(before).toMatchObject({ received: [1, 2], rxDroppedCount: 1 });
    expect(after).toMatchObject({ received: [1, 2], rxDroppedCount: 3 });
  });

  it('空の送信と、例外になる送信は届けない', () => {
    const uart = new Uart();
    const changes = collect(uart);
    uart.receive([]);
    expect(() => uart.receive([0x41, 0x100])).toThrow(RangeError);
    expect(changes).toEqual([]);
    expect(uart.peekReceived()).toEqual([]);
  });

  it('やり直しは、渡した配列を後から書き換えても、送ったときのバイトを入れる', () => {
    const uart = new Uart();
    const changes = collect(uart);
    const data = [0x41, 0x42];
    uart.receive(data);
    data[0] = 0x99;
    data[1] = 0x98;
    changes[0]?.undo();
    changes[0]?.redo();
    expect(uart.peekReceived()).toEqual([0x41, 0x42]);
  });
});

describe('Uart の変化: Break', () => {
  it('Break フラグと 0x03 を、2 つの変化として届ける', () => {
    const uart = new Uart();
    uart.receive(0x41);
    const changes = collect(uart);
    const before = uartState(uart);
    uart.sendBreak();
    const after = uartState(uart);

    expect(changes).toHaveLength(2);
    expect(after).toMatchObject({ received: [0x41, UART_BREAK_CHARACTER], breakDetected: true });

    for (let round = 0; round < 2; round++) {
      changes[1]?.undo();
      changes[0]?.undo();
      expect(uartState(uart)).toEqual(before);
      changes[0]?.redo();
      changes[1]?.redo();
      expect(uartState(uart)).toEqual(after);
    }
  });

  it('すでに Break が立っているときは、0x03 の分だけを届け、戻してもフラグは立ったまま', () => {
    const uart = new Uart();
    uart.sendBreak();
    const changes = collect(uart);
    uart.sendBreak();
    expect(changes).toHaveLength(1);
    changes[0]?.undo();
    expect(uartState(uart)).toMatchObject({
      received: [UART_BREAK_CHARACTER],
      breakDetected: true,
    });
  });

  it('満杯で 0x03 が入らなくても、フラグと捨てた数を戻せる', () => {
    const uart = new Uart({ rxCapacity: 1 });
    uart.receive(0x41);
    const changes = collect(uart);
    const before = uartState(uart);
    uart.sendBreak();
    expect(uartState(uart)).toMatchObject({
      received: [0x41],
      breakDetected: true,
      rxDroppedCount: 1,
    });
    for (const change of newestFirst(changes)) {
      change.undo();
    }
    expect(uartState(uart)).toEqual(before);
  });
});

describe('Uart の変化: 送信側は対象にしない', () => {
  it('CPU がデータを書いても届けない', () => {
    const uart = new Uart();
    const changes = collect(uart);
    uart.write(DATA, 0x48);
    uart.write(DATA, 0x49);
    expect(changes).toEqual([]);
    expect(uart.takeOutput()).toEqual([0x48, 0x49]);
  });

  it('出力の引き取りと reset は届けない', () => {
    const uart = new Uart();
    uart.receive(0x41);
    uart.write(DATA, 0x48);
    const changes = collect(uart);
    uart.takeOutput();
    uart.reset();
    expect(changes).toEqual([]);
  });

  it('受信側の変化を戻しても、送信バッファの中身は変わらない', () => {
    const uart = new Uart();
    uart.receive([0x41, 0x42]);
    const changes = collect(uart);
    uart.read(DATA);
    uart.write(DATA, 0x58);
    uart.write(STATUS, UART_CONTROL_CLEAR_RX);
    for (const change of newestFirst(changes)) {
      change.undo();
    }
    expect(uart.peekReceived()).toEqual([0x41, 0x42]);
    expect(uart.getState().txCount).toBe(1);
    expect(uart.takeOutput()).toEqual([0x58]);
  });
});

describe('Uart の変化: 順序を守らない使い方', () => {
  it('読み出しを戻す前に FIFO が満杯になっていたら、例外にする', () => {
    const uart = new Uart({ rxCapacity: 1 });
    uart.receive(0x41);
    const changes = collect(uart);
    uart.read(DATA);
    uart.changeListener = undefined;
    uart.receive(0x42);
    expect(() => changes[0]?.undo()).toThrow('applied out of order');
    expect(uart.peekReceived()).toEqual([0x42]);
  });

  it('同じ読み出しを 2 度やり直すと、取り出すものが無くなって例外にする', () => {
    const uart = new Uart();
    uart.receive(0x41);
    const changes = collect(uart);
    uart.read(DATA);
    expect(() => changes[0]?.redo()).toThrow('applied out of order');
  });

  it('送信を 2 度戻すと、除くものが無くなって例外にする', () => {
    const uart = new Uart();
    const changes = collect(uart);
    uart.receive(0x41);
    changes[0]?.undo();
    expect(() => changes[0]?.undo()).toThrow('applied out of order');
  });

  it('満杯の FIFO へ送信をやり直すと、例外にする', () => {
    const uart = new Uart({ rxCapacity: 1 });
    const changes = collect(uart);
    uart.receive(0x41);
    expect(() => changes[0]?.redo()).toThrow('applied out of order');
  });

  it('FIFO を消した書き込みを 2 度戻すと、入りきらなくなって例外にする', () => {
    const uart = new Uart({ rxCapacity: 2 });
    uart.receive([1, 2]);
    const changes = collect(uart);
    uart.write(STATUS, UART_CONTROL_CLEAR_RX);
    changes[0]?.undo();
    expect(() => changes[0]?.undo()).toThrow('applied out of order');
  });

  // Codex レビュー（Phase 3）ユニット 1 の M-1 / m-1: 当てられない変化は、途中まで当てずに止める。
  // 当てられるぎりぎりの場合（ちょうど入る・ちょうど足りる）は、当てる。
  describe('複数バイトの変化は、全部を当てられるときだけ当てる', () => {
    it('受信のやり直し: 空きがちょうど足りれば入れ、1 つ足りなければ 1 バイトも入れない', () => {
      const uart = new Uart({ rxCapacity: 3 });
      const changes = collect(uart);
      uart.receive([0x01, 0x02]);
      changes[0]?.undo();
      uart.changeListener = undefined;

      uart.receive(0x09);
      changes[0]?.redo();
      expect(uart.peekReceived()).toEqual([0x09, 0x01, 0x02]);

      changes[0]?.undo();
      uart.receive(0x08);
      const before = uartState(uart);
      expect(() => changes[0]?.redo()).toThrow('applied out of order');
      expect(uartState(uart)).toEqual(before);
      expect(before.received).toEqual([0x09, 0x08]);
    });

    it('受信を戻す: ちょうどその数が入っていれば除き、1 つ足りなければ 1 バイトも除かない', () => {
      const uart = new Uart({ rxCapacity: 4 });
      const changes = collect(uart);
      uart.receive([0x11, 0x22, 0x33]);
      uart.changeListener = undefined;

      uart.read(DATA);
      const before = uartState(uart);
      expect(() => changes[0]?.undo()).toThrow('applied out of order');
      expect(uartState(uart)).toEqual(before);
      expect(before.received).toEqual([0x22, 0x33]);

      uart.receive(0x44);
      changes[0]?.undo();
      expect(uart.peekReceived()).toEqual([]);
    });

    it('一部だけ入った受信を戻す: 捨てた数がちょうど残っていれば戻し、足りなければ何も変えない', () => {
      const uart = new Uart({ rxCapacity: 2 });
      const changes = collect(uart);
      expect(uart.receive([0x01, 0x02, 0x03, 0x04])).toBe(2);
      expect(uartState(uart)).toMatchObject({ received: [0x01, 0x02], rxDroppedCount: 2 });

      changes[0]?.undo();
      expect(uartState(uart)).toMatchObject({ received: [], rxDroppedCount: 0 });

      // FIFO にはその数が入っているが、捨てた数が足りない（1 < 2）。
      uart.changeListener = undefined;
      uart.receive([0x0A, 0x0B, 0x0C]);
      const before = uartState(uart);
      expect(before).toMatchObject({ received: [0x0A, 0x0B], rxDroppedCount: 1 });
      expect(() => changes[0]?.undo()).toThrow('applied out of order');
      expect(uartState(uart)).toEqual(before);
    });

    it('一部だけ入った受信をやり直すと、入った分だけが戻り、捨てた数も戻る', () => {
      const uart = new Uart({ rxCapacity: 3 });
      uart.receive(0x7F);
      const changes = collect(uart);
      expect(uart.receive([0x01, 0x02, 0x03, 0x04, 0x05])).toBe(2);
      const after = uartState(uart);
      expect(after).toMatchObject({ received: [0x7F, 0x01, 0x02], rxDroppedCount: 3 });

      changes[0]?.undo();
      expect(uartState(uart)).toMatchObject({ received: [0x7F], rxDroppedCount: 0 });
      changes[0]?.redo();
      expect(uartState(uart)).toEqual(after);
    });

    it('FIFO を消した書き込みを戻せないとき、Break フラグと割り込みの許可も変えない', () => {
      const uart = new Uart({ rxCapacity: 4 });
      uart.receive([0x11, 0x22]);
      uart.sendBreak();
      uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
      const changes = collect(uart);
      // FIFO を消し、Break を消し、割り込みの許可を解除する。
      uart.write(STATUS, UART_CONTROL_CLEAR_RX | UART_CONTROL_CLEAR_BREAK);
      uart.changeListener = undefined;
      uart.receive(0xAA);

      const before = uartState(uart);
      expect(before).toMatchObject({ received: [0xAA], breakDetected: false, rxInterruptEnabled: false });
      expect(() => changes[0]?.undo()).toThrow('applied out of order');
      expect(uartState(uart)).toEqual(before);
    });

    it('FIFO を消さない制御の書き込みは、FIFO に何が入っていても戻せる', () => {
      const uart = new Uart();
      uart.sendBreak();
      const changes = collect(uart);
      uart.write(STATUS, UART_CONTROL_CLEAR_BREAK);
      uart.changeListener = undefined;
      uart.receive(0x41);

      changes[0]?.undo();
      expect(uartState(uart)).toMatchObject({ received: [0x03, 0x41], breakDetected: true });
    });
  });

  // Codex レビュー（Phase 3）ユニット 1 の M-2: 変化を届けるのは、状態を変えた後。
  it('Break は、フラグを立ててから変化を届ける（すでに立っていれば、フラグの変化は届けない）', () => {
    const uart = new Uart();
    const seen: boolean[] = [];
    uart.changeListener = () => {
      seen.push(uart.getState().breakDetected);
    };
    uart.sendBreak();
    expect(seen).toEqual([true, true]); // フラグの変化、0x03 の受信

    uart.sendBreak();
    expect(seen).toEqual([true, true, true]); // 0x03 の受信だけ
  });
});

describe('Uart.peekReceived', () => {
  it('受信 FIFO の中身を古い順に返し、状態を変えない', () => {
    const uart = new Uart();
    uart.receive([0x41, 0x42, 0x43]);
    uart.read(DATA);
    const before = uart.getState();
    expect(uart.peekReceived()).toEqual([0x42, 0x43]);
    expect(uart.peekReceived()).toEqual([0x42, 0x43]);
    expect(uart.getState()).toEqual(before);
  });

  it('返した配列を書き換えても、FIFO には影響しない', () => {
    const uart = new Uart();
    uart.receive([0x41]);
    const copy = uart.peekReceived();
    copy[0] = 0xFF;
    copy.push(0x99);
    expect(uart.peekReceived()).toEqual([0x41]);
    expect(uart.read(DATA)).toBe(0x41);
  });

  it('空なら空の配列', () => {
    expect(new Uart().peekReceived()).toEqual([]);
  });
});

describe('Uart の変化: でたらめな操作の列を、丸ごと戻してやり直す', () => {
  it('固定の種の疑似乱数で、どの時点の状態にも戻れる', () => {
    let seed = 0x2026_1214;
    const random = (limit: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor((seed / 0x100000000) * limit);
    };

    for (const rxCapacity of [1, 3, 16]) {
      const uart = new Uart({ rxCapacity });
      const changes = collect(uart);
      /** states[n] は、変化を n 個当てた時点の状態。 */
      const states = [uartState(uart)];

      for (let step = 0; step < 600; step++) {
        const countBefore = changes.length;
        switch (random(6)) {
          case 0:
          case 1:
            uart.receive(Array.from({ length: random(5) }, () => random(256)));
            break;
          case 2:
          case 3:
            uart.read(DATA);
            break;
          case 4:
            uart.write(random(2) === 0 ? DATA : STATUS, random(8));
            break;
          default:
            uart.sendBreak();
        }
        // sendBreak は 2 つ届けることがある。あいだの状態は、1 つ目だけを当てた状態
        for (let index = countBefore; index < changes.length; index++) {
          states.push(uartState(uart));
        }
        if (changes.length - countBefore === 2) {
          changes[changes.length - 1]?.undo();
          states[states.length - 2] = uartState(uart);
          changes[changes.length - 1]?.redo();
        }
      }
      expect(changes.length).toBeGreaterThan(300);
      const count = changes.length;

      for (let index = count - 1; index >= 0; index--) {
        changes[index]?.undo();
        expect(uartState(uart), `undo ${index}`).toEqual(states[index]);
      }
      for (let index = 0; index < count; index++) {
        changes[index]?.redo();
        expect(uartState(uart), `redo ${index}`).toEqual(states[index + 1]);
      }
      expect(changes).toHaveLength(count);
    }
  });
});

describe('デバイスの変化: I/O バスを通した読み書き', () => {
  it('バスにつないだデバイスへの OUT / IN が、それぞれのデバイスの変化になる', () => {
    const io = new PortIOBus();
    const uart = new Uart();
    const leds = new LedArray();
    const dip = new DipSwitch();
    const display = new SevenSegmentDisplay();
    const changes: DeviceChange[] = [];
    for (const device of [uart, leds, dip, display]) {
      io.attach(device.ports, device);
      device.changeListener = (change) => changes.push(change);
    }
    uart.receive(0x41);
    changes.length = 0;

    io.write(0x10, 0x81);
    io.write(0x13, 0x06);
    expect(io.read(0x00)).toBe(0x41);
    io.read(0x11);
    io.write(0x00, 0x21);
    io.write(0x11, 0xFF);
    expect(changes).toHaveLength(3);

    for (const change of newestFirst(changes)) {
      change.undo();
    }
    expect(leds.value).toBe(0x00);
    expect(display.getState().digits).toEqual([0, 0, 0, 0]);
    expect(uart.peekReceived()).toEqual([0x41]);
  });
});
