import { describe, expect, it } from 'vitest';
import {
  Board,
  STANDARD_MEMORY_MAP,
  UART_STATUS_RX_READY,
  UART_STATUS_TX_READY,
  createResetState,
} from '../../../src/core';
import type { ProgramImage } from '../../../src/core';

const NOP = 0x00;
const HALT = 0x76;

function image(entry: number, segments: Record<number, ArrayLike<number>>): ProgramImage {
  return {
    entry,
    segments: Object.entries(segments).map(([address, bytes]) => ({
      address: Number(address),
      bytes,
    })),
  };
}

/** HALT 命令を実行するまで step する（上限つき）。 */
function runUntilHalt(board: Board, maxSteps = 10_000): number {
  for (let steps = 1; steps <= maxSteps; steps++) {
    const result = board.step();
    if (result.status === 'unimplemented') {
      throw new Error(`Unimplemented opcode at 0x${result.pc.toString(16)}`);
    }
    if (result.halted) {
      return steps;
    }
  }
  throw new Error(`CPU did not halt within ${maxSteps} steps`);
}

/** ボード全体の、比較できる形の写し。 */
function snapshot(board: Board) {
  return {
    cpu: board.cpu.getState(),
    entry: board.entry,
    memory: Uint8Array.from({ length: 0x10000 }, (_, address) => board.memory.peek(address)),
    uart: board.uart.getState(),
    leds: board.leds.getState(),
    dip: board.dip.getState(),
    sevenSegment: board.sevenSegment.getState(),
  };
}

describe('Board: 構成', () => {
  it('メモリマップは ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF', () => {
    const board = new Board();
    expect(board.memory.regions()).toEqual([
      { start: 0x0000, size: 0x4000, kind: 'rom', name: 'ROM' },
      { start: 0x4000, size: 0xC000, kind: 'ram', name: 'RAM' },
    ]);
    expect(board.memory.regions()).toEqual(STANDARD_MEMORY_MAP);
  });

  it('ROM と RAM の境界: 0x3FFF は書けず、0x4000 は書ける', () => {
    const board = new Board();
    expect(board.memory.write(0x3FFF, 0xAA)).toBe('rom-protected');
    expect(board.memory.write(0x4000, 0xAA)).toBe('written');
    expect(board.memory.write(0xFFFF, 0xBB)).toBe('written');
    expect(board.memory.peek(0x3FFF)).toBe(0x00);
    expect(board.memory.peek(0x4000)).toBe(0xAA);
  });

  it('最初は、メモリがすべて 0x00、CPU はリセット直後、開始アドレスは 0x0000', () => {
    const board = new Board();
    expect(board.entry).toBe(0x0000);
    expect(board.cpu.getState()).toEqual(createResetState());
    expect(snapshot(board).memory.every((value) => value === 0x00)).toBe(true);
  });

  it('ボードごとに独立している', () => {
    const first = new Board();
    const second = new Board();
    first.memory.write(0x4000, 0x11);
    first.leds.write(0x10, 0xFF);
    first.dip.setValue(0x0F);
    expect(second.memory.peek(0x4000)).toBe(0x00);
    expect(second.leds.value).toBe(0x00);
    expect(second.dip.value).toBe(0x00);
  });
});

describe('Board: ポートの結線（requirements.md の 4 節）', () => {
  it('0x00 / 0x01 は UART', () => {
    const board = new Board();
    board.uart.receive(0x41);

    expect(board.io.read(0x01)).toBe(UART_STATUS_RX_READY | UART_STATUS_TX_READY);
    expect(board.io.read(0x00)).toBe(0x41);
    board.io.write(0x00, 0x5A);
    expect(board.uart.takeOutput()).toEqual([0x5A]);
  });

  it('0x10 は LED', () => {
    const board = new Board();
    board.io.write(0x10, 0xA5);
    expect(board.leds.value).toBe(0xA5);
    expect(board.io.read(0x10)).toBe(0xFF);
  });

  it('0x11 は DIP スイッチ', () => {
    const board = new Board();
    board.dip.setValue(0x3C);
    expect(board.io.read(0x11)).toBe(0x3C);
    board.io.write(0x11, 0xFF);
    expect(board.dip.value).toBe(0x3C);
  });

  it('0x12〜0x15 は 7 セグメント LED（0x12 が左端）', () => {
    const board = new Board();
    board.io.write(0x12, 0x06);
    board.io.write(0x13, 0x5B);
    board.io.write(0x14, 0x4F);
    board.io.write(0x15, 0x66);
    expect(board.sevenSegment.getState().digits).toEqual([0x06, 0x5B, 0x4F, 0x66]);
  });

  it('それ以外のポート（予約の 0x20 を含む）には何も無い: 読むと 0xFF、書いても何も変わらない', () => {
    const board = new Board();
    const before = snapshot(board);
    const assigned = new Set([0x00, 0x01, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15]);

    for (let port = 0x00; port <= 0xFF; port++) {
      if (assigned.has(port)) {
        continue;
      }
      expect(board.io.read(port), `port ${port}`).toBe(0xFF);
      board.io.write(port, 0xAA);
    }

    expect(snapshot(board)).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// loadProgram
// ---------------------------------------------------------------------------

describe('Board: loadProgram', () => {
  it('プログラムを置き、PC を開始アドレスにする', () => {
    const board = new Board();
    board.loadProgram(image(0x0000, { 0x0000: [0x3E, 0x12, HALT] }));

    expect([0x0000, 0x0001, 0x0002].map((address) => board.memory.peek(address))).toEqual([
      0x3E, 0x12, HALT,
    ]);
    expect(board.entry).toBe(0x0000);
    expect(board.cpu.getState().PC).toBe(0x0000);

    runUntilHalt(board);
    expect(board.cpu.getState().A).toBe(0x12);
  });

  it('ROM 領域にも RAM 領域にも置ける', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, { 0x0000: [0x11, 0x22], 0x3FFE: [0x33, 0x44], 0x4000: [0x55], 0xFFFF: [0x66] }),
    );

    expect(board.memory.peek(0x0001)).toBe(0x22);
    expect(board.memory.peek(0x3FFF)).toBe(0x44);
    expect(board.memory.peek(0x4000)).toBe(0x55);
    expect(board.memory.peek(0xFFFF)).toBe(0x66);
  });

  it('ROM と RAM の境界をまたぐ 1 つのセグメントも置ける', () => {
    const board = new Board();
    board.loadProgram(image(0x3FFE, { 0x3FFE: [0x01, 0x02, 0x03, 0x04] }));
    expect([0x3FFE, 0x3FFF, 0x4000, 0x4001].map((address) => board.memory.peek(address))).toEqual([
      0x01, 0x02, 0x03, 0x04,
    ]);
  });

  it('開始アドレスが 0x0000 でないプログラムは、そこから実行が始まる', () => {
    const board = new Board();
    board.loadProgram(image(0x8000, { 0x8000: [0x3E, 0x34, HALT] }));

    expect(board.entry).toBe(0x8000);
    expect(board.cpu.getState().PC).toBe(0x8000);
    expect(runUntilHalt(board)).toBe(2);
    expect(board.cpu.getState().A).toBe(0x34);
  });

  it('開始アドレスは、セグメントの先頭でなくてもよい', () => {
    const board = new Board();
    // 先頭 3 バイトはデータ、命令は 0x0003 から
    board.loadProgram(image(0x0003, { 0x0000: [0xFF, 0xFF, 0xFF, 0x3E, 0x56, HALT] }));
    runUntilHalt(board);
    expect(board.cpu.getState().A).toBe(0x56);
  });

  it('前のプログラムと RAM の内容を、すべて消してから置く', () => {
    const board = new Board();
    board.loadProgram(image(0x0000, { 0x0000: [0x11, 0x22, 0x33, 0x44], 0x5000: [0xAA, 0xBB] }));
    board.memory.write(0x9000, 0x77);

    board.loadProgram(image(0x0000, { 0x0000: [0x55] }));

    expect([0x0000, 0x0001, 0x0002, 0x0003].map((address) => board.memory.peek(address))).toEqual([
      0x55, 0x00, 0x00, 0x00,
    ]);
    expect(board.memory.peek(0x5000)).toBe(0x00);
    expect(board.memory.peek(0x5001)).toBe(0x00);
    expect(board.memory.peek(0x9000)).toBe(0x00);
  });

  it('CPU と、UART・LED・7 セグを初期化する。DIP スイッチは変えない', () => {
    const board = new Board();
    board.cpu.setState({ A: 0x12, SP: 0x8000, halted: true });
    board.uart.receive([1, 2, 3]);
    board.uart.sendBreak();
    board.io.write(0x00, 0x41);
    board.io.write(0x10, 0xFF);
    board.io.write(0x12, 0xFF);
    board.dip.setValue(0xA5);

    board.loadProgram(image(0x0100, { 0x0100: [HALT] }));

    expect(board.cpu.getState()).toEqual({ ...createResetState(), PC: 0x0100 });
    expect(board.uart.getState()).toMatchObject({ rxCount: 0, txCount: 0, breakDetected: false });
    expect(board.leds.value).toBe(0x00);
    expect(board.sevenSegment.getState().digits).toEqual([0, 0, 0, 0]);
    expect(board.dip.value).toBe(0xA5);
  });

  it('セグメントが無いプログラムは、メモリを消して開始アドレスだけを決める', () => {
    const board = new Board();
    board.loadProgram(image(0x0000, { 0x0000: [0x11] }));

    board.loadProgram({ entry: 0x4000, segments: [] });

    expect(board.memory.peek(0x0000)).toBe(0x00);
    expect(board.entry).toBe(0x4000);
    expect(board.cpu.getState().PC).toBe(0x4000);
  });

  it('Uint8Array のセグメントと、長さ 0 のセグメントを受け取れる', () => {
    const board = new Board();
    board.loadProgram({
      entry: 0x0000,
      segments: [
        { address: 0x0000, bytes: Uint8Array.of(0x3E, 0x99, HALT) },
        { address: 0x0001, bytes: [] }, // 長さ 0 は、ほかと重なっていても構わない
        { address: 0xFFFF, bytes: new Uint8Array(0) },
      ],
    });
    runUntilHalt(board);
    expect(board.cpu.getState().A).toBe(0x99);
  });

  it('隣り合う（重ならない）セグメントと、0xFFFF ちょうどで終わるセグメントは置ける', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, { 0x0000: [0x01, 0x02], 0x0002: [0x03, 0x04], 0xFFFE: [0x05, 0x06] }),
    );
    expect([0x0000, 0x0001, 0x0002, 0x0003].map((address) => board.memory.peek(address))).toEqual([
      0x01, 0x02, 0x03, 0x04,
    ]);
    expect(board.memory.peek(0xFFFF)).toBe(0x06);
  });

  it('セグメントの並び順は問わない', () => {
    const board = new Board();
    board.loadProgram({
      entry: 0x0000,
      segments: [
        { address: 0x4000, bytes: [0xBB] },
        { address: 0x0000, bytes: [0xAA] },
      ],
    });
    expect(board.memory.peek(0x0000)).toBe(0xAA);
    expect(board.memory.peek(0x4000)).toBe(0xBB);
  });
});

describe('Board: loadProgram の誤り', () => {
  const invalid: { name: string; image: ProgramImage }[] = [
    { name: '開始アドレスが 0x10000', image: image(0x10000, { 0x0000: [NOP] }) },
    { name: '開始アドレスが負', image: image(-1, { 0x0000: [NOP] }) },
    { name: '開始アドレスが整数でない', image: image(1.5, { 0x0000: [NOP] }) },
    {
      name: 'セグメントのアドレスが 0x10000',
      image: { entry: 0, segments: [{ address: 0x10000, bytes: [NOP] }] },
    },
    {
      name: 'セグメントのアドレスが負',
      image: { entry: 0, segments: [{ address: -1, bytes: [NOP] }] },
    },
    {
      name: 'セグメントのアドレスが整数でない',
      image: { entry: 0, segments: [{ address: 0x4000 + 0.5, bytes: [NOP] }] },
    },
    {
      name: '空のセグメントのアドレスが 0x10000',
      image: { entry: 0, segments: [{ address: 0x10000, bytes: [] }] },
    },
    {
      name: '空のセグメントのアドレスが整数でない',
      image: { entry: 0, segments: [{ address: 0.5, bytes: [] }] },
    },
    { name: 'セグメントが 0xFFFF を越える', image: image(0, { 0xFFFF: [0x01, 0x02] }) },
    { name: '値が 0x100', image: image(0, { 0x0000: [0x01, 0x100] }) },
    { name: '値が負', image: image(0, { 0x0000: [-1] }) },
    { name: '値が整数でない', image: image(0, { 0x0000: [1.5] }) },
    { name: 'セグメントが 1 バイト重なる', image: image(0, { 0x0000: [1, 2, 3], 0x0002: [4] }) },
    { name: 'セグメントが別のセグメントに含まれる', image: image(0, { 0x0000: [1, 2, 3, 4], 0x0001: [9] }) },
    { name: '同じアドレスのセグメントが 2 つある', image: { entry: 0, segments: [{ address: 0x10, bytes: [1] }, { address: 0x10, bytes: [2] }] } },
    {
      name: '2 つ目のセグメントに誤りがある',
      image: { entry: 0, segments: [{ address: 0x0000, bytes: [0xEE] }, { address: 0x4000, bytes: [0x100] }] },
    },
    // 配列でない入力（ArrayLike）の、長さの誤り。
    ...[-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY].map((length) => ({
      name: `セグメントの長さが ${length}`,
      image: { entry: 0x4000, segments: [{ address: 0x4000, bytes: { length, 0: 0x76 } }] },
    })),
  ];

  it.each(invalid)('$name なら例外になり、ボードは一切変わらない', ({ image: badImage }) => {
    const board = new Board();
    board.loadProgram(image(0x0200, { 0x0200: [0x11, 0x22], 0x5000: [0x33] }));
    board.cpu.setState({ A: 0x12 });
    board.uart.receive([1, 2]);
    board.io.write(0x10, 0x0F);
    board.dip.setValue(0xF0);
    const before = snapshot(board);

    expect(() => board.loadProgram(badImage)).toThrow(RangeError);

    expect(snapshot(board)).toEqual(before);
  });

  it.each([-1, 0.5, Number.NaN])('長さ %s の誤りは、何番目のセグメントかを伝える', (length) => {
    const board = new Board();
    const bad: ProgramImage = {
      entry: 0,
      segments: [
        { address: 0x0000, bytes: [NOP] },
        { address: 0x4000, bytes: { length, 0: 0x76 } },
      ],
    };
    expect(() => board.loadProgram(bad)).toThrow(
      new RangeError(`Segment 1: length must be a non-negative integer: ${length}`),
    );
  });
});

describe('Board: loadProgram は、入力を 1 度だけ読む', () => {
  /** 1 度目は `first`、2 度目からは `later` を返し、読んだ回数を数える getter の材料。 */
  function changing<T>(first: T, later: T) {
    const counter = { reads: 0 };
    return { counter, read: (): T => (++counter.reads === 1 ? first : later) };
  }

  it('検査した値をそのまま置く（開始アドレス・アドレス・長さ・値を読み直さない）', () => {
    const board = new Board();
    const entry = changing(0x4001, 0x10000);
    const address = changing(0x4000, 0x10000);
    const length = changing(2, 3);
    const value = changing(0x2A, 0x100);
    const program: ProgramImage = {
      get entry() {
        return entry.read();
      },
      segments: [
        {
          get address() {
            return address.read();
          },
          bytes: {
            get length() {
              return length.read();
            },
            get 0() {
              return value.read();
            },
            1: 0x76,
            2: 0xEE,
          },
        },
      ],
    };

    board.loadProgram(program);

    expect([entry, address, length, value].map(({ counter }) => counter.reads)).toEqual([1, 1, 1, 1]);
    expect(board.entry).toBe(0x4001);
    expect(board.cpu.pc).toBe(0x4001);
    expect([0x4000, 0x4001, 0x4002].map((at) => board.memory.peek(at))).toEqual([0x2A, 0x76, 0x00]);
  });

  it('2 度目に読むと範囲外になる値でも、前のプログラムを消したまま失敗しない', () => {
    const board = new Board();
    board.loadProgram(image(0x0123, { 0x0123: [HALT] }));
    const value = changing(0x2A, 0x100);

    board.loadProgram({
      entry: 0x0000,
      segments: [
        {
          address: 0x0000,
          bytes: {
            length: 1,
            get 0() {
              return value.read();
            },
          },
        },
      ],
    });

    expect(board.memory.peek(0x0000)).toBe(0x2A);
    expect(board.memory.peek(0x0123)).toBe(0x00);
    expect(board.entry).toBe(0x0000);
  });

  it('置いた後で元のバイト列を書き換えても、メモリは変わらない', () => {
    const board = new Board();
    const bytes = Uint8Array.of(0x3E, 0x01);
    board.loadProgram({ entry: 0x4000, segments: [{ address: 0x4000, bytes }] });
    bytes[0] = 0xFF;
    expect(board.memory.peek(0x4000)).toBe(0x3E);
  });
});

// ---------------------------------------------------------------------------
// reset
// ---------------------------------------------------------------------------

describe('Board: reset', () => {
  it('CPU の全レジスタを初期値に戻し、PC を開始アドレスにする', () => {
    const board = new Board();
    board.loadProgram(image(0x0100, { 0x0100: [0x3E, 0x12, 0x06, 0x34, 0x31, 0x00, 0x90, HALT] }));
    runUntilHalt(board);
    expect(board.cpu.getState()).toMatchObject({ A: 0x12, B: 0x34, SP: 0x9000, halted: true });

    board.reset();

    expect(board.cpu.getState()).toEqual({ ...createResetState(), PC: 0x0100 });
  });

  it('プログラムを置いていないボードでは、PC は 0x0000 になる', () => {
    const board = new Board();
    board.cpu.setState({ PC: 0x1234 });
    board.reset();
    expect(board.cpu.getState().PC).toBe(0x0000);
  });

  it('UART・LED・7 セグを初期化する', () => {
    const board = new Board();
    board.uart.receive([1, 2, 3]);
    board.uart.sendBreak();
    board.io.write(0x01, 0x04); // 受信割り込みの許可
    board.io.write(0x00, 0x41);
    board.io.write(0x10, 0xFF);
    for (const port of [0x12, 0x13, 0x14, 0x15]) {
      board.io.write(port, 0xFF);
    }
    const fresh = new Board();

    board.reset();

    expect(board.uart.getState()).toEqual(fresh.uart.getState());
    expect(board.uart.takeOutput()).toEqual([]);
    expect(board.leds.value).toBe(0x00);
    expect(board.sevenSegment.getState().digits).toEqual([0, 0, 0, 0]);
  });

  it('メモリは変えない（プログラムも、実行中に書いた RAM の内容も残る）', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [
          0x3E, 0x5A, //       LD A,0x5A
          0x32, 0x00, 0x40, // LD (0x4000),A
          HALT,
        ],
      }),
    );
    runUntilHalt(board);
    const memoryBefore = snapshot(board).memory;
    expect(board.memory.peek(0x4000)).toBe(0x5A);

    board.reset();

    expect(snapshot(board).memory).toEqual(memoryBefore);
  });

  it('DIP スイッチは変えない', () => {
    const board = new Board();
    board.dip.setValue(0xC3);
    board.reset();
    expect(board.dip.value).toBe(0xC3);
  });

  it('開始アドレスは変えない', () => {
    const board = new Board();
    board.loadProgram(image(0x8000, { 0x8000: [HALT] }));
    board.reset();
    board.reset();
    expect(board.entry).toBe(0x8000);
  });

  it('停止（HALT）が解け、同じプログラムを最初からやり直せる', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [
          0x3A, 0x00, 0x40, // LD A,(0x4000)
          0x3C, //             INC A
          0x32, 0x00, 0x40, // LD (0x4000),A
          0xD3, 0x10, //       OUT (0x10),A
          HALT,
        ],
      }),
    );

    runUntilHalt(board);
    expect(board.leds.value).toBe(1);
    expect(board.step().status).toBe('halted');

    board.reset();
    expect(board.cpu.getState().halted).toBe(false);
    expect(board.leds.value).toBe(0);

    // RAM のカウンタは残っているので、2 回目は 2 になる
    runUntilHalt(board);
    expect(board.leds.value).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// step と、プログラムからの見え方
// ---------------------------------------------------------------------------

describe('Board: step', () => {
  it('CPU を 1 命令進め、StepResult を返す', () => {
    const board = new Board();
    board.loadProgram(image(0x0000, { 0x0000: [0x3E, 0x12, HALT] }));

    const result = board.step();

    expect(result).toMatchObject({ status: 'executed', pc: 0x0000, bytes: [0x3E, 0x12], tStates: 7 });
    expect(board.cpu.getState().A).toBe(0x12);
    expect(board.cpu.pc).toBe(0x0002);
  });

  it('ROM に置いたプログラムは、自分自身を書き換えられない', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [
          0x3E, 0x00, //       0000: LD A,0x00
          0x32, 0x06, 0x00, // 0002: LD (0x0006),A   ; 次の命令の即値を書き換えようとする
          0x3E, 0x77, //       0005: LD A,0x77
          HALT, //             0007: HALT
        ],
      }),
    );

    board.step();
    const write = board.step();
    runUntilHalt(board);

    expect(write.memoryWrites).toEqual([
      { address: 0x0006, oldValue: 0x77, newValue: 0x00, status: 'rom-protected' },
    ]);
    expect(board.cpu.getState().A).toBe(0x77);
  });

  it('RAM に置いたプログラムは、自分自身を書き換えられる', () => {
    const board = new Board();
    board.loadProgram(
      image(0x4000, {
        0x4000: [
          0x3E, 0x00, //       4000: LD A,0x00
          0x32, 0x06, 0x40, // 4002: LD (0x4006),A
          0x3E, 0x77, //       4005: LD A,0x77       ; 即値が 0x00 に書き換わっている
          HALT, //             4007: HALT
        ],
      }),
    );

    runUntilHalt(board);

    expect(board.cpu.getState().A).toBe(0x00);
  });

  it('プログラムから、DIP スイッチを読んで LED と 7 セグへ出せる', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [
          0xDB, 0x11, // IN A,(0x11)
          0xD3, 0x10, // OUT (0x10),A
          0xD3, 0x15, // OUT (0x15),A
          HALT,
        ],
      }),
    );
    board.dip.setValue(0x6D);

    runUntilHalt(board);

    expect(board.leds.value).toBe(0x6D);
    expect(board.sevenSegment.getState().digits).toEqual([0x00, 0x00, 0x00, 0x6D]);
  });
});
