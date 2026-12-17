import { readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * 語と語の間（空白・改行と、`/* … *\/`・`// …` のコメント）。正規表現の一部。
 * ブロックのコメントは、最初の `*\/` で必ず終わる形（後ろの `*\/` まで伸ばして、間の `(` などを飲み込まない）。
 * 行のコメントは、JavaScript の改行（LF・CR・CRLF・U+2028・U+2029）で終わる。CRLF は、いつも 2 文字で 1 つの
 * 終わりとして読む（CR だけで終えて、LF を空白として読む形を作らない。2 通りに読めると、続くと指数の手間になる）。
 * 3 つの形は、頭の 1・2 文字で分かれ、それぞれの中も 1 通りにしか読めないので、1 か所から読む手間は長さに比例する。
 * ただし、読み始める場所ごとに読むので、`import`・`from` などの語がコメントの中に何千も並ぶと、全体では 2 乗になる
 * （読むのはこのリポジトリのソースだけなので、許容する。S2c1-12）。
 * コメントの中の引用符・`;` などは見ない（正規表現で拾う検査の限界。S2c1-12）。
 */
export const GAP = String.raw`(?:\s|/\*[^*]*\*+(?:[^/*][^*]*\*+)*/|//[^\r\n\u2028\u2029]*(?:\r\n|\r(?!\n)|[\n\u2028\u2029]))*`;

/**
 * `import(…)`・`require(…)`。`require` と `(` の間の `)`・`!`・`?.`（`(require)(…)`・`(0, require)(…)`・
 * `require!(…)`・`require?.(…)`）も、実行のときは require を呼ぶので拾う（5 回目の再レビューの Major-01。括弧の中の
 * `as`・`satisfies`・`<T>` は追わない。src/ には `require` の型が無いので、型チェックが通さない）。`obj.require(…)` も
 * 拾う（`module.require(…)` も読み込みなので、多めに拾う側）。前が `.` の包んだ形（`if (obj.require) (run)()`）からは
 * 無い行き先（`run`）を作るが、それも多めに拾う側として残す（既知の限界。前の `.` で外す形は、`// Load.` の後ろ・
 * スプレッド・数の `1.` の後ろの本物の `require!(…)` を見逃したので、7 回目の再レビューで戻した。S2c1-12）。
 * 括弧の中の頭の空白とコメントは、読み直さない形（先読みと後方参照）で飛ばす。
 * 引数が文字列リテラル 1 つと、後ろの空白とコメント（と、`,` 1 つとその後ろの空白とコメント。`import('./x',)` は
 * `import('./x')` と同じ。S2c1-12 の 3 回目の再レビュー）だけなら、その中身（3 つ目の組）を取る（後ろのコメントの
 * 中の `)` で切らない）。そうでなければ、閉じ括弧までの式（6 つ目の組）を取る（2 つ目の引数 `{ with: … }` があるもの
 * も、式として取る）。後ろの空白とコメントも、読み直さない形で飛ばす（文字列の後ろに式が続くと、閉じ括弧までの式に
 * 移る）。組の 1 つ目・4 つ目・5 つ目は、読み直さないための先読み。
 */
const DYNAMIC_IMPORT = new RegExp(
  String.raw`\b(?:import|require(?:${GAP}(?:\)|!|\?\.))*)${GAP}\((?=(${GAP}))\1(?:(['"])([^'"\n]*)\2(?=(${GAP}))\4(?:,(?=(${GAP}))\5)?\)|([^)]*)\))`,
);

/**
 * `pattern` に当たるところを、重なりも含めてすべて。1 つ当たるたびに、当たったところの次の文字から探し直す。
 * `matchAll` は当たった範囲の中を探さないので、コメントの中の `import(`・`from`・`require)` から読み始めた偽の
 * 一致が、`/* … *\/` の中として後ろの本物の import を飲み込んで隠した（6 回目の再レビューの Major-01。前からあった）。
 * 当たるところは語（`import`・`require`・`from`）で始まるので、探し直す回数は語の数まで。
 * コメントの中の語から読み始めた一致が、後ろの本物と同じ文字列リテラルに届くと、同じ参照を 2 回返す
 * （`import x from // from` の次の行の `'./types'`。多めに拾う側として残す既知の限界。S2c1-12 の 7 回目の再レビュー）。
 */
function* allMatches(pattern: RegExp, source: string): Generator<RegExpExecArray> {
  const regex = new RegExp(pattern.source, 'g');
  for (let match = regex.exec(source); match !== null; match = regex.exec(source)) {
    yield match;
    regex.lastIndex = match.index + 1;
  }
}

/**
 * ソースコードから、ほかのモジュールへの参照先（モジュール指定子）をすべて取り出す。
 *
 * 対象は `import … from`、`export … from`、副作用だけの `import '…'`、
 * 動的な `import(…)`、`require(…)`（`(require)(…)`・`require!(…)`・`require?.(…)` も）。
 *
 * 構文解析はせず正規表現で拾う。コメントや文字列の中に書かれた import 文も拾うが、
 * 見逃すより多めに拾うほうが検査として安全なので、そのままにしている。当たったところが重なっても、すべて拾う
 * （allMatches。偽の一致が本物を隠さない。コメントの中の語から同じ参照に届くと、2 回返すことがある）。
 * 語と語の間には、空白のほかにコメント（`/* … *\/`・`// …`）があってもよい（`from /* API *\/ '../core'`）。
 *
 * 動的 import / require の引数が文字列リテラルでない場合は、引数の式を、最初の閉じ括弧までそのまま返す
 * （`import(fn(x))` は `fn(x`）。式は相対パスの形をしていないので、「中だけを読む」検査では必ず違反になる。
 * 「この行き先を読まない」検査（逆向き）は、式の中の行き先を見落とすことがある（`import('../loader' + x)`）。
 * 文字列 1 つ（後ろの `,` 1 つも）は中身を返すので、その形は見落とさない。
 */
export function extractModuleSpecifiers(source: string): string[] {
  const specifiers: string[] = [];

  // import … from '…' / export … from '…'
  for (const match of allMatches(new RegExp(String.raw`\bfrom${GAP}(['"])([^'"\n]*)\1`), source)) {
    specifiers.push(match[2] ?? '');
  }

  // import '…'（副作用だけの import）
  for (const match of allMatches(new RegExp(String.raw`\bimport${GAP}(['"])([^'"\n]*)\1`), source)) {
    specifiers.push(match[2] ?? '');
  }

  // import(…) / require(…)。引数が文字列リテラルなら中身、そうでなければ閉じ括弧までの式
  // （括弧の中を、引数と後ろのコメントの 2 つの部分で取り合わない。取り合うと、長いコメントの並びで 2 乗の手間になる）。
  for (const match of allMatches(DYNAMIC_IMPORT, source)) {
    specifiers.push(match[2] !== undefined ? (match[3] ?? '') : (match[6] ?? ''));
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
