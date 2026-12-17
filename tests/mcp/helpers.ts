// MCP のツールのテストの手伝い（docs/architecture.md S2c2-9）。

import { expect } from 'vitest';
import { MEMORY_SIZE } from '../../src/core';
import type { ToolError, ToolOutcome } from '../../src/mcp/errors';
import { hexOf } from '../../src/mcp/json';
import { Session } from '../../src/mcp/session';
import { loadProgram } from '../../src/mcp/tools/load-program';

/** 成功の値を取り出す（誤りならテストを落とす）。 */
export function valueOf<T>(outcome: ToolOutcome<T>): T {
  if (!outcome.ok) {
    throw new Error(`Expected success, got ${JSON.stringify(outcome.error)}`);
  }
  return outcome.value;
}

/** 誤りを取り出す（成功ならテストを落とす）。 */
export function errorOf<T>(outcome: ToolOutcome<T>): ToolError {
  if (outcome.ok) {
    throw new Error(`Expected an error, got ${JSON.stringify(outcome.value)}`);
  }
  return outcome.error;
}

/** アセンブリのソースを載せたセッション。 */
export async function sessionWith(source: string): Promise<Session> {
  const session = new Session();
  valueOf(await loadProgram(session, { format: 'assembly', text: source }));
  return session;
}

/**
 * ボードの写し（誤りのときに、ボードが何も変わらないことを確かめる）。CPU・メモリのすべて・デバイス・
 * 受信の FIFO の中身・履歴の位置と長さ・累計・今の位置へ着いたステップ・載せたプログラム。
 */
export function snapshotOf(session: Session): string {
  const { board } = session;
  const memory = Array.from({ length: MEMORY_SIZE }, (_, address) => board.memory.peek(address));
  return JSON.stringify({
    cpu: board.cpu.getState(),
    memory: hexOf(memory),
    uart: board.uart.getState(),
    received: board.uart.peekReceived(),
    leds: board.leds.value,
    dip: board.dip.value,
    keys: board.keys.value,
    sevenSegment: board.sevenSegment.getState(),
    position: board.history.position,
    length: board.history.length,
    totals: [board.totalSteps, board.totalTStates],
    lastStep: board.lastStep ?? null,
    program: session.program ?? null,
  });
}

/** 誤りを返し、ボードが変わらないことを確かめる。 */
export async function expectRejected<T>(
  session: Session,
  call: () => Promise<ToolOutcome<T>>,
  expected: ToolError,
): Promise<void> {
  const before = snapshotOf(session);
  expect(errorOf(await call())).toEqual(expected);
  expect(snapshotOf(session)).toBe(before);
}

/** 文字を ASCII のバイト列に。 */
export function ascii(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

// ---------------------------------------------------------------------------
// テストで載せるプログラム
// ---------------------------------------------------------------------------

/** UART に "Hi\r\n" を送って HALT（割り込みは許可しない）。 */
export const HELLO = `
        ORG  0x0000
START:  LD   HL,MSG
LOOP:   LD   A,(HL)
        OR   A
        JR   Z,DONE
        OUT  (0x00),A
        INC  HL
        JR   LOOP
DONE:   HALT
MSG:    DB   "Hi",13,10,0
`;

/** A を数えて LED に出し続ける（止まらない）。1 周 3 命令。 */
export const COUNTER = `
        ORG  0x0000
START:  XOR  A
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
`;

/** UART に 'x' を送り続ける（止まらない）。1 周 2 命令（初めの 1 命令の後）。 */
export const FLOOD = `
        ORG  0x0000
START:  LD   A,0x78
LOOP:   OUT  (0x00),A
        JR   LOOP
`;

/** UART の受信を待って、受けた文字を送り返す（止まらない）。 */
export const ECHO = `
        ORG  0x0000
WAIT:   IN   A,(0x01)
        AND  0x01
        JR   Z,WAIT
        IN   A,(0x00)
        OUT  (0x00),A
        JR   WAIT
`;

/** DIP スイッチを LED に写し続ける（止まらない）。 */
export const DIP_TO_LED = `
        ORG  0x0000
LOOP:   IN   A,(0x11)
        OUT  (0x10),A
        JR   LOOP
`;

/** 受信の割り込み（IM 1）で受けた文字を送り返す。主の流れは HALT で待つ。 */
export const ECHO_INTERRUPT = `
        ORG  0x0000
START:  LD   SP,0xFFFF
        IM   1
        LD   A,0x04
        OUT  (0x01),A
        EI
IDLE:   HALT
        JR   IDLE

        ORG  0x0038
ISR:    PUSH AF
        IN   A,(0x00)
        OUT  (0x00),A
        POP  AF
        EI
        RETI
`;

/** 割り込みを止めて HALT。 */
export const HALT_DI = `
        ORG  0x0000
        DI
        HALT
`;

/** 割り込みを許して HALT（来ない割り込みを待つ）。 */
export const HALT_EI = `
        ORG  0x0000
        IM   1
        EI
        HALT
`;
