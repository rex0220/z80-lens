import { describe, expect, it } from 'vitest';
import { Board } from '../../../src/core';
import type { HistoryQuery, ProgramImage, RegisterTarget, StepResult } from '../../../src/core';
import { createMainOpcodeTable } from '../../../src/core/cpu/instructions/index';

// 履歴の検索（docs/architecture.md S2a-4）。位置 q のステップ = q 番目の記録。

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

/** 1 ステップに 1 つずつ、レジスタ・メモリ・I/O に触れる。右の数は、そのステップの位置。 */
const PROGRAM = [
  0x31, 0x00, 0xF0, //       0000: LD SP,0xF000      1  SP
  0x21, 0x00, 0x80, //       0003: LD HL,0x8000      2  H（L は 0 のまま）
  0x3E, 0x2A, //             0006: LD A,0x2A         3  A
  0x77, //                   0008: LD (HL),A         4  0x8000 に書く
  0x46, //                   0009: LD B,(HL)         5  0x8000 を読む、B
  0x0E, 0x01, //             000A: LD C,0x01         6  C
  0xD3, 0x10, //             000C: OUT (0x10),A      7  ポート 0x10 へ出す
  0xDB, 0x11, //             000E: IN A,(0x11)       8  ポート 0x11（DIP、0x00）から入れる、A
  0x32, 0x00, 0x01, //       0010: LD (0x0100),A     9  ROM なので書けない
  0xDD, 0x21, 0x34, 0x12, // 0013: LD IX,0x1234     10  IX
  0xFD, 0x21, 0x78, 0x56, // 0017: LD IY,0x5678     11  IY
  0x16, 0x05, //             001B: LD D,5           12  D
  0x1E, 0x06, //             001D: LD E,6           13  E
  0xAF, //                   001F: XOR A            14  フラグ S・H・N・C（F は 0xFF から 0x44。A は 0 のまま）
  0x3C, //                   0020: INC A            15  A、フラグ Z・P/V（0x44 から 0x00）
  HALT, //                   0021: HALT             16  （17・18 は停止中のサイクル）
] as const;

/** PROGRAM を、HALT と停止中の 2 サイクルまで進めたボード（位置 18 が最新）。 */
function recorded(options: { historyCapacity?: number } = {}): Board {
  const board = new Board(options);
  board.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes: PROGRAM }] });
  for (let step = 0; step < 18; step++) {
    board.step();
  }
  return board;
}

function pc(address: number): HistoryQuery {
  return { kind: 'pc', address };
}

function memory(access: 'read' | 'write', start: number, end = start): HistoryQuery {
  return { kind: 'memory', access, start, end };
}

function register(target: RegisterTarget): HistoryQuery {
  return { kind: 'register', target };
}

/**
 * 今の位置から、当たる位置を順にたどる（位置は動かさない。たどるために `seek` する）。
 * 当たる位置は、向きどおりに今の位置より先でなければならない（今の位置を飛ばすことが壊れても、
 * 同じ位置を探し続けない）。たどる回数は、記録の数まで。
 */
function trail(board: Board, query: HistoryQuery, direction: 'backward' | 'forward'): number[] {
  const start = board.history.position;
  const positions: number[] = [];
  for (let count = 0; count <= board.history.length; count++) {
    const before = board.history.position;
    const found = board.history.find(query, direction);
    if (found === undefined) {
      board.history.seek(start);
      return positions;
    }
    if (direction === 'backward' ? found >= before : found <= before) {
      throw new Error(`find(${direction}) returned ${found} from position ${before}`);
    }
    positions.push(found);
    board.history.seek(found);
  }
  throw new Error(`find(${direction}) found more positions than there are records`);
}

describe('History.find: 前提', () => {
  it('テストのプログラムは、18 ステップで最新の位置にいる', () => {
    const board = recorded();
    expect(board.history.length).toBe(18);
    expect(board.history.position).toBe(18);
    expect(board.history.resultAt(16)?.status).toBe('executed');
    expect(board.history.resultAt(17)?.status).toBe('halted');
    expect(board.history.resultAt(14)?.changedFlags).toBe(0xFF ^ 0x44);
    expect(board.history.resultAt(15)?.changedFlags).toBe(0x44);
  });
});

describe('History.find: PC', () => {
  it('その番地の命令を実行したステップの位置（実行した直後）を返す', () => {
    const board = recorded();
    expect(board.history.find(pc(0x0008), 'backward')).toBe(4);
    expect(board.history.find(pc(0x0000), 'backward')).toBe(1);
    expect(board.history.find(pc(0x0021), 'backward')).toBe(16); // HALT 命令そのもの
  });

  it('命令の途中の番地・停止中のサイクルには当たらない', () => {
    const board = recorded();
    expect(board.history.find(pc(0x0001), 'backward')).toBeUndefined(); // 即値
    // 停止中のサイクルは、実行前の PC が 0x0022 でも、命令の実行ではない。
    expect(board.history.resultAt(17)?.pc).toBe(0x0022);
    expect(board.history.find(pc(0x0022), 'backward')).toBeUndefined();
  });

  it('今の位置は見ない。前を探すのは p - 1 から 1、次を探すのは p + 1 から最新', () => {
    const board = recorded();
    board.history.seek(4);
    expect(board.history.find(pc(0x0008), 'backward')).toBeUndefined();
    expect(board.history.find(pc(0x0008), 'forward')).toBeUndefined();
    board.history.seek(3);
    expect(board.history.find(pc(0x0008), 'forward')).toBe(4);
    expect(board.history.find(pc(0x0008), 'backward')).toBeUndefined();
    board.history.seek(5);
    expect(board.history.find(pc(0x0008), 'backward')).toBe(4);
  });

  it('位置 0 にはステップが無い。最新の位置から次は無い', () => {
    const board = recorded();
    expect(board.history.find(pc(0x0021), 'forward')).toBeUndefined();
    board.history.seek(0);
    expect(board.history.find(pc(0x0000), 'forward')).toBe(1);
    expect(board.history.find(pc(0x0021), 'forward')).toBe(16);
    expect(board.history.find(pc(0x0000), 'backward')).toBeUndefined();
    board.history.seek(1);
    expect(board.history.find(pc(0x0000), 'backward')).toBeUndefined();
  });

  it('くり返す命令は、くり返しの 1 回ごとに当たる', () => {
    const board = new Board();
    board.loadProgram({
      entry: 0x0000,
      segments: [
        {
          address: 0x0000,
          bytes: [
            0x21, 0x00, 0x01, // 0000: LD HL,0x0100
            0x11, 0x00, 0x80, // 0003: LD DE,0x8000
            0x01, 0x03, 0x00, // 0006: LD BC,3
            0xED, 0xB0, //       0009: LDIR           4・5・6
            HALT, //             000B: HALT           7
          ],
        },
      ],
    });
    for (let step = 0; step < 7; step++) {
      board.step();
    }
    expect(trail(board, pc(0x0009), 'backward')).toEqual([6, 5, 4]);
    board.history.seek(0);
    expect(trail(board, pc(0x0009), 'forward')).toEqual([4, 5, 6]);
  });
});

describe('History.find: メモリ', () => {
  it('書き込みと読み出し', () => {
    const board = recorded();
    expect(board.history.find(memory('write', 0x8000), 'backward')).toBe(4);
    expect(board.history.find(memory('read', 0x8000), 'backward')).toBe(5);
  });

  it('ROM なので書けなかった書き込みも当たる。読み出しの条件は書き込みに当たらない', () => {
    const board = recorded();
    expect(board.history.find(memory('write', 0x0100), 'backward')).toBe(9);
    expect(board.history.find(memory('read', 0x0100), 'backward')).toBeUndefined();
  });

  it('取り出し（オペコード・即値）は読み出しに数えない', () => {
    const board = recorded();
    expect(board.history.find(memory('read', 0x0000, 0x0021), 'backward')).toBeUndefined();
  });

  it('範囲の始め・終わり・外', () => {
    const board = recorded();
    expect(board.history.find(memory('write', 0x7FFF), 'backward')).toBeUndefined();
    expect(board.history.find(memory('write', 0x7F00, 0x8000), 'backward')).toBe(4);
    expect(board.history.find(memory('write', 0x8000, 0x80FF), 'backward')).toBe(4);
    expect(board.history.find(memory('write', 0x8001, 0xFFFF), 'backward')).toBeUndefined();
    expect(trail(board, memory('write', 0x0000, 0xFFFF), 'backward')).toEqual([9, 4]);
  });
});

describe('History.find: I/O', () => {
  it('入力と出力を分け、ポートで比べる', () => {
    const board = recorded();
    expect(board.history.find({ kind: 'io', direction: 'out', port: 0x10 }, 'backward')).toBe(7);
    expect(board.history.find({ kind: 'io', direction: 'in', port: 0x11 }, 'backward')).toBe(8);
    expect(board.history.find({ kind: 'io', direction: 'in', port: 0x10 }, 'backward')).toBeUndefined();
    expect(board.history.find({ kind: 'io', direction: 'out', port: 0x11 }, 'backward')).toBeUndefined();
  });

  it('メモリの条件は I/O に当たらない（同じ番号でも）', () => {
    const board = recorded();
    expect(board.history.find(memory('write', 0x0010), 'backward')).toBeUndefined();
    expect(board.history.find(memory('read', 0x0011), 'backward')).toBeUndefined();
  });
});

describe('History.find: 割り込み', () => {
  /**
   * 位置: 1〜6 準備（6 は HALT）、7 INT の受け付け、8〜10 処理、11 JR、12 HALT、
   * 13 NMI の受け付け、14 RETN、15 JR、16 HALT。
   */
  function interrupted(): Board {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [
          0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
          0x3E, 0x04, //       0003: LD A,0x04
          0xD3, 0x01, //       0005: OUT (0x01),A   ; 受信割り込みを許可
          0xED, 0x56, //       0007: IM 1
          0xFB, //             0009: EI
          HALT, //             000A: HALT
          0x18, 0xFD, //       000B: JR 0x000A
        ],
        0x0038: [0xDB, 0x00, 0xFB, 0xED, 0x4D], // IN A,(0x00) / EI / RETI
        0x0066: [0xED, 0x45], // RETN
      }),
    );
    for (let step = 0; step < 6; step++) {
      board.step();
    }
    board.uart.receive(0x41);
    for (let step = 0; step < 6; step++) {
      board.step();
    }
    board.cpu.requestNmi();
    for (let step = 0; step < 4; step++) {
      board.step();
    }
    return board;
  }

  it('INT・NMI・両方', () => {
    const board = interrupted();
    expect(board.history.length).toBe(16);
    expect(board.history.resultAt(7)?.interrupt).toBe('INT');
    expect(board.history.resultAt(13)?.interrupt).toBe('NMI');
    expect(trail(board, { kind: 'interrupt', interrupt: 'INT' }, 'backward')).toEqual([7]);
    expect(trail(board, { kind: 'interrupt', interrupt: 'NMI' }, 'backward')).toEqual([13]);
    expect(trail(board, { kind: 'interrupt', interrupt: 'both' }, 'backward')).toEqual([13, 7]);
    board.history.seek(0);
    expect(trail(board, { kind: 'interrupt', interrupt: 'both' }, 'forward')).toEqual([7, 13]);
  });

  it('割り込みの受け付けは、PC の条件に当たらない（実行前の PC が同じでも）', () => {
    const board = interrupted();
    expect(board.history.resultAt(7)?.pc).toBe(0x000B);
    expect(trail(board, pc(0x000B), 'backward')).toEqual([15, 11]);
  });

  it('受け付けで戻り先を積む書き込みは、メモリの書き込みに当たる', () => {
    const board = interrupted();
    expect(trail(board, memory('write', 0xEFFE, 0xEFFF), 'backward')).toEqual([13, 7]);
  });

  it('割り込みの無い履歴では当たらない', () => {
    const board = recorded();
    expect(board.history.find({ kind: 'interrupt', interrupt: 'both' }, 'backward')).toBeUndefined();
  });
});

describe('History.find: レジスタとフラグ', () => {
  it.each<{ target: RegisterTarget; positions: number[] }>([
    { target: 'A', positions: [15, 8, 3] },
    { target: 'B', positions: [5] },
    { target: 'C', positions: [6] },
    { target: 'D', positions: [12] },
    { target: 'E', positions: [13] },
    { target: 'H', positions: [2] },
    { target: 'L', positions: [] },
    { target: 'BC', positions: [6, 5] },
    { target: 'DE', positions: [13, 12] },
    { target: 'HL', positions: [2] },
    { target: 'IX', positions: [10] },
    { target: 'IY', positions: [11] },
    { target: 'SP', positions: [1] },
    { target: 'flag-S', positions: [14] },
    { target: 'flag-Z', positions: [15] },
    { target: 'flag-H', positions: [14] },
    { target: 'flag-PV', positions: [15] },
    { target: 'flag-N', positions: [14] },
    { target: 'flag-C', positions: [14] },
  ])('$target が変わったステップ: $positions', ({ target, positions }) => {
    const board = recorded();
    expect(board.history.resultAt(8)?.stateChanges.some(({ key }) => key === 'A')).toBe(true);
    expect(trail(board, register(target), 'backward')).toEqual(positions);
    board.history.seek(0);
    expect(trail(board, register(target), 'forward')).toEqual([...positions].reverse());
  });

  it('最後の記録の「後」は、最新の位置の状態（過去の位置から前向きに探す）', () => {
    // INC A（位置 15）で止め、それを最後の記録にする。
    const board = new Board();
    board.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes: PROGRAM }] });
    for (let step = 0; step < 15; step++) {
      board.step();
    }
    expect(board.history.length).toBe(15);
    board.history.seek(13);
    expect(board.history.find(register('flag-C'), 'forward')).toBe(14);
    expect(board.history.find(register('A'), 'forward')).toBe(15); // XOR A（14）では A は 0 のまま
    board.history.seek(14);
    expect(board.history.find(register('A'), 'forward')).toBe(15);
    expect(board.history.find(register('flag-Z'), 'forward')).toBe(15);
    expect(board.history.find(register('flag-C'), 'forward')).toBeUndefined();
    expect(board.history.find(register('B'), 'forward')).toBeUndefined();
  });

  it('記録のあいだに NMI を求めても、レジスタの変化は変わらない', () => {
    const board = new Board();
    board.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes: PROGRAM }] });
    for (let step = 0; step < 5; step++) {
      board.step();
    }
    board.cpu.requestNmi(); // 位置 5 の状態に NMI の控えが立つ（記録 6 の実行前の状態）
    board.step(); // 6: NMI の受け付け
    board.step(); // 7: 0x0066 の命令（0x00 = NOP）
    expect(board.history.resultAt(6)?.status).toBe('interrupt');
    board.history.seek(0);
    expect(trail(board, register('A'), 'forward')).toEqual([3]);
    expect(trail(board, register('SP'), 'forward')).toEqual([1, 6]);
  });
});

describe('History.find: 位置と状態', () => {
  it('位置もボードも動かさない', () => {
    const board = recorded();
    board.history.seek(9);
    const cpu = board.cpu.getState();
    const memory8000 = board.memory.peek(0x8000);
    expect(board.history.find(register('A'), 'backward')).toBe(8);
    expect(board.history.find(register('A'), 'forward')).toBe(15);
    expect(board.history.position).toBe(9);
    expect(board.cpu.getState()).toEqual(cpu);
    expect(board.memory.peek(0x8000)).toBe(memory8000);
  });

  it('記録を切っている・履歴が空なら undefined', () => {
    const empty = new Board();
    empty.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes: PROGRAM }] });
    expect(empty.history.find(pc(0x0000), 'forward')).toBeUndefined();
    expect(empty.history.find(pc(0x0000), 'backward')).toBeUndefined();

    const off = new Board();
    off.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes: PROGRAM }] });
    off.history.setRecording(false);
    for (let step = 0; step < 5; step++) {
      off.step();
    }
    expect(off.history.find(pc(0x0000), 'backward')).toBeUndefined();
    expect(off.history.find(register('A'), 'forward')).toBeUndefined();
  });

  it('容量を越えて古い記録を捨てた後は、残っている記録の位置で数える', () => {
    const board = recorded({ historyCapacity: 8 }); // 残るのはステップ 11〜18（位置 1〜8）
    expect(board.history.length).toBe(8);
    expect(board.history.find(pc(0x0008), 'backward')).toBeUndefined();
    expect(board.history.find(pc(0x0017), 'backward')).toBe(1);
    expect(board.history.find(register('IY'), 'backward')).toBe(1);
    expect(board.history.find(register('IX'), 'backward')).toBeUndefined();
    expect(trail(board, register('A'), 'backward')).toEqual([5]);
    board.history.seek(0);
    expect(board.history.find(register('flag-Z'), 'forward')).toBe(5);
  });
});

describe('History.find: 条件の検査', () => {
  it.each<{ name: string; query: unknown }>([
    { name: 'PC が範囲外', query: { kind: 'pc', address: 0x10000 } },
    { name: 'PC が負', query: { kind: 'pc', address: -1 } },
    { name: 'PC が整数でない', query: { kind: 'pc', address: 1.5 } },
    { name: 'PC が数でない', query: { kind: 'pc', address: '0' } },
    { name: '始めが終わりより後', query: { kind: 'memory', access: 'read', start: 2, end: 1 } },
    { name: '終わりが範囲外', query: { kind: 'memory', access: 'write', start: 0, end: 0x10000 } },
    { name: 'メモリの読み書きが不正', query: { kind: 'memory', access: 'readwrite', start: 0, end: 0 } },
    { name: 'ポートが範囲外', query: { kind: 'io', direction: 'in', port: 0x100 } },
    { name: 'I/O の向きが不正', query: { kind: 'io', direction: 'both', port: 0 } },
    { name: '割り込みの種類が不正', query: { kind: 'interrupt', interrupt: 'RST' } },
    { name: '探せないレジスタ（F）', query: { kind: 'register', target: 'F' } },
    { name: '探せないレジスタ（PC）', query: { kind: 'register', target: 'PC' } },
    { name: '探せないレジスタ（R）', query: { kind: 'register', target: 'R' } },
    { name: 'レジスタの名前が、オブジェクトの持ち物の名前', query: { kind: 'register', target: 'toString' } },
    { name: '種類が不正', query: { kind: 'value', value: 0 } },
    { name: '条件がオブジェクトでない', query: undefined },
  ])('$name なら RangeError（記録を切っていても）', ({ query }) => {
    const board = recorded();
    expect(() => board.history.find(query as HistoryQuery, 'backward')).toThrow(RangeError);
    board.history.setRecording(false);
    expect(() => board.history.find(query as HistoryQuery, 'forward')).toThrow(RangeError);
  });

  it('向きが不正なら RangeError', () => {
    const board = recorded();
    expect(() => board.history.find(pc(0), 'up' as 'forward')).toThrow(RangeError);
  });
});

describe('History.find: でたらめなプログラム', () => {
  /** 固定の種の疑似乱数（0 以上 limit 未満の整数）。 */
  function createRandom(seed: number): (limit: number) => number {
    let state = seed >>> 0;
    return (limit) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return Math.floor((state / 0x100000000) * limit);
    };
  }

  /** StepResult から、条件に当たるかを決める（find とは別に書いた答え）。 */
  function expected(result: StepResult, query: HistoryQuery): boolean {
    switch (query.kind) {
      case 'pc':
        return result.status === 'executed' && result.pc === query.address;
      case 'memory': {
        const inRange = (address: number) => address >= query.start && address <= query.end;
        return query.access === 'read'
          ? result.memoryReads.some((read) => read.kind === 'data' && inRange(read.address))
          : result.memoryWrites.some((write) => inRange(write.address));
      }
      case 'io':
        return result.ioEvents.some(
          (event) => event.direction === query.direction && event.port === query.port,
        );
      case 'interrupt':
        return (
          result.status === 'interrupt' &&
          (query.interrupt === 'both' || result.interrupt === query.interrupt)
        );
      case 'register': {
        const flags: Partial<Record<RegisterTarget, number>> = {
          'flag-S': 0x80,
          'flag-Z': 0x40,
          'flag-H': 0x10,
          'flag-PV': 0x04,
          'flag-N': 0x02,
          'flag-C': 0x01,
        };
        const flag = flags[query.target];
        if (flag !== undefined) {
          return (result.changedFlags & flag) !== 0;
        }
        const keys = query.target.length === 2 && !['IX', 'IY', 'SP'].includes(query.target)
          ? [query.target[0], query.target[1]]
          : [query.target];
        return result.stateChanges.some(({ key }) => keys.includes(key));
      }
    }
  }

  it('どの位置から、どの条件で探しても、記録の結果から 1 件ずつ調べた答えと同じ', () => {
    const random = createRandom(0x2A2A);
    const opcodes = createMainOpcodeTable()
      .defined()
      .map(({ opcode }) => opcode);
    const program = Array.from({ length: 0x10000 }, () => opcodes[random(opcodes.length)] ?? 0x00);
    const board = new Board({ historyCapacity: 400 });
    board.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes: program }] });

    let executed = 0;
    for (; executed < 1500; executed++) {
      const dice = random(30);
      if (dice === 0) {
        board.uart.receive(random(256));
      } else if (dice === 1) {
        board.cpu.requestNmi(); // HALT で止まっても、ここで起きる
      }
      if (board.advance() === 0) {
        break; // 未実装のオペコードに着いた
      }
    }
    expect(executed).toBeGreaterThan(800);
    const history = board.history;
    const length = history.length;
    expect(length).toBe(400);

    const results: StepResult[] = [];
    for (let position = 1; position <= length; position++) {
      const result = history.resultAt(position);
      if (result === undefined) {
        throw new Error(`no result at ${position}`);
      }
      results.push(result);
    }
    const statuses = new Set(results.map((result) => result.status));
    expect(statuses.has('interrupt')).toBe(true);

    // 当たるものが出るように、記録の中の番地・ポートから条件を作る。
    const pick = <T>(items: readonly T[]): T | undefined => items[random(items.length)];
    const queries: HistoryQuery[] = [
      { kind: 'interrupt', interrupt: 'INT' },
      { kind: 'interrupt', interrupt: 'NMI' },
      { kind: 'interrupt', interrupt: 'both' },
      ...(
        [
          'A', 'B', 'C', 'D', 'E', 'H', 'L', 'BC', 'DE', 'HL', 'IX', 'IY', 'SP',
          'flag-S', 'flag-Z', 'flag-H', 'flag-PV', 'flag-N', 'flag-C',
        ] as const
      ).map((target): HistoryQuery => ({ kind: 'register', target })),
    ];
    for (let index = 0; index < 12; index++) {
      const result = pick(results);
      queries.push({ kind: 'pc', address: result?.pc ?? random(0x10000) });
      const read = pick(results.flatMap((step) => step.memoryReads.filter((r) => r.kind === 'data')));
      const readStart = read?.address ?? random(0x10000);
      queries.push({ kind: 'memory', access: 'read', start: readStart, end: Math.min(0xFFFF, readStart + random(4)) });
      const write = pick(results.flatMap((step) => step.memoryWrites));
      const writeStart = Math.max(0, (write?.address ?? random(0x10000)) - random(3));
      queries.push({ kind: 'memory', access: 'write', start: writeStart, end: Math.min(0xFFFF, writeStart + random(8)) });
      const event = pick(results.flatMap((step) => step.ioEvents));
      queries.push({
        kind: 'io',
        direction: event?.direction ?? (random(2) === 0 ? 'in' : 'out'),
        port: event?.port ?? random(0x100),
      });
    }

    let found = 0;
    let missed = 0;
    for (let trial = 0; trial < 25; trial++) {
      const position = trial === 0 ? length : trial === 1 ? 0 : random(length + 1);
      history.seek(position);
      for (const query of queries) {
        let backward: number | undefined;
        for (let q = position - 1; q >= 1 && backward === undefined; q--) {
          if (expected(results[q - 1] as StepResult, query)) {
            backward = q;
          }
        }
        let forward: number | undefined;
        for (let q = position + 1; q <= length && forward === undefined; q++) {
          if (expected(results[q - 1] as StepResult, query)) {
            forward = q;
          }
        }
        const label = `${JSON.stringify(query)} from ${position}`;
        expect(history.find(query, 'backward'), label).toBe(backward);
        expect(history.find(query, 'forward'), label).toBe(forward);
        for (const answer of [backward, forward]) {
          if (answer === undefined) {
            missed++;
          } else {
            found++;
          }
        }
      }
      expect(history.position).toBe(position);
    }
    // 空回りの検査にならないよう、当たりと外れの両方が十分にあること。
    expect(found).toBeGreaterThan(500);
    expect(missed).toBeGreaterThan(200);
  });
});
