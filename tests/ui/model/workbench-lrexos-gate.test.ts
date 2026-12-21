import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import {
  LREXOS_HISTORY_CAPACITY,
  LREXOS_SPEED_ID,
  Workbench,
} from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import type { LrexosKit } from '../../../src/ui/model/lrexos-kit';
import { FakeClock } from '../../helpers/fake-clock';
import { WC, utf8 } from '../../helpers/host-fs';
import { CMD, INITIAL_IMAGE, Z80Program, initialFs } from '../../helpers/host-fs-device';
import {
  FAILING_REDO,
  FAILING_UNDO,
  haltBytes,
  ledBytes,
  loopBytes,
  lrexosBench,
  plantChange,
  programImage,
} from '../../helpers/lrexos-workbench';
import type { LrexosBench } from '../../helpers/lrexos-workbench';

// lrexos モードの Workbench: 作り方、門の状態と入口ごとの扱い、実行の失敗（docs/architecture.md S4b-4 (a)〜(d)・
// S4b-9 (a)）。要件: Stage 4b の Z-08（lrexos モードの画面）・BOOT-05（Reset）・HIS-05、Stage 4a の門の約束。
// OS の代わりに、小さなプログラムを置く（tests/helpers/lrexos-workbench.ts）。本物の LrexOS は
// workbench-lrexos-os.test.ts が見る。

let errors: MockInstance<(...data: unknown[]) => void>;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  errors.mockRestore();
});

/** コンソールに出た例外の文（出た順）。 */
function logged(): string[] {
  return errors.mock.calls.map(([error]) => (error instanceof Error ? error.message : String(error)));
}

function snap(bench: LrexosBench): WorkbenchSnapshot {
  return bench.workbench.getSnapshot();
}

/** `count` 命令を Step で進めた（記録が `count` 個ある）ベンチ。 */
function stepped(count = 3, os = programImage(loopBytes())): LrexosBench {
  const bench = lrexosBench(os);
  for (let step = 0; step < count; step++) {
    bench.workbench.step();
  }
  expect(snap(bench).history.length).toBe(count);
  return bench;
}

/** 過去の位置（3 つのうちの 2）を見ているベンチ。 */
function inPast(): LrexosBench {
  const bench = stepped();
  bench.workbench.stepBack();
  expect(snap(bench).gate).toBe('past');
  return bench;
}

/** 記録の再生に失敗して、門が「Reset が要る」になったベンチ（コンソールの記録は消してある）。 */
function failedBench(): LrexosBench {
  const bench = stepped();
  plantChange(bench.workbench, FAILING_UNDO);
  bench.workbench.stepBack();
  expect(snap(bench).gate).toBe('reset-required');
  errors.mockClear();
  return bench;
}

/** 連続実行中のベンチ（1 フレーム進めた。止まらないプログラム）。 */
function runningBench(): LrexosBench {
  const bench = stepped();
  bench.workbench.run();
  bench.clock.frame();
  expect(snap(bench).running).toBe(true);
  return bench;
}

describe('作ったとき（S4b-4 (a)）', () => {
  it('lrexos モードのボードに OS を置き、入口から、止まったまま始める', () => {
    const bench = lrexosBench();
    const { workbench, fs } = bench;
    const snapshot = snap(bench);
    expect(workbench.board.mode).toBe('lrexos');
    expect(snapshot.mode).toBe('lrexos');
    expect(snapshot.cpu.PC).toBe(0x0100);
    expect(workbench.board.memory.peek(0x0104)).toBe(0x18);
    expect(snapshot.running).toBe(false);
    expect(workbench.board.cpuRunning).toBe(false);
    expect(bench.clock.pendingCount).toBe(0);
    expect(snapshot.stop).toBeUndefined();
    expect(snapshot.lastStep).toBeUndefined();
    expect(snapshot.gate).toBe('open');
    expect(snapshot.inputBlocked).toBeUndefined();
    expect(snapshot.disks).toEqual([]);
    expect(snapshot.program).toBeUndefined();
    expect(snapshot.files).toEqual({
      origin: { kind: 'initial' },
      revision: fs.revision(),
      changes: 'none',
      uploadRefusal: undefined,
      replaceRefusal: undefined,
    });
    expect(Object.isFrozen(snapshot.files)).toBe(true);
  });

  it('速度は 4 MHz、履歴の容量は 500,000（core の既定は変えない）', () => {
    const bench = lrexosBench();
    expect(LREXOS_SPEED_ID).toBe('4mhz');
    expect(LREXOS_HISTORY_CAPACITY).toBe(500_000);
    expect(snap(bench).speedId).toBe('4mhz');
    expect(snap(bench).history).toEqual({ recording: true, capacity: 500_000, length: 0, position: 0 });
    const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect(standard.getSnapshot().history.capacity).toBe(10_000);
  });

  it('cpm と lrexos は、一緒には渡せない。cpmFiles も渡せない', () => {
    const { kit } = lrexosBench();
    const cpm = buildCpmKit(CPM_PARTS);
    expect(
      () => new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm, lrexos: kit }),
    ).toThrow('Workbench: cpm and lrexos cannot be used together');
    const fresh: LrexosKit = {
      os: programImage(loopBytes()),
      version: '0.0.0',
      createHostFs: () => initialFs(),
      createInitialImage: () => utf8(INITIAL_IMAGE),
    };
    expect(
      () =>
        new Workbench({
          clock: new FakeClock(),
          assembler: createAsm80Adapter(),
          lrexos: fresh,
          cpmFiles: [{ name: 'A.COM', data: new Uint8Array(1) }],
        }),
    ).toThrow('Workbench: cpmFiles needs the CP/M kit (cpm)');
  });

  it('標準モードだけの操作は、例外（lrexos モードの文）', async () => {
    const { workbench } = lrexosBench();
    const message = (operation: string) => `Workbench.${operation} is not available in lrexos mode`;
    expect(() => workbench.setSource('NOP')).toThrow(message('setSource'));
    await expect(workbench.assemble()).rejects.toThrow(message('loadSource'));
    await expect(workbench.loadSource('NOP')).rejects.toThrow(message('loadSource'));
    await expect(workbench.loadPreset('NOP')).rejects.toThrow(message('loadPreset'));
    await expect(workbench.assembleCom()).rejects.toThrow(message('assembleCom'));
    expect(() => workbench.loadHex('a.hex', ':00000001FF\n')).toThrow(message('loadHex'));
  });

  it('ディスクの操作は、CP/M モードだけのまま', () => {
    const { workbench } = lrexosBench();
    const message = (operation: string) => `Workbench.${operation} is only available in CP/M mode`;
    expect(() => workbench.readDisk(0)).toThrow(message('readDisk'));
    expect(() => workbench.readDiskFile(0, 'A')).toThrow(message('readDiskFile'));
    expect(() => workbench.loadDiskImage(0, 'a.img', new Uint8Array(0))).toThrow(message('loadDiskImage'));
    expect(() => workbench.resetDisk(0, 'blank')).toThrow(message('resetDisk'));
    expect(() => workbench.addDiskFile(0, 'A', new Uint8Array(0))).toThrow(message('addDiskFile'));
    expect(() => workbench.saveDiskImage(0)).toThrow(message('saveDiskImage'));
  });

  it('ファイルの操作と Ctrl+D は、lrexos モードだけ（標準・CP/M モードで呼ぶと例外）', () => {
    const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const cpm = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: buildCpmKit(CPM_PARTS) });
    for (const workbench of [standard, cpm]) {
      const message = (operation: string) => `Workbench.${operation} is only available in lrexos mode`;
      expect(() => workbench.listFiles('/')).toThrow(message('listFiles'));
      expect(() => workbench.downloadFile('/a', () => undefined)).toThrow(message('downloadFile'));
      expect(() => workbench.exportFs(() => undefined)).toThrow(message('exportFs'));
      expect(() => workbench.uploadFile('/a', new Uint8Array(1))).toThrow(message('uploadFile'));
      expect(() => workbench.importFs('a.json', new Uint8Array(1))).toThrow(message('importFs'));
      expect(() => workbench.resetFs()).toThrow(message('resetFs'));
      expect(() => workbench.sendEndOfFile()).toThrow(message('sendEndOfFile'));
      const snapshot = workbench.getSnapshot();
      expect(snapshot.gate).toBe('open');
      expect(snapshot.files).toBeUndefined();
    }
  });

  it('ゲストの状態を変えない操作（速度・ブレークポイント・Watchpoint・表示・ターミナル）は、そのまま使える', () => {
    const bench = lrexosBench();
    const { workbench } = bench;
    workbench.setSpeed('max');
    workbench.toggleBreakpoint(0x0102);
    expect(workbench.toggleBreakpointAtLine(1)).toBe(false);
    expect(workbench.addWatchpoint({ kind: 'io', direction: 'out', port: 0x10 })).toBe('added');
    workbench.showEditor();
    workbench.showHex();
    workbench.setTerminalSettings({ localEcho: true });
    workbench.clearTerminal();
    const snapshot = snap(bench);
    expect(snapshot.speedId).toBe('max');
    expect([...snapshot.breakpoints]).toEqual([0x0102]);
    expect(snapshot.watchpoints).toHaveLength(1);
    expect(snapshot.terminalSettings.localEcho).toBe(true);
  });
});

describe('門の状態と、入力を受けない理由（S4b-4 (c)）', () => {
  it('最新の位置: 門は開、入力を受ける。過去の位置: past。「Reset が要る」: reset-required', () => {
    const latest = stepped();
    expect([snap(latest).gate, snap(latest).inputBlocked]).toEqual(['open', undefined]);
    const past = inPast();
    expect([snap(past).gate, snap(past).inputBlocked]).toEqual(['past', 'past']);
    const failed = failedBench();
    expect([snap(failed).gate, snap(failed).inputBlocked]).toEqual(['reset-required', 'reset-required']);
    const running = runningBench();
    expect([snap(running).gate, snap(running).inputBlocked]).toEqual(['open', undefined]);
  });

  it('標準モードの門は、過去の位置でも開。入力を受けない理由は past', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect((await workbench.loadSource('NOP\nNOP\nNOP')).status).toBe('loaded');
    workbench.step();
    workbench.step();
    workbench.stepBack();
    expect(workbench.getSnapshot().gate).toBe('open');
    expect(workbench.getSnapshot().inputBlocked).toBe('past');
    workbench.goToLatest();
    expect(workbench.getSnapshot().inputBlocked).toBeUndefined();
  });
});

describe('入口ごとの扱い: 過去の位置', () => {
  it('step は、記録を 1 つ当てる（実行し直さない）', () => {
    const bench = inPast();
    bench.workbench.step();
    expect(snap(bench).history.position).toBe(3);
    expect(snap(bench).history.length).toBe(3);
    expect(snap(bench).gate).toBe('open');
  });

  it('run は、記録を当て、最新の位置に着いたら、ふつうに実行する', () => {
    const bench = inPast();
    bench.workbench.run();
    expect(bench.workbench.board.cpuRunning).toBe(true);
    bench.clock.frame();
    expect(snap(bench).history.position).toBe(3);
    bench.clock.frame();
    expect(snap(bench).history.length).toBeGreaterThan(3);
    expect(snap(bench).history.position).toBe(snap(bench).history.length);
    expect(snap(bench).running).toBe(true);
  });

  it('stepBack・seekHistory・goToLatest・searchHistory は、記録の中を移る', () => {
    const bench = inPast();
    const { workbench } = bench;
    workbench.stepBack();
    expect(snap(bench).history.position).toBe(1);
    workbench.seekHistory(0);
    expect(snap(bench).history.position).toBe(0);
    expect(workbench.searchHistory({ kind: 'pc', address: 0x0101 }, 'forward')).toBe('moved');
    expect(snap(bench).history.position).toBe(2);
    expect(workbench.searchHistory({ kind: 'pc', address: 0x0200 }, 'forward')).toBe('notFound');
    workbench.goToLatest();
    expect(snap(bench).history.position).toBe(3);
    expect(snap(bench).gate).toBe('open');
  });

  it('範囲の外の位置は、例外（失敗の扱いにしない）', () => {
    const bench = inPast();
    expect(() => bench.workbench.seekHistory(4)).toThrow(RangeError);
    expect(() => bench.workbench.seekHistory(1.5)).toThrow(RangeError);
    expect(snap(bench).gate).toBe('past');
    expect(snap(bench).stop).toBeUndefined();
    expect(errors).not.toHaveBeenCalled();
  });

  it('setHistoryRecording は、最新の位置へ戻してから切り替える', () => {
    const bench = inPast();
    bench.workbench.setHistoryRecording(false);
    expect(snap(bench).history).toMatchObject({ recording: false, length: 0, position: 0 });
    expect(snap(bench).gate).toBe('open');
    expect(bench.workbench.board.cpu.pc).toBe(0x0103);
  });

  it('reset は、最新の位置へ戻してから、OS を置き直す', () => {
    const bench = inPast();
    bench.workbench.reset();
    expect(snap(bench).gate).toBe('open');
    expect(snap(bench).cpu.PC).toBe(0x0100);
    expect(snap(bench).history.length).toBe(0);
  });

  it('入力（DIP スイッチ・ターミナル・Break・Ctrl+D）は断る。DIP スイッチの番号は検査しない（今のとおり）', () => {
    const bench = inPast();
    const { workbench } = bench;
    const before = snap(bench);
    workbench.toggleDipSwitch(0);
    workbench.toggleDipSwitch(8);
    expect(workbench.typeText('ab')).toEqual({ sent: 0, dropped: 0, skipped: 0, refused: true });
    expect(workbench.sendBreak()).toBe(false);
    expect(workbench.sendEndOfFile()).toEqual({ sent: 0, dropped: 0, skipped: 0, refused: true });
    expect(snap(bench)).toBe(before);
    expect(workbench.board.uart.getState().rxCount).toBe(0);
  });
});

describe('入口ごとの扱い: 「Reset が要る」', () => {
  it('step・run・stepBack・goToLatest・setHistoryRecording は、何もしない（知らせもしない）', () => {
    const bench = failedBench();
    const { workbench } = bench;
    const before = snap(bench);
    workbench.step();
    workbench.run();
    workbench.stepBack();
    workbench.goToLatest();
    workbench.seekHistory(0);
    workbench.setHistoryRecording(false);
    workbench.pause();
    expect(snap(bench)).toBe(before);
    expect(bench.clock.pendingCount).toBe(0);
    expect(workbench.board.cpuRunning).toBe(false);
    expect(snap(bench).history.recording).toBe(true);
    expect(errors).not.toHaveBeenCalled();
  });

  it('HALT で止まっていても、step・run は、止まった理由を書き換えない', () => {
    const bench = stepped(5, programImage(haltBytes(4)));
    expect(snap(bench).stop?.cause).toBe('halted');
    plantChange(bench.workbench, FAILING_UNDO);
    bench.workbench.stepBack();
    expect(snap(bench).stop?.cause).toBe('failed');
    bench.workbench.step();
    bench.workbench.run();
    expect(snap(bench).stop?.cause).toBe('failed');
  });

  it('searchHistory は使えない（条件の誤りは、今のとおり例外）', () => {
    const bench = failedBench();
    expect(bench.workbench.searchHistory({ kind: 'pc', address: 0x0100 }, 'backward')).toBe('unavailable');
    expect(() => bench.workbench.searchHistory({ kind: 'pc', address: 0x10000 }, 'backward')).toThrow(RangeError);
    expect(() =>
      bench.workbench.searchHistory({ kind: 'pc', address: 0 }, 'up' as unknown as 'forward'),
    ).toThrow(RangeError);
  });

  it('seekHistory: 今の位置（0）は何もしない。範囲の外は、例外のまま（失敗の扱いにしない）', () => {
    const bench = failedBench();
    const before = snap(bench);
    bench.workbench.seekHistory(0);
    expect(snap(bench)).toBe(before);
    expect(() => bench.workbench.seekHistory(1)).toThrow(RangeError);
    expect(() => bench.workbench.seekHistory(-1)).toThrow(RangeError);
    expect(snap(bench)).toBe(before);
    expect(errors).not.toHaveBeenCalled();
  });

  it('入力は断る。DIP スイッチの番号は検査する（今ある確かめの後ろ）', () => {
    const bench = failedBench();
    const { workbench } = bench;
    const before = snap(bench);
    const dip = workbench.board.dip.value;
    workbench.toggleDipSwitch(0);
    expect(workbench.board.dip.value).toBe(dip);
    expect(() => workbench.toggleDipSwitch(8)).toThrow('DIP switch number must be an integer in 0-7: 8');
    expect(workbench.typeText('ab').refused).toBe(true);
    expect(workbench.sendBreak()).toBe(false);
    expect(workbench.sendEndOfFile().refused).toBe(true);
    expect(snap(bench)).toBe(before);
  });

  it('reset で立て直す（門が開き、止まった理由が消え、入口から始める）', () => {
    const bench = failedBench();
    bench.workbench.reset();
    const snapshot = snap(bench);
    expect(snapshot.gate).toBe('open');
    expect(snapshot.inputBlocked).toBeUndefined();
    expect(snapshot.stop).toBeUndefined();
    expect(snapshot.cpu.PC).toBe(0x0100);
    expect(snapshot.history.length).toBe(0);
    bench.workbench.step();
    expect(snap(bench).lastStep?.pc).toBe(0x0100);
  });
});

describe('入口ごとの扱い: 連続実行中', () => {
  it('step・stepBack・seekHistory・goToLatest・setHistoryRecording は、何もしない。searchHistory は使えない', () => {
    const bench = runningBench();
    const { workbench } = bench;
    const before = snap(bench);
    workbench.step();
    workbench.stepBack();
    workbench.seekHistory(0);
    workbench.seekHistory(999);
    workbench.goToLatest();
    workbench.setHistoryRecording(false);
    workbench.run();
    expect(snap(bench)).toBe(before);
    expect(workbench.searchHistory({ kind: 'pc', address: 0x0100 }, 'backward')).toBe('unavailable');
    expect(() => workbench.searchHistory({ kind: 'pc', address: -1 }, 'backward')).toThrow(RangeError);
  });

  it('入力は、最新の位置で門が開なので、受ける', () => {
    const bench = runningBench();
    const { workbench } = bench;
    workbench.toggleDipSwitch(3);
    expect(workbench.board.dip.value & 0x08).toBe(0x08);
    expect(workbench.typeText('a')).toEqual({ sent: 1, dropped: 0, skipped: 0, refused: false });
    expect(workbench.sendBreak()).toBe(true);
    expect(workbench.sendEndOfFile()).toEqual({ sent: 1, dropped: 0, skipped: 0, refused: false });
  });

  it('pause は止め、CPU の実行中の申告を下ろす', () => {
    const bench = runningBench();
    expect(bench.workbench.board.cpuRunning).toBe(true);
    bench.workbench.pause();
    expect(snap(bench).running).toBe(false);
    expect(snap(bench).stop?.cause).toBe('paused');
    expect(bench.workbench.board.cpuRunning).toBe(false);
  });

  it('reset は止めて、OS を置き直す（申告も下ろす）', () => {
    const bench = runningBench();
    bench.workbench.reset();
    expect(snap(bench).running).toBe(false);
    expect(bench.workbench.board.cpuRunning).toBe(false);
    expect(snap(bench).cpu.PC).toBe(0x0100);
    expect(snap(bench).history.length).toBe(0);
    expect(bench.clock.pendingCount).toBe(0);
  });

  it('dispose は止め、申告を下ろし、知らせ先を外す', () => {
    const bench = runningBench();
    const listener = vi.fn();
    bench.workbench.subscribe(listener);
    bench.workbench.dispose();
    expect(bench.workbench.board.cpuRunning).toBe(false);
    expect(bench.clock.pendingCount).toBe(0);
    expect(listener).not.toHaveBeenCalled();
    // 外した後は、操作しても知らせない（4B7-m01）。
    const recorded = snap(bench).history.length;
    bench.workbench.step();
    bench.workbench.clearTerminal();
    bench.workbench.uploadFile('/a', utf8('a'));
    expect(listener).not.toHaveBeenCalled();
    expect(snap(bench).history.length).toBe(recorded + 1);
  });
});

describe('キー（setKey・releaseAllKeys）は、lrexos モードでは、いつも何もしない', () => {
  it.each([
    ['最新の位置', stepped],
    ['過去の位置', inPast],
    ['「Reset が要る」', failedBench],
    ['連続実行中', runningBench],
  ] as const)('%s: キーも保留も変えず、知らせない。引数も見ない', (_label, make) => {
    const bench = make();
    const { workbench } = bench;
    const before = snap(bench);
    const keys = workbench.board.keys.value;
    workbench.setKey(0, true);
    workbench.setKey(1, false);
    workbench.setKey(99, true);
    workbench.releaseAllKeys();
    expect(workbench.board.keys.value).toBe(keys);
    expect(snap(bench)).toBe(before);
    expect((workbench as unknown as { pendingKeyRelease: number }).pendingKeyRelease).toBe(0);
  });

  it('保留があっても、門が開でなければ、離さない（applyPendingKeyRelease の門の確かめ）', () => {
    const bench = failedBench();
    const { workbench } = bench;
    // 保留は、lrexos モードの公開の入口からは作れない。テストの中だけ、private を破って置く。
    (workbench as unknown as { pendingKeyRelease: number }).pendingKeyRelease = 0xFF;
    workbench.clearTerminal();
    expect((workbench as unknown as { pendingKeyRelease: number }).pendingKeyRelease).toBe(0xFF);
    expect(snap(bench).gate).toBe('reset-required');
  });
});

describe('実行の失敗（S4b-4 (d)）: 記録の再生の失敗', () => {
  /** 失敗の後の写し: 「Reset が要る」・止まった理由 failed・直前の命令と演出が無い・履歴は空。 */
  function expectFailed(bench: LrexosBench, message: string): void {
    const snapshot = snap(bench);
    expect(snapshot.gate).toBe('reset-required');
    expect(snapshot.inputBlocked).toBe('reset-required');
    expect(snapshot.stop?.cause).toBe('failed');
    expect(snapshot.stop?.address).toBe(bench.workbench.board.cpu.pc);
    expect(snapshot.lastStep).toBeUndefined();
    expect(snapshot.effect).toBeUndefined();
    expect(snapshot.running).toBe(false);
    expect(snapshot.history.length).toBe(0);
    expect(bench.workbench.board.cpuRunning).toBe(false);
    expect(logged()).toEqual([message]);
  }

  it('stepBack', () => {
    const bench = stepped();
    plantChange(bench.workbench, FAILING_UNDO);
    const listener = vi.fn();
    bench.workbench.subscribe(listener);
    bench.workbench.stepBack();
    expectFailed(bench, 'undo failed');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('seekHistory', () => {
    const bench = stepped();
    plantChange(bench.workbench, FAILING_UNDO);
    bench.workbench.seekHistory(0);
    expectFailed(bench, 'undo failed');
  });

  it('goToLatest（最新へ向かう再生）', () => {
    const bench = stepped();
    plantChange(bench.workbench, FAILING_REDO);
    bench.workbench.stepBack();
    expect(snap(bench).gate).toBe('past');
    bench.workbench.goToLatest();
    expectFailed(bench, 'redo failed');
  });

  it('searchHistory は、失敗の扱いに入り、unavailable を返す', () => {
    const bench = stepped();
    plantChange(bench.workbench, FAILING_UNDO);
    expect(bench.workbench.searchHistory({ kind: 'pc', address: 0x0100 }, 'backward')).toBe('unavailable');
    expectFailed(bench, 'undo failed');
  });

  it('過去の位置の step（記録を当てる）', () => {
    const bench = stepped();
    plantChange(bench.workbench, FAILING_REDO);
    bench.workbench.stepBack();
    bench.workbench.step();
    expectFailed(bench, 'redo failed');
  });

  it('過去の位置の run（連続実行のフレームの中の再生）', () => {
    const bench = stepped();
    plantChange(bench.workbench, FAILING_REDO);
    bench.workbench.stepBack();
    bench.workbench.run();
    expect(bench.workbench.board.cpuRunning).toBe(true);
    const listener = vi.fn();
    bench.workbench.subscribe(listener);
    bench.clock.frame();
    expectFailed(bench, 'redo failed');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(bench.clock.pendingCount).toBe(0);
  });

  it('setHistoryRecording: 最新へ戻す再生が失敗したら、切り替えない', () => {
    const bench = stepped();
    plantChange(bench.workbench, FAILING_REDO);
    bench.workbench.stepBack();
    bench.workbench.setHistoryRecording(false);
    expectFailed(bench, 'redo failed');
    expect(snap(bench).history.recording).toBe(true);
  });

  it('reset: 最新へ戻す再生が失敗しても、続けて立て直す（例外はコンソールに出す）', () => {
    const bench = stepped();
    plantChange(bench.workbench, FAILING_REDO);
    bench.workbench.stepBack();
    bench.workbench.reset();
    const snapshot = snap(bench);
    expect(snapshot.gate).toBe('open');
    expect(snapshot.stop).toBeUndefined();
    expect(snapshot.cpu.PC).toBe(0x0100);
    expect(logged()).toEqual(['redo failed']);
  });
});

describe('実行の失敗: 命令の実行の途中の例外（バスの誤り）', () => {
  /** LED に出すプログラムで、LED の `write` が投げるようにしたベンチ。 */
  function brokenLeds(): { bench: LrexosBench; restore: () => void } {
    const bench = lrexosBench(programImage(ledBytes([0x01, 0x02])));
    const spy = vi.spyOn(bench.workbench.board.leds, 'write').mockImplementation(() => {
      throw new Error('device failed');
    });
    return { bench, restore: () => spy.mockRestore() };
  }

  it('step: 「Reset が要る」・failed・直前の命令が無い。Reset で立て直す', () => {
    const { bench, restore } = brokenLeds();
    bench.workbench.step();
    bench.workbench.step();
    restore();
    const snapshot = snap(bench);
    expect(snapshot.gate).toBe('reset-required');
    expect(snapshot.stop?.cause).toBe('failed');
    expect(snapshot.lastStep).toBeUndefined();
    expect(logged()).toEqual(['device failed']);
    bench.workbench.reset();
    expect(snap(bench).gate).toBe('open');
    bench.workbench.step();
    bench.workbench.step();
    expect(bench.workbench.board.leds.value).toBe(0x01);
  });

  it('連続実行のフレーム: 止まり、申告を下ろし、failed を知らせる', () => {
    const { bench, restore } = brokenLeds();
    bench.workbench.run();
    bench.clock.frame();
    bench.clock.frame();
    restore();
    const snapshot = snap(bench);
    expect(snapshot.running).toBe(false);
    expect(snapshot.gate).toBe('reset-required');
    expect(snapshot.stop?.cause).toBe('failed');
    expect(bench.workbench.board.cpuRunning).toBe(false);
    expect(logged()).toEqual(['device failed']);
  });

  it('Workbench を通さずに FS を替えても（門は「Reset が要る」）、写しに古い命令と演出を出さない', () => {
    const bench = lrexosBench(programImage(ledBytes([0x01])));
    bench.workbench.step();
    bench.workbench.step();
    expect(snap(bench).lastStep).toBeDefined();
    expect(snap(bench).effect).toBeDefined();
    // ホストの側の置き換え（core の `replaced()` が、門を「Reset が要る」にする。Workbench は知らない）。
    expect(bench.fs.importImage(utf8(INITIAL_IMAGE)).ok).toBe(true);
    bench.workbench.clearTerminal();
    const snapshot = snap(bench);
    expect(snapshot.gate).toBe('reset-required');
    expect(snapshot.lastStep).toBeUndefined();
    expect(snapshot.effect).toBeUndefined();
    // Reset で立て直すと、また命令を出す。
    bench.workbench.reset();
    bench.workbench.step();
    expect(snap(bench).lastStep).toBeDefined();
  });

  it('門が開のままの例外（作りの誤り）は、そのまま投げる（step）', () => {
    const bench = lrexosBench();
    const spy = vi.spyOn(bench.workbench.board, 'step').mockImplementation(() => {
      throw new Error('plain');
    });
    expect(() => bench.workbench.step()).toThrow('plain');
    spy.mockRestore();
    expect(snap(bench).gate).toBe('open');
    expect(snap(bench).stop).toBeUndefined();
    expect(errors).not.toHaveBeenCalled();
  });

  it('門が開のままの例外は、連続実行のフレームからも、そのまま投げる（止まり、申告は下りる）', () => {
    const bench = lrexosBench();
    bench.workbench.toggleBreakpoint(0x0200);
    const { breakpoints } = snap(bench);
    // 最初のフレームは 1 命令（0x0100 の NOP）。写しの直前の命令は、それになる。
    bench.workbench.run();
    bench.clock.frame();
    const before = bench.workbench.board.totalSteps;
    expect(before).toBe(1);
    const earlier = snap(bench).lastStep;
    expect(earlier?.pc).toBe(0x0100);
    // 命令と命令の間に読む、ブレークポイントの集合が投げる（core は、門を閉じない）。次のフレームで、何回かは答え、
    // 命令を進めてから投げる（直前の命令が、そのフレームで変わったことを確かめるため。4B8-M01）。
    let reads = 0;
    vi.spyOn(breakpoints as Set<number>, 'has').mockImplementation(() => {
      reads += 1;
      if (reads > 5) {
        throw new Error('plain');
      }
      return false;
    });
    const seen: boolean[] = [];
    const listener = vi.fn(() => {
      seen.push(bench.workbench.getSnapshot().running);
    });
    bench.workbench.subscribe(listener);
    expect(() => bench.clock.frame()).toThrow('plain');
    expect(seen).toEqual([false]);
    expect(snap(bench).gate).toBe('open');
    expect(bench.workbench.board.cpuRunning).toBe(false);
    expect(bench.clock.pendingCount).toBe(0);
    expect(errors).not.toHaveBeenCalled();
    // 止まった写しを知らせてから投げた（失敗の扱いではない。4B7-M01）。
    expect(listener).toHaveBeenCalledTimes(1);
    const snapshot = snap(bench);
    expect(snapshot.running).toBe(false);
    expect(snapshot.stop).toBeUndefined();
    // そのフレームで進めた命令が、写しに出ている（前のフレームの直前の命令を残さない）。
    expect(bench.workbench.board.totalSteps).toBeGreaterThan(before);
    expect(snapshot.totalSteps).toBe(bench.workbench.board.totalSteps);
    expect(bench.workbench.board.lastStep).not.toEqual(earlier);
    expect(snapshot.lastStep).toEqual(bench.workbench.board.lastStep);
    expect(snapshot.files?.uploadRefusal).toBeUndefined();
    // Pause は要らない。そのまま、また Run できる。
    vi.restoreAllMocks();
    errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    bench.workbench.run();
    expect(snap(bench).running).toBe(true);
  });
});

describe('実行の失敗: 立て直し（loadProgram）の失敗', () => {
  it('サービスの reset が投げると、Reset でも「Reset が要る」のまま（failed）。もう一度の Reset で立て直す', () => {
    const bench = failedBench();
    bench.hooks.guest.reset = () => {
      throw new Error('service reset failed');
    };
    bench.workbench.reset();
    expect(snap(bench).gate).toBe('reset-required');
    expect(snap(bench).stop?.cause).toBe('failed');
    expect(logged()).toEqual(['service reset failed']);
    delete (bench.hooks.guest as { reset?: unknown }).reset;
    bench.workbench.reset();
    expect(snap(bench).gate).toBe('open');
    expect(snap(bench).stop).toBeUndefined();
  });

  it('門が開いているときの Reset でも、サービスの reset が投げれば、「Reset が要る」になる', () => {
    const bench = stepped();
    bench.hooks.guest.reset = () => {
      throw new Error('service reset failed');
    };
    bench.workbench.reset();
    expect(snap(bench).gate).toBe('reset-required');
    expect(snap(bench).stop?.cause).toBe('failed');
    expect(snap(bench).lastStep).toBeUndefined();
  });
});

describe('ゲストのコマンドの途中のサービスの例外（4B1-M01）', () => {
  it('ゲストへの INTERNAL の誤りになり、failed にならない（門は開のまま、プログラムは続く）', () => {
    // /a を作って開き、1 バイトを書き、状態とエラーを 0x2000・0x2001 に置いて、HALT。
    const PATH_AT = 0x3000;
    const DATA_AT = 0x3100;
    const path = utf8('/a');
    const program = new Z80Program()
      .length(path.length)
      .otir(PATH_AT, path.length)
      .argument(WC)
      .command(CMD.OPEN)
      .length(1)
      .otir(DATA_AT, 1)
      .handle(0)
      .command(CMD.WRITE)
      .inTo(0x40, 0x2000)
      .inTo(0x41, 0x2001)
      .halt();
    const bench = lrexosBench(
      programImage(program.build(), [
        { address: PATH_AT, bytes: path },
        { address: DATA_AT, bytes: [0x41] },
      ]),
    );
    bench.hooks.guest.write = () => {
      throw new Error('service write failed');
    };
    bench.workbench.run();
    bench.clock.frames(3);
    const snapshot = snap(bench);
    expect(snapshot.stop?.cause).toBe('halted');
    expect(snapshot.gate).toBe('open');
    // 状態は誤り、誤りの番号は INTERNAL。
    expect(bench.workbench.board.memory.peek(0x2000)).not.toBe(0);
    expect(bench.workbench.board.memory.peek(0x2001)).not.toBe(0);
    expect(bench.workbench.board.hostFs?.getState().counters.internalErrors).toBe(1);
  });
});

describe('次のフレームの予約の失敗', () => {
  it('申告を下ろし、止まった写しを、その場で知らせてから、例外を投げる', () => {
    const bench = stepped();
    const { workbench, clock } = bench;
    workbench.run();
    const listener = vi.fn(() => {
      expect(workbench.getSnapshot().running).toBe(false);
    });
    workbench.subscribe(listener);
    vi.spyOn(clock, 'requestFrame').mockImplementation(() => {
      throw new Error('no frames');
    });
    expect(() => clock.frame()).toThrow('no frames');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(snap(bench).running).toBe(false);
    expect(workbench.board.cpuRunning).toBe(false);
    // 直前の命令は、ボードが知っている今の値（そのフレームで実行した命令）。
    expect(snap(bench).lastStep).toEqual(workbench.board.lastStep);
    expect(snap(bench).effect).toBeUndefined();
  });

  it('Run の始めの予約が投げても、同じ（run から例外が出る）', () => {
    const bench = stepped();
    vi.spyOn(bench.clock, 'requestFrame').mockImplementation(() => {
      throw new Error('no frames');
    });
    const listener = vi.fn();
    bench.workbench.subscribe(listener);
    expect(() => bench.workbench.run()).toThrow('no frames');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(snap(bench).running).toBe(false);
    expect(bench.workbench.board.cpuRunning).toBe(false);
  });
});

describe('フレームの途中の例外（時計。4B7-C01）', () => {
  it('時計が投げたら、止まった写しを、その場で知らせてから、例外を投げる（申告も下りる）', () => {
    const bench = runningBench();
    const { workbench, clock } = bench;
    const before = workbench.board.totalSteps;
    const listener = vi.fn(() => {
      expect(workbench.getSnapshot().running).toBe(false);
    });
    workbench.subscribe(listener);
    // 4 MHz のフレームは、まとまりごとに時刻を見る。フレームの始めの時刻のほかで投げる。
    let reads = 0;
    vi.spyOn(clock, 'now').mockImplementation(() => {
      reads += 1;
      if (reads > 1) {
        throw new Error('clock failed');
      }
      return 1000;
    });
    expect(() => clock.frame()).toThrow('clock failed');
    expect(listener).toHaveBeenCalledTimes(1);
    const snapshot = snap(bench);
    expect(snapshot.running).toBe(false);
    expect(workbench.board.cpuRunning).toBe(false);
    expect(clock.pendingCount).toBe(0);
    // そのフレームで実行した命令が、写しに出ている（直前の命令は、ボードが知っている今の値）。
    expect(workbench.board.totalSteps).toBeGreaterThan(before);
    expect(snapshot.totalSteps).toBe(workbench.board.totalSteps);
    expect(snapshot.lastStep).toEqual(workbench.board.lastStep);
    expect(snapshot.effect).toBeUndefined();
    expect(snapshot.gate).toBe('open');
    expect(snapshot.stop).toBeUndefined();
    // ファイルの変更は、実行中で断られない。
    expect(snapshot.files?.replaceRefusal).toBeUndefined();
    expect(workbench.resetFs()).toEqual({ status: 'done' });
  });
});

describe('予約の取り消しの失敗（4B7-M02）', () => {
  /** 予約を消さずに投げる、取り消し。 */
  function failCancel(bench: LrexosBench): void {
    vi.spyOn(bench.clock, 'cancelFrame').mockImplementation(() => {
      throw new Error('cancel failed');
    });
  }

  it('Pause: 例外を投げるが、写しは止まり、申告も下りる', () => {
    const bench = runningBench();
    failCancel(bench);
    const listener = vi.fn();
    bench.workbench.subscribe(listener);
    expect(() => bench.workbench.pause()).toThrow('cancel failed');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(snap(bench).running).toBe(false);
    expect(bench.workbench.board.cpuRunning).toBe(false);
    expect(snap(bench).files?.uploadRefusal).toBeUndefined();
  });

  it('Reset: 例外を投げるが、写しは止まり、申告も下りる。置き直しはしない（もう一度押せば置き直す）', () => {
    const bench = runningBench();
    const { workbench } = bench;
    failCancel(bench);
    const before = snap(bench).history.length;
    expect(before).toBeGreaterThan(3);
    const listener = vi.fn();
    workbench.subscribe(listener);
    expect(() => workbench.reset()).toThrow('cancel failed');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(snap(bench).running).toBe(false);
    expect(workbench.board.cpuRunning).toBe(false);
    expect(snap(bench).history.length).toBe(before);
    vi.mocked(bench.clock.cancelFrame).mockRestore();
    workbench.reset();
    expect(snap(bench).gate).toBe('open');
    expect(snap(bench).cpu.PC).toBe(0x0100);
    expect(snap(bench).history.length).toBe(0);
    expect(snap(bench).running).toBe(false);
  });

  it('その後に Run しても、古い予約でフレームが二重にならない', () => {
    const bench = runningBench();
    failCancel(bench);
    expect(() => bench.workbench.pause()).toThrow('cancel failed');
    vi.mocked(bench.clock.cancelFrame).mockRestore();
    expect(bench.clock.pendingCount).toBe(1);
    bench.workbench.run();
    expect(bench.clock.pendingCount).toBe(2);
    bench.clock.frame();
    expect(bench.clock.pendingCount).toBe(1);
    bench.clock.frame();
    expect(bench.clock.pendingCount).toBe(1);
    expect(snap(bench).running).toBe(true);
  });

  it('dispose: 例外を投げても、知らせ先は外れる', () => {
    const bench = runningBench();
    failCancel(bench);
    const listener = vi.fn();
    bench.workbench.subscribe(listener);
    expect(() => bench.workbench.dispose()).toThrow('cancel failed');
    expect(bench.workbench.board.cpuRunning).toBe(false);
    listener.mockClear();
    bench.workbench.step();
    expect(listener).not.toHaveBeenCalled();
  });

  it('dispose: 止まった写しを受けて Run し直す知らせ先がいても、破棄の後に CPU は動かない（4B8-C01）', () => {
    const bench = runningBench();
    const { workbench, clock } = bench;
    failCancel(bench);
    const listener = vi.fn(() => {
      if (!workbench.getSnapshot().running) {
        workbench.run();
      }
    });
    workbench.subscribe(listener);
    expect(() => workbench.dispose()).toThrow('cancel failed');
    // 知らせ先は、止める前に外れている（止める途中の写しは、誰にも届かない）。
    expect(listener).not.toHaveBeenCalled();
    expect(workbench.board.cpuRunning).toBe(false);
    expect(workbench.getSnapshot().running).toBe(false);
    const steps = workbench.board.totalSteps;
    // 取り消せなかった古い予約は残るが、動かない。
    clock.frames(2);
    expect(workbench.board.totalSteps).toBe(steps);
    expect(workbench.board.cpuRunning).toBe(false);
    expect(clock.pendingCount).toBe(0);
  });

  it('知らせ先が投げたら、その例外が出る（取り消しの例外は出ない）。止めることと申告を下ろすことは済んでいる（4B8-m01）', () => {
    const bench = runningBench();
    const { workbench } = bench;
    failCancel(bench);
    workbench.subscribe(() => {
      throw new Error('listener failed');
    });
    expect(() => workbench.pause()).toThrow('listener failed');
    expect(workbench.board.cpuRunning).toBe(false);
    expect(workbench.getSnapshot().running).toBe(false);
  });
});

describe('CPU の実行中の申告（S4b-4 (d)）', () => {
  it('Run で上がり、ブレークポイント・HALT で止まると下りる。単独の Step では上げない', () => {
    const bench = lrexosBench(programImage(haltBytes(6)));
    const { workbench, clock } = bench;
    const seen: boolean[] = [];
    const setCpuRunning = vi.spyOn(workbench.board, 'setCpuRunning');
    workbench.step();
    expect(setCpuRunning).not.toHaveBeenCalled();
    workbench.toggleBreakpoint(0x0103);
    workbench.run();
    seen.push(workbench.board.cpuRunning);
    clock.frames(3);
    expect(snap(bench).stop?.cause).toBe('breakpoint');
    seen.push(workbench.board.cpuRunning);
    workbench.toggleBreakpoint(0x0103);
    workbench.run();
    seen.push(workbench.board.cpuRunning);
    clock.frames(3);
    expect(snap(bench).stop?.cause).toBe('halted');
    seen.push(workbench.board.cpuRunning);
    expect(seen).toEqual([true, false, true, false]);
    expect(setCpuRunning.mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it('実行中は、ファイルの変更が cpu-running で断られる（写しの uploadRefusal・replaceRefusal）', () => {
    const bench = runningBench();
    expect(snap(bench).files).toMatchObject({ uploadRefusal: 'cpu-running', replaceRefusal: 'cpu-running' });
    bench.workbench.pause();
    expect(snap(bench).files).toMatchObject({ uploadRefusal: undefined, replaceRefusal: undefined });
  });
});
