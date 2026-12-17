import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isRelativeImportInside, listImports, listTypeScriptFiles, resolveRelativeImport } from '../helpers/import-scan';
import { nameReferences } from '../helpers/name-scan';

// src/share/（共有 URL の符号化と復号。docs/architecture.md S2c2-4）の境界:
//
// - import してよいのは src/share/ の中だけ（ほかの層・パッケージ・Node.js の組み込みは import しない）
// - ブラウザだけのもの（window・document など）にも、Node.js だけのもの（process・Buffer など）にも触れない
// - src/share/ を import してよいのは、画面（src/ui/）と MCP のサーバー（src/mcp/）だけ（公開の入口から。
//   画面の規則は tests/ui/boundaries.test.ts、MCP の規則は tests/mcp/boundaries.test.ts）
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const SHARE_DIR = join(SRC_DIR, 'share');

/** 触れない名前（ブラウザだけのもの、Node.js だけのもの、大域のオブジェクトそのもの）。 */
const FORBIDDEN_NAMES: ReadonlySet<string> = new Set([
  'window',
  'document',
  'location',
  'navigator',
  'localStorage',
  'sessionStorage',
  'process',
  'Buffer',
  'require',
  'global',
  'globalThis',
]);

/** `specifier`（`file` に書いたもの）が、src/share/ そのものか、その中を指すか。 */
function pointsIntoShare(file: string, specifier: string): boolean {
  const target = resolveRelativeImport(file, specifier);
  if (target === undefined) {
    return false;
  }
  const fromShare = relative(SHARE_DIR, target);
  return fromShare === '' || (!fromShare.startsWith('..') && !isAbsolute(fromShare));
}

describe('src/share の境界', () => {
  it('検査対象のファイルが存在し、公開の入口がある', () => {
    const files = listTypeScriptFiles(SHARE_DIR);
    expect(files.length).toBeGreaterThan(0);
    expect(files).toContain(join(SHARE_DIR, 'index.ts'));
  });

  it('src/share の中だけを import する', () => {
    const outside = listImports(SHARE_DIR)
      .filter(({ file, specifier }) => !isRelativeImportInside(SHARE_DIR, file, specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(outside).toEqual([]);
  });

  it('ブラウザだけのもの・Node.js だけのものに触れない', () => {
    const found = listTypeScriptFiles(SHARE_DIR).flatMap((file) =>
      nameReferences(file, readFileSync(file, 'utf8'), FORBIDDEN_NAMES).map(({ name }) => `${file.slice(SHARE_DIR.length + 1)}: ${name}`),
    );
    expect(found).toEqual([]);
  });

  it.each([
    ['src/core', join(SRC_DIR, 'core')],
    ['src/assembler', join(SRC_DIR, 'assembler')],
    ['src/explain', join(SRC_DIR, 'explain')],
    ['src/loader', join(SRC_DIR, 'loader')],
    ['src/roms', join(SRC_DIR, 'roms')],
  ])('%s は src/share を import していない', (_name, dir) => {
    const users = listImports(dir).filter(({ file, specifier }) => pointsIntoShare(file, specifier) || /(^|\/)share(\/|$)/.test(specifier));
    expect(users).toEqual([]);
  });

  it('画面は、公開の入口から src/share を使っている（検査の空振りを防ぐ）', () => {
    const users = listImports(join(SRC_DIR, 'ui')).filter(({ file, specifier }) => pointsIntoShare(file, specifier));
    expect(users.length).toBeGreaterThan(0);
    expect(users.filter(({ file, specifier }) => {
      const target = resolveRelativeImport(file, specifier);
      return target !== SHARE_DIR && target !== join(SHARE_DIR, 'index');
    })).toEqual([]);
  });
});
