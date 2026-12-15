// @ts-check
// ビルドした dist/ の確かめ（docs/architecture.md S1-6 (c)）。GitHub Actions が、ビルドの後に走らせる。
//
// 1. テストだけで使う GPL v2 のもの（tests/fixtures/zexdoc/ の ZEXDOC）に関連する目印が無い。探すもの:
//    - 文字（大文字と小文字を区別しない）: TEXT_MARKERS（ファイルの名前と中身）
//    - zexdoc.com の一部（45 バイト）の、バイト列・16 進の文字（大文字と小文字）・Base64・Base64URL
//      （Base64 は 3 通りのずれ）。16 進と Base64 は、空白と改行を除いた中身でも探す（折り返したもの）
//    見つかったら、ZEXDOC が入っていないかを人が確かめる（コメントで名前に触れただけ、のこともある）。
//    ビルドに入る道（モジュールとして読み込む）は、vite.config.ts が tests/ の下を断って塞ぐ。
// 2. dist/ の中は、普通のファイルとフォルダーだけ（シンボリックリンクなどは置かない）。
// 3. 要るファイル（REQUIRED_FILES）が、普通のファイルとしてある。ライセンスの表記は空でなく、
//    主なライブラリ（REQUIRED_LICENSES）の見出しがある。
// 4. index.html が読むファイル（script の src と、link の rel が RESOURCE_RELS のどれかの href）:
//    - 少なくとも 1 つ、モジュールのスクリプト（`<script type="module" src>`）がある
//    - ほかのサイトのもの（`https:`・`//` など）を読まない
//    - どれも、公開する場所（`--base`。既定は `/`）の下にあり、dist/ の中の普通のファイルを指す
//      （`..` などで dist/ の外や、フォルダーを指さない）
//    属性の書き方は、引用符（" ' なし）・大文字と小文字・`=` の前後の空白によらず読む。
//    コメントの中と、data-src などのほかの属性は読まない。
//
// 使い方: node scripts/check-dist.mjs [dist のフォルダー。既定は dist] [--base /z80-lens/]
// 問題が無ければ 0、あれば 1 で終わる（見つけたものを標準エラーに出す）。

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** 探す ZEXDOC の実行ファイル（バイト列の目印を、ここから取る）。 */
const ZEXDOC_COM = join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com');

/** 探す文字（小文字で書く）。ファイルの名前、元のソースの題名と著作権者、実行ファイルの中の題名。 */
const TEXT_MARKERS = ['zexdoc', 'zexall', 'instruction set exerciser', 'instruction exerciser', 'cringle'];

/** dist/ に無ければならないファイル。 */
const REQUIRED_FILES = ['index.html', 'third-party-licenses.md'];

/** ライセンスの表記に、見出し（`## 名前 - 版`）が無ければならないライブラリ（どれも同梱する）。 */
const REQUIRED_LICENSES = ['@asm80/core', '@codemirror/view', 'react', 'react-dom'];

/** index.html の `link` のうち、読むファイルとして確かめる `rel`。 */
const RESOURCE_RELS = ['stylesheet', 'modulepreload', 'preload', 'icon', 'manifest'];

/** 中身を読み飛ばす要素（中の文字は、タグではない）。 */
const RAW_TEXT_ELEMENTS = ['script', 'style'];

/** 見つけた目印に添える説明。 */
const ZEXDOC_NOTE = '（ZEXDOC に関連する目印。GPL v2 の ZEXDOC が入っていないか確かめる）';

/** バイト列の目印に使う、zexdoc.com の中の位置と長さ（先頭の 16 バイトは JP と 0 が多いので避ける）。 */
const WINDOW_START = 16;
const WINDOW_LENGTH = 45;

/**
 * @typedef {{ label: string; bytes: Buffer; where: 'raw' | 'compact' | 'compact-lower' }} ByteMarker
 * `where`: 探す場所。raw はファイルのバイト列そのまま、compact は空白と改行を除いたもの、
 * compact-lower はそれを小文字にしたもの（16 進の大文字と小文字を区別しない）。
 */

/**
 * zexdoc.com から、探すバイト列を作る。そのままのバイト列、16 進の文字、Base64・Base64URL にしたもの。
 * Base64 は 3 バイトずつ区切るので、区切りの位置が違う 3 通りを作る（どこから符号化しても、どれかに当たる）。
 *
 * @param {Buffer} com
 * @returns {ByteMarker[]}
 */
function byteMarkers(com) {
  if (com.length < WINDOW_START + WINDOW_LENGTH + 2) {
    throw new Error(`${ZEXDOC_COM} が短すぎる（${com.length} バイト）`);
  }
  const window = com.subarray(WINDOW_START, WINDOW_START + WINDOW_LENGTH);
  /** @type {ByteMarker[]} */
  const markers = [
    { label: 'zexdoc.com のバイト列', bytes: window, where: 'raw' },
    { label: 'zexdoc.com の 16 進の文字', bytes: Buffer.from(window.toString('hex')), where: 'compact-lower' },
  ];
  for (let shift = 0; shift < 3; shift += 1) {
    const shifted = com.subarray(WINDOW_START + shift, WINDOW_START + shift + WINDOW_LENGTH);
    markers.push({
      label: `zexdoc.com の Base64（ずれ ${shift}）`,
      bytes: Buffer.from(shifted.toString('base64')),
      where: 'compact',
    });
    markers.push({
      label: `zexdoc.com の Base64URL（ずれ ${shift}）`,
      bytes: Buffer.from(shifted.toString('base64url')),
      where: 'compact',
    });
  }
  return markers;
}

/**
 * `dir` の下のファイルを、すべて返す（フォルダーの中も）。普通のファイルとフォルダーでないもの
 * （シンボリックリンクなど）は、`others` に入れる（中は読まない）。
 *
 * @param {string} dir
 * @param {string[]} others
 * @returns {string[]}
 */
function listFiles(dir, others) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return listFiles(path, others);
    }
    if (entry.isFile()) {
      return [path];
    }
    others.push(path);
    return [];
  });
}

/**
 * `path` が、普通のファイルか（シンボリックリンクとフォルダーは違う）。
 *
 * @param {string} path
 */
function isRegularFile(path) {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * HTML の開始タグを、要素の名前と属性（名前は小文字）にして並べる。コメントと、script・style の中身は飛ばす。
 * 属性の前には空白が要る（無いタグは読まない。読めないタグは、確かめの外になる）。
 *
 * @param {string} html
 * @returns {{ name: string; attributes: Map<string, string> }[]}
 */
function parseStartTags(html) {
  const tags = [];
  const tagPattern =
    /<!--[\s\S]*?(?:-->|$)|<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/g;
  const attributePattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = tagPattern.exec(html)) !== null) {
    const rawName = match[1];
    if (rawName === undefined) {
      // コメント。
      continue;
    }
    const name = rawName.toLowerCase();
    /** @type {Map<string, string>} */
    const attributes = new Map();
    for (const attribute of (match[2] ?? '').matchAll(attributePattern)) {
      const key = (attribute[1] ?? '').toLowerCase();
      // 同じ名前が 2 度あれば、最初のものを使う（HTML の決まりと同じ）。
      if (!attributes.has(key)) {
        attributes.set(key, attribute[2] ?? attribute[3] ?? attribute[4] ?? '');
      }
    }
    tags.push({ name, attributes });
    if (RAW_TEXT_ELEMENTS.includes(name)) {
      const end = html.toLowerCase().indexOf(`</${name}`, tagPattern.lastIndex);
      tagPattern.lastIndex = end < 0 ? html.length : end;
    }
  }
  return tags;
}

/**
 * index.html が読むファイル（URL）と、それがモジュールのスクリプトか。
 *
 * @param {string} html
 * @returns {{ url: string; module: boolean }[]}
 */
function resourceReferences(html) {
  /** @type {{ url: string; module: boolean }[]} */
  const references = [];
  for (const { name, attributes } of parseStartTags(html)) {
    const src = attributes.get('src');
    if (name === 'script' && src !== undefined) {
      references.push({ url: src.trim(), module: (attributes.get('type') ?? '').trim().toLowerCase() === 'module' });
    }
    const href = attributes.get('href');
    const rels = (attributes.get('rel') ?? '').toLowerCase().split(/\s+/);
    if (name === 'link' && href !== undefined && rels.some((rel) => RESOURCE_RELS.includes(rel))) {
      references.push({ url: href.trim(), module: false });
    }
  }
  return references;
}

/**
 * index.html が読むファイルを確かめる。
 *
 * @param {string} dir
 * @param {string} base
 * @returns {string[]} 問題の一覧
 */
function checkIndexReferences(dir, base) {
  const references = resourceReferences(readFileSync(join(dir, 'index.html'), 'utf8'));
  if (references.length === 0) {
    return ['index.html: 読むファイル（script の src・link の href）が 1 つも無い'];
  }
  /** @type {string[]} */
  const problems = [];
  if (!references.some((reference) => reference.module)) {
    problems.push('index.html: 最初に読むモジュールのスクリプト（<script type="module" src>）が無い');
  }
  for (const { url } of references) {
    const problem = checkReference(dir, base, url);
    if (problem !== undefined) {
      problems.push(`index.html: ${url} ${problem}`);
    }
  }
  return problems;
}

/** 公開する場所の URL の、仮の起点（パスを整えるためだけに使う）。 */
const PAGE_ORIGIN = 'https://pages.invalid';

/**
 * 読むファイル 1 つを確かめる。問題が無ければ undefined。
 *
 * @param {string} dir
 * @param {string} base
 * @param {string} url
 * @returns {string | undefined}
 */
function checkReference(dir, base, url) {
  /** @type {URL} */
  let parsed;
  try {
    // ブラウザと同じに読む。`..` などは整え（`%2e%2e` も）、`https:`・`//`・`data:` などは、仮の起点と
    // 違う起点になる。
    parsed = new URL(url, `${PAGE_ORIGIN}${base}`);
  } catch {
    return 'を、URL として読めない';
  }
  if (parsed.origin !== PAGE_ORIGIN) {
    return 'は、ほかのサイトなどにある（dist の中のファイルだけを読む）';
  }
  if (!parsed.pathname.startsWith(base)) {
    return `が、公開する場所 ${base} の下にない`;
  }
  /** @type {string[]} */
  let segments;
  try {
    segments = parsed.pathname.slice(base.length).split('/').map(decodeURIComponent);
  } catch {
    return 'のパスを読めない（% の後ろが壊れている）';
  }
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..' || /[/\\]/.test(segment))) {
    return 'が、ファイルを指していない（フォルダー、空の区切り、. や .. がある）';
  }
  const path = resolve(dir, ...segments);
  // 念のため、もう一度 dist の中かを確かめる（上の区切りの確かめを通れば、ここで外になることは無い）。
  const inside = relative(dir, path);
  if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) {
    return 'が、dist の外を指す';
  }
  if (!isRegularFile(path)) {
    return 'が dist の中に無い（普通のファイルとして）';
  }
  return undefined;
}

/**
 * ライセンスの表記を確かめる。
 *
 * @param {string} path
 * @returns {string[]}
 */
function checkLicenses(path) {
  const text = readFileSync(path, 'utf8');
  if (text.trim() === '') {
    return ['third-party-licenses.md が空'];
  }
  return REQUIRED_LICENSES.filter((name) => !text.split('\n').some((line) => line.startsWith(`## ${name} - `))).map(
    (name) => `third-party-licenses.md に ${name} の見出し（## ${name} - 版）が無い`,
  );
}

/**
 * `dir` を確かめて、問題の一覧を返す（空なら問題なし）。
 *
 * @param {string} dir
 * @param {string} base
 * @returns {{ problems: string[]; fileCount: number }}
 */
function checkDist(dir, base) {
  if (!existsSync(dir) || !lstatSync(dir).isDirectory()) {
    return { problems: [`${dir} というフォルダーが無い（先にビルドする）`], fileCount: 0 };
  }
  const markers = byteMarkers(readFileSync(ZEXDOC_COM));
  /** @type {string[]} */
  const others = [];
  const files = listFiles(dir, others);
  /** @type {string[]} */
  const problems = others.map((path) => `${relative(dir, path)}: 普通のファイルでない（シンボリックリンクなど。dist には置かない）`);

  for (const name of REQUIRED_FILES) {
    if (!isRegularFile(join(dir, name))) {
      problems.push(`${name} が無い（普通のファイルとして）`);
    }
  }

  for (const file of files) {
    const name = relative(dir, file);
    const bytes = readFileSync(file);
    // バイト列をそのまま 1 文字ずつにして比べる（文字コードによらず、ASCII の目印は見つかる）。
    const latin1 = bytes.toString('latin1');
    const text = latin1.toLowerCase();
    // 空白と改行を除いたもの（折り返した Base64 や 16 進の文字を見つける）。
    const compact = Buffer.from(latin1.replace(/\s+/g, ''), 'latin1');
    const compactLower = Buffer.from(text.replace(/\s+/g, ''), 'latin1');
    for (const marker of TEXT_MARKERS) {
      if (name.toLowerCase().includes(marker) || text.includes(marker)) {
        problems.push(`${name}: 「${marker}」がある${ZEXDOC_NOTE}`);
      }
    }
    for (const { label, bytes: marker, where } of markers) {
      const haystack = where === 'raw' ? bytes : where === 'compact' ? compact : compactLower;
      if (haystack.includes(marker)) {
        problems.push(`${name}: ${label}がある${ZEXDOC_NOTE}`);
      }
    }
  }

  if (isRegularFile(join(dir, 'third-party-licenses.md'))) {
    problems.push(...checkLicenses(join(dir, 'third-party-licenses.md')));
  }
  if (isRegularFile(join(dir, 'index.html'))) {
    problems.push(...checkIndexReferences(dir, base));
  }
  return { problems, fileCount: files.length };
}

/**
 * `--base` が、公開する場所のパスとして正しいか。`/` で始まり `/` で終わり、間の区切りは
 * 空でなく、`.`・`..` でなく、URL で使える文字（英数字と `-._~`）だけ。
 *
 * @param {string} base
 */
function isValidBase(base) {
  return (
    /^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(base) &&
    !base.split('/').some((segment) => segment === '.' || segment === '..')
  );
}

/**
 * コマンドの引数を読む。誤りがあれば、理由を出して 1 で終わる。
 *
 * @returns {{ dir: string; base: string }}
 */
function readArgs() {
  /** @type {{ values: { base: string }; positionals: string[] }} */
  let args;
  try {
    args = parseArgs({ options: { base: { type: 'string', default: '/' } }, allowPositionals: true });
  } catch (error) {
    console.error(`引数を読めない: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
  if (args.positionals.length > 1) {
    console.error(`確かめるフォルダーは 1 つだけ（受け取ったもの: ${args.positionals.join(' ')}）`);
    process.exit(1);
  }
  const base = args.values.base;
  if (!isValidBase(base)) {
    console.error(
      `--base は / で始まり / で終わる、空の区切りや . .. の無いパス（英数字と -._~ だけ。受け取ったもの: ${base}）`,
    );
    process.exit(1);
  }
  return { dir: resolve(args.positionals[0] ?? 'dist'), base };
}

const { dir, base } = readArgs();
const { problems, fileCount } = checkDist(dir, base);
if (problems.length > 0) {
  console.error(`dist の確かめ: 問題が ${problems.length} 件（${dir}）`);
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  process.exit(1);
}
console.log(`dist の確かめ: 問題なし（${fileCount} ファイル、公開する場所 ${base}）`);
