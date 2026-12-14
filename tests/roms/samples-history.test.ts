import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import { Board, runBatch } from '../../src/core';
import type { StepResult } from '../../src/core';
import { SAMPLE_PROGRAMS } from '../../src/roms/samples';
import type { SampleProgram } from '../../src/roms/samples';

// プリセットのサンプルを実際に走らせ、履歴（docs/architecture.md P3-4 / P3-6）で
// 「どの位置へ移っても、そこを実行したときのボードと一致する」ことを確かめる。
//
// サンプルごとに使う命令とデバイスが違うので、手で組んだ短いプログラム
// （tests/core/history/）では通らない組み合わせを、ここで通す。

const assembler = createAsm80Adapter();

const MEMORY_SIZE = 0x10000;

/** 1 本のサンプルで進める命令数。止まるサンプルは、途中から停止中のサイクルになる。 */
const STEPS = 3000;

async function boot(sample: SampleProgram, historyCapacity?: number): Promise<Board> {
  const result = await assembler.assemble(sample.source);
  if (!result.ok) {
    throw new Error(`Assemble failed: ${sample.id}`);
  }
  const board = new Board(historyCapacity === undefined ? {} : { historyCapacity });
  board.loadProgram({ segments: result.program.segments, entry: result.program.entry });
  return board;
}

function bytesOf(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

/**
 * 命令の番号（その命令を進める前）ごとの、人の入力。
 * 入力を読まないサンプルにも同じものを入れる（読まれなくても、戻す対象にはなる）。
 */
const INPUTS: Readonly<Record<number, (board: Board) => void>> = {
  300: (board) => board.dip.setValue(0x85),
  700: (board) => board.uart.receive(bytesOf('Hi\r')),
  1500: (board) => board.dip.toggle(3),
  2200: (board) => board.uart.receive(bytesOf('z')),
  2600: (board) => board.uart.sendBreak(),
};
const INPUT_POSITIONS = Object.keys(INPUTS).map(Number);

/** 巻き戻しの対象になる、ボードの状態のすべて（UART の送信側は対象ではない）。 */
interface Snapshot {
  readonly memory: Uint8Array;
  readonly rest: unknown;
}

function snapshot(board: Board): Snapshot {
  const memory = new Uint8Array(MEMORY_SIZE);
  for (let address = 0; address < MEMORY_SIZE; address++) {
    memory[address] = board.memory.peek(address);
  }
  const { rxCount, rxDroppedCount, breakDetected, rxInterruptEnabled } = board.uart.getState();
  return {
    memory,
    rest: {
      cpu: board.cpu.getState(),
      uart: { received: board.uart.peekReceived(), rxCount, rxDroppedCount, breakDetected, rxInterruptEnabled },
      leds: board.leds.getState(),
      dip: board.dip.getState(),
      sevenSegment: board.sevenSegment.getState(),
      totalSteps: board.totalSteps,
      totalTStates: board.totalTStates,
    },
  };
}

function expectSame(board: Board, expected: Snapshot | undefined, label: string): void {
  expect(expected, label).toBeDefined();
  if (expected === undefined) {
    return;
  }
  const actual = snapshot(board);
  expect(actual.rest, label).toEqual(expected.rest);
  let difference = -1;
  for (let address = 0; address < MEMORY_SIZE && difference < 0; address++) {
    if (actual.memory[address] !== expected.memory[address]) {
      difference = address;
    }
  }
  expect(difference, `${label}: memory`).toBe(-1);
}

/** 固定の種の疑似乱数（0 以上 limit 未満の整数）。 */
function createRandom(seed: number): (limit: number) => number {
  let state = seed >>> 0;
  return (limit) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 0x100000000) * limit);
  };
}

/** 確かめる位置: 両端、入力の前後、あとは乱数で選ぶ。 */
function choosePositions(seed: number): number[] {
  const positions = new Set([0, 1, 2, STEPS - 1, STEPS]);
  for (const input of INPUT_POSITIONS) {
    positions.add(input - 1).add(input).add(input + 1);
  }
  const random = createRandom(seed);
  while (positions.size < 60) {
    positions.add(random(STEPS + 1));
  }
  return [...positions];
}

interface Recorded {
  /** 位置ごとの写し（`positions` に挙げた位置だけ）。その位置での入力を入れた直後。 */
  readonly snapshots: Map<number, Snapshot>;
  /** 位置ごとの結果。`results[n]` は、位置 n + 1 へ着いた命令のもの。 */
  readonly results: StepResult[];
  /** UART へ送られた文字の、すべて。 */
  readonly output: number[];
}

/** 入力を入れながら 1 命令ずつ `STEPS` 命令を進める。 */
function record(board: Board, positions: readonly number[]): Recorded {
  const wanted = new Set(positions);
  const snapshots = new Map<number, Snapshot>();
  const results: StepResult[] = [];
  for (let step = 0; step <= STEPS; step++) {
    INPUTS[step]?.(board);
    if (wanted.has(step)) {
      snapshots.set(step, snapshot(board));
    }
    if (step < STEPS) {
      const result = board.step();
      if (result.status === 'unimplemented') {
        throw new Error(`Unimplemented instruction at 0x${result.pc.toString(16)}`);
      }
      results.push(result);
    }
  }
  return { snapshots, results, output: board.uart.takeOutput() };
}

describe.each(SAMPLE_PROGRAMS.map((sample, index) => ({ sample, index, id: sample.id })))(
  'サンプルと履歴: $id',
  ({ sample, index }) => {
    it('どの位置へ移っても、そこを実行したときのボードと一致する', async () => {
      const board = await boot(sample);
      const positions = choosePositions(100 + index);
      const { snapshots } = record(board, positions);
      expect(board.history.length).toBe(STEPS);

      // 選んだ順（ばらばら）に移る。遠くへも、となりへも、同じ位置へも移る
      for (const position of [...positions, ...positions.slice(0, 10), STEPS, 0, STEPS]) {
        board.history.seek(position);
        expectSame(board, snapshots.get(position), `position ${position}`);
      }
      // 位置を動かしただけでは、UART へ何も送らない
      expect(board.uart.takeOutput()).toEqual([]);
    });

    it('1 命令ずつ戻しても、1 命令ずつ進めても、同じ', async () => {
      const board = await boot(sample);
      const positions = choosePositions(200 + index);
      const { snapshots } = record(board, positions);

      for (let position = STEPS - 1; position >= 0; position--) {
        board.history.stepBack();
        if (snapshots.has(position)) {
          expectSame(board, snapshots.get(position), `back to ${position}`);
        }
      }
      for (let position = 1; position <= STEPS; position++) {
        board.history.stepForward();
        if (snapshots.has(position)) {
          expectSame(board, snapshots.get(position), `forward to ${position}`);
        }
      }
    });

    it('どの位置でも、そこへ着いた命令の結果を作り直せる', async () => {
      const board = await boot(sample);
      const { results } = record(board, []);

      for (let position = 1; position <= STEPS; position++) {
        expect(board.history.resultAt(position), `position ${position}`).toEqual(results[position - 1]);
      }
      board.history.seek(1234);
      expect(board.lastStep).toEqual(results[1233]);
    });

    it('最初へ戻して連続実行すると、記録をなぞって同じ状態に着き、UART へは二重に送らない', async () => {
      const board = await boot(sample);
      const { snapshots, results } = record(board, [STEPS]);

      board.history.seek(0);
      let steps = 0;
      let last: StepResult | undefined;
      // 1 回に 1 命令以上は進むので、STEPS 回あれば終わる。進まない回があれば、そこで失敗させる
      // （回り続けない）。
      for (let batch = 0; batch < STEPS && steps < STEPS && !board.history.isAtLatest; batch++) {
        // 1 フレームぶんずつ進める
        const summary = runBatch(board, { maxSteps: Math.min(333, STEPS - steps) });
        steps += summary.steps;
        last = summary.last ?? last;
        if (summary.stopReason === 'halted') {
          // 記録のなかの停止に着いた。停止中のサイクルは、1 命令ずつ進める
          for (let cycle = 0; cycle < STEPS && !board.history.isAtLatest; cycle++) {
            board.advance();
            steps++;
          }
        } else {
          expect(summary.steps, `batch ${batch}`).toBeGreaterThan(0);
        }
      }

      expect(steps).toBe(STEPS);
      expectSame(board, snapshots.get(STEPS), 'after replay');
      expect(board.uart.takeOutput()).toEqual([]);
      expect(board.history.length).toBe(STEPS);
      if (!board.cpu.halted) {
        expect(last).toEqual(results[STEPS - 1]);
      }
    });

    it('途中へ戻して入力すると、そこから先は新しい実行になる（最初からやり直したときと一致する）', async () => {
      const board = await boot(sample);
      record(board, []);
      board.history.seek(1000);
      board.dip.setValue(0x3C);
      board.uart.receive(bytesOf('Q'));
      expect(board.history.length).toBe(1000);
      for (let step = 1000; step < 1800; step++) {
        board.advance();
      }

      // 同じ入力を、最初から順に入れたボード
      const twin = await boot(sample);
      for (let step = 0; step < 1800; step++) {
        if (step < 1000) {
          INPUTS[step]?.(twin);
        }
        if (step === 1000) {
          twin.dip.setValue(0x3C);
          twin.uart.receive(bytesOf('Q'));
        }
        twin.advance();
      }

      expectSame(board, snapshot(twin), 'after new input');
    });

    it('履歴の容量が小さくても、残っている範囲のどの位置とも一致する', async () => {
      const capacity = 400;
      const board = await boot(sample, capacity);
      const oldest = STEPS - capacity;
      const positions = choosePositions(300 + index).filter((position) => position >= oldest);
      positions.push(oldest, oldest + 1);
      const { snapshots } = record(board, positions);
      expect(board.history.length).toBe(capacity);

      for (const position of [...positions, oldest]) {
        board.history.seek(position - oldest);
        expectSame(board, snapshots.get(position), `position ${position}`);
      }
    });

    it('記録を止めて実行しても、結果は同じ', async () => {
      const recorded = await boot(sample);
      const expected = record(recorded, [STEPS]);

      const board = await boot(sample);
      board.history.setRecording(false);
      const actual = record(board, [STEPS]);

      expectSame(board, expected.snapshots.get(STEPS), 'recording off');
      expect(actual.output).toEqual(expected.output);
      expect(actual.results).toEqual(expected.results);
      expect(board.history.length).toBe(0);
    });
  },
);
