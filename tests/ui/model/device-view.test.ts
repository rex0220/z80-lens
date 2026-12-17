import { describe, expect, it } from 'vitest';
import { Board } from '../../../src/core';
import type { UartState } from '../../../src/core';
import { ja } from '../../../src/ui/i18n/ja';
import {
  SEGMENT_BITS,
  bitsOf,
  describeSegments,
  describeUartDrops,
  describeUartQueue,
  litSegments,
  readDevices,
} from '../../../src/ui/model/device-view';

const IDLE_UART: UartState = {
  rxCount: 0,
  rxCapacity: 4096,
  rxDroppedCount: 0,
  breakDetected: false,
  rxInterruptEnabled: false,
  txCount: 0,
  txDroppedCount: 0,
};

describe('readDevices', () => {
  it('リセット直後のボード', () => {
    expect(readDevices(new Board())).toEqual({
      leds: 0x00,
      dip: 0x00,
      sevenSegment: [0x00, 0x00, 0x00, 0x00],
      uart: IDLE_UART,
      keys: 0x00,
    });
  });

  it('デバイスの値を写し取る', () => {
    const board = new Board();
    board.io.write(0x10, 0xA5);
    board.dip.setValue(0x3C);
    board.io.write(0x12, 0x3F);
    board.io.write(0x15, 0x86);
    board.uart.receive([0x41, 0x42]);
    board.uart.sendBreak();
    board.io.write(0x00, 0x58);
    board.keys.setValue(0x91);
    expect(readDevices(board)).toEqual({
      leds: 0xA5,
      dip: 0x3C,
      sevenSegment: [0x3F, 0x00, 0x00, 0x86],
      uart: { ...IDLE_UART, rxCount: 3, breakDetected: true, txCount: 1 },
      keys: 0x91,
    });
  });

  it('写しは凍結してあり、ボードが変わっても変わらない', () => {
    const board = new Board();
    const snapshot = readDevices(board);
    board.io.write(0x10, 0xFF);
    board.io.write(0x12, 0xFF);
    board.uart.receive(0x41);
    expect(snapshot.leds).toBe(0x00);
    expect(snapshot.sevenSegment).toEqual([0x00, 0x00, 0x00, 0x00]);
    expect(snapshot.uart.rxCount).toBe(0);
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.sevenSegment)).toBe(true);
    expect(Object.isFrozen(snapshot.uart)).toBe(true);
  });

  describe('前の写しの使い回し', () => {
    it('何も変わっていなければ、前の写しそのものを返す', () => {
      const board = new Board();
      board.io.write(0x10, 0x01);
      board.io.write(0x13, 0x06);
      const previous = readDevices(board);
      expect(readDevices(board, previous)).toBe(previous);
    });

    it('LED だけが変われば、7 セグと UART は前のオブジェクトのまま', () => {
      const board = new Board();
      const previous = readDevices(board);
      board.io.write(0x10, 0x01);
      const next = readDevices(board, previous);
      expect(next).not.toBe(previous);
      expect(next.leds).toBe(0x01);
      expect(next.sevenSegment).toBe(previous.sevenSegment);
      expect(next.uart).toBe(previous.uart);
      expect(Object.isFrozen(next)).toBe(true);
    });

    it('DIP スイッチだけが変わったとき', () => {
      const board = new Board();
      const previous = readDevices(board);
      board.dip.toggle(3);
      const next = readDevices(board, previous);
      expect(next).not.toBe(previous);
      expect(next.dip).toBe(0x08);
      expect(next.sevenSegment).toBe(previous.sevenSegment);
      expect(next.uart).toBe(previous.uart);
    });

    it.each([0, 1, 2, 3])('7 セグの %i 桁目だけが変われば、7 セグだけが新しくなる', (digit) => {
      const board = new Board();
      const previous = readDevices(board);
      board.io.write(0x12 + digit, 0x7F);
      const next = readDevices(board, previous);
      expect(next.sevenSegment).not.toBe(previous.sevenSegment);
      expect(next.sevenSegment[digit]).toBe(0x7F);
      expect(Object.isFrozen(next.sevenSegment)).toBe(true);
      expect(next.uart).toBe(previous.uart);
    });

    it('UART の状態のどれが変わっても、UART だけが新しくなる', () => {
      const changes: readonly [string, (board: Board) => void][] = [
        ['rxCount', (board) => board.uart.receive(0x41)],
        ['breakDetected', (board) => board.io.write(0x01, 0x02)],
        ['rxInterruptEnabled', (board) => board.io.write(0x01, 0x04)],
        ['txCount', (board) => board.io.write(0x00, 0x41)],
      ];
      for (const [name, change] of changes) {
        const board = new Board();
        board.uart.sendBreak();
        const previous = readDevices(board);
        change(board);
        const next = readDevices(board, previous);
        expect(next.uart, name).not.toBe(previous.uart);
        expect(next.uart, name).toEqual(board.uart.getState());
        expect(Object.isFrozen(next.uart), name).toBe(true);
        expect(next.sevenSegment, name).toBe(previous.sevenSegment);
      }
    });

    it('UART が出力を捨てた数だけが変わったとき', () => {
      const board = new Board();
      // 送信バッファ（65,536 バイト）をいっぱいにする。
      for (let count = 0; count < 0x10000; count++) {
        board.io.write(0x00, 0x41);
      }
      const previous = readDevices(board);
      expect(previous.uart).toMatchObject({ txCount: 0x10000, txDroppedCount: 0 });
      board.io.write(0x00, 0x42);
      const next = readDevices(board, previous);
      expect(next.uart).not.toBe(previous.uart);
      expect(next.uart).toMatchObject({ txCount: 0x10000, txDroppedCount: 1 });
    });

    it('ボードが違って、受信バッファの容量や桁数だけが違うときも、別のものとして扱う', () => {
      // 実際のボードでは容量も桁数も変わらないので、必要な部分だけを持つ代わりのボードで確かめる。
      const fakeBoard = (rxCapacity: number, digits: readonly number[]): Board =>
        ({
          leds: { value: 0 },
          dip: { value: 0 },
          sevenSegment: { getState: () => ({ digits: [...digits] }) },
          uart: { getState: () => ({ ...IDLE_UART, rxCapacity }) },
          keys: { value: 0 },
        }) as unknown as Board;
      const previous = readDevices(fakeBoard(4096, [0, 0, 0, 0]));
      expect(readDevices(fakeBoard(4096, [0, 0, 0, 0]), previous)).toBe(previous);

      const otherCapacity = readDevices(fakeBoard(8192, [0, 0, 0, 0]), previous);
      expect(otherCapacity.uart).not.toBe(previous.uart);
      expect(otherCapacity.uart.rxCapacity).toBe(8192);
      expect(otherCapacity.sevenSegment).toBe(previous.sevenSegment);

      const fewerDigits = readDevices(fakeBoard(4096, [0, 0]), previous);
      expect(fewerDigits.sevenSegment).toEqual([0, 0]);
      expect(fewerDigits.uart).toBe(previous.uart);
      const moreDigits = readDevices(fakeBoard(4096, [0, 0]), readDevices(fakeBoard(4096, [0, 0, 0])));
      expect(moreDigits.sevenSegment).toEqual([0, 0]);
    });

    it('UART が捨てた数だけが変わったとき', () => {
      const board = new Board();
      board.uart.receive(new Array<number>(4096).fill(0x41));
      const previous = readDevices(board);
      board.uart.receive(0x42);
      const next = readDevices(board, previous);
      expect(next.uart).not.toBe(previous.uart);
      expect(next.uart.rxDroppedCount).toBe(1);
      expect(next.uart.rxCount).toBe(4096);
    });
  });
});

describe('bitsOf', () => {
  it('左が bit7、右が bit0 の順に並べる', () => {
    expect(bitsOf(0x00).map(({ bit }) => bit)).toEqual([7, 6, 5, 4, 3, 2, 1, 0]);
  });

  it.each([
    [0x00, '00000000'],
    [0xFF, '11111111'],
    [0x01, '00000001'],
    [0x80, '10000000'],
    [0xA5, '10100101'],
    [0x1A5, '10100101'],
  ])('0x%s は %s', (value, expected) => {
    expect(
      bitsOf(value)
        .map(({ on }) => (on ? '1' : '0'))
        .join(''),
    ).toBe(expected);
  });
});

describe('7 セグメント LED', () => {
  it('セグメントとビットの対応（bit0 = a … bit6 = g、bit7 = dp）', () => {
    expect(SEGMENT_BITS).toEqual([
      ['a', 0x01],
      ['b', 0x02],
      ['c', 0x04],
      ['d', 0x08],
      ['e', 0x10],
      ['f', 0x20],
      ['g', 0x40],
      ['dp', 0x80],
    ]);
  });

  it.each([
    [0x00, []],
    [0x01, ['a']],
    [0x06, ['b', 'c']],
    [0x40, ['g']],
    [0x80, ['dp']],
    [0xFF, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp']],
    [0x106, ['b', 'c']],
  ])('litSegments(0x%s) は %j', (value, expected) => {
    expect(litSegments(value)).toEqual(expected);
  });

  it('describeSegments: サンプルの表（0〜F）の形を、その文字として読む', () => {
    const table = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71];
    expect(table.map((value) => describeSegments(value, ja.devices)).join('')).toBe('0123456789AbCdEF');
  });

  it.each([
    [0x00, '消灯'],
    [0x40, '-'],
    [0x80, '.'],
    [0xBF, '0.'],
    [0x86, '1.'],
    [0xC0, '-.'],
    [0x01, 'セグメント a'],
    [0x49, 'セグメント a d g'],
    [0xC9, 'セグメント a d g dp'],
    [0x13F, '0'],
    [0x100, '消灯'],
  ])('describeSegments(0x%s) は %j', (value, expected) => {
    expect(describeSegments(value, ja.devices)).toBe(expected);
  });
});

describe('describeUartQueue', () => {
  it('たまっている量と容量', () => {
    expect(describeUartQueue(IDLE_UART, ja.devices)).toBe('0 / 4,096 バイト');
    expect(describeUartQueue({ ...IDLE_UART, rxCount: 1234 }, ja.devices)).toBe('1,234 / 4,096 バイト');
    expect(describeUartQueue({ ...IDLE_UART, rxCount: 3, rxCapacity: 16 }, ja.devices)).toBe('3 / 16 バイト');
  });
});

describe('describeUartDrops', () => {
  it('捨てていなければ undefined', () => {
    expect(describeUartDrops(IDLE_UART, ja.devices)).toBeUndefined();
    expect(describeUartDrops({ ...IDLE_UART, rxCount: 4096, breakDetected: true }, ja.devices)).toBeUndefined();
  });

  it('入力を捨てたとき', () => {
    expect(describeUartDrops({ ...IDLE_UART, rxDroppedCount: 1 }, ja.devices)).toBe(
      '受信バッファがいっぱいで、入力の 1 バイトを捨てました（プログラムが読み出すのを待ってから、入力してください）。',
    );
    expect(describeUartDrops({ ...IDLE_UART, rxDroppedCount: 1234 }, ja.devices)).toContain('入力の 1,234 バイトを');
  });

  it('出力を捨てたとき', () => {
    expect(describeUartDrops({ ...IDLE_UART, txDroppedCount: 2500 }, ja.devices)).toBe(
      '出力が多すぎて、2,500 バイトを表示できませんでした。',
    );
    expect(describeUartDrops({ ...IDLE_UART, txDroppedCount: 1 }, ja.devices)).toBe(
      '出力が多すぎて、1 バイトを表示できませんでした。',
    );
  });

  it('両方のとき', () => {
    const message = describeUartDrops({ ...IDLE_UART, rxDroppedCount: 3, txDroppedCount: 5 }, ja.devices);
    // 2 つの文を、間に何も入れずにつなぐ。
    expect(message).toBe(
      '受信バッファがいっぱいで、入力の 3 バイトを捨てました（プログラムが読み出すのを待ってから、入力してください）。' +
        '出力が多すぎて、5 バイトを表示できませんでした。',
    );
  });
});
