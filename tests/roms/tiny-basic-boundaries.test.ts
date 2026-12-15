import { beforeAll, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import type { AssembledProgram } from '../../src/assembler';
import { Board, PORT_UART_DATA } from '../../src/core';
import { TINY_BASIC } from '../../src/roms/basic';

const READY = '\r\nOK\r\n>';
const MAX_STEPS = 50_000;
const STACK_LIMIT = 0x7F78;
const BUFFER_START = 0x7F37;
const BUFFER_END = 0x7F77;
const VARIABLE_Z = 0x7F34;

let program: AssembledProgram;

beforeAll(async () => {
  const result = await createAsm80Adapter().assemble(TINY_BASIC.source);

  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }

  program = result.program;
});

function nestedExpression(depth: number): string {
  return '('.repeat(depth) + '1' + ')'.repeat(depth);
}

function createMachine() {
  const board = new Board({ historyCapacity: 256 });
  board.loadProgram(program);

  function send(text: string): void {
    const bytes = Array.from(text, (char) => char.charCodeAt(0));
    board.uart.receive(bytes);
  }

  function advance(
    maxSteps: number,
    until?: string,
  ): {
    output: string;
    lowestStackAddress: number;
    stackIntrusions: number[];
  } {
    let output = '';
    let lowestStackAddress = 0x8000;
    const stackIntrusions = new Set<number>();

    for (let index = 0; index < maxSteps; index++) {
      const result = board.step();

      if (result.status === 'unimplemented') {
        throw new Error(
          `Unimplemented at 0x${result.pc.toString(16).toUpperCase()}`,
        );
      }

      for (const write of result.memoryWrites) {
        if (
          write.address < 0x4000 ||
          write.address >= 0x8000 ||
          write.status !== 'written'
        ) {
          throw new Error(
            `Unexpected write at 0x${write.address
              .toString(16)
              .toUpperCase()}`,
          );
        }
      }

      // 初期化後、SP が下限を越えた状態で実際に行われた
      // スタックへの書き込みを記録する。
      if (result.memoryWrites.length > 0) {
        const sp = board.cpu.getState().SP;

        for (const write of result.memoryWrites) {
          if (
            write.address === sp ||
            write.address === ((sp + 1) & 0xFFFF)
          ) {
            lowestStackAddress = Math.min(
              lowestStackAddress,
              write.address,
            );

            if (write.address < STACK_LIMIT) {
              stackIntrusions.add(write.address);
            }
          }
        }
      }

      for (const event of result.ioEvents) {
        if (
          event.direction === 'out' &&
          event.port === PORT_UART_DATA
        ) {
          output += String.fromCharCode(event.value);
        }
      }

      if (until !== undefined && output.endsWith(until)) {
        return {
          output,
          lowestStackAddress,
          stackIntrusions: [...stackIntrusions],
        };
      }
    }

    if (until !== undefined) {
      throw new Error(
        `Timeout after ${maxSteps} steps: ${JSON.stringify(
          output.slice(-120),
        )}`,
      );
    }

    return {
      output,
      lowestStackAddress,
      stackIntrusions: [...stackIntrusions],
    };
  }

  function command(text: string, until = READY) {
    send(`${text}\r`);
    return advance(MAX_STEPS, until);
  }

  function readZ(): number {
    return (
      board.memory.peek(VARIABLE_Z) |
      (board.memory.peek(VARIABLE_Z + 1) << 8)
    );
  }

  advance(MAX_STEPS, READY);

  return { board, send, advance, command, readZ };
}

describe('Tiny BASIC: 式の再帰とスタック境界', () => {
  it('浅い括弧の式では通常どおり評価できる', () => {
    const machine = createMachine();

    const result = machine.command(
      `PRINT ${nestedExpression(12)}`,
    );

    expect(result.output).toContain('\r\n     1\r\n');
    expect(result.stackIntrusions).toEqual([]);
    expect(result.lowestStackAddress)
      .toBeGreaterThanOrEqual(STACK_LIMIT);
  });

  it.each([16, 20, 24])(
    '括弧 %i 組でも入力バッファをスタックとして使わない',
    (depth) => {
      const machine = createMachine();
      const line = `PRINT ${nestedExpression(depth)}`;

      expect(line.length).toBeLessThanOrEqual(63);

      const result = machine.command(line);

      const bufferWrites = result.stackIntrusions.filter(
        (address) =>
          address >= BUFFER_START && address < BUFFER_END,
      );

      expect(bufferWrites).toEqual([]);

      // 正常評価、または安全なメモリ不足の通知を許容する。
      expect(result.output).toMatch(
        /\r\n(?:     1|SORRY)\r\n/,
      );

      expect(result.output).not.toContain('WHAT?');
    },
  );

  it('保存した深い式の RUN が変数 Z を破壊しない', () => {
    const machine = createMachine();

    machine.command('Z=123');
    expect(machine.readZ()).toBe(123);

    const line = `10 PRINT ${nestedExpression(25)}`;
    expect(line.length).toBeLessThanOrEqual(63);

    machine.command(line, '\r\n>');
    expect(machine.readZ()).toBe(123);

    const result = machine.command('RUN');

    // 現 HEAD では 123 から 10 に変わる。
    expect(machine.readZ()).toBe(123);
    expect(result.stackIntrusions).toEqual([]);

    expect(machine.command('PRINT Z').output)
      .toContain('\r\n   123\r\n');
  });

  it('深い式の評価後も周囲の変数を維持する', () => {
    const machine = createMachine();

    machine.command('W=111;X=222;Y=333;Z=444');

    const before = Array.from(
      { length: 8 },
      (_, index) => machine.board.memory.peek(0x7F2E + index),
    );

    machine.command(
      `10 PRINT ${nestedExpression(25)}`,
      '\r\n>',
    );

    machine.command('RUN');

    const after = Array.from(
      { length: 8 },
      (_, index) => machine.board.memory.peek(0x7F2E + index),
    );

    expect(after).toEqual(before);
  });
});

describe('Tiny BASIC: FIFO 満杯と Break', () => {
  it('ETX が破棄されても Break を検出して再始動する', () => {
    const machine = createMachine();
    const { uart } = machine.board;
    const { rxCapacity } = uart.getState();

    // NUL は GETLN が入力行に保存しない。
    uart.receive(new Uint8Array(rxCapacity));
    uart.sendBreak();

    expect(uart.getState()).toMatchObject({
      rxCount: rxCapacity,
      rxDroppedCount: 1,
      breakDetected: true,
    });

    const result = machine.advance(200_000);

    expect(uart.getState()).toMatchObject({
      rxCount: 0,
      rxDroppedCount: 1,
      breakDetected: false,
      rxInterruptEnabled: false,
    });

    expect(result.output).toContain(READY);
  });

  it('満杯直前なら ETX が最後の 1 バイトとして届く', () => {
    const machine = createMachine();
    const { uart } = machine.board;
    const { rxCapacity } = uart.getState();

    uart.receive(new Uint8Array(rxCapacity - 1));
    uart.sendBreak();

    expect(uart.getState()).toMatchObject({
      rxCount: rxCapacity,
      rxDroppedCount: 0,
      breakDetected: true,
    });

    const result = machine.advance(200_000);

    expect(result.output).toContain(READY);
    expect(uart.getState()).toMatchObject({
      rxCount: 0,
      rxDroppedCount: 0,
      breakDetected: false,
    });
  });

  it('FIFO 満杯で Ctrl+C を送った後も ROM は不変', () => {
    const machine = createMachine();
    const { board } = machine;

    const before = Array.from(
      { length: 0x4000 },
      (_, address) => board.memory.peek(address),
    );

    const { rxCapacity } = board.uart.getState();
    board.uart.receive(new Uint8Array(rxCapacity));
    board.uart.sendBreak();

    machine.advance(180_000);

    const after = Array.from(
      { length: 0x4000 },
      (_, address) => board.memory.peek(address),
    );

    expect(after).toEqual(before);
  });
});

describe('Tiny BASIC: Board Reset と BASIC の再起動の区別', () => {
  it('Reset 直後は RAM を保持し、INIT の実行で BASIC を初期化する', () => {
    const machine = createMachine();
    const { board } = machine;

    machine.command('Z=123');
    machine.command('10 PRINT 42', '\r\n>');

    const txtunf = program.symbols.get('TXTUNF');
    const txtbgn = program.symbols.get('TXTBGN');

    if (txtunf === undefined || txtbgn === undefined) {
      throw new Error('TXTUNF or TXTBGN is missing');
    }

    const readWord = (address: number): number =>
      board.memory.peek(address) |
      (board.memory.peek(address + 1) << 8);

    const endBefore = readWord(txtunf);
    expect(endBefore).toBeGreaterThan(txtbgn);

    board.dip.setValue(0xA5);
    board.uart.receive([0x41, 0x42]);
    board.uart.sendBreak();

    board.reset();

    expect(board.cpu.pc).toBe(program.entry);
    expect(board.dip.value).toBe(0xA5);
    expect(board.history.position).toBe(0);
    expect(board.history.length).toBe(0);

    expect(board.uart.getState()).toMatchObject({
      rxCount: 0,
      breakDetected: false,
      rxInterruptEnabled: false,
      rxDroppedCount: 0,
    });

    // Board Reset 自体は RAM を消さない。
    expect(machine.readZ()).toBe(123);
    expect(readWord(txtunf)).toBe(endBefore);

    // BASIC の INIT が実行されると保存領域の末尾が戻る。
    machine.advance(MAX_STEPS, READY);

    expect(readWord(txtunf)).toBe(txtbgn);
    expect(board.dip.value).toBe(0xA5);
  });
});
