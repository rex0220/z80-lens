import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/server';
import type { JSONRPCMessage } from '@modelcontextprotocol/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, succeed } from '../../src/mcp/errors';
import { CallQueue, SERVER_INSTRUCTIONS, SERVER_NAME, createServer, toCallToolResult } from '../../src/mcp/server';
import { Session } from '../../src/mcp/session';
import { TOOL_DEFINITIONS } from '../../src/mcp/tools';
import { COUNTER, HELLO } from './helpers';

// MCP のサーバー（src/mcp/server.ts。docs/architecture.md S2c2-5）: SDK への登録、結果の形、呼び出しの順番、取り消し。
// クライアントの側は、SDK のメモリーの中の通り道（InMemoryTransport）に JSON-RPC の文を直に送る。

/** JSON-RPC の答え（成功か失敗）。 */
interface Response {
  readonly id: number;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly code: number; readonly message: string };
}

/** ツールの呼び出しの答えの `result`。 */
interface ToolResult {
  readonly content: readonly { readonly type: string; readonly text: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

interface TestClient {
  request(method: string, params?: Record<string, unknown>): Promise<Response>;
  notify(method: string, params?: Record<string, unknown>): Promise<void>;
  /** ツールを呼ぶ（`id` を返すので、取り消しに使える）。 */
  call(name: string, args: Record<string, unknown>): { readonly id: number; readonly done: Promise<ToolResult> };
  close(): Promise<void>;
}

const opened: TestClient[] = [];

afterEach(async () => {
  await Promise.all(opened.splice(0).map((client) => client.close()));
});

/** サーバーにつなぎ、初期化（initialize と notifications/initialized）まで済ませたクライアントを返す。 */
async function connect(session = new Session(), version = '0.0.0-test'): Promise<{ client: TestClient; initialize: Response }> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const server = createServer({ version, session });
  const pending = new Map<number, (response: Response) => void>();
  clientSide.onmessage = (message: JSONRPCMessage) => {
    const response = message as unknown as Response;
    if (typeof response.id === 'number') {
      pending.get(response.id)?.(response);
      pending.delete(response.id);
    }
  };
  await server.connect(serverSide);
  await clientSide.start();
  let nextId = 1;
  const client: TestClient = {
    request(method, params) {
      const id = nextId++;
      const answered = new Promise<Response>((resolve) => pending.set(id, resolve));
      return clientSide.send({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }).then(() => answered);
    },
    async notify(method, params) {
      await clientSide.send({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) });
    },
    call(name, args) {
      const id = nextId++;
      const answered = new Promise<Response>((resolve) => pending.set(id, resolve));
      const done = clientSide
        .send({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })
        .then(() => answered)
        .then((response) => {
          if (response.result === undefined) {
            throw new Error(`tools/call ${name}: ${JSON.stringify(response.error)}`);
          }
          return response.result as unknown as ToolResult;
        });
      return { id, done };
    },
    async close() {
      await server.close();
    },
  };
  opened.push(client);
  const initialize = await client.request('initialize', {
    protocolVersion: LATEST_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'z80-lens-test', version: '0.0.0' },
  });
  await client.notify('notifications/initialized');
  return { client, initialize };
}

/** 成功した呼び出しの値（文の JSON と `structuredContent` が同じことも確かめる）。 */
function valueOfResult(result: ToolResult): Record<string, unknown> {
  expect(result.isError).toBeUndefined();
  expect(result.content).toHaveLength(1);
  expect(result.content[0]?.type).toBe('text');
  const parsed = JSON.parse(result.content[0]?.text ?? '') as Record<string, unknown>;
  expect(result.structuredContent).toEqual(parsed);
  return parsed;
}

describe('toCallToolResult', () => {
  it('成功は、値の JSON の文と、同じ値の structuredContent（isError は無い）', () => {
    const value = { pc: 1, list: [1, 2], nested: { text: 'a"b' } };
    expect(toCallToolResult(succeed(value))).toStrictEqual({
      content: [{ type: 'text', text: JSON.stringify(value) }],
      structuredContent: value,
    });
  });

  it('失敗は、{ error } の JSON の文と、同じ値の structuredContent と、isError', () => {
    const outcome = fail({ kind: 'too-large', limit: 10, actual: 11 });
    expect(toCallToolResult(outcome)).toStrictEqual({
      content: [{ type: 'text', text: '{"error":{"kind":"too-large","limit":10,"actual":11}}' }],
      structuredContent: { error: { kind: 'too-large', limit: 10, actual: 11 } },
      isError: true,
    });
  });
});

describe('CallQueue', () => {
  it('前の呼び出しが終わってから、次を始める（始めた順に終わる）', async () => {
    const queue = new CallQueue();
    const log: string[] = [];
    const task = (name: string, turns: number) => async () => {
      log.push(`${name} start`);
      for (let i = 0; i < turns; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      log.push(`${name} end`);
      return name;
    };
    const results = await Promise.all([queue.run(task('a', 5)), queue.run(task('b', 0)), queue.run(task('c', 2))]);
    expect(results).toEqual(['a', 'b', 'c']);
    expect(log).toEqual(['a start', 'a end', 'b start', 'b end', 'c start', 'c end']);
  });

  it('失敗した呼び出しの後も、次を始める（失敗はその呼び出しにだけ返る）', async () => {
    const queue = new CallQueue();
    const failed = queue.run(() => Promise.reject(new Error('boom')));
    const next = queue.run(() => Promise.resolve('next'));
    await expect(failed).rejects.toThrow('boom');
    await expect(next).resolves.toBe('next');
  });

  it('同期に投げた呼び出しの後も、次を始める', async () => {
    const queue = new CallQueue();
    const failed = queue.run(() => {
      throw new Error('sync');
    });
    await expect(failed).rejects.toThrow('sync');
    await expect(queue.run(() => Promise.resolve(1))).resolves.toBe(1);
  });
});

describe('MCP のサーバー', () => {
  it('初期化の答えに、名前・版・案内・ツールの能力がある', async () => {
    const { initialize } = await connect(new Session(), '1.2.3-test');
    expect(initialize.error).toBeUndefined();
    expect(initialize.result).toMatchObject({
      protocolVersion: LATEST_PROTOCOL_VERSION,
      serverInfo: { name: SERVER_NAME, version: '1.2.3-test' },
      instructions: SERVER_INSTRUCTIONS,
      capabilities: { tools: {} },
    });
    expect(SERVER_NAME).toBe('z80-lens');
  });

  it('ツールの一覧は、決めた 10 のツール（順・題・説明・注釈・引数の形）', async () => {
    const { client } = await connect();
    const response = await client.request('tools/list');
    const tools = (response.result?.tools ?? []) as readonly {
      name: string;
      title: string;
      description: string;
      annotations: Record<string, unknown>;
      inputSchema: { type: string; properties?: Record<string, unknown>; required?: string[] };
    }[];
    expect(tools.map(({ name }) => name)).toEqual([
      'z80_get_board_spec',
      'z80_assemble',
      'z80_load_program',
      'z80_reset',
      'z80_step',
      'z80_run',
      'z80_get_state',
      'z80_input',
      'z80_history',
      'z80_build_share_url',
    ]);
    for (const [index, tool] of tools.entries()) {
      const definition = TOOL_DEFINITIONS[index];
      expect(tool.title).toBe(definition?.title);
      expect(tool.description).toBe(definition?.description);
      expect(tool.annotations).toEqual({ title: definition?.title, ...definition?.annotations });
      expect(tool.inputSchema.type).toBe('object');
      expect(Object.keys(tool.inputSchema.properties ?? {}).sort()).toEqual(Object.keys(definition?.inputSchema.shape ?? {}).sort());
    }
    const run = tools.find(({ name }) => name === 'z80_run');
    expect(run?.inputSchema.required).toEqual(['maxSteps']);
  });

  it('プログラムを読み込んで走らせると、UART の出力が返る（文の JSON と structuredContent が同じ）', async () => {
    const { client } = await connect();
    const loaded = valueOfResult(await client.call('z80_load_program', { format: 'assembly', text: HELLO }).done);
    expect(loaded).toMatchObject({ format: 'assembly', entry: 0, byteCount: 18 });
    const ran = valueOfResult(await client.call('z80_run', { maxSteps: 1000 }).done);
    expect(ran).toMatchObject({ stopReason: 'halted', uart: { text: 'Hi\r\n', byteCount: 4, truncated: false } });
  });

  it('ツールの失敗は、{ error: { kind } } と isError（文と structuredContent の両方）', async () => {
    const { client } = await connect();
    const result = await client.call('z80_run', { maxSteps: 10 }).done;
    expect(result).toStrictEqual({
      content: [{ type: 'text', text: '{"error":{"kind":"no-program"}}' }],
      structuredContent: { error: { kind: 'no-program' } },
      isError: true,
    });
  });

  it('引数の形に合わない呼び出しは、SDK が isError の文で返し、ツールの関数を呼ばない', async () => {
    const session = new Session();
    const { client } = await connect(session);
    valueOfResult(await client.call('z80_load_program', { format: 'assembly', text: COUNTER }).done);
    const result = await client.call('z80_step', { count: 0 }).done;
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(result.content[0]?.text).toMatch(/^Input validation error: .*z80_step.*count/);
    expect(session.board.totalSteps).toBe(0);
  });

  it('呼び出しは 1 つずつ順に処理する（走らせている間に頼んだ状態の読み出しは、走り終えた後の状態を返す）', async () => {
    const { client } = await connect();
    valueOfResult(await client.call('z80_load_program', { format: 'assembly', text: COUNTER }).done);
    // 300,000 ステップは、区切り（65,536 ステップ）の 5 回分。区切りごとに、ほかの仕事に順を譲る。
    const running = client.call('z80_run', { maxSteps: 300_000 });
    const reading = client.call('z80_get_state', {});
    const [ran, state] = await Promise.all([running.done, reading.done]);
    expect(valueOfResult(ran)).toMatchObject({ steps: 300_000, stopReason: 'limit' });
    expect(valueOfResult(state)).toMatchObject({ totals: { steps: 300_000 } });
  });

  /** `session` のボードが走り出すまで待つ（区切りごとに手を離すので、その間に確かめられる）。 */
  async function startedRunning(session: Session): Promise<void> {
    for (let turn = 0; session.board.totalSteps === 0; turn++) {
      if (turn > 10_000) {
        throw new Error('走り出さない');
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  it('取り消し（notifications/cancelled）で、走らせているのを区切りで止める', async () => {
    const session = new Session();
    const { client } = await connect(session);
    valueOfResult(await client.call('z80_load_program', { format: 'assembly', text: COUNTER }).done);
    const running = client.call('z80_run', { maxSteps: 10_000_000 });
    await startedRunning(session);
    await client.notify('notifications/cancelled', { requestId: running.id, reason: 'test' });
    // 取り消した呼び出しには答えが来ない（MCP の取り決め）。次の呼び出しは、走り終えた後に処理する。
    const state = valueOfResult(await client.call('z80_get_state', {}).done);
    const steps = (state.totals as { steps: number }).steps;
    expect(steps).toBeGreaterThan(0);
    expect(steps % 65_536).toBe(0);
    expect(steps).toBeLessThan(10_000_000);
    expect(session.board.totalSteps).toBe(steps);
  });

  it.each([
    ['z80_reset', {}],
    ['z80_load_program', { format: 'assembly', text: '        HALT\n' }],
    ['z80_run', { maxSteps: 1, dipSwitch: 0x2A, uartInput: 'a' }],
    ['z80_step', { count: 5 }],
    ['z80_input', { dipSwitch: 0x2A, keys: 0x11, uartText: 'a', sendBreak: true }],
    ['z80_history', { action: 'back', count: 10 }],
  ])('順番を待つ間に取り消した %s は、始めない（ボードを変えない）', async (name, args) => {
    const session = new Session();
    const { client } = await connect(session);
    valueOfResult(await client.call('z80_load_program', { format: 'assembly', text: COUNTER }).done);
    const running = client.call('z80_run', { maxSteps: 300_000 });
    await startedRunning(session);
    // ツールの関数が始まったかを、初めに呼ぶセッションの関数で数える（読み込みは `seekLatest`、ほかは
    // `requireProgram`。`z80_get_state` はどちらも呼ばない）。`z80_run` は、始まっても、取り消し済みなら自分で
    // ボードを変えずに返すので、ボードの状態だけでは、サーバーが始めなかったことを見分けられない。
    const started = [vi.spyOn(session, 'requireProgram'), vi.spyOn(session, 'seekLatest')];
    const cancelled = client.call(name, args);
    let answered = false;
    void cancelled.done.then(
      () => {
        answered = true;
      },
      () => {
        answered = true;
      },
    );
    await client.notify('notifications/cancelled', { requestId: cancelled.id, reason: 'test' });
    const state = valueOfResult(await client.call('z80_get_state', {}).done);
    expect(valueOfResult(await running.done)).toMatchObject({ steps: 300_000 });
    expect(state).toMatchObject({
      totals: { steps: 300_000 },
      history: { position: 10_000, length: 10_000 },
      devices: { dipSwitch: 0, keys: 0, uart: { rxCount: 0, breakDetected: false } },
      program: { byteCount: 6 },
    });
    expect(started.map((spy) => spy.mock.calls.length)).toEqual([0, 0]);
    // 取り消した呼び出しには、答えが来ない（後の呼び出しの答えが来た後も）。
    await new Promise((resolve) => setImmediate(resolve));
    expect(answered).toBe(false);
  });

  it('対になっていないサロゲートのあるソースは、共有の URL にしない（引数の形の誤り）', async () => {
    const { client } = await connect();
    const result = await client.call('z80_build_share_url', { source: '; \uD800' }).done;
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(result.content[0]?.text).toMatch(/^Input validation error: .*source must not contain unpaired surrogates/);
    const paired = valueOfResult(await client.call('z80_build_share_url', { source: '; \uD83D\uDE00' }).done);
    expect(paired.url).toMatch(/#code=1\./);
  });

  it('知らないツールの名前は、JSON-RPC の失敗', async () => {
    const { client } = await connect();
    const response = await client.request('tools/call', { name: 'z80_unknown', arguments: {} });
    expect(response.result).toBeUndefined();
    expect(response.error?.message).toContain('z80_unknown');
  });
});
