import { beforeAll, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import type { AssembledProgram } from '../../src/assembler';
import { Board, PORT_UART_DATA } from '../../src/core';
import { TINY_BASIC } from '../../src/roms/basic';

const READY = '\r\nOK\r\n>';
const MAX_STEPS = 50_000;

let program: AssembledProgram;

beforeAll(async () => {
  const result = await createAsm80Adapter().assemble(
    TINY_BASIC.source,
  );

  if (!result.ok) {
    throw new Error(JSON.stringify(result.errors));
  }

  program = result.program;
});

function symbol(name: string): number {
  const value = program.symbols.get(name);

  if (value === undefined) {
    throw new Error(`Missing symbol: ${name}`);
  }

  return value;
}

function nested(depth: number, inner = '1'): string {
  return '('.repeat(depth) + inner + ')'.repeat(depth);
}

function createMachine() {
  const board = new Board({ historyCapacity: 64 });
  board.loadProgram(program);

  const stackLimit = symbol('STKLMT');
  const stackTop = symbol('STACK');
  const buffer = symbol('BUFFER');

  function send(text: string): void {
    board.uart.receive(
      Array.from(text, (char) => char.charCodeAt(0)),
    );
  }

  function advance(
    until: string,
    maxSteps = MAX_STEPS,
  ) {
    let output = '';
    let lowestStackWrite = stackTop;
    const intrusions = new Set<number>();

    for (let index = 0; index < maxSteps; index++) {
      const step = board.step();

      if (step.status === 'unimplemented') {
        throw new Error(
          `Unimplemented at 0x${step.pc
            .toString(16)
            .toUpperCase()}`,
        );
      }

      if (step.memoryWrites.length > 0) {
        const sp = board.cpu.getState().SP;

        for (const write of step.memoryWrites) {
          if (write.status !== 'written') {
            throw new Error(
              `Unexpected write at ${write.address}`,
            );
          }

          if (
            write.address !== sp &&
            write.address !== ((sp + 1) & 0xFFFF)
          ) {
            continue;
          }

          lowestStackWrite = Math.min(
            lowestStackWrite,
            write.address,
          );

          if (write.address < stackLimit) {
            intrusions.add(write.address);
          }
        }
      }

      for (const event of step.ioEvents) {
        if (
          event.direction === 'out' &&
          event.port === PORT_UART_DATA
        ) {
          output += String.fromCharCode(event.value);
        }
      }

      if (output.endsWith(until)) {
        return {
          output,
          lowestStackWrite,
          intrusions: [...intrusions],
        };
      }
    }

    throw new Error(
      `Timeout after ${maxSteps} steps: ${JSON.stringify(
        output.slice(-150),
      )}`,
    );
  }

  function command(text: string, until = READY, maxSteps = MAX_STEPS) {
    send(`${text}\r`);
    return advance(until, maxSteps);
  }

  function readWord(address: number): number {
    return (
      board.memory.peek(address) |
      (board.memory.peek(address + 1) << 8)
    );
  }

  function programText(): number[] {
    const start = symbol('TXTBGN');
    const end = readWord(symbol('TXTUNF'));
    return Array.from({ length: end - start }, (_, offset) => board.memory.peek(start + offset));
  }

  advance(READY);

  return {
    programText,
    board,
    stackLimit,
    buffer,
    send,
    advance,
    command,
    readWord,
  };
}

// 括弧が深すぎて SORRY になったときのスタック（docs/architecture.md P4-13 (c) の決定 A、P4-16）。
//
// 式の評価のあいだは、PARN の検査で、スタックは STKLMT より下へ行かない。
// 保存した行を RUN しているときは、エラーの行を表示する処理（PRTLN・PRTNUM）が、その後で
// STKLMT より下（入力の場所の中）まで使う。入力の場所は、そのとき使い終わった RUN の行を
// 持っているだけで、次の入力で上書きされる（元の BASIC の GOSUB・FOR と同じ扱い）。
// 確かめるのは、入力の場所より下（変数の側）へは書かないことと、変数とプログラムが変わらないこと。
const SORRY_CASES = [
  { lineNumber: 10, expression: nested(14) },
  { lineNumber: 10000, expression: nested(14) },
  { lineNumber: 32767, expression: nested(14) },
  { lineNumber: 10, expression: nested(13, '1=-1+1*@(1)') },
  { lineNumber: 32767, expression: nested(13, '1=-1+1*@(1)') },
  { lineNumber: 32767, expression: `${'(1='.repeat(10)}1${')'.repeat(10)}` },
];

describe('Tiny BASIC: 括弧が深すぎて SORRY になったときのスタック', () => {
  it.each(SORRY_CASES)('直接打った式（$expression）では、STKLMT より下へ書かない', ({ expression }) => {
    const machine = createMachine();
    const result = machine.command(`PRINT ${expression}`);
    expect(result.output).toContain('SORRY');
    expect(result.intrusions).toEqual([]);
  });

  it.each(SORRY_CASES)(
    '保存した行 $lineNumber を RUN すると、エラーの表示は入力の場所までしか使わず、変数とプログラムは変わらない',
    ({ lineNumber, expression }) => {
      const machine = createMachine();
      machine.command('W=111;X=222;Y=333;Z=444');
      const line = `${lineNumber} PRINT ${expression}`;
      expect(line.length).toBeLessThanOrEqual(63);
      machine.command(line, '\r\n>');
      const program = machine.programText();

      const result = machine.command('RUN');
      expect(result.output).toContain('SORRY');
      expect(result.output).toContain(`${lineNumber} PRINT`);
      expect(result.output).not.toContain('WHAT?');
      expect(result.lowestStackWrite).toBeGreaterThanOrEqual(machine.buffer);
      expect(machine.programText()).toEqual(program);
      expect(machine.command('PRINT W,X,Y,Z').output).toContain('   111   222   333   444');
    },
  );

  it('最も深い例（5 桁の行番号と、比較・負・掛け算・配列を重ねた式）は、0x7F68 まで下がる', () => {
    const machine = createMachine();
    machine.command(`32767 PRINT ${nested(13, '1=-1+1*@(1)')}`, '\r\n>');
    const result = machine.command('RUN');
    expect(result.lowestStackWrite).toBe(0x7F68);
    expect(result.lowestStackWrite).toBeLessThan(machine.stackLimit);
  });

  it.each([
    { name: 'GOSUB だけ', lines: ['32767 GOSUB 32767'] },
    { name: 'FOR 3 つと GOSUB', lines: ['32767 FOR A=1 TO 1; FOR B=1 TO 1; FOR C=1 TO 1; GOSUB 32767'] },
    { name: 'GOSUB 19 段と括弧', lines: ['32766 Q=Q+1; IF Q<19 GOSUB 32766', '32767 PRINT ((1))'] },
  ])('GOSUB・FOR を限界まで深くしても（$name）、スタックは入力の場所の中に留まる', ({ lines }) => {
    const machine = createMachine();
    machine.command('W=111;X=222;Y=333;Z=444');
    for (const line of lines) {
      machine.command(line, '\r\n>');
    }
    const result = machine.command('RUN', READY, 500_000);
    expect(result.output).toContain('SORRY');
    expect(result.lowestStackWrite).toBeGreaterThanOrEqual(machine.buffer);
    expect(machine.command('PRINT W,X,Y,Z').output).toContain('   111   222   333   444');
  });

  it('SORRY を繰り返しても保存したプログラムが変わらない', () => {
    const machine = createMachine();

    const expression = nested(13, '1=-1+1*@(1)');

    machine.command(
      `32767 PRINT ${expression}`,
      '\r\n>',
    );

    const start = symbol('TXTBGN');
    const end = machine.readWord(symbol('TXTUNF'));

    expect(end).toBeGreaterThan(start);

    const snapshot = () =>
      Array.from(
        { length: end - start },
        (_, offset) =>
          machine.board.memory.peek(start + offset),
      );

    const original = snapshot();

    for (let attempt = 0; attempt < 3; attempt++) {
      const result = machine.command('RUN');

      expect(result.output).toContain('SORRY');
      expect(snapshot()).toEqual(original);
    }

    expect(machine.command('PRINT 7').output)
      .toContain('\r\n     7\r\n');
  });

  it('深い INPUT 式のエラー後に再入力できる', () => {
    const machine = createMachine();

    machine.command('10 INPUT A', '\r\n>');
    machine.command('20 PRINT A', '\r\n>');

    machine.command('RUN', 'A:');

    const failure = machine.command(
      nested(20),
      'A:',
    );

    expect(failure.output).toContain('SORRY');
    expect(failure.intrusions).toEqual([]);

    const recovery = machine.command('42');

    expect(recovery.output).toContain('\r\n    42\r\n');
    expect(recovery.intrusions).toEqual([]);
  });
});

describe('Tiny BASIC: Break の優先順位', () => {
  it('INPUT 待ちで先行する Ctrl+O を実行しない', () => {
    const machine = createMachine();

    machine.command('10 INPUT A', '\r\n>');
    machine.command('RUN', 'A:');

    // Ctrl+O を先に実行すると、出力が無効になる。
    machine.board.uart.receive([
      0x0F,
      0x31,
      0x0D,
    ]);
    machine.board.uart.sendBreak();

    const result = machine.advance(READY);

    expect(result.output).toBe(READY);
    expect(machine.board.uart.getState()).toMatchObject({
      rxCount: 0,
      breakDetected: false,
      rxInterruptEnabled: false,
    });

    expect(machine.command('PRINT 7').output)
      .toContain('\r\n     7\r\n');
  });

  it('Break フラグのない生の ETX も再始動する', () => {
    const machine = createMachine();

    machine.send('PRINT 12');

    // sendBreak() は使わない。
    machine.board.uart.receive([
      0x03,
      0x39,
      0x0D,
    ]);

    expect(machine.board.uart.getState().breakDetected)
      .toBe(false);

    const result = machine.advance(READY);

    expect(result.output).toContain('PRINT 12');
    expect(result.output).not.toContain('129');

    expect(machine.board.uart.getState()).toMatchObject({
      rxCount: 0,
      breakDetected: false,
    });

    expect(machine.command('PRINT 8').output)
      .toContain('\r\n     8\r\n');
  });
});
