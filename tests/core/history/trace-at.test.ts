import { describe, expect, it } from 'vitest';
import { Board } from '../../../src/core';
import type { ProgramImage, StepResult } from '../../../src/core';
import type { StepTrace } from '../../../src/core/cpu/step-trace';

// ステップの記録を読む入口（docs/architecture.md S2a-3 (d)）: `History.traceAt` と `Board.lastTrace`。

const HALT = 0x76;
const EI = 0xFB;

function image(entry: number, segments: Record<number, ArrayLike<number>>): ProgramImage {
  return {
    entry,
    segments: Object.entries(segments).map(([address, bytes]) => ({
      address: Number(address),
      bytes,
    })),
  };
}

/** 割り込みで動くエコー（HALT で待ち、届いた文字を送り返して LED に出す）。ROM への書き込みも 1 回する。 */
const PROGRAM = image(0x0000, {
  0x0000: [
    0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
    0x3E, 0x04, //       0003: LD A,0x04
    0xD3, 0x01, //       0005: OUT (0x01),A
    0x32, 0x00, 0x01, // 0007: LD (0x0100),A   ; ROM なので書けない
    0xED, 0x56, //       000A: IM 1
    EI, //               000C: EI
    HALT, //             000D: HALT            ← wait
    0x18, 0xFD, //       000E: JR 0x000D
  ],
  0x0038: [
    0xF5, //             0038: PUSH AF
    0xDB, 0x00, //       0039: IN A,(0x00)
    0xD3, 0x00, //       003B: OUT (0x00),A
    0xD3, 0x10, //       003D: OUT (0x10),A
    0xF1, //             003F: POP AF
    EI, //               0040: EI
    0xED, 0x4D, //       0041: RETI
  ],
});

interface TraceCopy {
  readonly before: number[];
  readonly accesses: number[][];
  readonly status: StepTrace['status'];
  readonly interrupt: StepTrace['interrupt'] | undefined;
  readonly tStates: number;
}

function copyOf(trace: StepTrace | undefined): TraceCopy | undefined {
  if (trace === undefined) {
    return undefined;
  }
  return {
    before: Array.from(trace.before),
    accesses: Array.from({ length: trace.accessCount }, (_, index) => [
      trace.accessKind[index] ?? -1,
      trace.accessAddress[index] ?? -1,
      trace.accessValue[index] ?? -1,
      trace.accessNewValue[index] ?? -1,
    ]),
    status: trace.status,
    // 種類は、割り込みの受け付けのときだけ意味を持つ。
    interrupt: trace.status === 'interrupt' ? trace.interrupt : undefined,
    tStates: trace.tStates,
  };
}

/**
 * 準備・停止中のサイクル（Step）・INT・NMI を含めて進め、ステップごとの CPU の記録の写しと結果を返す。
 */
function runRecorded(board: Board): { traces: TraceCopy[]; results: StepResult[] } {
  const traces: TraceCopy[] = [];
  const results: StepResult[] = [];
  const advance = (): void => {
    board.advance();
    const trace = copyOf(board.cpu.lastTrace);
    const result = board.lastStep;
    if (trace === undefined || result === undefined) {
      throw new Error('the CPU has no trace right after a step');
    }
    traces.push(trace);
    results.push(result);
  };
  for (let index = 0; index < 7; index++) {
    advance(); // 準備と、HALT の実行
  }
  advance(); // 停止中の 1 サイクル
  board.uart.receive(0x41);
  for (let index = 0; index < 8; index++) {
    advance(); // INT の受け付けと、割り込み処理（RETI まで）
  }
  if (board.cpu.pc !== 0x000E) {
    throw new Error(`expected to be back from the handler: ${board.cpu.pc}`);
  }
  advance(); // JR
  advance(); // HALT
  board.cpu.requestNmi();
  advance(); // NMI の受け付け（0x0066 は NOP）
  advance();
  return { traces, results };
}

describe('History.traceAt', () => {
  it('位置 p の記録は、p 番目のステップを実行した直後の CPU の記録と同じ', () => {
    const board = new Board();
    board.loadProgram(PROGRAM);
    const { traces } = runRecorded(board);
    const statuses = new Set(traces.map((trace) => `${trace.status}/${trace.interrupt ?? ''}`));
    // 種類がそろっていること（テストの前提）。
    expect([...statuses].sort()).toEqual(['executed/', 'halted/', 'interrupt/INT', 'interrupt/NMI']);

    const history = board.history;
    expect(history.length).toBe(traces.length);
    for (let position = 1; position <= history.length; position++) {
      expect(copyOf(history.traceAt(position)), `position ${position}`).toEqual(traces[position - 1]);
    }
    // 位置を動かしても、読む記録は同じ。
    history.seek(3);
    for (let position = history.length; position >= 1; position--) {
      expect(copyOf(history.traceAt(position)), `position ${position}`).toEqual(traces[position - 1]);
    }
  });

  it('位置 0 と、1〜length の整数でない位置では undefined', () => {
    const board = new Board();
    board.loadProgram(PROGRAM);
    expect(board.history.traceAt(1)).toBeUndefined();
    runRecorded(board);
    const length = board.history.length;
    for (const position of [0, -1, length + 1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(board.history.traceAt(position), String(position)).toBeUndefined();
    }
    expect(board.history.traceAt(length)).toBeDefined();
  });

  it('容量を越えて古い記録を捨てた後も、位置で数える', () => {
    const board = new Board({ historyCapacity: 4 });
    board.loadProgram(PROGRAM);
    const { traces } = runRecorded(board);
    expect(board.history.length).toBe(4);
    const kept = traces.slice(-4);
    for (let position = 1; position <= 4; position++) {
      expect(copyOf(board.history.traceAt(position))).toEqual(kept[position - 1]);
    }
  });

  it('traceAt と resultAt を交互に呼んでも、resultAt は実行したときの結果と同じ', () => {
    const board = new Board();
    board.loadProgram(PROGRAM);
    const { results } = runRecorded(board);
    const history = board.history;
    for (let position = 1; position <= history.length; position++) {
      history.traceAt(history.length + 1 - position);
      expect(history.resultAt(position), `position ${position}`).toEqual(results[position - 1]);
    }
  });
});

describe('Board.lastTrace', () => {
  it('実行した直後は、CPU の記録そのもの（写さない）', () => {
    const board = new Board();
    board.loadProgram(PROGRAM);
    board.advance();
    expect(board.cpu.lastTrace).toBeDefined();
    expect(board.lastTrace).toBe(board.cpu.lastTrace);
  });

  it('位置を動かした後と、記録を当てて進んだ後は、その位置の記録', () => {
    const board = new Board();
    board.loadProgram(PROGRAM);
    const { traces } = runRecorded(board);
    const history = board.history;

    history.seek(5);
    expect(board.cpu.lastTrace).toBeUndefined();
    expect(copyOf(board.lastTrace)).toEqual(traces[4]);

    board.advance(); // 記録を当てて進む
    expect(history.position).toBe(6);
    expect(board.cpu.lastTrace).toBeUndefined();
    expect(copyOf(board.lastTrace)).toEqual(traces[5]);

    history.seek(history.length);
    expect(copyOf(board.lastTrace)).toEqual(traces.at(-1));
  });

  it('位置 0・配置の直後・記録を切って位置を持たないときは、実行した直後でなければ undefined', () => {
    const board = new Board();
    board.loadProgram(PROGRAM);
    expect(board.lastTrace).toBeUndefined();

    runRecorded(board);
    board.history.seek(0);
    expect(board.lastTrace).toBeUndefined();

    board.history.setRecording(false);
    expect(board.lastTrace).toBeUndefined();
    board.advance();
    expect(board.lastTrace).toBe(board.cpu.lastTrace);
  });
});
