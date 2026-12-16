import { describe, expect, it } from 'vitest';
import { Board, WatchSet, runBatch } from '../../../src/core';
import type { HistoryQuery, ProgramImage, WatchTarget } from '../../../src/core';

// Stage 2a の境界（Codex のレビュー 1 回目で足した。docs/architecture.md S2a-12 (b)）。
// 1 つの命令の中で、いくつもの決まりが同時に成り立つ場合と、公開 API の入力の境界。

const HALT = 0x76;

function boardWith(bytes: readonly number[], capacity = 32): Board {
  const board = new Board({ historyCapacity: capacity });
  board.loadProgram({ entry: 0x0000, segments: [{ address: 0x0000, bytes }] });
  return board;
}

function memory(access: 'read' | 'write' | 'readwrite', start: number, end = start): WatchTarget {
  return { kind: 'memory', access, start, end };
}

function watch(...targets: WatchTarget[]): WatchSet {
  return new WatchSet(targets);
}

/** 文字列にできないオブジェクト（`String()` に渡すと TypeError になる）。 */
const UNPRINTABLE: unknown = { toString: 0, valueOf: 0 };

describe('Stage 2a: 1 命令の中のアクセスの組み合わせ', () => {
  it.each([
    { name: 'DD', prefix: 0xDD },
    { name: 'FD', prefix: 0xFD },
  ])('$name CB d 06（RLC (IX+d)、変位 -128）: 取り出し 4 バイトは読み出しに数えない', ({ prefix }) => {
    const board = boardWith([prefix, 0xCB, 0x80, 0x06]);
    board.cpu.setState({ IX: 0x4080, IY: 0x4080 });
    board.memory.load(0x4000, [0x81]);
    const limits = {
      maxSteps: 1,
      maxTStates: 23,
      watchpoints: watch(memory('read', 0x0000, 0x0003), memory('write', 0x4000), memory('readwrite', 0x4000)),
    };

    const live = runBatch(board, limits);
    expect(live).toMatchObject({
      stopReason: 'watchpoint',
      steps: 1,
      tStates: 23,
      watch: { index: 2, access: 'read', address: 0x4000, value: 0x81 },
    });
    expect(board.cpu.pc).toBe(0x0004);
    expect(board.memory.peek(0x4000)).toBe(0x03);

    board.history.seek(0);
    expect(board.history.find({ kind: 'memory', access: 'read', start: 0x0000, end: 0x0003 }, 'forward')).toBeUndefined();
    expect(board.history.find({ kind: 'memory', access: 'write', start: 0x4000, end: 0x4000 }, 'forward')).toBe(1);
    // 記録をなぞっても、同じ所で同じものに当たる。
    expect(runBatch(board, limits)).toEqual(live);
    expect(board.memory.peek(0x4000)).toBe(0x03);
  });

  it('EX (SP),HL（SP = 0xFFFF）: 上位の ROM への書き込みが、下位の RAM への書き込みより先', () => {
    const board = boardWith([0xE3]);
    board.cpu.setState({ SP: 0xFFFF, H: 0xAB, L: 0xCD });
    board.memory.load(0xFFFF, [0x34]);
    const limits = { maxSteps: 1, watchpoints: watch(memory('write', 0xFFFF), memory('write', 0x0000)) };

    const live = runBatch(board, limits);
    expect(live).toMatchObject({
      stopReason: 'watchpoint',
      tStates: 19,
      watch: { index: 1, access: 'write', address: 0x0000, value: 0xAB, writeStatus: 'rom-protected' },
    });
    expect(board.memory.peek(0x0000)).toBe(0xE3);
    expect(board.memory.peek(0xFFFF)).toBe(0xCD);

    board.history.seek(0);
    expect(board.memory.peek(0xFFFF)).toBe(0x34);
    expect(runBatch(board, limits)).toEqual(live);
    expect(board.memory.peek(0xFFFF)).toBe(0xCD);
  });

  it.each([
    { name: 'INI', op: 0xA2, access: 'in', index: 1, value: 0x43, direction: 'in' },
    { name: 'OUTI', op: 0xA3, access: 'read', index: 0, value: 0x81, direction: 'out' },
  ] as const)('$name: メモリと I/O の起きた順に見る', ({ op, access, index, value, direction }) => {
    const board = boardWith([0xED, op]);
    board.cpu.setState({ B: 0x02, C: 0x00, H: 0x40, L: 0x00 });
    board.memory.load(0x4000, [0x81]);
    board.uart.receive(0x43);
    const limits = {
      maxSteps: 1,
      watchpoints: watch(memory('readwrite', 0x4000), { kind: 'io', direction: 'both', port: 0x00 }),
    };

    const live = runBatch(board, limits);
    expect(live).toMatchObject({ stopReason: 'watchpoint', steps: 1, tStates: 16, watch: { access, index, value } });

    board.history.seek(0);
    expect(board.history.find({ kind: 'io', direction, port: 0x00 }, 'forward')).toBe(1);
    expect(runBatch(board, limits)).toEqual(live);
  });
});

describe('Stage 2a: 割り込みと、なぞりから実行への切り替え', () => {
  it('IM 2（I = 0xFF）: 0xFFFF と 0x0000 にまたがるベクタの読み出しに当たる', () => {
    const board = boardWith([0x12]);
    board.memory.load(0xFFFF, [0x34]);
    board.cpu.setState({ PC: 0x4567, SP: 0x8000, I: 0xFF, IM: 2, IFF1: true });
    board.io.write(0x01, 0x04); // UART の受信割り込みを許す
    board.uart.receive(0x41);
    const limits = {
      maxSteps: 1,
      maxTStates: 19,
      breakpoints: new Set([0x4567, 0x1234]),
      watchpoints: watch(memory('read', 0x0000), memory('read', 0xFFFF)),
    };

    const live = runBatch(board, limits);
    expect(live).toMatchObject({
      stopReason: 'watchpoint',
      steps: 1,
      tStates: 19,
      last: { status: 'interrupt', interrupt: 'INT', pc: 0x4567 },
      watch: { index: 1, access: 'read', address: 0xFFFF, value: 0x34 },
    });
    expect(board.cpu.pc).toBe(0x1234);
    expect(board.memory.peek(0x7FFF)).toBe(0x45);
    expect(board.memory.peek(0x7FFE)).toBe(0x67);

    board.history.seek(0);
    expect(board.history.find({ kind: 'memory', access: 'read', start: 0x0000, end: 0x0000 }, 'forward')).toBe(1);
    // 割り込みの受け付けは、PC の条件に当たらない。
    expect(board.history.find({ kind: 'pc', address: 0x4567 }, 'forward')).toBeUndefined();
    expect(runBatch(board, limits)).toEqual(live);
  });

  it('requestNmi の後の lastTrace と、なぞりから実行へ切り替わる所での NMI', () => {
    const board = boardWith([0x00, HALT]);
    board.cpu.setState({ SP: 0x0000 });
    board.step();
    const before = board.lastStep;
    board.cpu.requestNmi();
    // CPU の記録は無くなるが、最新の位置の記録（履歴）を返す。
    expect(board.cpu.lastTrace).toBeUndefined();
    expect(board.lastTrace?.status).toBe('executed');
    expect(board.lastStep).toEqual(before);

    board.history.seek(0);
    const summary = runBatch(board, {
      maxSteps: 2,
      maxTStates: 15,
      watchpoints: watch(memory('write', 0xFFFE, 0xFFFF), { kind: 'interrupt', interrupt: 'NMI' }),
    });
    expect(summary).toMatchObject({
      stopReason: 'watchpoint',
      steps: 2,
      tStates: 15,
      last: { status: 'interrupt', interrupt: 'NMI', pc: 0x0001 },
      watch: { index: 1, access: 'NMI' },
    });
    expect(board.cpu.pc).toBe(0x0066);
    expect(board.memory.peek(0xFFFE)).toBe(0x01);
    expect(board.history.length).toBe(2);

    // 使い回しの記録の領域を別の記録で上書きしても、返したものは変わらない。
    board.history.traceAt(1);
    board.history.resultAt(1);
    expect(summary.watch?.access).toBe('NMI');
    expect(summary.last?.interrupt).toBe('NMI');
  });
});

describe('Stage 2a: 履歴の末尾とリング', () => {
  it('容量 1: IX の上位だけが変わった最後の記録を探す', () => {
    const board = boardWith([0xDD, 0x21, 0x34, 0x12, 0xDD, 0x21, 0x34, 0xAB], 1);
    board.step();
    board.step();
    const query = { kind: 'register', target: 'IX' } as const;

    expect(board.history.length).toBe(1);
    expect(board.history.find(query, 'backward')).toBeUndefined();
    board.history.seek(0);
    expect(board.history.find(query, 'forward')).toBe(1);
    expect(board.history.find({ kind: 'pc', address: 0x0000 }, 'forward')).toBeUndefined();
    expect(board.history.find({ kind: 'pc', address: 0x0004 }, 'forward')).toBe(1);
  });

  it('過去の位置での UART の入力で切り捨てた記録は、探さない', () => {
    const board = boardWith([0x00, 0x3E, 0x42]);
    board.step();
    board.step();
    board.history.seek(1);
    board.uart.receive(0x41);

    expect(board.history.length).toBe(1);
    board.history.seek(0);
    expect(board.history.find({ kind: 'register', target: 'A' }, 'forward')).toBeUndefined();
    expect(board.history.find({ kind: 'pc', address: 0x0001 }, 'forward')).toBeUndefined();
  });
});

describe('Stage 2a: 公開 API の入力の境界', () => {
  /** 1 度目は `first`、2 度目からは `later` を返す getter の材料。読んだ回数を数える。 */
  function changing<T>(first: T, later: T) {
    const counter = { reads: 0 };
    return { counter, read: (): T => (++counter.reads === 1 ? first : later) };
  }

  it('runBatch は watchpoints を 1 度だけ読む', () => {
    const board = boardWith([0x77]); // LD (HL),A
    board.cpu.setState({ H: 0x40, L: 0x00, A: 0xA5 });
    const { counter, read } = changing(watch(memory('write', 0x4000)), watch());
    const summary = runBatch(board, {
      maxSteps: 1,
      get watchpoints() {
        return read();
      },
    });
    expect(counter.reads).toBe(1);
    expect(summary.stopReason).toBe('watchpoint');
    expect(summary.watch?.value).toBe(0xA5);
  });

  it('runBatch は breakpoints を 1 度だけ読む', () => {
    const board = boardWith([0x00]);
    const { counter, read } = changing<ReadonlySet<number>>(new Set([0x0000]), new Set());
    const summary = runBatch(board, {
      maxSteps: 1,
      get breakpoints() {
        return read();
      },
    });
    expect(counter.reads).toBe(1);
    expect(summary.stopReason).toBe('breakpoint');
    expect(board.cpu.pc).toBe(0x0000);
  });

  it('検索の条件の getter は、検査と照合を通して 1 度だけ読む', () => {
    const board = boardWith([0x00]);
    board.step();
    board.history.seek(0);
    const { counter, read } = changing(0x0000, 0xFFFF);
    const found = board.history.find(
      {
        kind: 'pc',
        get address() {
          return read();
        },
      },
      'forward',
    );
    expect(found).toBe(1);
    expect(counter.reads).toBe(1);
  });

  it('WatchSet: 条件が 255 件を越えたら、256 件目を受け取ったところで止める（中身も 257 件目も読まない）', () => {
    const targets = Array.from({ length: 400 }, (_, index) => memory('write', 0x4000 + index));
    const reads = { item256: 0, kind256: 0, item257: 0 };
    Object.defineProperty(targets, 255, {
      get() {
        reads.item256++;
        return {
          get kind() {
            reads.kind256++;
            return 'interrupt';
          },
          interrupt: 'NMI',
        };
      },
    });
    Object.defineProperty(targets, 256, {
      get() {
        reads.item257++;
        return memory('write', 0xFFFF);
      },
    });
    expect(() => new WatchSet(targets)).toThrow(new RangeError('A WatchSet holds at most 255 targets'));
    expect(reads).toEqual({ item256: 1, kind256: 0, item257: 0 });
  });

  it.each([
    {
      name: 'WatchSet の種類',
      act: () => new WatchSet([{ kind: UNPRINTABLE } as unknown as WatchTarget]),
      message: 'Watch target 0: unknown kind: <object>',
    },
    {
      name: 'WatchSet の番地',
      act: () => new WatchSet([{ kind: 'memory', access: 'write', start: UNPRINTABLE, end: [1] } as unknown as WatchTarget]),
      message: 'Watch target 0: addresses must be integers in 0x0000-0xFFFF: <object>-<array>',
    },
    {
      name: '検索のレジスタ',
      act: () => boardWith([0x00]).history.find({ kind: 'register', target: UNPRINTABLE } as unknown as HistoryQuery, 'forward'),
      message: 'History query: unknown register: <object>',
    },
    {
      name: '検索の向き',
      act: () => boardWith([0x00]).history.find({ kind: 'pc', address: 0 }, UNPRINTABLE as 'forward'),
      message: 'History search direction must be backward or forward: <object>',
    },
    {
      name: 'loadProgram のバイト',
      act: () => new Board().loadProgram({ entry: 0, segments: [{ address: 0, bytes: [UNPRINTABLE] }] } as unknown as ProgramImage),
      message: 'Segment 0: data must be integers in 0x00-0xFF: <object> at offset 0',
    },
    {
      name: 'メモリへの load のバイト',
      act: () => new Board().memory.load(0x4000, [0x00, UNPRINTABLE] as unknown as number[]),
      message: 'Load data must be integers in 0x00-0xFF: <object> at offset 1',
    },
  ])('$name: 文字列にできない値も RangeError で断る', ({ act, message }) => {
    expect(act).toThrow(new RangeError(message));
  });
});
