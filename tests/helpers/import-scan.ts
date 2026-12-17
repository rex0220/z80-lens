import { readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * 語と語の間（空白・改行と、`/* … *\/`・`// …` のコメント）。正規表現の一部。
 * ブロックのコメントは、最初の `*\/` で必ず終わる形（後ろの `*\/` まで伸ばして、間の `(` などを飲み込まない）。
 * 行のコメントは、JavaScript の改行（LF・CR・CRLF・U+2028・U+2029）で終わる。
 * 3 つの形は、頭の 1・2 文字で分かれる（同じところを 2 通りに読まない）ので、読み直しは長さに比例して済む。
 * コメントの中の引用符・`;` などは見ない（正規表現で拾う検査の限界。S2c1-12）。
 */
export const GAP = String.raw`(?:\s|/\*[^*]*\*+(?:[^/*][^*]*\*+)*/|//[^\r\n\u2028\u2029]*(?:\r\n|[\r\n\u2028\u2029]))*`;

/** `import(…)`・`require(…)`。括弧の中の頭の空白とコメントは、読み直さない形（先読みと後方参照）で飛ばす。 */
const DYNAMIC_IMPORT = new RegExp(String.raw`\b(?:import|require)${GAP}\((?=(${GAP}))\1([^)]*)\)`, 'g');

/** 文字列リテラル 1 つと、その後ろの空白とコメントだけ（動的 import の引数）。 */
const LITERAL_ARGUMENT = new RegExp(String.raw`^(['"])([^'"\n]*)\1${GAP}$`);

/**
 * ソースコードから、ほかのモジュールへの参照先（モジュール指定子）をすべて取り出す。
 *
 * 対象は `import … from`、`export … from`、副作用だけの `import '…'`、
 * 動的な `import(…)`、`require(…)`。
 *
 * 構文解析はせず正規表現で拾う。コメントや文字列の中に書かれた import 文も拾うが、
 * 見逃すより多めに拾うほうが検査として安全なので、そのままにしている。
 * 語と語の間には、空白のほかにコメント（`/* … *\/`・`// …`）があってもよい（`from /* API *\/ '../core'`）。
 *
 * 動的 import / require の引数が文字列リテラルでない場合は、引数の式をそのまま返す。
 * 式は相対パスの形をしていないので、呼び出し側の検査で必ず違反になる。
 */
export function extractModuleSpecifiers(source: string): string[] {
  const specifiers: string[] = [];

  // import … from '…' / export … from '…'
  for (const match of source.matchAll(new RegExp(String.raw`\bfrom${GAP}(['"])([^'"\n]*)\1`, 'g'))) {
    specifiers.push(match[2] ?? '');
  }

  // import '…'（副作用だけの import）
  for (const match of source.matchAll(new RegExp(String.raw`\bimport${GAP}(['"])([^'"\n]*)\1`, 'g'))) {
    specifiers.push(match[2] ?? '');
  }

  // import(…) / require(…)。引数は、頭の空白とコメントを除いて、閉じ括弧までを取り、文字列リテラルなら中身を返す
  // （括弧の中を、引数と後ろのコメントの 2 つの部分で取り合わない。取り合うと、長いコメントの並びで 2 乗の手間になる）。
  for (const match of source.matchAll(DYNAMIC_IMPORT)) {
    const argument = match[2] ?? '';
    const literal = LITERAL_ARGUMENT.exec(argument);
    specifiers.push(literal ? (literal[2] ?? '') : argument);
  }

  return specifiers;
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
export interface ImportReference {
  /** 参照を書いているファイルの絶対パス。 */
  readonly file: string;
  /** `rootDir` からの相対パス（区切りは `/`）。 */
  readonly relativeFile: string;
  /** 書かれているモジュール指定子（`'./types'`、`'react'` など）。 */
  readonly specifier: string;
}

/** `rootDir` 以下の TypeScript ファイルに書かれた参照を、すべて列挙する。 */
export function listImports(rootDir: string): ImportReference[] {
  const references: ImportReference[] = [];
  for (const file of listTypeScriptFiles(rootDir)) {
    const source = readFileSync(file, 'utf8');
    const relativeFile = relative(rootDir, file).split(sep).join('/');
    for (const specifier of extractModuleSpecifiers(source)) {
      references.push({ file, relativeFile, specifier });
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
