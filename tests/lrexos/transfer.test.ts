// lrexos モードのボードで、Z80 のプログラム（OTIR・INIR）から、HostFS を読み書きする
// （docs/architecture.md S4a-8 (j)）。要件: Stage 4a の Z-01・Z-03。
//
// 観点は、LrexOS のリポジトリの docs/hostfs-protocol.md の 11 章の「転送の境界」と「番地の上位」。
import { describe, expect, it } from 'vitest';
import { PORT_HOST_FS_DATA, runBatch } from '../../src/core';
import type { Board } from '../../src/core';
import { R, WCT, pattern, utf8 } from '../helpers/host-fs';
import { CMD, Z80Program, loadZ80, lrexosMachine, memoryBytes } from '../helpers/host-fs-device';
import type { LrexosMachine } from '../helpers/host-fs-device';

/** パスを置く番地。 */
const PATH_AT = 0x4000;
/** 書くデータを置く番地。 */
const SOURCE_AT = 0x5000;
/** 読んだデータを置く番地。 */
const TARGET_AT = 0x6000;
/** ポートから読んだ値（STATUS・LENGTH など）を、順に置く番地。 */
const RESULT_AT = 0x7000;

const PATH = utf8('/data.bin');

/** 結果を、順に置いていく組み立て器。 */
class Recorder {
  private next = RESULT_AT;

  constructor(private readonly program: Z80Program) {}

  /** `port` を読んで、次の場所に置く。 */
  take(port: number): this {
    this.program.inTo(port, this.next);
    this.next++;
    return this;
  }

  /** STATUS・ERROR・LENGTH の下位・上位を、置く。 */
  outcome(): this {
    return this.take(0x40).take(0x41).take(0x44).take(0x45);
  }

  get count(): number {
    return this.next - RESULT_AT;
  }
}

/** パスを送って OPEN する（結果は、STATUS・ERROR・LENGTH の 4 バイト）。 */
function openFile(program: Z80Program, recorder: Recorder, mode: number): void {
  program.length(PATH.length).otir(PATH_AT, PATH.length).argument(mode).command(CMD.OPEN);
  recorder.outcome();
}

/** HALT まで実行する。 */
function runToHalt(board: Board): void {
  const result = runBatch(board, { maxSteps: 200_000 });
  expect(result.stopReason).toBe('halted');
}

/** 4 バイトずつの結果（STATUS・ERROR・LENGTH）を、読む。 */
function outcomes(board: Board, count: number): { status: number; error: number; length: number }[] {
  const bytes = memoryBytes(board, RESULT_AT, count * 4);
  return Array.from({ length: count }, (_, at) => ({
    status: bytes[at * 4] ?? 0xEE,
    error: bytes[at * 4 + 1] ?? 0xEE,
    length: (bytes[at * 4 + 2] ?? 0) | ((bytes[at * 4 + 3] ?? 0) << 8),
  }));
}

function expectClean(made: LrexosMachine): void {
  expect(made.device.getState().counters).toMatchObject({ protocolViolations: 0, internalErrors: 0, overreads: 0 });
}

describe('lrexos モード: Z80 のプログラムからの転送', () => {
  it.each([0, 1, 255, 256, 257, 512])('ファイルの長さ %i バイト: OTIR で書き、INIR で読み戻す', (size) => {
    const made = lrexosMachine();
    const { board, fs } = made;
    const content = pattern(size, size + 1);
    const program = new Z80Program();
    const recorder = new Recorder(program);

    // 書く: 256 バイトずつ（B = 0 は、256 バイト）。
    openFile(program, recorder, WCT);
    const writes: number[] = [];
    for (let at = 0; at < size; at += 256) {
      const part = Math.min(256, size - at);
      writes.push(part);
      program.length(part).otir(SOURCE_AT + at, part & 0xFF).command(CMD.WRITE);
      recorder.outcome();
    }
    program.command(CMD.CLOSE);
    recorder.outcome();

    // 読む: 256 バイトずつ求める。最後は、短い READ（か、EOF の 0）。
    openFile(program, recorder, R);
    const reads: number[] = [];
    for (let at = 0; at <= size; at += 256) {
      const part = Math.min(256, size - at);
      reads.push(part);
      program.length(256).command(CMD.READ);
      recorder.outcome();
      if (part > 0) {
        program.inir(TARGET_AT + at, part & 0xFF);
      }
    }
    // EOF の後の READ。
    program.length(256).command(CMD.READ);
    recorder.outcome();
    program.command(CMD.CLOSE);
    recorder.outcome();
    program.halt();

    loadZ80(board, program, [
      { address: PATH_AT, bytes: PATH },
      { address: SOURCE_AT, bytes: content },
    ]);
    runToHalt(board);

    const expected = [
      { status: 0, error: 0, length: PATH.length },
      ...writes.map((length) => ({ status: 0, error: 0, length })),
      // CLOSE は、LENGTH を変えない（直前の WRITE か、OPEN のパスの長さ）。
      { status: 0, error: 0, length: writes.at(-1) ?? PATH.length },
      { status: 0, error: 0, length: PATH.length },
      ...reads.map((length) => ({ status: 0, error: 0, length })),
      { status: 0, error: 0, length: 0 },
      { status: 0, error: 0, length: 0 },
    ];
    expect(outcomes(board, recorder.count / 4)).toEqual(expected);
    expect([...memoryBytes(board, TARGET_AT, size)]).toEqual([...content]);
    // 読んだ先の、次のバイトには、書いていない。
    expect(board.memory.read(TARGET_AT + size)).toBe(0x00);
    const host = fs.readFile('/data.bin');
    expect(host.ok && [...host.value]).toEqual([...content]);
    expect(fs.handles()).toEqual([]);
    expectClean(made);
  });

  it.each([
    [1, 1],
    [255, 255],
    [256, 0],
  ])('転送 %i バイト（B = %i）: WRITE と READ', (count, b) => {
    const made = lrexosMachine();
    const { board } = made;
    const content = pattern(count, 0x40);
    const program = new Z80Program();
    const recorder = new Recorder(program);
    openFile(program, recorder, WCT);
    program.length(count).otir(SOURCE_AT, b).command(CMD.WRITE);
    recorder.outcome();
    program.command(CMD.CLOSE);
    openFile(program, recorder, R);
    program.length(count).command(CMD.READ);
    recorder.outcome();
    program.inir(TARGET_AT, b).halt();
    loadZ80(board, program, [
      { address: PATH_AT, bytes: PATH },
      { address: SOURCE_AT, bytes: content },
    ]);
    runToHalt(board);
    expect(outcomes(board, 4)).toEqual([
      { status: 0, error: 0, length: PATH.length },
      { status: 0, error: 0, length: count },
      { status: 0, error: 0, length: PATH.length },
      { status: 0, error: 0, length: count },
    ]);
    expect([...memoryBytes(board, TARGET_AT, count)]).toEqual([...content]);
    // 出力のバッファを、ちょうど読み終えている。
    expect(made.device.getState()).toMatchObject({ outputLength: count, outputPosition: count, transferInProgress: false });
    expectClean(made);
  });

  it('短い READ: 100 バイトのファイルに 256 バイトを求めると、LENGTH = 100。その次は 0（EOF）', () => {
    const made = lrexosMachine();
    const { board, fs } = made;
    const content = pattern(100, 3);
    expect(fs.writeFile('/data.bin', content).ok).toBe(true);
    const program = new Z80Program();
    const recorder = new Recorder(program);
    openFile(program, recorder, R);
    program.length(256).command(CMD.READ);
    recorder.outcome();
    program.inir(TARGET_AT, 100).length(256).command(CMD.READ);
    recorder.outcome();
    program.halt();
    loadZ80(board, program, [{ address: PATH_AT, bytes: PATH }]);
    runToHalt(board);
    expect(outcomes(board, 3)).toEqual([
      { status: 0, error: 0, length: PATH.length },
      { status: 0, error: 0, length: 100 },
      { status: 0, error: 0, length: 0 },
    ]);
    expect([...memoryBytes(board, TARGET_AT, 100)]).toEqual([...content]);
    expectClean(made);
  });

  it('番地の上位は、ポートの選択に関わらない: OTIR・INIR の B = 0・1・255 で、届くのは 0x42', () => {
    // OTIR・INIR は、番地の上位に B を出す。届いたバイトの数で、DATA に届いたことを見る。
    for (const b of [0, 1, 255]) {
      const made = lrexosMachine();
      const { board, device } = made;
      const count = b === 0 ? 256 : b;
      const program = new Z80Program().otir(SOURCE_AT, b).halt();
      loadZ80(board, program, [{ address: SOURCE_AT, bytes: pattern(256, 1) }]);
      runToHalt(board);
      expect(device.getState(), `B = ${b}`).toMatchObject({ inputCount: count, inputOverflow: false });
      // INIR: 出力は空なので、読んだ数だけ、読み過ぎが増える（DATA が読まれたことの印）。
      const reader = new Z80Program().inir(TARGET_AT, b).halt();
      loadZ80(board, reader);
      runToHalt(board);
      expect(device.getState().counters.overreads, `B = ${b}`).toBe(count);
    }
  });

  it('番地の上位は、ポートの選択に関わらない: OUT (n),A は、A を上位に出す（0x1242 でも DATA）', () => {
    const made = lrexosMachine();
    const { board, device } = made;
    // A = 0x12 で OUT (0x42),A → 番地は 0x1242。A = 0xFF で OUT (0x43),A → 0xFF43（HANDLE）。
    const program = new Z80Program().out(PORT_HOST_FS_DATA, 0x12).out(PORT_HOST_FS_DATA, 0xFF).out(0x43, 0xFF).halt();
    loadZ80(board, program);
    runToHalt(board);
    expect(device.getState()).toMatchObject({ inputCount: 2, handle: 0xFF });
    // バスへ、16 ビットの番地を、じかに渡す。
    board.io.write(0x1242, 0x33);
    expect(device.getState().inputCount).toBe(3);
    expect(board.io.read(0x1243)).toBe(0xFF);
    expect(board.io.read(0xFF40)).toBe(0x00);
    expect(board.io.read(0x1242)).toBe(0x00);
    expect(device.getState().counters.overreads).toBe(1);
  });

  it('CPU の IN は、STATUS = 0x00 を読む（HostFS がある）。RESET → GET_VERSION で、版 1', () => {
    const made = lrexosMachine();
    const { board } = made;
    const program = new Z80Program()
      .inTo(0x40, RESULT_AT)
      .command(CMD.RESET)
      .inTo(0x40, RESULT_AT + 1)
      .command(CMD.GET_VERSION)
      .inTo(0x40, RESULT_AT + 2)
      .inTo(0x46, RESULT_AT + 3)
      .inTo(0x47, RESULT_AT + 4)
      .inTo(0x48, RESULT_AT + 5)
      .inTo(0x49, RESULT_AT + 6)
      .inTo(0x4A, RESULT_AT + 7)
      .inTo(0x4F, RESULT_AT + 8)
      .halt();
    // 結果の場所を、0 でない値で埋めておく。
    loadZ80(board, program, [{ address: RESULT_AT, bytes: new Uint8Array(9).fill(0xEE) }]);
    runToHalt(board);
    expect([...memoryBytes(board, RESULT_AT, 9)]).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0]);
    expectClean(made);
  });

  it('手順の誤りは、プログラムからも、STATUS と ERROR で見える（例外にならず、実行は続く）', () => {
    const made = lrexosMachine();
    const { board, device } = made;
    const program = new Z80Program();
    const recorder = new Recorder(program);
    // 未定義の番号。
    program.command(0x00);
    recorder.outcome();
    // 入力が残ったままの CLOSE。
    program.out(PORT_HOST_FS_DATA, 0x61).command(CMD.CLOSE);
    recorder.outcome();
    // LENGTH = 0 の READ。
    program.length(0).command(CMD.READ);
    recorder.outcome();
    // RENAME。
    program.command(CMD.RENAME);
    recorder.outcome();
    // 開いていないハンドルの CLOSE。
    program.handle(9).command(CMD.CLOSE);
    recorder.outcome();
    program.halt();
    loadZ80(board, program);
    runToHalt(board);
    expect(outcomes(board, 5)).toEqual([
      { status: 1, error: 0x81, length: 0 },
      { status: 1, error: 0x80, length: 0 },
      { status: 1, error: 0x80, length: 0 },
      { status: 1, error: 38, length: 0 },
      { status: 1, error: 9, length: 0 },
    ]);
    expect(device.getState().counters).toEqual({
      commands: 5,
      protocolViolations: 3,
      internalErrors: 0,
      overreads: 0,
      discardedTransfers: 0,
    });
    expect(board.gateState).toBe('open');
  });
});
