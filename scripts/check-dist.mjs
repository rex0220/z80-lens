// @ts-check
// ビルドした dist/ の確かめ（docs/architecture.md S1-6 (c)）。GitHub Actions が、ビルドの後に走らせる。
//
// 1. テストだけで使う GPL v2 のもの（tests/fixtures/zexdoc/ の ZEXDOC）に関連する目印が無い。探すもの:
//    - 文字（大文字と小文字を区別しない）: TEXT_MARKERS（ファイルの名前と中身）
//    - zexdoc.com（実行ファイル）と zexdoc.z80（ソース）の一部（45 バイトずつ）の、バイト列・16 進の文字
//      （大文字と小文字）・Base64・Base64URL（Base64 は 3 通りのずれ）。16 進と Base64 は、空白と改行を
//      除いた中身でも探す（折り返したもの）。ソースを Base64 にすると、文字の目印には当たらないので
//    見つかったら、ZEXDOC が入っていないかを人が確かめる（コメントで名前に触れただけ、のこともある）。
//    ビルドに入る道（読み込む・`new URL` で置く・埋め込む）は、vite.config.ts が tests/ の下を断って塞ぐ。
//    SDCC の BSP（bsp/sdcc/。サイトに入れない。docs/architecture.md S2c1-6）の目印も、同じに探す:
//    - 文字: BSP_TEXT_MARKERS（ヘッダ・C・起動コード・README・`.noi` にだけある語）
//    - BSP のファイルすべて（BSP_FILES）の一部（45 バイト）の、そのままのバイト列・16 進の文字・Base64・Base64URL
//      （`?raw` で文字として、`?url` で別のファイルか `data:` URL として入ったもの。目印の取り方は bspMarkerStart）
//    src/ が bsp/ の道筋を書かないことはテスト（tests/bsp/files.test.ts）が見る。こちらは、書き方によらず
//    （広い glob・組み立てた文字など）、できあがったものに中身が入っていないことを見る。
//    ローカル MCP サーバー（src/mcp/。dist-mcp/ に別に組み立てる。docs/architecture.md S2c2-6）の目印も探す:
//    - 文字: MCP_TEXT_MARKERS（10 のツールの名前、MCP の SDK の包みの名前、組み立てる先のフォルダーの名前）
//    サイトが src/mcp/ を import しないことはテスト（tests/mcp/boundaries.test.ts）が見る。
// 2. dist/ の中は、普通のファイルとフォルダーだけ（シンボリックリンクなどは置かない）。
// 3. 要るファイル（REQUIRED_FILES）が、普通のファイルとしてある。ライセンスの表記は空でなく、
//    主なライブラリ（REQUIRED_LICENSES）の見出し（版も空でない）がある。LrexOS の著作権の表示
//    （lrexos-LICENSE.txt）は、os/lrexos/LICENSE とバイトで同じ（docs/architecture.md S4b-3 (c)。4B1-M09）。
// 4. index.html が読むファイル（script の src と、link の rel が RESOURCE_RELS のどれかの href）:
//    - 少なくとも 1 つ、モジュールのスクリプト（`<script type="module" src>`）がある
//    - ほかのサイトのもの（`https:`・`//` など）を読まない
//    - どれも、公開する場所（`--base`。既定は `/`）の下にあり、dist/ の中の普通のファイルを、名前の
//      大文字と小文字まで同じに指す（`..` などで dist/ の外や、フォルダーを指さない）
//    index.html は、頭から終わりまで、ブラウザと同じ区切りで読み切る（読み飛ばすところを作らない）。
//    属性の書き方は、引用符（" ' なし）・大文字と小文字・`=` の前後の空白によらず読む。空白は HTML の空白
//    （タブ・改行・FF・CR・空白）だけ。コメント・属性の値・title などの中の文字と、data-src などのほかの属性は読まない。
//    ブラウザと読み方が違いうるものは、確かめの外にせず、問題にする（Vite は出さない）: 読めないタグ
//    （属性の前に空白が無い など）、script・link の属性の文字参照（`&`）、script の中の `<!--`、`<base>`
//    （読む起点が変わる）、`<template>`（中は読み込まれない）、`<svg>`・`<math>`・`<noscript>` など中の読み方が
//    変わる要素。
// 5. CP/M モードの OS のイメージ（os/cpm/build/zlos.ihx。docs/architecture.md S3b-7）は、始めに読むファイルに
//    入れない（CP/M モードを選んだときに読む、別のファイルに置く）。探すのは、イメージの頭の 45 バイトの、
//    そのままのバイト列（`?raw` の文字）・16 進の文字・Base64・Base64URL。始めに読むファイルは、index.html が読む
//    ファイル（先読みも）と、そこから普通の import（`import … from "./x.js"`・`import "./x.js"`・
//    `export … from "./x.js"`）でたどれる JavaScript。`import("./x.js")` はたどらない。
//    - 始めに読むファイルのどれにも、OS が無い
//    - ほかのファイルのうち、OS があるのは 1 つまで（同じものを 2 つ置かない）
// 6. lrexos モードの部品（os/lrexos/。docs/architecture.md S4b-3 (c)。4B1-M08）も、5. と同じに見る。目印は 2 つ。
//    どちらも、改行を含まない長いデータの中から取る（文字のまま埋め込まれると、改行は `\n` に替わる。4B1-m06）:
//    - OS のイメージ（lrexos.ihx）: データが 32 バイトの最初のレコードの、データの部分の頭の 45 文字
//    - 初期 FS（rootfs.json）: 最初のファイルの content の値の、64 文字目からの 44 文字。rootfs.json の中で
//      1 つだけでなければ、目印の選び方の誤りとして問題にする
//    探す形も 5. と同じ（そのままの文字・16 進の文字・Base64・Base64URL の 3 つのずれ。CSS の `url(…?inline)` など。
//    4B6-C03）。始めに読むファイルには、src/hostfs/ の実装（HOSTFS_MARKER の文字）も入れない。
//
// 使い方: node scripts/check-dist.mjs [dist のフォルダー。既定は dist] [--base /z80-lens/]
// 問題が無ければ 0、あれば 1 で終わる（見つけたものを標準エラーに出す）。

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** バイト列の目印の長さ。 */
const WINDOW_LENGTH = 45;

/**
 * バイト列の目印を取る ZEXDOC のファイルと、目印にする位置。
 * zexdoc.com は、先頭の 16 バイト（JP と 0 が多い）を避ける。zexdoc.z80 は、真ん中（試験の値の行）。
 *
 * @type {{ name: string; path: string; startOf: (length: number) => number }[]}
 */
const ZEXDOC_FILES = [
  { name: 'zexdoc.com', path: join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com'), startOf: () => 16 },
  {
    name: 'zexdoc.z80',
    path: join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.z80'),
    startOf: (length) => Math.floor(length / 2),
  },
];

/** 探す文字（小文字で書く）。ファイルの名前、元のソースの題名と著作権者、実行ファイルの中の題名。 */
const TEXT_MARKERS = ['zexdoc', 'zexall', 'instruction set exerciser', 'instruction exerciser', 'cringle'];

/**
 * BSP の文字の目印（小文字で書く）。このボードの UART のポートの定め（ヘッダ）、関数の名前（ヘッダ・C・README・
 * `.noi`）、起動コードのラベル（`crt0.s` だけにある名前）、サンプルの挨拶（C）、README の見出し。どの SDCC の
 * プログラムにもあるもの（`__sfr __at` の書き方だけ、リンカの記号 `s__INITIALIZER`）は使わない（S2c1-12 の 4 回目の
 * 再レビュー）。`word` は、識別子の語としてだけ当てるもの（前後が英数字と `_` でない。`UART_DATA_READY`・
 * `gsinit_compiler2`・`other_gsinit_compiler` は別の名前。5 回目の再レビューの Minor-2）。`uart_print` は、`.noi` の
 * `_uart_print` を拾うので、語の一部でも当てる。画面の関数の名前（`vram_plot`・`vram_clear`。Stage 3a）も同じ
 * （`examples/sketch.c` は、そのままの文字が長く続くところが無いので、`?raw` で入ったときは、この名前で見つける）。
 */
const BSP_TEXT_MARKERS = [
  { marker: '__sfr __at 0x00 uart_data', word: true },
  { marker: 'uart_print', word: false },
  { marker: 'vram_plot', word: false },
  { marker: 'vram_clear', word: false },
  { marker: 'gsinit_compiler', word: true },
  { marker: 'hello from sdcc on z80 lens', word: false },
  { marker: 'sdcc bsp for z80 lens', word: false },
];

/**
 * ローカル MCP サーバーの文字の目印（小文字で書く）。ツールの名前（説明や引数の形と一緒に入る）、SDK の包みの名前
 * （SDK の中に入る）、組み立てる先のフォルダーの名前。
 */
const MCP_TEXT_MARKERS = [
  'z80_get_board_spec',
  'z80_assemble',
  'z80_load_program',
  'z80_reset',
  'z80_step',
  'z80_run',
  'z80_get_state',
  'z80_input',
  'z80_history',
  'z80_build_share_url',
  '@modelcontextprotocol',
  'dist-mcp',
];

/**
 * 小文字の文字に `marker` があるかを見る関数。`word` なら、識別子の語として（前後が英数字と `_` でない）。JSON の
 * 文字列（`?raw`）の `\n`・`\r`・`\t` の後ろも、語の始まりとする（`crt0.s` の行の頭のラベルは `\ngsinit_compiler:`
 * になる）。そう読むのは、`n`・`r`・`t` の前のバックスラッシュが奇数個のときだけ（偶数個の `\\n` は、文字の `\` と、
 * `n` で始まる別の名前。6 回目の再レビューの Minor-2）。
 *
 * @param {string} marker
 * @param {boolean} word
 * @returns {(text: string) => boolean}
 */
function textFinder(marker, word) {
  if (!word) {
    return (text) => text.includes(marker);
  }
  const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
  const pattern = new RegExp(String.raw`(?:(?<![a-z0-9_])|(?<=(?:^|[^\\])(?:\\\\)*\\[nrt]))${escaped}(?![a-z0-9_])`);
  return (text) => pattern.test(text);
}

/**
 * バイト列の目印を取る、BSP のファイル（bsp/sdcc/ の下の、git が持つものすべて。`.gitignore` は除く）。ファイルを
 * 足したら、ここにも足す（tests/scripts/check-dist.test.ts が、git が持つ BSP のファイルのそれぞれを偽の dist に
 * 入れて、見つかることを見る）。
 */
const BSP_FILES = [
  'Makefile',
  'README.md',
  'README.ja.md',
  'check-rom.awk',
  'crt0.s',
  'z80lens.c',
  'z80lens.h',
  'z80lens_vram.c',
  'examples/hello.c',
  'examples/hello.ihx',
  'examples/hello.noi',
  'examples/counter.c',
  'examples/counter.ihx',
  'examples/counter.noi',
  'examples/sketch.c',
  'examples/sketch.ihx',
  'examples/sketch.noi',
].map((name) => ({ name, path: join(ROOT, 'bsp', 'sdcc', ...name.split('/')) }));

/**
 * BSP の目印の窓にする、そのままの文字が続くところ: 印字できる ASCII のうち、JavaScript の文字列にすると書き換わり
 * うるもの（引用符 3 つ・`\`・`$`・`<`）を除いたもの。改行・タブも含まない（`?raw` で文字列になると `\n`・`\t` になる）。
 * 目印の長さと Base64 のずれ（2 バイト）だけ続くところを探す。
 */
const BSP_PLAIN_RUN = new RegExp(`[\\x20\\x21\\x23\\x25\\x26\\x28-\\x3B\\x3D-\\x5B\\x5D-\\x5F\\x61-\\x7E]{${WINDOW_LENGTH + 2},}`, 'g');

/** BSP の目印の窓に要る、違う文字の数（`-----` のような、どこにでもある並びを選ばない）。 */
const BSP_DISTINCT_CHARACTERS = 12;

/** CP/M モードの OS のイメージ（ビルド済み。サイトでは、CP/M モードを選んだときに読む別のファイルに入る）。 */
const CPM_OS_IMAGE = { name: 'zlos.ihx', path: join(ROOT, 'os', 'cpm', 'build', 'zlos.ihx') };

/**
 * lrexos モードの部品（取り込んだもの。サイトでは、lrexos モードを選んだときに読む別のファイルに入る。
 * docs/architecture.md S4b-3 (c)）。OS のイメージと初期 FS。
 */
const LREXOS_OS_IMAGE = { name: 'lrexos.ihx', path: join(ROOT, 'os', 'lrexos', 'lrexos.ihx') };
const LREXOS_INITIAL_FS = { name: 'rootfs.json', path: join(ROOT, 'os', 'lrexos', 'rootfs.json') };

/** 初期 FS の目印の、最初のファイルの content の中の位置と長さ（LRX の頭は、アプリで共通なので避ける）。 */
const INITIAL_FS_MARKER_START = 64;
const INITIAL_FS_MARKER_LENGTH = 44;

/**
 * LrexOS の著作権の表示（vite.config.ts の lrexosLicense が、os/lrexos/LICENSE をそのまま出す。4B1-M09）。
 * `name` は dist/ の中の名前、`path` は原文。
 */
const LREXOS_LICENSE = { name: 'lrexos-LICENSE.txt', path: join(ROOT, 'os', 'lrexos', 'LICENSE') };

/**
 * src/hostfs/ の実装の目印（docs/architecture.md S4b-3 (c)）。HostFS のサービス（src/hostfs/host-fs.ts）が、
 * 2 度目の `connect` で投げる誤りの文。`createHostFs` が返す `connect`（ボードにつなぐ口）の中で使うので、
 * サービスが入れば、この文も入る。文字列は、圧縮しても残る（識別子は、名前が変わるので使わない）。
 * src/ の中では src/hostfs/ にだけある（画面・core の HostFS のデバイスには無い。npm の部品にも無い）。
 * src/ の中で 1 か所だけであることは、tests/scripts/check-dist.test.ts が確かめる。
 */
const HOSTFS_MARKER = 'This HostFS is already connected to a board';

/**
 * JavaScript の、普通の import の行き先（相対パス）。`from "./x.js"`（import・export）と、`import "./x.js"`。
 * `import("./x.js")` は、間に `(` があるので当たらない。文字列やコメントの中の同じ形にも当たる（始めに読む
 * ファイルを多めに数える側にずれる）。
 */
const STATIC_IMPORT = /\b(?:from|import)\s*(["'])(\.{1,2}\/[^"'\\\n]*)\1/g;

/** dist/ に無ければならないファイル。 */
const REQUIRED_FILES = ['index.html', 'third-party-licenses.md', LREXOS_LICENSE.name];

/** ライセンスの表記に、見出し（`## 名前 - 版`）が無ければならないライブラリ（どれも同梱する）。 */
const REQUIRED_LICENSES = ['@asm80/core', '@codemirror/view', 'react', 'react-dom'];

/** index.html の `link` のうち、読むファイルとして確かめる `rel`。 */
const RESOURCE_RELS = ['stylesheet', 'modulepreload', 'preload', 'icon', 'manifest'];

/** 中身を文字として読む要素。中身は、名前の後ろに空白・`/`・`>` が続く終わりのタグの前まで（中にタグは無い）。 */
const TEXT_CONTENT_ELEMENTS = ['script', 'style', 'title', 'textarea'];

/** index.html にあれば、問題にする要素と、その理由。 */
const FORBIDDEN_ELEMENTS = new Map([
  ['base', '読むファイルの起点が変わる'],
  ['template', '中のものは読み込まれない'],
]);

/** 中の読み方が、普通の HTML と違う要素と、その理由。あれば問題にして、そこから後ろは読まない。 */
const FOREIGN_CONTENT_ELEMENTS = new Map([
  ['svg', '中の読み方が HTML と違う'],
  ['math', '中の読み方が HTML と違う'],
  ['xmp', '中を文字として読む'],
  ['iframe', '中を文字として読む'],
  ['noembed', '中を文字として読む'],
  ['noframes', '中を文字として読む'],
  ['noscript', 'スクリプトが動くブラウザは、中を文字として読む'],
  ['plaintext', '後ろをすべて文字として読む'],
  ['frameset', 'ブラウザは、中の script などの普通の要素を無視する'],
]);

/** HTML の空白（タブ・改行・FF・CR・空白）。NBSP や全角の空白などは、名前や値の一部。 */
const SPACE = '[\\t\\n\\f\\r ]';

/**
 * 属性 1 つ（名前と、あれば値）の正規表現の文字。名前と、引用符の無い値には、HTML が誤りとする文字（引用符・
 * `<`・`=` など）を認めない（ブラウザは読むが、ここでは読めないとする）。`capture` なら、名前と値
 * （" で囲んだもの・' で囲んだもの・引用符なし）を取り出す。
 *
 * @param {boolean} capture
 */
function attributePattern(capture) {
  const group = capture ? '(' : '(?:';
  return `${group}[^\\t\\n\\f\\r "'<>/=]+)(?:${SPACE}*=${SPACE}*(?:"${group}[^"]*)"|'${group}[^']*)'|${group}[^\\t\\n\\f\\r "'=<>\`]+)))?`;
}

/** タグの名前（ブラウザと同じく、空白・`/`・`>` の前まで）。 */
const TAG_NAME = '[a-zA-Z][^\\t\\n\\f\\r />]*';

/** index.html の、ひとまとまりずつの形（どれも、決まった位置から読む）。 */
const HTML_PARTS = {
  /** タグでない文字。 */
  text: /[^<]+/y,
  /** タグにならない `<`（後ろが英字・`!`・`/`・`?` でない）。 */
  lessThan: /<(?![a-zA-Z!/?])/y,
  /** コメント。`-->` か `--!>` まで。`<!-->` と `<!--->` は、そこで終わる。終わりが無ければ、最後まで。 */
  comment: /<!--(?:>|->|[\s\S]*?(?:--!?>|$))/y,
  doctype: new RegExp(`<!doctype${SPACE}+html${SPACE}*>`, 'iy'),
  /** 開始タグ（名前と、属性の並び）。 */
  startTag: new RegExp(`<(${TAG_NAME})((?:${SPACE}+${attributePattern(false)})*)${SPACE}*/?>`, 'y'),
  /** 終わりのタグ（属性があっても、ブラウザは使わない）。 */
  endTag: new RegExp(`</${TAG_NAME}(?:${SPACE}+${attributePattern(false)})*${SPACE}*/?>`, 'y'),
  /** 開始タグの属性の並びから、属性を 1 つずつ。 */
  attribute: new RegExp(attributePattern(true), 'g'),
  /** 読めないタグの名前を出すのに使う。 */
  tagName: new RegExp(`</?(${TAG_NAME})`, 'y'),
};

/**
 * 英字だけを小文字にする（HTML の名前の比べ方。`K`（ケルビン）などは変えない）。
 *
 * @param {string} text
 */
function asciiLowerCase(text) {
  return text.replaceAll(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

/**
 * `code` が HTML の空白（タブ・改行・FF・CR・空白）の文字コードか。
 *
 * @param {number} code
 */
function isSpace(code) {
  return code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d || code === 0x20;
}

/**
 * 前後の HTML の空白を除く（長さに比例する時間で。正規表現の `[…]+$` は、空白の続く長い値で遅くなる）。
 *
 * @param {string} text
 */
function stripSpaces(text) {
  let start = 0;
  let end = text.length;
  while (start < end && isSpace(text.charCodeAt(start))) {
    start += 1;
  }
  while (end > start && isSpace(text.charCodeAt(end - 1))) {
    end -= 1;
  }
  return text.slice(start, end);
}

/** 見つけた目印に添える説明。 */
const ZEXDOC_NOTE = '（ZEXDOC に関連する目印。GPL v2 の ZEXDOC が入っていないか確かめる）';
const BSP_NOTE = '（SDCC の BSP の目印。bsp/ の中身はサイトに入れない）';
const MCP_NOTE = '（ローカル MCP サーバーの目印。src/mcp/ と MCP の SDK はサイトに入れない）';
const CPM_NOTE = '（CP/M モードの OS。始めに読むファイルには入れず、CP/M モードを選んだときに読む別のファイルに置く）';
const LREXOS_NOTE = '（lrexos モードの部品。始めに読むファイルには入れず、lrexos モードを選んだときに読む別のファイルに置く）';
const HOSTFS_NOTE = '（src/hostfs/ の実装の目印。始めに読むファイルには入れず、lrexos モードを選んだときに読む別のファイルに置く）';
/** 目印を選べないときに添える説明。 */
const SELECTION_NOTE = '（目印の選び方の誤り。scripts/check-dist.mjs の目印の取り方を見直す。docs/architecture.md S4b-3 (c)）';

/**
 * @typedef {{ label: string; bytes: Buffer; where: 'raw' | 'compact' | 'compact-lower' }} ByteMarker
 * `where`: 探す場所。raw はファイルのバイト列そのまま、compact は空白と改行を除いたもの、
 * compact-lower はそれを小文字にしたもの（16 進の大文字と小文字を区別しない）。
 */

/**
 * ファイル 1 つの `start` からの `length` バイトから、探すバイト列を作る。そのままのバイト列、16 進の文字、
 * Base64・Base64URL にしたもの。Base64 は 3 バイトずつ区切るので、区切りの位置が違う 3 通りを作る（どこから
 * 符号化しても、どれかに当たる）。Base64 にするのは、3 の倍数のバイト（44 バイトなら、頭の 42 バイト）。
 * 半端なバイトを符号化した終わりの文字と `=` は、ファイル全体を符号化したものの中の文字と合わないため。
 *
 * @param {string} name
 * @param {Buffer} content
 * @param {number} start
 * @param {number} [length] 目印の長さ（既定は WINDOW_LENGTH）
 * @returns {ByteMarker[]}
 */
function byteMarkers(name, content, start, length = WINDOW_LENGTH) {
  const encodedLength = length - (length % 3);
  if (content.length < start + Math.max(length, encodedLength + 2)) {
    throw new Error(`${name} が短すぎる（${content.length} バイト）`);
  }
  const window = content.subarray(start, start + length);
  /** @type {ByteMarker[]} */
  const markers = [
    { label: `${name} のバイト列`, bytes: window, where: 'raw' },
    { label: `${name} の 16 進の文字`, bytes: Buffer.from(window.toString('hex')), where: 'compact-lower' },
  ];
  for (let shift = 0; shift < 3; shift += 1) {
    const shifted = content.subarray(start + shift, start + shift + encodedLength);
    markers.push({
      label: `${name} の Base64（ずれ ${shift}）`,
      bytes: Buffer.from(shifted.toString('base64')),
      where: 'compact',
    });
    markers.push({
      label: `${name} の Base64URL（ずれ ${shift}）`,
      bytes: Buffer.from(shifted.toString('base64url')),
      where: 'compact',
    });
  }
  return markers;
}

/** @returns {ByteMarker[]} ZEXDOC のファイルすべての、バイト列の目印。 */
function zexdocMarkers() {
  return ZEXDOC_FILES.flatMap(({ name, path, startOf }) => {
    const content = readFileSync(path);
    return byteMarkers(name, content, startOf(content.length));
  });
}

/**
 * BSP のファイル 1 つの、目印の窓の位置。`?raw` で JavaScript の文字列になっても、そのままの文字で残るところ
 * （BSP_PLAIN_RUN）のうち、違う文字が BSP_DISTINCT_CHARACTERS 種類以上ある最初の窓。そういうところが無ければ
 * （長い行の無いファイル。今は `crt0.s`・サンプルの C 2 個・記号の一覧 `.noi` 2 個）、ファイルの終わりの窓（Base64 の
 * ずれの 2 バイトを残す）。終わりは、どれも BSP に固有の行（日本語のコメント、`uart_print(…)` の行、そのプログラム
 * の大域変数と `LOAD examples/hello.ihx` の行）で、ファイルごとに違う。`.noi` の頭は、どの SDCC のプログラムにも
 * ある行（`DEF l__BSEG 0x0` など）で、BSP と関係のないファイルにも当たる（S2c1-12 の 3 回目と 4 回目の再レビュー）。
 * そのときも、別のファイルや Base64 で入ったものは見つかる。文字として入ったものは、BSP_TEXT_MARKERS の語で
 * 見つける（テストが、ファイルごとに確かめる）。
 *
 * @param {Buffer} content
 * @returns {number}
 */
function bspMarkerStart(content) {
  const text = content.toString('latin1');
  for (const run of text.matchAll(BSP_PLAIN_RUN)) {
    for (let start = run.index; start + WINDOW_LENGTH + 2 <= run.index + run[0].length; start += 1) {
      if (new Set(text.slice(start, start + WINDOW_LENGTH)).size >= BSP_DISTINCT_CHARACTERS) {
        return start;
      }
    }
  }
  return Math.max(0, content.length - WINDOW_LENGTH - 2);
}

/** @returns {ByteMarker[]} BSP のファイルすべての、バイト列の目印。 */
function bspMarkers() {
  return BSP_FILES.flatMap(({ name, path }) => {
    const content = readFileSync(path);
    return byteMarkers(name, content, bspMarkerStart(content));
  });
}

/**
 * 始めに読むファイルに入れず、そのモードを選んだときに読む別のファイルに 1 つだけ置く部品
 * （docs/architecture.md S3b-7・S4b-3 (c)）。
 *
 * @typedef {{ what: string; mode: string; note: string; markers: ByteMarker[] }} LazyPart
 * `what` は部品の名前（問題の文の頭）、`mode` は部品を読むモード、`note` は見つけた目印に添える説明。
 */

/**
 * lrexos.ihx の目印の位置（ファイルの頭からのバイトの数）。データが 32 バイトの最初のレコードの、データの部分の頭
 * （頭の入口の表のレコードは 2〜3 バイトと短い）。そのレコードが無いか、データが 64 文字そろっていなければ undefined。
 *
 * @param {string} text ファイルを latin1 で読んだもの（位置がバイトの数と同じになる）
 * @returns {number | undefined}
 */
function lrexosOsMarkerStart(text) {
  let offset = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith(':20')) {
      // `:`・長さ（2 文字）・番地（4 文字）・種類（2 文字）の後ろが、データ（64 文字）。
      return /^:20[0-9A-Fa-f]{6}[0-9A-Fa-f]{64}/.test(line) ? offset + 9 : undefined;
    }
    offset += line.length + 1;
  }
  return undefined;
}

/**
 * rootfs.json の目印の位置（ファイルの頭からのバイトの数）。最初のファイルの content の値の、64 文字目からの 44 文字
 * （Base64）。目印が rootfs.json の中で 1 つだけでなければ、選べない（どの部分かを言えない）。選べなければ、理由。
 *
 * @param {Buffer} content
 * @returns {{ start: number } | { problem: string }}
 */
function initialFsMarkerStart(content) {
  /** @type {unknown} */
  let image;
  try {
    image = JSON.parse(content.toString('utf8'));
  } catch {
    return { problem: 'JSON として読めない' };
  }
  const entries = typeof image === 'object' && image !== null && 'entries' in image ? image.entries : undefined;
  /** @type {unknown} */
  const file = Array.isArray(entries) ? entries.find((entry) => entry?.type === 'file') : undefined;
  const text = typeof file === 'object' && file !== null && 'content' in file ? file.content : undefined;
  const end = INITIAL_FS_MARKER_START + INITIAL_FS_MARKER_LENGTH;
  if (typeof text !== 'string' || text.length < end) {
    return { problem: `最初のファイルの content が無いか、${end} 文字より短い` };
  }
  const marker = text.slice(INITIAL_FS_MARKER_START, end);
  // 位置をバイトの数にするため、latin1 で読む（目印は Base64 の文字だけ）。重なるものも数える。
  const raw = content.toString('latin1');
  let count = 0;
  for (let at = raw.indexOf(marker); at !== -1; at = raw.indexOf(marker, at + 1)) {
    count += 1;
  }
  if (count !== 1) {
    return { problem: `目印「${marker}」が、${LREXOS_INITIAL_FS.name} の中に ${count} 個ある（1 つだけのところを目印にする）` };
  }
  return { start: raw.indexOf(marker) };
}

/**
 * lrexos モードの部品（OS のイメージと初期 FS）の目印。目印を選べなければ、`problems` に理由を入れて、その部品は
 * 確かめない（目印の選び方の誤り）。
 *
 * @param {string[]} problems
 * @returns {LazyPart[]}
 */
function lrexosParts(problems) {
  /** @type {LazyPart[]} */
  const parts = [];
  const mode = 'lrexos モード';
  const osImage = readFileSync(LREXOS_OS_IMAGE.path);
  const osStart = lrexosOsMarkerStart(osImage.toString('latin1'));
  if (osStart === undefined) {
    problems.push(`${LREXOS_OS_IMAGE.name} の目印を選べない: データが 32 バイトのレコードが無いか、データが 64 文字そろっていない${SELECTION_NOTE}`);
  } else {
    parts.push({
      what: `lrexos モードの OS のイメージ（${LREXOS_OS_IMAGE.name}）`,
      mode,
      note: LREXOS_NOTE,
      markers: byteMarkers(LREXOS_OS_IMAGE.name, osImage, osStart),
    });
  }
  const initialFs = readFileSync(LREXOS_INITIAL_FS.path);
  const fsStart = initialFsMarkerStart(initialFs);
  if ('problem' in fsStart) {
    problems.push(`${LREXOS_INITIAL_FS.name} の目印を選べない: ${fsStart.problem}${SELECTION_NOTE}`);
  } else {
    parts.push({
      what: `lrexos モードの初期 FS（${LREXOS_INITIAL_FS.name}）`,
      mode,
      note: LREXOS_NOTE,
      markers: byteMarkers(LREXOS_INITIAL_FS.name, initialFs, fsStart.start, INITIAL_FS_MARKER_LENGTH),
    });
  }
  return parts;
}

/**
 * 部品 1 つの置き場所を確かめる。始めに読むファイルのどれにも無く、ほかのファイルのちょうど 1 つにあること。
 * 始めに読むファイルにだけあるときは、始めのものだけを問題にする（「無い」とは言わない）。
 *
 * @param {LazyPart} part
 * @param {ReadonlyMap<string, string>} found 目印があるファイル（dist からのパス。区切りは `/`）と、見つけた形
 * @param {ReadonlySet<string>} initial 始めに読むファイル
 * @returns {string[]} 問題の一覧
 */
function checkLazyPart({ what, mode, note }, found, initial) {
  if (found.size === 0) {
    // 画面は、そのモードを選んだときに部品を読む。どこにも無ければ、そのモードが動かない。
    return [`${what}が、どのファイルにも無い（${mode}を選んだときに読む別のファイルに、1 つだけ置く）`];
  }
  const problems = [...found].filter(([name]) => initial.has(name)).map(([name, label]) => `${name}: ${label}がある${note}`);
  const later = [...found.keys()].filter((name) => !initial.has(name)).sort();
  if (later.length > 1) {
    problems.push(`${what}が、${later.length} 個のファイルにある（1 つだけに置く）: ${later.join('、')}`);
  }
  return problems;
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

/** 中身を文字として読む要素の、終わりのタグ（名前ごと）。 */
const END_OF_CONTENT = new Map(
  TEXT_CONTENT_ELEMENTS.map((name) => [name, new RegExp(`</${name}(?=[\\t\\n\\f\\r />])`, 'gi')]),
);

/**
 * index.html を、頭から終わりまで読む。開始タグを、要素の名前と属性（名前は小文字）にして並べる。
 * どの部分も、文字・タグにならない `<`・コメント・`<!doctype html>`・開始タグ・終わりのタグのどれかとして読む
 * （読み飛ばすところは無い）。区切りはブラウザに合わせる。title・textarea・script・style の中身は文字として、
 * 終わりのタグの前まで飛ばす（終わりのタグが無ければ、最後まで。script なら問題にする。ブラウザは、終わりの
 * タグが無いまま終わった script を動かさない）。
 *
 * 読めない部分や、ブラウザと読み方が違いうるもの（script の中の `<!--`、FOREIGN_CONTENT_ELEMENTS）があれば、
 * `problems` に入れて、そこから後ろは読まない（ブラウザがどう読むかを決められない）。NUL があれば、何も読まない
 * （ブラウザは、属性の値などの NUL を別の文字に置き換えて読む）。
 *
 * @param {string} html
 * @returns {{ tags: { name: string; attributes: Map<string, string> }[]; problems: string[] }}
 */
function readHtml(html) {
  /** @type {{ name: string; attributes: Map<string, string> }[]} */
  const tags = [];
  /** @type {string[]} */
  const problems = [];
  if (html.includes('\0')) {
    return { tags, problems: ['index.html: NUL 文字がある（ブラウザは、別の文字に置き換えて読むことがある。確かめていない）'] };
  }
  const stopped = '。ここから後ろは確かめていない';
  let position = 0;
  /** @param {RegExp} pattern */
  const at = (pattern) => {
    pattern.lastIndex = position;
    return pattern.exec(html);
  };
  while (position < html.length) {
    const other = at(HTML_PARTS.text) ?? at(HTML_PARTS.lessThan) ?? at(HTML_PARTS.comment) ?? at(HTML_PARTS.doctype) ?? at(HTML_PARTS.endTag);
    if (other !== null) {
      position += other[0].length;
      continue;
    }
    const tag = at(HTML_PARTS.startTag);
    if (tag === null) {
      const name = at(HTML_PARTS.tagName)?.[1];
      const what =
        name === undefined
          ? `${position + 1} 文字目の ${JSON.stringify(html.slice(position, position + 16))}`
          : html.startsWith('</', position)
            ? `</${asciiLowerCase(name)}> の終わりのタグ`
            : `<${asciiLowerCase(name)}> の開始タグ`;
      problems.push(`index.html: ${what}を読めない（属性の前の空白・引用符など。ブラウザは読むかもしれない${stopped}）`);
      break;
    }
    position += tag[0].length;
    const name = asciiLowerCase(tag[1] ?? '');
    /** @type {Map<string, string>} */
    const attributes = new Map();
    for (const attribute of (tag[2] ?? '').matchAll(HTML_PARTS.attribute)) {
      const key = asciiLowerCase(attribute[1] ?? '');
      // 同じ名前が 2 度あれば、最初のものを使う（HTML の決まりと同じ）。
      if (!attributes.has(key)) {
        attributes.set(key, attribute[2] ?? attribute[3] ?? attribute[4] ?? '');
      }
    }
    tags.push({ name, attributes });
    const foreign = FOREIGN_CONTENT_ELEMENTS.get(name);
    if (foreign !== undefined) {
      problems.push(`index.html: <${name}> がある（${foreign}${stopped}）`);
      break;
    }
    const end = END_OF_CONTENT.get(name);
    if (end !== undefined) {
      end.lastIndex = position;
      const found = end.exec(html);
      if (found === null && name === 'script') {
        problems.push(`index.html: <script> の終わりのタグが無い（ブラウザは、このスクリプトを動かさない${stopped}）`);
        break;
      }
      const contentEnd = found === null ? html.length : found.index;
      // `<!--` があると、ブラウザは、中身の終わりを別のところで見ることがある（`<script>` を重ねたとき）。
      if (name === 'script' && html.slice(position, contentEnd).includes('<!--')) {
        problems.push(`index.html: <script> の中に <!-- がある（ブラウザが中身の終わりを別のところで見ることがある${stopped}）`);
        break;
      }
      position = contentEnd;
    }
  }
  return { tags, problems };
}

/**
 * index.html が読むファイル（URL）と、それがモジュールのスクリプトか。ブラウザと読み方が違いうるものは
 * `problems` に入れる。
 *
 * @param {string} html
 * @returns {{ references: { url: string; module: boolean }[]; problems: string[] }}
 */
function resourceReferences(html) {
  /** @type {{ url: string; module: boolean }[]} */
  const references = [];
  const { tags, problems } = readHtml(html);
  for (const { name, attributes } of tags) {
    const reason = FORBIDDEN_ELEMENTS.get(name);
    if (reason !== undefined) {
      problems.push(`index.html: <${name}> がある（${reason}）`);
    }
    if ((name === 'script' || name === 'link') && [...attributes.values()].some((value) => value.includes('&'))) {
      problems.push(`index.html: <${name}> の属性に文字参照（&）がある（確かめとブラウザで、読み方が違わないように）`);
    }
    // URL は、そのまま `new URL` に渡す（前後の制御文字と空白だけを、ブラウザと同じに除く）。
    const src = attributes.get('src');
    if (name === 'script' && src !== undefined) {
      references.push({ url: src, module: asciiLowerCase(stripSpaces(attributes.get('type') ?? '')) === 'module' });
    }
    const href = attributes.get('href');
    const rels = asciiLowerCase(attributes.get('rel') ?? '').split(/[\t\n\f\r ]+/);
    if (name === 'link' && href !== undefined && rels.some((rel) => RESOURCE_RELS.includes(rel))) {
      references.push({ url: href, module: false });
    }
  }
  return { references, problems };
}

/**
 * index.html が読むファイルを確かめる。
 *
 * @param {string} dir
 * @param {string} base
 * @param {ReadonlySet<string>} names dist の中の普通のファイル（dist からのパス。区切りは `/`）
 * @returns {string[]} 問題の一覧
 */
function checkIndexReferences(dir, base, names) {
  const { references, problems } = resourceReferences(readFileSync(join(dir, 'index.html'), 'utf8'));
  if (references.length === 0) {
    return [...problems, 'index.html: 読むファイル（script の src・link の href）が 1 つも無い'];
  }
  if (!references.some((reference) => reference.module)) {
    problems.push('index.html: 最初に読むモジュールのスクリプト（<script type="module" src>）が無い');
  }
  for (const { url } of references) {
    const problem = checkReference(names, base, url);
    if (problem !== undefined) {
      problems.push(`index.html: ${url} ${problem}`);
    }
  }
  return problems;
}

/**
 * 公開する場所の URL の、仮の起点（パスを整えるためだけに使う）。違う 2 つで読み、どちらでも仮の起点のまま
 * のものだけを、dist の中を指すとみなす（仮の起点そのものを書いた URL も、ほかのサイトとして断る）。
 */
const PAGE_ORIGINS = ['https://a.pages.invalid', 'https://b.pages.invalid'];

/**
 * 読むファイル 1 つを確かめる。問題が無ければ undefined。
 *
 * @param {ReadonlySet<string>} names dist の中の普通のファイル（dist からのパス。区切りは `/`）
 * @param {string} base
 * @param {string} url
 * @returns {string | undefined}
 */
function checkReference(names, base, url) {
  const resolved = resolveReference(names, base, url);
  return 'problem' in resolved ? resolved.problem : undefined;
}

/**
 * 読むファイル 1 つの、dist の中の名前（dist からのパス。区切りは `/`）。指していなければ、その理由。
 *
 * @param {ReadonlySet<string>} names dist の中の普通のファイル（dist からのパス。区切りは `/`）
 * @param {string} base
 * @param {string} url
 * @returns {{ name: string } | { problem: string }}
 */
function resolveReference(names, base, url) {
  /** @type {URL[]} */
  let parsed;
  try {
    // ブラウザと同じに読む。`..` などは整え（`%2e%2e` も）、`https:`・`//`・`data:` などは、仮の起点と
    // 違う起点になる。
    parsed = PAGE_ORIGINS.map((origin) => new URL(url, `${origin}${base}`));
  } catch {
    return { problem: 'を、URL として読めない' };
  }
  if (parsed.some((each, index) => each.origin !== PAGE_ORIGINS[index])) {
    return { problem: 'は、ほかのサイトなどにある（dist の中のファイルだけを読む）' };
  }
  const { pathname } = /** @type {URL} */ (parsed[0]);
  if (!pathname.startsWith(base)) {
    return { problem: `が、公開する場所 ${base} の下にない` };
  }
  /** @type {string[]} */
  let segments;
  try {
    segments = pathname.slice(base.length).split('/').map(decodeURIComponent);
  } catch {
    return { problem: 'のパスを読めない（% の後ろが壊れている）' };
  }
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..' || /[/\\]/.test(segment))) {
    return { problem: 'が、ファイルを指していない（フォルダー、空の区切り、. や .. がある）' };
  }
  // dist の中の普通のファイルの名前と、そのまま比べる（大文字と小文字を区別しないファイルシステムでも、
  // 公開する先と同じに。dist の外は、名前の一覧に無い）。
  const name = segments.join('/');
  if (!names.has(name)) {
    return { problem: 'が dist の中に無い（普通のファイルとして。名前は大文字と小文字まで同じに）' };
  }
  return { name };
}

/**
 * 始めに読むファイル（dist からのパス。区切りは `/`）: index.html が読むファイル（先読みも）と、そこから普通の
 * import でたどれる JavaScript（STATIC_IMPORT）。dist の中に無い行き先は数えない（index.html のものは、
 * checkIndexReferences が問題にする）。
 *
 * @param {string} dir
 * @param {string} base
 * @param {ReadonlySet<string>} names dist の中の普通のファイル（dist からのパス。区切りは `/`）
 * @returns {Set<string>}
 */
function initialFiles(dir, base, names) {
  /** @type {Set<string>} */
  const found = new Set();
  /** @type {string[]} */
  const queue = [];
  /** @param {string} name */
  const add = (name) => {
    if (names.has(name) && !found.has(name)) {
      found.add(name);
      queue.push(name);
    }
  };
  const { references } = resourceReferences(readFileSync(join(dir, 'index.html'), 'utf8'));
  for (const { url } of references) {
    const resolved = resolveReference(names, base, url);
    if ('name' in resolved) {
      add(resolved.name);
    }
  }
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    if (!/\.m?js$/.test(name)) {
      continue;
    }
    const text = readFileSync(join(dir, ...name.split('/')), 'latin1');
    for (const match of text.matchAll(STATIC_IMPORT)) {
      // 行き先の後ろの `?…`・`#…` は、ファイルの名前でない。
      const specifier = (match[2] ?? '').replace(/[?#].*$/, '');
      // `join` が、`./`・`../` を整える（dist の外へ出るものは、名前の一覧に無い）。
      add(posix.join(posix.dirname(name), specifier));
    }
  }
  return found;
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
  // 版の後ろの空白（CRLF の CR も）は除いて、空でないかを見る。
  const lines = text.split('\n');
  return REQUIRED_LICENSES.filter(
    (name) => !lines.some((line) => line.startsWith(`## ${name} - `) && line.slice(`## ${name} - `.length).trim() !== ''),
  ).map((name) => `third-party-licenses.md に ${name} の見出し（## ${name} - 版。版も書く）が無い`);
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
  const markers = [
    ...zexdocMarkers().map((marker) => ({ ...marker, note: ZEXDOC_NOTE })),
    ...bspMarkers().map((marker) => ({ ...marker, note: BSP_NOTE })),
  ];
  const textMarkers = [
    ...TEXT_MARKERS.map((marker) => ({ marker, note: ZEXDOC_NOTE, found: textFinder(marker, false) })),
    ...BSP_TEXT_MARKERS.map(({ marker, word }) => ({ marker, note: BSP_NOTE, found: textFinder(marker, word) })),
    ...MCP_TEXT_MARKERS.map((marker) => ({ marker, note: MCP_NOTE, found: textFinder(marker, false) })),
  ];
  /** @type {string[]} */
  const others = [];
  const files = listFiles(dir, others);
  // 区切りだけを `/` にする（POSIX では、`\\` は名前の一部）。
  const names = new Set(files.map((file) => relative(dir, file).split(sep).join('/')));
  /** @type {string[]} */
  const problems = others.map((path) => `${relative(dir, path)}: 普通のファイルでない（シンボリックリンクなど。dist には置かない）`);

  for (const name of REQUIRED_FILES) {
    if (!isRegularFile(join(dir, name))) {
      problems.push(`${name} が無い（普通のファイルとして）`);
    }
  }

  /** 後から読む部品（CP/M モードの OS と、lrexos モードの部品）。 @type {LazyPart[]} */
  const lazyParts = [
    {
      what: `CP/M モードの OS（${CPM_OS_IMAGE.name}）`,
      mode: 'CP/M モード',
      note: CPM_NOTE,
      markers: byteMarkers(CPM_OS_IMAGE.name, readFileSync(CPM_OS_IMAGE.path), 0),
    },
    ...lrexosParts(problems),
  ];
  /** 部品ごとの、目印があるファイル（dist からのパス。区切りは `/`）と、見つけた形。 */
  const lazyFiles = lazyParts.map(() => /** @type {Map<string, string>} */ (new Map()));
  /** src/hostfs/ の実装の目印があるファイル（dist からのパス。区切りは `/`）。 @type {Set<string>} */
  const hostFsFiles = new Set();
  const hostFsMarker = HOSTFS_MARKER.toLowerCase();

  for (const file of files) {
    const name = relative(dir, file);
    const bytes = readFileSync(file);
    // バイト列をそのまま 1 文字ずつにして比べる（文字コードによらず、ASCII の目印は見つかる）。
    const latin1 = bytes.toString('latin1');
    const text = latin1.toLowerCase();
    // 空白と改行を除いたもの（折り返した Base64 や 16 進の文字を見つける）。
    const compact = Buffer.from(latin1.replace(/\s+/g, ''), 'latin1');
    const compactLower = Buffer.from(text.replace(/\s+/g, ''), 'latin1');
    /** @param {ByteMarker['where']} where */
    const haystackOf = (where) => (where === 'raw' ? bytes : where === 'compact' ? compact : compactLower);
    for (const { marker, note, found } of textMarkers) {
      if (found(name.toLowerCase()) || found(text)) {
        problems.push(`${name}: 「${marker}」がある${note}`);
      }
    }
    for (const { label, bytes: marker, where, note } of markers) {
      if (haystackOf(where).includes(marker)) {
        problems.push(`${name}: ${label}がある${note}`);
      }
    }
    lazyParts.forEach((part, index) => {
      const partFound = part.markers.find(({ bytes: marker, where }) => haystackOf(where).includes(marker));
      if (partFound !== undefined) {
        lazyFiles[index]?.set(name.split(sep).join('/'), partFound.label);
      }
    });
    if (text.includes(hostFsMarker)) {
      hostFsFiles.add(name.split(sep).join('/'));
    }
  }

  const initial = isRegularFile(join(dir, 'index.html')) ? initialFiles(dir, base, names) : new Set();
  lazyParts.forEach((part, index) => {
    problems.push(...checkLazyPart(part, lazyFiles[index] ?? new Map(), initial));
  });
  // src/hostfs/ の実装は、後から読むファイル（lrexos モードの部品と一緒）にあってよい。始めに読むものだけを見る。
  for (const name of [...hostFsFiles].filter((each) => initial.has(each)).sort()) {
    problems.push(`${name}: 「${HOSTFS_MARKER}」がある${HOSTFS_NOTE}`);
  }

  if (isRegularFile(join(dir, 'third-party-licenses.md'))) {
    problems.push(...checkLicenses(join(dir, 'third-party-licenses.md')));
  }
  // LrexOS の著作権の表示は、原文のまま（バイトで同じ）置く（4B1-M09）。
  if (isRegularFile(join(dir, LREXOS_LICENSE.name)) && !readFileSync(join(dir, LREXOS_LICENSE.name)).equals(readFileSync(LREXOS_LICENSE.path))) {
    problems.push(`${LREXOS_LICENSE.name} が、os/lrexos/LICENSE とバイトで同じでない（LrexOS の著作権の表示。原文のまま置く）`);
  }
  if (isRegularFile(join(dir, 'index.html'))) {
    problems.push(...checkIndexReferences(dir, base, names));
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
