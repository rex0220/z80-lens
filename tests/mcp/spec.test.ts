// z80_get_board_spec の中身（docs/architecture.md S2c2-5 (f)・S2c2-9）: core の定数と同じ値、README の
// 「アセンブラの注意点」と同じ例、例をアセンブルした結果。

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import {
  Board,
  CPU_STATE_KEYS,
  DEFAULT_HISTORY_CAPACITY,
  INTERRUPT_BUS_VALUE,
  PORT_DIP_SWITCH,
  PORT_KEY_INPUT,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  SEVEN_SEGMENT_DIGIT_COUNT,
  STANDARD_MEMORY_MAP,
  UART_BREAK_CHARACTER,
  UART_DEFAULT_RX_CAPACITY,
  UART_DEFAULT_TX_CAPACITY,
  screenAddressOf,
  screenMaskOf,
} from '../../src/core';
import { TOOL_ERROR_KINDS } from '../../src/mcp/errors';
import * as limits from '../../src/mcp/limits';
import { ASSEMBLER_ERROR_EXAMPLE, ASSEMBLER_NOTES, BOARD_SPEC } from '../../src/mcp/spec';
import { getBoardSpec } from '../../src/mcp/tools/get-board-spec';
import { inlineCode, sections } from '../helpers/markdown';
import { valueOf } from './helpers';

const ROOT = path.resolve(import.meta.dirname, '../..');

/** 結果を、JSON で往復させた形で読む（クライアントが受け取る形）。 */
function specJson(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(BOARD_SPEC)) as Record<string, unknown>;
}

describe('z80_get_board_spec', () => {
  it('returns the spec, unchanged by a JSON round trip', async () => {
    const spec = valueOf(await getBoardSpec());
    expect(spec).toBe(BOARD_SPEC);
    expect(JSON.parse(JSON.stringify(spec))).toEqual(spec);
  });

  it('takes the memory map from the board', () => {
    expect(specJson().memoryMap).toEqual(
      STANDARD_MEMORY_MAP.map((region) => ({
        start: region.start,
        end: region.start + region.size - 1,
        size: region.size,
        kind: region.kind,
        name: region.name,
      })),
    );
  });

  it('lists every port that has a device', () => {
    const ports = (specJson().ports as { port: number }[]).map((entry) => entry.port);
    const board = new Board();
    const devicePorts = [board.uart, board.leds, board.dip, board.sevenSegment, board.keys].flatMap((device) => [...device.ports]);
    expect(ports).toEqual(devicePorts);
    expect(ports).toEqual([
      PORT_UART_DATA,
      PORT_UART_STATUS,
      PORT_LED,
      PORT_DIP_SWITCH,
      ...Array.from({ length: SEVEN_SEGMENT_DIGIT_COUNT }, (_, digit) => PORT_SEVEN_SEGMENT_BASE + digit),
      PORT_KEY_INPUT,
    ]);
  });

  it('reads 0xFF from a port with no readable device', () => {
    const board = new Board();
    for (const port of [PORT_LED, PORT_SEVEN_SEGMENT_BASE, 0x21, 0x7F]) {
      expect(board.io.read(port)).toBe(0xFF);
    }
    expect((specJson().portNotes as string[])[0]).toContain('0xFF');
  });

  it('matches the core constants', () => {
    const spec = specJson();
    expect(spec.uart).toMatchObject({
      rxCapacity: UART_DEFAULT_RX_CAPACITY,
      txCapacity: UART_DEFAULT_TX_CAPACITY,
      breakCharacter: UART_BREAK_CHARACTER,
    });
    expect(spec.sevenSegment).toMatchObject({ firstPort: PORT_SEVEN_SEGMENT_BASE, digitCount: SEVEN_SEGMENT_DIGIT_COUNT });
    expect(spec.interrupts).toMatchObject({ busValue: INTERRUPT_BUS_VALUE });
    expect(spec.history).toMatchObject({ capacity: DEFAULT_HISTORY_CAPACITY });
    expect((spec.cpu as { registers: { key: string }[] }).registers.map((register) => register.key)).toEqual([
      ...CPU_STATE_KEYS,
    ]);
    expect(spec.errorKinds).toEqual([...TOOL_ERROR_KINDS]);
  });

  // 値は、要件の決まり（ステータスの bit0・bit1・bit2、制御の bit0・bit1・bit2、7 セグの bit0=a 〜 bit6=g・bit7=DP）を
  // じかに書く。名前とマスクの組が入れ替わると、AI のクライアントが誤ったプログラムを書く。
  it('gives the UART and 7-segment bits of the requirements, and the board behaves so', () => {
    const spec = specJson();
    type Bit = { readonly mask: number; readonly name: string };
    const status = (spec.ports as { port: number; readBits?: Bit[]; writeBits?: Bit[] }[]).find(({ port }) => port === PORT_UART_STATUS);
    const pairs = (bits: readonly Bit[] | undefined) => (bits ?? []).map(({ mask, name }) => [mask, name]);
    expect(pairs(status?.readBits)).toEqual([
      [0x01, 'RX_READY'],
      [0x02, 'TX_READY'],
      [0x04, 'BREAK'],
    ]);
    expect(pairs(status?.writeBits)).toEqual([
      [0x01, 'CLEAR_RX'],
      [0x02, 'CLEAR_BREAK'],
      [0x04, 'RX_INTERRUPT_ENABLE'],
    ]);
    expect((spec.sevenSegment as { segments: Record<string, number> }).segments).toEqual({
      a: 0x01,
      b: 0x02,
      c: 0x04,
      d: 0x08,
      e: 0x10,
      f: 0x20,
      g: 0x40,
      dp: 0x80,
    });

    // 仕様の名前で引いたマスクで、本物のボードがそのとおりに動く。
    const mask = (bits: readonly Bit[] | undefined, name: string): number => (bits ?? []).find((bit) => bit.name === name)?.mask ?? -1;
    const read = (name: string) => mask(status?.readBits, name);
    const write = (name: string) => mask(status?.writeBits, name);
    const board = new Board();
    expect(board.io.read(PORT_UART_STATUS)).toBe(read('TX_READY'));
    board.uart.receive([0x41]);
    expect(board.io.read(PORT_UART_STATUS)).toBe(read('TX_READY') | read('RX_READY'));
    board.uart.sendBreak();
    expect(board.io.read(PORT_UART_STATUS)).toBe(read('TX_READY') | read('RX_READY') | read('BREAK'));
    board.io.write(PORT_UART_STATUS, write('CLEAR_BREAK'));
    expect(board.io.read(PORT_UART_STATUS)).toBe(read('TX_READY') | read('RX_READY'));
    board.io.write(PORT_UART_STATUS, write('CLEAR_RX'));
    expect(board.io.read(PORT_UART_STATUS)).toBe(read('TX_READY'));
    expect(board.uart.getState().rxInterruptEnabled).toBe(false);
    board.io.write(PORT_UART_STATUS, write('RX_INTERRUPT_ENABLE'));
    expect(board.uart.getState().rxInterruptEnabled).toBe(true);

    // 7 セグ: 仕様のポートと桁の順（初めのポートが左端）、仕様のセグメントのマスク（DP の 0x80 も）を、4 桁の
    // それぞれに書き、その桁だけがその値になる。
    const sevenSegment = spec.sevenSegment as { firstPort: number; digitCount: number; segments: Record<string, number> };
    expect(sevenSegment.digitCount).toBe(4);
    for (let digit = 0; digit < sevenSegment.digitCount; digit++) {
      for (const segmentMask of Object.values(sevenSegment.segments)) {
        const fresh = new Board();
        fresh.io.write(sevenSegment.firstPort + digit, segmentMask);
        const expected = [0, 0, 0, 0];
        expected[digit] = segmentMask;
        expect([...fresh.sevenSegment.getState().digits]).toEqual(expected);
      }
    }
    // 桁の順を言葉で伝えるところ（クライアントが読む文と、ポートの名前の桁の番号）も、ボードと同じ向き。
    expect((spec.sevenSegment as { order: string }).order).toBe('Digit 0 (the first port) is the leftmost.');
    const portNames = new Map((spec.ports as { port: number; name: string }[]).map((entry) => [entry.port, entry.name]));
    expect([0x12, 0x13, 0x14, 0x15].map((port) => portNames.get(port))).toEqual([
      '7-segment digit 0',
      '7-segment digit 1',
      '7-segment digit 2',
      '7-segment digit 3',
    ]);
    expect(sevenSegment.firstPort).toBe(0x12);
    const all = new Board();
    all.io.write(sevenSegment.firstPort, 0xFF);
    expect(all.sevenSegment.getState().digits[0]).toBe(Object.values(sevenSegment.segments).reduce((sum, each) => sum | each, 0));
  });

  // キーと画面（docs/architecture.md S3a-6）。値は、要件の決まり（bit0〜3 = 上・下・左・右、bit4〜7 = A〜D。
  // 画面は 0xF000 から 128 × 64、1 行 16 バイト、MSB が左）をじかに書く。
  it('gives the keys of the requirements, and the board behaves so', () => {
    const spec = specJson();
    const keys = spec.keys as { port: number; keys: { mask: number; name: string }[]; notes: string[] };
    expect(keys.port).toBe(0x20);
    expect(keys.port).toBe(PORT_KEY_INPUT);
    expect(keys.keys.map(({ mask, name }) => [mask, name])).toEqual([
      [0x01, 'UP'],
      [0x02, 'DOWN'],
      [0x04, 'LEFT'],
      [0x08, 'RIGHT'],
      [0x10, 'A'],
      [0x20, 'B'],
      [0x40, 'C'],
      [0x80, 'D'],
    ]);
    // 仕様のポートとマスクで、本物のボードがそのとおりに動く（読むだけ。書いても変わらない。割り込みは出ない）。
    const board = new Board();
    expect(board.io.read(keys.port)).toBe(0x00);
    for (const { mask } of keys.keys) {
      board.keys.setValue(mask);
      expect(board.io.read(keys.port)).toBe(mask);
      board.io.write(keys.port, 0x00);
      expect(board.io.read(keys.port)).toBe(mask);
      expect(board.uart.interruptRequested).toBe(false);
    }
    // Reset と読み込みで残る（仕様の文のとおり）。
    board.reset();
    expect(board.io.read(keys.port)).toBe(0x80);
    board.loadProgram({ segments: [{ address: 0, bytes: Uint8Array.of(0x76) }], entry: 0 });
    expect(board.io.read(keys.port)).toBe(0x80);
    expect(keys.notes.join(' ')).toContain('Reset and loading a program keep the keys.');
    expect((spec.cpu as { reset: string }).reset).toContain('Memory, the DIP switches and the keys are kept.');
    expect((spec.history as { notes: string[] }).notes.join(' ')).toContain('UART input, Break, DIP switch and key changes are errors');
    const port = (spec.ports as { port: number; name: string; read: string | null; write: string | null }[]).find(
      (entry) => entry.port === keys.port,
    );
    expect(port).toEqual({ port: 0x20, name: 'Key input', read: 'Bit n is 1 while key n is held (see keys).', write: null });
  });

  it('gives the screen of the requirements, and the board behaves so', () => {
    const spec = specJson();
    const screen = spec.screen as {
      start: number;
      end: number;
      size: number;
      width: number;
      height: number;
      bytesPerRow: number;
      bitOrder: string;
      addressOf: string;
      notes: string[];
    };
    expect(screen).toMatchObject({ start: 0xF000, end: 0xF3FF, size: 1024, width: 128, height: 64, bytesPerRow: 16 });
    expect(screen.width).toBe(SCREEN_WIDTH);
    expect(screen.height).toBe(SCREEN_HEIGHT);
    expect(screen.bitOrder).toBe('Bit 7 of a byte is its leftmost dot. A 1 bit is a lit dot.');
    expect(screen.addressOf).toBe('The dot (x, y) is at address start + y * bytesPerRow + (x >> 3), mask 0x80 >> (x & 7).');
    // 仕様の式と値で計算した番地とマスクが、core の決まりと同じ（四隅と、バイトの境目）。
    for (const [x, y] of [[0, 0], [127, 0], [0, 63], [127, 63], [7, 1], [8, 1], [64, 32]] as const) {
      expect(screen.start + y * screen.bytesPerRow + (x >> 3)).toBe(screenAddressOf(x, y));
      expect(0x80 >> (x & 7)).toBe(screenMaskOf(x));
    }
    expect(screen.start + screen.height * screen.bytesPerRow - 1).toBe(screen.end);
    expect(screen.width).toBe(screen.bytesPerRow * 8);
    // ふつうの RAM の中にあり、1 回の z80_get_state で読める。
    const ram = (spec.memoryMap as { start: number; end: number; kind: string }[]).find(
      (region) => region.start <= screen.start && screen.end <= region.end,
    );
    expect(ram?.kind).toBe('ram');
    expect(screen.size).toBeLessThanOrEqual(limits.MAX_MEMORY_READ_LENGTH);
    expect(screen.notes).toContain('Read it with z80_get_state (memory: start 61440, length 1024).');
    expect((spec.memoryNotes as string[]).at(-1)).toBe('The screen is part of the RAM (see screen).');
    const board = new Board();
    expect(board.memory.write(screen.start, 0x80)).toBe('written');
    expect(board.memory.write(screen.end, 0x01)).toBe('written');
    expect([board.memory.peek(screen.start), board.memory.peek(screen.end)]).toEqual([0x80, 0x01]);
  });

  it('lists the error kinds of the design (S2c2-5 (c))', () => {
    expect(specJson().errorKinds).toEqual([
      'no-program',
      'assemble-failed',
      'intel-hex-invalid',
      'too-large',
      'past-position',
      'uart-input-not-ascii',
      'uart-input-overflow',
      'memory-range',
      'history-range',
      'missing-argument',
      'share-failed',
    ]);
  });

  it('lists every tool limit', () => {
    expect(specJson().limits).toEqual({
      stepCount: limits.MAX_STEP_COUNT,
      runMaxSteps: limits.MAX_RUN_STEPS,
      runBreakpoints: limits.MAX_RUN_BREAKPOINTS,
      runWatchpoints: limits.MAX_RUN_WATCHPOINTS,
      memoryReadLength: limits.MAX_MEMORY_READ_LENGTH,
      historyMove: limits.MAX_HISTORY_MOVE,
      uartOutputBytes: limits.MAX_UART_OUTPUT_BYTES,
      assemblySourceBytes: limits.MAX_ASSEMBLY_SOURCE_BYTES,
      intelHexBytes: limits.MAX_INTEL_HEX_BYTES,
    });
  });

  it('is plain English text', () => {
    // 説明の文は英語（docs/architecture.md S2c2-11 の 3）。日本語の文字が入っていない。
    expect(JSON.stringify(BOARD_SPEC)).toMatch(/^[\x20-\x7E]*$/);
  });
});

// ---------------------------------------------------------------------------
// アセンブラの注意点
// ---------------------------------------------------------------------------

/** 例の行（複数の行の例は分ける）。 */
const EXAMPLE_LINES = ASSEMBLER_NOTES.flatMap((note) => [...note.valid, ...note.invalid]).flatMap((example) =>
  example.split('\n'),
);

/** README の節の、例でないコードの語（説明の中の命令の名前）。 */
const NOT_EXAMPLES = new Set(['DUP', 'DB', 'DW', 'EQU', '=', ':=', '.BLOCK', '.IFDEF', '.IFNDEF']);

function assemblerSection(file: string, heading: string): string {
  const section = sections(readFileSync(path.join(ROOT, file), 'utf8')).find((text) => text.startsWith(`${heading}\n`));
  if (section === undefined) {
    throw new Error(`${file}: no "## ${heading}"`);
  }
  return section;
}

describe.each([
  ['README.md', 'Assembler notes'],
  ['README.ja.md', 'アセンブラの注意点'],
])('the assembler notes in %s', (file, heading) => {
  it('show the same examples and error message as the spec', () => {
    const shown = new Set(inlineCode(assemblerSection(file, heading)).filter((code) => !NOT_EXAMPLES.has(code)));
    expect([...shown].sort()).toEqual([...new Set([...EXAMPLE_LINES, ASSEMBLER_ERROR_EXAMPLE])].sort());
  });
});

/** 例を、ソースの行にする（`EQU` の行は名前を 1 桁目に、ほかは字下げ）。 */
function sourceOf(example: string): string {
  const lines = example.split('\n').map((line) => (/\sEQU\s/.test(line) ? line : `        ${line}`));
  return ['        ORG  0x4000', 'L1:     NOP', ...lines, ''].join('\n');
}

/** 例の最後の行の、ソースの中の行番号（1 始まり）。 */
function lastLineOf(example: string): number {
  return 2 + example.split('\n').length;
}

describe('the assembler note examples', () => {
  const assembler = createAsm80Adapter();

  it.each(ASSEMBLER_NOTES.flatMap((note) => note.valid))('%s assembles', async (example) => {
    const result = await assembler.assemble(sourceOf(example));
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it.each(ASSEMBLER_NOTES.flatMap((note) => note.invalid))('%s is an error on its last line', async (example) => {
    const result = await assembler.assemble(sourceOf(example));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((error) => error.line)).toContain(lastLineOf(example));
    }
  });

  it('keep every multi-line example valid up to its last line', async () => {
    for (const example of ASSEMBLER_NOTES.flatMap((note) => note.invalid).filter((text) => text.includes('\n'))) {
      const head = example.split('\n').slice(0, -1).join('\n');
      const result = await assembler.assemble(sourceOf(head));
      expect(result.ok ? [] : result.errors).toEqual([]);
    }
  });
});
