import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isRelativeImportInside,
  listImports,
  listTypeScriptFiles,
  resolveRelativeImport,
} from '../helpers/import-scan';

// src/explain/ が import してよいもの（docs/architecture.md S2b-3 (a)）:
//
// - src/explain/ の中
// - core と assembler の公開 API（それぞれの index.ts）。内部のファイルは直接 import しない
//
// パッケージ・React・DOM・画面の言語の辞書は使わない。window・document などグローバルの参照は、
// DOM の型を含めない tsconfig.json による型チェック（npm run typecheck）が検出する。
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const EXPLAIN_DIR = join(SRC_DIR, 'explain');
const CORE_DIR = join(SRC_DIR, 'core');
const ASSEMBLER_DIR = join(SRC_DIR, 'assembler');
const ROMS_DIR = join(SRC_DIR, 'roms');

/** `relativeFile`（src/explain/ からの相対パス）に書かれた `specifier` が、規則に合うか。 */
function isAllowed(relativeFile: string, specifier: string): boolean {
  const file = join(EXPLAIN_DIR, relativeFile);
  if (isRelativeImportInside(EXPLAIN_DIR, file, specifier)) {
    return true;
  }
  if (!specifier.startsWith('../')) {
    return false;
  }
  const target = resolveRelativeImport(file, specifier);
  return [CORE_DIR, ASSEMBLER_DIR].some((dir) => target === dir || target === join(dir, 'index'));
}

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  it.each([
    ['explain.ts', './types'],
    ['explain.ts', '../core'],
    ['explain.ts', '../core/index'],
    ['explain.ts', '../assembler'],
    ['explain.ts', '../assembler/index'],
    ['sub/file.ts', '../types'],
    ['sub/file.ts', '../../core'],
  ])('%s から %s は許可', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(true);
  });

  it.each([
    ['explain.ts', '../core/cpu/alu'],
    ['explain.ts', '../core/cpu/z80'],
    ['explain.ts', '../assembler/disassembler'],
    ['explain.ts', '../ui/i18n'],
    ['explain.ts', '../ui/model/format'],
    ['explain.ts', '../roms/samples'],
    ['explain.ts', '..'],
    ['explain.ts', 'react'],
    ['explain.ts', '@asm80/core'],
    ['explain.ts', 'node:fs'],
    ['explain.ts', ''],
    ['sub/file.ts', '../../core/cpu/flags'],
  ])('%s から %s は違反', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(false);
  });
});

describe('src/explain の import の境界', () => {
  it('検査対象のファイルが存在し、core と assembler の公開 API を実際に import している', () => {
    expect(listTypeScriptFiles(EXPLAIN_DIR).length).toBeGreaterThan(0);
    const specifiers = listImports(EXPLAIN_DIR).map(({ specifier }) => specifier);
    expect(specifiers).toContain('../core');
    expect(specifiers).toContain('../assembler');
  });

  it('規則に合わない import が無い', () => {
    const violations = listImports(EXPLAIN_DIR)
      .filter(({ relativeFile, specifier }) => !isAllowed(relativeFile, specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(violations).toEqual([]);
  });

  it.each([
    ['src/core', CORE_DIR],
    ['src/assembler', ASSEMBLER_DIR],
    ['src/roms', ROMS_DIR],
  ])('%s は src/explain を import していない（依存は explain → core・assembler の一方向）', (_name, dir) => {
    const backward = listImports(dir).filter(({ specifier }) => /(^|\/)explain(\/|$)/.test(specifier));
    expect(backward).toEqual([]);
  });
});
