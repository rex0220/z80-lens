import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import type { AssembledProgram } from '../../src/assembler';
import { Board, KEY_A, KEY_LEFT, KEY_RIGHT, SCREEN_SIZE, SCREEN_START, screenAddressOf } from '../../src/core';
import { SAMPLE_PROGRAMS } from '../../src/roms/samples';

// サンプル「流れ星キャッチ」（docs/architecture.md の S3a-5 と SC-3）を、画面なしで動かして確かめる。
// キーを決めた順に置いて走らせ、画面（VRAM）・点（7 セグメント）・残りの数（LED）を見る。
//
// 待ち（1 フレームの WAIT と、効果の間に止まる PAUSE）は、どちらも DELAY のループで、1 フレームに 1 万命令ほどある。
// 時間を測るテストと、巻き戻しのテストのほかは、DELAY に入ったところで回数（レジスタ C）を 1 にして縮める
// （ゲームの動きは変わらない）。

const assembler = createAsm80Adapter();

const sample = SAMPLE_PROGRAMS.find(({ id }) => id === 'star-catch');
if (sample === undefined) {
  throw new Error('star-catch is not in the sample list');
}
const SOURCE = sample.source;
const LINES = SOURCE.split('\n');

/** ソースの絵（1 行が 1 バイト、上の行から）。 */
const STAR = [0x00, 0x10, 0x10, 0xFE, 0x7C, 0x38, 0x6C, 0xC6];
const DISH = [0x00, 0x00, 0x81, 0x81, 0xC3, 0x7E, 0x3C, 0x00];
const SPARK = [0x00, 0x92, 0x54, 0x38, 0xFE, 0x38, 0x54, 0x92];
const BROKEN = [0x00, 0x00, 0x00, 0x00, 0x44, 0x10, 0x82, 0xEE];
const BLANK = [0, 0, 0, 0, 0, 0, 0, 0];
const DIGITS = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F];

/**
 * 文字の表（`FONT`）の、期待する形。ソースの表とは別に、点の並びで持つ（表の取り違えも見つけるため）。
 * 5 × 7 の点を、8 × 8 の枠の列 1〜5・行 0〜6 に置く。番号は、0〜9 の数字、10 = "/"、11 = "+"、12 = "P"、13 = "T"。
 */
const FONT_ART: readonly (readonly string[])[] = [
  ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
];

/** `FONT_ART` の `index` 番目を、8 バイトの絵にしたもの。 */
function glyph(index: number): number[] {
  const rows = FONT_ART[index];
  if (rows === undefined) {
    throw new Error(`No character ${index}`);
  }
  return [...rows.map((row) => Number.parseInt(row.replaceAll('.', '0').replaceAll('#', '1'), 2) << 2), 0x00];
}

function dotsOf(bytes: readonly number[]): number {
  return bytes.reduce((sum, byte) => sum + byte.toString(2).replaceAll('0', '').length, 0);
}
const STAR_DOTS = dotsOf(STAR);
const DISH_DOTS = dotsOf(DISH);

/** `NAME: EQU value` の値（ポート・定数・変数の番地・文字の番号）。 */
function equ(name: string): number {
  const line = LINES.find((candidate) => new RegExp(`^${name}:\\s+EQU\\s`).test(candidate));
  const value = /EQU\s+(0x[0-9A-Fa-f]+|\d+)/.exec(line ?? '')?.[1];
  if (value === undefined) {
    throw new Error(`No EQU for ${name}`);
  }
  return Number(value);
}

const DISHY = equ('DISHY');
const LANDY = equ('LANDY');
const SLOW = equ('SLOW');
const STEP = equ('STEP');
const REST = equ('REST');
const ROUND = equ('ROUND');
const HOLD = equ('HOLD');
const BLINK = equ('BLINK');
const KEYS = equ('KEYS');
const CHARS = { SLASH: equ('SLASH'), PLUS: equ('PLUS'), P: equ('LETP'), T: equ('LETT') } as const;
const VARS = {
  DISHX: equ('DISHX'),
  STARX: equ('STARX'),
  STARY: equ('STARY'),
  COMBO: equ('COMBO'),
  LIVES: equ('LIVES'),
  SPEED: equ('SPEED'),
  COOL: equ('COOL'),
  SEED: equ('SEED'),
  CAUGHT: equ('CAUGHT'),
  STARS: equ('STARS'),
  SCORE: equ('SCORE'),
} as const;
/** 星が着く行の、1 つ上（効果の絵を描く行）。 */
const EFFECT_ROW = LANDY - 1;

interface Game {
  readonly board: Board;
  readonly program: AssembledProgram;
  /** 進めた T ステート数の合計。 */
  tStates: number;
  /** 一番深いスタックの位置。 */
  lowestSp: number;
  /** 書いてよい場所（変数・画面・スタック）の外への書き込みの番地。 */
  readonly strayWrites: number[];
  /** キーのポートを読んだ回数。 */
  keyReads: number;
}

/** 書いてよい場所（設計 SC-3 (f) の変数、画面、RAM の一番上の 16 バイトのスタック）。 */
const WRITABLE: readonly (readonly [number, number])[] = [
  [0x4000, 0x400B],
  [0xF000, 0xF3FF],
  [0xFFF0, 0xFFFF],
];

async function boot(historyCapacity?: number): Promise<Game> {
  const result = await assembler.assemble(SOURCE);
  if (!result.ok) {
    throw new Error(`Assemble failed: ${result.errors.map(({ line, message }) => `${line}: ${message}`).join(' / ')}`);
  }
  const board = new Board(historyCapacity === undefined ? {} : { historyCapacity });
  board.loadProgram({ segments: result.program.segments, entry: result.program.entry });
  return { board, program: result.program, tStates: 0, lowestSp: 0x10000, strayWrites: [], keyReads: 0 };
}

/** ラベルの付いた行の番地（命令でもデータでも）。 */
function addressOf(game: Game, label: string): number {
  const index = LINES.findIndex((line) => line.startsWith(`${label}:`));
  const address = game.program.sourceMap.addressOfLine(index + 1);
  if (index < 0 || address === undefined) {
    throw new Error(`No label ${label}`);
  }
  return address;
}

function step(game: Game): void {
  const result = game.board.step();
  if (result.status === 'unimplemented') {
    throw new Error(`Unimplemented instruction at 0x${result.pc.toString(16)}`);
  }
  game.tStates += result.tStates;
  for (const { address, status } of result.memoryWrites) {
    if (status !== 'written' || !WRITABLE.some(([from, to]) => address >= from && address <= to)) {
      game.strayWrites.push(address);
    }
  }
  game.keyReads += result.ioEvents.filter(({ direction, port }) => direction === 'in' && port === KEYS).length;
  const sp = game.board.cpu.getState().SP;
  // 0 は「空」（最初の PUSH で 0xFFFE になる）。
  if (sp !== 0) {
    game.lowestSp = Math.min(game.lowestSp, sp);
  }
}

interface RunOptions {
  /** 待ち（DELAY）を 1 周に縮める。 */
  readonly shrink?: boolean;
  /**
   * `CALL` で入ったときだけ着いたとする（`PAUSE` は、`DJNZ PAUSE` で頭に戻ってフレームを数えるので、
   * ラベルに着いただけでは、呼ばれたところと、2 フレーム目からを見分けられない）。
   */
  readonly viaCall?: boolean;
  readonly maxSteps?: number;
}

const CALL_OPCODE = 0xCD;

/** PC が `labels` のどれかに着くまで進める（少なくとも 1 命令）。着いたラベルを返す。 */
function runTo(game: Game, labels: readonly string[], { shrink = false, viaCall = false, maxSteps = 400_000 }: RunOptions = {}): string {
  const targets = new Map(labels.map((label) => [addressOf(game, label), label]));
  const delay = addressOf(game, 'DELAY');
  for (let steps = 0; steps < maxSteps; steps++) {
    const from = game.board.cpu.pc;
    step(game);
    const { pc } = game.board.cpu;
    if (shrink && pc === delay && game.board.cpu.getState().C > 1) {
      game.board.cpu.setState({ C: 1 });
    }
    const reached = targets.get(pc);
    if (reached !== undefined && (!viaCall || peek(game, from) === CALL_OPCODE)) {
      return reached;
    }
  }
  throw new Error(`Did not reach ${labels.join(' / ')} in ${maxSteps} instructions`);
}

function peek(game: Game, address: number): number {
  return game.board.memory.peek(address);
}

function variable(game: Game, name: keyof typeof VARS): number {
  return peek(game, VARS[name]);
}

/** 点の合計（BCD の 4 桁を、ふつうの数にしたもの）。どの桁も 0〜9 でなければ、失敗にする。 */
function points(game: Game): number {
  const bcd = peek(game, VARS.SCORE) | (peek(game, VARS.SCORE + 1) << 8);
  const digits = [12, 8, 4, 0].map((shift) => (bcd >> shift) & 0x0F);
  if (digits.some((digit) => digit > 9)) {
    throw new Error(`SCORE is not BCD: 0x${bcd.toString(16).padStart(4, '0')}`);
  }
  return digits.reduce((sum, digit) => sum * 10 + digit, 0);
}

/** 画面の (column × 8, row) から、8 × 8 の絵を読む。 */
function picture(game: Game, column: number, row: number): number[] {
  return BLANK.map((_, index) => peek(game, screenAddressOf(column * 8, row + index)));
}

/** 画面の `row` 行目の、列 `from` から `count` 個の絵。 */
function pictures(game: Game, from: number, row: number, count: number): number[][] {
  return Array.from({ length: count }, (_, index) => picture(game, from + index, row));
}

/** ソースの文字の表（`FONT`。ROM）の `index` 番目の絵。 */
function romGlyph(game: Game, index: number): number[] {
  const font = addressOf(game, 'FONT');
  return BLANK.map((_, row) => peek(game, font + index * 8 + row));
}

/** 2 桁の数の、2 つの文字の絵。 */
function twoDigits(value: number): number[][] {
  return [glyph(Math.floor(value / 10) % 10), glyph(value % 10)];
}

/** 「★ 受けた数 / 星の数」の 6 つの絵。 */
function countLine(caught: number, stars: number): number[][] {
  return [STAR, ...twoDigits(caught), glyph(CHARS.SLASH), ...twoDigits(stars)];
}

/** 「PT 合計（4 桁）」の 6 つの絵。 */
function pointsLine(total: number): number[][] {
  return [glyph(CHARS.P), glyph(CHARS.T), ...twoDigits(Math.floor(total / 100)), ...twoDigits(total % 100)];
}

/** 画面の、点いている点の数（`fromRow` 行目から下だけ）。 */
function litDots(game: Game, fromRow = 0): number {
  let count = 0;
  for (let offset = fromRow * 16; offset < SCREEN_SIZE; offset++) {
    count += dotsOf([peek(game, SCREEN_START + offset)]);
  }
  return count;
}

function screenBytes(game: Game): number[] {
  return Array.from({ length: SCREEN_SIZE }, (_, offset) => peek(game, SCREEN_START + offset));
}

/** 7 セグメントの 4 桁。 */
function segments(game: Game): number[] {
  return game.board.sevenSegment.getState().digits.slice();
}

/** 点の合計を出した 7 セグメント（4 桁、上の桁の 0 も出す）。 */
function shown(total: number): number[] {
  return [1000, 100, 10, 1].map((unit) => DIGITS[Math.floor(total / unit) % 10] ?? -1);
}

/** A を押して始め、最初のフレームの手前（FRAME）まで進める。A は離す。 */
function start(game: Game): void {
  game.board.keys.setValue(KEY_A);
  expect(runTo(game, ['FRAME'])).toBe('FRAME');
  game.board.keys.setValue(0x00);
}

/**
 * 1 フレーム進める（FRAME から、次の FRAME まで）。ゲームが終わったら `'over'`（WAITA に着く）。
 * `realWait` でなければ、待ちを縮める。
 */
function frame(game: Game, realWait = false): 'frame' | 'over' {
  expect(game.board.cpu.pc).toBe(addressOf(game, 'FRAME'));
  return runTo(game, ['FRAME', 'WAITA'], { shrink: !realWait, maxSteps: 2_000_000 }) === 'WAITA' ? 'over' : 'frame';
}

function frames(game: Game, count: number): void {
  for (let index = 0; index < count; index++) {
    expect(frame(game)).toBe('frame');
  }
}

/** 今の星が着く（受けるか、のがす）まで進める。次の星が上に出た状態で戻る。終わったら `'over'`。 */
function untilLanded(game: Game): 'frame' | 'over' {
  for (let count = 0; count < LANDY + 1; count++) {
    if (frame(game) === 'over') {
      return 'over';
    }
    if (variable(game, 'STARY') === 0) {
      return 'frame';
    }
  }
  throw new Error('The star did not land');
}

/** 効果を描き終え、次に `PAUSE` が呼ばれたところまで進める（待ちは縮める）。 */
function untilPause(game: Game): void {
  expect(runTo(game, ['PAUSE'], { shrink: true, viaCall: true })).toBe('PAUSE');
}

/** キーで受け皿を `column` まで動かす（そこで離す）。 */
function moveDishTo(game: Game, column: number): void {
  for (let count = 0; count < 16 * (REST + 1) + 1 && variable(game, 'DISHX') !== column; count++) {
    game.board.keys.setValue(variable(game, 'DISHX') > column ? KEY_LEFT : KEY_RIGHT);
    expect(frame(game)).toBe('frame');
  }
  game.board.keys.setValue(0x00);
  expect(variable(game, 'DISHX')).toBe(column);
}

/** 受け皿を、今の星の列へ動かす（`catchIt`）か、隣の列へ動かす。 */
function aim(game: Game, catchIt: boolean): void {
  const column = variable(game, 'STARX');
  moveDishTo(game, catchIt ? column : column === 0 ? 1 : column - 1);
}

/** 乱数の決まり（ソースの NEW と同じ）: 種 × 5 + 1、列は上位 4 ビット。 */
function nextSeed(seed: number): number {
  return (seed * 5 + 1) & 0xFF;
}

/** `count` 番目に続けて受けたときの点（上限 90）。 */
function pointsFor(inRow: number): number {
  return Math.min(inRow, 9) * 10;
}

/** `plan` の順に、受け皿を星の列（true）か隣の列（false）へ動かして、星を着かせる。着くごとの結果を返す。 */
function play(game: Game, plan: readonly boolean[]): ('frame' | 'over')[] {
  return plan.map((catchIt) => {
    aim(game, catchIt);
    return untilLanded(game);
  });
}

/** 10 個の星を、どれも 9 個目まで「frame」、10 個目で「over」になる結果の並び。 */
const TEN_STARS = [...Array.from({ length: 9 }, () => 'frame'), 'over'];

describe('流れ星キャッチ: 始める前', () => {
  it('画面の中央に星を 1 つ描いて、A を待つ（LED と 7 セグメントは消えたまま）', async () => {
    const game = await boot();
    expect(runTo(game, ['WAITA'])).toBe('WAITA');
    expect(picture(game, 8, 24)).toEqual(STAR);
    expect(litDots(game)).toBe(STAR_DOTS);
    for (let count = 0; count < 5000; count++) {
      step(game);
    }
    expect(litDots(game)).toBe(STAR_DOTS);
    expect(game.board.leds.value).toBe(0x00);
    expect(segments(game)).toEqual([0, 0, 0, 0]);
    expect(game.board.cpu.getState().SP).toBe(0x0000);
  });

  it('待っているあいだ、乱数の種が進む。待った長さで、最初の星の列が変わる', async () => {
    const columns: number[] = [];
    for (const waitLoops of [0, 3, 40, 200]) {
      const game = await boot();
      runTo(game, ['WAITA']);
      for (let loop = 0; loop < waitLoops; loop++) {
        runTo(game, ['WAITA']);
      }
      expect(variable(game, 'SEED')).toBe(waitLoops);
      start(game);
      // A を見るまでに、もう 1 回進む。
      const seed = nextSeed(waitLoops + 1);
      expect(variable(game, 'SEED')).toBe(seed);
      expect(variable(game, 'STARX')).toBe(seed >> 4);
      columns.push(seed >> 4);
    }
    expect(columns).toEqual([0, 1, 12, 14]);
  });

  it('A でないキーでは始まらない', async () => {
    const game = await boot();
    game.board.keys.setValue(0xFF & ~KEY_A);
    for (let count = 0; count < 3000; count++) {
      step(game);
    }
    expect(litDots(game)).toBe(STAR_DOTS);
    expect(game.board.leds.value).toBe(0x00);
  });
});

describe('流れ星キャッチ: 始める', () => {
  it('画面を消し、受け皿を下の中央に描き、点 0000、LED 3 つ。数は 0', async () => {
    const game = await boot();
    start(game);
    expect(picture(game, 8, DISHY)).toEqual(DISH);
    expect(litDots(game)).toBe(DISH_DOTS);
    expect(segments(game)).toEqual(shown(0));
    expect(game.board.leds.value).toBe(0x07);
    expect(variable(game, 'DISHX')).toBe(8);
    expect(variable(game, 'SPEED')).toBe(SLOW);
    expect(variable(game, 'LIVES')).toBe(0x07);
    expect(variable(game, 'STARY')).toBe(0);
    expect(variable(game, 'STARX')).toBe(0);
    for (const name of ['COMBO', 'COOL', 'CAUGHT', 'STARS'] as const) {
      expect(variable(game, name), name).toBe(0);
    }
    expect(points(game)).toBe(0);
    // スタックは空（呼び出しから戻っている）。
    expect(game.board.cpu.getState().SP).toBe(0x0000);
  });

  it('始めるとき、画面の全部（1,024 バイト）を消す', async () => {
    const game = await boot();
    runTo(game, ['WAITA']);
    for (let offset = 0; offset < SCREEN_SIZE; offset++) {
      game.board.memory.write(SCREEN_START + offset, 0xFF);
    }
    game.board.memory.write(SCREEN_START - 1, 0xAA);
    game.board.memory.write(SCREEN_START + SCREEN_SIZE, 0xAA);
    start(game);
    expect(litDots(game)).toBe(DISH_DOTS);
    expect(peek(game, SCREEN_START)).toBe(0x00);
    expect(peek(game, SCREEN_START + SCREEN_SIZE - 1)).toBe(0x00);
    // 画面のすぐ前とすぐ後ろは、画面ではない（消さない）。
    expect(peek(game, SCREEN_START - 1)).toBe(0xAA);
    expect(peek(game, SCREEN_START + SCREEN_SIZE)).toBe(0xAA);
  });

  it('1 回遊び終えるまで、変数・画面・スタックのほかには書かない。スタックは一番上の 16 バイトまで', async () => {
    const game = await boot();
    start(game);
    // 受ける・のがすを交互に。3 つめをのがす 6 個目で終わる（終わらなければ、10 個までで失敗にする）。
    const landed: string[] = [];
    for (let star = 1; star <= 10 && landed.at(-1) !== 'over'; star++) {
      landed.push(untilLandedAiming(game, star % 2 === 1));
    }
    expect(landed).toEqual(['frame', 'frame', 'frame', 'frame', 'frame', 'over']);
    expect(game.board.cpu.pc).toBe(addressOf(game, 'WAITA'));
    // 命令ごとの書き込みを見る（書いてから 0 に戻したもの・0 を書いたものも数える）。
    expect(game.strayWrites).toEqual([]);
    expect(game.lowestSp).toBeGreaterThanOrEqual(0xFFF0);
  });

  it('変数の番地は、設計（SC-3 (f)）の表のとおり', () => {
    expect(VARS).toEqual({
      DISHX: 0x4000,
      STARX: 0x4001,
      STARY: 0x4002,
      COMBO: 0x4003,
      LIVES: 0x4004,
      SPEED: 0x4005,
      COOL: 0x4006,
      SEED: 0x4007,
      CAUGHT: 0x4008,
      STARS: 0x4009,
      SCORE: 0x400A,
    });
  });

  /** 受け皿を狙って動かしてから、星が着くまで進める。 */
  function untilLandedAiming(game: Game, catchIt: boolean): 'frame' | 'over' {
    aim(game, catchIt);
    return untilLanded(game);
  }
});

describe('流れ星キャッチ: 星', () => {
  it('1 フレームに 1 点ずつ落ち、跡を残さない', async () => {
    const game = await boot();
    start(game);
    for (let row = 1; row < LANDY; row++) {
      expect(frame(game)).toBe('frame');
      expect(variable(game, 'STARY')).toBe(row);
      expect(picture(game, 0, row), `row ${row}`).toEqual(STAR);
      expect(litDots(game), `row ${row}`).toBe(DISH_DOTS + STAR_DOTS);
    }
    // いちばん下では、星の下の端が受け皿のすぐ上の行。
    expect(LANDY - 1 + 7).toBe(DISHY - 1);
  });

  it('のがすと、効果の後に受け皿だけが残り、LED が 1 つ減り、次の星が上から出る。点は変わらない', async () => {
    const game = await boot();
    start(game);
    // 受け皿の行（星のすぐ下）に印を置く。星と効果を消すときに、ここへは触れない。
    const below = screenAddressOf(0, DISHY);
    game.board.memory.write(below, 0xFF);
    expect(untilLanded(game)).toBe('frame');
    expect(peek(game, below)).toBe(0xFF);
    game.board.memory.write(below, 0x00);
    expect(game.board.leds.value).toBe(0x03);
    expect(variable(game, 'LIVES')).toBe(0x03);
    expect(litDots(game)).toBe(DISH_DOTS);
    expect(segments(game)).toEqual(shown(0));
    expect(variable(game, 'SPEED')).toBe(SLOW);
    expect(variable(game, 'STARS')).toBe(0x01);
    expect(variable(game, 'CAUGHT')).toBe(0x00);
    expect(variable(game, 'COMBO')).toBe(0);
    expect(variable(game, 'STARX')).toBe(1);
    frames(game, 1);
    expect(picture(game, 1, 1)).toEqual(STAR);
  });

  it('受けると、効果の後に受け皿だけが残り、10 点。LED は変わらず、次の星は STEP だけ速くなる', async () => {
    const game = await boot();
    start(game);
    moveDishTo(game, 0);
    expect(untilLanded(game)).toBe('frame');
    expect(points(game)).toBe(10);
    expect(segments(game)).toEqual(shown(10));
    expect(game.board.leds.value).toBe(0x07);
    expect(variable(game, 'SPEED')).toBe(SLOW - STEP);
    expect(variable(game, 'CAUGHT')).toBe(0x01);
    expect(variable(game, 'STARS')).toBe(0x01);
    expect(variable(game, 'COMBO')).toBe(1);
    expect(picture(game, 0, DISHY)).toEqual(DISH);
    expect(litDots(game)).toBe(DISH_DOTS);
  });

  it('となりの列では受けられない', async () => {
    const game = await boot();
    start(game);
    moveDishTo(game, 1);
    expect(untilLanded(game)).toBe('frame');
    expect(points(game)).toBe(0);
    expect(variable(game, 'CAUGHT')).toBe(0x00);
    expect(game.board.leds.value).toBe(0x03);
  });

  it('どの星も、すぐに動けば受けられる（端から端までが、星が落ちる時間に間に合う）', () => {
    expect(15 * (REST + 1)).toBeLessThan(LANDY - 1);
  });
});

describe('流れ星キャッチ: 点と数', () => {
  it('10 個を続けて受ける: 列は乱数の決まりどおり、点は +10・+20・…・+90 で止まり、速さは STEP ずつ。10 個目で終わる', async () => {
    const game = await boot();
    start(game);
    let seed = variable(game, 'SEED');
    let total = 0;
    for (let caught = 1; caught <= 10; caught++) {
      expect(variable(game, 'STARX'), `star ${caught}`).toBe(seed >> 4);
      moveDishTo(game, seed >> 4);
      total += pointsFor(caught);
      if (caught < 10) {
        expect(untilLanded(game)).toBe('frame');
      } else {
        // 10 個目の効果: ★10/10、+90、LED 8 つ。その後に、終わりの画面へ進む。
        untilPause(game);
        expect(pictures(game, 5, 0, 6)).toEqual(countLine(10, 10));
        const from = Math.min(Math.max(variable(game, 'DISHX') - 1, 0), 13);
        expect(pictures(game, from, EFFECT_ROW - 8, 3)).toEqual([glyph(CHARS.PLUS), glyph(9), glyph(0)]);
        expect(game.board.leds.value).toBe(0xFF);
        expect(runTo(game, ['FRAME', 'WAITA'], { shrink: true })).toBe('WAITA');
      }
      expect(points(game), `star ${caught}`).toBe(total);
      expect(segments(game), `star ${caught}`).toEqual(shown(total));
      expect(variable(game, 'COMBO')).toBe(Math.min(caught, 9));
      expect(variable(game, 'CAUGHT')).toBe(Number.parseInt(String(caught), 16));
      expect(variable(game, 'STARS')).toBe(Number.parseInt(String(caught), 16));
      expect(variable(game, 'SPEED')).toBe(SLOW - STEP * caught);
      seed = nextSeed(seed);
      if (caught < 10) {
        expect(variable(game, 'SEED')).toBe(seed);
      }
    }
    expect(total).toBe(540);
    expect(game.board.leds.value).toBe(0x07);
    // 終わりの画面: ★10/10・PT0540（受けた数の十の位も出る）。ほかには何も無い。
    expect(pictures(game, 5, 16, 6)).toEqual(countLine(10, 10));
    expect(pictures(game, 5, 32, 6)).toEqual(pointsLine(540));
    expect(litDots(game)).toBe(dotsOf(countLine(10, 10).flat()) + dotsOf(pointsLine(540).flat()));
    expect(game.board.cpu.getState().SP).toBe(0x0000);
  });

  it('のがすと、続けた数が 0 に戻り、次に受けると +10 から', async () => {
    const game = await boot();
    start(game);
    const totals: number[] = [];
    const combos: number[] = [];
    for (const catchIt of [true, true, false, true]) {
      aim(game, catchIt);
      expect(untilLanded(game)).toBe('frame');
      totals.push(points(game));
      combos.push(variable(game, 'COMBO'));
    }
    expect(totals).toEqual([10, 30, 30, 40]);
    expect(combos).toEqual([1, 2, 0, 1]);
    expect(variable(game, 'CAUGHT')).toBe(0x03);
    expect(variable(game, 'STARS')).toBe(0x04);
    expect(game.board.leds.value).toBe(0x03);
  });

  it('合計は 10 進の 4 桁で繰り上がる（0960 + 40 = 1000）', async () => {
    const game = await boot();
    start(game);
    game.board.memory.write(VARS.SCORE, 0x60);
    game.board.memory.write(VARS.SCORE + 1, 0x09);
    game.board.memory.write(VARS.COMBO, 3);
    moveDishTo(game, 0);
    expect(untilLanded(game)).toBe('frame');
    expect(peek(game, VARS.SCORE)).toBe(0x00);
    expect(peek(game, VARS.SCORE + 1)).toBe(0x10);
    expect(segments(game)).toEqual(shown(1000));
  });

  it('受けた数・星の数は 10 進で数える（09 の次は 10）', async () => {
    const game = await boot();
    start(game);
    game.board.memory.write(VARS.CAUGHT, 0x09);
    game.board.memory.write(VARS.STARS, 0x08);
    moveDishTo(game, 0);
    expect(untilLanded(game)).toBe('frame');
    expect(variable(game, 'CAUGHT')).toBe(0x10);
    expect(variable(game, 'STARS')).toBe(0x09);
  });
});

describe('流れ星キャッチ: 効果', () => {
  it('受けたとき: 上に「★ 受けた数 / 星の数」、受け皿の上にきらめき、その上に「+10」。LED は 8 つとも点く', async () => {
    const game = await boot();
    start(game);
    moveDishTo(game, 0);
    untilPause(game);
    expect(game.board.cpu.getState().B).toBe(HOLD);
    expect(pictures(game, 5, 0, 6)).toEqual(countLine(1, 1));
    expect(picture(game, 0, EFFECT_ROW)).toEqual(SPARK);
    expect(pictures(game, 0, EFFECT_ROW - 8, 3)).toEqual([glyph(CHARS.PLUS), glyph(1), glyph(0)]);
    expect(picture(game, 0, DISHY)).toEqual(DISH);
    expect(game.board.leds.value).toBe(0xFF);
    // 点と 7 セグメントは、止まる前に出し直している。
    expect(segments(game)).toEqual(shown(10));
    // 画面には、受け皿と効果だけ。
    const effectDots = dotsOf(countLine(1, 1).flat()) + dotsOf(SPARK) + dotsOf([glyph(CHARS.PLUS), glyph(1), glyph(0)].flat());
    expect(litDots(game)).toBe(DISH_DOTS + effectDots);

    expect(runTo(game, ['NEXT'], { shrink: true })).toBe('NEXT');
    expect(game.board.leds.value).toBe(0xFF);
    expect(runTo(game, ['FRAME'], { shrink: true })).toBe('FRAME');
    expect(game.board.leds.value).toBe(0x07);
    expect(litDots(game)).toBe(DISH_DOTS);
  });

  it('続けて受けると、点の文字が増える（+20）。数は 2 桁ずつ', async () => {
    const game = await boot();
    start(game);
    aim(game, true);
    expect(untilLanded(game)).toBe('frame');
    aim(game, true);
    untilPause(game);
    const column = variable(game, 'DISHX');
    expect(pictures(game, 5, 0, 6)).toEqual(countLine(2, 2));
    const from = Math.min(Math.max(column - 1, 0), 13);
    expect(pictures(game, from, EFFECT_ROW - 8, 3)).toEqual([glyph(CHARS.PLUS), glyph(2), glyph(0)]);
  });

  it.each([
    [0, 0],
    [1, 0],
    [8, 7],
    [14, 13],
    [15, 13],
  ])('受け皿が列 %i のとき、点の文字は列 %i から（画面の端では、内側へずらす）', async (column, from) => {
    const game = await boot();
    start(game);
    // 最初の星を、受け皿を動かす先の列に落とす（星はまだ描かれていない）。
    game.board.memory.write(VARS.STARX, column);
    moveDishTo(game, column);
    untilPause(game);
    expect(picture(game, column, EFFECT_ROW)).toEqual(SPARK);
    expect(pictures(game, from, EFFECT_ROW - 8, 3)).toEqual([glyph(CHARS.PLUS), glyph(1), glyph(0)]);
  });

  it('のがしたとき: 上に数、着いた所に割れた星。画面が 4 回反転し、消える LED が反転に合わせて点滅する', async () => {
    const game = await boot();
    start(game);
    moveDishTo(game, 1); // 星は列 0
    const seen: { inverted: boolean; leds: number; b: number }[] = [];
    for (let flash = 0; flash < 4; flash++) {
      untilPause(game);
      // 反転しているかを、受け皿の行のいちばん右のバイト（ふだんは 0）で見る。
      const inverted = peek(game, screenAddressOf(15 * 8, DISHY)) === 0xFF;
      seen.push({ inverted, leds: game.board.leds.value, b: game.board.cpu.getState().B });
    }
    expect(seen).toEqual([
      { inverted: true, leds: 0x03, b: BLINK },
      { inverted: false, leds: 0x07, b: BLINK },
      { inverted: true, leds: 0x03, b: BLINK },
      { inverted: false, leds: 0x07, b: BLINK },
    ]);
    // 反転していないときの画面: 数・割れた星・受け皿だけ。
    expect(pictures(game, 5, 0, 6)).toEqual(countLine(0, 1));
    expect(picture(game, 0, EFFECT_ROW)).toEqual(BROKEN);
    expect(picture(game, 1, DISHY)).toEqual(DISH);
    expect(litDots(game)).toBe(DISH_DOTS + dotsOf(countLine(0, 1).flat()) + dotsOf(BROKEN));

    expect(runTo(game, ['FRAME'], { shrink: true })).toBe('FRAME');
    expect(game.board.leds.value).toBe(0x03);
    expect(litDots(game)).toBe(DISH_DOTS);
  });

  it('反転は、画面の 1,024 バイトだけを、点の 1 つずつまで裏返す', async () => {
    const game = await boot();
    start(game);
    moveDishTo(game, 1);
    game.board.memory.write(SCREEN_START - 1, 0xAA);
    game.board.memory.write(SCREEN_START + SCREEN_SIZE, 0x55);
    expect(runTo(game, ['FLIP'], { shrink: true })).toBe('FLIP');
    // 1 回目の反転の前（数・割れた星・受け皿）と、後を比べる。
    const normal = screenBytes(game);
    untilPause(game);
    expect(screenBytes(game)).toEqual(normal.map((byte) => ~byte & 0xFF));
    // 画面のすぐ前とすぐ後ろは、画面ではない（裏返さない）。
    expect(peek(game, SCREEN_START - 1)).toBe(0xAA);
    expect(peek(game, SCREEN_START + SCREEN_SIZE)).toBe(0x55);
    // 2 回目の反転で、元に戻る。
    untilPause(game);
    expect(screenBytes(game)).toEqual(normal);
  });

  it('止まっている長さは、受けたとき約 0.33 秒、のがしたとき約 0.6 秒（4 MHz）。今の速さに依らない', async () => {
    const lengths: Record<string, number[]> = { catch: [], miss: [] };
    for (const speed of [SLOW, SLOW - STEP * 9]) {
      for (const catchIt of [true, false]) {
        const game = await boot();
        start(game);
        aim(game, catchIt);
        game.board.memory.write(VARS.SPEED, speed);
        expect(runTo(game, [catchIt ? 'CATCH' : 'MISS'], { shrink: true })).toBe(catchIt ? 'CATCH' : 'MISS');
        const before = game.tStates;
        expect(runTo(game, ['NEXT'], { maxSteps: 1_000_000 })).toBe('NEXT');
        lengths[catchIt ? 'catch' : 'miss']?.push((game.tStates - before) / 4_000_000);
      }
    }
    const [catchSlow = 0, catchFast = 0] = lengths.catch ?? [];
    const [missSlow = 0, missFast = 0] = lengths.miss ?? [];
    expect(catchSlow).toBeGreaterThan(0.32);
    expect(catchSlow).toBeLessThan(0.35);
    expect(missSlow).toBeGreaterThan(0.57);
    expect(missSlow).toBeLessThan(0.61);
    // 速さが変わっても、止まる長さは変わらない。
    expect(catchFast).toBe(catchSlow);
    expect(missFast).toBe(missSlow);
    expect(HOLD).toBe(10);
    expect(BLINK * 4).toBe(16);
  });

  it.each([
    ['受けた', true, 1],
    ['のがした', false, 4],
  ])('%sときの止まる間は、キーを押しても読まない（受け皿・休み・乱数の種が変わらない）', async (_name, catchIt, pauses) => {
    const game = await boot();
    start(game);
    aim(game, catchIt);
    frames(game, REST);
    expect(variable(game, 'COOL')).toBe(0);
    expect(runTo(game, [catchIt ? 'CATCH' : 'MISS'], { shrink: true })).toBe(catchIt ? 'CATCH' : 'MISS');
    const kept = () => ({ dish: variable(game, 'DISHX'), cool: variable(game, 'COOL'), seed: variable(game, 'SEED') });
    const before = kept();
    const reads = game.keyReads;
    // 画面の内側へ向かうキーを押したままにする（読めば、受け皿が動く）。
    const inward = before.dish < 8 ? KEY_RIGHT : KEY_LEFT;
    game.board.keys.setValue(inward);
    for (let pause = 0; pause < pauses; pause++) {
      untilPause(game);
      expect(kept(), `pause ${pause + 1}`).toEqual(before);
    }
    expect(runTo(game, ['NEXT'], { shrink: true })).toBe('NEXT');
    expect(kept()).toEqual(before);
    expect(game.keyReads).toBe(reads);
    // 効果の後は、すぐに動ける。
    expect(runTo(game, ['FRAME'], { shrink: true })).toBe('FRAME');
    expect(frame(game)).toBe('frame');
    expect(variable(game, 'DISHX')).toBe(before.dish + (inward === KEY_RIGHT ? 1 : -1));
    expect(game.keyReads).toBe(reads + 1);
  });

  it('2 つめ・3 つめをのがしたときも、消える LED が反転に合わせて点滅し、最後は残りの数になる', async () => {
    const game = await boot();
    start(game);
    const blinks: number[][] = [];
    const after: number[] = [];
    for (let miss = 1; miss <= 3; miss++) {
      aim(game, false);
      const seen: number[] = [];
      for (let flash = 0; flash < 4; flash++) {
        untilPause(game);
        seen.push(game.board.leds.value);
      }
      blinks.push(seen);
      expect(runTo(game, ['FRAME', 'WAITA'], { shrink: true })).toBe(miss < 3 ? 'FRAME' : 'WAITA');
      after.push(game.board.leds.value);
    }
    expect(blinks).toEqual([
      [0x03, 0x07, 0x03, 0x07],
      [0x01, 0x03, 0x01, 0x03],
      [0x00, 0x01, 0x00, 0x01],
    ]);
    expect(after).toEqual([0x03, 0x01, 0x00]);
  });

  it('文字の表: ソースの 14 文字は、テストが点の並びで持つ形と同じ。どれも違う形で、下の 1 行と、左の 1 列・右の 2 列が空（並べても、くっつかない）', async () => {
    const game = await boot();
    const font = Array.from({ length: 14 }, (_, index) => glyph(index));
    expect(Array.from({ length: 14 }, (_, index) => romGlyph(game, index))).toEqual(font);
    // 表の次は、7 セグメントの形の表（14 文字で終わる）。
    expect(addressOf(game, 'DIGITS')).toBe(addressOf(game, 'FONT') + 14 * 8);
    expect([CHARS.SLASH, CHARS.PLUS, CHARS.P, CHARS.T]).toEqual([10, 11, 12, 13]);
    expect(new Set(font.map((rows) => rows.join(','))).size).toBe(14);
    for (const [index, rows] of font.entries()) {
      expect(rows[7], `char ${index}`).toBe(0x00);
      expect(rows.every((byte) => (byte & 0x83) === 0), `char ${index}`).toBe(true);
      expect(dotsOf(rows), `char ${index}`).toBeGreaterThan(0);
    }
  });
});

describe('流れ星キャッチ: 終わりと、やり直し', () => {
  /** 1 個受けてから 2 個のがし、1 個受けて、もう 1 個のがして終わる（列の並びは 0・1・9・0・4）。 */
  async function playedOut(): Promise<Game> {
    const game = await boot();
    start(game);
    moveDishTo(game, 0);
    expect(untilLanded(game)).toBe('frame'); // 列 0: 受ける
    expect(untilLanded(game)).toBe('frame'); // 列 1: のがす
    expect(untilLanded(game)).toBe('frame'); // 列 9: のがす
    expect(untilLanded(game)).toBe('frame'); // 列 0: 受ける
    expect(game.board.leds.value).toBe(0x01);
    expect(untilLanded(game)).toBe('over'); // 列 4: のがす
    return game;
  }

  it('3 個のがすと終わる: 画面に「★ 受けた数 / 星の数」と「PT 合計」を出して A を待つ。7 セグメントと LED はそのまま', async () => {
    const game = await playedOut();
    expect(game.board.leds.value).toBe(0x00);
    expect(segments(game)).toEqual(shown(20));
    expect(pictures(game, 5, 16, 6)).toEqual(countLine(2, 5));
    expect(pictures(game, 5, 32, 6)).toEqual(pointsLine(20));
    // ほかには何も無い（中央の星も、受け皿も）。
    const lineDots = dotsOf(countLine(2, 5).flat()) + dotsOf(pointsLine(20).flat());
    expect(litDots(game)).toBe(lineDots);
    // 呼び出しの途中から来たので、スタックを空にし直している。
    expect(game.board.cpu.getState().SP).toBe(0x0000);
    const seed = variable(game, 'SEED');
    for (let count = 0; count < 3000; count++) {
      step(game);
    }
    expect(litDots(game)).toBe(lineDots);
    // 待っているあいだ、乱数の種が進む。
    expect(variable(game, 'SEED')).not.toBe(seed);
  });

  it('星が 10 個着くと終わる（のがしが 3 個に届かなくても）', async () => {
    const game = await boot();
    start(game);
    const plan = [true, false, true, true, false, true, true, true, true, true];
    for (const [index, catchIt] of plan.entries()) {
      aim(game, catchIt);
      expect(untilLanded(game), `star ${index + 1}`).toBe(index < 9 ? 'frame' : 'over');
    }
    // 点: 10・(のがす)・10・20・(のがす)・10・20・30・40・50。
    expect(points(game)).toBe(190);
    expect(game.board.leds.value).toBe(0x01);
    expect(pictures(game, 5, 16, 6)).toEqual(countLine(8, 10));
    expect(pictures(game, 5, 32, 6)).toEqual(pointsLine(190));
    expect(variable(game, 'STARS')).toBe(ROUND);
  });

  it('9 個受けて 10 個目をのがすと、残りがあっても終わる（★09/10・PT0450・LED 2 つ）', async () => {
    const game = await boot();
    start(game);
    expect(play(game, [...Array.from({ length: 9 }, () => true), false])).toEqual(TEN_STARS);
    expect(game.board.leds.value).toBe(0x03);
    expect(points(game)).toBe(450);
    expect(pictures(game, 5, 16, 6)).toEqual(countLine(9, 10));
    expect(pictures(game, 5, 32, 6)).toEqual(pointsLine(450));
    expect(game.board.cpu.getState().SP).toBe(0x0000);
  });

  it('7 個受けて 3 個のがし、10 個目が 3 つめのときも、終わりの画面は 1 つ（★07/10・PT0280・LED 0）', async () => {
    const game = await boot();
    start(game);
    expect(play(game, [...Array.from({ length: 7 }, () => true), false, false, false])).toEqual(TEN_STARS);
    expect(game.board.leds.value).toBe(0x00);
    expect(points(game)).toBe(280);
    expect(variable(game, 'STARS')).toBe(ROUND);
    expect(pictures(game, 5, 16, 6)).toEqual(countLine(7, 10));
    expect(pictures(game, 5, 32, 6)).toEqual(pointsLine(280));
    expect(litDots(game)).toBe(dotsOf(countLine(7, 10).flat()) + dotsOf(pointsLine(280).flat()));
    expect(game.board.cpu.getState().SP).toBe(0x0000);
  });

  it('全部受けて終わった後に A で始めると、点の上の 2 桁・続けた数も 0 に戻り、最初に受けると +10', async () => {
    const game = await boot();
    start(game);
    expect(play(game, Array.from({ length: 10 }, () => true))).toEqual(TEN_STARS);
    expect(points(game)).toBe(540);
    expect(variable(game, 'COMBO')).toBe(9);
    start(game);
    expect(peek(game, VARS.SCORE)).toBe(0x00);
    expect(peek(game, VARS.SCORE + 1)).toBe(0x00);
    for (const name of ['COMBO', 'CAUGHT', 'STARS', 'COOL'] as const) {
      expect(variable(game, name), name).toBe(0);
    }
    expect(segments(game)).toEqual(shown(0));
    expect(variable(game, 'SPEED')).toBe(SLOW);
    expect(game.board.leds.value).toBe(0x07);
    expect(play(game, [true])).toEqual(['frame']);
    expect(points(game)).toBe(10);
    expect(variable(game, 'COMBO')).toBe(1);
  });

  it('もう一度 A で、新しいゲーム（画面は受け皿だけ、点 0000、LED 3 つ、数と速さは最初に戻る）', async () => {
    const game = await playedOut();
    start(game);
    expect(litDots(game)).toBe(DISH_DOTS);
    expect(picture(game, 8, DISHY)).toEqual(DISH);
    expect(segments(game)).toEqual(shown(0));
    expect(game.board.leds.value).toBe(0x07);
    expect(variable(game, 'SPEED')).toBe(SLOW);
    for (const name of ['COMBO', 'COOL', 'CAUGHT', 'STARS'] as const) {
      expect(variable(game, name), name).toBe(0);
    }
    expect(points(game)).toBe(0);
    frames(game, 3);
    expect(picture(game, variable(game, 'STARX'), 3)).toEqual(STAR);
  });

  it('受け皿を動かした直後に終わっても、次のゲームでは、最初のフレームから動ける', async () => {
    const game = await boot();
    start(game);
    game.board.memory.write(VARS.LIVES, 0x01); // 次にのがすと終わり
    frames(game, LANDY - 4);
    // 最後の 4 フレームで、左へ 2 列（4 フレーム目に動いた直後に、星が着く）。
    game.board.keys.setValue(KEY_LEFT);
    frames(game, 3);
    expect(frame(game)).toBe('over');
    expect(variable(game, 'DISHX')).toBe(6);
    expect(variable(game, 'COOL')).toBe(REST);

    game.board.keys.setValue(KEY_A | KEY_LEFT);
    expect(runTo(game, ['FRAME'])).toBe('FRAME');
    expect(variable(game, 'COOL')).toBe(0);
    game.board.keys.setValue(KEY_LEFT);
    expect(frame(game)).toBe('frame');
    expect(variable(game, 'DISHX')).toBe(7);
  });
});

describe('流れ星キャッチ: 受け皿', () => {
  /** キーを押したまま `count` フレーム進め、フレームごとの受け皿の列を返す。 */
  function columnsWhile(game: Game, keys: number, count: number): number[] {
    game.board.keys.setValue(keys);
    const columns: number[] = [];
    for (let index = 0; index < count; index++) {
      expect(frame(game)).toBe('frame');
      columns.push(variable(game, 'DISHX'));
      // 画面の受け皿は、いつも変数の列にある。
      expect(picture(game, variable(game, 'DISHX'), DISHY)).toEqual(DISH);
      expect(litDots(game, DISHY)).toBe(DISH_DOTS);
    }
    game.board.keys.setValue(0x00);
    return columns;
  }

  it('左を押しているあいだ、3 フレームに 1 列ずつ左へ動く', async () => {
    const game = await boot();
    start(game);
    expect(columnsWhile(game, KEY_LEFT, 7)).toEqual([7, 7, 7, 6, 6, 6, 5]);
  });

  it('右も同じ。左端・右端で止まる', async () => {
    const game = await boot();
    start(game);
    game.board.memory.write(VARS.LIVES, 0xFF); // 端まで動くあいだに、ゲームが終わらないように
    expect(columnsWhile(game, KEY_RIGHT, 7)).toEqual([9, 9, 9, 10, 10, 10, 11]);
    const right = columnsWhile(game, KEY_RIGHT, 30);
    expect(right.at(-1)).toBe(15);
    expect(Math.max(...right)).toBe(15);
    const left = columnsWhile(game, KEY_LEFT, 60);
    expect(left.at(-1)).toBe(0);
    expect(Math.min(...left)).toBe(0);
  });

  it('1 フレームだけ押すと、1 列だけ動く。押さなければ動かない', async () => {
    const game = await boot();
    start(game);
    expect(columnsWhile(game, 0x00, 5)).toEqual([8, 8, 8, 8, 8]);
    expect(columnsWhile(game, KEY_LEFT, 1)).toEqual([7]);
    expect(columnsWhile(game, 0x00, 6)).toEqual([7, 7, 7, 7, 7, 7]);
    expect(columnsWhile(game, KEY_RIGHT, 1)).toEqual([8]);
  });

  it('左右を一緒に押すと動かない。ほかのキー（上・下・B・C・D）では動かない', async () => {
    const game = await boot();
    start(game);
    expect(columnsWhile(game, KEY_LEFT | KEY_RIGHT, 5)).toEqual([8, 8, 8, 8, 8]);
    expect(columnsWhile(game, 0xFF & ~(KEY_LEFT | KEY_RIGHT), 5)).toEqual([8, 8, 8, 8, 8]);
    // ほかのキーと一緒でも、左右が両方なら動かない。
    expect(columnsWhile(game, 0xFF, 5)).toEqual([8, 8, 8, 8, 8]);
  });

  it.each([
    ['左の端', 0, KEY_RIGHT, 1],
    ['右の端', 15, KEY_LEFT, 14],
  ])('%s にいても、左右を一緒に押すと動かない（動いた後の休みにも入らない）', async (_name, edge, inward, next) => {
    const game = await boot();
    start(game);
    game.board.memory.write(VARS.LIVES, 0xFF); // 端まで動くあいだに、ゲームが終わらないように
    moveDishTo(game, edge);
    expect(columnsWhile(game, 0x00, REST)).toEqual(Array.from({ length: REST }, () => edge));
    expect(variable(game, 'COOL')).toBe(0);

    expect(columnsWhile(game, KEY_LEFT | KEY_RIGHT, 4)).toEqual([edge, edge, edge, edge]);
    expect(variable(game, 'COOL')).toBe(0);
    // ほかのキー（A など）が一緒でも、左右が両方なら動かない。
    expect(columnsWhile(game, KEY_LEFT | KEY_RIGHT | KEY_A, 2)).toEqual([edge, edge]);
    expect(columnsWhile(game, 0xFF, 2)).toEqual([edge, edge]);
    expect(variable(game, 'COOL')).toBe(0);
    // 休みに入っていないので、次のフレームですぐ動ける。
    expect(columnsWhile(game, inward, 1)).toEqual([next]);
  });

  it('動く途中のどの命令の後でも、受け皿は画面から消えない（新しい場所に描いてから、古いほうを消す）', async () => {
    const game = await boot();
    start(game);
    game.board.keys.setValue(KEY_LEFT);
    let fewest = Number.POSITIVE_INFINITY;
    let most = 0;
    // 命令の数に上限を置く（ゲームを壊したときに、テストが終わらなくならないように）。
    for (let steps = 0; steps < 10_000 && runToStep(game, 'WAIT'); steps++) {
      const dots = litDots(game, DISHY);
      fewest = Math.min(fewest, dots);
      most = Math.max(most, dots);
    }
    expect(game.board.cpu.pc).toBe(addressOf(game, 'WAIT'));
    expect(variable(game, 'DISHX')).toBe(7);
    expect(fewest).toBe(DISH_DOTS);
    expect(most).toBe(DISH_DOTS * 2);
  });

  /** 1 命令進める。PC が `label` に着いたら false。 */
  function runToStep(game: Game, label: string): boolean {
    step(game);
    return game.board.cpu.pc !== addressOf(game, label);
  }
});

describe('流れ星キャッチ: 速さ', () => {
  /** 待ちを縮めずに 1 フレーム進め、かかった T ステート数を返す。 */
  function realFrame(game: Game): number {
    const before = game.tStates;
    expect(frame(game, true)).toBe('frame');
    return game.tStates - before;
  }

  it('最初は 1 フレームが 4 MHz で約 1/30 秒。9 個受けた後（10 個目の星）は約 1/53 秒', async () => {
    const game = await boot();
    start(game);
    const slow = realFrame(game);
    expect(4_000_000 / slow).toBeGreaterThan(29);
    expect(4_000_000 / slow).toBeLessThan(31);
    game.board.memory.write(VARS.SPEED, SLOW - STEP * 9);
    const fast = realFrame(game);
    expect(4_000_000 / fast).toBeGreaterThan(52);
    expect(4_000_000 / fast).toBeLessThan(55);
  });
});

describe('流れ星キャッチ: 履歴', () => {
  it('巻き戻すと、画面・点・LED・キーが、その時点に戻る。進め直すと、同じ動きをなぞる', async () => {
    const game = await boot(60_000);
    const { board } = game;
    start(game);
    const startPosition = board.history.position;
    const atStart = { screen: screenBytes(game), leds: board.leds.value, digits: segments(game) };
    // 待ちを縮めない（メモリとレジスタを外から書き換えない）で、左へ 1 列動かしながら 3 フレーム。
    board.keys.setValue(KEY_LEFT);
    for (let index = 0; index < 3; index++) {
      expect(frame(game, true)).toBe('frame');
    }
    const end = { screen: screenBytes(game), dish: variable(game, 'DISHX'), position: board.history.position };
    expect(end.dish).toBe(7);
    expect(end.screen).not.toEqual(atStart.screen);

    board.history.seek(startPosition);
    expect(screenBytes(game)).toEqual(atStart.screen);
    expect(board.leds.value).toBe(atStart.leds);
    expect(segments(game)).toEqual(atStart.digits);
    expect(variable(game, 'DISHX')).toBe(8);
    // 命令の合間のキーの変化は、直前の命令の記録に付く。この位置では、A を離し、左を押した後の状態。
    expect(board.keys.value).toBe(KEY_LEFT);
    // その 1 つ前は、まだ A を押している。
    board.history.seek(startPosition - 1);
    expect(board.keys.value).toBe(KEY_A);

    board.history.seek(end.position);
    expect(screenBytes(game)).toEqual(end.screen);
    expect(board.keys.value).toBe(KEY_LEFT);
  });

  /** 巻き戻しで比べるもの（画面・LED・7 セグメント・変数）。 */
  function seen(game: Game) {
    return {
      screen: screenBytes(game),
      leds: game.board.leds.value,
      digits: segments(game),
      variables: Object.fromEntries(Object.keys(VARS).map((name) => [name, variable(game, name as keyof typeof VARS)])),
      high: peek(game, VARS.SCORE + 1),
    };
  }

  it.each([
    ['受ける（点 0090 → 0100）', true],
    ['のがす（LED 0x07 → 0x03、画面の反転）', false],
  ])('星が着くところをまたいで巻き戻すと、点・LED・画面が戻る: %s', async (_name, caught) => {
    const game = await boot(400_000);
    const { board } = game;
    start(game);
    // 受け皿を星の列（受ける）か隣の列（のがす）へ動かし、着く 2 フレーム前まで、待ちを縮めて進める。
    aim(game, caught);
    for (let count = 0; count < LANDY && variable(game, 'STARY') < LANDY - 2; count++) {
      expect(frame(game)).toBe('frame');
    }
    expect(variable(game, 'STARY')).toBe(LANDY - 2);
    game.board.memory.write(VARS.SCORE, 0x90);
    const startPosition = board.history.position;
    const before = seen(game);
    expect(before.leds).toBe(0x07);
    // 変数を書いただけでは、7 セグメントは変わらない（SHOW が出し直すまで）。
    expect(before.digits).toEqual(shown(0));

    // ここからは、待ちを縮めない（メモリとレジスタを外から書き換えない）で、着くところをまたぐ 3 フレーム。
    // 2 フレーム目の途中、効果の始め（1 回目の PAUSE の呼び出し）の位置も覚えておく。
    expect(frame(game, true)).toBe('frame');
    expect(runTo(game, ['PAUSE'], { viaCall: true, maxSteps: 2_000_000 })).toBe('PAUSE');
    const midPosition = board.history.position;
    const mid = seen(game);
    expect(runTo(game, ['FRAME'], { maxSteps: 2_000_000 })).toBe('FRAME');
    expect(frame(game, true)).toBe('frame');
    const endPosition = board.history.position;
    const after = seen(game);
    if (caught) {
      expect(after.digits).toEqual(shown(100));
      expect(after.variables.SCORE).toBe(0x00);
      expect(after.high).toBe(0x01);
      expect(after.variables.SPEED).toBe(SLOW - STEP);
      expect(after.leds).toBe(0x07);
    } else {
      expect(after.leds).toBe(0x03);
      expect(after.variables.LIVES).toBe(0x03);
      expect(after.digits).toEqual(before.digits);
      expect(after.variables.SPEED).toBe(SLOW);
    }
    expect(after.variables.STARS).toBe(0x01);
    // 次の星が、上に出ている。
    expect(after.variables.STARY).toBeLessThan(3);
    expect(after.screen).not.toEqual(before.screen);

    board.history.seek(startPosition);
    expect(seen(game)).toEqual(before);
    board.history.seek(midPosition);
    expect(seen(game)).toEqual(mid);
    // 効果の途中: 受けたときは LED 8 つときらめき、のがしたときは、反転した画面（いちばん下の行が全部点く）と、消えた LED。
    if (caught) {
      expect(mid.leds).toBe(0xFF);
      expect(picture(game, variable(game, 'DISHX'), EFFECT_ROW)).toEqual(SPARK);
    } else {
      expect(mid.leds).toBe(0x03);
      expect(mid.screen.slice(63 * 16)).toEqual(Array.from({ length: 16 }, () => 0xFF));
    }
    board.history.seek(endPosition);
    expect(seen(game)).toEqual(after);

    // 1 命令ずつなぞり直しても、同じところに着く。
    board.history.seek(startPosition);
    for (let steps = startPosition; steps < endPosition; steps++) {
      board.step();
    }
    expect(board.history.position).toBe(endPosition);
    expect(board.history.isAtLatest).toBe(true);
    expect(seen(game)).toEqual(after);
  });
});
