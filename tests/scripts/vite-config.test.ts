import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { build } from 'vite';
import type { InlineConfig, Plugin, UserConfig } from 'vite';

// vite.config.ts の、公開する場所（docs/architecture.md S1-6 (a)）と、まとまりの分け方（S1-5 (d)）、
// tests/ の下をビルドに入れないこと（S1-6 (c)）。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

interface Group {
  readonly name: unknown;
  readonly test?: unknown;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** 環境変数を決めてから、設定を読み直す（`base` は読み込んだときに決まる）。 */
async function loadConfig(basePath?: string): Promise<UserConfig> {
  if (basePath === undefined) {
    vi.stubEnv('VITE_BASE_PATH', undefined);
  } else {
    vi.stubEnv('VITE_BASE_PATH', basePath);
  }
  vi.resetModules();
  const module = (await import('../../vite.config')) as { default: UserConfig };
  return module.default;
}

async function groups(): Promise<readonly Group[]> {
  const config = await loadConfig();
  const output = config.build?.rolldownOptions?.output;
  if (output === undefined || Array.isArray(output)) {
    throw new Error('output が 1 つではない');
  }
  const splitting = output.codeSplitting;
  if (typeof splitting !== 'object') {
    throw new Error('codeSplitting が無い');
  }
  return (splitting.groups ?? []) as readonly Group[];
}

/** `id` を取り込むまとまりの名前（無ければ undefined）。 */
function groupOf(all: readonly Group[], id: string): unknown {
  return all.find((group) => group.test instanceof RegExp && group.test.test(id))?.name;
}

describe('公開する場所（base）', () => {
  it.each<[string | undefined, string]>([
    [undefined, '/'],
    ['', '/'],
    ['/z80-lens/', '/z80-lens/'],
  ])('VITE_BASE_PATH=%j → %j', async (env, expected) => {
    expect((await loadConfig(env)).base).toBe(expected);
  });
});

describe('ライセンスの表記', () => {
  it('dist/third-party-licenses.md に出す', async () => {
    expect((await loadConfig()).build?.license).toEqual({ fileName: 'third-party-licenses.md' });
  });
});

describe('まとまりの分け方', () => {
  it('4 つのまとまり', async () => {
    expect((await groups()).map((group) => group.name)).toEqual(['react', 'codemirror', 'asm80', 'tiny-basic']);
  });

  it.each([
    ['/p/node_modules/react/index.js', 'react'],
    ['/p/node_modules/react-dom/cjs/react-dom-client.production.js', 'react'],
    ['/p/node_modules/scheduler/index.js', 'react'],
    ['/p/node_modules/@codemirror/view/dist/index.js', 'codemirror'],
    ['/p/node_modules/@codemirror/language/dist/index.js', 'codemirror'],
    ['/p/node_modules/@lezer/common/dist/index.js', 'codemirror'],
    ['/p/node_modules/@marijn/find-cluster-break/src/index.js', 'codemirror'],
    ['/p/node_modules/style-mod/src/style-mod.js', 'codemirror'],
    ['/p/node_modules/w3c-keyname/index.js', 'codemirror'],
    ['/p/node_modules/crelt/index.js', 'codemirror'],
    ['/p/node_modules/@asm80/core/asm.js', 'asm80'],
    ['/p/src/roms/basic/tiny-basic.ts', 'tiny-basic'],
    ['/p/src/roms/basic/index.ts', 'tiny-basic'],
    // Windows の区切り
    ['C:\\p\\node_modules\\react-dom\\index.js', 'react'],
    ['C:\\p\\src\\roms\\basic\\tiny-basic.ts', 'tiny-basic'],
  ])('%s → %s', async (id, name) => {
    expect(groupOf(await groups(), id)).toBe(name);
  });

  it.each([
    '/p/src/ui/main.tsx',
    '/p/src/roms/samples/led-counter.ts',
    '/p/src/roms/presets.ts',
    '/p/src/core/cpu/z80.ts',
    // 名前の前の一部が同じだけのパッケージは、取り込まない
    '/p/node_modules/react-router/index.js',
    '/p/node_modules/@codemirror-x/view/index.js',
    '/p/node_modules/schedulers/index.js',
    '/p/node_modules/@asm80x/core/asm.js',
    '/p/src/roms/basic-extra/x.ts',
  ])('%s はアプリのまとまり（どのグループにも入らない）', async (id) => {
    expect(groupOf(await groups(), id)).toBeUndefined();
  });
});

describe('tests/ の下をビルドに入れない', () => {
  type ForbidTestFiles = (root?: string) => Plugin;

  async function forbidTestFiles(): Promise<ForbidTestFiles> {
    vi.resetModules();
    return ((await import('../../vite.config')) as { forbidTestFiles: ForbidTestFiles }).forbidTestFiles;
  }

  /** ビルドと同じように、`this.error` が投げる文脈で、プラグインの関数を呼ぶ。 */
  const context = {
    error: (message: string): never => {
      throw new Error(message);
    },
  };

  function load(plugin: Plugin, id: string): unknown {
    return (plugin.load as (this: typeof context, id: string) => unknown).call(context, id);
  }

  type Output =
    | { readonly type: 'asset'; readonly fileName: string; readonly originalFileNames: readonly string[] }
    | { readonly type: 'chunk'; readonly fileName: string; readonly moduleIds: readonly string[] };

  function generateBundle(plugin: Plugin, ...outputs: Output[]): void {
    const bundle = Object.fromEntries(outputs.map((output) => [output.fileName, output]));
    (plugin.generateBundle as (this: typeof context, options: unknown, bundle: unknown) => void).call(context, {}, bundle);
  }

  it('設定の最初のプラグインで、ほかより先に走る', async () => {
    const plugins = ((await loadConfig()).plugins ?? []).flat() as Plugin[];
    expect(plugins[0]?.name).toBe('z80-lens:forbid-test-files');
    expect(plugins[0]?.enforce).toBe('pre');
  });

  it.each([
    join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com'),
    `${join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com')}?raw`,
    `${join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com')}?url`,
    join(ROOT, 'tests', 'helpers', 'fake-clock.ts'),
  ])('%s を読み込んだら止める', async (id) => {
    const plugin = (await forbidTestFiles())();
    expect(() => load(plugin, id)).toThrow(`tests/ の下のファイルは、ビルドに入れない: ${id}`);
  });

  it.each([
    join(ROOT, 'src', 'ui', 'main.tsx'),
    join(ROOT, 'src', 'core', 'cpu', 'alu.ts'),
    join(ROOT, 'node_modules', 'react', 'index.js'),
    join(ROOT, 'testsuite', 'x.ts'),
    join(ROOT, 'src', 'tests', 'x.ts'),
    '/elsewhere/tests/x.ts',
    '\0virtual:module',
  ])('%s は、そのまま（ほかのプラグインに任せる）', async (id) => {
    const plugin = (await forbidTestFiles())();
    expect(load(plugin, id)).toBeNull();
  });

  it('new URL で置くアセット（load を通らない）も、元のファイルが tests/ の下なら止める', async () => {
    const plugin = (await forbidTestFiles())();
    expect(() =>
      generateBundle(plugin, {
        type: 'asset',
        fileName: 'assets/zexdoc-abc.com',
        originalFileNames: ['tests/fixtures/zexdoc/zexdoc.com'],
      }),
    ).toThrow('tests/ の下のファイルは、ビルドに入れない: tests/fixtures/zexdoc/zexdoc.com（assets/zexdoc-abc.com）');
  });

  it('チャンクのモジュールが tests/ の下でも止める', async () => {
    const plugin = (await forbidTestFiles())();
    const id = join(ROOT, 'tests', 'helpers', 'fake-clock.ts');
    expect(() =>
      generateBundle(plugin, { type: 'chunk', fileName: 'assets/index-abc.js', moduleIds: [join(ROOT, 'src', 'ui', 'main.tsx'), id] }),
    ).toThrow(`ビルドに入れない: ${id}（assets/index-abc.js）`);
  });

  it('アプリのものだけなら、そのまま', async () => {
    const plugin = (await forbidTestFiles())();
    expect(() =>
      generateBundle(
        plugin,
        { type: 'asset', fileName: 'assets/index-abc.css', originalFileNames: ['index.html'] },
        { type: 'chunk', fileName: 'assets/index-abc.js', moduleIds: [join(ROOT, 'src', 'ui', 'main.tsx'), '\0rolldown/runtime.js'] },
      ),
    ).not.toThrow();
  });

  it('根がシンボリックリンクを通る場所でも、本当のパスの id を止める', async () => {
    const real = mkdtempSync(join(tmpdir(), 'z80-lens-real-'));
    const link = `${real}-link`;
    try {
      symlinkSync(real, link);
      const plugin = (await forbidTestFiles())(link);
      expect(() => load(plugin, join(realpathSync(real), 'tests', 'x.ts'))).toThrow('ビルドに入れない');
      expect(() => load(plugin, join(link, 'tests', 'x.ts'))).toThrow('ビルドに入れない');
      expect(load(plugin, join(realpathSync(real), 'src', 'x.ts'))).toBeNull();
    } finally {
      rmSync(link, { force: true });
      rmSync(real, { recursive: true, force: true });
    }
  });

  it('new URL の行き先は、読み込み元の ? から後ろを除いた場所から見る（? の後ろに / があっても）', async () => {
    const plugin = (await forbidTestFiles())();
    const transform = (code: string, id: string): unknown =>
      (plugin.transform as (this: typeof context, code: string, id: string) => unknown).call(context, code, id);
    const code = 'new URL("../tests/helpers/fake-clock.ts", import.meta.url)';
    expect(() => transform(code, `${join(ROOT, 'src', 'probe.ts')}?worker_file&type=module&x=/a/b`)).toThrow('ビルドに入れない');
    expect(transform(code.replace('../tests/', './tests/'), join(ROOT, 'src', 'probe.ts'))).toBeNull();
    expect(transform('console.log(import.meta.url);', join(ROOT, 'src', 'probe.ts'))).toBeNull();
  });

  it('Windows の区切りでも止める', async () => {
    const plugin = (await forbidTestFiles())('C:\\p\\');
    expect(() => load(plugin, 'C:/p/tests/fixtures/zexdoc/zexdoc.com?raw')).toThrow('ビルドに入れない');
    expect(() => load(plugin, 'C:\\p\\tests\\fixtures\\zexdoc\\zexdoc.com')).toThrow('ビルドに入れない');
    expect(() =>
      generateBundle(plugin, { type: 'asset', fileName: 'a.com', originalFileNames: ['tests\\fixtures\\zexdoc\\zexdoc.com'] }),
    ).toThrow('ビルドに入れない');
    expect(load(plugin, 'C:/p/src/ui/main.tsx')).toBeNull();
  });
});

describe('実際の Vite のビルドで、tests/ の下を止める', () => {
  // ファイルを作らず、src/ の下に置いた仮のモジュール（入り口と CSS）から、Vite 自身に組み立てさせる。
  // 埋め込み（`?inline`・小さいファイル）は、元のファイルの名前が残らないので、フックだけを呼ぶテストでは見えない。
  const ENTRY = join(ROOT, 'src', 'publication-probe.ts');
  const STYLE = join(ROOT, 'src', 'publication-probe.css');

  async function buildProbe(entry: string, style?: string): Promise<unknown> {
    const config = await loadConfig();
    const probe: Plugin = {
      name: 'publication-probe',
      enforce: 'pre',
      resolveId: (id) => (id === ENTRY || id === STYLE ? id : null),
      load: (id) => (id === ENTRY ? entry : id === STYLE ? (style ?? '') : null),
    };
    const inline: InlineConfig = {
      root: ROOT,
      configFile: false,
      publicDir: false,
      logLevel: 'silent',
      plugins: [...((config.plugins ?? []) as Plugin[]), probe],
      worker: config.worker,
      build: { write: false, rolldownOptions: { input: ENTRY } },
    };
    return build(inline);
  }

  it('アプリのものだけなら、組み立てられる', async () => {
    await expect(buildProbe('console.log(new URL("./ui/main.tsx", import.meta.url));')).resolves.toBeDefined();
  });

  it.each([
    ['fixtures/zexdoc/zexdoc.z80?inline', 'ソースを ?inline で埋め込む'],
    ['fixtures/zexdoc/zexdoc.com?inline', '実行ファイルを ?inline で埋め込む'],
    ['fixtures/zexdoc/README.upstream.md', '小さいファイルは、何も付けなくても埋め込まれる'],
    ['helpers/fake-clock.ts', 'テストの道具'],
    ['fixtures/zexdoc/zexdoc.com', '別のアセットとして置く'],
    ['fixtures/zexdoc/zexdoc.com#x', '# を付ける'],
  ])('new URL("../tests/%s", import.meta.url) は止める（%s）', async (file) => {
    await expect(buildProbe(`console.log(new URL("../tests/${file}", import.meta.url));`)).rejects.toThrow(
      'tests/ の下のファイルは、ビルドに入れない',
    );
  });

  it.each([
    ['`../tests/fixtures/zexdoc/${name}`', '${ } を含む（Vite が glob の読み込みにする）'],
    ['`../tests/fixtures/zexdoc/${name}?inline`', '${ } と ?inline'],
    ["'/tests/fixtures/zexdoc/zexdoc.z80?inline'", '/ で始まる（根から）'],
  ])('new URL(%s, import.meta.url) も止める（%s）', async (literal) => {
    await expect(
      buildProbe(`const name = String(Date.now()); console.log(new URL(${literal}, import.meta.url));`),
    ).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });

  it('tests/ の外を指す new URL は、そのまま（アプリのファイル）', async () => {
    await expect(
      buildProbe('const name = "main.tsx"; console.log(new URL(`./ui/${name}`, import.meta.url), new URL("/src/ui/main.tsx", import.meta.url));'),
    ).resolves.toBeDefined();
  });

  it('tests/ の下を Worker にしても止める', async () => {
    await expect(
      buildProbe('new Worker(new URL("../tests/helpers/fake-clock.ts", import.meta.url), { type: "module" });'),
    ).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });

  it('CSS の url() で埋め込まれるものも止める', async () => {
    await expect(
      buildProbe(`import ${JSON.stringify(STYLE)};`, 'body { background: url(../tests/fixtures/zexdoc/README.upstream.md); }'),
    ).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });

  it('import.meta.glob で読み込むものも止める', async () => {
    await expect(
      buildProbe('console.log(import.meta.glob("../tests/fixtures/zexdoc/*.md", { eager: true, query: "?raw" }));'),
    ).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });

  it('読み込み（?raw）も止める', async () => {
    await expect(
      buildProbe('import text from "../tests/fixtures/zexdoc/zexdoc.z80?raw"; console.log(text);'),
    ).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });
});

describe('Worker のビルドでも、tests/ の下を止める', () => {
  type ForbidTestFiles = (root?: string) => Plugin;
  let made: string[] = [];

  afterEach(() => {
    for (const dir of made) {
      rmSync(dir, { recursive: true, force: true });
    }
    made = [];
  });

  /**
   * Worker が tests/ の下を読み込む、小さなプロジェクトを作る（Worker は別に組み立てられる）。
   * 一時フォルダーは、シンボリックリンクを通る場所のこともある（macOS の /var → /private/var）。
   * プラグインは、根の本当のパスとも比べる。
   */
  function workerProject(): string {
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-worker-'));
    made.push(root);
    const files: Record<string, string> = {
      'src/main.js': 'new Worker(new URL("./worker.js", import.meta.url), { type: "module" });',
      'src/worker.js': 'import { value } from "../tests/helper.js"; postMessage(value);',
      'tests/helper.js': 'export const value = 1;',
    };
    for (const [name, content] of Object.entries(files)) {
      const path = join(root, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    return root;
  }

  async function buildWorkerProject(inWorkerPlugins: boolean): Promise<unknown> {
    vi.resetModules();
    const { forbidTestFiles } = (await import('../../vite.config')) as { forbidTestFiles: ForbidTestFiles };
    const root = workerProject();
    return build({
      root,
      configFile: false,
      publicDir: false,
      logLevel: 'silent',
      plugins: [forbidTestFiles(root)],
      worker: { plugins: () => (inWorkerPlugins ? [forbidTestFiles(root)] : []) },
      build: { write: false, rolldownOptions: { input: join(root, 'src', 'main.js') } },
    });
  }

  it('設定の worker.plugins に入っている', async () => {
    const config = await loadConfig();
    const plugins = (config.worker?.plugins?.() ?? []).flat() as Plugin[];
    expect(plugins.map((plugin) => plugin.name)).toContain('z80-lens:forbid-test-files');
  });

  it('worker.plugins に入れれば、Worker が tests/ の下を読み込むと止める', async () => {
    await expect(buildWorkerProject(true)).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });

  it('plugins だけでは、Worker のビルドに効かない（worker.plugins が要る理由）', async () => {
    await expect(buildWorkerProject(false)).resolves.toBeDefined();
  });
});
