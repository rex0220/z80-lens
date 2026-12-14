import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { TAB_STOP, insertSoftTab, spacesToNextTabStop } from '../../../src/ui/editor/keys';

describe('spacesToNextTabStop', () => {
  it.each([
    [0, 8],
    [1, 7],
    [5, 3],
    [7, 1],
    [8, 8],
    [9, 7],
    [15, 1],
    [16, 8],
  ])('%i 桁目からは %i 個', (column, expected) => {
    expect(spacesToNextTabStop(column)).toBe(expected);
  });

  it('タブ位置は 8 桁ごと', () => {
    expect(TAB_STOP).toBe(8);
  });
});

describe('insertSoftTab', () => {
  function press(doc: string, anchor: number, head = anchor): { doc: string; head: number; empty: boolean } {
    const state = EditorState.create({ doc, selection: EditorSelection.single(anchor, head) });
    const next = insertSoftTab(state).state;
    return {
      doc: next.doc.toString(),
      head: next.selection.main.head,
      empty: next.selection.main.empty,
    };
  }

  it('行頭では 8 個の空白を入れる（タブ文字は入れない）', () => {
    expect(press('', 0)).toEqual({ doc: '        ', head: 8, empty: true });
  });

  it('ラベルの後ろでは、次のタブ位置までの空白を入れる', () => {
    expect(press('LOOP:', 5)).toEqual({ doc: 'LOOP:   ', head: 8, empty: true });
    expect(press('START:', 6)).toEqual({ doc: 'START:  ', head: 8, empty: true });
  });

  it('ちょうどタブ位置にいるときは、次のタブ位置まで進む', () => {
    expect(press('        ', 8)).toEqual({ doc: '                ', head: 16, empty: true });
  });

  it('桁は、その行の先頭から数える', () => {
    // 2 行目の 3 桁目。
    expect(press('first line\nabc', 14)).toEqual({ doc: 'first line\nabc     ', head: 19, empty: true });
  });

  it('行の途中に入れると、後ろの文字が右へずれる', () => {
    expect(press('LDA,1', 2)).toEqual({ doc: 'LD      A,1', head: 8, empty: true });
  });

  it('選択している範囲は、空白で置き換える', () => {
    expect(press('LOOP: xxxx LD', 5, 10)).toEqual({ doc: 'LOOP:    LD', head: 8, empty: true });
    // 後ろから前へ選択していても同じ。
    expect(press('LOOP: xxxx LD', 10, 5)).toEqual({ doc: 'LOOP:    LD', head: 8, empty: true });
  });

  it('タブ文字を含まない', () => {
    expect(press('A', 1).doc).not.toContain('\t');
  });
});
