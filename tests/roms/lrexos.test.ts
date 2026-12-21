import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LREXOS_PARTS } from '../../src/roms/lrexos';
import { moduleReferences, resolveRelativeImport } from '../helpers/import-scan';
import type { ModuleReference } from '../helpers/import-scan';

// lrexos モードの部品（src/roms/lrexos/）と、取り込んだ成果物（os/lrexos/。docs/architecture.md S4b-3 (c)・(d)）:
//
// - os/lrexos/ の 4 つのファイルは、マニフェストの大きさと SHA-256 に合う（取り込んだ後の、手の書き換えを見つける）
// - 部品の中身は、os/lrexos/ のファイルそのまま。版は、マニフェストの version
// - os/lrexos/README.md（手で書く）の版・コミット・SDCC の版は、マニフェストと同じ（取り込み直した後の、書き写し
//   忘れを見つける。4B1-m05。docs/architecture.md S4b-33）
// - src/roms/lrexos/ を読むのは、src/ui/lrexos-kit-loader.ts の `import()` だけ。組み立て（src/ui/model/lrexos-kit.ts。
//   src/hostfs/ の実装を含む）も、値として読むのはローダーの `import()` だけ（ほかは型だけ）。普通の import で
//   読むと、始めに読むファイルに OS と src/hostfs/ が入る。`.js` などの拡張子を付けた書き方も、同じ行き先とみなす
//   （Vite は `./x.js` から `./x.ts` を読む。4B4-C01）
// - src/ のモジュールの参照は、どれも文字列で書き、`import.meta.glob` を使わない（行き先を読めない参照では、上の
//   確かめができない。CP/M の部品も同じ。4B4-C02。docs/architecture.md S4b-12）
// - src/ に置くファイルは、検査で読む `.ts`・`.tsx` と、名前で決めた CSS・tsconfig だけ。シンボリックリンクは
//   置かない（`.mjs`・`package.json`・リンクを経ると、検査が読まずに、組み立てを読める。4B5-C02・4B6-C01・C02）
// - src/ の CSS は、ファイルを読まない（`url(` などで、os/lrexos/ の成果物を始めに読む CSS に埋め込める。4B6-C03）
// 要件: Stage 4b の Z-05・REL-04・TST-03。
const ROOT_DIR = fileURLToPath(new URL('../..', import.meta.url));
const SRC_DIR = join(ROOT_DIR, 'src');
const LREXOS_DIR = join(ROOT_DIR, 'os', 'lrexos');
const PARTS_DIR = join(SRC_DIR, 'roms', 'lrexos');
const KIT_FILE = join(SRC_DIR, 'ui', 'model', 'lrexos-kit');

/** 取り込むファイル（マニフェストの files。名前のバイトの順）。 */
const DIST_FILES = ['LICENSE', 'lrexos.ihx', 'lrexos.noi', 'rootfs.json'];

interface ManifestItem {
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
}

interface Manifest {
  readonly name: string;
  readonly version: string;
  readonly commit: string;
  readonly sdcc: string;
  readonly files: readonly ManifestItem[];
}

function readBytes(name: string): Buffer {
  return readFileSync(join(LREXOS_DIR, name));
}

const MANIFEST = JSON.parse(readBytes('manifest.json').toString('utf8')) as Manifest;

/** `target` が、`dir` そのものか、その中か。 */
function isInside(dir: string, target: string): boolean {
  const fromDir = relative(dir, target);
  return fromDir === '' || (!fromDir.startsWith('..') && !isAbsolute(fromDir));
}

interface Found extends ModuleReference {
  /** src/ からの相対パス（区切りは `/`）。 */
  readonly from: string;
  readonly file: string;
}

/** 検査で読むファイル（`.d.ts` を含む）。 */
const SCANNED = /\.tsx?$/;

/**
 * src/ に置いてよい、検査で読まないファイル（src/ からのパス。Tailwind の CSS と tsconfig）。足すときは、ここに足す
 * （`.json` を一律に許すと、`package.json` で、ディレクトリの行き先を組み立てに向けられる。4B6-C02）。
 */
const INERT_FILES: readonly string[] = ['mcp/tsconfig.json', 'ui/theme.css', 'ui/tsconfig.json'];

/** src/ の中のものの種類（リンクは辿らない）。 */
type EntryKind = 'file' | 'directory' | 'other';

/** src/ の中のすべてのもの（src/ からのパス。区切りは `/`）と、その種類。 */
function srcEntries(): { path: string; kind: EntryKind }[] {
  return readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' })
    .map((path) => {
      const stat = lstatSync(join(SRC_DIR, path));
      const kind: EntryKind = stat.isFile() ? 'file' : stat.isDirectory() ? 'directory' : 'other';
      return { path: path.split(sep).join('/'), kind };
    })
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** 置いてはいけないもの: リンクなど（普通のファイルでも、本当のディレクトリでもない）と、決めていないファイル。 */
function misplaced(entries: readonly { path: string; kind: EntryKind }[]): string[] {
  return entries
    .filter(({ path, kind }) => kind === 'other' || (kind === 'file' && !SCANNED.test(path) && !INERT_FILES.includes(path)))
    .map(({ path, kind }) => (kind === 'other' ? `${path}（リンクなど）` : path));
}

/**
 * CSS の中の、ファイルを読む書き方: `url(`・`image-set(`、エスケープ（`\75 rl(` のように書ける）、`'tailwindcss'` の
 * `@import` のほかの `@import`・`@plugin`・`@config`・`@reference`（4B6-C03）。
 */
function cssLoads(text: string): string[] {
  const found = [...text.matchAll(/\b(?:url|image-set)\s*\(/gi)].map((match) => match[0]);
  if (text.includes('\\')) {
    found.push('\\');
  }
  for (const match of text.matchAll(/@(import|plugin|config|reference)\b\s*([^;{]*)/gi)) {
    const rule = `@${(match[1] ?? '').toLowerCase()} ${(match[2] ?? '').trim()}`;
    if (rule !== "@import 'tailwindcss'") {
      found.push(rule);
    }
  }
  return found;
}

/** src/ のすべてのファイル（`.ts`・`.tsx`）の、ほかのモジュールへの参照。 */
function allReferences(): Found[] {
  return readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' })
    .filter((path) => SCANNED.test(path))
    .map((path) => join(SRC_DIR, path))
    .sort()
    .flatMap((file) =>
      moduleReferences(file, readFileSync(file, 'utf8')).map((reference) => ({
        ...reference,
        file,
        from: relative(SRC_DIR, file).split(sep).join('/'),
      })),
    );
}

/**
 * `specifier`（`file` に書いたもの）の行き先（`?raw` などの後ろの印と、JavaScript・TypeScript の拡張子を除く）。
 * 相対パスでなければ undefined。
 */
function targetOf(file: string, specifier: string): string | undefined {
  return resolveRelativeImport(file, specifier.replace(/[?#].*$/, '').replace(/\.(?:[cm]?[jt]s|[jt]sx)$/, ''));
}

/** `specifier` が、src/roms/lrexos/ を指すか。 */
function pointsToParts(file: string, specifier: string): boolean {
  const target = targetOf(file, specifier);
  return target !== undefined && isInside(PARTS_DIR, target);
}

/** `specifier` が、組み立て（src/ui/model/lrexos-kit.ts）を指すか。 */
function pointsToKit(file: string, specifier: string): boolean {
  return targetOf(file, specifier) === KIT_FILE;
}

describe('取り込んだ成果物（os/lrexos/）とマニフェスト', () => {
  // 取り込みの道具は、files の順やキーの順を問わない。ここでは、LrexOS の tools/manifest.ts が書く形（AD-35。キーの順、
  // files は名前のバイトの順）まで確かめる（取り込んだものが、LrexOS の make dist の出力そのままであること。4B4-m03）
  it('マニフェストの形: name・版・コミット・SDCC の版・4 つのファイル（LrexOS の AD-35 の書く順のまま）', () => {
    expect(Object.keys(MANIFEST)).toEqual(['name', 'version', 'commit', 'sdcc', 'files']);
    expect(MANIFEST.name).toBe('lrexos');
    expect(MANIFEST.version).toMatch(/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/);
    expect(MANIFEST.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(MANIFEST.sdcc).toBe('4.6.0');
    expect(MANIFEST.files.map(({ path }) => path)).toEqual(DIST_FILES);
    for (const item of MANIFEST.files) {
      expect(Object.keys(item)).toEqual(['path', 'size', 'sha256']);
    }
  });

  it.each(DIST_FILES)('%s の大きさと SHA-256 が、マニフェストと同じ', (name) => {
    const item = MANIFEST.files.find(({ path }) => path === name);
    const bytes = readBytes(name);
    expect(bytes.length).toBe(item?.size);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(item?.sha256);
  });

  it('os/lrexos/ の中は、5 つのファイル（と、手で書く README.md）だけで、どれも普通のファイル', () => {
    const names = readdirSync(LREXOS_DIR).sort();
    expect(names.filter((name) => name !== 'README.md')).toEqual([...DIST_FILES, 'manifest.json'].sort());
    for (const name of names) {
      expect(lstatSync(join(LREXOS_DIR, name)).isFile(), name).toBe(true);
    }
  });

  it('取り込みの作業のディレクトリ（os/lrexos.new/・os/lrexos.old/）が残っていない', () => {
    expect(readdirSync(join(ROOT_DIR, 'os')).filter((name) => name.startsWith('lrexos.'))).toEqual([]);
  });

  it('README.md の版・コミット・SDCC の版は、マニフェストと同じ（英・日の欄のそれぞれに 1 回だけ。4B1-m05・4B17-m04・4B18-M03・4B19）', () => {
    // 改行は、CRLF・CR の作業コピーでも同じに読む。
    const text = readBytes('README.md').toString('utf8').replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    // 項目の名前で、候補の行を探す（表のセル・箇条の前後の空白は問わない）。候補が 1 行だけのときに、形と値を見る。
    // 表の行は、初めと終わりの縦棒を省いても、表の行になる（4B19-M01）。縦棒を含む行を、みな候補の元にする。
    const tableValues = (name: string): string[] =>
      lines.flatMap((line) => {
        if (!line.includes('|')) {
          return [];
        }
        const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
        return cells[0]?.replace(/\s+/g, ' ').toLowerCase() === name.toLowerCase() ? [cells.slice(1).join('|')] : [];
      });
    const listValues = (name: string): string[] =>
      lines.flatMap((line) => {
        const match = /^\s*[-*+]\s*([^:：]+?)\s*[:：]\s*(.*?)\s*$/.exec(line);
        if (match?.[1] !== name) {
          return [];
        }
        // 記号の後に空白が無い行は、箇条にならない（4B19-m01）。候補には数え（重複を見逃さない）、形の誤りにする。
        return [/^\s*[-*+][ \t]+/.test(line) ? (match[2] ?? '') : `（箇条でない行）${line}`];
      });
    const fields: readonly (readonly [string, readonly string[], RegExp, string])[] = [
      ['英の LrexOS version', tableValues('LrexOS version'), /^(.*)$/, MANIFEST.version],
      ['英の LrexOS commit', tableValues('LrexOS commit'), /^`(.*)`$/, MANIFEST.commit],
      ['英の Built with', tableValues('Built with'), /^SDCC (\S+) \(`make dist` in the LrexOS repository\)$/, MANIFEST.sdcc],
      ['日の版', listValues('版'), /^(.*)$/, MANIFEST.version],
      ['日のコミット', listValues('コミット'), /^`(.*)`$/, MANIFEST.commit],
      ['日のビルド', listValues('ビルド'), /^SDCC (\S+)（LrexOS のリポジトリの `make dist`）$/, MANIFEST.sdcc],
    ];
    for (const [label, values, form, value] of fields) {
      expect(values, label).toHaveLength(1);
      expect(form.exec(values[0] ?? '')?.[1], label).toBe(value);
    }
    // 補助: 欄のほかにも、古い版・コミットを書いていない。版は 数.数.数（前の v・後ろの文の終わりの . は付いてよい）、
    // コミットは 16 進の 7〜40 文字で、英字を含む語（大文字も。数字だけの語は、ふつうの数として除く）。
    const versions = text.match(/(?<![\d.])\d+\.\d+\.\d+(?!\d|\.\d)/g) ?? [];
    expect(new Set(versions)).toEqual(new Set([MANIFEST.version, MANIFEST.sdcc]));
    const hashes = (text.match(/(?<![0-9A-Za-z])[0-9A-Fa-f]{7,40}(?![0-9A-Za-z])/g) ?? []).filter((word) =>
      /[A-Fa-f]/.test(word),
    );
    expect(new Set(hashes.map((word) => word.toLowerCase()))).toEqual(new Set([MANIFEST.commit]));
  });
});

describe('部品の中身', () => {
  it('OS のイメージと初期 FS は、os/lrexos/ のファイルそのまま', () => {
    expect(LREXOS_PARTS.osHex).toBe(readBytes('lrexos.ihx').toString('utf8'));
    expect(LREXOS_PARTS.osHex.startsWith(':')).toBe(true);
    expect(LREXOS_PARTS.initialFsText).toBe(readBytes('rootfs.json').toString('utf8'));
    expect((JSON.parse(LREXOS_PARTS.initialFsText) as { readonly format?: unknown }).format).toBe('lrexos-fs');
  });

  it('版は、マニフェストの version', () => {
    expect(LREXOS_PARTS.version).toBe(MANIFEST.version);
  });

  it('部品のキーは、osHex・initialFsText・version の 3 つ', () => {
    expect(Object.keys(LREXOS_PARTS)).toEqual(['osHex', 'initialFsText', 'version']);
  });
});

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  const LOADER = join(SRC_DIR, 'ui', 'lrexos-kit-loader.ts');
  const MAIN = join(SRC_DIR, 'ui', 'main.tsx');
  const WORKBENCH = join(SRC_DIR, 'ui', 'model', 'workbench.ts');

  it.each([
    [LOADER, '../roms/lrexos', true],
    [LOADER, '../roms/lrexos/index', true],
    [LOADER, '../roms/lrexos?raw', true],
    [LOADER, '../roms/lrexos/raw-text', true],
    [LOADER, '../roms/lrexos/index.js', true],
    [MAIN, '../roms/lrexos', true],
    [LOADER, '../roms/lrexosx', false],
    [LOADER, '../roms/cpm', false],
    [LOADER, '../roms', false],
    [LOADER, 'roms/lrexos', false],
  ])('%s の %s が src/roms/lrexos/ を指すか: %s', (file, specifier, expected) => {
    expect(pointsToParts(file, specifier)).toBe(expected);
  });

  it.each([
    [LOADER, './model/lrexos-kit', true],
    [LOADER, './model/lrexos-kit.ts', true],
    [LOADER, './model/lrexos-kit.js', true],
    [LOADER, './model/lrexos-kit.mjs', true],
    [LOADER, './model/lrexos-kit.tsx', true],
    [LOADER, './model/lrexos-kit.cjs', true],
    [LOADER, './model/lrexos-kit.jsx', true],
    [LOADER, './model/lrexos-kit.mts', true],
    [LOADER, './model/lrexos-kit.cts', true],
    [WORKBENCH, './lrexos-kit', true],
    [WORKBENCH, './lrexos-kit.js?x', true],
    [WORKBENCH, './lrexos-kit?x', true],
    [LOADER, './model/cpm-kit', false],
    [LOADER, './model/lrexos-kit-extra', false],
    [LOADER, './model/lrexos-kit.d.ts', false],
    [LOADER, './model/lrexos-kit.json', false],
    [LOADER, './model/lrexos-kit.mtsx', false],
    [LOADER, './model/lrexos-kit.cjsx', false],
    [WORKBENCH, './lrexos', false],
  ])('%s の %s が組み立てを指すか: %s', (file, specifier, expected) => {
    expect(pointsToKit(file, specifier)).toBe(expected);
  });
});

describe('遅延読み込み（src/roms/lrexos/ と組み立ては import() だけ）', () => {
  it('src/ のファイルと、その参照を拾えている（検査の空振りを防ぐ）', () => {
    const froms = new Set(allReferences().map(({ from }) => from));
    expect(froms).toContain('roms/lrexos/index.ts');
    expect(froms).toContain('ui/lrexos-kit-loader.ts');
    expect(froms).toContain('ui/model/lrexos-kit.ts');
  });

  it('src/ の中は、検査で読む .ts・.tsx と、決めた CSS・tsconfig と、本当のディレクトリだけ（4B5-C02・4B6-C01・C02）', () => {
    const entries = srcEntries();
    expect(entries.filter(({ kind, path }) => kind === 'file' && SCANNED.test(path)).length).toBeGreaterThan(0);
    expect(misplaced(entries)).toEqual([]);
    const present = new Set(entries.filter(({ kind }) => kind === 'file').map(({ path }) => path));
    expect(INERT_FILES.filter((path) => !present.has(path))).toEqual([]);
  });

  it.each([
    ['ui/bridge.mts', 'file', false],
    ['ui/bridge.mjs', 'file', false],
    ['ui/bridge.js', 'file', false],
    ['ui/bridge.jsx', 'file', false],
    ['ui/bridge.cts', 'file', false],
    ['ui/bridge.vue', 'file', false],
    ['ui/bridge/package.json', 'file', false],
    ['ui/other.css', 'file', false],
    ['ui/other.json', 'file', false],
    ['ui/bridge.ts', 'other', false],
    ['ui/linked', 'other', false],
    ['ui/App.tsx', 'file', true],
    ['roms/lrexos/raw-text.d.ts', 'file', true],
    ['ui/theme.css', 'file', true],
    ['ui/tsconfig.json', 'file', true],
    ['mcp/tsconfig.json', 'file', true],
    ['ui/model', 'directory', true],
  ] as const)('%s（%s）を src/ に置いてよいか: %s（規則そのもの）', (path, kind, allowed) => {
    expect(misplaced([{ path, kind }])).toEqual(allowed ? [] : [kind === 'other' ? `${path}（リンクなど）` : path]);
  });

  it('src/ の CSS は、ファイルを読まない（url(・image-set(・エスケープ・tailwindcss のほかの @import など。4B6-C03）', () => {
    const css = INERT_FILES.filter((path) => path.endsWith('.css'));
    expect(css.length).toBeGreaterThan(0);
    expect(css.flatMap((path) => cssLoads(readFileSync(join(SRC_DIR, path), 'utf8')).map((load) => `${path}: ${load}`))).toEqual([]);
  });

  it.each([
    ['.probe { background: url(../../os/lrexos/rootfs.json?inline); }', ['url(']],
    ['.probe { background: URL ( "x.png" ); }', ['URL (']],
    ['.probe { background: image-set("x.png" 1x); }', ['image-set(']],
    ['.probe { background: -webkit-image-set("x.png" 1x); }', ['image-set(']],
    ['.probe { background: \\75 rl(x.png); }', ['\\']],
    ["@import './other.css';", ["@import './other.css'"]],
    ["@IMPORT 'tailwindcss' layer(base);", ["@import 'tailwindcss' layer(base)"]],
    ["@plugin './p.js';", ["@plugin './p.js'"]],
    ["@config './tailwind.config.js';", ["@config './tailwind.config.js'"]],
    ["@reference '../x.css';", ["@reference '../x.css'"]],
    ["@import 'tailwindcss';\n@source not '../../os';\n.a { color: red; }", []],
  ] as const)('CSS %j で、ファイルを読む書き方は %j（規則そのもの）', (text, expected) => {
    expect(cssLoads(text)).toEqual(expected);
  });

  it('src/ のモジュールの参照は、どれも文字列で書いた行き先で、import.meta.glob は無い（4B4-C02）', () => {
    const unreadable = allReferences()
      .filter(({ literal, kind }) => !literal || kind === 'glob')
      .map(({ from, specifier, kind }) => `${from}: ${kind} ${specifier}`);
    expect(unreadable).toEqual([]);
  });

  it('上の確かめは、glob と、文字列でない行き先を拾う（検査の空振りを防ぐ）', () => {
    const file = join(SRC_DIR, 'ui', 'App.tsx');
    const found = moduleReferences(
      file,
      "const a = import.meta.glob('../roms/*/index.ts', { eager: true });\nconst b = import('./model/' + name);\nconst c = import(`./model/${name}-kit`);\nconst d = import.meta.glob!('./model/*-kit.ts');",
    ).map(({ literal, kind }) => ({ literal, kind }));
    expect(found).toEqual([
      { literal: true, kind: 'glob' },
      { literal: false, kind: 'dynamic-import' },
      { literal: false, kind: 'dynamic-import' },
      { literal: true, kind: 'glob' },
    ]);
  });

  it('src/roms/lrexos/ を読むのは、src/ui/lrexos-kit-loader.ts の import() だけ', () => {
    const found = allReferences()
      .filter(({ file, specifier }) => !isInside(PARTS_DIR, file) && pointsToParts(file, specifier))
      .map(({ from, specifier, kind, literal }) => ({ from, specifier, kind, literal }));
    expect(found).toEqual([{ from: 'ui/lrexos-kit-loader.ts', specifier: '../roms/lrexos', kind: 'dynamic-import', literal: true }]);
  });

  it('組み立て（src/ui/model/lrexos-kit.ts）を値として読むのは、ローダーの import() だけ（ほかは型だけ）', () => {
    const found = allReferences()
      .filter(({ file, specifier, typeOnly }) => !typeOnly && pointsToKit(file, specifier))
      .map(({ from, specifier, kind }) => ({ from, specifier, kind }));
    expect(found).toEqual([{ from: 'ui/lrexos-kit-loader.ts', specifier: './model/lrexos-kit', kind: 'dynamic-import' }]);
  });

  it('src/roms/lrexos/ の中の参照は、os/lrexos/ の 3 つだけ（ほかの部品を巻き込まない）', () => {
    const inside = allReferences()
      .filter(({ file }) => isInside(PARTS_DIR, file))
      .map(({ from, specifier }) => ({ from, specifier }));
    expect(inside).toEqual(
      ['../../../os/lrexos/lrexos.ihx?raw', '../../../os/lrexos/manifest.json?raw', '../../../os/lrexos/rootfs.json?raw'].map(
        (specifier) => ({ from: 'roms/lrexos/index.ts', specifier }),
      ),
    );
  });
});
