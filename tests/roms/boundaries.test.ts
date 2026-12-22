import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isRelativeImportInside, listImports, listTypeScriptFiles } from '../helpers/import-scan';

// src/roms/ はデータだけを置く（docs/architecture.md P2-9）。
//
// - import してよいのは src/roms/ の中だけ（型と、サンプル同士の集約）
// - core・assembler・UI・npm パッケージ・Node.js は import しない
// - CP/M モードの部品（src/roms/cpm/index.ts。docs/architecture.md S3b-7）だけは、リポジトリの os/cpm/ の
//   ビルド済みの 3 つと README.TXT、アセンブリのサンプルのソースとビルド済み（samples/ の 6 つ。CS-3）を、文字として
//   読む（決めた 10 の行き先だけ。`?raw` も含めて、そのままの文字）
// - lrexos モードの部品（src/roms/lrexos/index.ts。docs/architecture.md S4b-3 (c)）だけは、os/lrexos/ の OS のイメージ・
//   初期 FS・マニフェストを、文字として読む（決めた 3 つの行き先だけ）。許す一覧は、CP/M と lrexos で別々に持つ
//   （CP/M の部品が os/lrexos/ を読む、なども断る。S4b-9 (b)）
// - core と assembler は src/roms/ を import しない（サンプルを使うのは UI とテスト）
const ROMS_DIR = fileURLToPath(new URL('../../src/roms', import.meta.url));
const CORE_DIR = fileURLToPath(new URL('../../src/core', import.meta.url));
const ASSEMBLER_DIR = fileURLToPath(new URL('../../src/assembler', import.meta.url));

/** CP/M モードの部品が、文字として読むファイル（src/roms/cpm/index.ts に書く行き先）。 */
const CPM_PART_FILES: ReadonlySet<string> = new Set([
  '../../../os/cpm/build/zlos.ihx?raw',
  '../../../os/cpm/build/hello.ihx?raw',
  '../../../os/cpm/build/copy.ihx?raw',
  '../../../os/cpm/disk/README.TXT?raw',
  '../../../os/cpm/samples/LED.ASM?raw',
  '../../../os/cpm/samples/DIP.ASM?raw',
  '../../../os/cpm/samples/SEG7.ASM?raw',
  '../../../os/cpm/samples/led.ihx?raw',
  '../../../os/cpm/samples/dip.ihx?raw',
  '../../../os/cpm/samples/seg7.ihx?raw',
]);

/** lrexos モードの部品が、文字として読むファイル（src/roms/lrexos/index.ts に書く行き先）。 */
const LREXOS_PART_FILES: ReadonlySet<string> = new Set([
  '../../../os/lrexos/lrexos.ihx?raw',
  '../../../os/lrexos/manifest.json?raw',
  '../../../os/lrexos/rootfs.json?raw',
]);

/** `relativeFile`（src/roms/ からの相対パス）に書かれた `specifier` が、規則に合うか。 */
function isAllowed(relativeFile: string, specifier: string): boolean {
  if (relativeFile === 'cpm/index.ts' && CPM_PART_FILES.has(specifier)) {
    return true;
  }
  if (relativeFile === 'lrexos/index.ts' && LREXOS_PART_FILES.has(specifier)) {
    return true;
  }
  return isRelativeImportInside(ROMS_DIR, join(ROMS_DIR, relativeFile), specifier);
}

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  it.each([
    ['samples/index.ts', './types'],
    ['samples/index.ts', './led-counter'],
    ['samples/led-counter.ts', './types'],
    ['index.ts', './samples'],
    ['basic/index.ts', '../samples/types'],
    ['basic/index.ts', './tiny-basic'],
    ['basic/tiny-basic.ts', '../samples/types'],
    ['presets.ts', './basic'],
    ['presets.ts', './samples'],
    ['cpm/index.ts', '../../../os/cpm/build/zlos.ihx?raw'],
    ['cpm/index.ts', '../../../os/cpm/build/hello.ihx?raw'],
    ['cpm/index.ts', '../../../os/cpm/build/copy.ihx?raw'],
    ['cpm/index.ts', '../../../os/cpm/disk/README.TXT?raw'],
    ['cpm/index.ts', '../../../os/cpm/samples/LED.ASM?raw'],
    ['cpm/index.ts', '../../../os/cpm/samples/DIP.ASM?raw'],
    ['cpm/index.ts', '../../../os/cpm/samples/SEG7.ASM?raw'],
    ['cpm/index.ts', '../../../os/cpm/samples/led.ihx?raw'],
    ['cpm/index.ts', '../../../os/cpm/samples/dip.ihx?raw'],
    ['cpm/index.ts', '../../../os/cpm/samples/seg7.ihx?raw'],
    ['lrexos/index.ts', '../../../os/lrexos/lrexos.ihx?raw'],
    ['lrexos/index.ts', '../../../os/lrexos/manifest.json?raw'],
    ['lrexos/index.ts', '../../../os/lrexos/rootfs.json?raw'],
  ])('%s から %s は許可', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(true);
  });

  it.each([
    ['samples/index.ts', '../../core'],
    ['samples/index.ts', '../../core/index'],
    ['samples/index.ts', '../../assembler'],
    ['samples/index.ts', '../../ui/App'],
    ['samples/index.ts', '../..'],
    ['samples/index.ts', '..'],
    ['index.ts', '.'],
    ['index.ts', '../core'],
    ['presets.ts', '../ui/model/run-scheduler'],
    ['basic/tiny-basic.ts', '../../core'],
    ['samples/index.ts', '@asm80/core'],
    ['samples/index.ts', 'react'],
    ['samples/index.ts', 'node:fs'],
    ['samples/index.ts', ''],
    ['cpm/index.ts', '../../../os/cpm/build/zlos.ihx'],
    ['cpm/index.ts', '../../../os/cpm/build/zlos.ihx?url'],
    ['cpm/index.ts', '../../../os/cpm/build/zlos.noi?raw'],
    ['cpm/index.ts', '../../../os/cpm/src/bdos.c?raw'],
    ['cpm/index.ts', '../../../os/cpm/apps/hello.c?raw'],
    ['cpm/index.ts', '../../../os/cpm/Makefile?raw'],
    ['cpm/index.ts', '../../../os/cpm/samples/led.ihx'],
    ['cpm/index.ts', '../../../os/cpm/samples/LED.ASM?url'],
    ['cpm/index.ts', '../../../os/cpm/samples/led.asm?raw'],
    ['cpm/index.ts', '../../../os/cpm/samples/OTHER.ASM?raw'],
    ['samples/index.ts', '../../../os/cpm/samples/LED.ASM?raw'],
    ['lrexos/index.ts', '../../../os/cpm/samples/led.ihx?raw'],
    ['cpm/index.ts', '../../../bsp/sdcc/examples/hello.ihx?raw'],
    ['cpm/index.ts', '../../core'],
    ['cpm/index.ts', '../../disk'],
    ['cpm/index.ts', '../../loader'],
    ['cpm/other.ts', '../../../os/cpm/build/zlos.ihx?raw'],
    ['index.ts', '../../os/cpm/build/zlos.ihx?raw'],
    ['samples/index.ts', '../../../os/cpm/build/zlos.ihx?raw'],
    ['basic/index.ts', '../../../os/cpm/disk/README.TXT?raw'],
    // CP/M と lrexos の許す一覧は、別々（4B3-m01）
    ['cpm/index.ts', '../../../os/lrexos/lrexos.ihx?raw'],
    ['cpm/index.ts', '../../../os/lrexos/rootfs.json?raw'],
    ['cpm/index.ts', '../../../os/lrexos/manifest.json?raw'],
    ['lrexos/index.ts', '../../../os/cpm/build/zlos.ihx?raw'],
    ['lrexos/index.ts', '../../../os/cpm/disk/README.TXT?raw'],
    // lrexos の部品が読むのは、決めた 3 つだけ
    ['lrexos/index.ts', '../../../os/lrexos/lrexos.noi?raw'],
    ['lrexos/index.ts', '../../../os/lrexos/LICENSE?raw'],
    ['lrexos/index.ts', '../../../os/lrexos/README.md?raw'],
    ['lrexos/index.ts', '../../../os/lrexos/lrexos.ihx'],
    ['lrexos/index.ts', '../../../os/lrexos/lrexos.ihx?url'],
    ['lrexos/index.ts', '../../../os/lrexos/rootfs.json'],
    ['lrexos/index.ts', '../../../os/lrexos/manifest.json'],
    ['lrexos/index.ts', '../../../os/lrexos.new/lrexos.ihx?raw'],
    ['lrexos/index.ts', '../../hostfs'],
    ['lrexos/index.ts', '../../ui/model/lrexos-kit'],
    ['lrexos/index.ts', '../../core'],
    ['lrexos/other.ts', '../../../os/lrexos/lrexos.ihx?raw'],
    ['index.ts', '../../os/lrexos/lrexos.ihx?raw'],
    ['samples/index.ts', '../../../os/lrexos/rootfs.json?raw'],
  ])('%s から %s は違反', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(false);
  });
});

describe('src/roms の import の境界', () => {
  it('検査対象のファイルが存在する（検査の空振りを防ぐ）', () => {
    expect(listTypeScriptFiles(ROMS_DIR).length).toBeGreaterThan(0);
  });

  it('一覧のファイルは、サンプルを import している（検査が実際の import を拾えている）', () => {
    const fromIndex = listImports(ROMS_DIR)
      .filter(({ relativeFile }) => relativeFile === join('samples', 'index.ts'))
      .map(({ specifier }) => specifier);
    expect(fromIndex).toContain('./led-counter');
    expect(fromIndex).toContain('./types');
    const fromPresets = listImports(ROMS_DIR)
      .filter(({ relativeFile }) => relativeFile === 'presets.ts')
      .map(({ specifier }) => specifier);
    expect(fromPresets).toEqual(expect.arrayContaining(['./basic', './samples']));
  });

  it('src/roms の外を import していない', () => {
    const violations = listImports(ROMS_DIR)
      .filter(({ relativeFile, specifier }) => !isAllowed(relativeFile, specifier))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(violations).toEqual([]);
  });

  it.each([
    ['src/core', CORE_DIR],
    ['src/assembler', ASSEMBLER_DIR],
  ])('%s は src/roms を import していない', (_name, dir) => {
    const backward = listImports(dir).filter(({ specifier }) => specifier.includes('roms'));
    expect(backward).toEqual([]);
  });
});
