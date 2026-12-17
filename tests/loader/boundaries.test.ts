import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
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
 */
const TYPE_ONLY_CLAUSE = String.raw`(?:\{[^}'"]*\}|\*(?:${GAP}as\b${GAP}${IDENTIFIER})?|${IDENTIFIER})`;

/**
 * `source` の中の、`from '…'` のある import と export の文（`type` だけのものか、と行き先）。
 * 型だけの文は、`import type { … }`・`import type * as X`・`import type X`・`export type { … }`・`export type *`
 * （`* as X` も）に `from` が続くものだけ（間にコメントがあってもよい）。ほかの形は値の文として数える:
 * `import { type A }`（実行のときにも残る）、`import type, { A }`（`type` という名前の値）、`export type T = …` の後ろの
 * 別の文（S2c1-12 の 2 回目の再レビュー）など。`{ … }` の中のコメントに引用符か `}` があると、型だけの文として
 * 引かれず、値の import に数えられる（違反を見逃す側でなく、多めに数える側に倒れる）。
 */
function listFromStatements(source: string): { readonly typeOnly: boolean; readonly specifier: string }[] {
  const statement = new RegExp(
    String.raw`\b(?:import|export)\b(?:(${GAP}type\b${GAP}${TYPE_ONLY_CLAUSE}${GAP})|[^'";]*?)\bfrom${GAP}(['"])([^'"\n]*)\2`,
    'g',
  );
  return Array.from(source.matchAll(statement), (match) => ({
    typeOnly: match[1] !== undefined,
    specifier: match[3] ?? '',
  }));
}

/** `file` の、core への参照のうち、型だけの文でないものの数（副作用だけの import・動的 import も数える）。 */
function valueImportsOfCore(file: string): number {
  const toCore = listImports(LOADER_DIR).filter(
    (reference) => reference.file === file && isCoreApi(file, reference.specifier),
  ).length;
  const typeOnly = listFromStatements(readFileSync(file, 'utf8')).filter(
    ({ typeOnly: only, specifier }) => only && isCoreApi(file, specifier),
  ).length;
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
    expect(listFromStatements("import type { ProgramImage } from '../core';")).toEqual([
      { typeOnly: true, specifier: '../core' },
    ]);
    expect(listFromStatements("export type { ProgramImage } from '../core';")).toEqual([
      { typeOnly: true, specifier: '../core' },
    ]);
    expect(listFromStatements("import type {\n  A,\n  B,\n} from '../core';")).toEqual([
      { typeOnly: true, specifier: '../core' },
    ]);
    expect(listFromStatements("import { Board } from '../core';")).toEqual([{ typeOnly: false, specifier: '../core' }]);
    expect(listFromStatements("import { type ProgramImage } from '../core';")).toEqual([
      { typeOnly: false, specifier: '../core' },
    ]);
    expect(listFromStatements("export { Board } from '../core';")).toEqual([{ typeOnly: false, specifier: '../core' }]);
    expect(listFromStatements("import typeface from '../core';")).toEqual([{ typeOnly: false, specifier: '../core' }]);
    // from と行き先の間のコメント（S2c1-12 の m-01）。
    expect(listFromStatements("import { Board } from /* API */ '../core';")).toEqual([
      { typeOnly: false, specifier: '../core' },
    ]);
    expect(listFromStatements("import type { ProgramImage } from // core\n '../core';")).toEqual([
      { typeOnly: true, specifier: '../core' },
    ]);
    // import・export と type の間のコメント（再レビューの m-02）。コメントの中の type は、型だけの印でない。
    expect(listFromStatements("import /* API */ type { ProgramImage } from '../core';")).toEqual([
      { typeOnly: true, specifier: '../core' },
    ]);
    expect(listFromStatements("export // types\r\ntype { ProgramImage } from '../core';")).toEqual([
      { typeOnly: true, specifier: '../core' },
    ]);
    expect(listFromStatements("import /* type */ { Board } from '../core';")).toEqual([
      { typeOnly: false, specifier: '../core' },
    ]);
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
  ] as const)('%j の型だけの印は %s', (source, typeOnly) => {
    expect(listFromStatements(source)).toEqual([{ typeOnly, specifier: '../core' }]);
  });

  it('CRLF の行のコメントが続いても、長さに比例した手間で済む（2 回目の再レビューの Major-01）', () => {
    // 前の作りは、CRLF を 2 通りに読めたので、26 行で 1 つ 1 秒ほどかかった（2 行ごとに約 4 倍）。行を増やしすぎると、
    // 前の作りに戻ったときに、失敗せずに終わらなくなる（2 か所に挟むと、2 か所の行の数を合わせた手間になる）。
    const comments = '//x\r\n'.repeat(26);
    const started = performance.now();
    expect(listFromStatements(`import ${comments}name`)).toEqual([]);
    expect(listFromStatements(`export type ${comments}T = 1`)).toEqual([]);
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
      .map((file) => ({ file, count: valueImportsOfCore(file) }))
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
