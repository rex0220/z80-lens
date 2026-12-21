import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isRelativeImportInside,
  listImports,
  listTypeScriptFiles,
  resolveRelativeImport,
} from '../helpers/import-scan';

// src/ui/ が import してよいもの（docs/architecture.md P2-9）:
//
// - src/ui/ の中（スタイルシートを含む）
// - core と assembler と explain と loader と share の公開 API（それぞれの index.ts）。内部のファイルは直接 import しない
//   （explain は Stage 2b。docs/architecture.md S2b-3 (a)。loader は Stage 2c-1。S2c1-3 (a)。share は Stage 2c-2。S2c2-4）
// - disk（CP/M のディスクの形とファイルの読み書き。Stage 3b。docs/architecture.md S3b-5）の公開 API
// - hostfs（lrexos モードのホスト側のファイルシステム。Stage 4b。docs/architecture.md S4b-3 (c)）の公開 API。
//   ただし、値（関数・定数）を import するのは src/ui/model/lrexos-kit.ts だけで、ほかのファイルは型だけ
//   （`import type`。import-scan の typeOnly で見る。src/hostfs/ のコードを、始めに読むファイルに入れないため）
// - src/mcp/（MCP のサーバー。Stage 2c-2）は import しない
// - src/roms/ の中
// - UI 用のパッケージ（react、react-dom）
// - CodeMirror（@codemirror/*）は、src/ui/editor/ の中だけ
//
// そのうち src/ui/model/ は React に依存しないロジックで、import してよいのは
// src/ui/model/ の中、画面の言語の辞書（src/ui/i18n/）、core・assembler・explain・loader・share・disk・hostfs
// （上の限り方）の公開 API だけ。
// パッケージは import しない。
//
// src/ui/i18n/ は辞書と言語の決め方だけの純粋なデータ（docs/architecture.md S1-3 (a)）で、
// import してよいのは src/ui/i18n/ の中だけ。
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const UI_DIR = join(SRC_DIR, 'ui');
const MODEL_DIR = join(UI_DIR, 'model');
const I18N_DIR = join(UI_DIR, 'i18n');
const CORE_DIR = join(SRC_DIR, 'core');
const ASSEMBLER_DIR = join(SRC_DIR, 'assembler');
const EXPLAIN_DIR = join(SRC_DIR, 'explain');
const LOADER_DIR = join(SRC_DIR, 'loader');
const ROMS_DIR = join(SRC_DIR, 'roms');
const SHARE_DIR = join(SRC_DIR, 'share');
const DISK_DIR = join(SRC_DIR, 'disk');
const HOSTFS_DIR = join(SRC_DIR, 'hostfs');
/** src/hostfs/ の値を import してよい、ただ 1 つのファイル（src/ui/ からの相対パス）。 */
const HOSTFS_VALUE_USER = join('model', 'lrexos-kit.ts');

const EDITOR_DIR = join(UI_DIR, 'editor');

const UI_PACKAGES = new Set(['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client']);
/** エディタのフォルダーだけが import してよいパッケージ。 */
const EDITOR_PACKAGES = new Set(['@codemirror/state', '@codemirror/view', '@codemirror/commands']);

/** `specifier` が、core・assembler・explain・loader・share・disk の公開 API（フォルダーそのものか、その index）を指すか。 */
function isPublicApi(file: string, specifier: string): boolean {
  if (!specifier.startsWith('../')) {
    return false;
  }
  const target = resolveRelativeImport(file, specifier);
  return [CORE_DIR, ASSEMBLER_DIR, EXPLAIN_DIR, LOADER_DIR, SHARE_DIR, DISK_DIR].some(
    (dir) => target === dir || target === join(dir, 'index'),
  );
}

/** `specifier` が、画面の言語の辞書（src/ui/i18n/ のフォルダーそのもの、またはその中）を指すか。 */
function isI18nImport(file: string, specifier: string): boolean {
  if (isRelativeImportInside(I18N_DIR, file, specifier)) {
    return true;
  }
  return specifier.startsWith('../') && resolveRelativeImport(file, specifier) === I18N_DIR;
}

/** `specifier` が、hostfs の公開 API（フォルダーそのものか、その index）を指すか。 */
function isHostFsApi(file: string, specifier: string): boolean {
  if (!specifier.startsWith('../')) {
    return false;
  }
  const target = resolveRelativeImport(file, specifier);
  return target === HOSTFS_DIR || target === join(HOSTFS_DIR, 'index');
}

/**
 * `relativeFile`（src/ui/ からの相対パス）に書かれた `specifier` が、規則に合うか。`typeOnly` は、型だけの参照か
 * （import-scan の typeOnly。hostfs の公開 API は、lrexos-kit.ts のほかは型だけを許す）。
 */
function isAllowed(relativeFile: string, specifier: string, typeOnly = false): boolean {
  const file = join(UI_DIR, relativeFile);
  if (relativeFile.startsWith(`i18n${sep}`)) {
    return isRelativeImportInside(I18N_DIR, file, specifier);
  }
  if (isPublicApi(file, specifier)) {
    return true;
  }
  if (isHostFsApi(file, specifier)) {
    return typeOnly || relativeFile === HOSTFS_VALUE_USER;
  }
  const inModel = relativeFile.startsWith(`model${sep}`);
  if (inModel) {
    return isRelativeImportInside(MODEL_DIR, file, specifier) || isI18nImport(file, specifier);
  }
  if (relativeFile.startsWith(`editor${sep}`) && EDITOR_PACKAGES.has(specifier)) {
    return true;
  }
  return (
    UI_PACKAGES.has(specifier) ||
    isRelativeImportInside(UI_DIR, file, specifier) ||
    isRelativeImportInside(ROMS_DIR, file, specifier)
  );
}

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  it.each([
    ['main.tsx', 'react'],
    ['main.tsx', 'react-dom/client'],
    ['main.tsx', './App'],
    ['main.tsx', './theme.css'],
    ['main.tsx', '../assembler'],
    ['main.tsx', '../core'],
    ['main.tsx', '../core/index'],
    ['main.tsx', '../roms/samples'],
    ['main.tsx', '../roms/samples/types'],
    ['App.tsx', './model/workbench'],
    ['panels/RegisterPanel.tsx', '../model/format'],
    ['panels/RegisterPanel.tsx', './Panel'],
    ['panels/RegisterPanel.tsx', '../../core'],
    ['hooks/use-workbench.ts', 'react'],
    ['hooks/use-workbench.ts', '../model/workbench'],
    ['model/workbench.ts', './run-scheduler'],
    ['model/workbench.ts', '../../core'],
    ['model/workbench.ts', '../../assembler'],
    ['model/sub/file.ts', '../format'],
    ['model/sub/file.ts', '../../../core'],
    ['editor/marks.ts', '@codemirror/state'],
    ['editor/marks.ts', '@codemirror/view'],
    ['editor/source-editor-view.ts', '@codemirror/commands'],
    ['editor/highlight.ts', '../model/asm-tokens'],
    ['editor/SourceEditor.tsx', 'react'],
    ['panels/SourcePanel.tsx', '../editor/SourceEditor'],
    ['panels/SampleSelect.tsx', '../../roms/samples'],
    ['panels/SampleSelect.tsx', '../../roms/presets'],
    ['App.tsx', './i18n'],
    ['browser-lang.ts', './i18n'],
    ['hooks/use-lang.ts', '../i18n'],
    ['panels/LangToggle.tsx', '../i18n'],
    ['model/messages.ts', '../i18n'],
    ['model/messages.ts', '../i18n/en'],
    ['model/sub/file.ts', '../../i18n'],
    ['i18n/ja.ts', './en'],
    ['i18n/index.ts', './ja'],
    ['model/explain-text.ts', '../../explain'],
    ['model/explain-text.ts', '../../explain/index'],
    ['panels/ExplainPanel.tsx', '../../explain'],
    ['model/workbench.ts', '../../loader'],
    ['model/workbench.ts', '../../loader/index'],
    ['App.tsx', '../loader'],
    ['url-share.ts', '../share'],
    ['url-share.ts', '../share/index'],
    ['panels/ShareButton.tsx', '../../share'],
    ['model/sub/file.ts', '../../../share'],
  ])('%s から %s は許可', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(true);
  });

  it.each([
    [join('model', 'lrexos-kit.ts'), '../../hostfs', false],
    [join('model', 'lrexos-kit.ts'), '../../hostfs/index', false],
    [join('model', 'lrexos-kit.ts'), '../../hostfs', true],
    [join('model', 'workbench.ts'), '../../hostfs', true],
    [join('model', 'sub', 'file.ts'), '../../../hostfs', true],
    [join('panels', 'FilePanel.tsx'), '../../hostfs', true],
    ['lrexos-kit-loader.ts', '../hostfs', true],
    ['lrexos-kit-loader.ts', './model/lrexos-kit', false],
    ['lrexos-kit-loader.ts', '../roms/lrexos', false],
  ] as const)('%s から %s（型だけ: %s）は許可', (file, specifier, typeOnly) => {
    expect(isAllowed(file, specifier, typeOnly)).toBe(true);
  });

  it.each([
    [join('model', 'workbench.ts'), '../../hostfs', false],
    [join('model', 'workbench.ts'), '../../hostfs/index', false],
    [join('panels', 'FilePanel.tsx'), '../../hostfs', false],
    ['lrexos-kit-loader.ts', '../hostfs', false],
    ['App.tsx', '../hostfs', false],
    [join('model', 'lrexos-kit.ts'), '../../hostfs/host-fs', false],
    [join('model', 'lrexos-kit.ts'), '../../hostfs/types', true],
    [join('model', 'workbench.ts'), '../../hostfs/types', true],
    [join('model', 'lrexos-kit.ts'), 'hostfs', false],
    [join('model', 'lrexos-kit.ts'), '../../roms/lrexos', false],
    [join('model', 'lrexos-kit.tsx'), '../../hostfs', false],
    [join('i18n', 'en.ts'), '../../hostfs', true],
  ] as const)('%s から %s（型だけ: %s）は違反', (file, specifier, typeOnly) => {
    expect(isAllowed(file, specifier, typeOnly)).toBe(false);
  });

  it.each([
    ['main.tsx', '../core/cpu/z80'],
    ['main.tsx', '../core/board/board'],
    ['main.tsx', '../assembler/asm80-adapter'],
    ['main.tsx', '../assembler/disassembler'],
    ['main.tsx', '@asm80/core'],
    ['main.tsx', 'node:fs'],
    ['main.tsx', 'vite'],
    ['main.tsx', 'lodash'],
    ['main.tsx', '..'],
    ['main.tsx', '../../tests/helpers/fake-clock'],
    ['main.tsx', ''],
    ['panels/RegisterPanel.tsx', '../../core/cpu/state'],
    ['panels/RegisterPanel.tsx', '../../core/cpu/flags'],
    ['model/workbench.ts', 'react'],
    ['model/workbench.ts', 'react-dom/client'],
    ['model/workbench.ts', '../hooks/use-workbench'],
    ['model/workbench.ts', '../App'],
    ['model/workbench.ts', '../browser-clock'],
    ['model/workbench.ts', '../theme.css'],
    ['model/workbench.ts', '../../roms/samples'],
    ['model/workbench.ts', '../../roms/presets'],
    ['model/workbench.ts', '../../core/board/run'],
    ['model/workbench.ts', '../../assembler/types'],
    ['model/workbench.ts', '@asm80/core'],
    ['model/sub/file.ts', '../../App'],
    ['model/code-view.ts', '@codemirror/state'],
    ['model/code-view.ts', '../editor/marks'],
    ['panels/SourcePanel.tsx', '@codemirror/view'],
    ['panels/SourcePanel.tsx', '@codemirror/state'],
    ['App.tsx', '@codemirror/commands'],
    ['main.tsx', '@codemirror/view'],
    ['editor/marks.ts', '@codemirror/language'],
    ['editor/marks.ts', '@codemirror/lang-javascript'],
    ['editor/marks.ts', 'codemirror'],
    ['editor/marks.ts', '@asm80/core'],
    ['editor/marks.ts', '../../core/cpu/z80'],
    ['editorial/marks.ts', '@codemirror/state'],
    ['model/messages.ts', '../browser-lang'],
    ['model/messages.ts', '../hooks/use-lang'],
    ['i18n/en.ts', 'react'],
    ['i18n/en.ts', '../model/format'],
    ['i18n/en.ts', '../hooks/use-lang'],
    ['i18n/ja.ts', '../../core'],
    ['i18n/ja.ts', '../../assembler'],
    ['i18n/index.ts', '../../roms/samples'],
    ['i18n/index.ts', '..'],
    ['model/messages.ts', '../i18n-extra'],
    ['model/messages.ts', '..'],
    ['model/explain-text.ts', '../../explain/explain'],
    ['model/explain-text.ts', '../../explain/types'],
    ['panels/ExplainPanel.tsx', '../../explain/transfer'],
    ['i18n/en.ts', '../../explain'],
    ['model/workbench.ts', '../../loader/intel-hex'],
    ['model/workbench.ts', '../../loader/types'],
    ['i18n/en.ts', '../../loader'],
    ['url-share.ts', '../share/share-code'],
    ['url-share.ts', '../share/share-url'],
    ['i18n/en.ts', '../../share'],
    ['model/cpm-kit.ts', '../../disk/file-system'],
    ['model/cpm-kit.ts', '../../disk/format'],
    ['panels/DiskPanel.tsx', '../../disk/file-name'],
    ['model/cpm-kit.ts', '../../roms/cpm'],
    ['model/workbench.ts', '../../roms/cpm/index'],
    ['i18n/en.ts', '../../disk'],
    ['App.tsx', '../mcp'],
    ['App.tsx', '../mcp/index'],
    ['model/workbench.ts', '../../mcp/session'],
  ])('%s から %s は違反', (file, specifier) => {
    expect(isAllowed(file, specifier)).toBe(false);
  });
});

describe('src/ui の import の境界', () => {
  it('検査対象のファイルが存在する（検査の空振りを防ぐ）', () => {
    expect(listTypeScriptFiles(UI_DIR).length).toBeGreaterThan(0);
    expect(listTypeScriptFiles(MODEL_DIR).length).toBeGreaterThan(0);
    expect(listTypeScriptFiles(I18N_DIR).length).toBeGreaterThan(0);
  });

  it('.tsx のファイルと、スタイルシートの import も拾えている', () => {
    const imports = listImports(UI_DIR);
    const fromMain = imports
      .filter(({ relativeFile }) => relativeFile === 'main.tsx')
      .map(({ specifier }) => specifier);
    expect(fromMain).toContain('react-dom/client');
    expect(fromMain).toContain('./theme.css');
    expect(fromMain).toContain('../roms/presets');
  });

  it('規則に合わない import が無い', () => {
    const violations = listImports(UI_DIR)
      .filter(({ relativeFile, specifier, typeOnly }) => !isAllowed(relativeFile, specifier, typeOnly))
      .map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`);
    expect(violations).toEqual([]);
  });

  it('CodeMirror を import しているのは src/ui/editor だけで、実際に使われている', () => {
    const users = listImports(UI_DIR).filter(({ specifier }) => specifier.startsWith('@codemirror/'));
    expect(users.length).toBeGreaterThan(0);
    expect(users.filter(({ relativeFile }) => !relativeFile.startsWith(`editor${sep}`))).toEqual([]);
    expect(listTypeScriptFiles(EDITOR_DIR).length).toBeGreaterThan(0);
  });

  it('src/ui/model は React を import していない', () => {
    const reactUsers = listImports(MODEL_DIR).filter(({ specifier }) =>
      specifier.startsWith('react'),
    );
    expect(reactUsers).toEqual([]);
  });

  it.each([
    ['src/core', CORE_DIR],
    ['src/assembler', ASSEMBLER_DIR],
    ['src/explain', EXPLAIN_DIR],
    ['src/loader', LOADER_DIR],
    ['src/roms', ROMS_DIR],
    ['src/share', SHARE_DIR],
  ])('%s は src/ui を import していない（依存は ui → ほかの層の一方向）', (_name, dir) => {
    const backward = listImports(dir).filter(({ specifier }) => /(^|\/)ui(\/|$)/.test(specifier));
    expect(backward).toEqual([]);
  });
});
