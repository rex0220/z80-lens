import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isRelativeImportInside,
  listImports,
  listTypeScriptFiles,
  moduleReferences,
  resolveRelativeImport,
} from '../helpers/import-scan';
import { nameReferences } from '../helpers/name-scan';

// src/hostfs/（HostFS のサービス。docs/architecture.md S4a-7）の境界。要件書の Stage 4a の Z-04:
//
// - import してよいのは、src/hostfs/ の中と、core の公開 API（src/core/index.ts）の型だけ（値は import しない）
// - ブラウザだけのもの（window・TextEncoder・atob など）にも、Node.js だけのもの（process・Buffer など）にも触れない
//   （型は、DOM と Node.js の型を含めない tsconfig.json の型チェックも検出する）
// - Stage 4a の間、src/hostfs/ を import する層は無い（画面は Stage 4b。core は、ファイルの木を持たない）
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const HOSTFS_DIR = join(SRC_DIR, 'hostfs');
const CORE_DIR = join(SRC_DIR, 'core');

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
  'TextEncoder',
  'TextDecoder',
  'atob',
  'btoa',
  'Blob',
  'File',
  'FileReader',
  'fetch',
]);

/** `specifier` が core の公開 API（フォルダーそのものか、その index）を指すか。 */
function isCoreApi(file: string, specifier: string): boolean {
  if (!specifier.startsWith('../')) {
    return false;
  }
  const target = resolveRelativeImport(file, specifier);
  return target === CORE_DIR || target === join(CORE_DIR, 'index');
}

/** `relativeFile`（src/hostfs/ からの相対パス）に書かれた `specifier` が、行き先の規則に合うか。 */
function isAllowed(relativeFile: string, specifier: string): boolean {
  const file = join(HOSTFS_DIR, relativeFile);
  return isRelativeImportInside(HOSTFS_DIR, file, specifier) || isCoreApi(file, specifier);
}

/** `file` に書かれた `source` の、core の公開 API への値の参照の数（型だけの参照は数えない）。 */
function valueReferencesToCore(file: string, source: string): number {
  return moduleReferences(file, source).filter(({ specifier, typeOnly }) => !typeOnly && isCoreApi(file, specifier))
    .length;
}

/**
 * `specifier`（`file` に書いたもの）が、src/hostfs/ を指すか。相対パスは、行き先で見る。相対パスでないもの
 * （パッケージの形・絶対パス・文字列でない式）は、`hostfs` という区切りがあれば、指すものとみなす。
 */
function pointsToHostFs(file: string, specifier: string): boolean {
  const target = resolveRelativeImport(file, specifier);
  if (target !== undefined) {
    const fromHostFs = relative(HOSTFS_DIR, target);
    return fromHostFs === '' || (!fromHostFs.startsWith('..') && !isAbsolute(fromHostFs));
  }
  return /(^|\/)hostfs(\/|$)/.test(specifier);
}

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  it.each([
    ['host-fs.ts', './tree'],
    ['types.ts', '../core'],
    ['types.ts', '../core/index'],
    ['sub/file.ts', '../types'],
    ['sub/file.ts', '../../core'],
  ])('%s から %s は行き先として許可', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(true);
  });

  it.each([
    ['types.ts', '../core/devices/host-fs-service'],
    ['types.ts', '../core/board/board'],
    ['types.ts', '../loader'],
    ['types.ts', '../disk'],
    ['types.ts', '../share'],
    ['types.ts', '../ui/model/workbench'],
    ['types.ts', '..'],
    ['types.ts', 'react'],
    ['types.ts', 'node:fs'],
    ['types.ts', ''],
    ['sub/file.ts', '../../core/gate'],
  ])('%s から %s は違反', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(false);
  });

  const TYPES_FILE = join(HOSTFS_DIR, 'types.ts');

  it.each([
    ["import type { HostFsService } from '../core';", 0],
    ["export type { HostFsService } from '../core';", 0],
    ["import { HOST_FS_ERROR } from '../core';", 1],
    ["import { type HostFsService } from '../core';", 1],
    ["export { HOST_FS_ERROR } from '../core/index';", 1],
    ["import '../core';", 1],
    ["const core = import('../core');", 1],
    ["type Core = typeof import('../core');", 0],
  ] as const)('%j の、core の値の参照は %i 個', (source, count) => {
    expect(valueReferencesToCore(TYPES_FILE, source)).toBe(count);
  });

  const FROM_UI = join(SRC_DIR, 'ui', 'model', 'workbench.ts');

  it.each([['../../hostfs'], ['../../hostfs/index'], ['../../hostfs/host-fs'], ['hostfs'], ['src/hostfs/index']])(
    '%s は src/hostfs を指す',
    (specifier) => {
      expect(pointsToHostFs(FROM_UI, specifier)).toBe(true);
    },
  );

  it.each([['../../core'], ['../../core/devices/host-fs-service'], ['./hostfs-panel'], ['react']])(
    '%s は src/hostfs を指さない',
    (specifier) => {
      expect(pointsToHostFs(FROM_UI, specifier)).toBe(false);
    },
  );

  it('触れない名前の検査は、使っている名前を見つける', () => {
    const found = nameReferences(TYPES_FILE, 'const bytes = new TextEncoder().encode(atob(text));', FORBIDDEN_NAMES);
    expect(found.map(({ name }) => name).sort()).toEqual(['TextEncoder', 'atob']);
  });
});

describe('src/hostfs の境界', () => {
  it('検査対象のファイルが存在し、公開の入口があり、core の公開 API の型を実際に import している', () => {
    const files = listTypeScriptFiles(HOSTFS_DIR);
    expect(files).toContain(join(HOSTFS_DIR, 'index.ts'));
    const typeReferences = files.flatMap((file) =>
      moduleReferences(file, readFileSync(file, 'utf8')).filter(
        ({ specifier, typeOnly }) => typeOnly && isCoreApi(file, specifier),
      ),
    );
    expect(typeReferences.length).toBeGreaterThan(0);
  });

  it('行き先の規則に合わない import が無い', () => {
    const violations = listImports(HOSTFS_DIR)
      .filter(({ relativeFile, specifier }) => !isAllowed(relativeFile, specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(violations).toEqual([]);
  });

  it('core からは型だけを import する（値の import・副作用だけの import が無い）', () => {
    const offenders = listTypeScriptFiles(HOSTFS_DIR)
      .map((file) => ({ file, count: valueReferencesToCore(file, readFileSync(file, 'utf8')) }))
      .filter(({ count }) => count !== 0);
    expect(offenders).toEqual([]);
  });

  it('ブラウザだけのもの・Node.js だけのものに触れない', () => {
    const found = listTypeScriptFiles(HOSTFS_DIR).flatMap((file) =>
      nameReferences(file, readFileSync(file, 'utf8'), FORBIDDEN_NAMES).map(
        ({ name }) => `${file.slice(HOSTFS_DIR.length + 1)}: ${name}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it.each([
    ['src/core', join(SRC_DIR, 'core')],
    ['src/assembler', join(SRC_DIR, 'assembler')],
    ['src/disk', join(SRC_DIR, 'disk')],
    ['src/explain', join(SRC_DIR, 'explain')],
    ['src/loader', join(SRC_DIR, 'loader')],
    ['src/mcp', join(SRC_DIR, 'mcp')],
    ['src/roms', join(SRC_DIR, 'roms')],
    ['src/share', join(SRC_DIR, 'share')],
    ['src/ui', join(SRC_DIR, 'ui')],
  ])('%s は src/hostfs を import していない（Stage 4a の間。画面は Stage 4b）', (_name, dir) => {
    const users = listImports(dir).filter(({ file, specifier }) => pointsToHostFs(file, specifier));
    expect(users).toEqual([]);
  });
});
