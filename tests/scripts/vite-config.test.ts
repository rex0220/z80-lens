import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { build } from 'vite';
import type { InlineConfig, Plugin, UserConfig } from 'vite';

// vite.config.ts の、公開する場所（docs/architecture.md S1-6 (a)）と、まとまりの分け方（S1-5 (d)）、
// tests/ の下をビルドに入れないこと（S1-6 (c)）。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** このプロジェクトのファイルシステムが、名前の大文字と小文字を区別しないか（macOS・Windows の既定）。 */
const CASE_INSENSITIVE = existsSync(join(ROOT, 'TESTS'));

/** `vite.config.ts` の forbidTestFiles。 */
type ForbidTestFiles = (root?: string) => Plugin[];

/** フォルダーへのシンボリックリンクを作る（Windows は、権限の要らない junction）。 */
function linkDirectory(target: string, link: string): void {
  symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
}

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

describe('LrexOS の著作権の表示（dist/lrexos-LICENSE.txt。docs/architecture.md S4b-3 (c)。4B1-M09）', () => {
  const LICENSE = readFileSync(join(ROOT, 'os', 'lrexos', 'LICENSE'));
  let made: string[] = [];

  afterEach(() => {
    for (const dir of made) {
      rmSync(dir, { recursive: true, force: true });
    }
    made = [];
  });

  /** 出したファイル（emitFile に渡したもの）を集め、`this.error` は投げる文脈で、generateBundle を呼ぶ。 */
  function generate(plugin: Plugin): unknown[] {
    const emitted: unknown[] = [];
    const context = {
      error: (message: string): never => {
        throw new Error(message);
      },
      emitFile: (file: unknown): string => {
        emitted.push(file);
        return 'id';
      },
    };
    const hook = plugin.generateBundle;
    const handler = typeof hook === 'function' ? hook : hook?.handler;
    if (handler === undefined) {
      throw new Error('generateBundle が無い');
    }
    (handler as (this: typeof context, options: unknown, bundle: unknown) => void).call(context, {}, {});
    return emitted;
  }

  it('設定の plugins に入っていて、ビルドのときだけ動く', async () => {
    const plugins = ((await loadConfig()).plugins ?? []).flat() as Plugin[];
    const plugin = plugins.find((each) => each.name === 'z80-lens:lrexos-license');
    expect(plugin?.apply).toBe('build');
  });

  it('os/lrexos/LICENSE の原文を、そのままのバイト列で、lrexos-LICENSE.txt として出す（third-party-licenses.md とは別）', async () => {
    const { LREXOS_LICENSE_FILE, lrexosLicense } = await import('../../vite.config');
    expect(LREXOS_LICENSE_FILE).toBe('lrexos-LICENSE.txt');
    const emitted = generate(lrexosLicense());
    expect(emitted).toEqual([{ type: 'asset', fileName: 'lrexos-LICENSE.txt', source: LICENSE }]);
  });

  it('LICENSE を読めなければ、ビルドを止める', async () => {
    const { lrexosLicense } = await import('../../vite.config');
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-lrexos-license-'));
    made.push(root);
    expect(() => generate(lrexosLicense(join(root, 'LICENSE')))).toThrow('LrexOS の LICENSE を読めない（lrexos-LICENSE.txt を出せない）');
  });

  it('実際の Vite のビルドでも、dist の頭に、原文とバイトで同じファイルを 1 つ出す（設定の plugins のまま）', async () => {
    const config = await loadConfig();
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-lrexos-license-'));
    made.push(root);
    const entry = join(root, 'src', 'main.js');
    mkdirSync(dirname(entry), { recursive: true });
    writeFileSync(entry, 'console.log(1);');
    const result = await build({
      root,
      configFile: false,
      publicDir: false,
      logLevel: 'silent',
      plugins: (config.plugins ?? []) as Plugin[],
      build: { write: false, rolldownOptions: { input: entry } },
    });
    const outputs = (Array.isArray(result) ? result : [result]) as {
      output: { type: 'chunk' | 'asset'; fileName: string; source?: string | Uint8Array }[];
    }[];
    const licenses = outputs.flatMap(({ output }) => output).filter((item) => item.fileName.endsWith('lrexos-LICENSE.txt'));
    expect(licenses.map((item) => [item.type, item.fileName])).toEqual([['asset', 'lrexos-LICENSE.txt']]);
    expect(Buffer.from(licenses[0]?.source ?? '').equals(LICENSE)).toBe(true);
  });
});

describe('まとまりの分け方', () => {
  it('5 つのまとまり', async () => {
    expect((await groups()).map((group) => group.name)).toEqual(['react', 'codemirror', 'asm80', 'tiny-basic', 'help']);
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
    ['/p/src/ui/i18n/help-ja.ts', 'help'],
    ['/p/src/ui/i18n/help-en.ts', 'help'],
    // Windows の区切り
    ['C:\\p\\node_modules\\react-dom\\index.js', 'react'],
    ['C:\\p\\src\\roms\\basic\\tiny-basic.ts', 'tiny-basic'],
    ['C:\\p\\src\\ui\\i18n\\help-ja.ts', 'help'],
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
    // 案内の文だけを分ける（形と引き方・決まり・画面は、アプリのまとまり）
    '/p/src/ui/i18n/help.ts',
    '/p/src/ui/model/help.ts',
    '/p/src/ui/panels/HelpDialog.tsx',
  ])('%s はアプリのまとまり（どのグループにも入らない）', async (id) => {
    expect(groupOf(await groups(), id)).toBeUndefined();
  });
});

describe('tests/ の下をビルドに入れない', () => {
  /** 2 つのプラグイン（先に走る files と、普通の順の urls）。 */
  async function forbid(root?: string): Promise<{ files: Plugin; urls: Plugin }> {
    vi.resetModules();
    const { forbidTestFiles } = (await import('../../vite.config')) as { forbidTestFiles: ForbidTestFiles };
    const [files, urls, ...rest] = forbidTestFiles(root);
    if (files === undefined || urls === undefined || rest.length > 0) {
      throw new Error('プラグインが 2 つではない');
    }
    return { files, urls };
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
    | {
        readonly type: 'asset';
        readonly fileName: string;
        readonly originalFileNames: readonly string[];
        readonly source?: string | Uint8Array;
      }
    | { readonly type: 'chunk'; readonly fileName: string; readonly moduleIds: readonly string[]; readonly code?: string };

  /** できあがったものを渡す（チャンクの中身は、書かなければ空）。フックは、関数でも `{ order, handler }` でも。 */
  function generateBundle(plugin: Plugin, ...outputs: Output[]): void {
    const bundle = Object.fromEntries(
      outputs.map((output) => [output.fileName, output.type === 'chunk' ? { code: '', ...output } : output]),
    );
    const hook = plugin.generateBundle;
    const handler = typeof hook === 'function' ? hook : hook?.handler;
    if (handler === undefined) {
      throw new Error('generateBundle が無い');
    }
    (handler as (this: typeof context, options: unknown, bundle: unknown) => void).call(context, {}, bundle);
  }

  function transform(plugin: Plugin, code: string, id: string): unknown {
    return (plugin.transform as (this: typeof context, code: string, id: string) => unknown).call(context, code, id);
  }

  it('読み込みを見るプラグインは設定の最初で、ほかより先に走る。new URL を見るプラグインは普通の順', async () => {
    const plugins = ((await loadConfig()).plugins ?? []).flat() as Plugin[];
    expect(plugins[0]?.name).toBe('z80-lens:forbid-test-files');
    expect(plugins[0]?.enforce).toBe('pre');
    // Vite が TypeScript を JavaScript にした後で、new URL のアセットを扱う前に走る（enforce が無い）。
    expect(plugins[1]?.name).toBe('z80-lens:forbid-test-urls');
    expect(plugins[1]?.enforce).toBeUndefined();
    // できあがったものは、Vite が index.html などを足した後で見る（S1-16）。
    const bundleHook = plugins[0]?.generateBundle;
    expect(typeof bundleHook === 'object' ? bundleHook.order : undefined).toBe('post');
  });

  it.each([
    join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com'),
    `${join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com')}?raw`,
    `${join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com')}?url`,
    join(ROOT, 'tests', 'helpers', 'fake-clock.ts'),
  ])('%s を読み込んだら止める', async (id) => {
    const { files: plugin } = await forbid();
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
    const { files: plugin } = await forbid();
    expect(load(plugin, id)).toBeNull();
  });

  it('new URL で置くアセット（load を通らない）も、元のファイルが tests/ の下なら止める', async () => {
    const { files: plugin } = await forbid();
    expect(() =>
      generateBundle(plugin, {
        type: 'asset',
        fileName: 'assets/zexdoc-abc.com',
        originalFileNames: ['tests/fixtures/zexdoc/zexdoc.com'],
      }),
    ).toThrow('tests/ の下のファイルは、ビルドに入れない: tests/fixtures/zexdoc/zexdoc.com（assets/zexdoc-abc.com）');
  });

  it('チャンクのモジュールが tests/ の下でも止める', async () => {
    const { files: plugin } = await forbid();
    const id = join(ROOT, 'tests', 'helpers', 'fake-clock.ts');
    expect(() =>
      generateBundle(plugin, { type: 'chunk', fileName: 'assets/index-abc.js', moduleIds: [join(ROOT, 'src', 'ui', 'main.tsx'), id] }),
    ).toThrow(`ビルドに入れない: ${id}（assets/index-abc.js）`);
  });

  it('アプリのものだけなら、そのまま', async () => {
    const { files: plugin } = await forbid();
    expect(() =>
      generateBundle(
        plugin,
        { type: 'asset', fileName: 'assets/index-abc.css', originalFileNames: ['index.html'] },
        { type: 'chunk', fileName: 'assets/index-abc.js', moduleIds: [join(ROOT, 'src', 'ui', 'main.tsx'), '\0rolldown/runtime.js'] },
      ),
    ).not.toThrow();
  });

  describe('できあがったものの Base64 の data: URL は、中身が tests/ の下のファイルと同じなら止める', () => {
    const FAKE_CLOCK = readFileSync(join(ROOT, 'tests', 'helpers', 'fake-clock.ts'));
    const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');
    const BLOCKED = 'tests/ の下のファイルは、ビルドに入れない: tests/helpers/fake-clock.ts の中身（data: URL）';

    it.each([
      ['JS のチャンク', 'chunk', `const u = "data:video/mp2t;base64,${base64(FAKE_CLOCK)}";`],
      ['CSS の url()', 'asset', `body{background:url(data:video/mp2t;base64,${base64(FAKE_CLOCK)})}`],
      ['CSS の url("…")', 'asset', `body{background:url("data:application/octet-stream;base64,${base64(FAKE_CLOCK)}")}`],
      ['mime の無いもの', 'chunk', `x='data:;base64,${base64(FAKE_CLOCK)}'`],
    ] as const)('%s', async (_label, type, text) => {
      const { files: plugin } = await forbid();
      const output: Output =
        type === 'chunk'
          ? { type, fileName: 'assets/index-abc.js', moduleIds: [join(ROOT, 'src', 'ui', 'main.tsx')], code: text }
          : { type, fileName: 'assets/index-abc.css', originalFileNames: ['index.html'], source: text };
      expect(() => generateBundle(plugin, output)).toThrow(`${BLOCKED}（${output.fileName}）`);
    });

    it.each([
      ['ほかの中身', base64(new TextEncoder().encode('ordinary asset'))],
      ['大きさは同じで、中身が 1 バイト違う', base64(FAKE_CLOCK.map((byte, index) => (index === 0 ? byte ^ 1 : byte)))],
      ['途中まで同じ', base64(FAKE_CLOCK.subarray(0, FAKE_CLOCK.length - 3))],
    ])('%s なら、そのまま', async (_label, text) => {
      const { files: plugin } = await forbid();
      expect(() =>
        generateBundle(
          plugin,
          { type: 'chunk', fileName: 'assets/index-abc.js', moduleIds: [], code: `"data:video/mp2t;base64,${text}"` },
          { type: 'asset', fileName: 'assets/index-abc.css', originalFileNames: [], source: `url(data:video/mp2t;base64,${text})` },
        ),
      ).not.toThrow();
    });

    it('data: が続く文字も、長さに比例する手間で探す（2 乗の手間なら、10 万回で 20 秒ほどかかる）', async () => {
      const { files: plugin } = await forbid();
      const started = performance.now();
      expect(() =>
        generateBundle(plugin, { type: 'chunk', fileName: 'a.js', moduleIds: [], code: `"${'data:'.repeat(100_000)}"` }),
      ).not.toThrow();
      expect(performance.now() - started).toBeLessThan(5_000);
    }, 60_000);

    it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
      'tests/ の下に読めないフォルダーがあれば、比べずに通さない（data: URL が無ければ、読まない）',
      async () => {
        const root = mkdtempSync(join(tmpdir(), 'z80-lens-locked-'));
        const locked = join(root, 'tests', 'locked');
        try {
          mkdirSync(locked, { recursive: true });
          writeFileSync(join(locked, 'x.bin'), 'x');
          chmodSync(locked, 0o000);
          const { files: plugin } = await forbid(root);
          expect(() =>
            generateBundle(plugin, { type: 'chunk', fileName: 'a.js', moduleIds: [], code: `"data:;base64,${base64(FAKE_CLOCK)}"` }),
          ).toThrow('tests/ の下を読めないので、中身を比べられない: ');
          expect(() => generateBundle(plugin, { type: 'chunk', fileName: 'a.js', moduleIds: [], code: 'console.log(1);' })).not.toThrow();
        } finally {
          if (existsSync(locked)) {
            chmodSync(locked, 0o755);
          }
          rmSync(root, { recursive: true, force: true });
        }
      },
    );

    it('tests/ が無い根では、何とも比べない', async () => {
      const root = mkdtempSync(join(tmpdir(), 'z80-lens-no-tests-'));
      try {
        const { files: plugin } = await forbid(root);
        expect(() =>
          generateBundle(plugin, { type: 'chunk', fileName: 'a.js', moduleIds: [], code: `"data:;base64,${base64(FAKE_CLOCK)}"` }),
        ).not.toThrow();
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
  });

  it('根がシンボリックリンクを通る場所でも、本当のパスの id を止める', async () => {
    const real = mkdtempSync(join(tmpdir(), 'z80-lens-real-'));
    const link = `${real}-link`;
    try {
      try {
        linkDirectory(real, link);
        const { files: plugin } = await forbid(link);
        expect(() => load(plugin, join(realpathSync(real), 'tests', 'x.ts'))).toThrow('ビルドに入れない');
        expect(() => load(plugin, join(link, 'tests', 'x.ts'))).toThrow('ビルドに入れない');
        expect(load(plugin, join(realpathSync(real), 'src', 'x.ts'))).toBeNull();
      } finally {
        rmSync(link, { force: true });
      }
    } finally {
      rmSync(real, { recursive: true, force: true });
    }
  });

  it('tests/ そのものが、根の外へのシンボリックリンクでも止める', async () => {
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-root-'));
    const outside = mkdtempSync(join(tmpdir(), 'z80-lens-outside-'));
    try {
      try {
        mkdirSync(join(root, 'src'));
        writeFileSync(join(root, 'src', 'x.ts'), '');
        writeFileSync(join(outside, 'helper.ts'), '');
        linkDirectory(outside, join(root, 'tests'));
        const { files: plugin } = await forbid(root);
        // Vite は本当のパス（根の外）で読む。
        expect(() => load(plugin, `${join(realpathSync(outside), 'helper.ts')}?raw`)).toThrow('ビルドに入れない');
        expect(() => load(plugin, join(root, 'tests', 'helper.ts'))).toThrow('ビルドに入れない');
        expect(() =>
          generateBundle(plugin, { type: 'chunk', fileName: 'a.js', moduleIds: [join(realpathSync(outside), 'helper.ts')] }),
        ).toThrow('ビルドに入れない');
        expect(load(plugin, join(realpathSync(root), 'src', 'x.ts'))).toBeNull();
      } finally {
        rmSync(join(root, 'tests'), { force: true });
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it.skipIf(!CASE_INSENSITIVE)('大文字と小文字を区別しないファイルシステムでは、TESTS/ も同じ tests/ として止める', async () => {
    const { files: plugin } = await forbid();
    const upper = join(ROOT, 'TESTS', 'fixtures', 'zexdoc', 'zexdoc.com');
    expect(() => load(plugin, `${upper}?raw`)).toThrow('ビルドに入れない');
    expect(() => load(plugin, join(ROOT, 'Tests', 'helpers', 'fake-clock.ts'))).toThrow('ビルドに入れない');
    expect(() =>
      generateBundle(plugin, { type: 'asset', fileName: 'a.com', originalFileNames: ['TESTS/fixtures/zexdoc/zexdoc.com'] }),
    ).toThrow('ビルドに入れない');
  });

  it('大文字と小文字を区別するファイルシステムでは、別のフォルダーの TESTS/ は止めない', async (test) => {
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-case-'));
    try {
      mkdirSync(join(root, 'tests'));
      // 区別しないファイルシステムなら、同じフォルダーになる（確かめられない）。
      test.skip(existsSync(join(root, 'TESTS')));
      mkdirSync(join(root, 'TESTS'));
      writeFileSync(join(root, 'TESTS', 'x.ts'), '');
      const { files: plugin } = await forbid(root);
      expect(load(plugin, join(root, 'TESTS', 'x.ts'))).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('new URL の行き先は、Vite と同じに、読み込み元の id（? から後ろも）のフォルダーから見る', async () => {
    const { urls: plugin } = await forbid();
    const code = 'new URL("../tests/helpers/fake-clock.ts", import.meta.url)';
    expect(() => transform(plugin, code, `${join(ROOT, 'src', 'probe.ts')}?worker_file&type=module`)).toThrow(
      'ビルドに入れない',
    );
    // ? の後ろの / も、Vite の path.dirname と path.resolve は、パスの区切りとして読む。
    expect(() =>
      transform(
        plugin,
        'new URL("./zexdoc.z80?inline", import.meta.url)',
        `${join(ROOT, 'src', 'probe.ts')}?x=/../../tests/fixtures/zexdoc/q`,
      ),
    ).toThrow('ビルドに入れない: new URL("./zexdoc.z80?inline", import.meta.url)');
    // 1 つ目の引数の ? の後ろの / も同じ。
    expect(() =>
      transform(plugin, 'new URL("./x?/../../tests/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url)', join(ROOT, 'src', 'probe.ts')),
    ).toThrow('ビルドに入れない');
    expect(transform(plugin, code.replace('../tests/', './tests/'), join(ROOT, 'src', 'probe.ts'))).toBeNull();
    expect(transform(plugin, 'console.log(import.meta.url);', join(ROOT, 'src', 'probe.ts'))).toBeNull();
  });

  it('\\ は、Vite と同じに / として読む（Windows でなくても）', async () => {
    const { urls: plugin } = await forbid();
    for (const url of [String.raw`..\\tests\\helpers\\fake-clock.ts`, String.raw`.\\..\\tests\\helpers\\fake-clock.ts`]) {
      expect(() => transform(plugin, `new URL("${url}", import.meta.url)`, join(ROOT, 'src', 'probe.ts'))).toThrow(
        'ビルドに入れない',
      );
    }
  });

  it('テンプレート文字列: ? より後ろにだけ ${} があれば、パスは決まっているので確かめる', async () => {
    const { urls: plugin } = await forbid();
    const probe = join(ROOT, 'src', 'probe.ts');
    expect(() =>
      transform(plugin, 'new URL(`../tests/fixtures/zexdoc/zexdoc.z80?inline&v=${version}`, import.meta.url)', probe),
    ).toThrow('ビルドに入れない: new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline&v=${version}", import.meta.url)');
    // ? より前に ${} があれば、Vite が import.meta.glob の読み込みにする（load で止まる）。
    expect(transform(plugin, 'new URL(`../tests/fixtures/zexdoc/${name}.z80?inline`, import.meta.url)', probe)).toBeNull();
    // ${} の中の ? は、区切りではない（Vite も {} の中は数えない）。
    expect(transform(plugin, 'new URL(`../tests/${a ? "x" : "y"}.z80`, import.meta.url)', probe)).toBeNull();
    expect(transform(plugin, 'new URL(`./ui/main.tsx?inline&v=${version}`, import.meta.url)', probe)).toBeNull();
  });

  it('? より前を読めないテンプレート文字列は、決まったパスとして確かめる（止める側）', async () => {
    const { urls: plugin } = await forbid();
    // コード全体も読めないので、Vite と同じ正規表現で探す。? より前の `\u{` は、テンプレート文字列として誤り。
    expect(() =>
      transform(plugin, 'new URL(`../tests/x\\u{?inline${1}`, import.meta.url)', join(ROOT, 'src', 'probe.ts')),
    ).toThrow('ビルドに入れない');
  });

  it.each([
    ['/ で始まる（根から）', '/tests/fixtures/zexdoc/zexdoc.z80?inline'],
    ['/ で始まる（tests/ の外）', '/src/ui/main.tsx'],
    // Windows の ROOT の \ は、/ に替えて書く（JSON.stringify が \\ にするので。Vite は、どちらも / として読む）。
    ['/@fs/', `/@fs/${ROOT.replaceAll('\\', '/')}tests/fixtures/zexdoc/zexdoc.z80?inline`],
    ['ファイルシステムの絶対パス', `${ROOT.replaceAll('\\', '/')}tests/fixtures/zexdoc/zexdoc.z80?inline`],
    ['./ の無い相対', 'tests/fixtures/zexdoc/zexdoc.z80?inline'],
    ['パッケージの名前', 'some-package/file.bin'],
    ['https:', 'https://example.test/x.png'],
  ])('./・../ で始まらない new URL は止める（%s）', async (_label, url) => {
    const { urls: plugin } = await forbid();
    expect(() => transform(plugin, `new URL(${JSON.stringify(url)}, import.meta.url)`, join(ROOT, 'src', 'probe.ts'))).toThrow(
      `new URL の 1 つ目の引数は、./ か ../ で始める（ほかの書き方は、Vite が読む場所を確かめられないので使わない）: new URL(${JSON.stringify(url)}, import.meta.url)`,
    );
  });

  it.each([
    ['data:', 'new URL("data:text/plain,x", import.meta.url)'],
    ['空', 'new URL("", import.meta.url)'],
    ['tests/ の外', 'new URL("./ui/main.tsx?inline", import.meta.url)'],
    ['名前が tests で始まるだけ', 'new URL("../tests-extra/x.png", import.meta.url)'],
  ])('アセットにならない・tests/ の外の new URL は、そのまま（%s）', async (_label, code) => {
    const { urls: plugin } = await forbid();
    expect(transform(plugin, code, join(ROOT, 'src', 'probe.ts'))).toBeNull();
  });

  it('無いファイルは、いちばん近くにある上のフォルダーの本当のパスで見る（Vite が拡張子を足して読むとき）', async () => {
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-near-'));
    try {
      try {
        mkdirSync(join(root, 'tests'));
        writeFileSync(join(root, 'tests', 'helper.ts'), '');
        // tests/ へのリンク（名前は tests で始まらない）。
        linkDirectory(join(root, 'tests'), join(root, 'link'));
        const { files, urls } = await forbid(root);
        expect(() => load(files, join(root, 'link', 'helper'))).toThrow('ビルドに入れない');
        expect(() => transform(urls, 'new URL("../link/helper?inline", import.meta.url)', join(root, 'src', 'x.ts'))).toThrow(
          'ビルドに入れない',
        );
        expect(load(files, join(root, 'src', 'missing', 'helper'))).toBeNull();
      } finally {
        rmSync(join(root, 'link'), { force: true });
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.each([
    ['括弧', 'new URL(("../tests/helpers/fake-clock.ts"), (import.meta.url))'],
    ['${} の無いテンプレート文字列', 'new URL(`../tests/helpers/fake-clock.ts`, import.meta.url)'],
    ['import.meta["url"]', 'new URL("../tests/helpers/fake-clock.ts", import.meta["url"])'],
    ['3 つ目の引数', 'new URL("../tests/helpers/fake-clock.ts", import.meta.url, 1)'],
    ['式の中', 'const f = () => [new URL("../tests/helpers/fake-clock.ts", import.meta.url)];'],
  ])('new URL を構文で探す（%s）', async (_label, code) => {
    const { urls: plugin } = await forbid();
    expect(() => transform(plugin, code, join(ROOT, 'src', 'probe.ts'))).toThrow(
      'ビルドに入れない: new URL("../tests/helpers/fake-clock.ts", import.meta.url)',
    );
  });

  it.each([
    ['行コメント', '// new URL("../tests/helpers/fake-clock.ts", import.meta.url)\nconsole.log(import.meta.url);'],
    ['ブロックコメント', '/* new URL("../tests/helpers/fake-clock.ts", import.meta.url) */ console.log(import.meta.url);'],
    ['文字', `console.log('new URL("../tests/helpers/fake-clock.ts", import.meta.url)');`],
    ['テンプレート文字列', 'console.log(`new URL("../tests/helpers/fake-clock.ts", import.meta.url)`);'],
    ['URL でない', 'new Link("../tests/helpers/fake-clock.ts", import.meta.url);'],
    ['import.meta.url でない', 'new URL("../tests/helpers/fake-clock.ts", location.href);'],
  ])('コメントや文字の中の new URL は、止めない（%s）', async (_label, code) => {
    const { urls: plugin } = await forbid();
    expect(transform(plugin, code, join(ROOT, 'src', 'probe.ts'))).toBeNull();
  });

  it('構文を読めなければ、Vite と同じ正規表現で探す（止める側）', async () => {
    const { urls: plugin } = await forbid();
    expect(() =>
      transform(plugin, 'new URL("../tests/helpers/fake-clock.ts", import.meta.url) +* ;', join(ROOT, 'src', 'probe.ts')),
    ).toThrow('ビルドに入れない');
  });

  it('Windows の区切りでも止める', async () => {
    const { files: plugin } = await forbid('C:\\p\\');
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

  /** `input` は入り口の id（`?` を付けたものも。中身は `entry`）。 */
  async function buildProbe(entry: string, style?: string, input: string = ENTRY): Promise<unknown> {
    const config = await loadConfig();
    const probe: Plugin = {
      name: 'publication-probe',
      enforce: 'pre',
      resolveId: (id) => (id === input || id === STYLE ? id : null),
      load: (id) => (id === input ? entry : id === STYLE ? (style ?? '') : null),
    };
    const inline: InlineConfig = {
      root: ROOT,
      configFile: false,
      publicDir: false,
      logLevel: 'silent',
      plugins: [...((config.plugins ?? []) as Plugin[]), probe],
      worker: config.worker,
      build: { write: false, rolldownOptions: { input } },
    };
    return build(inline);
  }

  const TESTS_BLOCKED = 'tests/ の下のファイルは、ビルドに入れない';
  const FORM_BLOCKED = 'new URL の 1 つ目の引数は、./ か ../ で始める';
  const ZEXDOC = join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.z80').replaceAll('\\', '/');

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
    ['`../tests/fixtures/zexdoc/zexdoc.z80?inline&v=${name}`', '? より後ろにだけ ${ }（パスは決まっている）'],
    [JSON.stringify(String.raw`..\tests\fixtures\zexdoc\zexdoc.z80?inline`), '\\ の区切り'],
    [JSON.stringify(String.raw`.\..\tests\fixtures\zexdoc\zexdoc.z80?inline`), '.\\ で始まる \\ の区切り'],
    ['"./x?/../../tests/fixtures/zexdoc/zexdoc.z80?inline"', '? の後ろの /../'],
  ])('new URL(%s, import.meta.url) も止める（%s）', async (literal) => {
    await expect(
      buildProbe(`const name = String(Date.now()); console.log(new URL(${literal}, import.meta.url));`),
    ).rejects.toThrow(TESTS_BLOCKED);
  });

  it('読み込み元の id の ? の後ろに /../ があっても止める（Vite はそこからのパスで読む）', async () => {
    await expect(
      buildProbe('console.log(new URL("./zexdoc.z80?inline", import.meta.url));', undefined, `${ENTRY}?x=/../../tests/fixtures/zexdoc/q`),
    ).rejects.toThrow(TESTS_BLOCKED);
  });

  it.each([
    ['/ で始まる（根から）', '/tests/fixtures/zexdoc/zexdoc.z80?inline'],
    ['/@fs/ と / 2 つ', `/@fs/${ZEXDOC}?inline`],
    ['/@fs と / 1 つ', `/@fs${ZEXDOC.startsWith('/') ? '' : '/'}${ZEXDOC}?inline`],
    ['ファイルシステムの絶対パス', `${ZEXDOC}?inline`],
    ['./ の無い相対', 'tests/fixtures/zexdoc/zexdoc.z80?inline'],
    ['tests/ の外でも', '/src/ui/main.tsx'],
  ])('./・../ で始まらない new URL は、組み立てを止める（%s）', async (_label, url) => {
    await expect(buildProbe(`console.log(new URL(${JSON.stringify(url)}, import.meta.url));`)).rejects.toThrow(FORM_BLOCKED);
  });

  it('tests/ の外を指す new URL は、そのまま（アプリのファイル）', async () => {
    await expect(
      buildProbe(
        'const name = "main.tsx"; console.log(new URL(`./ui/${name}`, import.meta.url), new URL(`./ui/main.tsx?inline&v=${name}`, import.meta.url), new URL("data:text/plain,x", import.meta.url));',
      ),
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

  it('CSS の url() に ?inline を付けて埋め込むもの（大きさの上限を見ない）も、中身で止める', async () => {
    await expect(
      buildProbe(`import ${JSON.stringify(STYLE)};`, 'body { background: url(../tests/fixtures/zexdoc/zexdoc.z80?inline); }'),
    ).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない: tests/fixtures/zexdoc/zexdoc.z80 の中身（data: URL）');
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

  // TypeScript を JavaScript にすると消える書き方（Vite は、消えた後の形で埋め込む）。
  it.each([
    ['1 つ目の引数の as string', 'new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline" as string, import.meta.url)'],
    ['2 つ目の引数の as string', 'new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url as string)'],
    ['satisfies', 'new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline" satisfies string, import.meta.url)'],
    ['引数の後ろのコメント', 'new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline" /* asset */, import.meta.url)'],
    ['import.meta.url の括弧', 'new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline", (import.meta.url))'],
    ['16 進のエスケープ', String.raw`new URL("../te\x73ts/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url)`],
    ['Unicode のエスケープ', String.raw`new URL("../\u0074ests/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url)`],
    ['小さいファイルと as string', 'new URL("../tests/fixtures/zexdoc/README.upstream.md" as string, import.meta.url)'],
  ])('%s でも止める', async (_label, expression) => {
    await expect(buildProbe(`console.log(${expression});`)).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });

  it.each([
    ['行コメント', '// new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url)\nconsole.log(1);'],
    ['ブロックコメント', '/* new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url) */ console.log(1);'],
    ['テンプレート文字列', 'console.log(`new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url)`);'],
    ['文字', `console.log('new URL("../tests/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url)');`],
  ])('%s の中の new URL では止めない（組み立てられる）', async (_label, code) => {
    await expect(buildProbe(code)).resolves.toBeDefined();
  });

  it.skipIf(!CASE_INSENSITIVE).each([
    ['new URL と ?inline', 'console.log(new URL("../TESTS/fixtures/zexdoc/zexdoc.z80?inline", import.meta.url));'],
    ['無いファイル（Vite が拡張子を足す）', 'console.log(new URL("../TESTS/helpers/fake-clock?inline", import.meta.url));'],
    ['?raw の読み込み', 'import text from "../TESTS/fixtures/zexdoc/zexdoc.z80?raw"; console.log(text);'],
    ['?url の読み込み', 'import url from "../Tests/fixtures/zexdoc/zexdoc.com?url"; console.log(url);'],
  ])('大文字と小文字を区別しないファイルシステムでは、TESTS/ と書いても止める（%s）', async (_label, code) => {
    await expect(buildProbe(code)).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });
});

describe('Worker のビルドでも、tests/ の下を止める', () => {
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
  function workerProject(worker: string): string {
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-worker-'));
    made.push(root);
    const files: Record<string, string> = {
      'src/main.js': 'new Worker(new URL("./worker.js", import.meta.url), { type: "module" });',
      'src/worker.js': worker,
      'tests/helper.js': 'export const value = 1;',
      'tests/data.txt': 'data',
    };
    for (const [name, content] of Object.entries(files)) {
      const path = join(root, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    return root;
  }

  /** Worker の中で読み込むもの（tests/ の下の JavaScript）と、new URL で埋め込むもの（tests/ の下の文字）。 */
  const WORKERS = {
    import: 'import { value } from "../tests/helper.js"; postMessage(value);',
    url: 'postMessage(String(new URL("../tests/data.txt?inline", import.meta.url)));',
  };

  async function buildWorkerProject(inWorkerPlugins: boolean, worker: string = WORKERS.import): Promise<unknown> {
    vi.resetModules();
    const { forbidTestFiles } = (await import('../../vite.config')) as { forbidTestFiles: ForbidTestFiles };
    const root = workerProject(worker);
    return build({
      root,
      configFile: false,
      publicDir: false,
      logLevel: 'silent',
      plugins: forbidTestFiles(root),
      worker: { plugins: () => (inWorkerPlugins ? forbidTestFiles(root) : []) },
      build: { write: false, rolldownOptions: { input: join(root, 'src', 'main.js') } },
    });
  }

  it('設定の worker.plugins に入っている', async () => {
    const config = await loadConfig();
    const plugins = (config.worker?.plugins?.() ?? []).flat() as Plugin[];
    expect(plugins.map((plugin) => plugin.name)).toEqual(['z80-lens:forbid-test-files', 'z80-lens:forbid-test-urls']);
  });

  it.each(Object.entries(WORKERS))('worker.plugins に入れれば、Worker が tests/ の下を使うと止める（%s）', async (_label, worker) => {
    await expect(buildWorkerProject(true, worker)).rejects.toThrow('tests/ の下のファイルは、ビルドに入れない');
  });

  it('plugins だけでは、Worker のビルドに効かない（worker.plugins が要る理由）', async () => {
    await expect(buildWorkerProject(false, WORKERS.import)).resolves.toBeDefined();
  });

  it('plugins だけでも、Worker に埋め込んだものは、本体のできあがったもの（Worker のファイル）の中身で止まる', async () => {
    await expect(buildWorkerProject(false, WORKERS.url)).rejects.toThrow(
      'tests/ の下のファイルは、ビルドに入れない: tests/data.txt の中身（data: URL）（assets/worker-',
    );
  });
});
