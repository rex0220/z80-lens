// キー入力（ポート 0x20。Stage 3a。docs/architecture.md S3a-3 (a)）。

import { describe, expect, it } from 'vitest';
import {
  KEY_A,
  KEY_B,
  KEY_C,
  KEY_COUNT,
  KEY_D,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_UP,
  KeyInput,
  PORT_KEY_INPUT,
  PortIOBus,
} from '../../../src/core';
import type { DeviceChange } from '../../../src/core';

describe('KeyInput', () => {
  it('ビットの並びは、bit0〜3 が上・下・左・右、bit4〜7 が A・B・C・D', () => {
    expect([KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_A, KEY_B, KEY_C, KEY_D]).toEqual([
      0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80,
    ]);
    expect(KEY_COUNT).toBe(8);
  });

  it('既定のポートは 0x20 で、最初は何も押されていない', () => {
    const keys = new KeyInput();
    expect(keys.ports).toEqual([0x20]);
    expect(keys.ports).toEqual([PORT_KEY_INPUT]);
    expect(Object.isFrozen(keys.ports)).toBe(true);
    expect(keys.value).toBe(0x00);
    expect(keys.read()).toBe(0x00);
    expect(keys.getState()).toEqual({ value: 0x00 });
  });

  it('ポートを替えられる。範囲の外は断る', () => {
    expect(new KeyInput({ port: 0x40 }).ports).toEqual([0x40]);
    for (const port of [-1, 0x100, 1.5, Number.NaN]) {
      expect(() => new KeyInput({ port })).toThrow(RangeError);
    }
  });

  it('押している間だけ、そのビットが 1 になる', () => {
    const keys = new KeyInput();
    keys.setKey(0, true);
    keys.setKey(4, true);
    expect(keys.read()).toBe(KEY_UP | KEY_A);
    expect(keys.isPressed(0)).toBe(true);
    expect(keys.isPressed(1)).toBe(false);
    keys.setKey(0, false);
    expect(keys.read()).toBe(KEY_A);
    keys.setKey(7, true);
    expect(keys.read()).toBe(KEY_A | KEY_D);
    keys.setKey(7, false);
    keys.setKey(4, false);
    expect(keys.read()).toBe(0x00);
  });

  it('読んでも変わらない（押した出来事を溜めず、その時の状態を返す）', () => {
    const keys = new KeyInput();
    keys.setValue(0xA5);
    expect([keys.read(), keys.read(), keys.read()]).toEqual([0xA5, 0xA5, 0xA5]);
    expect(keys.value).toBe(0xA5);
  });

  it('まとめて置ける。8 ビットの整数でなければ断り、値は変わらない', () => {
    const keys = new KeyInput();
    keys.setValue(0xFF);
    expect(keys.value).toBe(0xFF);
    keys.setValue(0x00);
    expect(keys.value).toBe(0x00);
    keys.setValue(0x3C);
    for (const value of [-1, 0x100, 1.5, Number.NaN]) {
      expect(() => keys.setValue(value)).toThrow(RangeError);
    }
    expect(keys.value).toBe(0x3C);
  });

  it('キーの番号は 0〜7。ほかは断り、値は変わらない', () => {
    const keys = new KeyInput();
    keys.setValue(0x81);
    for (const bit of [-1, 8, 1.5, Number.NaN]) {
      expect(() => keys.setKey(bit, true)).toThrow(RangeError);
      expect(() => keys.setKey(bit, false)).toThrow(RangeError);
      expect(() => keys.isPressed(bit)).toThrow(RangeError);
    }
    expect(keys.value).toBe(0x81);
  });

  it('CPU からは読むだけ（書く口を持たないので、バスが書き込みを捨てる）', () => {
    const keys = new KeyInput();
    expect('write' in keys).toBe(false);
    const io = new PortIOBus();
    io.attach(keys.ports, keys);
    keys.setValue(0x12);
    io.write(0x20, 0xFF);
    expect(io.read(0x20)).toBe(0x12);
    expect(keys.value).toBe(0x12);
  });

  it('値が変わったときだけ、戻し方とやり直し方を届ける', () => {
    const keys = new KeyInput();
    const changes: DeviceChange[] = [];
    keys.changeListener = (change) => changes.push(change);

    keys.setKey(2, true); // 0x04
    keys.setKey(2, true); // 変わらない
    keys.setValue(0x04); // 変わらない
    keys.setKey(3, false); // 変わらない
    keys.setValue(0x14);
    keys.setKey(2, false); // 0x10
    expect(changes).toHaveLength(3);

    changes[2]?.undo();
    expect(keys.value).toBe(0x14);
    changes[1]?.undo();
    expect(keys.value).toBe(0x04);
    changes[0]?.undo();
    expect(keys.value).toBe(0x00);
    changes[0]?.redo();
    changes[1]?.redo();
    changes[2]?.redo();
    expect(keys.value).toBe(0x10);
    // 戻す・やり直すは、変化を届けない。
    expect(changes).toHaveLength(3);
  });

  it('届け先が無ければ、値だけが変わる', () => {
    const keys = new KeyInput();
    keys.setKey(5, true);
    expect(keys.value).toBe(KEY_B);
  });

  it('reset() はすべて離す（変化は届けない）', () => {
    const keys = new KeyInput();
    const changes: DeviceChange[] = [];
    keys.setValue(0xFF);
    keys.changeListener = (change) => changes.push(change);
    keys.reset();
    expect(keys.value).toBe(0x00);
    expect(changes).toHaveLength(0);
  });
});
