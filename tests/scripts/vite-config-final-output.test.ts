import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import type { Plugin } from 'vite';
import { describe, expect, it } from 'vitest';
import { forbidTestFiles } from '../../vite.config';

// vite.config.ts の forbidTestFiles が、できあがったものが揃ってから（Vite が index.html などを足した後で）中身を
// 見ること（docs/architecture.md S1-6 (c)・S1-16）。今の index.html と src/ui/main.tsx を入り口にして、中身だけを
// メモリの上で差し替えて組み立てる（ディスクには書かない）。圧縮（minify）は、本番と同じ既定のまま。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const HTML = join(ROOT, 'index.html');
const ENTRY = join(ROOT, 'src', 'ui', 'main.tsx');
const STYLE = join(ROOT, 'src', 'final-output-probe.css');

const FIXTURE = 'tests/fixtures/zexdoc/zexdoc.z80';
const BASE64 = readFileSync(join(ROOT, FIXTURE)).toString('base64');
const CONTENT_BLOCKED = `tests/ の下のファイルは、ビルドに入れない: ${FIXTURE} の中身（data: URL）`;
const MIME = 'application/octet-stream';

const slash = (path: string): string => path.replaceAll('\\', '/');

interface Probe {
  /** index.html の中身（無ければ、src/ui/main.tsx を入り口にする）。 */
  readonly html?: string;
  readonly js?: string;
  /** src/final-output-probe.css の中身（`js` から `./final-output-probe.css` で読み込む）。 */
  readonly css?: string;
  readonly cssCodeSplit?: boolean;
}

/** 組み立てたもの（ファイルの名前と、文字にした中身）。`guard` が false なら、プラグインを入れない。 */
async function buildProbe(probe: Probe, guard = true): Promise<{ readonly fileName: string; readonly text: string }[]> {
  const memory: Plugin = {
    name: 'final-output-probe',
    enforce: 'pre',
    resolveId: (id) => (id === './final-output-probe.css' ? slash(STYLE) : null),
    load(id) {
      const file = slash(id);
      return file === slash(HTML)
        ? (probe.html ?? null)
        : file === slash(ENTRY)
          ? (probe.js ?? null)
          : file === slash(STYLE)
            ? (probe.css ?? null)
            : null;
    },
  };
  const result = await build({
    root: ROOT,
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    plugins: [...(guard ? forbidTestFiles(ROOT) : []), memory],
    worker: { plugins: () => (guard ? forbidTestFiles(ROOT) : []) },
    build: {
      write: false,
      cssCodeSplit: probe.cssCodeSplit ?? true,
      rolldownOptions: { input: probe.html === undefined ? ENTRY : HTML },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as {
    output: ({ type: 'chunk'; fileName: string; code: string } | { type: 'asset'; fileName: string; source: string | Uint8Array })[];
  }[];
  return outputs.flatMap(({ output }) =>
    output.map((item) => ({
      fileName: item.fileName,
      text: item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : Buffer.from(item.source).toString('utf8'),
    })),
  );
}

describe('Vite が後から足すもの（index.html、1 つにまとめた CSS）の中身も見る', () => {
  it.each([
    ['img の src', `<img src="/${FIXTURE}?inline">`],
    ['style 要素の url()', `<style>body{background:url(/${FIXTURE}?inline)}</style>`],
    ['style 属性の url()', `<div style="background:url(/${FIXTURE}?inline)"></div>`],
  ])('index.html の %s に埋め込まれたものを止める', async (_label, html) => {
    // 前提: Vite は、index.html に埋め込む。
    const index = (await buildProbe({ html }, false)).find((file) => file.fileName === 'index.html');
    expect(index?.text).toContain(BASE64);
    await expect(buildProbe({ html })).rejects.toThrow(`${CONTENT_BLOCKED}（index.html）`);
  });

  it('CSS を 1 つにまとめる設定（cssCodeSplit: false）の CSS も見る', async () => {
    const probe: Probe = {
      js: 'import "./final-output-probe.css";',
      css: `body{background:url(../${FIXTURE}?inline)}`,
      cssCodeSplit: false,
    };
    const css = (await buildProbe(probe, false)).find((file) => file.fileName.endsWith('.css'));
    expect(css?.text).toContain(BASE64);
    await expect(buildProbe(probe)).rejects.toThrow(CONTENT_BLOCKED);
  });

  it('index.html の、ほかの中身の data: URL は止めない', async () => {
    const ordinary = Buffer.from('ordinary HTML asset for final output validation').toString('base64');
    const files = await buildProbe({ html: `<img src="data:${MIME};base64,${ordinary}">` });
    expect(files.find((file) => file.fileName === 'index.html')?.text).toContain(ordinary);
  });
});

describe('Vite が出す形の Base64 の data: URL', () => {
  it('charset などの引数があっても止める', async () => {
    const js = `console.log(${JSON.stringify(`data:${MIME};charset=utf-8;base64,${BASE64}`)});`;
    await expect(buildProbe({ js })).rejects.toThrow(CONTENT_BLOCKED);
  });

  it('前にほかの data: URL があっても、後ろのものを見逃さない', async () => {
    const ordinary = `data:${MIME};base64,${Buffer.from('ordinary earlier asset').toString('base64')}`;
    const js = `console.log(${JSON.stringify(ordinary)}, ${JSON.stringify(`data:${MIME};base64,${BASE64}`)});`;
    await expect(buildProbe({ js })).rejects.toThrow(CONTENT_BLOCKED);
  });
});
