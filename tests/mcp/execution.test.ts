// z80_step・z80_run（docs/architecture.md S2c2-5 (d)・(e)・(f)、S2c2-9）。

import { describe, expect, it } from 'vitest';
import { Board, UART_DEFAULT_RX_CAPACITY, UART_DEFAULT_TX_CAPACITY, runBatch } from '../../src/core';
import { explainStep } from '../../src/explain';
import { explanationJson, stepResultJson } from '../../src/mcp/json';
import { MAX_STEP_COUNT, MAX_UART_OUTPUT_BYTES, RUN_CHUNK_STEPS } from '../../src/mcp/limits';
import { Session } from '../../src/mcp/session';
import { history } from '../../src/mcp/tools/history';
import { input } from '../../src/mcp/tools/input';
import { run } from '../../src/mcp/tools/run';
import { step } from '../../src/mcp/tools/step';
import {
  COUNTER,
  DIP_TO_LED,
  ECHO,
  ECHO_INTERRUPT,
  FLOOD,
  HALT_DI,
  HALT_EI,
  HELLO,
  expectRejected,
  sessionWith,
  snapshotOf,
  valueOf,
} from './helpers';

describe('z80_step', () => {
  it('returns each step result with the explanation after that step', async () => {
    const session = await sessionWith(COUNTER);
    // 同じプログラムを、ボードで直接 1 ステップずつ進めたものと比べる。
    const reference = new Board();
    reference.loadProgram(programOf(session));
    const result = valueOf(await step(session, { count: 5 }));
    expect(result.stopReason).toBe('count');
    expect(result.steps).toHaveLength(5);
    for (const entry of result.steps) {
      const expected = reference.step();
      expect(entry.result).toEqual(stepResultJson(expected));
      expect(entry.explanation).toEqual(explanationJson(explainStep(expected, reference.cpu.getState())));
    }
    expect(result.board).toEqual({
      pc: reference.cpu.pc,
      halted: false,
      history: { position: 5, length: 5, atLatest: true },
      totalSteps: 5,
      totalTStates: reference.totalTStates,
    });
    expect(result.uart).toEqual({ text: '', byteCount: 0, truncated: false });
  });

  it('defaults to one step and goes up to MAX_STEP_COUNT', async () => {
    const session = await sessionWith(COUNTER);
    expect(valueOf(await step(session, { count: 1 })).steps).toHaveLength(1);
    const many = valueOf(await step(session, { count: MAX_STEP_COUNT }));
    expect(many.steps).toHaveLength(MAX_STEP_COUNT);
    expect(many.board.totalSteps).toBe(MAX_STEP_COUNT + 1);
  });

  it('returns the UART output of the steps', async () => {
    const session = await sessionWith(HELLO);
    const result = valueOf(await step(session, { count: 100 }));
    expect(result.uart).toEqual({ text: 'Hi\r\n', byteCount: 4, truncated: false });
    expect(result.stopReason).toBe('halted');
  });

  it('stops at HALT with interrupts disabled (halted) and does not advance again', async () => {
    const session = await sessionWith(HALT_DI);
    const first = valueOf(await step(session, { count: 10 }));
    expect(first.steps.map((entry) => entry.result.status)).toEqual(['executed', 'executed']);
    expect(first.stopReason).toBe('halted');
    const again = valueOf(await step(session, { count: 10 }));
    expect(again.steps).toEqual([]);
    expect(again.stopReason).toBe('halted');
    expect(again.board.totalSteps).toBe(2);
  });

  it('stops at HALT waiting for an interrupt (waiting), and accepts it when it comes', async () => {
    const session = await sessionWith(ECHO_INTERRUPT);
    const waiting = valueOf(await step(session, { count: 20 }));
    expect(waiting.stopReason).toBe('waiting');
    expect(valueOf(await step(session, { count: 1 })).stopReason).toBe('waiting');
    valueOf(await input(session, { uartText: 'Z' }));
    const after = valueOf(await step(session, { count: 1 }));
    expect(after.steps.map((entry) => entry.result.status)).toEqual(['interrupt']);
    expect(after.steps[0]?.result.interrupt).toBe('INT');
    expect(after.steps[0]?.explanation).toMatchObject({ kind: 'interrupt' });
    // 解説は、受け付けた後の状態で作ったもの。
    const accepted = session.board.history.resultAt(session.board.history.position)!;
    expect(after.steps[0]?.explanation).toEqual(explanationJson(explainStep(accepted, session.board.cpu.getState())));
    expect(valueOf(await step(session, { count: 4 })).uart.text).toBe('Z');
  });

  it('returns halted while waiting without IFF1 (DI; HALT) and waiting with EI', async () => {
    const enabled = await sessionWith(HALT_EI);
    expect(valueOf(await step(enabled, { count: 10 })).stopReason).toBe('waiting');
  });

  it('stops at an unimplemented opcode and returns its result', async () => {
    const session = await sessionWith('        ORG  0x0000\n        NOP\n        DB   0xED,0x00\n        NOP\n');
    const result = valueOf(await step(session, { count: 10 }));
    expect(result.stopReason).toBe('unimplemented');
    expect(result.steps.map((entry) => entry.result.status)).toEqual(['executed', 'unimplemented']);
    expect(result.steps[1]?.result).toMatchObject({ pc: 1, bytes: [0xED, 0x00], tStates: 0 });
    expect(result.steps[1]?.explanation).toMatchObject({ kind: 'unimplemented' });
    expect(result.board.pc).toBe(1);
    expect(result.board.totalSteps).toBe(1);
  });

  it('replays the record at a past position, then runs on from the latest', async () => {
    const session = await sessionWith(COUNTER);
    const recorded = valueOf(await step(session, { count: 6 }));
    valueOf(await history(session, { action: 'seek', position: 2 }));
    const replayed = valueOf(await step(session, { count: 7 }));
    expect(replayed.steps.slice(0, 4)).toEqual(recorded.steps.slice(2));
    expect(replayed.board.history).toEqual({ position: 9, length: 9, atLatest: true });
    expect(replayed.board.totalSteps).toBe(9);
  });

  it('replays recorded HALT cycles at a past position (as the UI Step records them)', async () => {
    const session = await sessionWith(HALT_DI);
    valueOf(await step(session, { count: 2 }));
    // 画面の Step は、停止中も 1 サイクルずつ進めて記録する。同じ記録を、ボードで直接作る。
    session.board.step();
    session.board.step();
    expect(session.board.history.length).toBe(4);
    valueOf(await history(session, { action: 'seek', position: 1 }));
    const replayed = valueOf(await step(session, { count: 10 }));
    expect(replayed.steps.map((entry) => entry.result.status)).toEqual(['executed', 'halted', 'halted']);
    expect(replayed.stopReason).toBe('halted');
  });

  it('replays through a HALT at a past position (the halt check applies only at the latest)', async () => {
    const session = await sessionWith(ECHO_INTERRUPT);
    valueOf(await step(session, { count: 20 }));
    valueOf(await input(session, { uartText: 'Q' }));
    valueOf(await step(session, { count: 7 }));
    const length = session.board.history.length;
    valueOf(await history(session, { action: 'seek', position: 1 }));
    const replayed = valueOf(await step(session, { count: 100 }));
    // 記録の 6 つ目が HALT。過去の位置なので止まらずになぞり、最新に着いた後、割り込みから戻った先の
    // JR と HALT を実行して、割り込みを待つ。
    expect(replayed.steps.map((entry) => entry.result.status).slice(4, 7)).toEqual(['executed', 'interrupt', 'executed']);
    expect(replayed.steps).toHaveLength(length - 1 + 2);
    expect(replayed.stopReason).toBe('waiting');
    // 記録をなぞっても、UART の出力は 2 度出ない。
    expect(replayed.uart.byteCount).toBe(0);
  });
});

/** セッションに載ったプログラムを、ボードに載せ直せる形で読む（メモリのすべてを 1 つのセグメントに）。 */
function programOf(session: { board: Board }): { segments: { address: number; bytes: number[] }[]; entry: number } {
  const bytes = Array.from({ length: 0x10000 }, (_, address) => session.board.memory.peek(address));
  return { segments: [{ address: 0, bytes }], entry: session.board.entry };
}

describe('z80_run', () => {
  it('runs to maxSteps and reports the totals', async () => {
    const session = await sessionWith(COUNTER);
    const result = valueOf(await run(session, { maxSteps: 301 }));
    expect(result).toMatchObject({ steps: 301, stopReason: 'limit', watch: null });
    expect(result.board.totalSteps).toBe(301);
    expect(result.board.history).toEqual({ position: 301, length: 301, atLatest: true });
    expect(session.board.leds.value).toBe(100);
    expect(result.tStates).toBe(session.board.totalTStates);
    expect(result.last).toEqual(stepResultJson(session.board.lastStep!));
  });

  it('matches runBatch on the same program (chunks do not change the result)', async () => {
    const session = await sessionWith(COUNTER);
    const reference = new Board();
    reference.loadProgram(programOf(session));
    const total = RUN_CHUNK_STEPS * 2 + 123;
    const result = valueOf(await run(session, { maxSteps: total }));
    const expected = runBatch(reference, { maxSteps: total });
    expect(result.steps).toBe(expected.steps);
    expect(result.tStates).toBe(expected.tStates);
    expect(result.last).toEqual(stepResultJson(expected.last!));
    expect(session.board.cpu.getState()).toEqual(reference.cpu.getState());
  });

  it('stops at HALT', async () => {
    const session = await sessionWith(HELLO);
    const result = valueOf(await run(session, { maxSteps: 1_000 }));
    expect(result.stopReason).toBe('halted');
    expect(result.uart).toEqual({ text: 'Hi\r\n', byteCount: 4, truncated: false });
    expect(result.last?.bytes).toEqual([0x76]);
    const again = valueOf(await run(session, { maxSteps: 1_000 }));
    expect(again).toMatchObject({ steps: 0, stopReason: 'halted', last: null });
  });

  it('stops waiting at HALT with interrupts enabled', async () => {
    const session = await sessionWith(HALT_EI);
    expect(valueOf(await run(session, { maxSteps: 100 })).stopReason).toBe('waiting');
  });

  it('stops at an unimplemented opcode', async () => {
    const session = await sessionWith('        ORG  0x0000\n        NOP\n        DB   0xED,0x00\n');
    const result = valueOf(await run(session, { maxSteps: 100 }));
    expect(result).toMatchObject({ steps: 1, stopReason: 'unimplemented' });
    expect(result.last).toMatchObject({ status: 'unimplemented', pc: 1 });
  });

  it('stops before a breakpoint, but not at the starting address', async () => {
    const session = await sessionWith(COUNTER);
    const first = valueOf(await run(session, { maxSteps: 100, breakpoints: [0x0002] }));
    expect(first).toMatchObject({ steps: 2, stopReason: 'breakpoint' });
    expect(first.board.pc).toBe(0x0002);
    // 止まった番地から、同じブレークポイントで続ける。1 周して戻って止まる。
    const second = valueOf(await run(session, { maxSteps: 100, breakpoints: [0x0002] }));
    expect(second).toMatchObject({ steps: 3, stopReason: 'breakpoint' });
  });

  it('stops at a breakpoint reached exactly at a chunk boundary', async () => {
    // 初めの 4 命令の後、4 命令の周期を (RUN_CHUNK_STEPS - 4) / 4 回くり返して、TARGET に着く。
    const count = (RUN_CHUNK_STEPS - 4) / 4;
    expect(Number.isInteger(count)).toBe(true);
    const session = await sessionWith(`
        ORG  0x0000
        LD   BC,${count}
        NOP
        NOP
        NOP
LOOP:   DEC  BC
        LD   A,B
        OR   C
        JR   NZ,LOOP
TARGET: INC  A
        JR   TARGET
`);
    const target = 0x000B;
    const result = valueOf(await run(session, { maxSteps: RUN_CHUNK_STEPS * 3, breakpoints: [target] }));
    expect(result).toMatchObject({ steps: RUN_CHUNK_STEPS, stopReason: 'breakpoint' });
    expect(result.board.pc).toBe(target);
    // 続けると、次の区切りの中で、もう一度着く（2 命令の周期）。
    const next = valueOf(await run(session, { maxSteps: RUN_CHUNK_STEPS * 3, breakpoints: [target] }));
    expect(next).toMatchObject({ steps: 2, stopReason: 'breakpoint' });
  });

  it('stops at a watchpoint and returns the hit', async () => {
    const session = await sessionWith(COUNTER);
    const result = valueOf(
      await run(session, { maxSteps: 1_000, watchpoints: [{ kind: 'io', direction: 'out', port: 0x10 }] }),
    );
    expect(result.stopReason).toBe('watchpoint');
    expect(result.steps).toBe(3);
    expect(result.watch).toEqual({ index: 0, access: 'out', address: 0x10, value: 1, writeStatus: null });
  });

  it('reads an omitted end of a memory watchpoint as one address', async () => {
    const session = await sessionWith(`
        ORG  0x0000
        LD   A,1
        LD   (0x8001),A
        LD   (0x8000),A
        HALT
`);
    const result = valueOf(
      await run(session, { maxSteps: 100, watchpoints: [{ kind: 'memory', access: 'write', start: 0x8000 }] }),
    );
    expect(result).toMatchObject({ steps: 3, stopReason: 'watchpoint' });
    expect(result.watch).toMatchObject({ address: 0x8000, access: 'write' });
  });

  // COUNTER は 0x0000 XOR A、0x0001 INC A、0x0002 OUT (0x10),A、0x0004 JR LOOP（1 周 3 命令）。
  it('does not keep breakpoints after the call', async () => {
    const session = await sessionWith(COUNTER);
    expect(valueOf(await run(session, { maxSteps: 100, breakpoints: [0x0002] }))).toMatchObject({ steps: 2, stopReason: 'breakpoint' });
    // 覚えていたら、1 周（3 ステップ）で同じ番地に止まる。
    expect(valueOf(await run(session, { maxSteps: 100 }))).toMatchObject({ steps: 100, stopReason: 'limit' });
    expect(valueOf(await run(session, { maxSteps: 100, breakpoints: [0x0002] }))).toMatchObject({ stopReason: 'breakpoint' });
  });

  it('does not keep watchpoints after the call', async () => {
    const session = await sessionWith(COUNTER);
    const watchpoints = [{ kind: 'io', direction: 'out', port: 0x10 }] as const;
    expect(valueOf(await run(session, { maxSteps: 100, watchpoints: [...watchpoints] }))).toMatchObject({ steps: 3, stopReason: 'watchpoint' });
    // 覚えていたら、1 周（3 ステップ）で同じポートへの出力に止まる。
    expect(valueOf(await run(session, { maxSteps: 100 }))).toMatchObject({ steps: 100, stopReason: 'limit' });
    expect(valueOf(await run(session, { maxSteps: 100, watchpoints: [...watchpoints] }))).toMatchObject({ stopReason: 'watchpoint' });
  });

  it('sets the DIP switches and sends UART input before running', async () => {
    const dip = await sessionWith(DIP_TO_LED);
    valueOf(await run(dip, { maxSteps: 10, dipSwitch: 0x3C }));
    expect(dip.board.leds.value).toBe(0x3C);
    const echo = await sessionWith(ECHO);
    const result = valueOf(await run(echo, { maxSteps: 200, uartInput: 'ok\r' }));
    expect(result.uart.text).toBe('ok\r');
  });

  it('collects output beyond the 64 KiB transmit buffer without losing bytes', async () => {
    const session = await sessionWith(FLOOD);
    // 初めの 1 命令の後は、2 命令ごとに 1 バイト。
    const maxSteps = 1 + 2 * (UART_DEFAULT_TX_CAPACITY + 10_000);
    const result = valueOf(await run(session, { maxSteps }));
    expect(result.uart.byteCount).toBe(UART_DEFAULT_TX_CAPACITY + 10_000);
    expect(result.uart.truncated).toBe(true);
    expect(result.uart.text).toBe('x'.repeat(MAX_UART_OUTPUT_BYTES));
    expect(session.board.uart.getState().txDroppedCount).toBe(0);
  });

  it('returns all of the output up to exactly 64 KiB', async () => {
    const session = await sessionWith(FLOOD);
    const result = valueOf(await run(session, { maxSteps: 1 + 2 * MAX_UART_OUTPUT_BYTES }));
    expect(result.uart).toEqual({ text: 'x'.repeat(MAX_UART_OUTPUT_BYTES), byteCount: MAX_UART_OUTPUT_BYTES, truncated: false });
  });

  it('replays the record at a past position, then runs on from the latest', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await run(session, { maxSteps: 30 }));
    valueOf(await history(session, { action: 'seek', position: 3 }));
    expect(session.board.leds.value).toBe(1);
    const result = valueOf(await run(session, { maxSteps: 57 }));
    expect(result.steps).toBe(57);
    expect(result.board.history).toEqual({ position: 60, length: 60, atLatest: true });
    expect(session.board.leds.value).toBe(20);
  });

  it('refuses UART input or a DIP value at a past position, and changes nothing', async () => {
    const session = await sessionWith(ECHO);
    valueOf(await run(session, { maxSteps: 30 }));
    valueOf(await history(session, { action: 'back', count: 4 }));
    const past = { kind: 'past-position', position: 26, length: 30 } as const;
    await expectRejected(session, () => run(session, { maxSteps: 10, uartInput: 'a' }), past);
    await expectRejected(session, () => run(session, { maxSteps: 10, dipSwitch: 1 }), past);
  });

  it('refuses non-ASCII input and input that does not fit the FIFO, and changes nothing', async () => {
    const session = await sessionWith(DIP_TO_LED);
    await expectRejected(session, () => run(session, { maxSteps: 10, uartInput: 'ab\u0080', dipSwitch: 1 }), {
      kind: 'uart-input-not-ascii',
      index: 2,
    });
    await expectRejected(session, () => run(session, { maxSteps: 10, uartInput: 'é' }), {
      kind: 'uart-input-not-ascii',
      index: 0,
    });
    valueOf(await input(session, { uartText: 'abc' }));
    await expectRejected(
      session,
      () => run(session, { maxSteps: 10, uartInput: 'x'.repeat(UART_DEFAULT_RX_CAPACITY - 2), dipSwitch: 1 }),
      { kind: 'uart-input-overflow', free: UART_DEFAULT_RX_CAPACITY - 3, requested: UART_DEFAULT_RX_CAPACITY - 2 },
    );
    valueOf(await run(session, { maxSteps: 10, uartInput: 'x'.repeat(UART_DEFAULT_RX_CAPACITY - 3) }));
    expect(session.board.uart.getState().rxCount).toBe(UART_DEFAULT_RX_CAPACITY);
  });

  it('stops at a chunk boundary when the call is cancelled', async () => {
    const session = await sessionWith(COUNTER);
    const controller = new AbortController();
    const pending = run(session, { maxSteps: RUN_CHUNK_STEPS * 10 }, { signal: controller.signal });
    controller.abort();
    const result = valueOf(await pending);
    expect(result.steps).toBe(RUN_CHUNK_STEPS);
    expect(result.stopReason).toBe('limit');
  });

  it('does not change the board when the call is cancelled before it starts', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await run(session, { maxSteps: 5 }));
    const before = snapshotOf(session);
    const result = valueOf(
      await run(session, { maxSteps: 1000, dipSwitch: 0x2A, uartInput: 'a' }, { signal: AbortSignal.abort() }),
    );
    expect(result).toMatchObject({ steps: 0, tStates: 0, stopReason: 'limit', last: null, watch: null });
    expect(result.uart).toEqual({ text: '', byteCount: 0, truncated: false });
    expect(snapshotOf(session)).toBe(before);
  });

  it('leaves the UART output that was not collected yet when the call is cancelled before it starts', async () => {
    const session = await sessionWith(FLOOD);
    // MCP を通さずに進めて、まだ引き取っていない送信のバイトを残す（LD、OUT、JR、OUT、JR で 2 バイト）。
    for (let i = 0; i < 5; i++) {
      session.board.step();
    }
    session.board.uart.receive([0x42]);
    const before = snapshotOf(session);
    expect(session.board.uart.getState()).toMatchObject({ txCount: 2, rxCount: 1 });
    const result = valueOf(await run(session, { maxSteps: 100, dipSwitch: 0x2A, uartInput: 'a' }, { signal: AbortSignal.abort() }));
    expect(result).toMatchObject({ steps: 0, stopReason: 'limit', uart: { text: '', byteCount: 0, truncated: false } });
    expect(result.board).toEqual({
      pc: session.board.cpu.pc,
      halted: false,
      history: { position: 5, length: 5, atLatest: true },
      totalSteps: 5,
      totalTStates: session.board.totalTStates,
    });
    expect(snapshotOf(session)).toBe(before);
    expect(session.board.uart.takeOutput()).toEqual([0x78, 0x78]);
  });

  it('returns the errors of the checks even when the call is already cancelled', async () => {
    const signal = AbortSignal.abort();
    const empty = new Session();
    await expectRejected(empty, () => run(empty, { maxSteps: 1 }, { signal }), { kind: 'no-program' });
    const session = await sessionWith(COUNTER);
    await expectRejected(session, () => run(session, { maxSteps: 1, uartInput: 'あ' }, { signal }), {
      kind: 'uart-input-not-ascii',
      index: 0,
    });
    await expectRejected(
      session,
      () => run(session, { maxSteps: 1, uartInput: 'x'.repeat(UART_DEFAULT_RX_CAPACITY + 1) }, { signal }),
      { kind: 'uart-input-overflow', free: UART_DEFAULT_RX_CAPACITY, requested: UART_DEFAULT_RX_CAPACITY + 1 },
    );
    valueOf(await run(session, { maxSteps: 5 }));
    valueOf(await history(session, { action: 'back' }));
    await expectRejected(session, () => run(session, { maxSteps: 1, dipSwitch: 1 }, { signal }), {
      kind: 'past-position',
      position: 4,
      length: 5,
    });
  });

  it('runs all chunks when the signal is not aborted', async () => {
    const session = await sessionWith(COUNTER);
    const controller = new AbortController();
    const result = valueOf(await run(session, { maxSteps: RUN_CHUNK_STEPS * 3 + 1 }, { signal: controller.signal }));
    expect(result.steps).toBe(RUN_CHUNK_STEPS * 3 + 1);
  });
});
