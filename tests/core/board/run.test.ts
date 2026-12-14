import { describe, expect, it } from 'vitest';
import { Board, runBatch } from '../../../src/core';
import type { RunLimits, StepResult } from '../../../src/core';

const NOP = 0x00;
const HALT = 0x76;
/** 未実装で止まるバイト列（ED 00。ED の表の、最後まで命令が入らない場所）。 */
const UNIMPLEMENTED = [0xED, 0x00] as const;

function createBoard(program: readonly number[], entry = 0x0000): Board {
  const board = new Board();
  board.loadProgram({ entry, segments: [{ address: entry, bytes: program }] });
  return board;
}

function ascii(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

/** 5 から 1 までを合計する（13 命令、95 T ステートで止まる）。 */
const SUM_LOOP = [
  0x06, 0x05, // 0000: LD B,5
  0xAF, //       0002: XOR A
  0x80, //       0003: ADD A,B      ← loop
  0x10, 0xFD, // 0004: DJNZ 0x0003
  HALT, //       0006: HALT
] as const;

/**
 * 止まらないループ（LED を数え上げ続ける）。
 * リセット直後の A は 0xFF なので、最初に出力される値は 0x00、n 周目の値は n - 1 になる。
 */
const ENDLESS_COUNTER = [
  0x3C, //       0000: INC A        ← loop
  0xD3, 0x10, // 0001: OUT (0x10),A
  0x18, 0xFB, // 0003: JR 0x0000
] as const;

/** 届いた文字を送り返し、0x03 で終わる。 */
const UART_ECHO = [
  0xDB, 0x01, // 0000: IN A,(0x01)       ← wait
  0xE6, 0x01, // 0002: AND 0x01
  0x28, 0xFA, // 0004: JR Z,0x0000
  0xDB, 0x00, // 0006: IN A,(0x00)
  0xFE, 0x03, // 0008: CP 0x03
  0x28, 0x04, // 000A: JR Z,0x0010
  0xD3, 0x00, // 000C: OUT (0x00),A
  0x18, 0xF0, // 000E: JR 0x0000
  HALT, //       0010: HALT
] as const;

// ---------------------------------------------------------------------------
// 上限の指定
// ---------------------------------------------------------------------------

describe('runBatch: 上限の指定', () => {
  it('上限を 1 つも渡さなければ例外になる（何も実行しない）', () => {
    const board = createBoard([NOP, NOP, HALT]);
    expect(() => runBatch(board, {})).toThrow(RangeError);
    expect(() => runBatch(board, { breakpoints: new Set([0x0001]) })).toThrow(RangeError);
    expect(board.cpu.pc).toBe(0x0000);
  });

  it.each<{ name: string; limits: RunLimits }>([
    { name: 'maxSteps が負', limits: { maxSteps: -1 } },
    { name: 'maxSteps が整数でない', limits: { maxSteps: 1.5 } },
    { name: 'maxSteps が NaN', limits: { maxSteps: Number.NaN } },
    { name: 'maxSteps が無限大', limits: { maxSteps: Number.POSITIVE_INFINITY } },
    { name: 'maxTStates が負', limits: { maxTStates: -1 } },
    { name: 'maxTStates が NaN', limits: { maxTStates: Number.NaN } },
    { name: 'maxTStates が無限大', limits: { maxTStates: Number.POSITIVE_INFINITY } },
    { name: '片方が正しくても、もう片方が不正', limits: { maxSteps: 10, maxTStates: -1 } },
  ])('$name なら例外になる（何も実行しない）', ({ limits }) => {
    const board = createBoard([NOP, NOP, HALT]);
    expect(() => runBatch(board, limits)).toThrow(RangeError);
    expect(board.cpu.pc).toBe(0x0000);
  });

  it('maxTStates は整数でなくてもよい（経過時間から計算した値をそのまま渡せる）', () => {
    const board = createBoard([NOP, NOP, NOP, NOP, HALT]);
    const summary = runBatch(board, { maxTStates: 7.5 });
    // 4 T の NOP を 2 つ実行した時点で 8 ≥ 7.5
    expect(summary).toMatchObject({ steps: 2, tStates: 8, stopReason: 'limit' });
  });
});

describe('runBatch: maxSteps', () => {
  it('ちょうどその数だけ実行して limit を返す', () => {
    const board = createBoard(SUM_LOOP);

    const summary = runBatch(board, { maxSteps: 4 });

    // LD B,5 / XOR A / ADD A,B / DJNZ（成立）
    expect(summary.steps).toBe(4);
    expect(summary.tStates).toBe(7 + 4 + 4 + 13);
    expect(summary.stopReason).toBe('limit');
    expect(summary.last).toMatchObject({ status: 'executed', pc: 0x0004, bytes: [0x10, 0xFD] });
    expect(board.cpu.pc).toBe(0x0003);
  });

  it('0 なら何も実行しない', () => {
    const board = createBoard(SUM_LOOP);
    const before = board.cpu.getState();

    const summary = runBatch(board, { maxSteps: 0 });

    expect(summary).toEqual({ steps: 0, tStates: 0, stopReason: 'limit', last: undefined });
    expect(board.cpu.getState()).toEqual(before);
  });

  it('続きは次の呼び出しで実行され、分けて呼んでも結果は同じ', () => {
    const whole = createBoard(SUM_LOOP);
    const wholeSummary = runBatch(whole, { maxSteps: 1000 });

    const split = createBoard(SUM_LOOP);
    let steps = 0;
    let tStates = 0;
    let stopReason = 'limit';
    for (let batch = 0; batch < 100 && stopReason === 'limit'; batch++) {
      const summary = runBatch(split, { maxSteps: 3 });
      steps += summary.steps;
      tStates += summary.tStates;
      stopReason = summary.stopReason;
    }

    expect(stopReason).toBe('halted');
    expect({ steps, tStates }).toEqual({ steps: wholeSummary.steps, tStates: wholeSummary.tStates });
    expect(split.cpu.getState()).toEqual(whole.cpu.getState());
  });

  it('止まらないプログラムでも、上限で必ず戻ってくる', () => {
    const board = createBoard(ENDLESS_COUNTER);

    const summary = runBatch(board, { maxSteps: 3000 });

    expect(summary).toMatchObject({ steps: 3000, stopReason: 'limit' });
    // 1000 周したので、最後に出力した値は 999
    expect(board.leds.value).toBe(999 & 0xFF);
  });
});

describe('runBatch: maxTStates', () => {
  it('合計が上限に達した命令で止まる（最後の命令の分だけ越えることがある）', () => {
    const board = createBoard([NOP, NOP, NOP, NOP, HALT]);
    // 4 + 4 = 8 < 10 なので 3 つ目も実行し、12 で止まる
    const summary = runBatch(board, { maxTStates: 10 });
    expect(summary).toMatchObject({ steps: 3, tStates: 12, stopReason: 'limit' });
    expect(board.cpu.pc).toBe(0x0003);
  });

  it('ちょうど上限に達した場合は、そこで止まる', () => {
    const board = createBoard([NOP, NOP, NOP, NOP, HALT]);
    const summary = runBatch(board, { maxTStates: 8 });
    expect(summary).toMatchObject({ steps: 2, tStates: 8, stopReason: 'limit' });
  });

  it('1 でも残っていれば、次の 1 命令は丸ごと実行する', () => {
    const board = createBoard([0xCD, 0x10, 0x00, HALT]); // CALL nn は 17 T
    const summary = runBatch(board, { maxTStates: 1 });
    expect(summary).toMatchObject({ steps: 1, tStates: 17, stopReason: 'limit' });
  });

  it('0 なら何も実行しない', () => {
    const board = createBoard([NOP, HALT]);
    expect(runBatch(board, { maxTStates: 0 })).toEqual({
      steps: 0,
      tStates: 0,
      stopReason: 'limit',
      last: undefined,
    });
    expect(board.cpu.pc).toBe(0x0000);
  });

  it('T ステートの合計は、1 命令ずつ実行したときの合計と一致する', () => {
    const batch = createBoard(SUM_LOOP);
    const summary = runBatch(batch, { maxTStates: 1_000_000 });

    const single = createBoard(SUM_LOOP);
    const results: StepResult[] = [];
    for (let i = 0; i < 1000 && !single.cpu.halted; i++) {
      results.push(single.step());
    }

    expect(summary.stopReason).toBe('halted');
    expect(summary.steps).toBe(results.length);
    expect(summary.steps).toBe(13);
    expect(summary.tStates).toBe(results.reduce((sum, result) => sum + result.tStates, 0));
    expect(summary.tStates).toBe(95);
    expect(summary.last).toEqual(results.at(-1));
    expect(batch.cpu.getState()).toEqual(single.cpu.getState());
  });

  it('2 つの上限を両方渡すと、先に達したほうで止まる', () => {
    const bySteps = createBoard(ENDLESS_COUNTER);
    expect(runBatch(bySteps, { maxSteps: 2, maxTStates: 1000 })).toMatchObject({
      steps: 2,
      stopReason: 'limit',
    });

    const byTStates = createBoard(ENDLESS_COUNTER);
    // INC A（4）+ OUT（11）= 15 で上限 12 に達する
    expect(runBatch(byTStates, { maxSteps: 1000, maxTStates: 12 })).toMatchObject({
      steps: 2,
      tStates: 15,
      stopReason: 'limit',
    });
  });
});

// ---------------------------------------------------------------------------
// 停止と未実装
// ---------------------------------------------------------------------------

describe('runBatch: HALT', () => {
  it('HALT 命令を実行したところで halted を返す（HALT も命令数に数える）', () => {
    const board = createBoard([NOP, NOP, HALT, NOP]);

    const summary = runBatch(board, { maxSteps: 100 });

    expect(summary).toMatchObject({ steps: 3, tStates: 12, stopReason: 'halted' });
    expect(summary.last).toMatchObject({ status: 'executed', bytes: [HALT], halted: true });
    expect(board.cpu.pc).toBe(0x0003);
  });

  it('上限ちょうどで HALT を実行した場合も halted を返す', () => {
    const board = createBoard([NOP, NOP, HALT]);
    expect(runBatch(board, { maxSteps: 3 }).stopReason).toBe('halted');
  });

  it('すでに停止していれば、何も実行せずに halted を返す（R も進まない）', () => {
    const board = createBoard([NOP, HALT]);
    runBatch(board, { maxSteps: 100 });
    const before = board.cpu.getState();

    const summary = runBatch(board, { maxSteps: 100 });

    expect(summary).toEqual({ steps: 0, tStates: 0, stopReason: 'halted', last: undefined });
    expect(board.cpu.getState()).toEqual(before);
  });

  it('reset の後は、また最初から実行できる', () => {
    const board = createBoard(SUM_LOOP);
    runBatch(board, { maxSteps: 100 });

    board.reset();
    const summary = runBatch(board, { maxSteps: 100 });

    expect(summary).toMatchObject({ steps: 13, stopReason: 'halted' });
    expect(board.cpu.getState().A).toBe(15);
  });
});

describe('runBatch: 未実装のオペコード', () => {
  it('その手前まで実行して unimplemented を返す。状態は未実装の命令の位置のまま', () => {
    const board = createBoard([NOP, 0x3E, 0x12, ...UNIMPLEMENTED, HALT]);

    const summary = runBatch(board, { maxSteps: 100 });

    expect(summary.steps).toBe(2);
    expect(summary.tStates).toBe(4 + 7);
    expect(summary.stopReason).toBe('unimplemented');
    expect(summary.last).toMatchObject({ status: 'unimplemented', pc: 0x0003, bytes: UNIMPLEMENTED });
    expect(board.cpu.pc).toBe(0x0003);
    expect(board.cpu.getState().A).toBe(0x12);
  });

  it('同じ場所でもう一度呼んでも、同じ結果になる（先へ進まない）', () => {
    const board = createBoard([...UNIMPLEMENTED, HALT]);
    const first = runBatch(board, { maxSteps: 100 });
    const second = runBatch(board, { maxSteps: 100 });

    expect(first).toMatchObject({ steps: 0, tStates: 0, stopReason: 'unimplemented' });
    expect(second).toEqual(first);
    expect(board.cpu.pc).toBe(0x0000);
  });
});

// ---------------------------------------------------------------------------
// ブレークポイント
// ---------------------------------------------------------------------------

describe('runBatch: ブレークポイント', () => {
  it('その命令を実行する前に止まる', () => {
    const board = createBoard([0x3E, 0x11, 0x06, 0x22, 0x0E, 0x33, HALT]);

    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0004]) });

    expect(summary).toMatchObject({ steps: 2, tStates: 14, stopReason: 'breakpoint' });
    expect(summary.last).toMatchObject({ pc: 0x0002, bytes: [0x06, 0x22] });
    expect(board.cpu.pc).toBe(0x0004);
    // LD C,0x33 はまだ実行していない
    expect(board.cpu.getState()).toMatchObject({ A: 0x11, B: 0x22, C: 0x00 });
  });

  it('最初の命令がブレークポイントなら、何も実行せずに止まる', () => {
    const board = createBoard([NOP, NOP, HALT]);
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0000]) });
    expect(summary).toEqual({ steps: 0, tStates: 0, stopReason: 'breakpoint', last: undefined });
    expect(board.cpu.pc).toBe(0x0000);
  });

  it('ignoreBreakpointAtStart なら、最初の命令のブレークポイントだけを無視して先へ進む', () => {
    const board = createBoard([NOP, NOP, HALT]);
    const summary = runBatch(board, {
      maxSteps: 100,
      breakpoints: new Set([0x0000]),
      ignoreBreakpointAtStart: true,
    });
    expect(summary).toMatchObject({ steps: 3, stopReason: 'halted' });
  });

  it('ignoreBreakpointAtStart でも、2 つ目以降の命令のブレークポイントでは止まる', () => {
    const board = createBoard([NOP, NOP, HALT]);
    const summary = runBatch(board, {
      maxSteps: 100,
      breakpoints: new Set([0x0000, 0x0001]),
      ignoreBreakpointAtStart: true,
    });
    expect(summary).toMatchObject({ steps: 1, stopReason: 'breakpoint' });
    expect(board.cpu.pc).toBe(0x0001);
  });

  it('ループの中のブレークポイントは、再開するたびに 1 周して止まる', () => {
    const board = createBoard(SUM_LOOP);
    const breakpoints = new Set([0x0003]); // ADD A,B
    const sums: number[] = [];

    let summary = runBatch(board, { maxSteps: 100, breakpoints });
    for (let hit = 0; hit < 20 && summary.stopReason === 'breakpoint'; hit++) {
      sums.push(board.cpu.getState().A);
      summary = runBatch(board, { maxSteps: 100, breakpoints, ignoreBreakpointAtStart: true });
    }

    // 5 回止まり、そのたびに合計が 1 つ進んでいる
    expect(sums).toEqual([0, 5, 9, 12, 14]);
    expect(summary.stopReason).toBe('halted');
    expect(board.cpu.getState().A).toBe(15);
  });

  it('自分自身へ飛ぶ命令の上では、再開しても 1 命令だけ実行してまた止まる', () => {
    const board = createBoard([0x18, 0xFE]); // JR 0x0000
    const summary = runBatch(board, {
      maxSteps: 100,
      breakpoints: new Set([0x0000]),
      ignoreBreakpointAtStart: true,
    });
    expect(summary).toMatchObject({ steps: 1, tStates: 12, stopReason: 'breakpoint' });
  });

  it('上限ちょうどでブレークポイントに着いた場合は、breakpoint を返す', () => {
    const board = createBoard([NOP, NOP, NOP, HALT]);
    const summary = runBatch(board, { maxSteps: 2, breakpoints: new Set([0x0002]) });
    expect(summary).toMatchObject({ steps: 2, stopReason: 'breakpoint' });
  });

  it('上限のほうが先なら limit を返す', () => {
    const board = createBoard([NOP, NOP, NOP, HALT]);
    const summary = runBatch(board, { maxSteps: 1, breakpoints: new Set([0x0002]) });
    expect(summary).toMatchObject({ steps: 1, stopReason: 'limit' });
  });

  it('命令の途中（即値のバイト）のアドレスでは止まらない', () => {
    const board = createBoard([0x3E, 0x11, 0x06, 0x22, HALT]);
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0001, 0x0003]) });
    expect(summary).toMatchObject({ steps: 3, stopReason: 'halted' });
  });

  it('HALT 命令の上のブレークポイントは、HALT を実行する前に止まる', () => {
    const board = createBoard([NOP, HALT]);
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0001]) });
    expect(summary).toMatchObject({ steps: 1, stopReason: 'breakpoint' });
    expect(board.cpu.halted).toBe(false);
  });

  it('未実装のオペコードの上のブレークポイントは、breakpoint として止まる', () => {
    const board = createBoard([NOP, ...UNIMPLEMENTED]);
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0001]) });
    expect(summary).toMatchObject({ steps: 1, stopReason: 'breakpoint' });
  });

  it('空の集合と undefined は同じ（止まらない）', () => {
    const empty = createBoard(SUM_LOOP);
    const none = createBoard(SUM_LOOP);
    expect(runBatch(empty, { maxSteps: 100, breakpoints: new Set() })).toEqual(
      runBatch(none, { maxSteps: 100 }),
    );
  });

  it('通らないアドレスのブレークポイントは影響しない', () => {
    const board = createBoard(SUM_LOOP);
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x4000, 0xFFFF]) });
    expect(summary).toMatchObject({ steps: 13, stopReason: 'halted' });
  });

  it('開始アドレスが 0x0000 でないプログラムでも、アドレスで照合する', () => {
    const board = createBoard([NOP, NOP, HALT], 0x8000);
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x8001]) });
    expect(summary).toMatchObject({ steps: 1, stopReason: 'breakpoint' });
    expect(board.cpu.pc).toBe(0x8001);
  });

  it('停止中の CPU では、PC がブレークポイント上でも halted を返す', () => {
    const board = createBoard([HALT, NOP]);
    runBatch(board, { maxSteps: 100 });
    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0001]) });
    expect(summary.stopReason).toBe('halted');
  });
});

// ---------------------------------------------------------------------------
// フレームに分けた実行（UI の使い方の模擬）
// ---------------------------------------------------------------------------

describe('runBatch: フレームに分けた実行', () => {
  it('1 フレームぶんの T ステートずつ進め、フレームごとに UART の出力を引き取る', () => {
    const board = createBoard(UART_ECHO);
    const received: number[] = [];
    let totalTStates = 0;
    let stopReason = 'limit';

    // フレーム 3 で 'Hi' が届き、フレーム 6 で '!' と終了の合図が届く
    for (let frame = 0; frame < 50 && stopReason === 'limit'; frame++) {
      if (frame === 3) {
        board.uart.receive(ascii('Hi'));
      }
      if (frame === 6) {
        board.uart.receive([...ascii('!'), 0x03]);
      }
      const summary = runBatch(board, { maxTStates: 500 });
      totalTStates += summary.tStates;
      stopReason = summary.stopReason;
      received.push(...board.uart.takeOutput());
    }

    expect(stopReason).toBe('halted');
    expect(received).toEqual(ascii('Hi!'));
    // フレーム 0〜5 は上限いっぱい（500 以上、最後の命令の分だけ越える）まで走っている
    expect(totalTStates).toBeGreaterThanOrEqual(500 * 6);
  });

  it('1 フレームの越えた分を次のフレームの上限から引けば、長い目で見た速度は一定になる', () => {
    const board = createBoard(ENDLESS_COUNTER);
    const perFrame = 100;
    let debt = 0;
    let total = 0;

    for (let frame = 0; frame < 1000; frame++) {
      const budget = perFrame - debt;
      const summary = runBatch(board, { maxTStates: Math.max(budget, 0) });
      total += summary.tStates;
      debt = summary.tStates - budget;
    }

    // 1000 フレーム × 100 T に対して、ずれは最後の 1 命令ぶん（最大 12 T）以内
    expect(total).toBeGreaterThanOrEqual(perFrame * 1000);
    expect(total).toBeLessThan(perFrame * 1000 + 12);
  });

  it('LED を数え上げるプログラムは、進めた命令数に応じた値になる', () => {
    const board = createBoard(ENDLESS_COUNTER);
    runBatch(board, { maxSteps: 3 * 10 });
    expect(board.leds.value).toBe(9);
    runBatch(board, { maxSteps: 3 * 5 });
    expect(board.leds.value).toBe(14);
  });
});

// ---------------------------------------------------------------------------
// 結果のオブジェクト（last）
// ---------------------------------------------------------------------------

describe('runBatch: last', () => {
  it('最後に実行した命令の結果を返す（1 命令ずつ実行したときの結果と同じ内容）', () => {
    const twin = createBoard(SUM_LOOP);
    const results: StepResult[] = [];
    for (let step = 0; step < 13; step++) {
      results.push(twin.step());
    }

    for (let steps = 1; steps <= 13; steps++) {
      const board = createBoard(SUM_LOOP);
      const summary = runBatch(board, { maxSteps: steps });
      expect(summary.last, `steps ${steps}`).toEqual(results[steps - 1]);
    }
  });

  it('1 命令も進めなかった呼び出しでは undefined（前の呼び出しの結果を持ち越さない）', () => {
    const board = createBoard(SUM_LOOP);
    runBatch(board, { maxSteps: 3 });

    expect(runBatch(board, { maxSteps: 0 }).last).toBeUndefined();
    expect(runBatch(board, { maxTStates: 0 }).last).toBeUndefined();
    expect(runBatch(board, { maxSteps: 5, breakpoints: new Set([board.cpu.pc]) }).last).toBeUndefined();
    runBatch(board, { maxSteps: 100 });
    expect(board.cpu.halted).toBe(true);
    expect(runBatch(board, { maxSteps: 5 }).last).toBeUndefined();
  });

  it('ブレークポイントで止まったときは、その手前の命令の結果', () => {
    const board = createBoard(SUM_LOOP);

    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0004]) });

    expect(summary).toMatchObject({ steps: 3, stopReason: 'breakpoint' });
    expect(summary.last).toMatchObject({ pc: 0x0003, bytes: [0x80], status: 'executed' });
  });

  it('HALT で止まったときは、HALT 命令の結果', () => {
    const board = createBoard(SUM_LOOP);

    const summary = runBatch(board, { maxSteps: 100 });

    expect(summary.last).toMatchObject({ pc: 0x0006, bytes: [HALT], halted: true });
  });

  it('未実装のオペコードで止まったときは、1 命令も進めていなくても、そのオペコードを示す結果', () => {
    const board = createBoard([...UNIMPLEMENTED]);

    const summary = runBatch(board, { maxSteps: 100 });

    expect(summary).toMatchObject({ steps: 0, tStates: 0, stopReason: 'unimplemented' });
    expect(summary.last).toMatchObject({ status: 'unimplemented', pc: 0x0000, bytes: UNIMPLEMENTED });
  });

  it('履歴の記録を止めていても、同じ結果を返す', () => {
    const recorded = createBoard(SUM_LOOP);
    const board = createBoard(SUM_LOOP);
    board.history.setRecording(false);

    const expected = runBatch(recorded, { maxSteps: 7 });
    const summary = runBatch(board, { maxSteps: 7 });

    expect(summary).toEqual(expected);
    expect(summary.last).toBeDefined();
    expect(board.history.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 履歴と累計
// ---------------------------------------------------------------------------

describe('runBatch: 履歴と累計', () => {
  it('進めた命令を、1 命令ごとに履歴へ記録する', () => {
    const board = createBoard(SUM_LOOP);

    const summary = runBatch(board, { maxSteps: 100 });

    expect(summary.steps).toBe(13);
    expect(board.history.length).toBe(13);
    expect(board.history.isAtLatest).toBe(true);
    board.history.seek(3);
    expect(board.cpu.pc).toBe(0x0004);
    expect(board.cpu.getState().A).toBe(0x05);
  });

  it('ボードの累計は、戻り値の命令数・T ステート数だけ増える', () => {
    const board = createBoard(ENDLESS_COUNTER);

    const first = runBatch(board, { maxTStates: 1000 });
    expect([board.totalSteps, board.totalTStates]).toEqual([first.steps, first.tStates]);
    const second = runBatch(board, { maxSteps: 77 });
    expect([board.totalSteps, board.totalTStates]).toEqual([
      first.steps + second.steps,
      first.tStates + second.tStates,
    ]);
  });

  it('未実装のオペコードで止まった分は、累計に入らない', () => {
    const board = createBoard([NOP, NOP, ...UNIMPLEMENTED]);

    runBatch(board, { maxSteps: 100 });
    runBatch(board, { maxSteps: 100 });

    expect([board.totalSteps, board.totalTStates]).toEqual([2, 8]);
    expect(board.history.length).toBe(2);
  });

  it('履歴の容量を超えて実行しても、結果は変わらない（新しい分だけ戻れる）', () => {
    const twin = new Board();
    twin.loadProgram({ entry: 0, segments: [{ address: 0, bytes: ENDLESS_COUNTER }] });
    const board = new Board({ historyCapacity: 50 });
    board.loadProgram({ entry: 0, segments: [{ address: 0, bytes: ENDLESS_COUNTER }] });

    const expected = runBatch(twin, { maxSteps: 3000 });
    const summary = runBatch(board, { maxSteps: 3000 });

    expect(summary).toEqual(expected);
    expect(board.leds.value).toBe(twin.leds.value);
    expect(board.history.length).toBe(50);
    board.history.seek(0);
    expect(board.totalSteps).toBe(2950);
  });
});

// ---------------------------------------------------------------------------
// 過去の位置からの実行
// ---------------------------------------------------------------------------

describe('runBatch: 過去の位置からの実行', () => {
  /** 実行してから `position` へ戻したボード。 */
  function rewound(program: readonly number[], steps: number, position: number): Board {
    const board = createBoard(program);
    runBatch(board, { maxSteps: steps });
    board.history.seek(position);
    return board;
  }

  it('記録を当てながら進み、命令数・T ステート数は実行したときと同じ', () => {
    const twin = createBoard(SUM_LOOP);
    runBatch(twin, { maxSteps: 4 });
    const expected = runBatch(twin, { maxSteps: 5 });

    const board = rewound(SUM_LOOP, 13, 4);
    const summary = runBatch(board, { maxSteps: 5 });

    expect(summary).toEqual(expected);
    expect(board.history.position).toBe(9);
    expect(board.history.length).toBe(13);
    expect(board.cpu.getState()).toEqual(twin.cpu.getState());
  });

  it('実行し直さない（UART へ二重に送らない）', () => {
    const board = createBoard(UART_ECHO);
    board.uart.receive(ascii('abc'));
    runBatch(board, { maxSteps: 60 });
    expect(board.uart.takeOutput()).toEqual(ascii('abc'));
    const position = board.history.position;

    board.history.seek(0);
    const summary = runBatch(board, { maxSteps: 60 });

    expect(summary.steps).toBe(60);
    expect(board.history.position).toBe(position);
    expect(board.uart.takeOutput()).toEqual([]);
  });

  it('最新の位置に着いたら、同じ呼び出しのなかで実行を続ける', () => {
    const twin = createBoard(ENDLESS_COUNTER);
    runBatch(twin, { maxSteps: 500 });

    const board = rewound(ENDLESS_COUNTER, 200, 50);
    const summary = runBatch(board, { maxSteps: 450 });

    expect(summary).toMatchObject({ steps: 450, stopReason: 'limit' });
    expect(board.history.length).toBe(500);
    expect(board.history.isAtLatest).toBe(true);
    expect(board.cpu.getState()).toEqual(twin.cpu.getState());
    expect(board.leds.value).toBe(twin.leds.value);
    expect([board.totalSteps, board.totalTStates]).toEqual([twin.totalSteps, twin.totalTStates]);
  });

  it('ブレークポイントは、過去の位置でも同じように効く', () => {
    const board = rewound(SUM_LOOP, 13, 0);

    const first = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0004]) });
    expect(first).toMatchObject({ steps: 3, stopReason: 'breakpoint' });
    expect(board.history.position).toBe(3);
    expect(board.cpu.pc).toBe(0x0004);

    // 再開すると、ループを 1 周してまた止まる
    const second = runBatch(board, {
      maxSteps: 100,
      breakpoints: new Set([0x0004]),
      ignoreBreakpointAtStart: true,
    });
    expect(second).toMatchObject({ steps: 2, stopReason: 'breakpoint' });
    expect(board.history.position).toBe(5);
    expect(board.history.length).toBe(13);
  });

  it('過去の位置の PC がブレークポイント上なら、何も進めずに止まる', () => {
    const board = rewound(SUM_LOOP, 13, 3);

    const summary = runBatch(board, { maxSteps: 100, breakpoints: new Set([0x0004]) });

    expect(summary).toEqual({ steps: 0, tStates: 0, stopReason: 'breakpoint', last: undefined });
    expect(board.history.position).toBe(3);
  });

  it('上限は、なぞった命令にも同じように効く', () => {
    const board = rewound(SUM_LOOP, 13, 0);

    // LD B,5 (7) + XOR A (4) + ADD A,B (4) = 15
    expect(runBatch(board, { maxTStates: 12 })).toMatchObject({ steps: 3, tStates: 15, stopReason: 'limit' });
    expect(board.history.position).toBe(3);
    expect(runBatch(board, { maxSteps: 2 })).toMatchObject({ steps: 2, stopReason: 'limit' });
    expect(board.history.position).toBe(5);
  });

  it('記録のなかの HALT に着いたら halted を返す', () => {
    const board = rewound(SUM_LOOP, 13, 6);

    const summary = runBatch(board, { maxSteps: 100 });

    // 位置 6 まで: LD B,5 (7) + XOR A (4) + (ADD A,B (4) + DJNZ (13)) × 2 = 45
    expect(summary).toMatchObject({ steps: 7, tStates: 95 - 45, stopReason: 'halted' });
    expect(summary.last).toMatchObject({ pc: 0x0006, halted: true });
    expect(board.history.position).toBe(13);
  });

  it('停止した後の位置から戻して呼ぶと、停止する前の位置からは進める', () => {
    const board = createBoard(SUM_LOOP);
    runBatch(board, { maxSteps: 100 });
    expect(runBatch(board, { maxSteps: 100 })).toMatchObject({ steps: 0, stopReason: 'halted' });

    board.history.stepBack();
    expect(board.cpu.halted).toBe(false);

    expect(runBatch(board, { maxSteps: 100 })).toMatchObject({ steps: 1, tStates: 4, stopReason: 'halted' });
    expect(board.history.length).toBe(13);
  });

  it('last は、なぞった最後の命令の結果（実行したときの結果と同じ内容）', () => {
    const twin = createBoard(SUM_LOOP);
    const results: StepResult[] = [];
    for (let step = 0; step < 13; step++) {
      results.push(twin.step());
    }

    for (let target = 1; target <= 13; target++) {
      const board = rewound(SUM_LOOP, 13, 0);
      const summary = runBatch(board, { maxSteps: target });
      expect(summary.last, `target ${target}`).toEqual(results[target - 1]);
    }
  });

  it('過去の位置で 1 命令も進めなければ、last は undefined（その位置の命令の結果は返さない）', () => {
    const board = rewound(SUM_LOOP, 13, 5);

    expect(runBatch(board, { maxSteps: 0 }).last).toBeUndefined();
    expect(board.lastStep).toBeDefined();
  });

  it('過去の位置から細かく分けて進めても、1 度に進めても、同じ状態に着く', () => {
    const twin = rewound(ENDLESS_COUNTER, 300, 20);
    runBatch(twin, { maxSteps: 400 });

    const board = rewound(ENDLESS_COUNTER, 300, 20);
    let steps = 0;
    // 7 命令ずつなら 58 回で終わる。1 命令も進まない回があれば、そこで失敗させる（回り続けない）。
    for (let batch = 0; batch < 58 && steps < 400; batch++) {
      const summary = runBatch(board, { maxSteps: Math.min(7, 400 - steps) });
      expect(summary.steps, `batch ${batch}`).toBeGreaterThan(0);
      steps += summary.steps;
    }
    expect(steps).toBe(400);

    expect(board.cpu.getState()).toEqual(twin.cpu.getState());
    expect(board.history.length).toBe(twin.history.length);
    expect(board.totalTStates).toBe(twin.totalTStates);
  });
});
