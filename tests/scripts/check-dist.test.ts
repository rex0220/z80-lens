import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// scripts/check-dist.mjs（docs/architecture.md S1-6 (c)）。偽の dist を作って、確かめが空振りしないことを見る。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = join(ROOT, 'scripts', 'check-dist.mjs');
const ZEXDOC_COM = readFileSync(join(ROOT, 'tests', 'fixtures', 'zexdoc', 'zexdoc.com'));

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

let made: string[] = [];

afterEach(() => {
  for (const dir of made) {
    rmSync(dir, { recursive: true, force: true });
  }
  made = [];
});

/** 偽の dist を作る。`files` は、足すか上書きするファイル（null なら作らない）。 */
function fakeDist(files: Record<string, string | Buffer | null> = {}, base = '/'): string {
  const dir = mkdtempSync(join(tmpdir(), 'z80-lens-dist-'));
  made.push(dir);
  const all: Record<string, string | Buffer | null> = {
    'index.html': INDEX_HTML(base),
    'third-party-licenses.md': '# Licenses\n',
    'assets/index-abc.js': 'console.log("Z80 Lens");',
    'assets/react-abc.js': 'export const react = 1;',
    'assets/index-abc.css': 'body{color:#f8f8f2}',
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
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe('check-dist', () => {
  it('問題が無ければ 0 で終わる', () => {
    const result = run(fakeDist());
    expect(result).toMatchObject({ status: 0, stderr: '' });
    expect(result.stdout).toContain('問題なし（5 ファイル、公開する場所 /）');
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
    expect(result.stderr).toContain(`index-abc.js: 「${marker}」がある`);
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
    expect(result.stderr).toContain('読むファイル（src・href）が 1 つも無い');
  });

  it('フォルダーが無ければ 1', () => {
    const result = run(join(tmpdir(), 'z80-lens-no-such-dist'));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('というフォルダーが無い');
  });

  it.each(['z80-lens/', '/z80-lens', ''])('--base が / で囲まれていなければ 1（%j）', (base) => {
    const result = run(fakeDist(), '--base', base);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--base は / で始まり / で終わる');
  });

  it('見つけたものを、すべて出す', () => {
    const result = run(fakeDist({ 'assets/index-abc.js': 'zexdoc cringle', 'third-party-licenses.md': null }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('問題が 3 件');
  });
});
