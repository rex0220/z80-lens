import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserConfig } from 'vite';

// vite.config.ts の、公開する場所（docs/architecture.md S1-6 (a)）と、まとまりの分け方（S1-5 (d)）。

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
