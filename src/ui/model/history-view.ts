// 履歴（タイムトラベル）の操作の部品に出すものの組み立て。React にも DOM にも依存しない。
// （docs/architecture.md P3-8 (b)）

import { formatCount } from './format';

/** スナップショットに入れる、履歴の状態。 */
export interface HistorySnapshot {
  /** 記録しているか。 */
  readonly recording: boolean;
  /** 持てる記録の数の上限。 */
  readonly capacity: number;
  /** 持っている記録の数。 */
  readonly length: number;
  /** 今の位置（0〜length）。length なら最新、それより小さければ過去。 */
  readonly position: number;
}

/** 過去の位置にいるあいだ、入力の部品（ターミナル、DIP スイッチ）に添える文。 */
export const PAST_INPUT_NOTICE = '過去を表示中です。最新へ戻ると入力できます。';

/** 過去の位置を見ているか。 */
export function isInPast(history: HistorySnapshot): boolean {
  return history.position < history.length;
}

/** 履歴の操作の部品の状態。 */
export interface HistoryControls {
  /** 過去の位置を見ているか。 */
  readonly inPast: boolean;
  /** 過去の位置にいるあいだ出す印の文。最新の位置では undefined。 */
  readonly pastLabel: string | undefined;
  readonly canStepBack: boolean;
  /** スライダーを動かせるか。 */
  readonly canSeek: boolean;
  readonly canGoToLatest: boolean;
  /** 記録の切り替えを変えられるか。 */
  readonly canToggleRecording: boolean;
  /** スライダーの右端（左端は 0）と、つまみの位置。 */
  readonly sliderMax: number;
  readonly sliderValue: number;
  /** 位置を表す文。 */
  readonly text: string;
}

/**
 * 履歴の操作の部品の状態を決める。
 *
 * 位置を動かせるのは、止まっているあいだだけ。記録の切り替えも同じ。
 */
export function buildHistoryControls(history: HistorySnapshot, running: boolean): HistoryControls {
  const { length, position } = history;
  const inPast = isInPast(history);
  return {
    inPast,
    // 過去の位置から Run すると、記録をなぞりながら最新へ向かう（実行はしていない）。
    pastLabel: !inPast ? undefined : running ? '過去の記録を再生中' : '過去を表示中',
    canStepBack: !running && position > 0,
    canSeek: !running && length > 0,
    canGoToLatest: !running && inPast,
    canToggleRecording: !running,
    sliderMax: length,
    sliderValue: position,
    text: describeHistoryPosition(history),
  };
}

/**
 * 履歴の位置を 1 文で表す。
 *
 * 例: `履歴 9,950 / 10,000（最新の 50 命令前）`。
 * 左の数は今の位置、右の数は持っている記録の数（どちらも命令数）。
 */
export function describeHistoryPosition(history: HistorySnapshot): string {
  const { recording, length, position } = history;
  if (!recording) {
    return '記録していません（戻れません）';
  }
  if (length === 0) {
    return '履歴 0 / 0（まだ記録がありません）';
  }
  const where =
    position === length ? '最新' : `最新の ${formatCount(length - position)} 命令前`;
  return `履歴 ${formatCount(position)} / ${formatCount(length)}（${where}）`;
}
