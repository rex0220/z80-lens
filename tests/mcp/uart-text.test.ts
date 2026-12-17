// UART へ送る文字と、UART から出た文字（docs/architecture.md S2c2-5 (e)）。

import { describe, expect, it } from 'vitest';
import { Board } from '../../src/core';
import { utf8Length } from '../../src/mcp/text-size';
import { UartOutputCollector, checkUartRoom, uartBytesOf } from '../../src/mcp/uart-text';

describe('uartBytesOf', () => {
  it('sends each character 0x00-0x7F as one byte', () => {
    expect(uartBytesOf('A\r\n\u0000\u007F')).toEqual([0x41, 0x0D, 0x0A, 0x00, 0x7F]);
    expect(uartBytesOf('')).toEqual([]);
  });

  it('refuses the first character over 0x7F', () => {
    expect(uartBytesOf('ok\u0080ÿ')).toEqual({ kind: 'uart-input-not-ascii', index: 2 });
  });
});

describe('checkUartRoom', () => {
  it('compares with the free space of the receive FIFO', () => {
    const board = new Board();
    const { rxCapacity } = board.uart.getState();
    board.uart.receive([1, 2, 3]);
    expect(checkUartRoom(board, rxCapacity - 3)).toBeUndefined();
    expect(checkUartRoom(board, rxCapacity - 2)).toEqual({
      kind: 'uart-input-overflow',
      free: rxCapacity - 3,
      requested: rxCapacity - 2,
    });
  });
});

describe('UartOutputCollector', () => {
  it('keeps the first bytes up to the limit across several drains, and counts all of them', () => {
    const collector = new UartOutputCollector(5);
    collector.add([0x41, 0x42, 0x43]);
    collector.add([0x44, 0x45, 0x46, 0x47]);
    collector.add([0x48]);
    expect(collector.result()).toEqual({ text: 'ABCDE', byteCount: 8, truncated: true });
  });

  it('is not truncated at exactly the limit', () => {
    const collector = new UartOutputCollector(3);
    collector.add([0x00, 0x80, 0xFF]);
    collector.add([]);
    expect(collector.result()).toEqual({ text: '\u0000\u0080ÿ', byteCount: 3, truncated: false });
  });

  it('turns many bytes into text in parts', () => {
    const bytes = Array.from({ length: 70_000 }, (_, index) => index & 0xFF);
    const collector = new UartOutputCollector(70_000);
    collector.add(bytes);
    const { text } = collector.result();
    expect(text).toHaveLength(70_000);
    expect(Array.from(text, (character) => character.charCodeAt(0))).toEqual(bytes);
  });

  it('drains the transmit buffer of the board', () => {
    const board = new Board();
    board.uart.write(0x00, 0x48);
    board.uart.write(0x00, 0x69);
    const collector = new UartOutputCollector();
    collector.drain(board);
    expect(collector.result()).toEqual({ text: 'Hi', byteCount: 2, truncated: false });
    expect(board.uart.getState().txCount).toBe(0);
  });
});

describe('utf8Length', () => {
  it.each(['', 'abc', 'é', 'あ', '😀', '\uD800', 'a\uDC00b'])('matches TextEncoder for %j', (text) => {
    expect(utf8Length(text)).toBe(new TextEncoder().encode(text).length);
  });
});
