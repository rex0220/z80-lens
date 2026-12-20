// lrexos モードのボード: HostFS のサービス（core の外のコード）の中から、ボードを呼んだとき
// （docs/architecture.md S4a-8 (g) の表。S4a-3 (f) の 5 の、3 つの場面）。要件: Stage 4a の Z-02・Z-03。
//
// `src/hostfs/` のサービスは、ゲストの操作の中から、ボードを呼ばない。ここは、ほかの実装を渡されたときにも、
// ボードの約束（過去の位置で HostFS を進めない。途中の状態から、位置を動かさない）が破れないことを、
// 試験用のサービスで確かめる。
import { describe, expect, it } from 'vitest';
import { Board, HostFsChangeError, runBatch } from '../../src/core';
import type { HostFsChangeRefusal } from '../../src/core';
import { createHostFs } from '../../src/hostfs';
import { E, MODE, R, utf8 } from '../helpers/host-fs';
import {
  CMD,
  Z80Program,
  close,
  createFakeProvider,
  createFakeService,
  loadZ80,
  open,
  pathCommand,
  plantFailingUndo,
  registers,
  write,
} from '../helpers/host-fs-device';
import type { FakeProvider, FakeService } from '../helpers/host-fs-device';

/** コマンドの OUT の手前までの、命令の数。 */
const STEPS_BEFORE_COMMAND = 7;

/** コマンドの途中に、デバイスが初期化されたときのレジスタ（初期化したまま、STATUS と ERROR だけが INTERNAL。S4a-20 の 2）。 */
const INTERNAL_REGISTERS = { status: 1, error: E.INTERNAL, handle: 0, length: 0, argument: 0 };

interface Machine {
  readonly board: Board;
  readonly provider: FakeProvider;
}

/** 何命令か実行して、履歴に記録がある、試験用のサービスのボード。次の命令は、CLOSE のコマンドの OUT。 */
function machine(service?: FakeService): Machine {
  const provider = createFakeProvider(service);
  const board = new Board({ mode: 'lrexos', hostFs: provider });
  // 0x10 への出力（2 命令 × 2）、HANDLE = 3（2 命令）、CLOSE（LD A と OUT）、HALT。OUT の手前まで進める。
  loadZ80(board, new Z80Program().out(0x10, 0x55).out(0x10, 0xAA).handle(3).command(CMD.CLOSE).halt());
  for (let count = 0; count < STEPS_BEFORE_COMMAND; count++) {
    board.step();
  }
  expect(board.history.length).toBe(STEPS_BEFORE_COMMAND);
  expect(provider.service.names()).toEqual(['reset']);
  return { board, provider };
}

/**
 * HostFS のデバイスの記録の数を、5 つとも 0 でない値にする（途中で 0 へ戻す誤りを、見分けるため。S4a-20 の 3・
 * S4a-21 の 5）。HANDLE は、3 に戻す（次の命令の CLOSE が使う）。
 */
function countEverything(made: Machine): void {
  const { board, provider } = made;
  // 読み過ぎと、手順の誤り（未定義の番号のコマンド）。
  expect(board.io.read(0x42)).toBe(0x00);
  board.io.write(0x40, 0xFF);
  // INTERNAL（サービスの例外）。
  provider.service.answers.stat = () => {
    throw new Error('stat failed');
  };
  expect(pathCommand(board.io, CMD.STAT, '/a')).toMatchObject({ status: 1, error: E.INTERNAL });
  delete provider.service.answers.stat;
  // 捨てた転送（送りかけの入力の上の、デバイスの Reset）。
  board.io.write(0x42, 7);
  board.hostFs?.reset();
  board.io.write(0x43, 3);
  expect(board.hostFs?.getState().counters).toEqual({
    commands: 2,
    protocolViolations: 1,
    internalErrors: 1,
    overreads: 1,
    discardedTransfers: 1,
  });
}

/** サービスの中から試す操作（名前と、呼び方）。 */
function operations(made: Machine): readonly [string, () => unknown][] {
  const { board, provider } = made;
  const link = provider.link;
  if (link === undefined) {
    throw new Error('The provider is not connected');
  }
  const device = board.hostFs;
  if (device === undefined) {
    throw new Error('The board has no HostFS device');
  }
  return [
    ['history.advance', () => board.history.advance()],
    ['history.seek', () => board.history.seek(0)],
    ['history.seek（同じ位置）', () => board.history.seek(board.history.position)],
    ['history.stepBack', () => board.history.stepBack()],
    ['history.stepForward', () => board.history.stepForward()],
    ['history.clear', () => board.history.clear()],
    ['history.reset', () => board.history.reset()],
    ['history.setRecording', () => board.history.setRecording(false)],
    ['board.advance', () => board.advance()],
    ['board.step', () => board.step()],
    ['runBatch', () => runBatch(board, { maxSteps: 5 })],
    ['board.reset', () => board.reset()],
    ['board.loadProgram', () => loadZ80(board, new Z80Program().halt())],
    ['io.write（COMMAND）', () => board.io.write(0x40, CMD.GET_VERSION)],
    ['io.write（DATA）', () => board.io.write(0x42, 0x61)],
    ['io.write（HANDLE）', () => board.io.write(0x43, 0x01)],
    ['io.read（DATA）', () => board.io.read(0x42)],
    ['device.reset', () => device.reset()],
    ['uart.receive', () => board.uart.receive(0x41)],
    ['link.assertHostChange（upload）', () => link.assertHostChange('upload')],
    ['link.assertHostChange（replace）', () => link.assertHostChange('replace')],
  ];
}

/** 操作を、順に試す。結果は、名前 → 例外の名前と文（通ったら undefined）。 */
function attemptAll(made: Machine): Map<string, string | undefined> {
  const results = new Map<string, string | undefined>();
  for (const [name, call] of operations(made)) {
    try {
      call();
      results.set(name, undefined);
    } catch (error) {
      results.set(name, error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    }
  }
  return results;
}

/** ボードの側の、外から見える状態（HostFS のデバイスを除く）。 */
function boardState(board: Board) {
  return {
    cpu: board.cpu.getState(),
    leds: board.leds.getState(),
    length: board.history.length,
    position: board.history.position,
    recording: board.history.recording,
    steps: board.totalSteps,
    gate: board.gateState,
    entry: board.entry,
  };
}

/** 期待する結果を、並べる。 */
function expectedResults(parts: {
  readonly history: (entry: string) => string;
  readonly rebuild: (entry: string) => string;
  /** `runBatch` は、始めに、自分で門を確かめる（開いていれば、`History.advance` が断る）。 */
  readonly runBatch?: string;
  readonly device: (entry: string) => string;
  readonly uart: string | undefined;
  readonly link: (entry: string) => string;
}): Map<string, string | undefined> {
  return new Map<string, string | undefined>([
    ['history.advance', parts.history('History.advance')],
    ['history.seek', parts.history('History.seek')],
    ['history.seek（同じ位置）', parts.history('History.seek')],
    ['history.stepBack', parts.history('History.stepBack')],
    ['history.stepForward', parts.history('History.stepForward')],
    ['history.clear', parts.history('History.clear')],
    ['history.reset', parts.history('History.reset')],
    ['history.setRecording', parts.history('History.setRecording')],
    ['board.advance', parts.history('History.advance')],
    ['board.step', parts.history('History.advance')],
    ['runBatch', parts.runBatch ?? parts.history('History.advance')],
    ['board.reset', parts.rebuild('Board.reset')],
    ['board.loadProgram', parts.rebuild('Board.loadProgram')],
    ['io.write（COMMAND）', parts.device('HostFsDevice.write')],
    ['io.write（DATA）', parts.device('HostFsDevice.write')],
    ['io.write（HANDLE）', parts.device('HostFsDevice.write')],
    ['io.read（DATA）', parts.device('HostFsDevice.read')],
    ['device.reset', parts.device('HostFsDevice.reset')],
    ['uart.receive', parts.uart],
    ['link.assertHostChange（upload）', parts.link('HostFs.upload')],
    ['link.assertHostChange（replace）', parts.link('HostFs.replace')],
  ]);
}

const COMMAND_IN_PROGRESS = (entry: string): string => `Error: ${entry} is not allowed while a command is in progress`;
const STEP_IN_PROGRESS = (entry: string): string => `Error: ${entry} is not allowed while a step is in progress`;
const HOST_FS_COMMAND_IN_PROGRESS = (entry: string): string =>
  `Error: ${entry} is not allowed while a HostFS command is in progress`;
const REBUILDING = (entry: string): string => `Error: ${entry} is not allowed while the board is being rebuilt`;
const RESET_REQUIRED = (entry: string): string => `ResetRequiredError: ${entry} is not allowed until the board is reset`;
const PAST_POSITION = (entry: string): string => `PastPositionError: ${entry} is not allowed at a past history position`;
const CHANGE_DURING_STEP = (entry: string): string =>
  `HostFsChangeError: ${entry} is not allowed while a step is in progress`;

describe('場面 1: 命令の実行中（CPU の OUT の中のコマンド）', () => {
  it('履歴を動かす入口・立て直し・HostFS のデバイス・ホスト側の変更は、断る。ほかの部品の入口は、今のまま通る', () => {
    const made = machine();
    const { board, provider } = made;
    let results: Map<string, string | undefined> | undefined;
    let refusals: (HostFsChangeRefusal | undefined)[] = [];
    let inside: unknown;
    provider.service.during = (name) => {
      if (name !== 'close') {
        return;
      }
      const before = boardState(board);
      results = attemptAll(made);
      refusals = [board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace')];
      inside = [before, boardState(board)];
    };
    board.step();
    expect(results).toEqual(
      expectedResults({
        history: STEP_IN_PROGRESS,
        rebuild: STEP_IN_PROGRESS,
        device: COMMAND_IN_PROGRESS,
        uart: undefined,
        link: CHANGE_DURING_STEP,
      }),
    );
    expect(refusals).toEqual(['step-in-progress', 'step-in-progress']);
    // 途中で、ボードの状態は、変わっていない（UART の受信を除く）。
    const [before, after] = inside as [unknown, unknown];
    expect(after).toEqual(before);
    expect(board.uart.peekReceived()).toEqual([0x41]);
    // コマンドは、普通に終わり、実行は続く。サービスは、1 度だけ呼ばれた。
    expect(provider.service.names()).toEqual(['reset', 'close']);
    expect(registers(board.io)).toMatchObject({ status: 0, error: 0, handle: 3 });
    expect(board.hostFs?.getState().counters).toMatchObject({ commands: 1, internalErrors: 0 });
    expect(board.history.length).toBe(STEPS_BEFORE_COMMAND + 1);
    expect(board.gateState).toBe('open');
    provider.service.during = undefined;
    expect(runBatch(board, { maxSteps: 10 }).stopReason).toBe('halted');
    // UART の受信は、その命令の記録に入っている（戻すと、消える）。
    board.history.seek(STEPS_BEFORE_COMMAND);
    expect(board.uart.peekReceived()).toEqual([]);
    board.history.seek(board.history.length);
    expect(board.uart.peekReceived()).toEqual([0x41]);
  });

  it('例外の種類: ホスト側の変更は HostFsChangeError（step-in-progress）', () => {
    const made = machine();
    const { board, provider } = made;
    let thrown: unknown;
    provider.service.during = (name) => {
      if (name === 'close') {
        try {
          provider.link?.assertHostChange('upload');
        } catch (error) {
          thrown = error;
        }
      }
    };
    board.step();
    expect(thrown).toBeInstanceOf(HostFsChangeError);
    expect((thrown as HostFsChangeError).reason).toBe('step-in-progress');
  });

  it('約束に無い時点の replaced(): デバイスの初期化だけ。コマンドは、INTERNAL で終える。履歴と門は、そのまま', () => {
    const made = machine();
    const { board, provider } = made;
    provider.service.answers.close = { ok: false, error: 9 };
    provider.service.during = (name) => {
      if (name === 'close') {
        provider.link?.replaced();
      }
    };
    expect(() => board.step()).not.toThrow();
    // 初期化したまま（HANDLE = 3 も、EBADF の結果も、残っていない）。STATUS と ERROR だけが INTERNAL。
    expect(registers(board.io)).toEqual(INTERNAL_REGISTERS);
    expect(board.hostFs?.getState().counters).toMatchObject({ commands: 1, internalErrors: 1 });
    expect(board.history.length).toBe(STEPS_BEFORE_COMMAND + 1);
    expect(board.gateState).toBe('open');
    expect(board.totalSteps).toBe(STEPS_BEFORE_COMMAND + 1);
    // 実行は続く。
    provider.service.during = undefined;
    expect(runBatch(board, { maxSteps: 10 }).stopReason).toBe('halted');
  });

  it('サービスが例外を投げても、実行のループへは出ない（INTERNAL）。途中の印は下り、履歴は動かせる', () => {
    const made = machine();
    const { board, provider } = made;
    provider.service.answers.close = () => {
      throw new Error('service failed');
    };
    expect(() => board.step()).not.toThrow();
    expect(registers(board.io)).toMatchObject({ status: 1, error: 0x82, handle: 3 });
    expect(board.gateState).toBe('open');
    expect(board.history.stepBack()).toBe(true);
    board.history.seek(board.history.length);
    expect(board.gateState).toBe('open');
  });
});

describe('場面 2: 公開のデバイスの操作の中（利用者が、最新の位置で、ポートを直接操作した）', () => {
  it.each([
    ['board.io.write(0x40, CLOSE)', (board: Board) => board.io.write(0x40, CMD.CLOSE), 'close'],
    ['board.io.write(0x40, RESET)', (board: Board) => board.io.write(0x40, CMD.RESET), 'reset'],
    ['device.reset()', (board: Board) => board.hostFs?.reset(), 'reset'],
  ] as const)('%s の中: 履歴を動かす入口・立て直し・HostFS のデバイス・ホスト側の変更は、断る', (_label, run, operation) => {
    const made = machine();
    const { board, provider } = made;
    let results: Map<string, string | undefined> | undefined;
    let refusals: (HostFsChangeRefusal | undefined)[] = [];
    let inside: unknown;
    provider.service.during = (name) => {
      if (name !== operation) {
        return;
      }
      const before = boardState(board);
      results = attemptAll(made);
      refusals = [board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace')];
      inside = [before, boardState(board)];
    };
    run(board);
    expect(results).toEqual(
      expectedResults({
        history: HOST_FS_COMMAND_IN_PROGRESS,
        rebuild: HOST_FS_COMMAND_IN_PROGRESS,
        device: COMMAND_IN_PROGRESS,
        uart: undefined,
        link: CHANGE_DURING_STEP,
      }),
    );
    expect(refusals).toEqual(['step-in-progress', 'step-in-progress']);
    const [before, after] = inside as [unknown, unknown];
    expect(after).toEqual(before);
    expect(provider.service.names()).toEqual(['reset', operation]);
    // 位置は、最新のまま。門は、開いている。印は、下りている（この後は、動かせる）。
    expect(board.history.position).toBe(board.history.length);
    expect(board.gateState).toBe('open');
    provider.service.during = undefined;
    expect(board.history.stepBack()).toBe(true);
    expect(board.gateState).toBe('past');
    board.history.seek(board.history.length);
    expect(() => board.reset()).not.toThrow();
  });

  it('約束に無い時点の replaced(): デバイスの初期化だけ。コマンドは、INTERNAL で終える（履歴と門は、そのまま）', () => {
    const made = machine();
    const { board, provider } = made;
    board.io.write(0x43, 7);
    provider.service.during = (name) => {
      if (name === 'close') {
        provider.link?.replaced();
      }
    };
    board.io.write(0x40, CMD.CLOSE);
    expect(registers(board.io)).toEqual(INTERNAL_REGISTERS);
    expect(board.hostFs?.getState().counters).toMatchObject({ commands: 1, internalErrors: 1 });
    expect(board.history.length).toBe(STEPS_BEFORE_COMMAND);
    expect(board.gateState).toBe('open');
  });

  it('サービスが例外を投げた後も、印は下りる（履歴を動かせる）', () => {
    const made = machine();
    const { board, provider } = made;
    provider.service.answers.close = () => {
      throw new Error('service failed');
    };
    board.io.write(0x40, CMD.CLOSE);
    expect(registers(board.io)).toMatchObject({ status: 1, error: 0x82 });
    expect(() => board.history.seek(0)).not.toThrow();
    board.history.seek(board.history.length);
    provider.service.answers.reset = () => {
      throw new Error('reset failed');
    };
    expect(() => board.hostFs?.reset()).toThrow('reset failed');
    expect(() => board.history.seek(0)).not.toThrow();
  });
});

describe('場面 3: 立て直しの間（ボードの Reset・loadProgram の中の、サービスの reset()）', () => {
  it.each([
    ['board.reset()', (board: Board) => board.reset()],
    ['board.loadProgram()', (board: Board) => loadZ80(board, new Z80Program().halt())],
  ] as const)('%s の中: 履歴を動かす入口と立て直しは、立て直しの印で断り、ほかは、門が断る', (_label, run) => {
    const made = machine();
    const { board, provider } = made;
    let results: Map<string, string | undefined> | undefined;
    let refusals: (HostFsChangeRefusal | undefined)[] = [];
    let gate: string | undefined;
    provider.service.during = (name) => {
      if (name !== 'reset') {
        return;
      }
      gate = board.gateState;
      results = attemptAll(made);
      refusals = [board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace')];
    };
    run(board);
    expect(gate).toBe('reset-required');
    expect(results).toEqual(
      expectedResults({
        history: REBUILDING,
        rebuild: REBUILDING,
        runBatch: RESET_REQUIRED('runBatch'),
        device: RESET_REQUIRED,
        uart: RESET_REQUIRED('Uart.receive'),
        link: RESET_REQUIRED,
      }),
    );
    expect(refusals).toEqual(['reset-required', 'reset-required']);
    // 立て直しは、最後まで終わっている。
    expect(provider.service.names()).toEqual(['reset', 'reset']);
    expect(board.gateState).toBe('open');
    expect(board.history.length).toBe(0);
    expect(board.totalSteps).toBe(0);
    expect(board.uart.peekReceived()).toEqual([]);
    provider.service.during = undefined;
    expect(() => board.advance()).not.toThrow();
  });

  it.each([
    ['Board.reset', (board: Board): void => board.reset()],
    ['Board.loadProgram', (board: Board): void => loadZ80(board, new Z80Program().halt())],
  ] as const)(
    '約束に無い時点の replaced()（%s の中の、サービスの reset() から）: 何も変えない。立て直しは、最後まで終わる',
    (_label, rebuild) => {
      // S4a-18 の 2・S4a-19 の 6。知らせの前後で、ボードも、HostFS のデバイス（HANDLE と、送りかけの入力）も、同じ
      // （立て直しの間は、門が開いていない）。立て直しが終わった後の値だけを見ると、途中の余計な初期化を、
      // 見分けられない（デバイスは、サービスの `reset()` の後で、自分で初期化するので）。
      const made = machine();
      const { board, provider } = made;
      // カウンタを、5 つとも 0 でない値にしておく（途中で 0 へ戻す誤りを、見分けるため。S4a-20 の 3・S4a-21 の 5）。
      countEverything(made);
      board.io.write(0x43, 9);
      board.io.write(0x42, 1);
      const seen: unknown[] = [];
      provider.service.during = (name) => {
        if (name === 'reset') {
          const before = { board: boardState(board), device: board.hostFs?.getState() };
          provider.link?.replaced();
          provider.link?.replaced();
          seen.push(before, { board: boardState(board), device: board.hostFs?.getState() });
        }
      };
      expect(() => rebuild(board)).not.toThrow();
      provider.service.during = undefined;
      expect(seen).toHaveLength(2);
      expect(seen[0]).toMatchObject({
        board: { gate: 'reset-required' },
        device: { handle: 9, inputCount: 1, transferInProgress: true },
      });
      expect(seen[1]).toEqual(seen[0]);
      // 立て直しは、最後まで終わっている（デバイスは、ここで初期化されている）。
      expect(board.gateState).toBe('open');
      expect(board.history.length).toBe(0);
      expect(board.hostFs?.getState()).toMatchObject({
        handle: 0,
        inputCount: 0,
        transferInProgress: false,
        // 記録の数は、消えない（立て直しの Reset が、送りかけの入力を捨てた分だけ増える）。
        counters: { commands: 2, protocolViolations: 1, internalErrors: 1, overreads: 1, discardedTransfers: 2 },
      });
    },
  );
});

describe('どの呼び出しの中でもないときの replaced()（約束に無い呼び方）', () => {
  it('最新の位置: 全体の置き換えの後と同じ（デバイスの初期化、履歴を捨てる、門を「Reset が要る」にする）', () => {
    const made = machine();
    const { board, provider } = made;
    board.io.write(0x43, 9);
    board.io.write(0x42, 1);
    expect(() => provider.link?.replaced()).not.toThrow();
    expect(registers(board.io)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
    expect(board.hostFs?.transferInProgress).toBe(false);
    expect(board.history.length).toBe(0);
    expect(board.gateState).toBe('reset-required');
    // サービスは、呼ばれていない。
    expect(provider.service.names()).toEqual(['reset']);
    // もう 1 度呼んでも、同じ（例外にならない）。
    expect(() => provider.link?.replaced()).not.toThrow();
    expect(board.gateState).toBe('reset-required');
    board.reset();
    expect(board.gateState).toBe('open');
  });

  it('過去の位置: 何も変えない（HostFS のデバイスも、履歴も、門も。S4a-18 の 2）', () => {
    // 全体の置き換えは、門が開いているときしか、検査を通らない。過去の位置の知らせは、約束に無い呼び方。
    const made = machine();
    const { board, provider } = made;
    board.io.write(0x43, 9);
    board.io.write(0x42, 1);
    board.history.seek(2);
    expect(board.gateState).toBe('past');
    const before = { board: boardState(board), device: board.hostFs?.getState() };
    expect(() => provider.link?.replaced()).not.toThrow();
    expect(() => provider.link?.replaced()).not.toThrow();
    expect({ board: boardState(board), device: board.hostFs?.getState() }).toEqual(before);
    expect(registers(board.io)).toMatchObject({ handle: 9 });
    expect(board.hostFs?.transferInProgress).toBe(true);
    expect(board.history.length).toBe(STEPS_BEFORE_COMMAND);
    expect(board.gateState).toBe('past');
    expect(provider.service.names()).toEqual(['reset']);
    // 最新の位置へ戻れば、続きを実行できる（CLOSE のコマンドが、デバイスに届く。入力のバッファにバイトが
    // 残っているので、PROTOCOL。HANDLE は、9 のまま）。
    board.history.seek(board.history.length);
    expect(board.gateState).toBe('open');
    expect(() => board.step()).not.toThrow();
    expect(registers(board.io)).toMatchObject({ status: 1, handle: 9 });
    expect(board.hostFs?.getState().counters).toMatchObject({ commands: 1, protocolViolations: 1, internalErrors: 0 });
  });

  it('Reset が要る状態: 何も変えない（デバイスのレジスタとバッファも、そのまま。立て直しで、初期化される）', () => {
    const made = machine();
    const { board, provider } = made;
    board.io.write(0x43, 9);
    board.io.write(0x42, 1);
    // 記録の再生に失敗させて、「Reset が要る」にする（履歴は、捨てられている）。
    plantFailingUndo(board);
    expect(() => board.history.seek(0)).toThrow('undo failed');
    expect(board.gateState).toBe('reset-required');
    const before = { board: boardState(board), device: board.hostFs?.getState() };
    expect(before.device).toMatchObject({ handle: 9, inputCount: 1, transferInProgress: true });
    expect(() => provider.link?.replaced()).not.toThrow();
    expect({ board: boardState(board), device: board.hostFs?.getState() }).toEqual(before);
    board.reset();
    expect(board.gateState).toBe('open');
    expect(board.hostFs?.getState()).toMatchObject({ handle: 0, inputCount: 0, transferInProgress: false });
  });

  it('検査を通らずに呼ばれる assertHostChange は、何も変えない（答えるだけ）', () => {
    const made = machine();
    const { board, provider } = made;
    const before = boardState(board);
    expect(() => provider.link?.assertHostChange('upload')).not.toThrow();
    expect(() => provider.link?.assertHostChange('replace')).not.toThrow();
    expect(boardState(board)).toEqual(before);
    expect(() => provider.link?.assertHostChange('other' as 'upload')).toThrow(RangeError);
    board.setCpuRunning(true);
    expect(() => provider.link?.assertHostChange('replace')).toThrow(HostFsChangeError);
  });
});

describe('handles()（状態を変えない読み出し）', () => {
  it('getState() は、門が閉じていても handles() を呼ぶ。ほかの操作は、呼ばれない', () => {
    const made = machine();
    const { board, provider } = made;
    provider.service.handleTable = [{ handle: 0, kind: 'file', path: '/a', mode: 1, position: 0 }];
    board.history.seek(0);
    const calls = provider.service.calls.length;
    expect(board.hostFs?.getState().handles).toEqual(provider.service.handleTable);
    expect(provider.service.calls.length).toBe(calls);
    expect(provider.service.handleCalls).toBe(1);
  });

  it.each([
    ['最新の位置', false],
    ['過去の位置', true],
  ] as const)('%s: handles() の中からは、履歴を動かす入口・立て直し・HostFS のデバイス・ホスト側の変更を、断る', (_label, past) => {
    // S4a-17 の 4。観測（getState）がサービスを呼ぶ間も、コマンドの途中と同じに扱う。
    const made = machine();
    const { board, provider } = made;
    if (past) {
      board.history.seek(2);
    }
    let results: Map<string, string | undefined> | undefined;
    let refusals: (HostFsChangeRefusal | undefined)[] = [];
    let inside: unknown;
    provider.service.duringHandles = () => {
      provider.service.duringHandles = undefined;
      const before = boardState(board);
      results = attemptAll(made);
      refusals = [board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace')];
      inside = [before, boardState(board)];
    };
    const state = board.hostFs?.getState();
    // 過去の位置では、門（past）が先に断るもの（立て直し・デバイス・UART・ホスト側の変更）と、途中の印が断るもの
    // （履歴を動かす入口。記録の再生は、過去の位置でも通る操作なので、印が要る）がある。
    expect(results).toEqual(
      expectedResults({
        history: HOST_FS_COMMAND_IN_PROGRESS,
        rebuild: past ? PAST_POSITION : HOST_FS_COMMAND_IN_PROGRESS,
        runBatch: HOST_FS_COMMAND_IN_PROGRESS('History.advance'),
        device: past ? PAST_POSITION : COMMAND_IN_PROGRESS,
        uart: past ? PAST_POSITION('Uart.receive') : undefined,
        link: past ? PAST_POSITION : CHANGE_DURING_STEP,
      }),
    );
    expect(refusals).toEqual(past ? ['past', 'past'] : ['step-in-progress', 'step-in-progress']);
    const [before, after] = inside as [unknown, unknown];
    expect(after).toEqual(before);
    expect(provider.service.names()).toEqual(['reset']);
    expect(state).toMatchObject({ status: 0, handle: 3, counters: { commands: 0, internalErrors: 0 } });
    // 位置も、門も、そのまま。印は、下りている（この後は、動かせる）。
    expect(board.history.position).toBe(past ? 2 : STEPS_BEFORE_COMMAND);
    expect(board.gateState).toBe(past ? 'past' : 'open');
    expect(board.history.stepBack()).toBe(true);
    board.history.seek(board.history.length);
    expect(() => board.reset()).not.toThrow();
  });

  it('handles() が例外を投げたら、getState() が、そのまま伝える。印は、下りる', () => {
    const made = machine();
    const { board, provider } = made;
    provider.service.duringHandles = () => {
      throw new Error('handles failed');
    };
    expect(() => board.hostFs?.getState()).toThrow('handles failed');
    provider.service.duringHandles = undefined;
    expect(board.history.stepBack()).toBe(true);
    board.history.seek(board.history.length);
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(() => board.step()).not.toThrow();
    expect(board.hostFs?.getState().counters).toMatchObject({ commands: 1, internalErrors: 0 });
  });

  it('handles() が例外を投げた後の、置き換えの知らせは、デバイスを初期化する（読み出しの途中の印は、残っていない）', () => {
    // S4a-19 の 5。例外と、知らせの間に、`getState()` を挟まない（残った印を、次の読み出しが下ろしてしまう）。
    const made = machine();
    const { board, provider } = made;
    board.io.write(0x43, 9);
    board.io.write(0x42, 1);
    provider.service.duringHandles = () => {
      throw new Error('handles failed');
    };
    expect(() => board.hostFs?.getState()).toThrow('handles failed');
    provider.service.duringHandles = undefined;
    expect(registers(board.io)).toMatchObject({ handle: 9 });
    expect(board.hostFs?.transferInProgress).toBe(true);
    expect(() => provider.link?.replaced()).not.toThrow();
    expect(registers(board.io)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
    expect(board.hostFs?.transferInProgress).toBe(false);
    expect(board.history.length).toBe(0);
    expect(board.gateState).toBe('reset-required');
  });

  it.each([
    ['最新の位置', false],
    ['過去の位置', true],
  ] as const)(
    '%s: handles() の中の replaced()（約束に無い呼び方）は、何も変えない（送りかけの入力も、読みかけの出力も、その中身も）',
    (_label, past) => {
      // S4a-18 の 2。状態の読み出しは、HostFS のデバイスを変えない（履歴と門も、そのまま）。
      for (const transfer of ['input', 'output'] as const) {
        const made = machine();
        const { board, provider } = made;
        // カウンタを、5 つとも 0 でない値にしておく（観察の間に、0 へ戻す誤りを、見分けるため。S4a-20 の 3・
        // S4a-21 の 5）。
        countEverything(made);
        if (transfer === 'input') {
          board.io.write(0x42, 1);
          board.io.write(0x42, 2);
        } else {
          // READ で、出力のバッファに 4 バイト（見分けられる値）。1 バイトだけ読む。
          provider.service.answers.read = { ok: true, value: Uint8Array.of(0x11, 0x22, 0x33, 0x44) };
          board.io.write(0x44, 4);
          board.io.write(0x40, CMD.READ);
          expect(board.io.read(0x42)).toBe(0x11);
        }
        if (past) {
          board.history.seek(2);
        }
        const before = boardState(board);
        const state = board.hostFs?.getState();
        expect(state, transfer).toMatchObject(
          transfer === 'input'
            ? { handle: 3, inputCount: 2, transferInProgress: true }
            : { handle: 3, outputLength: 4, outputPosition: 1, transferInProgress: true },
        );
        let calls = 0;
        provider.service.duringHandles = () => {
          calls++;
          provider.link?.replaced();
          provider.link?.replaced();
        };
        expect(board.hostFs?.getState(), transfer).toEqual(state);
        expect(calls).toBe(1);
        provider.service.duringHandles = undefined;
        // 読み出しが返した値だけでなく、本物のレジスタとバッファも、そのまま。
        expect(board.hostFs?.getState(), transfer).toEqual(state);
        expect(registers(board.io), transfer).toMatchObject({ handle: 3 });
        expect(board.hostFs?.transferInProgress, transfer).toBe(true);
        expect(boardState(board), transfer).toEqual(before);
        expect(board.gateState).toBe(past ? 'past' : 'open');
        expect(board.history.length).toBe(STEPS_BEFORE_COMMAND);
        // 印は、下りている。
        board.history.seek(board.history.length);
        expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
        // バッファの中身も、そのまま（数と位置だけでなく。S4a-19 の 7）。最新の位置で、転送の続きを、終わらせる。
        if (transfer === 'input') {
          board.io.write(0x44, 2);
          board.io.write(0x40, CMD.WRITE);
          expect(registers(board.io), transfer).toMatchObject({ status: 0, length: 2 });
          const calls = provider.service.calls;
          expect(calls[calls.length - 1], transfer).toEqual({ name: 'write', args: [3, Uint8Array.of(1, 2)] });
        } else {
          expect([board.io.read(0x42), board.io.read(0x42), board.io.read(0x42)], transfer).toEqual([0x22, 0x33, 0x44]);
          expect(board.hostFs?.getState().counters.overreads, transfer).toBe(1);
          expect(board.hostFs?.transferInProgress, transfer).toBe(false);
        }
      }
    },
  );
});

describe('サービスの reset を取り出す読み出しの中（S4a-20 の 4・5）', () => {
  /** `reset` を取り出す読み出しのたびに `onReset` を呼ぶ、試験用のサービス。 */
  function watchedReset(onReset: () => void): FakeService {
    const fake = createFakeService();
    return new Proxy(fake, {
      get(target, key, receiver): unknown {
        if (key === 'reset') {
          onReset();
        }
        return Reflect.get(target, key, receiver);
      },
    });
  }

  it.each([
    ['board.io.write(0x40, RESET)', (board: Board) => board.io.write(0x40, CMD.RESET)],
    ['device.reset()', (board: Board) => board.hostFs?.reset()],
  ] as const)('%s: 取り出しの間も、履歴を動かす入口・立て直し・HostFS のデバイス・ホスト側の変更は、断る', (_label, run) => {
    let onReset: (() => void) | undefined;
    const made = machine(watchedReset(() => onReset?.()));
    const { board, provider } = made;
    let results: Map<string, string | undefined> | undefined;
    let refusals: (HostFsChangeRefusal | undefined)[] = [];
    let inside: unknown;
    onReset = () => {
      onReset = undefined;
      const before = boardState(board);
      results = attemptAll(made);
      refusals = [board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace')];
      inside = [before, boardState(board)];
    };
    run(board);
    expect(results).toEqual(
      expectedResults({
        history: HOST_FS_COMMAND_IN_PROGRESS,
        rebuild: HOST_FS_COMMAND_IN_PROGRESS,
        device: COMMAND_IN_PROGRESS,
        uart: undefined,
        link: CHANGE_DURING_STEP,
      }),
    );
    expect(refusals).toEqual(['step-in-progress', 'step-in-progress']);
    const [before, after] = inside as [unknown, unknown];
    expect(after).toEqual(before);
    expect(provider.service.names()).toEqual(['reset', 'reset']);
    // 印は、下りている。
    expect(board.history.stepBack()).toBe(true);
    board.history.seek(board.history.length);
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
  });

  it.each([
    ['board.reset()', (board: Board) => board.reset()],
    ['board.loadProgram()', (board: Board) => loadZ80(board, new Z80Program().halt())],
  ] as const)('%s の、取り出しの中（立て直しの間）: 履歴を動かす入口と立て直しは、立て直しの印で断り、ほかは、門が断る', (_label, run) => {
    // S4a-21 の 4。デバイスの印（コマンドの途中）は、ボードでは、門が先に断るので見えない（デバイスの単体の
    // テストが、内部の道でも、取り出しの間に印が立つことを確かめる）。
    let onReset: (() => void) | undefined;
    const made = machine(watchedReset(() => onReset?.()));
    const { board, provider } = made;
    let results: Map<string, string | undefined> | undefined;
    let refusals: (HostFsChangeRefusal | undefined)[] = [];
    let gate: string | undefined;
    onReset = () => {
      onReset = undefined;
      gate = board.gateState;
      results = attemptAll(made);
      refusals = [board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace')];
    };
    run(board);
    expect(gate).toBe('reset-required');
    expect(results).toEqual(
      expectedResults({
        history: REBUILDING,
        rebuild: REBUILDING,
        runBatch: RESET_REQUIRED('runBatch'),
        device: RESET_REQUIRED,
        uart: RESET_REQUIRED('Uart.receive'),
        link: RESET_REQUIRED,
      }),
    );
    expect(refusals).toEqual(['reset-required', 'reset-required']);
    // 立て直しは、最後まで終わっている。
    expect(provider.service.names()).toEqual(['reset', 'reset']);
    expect(board.gateState).toBe('open');
    expect(() => board.advance()).not.toThrow();
  });

  it('ボードの Reset: 取り出しが例外を投げたら（初期化の知らせは無い）、その例外を伝え、「Reset が要る」のまま。次の Reset で立て直せる', () => {
    const failure = new Error('getter failed');
    let armed = false;
    const made = machine(
      watchedReset(() => {
        if (armed) {
          throw failure;
        }
      }),
    );
    const { board, provider } = made;
    board.io.write(0x43, 9);
    board.io.write(0x42, 1);
    armed = true;
    let thrown: unknown;
    try {
      board.reset();
    } catch (error) {
      thrown = error;
    }
    armed = false;
    expect(thrown).toBe(failure);
    expect(board.gateState).toBe('reset-required');
    expect(provider.service.names()).toEqual(['reset']);
    // デバイスは、初期化してある（コマンドではないので、INTERNAL には数えない）。
    expect(board.hostFs?.getState()).toMatchObject({
      status: 0,
      error: 0,
      handle: 0,
      inputCount: 0,
      counters: { commands: 0, internalErrors: 0, discardedTransfers: 1 },
    });
    expect(() => board.reset()).not.toThrow();
    expect(board.gateState).toBe('open');
    expect(provider.service.names()).toEqual(['reset', 'reset']);
  });
});

describe('RESET のコマンドの途中の replaced()（約束に無い呼び方。S4a-17 の 3）', () => {
  it.each([
    ['例外なし', false],
    ['サービスの reset() が、例外も投げる', true],
  ] as const)('ポートからの RESET（%s）: デバイスは初期化したまま、INTERNAL で終える（数えるのは 1 回）。履歴と門は、そのまま', (_label, throwing) => {
    const made = machine();
    const { board, provider } = made;
    provider.service.during = (name) => {
      if (name === 'reset') {
        provider.link?.replaced();
        if (throwing) {
          throw new Error('reset failed');
        }
      }
    };
    expect(() => board.io.write(0x40, CMD.RESET)).not.toThrow();
    expect(registers(board.io)).toEqual(INTERNAL_REGISTERS);
    expect(board.hostFs?.getState().counters).toMatchObject({ commands: 1, internalErrors: 1 });
    expect(board.history.length).toBe(STEPS_BEFORE_COMMAND);
    expect(board.gateState).toBe('open');
    // 印は、下りている。
    provider.service.during = undefined;
    expect(board.history.stepBack()).toBe(true);
    board.history.seek(board.history.length);
  });

  it('CPU の OUT からの RESET: 実行のループへは出ない。INTERNAL を数え、実行は続く', () => {
    const provider = createFakeProvider();
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    loadZ80(board, new Z80Program().handle(3).command(CMD.RESET).halt());
    provider.service.during = (name) => {
      if (name === 'reset') {
        provider.link?.replaced();
      }
    };
    expect(runBatch(board, { maxSteps: 10 })).toMatchObject({ steps: 5, stopReason: 'halted' });
    expect(registers(board.io)).toEqual(INTERNAL_REGISTERS);
    expect(board.hostFs?.getState().counters).toMatchObject({ commands: 1, internalErrors: 1 });
    expect(board.history.length).toBe(5);
    expect(board.gateState).toBe('open');
  });
});

describe('記録を切っているボード（履歴に、記録が無い）でも、途中の印は、同じに働く', () => {
  it('命令の実行中のコマンドの中から: 履歴を動かす入口・立て直し・HostFS のデバイス・ホスト側の変更は、断る', () => {
    const made = machine();
    const { board, provider } = made;
    board.history.setRecording(false);
    expect(board.history.length).toBe(0);
    let results: Map<string, string | undefined> | undefined;
    let refusals: (HostFsChangeRefusal | undefined)[] = [];
    provider.service.during = (name) => {
      if (name === 'close') {
        results = attemptAll(made);
        refusals = [board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace')];
      }
    };
    board.step();
    expect(results).toEqual(
      expectedResults({
        history: STEP_IN_PROGRESS,
        rebuild: STEP_IN_PROGRESS,
        device: COMMAND_IN_PROGRESS,
        uart: undefined,
        link: CHANGE_DURING_STEP,
      }),
    );
    expect(refusals).toEqual(['step-in-progress', 'step-in-progress']);
    expect(provider.service.names()).toEqual(['reset', 'close']);
    expect(registers(board.io)).toMatchObject({ status: 0, error: 0, handle: 3 });
    expect(board.history.recording).toBe(false);
    expect(board.history.length).toBe(0);
    expect(board.totalSteps).toBe(STEPS_BEFORE_COMMAND + 1);
    provider.service.during = undefined;
    expect(runBatch(board, { maxSteps: 10 }).stopReason).toBe('halted');
  });

  it('本物のコマンドが、記録なしで動く（ポートからも、CPU からも）', () => {
    const provider = createFakeProvider();
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    board.history.setRecording(false);
    loadZ80(board, new Z80Program().handle(3).command(CMD.CLOSE).command(CMD.GET_VERSION).halt());
    expect(runBatch(board, { maxSteps: 20 })).toMatchObject({ steps: 7, stopReason: 'halted' });
    expect(provider.service.names()).toEqual(['reset', 'close']);
    expect(registers(board.io)).toMatchObject({ status: 0, error: 0, handle: 3, argument: 1 });
    board.io.write(0x40, CMD.CLOSE);
    expect(board.hostFs?.getState().counters).toMatchObject({ commands: 3, internalErrors: 0 });
    expect(board.history.length).toBe(0);
    expect(board.gateState).toBe('open');
  });
});

describe('CPU の申告（setCpuRunning）は、どの呼び出しの中からでも、通る（S4a-8 (h)）', () => {
  it('HostFS のコマンドの中・立て直しの間・handles() の中', () => {
    // 申告は、ホスト側の変更だけを止める印で、ボードの状態ではない。サービスが下ろすこともできる
    // （申告を正しく保つのは、ホストの務め。core が知っている連続実行の間は、申告に頼らない）。
    const made = machine();
    const { board, provider } = made;
    const seen: boolean[] = [];
    provider.service.during = (name) => {
      if (name === 'close') {
        board.setCpuRunning(true);
        seen.push(board.cpuRunning);
      }
      if (name === 'reset') {
        board.setCpuRunning(false);
        seen.push(board.cpuRunning);
      }
    };
    board.step();
    expect(board.cpuRunning).toBe(true);
    expect(board.hostFsChangeRefusal('upload')).toBe('cpu-running');
    board.reset();
    expect(board.cpuRunning).toBe(false);
    provider.service.duringHandles = () => {
      board.setCpuRunning(true);
      seen.push(board.cpuRunning);
    };
    board.hostFs?.getState();
    expect(seen).toEqual([true, false, true]);
    expect(board.cpuRunning).toBe(true);
  });
});

describe('サービスの操作を取り出す読み出しの中の replaced()（約束に無い呼び方。S4a-18 の 1）', () => {
  // `src/hostfs/` のサービスを包み、操作を取り出す読み出し（アクセサー）の中から、置き換えを知らせる。
  // デバイスは初期化される（HANDLE = 0）が、その値で、操作を呼んではならない。

  it.each([1, 2])(
    'CLOSE（知らせ %i 回）: 言われていないハンドル（初期化の後の 0 番）を、閉じない。操作を呼ばず、INTERNAL を 1 回数える',
    (notifications) => {
      const fs = createHostFs();
      let armed = false;
      const board = new Board({
        mode: 'lrexos',
        hostFs: {
          connect(link) {
            const service = fs.connect(link);
            return {
              ...service,
              get close() {
                if (armed) {
                  for (let count = 0; count < notifications; count++) {
                    link.replaced();
                  }
                }
                return service.close;
              },
            };
          },
        },
      });
      const io = board.io;
      for (const name of ['/a', '/b']) {
        expect(fs.writeFile(name, utf8('x')).ok).toBe(true);
      }
      expect(open(io, '/a', R).handle).toBe(0);
      expect(open(io, '/b', R).handle).toBe(1);
      armed = true;
      expect(close(io, 1)).toEqual(INTERNAL_REGISTERS);
      armed = false;
      // どちらのハンドルも、開いたまま。
      expect(fs.handles().map((each) => [each.handle, each.path])).toEqual([
        [0, '/a'],
        [1, '/b'],
      ]);
      expect(board.hostFs?.getState().counters).toMatchObject({ commands: 3, internalErrors: 1 });
      expect(board.gateState).toBe('open');
      // 次の CLOSE は、言われたハンドルを閉じる。
      expect(close(io, 1).status).toBe(0);
      expect(fs.handles().map((each) => each.handle)).toEqual([0]);
    },
  );

  it.each([1, 2])(
    'WRITE（知らせ %i 回）: 初期化の後の値（HANDLE = 0、長さ 0 のデータ）を、サービスへ渡さない。ファイルは、変わらない',
    (notifications) => {
      const fs = createHostFs();
      let armed = false;
      const seen: unknown[][] = [];
      const board = new Board({
        mode: 'lrexos',
        hostFs: {
          connect(link) {
            const service = fs.connect(link);
            return {
              ...service,
              get write() {
                if (armed) {
                  for (let count = 0; count < notifications; count++) {
                    link.replaced();
                  }
                }
                return (handle: number, data: Uint8Array) => {
                  seen.push([handle, data.length]);
                  return service.write(handle, data);
                };
              },
            };
          },
        },
      });
      const io = board.io;
      for (const name of ['/a', '/b']) {
        expect(fs.writeFile(name, utf8('old')).ok).toBe(true);
      }
      expect(open(io, '/a', MODE.WRITE).handle).toBe(0);
      expect(open(io, '/b', MODE.WRITE).handle).toBe(1);
      armed = true;
      expect(write(io, 1, [0x41, 0x42])).toEqual(INTERNAL_REGISTERS);
      armed = false;
      expect(seen).toEqual([]);
      for (const name of ['/a', '/b']) {
        const content = fs.readFile(name);
        expect(content.ok && [...content.value]).toEqual([...utf8('old')]);
      }
      expect(board.hostFs?.getState().counters).toMatchObject({ commands: 3, internalErrors: 1 });
      // 次の WRITE は、言われたハンドルへ、送った長さで届く。
      expect(write(io, 1, [0x41, 0x42])).toMatchObject({ status: 0, length: 2 });
      expect(seen).toEqual([[1, 2]]);
    },
  );
});
