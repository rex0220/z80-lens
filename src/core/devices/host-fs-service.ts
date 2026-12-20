// HostFS のサービスの型と、プロトコルの定数（docs/architecture.md S4a-7 (c)）。
//
// HostFS のデバイス（Stage 4a のステップ 4）は、ファイルの中身を、ここの型を通して扱う。core は、ファイルの木を
// 持たない（実装は src/hostfs/）。約束の正本は、LrexOS のリポジトリの docs/hostfs-protocol.md（プロトコルの版 1）。
// 下の「正本」は、その文書を指す。

/** エラーのコード（正本 5 章）。`0x01`〜`0x7F` は LrexOS のエラー番号と同じ値、`0x80` 以上は手順の誤り。 */
export const HOST_FS_ERROR = {
  ENOENT: 2,
  EBADF: 9,
  EBUSY: 16,
  EEXIST: 17,
  ENOTDIR: 20,
  EISDIR: 21,
  EINVAL: 22,
  EMFILE: 24,
  ENOSPC: 28,
  ENAMETOOLONG: 36,
  ENOSYS: 38,
  PROTOCOL: 0x80,
  BAD_COMMAND: 0x81,
  INTERNAL: 0x82,
} as const;

/** OPEN のモードのビット（正本 4.4）。 */
export const HOST_FS_OPEN_MODE = {
  READ: 0x01,
  WRITE: 0x02,
  CREATE: 0x04,
  TRUNCATE: 0x08,
  APPEND: 0x10,
} as const;

/** ファイルとディレクトリの種類（正本 4.8・4.11 の記録の先頭のバイト）。 */
export const HOST_FS_NODE_KIND = {
  FILE: 1,
  DIRECTORY: 2,
} as const;

/** デバイスとサービスの両方が使う上限（正本 7 章）。 */
export const HOST_FS_PROTOCOL_LIMITS = {
  /** 同時に開けるハンドルの数（番号は 0〜15）。 */
  HANDLES: 16,
  /** 1 回のコマンドのデータのバイト数。 */
  TRANSFER_BYTES: 256,
} as const;

/** `HOST_FS_ERROR` の型（src/hostfs/ が、同じ値の表を持つのに使う）。 */
export type HostFsErrorTable = typeof HOST_FS_ERROR;
/** `HOST_FS_OPEN_MODE` の型。 */
export type HostFsOpenModeTable = typeof HOST_FS_OPEN_MODE;
/** `HOST_FS_NODE_KIND` の型。 */
export type HostFsNodeKindTable = typeof HOST_FS_NODE_KIND;
/** `HOST_FS_PROTOCOL_LIMITS` の型。 */
export type HostFsProtocolLimitTable = typeof HOST_FS_PROTOCOL_LIMITS;

/** 種類の値（`1` = ファイル、`2` = ディレクトリ）。 */
export type HostFsNodeKind = HostFsNodeKindTable[keyof HostFsNodeKindTable];

/**
 * サービスが返すエラーのコード。
 *
 * ENOSYS（RENAME・RMDIR）と、`0x80` 以上（PROTOCOL・BAD_COMMAND・INTERNAL）は、デバイスだけが返す。
 */
export type HostFsServiceError =
  | HostFsErrorTable['ENOENT']
  | HostFsErrorTable['EBADF']
  | HostFsErrorTable['EBUSY']
  | HostFsErrorTable['EEXIST']
  | HostFsErrorTable['ENOTDIR']
  | HostFsErrorTable['EISDIR']
  | HostFsErrorTable['EINVAL']
  | HostFsErrorTable['EMFILE']
  | HostFsErrorTable['ENOSPC']
  | HostFsErrorTable['ENAMETOOLONG'];

/** サービスの操作の結果。ゲストが起こせる誤りは、例外ではなく、値で返す（正本 10 章）。 */
export type HostFsResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: HostFsServiceError };

/** 種類と大きさ（STAT の結果）。ディレクトリの大きさは 0。 */
export interface HostFsNodeInfo {
  readonly kind: HostFsNodeKind;
  readonly size: number;
}

/** 一覧の 1 件（READDIR の結果）。大きさは、OPENDIR の時点の値。 */
export interface HostFsDirectoryEntry extends HostFsNodeInfo {
  /** 名前（1〜63 バイトの UTF-8。NUL は付かない）。呼んだ側のものとして、新しく作って返す。 */
  readonly name: Uint8Array;
}

/** OPEN の結果。 */
export interface HostFsOpened {
  /** ハンドル（空いている最小の番号）。 */
  readonly handle: number;
  /** 開いた時点の大きさ（TRUNCATE の後なら 0）。 */
  readonly size: number;
}

/** ハンドルの表の 1 件（画面とテストが見る、状態の写し）。 */
export type HostFsHandleState =
  | {
      readonly handle: number;
      readonly kind: 'file';
      readonly path: string;
      /** OPEN のモード（`HOST_FS_OPEN_MODE` のビット）。 */
      readonly mode: number;
      /** 読み書きの位置。 */
      readonly position: number;
    }
  | {
      readonly handle: number;
      readonly kind: 'directory';
      readonly path: string;
      /** 次に返す件の番号（0 から）。 */
      readonly position: number;
      /** OPENDIR の時点の件数。 */
      readonly count: number;
    };

/**
 * HostFS のデバイスが呼ぶ、同期の操作（正本 4 章の検査の順の 5〜7 を受け持つ）。
 *
 * - パスと書くデータは、バイト列のまま受ける。受け渡すバイト列は、どちらの向きも写しで、受け取った側が後で
 *   書き換えても、渡した側は変わらない。
 * - 渡すバイト列は、本物の `Uint8Array`（派生クラスのインスタンスを含む）。`Proxy` で包んだものと、
 *   切り離された（detached）領域の上のものは、受け取らない（約束の違反として、例外にする）。
 * - ゲストが起こせる誤りは、値で返す。呼ぶ側の約束（各メソッドの引数の範囲）の違反は、例外にする
 *   （デバイスは、正本 4.0 の順の 0〜4 で、約束を満たしてから呼ぶ）。
 * - 失敗した操作は、ファイルの木もハンドルの表も変えない（すべてか無しか）。
 */
export interface HostFsService {
  /** すべてのハンドルを閉じる（RESET のコマンドと、ボードの Reset）。ファイルの木は変えない。 */
  reset(): void;
  /**
   * @param path 0〜256 バイト。
   * @param mode 0〜0xFFFFFFFF の整数。
   */
  open(path: Uint8Array, mode: number): HostFsResult<HostFsOpened>;
  /** @param handle 0〜255 の整数。 */
  close(handle: number): HostFsResult<undefined>;
  /**
   * @param handle 0〜255 の整数。
   * @param length 求める長さ。1〜256 の整数。
   * @returns 読んだバイト（0〜`length` バイト。0 は、ファイルの終わり）。
   */
  read(handle: number, length: number): HostFsResult<Uint8Array>;
  /**
   * @param handle 0〜255 の整数。
   * @param data 1〜256 バイト。
   * @returns 受け取った長さ（1〜`data.length`。容量の上限で短くなる）。
   */
  write(handle: number, data: Uint8Array): HostFsResult<number>;
  /**
   * @param handle 0〜255 の整数。
   * @param position 0〜0xFFFFFFFF の整数。
   * @returns 新しい位置。
   */
  seek(handle: number, position: number): HostFsResult<number>;
  /** @param path 0〜256 バイト。 */
  stat(path: Uint8Array): HostFsResult<HostFsNodeInfo>;
  /** @param path 0〜256 バイト。 */
  unlink(path: Uint8Array): HostFsResult<undefined>;
  /** @param path 0〜256 バイト。 */
  mkdir(path: Uint8Array): HostFsResult<undefined>;
  /**
   * @param path 0〜256 バイト。
   * @returns ハンドル（空いている最小の番号）。
   */
  openDirectory(path: Uint8Array): HostFsResult<number>;
  /**
   * @param handle 0〜255 の整数。
   * @returns 次の 1 件。一覧の終わりは undefined（その後も undefined）。
   */
  readDirectory(handle: number): HostFsResult<HostFsDirectoryEntry | undefined>;
  /** @param handle 0〜255 の整数。 */
  closeDirectory(handle: number): HostFsResult<undefined>;
  /** ハンドルの表の写し（番号の順。状態を変えない）。 */
  handles(): readonly HostFsHandleState[];
}

/** ホスト側の変更の種類: 1 つのファイルのアップロードか、木の全体の置き換え（Import・初期化）。 */
export type HostFsHostChangeKind = 'upload' | 'replace';

/** ボードがサービスへ渡す、検査と知らせ（中身は、ステップ 4。docs/architecture.md S4a-8）。 */
export interface HostFsBoardLink {
  /**
   * ホスト側の変更の前に、サービスが呼ぶ。
   *
   * @throws 今は変えてはいけない場合（過去位置など）。サービスは、断られた操作では何も変えずに、この例外を
   *   そのまま伝える（この関数の中から呼んで成功した、別の操作の結果は、残る）。
   */
  assertHostChange(kind: HostFsHostChangeKind): void;
  /**
   * 木の全体を置き換え、ハンドルをすべて捨てた直後に、サービスが呼ぶ
   * （デバイスが、レジスタと転送の状態を初期化する。正本 8 章）。
   *
   * 例外を投げないこと。呼ばれた時点で、置き換えは済んでいる（投げても、サービスは木を戻さず、例外を、
   * 全体の置き換えを呼んだ側へ、そのまま伝える）。
   *
   * 呼ぶのは、`assertHostChange('replace')` が通った、その置き換えの直後だけ。ボードは、ほかの時点の知らせを、
   * 置き換えの知らせとしては扱わない（門が開いていないとき（過去位置など）と、状態の読み出し `handles()` の
   * 中からの知らせでは、何も変えない。docs/architecture.md S4a-8 (g)・(h)）。
   */
  replaced(): void;
}

/**
 * lrexos モードのボードへ渡すもの。
 *
 * ゲストの操作（`HostFsService`）を受け取れるのは、`connect` を呼んだ側（ボードのデバイス）だけ。過去位置で、
 * サービスを直接呼んで HostFS だけを進める道を、作らないため（docs/architecture.md S4a-7 (e)）。
 */
export interface HostFsProvider {
  /**
   * ボードにつなぎ、ゲストの操作を返す。
   *
   * @param link 2 つの関数（`assertHostChange`・`replaced`）を持つもの。関数は、つなぐときに 1 度だけ読む。
   * @throws すでにつないである場合（1 つのサービスを、2 つのボードにつながせない。`link` は読まない）。
   *   `link` が、2 つの関数を持たない場合（`TypeError`。つないだことにならない）。
   */
  connect(link: HostFsBoardLink): HostFsService;
}
