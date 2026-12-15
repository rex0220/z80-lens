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

/**
 * テストだけで使うもの（tests/ の下）を、ビルドに入れない（docs/architecture.md S1-6 (c)）。
 * tests/fixtures/zexdoc/ には、GPL v2 の ZEXDOC がある。dist/ の確かめ（scripts/check-dist.mjs）の前に、
 * 入る道を塞ぐ。見つけたら、ビルドを止める。
 *
 * - load: モジュールとして読み込む（`?raw`・`?url` などを付けたものも）
 * - generateBundle: できあがったものの元のファイル（チャンクのモジュールと、アセットの元のファイル）。
 *   `new URL('…', import.meta.url)` で置くアセットは load を通らないので、ここで見つける
 *
 * テスト（vitest.config.ts）は、この設定を使わない。
 */
export function forbidTestFiles(root: string = ROOT_DIR): Plugin {
  // `?raw` などは後ろに付くだけなので、前の部分を比べれば足りる。
  const toSlash = (path: string): string => path.replaceAll('\\', '/');
  const rootPrefix = `${toSlash(root).replace(/\/$/, '')}/`;
  /** `id` が tests/ の下か（根からのパスと、根を起点にした相対のパスのどちらでも）。 */
  const isTestFile = (id: string): boolean => {
    const path = toSlash(id);
    return (path.startsWith(rootPrefix) ? path.slice(rootPrefix.length) : path).startsWith('tests/');
  };
  return {
    name: 'z80-lens:forbid-test-files',
    enforce: 'pre',
    load(id) {
      if (isTestFile(id)) {
        this.error(`tests/ の下のファイルは、ビルドに入れない: ${id}`);
      }
      return null;
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        const sources = output.type === 'asset' ? output.originalFileNames : output.moduleIds;
        const found = sources.find(isTestFile);
        if (found !== undefined) {
          this.error(`tests/ の下のファイルは、ビルドに入れない: ${found}（${output.fileName}）`);
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [forbidTestFiles(), react(), tailwindcss()],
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
