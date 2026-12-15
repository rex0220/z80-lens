// @ts-check
// ビルドした dist/ の確かめ（docs/architecture.md S1-6 (c)）。GitHub Actions が、ビルドの後に走らせる。
//
// 1. テストだけで使う GPL v2 のもの（tests/fixtures/zexdoc/ の ZEXDOC）が入っていない。探すもの:
//    - 文字（大文字と小文字を区別しない）: TEXT_MARKERS
//    - zexdoc.com の一部（45 バイト）のバイト列と、その Base64・Base64URL（3 通りのずれ）
// 2. 要るファイル（REQUIRED_FILES）がある。
// 3. index.html が読むファイル（`src`・`href`）が、公開する場所（`--base`。既定は `/`）の下にあり、
//    dist/ の中にある。
//
// 使い方: node scripts/check-dist.mjs [dist のフォルダー。既定は dist] [--base /z80-lens/]
// 問題が無ければ 0、あれば 1 で終わる（見つけたものを標準エラーに出す）。

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** 探す ZEXDOC の実行ファイル（バイト列の目印を、ここから取る）。 */
const ZEXDOC_COM = join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com');

/** 探す文字（小文字で書く）。ファイルの名前、元のソースの題名と著作権者、実行ファイルの中の題名。 */
const TEXT_MARKERS = ['zexdoc', 'zexall', 'instruction set exerciser', 'instruction exerciser', 'cringle'];

/** dist/ に無ければならないファイル。 */
const REQUIRED_FILES = ['index.html', 'third-party-licenses.md'];

/** バイト列の目印に使う、zexdoc.com の中の位置と長さ（先頭の 16 バイトは JP と 0 が多いので避ける）。 */
const WINDOW_START = 16;
const WINDOW_LENGTH = 45;

/**
 * zexdoc.com から、探すバイト列を作る。そのままのバイト列と、Base64・Base64URL にしたもの。
 * Base64 は 3 バイトずつ区切るので、区切りの位置が違う 3 通りを作る（どこから符号化しても、どれかに当たる）。
 *
 * @param {Buffer} com
 * @returns {{ label: string; bytes: Buffer }[]}
 */
function byteMarkers(com) {
  if (com.length < WINDOW_START + WINDOW_LENGTH + 2) {
    throw new Error(`${ZEXDOC_COM} が短すぎる（${com.length} バイト）`);
  }
  /** @type {{ label: string; bytes: Buffer }[]} */
  const markers = [{ label: 'zexdoc.com のバイト列', bytes: com.subarray(WINDOW_START, WINDOW_START + WINDOW_LENGTH) }];
  for (let shift = 0; shift < 3; shift += 1) {
    const window = com.subarray(WINDOW_START + shift, WINDOW_START + shift + WINDOW_LENGTH);
    markers.push({ label: `zexdoc.com の Base64（ずれ ${shift}）`, bytes: Buffer.from(window.toString('base64')) });
    markers.push({ label: `zexdoc.com の Base64URL（ずれ ${shift}）`, bytes: Buffer.from(window.toString('base64url')) });
  }
  return markers;
}

/**
 * `dir` の下のファイルを、すべて返す（フォルダーの中も）。
 *
 * @param {string} dir
 * @returns {string[]}
 */
function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

/**
 * index.html が読むファイルを確かめる。
 *
 * @param {string} dir
 * @param {string} base
 * @returns {string[]} 問題の一覧
 */
function checkIndexReferences(dir, base) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const references = [...html.matchAll(/\b(?:src|href)="([^"]*)"/g)]
    .map((match) => match[1] ?? '')
    .filter((url) => !/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(url));
  if (references.length === 0) {
    return ['index.html: 読むファイル（src・href）が 1 つも無い'];
  }
  /** @type {string[]} */
  const problems = [];
  for (const url of references) {
    if (!url.startsWith(base)) {
      problems.push(`index.html: ${url} が、公開する場所 ${base} の下にない`);
      continue;
    }
    const file = url.slice(base.length).split(/[?#]/)[0] ?? '';
    if (file === '' || !existsSync(join(dir, file))) {
      problems.push(`index.html: ${url} が dist の中に無い`);
    }
  }
  return problems;
}

/**
 * `dir` を確かめて、問題の一覧を返す（空なら問題なし）。
 *
 * @param {string} dir
 * @param {string} base
 * @returns {{ problems: string[]; fileCount: number }}
 */
function checkDist(dir, base) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return { problems: [`${dir} というフォルダーが無い（先にビルドする）`], fileCount: 0 };
  }
  const markers = byteMarkers(readFileSync(ZEXDOC_COM));
  const files = listFiles(dir);
  /** @type {string[]} */
  const problems = [];

  for (const name of REQUIRED_FILES) {
    if (!existsSync(join(dir, name))) {
      problems.push(`${name} が無い`);
    }
  }

  for (const file of files) {
    const name = relative(dir, file);
    const bytes = readFileSync(file);
    // バイト列をそのまま 1 文字ずつにして、小文字で比べる（文字コードによらず、ASCII の目印は見つかる）。
    const text = bytes.toString('latin1').toLowerCase();
    for (const marker of TEXT_MARKERS) {
      if (name.toLowerCase().includes(marker) || text.includes(marker)) {
        problems.push(`${name}: 「${marker}」がある（ZEXDOC は GPL v2。dist に入れない）`);
      }
    }
    for (const { label, bytes: marker } of markers) {
      if (bytes.includes(marker)) {
        problems.push(`${name}: ${label}がある（ZEXDOC は GPL v2。dist に入れない）`);
      }
    }
  }

  if (existsSync(join(dir, 'index.html'))) {
    problems.push(...checkIndexReferences(dir, base));
  }
  return { problems, fileCount: files.length };
}

const { values, positionals } = parseArgs({
  options: { base: { type: 'string', default: '/' } },
  allowPositionals: true,
});
const dir = resolve(positionals[0] ?? 'dist');
const base = values.base;
if (!base.startsWith('/') || !base.endsWith('/')) {
  console.error(`--base は / で始まり / で終わる（受け取ったもの: ${base}）`);
  process.exit(1);
}

const { problems, fileCount } = checkDist(dir, base);
if (problems.length > 0) {
  console.error(`dist の確かめ: 問題が ${problems.length} 件（${dir}）`);
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  process.exit(1);
}
console.log(`dist の確かめ: 問題なし（${fileCount} ファイル、公開する場所 ${base}）`);
