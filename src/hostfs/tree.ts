// ファイルの木（docs/architecture.md S4a-7 (f)）。
//
// ディレクトリとファイル、内容の合計、数、深さ、予約のディレクトリを持つ。上限の検査は、呼ぶ側
// （ゲストの操作と、ホスト側の入口）が、正本（docs/hostfs-protocol.md）の表の順で行う。ここは、木を変える
// 操作と、数え方だけを受け持つ。

import { FileData } from './file-data';
import { ERROR } from './limits';
import type { ParsedPath } from './path';
import { compareBytes, encodeUtf8 } from './utf8';

/** ディレクトリ。 */
export interface DirectoryNode {
  readonly kind: 'directory';
  /** 名前（ルートは、空の文字列）。 */
  readonly name: string;
  readonly nameBytes: Uint8Array;
  readonly parent: DirectoryNode | undefined;
  /** 深さ（パスの名前の数。ルートは 0）。 */
  readonly depth: number;
  /** 予約のディレクトリか（中に作れない）。 */
  readonly reserved: boolean;
  /** 中のファイルとディレクトリ（名前 → 節）。 */
  readonly children: Map<string, TreeNode>;
}

/** ファイル。 */
export interface FileNode {
  readonly kind: 'file';
  readonly name: string;
  readonly nameBytes: Uint8Array;
  readonly parent: DirectoryNode;
  /** 中身。 */
  data: FileData;
  /** 読むだけのハンドル（モードに WRITE が無い）の数。 */
  readers: number;
  /** 書くハンドル（モードに WRITE がある）の数。 */
  writers: number;
}

export type TreeNode = DirectoryNode | FileNode;

/** パスをたどった結果（ルートでないパス）。 */
export interface Located {
  /** 最後の名前の、親のディレクトリ。 */
  readonly parent: DirectoryNode;
  /** 最後の名前の節。無ければ undefined。 */
  readonly node: TreeNode | undefined;
}

/** 木の中の 1 件と、そのパス。 */
export interface TreeEntry {
  readonly node: TreeNode;
  readonly path: string;
  readonly pathBytes: Uint8Array;
}

/** 節の大きさ（ディレクトリは 0）。 */
export function sizeOf(node: TreeNode): number {
  return node.kind === 'file' ? node.data.size : 0;
}

export class Tree {
  readonly root: DirectoryNode = {
    kind: 'directory',
    name: '',
    nameBytes: new Uint8Array(0),
    parent: undefined,
    depth: 0,
    reserved: false,
    children: new Map(),
  };
  /** ファイルの大きさの合計。 */
  totalBytes = 0;
  /** ファイルとディレクトリの数（ルートを除く）。 */
  entryCount = 0;

  private readonly reserved: ReadonlySet<string>;

  /** @param reserved 予約のディレクトリのパス。 */
  constructor(reserved: ReadonlySet<string>) {
    this.reserved = reserved;
  }

  /**
   * ルートでないパスを、最後の名前の手前までたどる（正本 3.4 の手順 1）。
   *
   * @returns 途中の名前が無ければ ENOENT、ファイルなら ENOTDIR。
   */
  locate(path: ParsedPath): Located | typeof ERROR.ENOENT | typeof ERROR.ENOTDIR {
    let directory = this.root;
    const last = path.names.length - 1;
    for (let at = 0; at < last; at++) {
      const next = directory.children.get(path.names[at]!);
      if (next === undefined) {
        return ERROR.ENOENT;
      }
      if (next.kind !== 'directory') {
        return ERROR.ENOTDIR;
      }
      directory = next;
    }
    return { parent: directory, node: directory.children.get(path.names[last]!) };
  }

  /** ディレクトリのパス。ただし、ルートは空の文字列（後ろに `/名前` を続けて、子のパスを作るため）。 */
  private prefixOf(directory: DirectoryNode): string {
    let path = '';
    for (let at: DirectoryNode = directory; at.parent !== undefined; at = at.parent) {
      path = `/${at.name}${path}`;
    }
    return path;
  }

  /** `parent` の中に、ファイルを作る（同じ名前が無いことと、上限は、呼ぶ側が確かめてある）。 */
  addFile(parent: DirectoryNode, name: string, nameBytes: Uint8Array, data: FileData = new FileData()): FileNode {
    const file: FileNode = { kind: 'file', name, nameBytes, parent, data, readers: 0, writers: 0 };
    parent.children.set(name, file);
    this.entryCount += 1;
    this.totalBytes += data.size;
    return file;
  }

  /** `parent` の中に、空のディレクトリを作る（同じ名前が無いことと、上限は、呼ぶ側が確かめてある）。 */
  addDirectory(parent: DirectoryNode, name: string, nameBytes: Uint8Array): DirectoryNode {
    const directory: DirectoryNode = {
      kind: 'directory',
      name,
      nameBytes,
      parent,
      depth: parent.depth + 1,
      reserved: this.reserved.has(`${this.prefixOf(parent)}/${name}`),
      children: new Map(),
    };
    parent.children.set(name, directory);
    this.entryCount += 1;
    return directory;
  }

  /** ファイルを消す。 */
  removeFile(file: FileNode): void {
    file.parent.children.delete(file.name);
    this.entryCount -= 1;
    this.totalBytes -= file.data.size;
  }

  /** ファイルの大きさを 0 にする。 */
  truncateFile(file: FileNode): void {
    this.totalBytes -= file.data.size;
    file.data.truncate();
  }

  /** ファイルに書く（範囲と上限は、呼ぶ側が確かめてある）。 */
  writeFile(file: FileNode, position: number, data: Uint8Array, count: number): void {
    const before = file.data.size;
    file.data.write(position, data, count);
    this.totalBytes += file.data.size - before;
  }

  /** ファイルの中身を、置き換える。 */
  replaceFile(file: FileNode, data: FileData): void {
    this.totalBytes += data.size - file.data.size;
    file.data = data;
  }

  /** ディレクトリの中の節を、名前の UTF-8 のバイト順に並べたもの（正本 HP-02）。 */
  childrenOf(directory: DirectoryNode): TreeNode[] {
    return [...directory.children.values()].sort((a, b) => compareBytes(a.nameBytes, b.nameBytes));
  }

  /**
   * ルートを除く、すべての節を、パスの全体の UTF-8 のバイト順に並べたもの（正本 9.2）。
   *
   * 木をたどる順とは違う（`/a`・`/a-b`・`/a/b` の順。`-` は `/` より小さい）。
   */
  entries(): TreeEntry[] {
    const all: TreeEntry[] = [];
    const visit = (directory: DirectoryNode, prefix: string): void => {
      for (const node of directory.children.values()) {
        const path = `${prefix}/${node.name}`;
        // 名前は、形の検査を通っているので、必ず UTF-8 にできる。
        all.push({ node, path, pathBytes: encodeUtf8(path)! });
        if (node.kind === 'directory') {
          visit(node, path);
        }
      }
    };
    visit(this.root, '');
    return all.sort((a, b) => compareBytes(a.pathBytes, b.pathBytes));
  }
}
