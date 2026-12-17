// z80_history（docs/architecture.md S2c2-5 (d)・(f)、S2c2-9）。

import { describe, expect, it } from 'vitest';
import { explainStep } from '../../src/explain';
import { explanationJson, stepResultJson } from '../../src/mcp/json';
import { MAX_HISTORY_MOVE } from '../../src/mcp/limits';
import { getState } from '../../src/mcp/tools/get-state';
import { history } from '../../src/mcp/tools/history';
import { input } from '../../src/mcp/tools/input';
import { run } from '../../src/mcp/tools/run';
import { step } from '../../src/mcp/tools/step';
import { COUNTER, ECHO_INTERRUPT, expectRejected, sessionWith, snapshotOf, valueOf } from './helpers';

/** COUNTER を 30 ステップ進めたセッション（LED は 10）。 */
async function counted(): Promise<Awaited<ReturnType<typeof sessionWith>>> {
  const session = await sessionWith(COUNTER);
  valueOf(await run(session, { maxSteps: 30 }));
  return session;
}

describe('z80_history', () => {
  it('moves back and forward by count, and returns the step that reached the position', async () => {
    const session = await counted();
    const back = valueOf(await history(session, { action: 'back', count: 4 }));
    expect(back).toMatchObject({ action: 'back', position: 26, length: 30, atLatest: false, moved: 4 });
    expect(back.step).toEqual(stepResultJson(session.board.history.resultAt(26)!));
    expect(valueOf(await history(session, { action: 'back' })).position).toBe(25);
    const forward = valueOf(await history(session, { action: 'forward', count: 2 }));
    expect(forward).toMatchObject({ position: 27, moved: 2 });
  });

  it('stops at either end and reports how far it moved', async () => {
    const session = await counted();
    expect(valueOf(await history(session, { action: 'forward', count: 5 }))).toMatchObject({ position: 30, moved: 0 });
    const back = valueOf(await history(session, { action: 'back', count: MAX_HISTORY_MOVE }));
    expect(back).toMatchObject({ position: 0, moved: 30, step: null });
    expect(valueOf(await history(session, { action: 'back' }))).toMatchObject({ position: 0, moved: 0 });
    expect(valueOf(await history(session, { action: 'forward', count: MAX_HISTORY_MOVE }))).toMatchObject({
      position: 30,
      moved: 30,
      atLatest: true,
    });
  });

  it('seeks to a position, including 0 and the latest', async () => {
    const session = await counted();
    expect(valueOf(await history(session, { action: 'seek', position: 9 }))).toMatchObject({ position: 9 });
    expect(session.board.leds.value).toBe(3);
    expect(valueOf(await history(session, { action: 'seek', position: 0 }))).toMatchObject({ position: 0, step: null });
    expect(valueOf(await history(session, { action: 'seek', position: 30 }))).toMatchObject({ position: 30, atLatest: true });
  });

  it('refuses to seek outside the record, and changes nothing', async () => {
    const session = await counted();
    valueOf(await history(session, { action: 'seek', position: 12 }));
    await expectRejected(session, () => history(session, { action: 'seek', position: 31 }), {
      kind: 'history-range',
      position: 31,
      length: 30,
    });
    await expectRejected(session, () => history(session, { action: 'seek' }), { kind: 'missing-argument', argument: 'position' });
  });

  it('moves to the latest position', async () => {
    const session = await counted();
    valueOf(await history(session, { action: 'seek', position: 3 }));
    expect(valueOf(await history(session, { action: 'latest' }))).toMatchObject({ position: 30, atLatest: true });
    expect(session.board.leds.value).toBe(10);
  });

  it('finds a step backward by default, and forward when asked', async () => {
    const session = await counted();
    // OUT（0x0002）は 3・6・…・30 番目のステップ。今の位置（30）そのものは見ない。
    const found = valueOf(await history(session, { action: 'find', query: { kind: 'pc', address: 0x0002 } }));
    expect(found).toMatchObject({ found: true, position: 27 });
    expect(found.step?.pc).toBe(0x0002);
    expect(valueOf(await history(session, { action: 'find', query: { kind: 'pc', address: 0x0002 } })).position).toBe(24);
    const forward = valueOf(
      await history(session, { action: 'find', query: { kind: 'io', direction: 'out', port: 0x10 }, direction: 'forward' }),
    );
    expect(forward).toMatchObject({ found: true, position: 27 });
  });

  it('finds by memory, register and interrupt', async () => {
    const session = await sessionWith(`
        ORG  0x0000
        LD   A,1
        LD   (0x8001),A
        LD   (0x8002),A
        LD   B,A
        HALT
`);
    valueOf(await run(session, { maxSteps: 10 }));
    // 終わりを省くと、始めの 1 番地だけ（0x8002 への書き込みは当たらない）。
    const memory = valueOf(await history(session, { action: 'find', query: { kind: 'memory', access: 'write', start: 0x8001 } }));
    expect(memory).toMatchObject({ found: true, position: 2 });
    valueOf(await history(session, { action: 'latest' }));
    const range = valueOf(
      await history(session, { action: 'find', query: { kind: 'memory', access: 'write', start: 0x8001, end: 0x8002 } }),
    );
    expect(range).toMatchObject({ found: true, position: 3 });
    valueOf(await history(session, { action: 'latest' }));
    const register = valueOf(await history(session, { action: 'find', query: { kind: 'register', target: 'B' } }));
    expect(register).toMatchObject({ found: true, position: 4 });
    const none = valueOf(await history(session, { action: 'find', query: { kind: 'interrupt', interrupt: 'both' } }));
    expect(none).toMatchObject({ found: false, position: 4 });
  });

  it('finds an accepted interrupt', async () => {
    const session = await sessionWith(ECHO_INTERRUPT);
    valueOf(await step(session, { count: 20 }));
    valueOf(await input(session, { uartText: 'A' }));
    valueOf(await step(session, { count: 7 }));
    const found = valueOf(await history(session, { action: 'find', query: { kind: 'interrupt', interrupt: 'INT' } }));
    expect(found).toMatchObject({ found: true, position: 7 });
    expect(found.step).toMatchObject({ status: 'interrupt', interrupt: 'INT' });
  });

  it('does not move when nothing is found', async () => {
    const session = await counted();
    valueOf(await history(session, { action: 'seek', position: 15 }));
    const before = snapshotOf(session);
    const result = valueOf(await history(session, { action: 'find', query: { kind: 'pc', address: 0x1234 }, direction: 'forward' }));
    expect(result).toMatchObject({ found: false, position: 15 });
    expect(snapshotOf(session)).toBe(before);
    await expectRejected(session, () => history(session, { action: 'find' }), { kind: 'missing-argument', argument: 'query' });
  });

  it('explains the step at a position without moving', async () => {
    const session = await counted();
    valueOf(await history(session, { action: 'seek', position: 20 }));
    const before = snapshotOf(session);
    const result = valueOf(await history(session, { action: 'explain', position: 6 }));
    expect(snapshotOf(session)).toBe(before);
    expect(result).toMatchObject({ position: 20, length: 30 });
    // 同じ位置へ動いて読んだものと同じ。
    valueOf(await history(session, { action: 'seek', position: 6 }));
    const at = session.board.lastStep!;
    expect(result.explained).toEqual({
      position: 6,
      result: stepResultJson(at),
      explanation: explanationJson(explainStep(at, session.board.cpu.getState())),
    });
  });

  it('explains the current position by default, at a past position and at the latest', async () => {
    const session = await counted();
    const latest = valueOf(await history(session, { action: 'explain' }));
    expect(latest.explained?.position).toBe(30);
    expect(latest.explained?.result).toEqual(latest.step);
    expect(latest.explained?.explanation).toMatchObject({ kind: 'instruction' });
    valueOf(await history(session, { action: 'seek', position: 11 }));
    const past = valueOf(await history(session, { action: 'explain' }));
    expect(past).toMatchObject({ position: 11, atLatest: false });
    expect(past.explained?.position).toBe(11);
  });

  it('explains the recorded step at the latest position after an unimplemented opcode', async () => {
    const session = await sessionWith('        ORG  0x0000\n        NOP\n        LD   A,1\n        DB   0xED,0x00\n');
    valueOf(await run(session, { maxSteps: 10 }));
    expect(session.board.lastStep?.status).toBe('unimplemented');
    const result = valueOf(await history(session, { action: 'explain' }));
    expect(result.explained).toMatchObject({ position: 2, result: { status: 'executed', pc: 1 } });
    expect(result.explained?.explanation).toMatchObject({ kind: 'instruction', instruction: { mnemonic: 'LD A,n' } });
    // 同じ答えの `step`（今の位置へ着いたステップ）も、未実装の結果でなく、記録のステップ。
    expect(result).toMatchObject({ position: 2, length: 2, atLatest: true });
    expect(result.step).toEqual(result.explained?.result);
  });

  it.each(['latest', 'back', 'forward'] as const)(
    'returns the recorded step, not the unimplemented result, for %s after an unimplemented opcode',
    async (action) => {
      const session = await sessionWith('        ORG  0x0000\n        NOP\n        LD   A,1\n        DB   0xED,0x00\n');
      valueOf(await run(session, { maxSteps: 10 }));
      expect(session.board.lastStep?.status).toBe('unimplemented');
      const result = valueOf(await history(session, { action }));
      const position = action === 'back' ? 1 : 2;
      expect(result).toMatchObject({ position, step: { status: 'executed', pc: position - 1 } });
    },
  );

  it('returns no step at position 0 when the first opcode is unimplemented', async () => {
    const session = await sessionWith('        ORG  0x0000\n        DB   0xED,0x00\n');
    expect(valueOf(await run(session, { maxSteps: 1 }))).toMatchObject({ steps: 0, stopReason: 'unimplemented', last: { status: 'unimplemented' } });
    expect(session.board.lastStep?.status).toBe('unimplemented');
    for (const action of ['latest', 'back', 'forward'] as const) {
      expect(valueOf(await history(session, { action }))).toMatchObject({ position: 0, length: 0, atLatest: true, step: null });
    }
    expect(valueOf(await history(session, { action: 'seek', position: 0 }))).toMatchObject({ position: 0, step: null });
  });

  it('refuses to explain position 0 or a position outside the record', async () => {
    const session = await counted();
    await expectRejected(session, () => history(session, { action: 'explain', position: 0 }), {
      kind: 'history-range',
      position: 0,
      length: 30,
    });
    await expectRejected(session, () => history(session, { action: 'explain', position: 31 }), {
      kind: 'history-range',
      position: 31,
      length: 30,
    });
    valueOf(await history(session, { action: 'seek', position: 0 }));
    await expectRejected(session, () => history(session, { action: 'explain' }), {
      kind: 'history-range',
      position: 0,
      length: 30,
    });
  });

  it('keeps the state the same after explaining at the latest position', async () => {
    const session = await counted();
    const before = valueOf(await getState(session, { memory: { start: 0, length: 16 } }));
    valueOf(await history(session, { action: 'explain', position: 1 }));
    expect(valueOf(await getState(session, { memory: { start: 0, length: 16 } }))).toEqual(before);
    // 続きは、最新の位置から実行する。
    expect(valueOf(await run(session, { maxSteps: 3 })).board.history).toEqual({ position: 33, length: 33, atLatest: true });
  });
});
