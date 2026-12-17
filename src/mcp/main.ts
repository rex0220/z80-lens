// MCP のサーバーの入口（docs/architecture.md S2c2-5 (a)・S2c2-6）。標準入出力だけで話す。
//
// 標準出力には JSON-RPC の行だけを書く（SDK の標準入出力の通り道が書く）。知らせは標準エラーへ。
// 組み立て（vite.mcp.config.ts）が `__Z80_LENS_VERSION__` に `package.json` の版を入れる。

import process from 'node:process';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createServer } from './server';

declare const __Z80_LENS_VERSION__: string;

try {
  const server = createServer({ version: __Z80_LENS_VERSION__ });
  await server.connect(new StdioServerTransport());
} catch (error) {
  process.stderr.write(`z80-lens MCP server: cannot start: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
