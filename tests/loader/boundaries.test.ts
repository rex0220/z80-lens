import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import { isRelativeImportInside, listImports, listTypeScriptFiles, resolveRelativeImport } from '../helpers/import-scan';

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

/** ほかのモジュールへの参照（行き先と、型だけか）。 */
interface ModuleReference {
  readonly specifier: string;
  readonly typeOnly: boolean;
}

/** 構文木の節（`type` を持つオブジェクト）。中は、使うところで形を確かめて読む。 */
type AstNode = { readonly type: string } & Readonly<Record<string, unknown>>;

function isNode(value: unknown): value is AstNode {
  return value !== null && typeof value === 'object' && typeof (value as { readonly type?: unknown }).type === 'string';
}

/** 文字列の行き先（`'…'` と、式の入らないテンプレート文字列）。ほか（式）は undefined。 */
function literalOf(value: unknown): string | undefined {
  if (!isNode(value)) {
    return undefined;
  }
  if (value.type === 'Literal') {
    return typeof value.value === 'string' ? value.value : undefined;
  }
  if (value.type === 'TemplateLiteral' && Array.isArray(value.expressions) && value.expressions.length === 0) {
    const quasi: unknown = Array.isArray(value.quasis) ? value.quasis[0] : undefined;
    const cooked = isNode(quasi) ? (quasi.value as { readonly cooked?: unknown } | null | undefined)?.cooked : undefined;
    return typeof cooked === 'string' ? cooked : undefined;
  }
  return undefined;
}

/** 式を包むだけで、値は中の式と同じ節（括弧・`!`・`as`・`satisfies`・`<T>` の型の注釈・型の引数）。 */
const WRAPPERS: ReadonlySet<string> = new Set([
  'ParenthesizedExpression',
  'TSNonNullExpression',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TSInstantiationExpression',
]);

/**
 * 呼び出し先の式の、値になる節。包む節（WRAPPERS）を外し、`,` の並び（`(0, require)`）は最後の式を見る。
 * `(require)(…)`・`require!(…)`・`(require as R)(…)` も、実行のときは `require(…)` を呼ぶ（5 回目の再レビューの
 * Major-01）。
 */
function calleeOf(value: unknown): unknown {
  let current = value;
  for (;;) {
    if (!isNode(current)) {
      return current;
    }
    if (WRAPPERS.has(current.type)) {
      current = current.expression;
    } else if (current.type === 'SequenceExpression' && Array.isArray(current.expressions)) {
      current = current.expressions.at(-1);
    } else {
      return current;
    }
  }
}

/** 節 1 つが参照なら、その行き先と型だけか（行き先が文字列でなければ、空の行き先）。参照でなければ undefined。 */
function referenceOf(node: AstNode): ModuleReference | undefined {
  switch (node.type) {
    case 'ImportDeclaration':
      return { specifier: literalOf(node.source) ?? '', typeOnly: node.importKind === 'type' };
    case 'ExportNamedDeclaration':
      return isNode(node.source) ? { specifier: literalOf(node.source) ?? '', typeOnly: node.exportKind === 'type' } : undefined;
    case 'ExportAllDeclaration':
      return { specifier: literalOf(node.source) ?? '', typeOnly: node.exportKind === 'type' };
    case 'TSImportEqualsDeclaration':
      return isNode(node.moduleReference) && node.moduleReference.type === 'TSExternalModuleReference'
        ? { specifier: literalOf(node.moduleReference.expression) ?? '', typeOnly: node.importKind === 'type' }
        : undefined;
    case 'ImportExpression':
      return { specifier: literalOf(node.source) ?? '', typeOnly: false };
    case 'CallExpression': {
      const callee = calleeOf(node.callee);
      return isNode(callee) && callee.type === 'Identifier' && callee.name === 'require'
        ? { specifier: literalOf(Array.isArray(node.arguments) ? node.arguments[0] : undefined) ?? '', typeOnly: false }
        : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * `file` に書かれた `source` の、ほかのモジュールへの参照を、構文木から取る（Vite の `parseSync`。oxc。言語は
 * `file` の拡張子で決まる）。型だけの参照は、文の全体が型だけのもの（`import type …`・`export type … from`・
 * `import type X = require(…)`）。ほかはすべて値の参照: `import … from`・副作用だけの import・`export … from`・
 * `import X = require(…)`・動的 import・`require(…)`（包んだ呼び出し先も。calleeOf）。名前ごとの `type`
 * （`import { type A }`・`export { type A } from`）は、変換によって行き先の import が残ることも消えることもある
 * （Vite 8 の oxc では、前者は `import '../core'` が残り、後者は消える）ので、厳しい側に倒して値の参照とする
 * （5 回目の再レビューの Minor-01）。型の中の `import('…')`（`typeof import('…')`）は、実行のときに読まないので
 * 数えない。
 * コメントと文字列の中は参照でない。読めないソースは例外にする（検査を素通りさせない）。
 * 前は、参照の全体と型だけの文を別々の正規表現で数えて引いたので、コメントの中や値の文の中のコメントから組み
 * 立てた型だけの文が、本物の値の参照を打ち消した（S2c1-12 の 4 回目の再レビュー）。行き先の規則の検査
 * （listImports）は、今までどおり正規表現で多めに拾う。
 */
function moduleReferences(file: string, source: string): ModuleReference[] {
  const result = parseSync(file, source);
  if (result.errors.length > 0) {
    throw new Error(`${file} を読めない: ${result.errors.map((error) => error.message).join(' / ')}`);
  }
  const references: ModuleReference[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item);
      }
      return;
    }
    if (value === null || typeof value !== 'object') {
      return;
    }
    if (isNode(value)) {
      const reference = referenceOf(value);
      if (reference !== undefined) {
        references.push(reference);
      }
    }
    for (const child of Object.values(value)) {
      visit(child);
    }
  };
  visit(result.program);
  return references;
}

/** `file` に書かれた `source` の、core の公開 API への値の参照の数（型だけの参照は数えない）。 */
function valueReferencesToCore(file: string, source: string): number {
  return moduleReferences(file, source).filter(({ specifier, typeOnly }) => !typeOnly && isCoreApi(file, specifier))
    .length;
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

  /** src/loader/types.ts に書いたものとした、`source` の参照。 */
  const TYPES_FILE = join(LOADER_DIR, 'types.ts');
  const referencesIn = (source: string): ModuleReference[] => moduleReferences(TYPES_FILE, source);
  const typeOnlyTo = (specifier: string): ModuleReference => ({ specifier, typeOnly: true });
  const valueTo = (specifier: string): ModuleReference => ({ specifier, typeOnly: false });

  it('型だけの文を見分ける', () => {
    expect(referencesIn("import type { ProgramImage } from '../core';")).toEqual([typeOnlyTo('../core')]);
    expect(referencesIn("export type { ProgramImage } from '../core';")).toEqual([typeOnlyTo('../core')]);
    expect(referencesIn("import type {\n  A,\n  B,\n} from '../core';")).toEqual([typeOnlyTo('../core')]);
    expect(referencesIn("import { Board } from '../core';")).toEqual([valueTo('../core')]);
    expect(referencesIn("import { type ProgramImage } from '../core';")).toEqual([valueTo('../core')]);
    expect(referencesIn("export { Board } from '../core';")).toEqual([valueTo('../core')]);
    expect(referencesIn("import typeface from '../core';")).toEqual([valueTo('../core')]);
    // from と行き先の間のコメント（S2c1-12 の m-01）。
    expect(referencesIn("import { Board } from /* API */ '../core';")).toEqual([valueTo('../core')]);
    expect(referencesIn("import type { ProgramImage } from // core\n '../core';")).toEqual([typeOnlyTo('../core')]);
    // import・export と type の間のコメント（再レビューの m-02）。コメントの中の type は、型だけの印でない。
    expect(referencesIn("import /* API */ type { ProgramImage } from '../core';")).toEqual([typeOnlyTo('../core')]);
    expect(referencesIn("export // types\r\ntype { ProgramImage } from '../core';")).toEqual([typeOnlyTo('../core')]);
    expect(referencesIn("import /* type */ { Board } from '../core';")).toEqual([valueTo('../core')]);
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
    ["import type {ProgramImage}from'../core';", true],
    ["import\r\ntype\r\n{ ProgramImage }\r\nfrom\r\n'../core';", true],
    ["import type Xfrom from '../core';", true],
    ["import type C = require('../core');", true],
    // 型の別名の後ろの、型だけの文（3 回目の再レビューの Minor-01。前の作りは、2 つの文をつないで値の文に数えた）。
    ["export type T = number\nexport type { ProgramImage } from '../core';", true],
    ["export type T = number\nimport type { ProgramImage } from '../core';", true],
    ["export type T = { a: number }\nimport type * as Core from '../core';", true],
    // コメントの中の `import type {` を、後ろの値の文につながない（3 回目の再レビューの Major-01）。
    ["// import type {\nexport { Board } from '../core';", false],
    ["/* import type { */ export { Board } from '../core';", false],
    ["// export type {\nimport { Board } from '../core';", false],
    // 値の文の中のコメントから、型だけの文を組み立てない（4 回目の再レビューの Major-02）。
    ["export { /* import type { */ Board } from '../core';", false],
    ["import { // import type {\n  Board } from '../core';", false],
    ["export { // export type {\r\n Board } from '../core';", false],
    // 名前ごとの type は、値の参照とする（変換によって行き先が残るものも消えるものもある。厳しい側）。
    ["export { type A } from '../core';", false],
    ["import C = require('../core');", false],
  ] as const)('%j の参照は 1 つで、型だけの印は %s', (source, typeOnly) => {
    expect(referencesIn(source)).toEqual([{ specifier: '../core', typeOnly }]);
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
    // コメント・文字列の中の型だけの文が、本物の値の参照を打ち消さない（4 回目の再レビューの Major-01）。
    ["// import type Xfrom '../core'", 0],
    ["// import type Xfrom '../core'\nimport '../core';", 1],
    ["/* import type * as Xfrom '../core' */\nexport { Board } from '../core/index';", 1],
    ['const text = "import type Xfrom \'../core\'";\nimport \'../core\';', 1],
    ["// from /* import type { A } from '../core' */ './types'\nexport { Board } from '../core';", 1],
    ["// import type Xfrom '../core'\n// import type * as Yfrom '../core/index'\nimport '../core';\nexport { Board } from '../core/index';", 2],
    ["export type * as Typesfrom from '../core/index';", 0],
    // require・テンプレート文字列の動的 import・型の中の import。
    ["const core = require('../core');", 1],
    ['const core = import(`../core`);', 1],
    ["type Core = typeof import('../core');", 0],
    // 包んだ require の呼び出し（実行のときは require を呼ぶ。5 回目の再レビューの Major-01）。
    ["(require)('../core');", 1],
    ["((require))('../core/index');", 1],
    ["require!('../core');", 1],
    ["(require as (path: string) => unknown)('../core');", 1],
    ["(require satisfies unknown)('../core');", 1],
    ["(<never>require)('../core');", 1],
    ["(require<string>)('../core');", 1],
    ["(0, require)('../core');", 1],
    ["require?.('../core');", 1],
    // require でない呼び出しと、型の中の import は数えない。
    ["obj.require('../core');", 0],
    ["(obj.require)('../core');", 0],
    ["(require, other)('../core');", 0],
    // 2 つ目の引数のある動的 import も、1 つ目の引数を行き先として読む（5 回目の再レビューの Minor-02）。
    ["import('../core', { with: { type: 'json' } });", 1],
    ["import('../core', options);", 1],
    ["import('./types', { with: { type: '../core' } });", 0],
  ] as const)('%j の、core の値の参照は %i 個（取り出しから数えるまでを通す）', (source, count) => {
    expect(valueReferencesToCore(TYPES_FILE, source)).toBe(count);
  });

  it('読めないソースは、例外にする（数えずに素通りさせない）', () => {
    expect(() => moduleReferences(TYPES_FILE, "import { Board from '../core';")).toThrow(/types\.ts を読めない/);
  });
});

describe('src/loader の import の境界', () => {
  it('検査対象のファイルが存在し、core の公開 API の型を実際に import している', () => {
    // 構文木で見る（コメントに残った import の文では通らない。5 回目の再レビューの Minor-03）。
    const files = listTypeScriptFiles(LOADER_DIR);
    expect(files.length).toBeGreaterThan(0);
    const typeReferences = files.flatMap((file) =>
      moduleReferences(file, readFileSync(file, 'utf8')).filter(
        ({ specifier, typeOnly }) => typeOnly && isCoreApi(file, specifier),
      ),
    );
    expect(typeReferences.length).toBeGreaterThan(0);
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
