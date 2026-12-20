// lrexos モードのボード: ホスト側の変更の検査と、Reset（docs/architecture.md S4a-8 (e)・(f)・(h)）。
// 要件: Stage 4a の AD-10（アップロード・Import は、最新の位置で、CPU が止まっているときだけ）。
//
// 観点は、LrexOS のリポジトリの docs/hostfs-protocol.md の 8 章と、11 章の「リセットと転送の途中」。
import { describe, expect, it, vi } from 'vitest';
import { Board, HostFsChangeError, PastPositionError, ResetRequiredError, WatchSet, runBatch } from '../../src/core';
import type {
  HostFsBoardLink,
  HostFsChangeRefusal,
  HostFsHostChangeKind,
  HostFsProvider,
  RunLimits,
  RunSummary,
} from '../../src/core';
import { createHostFs } from '../../src/hostfs';
import { R, WC, pattern, snapshot, textOf, utf8 } from '../helpers/host-fs';
import {
  CMD,
  INITIAL_IMAGE,
  Z80Program,
  close,
  command,
  createFakeProvider,
  initialFs,
  loadZ80,
  lrexosMachine,
  open,
  plantFailingUndo,
  read,
  registers,
  sendData,
  setArgument,
  setHandle,
  setLength,
  write,
} from '../helpers/host-fs-device';
import type { LrexosMachine } from '../helpers/host-fs-device';

/** 関数（`Proxy` で包む対象）。 */
type Fn = (...args: unknown[]) => unknown;

const PATH = utf8('/f.txt');
const PATH_AT = 0x4000;
const SOURCE_AT = 0x4100;
const TARGET_AT = 0x5000;

const INITIAL_DEVICE = {
  status: 0,
  error: 0,
  handle: 0,
  length: 0,
  argument: 0,
  inputCount: 0,
  inputOverflow: false,
  outputLength: 0,
  outputPosition: 0,
  transferInProgress: false,
};

/** 別の中身の FS イメージ（/dev と、/etc/motd）。 */
const OTHER_IMAGE =
  '{"format":"lrexos-fs","version":1,"entries":[' +
  '{"path":"/dev","type":"dir"},{"path":"/etc","type":"dir"},{"path":"/etc/motd","type":"file","content":"aGk="}]}';

/** HALT だけのプログラム（OS の代わり）。 */
function haltProgram(): Z80Program {
  return new Z80Program().halt();
}

/** 何命令か実行して、履歴に記録があるボード（HALT で止まっている）。 */
function ranMachine(): LrexosMachine {
  const made = lrexosMachine();
  loadZ80(made.board, new Z80Program().out(0x10, 0x55).out(0x10, 0xAA).halt());
  expect(runBatch(made.board, { maxSteps: 100 }).stopReason).toBe('halted');
  expect(made.board.history.length).toBe(5);
  return made;
}

/** 「途中まで進める」ループの、命令の数の上限（どのプログラムも、これより、ずっと短い）。 */
const STEP_LIMIT = 1000;

/** OTIR の途中（入力のバッファに `count` バイトある）まで進めたボード。 */
function midOtir(count: number): LrexosMachine {
  const made = lrexosMachine();
  loadZ80(made.board, new Z80Program().otir(SOURCE_AT, 10).halt(), [{ address: SOURCE_AT, bytes: pattern(10, 1) }]);
  // 回数に上限を置く（デバイスが壊れていても、止まらずに、下の確認で失敗にする）。
  for (let step = 0; step < STEP_LIMIT && made.device.getState().inputCount < count; step++) {
    made.board.step();
  }
  expect(made.device.getState()).toMatchObject({ inputCount: count, transferInProgress: true });
  expect(made.board.cpu.halted).toBe(false);
  return made;
}

/** INIR の途中（出力のバッファの 16 バイトのうち、`count` バイトを読んだ）まで進めたボード。 */
function midInir(count: number): LrexosMachine {
  const made = lrexosMachine();
  expect(made.fs.writeFile('/f.txt', pattern(16, 2)).ok).toBe(true);
  const program = new Z80Program()
    .length(PATH.length)
    .otir(PATH_AT, PATH.length)
    .argument(R)
    .command(CMD.OPEN)
    .length(16)
    .command(CMD.READ)
    .inir(TARGET_AT, 16)
    .command(CMD.CLOSE)
    .halt();
  loadZ80(made.board, program, [{ address: PATH_AT, bytes: PATH }]);
  for (let step = 0; step < STEP_LIMIT && made.device.getState().outputPosition < count; step++) {
    made.board.step();
  }
  expect(made.device.getState()).toMatchObject({ outputLength: 16, outputPosition: count, transferInProgress: true });
  return made;
}

/** 例外を捕まえて返す。 */
function thrownBy(call: () => unknown): unknown {
  try {
    call();
  } catch (error) {
    return error;
  }
  return undefined;
}

function hostState(made: LrexosMachine) {
  return {
    fs: snapshot(made.fs),
    device: made.device.getState(),
    gate: made.board.gateState,
    length: made.board.history.length,
    position: made.board.history.position,
    steps: made.board.totalSteps,
  };
}

describe('ホスト側の変更の検査（S4a-8 (h) の表）', () => {
  it('最新の位置で、CPU が止まっていて、転送の途中でなければ、アップロードも Import も通る', () => {
    const made = ranMachine();
    const { board, fs } = made;
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
    expect(fs.writeFile('/a.txt', utf8('hello'))).toEqual({ ok: true, value: undefined });
    expect(fs.importImage(utf8(OTHER_IMAGE))).toEqual({ ok: true });
  });

  it('ボードの申告: 作った直後は、止まっている。setCpuRunning で切り替える。真偽の値でなければ TypeError', () => {
    const { board } = lrexosMachine();
    expect(board.cpuRunning).toBe(false);
    board.setCpuRunning(true);
    expect(board.cpuRunning).toBe(true);
    board.setCpuRunning(true);
    expect(board.cpuRunning).toBe(true);
    board.setCpuRunning(false);
    expect(board.cpuRunning).toBe(false);
    for (const value of [undefined, null, 0, 1, 'true', {}]) {
      expect(() => board.setCpuRunning(value as unknown as boolean)).toThrow(TypeError);
    }
    expect(board.cpuRunning).toBe(false);
  });

  it('4: CPU を実行中と申告している間は、アップロードも Import も断る（cpu-running）。何も変わらない', () => {
    const made = ranMachine();
    const { board, fs } = made;
    board.setCpuRunning(true);
    const before = hostState(made);
    for (const [kind, call] of [
      ['upload', () => fs.writeFile('/a.txt', utf8('x'))],
      ['replace', () => fs.importImage(utf8(OTHER_IMAGE))],
    ] as const) {
      const error = thrownBy(call);
      expect(error).toBeInstanceOf(HostFsChangeError);
      expect((error as HostFsChangeError).reason).toBe('cpu-running');
      expect((error as HostFsChangeError).name).toBe('HostFsChangeError');
      expect((error as HostFsChangeError).message).toBe(
        `HostFs.${kind} is not allowed while the CPU is running`,
      );
      expect(board.hostFsChangeRefusal(kind)).toBe('cpu-running');
      expect(hostState(made)).toEqual(before);
    }
    // 申告の間も、実行はできる（申告は、ホスト側の変更だけを止める）。
    expect(() => board.io.write(0x40, CMD.GET_VERSION)).not.toThrow();
    // 止めたと申告すれば、通る。
    board.setCpuRunning(false);
    expect(fs.writeFile('/a.txt', utf8('x'))).toEqual({ ok: true, value: undefined });
  });

  it('申告は、Reset でも loadProgram でも、変わらない（下ろすのは、ホスト）', () => {
    const { board, fs } = ranMachine();
    board.setCpuRunning(true);
    board.reset();
    expect(board.cpuRunning).toBe(true);
    loadZ80(board, haltProgram());
    expect(board.cpuRunning).toBe(true);
    expect(() => fs.writeFile('/a', utf8('x'))).toThrow(HostFsChangeError);
  });

  it('5: 転送の途中（OTIR の途中）のアップロードは、断る（transfer-in-progress）。Import は、通る', () => {
    const made = midOtir(4);
    const { board, fs } = made;
    const before = hostState(made);
    const error = thrownBy(() => fs.writeFile('/a.txt', utf8('x')));
    expect(error).toBeInstanceOf(HostFsChangeError);
    expect((error as HostFsChangeError).reason).toBe('transfer-in-progress');
    expect((error as HostFsChangeError).message).toBe('HostFs.upload is not allowed while a HostFS transfer is in progress');
    expect(board.hostFsChangeRefusal('upload')).toBe('transfer-in-progress');
    expect(hostState(made)).toEqual(before);
    // 全体の置き換えは、転送の途中でも通る（転送の状態は、すべて捨てる）。
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
    expect(fs.importImage(utf8(OTHER_IMAGE))).toEqual({ ok: true });
    expect(made.device.getState()).toMatchObject(INITIAL_DEVICE);
  });

  it('5: 転送の途中（INIR の途中）のアップロードは、断る。読み終えれば、通る', () => {
    const made = midInir(5);
    const { board, fs } = made;
    const before = hostState(made);
    expect(() => fs.writeFile('/a.txt', utf8('x'))).toThrow(HostFsChangeError);
    expect(board.hostFsChangeRefusal('upload')).toBe('transfer-in-progress');
    expect(hostState(made)).toEqual(before);
    // 残りを読み終える（INIR の終わり）と、転送の途中でなくなる。
    for (let step = 0; step < STEP_LIMIT && made.device.getState().outputPosition < 16; step++) {
      board.step();
    }
    expect(made.device.getState().outputPosition).toBe(16);
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(fs.writeFile('/a.txt', utf8('x'))).toEqual({ ok: true, value: undefined });
  });

  it('入力のバッファに 1 バイトでもあれば、転送の途中（あふれていても）', () => {
    const { board, fs } = lrexosMachine();
    board.io.write(0x42, 0x61);
    expect(board.hostFsChangeRefusal('upload')).toBe('transfer-in-progress');
    sendData(board.io, new Uint8Array(300));
    expect(board.hostFsChangeRefusal('upload')).toBe('transfer-in-progress');
    // レジスタに値があるだけでは、転送の途中ではない。
    command(board.io, CMD.RESET);
    setHandle(board.io, 3);
    setLength(board.io, 9);
    setArgument(board.io, 1);
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(fs.writeFile('/a', utf8('x')).ok).toBe(true);
  });

  it('確かめる順: 門 → CPU の申告 → 転送の途中', () => {
    // 過去の位置 ＋ 申告 ＋ 転送の途中 → 過去の位置。
    const made = midOtir(3);
    const { board, fs } = made;
    board.setCpuRunning(true);
    board.history.seek(0);
    expect(board.hostFsChangeRefusal('upload')).toBe('past');
    expect(() => fs.writeFile('/a', utf8('x'))).toThrow(PastPositionError);
    expect(() => fs.importImage(utf8(OTHER_IMAGE))).toThrow(PastPositionError);
    // 最新の位置 ＋ 申告 ＋ 転送の途中 → 申告。
    board.history.seek(board.history.length);
    expect(board.hostFsChangeRefusal('upload')).toBe('cpu-running');
    expect((thrownBy(() => fs.writeFile('/a', utf8('x'))) as HostFsChangeError).reason).toBe('cpu-running');
    // 申告を下ろすと、転送の途中。
    board.setCpuRunning(false);
    expect(board.hostFsChangeRefusal('upload')).toBe('transfer-in-progress');
    // Reset が要る ＋ 申告 → Reset が要る。
    plantFailingUndo(board);
    expect(() => board.history.seek(0)).toThrow('undo failed');
    board.setCpuRunning(true);
    expect(board.hostFsChangeRefusal('upload')).toBe('reset-required');
    expect(board.hostFsChangeRefusal('replace')).toBe('reset-required');
    expect(() => fs.importImage(utf8(OTHER_IMAGE))).toThrow(ResetRequiredError);
  });

  it('hostFsChangeRefusal は、例外と同じ答えを返し、状態を変えない', () => {
    const cases: readonly [string, (made: LrexosMachine) => void, HostFsChangeRefusal | undefined, HostFsChangeRefusal | undefined][] = [
      ['最新・停止', () => {}, undefined, undefined],
      ['過去の位置', (made) => made.board.history.seek(1), 'past', 'past'],
      ['申告', (made) => made.board.setCpuRunning(true), 'cpu-running', 'cpu-running'],
      ['転送の途中', (made) => made.board.io.write(0x42, 1), 'transfer-in-progress', undefined],
      [
        'Reset が要る',
        (made) => {
          plantFailingUndo(made.board);
          expect(() => made.board.history.seek(0)).toThrow();
        },
        'reset-required',
        'reset-required',
      ],
    ];
    for (const [label, prepare, upload, replace] of cases) {
      for (const [kind, expected] of [
        ['upload', upload],
        ['replace', replace],
      ] as const) {
        const made = ranMachine();
        prepare(made);
        const before = hostState(made);
        expect(made.board.hostFsChangeRefusal(kind), `${label} ${kind}`).toBe(expected);
        expect(hostState(made), label).toEqual(before);
        const call =
          kind === 'upload'
            ? () => made.fs.writeFile('/a.txt', utf8('x'))
            : () => made.fs.importImage(utf8(OTHER_IMAGE));
        const error = thrownBy(call);
        if (expected === undefined) {
          expect(error, `${label} ${kind}`).toBeUndefined();
        } else if (expected === 'past') {
          expect(error).toBeInstanceOf(PastPositionError);
        } else if (expected === 'reset-required') {
          expect(error).toBeInstanceOf(ResetRequiredError);
        } else {
          expect(error).toBeInstanceOf(HostFsChangeError);
          expect((error as HostFsChangeError).reason).toBe(expected);
        }
      }
    }
  });

  it('知らない種類は、RangeError', () => {
    const { board } = lrexosMachine();
    for (const kind of ['', 'import', 'Upload', undefined, null, 1]) {
      expect(() => board.hostFsChangeRefusal(kind as unknown as HostFsHostChangeKind)).toThrow(RangeError);
    }
    expect(() => new Board().hostFsChangeRefusal('x' as unknown as HostFsHostChangeKind)).toThrow(RangeError);
  });
});

describe('命令の実行中（HostFS のコマンドの外）のホスト側の変更（S4a-8 (h) の 3）', () => {
  // HostFS のサービスの外で、命令の実行中に動くコードは、ボードには無い。ここは、LED の `write` を
  // 差し替えて、その場面を作る（検査が、申告と、HostFS のコマンドの印だけに頼っていないこと）。
  it('申告が無くても、断る（step-in-progress）。何も変わらない', () => {
    const made = lrexosMachine();
    const { board, fs } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    const before = snapshot(fs);
    const seen: unknown[] = [];
    const spy = vi.spyOn(board.leds, 'write').mockImplementation(() => {
      seen.push(board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace'));
      seen.push(thrownBy(() => fs.writeFile('/a', utf8('x'))), thrownBy(() => fs.importImage(utf8(OTHER_IMAGE))));
    });
    try {
      board.step();
      board.step();
    } finally {
      spy.mockRestore();
    }
    expect(seen.slice(0, 2)).toEqual(['step-in-progress', 'step-in-progress']);
    for (const error of seen.slice(2)) {
      expect(error).toBeInstanceOf(HostFsChangeError);
      expect((error as HostFsChangeError).reason).toBe('step-in-progress');
    }
    expect((seen[2] as Error).message).toBe('HostFs.upload is not allowed while a step is in progress');
    expect((seen[3] as Error).message).toBe('HostFs.replace is not allowed while a step is in progress');
    expect(snapshot(fs)).toEqual(before);
    expect(board.gateState).toBe('open');
    expect(board.history.length).toBe(2);
    // 命令が終われば、通る。
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
  });

  it('確かめる順: 命令の実行中 → CPU の申告 → 転送の途中（申告していて、転送の途中でも、step-in-progress）', () => {
    const made = lrexosMachine();
    const { board, fs } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    board.io.write(0x42, 0x61);
    board.setCpuRunning(true);
    expect(board.hostFsChangeRefusal('upload')).toBe('cpu-running');
    const seen: unknown[] = [];
    const spy = vi.spyOn(board.leds, 'write').mockImplementation(() => {
      seen.push(board.hostFsChangeRefusal('upload'), board.hostFsChangeRefusal('replace'));
      seen.push(thrownBy(() => fs.writeFile('/a', utf8('x'))), thrownBy(() => fs.importImage(utf8(OTHER_IMAGE))));
    });
    try {
      board.step();
      board.step();
    } finally {
      spy.mockRestore();
    }
    expect(seen.slice(0, 2)).toEqual(['step-in-progress', 'step-in-progress']);
    expect((seen[2] as HostFsChangeError).reason).toBe('step-in-progress');
    expect((seen[3] as HostFsChangeError).reason).toBe('step-in-progress');
    // 命令が終われば、申告。申告を下ろせば、転送の途中。
    expect(board.hostFsChangeRefusal('upload')).toBe('cpu-running');
    board.setCpuRunning(false);
    expect(board.hostFsChangeRefusal('upload')).toBe('transfer-in-progress');
  });

  it('命令の実行中の replaced()（約束に無い呼び方）は、デバイスの初期化だけ（履歴と門は、そのまま）', () => {
    const provider = createFakeProvider();
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    board.io.write(0x43, 7);
    const spy = vi.spyOn(board.leds, 'write').mockImplementation(() => {
      provider.link?.replaced();
    });
    try {
      board.step();
      board.step();
    } finally {
      spy.mockRestore();
    }
    expect(board.hostFs?.getState()).toMatchObject(INITIAL_DEVICE);
    expect(board.history.length).toBe(2);
    expect(board.totalSteps).toBe(2);
    expect(board.gateState).toBe('open');
  });
});

describe('連続実行（runBatch）の呼び出しの間のホスト側の変更（S4a-8 (h) の 4。S4a-17 の 8）', () => {
  // `runBatch` は、命令と命令の間に、呼び出し元のコードを呼ぶ（ブレークポイントの集合の `has()`、Watchpoint の
  // 照合）。その間は、命令の実行中の印が下りている。core が、呼び出しの間の印を持ち、申告が無くても断る。

  /** `has()` が呼ばれるたびに `probe` を呼ぶ、ブレークポイントの集合。どの番地でも、止まらない。 */
  function probingBreakpoints(probe: (pc: number) => void): ReadonlySet<number> {
    class Probing extends Set<number> {
      override has(pc: number): boolean {
        probe(pc);
        return false;
      }
    }
    return new Probing([0xFFFF]);
  }

  /** ホスト側の変更を、4 通りに試す（答えを聞く 2 つと、実際に変える 2 つ）。 */
  function attempt(made: LrexosMachine): unknown[] {
    const { board, fs } = made;
    return [
      board.hostFsChangeRefusal('upload'),
      board.hostFsChangeRefusal('replace'),
      thrownBy(() => fs.writeFile('/a', utf8('x'))),
      thrownBy(() => fs.importImage(utf8(OTHER_IMAGE))),
    ];
  }

  function expectRefusedAsRunning(seen: readonly unknown[]): void {
    expect(seen.slice(0, 2)).toEqual(['cpu-running', 'cpu-running']);
    for (const error of seen.slice(2)) {
      expect(error).toBeInstanceOf(HostFsChangeError);
      expect((error as HostFsChangeError).reason).toBe('cpu-running');
    }
    expect((seen[2] as Error).message).toBe('HostFs.upload is not allowed while the CPU is running');
    expect((seen[3] as Error).message).toBe('HostFs.replace is not allowed while the CPU is running');
  }

  it('命令と命令の間（ブレークポイントの集合の has()）からは、申告が無くても、断る（cpu-running）。何も変わらない', () => {
    const made = lrexosMachine();
    const { board, fs } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).out(0x10, 0xAA).halt());
    const before = snapshot(fs);
    const seen: unknown[][] = [];
    const lengths: number[] = [];
    const summary = runBatch(board, {
      maxSteps: 100,
      breakpoints: probingBreakpoints(() => {
        // 申告は、偽のまま。命令の実行中でも、ない。
        expect(board.cpuRunning).toBe(false);
        lengths.push(board.history.length);
        seen.push(attempt(made));
      }),
    });
    expect(summary).toMatchObject({ steps: 5, stopReason: 'halted' });
    // 最初の命令の前と、命令と命令の間（4 回）の、どれも。
    expect(lengths).toEqual([0, 1, 2, 3, 4]);
    for (const each of seen) {
      expectRefusedAsRunning(each);
    }
    expect(snapshot(fs)).toEqual(before);
    expect(board.gateState).toBe('open');
    expect(board.history.length).toBe(5);
    expect(made.device.getState().counters).toEqual({
      commands: 0,
      protocolViolations: 0,
      internalErrors: 0,
      overreads: 0,
      discardedTransfers: 0,
    });
    // 呼び出しが終われば、通る。
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
    expect(fs.writeFile('/a', utf8('x'))).toEqual({ ok: true, value: undefined });
  });

  it('Watchpoint の照合の中からも、上限などを読む途中（getter）からも、断る', () => {
    const made = lrexosMachine();
    const { board } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    const watchpoints = new WatchSet([{ kind: 'io', direction: 'out', port: 0x7F }]);
    const seen: unknown[][] = [];
    const spy = vi.spyOn(watchpoints, 'match').mockImplementation(() => {
      seen.push(attempt(made));
      return undefined;
    });
    const limits = {
      get maxSteps(): number {
        seen.push(attempt(made));
        return 100;
      },
      watchpoints,
    };
    try {
      expect(runBatch(board, limits)).toMatchObject({ steps: 3, stopReason: 'halted' });
    } finally {
      spy.mockRestore();
    }
    // 上限の読み出しで 1 回、命令の後の照合で 3 回。
    expect(seen).toHaveLength(4);
    for (const each of seen) {
      expectRefusedAsRunning(each);
    }
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
  });

  it('確かめる順: 門 → 命令の実行中 → 連続実行の間 → 転送の途中', () => {
    // 転送の途中（OTIR の途中）のボードを、連続実行で進める。アップロードの理由は、転送の途中でなく、連続実行。
    const made = midOtir(3);
    const { board } = made;
    const seen: unknown[][] = [];
    expect(board.hostFsChangeRefusal('upload')).toBe('transfer-in-progress');
    runBatch(board, { maxSteps: 2, breakpoints: probingBreakpoints(() => seen.push(attempt(made))) });
    expect(seen.length).toBeGreaterThanOrEqual(2);
    for (const each of seen) {
      expectRefusedAsRunning(each);
    }
    expect(board.hostFsChangeRefusal('upload')).toBe('transfer-in-progress');
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
    // 命令の実行中（LED の write の中）は、連続実行の間でも、step-in-progress。
    const ran = lrexosMachine();
    loadZ80(ran.board, new Z80Program().out(0x10, 0x55).halt());
    const during: unknown[] = [];
    const spy = vi.spyOn(ran.board.leds, 'write').mockImplementation(() => {
      during.push(ran.board.hostFsChangeRefusal('upload'), ran.board.hostFsChangeRefusal('replace'));
    });
    try {
      runBatch(ran.board, { maxSteps: 100 });
    } finally {
      spy.mockRestore();
    }
    expect(during).toEqual(['step-in-progress', 'step-in-progress']);
    // 過去の位置から、記録を当てて進む間は、門（past）。
    const past = ranMachine();
    past.board.history.seek(1);
    const atPast: unknown[] = [];
    runBatch(past.board, {
      maxSteps: 2,
      breakpoints: probingBreakpoints(() => atPast.push(past.board.hostFsChangeRefusal('upload'))),
    });
    expect(atPast).toEqual(['past', 'past', 'past']);
  });

  it('入れ子の runBatch が終わっても、外側の呼び出しの間は、断り続ける', () => {
    const made = lrexosMachine();
    const { board } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).out(0x10, 0xAA).halt());
    const seen: unknown[] = [];
    let nested = false;
    runBatch(board, {
      maxSteps: 100,
      breakpoints: probingBreakpoints(() => {
        if (!nested) {
          nested = true;
          expect(runBatch(board, { maxSteps: 1 })).toMatchObject({ steps: 1, stopReason: 'limit' });
          // 入れ子の呼び出しが例外で終わっても、同じ。
          expect(() => runBatch(board, {})).toThrow(RangeError);
        }
        seen.push(board.hostFsChangeRefusal('upload'));
      }),
    });
    expect(seen.length).toBeGreaterThanOrEqual(3);
    expect(new Set(seen)).toEqual(new Set(['cpu-running']));
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
  });

  it('入れ子: 命令を実行する前に、そのボード自身の連続実行が、命令を実行せずに戻っても、外の呼び出しの間は、断り続ける', () => {
    // 外の呼び出しの最初の has() の中（まだ、命令を実行していない）。印を保つのは、外の呼び出しの印の入れ子の
    // 数だけ（枠の番号は、まだ写されていない）。命令を実行した後は、写した番号も印を保つので、入れ子の数の
    // 誤りが、隠れる（S4a-21 の 1）。
    const made = lrexosMachine();
    const { board } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    const seen: unknown[] = [];
    let nested = false;
    runBatch(board, {
      maxSteps: 100,
      breakpoints: probingBreakpoints((pc) => {
        if (!nested) {
          nested = true;
          // 始めの位置のブレークポイントで、命令を実行せずに戻る。
          expect(runBatch(board, { maxSteps: 1, breakpoints: new Set([pc]) })).toMatchObject({ steps: 0 });
          seen.push(board.hostFsChangeRefusal('upload'));
          // 例外で戻っても、同じ。
          expect(() => runBatch(board, {})).toThrow(RangeError);
          expect(board.totalSteps).toBe(0);
        }
        seen.push(board.hostFsChangeRefusal('upload'));
      }),
    });
    expect(seen.length).toBeGreaterThanOrEqual(3);
    expect(new Set(seen)).toEqual(new Set(['cpu-running']));
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
  });

  it('例外で終わった呼び出しの後は、印が下りている（上限の誤り・呼び出し元のコードの例外・Reset が要る状態）', () => {
    const made = lrexosMachine();
    const { board } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    expect(() => runBatch(board, {})).toThrow(RangeError);
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(() =>
      runBatch(board, {
        maxSteps: 10,
        breakpoints: probingBreakpoints((pc) => {
          if (pc !== 0x0100) {
            throw new Error('probe failed');
          }
        }),
      }),
    ).toThrow('probe failed');
    expect(board.totalSteps).toBe(1);
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
    // Reset が要る状態で断られた呼び出しの後、立て直せば、通る。
    expect(made.fs.importImage(utf8(OTHER_IMAGE)).ok).toBe(true);
    expect(() => runBatch(board, { maxSteps: 1 })).toThrow(ResetRequiredError);
    loadZ80(board, haltProgram());
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
  });

  it('ボードを Proxy で包んで渡しても、印は立つ', () => {
    const made = lrexosMachine();
    const { board } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    const seen: unknown[] = [];
    runBatch(new Proxy(board, {}), {
      maxSteps: 100,
      breakpoints: probingBreakpoints(() => seen.push(board.hostFsChangeRefusal('replace'))),
    });
    expect(seen).toEqual(['cpu-running', 'cpu-running', 'cpu-running']);
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
  });

  /**
   * 読んだ値（オブジェクトと関数）も、同じ種類の `Proxy` で包んで返す `Proxy`（同じ値には、同じ `Proxy`）。
   * 並びと、凍結した値は、そのまま返す（tests/core/gated-parts.test.ts の `wrappingProxy` と同じ作り）。
   */
  function wrappingProxy<T extends object>(target: T, cache = new WeakMap<object, object>()): T {
    const known = cache.get(target);
    if (known !== undefined) {
      return known as T;
    }
    const wrapValue = (value: unknown): unknown => {
      if ((typeof value !== 'object' && typeof value !== 'function') || value === null) {
        return value;
      }
      if (Array.isArray(value) || ArrayBuffer.isView(value) || Object.isFrozen(value)) {
        return value;
      }
      return wrappingProxy(value, cache);
    };
    const proxy = new Proxy(target, {
      get(inner, key, receiver): unknown {
        return wrapValue(Reflect.get(inner, key, receiver));
      },
      apply(inner, thisArg, args): unknown {
        return wrapValue(Reflect.apply(inner as (...given: unknown[]) => unknown, thisArg, args));
      },
    });
    cache.set(target, proxy);
    return proxy;
  }

  it.each([
    [
      '履歴だけを、空の Proxy で包んで返すボード',
      (board: Board): Board => {
        const history = new Proxy(board.history, {});
        return new Proxy(board, {
          get(target, key, receiver): unknown {
            return key === 'history' ? history : Reflect.get(target, key, receiver);
          },
        });
      },
    ],
    ['読んだ値を、すべて包んで返すボード', (board: Board): Board => wrappingProxy(board)],
  ] as const)('%s でも、印は立つ（アップロードも、全体の置き換えも、断る。S4a-18 の 3）', (_label, wrap) => {
    // 印を上げ下げするのは、本物のボードが作った関数（履歴のオブジェクトが、同じものかどうかには、頼らない）。
    const made = lrexosMachine();
    const { board, fs } = made;
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    const before = snapshot(fs);
    const seen: unknown[][] = [];
    const summary = runBatch(wrap(board), {
      maxSteps: 100,
      breakpoints: probingBreakpoints(() => seen.push(attempt(made))),
    });
    expect(summary.steps).toBe(3);
    expect(summary.stopReason).toBe('halted');
    expect(seen).toHaveLength(3);
    for (const each of seen) {
      expectRefusedAsRunning(each);
    }
    expect(snapshot(fs)).toEqual(before);
    expect(board.gateState).toBe('open');
    expect(board.history.length).toBe(3);
    // 呼び出しが終われば、通る。
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
  });

  it.each([
    ['先に呼ぶ', true],
    ['取っておく', false],
  ] as const)(
    'ボードから読んだ関数を包み、受け取った関数を%s Proxy でも、印が上がる前に、連続実行の中身は動かない（S4a-19 の 1）',
    (_label, callFirst) => {
      // 印の関数に渡すのは、ボードと上限だけ（印を上げずに中身を動かせる関数を、外へ渡さない）。
      const made = lrexosMachine();
      const { board, fs } = made;
      loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
      const before = snapshot(fs);
      const received: unknown[] = [];
      const wrapped = new Proxy(board, {
        get(target, key, receiver): unknown {
          const value: unknown = Reflect.get(target, key, receiver);
          if (typeof value !== 'function') {
            return value;
          }
          return new Proxy(value, {
            apply(inner, thisArg, args: unknown[]): unknown {
              for (const each of args) {
                if (typeof each === 'function') {
                  received.push(each);
                  if (callFirst) {
                    (each as () => unknown)();
                  }
                }
              }
              return Reflect.apply(inner as (...given: unknown[]) => unknown, thisArg, args);
            },
          });
        },
      });
      const seen: unknown[][] = [];
      const summary = runBatch(wrapped, {
        maxSteps: 100,
        breakpoints: probingBreakpoints(() => seen.push(attempt(made))),
      });
      // 包んだ関数は、関数を 1 つも受け取っていない。
      expect(received).toEqual([]);
      // 本物のボードが進んだ命令の数は、返った数と同じ（中身が、2 度動いていない）。
      expect(summary.steps).toBe(3);
      expect(board.totalSteps).toBe(3);
      expect(seen).toHaveLength(3);
      for (const each of seen) {
        expectRefusedAsRunning(each);
      }
      expect(snapshot(fs)).toEqual(before);
      expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
      expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
    },
  );

  it('印の関数の置き場は、記号の名前のメンバー 1 つ（関数を持つのは、HostFS をつないだボードだけ。S4a-19 の 11）', () => {
    const made = lrexosMachine();
    const others = [new Board(), new Board({ mode: 'cpm' }), new Board({ mode: 'lrexos' })];
    for (const each of [made.board, ...others]) {
      expect(Object.getOwnPropertySymbols(each).map(String)).toEqual(['Symbol(Board.runMarked)']);
    }
    const key = Object.getOwnPropertySymbols(made.board)[0];
    if (key === undefined) {
      throw new Error('The board has no symbol-keyed member');
    }
    for (const each of others) {
      // どのボードも、同じ記号。関数は、持たない。
      expect(Object.getOwnPropertySymbols(each)[0]).toBe(key);
      expect(Reflect.get(each, key)).toBeUndefined();
    }
    // 記号を、インスタンスから取り出して、関数を、じかに呼んでも（型の外の使い方）、印は上がる（断る側に倒れる）。
    const runMarked = Reflect.get(made.board, key) as (limits: RunLimits) => RunSummary;
    expect(typeof runMarked).toBe('function');
    loadZ80(made.board, new Z80Program().out(0x10, 0x55).halt());
    const seen: unknown[] = [];
    const summary = runMarked({
      maxSteps: 100,
      breakpoints: probingBreakpoints(() => seen.push(made.board.hostFsChangeRefusal('replace'))),
    });
    expect(summary.steps).toBe(3);
    expect(seen).toEqual(['cpu-running', 'cpu-running', 'cpu-running']);
    expect(made.board.hostFsChangeRefusal('replace')).toBeUndefined();
  });

  it.each([
    ['別のボードを、受け手にする', (fn: Fn, _self: unknown, args: unknown[], other: Board): unknown => Reflect.apply(fn, other, args)],
    ['別のボードを、引数の前に足す', (fn: Fn, self: unknown, args: unknown[], other: Board): unknown => Reflect.apply(fn, self, [other, ...args])],
    ['Codex の再現（別のボードと、2 番目の引数）', (fn: Fn, self: unknown, args: unknown[], other: Board): unknown => Reflect.apply(fn, self, [other, args[1]])],
  ] as const)(
    '印の関数は、作ったボードだけを進める（%s Proxy でも、別のボードは、印なしで進まない。S4a-20 の 1）',
    (_label, redirect) => {
      // 4 回目の読み（X2-C01）: 前は、印の関数が、進めるボードを引数で受け取っていた。包んだ関数が、別のボードを
      // 渡すと、ボード A の印を上げて、ボード B を、印なしで進められた。
      const one = lrexosMachine();
      const other = lrexosMachine();
      loadZ80(one.board, new Z80Program().out(0x10, 0x55).halt());
      loadZ80(other.board, new Z80Program().out(0x10, 0x55).halt());
      const wrapped = new Proxy(one.board, {
        get(target, key, receiver): unknown {
          const value: unknown = Reflect.get(target, key, receiver);
          if (typeof value !== 'function') {
            return value;
          }
          return new Proxy(value as Fn, {
            apply(inner, thisArg, args: unknown[]): unknown {
              return redirect(inner, thisArg, args, other.board);
            },
          });
        },
      });
      const seen: unknown[][] = [];
      let summary: unknown;
      try {
        summary = runBatch(wrapped, {
          maxSteps: 100,
          breakpoints: probingBreakpoints(() =>
            seen.push([...attempt(one), other.board.hostFsChangeRefusal('upload'), other.board.hostFsChangeRefusal('replace')]),
          ),
        });
      } catch (error) {
        summary = error;
      }
      // 別のボードは、1 命令も進まない（止まっているので、そのボードへの変更は、断られない）。
      expect(other.board.totalSteps).toBe(0);
      expect(other.board.history.length).toBe(0);
      // 進んだのは、作ったボードだけ。その間、そのボードへの変更は、断る。
      for (const each of seen) {
        expectRefusedAsRunning(each.slice(0, 4));
        expect(each.slice(4)).toEqual([undefined, undefined]);
      }
      if (seen.length > 0) {
        expect(summary).toMatchObject({ steps: 3, stopReason: 'halted' });
        expect(one.board.totalSteps).toBe(3);
      } else {
        // 上限の場所に、ボードが入った（上限が無い）。何も進めずに断る。
        expect(summary).toBeInstanceOf(RangeError);
        expect(one.board.totalSteps).toBe(0);
      }
      expect(one.board.hostFsChangeRefusal('upload')).toBeUndefined();
      expect(other.board.hostFsChangeRefusal('upload')).toBeUndefined();
    },
  );

  /** 連続実行に渡すボード（HostFS の無いボードと、HostFS をつないだ、別のボード）。 */
  const SOURCES = [
    ['標準モード', (): Board => new Board()],
    ['CP/M モード', (): Board => new Board({ mode: 'cpm' })],
    ['HostFS の無い lrexos モード', (): Board => new Board({ mode: 'lrexos' })],
    ['HostFS をつないだ、別の lrexos モード', (): Board => lrexosMachine().board],
  ] as const;

  /** 渡したボードの `advance` を、別のボード（`other`）を進める関数に、すり替える形。 */
  const REDIRECTS = [
    ['advance の受け手を、すり替える', (fn: Fn, other: Board): unknown => Reflect.apply(fn, other, [])],
    ['history.advance を呼ぶ', (_fn: Fn, other: Board): unknown => other.history.advance()],
  ] as const;

  describe.each(SOURCES)('%s を、連続実行に渡し、その advance を、HostFS をつないだボードへすり替える', (_source, make) => {
    it.each(REDIRECTS)(
      '%s: 命令を実行したボードは、その呼び出しが戻るまで、変更を断る（S4a-21 の 1）',
      (_redirect, redirect) => {
        // 5 回目の読み（Y2-C01）: 前は、HostFS の無いボードを渡すと、印が上がらず、すり替えた先のボードを、
        // 印なしで進められた。今は、印を上げる理由を、実際に命令を実行したボードに結びつける（オーナーの裁定）。
        const source = make();
        const target = lrexosMachine();
        loadZ80(target.board, new Z80Program().out(0x10, 0x55).out(0x10, 0xAA).halt());
        const before = snapshot(target.fs);
        const wrapped = new Proxy(source, {
          get(object, key, receiver): unknown {
            const value: unknown = Reflect.get(object, key, receiver);
            if (key !== 'advance' || typeof value !== 'function') {
              return value;
            }
            return new Proxy(value as Fn, {
              apply(inner): unknown {
                return redirect(inner, target.board);
              },
            });
          },
        });
        const seen: unknown[][] = [];
        const summary = runBatch(wrapped, {
          maxSteps: 3,
          breakpoints: probingBreakpoints(() => {
            const steps = target.board.totalSteps;
            seen.push(steps === 0 ? [steps, target.board.hostFsChangeRefusal('upload')] : [steps, ...attempt(target)]);
          }),
        });
        if (source.hostFsChangeRefusal('upload') === 'not-connected') {
          // すり替えた先のボードが進んだ。1 命令目の前は、まだ断らない。進んだ後は、どの変更も断る。
          expect(target.board.totalSteps).toBe(3);
          expect(summary).toMatchObject({ steps: 3 });
          expect(seen.map((each) => each[0])).toEqual([0, 1, 2, 3]);
          expect(seen[0]).toEqual([0, undefined]);
          for (const each of seen.slice(1)) {
            expectRefusedAsRunning(each.slice(1));
          }
        } else {
          // HostFS をつないだボードを渡すと、その本物のボードが進む（`advance` を読まない。S4a-20 の 1）。
          expect(target.board.totalSteps).toBe(0);
          expect(source.totalSteps).toBe(3);
        }
        // 木は、変わっていない。呼び出しが戻った後は、印が下りている。
        expect(snapshot(target.fs)).toEqual(before);
        expect(target.board.hostFsChangeRefusal('upload')).toBeUndefined();
        expect(target.board.hostFsChangeRefusal('replace')).toBeUndefined();
      },
    );
  });

  it.each([
    ['記録あり', true],
    ['記録なし', false],
  ] as const)('%s: 連続実行の has() の中から、HostFS をつないだ別のボードを手で進めると、その呼び出しが戻るまで、そのボードへの変更を断る', (_label, recording) => {
    // S4a-21 の 1 の「選んだ点」: 連続実行の呼び出しの中で命令を実行したボードは、どう進めたかに関わらず、
    // 実行中として扱う（安全側に倒す）。履歴は、記録する道と、記録を切った道の、どちらでも、番号を写す。
    const source = new Board();
    const target = lrexosMachine();
    loadZ80(target.board, new Z80Program().out(0x10, 0x55).halt());
    target.board.history.setRecording(recording);
    const seen: unknown[] = [];
    let turn = 0;
    runBatch(source, {
      maxSteps: 3,
      breakpoints: probingBreakpoints(() => {
        seen.push(target.board.hostFsChangeRefusal('upload'));
        if (turn++ === 0) {
          target.board.step();
          seen.push(target.board.hostFsChangeRefusal('upload'));
        }
      }),
    });
    // `has()` は、上限で戻る前にも、1 回呼ばれる（3 命令で、4 回）。
    expect(seen).toEqual([undefined, 'cpu-running', 'cpu-running', 'cpu-running', 'cpu-running']);
    expect(target.board.hostFsChangeRefusal('upload')).toBeUndefined();
    // 連続実行の外の、1 命令ずつの Step では、印を上げない。
    target.board.step();
    expect(target.board.hostFsChangeRefusal('upload')).toBeUndefined();
  });

  it('入れ子: 外の呼び出しの中で命令を実行したボードは、has() の中の、別のボードの連続実行が戻った後も、変更を断る', () => {
    // 内側の呼び出し（HostFS の無いボード）が始まっても、戻っても、外の呼び出しが戻るまで、印は下りない
    // （S4a-21 の 1。枠の番号を進めるのは、いちばん外の呼び出しが始まるときだけ）。
    const source = new Board();
    const target = lrexosMachine();
    const other = new Board();
    loadZ80(target.board, new Z80Program().out(0x10, 0x55).halt());
    const seen: unknown[] = [];
    let turn = 0;
    runBatch(source, {
      maxSteps: 3,
      breakpoints: probingBreakpoints(() => {
        if (turn++ === 0) {
          target.board.step();
          runBatch(other, {
            maxSteps: 1,
            breakpoints: probingBreakpoints(() => {
              seen.push(target.board.hostFsChangeRefusal('upload'));
            }),
          });
        }
        seen.push(target.board.hostFsChangeRefusal('upload'));
      }),
    });
    expect(other.totalSteps).toBe(1);
    // 内側の has() が 2 回、外の has() が 4 回。
    expect(seen).toEqual(['cpu-running', 'cpu-running', 'cpu-running', 'cpu-running', 'cpu-running', 'cpu-running']);
    expect(target.board.hostFsChangeRefusal('upload')).toBeUndefined();
  });

  it('連続実行が例外で抜けても、途中で加わったボードの印は、下りる', () => {
    const source = new Board();
    const target = lrexosMachine();
    loadZ80(target.board, new Z80Program().out(0x10, 0x55).halt());
    const failure = new Error('probe failed');
    let refusal: unknown;
    let turn = 0;
    expect(() =>
      runBatch(source, {
        maxSteps: 3,
        breakpoints: probingBreakpoints(() => {
          if (turn++ === 1) {
            target.board.step();
            refusal = target.board.hostFsChangeRefusal('upload');
            throw failure;
          }
        }),
      }),
    ).toThrow(failure);
    expect(refusal).toBe('cpu-running');
    expect(target.board.hostFsChangeRefusal('upload')).toBeUndefined();
    expect(target.fs.writeFile('/a', utf8('x')).ok).toBe(true);
  });

  it('入れ子: has() の中の、そのボード自身の連続実行が戻っても、外の呼び出しが戻るまで、変更を断る', () => {
    const source = new Board();
    const target = lrexosMachine();
    loadZ80(target.board, new Z80Program().out(0x10, 0x55).out(0x10, 0xAA).halt());
    const seen: unknown[] = [];
    let turn = 0;
    runBatch(source, {
      maxSteps: 3,
      breakpoints: probingBreakpoints(() => {
        if (turn++ === 0) {
          runBatch(target.board, { maxSteps: 1 });
        }
        seen.push(target.board.hostFsChangeRefusal('upload'));
      }),
    });
    expect(target.board.totalSteps).toBe(1);
    expect(seen).toEqual(['cpu-running', 'cpu-running', 'cpu-running', 'cpu-running']);
    expect(target.board.hostFsChangeRefusal('upload')).toBeUndefined();
  });

  it('ボードごとの印（ほかのボードの連続実行では、断らない）', () => {
    const one = lrexosMachine();
    const other = lrexosMachine();
    const expected = initialFs();
    expect(expected.writeFile('/a', utf8('x')).ok).toBe(true);
    loadZ80(one.board, new Z80Program().out(0x10, 0x55).halt());
    const seen: unknown[] = [];
    runBatch(one.board, {
      maxSteps: 100,
      breakpoints: probingBreakpoints(() => {
        seen.push(other.board.hostFsChangeRefusal('upload'), thrownBy(() => other.fs.writeFile('/a', utf8('x'))));
      }),
    });
    expect(new Set(seen)).toEqual(new Set([undefined]));
    expect(snapshot(other.fs)).toEqual(snapshot(expected));
  });

  it('HostFS の無い lrexos モードのボードと、標準モードのボードの連続実行は、変わらない（印を、持たない）', () => {
    for (const board of [new Board({ mode: 'lrexos' }), new Board()]) {
      board.loadProgram({ entry: 0x0100, segments: [{ address: 0x0100, bytes: [0x3E, 0x01, 0x76] }] });
      const seen: unknown[] = [];
      expect(
        runBatch(board, { maxSteps: 100, breakpoints: probingBreakpoints(() => seen.push(board.hostFsChangeRefusal('upload'))) }),
      ).toMatchObject({ steps: 2, stopReason: 'halted' });
      expect(seen).toEqual(['not-connected', 'not-connected']);
    }
  });
});

describe('連続実行（runBatch）が、上限より先に読むもの（S4a-18 の 8）', () => {
  it.each(['standard', 'cpm', 'lrexos'] as const)(
    '%s モード（HostFS の無いボード）: 上限より先に、ボードの、名前のあるプロパティを読まない',
    (mode) => {
      // `runBatch` が、上限の前に読むのは、印の関数を置く場所（記号の名前の、1 つ）だけ。その後は、Stage 4a の
      // 前と同じ順（上限 → ブレークポイント → Watchpoint → `cpu` → `gateState`）。
      const board = new Board({ mode });
      const order: string[] = [];
      const wrapped = new Proxy(board, {
        get(target, key, receiver): unknown {
          order.push(typeof key === 'symbol' ? 'board[symbol]' : `board.${key}`);
          return Reflect.get(target, key, receiver);
        },
      });
      const limits = {
        get maxSteps(): number {
          order.push('limits.maxSteps');
          return 0;
        },
        get watchpoints(): undefined {
          order.push('limits.watchpoints');
          return undefined;
        },
      };
      expect(runBatch(wrapped, limits)).toMatchObject({ steps: 0, stopReason: 'limit' });
      expect(order.slice(0, 5)).toEqual([
        'board[symbol]',
        'limits.maxSteps',
        'limits.watchpoints',
        'board.cpu',
        'board.gateState',
      ]);
      expect(order.filter((each) => each === 'board[symbol]')).toHaveLength(1);
    },
  );

  it('HostFS をつないだボード: 包んだボードから読むのは、印の関数を置く場所の 1 回だけ（上限の前）', () => {
    const { board } = lrexosMachine();
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    const order: string[] = [];
    const wrapped = new Proxy(board, {
      get(target, key, receiver): unknown {
        order.push(typeof key === 'symbol' ? 'board[symbol]' : `board.${key}`);
        return Reflect.get(target, key, receiver);
      },
    });
    const limits = {
      get maxSteps(): number {
        order.push('limits.maxSteps');
        return 100;
      },
    };
    expect(runBatch(wrapped, limits)).toMatchObject({ steps: 3, stopReason: 'halted' });
    // 包んだボードから読むのは、記号の名前の 1 つだけ。命令を進めるのは、本物のボード（印の関数が閉じ込めた
    // ボード。S4a-20 の 1）。
    expect(order).toEqual(['board[symbol]', 'limits.maxSteps']);
    expect(board.hostFsChangeRefusal('replace')).toBeUndefined();
  });
});

describe('アップロード（1 つのファイル）', () => {
  it('対象のファイルだけを変える。ほかのハンドルと位置、レジスタ、履歴、門は、変わらない', () => {
    const made = ranMachine();
    const { board, fs, device } = made;
    const io = board.io;
    expect(fs.writeFile('/keep.txt', utf8('0123456789')).ok).toBe(true);
    expect(open(io, '/keep.txt', R)).toMatchObject({ status: 0, handle: 0 });
    expect([...read(io, 0, 4).bytes]).toEqual([...utf8('0123')]);
    setArgument(io, 0x12345678);
    const before = { device: device.getState(), length: board.history.length, steps: board.totalSteps };
    expect(fs.writeFile('/new.txt', utf8('uploaded'))).toEqual({ ok: true, value: undefined });
    expect(device.getState()).toEqual(before.device);
    expect(board.history.length).toBe(before.length);
    expect(board.totalSteps).toBe(before.steps);
    expect(board.gateState).toBe('open');
    // 開いているハンドルは、続きから読める。
    expect([...read(io, 0, 4).bytes]).toEqual([...utf8('4567')]);
    // 履歴は、残っている（戻れる）。
    expect(board.history.stepBack()).toBe(true);
    board.history.seek(board.history.length);
    const uploaded = fs.readFile('/new.txt');
    expect(uploaded.ok && textOf(uploaded.value)).toBe('uploaded');
  });

  it('ゲストが開いているファイルへのアップロードは、値で断る（busy）。閉じれば、通る', () => {
    const made = lrexosMachine();
    const { board, fs } = made;
    const io = board.io;
    expect(fs.writeFile('/f.txt', utf8('old')).ok).toBe(true);
    expect(open(io, '/f.txt', R).handle).toBe(0);
    const before = hostState(made);
    expect(fs.isOpen('/f.txt')).toBe(true);
    expect(fs.writeFile('/f.txt', utf8('new'))).toEqual({ ok: false, error: 'busy' });
    expect(hostState(made)).toEqual(before);
    // 検査は通っている（門は開。断ったのは、サービス）。
    expect(board.hostFsChangeRefusal('upload')).toBeUndefined();
    // 書くために開いているファイルも、同じ。
    expect(close(io, 0).status).toBe(0);
    expect(open(io, '/g.txt', WC).handle).toBe(0);
    expect(write(io, 0, utf8('abc')).status).toBe(0);
    expect(fs.writeFile('/g.txt', utf8('new'))).toEqual({ ok: false, error: 'busy' });
    expect(close(io, 0).status).toBe(0);
    expect(fs.writeFile('/f.txt', utf8('new'))).toEqual({ ok: true, value: undefined });
    expect(fs.writeFile('/g.txt', utf8('new'))).toEqual({ ok: true, value: undefined });
  });
});

describe('全体の置き換え（Import・初期化）の後（S4a-8 (h)）', () => {
  /** ファイルを開き、転送の途中で、履歴に記録があるボードに、別のイメージを読み込む。 */
  function replacedMachine(): LrexosMachine {
    const made = ranMachine();
    const { board, fs } = made;
    const io = board.io;
    expect(fs.writeFile('/old.txt', utf8('old')).ok).toBe(true);
    expect(open(io, '/old.txt', R).handle).toBe(0);
    setLength(io, 2);
    command(io, CMD.READ);
    io.read(0x42);
    setHandle(io, 9);
    setArgument(io, 0xABCDEF01);
    io.write(0x42, 0x61);
    expect(board.history.length).toBe(5);
    expect(fs.importImage(utf8(OTHER_IMAGE))).toEqual({ ok: true });
    return made;
  }

  it('木が入れ替わり、ハンドルは捨てられ、デバイスは初期化され、履歴は捨てられ、門が「Reset が要る」になる', () => {
    const made = replacedMachine();
    const { board, fs, device } = made;
    // 書き出しは、正規の形（読み込んだ文と、中身が同じ）。
    expect(JSON.parse(textOf(fs.exportImage()))).toEqual(JSON.parse(OTHER_IMAGE));
    expect(fs.stat('/old.txt')).toEqual({ ok: false, error: 'not-found' });
    expect(fs.handles()).toEqual([]);
    expect(device.getState()).toMatchObject(INITIAL_DEVICE);
    // 全体の置き換えは、「リセットで捨てた転送」に数えない。
    expect(device.getState().counters.discardedTransfers).toBe(0);
    expect(board.history.length).toBe(0);
    expect(board.history.position).toBe(0);
    expect(board.totalSteps).toBe(0);
    expect(board.totalTStates).toBe(0);
    expect(board.gateState).toBe('reset-required');
  });

  it.each([
    ['命令を実行した直後（結果は、CPU が持つ）', false],
    ['記録を当てて、最新の位置へ戻った後（結果は、履歴の記録から読む）', true],
  ] as const)(
    '置き換えの直後（%s）: 命令数と T ステートは 0。lastStep・lastTrace は、CPU が持っていれば残り、履歴から読んでいたものは消える。立て直すと、消える',
    (_label, replayed) => {
      // S4a-17 の 11・S4a-18 の 7。置き換えの後始末は、履歴を捨てるが、CPU は初期化しない（立て直しは、ホストの務め）。
      /** `lastTrace` は、使い回しの領域。比べる前に、写す。 */
      const copyOf = (value: unknown): unknown => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
      for (const rebuild of ['reset', 'loadProgram'] as const) {
        const made = ranMachine();
        const { board, fs } = made;
        if (replayed) {
          expect(board.history.stepBack()).toBe(true);
          expect(board.history.stepForward()).toBe(true);
          expect(board.history.isAtLatest).toBe(true);
        }
        const last = board.lastStep;
        const trace = copyOf(board.lastTrace);
        expect(last).toMatchObject({ status: 'executed' });
        expect(trace).toBeDefined();
        expect(board.totalSteps).toBe(5);
        expect(fs.importImage(utf8(OTHER_IMAGE))).toEqual({ ok: true });
        expect(board.gateState).toBe('reset-required');
        expect(board.totalSteps).toBe(0);
        expect(board.totalTStates).toBe(0);
        expect(board.history.length).toBe(0);
        // 画面は、門の状態（Reset が要る）を見て、これを、今の OS の結果として出さないこと。
        if (replayed) {
          expect(board.lastStep).toBeUndefined();
          expect(board.lastTrace).toBeUndefined();
        } else {
          expect(board.lastStep).toEqual(last);
          expect(copyOf(board.lastTrace)).toEqual(trace);
        }
        expect(board.cpu.halted).toBe(true);
        if (rebuild === 'reset') {
          board.reset();
        } else {
          loadZ80(board, haltProgram());
        }
        expect(board.gateState).toBe('open');
        expect(board.lastStep).toBeUndefined();
        expect(board.lastTrace).toBeUndefined();
        expect(board.cpu.halted).toBe(false);
      }
    },
  );

  it('立て直すまで、古い OS の状態のまま、命令は 1 つも進まない。入力も、ホスト側の変更も、断る', () => {
    const made = replacedMachine();
    const { board, fs } = made;
    const before = hostState(made);
    const pc = board.cpu.pc;
    const calls: readonly [string, () => unknown][] = [
      ['advance', () => board.advance()],
      ['step', () => board.step()],
      ['runBatch', () => runBatch(board, { maxSteps: 10 })],
      ['uart.receive', () => board.uart.receive(0x41)],
      ['io.write(0x40)', () => board.io.write(0x40, CMD.GET_VERSION)],
      ['io.read(0x42)', () => board.io.read(0x42)],
      ['アップロード', () => fs.writeFile('/a', utf8('x'))],
      ['もう 1 度の Import', () => fs.importImage(utf8(INITIAL_IMAGE))],
      ['history.clear', () => board.history.clear()],
    ];
    for (const [label, call] of calls) {
      expect(call, label).toThrow(ResetRequiredError);
    }
    expect(hostState(made)).toEqual(before);
    expect(board.cpu.pc).toBe(pc);
    expect(board.hostFsChangeRefusal('upload')).toBe('reset-required');
    expect(board.hostFsChangeRefusal('replace')).toBe('reset-required');
    // 読むだけの入口は、通る（新しい木が見える）。
    const motd = fs.readFile('/etc/motd');
    expect(motd.ok && textOf(motd.value)).toBe('hi');
    expect(registers(board.io)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
  });

  it('loadProgram（OS の置き直し）で立て直すと、門が開き、新しい木で動く', () => {
    const made = replacedMachine();
    const { board, fs, device } = made;
    const program = new Z80Program().command(CMD.RESET).command(CMD.GET_VERSION).halt();
    loadZ80(board, program);
    expect(board.gateState).toBe('open');
    expect(runBatch(board, { maxSteps: 100 }).stopReason).toBe('halted');
    expect(registers(board.io)).toMatchObject({ status: 0, argument: 1 });
    expect(device.getState().counters.internalErrors).toBe(0);
    expect(open(board.io, '/etc/motd', R)).toMatchObject({ status: 0, handle: 0, argument: 2 });
    expect(fs.writeFile('/a', utf8('x')).ok).toBe(true);
    expect(board.history.length).toBe(5);
  });

  it('Board の Reset でも、門は開く（メモリは変えないので、OS の置き直しは、ホストの務め）', () => {
    const made = replacedMachine();
    made.board.reset();
    expect(made.board.gateState).toBe('open');
    expect(made.board.hostFsChangeRefusal('replace')).toBeUndefined();
  });

  it('読み込みに失敗したイメージは、何も変えない（門も、履歴も、デバイスも）', () => {
    const made = ranMachine();
    const { board, fs } = made;
    board.io.write(0x43, 7);
    const before = hostState(made);
    const result = fs.importImage(utf8('{"format":"lrexos-fs","version":1,"entries":[]}'));
    expect(result).toMatchObject({ ok: false, error: { kind: 'reserved-missing' } });
    expect(fs.importImage(utf8('not json'))).toMatchObject({ ok: false });
    expect(hostState(made)).toEqual(before);
    expect(board.gateState).toBe('open');
  });

  it('同じ中身のイメージの読み込みでも、置き換えとして扱う（履歴を捨て、門を閉じる）', () => {
    const made = ranMachine();
    const image = made.fs.exportImage();
    expect(made.fs.importImage(image)).toEqual({ ok: true });
    expect(made.board.gateState).toBe('reset-required');
    expect(made.board.history.length).toBe(0);
  });

  it('記録を切っているボードでも、同じ', () => {
    const made = lrexosMachine();
    const { board, fs } = made;
    board.history.setRecording(false);
    loadZ80(board, new Z80Program().out(0x10, 1).halt());
    expect(runBatch(board, { maxSteps: 10 }).stopReason).toBe('halted');
    expect(board.totalSteps).toBe(3);
    expect(fs.importImage(utf8(OTHER_IMAGE))).toEqual({ ok: true });
    expect(board.gateState).toBe('reset-required');
    expect(board.totalSteps).toBe(0);
    expect(board.history.recording).toBe(false);
    loadZ80(board, haltProgram());
    expect(board.gateState).toBe('open');
  });
});

describe('Reset と、転送の途中（S4a-8 (e)。正本 HP-12）', () => {
  it('ボードの Reset は、ハンドル・レジスタ・転送の状態を初期化する。ファイルの中身は、残る', () => {
    const made = lrexosMachine();
    const { board, fs, device } = made;
    const io = board.io;
    expect(open(io, '/f.txt', WC).handle).toBe(0);
    expect(write(io, 0, utf8('kept')).status).toBe(0);
    setHandle(io, 5);
    setArgument(io, 0x01020304);
    const commands = device.getState().counters.commands;
    board.reset();
    expect(fs.handles()).toEqual([]);
    expect(device.getState()).toMatchObject(INITIAL_DEVICE);
    const kept = fs.readFile('/f.txt');
    expect(kept.ok && textOf(kept.value)).toBe('kept');
    // ボードの Reset は、コマンドには数えない。転送の途中でなかったので、捨てた転送も増えない。
    expect(device.getState().counters).toMatchObject({ commands, discardedTransfers: 0 });
    expect(board.gateState).toBe('open');
  });

  it('OTIR の途中の、ボードの Reset: エラーにならず、初期の状態に戻り、捨てた転送が 1 増える', () => {
    const made = midOtir(6);
    const { board, device } = made;
    expect(() => board.reset()).not.toThrow();
    expect(device.getState()).toMatchObject(INITIAL_DEVICE);
    expect(device.getState().counters.discardedTransfers).toBe(1);
    expect(board.gateState).toBe('open');
    // 始めから実行し直すと、10 バイトが、普通に届く。
    expect(runBatch(board, { maxSteps: 100 }).stopReason).toBe('halted');
    expect(device.getState()).toMatchObject({ inputCount: 10, inputOverflow: false });
  });

  it('INIR の途中の、ボードの Reset と loadProgram', () => {
    for (const how of ['reset', 'loadProgram'] as const) {
      const made = midInir(7);
      const { board, fs, device } = made;
      if (how === 'reset') {
        board.reset();
      } else {
        loadZ80(board, haltProgram());
      }
      expect(device.getState()).toMatchObject(INITIAL_DEVICE);
      expect(device.getState().counters.discardedTransfers).toBe(1);
      expect(fs.handles()).toEqual([]);
      expect(fs.readFile('/f.txt')).toMatchObject({ ok: true });
    }
  });

  it('OTIR の途中の、RESET のコマンド（プログラムから）', () => {
    const made = lrexosMachine();
    const { board, device } = made;
    // 5 バイト送ってから RESET、続けて GET_VERSION。
    const program = new Z80Program().otir(SOURCE_AT, 5).command(CMD.RESET).command(CMD.GET_VERSION).halt();
    loadZ80(board, program, [{ address: SOURCE_AT, bytes: pattern(5) }]);
    expect(runBatch(board, { maxSteps: 100 }).stopReason).toBe('halted');
    expect(registers(board.io)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 1 });
    expect(device.getState().counters).toEqual({
      commands: 2,
      protocolViolations: 0,
      internalErrors: 0,
      overreads: 0,
      discardedTransfers: 1,
    });
  });

  it('INIR の途中の、RESET のコマンド（ポートから）: 残りは読めなくなる', () => {
    const made = midInir(3);
    const { board, device, fs } = made;
    expect(command(board.io, CMD.RESET)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
    expect(device.getState().counters.discardedTransfers).toBe(1);
    expect(fs.handles()).toEqual([]);
    expect(board.io.read(0x42)).toBe(0x00);
    expect(device.getState().counters.overreads).toBe(1);
  });

  it('ボードの Reset の順: HostFS のデバイスは、最後（UART・LED・7 セグメントの後）', () => {
    const provider = createFakeProvider();
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    loadZ80(board, haltProgram());
    board.uart.receive([0x41, 0x42]);
    board.leds.write(0x10, 0xFF);
    board.sevenSegment.write(0x12, 0x7F);
    board.io.write(0x43, 5);
    let seen: unknown;
    provider.service.during = (name) => {
      if (name === 'reset') {
        seen = {
          received: board.uart.peekReceived(),
          leds: board.leds.value,
          sevenSegment: board.sevenSegment.getState(),
          // HostFS のデバイスは、まだ初期化の前（サービスの reset() の後に、初期化する）。
          handle: board.io.read(0x43),
          pc: board.cpu.pc,
        };
      }
    };
    board.reset();
    expect(seen).toEqual({
      received: [],
      leds: 0x00,
      sevenSegment: new Board({ mode: 'lrexos' }).sevenSegment.getState(),
      handle: 5,
      pc: board.entry,
    });
    expect(board.io.read(0x43)).toBe(0);
  });

  it('サービスの reset() が例外を投げたら、ボードの Reset は失敗し、「Reset が要る」のまま。直れば、立て直せる', () => {
    const provider = createFakeProvider();
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    loadZ80(board, haltProgram());
    board.io.write(0x43, 4);
    provider.service.answers.reset = () => {
      throw new Error('reset failed');
    };
    expect(() => board.reset()).toThrow('reset failed');
    expect(board.gateState).toBe('reset-required');
    // デバイスのレジスタは、初期化してある。
    expect(board.hostFs?.getState()).toMatchObject(INITIAL_DEVICE);
    expect(() => board.advance()).toThrow(ResetRequiredError);
    provider.service.answers.reset = undefined;
    board.reset();
    expect(board.gateState).toBe('open');
  });
});

describe('ボードが渡す link は、凍っている（S4a-19 の 2）', () => {
  // 検査（`assertHostChange`）が通った後、サービスが木を変える前に、外のコードが動くと、過去の位置で、木が
  // 変わりうる。ボードの link を `Proxy` で包み、関数を、包んだ別の関数として返す形は、言語が断る。

  /** link の関数を包み、本物を呼んだ後で `after` を呼ぶ `Proxy`（検査の答えは、偽らない）。 */
  function wrappingLink(link: HostFsBoardLink, after: (key: string | symbol) => void): HostFsBoardLink {
    return new Proxy(link, {
      get(target, key, receiver): unknown {
        const value: unknown = Reflect.get(target, key, receiver);
        if (typeof value !== 'function') {
          return value;
        }
        return new Proxy(value, {
          apply(inner, thisArg, args: unknown[]): unknown {
            const result: unknown = Reflect.apply(inner as (...given: unknown[]) => unknown, thisArg, args);
            after(key);
            return result;
          },
        });
      },
    });
  }

  it('2 つの関数は、差し替えられない', () => {
    let given: HostFsBoardLink | undefined;
    const fs = createHostFs();
    const board = new Board({
      mode: 'lrexos',
      hostFs: {
        connect(link) {
          given = link;
          return fs.connect(link);
        },
      },
    });
    expect(board.hostFs).toBeDefined();
    if (given === undefined) {
      throw new Error('The provider was not connected');
    }
    expect(Object.isFrozen(given)).toBe(true);
    expect(Object.keys(given).sort()).toEqual(['assertHostChange', 'replaced']);
    const original = given.assertHostChange;
    expect(Reflect.set(given, 'assertHostChange', () => {})).toBe(false);
    expect(Reflect.defineProperty(given, 'replaced', { value: () => {} })).toBe(false);
    expect(Reflect.deleteProperty(given, 'replaced')).toBe(false);
    expect(given.assertHostChange).toBe(original);
  });

  it('関数を、包んだ別の関数として返す Proxy で包んだ link は、使えない（TypeError。木も、ボードも、変わらない）', () => {
    // 2 回目の読みの後の再現（W2-C02）: 検査が通った直後に、履歴を戻す。
    const fs = createHostFs();
    const before = snapshot(fs);
    const holder: { board?: Board } = {};
    let afterCalls = 0;
    const hostFs: HostFsProvider = {
      connect(link) {
        return fs.connect(
          wrappingLink(link, (key) => {
            afterCalls++;
            if (key === 'assertHostChange') {
              holder.board?.history.stepBack();
            }
          }),
        );
      },
    };
    // `src/hostfs/` のサービスは、つなぐときに、2 つの関数を読む。そこで、言語が断る。
    expect(() => {
      holder.board = new Board({ mode: 'lrexos', hostFs });
    }).toThrow(TypeError);
    expect(holder.board).toBeUndefined();
    expect(afterCalls).toBe(0);
    expect(snapshot(fs)).toEqual(before);
    // 使うたびに読むサービスでも、読むところで、同じに断られる。
    let given: HostFsBoardLink | undefined;
    const board = new Board({
      mode: 'lrexos',
      hostFs: {
        connect(link) {
          given = wrappingLink(link, () => afterCalls++);
          return initialFs().connect(link);
        },
      },
    });
    expect(board.hostFs).toBeDefined();
    expect(() => given?.assertHostChange('upload')).toThrow(TypeError);
    expect(() => given?.replaced()).toThrow(TypeError);
    expect(afterCalls).toBe(0);
    expect(board.gateState).toBe('open');
  });

  it('そのまま通す Proxy（空の Proxy）で包んだ link では、検査は、同じに働く', () => {
    const fs = createHostFs();
    const board = new Board({
      mode: 'lrexos',
      hostFs: {
        connect(link) {
          return fs.connect(new Proxy(link, {}));
        },
      },
    });
    loadZ80(board, new Z80Program().out(0x10, 0x55).halt());
    board.step();
    board.step();
    expect(fs.writeFile('/x', utf8('a'))).toEqual({ ok: true, value: undefined });
    expect(board.history.stepBack()).toBe(true);
    expect(() => fs.writeFile('/x', utf8('b'))).toThrow(PastPositionError);
    expect(() => fs.importImage(utf8(OTHER_IMAGE))).toThrow(PastPositionError);
    const content = fs.readFile('/x');
    expect(content.ok && textOf(content.value)).toBe('a');
    expect(board.gateState).toBe('past');
    expect(board.history.length).toBe(2);
  });
});
