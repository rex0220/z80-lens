import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  extractModuleSpecifiers,
  GAP,
  isRelativeImportInside,
  listImports,
  listTypeScriptFiles,
  resolveRelativeImport,
} from '../helpers/import-scan';

// src/loader/ が import してよいもの（docs/architecture.md S2c1-3 (a)）:
//
// - src/loader/ の中
// - core の公開 API（src/core/index.ts）の型だけ（`import type`・`export type`）。値は import しない
//
// パッケージ・React・DOM・Node.js の API は使わない。window・document などグローバルの参照は、DOM の型を
// 含めない tsconfig.json による型チェック（npm run typecheck）が検出する。
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const LOADER_DIR = join(SRC_DIR, 'loader');
const CORE_DIR = join(SRC_DIR, 'core');

/** `specifier` が core の公開 API（フォルダーそのものか、その index）を指すか。 */
function isCoreApi(file: string, specifier: string): boolean {
  if (!specifier.startsWith('../')) {
    return false;
  }
  const target = resolveRelativeImport(file, specifier);
  return target === CORE_DIR || target === join(CORE_DIR, 'index');
}

/** `relativeFile`（src/loader/ からの相対パス）に書かれた `specifier` が、行き先の規則に合うか。 */
function isAllowed(relativeFile: string, specifier: string): boolean {
  const file = join(LOADER_DIR, relativeFile);
  return isRelativeImportInside(LOADER_DIR, file, specifier) || isCoreApi(file, specifier);
}

/** 名前（`import type X from` の X、`export type * as X from` の X）。 */
const IDENTIFIER = String.raw`[A-Za-z_$][\w$]*`;

/**
 * 型だけの文で、`type` と `from` の間に来るもの: `{ … }`、`*`（`* as X` も）、既定の import の名前。
 * `import type from './x'`（`type` という名前の値の import）は、名前（`from`）の後ろに `from` が無いので当たらない。
 * `{ … }` の中は `{` も含まない（コメントの中の `import type {` から、後ろの別の文の `}` まで伸ばさない。S2c1-12 の
 * 3 回目の再レビュー）。
 */
const TYPE_ONLY_CLAUSE = String.raw`(?:\{[^{}'"]*\}|\*(?:${GAP}as\b${GAP}${IDENTIFIER})?|${IDENTIFIER})`;

/**
 * `source` の中の、型だけの文の行き先。型だけの文は、`import type { … }`・`import type * as X`・`import type X`・
 * `export type { … }`・`export type *`（`* as X` も）に `from '…'` が続くもの（間にコメントがあってもよい）。
 * 型だけの形で頭から終わりまで読める文だけを拾い、値の文は拾わない（valueReferencesToCore が、参照の全体から
 * 引く）: `import { type A }`（実行のときにも残る）、`import type, { A }`（`type` という名前の値）など。
 * 値の文の受け皿を持たないので、前の文（`export type T = …`）が後ろの型だけの文を飲み込まない（S2c1-12 の 3 回目の
 * 再レビュー。前の作りは、受け皿が 2 つの文を 1 つにつないで、後ろの型だけの文を値の文に数えた）。
 * `{ … }` の中のコメントに引用符・`{`・`}` があると、型だけの文として拾われず、値の参照に数えられる（違反を
 * 見逃す側でなく、多めに数える側に倒れる）。
 */
function listTypeOnlyStatements(source: string): string[] {
  const statement = new RegExp(
    String.raw`\b(?:import|export)\b${GAP}type\b${GAP}${TYPE_ONLY_CLAUSE}${GAP}from${GAP}(['"])([^'"\n]*)\1`,
    'g',
  );
  return Array.from(source.matchAll(statement), (match) => match[2] ?? '');
}

/**
 * `file` に書かれた `source` の、core への参照のうち、型だけの文でないものの数（副作用だけの import・動的 import も
 * 数える）。参照は listImports と同じ extractModuleSpecifiers で取り、型だけの文の数を引く。
 */
function valueReferencesToCore(file: string, source: string): number {
  const toCore = extractModuleSpecifiers(source).filter((specifier) => isCoreApi(file, specifier)).length;
  const typeOnly = listTypeOnlyStatements(source).filter((specifier) => isCoreApi(file, specifier)).length;
  return toCore - typeOnly;
}

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  it.each([
    ['intel-hex.ts', './types'],
    ['types.ts', '../core'],
    ['types.ts', '../core/index'],
    ['sub/file.ts', '../types'],
    ['sub/file.ts', '../../core'],
  ])('%s から %s は行き先として許可', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(true);
  });

  it.each([
    ['types.ts', '../core/board/board'],
    ['types.ts', '../assembler'],
    ['types.ts', '../explain'],
    ['types.ts', '../ui/model/workbench'],
    ['types.ts', '../roms/presets'],
    ['types.ts', '..'],
    ['types.ts', 'react'],
    ['types.ts', 'node:fs'],
    ['types.ts', ''],
    ['sub/file.ts', '../../core/cpu/z80'],
  ])('%s から %s は違反', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(false);
  });

  it('型だけの文を見分ける', () => {
    expect(listTypeOnlyStatements("import type { ProgramImage } from '../core';")).toEqual(['../core']);
    expect(listTypeOnlyStatements("export type { ProgramImage } from '../core';")).toEqual(['../core']);
    expect(listTypeOnlyStatements("import type {\n  A,\n  B,\n} from '../core';")).toEqual(['../core']);
    expect(listTypeOnlyStatements("import { Board } from '../core';")).toEqual([]);
    expect(listTypeOnlyStatements("import { type ProgramImage } from '../core';")).toEqual([]);
    expect(listTypeOnlyStatements("export { Board } from '../core';")).toEqual([]);
    expect(listTypeOnlyStatements("import typeface from '../core';")).toEqual([]);
    // from と行き先の間のコメント（S2c1-12 の m-01）。
    expect(listTypeOnlyStatements("import { Board } from /* API */ '../core';")).toEqual([]);
    expect(listTypeOnlyStatements("import type { ProgramImage } from // core\n '../core';")).toEqual(['../core']);
    // import・export と type の間のコメント（再レビューの m-02）。コメントの中の type は、型だけの印でない。
    expect(listTypeOnlyStatements("import /* API */ type { ProgramImage } from '../core';")).toEqual(['../core']);
    expect(listTypeOnlyStatements("export // types\r\ntype { ProgramImage } from '../core';")).toEqual(['../core']);
    expect(listTypeOnlyStatements("import /* type */ { Board } from '../core';")).toEqual([]);
  });

  it.each([
    // 型の別名の後ろの、値の文を型だけと数えない（2 回目の再レビューの Major-02。前の作りは、間の文ごと型だけにした）。
    ["export /* API */ type T = number\nexport { Board } from '../core';", false],
    ["export type T = number\nimport { Board } from '../core';", false],
    ["export type { A }\nimport { Board } from '../core';", false],
    // type という名前の値の import。
    ["import type from '../core';", false],
    ["import /* API */ type, { Board } from '../core';", false],
    // 型だけの、ほかの形。
    ["export /* API */ type * from '../core';", true],
    ["export /* API */ type * as Types from '../core';", true],
    ["import type * as Core from '../core';", true],
    ["import type Core from '../core';", true],
    ["import type { A /* ; */ } from '../core';", true],
    // 型の別名の後ろの、型だけの文（3 回目の再レビューの Minor-01。前の作りは、2 つの文をつないで値の文に数えた）。
    ["export type T = number\nexport type { ProgramImage } from '../core';", true],
    ["export type T = number\nimport type { ProgramImage } from '../core';", true],
    ["export type T = { a: number }\nimport type * as Core from '../core';", true],
    // コメントの中の `import type {` を、後ろの値の文につながない（3 回目の再レビューの Major-01）。
    ["// import type {\nexport { Board } from '../core';", false],
    ["/* import type { */ export { Board } from '../core';", false],
    ["// export type {\nimport { Board } from '../core';", false],
  ] as const)('%j の型だけの印は %s', (source, typeOnly) => {
    expect(listTypeOnlyStatements(source)).toEqual(typeOnly ? ['../core'] : []);
  });

  it.each([
    ["import type { ProgramImage } from '../core';", 0],
    ["export type T = number\nexport type { ProgramImage } from '../core';", 0],
    ["export type T = number\nimport type { ProgramImage } from '../core';", 0],
    ["// import type {\nexport { Board } from '../core';", 1],
    ["/* import type { */ export { Board } from '../core';", 1],
    ["export /* API */ type T = number\nexport { Board } from '../core';", 1],
    ["import type { ProgramImage } from '../core';\nimport '../core';", 1],
    ["import type { ProgramImage } from '../core';\nconst core = import('../core',);", 1],
    ["import type { A } from '../core';\nexport type T = A\nimport { Board } from '../core';", 1],
  ] as const)('%j の、core の値の参照は %i 個（取り出しから数えるまでを通す）', (source, count) => {
    expect(valueReferencesToCore(join(LOADER_DIR, 'types.ts'), source)).toBe(count);
  });

  it('CRLF の行のコメントが続いても、長さに比例した手間で済む（2 回目の再レビューの Major-01）', () => {
    // 前の作りは、CRLF を 2 通りに読めたので、26 行で 1 つ 1 秒ほどかかった（2 行ごとに約 4 倍）。行を増やしすぎると、
    // 前の作りに戻ったときに、失敗せずに終わらなくなる（2 か所に挟むと、2 か所の行の数を合わせた手間になる）。
    const comments = '//x\r\n'.repeat(26);
    const started = performance.now();
    expect(listTypeOnlyStatements(`import ${comments}name`)).toEqual([]);
    expect(listTypeOnlyStatements(`export type ${comments}T = 1`)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('src/loader の import の境界', () => {
  it('検査対象のファイルが存在し、core の公開 API の型を実際に import している', () => {
    expect(listTypeScriptFiles(LOADER_DIR).length).toBeGreaterThan(0);
    const specifiers = listImports(LOADER_DIR).map(({ specifier }) => specifier);
    expect(specifiers).toContain('../core');
  });

  it('行き先の規則に合わない import が無い', () => {
    const violations = listImports(LOADER_DIR)
      .filter(({ relativeFile, specifier }) => !isAllowed(relativeFile, specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(violations).toEqual([]);
  });

  it('core からは型だけを import する（値の import・副作用だけの import が無い）', () => {
    const offenders = listTypeScriptFiles(LOADER_DIR)
      .map((file) => ({ file, count: valueReferencesToCore(file, readFileSync(file, 'utf8')) }))
      .filter(({ count }) => count !== 0);
    expect(offenders).toEqual([]);
  });

  it.each([
    ['src/core', join(SRC_DIR, 'core')],
    ['src/assembler', join(SRC_DIR, 'assembler')],
    ['src/explain', join(SRC_DIR, 'explain')],
    ['src/roms', join(SRC_DIR, 'roms')],
  ])('%s は src/loader を import していない（依存は loader → core の一方向）', (_name, dir) => {
    const backward = listImports(dir).filter(({ specifier }) => /(^|\/)loader(\/|$)/.test(specifier));
    expect(backward).toEqual([]);
  });
});
