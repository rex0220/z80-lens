// 仮想デバイスを、CPU が実行する機械語のプログラムから動かす。
//
// ボードの組み立て（src/core/board/）は次のステップなので、ここでは手で結線する。

import { describe, expect, it } from 'vitest';
import {
  DipSwitch,
  LedArray,
  MappedMemory,
  PortIOBus,
  SevenSegmentDisplay,
  Uart,
  Z80Cpu,
} from '../../../src/core';
import type { StepResult } from '../../../src/core';

function ascii(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

function createMachine(
  program: readonly number[],
  data: Readonly<Record<number, readonly number[]>> = {},
) {
  const memory = new MappedMemory([
    { start: 0x0000, size: 0x4000, kind: 'rom' },
    { start: 0x4000, size: 0xC000, kind: 'ram' },
  ]);
  memory.load(0x0000, program);
  for (const [address, bytes] of Object.entries(data)) {
    memory.load(Number(address), bytes);
  }

  const io = new PortIOBus();
  const uart = new Uart();
  const leds = new LedArray();
  const dip = new DipSwitch();
  const display = new SevenSegmentDisplay();
  for (const device of [uart, leds, dip, display]) {
    io.attach(device.ports, device);
  }

  const cpu = new Z80Cpu(memory, io);

  /** 最大 `count` 回 step する。HALT 命令を実行したら、そこで止める。 */
  function run(count: number): StepResult[] {
    const results: StepResult[] = [];
    for (let i = 0; i < count; i++) {
      const result = cpu.step();
      if (result.status === 'unimplemented') {
        throw new Error(`Unimplemented opcode at 0x${result.pc.toString(16)}`);
      }
      results.push(result);
      if (result.halted) {
        break;
      }
    }
    return results;
  }

  /** HALT 命令を実行するまで step する。 */
  function runUntilHalt(maxSteps = 10_000): StepResult[] {
    const results = run(maxSteps);
    if (!cpu.getState().halted) {
      throw new Error(`CPU did not halt within ${maxSteps} steps`);
    }
    return results;
  }

  return { memory, io, cpu, uart, leds, dip, display, run, runUntilHalt };
}

// ---------------------------------------------------------------------------
// UART
// ---------------------------------------------------------------------------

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

/** Break フラグを見張りながらエコーする。Break を見つけたら、FIFO と Break を消して止まる。 */
const UART_ECHO_UNTIL_BREAK = [
  0xDB, 0x01, // 0000: IN A,(0x01)       ← loop
  0xE6, 0x04, // 0002: AND 0x04          ; Break?
  0x20, 0x0E, // 0004: JR NZ,0x0014
  0xDB, 0x01, // 0006: IN A,(0x01)
  0xE6, 0x01, // 0008: AND 0x01          ; 受信あり?
  0x28, 0xF4, // 000A: JR Z,0x0000
  0xDB, 0x00, // 000C: IN A,(0x00)
  0xD3, 0x00, // 000E: OUT (0x00),A
  0x18, 0xEE, // 0010: JR 0x0000
  0x00, 0x00, // 0012: （未使用）
  0x3E, 0x03, // 0014: LD A,0x03         ← break
  0xD3, 0x01, // 0016: OUT (0x01),A      ; 受信 FIFO と Break を消す
  0x76, //       0018: HALT
] as const;

/** 0 終端の文字列を UART へ出す。 */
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

describe('CPU 経由: UART', () => {
  it('文字列を出力すると、takeOutput で受け取れる', () => {
    const machine = createMachine(PRINT_STRING, { 0x0020: [...ascii('HELLO, Z80!\r\n'), 0x00] });

    machine.runUntilHalt();

    expect(machine.uart.takeOutput()).toEqual(ascii('HELLO, Z80!\r\n'));
    expect(machine.uart.takeOutput()).toEqual([]);
  });

  it('届いた文字を送り返し、0x03 で止まる', () => {
    const machine = createMachine(UART_ECHO);
    machine.uart.receive([...ascii('Hi!'), 0x03]);

    machine.runUntilHalt();

    expect(machine.uart.takeOutput()).toEqual(ascii('Hi!'));
    expect(machine.uart.getState().rxCount).toBe(0);
    expect(machine.cpu.getState().A).toBe(0x03);
  });

  it('何も届いていない間は見張りを続け、届いたところから送り返す', () => {
    const machine = createMachine(UART_ECHO);

    machine.run(300);
    expect(machine.cpu.getState().halted).toBe(false);
    expect(machine.uart.takeOutput()).toEqual([]);

    machine.uart.receive(ascii('A'));
    machine.run(300);
    expect(machine.uart.takeOutput()).toEqual(ascii('A'));
    expect(machine.cpu.getState().halted).toBe(false);

    machine.uart.receive([...ascii('B'), 0x03]);
    machine.runUntilHalt();
    expect(machine.uart.takeOutput()).toEqual(ascii('B'));
  });

  it('見張りのループでステータスを何度読んでも、受信データは減らない', () => {
    const machine = createMachine(UART_ECHO);
    machine.uart.receive([...ascii('ABCDEFGH'), 0x03]);

    const results = machine.runUntilHalt();

    expect(machine.uart.takeOutput()).toEqual(ascii('ABCDEFGH'));
    const statusReads = results
      .flatMap((result) => result.ioEvents)
      .filter((event) => event.direction === 'in' && event.port === 0x01);
    expect(statusReads).toHaveLength(9);
    expect(statusReads.every((event) => event.value === 0x03)).toBe(true); // 受信あり + 送信可能
  });

  it('貼り付けのように一度に届いた 4096 バイトを、取りこぼさずに送り返す', () => {
    const machine = createMachine(UART_ECHO);
    const pasted = Array.from({ length: 4095 }, (_, index) => 0x20 + (index % 0x5F));
    expect(machine.uart.receive([...pasted, 0x03])).toBe(4096);

    machine.runUntilHalt(100_000);

    expect(machine.uart.takeOutput()).toEqual(pasted);
    expect(machine.uart.getState().rxDroppedCount).toBe(0);
  });

  it('受信 FIFO が空のときにデータを読むと、A は 0x00 になる', () => {
    const machine = createMachine([
      0xDB, 0x00, // IN A,(0x00)
      0x47, //       LD B,A
      0xDB, 0x01, // IN A,(0x01)
      0x76, //       HALT
    ]);
    machine.runUntilHalt();
    expect(machine.cpu.getState()).toMatchObject({ B: 0x00, A: 0x02 });
  });

  it('Break（Ctrl+C）を見つけると、FIFO と Break フラグを消して止まる', () => {
    const machine = createMachine(UART_ECHO_UNTIL_BREAK);

    machine.uart.receive(ascii('AB'));
    machine.run(300);
    expect(machine.uart.takeOutput()).toEqual(ascii('AB'));
    expect(machine.cpu.getState().halted).toBe(false);

    machine.uart.receive(ascii('C'));
    machine.uart.sendBreak();
    machine.runUntilHalt();

    // Break を先に調べるので、'C' と 0x03 は送り返されずに消される
    expect(machine.uart.takeOutput()).toEqual([]);
    expect(machine.uart.getState()).toMatchObject({
      rxCount: 0,
      breakDetected: false,
      rxInterruptEnabled: false,
    });
    expect(machine.cpu.getState().PC).toBe(0x0019);
  });

  it('Break を送らなければ、0x03 を受け取ってもただの文字として送り返す', () => {
    const machine = createMachine(UART_ECHO_UNTIL_BREAK);
    machine.uart.receive([0x41, 0x03, 0x42]);

    machine.run(300);

    expect(machine.uart.takeOutput()).toEqual([0x41, 0x03, 0x42]);
    expect(machine.cpu.getState().halted).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// LED・DIP スイッチ・7 セグ
// ---------------------------------------------------------------------------

describe('CPU 経由: LED と DIP スイッチ', () => {
  it('DIP スイッチを読み、反転して LED へ出す', () => {
    const machine = createMachine([
      0xDB, 0x11, // IN A,(0x11)
      0x2F, //       CPL
      0xD3, 0x10, // OUT (0x10),A
      0x76, //       HALT
    ]);
    machine.dip.setValue(0b1010_0101);

    machine.runUntilHalt();

    expect(machine.leds.value).toBe(0b0101_1010);
    expect(machine.dip.value).toBe(0b1010_0101);
  });

  it('スイッチを切り替えると、次に読んだときの値が変わる', () => {
    const machine = createMachine([
      0xDB, 0x11, // 0000: IN A,(0x11)    ← loop
      0xD3, 0x10, // 0002: OUT (0x10),A
      0x18, 0xFA, // 0004: JR 0x0000
    ]);

    machine.run(3);
    expect(machine.leds.value).toBe(0x00);

    machine.dip.toggle(0);
    machine.dip.toggle(7);
    machine.run(3);
    expect(machine.leds.value).toBe(0b1000_0001);

    machine.dip.toggle(0);
    machine.run(3);
    expect(machine.leds.value).toBe(0b1000_0000);
  });

  it('DJNZ のループで LED を 1 から 5 まで数え上げる', () => {
    const machine = createMachine([
      0x06, 0x05, // 0000: LD B,5
      0xAF, //       0002: XOR A
      0x3C, //       0003: INC A          ← loop
      0xD3, 0x10, // 0004: OUT (0x10),A
      0x10, 0xFB, // 0006: DJNZ 0x0003
      0x76, //       0008: HALT
    ]);

    const results = machine.runUntilHalt();

    expect(machine.leds.value).toBe(5);
    expect(
      results.flatMap((result) => result.ioEvents).map((event) => [event.port, event.value]),
    ).toEqual([
      [0x10, 1],
      [0x10, 2],
      [0x10, 3],
      [0x10, 4],
      [0x10, 5],
    ]);
  });

  it('出力専用のポート（LED・7 セグ）と予約ポート（0x20）を読むと 0xFF', () => {
    const machine = createMachine([
      0x3E, 0x3C, // LD A,0x3C
      0xD3, 0x10, // OUT (0x10),A
      0xDB, 0x10, // IN A,(0x10)
      0x47, //       LD B,A
      0xDB, 0x12, // IN A,(0x12)
      0x4F, //       LD C,A
      0xDB, 0x20, // IN A,(0x20)
      0x76, //       HALT
    ]);
    machine.runUntilHalt();
    expect(machine.cpu.getState()).toMatchObject({ B: 0xFF, C: 0xFF, A: 0xFF });
    expect(machine.leds.value).toBe(0x3C);
  });

  it('入力専用のポート（DIP スイッチ）と予約ポートへ書いても、何も変わらない', () => {
    const machine = createMachine([
      0x3E, 0xFF, // LD A,0xFF
      0xD3, 0x11, // OUT (0x11),A
      0xD3, 0x20, // OUT (0x20),A
      0xDB, 0x11, // IN A,(0x11)
      0x76, //       HALT
    ]);
    machine.dip.setValue(0x12);

    machine.runUntilHalt();

    expect(machine.cpu.getState().A).toBe(0x12);
    expect(machine.dip.value).toBe(0x12);
    expect(machine.leds.value).toBe(0x00);
    expect(machine.display.getState().digits).toEqual([0, 0, 0, 0]);
  });
});

describe('CPU 経由: 7 セグメント LED', () => {
  /** 0〜9 のセグメントの形（bit0 = a … bit6 = g）。 */
  const DIGIT_PATTERNS = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F];

  it('表から引いた形を、左の桁から順に 4 桁ぶん出す', () => {
    const machine = createMachine(
      [
        0x21, 0x40, 0x00, // LD HL,0x0040
        0x7E, //             LD A,(HL)
        0xD3, 0x12, //       OUT (0x12),A    ; 左端
        0x23, //             INC HL
        0x7E, //             LD A,(HL)
        0xD3, 0x13, //       OUT (0x13),A
        0x23, //             INC HL
        0x7E, //             LD A,(HL)
        0xD3, 0x14, //       OUT (0x14),A
        0x23, //             INC HL
        0x7E, //             LD A,(HL)
        0xD3, 0x15, //       OUT (0x15),A    ; 右端
        0x76, //             HALT
      ],
      { 0x0040: [DIGIT_PATTERNS[1]!, DIGIT_PATTERNS[2]!, DIGIT_PATTERNS[3]!, DIGIT_PATTERNS[4]!] },
    );

    machine.runUntilHalt();

    expect(machine.display.getState().digits).toEqual([0x06, 0x5B, 0x4F, 0x66]); // "1234"
  });

  it('数字を表で形に変換して、右端の桁に 0 から 9 まで順に出す', () => {
    // HL = 表の先頭 + 数字、で形を引く
    const machine = createMachine(
      [
        0x0E, 0x00, //       0000: LD C,0          ; 数字
        0x21, 0x40, 0x00, // 0002: LD HL,0x0040    ← loop
        0x06, 0x00, //       0005: LD B,0
        0x09, //             0007: ADD HL,BC
        0x7E, //             0008: LD A,(HL)
        0xD3, 0x15, //       0009: OUT (0x15),A
        0x0C, //             000B: INC C
        0x79, //             000C: LD A,C
        0xFE, 0x0A, //       000D: CP 10
        0x20, 0xF1, //       000F: JR NZ,0x0002
        0x76, //             0011: HALT
      ],
      { 0x0040: DIGIT_PATTERNS },
    );

    const results = machine.runUntilHalt();

    const written = results
      .flatMap((result) => result.ioEvents)
      .filter((event) => event.port === 0x15)
      .map((event) => event.value);
    expect(written).toEqual(DIGIT_PATTERNS);
    expect(machine.display.getState().digits).toEqual([0x00, 0x00, 0x00, 0x6F]);
  });
});
