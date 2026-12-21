import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { HostFsChangeError } from '../../../src/core';
import { DEFAULT_FS_IMAGE_NAME, fsImageFileName, lastPathName } from '../../../src/ui/model/files-view';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { WC, textOf, utf8 } from '../../helpers/host-fs';
import { CMD, Z80Program } from '../../helpers/host-fs-device';
import {
  FAILING_UNDO,
  loopBytes,
  lrexosBench,
  plantChange,
  programImage,
} from '../../helpers/lrexos-workbench';
import type { LrexosBench } from '../../helpers/lrexos-workbench';

// lrexos モードの Workbench: ファイルの操作・Export していない変更の印・観察の例外・Ctrl+D・HIS-05 の表
// （docs/architecture.md S4b-4 (e)〜(h)・S4b-9 (a)）。要件: LrexOS の UI-03〜UI-07・HIS-05、Z80-Lens の Stage 4b の
// 「ファイルの操作」「Export していない変更」、TST-02 の 5。

let errors: MockInstance<(...data: unknown[]) => void>;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  errors.mockRestore();
});

function logged(): string[] {
  return errors.mock.calls.map(([error]) => (error instanceof Error ? error.message : String(error)));
}

function snap(bench: LrexosBench): WorkbenchSnapshot {
  return bench.workbench.getSnapshot();
}

function files(bench: LrexosBench): NonNullable<WorkbenchSnapshot['files']> {
  const value = snap(bench).files;
  if (value === undefined) {
    throw new Error('No files in the snapshot');
  }
  return value;
}

/** 別の中身の FS イメージ（/dev と、/etc/motd）。 */
const OTHER_IMAGE = utf8(
  '{"format":"lrexos-fs","version":1,"entries":[' +
    '{"path":"/dev","type":"dir"},{"path":"/etc","type":"dir"},{"path":"/etc/motd","type":"file","content":"aGk="}]}',
);

const PATH_AT = 0x3000;
const DATA_AT = 0x3100;

/** ゲストが `/g.txt` を作って `data` を書き、閉じて、HALT するプログラム。 */
function guestWriteProgram(data: readonly number[]) {
  const path = utf8('/g.txt');
  const program = new Z80Program()
    .length(path.length)
    .otir(PATH_AT, path.length)
    .argument(WC)
    .command(CMD.OPEN)
    .length(data.length)
    .otir(DATA_AT, data.length)
    .handle(0)
    .command(CMD.WRITE)
    .command(CMD.CLOSE)
    .halt();
  return programImage(program.build(), [
    { address: PATH_AT, bytes: path },
    { address: DATA_AT, bytes: data },
  ]);
}

/** ゲストが `/g.txt` を作って開いたまま、跳び続けるプログラム。 */
function guestHoldsOpenProgram() {
  const path = utf8('/g.txt');
  const program = new Z80Program().length(path.length).otir(PATH_AT, path.length).argument(WC).command(CMD.OPEN);
  return programImage([...program.build(), 0x18, 0xFE], [{ address: PATH_AT, bytes: path }]);
}

/** 連続実行で、HALT まで進める。 */
function runToHalt(bench: LrexosBench): void {
  bench.workbench.run();
  bench.clock.frames(5);
  expect(snap(bench).stop?.cause).toBe('halted');
}

/** HostFS の外から見える状態（HIS-05 の「断るときに、変わらないもの」）。 */
function hostState(bench: LrexosBench) {
  const { workbench, fs } = bench;
  const { recording, length, position } = workbench.board.history;
  return {
    image: textOf(fs.exportImage()),
    handles: fs.handles(),
    device: workbench.board.hostFs?.getState(),
    history: { recording, length, position },
    revision: fs.revision(),
  };
}

describe('一覧（listFiles）', () => {
  it('ディレクトリの中（サービスの順）。誤りは値で返る。パスが文字列でなければ例外', () => {
    const bench = lrexosBench();
    expect(bench.fs.writeFile('/b.txt', utf8('bb')).ok).toBe(true);
    expect(bench.workbench.listFiles('/')).toEqual({
      ok: true,
      value: [
        { name: 'b.txt', kind: 'file', size: 2 },
        { name: 'dev', kind: 'directory', size: 0 },
      ],
    });
    expect(bench.workbench.listFiles('/none')).toEqual({ ok: false, error: 'not-found' });
    expect(bench.workbench.listFiles('/b.txt')).toEqual({ ok: false, error: 'not-directory' });
    expect(() => bench.workbench.listFiles(1 as unknown as string)).toThrow(TypeError);
  });
});

describe('ダウンロード（downloadFile）', () => {
  it('名前（パスの最後の名前）と生のバイトを渡す。何も変えない', () => {
    const bench = lrexosBench();
    const bytes = Uint8Array.of(0x00, 0xFF, 0x0D, 0x0A);
    expect(bench.fs.writeFile('/raw.bin', bytes).ok).toBe(true);
    const before = snap(bench);
    const deliver = vi.fn();
    expect(bench.workbench.downloadFile('/raw.bin', deliver)).toEqual({ status: 'done', name: 'raw.bin' });
    expect(deliver).toHaveBeenCalledTimes(1);
    const [name, delivered] = deliver.mock.calls[0] as [string, Uint8Array];
    expect(name).toBe('raw.bin');
    expect([...delivered]).toEqual([0x00, 0xFF, 0x0D, 0x0A]);
    expect(snap(bench)).toBe(before);
  });

  it('無い・ディレクトリは、値の誤り（渡さない）', () => {
    const bench = lrexosBench();
    const deliver = vi.fn();
    expect(bench.workbench.downloadFile('/none', deliver)).toEqual({ status: 'invalid', error: 'not-found' });
    expect(bench.workbench.downloadFile('/dev', deliver)).toEqual({ status: 'invalid', error: 'is-directory' });
    expect(bench.workbench.downloadFile('dev', deliver)).toEqual({ status: 'invalid', error: 'invalid-path' });
    expect(deliver).not.toHaveBeenCalled();
    expect(() => bench.workbench.downloadFile(undefined as unknown as string, deliver)).toThrow(TypeError);
  });

  it('渡す先の例外は、そのまま投げる', () => {
    const bench = lrexosBench();
    expect(bench.fs.writeFile('/a', utf8('a')).ok).toBe(true);
    expect(() =>
      bench.workbench.downloadFile('/a', () => {
        throw new Error('no download');
      }),
    ).toThrow('no download');
  });
});

describe('アップロード（uploadFile）', () => {
  it('新しく作る・置き換える。変更の印が立つ（もとは変わらない）', () => {
    const bench = lrexosBench();
    const before = bench.fs.revision();
    expect(bench.workbench.uploadFile('/a.txt', utf8('one'))).toEqual({ status: 'done', replaced: false });
    expect(bench.workbench.uploadFile('/a.txt', utf8('two'))).toEqual({ status: 'done', replaced: true });
    const read = bench.fs.readFile('/a.txt');
    expect(read.ok && textOf(read.value)).toBe('two');
    expect(files(bench)).toMatchObject({ origin: { kind: 'initial' }, revision: before + 2, changes: 'changed' });
  });

  it('サービスの誤りは、値で返る（予約・ディレクトリ・親が無い・大きすぎる・ゲストが開いている）', () => {
    const bench = lrexosBench(guestHoldsOpenProgram());
    bench.workbench.run();
    bench.clock.frames(3);
    bench.workbench.pause();
    const revision = bench.fs.revision();
    expect(bench.workbench.uploadFile('/dev/x', utf8('x'))).toEqual({ status: 'invalid', error: 'reserved' });
    expect(bench.workbench.uploadFile('/dev', utf8('x'))).toEqual({ status: 'invalid', error: 'is-directory' });
    expect(bench.workbench.uploadFile('/none/x', utf8('x'))).toEqual({ status: 'invalid', error: 'not-found' });
    expect(bench.workbench.uploadFile('/big', new Uint8Array(1024 * 1024 + 1))).toEqual({
      status: 'invalid',
      error: 'file-too-large',
    });
    expect(bench.workbench.uploadFile('/g.txt', utf8('x'))).toEqual({ status: 'invalid', error: 'busy' });
    expect(bench.fs.revision()).toBe(revision);
  });

  it('引数の誤りは、例外', () => {
    const bench = lrexosBench();
    expect(() => bench.workbench.uploadFile(1 as unknown as string, utf8('x'))).toThrow(TypeError);
    expect(() => bench.workbench.uploadFile('/a', [1] as unknown as Uint8Array)).toThrow(TypeError);
  });

  it('確かめた後のサービスが HostFsChangeError を投げたら、その理由で断ったとして返す', () => {
    const bench = lrexosBench();
    for (const reason of ['step-in-progress', 'cpu-running', 'transfer-in-progress'] as const) {
      bench.hooks.host.writeFile = () => {
        throw new HostFsChangeError('HostFs.writeFile', reason);
      };
      expect(bench.workbench.uploadFile('/a', utf8('a'))).toEqual({ status: 'refused', reason });
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it('予想しない例外: 何も変えていなければ unchanged（基準ともとは変わらない）', () => {
    const bench = lrexosBench();
    const before = snap(bench);
    bench.hooks.host.writeFile = () => {
      throw new Error('upload broke');
    };
    expect(bench.workbench.uploadFile('/a', utf8('a'))).toEqual({ status: 'failed', change: 'unchanged' });
    expect(logged()).toEqual(['upload broke']);
    expect(files(bench)).toEqual(before.files);
    expect(snap(bench).gate).toBe('open');
  });

  it('予想しない例外: 書いた後なら changed（ふつうに変更あり。基準ともとは変わらない）', () => {
    const bench = lrexosBench();
    const real = bench.fs.writeFile;
    bench.hooks.host.writeFile = (path, data) => {
      real(path, data);
      throw new Error('upload broke');
    };
    expect(bench.workbench.uploadFile('/a', utf8('a'))).toEqual({ status: 'failed', change: 'changed' });
    expect(files(bench)).toMatchObject({ origin: { kind: 'initial' }, changes: 'changed' });
    // 基準は変わっていない: 書き込みを消す手段は無いので、Export で基準を新しくすると、none に戻る。
    bench.workbench.exportFs(() => undefined);
    expect(files(bench).changes).toBe('none');
  });

  it('予想しない例外: 数が読めなくなったら unknown に固定する（読めるようになっても、Export まで）', () => {
    const bench = lrexosBench();
    const revision = vi.fn(() => {
      throw new Error('revision broke');
    });
    bench.hooks.host.writeFile = () => {
      bench.hooks.host.revision = revision;
      throw new Error('upload broke');
    };
    expect(bench.workbench.uploadFile('/a', utf8('a'))).toEqual({ status: 'failed', change: 'unknown' });
    expect(files(bench)).toMatchObject({ revision: undefined, changes: 'unknown' });
    delete (bench.hooks.host as { revision?: unknown }).revision;
    bench.workbench.clearTerminal();
    expect(files(bench)).toMatchObject({ revision: bench.fs.revision(), changes: 'unknown' });
    expect(bench.workbench.exportFs(() => undefined).status).toBe('done');
    expect(files(bench).changes).toBe('none');
  });

  it('ゲストの転送の途中は transfer-in-progress で断り、何も変えない。転送を続けると、ふつうと同じ結果', () => {
    const data = [0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x70, 0x80, 0x90, 0xA0];
    const bench = lrexosBench(guestWriteProgram(data));
    const device = bench.workbench.board.hostFs;
    for (let step = 0; step < 1000 && !(device?.getState().counters.commands === 1 && device.getState().inputCount === 4); step++) {
      bench.workbench.step();
    }
    expect(device?.getState()).toMatchObject({ inputCount: 4, transferInProgress: true });
    expect(files(bench).uploadRefusal).toBe('transfer-in-progress');
    expect(files(bench).replaceRefusal).toBeUndefined();
    const before = hostState(bench);
    expect(bench.workbench.uploadFile('/u', utf8('u'))).toEqual({ status: 'refused', reason: 'transfer-in-progress' });
    expect(hostState(bench)).toEqual(before);
    runToHalt(bench);
    const written = bench.fs.readFile('/g.txt');
    expect(written.ok && [...written.value]).toEqual(data);
    expect(device?.getState().counters).toMatchObject({ commands: 3, internalErrors: 0, protocolViolations: 0 });
  });
});

describe('Import（importFs）の 5 つの結果（S4b-4 (e)）', () => {
  it('done: 木を替え、OS を起動し直す。もとと基準が新しくなり、実行の記録は消える。ターミナルの画面は残る', () => {
    const bench = lrexosBench();
    const { workbench } = bench;
    workbench.setTerminalSettings({ localEcho: true });
    workbench.typeText('kept');
    for (let step = 0; step < 3; step++) {
      workbench.step();
    }
    expect(workbench.uploadFile('/a', utf8('a')).status).toBe('done');
    const terminal = snap(bench).terminal;
    expect(workbench.importFs('backup.json', OTHER_IMAGE)).toEqual({ status: 'done' });
    const snapshot = snap(bench);
    expect(snapshot.files).toEqual({
      origin: { kind: 'imported', name: 'backup.json' },
      revision: bench.fs.revision(),
      changes: 'none',
      uploadRefusal: undefined,
      replaceRefusal: undefined,
    });
    expect(snapshot.gate).toBe('open');
    expect(snapshot.cpu.PC).toBe(0x0100);
    expect(snapshot.history.length).toBe(0);
    expect(snapshot.lastStep).toBeUndefined();
    expect(snapshot.stop).toBeUndefined();
    expect(snapshot.terminal).toBe(terminal);
    expect(workbench.listFiles('/etc')).toEqual({ ok: true, value: [{ name: 'motd', kind: 'file', size: 2 }] });
    expect(workbench.listFiles('/a')).toEqual({ ok: false, error: 'not-found' });
  });

  it('invalid: FS イメージの誤り。何も変わらない', () => {
    const bench = lrexosBench();
    const before = snap(bench);
    expect(bench.workbench.importFs('bad.json', utf8('{'))).toEqual({
      status: 'invalid',
      error: { kind: 'invalid-json' },
    });
    expect(bench.workbench.importFs('nodev.json', utf8('{"format":"lrexos-fs","version":1,"entries":[]}'))).toEqual({
      status: 'invalid',
      error: { kind: 'reserved-missing', path: '/dev' },
    });
    expect(snap(bench)).toBe(before);
  });

  it('refused: HostFsChangeError の理由を保つ', () => {
    const bench = lrexosBench();
    bench.hooks.host.importImage = () => {
      throw new HostFsChangeError('HostFs.importImage', 'step-in-progress');
    };
    expect(bench.workbench.importFs('a.json', OTHER_IMAGE)).toEqual({ status: 'refused', reason: 'step-in-progress' });
    expect(errors).not.toHaveBeenCalled();
  });

  it('引数の誤りは、例外', () => {
    const bench = lrexosBench();
    expect(() => bench.workbench.importFs(1 as unknown as string, OTHER_IMAGE)).toThrow(TypeError);
    expect(() => bench.workbench.importFs('a.json', 'x' as unknown as Uint8Array)).toThrow(TypeError);
  });

  it('reboot-failed: 木を替えた後の起動し直しが失敗。もとと基準は新しく、門は「Reset が要る」（failed）', () => {
    const bench = lrexosBench();
    bench.hooks.guest.reset = () => {
      throw new Error('service reset failed');
    };
    expect(bench.workbench.importFs('backup.json', OTHER_IMAGE)).toEqual({ status: 'reboot-failed' });
    const snapshot = snap(bench);
    expect(snapshot.files).toMatchObject({ origin: { kind: 'imported', name: 'backup.json' }, changes: 'none' });
    expect(snapshot.files?.replaceRefusal).toBe('reset-required');
    expect(snapshot.gate).toBe('reset-required');
    expect(snapshot.stop?.cause).toBe('failed');
    expect(snapshot.lastStep).toBeUndefined();
    expect(logged()).toEqual(['service reset failed']);
    delete (bench.hooks.guest as { reset?: unknown }).reset;
    bench.workbench.reset();
    expect(snap(bench).gate).toBe('open');
    expect(bench.workbench.listFiles('/etc').ok).toBe(true);
  });

  it('failed（替えていない）: 何も変わらない', () => {
    const bench = lrexosBench();
    const before = snap(bench);
    bench.hooks.host.importImage = () => {
      throw new Error('import broke');
    };
    expect(bench.workbench.importFs('a.json', OTHER_IMAGE)).toEqual({ status: 'failed', change: 'unchanged' });
    expect(snap(bench)).toBe(before);
    expect(logged()).toEqual(['import broke']);
  });

  it('failed（替えた。core の門は「Reset が要る」）: もとと基準を新しくし、Reset を促す', () => {
    const bench = lrexosBench();
    const real = bench.fs.importImage;
    bench.hooks.host.importImage = (image) => {
      real(image);
      throw new Error('import broke');
    };
    expect(bench.workbench.importFs('b.json', OTHER_IMAGE)).toEqual({ status: 'failed', change: 'changed' });
    const snapshot = snap(bench);
    expect(snapshot.files).toMatchObject({ origin: { kind: 'imported', name: 'b.json' }, changes: 'none' });
    expect(snapshot.gate).toBe('reset-required');
    expect(bench.workbench.board.gateState).toBe('reset-required');
    expect(snapshot.stop?.cause).toBe('failed');
    delete (bench.hooks.host as { importImage?: unknown }).importImage;
    bench.workbench.reset();
    expect(snap(bench).gate).toBe('open');
  });

  it('failed（替えた）: 比べるときに読んだ数で基準を新しくする（その後の読み出しが投げても、4B7-M05）', () => {
    const bench = lrexosBench();
    const real = bench.fs.importImage;
    bench.hooks.host.importImage = (image) => {
      real(image);
      throw new Error('import broke');
    };
    // 操作を始めてから 3 回目の読み出しだけを投げる（1 回目: 呼ぶ前、2 回目: 比べるとき）。
    let reads = 0;
    bench.hooks.host.revision = () => {
      reads += 1;
      if (reads === 3) {
        throw new Error('revision broke');
      }
      return bench.fs.revision();
    };
    expect(bench.workbench.importFs('m.json', OTHER_IMAGE)).toEqual({ status: 'failed', change: 'changed' });
    bench.workbench.clearTerminal();
    expect(files(bench)).toMatchObject({
      origin: { kind: 'imported', name: 'm.json' },
      revision: bench.fs.revision(),
      changes: 'none',
    });
  });

  it('failed（替えた。core の門は開のまま）: 「立て直しが要る」にする', () => {
    const bench = lrexosBench();
    for (let step = 0; step < 3; step++) {
      bench.workbench.step();
    }
    bench.hooks.host.importImage = () => {
      // 木を変えたが、ボードには知らせていない（異常なサービス）。
      bench.fs.writeFile('/changed', utf8('c'));
      throw new Error('import broke');
    };
    expect(bench.workbench.importFs('c.json', OTHER_IMAGE)).toEqual({ status: 'failed', change: 'changed' });
    expect(bench.workbench.board.gateState).toBe('open');
    const snapshot = snap(bench);
    expect(snapshot.gate).toBe('reset-required');
    expect(snapshot.inputBlocked).toBe('reset-required');
    expect(snapshot.stop?.cause).toBe('failed');
    expect(snapshot.lastStep).toBeUndefined();
    expect(snapshot.files).toMatchObject({
      origin: { kind: 'imported', name: 'c.json' },
      changes: 'none',
      uploadRefusal: 'reset-required',
      replaceRefusal: 'reset-required',
    });
    // 履歴は消えている（記録が空のときの動き）。
    expect(snapshot.history.length).toBe(0);
  });

  it('failed（分からない）: 「分からない」に固定し、「立て直しが要る」にする。Import・初期化・Export まで固定', () => {
    const bench = lrexosBench();
    bench.hooks.host.importImage = () => {
      bench.hooks.host.revision = () => {
        throw new Error('revision broke');
      };
      throw new Error('import broke');
    };
    expect(bench.workbench.importFs('d.json', OTHER_IMAGE)).toEqual({ status: 'failed', change: 'unknown' });
    expect(snap(bench).gate).toBe('reset-required');
    expect(files(bench)).toMatchObject({ origin: { kind: 'initial' }, revision: undefined, changes: 'unknown' });
    delete (bench.hooks.host as { revision?: unknown }).revision;
    delete (bench.hooks.host as { importImage?: unknown }).importImage;
    bench.workbench.reset();
    expect(snap(bench).gate).toBe('open');
    // 読めるようになり、Reset もしたが、固定はそのまま。
    expect(files(bench)).toMatchObject({ revision: bench.fs.revision(), changes: 'unknown' });
    expect(bench.workbench.importFs('e.json', OTHER_IMAGE)).toEqual({ status: 'done' });
    expect(files(bench).changes).toBe('none');
  });
});

describe('「立て直しが要る」の間（S4b-4 (e)）', () => {
  /** Import が「替えた」のに、core の門が開のまま失敗したベンチ。 */
  function rebuildBench(): LrexosBench {
    const bench = lrexosBench();
    bench.workbench.step();
    bench.hooks.host.importImage = () => {
      bench.fs.writeFile('/changed', utf8('c'));
      throw new Error('import broke');
    };
    expect(bench.workbench.importFs('c.json', OTHER_IMAGE).status).toBe('failed');
    delete (bench.hooks.host as { importImage?: unknown }).importImage;
    errors.mockClear();
    return bench;
  }

  it('実行・入力・ファイルの変更を断る（core の門が「Reset が要る」のときと同じ）', () => {
    const bench = rebuildBench();
    const { workbench } = bench;
    const before = snap(bench);
    workbench.step();
    workbench.run();
    workbench.setHistoryRecording(false);
    workbench.toggleDipSwitch(0);
    expect(workbench.typeText('a').refused).toBe(true);
    expect(workbench.sendBreak()).toBe(false);
    expect(workbench.sendEndOfFile().refused).toBe(true);
    expect(snap(bench)).toBe(before);
    expect(bench.clock.pendingCount).toBe(0);
    expect(workbench.uploadFile('/a', utf8('a'))).toEqual({ status: 'refused', reason: 'reset-required' });
    expect(workbench.importFs('a.json', OTHER_IMAGE)).toEqual({ status: 'refused', reason: 'reset-required' });
    expect(workbench.resetFs()).toEqual({ status: 'refused', reason: 'reset-required' });
    expect(workbench.searchHistory({ kind: 'pc', address: 0x0100 }, 'backward')).toBe('unavailable');
    expect(() => workbench.toggleDipSwitch(8)).toThrow(RangeError);
    // 読むのは許す。
    expect(workbench.listFiles('/').ok).toBe(true);
    expect(workbench.downloadFile('/changed', () => undefined).status).toBe('done');
  });

  it('Reset で下りる', () => {
    const bench = rebuildBench();
    bench.workbench.reset();
    const snapshot = snap(bench);
    expect(snapshot.gate).toBe('open');
    expect(snapshot.inputBlocked).toBeUndefined();
    expect(snapshot.stop).toBeUndefined();
    expect(snapshot.files).toMatchObject({ uploadRefusal: undefined, replaceRefusal: undefined });
    expect(bench.workbench.uploadFile('/a', utf8('a')).status).toBe('done');
  });
});

describe('初期化（resetFs）', () => {
  it('done: 初期 FS に戻し、もとを initial にし、基準を新しくする', () => {
    const bench = lrexosBench();
    expect(bench.workbench.importFs('b.json', OTHER_IMAGE).status).toBe('done');
    expect(bench.workbench.uploadFile('/x', utf8('x')).status).toBe('done');
    expect(bench.workbench.resetFs()).toEqual({ status: 'done' });
    expect(files(bench)).toMatchObject({ origin: { kind: 'initial' }, changes: 'none' });
    expect(bench.workbench.listFiles('/')).toEqual({ ok: true, value: [{ name: 'dev', kind: 'directory', size: 0 }] });
  });

  it('reboot-failed と failed（Import と同じ形）', () => {
    const bench = lrexosBench();
    bench.hooks.guest.reset = () => {
      throw new Error('service reset failed');
    };
    expect(bench.workbench.resetFs()).toEqual({ status: 'reboot-failed' });
    delete (bench.hooks.guest as { reset?: unknown }).reset;
    bench.workbench.reset();
    bench.hooks.host.importImage = () => {
      throw new Error('import broke');
    };
    expect(bench.workbench.resetFs()).toEqual({ status: 'failed', change: 'unchanged' });
  });

  it('初期 FS が誤りを値で返したら（作りの誤り）、failed（unchanged）にし、コンソールに出す', () => {
    const bench = lrexosBench();
    bench.hooks.host.importImage = () => ({ ok: false, error: { kind: 'invalid-json' } });
    expect(bench.workbench.resetFs()).toEqual({ status: 'failed', change: 'unchanged' });
    expect(logged()).toEqual(['Workbench.resetFs: the initial FS was rejected (invalid-json)']);
  });
});

describe('Export（exportFs）と、変更の基準（S4b-4 (f)）', () => {
  it('名前は、初期 FS なら lrexos-fs.json、Import したら、その名前（.json を足す）', () => {
    const bench = lrexosBench();
    const deliver = vi.fn();
    expect(bench.workbench.exportFs(deliver)).toEqual({ status: 'done', name: 'lrexos-fs.json' });
    expect(deliver.mock.calls[0]?.[0]).toBe('lrexos-fs.json');
    expect(textOf(deliver.mock.calls[0]?.[1] as Uint8Array)).toBe(textOf(bench.fs.exportImage()));
    bench.workbench.importFs('mine', OTHER_IMAGE);
    expect(bench.workbench.exportFs(deliver)).toEqual({ status: 'done', name: 'mine.json' });
    bench.workbench.importFs('Back.JSON', OTHER_IMAGE);
    expect(bench.workbench.exportFs(deliver)).toEqual({ status: 'done', name: 'Back.JSON' });
  });

  it('渡せたら、変更なしになる', () => {
    const bench = lrexosBench();
    bench.workbench.uploadFile('/a', utf8('a'));
    expect(files(bench).changes).toBe('changed');
    bench.workbench.exportFs(() => undefined);
    expect(files(bench).changes).toBe('none');
  });

  it('渡す先が投げたら、例外をそのまま投げ、変更は残る', () => {
    const bench = lrexosBench();
    bench.workbench.uploadFile('/a', utf8('a'));
    expect(() =>
      bench.workbench.exportFs(() => {
        throw new Error('no download');
      }),
    ).toThrow('no download');
    expect(files(bench).changes).toBe('changed');
  });

  it('渡している間の書き込みは、変更として残る', () => {
    const bench = lrexosBench();
    bench.workbench.exportFs(() => {
      bench.workbench.uploadFile('/during', utf8('d'));
    });
    expect(files(bench).changes).toBe('changed');
  });

  it('渡している間の Import の基準を、上書きしない', () => {
    const bench = lrexosBench();
    bench.workbench.uploadFile('/a', utf8('a'));
    bench.workbench.exportFs(() => {
      expect(bench.workbench.importFs('i.json', OTHER_IMAGE).status).toBe('done');
    });
    expect(files(bench)).toMatchObject({ origin: { kind: 'imported', name: 'i.json' }, changes: 'none' });
    bench.workbench.uploadFile('/b', utf8('b'));
    expect(files(bench).changes).toBe('changed');
  });

  it('渡している間の、別の Export の基準を、戻さない', () => {
    const bench = lrexosBench();
    bench.workbench.exportFs(() => {
      bench.workbench.uploadFile('/during', utf8('d'));
      bench.workbench.exportFs(() => undefined);
    });
    // 内側の Export が、書き込みの後の数を基準にした。外側が、古い数で上書きすると changed になる。
    expect(files(bench).changes).toBe('none');
  });

  it('連続実行中は断る。過去の位置と「Reset が要る」の間は許す', () => {
    const bench = lrexosBench();
    for (let step = 0; step < 3; step++) {
      bench.workbench.step();
    }
    bench.workbench.stepBack();
    expect(bench.workbench.exportFs(() => undefined).status).toBe('done');
    bench.workbench.run();
    expect(bench.workbench.exportFs(() => undefined)).toEqual({ status: 'refused', reason: 'cpu-running' });
  });

  it('渡している間に、失敗したアップロードが「分からない」に固定したら、外側の Export は固定を解かない（4B7-M03）', () => {
    const bench = lrexosBench();
    expect(files(bench).changes).toBe('none');
    bench.workbench.exportFs(() => {
      bench.hooks.host.revision = () => {
        throw new Error('revision broke');
      };
      bench.hooks.host.writeFile = () => {
        throw new Error('write broke');
      };
      expect(bench.workbench.uploadFile('/x', utf8('x'))).toEqual({ status: 'failed', change: 'unknown' });
      delete (bench.hooks.host as { revision?: unknown }).revision;
      delete (bench.hooks.host as { writeFile?: unknown }).writeFile;
    });
    expect(files(bench)).toMatchObject({ revision: bench.fs.revision(), changes: 'unknown' });
    // 次の Export で、ふつうに解ける。
    bench.workbench.exportFs(() => undefined);
    expect(files(bench).changes).toBe('none');
  });

  it('渡している間に、失敗した Import が「分からない」に固定したときも、同じ（4B7-M03）', () => {
    const bench = lrexosBench();
    bench.workbench.exportFs(() => {
      bench.hooks.host.importImage = () => {
        bench.hooks.host.revision = () => {
          throw new Error('revision broke');
        };
        throw new Error('import broke');
      };
      expect(bench.workbench.importFs('u.json', OTHER_IMAGE)).toEqual({ status: 'failed', change: 'unknown' });
      delete (bench.hooks.host as { revision?: unknown }).revision;
      delete (bench.hooks.host as { importImage?: unknown }).importImage;
    });
    expect(files(bench)).toMatchObject({ revision: bench.fs.revision(), changes: 'unknown' });
  });

  it('数が読めないまま Export しても、写しに「分からない」を出す（前に知らせていなくても。4B7-M04）', () => {
    const bench = lrexosBench();
    expect(files(bench)).toMatchObject({ revision: bench.fs.revision(), changes: 'none' });
    bench.hooks.host.revision = () => {
      throw new Error('revision broke');
    };
    const listener = vi.fn();
    bench.workbench.subscribe(listener);
    expect(bench.workbench.exportFs(() => undefined).status).toBe('done');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(files(bench)).toMatchObject({ revision: undefined, changes: 'unknown' });
    expect(logged()).toEqual(['revision broke']);
  });

  it('数が読めないと、基準は新しくならない（変更の状態は unknown。読めるようになると、前の基準で比べる）', () => {
    const bench = lrexosBench();
    bench.workbench.uploadFile('/a', utf8('a'));
    bench.hooks.host.revision = () => {
      throw new Error('revision broke');
    };
    bench.workbench.clearTerminal();
    expect(files(bench)).toMatchObject({ revision: undefined, changes: 'unknown' });
    expect(bench.workbench.exportFs(() => undefined).status).toBe('done');
    expect(files(bench).changes).toBe('unknown');
    delete (bench.hooks.host as { revision?: unknown }).revision;
    bench.workbench.clearTerminal();
    expect(files(bench).changes).toBe('changed');
  });
});

describe('変更の印が立つもの・立たないもの', () => {
  it('ゲストの書き込みで立つ', () => {
    const bench = lrexosBench(guestWriteProgram([0x41, 0x42]));
    expect(files(bench).changes).toBe('none');
    runToHalt(bench);
    expect(files(bench).changes).toBe('changed');
  });

  it('Reset と、履歴の移動では変わらない', () => {
    const bench = lrexosBench(guestWriteProgram([0x41]));
    runToHalt(bench);
    const revision = files(bench).revision;
    bench.workbench.stepBack();
    bench.workbench.seekHistory(0);
    expect(files(bench)).toMatchObject({ revision, changes: 'changed' });
    bench.workbench.reset();
    expect(files(bench)).toMatchObject({ revision, changes: 'changed' });
  });

  it('変わっていなければ、写しの files は同じオブジェクト', () => {
    const bench = lrexosBench();
    const first = files(bench);
    bench.workbench.clearTerminal();
    bench.workbench.step();
    expect(files(bench)).toBe(first);
    bench.workbench.uploadFile('/a', utf8('a'));
    expect(files(bench)).not.toBe(first);
  });

  it('数が読めないサービスでも、Import・初期化は終えられる（変更の状態は unknown のまま）', () => {
    const bench = lrexosBench();
    bench.hooks.host.revision = () => {
      throw new Error('revision broke');
    };
    expect(bench.workbench.importFs('a.json', OTHER_IMAGE)).toEqual({ status: 'done' });
    expect(files(bench)).toMatchObject({ origin: { kind: 'imported', name: 'a.json' }, changes: 'unknown' });
    expect(bench.workbench.resetFs()).toEqual({ status: 'done' });
    expect(files(bench)).toMatchObject({ origin: { kind: 'initial' }, changes: 'unknown' });
  });
});

describe('観察の例外（S4b-4 (g)）', () => {
  it('一覧が投げたら failed。続く間は、コンソールに 1 回だけ。成功の後は、また出す', () => {
    const bench = lrexosBench();
    bench.hooks.host.list = () => {
      throw new Error('list broke');
    };
    expect(bench.workbench.listFiles('/')).toEqual({ ok: false, error: 'failed' });
    expect(bench.workbench.listFiles('/')).toEqual({ ok: false, error: 'failed' });
    expect(logged()).toEqual(['list broke']);
    delete (bench.hooks.host as { list?: unknown }).list;
    expect(bench.workbench.listFiles('/').ok).toBe(true);
    bench.hooks.host.list = () => {
      throw new Error('list broke again');
    };
    expect(bench.workbench.listFiles('/')).toEqual({ ok: false, error: 'failed' });
    expect(logged()).toEqual(['list broke', 'list broke again']);
  });

  it('ダウンロード・Export の読み出しが投げたら failed（渡さない。基準は変わらない）', () => {
    const bench = lrexosBench();
    bench.workbench.uploadFile('/a', utf8('a'));
    bench.hooks.host.readFile = () => {
      throw new Error('read broke');
    };
    bench.hooks.host.exportImage = () => {
      throw new Error('export broke');
    };
    const deliver = vi.fn();
    expect(bench.workbench.downloadFile('/a', deliver)).toEqual({ status: 'failed' });
    expect(bench.workbench.exportFs(deliver)).toEqual({ status: 'failed' });
    expect(deliver).not.toHaveBeenCalled();
    expect(files(bench).changes).toBe('changed');
    expect(logged()).toEqual(['read broke', 'export broke']);
  });

  it('写しを作るときの数が投げ続けても、連続実行は止まらず、コンソールには 1 回だけ', () => {
    const bench = lrexosBench();
    bench.hooks.host.revision = () => {
      throw new Error('revision broke');
    };
    bench.workbench.run();
    bench.clock.frames(5);
    expect(snap(bench).running).toBe(true);
    expect(snap(bench).files).toMatchObject({ revision: undefined, changes: 'unknown' });
    expect(logged()).toEqual(['revision broke']);
    expect(bench.clock.pendingCount).toBe(1);
  });
});

describe('Ctrl+D（sendEndOfFile。S4b-4 (h)）', () => {
  /** 受信したバイトを 0x2000 に置いて、跳び続けるプログラム。 */
  function receiver(): LrexosBench {
    return lrexosBench(programImage([...new Z80Program().inTo(0x00, 0x2000).build(), 0x18, 0xFE]));
  }

  it('UART へ 0x04 を送る。受けたら、ローカルエコーが ON のときだけ ^D を書く', () => {
    const bench = receiver();
    const { workbench } = bench;
    const screen = snap(bench).terminal;
    expect(workbench.sendEndOfFile()).toEqual({ sent: 1, dropped: 0, skipped: 0, refused: false });
    expect(snap(bench).terminal).toBe(screen);
    workbench.step();
    workbench.step();
    expect(workbench.board.memory.peek(0x2000)).toBe(0x04);
    workbench.setTerminalSettings({ localEcho: true });
    expect(workbench.sendEndOfFile().sent).toBe(1);
    expect(snap(bench).terminal.lines.join('')).toContain('^D');
  });

  it('受信バッファがいっぱいなら dropped: 1（^D は書かない）', () => {
    const bench = receiver();
    const { workbench } = bench;
    workbench.setTerminalSettings({ localEcho: true });
    const capacity = workbench.board.uart.getState().rxCapacity;
    expect(workbench.typeText('a'.repeat(capacity)).sent).toBe(capacity);
    workbench.clearTerminal();
    expect(workbench.sendEndOfFile()).toEqual({ sent: 0, dropped: 1, skipped: 0, refused: false });
    expect(snap(bench).terminal.lines.join('')).not.toContain('^D');
  });
});

describe('HIS-05 の表（S4b-9 (a)）: 状態 × 6 つの操作', () => {
  type State = 'latest' | 'past' | 'reset-required' | 'running' | 'running-replay';

  /** `/f.txt` を置いてから、`state` にしたベンチ。 */
  function benchIn(state: State): LrexosBench {
    const bench = lrexosBench(programImage(loopBytes()));
    expect(bench.fs.writeFile('/f.txt', utf8('f')).ok).toBe(true);
    for (let step = 0; step < 3; step++) {
      bench.workbench.step();
    }
    switch (state) {
      case 'latest':
        break;
      case 'past':
        bench.workbench.stepBack();
        break;
      case 'reset-required':
        plantChange(bench.workbench, FAILING_UNDO);
        bench.workbench.stepBack();
        break;
      case 'running':
        bench.workbench.run();
        bench.clock.frame();
        break;
      case 'running-replay':
        bench.workbench.stepBack();
        bench.workbench.stepBack();
        bench.workbench.run();
        break;
    }
    errors.mockClear();
    return bench;
  }

  type Op = 'list' | 'download' | 'export' | 'upload' | 'import' | 'reset';

  function perform(bench: LrexosBench, op: Op): string {
    const { workbench } = bench;
    switch (op) {
      case 'list':
        return workbench.listFiles('/').ok ? 'ok' : 'failed';
      case 'download': {
        const result = workbench.downloadFile('/f.txt', () => undefined);
        return result.status === 'refused' ? `refused:${result.reason}` : result.status;
      }
      case 'export': {
        const result = workbench.exportFs(() => undefined);
        return result.status === 'refused' ? `refused:${result.reason}` : result.status;
      }
      case 'upload': {
        const result = workbench.uploadFile('/u.txt', utf8('u'));
        return result.status === 'refused' ? `refused:${result.reason}` : result.status;
      }
      case 'import': {
        const result = workbench.importFs('o.json', OTHER_IMAGE);
        return result.status === 'refused' ? `refused:${result.reason}` : result.status;
      }
      case 'reset': {
        const result = workbench.resetFs();
        return result.status === 'refused' ? `refused:${result.reason}` : result.status;
      }
    }
  }

  const EXPECTED: Readonly<Record<State, Readonly<Record<Op, string>>>> = {
    latest: { list: 'ok', download: 'done', export: 'done', upload: 'done', import: 'done', reset: 'done' },
    past: {
      list: 'ok',
      download: 'done',
      export: 'done',
      upload: 'refused:past',
      import: 'refused:past',
      reset: 'refused:past',
    },
    'reset-required': {
      list: 'ok',
      download: 'done',
      export: 'done',
      upload: 'refused:reset-required',
      import: 'refused:reset-required',
      reset: 'refused:reset-required',
    },
    running: {
      list: 'ok',
      download: 'refused:cpu-running',
      export: 'refused:cpu-running',
      upload: 'refused:cpu-running',
      import: 'refused:cpu-running',
      reset: 'refused:cpu-running',
    },
    'running-replay': {
      list: 'ok',
      download: 'refused:cpu-running',
      export: 'refused:cpu-running',
      upload: 'refused:past',
      import: 'refused:past',
      reset: 'refused:past',
    },
  };

  const CASES = (Object.keys(EXPECTED) as State[]).flatMap((state) =>
    (Object.keys(EXPECTED[state]) as Op[]).map((op) => [state, op, EXPECTED[state][op]] as const),
  );

  it.each(CASES)('%s × %s → %s', (state, op, expected) => {
    const bench = benchIn(state);
    const before = hostState(bench);
    const refusalsBefore = files(bench);
    expect(perform(bench, op)).toBe(expected);
    if (expected.startsWith('refused') || op === 'list' || op === 'download' || op === 'export') {
      // 断った・読んだだけ: HostFS の中身・ハンドル・デバイス・履歴・数が、変わらない。
      expect(hostState(bench)).toEqual(before);
    }
    if (op === 'upload' || op === 'import' || op === 'reset') {
      // 写しの断る理由（画面がボタンを止めるのに使う）は、操作の結果と同じ。
      const refusal = op === 'upload' ? refusalsBefore.uploadRefusal : refusalsBefore.replaceRefusal;
      expect(refusal === undefined ? 'done' : `refused:${refusal}`).toBe(expected);
    }
    expect(errors).not.toHaveBeenCalled();
  });
});

describe('表示のための組み立て（files-view.ts）', () => {
  it('Export の名前', () => {
    expect(DEFAULT_FS_IMAGE_NAME).toBe('lrexos-fs.json');
    expect(fsImageFileName({ kind: 'initial' })).toBe('lrexos-fs.json');
    expect(fsImageFileName({ kind: 'imported', name: 'a.json' })).toBe('a.json');
    expect(fsImageFileName({ kind: 'imported', name: 'a.JSON' })).toBe('a.JSON');
    expect(fsImageFileName({ kind: 'imported', name: 'a.json.txt' })).toBe('a.json.txt.json');
    expect(fsImageFileName({ kind: 'imported', name: 'json' })).toBe('json.json');
    expect(fsImageFileName({ kind: 'imported', name: '.json' })).toBe('.json');
  });

  it('パスの最後の名前', () => {
    expect(lastPathName('/home/a.txt')).toBe('a.txt');
    expect(lastPathName('/a')).toBe('a');
    expect(lastPathName('/')).toBe('');
  });
});
