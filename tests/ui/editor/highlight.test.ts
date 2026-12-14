import { Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { tokenRanges } from '../../../src/ui/editor/highlight';

const SOURCE = ['; title', 'LED:    EQU  0x10', '        LD   A,1', '', '        HALT'].join('\n');
const doc = Text.of(SOURCE.split('\n'));

/** 字句を「種類: 文字列」の形にする（位置が文書の中の位置になっていることを、切り出して確かめる）。 */
function describeRanges(from: number, to: number): string[] {
  return tokenRanges(doc, from, to).map((range) => `${range.kind}:${doc.sliceString(range.from, range.to)}`);
}

describe('tokenRanges', () => {
  it('文書全体の字句を、文書の中の位置で返す', () => {
    expect(describeRanges(0, doc.length)).toEqual([
      'comment:; title',
      'label:LED:',
      'directive:EQU',
      'number:0x10',
      'mnemonic:LD',
      'number:1',
      'mnemonic:HALT',
    ]);
  });

  it('位置は昇順で、重ならない', () => {
    let previous = 0;
    for (const { from, to } of tokenRanges(doc, 0, doc.length)) {
      expect(from).toBeGreaterThanOrEqual(previous);
      expect(to).toBeGreaterThan(from);
      previous = to;
    }
  });

  it('範囲が行の途中でも、かかっている行をまるごと扱う', () => {
    const second = doc.line(2);
    expect(describeRanges(second.from + 3, second.from + 4)).toEqual([
      'label:LED:',
      'directive:EQU',
      'number:0x10',
    ]);
    expect(describeRanges(second.to, doc.line(3).from)).toEqual([
      'label:LED:',
      'directive:EQU',
      'number:0x10',
      'mnemonic:LD',
      'number:1',
    ]);
  });

  it('空の行だけの範囲は、字句が無い', () => {
    const empty = doc.line(4);
    expect(describeRanges(empty.from, empty.to)).toEqual([]);
  });

  it('文書の外にはみ出した範囲は、文書の中に収める', () => {
    expect(describeRanges(-10, 3)).toEqual(['comment:; title']);
    expect(describeRanges(doc.length, doc.length + 100)).toEqual(['mnemonic:HALT']);
    expect(describeRanges(-5, doc.length + 5)).toHaveLength(7);
  });

  it('空の文書でも止まらない', () => {
    expect(tokenRanges(Text.empty, 0, 0)).toEqual([]);
  });
});
