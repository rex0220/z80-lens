import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  Board,
  KEY_A,
  KEY_B,
  KEY_C,
  KEY_D,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_UP,
  PORT_LED,
  SCREEN_BYTES_PER_ROW,
  SCREEN_HEIGHT,
  SCREEN_SIZE,
  SCREEN_START,
  SCREEN_WIDTH,
  screenAddressOf,
  screenMaskOf,
} from '../../src/core';
import type { CpuState } from '../../src/core';
import { parseIntelHex } from '../../src/loader';
import type { IntelHexProgram } from '../../src/loader';

// SDCC の BSP の、画面（VRAM）とキー（docs/architecture.md S3a-7）。
//
// - ビルド済みのサンプル `sketch.ihx` を、読み込み → ボードで走らせ、キーを置いて、画面の点を見る
// - `vram_clear`・`vram_plot` を、`.noi` の番地で直接呼ぶ（サンプルの実行では通らない値: 画面の外、消す、四隅）
// - 画面の関数を足しても、今までのサンプル（hello・counter）のビルド済みのファイルが 1 バイトも変わっていないこと
//
// 呼び出しの規約は SDCC の既定（__sdcccall(1)）: 8 ビットの引数は、1 つ目が A、2 つ目が L、3 つ目はスタック
// （戻り先のすぐ上の 1 バイト。呼ばれた側が片付ける）。

const ROM_END = 0x4000;
const RAM_FILL = 0xA5;
/** 7 セグの右端の桁のポート。 */
const PORT_SEG_LAST = 0x15;

/** 7 セグの 16 進の数字の形（bsp/sdcc/z80lens.c の SEG_HEX と同じ）。 */
const SEG_HEX = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71];

function readExample(name: string): string {
  return readFileSync(new URL(`../../bsp/sdcc/examples/${name}`, import.meta.url), 'utf8');
}

function loadExample(name: string): IntelHexProgram {
  const result = parseIntelHex(readExample(`${name}.ihx`));
  if (!result.ok) {
    throw new Error(`${name}.ihx: ${result.error.kind} at line ${result.error.line}`);
  }
  return result.program;
}

const SKETCH = loadExample('sketch');
const SYMBOLS = new Map(
  Array.from(readExample('sketch.noi').matchAll(/^DEF (\S+) 0x([0-9A-F]+)$/gm), ([, name, value]): [string, number] => [
    name ?? '',
    Number.parseInt(value ?? '', 16),
  ]),
);

function symbol(name: string): number {
  const address = SYMBOLS.get(name);
  if (address === undefined) {
    throw new Error(`sketch.noi に ${name} が無い`);
  }
  return address;
}

/** 画面の 1,024 バイト。 */
function screenOf(board: Board): number[] {
  return Array.from({ length: SCREEN_SIZE }, (_, offset) => board.memory.peek(SCREEN_START + offset));
}

/** 点の集まりから、画面の 1,024 バイトを作る（core の決まりで）。 */
function screenWith(dots: Iterable<readonly [number, number]>): number[] {
  const bytes = new Array<number>(SCREEN_SIZE).fill(0);
  for (const [x, y] of dots) {
    const offset = screenAddressOf(x, y) - SCREEN_START;
    bytes[offset] = (bytes[offset] ?? 0) | screenMaskOf(x);
  }
  return bytes;
}

describe('今までのサンプルは変わらない（画面の関数は、z80lens.c に入れていない）', () => {
  // v1.4.0 のときのファイルの SHA-256。ヘッダに宣言を足しただけなので、作り直しても同じになる。
  it.each([
    ['hello.ihx', 'ca46135c303dcb6a6057cf6a0bc348bd300b3e01299ccfab4c39e35e3df81eba'],
    ['counter.ihx', '4baefaf66f25b2b83f6e5f872b72626938e01dda556f316fbf1362bc89add7ea'],
    ['hello.noi', 'fe941fab859dac23738758338685695b7d815d3f1c1150ddf243da081529fbf4'],
    ['counter.noi', '7515a4560996384ee47b48d81d09b62570f5b454b189a41146ac0cef9e79960b'],
  ])('%s', (name, sha256) => {
    expect(createHash('sha256').update(readFileSync(new URL(`../../bsp/sdcc/examples/${name}`, import.meta.url))).digest('hex')).toBe(sha256);
  });

  it.each(['hello', 'counter'])('%s.noi に、画面の関数の記号は無い', (name) => {
    expect(readExample(`${name}.noi`)).not.toMatch(/vram/i);
  });
});

describe('sketch.ihx の形', () => {
  it('開始番地は 0x0000 で、番地はすべて ROM の中。記号の一覧と組になっている', () => {
    expect(SKETCH.entry).toBe(0x0000);
    expect(SKETCH.entrySource).toBe('lowest-address');
    for (const { address, bytes } of SKETCH.segments) {
      expect(address + bytes.length).toBeLessThanOrEqual(ROM_END);
    }
    expect(SKETCH.segments[0]?.address).toBe(0x0000);
    expect(SKETCH.segments[1]?.address).toBe(0x0100);
    expect(readExample('sketch.noi')).toContain('\nLOAD examples/sketch.ihx\n');
    const board = new Board({ historyCapacity: 1 });
    board.loadProgram(SKETCH);
    const callTarget = (address: number): number[] => [
      board.memory.peek(address),
      board.memory.peek(address + 1) | (board.memory.peek(address + 2) << 8),
    ];
    expect(callTarget(0x0004)).toEqual([0xCD, symbol('gsinit')]);
    expect(callTarget(0x0007)).toEqual([0xCD, symbol('_main')]);
    for (const name of ['_vram_clear', '_vram_plot', '_seg_hex16', '_putchar', '_x', '_y']) {
      expect(SYMBOLS.has(name), name).toBe(true);
    }
    // 点の位置の変数は RAM の先頭。
    expect([symbol('_x'), symbol('_y')]).toEqual([0x4000, 0x4001]);
  });
});

describe('sketch.ihx を走らせる', () => {
  /** `loops` で走らせたあいだの、スタックのいちばん深い位置。テストごとに戻す。 */
  let lowestSp = 0x10000;
  beforeEach(() => {
    lowestSp = 0x10000;
  });

  /** HEX を載せ、RAM（画面も）をでたらめな値で埋めたボード。 */
  function sketchBoard(): Board {
    const board = new Board({ historyCapacity: 1 });
    board.loadProgram(SKETCH);
    board.memory.load(ROM_END, new Uint8Array(0x10000 - ROM_END).fill(RAM_FILL));
    return board;
  }

  /**
   * 主ループを `count` 周まわし、周ごとに LED に出した値（その周に読んだキー）を返す。
   *
   * 1 周は「点を打つ → 位置を 7 セグに出す → キーを読む → LED に出す → 消す・動かす → 待つ」。
   * 戻るのは、次の周が位置を 7 セグに出し終えたところ（右端の桁への出力の直後。キーを読む前）。
   * だから、戻った後に置いたキーは、次の周から効く。
   */
  function loops(board: Board, count: number): number[] {
    const leds: number[] = [];
    for (let steps = 0; ; steps++) {
      if (steps > (count + 1) * 40_000 || board.cpu.halted) {
        throw new Error(`the main loop did not come round ${count} times`);
      }
      const result = board.step();
      // スタックのいちばん深い位置（どの命令の後でも見る。0x0000 は、何も積んでいない 0x10000）。
      const sp = board.cpu.getState().SP;
      lowestSp = Math.min(lowestSp, sp === 0x0000 ? 0x10000 : sp);
      for (const event of result.ioEvents) {
        if (event.direction !== 'out') {
          continue;
        }
        if (event.port === PORT_LED) {
          leds.push(event.value);
        } else if (event.port === PORT_SEG_LAST && leds.length === count) {
          return leds;
        }
      }
    }
  }

  function position(board: Board): [number, number] {
    return [board.memory.peek(symbol('_x')), board.memory.peek(symbol('_y'))];
  }

  function segments(board: Board): number[] {
    return [...board.sevenSegment.getState().digits];
  }

  /** 位置を 7 セグに出したときの形（左の 2 桁が x、右の 2 桁が y）。 */
  function segmentsOf(x: number, y: number): (number | undefined)[] {
    return [SEG_HEX[x >> 4], SEG_HEX[x & 0x0F], SEG_HEX[y >> 4], SEG_HEX[y & 0x0F]];
  }

  it('始めに画面を消し、中央に点を 1 つ打つ。位置を 7 セグに、キーを LED に出す', () => {
    const board = sketchBoard();
    expect(loops(board, 1)).toEqual([0x00]);
    expect(position(board)).toEqual([64, 32]);
    expect(screenOf(board)).toEqual(screenWith([[64, 32]]));
    expect(segments(board)).toEqual(segmentsOf(64, 32));
    expect(segments(board)).toEqual([0x66, 0x3F, 0x5B, 0x3F]); // 4 0 2 0
    // 画面の前後（RAM のほかの部分）は、消さない。
    expect(board.memory.peek(SCREEN_START - 1)).toBe(RAM_FILL);
    expect(board.memory.peek(SCREEN_START + SCREEN_SIZE)).toBe(RAM_FILL);
  });

  it('キーを押さなければ、点は動かない。止まらない（割り込みは禁じたまま）', () => {
    const board = sketchBoard();
    loops(board, 5);
    expect(position(board)).toEqual([64, 32]);
    expect(screenOf(board)).toEqual(screenWith([[64, 32]]));
    expect(board.cpu.halted).toBe(false);
    expect(board.cpu.getState().IFF1).toBe(false);
  });

  it.each([
    ['右', KEY_RIGHT, 1, 0],
    ['左', KEY_LEFT, -1, 0],
    ['下', KEY_DOWN, 0, 1],
    ['上', KEY_UP, 0, -1],
    ['右と下（斜め）', KEY_RIGHT | KEY_DOWN, 1, 1],
    ['左と上（斜め）', KEY_LEFT | KEY_UP, -1, -1],
  ])('%s のキーで、1 周に 1 点ずつ動き、通った跡が線になる', (_label, keys, dx, dy) => {
    const board = sketchBoard();
    loops(board, 1);
    board.keys.setValue(keys);
    expect(loops(board, 10)).toEqual(new Array(10).fill(keys));
    board.keys.setValue(0x00);
    loops(board, 1);
    expect(position(board)).toEqual([64 + 10 * dx, 32 + 10 * dy]);
    expect(screenOf(board)).toEqual(screenWith(Array.from({ length: 11 }, (_, n): [number, number] => [64 + n * dx, 32 + n * dy])));
    expect(segments(board)).toEqual(segmentsOf(64 + 10 * dx, 32 + 10 * dy));
  });

  it.each([
    ['B', KEY_B],
    ['C', KEY_C],
    ['D', KEY_D],
    ['B・C・D', KEY_B | KEY_C | KEY_D],
  ])('%s のキーでは、何も起きない（線は消えず、点も動かない。LED には出る）', (_label, keys) => {
    const board = sketchBoard();
    loops(board, 1);
    // 先に線を引いておく（画面を消したら、線が無くなるので分かる）。
    board.keys.setValue(KEY_RIGHT);
    loops(board, 5);
    board.keys.setValue(0x00);
    loops(board, 1);
    const line = screenWith(Array.from({ length: 6 }, (_, n): [number, number] => [64 + n, 32]));
    expect(screenOf(board)).toEqual(line);

    board.keys.setValue(keys);
    expect(loops(board, 3)).toEqual([keys, keys, keys]);
    expect(position(board)).toEqual([69, 32]);
    expect(screenOf(board)).toEqual(line);
  });

  it('画面の端で止まる（外へ出ない・反対の端へ回り込まない）', () => {
    const board = sketchBoard();
    loops(board, 1);
    const path: [number, number][] = [[64, 32]];
    const hold = (keys: number, count: number, dx: number, dy: number): void => {
      board.keys.setValue(keys);
      loops(board, count);
      for (let n = 0; n < count; n++) {
        const [x, y] = path.at(-1) ?? [0, 0];
        path.push([Math.min(SCREEN_WIDTH - 1, Math.max(0, x + dx)), Math.min(SCREEN_HEIGHT - 1, Math.max(0, y + dy))]);
      }
    };
    hold(KEY_RIGHT, 70, 1, 0); // 右端（127）まで 63 点、あとは止まったまま
    expect(position(board)).toEqual([127, 32]);
    hold(KEY_DOWN, 40, 0, 1); // 下端（63）
    expect(position(board)).toEqual([127, 63]);
    hold(KEY_LEFT, 135, -1, 0); // 左端（0）
    expect(position(board)).toEqual([0, 63]);
    hold(KEY_UP, 70, 0, -1); // 上端（0）
    expect(position(board)).toEqual([0, 0]);
    board.keys.setValue(0x00);
    loops(board, 1);
    expect(screenOf(board)).toEqual(screenWith(path));
    expect(segments(board)).toEqual(segmentsOf(0, 0));
    // スタックは RAM の終わりの近くだけ（画面に届かない）。走っているあいだの、いちばん深い位置で見る。
    expect(board.cpu.getState().SP).toBeGreaterThan(0xFFE0);
    expect(lowestSp).toBeLessThan(0x10000);
    expect(lowestSp).toBeGreaterThanOrEqual(0xFFE0);
    expect(lowestSp).toBeGreaterThanOrEqual(SCREEN_START + SCREEN_SIZE);
  }, 30_000);

  it('A のキーで画面を消す。線は消え、今の位置の点だけが打ち直される', () => {
    const board = sketchBoard();
    loops(board, 1);
    board.keys.setValue(KEY_RIGHT);
    loops(board, 5);
    expect(screenOf(board)).toEqual(screenWith([[64, 32], [65, 32], [66, 32], [67, 32], [68, 32], [69, 32]]));
    board.keys.setValue(KEY_A);
    expect(loops(board, 1)).toEqual([KEY_A]);
    expect(position(board)).toEqual([69, 32]);
    expect(screenOf(board)).toEqual(screenWith([[69, 32]]));
    // 押したまま動かすと、消しながら動く（残るのは、いつも今の点だけ）。
    board.keys.setValue(KEY_A | KEY_DOWN);
    loops(board, 3);
    expect(position(board)).toEqual([69, 35]);
    expect(screenOf(board)).toEqual(screenWith([[69, 35]]));
  });

  it('1 周は、4 MHz で 1/50 秒ほど（ソースのコメントの根拠）', () => {
    const board = sketchBoard();
    loops(board, 1);
    const before = board.totalTStates;
    loops(board, 10);
    const perLoop = (board.totalTStates - before) / 10;
    expect(4_000_000 / perLoop).toBeGreaterThan(45);
    expect(4_000_000 / perLoop).toBeLessThan(55);
  });

  it('C のソースと組になっている（キーの名前・位置の初期値・関数）', () => {
    const source = readExample('sketch.c');
    for (const text of ['unsigned char x = VRAM_WIDTH / 2;', 'unsigned char y = VRAM_HEIGHT / 2;', 'vram_clear();', 'vram_plot(x, y, 1);', 'KEY_A', 'key_read()']) {
      expect(source).toContain(text);
    }
  });
});

describe('画面の関数を直接呼ぶ', () => {
  /** 呼ぶときの、戻り先（RAM。`HALT` を置く）と、スタックの位置（戻り先を積んだ後）。2 組で呼ぶ。 */
  const HARNESSES = [
    { returnTo: 0x8123, stack: 0x9FF0 },
    { returnTo: 0xA57B, stack: 0xBFF0 },
  ] as const;
  type Harness = (typeof HARNESSES)[number];
  /** 引数でないレジスタに入れておく値（関数が、使う前に決めるべきレジスタを決めているかを見る）。 */
  const NOISE: Partial<CpuState> = { A: 0x5A, B: 0xB1, C: 0xC2, D: 0xAA, E: 0xEE, H: 0x3C, L: 0xC3, IX: 0xA55A, IY: 0x5AA5 };

  function freshBoard(): Board {
    const board = new Board({ historyCapacity: 1 });
    board.loadProgram(SKETCH);
    return board;
  }

  /**
   * `name` の関数を呼ぶ。`stackArgs` は、スタックで渡す 8 ビットの引数（戻り先のすぐ上に、順に置く）。
   * 戻り先の `HALT` で止まること、`SP` が、戻り先とスタックの引数を片付けた位置に戻ること、IX を元に戻すことを確かめる。
   */
  function call(board: Board, harness: Harness, name: string, registers: Partial<CpuState>, stackArgs: readonly number[] = []): void {
    const { returnTo, stack } = harness;
    board.memory.load(returnTo - 1, Uint8Array.of(0x76, 0x76));
    board.memory.load(stack, Uint8Array.of(returnTo & 0xFF, returnTo >> 8, ...stackArgs));
    board.cpu.setState({ ...NOISE, ...registers, PC: symbol(name), SP: stack, halted: false });
    for (let count = 0; count < 20_000 && !board.cpu.halted; count++) {
      board.step();
    }
    const state = board.cpu.getState();
    expect(state.halted).toBe(true);
    expect(state.PC).toBe(returnTo + 1);
    expect(state.SP).toBe(stack + 2 + stackArgs.length);
    expect(state.IX).toBe(NOISE.IX);
  }

  /** メモリ全体の写し。呼び出しの仕掛け（スタックの辺りと、戻り先の `HALT`）は、比べないように 0 にする。 */
  function memoryOf(board: Board, harness: Harness): number[] {
    const bytes = Array.from({ length: 0x10000 }, (_, address) => board.memory.peek(address));
    for (let address = harness.stack - 16; address < harness.stack + 8; address++) {
      bytes[address] = 0;
    }
    bytes[harness.returnTo - 1] = 0;
    bytes[harness.returnTo] = 0;
    return bytes;
  }

  describe.each(HARNESSES.map((harness) => [harness.returnTo.toString(16), harness] as const))('戻り先 0x%s', (_label, harness) => {
    it('vram_clear: 画面の 1,024 バイトだけを 0 にする', () => {
      const board = freshBoard();
      board.memory.load(SCREEN_START - 2, new Uint8Array(SCREEN_SIZE + 4).fill(0xFF));
      call(board, harness, '_vram_clear', {});
      expect(screenOf(board)).toEqual(screenWith([]));
      expect([board.memory.peek(SCREEN_START - 2), board.memory.peek(SCREEN_START - 1)]).toEqual([0xFF, 0xFF]);
      expect([board.memory.peek(SCREEN_START + SCREEN_SIZE), board.memory.peek(SCREEN_START + SCREEN_SIZE + 1)]).toEqual([0xFF, 0xFF]);
    });

    const DOTS = [[0, 0], [127, 0], [0, 63], [127, 63], [7, 0], [8, 0], [15, 1], [16, 1], [64, 32], [100, 17], [3, 62]] as const;

    it.each(DOTS)('vram_plot(%i, %i, 1): その点だけを点ける（同じバイトのほかの点は変えない）', (x, y) => {
      const board = freshBoard();
      call(board, harness, '_vram_plot', { A: x, L: y }, [1]);
      expect(screenOf(board)).toEqual(screenWith([[x, y]]));

      // ほかの点が点いているバイトでも、その点だけが変わる。
      const address = screenAddressOf(x, y);
      const others = 0xFF & ~screenMaskOf(x);
      board.memory.write(address, others & 0x5A);
      call(board, harness, '_vram_plot', { A: x, L: y }, [1]);
      expect(board.memory.peek(address)).toBe((others & 0x5A) | screenMaskOf(x));
    });

    it.each(DOTS)('vram_plot(%i, %i, 0): その点だけを消す', (x, y) => {
      const board = freshBoard();
      board.memory.load(SCREEN_START, new Uint8Array(SCREEN_SIZE).fill(0xFF));
      call(board, harness, '_vram_plot', { A: x, L: y }, [0]);
      const expected = new Array<number>(SCREEN_SIZE).fill(0xFF);
      expected[screenAddressOf(x, y) - SCREEN_START] = 0xFF & ~screenMaskOf(x);
      expect(screenOf(board)).toEqual(expected);
    });

    it('vram_plot: on は、0 でなければ点ける（1 のほかの値も）', () => {
      for (const on of [0x02, 0x80, 0xFF]) {
        const board = freshBoard();
        call(board, harness, '_vram_plot', { A: 9, L: 5 }, [on]);
        expect(screenOf(board)).toEqual(screenWith([[9, 5]]));
      }
    });

    it('vram_plot: 1 行の 3 点おきの点が、左から順に 16 バイトの MSB から並ぶ', () => {
      const board = freshBoard();
      for (let x = 0; x < SCREEN_WIDTH; x += 3) {
        call(board, harness, '_vram_plot', { A: x, L: 20 }, [1]);
      }
      const dots = Array.from({ length: Math.ceil(SCREEN_WIDTH / 3) }, (_, n): [number, number] => [n * 3, 20]);
      expect(screenOf(board)).toEqual(screenWith(dots));
      expect(screenOf(board).slice(20 * SCREEN_BYTES_PER_ROW, 21 * SCREEN_BYTES_PER_ROW)[0]).toBe(0b1001_0010);
    });

    it('vram_plot: 1 行のすべての点（128 個）を、1 つずつ点けて、1 つずつ消せる', () => {
      const board = freshBoard();
      const dots: [number, number][] = [];
      for (let x = 0; x < SCREEN_WIDTH; x++) {
        call(board, harness, '_vram_plot', { A: x, L: 20 }, [1]);
        dots.push([x, 20]);
        expect(screenOf(board), `on x=${x}`).toEqual(screenWith(dots));
      }
      for (let x = 0; x < SCREEN_WIDTH; x++) {
        call(board, harness, '_vram_plot', { A: x, L: 20 }, [0]);
        dots.shift();
        expect(screenOf(board), `off x=${x}`).toEqual(screenWith(dots));
      }
    });

    it('vram_plot: 1 列のすべての点（64 個）を、1 つずつ点けられる', () => {
      const board = freshBoard();
      const dots: [number, number][] = [];
      for (let y = 0; y < SCREEN_HEIGHT; y++) {
        call(board, harness, '_vram_plot', { A: 77, L: y }, [1]);
        dots.push([77, y]);
        expect(screenOf(board), `y=${y}`).toEqual(screenWith(dots));
      }
    });

    it.each([
      [128, 0],
      [255, 10],
      [0, 64],
      [10, 255],
      [128, 64],
      [200, 200],
    ])('vram_plot(%i, %i, …): 画面の外は、点けるときも消すときも、メモリのどこも変えない', (x, y) => {
      for (const on of [1, 0]) {
        const board = freshBoard();
        board.memory.load(ROM_END, new Uint8Array(0x10000 - ROM_END).fill(RAM_FILL));
        const before = memoryOf(board, harness);
        call(board, harness, '_vram_plot', { A: x, L: y }, [on]);
        expect(memoryOf(board, harness)).toEqual(before);
      }
    });
  });
});
