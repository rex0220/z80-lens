import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isRelativeImportInside, listImports, listTypeScriptFiles, resolveRelativeImport } from '../helpers/import-scan';
import { nameReferences } from '../helpers/name-scan';

// src/disk/（CP/M のディスクの形とファイルの読み書き。docs/architecture.md S3b-5）の境界:
//
// - import してよいのは src/disk/ の中だけ（ほかの層・パッケージ・Node.js の組み込みは import しない）
// - ブラウザだけのもの（window・document など）にも、Node.js だけのもの（process・Buffer など）にも触れない
// - src/disk/ を import してよいのは、画面（src/ui/）だけ。core・MCP などのほかの層は import しない
//   （MCP の規則は tests/mcp/boundaries.test.ts にもある）
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const DISK_DIR = join(SRC_DIR, 'disk');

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

/** `specifier`（`file` に書いたもの）が、src/disk/ そのものか、その中を指すか。 */
function pointsIntoDisk(file: string, specifier: string): boolean {
  const target = resolveRelativeImport(file, specifier);
  if (target === undefined) {
    return false;
  }
  const fromDisk = relative(DISK_DIR, target);
  return fromDisk === '' || (!fromDisk.startsWith('..') && !isAbsolute(fromDisk));
}

/**
 * `specifier`（`file` に書いたもの）が、src/disk/ を指すか。相対パスは、行き先で見る。相対パスでないもの
 * （パッケージの形・絶対パス・文字列でない式）は、`disk` という区切りがあれば、指すものとみなす。
 */
function pointsToDisk(file: string, specifier: string): boolean {
  if (resolveRelativeImport(file, specifier) !== undefined) {
    return pointsIntoDisk(file, specifier);
  }
  return /(^|\/)disk(\/|$)/.test(specifier);
}

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  const FROM_ROMS = join(SRC_DIR, 'roms', 'cpm', 'index.ts');

  it.each([
    ['../../disk'],
    ['../../disk/index'],
    ['../../disk/file-system'],
    ['../cpm/../../disk/format'],
    ['disk'],
    ['src/disk/index'],
    ['/work/src/disk'],
  ])('%s は src/disk を指す', (specifier) => {
    expect(pointsToDisk(FROM_ROMS, specifier)).toBe(true);
  });

  it.each([
    // リポジトリの os/cpm/disk/（初期ディスクに入れるテキスト）は、src/disk/ ではない。
    ['../../../os/cpm/disk/README.TXT?raw'],
    ['../../diskette'],
    ['../../core'],
    ['./disk-names'],
    ['react'],
  ])('%s は src/disk を指さない', (specifier) => {
    expect(pointsToDisk(FROM_ROMS, specifier)).toBe(false);
  });
});

describe('src/disk の境界', () => {
  it('検査対象のファイルが存在し、公開の入口がある', () => {
    const files = listTypeScriptFiles(DISK_DIR);
    expect(files.length).toBeGreaterThan(0);
    expect(files).toContain(join(DISK_DIR, 'index.ts'));
  });

  it('src/disk の中だけを import する', () => {
    const imports = listImports(DISK_DIR);
    expect(imports.length).toBeGreaterThan(0);
    const outside = imports
      .filter(({ file, specifier }) => !isRelativeImportInside(DISK_DIR, file, specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(outside).toEqual([]);
  });

  it('ブラウザだけのもの・Node.js だけのものに触れない', () => {
    const found = listTypeScriptFiles(DISK_DIR).flatMap((file) =>
      nameReferences(file, readFileSync(file, 'utf8'), FORBIDDEN_NAMES).map(({ name }) => `${file.slice(DISK_DIR.length + 1)}: ${name}`),
    );
    expect(found).toEqual([]);
  });

  it.each([
    ['src/core', join(SRC_DIR, 'core')],
    ['src/assembler', join(SRC_DIR, 'assembler')],
    ['src/explain', join(SRC_DIR, 'explain')],
    ['src/loader', join(SRC_DIR, 'loader')],
    ['src/mcp', join(SRC_DIR, 'mcp')],
    ['src/roms', join(SRC_DIR, 'roms')],
    ['src/share', join(SRC_DIR, 'share')],
  ])('%s は src/disk を import していない', (_name, dir) => {
    const users = listImports(dir).filter(({ file, specifier }) => pointsToDisk(file, specifier));
    expect(users).toEqual([]);
  });
});
