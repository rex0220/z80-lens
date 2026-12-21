import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import mcpConfig, {
  BUNDLED_INSIDE_LICENSES,
  MCP_ENTRY_FILE,
  MCP_LICENSE_FILE,
  MCP_OUT_DIR,
  bundledInside,
  bundledInsideLicenses,
  bundledInsideSection,
} from '../../vite.mcp.config.ts';

// vite.mcp.config.ts の、依存の中にまとめて入っている包みの読み取りと、ライセンスの表記に足す節
// （docs/architecture.md S2c2-6・S2c2-11 の 2）。組み立てそのものは tests/mcp/stdio.test.ts（ステップ 5）。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe('bundledInside', () => {
  it('pnpm の置き方の印から、包みの名前と版を読む（版の後ろの _…・スコープの +）', () => {
    const source = [
      '//#region src/server/mcp.ts',
      'const a = 1;',
      '//#region ../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/dist/core.js',
      '//#region ../../node_modules/.pnpm/ajv-formats@3.0.1_ajv@8.18.0/node_modules/ajv-formats/dist/index.js',
      '//#region ../../node_modules/.pnpm/@cfworker+json-schema@4.1.1/node_modules/@cfworker/json-schema/dist/esm/index.js',
      '//#region rolldown:runtime',
      '//#endregion',
    ].join('\n');
    expect(bundledInside(source, 'pkg')).toEqual({
      found: [
        { name: 'ajv', version: '8.18.0', within: 'pkg' },
        { name: 'ajv-formats', version: '3.0.1', within: 'pkg' },
        { name: '@cfworker/json-schema', version: '4.1.1', within: 'pkg' },
      ],
      unread: [],
    });
  });

  it.each([
    ['前の版の印', 'ajv@9.0.0-beta.1', '9.0.0-beta.1'],
    ['組み立ての情報', 'ajv@9.0.0+build.5', '9.0.0+build.5'],
    ['前の版の印と、後ろの _…', 'ajv@9.0.0-rc.2_zod@4.6.7', '9.0.0-rc.2'],
    ['0 だけの数', 'ajv@0.0.0', '0.0.0'],
    ['前の版の印の、0 だけの数', 'ajv@1.0.0-0', '1.0.0-0'],
    ['前の版の印の、0 で始まる英数字', 'ajv@1.0.0-01a.x-y', '1.0.0-01a.x-y'],
    ['組み立ての情報の、0 で始まる数', 'ajv@1.0.0+001', '1.0.0+001'],
    ['前の版の印と組み立ての情報', 'ajv@1.0.0-alpha.1+build.007', '1.0.0-alpha.1+build.007'],
  ])('SemVer の形の版は読む（%s）', (_label, folder, version) => {
    const source = `//#region ../../node_modules/.pnpm/${folder}/node_modules/ajv/dist/core.js\n`;
    expect(bundledInside(source, 'pkg')).toEqual({ found: [{ name: 'ajv', version, within: 'pkg' }], unread: [] });
  });

  it('CRLF の改行でも読む', () => {
    const source = '//#region ../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/dist/core.js\r\nconst a = 1;\r\n';
    expect(bundledInside(source, 'pkg').found).toEqual([{ name: 'ajv', version: '8.18.0', within: 'pkg' }]);
  });

  it.each([
    ['pnpm でない置き方', '../../node_modules/ajv/dist/core.js'],
    ['フォルダーと包みの名前の食い違い', '../../node_modules/.pnpm/ajv@8.18.0/node_modules/fast-uri/index.js'],
    ['版の無いフォルダー', '../../node_modules/.pnpm/ajv/node_modules/ajv/dist/core.js'],
    ['数でない版', '../../node_modules/.pnpm/ajv@latest/node_modules/ajv/dist/core.js'],
    ['後ろに余りの付いた版', '../../node_modules/.pnpm/ajv@8.18.0broken/node_modules/ajv/dist/core.js'],
    ['4 つの数の版', '../../node_modules/.pnpm/ajv@8.18.0.1/node_modules/ajv/dist/core.js'],
    ['後ろに別の @ の付いた版', '../../node_modules/.pnpm/ajv@8.18.0@other/node_modules/ajv/dist/core.js'],
    ['数の欠けた版', '../../node_modules/.pnpm/ajv@8.18/node_modules/ajv/dist/core.js'],
    ['頭に余りの 0 の付いた数', '../../node_modules/.pnpm/ajv@08.18.0/node_modules/ajv/dist/core.js'],
    ['頭に余りの 0 の付いた、3 つ目の数', '../../node_modules/.pnpm/ajv@8.18.00/node_modules/ajv/dist/core.js'],
    ['前の版の印の、頭に余りの 0 の付いた数', '../../node_modules/.pnpm/ajv@8.18.0-01/node_modules/ajv/dist/core.js'],
    ['前の版の印の、空の部分', '../../node_modules/.pnpm/ajv@8.18.0-beta..1/node_modules/ajv/dist/core.js'],
    ['空の組み立ての情報', '../../node_modules/.pnpm/ajv@8.18.0+/node_modules/ajv/dist/core.js'],
    ['包みの中のファイルの無い道筋', '../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv'],
  ])('node_modules の下を指すが読めない印は unread（%s）', (_label, path) => {
    expect(bundledInside(`//#region ${path}\n`, 'pkg')).toEqual({ found: [], unread: [path] });
  });

  it('行の頭の印だけを読む（文字列やコメントの中の、行の途中の印は読まない）', () => {
    const source = 'const text = "//#region ../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/x.js";\n';
    expect(bundledInside(source, 'pkg')).toEqual({ found: [], unread: [] });
  });
});

describe('bundledInsideSection', () => {
  it('重なりを除き、まとめた包み・名前の順に並べ、ライセンスと出どころを表から書く（知らない包みは空）', () => {
    const section = bundledInsideSection([
      { name: 'fast-uri', version: '3.1.9', within: 'b-pkg' },
      { name: 'ajv', version: '8.18.0', within: 'b-pkg' },
      { name: 'ajv', version: '8.18.0', within: 'b-pkg' },
      { name: 'unknown-pkg', version: '1.0.0', within: 'a-pkg' },
    ]);
    const rows = section.split('\n').filter((line) => line.startsWith('| ') && !line.startsWith('| Package') && !line.startsWith('| :'));
    expect(rows).toEqual([
      '| unknown-pkg | 1.0.0 |  |  | a-pkg |',
      '| ajv | 8.18.0 | MIT | https://github.com/ajv-validator/ajv | b-pkg |',
      '| fast-uri | 3.1.9 | BSD-3-Clause | https://github.com/fastify/fast-uri | b-pkg |',
    ]);
    expect(section).toContain('\n## Packages bundled inside the dependencies above\n');
    expect(section).toContain('\n| Package | Version | License | Repository | Bundled inside |\n| :--- | :--- | :--- | :--- | :--- |\n');
    expect(section.endsWith('|\n')).toBe(true);
  });
});

describe('bundledInsideLicenses（組み立ての終わりに、ライセンスの表記へ節を足す）', () => {
  const made: string[] = [];

  afterEach(() => {
    for (const dir of made.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  /** 偽の node_modules に、`files`（node_modules からの道筋 → 中身）を置き、絶対パスを返す。 */
  function fakeModules(files: Record<string, string>): Record<string, string> {
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-mcp-licenses-'));
    made.push(root);
    return Object.fromEntries(
      Object.entries(files).map(([path, content]) => {
        const absolute = join(root, 'node_modules', path);
        mkdirSync(dirname(absolute), { recursive: true });
        writeFileSync(absolute, content);
        return [path, absolute];
      }),
    );
  }

  type FakeBundle = Record<string, { type: 'chunk'; modules: Record<string, { renderedLength: number }> } | { type: 'asset'; source: string }>;

  /** プラグインの generateBundle を、偽の組み立ての結果で呼ぶ（`this.error` は例外にする）。 */
  function generate(bundle: FakeBundle): void {
    const hook = bundledInsideLicenses().generateBundle as unknown as {
      readonly order: string;
      readonly handler: (this: { error(message: string): never }, options: unknown, bundle: FakeBundle) => void;
    };
    expect(hook.order).toBe('post');
    hook.handler.call(
      {
        error(message: string): never {
          throw new Error(message);
        },
      },
      {},
      bundle,
    );
  }

  const AJV = '//#region ../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/dist/core.js\nconst a = 1;\n';
  const URI = '//#region ../../node_modules/.pnpm/fast-uri@3.1.9/node_modules/fast-uri/index.js\nconst u = 1;\n';
  const LICENSES = '# Licenses\n\nThe app bundles dependencies which contain the following licenses:\n\n';

  it('使われた（書き出した長さのある）依存のファイルだけを読み、節を表記の終わりに足す（?・# の後ろは除いて読む）', () => {
    const paths = fakeModules({
      '@scope/pkg/dist/index.mjs': AJV,
      '@scope/pkg/dist/unused.mjs': URI,
      'other/dist/index.mjs': URI,
    });
    const bundle: FakeBundle = {
      'z80-lens-mcp.mjs': {
        type: 'chunk',
        modules: {
          [`${paths['@scope/pkg/dist/index.mjs']}?commonjs-es-import`]: { renderedLength: 10 },
          [paths['@scope/pkg/dist/unused.mjs'] ?? '']: { renderedLength: 0 },
          '/repo/src/mcp/main.ts': { renderedLength: 10 },
        },
      },
      [MCP_LICENSE_FILE]: { type: 'asset', source: LICENSES },
    };
    generate(bundle);
    const license = bundle[MCP_LICENSE_FILE];
    expect(license).toEqual({
      type: 'asset',
      source: `${LICENSES.replace(/\n*$/, '\n')}${bundledInsideSection([{ name: 'ajv', version: '8.18.0', within: '@scope/pkg' }])}`,
    });
  });

  it('まとめて入っている包みが無ければ、表記を変えない', () => {
    const paths = fakeModules({ 'plain/index.mjs': 'export const a = 1;\n' });
    const bundle: FakeBundle = {
      'z80-lens-mcp.mjs': { type: 'chunk', modules: { [paths['plain/index.mjs'] ?? '']: { renderedLength: 5 } } },
      [MCP_LICENSE_FILE]: { type: 'asset', source: LICENSES },
    };
    generate(bundle);
    expect(bundle[MCP_LICENSE_FILE]).toEqual({ type: 'asset', source: LICENSES });
  });

  it('ライセンスを調べていない包みがあれば、組み立てを止める', () => {
    const paths = fakeModules({
      'pkg/index.mjs': '//#region ../../node_modules/.pnpm/left-pad@1.3.0/node_modules/left-pad/index.js\n',
    });
    expect(() =>
      generate({
        'z80-lens-mcp.mjs': { type: 'chunk', modules: { [paths['pkg/index.mjs'] ?? '']: { renderedLength: 5 } } },
        [MCP_LICENSE_FILE]: { type: 'asset', source: LICENSES },
      }),
    ).toThrow(/ライセンスを調べていない包みがある: left-pad/);
  });

  it.each(['constructor', 'toString', 'hasOwnProperty', '__proto__'])(
    'オブジェクトが受け継ぐ名前（%s）の包みも、表に無ければ組み立てを止める',
    (name) => {
      const paths = fakeModules({
        'pkg/index.mjs': `//#region ../../node_modules/.pnpm/${name}@1.0.0/node_modules/${name}/index.js\n`,
      });
      expect(() =>
        generate({
          'z80-lens-mcp.mjs': { type: 'chunk', modules: { [paths['pkg/index.mjs'] ?? '']: { renderedLength: 5 } } },
          [MCP_LICENSE_FILE]: { type: 'asset', source: LICENSES },
        }),
      ).toThrow(`ライセンスを調べていない包みがある: ${name}`);
      // 節だけを作っても、受け継いだ値（関数など）をライセンスの欄に書かない。
      expect(bundledInsideSection([{ name, version: '1.0.0', within: 'pkg' }])).toContain(`| ${name} | 1.0.0 |  |  | pkg |`);
    },
  );

  it('包みと版を読めない印があれば、組み立てを止める', () => {
    const paths = fakeModules({ 'pkg/index.mjs': '//#region ../../node_modules/ajv/dist/core.js\n' });
    expect(() =>
      generate({
        'z80-lens-mcp.mjs': { type: 'chunk', modules: { [paths['pkg/index.mjs'] ?? '']: { renderedLength: 5 } } },
        [MCP_LICENSE_FILE]: { type: 'asset', source: LICENSES },
      }),
    ).toThrow(/読めない元のファイルの印がある: pkg: \.\.\/\.\.\/node_modules\/ajv\/dist\/core\.js/);
  });

  it('ライセンスの表記が無ければ、組み立てを止める', () => {
    expect(() => generate({ 'z80-lens-mcp.mjs': { type: 'chunk', modules: {} } })).toThrow(`${MCP_LICENSE_FILE} が無い`);
  });
});

describe('LrexOS の著作権の表示（docs/architecture.md S4b-3 (c)。4B1-M09）', () => {
  it('MCP の組み立てには、lrexos-LICENSE.txt を出す部品を入れない（サイトだけが LrexOS を配る）', () => {
    const names = ((mcpConfig.plugins ?? []).flat() as Plugin[]).map((plugin) => plugin.name);
    // 空振りしない（MCP の設定のプラグインを読めている）。
    expect(names).toContain('z80-lens:bundled-inside-licenses');
    expect(names).not.toContain('z80-lens:lrexos-license');
  });
});

describe('組み立てたものの置き場所', () => {
  it('dist-mcp/ は git に入れない（.gitignore）', () => {
    for (const name of [MCP_ENTRY_FILE, MCP_LICENSE_FILE]) {
      const result = spawnSync('git', ['check-ignore', '--no-index', '-q', `${MCP_OUT_DIR}/${name}`], { cwd: ROOT });
      expect(result.status, name).toBe(0);
    }
  });
});

describe('今の MCP の SDK の配布物', () => {
  /** SDK の包みの、組み立てに入りうる JavaScript のファイル（型の宣言と .map は除く）。 */
  function sdkFiles(): { readonly within: string; readonly path: string }[] {
    return ['@modelcontextprotocol/server', '@modelcontextprotocol/core'].flatMap((within) => {
      const dir = join(ROOT, 'node_modules', within, 'dist');
      return readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.(?:mjs|cjs|js)$/.test(name))
        .map((name) => ({ within, path: join(dir, name) }));
    });
  }

  it('印をすべて読め、まとめて入っている包みは、どれもライセンスを調べた表にある（SDK の版を上げたら見直す）', () => {
    const scans = sdkFiles().map(({ within, path }) => bundledInside(readFileSync(path, 'utf8'), within));
    expect(scans.flatMap(({ unread }) => unread)).toEqual([]);
    const names = [...new Set(scans.flatMap(({ found }) => found.map(({ name }) => name)))].sort();
    expect(names).toEqual(Object.keys(BUNDLED_INSIDE_LICENSES).sort());
  });
});
