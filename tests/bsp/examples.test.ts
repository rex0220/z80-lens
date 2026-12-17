import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Board } from '../../src/core';
import type { StepResult } from '../../src/core';
import { parseIntelHex } from '../../src/loader';
import type { IntelHexProgram } from '../../src/loader';

// SDCC の BSP のビルド済みのサンプル（bsp/sdcc/examples/*.ihx）を、読み込み → ボードで走らせる
// （docs/architecture.md S2c1-8 の BSP）。C のソースを直したら、`make` で .ihx を作り直す。
//
// 走らせる前に RAM をでたらめな値で埋める。起動コードが、初期値の無い大域変数を 0 にし、初期値を
// ROM から RAM へ写していなければ、出力が変わる。

const ROM_END = 0x4000;
const RAM_FILL = 0xA5;
/** 1 回の実行の命令数の上限（どちらのサンプルも、ずっと少ない命令で止まる）。 */
const MAX_STEPS = 2_000_000;

const PORT_UART_DATA = 0x00;
const PORT_LED = 0x10;
const PORT_SEG_FIRST = 0x12;

/** 7 セグの 16 進の数字の形（bsp/sdcc/z80lens.c の SEG_HEX と同じ。読み戻しに使う）。 */
const SEG_HEX = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71];

function readExample(name: string): string {
  return readFileSync(new URL(`../../bsp/sdcc/examples/${name}`, import.meta.url), 'utf8');
}

function loadExample(name: string): IntelHexProgram {
  const result = parseIntelHex(readExample(`${name}.ihx`));
  if (!result.ok) {
    throw new Error(`${name}.ihx: ${result.error.kind} at line ${result.error.line}`);
  }
  return result.program;
}

/** HEX を載せ、RAM をでたらめな値で埋めたボード。 */
function boardWith(program: IntelHexProgram, dip = 0): Board {
  const board = new Board({ historyCapacity: 1 });
  board.dip.setValue(dip);
  board.loadProgram(program);
  board.memory.load(ROM_END, new Uint8Array(0x10000 - ROM_END).fill(RAM_FILL));
  return board;
}

interface Run {
  readonly steps: readonly StepResult[];
  readonly output: string;
}

/** `until` が真になるか、止まる（HALT）まで走らせる。上限を越えたら誤り。 */
function run(board: Board, until: (output: string) => boolean = () => false): Run {
  const steps: StepResult[] = [];
  let output = '';
  for (let count = 0; count < MAX_STEPS; count++) {
    const step = board.step();
    steps.push(step);
    output += String.fromCharCode(...board.uart.takeOutput());
    if (board.cpu.halted || until(output)) {
      return { steps, output };
    }
  }
  throw new Error(`did not stop within ${MAX_STEPS} steps`);
}

function outs(steps: readonly StepResult[], port: number): number[] {
  return steps.flatMap((step) =>
    step.ioEvents.filter((event) => event.direction === 'out' && event.port === port).map((event) => event.value),
  );
}

/** 7 セグの 4 桁ずつの書き込みを、16 進の値に読み戻す（4 桁に満たない書き込みが残れば誤り）。 */
function segmentValues(steps: readonly StepResult[]): number[] {
  const writes = steps.flatMap((step) =>
    step.ioEvents.filter((event) => event.direction === 'out' && event.port >= PORT_SEG_FIRST && event.port <= PORT_SEG_FIRST + 3),
  );
  expect(writes.length % 4).toBe(0);
  const values: number[] = [];
  for (let index = 0; index < writes.length; index += 4) {
    const group = writes.slice(index, index + 4);
    expect(group.map(({ port }) => port)).toEqual([0x12, 0x13, 0x14, 0x15]);
    values.push(group.reduce((value, { value: bits }) => (value << 4) | SEG_HEX.indexOf(bits), 0));
  }
  return values;
}

describe.each(['hello', 'counter'])('%s.ihx の形', (name) => {
  it('開始番地は 0x0000（開始番地のレコードは無い）で、番地はすべて ROM の中', () => {
    const program = loadExample(name);
    expect(program.entry).toBe(0x0000);
    expect(program.entrySource).toBe('lowest-address');
    for (const { address, bytes } of program.segments) {
      expect(address + bytes.length).toBeLessThanOrEqual(ROM_END);
    }
    // 起動コード（0x0000）と、0x0100 からのコード。
    expect(program.segments[0]?.address).toBe(0x0000);
    expect(program.segments[1]?.address).toBe(0x0100);
  });
});

describe('hello.ihx', () => {
  // putchar は '\n' を CR LF にして送る（ターミナルの改行の設定の既定は、LF で桁を戻さない）。
  const GREETING = 'Hello from SDCC on Z80 Lens!\r\n';
  const PROMPT = 'Press any key: ';

  it('挨拶を出して 1 文字を待ち、受けた文字を返して、HALT で止まる（割り込みは禁じたまま）', () => {
    const board = boardWith(loadExample('hello'));
    const first = run(board, (output) => output.endsWith(PROMPT));
    expect(first.output).toBe(`${GREETING}${PROMPT}`);

    // 受けるまで待つ（出力は増えず、止まらない）。
    const waiting = run(board, (_output) => board.totalSteps > first.steps.length + 5_000);
    expect(waiting.output).toBe('');
    expect(board.cpu.halted).toBe(false);

    board.uart.receive('z'.charCodeAt(0));
    const rest = run(board);
    expect(rest.output).toBe('\r\nYou pressed: z\r\nBye.\r\n');
    expect(board.cpu.halted).toBe(true);
    expect(board.cpu.getState().IFF1).toBe(false);
    expect(outs(rest.steps, PORT_UART_DATA)).toHaveLength(rest.output.length);
  });

  it.each([
    ['CR（そのまま）', '\r', '\r'],
    ['LF（前に CR を足す）', '\n', '\r\n'],
    ['0x0B（そのまま）', '\x0B', '\x0B'],
  ])('受けた %s を返す', (_label, key, echoed) => {
    const board = boardWith(loadExample('hello'));
    run(board, (output) => output.endsWith(PROMPT));
    board.uart.receive(key.charCodeAt(0));
    expect(run(board).output).toBe(`\r\nYou pressed: ${echoed}\r\nBye.\r\n`);
    expect(board.cpu.halted).toBe(true);
  });

  it('出力の文は C のソースにある（C と .ihx の組の手がかり）', () => {
    const source = readExample('hello.c');
    for (const text of ['Hello from SDCC on Z80 Lens!', PROMPT, 'You pressed: ', 'Bye.']) {
      expect(source).toContain(text);
    }
  });
});

describe('counter.ihx', () => {
  it.each([
    ['0x2A', 0x2A, 0x002A],
    ['0xFF（LED は 0x00 へ回る）', 0xFF, 0x00FF],
    ['0x00', 0x00, 0x0000],
  ])('DIP スイッチ %s から 16 回数え、LED と 7 セグに出し、終わりを知らせて HALT で止まる', (_label, dip, first) => {
    const board = boardWith(loadExample('counter'), dip);
    const { steps, output } = run(board);
    const counts = Array.from({ length: 16 }, (_, index) => first + index);
    expect(outs(steps, PORT_LED)).toEqual(counts.map((count) => count & 0xFF));
    expect(segmentValues(steps)).toEqual(counts);
    expect(output).toBe('counter: done\r\n');
    expect(board.cpu.halted).toBe(true);
    expect(board.cpu.getState().IFF1).toBe(false);
  });

  it('出力の文は C のソースにある', () => {
    expect(readExample('counter.c')).toContain('counter: done');
  });
});
