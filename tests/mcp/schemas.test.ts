// ツールの引数の形（docs/architecture.md S2c2-5 (b)・(f)、S2c2-9）: 上限の境目と、範囲・形の誤り。

import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import type { RegisterTarget } from '../../src/core';
import {
  MAX_HISTORY_MOVE,
  MAX_MEMORY_READ_LENGTH,
  MAX_RUN_BREAKPOINTS,
  MAX_RUN_STEPS,
  MAX_RUN_WATCHPOINTS,
  MAX_STEP_COUNT,
} from '../../src/mcp/limits';
import {
  buildShareUrlInput,
  getStateInput,
  historyInput,
  historyQuerySchema,
  inputInput,
  loadProgramInput,
  runInput,
  stepInput,
  watchTargetSchema,
} from '../../src/mcp/schemas';

function accepts(schema: z.ZodType, value: unknown): boolean {
  return schema.safeParse(value).success;
}

describe('z80_step', () => {
  it('takes 1 to MAX_STEP_COUNT steps, 1 by default', () => {
    expect(stepInput.parse({})).toEqual({ count: 1 });
    expect(accepts(stepInput, { count: 1 })).toBe(true);
    expect(accepts(stepInput, { count: MAX_STEP_COUNT })).toBe(true);
    expect(MAX_STEP_COUNT).toBe(1_000);
    for (const count of [0, MAX_STEP_COUNT + 1, 1.5, '1', -1]) {
      expect(accepts(stepInput, { count })).toBe(false);
    }
  });
});

describe('z80_run', () => {
  it('requires maxSteps, 1 to MAX_RUN_STEPS', () => {
    expect(MAX_RUN_STEPS).toBe(10_000_000);
    expect(accepts(runInput, {})).toBe(false);
    expect(accepts(runInput, { maxSteps: 1 })).toBe(true);
    expect(accepts(runInput, { maxSteps: MAX_RUN_STEPS })).toBe(true);
    for (const maxSteps of [0, MAX_RUN_STEPS + 1, 2.5]) {
      expect(accepts(runInput, { maxSteps })).toBe(false);
    }
  });

  it('takes at most MAX_RUN_BREAKPOINTS addresses', () => {
    const addresses = (count: number): number[] => Array.from({ length: count }, (_, index) => index);
    expect(MAX_RUN_BREAKPOINTS).toBe(256);
    expect(accepts(runInput, { maxSteps: 1, breakpoints: addresses(MAX_RUN_BREAKPOINTS) })).toBe(true);
    expect(accepts(runInput, { maxSteps: 1, breakpoints: addresses(MAX_RUN_BREAKPOINTS + 1) })).toBe(false);
    expect(accepts(runInput, { maxSteps: 1, breakpoints: [0xFFFF] })).toBe(true);
    for (const address of [-1, 0x10000, 1.5]) {
      expect(accepts(runInput, { maxSteps: 1, breakpoints: [address] })).toBe(false);
    }
  });

  it('takes at most MAX_RUN_WATCHPOINTS watchpoints', () => {
    const watchpoints = (count: number): unknown[] =>
      Array.from({ length: count }, (_, port) => ({ kind: 'io', direction: 'both', port }));
    expect(MAX_RUN_WATCHPOINTS).toBe(16);
    expect(accepts(runInput, { maxSteps: 1, watchpoints: watchpoints(MAX_RUN_WATCHPOINTS) })).toBe(true);
    expect(accepts(runInput, { maxSteps: 1, watchpoints: watchpoints(MAX_RUN_WATCHPOINTS + 1) })).toBe(false);
  });

  it('takes a DIP switch value of 0 to 255', () => {
    expect(accepts(runInput, { maxSteps: 1, dipSwitch: 0 })).toBe(true);
    expect(accepts(runInput, { maxSteps: 1, dipSwitch: 0xFF })).toBe(true);
    expect(accepts(runInput, { maxSteps: 1, dipSwitch: 0x100 })).toBe(false);
    expect(accepts(runInput, { maxSteps: 1, dipSwitch: -1 })).toBe(false);
  });
});

describe('watchpoints', () => {
  it.each([
    { kind: 'memory', access: 'read', start: 0x8000 },
    { kind: 'memory', access: 'readwrite', start: 0x8000, end: 0x80FF },
    { kind: 'memory', access: 'write', start: 0xFFFF, end: 0xFFFF },
    { kind: 'io', direction: 'in', port: 0xFF },
    { kind: 'interrupt', interrupt: 'both' },
  ])('accepts %o', (target) => {
    expect(accepts(watchTargetSchema, target)).toBe(true);
  });

  it.each([
    { kind: 'memory', access: 'read', start: 0x8001, end: 0x8000 },
    { kind: 'memory', access: 'fetch', start: 0 },
    { kind: 'memory', access: 'read', start: 0x10000 },
    { kind: 'io', direction: 'in', port: 0x100 },
    { kind: 'interrupt', interrupt: 'IRQ' },
    { kind: 'pc', address: 0 },
  ])('refuses %o', (target) => {
    expect(accepts(watchTargetSchema, target)).toBe(false);
  });
});

describe('z80_get_state', () => {
  it('reads 1 to MAX_MEMORY_READ_LENGTH bytes', () => {
    expect(MAX_MEMORY_READ_LENGTH).toBe(4_096);
    expect(accepts(getStateInput, {})).toBe(true);
    expect(accepts(getStateInput, { memory: { start: 0, length: 1 } })).toBe(true);
    expect(accepts(getStateInput, { memory: { start: 0xFFFF, length: MAX_MEMORY_READ_LENGTH } })).toBe(true);
    expect(accepts(getStateInput, { memory: { start: 0, length: 0 } })).toBe(false);
    expect(accepts(getStateInput, { memory: { start: 0, length: MAX_MEMORY_READ_LENGTH + 1 } })).toBe(false);
    expect(accepts(getStateInput, { memory: { start: 0x10000, length: 1 } })).toBe(false);
    expect(accepts(getStateInput, { memory: { length: 1 } })).toBe(false);
  });
});

describe('z80_load_program', () => {
  it('requires a format and the text', () => {
    expect(accepts(loadProgramInput, { format: 'assembly', text: '' })).toBe(true);
    expect(accepts(loadProgramInput, { format: 'intel-hex', text: '' })).toBe(true);
    expect(accepts(loadProgramInput, { format: 'binary', text: '' })).toBe(false);
    expect(accepts(loadProgramInput, { text: '' })).toBe(false);
    expect(accepts(loadProgramInput, { format: 'assembly' })).toBe(false);
  });
});

describe('z80_run', () => {
  it('has no keys argument (keys are set with z80_input)', () => {
    expect(Object.keys(runInput.shape)).not.toContain('keys');
  });
});

describe('z80_input', () => {
  it('takes all four arguments as optional (the tool checks that one is given)', () => {
    expect(accepts(inputInput, {})).toBe(true);
    expect(accepts(inputInput, { uartText: 'A', sendBreak: true, dipSwitch: 0xFF, keys: 0xFF })).toBe(true);
    expect(accepts(inputInput, { dipSwitch: 0x100 })).toBe(false);
    expect(accepts(inputInput, { keys: 0 })).toBe(true);
    expect(accepts(inputInput, { keys: 0x100 })).toBe(false);
    expect(accepts(inputInput, { keys: -1 })).toBe(false);
    expect(accepts(inputInput, { keys: 1.5 })).toBe(false);
    expect(accepts(inputInput, { keys: 'A' })).toBe(false);
    expect(accepts(inputInput, { keys: [4] })).toBe(false);
    expect(accepts(inputInput, { sendBreak: 'yes' })).toBe(false);
  });
});

describe('z80_history', () => {
  it('takes the actions and a count of 1 to MAX_HISTORY_MOVE', () => {
    for (const action of ['back', 'forward', 'seek', 'latest', 'find', 'explain']) {
      expect(accepts(historyInput, { action })).toBe(true);
    }
    expect(accepts(historyInput, { action: 'undo' })).toBe(false);
    expect(MAX_HISTORY_MOVE).toBe(10_000);
    expect(accepts(historyInput, { action: 'back', count: MAX_HISTORY_MOVE })).toBe(true);
    expect(accepts(historyInput, { action: 'back', count: MAX_HISTORY_MOVE + 1 })).toBe(false);
    expect(accepts(historyInput, { action: 'back', count: 0 })).toBe(false);
    expect(accepts(historyInput, { action: 'seek', position: -1 })).toBe(false);
    expect(accepts(historyInput, { action: 'find', direction: 'up' })).toBe(false);
  });

  it('takes every register target of the core', () => {
    const targets: Record<RegisterTarget, true> = {
      A: true, B: true, C: true, D: true, E: true, H: true, L: true, BC: true, DE: true, HL: true,
      IX: true, IY: true, SP: true, 'flag-S': true, 'flag-Z': true, 'flag-H': true, 'flag-PV': true,
      'flag-N': true, 'flag-C': true,
    };
    for (const target of Object.keys(targets)) {
      expect(accepts(historyQuerySchema, { kind: 'register', target })).toBe(true);
    }
    expect(accepts(historyQuerySchema, { kind: 'register', target: 'PC' })).toBe(false);
  });

  it.each([
    { kind: 'pc', address: 0xFFFF },
    { kind: 'memory', access: 'write', start: 0x8000 },
    { kind: 'memory', access: 'read', start: 0x8000, end: 0x8001 },
    { kind: 'io', direction: 'out', port: 0x10 },
    { kind: 'interrupt', interrupt: 'INT' },
  ])('accepts the query %o', (query) => {
    expect(accepts(historyQuerySchema, query)).toBe(true);
  });

  it.each([
    { kind: 'memory', access: 'readwrite', start: 0 },
    { kind: 'memory', access: 'read', start: 2, end: 1 },
    { kind: 'io', direction: 'both', port: 0 },
    { kind: 'pc', address: 0x10000 },
  ])('refuses the query %o', (query) => {
    expect(accepts(historyQuerySchema, query)).toBe(false);
  });
});

describe('z80_build_share_url', () => {
  it.each(['https://example.com/', 'http://localhost:5173/z80-lens/', 'https://example.com/app?x=1'])(
    'accepts the base %s',
    (baseUrl) => {
      expect(accepts(buildShareUrlInput, { source: '', baseUrl })).toBe(true);
    },
  );

  it.each(['https://example.com/#x', 'ftp://example.com/', 'example.com', '', 'javascript:alert(1)'])(
    'refuses the base %s',
    (baseUrl) => {
      expect(accepts(buildShareUrlInput, { source: '', baseUrl })).toBe(false);
    },
  );

  // 対になっていないサロゲートは、URL の符号化（UTF-8）で置き換え文字になり、開いた人に別のソースが届く。
  it.each([
    ['a lone high surrogate', '; \uD800'],
    ['a lone low surrogate', '\uDC00 ;'],
    ['a reversed pair', '\uDE00\uD83D'],
    ['a high surrogate before another character', '\uD83Dx'],
  ])('refuses a source with %s', (_label, source) => {
    expect(accepts(buildShareUrlInput, { source })).toBe(false);
  });

  it.each([
    ['a surrogate pair', '; \uD83D\uDE00'],
    ['the replacement character itself', '; \uFFFD'],
    ['Japanese text and control characters', '; 日本語\t\r\n\u0000'],
  ])('accepts a source with %s', (_label, source) => {
    expect(accepts(buildShareUrlInput, { source })).toBe(true);
  });
});

describe('z80_history input', () => {
  it('tells the position range of each action (explain starts at 1)', () => {
    const description = historyInput.shape.position.description ?? '';
    expect(description).toContain('For seek (required): a history position, 0 to length.');
    expect(description).toContain('For explain: 1 to length');
  });
});

describe('JSON Schema', () => {
  it('turns every input into an object schema', () => {
    for (const schema of [stepInput, runInput, getStateInput, historyInput, buildShareUrlInput, inputInput]) {
      expect(z.toJSONSchema(schema)).toMatchObject({ type: 'object' });
    }
  });
});
