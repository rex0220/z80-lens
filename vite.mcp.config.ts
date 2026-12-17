// ローカル MCP サーバーの組み立て（docs/architecture.md S2c2-6）。`npm run build:mcp`。
//
// src/mcp/main.ts を、Node.js 向けの 1 つのファイル dist-mcp/z80-lens-mcp.mjs にまとめる。依存（MCP の SDK・zod）も
// 中に入れ、外に残るのは `node:` の組み込みだけ（起動に node_modules が要らない）。サイト（dist/）には入らない。
// テストのファイルを入れない守りは、サイトの組み立てと同じもの（vite.config.ts の forbidTestFiles）。

import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { forbidTestFiles } from './vite.config.ts';

/** 組み立てたもののフォルダーとファイルの名前。 */
export const MCP_OUT_DIR = 'dist-mcp';
export const MCP_ENTRY_FILE = 'z80-lens-mcp.mjs';
export const MCP_LICENSE_FILE = 'third-party-licenses.md';

/**
 * 依存の配布物の中に、まとめて入っている包み（`@modelcontextprotocol/server` の dist/ の ajv など）の、ライセンスの
 * 種類と出どころ（npm の登録の情報で確かめた。2026-12-17）。Vite のライセンスの表記は package.json のある包みだけを
 * 拾うので、これらは出ない。配布物にも、これらのライセンスの文は無い。組み立てたものに、ここに無い包みが入って
 * いたら、組み立てを止める（調べて足す）。
 */
export const BUNDLED_INSIDE_LICENSES: Readonly<Record<string, { readonly license: string; readonly repository: string }>> = {
  ajv: { license: 'MIT', repository: 'https://github.com/ajv-validator/ajv' },
  'ajv-formats': { license: 'MIT', repository: 'https://github.com/ajv-validator/ajv-formats' },
  'fast-uri': { license: 'BSD-3-Clause', repository: 'https://github.com/fastify/fast-uri' },
  'json-schema-traverse': { license: 'MIT', repository: 'https://github.com/epoberezkin/json-schema-traverse' },
  'fast-deep-equal': { license: 'MIT', repository: 'https://github.com/epoberezkin/fast-deep-equal' },
  'content-type': { license: 'MIT', repository: 'https://github.com/jshttp/content-type' },
  '@cfworker/json-schema': { license: 'MIT', repository: 'https://github.com/cfworker/cfworker' },
};

/** まとめて入っている包み 1 つ（どの包みの中に、どの版が）。 */
export interface BundledInside {
  readonly name: string;
  readonly version: string;
  readonly within: string;
}

/** まとめたファイルに残る、元のファイルの印（`//#region ../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/…`）の、道筋。 */
const REGION = /^\/\/#region ([^\n]*)$/gm;

/**
 * 印の道筋の、pnpm の置き方。1 つ目は pnpm のフォルダーの名前（`名前@版` の後ろに `_…` が付くことがある。スコープの
 * `/` は `+`）、2 つ目は包みの名前。
 */
const PNPM_PATH = /node_modules\/\.pnpm\/([^/]+)\/node_modules\/((?:@[^/]+\/)?[^/]+)\//;

/**
 * 版の形（SemVer 2.0.0。semver.org が勧める正規表現そのまま: 数は頭に余りの 0 を付けない、前の版の印の数だけの
 * 部分も同じ、組み立ての情報は付けてよい）。全体が合うものだけを読む。
 */
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/** ライセンスを調べた表にある包みか（`constructor` のような、オブジェクトが受け継ぐ名前は当てない）。 */
function isKnownInside(name: string): boolean {
  return Object.hasOwn(BUNDLED_INSIDE_LICENSES, name);
}

/** `node_modules` の下の包みの名前（スコープつきも）。`node_modules` の下でなければ undefined。 */
function packageOf(id: string): string | undefined {
  const match = /[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)[\\/][^]*$/.exec(id);
  return match?.[1]?.replace('\\', '/');
}

/** 依存の配布物のファイル 1 つを読んだ結果。 */
export interface BundledInsideScan {
  /** まとめて入っている包み（印の順）。 */
  readonly found: BundledInside[];
  /** `node_modules` の下を指すが、包みと版を読めない印の道筋（置き方が変わったら、見落とさずに止めるため）。 */
  readonly unread: string[];
}

/** `source`（依存の配布物のファイル）の中に、まとめて入っている包み。 */
export function bundledInside(source: string, within: string): BundledInsideScan {
  const found: BundledInside[] = [];
  const unread: string[] = [];
  for (const [, path = ''] of source.matchAll(REGION)) {
    if (!path.includes('node_modules/')) {
      continue;
    }
    const [, folder = '', name = ''] = PNPM_PATH.exec(path) ?? [];
    const prefix = `${name.replace('/', '+')}@`;
    const version = folder.startsWith(prefix) ? (folder.slice(prefix.length).split('_')[0] ?? '') : '';
    if (name !== '' && SEMVER.test(version)) {
      found.push({ name, version, within });
    } else {
      unread.push(path);
    }
  }
  return { found, unread };
}

/** ライセンスの表記の終わりに足す節。 */
export function bundledInsideSection(found: readonly BundledInside[]): string {
  const rows = [...new Map(found.map((each) => [`${each.within} ${each.name}@${each.version}`, each])).values()]
    .sort((a, b) => a.within.localeCompare(b.within) || a.name.localeCompare(b.name))
    .map((each) => {
      const known = isKnownInside(each.name) ? BUNDLED_INSIDE_LICENSES[each.name] : undefined;
      return `| ${each.name} | ${each.version} | ${known?.license ?? ''} | ${known?.repository ?? ''} | ${each.within} |`;
    });
  return [
    '',
    '## Packages bundled inside the dependencies above',
    '',
    'These packages are compiled into the files of a dependency above (they have no package of their own in',
    'node_modules, so the list above does not show them). The dependency does not ship their license texts;',
    'see each repository for the full text.',
    '',
    '| Package | Version | License | Repository | Bundled inside |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...rows,
    '',
  ].join('\n');
}

/**
 * 組み立てたものに入った依存のファイルから、まとめて入っている包みを拾い、ライセンスの表記の終わりに足す。
 * 知らない包み（BUNDLED_INSIDE_LICENSES に無いもの）があれば、組み立てを止める。
 */
export function bundledInsideLicenses(): Plugin {
  return {
    name: 'z80-lens:bundled-inside-licenses',
    apply: 'build',
    generateBundle: {
      // Vite のライセンスの表記（build.license）が出来てから足す。
      order: 'post',
      handler(_options, bundle) {
        const found: BundledInside[] = [];
        const unread: string[] = [];
        for (const output of Object.values(bundle)) {
          if (output.type !== 'chunk') {
            continue;
          }
          for (const [id, module] of Object.entries(output.modules)) {
            const within = packageOf(id);
            if (within !== undefined && module.renderedLength > 0) {
              const scan = bundledInside(readFileSync(id.replace(/[?#][^]*$/, ''), 'utf8'), within);
              found.push(...scan.found);
              unread.push(...scan.unread.map((path) => `${within}: ${path}`));
            }
          }
        }
        if (unread.length > 0) {
          this.error(`依存の中の、包みと版を読めない元のファイルの印がある: ${unread.slice(0, 5).join(' / ')}（vite.mcp.config.ts の bundledInside を直す）`);
        }
        const unknown = [...new Set(found.map((each) => each.name))].filter((name) => !isKnownInside(name));
        if (unknown.length > 0) {
          this.error(`依存の中にまとめて入っている、ライセンスを調べていない包みがある: ${unknown.join(', ')}（vite.mcp.config.ts の BUNDLED_INSIDE_LICENSES に足す）`);
        }
        const licenses = bundle[MCP_LICENSE_FILE];
        if (licenses?.type !== 'asset' || typeof licenses.source !== 'string') {
          this.error(`${MCP_LICENSE_FILE} が無い（build.license）`);
        }
        if (found.length > 0) {
          licenses.source = `${licenses.source.replace(/\n*$/, '\n')}${bundledInsideSection(found)}`;
        }
      },
    },
  };
}

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  plugins: [...forbidTestFiles(), bundledInsideLicenses()],
  // サイトの公開用のファイル（public/）は入れない。
  publicDir: false,
  define: { __Z80_LENS_VERSION__: JSON.stringify(version) },
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: 'src/mcp/main.ts',
    outDir: MCP_OUT_DIR,
    emptyOutDir: true,
    target: 'node22',
    // 中に入れた依存のライセンスの表記（docs/architecture.md S2c2-11 の 2）。
    license: { fileName: MCP_LICENSE_FILE },
    rolldownOptions: {
      output: { format: 'es', entryFileNames: MCP_ENTRY_FILE },
    },
  },
});
