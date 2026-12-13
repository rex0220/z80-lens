import { readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

/**
 * ソースコードから、ほかのモジュールへの参照先（モジュール指定子）をすべて取り出す。
 *
 * 対象は `import … from`、`export … from`、副作用だけの `import '…'`、
 * 動的な `import(…)`、`require(…)`。
 *
 * 構文解析はせず正規表現で拾う。コメントや文字列の中に書かれた import 文も拾うが、
 * 見逃すより多めに拾うほうが検査として安全なので、そのままにしている。
 *
 * 動的 import / require の引数が文字列リテラルでない場合は、引数の式をそのまま返す。
 * 式は相対パスの形をしていないので、呼び出し側の検査で必ず違反になる。
 */
export function extractModuleSpecifiers(source: string): string[] {
  const specifiers: string[] = [];

  // import … from '…' / export … from '…'
  for (const match of source.matchAll(/\bfrom\s*(['"])([^'"\n]*)\1/g)) {
    specifiers.push(match[2] ?? '');
  }

  // import '…'（副作用だけの import）
  for (const match of source.matchAll(/\bimport\s*(['"])([^'"\n]*)\1/g)) {
    specifiers.push(match[2] ?? '');
  }

  // import(…) / require(…)
  for (const match of source.matchAll(/\b(?:import|require)\s*\(\s*([^)]*?)\s*\)/g)) {
    const argument = match[1] ?? '';
    const literal = /^(['"])([^'"\n]*)\1$/.exec(argument);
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

/** `rootDir` の外を参照している import を「ファイル -> 指定子」の形で列挙する。 */
export function findOutsideImports(rootDir: string): string[] {
  const violations: string[] = [];
  for (const file of listTypeScriptFiles(rootDir)) {
    const source = readFileSync(file, 'utf8');
    for (const specifier of extractModuleSpecifiers(source)) {
      if (!isRelativeImportInside(rootDir, file, specifier)) {
        violations.push(`${relative(rootDir, file)} -> ${specifier}`);
      }
    }
  }
  return violations;
}
