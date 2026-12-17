import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Board, getDE } from '../../src/core';
import type { CpuState, StepResult } from '../../src/core';
import { parseIntelHex } from '../../src/loader';
import type { IntelHexProgram } from '../../src/loader';

// BSP の関数を、ビルド済みの .ihx の中で直接呼ぶ（docs/architecture.md S2c1-8 の BSP、S2c1-12）。
// サンプルの実行では通らない値（putchar の int の上位バイト、7 セグの DP と各桁）を確かめる。
//
// 関数の番地は、リンカの記号の一覧（examples/*.noi。.ihx と一緒に作り直す）から名前で読む。
// 呼び出しの規約は SDCC の既定（__sdcccall(1)）: 16 ビットの引数 1 つは HL、8 ビットの引数 2 つは A と L、
// 16 ビットの戻り値は DE。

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

/** `.noi` の `DEF 名前 0x番地` の行（名前と番地。並びのまま）。 */
function readSymbols(name: string): [string, number][] {
  return Array.from(readExample(`${name}.noi`).matchAll(/^DEF (\S+) 0x([0-9A-F]+)$/gm), ([, symbolName, value]) => [
    symbolName ?? '',
    Number.parseInt(value ?? '', 16),
  ]);
}

const HELLO_SYMBOLS = new Map(readSymbols('hello'));

function symbol(name: string): number {
  const address = HELLO_SYMBOLS.get(name);
  if (address === undefined) {
    throw new Error(`hello.noi に ${name} が無い`);
  }
  return address;
}

/** BSP の関数（z80lens.c）と、起動コードが呼ぶもの。どちらのサンプルにもある。 */
const FUNCTIONS = ['_putchar', '_getchar', '_uart_print', '_seg_write', '_seg_hex16', '_main', 'gsinit'];

/** 戻り先（RAM。`HALT` だけを置く）。起動コードの `HALT` と違う番地にし、`RET` で正しく戻ったことを見分ける。 */
const RETURN_TO = 0x8000;
/** 呼ぶときのスタックの位置（戻り先を積んだ後）。RAM の終わりから離し、`SP` が 0 へ回り込む形と分ける。 */
const STACK = 0x8FFE;
/** 引数でないレジスタに入れておく値（関数が、使う前に決めるべきレジスタを決めているかを見る）。 */
const NOISE: Partial<CpuState> = { A: 0x5A, B: 0xB1, C: 0xC2, D: 0xAA, E: 0xEE, H: 0x3C, L: 0xC3 };
/** 1 回の呼び出しの命令数の上限（どの関数も、ずっと少ない命令で戻る）。 */
const MAX_STEPS = 1_000;

function helloBoard(): Board {
  const board = new Board({ historyCapacity: 1 });
  board.loadProgram(loadExample('hello'));
  return board;
}

interface Call {
  readonly steps: readonly StepResult[];
  /** DE（16 ビットの戻り値）。 */
  readonly returned: number;
}

/**
 * `name` の関数を、レジスタで引数を渡して呼ぶ。戻り先 `RETURN_TO` を積んで走らせ、そこの `HALT` で止まること
 * （`PC` は `HALT` の次）と、`SP` が積む前に戻ったことを確かめる。
 */
function call(board: Board, name: string, registers: Partial<CpuState>): Call {
  board.memory.load(RETURN_TO, Uint8Array.of(0x76));
  board.memory.load(STACK, Uint8Array.of(RETURN_TO & 0xFF, RETURN_TO >> 8));
  board.cpu.setState({ ...NOISE, ...registers, PC: symbol(name), SP: STACK, halted: false });
  const steps: StepResult[] = [];
  for (let count = 0; count < MAX_STEPS && !board.cpu.halted; count++) {
    steps.push(board.step());
  }
  const state = board.cpu.getState();
  expect(state.halted).toBe(true);
  expect(state.PC).toBe(RETURN_TO + 1);
  expect(state.SP).toBe(STACK + 2);
  return { steps, returned: getDE(state) };
}

function outs(steps: readonly StepResult[]): [number, number][] {
  return steps.flatMap((step) =>
    step.ioEvents.filter((event) => event.direction === 'out').map((event): [number, number] => [event.port, event.value]),
  );
}

describe.each(['hello', 'counter'])('記号の一覧（%s.noi）', (name) => {
  it('.ihx と組になっている（LOAD の行、起動コードの CALL の行き先が gsinit と main）', () => {
    expect(readExample(`${name}.noi`)).toContain(`\nLOAD examples/${name}.ihx\n`);
    const symbols = new Map(readSymbols(name));
    const board = new Board({ historyCapacity: 1 });
    board.loadProgram(loadExample(name));
    const callTarget = (address: number): number[] => [
      board.memory.peek(address),
      board.memory.peek(address + 1) | (board.memory.peek(address + 2) << 8),
    ];
    expect(callTarget(0x0004)).toEqual([0xCD, symbols.get('gsinit')]);
    expect(callTarget(0x0007)).toEqual([0xCD, symbols.get('_main')]);
  });

  it('BSP の関数の記号が 1 つずつあり、番地は HEX のデータ（ROM）の中', () => {
    const symbols = readSymbols(name);
    const { segments } = loadExample(name);
    for (const functionName of FUNCTIONS) {
      const found = symbols.filter(([symbolName]) => symbolName === functionName);
      expect(found, functionName).toHaveLength(1);
      const address = found[0]?.[1] ?? -1;
      expect(address, functionName).toBeLessThan(0x4000);
      expect(
        segments.some((segment) => segment.address <= address && address < segment.address + segment.bytes.length),
        functionName,
      ).toBe(true);
    }
  });
});

describe('putchar（unsigned char に直してから送り、直した値を返す。S2c1-12 の M-1）', () => {
  it.each<[string, number, number[], number]>([
    ['0x0041', 0x0041, [0x41], 0x41],
    ['0x000A', 0x000A, [0x0D, 0x0A], 0x0A],
    ['0x000D', 0x000D, [0x0D], 0x0D],
    ['0x010A', 0x010A, [0x0D, 0x0A], 0x0A],
    ['0x0100', 0x0100, [0x00], 0x00],
    ['0xFFFF（-1）', 0xFFFF, [0xFF], 0xFF],
  ])('putchar(%s)', (_label, argument, sent, returned) => {
    const board = helloBoard();
    const result = call(board, '_putchar', { H: argument >> 8, L: argument & 0xFF });
    expect(board.uart.takeOutput()).toEqual(sent);
    // -1（0xFFFF）を送っても、EOF（-1）でなく 255 を返す。
    expect(result.returned).toBe(returned);
  });
});

describe('getchar', () => {
  it('受けたバイトを 0〜255 で返し（0xFF でも EOF にしない。上位バイトは 0）、1 バイトだけ取る', () => {
    const board = helloBoard();
    board.uart.receive([0xFF, 0x00]);
    expect(call(board, '_getchar', {}).returned).toBe(0x00FF);
    expect(board.uart.getState().rxCount).toBe(1);
    expect(call(board, '_getchar', {}).returned).toBe(0x0000);
    expect(board.uart.getState().rxCount).toBe(0);
  });
});

describe('uart_print', () => {
  it('0 の前までを putchar で送る（\'\\n\' は CR LF、0x80 からのバイトもそのまま）', () => {
    const board = helloBoard();
    const TEXT = 0x9000;
    board.memory.load(TEXT, Uint8Array.of(0x41, 0x0A, 0x42, 0xFF, 0x80, 0x00, 0x43));
    call(board, '_uart_print', { H: TEXT >> 8, L: TEXT & 0xFF });
    expect(board.uart.takeOutput()).toEqual([0x41, 0x0D, 0x0A, 0x42, 0xFF, 0x80]);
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
