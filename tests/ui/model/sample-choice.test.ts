import { describe, expect, it } from 'vitest';
import { SAMPLE_PROGRAMS } from '../../../src/roms/samples';
import { matchingSampleId, wouldLoseEdits } from '../../../src/ui/model/sample-choice';

const SAMPLES = [
  { id: 'a', source: '; A\n        NOP\n' },
  { id: 'b', source: '; B\n        HALT\n' },
];

describe('matchingSampleId', () => {
  it('手を加えていないサンプルなら、その id', () => {
    expect(matchingSampleId(SAMPLES, '; A\n        NOP\n')).toBe('a');
    expect(matchingSampleId(SAMPLES, '; B\n        HALT\n')).toBe('b');
  });

  it.each([
    ['1 文字足した', '; A\n        NOP\n '],
    ['末尾の改行を消した', '; A\n        NOP'],
    ['大文字と小文字が違う', '; a\n        NOP\n'],
    ['空', ''],
    ['別の内容', 'xyz'],
  ])('%s ものは、どのサンプルでもない', (_name, source) => {
    expect(matchingSampleId(SAMPLES, source)).toBeUndefined();
  });

  it('一覧が空なら undefined', () => {
    expect(matchingSampleId([], '; A\n        NOP\n')).toBeUndefined();
  });

  it('実際のサンプルは、それぞれ自分の id に一致する（内容の同じサンプルが無い）', () => {
    for (const sample of SAMPLE_PROGRAMS) {
      expect(matchingSampleId(SAMPLE_PROGRAMS, sample.source)).toBe(sample.id);
    }
  });
});

describe('wouldLoseEdits', () => {
  it('空のソースは、失われても困らない', () => {
    expect(wouldLoseEdits(SAMPLES, '')).toBe(false);
  });

  it('空白と改行だけのソースも、失われても困らない', () => {
    expect(wouldLoseEdits(SAMPLES, '  \n\n   \n')).toBe(false);
  });

  it('手を加えていないサンプルは、失われても困らない', () => {
    expect(wouldLoseEdits(SAMPLES, '; A\n        NOP\n')).toBe(false);
    expect(wouldLoseEdits(SAMPLES, '; B\n        HALT\n')).toBe(false);
  });

  it('手を加えたサンプルと、自分で書いた内容は、失われる', () => {
    expect(wouldLoseEdits(SAMPLES, '; A\n        NOP\n        NOP\n')).toBe(true);
    expect(wouldLoseEdits(SAMPLES, 'x')).toBe(true);
    expect(wouldLoseEdits([], '; A\n        NOP\n')).toBe(true);
  });
});
