import { describe, expect, it } from 'vitest';
import { Board, INTERRUPT_BUS_VALUE, runBatch } from '../../../src/core';
import type { ProgramImage, StepResult } from '../../../src/core';

// ボードの割り込み: UART の受信割り込みが INT の線につながっている（docs/architecture.md P4-6）。
//
// CPU 単体の受け付けは tests/core/cpu/interrupts.test.ts で確かめている。ここでは、配線・
// 連続実行（待ち・起床）・履歴（巻き戻し）を確かめる。

const HALT = 0x76;
const EI = 0xFB;

function image(entry: number, segments: Record<number, ArrayLike<number>>): ProgramImage {
  return {
    entry,
    segments: Object.entries(segments).map(([address, bytes]) => ({
      address: Number(address),
      bytes,
    })),
  };
}

function ascii(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

/**
 * 割り込みで動くエコー。主ループは HALT で待つだけ。
 *
 * 準備は 6 命令・44 T ステート。1 文字のエコーは、受け付けを含めて 12 命令・115 T ステート。
 */
const MAIN = [
  0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
  0x3E, 0x04, //       0003: LD A,0x04
  0xD3, 0x01, //       0005: OUT (0x01),A   ; 受信割り込みを許可
  0xED, 0x56, //       0007: IM 1
  EI, //               0009: EI
  HALT, //             000A: HALT           ← wait
  0x18, 0xFD, //       000B: JR 0x000A
] as const;

/** 割り込み処理（0x0038）。届いた文字を送り返し、LED に出す。0x03 なら、割り込みを禁止したまま戻る。 */
const HANDLER = [
  0xF5, //             0038: PUSH AF
  0xDB, 0x00, //       0039: IN A,(0x00)    ; 読むと、FIFO が空になれば線が下がる
  0xFE, 0x03, //       003B: CP 0x03
  0x28, 0x08, //       003D: JR Z,0x0047
  0xD3, 0x00, //       003F: OUT (0x00),A
  0xD3, 0x10, //       0041: OUT (0x10),A
  0xF1, //             0043: POP AF
  EI, //               0044: EI
  0xED, 0x4D, //       0045: RETI
  0xF1, //             0047: POP AF         ← quit
  0xC9, //             0048: RET            ; EI しない
] as const;

const SETUP_STEPS = 6;
const SETUP_T_STATES = 44;
const ECHO_STEPS = 12;
const ECHO_T_STATES = 115;
const LIMIT = { maxSteps: 10_000 } as const;

function createEchoBoard(main: readonly number[] = MAIN): Board {
  const board = new Board();
  board.loadProgram(image(0x0000, { 0x0000: main, 0x0038: HANDLER }));
  return board;
}

/** 準備を終えて、割り込みを待っているボード。 */
function createWaitingBoard(): Board {
  const board = createEchoBoard();
  expect(runBatch(board, LIMIT)).toMatchObject({ steps: SETUP_STEPS, stopReason: 'waiting' });
  return board;
}

/** 巻き戻しの対象になる状態の写し（UART の送信側は対象ではないので、含めない）。 */
function rewindable(board: Board) {
  const { rxCount, rxDroppedCount, breakDetected, rxInterruptEnabled } = board.uart.getState();
  return {
    cpu: board.cpu.getState(),
    stack: Array.from({ length: 8 }, (_, index) => board.memory.peek(0xEFF8 + index)),
    uart: { received: board.uart.peekReceived(), rxCount, rxDroppedCount, breakDetected, rxInterruptEnabled },
    leds: board.leds.getState(),
    interruptPending: board.cpu.interruptPending,
    totalSteps: board.totalSteps,
    totalTStates: board.totalTStates,
  };
}

function output(board: Board): string {
  return String.fromCharCode(...board.uart.takeOutput());
}

describe('Board: 割り込みの配線', () => {
  it('データバスの値は 0xFF 固定', () => {
    expect(INTERRUPT_BUS_VALUE).toBe(0xFF);
  });

  it('INT の線は、UART の受信割り込みの要求そのもの（許可 かつ FIFO が空でない）', () => {
    const board = new Board();
    board.cpu.setState({ IFF1: true, IFF2: true });
    expect(board.cpu.interruptPending).toBe(false);
    board.uart.receive(0x41);
    expect(board.cpu.interruptPending).toBe(false);
    board.io.write(0x01, 0x04);
    expect(board.cpu.interruptPending).toBe(true);
    board.io.read(0x00);
    expect(board.cpu.interruptPending).toBe(false);
  });

  it('IM 1: 受信で 0x0038 へ飛ぶ（13 T ステート）', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);

    const result = board.step();

    expect(result).toEqual({
      status: 'interrupt',
      interrupt: 'INT',
      pc: 0x000B,
      bytes: [],
      tStates: 13,
      halted: false,
      stateChanges: [
        { key: 'SP', oldValue: 0xF000, newValue: 0xEFFE },
        { key: 'PC', oldValue: 0x000B, newValue: 0x0038 },
        { key: 'R', oldValue: 0x07, newValue: 0x08 },
        { key: 'IFF1', oldValue: 1, newValue: 0 },
        { key: 'IFF2', oldValue: 1, newValue: 0 },
        { key: 'halted', oldValue: 1, newValue: 0 },
      ],
      changedFlags: 0,
      memoryReads: [],
      memoryWrites: [
        { address: 0xEFFF, oldValue: 0x00, newValue: 0x00, status: 'written' },
        { address: 0xEFFE, oldValue: 0x00, newValue: 0x0B, status: 'written' },
      ],
      ioEvents: [],
    } satisfies StepResult);
    // 受け付けただけでは、文字は読まれていない（線も上がったまま。IFF1 が 0 なので、受け付けは 1 回）
    expect(board.uart.peekReceived()).toEqual([0x41]);
    expect(board.uart.interruptRequested).toBe(true);
    expect(board.cpu.interruptPending).toBe(false);
  });

  it('IM 0: データバスが 0xFF（RST 38H）なので、IM 1 と同じ 0x0038 へ飛ぶ（13 T ステート）', () => {
    const main: number[] = [...MAIN];
    main[8] = 0x46; // IM 0
    const board = createEchoBoard(main);
    runBatch(board, LIMIT);
    expect(board.cpu.getState().IM).toBe(0);
    board.uart.receive(0x41);
    expect(board.step()).toMatchObject({ status: 'interrupt', interrupt: 'INT', tStates: 13 });
    expect(board.cpu.pc).toBe(0x0038);
    expect(runBatch(board, LIMIT).stopReason).toBe('waiting');
    expect(output(board)).toBe('A');
  });

  it('IM 2: I × 256 + 0xFF の番地から、飛び先を読む（19 T ステート）', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [
          0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
          0x3E, 0x40, //       0003: LD A,0x40
          0xED, 0x47, //       0005: LD I,A
          0x3E, 0x04, //       0007: LD A,0x04
          0xD3, 0x01, //       0009: OUT (0x01),A
          0xED, 0x5E, //       000B: IM 2
          EI, //               000D: EI
          HALT, //             000E: HALT          ← wait
          0x18, 0xFD, //       000F: JR 0x000E
        ],
        // 割り込み処理: 読んだ文字を LED に出す
        0x0100: [0xDB, 0x00, 0xD3, 0x10, EI, 0xED, 0x4D],
        // 表（RAM。0x40FF と 0x4100）: 0x0100
        0x40FF: [0x00, 0x01],
      }),
    );
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: 8, stopReason: 'waiting' });
    board.uart.receive(0x5A);

    const result = board.step();

    expect(result).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: 0x000F, tStates: 19 });
    expect(result.memoryReads).toEqual([
      { address: 0x40FF, value: 0x00, kind: 'data' },
      { address: 0x4100, value: 0x01, kind: 'data' },
    ]);
    expect(board.cpu.pc).toBe(0x0100);
    expect(runBatch(board, LIMIT).stopReason).toBe('waiting');
    expect(board.leds.getState().value).toBe(0x5A);
  });

  it('受信割り込みを許可していなければ、文字が届いても割り込まない', () => {
    const main: number[] = [...MAIN];
    main[4] = 0x00; // LD A,0x00（許可しない）
    const board = createEchoBoard(main);
    expect(runBatch(board, LIMIT).stopReason).toBe('waiting');
    board.uart.receive(ascii('ABC'));
    expect(runBatch(board, LIMIT)).toEqual({ steps: 0, tStates: 0, stopReason: 'waiting', last: undefined });
    expect(board.step().status).toBe('halted');
    expect(board.uart.peekReceived()).toEqual(ascii('ABC'));
  });

  it('Reset で、割り込みの要求も、受け付けの状態も消える', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);
    expect(board.cpu.interruptPending).toBe(true);
    board.reset();
    expect(board.cpu.interruptPending).toBe(false);
    expect(board.uart.interruptRequested).toBe(false);
    expect(board.cpu.getState()).toMatchObject({ IFF1: false, IFF2: false, IM: 0, halted: false, eiDelay: false });
  });
});

describe('runBatch: 割り込み待ち（waiting）', () => {
  it('EI の後の HALT で、待ちに入る（HALT までは実行する）', () => {
    const board = createEchoBoard();

    const summary = runBatch(board, LIMIT);

    expect(summary).toMatchObject({ steps: SETUP_STEPS, tStates: SETUP_T_STATES, stopReason: 'waiting' });
    expect(summary.last).toMatchObject({ status: 'executed', pc: 0x000A, bytes: [HALT], halted: true });
    expect(board.cpu.getState()).toMatchObject({ halted: true, IFF1: true, IFF2: true, IM: 1, PC: 0x000B });
  });

  it('待っているあいだは、何も進めない（命令数・T ステート・R・履歴）', () => {
    const board = createWaitingBoard();
    const before = rewindable(board);
    const length = board.history.length;

    for (let i = 0; i < 5; i++) {
      expect(runBatch(board, LIMIT)).toEqual({ steps: 0, tStates: 0, stopReason: 'waiting', last: undefined });
    }
    expect(runBatch(board, { maxTStates: 1_000_000 }).stopReason).toBe('waiting');
    // 上限が 0 でも、待ちは待ち
    expect(runBatch(board, { maxSteps: 0 }).stopReason).toBe('waiting');

    expect(rewindable(board)).toEqual(before);
    expect(board.history.length).toBe(length);
    expect(board.cpu.getState().R).toBe(0x07);
  });

  it('Step は、待っているあいだも停止中の 1 サイクル（4 T ステート、R +1）を進め、履歴にも残す', () => {
    const board = createWaitingBoard();
    const result = board.step();
    expect(result).toMatchObject({ status: 'halted', tStates: 4, halted: true, interrupt: undefined });
    expect(board.totalSteps).toBe(SETUP_STEPS + 1);
    expect(board.totalTStates).toBe(SETUP_T_STATES + 4);
    expect(board.history.length).toBe(SETUP_STEPS + 1);
    expect(board.cpu.getState().R).toBe(0x08);
    // その後も、待ちのまま
    expect(runBatch(board, LIMIT).stopReason).toBe('waiting');
  });

  it('文字が届くと、受け付けて処理を実行し、また待ちに入る', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);

    const summary = runBatch(board, LIMIT);

    expect(summary).toMatchObject({ steps: ECHO_STEPS, tStates: ECHO_T_STATES, stopReason: 'waiting' });
    expect(summary.last).toMatchObject({ status: 'executed', pc: 0x000A, halted: true });
    expect(output(board)).toBe('A');
    expect(board.leds.getState().value).toBe(0x41);
    expect(board.cpu.getState()).toMatchObject({ SP: 0xF000, PC: 0x000B, halted: true, IFF1: true });
    expect(board.totalSteps).toBe(SETUP_STEPS + ECHO_STEPS);
    expect(board.totalTStates).toBe(SETUP_T_STATES + ECHO_T_STATES);
  });

  it('まとめて届いた文字は、1 文字ずつ割り込んで処理する（スタックは深くならない）', () => {
    const board = createWaitingBoard();
    board.uart.receive(ascii('Hello'));

    const summary = runBatch(board, LIMIT);

    // 2 文字目からは、RETI の直後に（主ループへ戻らずに）次を受け付ける: 1 文字あたり 10 命令
    expect(summary).toMatchObject({ steps: 10 * 5 + 2, stopReason: 'waiting' });
    expect(output(board)).toBe('Hello');
    expect(board.cpu.getState().SP).toBe(0xF000);
    // いちばん深いところでも、戻り先（2 バイト）と PUSH AF（2 バイト）の 4 バイトまで
    expect([board.memory.peek(0xEFFA), board.memory.peek(0xEFFB)]).toEqual([0x00, 0x00]);
    expect(board.memory.peek(0xEFFE)).toBe(0x0B);
  });

  it('待ちと受信を繰り返せる', () => {
    const board = createWaitingBoard();
    let text = '';
    for (const character of 'Z80') {
      board.uart.receive(character.charCodeAt(0));
      expect(runBatch(board, LIMIT)).toMatchObject({ steps: ECHO_STEPS, stopReason: 'waiting' });
      text += output(board);
    }
    expect(text).toBe('Z80');
    expect(board.totalSteps).toBe(SETUP_STEPS + ECHO_STEPS * 3);
  });

  it('Ctrl+C（Break）も受信割り込みとして届く。処理が EI せずに戻れば、次の HALT で止まる（halted）', () => {
    const board = createWaitingBoard();
    board.uart.sendBreak();

    const summary = runBatch(board, LIMIT);

    // 受け付け / PUSH AF / IN / CP / JR Z（成立）/ POP AF / RET / JR / HALT
    expect(summary).toMatchObject({ steps: 9, stopReason: 'halted' });
    expect(board.cpu.getState()).toMatchObject({ halted: true, IFF1: false, IFF2: false, SP: 0xF000 });
    expect(board.uart.getState().breakDetected).toBe(true);
    expect(output(board)).toBe('');
    // もう割り込みでは起きない
    board.uart.receive(0x41);
    expect(runBatch(board, LIMIT)).toEqual({ steps: 0, tStates: 0, stopReason: 'halted', last: undefined });
  });

  it('DI のまま HALT したら、文字が届いていても halted', () => {
    const board = new Board();
    board.loadProgram(image(0x0000, { 0x0000: [0x3E, 0x04, 0xD3, 0x01, HALT] }));
    board.uart.receive(0x41);
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: 3, stopReason: 'halted' });
    expect(board.uart.interruptRequested).toBe(true);
    expect(board.cpu.interruptPending).toBe(false);
  });

  it('待ち（waiting）か停止（halted）かは、IFF1 で決まる（IFF2 ではない）', () => {
    // NMI の処理の中の HALT: IFF1 = 0、IFF2 = 1（NMI の前の許可を覚えている）。INT では起きない
    const inNmi = new Board();
    inNmi.loadProgram(
      image(0x0000, {
        0x0000: [0x31, 0x00, 0xF0, EI, 0x00, 0x18, 0xFD], // LD SP / EI / loop: NOP / JR loop
        0x0066: [HALT],
      }),
    );
    runBatch(inNmi, { maxSteps: 4 });
    inNmi.cpu.requestNmi();
    expect(runBatch(inNmi, LIMIT)).toMatchObject({ steps: 2, stopReason: 'halted' });
    expect(inNmi.cpu.getState()).toMatchObject({ halted: true, IFF1: false, IFF2: true });
    expect(runBatch(inNmi, LIMIT)).toEqual({ steps: 0, tStates: 0, stopReason: 'halted', last: undefined });

    // 逆の組み合わせ（IFF1 = 1、IFF2 = 0。実行では作れないので、状態を直接入れる）は、待ち
    const board = new Board();
    board.loadProgram(image(0x0000, { 0x0000: [HALT] }));
    board.cpu.setState({ IFF1: true, IFF2: false });
    board.history.clear();
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: 1, stopReason: 'waiting' });
    expect(runBatch(board, LIMIT)).toEqual({ steps: 0, tStates: 0, stopReason: 'waiting', last: undefined });
  });

  it('文字が先に届いていれば、HALT の直後に受け付けて、待ちに入らず続ける', () => {
    const board = createEchoBoard();
    board.uart.receive(0x41);
    const summary = runBatch(board, LIMIT);
    expect(summary).toMatchObject({ steps: SETUP_STEPS + ECHO_STEPS, stopReason: 'waiting' });
    expect(output(board)).toBe('A');
  });

  it('実行中（HALT していない）でも、命令と命令のあいだで受け付ける', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [
          0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
          0x3E, 0x04, //       0003: LD A,0x04
          0xD3, 0x01, //       0005: OUT (0x01),A
          0xED, 0x56, //       0007: IM 1
          EI, //               0009: EI
          0x04, //             000A: INC B        ← loop
          0x18, 0xFD, //       000B: JR 0x000A
        ],
        0x0038: HANDLER,
      }),
    );
    runBatch(board, { maxSteps: 105 });
    board.uart.receive(0x41);

    const summary = runBatch(board, { maxSteps: 100 });

    expect(summary).toMatchObject({ steps: 100, stopReason: 'limit' });
    expect(output(board)).toBe('A');
    // 受け付けは 1 命令に数える（100 = 受け付け 1 + 処理 9 + 主ループ 90）
    const interrupts = Array.from({ length: board.history.length }, (_, index) => board.history.resultAt(index + 1))
      .filter((result) => result?.status === 'interrupt');
    expect(interrupts).toHaveLength(1);
    expect(interrupts[0]).toMatchObject({ interrupt: 'INT', tStates: 13 });
    expect([0x000A, 0x000B]).toContain(interrupts[0]?.pc);
  });
});

describe('runBatch: 割り込みと、上限・ブレークポイント', () => {
  it('受け付けは 1 命令・13 T ステートとして、上限に数える', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);

    const first = runBatch(board, { maxSteps: 1 });
    expect(first).toMatchObject({ steps: 1, tStates: 13, stopReason: 'limit' });
    expect(first.last).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: 0x000B });
    expect(board.cpu.pc).toBe(0x0038);

    // 続きは、処理の最初の命令から
    const second = runBatch(board, { maxTStates: 1 });
    expect(second).toMatchObject({ steps: 1, tStates: 11, stopReason: 'limit' });
    expect(second.last).toMatchObject({ status: 'executed', pc: 0x0038 });
  });

  it('上限が 0 なら、割り込みが来ていても受け付けない（limit）', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);
    expect(runBatch(board, { maxSteps: 0 })).toEqual({ steps: 0, tStates: 0, stopReason: 'limit', last: undefined });
    expect(board.cpu.getState().halted).toBe(true);
  });

  it('割り込み処理の先頭のブレークポイントで止まる（受け付けた後、最初の命令の前）', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);

    const summary = runBatch(board, { ...LIMIT, breakpoints: new Set([0x0038]) });

    expect(summary).toMatchObject({ steps: 1, tStates: 13, stopReason: 'breakpoint' });
    expect(summary.last).toMatchObject({ status: 'interrupt' });
    expect(board.cpu.pc).toBe(0x0038);
    expect(board.uart.peekReceived()).toEqual([0x41]);
  });

  it('次のステップが受け付けなら、PC（戻り先）のブレークポイントでは止まらない。処理から戻って、その命令の前で止まる', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);
    const breakpoints = new Set([0x000B]);

    const summary = runBatch(board, { ...LIMIT, breakpoints });

    // 受け付け + 処理の 9 命令（RETI まで）
    expect(summary).toMatchObject({ steps: 10, stopReason: 'breakpoint' });
    expect(summary.last).toMatchObject({ status: 'executed', pc: 0x0045 });
    expect(board.cpu.pc).toBe(0x000B);
    expect(output(board)).toBe('A');
    // 再開すると、JR と HALT を実行して待ちに入る
    expect(runBatch(board, { ...LIMIT, breakpoints, ignoreBreakpointAtStart: true })).toMatchObject({
      steps: 2,
      stopReason: 'waiting',
    });
  });

  it('割り込みが来ていなければ、今までどおり PC のブレークポイントで止まる', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [0x31, 0x00, 0xF0, 0x3E, 0x04, 0xD3, 0x01, 0xED, 0x56, EI, 0x00, 0x00, 0x18, 0xFC],
        0x0038: HANDLER,
      }),
    );
    // 0x000B（2 つめの NOP）。主ループを回るたびに止まる
    const breakpoints = new Set([0x000B]);
    expect(runBatch(board, { ...LIMIT, breakpoints })).toMatchObject({ steps: 6, stopReason: 'breakpoint' });
    expect(runBatch(board, { ...LIMIT, breakpoints, ignoreBreakpointAtStart: true })).toMatchObject({
      steps: 3,
      stopReason: 'breakpoint',
    });
    // 文字が届いていて、次が受け付けなら、通り過ぎる（処理から戻った後、0x000B の前で止まる）
    board.uart.receive(0x42);
    const summary = runBatch(board, { ...LIMIT, breakpoints });
    expect(summary).toMatchObject({ steps: 10, stopReason: 'breakpoint' });
    expect(board.leds.getState().value).toBe(0x42);
  });

  it('NMI の控えがあっても、受け付けの前では止まらない', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [0x31, 0x00, 0xF0, 0x00, 0x18, 0xFD],
        0x0066: [0xED, 0x45], // RETN
      }),
    );
    runBatch(board, { maxSteps: 2 });
    expect(board.cpu.pc).toBe(0x0004);
    board.cpu.requestNmi();
    const summary = runBatch(board, { ...LIMIT, breakpoints: new Set([0x0004]) });
    expect(summary).toMatchObject({ steps: 2, stopReason: 'breakpoint' });
    expect(summary.last).toMatchObject({ status: 'executed', pc: 0x0066 });
  });

  it('過去の位置（待っていて、文字が届いている）から記録を当てて進むときも、受け付けの前では止まらない', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);
    runBatch(board, LIMIT);
    board.history.seek(SETUP_STEPS);
    expect(board.cpu.interruptPending).toBe(true);

    const summary = runBatch(board, { ...LIMIT, breakpoints: new Set([0x000B]) });

    expect(summary).toMatchObject({ steps: 10, stopReason: 'breakpoint' });
    expect(board.history.isAtLatest).toBe(false);
  });

  it('LDIR の途中で割り込まれたら、処理から戻ってきたところで、もう一度 LDIR の前で止まる', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [
          0x31, 0x00, 0xF0, // 0000: LD SP,0xF000
          0x3E, 0x04, //       0003: LD A,0x04
          0xD3, 0x01, //       0005: OUT (0x01),A
          0xED, 0x56, //       0007: IM 1
          EI, //               0009: EI
          0x21, 0x00, 0x00, // 000A: LD HL,0x0000
          0x11, 0x00, 0x80, // 000D: LD DE,0x8000
          0x01, 0x05, 0x00, // 0010: LD BC,5
          0xED, 0xB0, //       0013: LDIR
          HALT, //             0015: HALT
        ],
        // 割り込み処理: 読んだ文字を LED に出す
        0x0038: [0xF5, 0xDB, 0x00, 0xD3, 0x10, 0xF1, EI, 0xED, 0x4D],
      }),
    );
    const breakpoints = new Set([0x0013]);
    expect(runBatch(board, { ...LIMIT, breakpoints })).toMatchObject({ steps: 8, stopReason: 'breakpoint' });
    // 2 回ぶんだけ写す
    runBatch(board, { maxSteps: 2, breakpoints, ignoreBreakpointAtStart: true });
    expect(board.cpu.getState()).toMatchObject({ PC: 0x0013, C: 0x03 });

    board.uart.receive(0x5A);
    const interrupted = runBatch(board, { ...LIMIT, breakpoints });

    // 受け付け + 処理の 6 命令。戻った先（LDIR）の前で止まる
    expect(interrupted).toMatchObject({ steps: 7, stopReason: 'breakpoint' });
    expect(interrupted.last).toMatchObject({ status: 'executed', bytes: [0xED, 0x4D] });
    expect(board.leds.getState().value).toBe(0x5A);
    expect(board.cpu.getState()).toMatchObject({ PC: 0x0013, C: 0x03 });

    // 再開すると、残りの 3 回を写して HALT で待つ
    expect(runBatch(board, { ...LIMIT, breakpoints, ignoreBreakpointAtStart: true })).toMatchObject({
      steps: 4,
      stopReason: 'waiting',
    });
    expect(board.cpu.getState().C).toBe(0x00);
  });

  it('待ちに入っている（割り込みが来ていない）あいだは、ブレークポイントより待ちが先', () => {
    const board = createWaitingBoard();
    expect(runBatch(board, { ...LIMIT, breakpoints: new Set([0x000B]) }).stopReason).toBe('waiting');
  });
});

describe('割り込みと履歴', () => {
  /** 準備 → 'A' を受信 → エコーして待ち、までを 1 命令ずつ進め、各位置の状態と結果を控える。 */
  function recordEcho() {
    const board = createEchoBoard();
    const states = [rewindable(board)];
    const results: StepResult[] = [];
    const advance = (count: number): void => {
      for (let i = 0; i < count; i++) {
        results.push(board.step());
        states.push(rewindable(board));
      }
    };
    advance(SETUP_STEPS);
    board.uart.receive(0x41);
    // 命令の外で入った入力は、直前の記録に付く。位置 6 の状態は、入力の後のもの
    states[SETUP_STEPS] = rewindable(board);
    advance(ECHO_STEPS);
    return { board, states, results };
  }

  it('受け付けは、1 件の記録になる。resultAt は、実行したときの結果と同じ', () => {
    const { board, results } = recordEcho();
    expect(board.history.length).toBe(SETUP_STEPS + ECHO_STEPS);
    expect(results[SETUP_STEPS]).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: 0x000B, bytes: [] });
    for (const [index, result] of results.entries()) {
      expect(board.history.resultAt(index + 1), `位置 ${index + 1}`).toEqual(result);
    }
    // 受け付け以外の記録には、割り込みの種類が付かない
    expect(results.filter(({ interrupt }) => interrupt !== undefined)).toHaveLength(1);
  });

  it('1 つずつ戻ると、受け付ける前（HALT で待っていて、文字が届いている状態）まで戻る', () => {
    const { board, states } = recordEcho();
    for (let position = states.length - 2; position >= 0; position--) {
      expect(board.history.stepBack()).toBe(true);
      expect(rewindable(board), `位置 ${position}`).toEqual(states[position]);
    }
    expect(board.history.stepBack()).toBe(false);
  });

  it('受け付けの直前と直後を行き来できる（SP・スタック・IFF・halted・割り込みの要求が戻る）', () => {
    const { board, states } = recordEcho();
    board.history.seek(SETUP_STEPS + 1);
    expect(rewindable(board)).toEqual(states[SETUP_STEPS + 1]);
    expect(board.cpu.getState()).toMatchObject({ PC: 0x0038, SP: 0xEFFE, IFF1: false, halted: false });
    expect(board.lastStep).toMatchObject({ status: 'interrupt', interrupt: 'INT' });

    board.history.stepBack();
    expect(rewindable(board)).toEqual(states[SETUP_STEPS]);
    expect(board.cpu.getState()).toMatchObject({ PC: 0x000B, SP: 0xF000, IFF1: true, halted: true });
    expect(board.cpu.interruptPending).toBe(true);
    expect(board.lastStep).toMatchObject({ status: 'executed', bytes: [HALT] });

    // 文字が届く前（HALT の前）まで戻ると、要求も消える
    board.history.stepBack();
    expect(board.uart.peekReceived()).toEqual([]);
    expect(board.cpu.interruptPending).toBe(false);

    board.history.stepForward();
    board.history.stepForward();
    expect(rewindable(board)).toEqual(states[SETUP_STEPS + 1]);
  });

  it('どの位置からどの位置へ移っても、その位置の状態になる', () => {
    const { board, states } = recordEcho();
    const last = states.length - 1;
    for (const position of [0, last, 7, 6, 15, 5, 16, 8, 0, 17, last]) {
      board.history.seek(position);
      expect(rewindable(board), `位置 ${position}`).toEqual(states[position]);
    }
  });

  it('過去の位置からの Step は、記録を当てる（受け付けも、実行し直さない。出力は 2 度出ない）', () => {
    const { board, states, results } = recordEcho();
    expect(output(board)).toBe('A');
    board.history.seek(0);
    for (const [index, result] of results.entries()) {
      expect(board.step(), `位置 ${index + 1}`).toEqual(result);
      expect(rewindable(board), `位置 ${index + 1}`).toEqual(states[index + 1]);
    }
    expect(output(board)).toBe('');
    expect(board.history.isAtLatest).toBe(true);
  });

  it('過去の位置からの連続実行は、記録を当てながら進み、最新の位置で待ちに入る', () => {
    const { board, states } = recordEcho();
    output(board);
    board.history.seek(0);
    const summary = runBatch(board, LIMIT);
    expect(summary).toMatchObject({
      steps: SETUP_STEPS + ECHO_STEPS,
      tStates: SETUP_T_STATES + ECHO_T_STATES,
      stopReason: 'waiting',
    });
    expect(rewindable(board)).toEqual(states.at(-1));
    expect(output(board)).toBe('');
  });

  it('過去の位置（待っていて、文字が届いている）からの連続実行は、受け付けの記録から当てる', () => {
    const { board, states } = recordEcho();
    board.history.seek(SETUP_STEPS);
    const summary = runBatch(board, { maxSteps: 1 });
    expect(summary).toMatchObject({ steps: 1, tStates: 13, stopReason: 'limit' });
    expect(summary.last).toMatchObject({ status: 'interrupt', interrupt: 'INT' });
    expect(rewindable(board)).toEqual(states[SETUP_STEPS + 1]);
    expect(board.history.isAtLatest).toBe(false);
  });

  it('過去の位置で文字が入ると、そこから先の記録を捨てて、新しい入力で進む', () => {
    const { board } = recordEcho();
    output(board);
    // HALT の前（EI を実行する前）へ戻る。'A' は、まだ届いていない
    board.history.seek(4);
    expect(board.uart.peekReceived()).toEqual([]);

    board.uart.receive(0x42);

    expect(board.history.length).toBe(4);
    expect(board.history.isAtLatest).toBe(true);
    const summary = runBatch(board, LIMIT);
    // EI / HALT / エコー（12 命令）
    expect(summary).toMatchObject({ steps: 2 + ECHO_STEPS, stopReason: 'waiting' });
    expect(output(board)).toBe('B');
    expect(board.leds.getState().value).toBe(0x42);
  });

  it('過去の位置では、停止して待っていても、Step で作った停止中の 1 サイクルの記録を当てて進む', () => {
    const board = createWaitingBoard();
    // Step で停止中の 1 サイクルを 3 回進め、文字を受けてから、連続実行で処理して待ちに入る
    board.step();
    board.step();
    board.step();
    board.uart.receive(0x41);
    runBatch(board, LIMIT);
    const latest = rewindable(board);
    const length = board.history.length;
    expect(length).toBe(SETUP_STEPS + 3 + ECHO_STEPS);
    output(board);

    // HALT を実行した直後（停止中の 1 サイクルの前）へ戻る。文字はまだ届いていない
    board.history.seek(SETUP_STEPS);
    expect(board.cpu.interruptPending).toBe(false);
    expect(board.cpu.getState()).toMatchObject({ halted: true, IFF1: true });

    const summary = runBatch(board, LIMIT);

    // 記録の残り（停止中の 1 サイクル 3 回 + 受け付けと処理）をすべて当て、最新の位置で待ちに入る
    expect(summary).toMatchObject({ steps: 3 + ECHO_STEPS, tStates: 3 * 4 + ECHO_T_STATES, stopReason: 'waiting' });
    expect(board.history.isAtLatest).toBe(true);
    expect(rewindable(board)).toEqual(latest);
    expect(output(board)).toBe('');
  });

  it('過去の位置の停止中の 1 サイクルも、上限に数える（1 つずつ当てる）', () => {
    const board = createWaitingBoard();
    board.step();
    board.step();
    board.history.seek(SETUP_STEPS);
    expect(runBatch(board, { maxSteps: 1 })).toMatchObject({ steps: 1, tStates: 4, stopReason: 'limit' });
    expect(board.history.position).toBe(SETUP_STEPS + 1);
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: 1, tStates: 4, stopReason: 'waiting' });
    expect(board.history.isAtLatest).toBe(true);
  });

  it('割り込みでは起きない停止（IFF1 = 0）でも、過去の位置では記録を当てて最新まで進み、そこで halted', () => {
    const board = new Board();
    board.loadProgram(image(0x0000, { 0x0000: [0x00, HALT] }));
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: 2, stopReason: 'halted' });
    board.step();
    board.step();
    expect(board.history.length).toBe(4);

    board.history.seek(2);
    expect(runBatch(board, LIMIT)).toEqual({
      steps: 2,
      tStates: 8,
      stopReason: 'halted',
      last: board.history.resultAt(4),
    });
    expect(board.history.isAtLatest).toBe(true);
    // 最新の位置では、今までどおり何も進めない
    expect(runBatch(board, LIMIT)).toEqual({ steps: 0, tStates: 0, stopReason: 'halted', last: undefined });
  });

  it('待っているあいだに入った文字は、直前の記録（HALT）に付く: 戻すと消え、進めると戻る', () => {
    const board = createWaitingBoard();
    board.uart.receive(0x41);
    expect(board.history.length).toBe(SETUP_STEPS);
    expect(board.cpu.interruptPending).toBe(true);

    board.history.stepBack();
    expect(board.uart.peekReceived()).toEqual([]);
    board.history.stepForward();
    expect(board.uart.peekReceived()).toEqual([0x41]);
    expect(board.cpu.interruptPending).toBe(true);
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: ECHO_STEPS, stopReason: 'waiting' });
  });

  it('記録を切っていても、割り込みは同じように動く', () => {
    const board = createEchoBoard();
    board.history.setRecording(false);
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: SETUP_STEPS, stopReason: 'waiting' });
    board.uart.receive(ascii('OK'));
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: 22, stopReason: 'waiting' });
    expect(output(board)).toBe('OK');
    expect(board.history.length).toBe(0);
    expect(board.totalSteps).toBe(SETUP_STEPS + 22);
    // 記録が無くても、直前のステップの結果は読める
    board.uart.receive(0x41);
    expect(board.step()).toMatchObject({ status: 'interrupt', interrupt: 'INT' });
    expect(board.lastStep).toMatchObject({ status: 'interrupt', interrupt: 'INT' });
  });

  it('履歴がいっぱいになって古い記録が捨てられても、受け付けの記録は種類を保つ', () => {
    const board = new Board({ historyCapacity: 16 });
    board.loadProgram(image(0x0000, { 0x0000: MAIN, 0x0038: HANDLER }));
    runBatch(board, LIMIT);
    board.uart.receive(ascii('AB'));
    runBatch(board, LIMIT);
    // 最後の 16 件: …（1 文字目の処理の終わり）/ 2 文字目の受け付け / 処理 9 / JR / HALT
    expect(board.history.length).toBe(16);
    const kinds = Array.from({ length: 16 }, (_, index) => board.history.resultAt(index + 1)?.status);
    expect(kinds.filter((status) => status === 'interrupt')).toHaveLength(1);
    expect(board.history.resultAt(5)).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: 0x000B });
    board.history.seek(4);
    expect(board.cpu.interruptPending).toBe(true);
    board.history.seek(16);
    expect(board.cpu.getState()).toMatchObject({ halted: true, SP: 0xF000 });
  });
});

describe('NMI と履歴（ボードに発生元は無い。CPU の requestNmi() を直接呼ぶ）', () => {
  function createNmiBoard(): Board {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [0x31, 0x00, 0xF0, 0x04, 0x18, 0xFD], // LD SP,0xF000 / loop: INC B / JR loop
        0x0066: [0x0C, 0xED, 0x45], //                   INC C / RETN
      }),
    );
    return board;
  }

  it('最新の位置で控えた NMI は、次のステップで受け付けられ、1 件の記録になる', () => {
    const board = createNmiBoard();
    runBatch(board, { maxSteps: 4 });
    board.cpu.requestNmi();
    // 控えただけでは、履歴は増えない。直前の命令の結果は、履歴から読める
    expect(board.history.length).toBe(4);
    expect(board.lastStep).toEqual(board.history.resultAt(4));

    const result = board.step();

    expect(result).toMatchObject({ status: 'interrupt', interrupt: 'NMI', tStates: 11, bytes: [] });
    expect(board.cpu.pc).toBe(0x0066);
    expect(board.history.resultAt(5)).toEqual(result);
    expect(board.lastStep).toEqual(result);

    // 処理（INC C / RETN）を終えて、主ループへ戻る
    const summary = runBatch(board, { maxSteps: 4 });
    expect(summary.stopReason).toBe('limit');
    expect(board.cpu.getState()).toMatchObject({ C: 0x01, SP: 0xF000, nmiPending: false });
  });

  it('受け付けの前へ戻ると、控えも戻る。進めると、記録どおりに受け付ける', () => {
    const board = createNmiBoard();
    runBatch(board, { maxSteps: 4 });
    board.cpu.requestNmi();
    const before = board.cpu.getState();
    board.step();
    const after = board.cpu.getState();
    runBatch(board, { maxSteps: 3 });

    board.history.seek(4);
    expect(board.cpu.getState()).toEqual(before);
    expect(before.nmiPending).toBe(true);
    expect(board.cpu.interruptPending).toBe(true);

    board.history.stepForward();
    expect(board.cpu.getState()).toEqual(after);
    expect(after.nmiPending).toBe(false);
    expect(board.lastStep).toMatchObject({ status: 'interrupt', interrupt: 'NMI' });

    // さらに前（控える前に実行した命令の前）へ戻ると、控えは無い
    board.history.seek(3);
    expect(board.cpu.getState().nmiPending).toBe(false);
  });

  it('連続実行でも受け付ける。IFF1 = 0 の HALT からも起きる', () => {
    const board = new Board();
    board.loadProgram(
      image(0x0000, {
        0x0000: [0x31, 0x00, 0xF0, HALT, 0x04, HALT], // LD SP / HALT / INC B / HALT
        0x0066: [0xED, 0x45], //                         RETN
      }),
    );
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: 2, stopReason: 'halted' });
    board.cpu.requestNmi();
    // 受け付け / RETN / INC B / HALT
    expect(runBatch(board, LIMIT)).toMatchObject({ steps: 4, tStates: 11 + 14 + 4 + 4, stopReason: 'halted' });
    expect(board.cpu.getState()).toMatchObject({ B: 0x01, halted: true });
  });
});
