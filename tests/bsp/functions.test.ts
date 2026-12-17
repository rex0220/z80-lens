import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Board, getDE } from '../../src/core';
import type { CpuState, StepResult } from '../../src/core';
import { parseIntelHex } from '../../src/loader';

// BSP の関数を、ビルド済みの hello.ihx の中で直接呼ぶ（docs/architecture.md S2c1-8 の BSP、S2c1-12）。
// サンプルの実行では通らない値（putchar の int の上位バイト、7 セグの DP と各桁）を確かめる。
//
// 関数の番地は、リンカの記号の一覧（examples/hello.noi。.ihx と一緒に作り直す）から名前で読む。
// 呼び出しの規約は SDCC の既定（__sdcccall(1)）: 16 ビットの引数 1 つは HL、8 ビットの引数 2 つは A と L、
// 16 ビットの戻り値は DE。

function readExample(name: string): string {
  return readFileSync(new URL(`../../bsp/sdcc/examples/${name}`, import.meta.url), 'utf8');
}

const SYMBOLS = new Map(
  Array.from(readExample('hello.noi').matchAll(/^DEF (\S+) 0x([0-9A-F]+)$/gm), ([, name, value]) => [
    name ?? '',
    Number.parseInt(value ?? '', 16),
  ]),
);

function symbol(name: string): number {
  const address = SYMBOLS.get(name);
  if (address === undefined) {
    throw new Error(`hello.noi に ${name} が無い`);
  }
  return address;
}

/** 起動コードの `DI`・`HALT`（main から戻った先。並びは tests/bsp/files.test.ts が確かめる）。 */
const STOP = 0x000A;
/** 1 回の呼び出しの命令数の上限（どの関数も、ずっと少ない命令で戻る）。 */
const MAX_STEPS = 1_000;

function helloBoard(): Board {
  const result = parseIntelHex(readExample('hello.ihx'));
  if (!result.ok) {
    throw new Error(`hello.ihx: ${result.error.kind} at line ${result.error.line}`);
  }
  const board = new Board({ historyCapacity: 1 });
  board.loadProgram(result.program);
  return board;
}

interface Call {
  readonly steps: readonly StepResult[];
  /** DE（16 ビットの戻り値）。 */
  readonly returned: number;
}

/** `name` の関数を、レジスタで引数を渡して呼び、起動コードの `HALT` に戻るまで走らせる。 */
function call(board: Board, name: string, registers: Partial<CpuState>): Call {
  board.memory.load(0xFFFE, Uint8Array.of(STOP & 0xFF, STOP >> 8));
  board.cpu.setState({ ...registers, PC: symbol(name), SP: 0xFFFE, halted: false });
  const steps: StepResult[] = [];
  for (let count = 0; count < MAX_STEPS && !board.cpu.halted; count++) {
    steps.push(board.step());
  }
  expect(board.cpu.halted).toBe(true);
  expect(board.cpu.getState().SP).toBe(0x0000);
  return { steps, returned: getDE(board.cpu.getState()) };
}

function outs(steps: readonly StepResult[]): [number, number][] {
  return steps.flatMap((step) =>
    step.ioEvents.filter((event) => event.direction === 'out').map((event): [number, number] => [event.port, event.value]),
  );
}

describe('記号の一覧（hello.noi）', () => {
  it('.ihx と組になっている（起動コードの CALL の行き先が gsinit と main）', () => {
    const board = helloBoard();
    const callTarget = (address: number): number[] => [
      board.memory.peek(address),
      board.memory.peek(address + 1) | (board.memory.peek(address + 2) << 8),
    ];
    expect(callTarget(0x0004)).toEqual([0xCD, symbol('gsinit')]);
    expect(callTarget(0x0007)).toEqual([0xCD, symbol('_main')]);
  });
});

describe('putchar（unsigned char に直してから送り、直した値を返す。S2c1-12 の M-1）', () => {
  it.each<[number, number[], number]>([
    [0x0041, [0x41], 0x41],
    [0x000A, [0x0D, 0x0A], 0x0A],
    [0x000D, [0x0D], 0x0D],
    [0x010A, [0x0D, 0x0A], 0x0A],
    [0x0100, [0x00], 0x00],
    [0xFFFF, [0xFF], 0xFF],
  ])('putchar(0x%s)', (argument, sent, returned) => {
    const board = helloBoard();
    const result = call(board, '_putchar', { H: argument >> 8, L: argument & 0xFF });
    expect(board.uart.takeOutput()).toEqual(sent);
    // -1（0xFFFF）を送っても、EOF（-1）でなく 255 を返す。
    expect(result.returned).toBe(returned);
  });
});

describe('getchar', () => {
  it('受けたバイトを 0〜255 で返し（0xFF でも EOF にしない）、1 バイトだけ取る', () => {
    const board = helloBoard();
    board.uart.receive([0xFF, 0x00]);
    expect(call(board, '_getchar', {}).returned).toBe(0x00FF);
    expect(call(board, '_getchar', {}).returned).toBe(0x0000);
  });
});

describe('7 セグの関数', () => {
  it.each([0, 1, 2, 3, 4])('seg_write(%i, …) は、その桁のポートだけに、DP を含む 8 ビットをそのまま書く（4 は 0 と同じ）', (digit) => {
    const board = helloBoard();
    const segments = 0x80 | (1 << (digit & 0x03));
    const { steps } = call(board, '_seg_write', { A: digit, L: segments });
    expect(outs(steps)).toEqual([[0x12 + (digit & 0x03), segments]]);
  });

  it('seg_hex16 は、上の桁から左端（0x12）へ順に、4 回だけ書く', () => {
    const board = helloBoard();
    const { steps } = call(board, '_seg_hex16', { H: 0xAB, L: 0xCD });
    expect(outs(steps)).toEqual([
      [0x12, 0x77],
      [0x13, 0x7C],
      [0x14, 0x39],
      [0x15, 0x5E],
    ]);
  });
});
