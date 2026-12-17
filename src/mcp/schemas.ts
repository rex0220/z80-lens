// ツールの引数の形（docs/architecture.md S2c2-5 (f)）。型・範囲・必須の誤りは、ここの形で SDK が返す。
// ツールの関数は、ここから引数の型を取る（`z.infer`）。説明の文は英語（S2c2-11 の 3）。

import * as z from 'zod';
import type { RegisterTarget } from '../core';
import {
  MAX_HISTORY_MOVE,
  MAX_MEMORY_READ_LENGTH,
  MAX_RUN_BREAKPOINTS,
  MAX_RUN_STEPS,
  MAX_RUN_WATCHPOINTS,
  MAX_STEP_COUNT,
} from './limits';

const address = z.number().int().min(0x0000).max(0xFFFF);
const byte = z.number().int().min(0x00).max(0xFF);

// ---------------------------------------------------------------------------
// Watchpoint と履歴の検索の条件
// ---------------------------------------------------------------------------

/** 範囲の終わりが始めより前でないか（終わりを省いたら、始めの 1 番地）。 */
function rangeInOrder(range: { readonly start: number; readonly end?: number | undefined }): boolean {
  return range.end === undefined || range.start <= range.end;
}

const RANGE_ORDER_MESSAGE = 'end must not be less than start';

export const watchTargetSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('memory'),
      access: z.enum(['read', 'write', 'readwrite']).describe('Which data accesses to watch. Opcode and operand fetches are not reads.'),
      start: address.describe('First address of the range (0-65535).'),
      end: address.optional().describe('Last address of the range, inclusive. Defaults to start.'),
    })
    .refine(rangeInOrder, { message: RANGE_ORDER_MESSAGE, path: ['end'] }),
  z.object({
    kind: z.literal('io'),
    direction: z.enum(['in', 'out', 'both']),
    port: byte.describe('I/O port (0-255).'),
  }),
  z.object({
    kind: z.literal('interrupt'),
    interrupt: z.enum(['INT', 'NMI', 'both']).describe('Stop after the CPU accepts this interrupt.'),
  }),
]);

export type WatchTargetInput = z.infer<typeof watchTargetSchema>;

/** 履歴の検索で、変化を探すレジスタとフラグ（core の `RegisterTarget` と同じ。足りなくても多くても型の誤り）。 */
const REGISTER_TARGETS: Readonly<Record<RegisterTarget, true>> = {
  A: true,
  B: true,
  C: true,
  D: true,
  E: true,
  H: true,
  L: true,
  BC: true,
  DE: true,
  HL: true,
  IX: true,
  IY: true,
  SP: true,
  'flag-S': true,
  'flag-Z': true,
  'flag-H': true,
  'flag-PV': true,
  'flag-N': true,
  'flag-C': true,
};

const registerTarget = z.enum(Object.keys(REGISTER_TARGETS) as [RegisterTarget, ...RegisterTarget[]]);

export const historyQuerySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('pc'),
    address: address.describe('Find a step that executed the instruction at this address.'),
  }),
  z
    .object({
      kind: z.literal('memory'),
      access: z.enum(['read', 'write']).describe('Data read (fetches excluded) or write (including blocked writes to ROM).'),
      start: address,
      end: address.optional().describe('Inclusive. Defaults to start.'),
    })
    .refine(rangeInOrder, { message: RANGE_ORDER_MESSAGE, path: ['end'] }),
  z.object({
    kind: z.literal('io'),
    direction: z.enum(['in', 'out']),
    port: byte,
  }),
  z.object({
    kind: z.literal('interrupt'),
    interrupt: z.enum(['INT', 'NMI', 'both']),
  }),
  z.object({
    kind: z.literal('register'),
    target: registerTarget.describe('Find a step that changed this register pair, register or flag.'),
  }),
]);

export type HistoryQueryInput = z.infer<typeof historyQuerySchema>;

// ---------------------------------------------------------------------------
// ツールの引数
// ---------------------------------------------------------------------------

export const getBoardSpecInput = z.object({});

export const assembleInput = z.object({
  source: z.string().describe('Z80 assembly source in ASM80 syntax (see z80_get_board_spec for the assembler notes).'),
});

export const loadProgramInput = z.object({
  format: z.enum(['assembly', 'intel-hex']).describe('How to read text: assembly source, or Intel HEX records.'),
  text: z.string().describe('The assembly source or the Intel HEX text itself (not a file path).'),
});

export const resetInput = z.object({});

export const stepInput = z.object({
  count: z
    .number()
    .int()
    .min(1)
    .max(MAX_STEP_COUNT)
    .default(1)
    .describe(`Number of steps to advance (1-${MAX_STEP_COUNT}). Defaults to 1.`),
});

export const runInput = z.object({
  maxSteps: z
    .number()
    .int()
    .min(1)
    .max(MAX_RUN_STEPS)
    .describe(`Upper limit on the number of steps (1-${MAX_RUN_STEPS}).`),
  breakpoints: z
    .array(address)
    .max(MAX_RUN_BREAKPOINTS)
    .optional()
    .describe(
      `Addresses to stop before executing (at most ${MAX_RUN_BREAKPOINTS}). A breakpoint at the starting PC is ignored. Not kept after the call.`,
    ),
  watchpoints: z
    .array(watchTargetSchema)
    .max(MAX_RUN_WATCHPOINTS)
    .optional()
    .describe(`Data watchpoints (at most ${MAX_RUN_WATCHPOINTS}). Not kept after the call.`),
  uartInput: z
    .string()
    .optional()
    .describe('Characters to put in the UART receive FIFO before running. ASCII (0x00-0x7F) only, sent as is (write \\r for CR).'),
  dipSwitch: byte.optional().describe('DIP switch value to set before running (0-255).'),
});

export const getStateInput = z.object({
  memory: z
    .object({
      start: address.describe('First address to read.'),
      length: z
        .number()
        .int()
        .min(1)
        .max(MAX_MEMORY_READ_LENGTH)
        .describe(`Number of bytes (1-${MAX_MEMORY_READ_LENGTH}). start + length must not exceed 65536.`),
    })
    .optional()
    .describe('Memory range to dump as hex. Omit to read no memory.'),
});

export const inputInput = z.object({
  uartText: z
    .string()
    .optional()
    .describe('Characters for the UART receive FIFO. ASCII (0x00-0x7F) only, sent as is (write \\r for CR).'),
  sendBreak: z.boolean().optional().describe('Send Break (sets the Break flag and queues 0x03), after uartText.'),
  dipSwitch: byte.optional().describe('New DIP switch value (0-255), set before uartText.'),
  keys: byte
    .optional()
    .describe(
      'Keys held from now on (0-255; bit n = key n, see keys in z80_get_board_spec). ' +
        'They stay held until set again (0 releases all). Set after dipSwitch, before uartText.',
    ),
});

export const historyInput = z.object({
  action: z
    .enum(['back', 'forward', 'seek', 'latest', 'find', 'explain'])
    .describe(
      'back/forward: move by count within the record. seek: move to position. latest: move to the newest position. ' +
        'find: move to the next step that matches query in direction (no move if none). ' +
        'explain: return the step that reached position, with its explanation, without moving.',
    ),
  count: z
    .number()
    .int()
    .min(1)
    .max(MAX_HISTORY_MOVE)
    .optional()
    .describe(`For back/forward: number of positions (1-${MAX_HISTORY_MOVE}). Defaults to 1.`),
  position: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('For seek (required): a history position, 0 to length. For explain: 1 to length, defaults to the current position.'),
  query: historyQuerySchema.optional().describe('For find (required): what to look for.'),
  direction: z.enum(['backward', 'forward']).optional().describe('For find: search direction. Defaults to backward.'),
});

/** `baseUrl` に使える URL か（http・https で、`#` を含まない）。 */
function isShareBase(value: string): boolean {
  if (value.includes('#')) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * 対になっていないサロゲート（U+D800〜U+DFFF の 1 つだけ）が無いか。URL の符号化（UTF-8）は、それを置き換え
 * 文字にするので、開いた人に別のソースが届く（`u` の正規表現では、対になったサロゲートは 1 文字で当たらない）。
 */
function isWellFormedText(value: string): boolean {
  return !/[\uD800-\uDFFF]/u.test(value);
}

export const buildShareUrlInput = z.object({
  source: z
    .string()
    .refine(isWellFormedText, { message: 'source must not contain unpaired surrogates' })
    .describe('Z80 assembly source to put in the URL.'),
  baseUrl: z
    .string()
    .refine(isShareBase, { message: 'baseUrl must be an http or https URL without #' })
    .optional()
    .describe('Page URL to put #code= after. Defaults to the public Z80 Lens site.'),
});

export type AssembleArgs = z.infer<typeof assembleInput>;
export type LoadProgramArgs = z.infer<typeof loadProgramInput>;
export type StepArgs = z.infer<typeof stepInput>;
export type RunArgs = z.infer<typeof runInput>;
export type GetStateArgs = z.infer<typeof getStateInput>;
export type InputArgs = z.infer<typeof inputInput>;
export type HistoryArgs = z.infer<typeof historyInput>;
export type BuildShareUrlArgs = z.infer<typeof buildShareUrlInput>;
