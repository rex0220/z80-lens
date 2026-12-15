import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** パスの区切り（Windows の `\` にも合わせる）。 */
const SEP = String.raw`[\\/]`;

/** `node_modules` の下の、名前が `names` のどれかであるパッケージに当たる正規表現。 */
function packages(...names: string[]): RegExp {
  return new RegExp(`${SEP}node_modules${SEP}(?:${names.join('|')})${SEP}`);
}

/** このプロジェクトの根のフォルダー（vite.config.ts のある場所）。 */
const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));

/** `path` の本当のパス（シンボリックリンクをたどったもの）。無いパスなら、そのまま。 */
function realPathOf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/**
 * Vite が `new URL('…', import.meta.url)` として扱う書き方（Vite の vite:asset-import-meta-url と同じ形）。
 * 1 つ目の引数は、引用符か `` ` `` で囲んだ文字。
 */
const NEW_URL_PATTERN = /\bnew\s+URL\s*\(\s*('[^']+'|"[^"]+"|`[^`]+`)\s*,\s*import\.meta\.url\s*(?:,\s*)?\)/g;

/**
 * テストだけで使うもの（tests/ の下）を、ビルドに入れない（docs/architecture.md S1-6 (c)）。
 * tests/fixtures/zexdoc/ には、GPL v2 の ZEXDOC がある。dist/ の確かめ（scripts/check-dist.mjs）の前に、
 * 入る道を塞ぐ。見つけたら、ビルドを止める。
 *
 * - load: モジュールとして読み込む（`?raw`・`?url`・`?inline` などを付けたものも）
 * - transform: `new URL('…', import.meta.url)` で tests/ の下を指す（Worker も）。Vite はこのファイルを
 *   load を通さずに読み、`?inline` や小さいファイルは JS に埋め込む（元のファイルの名前が残らない）ので、
 *   書いてあるところで止める
 * - config の build.assetsInlineLimit: 埋め込むかを決めるときに、tests/ の下のファイルなら止める
 *   （CSS の `url()` など、ほかの書き方で埋め込まれるもの）
 * - generateBundle: できあがったものの元のファイル（チャンクのモジュールと、アセットの元のファイル）
 *
 * Worker は別にビルドするので、`worker.plugins` にも入れる。テスト（vitest.config.ts）は、この設定を使わない。
 */
export function forbidTestFiles(root: string = ROOT_DIR): Plugin {
  // `?raw` などは後ろに付くだけなので、前の部分を比べれば足りる。
  const toSlash = (path: string): string => path.replaceAll('\\', '/');
  // 根の、書いたままのパスと本当のパス（シンボリックリンクを通る場所でも。Vite は本当のパスで読む）。
  const rootPrefixes = [...new Set([root, realPathOf(root)].map((path) => `${toSlash(path).replace(/\/$/, '')}/`))];
  /** `id` が tests/ の下か（根からのパスと、根を起点にした相対のパスのどちらでも）。 */
  const isTestFile = (id: string): boolean => {
    const path = toSlash(id);
    const prefix = rootPrefixes.find((each) => path.startsWith(each));
    return (prefix === undefined ? path : path.slice(prefix.length)).startsWith('tests/');
  };
  const message = (found: string): string => `tests/ の下のファイルは、ビルドに入れない: ${found}`;
  /**
   * `importer` の中の `new URL('…', import.meta.url)` のうち、tests/ の下を指すものの 1 つ目。
   * `/` で始まるものは、根から読む。`?`・`#`・`${` が付いても、前の部分で行き先が決まる（`${` を含むものは、
   * Vite が `import.meta.glob` の読み込みに直すので、ここで見逃しても load で止まる）。
   */
  const findTestUrl = (code: string, importer: string): string | undefined => {
    // 読み込み元の `?` から後ろ（`?worker_file` など）は、場所に関係しない。
    const from = dirname(toSlash(importer).replace(/[?#].*$/, ''));
    for (const match of code.matchAll(NEW_URL_PATTERN)) {
      const url = (match[1] ?? '').slice(1, -1);
      const target = url.startsWith('/') ? resolve(root, `.${url}`) : resolve(from, url);
      if (isTestFile(target)) {
        return match[0];
      }
    }
    return undefined;
  };
  return {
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
    transform(code, id) {
      // 仮のモジュール（\0 で始まる）も、Vite と同じに、その id の場所から行き先を見る。
      if (!code.includes('import.meta.url')) {
        return null;
      }
      const found = findTestUrl(code, id);
      if (found !== undefined) {
        this.error(`${message(found)}（${id}）`);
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
}

export default defineConfig({
  plugins: [forbidTestFiles(), react(), tailwindcss()],
  // Worker は別にビルドする（上の plugins は効かない）。tests/ の下を読み込む Worker も止める。
  worker: { plugins: () => [forbidTestFiles()] },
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
