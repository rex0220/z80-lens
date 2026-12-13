// 結合テスト: 複数の命令グループを組み合わせた小さなプログラムを、
// 標準のメモリマップ（ROM 0x0000–0x3FFF / RAM 0x4000–0xFFFF）で最後まで走らせる。
//
// アセンブラは Phase 2 なので、プログラムは機械語のバイト列で書く。
// 相対ジャンプの飛び先は、各行のコメントに書いたアドレスから手で計算している。

import { describe, expect, it } from 'vitest';
import { CPU_STATE_FIELD_TYPES, MappedMemory, PortIOBus, Z80Cpu } from '../../../src/core';
import type {
  CpuState,
  IODevice,
  MemoryRegion,
  StateChange,
  StepResult,
} from '../../../src/core';
import { createTestMachine } from '../../helpers/machine';
import type { TestMachine } from '../../helpers/machine';

const STANDARD_MAP: readonly MemoryRegion[] = [
  { start: 0x0000, size: 0x4000, kind: 'rom' },
  { start: 0x4000, size: 0xC000, kind: 'ram' },
];

const MAX_STEPS = 10_000;

function ascii(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

function dump(memory: MappedMemory, start: number, length: number): number[] {
  return Array.from({ length }, (_, offset) => memory.peek((start + offset) & 0xFFFF));
}

function snapshot(memory: MappedMemory): Uint8Array {
  return Uint8Array.from({ length: 0x10000 }, (_, address) => memory.peek(address));
}

/** ROM にプログラムとデータを置いた標準マップのマシンを作る。 */
function createStandardMachine(
  program: readonly number[],
  data: Readonly<Record<number, readonly number[]>> = {},
): TestMachine {
  const machine = createTestMachine({ regions: STANDARD_MAP, program });
  for (const [address, bytes] of Object.entries(data)) {
    machine.memory.load(Number(address), bytes);
  }
  return machine;
}

/** HALT 命令を実行するまで step を繰り返し、すべての結果を返す。 */
function runCollecting(cpu: Z80Cpu, maxSteps = MAX_STEPS): StepResult[] {
  const results: StepResult[] = [];
  for (let steps = 0; steps < maxSteps; steps++) {
    const result = cpu.step();
    if (result.status === 'unimplemented') {
      throw new Error(`Unimplemented opcode at 0x${result.pc.toString(16)}`);
    }
    results.push(result);
    if (result.halted) {
      return results;
    }
  }
  throw new Error(`CPU did not halt within ${maxSteps} steps`);
}

// ---------------------------------------------------------------------------
// プログラム
// ---------------------------------------------------------------------------

/** ROM の表 5 バイトを合計して RAM へ書く。最後に ROM へも書こうとする（無視される）。 */
const ROM_SUM = {
  program: [
    0x31, 0x00, 0x00, // 0000: LD SP,0x0000
    0x21, 0x40, 0x00, // 0003: LD HL,0x0040
    0x06, 0x05, //       0006: LD B,5
    0xAF, //             0008: XOR A
    0x86, //             0009: ADD A,(HL)      ← loop
    0x23, //             000A: INC HL
    0x05, //             000B: DEC B
    0x20, 0xFB, //       000C: JR NZ,0x0009
    0x32, 0x00, 0x40, // 000E: LD (0x4000),A
    0x32, 0x40, 0x00, // 0011: LD (0x0040),A   ← ROM への書き込み
    0x76, //             0014: HALT
  ],
  data: { 0x0040: [0x01, 0x02, 0x03, 0x04, 0x05] },
} as const;

/** 0 終端の文字列を 1 文字ずつポート 0x00 へ出す。 */
const PRINT_STRING = [
  0x21, 0x20, 0x00, // 0000: LD HL,0x0020
  0x7E, //             0003: LD A,(HL)       ← loop
  0xB7, //             0004: OR A
  0x28, 0x05, //       0005: JR Z,0x000C
  0xD3, 0x00, //       0007: OUT (0x00),A
  0x23, //             0009: INC HL
  0x18, 0xF7, //       000A: JR 0x0003
  0x76, //             000C: HALT
] as const;

/** 受信できるまで状態ポートを見張り、届いた文字をそのまま送り返す。0x03 で終わる。 */
const UART_ECHO = [
  0xDB, 0x01, // 0000: IN A,(0x01)       ← wait
  0xE6, 0x01, // 0002: AND 0x01
  0x28, 0xFA, // 0004: JR Z,0x0000
  0xDB, 0x00, // 0006: IN A,(0x00)
  0xFE, 0x03, // 0008: CP 0x03
  0x28, 0x04, // 000A: JR Z,0x0010
  0xD3, 0x00, // 000C: OUT (0x00),A
  0x18, 0xF0, // 000E: JR 0x0000
  0x76, //       0010: HALT
] as const;

/** HL = B × E（足し算の繰り返し）。サブルーチンは 0x0030。 */
function multiplyProgram(b: number, e: number): number[] {
  const program = new Array<number>(0x3D).fill(0x00);
  const main = [
    0x31, 0x00, 0x00, // 0000: LD SP,0x0000
    0x06, b, //          0003: LD B,b
    0x1E, e, //          0005: LD E,e
    0xCD, 0x30, 0x00, // 0007: CALL 0x0030
    0x22, 0x00, 0x40, // 000A: LD (0x4000),HL
    0x76, //             000D: HALT
  ];
  const subroutine = [
    0x21, 0x00, 0x00, // 0030: LD HL,0x0000
    0x16, 0x00, //       0033: LD D,0x00
    0x78, //             0035: LD A,B
    0xB7, //             0036: OR A
    0xC8, //             0037: RET Z
    0x19, //             0038: ADD HL,DE       ← loop
    0x05, //             0039: DEC B
    0x20, 0xFC, //       003A: JR NZ,0x0038
    0xC9, //             003C: RET
  ];
  program.splice(0x0000, main.length, ...main);
  program.splice(0x0030, subroutine.length, ...subroutine);
  return program;
}

/** A = 1 + 2 + … + n（再帰）。サブルーチンは 0x0030。 */
function recursiveSumProgram(n: number): number[] {
  const program = new Array<number>(0x3A).fill(0x00);
  const main = [
    0x31, 0x00, 0x00, // 0000: LD SP,0x0000
    0x3E, n, //          0003: LD A,n
    0xCD, 0x30, 0x00, // 0005: CALL 0x0030
    0x32, 0x00, 0x40, // 0008: LD (0x4000),A
    0x76, //             000B: HALT
  ];
  const subroutine = [
    0xB7, //             0030: OR A
    0xC8, //             0031: RET Z
    0xF5, //             0032: PUSH AF         ; n を退避
    0x3D, //             0033: DEC A
    0xCD, 0x30, 0x00, // 0034: CALL 0x0030     ; A = sum(n - 1)
    0xC1, //             0037: POP BC          ; B = n
    0x80, //             0038: ADD A,B
    0xC9, //             0039: RET
  ];
  program.splice(0x0000, main.length, ...main);
  program.splice(0x0030, subroutine.length, ...subroutine);
  return program;
}

/** ROM の 8 バイトを RAM へコピーする。 */
const MEMORY_COPY = [
  0x21, 0x40, 0x00, // 0000: LD HL,0x0040
  0x11, 0x00, 0x50, // 0003: LD DE,0x5000
  0x06, 0x08, //       0006: LD B,8
  0x7E, //             0008: LD A,(HL)       ← loop
  0x12, //             0009: LD (DE),A
  0x23, //             000A: INC HL
  0x13, //             000B: INC DE
  0x05, //             000C: DEC B
  0x20, 0xF9, //       000D: JR NZ,0x0008
  0x76, //             000F: HALT
] as const;

/** 7 文字をスタックに積み、取り出しながら RAM へ書く（逆順になる）。 */
const STRING_REVERSE = [
  0x31, 0x00, 0x60, // 0000: LD SP,0x6000
  0x21, 0x40, 0x00, // 0003: LD HL,0x0040
  0x06, 0x07, //       0006: LD B,7
  0x7E, //             0008: LD A,(HL)       ← push loop
  0xF5, //             0009: PUSH AF
  0x23, //             000A: INC HL
  0x05, //             000B: DEC B
  0x20, 0xFA, //       000C: JR NZ,0x0008
  0x21, 0x00, 0x50, // 000E: LD HL,0x5000
  0x06, 0x07, //       0011: LD B,7
  0xF1, //             0013: POP AF          ← pop loop
  0x77, //             0014: LD (HL),A
  0x23, //             0015: INC HL
  0x05, //             0016: DEC B
  0x20, 0xFA, //       0017: JR NZ,0x0013
  0x76, //             0019: HALT
] as const;

/** フィボナッチ数列の先頭 12 項を RAM へ書く。 */
const FIBONACCI = [
  0x21, 0x00, 0x50, // 0000: LD HL,0x5000
  0x06, 0x0C, //       0003: LD B,12
  0x3E, 0x01, //       0005: LD A,1
  0x0E, 0x00, //       0007: LD C,0
  0x77, //             0009: LD (HL),A       ← loop
  0x23, //             000A: INC HL
  0x57, //             000B: LD D,A
  0x81, //             000C: ADD A,C
  0x4A, //             000D: LD C,D
  0x05, //             000E: DEC B
  0x20, 0xF8, //       000F: JR NZ,0x0009
  0x76, //             0011: HALT
] as const;

/** 表 6 バイトの最大値（符号なし）を RAM へ書く。 */
const FIND_MAX = [
  0x21, 0x40, 0x00, // 0000: LD HL,0x0040
  0x06, 0x06, //       0003: LD B,6
  0xAF, //             0005: XOR A
  0xBE, //             0006: CP (HL)         ← loop
  0x30, 0x01, //       0007: JR NC,0x000A
  0x7E, //             0009: LD A,(HL)
  0x23, //             000A: INC HL
  0x05, //             000B: DEC B
  0x20, 0xF8, //       000C: JR NZ,0x0006
  0x32, 0x00, 0x40, // 000E: LD (0x4000),A
  0x76, //             0011: HALT
] as const;

/** 16bit のカウンタで RAM の 768 バイトを 0xAA で埋める。 */
const MEMORY_FILL = [
  0x21, 0x00, 0x80, // 0000: LD HL,0x8000
  0x01, 0x00, 0x03, // 0003: LD BC,0x0300
  0x36, 0xAA, //       0006: LD (HL),0xAA    ← loop
  0x23, //             0008: INC HL
  0x0B, //             0009: DEC BC
  0x78, //             000A: LD A,B
  0xB1, //             000B: OR C
  0x20, 0xF8, //       000C: JR NZ,0x0006
  0x76, //             000E: HALT
] as const;

/** RST 0x10 に置いた 1 文字出力ルーチンを、DJNZ のループから呼ぶ（Phase 2 の命令）。 */
function restartPrintProgram(): number[] {
  const program = new Array<number>(0x2B).fill(0x00);
  const boot = [
    0x31, 0x00, 0x00, // 0000: LD SP,0x0000
    0xC3, 0x20, 0x00, // 0003: JP 0x0020
  ];
  const putChar = [
    0xD3, 0x00, //       0010: OUT (0x00),A    ← RST 0x10 の飛び先
    0xC9, //             0012: RET
  ];
  const main = [
    0x21, 0x40, 0x00, // 0020: LD HL,0x0040
    0x06, 0x05, //       0023: LD B,5
    0x7E, //             0025: LD A,(HL)       ← loop
    0xD7, //             0026: RST 0x10
    0x23, //             0027: INC HL
    0x10, 0xFB, //       0028: DJNZ 0x0025
    0x76, //             002A: HALT
  ];
  program.splice(0x0000, boot.length, ...boot);
  program.splice(0x0010, putChar.length, ...putChar);
  program.splice(0x0020, main.length, ...main);
  return program;
}

/** サブルーチンの中で、表のレジスタを裏へ退避して作業する（Phase 2 の命令）。 */
function shadowRegisterProgram(): number[] {
  const program = new Array<number>(0x31).fill(0x00);
  const main = [
    0x31, 0x00, 0x00, // 0000: LD SP,0x0000
    0x01, 0x11, 0x11, // 0003: LD BC,0x1111
    0x11, 0x22, 0x22, // 0006: LD DE,0x2222
    0x21, 0x33, 0x33, // 0009: LD HL,0x3333
    0x3E, 0x44, //       000C: LD A,0x44
    0xCD, 0x20, 0x00, // 000E: CALL 0x0020
    0x76, //             0011: HALT
  ];
  const subroutine = [
    0x08, //             0020: EX AF,AF'
    0xD9, //             0021: EXX
    0x01, 0xAA, 0xAA, // 0022: LD BC,0xAAAA
    0x11, 0xBB, 0xBB, // 0025: LD DE,0xBBBB
    0x21, 0x00, 0x40, // 0028: LD HL,0x4000
    0xAF, //             002B: XOR A           ; A = 0x00、フラグが変わる
    0x2F, //             002C: CPL             ; A = 0xFF
    0x77, //             002D: LD (HL),A
    0xD9, //             002E: EXX
    0x08, //             002F: EX AF,AF'
    0xC9, //             0030: RET
  ];
  program.splice(0x0000, main.length, ...main);
  program.splice(0x0020, subroutine.length, ...subroutine);
  return program;
}

// ---------------------------------------------------------------------------

describe('結合: ROM の表を合計する', () => {
  it('合計が RAM に入り、ROM への書き込みは無視される', () => {
    const machine = createStandardMachine(ROM_SUM.program, ROM_SUM.data);

    const results = runCollecting(machine.cpu);

    expect(machine.memory.peek(0x4000)).toBe(0x0F);
    expect(dump(machine.memory, 0x0040, 5)).toEqual([0x01, 0x02, 0x03, 0x04, 0x05]);
    expect(machine.state().A).toBe(0x0F);
    expect(machine.state().B).toBe(0x00);
    expect(machine.state().PC).toBe(0x0015);
    expect(machine.state().halted).toBe(true);

    // 4 命令 + ループ 4 命令 × 5 回 + LD 2 つ + HALT
    expect(results).toHaveLength(4 + 4 * 5 + 2 + 1);
    // ループは 4 回が成立（12 T）、最後の 1 回が不成立（7 T）
    const loopTaken = 7 + 6 + 4 + 12;
    const loopNotTaken = 7 + 6 + 4 + 7;
    expect(results.reduce((sum, result) => sum + result.tStates, 0)).toBe(
      10 + 10 + 7 + 4 + loopTaken * 4 + loopNotTaken + 13 + 13 + 4,
    );
  });

  it('書き込みの記録は 2 件で、ROM への 1 件は rom-protected として残る', () => {
    const machine = createStandardMachine(ROM_SUM.program, ROM_SUM.data);

    const writes = runCollecting(machine.cpu).flatMap((result) => result.memoryWrites);

    expect(writes).toEqual([
      { address: 0x4000, oldValue: 0x00, newValue: 0x0F, status: 'written' },
      { address: 0x0040, oldValue: 0x01, newValue: 0x0F, status: 'rom-protected' },
    ]);
  });
});

describe('結合: 文字列を出力する', () => {
  it.each(['HELLO, Z80!', 'A', ''])('"%s" をポート 0x00 へ 1 文字ずつ出す', (text) => {
    const machine = createStandardMachine(PRINT_STRING, { 0x0020: [...ascii(text), 0x00] });

    const summary = machine.runUntilHalt();

    expect(machine.ioDevice.writes).toEqual(
      ascii(text).map((value) => ({ port: 0x00, value })),
    );
    expect(machine.ioDevice.reads).toEqual([]);
    // HL は終端の 0 を指して止まる
    expect((machine.state().H << 8) | machine.state().L).toBe(0x0020 + text.length);
    // LD HL + 1 文字あたり 6 命令 + 終端の 3 命令（LD A,(HL) / OR A / JR Z）+ HALT
    expect(summary.steps).toBe(1 + 6 * text.length + 3 + 1);
    expect(summary.tStates).toBe(10 + (7 + 4 + 7 + 11 + 6 + 12) * text.length + (7 + 4 + 12) + 4);
  });
});

describe('結合: UART 風のデバイスに対するポーリング', () => {
  const STATUS_PORT = 0x01;
  const DATA_PORT = 0x00;

  /** 受信データは `pollsPerByte` 回ぶん状態ポートを読んでから「受信あり」になる。 */
  class MockUart implements IODevice {
    readonly transmitted: number[] = [];
    statusReads = 0;
    private readonly received: number[];
    private pollsUntilReady: number;

    constructor(
      received: readonly number[],
      private readonly pollsPerByte: number,
    ) {
      this.received = [...received];
      this.pollsUntilReady = pollsPerByte;
    }

    read(port: number): number {
      if (port === STATUS_PORT) {
        this.statusReads++;
        if (this.received.length === 0) {
          return 0x00;
        }
        if (this.pollsUntilReady > 0) {
          this.pollsUntilReady--;
          return 0x00;
        }
        return 0x01; // 状態の読み出しでは受信データを消費しない
      }
      this.pollsUntilReady = this.pollsPerByte;
      return this.received.shift() ?? 0xFF;
    }

    write(port: number, value: number): void {
      if (port === DATA_PORT) {
        this.transmitted.push(value);
      }
    }
  }

  function createEchoMachine(uart: MockUart): Z80Cpu {
    const memory = new MappedMemory(STANDARD_MAP);
    memory.load(0x0000, UART_ECHO);
    const io = new PortIOBus();
    io.attach([DATA_PORT, STATUS_PORT], uart);
    return new Z80Cpu(memory, io);
  }

  it('届いた文字を送り返し、0x03 で止まる', () => {
    const uart = new MockUart([...ascii('Hi!'), 0x03], 2);
    const cpu = createEchoMachine(uart);

    const results = runCollecting(cpu);

    expect(uart.transmitted).toEqual(ascii('Hi!'));
    // 1 文字あたり「受信なし」2 回 +「受信あり」1 回
    expect(uart.statusReads).toBe(3 * 4);
    // 見張り 3 命令 × 3 回 + 送り返し 5 命令が 3 文字ぶん、最後は 3 命令 × 3 回 + 3 命令 + HALT
    expect(results).toHaveLength((9 + 5) * 3 + (9 + 3) + 1);
    expect(cpu.getState().A).toBe(0x03);
    expect(cpu.getState().PC).toBe(0x0011);
  });

  it('待たされない場合（すぐ受信あり）でも同じ結果になる', () => {
    const uart = new MockUart([0x41, 0x42, 0x03], 0);
    const cpu = createEchoMachine(uart);

    runCollecting(cpu);

    expect(uart.transmitted).toEqual([0x41, 0x42]);
    expect(uart.statusReads).toBe(3);
  });

  it('何も届かなければ見張りを続ける（止まらない）', () => {
    const uart = new MockUart([], 0);
    const cpu = createEchoMachine(uart);

    expect(() => runCollecting(cpu, 300)).toThrow('CPU did not halt within 300 steps');

    expect(uart.statusReads).toBe(100); // 3 命令で 1 周
    expect(uart.transmitted).toEqual([]);
    expect(cpu.getState().halted).toBe(false);
  });
});

describe('結合: サブルーチンで掛け算をする', () => {
  it.each([
    { b: 12, e: 13, product: 156 },
    { b: 200, e: 250, product: 50_000 },
    { b: 255, e: 255, product: 65_025 },
    { b: 1, e: 0, product: 0 },
    { b: 0, e: 99, product: 0 },
  ])('$b × $e = $product', ({ b, e, product }) => {
    const machine = createStandardMachine(multiplyProgram(b, e));

    machine.runUntilHalt();

    // 結果は RAM にリトルエンディアンで入る
    expect(dump(machine.memory, 0x4000, 2)).toEqual([product & 0xFF, product >> 8]);
    // スタックは元に戻り、戻り先（0x000A）が RAM の最上位に残っている
    expect(machine.state().SP).toBe(0x0000);
    expect(dump(machine.memory, 0xFFFE, 2)).toEqual([0x0A, 0x00]);
    expect(machine.state().PC).toBe(0x000E);
  });
});

describe('結合: 再帰で 1 から n までを合計する', () => {
  it.each([
    { n: 0, sum: 0 },
    { n: 1, sum: 1 },
    { n: 10, sum: 55 },
    { n: 22, sum: 253 },
  ])('n = $n のとき $sum', ({ n, sum }) => {
    const machine = createStandardMachine(recursiveSumProgram(n));

    const results = runCollecting(machine.cpu);

    expect(machine.memory.peek(0x4000)).toBe(sum);
    expect(machine.state().SP).toBe(0x0000);
    // スタックの最も深い位置: 最初の CALL で 2 バイト、1 段ごとに PUSH AF と CALL で 4 バイト。
    // SP は 0x0000 から下へ伸びる（0xFFFE, 0xFFFC, …）ので、深さは 0x10000 - SP。
    const deepest = Math.max(
      ...results.flatMap((result) =>
        result.stateChanges
          .filter((change) => change.key === 'SP')
          .map((change) => (0x10000 - change.newValue) & 0xFFFF),
      ),
    );
    expect(deepest).toBe(2 + 4 * n);
  });
});

describe('結合: メモリのコピー', () => {
  it('ROM の 8 バイトを RAM へ写す', () => {
    const source = [0xDE, 0xAD, 0xBE, 0xEF, 0x00, 0xFF, 0x12, 0x34];
    const machine = createStandardMachine(MEMORY_COPY, { 0x0040: source });

    machine.runUntilHalt();

    expect(dump(machine.memory, 0x5000, 8)).toEqual(source);
    expect(dump(machine.memory, 0x0040, 8)).toEqual(source);
    // 前後は書き換えていない
    expect(machine.memory.peek(0x4FFF)).toBe(0x00);
    expect(machine.memory.peek(0x5008)).toBe(0x00);
    expect(machine.state()).toMatchObject({ H: 0x00, L: 0x48, D: 0x50, E: 0x08, B: 0x00 });
  });
});

describe('結合: スタックで文字列を逆順にする', () => {
  it('"Z80LENS" が "SNEL08Z" になる', () => {
    const machine = createStandardMachine(STRING_REVERSE, { 0x0040: ascii('Z80LENS') });

    machine.runUntilHalt();

    expect(dump(machine.memory, 0x5000, 7)).toEqual(ascii('SNEL08Z'));
    expect(machine.state().SP).toBe(0x6000);
    // スタックは 0x6000 から下へ 14 バイト使った（PUSH AF は A を上位、F を下位に積む）
    expect(machine.memory.peek(0x5FFF)).toBe('Z'.charCodeAt(0));
    expect(machine.memory.peek(0x5FF3)).toBe('S'.charCodeAt(0));
    expect(machine.memory.peek(0x5FF1)).toBe(0x00);
  });
});

describe('結合: フィボナッチ数列', () => {
  it('先頭 12 項を RAM へ書く', () => {
    const machine = createStandardMachine(FIBONACCI);

    machine.runUntilHalt();

    expect(dump(machine.memory, 0x5000, 12)).toEqual([1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144]);
    expect(machine.memory.peek(0x500C)).toBe(0x00);
  });
});

describe('結合: 表の最大値を探す', () => {
  it.each([
    { table: [0x12, 0x7F, 0x03, 0xC8, 0x80, 0xC7], max: 0xC8 },
    { table: [0xFF, 0x00, 0x00, 0x00, 0x00, 0x00], max: 0xFF },
    { table: [0x00, 0x00, 0x00, 0x00, 0x00, 0x01], max: 0x01 },
    { table: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00], max: 0x00 },
  ])('$table の最大値は $max（符号なしで比べる）', ({ table, max }) => {
    const machine = createStandardMachine(FIND_MAX, { 0x0040: table });

    machine.runUntilHalt();

    expect(machine.memory.peek(0x4000)).toBe(max);
  });
});

describe('結合: 16bit のカウンタでメモリを埋める', () => {
  it('0x8000 から 768 バイトだけを 0xAA にする', () => {
    const machine = createStandardMachine(MEMORY_FILL);

    const summary = machine.runUntilHalt();

    expect(dump(machine.memory, 0x8000, 0x300).every((value) => value === 0xAA)).toBe(true);
    expect(machine.memory.peek(0x7FFF)).toBe(0x00);
    expect(machine.memory.peek(0x8300)).toBe(0x00);
    expect(machine.state()).toMatchObject({ H: 0x83, L: 0x00, B: 0x00, C: 0x00, A: 0x00 });
    expect(summary.steps).toBe(2 + 6 * 0x300 + 1);
    expect(summary.tStates).toBe(10 + 10 + (10 + 6 + 6 + 4 + 4 + 12) * 0x300 - 5 + 4);
  });
});

describe('結合: RST のルーチンを DJNZ のループから呼ぶ', () => {
  it('5 文字をポート 0x00 へ出す', () => {
    const machine = createStandardMachine(restartPrintProgram(), { 0x0040: ascii('HELLO') });

    const summary = machine.runUntilHalt();

    expect(machine.ioDevice.writes).toEqual(
      ascii('HELLO').map((value) => ({ port: 0x00, value })),
    );
    expect(machine.state()).toMatchObject({ B: 0x00, H: 0x00, L: 0x45, SP: 0x0000 });
    // LD SP / JP / LD HL / LD B、1 文字あたり 6 命令（LD A / RST / OUT / RET / INC HL / DJNZ）、HALT
    expect(summary.steps).toBe(4 + 6 * 5 + 1);
    const perCharacter = 7 + 11 + 11 + 10 + 6;
    expect(summary.tStates).toBe(
      10 + 10 + 10 + 7 + (perCharacter + 13) * 4 + (perCharacter + 8) + 4,
    );
  });
});

describe('結合: 裏レジスタへ退避して作業するサブルーチン', () => {
  it('呼び出し側のレジスタとフラグは保たれ、作業の跡は裏レジスタに残る', () => {
    const machine = createStandardMachine(shadowRegisterProgram());
    const flagsBefore = machine.state().F;

    machine.runUntilHalt();

    expect(machine.state()).toMatchObject({
      A: 0x44, F: flagsBefore,
      B: 0x11, C: 0x11, D: 0x22, E: 0x22, H: 0x33, L: 0x33,
      // 裏: XOR A（Z と P/V が立つ）の後に CPL（H と N が立ち、ビット 5 / 3 は 0xFF から写る）
      A_: 0xFF, F_: 0x40 | 0x04 | 0x10 | 0x02 | 0x28,
      B_: 0xAA, C_: 0xAA, D_: 0xBB, E_: 0xBB, H_: 0x40, L_: 0x00,
      SP: 0x0000,
    });
    expect(machine.memory.peek(0x4000)).toBe(0xFF);
  });
});

// ---------------------------------------------------------------------------
// StepResult の差分だけで、実行を巻き戻し・やり直しできること（Phase 3 の履歴の前提）
// ---------------------------------------------------------------------------

describe('結合: StepResult の差分による巻き戻しとやり直し', () => {
  function toPatch(
    changes: readonly StateChange[],
    pick: 'oldValue' | 'newValue',
  ): Partial<CpuState> {
    const patch: Record<string, number | boolean> = {};
    for (const change of changes) {
      const value = change[pick];
      patch[change.key] = CPU_STATE_FIELD_TYPES[change.key] === 'boolean' ? value !== 0 : value;
    }
    return patch as Partial<CpuState>;
  }

  function undo(machine: TestMachine, result: StepResult): void {
    for (const write of [...result.memoryWrites].reverse()) {
      if (write.status === 'written') {
        machine.memory.load(write.address, [write.oldValue]);
      }
    }
    machine.cpu.setState(toPatch(result.stateChanges, 'oldValue'));
  }

  function redo(machine: TestMachine, result: StepResult): void {
    for (const write of result.memoryWrites) {
      if (write.status === 'written') {
        machine.memory.load(write.address, [write.newValue]);
      }
    }
    machine.cpu.setState(toPatch(result.stateChanges, 'newValue'));
  }

  const cases: { name: string; create: () => TestMachine }[] = [
    {
      name: 'ROM の表の合計（ROM への書き込みを含む）',
      create: () => createStandardMachine(ROM_SUM.program, ROM_SUM.data),
    },
    {
      name: 'スタックによる逆順（PUSH / POP）',
      create: () => createStandardMachine(STRING_REVERSE, { 0x0040: ascii('Z80LENS') }),
    },
    {
      name: '再帰（CALL / RET の入れ子）',
      create: () => createStandardMachine(recursiveSumProgram(10)),
    },
    {
      name: '掛け算（16bit の加算）',
      create: () => createStandardMachine(multiplyProgram(12, 13)),
    },
    {
      name: 'RST と DJNZ',
      create: () => createStandardMachine(restartPrintProgram(), { 0x0040: ascii('HELLO') }),
    },
    {
      name: '裏レジスタとの入れ替え（EXX / EX AF,AF\'）',
      create: () => createStandardMachine(shadowRegisterProgram()),
    },
  ];

  it.each(cases)('$name: 逆順に戻すと実行前に、順にやり直すと実行後に一致する', ({ create }) => {
    const machine = create();
    const initialState = machine.state();
    const initialMemory = snapshot(machine.memory);

    const results = runCollecting(machine.cpu);
    const finalState = machine.state();
    const finalMemory = snapshot(machine.memory);
    expect(finalState).not.toEqual(initialState);

    for (const result of [...results].reverse()) {
      undo(machine, result);
    }
    expect(machine.state()).toEqual(initialState);
    expect(snapshot(machine.memory)).toEqual(initialMemory);

    for (const result of results) {
      redo(machine, result);
    }
    expect(machine.state()).toEqual(finalState);
    expect(snapshot(machine.memory)).toEqual(finalMemory);
  });

  it.each(cases)('$name: 途中まで戻してから実行し直すと、同じ結果になる', ({ create }) => {
    const machine = create();
    const results = runCollecting(machine.cpu);
    const finalState = machine.state();
    const finalMemory = snapshot(machine.memory);

    // 後ろ半分だけ巻き戻す
    const half = Math.floor(results.length / 2);
    for (const result of results.slice(half).reverse()) {
      undo(machine, result);
    }
    expect(machine.state().halted).toBe(false);

    const replayed = runCollecting(machine.cpu);

    expect(replayed).toEqual(results.slice(half));
    expect(machine.state()).toEqual(finalState);
    expect(snapshot(machine.memory)).toEqual(finalMemory);
  });
});
