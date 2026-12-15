import { describe, expect, it } from 'vitest';
import {
  Board,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
} from '../../../src/core';
import { ja } from '../../../src/ui/i18n/ja';
import {
  buildFlagBadges,
  buildStatusItems,
} from '../../../src/ui/model/register-view';
import {
  describeLastStep,
  describeRunState,
} from '../../../src/ui/model/messages';

const DOCUMENTED =
  FLAG_S | FLAG_Z | FLAG_H | FLAG_PV | FLAG_N | FLAG_C;

interface ArithmeticCase {
  readonly name: string;
  readonly opcode: number;
  readonly a: number;
  readonly expectedA: number;
  readonly flags: number;
}

const arithmeticCases: readonly ArithmeticCase[] = [
  {
    name: '0x0F + 0x01: 下位ニブルの桁上がり',
    opcode: 0xC6,
    a: 0x0F,
    expectedA: 0x10,
    flags: FLAG_H,
  },
  {
    name: '0x7F + 0x01: 正から負への overflow',
    opcode: 0xC6,
    a: 0x7F,
    expectedA: 0x80,
    flags: FLAG_S | FLAG_H | FLAG_PV,
  },
  {
    name: '0x80 - 0x01: 負から正への overflow',
    opcode: 0xD6,
    a: 0x80,
    expectedA: 0x7F,
    flags: FLAG_H | FLAG_PV | FLAG_N,
  },
  {
    name: '0xFF + 0x01: ゼロと carry',
    opcode: 0xC6,
    a: 0xFF,
    expectedA: 0x00,
    flags: FLAG_Z | FLAG_H | FLAG_C,
  },
  {
    name: '0x00 - 0x01: borrow と 8bit ラップ',
    opcode: 0xD6,
    a: 0x00,
    expectedA: 0xFF,
    flags: FLAG_S | FLAG_H | FLAG_N | FLAG_C,
  },
  {
    name: 'CP 0x01: A を保持して overflow を表示',
    opcode: 0xFE,
    a: 0x80,
    expectedA: 0x80,
    flags: FLAG_H | FLAG_PV | FLAG_N,
  },
];

function createWrappedInstruction(
  opcode: number,
  operand: number,
  a: number,
) {
  const board = new Board({ historyCapacity: 8 });

  board.loadProgram({
    entry: 0xFFFF,
    segments: [
      { address: 0xFFFF, bytes: [opcode] },
      { address: 0x0000, bytes: [operand] },
    ],
  });

  board.cpu.setState({
    A: a,
    F: 0x00,
    R: 0xFF,
  });

  board.history.clear();

  return board;
}

describe('実 CPU と UI: フラグ境界を履歴越しに表示する', () => {
  it.each(arithmeticCases)('$name', (testCase) => {
    const board = createWrappedInstruction(
      testCase.opcode,
      0x01,
      testCase.a,
    );

    const before = board.cpu.getState();
    const result = board.step();
    const after = board.cpu.getState();

    expect(result.status).toBe('executed');
    expect(result.pc).toBe(0xFFFF);
    expect(result.bytes).toEqual([testCase.opcode, 0x01]);
    expect(result.tStates).toBe(7);

    expect(after.PC).toBe(0x0001);
    expect(after.R).toBe(0x80);
    expect(after.A).toBe(testCase.expectedA);
    expect(after.F & DOCUMENTED).toBe(testCase.flags);

    expect(result.changedFlags & DOCUMENTED)
      .toBe(testCase.flags);

    const badges = buildFlagBadges(after, result, ja.flags);

    expect(badges).toHaveLength(6);

    for (const badge of badges) {
      expect(badge.on)
        .toBe((testCase.flags & badge.mask) !== 0);

      expect(badge.changed)
        .toBe(((before.F ^ after.F) & badge.mask) !== 0);
    }

    expect(board.history.position).toBe(1);
    expect(board.history.length).toBe(1);

    expect(board.history.stepBack()).toBe(true);
    expect(board.cpu.getState()).toEqual(before);
    expect(board.history.position).toBe(0);

    const replayed = board.step();

    expect(replayed).toEqual(result);
    expect(board.cpu.getState()).toEqual(after);
    expect(board.history.position).toBe(1);
    expect(board.history.length).toBe(1);

    expect(buildFlagBadges(board.cpu.getState(), replayed, ja.flags))
      .toEqual(badges);
  });
});

describe('プレフィックスと R の境界', () => {
  it('CB 命令は 2 回の M1 で R の bit7 を保持する', () => {
    // CB 00: RLC B
    const board = createWrappedInstruction(
      0xCB,
      0x00,
      0x00,
    );

    board.cpu.setState({
      B: 0x80,
      R: 0xFF,
      F: 0x00,
    });

    board.history.clear();

    const before = board.cpu.getState();
    const result = board.step();
    const after = board.cpu.getState();

    expect(result.status).toBe('executed');
    expect(result.tStates).toBe(8);
    expect(result.bytes).toEqual([0xCB, 0x00]);

    expect(after.PC).toBe(0x0001);
    expect(after.B).toBe(0x01);
    expect(after.R).toBe(0x81);
    expect(after.F & DOCUMENTED).toBe(FLAG_C);

    board.history.stepBack();
    expect(board.cpu.getState()).toEqual(before);

    expect(board.step()).toEqual(result);
    expect(board.cpu.getState()).toEqual(after);
  });

  it('未実装 ED 00 が境界をまたいでも EI delay と R を保存する', () => {
    const board = createWrappedInstruction(
      0xED,
      0x00,
      0xA5,
    );

    board.cpu.setState({
      F: 0xFF,
      IFF1: true,
      IFF2: true,
      eiDelay: true,
      SP: 0x0000,
      R: 0xFF,
    });

    board.history.clear();

    const before = board.cpu.getState();
    const result = board.step();

    expect(result.status).toBe('unimplemented');
    expect(result.pc).toBe(0xFFFF);
    expect(result.bytes).toEqual([0xED, 0x00]);

    expect(board.cpu.getState()).toEqual(before);
    expect(board.history.length).toBe(0);
    expect(board.history.position).toBe(0);

    expect(result.memoryWrites).toEqual([]);
    expect(result.ioEvents).toEqual([]);

    expect(
      describeRunState({
        running: false,
        cpu: before,
        lastStep: result,
        stop: {
          cause: 'unimplemented',
          address: result.pc,
          bytes: result.bytes,
        },
      }, ja.runState),
    ).toBe(
      '未実装の命令 0xED 0x00 で停止（0xFFFF）',
    );
  });
});

describe('HALT 待ちと履歴上の状態表示', () => {
  it('停止中の 1 サイクルで R だけが境界を越え、INT は強調されない', () => {
    const board = new Board({ historyCapacity: 8 });

    board.loadProgram({
      entry: 0x4000,
      segments: [
        { address: 0x4000, bytes: [0xFB, 0x76] },
      ],
    });

    board.cpu.setState({ R: 0xFD });
    board.history.clear();

    board.step(); // EI
    board.step(); // HALT

    const waiting = board.cpu.getState();

    expect(waiting.halted).toBe(true);
    expect(waiting.IFF1).toBe(true);
    expect(waiting.eiDelay).toBe(false);
    expect(waiting.R).toBe(0xFF);

    const result = board.step();
    const after = board.cpu.getState();

    expect(result.tStates).toBe(4);
    expect(after.R).toBe(0x80);
    expect(after.PC).toBe(waiting.PC);
    expect(after.halted).toBe(true);

    expect(describeLastStep(result, ja.lastStep))
      .toBe('直前の命令');

    const items = buildStatusItems(
      after,
      result,
      board.uart.interruptRequested,
      ja.statusItems,
    );

    expect(items.find((item) => item.label === 'INT'))
      .toMatchObject({
        text: '0',
        changed: false,
      });

    expect(board.history.position).toBe(3);

    board.history.stepBack();

    expect(board.cpu.getState()).toEqual(waiting);
    expect(board.history.position).toBe(2);

    expect(board.step()).toEqual(result);
    expect(board.cpu.getState()).toEqual(after);
  });
});
