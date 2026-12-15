import { describe, expect, it, vi } from 'vitest';
import { Board, runBatch } from '../../../src/core';
import { createTestMachine } from '../../helpers/machine';

describe('EI delay: 命令確定前の観測', () => {
  it.each([
    { bytes: [0x00] },
    { bytes: [0xCB, 0x00] },
    { bytes: [0xED, 0x44] },
    { bytes: [0xDD, 0x41] },
    { bytes: [0xFD, 0x41] },
    { bytes: [0xDD, 0x21, 0x34, 0x12] },
    { bytes: [0xFD, 0x21, 0x78, 0x56] },
    { bytes: [0xDD, 0xCB, 0x80, 0x46] },
    { bytes: [0xFD, 0xCB, 0x7F, 0x46] },
  ])(
    '$bytes の判定中は EI delay が消えない',
    ({ bytes }) => {
      const machine = createTestMachine({
        origin: 0x8000,
        program: [0xFB, ...bytes],
        state: {
          IX: 0x9000,
          IY: 0x9000,
        },
      });

      machine.step();

      expect(machine.state().eiDelay).toBe(true);

      const originalPeek =
        machine.memory.peek.bind(machine.memory);

      const originalRead =
        machine.memory.read.bind(machine.memory);

      const observedBeforeFetch: boolean[] = [];
      const observedAtFetch: boolean[] = [];

      let fetching = false;

      const peek = vi
        .spyOn(machine.memory, 'peek')
        .mockImplementation((address) => {
          if (!fetching) {
            observedBeforeFetch.push(
              machine.state().eiDelay,
            );
          }

          return originalPeek(address);
        });

      const read = vi
        .spyOn(machine.memory, 'read')
        .mockImplementation((address) => {
          if (!fetching) {
            fetching = true;

            observedAtFetch.push(
              machine.state().eiDelay,
            );
          }

          return originalRead(address);
        });

      try {
        const result = machine.step();

        expect(result.status).toBe('executed');
        expect(observedBeforeFetch.length)
          .toBeGreaterThan(0);

        expect(observedBeforeFetch.every(Boolean))
          .toBe(true);

        expect(observedAtFetch).toEqual([false]);
        expect(machine.state().eiDelay).toBe(false);
      } finally {
        peek.mockRestore();
        read.mockRestore();
      }
    },
  );

  it.each([
    {
      bytes: [0xED, 0x00],
      failingAddress: 0x8002,
    },
    {
      bytes: [0xDD, 0xCB, 0x80, 0x00],
      failingAddress: 0x8004,
    },
    {
      bytes: [0xFD, 0xCB, 0x7F, 0x46],
      failingAddress: 0x8004,
    },
  ])(
    '$bytes の判定中に peek が例外を投げても状態を維持する',
    ({ bytes, failingAddress }) => {
      const machine = createTestMachine({
        origin: 0x8000,
        program: [0xFB, ...bytes],
        state: {
          R: 0xFE,
          F: 0xD7,
          SP: 0x0000,
        },
      });

      machine.step();

      const before = machine.state();
      const originalPeek =
        machine.memory.peek.bind(machine.memory);

      const peek = vi
        .spyOn(machine.memory, 'peek')
        .mockImplementation((address) => {
          if (address === failingAddress) {
            throw new Error('Injected peek failure');
          }

          return originalPeek(address);
        });

      try {
        expect(() => machine.cpu.advance())
          .toThrow('Injected peek failure');

        expect(machine.state()).toEqual(before);
        expect(machine.state().eiDelay).toBe(true);
      } finally {
        peek.mockRestore();
      }
    },
  );
});

describe('履歴循環後の HALT、NMI、RETN', () => {
  it('停止サイクルを通過し、NMI 先と復帰先で止まる', () => {
    const board = new Board({
      historyCapacity: 3,
    });

    board.memory.load(0x0000, [
      0xFB, // EI
      0x76, // HALT
      0x00, // NOP
    ]);

    board.memory.load(0x0066, [
      0xED, 0x45, // RETN
    ]);

    board.cpu.setState({
      SP: 0x9000,
    });

    board.step();
    board.step();

    const haltedCycle = board.step();

    board.cpu.requestNmi();

    const acceptance = board.step();
    const ret = board.step();

    expect(board.history.length).toBe(3);
    expect(board.history.position).toBe(3);

    const expected = [
      haltedCycle,
      acceptance,
      ret,
    ];

    // 新しい順に取得した後、古い順にも取得する。
    // resultAfter の使い回しによる差分の汚染を検出する。
    const saved = [3, 2, 1].map((position) =>
      board.history.resultAt(position),
    );

    expect(saved).toEqual([
      ret,
      acceptance,
      haltedCycle,
    ]);

    board.history.seek(0);

    expect(board.cpu.getState()).toMatchObject({
      PC: 0x0002,
      halted: true,
      nmiPending: false,
    });

    for (let index = 0; index < expected.length; index++) {
      expect(board.history.resultAt(index + 1))
        .toEqual(expected[index]);
    }

    const breakpoints = new Set([
      0x0002,
      0x0066,
    ]);

    const handler = runBatch(board, {
      maxSteps: 2,
      breakpoints,
    });

    expect(handler).toMatchObject({
      stopReason: 'breakpoint',
      steps: 2,
    });

    expect(board.cpu.getState()).toMatchObject({
      PC: 0x0066,
      halted: false,
      nmiPending: false,
      SP: 0x8FFE,
    });

    const returned = runBatch(board, {
      maxSteps: 1,
      breakpoints,
      ignoreBreakpointAtStart: true,
    });

    expect(returned).toMatchObject({
      stopReason: 'breakpoint',
      steps: 1,
    });

    expect(board.cpu.getState()).toMatchObject({
      PC: 0x0002,
      SP: 0x9000,
      halted: false,
      IFF1: true,
    });

    expect(board.history.position).toBe(3);

    // 何度 resultAt を呼んでも、以前の結果を変更しない。
    expect(saved).toEqual([
      ret,
      acceptance,
      haltedCycle,
    ]);

    board.history.seek(1);

    expect(board.cpu.getState()).toMatchObject({
      halted: true,
      nmiPending: true,
    });

    expect(board.history.resultAt(1))
      .toEqual(haltedCycle);

    expect(board.step()).toEqual(acceptance);
    expect(board.step()).toEqual(ret);
  });
});
