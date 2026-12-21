import type { BoardMode } from '../../core';
import type { FilesSnapshot } from './files-view';

// モードの切り替えの状態と、切り替える前の確かめで失うもの（docs/architecture.md S4b-5 (a)）。

/**
 * 切り替えると失うもの（確かめの文に足す）。
 *
 * - `disk`: CP/M モードの、ディスクの保存していない変更
 * - `files`: lrexos モードの、Export していない変更
 * - `files-unknown`: lrexos モードの、変更があるか確かめられない（「分からない」）
 * - `files-changed-since`: lrexos モードで、確かめた後にファイルが変わった（もう一度確かめる）
 */
export type SwitchLoss = 'disk' | 'files' | 'files-unknown' | 'files-changed-since';

/** CP/M・lrexos（標準でないモード）。 */
export type OsMode = Exclude<BoardMode, 'standard'>;

/** CP/M と lrexos の間の切り替えの確かめ（ModeShell が持ち、出る側の画面が帯を描く。S4b-5 (a)）。 */
export interface ModeSwitchConfirm {
  /** 行き先のモード。 */
  readonly target: OsMode;
  /** 出る側で失うもの。 */
  readonly loss: SwitchLoss;
  /** 確かめを出した回の番号（出し直すたびに変わる。「やめる」へフォーカスを移す）。 */
  readonly focusRequest: number;
  /** 「切り替える」。 */
  readonly onConfirm: () => void;
  /** 「やめる」（候補を捨てて、今のモードのまま）。 */
  readonly onCancel: () => void;
}

/**
 * CP/M・lrexos モードの画面が、ModeShell から受け取る切り替えの状態と要求（docs/architecture.md S4b-5 (a)）。
 * 無ければ（画面だけを描くテスト）、モードのボタンは止めず、ほかの OS のモードへは切り替えない。
 */
export interface ModeSwitchControl {
  /** 部品を読んでいる行き先（読み込み中でなければ undefined）。 */
  readonly loading: OsMode | undefined;
  /** 出している、切り替えの確かめ（無ければ undefined）。 */
  readonly confirm: ModeSwitchConfirm | undefined;
  /** ほかの OS のモードへの切り替えを頼む。 */
  readonly onSelect: (target: OsMode) => void;
  /**
   * 標準モードへ戻る要求を始めた（確かめを出す時。要らなければ、戻る直前）。読み込み中・確かめ中の切り替えを
   * やめる。返す番号を、標準モードへ戻るとき（`onLeave`）に添える。
   */
  readonly onLeaveStart: () => number;
  /**
   * 標準モードへ戻る確かめを閉じた（やめる・サンプルの選択を戻す・URL のソースが消える）。`ticket` は、その確かめの
   * 番号。今の番号なら、番号を進める（閉じた確かめでは、もう戻れない）。後の要求があれば、何もしない（4B10-M02）。
   */
  readonly onLeaveCancel: (ticket: number | undefined) => void;
}

/**
 * 子の画面が確かめ `shown` を閉じるときに、今の確かめ `current` も閉じるか（docs/architecture.md S4b-5 (a)）。
 * 閉じるのは、`shown` そのものか、それを確かめ直した確かめ（同じ要求。覚えた番号が同じ。番号は、返した時に
 * 親が古くするので、残すと押しても戻れない。4B11-M01）。後の要求の確かめ（番号が違う）は閉じない（4B10-M02）。
 * 番号の無い単独の利用（番号は、どれも `undefined`）では、`shown` そのものだけ。
 */
export function closesPending<T extends { readonly ticket: number | undefined }>(
  current: T | undefined,
  shown: T,
): boolean {
  return current === shown || (shown.ticket !== undefined && current?.ticket === shown.ticket);
}

/** 確かめを出した時に見た、lrexos モードのファイルの状態。 */
export interface SeenFiles {
  /** 確かめの文に書いた、失うもの。変更が無かったなら undefined。 */
  readonly loss: SwitchLoss | undefined;
  /** その時の `revision`。読めなかったなら undefined。 */
  readonly revision: number | undefined;
}

/**
 * 今のファイルの写しから、確かめに書く失うものを決める。変更があれば `files`、「分からない」なら
 * `files-unknown`、無ければ undefined。ファイルの無いモード（`files` が undefined）は、失うもの無し。
 */
export function seeFiles(files: FilesSnapshot | undefined): SeenFiles {
  if (files === undefined) {
    return { loss: undefined, revision: undefined };
  }
  const loss = files.changes === 'changed' ? 'files' : files.changes === 'unknown' ? 'files-unknown' : undefined;
  return { loss, revision: files.revision };
}

/**
 * 確かめで押した時に、そのまま進めてよいかを決める。進めてよければ undefined。もう一度確かめるなら、
 * そのときに見たもの（文の種類と `revision`。覚え直す）を返す。
 *
 * - 「分からない」の文で押した: 進める（比べられないことを見て押した）
 * - ほか（「変更あり」・確かめた後の変更・変更無し）: 今の `revision` が、見た時と同じなら進める。違えば
 *   `files-changed-since`。今は読めなければ `files-unknown`
 */
export function recheckFiles(seen: SeenFiles, files: FilesSnapshot | undefined): SeenFiles | undefined {
  if (seen.loss === 'files-unknown') {
    return undefined;
  }
  const revision = files?.revision;
  if (revision === undefined) {
    return { loss: 'files-unknown', revision: undefined };
  }
  return revision === seen.revision ? undefined : { loss: 'files-changed-since', revision };
}

/**
 * Import のファイルを読み終えた後に、置き換えてよいかを決める（docs/architecture.md S4b-6 (c)。4B13-C01）。
 * `seen` は、読む前に出した確かめ（か、確かめを出さなかったとき）に見たもの。
 *
 * - 「分からない」の文で押した（読む前）: 押した後の変更を比べられないので、今の写しで、もう一度確かめる。今、
 *   失うものが無ければ進める。読み終えた後の確かめで押したときは `recheckFiles` で見る（同期で置き換える）ので、
 *   `revision` が読めない間も、確かめは、ここで出す 1 回で終わる
 * - ほか: `recheckFiles` と同じ
 */
export function recheckFilesAfterRead(seen: SeenFiles, files: FilesSnapshot | undefined): SeenFiles | undefined {
  if (seen.loss !== 'files-unknown') {
    return recheckFiles(seen, files);
  }
  const now = seeFiles(files);
  return now.loss === undefined ? undefined : now;
}

/**
 * 続けて押したクリック（ダブルクリックの 2 回目から）か。`detail` は `MouseEvent.detail`（押した回数。キーボードで
 * 押したときは 0）。確かめ直しのある確かめの進めるボタンは、これを受けない（1 回目で描き直した確かめ直しに、
 * 2 回目が当たらないように。docs/architecture.md S4b-6 (c)。4B13-M01）。
 */
export function isRepeatClick(detail: number): boolean {
  return detail > 1;
}
