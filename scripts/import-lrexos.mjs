// @ts-check
// LrexOS の成果物の取り込み（docs/architecture.md S4b-3 (b)）。
//
// LrexOS のリポジトリの `make dist` が作った build/dist/（5 つのファイル）を、マニフェストで確かめてから、
// このリポジトリの os/lrexos/ に、組として置き換える。外部の部品は使わない（node:fs・node:path・node:crypto）。
//
// 順:
// 1. 前の実行の残りを片づける（S4b-3 (b) の表。os/lrexos.old/・os/lrexos.new/）。有無は属性を読んで決め、「無い」
//    （ENOENT）のほかの誤りは、無いとみなさずに止める。os/lrexos があってもディレクトリでなければ、何も消さずに止める。
// 2. 確かめる（合わなければ、os/lrexos/ に何も書かずに、理由を 1 行で出して終了コード 1）:
//    1. manifest.json が普通のファイルで、64 KiB まで。読めて、JSON で、同じオブジェクトの中に同じ名前のキーが無い。
//       最上位のキーが name・version・commit・sdcc・files の 5 つ。name は "lrexos"、version は 数.数.数、
//       commit は 40 文字の小文字の 16 進、sdcc は "4.6.0"
//    2. files が、ちょうど LICENSE・lrexos.ihx・lrexos.noi・rootfs.json の 4 つ。各項目のキーは path・size・sha256 の
//       3 つ。size は 0 から 8 MiB まで
//    3. ディレクトリの中身が、その 4 つと manifest.json だけ。どれも普通のファイル（シンボリックリンクは誤り）
//    4. 各ファイルの大きさ（読む前に属性で、読んだ後にバイト数で）と SHA-256 が、マニフェストと同じ。読むときは、
//       リンクを辿らずに開き、開いたファイルの属性を確かめ直し、上限より 1 バイト多い所までしか読まない
// 3. 今の os/lrexos/ を確かめる。中に、組（5 つと README.md）のほかのものがあるか、その名前のものが普通のファイルで
//    なければ、取り込まない（置き換えると、黙って失うため）。
// 4. 確かめたバイト列（読み直さない）を os/lrexos.new/ に書き、今の os/lrexos/README.md があれば写す。書いたものを
//    確かめ直す。
// 5. 名前を変えて置き換える（os/lrexos/ → os/lrexos.old/、os/lrexos.new/ → os/lrexos/。2 つ目が失敗したら、
//    os/lrexos.old/ を os/lrexos/ に戻す）。初めての取り込みは、os/lrexos.new/ の名前を変えるだけ。
// 6. os/lrexos.old/ を消し、版とコミットを 1 行で出す（os/lrexos/README.md に書き写すのは、人の務め）。
//
// 使い方: npm run import:lrexos -- <LrexOS の build/dist のディレクトリ>
// 作業のディレクトリの名前が決まっているので、同時に 2 つ動かさない（鍵のファイルは作らない）。
// 終了コード: 0 は取り込んだ。1 は確かめ・片づけ・書き込みの失敗。2 は使い方の誤り。出す行は、どれも 1 行
// （名前や例外の文の中の CR・LF は、\r・\n と書く）。

import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** マニフェストのファイルの名前。 */
export const MANIFEST_NAME = 'manifest.json';

/** 取り込むファイル（マニフェストの files。名前のバイトの順）。 */
export const DIST_FILES = Object.freeze(['LICENSE', 'lrexos.ihx', 'lrexos.noi', 'rootfs.json']);

/** マニフェストの最上位のキー。 */
const MANIFEST_KEYS = Object.freeze(['name', 'version', 'commit', 'sdcc', 'files']);

/** files の各項目のキー。 */
const ITEM_KEYS = Object.freeze(['path', 'size', 'sha256']);

/** マニフェストの sdcc（LrexOS が使う SDCC の版）。 */
export const SDCC_VERSION = '4.6.0';

/** manifest.json の大きさの上限（今の成果物は 1 KiB ほど）。 */
export const MAX_MANIFEST_BYTES = 64 * 1024;

/** 取り込む各ファイルの大きさの上限（HostFS の FS イメージの上限と同じ 8 MiB。初期 FS がいちばん大きい）。 */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

/** 手で書く案内。新しい組に写す。 */
const README_NAME = 'README.md';

/** 組のファイル（今の os/lrexos/ にあってよいもの）。 */
const SET_NAMES = Object.freeze([...DIST_FILES, MANIFEST_NAME, README_NAME]);

export const USAGE = '使い方: npm run import:lrexos -- <LrexOS の build/dist のディレクトリ>（同時に 2 つ動かさない）';

/**
 * os/ の中の、置き換えのファイルの操作（テストで、失敗させるために差し替える）。
 *
 * @typedef {{
 *   rename: (from: string, to: string) => void;
 *   remove: (path: string) => void;
 *   lstat: (path: string) => import('node:fs').Stats;
 * }} FileOps
 */

/** @type {FileOps} */
export const NODE_FILE_OPS = Object.freeze({
  rename: (from, to) => renameSync(from, to),
  remove: (path) => rmSync(path, { recursive: true, force: true }),
  lstat: (path) => lstatSync(path),
});

/**
 * 結果（終了コードと、出す行）。
 *
 * @typedef {{ code: 0 | 1 | 2; out: string[]; err: string[] }} ImportResult
 */

/** 確かめの失敗（理由の 1 行を持つ）。 */
class CheckError extends Error {}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * キーが、ちょうど `keys` か（順は問わない）。
 *
 * @param {Record<string, unknown>} value
 * @param {readonly string[]} keys
 */
function hasExactKeys(value, keys) {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

/**
 * @param {unknown} error
 * @returns {string}
 */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @param {unknown} error
 * @returns {unknown}
 */
function codeOf(error) {
  return error !== null && typeof error === 'object' && 'code' in error ? error.code : undefined;
}

/**
 * 1 行にする（CR・LF を、\r・\n と書く）。
 *
 * @param {string} text
 * @returns {string}
 */
export function oneLine(text) {
  return text.replace(/\r/g, '\\r').replace(/\n/g, '\\n');
}

/**
 * dist の中のファイルの属性（無い・読めないときは undefined。dist の側は、どちらも「普通のファイルが無い」の誤り）。
 *
 * @param {string} path
 * @returns {import('node:fs').Stats | undefined}
 */
function distStat(path) {
  try {
    return lstatSync(path);
  } catch {
    return undefined;
  }
}

/**
 * os/ の中のものの属性。無い（ENOENT）なら undefined。ほかの誤りは投げる（無いとみなさない）。
 *
 * @param {string} path
 * @param {FileOps} ops
 * @returns {import('node:fs').Stats | undefined}
 */
function statOrAbsent(path, ops) {
  try {
    return ops.lstat(path);
  } catch (error) {
    if (codeOf(error) === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

/**
 * dist のファイルを、上限より 1 バイト多い所までだけ読む（4B5-M01）。シンボリックリンクは辿らずに開き（`O_NOFOLLOW`。
 * FIFO などで待たないように `O_NONBLOCK`）、開いたファイルの属性で、普通のファイルであることと大きさを確かめ直す。
 * 属性を読んだ後に、同じ名前が大きなファイルやリンクに替わっても、上限を超えて読まない。
 *
 * @param {string} path
 * @param {number} limit 読んでよいバイト数。
 * @param {string} name 文に出す名前。
 * @param {(fd: number) => { isFile(): boolean; size: number }} [fstat] 開いたファイルの属性（テストで差し替える）。
 * @returns {Buffer}
 * @throws {CheckError}
 */
export function readBounded(path, limit, name, fstat = fstatSync) {
  /** @type {number} */
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  } catch (error) {
    throw new CheckError(`${name} を読めません: ${messageOf(error)}`);
  }
  try {
    const stat = fstat(fd);
    if (!stat.isFile()) {
      throw new CheckError(`${name} が、普通のファイルではありません（開いたもの）`);
    }
    if (stat.size > limit) {
      throw new CheckError(`${name} が大きすぎます（開いたものは ${stat.size} バイト。読めるのは ${limit} バイトまで）`);
    }
    const buffer = Buffer.alloc(limit + 1);
    let length = 0;
    while (length < buffer.length) {
      const count = readSync(fd, buffer, length, buffer.length - length, null);
      if (count === 0) {
        break;
      }
      length += count;
    }
    if (length > limit) {
      throw new CheckError(`${name} が、読んでいる間に ${limit} バイトを超えました（${length} バイトで読むのをやめました）`);
    }
    return buffer.subarray(0, length);
  } catch (error) {
    throw error instanceof CheckError ? error : new CheckError(`${name} を読めません: ${messageOf(error)}`);
  } finally {
    closeSync(fd);
  }
}

/**
 * JSON の文字列（`JSON.parse` が読めたもの）の中で、同じオブジェクトの中に 2 つある名前のキー（無ければ undefined）。
 * キーは、エスケープを戻した名前で比べる。`JSON.parse` は、後のキーだけを残して前を黙って捨てるので、別に確かめる。
 *
 * @param {string} text
 * @returns {string | undefined}
 */
export function duplicateKey(text) {
  /** @type {(Set<string> | null)[]} オブジェクトの中ならキーの集まり、並びの中なら null */
  const stack = [];
  let expectKey = false;
  let at = 0;
  while (at < text.length) {
    const character = text[at];
    if (character === '"') {
      let end = at + 1;
      while (end < text.length && text[end] !== '"') {
        end += text[end] === '\\' ? 2 : 1;
      }
      const keys = stack.at(-1);
      if (expectKey && keys) {
        const key = /** @type {string} */ (JSON.parse(text.slice(at, end + 1)));
        if (keys.has(key)) {
          return key;
        }
        keys.add(key);
        expectKey = false;
      }
      at = end + 1;
      continue;
    }
    if (character === '{') {
      stack.push(new Set());
      expectKey = true;
    } else if (character === '[') {
      stack.push(null);
      expectKey = false;
    } else if (character === '}' || character === ']') {
      stack.pop();
      expectKey = false;
    } else if (character === ',') {
      expectKey = stack.at(-1) instanceof Set;
    }
    at++;
  }
  return undefined;
}

/**
 * 確かめた成果物。
 *
 * @typedef {{ version: string; commit: string; files: Map<string, Buffer> }} VerifiedDist
 */

/**
 * dist のディレクトリを確かめ、5 つのファイルのバイト列を返す。
 *
 * @param {string} source
 * @returns {VerifiedDist}
 * @throws {CheckError} 合わないとき（最初に合わなかった 1 つの理由）。
 */
export function verifyDist(source) {
  // 1. マニフェスト
  const manifestPath = join(source, MANIFEST_NAME);
  const manifestStat = distStat(manifestPath);
  if (manifestStat === undefined || !manifestStat.isFile()) {
    throw new CheckError(`${MANIFEST_NAME} が、普通のファイルとして ありません（${source}）`);
  }
  if (manifestStat.size > MAX_MANIFEST_BYTES) {
    throw new CheckError(`${MANIFEST_NAME} が大きすぎます（${manifestStat.size} バイト。上限は ${MAX_MANIFEST_BYTES} バイト）`);
  }
  const manifestBytes = readBounded(manifestPath, MAX_MANIFEST_BYTES, MANIFEST_NAME);
  const manifestText = manifestBytes.toString('utf8');
  /** @type {unknown} */
  let manifest;
  try {
    manifest = JSON.parse(manifestText);
  } catch (error) {
    throw new CheckError(`${MANIFEST_NAME} が JSON ではありません: ${messageOf(error)}`);
  }
  const duplicate = duplicateKey(manifestText);
  if (duplicate !== undefined) {
    throw new CheckError(`${MANIFEST_NAME} の同じオブジェクトの中に、キー ${JSON.stringify(duplicate)} が 2 つあります`);
  }
  if (!isPlainObject(manifest) || !hasExactKeys(manifest, MANIFEST_KEYS)) {
    throw new CheckError(`${MANIFEST_NAME} の最上位のキーは、${MANIFEST_KEYS.join('・')} の 5 つです`);
  }
  const { name, version, commit, sdcc, files } = manifest;
  if (name !== 'lrexos') {
    throw new CheckError(`${MANIFEST_NAME} の name が "lrexos" ではありません: ${JSON.stringify(name)}`);
  }
  if (typeof version !== 'string' || !/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/.test(version)) {
    throw new CheckError(`${MANIFEST_NAME} の version が 数.数.数 ではありません: ${JSON.stringify(version)}`);
  }
  if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) {
    throw new CheckError(`${MANIFEST_NAME} の commit が 40 文字の小文字の 16 進ではありません: ${JSON.stringify(commit)}`);
  }
  if (sdcc !== SDCC_VERSION) {
    throw new CheckError(`${MANIFEST_NAME} の sdcc が "${SDCC_VERSION}" ではありません: ${JSON.stringify(sdcc)}`);
  }

  // 2. files の項目
  if (!Array.isArray(files)) {
    throw new CheckError(`${MANIFEST_NAME} の files が並びではありません`);
  }
  /** @type {Map<string, { size: number; sha256: string }>} */
  const expected = new Map();
  for (const [index, item] of files.entries()) {
    if (!isPlainObject(item) || !hasExactKeys(item, ITEM_KEYS)) {
      throw new CheckError(`${MANIFEST_NAME} の files[${index}] のキーは、${ITEM_KEYS.join('・')} の 3 つです`);
    }
    const { path, size, sha256: hash } = item;
    if (typeof path !== 'string' || !DIST_FILES.includes(path)) {
      throw new CheckError(`${MANIFEST_NAME} の files[${index}] の path が、取り込むファイルではありません: ${JSON.stringify(path)}`);
    }
    if (expected.has(path)) {
      throw new CheckError(`${MANIFEST_NAME} の files に ${path} が 2 つあります`);
    }
    if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) {
      throw new CheckError(`${MANIFEST_NAME} の ${path} の size が、0 以上の整数ではありません: ${JSON.stringify(size)}`);
    }
    if (size > MAX_FILE_BYTES) {
      throw new CheckError(`${MANIFEST_NAME} の ${path} の size が、上限（${MAX_FILE_BYTES} バイト）を超えています: ${size}`);
    }
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) {
      throw new CheckError(`${MANIFEST_NAME} の ${path} の sha256 が、64 文字の小文字の 16 進ではありません: ${JSON.stringify(hash)}`);
    }
    expected.set(path, { size, sha256: hash });
  }
  const missing = DIST_FILES.filter((path) => !expected.has(path));
  if (missing.length > 0) {
    throw new CheckError(`${MANIFEST_NAME} の files に ${missing.join('・')} がありません`);
  }

  // 3. ディレクトリの中身
  /** @type {string[]} */
  let names;
  try {
    names = readdirSync(source);
  } catch (error) {
    throw new CheckError(`${source} を読めません: ${messageOf(error)}`);
  }
  const allowed = new Set([...DIST_FILES, MANIFEST_NAME]);
  const extra = names.filter((entry) => !allowed.has(entry)).sort();
  if (extra.length > 0) {
    throw new CheckError(`取り込むもののほかに、ファイルがあります: ${extra.join('・')}`);
  }
  /** @type {Map<string, number>} */
  const sizes = new Map();
  for (const path of DIST_FILES) {
    if (!names.includes(path)) {
      throw new CheckError(`${path} がありません`);
    }
    const stat = distStat(join(source, path));
    if (stat === undefined || !stat.isFile()) {
      throw new CheckError(`${path} が、普通のファイルではありません（シンボリックリンクなど）`);
    }
    sizes.set(path, stat.size);
  }

  // 4. 大きさと SHA-256（大きさは、読む前に属性で比べる。大きなファイルを読み込まない）
  /** @type {Map<string, Buffer>} */
  const bytes = new Map([[MANIFEST_NAME, manifestBytes]]);
  for (const path of DIST_FILES) {
    const want = /** @type {{ size: number; sha256: string }} */ (expected.get(path));
    const statSize = sizes.get(path);
    if (statSize !== want.size) {
      throw new CheckError(`${path} の大きさが、マニフェストと違います（${statSize} バイト。マニフェストは ${want.size}）`);
    }
    const content = readBounded(join(source, path), want.size, path);
    if (content.length !== want.size) {
      throw new CheckError(`${path} の大きさが、マニフェストと違います（${content.length} バイト。マニフェストは ${want.size}）`);
    }
    if (sha256(content) !== want.sha256) {
      throw new CheckError(`${path} の SHA-256 が、マニフェストと違います`);
    }
    bytes.set(path, content);
  }
  return { version, commit, files: bytes };
}

/**
 * os/ の lrexos・lrexos.old・lrexos.new のうち、あるもの（確かめられないものは、そう書く）。
 *
 * @param {string} osDir
 * @param {FileOps} ops
 * @returns {string}
 */
function remaining(osDir, ops) {
  /** @type {string[]} */
  const found = [];
  for (const name of ['lrexos', 'lrexos.old', 'lrexos.new']) {
    const path = join(osDir, name);
    try {
      if (statOrAbsent(path, ops) !== undefined) {
        found.push(path);
      }
    } catch {
      found.push(`${path}（確かめられない）`);
    }
  }
  return found.length === 0 ? 'どれも無し' : found.join('・');
}

/**
 * 前の実行の残りを片づける（S4b-3 (b) の表）。
 *
 * @param {string} osDir
 * @param {FileOps} ops
 * @returns {string[]} 片づけたことの行（何もしなければ空）。途中で失敗したときは返さない（済んだ操作の行は出さず、
 *   投げる文の、残っているものの一覧で分かる。4B6-m02）。
 * @throws {CheckError} 片づけ（有無の確かめを含む）が失敗したとき（何が残っているかを含む）。
 */
export function recover(osDir, ops) {
  const current = join(osDir, 'lrexos');
  const old = join(osDir, 'lrexos.old');
  const fresh = join(osDir, 'lrexos.new');
  /** @param {string} path */
  const has = (path) => statOrAbsent(path, ops) !== undefined;
  /** @type {string[]} */
  const lines = [];
  /** @type {import('node:fs').Stats | undefined} */
  let currentStat;
  try {
    currentStat = statOrAbsent(current, ops);
  } catch (error) {
    throw new CheckError(`片づけが失敗しました（${messageOf(error)}）。残っているもの: ${remaining(osDir, ops)}`);
  }
  if (currentStat !== undefined && !currentStat.isDirectory()) {
    // 道具の中断ではできない形。os/lrexos.old/ が戻せる組かもしれないので、何も消さない（4B5-C04）
    throw new CheckError(
      `${current} がディレクトリではありません（ファイル・シンボリックリンクなど）。何も消さずに止めます。残っているもの: ${remaining(osDir, ops)}`,
    );
  }
  try {
    if (currentStat !== undefined) {
      for (const path of [old, fresh]) {
        if (has(path)) {
          ops.remove(path);
          lines.push(`片づけ: 前の実行の残り ${path} を消しました（${current} を使います）`);
        }
      }
    } else if (has(old)) {
      ops.rename(old, current);
      lines.push(`片づけ: 前の実行の途中で止まっていたので、${old} を ${current} に戻しました`);
      if (has(fresh)) {
        ops.remove(fresh);
        lines.push(`片づけ: 確かめ終えていない ${fresh} を消しました`);
      }
    } else if (has(fresh)) {
      ops.remove(fresh);
      lines.push(`片づけ: 初めての取り込みの途中で止まっていたので、確かめ終えていない ${fresh} を消しました`);
    }
  } catch (error) {
    throw new CheckError(`片づけが失敗しました（${messageOf(error)}）。残っているもの: ${remaining(osDir, ops)}`);
  }
  return lines;
}

/**
 * 今の os/lrexos/ を確かめる。組のほかのものや、組の名前でも普通のファイルでないもの（README.md を含む 6 つの
 * どれも。4B5-C03）があれば、置き換えると失うので断る。
 *
 * @param {string} current
 * @param {FileOps} ops
 * @returns {{ present: boolean; readme: Buffer | undefined }} 今の組があるか、README.md の中身（無ければ undefined）。
 * @throws {CheckError}
 */
export function inspectCurrent(current, ops) {
  /** @type {import('node:fs').Stats | undefined} */
  let stat;
  try {
    stat = statOrAbsent(current, ops);
  } catch (error) {
    throw new CheckError(`${current} を確かめられません（${messageOf(error)}）`);
  }
  if (stat === undefined) {
    return { present: false, readme: undefined };
  }
  if (!stat.isDirectory()) {
    throw new CheckError(`${current} がディレクトリではありません`);
  }
  /** @type {string[]} */
  let names;
  try {
    names = readdirSync(current);
  } catch (error) {
    throw new CheckError(`${current} を読めません（${messageOf(error)}）`);
  }
  const unknown = names.filter((entry) => !SET_NAMES.includes(entry)).sort();
  if (unknown.length > 0) {
    throw new CheckError(`${current} に、取り込みの組のほかのもの（${unknown.join('・')}）があります。置き換えると失うので、取り込みません`);
  }
  // 組の名前でも、普通のファイルでなければ（ディレクトリ・リンク）、中身ごと失うので断る（4B5-C03）
  let readmePresent = false;
  for (const name of [...names].sort()) {
    const path = join(current, name);
    /** @type {import('node:fs').Stats | undefined} */
    let entry;
    try {
      entry = statOrAbsent(path, ops);
    } catch (error) {
      throw new CheckError(`${path} を確かめられません（${messageOf(error)}）`);
    }
    if (entry === undefined) {
      continue;
    }
    if (!entry.isFile()) {
      throw new CheckError(`${path} が、普通のファイルではありません（ディレクトリ・シンボリックリンクなど）。置き換えると失うので、取り込みません`);
    }
    readmePresent ||= name === README_NAME;
  }
  if (!readmePresent) {
    return { present: true, readme: undefined };
  }
  const readme = join(current, README_NAME);
  try {
    return { present: true, readme: readFileSync(readme) };
  } catch (error) {
    throw new CheckError(`${readme} を読めません（${messageOf(error)}）`);
  }
}

/**
 * 新しい組を書いて、確かめ直す。
 *
 * @param {string} fresh
 * @param {Map<string, Buffer>} files
 */
function writeSet(fresh, files) {
  mkdirSync(fresh);
  for (const [name, content] of files) {
    writeFileSync(join(fresh, name), content, { flag: 'wx' });
  }
  for (const [name, content] of files) {
    const written = readFileSync(join(fresh, name));
    if (sha256(written) !== sha256(content)) {
      throw new Error(`書いた ${name} が、確かめたものと違います`);
    }
  }
}

/**
 * 書きかけの組を消す。消せなければ、そう書いた文（頭に「。」）を返す。
 *
 * @param {string} fresh
 * @param {FileOps} ops
 * @returns {string}
 */
function cleanUp(fresh, ops) {
  try {
    ops.remove(fresh);
    return '';
  } catch (error) {
    return `。${fresh} を消せません（${messageOf(error)}）。次の実行で片づけます`;
  }
}

/**
 * 取り込む。
 *
 * @param {string} source LrexOS の build/dist のディレクトリ。
 * @param {string} root このリポジトリの根（os/ を持つ）。
 * @param {FileOps} [ops] os/ の中の、置き換えのファイルの操作。
 * @returns {ImportResult}
 */
export function importLrexos(source, root, ops = NODE_FILE_OPS) {
  /** @type {string[]} */
  const out = [];
  const osDir = join(root, 'os');
  const current = join(osDir, 'lrexos');
  const old = join(osDir, 'lrexos.old');
  const fresh = join(osDir, 'lrexos.new');
  /** @type {(code: 0 | 1, err: string[]) => ImportResult} */
  const finish = (code, err) => ({ code, out: out.map(oneLine), err: err.map(oneLine) });
  /** @type {(line: string) => ImportResult} */
  const fail = (line) => finish(1, [line]);

  try {
    out.push(...recover(osDir, ops));
  } catch (error) {
    return fail(messageOf(error));
  }

  /** @type {VerifiedDist} */
  let dist;
  /** @type {{ present: boolean; readme: Buffer | undefined }} */
  let state;
  try {
    dist = verifyDist(resolve(source));
    state = inspectCurrent(current, ops);
  } catch (error) {
    return fail(`取り込みません: ${messageOf(error)}`);
  }

  const files = new Map(dist.files);
  if (state.readme !== undefined) {
    files.set(README_NAME, state.readme);
  }
  try {
    mkdirSync(osDir, { recursive: true });
    writeSet(fresh, files);
  } catch (error) {
    const left = cleanUp(fresh, ops);
    return fail(`取り込みません: ${fresh} に書けません（${messageOf(error)}）${left}`);
  }

  if (!state.present) {
    try {
      ops.rename(fresh, current);
    } catch (error) {
      const left = cleanUp(fresh, ops);
      return fail(`取り込みません: ${fresh} を ${current} にできません（${messageOf(error)}）${left}`);
    }
  } else {
    try {
      ops.rename(current, old);
    } catch (error) {
      const left = cleanUp(fresh, ops);
      return fail(`取り込みません: ${current} を ${old} にできません（${messageOf(error)}）${left}`);
    }
    try {
      ops.rename(fresh, current);
    } catch (error) {
      try {
        ops.rename(old, current);
      } catch (restoreError) {
        return fail(
          `${fresh} を ${current} にできず（${messageOf(error)}）、前の組も戻せません（${messageOf(restoreError)}）。` +
            `残っているもの: ${remaining(osDir, ops)}。次の実行で片づけます`,
        );
      }
      const left = cleanUp(fresh, ops);
      return fail(`取り込みません: ${fresh} を ${current} にできず（${messageOf(error)}）、前の組に戻しました${left}`);
    }
    try {
      ops.remove(old);
    } catch (error) {
      return fail(
        `${current} に LrexOS ${dist.version}（コミット ${dist.commit}）を置きましたが、${old} を消せません（${messageOf(error)}）。` +
          '次の実行で片づけます',
      );
    }
  }
  out.push(`${current} に LrexOS ${dist.version}（コミット ${dist.commit}）を取り込みました`);
  return finish(0, []);
}

/**
 * コマンドの行から動かす。
 *
 * @param {readonly string[]} args `process.argv.slice(2)`。
 * @param {string} root
 * @returns {ImportResult}
 */
export function main(args, root) {
  if (args.length !== 1 || args[0] === undefined || args[0] === '' || args[0].startsWith('-')) {
    return { code: 2, out: [], err: [USAGE] };
  }
  return importLrexos(args[0], root);
}

/** この道具を、直に動かしたか（実のパスで比べる。macOS の一時のディレクトリは、シンボリックリンクの下にある）。 */
function isMain() {
  const invoked = process.argv[1];
  if (invoked === undefined || !existsSync(invoked)) {
    return false;
  }
  return realpathSync(invoked) === realpathSync(fileURLToPath(import.meta.url));
}

if (isMain()) {
  const result = main(process.argv.slice(2), fileURLToPath(new URL('..', import.meta.url)));
  for (const line of result.out) {
    console.log(line);
  }
  for (const line of result.err) {
    console.error(line);
  }
  process.exitCode = result.code;
}
