import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import type { AssembledProgram } from '../../src/assembler';
import { Board, KEY_A, KEY_LEFT, KEY_RIGHT, SCREEN_SIZE, SCREEN_START, screenAddressOf } from '../../src/core';
import { SAMPLE_PROGRAMS } from '../../src/roms/samples';

// サンプル「流れ星キャッチ」（docs/architecture.md S3a-5）を、画面なしで動かして確かめる。
// キーを決めた順に置いて走らせ、画面（VRAM）・得点（7 セグメント）・残りの数（LED）を見る。
//
// 1 フレームの待ち（WAIT）は 1 万命令ほどあるので、時間を測るテストのほかは、待ちを 1 周に縮めて進める
// （待ちの入口で SPEED を 1 にし、待ちを出たら戻す。ゲームの動きは変わらない）。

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
const BLANK = [0, 0, 0, 0, 0, 0, 0, 0];
const DIGITS = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F];

function dotsOf(bytes: readonly number[]): number {
  return bytes.reduce((sum, byte) => sum + byte.toString(2).replaceAll('0', '').length, 0);
}
const STAR_DOTS = dotsOf(STAR);
const DISH_DOTS = dotsOf(DISH);

/** `NAME: EQU value` の値（ポート・定数・変数の番地）。 */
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
const FAST = equ('FAST');
const REST = equ('REST');
const VARS = {
  DISHX: equ('DISHX'),
  STARX: equ('STARX'),
  STARY: equ('STARY'),
  SCORE: equ('SCORE'),
  LIVES: equ('LIVES'),
  SPEED: equ('SPEED'),
  COOL: equ('COOL'),
  SEED: equ('SEED'),
} as const;

interface Game {
  readonly board: Board;
  readonly program: AssembledProgram;
  /** 進めた T ステート数の合計。 */
  tStates: number;
}

async function boot(historyCapacity?: number): Promise<Game> {
  const result = await assembler.assemble(SOURCE);
  if (!result.ok) {
    throw new Error(`Assemble failed: ${result.errors.map(({ line, message }) => `${line}: ${message}`).join(' / ')}`);
  }
  const board = new Board(historyCapacity === undefined ? {} : { historyCapacity });
  board.loadProgram({ segments: result.program.segments, entry: result.program.entry });
  return { board, program: result.program, tStates: 0 };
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
}

/** PC が `labels` のどれかに着くまで進める（少なくとも 1 命令）。着いたラベルを返す。 */
function runTo(game: Game, labels: readonly string[], maxSteps = 200_000): string {
  const targets = new Map(labels.map((label) => [addressOf(game, label), label]));
  for (let steps = 0; steps < maxSteps; steps++) {
    step(game);
    const reached = targets.get(game.board.cpu.pc);
    if (reached !== undefined) {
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

/** 画面の (column × 8, row) から、8 × 8 の絵を読む。 */
function picture(game: Game, column: number, row: number): number[] {
  return BLANK.map((_, index) => peek(game, screenAddressOf(column * 8, row + index)));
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

/** A を押して始め、最初のフレームの手前（FRAME）まで進める。A は離す。 */
function start(game: Game): void {
  game.board.keys.setValue(KEY_A);
  expect(runTo(game, ['FRAME'])).toBe('FRAME');
  game.board.keys.setValue(0x00);
}

/**
 * 1 フレーム進める（FRAME から、次の FRAME まで）。ゲームが終わったら `'over'`（WAITA に着く）。
 * `realWait` でなければ、待ちを 1 周に縮める。
 */
function frame(game: Game, realWait = false): 'frame' | 'over' {
  expect(game.board.cpu.pc).toBe(addressOf(game, 'FRAME'));
  if (runTo(game, ['WAIT', 'WAITA']) === 'WAITA') {
    return 'over';
  }
  if (realWait) {
    runTo(game, ['FRAME']);
    return 'frame';
  }
  const speed = variable(game, 'SPEED');
  game.board.memory.write(VARS.SPEED, 1);
  runTo(game, ['FRAME']);
  game.board.memory.write(VARS.SPEED, speed);
  return 'frame';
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

/** キーで受け皿を `column` まで動かす（そこで離す）。 */
function moveDishTo(game: Game, column: number): void {
  for (let count = 0; count < 16 * (REST + 1) + 1 && variable(game, 'DISHX') !== column; count++) {
    game.board.keys.setValue(variable(game, 'DISHX') > column ? KEY_LEFT : KEY_RIGHT);
    expect(frame(game)).toBe('frame');
  }
  game.board.keys.setValue(0x00);
  expect(variable(game, 'DISHX')).toBe(column);
}

/** 乱数の決まり（ソースの NEW と同じ）: 種 × 5 + 1、列は上位 4 ビット。 */
function nextSeed(seed: number): number {
  return (seed * 5 + 1) & 0xFF;
}

function score(game: Game): number[] {
  return game.board.sevenSegment.getState().digits.slice();
}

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
    expect(score(game)).toEqual([0, 0, 0, 0]);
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
  it('画面を消し、受け皿を下の中央に描き、得点 00、LED 3 つ', async () => {
    const game = await boot();
    start(game);
    expect(picture(game, 8, DISHY)).toEqual(DISH);
    expect(litDots(game)).toBe(DISH_DOTS);
    expect(score(game)).toEqual([0, 0, DIGITS[0], DIGITS[0]]);
    expect(game.board.leds.value).toBe(0x07);
    expect(variable(game, 'DISHX')).toBe(8);
    expect(variable(game, 'SPEED')).toBe(SLOW);
    expect(variable(game, 'LIVES')).toBe(0x07);
    expect(variable(game, 'STARY')).toBe(0);
    expect(variable(game, 'STARX')).toBe(0);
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

  it('画面の外（0xF000 より前・0xF400 から後ろ）には、スタックのほかに書かない', async () => {
    const game = await boot();
    start(game);
    frames(game, 60);
    for (let address = 0x4008; address < SCREEN_START; address++) {
      expect(peek(game, address), `0x${address.toString(16)}`).toBe(0x00);
    }
    // スタックは、RAM の一番上の数バイトだけ。
    for (let address = SCREEN_START + SCREEN_SIZE; address < 0xFFF8; address++) {
      expect(peek(game, address), `0x${address.toString(16)}`).toBe(0x00);
    }
  });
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

  it('のがすと、星が消えて LED が 1 つ減り、次の星が上から出る。得点は変わらない', async () => {
    const game = await boot();
    start(game);
    // 星の列の、受け皿の行（星のすぐ下）に印を置く。星を消すときに、ここへは触れない。
    const below = screenAddressOf(0, DISHY);
    game.board.memory.write(below, 0xFF);
    expect(untilLanded(game)).toBe('frame');
    expect(peek(game, below)).toBe(0xFF);
    game.board.memory.write(below, 0x00);
    expect(game.board.leds.value).toBe(0x03);
    expect(variable(game, 'LIVES')).toBe(0x03);
    expect(litDots(game)).toBe(DISH_DOTS);
    expect(score(game)).toEqual([0, 0, DIGITS[0], DIGITS[0]]);
    expect(variable(game, 'SPEED')).toBe(SLOW);
    expect(variable(game, 'STARX')).toBe(1);
    frames(game, 1);
    expect(picture(game, 1, 1)).toEqual(STAR);
  });

  it('受けると、星が消えて 1 点。LED は変わらず、次の星は少し速くなる', async () => {
    const game = await boot();
    start(game);
    moveDishTo(game, 0);
    expect(untilLanded(game)).toBe('frame');
    expect(variable(game, 'SCORE')).toBe(0x01);
    expect(score(game)).toEqual([0, 0, DIGITS[0], DIGITS[1]]);
    expect(game.board.leds.value).toBe(0x07);
    expect(variable(game, 'SPEED')).toBe(SLOW - 1);
    expect(picture(game, 0, DISHY)).toEqual(DISH);
    expect(litDots(game)).toBe(DISH_DOTS);
  });

  it('となりの列では受けられない', async () => {
    const game = await boot();
    start(game);
    moveDishTo(game, 1);
    expect(untilLanded(game)).toBe('frame');
    expect(variable(game, 'SCORE')).toBe(0x00);
    expect(game.board.leds.value).toBe(0x03);
  });

  it('25 個を続けて受ける: 列は乱数の決まりどおり、得点は 10 進で進み、速さは FAST で止まる', async () => {
    const game = await boot();
    start(game);
    let seed = variable(game, 'SEED');
    for (let caught = 1; caught <= 25; caught++) {
      expect(variable(game, 'STARX'), `star ${caught}`).toBe(seed >> 4);
      moveDishTo(game, seed >> 4);
      expect(untilLanded(game)).toBe('frame');
      expect(score(game), `star ${caught}`).toEqual([0, 0, DIGITS[Math.floor(caught / 10)], DIGITS[caught % 10]]);
      expect(variable(game, 'SPEED')).toBe(Math.max(FAST, SLOW - caught));
      seed = nextSeed(seed);
      expect(variable(game, 'SEED')).toBe(seed);
    }
    expect(variable(game, 'SCORE')).toBe(0x25);
    expect(game.board.leds.value).toBe(0x07);
    expect(litDots(game)).toBe(DISH_DOTS);
  });

  it('どの星も、すぐに動けば受けられる（端から端までが、星が落ちる時間に間に合う）', () => {
    expect(15 * (REST + 1)).toBeLessThan(LANDY - 1);
  });

  it('99 点の次は 00 点', async () => {
    const game = await boot();
    start(game);
    game.board.memory.write(VARS.SCORE, 0x99);
    moveDishTo(game, 0);
    expect(untilLanded(game)).toBe('frame');
    expect(variable(game, 'SCORE')).toBe(0x00);
    expect(score(game)).toEqual([0, 0, DIGITS[0], DIGITS[0]]);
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

describe('流れ星キャッチ: 終わりと、やり直し', () => {
  /** 1 個受けてから 3 個のがして、ゲームを終える（列の並びは 0・1・9・0・4）。 */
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

  it('3 個のがすと終わる: LED が消え、中央に星を描いて A を待つ。得点は出したまま', async () => {
    const game = await playedOut();
    expect(game.board.leds.value).toBe(0x00);
    expect(score(game)).toEqual([0, 0, DIGITS[0], DIGITS[2]]);
    expect(picture(game, 8, 24)).toEqual(STAR);
    expect(picture(game, 0, DISHY)).toEqual(DISH);
    expect(litDots(game)).toBe(STAR_DOTS + DISH_DOTS);
    // 呼び出しの途中から戻ったので、スタックを空にし直している。
    expect(game.board.cpu.getState().SP).toBe(0x0000);
    for (let count = 0; count < 3000; count++) {
      step(game);
    }
    expect(litDots(game)).toBe(STAR_DOTS + DISH_DOTS);
  });

  it('もう一度 A で、新しいゲーム（画面は受け皿だけ、得点 00、LED 3 つ、速さは最初に戻る）', async () => {
    const game = await playedOut();
    start(game);
    expect(litDots(game)).toBe(DISH_DOTS);
    expect(picture(game, 8, DISHY)).toEqual(DISH);
    expect(score(game)).toEqual([0, 0, DIGITS[0], DIGITS[0]]);
    expect(game.board.leds.value).toBe(0x07);
    expect(variable(game, 'SPEED')).toBe(SLOW);
    expect(variable(game, 'COOL')).toBe(0);
    frames(game, 3);
    expect(picture(game, variable(game, 'STARX'), 3)).toEqual(STAR);
  });
});

describe('流れ星キャッチ: やり直した直後', () => {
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

describe('流れ星キャッチ: 速さ', () => {
  /** 待ちを縮めずに 1 フレーム進め、かかった T ステート数を返す。 */
  function realFrame(game: Game): number {
    const before = game.tStates;
    expect(frame(game, true)).toBe('frame');
    return game.tStates - before;
  }

  it('最初は 1 フレームが 4 MHz で約 1/30 秒、いちばん速いときは約 1/60 秒', async () => {
    const game = await boot();
    start(game);
    const slow = realFrame(game);
    expect(4_000_000 / slow).toBeGreaterThan(29);
    expect(4_000_000 / slow).toBeLessThan(31);
    game.board.memory.write(VARS.SPEED, FAST);
    const fast = realFrame(game);
    expect(4_000_000 / fast).toBeGreaterThan(57);
    expect(4_000_000 / fast).toBeLessThan(62);
  });
});

describe('流れ星キャッチ: 履歴', () => {
  it('巻き戻すと、画面・得点・LED・キーが、その時点に戻る。進め直すと、同じ動きをなぞる', async () => {
    const game = await boot(60_000);
    const { board } = game;
    start(game);
    const startPosition = board.history.position;
    const atStart = { screen: screenBytes(game), leds: board.leds.value, digits: score(game) };
    // 待ちを縮めない（メモリを外から書き換えない）で、左へ 1 列動かしながら 3 フレーム。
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
    expect(score(game)).toEqual(atStart.digits);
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
      digits: score(game),
      variables: Object.fromEntries(Object.keys(VARS).map((name) => [name, variable(game, name as keyof typeof VARS)])),
    };
  }

  it.each([
    ['受ける（得点 09 → 10）', true],
    ['のがす（LED 0x07 → 0x03）', false],
  ])('星が着くところをまたいで巻き戻すと、得点・LED・画面が戻る: %s', async (_name, caught) => {
    const game = await boot(200_000);
    const { board } = game;
    start(game);
    // 受け皿を星の列（受ける）か隣の列（のがす）へ動かし、着く 2 フレーム前まで、待ちを縮めて進める。
    const column = variable(game, 'STARX');
    moveDishTo(game, caught ? column : column === 0 ? 1 : column - 1);
    for (let count = 0; count < LANDY && variable(game, 'STARY') < LANDY - 2; count++) {
      expect(frame(game)).toBe('frame');
    }
    expect(variable(game, 'STARY')).toBe(LANDY - 2);
    game.board.memory.write(VARS.SCORE, 0x09);
    const startPosition = board.history.position;
    const before = seen(game);
    expect(before.leds).toBe(0x07);
    expect(before.digits.slice(2)).toEqual([DIGITS[0], DIGITS[0]]);

    // ここからは、待ちを縮めない（メモリを外から書き換えない）で、着くところをまたぐ 3 フレーム。
    for (let index = 0; index < 3; index++) {
      expect(frame(game, true)).toBe('frame');
    }
    const endPosition = board.history.position;
    const after = seen(game);
    if (caught) {
      expect(after.digits.slice(2)).toEqual([DIGITS[1], DIGITS[0]]);
      expect(after.variables.SCORE).toBe(0x10);
      expect(after.variables.SPEED).toBe(SLOW - 1);
      expect(after.leds).toBe(0x07);
    } else {
      expect(after.leds).toBe(0x03);
      expect(after.variables.LIVES).toBe(0x03);
      expect(after.digits).toEqual(before.digits);
      expect(after.variables.SPEED).toBe(SLOW);
    }
    // 次の星が、上に出ている。
    expect(after.variables.STARY).toBeLessThan(3);
    expect(after.screen).not.toEqual(before.screen);

    board.history.seek(startPosition);
    expect(seen(game)).toEqual(before);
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
