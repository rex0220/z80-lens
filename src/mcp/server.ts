// MCP のサーバー（docs/architecture.md S2c2-5 (a)・(b)・(d)）。`tools/index.ts` の一覧の 10 のツールを
// SDK に登録し、ツールの関数の結果を MCP のツールの結果の形に直す。呼び出しは 1 つずつ順に処理する。

import { McpServer } from '@modelcontextprotocol/server';
import type { CallToolResult } from '@modelcontextprotocol/server';
import type { ToolOutcome } from './errors';
import { Session } from './session';
import { TOOL_DEFINITIONS } from './tools';

/** サーバーの名前（要件）。 */
export const SERVER_NAME = 'z80-lens';

/** クライアントへの案内（英語。S2c2-11 の 3）。 */
export const SERVER_INSTRUCTIONS =
  'Z80 Lens: a virtual Z80 single-board computer (ROM 0x0000-0x3FFF, RAM 0x4000-0xFFFF, UART, LEDs, DIP switches, ' +
  '7-segment display, 8 keys, and a 128 x 64 dot screen in RAM). Call z80_get_board_spec first for the ports, limits and assembler notes. ' +
  'Load a program with z80_load_program, then use z80_run, z80_step, z80_get_state, z80_input and z80_history. ' +
  'Tool errors come back as {"error": {"kind": ...}} with isError set; arguments that do not match the input schema ' +
  'come back as an isError text message.';

/** ツールの関数の結果を、MCP のツールの結果にする（JSON の文と、同じ値の `structuredContent`）。 */
export function toCallToolResult(outcome: ToolOutcome<unknown>): CallToolResult {
  const value = outcome.ok ? outcome.value : { error: outcome.error };
  const structured = value as Record<string, unknown>;
  return {
    content: [{ type: 'text', text: JSON.stringify(value) }],
    structuredContent: structured,
    ...(outcome.ok ? {} : { isError: true }),
  };
}

/** 呼び出しを 1 つずつ順に処理する（前の呼び出しが終わってから、次を始める）。 */
export class CallQueue {
  private last: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    // 前の呼び出しが失敗しても、次を始める（`then` の 2 つ目の引数）。
    const result = this.last.then(task, task);
    this.last = result;
    return result;
  }
}

export interface ServerOptions {
  /** サーバーの版（`package.json` の `version`）。 */
  readonly version: string;
  readonly session?: Session;
}

export function createServer(options: ServerOptions): McpServer {
  const session = options.session ?? new Session();
  const queue = new CallQueue();
  const server = new McpServer(
    { name: SERVER_NAME, version: options.version },
    { instructions: SERVER_INSTRUCTIONS },
  );
  for (const tool of TOOL_DEFINITIONS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: { title: tool.title, ...tool.annotations },
      },
      (args, context) =>
        queue.run(async () => {
          const { signal } = context.mcpReq;
          // 順番を待つ間に取り消された呼び出しは、始めない（ボードを変えない）。取り消された呼び出しの答えは、
          // SDK が送らない。
          signal.throwIfAborted();
          return toCallToolResult(await tool.run(session, args, { signal }));
        }),
    );
  }
  return server;
}
