import { describe, expect, it } from 'vitest';
import {
  HeldKeys,
  buttonSource,
  buttonSourcePrefix,
  isKeyboardSource,
  keyboardSource,
  pointerSource,
} from '../../../src/ui/model/held-keys';

// 押しているキーの入力元の覚え（docs/architecture.md S3a-4 (c)）。

describe('入力元の名前', () => {
  it('種類と中身が違えば、名前が違う', () => {
    const names = [
      keyboardSource('KeyZ'),
      keyboardSource('KeyX'),
      keyboardSource('Space'),
      pointerSource(1),
      pointerSource(2),
      buttonSource(4, 'Space'),
      buttonSource(4, 'Enter'),
      buttonSource(5, 'Space'),
    ];
    expect(new Set(names).size).toBe(names.length);
  });

  it('ボタンの上のキーは、そのボタンの始まりの名前で見分けられる', () => {
    expect(buttonSource(4, 'Space').startsWith(buttonSourcePrefix(4))).toBe(true);
    expect(buttonSource(4, 'Enter').startsWith(buttonSourcePrefix(4))).toBe(true);
    expect(buttonSource(5, 'Space').startsWith(buttonSourcePrefix(4))).toBe(false);
    // 1 と 10 のように、番号の始まりが同じでも混ざらない。
    expect(buttonSource(10, 'Space').startsWith(buttonSourcePrefix(1))).toBe(false);
  });

  it('キーボードから来た入力元は、キーボードのキーとボタンの上のキー。ポインターは違う', () => {
    expect(isKeyboardSource(keyboardSource('ArrowLeft'))).toBe(true);
    expect(isKeyboardSource(buttonSource(0, 'Enter'))).toBe(true);
    expect(isKeyboardSource(pointerSource(7))).toBe(false);
  });
});

describe('HeldKeys', () => {
  it('押した入力元を覚え、離すと、押していたキーを返す', () => {
    const held = new HeldKeys();
    expect(held.isHeld(4)).toBe(false);
    expect(held.has('a')).toBe(false);
    expect(held.press('a', 4)).toBeUndefined();
    expect(held.has('a')).toBe(true);
    expect(held.isHeld(4)).toBe(true);
    expect(held.isHeld(5)).toBe(false);
    expect(held.release('a')).toBe(4);
    expect(held.has('a')).toBe(false);
    expect(held.isHeld(4)).toBe(false);
  });

  it('覚えの無い入力元を離しても、何も変わらない', () => {
    const held = new HeldKeys();
    held.press('a', 4);
    expect(held.release('b')).toBeUndefined();
    expect(held.isHeld(4)).toBe(true);
    // 2 度離しても、2 度目は何もしない。
    expect(held.release('a')).toBe(4);
    expect(held.release('a')).toBeUndefined();
  });

  it('同じキーを 2 つの入力元が押していれば、片方を離しても押されたまま', () => {
    const held = new HeldKeys();
    held.press('a', 4);
    held.press('b', 4);
    expect(held.release('a')).toBe(4);
    expect(held.isHeld(4)).toBe(true);
    expect(held.release('b')).toBe(4);
    expect(held.isHeld(4)).toBe(false);
  });

  it('同じ入力元が別のキーを押すと、置き換えて、前のキーを返す。同じキーなら何も返さない', () => {
    const held = new HeldKeys();
    held.press('a', 0);
    expect(held.press('a', 0)).toBeUndefined();
    expect(held.press('a', 1)).toBe(0);
    expect(held.isHeld(0)).toBe(false);
    expect(held.isHeld(1)).toBe(true);
    expect(held.release('a')).toBe(1);
  });

  it('押しているキーを名指しして離す。その入力元が別のキーを押していれば、何もしない', () => {
    const held = new HeldKeys();
    held.press('a', 0);
    held.press('a', 1);
    // 前のキー（0）の「離した」が遅れて届いても、今のキー（1）は離れない。
    expect(held.releaseIfHolding('a', 0)).toBeUndefined();
    expect(held.has('a')).toBe(true);
    expect(held.isHeld(1)).toBe(true);
    // 覚えの無い入力元も、何もしない。
    expect(held.releaseIfHolding('b', 1)).toBeUndefined();
    expect(held.isHeld(1)).toBe(true);
    expect(held.releaseIfHolding('a', 1)).toBe(1);
    expect(held.has('a')).toBe(false);
    expect(held.isHeld(1)).toBe(false);
    expect(held.releaseIfHolding('a', 1)).toBeUndefined();
  });

  it('当たる入力元だけをまとめて離し、押していたキーを重なりなく返す', () => {
    const held = new HeldKeys();
    held.press('key:1', 0);
    held.press('key:2', 0);
    held.press('key:3', 7);
    held.press('pointer:1', 0);
    held.press('pointer:2', 3);
    expect([...held.releaseWhere((source) => source.startsWith('key:'))].sort()).toEqual([0, 7]);
    expect(held.has('key:1')).toBe(false);
    expect(held.has('pointer:1')).toBe(true);
    expect(held.isHeld(0)).toBe(true);
    expect(held.isHeld(7)).toBe(false);
    expect(held.isHeld(3)).toBe(true);
    expect(held.releaseWhere(() => false)).toEqual([]);
  });

  it('すべて離す', () => {
    const held = new HeldKeys();
    held.press('a', 1);
    held.press('b', 2);
    held.clear();
    expect(held.has('a')).toBe(false);
    expect(held.isHeld(1)).toBe(false);
    expect(held.isHeld(2)).toBe(false);
  });
});
