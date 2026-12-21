// HostFS のサービス（docs/architecture.md S4a-7 (e)・(g)・(h)）。
//
// ファイルの木とハンドルの表を持ち、ゲストの操作（`HostFsService`。デバイスが呼ぶ）と、ホスト側の入口
// （一覧・ダウンロード・アップロード・Import・Export）を出す。約束の正本は、LrexOS のリポジトリの
// docs/hostfs-protocol.md（下の「正本」）。各操作の検査は、正本の表の行を、上から順に当てる。

import type {
  HostFsBoardLink,
  HostFsDirectoryEntry,
  HostFsHandleState,
  HostFsHostChangeKind,
  HostFsNodeInfo,
  HostFsNodeKind,
  HostFsOpened,
  HostFsResult,
  HostFsService,
  HostFsServiceError,
} from '../core';
import { byteLengthOf, copyBytes } from './bytes';
import { FileData } from './file-data';
import { parseFsImage, serializeFsImage } from './image';
import {
  ERROR,
  HOST_FS_MAX_DEPTH,
  HOST_FS_MAX_ENTRIES,
  HOST_FS_MAX_FILE_BYTES,
  HOST_FS_MAX_IMAGE_BYTES,
  HOST_FS_MAX_TOTAL_BYTES,
  NODE_KIND,
  OPEN_MODE,
  OPEN_MODE_MASK,
  PROTOCOL_LIMITS,
} from './limits';
import { parsePath, parsePathText } from './path';
import type { ParsedPath } from './path';
import { Tree, sizeOf } from './tree';
import type { DirectoryNode, FileNode, TreeNode } from './tree';
import type {
  FsImageResult,
  HostFs,
  HostFsEntry,
  HostFsHostErrorKind,
  HostFsHostResult,
  HostFsOptions,
} from './types';

/** ファイルのハンドル。 */
interface FileHandle {
  readonly kind: 'file';
  readonly node: FileNode;
  readonly path: string;
  readonly mode: number;
  position: number;
}

/** ディレクトリのハンドル。開いた時点の一覧の写しを持つ（正本 HP-07）。 */
interface DirectoryHandle {
  readonly kind: 'directory';
  readonly path: string;
  readonly entries: readonly HostFsDirectoryEntry[];
  position: number;
}

type Handle = FileHandle | DirectoryHandle;

/** つないだボードの、検査と知らせ。関数は、つないだときに読んだものを、ずっと使う。 */
interface ConnectedLink {
  /** 関数を呼ぶときの受け手（渡された `link` そのもの）。 */
  readonly receiver: HostFsBoardLink;
  readonly assertHostChange: HostFsBoardLink['assertHostChange'];
  readonly replaced: HostFsBoardLink['replaced'];
}

/** 値の無い成功（使い回す）。 */
const DONE: { readonly ok: true; readonly value: undefined } = Object.freeze({ ok: true, value: undefined });

function ok<T>(value: T): { readonly ok: true; readonly value: T } {
  return { ok: true, value };
}

function fail(error: HostFsServiceError): { readonly ok: false; readonly error: HostFsServiceError } {
  return { ok: false, error };
}

function hostFail(error: HostFsHostErrorKind): { readonly ok: false; readonly error: HostFsHostErrorKind } {
  return { ok: false, error };
}

/**
 * 呼ぶ側の約束: `value` が、`minimum`〜`maximum` バイトの、本物の `Uint8Array` であること。
 * 確かめて、サービスの持ち物の写し（ふつうの `Uint8Array`）を返す。呼び出し元のコードは、動かない
 * （`bytes.ts`）。入口は、この後、受け取ったもの（`value`）を、2 度と読まない。
 *
 * @throws 約束に合わない場合（ゲストが起こせる誤りではない。呼ぶ側の不具合）。`Proxy` で包んだものも断る。
 */
function takeBytes(value: unknown, label: string, minimum: number, maximum: number): Uint8Array {
  const length = byteLengthOf(value);
  if (length < 0) {
    throw new TypeError(`${label} must be a Uint8Array`);
  }
  if (length < minimum || length > maximum) {
    throw new RangeError(`${label} must be ${minimum}-${maximum} bytes: ${length}`);
  }
  return copyBytes(value as Uint8Array, length);
}

/**
 * 呼ぶ側の約束: `value` が、`minimum`〜`maximum` の整数であること。
 *
 * @throws 約束に合わない場合。
 */
function assertInteger(value: unknown, label: string, minimum: number, maximum: number): asserts value is number {
  if (typeof value !== 'number') {
    // 渡されたものを、文字列にしない（オブジェクトなら、呼び出し元のコードが動くため）。
    throw new RangeError(`${label} must be an integer in ${minimum}-${maximum}: ${typeof value}`);
  }
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${label} must be an integer in ${minimum}-${maximum}: ${value}`);
  }
}

const ALREADY_CONNECTED = 'This HostFS is already connected to a board';
const UINT32_MAX = 0xFFFFFFFF;
const BYTE_MAX = 0xFF;

/** ホスト側の入口に渡すパスの検査の結果を、誤りの種類にする。 */
function pathErrorKind(error: number): HostFsHostErrorKind {
  return error === ERROR.ENAMETOOLONG ? 'name-too-long' : 'invalid-path';
}

/** パスをたどった誤り（ENOENT・ENOTDIR）を、誤りの種類にする。 */
function locateErrorKind(error: number): HostFsHostErrorKind {
  return error === ERROR.ENOTDIR ? 'not-directory' : 'not-found';
}

function entryOf(node: TreeNode): HostFsEntry {
  return { name: node.name, kind: node.kind, size: sizeOf(node) };
}

function infoOf(node: TreeNode): HostFsNodeInfo {
  const kind: HostFsNodeKind = node.kind === 'file' ? NODE_KIND.FILE : NODE_KIND.DIRECTORY;
  return { kind, size: sizeOf(node) };
}

/**
 * サービスの中身。外へは出さない（`createHostFs` が、関数の組だけを出す）。
 */
class HostFsCore {
  private tree: Tree;
  private readonly reserved: readonly string[];
  private readonly slots: (Handle | undefined)[] = new Array<Handle | undefined>(PROTOCOL_LIMITS.HANDLES).fill(undefined);
  private link: ConnectedLink | undefined = undefined;
  /**
   * 木の変更の数（`revision()`。docs/architecture.md S4b-4 (f)）。木の変更が確定した所で 1 増やす（関数の終わりでは
   * ない）。読むだけの操作・閉じる・位置の移動・木を変える前に断った操作では増やさない。
   */
  private changes = 0;

  constructor(reserved: readonly string[]) {
    this.reserved = reserved;
    this.tree = new Tree(new Set(reserved));
  }

  /** 木の変更の数。0 から始まる。 */
  revision(): number {
    return this.changes;
  }

  /** 木を変えた（変更が確定した所で呼ぶ）。中身の変わらない書き換えでも呼ぶ（S4b-4 (f)）。 */
  private changed(): void {
    this.changes += 1;
  }

  // ---- ボードとのつなぎ ----

  connect(link: HostFsBoardLink): void {
    if (this.link !== undefined) {
      throw new Error(ALREADY_CONNECTED);
    }
    // 2 つの関数を読む（`link` が `Proxy` や、アクセサーを持つものなら、ここで、呼び出し元のコードが動く。
    // 動きうるのは、ここまで）。
    // 関数も、オブジェクトとして受け取る（`HostFsBoardLink` は、2 つのメソッドを持つ、という形だけの型）。
    const isObject = (typeof link === 'object' && link !== null) || typeof link === 'function';
    const assertHostChange: unknown = isObject ? link.assertHostChange : undefined;
    const replaced: unknown = isObject ? link.replaced : undefined;
    if (typeof assertHostChange !== 'function' || typeof replaced !== 'function') {
      throw new TypeError('The link must provide assertHostChange() and replaced()');
    }
    // 読んでいる間に、中から `connect` が呼ばれて、先につながっていたら、こちらを断る（つなげるのは、
    // 1 度だけ。先につながったほうの検査を、上書きしない）。
    if (this.link !== undefined) {
      throw new Error(ALREADY_CONNECTED);
    }
    this.link = {
      receiver: link,
      assertHostChange: assertHostChange as HostFsBoardLink['assertHostChange'],
      replaced: replaced as HostFsBoardLink['replaced'],
    };
  }

  /** ホスト側の変更の前の検査（つなぐ前は、何もしない）。 */
  private assertHostChange(kind: HostFsHostChangeKind): void {
    const link = this.link;
    if (link !== undefined) {
      Reflect.apply(link.assertHostChange, link.receiver, [kind]);
    }
  }

  // ---- ハンドルの表 ----

  /** 空いている最小の番号。無ければ -1。 */
  private freeSlot(): number {
    return this.slots.indexOf(undefined);
  }

  private fileHandle(handle: number): FileHandle | undefined {
    const slot = this.slots[handle];
    return slot?.kind === 'file' ? slot : undefined;
  }

  private directoryHandle(handle: number): DirectoryHandle | undefined {
    const slot = this.slots[handle];
    return slot?.kind === 'directory' ? slot : undefined;
  }

  /** ハンドルを閉じ、ファイルの「開いている数」を戻す。 */
  private release(handle: number): void {
    const slot = this.slots[handle];
    if (slot?.kind === 'file') {
      if ((slot.mode & OPEN_MODE.WRITE) !== 0) {
        slot.node.writers -= 1;
      } else {
        slot.node.readers -= 1;
      }
    }
    this.slots[handle] = undefined;
  }

  handles(): HostFsHandleState[] {
    const states: HostFsHandleState[] = [];
    for (const [handle, slot] of this.slots.entries()) {
      if (slot === undefined) {
        continue;
      }
      states.push(
        slot.kind === 'file'
          ? { handle, kind: 'file', path: slot.path, mode: slot.mode, position: slot.position }
          : { handle, kind: 'directory', path: slot.path, position: slot.position, count: slot.entries.length },
      );
    }
    return states;
  }

  // ---- ゲストの操作（正本 4 章） ----

  reset(): void {
    for (let handle = 0; handle < this.slots.length; handle++) {
      this.release(handle);
    }
  }

  /** パスの節（ルートを含む）。たどれなければ、エラーのコード。無ければ undefined。 */
  private find(path: ParsedPath): TreeNode | undefined | typeof ERROR.ENOENT | typeof ERROR.ENOTDIR {
    if (path.names.length === 0) {
      return this.tree.root;
    }
    const located = this.tree.locate(path);
    return typeof located === 'number' ? located : located.node;
  }

  open(pathBytes: Uint8Array, mode: number): HostFsResult<HostFsOpened> {
    const owned = takeBytes(pathBytes, 'path', 0, PROTOCOL_LIMITS.TRANSFER_BYTES);
    assertInteger(mode, 'mode', 0, UINT32_MAX);
    const path = parsePath(owned);
    if (typeof path === 'number') {
      return fail(path);
    }
    const wantsWrite = (mode & OPEN_MODE.WRITE) !== 0;
    const writeOnlyBits = OPEN_MODE.CREATE | OPEN_MODE.TRUNCATE | OPEN_MODE.APPEND;
    if (
      (mode & (OPEN_MODE.READ | OPEN_MODE.WRITE)) === 0 ||
      (!wantsWrite && (mode & writeOnlyBits) !== 0) ||
      mode > OPEN_MODE_MASK
    ) {
      return fail(ERROR.EINVAL);
    }
    if (path.names.length === 0) {
      return fail(ERROR.EISDIR);
    }
    const located = this.tree.locate(path);
    if (typeof located === 'number') {
      return fail(located);
    }
    const existing = located.node;
    if (existing?.kind === 'directory') {
      return fail(ERROR.EISDIR);
    }
    if (existing === undefined) {
      if ((mode & OPEN_MODE.CREATE) === 0) {
        return fail(ERROR.ENOENT);
      }
      if (located.parent.reserved) {
        return fail(ERROR.EINVAL);
      }
    } else if (existing.writers > 0 || (wantsWrite && existing.readers > 0)) {
      // 読むだけのハンドルをいくつかか、書くハンドルを 1 つだけ（正本 HP-04）。
      return fail(ERROR.EBUSY);
    }
    const handle = this.freeSlot();
    if (handle < 0) {
      return fail(ERROR.EMFILE);
    }
    let file = existing;
    if (file === undefined) {
      if (this.tree.entryCount >= HOST_FS_MAX_ENTRIES) {
        return fail(ERROR.ENOSPC);
      }
      const last = path.names.length - 1;
      file = this.tree.addFile(located.parent, path.names[last]!, path.nameBytes[last]!);
      this.changed();
    } else if ((mode & OPEN_MODE.TRUNCATE) !== 0) {
      this.tree.truncateFile(file);
      this.changed();
    }
    if (wantsWrite) {
      file.writers += 1;
    } else {
      file.readers += 1;
    }
    this.slots[handle] = { kind: 'file', node: file, path: path.text, mode, position: 0 };
    return ok({ handle, size: file.data.size });
  }

  close(handle: number): HostFsResult<undefined> {
    assertInteger(handle, 'handle', 0, BYTE_MAX);
    if (this.fileHandle(handle) === undefined) {
      return fail(ERROR.EBADF);
    }
    this.release(handle);
    return DONE;
  }

  read(handle: number, length: number): HostFsResult<Uint8Array> {
    assertInteger(handle, 'handle', 0, BYTE_MAX);
    assertInteger(length, 'length', 1, PROTOCOL_LIMITS.TRANSFER_BYTES);
    const slot = this.fileHandle(handle);
    if (slot === undefined || (slot.mode & OPEN_MODE.READ) === 0) {
      return fail(ERROR.EBADF);
    }
    const size = slot.node.data.size;
    // 位置が大きさを超えていたら、大きさに合わせる（正本 HP-05。穴を作らない）。
    const position = Math.min(slot.position, size);
    const bytes = slot.node.data.read(position, Math.min(length, size - position));
    slot.position = position + bytes.length;
    return ok(bytes);
  }

  write(handle: number, received: Uint8Array): HostFsResult<number> {
    assertInteger(handle, 'handle', 0, BYTE_MAX);
    // 写しを取ってから、ハンドルと木を見る（この後は、呼び出し元のコードが動かないので、見たものが、
    // 書き終わるまで変わらない）。
    const data = takeBytes(received, 'data', 1, PROTOCOL_LIMITS.TRANSFER_BYTES);
    const slot = this.fileHandle(handle);
    if (slot === undefined || (slot.mode & OPEN_MODE.WRITE) === 0) {
      return fail(ERROR.EBADF);
    }
    const size = slot.node.data.size;
    // APPEND は、常に末尾に書く。位置が大きさを超えていたら、大きさに合わせる（正本 HP-05）。
    const position = (slot.mode & OPEN_MODE.APPEND) !== 0 ? size : Math.min(slot.position, size);
    // 入る分だけ受け取る: 1 ファイルの上限と、全体の空き（今の大きさの中の書き換えは、空きを使わない）。
    const end = Math.min(
      position + data.length,
      HOST_FS_MAX_FILE_BYTES,
      size + (HOST_FS_MAX_TOTAL_BYTES - this.tree.totalBytes),
    );
    const accepted = end - position;
    if (accepted <= 0) {
      return fail(ERROR.ENOSPC);
    }
    this.tree.writeFile(slot.node, position, data, accepted);
    this.changed();
    slot.position = position + accepted;
    return ok(accepted);
  }

  seek(handle: number, position: number): HostFsResult<number> {
    assertInteger(handle, 'handle', 0, BYTE_MAX);
    assertInteger(position, 'position', 0, UINT32_MAX);
    const slot = this.fileHandle(handle);
    if (slot === undefined) {
      return fail(ERROR.EBADF);
    }
    if (position > slot.node.data.size) {
      return fail(ERROR.EINVAL);
    }
    slot.position = position;
    return ok(position);
  }

  stat(pathBytes: Uint8Array): HostFsResult<HostFsNodeInfo> {
    const path = parsePath(takeBytes(pathBytes, 'path', 0, PROTOCOL_LIMITS.TRANSFER_BYTES));
    if (typeof path === 'number') {
      return fail(path);
    }
    const node = this.find(path);
    if (typeof node === 'number') {
      return fail(node);
    }
    return node === undefined ? fail(ERROR.ENOENT) : ok(infoOf(node));
  }

  unlink(pathBytes: Uint8Array): HostFsResult<undefined> {
    const path = parsePath(takeBytes(pathBytes, 'path', 0, PROTOCOL_LIMITS.TRANSFER_BYTES));
    if (typeof path === 'number') {
      return fail(path);
    }
    const node = this.find(path);
    if (typeof node === 'number') {
      return fail(node);
    }
    if (node === undefined) {
      return fail(ERROR.ENOENT);
    }
    if (node.kind === 'directory') {
      return fail(ERROR.EISDIR);
    }
    if (node.readers + node.writers > 0) {
      // 開いているファイルは消せない（正本 HP-06）。
      return fail(ERROR.EBUSY);
    }
    this.tree.removeFile(node);
    this.changed();
    return DONE;
  }

  mkdir(pathBytes: Uint8Array): HostFsResult<undefined> {
    const path = parsePath(takeBytes(pathBytes, 'path', 0, PROTOCOL_LIMITS.TRANSFER_BYTES));
    if (typeof path === 'number') {
      return fail(path);
    }
    if (path.names.length === 0) {
      return fail(ERROR.EEXIST);
    }
    const located = this.tree.locate(path);
    if (typeof located === 'number') {
      return fail(located);
    }
    if (located.node !== undefined) {
      return fail(ERROR.EEXIST);
    }
    if (located.parent.reserved) {
      return fail(ERROR.EINVAL);
    }
    if (located.parent.depth >= HOST_FS_MAX_DEPTH || this.tree.entryCount >= HOST_FS_MAX_ENTRIES) {
      return fail(ERROR.ENOSPC);
    }
    const last = path.names.length - 1;
    this.tree.addDirectory(located.parent, path.names[last]!, path.nameBytes[last]!);
    this.changed();
    return DONE;
  }

  openDirectory(pathBytes: Uint8Array): HostFsResult<number> {
    const path = parsePath(takeBytes(pathBytes, 'path', 0, PROTOCOL_LIMITS.TRANSFER_BYTES));
    if (typeof path === 'number') {
      return fail(path);
    }
    const node = this.find(path);
    if (typeof node === 'number') {
      return fail(node);
    }
    if (node === undefined) {
      return fail(ERROR.ENOENT);
    }
    if (node.kind !== 'directory') {
      return fail(ERROR.ENOTDIR);
    }
    const handle = this.freeSlot();
    if (handle < 0) {
      return fail(ERROR.EMFILE);
    }
    const entries = this.tree.childrenOf(node).map((child) => ({ ...infoOf(child), name: child.nameBytes }));
    this.slots[handle] = { kind: 'directory', path: path.text, entries, position: 0 };
    return ok(handle);
  }

  readDirectory(handle: number): HostFsResult<HostFsDirectoryEntry | undefined> {
    assertInteger(handle, 'handle', 0, BYTE_MAX);
    const slot = this.directoryHandle(handle);
    if (slot === undefined) {
      return fail(ERROR.EBADF);
    }
    const entry = slot.entries[slot.position];
    if (entry === undefined) {
      return ok(undefined);
    }
    slot.position += 1;
    // 名前は、写しを返す（受け取った側が書き換えても、木の名前は変わらない）。
    return ok({ kind: entry.kind, size: entry.size, name: entry.name.slice() });
  }

  closeDirectory(handle: number): HostFsResult<undefined> {
    assertInteger(handle, 'handle', 0, BYTE_MAX);
    if (this.directoryHandle(handle) === undefined) {
      return fail(ERROR.EBADF);
    }
    this.release(handle);
    return DONE;
  }

  // ---- ホスト側の入口（読むだけ） ----

  /** 文字列のパスの節（ルートを含む）。見つからなければ、誤りの種類。 */
  private findByText(text: string): TreeNode | HostFsHostErrorKind {
    if (typeof text !== 'string') {
      throw new TypeError('path must be a string');
    }
    const path = parsePathText(text);
    if (typeof path === 'number') {
      return pathErrorKind(path);
    }
    const node = this.find(path);
    if (typeof node === 'number') {
      return locateErrorKind(node);
    }
    return node ?? 'not-found';
  }

  hostStat(text: string): HostFsHostResult<HostFsEntry> {
    const node = this.findByText(text);
    return typeof node === 'string' ? hostFail(node) : ok(entryOf(node));
  }

  hostList(text: string): HostFsHostResult<readonly HostFsEntry[]> {
    const node = this.findByText(text);
    if (typeof node === 'string') {
      return hostFail(node);
    }
    if (node.kind !== 'directory') {
      return hostFail('not-directory');
    }
    return ok(this.tree.childrenOf(node).map(entryOf));
  }

  hostReadFile(text: string): HostFsHostResult<Uint8Array> {
    const node = this.findByText(text);
    if (typeof node === 'string') {
      return hostFail(node);
    }
    if (node.kind !== 'file') {
      return hostFail('is-directory');
    }
    return ok(node.data.toBytes());
  }

  hostIsOpen(text: string): boolean {
    const node = this.findByText(text);
    return typeof node !== 'string' && node.kind === 'file' && node.readers + node.writers > 0;
  }

  exportImage(): Uint8Array {
    return serializeFsImage(
      this.tree.entries().map(({ node, path }) => ({
        path,
        content: node.kind === 'file' ? node.data.toBytes() : undefined,
      })),
    );
  }

  // ---- ホスト側の入口（変える） ----

  hostWriteFile(text: string, data: Uint8Array): HostFsHostResult<undefined> {
    // 引数の写し（呼び出し元のコードは、動かない。`bytes.ts`）。大きすぎるものは、写さない。
    if (typeof text !== 'string') {
      throw new TypeError('path must be a string');
    }
    const length = byteLengthOf(data);
    if (length < 0) {
      throw new TypeError('data must be a Uint8Array');
    }
    const content = length > HOST_FS_MAX_FILE_BYTES ? undefined : copyBytes(data, length);
    // ボードの検査。例外が出たら、何も変えていない。検証は、この後で行う（検査の中から再入されても、
    // 古い検証の結果で変えない）。
    this.assertHostChange('upload');
    const path = parsePathText(text);
    if (typeof path === 'number') {
      return hostFail(pathErrorKind(path));
    }
    if (path.names.length === 0) {
      return hostFail('is-directory');
    }
    const located = this.tree.locate(path);
    if (typeof located === 'number') {
      return hostFail(locateErrorKind(located));
    }
    const existing = located.node;
    if (existing?.kind === 'directory') {
      return hostFail('is-directory');
    }
    if (existing === undefined && located.parent.reserved) {
      return hostFail('reserved');
    }
    if (existing !== undefined && existing.readers + existing.writers > 0) {
      return hostFail('busy');
    }
    if (content === undefined) {
      return hostFail('file-too-large');
    }
    if (existing === undefined && this.tree.entryCount >= HOST_FS_MAX_ENTRIES) {
      return hostFail('too-many-entries');
    }
    if (this.tree.totalBytes - (existing?.data.size ?? 0) + content.length > HOST_FS_MAX_TOTAL_BYTES) {
      return hostFail('no-space');
    }
    const fileData = FileData.from(content);
    if (existing === undefined) {
      const last = path.names.length - 1;
      this.tree.addFile(located.parent, path.names[last]!, path.nameBytes[last]!, fileData);
    } else {
      this.tree.replaceFile(existing, fileData);
    }
    this.changed();
    return DONE;
  }

  hostImportImage(image: Uint8Array): FsImageResult {
    // 引数の写し（呼び出し元のコードは、動かない。`bytes.ts`）。大きすぎるものは、写さない。
    const length = byteLengthOf(image);
    if (length < 0) {
      throw new TypeError('image must be a Uint8Array');
    }
    const copy = length > HOST_FS_MAX_IMAGE_BYTES ? undefined : copyBytes(image, length);
    this.assertHostChange('replace');
    if (copy === undefined) {
      return { ok: false, error: { kind: 'too-large' } };
    }
    const parsed = parseFsImage(copy, this.reserved);
    if (!parsed.ok) {
      return parsed;
    }
    // 新しい木を、別に組み立ててから、入れ替える（途中で止まっても、今の木は変わらない）。
    const tree = new Tree(new Set(this.reserved));
    for (const entry of parsed.entries) {
      // 検査 9 を通っていて、親が先に並んでいるので、必ずたどれる。
      const located = tree.locate(entry.path) as { readonly parent: DirectoryNode };
      const last = entry.path.names.length - 1;
      const name = entry.path.names[last]!;
      const nameBytes = entry.path.nameBytes[last]!;
      if (entry.content === undefined) {
        tree.addDirectory(located.parent, name, nameBytes);
      } else {
        tree.addFile(located.parent, name, nameBytes, FileData.from(entry.content));
      }
    }
    this.tree = tree;
    // ハンドルは、すべて捨てる（古い木の節の数は、戻さなくてよい）。
    this.slots.fill(undefined);
    // 木を替えた所で数える（`replaced` が投げても、木は戻らないので、増えたまま。S4b-4 (f)）。
    this.changed();
    // 知らせる。置き換えは、もう済んでいる（`replaced` が例外を投げても、木は戻さない。例外は、そのまま
    // 伝える。docs/architecture.md S4a-7 (e)）。
    const link = this.link;
    if (link !== undefined) {
      Reflect.apply(link.replaced, link.receiver, []);
    }
    return { ok: true };
  }
}

/** 予約のディレクトリの設定を確かめて、写す。 */
function reservedDirectoriesOf(options: HostFsOptions | undefined): readonly string[] {
  const reserved: string[] = [];
  for (const text of options?.reservedDirectories ?? []) {
    const path = typeof text === 'string' ? parsePathText(text) : ERROR.EINVAL;
    if (typeof path === 'number' || path.names.length === 0) {
      throw new RangeError(`A reserved directory must be a normalized absolute path other than "/": ${String(text)}`);
    }
    if (!reserved.includes(path.text)) {
      reserved.push(path.text);
    }
  }
  return reserved;
}

/**
 * HostFS のサービスを作る。はじめは、ルートだけの、空の木。
 *
 * 返すのは、関数の組（凍結したオブジェクト）。どの関数も、中の状態を閉じ込めていて、受け手（`this`）を
 * 使わない。ゲストの操作は、`connect` が返す 1 つだけ。
 *
 * @throws 予約のディレクトリの設定が、ルートでない、正規化した絶対パスでない場合。
 */
export function createHostFs(options?: HostFsOptions): HostFs {
  const core = new HostFsCore(reservedDirectoriesOf(options));
  return Object.freeze<HostFs>({
    connect: (link) => {
      core.connect(link);
      return Object.freeze<HostFsService>({
        reset: () => core.reset(),
        open: (path, mode) => core.open(path, mode),
        close: (handle) => core.close(handle),
        read: (handle, length) => core.read(handle, length),
        write: (handle, data) => core.write(handle, data),
        seek: (handle, position) => core.seek(handle, position),
        stat: (path) => core.stat(path),
        unlink: (path) => core.unlink(path),
        mkdir: (path) => core.mkdir(path),
        openDirectory: (path) => core.openDirectory(path),
        readDirectory: (handle) => core.readDirectory(handle),
        closeDirectory: (handle) => core.closeDirectory(handle),
        handles: () => core.handles(),
      });
    },
    stat: (path) => core.hostStat(path),
    list: (path) => core.hostList(path),
    readFile: (path) => core.hostReadFile(path),
    exportImage: () => core.exportImage(),
    handles: () => core.handles(),
    isOpen: (path) => core.hostIsOpen(path),
    writeFile: (path, data) => core.hostWriteFile(path, data),
    importImage: (image) => core.hostImportImage(image),
    revision: () => core.revision(),
  });
}
