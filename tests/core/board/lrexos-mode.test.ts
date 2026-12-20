// lrexos モードのボード（Stage 4a のステップ 2: 骨組みと、履歴の分岐の禁止）。
// 要件: Stage 4a「lrexos モード」「履歴の分岐の禁止」。設計: docs/architecture.md S4a-3・S4a-4。
//
// - 骨組み: 全 64 KB が RAM、つなぐデバイス、方針、ポートの固定
// - R1〜R12（S4a-4 (a)。R6・R7 は、tests/core/history/forbid-devices.test.ts）
// - 入口の棚卸し（S4a-3 (h)）を、過去位置と、Reset が要る状態で
// - 再生の失敗・実行の途中の例外・立て直し・検査の時点（S4a-4 (c)）
import { describe, expect, it, vi } from 'vitest';
import {
  Board,
  CPM_MEMORY_MAP,
  DipSwitch,
  DiskController,
  History,
  KeyInput,
  LREXOS_MEMORY_MAP,
  LedArray,
  MEMORY_SIZE,
  PORT_DIP_SWITCH,
  PORT_KEY_INPUT,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  PastPositionError,
  ResetRequiredError,
  STANDARD_MEMORY_MAP,
  SevenSegmentDisplay,
  Uart,
  branchPolicyOf,
  memoryMapOf,
  runBatch,
} from '../../../src/core';
import type { BoardMode, BoardOptions, DeviceChange, IODevice, ProgramImage } from '../../../src/core';

/** プログラムを置く番地。 */
const ENTRY = 0x0100;

/**
 * 10 命令のループ。UART への出力、メモリへの書き込み、LED、DIP スイッチの読み出し、7 セグメント、
 * UART のデータの読み出し（受信 FIFO から 1 つ取る）を含む。
 */
const LOOP: readonly number[] = [
  0x3E, 0x41, //          0100: LD A,0x41
  0xD3, PORT_UART_DATA, //  0102: OUT (0x00),A
  0x32, 0x00, 0x80, //    0104: LD (0x8000),A
  0xD3, PORT_LED, //      0107: OUT (0x10),A
  0xDB, PORT_DIP_SWITCH, // 0109: IN A,(0x11)
  0xD3, PORT_SEVEN_SEGMENT_BASE, // 010B: OUT (0x12),A
  0xDB, PORT_UART_DATA, //  010D: IN A,(0x00)
  0x32, 0x01, 0x80, //    010F: LD (0x8001),A
  0x04, //                0112: INC B
  0x18, 0xEB, //          0113: JR 0x0100
];

/** `LD A,0x41` / `OUT (0x10),A` / `HALT`。 */
const HALTING: readonly number[] = [0x3E, 0x41, 0xD3, PORT_LED, 0x76];

function image(bytes: readonly number[] = LOOP): ProgramImage {
  return { entry: ENTRY, segments: [{ address: ENTRY, bytes }] };
}

function boot(mode: BoardMode = 'lrexos', bytes: readonly number[] = LOOP, capacity?: number): Board {
  const board = new Board(capacity === undefined ? { mode } : { mode, historyCapacity: capacity });
  board.loadProgram(image(bytes));
  return board;
}

/** メモリの全体のハッシュ（FNV-1a）。 */
function memoryHash(board: Board): number {
  let hash = 0x811C9DC5;
  for (let address = 0; address < MEMORY_SIZE; address++) {
    hash = Math.imul(hash ^ board.memory.peek(address), 0x01000193) >>> 0;
  }
  return hash;
}

/** ボードの状態の全体（送信バッファの中身の数も含む）。 */
function snapshot(board: Board) {
  return {
    cpu: board.cpu.getState(),
    memory: memoryHash(board),
    uart: board.uart.getState(),
    received: board.uart.peekReceived(),
    leds: board.leds.getState(),
    dip: board.dip.getState(),
    sevenSegment: board.sevenSegment.getState(),
    keys: board.keys.getState(),
    entry: board.entry,
    length: board.history.length,
    position: board.history.position,
    recording: board.history.recording,
    steps: board.totalSteps,
    tStates: board.totalTStates,
    gate: board.gateState,
    lastStep: board.lastStep,
  };
}

/**
 * 25 命令を実行したボード。途中で、UART の受信・Break・DIP スイッチの入力が入っている
 * （どれも、最新の位置での入力）。
 */
function ranBoard(mode: BoardMode = 'lrexos'): Board {
  const board = boot(mode);
  board.uart.receive([0x61, 0x62, 0x63, 0x64]);
  for (let step = 0; step < 12; step++) {
    board.step();
  }
  board.dip.setValue(0x5A);
  board.uart.sendBreak();
  for (let step = 0; step < 13; step++) {
    board.step();
  }
  return board;
}

/** 過去の位置（25 命令のうちの 14）を見ているボード。 */
function pastBoard(): Board {
  const board = ranBoard();
  board.history.seek(14);
  expect(board.gateState).toBe('past');
  return board;
}

/**
 * Reset が要る状態のボード: 命令の実行の途中で、LED が例外を投げた。
 *
 * lrexos モードのボードのデバイスは、ステップ 2 では例外を投げない（投げうるのは、ステップ 4 の
 * HostFS のサービス）。そこで、I/O のバスが呼ぶ `leds.write` を、テストの中だけ差し替える。
 */
function brokenBoard(): Board {
  const board = ranBoard();
  const write = vi.spyOn(board.leds, 'write').mockImplementation(() => {
    throw new Error('device failed');
  });
  try {
    expect(() => {
      for (let step = 0; step < 10; step++) {
        board.step();
      }
    }).toThrow('device failed');
  } finally {
    write.mockRestore();
  }
  expect(board.gateState).toBe('reset-required');
  return board;
}

/**
 * 最新の位置で、にせの変化を、履歴に届ける（いちばん新しい記録に付く）。
 *
 * lrexos モードのボードには、公開の API から、記録の再生を失敗させる道が無い（届け先は固定で、
 * 履歴は内部の道で書く）。再生の失敗の後のボードの動きを確かめるために、テストの中だけ、
 * `private` を破って届ける（S4a-3 (i) の 1 の外側）。
 */
function deliver(board: Board, change: DeviceChange): void {
  (board.history as unknown as { handleDeviceChange(change: DeviceChange): void }).handleDeviceChange(change);
}

const FAILING_UNDO: DeviceChange = {
  undo: () => {
    throw new Error('undo failed');
  },
  redo: () => {},
};

const NULL_DEVICE: IODevice = { read: () => 0x00 };

// ---------------------------------------------------------------------------
// 骨組み
// ---------------------------------------------------------------------------

describe('lrexos モードのボード: 骨組み', () => {
  it('モード・方針・門', () => {
    const board = new Board({ mode: 'lrexos' });
    expect(board.mode).toBe('lrexos');
    expect(board.branchPolicy).toBe('forbid');
    expect(board.history.branchPolicy).toBe('forbid');
    expect(board.gateState).toBe('open');
    expect(board.entry).toBe(0x0000);
    expect(board.lastStep).toBeUndefined();
  });

  it('方針は、モードから決まる（作る側は選べない）', () => {
    expect(branchPolicyOf('standard')).toBe('truncate');
    expect(branchPolicyOf('cpm')).toBe('truncate');
    expect(branchPolicyOf('lrexos')).toBe('forbid');
    for (const mode of ['standard', 'cpm'] as const) {
      const board = new Board({ mode, branchPolicy: 'forbid' } as BoardOptions);
      expect(board.branchPolicy).toBe('truncate');
      expect(board.history.branchPolicy).toBe('truncate');
      expect(board.gateState).toBe('open');
    }
    expect(new Board().branchPolicy).toBe('truncate');
  });

  it('知らないモードは、断る', () => {
    for (const mode of ['LREXOS', 'forbid', '', null, 0]) {
      expect(() => new Board({ mode } as unknown as BoardOptions)).toThrow(RangeError);
    }
    expect(() => new Board({ mode: 'x' } as unknown as BoardOptions)).toThrow(
      "Board mode must be 'standard', 'cpm' or 'lrexos': ",
    );
  });

  it('メモリ: 全 64 KB が RAM（書き込み保護が無い）', () => {
    expect(memoryMapOf('lrexos')).toBe(LREXOS_MEMORY_MAP);
    expect(memoryMapOf('cpm')).toBe(CPM_MEMORY_MAP);
    expect(memoryMapOf('standard')).toBe(STANDARD_MEMORY_MAP);
    expect(LREXOS_MEMORY_MAP).toEqual([{ start: 0x0000, size: 0x10000, kind: 'ram', name: 'RAM' }]);
    expect(Object.isFrozen(LREXOS_MEMORY_MAP)).toBe(true);

    const board = new Board({ mode: 'lrexos' });
    expect(board.memory.regions()).toEqual(LREXOS_MEMORY_MAP);
    // LD A,0xA5 / LD (0x0000),A / LD (0x3FFF),A / LD (0xFFFF),A
    board.loadProgram(image([0x3E, 0xA5, 0x32, 0x00, 0x00, 0x32, 0xFF, 0x3F, 0x32, 0xFF, 0xFF]));
    for (let step = 0; step < 4; step++) {
      board.step();
    }
    expect(board.memory.peek(0x0000)).toBe(0xA5);
    expect(board.memory.peek(0x3FFF)).toBe(0xA5);
    expect(board.memory.peek(0xFFFF)).toBe(0xA5);
  });

  it('デバイス: UART・LED・DIP スイッチ・7 セグメントをつなぐ。キー入力とディスクは、つながない', () => {
    const board = new Board({ mode: 'lrexos' });
    expect(board.disk).toBeUndefined();

    board.io.write(PORT_UART_DATA, 0x41);
    expect(board.uart.takeOutput()).toEqual([0x41]);
    board.uart.receive(0x42);
    expect(board.io.read(PORT_UART_STATUS) & 0x01).toBe(0x01);
    expect(board.io.read(PORT_UART_DATA)).toBe(0x42);
    board.io.write(PORT_LED, 0x81);
    expect(board.leds.value).toBe(0x81);
    board.dip.setValue(0x3C);
    expect(board.io.read(PORT_DIP_SWITCH)).toBe(0x3C);
    for (let digit = 0; digit < 4; digit++) {
      board.io.write(PORT_SEVEN_SEGMENT_BASE + digit, 0x10 + digit);
      expect(board.sevenSegment.digitAt(digit)).toBe(0x10 + digit);
    }

    // キー入力は、値を変えても、CPU からは見えない（CP/M モードと同じ）。
    board.keys.setValue(0x0F);
    expect(board.keys.value).toBe(0x0F);
    expect(board.io.read(PORT_KEY_INPUT)).toBe(0xFF);
    // ディスクのポートには、何もつながっていない。
    for (let port = 0x30; port <= 0x34; port++) {
      board.io.write(port, 0x01);
      expect(board.io.read(port)).toBe(0xFF);
    }
  });

  it('割り込み: INT の線は、UART の受信割り込みにつながっている', () => {
    const board = new Board({ mode: 'lrexos' });
    // 0038: IN A,(0x00) / OUT (0x10),A / HALT
    // 0100: LD SP,0xF000 / IM 1 / LD A,0x04 / OUT (0x01),A / EI / NOP / JR -3
    board.loadProgram({
      entry: ENTRY,
      segments: [
        { address: 0x0038, bytes: [0xDB, PORT_UART_DATA, 0xD3, PORT_LED, 0x76] },
        {
          address: ENTRY,
          bytes: [0x31, 0x00, 0xF0, 0xED, 0x56, 0x3E, 0x04, 0xD3, PORT_UART_STATUS, 0xFB, 0x00, 0x18, 0xFD],
        },
      ],
    });
    runBatch(board, { maxSteps: 20 });
    board.uart.receive(0x5A);
    const summary = runBatch(board, { maxSteps: 20 });
    expect(summary.stopReason).toBe('halted');
    expect(board.leds.value).toBe(0x5A);
  });

  it('ポートの割り当ては、作った後は変えられない（最新の位置でも）', () => {
    const board = boot();
    const before = snapshot(board);
    expect(() => board.io.attach(0x60, NULL_DEVICE)).toThrow(
      'I/O ports of this board are fixed: attach is not allowed',
    );
    expect(() => board.io.attach([0x40, 0x41], NULL_DEVICE)).toThrow(
      'I/O ports of this board are fixed: attach is not allowed',
    );
    expect(board.io.read(0x60)).toBe(0xFF);
    expect(snapshot(board)).toEqual(before);
    // 引数の誤りは、今までどおり先に見つかる。
    expect(() => board.io.attach(0x100, NULL_DEVICE)).toThrow(RangeError);
  });

  it('標準モード・CP/M モードは、今までどおり、後からポートを足せる', () => {
    for (const mode of ['standard', 'cpm'] as const) {
      const board = new Board({ mode });
      board.io.attach(0x60, NULL_DEVICE);
      expect(board.io.read(0x60)).toBe(0x00);
    }
  });

  it('デバイスの届け先は、固定してある（読むと undefined、代入は例外）', () => {
    const board = ranBoard();
    // キー入力は、バスにも履歴にもつながっていないが、届け先は、空のまま固定してある
    // （届け先に渡る変化の `undo`・`redo` が、門を見ずに値を書き換えるため。Codex P1-C03）。
    const devices = [board.uart, board.leds, board.dip, board.sevenSegment, board.keys];
    for (const device of devices) {
      expect(device.changeListener).toBeUndefined();
      expect(() => {
        device.changeListener = undefined;
      }).toThrow('The change listener of this device is fixed by its board');
      expect(() => {
        device.changeListener = () => {};
      }).toThrow('The change listener of this device is fixed by its board');
    }
    // 別の履歴を作って、ボードのデバイスを渡しても、届け先は変わらない。
    for (const device of devices) {
      expect(() => new History(board.cpu, board.memory, [device])).toThrow(
        'The change listener of this device is fixed by its board',
      );
    }
    // ボードの履歴は、デバイスの変化を、今までどおり受け取っている。
    const latest = snapshot(board);
    board.dip.toggle(0);
    board.history.seek(20);
    expect(board.dip.value).toBe(0x5A);
    board.history.seek(25);
    expect(board.dip.value).toBe(0x5B);
    board.dip.toggle(0);
    expect(snapshot(board)).toEqual(latest);
  });

  it('標準モード・CP/M モードのデバイスの届け先は、今までどおり、読めて、代入できる', () => {
    for (const mode of ['standard', 'cpm'] as const) {
      const board = new Board({ mode });
      expect(board.uart.changeListener).toBeTypeOf('function');
      expect(() => {
        board.uart.changeListener = undefined;
      }).not.toThrow();
    }
  });
});

describe('lrexos モードのボード: 実行の入口の固定（Codex P2-M02）', () => {
  const LOCKED = 'Z80Cpu.advance is not allowed: this CPU is driven by its board (use Board.step or Board.advance)';

  it('最新の位置でも、CPU の公開の step・advance は、拒否する（命令を進めるのは、Board と履歴だけ）', () => {
    const board = ranBoard();
    const before = snapshot(board);
    expect(() => board.cpu.step()).toThrow(LOCKED);
    expect(() => board.cpu.advance()).toThrow(LOCKED);
    expect(snapshot(board)).toEqual(before);
    // ボードの履歴を通せば、進む。
    board.step();
    expect(board.history.length).toBe(26);
  });

  it('別の履歴を作っても、ボードの CPU は進められない', () => {
    const board = ranBoard();
    const before = snapshot(board);
    const second = new History(board.cpu, board.memory, []);
    expect(() => second.advance()).toThrow(LOCKED);
    expect(snapshot(board)).toEqual(before);
  });

  it('記録を切っていても、同じ', () => {
    const board = ranBoard();
    board.history.setRecording(false);
    expect(() => board.cpu.step()).toThrow(LOCKED);
    expect(runBatch(board, { maxSteps: 5 }).steps).toBe(5);
  });

  it('過去の位置と、Reset が要る状態では、門の例外が先', () => {
    expect(() => pastBoard().cpu.step()).toThrow(PastPositionError);
    expect(() => brokenBoard().cpu.advance()).toThrow(ResetRequiredError);
  });

  it('標準モード・CP/M モードの CPU は、今までどおり、直接進められる', () => {
    for (const mode of ['standard', 'cpm'] as const) {
      const board = ranBoard(mode);
      expect(board.cpu.step().status).toBe('executed');
      expect(board.cpu.advance()).toBeGreaterThan(0);
    }
  });
});

describe('lrexos モードのボード: 継承したクラスからも、内部の道に届かない（型の上の確認。Codex P1-C02）', () => {
  // ここは、型検査（`npm run typecheck`）が確かめる。門を見ない初期化と、届け先が、`private` で
  // なくなったら、下の `@ts-expect-error` が「使われていない」という誤りになり、型検査が落ちる。
  class LedProbe extends LedArray {
    static touch(device: LedProbe): unknown[] {
      return [
        // @ts-expect-error 門を見ない初期化は、`private`
        device.resetState,
        // @ts-expect-error 門と届け先は、`private`
        device.core,
        // @ts-expect-error 前の作りの名前（`protected` だった）も、もう無い
        device.listener,
        // @ts-expect-error 同じ
        device.gate,
      ];
    }
  }
  class UartProbe extends Uart {
    static touch(device: UartProbe): unknown[] {
      return [
        // @ts-expect-error 門を見ない初期化は、`private`
        device.resetState,
        // @ts-expect-error 門と届け先は、`private`
        device.core,
      ];
    }
  }

  class SevenSegmentProbe extends SevenSegmentDisplay {
    static touch(device: SevenSegmentProbe): unknown[] {
      return [
        // @ts-expect-error 門を見ない初期化は、`private`
        device.resetState,
        // @ts-expect-error 門と届け先は、`private`
        device.core,
      ];
    }
  }
  class DipProbe extends DipSwitch {
    static touch(device: DipProbe): unknown[] {
      return [
        // @ts-expect-error 門を見ない初期化は、`private`
        device.resetState,
        // @ts-expect-error 門と届け先は、`private`
        device.core,
      ];
    }
  }
  class KeyProbe extends KeyInput {
    static touch(device: KeyProbe): unknown[] {
      return [
        // @ts-expect-error 門を見ない初期化は、`private`
        device.resetState,
        // @ts-expect-error 門と届け先は、`private`
        device.core,
      ];
    }
  }
  class DiskProbe extends DiskController {
    static touch(device: DiskProbe): unknown[] {
      return [
        // @ts-expect-error 門を見ない初期化は、`private`
        device.resetState,
        // @ts-expect-error 門と届け先は、`private`
        device.core,
      ];
    }
  }

  it('継承したクラスを作れること自体は、今までどおり', () => {
    expect(new LedProbe().value).toBe(0x00);
    expect(new UartProbe().getState().rxCount).toBe(0);
    expect(new SevenSegmentProbe().digitAt(0)).toBe(0x00);
    expect(new DipProbe().value).toBe(0x00);
    expect(new KeyProbe().value).toBe(0x00);
    expect(new DiskProbe().mediumVersion(0)).toBe(0);
    for (const probe of [LedProbe, UartProbe, SevenSegmentProbe, DipProbe, KeyProbe, DiskProbe]) {
      expect(typeof probe.touch).toBe('function');
    }
  });
});

// ---------------------------------------------------------------------------
// R1〜R12
// ---------------------------------------------------------------------------

describe('lrexos モードのボード: 過去の位置での操作（R1〜R12）', () => {
  /** 過去の位置で `call` が拒否され、ボードが何も変わらないことを確かめる。 */
  function expectRefused(board: Board, entry: string, call: () => unknown): void {
    const before = snapshot(board);
    let thrown: unknown;
    try {
      call();
    } catch (error) {
      thrown = error;
    }
    expect(thrown, entry).toBeInstanceOf(PastPositionError);
    expect((thrown as Error).message).toBe(`${entry} is not allowed at a past history position`);
    expect(snapshot(board), entry).toEqual(before);
  }

  it('R1: UART へ文字を送る', () => {
    const board = pastBoard();
    expectRefused(board, 'Uart.receive', () => board.uart.receive(0x41));
    expectRefused(board, 'Uart.receive', () => board.uart.receive([0x41, 0x42]));
    expectRefused(board, 'Uart.receive', () => board.uart.receive([]));
  });

  it('R2: Break を送る（Break の印が無いとき）', () => {
    const board = ranBoard();
    board.history.seek(10); // Break の入力（12 命令の後）より前
    expect(board.uart.getState().breakDetected).toBe(false);
    expectRefused(board, 'Uart.sendBreak', () => board.uart.sendBreak());
  });

  it('R3: Break を送る（Break の印があるとき）', () => {
    const board = pastBoard();
    expect(board.uart.getState().breakDetected).toBe(true);
    expectRefused(board, 'Uart.sendBreak', () => board.uart.sendBreak());
  });

  it('R4: DIP スイッチを切り替える', () => {
    const board = pastBoard();
    for (let bit = 0; bit < 8; bit++) {
      expectRefused(board, 'DipSwitch.toggle', () => board.dip.toggle(bit));
    }
    expectRefused(board, 'DipSwitch.setValue', () => board.dip.setValue(0xFF));
  });

  it('R5: DIP スイッチに、今と同じ値を置く（変化が無くても拒否する）', () => {
    const board = pastBoard();
    expectRefused(board, 'DipSwitch.setValue', () => board.dip.setValue(board.dip.value));
  });

  it('R8: 記録を止める・記録を始める', () => {
    const board = pastBoard();
    expectRefused(board, 'History.setRecording', () => board.history.setRecording(false));
    expectRefused(board, 'History.setRecording', () => board.history.setRecording(true));
  });

  it('R9: Board.reset', () => {
    const board = pastBoard();
    expectRefused(board, 'Board.reset', () => board.reset());
  });

  it('R10: Board.loadProgram', () => {
    const board = pastBoard();
    expectRefused(board, 'Board.loadProgram', () => board.loadProgram(image(HALTING)));
    expectRefused(board, 'Board.loadProgram', () => board.loadProgram({ entry: 0, segments: [] }));
    // プログラムの誤りは、今までどおり、先に見つかる（何も変わらない）。
    const before = snapshot(board);
    expect(() => board.loadProgram({ entry: -1, segments: [] })).toThrow(RangeError);
    expect(snapshot(board)).toEqual(before);
  });

  it('R11: 過去の位置からの Step・Run は、記録を当てる（デバイスの read・write を呼ばない）', () => {
    const board = ranBoard();
    const output = board.uart.takeOutput();
    expect(output).toEqual([0x41, 0x41, 0x41]);
    const latest = snapshot(board);

    board.history.seek(3);
    const spies = [
      vi.spyOn(board.uart, 'read'),
      vi.spyOn(board.uart, 'write'),
      vi.spyOn(board.leds, 'write'),
      vi.spyOn(board.dip, 'read'),
      vi.spyOn(board.sevenSegment, 'write'),
    ];
    try {
      board.step();
      board.advance();
      expect(board.history.position).toBe(5);
      expect(board.gateState).toBe('past');
      expect(runBatch(board, { maxSteps: 10 }).stopReason).toBe('limit');
      expect(board.history.position).toBe(15);
      expect(board.history.stepForward()).toBe(true);
      expect(board.history.stepBack()).toBe(true);
      expect(runBatch(board, { maxSteps: 10 }).steps).toBe(10);
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
      }
    } finally {
      for (const spy of spies) {
        spy.mockRestore();
      }
    }
    // 最新の位置に着いた。状態は、離れる前と同じで、UART の出力は 2 度出ていない。
    expect(board.gateState).toBe('open');
    expect(board.history.isAtLatest).toBe(true);
    expect(snapshot(board)).toEqual(latest);
    expect(board.uart.takeOutput()).toEqual([]);

    // 最新の位置では、入力も、新しい実行も、今までどおり。
    expect(board.uart.receive(0x7A)).toBe(1);
    board.dip.toggle(7);
    board.uart.sendBreak();
    expect(board.history.length).toBe(25);
    expect(runBatch(board, { maxSteps: 10 }).steps).toBe(10);
    expect(board.history.length).toBe(35);
    expect(board.uart.takeOutput()).toEqual([0x41]);
    // 入力をまたいで戻って、進める。
    const after = snapshot(board);
    board.history.seek(24);
    expect(board.dip.value).toBe(0x5A);
    board.history.seek(35);
    expect(snapshot(board)).toEqual(after);
  });

  it('R11: 過去の位置から Run で最新の位置を越えると、そのまま新しい実行を続ける', () => {
    const board = ranBoard();
    board.history.seek(20);
    const summary = runBatch(board, { maxSteps: 12 });
    expect(summary.steps).toBe(12);
    expect(board.history.length).toBe(32);
    expect(board.history.position).toBe(32);
    expect(board.gateState).toBe('open');
    expect(board.totalSteps).toBe(32);
  });

  it('R12: 標準モード・CP/M モードは、今までどおり、過去の位置の入力で、先の記録を捨てる', () => {
    for (const mode of ['standard', 'cpm'] as const) {
      // 標準モードは、0x0100 が ROM（置けるが、プログラムは RAM の 0x8000 へ書く）。
      const board = ranBoard(mode);
      board.history.seek(14);
      expect(board.gateState).toBe('open');
      expect(board.uart.receive(0x41)).toBe(1);
      expect(board.history.length).toBe(14);
      expect(board.history.isAtLatest).toBe(true);
      expect(board.gateState).toBe('open');

      board.history.seek(5);
      board.dip.toggle(0);
      expect(board.history.length).toBe(5);
      board.history.seek(2);
      board.history.setRecording(false);
      expect(board.history.length).toBe(0);
      board.history.setRecording(true);
      runBatch(board, { maxSteps: 6 });
      board.history.seek(3);
      board.reset();
      expect(board.history.length).toBe(0);
      runBatch(board, { maxSteps: 6 });
      board.history.seek(3);
      board.loadProgram(image(HALTING));
      expect(board.cpu.pc).toBe(ENTRY);
      expect(board.gateState).toBe('open');
    }
  });
});

// ---------------------------------------------------------------------------
// 入口の棚卸し（S4a-3 (h)）
// ---------------------------------------------------------------------------

/**
 * 入口 1 つ。
 *
 * - `refuse`: 過去の位置でも、Reset が要る状態でも、拒否する。`refuse` は、例外の文に入る入口の名前
 * - `read`: どちらの状態でも通り、何も変えない
 */
interface Entry {
  readonly part: string;
  readonly name: string;
  readonly refuse?: string;
  readonly call: (board: Board) => unknown;
}

const PACKED = new Uint16Array(64);

const REFUSED: readonly Entry[] = [
  // History（履歴の消去と切り替え）
  { part: 'History', name: 'clear', refuse: 'History.clear', call: (b) => b.history.clear() },
  { part: 'History', name: 'reset', refuse: 'History.reset', call: (b) => b.history.reset() },
  { part: 'History', name: 'setRecording(false)', refuse: 'History.setRecording', call: (b) => b.history.setRecording(false) },
  { part: 'History', name: 'setRecording(true)', refuse: 'History.setRecording', call: (b) => b.history.setRecording(true) },
  // Z80Cpu
  { part: 'Z80Cpu', name: 'step', refuse: 'Z80Cpu.advance', call: (b) => b.cpu.step() },
  { part: 'Z80Cpu', name: 'advance', refuse: 'Z80Cpu.advance', call: (b) => b.cpu.advance() },
  { part: 'Z80Cpu', name: 'reset', refuse: 'Z80Cpu.reset', call: (b) => b.cpu.reset() },
  { part: 'Z80Cpu', name: 'setState', refuse: 'Z80Cpu.setState', call: (b) => b.cpu.setState({ A: 0x12, PC: 0x2000 }) },
  { part: 'Z80Cpu', name: 'setState（空）', refuse: 'Z80Cpu.setState', call: (b) => b.cpu.setState({}) },
  { part: 'Z80Cpu', name: 'requestNmi', refuse: 'Z80Cpu.requestNmi', call: (b) => b.cpu.requestNmi() },
  { part: 'Z80Cpu', name: 'loadPackedState', refuse: 'Z80Cpu.loadPackedState', call: (b) => b.cpu.loadPackedState(PACKED, 0) },
  // MappedMemory
  { part: 'MappedMemory', name: 'write', refuse: 'MappedMemory.write', call: (b) => b.memory.write(0x8000, 0x99) },
  { part: 'MappedMemory', name: 'write（同じ値）', refuse: 'MappedMemory.write', call: (b) => b.memory.write(0x8000, b.memory.peek(0x8000)) },
  { part: 'MappedMemory', name: 'load', refuse: 'MappedMemory.load', call: (b) => b.memory.load(0x8000, [0x01, 0x02]) },
  { part: 'MappedMemory', name: 'load（空）', refuse: 'MappedMemory.load', call: (b) => b.memory.load(0x8000, []) },
  { part: 'MappedMemory', name: 'clear', refuse: 'MappedMemory.clear', call: (b) => b.memory.clear() },
  // PortIOBus
  { part: 'PortIOBus', name: 'attach', refuse: 'PortIOBus.attach', call: (b) => b.io.attach(0x60, NULL_DEVICE) },
  { part: 'PortIOBus', name: 'write(0, 65)', refuse: 'Uart.write', call: (b) => b.io.write(PORT_UART_DATA, 65) },
  { part: 'PortIOBus', name: 'write(0x01)', refuse: 'Uart.write', call: (b) => b.io.write(PORT_UART_STATUS, 0x01) },
  { part: 'PortIOBus', name: 'read(0x00)', refuse: 'Uart.read', call: (b) => b.io.read(PORT_UART_DATA) },
  { part: 'PortIOBus', name: 'write(0x10)', refuse: 'LedArray.write', call: (b) => b.io.write(PORT_LED, 0xFF) },
  { part: 'PortIOBus', name: 'write(0x12)', refuse: 'SevenSegmentDisplay.write', call: (b) => b.io.write(PORT_SEVEN_SEGMENT_BASE, 0xFF) },
  { part: 'PortIOBus', name: 'write(0x15)', refuse: 'SevenSegmentDisplay.write', call: (b) => b.io.write(PORT_SEVEN_SEGMENT_BASE + 3, 0xFF) },
  // Uart
  { part: 'Uart', name: 'read（データ）', refuse: 'Uart.read', call: (b) => b.uart.read(PORT_UART_DATA) },
  { part: 'Uart', name: 'write（データ）', refuse: 'Uart.write', call: (b) => b.uart.write(PORT_UART_DATA, 0x41) },
  { part: 'Uart', name: 'write（制御）', refuse: 'Uart.write', call: (b) => b.uart.write(PORT_UART_STATUS, 0x07) },
  { part: 'Uart', name: 'write（制御・0）', refuse: 'Uart.write', call: (b) => b.uart.write(PORT_UART_STATUS, 0x00) },
  { part: 'Uart', name: 'receive', refuse: 'Uart.receive', call: (b) => b.uart.receive(0x41) },
  { part: 'Uart', name: 'sendBreak', refuse: 'Uart.sendBreak', call: (b) => b.uart.sendBreak() },
  { part: 'Uart', name: 'reset', refuse: 'Uart.reset', call: (b) => b.uart.reset() },
  // LedArray
  { part: 'LedArray', name: 'write', refuse: 'LedArray.write', call: (b) => b.leds.write(PORT_LED, 0xFF) },
  { part: 'LedArray', name: 'write（同じ値）', refuse: 'LedArray.write', call: (b) => b.leds.write(PORT_LED, b.leds.value) },
  { part: 'LedArray', name: 'reset', refuse: 'LedArray.reset', call: (b) => b.leds.reset() },
  // SevenSegmentDisplay
  { part: 'SevenSegmentDisplay', name: 'write', refuse: 'SevenSegmentDisplay.write', call: (b) => b.sevenSegment.write(PORT_SEVEN_SEGMENT_BASE + 1, 0xFF) },
  { part: 'SevenSegmentDisplay', name: 'reset', refuse: 'SevenSegmentDisplay.reset', call: (b) => b.sevenSegment.reset() },
  // DipSwitch
  { part: 'DipSwitch', name: 'setValue', refuse: 'DipSwitch.setValue', call: (b) => b.dip.setValue(0xFF) },
  { part: 'DipSwitch', name: 'setValue（同じ値）', refuse: 'DipSwitch.setValue', call: (b) => b.dip.setValue(b.dip.value) },
  { part: 'DipSwitch', name: 'toggle', refuse: 'DipSwitch.toggle', call: (b) => b.dip.toggle(3) },
  { part: 'DipSwitch', name: 'reset', refuse: 'DipSwitch.reset', call: (b) => b.dip.reset() },
  // KeyInput（バスにも履歴にもつながっていないが、門には従う）
  { part: 'KeyInput', name: 'setValue', refuse: 'KeyInput.setValue', call: (b) => b.keys.setValue(0xFF) },
  { part: 'KeyInput', name: 'setKey', refuse: 'KeyInput.setKey', call: (b) => b.keys.setKey(0, true) },
  { part: 'KeyInput', name: 'reset', refuse: 'KeyInput.reset', call: (b) => b.keys.reset() },
];

const READS: readonly Entry[] = [
  // Board
  { part: 'Board', name: 'mode', call: (b) => b.mode },
  { part: 'Board', name: 'branchPolicy', call: (b) => b.branchPolicy },
  { part: 'Board', name: 'gateState', call: (b) => b.gateState },
  { part: 'Board', name: 'entry', call: (b) => b.entry },
  { part: 'Board', name: 'lastStep', call: (b) => b.lastStep },
  { part: 'Board', name: 'lastTrace', call: (b) => b.lastTrace },
  { part: 'Board', name: 'totalSteps', call: (b) => b.totalSteps },
  { part: 'Board', name: 'totalTStates', call: (b) => b.totalTStates },
  // History
  { part: 'History', name: 'capacity', call: (b) => b.history.capacity },
  { part: 'History', name: 'branchPolicy', call: (b) => b.history.branchPolicy },
  { part: 'History', name: 'recording', call: (b) => b.history.recording },
  { part: 'History', name: 'length', call: (b) => b.history.length },
  { part: 'History', name: 'position', call: (b) => b.history.position },
  { part: 'History', name: 'isAtLatest', call: (b) => b.history.isAtLatest },
  { part: 'History', name: 'totalSteps', call: (b) => b.history.totalSteps },
  { part: 'History', name: 'totalTStates', call: (b) => b.history.totalTStates },
  { part: 'History', name: 'resultAt', call: (b) => b.history.resultAt(b.history.position) },
  { part: 'History', name: 'traceAt', call: (b) => b.history.traceAt(b.history.position) },
  { part: 'History', name: 'find', call: (b) => b.history.find({ kind: 'pc', address: ENTRY }, 'backward') },
  { part: 'History', name: 'seek（同じ位置）', call: (b) => b.history.seek(b.history.position) },
  // Z80Cpu
  { part: 'Z80Cpu', name: 'getState', call: (b) => b.cpu.getState() },
  { part: 'Z80Cpu', name: 'pc', call: (b) => b.cpu.pc },
  { part: 'Z80Cpu', name: 'halted', call: (b) => b.cpu.halted },
  { part: 'Z80Cpu', name: 'iff1', call: (b) => b.cpu.iff1 },
  { part: 'Z80Cpu', name: 'interruptPending', call: (b) => b.cpu.interruptPending },
  { part: 'Z80Cpu', name: 'lastResult', call: (b) => b.cpu.lastResult() },
  { part: 'Z80Cpu', name: 'lastTrace', call: (b) => b.cpu.lastTrace },
  { part: 'Z80Cpu', name: 'savePackedState', call: (b) => b.cpu.savePackedState(new Uint16Array(64), 0) },
  // MappedMemory
  { part: 'MappedMemory', name: 'read', call: (b) => b.memory.read(0x8000) },
  { part: 'MappedMemory', name: 'peek', call: (b) => b.memory.peek(0x8000) },
  { part: 'MappedMemory', name: 'regions', call: (b) => b.memory.regions() },
  // PortIOBus（拒否するかどうかは、デバイスが、ポートごとに決める）
  { part: 'PortIOBus', name: 'read(0x01)', call: (b) => b.io.read(PORT_UART_STATUS) },
  { part: 'PortIOBus', name: 'read(0x11)', call: (b) => b.io.read(PORT_DIP_SWITCH) },
  { part: 'PortIOBus', name: 'read(0x10)', call: (b) => b.io.read(PORT_LED) },
  { part: 'PortIOBus', name: 'read(0x12)', call: (b) => b.io.read(PORT_SEVEN_SEGMENT_BASE) },
  { part: 'PortIOBus', name: 'read(0x20)', call: (b) => b.io.read(PORT_KEY_INPUT) },
  { part: 'PortIOBus', name: 'write(0x11)', call: (b) => b.io.write(PORT_DIP_SWITCH, 0xFF) },
  { part: 'PortIOBus', name: 'write(0x20)', call: (b) => b.io.write(PORT_KEY_INPUT, 0xFF) },
  { part: 'PortIOBus', name: 'write(0x30)', call: (b) => b.io.write(0x30, 0x01) },
  { part: 'PortIOBus', name: 'read(0xFF)', call: (b) => b.io.read(0xFF) },
  // Uart
  { part: 'Uart', name: 'read（ステータス）', call: (b) => b.uart.read(PORT_UART_STATUS) },
  { part: 'Uart', name: 'interruptRequested', call: (b) => b.uart.interruptRequested },
  { part: 'Uart', name: 'peekReceived', call: (b) => b.uart.peekReceived() },
  { part: 'Uart', name: 'getState', call: (b) => b.uart.getState() },
  { part: 'Uart', name: 'ports', call: (b) => b.uart.ports },
  { part: 'Uart', name: 'changeListener', call: (b) => b.uart.changeListener },
  // LedArray
  { part: 'LedArray', name: 'value', call: (b) => b.leds.value },
  { part: 'LedArray', name: 'isOn', call: (b) => b.leds.isOn(0) },
  { part: 'LedArray', name: 'getState', call: (b) => b.leds.getState() },
  { part: 'LedArray', name: 'ports', call: (b) => b.leds.ports },
  // SevenSegmentDisplay
  { part: 'SevenSegmentDisplay', name: 'digitAt', call: (b) => b.sevenSegment.digitAt(0) },
  { part: 'SevenSegmentDisplay', name: 'getState', call: (b) => b.sevenSegment.getState() },
  { part: 'SevenSegmentDisplay', name: 'ports', call: (b) => b.sevenSegment.ports },
  // DipSwitch
  { part: 'DipSwitch', name: 'read', call: (b) => b.dip.read() },
  { part: 'DipSwitch', name: 'value', call: (b) => b.dip.value },
  { part: 'DipSwitch', name: 'isOn', call: (b) => b.dip.isOn(0) },
  { part: 'DipSwitch', name: 'getState', call: (b) => b.dip.getState() },
  { part: 'DipSwitch', name: 'ports', call: (b) => b.dip.ports },
  // KeyInput
  { part: 'KeyInput', name: 'read', call: (b) => b.keys.read() },
  { part: 'KeyInput', name: 'value', call: (b) => b.keys.value },
  { part: 'KeyInput', name: 'isPressed', call: (b) => b.keys.isPressed(0) },
  { part: 'KeyInput', name: 'getState', call: (b) => b.keys.getState() },
  { part: 'KeyInput', name: 'ports', call: (b) => b.keys.ports },
];

const STATES = [
  { label: '過去の位置', make: pastBoard, error: PastPositionError, suffix: 'is not allowed at a past history position' },
  { label: 'Reset が要る', make: brokenBoard, error: ResetRequiredError, suffix: 'is not allowed until the board is reset' },
] as const;

describe('lrexos モードのボード: 入口の棚卸し（S4a-3 (h)）', () => {
  for (const state of STATES) {
    describe(state.label, () => {
      for (const entry of REFUSED) {
        it(`拒否: ${entry.part} ${entry.name}`, () => {
          const board = state.make();
          const before = snapshot(board);
          let thrown: unknown;
          try {
            entry.call(board);
          } catch (error) {
            thrown = error;
          }
          expect(thrown).toBeInstanceOf(state.error);
          expect((thrown as Error).message).toBe(`${entry.refuse} ${state.suffix}`);
          expect(snapshot(board)).toEqual(before);
        });
      }

      it('読み出しは、どれも通り、何も変えない', () => {
        const board = state.make();
        const before = snapshot(board);
        for (const entry of READS) {
          expect(() => entry.call(board), `${entry.part} ${entry.name}`).not.toThrow();
          expect(snapshot(board), `${entry.part} ${entry.name}`).toEqual(before);
        }
      });

      it('Uart.takeOutput は通る（送信バッファを引き取るだけで、ゲストから見える状態は変わらない）', () => {
        const board = state.make();
        const before = snapshot(board);
        const pending = before.uart.txCount;
        expect(pending).toBeGreaterThan(0);
        expect(board.uart.takeOutput()).toHaveLength(pending);
        expect(board.uart.takeOutput()).toEqual([]);
        expect(snapshot(board)).toEqual({ ...before, uart: { ...before.uart, txCount: 0 } });
      });

      it('デバイスの届け先への代入は、拒否する', () => {
        const board = state.make();
        const before = snapshot(board);
        for (const device of [board.uart, board.leds, board.dip, board.sevenSegment, board.keys]) {
          expect(() => {
            device.changeListener = () => {};
          }).toThrow('The change listener of this device is fixed by its board');
          expect(() => new History(board.cpu, board.memory, [device])).toThrow(
            'The change listener of this device is fixed by its board',
          );
        }
        expect(snapshot(board)).toEqual(before);
      });
    });
  }

  it('過去の位置: Board.step・advance・History.advance・runBatch は、記録を当てる', () => {
    for (const call of [
      (board: Board) => board.step(),
      (board: Board) => board.advance(),
      (board: Board) => board.history.advance(),
      (board: Board) => runBatch(board, { maxSteps: 1 }),
    ]) {
      const board = pastBoard();
      const expected = ranBoard();
      expected.history.seek(15);
      call(board);
      expect(snapshot(board)).toEqual(snapshot(expected));
    }
  });

  it('過去の位置: seek・stepBack・stepForward は、位置を動かす', () => {
    const board = pastBoard();
    expect(board.history.stepBack()).toBe(true);
    expect(board.history.position).toBe(13);
    expect(board.history.stepForward()).toBe(true);
    board.history.seek(0);
    expect(board.totalSteps).toBe(0);
    expect(board.cpu.pc).toBe(ENTRY);
    expect(board.gateState).toBe('past');
    board.history.seek(25);
    expect(board.gateState).toBe('open');
  });

  it('過去の位置: Board.reset・loadProgram は、拒否する', () => {
    const board = pastBoard();
    const before = snapshot(board);
    expect(() => board.reset()).toThrow(PastPositionError);
    expect(() => board.loadProgram(image())).toThrow(PastPositionError);
    expect(snapshot(board)).toEqual(before);
  });

  it('Reset が要る: Board.step・advance・History.advance・runBatch は、拒否する', () => {
    const entries: readonly [string, (board: Board) => unknown][] = [
      ['History.advance', (board) => board.step()],
      ['History.advance', (board) => board.advance()],
      ['History.advance', (board) => board.history.advance()],
      ['runBatch', (board) => runBatch(board, { maxSteps: 1 })],
      ['runBatch', (board) => runBatch(board, { maxSteps: 0 })],
      ['runBatch', (board) => runBatch(board, { maxTStates: 4 })],
    ];
    for (const [entry, call] of entries) {
      const board = brokenBoard();
      const before = snapshot(board);
      let thrown: unknown;
      try {
        call(board);
      } catch (error) {
        thrown = error;
      }
      expect(thrown, entry).toBeInstanceOf(ResetRequiredError);
      expect((thrown as Error).message).toBe(`${entry} is not allowed until the board is reset`);
      expect(snapshot(board)).toEqual(before);
    }
  });

  it('Reset が要る: runBatch の上限の誤りは、今までどおり、先に見つかる', () => {
    const board = brokenBoard();
    expect(() => runBatch(board, {})).toThrow();
    expect(() => runBatch(board, {})).not.toThrow(ResetRequiredError);
    expect(() => runBatch(board, { maxSteps: -1 })).not.toThrow(ResetRequiredError);
  });

  it('Reset が要る: seek・stepBack・stepForward は、動くものが無い（履歴は空）', () => {
    const board = brokenBoard();
    const before = snapshot(board);
    expect(board.history.length).toBe(0);
    expect(board.history.stepBack()).toBe(false);
    expect(board.history.stepForward()).toBe(false);
    expect(() => board.history.seek(0)).not.toThrow();
    expect(() => board.history.seek(1)).toThrow(RangeError);
    expect(snapshot(board)).toEqual(before);
  });

  it('Board の公開のメンバーが、設計の表と同じ', () => {
    const hidden = [
      'constructor',
      'assertMayRebuild',
      'rebuild',
      'resetParts',
      'resetNow',
      'loadProgramNow',
      'stepNow',
      'hostChangeRefusalNow',
    ];
    const names = Object.getOwnPropertyNames(Board.prototype)
      .filter((name) => !hidden.includes(name))
      .sort();
    expect(names).toEqual(
      [
        'advance',
        'cpuRunning',
        'entry',
        'gateState',
        'hostFsChangeRefusal',
        'lastStep',
        'lastTrace',
        'loadProgram',
        'reset',
        'setCpuRunning',
        'step',
        'totalSteps',
        'totalTStates',
      ].sort(),
    );
    // 作ったときに入るフィールド（部品と、モード・方針。`private` のものを除く）。
    const fields = Object.keys(new Board({ mode: 'lrexos' }))
      .filter((name) => !['entryAddress', 'gate', 'entries', 'cpuRunningFlag', 'hostFsCheck'].includes(name))
      .sort();
    expect(fields).toEqual(
      [
        'branchPolicy',
        'cpu',
        'dip',
        'disk',
        'history',
        'hostFs',
        'io',
        'keys',
        'leds',
        'memory',
        'mode',
        'sevenSegment',
        'uart',
      ].sort(),
    );
    // 公開でない静的なメンバーは、置き換えの後始末だけ。
    expect(Object.getOwnPropertyNames(Board).filter((name) => !['length', 'name', 'prototype'].includes(name))).toEqual([
      'afterHostFsReplaced',
    ]);
    // 記号の名前のメンバーは、インスタンス自身の 1 つだけ（連続実行の印の関数の置き場。core の中だけで使う。
    // docs/architecture.md S4a-3 (h)・S4a-19 の 11）。どのモードのボードにもある（関数が入るのは、HostFS を
    // つないだボードだけ。tests/lrexos/host-change.test.ts）。
    for (const each of [new Board(), new Board({ mode: 'cpm' }), new Board({ mode: 'lrexos' })]) {
      expect(Object.getOwnPropertySymbols(each).map(String)).toEqual(['Symbol(Board.runMarked)']);
      expect(Reflect.get(each, Object.getOwnPropertySymbols(each)[0] ?? '')).toBeUndefined();
    }
    expect(Object.getOwnPropertySymbols(Board.prototype)).toEqual([]);
    expect(Object.getOwnPropertySymbols(Board)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 再生の失敗、実行の途中の例外、立て直し
// ---------------------------------------------------------------------------

describe('lrexos モードのボード: Reset が要る状態と、立て直し', () => {
  /** 記録の再生に失敗したボード（HALT で止まっている）。 */
  function replayFailedBoard(): Board {
    const board = boot('lrexos', HALTING);
    board.uart.receive([0x61, 0x62]);
    expect(runBatch(board, { maxSteps: 10 }).stopReason).toBe('halted');
    deliver(board, FAILING_UNDO);
    expect(() => board.history.seek(1)).toThrow('undo failed');
    return board;
  }

  it('記録の再生に失敗すると、履歴を捨て、門が「Reset が要る」になる', () => {
    const board = replayFailedBoard();
    expect(board.gateState).toBe('reset-required');
    expect(board.history.length).toBe(0);
    expect(board.history.position).toBe(0);
    // CPU の状態と累計は、移る前の位置のまま。
    expect(board.cpu.halted).toBe(true);
    expect(board.totalSteps).toBe(3);
  });

  it('再生の失敗の後: 実行・入力・履歴の消去と切り替えを、拒否する', () => {
    const board = replayFailedBoard();
    const before = snapshot(board);
    const calls: readonly (() => unknown)[] = [
      () => board.advance(),
      () => board.step(),
      () => runBatch(board, { maxSteps: 10 }),
      () => board.uart.receive(0x41),
      () => board.uart.sendBreak(),
      () => board.dip.toggle(0),
      () => board.dip.setValue(board.dip.value),
      () => board.history.clear(),
      () => board.history.reset(),
      () => board.history.setRecording(false),
      () => board.history.setRecording(true),
    ];
    for (const call of calls) {
      expect(call).toThrow(ResetRequiredError);
    }
    expect(snapshot(board)).toEqual(before);
  });

  it('再生の失敗の後: runBatch は、HALT・ブレークポイントの判定より先に、拒否する', () => {
    const board = replayFailedBoard();
    expect(board.cpu.halted).toBe(true);
    expect(() => runBatch(board, { maxSteps: 10 })).toThrow(ResetRequiredError);
    expect(() => runBatch(board, { maxSteps: 10, breakpoints: new Set([board.cpu.pc]) })).toThrow(
      ResetRequiredError,
    );
    // 開いているボードなら、同じ呼び出しは、止まった理由を返す。
    const healthy = boot('lrexos', HALTING);
    runBatch(healthy, { maxSteps: 10 });
    expect(runBatch(healthy, { maxSteps: 10 }).stopReason).toBe('halted');
    const atBreakpoint = boot('lrexos', HALTING);
    expect(runBatch(atBreakpoint, { maxSteps: 10, breakpoints: new Set([ENTRY]) }).stopReason).toBe('breakpoint');
  });

  it('Board.reset で立て直せる（メモリは変えない）', () => {
    const board = replayFailedBoard();
    const memory = memoryHash(board);
    board.reset();
    expect(board.gateState).toBe('open');
    expect(board.cpu.pc).toBe(ENTRY);
    expect(board.cpu.halted).toBe(false);
    expect(board.history.length).toBe(0);
    expect(board.totalSteps).toBe(0);
    expect(board.totalTStates).toBe(0);
    expect(board.uart.getState()).toMatchObject({ rxCount: 0, txCount: 0, breakDetected: false });
    expect(board.leds.value).toBe(0x00);
    expect(memoryHash(board)).toBe(memory);
    // 新しい命令を実行できる。
    expect(runBatch(board, { maxSteps: 10 }).stopReason).toBe('halted');
    expect(board.leds.value).toBe(0x41);
    expect(board.history.length).toBe(3);
    // 入力も、位置の移動も、また使える。
    board.dip.toggle(0);
    board.history.seek(1);
    expect(board.gateState).toBe('past');
    board.history.seek(3);
    expect(board.gateState).toBe('open');
  });

  it('Board.loadProgram で立て直せる（RAM を消して、置き直す）', () => {
    const board = replayFailedBoard();
    board.loadProgram(image(LOOP));
    expect(board.gateState).toBe('open');
    expect(board.cpu.pc).toBe(ENTRY);
    expect(board.history.length).toBe(0);
    expect(board.totalSteps).toBe(0);
    const fresh = boot('lrexos', LOOP);
    expect(memoryHash(board)).toBe(memoryHash(fresh));
    runBatch(board, { maxSteps: 25 });
    runBatch(fresh, { maxSteps: 25 });
    expect(snapshot(board)).toEqual(snapshot(fresh));
  });

  it('Reset が要る状態で、誤ったプログラムを渡すと、何も変えずに断り、Reset が要るまま', () => {
    const board = replayFailedBoard();
    const before = snapshot(board);
    expect(() => board.loadProgram({ entry: 0x10000, segments: [] })).toThrow(RangeError);
    expect(() =>
      board.loadProgram({ entry: 0, segments: [{ address: 0xFFFF, bytes: [1, 2] }] }),
    ).toThrow(RangeError);
    expect(snapshot(board)).toEqual(before);
    expect(board.gateState).toBe('reset-required');
  });

  it('実行の途中に例外が出ると、門が「Reset が要る」になり、Reset で立て直せる', () => {
    for (const recording of [true, false]) {
      const board = ranBoard();
      board.history.setRecording(recording);
      const read = vi.spyOn(board.dip, 'read').mockImplementation(() => {
        throw new Error('device failed');
      });
      try {
        expect(() => runBatch(board, { maxSteps: 20 })).toThrow('device failed');
      } finally {
        read.mockRestore();
      }
      expect(board.gateState).toBe('reset-required');
      expect(board.history.length).toBe(0);
      expect(() => board.step()).toThrow(ResetRequiredError);
      expect(() => board.uart.receive(0x41)).toThrow(ResetRequiredError);

      board.reset();
      expect(board.gateState).toBe('open');
      expect(board.history.recording).toBe(recording);
      expect(runBatch(board, { maxSteps: 20 }).steps).toBe(20);
    }
  });

  it('標準モード・CP/M モードは、実行の途中に例外が出ても、今までどおり続けられる', () => {
    for (const mode of ['standard', 'cpm'] as const) {
      const board = ranBoard(mode);
      const read = vi.spyOn(board.dip, 'read').mockImplementation(() => {
        throw new Error('device failed');
      });
      try {
        expect(() => runBatch(board, { maxSteps: 20 })).toThrow('device failed');
      } finally {
        read.mockRestore();
      }
      expect(board.gateState).toBe('open');
      expect(board.history.length).toBe(0);
      expect(runBatch(board, { maxSteps: 20 }).steps).toBe(20);
    }
  });

  /**
   * ボードの Reset の道の途中（7 セグの初期化の直後。履歴を消す前）に、`hook` を足す。
   * lrexos モードは、門を見ない初期化（`resetState`。テストの中だけ、`private` を破る）。
   * 標準モード・CP/M モードは、公開の `reset()`。
   */
  function hookReset(board: Board, hook: () => void): { remove(): void } {
    if (board.mode === 'lrexos') {
      const target = board.sevenSegment as unknown as { resetState(): void };
      const original = target.resetState.bind(target);
      const spy = vi.spyOn(target, 'resetState').mockImplementation(() => {
        original();
        hook();
      });
      return { remove: () => spy.mockRestore() };
    }
    const original = board.sevenSegment.reset.bind(board.sevenSegment);
    const spy = vi.spyOn(board.sevenSegment, 'reset').mockImplementation(() => {
      original();
      hook();
    });
    return { remove: () => spy.mockRestore() };
  }

  /** ボードの Reset の道の途中で、例外を投げるようにする。 */
  function addFailingReset(board: Board): { remove(): void } {
    return hookReset(board, () => {
      throw new Error('reset failed');
    });
  }

  it('立て直しの途中で例外が出たら、Reset が要るまま（開いていたボードも、Reset が要るになる）', () => {
    for (const start of ['open', 'reset-required'] as const) {
      const board = start === 'open' ? ranBoard() : replayFailedBoard();
      const failing = addFailingReset(board);
      expect(() => board.reset()).toThrow('reset failed');
      expect(board.gateState).toBe('reset-required');
      // 履歴は、捨ててある。位置を動かして、門を開けることはできない（Codex P2-M01）。
      expect(board.history.length).toBe(0);
      expect(board.history.position).toBe(0);
      expect(board.totalSteps).toBe(0);
      expect(board.history.stepBack()).toBe(false);
      expect(board.history.stepForward()).toBe(false);
      board.history.seek(0);
      expect(board.gateState).toBe('reset-required');
      expect(() => board.loadProgram(image())).toThrow('reset failed');
      expect(board.gateState).toBe('reset-required');
      expect(board.history.length).toBe(0);
      expect(() => board.step()).toThrow(ResetRequiredError);
      expect(() => runBatch(board, { maxSteps: 1 })).toThrow(ResetRequiredError);

      failing.remove();
      board.loadProgram(image());
      expect(board.gateState).toBe('open');
      expect(runBatch(board, { maxSteps: 5 }).steps).toBe(5);
    }
  });

  it('立て直しの途中は、門が閉じたまま。すべて終えてから開く（開いていたボードも、始めに閉じる）', () => {
    for (const start of ['open', 'reset-required'] as const) {
      for (const rebuild of [(board: Board) => board.reset(), (board: Board) => board.loadProgram(image())]) {
        const board = start === 'open' ? ranBoard() : replayFailedBoard();
        const seen: string[] = [];
        // Reset の道の途中に、門の状態を見るだけの関数を足す。
        hookReset(board, () => {
          seen.push(board.gateState);
        });
        rebuild(board);
        expect(seen).toEqual(['reset-required']);
        expect(board.gateState).toBe('open');
      }
    }
  });

  /** 立て直しの間に、外のコード（デバイスの初期化が呼ぶサービス）が呼びうる入口。どれも、断る。 */
  const DURING_REBUILD: readonly (readonly [string, (board: Board) => unknown, string])[] = [
    ['history.seek', (b) => b.history.seek(Math.min(14, b.history.length)), 'History.seek is not allowed while the board is being rebuilt'],
    ['history.stepBack', (b) => b.history.stepBack(), 'History.stepBack is not allowed while the board is being rebuilt'],
    ['history.stepForward', (b) => b.history.stepForward(), 'History.stepForward is not allowed while the board is being rebuilt'],
    ['history.advance', (b) => b.history.advance(), 'History.advance is not allowed while the board is being rebuilt'],
    ['history.clear', (b) => b.history.clear(), 'History.clear is not allowed while the board is being rebuilt'],
    ['history.reset', (b) => b.history.reset(), 'History.reset is not allowed while the board is being rebuilt'],
    ['history.setRecording', (b) => b.history.setRecording(false), 'History.setRecording is not allowed while the board is being rebuilt'],
    ['board.step', (b) => b.step(), 'History.advance is not allowed while the board is being rebuilt'],
    ['board.advance', (b) => b.advance(), 'History.advance is not allowed while the board is being rebuilt'],
    ['board.reset', (b) => b.reset(), 'Board.reset is not allowed while the board is being rebuilt'],
    ['board.loadProgram', (b) => b.loadProgram(image(HALTING)), 'Board.loadProgram is not allowed while the board is being rebuilt'],
    ['runBatch', (b) => runBatch(b, { maxSteps: 1 }), 'runBatch'],
    ['uart.receive', (b) => b.uart.receive(0x41), 'Uart.receive'],
    ['uart.write', (b) => b.uart.write(PORT_UART_DATA, 0x41), 'Uart.write'],
    ['memory.write', (b) => b.memory.write(0x9000, 0x41), 'MappedMemory.write'],
    ['cpu.setState', (b) => b.cpu.setState({ PC: 0x1234 }), 'Z80Cpu.setState'],
    ['dip.setValue', (b) => b.dip.setValue(0x01), 'DipSwitch.setValue'],
    ['keys.setValue', (b) => b.keys.setValue(0x01), 'KeyInput.setValue'],
  ];

  it('立て直しの間は、履歴を動かす入口も、立て直しの入口も、部品の状態を変える入口も、断る（Codex T2-M02）', () => {
    for (const start of ['open', 'reset-required'] as const) {
      for (const rebuild of [(board: Board) => board.reset(), (board: Board) => board.loadProgram(image())]) {
        const make = (): Board => (start === 'open' ? ranBoard() : replayFailedBoard());
        // 比べる相手: 途中で何も呼ばない、ふつうの立て直し。
        const reference = make();
        rebuild(reference);

        const board = make();
        const refused: [string, string][] = [];
        hookReset(board, () => {
          for (const [name, call] of DURING_REBUILD) {
            try {
              call(board);
              refused.push([name, 'not refused']);
            } catch (error) {
              refused.push([name, error instanceof Error ? error.message : String(error)]);
            }
          }
        });
        rebuild(board);
        for (const [index, [name, , message]] of DURING_REBUILD.entries()) {
          expect(refused[index]?.[0]).toBe(name);
          expect(refused[index]?.[1], name).toContain(message);
        }
        // 途中で呼んだものは、何も変えていない（ふつうの立て直しと、同じ結果）。
        expect(snapshot(board)).toEqual(snapshot(reference));
        expect(board.gateState).toBe('open');
        expect(board.cpu.pc).toBe(ENTRY);
        // 立て直しの後は、ふつうに動く（立て直しの印が、残っていない）。
        expect(runBatch(board, { maxSteps: 5 })).toEqual(runBatch(reference, { maxSteps: 5 }));
        board.history.seek(1);
        expect(board.gateState).toBe('past');
      }
    }
  });

  it('立て直しの途中で失敗した後は、立て直しの印が残らない（もう 1 度の立て直しで、戻る）', () => {
    const board = ranBoard();
    const failing = addFailingReset(board);
    expect(() => board.reset()).toThrow('reset failed');
    expect(board.gateState).toBe('reset-required');
    // 位置の移動は、通る（履歴は空で、動かない）。立て直しの間の拒否ではない。
    expect(() => board.history.seek(0)).not.toThrow();
    failing.remove();
    board.reset();
    expect(board.gateState).toBe('open');
    expect(runBatch(board, { maxSteps: 5 }).steps).toBe(5);
  });

  it('標準モード・CP/M モードは、Reset の途中で例外が出ても、門は開いたまま', () => {
    for (const mode of ['standard', 'cpm'] as const) {
      const board = ranBoard(mode);
      const failing = addFailingReset(board);
      expect(() => board.reset()).toThrow('reset failed');
      expect(board.gateState).toBe('open');
      failing.remove();
      board.reset();
      expect(runBatch(board, { maxSteps: 5 }).steps).toBe(5);
    }
  });

  it('命令の実行中（デバイスの read の中）からの Board.reset・loadProgram は、拒否する', () => {
    for (const [entry, call] of [
      ['Board.reset', (board: Board) => board.reset()],
      ['Board.loadProgram', (board: Board) => board.loadProgram(image(HALTING))],
    ] as const) {
      const board = ranBoard();
      const expected = ranBoard();
      let inner: unknown;
      const original = board.dip.read.bind(board.dip);
      const read = vi.spyOn(board.dip, 'read').mockImplementation(() => {
        try {
          call(board);
        } catch (error) {
          inner = error;
        }
        return original();
      });
      try {
        runBatch(board, { maxSteps: 10 });
      } finally {
        read.mockRestore();
      }
      runBatch(expected, { maxSteps: 10 });
      expect(inner).toBeInstanceOf(Error);
      expect((inner as Error).message).toBe(`${entry} is not allowed while a step is in progress`);
      // 中の呼び出しは、何も変えていない。
      expect(snapshot(board)).toEqual(snapshot(expected));
    }
  });

  it('標準モード・CP/M モードは、命令の実行中の Board.reset を断らない（今までどおり）', () => {
    for (const mode of ['standard', 'cpm'] as const) {
      const board = ranBoard(mode);
      let thrown = false;
      let called = false;
      const read = vi.spyOn(board.dip, 'read').mockImplementation(() => {
        if (!called) {
          called = true;
          try {
            board.reset();
          } catch {
            thrown = true;
          }
        }
        return 0x00;
      });
      try {
        runBatch(board, { maxSteps: 10 });
      } finally {
        read.mockRestore();
      }
      expect(called).toBe(true);
      expect(thrown).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// 検査の時点（引数を読む途中で、位置が動いたとき）
// ---------------------------------------------------------------------------

describe('lrexos モードのボード: 検査の時点（S4a-3 (g)）', () => {
  /** 最新の位置のボードと、位置 3 へ戻したときの状態。 */
  function prepare(): { board: Board; atThree: ReturnType<typeof snapshot> } {
    const board = ranBoard();
    board.history.seek(3);
    const atThree = snapshot(board);
    board.history.seek(25);
    expect(board.gateState).toBe('open');
    return { board, atThree };
  }

  it('Board.loadProgram: image を読む途中で seek() されたら、何も置かない', () => {
    const { board, atThree } = prepare();
    const sneaky: ProgramImage = {
      get entry(): number {
        board.history.seek(3);
        return ENTRY;
      },
      segments: [{ address: ENTRY, bytes: HALTING }],
    };
    expect(() => board.loadProgram(sneaky)).toThrow(PastPositionError);
    expect(snapshot(board)).toEqual(atThree);
  });

  it('MappedMemory.load: 値を読む途中で seek() されたら、何も置かない', () => {
    const { board, atThree } = prepare();
    const bytes = {
      length: 2,
      0: 0x11,
      get 1(): number {
        board.history.seek(3);
        return 0x22;
      },
    };
    expect(() => board.memory.load(0x9000, bytes)).toThrow(PastPositionError);
    expect(snapshot(board)).toEqual(atThree);
  });

  it('Uart.receive: 値を読む途中で seek() されたら、何も入れない', () => {
    const { board, atThree } = prepare();
    const data = {
      length: 2,
      0: 0x41,
      get 1(): number {
        board.history.seek(3);
        return 0x42;
      },
    };
    expect(() => board.uart.receive(data)).toThrow(PastPositionError);
    expect(snapshot(board)).toEqual(atThree);
  });

  it('Z80Cpu.setState: 値を読む途中で seek() されたら、何も変えない', () => {
    const { board, atThree } = prepare();
    const patch = {
      get A(): number {
        board.history.seek(3);
        return 0x99;
      },
      PC: 0x4000,
    };
    expect(() => board.cpu.setState(patch)).toThrow(PastPositionError);
    expect(snapshot(board)).toEqual(atThree);
  });

  it('PortIOBus.attach: ポートを読む途中で seek() されたら、過去の位置の拒否になる', () => {
    const { board, atThree } = prepare();
    const ports = [0x60, 0x61];
    Object.defineProperty(ports, 1, {
      get: () => {
        board.history.seek(3);
        return 0x61;
      },
    });
    expect(() => board.io.attach(ports, NULL_DEVICE)).toThrow(PastPositionError);
    expect(snapshot(board)).toEqual(atThree);
  });

  it('Z80Cpu.loadPackedState: 値を読む途中で seek() されたら、何も変えない（Codex P1-C01）', () => {
    for (const trigger of ['0', '13', '27']) {
      const { board, atThree } = prepare();
      const saved = new Uint16Array(64);
      board.cpu.savePackedState(saved, 0);
      const source = new Proxy(saved, {
        get(target, key) {
          if (key === trigger) {
            board.history.seek(3);
          }
          return Reflect.get(target, key) as unknown;
        },
      });
      expect(() => board.cpu.loadPackedState(source, 0), trigger).toThrow(PastPositionError);
      expect(snapshot(board), trigger).toEqual(atThree);
    }
  });

  /** 数として読まれたときに、`seek(3)` を呼ぶ値（型の上は、数）。 */
  function sneaky(board: Board, value: number): number {
    return Object.assign(
      {
        valueOf(): number {
          board.history.seek(3);
          return value;
        },
      },
      value,
    );
  }

  it('数への変換の途中で seek() されたら、何も変えない（Codex P1-C04）', () => {
    const calls: readonly [string, (board: Board, value: number) => unknown][] = [
      ['MappedMemory.write', (board, value) => board.memory.write(0x9000, value)],
      ['MappedMemory.write', (board, value) => board.memory.write(value, 0x12)],
      ['Uart.write', (board, value) => board.uart.write(PORT_UART_DATA, value)],
      ['Uart.write', (board, value) => board.uart.write(PORT_UART_STATUS, value)],
      ['LedArray.write', (board, value) => board.leds.write(PORT_LED, value)],
      ['SevenSegmentDisplay.write', (board, value) => board.sevenSegment.write(PORT_SEVEN_SEGMENT_BASE, value)],
      ['Uart.write', (board, value) => board.io.write(PORT_UART_DATA, value)],
      // 下の 1 行だけ、変換する値は、ポートの番号（0 = UART のデータ）。
      ['Uart.write', (board, port) => board.io.write(port, 0x41)],
      ['LedArray.write', (board, value) => board.io.write(PORT_LED, value)],
      ['SevenSegmentDisplay.write', (board, value) => board.io.write(PORT_SEVEN_SEGMENT_BASE + 2, value)],
    ];
    for (const [entry, call] of calls) {
      const { board, atThree } = prepare();
      const value = sneaky(board, entry === 'Uart.write' ? PORT_UART_DATA : 0x41);
      let thrown: unknown;
      try {
        call(board, value);
      } catch (error) {
        thrown = error;
      }
      expect(thrown, entry).toBeInstanceOf(PastPositionError);
      expect((thrown as Error).message).toBe(`${entry} is not allowed at a past history position`);
      expect(snapshot(board), entry).toEqual(atThree);
    }
  });

  it('UART の送信バッファがいっぱいのときも、数への変換の途中の seek() で、何も変えない', () => {
    const { board } = prepare();
    for (let count = 0; count < 0x10000; count++) {
      board.uart.write(PORT_UART_DATA, 0x41);
    }
    board.history.clear();
    runBatch(board, { maxSteps: 6 });
    board.history.seek(3);
    const atThree = snapshot(board);
    board.history.seek(6);
    expect(atThree.uart.txCount).toBe(0x10000);
    expect(() => board.uart.write(PORT_UART_DATA, sneaky(board, 0x42))).toThrow(PastPositionError);
    expect(snapshot(board)).toEqual(atThree);
    // 古い出力を捨てていない。
    expect(board.uart.takeOutput().every((byte) => byte === 0x41)).toBe(true);
  });

  it('runBatch: 上限を読む途中で seek() されたら、その位置から、記録を当てて進む', () => {
    const { board } = prepare();
    const expected = ranBoard();
    expected.history.seek(5);
    const limits = {
      get maxSteps(): number {
        board.history.seek(3);
        return 2;
      },
    };
    expect(runBatch(board, limits).steps).toBe(2);
    expect(snapshot(board)).toEqual(snapshot(expected));
  });
});

// ---------------------------------------------------------------------------
// 受け手を Proxy で包む（Codex の再レビュー R1-C01・R1-C02。S4a-3 (c) の「本物の受け手」）
// ---------------------------------------------------------------------------

describe('lrexos モードのボード: 受け手を Proxy で包み、読み書きの途中で過去の位置へ移す', () => {
  /**
   * `Proxy` の種類。どちらも、読み書きのたびに `trip` を呼ぶ（呼び出し元のコードが動く場所）。
   *
   * - そのまま渡す: ボードと、その部品だけを包む。読んだ値は、そのまま返す
   * - 読んだ値も包む: 読んだ値・関数の戻り値（オブジェクトと関数）も、同じ `Proxy` で包んで返す
   *   （同じ値には、同じ `Proxy`。部品自身を指す値は、包んだものになる）。並びと、凍結した値は、そのまま
   */
  const KINDS = [
    { label: 'そのまま渡す', deep: false },
    { label: '読んだ値も包む', deep: true },
  ] as const;

  function wrapped<T extends object>(
    target: T,
    trip: () => void,
    deep: boolean,
    parts: ReadonlySet<unknown>,
    cache = new WeakMap<object, object>(),
  ): T {
    const known = cache.get(target);
    if (known !== undefined) {
      return known as T;
    }
    const wrapValue = (value: unknown): unknown => {
      if ((typeof value !== 'object' && typeof value !== 'function') || value === null) {
        return value;
      }
      if (!deep) {
        return parts.has(value) ? wrapped(value, trip, deep, parts, cache) : value;
      }
      if (Array.isArray(value) || ArrayBuffer.isView(value) || Object.isFrozen(value)) {
        return value;
      }
      return wrapped(value, trip, deep, parts, cache);
    };
    const proxy = new Proxy(target, {
      get(inner, key, receiver): unknown {
        trip();
        return wrapValue(Reflect.get(inner, key, receiver));
      },
      set(inner, key, value, receiver): boolean {
        trip();
        return Reflect.set(inner, key, value, receiver);
      },
      apply(inner, thisArg, args): unknown {
        trip();
        return wrapValue(Reflect.apply(inner as (...given: unknown[]) => unknown, thisArg, args));
      },
    });
    cache.set(target, proxy);
    return proxy;
  }

  function partsOf(board: Board): ReadonlySet<unknown> {
    return new Set<unknown>([
      board.cpu,
      board.memory,
      board.io,
      board.uart,
      board.leds,
      board.dip,
      board.sevenSegment,
      board.keys,
      board.history,
    ]);
  }

  function outcome(board: Board, call: () => unknown): { result: unknown; error: unknown; state: unknown; latest: unknown } {
    let error: unknown;
    let result: unknown;
    try {
      result = call();
    } catch (caught) {
      error = caught instanceof Error ? `${caught.constructor.name}: ${caught.message}` : caught;
    }
    const state = snapshot(board);
    // 最新の位置まで再生した後の状態も比べる（最新の位置へ戻るための控えが壊れていれば、ここで違いが出る）。
    let latest: unknown;
    try {
      board.history.seek(board.history.length);
      latest = snapshot(board);
    } catch (caught) {
      latest = caught instanceof Error ? `${caught.constructor.name}: ${caught.message}` : caught;
    }
    return { result, error, state, latest };
  }

  /** 棚卸しの表の「拒否する入口」と、位置を動かす・立て直す入口。 */
  const CALLS: readonly Entry[] = [
    ...REFUSED,
    { part: 'Board', name: 'step', call: (b) => b.step() },
    { part: 'Board', name: 'advance', call: (b) => b.advance() },
    { part: 'Board', name: 'reset', call: (b) => b.reset() },
    { part: 'Board', name: 'loadProgram', call: (b) => b.loadProgram(image(HALTING)) },
    { part: 'History', name: 'advance', call: (b) => b.history.advance() },
    { part: 'History', name: 'seek(20)', call: (b) => b.history.seek(20) },
    { part: 'History', name: 'seek(25)', call: (b) => b.history.seek(25) },
    { part: 'History', name: 'stepBack', call: (b) => b.history.stepBack() },
    { part: 'History', name: 'stepForward', call: (b) => b.history.stepForward() },
    // 読み出し（最後の記録の結果は、最新の位置の CPU の状態から作る。Codex S1-C01）と、連続実行。
    { part: 'History', name: 'resultAt(length)', call: (b) => b.history.resultAt(b.history.length) },
    { part: 'History', name: 'resultAt(14)', call: (b) => b.history.resultAt(14) },
    { part: 'Board', name: 'lastStep', call: (b) => b.lastStep },
    { part: 'runBatch', name: 'maxSteps 1', call: (b) => runBatch(b, { maxSteps: 1 }) },
    { part: 'runBatch', name: 'maxSteps 3', call: (b) => runBatch(b, { maxSteps: 3 }) },
  ];

  for (const entry of CALLS) {
    it.each(KINDS)(`${entry.part} ${entry.name}: 動いた後に呼んだのと同じか、呼び終えてから動いたのと同じ（$label）`, ({ deep }) => {
      // 比べる相手 1: 先に位置 14 へ移ってから、ふつうに呼ぶ。
      const first = ranBoard();
      first.history.seek(14);
      const movedThenCalled = outcome(first, () => entry.call(first));
      // 比べる相手 2: ふつうに呼び終えてから、位置 14 へ移る。
      const second = ranBoard();
      const calledThenMoved = outcome(second, () => {
        const result = entry.call(second);
        second.history.seek(14);
        return result;
      });
      // 棚卸しの表の「拒否する入口」は、過去の位置では、何も変えない。
      const refused = REFUSED.includes(entry);
      // `lastStep` は、2 つの読み出し（位置と、その位置の結果）で、1 つの操作ではない。間で位置が動けば、
      // 別の位置の結果を返す（状態は、変えない）。戻り値は、比べない。
      const looseResult = entry.part === 'Board' && entry.name === 'lastStep';
      // `runBatch` は、1 命令ごとに、ボードの入口を呼ぶ。間で位置が動けば、「いくつか実行 → 移る → 再生」に
      // なり、上の 2 つの、どちらとも違う。下の「正直な並び」と比べる。
      const sequence = entry.part === 'runBatch';
      const sequenceSteps = entry.name === 'maxSteps 1' ? 1 : 3;
      const strip = (given: { result: unknown; error: unknown; state: unknown; latest: unknown }): unknown =>
        looseResult ? { ...given, result: undefined } : given;

      let tried = 0;
      for (let at = 1; at <= 500; at++) {
        const board = ranBoard();
        let count = 0;
        let attempted = false;
        let moved = false;
        let stateAtSeek: unknown;
        let lengthBeforeSeek = -1;
        const trip = (): void => {
          count++;
          if (count === at) {
            attempted = true;
            lengthBeforeSeek = board.history.length;
            board.history.seek(14);
            stateAtSeek = snapshot(board);
            moved = true;
          }
        };
        const proxy = wrapped(board, trip, deep, partsOf(board));
        const actual = outcome(board, () => entry.call(proxy));
        if (!attempted) {
          break;
        }
        // 呼び出し元のコードが動くのは、操作の前か後だけ。操作の途中なら、ここの seek が断られる。
        expect(moved, `${at} 番目の読み書きは、操作の途中だった`).toBe(true);
        tried++;
        if (refused) {
          // 拒否する入口: 過去の位置へ移った時点から、何も変わっていない（履歴で巻き戻らない状態
          // （キー入力・UART の出力）は、下の「どちらかと同じ」だけでは、見逃す。Codex S2-M02）。
          expect(actual.state, `${at} 番目の読み書きで動いた後に、状態が変わった`).toEqual(stateAtSeek);
        }
        if (sequence) {
          // 比べる相手は、調べるボードの結果からは作らない（Codex T2-M01）。罠が動いた時点までに、新しく
          // 実行した数（記録の数の増え方）だけを使い、「そこまで実行 → 位置 14 へ移る → 残りを再生」を、
          // ふつうに行ったボードと比べる。位置 14 から最新までは 11 命令以上あるので、残り（3 以下）は、
          // すべて再生になる（過去の位置から、新しい命令を実行しない）。
          const honest = ranBoard();
          const executedBeforeSeek = lengthBeforeSeek - honest.history.length;
          const remaining = sequenceSteps - executedBeforeSeek;
          expect(executedBeforeSeek, `${at}`).toBeGreaterThanOrEqual(0);
          expect(remaining, `${at}`).toBeGreaterThanOrEqual(0);
          for (let step = 0; step < executedBeforeSeek; step++) {
            honest.advance();
          }
          honest.history.seek(14);
          for (let step = 0; step < remaining; step++) {
            honest.advance();
          }
          const expected = outcome(honest, () => undefined);
          expect(actual.error, `${at}`).toBeUndefined();
          const summary = actual.result as { steps: number; stopReason: string; watch: unknown };
          // 止まった理由と、進めた数は、途中で位置が動いても、変わらない（`last` は、位置を移した時点に
          // よって、別の記録の結果になりうるので、比べない）。
          expect({ steps: summary.steps, stopReason: summary.stopReason, watch: summary.watch }, `${at}`).toEqual({
            steps: sequenceSteps,
            stopReason: 'limit',
            watch: undefined,
          });
          expect((actual.state as { length: number }).length, `${at}`).toBe(lengthBeforeSeek);
          expect((actual.state as { position: number }).position, `${at}`).toBe(14 + remaining);
          expect({ state: actual.state, latest: actual.latest }, `${at} 番目の読み書きで動いた`).toEqual({
            state: expected.state,
            latest: expected.latest,
          });
          continue;
        }
        // 呼び出しの途中（門を確かめた後）で動いて、過去の位置で状態が変わっていれば、どちらとも違う。
        expect([strip(movedThenCalled), strip(calledThenMoved)], `${at} 番目の読み書きで動いた`).toContainEqual(
          strip(actual),
        );
      }
      expect(tried).toBeGreaterThan(0);
    });
  }

  it('Codex の再現（R1-C01）: メモリを Proxy で包んで書いても、過去の位置では書けない', () => {
    for (let at = 1; at <= 20; at++) {
      const board = ranBoard();
      const address = 0x9000;
      const before = board.memory.peek(address);
      let reads = 0;
      const memory = new Proxy(board.memory, {
        get(target, key, receiver): unknown {
          if (++reads === at) {
            board.history.seek(0);
          }
          return Reflect.get(target, key, receiver);
        },
      });
      let thrown: unknown;
      try {
        memory.write(address, before ^ 0xFF);
      } catch (error) {
        thrown = error;
      }
      if (board.gateState === 'past') {
        expect(thrown, `${at}`).toBeInstanceOf(PastPositionError);
        expect(board.memory.peek(address), `${at}`).toBe(before);
      } else {
        expect(thrown, `${at}`).toBeUndefined();
        expect(board.memory.peek(address), `${at}`).toBe(before ^ 0xFF);
      }
    }
  });

  it('Codex の再現（R1-C02）: 履歴を Proxy で包んで進めても、過去の位置から新しい命令を実行しない', () => {
    for (let at = 1; at <= 20; at++) {
      const board = ranBoard();
      let reads = 0;
      const history = new Proxy(board.history, {
        get(target, key, receiver): unknown {
          if (++reads === at) {
            board.history.seek(0);
          }
          return Reflect.get(target, key, receiver);
        },
      });
      history.advance();
      if (board.history.length === 25) {
        // 過去の位置へ移ってから進んだ: 記録を 1 件当てただけ。
        expect(board.history.position, `${at}`).toBe(1);
        expect(board.gateState, `${at}`).toBe('past');
      } else {
        // 移る前に、最新の位置で 1 命令を実行した。
        expect(board.history.length, `${at}`).toBe(26);
        expect(board.history.position, `${at}`).toBe(26);
        expect(board.gateState, `${at}`).toBe('open');
      }
    }
  });
});
