import { describe, expect, it } from 'vitest';
import { SAMPLE_PROGRAMS } from '../../../src/roms/samples';
import { loadSample, matchingSampleId, wouldLoseEdits } from '../../../src/ui/model/sample-choice';
import type { LoadOutcome } from '../../../src/ui/model/workbench';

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

describe('loadSample', () => {
  /** 呼ばれた順を記録する、偽の Workbench。 */
  function fakeWorkbench() {
    const calls: string[] = [];
    const outcome: LoadOutcome = { status: 'superseded' };
    const promise = Promise.resolve(outcome);
    return {
      calls,
      promise,
      workbench: {
        setSpeed: (id: string) => {
          calls.push(`setSpeed ${id}`);
        },
        loadPreset: (source: string) => {
          calls.push(`loadPreset ${source}`);
          return promise;
        },
      },
    };
  }

  it('勧める速度があれば、読み込む前にその速度にする。プリセットとして載せる（Watchpoint が消える）', () => {
    const fake = fakeWorkbench();
    const result = loadSample(fake.workbench, { id: 'b', source: 'HALT', recommendedSpeedId: '4mhz' });
    expect(fake.calls).toEqual(['setSpeed 4mhz', 'loadPreset HALT']);
    expect(result).toBe(fake.promise);
  });

  it('勧める速度が無ければ、速度は変えない', () => {
    const fake = fakeWorkbench();
    void loadSample(fake.workbench, { id: 'a', source: 'NOP' });
    expect(fake.calls).toEqual(['loadPreset NOP']);
  });
});
