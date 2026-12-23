import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, parseAst } from 'vite';
import type { Plugin } from 'vite';

/** パスの区切り（Windows の `\` にも合わせる）。 */
const SEP = String.raw`[\\/]`;

/** `node_modules` の下の、名前が `names` のどれかであるパッケージに当たる正規表現。 */
function packages(...names: string[]): RegExp {
  return new RegExp(`${SEP}node_modules${SEP}(?:${names.join('|')})${SEP}`);
}

/** このプロジェクトの根のフォルダー（vite.config.ts のある場所）。 */
const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));

/**
 * `path` の本当のパス（シンボリックリンクをたどり、名前の大文字と小文字も、ファイルシステムにあるものに
 * そろえる。Windows のドライブ文字も）。無いパス・読めないパスなら undefined。
 */
function realPathOf(path: string): string | undefined {
  try {
    return realpathSync.native(path);
  } catch {
    return undefined;
  }
}

/**
 * `path` の本当のパス。無いパスなら、いちばん近くにある上のフォルダーの本当のパス（Vite は、無いパスに拡張子や
 * index を足して読むことがある。そのときも、どのフォルダーの下かで分かる。足した先がシンボリックリンクだと、
 * ここでは分からない。そのときは、できあがったものの中身で見る（forbidTestFiles の generateBundle））。
 */
function realPathOrParent(path: string): string | undefined {
  let current = path;
  for (;;) {
    const real = realPathOf(current);
    if (real !== undefined) {
      return real;
    }
    const parent = dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

/**
 * `dir` の下の普通のファイル（フォルダーの中も）。シンボリックリンクはたどらない。読めないフォルダーがあれば
 * 投げる（黙って飛ばすと、その中身を比べない）。
 */
function regularFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? regularFiles(path) : entry.isFile() ? [path] : [];
  });
}

/** バイト列の SHA-256（16 進）。 */
function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * できあがったもの（JS・CSS・HTML など）の中の、Base64 の `data:` URL の中身（CSS の `url(data:…)` も）。
 * Vite が埋め込むときの形（小文字の `data:` と `;base64,`、Base64 の文字だけ）を見る。手で書いた別の形（大文字、
 * `%`、空白、エスケープ）は探さない（docs/architecture.md S1-16 (a)）。MIME と引数には `:` が無いので、`:` の
 * 前までで探す（`data:` が続く文字でも、長さに比例する手間で済む）。
 */
const BASE64_DATA_URL = /data:[^,"'`\s():]*;base64,([A-Za-z0-9+/]+={0,2})/g;

/**
 * 構文を読めなかったときに使う、`new URL('…', import.meta.url)` の形（Vite の vite:asset-import-meta-url と
 * 同じ正規表現。1 つ目のかっこは、引用符も含めた書いたままの文字）。コメントや文字の中にあっても当たる
 * （止める側にずれる）。
 */
const NEW_URL_PATTERN = /\bnew\s+URL\s*\(\s*('[^']+'|"[^"]+"|`[^`]+`)\s*,\s*import\.meta\.url\s*(?:,\s*)?\)/g;

/** 構文の要素（ESTree）。 */
interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

function isAstNode(value: unknown): value is AstNode {
  return typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';
}

/**
 * `value` が、決まった文字（文字列か、`${}` の無いテンプレート文字列）なら、その値。
 * 構文は JavaScript にした後のもの（`as` などは無い）。Vite の parseAst は、括弧の要素を作らない。
 * `import.meta["url"]` を見るのに使う。
 */
function stringValue(value: unknown): string | undefined {
  if (!isAstNode(value)) {
    return undefined;
  }
  if (value.type === 'Literal') {
    return typeof value.value === 'string' ? value.value : undefined;
  }
  if (value.type === 'TemplateLiteral' && Array.isArray(value.expressions) && value.expressions.length === 0) {
    const [quasi] = Array.isArray(value.quasis) ? (value.quasis as unknown[]) : [];
    const cooked = isAstNode(quasi) ? (quasi.value as { cooked?: unknown } | undefined)?.cooked : undefined;
    return typeof cooked === 'string' ? cooked : undefined;
  }
  return undefined;
}

/** `value` が `import.meta.url` か。 */
function isImportMetaUrl(value: unknown): boolean {
  if (!isAstNode(value) || value.type !== 'MemberExpression') {
    return false;
  }
  const { object } = value;
  const isImportMeta =
    isAstNode(object) &&
    object.type === 'MetaProperty' &&
    (object.meta as { name?: unknown } | undefined)?.name === 'import' &&
    (object.property as { name?: unknown } | undefined)?.name === 'meta';
  const property = value.property as { name?: unknown } | undefined;
  return isImportMeta && (value.computed === true ? stringValue(value.property) : property?.name) === 'url';
}

/** `new URL(…, import.meta.url)` の 1 つ目の引数（書いたままの文字）と、Worker に渡すものか。 */
interface NewUrl {
  readonly raw: string;
  /** `new Worker(…)`・`new SharedWorker(…)` の 1 つ目の引数か（Vite は、別の手順で読む）。 */
  readonly worker: boolean;
}

/**
 * プログラムの中の `new URL(<文字列かテンプレート文字列>, import.meta.url)` の 1 つ目の引数を、書いたままの
 * 文字（引用符も含む。Vite も、書いたままの文字を読む）で、すべて返す。`code` は、構文を読んだ元のコード。
 * コメントと文字の中は、構文ではないので当たらない。
 */
function newUrlArguments(program: unknown, code: string): NewUrl[] {
  const found: NewUrl[] = [];
  // Worker の 1 つ目の引数の要素。親の要素を、子より先に見る（下の順）ので、子を見るときには入っている。
  const workerUrls = new Set<unknown>();
  const stack: unknown[] = [program];
  while (stack.length > 0) {
    const value = stack.pop();
    if (Array.isArray(value)) {
      for (const each of value) {
        stack.push(each);
      }
      continue;
    }
    if (typeof value !== 'object' || value === null) {
      continue;
    }
    if (isAstNode(value) && value.type === 'NewExpression') {
      const { callee } = value;
      const args = Array.isArray(value.arguments) ? (value.arguments as unknown[]) : [];
      if (isAstNode(callee) && callee.type === 'Identifier' && (callee.name === 'Worker' || callee.name === 'SharedWorker')) {
        workerUrls.add(args[0]);
      }
      const [url] = args;
      const isText =
        isAstNode(url) && ((url.type === 'Literal' && typeof url.value === 'string') || url.type === 'TemplateLiteral');
      if (isAstNode(callee) && callee.type === 'Identifier' && callee.name === 'URL' && isText && isImportMetaUrl(args[1])) {
        // 位置は、JavaScript の文字の数え方（parseAst が UTF-16 に直している）。
        found.push({ raw: code.slice(Number(url.start), Number(url.end)), worker: workerUrls.has(value) });
      }
    }
    for (const child of Object.values(value)) {
      stack.push(child);
    }
  }
  return found;
}

/** Vite の getQueryDelimiterIndex と同じ。`{}` の外の、最初の `?` の位置（無ければ -1）。 */
function queryDelimiterIndex(raw: string): number {
  let depth = 0;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
    } else if (char === '?' && depth === 0) {
      return index;
    }
  }
  return -1;
}

/** テンプレート文字列（書いたままの文字）が `${}` を含むか。読めなければ false（決まったパスとして確かめる側）。 */
function hasExpressions(template: string): boolean {
  try {
    const [statement] = parseAst(template).body;
    const expression = statement?.type === 'ExpressionStatement' ? (statement.expression as unknown) : undefined;
    return isAstNode(expression) && Array.isArray(expression.expressions) && expression.expressions.length > 0;
  } catch {
    return false;
  }
}

/**
 * Vite（vite:asset-import-meta-url）が、`new URL` の 1 つ目の引数（書いたままの文字）を、どの URL として読むか。
 * `?` より前に `${}` があるテンプレート文字列は、Vite が `import.meta.glob` の読み込みに直す（load で止まる）
 * ので undefined。`?` より後ろにだけ `${}` があれば、パスは決まっている（`${…}` も、そのまま URL の文字になる）。
 */
function assetUrlOf(raw: string): string | undefined {
  if (raw.startsWith('`') && raw.includes('${')) {
    const query = queryDelimiterIndex(raw);
    if (hasExpressions(query === -1 ? raw : `${raw.slice(0, query)}\``)) {
      return undefined;
    }
  }
  return raw.slice(1, -1);
}

/** Vite が、アセットとして読まない URL（`data:`）。 */
const DATA_URL = /^\s*data:/i;

/**
 * テストだけで使うもの（tests/ の下）を、ビルドに入れない（docs/architecture.md S1-6 (c)）。
 * tests/fixtures/zexdoc/ には、GPL v2 の ZEXDOC がある。dist/ の確かめ（scripts/check-dist.mjs）の前に、
 * 入る道を塞ぐ。見つけたら、ビルドを止める。プラグインは 2 つ:
 *
 * 1. z80-lens:forbid-test-files（load は、ほかより先に走る。generateBundle は、ほかの後）
 *    - load: モジュールとして読み込む（`?raw`・`?url`・`?inline` などを付けたものも）
 *    - config の build.assetsInlineLimit: 埋め込むかを決めるときに、tests/ の下のファイルなら止める
 *      （CSS の `url()` など。`new URL` で埋め込むものは、Vite がこの例外を握りつぶすので、2. で止める）
 *    - generateBundle: できあがったものの元のファイル（チャンクのモジュールと、アセットの元のファイル）と、
 *      できあがったもの（JS・CSS・HTML など）の中の Base64 の `data:` URL の中身が、tests/ の下のファイルと同じもの。
 *      埋め込んだもの（`?inline` など）は元のファイルの名前が残らないので、中身で見る（Vite がどの手順で
 *      読むファイルを決めても。拡張子・index を足した先のシンボリックリンク、package.json、CSS の `url()`）。
 *      ほかの generateBundle の後で見る（Vite は、index.html と、CSS を 1 つにまとめるときの CSS を、そこで足す）
 * 2. z80-lens:forbid-test-urls（普通の順。Vite が TypeScript などを JavaScript にした後で、`new URL` の
 *    アセットを扱う前）
 *    - transform: `new URL('…', import.meta.url)` で tests/ の下を指す（Worker も）。Vite はこのファイルを
 *      load を通さずに読み、`?inline` や小さいファイルは JS に埋め込む（元のファイルの名前が残らない）ので、
 *      書いてあるところで止める。Vite と同じく、JavaScript にした後のコードを、書いたままの文字で見る
 *      （`as string`・括弧・コメント・`\x73` のような書き方は、そこで消えている）。読む場所も Vite と同じ手順で
 *      決める（Worker は、Worker の手順で）。`./`・`../` で始まらない書き方は、同じに決められないので止める
 *      （使わない）。構文を読んで探すので、コメントと文字の中は当たらない
 *
 * tests/ の下かは、本当のパスで比べる（大文字と小文字・シンボリックリンク・Windows のドライブ文字の書き方に
 * よらない。無いパスは、いちばん近くにある上のフォルダーの本当のパスで）。本当のパスが無いもの（仮のモジュール
 * など）は、根からのパスの文字で比べる。
 * Worker は別にビルドするので、`worker.plugins` にも入れる。テスト（vitest.config.ts）は、この設定を使わない。
 */
export function forbidTestFiles(root: string = ROOT_DIR): Plugin[] {
  const toSlash = (path: string): string => path.replaceAll('\\', '/');
  // 根の、書いたままのパスと本当のパス（シンボリックリンクを通る場所でも。Vite は本当のパスで読む）。
  const rootPrefixes = [...new Set([root, realPathOf(root) ?? root].map((path) => `${toSlash(path).replace(/\/$/, '')}/`))];
  // tests/ の本当のパス（無ければ undefined。そのときは、文字で比べるだけ）。
  const testsDir = realPathOf(join(root, 'tests'));
  const testsReal = testsDir === undefined ? undefined : toSlash(testsDir).replace(/\/$/, '');
  /**
   * `id` が tests/ の下か（根からのパスと、根を起点にした相対のパスのどちらでも。`?raw` などは除いて見る）。
   * 無いパスは、いちばん近くにある上のフォルダーの本当のパスで見る。
   */
  const isTestFile = (id: string): boolean => {
    const file = id.replace(/[?#][\s\S]*$/, '');
    const real = testsReal === undefined || file === '' ? undefined : realPathOrParent(resolve(root, file));
    if (real !== undefined && testsReal !== undefined) {
      const realPath = toSlash(real);
      if (realPath === testsReal || realPath.startsWith(`${testsReal}/`)) {
        return true;
      }
    }
    // 本当のパスが無いもの（仮のモジュールなど）と、書いたままのパス。
    const path = toSlash(id);
    const prefix = rootPrefixes.find((each) => path.startsWith(each));
    return (prefix === undefined ? path : path.slice(prefix.length)).startsWith('tests/');
  };
  const message = (found: string): string => `tests/ の下のファイルは、ビルドに入れない: ${found}`;
  interface TestContents {
    readonly sizes: Set<number>;
    readonly names: Map<string, string>;
  }
  /**
   * tests/ の下の普通のファイル（空でないもの）の、中身の SHA-256 と名前、大きさの一覧（大きさの違う中身は、
   * 比べずに済む）。できあがったものに Base64 の `data:` URL があるときだけ、ビルドごとに読む。読めないフォルダー・
   * ファイルがあれば投げる。
   */
  const testContents = (): TestContents => {
    const sizes = new Set<number>();
    const names = new Map<string, string>();
    for (const file of testsDir === undefined ? [] : regularFiles(testsDir)) {
      const bytes = readFileSync(file);
      if (bytes.length > 0) {
        sizes.add(bytes.length);
        names.set(sha256(bytes), `tests/${toSlash(relative(testsDir ?? '', file))}`);
      }
    }
    return { sizes, names };
  };
  /**
   * `importer` の中の `new URL('…', import.meta.url)` のうち、止めるものの 1 つ目について、止める理由。
   *
   * Vite と同じ手順で、読むファイルを決める。`.` で始まるものは、Vite と同じく、読み込み元の id（`?` から
   * 後ろも含む）のフォルダーから `path.resolve` し、`\` を `/` に替えたもの（Windows でなくても）。Worker
   * （vite:worker-import-meta-url）は、先に URL の `?`・`#` から後ろを外す（`${}` のあるものは、Vite が誤りにする）。
   * それ以外の書き方（`/`・`/@fs/`・ファイルシステムの絶対パス・`tests/…`・`https:` など）は、Vite が別名・
   * public・node_modules まで使って読む場所を決めるので、ここでは同じに決められない。使わないことにして、
   * 止める（`data:` は、Vite がアセットとして読まないので、そのまま）。
   */
  const findProblem = (code: string, importer: string): string | undefined => {
    let newUrls: NewUrl[];
    try {
      newUrls = newUrlArguments(parseAst(code), code);
    } catch {
      // 構文を読めなければ、Vite と同じ正規表現で探す（コメントの中も当たる。Worker も、ほかのアセットの手順で
      // 見る。止める側）。
      newUrls = [...code.matchAll(NEW_URL_PATTERN)].map((match) => ({ raw: match[1] ?? '', worker: false }));
    }
    for (const { raw, worker } of newUrls) {
      // Worker の `${}` のあるテンプレート文字列は、Vite がビルドを誤りにする（ここでは見ない）。
      if (worker && raw.startsWith('`') && raw.includes('${')) {
        continue;
      }
      const url = assetUrlOf(raw);
      // 空の URL は、Vite の正規表現に当たらない（アセットにしない）。
      if (url === undefined || url === '' || DATA_URL.test(url)) {
        continue;
      }
      const shown = `new URL(${JSON.stringify(url)}, import.meta.url)`;
      if (!url.startsWith('.')) {
        return `new URL の 1 つ目の引数は、./ か ../ で始める（ほかの書き方は、Vite が読む場所を確かめられないので使わない）: ${shown}`;
      }
      // Worker は、Vite の splitFileAndPostfix と同じ形で外す（`.` は改行に当たらない）。
      const path = worker ? url.replace(/[?#].*$/, '') : url;
      if (isTestFile(toSlash(resolve(dirname(importer), path)))) {
        return message(shown);
      }
    }
    return undefined;
  };
  const files: Plugin = {
    name: 'z80-lens:forbid-test-files',
    enforce: 'pre',
    config() {
      return {
        build: {
          assetsInlineLimit: (file: string): undefined => {
            if (isTestFile(file)) {
              throw new Error(message(file));
            }
            // 決めない（Vite の既定の大きさで決める）。
            return undefined;
          },
        },
      };
    },
    load(id) {
      if (isTestFile(id)) {
        this.error(message(id));
      }
      return null;
    },
    generateBundle: {
      // できあがったものが揃ってから見る（Vite は、index.html と、CSS を 1 つにまとめるときの CSS を、普通の順の
      // generateBundle で足す。enforce: 'pre' のままだと、その前に走る）。
      order: 'post',
      handler(_options, bundle) {
        for (const output of Object.values(bundle)) {
          const sources = output.type === 'asset' ? output.originalFileNames : output.moduleIds;
          const found = sources.find(isTestFile);
          if (found !== undefined) {
            this.error(`${message(found)}（${output.fileName}）`);
          }
        }
        let contents: TestContents | undefined;
        for (const output of Object.values(bundle)) {
          const text = output.type === 'chunk' ? output.code : typeof output.source === 'string' ? output.source : '';
          for (const match of text.matchAll(BASE64_DATA_URL)) {
            const bytes = Buffer.from(match[1] ?? '', 'base64');
            if (contents === undefined) {
              try {
                contents = testContents();
              } catch (error) {
                // 比べられないまま通さない。
                this.error(`tests/ の下を読めないので、中身を比べられない: ${error instanceof Error ? error.message : String(error)}`);
              }
            }
            const name = contents.sizes.has(bytes.length) ? contents.names.get(sha256(bytes)) : undefined;
            if (name !== undefined) {
              this.error(`${message(`${name} の中身（data: URL）`)}（${output.fileName}）`);
            }
          }
        }
      },
    },
  };
  const urls: Plugin = {
    name: 'z80-lens:forbid-test-urls',
    transform(code, id) {
      // 仮のモジュール（\0 で始まる）も、Vite と同じに、その id の場所から行き先を見る。
      if (!code.includes('import.meta')) {
        return null;
      }
      const problem = findProblem(code, id);
      if (problem !== undefined) {
        this.error(`${problem}（${id}）`);
      }
      return null;
    },
  };
  return [files, urls];
}

/** LrexOS の著作権の表示のファイルの名前（dist/ の中。docs/architecture.md S4b-3 (c)。4B1-M09）。 */
export const LREXOS_LICENSE_FILE = 'lrexos-LICENSE.txt';

/**
 * LrexOS の `LICENSE` の原文（os/lrexos/LICENSE）を、ビルドのときに dist/lrexos-LICENSE.txt として出す
 * （docs/architecture.md S4b-3 (c)。4B1-M09）。サイトは LrexOS の OS とアプリを配るので、MIT の表示を届ける。
 * ライブラリの third-party-licenses.md（build.license。npm の部品だけを並べる）とは、別のファイル。
 * 読んだバイト列を、そのまま出す（scripts/check-dist.mjs が、原文とバイトで比べる）。読めなければ、ビルドを止める。
 * MCP の組み立て（vite.mcp.config.ts）は、この部品を使わない（forbidTestFiles だけを読む）。
 */
export function lrexosLicense(path: string = join(ROOT_DIR, 'os', 'lrexos', 'LICENSE')): Plugin {
  return {
    name: 'z80-lens:lrexos-license',
    apply: 'build',
    generateBundle() {
      let source: Uint8Array;
      try {
        source = readFileSync(path);
      } catch (error) {
        this.error(`LrexOS の LICENSE を読めない（${LREXOS_LICENSE_FILE} を出せない）: ${error instanceof Error ? error.message : String(error)}`);
      }
      this.emitFile({ type: 'asset', fileName: LREXOS_LICENSE_FILE, source });
    },
  };
}

export default defineConfig({
  plugins: [...forbidTestFiles(), react(), tailwindcss(), lrexosLicense()],
  // Worker は別にビルドする（上の plugins は効かない）。tests/ の下を読み込む Worker も止める。
  worker: { plugins: () => forbidTestFiles() },
  // 公開する場所のパス（docs/architecture.md S1-6 (a)）。手元の dev・preview は `/`、
  // GitHub Pages へのビルドだけ `VITE_BASE_PATH=/z80-lens/` を渡す（空のときも `/`）。
  base: process.env.VITE_BASE_PATH || '/',
  build: {
    // 同梱したライブラリのライセンスの表記（docs/architecture.md S1-5 (b)）。
    license: { fileName: 'third-party-licenses.md' },
    // `index` のまとまりが、初めの目安（500 kB）を少し越えたので上げた。警告の目安だけで、できあがるものは
    // 変わらない（docs/architecture.md の HL-9・AN-6）。
    chunkSizeWarningLimit: 550,
    rolldownOptions: {
      output: {
        // まとまりに分ける（docs/architecture.md S1-5 (d)）。どれも最初に読む。ライブラリを
        // 変えないかぎり、ブラウザのキャッシュが効く。
        codeSplitting: {
          groups: [
            { name: 'react', test: packages('react', 'react-dom', 'scheduler') },
            {
              name: 'codemirror',
              test: packages('@codemirror', '@lezer', '@marijn', 'style-mod', 'w3c-keyname', 'crelt'),
            },
            { name: 'asm80', test: packages('@asm80') },
            { name: 'tiny-basic', test: new RegExp(`${SEP}src${SEP}roms${SEP}basic${SEP}`) },
            { name: 'help', test: new RegExp(`${SEP}src${SEP}ui${SEP}i18n${SEP}help-`) },
          ],
        },
      },
    },
  },
});
