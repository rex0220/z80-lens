// z80_assemble・z80_load_program・z80_reset と、プログラムを載せる前（docs/architecture.md S2c2-5、S2c2-9）。

import { describe, expect, it } from 'vitest';
import { MAX_HEX_FILE_BYTES } from '../../src/ui/model/hex-load-text';
import { MAX_WATCHPOINTS } from '../../src/ui/model/watchpoints';
import { MAX_SOURCE_BYTES } from '../../src/share';
import { DEFAULT_HISTORY_CAPACITY, UART_DEFAULT_TX_CAPACITY } from '../../src/core';
import type { ToolOutcome } from '../../src/mcp/errors';
import * as limits from '../../src/mcp/limits';
import { Session } from '../../src/mcp/session';
import { assemble } from '../../src/mcp/tools/assemble';
import { getState } from '../../src/mcp/tools/get-state';
import { history } from '../../src/mcp/tools/history';
import { input } from '../../src/mcp/tools/input';
import { loadProgram } from '../../src/mcp/tools/load-program';
import { reset } from '../../src/mcp/tools/reset';
import { run } from '../../src/mcp/tools/run';
import { step } from '../../src/mcp/tools/step';
import { EOF_RECORD, dataRecord, startRecord } from '../helpers/intel-hex';
import { COUNTER, DIP_TO_LED, HELLO, errorOf, expectRejected, sessionWith, snapshotOf, valueOf } from './helpers';

describe('the limits', () => {
  it('match the UI and the core', () => {
    expect(limits.MAX_RUN_WATCHPOINTS).toBe(MAX_WATCHPOINTS);
    expect(limits.MAX_INTEL_HEX_BYTES).toBe(MAX_HEX_FILE_BYTES);
    expect(limits.MAX_ASSEMBLY_SOURCE_BYTES).toBe(MAX_SOURCE_BYTES);
    expect(limits.MAX_HISTORY_MOVE).toBe(DEFAULT_HISTORY_CAPACITY);
    expect(limits.MAX_UART_OUTPUT_BYTES).toBe(64 * 1024);
    // 区切りの中の出力（1 ステップに 1 バイトまで）が、送信のバッファに収まる。
    expect(limits.RUN_CHUNK_STEPS).toBeLessThanOrEqual(UART_DEFAULT_TX_CAPACITY);
  });
});

describe('z80_assemble', () => {
  it('returns the entry, segments, symbols and line map without touching the board', async () => {
    const session = await sessionWith(COUNTER);
    const before = snapshotOf(session);
    const result = valueOf(await assemble(session, { source: HELLO }));
    expect(snapshotOf(session)).toBe(before);
    expect(result.entry).toBe(0x0000);
    expect(result.segments).toEqual([{ address: 0x0000, length: 18 }]);
    expect(result.byteCount).toBe(18);
    expect(result.symbols).toEqual(
      expect.arrayContaining([
        { name: 'START', value: 0x0000 },
        { name: 'LOOP', value: 0x0003 },
        { name: 'DONE', value: 0x000C },
        { name: 'MSG', value: 0x000D },
      ]),
    );
    expect(result.lines[0]).toEqual({ line: 3, address: 0x0000, length: 3, kind: 'code' });
    expect(result.lines.at(-1)).toEqual({ line: 11, address: 0x000D, length: 5, kind: 'data' });
  });

  it('returns the assembler errors (line and English message)', async () => {
    const session = new Session();
    const error = errorOf(await assemble(session, { source: '        NOP\n        LD   A,(\n' }));
    expect(error.kind).toBe('assemble-failed');
    if (error.kind === 'assemble-failed') {
      expect(error.errors.length).toBeGreaterThan(0);
      expect(error.errors[0]?.line).toBe(2);
      expect(error.errors[0]?.message).toMatch(/^[\x20-\x7E]+$/);
    }
  });

  it('works before a program is loaded', async () => {
    expect(valueOf(await assemble(new Session(), { source: '        NOP\n' })).byteCount).toBe(1);
  });

  it('refuses a source over MAX_SOURCE_BYTES (UTF-8)', async () => {
    const session = new Session();
    const comment = (bytes: number): string => `;${'x'.repeat(bytes - 1)}`;
    expect((await assemble(session, { source: comment(MAX_SOURCE_BYTES) })).ok).toBe(true);
    await expectRejected(session, () => assemble(session, { source: comment(MAX_SOURCE_BYTES + 1) }), {
      kind: 'too-large',
      limit: MAX_SOURCE_BYTES,
      actual: MAX_SOURCE_BYTES + 1,
    });
    // 「あ」は UTF-8 で 3 バイト。
    const wide = `;${'あ'.repeat(Math.ceil(MAX_SOURCE_BYTES / 3))}`;
    expect(wide.length).toBeLessThan(MAX_SOURCE_BYTES);
    await expectRejected(session, () => assemble(session, { source: wide }), {
      kind: 'too-large',
      limit: MAX_SOURCE_BYTES,
      actual: 1 + 3 * Math.ceil(MAX_SOURCE_BYTES / 3),
    });
  });
});

describe('z80_load_program', () => {
  it('assembles, clears memory, places the bytes and resets', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await run(session, { maxSteps: 100 }));
    session.board.memory.write(0x8000, 0x55);
    const result = valueOf(await loadProgram(session, { format: 'assembly', text: HELLO }));
    expect(result).toMatchObject({ format: 'assembly', entry: 0, segments: [{ address: 0, length: 18 }], byteCount: 18 });
    expect(result.symbols).toEqual(expect.arrayContaining([{ name: 'DONE', value: 0x000C }]));
    expect(result.entrySource).toBeUndefined();
    const state = valueOf(await getState(session, { memory: { start: 0x8000, length: 1 } }));
    expect(state.memory?.hex).toBe('00');
    expect(state.registers.PC).toBe(0);
    expect(state.history).toMatchObject({ position: 0, length: 0 });
    expect(state.totals).toEqual({ steps: 0, tStates: 0 });
    expect(state.program).toEqual({ format: 'assembly', entry: 0, segments: [{ address: 0, length: 18 }], byteCount: 18 });
  });

  it('reads Intel HEX, including ROM, and reports where the entry came from', async () => {
    const session = new Session();
    const text = [dataRecord(0x0000, [0x3E, 0x42, 0x76]), dataRecord(0x9000, [1, 2]), startRecord(0x05, 0, 0x0000), EOF_RECORD].join('\n');
    const result = valueOf(await loadProgram(session, { format: 'intel-hex', text }));
    expect(result).toEqual({
      format: 'intel-hex',
      entry: 0,
      segments: [
        { address: 0x0000, length: 3 },
        { address: 0x9000, length: 2 },
      ],
      byteCount: 5,
      entrySource: 'start-record',
    });
    const state = valueOf(await getState(session, { memory: { start: 0, length: 3 } }));
    expect(state.memory?.hex).toBe('3E4276');
  });

  it('keeps the DIP switches and the keys', async () => {
    const session = await sessionWith(DIP_TO_LED);
    valueOf(await input(session, { dipSwitch: 0xA5, keys: 0x18 }));
    valueOf(await loadProgram(session, { format: 'assembly', text: COUNTER }));
    expect(session.board.dip.value).toBe(0xA5);
    expect(session.board.keys.value).toBe(0x18);
  });

  it('moves to the latest position first', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await run(session, { maxSteps: 50 }));
    valueOf(await history(session, { action: 'seek', position: 10 }));
    valueOf(await loadProgram(session, { format: 'assembly', text: HELLO }));
    expect(session.board.history.position).toBe(0);
    expect(session.board.history.length).toBe(0);
    expect(session.board.cpu.pc).toBe(0);
  });

  it('keeps the latest DIP switches when loading at a past position', async () => {
    const session = await sessionWith(DIP_TO_LED);
    valueOf(await run(session, { maxSteps: 10 }));
    valueOf(await input(session, { dipSwitch: 0x5A }));
    valueOf(await run(session, { maxSteps: 10 }));
    valueOf(await history(session, { action: 'seek', position: 5 }));
    expect(session.board.dip.value).toBe(0);
    valueOf(await loadProgram(session, { format: 'assembly', text: COUNTER }));
    expect(session.board.dip.value).toBe(0x5A);
  });

  it('changes nothing on an assembler error', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await run(session, { maxSteps: 50 }));
    valueOf(await history(session, { action: 'back', count: 5 }));
    const before = snapshotOf(session);
    const error = errorOf(await loadProgram(session, { format: 'assembly', text: '        JP   (0x1234)\n' }));
    expect(error.kind).toBe('assemble-failed');
    expect(snapshotOf(session)).toBe(before);
  });

  it('changes nothing on an Intel HEX error, and returns the loader error as is', async () => {
    const session = await sessionWith(COUNTER);
    const bad = `${dataRecord(0, [1, 2]).slice(0, -2)}00\n${EOF_RECORD}`;
    await expectRejected(session, () => loadProgram(session, { format: 'intel-hex', text: bad }), {
      kind: 'intel-hex-invalid',
      error: { kind: 'checksum', line: 1, written: 0x00, expected: 0xFB },
    });
    await expectRejected(session, () => loadProgram(session, { format: 'intel-hex', text: '' }), {
      kind: 'intel-hex-invalid',
      error: { kind: 'no-eof', line: 1 },
    });
  });

  it('refuses Intel HEX over MAX_INTEL_HEX_BYTES', async () => {
    const session = await sessionWith(COUNTER);
    const body = `${dataRecord(0, [0])}\n${EOF_RECORD}\n`;
    const atLimit = body + ' '.repeat(limits.MAX_INTEL_HEX_BYTES - body.length);
    expect(valueOf(await loadProgram(session, { format: 'intel-hex', text: atLimit })).byteCount).toBe(1);
    await expectRejected(session, () => loadProgram(session, { format: 'intel-hex', text: `${atLimit} ` }), {
      kind: 'too-large',
      limit: limits.MAX_INTEL_HEX_BYTES,
      actual: limits.MAX_INTEL_HEX_BYTES + 1,
    });
  });

  it('refuses an assembly source over MAX_SOURCE_BYTES', async () => {
    const session = await sessionWith(COUNTER);
    await expectRejected(
      session,
      () => loadProgram(session, { format: 'assembly', text: `;${'x'.repeat(MAX_SOURCE_BYTES)}` }),
      { kind: 'too-large', limit: MAX_SOURCE_BYTES, actual: MAX_SOURCE_BYTES + 1 },
    );
  });
});

describe('z80_reset', () => {
  it('resets the CPU, devices and history, and keeps memory, the DIP switches and the keys', async () => {
    const session = await sessionWith(COUNTER);
    valueOf(await input(session, { dipSwitch: 0x0F, keys: 0x81 }));
    valueOf(await run(session, { maxSteps: 30 }));
    session.board.memory.write(0x8000, 0x77);
    expect(session.board.leds.value).toBe(10);
    const summary = valueOf(await reset(session));
    expect(summary).toEqual({
      pc: 0,
      halted: false,
      history: { position: 0, length: 0, atLatest: true },
      totalSteps: 0,
      totalTStates: 0,
    });
    expect(session.board.leds.value).toBe(0);
    expect(session.board.dip.value).toBe(0x0F);
    expect(session.board.keys.value).toBe(0x81);
    expect(session.board.memory.peek(0x8000)).toBe(0x77);
  });

  it('moves to the latest position first (memory is the latest one)', async () => {
    const session = await sessionWith(`
        ORG  0x0000
        LD   A,0x11
        LD   (0x8000),A
        LD   A,0x22
        LD   (0x8000),A
        HALT
`);
    valueOf(await run(session, { maxSteps: 10 }));
    valueOf(await history(session, { action: 'seek', position: 2 }));
    expect(session.board.memory.peek(0x8000)).toBe(0x11);
    valueOf(await reset(session));
    expect(session.board.memory.peek(0x8000)).toBe(0x22);
  });
});

describe('before a program is loaded', () => {
  it.each<[string, (session: Session) => Promise<ToolOutcome<unknown>>]>([
    ['z80_reset', (session: Session) => reset(session)],
    ['z80_step', (session: Session) => step(session, { count: 1 })],
    ['z80_run', (session: Session) => run(session, { maxSteps: 1 })],
    ['z80_input', (session: Session) => input(session, { dipSwitch: 1 })],
    ['z80_history', (session: Session) => history(session, { action: 'latest' })],
  ])('%s is no-program, and changes nothing', async (_name, call) => {
    const session = new Session();
    await expectRejected(session, () => call(session), { kind: 'no-program' });
  });

  it('z80_get_state reads the empty board', async () => {
    const state = valueOf(await getState(new Session(), { memory: { start: 0, length: 4 } }));
    expect(state.program).toBeNull();
    expect(state.memory).toEqual({ start: 0, length: 4, hex: '00000000' });
    expect(state.history).toEqual({ position: 0, length: 0, atLatest: true, capacity: DEFAULT_HISTORY_CAPACITY });
  });
});
