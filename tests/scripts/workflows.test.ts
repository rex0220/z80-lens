import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// GitHub Actions のワークフロー（docs/architecture.md S1-6 (b)(d)）と、テストの制限時間。
//
// YAML を読む部品は入れていないので、決まった書き方（2 文字ずつの字下げ、1 行に 1 つの値）を前提に、
// 行を読んで確かめる。ワークフローが GitHub で動くかは、push した後に確かめる。

function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

interface PackageJson {
  readonly homepage: string;
  readonly engines: { readonly node: string };
  readonly scripts: Readonly<Record<string, string>>;
}

const DEPLOY = read('.github/workflows/deploy.yml');
const ZEXDOC = read('.github/workflows/zexdoc.yml');
const WORKFLOWS = [
  ['deploy.yml', DEPLOY],
  ['zexdoc.yml', ZEXDOC],
] as const;
const PACKAGE = JSON.parse(read('package.json')) as PackageJson;

/** 使ってよいアクションと、その版（メジャーの版で固定する。2026-12-15 に公式の最新を確かめた）。 */
const ACTIONS: Readonly<Record<string, string>> = {
  'actions/checkout': 'v7',
  'actions/setup-node': 'v7',
  'actions/upload-pages-artifact': 'v5',
  'actions/deploy-pages': 'v5',
};

/** 字下げの無い行（`on:` など）から、次の字下げの無い行までの部分（空の行は除く）。 */
function topLevel(text: string, key: string): string {
  const lines = text.split('\n');
  const start = lines.indexOf(`${key}:`);
  if (start < 0) {
    return '';
  }
  const end = lines.findIndex((line, index) => index > start && /^\S/.test(line));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .filter((line) => line.trim() !== '')
    .join('\n');
}

/** `jobs:` の下の、そのジョブの部分。 */
function job(text: string, name: string): string {
  const lines = topLevel(text, 'jobs').split('\n');
  const start = lines.indexOf(`  ${name}:`);
  if (start < 0) {
    return '';
  }
  const end = lines.findIndex((line, index) => index > start && /^ {2}\S/.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n');
}

function values(text: string, key: string): string[] {
  return [...text.matchAll(new RegExp(`^\\s*(?:- )?${key}: (.+)$`, 'gm'))].map(([, value]) => (value ?? '').trim());
}

const runs = (text: string): string[] => values(text, 'run');
const uses = (text: string): string[] => values(text, 'uses');

/** `uses:` の行の後ろの `with:` の部分（次の手順まで）。 */
function withOf(text: string, action: string): string {
  const start = text.indexOf(`uses: ${action}`);
  if (start < 0) {
    return '';
  }
  const rest = text.slice(start);
  const next = rest.indexOf('\n      - ');
  return next < 0 ? rest : rest.slice(0, next);
}

describe('deploy.yml（S1-6 (b)）', () => {
  it('main への push と、手動で走る（pull request では走らない）', () => {
    const on = topLevel(DEPLOY, 'on');
    expect(on).toMatch(/^ {2}push:\n {4}branches: \[main\]$/m);
    expect(on).toMatch(/^ {2}workflow_dispatch:$/m);
    expect(on.match(/^ {2}\S+:$/gm)).toEqual(['  push:', '  workflow_dispatch:']);
  });

  it('ビルドのジョブは、入れる → 型検査 → lint → テスト → ビルド → dist の確かめ、の順', () => {
    expect(runs(job(DEPLOY, 'build'))).toEqual([
      'npm ci',
      'npm run typecheck',
      'npm run lint',
      'npm run test',
      'npm run build',
      'node scripts/check-dist.mjs dist --base /z80-lens/',
    ]);
  });

  it('ビルドの公開する場所、dist の確かめの --base、デモの URL のパスが同じ', () => {
    const build = job(DEPLOY, 'build');
    expect(build).toMatch(/run: npm run build\n {8}env:\n {10}VITE_BASE_PATH: \/z80-lens\/$/m);
    expect(new URL(PACKAGE.homepage).pathname).toBe('/z80-lens/');
    expect(runs(build).at(-1)?.split(' ').at(-1)).toBe(new URL(PACKAGE.homepage).pathname);
  });

  it('確かめた dist を、そのまま公開する', () => {
    const build = job(DEPLOY, 'build');
    expect(uses(build).at(-1)).toBe('actions/upload-pages-artifact@v5');
    expect(withOf(build, 'actions/upload-pages-artifact')).toMatch(/^ {10}path: dist$/m);
    // 確かめの後に、公開するものを作り直さない。
    const afterCheck = build.slice(build.lastIndexOf('\n', build.indexOf('check-dist.mjs')));
    expect(runs(afterCheck)).toEqual(['node scripts/check-dist.mjs dist --base /z80-lens/']);
  });

  it('公開のジョブは、ビルドの後で、Pages に書く権限を持つ', () => {
    const deploy = job(DEPLOY, 'deploy');
    expect(deploy).toMatch(/^ {4}needs: build$/m);
    const permissions = deploy.slice(deploy.indexOf('permissions:'), deploy.indexOf('environment:'));
    expect(permissions).toMatch(/^ {6}pages: write$/m);
    expect(permissions).toMatch(/^ {6}id-token: write$/m);
    expect(deploy).toMatch(/^ {6}name: github-pages$/m);
    expect(uses(deploy)).toEqual(['actions/deploy-pages@v5']);
    expect(runs(deploy)).toEqual([]);
  });

  it('ビルドのジョブは、書く権限を持たない（上の既定は読むだけ）', () => {
    expect(topLevel(DEPLOY, 'permissions')).toBe('  contents: read');
    expect(job(DEPLOY, 'build')).not.toContain('permissions:');
  });

  it('公開は 1 つずつで、走っている公開は止めない', () => {
    expect(topLevel(DEPLOY, 'concurrency')).toBe('  group: pages\n  cancel-in-progress: false');
  });
});

describe('zexdoc.yml（S1-6 (d)）', () => {
  it('手動だけで走る', () => {
    expect(topLevel(ZEXDOC, 'on')).toBe('  workflow_dispatch:');
  });

  it('入れて、ZEXDOC を走らせるだけ。上限は 30 分', () => {
    const zexdoc = job(ZEXDOC, 'zexdoc');
    expect(runs(zexdoc)).toEqual(['npm ci', 'npm run test:zexdoc']);
    expect(zexdoc).toMatch(/^ {4}timeout-minutes: 30$/m);
    expect(topLevel(ZEXDOC, 'permissions')).toBe('  contents: read');
  });
});

describe('どちらのワークフローも', () => {
  it.each(WORKFLOWS)('%s: アクションは決めたものだけで、メジャーの版で固定する', (_name, text) => {
    const used = uses(text);
    expect(used.length).toBeGreaterThan(0);
    for (const entry of used) {
      const [action = '', version] = entry.split('@');
      expect(ACTIONS, entry).toHaveProperty([action]);
      expect(version, entry).toBe(ACTIONS[action]);
    }
  });

  it.each(WORKFLOWS)('%s: 取り出しは、認証の情報を残さない', (_name, text) => {
    expect(uses(text)).toContain('actions/checkout@v7');
    expect(withOf(text, 'actions/checkout')).toMatch(/^ {10}persist-credentials: false$/m);
  });

  it.each(WORKFLOWS)('%s: Node.js 24（package.json の engines の範囲）で、npm のキャッシュを使う', (_name, text) => {
    const setup = withOf(text, 'actions/setup-node');
    expect(setup).toMatch(/^ {10}node-version: 24$/m);
    expect(setup).toMatch(/^ {10}cache: npm$/m);
    expect(PACKAGE.engines.node.split('||').map((range) => range.trim())).toContain('>=24.0.0');
  });

  it.each(WORKFLOWS)('%s: npm run は、どれも package.json にある', (_name, text) => {
    for (const command of runs(text)) {
      const script = /^npm run (\S+)$/.exec(command)?.[1];
      if (script !== undefined) {
        expect(PACKAGE.scripts, script).toHaveProperty([script]);
      }
    }
  });

  it.each(WORKFLOWS)('%s: どのジョブにも時間の上限がある', (_name, text) => {
    const jobs = topLevel(text, 'jobs').match(/^ {2}\S+:$/gm) ?? [];
    expect(jobs.length).toBeGreaterThan(0);
    for (const name of jobs) {
      expect(job(text, name.trim().slice(0, -1)), name).toMatch(/^ {4}timeout-minutes: \d+$/m);
    }
  });
});

describe('テストの制限時間', () => {
  it('node のテストは 1 件 30 秒まで（遅い実行環境でも、重いテストが時間切れにならない）', async () => {
    const config = (await import('../../vitest.config')) as {
      default: { test?: { projects?: readonly { test?: { name?: string; testTimeout?: number } }[] } };
    };
    const node = config.default.test?.projects?.find((project) => project.test?.name === 'node');
    expect(node?.test?.testTimeout).toBe(30_000);
  });
});
