import { describe, expect, it } from 'vitest';
import { createAsm80Adapter, disassembleRange } from '../../src/assembler';
import type { AssembledProgram } from '../../src/assembler';
import {
  Board,
  FLAG_C,
  FLAG_H,
  FLAG_N,
  FLAG_PV,
  FLAG_S,
  FLAG_Z,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  SEGMENT_A,
  SEGMENT_B,
  SEGMENT_C,
  SEGMENT_D,
  SEGMENT_E,
  SEGMENT_F,
  SEGMENT_G,
  getBC,
  getDE,
  getHL,
  runBatch,
} from '../../src/core';
import type { StepResult } from '../../src/core';
import { SAMPLE_PROGRAMS } from '../../src/roms/samples';
import type { SampleProgram } from '../../src/roms/samples';

// プリセットのサンプル（docs/architecture.md P2-7）を、画面なしで
// 「アセンブル → ボードへ配置 → 実行」して、説明どおりに動くことを確かめる。
//
// 無限ループのサンプルがあるので、実行はすべて命令数の上限つきで行う。

const assembler = createAsm80Adapter();

const ROM_END = 0x4000;

const EXPECTED_IDS = [
  'led-counter',
  'dip-to-led',
  'arithmetic-flags',
  'uart-hello',
  'uart-echo',
  'stack-subroutine',
  'seven-segment-counter',
  'shadow-registers',
  'uart-echo-interrupt',
  'star-catch',
];

/** `HALT` で終わるサンプル。それ以外は止まらずにまわり続けるか、割り込みを待つ。 */
const HALTING_IDS = new Set([
  'arithmetic-flags',
  'uart-hello',
  'stack-subroutine',
  'shadow-registers',
]);

/** 入力が無ければ、`HALT` で割り込みを待つサンプル（`IFF1` が 1 のまま停止する）。 */
const WAITING_IDS = new Set(['uart-echo-interrupt']);

function sampleById(id: string): SampleProgram {
  const sample = SAMPLE_PROGRAMS.find((candidate) => candidate.id === id);
  if (sample === undefined) {
    throw new Error(`No such sample: ${id}`);
  }
  return sample;
}

async function assembleSource(source: string): Promise<AssembledProgram> {
  const result = await assembler.assemble(source);
  if (!result.ok) {
    const errors = result.errors.map(({ line, message }) => `line ${line}: ${message}`);
    throw new Error(`Assemble failed: ${errors.join(' / ')}`);
  }
  return result.program;
}

/** ボードと、そこに載せたプログラム、ソースの行。 */
interface Machine {
  readonly board: Board;
  readonly program: AssembledProgram;
  readonly lines: readonly string[];
}

async function bootSource(source: string): Promise<Machine> {
  const program = await assembleSource(source);
  const board = new Board();
  board.loadProgram({ segments: program.segments, entry: program.entry });
  return { board, program, lines: source.split('\n') };
}

function boot(id: string): Promise<Machine> {
  return bootSource(sampleById(id).source);
}

/** アドレス `pc` の命令が書かれた、ソースの行。命令の先頭でなければ例外。 */
function sourceLineAt(machine: Machine, pc: number): string {
  const entry = machine.program.sourceMap.entryAt(pc);
  if (entry === undefined || entry.address !== pc || entry.kind !== 'code') {
    throw new Error(`PC 0x${pc.toString(16)} is not at the start of an instruction line`);
  }
  return machine.lines[entry.line - 1] ?? '';
}

/**
 * 1 命令だけ進める。次の 2 つを必ず確かめるので、サンプルごとのテストはこれを通して実行する。
 *
 * - PC が、ソースの「命令」の行の先頭を指している（データや命令の途中を実行していない）
 * - 未実装の命令に当たらない
 */
function stepChecked(machine: Machine): { result: StepResult; line: string } {
  const line = sourceLineAt(machine, machine.board.cpu.pc);
  const result = machine.board.step();
  if (result.status === 'unimplemented') {
    throw new Error(`Unimplemented instruction at 0x${result.pc.toString(16)}: ${line}`);
  }
  return { result, line };
}

/** 最大 `maxSteps` 命令まで進める。`HALT` を実行したら、そこでやめる。実行した命令数を返す。 */
function run(machine: Machine, maxSteps: number): number {
  let steps = 0;
  while (steps < maxSteps && !machine.board.cpu.halted) {
    stepChecked(machine);
    steps++;
  }
  return steps;
}

/** ソースの行が `pattern` に合う命令を実行し終えるまで進める。`maxSteps` で見つからなければ例外。 */
function runThrough(machine: Machine, pattern: RegExp, maxSteps = 1000): StepResult {
  for (let steps = 0; steps < maxSteps && !machine.board.cpu.halted; steps++) {
    const { result, line } = stepChecked(machine);
    if (pattern.test(line)) {
      return result;
    }
  }
  throw new Error(`No instruction line matching ${pattern} was executed`);
}

/** ポートへの出力 1 回と、それが何命令目だったか（1 始まり）、そこまでの T ステート数の合計。 */
interface Output {
  readonly value: number;
  readonly step: number;
  readonly tStates: number;
}

/** `port` への出力を `count` 回ぶん集める。`maxSteps` までに集まらなければ、集まった分だけ返す。 */
function collectOutputs(machine: Machine, port: number, count: number, maxSteps: number): Output[] {
  const outputs: Output[] = [];
  let tStates = 0;
  for (let step = 1; step <= maxSteps && outputs.length < count; step++) {
    const { result } = stepChecked(machine);
    tStates += result.tStates;
    for (const event of result.ioEvents) {
      if (event.direction === 'out' && event.port === port) {
        outputs.push({ value: event.value, step, tStates });
      }
    }
  }
  return outputs;
}

/** となり合う出力の間隔。`key` で、命令数か T ステート数かを選ぶ。 */
function intervalsOf(outputs: readonly Output[], key: 'step' | 'tStates'): number[] {
  return outputs.slice(1).map((output, index) => output[key] - (outputs[index]?.[key] ?? 0));
}

/** ソースの行から、コメントを除いた部分（サンプルは文字列の中に `;` を書かない）。 */
function codePart(line: string): string {
  return line.split(';')[0] ?? '';
}

/** UART に送られた文字を引き取って、文字列にする。 */
function takeText(board: Board): string {
  return String.fromCharCode(...board.uart.takeOutput());
}

function bytesOf(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

// ---------------------------------------------------------------------------
// 一覧
// ---------------------------------------------------------------------------

describe('サンプルの一覧', () => {
  it('設計書の 10 本（Phase 2 の 8 本、Phase 4 の割り込みの 1 本、Stage 3a のゲームの 1 本）が、決めた順に並んでいる', () => {
    expect(SAMPLE_PROGRAMS.map(({ id }) => id)).toEqual(EXPECTED_IDS);
  });

  it('id と表示名に重複が無い', () => {
    expect(new Set(SAMPLE_PROGRAMS.map(({ id }) => id)).size).toBe(SAMPLE_PROGRAMS.length);
    expect(new Set(SAMPLE_PROGRAMS.map(({ title }) => title)).size).toBe(SAMPLE_PROGRAMS.length);
  });

  it('一覧は書き換えられない', () => {
    expect(Object.isFrozen(SAMPLE_PROGRAMS)).toBe(true);
  });

  it('止まるサンプルと待つサンプルの一覧（このテストの前提）が、実在する id だけでできていて、重ならない', () => {
    for (const id of [...HALTING_IDS, ...WAITING_IDS]) {
      expect(EXPECTED_IDS).toContain(id);
    }
    expect([...HALTING_IDS].filter((id) => WAITING_IDS.has(id))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 全サンプルに共通の検査
// ---------------------------------------------------------------------------

describe.each(SAMPLE_PROGRAMS.map((sample) => [sample.id, sample] as const))(
  'サンプル %s（共通の検査）',
  (id, sample) => {
    it('id は英小文字・数字・ハイフンだけ', () => {
      expect(sample.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    });

    it('表示名と説明が、日英ともにある（日本語の説明は「。」、英語は「.」で終わる）', () => {
      for (const lang of ['en', 'ja'] as const) {
        expect(sample.title[lang].trim()).toBe(sample.title[lang]);
        expect(sample.title[lang].length).toBeGreaterThan(0);
        expect(sample.description[lang].trim()).toBe(sample.description[lang]);
        expect(sample.description[lang].length).toBeGreaterThan(10);
      }
      expect(sample.description.ja.endsWith('。')).toBe(true);
      expect(sample.description.en.endsWith('.')).toBe(true);
      expect(sample.title.en).not.toBe(sample.title.ja);
      expect(`${sample.title.en} ${sample.description.en}`).toMatch(/^[\x20-\x7e]+$/);
    });

    it('ソースの 1 行目は、英語の表示名を書いたコメント', () => {
      expect(sample.source.split('\n')[0]).toBe(`; ${sample.title.en}`);
    });

    it('ソースは ASCII の文字だけ（コメントは英語）。1 行は 100 文字まで（エディタで横に送らずに読めるように）', () => {
      const lines = sample.source.split('\n');
      expect(lines.filter((line) => !/^[\x20-\x7e]*$/.test(line))).toEqual([]);
      expect(lines.filter((line) => line.length > 100)).toEqual([]);
    });

    it('ソースの書式がそろっている（LF、タブなし、行末の空白なし、末尾は改行 1 つ）', () => {
      expect(sample.source).not.toContain('\r');
      expect(sample.source).not.toContain('\t');
      expect(sample.source.split('\n').filter((line) => /\s$/.test(line))).toEqual([]);
      expect(sample.source.endsWith('\n')).toBe(true);
      expect(sample.source.endsWith('\n\n')).toBe(false);
    });

    it('ポート番号は EQU で付けた名前で書く（IN / OUT に数値を直接書かない）', () => {
      const ioLines = sample.source
        .split('\n')
        .map(codePart)
        .filter((code) => /\s(IN|OUT)\s/.test(code));
      expect(ioLines.filter((code) => !/\((?!C\))[A-Z][A-Z0-9_]*\)/.test(code))).toEqual([]);
    });

    it('スタックを使うサンプルだけが、最初の命令で SP を 0x0000 にする', async () => {
      const machine = await bootSource(sample.source);
      const usesStack = sample.source
        .split('\n')
        .some((line) => /\s(CALL|PUSH|POP|RET|RST)\b/.test(codePart(line)));
      const firstInstruction = codePart(sourceLineAt(machine, machine.board.entry));
      expect(/\sLD\s+SP,0x0000\s*$/.test(firstInstruction)).toBe(usesStack);
      if (!usesStack) {
        run(machine, 3000);
        expect(machine.board.cpu.getState().SP).toBe(0xFFFF);
      }
    });

    it('アセンブルが通る', async () => {
      const result = await assembler.assemble(sample.source);
      expect(result).toMatchObject({ ok: true });
    });

    it('0x0000 から始まり、出力するバイトはすべて ROM（0x0000〜0x3FFF）に収まる', async () => {
      const program = await assembleSource(sample.source);
      expect(program.entry).toBe(0x0000);
      expect(program.segments.length).toBeGreaterThan(0);
      expect(program.segments[0]?.address).toBe(0x0000);
      for (const segment of program.segments) {
        expect(segment.address + segment.bytes.length).toBeLessThanOrEqual(ROM_END);
      }
    });

    it('命令の行は、どれも実装済みの命令（未実装のオペコードやプレフィックスを含まない）', async () => {
      const machine = await bootSource(sample.source);
      const peek = (address: number): number => machine.board.memory.peek(address);
      const { sourceMap } = machine.program;
      const codeEntries = sourceMap.entries.filter(({ kind }) => kind === 'code');
      expect(codeEntries.length).toBeGreaterThan(0);

      const notInstructions = codeEntries.flatMap((entry) => {
        const lines = disassembleRange(peek, entry.address, entry.address + entry.length, {
          sourceMap,
        });
        const isOneInstruction = lines.length === 1 && lines[0]?.kind === 'instruction';
        return isOneInstruction ? [] : [`line ${entry.line}: ${machine.lines[entry.line - 1]}`];
      });
      expect(notInstructions).toEqual([]);
    });

    it('20,000 命令まで実行しても、未実装の命令で止まらない', async () => {
      const machine = await bootSource(sample.source);
      const summary = runBatch(machine.board, { maxSteps: 20_000 });
      const expected = HALTING_IDS.has(id) ? 'halted' : WAITING_IDS.has(id) ? 'waiting' : 'limit';
      expect(summary.stopReason).toBe(expected);
      if (expected !== 'limit') {
        expect(summary.steps).toBeLessThan(1000);
      }
    });

    it('実行中の PC は、いつもソースの「命令」の行の先頭にある', async () => {
      const machine = await bootSource(sample.source);
      // stepChecked が、1 命令ごとに PC の位置を確かめる。
      const steps = run(machine, 3000);
      expect(steps).toBeGreaterThan(0);
      expect(machine.board.cpu.halted).toBe(HALTING_IDS.has(id) || WAITING_IDS.has(id));
      // 停止したときに割り込みで起きられるのは、待つサンプルだけ
      expect(machine.board.cpu.iff1).toBe(WAITING_IDS.has(id));
    });

    it('リセットすると、最初から同じ動きをする', async () => {
      const machine = await bootSource(sample.source);
      const trace = (): number[] => {
        const pcs: number[] = [];
        for (let step = 0; step < 300 && !machine.board.cpu.halted; step++) {
          pcs.push(stepChecked(machine).result.pc);
        }
        return pcs;
      };
      const first = trace();
      machine.board.reset();
      expect(trace()).toEqual(first);
    });
  },
);

// ---------------------------------------------------------------------------
// LED カウンタ
// ---------------------------------------------------------------------------

describe('LED カウンタ', () => {
  it('LED に 0 から順に出し、0xFF の次は 0x00 に戻る', async () => {
    const machine = await boot('led-counter');
    const outputs = collectOutputs(machine, PORT_LED, 300, 20_000);
    expect(outputs.map(({ value }) => value)).toEqual(
      Array.from({ length: 300 }, (_, index) => index & 0xFF),
    );
    expect(machine.board.leds.value).toBe(299 & 0xFF);
  });

  it('数が 1 つ進むのに 26 命令かかる（100 inst/s で 1 秒に 4 回ほど、というコメントの根拠）', async () => {
    const machine = await boot('led-counter');
    const outputs = collectOutputs(machine, PORT_LED, 5, 1000);
    expect(intervalsOf(outputs, 'step')).toEqual([26, 26, 26, 26]);
    expect(100 / 26).toBeGreaterThan(3.5);
    expect(100 / 26).toBeLessThan(4.5);
  });

  it('T ステートでは 1 つ進むのに 316（4MHz では 1 秒に約 12,700 回で、速すぎる。設計書 P2-7）', async () => {
    const machine = await boot('led-counter');
    const outputs = collectOutputs(machine, PORT_LED, 5, 1000);
    expect(intervalsOf(outputs, 'tStates')).toEqual([316, 316, 316, 316]);
    expect(Math.round(4_000_000 / 316 / 100) * 100).toBe(12_700);
  });

  it('DELAY を変えると、その分だけ待ち時間が変わる', async () => {
    const source = sampleById('led-counter').source.replace(/EQU  20 /, 'EQU  255');
    expect(source).not.toBe(sampleById('led-counter').source);
    const machine = await bootSource(source);
    const outputs = collectOutputs(machine, PORT_LED, 3, 2000);
    expect(outputs.map(({ step }) => step)).toEqual([3, 3 + 261, 3 + 261 * 2]);
  });

  it('ほかのデバイスには触らない', async () => {
    const machine = await boot('led-counter');
    run(machine, 3000);
    expect(machine.board.uart.takeOutput()).toEqual([]);
    expect(machine.board.sevenSegment.getState().digits).toEqual([0, 0, 0, 0]);
  });

  it('スタックは RAM の一番上の 2 バイトだけを使う', async () => {
    const machine = await boot('led-counter');
    let deepest = 0;
    for (let step = 0; step < 500; step++) {
      stepChecked(machine);
      const sp = machine.board.cpu.getState().SP;
      // 最初の命令（LD SP,0x0000）の後は、SP = 0x0000（空）か 0xFFFE（戻り先 1 つ）。
      deepest = Math.max(deepest, (0x10000 - sp) & 0xFFFF);
    }
    expect(deepest).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// DIP スイッチ → LED
// ---------------------------------------------------------------------------

describe('DIP スイッチ → LED', () => {
  /** 1 周は 7〜8 命令。スイッチを変えた直後の 1 周が古い値を出しても、2 周で必ず追いつく。 */
  const TWO_ROUNDS = 16;

  it('スイッチが全部 OFF なら、LED も全部消えている', async () => {
    const machine = await boot('dip-to-led');
    run(machine, TWO_ROUNDS);
    expect(machine.board.leds.value).toBe(0x00);
  });

  it('スイッチ 7 が OFF の 128 通りは、スイッチと同じ並びで点灯する', async () => {
    const machine = await boot('dip-to-led');
    for (let value = 0x00; value <= 0x7F; value++) {
      machine.board.dip.setValue(value);
      run(machine, TWO_ROUNDS);
      expect(machine.board.leds.value).toBe(value);
    }
  });

  it('スイッチ 7 が ON の 128 通りは、全ビットを反転して点灯する', async () => {
    const machine = await boot('dip-to-led');
    for (let value = 0x80; value <= 0xFF; value++) {
      machine.board.dip.setValue(value);
      run(machine, TWO_ROUNDS);
      expect(machine.board.leds.value).toBe(~value & 0xFF);
    }
  });

  it('実行中にスイッチを 1 つずつ切り替えると、LED が追いかける', async () => {
    const machine = await boot('dip-to-led');
    let expected = 0x00;
    for (const bit of [0, 3, 6, 3, 0, 6]) {
      machine.board.dip.toggle(bit);
      expected ^= 1 << bit;
      run(machine, TWO_ROUNDS);
      expect(machine.board.leds.value).toBe(expected);
    }
    machine.board.dip.toggle(7);
    run(machine, TWO_ROUNDS);
    expect(machine.board.leds.value).toBe(0x7F);
  });

  it('スイッチを 1 周に 1 回だけ読む', async () => {
    const machine = await boot('dip-to-led');
    machine.board.dip.setValue(0x85);
    let reads = 0;
    let writes = 0;
    for (let step = 0; step < 800; step++) {
      for (const event of stepChecked(machine).result.ioEvents) {
        if (event.direction === 'in') reads++;
        else writes++;
      }
    }
    // スイッチ 7 が ON なので 1 周 8 命令。800 命令でちょうど 100 周。
    expect(reads).toBe(100);
    expect(writes).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// 足し算・引き算とフラグ
// ---------------------------------------------------------------------------

describe('足し算・引き算とフラグ', () => {
  const DOCUMENTED_FLAGS = FLAG_S | FLAG_Z | FLAG_H | FLAG_PV | FLAG_N | FLAG_C;

  const FLAG_BY_NAME: Readonly<Record<string, number>> = {
    S: FLAG_S,
    Z: FLAG_Z,
    H: FLAG_H,
    'P/V': FLAG_PV,
    N: FLAG_N,
    C: FLAG_C,
  };

  /** 演算の行を実行した直後の A とフラグ（S Z H P/V N C だけ）を、実行した順に集める。 */
  async function runArithmetic(): Promise<{ line: string; a: number; flags: number }[]> {
    const machine = await boot('arithmetic-flags');
    const observed: { line: string; a: number; flags: number }[] = [];
    for (let step = 0; step < 100 && !machine.board.cpu.halted; step++) {
      const { line } = stepChecked(machine);
      if (/^\s+(ADD|SUB|CP)\s/.test(line)) {
        const { A, F } = machine.board.cpu.getState();
        observed.push({ line, a: A, flags: F & DOCUMENTED_FLAGS });
      }
    }
    return observed;
  }

  it('7 つの演算の結果とフラグ', async () => {
    const observed = await runArithmetic();
    expect(observed.map(({ a, flags }) => [a, flags])).toEqual([
      [0x80, FLAG_S | FLAG_H | FLAG_PV], // 0x7F + 0x01
      [0x00, FLAG_Z | FLAG_H | FLAG_C], // 0xFF + 0x01
      [0x0F, FLAG_H | FLAG_N], // 0x10 - 0x01
      [0xFF, FLAG_S | FLAG_H | FLAG_N | FLAG_C], // 0x05 - 0x06
      [0x42, FLAG_Z | FLAG_N], // CP 0x42（A は変わらない）
      [0x42, FLAG_S | FLAG_N | FLAG_C], // CP 0x50（A は変わらない）
      [0x46, 0], // 0x12 + 0x34
    ]);
  });

  it('コメントに書いた「X=1」が、実際に立つフラグと過不足なく一致する', async () => {
    const observed = await runArithmetic();
    expect(observed).toHaveLength(7);
    for (const { line, flags } of observed) {
      const comment = line.slice(line.indexOf(';'));
      const names = Array.from(comment.matchAll(/(P\/V|[SZHNC])=1/g), (match) => match[1] ?? '');
      const documented = names.reduce((bits, name) => bits | (FLAG_BY_NAME[name] ?? 0), 0);
      expect({ line, flags: documented }).toEqual({ line, flags });
    }
  });

  it('RAM には書け、ROM への書き込みは無視される', async () => {
    const machine = await boot('arithmetic-flags');
    const result = machine.program.symbols.get('RESULT');
    const fixed = machine.program.symbols.get('FIXED');
    expect(result).toBe(0x4000);
    expect(fixed).toBeLessThan(ROM_END);

    const toRam = runThrough(machine, /LD\s+\(RESULT\),A/);
    expect(toRam.memoryWrites).toEqual([
      { address: 0x4000, oldValue: 0x00, newValue: 0x46, status: 'written' },
    ]);

    const toRom = runThrough(machine, /LD\s+\(FIXED\),A/);
    expect(toRom.memoryWrites).toEqual([
      { address: fixed, oldValue: 0xAA, newValue: 0x46, status: 'rom-protected' },
    ]);

    run(machine, 100);
    expect(machine.board.cpu.halted).toBe(true);
    expect(machine.board.memory.peek(0x4000)).toBe(0x46);
    expect(machine.board.memory.peek(fixed ?? 0)).toBe(0xAA);
    expect(machine.board.leds.value).toBe(0x46);
    // 最後の LD A,(FIXED) は、書き換わっていない 0xAA を読む。
    expect(machine.board.cpu.getState().A).toBe(0xAA);
  });

  it('スタックを使わない（SP はリセット時のまま）', async () => {
    const machine = await boot('arithmetic-flags');
    run(machine, 100);
    expect(machine.board.cpu.getState().SP).toBe(0xFFFF);
  });
});

// ---------------------------------------------------------------------------
// UART へ文字列を出力
// ---------------------------------------------------------------------------

describe('UART へ文字列を出力', () => {
  it('文字列を送って止まる', async () => {
    const machine = await boot('uart-hello');
    const steps = run(machine, 1000);
    expect(machine.board.cpu.halted).toBe(true);
    expect(takeText(machine.board)).toBe('Hello, Z80 Lens!\r\n');
    // 1 文字につき 6 命令（18 文字）、最初の LD HL、終わりの LD / OR / JR Z / HALT。
    expect(steps).toBe(18 * 6 + 1 + 4);
  });

  it('終わりの 0 は送らない', async () => {
    const machine = await boot('uart-hello');
    run(machine, 1000);
    expect(machine.board.uart.takeOutput()).not.toContain(0x00);
  });

  it('HL は、終わりの 0 を指して止まる', async () => {
    const machine = await boot('uart-hello');
    run(machine, 1000);
    const message = machine.program.symbols.get('MESSAGE') ?? 0;
    const hl = getHL(machine.board.cpu.getState());
    expect(hl).toBe(message + 18);
    expect(machine.board.memory.peek(hl)).toBe(0x00);
  });

  it('文字列を空にすると、何も送らずに止まる', async () => {
    const source = sampleById('uart-hello').source.replace(/DB {3}"Hello.*\n/, 'DB   0\n');
    expect(source).not.toBe(sampleById('uart-hello').source);
    const machine = await bootSource(source);
    expect(run(machine, 1000)).toBe(5);
    expect(machine.board.cpu.halted).toBe(true);
    expect(machine.board.uart.takeOutput()).toEqual([]);
  });

  it('ほかのデバイスには触らない', async () => {
    const machine = await boot('uart-hello');
    run(machine, 1000);
    expect(machine.board.leds.value).toBe(0x00);
    expect(machine.board.sevenSegment.getState().digits).toEqual([0, 0, 0, 0]);
  });
});

// ---------------------------------------------------------------------------
// UART エコー
// ---------------------------------------------------------------------------

describe('UART エコー', () => {
  const GREETING = 'Type something. Ctrl+C to quit.\r\n';
  const BYE = '\r\nBye!\r\n';

  /** あいさつを送り終えて、入力を待っている状態にする。 */
  async function bootWaiting(): Promise<Machine> {
    const machine = await boot('uart-echo');
    run(machine, 1000);
    expect(takeText(machine.board)).toBe(GREETING);
    return machine;
  }

  it('最初にあいさつを送り、入力を待つ', async () => {
    const machine = await bootWaiting();
    expect(machine.board.cpu.halted).toBe(false);
  });

  it('入力が無いあいだは、何も送らずに待ち続ける', async () => {
    const machine = await bootWaiting();
    const wait = machine.program.symbols.get('WAIT') ?? 0;
    const quit = machine.program.symbols.get('QUIT') ?? 0;
    for (let step = 0; step < 2000; step++) {
      const { result } = stepChecked(machine);
      expect(result.pc).toBeGreaterThanOrEqual(wait);
      expect(result.pc).toBeLessThan(quit);
    }
    expect(machine.board.uart.takeOutput()).toEqual([]);
    expect(machine.board.cpu.halted).toBe(false);
  });

  it('打った文字をそのまま送り返す', async () => {
    const machine = await bootWaiting();
    machine.board.uart.receive(bytesOf('Hello'));
    run(machine, 500);
    expect(takeText(machine.board)).toBe('Hello');
    expect(machine.board.uart.getState().rxCount).toBe(0);
  });

  it('Enter（CR）には CR と LF を返す', async () => {
    const machine = await bootWaiting();
    machine.board.uart.receive(bytesOf('ab\rcd\r'));
    run(machine, 500);
    expect(takeText(machine.board)).toBe('ab\r\ncd\r\n');
  });

  it('LF だけが届いたときは、LF だけを返す', async () => {
    const machine = await bootWaiting();
    machine.board.uart.receive(bytesOf('a\nb'));
    run(machine, 500);
    expect(takeText(machine.board)).toBe('a\nb');
  });

  it('CR 以外の 255 通りのバイトは、どれもそのまま返す（Break を伴わない 0x03 を含む）', async () => {
    const machine = await bootWaiting();
    const bytes = Array.from({ length: 0x100 }, (_, value) => value).filter(
      (value) => value !== 0x0D,
    );
    machine.board.uart.receive(bytes);
    run(machine, 0x100 * 20);
    expect(machine.board.uart.takeOutput()).toEqual(bytes);
    expect(machine.board.cpu.halted).toBe(false);
  });

  it('1 文字ずつ、間をあけて届いても同じ', async () => {
    const machine = await bootWaiting();
    let echoed = '';
    for (const character of 'Z80\r') {
      machine.board.uart.receive(character.charCodeAt(0));
      run(machine, 37);
      echoed += takeText(machine.board);
    }
    expect(echoed).toBe('Z80\r\n');
  });

  it('Ctrl+C（Break）で、あいさつを送って止まる。0x03 は送り返さない', async () => {
    const machine = await bootWaiting();
    machine.board.uart.receive(bytesOf('ab'));
    run(machine, 200);
    machine.board.uart.sendBreak();
    run(machine, 1000);
    expect(takeText(machine.board)).toBe(`ab${BYE}`);
    expect(machine.board.cpu.halted).toBe(true);
  });

  it('終わるときに、Break の印と受信した文字を片付ける', async () => {
    const machine = await bootWaiting();
    machine.board.uart.sendBreak();
    run(machine, 1000);
    expect(machine.board.uart.getState()).toMatchObject({ breakDetected: false, rxCount: 0 });
  });

  it('Break より前に届いていて、まだ読んでいない文字は捨てる', async () => {
    const machine = await bootWaiting();
    machine.board.uart.receive(bytesOf('xyz'));
    machine.board.uart.sendBreak();
    run(machine, 1000);
    // Break の確認を先に行うので、溜まっていた文字は 1 つも送り返さない。
    expect(takeText(machine.board)).toBe(BYE);
    expect(machine.board.cpu.halted).toBe(true);
    expect(machine.board.uart.getState().rxCount).toBe(0);
  });

  it('1 フレームずつ runBatch で進めても同じ（UI の実行ループと同じ呼び方）', async () => {
    const machine = await boot('uart-echo');
    let received = '';
    let stopReason = '';
    for (let frame = 0; frame < 200 && stopReason !== 'halted'; frame++) {
      if (frame === 50) machine.board.uart.receive(bytesOf('ok\r'));
      if (frame === 100) machine.board.uart.sendBreak();
      stopReason = runBatch(machine.board, { maxSteps: 17 }).stopReason;
      expect(stopReason).not.toBe('unimplemented');
      received += takeText(machine.board);
    }
    expect(stopReason).toBe('halted');
    expect(received).toBe(`${GREETING}ok\r\n${BYE}`);
  });

  it('スタックは戻り先 1 つ分（2 バイト）しか使わず、終わったときは空に戻っている', async () => {
    const machine = await boot('uart-echo');
    let deepest = 0;
    machine.board.uart.receive(bytesOf('a\r'));
    for (let step = 0; step < 2000 && !machine.board.cpu.halted; step++) {
      if (step === 1000) machine.board.uart.sendBreak();
      stepChecked(machine);
      if (step > 0) {
        deepest = Math.max(deepest, (0x10000 - machine.board.cpu.getState().SP) & 0xFFFF);
      }
    }
    expect(machine.board.cpu.halted).toBe(true);
    expect(deepest).toBe(2);
    expect(machine.board.cpu.getState().SP).toBe(0x0000);
  });
});

// ---------------------------------------------------------------------------
// UART エコー（割り込み）
// ---------------------------------------------------------------------------

describe('UART エコー（割り込み）', () => {
  const GREETING = 'Type something. Ctrl+C to quit.\r\n';
  const BYE = '\r\nBye!\r\n';
  /** `RETI` の機械語。 */
  const RETI = [0xED, 0x4D];

  /** 実行した 1 ステップの写し（結果のオブジェクトは使い回されることがあるので、値を写す）。 */
  interface Taken {
    readonly status: StepResult['status'];
    readonly interrupt: StepResult['interrupt'];
    readonly pc: number;
    readonly bytes: readonly number[];
  }

  /**
   * 割り込みを待つ眠り（`HALT` で停止していて、受け付けられる割り込みが無い）に入るまで進める。
   * 割り込みでも起きない停止（`IFF1` が 0）でも終わる。
   */
  function runUntilAsleep(machine: Machine, maxSteps = 1000): Taken[] {
    const taken: Taken[] = [];
    const { cpu } = machine.board;
    while (!(cpu.halted && !cpu.interruptPending)) {
      if (taken.length >= maxSteps) {
        throw new Error(`Still awake after ${maxSteps} steps`);
      }
      const { result } = stepChecked(machine);
      taken.push({ status: result.status, interrupt: result.interrupt, pc: result.pc, bytes: [...result.bytes] });
    }
    return taken;
  }

  function symbol(machine: Machine, name: string): number {
    const address = machine.program.symbols.get(name);
    if (address === undefined) {
      throw new Error(`No symbol: ${name}`);
    }
    return address;
  }

  /** あいさつを送り終えて、主ループの HALT で眠っている状態にする。 */
  async function bootAsleep(): Promise<Machine> {
    const machine = await boot('uart-echo-interrupt');
    runUntilAsleep(machine);
    expect(takeText(machine.board)).toBe(GREETING);
    return machine;
  }

  it('あいさつを送り、受信割り込みを許して（IM 1、EI）、主ループの HALT で眠る', async () => {
    const machine = await bootAsleep();
    expect(machine.board.cpu.getState()).toMatchObject({
      halted: true,
      IFF1: true,
      IFF2: true,
      IM: 1,
      SP: 0x0000,
      PC: symbol(machine, 'WAIT') + 1,
    });
    expect(machine.board.uart.getState().rxInterruptEnabled).toBe(true);
    expect(symbol(machine, 'INTR')).toBe(0x0038);
  });

  it('入力が無いあいだは眠ったまま。runBatch は何も進めずに waiting を返し、Step は停止中の 1 サイクルだけ', async () => {
    const machine = await bootAsleep();
    const { board } = machine;
    expect(runBatch(board, { maxSteps: 1000 })).toMatchObject({ steps: 0, tStates: 0, stopReason: 'waiting' });
    const wake = symbol(machine, 'WAIT') + 1;
    for (let step = 0; step < 100; step++) {
      const result = board.step();
      expect(result).toMatchObject({ status: 'halted', pc: wake, tStates: 4 });
    }
    expect(board.uart.takeOutput()).toEqual([]);
    expect(board.cpu.getState()).toMatchObject({ halted: true, IFF1: true, PC: wake });
  });

  it('文字が届くと、戻り先を積んで 0x0038 へ飛び、送り返して、RETI で眠っていた場所の次へ戻ってまた眠る', async () => {
    const machine = await bootAsleep();
    const { board } = machine;
    const wake = symbol(machine, 'WAIT') + 1;
    board.uart.receive(bytesOf('A'));

    const { result: accepted } = stepChecked(machine);
    expect(accepted).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: wake, bytes: [], tStates: 13 });
    expect(board.cpu.getState()).toMatchObject({ PC: 0x0038, SP: 0xFFFE, IFF1: false, halted: false });
    expect([board.memory.peek(0xFFFE), board.memory.peek(0xFFFF)]).toEqual([wake & 0xFF, wake >> 8]);

    const taken = runUntilAsleep(machine);
    expect(takeText(board)).toBe('A');
    // 処理の 11 命令（RETI まで）と、主ループの JR と HALT
    expect(taken).toHaveLength(13);
    expect(taken[10]).toMatchObject({ status: 'executed', bytes: RETI });
    expect(taken[11]).toMatchObject({ status: 'executed', pc: wake });
    expect(board.cpu.getState()).toMatchObject({ halted: true, IFF1: true, SP: 0x0000, PC: wake });
    expect(board.uart.getState().rxCount).toBe(0);
  });

  it('Enter（CR）には CR と LF を返す', async () => {
    const machine = await bootAsleep();
    machine.board.uart.receive(bytesOf('ab\rcd\r'));
    runUntilAsleep(machine);
    expect(takeText(machine.board)).toBe('ab\r\ncd\r\n');
  });

  it('まとめて届いた文字は、RETI の直後に次を受け付けて（主ループへ戻らずに）続けて送り返す', async () => {
    const machine = await bootAsleep();
    machine.board.uart.receive(bytesOf('Hello'));
    const taken = runUntilAsleep(machine);
    expect(takeText(machine.board)).toBe('Hello');

    const acceptances = taken.flatMap((step, index) => (step.status === 'interrupt' ? [index] : []));
    expect(acceptances).toHaveLength(5);
    for (const index of acceptances.slice(1)) {
      expect(taken[index - 1]).toMatchObject({ bytes: RETI });
    }
    // 主ループの JR と HALT は、最後に 1 回だけ
    expect(taken.length).toBe(5 * 12 + 2);
  });

  it('CR 以外の 255 通りのバイトは、どれもそのまま返す（Break を伴わない 0x03 を含む）', async () => {
    const machine = await bootAsleep();
    const bytes = Array.from({ length: 0x100 }, (_, value) => value).filter((value) => value !== 0x0D);
    machine.board.uart.receive(bytes);
    runUntilAsleep(machine, 0x100 * 13);
    expect(machine.board.uart.takeOutput()).toEqual(bytes);
    expect(machine.board.cpu.getState()).toMatchObject({ halted: true, IFF1: true });
  });

  it('1 文字ずつ、間をあけて届いても同じ', async () => {
    const machine = await bootAsleep();
    let echoed = '';
    for (const character of 'Z80\r') {
      machine.board.uart.receive(character.charCodeAt(0));
      runUntilAsleep(machine);
      echoed += takeText(machine.board);
    }
    expect(echoed).toBe('Z80\r\n');
  });

  it('Ctrl+C（Break）で、あいさつを送って止まる。割り込みでも起きない（IFF1 = 0）', async () => {
    const machine = await bootAsleep();
    const { board } = machine;
    board.uart.receive(bytesOf('ab'));
    runUntilAsleep(machine);
    board.uart.sendBreak();
    runUntilAsleep(machine);
    expect(takeText(board)).toBe(`ab${BYE}`);
    expect(board.cpu.getState()).toMatchObject({ halted: true, IFF1: false });
    expect(board.uart.getState()).toMatchObject({ breakDetected: false, rxCount: 0, rxInterruptEnabled: false });
    expect(board.uart.interruptRequested).toBe(false);

    // 文字が届いても、もう起きない
    board.uart.receive(bytesOf('x'));
    expect(runBatch(board, { maxSteps: 1000 })).toMatchObject({ steps: 0, stopReason: 'halted' });
    expect(takeText(board)).toBe('');
  });

  it('Break より前に届いていて、まだ読んでいない文字は捨てる', async () => {
    const machine = await bootAsleep();
    machine.board.uart.receive(bytesOf('xyz'));
    machine.board.uart.sendBreak();
    runUntilAsleep(machine);
    // Break の確認を先に行うので、溜まっていた文字は 1 つも送り返さない。
    expect(takeText(machine.board)).toBe(BYE);
    expect(machine.board.cpu.getState()).toMatchObject({ halted: true, IFF1: false });
    expect(machine.board.uart.getState().rxCount).toBe(0);
  });

  it('1 フレームずつ runBatch で進めても同じ（UI の実行ループと同じ呼び方）。待つあいだは何も進めない', async () => {
    const machine = await boot('uart-echo-interrupt');
    let received = '';
    const reasons: string[] = [];
    for (let frame = 0; frame < 200 && reasons.at(-1) !== 'halted'; frame++) {
      if (frame === 50) machine.board.uart.receive(bytesOf('ok\r'));
      if (frame === 100) machine.board.uart.sendBreak();
      const summary = runBatch(machine.board, { maxSteps: 17 });
      expect(summary.stopReason).not.toBe('unimplemented');
      if (frame >= 20 && frame < 50) {
        expect(summary.stopReason).toBe('waiting');
        expect(summary.steps).toBe(0);
      }
      reasons.push(summary.stopReason);
      received += takeText(machine.board);
    }
    expect(reasons.at(-1)).toBe('halted');
    expect(received).toBe(`${GREETING}ok\r\n${BYE}`);
  });

  it('スタックは、処理中に戻り先と AF の 4 バイト。眠るときは空に戻り、Ctrl+C では処理から抜けるので 4 バイト残る', async () => {
    const machine = await bootAsleep();
    const { board } = machine;
    let deepest = 0;
    board.uart.receive(bytesOf('a\r'));
    for (let step = 0; step < 1000 && !(board.cpu.halted && !board.cpu.interruptPending); step++) {
      stepChecked(machine);
      deepest = Math.max(deepest, (0x10000 - board.cpu.getState().SP) & 0xFFFF);
    }
    expect(board.cpu.getState()).toMatchObject({ halted: true, IFF1: true });
    expect(deepest).toBe(4);
    expect(board.cpu.getState().SP).toBe(0x0000);

    board.uart.sendBreak();
    runUntilAsleep(machine);
    expect(board.cpu.getState()).toMatchObject({ halted: true, IFF1: false, SP: 0xFFFC });
  });

  it('処理は、主ループの A と F を変えない（PUSH AF / POP AF）', async () => {
    const machine = await bootAsleep();
    const { board } = machine;
    board.cpu.setState({ ...board.cpu.getState(), A: 0x5A, F: 0xC3 });
    board.uart.receive(bytesOf('q\r'));
    runUntilAsleep(machine);
    expect(takeText(board)).toBe('q\r\n');
    expect(board.cpu.getState()).toMatchObject({ A: 0x5A, F: 0xC3 });
  });
});

// ---------------------------------------------------------------------------
// スタックとサブルーチン
// ---------------------------------------------------------------------------

describe('スタックとサブルーチン', () => {
  it('1〜5 の合計 15 を LED に出して止まる', async () => {
    const machine = await boot('stack-subroutine');
    run(machine, 1000);
    expect(machine.board.cpu.halted).toBe(true);
    expect(machine.board.leds.value).toBe(15);
    expect(machine.board.cpu.getState().A).toBe(15);
  });

  it('呼び出しの後も BC は元のままで、SP も元に戻っている', async () => {
    const machine = await boot('stack-subroutine');
    run(machine, 1000);
    const state = machine.board.cpu.getState();
    expect(getBC(state)).toBe(0x1234);
    expect(state.SP).toBe(0x0000);
  });

  it('スタックは最も深いところで 22 バイト（戻り先 6 つ + BC 5 つ）', async () => {
    const machine = await boot('stack-subroutine');
    runThrough(machine, /LD\s+SP,/);
    let deepest = 0;
    let calls = 0;
    let pushes = 0;
    while (!machine.board.cpu.halted && calls + pushes < 100) {
      const { line } = stepChecked(machine);
      if (/\sCALL\s/.test(line)) calls++;
      if (/\sPUSH\s/.test(line)) pushes++;
      deepest = Math.max(deepest, (0x10000 - machine.board.cpu.getState().SP) & 0xFFFF);
    }
    expect(calls).toBe(6);
    expect(pushes).toBe(5);
    expect(deepest).toBe(22);
  });

  it('スタックに残った跡: 最初の戻り先と、預けた BC', async () => {
    const machine = await boot('stack-subroutine');
    run(machine, 1000);
    const peek = (address: number): number => machine.board.memory.peek(address);
    const outLine = machine.lines.findIndex((line) => /OUT\s+\(LED\),A/.test(line)) + 1;
    const returnAddress = machine.program.sourceMap.addressOfLine(outLine);
    expect(returnAddress).toBeDefined();
    // 16bit の値は、下位バイトが低いアドレスに入る。
    expect(peek(0xFFFE) | (peek(0xFFFF) << 8)).toBe(returnAddress);
    expect([peek(0xFFFC), peek(0xFFFD)]).toEqual([0x34, 0x12]);
    // 2 段目が預けた BC は、B = 5（そのときの値）、C = 0x34。
    expect([peek(0xFFF8), peek(0xFFF9)]).toEqual([0x34, 0x05]);
  });

  it.each([
    [0, 0],
    [1, 1],
    [2, 3],
    [10, 55],
    [22, 253],
  ])('最初の値を %i に変えると、合計は %i になる', async (start, sum) => {
    const original = sampleById('stack-subroutine').source;
    const source = original.replace(/LD {3}A,5\n/, `LD   A,${start}\n`);
    expect(source).not.toBe(original);
    const machine = await bootSource(source);
    run(machine, 2000);
    const state = machine.board.cpu.getState();
    expect(state.halted).toBe(true);
    expect(machine.board.leds.value).toBe(sum);
    expect(getBC(state)).toBe(0x1234);
    expect(state.SP).toBe(0x0000);
  });
});

// ---------------------------------------------------------------------------
// 7 セグメントのカウンタ
// ---------------------------------------------------------------------------

describe('7 セグメントのカウンタ', () => {
  const RIGHTMOST_PORT = PORT_SEVEN_SEGMENT_BASE + 3;

  const [a, b, c, d, e, f, g] = [
    SEGMENT_A,
    SEGMENT_B,
    SEGMENT_C,
    SEGMENT_D,
    SEGMENT_E,
    SEGMENT_F,
    SEGMENT_G,
  ];

  /** 0〜F の形を、点灯するセグメントから組み立てたもの（サンプルの表とは別に用意した正解）。 */
  const SHAPES = [
    a | b | c | d | e | f, // 0
    b | c, // 1
    a | b | d | e | g, // 2
    a | b | c | d | g, // 3
    b | c | f | g, // 4
    a | c | d | f | g, // 5
    a | c | d | e | f | g, // 6
    a | b | c, // 7
    a | b | c | d | e | f | g, // 8
    a | b | c | d | f | g, // 9
    a | b | c | e | f | g, // A
    c | d | e | f | g, // b
    a | d | e | f, // C
    b | c | d | e | g, // d
    a | d | e | f | g, // E
    a | e | f | g, // F
  ];

  it('右端の桁に 0〜F の形を順に出し、F の次は 0 に戻る', async () => {
    const machine = await boot('seven-segment-counter');
    const outputs = collectOutputs(machine, RIGHTMOST_PORT, 40, 5000);
    expect(outputs.map(({ value }) => value)).toEqual(
      Array.from({ length: 40 }, (_, index) => SHAPES[index % 16]),
    );
  });

  it('表は、数字の形の 16 バイト', async () => {
    const machine = await boot('seven-segment-counter');
    const table = machine.program.symbols.get('TABLE') ?? 0;
    const bytes = Array.from({ length: 16 }, (_, index) => machine.board.memory.peek(table + index));
    expect(bytes).toEqual(SHAPES);
  });

  it('右端の桁だけを使う（ほかの桁・LED・UART には触らない）', async () => {
    const machine = await boot('seven-segment-counter');
    run(machine, 34 * 5);
    // 5 回出した後なので、右端は 4 の形。
    expect(machine.board.sevenSegment.getState().digits).toEqual([0, 0, 0, SHAPES[4]]);
    expect(machine.board.sevenSegment.digitAt(3)).toBe(SHAPES[4]);
    expect(machine.board.leds.value).toBe(0x00);
    expect(machine.board.uart.takeOutput()).toEqual([]);
  });

  it('数が 1 つ進むのに 34 命令かかる（100 inst/s で 1 秒に 3 回ほど、というコメントの根拠）', async () => {
    const machine = await boot('seven-segment-counter');
    const outputs = collectOutputs(machine, RIGHTMOST_PORT, 5, 1000);
    expect(intervalsOf(outputs, 'step')).toEqual([34, 34, 34, 34]);
    expect(100 / 34).toBeGreaterThan(2.5);
    expect(100 / 34).toBeLessThan(3.5);
  });

  it('数を覚えている C は、いつも 0〜15', async () => {
    const machine = await boot('seven-segment-counter');
    for (let round = 0; round < 40; round++) {
      runThrough(machine, /OUT\s+\(DIGIT\),A/);
      expect(machine.board.cpu.getState().C).toBe(round % 16);
    }
  });
});

// ---------------------------------------------------------------------------
// 表と裏のレジスタ
// ---------------------------------------------------------------------------

describe('表と裏のレジスタ', () => {
  it('EX DE,HL で、DE と HL が入れ替わる', async () => {
    const machine = await boot('shadow-registers');
    runThrough(machine, /LD\s+HL,0x4444/);
    const before = machine.board.cpu.getState();
    expect([getDE(before), getHL(before)]).toEqual([0x3333, 0x4444]);

    runThrough(machine, /EX\s+DE,HL/);
    const after = machine.board.cpu.getState();
    expect([getDE(after), getHL(after)]).toEqual([0x4444, 0x3333]);
    expect(getBC(after)).toBe(0x2222);
  });

  it("EXX と EX AF,AF' の後は、表が全部 0 になり、元の値は裏にある", async () => {
    const machine = await boot('shadow-registers');
    runThrough(machine, /EX\s+AF,AF'/);
    const state = machine.board.cpu.getState();
    expect([state.A, state.F, getBC(state), getDE(state), getHL(state)]).toEqual([0, 0, 0, 0, 0]);
    expect(state.A_).toBe(0x11);
    expect([state.B_, state.C_]).toEqual([0x22, 0x22]);
    expect([state.D_, state.E_]).toEqual([0x44, 0x44]);
    expect([state.H_, state.L_]).toEqual([0x33, 0x33]);
  });

  it('EXX は BC・DE・HL だけを、EX AF,AF\' は A と F だけを入れ替える', async () => {
    const machine = await boot('shadow-registers');
    const exx = runThrough(machine, /^\s+EXX\b/);
    expect(new Set(exx.stateChanges.map(({ key }) => key))).toEqual(
      new Set(['B', 'C', 'D', 'E', 'H', 'L', 'B_', 'C_', 'D_', 'E_', 'H_', 'L_', 'PC', 'R']),
    );
    const exAf = runThrough(machine, /EX\s+AF,AF'/);
    expect(new Set(exAf.stateChanges.map(({ key }) => key))).toEqual(
      new Set(['A', 'F', 'A_', 'F_', 'PC', 'R']),
    );
  });

  it('もう一度入れ替えると最初の値が戻り、別の用事に使った値は裏に残る', async () => {
    const machine = await boot('shadow-registers');
    run(machine, 100);
    const state = machine.board.cpu.getState();
    expect(state.halted).toBe(true);
    expect([state.A, getBC(state), getDE(state), getHL(state)]).toEqual([
      0x11, 0x2222, 0x4444, 0x3333,
    ]);
    expect(state.A_).toBe(0xAA);
    expect([state.B_, state.C_]).toEqual([0xBB, 0xBB]);
    expect([state.D_, state.E_]).toEqual([0xCC, 0xCC]);
    expect([state.H_, state.L_]).toEqual([0xDD, 0xDD]);
    expect(machine.board.leds.value).toBe(0x11);
  });

  it('メモリにもスタックにも触らない', async () => {
    const machine = await boot('shadow-registers');
    let writes = 0;
    for (let step = 0; step < 100 && !machine.board.cpu.halted; step++) {
      writes += stepChecked(machine).result.memoryWrites.length;
    }
    expect(writes).toBe(0);
    expect(machine.board.cpu.getState().SP).toBe(0xFFFF);
  });
});
