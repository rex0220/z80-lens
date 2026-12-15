import { describe, expect, it } from 'vitest';
import { ja } from '../../../src/ui/i18n/ja';
import {
  buildHistoryControls,
  describeHistoryPosition,
  isInPast,
} from '../../../src/ui/model/history-view';
import type { HistorySnapshot } from '../../../src/ui/model/history-view';

// 履歴の操作の部品に出すもの（docs/architecture.md P3-8 (b)）。

function history(position: number, length: number, recording = true): HistorySnapshot {
  return { recording, capacity: 10_000, length, position };
}

describe('isInPast', () => {
  it('位置が記録の数より小さければ過去、等しければ最新', () => {
    expect(isInPast(history(0, 0))).toBe(false);
    expect(isInPast(history(5, 5))).toBe(false);
    expect(isInPast(history(4, 5))).toBe(true);
    expect(isInPast(history(0, 5))).toBe(true);
    expect(isInPast(history(10_000, 10_000))).toBe(false);
    expect(isInPast(history(9_999, 10_000))).toBe(true);
  });
});

describe('describeHistoryPosition', () => {
  it('最新の位置', () => {
    expect(describeHistoryPosition(history(3, 3), ja.history)).toBe('履歴 3 / 3（最新）');
  });

  it('過去の位置は、最新から何命令前かを添える', () => {
    expect(describeHistoryPosition(history(2, 3), ja.history)).toBe('履歴 2 / 3（最新の 1 命令前）');
    expect(describeHistoryPosition(history(0, 3), ja.history)).toBe('履歴 0 / 3（最新の 3 命令前）');
  });

  it('数は 3 桁ごとに区切る', () => {
    expect(describeHistoryPosition(history(9_950, 10_000), ja.history)).toBe(
      '履歴 9,950 / 10,000（最新の 50 命令前）',
    );
    expect(describeHistoryPosition(history(10_000, 10_000), ja.history)).toBe('履歴 10,000 / 10,000（最新）');
    expect(describeHistoryPosition(history(0, 10_000), ja.history)).toBe(
      '履歴 0 / 10,000（最新の 10,000 命令前）',
    );
  });

  it('記録がまだ無いとき', () => {
    expect(describeHistoryPosition(history(0, 0), ja.history)).toBe('履歴 0 / 0（まだ記録がありません）');
  });

  it('記録を切っているとき', () => {
    expect(describeHistoryPosition(history(0, 0, false), ja.history)).toBe('記録していません（戻れません）');
  });
});

describe('buildHistoryControls', () => {
  it('記録が無いあいだは、どれも動かせない（記録の切り替えを除く）', () => {
    expect(buildHistoryControls(history(0, 0), false, ja.history)).toEqual({
      inPast: false,
      pastLabel: undefined,
      canStepBack: false,
      canSeek: false,
      canGoToLatest: false,
      canToggleRecording: true,
      sliderMax: 0,
      sliderValue: 0,
      text: '履歴 0 / 0（まだ記録がありません）',
    });
  });

  it('最新の位置: 戻せる、動かせる、「最新へ」は押せない', () => {
    expect(buildHistoryControls(history(7, 7), false, ja.history)).toEqual({
      inPast: false,
      pastLabel: undefined,
      canStepBack: true,
      canSeek: true,
      canGoToLatest: false,
      canToggleRecording: true,
      sliderMax: 7,
      sliderValue: 7,
      text: '履歴 7 / 7（最新）',
    });
  });

  it('過去の位置: 「最新へ」を押せて、印が出る', () => {
    expect(buildHistoryControls(history(4, 7), false, ja.history)).toEqual({
      inPast: true,
      pastLabel: '過去を表示中',
      canStepBack: true,
      canSeek: true,
      canGoToLatest: true,
      canToggleRecording: true,
      sliderMax: 7,
      sliderValue: 4,
      text: '履歴 4 / 7（最新の 3 命令前）',
    });
  });

  it('いちばん古い位置では、戻せない（スライダーと「最新へ」は使える）', () => {
    expect(buildHistoryControls(history(0, 7), false, ja.history)).toMatchObject({
      inPast: true,
      canStepBack: false,
      canSeek: true,
      canGoToLatest: true,
    });
    expect(buildHistoryControls(history(1, 7), false, ja.history).canStepBack).toBe(true);
  });

  it('連続実行中は、どれも動かせない', () => {
    expect(buildHistoryControls(history(7, 7), true, ja.history)).toMatchObject({
      inPast: false,
      pastLabel: undefined,
      canStepBack: false,
      canSeek: false,
      canGoToLatest: false,
      canToggleRecording: false,
      sliderMax: 7,
      sliderValue: 7,
    });
  });

  it('過去の位置からの連続実行中は、記録をなぞっていることを印に出す', () => {
    expect(buildHistoryControls(history(4, 7), true, ja.history)).toMatchObject({
      inPast: true,
      pastLabel: '過去の記録を再生中',
      canStepBack: false,
      canSeek: false,
      canGoToLatest: false,
      canToggleRecording: false,
    });
  });

  it('記録を切っているとき: 動かせないが、切り替えは変えられる', () => {
    expect(buildHistoryControls(history(0, 0, false), false, ja.history)).toMatchObject({
      inPast: false,
      canStepBack: false,
      canSeek: false,
      canGoToLatest: false,
      canToggleRecording: true,
      text: '記録していません（戻れません）',
    });
  });
});

describe('入力の部品に添える文', () => {
  it('最新へ戻れば入力できることを伝える', () => {
    expect(ja.history.pastInputNotice).toBe('過去を表示中です。最新へ戻ると入力できます。');
  });
});
