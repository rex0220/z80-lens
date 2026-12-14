import { describe, expect, it } from 'vitest';
import { ByteQueue } from '../../../src/core/devices/byte-queue';

describe('ByteQueue: 構築', () => {
  it('空で始まる', () => {
    const queue = new ByteQueue(4);
    expect(queue.capacity).toBe(4);
    expect(queue.length).toBe(0);
    expect(queue.isEmpty).toBe(true);
    expect(queue.isFull).toBe(false);
    expect(queue.toArray()).toEqual([]);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '容量 %s は例外になる',
    (capacity) => {
      expect(() => new ByteQueue(capacity)).toThrow(RangeError);
    },
  );

  it('容量 1 でも動く', () => {
    const queue = new ByteQueue(1);
    expect(queue.push(0x11)).toBe(true);
    expect(queue.isFull).toBe(true);
    expect(queue.push(0x22)).toBe(false);
    expect(queue.shift()).toBe(0x11);
    expect(queue.push(0x33)).toBe(true);
    expect(queue.shift()).toBe(0x33);
  });
});

describe('ByteQueue: push と shift', () => {
  it('入れた順に取り出せる', () => {
    const queue = new ByteQueue(4);
    queue.push(0x01);
    queue.push(0x02);
    queue.push(0x03);

    expect(queue.length).toBe(3);
    expect(queue.shift()).toBe(0x01);
    expect(queue.shift()).toBe(0x02);
    expect(queue.shift()).toBe(0x03);
    expect(queue.isEmpty).toBe(true);
  });

  it('空のときの shift は undefined（0x00 とは区別できる）', () => {
    const queue = new ByteQueue(4);
    expect(queue.shift()).toBeUndefined();
    queue.push(0x00);
    expect(queue.shift()).toBe(0x00);
    expect(queue.shift()).toBeUndefined();
  });

  it('ちょうど満杯までは入り、次の 1 バイトは入らない（中身は変わらない）', () => {
    const queue = new ByteQueue(3);
    expect(queue.push(0x01)).toBe(true);
    expect(queue.push(0x02)).toBe(true);
    expect(queue.isFull).toBe(false);
    expect(queue.push(0x03)).toBe(true);
    expect(queue.isFull).toBe(true);

    expect(queue.push(0x04)).toBe(false);

    expect(queue.length).toBe(3);
    expect(queue.toArray()).toEqual([0x01, 0x02, 0x03]);
  });

  it('1 バイト取り出せば、また 1 バイト入る', () => {
    const queue = new ByteQueue(3);
    queue.push(0x01);
    queue.push(0x02);
    queue.push(0x03);

    expect(queue.shift()).toBe(0x01);
    expect(queue.push(0x04)).toBe(true);

    expect(queue.toArray()).toEqual([0x02, 0x03, 0x04]);
  });

  it('値は下位 8bit だけを保持する', () => {
    const queue = new ByteQueue(4);
    queue.push(0x1FF);
    queue.push(-1);
    queue.push(0x100);
    expect(queue.toArray()).toEqual([0xFF, 0xFF, 0x00]);
  });

  it('配列の端を何周しても、順序が保たれる', () => {
    const queue = new ByteQueue(5);
    const expected: number[] = [];
    let next = 0;
    // 3 つ入れて 2 つ出す、を繰り返す（容量 5 の端を何度もまたぐ）
    for (let round = 0; round < 200; round++) {
      for (let i = 0; i < 3; i++) {
        if (queue.push(next & 0xFF)) {
          expected.push(next & 0xFF);
        }
        next++;
      }
      for (let i = 0; i < 2; i++) {
        expect(queue.shift()).toBe(expected.shift());
      }
      expect(queue.toArray()).toEqual(expected);
      expect(queue.length).toBe(expected.length);
      expect(queue.length).toBeLessThanOrEqual(5);
    }
  });
});

describe('ByteQueue: pushOverwriting', () => {
  it('空きがあれば push と同じ', () => {
    const queue = new ByteQueue(3);
    expect(queue.pushOverwriting(0x01)).toBe(false);
    expect(queue.pushOverwriting(0x02)).toBe(false);
    expect(queue.toArray()).toEqual([0x01, 0x02]);
  });

  it('満杯なら最も古い 1 バイトを捨てて入れる', () => {
    const queue = new ByteQueue(3);
    queue.push(0x01);
    queue.push(0x02);
    queue.push(0x03);

    expect(queue.pushOverwriting(0x04)).toBe(true);
    expect(queue.toArray()).toEqual([0x02, 0x03, 0x04]);
    expect(queue.length).toBe(3);

    expect(queue.pushOverwriting(0x05)).toBe(true);
    expect(queue.toArray()).toEqual([0x03, 0x04, 0x05]);
  });

  it('容量の何倍も入れると、最後の「容量ぶん」だけが残る', () => {
    const queue = new ByteQueue(4);
    let overwritten = 0;
    for (let value = 0; value < 50; value++) {
      if (queue.pushOverwriting(value)) {
        overwritten++;
      }
    }
    expect(queue.toArray()).toEqual([46, 47, 48, 49]);
    expect(overwritten).toBe(46);
  });
});

describe('ByteQueue: drain / toArray / clear', () => {
  it('drain は古い順にすべて返し、空にする', () => {
    const queue = new ByteQueue(4);
    queue.push(0x01);
    queue.push(0x02);

    expect(queue.drain()).toEqual([0x01, 0x02]);
    expect(queue.isEmpty).toBe(true);
    expect(queue.drain()).toEqual([]);
  });

  it('端をまたいだ状態でも、drain は古い順に返す', () => {
    const queue = new ByteQueue(3);
    queue.push(0x01);
    queue.push(0x02);
    queue.push(0x03);
    queue.shift();
    queue.shift();
    queue.push(0x04);
    queue.push(0x05);

    expect(queue.drain()).toEqual([0x03, 0x04, 0x05]);
  });

  it('toArray は中身を変えず、返した配列を書き換えても影響しない', () => {
    const queue = new ByteQueue(4);
    queue.push(0x01);
    const copy = queue.toArray();
    copy[0] = 0xFF;
    copy.push(0x99);

    expect(queue.toArray()).toEqual([0x01]);
    expect(queue.length).toBe(1);
  });

  it('clear の後は空で、また容量いっぱいまで入る', () => {
    const queue = new ByteQueue(2);
    queue.push(0x01);
    queue.push(0x02);

    queue.clear();

    expect(queue.isEmpty).toBe(true);
    expect(queue.shift()).toBeUndefined();
    expect(queue.push(0x03)).toBe(true);
    expect(queue.push(0x04)).toBe(true);
    expect(queue.push(0x05)).toBe(false);
    expect(queue.toArray()).toEqual([0x03, 0x04]);
  });
});

describe('ByteQueue: unshift（先頭へ戻す）', () => {
  it('shift で取り出したバイトを戻すと、元の並びになる', () => {
    const queue = new ByteQueue(4);
    queue.push(0x01);
    queue.push(0x02);
    queue.push(0x03);

    const value = queue.shift();
    expect(queue.unshift(value ?? 0)).toBe(true);

    expect(queue.toArray()).toEqual([0x01, 0x02, 0x03]);
    expect(queue.length).toBe(3);
  });

  it('空の待ち行列に入れられる', () => {
    const queue = new ByteQueue(2);
    expect(queue.unshift(0x11)).toBe(true);
    expect(queue.toArray()).toEqual([0x11]);
    expect(queue.shift()).toBe(0x11);
    expect(queue.isEmpty).toBe(true);
  });

  it('続けて戻すと、後から戻したものが先頭になる', () => {
    const queue = new ByteQueue(4);
    queue.push(0x03);
    queue.unshift(0x02);
    queue.unshift(0x01);
    expect(queue.toArray()).toEqual([0x01, 0x02, 0x03]);
  });

  it('満杯なら入れずに false を返し、中身は変わらない', () => {
    const queue = new ByteQueue(2);
    queue.push(0x01);
    queue.push(0x02);
    expect(queue.unshift(0x99)).toBe(false);
    expect(queue.toArray()).toEqual([0x01, 0x02]);
    expect(queue.length).toBe(2);
  });

  it('ちょうど満杯になるまで入る', () => {
    const queue = new ByteQueue(2);
    expect(queue.unshift(0x02)).toBe(true);
    expect(queue.unshift(0x01)).toBe(true);
    expect(queue.isFull).toBe(true);
    expect(queue.unshift(0x00)).toBe(false);
  });

  it('値は下位 8bit だけを使う', () => {
    const queue = new ByteQueue(2);
    queue.unshift(0x1FF);
    expect(queue.toArray()).toEqual([0xFF]);
  });

  it('配列の先頭をまたいで戻せる（先頭が 0 番目にあるとき）', () => {
    const queue = new ByteQueue(3);
    queue.push(0x02);
    queue.push(0x03);
    // 先頭は配列の 0 番目。その手前は配列の末尾になる
    expect(queue.unshift(0x01)).toBe(true);
    expect(queue.toArray()).toEqual([0x01, 0x02, 0x03]);
    expect(queue.shift()).toBe(0x01);
    expect(queue.push(0x04)).toBe(true);
    expect(queue.toArray()).toEqual([0x02, 0x03, 0x04]);
  });

  it('容量 1 でも動く', () => {
    const queue = new ByteQueue(1);
    expect(queue.unshift(0x11)).toBe(true);
    expect(queue.unshift(0x22)).toBe(false);
    expect(queue.shift()).toBe(0x11);
    expect(queue.unshift(0x33)).toBe(true);
    expect(queue.toArray()).toEqual([0x33]);
  });
});

describe('ByteQueue: pop（末尾から除く）', () => {
  it('push したバイトを、新しい順に取り除く', () => {
    const queue = new ByteQueue(4);
    queue.push(0x01);
    queue.push(0x02);
    queue.push(0x03);

    expect(queue.pop()).toBe(0x03);
    expect(queue.toArray()).toEqual([0x01, 0x02]);
    expect(queue.pop()).toBe(0x02);
    expect(queue.pop()).toBe(0x01);
    expect(queue.isEmpty).toBe(true);
  });

  it('空なら undefined を返し、何も変わらない', () => {
    const queue = new ByteQueue(2);
    expect(queue.pop()).toBeUndefined();
    expect(queue.length).toBe(0);
    expect(queue.push(0x01)).toBe(true);
    expect(queue.toArray()).toEqual([0x01]);
  });

  it('取り除いた後、同じ場所にまた入る', () => {
    const queue = new ByteQueue(2);
    queue.push(0x01);
    queue.push(0x02);
    queue.pop();
    expect(queue.push(0x03)).toBe(true);
    expect(queue.toArray()).toEqual([0x01, 0x03]);
  });

  it('配列の端をまたいだ中身でも、末尾を取り除く', () => {
    const queue = new ByteQueue(3);
    queue.push(0x01);
    queue.push(0x02);
    queue.push(0x03);
    queue.shift();
    queue.shift();
    queue.push(0x04);
    queue.push(0x05);
    // 中身は [0x03, 0x04, 0x05] で、0x04 と 0x05 は配列の先頭側に回り込んでいる
    expect(queue.pop()).toBe(0x05);
    expect(queue.pop()).toBe(0x04);
    expect(queue.toArray()).toEqual([0x03]);
    expect(queue.pop()).toBe(0x03);
    expect(queue.pop()).toBeUndefined();
  });
});

describe('ByteQueue: 4 つの操作を混ぜても、普通の配列と同じ動きをする', () => {
  it('固定の種の疑似乱数で 20,000 回の操作を突き合わせる', () => {
    let seed = 0x12345678;
    const random = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (const capacity of [1, 2, 3, 7]) {
      const queue = new ByteQueue(capacity);
      const model: number[] = [];
      for (let step = 0; step < 5000; step++) {
        const value = Math.floor(random() * 256);
        switch (Math.floor(random() * 4)) {
          case 0:
            expect(queue.push(value)).toBe(model.length < capacity);
            if (model.length < capacity) {
              model.push(value);
            }
            break;
          case 1:
            expect(queue.unshift(value)).toBe(model.length < capacity);
            if (model.length < capacity) {
              model.unshift(value);
            }
            break;
          case 2:
            expect(queue.shift()).toBe(model.shift());
            break;
          default:
            expect(queue.pop()).toBe(model.pop());
        }
        expect(queue.length).toBe(model.length);
      }
      expect(queue.toArray()).toEqual(model);
    }
  });
});
