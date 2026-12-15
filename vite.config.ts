import { realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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
 * 構文を読めなかったときに使う、`new URL('…', import.meta.url)` の形（Vite の vite:asset-import-meta-url と
 * 同じ正規表現）。コメントや文字の中にあっても当たる（止める側にずれる）。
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

/**
 * プログラムの中の `new URL(<決まった文字>, import.meta.url)` の 1 つ目の引数を、すべて返す。
 * コメントと文字の中は、構文ではないので当たらない。
 */
function newUrlArguments(program: unknown): string[] {
  const found: string[] = [];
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
      const url = stringValue(args[0]);
      if (isAstNode(callee) && callee.type === 'Identifier' && callee.name === 'URL' && url !== undefined && isImportMetaUrl(args[1])) {
        found.push(url);
      }
    }
    for (const child of Object.values(value)) {
      stack.push(child);
    }
  }
  return found;
}

/**
 * テストだけで使うもの（tests/ の下）を、ビルドに入れない（docs/architecture.md S1-6 (c)）。
 * tests/fixtures/zexdoc/ には、GPL v2 の ZEXDOC がある。dist/ の確かめ（scripts/check-dist.mjs）の前に、
 * 入る道を塞ぐ。見つけたら、ビルドを止める。プラグインは 2 つ:
 *
 * 1. z80-lens:forbid-test-files（ほかより先に走る）
 *    - load: モジュールとして読み込む（`?raw`・`?url`・`?inline` などを付けたものも）
 *    - config の build.assetsInlineLimit: 埋め込むかを決めるときに、tests/ の下のファイルなら止める
 *      （CSS の `url()` など。`new URL` で埋め込むものは、Vite がこの例外を握りつぶすので、2. で止める）
 *    - generateBundle: できあがったものの元のファイル（チャンクのモジュールと、アセットの元のファイル）
 * 2. z80-lens:forbid-test-urls（普通の順。Vite が TypeScript などを JavaScript にした後で、`new URL` の
 *    アセットを扱う前）
 *    - transform: `new URL('…', import.meta.url)` で tests/ の下を指す（Worker も）。Vite はこのファイルを
 *      load を通さずに読み、`?inline` や小さいファイルは JS に埋め込む（元のファイルの名前が残らない）ので、
 *      書いてあるところで止める。Vite と同じく、JavaScript にした後のコードを見る（`as string`・括弧・
 *      コメント・`\x73` のような書き方は、そこで消えている）。構文を読んで探すので、コメントと文字の中は当たらない
 *
 * tests/ の下かは、本当のパスで比べる（大文字と小文字・シンボリックリンク・Windows のドライブ文字の書き方に
 * よらない）。本当のパスが無いもの（仮のモジュールなど）は、根からのパスの文字で比べる。
 * Worker は別にビルドするので、`worker.plugins` にも入れる。テスト（vitest.config.ts）は、この設定を使わない。
 */
export function forbidTestFiles(root: string = ROOT_DIR): Plugin[] {
  const toSlash = (path: string): string => path.replaceAll('\\', '/');
  // 根の、書いたままのパスと本当のパス（シンボリックリンクを通る場所でも。Vite は本当のパスで読む）。
  const rootPrefixes = [...new Set([root, realPathOf(root) ?? root].map((path) => `${toSlash(path).replace(/\/$/, '')}/`))];
  // tests/ の本当のパス（無ければ undefined。そのときは、文字で比べるだけ）。
  const testsDir = realPathOf(join(root, 'tests'));
  const testsReal = testsDir === undefined ? undefined : toSlash(testsDir).replace(/\/$/, '');
  /** `id` が tests/ の下か（根からのパスと、根を起点にした相対のパスのどちらでも。`?raw` などは除いて見る）。 */
  const isTestFile = (id: string): boolean => {
    const file = id.replace(/[?#][\s\S]*$/, '');
    const real = testsReal === undefined || file === '' ? undefined : realPathOf(resolve(root, file));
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
  /**
   * `importer` の中の `new URL('…', import.meta.url)` のうち、tests/ の下を指すものの 1 つ目。
   * `/` で始まるものは、根から読む。`?`・`#` が付いても、前の部分で行き先が決まる。`${}` を含むものは、
   * Vite が `import.meta.glob` の読み込みに直すので、load で止まる。
   */
  const findTestUrl = (code: string, importer: string): string | undefined => {
    let urls: string[];
    try {
      urls = newUrlArguments(parseAst(code));
    } catch {
      // 構文を読めなければ、Vite と同じ正規表現で探す（コメントの中も当たる。止める側）。
      urls = [...code.matchAll(NEW_URL_PATTERN)].map((match) => (match[1] ?? '').slice(1, -1));
    }
    // 読み込み元の `?` から後ろ（`?worker_file` など）は、場所に関係しない。
    const from = dirname(toSlash(importer).replace(/[?#].*$/, ''));
    return urls
      .filter((url) => isTestFile(url.startsWith('/') ? resolve(root, `.${url}`) : resolve(from, url)))
      .map((url) => `new URL(${JSON.stringify(url)}, import.meta.url)`)[0];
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
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        const sources = output.type === 'asset' ? output.originalFileNames : output.moduleIds;
        const found = sources.find(isTestFile);
        if (found !== undefined) {
          this.error(`${message(found)}（${output.fileName}）`);
        }
      }
    },
  };
  const urls: Plugin = {
    name: 'z80-lens:forbid-test-urls',
    transform(code, id) {
      // 仮のモジュール（\0 で始まる）も、Vite と同じに、その id の場所から行き先を見る。
      if (!code.includes('import.meta')) {
        return null;
      }
      const found = findTestUrl(code, id);
      if (found !== undefined) {
        this.error(`${message(found)}（${id}）`);
      }
      return null;
    },
  };
  return [files, urls];
}

export default defineConfig({
  plugins: [...forbidTestFiles(), react(), tailwindcss()],
  // Worker は別にビルドする（上の plugins は効かない）。tests/ の下を読み込む Worker も止める。
  worker: { plugins: () => forbidTestFiles() },
  // 公開する場所のパス（docs/architecture.md S1-6 (a)）。手元の dev・preview は `/`、
  // GitHub Pages へのビルドだけ `VITE_BASE_PATH=/z80-lens/` を渡す（空のときも `/`）。
  base: process.env.VITE_BASE_PATH || '/',
  build: {
    // 同梱したライブラリのライセンスの表記（docs/architecture.md S1-5 (b)）。
    license: { fileName: 'third-party-licenses.md' },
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
          ],
        },
      },
    },
  },
});
