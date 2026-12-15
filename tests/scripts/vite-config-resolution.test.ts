import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, parseAst } from 'vite';
import type { Plugin } from 'vite';
import { describe, expect, it } from 'vitest';
import { forbidTestFiles } from '../../vite.config';

// vite.config.ts の forbidTestFiles が、Vite の読むファイルの決め方の境目でも、tests/ の下を止めること
// （docs/architecture.md S1-6 (c)・S1-15）。本物の Vite で、小さな一時プロジェクトを組み立てる。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PROBE = join(ROOT, 'src', 'resolution-probe.ts');
const ZEXDOC = readFileSync(join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.z80'));

const BLOCKED = 'tests/ の下のファイルは、ビルドに入れない';
const FORM_BLOCKED = 'new URL の 1 つ目の引数は、./ か ../ で始める';

/** new URL を見るプラグインだけを、`this.error` が投げる文脈で呼ぶ。 */
function transform(code: string, id = PROBE): unknown {
  const plugin = forbidTestFiles(ROOT).find((each) => each.name === 'z80-lens:forbid-test-urls');
  if (plugin === undefined || typeof plugin.transform !== 'function') {
    throw new Error('new URL を見るプラグインが無い');
  }
  const context = {
    error: (message: string): never => {
      throw new Error(message);
    },
  };
  return (plugin.transform as unknown as (this: typeof context, code: string, id: string) => unknown).call(context, code, id);
}

/** src/ と tests/ のある一時プロジェクトで `run` する（失敗しても消す）。 */
async function withProject(run: (root: string) => Promise<void>): Promise<void> {
  const temporary = mkdtempSync(join(tmpdir(), 'z80-lens-resolution-'));
  try {
    const root = realpathSync.native(temporary);
    mkdirSync(join(root, 'src'));
    mkdirSync(join(root, 'tests'));
    await run(root);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

/** src/main.ts を `source` にして組み立てる（ディスクには書かない）。`guard` が false なら、プラグインを入れない。 */
async function buildProject(root: string, source: string, guard = true): Promise<unknown> {
  const input = join(root, 'src', 'main.ts');
  writeFileSync(input, source);
  const plugins: Plugin[] = guard ? forbidTestFiles(root) : [];
  return build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    plugins,
    worker: { plugins: () => (guard ? forbidTestFiles(root) : []) },
    build: { write: false, minify: false, rolldownOptions: { input } },
  });
}

/** プラグインを入れずに組み立てた JS（前提の確かめ: Vite が、そのファイルを本当に埋め込むか）。 */
async function builtJavaScript(root: string, source: string): Promise<string> {
  const result = await buildProject(root, source, false);
  const outputs = (Array.isArray(result) ? result : [result]) as { output: { type: string; code?: string }[] }[];
  return outputs.flatMap(({ output }) => output.flatMap((item) => (item.type === 'chunk' ? [item.code ?? ''] : []))).join('\n');
}

describe('Vite が足した先（拡張子・.js → .ts・index）がシンボリックリンクでも、中身で止める', () => {
  // Windows のファイルへのシンボリックリンクは、作るのに権限が要る（junction はフォルダーだけ）。POSIX で確かめる。
  it.skipIf(process.platform === 'win32').each([
    { name: '拡張子を省いた .ts', link: 'probe-link.ts', url: './probe-link?inline' },
    { name: '.js を .ts に読み替える', link: 'probe-link.ts', url: './probe-link.js?inline' },
    { name: '.js を .tsx に読み替える', link: 'probe-link.tsx', url: './probe-link.js?inline' },
    { name: 'フォルダーの index.ts', link: 'assets/index.ts', url: './assets?inline' },
  ])('$name のリンク先が tests/ の下なら止める', async ({ link, url }) => {
    await withProject(async (root) => {
      const target = join(root, 'tests', 'fixture.z80');
      writeFileSync(target, ZEXDOC);
      const alias = join(root, 'src', link);
      mkdirSync(dirname(alias), { recursive: true });
      symlinkSync(target, alias, 'file');
      const source = `console.log(new URL(${JSON.stringify(url)}, import.meta.url));`;
      // 前提: Vite は、リンク先の中身を埋め込む（URL が残っただけのビルドではない）。
      expect(await builtJavaScript(root, source)).toContain(ZEXDOC.toString('base64'));
      await expect(buildProject(root, source)).rejects.toThrow(`${BLOCKED}: tests/fixture.z80 の中身（data: URL）`);
    });
  });

  it.skipIf(process.platform === 'win32')('足した先のリンク先が src/ の下なら、組み立てられる', async () => {
    await withProject(async (root) => {
      const target = join(root, 'src', 'ordinary.txt');
      writeFileSync(target, 'ordinary asset');
      symlinkSync(target, join(root, 'src', 'ordinary.ts'), 'file');
      await expect(buildProject(root, 'console.log(new URL("./ordinary?inline", import.meta.url));')).resolves.toBeDefined();
    });
  });

  it.skipIf(process.platform === 'win32')('名前どおりのファイルがあれば、選ばれない候補（tests/ へのリンク）では止めない', async () => {
    await withProject(async (root) => {
      writeFileSync(join(root, 'src', 'asset'), 'ordinary asset');
      writeFileSync(join(root, 'tests', 'secret.txt'), 'must not be selected');
      symlinkSync(join(root, 'tests', 'secret.txt'), join(root, 'src', 'asset.ts'), 'file');
      await expect(buildProject(root, 'console.log(new URL("./asset?inline", import.meta.url));')).resolves.toBeDefined();
    });
  });

  it('package.json の main が tests/ の下を指しても、中身で止める', async () => {
    await withProject(async (root) => {
      mkdirSync(join(root, 'src', 'pkg'));
      writeFileSync(join(root, 'tests', 'fixture.bin'), ZEXDOC);
      writeFileSync(join(root, 'src', 'pkg', 'package.json'), JSON.stringify({ main: '../../tests/fixture.bin' }));
      const source = 'console.log(new URL("./pkg?inline", import.meta.url));';
      expect(await builtJavaScript(root, source)).toContain(ZEXDOC.toString('base64'));
      await expect(buildProject(root, source)).rejects.toThrow(`${BLOCKED}: tests/fixture.bin の中身（data: URL）`);
    });
  });
});

describe('Worker の new URL は、Vite と同じく ? と # から後ろを外して見る', () => {
  it.each([
    ['Worker', '?x=/../../tests/a'],
    ['Worker', '#x=/../../tests/a'],
    ['SharedWorker', '?x=/../../tests/a'],
  ])('new %s の後ろの %s は、ファイルの名前に入れない（組み立てられる）', async (constructor, postfix) => {
    await withProject(async (root) => {
      writeFileSync(join(root, 'src', 'worker.ts'), 'console.log("ordinary worker");');
      const source = `new ${constructor}(new URL(${JSON.stringify(`./worker.ts${postfix}`)}, import.meta.url), { type: "module" });`;
      await expect(buildProject(root, source, false)).resolves.toBeDefined();
      await expect(buildProject(root, source)).resolves.toBeDefined();
    });
  });

  it('Worker の ? の後ろで、tests/ の下のファイルを隠せない', async () => {
    await withProject(async (root) => {
      writeFileSync(join(root, 'tests', 'worker.ts'), 'console.log("test worker");');
      const source = 'new Worker(new URL("../tests/worker.ts?x=/../../src/a", import.meta.url), { type: "module" });';
      await expect(buildProject(root, source)).rejects.toThrow(BLOCKED);
    });
  });

  it('Worker の ${} のあるテンプレート文字列は、ここでは見ない（Vite がビルドを誤りにする）', async () => {
    const source = 'const base = "."; new Worker(new URL(`${base}/worker.js`, import.meta.url), { type: "module" });';
    expect(transform(source)).toBeNull();
    await withProject(async (root) => {
      await expect(buildProject(root, source)).rejects.toThrow('dynamic template string');
    });
  });

  it('Worker でない new URL は、# の後ろも含めて resolve する（Vite のアセットの手順）', () => {
    expect(() => transform('new URL("./asset#/../../tests/fixture.bin?inline", import.meta.url)')).toThrow(BLOCKED);
  });
});

describe('書いたままの文字の切り出しと、テンプレート文字列の ? での分け方', () => {
  it.each([
    ['BOM', '\uFEFF'],
    ['CRLF', '// before\r\n'],
    ['BMP の外の文字', 'const label = "🚀";\n'],
    ['U+2028', '// before\u2028'],
    ['U+2029', '// before\u2029'],
    ['組み合わせ', '\uFEFF// 🚀\r\nconst s = "𠮷";\u2028'],
  ])('%s の後でも、位置がずれない', (_label, prefix) => {
    const code = `${prefix}new URL(\`../tests/fixture.bin?inline&v=\${1}\`, import.meta.url)`;
    expect(() => parseAst(code)).not.toThrow();
    expect(() => transform(code)).toThrow(BLOCKED);
  });

  it('全体は読めるが、? の前で切ると読めないテンプレート文字列は、決まったパスとして確かめる', () => {
    const code = 'new URL(`../tests/x\\?inline${1}`, import.meta.url)';
    // 構文を読めるので、正規表現には頼らない。
    expect(() => parseAst(code)).not.toThrow();
    // ? の前で切ると、最後の \ が、閉じる ` を文字にしてしまう。
    expect(() => parseAst('`../tests/x\\`')).toThrow();
    expect(() => transform(code)).toThrow(BLOCKED);
  });

  it('\\${ は、式として扱わない', () => {
    const code = 'new URL(`../tests/\\${literal}.bin?inline`, import.meta.url)';
    expect(() => parseAst(code)).not.toThrow();
    expect(() => transform(code)).toThrow(BLOCKED);
  });

  it.each([
    ['Windows の絶対パス（どの OS でも）', JSON.stringify(String.raw`C:\repo\tests\fixture.bin?inline`)],
    ['? だけ', '"?version=1"'],
    ['# だけ', '"#section"'],
  ])('. で始まらないもの（%s）は、書き方の誤りとして止める', (_label, literal) => {
    expect(() => transform(`new URL(${literal}, import.meta.url)`)).toThrow(FORM_BLOCKED);
  });
});
