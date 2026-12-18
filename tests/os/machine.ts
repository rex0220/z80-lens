// Z80 Lens DOS（os/cpm/）のテストの助け: ビルド済みのイメージを CP/M モードのボードに載せて、
// コンソール（UART）から打ち、出てきた文字を読む（docs/architecture.md S3b-10）。

import { readFileSync } from 'node:fs';
import { createAsm80Adapter } from '../../src/assembler';
import { Board, runBatch } from '../../src/core';
import type { DiskController, ProgramImage } from '../../src/core';
import { parseIntelHex } from '../../src/loader';

/** OS の先頭の番地（TPA の上の端。os/cpm/Makefile の OS_BASE）。 */
export const OS_BASE = 0xD000;

/** OS の変数の先頭の番地（os/cpm/Makefile の OS_DATA）。 */
export const OS_DATA = 0xF800;

/** コールドブートの入口（BIOS の入口の並びの先頭）。 */
export const OS_ENTRY = OS_BASE + 3;

/** プログラムを置く番地（TPA の先頭）。 */
export const TPA = 0x0100;

/** `exec` がプログラムに渡すスタック（TPA の上の端のすぐ下。戻り先を 1 つ積む）。 */
const PROGRAM_STACK = OS_BASE - 2;

/**
 * アセンブリを、0x0100 から置く `.COM` のバイト列にする（このプロジェクトのアセンブラを使う）。
 * 先頭に `ORG 0x0100` と、BDOS の入口の名前を足す。
 */
export async function assembleCom(source: string): Promise<Uint8Array> {
  const result = await createAsm80Adapter().assemble(`BDOS:   EQU  0x0005\n        ORG  0x0100\n${source}`);
  if (!result.ok) {
    throw new Error(`assemble failed: ${JSON.stringify(result.errors)}`);
  }
  const { segments } = result.program;
  const end = Math.max(...segments.map((segment) => segment.address + segment.bytes.length));
  const bytes = new Uint8Array(end - TPA);
  for (const segment of segments) {
    bytes.set(Array.from(segment.bytes), segment.address - TPA);
  }
  return bytes;
}

/** 文字列を、1 文字 1 バイトのバイト列に。 */
export function bytesOf(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

/** `NAME.EXT` を、FCB の 11 文字（空白で埋めた名前 8 + 拡張子 3）に。 */
export function fcbName(name: string): string {
  const [base = '', extension = ''] = name.split('.');
  return base.padEnd(8, ' ') + extension.padEnd(3, ' ');
}

/** 1 回の `runBatch` で進める T ステートの数（4 MHz の 1 フレームほど）。 */
const SLICE_T_STATES = 66_000;

/** 入力待ちになるまでに進めてよい T ステートの数の上限（4 MHz で 60 秒ぶん）。 */
const DEFAULT_LIMIT_T_STATES = 240_000_000;

export function readBuilt(name: string): string {
  return readFileSync(new URL(`../../os/cpm/build/${name}`, import.meta.url), 'utf8');
}

/** リンカの記号の一覧（`.noi`）から、名前 → 番地。 */
export function readSymbols(name = 'zlos.noi'): ReadonlyMap<string, number> {
  const symbols = new Map<string, number>();
  for (const line of readBuilt(name).split('\n')) {
    const match = /^DEF (\S+) 0x([0-9A-F]+)$/.exec(line.trim());
    if (match?.[1] !== undefined && match[2] !== undefined) {
      symbols.set(match[1], Number.parseInt(match[2], 16));
    }
  }
  return symbols;
}

export function symbol(symbols: ReadonlyMap<string, number>, name: string): number {
  const value = symbols.get(name);
  if (value === undefined) {
    throw new Error(`Symbol ${name} is not in the list`);
  }
  return value;
}

/**
 * ビルド済みのサンプル（`hello.ihx` など。0x0100 から）を、`.COM` のバイト列にする。
 *
 * @throws 0x0100 から始まるひと続きでない場合。
 */
export function loadCom(name: string): Uint8Array {
  const result = parseIntelHex(readBuilt(name));
  if (!result.ok) {
    throw new Error(`${name}: ${result.error.kind}`);
  }
  const { segments } = result.program;
  const [segment] = segments;
  if (segments.length !== 1 || segment === undefined || segment.address !== TPA) {
    throw new Error(`${name}: not a single segment from 0x0100`);
  }
  return Uint8Array.from(segment.bytes);
}

/** ビルド済みの OS のイメージ（入口は、コールドブート）。 */
export function loadOsImage(): ProgramImage {
  const result = parseIntelHex(readBuilt('zlos.ihx'));
  if (!result.ok) {
    throw new Error(`zlos.ihx: ${result.error.kind}`);
  }
  return { segments: result.program.segments, entry: OS_ENTRY };
}

/** OS を載せたボードと、コンソール。 */
export class Machine {
  readonly board = new Board({ mode: 'cpm', historyCapacity: 1 });
  /** これまでに出てきた文字のすべて。 */
  output = '';
  private readonly waitStart: number;
  private readonly waitEnd: number;

  /**
   * @param fill OS を置く前に、RAM を埋める値（でたらめな中身の RAM から起動できることを見る）。
   */
  constructor(fill = 0x00) {
    const symbols = readSymbols();
    this.waitStart = symbol(symbols, '_con_in');
    this.waitEnd = symbol(symbols, '_con_in_end');
    this.board.history.setRecording(false);
    this.board.loadProgram(loadOsImage());
    if (fill !== 0x00) {
      const image = loadOsImage();
      this.board.memory.load(0x0000, new Uint8Array(0x10000).fill(fill));
      for (const segment of image.segments) {
        this.board.memory.load(segment.address, segment.bytes);
      }
    }
  }

  get disk(): DiskController {
    const { disk } = this.board;
    if (disk === undefined) {
      throw new Error('The board has no disk');
    }
    return disk;
  }

  /** コンソールの入力を待っているか（入力を待つ輪の中にいて、受信が空）。 */
  get waiting(): boolean {
    const { PC } = this.board.cpu.getState();
    return PC >= this.waitStart && PC < this.waitEnd && this.board.uart.getState().rxCount === 0;
  }

  /**
   * コンソールの入力を待つところまで走らせ、その間に出てきた文字を返す。
   *
   * @throws 上限まで走らせても、入力待ちにならない場合。
   */
  run(limit = DEFAULT_LIMIT_T_STATES): string {
    let text = '';
    for (let spent = 0; spent < limit; spent += SLICE_T_STATES) {
      runBatch(this.board, { maxTStates: SLICE_T_STATES });
      text += String.fromCharCode(...this.board.uart.takeOutput());
      if (this.waiting) {
        this.output += text;
        return text;
      }
    }
    this.output += text;
    throw new Error(`The OS did not come back to the console input. Output so far: ${JSON.stringify(text)}`);
  }

  /** 文字を打って（UART の受信へ入れて）、入力待ちに戻るまでに出てきた文字を返す。 */
  type(text: string): string {
    const accepted = this.board.uart.receive([...text].map((character) => character.charCodeAt(0)));
    if (accepted !== text.length) {
      throw new Error(`The UART took only ${accepted} of ${text.length} characters`);
    }
    return this.run();
  }

  /** 1 行を打つ（終わりに CR）。 */
  line(text: string): string {
    return this.type(`${text}\r`);
  }

  /**
   * TPA（0x0100）にプログラムを置いて、呼ぶ（CCP が .COM を呼ぶのと同じに、戻り先を 1 つ積んだスタックを渡す）。
   * プログラムが終わって（`RET`・`JP 0`・BDOS 0）、コンソールの入力待ちに戻るまでに出てきた文字を返す。
   * プログラムが入力を待つなら、そこで戻る（続きは `type`）。
   */
  exec(program: Uint8Array, stack = PROGRAM_STACK): string {
    this.board.memory.load(TPA, program);
    // 戻り先は 0x0000（ウォームブートへの JP）。
    this.board.memory.load(stack, [0x00, 0x00]);
    this.board.cpu.setState({ PC: TPA, SP: stack });
    return this.run();
  }

  peek(address: number, length: number): number[] {
    return Array.from({ length }, (_, offset) => this.board.memory.peek((address + offset) & 0xFFFF));
  }

  word(address: number): number {
    return this.board.memory.peek(address) | (this.board.memory.peek((address + 1) & 0xFFFF) << 8);
  }
}
