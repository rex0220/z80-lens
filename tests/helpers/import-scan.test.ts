import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  extractModuleSpecifiers,
  findOutsideImports,
  isRelativeImportInside,
  listImports,
  listTypeScriptFiles,
  moduleReferences,
  resolveRelativeImport,
} from './import-scan';
import type { ModuleReference } from './import-scan';

const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));

/** `source` の参照の、行き先・書き方・型だけか・文字列か（位置を除く）。 */
function shapesOf(source: string, file = 'module.ts'): Omit<ModuleReference, 'start'>[] {
  return moduleReferences(file, source).map(({ specifier, literal, kind, typeOnly }) => ({ specifier, literal, kind, typeOnly }));
}

const value = (kind: ModuleReference['kind'], specifier: string): Omit<ModuleReference, 'start'> => ({
  specifier,
  literal: true,
  kind,
  typeOnly: false,
});
const typeOnly = (kind: ModuleReference['kind'], specifier: string): Omit<ModuleReference, 'start'> => ({
  specifier,
  literal: true,
  kind,
  typeOnly: true,
});

describe('moduleReferences（構文木で読む。S2c2-3）', () => {
  it('import 文: 名前・既定・名前空間・副作用だけ・型だけ・複数行', () => {
    const source = [
      "import { a } from './a';",
      'import type { B } from "../b";',
      "import * as c from './c';",
      "import d from 'react';",
      "import './setup';",
      'import"node:fs";',
      "import {\n  e,\n  f,\n} from\n  './multi';",
      "import { type G } from '../core';",
    ].join('\n');
    expect(shapesOf(source)).toEqual([
      value('import', './a'),
      typeOnly('import', '../b'),
      value('import', './c'),
      value('import', 'react'),
      value('import', './setup'),
      value('import', 'node:fs'),
      value('import', './multi'),
      // 名前ごとの type は値の参照（厳しい側）。
      value('import', '../core'),
    ]);
  });

  it('export … from・export * from（型だけのものも）。行き先の無い export は参照でない', () => {
    const source = [
      "export { a } from './a';",
      "export * from 'react-dom';",
      "export * as ns from './ns';",
      "export type { T } from './types';",
      "export type * from './more-types';",
      'export const x = 1;',
      'export { x as y };',
    ].join('\n');
    expect(shapesOf(source)).toEqual([
      value('export', './a'),
      value('export', 'react-dom'),
      value('export', './ns'),
      typeOnly('export', './types'),
      typeOnly('export', './more-types'),
    ]);
  });

  it('動的 import: 文字列・テンプレート文字列・2 つ目の引数があるもの', () => {
    const source = [
      "const a = await import('./lazy');",
      'const b = await import(`./template`);',
      "const c = await import('./json', { with: { type: 'json' } });",
      "const d = await import('./x',);",
    ].join('\n');
    expect(shapesOf(source)).toEqual([
      value('dynamic-import', './lazy'),
      value('dynamic-import', './template'),
      value('dynamic-import', './json'),
      value('dynamic-import', './x'),
    ]);
  });

  it('文字列でない行き先は、式のソースの文字をそのまま返す（相対パスの形にならない）', () => {
    const source = "const a = await import(name);\nconst b = await import(`./${name}`);\nconst c = require('./x' + suffix);";
    const references = shapesOf(source);
    expect(references).toEqual([
      { specifier: 'name', literal: false, kind: 'dynamic-import', typeOnly: false },
      { specifier: '`./${name}`', literal: false, kind: 'dynamic-import', typeOnly: false },
      { specifier: "'./x' + suffix", literal: false, kind: 'require', typeOnly: false },
    ]);
    const root = '/project/src/loader';
    expect(references.filter(({ specifier }) => isRelativeImportInside(root, `${root}/intel-hex.ts`, specifier))).toEqual([]);
  });

  it.each([
    "require('../core')",
    "require( \"../core\" )",
    "(require)('../core')",
    "((require))('../core')",
    "(0, require)('../core')",
    "require!('../core')",
    "require?.('../core')",
    "(require as (path: string) => unknown)('../core')",
    "(require satisfies unknown)('../core')",
    "(<never>require)('../core')",
    "(require<string>)('../core')",
    "(require /* ) */)!('../core')",
    "require\n(\n'../core'\n)",
    "[...require!('../core')]",
    "fn(...(require)('../core'));",
  ])('require の呼び出し %j（包んだ呼び出し先も）', (source) => {
    expect(shapesOf(source)).toEqual([value('require', '../core')]);
  });

  it.each([
    "obj.require('../core')",
    "module.require('../core')",
    "(obj.require)('../core')",
    "obj.require!('../core')",
    "(require, other)('../core')",
    "required('../core')",
    "requires('../core')",
    'if (obj.require) (run)();',
    'if (obj. /* enabled */ require) (run)();',
  ])('%j はモジュールの読み込みでない（参照なし）', (source) => {
    expect(shapesOf(source)).toEqual([]);
  });

  it('import X = require(…)（型だけのものも）と、型の位置の import(…)', () => {
    const source = [
      "import C = require('../core');",
      "import type D = require('../core/index');",
      "type E = typeof import('./e');",
      "type F = import('./f').Board;",
    ].join('\n');
    expect(shapesOf(source)).toEqual([
      value('import-equals', '../core'),
      typeOnly('import-equals', '../core/index'),
      typeOnly('import-type', './e'),
      typeOnly('import-type', './f'),
    ]);
  });

  it('new URL(…, import.meta.url) と import.meta.glob(…)。import.meta.url の無い URL は参照でない', () => {
    const source = [
      "const a = new URL('./a.wasm', import.meta.url);",
      "const b = new URL('https://example.com/x');",
      'const c = new URL(href);',
      'const d = new URL(name, import.meta.url);',
      "const e = import.meta.glob('./e/*.ts');",
      "const f = import.meta.glob(['./f/*.ts', '!./f/skip.ts']);",
      "const g = new URL('./g', location.href);",
    ].join('\n');
    expect(shapesOf(source)).toEqual([
      value('url', './a.wasm'),
      { specifier: 'name', literal: false, kind: 'url', typeOnly: false },
      value('glob', './e/*.ts'),
      value('glob', './f/*.ts'),
      value('glob', '!./f/skip.ts'),
    ]);
  });

  it.each([
    "import.meta.glob!('./k/*.ts', { eager: true })",
    "(import.meta.glob)('./k/*.ts')",
    "(import.meta.glob as never)('./k/*.ts')",
    "(0, import.meta.glob)('./k/*.ts')",
    "import.meta!.glob('./k/*.ts')",
    "(import.meta as ImportMeta).glob('./k/*.ts')",
    "import.meta['glob']('./k/*.ts')",
    "import.meta['glob' as const]('./k/*.ts')",
    'import.meta[`glob`](\'./k/*.ts\')',
    "import.meta[('glob')]('./k/*.ts')",
  ])('包んだ glob %j も拾う（4B5-C01・4B6-m01）', (source) => {
    expect(shapesOf(source)).toEqual([value('glob', './k/*.ts')]);
  });

  it.each([
    "new URL('./k.ts', import.meta.url!)",
    "new URL('./k.ts', (import.meta.url))",
    "new URL('./k.ts', import.meta.url as string)",
    "new URL('./k.ts', import.meta!.url)",
    "new (URL)('./k.ts', import.meta.url)",
    "new URL!('./k.ts', import.meta.url)",
    "new URL('./k.ts', import.meta['url' as const])",
  ])('包んだ new URL %j も拾う（4B5-C01・4B6-m01）', (source) => {
    expect(shapesOf(source)).toEqual([value('url', './k.ts')]);
  });

  it('空の並びの glob は、文字列でない行き先 1 つ（glob を使ったことを見落とさない。4B5-C01）', () => {
    expect(shapesOf('const k = import.meta.glob([]);')).toEqual([{ specifier: '[]', literal: false, kind: 'glob', typeOnly: false }]);
  });

  it.each(["obj.glob('./k/*.ts')", "meta.glob('./k/*.ts')", 'const u = import.meta.url;', "new URL('./k.ts', base.url)"])(
    '%j は参照でない',
    (source) => {
      expect(shapesOf(source)).toEqual([]);
    },
  );

  it('コメント・文字列・テンプレート文字列・正規表現の中は、参照でない', () => {
    const source = [
      "// import x from './a';",
      "/* require('./b') */",
      'const s = "import(\'./c\')";',
      "const t = `import './d'`;",
      "const r = /import '.\\/e'/;",
      "export const n = 1; // export * from './f'",
    ].join('\n');
    expect(shapesOf(source)).toEqual([]);
  });

  it('行き先の文字は、エスケープを戻した値（Stage 2c-1 の正規表現の走査は、エスケープで書いた行き先を見逃した）', () => {
    expect(extractModuleSpecifiers(String.raw`import('./\x2e./\x6Coader');`)).toEqual(['./../loader']);
    expect(extractModuleSpecifiers(String.raw`import('\x2e./loader');`)).toEqual(['../loader']);
    expect(extractModuleSpecifiers(String.raw`import x from './types';`)).toEqual(['./types']);
    expect(extractModuleSpecifiers(String.raw`require('..\\bsp\\x');`)).toEqual([String.raw`..\bsp\x`]);
  });

  // Stage 2c-1 の正規表現の走査の既知の限界（S2c1-8・S2c1-12 の 7 回目の再レビュー）と、直すたびに見つかった誤りの
  // 書き方。構文木で読むので、どれも正しく読める。
  it.each([
    ["import x from // from\n'./types';", ['./types']],
    ["// require) /*\nimport('../assembler'); // */ ('./types')", ['../assembler']],
    ["// import( /*\nimport('../assembler'); // */ )", ['../assembler']],
    ["// from /*\nimport x from '../assembler'; // */ './types'", ['../assembler']],
    ["// import /*\nimport '../loader'; // */ './types'", ['../loader']],
    ["// Load.\nrequire!('react');", ['react']],
    ["1.\nrequire!('../loader');", ['../loader']],
    ["import('./x' /* ) */);\nimport('./y' // )\r\n);", ['./x', './y']],
    ["import(/* ( */ './x' /* , */ ,)", ['./x']],
  ] as const)('%j は %j', (source, specifiers) => {
    expect(extractModuleSpecifiers(source)).toEqual(specifiers);
  });

  it.each([
    ['LF', '\n'],
    ['CR', '\r'],
    ['CRLF', '\r\n'],
    ['U+2028', ' '],
    ['U+2029', ' '],
  ])('%s で終わる行のコメントが語の間にあっても読む', (_label, newline) => {
    const comments = `// comment${newline}`.repeat(3);
    const source = [
      `export * from ${comments}'../core';`,
      `import ${comments}'./setup';`,
      `import(${comments}'./lazy'${comments});`,
      `require(${comments}'node:fs'${comments});`,
    ].join('\n');
    expect(extractModuleSpecifiers(source)).toEqual(['../core', './setup', './lazy', 'node:fs']);
  });

  it('書かれた順に並べる（入れ子の中の参照も）', () => {
    const source = [
      "import './a';",
      "function f() { return require('./b'); }",
      "export * from './c';",
      "const g = async () => [await import('./d'), new URL('./e', import.meta.url)];",
    ].join('\n');
    expect(extractModuleSpecifiers(source)).toEqual(['./a', './b', './c', './d', './e']);
  });

  it('言語はファイルの名前で決まる（TSX の JSX、TypeScript の `<T>` の型の注釈）', () => {
    expect(extractModuleSpecifiers("import { A } from './a';\nexport const B = () => <A />;", 'view.tsx')).toEqual(['./a']);
    expect(extractModuleSpecifiers("const r = (<never>require)('./b');", 'cast.ts')).toEqual(['./b']);
    expect(() => extractModuleSpecifiers("const r = (<never>require)('./b');", 'cast.tsx')).toThrow(/cast\.tsx を読めない/);
  });

  it('読めないソースは、例外にする（ファイルの名前つき。数えずに素通りさせない）', () => {
    expect(() => moduleReferences('/project/src/loader/types.ts', "import { Board from '../core';")).toThrow(/types\.ts を読めない/);
  });

  it('import の無いコードでは空になる', () => {
    const source = [
      `export const x = 1;`,
      `const list = Array.from('abc');`,
      `export function important(): number { return x; }`,
    ].join('\n');
    expect(extractModuleSpecifiers(source)).toEqual([]);
  });
});

describe('src/ のすべてのファイル', () => {
  it('読めて、参照の行き先はすべて文字列（式の行き先は、どの境界のテストでも確かめられないため）', () => {
    const references = listImports(SRC_DIR);
    expect(references.length).toBeGreaterThan(0);
    expect(references.filter(({ literal }) => !literal).map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`)).toEqual([]);
  });
});

describe('isRelativeImportInside', () => {
  const root = '/project/src/core';
  const file = '/project/src/core/cpu/z80.ts';

  it('ルートの中を指す相対パスは true', () => {
    expect(isRelativeImportInside(root, file, './flags')).toBe(true);
    expect(isRelativeImportInside(root, file, '../bus/types')).toBe(true);
    expect(isRelativeImportInside(root, file, './instructions/load8')).toBe(true);
  });

  it('ルートの外へ出る相対パスは false', () => {
    expect(isRelativeImportInside(root, file, '../../ui/App')).toBe(false);
    expect(isRelativeImportInside(root, file, '../../../package.json')).toBe(false);
    // 名前の前半が同じだけの別ディレクトリ（src/core-extra）を中と誤認しない
    expect(isRelativeImportInside(root, file, '../../core-extra/x')).toBe(false);
  });

  it('ルートそのものを指すパスは false', () => {
    expect(isRelativeImportInside(root, file, '..')).toBe(false);
    expect(isRelativeImportInside(root, file, '../')).toBe(false);
  });

  it('npm パッケージ・Node.js 組み込み・絶対パス・式は false', () => {
    expect(isRelativeImportInside(root, file, 'react')).toBe(false);
    expect(isRelativeImportInside(root, file, '@scope/pkg')).toBe(false);
    expect(isRelativeImportInside(root, file, 'node:fs')).toBe(false);
    expect(isRelativeImportInside(root, file, '/project/src/core/cpu/flags')).toBe(false);
    expect(isRelativeImportInside(root, file, 'name')).toBe(false);
    expect(isRelativeImportInside(root, file, '')).toBe(false);
  });
});

describe('ファイルを読む検査（一時ディレクトリで確認）', () => {
  let workDir: string;
  let root: string;

  beforeAll(() => {
    workDir = mkdtempSync(join(tmpdir(), 'z80-lens-import-scan-'));
    root = join(workDir, 'core');
    mkdirSync(join(root, 'cpu'), { recursive: true });
    writeFileSync(join(root, 'index.ts'), `export * from './cpu/z80';\n`);
    writeFileSync(join(root, 'cpu', 'z80.ts'), `import { F } from './flags';\nexport const x = F;\n`);
    writeFileSync(join(root, 'cpu', 'flags.ts'), `export const F = 1;\n`);
    writeFileSync(join(root, 'cpu', 'notes.md'), `import x from 'react';\n`);
  });

  afterAll(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('listTypeScriptFiles は下位ディレクトリまで .ts だけを列挙する', () => {
    expect(listTypeScriptFiles(root)).toEqual([
      join(root, 'cpu', 'flags.ts'),
      join(root, 'cpu', 'z80.ts'),
      join(root, 'index.ts'),
    ]);
  });

  it('中だけを参照していれば違反なし', () => {
    expect(findOutsideImports(root)).toEqual([]);
  });

  it('listImports は、参照をファイルごとに書かれた順で列挙する', () => {
    expect(
      listImports(root).map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`),
    ).toEqual(['cpu/z80.ts -> ./flags', 'index.ts -> ./cpu/z80']);
    expect(listImports(root).map(({ file }) => file)).toEqual([
      join(root, 'cpu', 'z80.ts'),
      join(root, 'index.ts'),
    ]);
  });

  it('外への参照をファイル名つきで報告する', () => {
    writeFileSync(
      join(root, 'cpu', 'bad.ts'),
      `import React from 'react';\nimport { App } from '../../ui/App';\nimport { F } from './flags';\n`,
    );
    expect(findOutsideImports(root)).toEqual([
      `${join('cpu', 'bad.ts')} -> react`,
      `${join('cpu', 'bad.ts')} -> ../../ui/App`,
    ]);
  });
});

describe('resolveRelativeImport', () => {
  const file = join('/project', 'src', 'assembler', 'sub', 'file.ts');

  it('相対パスを、書いたファイルの場所から解決する', () => {
    expect(resolveRelativeImport(file, './types')).toBe(
      join('/project', 'src', 'assembler', 'sub', 'types'),
    );
    expect(resolveRelativeImport(file, '../../core')).toBe(join('/project', 'src', 'core'));
    expect(resolveRelativeImport(file, '../../core/index')).toBe(
      join('/project', 'src', 'core', 'index'),
    );
  });

  it('相対パスでなければ undefined', () => {
    for (const specifier of ['react', '@asm80/core', 'node:fs', '/abs/path', '', '.hidden']) {
      expect(resolveRelativeImport(file, specifier)).toBeUndefined();
    }
  });
});
