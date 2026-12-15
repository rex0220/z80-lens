import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../src/assembler';
import type { AssembledProgram } from '../../src/assembler';
import { Board, PORT_UART_DATA, PORT_UART_STATUS, runBatch } from '../../src/core';
import type { StepResult } from '../../src/core';
import { TINY_BASIC } from '../../src/roms/basic';

// BASIC の ROM（Palo Alto Tiny BASIC 2.0、docs/architecture.md P4-8）を、画面なしで
// 「アセンブル → ボードへ配置 → ターミナルの代わりに UART へ文字を入れて実行」して確かめる。
//
// 実行は、すべて BasicMachine.step を通して 1 命令ずつ進め、毎回次の決まりを確かめる:
//
// - PC が、ソースの命令の行の先頭にある（データや命令の途中を実行しない）。例外は、元のソースの
//   `DB 3EH` の 2 行だけ（`LD A,n` として実行し、次の 1 バイトの命令を n として飛ばす）
// - 未実装の命令に当たらない
// - メモリへ書くのは RAM の 0x4000〜0x7FFF だけ（ROM と 0x8000 から上には書かない）
// - 入出力は UART のポート（0x00 / 0x01）だけ

const ROM_END = 0x4000;
/** BASIC が使う RAM の終わり（この番地は含まない）。 */
const RAM_END = 0x8000;

/** 文を実行し終えて、次の入力を待つときの出力。 */
const READY = '\r\nOK\r\n>';

/** 起動したときの出力: 25 回の改行、あいさつ、OK とプロンプト。 */
const GREETING = `${'\r\n'.repeat(25)}TINY BASIC\r\n${READY}`;

const LINES = TINY_BASIC.source.split('\n');

/** コメントとラベルを除いた、命令の部分（空白は 1 つにまとめる）。 */
function instructionOf(line: string): string {
  return line
    .replace(/;.*$/, '')
    .replace(/^[A-Z0-9]+:/, '')
    .trim()
    .replace(/\s+/g, ' ');
}

/** `LD A,n` の 1 バイト目として実行する `DB 3EH` の行（1 始まり）。 */
const SKIP_LINES: readonly number[] = LINES.flatMap((line, index) =>
  instructionOf(line) === 'DB 3EH' ? [index + 1] : [],
);

let assembled: Promise<AssembledProgram> | undefined;

/** BASIC を組み立てる（ファイルの中で 1 回だけ）。 */
function program(): Promise<AssembledProgram> {
  assembled ??= createAsm80Adapter()
    .assemble(TINY_BASIC.source)
    .then((result) => {
      if (!result.ok) {
        const errors = result.errors.map(({ line, message }) => `line ${line}: ${message}`);
        throw new Error(`Assemble failed: ${errors.join(' / ')}`);
      }
      return result.program;
    });
  return assembled;
}

function hex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

function symbol(assembledProgram: AssembledProgram, name: string): number {
  const value = assembledProgram.symbols.get(name);
  if (value === undefined) {
    throw new Error(`No symbol: ${name}`);
  }
  return value;
}

/** ボードに載せた BASIC と、ターミナルの代わり。 */
class BasicMachine {
  readonly board: Board;
  /** UART へ送られた文字のすべて（起動から）。 */
  transcript = '';
  /** `DB 3EH` の行で実行した命令の結果。 */
  readonly skips: StepResult[] = [];

  constructor(
    readonly program: AssembledProgram,
    historyCapacity?: number,
  ) {
    this.board = new Board(historyCapacity === undefined ? {} : { historyCapacity });
    this.board.loadProgram({ segments: program.segments, entry: program.entry });
  }

  symbol(name: string): number {
    return symbol(this.program, name);
  }

  /** 1 命令進める。ファイルの先頭に書いた決まりを、毎回確かめる。 */
  step(): StepResult {
    const pc = this.board.cpu.pc;
    const entry = this.program.sourceMap.entryAt(pc);
    const skip = entry !== undefined && entry.kind === 'data' && SKIP_LINES.includes(entry.line);
    if (entry === undefined || entry.address !== pc || (entry.kind !== 'code' && !skip)) {
      throw new Error(`PC ${hex(pc)} is not at the start of an instruction line`);
    }
    const result = this.board.step();
    if (skip) {
      this.skips.push(result);
    }
    if (result.status === 'unimplemented') {
      throw new Error(`Unimplemented instruction at ${hex(pc)}: ${LINES[entry.line - 1] ?? ''}`);
    }
    for (const write of result.memoryWrites) {
      if (write.address < ROM_END || write.address >= RAM_END || write.status !== 'written') {
        throw new Error(`Write to ${hex(write.address)} (${write.status}) at ${hex(pc)}`);
      }
    }
    for (const event of result.ioEvents) {
      if (event.port !== PORT_UART_DATA && event.port !== PORT_UART_STATUS) {
        throw new Error(`I/O ${event.direction} port ${event.port} at ${hex(pc)}`);
      }
      if (event.direction === 'out' && event.port === PORT_UART_DATA) {
        this.transcript += String.fromCharCode(event.value);
      }
    }
    return result;
  }

  /**
   * 送られた文字の最後が `expected` になるまで進める。この呼び出しのあいだに送られた文字を返す。
   *
   * @throws `maxSteps` 命令のうちに、そうならなかった場合。
   */
  runUntil(expected: string, maxSteps = 200_000): string {
    const start = this.transcript.length;
    for (let count = 0; count < maxSteps; count++) {
      const before = this.transcript.length;
      this.step();
      if (
        this.transcript.length !== before &&
        this.transcript.length - start >= expected.length &&
        this.transcript.endsWith(expected)
      ) {
        return this.transcript.slice(start);
      }
    }
    const tail = JSON.stringify(this.transcript.slice(start).slice(-200));
    throw new Error(`${JSON.stringify(expected)} did not appear in ${maxSteps} steps: ${tail}`);
  }

  /** `steps` 命令進める。そのあいだの結果を返す。 */
  run(steps: number): StepResult[] {
    const results: StepResult[] = [];
    for (let count = 0; count < steps; count++) {
      results.push(this.step());
    }
    return results;
  }

  /** ターミナルで打ったように、UART の受信側へ文字を入れる。 */
  type(text: string): void {
    this.board.uart.receive(Array.from(text, (character) => character.charCodeAt(0)));
  }

  /** 1 行打ち、次の入力を待つまで進める。そのあいだに送られた文字（エコーを含む）を返す。 */
  command(line: string, until = READY): string {
    this.type(`${line}\r`);
    return this.runUntil(until);
  }

  /**
   * 行番号のある行を打ち、覚えて次の入力を待つまで進める（OK は出さない）。
   * 行に `>` があっても、行の最後まで送り返してから止まる。
   */
  enter(line: string): void {
    expect(this.command(line, `${line}\r\n>`)).toBe(`${line}\r\n>`);
  }

  /** 16bit の値（下位バイトが先）。 */
  peek16(address: number): number {
    return this.board.memory.peek(address) | (this.board.memory.peek(address + 1) << 8);
  }
}

/** 起動して、最初の入力を待つところまで進める。 */
async function boot(historyCapacity?: number): Promise<BasicMachine> {
  const machine = new BasicMachine(await program(), historyCapacity);
  machine.runUntil(GREETING);
  return machine;
}

describe('ソース', () => {
  it('タブと行末の空白が無い', () => {
    expect(TINY_BASIC.source).not.toContain('\t');
    expect(LINES.filter((line) => line !== line.trimEnd())).toEqual([]);
  });

  it('コメントは英語。ASCII でない文字は、著作権者の名前（Malý）の ý だけ', () => {
    const others = Array.from(TINY_BASIC.source).filter((char) => !/[\n\x20-\x7e]/.test(char));
    expect(new Set(others)).toEqual(new Set(['ý']));
    expect(LINES.filter((line) => line.includes('ý'))).toEqual([
      ';   of Martin Malý (src/tiny2.a80 in https://github.com/maly/arduino8080basic, 63,972 bytes,',
      ';   Copyright (c) 2017 Martin Malý',
    ]);
  });

  it('表示名は日英とも同じ名前（固有の名前）。説明は日英それぞれ', () => {
    expect(TINY_BASIC.title).toEqual({ en: 'Palo Alto Tiny BASIC', ja: 'Palo Alto Tiny BASIC' });
    expect(TINY_BASIC.description.en).toMatch(/^Tiny BASIC from 1976 .*4 MHz\.$/);
    expect(TINY_BASIC.description.ja).toMatch(/^1976 年の Tiny BASIC.*4 MHz になります。$/);
    expect(LINES[0]).toBe(`; ${TINY_BASIC.title.en} 2.0`);
  });

  it('出どころとライセンスの表記を残している', () => {
    for (const text of [
      'Palo Alto Tiny BASIC 2.0',
      'https://github.com/maly/arduino8080basic',
      '1f9da51da0860ebe5db3199d1a5f2aafaf5eb53a2ace72138e7c2c27d9e28f15',
      '@COPYLEFT',
      'ALL WRONGS RESERVED',
      'MIT License',
      'Copyright (c) 2017 Martin Malý',
      'Permission is hereby granted, free of charge',
      'THE SOFTWARE IS PROVIDED "AS IS"',
    ]) {
      expect(TINY_BASIC.source, text).toContain(text);
    }
  });

  it('LD A,n として実行する DB 3EH は 2 行。どちらにも読み方の注記がある', () => {
    expect(SKIP_LINES).toHaveLength(2);
    for (const line of SKIP_LINES) {
      expect(LINES[line - 1]).toContain('[Z80 Lens: 3EH is LD A,n.');
    }
  });

  it('入出力の命令は、このボードの UART のポートを名前で使い、どの行にも変えた印がある', () => {
    const ioLines = LINES.filter((line) => /^(IN|OUT) /.test(instructionOf(line)));
    expect(ioLines.map(instructionOf)).toEqual([
      'OUT (UARTS),A',
      'IN A,(UARTS)',
      'OUT (UARTD),A',
      'IN A,(UARTS)',
      'IN A,(UARTD)',
      'OUT (UARTS),A',
    ]);
    for (const line of ioLines) {
      expect(line).toContain('[Z80 Lens');
    }
  });

  it('勧める速度は 4 MHz', () => {
    expect(TINY_BASIC.recommendedSpeedId).toBe('4mhz');
  });
});

describe('組み立て', () => {
  it('ROM の先頭から、1,916 バイトの 1 まとまりで置く', async () => {
    const assembledProgram = await program();
    expect(assembledProgram.entry).toBe(0x0000);
    expect(assembledProgram.segments.map(({ address, bytes }) => [address, bytes.length])).toEqual([
      [0x0000, 1916],
    ]);
  });

  it('8080 にある命令だけを使う（Z80 で足された命令の最初のバイトが無い）', async () => {
    const assembledProgram = await program();
    const bytes = assembledProgram.segments[0]?.bytes ?? new Uint8Array();
    const z80Only = new Set([0x08, 0x10, 0x18, 0x20, 0x28, 0x30, 0x38, 0xcb, 0xd9, 0xdd, 0xed, 0xfd]);
    const code = assembledProgram.sourceMap.entries.filter(({ kind }) => kind === 'code');
    expect(code.length).toBeGreaterThan(800);
    const found = code
      .filter(({ address }) => z80Only.has(bytes[address] ?? 0))
      .map(({ line }) => LINES[line - 1]);
    expect(found).toEqual([]);
  });

  it('RAM の置き場所: 作業用の変数は 0x4000 から、プログラムは 0x7F00 まで、スタックは 0x8000 から下', async () => {
    const assembledProgram = await program();
    const at = (name: string) => symbol(assembledProgram, name);
    expect(at('OCSW')).toBe(0x4000);
    expect(at('TXTBGN')).toBe(0x4017);
    expect(at('TXTEND')).toBe(0x7f00);
    expect(at('VARBGN')).toBe(0x7f00);
    expect(at('BUFFER')).toBe(0x7f37);
    expect(at('BUFEND')).toBe(0x7f77);
    expect(at('STKLMT')).toBe(0x7f78);
    expect(at('STACK')).toBe(0x8000);
    // 入力の場所は、下位バイトだけで比べている（CP <BUFEND）ので、同じ 256 バイトの中に置く
    expect(at('BUFFER') >> 8).toBe(at('BUFEND') >> 8);
  });

  it('UART のポートと状態のビットは、ボードのものと同じ', async () => {
    const assembledProgram = await program();
    const at = (name: string) => symbol(assembledProgram, name);
    expect(at('UARTD')).toBe(PORT_UART_DATA);
    expect(at('UARTS')).toBe(PORT_UART_STATUS);
    expect(at('RXRDY')).toBe(0x01);
    expect(at('TXRDY')).toBe(0x02);
    // 制御: bit0 で受信した文字を、bit1 で Break の印を消す
    expect(at('RXCLR')).toBe(0x03);
  });
});

describe('起動', () => {
  it('あいさつと OK を出して、入力を待つ', async () => {
    const machine = await boot();
    expect(machine.transcript).toBe(GREETING);
    expect(machine.board.totalSteps).toBeLessThan(2000);
  });

  it('起動の前に届いていた文字と Break の印は、捨ててから始める', async () => {
    const machine = new BasicMachine(await program());
    machine.type('PRINT 1\r');
    machine.board.uart.sendBreak();
    expect(machine.runUntil(GREETING)).toBe(GREETING);
    expect(machine.board.uart.getState()).toMatchObject({ rxCount: 0, breakDetected: false });
    machine.run(5000);
    expect(machine.transcript).toBe(GREETING);
  });

  it('入力を待つあいだは、UART の状態を読み続けるだけで、何も送らない', async () => {
    const machine = await boot();
    const results = machine.run(20_000);
    expect(machine.transcript).toBe(GREETING);
    const events = results.flatMap(({ ioEvents }) => ioEvents);
    expect(events.length).toBeGreaterThan(1000);
    expect(events.every(({ direction, port }) => direction === 'in' && port === PORT_UART_STATUS)).toBe(true);
    // 書くのはスタック（戻り先）だけ
    const writes = results.flatMap(({ memoryWrites }) => memoryWrites);
    expect(writes.length).toBeGreaterThan(0);
    const low = machine.symbol('STKLMT');
    const high = machine.symbol('STACK');
    expect(writes.filter(({ address }) => address < low || address >= high)).toEqual([]);
  });
});

describe('すぐに実行する文', () => {
  it('PRINT で式の値を出す（打った文字は BASIC が送り返す）', async () => {
    const machine = await boot();
    expect(machine.command('PRINT 2+3')).toBe(`PRINT 2+3\r\n     5\r\n${READY}`);
    expect(machine.command('PRINT 2+3*4, (2+3)*4, -7/2, 7-10, ABS(-9)')).toBe(
      `PRINT 2+3*4, (2+3)*4, -7/2, 7-10, ABS(-9)\r\n    14    20    -3    -3     9\r\n${READY}`,
    );
    expect(machine.command('PRINT 5>3, 5<3, 5#3, 4=4, 4>=5, 4<=5')).toBe(
      `PRINT 5>3, 5<3, 5#3, 4=4, 4>=5, 4<=5\r\n     1     0     1     1     0     1\r\n${READY}`,
    );
  });

  it('PRINT の書式: #n で桁数を変え、文字列はそのまま出し、最後の , で改行しない', async () => {
    const machine = await boot();
    expect(machine.command('PRINT #3, 1, 22, #8, 333')).toBe(
      `PRINT #3, 1, 22, #8, 333\r\n  1 22     333\r\n${READY}`,
    );
    expect(machine.command(`PRINT "AB", 'CD',`)).toBe(`PRINT "AB", 'CD',\r\nABCD${READY}`);
  });

  it('LET は省ける。; で区切って 1 行に複数の文を書ける', async () => {
    const machine = await boot();
    expect(machine.command('LET A=5; B=A*3; PRINT B')).toBe(`LET A=5; B=A*3; PRINT B\r\n    15\r\n${READY}`);
  });

  it('変数 A〜Z は VARBGN の後ろに、配列 @(I) は VARBGN の前に、2 バイトずつ下位バイトから置く', async () => {
    const machine = await boot();
    expect(machine.command('A=1234; Z=-2; @(3)=77; PRINT A, Z, @(3)')).toBe(
      `A=1234; Z=-2; @(3)=77; PRINT A, Z, @(3)\r\n  1234    -2    77\r\n${READY}`,
    );
    const variables = machine.symbol('VARBGN');
    // A は VARBGN + 2、Z は VARBGN + 52（@ が VARBGN + 0）
    expect([machine.board.memory.peek(variables + 2), machine.board.memory.peek(variables + 3)]).toEqual([0xd2, 0x04]);
    expect([machine.board.memory.peek(variables + 52), machine.board.memory.peek(variables + 53)]).toEqual([
      0xfe, 0xff,
    ]);
    // @(3) は VARBGN - 6
    expect(machine.peek16(variables - 6)).toBe(77);
  });

  it('命令は大文字だけ（小文字は WHAT?。元の BASIC のまま）', async () => {
    const machine = await boot();
    expect(machine.command('print 1')).toBe(`print 1\r\nWHAT?\r\n${READY}`);
  });
});

describe('プログラム', () => {
  it('打った行を覚えて LIST で見せ、同じ番号で差し替え、番号だけの行で消す。NEW で全部消す', async () => {
    const machine = await boot();
    const textStart = machine.symbol('TXTBGN');
    const unfilled = machine.symbol('TXTUNF');
    const emptySize = machine.symbol('VARBGN') - textStart;
    expect(machine.command('PRINT SIZE')).toBe(`PRINT SIZE\r\n ${emptySize}\r\n${READY}`);
    expect(machine.peek16(unfilled)).toBe(textStart);

    // 行番号のある行は、覚えるだけで実行しない（OK は出さない）
    expect(machine.command('10 PRINT 1', '>')).toBe('10 PRINT 1\r\n>');
    expect(machine.command('20 STOP', '>')).toBe('20 STOP\r\n>');
    expect(machine.command('10 PRINT 2', '>')).toBe('10 PRINT 2\r\n>');
    expect(machine.command('LIST')).toBe(`LIST\r\n  10 PRINT 2\r\n  20 STOP\r\n${READY}`);

    // 1 行は、行番号の 2 バイト + 文字 + CR
    const used = 2 + 'PRINT 2'.length + 1 + 2 + 'STOP'.length + 1;
    expect(machine.peek16(unfilled)).toBe(textStart + used);
    expect(machine.command('PRINT SIZE')).toBe(`PRINT SIZE\r\n ${emptySize - used}\r\n${READY}`);

    expect(machine.command('10')).toBe(`10\r\n${READY}`);
    expect(machine.command('LIST')).toBe(`LIST\r\n  20 STOP\r\n${READY}`);

    expect(machine.command('NEW')).toBe(`NEW\r\n${READY}`);
    expect(machine.command('LIST')).toBe(`LIST\r\n${READY}`);
    expect(machine.peek16(unfilled)).toBe(textStart);
  });

  it('RUN: FOR〜NEXT（STEP つき）、IF、GOSUB / RETURN、INPUT', async () => {
    const machine = await boot();
    for (const line of [
      '10 FOR I=1 TO 10 STEP 3',
      '20 IF I>5 GOSUB 100',
      '30 NEXT I',
      '40 PRINT',
      '50 FOR J=3 TO 1 STEP -1; PRINT J,; NEXT J',
      '60 PRINT',
      '70 INPUT A, B',
      '80 PRINT A+B',
      '90 STOP',
      '100 PRINT I,',
      '110 RETURN',
    ]) {
      machine.enter(line);
    }
    expect(machine.command('RUN', 'A:')).toBe('RUN\r\n     7    10\r\n     3     2     1\r\nA:');
    expect(machine.command('3', 'B:')).toBe('3\r\nB:');
    expect(machine.command('-10')).toBe(`-10\r\n    -7\r\n${READY}`);
  });

  it('RND(X) は 1〜X の整数', async () => {
    const machine = await boot();
    machine.enter('10 FOR I=1 TO 30; PRINT #2, RND(6),; NEXT I');
    const output = machine.command('RUN');
    const values = output
      .slice('RUN\r\n'.length, -READY.length)
      .trim()
      .split(/\s+/)
      .map(Number);
    expect(values).toHaveLength(30);
    expect(values.every((value) => Number.isInteger(value) && value >= 1 && value <= 6)).toBe(true);
    expect(new Set(values).size).toBe(6);
  });

  it('REM の行は飛ばす。DB 3EH の 2 行は LD A,n として実行し、次の 1 バイトの命令を飛ばす', async () => {
    const machine = await boot();
    machine.enter('10 REM HELLO; PRINT 1');
    machine.enter('20 FOR I=1 TO 2; NEXT I');
    machine.enter('30 PRINT 2');
    expect(machine.command('RUN')).toBe(`RUN\r\n     2\r\n${READY}`);

    // 実行した命令は LD A,n（2 バイト）。n は、次の行の 1 バイトの命令（ADD HL,BC か RST 18H）
    const executed = new Map(machine.skips.map(({ pc, bytes }) => [pc, bytes]));
    const addresses = SKIP_LINES.map((line) => machine.program.sourceMap.addressOfLine(line));
    expect([...executed.keys()].sort()).toEqual(addresses);
    expect([...executed.values()]).toEqual(expect.arrayContaining([[0x3e, 0x09], [0x3e, 0xdf]]));
    expect(machine.skips.every(({ stateChanges }) => stateChanges.some(({ key }) => key === 'A' || key === 'PC'))).toBe(
      true,
    );
  });

  it('RUN と LIST の実行中に届いた文字は、Ctrl+C を調べるときに読んで捨てる（元の BASIC のまま）', async () => {
    const machine = await boot();
    machine.enter('10 PRINT 1');
    machine.enter('20 PRINT 2');
    // 続けて届いた PRINT 5 は、LIST が 2 行を出すあいだに P と R を読まれ、INT 5 になる
    machine.type('LIST\rPRINT 5\r');
    expect(machine.runUntil(`WHAT?\r\n${READY}`)).toBe(
      `LIST\r\n  10 PRINT 1\r\n  20 PRINT 2\r\n${READY}INT 5\r\nWHAT?\r\n${READY}`,
    );
    machine.type('RUN\rPRINT 6\r');
    expect(machine.runUntil(`WHAT?\r\n${READY}`)).toBe(`RUN\r\n     1\r\n     2\r\n${READY}INT 6\r\nWHAT?\r\n${READY}`);
    // 文が 1 つだけの、すぐに実行する行では読まない
    machine.type('PRINT 7\rPRINT 8\r');
    expect(machine.runUntil(`     8\r\n${READY}`)).toBe(`PRINT 7\r\n     7\r\n${READY}PRINT 8\r\n     8\r\n${READY}`);
  });

  it('1 行は 63 文字まで。それより後の文字は、送り返した後に \\ で消す', async () => {
    const machine = await boot();
    const line = `10 REM ${'A'.repeat(56)}`;
    expect(line).toHaveLength(63);
    expect(machine.command(`${line}BC`, `C\\\r\n>`)).toBe(`${line}B\\C\\\r\n>`);
    expect(machine.command('LIST')).toBe(`LIST\r\n  ${line}\r\n${READY}`);
  });
});

describe('エラー', () => {
  it('書き方の誤りは WHAT?、0 で割る・無い行への GOTO・桁あふれは HOW?', async () => {
    const machine = await boot();
    expect(machine.command('PRUNT 5')).toBe(`PRUNT 5\r\nWHAT?\r\n${READY}`);
    expect(machine.command('PRINT 1/0')).toBe(`PRINT 1/0\r\nHOW?\r\n${READY}`);
    expect(machine.command('GOTO 999')).toBe(`GOTO 999\r\nHOW?\r\n${READY}`);
    expect(machine.command('PRINT 32767+1')).toBe(`PRINT 32767+1\r\nHOW?\r\n${READY}`);
  });

  it('プログラムの中の誤りは、その行を出して、誤りの場所に ? を付ける', async () => {
    const machine = await boot();
    machine.enter('10 PRINT 1');
    machine.enter('20 PRINT 2/0');
    expect(machine.command('RUN')).toBe(`RUN\r\n     1\r\nHOW?\r\n  20 PRINT 2/0?\r\n${READY}`);
  });

  it('GOSUB を深くしすぎると SORRY。その後も使える', async () => {
    const machine = await boot();
    machine.enter('10 GOSUB 10');
    expect(machine.command('RUN')).toBe(`RUN\r\nSORRY\r\n  10 GOSUB? 10\r\n${READY}`);
    expect(machine.command('PRINT 7')).toBe(`PRINT 7\r\n     7\r\n${READY}`);
  });
});

describe('Ctrl+C', () => {
  it('走り続けるプログラムを止め、Break の印と、後から届いた文字を消す', async () => {
    const machine = await boot();
    machine.enter('10 GOTO 10');
    machine.command('RUN', 'RUN\r\n');
    machine.run(50_000);
    expect(machine.transcript.endsWith('RUN\r\n')).toBe(true);

    machine.board.uart.sendBreak();
    machine.type('XYZ');
    expect(machine.runUntil(READY)).toBe(READY);
    const uart = machine.board.uart.getState();
    expect(uart.breakDetected).toBe(false);
    expect(uart.rxCount).toBe(0);
    // 届いていた XYZ は捨てたので、次の行に混ざらない
    expect(machine.command('PRINT 8')).toBe(`PRINT 8\r\n     8\r\n${READY}`);
  });

  it('INPUT の入力待ちも、打ちかけの行も止める', async () => {
    const machine = await boot();
    machine.enter('10 INPUT A');
    machine.command('RUN', 'A:');
    machine.board.uart.sendBreak();
    expect(machine.runUntil(READY)).toBe(READY);
    expect(machine.board.uart.getState().breakDetected).toBe(false);

    machine.type('PRI');
    machine.runUntil('PRI');
    machine.board.uart.sendBreak();
    expect(machine.runUntil(READY)).toBe(READY);
    expect(machine.board.uart.getState().breakDetected).toBe(false);
    expect(machine.command('PRINT 9')).toBe(`PRINT 9\r\n     9\r\n${READY}`);
  });
});

describe('Backspace', () => {
  it('BS（ターミナルの Backspace）と DEL で 1 文字消し、\\ を送る', async () => {
    const machine = await boot();
    expect(machine.command('PRINTX\b 7')).toBe(`PRINTX\\ 7\r\n     7\r\n${READY}`);
    expect(machine.command('PRINT 9\x7f\x7f10')).toBe(`PRINT 9\\\\10\r\n    10\r\n${READY}`);
  });

  it('消す文字が無いときは、改行して ^ の後ろから打ち直す（元の BASIC のまま）', async () => {
    const machine = await boot();
    expect(machine.command('\bPRINT 8')).toBe(`\r\n^PRINT 8\r\n     8\r\n${READY}`);
  });
});

describe('履歴（タイムトラベル）', () => {
  /** 巻き戻しの対象になる、ボードの状態（UART の送信側は対象ではない）。 */
  function snapshot(board: Board): { memory: number[]; rest: unknown } {
    const memory: number[] = [];
    for (let address = ROM_END; address < RAM_END; address++) {
      memory.push(board.memory.peek(address));
    }
    const { rxCount, breakDetected } = board.uart.getState();
    return {
      memory,
      rest: {
        cpu: board.cpu.getState(),
        received: board.uart.peekReceived(),
        rxCount,
        breakDetected,
        totalSteps: board.totalSteps,
      },
    };
  }

  it('打ち込みの途中のどの位置へ移っても、そこを実行したときと同じ。最新へ戻っても二重に送らない', async () => {
    const machine = await boot();
    const typedAt = machine.board.history.position;
    machine.type('A=6*7\rPRINT A\r');
    const snapshots = new Map<number, ReturnType<typeof snapshot>>();
    snapshots.set(typedAt, snapshot(machine.board));
    // 答えが出るまで進める（上限つき。BASIC が答えなければ、回り続けずに失敗させる）
    for (let steps = 1; !machine.transcript.endsWith(`    42\r\n${READY}`); steps++) {
      if (steps > 20_000) {
        throw new Error(`No answer in 20000 steps: ${JSON.stringify(machine.transcript.slice(-100))}`);
      }
      machine.step();
      if (steps % 97 === 0) {
        snapshots.set(machine.board.history.position, snapshot(machine.board));
      }
    }
    const latest = machine.board.history.position;
    snapshots.set(latest, snapshot(machine.board));
    expect(latest).toBeLessThanOrEqual(machine.board.history.length);
    expect(snapshots.size).toBeGreaterThan(20);
    machine.board.uart.takeOutput();

    const positions = [...snapshots.keys()];
    for (const position of [...positions].reverse().concat(positions)) {
      machine.board.history.seek(position);
      const actual = snapshot(machine.board);
      const expected = snapshots.get(position);
      expect(actual.rest, `position ${position}`).toEqual(expected?.rest);
      expect(actual.memory, `position ${position}`).toEqual(expected?.memory);
    }

    // 打った位置へ戻し、連続実行で最新まで記録をなぞる（最新を越えては進めない）
    machine.board.history.seek(typedAt);
    for (let batch = 0; batch < 1000 && !machine.board.history.isAtLatest; batch++) {
      const remaining = latest - machine.board.history.position;
      expect(runBatch(machine.board, { maxSteps: Math.min(500, remaining) }).steps, `batch ${batch}`).toBe(
        Math.min(500, remaining),
      );
    }
    expect(machine.board.history.isAtLatest).toBe(true);
    expect(snapshot(machine.board)).toEqual(snapshots.get(latest));
    expect(machine.board.uart.takeOutput()).toEqual([]);
  });

  it('打つ前の位置へ戻って別の行を打つと、そこから新しい実行になる', async () => {
    const machine = await boot();
    // 入力を待つループを回っておく。入力は、入れたときの位置の状態に含まれる。その 1 つ前が「打つ前」
    machine.run(100);
    const before = machine.board.history.position - 1;
    machine.command('PRINT 1');
    machine.board.uart.takeOutput();

    machine.board.history.seek(before);
    expect(machine.board.uart.getState().rxCount).toBe(0);
    expect(machine.command('PRINT 2')).toBe(`PRINT 2\r\n     2\r\n${READY}`);
    expect(machine.board.history.isAtLatest).toBe(true);
    expect(machine.board.uart.takeOutput()).toEqual(Array.from(`PRINT 2\r\n     2\r\n${READY}`, (c) => c.charCodeAt(0)));
  });
});
