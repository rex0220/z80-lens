// UART へ送る文字と、UART から出た文字（docs/architecture.md S2c2-5 (e)）。

import type { Board } from '../core';
import type { ToolError } from './errors';
import { MAX_UART_OUTPUT_BYTES } from './limits';

/** 送る文字の最大の値（ASCII）。 */
const MAX_UART_INPUT_CODE = 0x7F;

/**
 * 送る文字を、1 文字 1 バイトの並びにする（改行も替えない）。
 *
 * @returns バイトの並び。0x7F を越える文字があれば、最初のものの位置（UTF-16）を持つ誤り。
 */
export function uartBytesOf(text: string): number[] | ToolError {
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code > MAX_UART_INPUT_CODE) {
      return { kind: 'uart-input-not-ascii', index };
    }
    bytes.push(code);
  }
  return bytes;
}

/**
 * 受信の FIFO の空きに、`requested` バイトが入るか。
 *
 * @returns 入らなければ誤り。入れば undefined。
 */
export function checkUartRoom(board: Board, requested: number): ToolError | undefined {
  const { rxCount, rxCapacity } = board.uart.getState();
  const free = rxCapacity - rxCount;
  return requested > free ? { kind: 'uart-input-overflow', free, requested } : undefined;
}

/** UART の出力の、ツールの結果の形。 */
export type UartOutputJson = {
  /** 出たバイトを 1 バイト 1 文字（U+0000〜U+00FF）にしたもの。初めの 64 KiB まで。 */
  readonly text: string;
  /** その呼び出しの中で出たバイトの数（切った分も数える）。 */
  readonly byteCount: number;
  /** 64 KiB を越えた分を切ったか。 */
  readonly truncated: boolean;
};

/** 一度に文字へ直すバイトの数（`String.fromCharCode` に渡す引数の数を抑える）。 */
const DECODE_CHUNK = 8_192;

/** ツールの呼び出しの中で、UART から出たバイトを集める。初めの 64 KiB だけを文字にする。 */
export class UartOutputCollector {
  private readonly parts: string[] = [];
  private kept = 0;
  private total = 0;

  constructor(private readonly limit = MAX_UART_OUTPUT_BYTES) {}

  /** 送信のバッファを引き取って足す。 */
  drain(board: Board): void {
    this.add(board.uart.takeOutput());
  }

  add(bytes: readonly number[]): void {
    this.total += bytes.length;
    const room = Math.min(this.limit - this.kept, bytes.length);
    for (let offset = 0; offset < room; offset += DECODE_CHUNK) {
      const end = Math.min(room, offset + DECODE_CHUNK);
      this.parts.push(String.fromCharCode(...bytes.slice(offset, end)));
    }
    this.kept += room;
  }

  result(): UartOutputJson {
    return { text: this.parts.join(''), byteCount: this.total, truncated: this.total > this.kept };
  }
}
