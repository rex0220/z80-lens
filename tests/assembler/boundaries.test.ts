import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isRelativeImportInside,
  listImports,
  listTypeScriptFiles,
  resolveRelativeImport,
} from '../helpers/import-scan';

// src/assembler/ が import してよいもの（docs/architecture.md P2-9）:
//
// - src/assembler/ の中
// - core の公開 API（src/core/index.ts）。core の内部ファイルは直接 import しない
// - @asm80/core。ただし asm80-adapter.ts だけ。パッケージの中のファイルは、`DUP` を探すための
//   @asm80/core/parseLine.js だけ（同じく asm80-adapter.ts だけ。P2-5.3）
//
// window・document・process などグローバルの参照は、DOM と Node.js の型を含めない
// tsconfig.json による型チェック（npm run typecheck）が検出する。
const ASSEMBLER_DIR = fileURLToPath(new URL('../../src/assembler', import.meta.url));
const CORE_DIR = fileURLToPath(new URL('../../src/core', import.meta.url));

const LIBRARY = '@asm80/core';
const LIBRARY_LINE_PARSER = '@asm80/core/parseLine.js';
const LIBRARY_USER = 'asm80-adapter.ts';

/** `relativeFile`（src/assembler/ からの相対パス）に書かれた `specifier` が、規則に合うか。 */
function isAllowed(relativeFile: string, specifier: string): boolean {
  if (specifier === LIBRARY || specifier === LIBRARY_LINE_PARSER) {
    return relativeFile === LIBRARY_USER;
  }
  const file = join(ASSEMBLER_DIR, relativeFile);
  if (isRelativeImportInside(ASSEMBLER_DIR, file, specifier)) {
    return true;
  }
  const target = resolveRelativeImport(file, specifier);
  return target === CORE_DIR || target === join(CORE_DIR, 'index');
}

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  it.each([
    ['asm80-adapter.ts', './types'],
    ['asm80-adapter.ts', '@asm80/core'],
    ['asm80-adapter.ts', '@asm80/core/parseLine.js'],
    ['disassembler.ts', '../core'],
    ['disassembler.ts', '../core/index'],
    ['sub/file.ts', '../types'],
    ['sub/file.ts', '../../core'],
  ])('%s から %s は許可', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(true);
  });

  it.each([
    ['index.ts', '@asm80/core'],
    ['disassembler.ts', '@asm80/core'],
    ['sub/asm80-adapter.ts', '@asm80/core'],
    ['asm80-adapter.ts', '@asm80/core/asm.js'],
    ['asm80-adapter.ts', '@asm80/core/preprocessor.js'],
    ['asm80-adapter.ts', '@asm80/core/parseLine'],
    ['disassembler.ts', '@asm80/core/parseLine.js'],
    ['disassembler.ts', '../core/cpu/z80'],
    ['disassembler.ts', '../core/cpu/opcode-table'],
    ['disassembler.ts', '../ui/App'],
    ['disassembler.ts', '../roms/samples'],
    ['disassembler.ts', '..'],
    ['sub/file.ts', '../../ui/App'],
    ['sub/file.ts', '../../core/bus/types'],
    ['index.ts', 'react'],
    ['index.ts', 'node:fs'],
    ['index.ts', 'fs'],
    ['index.ts', ''],
  ])('%s から %s は違反', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(false);
  });
});

describe('src/assembler の import の境界', () => {
  it('検査対象のファイルが存在する（検査の空振りを防ぐ）', () => {
    expect(listTypeScriptFiles(ASSEMBLER_DIR).length).toBeGreaterThan(0);
  });

  it('アダプタは @asm80/core を import している（検査が実際の import を拾えている）', () => {
    const users = listImports(ASSEMBLER_DIR)
      .filter(({ specifier }) => specifier === LIBRARY || specifier === LIBRARY_LINE_PARSER)
      .map(({ relativeFile }) => relativeFile);
    expect(users.length).toBeGreaterThan(0);
    expect(new Set(users)).toEqual(new Set([LIBRARY_USER]));
  });

  it('規則に合わない import が無い', () => {
    const violations = listImports(ASSEMBLER_DIR)
      .filter(({ relativeFile, specifier }) => !isAllowed(relativeFile, specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(violations).toEqual([]);
  });

  it('src/core は src/assembler を import していない（依存は assembler → core の一方向）', () => {
    const backward = listImports(CORE_DIR).filter(({ specifier }) =>
      specifier.includes('assembler'),
    );
    expect(backward).toEqual([]);
  });
});
