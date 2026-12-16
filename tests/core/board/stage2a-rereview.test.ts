import { describe, expect, it } from 'vitest';
import { Board, WatchSet, runBatch } from '../../../src/core';
import type { HistoryQuery, ProgramImage, WatchTarget } from '../../../src/core';

// Stage 2a の再レビュー 1 回目で足した境界（docs/architecture.md S2a-12 (h)）。
// 公開 API に、取り消した Proxy・読むたびに数える getter・配列でない並びを渡した場合。

function boardWith(bytes: readonly number[]): Board {
  const board = new Board({ historyCapacity: 8 });
  board.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes }] });
  return board;
}

function memoryWrite(address: number): WatchTarget {
  return { kind: 'memory', access: 'write', start: address, end: address };
}

/** 取り消した Proxy（`Array.isArray` に渡すと TypeError になる）。 */
function revoked(): unknown {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  return proxy;
}

/** 1 度だけ読める値。2 度目に読むと失敗する。 */
function once<T>(value: T) {
  let reads = 0;
  return {
    read(): T {
      reads++;
      if (reads > 1) {
        throw new Error('read more than once');
      }
      return value;
    },
    count: (): number => reads,
  };
}

describe('取り消した Proxy を渡しても、約束の RangeError で断る', () => {
  it.each([
    {
      name: 'WatchSet の読み書き',
      act: (value: unknown) =>
        new WatchSet([{ kind: 'memory', access: value, start: 0x8000, end: 0x8000 } as unknown as WatchTarget]),
    },
    {
      name: 'WatchSet の I/O のポート',
      act: (value: unknown) => new WatchSet([{ kind: 'io', direction: 'out', port: value } as unknown as WatchTarget]),
    },
    {
      name: '検索のメモリの範囲の終わり',
      act: (value: unknown) =>
        boardWith([0x00]).history.find(
          { kind: 'memory', access: 'read', start: 0x0000, end: value } as unknown as HistoryQuery,
          'forward',
        ),
    },
    {
      name: '検索の向き',
      act: (value: unknown) => boardWith([0x00]).history.find({ kind: 'pc', address: 0x0000 }, value as 'forward'),
    },
    {
      name: 'メモリへの load のバイト',
      act: (value: unknown) => boardWith([0x00]).memory.load(0xFFFF, [value] as unknown as number[]),
    },
  ])('$name', ({ act }) => {
    expect(() => act(revoked())).toThrow(RangeError);
  });

  it('loadProgram: 後ろのセグメントで断っても、ボードと履歴は変えない', () => {
    const board = boardWith([0x3E, 0x42, 0x76]); // LD A,0x42 / HALT
    board.step();
    board.memory.load(0xFFFF, [0xA5]);
    const before = {
      pc: board.cpu.pc,
      totalSteps: board.totalSteps,
      position: board.history.position,
      length: board.history.length,
    };
    const image = {
      entry: 0x4000,
      segments: [
        { address: 0x0000, bytes: [0x00] },
        { address: 0x4000, bytes: [0x76] },
        { address: 0xFFFF, bytes: [revoked()] },
      ],
    } as unknown as ProgramImage;

    expect(() => board.loadProgram(image)).toThrow(
      new RangeError('Segment 2: data must be integers in 0x00-0xFF: <object> at offset 0'),
    );
    expect(board.memory.peek(0x0000)).toBe(0x3E);
    expect(board.memory.peek(0xFFFF)).toBe(0xA5);
    expect({
      pc: board.cpu.pc,
      totalSteps: board.totalSteps,
      position: board.history.position,
      length: board.history.length,
    }).toEqual(before);
  });
});

describe('WatchSet: 配列でない並びも、256 件目で止める', () => {
  it('配列のようなもの: length は 1 度だけ読み、要素は 256 件まで読む', () => {
    const length = once(400);
    let elements = 0;
    const targets = {
      get length() {
        return length.read();
      },
    };
    for (let index = 0; index < 400; index++) {
      Object.defineProperty(targets, index, {
        get() {
          elements++;
          return memoryWrite(0x4000 + index);
        },
      });
    }
    expect(() => new WatchSet(targets as unknown as WatchTarget[])).toThrow(RangeError);
    expect(length.count()).toBe(1);
    expect(elements).toBe(256);
  });

  it('ジェネレーター: 256 件で打ち切り、後始末（finally）も走る', () => {
    let yielded = 0;
    let closed = 0;
    function* targets(): Generator<WatchTarget> {
      try {
        for (let index = 0; index < 400; index++) {
          yielded++;
          yield memoryWrite(0x4000 + index);
        }
      } finally {
        closed++;
      }
    }
    expect(() => new WatchSet(targets() as unknown as WatchTarget[])).toThrow(RangeError);
    expect(yielded).toBe(256);
    expect(closed).toBe(1);
  });

  it('255 件目が不正なら、数の上限より先に、その条件の誤りで断る', () => {
    const targets = Array.from({ length: 256 }, (_, index) => memoryWrite(0x4000 + index));
    targets[254] = memoryWrite(0x10000);
    let reads256 = 0;
    Object.defineProperty(targets, 255, {
      get() {
        reads256++;
        return memoryWrite(0xFFFF);
      },
    });
    expect(() => new WatchSet(targets)).toThrow(/^Watch target 254: addresses/);
    expect(reads256).toBe(0);
  });
});

describe('1 度だけ読む: 記録をなぞる実行と、I/O の検索', () => {
  it('runBatch: 記録をなぞっているあいだも、RunLimits の 5 つを 1 度ずつ読む', () => {
    const board = boardWith([0x00, 0x77, 0x76]); // NOP / LD (HL),A / HALT
    board.cpu.setState({ H: 0xFF, L: 0xFF, A: 0xA5 });
    board.step();
    board.step();
    board.step();
    board.history.seek(0);

    const maxSteps = once(2);
    const maxTStates = once(11);
    const breakpoints = once<ReadonlySet<number>>(new Set([0x0000, 0x0002]));
    const ignore = once(true);
    const watchpoints = once(new WatchSet([memoryWrite(0xFFFF)]));
    const summary = runBatch(board, {
      get maxSteps() {
        return maxSteps.read();
      },
      get maxTStates() {
        return maxTStates.read();
      },
      get breakpoints() {
        return breakpoints.read();
      },
      get ignoreBreakpointAtStart() {
        return ignore.read();
      },
      get watchpoints() {
        return watchpoints.read();
      },
    });

    expect(summary).toMatchObject({
      stopReason: 'watchpoint',
      steps: 2,
      tStates: 11,
      watch: { index: 0, access: 'write', address: 0xFFFF, value: 0xA5, writeStatus: 'written' },
    });
    expect(board.cpu.pc).toBe(0x0002);
    expect(board.history.position).toBe(2);
    expect(board.history.length).toBe(3);
    for (const item of [maxSteps, maxTStates, breakpoints, ignore, watchpoints]) {
      expect(item.count()).toBe(1);
    }
  });

  it('History.find: I/O の条件（種類・向き・ポート）を 1 度ずつ読む', () => {
    const board = boardWith([0x00, 0xD3, 0xFF, 0x00]); // NOP / OUT (0xFF),A / NOP
    board.step();
    board.step();
    board.step();
    const kind = once('io' as const);
    const direction = once('out' as const);
    const port = once(0xFF);
    const found = board.history.find(
      {
        get kind() {
          return kind.read();
        },
        get direction() {
          return direction.read();
        },
        get port() {
          return port.read();
        },
      },
      'backward',
    );
    expect(found).toBe(2);
    expect(board.history.position).toBe(3);
    expect([kind.count(), direction.count(), port.count()]).toEqual([1, 1, 1]);
  });
});
