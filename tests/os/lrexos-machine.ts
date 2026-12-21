// LrexOS（os/lrexos/）のヘッドレスの結合テストの助け（docs/architecture.md S4b-3 (e)）。
//
// 取り込んだ成果物を src/roms/lrexos/ の部品として読み、src/ui/model/lrexos-kit.ts で組み立てて、lrexos モードの
// ボードに置く（作る順は S4b-4 (a): サービス → ボード → OS を置く）。コンソール（UART）から打ち、出てきた文字を読む。
//
// 入力待ちの見つけ方は、LrexOS のテストと同じ（LrexOS の tests/z80/machine.ts）: 入力を読む BIOS の関数
// （`bios_console_rx_ready`）の入口にブレークポイントを置き、そこで止まったときに、受信が空で Break も来ていなければ、
// OS が入力を待っている。番地は、os/lrexos/lrexos.noi から読む。

import { readFileSync } from 'node:fs';
import { Board, runBatch } from '../../src/core';
import type { HostFs } from '../../src/hostfs';
import { LREXOS_PARTS } from '../../src/roms/lrexos';
import { buildLrexosKit } from '../../src/ui/model/lrexos-kit';
import type { LrexosKit } from '../../src/ui/model/lrexos-kit';

/** 起動の後と、コマンドの後のプロンプト（ルートにいるとき）。 */
export const PROMPT = 'lrex:/$ ';

/** 1 回の `runBatch` で進める T ステートの数（4 MHz の 1 フレームほど）。 */
const SLICE_T_STATES = 66_000;

/** 入力待ちになるまでに進めてよい T ステートの数の上限（4 MHz で 50 秒ぶん）。 */
const DEFAULT_LIMIT_T_STATES = 200_000_000;

/** os/lrexos/ のファイルを、文字として読む。 */
export function readLrexosFile(name: string): string {
  return readFileSync(new URL(`../../os/lrexos/${name}`, import.meta.url), 'utf8');
}

/** 記号の一覧（os/lrexos/lrexos.noi）から、名前 → 番地。 */
export function readLrexosSymbols(): ReadonlyMap<string, number> {
  const symbols = new Map<string, number>();
  for (const line of readLrexosFile('lrexos.noi').split('\n')) {
    const match = /^DEF (\S+) 0x([0-9A-Fa-f]+)$/.exec(line.trim());
    if (match?.[1] !== undefined && match[2] !== undefined) {
      symbols.set(match[1], Number.parseInt(match[2], 16));
    }
  }
  return symbols;
}

/** 入力を読む BIOS の関数の入口（`_bios_console_rx_ready`）。 */
export function consoleWaitAddress(): number {
  const address = readLrexosSymbols().get('_bios_console_rx_ready');
  if (address === undefined) {
    throw new Error('_bios_console_rx_ready is not in os/lrexos/lrexos.noi');
  }
  return address;
}

let cachedKit: LrexosKit | undefined;

/** 取り込んだ部品を組み立てたもの（テストの間、1 つを使い回す。サービスとバイト列は、呼ぶたびに新しい）。 */
export function lrexosKit(): LrexosKit {
  cachedKit ??= buildLrexosKit(LREXOS_PARTS);
  return cachedKit;
}

/** 改行を LF にそろえる。 */
export function lf(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

export interface LrexosMachineOptions {
  /** つなぐ HostFS。省くと、部品の初期 FS のサービス。`'none'` は、HostFS をつながない。 */
  readonly hostFs?: HostFs | 'none';
}

/** OS を置いたボードと、コンソール。 */
export class LrexosMachine {
  readonly kit = lrexosKit();
  readonly board: Board;
  /** ボードにつないだ HostFS（ホストの側の入口）。つながないボードでは undefined。 */
  readonly fs: HostFs | undefined;
  /** これまでに出てきた文字のすべて（そのまま。改行は CR LF）。 */
  output = '';
  private readonly waitAddress = consoleWaitAddress();

  constructor(options: LrexosMachineOptions = {}) {
    if (options.hostFs === 'none') {
      this.fs = undefined;
      this.board = new Board({ mode: 'lrexos' });
    } else {
      this.fs = options.hostFs ?? this.kit.createHostFs();
      this.board = new Board({ mode: 'lrexos', hostFs: this.fs });
    }
    this.board.history.setRecording(false);
    this.board.loadProgram(this.kit.os);
  }

  /**
   * コンソールの入力を待つところまで走らせ、その間に出てきた文字を返す（改行は LF にそろえる）。
   *
   * @throws 上限まで走らせても入力待ちにならない場合と、CPU が止まった・実装していない命令に着いた場合。
   */
  run(limit = DEFAULT_LIMIT_T_STATES): string {
    const breakpoints = new Set([this.waitAddress]);
    let text = '';
    let first = true;
    for (let spent = 0; spent < limit; ) {
      const summary = runBatch(this.board, { maxTStates: SLICE_T_STATES, breakpoints, ignoreBreakpointAtStart: first });
      first = false;
      spent += summary.tStates;
      text += String.fromCharCode(...this.board.uart.takeOutput());
      if (summary.stopReason === 'halted' || summary.stopReason === 'waiting' || summary.stopReason === 'unimplemented') {
        this.output += text;
        throw new Error(`The CPU stopped (${summary.stopReason}). Output so far: ${JSON.stringify(text)}`);
      }
      if (this.board.cpu.pc === this.waitAddress) {
        const uart = this.board.uart.getState();
        if (uart.rxCount === 0 && !uart.breakDetected) {
          this.output += text;
          return lf(text);
        }
        first = true; // 読むものがある: この入口は飛ばして、読ませる
      }
    }
    this.output += text;
    throw new Error(`The OS did not come back to the console input. Output so far: ${JSON.stringify(text)}`);
  }

  /** 文字を打って（UART の受信へ入れて）、入力待ちに戻るまでに出てきた文字を返す。 */
  type(text: string): string {
    const accepted = this.board.uart.receive(Array.from(text, (character) => character.charCodeAt(0)));
    if (accepted !== text.length) {
      throw new Error(`The UART took only ${accepted} of ${text.length} characters`);
    }
    return this.run();
  }

  /** 1 行を打つ（終わりに CR）。エコーを含む出力を返す。 */
  line(text: string): string {
    return this.type(`${text}\r`);
  }

  /** Reset（S4b-4 (b)）: OS を置き直して、コールドブートの入口から始める。HostFS のファイルは残る。 */
  reset(): void {
    this.board.loadProgram(this.kit.os);
  }
}
