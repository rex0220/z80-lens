// ボードの値を JSON の値に直す（docs/architecture.md S2c2-5 (a)・S2c2-9）: 全命令の `StepResult` と解説が、
// JSON で往復しても変わらない。core の項目を落とさない。

import { describe, expect, it } from 'vitest';
import { Board, CPU_STATE_KEYS, FLAG_C, FLAG_H, FLAG_N, FLAG_PV, FLAG_S, FLAG_Z, WatchSet, runBatch } from '../../src/core';
import type { StepResult } from '../../src/core';
import { explainStep } from '../../src/explain';
import {
  boardSummaryJson,
  cpuStateJson,
  explanationJson,
  flagsJson,
  hexOf,
  stepResultJson,
  toJsonValue,
  watchHitJson,
} from '../../src/mcp/json';
import { sweepTable } from '../helpers/explain-sweep';

/** JSON で往復させた値。 */
function roundTrip(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

/** `undefined` を null にした写し（JSON の値への直し方の、別の書き方）。 */
function nullified(value: unknown): unknown {
  if (value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map(nullified);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, nullified(item)]));
  }
  return value;
}

describe('toJsonValue', () => {
  it('turns undefined into null and keeps the shape', () => {
    expect(toJsonValue({ a: undefined, b: [1, undefined, 'x'], c: { d: true } })).toEqual({
      a: null,
      b: [1, null, 'x'],
      c: { d: true },
    });
    expect(toJsonValue(undefined)).toBeNull();
  });

  it('turns typed arrays into arrays of numbers', () => {
    expect(toJsonValue({ bytes: new Uint8Array([1, 2, 0xFF]) })).toEqual({ bytes: [1, 2, 0xFF] });
  });

  it('keeps an object that appears twice, but not a cycle', () => {
    const shared = { x: 1 };
    expect(toJsonValue([shared, shared])).toEqual([{ x: 1 }, { x: 1 }]);
    const cycle: { self?: unknown } = {};
    cycle.self = cycle;
    expect(() => toJsonValue(cycle)).toThrow(/circular/);
  });

  it.each([
    ['a function', () => 0],
    ['a Map', new Map()],
    ['a Set', new Set()],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a bigint', 1n],
    ['a symbol', Symbol('x')],
    ['a Date', new Date(0)],
  ])('refuses %s', (_name, value) => {
    expect(() => toJsonValue({ value })).toThrow(TypeError);
  });
});

describe('stepResultJson and explanationJson', () => {
  const swept = sweepTable(4);

  it('cover every instruction in the table', () => {
    expect(swept.length).toBeGreaterThan(1_000);
  });

  it('keep every StepResult field, and survive a JSON round trip', () => {
    for (const { step } of swept) {
      const json = stepResultJson(step);
      expect(Object.keys(json).sort()).toEqual(Object.keys(step).sort());
      expect(roundTrip(json)).toEqual(json);
      expect(json).toEqual(nullified(step));
    }
  });

  it('keep the explanation, and survive a JSON round trip', () => {
    for (const { explanation } of swept) {
      const json = explanationJson(explanation);
      expect(roundTrip(json)).toEqual(json);
      expect(json).toEqual(nullified(explanation));
    }
  });

  it('handle interrupt, halted and unimplemented steps', () => {
    const board = new Board();
    // EI; HALT; DB 0xED,0x00（未実装の並び）は、割り込みの後に置く。
    board.loadProgram({ segments: [{ address: 0, bytes: [0xED, 0x56, 0xFB, 0x76] }], entry: 0 });
    board.uart.write(0x01, 0x04);
    const results: StepResult[] = [];
    for (let index = 0; index < 3; index++) {
      results.push(board.step());
    }
    results.push(board.step()); // HALT 中の 1 サイクル
    board.uart.receive(0x41);
    results.push(board.step()); // 割り込みの受け付け
    board.loadProgram({ segments: [{ address: 0, bytes: [0xED, 0x00] }], entry: 0 });
    results.push(board.step());
    expect(results.map((result) => result.status)).toEqual([
      'executed',
      'executed',
      'executed',
      'halted',
      'interrupt',
      'unimplemented',
    ]);
    for (const result of results) {
      const json = stepResultJson(result);
      expect(json).toEqual(nullified(result));
      const explanation = explanationJson(explainStep(result, board.cpu.getState()));
      expect(roundTrip(explanation)).toEqual(explanation);
    }
  });
});

describe('the board values', () => {
  it('cpuStateJson keeps every CpuState field in order', () => {
    const board = new Board();
    const state = board.cpu.getState();
    const json = cpuStateJson(state);
    expect(Object.keys(json)).toEqual([...CPU_STATE_KEYS]);
    expect(json).toEqual(state);
  });

  it('flagsJson reads each flag bit', () => {
    expect(flagsJson(0)).toEqual({ S: false, Z: false, H: false, PV: false, N: false, C: false });
    expect(flagsJson(0xFF)).toEqual({ S: true, Z: true, H: true, PV: true, N: true, C: true });
    for (const [name, bit] of [['S', FLAG_S], ['Z', FLAG_Z], ['H', FLAG_H], ['PV', FLAG_PV], ['N', FLAG_N], ['C', FLAG_C]] as const) {
      const flags = flagsJson(bit) as Record<string, boolean>;
      expect(Object.entries(flags).filter(([, on]) => on).map(([key]) => key)).toEqual([name]);
    }
  });

  it('watchHitJson keeps every WatchHit field', () => {
    const board = new Board();
    board.loadProgram({ segments: [{ address: 0, bytes: [0x3E, 0x12, 0x32, 0x00, 0x80] }], entry: 0 });
    const summary = runBatch(board, {
      maxSteps: 10,
      watchpoints: new WatchSet([{ kind: 'memory', access: 'write', start: 0x8000, end: 0x8000 }]),
    });
    const hit = summary.watch;
    expect(hit).toBeDefined();
    if (hit !== undefined) {
      const json = watchHitJson(hit);
      expect(Object.keys(json).sort()).toEqual(Object.keys(hit).sort());
      expect(json).toEqual({ index: 0, access: 'write', address: 0x8000, value: 0x12, writeStatus: 'written' });
    }
  });

  it('boardSummaryJson reads the board', () => {
    const board = new Board();
    board.loadProgram({ segments: [{ address: 0x10, bytes: [0x00, 0x76] }], entry: 0x10 });
    board.step();
    board.step();
    expect(boardSummaryJson(board)).toEqual({
      pc: 0x12,
      halted: true,
      history: { position: 2, length: 2, atLatest: true },
      totalSteps: 2,
      totalTStates: 8,
    });
  });

  it('hexOf writes two upper-case digits per byte', () => {
    expect(hexOf([0x00, 0x0A, 0xFF, 0x3c])).toBe('000AFF3C');
    expect(hexOf(new Uint8Array())).toBe('');
  });
});
