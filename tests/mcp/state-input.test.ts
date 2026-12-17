// z80_get_state・z80_input（docs/architecture.md S2c2-5 (d)・(e)・(f)、S2c2-9）。

import { describe, expect, it } from 'vitest';
import { CPU_STATE_KEYS, UART_BREAK_CHARACTER, UART_DEFAULT_RX_CAPACITY } from '../../src/core';
import { MAX_MEMORY_READ_LENGTH } from '../../src/mcp/limits';
import { getState } from '../../src/mcp/tools/get-state';
import { history } from '../../src/mcp/tools/history';
import { input } from '../../src/mcp/tools/input';
import { run } from '../../src/mcp/tools/run';
import { step } from '../../src/mcp/tools/step';
import { COUNTER, DIP_TO_LED, ECHO_INTERRUPT, ascii, expectRejected, sessionWith, snapshotOf, valueOf } from './helpers';

describe('z80_get_state', () => {
  it('reads the registers, flags, devices, history, totals and program, and changes nothing', async () => {
    const session = await sessionWith(`
        ORG  0x0000
        LD   A,0x80
        ADD  A,0x80
        LD   (0x8000),A
        LD   A,0x3F
        OUT  (0x10),A
        OUT  (0x13),A
        LD   IX,0x1234
        EX   AF,AF'
        HALT
`);
    valueOf(await input(session, { keys: 0x14 }));
    valueOf(await run(session, { maxSteps: 100, dipSwitch: 0x81 }));
    const before = snapshotOf(session);
    const state = valueOf(await getState(session, {}));
    expect(snapshotOf(session)).toBe(before);
    expect(Object.keys(state.registers)).toEqual([...CPU_STATE_KEYS]);
    expect(state.registers).toMatchObject({ A_: 0x3F, IX: 0x1234, halted: true, IM: 0, IFF1: false });
    // ADD A,0x80 の後の F（Z・P/V・C）は、裏の F' に移った。
    expect(state.flags).toEqual({ S: false, Z: false, H: false, PV: false, N: false, C: false });
    expect(state.registers.F_).toBe(0x45);
    expect(state.devices).toEqual({
      leds: 0x3F,
      dipSwitch: 0x81,
      keys: 0x14,
      sevenSegment: [0, 0x3F, 0, 0],
      uart: {
        rxCount: 0,
        rxCapacity: UART_DEFAULT_RX_CAPACITY,
        rxDroppedCount: 0,
        breakDetected: false,
        rxInterruptEnabled: false,
        txCount: 0,
        txDroppedCount: 0,
      },
    });
    expect(state.interrupts).toEqual({ intRequested: false, pending: false });
    expect(state.history).toEqual({ position: 9, length: 9, atLatest: true, capacity: 10_000 });
    expect(state.totals).toEqual({ steps: 9, tStates: session.board.totalTStates });
    expect(state.program).toMatchObject({ format: 'assembly', entry: 0 });
    expect(state.memory).toBeNull();
  });

  it('reads the flags from F', async () => {
    const session = await sessionWith('        ORG  0x0000\n        LD   A,0x80\n        ADD  A,0x80\n        HALT\n');
    valueOf(await run(session, { maxSteps: 10 }));
    expect(valueOf(await getState(session, {})).flags).toEqual({ S: false, Z: true, H: false, PV: true, N: false, C: true });
  });

  it('dumps memory as hex, up to the last address', async () => {
    const session = await sessionWith('        ORG  0x0000\n        DB   0xDE,0xAD\n        ORG  0xFFFE\n        DB   0xBE,0xEF\n');
    expect(valueOf(await getState(session, { memory: { start: 0, length: 3 } })).memory).toEqual({
      start: 0,
      length: 3,
      hex: 'DEAD00',
    });
    expect(valueOf(await getState(session, { memory: { start: 0xFFFE, length: 2 } })).memory?.hex).toBe('BEEF');
    const largest = valueOf(await getState(session, { memory: { start: 0x10000 - MAX_MEMORY_READ_LENGTH, length: MAX_MEMORY_READ_LENGTH } }));
    expect(largest.memory?.hex).toHaveLength(2 * MAX_MEMORY_READ_LENGTH);
    expect(largest.memory?.hex.endsWith('BEEF')).toBe(true);
  });

  it('refuses a range past 0xFFFF', async () => {
    const session = await sessionWith(COUNTER);
    await expectRejected(session, () => getState(session, { memory: { start: 0xFFFF, length: 2 } }), {
      kind: 'memory-range',
      start: 0xFFFF,
      length: 2,
    });
  });

  it('reads the state at a past position', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await run(session, { maxSteps: 30 }));
    valueOf(await history(session, { action: 'seek', position: 3 }));
    const state = valueOf(await getState(session, {}));
    expect(state.devices.leds).toBe(1);
    expect(state.history).toMatchObject({ position: 3, length: 30, atLatest: false });
    expect(state.totals.steps).toBe(3);
  });

  it('shows a pending interrupt', async () => {
    const session = await sessionWith(ECHO_INTERRUPT);
    valueOf(await step(session, { count: 20 }));
    valueOf(await input(session, { uartText: 'A' }));
    expect(valueOf(await getState(session, {})).interrupts).toEqual({ intRequested: true, pending: true });
  });
});

describe('z80_input', () => {
  it('sets the DIP switches, then the keys, then queues the text, then sends Break', async () => {
    const session = await sessionWith(DIP_TO_LED);
    const order: string[] = [];
    const { board } = session;
    const watch = <T extends object>(target: T, method: keyof T & string, label: string): void => {
      const original = (target[method] as (...args: unknown[]) => unknown).bind(target);
      (target as Record<string, unknown>)[method] = (...args: unknown[]) => {
        order.push(label);
        return original(...args);
      };
    };
    watch(board.dip, 'setValue', 'dip');
    watch(board.keys, 'setValue', 'keys');
    watch(board.uart, 'receive', 'uart');
    watch(board.uart, 'sendBreak', 'break');
    const result = valueOf(await input(session, { uartText: 'ab\r\n', sendBreak: true, dipSwitch: 0x42, keys: 0x81 }));
    expect(result).toEqual({ dipSwitch: 0x42, keys: 0x81, uartBytes: 4, sendBreak: true, rxCount: 5 });
    // Break は、中で 0x03 を受信の FIFO に入れる（最後の 'uart'）。
    expect(order).toEqual(['dip', 'keys', 'uart', 'break', 'uart']);
    expect(session.board.keys.value).toBe(0x81);
    expect(session.board.dip.value).toBe(0x42);
    expect(session.board.uart.peekReceived()).toEqual([...ascii('ab\r\n'), UART_BREAK_CHARACTER]);
    expect(session.board.uart.getState().breakDetected).toBe(true);
  });

  it('sends the characters as they are (no newline conversion), including 0x00 and 0x7F', async () => {
    const session = await sessionWith(DIP_TO_LED);
    valueOf(await input(session, { uartText: '\n\r\u0000\u007F' }));
    expect(session.board.uart.peekReceived()).toEqual([0x0A, 0x0D, 0x00, 0x7F]);
  });

  it('applies only what is given', async () => {
    const session = await sessionWith(DIP_TO_LED);
    expect(valueOf(await input(session, { dipSwitch: 7 }))).toEqual({ dipSwitch: 7, keys: null, uartBytes: 0, sendBreak: false, rxCount: 0 });
    expect(valueOf(await input(session, { keys: 0x10 }))).toEqual({ dipSwitch: null, keys: 0x10, uartBytes: 0, sendBreak: false, rxCount: 0 });
    expect(valueOf(await input(session, { sendBreak: true }))).toEqual({ dipSwitch: null, keys: null, uartBytes: 0, sendBreak: true, rxCount: 1 });
    expect(valueOf(await input(session, { uartText: '' }))).toEqual({ dipSwitch: null, keys: null, uartBytes: 0, sendBreak: false, rxCount: 1 });
    expect(session.board.dip.value).toBe(7);
    // 置かなかった呼び出しでは、キーはそのまま。
    expect(session.board.keys.value).toBe(0x10);
  });

  it('holds the keys until they are set again (0 releases all), and the program reads them on port 0x20', async () => {
    const session = await sessionWith(`
        ORG  0x0000
LOOP:   IN   A,(0x20)
        OUT  (0x10),A
        JR   LOOP
`);
    valueOf(await input(session, { keys: 0x0C }));
    valueOf(await run(session, { maxSteps: 30 }));
    expect(session.board.leds.value).toBe(0x0C);
    expect(valueOf(await getState(session, {})).devices.keys).toBe(0x0C);
    // 走らせても、ほかの入力を入れても、押したまま。
    valueOf(await input(session, { dipSwitch: 1 }));
    valueOf(await run(session, { maxSteps: 30 }));
    expect(session.board.leds.value).toBe(0x0C);
    expect(valueOf(await input(session, { keys: 0 })).keys).toBe(0);
    valueOf(await run(session, { maxSteps: 30 }));
    expect(session.board.leds.value).toBe(0x00);
    expect(valueOf(await getState(session, {})).devices.keys).toBe(0);
  });

  it('reads the screen as memory (0xF000, 1024 bytes)', async () => {
    const session = await sessionWith(`
        ORG  0x0000
        LD   A,0x81
        LD   (0xF000),A
        LD   A,0xFF
        LD   (0xF3FF),A
        HALT
`);
    valueOf(await run(session, { maxSteps: 10 }));
    const { memory } = valueOf(await getState(session, { memory: { start: 0xF000, length: 1024 } }));
    expect(memory?.hex).toHaveLength(2048);
    expect(memory?.hex.slice(0, 4).toLowerCase()).toBe('8100');
    expect(memory?.hex.slice(-4).toLowerCase()).toBe('00ff');
  });

  it('needs at least one input', async () => {
    const session = await sessionWith(DIP_TO_LED);
    const missing = { kind: 'missing-argument', argument: 'uartText, sendBreak, dipSwitch or keys' } as const;
    await expectRejected(session, () => input(session, {}), missing);
    await expectRejected(session, () => input(session, { sendBreak: false }), missing);
  });

  it('refuses input at a past position, and changes nothing', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await run(session, { maxSteps: 20 }));
    valueOf(await history(session, { action: 'back' }));
    const past = { kind: 'past-position', position: 19, length: 20 } as const;
    await expectRejected(session, () => input(session, { dipSwitch: 1 }), past);
    await expectRejected(session, () => input(session, { keys: 1 }), past);
    await expectRejected(session, () => input(session, { keys: 0 }), past);
    await expectRejected(session, () => input(session, { uartText: 'a' }), past);
    await expectRejected(session, () => input(session, { sendBreak: true }), past);
  });

  it('refuses a character over 0x7F, and changes nothing', async () => {
    const session = await sessionWith(COUNTER);
    await expectRejected(session, () => input(session, { uartText: 'abc日本', dipSwitch: 3, keys: 0xFF }), {
      kind: 'uart-input-not-ascii',
      index: 3,
    });
    // 代用対は、上位の側の位置。
    await expectRejected(session, () => input(session, { uartText: 'x😀' }), { kind: 'uart-input-not-ascii', index: 1 });
  });

  it('refuses more bytes than the FIFO has room for (Break counts as one), and changes nothing', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await input(session, { uartText: 'x'.repeat(UART_DEFAULT_RX_CAPACITY - 10) }));
    await expectRejected(session, () => input(session, { uartText: 'y'.repeat(11), dipSwitch: 9, keys: 0xFF }), {
      kind: 'uart-input-overflow',
      free: 10,
      requested: 11,
    });
    await expectRejected(session, () => input(session, { uartText: 'y'.repeat(10), sendBreak: true }), {
      kind: 'uart-input-overflow',
      free: 10,
      requested: 11,
    });
    expect(valueOf(await input(session, { uartText: 'y'.repeat(9), sendBreak: true })).rxCount).toBe(UART_DEFAULT_RX_CAPACITY);
    expect(session.board.uart.getState().rxDroppedCount).toBe(0);
  });

  it('is recorded in the history (stepping back undoes the input)', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await step(session, { count: 2 }));
    valueOf(await input(session, { uartText: 'q', dipSwitch: 5 }));
    valueOf(await step(session, { count: 1 }));
    valueOf(await history(session, { action: 'back', count: 3 }));
    expect(session.board.uart.getState().rxCount).toBe(0);
    expect(session.board.dip.value).toBe(0);
    valueOf(await history(session, { action: 'latest' }));
    expect(session.board.uart.getState().rxCount).toBe(1);
    expect(session.board.dip.value).toBe(5);
  });
});
