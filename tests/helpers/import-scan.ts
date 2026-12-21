import { readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseSync } from 'vite';

// ほかのモジュールへの参照を、構文木（Vite の `parseSync`。oxc）で取る（docs/architecture.md S2c2-3）。
// Stage 2c-1 までは正規表現で拾い、コメントの中の語から読み始めた偽の一致などの既知の限界があった（S2c1-8・
// S2c1-12）。構文木で読むので、コメントと文字列の中は参照にならず、行き先の文字はエスケープを戻した値になる。

/** 参照の書き方。 */
export type ModuleReferenceKind =
  /** `import … from '…'`・副作用だけの `import '…'` */
  | 'import'
  /** `export … from '…'`・`export * from '…'` */
  | 'export'
  /** `import('…')` */
  | 'dynamic-import'
  /** `require('…')`（包んだ呼び出し先も。calleeOf） */
  | 'require'
  /** `import X = require('…')` */
  | 'import-equals'
  /** 型の位置の `import('…')`（`typeof import('…')`・`import('…').T`） */
  | 'import-type'
  /** `new URL('…', import.meta.url)` */
  | 'url'
  /** `import.meta.glob('…')`（文字列の並びなら、1 つずつ） */
  | 'glob';

/** ほかのモジュールへの参照 1 つ。 */
export interface ModuleReference {
  /**
   * 行き先。文字列で書いていなければ（式・`${…}` のあるテンプレート文字列）、その式のソースの文字そのまま
   * （引用符・`` ` ``・名前で始まるので、`./`・`../` で始まる相対パスの形にならない。中だけを読む検査では違反になる）。
   */
  readonly specifier: string;
  /** 行き先が文字列か（`'…'`・`"…"`・`${…}` の無いテンプレート文字列）。 */
  readonly literal: boolean;
  readonly kind: ModuleReferenceKind;
  /**
   * 型だけの参照か: 文の全体が型だけのもの（`import type …`・`export type … from`・`import type X = require(…)`）と、
   * 型の位置の `import('…')`。名前ごとの `type`（`import { type A }`・`export { type A } from`）は、変換によって
   * 行き先の import が残ることも消えることもある（Vite 8 の oxc では、前者は残り、後者は消える）ので、厳しい側に
   * 倒して値の参照とする（S2c1-12 の 5 回目の再レビューの Minor-01）。
   */
  readonly typeOnly: boolean;
  /** ソースの中の位置（UTF-16 の位置。並べる順に使う）。 */
  readonly start: number;
}

/** 構文木の節（`type` を持つオブジェクト）。中は、使うところで形を確かめて読む。 */
type AstNode = { readonly type: string; readonly start?: number; readonly end?: number } & Readonly<Record<string, unknown>>;

function isNode(value: unknown): value is AstNode {
  return value !== null && typeof value === 'object' && typeof (value as { readonly type?: unknown }).type === 'string';
}

/** 文字列の行き先（`'…'` と、式の入らないテンプレート文字列）の値。ほか（式）は undefined。 */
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
 * `(require)(…)`・`require!(…)`・`(require as R)(…)` も、実行のときは `require(…)` を呼ぶ（S2c1-12 の 5 回目の
 * 再レビューの Major-01）。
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

/** `node` が `name` という名前の識別子か。 */
function isIdentifier(node: unknown, name: string): boolean {
  return isNode(node) && node.type === 'Identifier' && node.name === name;
}

/**
 * `node` が `import.meta.<property>` か。包む式（括弧・`!`・`as` など。calleeOf）は、全体と `import.meta` の両方で外す
 * （`import.meta.glob!(…)`・`(import.meta as M).glob(…)`・`import.meta.url!` も、TypeScript を外すと同じ式になり、
 * Vite が読む。4B5-C01）。`import.meta['glob']` も同じとみなす。
 */
function isImportMeta(node: unknown, property: string): boolean {
  const member = calleeOf(node);
  if (!isNode(member) || member.type !== 'MemberExpression') {
    return false;
  }
  // 計算するキーも、包む式を外す（`import.meta['glob' as const]`。4B6-m01）
  const named = member.computed === true ? literalOf(calleeOf(member.property)) === property : isIdentifier(member.property, property);
  if (!named) {
    return false;
  }
  const object = calleeOf(member.object);
  return isNode(object) && object.type === 'MetaProperty' && isIdentifier(object.meta, 'import') && isIdentifier(object.property, 'meta');
}

/** 1 つの関数の中で使う、参照を作る道具（ソースの文字を、文字列でない行き先に使う）。 */
function referenceMaker(source: string) {
  /** `target`（行き先の節。無ければ undefined）の参照。 */
  return (target: unknown, kind: ModuleReferenceKind, typeOnly: boolean, at: AstNode): ModuleReference => {
    const value = literalOf(target);
    if (value !== undefined) {
      return { specifier: value, literal: true, kind, typeOnly, start: at.start ?? 0 };
    }
    const text =
      isNode(target) && typeof target.start === 'number' && typeof target.end === 'number'
        ? source.slice(target.start, target.end)
        : '';
    return { specifier: text, literal: false, kind, typeOnly, start: at.start ?? 0 };
  };
}

/** 節 1 つが参照なら、その参照（`import.meta.glob` の文字列の並びは、いくつか）。参照でなければ空。 */
function referencesOf(node: AstNode, make: ReturnType<typeof referenceMaker>): ModuleReference[] {
  switch (node.type) {
    case 'ImportDeclaration':
      return [make(node.source, 'import', node.importKind === 'type', node)];
    case 'ExportNamedDeclaration':
      return isNode(node.source) ? [make(node.source, 'export', node.exportKind === 'type', node)] : [];
    case 'ExportAllDeclaration':
      return [make(node.source, 'export', node.exportKind === 'type', node)];
    case 'TSImportEqualsDeclaration':
      return isNode(node.moduleReference) && node.moduleReference.type === 'TSExternalModuleReference'
        ? [make(node.moduleReference.expression, 'import-equals', node.importKind === 'type', node)]
        : [];
    case 'TSImportType':
      return [make(node.source, 'import-type', true, node)];
    case 'ImportExpression':
      return [make(node.source, 'dynamic-import', false, node)];
    case 'NewExpression': {
      const args = Array.isArray(node.arguments) ? node.arguments : [];
      return isIdentifier(calleeOf(node.callee), 'URL') && isImportMeta(args[1], 'url') ? [make(args[0], 'url', false, node)] : [];
    }
    case 'CallExpression': {
      const args = Array.isArray(node.arguments) ? node.arguments : [];
      if (isImportMeta(node.callee, 'glob')) {
        const first: unknown = args[0];
        // 空の並びも、glob として拾う（文字列でない行き先。glob を使ったことを、検査が見落とさない。4B5-C01）
        if (isNode(first) && first.type === 'ArrayExpression' && Array.isArray(first.elements) && first.elements.length > 0) {
          return first.elements.map((element: unknown) => make(element, 'glob', false, node));
        }
        return [make(first, 'glob', false, node)];
      }
      const callee = calleeOf(node.callee);
      return isIdentifier(callee, 'require') ? [make(args[0], 'require', false, node)] : [];
    }
    default:
      return [];
  }
}

/**
 * `file` に書かれた `source` の、ほかのモジュールへの参照を、書かれた順に返す（言語は `file` の拡張子で決まる）。
 *
 * 拾うもの: import 文（副作用だけのものも）、`export … from`・`export * from`、動的 `import(…)`（2 つ目の引数が
 * あっても、1 つ目を行き先として読む）、`require(…)`（括弧・`!`・`as`・`satisfies`・`,` の並びで包んだ呼び出し先も）、
 * `import X = require(…)`、型の位置の `import(…)`、`new URL(…, import.meta.url)`、`import.meta.glob(…)`（`new URL`・
 * `import.meta`・`import.meta.glob` を包む式も外す。空の並びの glob は、文字列でない行き先 1 つ）。
 * `obj.require(…)` は拾わない（ほかのオブジェクトの関数で、モジュールの読み込みではない）。
 * コメントと文字列の中は参照でない。読めないソースは例外にする（ファイルの名前つき。検査を素通りさせない）。
 */
export function moduleReferences(file: string, source: string): ModuleReference[] {
  const result = parseSync(file, source);
  if (result.errors.length > 0) {
    throw new Error(`${file} を読めない: ${result.errors.map((error) => error.message).join(' / ')}`);
  }
  const make = referenceMaker(source);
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
      references.push(...referencesOf(value, make));
    }
    for (const child of Object.values(value)) {
      visit(child);
    }
  };
  visit(result.program);
  // 木をたどる順は、ほぼ書かれた順だが、確かにするため位置で並べる（同じ位置は、たどった順のまま）。
  return references.sort((a, b) => a.start - b.start);
}

/**
 * ソースコードから、ほかのモジュールへの参照先（モジュール指定子）をすべて、書かれた順に取り出す
 * （moduleReferences の行き先だけ。`file` は言語を決めるための名前）。
 */
export function extractModuleSpecifiers(source: string, file = 'module.ts'): string[] {
  return moduleReferences(file, source).map(({ specifier }) => specifier);
}

/**
 * `fromFile` に書かれた `specifier` が、`rootDir` の中のファイルを指す相対パスかどうか。
 *
 * npm パッケージ（`react`）、Node.js 組み込み（`node:fs`）、絶対パス、
 * `rootDir` の外へ出る相対パスは false になる。
 */
export function isRelativeImportInside(
  rootDir: string,
  fromFile: string,
  specifier: string,
): boolean {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
    return false;
  }
  const target = resolve(dirname(fromFile), specifier);
  const fromRoot = relative(resolve(rootDir), target);
  return fromRoot !== '' && !fromRoot.startsWith('..') && !isAbsolute(fromRoot);
}

/** `rootDir` 以下の TypeScript ファイル（`.ts` / `.tsx`）の絶対パスを、並び順を固定して返す。 */
export function listTypeScriptFiles(rootDir: string): string[] {
  return readdirSync(rootDir, { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.tsx?$/.test(path))
    .map((path) => join(rootDir, path))
    .sort();
}

/** ソースファイル 1 つに書かれた、ほかのモジュールへの参照 1 つ。 */
export interface ImportReference extends ModuleReference {
  /** 参照を書いているファイルの絶対パス。 */
  readonly file: string;
  /** `rootDir` からの相対パス（区切りは `/`）。 */
  readonly relativeFile: string;
}

/** `rootDir` 以下の TypeScript ファイルに書かれた参照を、すべて列挙する（ファイルの順、ファイルの中は書かれた順）。 */
export function listImports(rootDir: string): ImportReference[] {
  const references: ImportReference[] = [];
  for (const file of listTypeScriptFiles(rootDir)) {
    const source = readFileSync(file, 'utf8');
    const relativeFile = relative(rootDir, file).split(sep).join('/');
    for (const reference of moduleReferences(file, source)) {
      references.push({ ...reference, file, relativeFile });
    }
  }
  return references;
}

/**
 * `fromFile` に書かれた相対パスの `specifier` が指す先の絶対パス（拡張子なし）。
 * 相対パスでなければ undefined。
 */
export function resolveRelativeImport(fromFile: string, specifier: string): string | undefined {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
    return undefined;
  }
  return resolve(dirname(fromFile), specifier);
}

/** `rootDir` の外を参照している import を「ファイル -> 指定子」の形で列挙する。 */
export function findOutsideImports(rootDir: string): string[] {
  return listImports(rootDir)
    .filter(({ file, specifier }) => !isRelativeImportInside(rootDir, file, specifier))
    .map(({ file, specifier }) => `${relative(rootDir, file)} -> ${specifier}`);
}
