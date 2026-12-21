// HostFS のサービスの、公開の型（docs/architecture.md S4a-7 (h)・(i)）。
//
// 誤りは、種類の名前と数だけを持つ。文は、画面の辞書が作る（Intel HEX の読み込みと同じ）。

import type { HostFsHandleState, HostFsProvider } from '../core';

/** サービスを作るときの設定。 */
export interface HostFsOptions {
  /**
   * 予約のディレクトリ（中身を空に保つディレクトリ。正本 docs/hostfs-protocol.md 3.5）の絶対パス。
   * LrexOS では `LREXOS_RESERVED_DIRECTORIES`（`/dev`）。既定は、無し。
   *
   * サービスは、予約のディレクトリを作らない（初期 FS のイメージが持つ）。その中に作る操作を拒否し、
   * 読み込む FS イメージに、空のディレクトリとしてあることを確かめる。
   */
  readonly reservedDirectories?: readonly string[];
}

/** ホスト側の入口の誤りの種類。 */
export type HostFsHostErrorKind =
  /** パスの形が正しくない（正本 3.3 の EINVAL の行。孤立したサロゲートを含む）。 */
  | 'invalid-path'
  /** 名前が 63 バイト、パスが 127 バイトを超える。 */
  | 'name-too-long'
  /** 無い（途中の名前が無い場合を含む）。 */
  | 'not-found'
  /** ディレクトリでない（途中の名前がファイルの場合を含む）。 */
  | 'not-directory'
  /** ディレクトリである。 */
  | 'is-directory'
  /** 予約のディレクトリの中には作れない。 */
  | 'reserved'
  /** ゲストが開いているファイルは、置き換えられない。 */
  | 'busy'
  /** 1 ファイルの上限（1 MiB）を超える。 */
  | 'file-too-large'
  /** ファイルとディレクトリの数の上限（1,024）に当たる。 */
  | 'too-many-entries'
  /** FS 全体の上限（4 MiB）を超える。 */
  | 'no-space';

/** ホスト側の入口の結果。 */
export type HostFsHostResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: HostFsHostErrorKind };

/** ファイルかディレクトリの 1 件（ホスト側の一覧と `stat`）。 */
export interface HostFsEntry {
  /** 名前（パスの最後の名前。ルートは、空の文字列）。 */
  readonly name: string;
  readonly kind: 'file' | 'directory';
  /** 大きさ（バイト）。ディレクトリは 0。 */
  readonly size: number;
}

/** FS イメージの読み込みの誤りの種類（正本 9.3 の検査の順）。 */
export type FsImageErrorKind =
  /** 1: 8 MiB を超える。 */
  | 'too-large'
  /** 2: UTF-8 として正しくない。 */
  | 'invalid-utf8'
  /** 2: JSON として正しくない。 */
  | 'invalid-json'
  /** 3: 最上位がオブジェクトでない。 */
  | 'invalid-root'
  /** 3: 最上位のキーが、`format`・`version`・`entries` の 3 つでない。 */
  | 'invalid-root-keys'
  /** 3: `format` が `"lrexos-fs"` でない。 */
  | 'invalid-format'
  /** 3: `version` が、数値の 1 でない。 */
  | 'invalid-version'
  /** 4: `entries` が配列でない。 */
  | 'invalid-entries'
  /** 4: エントリーが 1,024 個を超える。 */
  | 'too-many-entries'
  /** 5: エントリーがオブジェクトでない。 */
  | 'invalid-entry'
  /** 5: `type` が `"file"`・`"dir"` でない。 */
  | 'invalid-type'
  /** 5: エントリーのキーが、種類に合わない。 */
  | 'invalid-entry-keys'
  /** 6: `path` が文字列でない、孤立したサロゲートがある、形が正しくない（ルート `/` を含む）。 */
  | 'invalid-path'
  /** 6: 名前が 63 バイト、パスが 127 バイトを超える。 */
  | 'name-too-long'
  /** 7: `content` が文字列でない、正規の base64 でない。 */
  | 'invalid-content'
  /** 7: ファイルが 1 MiB を超える。 */
  | 'file-too-large'
  /** 8: 同じパスのエントリーがある。 */
  | 'duplicate-path'
  /** 9: 親が、ルートでも、`"dir"` のエントリーでもない。 */
  | 'missing-parent'
  /** 10: ディレクトリの深さが 16 を超える。 */
  | 'too-deep'
  /** 10: ファイルの大きさの合計が 4 MiB を超える。 */
  | 'no-space'
  /** 11: 予約のディレクトリが、`"dir"` のエントリーとして無い。 */
  | 'reserved-missing'
  /** 11: 予約のディレクトリの中に、エントリーがある。 */
  | 'reserved-not-empty';

/** FS イメージの読み込みの誤り。 */
export interface FsImageError {
  readonly kind: FsImageErrorKind;
  /** 誤りのあるエントリーの番号（`entries` の中の位置。0 から）。全体の誤りでは、無い。 */
  readonly index?: number;
  /** 誤りのあるエントリーのパス（文字列として読めたときだけ）。`reserved-missing` では、予約のディレクトリ。 */
  readonly path?: string;
}

/** FS イメージの読み込みの結果。 */
export type FsImageResult = { readonly ok: true } | { readonly ok: false; readonly error: FsImageError };

/**
 * HostFS のサービス（ファイルの木と、ハンドルの表）の、ホスト側の面。
 *
 * どの関数も、受け手（`this`）を使わない（取り出して呼んでも、`Proxy` で包んでも、同じに動く）。
 * ゲストの操作（開く・読む・書く）は、ここには無く、`connect` が返す 1 つだけ（docs/architecture.md S4a-7 (e)）。
 */
export interface HostFs extends HostFsProvider {
  /** 種類と大きさ。ルート `/` は、ディレクトリ。 */
  stat(path: string): HostFsHostResult<HostFsEntry>;
  /** ディレクトリの中の一覧（名前の UTF-8 のバイト順）。 */
  list(path: string): HostFsHostResult<readonly HostFsEntry[]>;
  /** ファイルの中身の写し（ダウンロード）。 */
  readFile(path: string): HostFsHostResult<Uint8Array>;
  /** FS の全体を、正規の形の FS イメージ（JSON、UTF-8）にする（Export。正本 9.2）。 */
  exportImage(): Uint8Array;
  /** ハンドルの表の写し（番号の順）。 */
  handles(): readonly HostFsHandleState[];
  /** `path` のファイルが、ゲストに開かれているか（ファイルでなければ false）。 */
  isOpen(path: string): boolean;
  /**
   * 1 つのファイルを置く（アップロード。正本 9.4）。無ければ作り、あれば中身を置き換える。
   *
   * ボードにつないだ後は、変える前に、ボードの検査（`'upload'`）を通す。
   *
   * @throws ボードの検査が許さない場合（この操作は、何も変えない。検査の中から呼ばれて成功した、別の操作の
   *   結果は、残る）。`path` が文字列でない、`data` が本物の
   *   `Uint8Array` でない（`Proxy` で包んだもの、切り離された領域の上のものを含む）場合。
   */
  writeFile(path: string, data: Uint8Array): HostFsHostResult<undefined>;
  /**
   * FS の全体を、FS イメージの中身に置き換える（Import と、初期 FS への初期化。正本 8 章・9.3）。
   * 成功したら、ハンドルをすべて捨てる。拒否したとき（誤りを値で返すとき）、この操作は、木もハンドルも
   * 変えない。
   *
   * ボードにつないだ後は、変える前に、ボードの検査（`'replace'`）を通す。
   *
   * @throws ボードの検査が許さない場合（この操作は、何も変えない。検査の中から呼ばれて成功した、別の操作の
   *   結果は、残る）。`image` が本物の `Uint8Array` でない
   *   （`Proxy` で包んだもの、切り離された領域の上のものを含む）場合。置き換えた後の知らせ（`link.replaced()`）が例外を投げた場合
   *   （置き換えは済んでいて、戻らない）。
   */
  importImage(image: Uint8Array): FsImageResult;
  /**
   * 木の変更の数（Export していない変更の印に使う。docs/architecture.md S4b-4 (f)）。0 から始まり、ファイルの木を
   * 変える操作で、木の変更が確定した所で 1 増える: ゲストの、ファイルを作る・切り詰める `open`、`write`
   * （1 バイト以上を書いたとき）、`unlink`、`mkdir`。ホストの `writeFile`、`importImage`（木を替えた直後。
   * 置き換えた後の知らせが例外を投げても、増えたまま）。中身の変わらない書き換えでも増える。
   * 読むだけの操作・閉じる・位置の移動・ディレクトリを読む・木を変える前に断った操作（値で返した誤りと、
   * 例外）では、増えない。
   */
  revision(): number;
}
