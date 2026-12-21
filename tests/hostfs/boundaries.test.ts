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
// - src/hostfs/ を import してよい層は、画面（src/ui/）だけ（Stage 4b。docs/architecture.md S4b-3 (c)・S4b-9 (b)）。
//   画面が読むのは、公開の入口（src/hostfs/index.ts）だけ。値（関数・定数）を import するのは
//   src/ui/model/lrexos-kit.ts だけで、ほかのファイルは型だけ（`import type`）。src/hostfs/ のコードを、始めに読む
//   ファイルに入れないため（lrexos-kit.ts は、lrexos モードを選んだときに `import()` で読む）。
//   ほかの層（core・roms・mcp など）は import しない（core は、ファイルの木を持たない）
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const HOSTFS_DIR = join(SRC_DIR, 'hostfs');
const CORE_DIR = join(SRC_DIR, 'core');
const UI_DIR = join(SRC_DIR, 'ui');
/** src/ui/ の中で、src/hostfs/ の値を import してよい、ただ 1 つのファイル。 */
const LREXOS_KIT_FILE = join(UI_DIR, 'model', 'lrexos-kit.ts');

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

/** `specifier`（`file` に書いたもの）が、src/hostfs/ の公開の入口（フォルダーそのものか、その index）を指すか。 */
function isHostFsApi(file: string, specifier: string): boolean {
  const target = resolveRelativeImport(file, specifier);
  return target === HOSTFS_DIR || target === join(HOSTFS_DIR, 'index');
}

/**
 * src/ui/ の `file` に書いた参照が、src/hostfs/ についての規則に合うか（src/hostfs/ を指さない参照は、ここでは問わない。
 * 画面の規則は tests/ui/boundaries.test.ts）。公開の入口だけを読み、値の参照は lrexos-kit.ts だけ。
 */
function isAllowedFromUi(file: string, specifier: string, typeOnly: boolean): boolean {
  if (!pointsToHostFs(file, specifier)) {
    return true;
  }
  return isHostFsApi(file, specifier) && (typeOnly || file === LREXOS_KIT_FILE);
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

  const WORKBENCH = join(UI_DIR, 'model', 'workbench.ts');
  const PANEL = join(UI_DIR, 'panels', 'FilePanel.tsx');
  const LOADER = join(UI_DIR, 'lrexos-kit-loader.ts');

  it.each([
    [LREXOS_KIT_FILE, '../../hostfs', false],
    [LREXOS_KIT_FILE, '../../hostfs/index', false],
    [LREXOS_KIT_FILE, '../../hostfs', true],
    [WORKBENCH, '../../hostfs', true],
    [WORKBENCH, '../../hostfs/index', true],
    [PANEL, '../../hostfs', true],
    [LOADER, '../hostfs', true],
    [WORKBENCH, '../../core', false],
    [WORKBENCH, './lrexos-kit', false],
  ] as const)('src/ui の %s から %s（型だけ: %s）は許可', (file, specifier, typeOnly) => {
    expect(isAllowedFromUi(file, specifier, typeOnly)).toBe(true);
  });

  it.each([
    [WORKBENCH, '../../hostfs', false],
    [WORKBENCH, '../../hostfs/index', false],
    [PANEL, '../../hostfs', false],
    [LOADER, '../hostfs', false],
    [LREXOS_KIT_FILE, '../../hostfs/host-fs', false],
    [LREXOS_KIT_FILE, '../../hostfs/limits', false],
    [LREXOS_KIT_FILE, '../../hostfs/types', true],
    [WORKBENCH, '../../hostfs/types', true],
    [LREXOS_KIT_FILE, 'hostfs', false],
    [LREXOS_KIT_FILE, 'src/hostfs/index', true],
    [join(UI_DIR, 'model', 'lrexos-kit.tsx'), '../../hostfs', false],
  ] as const)('src/ui の %s から %s（型だけ: %s）は違反', (file, specifier, typeOnly) => {
    expect(isAllowedFromUi(file, specifier, typeOnly)).toBe(false);
  });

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
  ])('%s は src/hostfs を import していない（import してよいのは、画面だけ）', (_name, dir) => {
    const users = listImports(dir).filter(({ file, specifier }) => pointsToHostFs(file, specifier));
    expect(users).toEqual([]);
  });

  it('src/ui は src/hostfs の公開の入口だけを読み、値を import するのは src/ui/model/lrexos-kit.ts だけ', () => {
    const violations = listImports(UI_DIR)
      .filter(({ file, specifier, typeOnly }) => !isAllowedFromUi(file, specifier, typeOnly))
      .map(({ relativeFile, specifier, kind }) => `${relativeFile} -> ${specifier}（${kind}）`);
    expect(violations).toEqual([]);
  });

  it('src/ui/model/lrexos-kit.ts は、src/hostfs の公開の入口から、値を実際に import している（検査の空振りを防ぐ）', () => {
    const values = listImports(UI_DIR).filter(
      ({ file, specifier, typeOnly }) => file === LREXOS_KIT_FILE && !typeOnly && isHostFsApi(file, specifier),
    );
    expect(values.length).toBeGreaterThan(0);
  });
});
