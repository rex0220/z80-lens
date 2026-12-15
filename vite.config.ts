import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** パスの区切り（Windows の `\` にも合わせる）。 */
const SEP = String.raw`[\\/]`;

/** `node_modules` の下の、名前が `names` のどれかであるパッケージに当たる正規表現。 */
function packages(...names: string[]): RegExp {
  return new RegExp(`${SEP}node_modules${SEP}(?:${names.join('|')})${SEP}`);
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
