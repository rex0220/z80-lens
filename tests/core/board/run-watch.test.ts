import { describe, expect, it } from 'vitest';
import { Board, WatchSet, runBatch } from '../../../src/core';
import type { ProgramImage, RunLimits, RunSummary, WatchHit, WatchTarget } from '../../../src/core';

// 連続実行と Watchpoint（docs/architecture.md S2a-3 (c)）。照合の決まりは watch.test.ts。

const HALT = 0x76;
const EI = 0xFB;

function createBoard(program: readonly number[], entry = 0x0000): Board {
  const board = new Board();
  board.loadProgram({ entry, segments: [{ address: entry, bytes: program }] });
  return board;
}

function image(entry: number, segments: Record<number, ArrayLike<number>>): ProgramImage {
  return {
    entry,
    segments: Object.entries(segments).map(([address, bytes]) => ({
      address: Number(address),
      bytes,
    })),
  };
}

function watch(...targets: WatchTarget[]): WatchSet {
  return new WatchSet(targets);
}

function memory(access: 'read' | 'write' | 'readwrite', start: number, end = start): WatchTarget {
  return { kind: 'memory', access, start, end };
}

function run(board: Board, limits: Partial<RunLimits> = {}): RunSummary {
  return runBatch(board, { maxSteps: 1000, ...limits });
}

/**
 * メモリと I/O に 1 回ずつ触れて止まる（7 命令）。
 * プログラムは ROM（0x0000〜0x3FFF）に、データは RAM に置かれる。
 */
const TOUCH = [
  0x21, 0x00, 0x80, // 0000: LD HL,0x8000    10 T
  0x3E, 0x2A, //       0003: LD A,0x2A       7 T
  0x77, //             0005: LD (HL),A       7 T   ← 0x8000 に書く
  0x46, //             0006: LD B,(HL)       7 T   ← 0x8000 を読む
  0xD3, 0x10, //       0007: OUT (0x10),A   11 T
  0x32, 0x00, 0x01, // 0009: LD (0x0100),A  13 T   ← ROM なので書けない
  HALT, //             000C: HALT
] as const;

describe('runBatch + Watchpoint: 当たった命令の後で止まる', () => {
  it('書き込み: 当たった命令は実行済みで、PC は次の命令', () => {
    const board = createBoard(TOUCH);
    const summary = run(board, { watchpoints: watch(memory('write', 0x8000)) });

    expect(summary.stopReason).toBe('watchpoint');
    expect(summary.steps).toBe(3);
    expect(summary.tStates).toBe(24);
    expect(summary.last?.pc).toBe(0x0005);
    expect(summary.last?.bytes).toEqual([0x77]);
    expect(summary.watch).toEqual<WatchHit>({
      index: 0,
      access: 'write',
      address: 0x8000,
      value: 0x2A,
      writeStatus: 'written',
    });
    expect(board.cpu.pc).toBe(0x0006);
    expect(board.memory.peek(0x8000)).toBe(0x2A);
    expect(board.totalSteps).toBe(3);
  });

  it('止まった後の Run は、次の命令から続ける', () => {
    const board = createBoard(TOUCH);
    const watchpoints = watch(memory('write', 0x8000));
    run(board, { watchpoints });

    const summary = run(board, { watchpoints });
    expect(summary.stopReason).toBe('halted');
    expect(summary.steps).toBe(4);
    expect(summary.watch).toBeUndefined();
    expect(board.cpu.getState().B).toBe(0x2A);
  });

  it('読み出し: 読んだ値を返す', () => {
    const board = createBoard(TOUCH);
    const summary = run(board, { watchpoints: watch(memory('read', 0x8000)) });
    expect(summary.stopReason).toBe('watchpoint');
    expect(summary.steps).toBe(4);
    expect(summary.last?.pc).toBe(0x0006);
    expect(summary.watch).toMatchObject({ access: 'read', address: 0x8000, value: 0x2A });
    expect(board.cpu.pc).toBe(0x0007);
  });

  it('取り出し（オペコード・即値）では止まらない', () => {
    const board = createBoard(TOUCH);
    const summary = run(board, {
      watchpoints: watch(memory('read', 0x0000, 0x000C), memory('readwrite', 0x0000, 0x000C)),
    });
    expect(summary.stopReason).toBe('halted');
    expect(summary.steps).toBe(7);
    expect(summary.watch).toBeUndefined();
  });

  it('I/O の出力: 出した値を返す。入力の条件では止まらない', () => {
    const output = createBoard(TOUCH);
    const summary = run(output, { watchpoints: watch({ kind: 'io', direction: 'out', port: 0x10 }) });
    expect(summary.stopReason).toBe('watchpoint');
    expect(summary.steps).toBe(5);
    expect(summary.watch).toMatchObject({ access: 'out', address: 0x10, value: 0x2A });
    expect(output.cpu.pc).toBe(0x0009);

    const input = createBoard(TOUCH);
    expect(run(input, { watchpoints: watch({ kind: 'io', direction: 'in', port: 0x10 }) }).stopReason).toBe(
      'halted',
    );
  });

  it('I/O のポートは下位 8 ビットで比べる（IN A,(C) の B は上位の番地線）', () => {
    const board = createBoard([
      0x01, 0x10, 0x12, // 0000: LD BC,0x1210
      0xED, 0x78, //       0003: IN A,(C)
      HALT,
    ]);
    const summary = run(board, { watchpoints: watch({ kind: 'io', direction: 'in', port: 0x10 }) });
    expect(summary.stopReason).toBe('watchpoint');
    expect(summary.steps).toBe(2);
    expect(summary.watch).toMatchObject({ access: 'in', address: 0x10 });
  });

  it('ROM なので書けなかった書き込みでも止まり、そのことを返す（メモリは変わらない）', () => {
    const board = createBoard(TOUCH);
    const before = board.memory.peek(0x0100);
    const summary = run(board, { watchpoints: watch(memory('write', 0x0100)) });
    expect(summary.stopReason).toBe('watchpoint');
    expect(summary.steps).toBe(6);
    expect(summary.watch).toEqual<WatchHit>({
      index: 0,
      access: 'write',
      address: 0x0100,
      value: 0x2A,
      writeStatus: 'rom-protected',
    });
    expect(board.memory.peek(0x0100)).toBe(before);
    expect(board.cpu.pc).toBe(0x000C);
  });

  it('記録を切っていても止まる', () => {
    const board = createBoard(TOUCH);
    board.history.setRecording(false);
    const summary = run(board, { watchpoints: watch(memory('write', 0x8000)) });
    expect(summary.stopReason).toBe('watchpoint');
    expect(summary.steps).toBe(3);
    expect(summary.last?.pc).toBe(0x0005);
    expect(board.history.length).toBe(0);
  });
});

describe('runBatch + Watchpoint: ほかの止まる理由との順序', () => {
  it('上限ちょうどの命令で当たれば、Watchpoint で止まる', () => {
    const watchpoints = watch(memory('write', 0x8000));
    expect(runBatch(createBoard(TOUCH), { maxSteps: 3, watchpoints }).stopReason).toBe('watchpoint');
    expect(runBatch(createBoard(TOUCH), { maxTStates: 24, watchpoints }).stopReason).toBe('watchpoint');
    expect(runBatch(createBoard(TOUCH), { maxSteps: 2, watchpoints }).stopReason).toBe('limit');
  });

  it('ブレークポイントは命令の前、Watchpoint は命令の後', () => {
    const watchpoints = watch(memory('write', 0x8000));

    // 当たる命令そのものがブレークポイントなら、実行する前にブレークポイントで止まる。
    const before = createBoard(TOUCH);
    expect(run(before, { watchpoints, breakpoints: new Set([0x0005]) })).toMatchObject({
      stopReason: 'breakpoint',
      steps: 2,
      watch: undefined,
    });

    // 次の命令がブレークポイントでも、先に Watchpoint で止まる。
    const after = createBoard(TOUCH);
    const breakpoints = new Set([0x0006]);
    expect(run(after, { watchpoints, breakpoints })).toMatchObject({
      stopReason: 'watchpoint',
      steps: 3,
    });
    // 続きは、最初の命令のブレークポイントを無視するかで決まる（今までの Run と同じ）。
    expect(run(after, { watchpoints, breakpoints })).toMatchObject({
      stopReason: 'breakpoint',
      steps: 0,
    });
    expect(run(after, { watchpoints, breakpoints, ignoreBreakpointAtStart: true })).toMatchObject({
      stopReason: 'halted',
      steps: 4,
    });
  });

  it('当たらない Watchpoint は、ほかの止まる理由の結果を変えない（watch は undefined）', () => {
    const watchpoints = watch(memory('readwrite', 0xC000), { kind: 'interrupt', interrupt: 'both' });
    const cases: { program: readonly number[]; limits: Partial<RunLimits>; reason: string }[] = [
      { program: TOUCH, limits: { maxSteps: 2 }, reason: 'limit' },
      { program: TOUCH, limits: { breakpoints: new Set([0x0007]) }, reason: 'breakpoint' },
      { program: TOUCH, limits: {}, reason: 'halted' },
      { program: [EI, HALT], limits: {}, reason: 'waiting' },
      { program: [0x00, 0xED, 0x00], limits: {}, reason: 'unimplemented' },
    ];
    for (const { program, limits, reason } of cases) {
      const expected = run(createBoard(program), limits);
      const actual = run(createBoard(program), { ...limits, watchpoints });
      expect(actual.stopReason).toBe(reason);
      expect(actual).toEqual(expected);
      expect(actual.watch).toBeUndefined();
    }
  });

  it('空の Watchpoint は、渡さないのと同じ', () => {
    const expected = run(createBoard(TOUCH));
    const board = createBoard(TOUCH);
    const actual = run(board, { watchpoints: watch() });
    expect(actual).toEqual(expected);
    expect(actual).toMatchObject({ stopReason: 'halted', steps: 7, watch: undefined });
  });
});

describe('runBatch + Watchpoint: くり返す命令', () => {
  /** 0x0100 から 0x8000 へ 3 バイト写す。 */
  const COPY = [
    0x21, 0x00, 0x01, // 0000: LD HL,0x0100
    0x11, 0x00, 0x80, // 0003: LD DE,0x8000
    0x01, 0x03, 0x00, // 0006: LD BC,3
    0xED, 0xB0, //       0009: LDIR
    HALT, //             000B: HALT
  ] as const;

  it('LDIR は、くり返しの 1 回ごとに当たる（続ける回は PC が LDIR に戻っている）', () => {
    const board = createBoard(COPY);
    const watchpoints = watch(memory('write', 0x8000, 0x8002));
    const stops = [0, 1, 2].map(() => {
      const summary = run(board, { watchpoints });
      return {
        reason: summary.stopReason,
        steps: summary.steps,
        address: summary.watch?.address,
        lastPc: summary.last?.pc,
        pc: board.cpu.pc,
      };
    });
    expect(stops).toEqual([
      { reason: 'watchpoint', steps: 4, address: 0x8000, lastPc: 0x0009, pc: 0x0009 },
      { reason: 'watchpoint', steps: 1, address: 0x8001, lastPc: 0x0009, pc: 0x0009 },
      { reason: 'watchpoint', steps: 1, address: 0x8002, lastPc: 0x0009, pc: 0x000B },
    ]);
    expect(run(board, { watchpoints }).stopReason).toBe('halted');
  });

  it('読み出しの条件も、くり返しの 1 回ごとに当たる', () => {
    const board = createBoard(COPY);
    const watchpoints = watch(memory('read', 0x0100, 0x0102));
    const addresses = [0, 1, 2].map(() => run(board, { watchpoints }).watch?.address);
    expect(addresses).toEqual([0x0100, 0x0101, 0x0102]);
  });
});

describe('runBatch + Watchpoint: 割り込み', () => {
  /** 割り込みを許して HALT で待つ（6 命令）。待つ HALT は 0x000A、戻り先は 0x000B。 */
  const MAIN = [
    0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
    0x3E, 0x04, //       0003: LD A,0x04
    0xD3, 0x01, //       0005: OUT (0x01),A   ; 受信割り込みを許可
    0xED, 0x56, //       0007: IM 1
    EI, //               0009: EI
    HALT, //             000A: HALT
    0x18, 0xFD, //       000B: JR 0x000A
  ] as const;
  /** 届いた文字を読んで戻る。 */
  const HANDLER = [
    0xDB, 0x00, //       0038: IN A,(0x00)
    EI, //               003A: EI
    0xED, 0x4D, //       003B: RETI
  ] as const;

  function waitingBoard(): Board {
    const board = new Board();
    board.loadProgram(image(0x0000, { 0x0000: MAIN, 0x0038: HANDLER }));
    expect(run(board)).toMatchObject({ stopReason: 'waiting', steps: 6 });
    return board;
  }

  it('HALT で待っていて INT が来たら、受け付けの直後に止まる', () => {
    const board = waitingBoard();
    board.uart.receive(0x41);
    const summary = run(board, { watchpoints: watch({ kind: 'interrupt', interrupt: 'INT' }) });
    expect(summary.stopReason).toBe('watchpoint');
    expect(summary.steps).toBe(1);
    expect(summary.last?.status).toBe('interrupt');
    expect(summary.last?.interrupt).toBe('INT');
    expect(summary.watch).toEqual<WatchHit>({
      index: 0,
      access: 'INT',
      address: undefined,
      value: undefined,
      writeStatus: undefined,
    });
    expect(board.cpu.pc).toBe(0x0038);
  });

  it('NMI の受け付けの直後に止まる。INT だけの条件では止まらない', () => {
    const nmi = waitingBoard();
    nmi.cpu.requestNmi();
    const summary = run(nmi, { watchpoints: watch({ kind: 'interrupt', interrupt: 'NMI' }) });
    expect(summary).toMatchObject({ stopReason: 'watchpoint', steps: 1, watch: { access: 'NMI' } });
    expect(nmi.cpu.pc).toBe(0x0066);

    const intOnly = waitingBoard();
    intOnly.cpu.requestNmi();
    const passed = runBatch(intOnly, {
      maxSteps: 50,
      watchpoints: watch({ kind: 'interrupt', interrupt: 'INT' }),
    });
    expect(passed.stopReason).toBe('limit');
  });

  it('受け付けで戻り先を積む書き込みにも当たる（割り込みの条件があれば、そちらを返す）', () => {
    const stack = waitingBoard();
    stack.uart.receive(0x41);
    const summary = run(stack, { watchpoints: watch(memory('write', 0xEFFE, 0xEFFF)) });
    expect(summary).toMatchObject({ stopReason: 'watchpoint', steps: 1 });
    expect(summary.last?.status).toBe('interrupt');
    expect(summary.watch).toEqual<WatchHit>({
      index: 0,
      access: 'write',
      address: 0xEFFF,
      value: 0x00,
      writeStatus: 'written',
    });

    const both = waitingBoard();
    both.uart.receive(0x41);
    const first = run(both, {
      watchpoints: watch(memory('write', 0xEFFE, 0xEFFF), { kind: 'interrupt', interrupt: 'both' }),
    });
    expect(first.watch).toMatchObject({ index: 1, access: 'INT' });
  });

  it('割り込み処理の中の I/O で止まり、続きは処理から戻る', () => {
    const board = waitingBoard();
    board.uart.receive(0x41);
    const watchpoints = watch({ kind: 'io', direction: 'in', port: 0x00 });
    const summary = run(board, { watchpoints });
    expect(summary).toMatchObject({
      stopReason: 'watchpoint',
      steps: 2,
      watch: { access: 'in', address: 0x00, value: 0x41 },
    });
    expect(board.cpu.pc).toBe(0x003A);
    expect(run(board, { watchpoints })).toMatchObject({ stopReason: 'waiting' });
    expect(board.cpu.pc).toBe(0x000B);
  });
});

describe('runBatch + Watchpoint: 過去の位置からの実行', () => {
  /** 0x8000〜0x8004 に 5〜1 を書き、1 回ごとにポート 0x10 へ出す。 */
  const FILL = [
    0x21, 0x00, 0x80, // 0000: LD HL,0x8000
    0x06, 0x05, //       0003: LD B,5
    0x70, //             0005: LD (HL),B      ← loop
    0x23, //             0006: INC HL
    0xD3, 0x10, //       0007: OUT (0x10),A
    0x10, 0xFA, //       0009: DJNZ 0x0005
    HALT, //             000B: HALT
  ] as const;

  function watchpoints(): WatchSet {
    return watch(memory('write', 0x8001, 0x8003), { kind: 'io', direction: 'out', port: 0x10 });
  }

  interface Stop {
    readonly position: number;
    readonly totalSteps: number;
    readonly pc: number;
    readonly lastPc: number | undefined;
    readonly watch: WatchHit | undefined;
  }

  /**
   * 止まるたびに記録しながら、HALT まで走らせる。このプログラムで止まるのは多くて 8 回なので、
   * 16 回を越えたら失敗にする（止まった後の Run が先へ進まなくなっても、走り続けない）。
   */
  function runToHalt(board: Board, set: WatchSet): { stops: Stop[]; replayed: boolean[] } {
    const stops: Stop[] = [];
    const replayed: boolean[] = [];
    for (let count = 0; count <= 16; count++) {
      const summary = run(board, { watchpoints: set });
      if (summary.stopReason !== 'watchpoint') {
        expect(summary.stopReason).toBe('halted');
        return { stops, replayed };
      }
      stops.push({
        position: board.history.position,
        totalSteps: board.totalSteps,
        pc: board.cpu.pc,
        lastPc: summary.last?.pc,
        watch: summary.watch,
      });
      // CPU の記録が無ければ、履歴の記録をなぞって当たった。
      replayed.push(board.cpu.lastTrace === undefined);
    }
    throw new Error('runToHalt stopped at watchpoints more than 16 times');
  }

  it('記録をなぞって当たる位置は、実際に実行したときと同じ', () => {
    const live = createBoard(FILL);
    const expected = runToHalt(live, watchpoints());
    expect(expected.stops.length).toBe(8); // 書き込み 3 回 + 出力 5 回
    expect(expected.replayed.every((value) => !value)).toBe(true);

    live.history.seek(0);
    const replay = runToHalt(live, watchpoints());
    expect(replay.stops).toEqual(expected.stops);
    expect(replay.replayed.every((value) => value)).toBe(true);
  });

  it('途中の位置から: その先の当たりから同じ', () => {
    const live = createBoard(FILL);
    const expected = runToHalt(live, watchpoints()).stops;
    const from = expected[2]?.position ?? 0;
    live.history.seek(from);
    const replay = runToHalt(live, watchpoints()).stops;
    expect(replay).toEqual(expected.filter((stop) => stop.position > from));
  });

  it('なぞって最新の位置に着いたら、そのまま実行して照合を続ける', () => {
    const expected = runToHalt(createBoard(FILL), watchpoints()).stops;

    // 2 つ目の当たりまで実行してから最初に戻り、HALT まで走らせる。
    const board = createBoard(FILL);
    run(board, { watchpoints: watchpoints() });
    run(board, { watchpoints: watchpoints() });
    board.history.seek(0);
    const { stops, replayed } = runToHalt(board, watchpoints());
    expect(stops).toEqual(expected);
    expect(replayed).toEqual(expected.map((_, index) => index < 2));
  });
});
