import { readFileSync, readdirSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CPM_PARTS } from '../../src/roms/cpm';
import { moduleReferences, resolveRelativeImport } from '../helpers/import-scan';
import type { ModuleReference } from '../helpers/import-scan';

// CP/M モードの部品（src/roms/cpm/。docs/architecture.md S3b-7）:
//
// - 中身は、リポジトリに置いたファイル（os/cpm/build/ の 3 つ・os/cpm/disk/README.TXT・os/cpm/samples/ の 6 つ）そのまま
// - src/ の中で、リポジトリの os/cpm/ を指すのは src/roms/cpm/index.ts だけ（決めた 10。規則は tests/roms/boundaries.test.ts）。
//   os/ を指すのは、ほかに、lrexos モードの部品の src/roms/lrexos/index.ts の 3 つだけ（Stage 4b。docs/architecture.md
//   S4b-9 (b)。lrexos の部品そのものは tests/roms/lrexos.test.ts）
// - src/roms/cpm/ を読むのは、src/ui/cpm-kit-loader.ts の `import()` だけ（普通の import で読むと、始めに読む
//   ファイルに OS が入る。できあがったものは scripts/check-dist.mjs が見る）
const ROOT_DIR = fileURLToPath(new URL('../..', import.meta.url));
const SRC_DIR = join(ROOT_DIR, 'src');
const OS_DIR = join(ROOT_DIR, 'os');
const CPM_PARTS_DIR = join(SRC_DIR, 'roms', 'cpm');

function readRepositoryFile(path: string): string {
  return readFileSync(join(ROOT_DIR, ...path.split('/')), 'utf8');
}

/** `target` が、`dir` そのものか、その中か。 */
function isInside(dir: string, target: string): boolean {
  const fromDir = relative(dir, target);
  return fromDir === '' || (!fromDir.startsWith('..') && !isAbsolute(fromDir));
}

/** src/ の下の、TypeScript（`.ts`・`.tsx`。型だけの `.d.ts` も）のファイル。 */
function sourceFiles(): string[] {
  return readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.tsx?$/.test(path))
    .map((path) => join(SRC_DIR, path))
    .sort();
}

interface Found extends ModuleReference {
  /** src/ からの相対パス（区切りは `/`）。 */
  readonly from: string;
  readonly file: string;
}

/** src/ のすべてのファイルの、ほかのモジュールへの参照（import・export・`import()`・`new URL`・glob など）。 */
function allReferences(): Found[] {
  return sourceFiles().flatMap((file) =>
    moduleReferences(file, readFileSync(file, 'utf8')).map((reference) => ({
      ...reference,
      file,
      from: relative(SRC_DIR, file).split(sep).join('/'),
    })),
  );
}

/**
 * `specifier`（`file` に書いたもの）が、リポジトリの os/ を指すか。相対パスは、行き先で見る。相対パスでないもの
 * （絶対パス・文字列でない式など）は、`os` という区切りがあれば、指すものとみなす（`\` の区切りも）。
 */
function pointsToOs(file: string, specifier: string): boolean {
  const target = resolveRelativeImport(file, specifier);
  if (target !== undefined) {
    return isInside(OS_DIR, target);
  }
  return /(^|[\\/'"`])os([\\/]|$)/.test(specifier);
}

/** `specifier`（`file` に書いたもの）が、src/roms/cpm/ を指すか（`?raw` などの後ろの印は除いて見る）。 */
function pointsToParts(file: string, specifier: string): boolean {
  const target = resolveRelativeImport(file, specifier.replace(/[?#].*$/, ''));
  return target !== undefined && isInside(CPM_PARTS_DIR, target);
}

describe('部品の中身', () => {
  it('OS のイメージは、ビルド済みのファイルそのまま', () => {
    expect(CPM_PARTS.osHex).toBe(readRepositoryFile('os/cpm/build/zlos.ihx'));
    expect(CPM_PARTS.osHex.startsWith(':')).toBe(true);
  });

  it('プログラムは HELLO・COPY・LED・DIP・SEG7 の順で、ビルド済みのファイルそのまま', () => {
    expect(CPM_PARTS.programs).toEqual([
      { name: 'HELLO.COM', hex: readRepositoryFile('os/cpm/build/hello.ihx') },
      { name: 'COPY.COM', hex: readRepositoryFile('os/cpm/build/copy.ihx') },
      { name: 'LED.COM', hex: readRepositoryFile('os/cpm/samples/led.ihx') },
      { name: 'DIP.COM', hex: readRepositoryFile('os/cpm/samples/dip.ihx') },
      { name: 'SEG7.COM', hex: readRepositoryFile('os/cpm/samples/seg7.ihx') },
    ]);
  });

  it('テキストは README.TXT で、リポジトリのファイルそのまま', () => {
    expect(CPM_PARTS.texts).toEqual([{ name: 'README.TXT', text: readRepositoryFile('os/cpm/disk/README.TXT') }]);
    expect(CPM_PARTS.texts[0]?.text).toContain('Z80 Lens DOS');
  });

  it('アセンブリのソースは LED・DIP・SEG7 の順で、リポジトリのファイルそのまま', () => {
    expect(CPM_PARTS.sources).toEqual([
      { name: 'LED.ASM', text: readRepositoryFile('os/cpm/samples/LED.ASM') },
      { name: 'DIP.ASM', text: readRepositoryFile('os/cpm/samples/DIP.ASM') },
      { name: 'SEG7.ASM', text: readRepositoryFile('os/cpm/samples/SEG7.ASM') },
    ]);
  });

  it('6 つの Intel HEX は、互いに違う（取り違えていない）', () => {
    const texts = [CPM_PARTS.osHex, ...CPM_PARTS.programs.map(({ hex }) => hex)];
    expect(texts).toHaveLength(6);
    expect(new Set(texts).size).toBe(6);
  });
});

describe('規則そのもの（検査が空振りしないことの確認）', () => {
  const PARTS = join(CPM_PARTS_DIR, 'index.ts');
  const LOADER = join(SRC_DIR, 'ui', 'cpm-kit-loader.ts');

  it.each([
    [PARTS, '../../../os/cpm/build/zlos.ihx?raw'],
    [PARTS, '../../../os/cpm/disk/README.TXT?raw'],
    [PARTS, '../../../os'],
    [PARTS, '../../../os/'],
    [LOADER, '../../os/cpm/src/bdos.c?raw'],
    [LOADER, '../../os/**/*.ihx'],
    [LOADER, '/os/cpm/build/zlos.ihx?raw'],
    [LOADER, 'os/cpm/build/zlos.ihx'],
    [LOADER, String.raw`..\..\os\cpm\build\zlos.ihx`],
    [LOADER, "'../../os/cpm/build/' + name"],
    [LOADER, '`../../os/cpm/build/${name}.ihx`'],
  ])('%s の %s は os/ を指す', (file, specifier) => {
    expect(pointsToOs(file, specifier)).toBe(true);
  });

  it.each([
    [PARTS, './raw-text'],
    [PARTS, '../samples'],
    [PARTS, '../../../osaka/x'],
    [PARTS, '../../../bsp/sdcc/crt0.s'],
    [LOADER, './model/cpm-kit'],
    [LOADER, '../roms/cpm'],
    [LOADER, 'macos/x'],
    [LOADER, 'osaka/x'],
    [LOADER, '/osaka/x'],
    [LOADER, "'../../osaka/' + name"],
    [LOADER, 'react'],
    [LOADER, "'../chaos/' + name"],
  ])('%s の %s は os/ を指さない', (file, specifier) => {
    expect(pointsToOs(file, specifier)).toBe(false);
  });

  it.each([
    [LOADER, '../roms/cpm', true],
    [LOADER, '../roms/cpm/index', true],
    [LOADER, '../roms/cpm/index.ts?raw', true],
    [LOADER, '../roms/cpm?raw', true],
    [LOADER, '../roms/cpm#parts', true],
    [join(SRC_DIR, 'roms', 'presets.ts'), './cpm', true],
    [join(SRC_DIR, 'roms', 'presets.ts'), './cpm/raw-text', true],
    [PARTS, './raw-text', true],
    [LOADER, '../roms/cpmx', false],
    [LOADER, '../roms/samples', false],
    [LOADER, '../roms', false],
    [LOADER, './model/cpm-kit', false],
    [LOADER, 'roms/cpm', false],
  ])('%s の %s が src/roms/cpm/ を指すか', (file, specifier, expected) => {
    expect(pointsToParts(file, specifier)).toBe(expected);
  });
});

describe('src/ から os/ と部品への参照', () => {
  it('src/ のファイルと、その参照を拾えている（検査の空振りを防ぐ）', () => {
    const files = sourceFiles().map((file) => relative(SRC_DIR, file).split(sep).join('/'));
    expect(files).toEqual(expect.arrayContaining(['roms/cpm/index.ts', 'roms/cpm/raw-text.d.ts', 'ui/cpm-kit-loader.ts', 'ui/main.tsx']));
    expect(allReferences().length).toBeGreaterThan(100);
  });

  it('os/ を指すのは src/roms/cpm/index.ts の、普通の import の 10 と、src/roms/lrexos/index.ts の 3 つだけ', () => {
    const found = allReferences()
      .filter(({ file, specifier }) => pointsToOs(file, specifier))
      .map(({ from, specifier, kind, typeOnly }) => ({ from, specifier, kind, typeOnly }));
    expect(found).toEqual([
      ...[
        '../../../os/cpm/build/copy.ihx?raw',
        '../../../os/cpm/build/hello.ihx?raw',
        '../../../os/cpm/build/zlos.ihx?raw',
        '../../../os/cpm/disk/README.TXT?raw',
        '../../../os/cpm/samples/DIP.ASM?raw',
        '../../../os/cpm/samples/LED.ASM?raw',
        '../../../os/cpm/samples/SEG7.ASM?raw',
        '../../../os/cpm/samples/dip.ihx?raw',
        '../../../os/cpm/samples/led.ihx?raw',
        '../../../os/cpm/samples/seg7.ihx?raw',
      ].map((specifier) => ({ from: 'roms/cpm/index.ts', specifier, kind: 'import', typeOnly: false })),
      ...[
        '../../../os/lrexos/lrexos.ihx?raw',
        '../../../os/lrexos/manifest.json?raw',
        '../../../os/lrexos/rootfs.json?raw',
      ].map((specifier) => ({ from: 'roms/lrexos/index.ts', specifier, kind: 'import', typeOnly: false })),
    ]);
  });

  it('src/roms/cpm/ を読むのは、src/ui/cpm-kit-loader.ts の import() だけ', () => {
    const found = allReferences()
      .filter(({ file, specifier }) => !isInside(CPM_PARTS_DIR, file) && pointsToParts(file, specifier))
      .map(({ from, specifier, kind, literal }) => ({ from, specifier, kind, literal }));
    expect(found).toEqual([{ from: 'ui/cpm-kit-loader.ts', specifier: '../roms/cpm', kind: 'dynamic-import', literal: true }]);
  });

  it('src/roms/cpm/ の中の参照は、os/ の 10 だけ（ほかの部品を巻き込まない）', () => {
    const inside = allReferences().filter(({ file }) => isInside(CPM_PARTS_DIR, file));
    expect(inside.map(({ from }) => from)).toEqual(Array.from({ length: 10 }, () => 'roms/cpm/index.ts'));
  });
});
