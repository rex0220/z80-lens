import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  EFFECT_FLASH_CLASS,
  EFFECT_RING_CLASS,
  EFFECT_SWAP_FROM_LEFT_CLASS,
  EFFECT_SWAP_FROM_RIGHT_CLASS,
  FLOW_DRAW_CLASS,
  FLOW_FADE_CLASS,
  effectClass,
  effectKey,
  pendingEffect,
} from '../../../src/ui/model/effects';

// 演出を出すための小さな道具（docs/architecture.md P3-8 (c)）。

describe('クラスの名前', () => {
  it('theme.css の名前と合わせる', () => {
    expect(EFFECT_FLASH_CLASS).toBe('effect-flash');
    expect(EFFECT_RING_CLASS).toBe('effect-ring');
    expect(EFFECT_SWAP_FROM_RIGHT_CLASS).toBe('effect-swap-from-right');
    expect(EFFECT_SWAP_FROM_LEFT_CLASS).toBe('effect-swap-from-left');
    expect(FLOW_DRAW_CLASS).toBe('flow-draw');
    expect(FLOW_FADE_CLASS).toBe('flow-fade');
  });

  it('theme.css に動きがあり、動きを減らす設定では、どれも止める', () => {
    const css = readFileSync(fileURLToPath(new URL('../../../src/ui/theme.css', import.meta.url)), 'utf8');
    const reduced = /@media \(prefers-reduced-motion: reduce\) \{([^}]*)\{\s*animation: none;/.exec(css)?.[1] ?? '';
    for (const name of [
      EFFECT_FLASH_CLASS,
      EFFECT_RING_CLASS,
      EFFECT_SWAP_FROM_RIGHT_CLASS,
      EFFECT_SWAP_FROM_LEFT_CLASS,
      FLOW_DRAW_CLASS,
      FLOW_FADE_CLASS,
    ]) {
      expect(css).toContain(`.${name} {`);
      expect(reduced).toContain(`.${name}`);
    }
  });
});

describe('effectKey', () => {
  it('対象の要素は、番号が変わるたびに key が変わる', () => {
    expect(effectKey('A', 1, true)).toBe('A@1');
    expect(effectKey('A', 2, true)).toBe('A@2');
    expect(effectKey('A', 1, true)).not.toBe(effectKey('A', 2, true));
  });

  it('対象でない要素は、番号があっても元の key のまま', () => {
    expect(effectKey('A', 1, false)).toBe('A');
    expect(effectKey('A', 2, false)).toBe('A');
  });

  it('番号が無ければ（連続実行中など）、対象でも元の key のまま', () => {
    expect(effectKey('A', undefined, true)).toBe('A');
    expect(effectKey('A', undefined, false)).toBe('A');
  });

  it('番号 0 も番号として扱う', () => {
    expect(effectKey('A', 0, true)).toBe('A@0');
  });

  it('違う要素の key は、同じ番号でも重ならない', () => {
    expect(effectKey('A', 3, true)).not.toBe(effectKey('B', 3, true));
  });
});

describe('effectClass', () => {
  it('対象の要素で、番号があるときだけクラスを返す', () => {
    expect(effectClass('effect-flash', 1, true)).toBe('effect-flash');
    expect(effectClass('effect-flash', 0, true)).toBe('effect-flash');
    expect(effectClass('effect-flash', 1, false)).toBe('');
    expect(effectClass('effect-flash', undefined, true)).toBe('');
    expect(effectClass('effect-flash', undefined, false)).toBe('');
  });
});

describe('pendingEffect', () => {
  it('動きが終わった番号と同じなら、演出なしにする', () => {
    expect(pendingEffect(3, 3)).toBeUndefined();
  });

  it('終わった番号と違えば、そのまま返す（次の演出は出す）', () => {
    expect(pendingEffect(4, 3)).toBe(4);
    expect(pendingEffect(3, 4)).toBe(3);
    expect(pendingEffect(0, undefined)).toBe(0);
    expect(pendingEffect(1, undefined)).toBe(1);
  });

  it('演出が無ければ、終わった番号によらず undefined', () => {
    expect(pendingEffect(undefined, undefined)).toBeUndefined();
    expect(pendingEffect(undefined, 3)).toBeUndefined();
  });
});
