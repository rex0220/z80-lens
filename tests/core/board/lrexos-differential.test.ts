// lrexos モードの道の確認: CP/M モードのボードと、同じ操作の並びで比べる。
// 設計: docs/architecture.md S4a-4 (c)「2 つのモードを比べる」。
//
// lrexos モードのボードだけが、部品の内部の道（門を見ない）と `History.forBoard` を通る。
// 標準モード・CP/M モードは、Stage 4a の前と同じ作り方のままなので、既存のテストは、内部の道を
// 通らない。そこで、分岐にならない操作（実行・戻る・進む・`seek`・最新の位置での入力・記録の
// 切り替え・履歴の消去・Reset・プログラムの配置）を 2 つのボードに同じ順で行い、1 操作ごとに、
// CPU・メモリ・デバイス・履歴の位置と累計・直前の結果・UART の出力が同じになることを確かめる。
import { describe, expect, it } from 'vitest';
import {
  Board,
  MEMORY_SIZE,
  PORT_DIP_SWITCH,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  runBatch,
} from '../../../src/core';
import type { ProgramImage } from '../../../src/core';

const ENTRY = 0x0100;

/**
 * 割り込みの処理（IM 1。0x0038）と、ループ。
 *
 * - 割り込み: UART のデータを読み、LED と UART へ出す
 * - ループ: メモリへの書き込み、7 セグメント、DIP スイッチの読み出し、スタック、UART のステータス
 */
const MAIN: ProgramImage = {
  entry: ENTRY,
  segments: [
    {
      address: 0x0038,
      bytes: [
        0xDB, PORT_UART_DATA, //   0038: IN A,(0x00)
        0xD3, PORT_LED, //         003A: OUT (0x10),A
        0xD3, PORT_UART_DATA, //   003C: OUT (0x00),A
        0xFB, //                   003E: EI
        0xED, 0x4D, //             003F: RETI
      ],
    },
    {
      address: ENTRY,
      bytes: [
        0x31, 0x00, 0xF0, //       0100: LD SP,0xF000
        0xED, 0x56, //             0103: IM 1
        0x3E, 0x04, //             0105: LD A,0x04
        0xD3, PORT_UART_STATUS, // 0107: OUT (0x01),A   （受信割り込みを許可）
        0xFB, //                   0109: EI
        0x04, //                   010A: INC B
        0x78, //                   010B: LD A,B
        0x32, 0x00, 0x80, //       010C: LD (0x8000),A
        0xD3, PORT_SEVEN_SEGMENT_BASE, // 010F: OUT (0x12),A
        0xDB, PORT_DIP_SWITCH, //  0111: IN A,(0x11)
        0xD3, PORT_SEVEN_SEGMENT_BASE + 1, // 0113: OUT (0x13),A
        0xC5, //                   0115: PUSH BC
        0xE1, //                   0116: POP HL
        0xDB, PORT_UART_STATUS, // 0117: IN A,(0x01)
        0x18, 0xEF, //             0119: JR 0x010A
      ],
    },
  ],
};

/** 割り込みを使わず、UART を読んで返すだけのプログラム（制御ポートで、受信 FIFO を消す）。 */
const ECHO: ProgramImage = {
  entry: 0x0200,
  segments: [
    {
      address: 0x0200,
      bytes: [
        0xDB, PORT_UART_DATA, //   0200: IN A,(0x00)
        0xD3, PORT_UART_DATA, //   0202: OUT (0x00),A
        0x32, 0x10, 0x90, //       0204: LD (0x9010),A
        0x3C, //                   0207: INC A
        0x20, 0xF6, //             0208: JR NZ,0x0200
        0x3E, 0x03, //             020A: LD A,0x03
        0xD3, PORT_UART_STATUS, // 020C: OUT (0x01),A   （受信 FIFO と Break の印を消す）
        0x18, 0xF0, //             020E: JR 0x0200
      ],
    },
  ],
};

function memoryHash(board: Board): number {
  let hash = 0x811C9DC5;
  for (let address = 0; address < MEMORY_SIZE; address++) {
    hash = Math.imul(hash ^ board.memory.peek(address), 0x01000193) >>> 0;
  }
  return hash;
}

/** 2 つのモードで同じになるはずのもの。 */
function view(board: Board) {
  return {
    cpu: board.cpu.getState(),
    memory: memoryHash(board),
    uart: board.uart.getState(),
    received: board.uart.peekReceived(),
    leds: board.leds.getState(),
    dip: board.dip.getState(),
    sevenSegment: board.sevenSegment.getState(),
    keys: board.keys.getState(),
    entry: board.entry,
    length: board.history.length,
    position: board.history.position,
    isAtLatest: board.history.isAtLatest,
    recording: board.history.recording,
    steps: board.totalSteps,
    tStates: board.totalTStates,
    lastStep: board.lastStep,
    resultHere: board.history.resultAt(board.history.position),
  };
}

/** 2 つのボードに、同じ操作を行う。1 操作ごとに比べる。 */
class Pair {
  readonly cpm: Board;
  readonly lrexos: Board;
  private count = 0;

  constructor(historyCapacity: number) {
    this.cpm = new Board({ mode: 'cpm', historyCapacity });
    this.lrexos = new Board({ mode: 'lrexos', historyCapacity });
  }

  /** 分岐にならない操作を、両方に行い、戻り値と状態を比べる。 */
  both<T>(label: string, operation: (board: Board) => T): T {
    this.count++;
    const where = `#${this.count} ${label}`;
    const fromCpm = operation(this.cpm);
    const fromLrexos = operation(this.lrexos);
    expect(fromLrexos, where).toEqual(fromCpm);
    expect(view(this.lrexos), where).toEqual(view(this.cpm));
    // 門は、位置に従う（CP/M モードは、いつも開）。
    expect(this.lrexos.gateState, where).toBe(this.lrexos.history.isAtLatest ? 'open' : 'past');
    expect(this.cpm.gateState, where).toBe('open');
    return fromLrexos;
  }

  get isAtLatest(): boolean {
    return this.lrexos.history.isAtLatest;
  }

  get length(): number {
    return this.lrexos.history.length;
  }

  get operations(): number {
    return this.count;
  }
}

/** 種から決まる乱数（0 以上 1 未満）。 */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('lrexos モードと CP/M モードを、同じ操作の並びで比べる', () => {
  it('決めた並び: 実行・戻る・進む・seek・入力・記録の切り替え・消去・Reset・プログラムの配置', () => {
    const pair = new Pair(64);
    pair.both('loadProgram', (board) => board.loadProgram(MAIN));
    pair.both('receive（記録の無いとき）', (board) => board.uart.receive([0x61, 0x62]));
    for (let step = 0; step < 12; step++) {
      pair.both('step', (board) => board.step());
    }
    pair.both('runBatch 30', (board) => runBatch(board, { maxSteps: 30 }));
    pair.both('takeOutput', (board) => board.uart.takeOutput());

    // 最新の位置での入力。
    pair.both('dip.setValue', (board) => board.dip.setValue(0xA5));
    pair.both('dip.toggle', (board) => board.dip.toggle(1));
    pair.both('receive', (board) => board.uart.receive(0x63));
    pair.both('sendBreak', (board) => board.uart.sendBreak());
    pair.both('runBatch 15', (board) => runBatch(board, { maxSteps: 15 }));

    // 戻る・進む。
    for (let step = 0; step < 20; step++) {
      pair.both('stepBack', (board) => board.history.stepBack());
    }
    for (let step = 0; step < 7; step++) {
      pair.both('stepForward', (board) => board.history.stepForward());
    }
    pair.both('seek 0', (board) => board.history.seek(0));
    pair.both('stepBack（位置 0）', (board) => board.history.stepBack());
    pair.both('seek 中ほど', (board) => board.history.seek(Math.floor(board.history.length / 2)));
    for (let step = 0; step < 5; step++) {
      pair.both('過去の位置からの step', (board) => board.step());
    }
    pair.both('過去の位置からの advance', (board) => board.advance());
    pair.both('過去の位置からの runBatch 10', (board) => runBatch(board, { maxSteps: 10 }));
    pair.both('find', (board) => board.history.find({ kind: 'pc', address: 0x0038 }, 'backward'));
    pair.both('最新を越える runBatch', (board) => runBatch(board, { maxSteps: 100 }));
    expect(pair.isAtLatest).toBe(true);
    // 履歴の上限（64）を越えて、古い記録が捨てられている。
    expect(pair.length).toBe(64);
    pair.both('seek 0（いちばん古い記録）', (board) => board.history.seek(0));
    pair.both('seek 最新', (board) => board.history.seek(board.history.length));
    pair.both('stepForward（最新）', (board) => board.history.stepForward());
    pair.both('takeOutput', (board) => board.uart.takeOutput());

    // 記録の切り替え（最新の位置）。
    pair.both('setRecording(false)', (board) => board.history.setRecording(false));
    pair.both('receive（記録なし）', (board) => board.uart.receive([0x64, 0x65]));
    pair.both('runBatch 20（記録なし）', (board) => runBatch(board, { maxSteps: 20 }));
    pair.both('step（記録なし）', (board) => board.step());
    pair.both('setRecording(true)', (board) => board.history.setRecording(true));
    pair.both('runBatch 9', (board) => runBatch(board, { maxSteps: 9 }));
    pair.both('stepBack', (board) => board.history.stepBack());
    pair.both('seek 最新', (board) => board.history.seek(board.history.length));

    // 履歴の消去・Reset・プログラムの配置（最新の位置）。
    pair.both('history.clear', (board) => board.history.clear());
    pair.both('runBatch 5', (board) => runBatch(board, { maxSteps: 5 }));
    pair.both('reset', (board) => board.reset());
    pair.both('runBatch 25', (board) => runBatch(board, { maxSteps: 25 }));
    pair.both('history.reset', (board) => board.history.reset());
    pair.both('loadProgram（別のプログラム）', (board) => board.loadProgram(ECHO));
    pair.both('receive', (board) => board.uart.receive([0x41, 0x42, 0xFF, 0x43, 0x44]));
    pair.both('runBatch 40', (board) => runBatch(board, { maxSteps: 40 }));
    pair.both('seek 3', (board) => board.history.seek(3));
    pair.both('runBatch 37', (board) => runBatch(board, { maxSteps: 37 }));
    pair.both('takeOutput', (board) => board.uart.takeOutput());
    // 0xFF を読むと、`INC A` で 0 になり、ループを抜けて 0x020A に着く。
    pair.both('receive 0xFF', (board) => board.uart.receive(0xFF));
    const atBreakpoint = pair.both('breakpoint', (board) =>
      runBatch(board, { maxSteps: 50, breakpoints: new Set([0x020A]) }),
    );
    expect(atBreakpoint.stopReason).toBe('breakpoint');
    expect(pair.lrexos.cpu.pc).toBe(0x020A);
    const byTStates = pair.both('maxTStates', (board) => runBatch(board, { maxTStates: 200 }));
    expect(byTStates.stopReason).toBe('limit');
    expect(byTStates.tStates).toBeGreaterThanOrEqual(200);
    pair.both('takeOutput', (board) => board.uart.takeOutput());

    // キー入力・DIP スイッチ・記録の設定を変えてから、Reset とプログラムの配置（どれも、Reset では変わらない決まり）。
    pair.both('keys.setValue', (board) => board.keys.setValue(0x3C));
    pair.both('keys.setKey', (board) => board.keys.setKey(7, true));
    pair.both('dip.setValue', (board) => board.dip.setValue(0x81));
    pair.both('setRecording(false)', (board) => board.history.setRecording(false));
    pair.both('reset', (board) => board.reset());
    expect(pair.lrexos.keys.value).toBe(0xBC);
    expect(pair.lrexos.dip.value).toBe(0x81);
    expect(pair.lrexos.history.recording).toBe(false);
    pair.both('runBatch 12（記録なし）', (board) => runBatch(board, { maxSteps: 12 }));
    pair.both('loadProgram', (board) => board.loadProgram(MAIN));
    expect(pair.lrexos.keys.value).toBe(0xBC);
    expect(pair.lrexos.history.recording).toBe(false);
    pair.both('setRecording(true)', (board) => board.history.setRecording(true));
    pair.both('receive', (board) => board.uart.receive([0x30, 0x31]));
    const withInterrupt = pair.both('runBatch 60', (board) => runBatch(board, { maxSteps: 60 }));
    expect(withInterrupt.stopReason).toBe('limit');
    // 割り込みの処理が、UART から読んで、LED と UART へ出している。
    expect(pair.lrexos.leds.value).toBe(0x31);
    expect(pair.both('takeOutput', (board) => board.uart.takeOutput())).toEqual([0x30, 0x31]);
    pair.both('seek 5', (board) => board.history.seek(5));
    pair.both('seek 最新', (board) => board.history.seek(board.history.length));

    // HALT で止まるプログラム。
    pair.both('loadProgram（HALT）', (board) =>
      board.loadProgram({ entry: 0x0300, segments: [{ address: 0x0300, bytes: [0x3E, 0x07, 0xD3, PORT_LED, 0x76] }] }),
    );
    expect(pair.both('runBatch', (board) => runBatch(board, { maxSteps: 10 })).stopReason).toBe('halted');
    expect(pair.both('runBatch（止まったまま）', (board) => runBatch(board, { maxSteps: 10 })).steps).toBe(0);
    pair.both('stepBack', (board) => board.history.stepBack());
    expect(pair.both('runBatch（過去の位置から）', (board) => runBatch(board, { maxSteps: 10 })).stopReason).toBe('halted');
  });

  for (const seed of [1, 20261219, 0xC0FFEE]) {
    it(`乱数の並び（種 ${seed}）: 600 操作`, () => {
      const next = random(seed);
      const pick = (limit: number): number => Math.floor(next() * limit);
      const pair = new Pair(48);
      pair.both('loadProgram', (board) => board.loadProgram(MAIN));

      let pastOperations = 0;
      for (let index = 0; index < 600; index++) {
        const choice = pick(100);
        if (!pair.isAtLatest) {
          pastOperations++;
        }
        if (choice < 14) {
          const steps = 1 + pick(5);
          for (let step = 0; step < steps; step++) {
            pair.both('step', (board) => board.step());
          }
        } else if (choice < 30) {
          const steps = pick(41);
          pair.both(`runBatch ${steps}`, (board) => runBatch(board, { maxSteps: steps }));
          // 送信バッファの中身は、数だけでなく、引き取って比べる（3 回に 1 回）。
          if (steps % 3 === 0) {
            pair.both('takeOutput', (board) => board.uart.takeOutput());
          }
        } else if (choice < 44) {
          const steps = 1 + pick(10);
          for (let step = 0; step < steps; step++) {
            pair.both('stepBack', (board) => board.history.stepBack());
          }
        } else if (choice < 54) {
          const steps = 1 + pick(10);
          for (let step = 0; step < steps; step++) {
            pair.both('stepForward', (board) => board.history.stepForward());
          }
        } else if (choice < 64) {
          const position = pick(pair.length + 1);
          pair.both(`seek ${position}`, (board) => board.history.seek(position));
        } else if (choice < 68) {
          pair.both('takeOutput', (board) => board.uart.takeOutput());
        } else if (choice < 71) {
          pair.both('seek 最新', (board) => board.history.seek(board.history.length));
        } else if (!pair.isAtLatest) {
          // ここから下は、状態を変える操作。過去の位置では、分岐になるので、行わない
          // （lrexos モードが拒否することは、tests/core/board/lrexos-mode.test.ts）。
          pair.both('過去の位置からの advance', (board) => board.advance());
        } else if (choice < 79) {
          const bytes = Array.from({ length: 1 + pick(4) }, () => pick(256));
          pair.both('receive', (board) => board.uart.receive(bytes));
        } else if (choice < 85) {
          const bit = pick(8);
          pair.both('dip.toggle', (board) => board.dip.toggle(bit));
        } else if (choice < 88) {
          const value = pick(256);
          pair.both('dip.setValue', (board) => board.dip.setValue(value));
        } else if (choice < 90) {
          pair.both('sendBreak', (board) => board.uart.sendBreak());
        } else if (choice < 91) {
          const value = pick(256);
          pair.both('keys.setValue', (board) => board.keys.setValue(value));
        } else if (choice < 94) {
          pair.both('setRecording（切り替え）', (board) => board.history.setRecording(!board.history.recording));
        } else if (choice < 96) {
          pair.both('history.clear', (board) => board.history.clear());
        } else if (choice < 98) {
          pair.both('reset', (board) => board.reset());
        } else {
          const program = pick(2) === 0 ? MAIN : ECHO;
          pair.both('loadProgram', (board) => board.loadProgram(program));
        }
      }
      // 並びが、過去の位置での操作を十分に含んでいること。
      expect(pastOperations).toBeGreaterThan(100);
      expect(pair.operations).toBeGreaterThan(600);
    });
  }
});
