import { readFileSync, readdirSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import { isRelativeImportInside, listImports, listTypeScriptFiles, resolveRelativeImport } from '../helpers/import-scan';
import { nameReferences } from '../helpers/name-scan';

// src/mcp/（ローカル MCP サーバー。docs/architecture.md S2c2-3 (c)）の境界:
//
// - import してよいのは、src/mcp/ の中、core・assembler・loader・explain・share の公開の入口（フォルダーそのもの
//   か、その index）、MCP の SDK（`@modelcontextprotocol/server` と `/stdio`）、`zod`、`node:` の付く組み込み
// - ブラウザだけのもの（window・document など）と `require` に触れない。大域のオブジェクトそのもの（`global`・
//   `globalThis`）にも触れない（`globalThis.process` のように、プロパティの名前で大域のものに届かないように）。
//   Node.js の大域の `process`・`Buffer` は、`node:process`・`node:buffer` から import して使う
// - どの層も src/mcp/ を import しない（画面の規則は tests/ui/boundaries.test.ts にもある）
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const MCP_DIR = join(SRC_DIR, 'mcp');

/** MCP のサーバーが使ってよい、ほかの層（公開の入口から）。 */
const LAYERS = ['core', 'assembler', 'loader', 'explain', 'share'] as const;

/** MCP のサーバーが使ってよいパッケージ。 */
const PACKAGES: ReadonlySet<string> = new Set(['@modelcontextprotocol/server', '@modelcontextprotocol/server/stdio', 'zod']);

/** 触れない名前（ブラウザだけのもの、CommonJS の `require`、大域のオブジェクトそのもの）。 */
const FORBIDDEN_NAMES: ReadonlySet<string> = new Set([
  'window',
  'document',
  'location',
  'navigator',
  'localStorage',
  'sessionStorage',
  'require',
  'global',
  'globalThis',
]);

/** 大域のものでなく、組み込みのモジュールから import して使う名前と、そのモジュール。 */
const NODE_IMPORTED: ReadonlyMap<string, string> = new Map([
  ['process', 'node:process'],
  ['Buffer', 'node:buffer'],
]);

/** `file` に書かれた `specifier` が、ほかの層の公開の入口を指すか。 */
function isLayerApi(file: string, specifier: string): boolean {
  const target = resolveRelativeImport(file, specifier);
  return target !== undefined && LAYERS.some((layer) => target === join(SRC_DIR, layer) || target === join(SRC_DIR, layer, 'index'));
}

/** `relativeFile`（src/mcp/ からの相対パス）に書かれた `specifier` が、行き先の規則に合うか。 */
function isAllowed(relativeFile: string, specifier: string): boolean {
  const file = join(MCP_DIR, relativeFile);
  return (
    isRelativeImportInside(MCP_DIR, file, specifier) ||
    isLayerApi(file, specifier) ||
    PACKAGES.has(specifier) ||
    /^node:[a-z_/]+$/.test(specifier)
  );
}

/** `source` の import 文が、`module` から `name` の名前で結ぶか（既定・名前空間・名前ごと。型だけの文は除く）。 */
function importsBinding(file: string, source: string, name: string, module: string): boolean {
  const { program, errors } = parseSync(file, source);
  if (errors.length > 0) {
    throw new Error(`${file} を読めない`);
  }
  return program.body.some(
    (statement) =>
      statement.type === 'ImportDeclaration' &&
      statement.importKind !== 'type' &&
      statement.source.value === module &&
      (statement.specifiers ?? []).some((specifier) => specifier.local.name === name && !('importKind' in specifier && specifier.importKind === 'type')),
  );
}

/**
 * `file` の `source` の、決めた名前の違反（触れない名前と、import せずに使う Node.js の大域の名前）。名前ごとに 1 つ
 * （import の文の結ぶ名前も参照に数えるので、同じ名前をまとめる）。書かれた順。
 */
function nameViolations(file: string, source: string): string[] {
  const forbidden = [...new Set(nameReferences(file, source, FORBIDDEN_NAMES).map(({ name }) => name))];
  const unimported = [...new Set(nameReferences(file, source, new Set(NODE_IMPORTED.keys())).map(({ name }) => name))]
    .filter((name) => !importsBinding(file, source, name, NODE_IMPORTED.get(name) ?? ''));
  return [...forbidden, ...unimported.map((name) => `${name}（${NODE_IMPORTED.get(name) ?? ''} から import していない）`)];
}

/** `file` に書かれた `specifier` が、src/mcp/ そのものか、その中を指すか。 */
function pointsIntoMcp(file: string, specifier: string): boolean {
  const target = resolveRelativeImport(file, specifier);
  if (target === undefined) {
    return false;
  }
  const fromMcp = relative(MCP_DIR, target);
  return fromMcp === '' || (!fromMcp.startsWith('..') && !isAbsolute(fromMcp));
}

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  it.each([
    ['server.ts', './tools'],
    ['tools/run.ts', '../session'],
    ['tools/run.ts', '../../core'],
    ['tools/run.ts', '../../core/index'],
    ['session.ts', '../assembler'],
    ['session.ts', '../loader/index'],
    ['session.ts', '../explain'],
    ['session.ts', '../share'],
    ['server.ts', '@modelcontextprotocol/server'],
    ['main.ts', '@modelcontextprotocol/server/stdio'],
    ['schemas.ts', 'zod'],
    ['main.ts', 'node:process'],
    ['tools/run.ts', 'node:timers/promises'],
  ])('%s から %s は行き先として許可', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(true);
  });

  it.each([
    ['session.ts', '../core/board/board'],
    ['session.ts', '../assembler/asm80-adapter'],
    ['session.ts', '../share/code-share'],
    ['session.ts', '../ui/url-share'],
    ['session.ts', '../roms'],
    ['session.ts', '../roms/cpm'],
    ['session.ts', '../roms/cpm/index'],
    ['session.ts', '../disk'],
    ['session.ts', '../disk/index'],
    ['session.ts', '../ui/model/cpm-kit'],
    ['session.ts', '../ui/cpm-kit-loader'],
    ['session.ts', '../../os/cpm/build/zlos.ihx?raw'],
    // lrexos モードの部品と、HostFS のサービス（Stage 4b。docs/architecture.md S4b-3 (c)・S4b-9 (a)）
    ['session.ts', '../roms/lrexos'],
    ['session.ts', '../roms/lrexos/index'],
    ['session.ts', '../hostfs'],
    ['session.ts', '../hostfs/index'],
    ['session.ts', '../ui/model/lrexos-kit'],
    ['session.ts', '../ui/lrexos-kit-loader'],
    ['session.ts', '../../os/lrexos/lrexos.ihx?raw'],
    ['session.ts', '../../os/lrexos/rootfs.json?raw'],
    ['session.ts', '..'],
    ['session.ts', '../../package.json'],
    ['server.ts', '@modelcontextprotocol/sdk'],
    ['server.ts', '@modelcontextprotocol/core'],
    ['server.ts', '@modelcontextprotocol/server/dist/index.mjs'],
    ['schemas.ts', 'zod/v4'],
    ['main.ts', 'fs'],
    ['main.ts', 'process'],
    ['main.ts', 'react'],
    ['main.ts', 'node:'],
    ['main.ts', ''],
  ])('%s から %s は違反', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(false);
  });

  it.each([
    ['大域の process', 'process.exitCode = 1;', ['process（node:process から import していない）']],
    ['名前ごとの import の別名', "import { env as process } from 'node:os';\nprocess.cwd();", ['process（node:process から import していない）']],
    ['型だけの import', "import type process from 'node:process';\nprocess.exitCode = 1;", ['process（node:process から import していない）']],
    ['大域の Buffer', "Buffer.from('a');", ['Buffer（node:buffer から import していない）']],
    ['window と require', 'window.alert(require("x"));', ['window', 'require']],
    ['document（括弧の中）', 'const a = (document);', ['document']],
    ['globalThis から大域の process に届く', 'globalThis.process.cwd();', ['globalThis']],
    ['global から大域の Buffer に届く', "global.Buffer.from('a');", ['global']],
  ])('名前の違反: %s', (_label, source, expected) => {
    expect(nameViolations('probe.ts', source)).toEqual(expected);
  });

  it.each([
    ['node:process の既定の import', "import process from 'node:process';\nprocess.exitCode = 1;"],
    ['node:process の名前ごとの import', "import { default as process } from 'node:process';\nprocess.exitCode = 1;"],
    ['node:buffer の名前ごとの import', "import { Buffer } from 'node:buffer';\nBuffer.from('a');"],
    ['プロパティの名前', 'const a = { window: 1, process: 2 }; a.document = a.require;'],
    ['コメントと文字列', "// window process\nconst text = 'document require';"],
  ])('名前の違反でない: %s', (_label, source) => {
    expect(nameViolations('probe.ts', source)).toEqual([]);
  });
});

describe('src/mcp の境界', () => {
  it('検査対象のファイルが存在し、入口とサーバーがある', () => {
    const files = listTypeScriptFiles(MCP_DIR);
    expect(files.length).toBeGreaterThan(10);
    expect(files).toContain(join(MCP_DIR, 'main.ts'));
    expect(files).toContain(join(MCP_DIR, 'server.ts'));
  });

  it('決めた行き先だけを import する', () => {
    const violations = listImports(MCP_DIR)
      .filter(({ relativeFile, specifier }) => !isAllowed(relativeFile, specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(violations).toEqual([]);
  });

  it('使ってよい層とパッケージを、どれも使っている（検査の空振りを防ぐ）', () => {
    const imports = listImports(MCP_DIR);
    for (const layer of LAYERS) {
      expect(imports.some(({ file, specifier }) => {
        const target = resolveRelativeImport(file, specifier);
        return target === join(SRC_DIR, layer) || target === join(SRC_DIR, layer, 'index');
      })).toBe(true);
    }
    const packages = new Set(imports.map(({ specifier }) => specifier).filter((specifier) => PACKAGES.has(specifier)));
    expect([...packages].sort()).toEqual([...PACKAGES].sort());
  });

  it('ブラウザだけのものと require に触れず、Node.js の大域の名前は組み込みのモジュールから import する', () => {
    const found = listTypeScriptFiles(MCP_DIR).flatMap((file) =>
      nameViolations(file, readFileSync(file, 'utf8')).map((name) => `${relative(MCP_DIR, file)}: ${name}`),
    );
    expect(found).toEqual([]);
  });

  it('process を使うファイルがあり、node:process から import している（検査の空振りを防ぐ）', () => {
    const main = join(MCP_DIR, 'main.ts');
    const source = readFileSync(main, 'utf8');
    expect(nameReferences(main, source, new Set(['process'])).length).toBeGreaterThan(0);
    expect(importsBinding(main, source, 'process', 'node:process')).toBe(true);
  });

  it('Tailwind は src/mcp の語を探さない（src/ui/theme.css の @source not。英語の説明の語をクラスの名前にしない）', () => {
    const css = readFileSync(join(SRC_DIR, 'ui', 'theme.css'), 'utf8');
    expect(css.split('\n').filter((line) => line.startsWith('@source'))).toEqual([
      "@source not '../../bsp';",
      "@source not '../../os';",
      "@source not '../mcp';",
    ]);
  });

  /** src/ の、src/mcp/ のほかのフォルダー（テストの順を固定する）。 */
  const OTHER_DIRS = readdirSync(SRC_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'mcp')
    .map((entry) => entry.name)
    .sort();

  it('src/ のほかのフォルダーを、すべて見る', () => {
    expect(OTHER_DIRS).toEqual(expect.arrayContaining(['assembler', 'core', 'explain', 'loader', 'roms', 'share', 'ui']));
  });

  it.each(OTHER_DIRS)('src/%s は src/mcp を import していない', (name) => {
    const users = listImports(join(SRC_DIR, name))
      .filter(({ file, specifier }) => pointsIntoMcp(file, specifier) || /(^|\/)mcp(\/|$)/.test(specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(users).toEqual([]);
  });

  it('src/ の直下のファイルも、src/mcp を import していない', () => {
    const files = readdirSync(SRC_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map((entry) => join(SRC_DIR, entry.name));
    const users = listImports(SRC_DIR)
      .filter(({ file }) => files.includes(file))
      .filter(({ file, specifier }) => pointsIntoMcp(file, specifier) || /(^|\/)mcp(\/|$)/.test(specifier));
    expect(users).toEqual([]);
  });
});
