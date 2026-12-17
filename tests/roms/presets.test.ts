import { describe, expect, it } from 'vitest';
import { TINY_BASIC } from '../../src/roms/basic';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import { SAMPLE_PROGRAMS } from '../../src/roms/samples';

// 画面の「サンプル」の選択に並べる一覧（docs/architecture.md P4-8 (c)）。
// 勧める速度が、画面の速度の選択肢にあることは tests/ui/panels/code-panels.test.tsx で確かめる。

describe('プリセットの一覧', () => {
  it('サンプルを決めた順に並べ、最後に BASIC を置く。一覧は変えられない', () => {
    expect(PRESET_PROGRAMS).toEqual([...SAMPLE_PROGRAMS, TINY_BASIC]);
    expect(PRESET_PROGRAMS.at(-1)?.id).toBe('tiny-basic');
    expect(Object.isFrozen(PRESET_PROGRAMS)).toBe(true);
  });

  it('id と表示名は重ならない（表示名は言語ごとに）。id は英小文字・数字・ハイフンだけ', () => {
    expect(new Set(PRESET_PROGRAMS.map(({ id }) => id)).size).toBe(PRESET_PROGRAMS.length);
    for (const lang of ['en', 'ja'] as const) {
      expect(new Set(PRESET_PROGRAMS.map(({ title }) => title[lang])).size).toBe(PRESET_PROGRAMS.length);
    }
    for (const { id } of PRESET_PROGRAMS) {
      expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it('速度を勧めるのは、ゲーム（4 MHz）と BASIC だけ（ほかのサンプルは、選んでも速度を変えない）', () => {
    const recommending = PRESET_PROGRAMS.filter(({ recommendedSpeedId }) => recommendedSpeedId !== undefined);
    expect(recommending.map(({ id, recommendedSpeedId }) => [id, recommendedSpeedId])).toEqual([
      ['star-catch', '4mhz'],
      ['tiny-basic', '4mhz'],
    ]);
  });

  it('画面を使う印が付いているのは、ゲームだけ（選ぶと、画面とキーのパネルが開く）', () => {
    expect(PRESET_PROGRAMS.filter(({ usesScreen }) => usesScreen === true).map(({ id }) => id)).toEqual(['star-catch']);
    // 印の無いものは、項目そのものを持たない（false とは書かない）。
    expect(PRESET_PROGRAMS.filter((preset) => 'usesScreen' in preset)).toHaveLength(1);
  });
});
