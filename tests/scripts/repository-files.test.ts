import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import { SAMPLE_PROGRAMS } from '../../src/roms/samples';

// ルートの README（英語・日本語）、LICENSE、package.json（docs/architecture.md S1-5 (a)〜(c)）。
// 文の中身は比べない。日英で並びと、コード・キー・リンクが揃っていること、書いた名前が実在することを確かめる。

function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

interface PackageJson {
  readonly version?: unknown;
  readonly description?: unknown;
  readonly private?: unknown;
  readonly license?: unknown;
  readonly homepage?: unknown;
  readonly repository?: { readonly type?: unknown; readonly url?: unknown };
  readonly scripts: Readonly<Record<string, string>>;
  readonly engines?: { readonly node?: unknown };
}

const README_EN = read('README.md');
const README_JA = read('README.ja.md');
const READMES = [
  ['README.md', README_EN],
  ['README.ja.md', README_JA],
] as const;
const PACKAGE = JSON.parse(read('package.json')) as PackageJson;
const DEMO_URL = 'https://rex0220.github.io/z80-lens/';
const CROSS_LINKS = '[English](./README.md) | [日本語](./README.ja.md)';

/** `## ` で始まる見出しで分けた節（最初の見出しの前も 1 つの節）。 */
function sections(markdown: string): string[] {
  return markdown.split(/^## /m);
}

/** コードのブロックの中身。行の終わりの `# ...`（説明）は除く。 */
function codeBlocks(markdown: string): string[] {
  return [...markdown.matchAll(/^```\w*\n([\s\S]*?)^```/gm)].map(([, body]) =>
    (body ?? '')
      .split('\n')
      .map((line) => line.replace(/\s+#.*$/, '').trimEnd())
      .join('\n'),
  );
}

/** コードのブロックの外の、`...` で囲んだ部分。 */
function inlineCode(markdown: string): string[] {
  const outside = markdown.replace(/^```[\s\S]*?^```/gm, '');
  return [...outside.matchAll(/`([^`\n]+)`/g)].map(([, code]) => code ?? '').sort();
}

function keys(markdown: string): string[] {
  return [...markdown.matchAll(/<kbd>([^<]+)<\/kbd>/g)].map(([, key]) => key ?? '');
}

function links(markdown: string): string[] {
  return [...markdown.matchAll(/\]\(([^)\s]+)\)|<(https?:\/\/[^>\s]+)>/g)]
    .map(([, link, url]) => link ?? url ?? '')
    .sort();
}

/** 表の行（区切りの行を含む）の数。 */
function tableRows(section: string): number {
  return section.split('\n').filter((line) => line.trimStart().startsWith('|')).length;
}

describe('README の日英', () => {
  it.each(READMES)('%s の 1 行目は、2 つの README へのリンク', (_name, text) => {
    expect(text.split('\n')[0]).toBe(CROSS_LINKS);
  });

  it('見出しの数と、節ごとの表の行の数が同じ', () => {
    const en = sections(README_EN);
    const ja = sections(README_JA);
    expect(ja.length).toBe(en.length);
    expect(en.length).toBeGreaterThanOrEqual(6);
    expect(ja.map(tableRows)).toEqual(en.map(tableRows));
  });

  it('コードのブロックが同じ（説明のコメントを除く）', () => {
    expect(codeBlocks(README_EN).length).toBeGreaterThan(0);
    expect(codeBlocks(README_JA)).toEqual(codeBlocks(README_EN));
  });

  it('`...` で書いたもの（ポート・番地・名前など）が同じ', () => {
    expect(inlineCode(README_JA)).toEqual(inlineCode(README_EN));
  });

  it('キーの並びが同じ', () => {
    expect(keys(README_EN).length).toBeGreaterThan(0);
    expect(keys(README_JA)).toEqual(keys(README_EN));
  });

  it('リンク先が同じ', () => {
    expect(links(README_JA)).toEqual(links(README_EN));
  });
});

describe('README に書いた名前', () => {
  it.each(READMES)('%s のデモの URL は package.json の homepage', (_name, text) => {
    expect(PACKAGE.homepage).toBe(DEMO_URL);
    expect(text).toContain(`<${DEMO_URL}>`);
  });

  it.each(READMES)('%s の Node.js の版は、package.json の engines と同じ（22 系の 22.12.0 以降、または 24.0.0 以降）', (_name, text) => {
    expect(PACKAGE.engines?.node).toBe('^22.12.0 || >=24.0.0');
    expect(text).toMatch(/Node\.js 22\.x from 22\.12\.0, or 24\.0\.0 or later|Node\.js 22 系の 22\.12\.0 以降、または 24\.0\.0 以降/);
  });

  it.each(READMES)('%s の npm run は、どれも package.json にある', (_name, text) => {
    const used = [...text.matchAll(/npm run ([\w:-]+)/g)].map(([, script]) => script ?? '');
    expect(used.length).toBeGreaterThan(0);
    for (const script of used) {
      expect(PACKAGE.scripts, script).toHaveProperty([script]);
    }
  });

  it.each(READMES)('%s の ?sample= の id は、プリセットにある', (_name, text) => {
    const ids = [...text.matchAll(/\?sample=([\w-]+)/g)].map(([, id]) => id ?? '');
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(PRESET_PROGRAMS.map((preset) => preset.id)).toContain(id);
    }
  });

  it('サンプルの数は、今の一覧の数', () => {
    expect(README_EN).toContain(`${SAMPLE_PROGRAMS.length} small programs`);
    expect(README_JA).toContain(`小さなプログラム ${SAMPLE_PROGRAMS.length} 本`);
  });

  it.each(READMES)('%s のライセンスの節に、3 つの区分と同梱ライブラリのファイル', (_name, text) => {
    const license = sections(text).at(-1) ?? '';
    for (const part of ['LICENSE', 'src/roms/basic/', 'tests/fixtures/zexdoc/', 'dist/third-party-licenses.md']) {
      expect(license).toContain(part);
    }
    expect(license).toContain('@COPYLEFT ALL WRONGS RESERVED');
    expect(license).toContain('Copyright (c) 2017 Martin Malý');
  });
});

describe('LICENSE と package.json', () => {
  it('LICENSE は MIT で、著作権者は 2026 rex0220', () => {
    const lines = read('LICENSE').split('\n');
    expect(lines[0]).toBe('MIT License');
    expect(lines).toContain('Copyright (c) 2026 rex0220');
  });

  it('package.json: MIT、npm には出さない、英語の説明、リポジトリ', () => {
    expect(PACKAGE.license).toBe('MIT');
    expect(PACKAGE.private).toBe(true);
    expect(PACKAGE.description).toMatch(/^[\x20-\x7E]+$/);
    expect(PACKAGE.repository).toEqual({ type: 'git', url: 'git+https://github.com/rex0220/z80-lens.git' });
  });

  it('版は 1.2.1（S2b-15。1.2.0 は S2b-13、1.1.0 は S2a-14、1.0.0 は S1-6 (e)）', () => {
    expect(PACKAGE.version).toBe('1.2.1');
  });

  it('package-lock.json のルートも MIT で、版が同じ', () => {
    const lock = JSON.parse(read('package-lock.json')) as {
      readonly version?: unknown;
      readonly packages: Readonly<Record<string, { readonly license?: unknown; readonly version?: unknown }>>;
    };
    expect(lock.packages['']?.license).toBe('MIT');
    expect(lock.version).toBe(PACKAGE.version);
    expect(lock.packages['']?.version).toBe(PACKAGE.version);
  });

  it('デモの URL のパスは、GitHub Pages に置くときの base と同じ', () => {
    expect(new URL(DEMO_URL).pathname).toBe('/z80-lens/');
    for (const [, text] of READMES) {
      expect(text).toContain('VITE_BASE_PATH=/z80-lens/');
    }
  });
});
