import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SERVER_NAME } from '../../src/mcp/server';
import { TOOL_DEFINITIONS } from '../../src/mcp/tools';
import { MCP_ENTRY_FILE, MCP_OUT_DIR } from '../../vite.mcp.config.ts';
import { codeBlocks, sections } from '../helpers/markdown';

// README（日英）の「ローカル MCP サーバー」の節（docs/architecture.md S2c2-6・S2c2-9）。ライセンスの表と、
// 組み立てたものの一覧との突き合わせは tests/mcp/stdio.test.ts（組み立てたものを使う）。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
/** README のファイル、MCP の節の見出し、引数の形の誤りを説明する文（英語の文だけが返り、`structuredContent` は無い）。 */
const READMES = [
  [
    'README.md',
    'Local MCP server\n',
    "Arguments that do not match the tool's input schema (type, range, a missing argument) come back with `isError` and an English message only, without `structuredContent`.",
  ],
  [
    'README.ja.md',
    'ローカル MCP サーバー\n',
    '引数がツールの引数の形（型・範囲・必須の引数）に合わないときは、`isError` と英語の文だけが返り、`structuredContent` はありません。',
  ],
] as const;

/** README の、MCP のサーバーの節。 */
function mcpSection(file: string, heading: string): string {
  const section = sections(readFileSync(join(ROOT, file), 'utf8')).find((each) => each.startsWith(heading));
  if (section === undefined) {
    throw new Error(`${file} に「${heading.trim()}」の節が無い`);
  }
  return section;
}

describe.each(READMES)('%s の MCP のサーバーの節', (file, heading, schemaErrorSentence) => {
  const section = mcpSection(file, heading);

  it('ツールの表は、10 のツールを一覧の順に並べる', () => {
    const names = section
      .split('\n')
      .map((line) => /^\| `(z80_[a-z_]+)` \|/.exec(line)?.[1])
      .filter((name) => name !== undefined);
    expect(names).toEqual(TOOL_DEFINITIONS.map(({ name }) => name));
  });

  it('組み立て・起動・登録の例は、組み立てたファイルとサーバーの名前を使う', () => {
    const built = `${MCP_OUT_DIR}/${MCP_ENTRY_FILE}`;
    const blocks = codeBlocks(section).map((block) => block.trimEnd());
    expect(blocks[0]).toBe(`npm ci\nnpm run build:mcp\nnode ${built}`);
    expect(blocks[1]).toBe(`claude mcp add ${SERVER_NAME} -- node /path/to/z80-lens/${built}`);
    const desktop = JSON.parse(blocks[2] ?? '') as { mcpServers: Record<string, { command: string; args: string[] }> };
    expect(desktop).toEqual({ mcpServers: { [SERVER_NAME]: { command: 'node', args: [`/path/to/z80-lens/${built}`] } } });
    expect(blocks).toHaveLength(3);
  });

  it('npm から起動するときの書き方（見出しの行を出さない `--silent`）を書いている', () => {
    expect(section).toContain('`npm run --silent mcp`');
  });

  it('誤りの 2 つの形（ツールが断ったものと、引数の形の誤り）を書いている', () => {
    // 段落は、空行で区切ったもの（空行の無い改行の先も、同じ段落）。1 行だけを見ると、次の行に足した文を見逃す。
    const paragraph =
      section
        .split(/\r?\n[ \t]*\r?\n/)
        .find((part) => part.includes('`{"error": {"kind": ...}}`'))
        ?.trimEnd() ?? '';
    expect(paragraph.match(/`isError`/g)).toHaveLength(2);
    expect(paragraph.match(/`structuredContent`/g)).toHaveLength(2);
    expect(paragraph).toContain('`z80_get_board_spec`');
    // 語の数だけでは、「無い」を「ある」に書き換えても通るので、引数の形の誤りの文そのものを見る。
    expect(paragraph.endsWith(schemaErrorSentence)).toBe(true);
  });
});
