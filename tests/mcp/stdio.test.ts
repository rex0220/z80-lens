import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUNDLED_INSIDE_LICENSES, MCP_ENTRY_FILE, MCP_LICENSE_FILE } from '../../vite.mcp.config.ts';
import { moduleReferences } from '../helpers/import-scan';
import { sections } from '../helpers/markdown';
import { HELLO } from './helpers';

// 標準入出力の結合テスト（docs/architecture.md S2c2-9 の「標準入出力」）: vite.mcp.config.ts で一時のフォルダーへ
// 組み立てたものを node で起こし、JSON-RPC の行をやりとりする。組み立てたものは、node_modules の無い場所から動く。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };

let outDir = '';
let entry = '';

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'z80-lens-mcp-stdio-'));
  await build({
    root: ROOT,
    configFile: join(ROOT, 'vite.mcp.config.ts'),
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
  });
  entry = join(outDir, MCP_ENTRY_FILE);
}, 120_000);

afterAll(() => {
  if (outDir !== '') {
    rmSync(outDir, { recursive: true, force: true });
  }
});

/** JSON-RPC の答え。 */
interface Response {
  readonly jsonrpc: string;
  readonly id: number;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly code: number; readonly message: string };
}

/** 起こしたサーバー。標準出力と標準エラーを、すべて取っておく。 */
class ServerProcess {
  readonly child: ChildProcessWithoutNullStreams;
  stdout = '';
  stderr = '';
  private readonly waiting = new Map<number, (response: Response) => void>();
  private readonly closed: Promise<number | null>;

  constructor(file: string, cwd: string) {
    this.child = spawn(process.execPath, [file], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', (chunk: string) => {
      const before = this.stdout.lastIndexOf('\n') + 1;
      this.stdout += chunk;
      const lines = this.stdout.slice(before, this.stdout.lastIndexOf('\n') + 1).split('\n').filter((line) => line !== '');
      for (const line of lines) {
        const response = JSON.parse(line) as Response;
        this.waiting.get(response.id)?.(response);
        this.waiting.delete(response.id);
      }
    });
    this.child.stderr.on('data', (chunk: string) => {
      this.stderr += chunk;
    });
    this.closed = new Promise((resolve) => this.child.on('close', (code) => resolve(code)));
  }

  /** 1 行の JSON-RPC を送り、`id` があれば答えを待つ（5 秒で諦める）。 */
  async send(message: Record<string, unknown>): Promise<Response | undefined> {
    const id = message.id;
    const answered =
      typeof id === 'number'
        ? new Promise<Response>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`id ${id} の答えが来ない。標準エラー: ${this.stderr}`)), 5_000);
            this.waiting.set(id, (response) => {
              clearTimeout(timer);
              resolve(response);
            });
          })
        : undefined;
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    return answered;
  }

  /** 標準入力を閉じ、終わるのを待つ（5 秒で諦めて止める）。終わりの値を返す。 */
  async close(): Promise<number | null> {
    this.child.stdin.end();
    const timer = setTimeout(() => this.child.kill(), 5_000);
    const code = await this.closed;
    clearTimeout(timer);
    return code;
  }
}

/** ツールを呼び、結果の値（文の JSON。`structuredContent` と同じことも確かめる）と isError を返す。 */
async function callTool(
  server: ServerProcess,
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<{ readonly value: Record<string, unknown>; readonly isError: boolean }> {
  const response = await server.send({ id, method: 'tools/call', params: { name, arguments: args } });
  const result = response?.result as
    | { content: { type: string; text: string }[]; structuredContent: Record<string, unknown>; isError?: boolean }
    | undefined;
  expect(result?.content).toHaveLength(1);
  const value = JSON.parse(result?.content[0]?.text ?? '') as Record<string, unknown>;
  expect(result?.structuredContent).toEqual(value);
  return { value, isError: result?.isError === true };
}

describe('組み立てたサーバー（標準入出力）', () => {
  it('組み立てたものの置き場所の上に node_modules が無い（依存を中に入れたことを確かめる前提）', () => {
    let dir = outDir;
    while (dir !== parse(dir).root) {
      expect(existsSync(join(dir, 'node_modules')), dir).toBe(false);
      dir = dirname(dir);
    }
  });

  it('初期化・ツールの一覧・呼び出しを往復し、標準出力は JSON-RPC の行だけ、入力を閉じると終わる', async () => {
    const server = new ServerProcess(entry, outDir);
    const initialize = await server.send({
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'z80-lens-stdio-test', version: '0.0.0' } },
    });
    expect(initialize?.result).toMatchObject({
      protocolVersion: '2025-11-25',
      serverInfo: { name: 'z80-lens', version },
      capabilities: { tools: {} },
    });
    await server.send({ method: 'notifications/initialized' });

    const list = await server.send({ id: 2, method: 'tools/list' });
    expect(((list?.result?.tools ?? []) as { name: string }[]).map(({ name }) => name)).toEqual([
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

    expect(await callTool(server, 3, 'z80_run', { maxSteps: 10 })).toEqual({ value: { error: { kind: 'no-program' } }, isError: true });
    const loaded = await callTool(server, 4, 'z80_load_program', { format: 'assembly', text: HELLO });
    expect(loaded).toMatchObject({ value: { format: 'assembly', entry: 0, byteCount: 18 }, isError: false });
    const ran = await callTool(server, 5, 'z80_run', { maxSteps: 1_000 });
    expect(ran).toMatchObject({
      value: { stopReason: 'halted', uart: { text: 'Hi\r\n', byteCount: 4, truncated: false } },
      isError: false,
    });

    // キーと画面の 1 往復（S3a-6）: キーを置いて走らせ、プログラムが画面に書いた値を、メモリとして読む。
    const mirror = '        ORG  0x0000\nLOOP:   IN   A,(0x20)\n        LD   (0xF000),A\n        LD   (0xF3FF),A\n        JR   LOOP\n';
    expect(await callTool(server, 6, 'z80_load_program', { format: 'assembly', text: mirror })).toMatchObject({ isError: false });
    expect(await callTool(server, 7, 'z80_input', { keys: 0x91 })).toEqual({
      value: { dipSwitch: null, keys: 0x91, uartBytes: 0, sendBreak: false, rxCount: 0 },
      isError: false,
    });
    expect(await callTool(server, 8, 'z80_run', { maxSteps: 8 })).toMatchObject({ value: { stopReason: 'limit' }, isError: false });
    const state = await callTool(server, 9, 'z80_get_state', { memory: { start: 0xF000, length: 1024 } });
    const { devices, memory } = state.value as { devices: { keys: number }; memory: { start: number; length: number; hex: string } };
    expect(devices.keys).toBe(0x91);
    expect(memory).toMatchObject({ start: 0xF000, length: 1024 });
    expect(memory.hex).toHaveLength(2048);
    expect(memory.hex.toLowerCase()).toBe(`91${'00'.repeat(1022)}91`);
    const spec = await callTool(server, 10, 'z80_get_board_spec', {});
    expect(spec.value).toMatchObject({ keys: { port: 0x20 }, screen: { start: 0xF000, size: 1024, width: 128, height: 64 } });

    expect(await server.close()).toBe(0);
    expect(server.stderr).toBe('');
    expect(server.stdout.endsWith('\n')).toBe(true);
    const lines = server.stdout.slice(0, -1).split('\n');
    expect(lines.map((line) => (JSON.parse(line) as Response).id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const line of lines) {
      expect((JSON.parse(line) as Response).jsonrpc).toBe('2.0');
    }
  }, 30_000);

  it('組み立てたものが import するのは、node: の組み込みだけ', () => {
    const references = moduleReferences(entry, readFileSync(entry, 'utf8'));
    const specifiers = [...new Set(references.map(({ specifier }) => specifier))].sort();
    expect(specifiers.length).toBeGreaterThan(0);
    expect(specifiers.filter((specifier) => !/^node:[a-z_/]+$/.test(specifier))).toEqual([]);
  });

  it('ライセンスの表記に、中に入れた依存と、SDK の中にまとめて入っている包みの表がある', () => {
    const licenses = readFileSync(join(outDir, MCP_LICENSE_FILE), 'utf8');
    for (const name of ['@asm80/core', '@modelcontextprotocol/core', '@modelcontextprotocol/server', '@opentelemetry/api', 'zod']) {
      expect(licenses).toContain(`## ${name} - `);
    }
    const section = licenses.slice(licenses.indexOf('\n## Packages bundled inside the dependencies above\n'));
    const rows = section
      .split('\n')
      .filter((line) => line.startsWith('| ') && !line.startsWith('| Package') && !line.startsWith('| :'))
      .map((line) => line.split(' | ')[0]?.slice(2));
    expect(rows).toEqual(
      Object.keys(BUNDLED_INSIDE_LICENSES)
        .filter((name) => name !== '@cfworker/json-schema')
        .sort(),
    );
  });

  /** 組み立てたもののライセンスの表記から: 中に入れた依存（名前・版・ライセンス）と、まとめて入っている包み（と出どころ）。 */
  function builtLicenses(): { readonly direct: string[][]; readonly inside: string[][] } {
    const licenses = readFileSync(join(outDir, MCP_LICENSE_FILE), 'utf8');
    const direct = [...licenses.matchAll(/^## (\S+) - (\S+) \((.+)\)$/gm)].map(([, name = '', version = '', license = '']) => [name, version, license]);
    const marker = '\n## Packages bundled inside the dependencies above\n';
    const inside = licenses
      .slice(licenses.indexOf(marker) + marker.length)
      .split('\n')
      .filter((line) => line.startsWith('| ') && !line.startsWith('| Package') && !line.startsWith('| :'))
      .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
      .map(([name = '', version = '', license = '', repository = '']) => [name, version, license, repository]);
    return { direct, inside };
  }

  it.each([
    ['README.md', 'License\n'],
    ['README.ja.md', 'ライセンス\n'],
  ])('%s の MCP のライセンスの表は、組み立てたものの一覧と同じ（S2c2-11 の 2）', (file, heading) => {
    const section = sections(readFileSync(join(ROOT, file), 'utf8')).find((each) => each.startsWith(heading)) ?? '';
    const rows = section
      .split('\n')
      .filter((line) => line.startsWith('| `'))
      .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
      .filter((cells) => /^\d+\.\d+\.\d+/.test(cells[1] ?? ''))
      .map(([name = '', ...rest]) => [name.replace(/^`(.*)`$/, '$1'), ...rest.map((cell) => cell.replace(/^<(.*)>$/, '$1'))]);
    const { direct, inside } = builtLicenses();
    expect(direct.length).toBeGreaterThan(0);
    expect(inside.length).toBeGreaterThan(0);
    expect(rows.filter((cells) => cells.length === 3)).toEqual(direct);
    expect(rows.filter((cells) => cells.length === 4)).toEqual(inside);
    expect(rows).toHaveLength(direct.length + inside.length);
  });
});
