// lrexos モードのボード: 履歴と HostFS（docs/architecture.md S4a-8 (d)・(j)）。
// 要件: Stage 4a の Z-02・Z-03（HostFS は巻き戻らない。過去の位置では、HostFS を進めない）。
//
// 観点は、LrexOS のリポジトリの docs/hostfs-protocol.md の 11 章の「履歴」と「再生の失敗の後」。
import { describe, expect, it, vi } from 'vitest';
import { Board, PastPositionError, ResetRequiredError, runBatch } from '../../src/core';
import { MODE, R, pattern, snapshot, textOf, utf8 } from '../helpers/host-fs';
import {
  CMD,
  INITIAL_IMAGE,
  Z80Program,
  createFakeProvider,
  loadZ80,
  lrexosMachine,
  memoryBytes,
  plantFailingUndo,
  registers,
} from '../helpers/host-fs-device';
import type { LrexosMachine } from '../helpers/host-fs-device';

const IN_PATH = utf8('/in.txt');
const OUT_PATH = utf8('/out.txt');
const ROOT_PATH = utf8('/');

const IN_PATH_AT = 0x4000;
const OUT_PATH_AT = 0x4010;
const ROOT_PATH_AT = 0x4020;
const SOURCE_AT = 0x4100;
const TARGET_AT = 0x5000;
const ENTRY_AT = 0x5100;

const RWC = MODE.READ | MODE.WRITE | MODE.CREATE;

/**
 * OPEN・READ・OPENDIR・READDIR・OPEN（作る）・WRITE・SEEK・WRITE・CLOSE を行うプログラム。
 * 終わったとき、ハンドル 1（ディレクトリ。位置 1）と、ハンドル 2（/out.txt。位置 2）が、開いたまま。
 */
function scenario(): Z80Program {
  return (
    new Z80Program()
      // OPEN /in.txt（READ）→ ハンドル 0。READ 4 バイト → INIR。
      .length(IN_PATH.length)
      .otir(IN_PATH_AT, IN_PATH.length)
      .argument(R)
      .command(CMD.OPEN)
      .handle(0)
      .length(4)
      .command(CMD.READ)
      .inir(TARGET_AT, 4)
      // OPENDIR / → ハンドル 1。READDIR（/dev の 1 件。8 バイト）→ INIR。
      .length(ROOT_PATH.length)
      .otir(ROOT_PATH_AT, ROOT_PATH.length)
      .command(CMD.OPENDIR)
      .handle(1)
      .command(CMD.READDIR)
      .inir(ENTRY_AT, 8)
      // OPEN /out.txt（READ・WRITE・CREATE）→ ハンドル 2。WRITE 3 バイト、SEEK 1、WRITE 1 バイト。
      .length(OUT_PATH.length)
      .otir(OUT_PATH_AT, OUT_PATH.length)
      .argument(RWC)
      .command(CMD.OPEN)
      .handle(2)
      .length(3)
      .otir(SOURCE_AT, 3)
      .command(CMD.WRITE)
      .argument(1)
      .command(CMD.SEEK)
      .length(1)
      .otir(SOURCE_AT + 3, 1)
      .command(CMD.WRITE)
      // CLOSE ハンドル 0。
      .handle(0)
      .command(CMD.CLOSE)
      .halt()
  );
}

const SCENARIO_DATA = [
  { address: IN_PATH_AT, bytes: IN_PATH },
  { address: OUT_PATH_AT, bytes: OUT_PATH },
  { address: ROOT_PATH_AT, bytes: ROOT_PATH },
  { address: SOURCE_AT, bytes: utf8('abcZ') },
] as const;

/** 筋書きを、HALT まで実行したボード（履歴に、すべての命令の記録がある）。 */
function ranMachine(): LrexosMachine {
  const made = lrexosMachine();
  const { board, fs } = made;
  expect(fs.writeFile('/in.txt', utf8('HELLO')).ok).toBe(true);
  loadZ80(board, scenario(), SCENARIO_DATA);
  expect(runBatch(board, { maxSteps: 10_000 }).stopReason).toBe('halted');
  return made;
}

/** HostFS の側の、外から見える状態の全部。 */
function hostState(made: LrexosMachine) {
  return { fs: snapshot(made.fs), device: made.device.getState() };
}

describe('lrexos モード: 記録の再生は、HostFS を動かさない', () => {
  it('筋書きの結果: ファイル・ハンドル・位置・レジスタ', () => {
    const made = ranMachine();
    const { board, fs, device } = made;
    expect([...memoryBytes(board, TARGET_AT, 4)]).toEqual([...utf8('HELL')]);
    expect([...memoryBytes(board, ENTRY_AT, 8)]).toEqual([2, 0, 0, 0, 0, ...utf8('dev')]);
    const out = fs.readFile('/out.txt');
    expect(out.ok && textOf(out.value)).toBe('aZc');
    expect(fs.handles()).toEqual([
      { handle: 1, kind: 'directory', path: '/', position: 1, count: 2 },
      { handle: 2, kind: 'file', path: '/out.txt', mode: RWC, position: 2 },
    ]);
    expect(device.getState()).toMatchObject({ status: 0, error: 0, handle: 0, length: 1 });
    expect(device.getState().counters).toEqual({
      commands: 9,
      protocolViolations: 0,
      internalErrors: 0,
      overreads: 0,
      discardedTransfers: 0,
    });
    expect(board.gateState).toBe('open');
    expect(board.history.position).toBe(board.history.length);
  });

  it('戻る・進む・seek の間、ファイルの木・ハンドル・位置・レジスタ・記録の数が、変わらない', () => {
    const made = ranMachine();
    const { board } = made;
    const latest = hostState(made);
    const length = board.history.length;
    expect(length).toBeGreaterThan(40);

    // 1 つずつ、始めまで戻る。CPU とメモリは戻るが、HostFS は、最新のまま。
    for (let position = length - 1; position >= 0; position--) {
      expect(board.history.stepBack()).toBe(true);
      expect(board.gateState).toBe('past');
      expect(hostState(made), `position ${position}`).toEqual(latest);
    }
    expect(board.history.position).toBe(0);
    expect([...memoryBytes(board, TARGET_AT, 4)]).toEqual([0, 0, 0, 0]);
    expect([...memoryBytes(board, ENTRY_AT, 8)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);

    // 1 つずつ、最新まで進む（記録を当てる。実行し直さない）。
    for (let position = 1; position <= length; position++) {
      expect(board.history.stepForward()).toBe(true);
      expect(hostState(made), `position ${position}`).toEqual(latest);
    }
    expect(board.gateState).toBe('open');
    expect([...memoryBytes(board, TARGET_AT, 4)]).toEqual([...utf8('HELL')]);

    // とびとびの移動。
    for (const position of [0, length, 17, 3, length - 1, 1, length]) {
      board.history.seek(position);
      expect(hostState(made), `seek ${position}`).toEqual(latest);
    }
    expect(board.gateState).toBe('open');
  });

  it('過去の位置からの Board.step・advance・runBatch（再生）の間も、変わらない。最新に着くと、門が開く', () => {
    const made = ranMachine();
    const { board } = made;
    const latest = hostState(made);
    const length = board.history.length;

    board.history.seek(0);
    for (let count = 0; count < 20; count++) {
      board.step();
    }
    expect(board.history.position).toBe(20);
    for (let count = 0; count < 5; count++) {
      board.advance();
    }
    expect(board.history.position).toBe(25);
    expect(hostState(made)).toEqual(latest);

    // runBatch は、残りの記録を当てて、最新に着く（HALT で止まる）。
    const result = runBatch(board, { maxSteps: 10_000 });
    expect(result.stopReason).toBe('halted');
    expect(board.history.position).toBe(board.history.length);
    expect(board.gateState).toBe('open');
    expect(hostState(made)).toEqual(latest);
    // 再生の間に、コマンドは、1 つも実行されていない。
    expect(made.device.getState().counters.commands).toBe(9);
    expect(board.history.length).toBeGreaterThanOrEqual(length);
  });

  it('試験用のサービスで数える: 戻る・進む・seek・Board.step・runBatch の間、サービスの呼び出しが、1 つも増えない', () => {
    const provider = createFakeProvider();
    const service = provider.service;
    // READ の結果と、READDIR の 1 件を、筋書きに合わせる。
    service.answers.read = { ok: true, value: utf8('HELL') };
    service.answers.readDirectory = { ok: true, value: { kind: 2, size: 0, name: utf8('dev') } };
    service.answers.open = { ok: true, value: { handle: 0, size: 5 } };
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    loadZ80(board, scenario(), SCENARIO_DATA);
    expect(runBatch(board, { maxSteps: 10_000 }).stopReason).toBe('halted');
    // Reset（loadProgram の中）の reset と、筋書きの 9 つのコマンド。
    expect(service.names()).toEqual([
      'reset',
      'open',
      'read',
      'openDirectory',
      'readDirectory',
      'open',
      'write',
      'seek',
      'write',
      'close',
    ]);
    const calls = service.calls.length;
    const handleCalls = service.handleCalls;
    const reg = registers(board.io);
    const length = board.history.length;

    while (board.history.stepBack()) {
      // 始めまで戻る。
    }
    while (board.history.stepForward()) {
      // 最新まで進む。
    }
    for (const position of [0, length, 9, length - 1]) {
      board.history.seek(position);
    }
    board.history.seek(0);
    for (let count = 0; count < 30; count++) {
      board.step();
    }
    board.advance();
    expect(runBatch(board, { maxSteps: 10_000 }).stopReason).toBe('halted');

    expect(service.calls.length).toBe(calls);
    expect(service.handleCalls).toBe(handleCalls);
    expect(registers(board.io)).toEqual(reg);
    expect(board.gateState).toBe('open');
  });

  it('デバイスの read・write そのものが、再生の間、1 度も呼ばれない（戻る・進む・seek・Board.step・advance・runBatch）', () => {
    // S4a-17 の 9。状態が変わらないことに加えて、入口が呼ばれないことを、じかに確かめる。
    const made = ranMachine();
    const { board, device } = made;
    const length = board.history.length;
    const read = vi.spyOn(device, 'read');
    const write = vi.spyOn(device, 'write');
    const reset = vi.spyOn(device, 'reset');
    try {
      while (board.history.stepBack()) {
        // 始めまで戻る。
      }
      while (board.history.stepForward()) {
        // 最新まで進む。
      }
      for (const position of [0, length, 9, length - 1, 0]) {
        board.history.seek(position);
      }
      for (let count = 0; count < 30; count++) {
        board.step();
      }
      for (let count = 0; count < 5; count++) {
        board.advance();
      }
      expect(runBatch(board, { maxSteps: 10_000 }).stopReason).toBe('halted');
      expect(board.history.position).toBe(length);
      expect(read).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
      expect(reset).not.toHaveBeenCalled();
      // 見張りは、効いている（最新の位置での、じかの読み書きは、数に入る）。
      board.io.read(0x40);
      board.io.write(0x43, 2);
      expect(read).toHaveBeenCalledTimes(1);
      expect(write).toHaveBeenCalledTimes(1);
    } finally {
      read.mockRestore();
      write.mockRestore();
      reset.mockRestore();
    }
  });

  it('見張りは、実行では呼ばれる（同じ筋書きを、実行したとき）', () => {
    const made = lrexosMachine();
    const { board, fs, device } = made;
    expect(fs.writeFile('/in.txt', utf8('HELLO')).ok).toBe(true);
    loadZ80(board, scenario(), SCENARIO_DATA);
    const read = vi.spyOn(device, 'read');
    const write = vi.spyOn(device, 'write');
    try {
      expect(runBatch(board, { maxSteps: 10_000 }).stopReason).toBe('halted');
      // INIR の 4 + 8 バイト。OUT と OTIR は、それより多い。
      expect(read).toHaveBeenCalledTimes(12);
      expect(write.mock.calls.length).toBeGreaterThan(30);
    } finally {
      read.mockRestore();
      write.mockRestore();
    }
  });
});

describe('lrexos モード: 転送の途中で履歴を行き来しても、バッファは、そのまま（続きが、正しく進む）', () => {
  // S4a-17 の 12。HostFS のバッファは、履歴に入らない（巻き戻らない）。最新の位置へ戻れば、続きから進む。
  const PATH = utf8('/f.bin');
  const PATH_AT = 0x4000;
  const DATA_AT = 0x4100;
  const BACK_AT = 0x5000;
  const STEP_LIMIT = 1000;

  function roundTrip(board: Board): void {
    const length = board.history.length;
    expect(board.history.stepBack()).toBe(true);
    expect(board.history.stepBack()).toBe(true);
    board.history.seek(0);
    expect(board.gateState).toBe('past');
    board.history.seek(length - 1);
    expect(board.history.stepForward()).toBe(true);
    expect(board.history.position).toBe(length);
    expect(board.gateState).toBe('open');
  }

  it('INIR の途中（出力のバッファに、読んでいない残りがある）', () => {
    const made = lrexosMachine();
    const { board, fs, device } = made;
    const content = pattern(16, 3);
    expect(fs.writeFile('/f.bin', content).ok).toBe(true);
    const program = new Z80Program()
      .length(PATH.length)
      .otir(PATH_AT, PATH.length)
      .argument(R)
      .command(CMD.OPEN)
      .length(16)
      .command(CMD.READ)
      .inir(BACK_AT, 16)
      .command(CMD.CLOSE)
      .halt();
    loadZ80(board, program, [{ address: PATH_AT, bytes: PATH }]);
    for (let step = 0; step < STEP_LIMIT && device.getState().outputPosition < 5; step++) {
      board.step();
    }
    const before = hostState(made);
    expect(before.device).toMatchObject({ outputLength: 16, outputPosition: 5, transferInProgress: true });
    roundTrip(board);
    expect(hostState(made)).toEqual(before);
    expect([...memoryBytes(board, BACK_AT, 5)]).toEqual([...content.subarray(0, 5)]);
    // 続きは、6 バイト目から。
    expect(runBatch(board, { maxSteps: 10_000 }).stopReason).toBe('halted');
    expect([...memoryBytes(board, BACK_AT, 16)]).toEqual([...content]);
    // CLOSE が、出力のバッファを空にしている。
    expect(device.getState()).toMatchObject({ status: 0, outputLength: 0, outputPosition: 0, transferInProgress: false });
    expect(device.getState().counters).toEqual({
      commands: 3,
      protocolViolations: 0,
      internalErrors: 0,
      overreads: 0,
      discardedTransfers: 0,
    });
    expect(fs.handles()).toEqual([]);
  });

  it('OTIR の途中（入力のバッファに、送りかけのバイトがある）', () => {
    const made = lrexosMachine();
    const { board, fs, device } = made;
    const content = pattern(10, 7);
    const program = new Z80Program()
      .length(PATH.length)
      .otir(PATH_AT, PATH.length)
      .argument(RWC)
      .command(CMD.OPEN)
      .length(10)
      .otir(DATA_AT, 10)
      .command(CMD.WRITE)
      .command(CMD.CLOSE)
      .halt();
    loadZ80(board, program, [
      { address: PATH_AT, bytes: PATH },
      { address: DATA_AT, bytes: content },
    ]);
    // OPEN が済み、データの OTIR が 4 バイト送ったところまで。
    for (
      let step = 0;
      step < STEP_LIMIT && !(device.getState().counters.commands === 1 && device.getState().inputCount === 4);
      step++
    ) {
      board.step();
    }
    const before = hostState(made);
    expect(before.device).toMatchObject({ inputCount: 4, transferInProgress: true, counters: { commands: 1 } });
    roundTrip(board);
    expect(hostState(made)).toEqual(before);
    expect(runBatch(board, { maxSteps: 10_000 }).stopReason).toBe('halted');
    const written = fs.readFile('/f.bin');
    expect(written.ok && [...written.value]).toEqual([...content]);
    expect(device.getState()).toMatchObject({ status: 0, inputCount: 0, transferInProgress: false });
    expect(device.getState().counters).toEqual({
      commands: 3,
      protocolViolations: 0,
      internalErrors: 0,
      overreads: 0,
      discardedTransfers: 0,
    });
  });
});

describe('lrexos モード: 過去の位置では、HostFS を進めない', () => {
  /** 過去の位置（途中）を見ているボード。 */
  function pastMachine(): LrexosMachine {
    const made = ranMachine();
    made.board.history.seek(10);
    expect(made.board.gateState).toBe('past');
    return made;
  }

  function changes(made: LrexosMachine): readonly [string, () => unknown][] {
    const { board, fs, device } = made;
    return [
      ['board.io.read(0x42)', () => board.io.read(0x42)],
      ['board.io.read(0x1242)', () => board.io.read(0x1242)],
      ['board.io.write(0x40, 0x01)', () => board.io.write(0x40, 0x01)],
      ['board.io.write(0x40, 0x04)', () => board.io.write(0x40, CMD.CLOSE)],
      ['board.io.write(0x42, …)', () => board.io.write(0x42, 0x61)],
      ['board.io.write(0x43, …)', () => board.io.write(0x43, 0x01)],
      ['board.io.write(0x4F, …)', () => board.io.write(0x4F, 0x01)],
      ['device.read(0x42)', () => device.read(0x42)],
      ['device.write(0x40, 0x01)', () => device.write(0x40, 0x01)],
      ['device.reset()', () => device.reset()],
      ['アップロード（新しいファイル）', () => fs.writeFile('/new.txt', utf8('x'))],
      ['アップロード（あるファイル）', () => fs.writeFile('/in.txt', utf8('x'))],
      ['Import', () => fs.importImage(utf8(INITIAL_IMAGE))],
    ];
  }

  it('状態を変えるポートの操作・デバイスの reset()・アップロード・Import を、何も変えずに拒否する', () => {
    const made = pastMachine();
    const before = hostState(made);
    const position = made.board.history.position;
    for (const [label, call] of changes(made)) {
      expect(call, label).toThrow(PastPositionError);
      expect(hostState(made), label).toEqual(before);
    }
    expect(made.board.history.position).toBe(position);
    expect(made.board.gateState).toBe('past');
    expect(made.board.hostFsChangeRefusal('upload')).toBe('past');
    expect(made.board.hostFsChangeRefusal('replace')).toBe('past');
  });

  it('例外の文に、入口の名前が入る', () => {
    const { board, fs, device } = pastMachine();
    expect(() => board.io.read(0x42)).toThrow('HostFsDevice.read is not allowed at a past history position');
    expect(() => board.io.write(0x40, 0x01)).toThrow('HostFsDevice.write is not allowed at a past history position');
    expect(() => device.reset()).toThrow('HostFsDevice.reset is not allowed at a past history position');
    expect(() => fs.writeFile('/a', utf8('x'))).toThrow('HostFs.upload is not allowed at a past history position');
    expect(() => fs.importImage(utf8(INITIAL_IMAGE))).toThrow('HostFs.replace is not allowed at a past history position');
  });

  it('状態を変えない読み出しは、通り、最新の HostFS の値を返す', () => {
    const made = pastMachine();
    const { board, fs, device } = made;
    const before = hostState(made);
    expect(registers(board.io)).toEqual({ status: 0, error: 0, handle: 0, length: 1, argument: 1 });
    expect(board.io.read(0x4A)).toBe(0x00);
    expect(device.transferInProgress).toBe(false);
    expect(device.getState().handles).toHaveLength(2);
    // ホスト側の、読むだけの入口。
    const out = fs.readFile('/out.txt');
    expect(out.ok && textOf(out.value)).toBe('aZc');
    expect(fs.stat('/out.txt')).toMatchObject({ ok: true, value: { size: 3 } });
    expect(fs.list('/')).toMatchObject({ ok: true });
    expect(fs.isOpen('/out.txt')).toBe(true);
    expect(fs.handles()).toHaveLength(2);
    expect(fs.exportImage().length).toBeGreaterThan(0);
    expect(hostState(made)).toEqual(before);
  });

  it('最新の位置へ戻れば、続きを実行できる（HostFS は、戻る前と同じ状態から続く）', () => {
    const made = pastMachine();
    const { board, fs } = made;
    board.history.seek(board.history.length);
    expect(board.gateState).toBe('open');
    // ハンドル 2（/out.txt。位置 2）に、1 バイト足す。
    board.io.write(0x43, 2);
    board.io.write(0x44, 1);
    board.io.write(0x45, 0);
    board.io.write(0x42, 0x21);
    board.io.write(0x40, CMD.WRITE);
    expect(registers(board.io)).toMatchObject({ status: 0, length: 1 });
    const out = fs.readFile('/out.txt');
    expect(out.ok && textOf(out.value)).toBe('aZ!');
  });
});

describe('lrexos モード: Reset が要る状態では、HostFS を変えない', () => {
  /** 記録の再生に失敗したボード。 */
  function failedMachine(): LrexosMachine {
    const made = ranMachine();
    const { board } = made;
    plantFailingUndo(board);
    expect(() => board.history.seek(board.history.length - 1)).toThrow('undo failed');
    expect(board.gateState).toBe('reset-required');
    return made;
  }

  function attempts(made: LrexosMachine): readonly [string, () => unknown][] {
    const { board, fs, device } = made;
    return [
      ['board.io.read(0x42)', () => board.io.read(0x42)],
      ['board.io.write(0x40, 0x01)', () => board.io.write(0x40, 0x01)],
      ['board.io.write(0x42, …)', () => board.io.write(0x42, 0x61)],
      ['board.io.write(0x4A, …)', () => board.io.write(0x4A, 0x61)],
      ['device.reset()', () => device.reset()],
      ['アップロード', () => fs.writeFile('/new.txt', utf8('x'))],
      ['Import', () => fs.importImage(utf8(INITIAL_IMAGE))],
      ['board.advance()', () => board.advance()],
    ];
  }

  it('アップロード・Import・ポートの操作・デバイスの reset() を、何も変えずに拒否する', () => {
    const made = failedMachine();
    const before = hostState(made);
    for (const [label, call] of attempts(made)) {
      expect(call, label).toThrow(ResetRequiredError);
      expect(hostState(made), label).toEqual(before);
    }
    expect(made.board.hostFsChangeRefusal('upload')).toBe('reset-required');
    expect(made.board.hostFsChangeRefusal('replace')).toBe('reset-required');
    // 読むだけの入口は、通る。
    expect(registers(made.board.io)).toMatchObject({ status: 0, handle: 0 });
    expect(made.fs.readFile('/in.txt')).toMatchObject({ ok: true });
    expect(() => made.fs.writeFile('/a', utf8('x'))).toThrow('HostFs.upload is not allowed until the board is reset');
  });

  it('Board の Reset で立て直すと、普通の条件に戻る（ハンドルは閉じ、ファイルの中身は残る）', () => {
    const made = failedMachine();
    const { board, fs, device } = made;
    board.reset();
    expect(board.gateState).toBe('open');
    expect(fs.handles()).toEqual([]);
    expect(device.getState()).toMatchObject({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
    const out = fs.readFile('/out.txt');
    expect(out.ok && textOf(out.value)).toBe('aZc');
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(fs.writeFile('/new.txt', pattern(3))).toEqual({ ok: true, value: undefined });
    expect(() => board.io.write(0x40, CMD.GET_VERSION)).not.toThrow();
    expect(registers(board.io)).toMatchObject({ status: 0, argument: 1 });
  });

  it('loadProgram でも立て直せる', () => {
    const made = failedMachine();
    const { board, fs } = made;
    loadZ80(board, new Z80Program().halt());
    expect(board.gateState).toBe('open');
    expect(fs.handles()).toEqual([]);
    expect(fs.importImage(utf8(INITIAL_IMAGE))).toEqual({ ok: true });
  });
});
