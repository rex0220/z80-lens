import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  extractModuleSpecifiers,
  findOutsideImports,
  isRelativeImportInside,
  listImports,
  listTypeScriptFiles,
  resolveRelativeImport,
} from './import-scan';

describe('extractModuleSpecifiers', () => {
  it('import … from を拾う', () => {
    const source = [
      `import { a } from './a';`,
      `import type { B } from "../b";`,
      `import * as c from './c';`,
      `import d from 'react';`,
    ].join('\n');
    expect(extractModuleSpecifiers(source)).toEqual(['./a', '../b', './c', 'react']);
  });

  it('複数行にまたがる import を拾う', () => {
    const source = `import {\n  a,\n  b,\n} from\n  './multi';`;
    expect(extractModuleSpecifiers(source)).toEqual(['./multi']);
  });

  it('export … from を拾う', () => {
    const source = [`export { a } from './a';`, `export * from 'react-dom';`].join('\n');
    expect(extractModuleSpecifiers(source)).toEqual(['./a', 'react-dom']);
  });

  it('副作用だけの import を拾う', () => {
    expect(extractModuleSpecifiers(`import './setup';\nimport"node:fs";`)).toEqual([
      './setup',
      'node:fs',
    ]);
  });

  it('動的 import と require を拾う', () => {
    const source = `const a = await import('./lazy');\nconst b = require( "fs" );`;
    expect(extractModuleSpecifiers(source)).toEqual(['./lazy', 'fs']);
  });

  it.each([
    ["(require)('../core')", '../core'],
    ["(0, require)('../core')", '../core'],
    ["((require))('../core')", '../core'],
    ["require!('../core')", '../core'],
    ["require?.('../core')", '../core'],
    ["(require /* ) */)!('../core')", '../core'],
    ["require\n)\n('../core')", '../core'],
  ])('包んだ require の呼び出し %j も拾う（5 回目の再レビューの Major-01）', (source, specifier) => {
    expect(extractModuleSpecifiers(source)).toEqual([specifier]);
  });

  it.each(['required(x)', "obj.required('../core')", 'requires(x)', "import)('../core')", "import!('../core')"])(
    '%j は require・import の呼び出しでない',
    (source) => {
      expect(extractModuleSpecifiers(source)).toEqual([]);
    },
  );

  // コメントの中の語から読み始めた偽の一致が、`/* … */` として後ろの本物の import を飲み込んでも、本物を拾う
  // （6 回目の再レビューの Major-01。`require)` は 5 回目の直しで入り、`import(`・`from`・`require(` は前からあった）。
  it.each([
    ['// require) /*', "import('../assembler'); // */ ('./types')", '../assembler'],
    ['// require) /*', 'import("../assembler"); // */ ("./types")', '../assembler'],
    ['// require! /*', "import('../loader'); // */ ('./types')", '../loader'],
    ['// require?. /*', "import('../loader'); // */ ('./types')", '../loader'],
    ['// import( /*', "import('../assembler'); // */ )", '../assembler'],
    ['// require( /*', "import('../assembler'); // */ ('./types'))", '../assembler'],
    ['// from /*', "import x from '../assembler'; // */ './types'", '../assembler'],
    ['// import /*', "export * from '../assembler'; // */ './types'", '../assembler'],
  ])('%j の次の行の本物の参照を拾う: %j', (comment, line, specifier) => {
    for (const newline of ['\n', '\r\n', '\r', '\u2028', '\u2029']) {
      expect(extractModuleSpecifiers(`${comment}${newline}${line}`)).toContain(specifier);
    }
  });

  it('`// require)` の次の行の、括弧で包んだ動的 import を拾う（逆向きの検査の形で）', () => {
    const specifiers = extractModuleSpecifiers("// require)\n(import('../loader'));");
    expect(specifiers.filter((specifier) => /(^|\/)loader(\/|$)/.test(specifier))).toEqual(['../loader']);
  });

  it('前後の参照も、間の偽の一致に飲み込まれない', () => {
    const source = ["import('./before');", '// require) /*', "(import('../loader')); // */ ('./types')", "import('./after');"].join(
      '\n',
    );
    expect(extractModuleSpecifiers(source)).toEqual(expect.arrayContaining(['./before', '../loader', './after']));
  });

  it('副作用だけの import の偽の一致（コメントの中）も、後ろの本物の副作用だけの import を隠さない（7 回目の再レビューの Minor-03）', () => {
    for (const newline of ['\n', '\r\n', '\r', '\u2028', '\u2029']) {
      expect(extractModuleSpecifiers(`// import /*${newline}import '../loader'; // */ './types'`)).toContain('../loader');
    }
  });

  it('重なりを探し直しても、重ならない参照は 1 回ずつ拾う（別の場所の同じ行き先は、それぞれ）', () => {
    expect(extractModuleSpecifiers("import './types';\nimport('./types');")).toEqual(['./types', './types']);
    expect(extractModuleSpecifiers("import { A } from '../core';\nexport * from './types';\nimport('./x');")).toEqual([
      '../core',
      './types',
      './x',
    ]);
    expect(extractModuleSpecifiers("(require)('./first');\nimport('./second');\nrequire!('./third');")).toEqual([
      './first',
      './second',
      './third',
    ]);
  });

  // 前の `.` で包んだ形を外すと、プロパティを読む `.` でないもの（文の終わりの `.` のコメント・スプレッド・数）の後ろの
  // 本物を見逃した（7 回目の再レビューの Major-01）。見逃すより多めに拾う側に戻した。
  it.each([
    ['// Load.', "require!('react');", 'react'],
    ['// Load.', "require?.('react');", 'react'],
    ['// Load.', "(require)('react');", 'react'],
    ['1.', "require!('../loader');", '../loader'],
  ])('%j の次の行の包んだ require を拾う: %j', (before, call, specifier) => {
    for (const newline of ['\n', '\r\n', '\r', '\u2028', '\u2029']) {
      expect(extractModuleSpecifiers(`${before}${newline}${call}`)).toEqual([specifier]);
    }
  });

  it.each([
    "[...require!('../loader')]",
    "[... require?.('../loader')]",
    "fn(...(require)('../loader'));",
  ])('スプレッドの後ろの包んだ require を拾う: %j', (source) => {
    expect(extractModuleSpecifiers(source)).toEqual(['../loader']);
  });

  it('obj.require(…) も拾う（module.require も読み込み）', () => {
    expect(extractModuleSpecifiers("module.require('../core');")).toEqual(['../core']);
    expect(extractModuleSpecifiers("obj.require!('../core');")).toEqual(['../core']);
  });

  // 既知の限界（多めに拾う側。S2c1-12 の 7 回目の再レビュー）。直したら、この期待を変える。
  it('既知の限界: 前が `.` の包んだ require からは、無い行き先を作る', () => {
    expect(extractModuleSpecifiers('if (obj.require) (run)();')).toEqual(['run']);
    expect(extractModuleSpecifiers('if (obj. /* enabled */ require) (run)();')).toEqual(['run']);
  });

  it('既知の限界: コメントの中の語から同じ文字列リテラルに届くと、同じ参照を 2 回返す', () => {
    expect(extractModuleSpecifiers("import x from // from\n'./types';")).toEqual(['./types', './types']);
  });

  it('require の後ろに `)` が並んで `(` が無くても、長さに比例する手間で終わる', () => {
    const source = `require${' )'.repeat(20_000)}`;
    const started = performance.now();
    expect(extractModuleSpecifiers(source)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('文字列リテラルでない動的 import は、引数の式をそのまま返す', () => {
    const source = 'const a = await import(name);\nconst b = await import(`./${name}`);';
    expect(extractModuleSpecifiers(source)).toEqual(['name', '`./${name}`']);
  });

  it('語と語の間のコメントを飛ばして拾う（S2c1-12 の m-01）', () => {
    const source = [
      "import { Board } from /* API */ '../core';",
      "export { parseIntelHex } from // internal\n  '../../loader/intel-hex';",
      "import /* side effect */ './setup';",
      "const a = await import /* lazy */ ( /* chunk */ './lazy' /* end */ );",
      "const b = require(// fs\n'fs');",
    ].join('\n');
    expect(extractModuleSpecifiers(source)).toEqual(['../core', '../../loader/intel-hex', './setup', './lazy', 'fs']);
  });

  it.each([
    ['CR', '\r'],
    ['CRLF', '\r\n'],
    ['U+2028', '\u2028'],
    ['U+2029', '\u2029'],
  ])('行のコメントは %s でも終わる（再レビューの m-01）', (_label, newline) => {
    expect(extractModuleSpecifiers(`export * from // x${newline}'react';`)).toEqual(['react']);
    expect(extractModuleSpecifiers(`import // x${newline}'./setup';`)).toEqual(['./setup']);
    // 行のコメントが、後ろの文と閉じ括弧を飲み込まない（前の作りでは、後ろの import を見逃した）。
    expect(extractModuleSpecifiers(`import('./ok' // c${newline}); import('react'\n);`)).toEqual(['./ok', 'react']);
  });

  it('動的 import の括弧の中: 頭のコメントの閉じ括弧は飛ばし、文字列でない引数は後ろのコメントごと返す', () => {
    expect(extractModuleSpecifiers("import(/* ) */ './x');")).toEqual(['./x']);
    expect(extractModuleSpecifiers("import('./x' /* a */ // b\n);")).toEqual(['./x']);
    expect(extractModuleSpecifiers('import(name /* a */);')).toEqual(['name /* a */']);
  });

  it.each([
    "import('./x' /* ) */)",
    "import('./x' /* )) */)",
    "import('./x' // )\n)",
    "import('./x' // )\r)",
    "import('./x' // )\r\n)",
    "import('./x' // )\u2028)",
    "import('./x' // )\u2029)",
    "require('./x' /* ) */)",
    'require("./x" // )\n)',
    "import(/* ( */ './x' /* ) */)",
    "import('./x' /* ) */ /* ( */)",
  ])('文字列の後ろのコメントの閉じ括弧で切らない: %j（2 回目の再レビューの Minor-01）', (source) => {
    expect(extractModuleSpecifiers(source)).toEqual(['./x']);
  });

  it('文字列の後ろのコメントの閉じ括弧の後も、続きの import を拾う。文字列の中の閉じ括弧も切らない', () => {
    const source = ["import('./first' /* ) */);", "import('./second' // )\r\n);", "import('react');"].join('\n');
    expect(extractModuleSpecifiers(source)).toEqual(['./first', './second', 'react']);
    // 逆向きの検査（loader を import しない）は、指定子の終わりの loader を見る。前の作りは `'../loader' // ` を返した。
    expect(extractModuleSpecifiers("import('../loader' // )\n);")).toEqual(['../loader']);
    expect(extractModuleSpecifiers("import('./dir)/file');")).toEqual(['./dir)/file']);
  });

  it.each([
    'import(fn(x))',
    'import(`./${a(b)}`)',
    'import(`./${name}`)',
    "import('./x' /* ) */ + suffix)",
    "import('./x' // )\n + suffix)",
    "import('./x' + fn(name))",
    "require('./x' /* ) */ + suffix)",
    "import(\n'./x'\n+ suffix\n)",
    'import()',
    // 2 つ目の引数があるもの（3 回目の再レビュー）。式として返し、違反の側に倒す。
    "import('./x', { with: { type: 'json' } })",
    "import('./x', './y')",
    "import('./x',, )",
  ])('文字列でない引数 %j は、中の相対パスとして通さない（何かは返す）', (source) => {
    const root = '/project/src/loader';
    const specifiers = extractModuleSpecifiers(source);
    expect(specifiers).toHaveLength(1);
    expect(specifiers.filter((specifier) => isRelativeImportInside(root, `${root}/intel-hex.ts`, specifier))).toEqual([]);
  });

  it.each([
    ["import('./x', { with: { type: 'json' } })", "'./x', { with: { type: 'json' } }"],
    ["require('./x', options)", "'./x', options"],
    ["import('./x', /* options */ opts)", "'./x', /* options */ opts"],
  ])('2 つ目の引数のある %j は、閉じ括弧までの式をそのまま返す（4 回目の再レビューの Minor-01）', (source, expression) => {
    expect(extractModuleSpecifiers(source)).toEqual([expression]);
  });

  it.each([
    ["import('../loader',)", '../loader'],
    ["import('../loader' , /* ) */ )", '../loader'],
    ["import('../loader', // )\r\n)", '../loader'],
    ['require("./x",\n)', './x'],
    ["import(/* ( */ './x' /* , */ ,)", './x'],
  ])('文字列の後ろの `,` 1 つは区切りとして読み、中身を返す: %j（3 回目の再レビューの Minor-02）', (source, specifier) => {
    expect(extractModuleSpecifiers(source)).toEqual([specifier]);
    // 逆向きの検査（loader を import しない）は、指定子の終わりの loader を見る。前の作りは `'../loader',` を返した。
    expect(extractModuleSpecifiers(`${source}; import('react');`)).toEqual([specifier, 'react']);
  });

  it.each([
    ['LF', '\n'],
    ['CR', '\r'],
    ['CRLF', '\r\n'],
    ['U+2028', '\u2028'],
    ['U+2029', '\u2029'],
  ])('%s で終わる行のコメントが続いても、それぞれの形の指定子を拾う', (_label, newline) => {
    const comments = `// comment${newline}`.repeat(5);
    const source = [
      `export * from ${comments}'../core';`,
      `import ${comments}'./setup';`,
      `import(${comments}'./lazy'${comments});`,
      `require(${comments}'node:fs'${comments});`,
    ].join('\n');
    expect(extractModuleSpecifiers(source)).toEqual(['../core', './setup', './lazy', 'node:fs']);
  });

  it('CRLF の行のコメントが続いても、長さに比例した手間で済む（2 回目の再レビューの Major-01）', () => {
    // 前の作りは、CRLF を「CRLF」とも「CR と、空白としての LF」とも読めたので、行が 2 つ増えるごとに約 4 倍かかった
    // （26 行で 1 つ 1 秒ほど。行を増やしすぎると、前の作りに戻ったときに、失敗せずに終わらなくなる）。
    const comments = '//x\r\n'.repeat(26);
    const started = performance.now();
    expect(extractModuleSpecifiers(`import ${comments}'./ok';`)).toEqual(['./ok']);
    expect(extractModuleSpecifiers(`export * from ${comments}name`)).toEqual([]);
    expect(extractModuleSpecifiers(`import('./ok' ${comments}+ suffix)`)).toEqual([`'./ok' ${comments}+ suffix`]);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('コメントの長い並びでも、長さに比例した手間で済む（再レビューの m-03）', () => {
    const count = 40_000;
    const started = performance.now();
    expect(extractModuleSpecifiers(`import(name${'/**/'.repeat(count)}+ suffix)`)).toEqual([`name${'/**/'.repeat(count)}+ suffix`]);
    // 閉じ括弧の無い動的 import と、行き先の無い from も。
    expect(extractModuleSpecifiers(`import(${'/**/'.repeat(count)} name`)).toEqual([]);
    expect(extractModuleSpecifiers(`import x from ${'/**/'.repeat(count)} name`)).toEqual([]);
    // 前の作りは、1 つ目だけで約 8 秒かかった（2 乗の手間）。
    expect(performance.now() - started).toBeLessThan(500);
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
