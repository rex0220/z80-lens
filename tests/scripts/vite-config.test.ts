import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Plugin, UserConfig } from 'vite';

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
