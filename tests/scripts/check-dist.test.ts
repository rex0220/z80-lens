import { spawnSync } from 'node:child_process';
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// scripts/check-dist.mjs（docs/architecture.md S1-6 (c)）。偽の dist を作って、確かめが空振りしないことを見る。
// Codex のレビュー（S1-11）で見つかった、すり抜けと誤検知の例も入れる。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = join(ROOT, 'scripts', 'check-dist.mjs');
const ZEXDOC_COM = readFileSync(join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com'));
const ZEXDOC_Z80 = readFileSync(join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.z80'));
const BSP_HELLO = readFileSync(join(ROOT, 'bsp', 'sdcc', 'examples', 'hello.ihx'));
const BSP_COUNTER = readFileSync(join(ROOT, 'bsp', 'sdcc', 'examples', 'counter.ihx'));
const CPM_OS = readFileSync(join(ROOT, 'os', 'cpm', 'build', 'zlos.ihx'));
const CPM_HELLO = readFileSync(join(ROOT, 'os', 'cpm', 'build', 'hello.ihx'));

const LREXOS_IHX = readFileSync(join(ROOT, 'os', 'lrexos', 'lrexos.ihx'));
const LREXOS_ROOTFS = readFileSync(join(ROOT, 'os', 'lrexos', 'rootfs.json'));
const LREXOS_LICENSE = readFileSync(join(ROOT, 'os', 'lrexos', 'LICENSE'));

/** OS のイメージを、文字として持つ JavaScript（`?raw` で入ったときの形）。 */
const OS_MODULE = `const hex = ${JSON.stringify(CPM_OS.toString('latin1'))};export{hex};`;

/** lrexos モードの部品を、文字として持つ JavaScript（src/roms/lrexos/ が `?raw` で読んだときの形）。 */
const LREXOS_OS_MODULE = `const osHex = ${JSON.stringify(LREXOS_IHX.toString('latin1'))};export{osHex};`;
const LREXOS_FS_MODULE = `const initialFsText = ${JSON.stringify(LREXOS_ROOTFS.toString('utf8'))};export{initialFsText};`;
const LREXOS_MODULE = `const osHex = ${JSON.stringify(LREXOS_IHX.toString('latin1'))};const initialFsText = ${JSON.stringify(LREXOS_ROOTFS.toString('utf8'))};export{osHex,initialFsText};`;

/** src/hostfs/ の実装の目印（scripts/check-dist.mjs の HOSTFS_MARKER）。 */
const HOSTFS_MARKER = 'This HostFS is already connected to a board';

/** HostFS のサービスを持つ JavaScript（lrexos モードを選んだときに読む、組み立ての部品の形）。 */
const HOSTFS_MODULE = `class HostFsCore{connect(link){if(this.link!==void 0)throw new Error(${JSON.stringify(HOSTFS_MARKER)});this.link=link}}export{HostFsCore};`;

const INDEX_HTML = (base: string) => `<!doctype html>
<html lang="en">
  <head>
    <script type="module" crossorigin src="${base}assets/index-abc.js"></script>
    <link rel="modulepreload" crossorigin href="${base}assets/react-abc.js">
    <link rel="stylesheet" crossorigin href="${base}assets/index-abc.css">
    <link rel="canonical" href="https://example.test/">
  </head>
  <body><div id="root"></div></body>
</html>
`;

/** ライセンスの表記（主なライブラリの見出しがあるもの）。 */
const LICENSES = `# Licenses

## @asm80/core - 1.3.0 (MIT)

MIT License

## @codemirror/view - 6.44.3 (MIT)

MIT License

## react-dom - 19.3.1 (MIT)

MIT License

## react - 19.3.1 (MIT)

MIT License
`;

let made: string[] = [];

afterEach(() => {
  for (const dir of made) {
    rmSync(dir, { recursive: true, force: true });
  }
  made = [];
});

/**
 * 偽の dist を作る。`files` は、足すか上書きするファイル（null なら作らない）。
 * CP/M モードの OS は、後から読むファイル（`assets/cpm-abc.js`。どこからも読まれない）に 1 つ置いてある。
 * lrexos モードの部品（OS のイメージと初期 FS）と HostFS のサービスも、後から読むファイル（`assets/lrexos-abc.js`・
 * `assets/lrexos-kit-abc.js`）に置いてある。LrexOS の著作権の表示（`lrexos-LICENSE.txt`）は、原文のまま。
 * dist は、テストだけの一時フォルダーの中の `dist`（`../` で始まる名前は、その一時フォルダーに置く）。
 */
function fakeDist(files: Record<string, string | Buffer | null> = {}, base = '/'): string {
  const root = mkdtempSync(join(tmpdir(), 'z80-lens-dist-'));
  made.push(root);
  const dir = join(root, 'dist');
  const all: Record<string, string | Buffer | null> = {
    'index.html': INDEX_HTML(base),
    'third-party-licenses.md': LICENSES,
    'lrexos-LICENSE.txt': LREXOS_LICENSE,
    'assets/index-abc.js': 'console.log("Z80 Lens");',
    'assets/react-abc.js': 'export const react = 1;',
    'assets/index-abc.css': 'body{color:#f8f8f2}',
    'assets/cpm-abc.js': OS_MODULE,
    'assets/lrexos-abc.js': LREXOS_MODULE,
    'assets/lrexos-kit-abc.js': HOSTFS_MODULE,
    ...files,
  };
  for (const [name, content] of Object.entries(all)) {
    if (content !== null) {
      const path = join(dir, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
  }
  return dir;
}

function run(...args: string[]) {
  return runScript(SCRIPT, ...args);
}

/** `script`（確かめの道具。写したものも）を動かす。 */
function runScript(script: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 10_000 });
  // 時間切れや起動の失敗を、終わりの値 1 と取り違えない。
  expect(result.error).toBeUndefined();
  expect(result.signal).toBeNull();
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** `/z80-lens/` に置く偽の dist。`head` は、index.html の head の中身。 */
function distWithHead(head: string, files: Record<string, string | Buffer | null> = {}): string {
  return fakeDist(
    {
      'index.html': `<!doctype html><html><head>${head}</head><body><div id="root"></div></body></html>`,
      ...files,
    },
    '/z80-lens/',
  );
}

/** `head` の index.html の dist を、`/z80-lens/` で確かめる。 */
function checkHead(head: string, files: Record<string, string | Buffer | null> = {}) {
  return run(distWithHead(head, files), '--base', '/z80-lens/');
}

const MODULE = '<script type="module" crossorigin src="/z80-lens/assets/index-abc.js"></script>';
const STYLE = '<link rel="stylesheet" href="/z80-lens/assets/index-abc.css">';

describe('check-dist', () => {
  it('問題が無ければ 0 で終わる', () => {
    const result = run(fakeDist());
    expect(result).toMatchObject({ status: 0, stderr: '' });
    expect(result.stdout).toContain('問題なし（9 ファイル、公開する場所 /）');
  });

  it('--base の下に置いたビルドも、その場所で確かめる', () => {
    const result = run(fakeDist({}, '/z80-lens/'), '--base', '/z80-lens/');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('公開する場所 /z80-lens/');
  });

  it.each([
    ['zexdoc', 'const name = "zexdoc.com";'],
    ['zexdoc', 'ZEXDOC'],
    ['zexall', 'ZexAll'],
    ['instruction set exerciser', "'Z80 instruction set exerciser'"],
    ['instruction exerciser', 'Z80 instruction exerciser$'],
    ['cringle', 'Copyright (C) 1994  Frank D. Cringle'],
  ])('文字「%s」があれば 1（%j）', (marker, content) => {
    const result = run(fakeDist({ 'assets/index-abc.js': `console.log(1);${content}` }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`index-abc.js: 「${marker}」がある（ZEXDOC に関連する目印。`);
  });

  it('ファイルの名前に目印があっても 1（フォルダーの中も見る）', () => {
    const result = run(fakeDist({ 'assets/fixtures/zexdoc.bin': 'x' }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('zexdoc.bin: 「zexdoc」がある');
  });

  it('zexdoc.com のバイト列がそのまま入っていれば 1', () => {
    const embedded = Buffer.concat([Buffer.from('prefix'), ZEXDOC_COM.subarray(0, 200), Buffer.from('suffix')]);
    const result = run(fakeDist({ 'assets/blob.bin': embedded }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('blob.bin: zexdoc.com のバイト列がある');
  });

  it.each([0, 1, 2])('zexdoc.com を Base64 にしたものが入っていれば 1（先頭に %i バイト足して、区切りをずらす）', (pad) => {
    const shifted = Buffer.concat([Buffer.alloc(pad, 0x55), ZEXDOC_COM]);
    for (const encoding of ['base64', 'base64url'] as const) {
      const result = run(fakeDist({ 'assets/index-abc.js': `const rom = "${shifted.toString(encoding)}";` }));
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/index-abc\.js: zexdoc\.com の Base64(?:URL)?（ずれ [012]）がある/);
    }
  });

  it.each([
    ['__sfr __at 0x00 uart_data', '__sfr __at 0x00 UART_DATA;'],
    ['uart_print', 'void uart_print(const char *text);'],
    ['vram_plot', '        vram_plot(x, y, 1);'],
    ['vram_plot', 'DEF _vram_plot 0x1D0'],
    ['vram_clear', 'void vram_clear(void);'],
    ['gsinit_compiler', 'jr z, gsinit_compiler'],
    ['hello from sdcc on z80 lens', '"Hello from SDCC on Z80 Lens!\\n"'],
    ['sdcc bsp for z80 lens', '# SDCC BSP for Z80 Lens'],
  ])('BSP の文字「%s」があれば 1（%j。S2c1-12）', (marker, content) => {
    const result = run(fakeDist({ 'assets/index-abc.js': `console.log(1);${JSON.stringify(content)}` }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`index-abc.js: 「${marker}」がある（SDCC の BSP の目印。`);
  });

  it.each([
    ['z80_get_board_spec', "server.registerTool('z80_get_board_spec', {})"],
    ['z80_assemble', '{"name":"z80_assemble"}'],
    ['z80_load_program', 'z80_load_program'],
    ['z80_reset', 'Z80_RESET'],
    ['z80_step', 'mcp__z80-lens__z80_step'],
    ['z80_run', 'z80_run'],
    ['z80_get_state', 'z80_get_state'],
    ['z80_input', 'z80_input'],
    ['z80_history', 'z80_history'],
    ['z80_build_share_url', 'z80_build_share_url'],
    ['@modelcontextprotocol', '//#region node_modules/@modelcontextprotocol/server/dist/index.mjs'],
    ['dist-mcp', 'const out = "DIST-MCP";'],
  ])('ローカル MCP サーバーの文字「%s」があれば 1（%j。語の一部でも。S2c2-6）', (marker, content) => {
    const result = run(fakeDist({ 'assets/index-abc.js': `console.log(1);${JSON.stringify(content)}` }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`index-abc.js: 「${marker}」がある（ローカル MCP サーバーの目印。`);
  });

  it('ローカル MCP サーバーの組み立てたファイルの名前が dist に入っていれば 1', () => {
    const result = run(fakeDist({ 'dist-mcp/z80-lens-mcp.mjs': 'export {};' }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('z80-lens-mcp.mjs: 「dist-mcp」がある（ローカル MCP サーバーの目印。');
  });

  it('BSP のサンプルの .ihx が、文字（?raw）・別のファイル（?url）として入っていれば 1', () => {
    const raw = run(fakeDist({ 'assets/index-abc.js': `const hex = ${JSON.stringify(BSP_HELLO.toString('latin1'))};` }));
    expect(raw.status).toBe(1);
    expect(raw.stderr).toContain('index-abc.js: examples/hello.ihx のバイト列がある（SDCC の BSP の目印。');
    const asset = run(fakeDist({ 'assets/counter-abc.ihx': BSP_COUNTER }));
    expect(asset.status).toBe(1);
    expect(asset.stderr).toContain('counter-abc.ihx: examples/counter.ihx のバイト列がある');
  });

  it.each([0, 1, 2])('BSP のサンプルの .ihx を Base64 にしたもの（data: URL）が入っていれば 1（先頭に %i バイト足して、区切りをずらす）', (pad) => {
    const shifted = Buffer.concat([Buffer.alloc(pad, 0x0A), BSP_HELLO]);
    const result = run(fakeDist({ 'assets/index-abc.css': `a{background:url(data:text/plain;base64,${shifted.toString('base64')})}` }));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/index-abc\.css: examples\/hello\.ihx の Base64（ずれ [012]）がある/);
  });

  /** git が持つ BSP のファイル（bsp/sdcc/ からの道筋。`.gitignore` は除く）。 */
  function trackedBspFiles(): string[] {
    const result = spawnSync('git', ['ls-files', '-z', '--', 'bsp/sdcc'], { cwd: ROOT, encoding: 'utf8' });
    if (result.error !== undefined) {
      throw result.error;
    }
    expect(result.status, `git ls-files が失敗した（git の無いソースでは、この確かめは通らない）: ${result.stderr}`).toBe(0);
    return result.stdout
      .split('\0')
      .filter((path) => path !== '' && path !== 'bsp/sdcc/.gitignore')
      .map((path) => path.slice('bsp/sdcc/'.length));
  }

  it('git が持つ BSP のファイルのどれでも、文字（?raw）・別のファイル（?url）・Base64（data: URL。3 通りのずれ）で入っていれば見つける（2 回目の再レビューの M-1）', () => {
    const names = trackedBspFiles();
    expect(names).toEqual(expect.arrayContaining(['Makefile', 'check-rom.awk', 'z80lens.h', 'examples/counter.c']));
    const files: Record<string, string | Buffer> = {};
    names.forEach((name, index) => {
      const content = readFileSync(join(ROOT, 'bsp', 'sdcc', name));
      files[`assets/raw-${index}.js`] = `export default ${JSON.stringify(content.toString('utf8'))};`;
      files[`assets/copy-${index}.bin`] = content;
      for (const pad of [0, 1, 2]) {
        const shifted = Buffer.concat([Buffer.alloc(pad, 0x0A), content]);
        files[`assets/base64-${index}-${pad}.css`] = `a{background:url(data:application/octet-stream;base64,${shifted.toString('base64')})}`;
      }
    });
    const result = run(fakeDist(files));
    expect(result.status).toBe(1);
    // 偽の dist のファイルごとの、BSP の目印（問題の行の頭の名前と、目印の名前）。
    const found = new Map<string, string[]>();
    for (const line of result.stderr.split('\n')) {
      const match = /^- (\S+): (.+)がある（SDCC の BSP の目印。/.exec(line);
      if (match?.[1] !== undefined && match[2] !== undefined) {
        found.set(match[1], [...(found.get(match[1]) ?? []), match[2]]);
      }
    }
    // 文字（?raw）は、どの目印でもよい（窓がそのままの文字で残らないファイルは、BSP の語で見つける）。
    // 別のファイルと Base64 は、そのファイル自身の目印で見つかること。ほかのファイルの目印（同じ行のある .noi など）
    // だけで見つかったのでは、目印の一覧（BSP_FILES）が git の持つものと食い違っても分からない（3 回目の再レビューの
    // Major-1）。見落としたものは、偽の dist の名前と、元の BSP のファイルの名前で示す。
    const missing = Object.keys(files)
      .map((path) => ({ path, name: names[Number(/-(\d+)/.exec(path)?.[1])] ?? '' }))
      .filter(({ path, name }) => {
        const labels = found.get(path) ?? [];
        if (path.endsWith('.js')) {
          return labels.length === 0;
        }
        const own = path.endsWith('.bin') ? `${name} のバイト列` : `${name} の Base64（ずれ `;
        return !labels.some((label) => label.startsWith(own));
      })
      .map(({ path, name }) => `${path}（${name}）`);
    expect(missing).toEqual([]);
  });

  /** 偽の dist に `content` だけを入れて、BSP の目印の名前を返す。 */
  function bspLabels(content: string | Buffer): { readonly status: number | null; readonly labels: string[] } {
    const result = run(fakeDist({ 'assets/unrelated.bin': content }));
    const labels = result.stderr
      .split('\n')
      .map((line) => /^- assets\/unrelated\.bin: (.+)がある（SDCC の BSP の目印。/.exec(line)?.[1])
      .filter((label) => label !== undefined);
    return { status: result.status, labels };
  }

  // SDCC が書く記号の一覧の、どのプログラムにもある行（3 回目の再レビューの Minor-1）。
  const GENERIC_NOI = ['DEF .__.ABS. 0x0', 'DEF l__BSEG 0x0', 'DEF l__BSS 0x0', 'DEF l__CABS 0x0', 'DEF l__DABS 0x0', 'DEF _main 0x1C1', 'LOAD examples/other.ihx', ''].join('\n');

  it.each([
    ['そのまま', Buffer.from(GENERIC_NOI)],
    ['Base64', Buffer.from(GENERIC_NOI).toString('base64')],
    ['16 進の文字', Buffer.from(GENERIC_NOI).toString('hex')],
  ])('SDCC の記号の一覧の、どのプログラムにもある行だけ（%s）なら、BSP の目印にしない（3 回目の再レビューの Minor-1）', (_label, content) => {
    expect(bspLabels(content)).toEqual({ status: 0, labels: [] });
  });

  // どの SDCC のプログラムにもある書き方と記号（4 回目の再レビューの Minor-2。前は `s__initializer`・`__sfr __at` の
  // 語の目印に当たった）。ほかのポートの番地の `__sfr __at`、起動コードのリンカの記号、記号の一覧の行。
  const GENERIC_SDCC = [
    '__sfr __at 0x10 PORT_A;',
    '__sfr __at 0x00 SERIAL_DATA;',
    '\t.globl\ts__INITIALIZER',
    '\tld\thl, #s__INITIALIZER',
    'DEF l__INITIALIZER 0x3',
    'DEF s__INITIALIZER 0x220',
    'DEF s__INITIALIZED 0x4000',
    'DEF _main 0x190',
    'LOAD examples/timer.ihx',
    '',
  ].join('\n');

  it.each([
    ['そのまま', Buffer.from(GENERIC_SDCC)],
    ['?raw の文字', `export default ${JSON.stringify(GENERIC_SDCC)};`],
    ['CRLF', Buffer.from(GENERIC_SDCC.replaceAll('\n', '\r\n'))],
  ])('どの SDCC のプログラムにもある書き方と記号だけ（%s）なら、BSP の目印にしない（4 回目の再レビューの Minor-2）', (_label, content) => {
    expect(bspLabels(content)).toEqual({ status: 0, labels: [] });
  });

  // 語の目印と、名前の一部だけが同じ、別の名前（5 回目の再レビューの Minor-2）。
  const OTHER_NAMES = [
    '__sfr __at 0x00 UART_DATA_READY;',
    '__sfr __at 0x00 UART_DATA2;',
    'gsinit_compiler2:',
    'other_gsinit_compiler:',
    '\tcall\tgsinit_compiler_helper',
    '',
  ].join('\n');

  it.each([
    ['n', String.raw`x\ngsinit_compiler:`],
    ['r', String.raw`x\rgsinit_compiler:`],
    ['t', String.raw`x\tgsinit_compiler:`],
    ['n（文字の \\ が 2 つ）', String.raw`x\\ngsinit_compiler:`],
    ['n（ファイルの頭）', String.raw`\ngsinit_compiler:`],
  ])('?raw の文字の、文字の \\ と %s で始まる別の名前は、語の目印にしない（6 回目の再レビューの Minor-2）', (_label, text) => {
    expect(bspLabels(JSON.stringify(text))).toEqual({ status: 0, labels: [] });
  });

  it.each([
    ['そのまま', Buffer.from(OTHER_NAMES)],
    ['?raw の文字', `export default ${JSON.stringify(OTHER_NAMES)};`],
    ['CRLF の ?raw の文字', `export default ${JSON.stringify(OTHER_NAMES.replaceAll('\n', '\r\n'))};`],
  ])('語の目印と名前の一部だけが同じ、別の名前（%s）は、BSP の目印にしない', (_label, content) => {
    expect(bspLabels(content)).toEqual({ status: 0, labels: [] });
  });

  it.each([
    ['行の頭のラベル（?raw の文字の \\n の後ろ）', JSON.stringify('\tret\ngsinit_compiler:\n'), 'gsinit_compiler'],
    ['タブの後ろ（?raw の文字の \\t の後ろ）', JSON.stringify('\tjp\tgsinit_compiler\n'), 'gsinit_compiler'],
    ['CRLF の行の頭（?raw の文字の \\r\\n の後ろ）', JSON.stringify('\tret\r\ngsinit_compiler:\r\n'), 'gsinit_compiler'],
    // CR だけの改行と、文字の `\` の後ろの本物の改行（6 回目の再レビューの Minor-2・Minor-4）。
    ['CR だけの行の頭（?raw の文字の \\r の後ろ）', JSON.stringify('\tret\rgsinit_compiler:\r'), 'gsinit_compiler'],
    ['文字の \\ の後ろの改行の後ろ', JSON.stringify('x\\\ngsinit_compiler:'), 'gsinit_compiler'],
    ['ファイルの頭の \\n の後ろ', JSON.stringify('\ngsinit_compiler:').slice(1), 'gsinit_compiler'],
    ['大文字', 'GSINIT_COMPILER:', 'gsinit_compiler'],
    ['ファイルの終わり', 'jr z, gsinit_compiler', 'gsinit_compiler'],
    [
      'ポートの定め（?raw の文字の \\n の後ろ）',
      JSON.stringify('#include <stdint.h>\n__sfr __at 0x00 UART_DATA;\n'),
      '__sfr __at 0x00 uart_data',
    ],
  ])('語の目印は、%s でも見つける', (_label, content, marker) => {
    expect(bspLabels(content)).toEqual({ status: 1, labels: [`「${marker}」`] });
  });

  it.each([
    ['hello', 'counter'],
    ['counter', 'hello'],
  ])('examples/%s.noi を、examples/%s.noi の目印と取り違えない（記号の一覧の終わりは、ファイルごとに違う）', (own, other) => {
    const { status, labels } = bspLabels(readFileSync(join(ROOT, 'bsp', 'sdcc', 'examples', `${own}.noi`)));
    expect(status).toBe(1);
    expect(labels).toContain(`examples/${own}.noi のバイト列`);
    expect(labels.filter((label) => label.startsWith(`examples/${other}.noi`))).toEqual([]);
  });

  it.each(['index.html', 'third-party-licenses.md'])('%s が無ければ 1', (name) => {
    const result = run(fakeDist({ [name]: null }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${name} が無い`);
  });

  it('index.html が、--base と違う場所を読んでいれば 1（/ でビルドして /z80-lens/ に公開する、など）', () => {
    const result = run(fakeDist({}, '/'), '--base', '/z80-lens/');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: /assets/index-abc.js が、公開する場所 /z80-lens/ の下にない');
  });

  it('index.html が読むファイルが dist に無ければ 1', () => {
    const result = run(fakeDist({ 'assets/react-abc.js': null }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: /assets/react-abc.js が dist の中に無い');
    expect(result.stderr).not.toContain('index-abc.js が dist');
  });

  it('index.html が何も読んでいなければ 1（確かめの空振りを防ぐ）', () => {
    const result = run(fakeDist({ 'index.html': '<!doctype html><a href="https://example.test/">x</a>' }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('読むファイル（script の src・link の href）が 1 つも無い');
  });

  it('フォルダーが無ければ 1', () => {
    const result = run(join(tmpdir(), 'z80-lens-no-such-dist'));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('というフォルダーが無い');
  });

  it.each(['z80-lens/', '/z80-lens', '', '//cdn.test/', '/z80-lens/../', '/z80-lens/./', '/z80-lens/?x=/', '/z80-lens/#f/', '/a b/', '/%2e%2e/'])(
    '--base が正しいパスでなければ 1（%j）',
    (base) => {
      const result = run(fakeDist({}, base.startsWith('/') ? base : '/'), '--base', base);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('--base は / で始まり / で終わる');
      expect(result.stdout).toBe('');
    },
  );

  it('確かめるフォルダーを 2 つ渡したら 1（黙って 1 つ目だけを見ない）', () => {
    const result = run(fakeDist(), fakeDist());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('確かめるフォルダーは 1 つだけ');
  });

  it('知らない引数は 1（理由を出す）', () => {
    const result = run(fakeDist(), '--bsae', '/z80-lens/');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('引数を読めない');
  });

  it('見つけたものを、すべて出す', () => {
    const result = run(fakeDist({ 'assets/index-abc.js': 'zexdoc cringle', 'third-party-licenses.md': null }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('問題が 3 件');
  });
});

describe('index.html が読むファイルの場所', () => {
  it.each([
    ['/z80-lens/../package.json', '親のフォルダー（dist の外）'],
    ['/z80-lens/assets/../../outside.js', '途中を戻って dist の外'],
    ['/z80-lens/../outside.js?v=1#main', '? と # を付けて dist の外'],
    ['/z80-lens/%2e%2e/outside.js', '%2e%2e で dist の外'],
  ])('%s（%s）は 1', (url) => {
    const result = checkHead(`${MODULE}${STYLE}<script src="${url}"></script>`, { '../outside.js': 'x' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`index.html: ${url} が、公開する場所 /z80-lens/ の下にない`);
  });

  it.each([
    ['/z80-lens/assets/', 'フォルダー'],
    ['/z80-lens/', '公開する場所そのもの'],
    ['/z80-lens/assets//index-abc.js', '空の区切り'],
    ['/z80-lens/assets%2Findex-abc.js', '%2F で区切りを隠す'],
  ])('%s（%s）は、ファイルを指していないので 1', (url) => {
    const result = checkHead(`${MODULE}${STYLE}<script src="${url}"></script>`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`index.html: ${url} が、ファイルを指していない`);
  });

  it('普通のファイルに付いた ? と # はよい。相対の URL も、公開する場所から読む', () => {
    const result = run(
      distWithHead(`
        <script type="module" src="/z80-lens/assets/index-abc.js?v=1#app"></script>
        <link rel="stylesheet" href="assets/index-abc.css#theme">
        <link rel="modulepreload" href="./assets/react-abc.js?cache=2">
      `),
      '--base',
      '/z80-lens/',
    );
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('dist の中のシンボリックリンクは 1（中は読まない）', () => {
    const dir = distWithHead(`${MODULE}${STYLE}`);
    symlinkSync(join(ROOT, 'package.json'), join(dir, 'assets', 'linked.js'));
    const result = run(dir, '--base', '/z80-lens/');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${join('assets', 'linked.js')}: 普通のファイルでない`);
  });

  it('読むファイルがシンボリックリンクなら 1', () => {
    const dir = distWithHead(`${MODULE}${STYLE}<link rel="modulepreload" href="/z80-lens/assets/linked.js">`);
    symlinkSync(join(dir, 'assets', 'react-abc.js'), join(dir, 'assets', 'linked.js'));
    const result = run(dir, '--base', '/z80-lens/');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: /z80-lens/assets/linked.js が dist の中に無い（普通のファイルとして。');
  });

  it('名前の大文字と小文字が違えば 1（大文字と小文字を区別しないファイルシステムでも）', () => {
    const result = checkHead(`<script type="module" src="/z80-lens/assets/INDEX-abc.js"></script>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'index.html: /z80-lens/assets/INDEX-abc.js が dist の中に無い（普通のファイルとして。名前は大文字と小文字まで同じに）',
    );
  });

  it.each([
    '//a.pages.invalid/z80-lens/assets/index-abc.js',
    'https://a.pages.invalid/z80-lens/assets/index-abc.js',
    'HTTPS://B.PAGES.INVALID/z80-lens/assets/index-abc.js',
    'https://b.pages.invalid:443/z80-lens/assets/index-abc.js',
  ])('確かめに使う仮の起点を書いた URL も、ほかのサイトとして 1: %s', (url) => {
    const result = checkHead(`${MODULE}${STYLE}<script src="${url}"></script>`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`index.html: ${url} は、ほかのサイトなどにある`);
  });
});

describe('index.html の読み方', () => {
  it.each([
    "<script src='/z80-lens/missing.js'></script>",
    '<script SRC="/z80-lens/missing.js"></script>',
    '<script src = "/z80-lens/missing.js"></script>',
    '<script src=/z80-lens/missing.js></script>',
    "<link rel='modulepreload' href='/z80-lens/missing.js'>",
    '<link rel="modulepreload" HREF="/z80-lens/missing.js">',
    '<LINK REL="Stylesheet" href = "/z80-lens/missing.css">',
    '<link rel="preload icon" href="/z80-lens/missing.png">',
  ])('引用符・大文字・空白の書き方によらず、読むファイルを確かめる: %s', (tag) => {
    const result = checkHead(`${MODULE}${STYLE}${tag}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/index\.html: \/z80-lens\/missing\.(?:js|css|png) が dist の中に無い/);
  });

  it('一重の引用符だけで書いた HTML もよい', () => {
    const result = run(
      distWithHead(
        "<script type='module' src='/z80-lens/assets/index-abc.js'></script><link rel='stylesheet' href='/z80-lens/assets/index-abc.css'>",
      ),
      '--base',
      '/z80-lens/',
    );
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it.each([
    '<!-- <script src="/z80-lens/deleted.js"></script> -->',
    '<div data-src="/z80-lens/not-a-resource.js"></div>',
    '<div data-href="/z80-lens/not-a-resource.css"></div>',
    '<a href="/z80-lens/missing.html">x</a>',
    '<link rel="canonical" href="https://example.test/">',
    '<script>document.write(\'<script src="/z80-lens/inline.js"></scr\' + \'ipt>\');</script>',
  ])('読み込みを伴わない書き方は見ない: %s', (text) => {
    const result = checkHead(`${MODULE}${STYLE}${text}`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it.each([
    '<script src="https://example.test/app.js"></script>',
    '<script src="http://example.test/app.js"></script>',
    '<script src="//example.test/app.js"></script>',
    '<script src="/\\example.test/app.js"></script>',
    '<link rel="modulepreload" href="https://example.test/a.js">',
    '<link rel="stylesheet" href="https://example.test/a.css">',
    '<link rel="icon" href="data:image/png;base64,AAAA">',
  ])('ほかのサイトなどのものを読めば 1: %s', (tag) => {
    const result = checkHead(`${MODULE}${STYLE}${tag}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('は、ほかのサイトなどにある');
  });

  it('URL として読めないもの、% の後ろが壊れたものは 1', () => {
    const result = checkHead(
      `${MODULE}${STYLE}<script src="http://[broken/app.js"></script><script src="/z80-lens/assets/%E0%A4%A.js"></script>`,
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: http://[broken/app.js を、URL として読めない');
    expect(result.stderr).toContain('index.html: /z80-lens/assets/%E0%A4%A.js のパスを読めない');
  });

  it('モジュールのスクリプトが無ければ 1（CSS と modulepreload だけでは、アプリが始まらない）', () => {
    const result = run(
      distWithHead(`${STYLE}<link rel="modulepreload" href="/z80-lens/assets/index-abc.js">`),
      '--base',
      '/z80-lens/',
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('最初に読むモジュールのスクリプト（<script type="module" src>）が無い');
  });

  it('壊れた HTML でも終わり（正規表現が戻りすぎない。止まれば run の制限時間で分かる）、読めないタグを問題にする', () => {
    const broken = `${MODULE}${STYLE}<a ${'x '.repeat(20_000)}${'y="'.repeat(2_000)}<link rel=stylesheet ${'z=/'.repeat(5_000)}`;
    const result = checkHead(broken);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: <a> の開始タグを読めない（属性の前の空白・引用符など。ブラウザは読むかもしれない。ここから後ろは確かめていない）');
  });

  it('読めない link を問題にする（その前は読めている）', () => {
    const result = checkHead(`${MODULE}${STYLE}<link rel=stylesheet ${'z=/'.repeat(5_000)}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: <link> の開始タグを読めない');
  });

  it('script と style がたくさんあっても終わる（中身を読み飛ばす手間が、長さに比例する）', () => {
    const result = checkHead(`${MODULE}${STYLE}${'<script></script><style></style>'.repeat(40_000)}`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it.each([
    ['<script src="https://example.test/x.js"async></script>', 'script', '属性の前に空白が無い'],
    ['<script/src="https://example.test/x.js"></script>', 'script', '名前の後ろが /'],
    ['<link rel=stylesheet href="https://example.test/x.css"', 'link', '> が無い'],
    ['<base href="/z80-lens/"x>', 'base', '属性の前に空白が無い'],
  ])('ブラウザは読むかもしれない、読めない開始タグは 1: %s（%s、%s）', (tag, name) => {
    const result = checkHead(`${MODULE}${STYLE}${tag}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`index.html: <${name}> の開始タグを読めない`);
  });

  it.each([
    '<link rel="style&#115;heet" href="https://example.test/x.css">',
    '<script src="&#47;&#47;example.test/x.js"></script>',
    '<script type="&#109;odule" src="/z80-lens/assets/index-abc.js"></script>',
  ])('script・link の属性の文字参照は 1: %s', (tag) => {
    const result = checkHead(`${MODULE}${STYLE}${tag}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/index\.html: <(?:script|link)> の属性に文字参照（&）がある/);
  });

  it.each([
    ['<base href="https://example.test/">', 'base'],
    ['<base href="/another-project/">', 'base'],
    [`<template>${MODULE}</template>`, 'template'],
    ['<svg><script href="https://example.test/x.js"></script></svg>', 'svg'],
    ['<math></math>', 'math'],
  ])('読み方が変わる要素は 1: %s', (tag, name) => {
    const result = checkHead(`${MODULE}${STYLE}${tag}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`index.html: <${name}> がある（`);
  });

  it('モジュールが <template> の中にしか無ければ、それも 1', () => {
    const result = checkHead(`<template>${MODULE}</template>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: <template> がある（中のものは読み込まれない）');
  });

  it.each([
    '<!--><script src="https://example.test/x.js"></script><!-- -->',
    '<!---><script src="https://example.test/x.js"></script><!-- -->',
    '<!-- x --!><script src="https://example.test/x.js"></script><!-- -->',
  ])('ブラウザと同じところでコメントを終える: %s', (text) => {
    const result = checkHead(`${MODULE}${STYLE}${text}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: https://example.test/x.js は、ほかのサイトなどにある');
  });

  it('大文字の終わりのタグでも、script の中身はそこまで', () => {
    const result = checkHead(`${MODULE}${STYLE}<SCRIPT>x</SCRIPT ><script src="https://example.test/x.js"></script>`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: https://example.test/x.js は、ほかのサイトなどにある');
  });

  it.each([
    '<script>const t = "</scripture><link rel=stylesheet href=/z80-lens/missing.css>";</script>',
    '<style>/* </stylesheet><link rel=stylesheet href=/z80-lens/missing.css> */</style>',
    '<script>const t = "</SCRIPT"</script>',
  ])('script・style の中身は、名前で終わる終わりのタグまで読み飛ばす: %s', (text) => {
    const result = checkHead(`${MODULE}${STYLE}${text}`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('rel が複数あり、引用符の中に > があってもよい', () => {
    const result = checkHead(`${MODULE}<link title="x > y" rel="preload stylesheet" href="/z80-lens/assets/index-abc.css">`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });
});

// Codex の第 2 回の再レビュー（S1-13）。読み飛ばしと、HTML と JavaScript の空白の違い。
describe('index.html を、頭から終わりまで読む', () => {
  const EXTERNAL = '<script src="https://example.test/x.js"></script>';
  const EXTERNAL_FOUND = 'index.html: https://example.test/x.js は、ほかのサイトなどにある';
  const NO_MODULE = '最初に読むモジュールのスクリプト（<script type="module" src>）が無い';

  it.each([
    '<div title="<!--"></div>',
    "<div title='<!--'></div>",
    '<p data-example="<!--">example</p>',
    '<div title="<script>"></div>',
    '<div title="<style>"></div>',
    '<div title="-->"></div>',
  ])('属性の値の中の文字で、後ろを読み飛ばさない: %s', (text) => {
    const result = checkHead(`${MODULE}${STYLE}${text}${EXTERNAL}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(EXTERNAL_FOUND);
  });

  it('属性の値の中の <!-- の後ろの <base> も見る', () => {
    const result = checkHead(`${MODULE}${STYLE}<div title="<!--"></div><base href="https://example.test/">`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: <base> がある（');
  });

  it.each(['<title><script></title>', '<textarea><script></textarea>', '<TITLE><style></TITLE >'])(
    'title・textarea の中は文字として読む（後ろを読み飛ばさない）: %s',
    (text) => {
      const result = checkHead(`${MODULE}${STYLE}${text}${EXTERNAL}`);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(EXTERNAL_FOUND);
    },
  );

  it.each(['title', 'textarea'])('%s の中にしかないモジュールは、数えない', (name) => {
    const result = checkHead(`<${name}>${MODULE}</${name}>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(NO_MODULE);
  });

  it.each(['xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'plaintext', 'NoScript', 'frameset'])(
    '中の読み方が変わる要素は 1（中のモジュールは数えない）: %s',
    (name) => {
      const result = checkHead(`<${name}>${MODULE}</${name}>${STYLE}`);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`index.html: <${name.toLowerCase()}> がある（`);
      expect(result.stderr).toContain('ここから後ろは確かめていない');
    },
  );

  it('属性の値の中にしかないモジュールは、数えない', () => {
    const result = checkHead(`<div title='${MODULE}'></div>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(NO_MODULE);
  });

  it('script の中の <!-- は 1（<script> を重ねると、ブラウザは中身の終わりを別のところで見る）', () => {
    const result = checkHead(`<script><!--<script></script>${MODULE}</script>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: <script> の中に <!-- がある（');
  });

  it.each([
    ['</div x="', '</div> の終わりのタグ'],
    ['<div title=<!-- class=x></div>', '<div> の開始タグ'],
    ['<!x>', '文字目の "<!x>'],
    ['<?xml version="1.0"?>', '文字目の "<?xml'],
    ['</>', '文字目の "</>'],
    ['<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN">', '文字目の "<!DOCTYPE html P"'],
  ])('ブラウザが読み飛ばすかもしれないものは 1: %s', (text, what) => {
    const result = checkHead(`${MODULE}${STYLE}${text}`);
    expect(result.status).toBe(1);
    // 読めない文字の位置と、そこからの 16 文字（後ろの HTML を含む）を出す。
    expect(result.stderr).toMatch(/index\.html: .*を読めない（/);
    expect(result.stderr).toContain(what);
  });

  it.each(['<p>a < b</p>', '<p>i <3 z80</p>', '<!DOCTYPE HTML>', '<p>x</p ><br/><br />', '<div hidden></div>', '<!-- a -- b --->'])(
    'HTML のふつうの書き方はよい: %s',
    (text) => {
      const result = checkHead(`${MODULE}${STYLE}${text}`);
      expect(result).toMatchObject({ status: 0, stderr: '' });
    },
  );

  it.each([
    ['NBSP', '\u00A0'],
    ['垂直タブ', '\u000B'],
    ['全角の空白', '\u3000'],
  ])('%s は属性の区切りではない（名前の一部。後ろの外部の src を見落とさない）', (_label, space) => {
    const result = checkHead(`${MODULE}${STYLE}<script data-x${space}src="/z80-lens/assets/index-abc.js" src="https://example.test/x.js"></script>`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(EXTERNAL_FOUND);
  });

  it.each([
    ['NBSP', '\u00A0'],
    ['垂直タブ', '\u000B'],
    ['全角の空白', '\u3000'],
  ])('%s はタグの名前の区切りではない（script として数えない）', (_label, space) => {
    const result = checkHead(`<script${space}type="module" src="/z80-lens/assets/index-abc.js"></script>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(NO_MODULE);
  });

  it('URL の前後の NBSP は除かない（別のファイルを指す）', () => {
    const result = checkHead(`<script type="module" src="\u00A0/z80-lens/assets/index-abc.js"></script>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: \u00A0/z80-lens/assets/index-abc.js が dist の中に無い');
  });

  it('URL の前後の HTML の空白は、ブラウザと同じに除く', () => {
    const result = checkHead(`<script type=" module\t" src=" /z80-lens/assets/index-abc.js\n"></script>${STYLE}`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('type の前後の HTML の空白（タブ・改行・FF・CR・空白）は、どれも除く', () => {
    const result = checkHead(`<script type="\t\n\f\r module\t\n\f\r " src="/z80-lens/assets/index-abc.js"></script>${STYLE}`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('type の前後の NBSP は除かない（モジュールではない）', () => {
    const result = checkHead(`<script type="\u00A0module" src="/z80-lens/assets/index-abc.js"></script>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(NO_MODULE);
  });

  it('引用符の後ろの NBSP は、属性の区切りではない（ブラウザは NBSP の付いた名前にして、後ろの href を使う）', () => {
    const result = checkHead(
      `${MODULE}${STYLE}<link rel="stylesheet"\u00A0href="/z80-lens/assets/index-abc.css" href="https://example.test/x.css">`,
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: <link> の開始タグを読めない');
  });

  it('中の読み方が変わる要素の後ろは読まない（問題はその要素だけ）', () => {
    const result = checkHead(`${MODULE}${STYLE}<noscript>${EXTERNAL}</noscript>`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('問題が 1 件');
    expect(result.stderr).toContain('index.html: <noscript> がある（');
  });

  it('rel は HTML の空白だけで区切る（NBSP でつないだものは、知らない rel）', () => {
    const result = checkHead(`${MODULE}${STYLE}<link rel="preload\u00A0stylesheet" href="https://example.test/x.css">`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('タグの名前は英字だけを小文字にして比べる（K（ケルビン）の入った名前は link ではない）', () => {
    const result = checkHead(`${MODULE}${STYLE}<LIN\u212A rel="stylesheet" href="https://example.test/x.css">`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('HTML の空白である FF・タブ・改行は、区切りとして読む', () => {
    const result = checkHead(`<script\ftype="module"\tsrc="/z80-lens/assets/index-abc.js"\n></script>${STYLE}`);
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('前の確かめで使っていた仮の起点（https://pages.invalid）も、ほかのサイトとして 1', () => {
    const result = checkHead(`${MODULE}${STYLE}<script src="https://pages.invalid/z80-lens/assets/index-abc.js"></script>`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: https://pages.invalid/z80-lens/assets/index-abc.js は、ほかのサイトなどにある');
  });

  it.skipIf(process.platform === 'win32')('名前に \\ のあるファイルを、フォルダーの中のファイルとみなさない（POSIX では名前の一部）', () => {
    const result = checkHead(`${MODULE}${STYLE}<link rel="modulepreload" href="/z80-lens/assets/lib/a.js">`, {
      'assets/lib\\a.js': 'export {};',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: /z80-lens/assets/lib/a.js が dist の中に無い');
  });
});

// Codex の第 3 回の再レビュー（S1-14）。動かないモジュールを数えない。
describe('index.html の、動くモジュールだけを数える', () => {
  const START = '<script type="module" crossorigin src="/z80-lens/assets/index-abc.js">';
  const NO_END = 'index.html: <script> の終わりのタグが無い（';

  /** index.html の全体を `html` にした dist を、`/z80-lens/` で確かめる。 */
  function checkIndex(html: string) {
    return run(distWithHead('', { 'index.html': html }), '--base', '/z80-lens/');
  }

  it.each([
    ['開始タグだけで終わる', `<!doctype html>${STYLE}${START}`],
    ['終わりのタグが > の前で終わる', `<!doctype html>${STYLE}${START}</script`],
    ['終わりのタグの名前の途中で終わる', `<!doctype html>${STYLE}${START}</scri`],
    ['閉じないまま本文が続く', `<!doctype html><html><head>${STYLE}${START}</head><body><div id="root"></div></body></html>`],
  ])('終わりのタグが無い script は 1（ブラウザは動かさない）: %s', (_label, html) => {
    const result = checkIndex(html);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(NO_END);
  });

  it('終わりのタグの直後で終わる index.html はよい', () => {
    expect(checkIndex(`<!doctype html>${STYLE}${MODULE}`)).toMatchObject({ status: 0, stderr: '' });
  });

  it.each(['title', 'textarea', 'style'])('終わりのタグが無い %s の後ろのモジュールは、数えない（中身として読む）', (name) => {
    const result = checkIndex(`<!doctype html>${STYLE}<${name}>${MODULE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('最初に読むモジュールのスクリプト（<script type="module" src>）が無い');
    expect(result.stderr).not.toContain(NO_END);
  });

  it('frameset の中のモジュールは数えない（ブラウザは中の script を無視する）', () => {
    const result = checkIndex(
      ['<!doctype html>', '<html>', `<head>${STYLE}</head>`, '<frameset>', MODULE, '</frameset>', '</html>'].join('\n'),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: <frameset> がある（');
  });

  it.each([
    ['src の後ろ', `${STYLE}<script type="module" src="/z80-lens/assets/index-abc.js\u0000"></script>`],
    ['本文', `${MODULE}${STYLE}<p>\u0000</p>`],
  ])('NUL があれば 1（ブラウザは別の文字に置き換えて読む）: %s', (_label, head) => {
    const result = checkHead(head);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('index.html: NUL 文字がある（');
  });

  it('type の中の空白がとても長くても終わる（前後の空白を除く手間が、長さに比例する）', () => {
    const result = checkHead(`<script type="a${' '.repeat(300_000)}b" src="/z80-lens/assets/index-abc.js"></script>${STYLE}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('最初に読むモジュールのスクリプト（<script type="module" src>）が無い');
  });
});

describe('ZEXDOC の、ほかの形', () => {
  it.each(['lower', 'upper'] as const)('名前の違うファイルに入った 16 進の文字（%s）', (letterCase) => {
    const hex = ZEXDOC_COM.toString('hex');
    const result = run(fakeDist({ 'assets/rom.js': `export const data = "${letterCase === 'upper' ? hex.toUpperCase() : hex}";` }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('rom.js: zexdoc.com の 16 進の文字がある（ZEXDOC に関連する目印。');
  });

  it.each([
    [64, '\r\n'],
    [76, '\n'],
  ])('%i 文字で折り返した Base64', (width, newline) => {
    const encoded = ZEXDOC_COM.toString('base64');
    const lines = encoded.match(new RegExp(`.{1,${width}}`, 'g')) ?? [];
    expect(lines.length).toBeGreaterThan(1);
    const result = run(fakeDist({ 'assets/data.txt': lines.join(newline) }));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/data\.txt: zexdoc\.com の Base64（ずれ [012]）がある/);
  });

  it('折り返した Base64URL と、空白で区切った 16 進の文字', () => {
    const url = (ZEXDOC_COM.toString('base64url').match(/.{1,64}/g) ?? []).join('\n');
    const hex = (ZEXDOC_COM.toString('hex').match(/.{1,32}/g) ?? []).join(' \n  ');
    const result = run(fakeDist({ 'assets/a.txt': url, 'assets/b.txt': hex }));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/a\.txt: zexdoc\.com の Base64URL（ずれ [012]）がある/);
    expect(result.stderr).toContain('b.txt: zexdoc.com の 16 進の文字がある');
  });

  it('名前を変えたソースマップの中身（sourcesContent）も見る', () => {
    const map = JSON.stringify({ version: 3, sources: ['original.ts'], sourcesContent: [`export const d = "${ZEXDOC_COM.toString('hex')}";`] });
    const result = run(fakeDist({ 'assets/main.js.map': map }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('main.js.map: zexdoc.com の 16 進の文字がある');
  });

  it.each([0, 1, 2])('zexdoc.z80（ソース）を Base64 にしたもの（先頭に %i バイト足す。文字の目印には当たらない）', (pad) => {
    const encoded = Buffer.concat([Buffer.alloc(pad, 0xff), ZEXDOC_Z80]).toString('base64');
    const result = run(fakeDist({ 'assets/data.js': `export default "data:text/plain;base64,${encoded}";` }));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/data\.js: zexdoc\.z80 の Base64（ずれ [012]）がある/);
    expect(result.stderr).not.toContain('」がある');
  });

  it('zexdoc.z80 の Base64URL と 16 進の文字（大文字）', () => {
    const result = run(
      fakeDist({ 'assets/a.txt': ZEXDOC_Z80.toString('base64url'), 'assets/b.txt': ZEXDOC_Z80.toString('hex').toUpperCase() }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/a\.txt: zexdoc\.z80 の Base64URL（ずれ [012]）がある/);
    expect(result.stderr).toContain('b.txt: zexdoc.z80 の 16 進の文字がある');
  });

  it('関係の無い長い Base64 と 16 進の文字は、目印にしない', () => {
    const unrelated = Buffer.alloc(ZEXDOC_COM.length, 0xff);
    const result = run(fakeDist({ 'assets/a.txt': unrelated.toString('base64'), 'assets/b.txt': unrelated.toString('hex') }));
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });
});

describe('ライセンスの表記', () => {
  it.each(['', '   ', '\n\t\r\n'])('空なら 1（%j）', (content) => {
    const result = run(fakeDist({ 'third-party-licenses.md': content }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('third-party-licenses.md が空');
  });

  it('主なライブラリの見出しが無ければ 1（どれが無いかを出す）', () => {
    const result = run(fakeDist({ 'third-party-licenses.md': LICENSES.replace('## react - 19.3.1 (MIT)', '## preact - 10 (MIT)') }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('third-party-licenses.md に react の見出し（## react - 版。版も書く）が無い');
    expect(result.stderr).toContain('問題が 1 件');
  });

  it.each(['', '   ', '\t'])('見出しの版が空なら 1（%j）', (version) => {
    const result = run(fakeDist({ 'third-party-licenses.md': LICENSES.replace('## react - 19.3.1 (MIT)', `## react - ${version}`) }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('third-party-licenses.md に react の見出し（## react - 版。版も書く）が無い');
  });

  it('改行が CRLF でも、見出しを読む（版が空なら 1）', () => {
    const crlf = LICENSES.replaceAll('\n', '\r\n');
    expect(run(fakeDist({ 'third-party-licenses.md': crlf }))).toMatchObject({ status: 0, stderr: '' });
    const empty = run(fakeDist({ 'third-party-licenses.md': crlf.replace('## react - 19.3.1 (MIT)', '## react - ') }));
    expect(empty.status).toBe(1);
    expect(empty.stderr).toContain('react の見出し');
  });

  it('同じ名前のフォルダーは 1', () => {
    const dir = fakeDist({ 'third-party-licenses.md': null });
    mkdirSync(join(dir, 'third-party-licenses.md'));
    const result = run(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('third-party-licenses.md が無い（普通のファイルとして）');
  });
});

describe('CP/M モードの OS は、始めに読むファイルに入れない（docs/architecture.md S3b-7）', () => {
  const OS_IN_INITIAL = 'zlos.ihx のバイト列がある（CP/M モードの OS。始めに読むファイルには入れず、';

  it('目印にするところ（イメージの頭）は、JavaScript の文字列にしても変わらない', () => {
    const head = CPM_OS.subarray(0, 45).toString('latin1');
    expect(head).toMatch(/^:[0-9A-F]{44}$/);
    expect(OS_MODULE).toContain(head);
  });

  it('別のファイル（import() で読む）にあれば 0', () => {
    const result = run(
      fakeDist({
        'assets/index-abc.js': 'const load=()=>import("./cpm-abc.js");load();',
        'assets/cpm-abc.js': OS_MODULE,
      }),
    );
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('どこからも読まれないファイルにあっても 0（始めに読むファイルでない）', () => {
    expect(run(fakeDist({ 'assets/cpm-abc.js': OS_MODULE })).status).toBe(0);
  });

  it('どのファイルにも無ければ 1（CP/M モードを選んでも、OS を読めない）', () => {
    const result = run(fakeDist({ 'assets/cpm-abc.js': null }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'CP/M モードの OS（zlos.ihx）が、どのファイルにも無い（CP/M モードを選んだときに読む別のファイルに、1 つだけ置く）',
    );
    expect(result.stderr).toContain('問題が 1 件');
  });

  it('始めに読むファイルにだけあれば、始めのものだけを問題にする（「無い」とは言わない）', () => {
    const result = run(fakeDist({ 'assets/index-abc.js': OS_MODULE, 'assets/cpm-abc.js': null }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`assets/index-abc.js: ${OS_IN_INITIAL}`);
    expect(result.stderr).not.toContain('どのファイルにも無い');
    expect(result.stderr).toContain('問題が 1 件');
  });

  it('OS があるのが、初期ディスクのプログラム（hello.ihx）だけのファイルなら、無いものとして 1', () => {
    const result = run(
      fakeDist({ 'assets/cpm-abc.js': `const hex = ${JSON.stringify(CPM_HELLO.toString('latin1'))};export{hex};` }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('どのファイルにも無い');
  });

  it.each([
    ['最初のモジュール', 'assets/index-abc.js'],
    ['先読みするモジュール（modulepreload）', 'assets/react-abc.js'],
  ])('%sにあれば 1', (_label, name) => {
    const result = run(fakeDist({ [name]: OS_MODULE }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${name}: ${OS_IN_INITIAL}`);
  });

  it.each([
    ['import{a}from"./dep-abc.js";'],
    ['import"./dep-abc.js";'],
    ["import './dep-abc.js';"],
    ['import a from\n  "./dep-abc.js";'],
    ['export*from"./dep-abc.js";'],
    ['export{hex}from"./dep-abc.js";'],
    ['import{a}from"../assets/dep-abc.js";'],
    ['import{a}from"./dep-abc.js?v=1";'],
    ['import{a}from"./x/../dep-abc.js";'],
  ])('最初のモジュールが、普通の import で読むファイルにあれば 1（%j）', (source) => {
    const result = run(fakeDist({ 'assets/index-abc.js': `${source}console.log(1);`, 'assets/dep-abc.js': OS_MODULE }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`assets/dep-abc.js: ${OS_IN_INITIAL}`);
  });

  it('普通の import を 2 つたどった先にあっても 1（輪になっていても終わる）', () => {
    const result = run(
      fakeDist({
        'assets/index-abc.js': 'import{a}from"./one-abc.js";',
        'assets/one-abc.js': 'import{b}from"./two-abc.js";import"./index-abc.js";export const a=b;',
        'assets/two-abc.js': `import"./one-abc.js";${OS_MODULE}`,
      }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`assets/two-abc.js: ${OS_IN_INITIAL}`);
    expect(result.stderr).toContain('問題が 1 件');
  });

  it.each([
    ['import("./cpm-abc.js")'],
    ['import ("./cpm-abc.js")'],
    ['import(\n"./cpm-abc.js")'],
    ['const deps=["./cpm-abc.js"];const from=1;'],
    ['const text="./cpm-abc.js";'],
  ])('import() と、ただの文字列はたどらない（%j）', (source) => {
    const result = run(fakeDist({ 'assets/index-abc.js': `${source};`, 'assets/cpm-abc.js': OS_MODULE }));
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('後から読むファイルが、普通の import で読むファイルにあるのはよい（始めには読まない）', () => {
    const result = run(
      fakeDist({
        'assets/index-abc.js': 'const load=()=>import("./lazy-abc.js");',
        'assets/lazy-abc.js': 'import{hex}from"./cpm-abc.js";export{hex};',
        'assets/cpm-abc.js': OS_MODULE,
      }),
    );
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });

  it('JavaScript でないファイル（スタイルシート）の中の import の形は、たどらない', () => {
    const result = run(fakeDist({ 'assets/index-abc.css': 'a{content:"from\\"./cpm-abc.js\\""}@import "./cpm-abc.js";', 'assets/cpm-abc.js': OS_MODULE }));
    expect(result.status).toBe(0);
  });

  it.each([0, 1, 2])('始めに読むスタイルシートに、Base64 で入っていれば 1（先頭に %i バイト足して、区切りをずらす）', (pad) => {
    const shifted = Buffer.concat([Buffer.alloc(pad, 0x0A), CPM_OS]);
    const result = run(fakeDist({ 'assets/index-abc.css': `a{background:url(data:text/plain;base64,${shifted.toString('base64')})}` }));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/assets\/index-abc\.css: zlos\.ihx の Base64（ずれ [012]）がある（CP\/M モードの OS。/);
  });

  it('別のファイル（?url）として置いたものも、index.html が先読みすれば 1', () => {
    const head = `${MODULE}<link rel="preload" href="/z80-lens/assets/zlos-abc.ihx" as="fetch">`;
    const result = checkHead(head, { 'assets/zlos-abc.ihx': CPM_OS });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`assets/zlos-abc.ihx: ${OS_IN_INITIAL}`);
  });

  it('--base の下に置いたビルドでも、始めに読むファイルを同じに見る', () => {
    const lazy = run(fakeDist({ 'assets/cpm-abc.js': OS_MODULE }, '/z80-lens/'), '--base', '/z80-lens/');
    expect(lazy.status).toBe(0);
    const initial = run(fakeDist({ 'assets/react-abc.js': OS_MODULE }, '/z80-lens/'), '--base', '/z80-lens/');
    expect(initial.status).toBe(1);
    expect(initial.stderr).toContain(`assets/react-abc.js: ${OS_IN_INITIAL}`);
  });

  it('後から読むファイルの 2 つにあれば 1（同じものを 2 つ置かない）', () => {
    const result = run(fakeDist({ 'assets/cpm-abc.js': OS_MODULE, 'assets/cpm-def.js': OS_MODULE }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('CP/M モードの OS（zlos.ihx）が、2 個のファイルにある（1 つだけに置く）: assets/cpm-abc.js、assets/cpm-def.js');
  });

  it('始めに読むファイルと、後から読むファイルの両方にあれば、始めのものだけを問題にする', () => {
    const result = run(fakeDist({ 'assets/index-abc.js': OS_MODULE, 'assets/cpm-abc.js': OS_MODULE }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`assets/index-abc.js: ${OS_IN_INITIAL}`);
    expect(result.stderr).toContain('問題が 1 件');
  });

  it('初期ディスクのプログラム（hello.ihx）だけなら、OS とは数えない', () => {
    const result = run(fakeDist({ 'assets/index-abc.js': `const hex = ${JSON.stringify(CPM_HELLO.toString('latin1'))};` }));
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });
});

// lrexos モードの部品（docs/architecture.md S4b-3 (c)。4B1-M08）。目印は、道具とは別に、ここでも設計の取り方で作る。

/** lrexos.ihx の、データが 32 バイトの最初のレコード（頭の入口の表のレコードは 2〜3 バイトと短い）。 */
const IHX_TEXT = LREXOS_IHX.toString('latin1');
const OS_RECORD = IHX_TEXT.split('\n').find((line) => line.slice(1, 3) === '20') ?? '';
/** OS のイメージの目印: そのレコードの、データの部分（64 文字）の頭の 45 文字。ファイルの中の位置も。 */
const OS_MARKER = OS_RECORD.slice(9, 9 + 45);
const OS_MARKER_START = IHX_TEXT.indexOf(OS_RECORD) + 9;

/** rootfs.json の、最初のファイルの content（Base64）。 */
const FIRST_CONTENT =
  (JSON.parse(LREXOS_ROOTFS.toString('utf8')) as { entries: { type: string; content?: string }[] }).entries.find(
    (entry) => entry.type === 'file',
  )?.content ?? '';
/** 初期 FS の目印: content の、64 文字目からの 44 文字。ファイルの中の位置も。 */
const FS_MARKER = FIRST_CONTENT.slice(64, 108);
const FS_MARKER_START = LREXOS_ROOTFS.toString('latin1').indexOf(FS_MARKER);

/** `text` の中の `marker` の数（重なるものも数える）。 */
function countOf(text: string, marker: string): number {
  let count = 0;
  for (let at = text.indexOf(marker); at !== -1; at = text.indexOf(marker, at + 1)) {
    count += 1;
  }
  return count;
}

describe('lrexos モードの部品の目印（docs/architecture.md S4b-3 (c)。4B1-m06）', () => {
  it('OS のイメージの目印は、32 バイトのレコード（今は 0xA000 から）の 1 行の中の 16 進の文字で、JavaScript の文字列にしても変わらない', () => {
    expect(OS_RECORD.startsWith(':20A00000')).toBe(true);
    expect(OS_MARKER).toMatch(/^[0-9A-F]{45}$/);
    expect(LREXOS_OS_MODULE).toContain(OS_MARKER);
  });

  it('初期 FS の目印は、Base64 の 44 文字で、rootfs.json の中で 1 つだけ。JavaScript の文字列にしても変わらない', () => {
    expect(FS_MARKER).toMatch(/^[A-Za-z0-9+/]{44}$/);
    expect(countOf(LREXOS_ROOTFS.toString('latin1'), FS_MARKER)).toBe(1);
    expect(LREXOS_FS_MODULE).toContain(FS_MARKER);
  });
});

describe('lrexos モードの部品は、始めに読むファイルに入れない（docs/architecture.md S4b-3 (c)。4B1-M08・4B6-C03）', () => {
  const PARTS = [
    {
      label: 'OS のイメージ',
      name: 'lrexos.ihx',
      what: 'lrexos モードの OS のイメージ（lrexos.ihx）',
      file: LREXOS_IHX,
      marker: OS_MARKER,
      start: OS_MARKER_START,
      module: LREXOS_OS_MODULE,
      other: LREXOS_FS_MODULE,
    },
    {
      label: '初期 FS',
      name: 'rootfs.json',
      what: 'lrexos モードの初期 FS（rootfs.json）',
      file: LREXOS_ROOTFS,
      marker: FS_MARKER,
      start: FS_MARKER_START,
      module: LREXOS_FS_MODULE,
      other: LREXOS_OS_MODULE,
    },
  ];
  const IN_INITIAL = 'がある（lrexos モードの部品。始めに読むファイルには入れず、';

  /**
   * `pad` バイトを頭に足したファイルを Base64 にしたとき、当たる目印のずれ（区切りが目印の位置にそろう数）と、
   * 見つけた形の名前。Base64 にするのは、目印の頭の 3 の倍数のバイト（44 文字なら 42）。
   */
  function expectedShift(part: (typeof PARTS)[number], pad: number, encoding: 'base64' | 'base64url'): string {
    const shift = (3 - ((part.start + pad) % 3)) % 3;
    const length = part.marker.length - (part.marker.length % 3);
    const window = part.file.subarray(part.start + shift, part.start + shift + length);
    // Base64 と Base64URL が同じ文字になるところでは、先に探す Base64 の名前で出る。今の 2 つの目印は ASCII の
    // 文字だけなので、いつも同じ文字になる（`+`・`/` になるのは、0x80 以上のバイトを含むときだけ）。
    const kind = encoding === 'base64url' && window.toString('base64') !== window.toString('base64url') ? 'Base64URL' : 'Base64';
    return `${part.name} の ${kind}（ずれ ${shift}）`;
  }

  describe.each(PARTS)('$label（$name）', (part) => {
    it('後から読むファイルに 1 つだけあれば 0', () => {
      expect(run(fakeDist({ 'assets/lrexos-abc.js': part.module, 'assets/lrexos-fs-abc.js': part.other }))).toMatchObject({
        status: 0,
        stderr: '',
      });
    });

    it.each(['assets/index-abc.js', 'assets/react-abc.js', 'assets/index-abc.css'])(
      '目印を、始めに読むファイル（%s）に混ぜたら 1',
      (initial) => {
        const result = run(fakeDist({ [initial]: `/*${part.marker}*/` }));
        expect(result.status).toBe(1);
        expect(result.stderr).toContain(`${initial}: ${part.name} のバイト列${IN_INITIAL}`);
        expect(result.stderr).toContain('問題が 1 件');
      },
    );

    it('普通の import でたどれるファイルに混ぜても 1', () => {
      const result = run(fakeDist({ 'assets/index-abc.js': 'import"./dep-abc.js";', 'assets/dep-abc.js': part.module }));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`assets/dep-abc.js: ${part.name} のバイト列${IN_INITIAL}`);
    });

    it('目印を消したら 1（どのファイルにも無い）', () => {
      const result = run(fakeDist({ 'assets/lrexos-abc.js': part.other }));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${part.what}が、どのファイルにも無い（lrexos モードを選んだときに読む別のファイルに、1 つだけ置く）`);
      expect(result.stderr).toContain('問題が 1 件');
    });

    it('始めに読むファイルにだけあれば、始めのものだけを問題にする（「無い」とは言わない）', () => {
      const result = run(fakeDist({ 'assets/index-abc.js': part.module, 'assets/lrexos-abc.js': part.other }));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`assets/index-abc.js: ${part.name} のバイト列${IN_INITIAL}`);
      expect(result.stderr).not.toContain('どのファイルにも無い');
      expect(result.stderr).toContain('問題が 1 件');
    });

    it('後から読むファイルの 2 つにあれば 1（同じものを 2 つ置かない）', () => {
      const result = run(fakeDist({ 'assets/lrexos-def.js': part.module }));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${part.what}が、2 個のファイルにある（1 つだけに置く）: assets/lrexos-abc.js、assets/lrexos-def.js`);
      expect(result.stderr).toContain('問題が 1 件');
    });

    it.each([0, 1, 2])('始めに読むスタイルシートに Base64 で入っていれば 1（先頭に %i バイト足して、3 つのずれのそれぞれ）', (pad) => {
      const shifted = Buffer.concat([Buffer.alloc(pad, 0x0a), part.file]);
      const result = run(fakeDist({ 'assets/index-abc.css': `a{background:url(data:text/plain;base64,${shifted.toString('base64')})}` }));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`assets/index-abc.css: ${expectedShift(part, pad, 'base64')}${IN_INITIAL}`);
    });

    it.each([0, 1, 2])('始めに読むモジュールに Base64URL で入っていれば 1（先頭に %i バイト足して、3 つのずれのそれぞれ）', (pad) => {
      const shifted = Buffer.concat([Buffer.alloc(pad, 0xfb), part.file]);
      const result = run(fakeDist({ 'assets/index-abc.js': `const data = "${shifted.toString('base64url')}";` }));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`assets/index-abc.js: ${expectedShift(part, pad, 'base64url')}${IN_INITIAL}`);
    });

    it('後から読むファイルに Base64 で入っていれば、その 1 つとして数える（0）', () => {
      const data = `export default "data:application/octet-stream;base64,${part.file.toString('base64')}";`;
      const result = run(fakeDist({ 'assets/lrexos-abc.js': part.other, 'assets/lrexos-data-abc.js': data }));
      expect(result).toMatchObject({ status: 0, stderr: '' });
    });
  });

});

describe('lrexos モードの部品の目印を選べなければ 1（目印の選び方の誤り。docs/architecture.md S4b-3 (c)。4B1-m06）', () => {
  /**
   * 確かめの道具と、道具が読むもの（ZEXDOC・BSP・CP/M の OS・os/lrexos/）を写した、一時の根のフォルダー。
   * `lrexos` は、os/lrexos/ の中で差し替えるファイル。道具は、自分の 1 つ上のフォルダーを根として読む。
   * 写した道具のパスを返す。
   */
  function fakeRoot(lrexos: Record<string, string | Buffer> = {}): string {
    const root = mkdtempSync(join(tmpdir(), 'z80-lens-root-'));
    made.push(root);
    for (const path of ['scripts/check-dist.mjs', 'tests/fixtures/zexdoc', 'bsp/sdcc', 'os/cpm/build/zlos.ihx', 'os/lrexos']) {
      const target = join(root, ...path.split('/'));
      mkdirSync(dirname(target), { recursive: true });
      cpSync(join(ROOT, ...path.split('/')), target, { recursive: true });
    }
    for (const [name, content] of Object.entries(lrexos)) {
      writeFileSync(join(root, 'os', 'lrexos', name), content);
    }
    return join(root, 'scripts', 'check-dist.mjs');
  }

  /** rootfs.json の entries を `edit` で変えたもの（JSON の文字）。 */
  function rootfsWith(edit: (entries: { path: string; type: string; content?: string }[]) => void): string {
    const image = JSON.parse(LREXOS_ROOTFS.toString('utf8')) as { entries: { path: string; type: string; content?: string }[] };
    edit(image.entries);
    return JSON.stringify(image);
  }

  /** 最初のファイルの content を `content` にした rootfs.json（JSON の文字）。 */
  function rootfsWithFirstContent(content: string): string {
    return rootfsWith((entries) => {
      const first = entries.find((entry) => entry.type === 'file');
      if (first !== undefined) {
        first.content = content;
      }
    });
  }

  const SELECTION = '（目印の選び方の誤り。';

  it('写した道具と、そのままの os/lrexos/ なら 0（この確かめの土台）', () => {
    expect(runScript(fakeRoot(), fakeDist())).toMatchObject({ status: 0, stderr: '' });
  });

  it('初期 FS の目印が rootfs.json の中に 2 つあれば 1（同じ中身のファイルを足す）', () => {
    const rootfs = rootfsWith((entries) => entries.push({ path: '/home/copy', type: 'file', content: FIRST_CONTENT }));
    const result = runScript(fakeRoot({ 'rootfs.json': rootfs }), fakeDist());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`rootfs.json の目印を選べない: 目印「${FS_MARKER}」が、rootfs.json の中に 2 個ある（1 つだけのところを目印にする）${SELECTION}`);
    expect(result.stderr).toContain('問題が 1 件');
  });

  it.each([
    ['最初のファイルの content が短い', rootfsWithFirstContent(FIRST_CONTENT.slice(0, 107)), '最初のファイルの content が無いか、108 文字より短い'],
    ['ファイルが無い', rootfsWith((entries) => entries.splice(0, entries.length, { path: '/bin', type: 'dir' })), '最初のファイルの content が無いか、108 文字より短い'],
    ['JSON として読めない', '{"entries": [', 'JSON として読めない'],
  ])('初期 FS の目印を選べなければ 1（%s）', (_label, rootfs, reason) => {
    const result = runScript(fakeRoot({ 'rootfs.json': rootfs }), fakeDist());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`rootfs.json の目印を選べない: ${reason}${SELECTION}`);
    expect(result.stderr).toContain('問題が 1 件');
  });

  it('OS のイメージに、データが 32 バイトのレコードが無ければ 1', () => {
    const short = IHX_TEXT.split('\n')
      .filter((line) => line.slice(1, 3) !== '20')
      .join('\n');
    const result = runScript(fakeRoot({ 'lrexos.ihx': short }), fakeDist());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`lrexos.ihx の目印を選べない: データが 32 バイトのレコードが無いか、データが 64 文字そろっていない${SELECTION}`);
    expect(result.stderr).toContain('問題が 1 件');
  });

  it('データが 32 バイトの最初のレコードで、データが 64 文字そろっていなければ 1（後ろの、そろったレコードは使わない）', () => {
    const lines = IHX_TEXT.split('\n');
    const first = lines.findIndex((line) => line.startsWith(':20'));
    // 63 文字（1 文字足りない）。後ろにも、データが 32 バイトのレコードが残っている。
    lines[first] = (lines[first] ?? '').slice(0, 9 + 63);
    expect(lines.slice(first + 1).some((line) => /^:20[0-9A-F]{70}/.test(line))).toBe(true);
    const result = runScript(fakeRoot({ 'lrexos.ihx': lines.join('\n') }), fakeDist());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`lrexos.ihx の目印を選べない: データが 32 バイトのレコードが無いか、データが 64 文字そろっていない${SELECTION}`);
    expect(result.stderr).toContain('問題が 1 件');
  });

  it('目印は、確かめるときの os/lrexos/ から取る（取り込み直して中身が変われば、前の部品は無いものとして 1）', () => {
    const rootfs = rootfsWithFirstContent(`${'A'.repeat(64)}${'B'.repeat(44)}${FIRST_CONTENT}`);
    const result = runScript(fakeRoot({ 'rootfs.json': rootfs }), fakeDist());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('lrexos モードの初期 FS（rootfs.json）が、どのファイルにも無い');
    expect(result.stderr).toContain('問題が 1 件');
  });
});

describe('始めに読むファイルに、src/hostfs/ の実装を入れない（docs/architecture.md S4b-3 (c)）', () => {
  const FOUND = `「${HOSTFS_MARKER}」がある（src/hostfs/ の実装の目印。`;

  it('目印の文字は、src/ の中で src/hostfs/host-fs.ts にだけある（画面・core の文字と取り違えない）', () => {
    const src = join(ROOT, 'src');
    const found = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((name) => lstatSync(join(src, name)).isFile() && readFileSync(join(src, name), 'latin1').includes(HOSTFS_MARKER))
      .map((name) => name.split(sep).join('/'));
    expect(found).toEqual(['hostfs/host-fs.ts']);
  });

  it.each(['assets/index-abc.js', 'assets/react-abc.js'])('始めに読むファイル（%s）にあれば 1', (initial) => {
    const result = run(fakeDist({ [initial]: HOSTFS_MODULE }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${initial}: ${FOUND}`);
    expect(result.stderr).toContain('問題が 1 件');
  });

  it('普通の import でたどれるファイルにあっても 1（大文字と小文字によらない）', () => {
    const result = run(
      fakeDist({ 'assets/index-abc.js': 'import{h}from"./hostfs-abc.js";', 'assets/hostfs-abc.js': `throw new Error("${HOSTFS_MARKER.toUpperCase()}");` }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`assets/hostfs-abc.js: ${FOUND}`);
  });

  it('import() で後から読むファイルにあるのはよい（lrexos モードを選んだときに読む）', () => {
    const result = run(fakeDist({ 'assets/index-abc.js': 'const load=()=>import("./lrexos-kit-abc.js");load();' }));
    expect(result).toMatchObject({ status: 0, stderr: '' });
  });
});

describe('LrexOS の著作権の表示（lrexos-LICENSE.txt。docs/architecture.md S4b-3 (c)。4B1-M09）', () => {
  it('無ければ 1', () => {
    const result = run(fakeDist({ 'lrexos-LICENSE.txt': null }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('lrexos-LICENSE.txt が無い（普通のファイルとして）');
    expect(result.stderr).toContain('問題が 1 件');
  });

  it('同じ名前のフォルダーは 1', () => {
    const dir = fakeDist({ 'lrexos-LICENSE.txt': null });
    mkdirSync(join(dir, 'lrexos-LICENSE.txt'));
    const result = run(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('lrexos-LICENSE.txt が無い（普通のファイルとして）');
  });

  it('フォルダーの中（assets/）にだけあっても 1（dist の頭に置く）', () => {
    const result = run(fakeDist({ 'lrexos-LICENSE.txt': null, 'assets/lrexos-LICENSE.txt': LREXOS_LICENSE }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('lrexos-LICENSE.txt が無い（普通のファイルとして）');
  });

  it.each([
    ['改行が CRLF', LREXOS_LICENSE.toString('latin1').replaceAll('\n', '\r\n')],
    ['終わりの改行が無い', LREXOS_LICENSE.toString('latin1').trimEnd()],
    ['見出しが違う', LREXOS_LICENSE.toString('latin1').replace('MIT License', 'The MIT License')],
    ['ライブラリの一覧の写し', LICENSES],
    ['空', ''],
  ])('原文とバイトで違えば 1（%s）', (_label, content) => {
    const result = run(fakeDist({ 'lrexos-LICENSE.txt': content }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('lrexos-LICENSE.txt が、os/lrexos/LICENSE とバイトで同じでない（LrexOS の著作権の表示。原文のまま置く）');
    expect(result.stderr).toContain('問題が 1 件');
  });
});
