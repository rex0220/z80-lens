// MCP のツールの一覧（docs/architecture.md S2c2-5 (f)）。名前・説明・引数の形・注記と、ツールの関数。
//
// SDK に依らない（サーバー（server.ts）は、この一覧を SDK に登録するだけ）。説明の文は英語（S2c2-11 の 3）。

import type * as z from 'zod';
import type { ToolOutcome } from '../errors';
import {
  assembleInput,
  buildShareUrlInput,
  getBoardSpecInput,
  getStateInput,
  historyInput,
  inputInput,
  loadProgramInput,
  resetInput,
  runInput,
  stepInput,
} from '../schemas';
import type { Session } from '../session';
import { assemble } from './assemble';
import { buildShareUrl } from './build-share-url';
import type { ToolContext } from './context';
import { getBoardSpec } from './get-board-spec';
import { getState } from './get-state';
import { history } from './history';
import { input } from './input';
import { loadProgram } from './load-program';
import { reset } from './reset';
import { run } from './run';
import { step } from './step';

export type { ToolContext } from './context';

/** MCP のツールの注記（クライアントへの手がかり）。 */
export interface ToolHints {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
  readonly openWorldHint: boolean;
}

export interface ToolDefinition<S extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: S;
  readonly annotations: ToolHints;
  /** 引数は、`inputSchema` で読んだ後の値。 */
  run(session: Session, args: z.infer<S>, context: ToolContext): Promise<ToolOutcome<unknown>>;
}

function defineTool<S extends z.ZodObject>(definition: ToolDefinition<S>): ToolDefinition<S> {
  return Object.freeze(definition);
}

/** 読むだけのツール。 */
const READ_ONLY: ToolHints = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
/** ボードを進める・動かすツール（前の状態は履歴に残る）。 */
const ADVANCES: ToolHints = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
/** ボードを置き換えるツール（履歴が消える）。 */
const REPLACES: ToolHints = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

export const TOOL_DEFINITIONS: readonly ToolDefinition[] = Object.freeze([
  defineTool({
    name: 'z80_get_board_spec',
    title: 'Get board spec',
    description:
      'Describe the virtual Z80 single-board computer: memory map, I/O ports and bits, UART, 7-segment display, ' +
      'interrupts, history, tool limits, error kinds, and the assembler notes (rules with valid and invalid examples). ' +
      'Read this before writing a program.',
    inputSchema: getBoardSpecInput,
    annotations: READ_ONLY,
    run: () => getBoardSpec(),
  }),
  defineTool({
    name: 'z80_assemble',
    title: 'Assemble',
    description:
      'Assemble Z80 source (ASM80 syntax) without touching the board. Returns the entry address, segments, ' +
      'symbols and the line-to-address map, or the assembler errors (line and English message).',
    inputSchema: assembleInput,
    annotations: READ_ONLY,
    run: (session, args) => assemble(session, args),
  }),
  defineTool({
    name: 'z80_load_program',
    title: 'Load program',
    description:
      'Assemble the source or read the Intel HEX text, then clear memory, place the bytes (ROM too) and reset the board. ' +
      'The DIP switches and the keys are kept. History is cleared. On an error the board is not changed.',
    inputSchema: loadProgramInput,
    annotations: REPLACES,
    run: (session, args) => loadProgram(session, args),
  }),
  defineTool({
    name: 'z80_reset',
    title: 'Reset',
    description:
      'Press the reset button: registers (PC = program entry), UART, LEDs, 7-segment display and history are reset. ' +
      'Memory (the screen too), the DIP switches and the keys are kept.',
    inputSchema: resetInput,
    annotations: REPLACES,
    run: (session) => reset(session),
  }),
  defineTool({
    name: 'z80_step',
    title: 'Step',
    description:
      'Advance one step at a time and return, for each step, the step result (registers, flags, memory and I/O changes) ' +
      'and a language-neutral explanation. Stops early when the CPU is halted with no interrupt to accept, ' +
      'or at an unimplemented opcode. Also returns the UART output. Each step adds about 1-2 KB of JSON: ' +
      'to move far, use z80_run with breakpoints.',
    inputSchema: stepInput,
    annotations: ADVANCES,
    run: (session, args) => step(session, args),
  }),
  defineTool({
    name: 'z80_run',
    title: 'Run',
    description:
      'Set the DIP switches and queue UART input if given, then run until maxSteps, a breakpoint, a watchpoint, ' +
      'HALT, or an unimplemented opcode. Returns the stop reason, counts, the last step, the watchpoint hit and the UART output. ' +
      'Breakpoints and watchpoints apply to this call only.',
    inputSchema: runInput,
    annotations: ADVANCES,
    run: (session, args, context) => run(session, args, context),
  }),
  defineTool({
    name: 'z80_get_state',
    title: 'Get state',
    description:
      'Read the registers, flags, interrupt state, devices (LEDs, DIP switches, keys, 7-segment digits, UART), history position, ' +
      'totals, the loaded program, and optionally a memory range as hex (the screen is RAM 0xF000-0xF3FF). Changes nothing.',
    inputSchema: getStateInput,
    annotations: READ_ONLY,
    run: (session, args) => getState(session, args),
  }),
  defineTool({
    name: 'z80_input',
    title: 'Input',
    description:
      'Set the DIP switches, set the held keys, put characters in the UART receive FIFO, and send Break, in that order. ' +
      'Keys stay held until set again. Only at the latest history position. Characters must be ASCII and fit in the FIFO.',
    inputSchema: inputInput,
    annotations: ADVANCES,
    run: (session, args) => input(session, args),
  }),
  defineTool({
    name: 'z80_history',
    title: 'History',
    description:
      'Move through the execution history (the last 10,000 steps): back, forward, seek, latest, find a step by PC, ' +
      'memory access, I/O, interrupt or register change, or explain the step at a position without moving.',
    inputSchema: historyInput,
    annotations: ADVANCES,
    run: (session, args) => history(session, args),
  }),
  defineTool({
    name: 'z80_build_share_url',
    title: 'Build share URL',
    description:
      'Make a Z80 Lens URL that opens the given assembly source in the editor (#code=). Does not touch the board.',
    inputSchema: buildShareUrlInput,
    annotations: READ_ONLY,
    run: (_session, args) => buildShareUrl(args),
  }),
]);
