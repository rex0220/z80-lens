// Stage 4a が、公開のコンストラクターで作った部品と、標準モード・CP/M モードのボードの、
// 公開の呼び出しのつながりを変えていないこと（Codex のレビュー P1-M02・P1-M03・P2-M03）。
//
// 2 つのモードを比べるテスト（tests/core/board/lrexos-differential.test.ts）は、両方が同じように
// 変わると気づけない。ここは、Stage 4a の前（`87e86b9`）の動きを、決まった期待値で確かめる。
import { describe, expect, it, vi } from 'vitest';
import {
  Board,
  DISK_BLANK_BYTE,
  DISK_COMMAND_READ,
  DISK_MEDIUM_SIZE,
  DipSwitch,
  DiskController,
  History,
  KeyInput,
  LedArray,
  MappedMemory,
  PORT_DIP_SWITCH,
  PORT_DISK_COMMAND,
  PORT_DISK_DATA,
  PORT_DISK_TRACK,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  PortIOBus,
  STANDARD_MEMORY_MAP,
  SevenSegmentDisplay,
  Uart,
  Z80Cpu,
  runBatch,
} from '../../src/core';
import type { DeviceChange } from '../../src/core';

describe('標準モード・CP/M モードの Board: 公開の reset() を通る', () => {
  for (const mode of ['standard', 'cpm'] as const) {
    it(`${mode}: loadProgram() は、公開の reset() を 1 回呼ぶ（継承したクラスの reset が呼ばれる）`, () => {
      class CountingBoard extends Board {
        calls = 0;

        override reset(): void {
          this.calls++;
          super.reset();
        }
      }
      const board = new CountingBoard({ mode });
      board.loadProgram({ entry: 0x4000, segments: [{ address: 0x4000, bytes: [0x00] }] });
      expect(board.calls).toBe(1);
      expect(board.cpu.pc).toBe(0x4000);
      board.reset();
      expect(board.calls).toBe(2);
    });

    it(`${mode}: loadProgram() の中の reset() は、差し替えた reset を呼ぶ`, () => {
      const board = new Board({ mode });
      const reset = vi.spyOn(board, 'reset');
      board.loadProgram({ entry: 0x4000, segments: [{ address: 0x4000, bytes: [0x00] }] });
      expect(reset).toHaveBeenCalledTimes(1);
    });

    it(`${mode}: Reset は、部品の公開の入口を、今までの順に呼ぶ`, () => {
      const board = new Board({ mode });
      const order: string[] = [];
      vi.spyOn(board.cpu, 'reset').mockImplementation(() => void order.push('cpu.reset'));
      vi.spyOn(board.cpu, 'setState').mockImplementation(() => void order.push('cpu.setState'));
      vi.spyOn(board.uart, 'reset').mockImplementation(() => void order.push('uart.reset'));
      vi.spyOn(board.leds, 'reset').mockImplementation(() => void order.push('leds.reset'));
      vi.spyOn(board.sevenSegment, 'reset').mockImplementation(() => void order.push('sevenSegment.reset'));
      if (board.disk !== undefined) {
        vi.spyOn(board.disk, 'reset').mockImplementation(() => void order.push('disk.reset'));
      }
      vi.spyOn(board.history, 'reset').mockImplementation(() => void order.push('history.reset'));
      const dip = vi.spyOn(board.dip, 'reset');
      const keys = vi.spyOn(board.keys, 'reset');
      board.reset();
      expect(order).toEqual([
        'cpu.reset',
        'cpu.setState',
        'uart.reset',
        'leds.reset',
        'sevenSegment.reset',
        ...(mode === 'cpm' ? ['disk.reset'] : []),
        'history.reset',
      ]);
      expect(dip).not.toHaveBeenCalled();
      expect(keys).not.toHaveBeenCalled();
    });

    it(`${mode}: loadProgram() は、メモリの公開の clear()・load() を呼ぶ`, () => {
      const board = new Board({ mode });
      const clear = vi.spyOn(board.memory, 'clear');
      const load = vi.spyOn(board.memory, 'load');
      board.loadProgram({
        entry: 0x4000,
        segments: [
          { address: 0x4000, bytes: [0x00] },
          { address: 0x5000, bytes: [0x76] },
        ],
      });
      expect(clear).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledTimes(2);
    });
  }
});

describe('公開のコンストラクターで作った History: 公開の clear() を通る', () => {
  class CountingHistory extends History {
    calls = 0;

    override clear(): void {
      this.calls++;
      super.clear();
    }
  }

  /** `LD A,0x5A` / `OUT (0x10),A` / `IN A,(0x11)` / `HALT` を置いた部品。 */
  function parts() {
    const memory = new MappedMemory(STANDARD_MEMORY_MAP);
    const io = new PortIOBus();
    const leds = new LedArray();
    io.attach(leds.ports, leds);
    let onRead = (): number => 0x00;
    io.attach(PORT_DIP_SWITCH, { read: () => onRead() });
    const cpu = new Z80Cpu(memory, io);
    memory.load(0x4000, [0x3E, 0x5A, 0xD3, PORT_LED, 0xDB, PORT_DIP_SWITCH, 0x76]);
    cpu.setState({ PC: 0x4000 });
    const history = new CountingHistory(cpu, memory, [leds]);
    return {
      leds,
      history,
      setOnRead: (next: () => number) => {
        onRead = next;
      },
    };
  }

  it('reset() は、clear() を 1 回呼ぶ', () => {
    const { history } = parts();
    history.reset();
    expect(history.calls).toBe(1);
  });

  it('setRecording() は、設定が変わるときだけ、clear() を 1 回呼ぶ', () => {
    const { history } = parts();
    history.setRecording(true);
    expect(history.calls).toBe(0);
    history.setRecording(false);
    expect(history.calls).toBe(1);
    history.setRecording(false);
    expect(history.calls).toBe(1);
    history.setRecording(true);
    expect(history.calls).toBe(2);
  });

  it('命令の実行の途中の例外は、clear() を 1 回呼ぶ（記録しているときだけ）', () => {
    const recorded = parts();
    recorded.history.advance();
    recorded.history.advance();
    recorded.setOnRead(() => {
      throw new Error('device failed');
    });
    expect(() => recorded.history.advance()).toThrow('device failed');
    expect(recorded.history.calls).toBe(1);

    const unrecorded = parts();
    unrecorded.history.setRecording(false);
    const before = unrecorded.history.calls;
    unrecorded.history.advance();
    unrecorded.history.advance();
    unrecorded.setOnRead(() => {
      throw new Error('device failed');
    });
    expect(() => unrecorded.history.advance()).toThrow('device failed');
    expect(unrecorded.history.calls).toBe(before);
  });

  it('記録の再生の失敗は、clear() を 1 回呼ぶ', () => {
    const { history, leds } = parts();
    history.advance();
    history.advance();
    // 最新の位置で、戻すときに失敗する変化を、この履歴の届け先へ届ける（いちばん新しい記録に付く）。
    const listener = leds.changeListener;
    expect(listener).toBeTypeOf('function');
    const failing: DeviceChange = {
      undo: () => {
        throw new Error('undo failed');
      },
      redo: () => {},
    };
    listener?.(failing);
    expect(() => history.seek(0)).toThrow('undo failed');
    expect(history.calls).toBe(1);
    expect(history.length).toBe(0);
  });

  it('advance() での記録の再生の失敗も、clear() を 1 回呼び、累計を、移る前の値に戻す', () => {
    const { history, leds } = parts();
    history.advance();
    history.advance();
    // 最新の位置で、やり直すときに失敗する変化を届ける（いちばん新しい記録に付く）。
    const failing: DeviceChange = {
      undo: () => {},
      redo: () => {
        throw new Error('redo failed');
      },
    };
    leds.changeListener?.(failing);
    history.seek(1);
    const steps = history.totalSteps;
    const tStates = history.totalTStates;
    expect(history.calls).toBe(0);
    expect(() => history.advance()).toThrow('redo failed');
    expect(history.calls).toBe(1);
    expect(history.length).toBe(0);
    expect(history.totalSteps).toBe(steps);
    expect(history.totalTStates).toBe(tStates);
    // 履歴は空になるが、続けて実行できる（`'truncate'`）。
    expect(history.advance()).toBeGreaterThan(0);
    expect(history.length).toBe(1);
  });
});

describe('公開のコンストラクターで作ったデバイス', () => {
  it('changeListener は、読めて、代入でき、代入した関数に変化が届く', () => {
    const leds = new LedArray();
    expect(leds.changeListener).toBeUndefined();
    const changes: DeviceChange[] = [];
    const listener = (change: DeviceChange): void => {
      changes.push(change);
    };
    leds.changeListener = listener;
    expect(leds.changeListener).toBe(listener);
    leds.write(PORT_LED, 0x0F);
    expect(changes).toHaveLength(1);
    changes[0]?.undo();
    expect(leds.value).toBe(0x00);
    leds.changeListener = undefined;
    leds.write(PORT_LED, 0x01);
    expect(changes).toHaveLength(1);
  });

  it('History は、渡したデバイスの changeListener に、自分の届け先を入れる（記録を切ると、外す）', () => {
    const memory = new MappedMemory(STANDARD_MEMORY_MAP);
    const uart = new Uart();
    const history = new History(new Z80Cpu(memory, new PortIOBus()), memory, [uart]);
    expect(uart.changeListener).toBeTypeOf('function');
    history.setRecording(false);
    expect(uart.changeListener).toBeUndefined();
    history.setRecording(true);
    expect(uart.changeListener).toBeTypeOf('function');
  });

  it('DiskController.setMedium は、長さと添字で読む（イテレーターを使わない）', () => {
    const source = new Uint8Array(DISK_MEDIUM_SIZE).fill(0x22);
    const bytes = new Proxy(source, {
      get(target, key) {
        if (key === Symbol.iterator) {
          return function* (): Generator<number> {
            yield 3;
          };
        }
        return Reflect.get(target, key) as unknown;
      },
    });
    const disk = new DiskController();
    disk.setMedium(0, bytes);
    expect(disk.readMedium(0)[0]).toBe(0x22);
    expect(disk.readMedium(0)[DISK_MEDIUM_SIZE - 1]).toBe(0x22);
    expect(disk.mediumVersion(0)).toBe(1);
  });

  it('DiskController.setMedium は、渡した並びの写しを持つ（後から書き換えても、変わらない）', () => {
    const source = new Uint8Array(DISK_MEDIUM_SIZE).fill(0x22);
    const disk = new DiskController();
    disk.setMedium(1, source);
    source.fill(0x33);
    expect(disk.readMedium(1)[0]).toBe(0x22);
  });
});

// ---------------------------------------------------------------------------
// Codex の再レビュー（R1-C03・R2-C01・R1-M01・R2-C02）
// ---------------------------------------------------------------------------

describe('標準モード・CP/M モードの Board: step()・runBatch・loadProgram() の途中の失敗', () => {
  for (const mode of ['standard', 'cpm'] as const) {
    it(`${mode}: step() は、公開の advance() と lastStep を、この順に 1 回ずつ使う（継承したクラスのものが呼ばれる）`, () => {
      const log: string[] = [];
      class Derived extends Board {
        override advance(): number {
          log.push('advance');
          return super.advance();
        }

        override get lastStep(): ReturnType<Board['step']> | undefined {
          log.push('lastStep');
          return super.lastStep;
        }
      }
      const board = new Derived({ mode });
      board.loadProgram({ entry: 0x4000, segments: [{ address: 0x4000, bytes: [0x00, 0x00] }] });
      log.length = 0;
      board.step();
      expect(log).toEqual(['advance', 'lastStep']);
    });

    it(`${mode}: runBatch は、1 命令ごとに、公開の advance() を 1 回呼ぶ`, () => {
      const board = new Board({ mode });
      board.loadProgram({ entry: 0x4000, segments: [{ address: 0x4000, bytes: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00] }] });
      const advance = vi.spyOn(board, 'advance');
      expect(runBatch(board, { maxSteps: 5 }).steps).toBe(5);
      expect(advance).toHaveBeenCalledTimes(5);
    });

    it(`${mode}: loadProgram() の 2 つ目の load() が失敗したら、そこまでの配置が残り、開始番地・CPU・履歴は、変わらない`, () => {
      const board = new Board({ mode });
      board.loadProgram({ entry: 0x4000, segments: [{ address: 0x4000, bytes: [0x00, 0x00, 0x00, 0x00] }] });
      board.step();
      board.step();
      const pc = board.cpu.pc;
      const original = board.memory.load.bind(board.memory);
      let calls = 0;
      vi.spyOn(board.memory, 'load').mockImplementation((address, bytes) => {
        calls++;
        if (calls === 2) {
          throw new Error('load failed');
        }
        original(address, bytes);
      });
      expect(() =>
        board.loadProgram({
          entry: 0x5000,
          segments: [
            { address: 0x5000, bytes: [0x3E] },
            { address: 0x6000, bytes: [0x76] },
          ],
        }),
      ).toThrow('load failed');
      // メモリは、消してから、1 つ目だけを置いた。
      expect(board.memory.peek(0x5000)).toBe(0x3E);
      expect(board.memory.peek(0x6000)).toBe(0x00);
      // 開始番地・CPU・履歴は、前のまま（`reset()` まで、進んでいない）。
      expect(board.entry).toBe(0x4000);
      expect(board.cpu.pc).toBe(pc);
      expect(board.history.length).toBe(2);
      expect(board.totalSteps).toBe(2);
    });
  }
});

describe('公開のコンストラクターで作った History: 最後の記録の結果', () => {
  it('最新の位置から見ても、過去の位置から見ても、NMI を求めた後でも、同じ。位置を戻しても、CPU は戻る', () => {
    const memory = new MappedMemory(STANDARD_MEMORY_MAP);
    memory.load(0x4000, [0x3E, 0x5A, 0x06, 0x11, 0x0E, 0x22, 0x76]);
    const cpu = new Z80Cpu(memory, new PortIOBus());
    cpu.setState({ PC: 0x4000, SP: 0xFFF0 });
    const history = new History(cpu, memory, []);
    history.advance();
    history.advance();
    history.advance();
    const expected = history.resultAt(3);
    // 3 つ目の命令（`LD C,0x22`。0x4004）の結果。
    expect(expected?.pc).toBe(0x4004);
    // 記録の後に求めた NMI は、最後の記録の結果には出ない。
    cpu.requestNmi();
    expect(history.resultAt(3)).toEqual(expected);
    const latest = cpu.getState();
    history.seek(1);
    expect(history.resultAt(3)).toEqual(expected);
    expect(history.resultAt(1)?.pc).toBe(0x4000);
    history.seek(3);
    expect(history.resultAt(3)).toEqual(expected);
    // 最新の位置へ戻ると、CPU は、離れる前の状態（NMI の控えを含む）。
    expect(cpu.getState()).toEqual(latest);
  });
});

describe('公開のコンストラクターで作ったデバイス: 届け先を呼ぶときの this', () => {
  /** 届け先（ふつうの関数）が呼ばれたときの `this` を、順に集める。 */
  function collector(): { listener: (change: DeviceChange) => void; seen: unknown[] } {
    const seen: unknown[] = [];
    return {
      seen,
      listener: function (this: unknown): void {
        seen.push(this);
      },
    };
  }

  it('Uart: 受信データの読み出しは、デバイスを this にして呼ぶ。ほかは、this なし', () => {
    const uart = new Uart();
    const { listener, seen } = collector();
    uart.changeListener = listener;
    uart.receive([0x41, 0x42]);
    uart.read(PORT_UART_DATA);
    uart.write(PORT_UART_STATUS, 0x01);
    uart.sendBreak();
    // 届く回数は、受信 1・読み出し 1・制御（受信の消去）1・Break 2（Break の印と、Break の文字の受信）。
    expect(seen).toEqual([undefined, uart, undefined, undefined, undefined]);
  });

  it('DiskController: レジスタ・データの読み書き・入れ替えは、デバイスを this にして呼ぶ。コマンドは、this なし', () => {
    const disk = new DiskController();
    const { listener, seen } = collector();
    disk.changeListener = listener;
    disk.write(PORT_DISK_TRACK, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    disk.read(PORT_DISK_DATA);
    disk.write(PORT_DISK_DATA, 0x5A);
    disk.setMedium(0, new Uint8Array(DISK_MEDIUM_SIZE));
    expect(seen).toEqual([disk, undefined, disk, disk, disk]);
  });

  it('LedArray・SevenSegmentDisplay・DipSwitch・KeyInput は、this なしで呼ぶ', () => {
    const { listener, seen } = collector();
    const leds = new LedArray();
    leds.changeListener = listener;
    leds.write(PORT_LED, 0x01);
    const sevenSegment = new SevenSegmentDisplay();
    sevenSegment.changeListener = listener;
    sevenSegment.write(PORT_SEVEN_SEGMENT_BASE, 0x01);
    const dip = new DipSwitch();
    dip.changeListener = listener;
    dip.setValue(0x01);
    const keys = new KeyInput();
    keys.changeListener = listener;
    keys.setValue(0x01);
    expect(seen).toEqual([undefined, undefined, undefined, undefined]);
  });

  /**
   * 届け先を、関数の `Proxy` にする。呼び出し（`apply`）のときの `this` と、関数のプロパティの読み出し
   * （`get`）を、別々に集める。デバイスは、届け先を呼ぶだけで、届け先のプロパティ（`call` など）を読まない。
   */
  function proxyCollector(): { listener: (change: DeviceChange) => void; seen: unknown[]; read: PropertyKey[] } {
    const seen: unknown[] = [];
    const read: PropertyKey[] = [];
    const listener = new Proxy((_change: DeviceChange): void => {}, {
      get(target, key, receiver): unknown {
        read.push(key);
        return Reflect.get(target, key, receiver);
      },
      apply(_target, thisArg: unknown, args: unknown[]): void {
        expect(args).toHaveLength(1);
        seen.push(thisArg);
      },
    });
    return { listener, seen, read };
  }

  it('届け先が関数の Proxy でも、呼ぶだけで、届け先のプロパティを読まない（Uart・DiskController）', () => {
    const uart = new Uart();
    const forUart = proxyCollector();
    uart.changeListener = forUart.listener;
    uart.receive([0x41, 0x42]);
    expect(uart.read(PORT_UART_DATA)).toBe(0x41);
    uart.write(PORT_UART_STATUS, 0x01);
    uart.sendBreak();
    expect(forUart.seen).toEqual([undefined, uart, undefined, undefined, undefined]);
    expect(forUart.read).toEqual([]);

    const disk = new DiskController();
    const forDisk = proxyCollector();
    disk.changeListener = forDisk.listener;
    disk.write(PORT_DISK_TRACK, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    disk.read(PORT_DISK_DATA);
    disk.write(PORT_DISK_DATA, 0x5A);
    disk.setMedium(0, new Uint8Array(DISK_MEDIUM_SIZE));
    expect(forDisk.seen).toEqual([disk, undefined, disk, disk, disk]);
    expect(forDisk.read).toEqual([]);
  });

  it('届け先が関数の Proxy でも、呼ぶだけで、届け先のプロパティを読まない（LED・7 セグ・DIP・キー）', () => {
    const { listener, seen, read } = proxyCollector();
    const leds = new LedArray();
    leds.changeListener = listener;
    leds.write(PORT_LED, 0x01);
    const sevenSegment = new SevenSegmentDisplay();
    sevenSegment.changeListener = listener;
    sevenSegment.write(PORT_SEVEN_SEGMENT_BASE, 0x01);
    const dip = new DipSwitch();
    dip.changeListener = listener;
    dip.setValue(0x01);
    const keys = new KeyInput();
    keys.changeListener = listener;
    keys.setValue(0x01);
    expect(seen).toEqual([undefined, undefined, undefined, undefined]);
    expect(read).toEqual([]);
  });
});

describe('標準モード・CP/M モードの Board: 部品は、受け手の公開のプロパティから読む', () => {
  /**
   * ボードを `Proxy` で包み、読み出した部品も、`Proxy` で包んで返す（ボードが、部品のメソッドを読んだことを、
   * 順に集める）。`failOn` の名前のメソッドを読んだら、例外を投げる。メソッドは、本物の部品を受け手にして
   * 動かす（部品の中の読み出しは、数えない）。
   */
  function wrappedBoard(board: Board, failOn?: string): { proxy: Board; order: string[] } {
    const order: string[] = [];
    const names = new Map<unknown, string>([
      [board.cpu, 'cpu'],
      [board.memory, 'memory'],
      [board.uart, 'uart'],
      [board.leds, 'leds'],
      [board.dip, 'dip'],
      [board.sevenSegment, 'sevenSegment'],
      [board.keys, 'keys'],
      [board.history, 'history'],
    ]);
    if (board.disk !== undefined) {
      names.set(board.disk, 'disk');
    }
    const wrappedParts = new Map<unknown, unknown>();
    for (const [part, partName] of names) {
      wrappedParts.set(
        part,
        new Proxy(part as object, {
          get(target, key, receiver): unknown {
            const value: unknown = Reflect.get(target, key, receiver);
            if (typeof value === 'function' && typeof key === 'string') {
              const name = `${partName}.${key}`;
              if (name === failOn) {
                throw new Error(`refused ${name}`);
              }
              order.push(name);
              return (...args: unknown[]): unknown =>
                Reflect.apply(value as (...given: unknown[]) => unknown, target, args);
            }
            return value;
          },
        }),
      );
    }
    const proxy = new Proxy(board, {
      get(target, key, receiver): unknown {
        const value: unknown = Reflect.get(target, key, receiver);
        return wrappedParts.get(value) ?? value;
      },
    });
    return { proxy, order };
  }

  for (const mode of ['standard', 'cpm'] as const) {
    const resetOrder = [
      'cpu.reset',
      'cpu.setState',
      'uart.reset',
      'leds.reset',
      'sevenSegment.reset',
      ...(mode === 'cpm' ? ['disk.reset'] : []),
      'history.reset',
    ];

    it(`${mode}: reset() は、受け手から読んだ部品の、公開の入口を、今までの順に呼ぶ`, () => {
      const board = new Board({ mode });
      const { proxy, order } = wrappedBoard(board);
      proxy.reset();
      expect(order).toEqual(resetOrder);
    });

    it(`${mode}: loadProgram() は、受け手から読んだメモリの clear()・load() を呼んでから、reset() の順に呼ぶ`, () => {
      const board = new Board({ mode });
      const { proxy, order } = wrappedBoard(board);
      proxy.loadProgram({
        entry: 0x4000,
        segments: [
          { address: 0x4000, bytes: [0x00] },
          { address: 0x5000, bytes: [0x76] },
        ],
      });
      expect(order).toEqual(['memory.clear', 'memory.load', 'memory.load', ...resetOrder]);
      expect(board.cpu.pc).toBe(0x4000);
    });

    it(`${mode}: 受け手から読んだ部品の入口が例外を投げたら、そこで止まる（その先の部品は、初期化しない）`, () => {
      const board = new Board({ mode });
      board.cpu.setState({ PC: 0x1234 });
      board.leds.write(PORT_LED, 0x5A);
      const first = wrappedBoard(board, 'cpu.reset');
      expect(() => first.proxy.reset()).toThrow('refused cpu.reset');
      expect(board.cpu.pc).toBe(0x1234);
      expect(board.leds.value).toBe(0x5A);

      const second = wrappedBoard(board, 'leds.reset');
      expect(() => second.proxy.reset()).toThrow('refused leds.reset');
      expect(second.order).toEqual(['cpu.reset', 'cpu.setState', 'uart.reset']);
      expect(board.cpu.pc).toBe(0x0000);
      expect(board.leds.value).toBe(0x5A);
    });
  }
});

describe('公開のコンストラクターで作った DiskController: setMedium は、読みながら、そのまま置く', () => {
  it('読み出しの途中から見えるディスクの中身は、置いている途中のもの', () => {
    const disk = new DiskController();
    disk.setMedium(0, new Uint8Array(DISK_MEDIUM_SIZE).fill(9));
    const bytes = new Proxy(new Uint8Array(DISK_MEDIUM_SIZE).fill(3), {
      get(target, key): unknown {
        // 2 バイト目として、その時点のディスクの 1 バイト目を返す。
        return key === '1' ? disk.readMedium(0)[0] : (Reflect.get(target, key) as unknown);
      },
    });
    disk.setMedium(0, bytes);
    expect([...disk.readMedium(0).slice(0, 3)]).toEqual([3, 3, 3]);
  });

  it('長さが、2 度目に読むと短くなる入力は、読めた分だけを置き、残りは変えない', () => {
    const disk = new DiskController();
    let lengthReads = 0;
    const bytes = new Proxy(new Uint8Array(DISK_MEDIUM_SIZE).fill(0x22), {
      get(target, key): unknown {
        if (key === 'length') {
          lengthReads++;
          return lengthReads > 1 ? 1 : DISK_MEDIUM_SIZE;
        }
        return Reflect.get(target, key) as unknown;
      },
    });
    disk.setMedium(0, bytes);
    expect([...disk.readMedium(0).slice(0, 3)]).toEqual([0x22, DISK_BLANK_BYTE, DISK_BLANK_BYTE]);
    expect(disk.mediumVersion(0)).toBe(1);
  });
});

describe('公開のコンストラクターで作った部品は、Proxy で包んで呼んでも、今までどおり動く', () => {
  /** 読み書きを、そのまま渡すだけの `Proxy`。 */
  function wrap<T extends object>(target: T): T {
    return new Proxy(target, {});
  }

  it('MappedMemory', () => {
    const memory = new MappedMemory(STANDARD_MEMORY_MAP);
    const proxy = wrap(memory);
    expect(proxy.write(0x8000, 0x12)).toBe('written');
    expect(proxy.write(0x0000, 0x12)).toBe('rom-protected');
    proxy.load(0x8001, [0x34]);
    expect([memory.peek(0x8000), memory.peek(0x8001)]).toEqual([0x12, 0x34]);
    proxy.clear();
    expect(memory.peek(0x8000)).toBe(0x00);
  });

  it('Z80Cpu と History', () => {
    const memory = new MappedMemory(STANDARD_MEMORY_MAP);
    memory.load(0x8000, [0x3E, 0x5A, 0x32, 0x00, 0x90, 0x76]);
    const cpu = new Z80Cpu(memory, new PortIOBus());
    const cpuProxy = wrap(cpu);
    cpuProxy.setState({ PC: 0x8000, SP: 0xFFF0 });
    expect(cpuProxy.step().tStates).toBe(7);
    expect(cpu.getState().A).toBe(0x5A);

    const history = wrap(new History(cpu, memory, []));
    expect(history.advance()).toBe(13);
    expect(memory.peek(0x9000)).toBe(0x5A);
    expect(history.stepBack()).toBe(true);
    expect(memory.peek(0x9000)).toBe(0x00);
    expect(history.stepForward()).toBe(true);
    history.seek(0);
    history.setRecording(false);
    history.setRecording(true);
    history.clear();
    history.reset();
    expect(history.length).toBe(0);
    cpuProxy.reset();
    expect(cpu.pc).toBe(0x0000);
  });

  it('デバイスと PortIOBus', () => {
    const uart = wrap(new Uart());
    expect(uart.receive([0x41])).toBe(1);
    expect(uart.read(PORT_UART_DATA)).toBe(0x41);
    uart.write(PORT_UART_DATA, 0x42);
    expect(uart.takeOutput()).toEqual([0x42]);
    uart.sendBreak();
    uart.reset();

    const leds = new LedArray();
    const io = wrap(new PortIOBus());
    io.attach(leds.ports, leds);
    io.write(PORT_LED, 0xA5);
    expect(leds.value).toBe(0xA5);
    wrap(leds).reset();
    expect(leds.value).toBe(0x00);

    const dip = wrap(new DipSwitch());
    dip.setValue(0x0F);
    dip.toggle(0);
    expect(dip.value).toBe(0x0E);
    const keys = wrap(new KeyInput());
    keys.setKey(1, true);
    expect(keys.value).toBe(0x02);
    const disk = wrap(new DiskController());
    disk.setMedium(0, new Uint8Array(DISK_MEDIUM_SIZE).fill(7));
    expect(disk.readMedium(0)[0]).toBe(7);
  });

  it('標準モードの Board', () => {
    const board = wrap(new Board());
    board.loadProgram({ entry: 0x8000, segments: [{ address: 0x8000, bytes: [0x3E, 0x5A, 0x76] }] });
    expect(board.step().tStates).toBe(7);
    expect(board.cpu.getState().A).toBe(0x5A);
    board.reset();
    expect(board.cpu.pc).toBe(0x8000);
  });
});
