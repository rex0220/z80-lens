// `z80_get_board_spec` の中身（docs/architecture.md S2c2-5 (f)）。値は core の定数から作る。
//
// アセンブラの注意点は、ルートの README の「Assembler notes」（日本語は「アセンブラの注意点」）と同じ中身を、
// 規則・書ける例・誤りになる例で持つ（テストで README と突き合わせ、例をアセンブルして確かめる）。

import {
  CPU_STATE_KEYS,
  DEFAULT_HISTORY_CAPACITY,
  INTERRUPT_BUS_VALUE,
  KEY_A,
  KEY_B,
  KEY_C,
  KEY_D,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_UP,
  PORT_DIP_SWITCH,
  PORT_KEY_INPUT,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  REGISTER_LABELS,
  SCREEN_BYTES_PER_ROW,
  SCREEN_HEIGHT,
  SCREEN_SIZE,
  SCREEN_START,
  SCREEN_WIDTH,
  SEGMENT_A,
  SEGMENT_B,
  SEGMENT_C,
  SEGMENT_D,
  SEGMENT_DP,
  SEGMENT_E,
  SEGMENT_F,
  SEGMENT_G,
  SEVEN_SEGMENT_DIGIT_COUNT,
  STANDARD_MEMORY_MAP,
  UART_BREAK_CHARACTER,
  UART_CONTROL_CLEAR_BREAK,
  UART_CONTROL_CLEAR_RX,
  UART_CONTROL_RX_INTERRUPT_ENABLE,
  UART_DEFAULT_RX_CAPACITY,
  UART_DEFAULT_TX_CAPACITY,
  UART_STATUS_BREAK,
  UART_STATUS_RX_READY,
  UART_STATUS_TX_READY,
} from '../core';
import { TOOL_ERROR_KINDS } from './errors';
import type { JsonObject } from './json';
import {
  MAX_ASSEMBLY_SOURCE_BYTES,
  MAX_HISTORY_MOVE,
  MAX_INTEL_HEX_BYTES,
  MAX_MEMORY_READ_LENGTH,
  MAX_RUN_BREAKPOINTS,
  MAX_RUN_STEPS,
  MAX_RUN_WATCHPOINTS,
  MAX_STEP_COUNT,
  MAX_UART_OUTPUT_BYTES,
} from './limits';

/** I/O で、デバイスの無いポートと、読めないデバイスのポートを読んだときの値。 */
const OPEN_BUS_VALUE = 0xFF;

/** アセンブラの注意点 1 つ。例は、ソースの 1 行（複数の行は `\n` で区切る）。 */
export type AssemblerNote = {
  readonly rule: string;
  /** 書ける例。 */
  readonly valid: readonly string[];
  /** 誤りになる例（どれも、最後の行が誤り）。 */
  readonly invalid: readonly string[];
};

export const ASSEMBLER_NOTES: readonly AssemblerNote[] = Object.freeze([
  {
    rule: 'Write a binary number as 1010B or %1010, and an octal number as 17Q or 17O. A 0b or 0o prefix, a digit outside the base, and a fraction are errors (if the source has .PRAGMA FLOAT anywhere, and no ROUNDFLOAT, a fraction is allowed in DF, DFF and DFZXS data and in the value of EQU, = and :=).',
    valid: ['LD A,1010B', 'LD A,%1010', 'LD A,17Q'],
    invalid: ['LD A,0b1010', 'LD A,0o17', 'LD A,12B', 'LD A,1.5'],
  },
  {
    rule: 'Write a bit number in decimal, 0-7.',
    valid: ['BIT 7,A'],
    invalid: ['BIT 0x07,A', 'BIT 1+1,A', 'BIT 8,A'],
  },
  {
    rule: 'Use DUP only as the whole operand list of DB / DW, not in an instruction or in a macro argument.',
    valid: ['DB 3 DUP (1)', 'DW 2 DUP (0x1234)'],
    invalid: ['DB 5,2 DUP (3)'],
  },
  {
    rule: 'Write the RST and IM operands as a number, not an expression.',
    valid: ['RST 38h', 'IM 2'],
    invalid: ['RST 7*8', 'IM 1+1'],
  },
  {
    rule: 'Do not put parentheses around a jump or call target value.',
    valid: ['JP 0x1234'],
    invalid: ['JP (0x1234)', 'CALL (0x1234)', 'JR (L1)'],
  },
  {
    rule: 'Write an I/O port operand in parentheses.',
    valid: ['IN A,(3)', 'OUT (3),A'],
    invalid: ['IN A,3', 'OUT 3,A'],
  },
  {
    rule: 'Parentheses in an operand must balance.',
    valid: [],
    invalid: ['LD A,('],
  },
  {
    rule: 'An index offset must not be empty.',
    valid: [],
    invalid: ['LD A,(IX+)'],
  },
  {
    rule: 'Do not put a constant named like a register inside parentheses with spaces.',
    valid: [],
    invalid: ['HL EQU 42\nLD A,( HL )'],
  },
] satisfies AssemblerNote[]);

/** アセンブラの誤りの文の例（README と同じ）。 */
export const ASSEMBLER_ERROR_EXAMPLE = 'Operands not understood (the assembler produced SRL A)';

function bitsOf(entries: readonly (readonly [number, string, string])[]): JsonObject[] {
  return entries.map(([mask, name, meaning]) => ({ mask, name, meaning }));
}

/** `z80_get_board_spec` の結果。 */
export const BOARD_SPEC: JsonObject = Object.freeze({
  cpu: {
    name: 'Z80',
    registers: CPU_STATE_KEYS.map((key) => ({ key, label: REGISTER_LABELS[key] })),
    reset: 'Reset sets every register to its reset value and PC to the program entry. Memory, the DIP switches and the keys are kept.',
    timing: 'No real-time pacing. Time is counted in T-states.',
  },
  memoryMap: STANDARD_MEMORY_MAP.map((region) => ({
    start: region.start,
    end: region.start + region.size - 1,
    size: region.size,
    kind: region.kind,
    name: region.name ?? region.kind,
  })),
  memoryNotes: [
    'The CPU cannot write ROM. Loading a program writes ROM too, like burning it.',
    'Loading a program clears all memory first.',
    'The screen is part of the RAM (see screen).',
  ],
  ports: ([
    { port: PORT_UART_DATA, name: 'UART data', read: 'Take one byte from the receive FIFO (0x00 when empty).', write: 'Send one byte.' },
    {
      port: PORT_UART_STATUS,
      name: 'UART status / control',
      read: 'Status bits (reading changes nothing).',
      write: 'Control bits.',
      readBits: bitsOf([
        [UART_STATUS_RX_READY, 'RX_READY', 'The receive FIFO is not empty.'],
        [UART_STATUS_TX_READY, 'TX_READY', 'Always 1 (sending never waits).'],
        [UART_STATUS_BREAK, 'BREAK', 'Break was received.'],
      ]),
      writeBits: bitsOf([
        [UART_CONTROL_CLEAR_RX, 'CLEAR_RX', '1 empties the receive FIFO.'],
        [UART_CONTROL_CLEAR_BREAK, 'CLEAR_BREAK', '1 clears the Break flag.'],
        [UART_CONTROL_RX_INTERRUPT_ENABLE, 'RX_INTERRUPT_ENABLE', 'Kept as written. 1 requests INT while the receive FIFO is not empty.'],
      ]),
    },
    { port: PORT_LED, name: 'LED array', read: null, write: 'Bit n lights LED n (1 = on).' },
    { port: PORT_DIP_SWITCH, name: 'DIP switch', read: 'Bit n is switch n (1 = on).', write: null },
    ...Array.from({ length: SEVEN_SEGMENT_DIGIT_COUNT }, (_, digit) => ({
      port: PORT_SEVEN_SEGMENT_BASE + digit,
      name: `7-segment digit ${digit}`,
      read: null,
      write: 'Segment bits of this digit (see sevenSegment).',
    })),
    { port: PORT_KEY_INPUT, name: 'Key input', read: 'Bit n is 1 while key n is held (see keys).', write: null },
  ] satisfies JsonObject[]) as JsonObject[],
  portNotes: [
    `Reading a port with no device, or a write-only device, returns 0x${OPEN_BUS_VALUE.toString(16).toUpperCase()}.`,
    'Writing a port with no device, or a read-only device, does nothing.',
  ],
  uart: {
    rxCapacity: UART_DEFAULT_RX_CAPACITY,
    txCapacity: UART_DEFAULT_TX_CAPACITY,
    breakCharacter: UART_BREAK_CHARACTER,
    notes: [
      'Break sets the Break flag and puts 0x03 in the receive FIFO.',
      'Characters sent to the CPU are bytes 0x00-0x7F, unchanged (no newline conversion).',
      `UART output is returned as text with one character per byte (U+0000-U+00FF), at most ${MAX_UART_OUTPUT_BYTES} bytes per call.`,
    ],
  },
  sevenSegment: {
    firstPort: PORT_SEVEN_SEGMENT_BASE,
    digitCount: SEVEN_SEGMENT_DIGIT_COUNT,
    order: 'Digit 0 (the first port) is the leftmost.',
    segments: { a: SEGMENT_A, b: SEGMENT_B, c: SEGMENT_C, d: SEGMENT_D, e: SEGMENT_E, f: SEGMENT_F, g: SEGMENT_G, dp: SEGMENT_DP },
  },
  keys: {
    port: PORT_KEY_INPUT,
    keys: bitsOf([
      [KEY_UP, 'UP', 'Up.'],
      [KEY_DOWN, 'DOWN', 'Down.'],
      [KEY_LEFT, 'LEFT', 'Left.'],
      [KEY_RIGHT, 'RIGHT', 'Right.'],
      [KEY_A, 'A', 'Button A.'],
      [KEY_B, 'B', 'Button B.'],
      [KEY_C, 'C', 'Button C.'],
      [KEY_D, 'D', 'Button D.'],
    ]),
    notes: [
      'A bit is 1 while that key is held. Reading the port changes nothing, and no key causes an interrupt.',
      'z80_input replaces the whole key state with keys (0-255): the bits you leave out are released. The value stays until keys is given again; keys: 0 releases every key.',
      'Reset and loading a program keep the keys.',
    ],
  },
  screen: {
    start: SCREEN_START,
    end: SCREEN_START + SCREEN_SIZE - 1,
    size: SCREEN_SIZE,
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    bytesPerRow: SCREEN_BYTES_PER_ROW,
    bitOrder: 'Bit 7 of a byte is its leftmost dot. A 1 bit is a lit dot.',
    addressOf: 'The dot (x, y) is at address start + y * bytesPerRow + (x >> 3), mask 0x80 >> (x & 7).',
    notes: [
      'Monochrome, 1 bit per dot. It is plain RAM: the CPU reads and writes it like any other RAM, and history rewinds it.',
      `Read it with z80_get_state (memory: start ${SCREEN_START}, length ${SCREEN_SIZE}).`,
      'The stack grows down from the top of RAM; keep it above the screen.',
    ],
  },
  interrupts: {
    int: 'Only the UART receive interrupt drives INT (level: control bit 2 set and the receive FIFO not empty).',
    busValue: INTERRUPT_BUS_VALUE,
    busValueNotes: 'IM 0 runs RST 38H. IM 2 reads the handler address at I * 256 + busValue.',
    nmi: 'No NMI source.',
  },
  history: {
    capacity: DEFAULT_HISTORY_CAPACITY,
    notes: [
      'Every step is recorded. Positions run from 0 to length; length is the latest.',
      'At a past position, z80_step and z80_run replay the record and continue running once they reach the latest position.',
      'At a past position, UART input, Break, DIP switch and key changes are errors. Load and reset move to the latest position first.',
    ],
  },
  limits: {
    stepCount: MAX_STEP_COUNT,
    runMaxSteps: MAX_RUN_STEPS,
    runBreakpoints: MAX_RUN_BREAKPOINTS,
    runWatchpoints: MAX_RUN_WATCHPOINTS,
    memoryReadLength: MAX_MEMORY_READ_LENGTH,
    historyMove: MAX_HISTORY_MOVE,
    uartOutputBytes: MAX_UART_OUTPUT_BYTES,
    assemblySourceBytes: MAX_ASSEMBLY_SOURCE_BYTES,
    intelHexBytes: MAX_INTEL_HEX_BYTES,
  },
  assembler: {
    name: 'ASM80',
    check: 'Z80 Lens reads the bytes ASM80 produces back through the CPU instruction table, and reports a line as an error if they do not match the source. It also reports a number that ASM80 would read as a different value, and a line where ASM80 would give a name (a label, or one set with EQU, = or :=) a value other than its definition, for example an EQU used before its line inside a .BLOCK. .IFDEF and .IFNDEF look only at the names defined up to that line.',
    notes: ASSEMBLER_NOTES.map((note) => ({ ...note })),
    errorMessages: `Error messages are in English and say what ASM80 produced or how to write the line, for example "${ASSEMBLER_ERROR_EXAMPLE}".`,
  },
  errorKinds: [...TOOL_ERROR_KINDS],
});
