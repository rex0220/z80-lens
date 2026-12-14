import { describe, expect, it } from 'vitest';
import { MappedMemory } from '../../../src/core';
import type { MemoryBus, MemoryRegion } from '../../../src/core';

/** 要件の例と同じ構成: ROM 0x0000–0x3FFF、RAM 0x4000–0xFFFF。 */
function createRomRamMemory(): MappedMemory {
  return new MappedMemory([
    { start: 0x0000, size: 0x4000, kind: 'rom', name: 'ROM' },
    { start: 0x4000, size: 0xC000, kind: 'ram', name: 'RAM' },
  ]);
}

/** メモリ全体（64KB）の写しを取る。「何も変わっていない」ことの確認用。 */
function snapshot(memory: MappedMemory): number[] {
  return Array.from({ length: 0x10000 }, (_, address) => memory.peek(address));
}

describe('MappedMemory: RAM', () => {
  it('初期内容は 0x00', () => {
    const memory = createRomRamMemory();
    expect(memory.read(0x4000)).toBe(0x00);
    expect(memory.read(0x8000)).toBe(0x00);
    expect(memory.read(0xFFFF)).toBe(0x00);
  });

  it('書いた値を読み出せ、write は written を返す', () => {
    const memory = createRomRamMemory();
    expect(memory.write(0x4000, 0x12)).toBe('written');
    expect(memory.write(0xFFFF, 0xAB)).toBe('written');
    expect(memory.read(0x4000)).toBe(0x12);
    expect(memory.read(0xFFFF)).toBe(0xAB);
  });

  it('1 バイトの書き込みは隣のバイトを変えない', () => {
    const memory = createRomRamMemory();
    memory.write(0x8000, 0xFF);
    expect(memory.read(0x7FFF)).toBe(0x00);
    expect(memory.read(0x8001)).toBe(0x00);
  });
});

describe('MappedMemory: ROM の書き込み保護', () => {
  it('初期内容は 0x00', () => {
    const memory = createRomRamMemory();
    expect(memory.read(0x0000)).toBe(0x00);
    expect(memory.read(0x3FFF)).toBe(0x00);
  });

  it('write は rom-protected を返し、内容を変えない', () => {
    const memory = createRomRamMemory();
    memory.load(0x0100, [0x3E, 0x42]);
    const before = snapshot(memory);

    expect(memory.write(0x0100, 0x00)).toBe('rom-protected');
    expect(memory.write(0x0000, 0xFF)).toBe('rom-protected');
    expect(memory.write(0x3FFF, 0xFF)).toBe('rom-protected');

    expect(snapshot(memory)).toEqual(before);
    expect(memory.read(0x0100)).toBe(0x3E);
  });

  it('ROM と RAM の境界（0x3FFF と 0x4000）で扱いが切り替わる', () => {
    const memory = createRomRamMemory();
    expect(memory.write(0x3FFF, 0x55)).toBe('rom-protected');
    expect(memory.write(0x4000, 0x55)).toBe('written');
    expect(memory.read(0x3FFF)).toBe(0x00);
    expect(memory.read(0x4000)).toBe(0x55);
  });
});

describe('MappedMemory: 未割り当て領域', () => {
  // 0x0000–0x0FFF: ROM、0x1000–0x7FFF: 未割り当て、0x8000–0x8FFF: RAM、0x9000–0xFFFF: 未割り当て
  function createSparseMemory(): MappedMemory {
    return new MappedMemory([
      { start: 0x0000, size: 0x1000, kind: 'rom' },
      { start: 0x8000, size: 0x1000, kind: 'ram' },
    ]);
  }

  it('read と peek は 0xFF を返す', () => {
    const memory = createSparseMemory();
    for (const address of [0x1000, 0x4000, 0x7FFF, 0x9000, 0xFFFF]) {
      expect(memory.read(address)).toBe(0xFF);
      expect(memory.peek(address)).toBe(0xFF);
    }
  });

  it('write は unmapped を返し、内容を変えない', () => {
    const memory = createSparseMemory();
    const before = snapshot(memory);
    expect(memory.write(0x1000, 0x12)).toBe('unmapped');
    expect(memory.write(0x7FFF, 0x00)).toBe('unmapped');
    expect(memory.write(0xFFFF, 0x34)).toBe('unmapped');
    expect(snapshot(memory)).toEqual(before);
    expect(memory.read(0x1000)).toBe(0xFF);
    expect(memory.read(0x7FFF)).toBe(0xFF);
  });

  it('割り当て済み領域との境界で扱いが切り替わる', () => {
    const memory = createSparseMemory();
    expect(memory.read(0x0FFF)).toBe(0x00); // ROM の末尾
    expect(memory.read(0x1000)).toBe(0xFF); // 未割り当ての先頭
    expect(memory.read(0x7FFF)).toBe(0xFF); // 未割り当ての末尾
    expect(memory.write(0x8000, 0x01)).toBe('written'); // RAM の先頭
    expect(memory.write(0x8FFF, 0x02)).toBe('written'); // RAM の末尾
    expect(memory.write(0x9000, 0x03)).toBe('unmapped');
  });

  it('領域を 1 つも渡さなければ全域が未割り当てになる', () => {
    const memory = new MappedMemory([]);
    expect(memory.read(0x0000)).toBe(0xFF);
    expect(memory.write(0x0000, 0x00)).toBe('unmapped');
    expect(memory.regions()).toEqual([]);
  });
});

describe('MappedMemory: peek', () => {
  it('read と同じ値を返す', () => {
    const memory = createRomRamMemory();
    memory.load(0x0000, [0xC3, 0x00, 0x40]);
    memory.write(0x4000, 0x76);
    for (const address of [0x0000, 0x0001, 0x0002, 0x0003, 0x4000, 0x4001]) {
      expect(memory.peek(address)).toBe(memory.read(address));
    }
    expect(memory.peek(0x0000)).toBe(0xC3);
    expect(memory.peek(0x4000)).toBe(0x76);
  });
});

describe('MappedMemory: アドレスと値のマスク', () => {
  it('アドレスは下位 16bit だけを使う', () => {
    const memory = createRomRamMemory();
    expect(memory.write(0x1_4000, 0x11)).toBe('written');
    expect(memory.read(0x4000)).toBe(0x11);
    expect(memory.read(0x1_4000)).toBe(0x11);
    expect(memory.peek(0x2_4000)).toBe(0x11);

    // 0x10000 は 0x0000（ROM）に折り返す
    expect(memory.write(0x1_0000, 0x22)).toBe('rom-protected');
  });

  it('負のアドレスは 2 の補数として折り返す（-1 は 0xFFFF）', () => {
    const memory = createRomRamMemory();
    expect(memory.write(-1, 0x33)).toBe('written');
    expect(memory.read(0xFFFF)).toBe(0x33);
    expect(memory.read(-1)).toBe(0x33);
  });

  it('値は下位 8bit だけを書く', () => {
    const memory = createRomRamMemory();
    memory.write(0x4000, 0x1FF);
    memory.write(0x4001, 0x100);
    memory.write(0x4002, -1);
    memory.write(0x4003, -128);
    expect(memory.read(0x4000)).toBe(0xFF);
    expect(memory.read(0x4001)).toBe(0x00);
    expect(memory.read(0x4002)).toBe(0xFF);
    expect(memory.read(0x4003)).toBe(0x80);
  });
});

describe('MappedMemory: load', () => {
  it('ROM に配置できる', () => {
    const memory = createRomRamMemory();
    memory.load(0x0000, [0x3E, 0x01, 0x76]);
    expect(memory.read(0x0000)).toBe(0x3E);
    expect(memory.read(0x0001)).toBe(0x01);
    expect(memory.read(0x0002)).toBe(0x76);
    expect(memory.read(0x0003)).toBe(0x00);
  });

  it('RAM に配置でき、ROM と RAM の境界をまたげる', () => {
    const memory = createRomRamMemory();
    memory.load(0x3FFE, [0x01, 0x02, 0x03, 0x04]);
    expect(memory.read(0x3FFE)).toBe(0x01);
    expect(memory.read(0x3FFF)).toBe(0x02);
    expect(memory.read(0x4000)).toBe(0x03);
    expect(memory.read(0x4001)).toBe(0x04);
  });

  it('Uint8Array を受け取れる', () => {
    const memory = createRomRamMemory();
    memory.load(0x0010, new Uint8Array([0xDE, 0xAD]));
    expect(memory.read(0x0010)).toBe(0xDE);
    expect(memory.read(0x0011)).toBe(0xAD);
  });

  it('メモリの末尾（0xFFFF）ちょうどまで配置できる', () => {
    const memory = createRomRamMemory();
    memory.load(0xFFFE, [0xAA, 0xBB]);
    expect(memory.read(0xFFFE)).toBe(0xAA);
    expect(memory.read(0xFFFF)).toBe(0xBB);
  });

  it('空のデータは何もしない', () => {
    const memory = createRomRamMemory();
    const before = snapshot(memory);
    memory.load(0x0000, []);
    memory.load(0xFFFF, []);
    expect(snapshot(memory)).toEqual(before);
  });

  it('0xFFFF を越える配置は例外になり、何も書かれない', () => {
    const memory = createRomRamMemory();
    const before = snapshot(memory);
    expect(() => memory.load(0xFFFE, [0x01, 0x02, 0x03])).toThrow(RangeError);
    expect(snapshot(memory)).toEqual(before);
  });

  it('範囲外・非整数のアドレスは例外になる', () => {
    const memory = createRomRamMemory();
    expect(() => memory.load(-1, [0x00])).toThrow(RangeError);
    expect(() => memory.load(0x10000, [0x00])).toThrow(RangeError);
    expect(() => memory.load(0x10000, [])).toThrow(RangeError);
    expect(() => memory.load(1.5, [0x00])).toThrow(RangeError);
    expect(() => memory.load(Number.NaN, [0x00])).toThrow(RangeError);
  });

  it('0x00–0xFF の整数でない値は例外になり、何も書かれない', () => {
    const memory = createRomRamMemory();
    const before = snapshot(memory);
    expect(() => memory.load(0x4000, [0x01, 0x100])).toThrow(RangeError);
    expect(() => memory.load(0x4000, [0x01, -1])).toThrow(RangeError);
    expect(() => memory.load(0x4000, [0x01, 1.5])).toThrow(RangeError);
    expect(() => memory.load(0x4000, [0x01, Number.NaN])).toThrow(RangeError);
    // 穴のある配列（要素が undefined）
    expect(() => memory.load(0x4000, new Array<number>(2))).toThrow(RangeError);
    expect(snapshot(memory)).toEqual(before);
  });

  it('未割り当て領域にかかる配置は例外になり、何も書かれない', () => {
    const memory = new MappedMemory([{ start: 0x8000, size: 0x0004, kind: 'ram' }]);
    const before = snapshot(memory);
    expect(() => memory.load(0x7FFF, [0x01, 0x02])).toThrow(RangeError); // 手前にはみ出す
    expect(() => memory.load(0x8002, [0x01, 0x02, 0x03])).toThrow(RangeError); // 後ろにはみ出す
    expect(() => memory.load(0x0000, [0x01])).toThrow(RangeError); // 全体が未割り当て
    expect(snapshot(memory)).toEqual(before);

    memory.load(0x8000, [0x01, 0x02, 0x03, 0x04]); // ちょうど収まる
    expect(memory.read(0x8003)).toBe(0x04);
  });

  it.each([-1, 0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    '長さが %s のデータは例外になり、何も書かれない',
    (length) => {
      const memory = createRomRamMemory();
      memory.load(0x3FFF, [0xA5, 0x5A]);
      const before = snapshot(memory);
      const data: ArrayLike<number> = { length, 0: 0x11, 1: 0x22 };

      expect(() => memory.load(0x3FFF, data)).toThrow(
        new RangeError(`Load data length must be a non-negative integer: ${length}`),
      );

      expect(snapshot(memory)).toEqual(before);
    },
  );

  it('長さと各要素を 1 度だけ読み、検査した値をそのまま置く', () => {
    const memory = createRomRamMemory();
    const reads = { length: 0, first: 0, second: 0 };
    // 2 度目に読むと、長さは伸び、値は範囲外になる（検査の後で読み直すと、壊れた値が置かれる）。
    const data: ArrayLike<number> = {
      get length() {
        return ++reads.length === 1 ? 2 : 3;
      },
      get 0() {
        return ++reads.first === 1 ? 0x12 : 0x100;
      },
      get 1() {
        return ++reads.second === 1 ? 0x34 : -1;
      },
      2: 0x56,
    };

    memory.load(0x3FFF, data);

    expect(reads).toEqual({ length: 1, first: 1, second: 1 });
    expect([memory.peek(0x3FFF), memory.peek(0x4000), memory.peek(0x4001)]).toEqual([
      0x12, 0x34, 0x00,
    ]);
  });

  it('要素を読む途中で例外が出たら、それより前の要素も書かれない', () => {
    const memory = createRomRamMemory();
    memory.load(0x3FFF, [0xA5, 0x5A]);
    const before = snapshot(memory);
    const data: ArrayLike<number> = {
      length: 2,
      0: 0x12,
      get 1(): number {
        throw new Error('input unavailable');
      },
    };

    expect(() => memory.load(0x3FFF, data)).toThrow('input unavailable');

    expect(snapshot(memory)).toEqual(before);
  });

  it('配置した後で元のデータを書き換えても、メモリは変わらない', () => {
    const memory = createRomRamMemory();
    const data = Uint8Array.of(0x01, 0x02);
    memory.load(0x4000, data);
    data[0] = 0xFF;
    expect(memory.peek(0x4000)).toBe(0x01);
  });
});

describe('MappedMemory: メモリマップの構成', () => {
  it('1 バイト単位の境界を置ける', () => {
    const memory = new MappedMemory([
      { start: 0x1001, size: 3, kind: 'ram' },
      { start: 0x1004, size: 1, kind: 'rom' },
    ]);
    expect(memory.write(0x1000, 0x01)).toBe('unmapped');
    expect(memory.write(0x1001, 0x01)).toBe('written');
    expect(memory.write(0x1003, 0x01)).toBe('written');
    expect(memory.write(0x1004, 0x01)).toBe('rom-protected');
    expect(memory.write(0x1005, 0x01)).toBe('unmapped');
  });

  it('64KB 全体を 1 領域にできる', () => {
    const memory = new MappedMemory([{ start: 0x0000, size: 0x10000, kind: 'ram' }]);
    expect(memory.write(0x0000, 0x01)).toBe('written');
    expect(memory.write(0xFFFF, 0x02)).toBe('written');
    expect(memory.read(0x0000)).toBe(0x01);
    expect(memory.read(0xFFFF)).toBe(0x02);
  });

  it('ROM と RAM を複数ずつ、順不同で渡せる', () => {
    const memory = new MappedMemory([
      { start: 0xC000, size: 0x4000, kind: 'rom' },
      { start: 0x4000, size: 0x4000, kind: 'ram' },
      { start: 0x0000, size: 0x4000, kind: 'rom' },
      { start: 0x8000, size: 0x4000, kind: 'ram' },
    ]);
    expect(memory.write(0x0000, 0x01)).toBe('rom-protected');
    expect(memory.write(0x4000, 0x01)).toBe('written');
    expect(memory.write(0x8000, 0x01)).toBe('written');
    expect(memory.write(0xC000, 0x01)).toBe('rom-protected');
  });

  it('隣り合う領域は重なりとみなさない', () => {
    expect(
      () =>
        new MappedMemory([
          { start: 0x0000, size: 0x4000, kind: 'rom' },
          { start: 0x4000, size: 0x4000, kind: 'ram' },
        ]),
    ).not.toThrow();
  });

  it('領域が重なると例外になる', () => {
    // 1 バイトだけ重なる
    expect(
      () =>
        new MappedMemory([
          { start: 0x0000, size: 0x4001, kind: 'rom' },
          { start: 0x4000, size: 0x4000, kind: 'ram' },
        ]),
    ).toThrow(RangeError);
    // 同じ範囲
    expect(
      () =>
        new MappedMemory([
          { start: 0x4000, size: 0x1000, kind: 'ram' },
          { start: 0x4000, size: 0x1000, kind: 'ram' },
        ]),
    ).toThrow(RangeError);
    // 一方が他方を含む（順不同で渡しても検出する）
    expect(
      () =>
        new MappedMemory([
          { start: 0x5000, size: 0x0100, kind: 'rom' },
          { start: 0x4000, size: 0x4000, kind: 'ram' },
        ]),
    ).toThrow(RangeError);
  });

  it('範囲を出る領域は例外になる', () => {
    expect(() => new MappedMemory([{ start: -1, size: 0x10, kind: 'ram' }])).toThrow(RangeError);
    expect(() => new MappedMemory([{ start: 0x10000, size: 1, kind: 'ram' }])).toThrow(RangeError);
    expect(() => new MappedMemory([{ start: 0xFFFF, size: 2, kind: 'ram' }])).toThrow(RangeError);
    expect(() => new MappedMemory([{ start: 0x0000, size: 0x10001, kind: 'ram' }])).toThrow(
      RangeError,
    );
    // 末尾ちょうどは範囲内
    expect(() => new MappedMemory([{ start: 0xFFFF, size: 1, kind: 'ram' }])).not.toThrow();
  });

  it('サイズが 1 未満・非整数の領域は例外になる', () => {
    expect(() => new MappedMemory([{ start: 0x0000, size: 0, kind: 'ram' }])).toThrow(RangeError);
    expect(() => new MappedMemory([{ start: 0x0000, size: -1, kind: 'ram' }])).toThrow(RangeError);
    expect(() => new MappedMemory([{ start: 0x0000, size: 1.5, kind: 'ram' }])).toThrow(RangeError);
    expect(() => new MappedMemory([{ start: 0.5, size: 1, kind: 'ram' }])).toThrow(RangeError);
    expect(() => new MappedMemory([{ start: Number.NaN, size: 1, kind: 'ram' }])).toThrow(
      RangeError,
    );
  });

  it('rom / ram 以外の種別は例外になる', () => {
    expect(() => new MappedMemory([{ start: 0, size: 1, kind: 'io' as never }])).toThrow(TypeError);
  });
});

describe('MappedMemory: regions', () => {
  it('先頭アドレスの昇順で、名前つきで返す', () => {
    const memory = new MappedMemory([
      { start: 0x4000, size: 0xC000, kind: 'ram', name: 'Work RAM' },
      { start: 0x0000, size: 0x4000, kind: 'rom', name: 'BASIC ROM' },
    ]);
    expect(memory.regions()).toEqual([
      { start: 0x0000, size: 0x4000, kind: 'rom', name: 'BASIC ROM' },
      { start: 0x4000, size: 0xC000, kind: 'ram', name: 'Work RAM' },
    ]);
  });

  it('名前を省いた領域は name を持たない', () => {
    const memory = new MappedMemory([{ start: 0x0000, size: 0x10, kind: 'ram' }]);
    expect(memory.regions()).toEqual([{ start: 0x0000, size: 0x10, kind: 'ram' }]);
    expect('name' in memory.regions()[0]!).toBe(false);
  });

  it('構築後に元の配列やオブジェクトを書き換えても影響しない', () => {
    const region = { start: 0x0000, size: 0x4000, kind: 'rom' as const };
    const input: MemoryRegion[] = [region];
    const memory = new MappedMemory(input);

    input.push({ start: 0x4000, size: 0x4000, kind: 'ram' });
    (region as { kind: string }).kind = 'ram';

    expect(memory.regions()).toEqual([{ start: 0x0000, size: 0x4000, kind: 'rom' }]);
    expect(memory.write(0x0000, 0x01)).toBe('rom-protected');
    expect(memory.write(0x4000, 0x01)).toBe('unmapped');
  });

  it('返した配列と要素は変更できない', () => {
    const memory = createRomRamMemory();
    const regions = memory.regions();
    expect(Object.isFrozen(regions)).toBe(true);
    expect(Object.isFrozen(regions[0])).toBe(true);
  });
});

describe('MappedMemory: MemoryBus として使う', () => {
  it('MemoryBus 型の変数から read / write / peek を呼べる', () => {
    const bus: MemoryBus = createRomRamMemory();
    expect(bus.write(0x4000, 0x99)).toBe('written');
    expect(bus.read(0x4000)).toBe(0x99);
    expect(bus.peek(0x4000)).toBe(0x99);
    expect(bus.write(0x0000, 0x99)).toBe('rom-protected');
  });
});

describe('MappedMemory: clear', () => {
  it('RAM と ROM の内容を 0x00 に戻す', () => {
    const memory = new MappedMemory([
      { start: 0x0000, size: 0x4000, kind: 'rom' },
      { start: 0x4000, size: 0xC000, kind: 'ram' },
    ]);
    memory.load(0x0000, [0x11, 0x22]);
    memory.load(0x3FFF, [0x33, 0x44]);
    memory.write(0xFFFF, 0x55);

    memory.clear();

    for (const address of [0x0000, 0x0001, 0x3FFF, 0x4000, 0xFFFF]) {
      expect(memory.peek(address)).toBe(0x00);
    }
  });

  it('未割り当ての領域は 0xFF のまま', () => {
    const memory = new MappedMemory([
      { start: 0x1000, size: 0x1000, kind: 'rom' },
      { start: 0x8000, size: 0x1000, kind: 'ram' },
    ]);
    memory.load(0x1000, [0xAA]);
    memory.write(0x8FFF, 0xBB);

    memory.clear();

    expect(memory.peek(0x0FFF)).toBe(0xFF);
    expect(memory.peek(0x1000)).toBe(0x00);
    expect(memory.peek(0x1FFF)).toBe(0x00);
    expect(memory.peek(0x2000)).toBe(0xFF);
    expect(memory.peek(0x7FFF)).toBe(0xFF);
    expect(memory.peek(0x8FFF)).toBe(0x00);
    expect(memory.peek(0x9000)).toBe(0xFF);
    expect(memory.peek(0xFFFF)).toBe(0xFF);
  });

  it('メモリマップと書き込み保護は変わらない', () => {
    const regions = [
      { start: 0x0000, size: 0x4000, kind: 'rom' as const },
      { start: 0x4000, size: 0xC000, kind: 'ram' as const },
    ];
    const memory = new MappedMemory(regions);

    memory.clear();

    expect(memory.regions()).toEqual(regions);
    expect(memory.write(0x0000, 0x12)).toBe('rom-protected');
    expect(memory.write(0x4000, 0x12)).toBe('written');
    memory.load(0x0000, [0x34]);
    expect(memory.peek(0x0000)).toBe(0x34);
  });

  it('全体を埋めた後でも、構築直後と同じ内容に戻る', () => {
    const regions = [
      { start: 0x0000, size: 0x2000, kind: 'rom' as const },
      { start: 0x6000, size: 0x2000, kind: 'ram' as const },
    ];
    const memory = new MappedMemory(regions);
    memory.load(0x0000, new Uint8Array(0x2000).fill(0xEE));
    memory.load(0x6000, new Uint8Array(0x2000).fill(0xEE));

    memory.clear();

    const fresh = new MappedMemory(regions);
    for (let address = 0; address <= 0xFFFF; address++) {
      if (memory.peek(address) !== fresh.peek(address)) {
        throw new Error(`differs at ${address}`);
      }
    }
  });
});
