import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DIST_FILES,
  MANIFEST_NAME,
  MAX_FILE_BYTES,
  MAX_MANIFEST_BYTES,
  NODE_FILE_OPS,
  USAGE,
  duplicateKey,
  importLrexos,
  main,
  readBounded,
} from '../../scripts/import-lrexos.mjs';

// scripts/import-lrexos.mjs（LrexOS の成果物の取り込み。docs/architecture.md S4b-3 (b)・(d)）。
// 道具を、一時のディレクトリ（作業用の os/lrexos/ を含む）で動かす。初めてと 2 回目の取り込み、確かめのそれぞれの
// 誤りで os/ のバイトが変わらないこと、名前を変える途中の失敗で前の組に戻ること、片づけの表の 4 つの行、
// 片づけの失敗、コマンドとして動かしたときの終了コード。
// 要件: Stage 4b の Z-05・REL-04。

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = join(ROOT, 'scripts', 'import-lrexos.mjs');
const COMMIT_1 = '1'.repeat(40);
const COMMIT_2 = 'abcdef0123456789abcdef0123456789abcdef01';

let made: string[] = [];

afterEach(() => {
  for (const dir of made) {
    chmodTree(dir);
    rmSync(dir, { recursive: true, force: true });
  }
  made = [];
});

/** 消せるように、書けるようにしておく（読むだけにしたテストのため）。 */
function chmodTree(dir: string): void {
  if (!existsSync(dir) || lstatSync(dir).isSymbolicLink()) {
    return;
  }
  chmodSync(dir, 0o755);
  if (lstatSync(dir).isDirectory()) {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (lstatSync(path).isDirectory()) {
        chmodTree(path);
      }
    }
  }
}

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'z80-lens-import-lrexos-'));
  made.push(dir);
  return dir;
}

type Files = Record<string, Buffer>;

/** 4 つのファイルの中身（`tag` で違う組を作る）。 */
function contentOf(tag: string): Files {
  return {
    LICENSE: Buffer.from(`MIT License (${tag})\n`),
    'lrexos.ihx': Buffer.from(`:01000000C936\n:00000001FF\n; ${tag}\n`),
    'lrexos.noi': Buffer.from(`DEF _bios_console_rx_ready 0xA0CA\n; ${tag}\n`),
    'rootfs.json': Buffer.from(`{"format":"lrexos-fs","version":1,"entries":[{"path":"/dev","type":"dir"}],"tag":"${tag}"}\n`),
  };
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** 正しいマニフェスト（`files` の中身から作る。`change` で最上位を替える）。 */
function manifestOf(files: Files, version: string, commit: string, change: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: 'lrexos',
    version,
    commit,
    sdcc: '4.6.0',
    files: DIST_FILES.map((path) => ({ path, size: files[path]?.length, sha256: sha256(files[path] ?? Buffer.alloc(0)) })),
    ...change,
  };
}

/** dist のディレクトリを作る。マニフェストは、オブジェクトなら JSON に、文字ならそのまま書く。 */
function writeDist(files: Files, manifest: unknown): string {
  const dir = join(tempDir(), 'dist');
  mkdirSync(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content);
  }
  writeFileSync(join(dir, MANIFEST_NAME), typeof manifest === 'string' ? manifest : `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

/** 版 `version` の正しい dist。 */
function validDist(tag = 'v1', version = '0.5.0', commit = COMMIT_1): { dir: string; files: Files } {
  const files = contentOf(tag);
  return { dir: writeDist(files, manifestOf(files, version, commit)), files };
}

/** リポジトリの根の代わり（os/ だけを持つ）。 */
function makeRoot(): string {
  const root = tempDir();
  mkdirSync(join(root, 'os'));
  return root;
}

/** ディレクトリの中身（パス → 中身の 16 進。フォルダーは 'dir'、リンクは 'link'）。 */
function tree(dir: string, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  if (!existsSync(dir)) {
    return result;
  }
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const key = `${prefix}${name}`;
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
      result[key] = 'link';
    } else if (stat.isDirectory()) {
      result[key] = 'dir';
      Object.assign(result, tree(path, `${key}/`));
    } else {
      result[key] = readFileSync(path).toString('hex');
    }
  }
  return result;
}

/** os/lrexos/ に置かれているはずの組（5 つと、あれば README）。 */
function expectedSet(dist: string, readme?: Buffer): Record<string, string> {
  const set: Record<string, string> = {};
  for (const name of [...DIST_FILES, MANIFEST_NAME]) {
    set[name] = readFileSync(join(dist, name)).toString('hex');
  }
  if (readme !== undefined) {
    set['README.md'] = readme.toString('hex');
  }
  return Object.fromEntries(Object.entries(set).sort(([a], [b]) => (a < b ? -1 : 1)));
}

const README = Buffer.from('# LrexOS (hand-written)\n');

/** 前の組を取り込み、手で README を置いたリポジトリの根。 */
function rootWithSet(): { root: string; before: Record<string, string> } {
  const root = makeRoot();
  const first = validDist('old', '0.4.0');
  expect(importLrexos(first.dir, root).code).toBe(0);
  writeFileSync(join(root, 'os', 'lrexos', 'README.md'), README);
  return { root, before: tree(join(root, 'os')) };
}

/** 名前の変更・消す・属性を読む操作を、条件に合うときに失敗させる操作（属性は EACCES で失敗させる）。 */
function failingOps(fail: {
  rename?: (from: string, to: string) => boolean;
  remove?: (path: string) => boolean;
  lstat?: (path: string) => boolean;
}) {
  return {
    lstat: (path: string) => {
      if (fail.lstat?.(path) === true) {
        throw Object.assign(new Error(`injected lstat failure: ${path}`), { code: 'EACCES' });
      }
      return NODE_FILE_OPS.lstat(path);
    },
    rename: (from: string, to: string) => {
      if (fail.rename?.(from, to) === true) {
        throw new Error(`injected rename failure: ${from} -> ${to}`);
      }
      NODE_FILE_OPS.rename(from, to);
    },
    remove: (path: string) => {
      if (fail.remove?.(path) === true) {
        throw new Error(`injected remove failure: ${path}`);
      }
      NODE_FILE_OPS.remove(path);
    },
  };
}

const endsWith = (path: string, tail: string): boolean => path.endsWith(join('os', tail));

describe('取り込み', () => {
  it('初めて（os/lrexos/ が無い）: 5 つのファイルを、そのまま置く。作業のディレクトリは残らない', () => {
    const root = makeRoot();
    const { dir } = validDist();
    const result = importLrexos(dir, root);
    expect(result).toEqual({
      code: 0,
      out: [`${join(root, 'os', 'lrexos')} に LrexOS 0.5.0（コミット ${COMMIT_1}）を取り込みました`],
      err: [],
    });
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(dir));
    expect(readdirSync(join(root, 'os'))).toEqual(['lrexos']);
  });

  it('2 回目: 新しい組に置き換え、手で書いた README.md は残る。作業のディレクトリは残らない', () => {
    const { root } = rootWithSet();
    const { dir } = validDist('new', '0.5.0', COMMIT_2);
    const result = importLrexos(dir, root);
    expect(result.code).toBe(0);
    expect(result.out).toEqual([`${join(root, 'os', 'lrexos')} に LrexOS 0.5.0（コミット ${COMMIT_2}）を取り込みました`]);
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(dir, README));
    expect(readdirSync(join(root, 'os'))).toEqual(['lrexos']);
  });

  it('README.md が無い組の 2 回目は、README.md を作らない', () => {
    const root = makeRoot();
    expect(importLrexos(validDist('a').dir, root).code).toBe(0);
    const { dir } = validDist('b');
    expect(importLrexos(dir, root).code).toBe(0);
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(dir));
  });

  it('このリポジトリの成果物（os/lrexos/ の 5 つ）を、取り込める（同じ組になる）', () => {
    const source = join(tempDir(), 'dist');
    mkdirSync(source);
    for (const name of [...DIST_FILES, MANIFEST_NAME]) {
      copyFileSync(join(ROOT, 'os', 'lrexos', name), join(source, name));
    }
    const root = makeRoot();
    const result = importLrexos(source, root);
    expect(result.code).toBe(0);
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(join(ROOT, 'os', 'lrexos')));
  });

  it('境界: 版 0.0.0、大きさ 0 のファイルを受ける', () => {
    const files = { ...contentOf('zero'), LICENSE: Buffer.alloc(0) };
    const dir = writeDist(files, manifestOf(files, '0.0.0', COMMIT_1));
    const root = makeRoot();
    expect(importLrexos(dir, root).code).toBe(0);
    expect(readFileSync(join(root, 'os', 'lrexos', 'LICENSE')).length).toBe(0);
  });

  it('境界: manifest.json がちょうど上限の大きさ（64 KiB）なら受ける', () => {
    const files = contentOf('max');
    const text = JSON.stringify(manifestOf(files, '0.5.0', COMMIT_1));
    const dir = writeDist(files, `${text}${' '.repeat(MAX_MANIFEST_BYTES - text.length)}`);
    expect(readFileSync(join(dir, MANIFEST_NAME)).length).toBe(MAX_MANIFEST_BYTES);
    expect(importLrexos(dir, makeRoot()).code).toBe(0);
  });

  it('境界: ちょうど上限の大きさ（8 MiB）のファイルを受ける', () => {
    const files = { ...contentOf('big'), 'rootfs.json': Buffer.alloc(MAX_FILE_BYTES, 0x20) };
    const dir = writeDist(files, manifestOf(files, '0.5.0', COMMIT_1));
    const root = makeRoot();
    expect(importLrexos(dir, root).code).toBe(0);
    expect(readFileSync(join(root, 'os', 'lrexos', 'rootfs.json')).length).toBe(MAX_FILE_BYTES);
  });

  it('別々のオブジェクトの同じ名前のキー（files の各項目の path など）は、重複ではない', () => {
    expect(duplicateKey(JSON.stringify(GOOD))).toBeUndefined();
  });

  it('マニフェストの files の順は問わない', () => {
    const files = contentOf('order');
    const manifest = manifestOf(files, '0.5.0', COMMIT_1);
    const dir = writeDist(files, { ...manifest, files: [...(manifest.files as unknown[])].reverse() });
    expect(importLrexos(dir, makeRoot()).code).toBe(0);
  });
});

/** 誤りの dist を作るもの（名前、作り方、理由の文に含むもの）。 */
type BadCase = readonly [string, () => string, string];

const FILES = contentOf('bad');
const GOOD = manifestOf(FILES, '0.5.0', COMMIT_1);
const ITEMS = GOOD.files as Record<string, unknown>[];

function withManifest(manifest: unknown): () => string {
  return () => writeDist(FILES, manifest);
}

function withItems(items: unknown): () => string {
  return withManifest({ ...GOOD, files: items });
}

function withItem(index: number, item: unknown): () => string {
  return withItems(ITEMS.map((original, at) => (at === index ? item : original)));
}

const { sdcc: _sdcc, ...WITHOUT_SDCC } = GOOD;

const BAD_CASES: readonly BadCase[] = [
  // 1. マニフェスト
  ['マニフェストが無い', () => {
    const dir = writeDist(FILES, GOOD);
    rmSync(join(dir, MANIFEST_NAME));
    return dir;
  }, 'manifest.json が、普通のファイルとして ありません'],
  ['マニフェストがシンボリックリンク', () => {
    const dir = writeDist(FILES, GOOD);
    const real = join(dir, '..', 'real-manifest.json');
    writeFileSync(real, `${JSON.stringify(GOOD)}\n`);
    rmSync(join(dir, MANIFEST_NAME));
    symlinkSync(real, join(dir, MANIFEST_NAME));
    return dir;
  }, 'manifest.json が、普通のファイルとして ありません'],
  ['マニフェストがディレクトリ', () => {
    const dir = writeDist(FILES, GOOD);
    rmSync(join(dir, MANIFEST_NAME));
    mkdirSync(join(dir, MANIFEST_NAME));
    return dir;
  }, 'manifest.json が、普通のファイルとして ありません'],
  ['JSON でない', withManifest('{"name": "lrexos",'), 'manifest.json が JSON ではありません'],
  ['空のファイル', withManifest(''), 'manifest.json が JSON ではありません'],
  ['並び', withManifest([GOOD]), '最上位のキーは、name・version・commit・sdcc・files の 5 つです'],
  ['null', withManifest('null'), '最上位のキーは'],
  ['キーが足りない（sdcc）', withManifest(WITHOUT_SDCC), '最上位のキーは'],
  ['余分なキー', withManifest({ ...GOOD, date: '2026-12-21' }), '最上位のキーは'],
  // 重複キー（4B4-M02。JSON.parse は後のものだけを残す）
  ['最上位に同じキー（前が誤り）', withManifest(`{"name":0,${JSON.stringify(GOOD).slice(1)}`), 'キー "name" が 2 つあります'],
  ['最上位に同じキー（エスケープで同じ名前）', withManifest(`{"n\\u0061me":"x",${JSON.stringify(GOOD).slice(1)}`), 'キー "name" が 2 つあります'],
  ['項目に同じキー', withManifest(JSON.stringify(GOOD).replace('"size":', '"size":0,"size":')), 'キー "size" が 2 つあります'],
  // 大きさの上限（4B4-M03）
  ['manifest.json が上限を 1 バイト超える', withManifest(`${JSON.stringify(GOOD)}${' '.repeat(MAX_MANIFEST_BYTES - JSON.stringify(GOOD).length + 1)}`), `manifest.json が大きすぎます（${MAX_MANIFEST_BYTES + 1} バイト`],
  ['size が上限を 1 超える', withItem(0, { ...ITEMS[0], size: MAX_FILE_BYTES + 1 }), `LICENSE の size が、上限（${MAX_FILE_BYTES} バイト）を超えています`],
  ['name が違う', withManifest({ ...GOOD, name: 'lrexos2' }), 'name が "lrexos" ではありません: "lrexos2"'],
  ['version が 数.数', withManifest({ ...GOOD, version: '0.5' }), 'version が 数.数.数 ではありません: "0.5"'],
  ['version の頭に v', withManifest({ ...GOOD, version: 'v0.5.0' }), 'version が 数.数.数 ではありません'],
  ['version の頭に 0', withManifest({ ...GOOD, version: '0.05.0' }), 'version が 数.数.数 ではありません'],
  ['version が数', withManifest({ ...GOOD, version: 5 }), 'version が 数.数.数 ではありません: 5'],
  ['commit が 39 文字', withManifest({ ...GOOD, commit: '1'.repeat(39) }), 'commit が 40 文字の小文字の 16 進ではありません'],
  ['commit が 41 文字', withManifest({ ...GOOD, commit: '1'.repeat(41) }), 'commit が 40 文字の小文字の 16 進ではありません'],
  ['commit が大文字', withManifest({ ...GOOD, commit: 'A'.repeat(40) }), 'commit が 40 文字の小文字の 16 進ではありません'],
  ['sdcc が 4.5.0', withManifest({ ...GOOD, sdcc: '4.5.0' }), 'sdcc が "4.6.0" ではありません: "4.5.0"'],
  ['sdcc が 4.6.1', withManifest({ ...GOOD, sdcc: '4.6.1' }), 'sdcc が "4.6.0" ではありません'],
  // 2. files の項目
  ['files が並びでない', withItems({}), 'files が並びではありません'],
  ['項目が足りない（3 つ）', withItems(ITEMS.slice(0, 3)), 'files に rootfs.json がありません'],
  ['項目が無い', withItems([]), 'files に LICENSE・lrexos.ihx・lrexos.noi・rootfs.json がありません'],
  ['項目が多い（manifest.json）', withItems([...ITEMS, { path: 'manifest.json', size: 1, sha256: '0'.repeat(64) }]), 'files[4] の path が、取り込むファイルではありません: "manifest.json"'],
  ['項目が重なる', withItems([...ITEMS, ITEMS[0]]), 'files に LICENSE が 2 つあります'],
  ['項目がオブジェクトでない', withItem(1, 'lrexos.ihx'), 'files[1] のキーは、path・size・sha256 の 3 つです'],
  ['項目に余分なキー', withItem(1, { ...ITEMS[1], mode: 420 }), 'files[1] のキーは、path・size・sha256 の 3 つです'],
  ['項目のキーが足りない', withItem(2, { path: 'lrexos.noi', size: 1 }), 'files[2] のキーは'],
  ['path が取り込むファイルでない', withItem(0, { ...ITEMS[0], path: 'README.md' }), 'files[0] の path が、取り込むファイルではありません: "README.md"'],
  ['path に ../', withItem(0, { ...ITEMS[0], path: '../LICENSE' }), 'files[0] の path が、取り込むファイルではありません'],
  ['size が負', withItem(0, { ...ITEMS[0], size: -1 }), 'LICENSE の size が、0 以上の整数ではありません: -1'],
  ['size が整数でない', withItem(0, { ...ITEMS[0], size: 1.5 }), 'LICENSE の size が、0 以上の整数ではありません: 1.5'],
  ['size が文字', withItem(0, { ...ITEMS[0], size: '20' }), 'LICENSE の size が、0 以上の整数ではありません: "20"'],
  ['sha256 が大文字', withItem(0, { ...ITEMS[0], sha256: String(ITEMS[0]?.sha256).toUpperCase() }), 'LICENSE の sha256 が、64 文字の小文字の 16 進ではありません'],
  ['sha256 が 63 文字', withItem(0, { ...ITEMS[0], sha256: '0'.repeat(63) }), 'LICENSE の sha256 が、64 文字の小文字の 16 進ではありません'],
  // 3. ディレクトリの中身
  ['余分なファイル', () => {
    const dir = writeDist(FILES, GOOD);
    writeFileSync(join(dir, '.DS_Store'), 'x');
    writeFileSync(join(dir, 'README.md'), 'x');
    return dir;
  }, 'ほかに、ファイルがあります: .DS_Store・README.md'],
  ['余分なディレクトリ', () => {
    const dir = writeDist(FILES, GOOD);
    mkdirSync(join(dir, 'bin'));
    return dir;
  }, 'ほかに、ファイルがあります: bin'],
  ['ファイルが無い', () => {
    const dir = writeDist(FILES, GOOD);
    rmSync(join(dir, 'lrexos.noi'));
    return dir;
  }, 'lrexos.noi がありません'],
  ['ファイルがシンボリックリンク（中身は正しい）', () => {
    const dir = writeDist(FILES, GOOD);
    const real = join(dir, '..', 'real.ihx');
    writeFileSync(real, FILES['lrexos.ihx'] ?? '');
    rmSync(join(dir, 'lrexos.ihx'));
    symlinkSync(real, join(dir, 'lrexos.ihx'));
    return dir;
  }, 'lrexos.ihx が、普通のファイルではありません'],
  ['ファイルがディレクトリ', () => {
    const dir = writeDist(FILES, GOOD);
    rmSync(join(dir, 'rootfs.json'));
    mkdirSync(join(dir, 'rootfs.json'));
    return dir;
  }, 'rootfs.json が、普通のファイルではありません'],
  // 4. 大きさと SHA-256
  ['大きさが違う（1 バイト多い）', () => {
    const dir = writeDist(FILES, GOOD);
    writeFileSync(join(dir, 'lrexos.ihx'), Buffer.concat([FILES['lrexos.ihx'] ?? Buffer.alloc(0), Buffer.from('\n')]));
    return dir;
  }, 'lrexos.ihx の大きさが、マニフェストと違います'],
  ['SHA-256 が違う（大きさは同じ。1 バイトを替えた）', () => {
    const dir = writeDist(FILES, GOOD);
    const changed = Buffer.from(FILES['rootfs.json'] ?? Buffer.alloc(0));
    changed[0] = 0x5B;
    writeFileSync(join(dir, 'rootfs.json'), changed);
    return dir;
  }, 'rootfs.json の SHA-256 が、マニフェストと違います'],
  ['dist のディレクトリが無い', () => join(tempDir(), 'no-such-dist'), 'manifest.json が、普通のファイルとして ありません'],
  // 改行の入った名前も、1 行で出す（4B4-m01）
  ['改行の入った名前の余分なファイル', () => {
    const dir = writeDist(FILES, GOOD);
    writeFileSync(join(dir, 'a\nb\rc'), 'x');
    return dir;
  }, 'ほかに、ファイルがあります: a\\nb\\rc'],
  // 複数の誤り: 最初の確かめの理由だけ
  ['複数の誤り（name と SHA-256）', () => {
    const dir = writeDist(FILES, { ...GOOD, name: 'other' });
    writeFileSync(join(dir, 'LICENSE'), 'changed');
    return dir;
  }, 'name が "lrexos" ではありません'],
  ['複数の誤り（余分なファイルと大きさ）', () => {
    const dir = writeDist(FILES, GOOD);
    writeFileSync(join(dir, 'extra'), 'x');
    writeFileSync(join(dir, 'LICENSE'), 'changed');
    return dir;
  }, 'ほかに、ファイルがあります: extra'],
];

describe('確かめの誤り: os/ に何も書かずに、理由を 1 行で出し、終了コード 1', () => {
  it.each(BAD_CASES)('初めて: %s', (_name, make, reason) => {
    const root = makeRoot();
    const result = importLrexos(make(), root);
    expect(result.code).toBe(1);
    expect(result.out).toEqual([]);
    expect(result.err).toHaveLength(1);
    expect(result.err[0]).toContain('取り込みません: ');
    expect(result.err[0]).toContain(reason);
    expect(result.err[0]).not.toMatch(/[\r\n]/);
    expect(readdirSync(join(root, 'os'))).toEqual([]);
  });

  it.each(BAD_CASES)('2 回目: %s', (_name, make, reason) => {
    const { root, before } = rootWithSet();
    const result = importLrexos(make(), root);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain(reason);
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('誤りの例の基になる、正しい組は取り込める（4B5-m02）', () => {
    expect(importLrexos(writeDist(FILES, GOOD), makeRoot()).code).toBe(0);
  });
});

describe('置き換えの途中の失敗', () => {
  it('2 つ目の名前の変更（os/lrexos.new/ → os/lrexos/）が失敗すると、前の組に戻す', () => {
    const { root, before } = rootWithSet();
    const ops = failingOps({ rename: (from, to) => endsWith(from, 'lrexos.new') && endsWith(to, 'lrexos') });
    const result = importLrexos(validDist('new').dir, root, ops);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain('前の組に戻しました');
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('前の組に戻すことも失敗すると、そう出して止まる。次の実行の片づけで、前の組に戻してから取り込む', () => {
    const { root, before } = rootWithSet();
    const ops = failingOps({ rename: (_from, to) => endsWith(to, 'lrexos') });
    const result = importLrexos(validDist('new').dir, root, ops);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain('前の組も戻せません');
    expect(result.err[0]).toContain(join(root, 'os', 'lrexos.old'));
    expect(existsSync(join(root, 'os', 'lrexos'))).toBe(false);

    const next = validDist('next', '0.6.0', COMMIT_2);
    const again = importLrexos(next.dir, root);
    expect(again.code).toBe(0);
    expect(again.out[0]).toContain(`${join(root, 'os', 'lrexos.old')} を ${join(root, 'os', 'lrexos')} に戻しました`);
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(next.dir, README));
    expect(readdirSync(join(root, 'os'))).toEqual(['lrexos']);
    expect(before['lrexos/README.md']).toBe(README.toString('hex'));
  });

  it('1 つ目の名前の変更（os/lrexos/ → os/lrexos.old/）が失敗すると、何も変えずに止まる', () => {
    const { root, before } = rootWithSet();
    const ops = failingOps({ rename: (_from, to) => endsWith(to, 'lrexos.old') });
    const result = importLrexos(validDist('new').dir, root, ops);
    expect(result.code).toBe(1);
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('初めての取り込みで、名前の変更（os/lrexos.new/ → os/lrexos/）が失敗すると、os/lrexos/ はできない', () => {
    const root = makeRoot();
    const ops = failingOps({ rename: () => true });
    const result = importLrexos(validDist().dir, root, ops);
    expect(result.code).toBe(1);
    expect(readdirSync(join(root, 'os'))).toEqual([]);
  });

  // 管理者は、読むだけのディレクトリにも書けるので、飛ばす（飛ばしたことが件数に出る。4B4-m05）
  it.skipIf(process.getuid?.() === 0)('書けない（os/ が読むだけ）と、何も変えずに止まる', () => {
    const { root, before } = rootWithSet();
    chmodSync(join(root, 'os'), 0o555);
    const result = importLrexos(validDist('new').dir, root);
    chmodSync(join(root, 'os'), 0o755);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain(`${join(root, 'os', 'lrexos.new')} に書けません`);
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('最後に os/lrexos.old/ を消せないと、新しい組は置いて、終了コード 1。次の実行で片づける', () => {
    const { root } = rootWithSet();
    const next = validDist('new', '0.5.0', COMMIT_2);
    const ops = failingOps({ remove: (path) => endsWith(path, 'lrexos.old') });
    const result = importLrexos(next.dir, root, ops);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain(`LrexOS 0.5.0（コミット ${COMMIT_2}）を置きましたが`);
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(next.dir, README));
    expect(existsSync(join(root, 'os', 'lrexos.old'))).toBe(true);

    const again = importLrexos(next.dir, root);
    expect(again.code).toBe(0);
    expect(again.out[0]).toContain(`${join(root, 'os', 'lrexos.old')} を消しました`);
    expect(readdirSync(join(root, 'os'))).toEqual(['lrexos']);
  });
});

describe('今の組を失わない（4B4-C03）: 置き換えると失うものがあれば、取り込まない', () => {
  it.each([
    ['README.md がシンボリックリンク', (current: string) => {
      rmSync(join(current, 'README.md'));
      writeFileSync(join(current, '..', 'readme-target.md'), README);
      symlinkSync(join(current, '..', 'readme-target.md'), join(current, 'README.md'));
    }, 'README.md が、普通のファイルではありません'],
    ['README.md がディレクトリ', (current: string) => {
      rmSync(join(current, 'README.md'));
      mkdirSync(join(current, 'README.md'));
    }, 'README.md が、普通のファイルではありません'],
    ['組のほかのファイル', (current: string) => {
      writeFileSync(join(current, 'notes.txt'), 'mine\n');
    }, '取り込みの組のほかのもの（notes.txt）があります'],
    ['組のほかのディレクトリ', (current: string) => {
      mkdirSync(join(current, 'extra'));
    }, '取り込みの組のほかのもの（extra）があります'],
    // 組の名前でも、普通のファイルでなければ、中身ごと失う（4B5-C03）
    ['rootfs.json がディレクトリ（中に手のファイル）', (current: string) => {
      rmSync(join(current, 'rootfs.json'));
      mkdirSync(join(current, 'rootfs.json'));
      writeFileSync(join(current, 'rootfs.json', 'memo.txt'), 'mine\n');
    }, 'rootfs.json が、普通のファイルではありません'],
    ['lrexos.ihx がシンボリックリンク', (current: string) => {
      rmSync(join(current, 'lrexos.ihx'));
      writeFileSync(join(current, '..', 'ihx-target'), ':00000001FF\n');
      symlinkSync(join(current, '..', 'ihx-target'), join(current, 'lrexos.ihx'));
    }, 'lrexos.ihx が、普通のファイルではありません'],
    ['manifest.json がディレクトリへのリンク', (current: string) => {
      rmSync(join(current, MANIFEST_NAME));
      mkdirSync(join(current, '..', 'mine'));
      symlinkSync(join(current, '..', 'mine'), join(current, MANIFEST_NAME));
    }, `${MANIFEST_NAME} が、普通のファイルではありません`],
  ] as const)('%s', (_name, change, reason) => {
    const { root } = rootWithSet();
    change(join(root, 'os', 'lrexos'));
    const before = tree(join(root, 'os'));
    const result = importLrexos(validDist('new').dir, root);
    expect(result.code).toBe(1);
    expect(result.err).toHaveLength(1);
    expect(result.err[0]).toContain(reason);
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('os/lrexos がディレクトリでない（ファイル）', () => {
    const root = makeRoot();
    writeFileSync(join(root, 'os', 'lrexos'), 'not a directory\n');
    const before = tree(join(root, 'os'));
    const result = importLrexos(validDist().dir, root);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain(`${join(root, 'os', 'lrexos')} がディレクトリではありません`);
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  // os/lrexos がディレクトリでないときに、戻せる組の os/lrexos.old/ を先に消さない（4B5-C04）
  it.each([
    ['ファイル', (path: string) => writeFileSync(path, 'not a directory\n')],
    ['ディレクトリへのシンボリックリンク', (path: string) => {
      mkdirSync(`${path}-target`);
      symlinkSync(`${path}-target`, path);
    }],
  ] as const)('os/lrexos が%s で、os/lrexos.old/ と os/lrexos.new/ がある → 何も消さずに止まる', (_name, make) => {
    const { root } = rootWithSet();
    NODE_FILE_OPS.rename(join(root, 'os', 'lrexos'), join(root, 'os', 'lrexos.old'));
    plantLeftover(root, 'lrexos.new', 'new');
    make(join(root, 'os', 'lrexos'));
    const before = tree(join(root, 'os'));
    const result = importLrexos(validDist('next').dir, root);
    expect(result.code).toBe(1);
    expect(result.out).toEqual([]);
    expect(result.err).toHaveLength(1);
    expect(result.err[0]).toContain('がディレクトリではありません（ファイル・シンボリックリンクなど）。何も消さずに止めます');
    expect(result.err[0]).toContain(join(root, 'os', 'lrexos.old'));
    expect(tree(join(root, 'os'))).toEqual(before);
    expect(before['lrexos.old/README.md']).toBe(README.toString('hex'));
  });
});

describe('属性を読めない（4B4-M04）: 「無い」とみなさずに止める', () => {
  it('片づけで os/lrexos.old/ の属性を読めないと、前の組に戻さず、取り込まずに止める（確かめられない、と出す）', () => {
    const { root } = rootWithSet();
    NODE_FILE_OPS.rename(join(root, 'os', 'lrexos'), join(root, 'os', 'lrexos.old'));
    const before = tree(join(root, 'os'));
    const ops = failingOps({ lstat: (path) => endsWith(path, 'lrexos.old') });
    const result = importLrexos(validDist('new').dir, root, ops);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain('片づけが失敗しました（injected lstat failure');
    expect(result.err[0]).toContain(`残っているもの: ${join(root, 'os', 'lrexos.old')}（確かめられない）`);
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('os/lrexos/ の属性を読めないと、取り込まずに止める', () => {
    const { root, before } = rootWithSet();
    const ops = failingOps({ lstat: (path) => endsWith(path, 'lrexos') });
    const result = importLrexos(validDist('new').dir, root, ops);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain('片づけが失敗しました');
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('今の組のファイル（rootfs.json）の属性を読めないと、取り込まずに止める（4B5-C03）', () => {
    const { root, before } = rootWithSet();
    const ops = failingOps({ lstat: (path) => path.endsWith(join('lrexos', 'rootfs.json')) });
    const result = importLrexos(validDist('new').dir, root, ops);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain('rootfs.json を確かめられません');
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('README.md の属性を読めないと、取り込まずに止める', () => {
    const { root, before } = rootWithSet();
    const ops = failingOps({ lstat: (path) => path.endsWith(join('lrexos', 'README.md')) });
    const result = importLrexos(validDist('new').dir, root, ops);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain('README.md を確かめられません');
    expect(tree(join(root, 'os'))).toEqual(before);
  });
});

describe('大きさは、読む前に比べる（4B4-M03）', () => {
  it.skipIf(process.getuid?.() === 0)('大きさの違うファイルは、読めなくても、大きさの誤りになる（読み込む前に断る）', () => {
    const dir = writeDist(FILES, GOOD);
    writeFileSync(join(dir, 'rootfs.json'), Buffer.alloc(1024 * 1024, 0x20));
    chmodSync(join(dir, 'rootfs.json'), 0o000);
    const result = importLrexos(dir, makeRoot());
    chmodSync(join(dir, 'rootfs.json'), 0o644);
    expect(result.code).toBe(1);
    expect(result.err[0]).toContain(`rootfs.json の大きさが、マニフェストと違います（${1024 * 1024} バイト。`);
  });

  it.skipIf(process.getuid?.() === 0)('上限を超えるマニフェストは、読めなくても、大きさの誤りになる（読み込む前に断る）', () => {
    const dir = writeDist(FILES, GOOD);
    const manifest = join(dir, MANIFEST_NAME);
    writeFileSync(manifest, Buffer.alloc(MAX_MANIFEST_BYTES + 1, 0x20));
    chmodSync(manifest, 0o000);
    const result = importLrexos(dir, makeRoot());
    chmodSync(manifest, 0o644);
    expect(result.code).toBe(1);
    expect(result.err).toEqual([
      `取り込みません: ${MANIFEST_NAME} が大きすぎます（${MAX_MANIFEST_BYTES + 1} バイト。上限は ${MAX_MANIFEST_BYTES} バイト）`,
    ]);
  });
});

describe('大きさの上限は、設計の値（S4b-3 (b)。4B5-M02）', () => {
  it('manifest.json は 64 KiB、各ファイルは 8 MiB（HostFS の FS イメージの上限）', () => {
    expect(MAX_MANIFEST_BYTES).toBe(64 * 1024);
    expect(MAX_FILE_BYTES).toBe(8 * 1024 * 1024);
  });
});

describe('上限までだけ読む（readBounded。4B5-M01）', () => {
  const file = (content: Buffer | string): string => {
    const path = join(tempDir(), 'f');
    writeFileSync(path, content);
    return path;
  };

  it('上限ちょうどのファイルは、そのまま読む。空のファイルも読める', () => {
    expect(readBounded(file('abcd'), 4, 'f').toString()).toBe('abcd');
    expect(readBounded(file(''), 0, 'f')).toHaveLength(0);
  });

  it('開いたファイルが上限より 1 バイト大きければ、大きすぎる', () => {
    expect(() => readBounded(file('abcde'), 4, 'f')).toThrow('f が大きすぎます（開いたものは 5 バイト。読めるのは 4 バイトまで）');
  });

  it('属性を読んだ後に大きくなっても（属性が小さく言っても）、上限より 1 バイト多い所で読むのをやめる', () => {
    const path = file(Buffer.alloc(1024 * 1024, 0x41));
    const stale = (): { isFile(): boolean; size: number } => ({ isFile: () => true, size: 4 });
    expect(() => readBounded(path, 4, 'f', stale)).toThrow('f が、読んでいる間に 4 バイトを超えました（5 バイトで読むのをやめました）');
  });

  it('シンボリックリンクは辿らない（普通のファイルへのリンクでも、開けない）', () => {
    const target = file('abcd');
    const link = join(tempDir(), 'link');
    symlinkSync(target, link);
    expect(() => readBounded(link, 4, 'link')).toThrow('link を読めません');
  });

  it('ディレクトリは、開けても、普通のファイルでない', () => {
    expect(() => readBounded(tempDir(), 4, 'd')).toThrow('d が、普通のファイルではありません（開いたもの）');
  });

  it('無いファイルは、読めない', () => {
    expect(() => readBounded(join(tempDir(), 'none'), 4, 'none')).toThrow('none を読めません');
  });
});

describe('重複キーの見つけ方（duplicateKey）', () => {
  it.each([
    ['{"a":1,"a":2}', 'a'],
    ['{"a":1,"b":{"a":1,"a":2}}', 'a'],
    ['[{"a":1},{"a":1,"b":2,"b":3}]', 'b'],
    ['{"a\\u0062":1,"ab":2}', 'ab'],
    ['{"x":"{\\"a\\":1,\\"a\\":2}","x":0}', 'x'],
    ['{"":1,"":2}', ''],
  ])('%s の重複は %j', (text, key) => {
    expect(duplicateKey(text)).toBe(key);
  });

  it.each([
    '{"a":1,"b":2}',
    '{"a":{"a":{"a":1}}}',
    '[{"a":1},{"a":2}]',
    '{"a":"\\"a\\":1,\\"a\\":2","b":["a","a"]}',
    '{"a":[],"b":{},"c":[{}]}',
    '["a","a"]',
    '"a"',
  ])('%s に重複は無い', (text) => {
    expect(duplicateKey(text)).toBeUndefined();
  });
});

/** 作業のディレクトリに、ごみ（書きかけの組の形）を置く。 */
function plantLeftover(root: string, name: string, tag: string): void {
  const dir = join(root, 'os', name);
  mkdirSync(dir);
  writeFileSync(join(dir, 'LICENSE'), `partial ${tag}\n`);
}

describe('始めるときの片づけ（S4b-3 (b) の表）', () => {
  it.each([
    ['os/lrexos.old/ と os/lrexos.new/', ['lrexos.old', 'lrexos.new']],
    ['os/lrexos.old/ だけ', ['lrexos.old']],
    ['os/lrexos.new/ だけ', ['lrexos.new']],
  ])('1 行目: os/lrexos/ があり、%s が残っている → os/lrexos/ を使い、残りを消してから取り込む', (_name, leftovers) => {
    const { root } = rootWithSet();
    for (const name of leftovers) {
      plantLeftover(root, name, name);
    }
    const next = validDist('next');
    const result = importLrexos(next.dir, root);
    expect(result.code).toBe(0);
    expect(result.out).toHaveLength(leftovers.length + 1);
    for (const name of leftovers) {
      expect(result.out.some((line) => line.includes(`${join(root, 'os', name)} を消しました`))).toBe(true);
    }
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(next.dir, README));
    expect(readdirSync(join(root, 'os'))).toEqual(['lrexos']);
  });

  it.each([
    ['os/lrexos.new/ もある', true],
    ['os/lrexos.new/ は無い', false],
  ])('2 行目: os/lrexos/ が無く、os/lrexos.old/ がある（%s）→ 前の組に戻してから取り込む（README が残る）', (_name, withNew) => {
    const { root } = rootWithSet();
    NODE_FILE_OPS.rename(join(root, 'os', 'lrexos'), join(root, 'os', 'lrexos.old'));
    if (withNew) {
      plantLeftover(root, 'lrexos.new', 'new');
    }
    const next = validDist('next');
    const result = importLrexos(next.dir, root);
    expect(result.code).toBe(0);
    expect(result.out[0]).toContain('前の実行の途中で止まっていたので');
    expect(result.out).toHaveLength(withNew ? 3 : 2);
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(next.dir, README));
    expect(readdirSync(join(root, 'os'))).toEqual(['lrexos']);
  });

  it('2 行目: 確かめが失敗しても、前の組に戻したまま（新しい組とは混ざらない）', () => {
    const { root, before } = rootWithSet();
    NODE_FILE_OPS.rename(join(root, 'os', 'lrexos'), join(root, 'os', 'lrexos.old'));
    plantLeftover(root, 'lrexos.new', 'new');
    const result = importLrexos(writeDist(FILES, { ...GOOD, sdcc: '4.5.0' }), root);
    expect(result.code).toBe(1);
    expect(result.out).toHaveLength(2);
    expect(tree(join(root, 'os'))).toEqual(before);
  });

  it('3 行目: os/lrexos.new/ だけがある → 消して、初めての取り込みとして進める', () => {
    const root = makeRoot();
    plantLeftover(root, 'lrexos.new', 'new');
    const { dir } = validDist();
    const result = importLrexos(dir, root);
    expect(result.code).toBe(0);
    expect(result.out[0]).toContain('初めての取り込みの途中で止まっていたので');
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(dir));
    expect(readdirSync(join(root, 'os'))).toEqual(['lrexos']);
  });

  it('4 行目: どれも無い → 初めての取り込み（片づけの行は出ない）', () => {
    const root = makeRoot();
    const result = importLrexos(validDist().dir, root);
    expect(result.code).toBe(0);
    expect(result.out).toHaveLength(1);
  });

  it('os/ そのものが無くても、初めての取り込みとして作る', () => {
    const root = tempDir();
    const { dir } = validDist();
    expect(importLrexos(dir, root).code).toBe(0);
    expect(tree(join(root, 'os', 'lrexos'))).toEqual(expectedSet(dir));
  });

  it.each([
    ['1 行目で消せない', 'remove', (root: string) => plantLeftover(root, 'lrexos.new', 'x'), ['lrexos', 'lrexos.new']],
    ['2 行目で戻せない', 'rename', (root: string) => NODE_FILE_OPS.rename(join(root, 'os', 'lrexos'), join(root, 'os', 'lrexos.old')), ['lrexos.old']],
  ] as const)('片づけの失敗（%s）: 取り込まずに、残っているものを出して、終了コード 1', (_name, failing, prepare, left) => {
    const { root } = rootWithSet();
    prepare(root);
    const before = tree(join(root, 'os'));
    const ops = failingOps(failing === 'remove' ? { remove: () => true } : { rename: () => true });
    const result = importLrexos(validDist('next').dir, root, ops);
    expect(result.code).toBe(1);
    expect(result.err).toHaveLength(1);
    expect(result.err[0]).toContain('片づけが失敗しました');
    expect(result.err[0]).toContain(`残っているもの: ${left.map((name) => join(root, 'os', name)).join('・')}`);
    expect(tree(join(root, 'os'))).toEqual(before);
  });
});

describe('コマンドの行', () => {
  it.each([
    ['引数が無い', []],
    ['引数が 2 つ', ['a', 'b']],
    ['空の引数', ['']],
    ['オプション', ['--help']],
  ])('使い方の誤り（%s）は、終了コード 2', (_name, args) => {
    const root = makeRoot();
    expect(main(args, root)).toEqual({ code: 2, out: [], err: [USAGE] });
    expect(USAGE).toBe('使い方: npm run import:lrexos -- <LrexOS の build/dist のディレクトリ>（同時に 2 つ動かさない）');
    expect(readdirSync(join(root, 'os'))).toEqual([]);
  });

  /** 道具を、一時のリポジトリの根の scripts/ に写して、node で動かす（その根の os/lrexos/ に取り込む）。 */
  function runScript(args: readonly string[]): { root: string; status: number | null; stdout: string; stderr: string } {
    const root = makeRoot();
    mkdirSync(join(root, 'scripts'));
    copyFileSync(SCRIPT, join(root, 'scripts', 'import-lrexos.mjs'));
    const run = spawnSync(process.execPath, [join(root, 'scripts', 'import-lrexos.mjs'), ...args], { encoding: 'utf8' });
    return { root, status: run.status, stdout: run.stdout, stderr: run.stderr };
  }

  it('取り込めたら 0（道具の置き場所の 1 つ上の os/lrexos/ に置く。一時のディレクトリがシンボリックリンクの下でも動く）', () => {
    const { dir } = validDist();
    const run = runScript([dir]);
    expect(run.status).toBe(0);
    // 道具は、自分の実のパス（import.meta.url）から根を決める
    expect(run.stdout).toBe(`${join(realpathSync(run.root), 'os', 'lrexos')} に LrexOS 0.5.0（コミット ${COMMIT_1}）を取り込みました\n`);
    expect(run.stderr).toBe('');
    expect(tree(join(run.root, 'os', 'lrexos'))).toEqual(expectedSet(dir));
  });

  it('確かめの誤りは 1（標準エラーに 1 行）', () => {
    const run = runScript([writeDist(FILES, { ...GOOD, name: 'x' })]);
    expect(run.status).toBe(1);
    expect(run.stdout).toBe('');
    expect(run.stderr.trimEnd().split('\n')).toHaveLength(1);
    expect(run.stderr).toContain('name が "lrexos" ではありません');
    expect(readdirSync(join(run.root, 'os'))).toEqual([]);
  });

  it('使い方の誤りは 2', () => {
    const run = runScript([]);
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('使い方: npm run import:lrexos');
  });

  it('ほかのスクリプトから import しただけでは、何もしない（引数があっても、出力も、取り込みもしない。4B4-M05）', () => {
    const root = makeRoot();
    mkdirSync(join(root, 'scripts'));
    copyFileSync(SCRIPT, join(root, 'scripts', 'import-lrexos.mjs'));
    const runner = join(root, 'scripts', 'runner.mjs');
    writeFileSync(runner, "const tool = await import('./import-lrexos.mjs');\nif (typeof tool.importLrexos !== 'function') process.exit(3);\n");
    const { dir } = validDist();
    const run = spawnSync(process.execPath, [runner, dir], { encoding: 'utf8' });
    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
    expect(run.stderr).toBe('');
    expect(readdirSync(join(root, 'os'))).toEqual([]);
  });
});
