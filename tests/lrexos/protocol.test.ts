// HostFS のプロトコル: デバイスと src/hostfs/ をつなぎ、ポートの操作だけで確かめる
// （docs/architecture.md S4a-8 (j)）。要件: Stage 4a の Z-03・Z-04。
//
// 観点は、LrexOS のリポジトリの docs/hostfs-protocol.md（下の「正本」）の 11 章。ファイルの木の細かい規則
// （パスの形の各行、FS イメージ）は、tests/hostfs/ が確かめている。ここは、ゲストから見える約束
// （レジスタと DATA）を、lrexos モードのボードの I/O のバスを通して確かめる。
import { afterEach, describe, expect, it } from 'vitest';
import { Board } from '../../src/core';
import type { HostFsDeviceCounters, HostFsProvider } from '../../src/core';
import {
  HOST_FS_MAX_DEPTH,
  HOST_FS_MAX_ENTRIES,
  HOST_FS_MAX_FILE_BYTES,
  HOST_FS_MAX_TOTAL_BYTES,
} from '../../src/hostfs';
import { E, MODE, R, WC, WCT, pattern, snapshot, textOf, utf8 } from '../helpers/host-fs';
import {
  CMD,
  close,
  closeDirectory,
  command,
  initialFs,
  lrexosMachine,
  open,
  openDirectory,
  pathCommand,
  read,
  readDirectory,
  registers,
  seek,
  sendData,
  setArgument,
  setHandle,
  setLength,
  stat,
  takeData,
  write,
} from '../helpers/host-fs-device';
import type { LrexosMachine, PortTarget, Registers } from '../helpers/host-fs-device';

const W = MODE.WRITE;
const RW = MODE.READ | MODE.WRITE;
const WA = MODE.WRITE | MODE.APPEND;
const FILE = 1;
const DIRECTORY = 2;
/** ゲストの BIOS が、手順の誤りに使う EIO（正本 5 章。HostFS は、返さない）。 */
const GUEST_EIO = 5;

/** HANDLE と ARGUMENT に置く目印（失敗したコマンドが、変えないこと）。 */
const MARK_HANDLE = 0x0D;
const MARK_ARGUMENT = 0xCAFEBABE;

let machines: LrexosMachine[] = [];

function machine(): LrexosMachine & { io: PortTarget } {
  const made = lrexosMachine();
  machines.push(made);
  return { ...made, io: made.board.io };
}

afterEach(() => {
  // どのテストでも、INTERNAL は起きていない（正本 HP-09）。
  for (const made of machines) {
    expect(made.device.getState().counters.internalErrors).toBe(0);
  }
  machines = [];
});

/** ポートから、ファイルを作って（あれば空にして）、中身を書く。 */
function putFile(io: PortTarget, path: string, content: Uint8Array): void {
  const opened = open(io, path, WCT);
  expect(opened.status, `open ${path}`).toBe(0);
  for (let at = 0; at < content.length; at += 256) {
    const part = content.subarray(at, at + 256);
    expect(write(io, opened.handle, part)).toMatchObject({ status: 0, length: part.length });
  }
  expect(close(io, opened.handle).status).toBe(0);
}

/** ポートから、ファイルの中身を、終わりまで読む。 */
function getFile(io: PortTarget, path: string): Uint8Array {
  const opened = open(io, path, R);
  expect(opened.status, `open ${path}`).toBe(0);
  const out: number[] = [];
  // 回数に上限を置く（1 MiB のファイルで 4,096 回。終わりが来なければ、止まらずに、失敗にする）。
  for (let turn = 0; ; turn++) {
    expect(turn, `read ${path}: no end of file`).toBeLessThan(5000);
    const { reg, bytes } = read(io, opened.handle, 256);
    expect(reg.status).toBe(0);
    if (reg.length === 0) {
      break;
    }
    out.push(...bytes);
  }
  expect(close(io, opened.handle).status).toBe(0);
  expect(out.length).toBe(opened.argument);
  return Uint8Array.from(out);
}

/**
 * 失敗するコマンドを送り、すべてか無しかを確かめる: STATUS = 1、ERROR = `error`、LENGTH = 0、出力は空。
 * HANDLE と ARGUMENT は、コマンドの前の値のまま。ファイルの木とハンドルの表は、変わらない。
 *
 * `prepare` は、入力のレジスタと DATA を置く（COMMAND は、まだ書かない）。
 */
function expectFailure(
  made: LrexosMachine & { io: PortTarget },
  error: number,
  number: number,
  prepare: (io: PortTarget) => void,
  label = '',
): void {
  const { io, fs, device } = made;
  setHandle(io, MARK_HANDLE);
  setArgument(io, MARK_ARGUMENT);
  prepare(io);
  const before = registers(io);
  const tree = snapshot(fs);
  const reg = command(io, number);
  expect(reg, label).toEqual({ status: 1, error, handle: before.handle, length: 0, argument: before.argument });
  expect(snapshot(fs), label).toEqual(tree);
  expect(device.getState(), label).toMatchObject({
    inputCount: 0,
    inputOverflow: false,
    outputLength: 0,
    outputPosition: 0,
    transferInProgress: false,
  });
}

function withPath(path: string | Uint8Array): (io: PortTarget) => void {
  return (io) => {
    const bytes = typeof path === 'string' ? utf8(path) : path;
    setLength(io, bytes.length);
    sendData(io, bytes);
  };
}

function withPathAndMode(path: string | Uint8Array, mode: number): (io: PortTarget) => void {
  return (io) => {
    setArgument(io, mode);
    withPath(path)(io);
  };
}

function withHandle(handle: number): (io: PortTarget) => void {
  return (io) => setHandle(io, handle);
}

describe('HostFS のプロトコル: 起動と、版', () => {
  it('作った直後: STATUS = 0x00（0xFF ではない）。RESET → GET_VERSION で、版 1', () => {
    const { io, device } = machine();
    expect(io.read(0x40)).toBe(0x00);
    expect(command(io, CMD.RESET)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
    expect(command(io, CMD.GET_VERSION)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 1 });
    expect(device.getState().counters).toMatchObject({ commands: 2, protocolViolations: 0, discardedTransfers: 0 });
  });

  it('前の転送の残りがあっても、RESET の後は、版を確かめられる', () => {
    const { io, device } = machine();
    sendData(io, new Uint8Array(300));
    expect(command(io, CMD.RESET).status).toBe(0);
    expect(command(io, CMD.GET_VERSION)).toMatchObject({ status: 0, argument: 1 });
    expect(device.getState().counters.discardedTransfers).toBe(1);
  });

  it('初期の FS: ルートに /dev だけがある', () => {
    const { io } = machine();
    expect(stat(io, '/')).toMatchObject({ reg: { status: 0, length: 5 }, kind: DIRECTORY, size: 0 });
    expect(stat(io, '/dev')).toMatchObject({ reg: { status: 0 }, kind: DIRECTORY, size: 0 });
    const opened = openDirectory(io, '/');
    expect(opened).toMatchObject({ status: 0, handle: 0 });
    expect(readDirectory(io, 0).entry).toEqual({ kind: DIRECTORY, size: 0, name: 'dev' });
    expect(readDirectory(io, 0)).toMatchObject({ reg: { status: 0, length: 0 }, entry: undefined });
    expect(closeDirectory(io, 0).status).toBe(0);
  });
});

describe('HostFS のプロトコル: OPEN（正本 4.4）', () => {
  it('作って、書いて、閉じて、読む。OPEN は、HANDLE と、ARGUMENT = 大きさを返す', () => {
    const made = machine();
    const { io, fs } = made;
    const content = pattern(300, 7);
    const created = open(io, '/a.bin', WC);
    expect(created).toEqual({ status: 0, error: 0, handle: 0, length: 6, argument: 0 });
    expect(write(io, 0, content.subarray(0, 256))).toMatchObject({ status: 0, length: 256 });
    expect(write(io, 0, content.subarray(256))).toMatchObject({ status: 0, length: 44 });
    expect(close(io, 0).status).toBe(0);
    const opened = open(io, '/a.bin', R);
    expect(opened).toMatchObject({ status: 0, handle: 0, argument: 300 });
    const first = read(io, 0, 256);
    expect(first.reg).toMatchObject({ status: 0, length: 256 });
    const second = read(io, 0, 256);
    expect(second.reg).toMatchObject({ status: 0, length: 44 });
    expect([...first.bytes, ...second.bytes]).toEqual([...content]);
    // EOF の後の READ は、何度でも 0。
    expect(read(io, 0, 256).reg).toMatchObject({ status: 0, length: 0 });
    expect(read(io, 0, 1).reg).toMatchObject({ status: 0, length: 0 });
    expect(close(io, 0).status).toBe(0);
    // ホスト側からも、同じ中身が見える。
    const host = fs.readFile('/a.bin');
    expect(host.ok && [...host.value]).toEqual([...content]);
  });

  it.each([
    ['READ も WRITE も無い', 0],
    ['CREATE だけ', MODE.CREATE],
    ['READ と CREATE', MODE.READ | MODE.CREATE],
    ['READ と TRUNCATE', MODE.READ | MODE.TRUNCATE],
    ['READ と APPEND', MODE.READ | MODE.APPEND],
    ['ビット 5', MODE.READ | 0x20],
    ['ビット 31', (MODE.READ | 0x80000000) >>> 0],
    ['すべてのビット', 0xFFFFFFFF],
  ])('不正なモード（%s）は EINVAL', (_label, mode) => {
    const made = machine();
    putFile(made.io, '/f', pattern(3));
    expectFailure(made, E.EINVAL, CMD.OPEN, withPathAndMode('/f', mode));
  });

  it('表の各行（上から検査の順）', () => {
    const made = machine();
    const { io } = made;
    putFile(io, '/f', pattern(3));
    expect(pathCommand(io, CMD.MKDIR, '/d').status).toBe(0);
    // 途中の名前が無い・ファイル。
    expectFailure(made, E.ENOENT, CMD.OPEN, withPathAndMode('/missing/x', R));
    expectFailure(made, E.ENOTDIR, CMD.OPEN, withPathAndMode('/f/x', R));
    // ディレクトリ（ルートを含む）。
    expectFailure(made, E.EISDIR, CMD.OPEN, withPathAndMode('/d', R));
    expectFailure(made, E.EISDIR, CMD.OPEN, withPathAndMode('/', R));
    expectFailure(made, E.EISDIR, CMD.OPEN, withPathAndMode('/d', WC));
    // 無くて CREATE が無い。
    expectFailure(made, E.ENOENT, CMD.OPEN, withPathAndMode('/none', R));
    expectFailure(made, E.ENOENT, CMD.OPEN, withPathAndMode('/none', W));
    // 無くて CREATE があり、親が予約のディレクトリ。
    expectFailure(made, E.EINVAL, CMD.OPEN, withPathAndMode('/dev/x', WC));
  });

  it('既にあるファイルを CREATE で開いても、エラーにしない。TRUNCATE は、大きさを 0 にする', () => {
    const { io } = machine();
    putFile(io, '/f', pattern(10));
    expect(open(io, '/f', WC)).toMatchObject({ status: 0, handle: 0, argument: 10 });
    expect(close(io, 0).status).toBe(0);
    expect(open(io, '/f', WCT)).toMatchObject({ status: 0, handle: 0, argument: 0 });
    expect(close(io, 0).status).toBe(0);
    expect(stat(io, '/f')).toMatchObject({ kind: FILE, size: 0 });
  });

  it('複数の誤りに当たる場合（正本 11 章の例）', () => {
    const made = machine();
    putFile(made.io, '/f', pattern(1));
    // 不正なモード ＋ 無い親 → EINVAL。不正なモード ＋ ファイルの親 → EINVAL。
    expectFailure(made, E.EINVAL, CMD.OPEN, withPathAndMode('/missing/x', 0));
    expectFailure(made, E.EINVAL, CMD.OPEN, withPathAndMode('/f/x', 0));
    // 不正なモード ＋ 128 バイトのパス → ENAMETOOLONG（パスの形が先）。
    const long = `/${'a'.repeat(63)}/${'b'.repeat(63)}`;
    expect(utf8(long)).toHaveLength(128);
    expectFailure(made, E.ENAMETOOLONG, CMD.OPEN, withPathAndMode(long, 0));
    // 正本 3.3 の例: 64 バイトの名前の後に `/` → EINVAL。`/` で始まらない 128 バイト → ENAMETOOLONG。
    expectFailure(made, E.EINVAL, CMD.OPEN, withPathAndMode(`/${'a'.repeat(64)}/`, R));
    expectFailure(made, E.ENAMETOOLONG, CMD.OPEN, withPathAndMode('a'.repeat(128), R));
    // 手順の誤り ＋ 不正なモード → PROTOCOL（検査の順の 4 が先）。
    expectFailure(made, E.PROTOCOL, CMD.OPEN, (io) => {
      setArgument(io, 0);
      setLength(io, 3);
      sendData(io, utf8('/f'));
    });
  });

  it('パスの長さ: 0 は EINVAL、127 バイトは通り、128〜256 バイトは ENAMETOOLONG、257 は PROTOCOL', () => {
    const made = machine();
    const { io } = made;
    expectFailure(made, E.EINVAL, CMD.STAT, withPath(''));
    const ok = `/${'a'.repeat(62)}/${'b'.repeat(63)}`;
    expect(utf8(ok)).toHaveLength(127);
    // 形は正しいので、途中の名前が無い、になる。
    expectFailure(made, E.ENOENT, CMD.STAT, withPath(ok));
    expect(pathCommand(io, CMD.MKDIR, `/${'a'.repeat(62)}`).status).toBe(0);
    expect(open(io, ok, WC)).toMatchObject({ status: 0 });
    expect(close(io, 0).status).toBe(0);
    expect(stat(io, ok)).toMatchObject({ reg: { status: 0 }, kind: FILE });
    for (const length of [128, 200, 256]) {
      expectFailure(made, E.ENAMETOOLONG, CMD.STAT, withPath(`/${'c'.repeat(length - 1)}`), `${length}`);
    }
    expectFailure(made, E.PROTOCOL, CMD.STAT, (target) => {
      setLength(target, 257);
      sendData(target, new Uint8Array(257).fill(0x61));
    });
  });

  it('名前の長さ: 63 バイトは通り、64 バイトは ENAMETOOLONG', () => {
    const made = machine();
    const { io } = made;
    expect(open(io, `/${'n'.repeat(63)}`, WC).status).toBe(0);
    expect(close(io, 0).status).toBe(0);
    expectFailure(made, E.ENAMETOOLONG, CMD.OPEN, withPathAndMode(`/${'n'.repeat(64)}`, WC));
    expectFailure(made, E.ENAMETOOLONG, CMD.MKDIR, withPath(`/${'n'.repeat(64)}`));
  });
});

describe('HostFS のプロトコル: 複数のハンドルと位置（正本 HP-04・11 章）', () => {
  it('同じファイルを、READ だけで 2 つ開ける。位置は、ハンドルごと', () => {
    const { io } = machine();
    const content = pattern(20, 3);
    putFile(io, '/f', content);
    expect(open(io, '/f', R)).toMatchObject({ status: 0, handle: 0, argument: 20 });
    expect(open(io, '/f', R)).toMatchObject({ status: 0, handle: 1, argument: 20 });
    expect([...read(io, 0, 5).bytes]).toEqual([...content.subarray(0, 5)]);
    expect([...read(io, 1, 8).bytes]).toEqual([...content.subarray(0, 8)]);
    expect([...read(io, 0, 5).bytes]).toEqual([...content.subarray(5, 10)]);
    expect([...read(io, 1, 100).bytes]).toEqual([...content.subarray(8)]);
    expect(close(io, 0).status).toBe(0);
    expect(close(io, 1).status).toBe(0);
  });

  it.each([
    ['WRITE', W],
    ['WRITE と TRUNCATE', MODE.WRITE | MODE.TRUNCATE],
    ['WRITE と APPEND', WA],
    ['READ と WRITE', RW],
    ['WRITE と CREATE と TRUNCATE', WCT],
  ])('READ で開いているファイルを、%s で開くと EBUSY（大きさも中身も、ハンドルの表も、変わらない）', (_label, mode) => {
    const made = machine();
    const { io } = made;
    putFile(io, '/f', pattern(9));
    expect(open(io, '/f', R).status).toBe(0);
    expectFailure(made, E.EBUSY, CMD.OPEN, withPathAndMode('/f', mode));
    expect(stat(io, '/f')).toMatchObject({ kind: FILE, size: 9 });
    // 閉じた後は、開ける。
    expect(close(io, 0).status).toBe(0);
    expect(open(io, '/f', mode)).toMatchObject({ status: 0, handle: 0 });
  });

  it.each([
    ['WRITE', W],
    ['READ と WRITE', RW],
    ['WRITE と APPEND', WA],
  ])('%s で開いているファイルは、READ でも WRITE でも開けない（EBUSY）', (_label, mode) => {
    const made = machine();
    const { io } = made;
    putFile(io, '/f', pattern(9));
    expect(open(io, '/f', mode).status).toBe(0);
    for (const other of [R, W, RW, WCT]) {
      expectFailure(made, E.EBUSY, CMD.OPEN, withPathAndMode('/f', other));
    }
    expect(close(io, 0).status).toBe(0);
    expect(open(io, '/f', R).status).toBe(0);
  });

  it('ハンドルが 16 個とも使用中: 無いファイルの CREATE は EMFILE（作られない）。開いているファイルの WRITE は、EBUSY', () => {
    const made = machine();
    const { io, fs } = made;
    putFile(io, '/f', pattern(4));
    for (let handle = 0; handle < 16; handle++) {
      expect(open(io, '/f', R)).toMatchObject({ status: 0, handle });
    }
    expectFailure(made, E.EMFILE, CMD.OPEN, withPathAndMode('/new', WC));
    expect(fs.stat('/new')).toEqual({ ok: false, error: 'not-found' });
    expectFailure(made, E.EMFILE, CMD.OPEN, withPathAndMode('/f', R));
    expectFailure(made, E.EMFILE, CMD.OPENDIR, withPath('/'));
    // EMFILE ではなく EBUSY（表の順）。
    expectFailure(made, E.EBUSY, CMD.OPEN, withPathAndMode('/f', W));
    // 1 つ閉じると、その番号が返る。
    expect(close(io, 7).status).toBe(0);
    expect(open(io, '/new', WC)).toMatchObject({ status: 0, handle: 7 });
  });

  it('ハンドルの番号: ファイルとディレクトリで 1 つの表。空いている最小の番号を返す', () => {
    const { io, fs } = machine();
    putFile(io, '/a', pattern(1));
    putFile(io, '/b', pattern(1));
    expect(open(io, '/a', R).handle).toBe(0);
    expect(open(io, '/b', R).handle).toBe(1);
    expect(close(io, 0).status).toBe(0);
    expect(openDirectory(io, '/')).toMatchObject({ status: 0, handle: 0 });
    expect(openDirectory(io, '/dev')).toMatchObject({ status: 0, handle: 2 });
    expect(closeDirectory(io, 0).status).toBe(0);
    expect(close(io, 1).status).toBe(0);
    expect(open(io, '/a', R).handle).toBe(0);
    expect(open(io, '/a', R).handle).toBe(1);
    expect(fs.handles().map((entry) => [entry.handle, entry.kind])).toEqual([
      [0, 'file'],
      [1, 'file'],
      [2, 'directory'],
    ]);
  });

  it('APPEND: 書くときは、いつも末尾。SEEK で位置を変えても、末尾に足す', () => {
    const { io } = machine();
    putFile(io, '/log', utf8('abc'));
    expect(open(io, '/log', WA)).toMatchObject({ status: 0, handle: 0, argument: 3 });
    expect(write(io, 0, utf8('de'))).toMatchObject({ status: 0, length: 2 });
    expect(seek(io, 0, 0)).toMatchObject({ status: 0, argument: 0 });
    expect(write(io, 0, utf8('f'))).toMatchObject({ status: 0, length: 1 });
    expect(close(io, 0).status).toBe(0);
    expect(textOf(getFile(io, '/log'))).toBe('abcdef');
  });
});

describe('HostFS のプロトコル: CLOSE・READ・WRITE・SEEK（正本 4.5〜4.7）', () => {
  it('EBADF: 16 以上、閉じている、ディレクトリのハンドル、向きの合わない操作', () => {
    const made = machine();
    const { io } = made;
    putFile(io, '/f', pattern(8));
    expect(open(io, '/f', R).handle).toBe(0);
    expect(open(io, '/g', WC).handle).toBe(1);
    expect(openDirectory(io, '/').handle).toBe(2);
    const reading = (handle: number) => (target: PortTarget) => {
      setHandle(target, handle);
      setLength(target, 4);
    };
    const writing = (handle: number) => (target: PortTarget) => {
      setHandle(target, handle);
      setLength(target, 2);
      sendData(target, [1, 2]);
    };
    for (const handle of [3, 15, 16, 255]) {
      expectFailure(made, E.EBADF, CMD.CLOSE, withHandle(handle), `close ${handle}`);
      expectFailure(made, E.EBADF, CMD.READ, reading(handle), `read ${handle}`);
      expectFailure(made, E.EBADF, CMD.WRITE, writing(handle), `write ${handle}`);
      expectFailure(made, E.EBADF, CMD.SEEK, withHandle(handle), `seek ${handle}`);
      expectFailure(made, E.EBADF, CMD.READDIR, withHandle(handle), `readdir ${handle}`);
      expectFailure(made, E.EBADF, CMD.CLOSEDIR, withHandle(handle), `closedir ${handle}`);
    }
    // ディレクトリのハンドルに、ファイルの操作。
    expectFailure(made, E.EBADF, CMD.CLOSE, withHandle(2));
    expectFailure(made, E.EBADF, CMD.READ, reading(2));
    expectFailure(made, E.EBADF, CMD.WRITE, writing(2));
    expectFailure(made, E.EBADF, CMD.SEEK, withHandle(2));
    // ファイルのハンドルに、ディレクトリの操作。
    expectFailure(made, E.EBADF, CMD.READDIR, withHandle(0));
    expectFailure(made, E.EBADF, CMD.CLOSEDIR, withHandle(0));
    // モードに READ（WRITE）が無い。
    expectFailure(made, E.EBADF, CMD.WRITE, writing(0));
    expectFailure(made, E.EBADF, CMD.READ, reading(1));
  });

  it('手順の誤り ＋ 不正なハンドル → PROTOCOL（検査の順の 4 が 5 より先）', () => {
    const made = machine();
    expectFailure(made, E.PROTOCOL, CMD.READ, (io) => {
      setHandle(io, 200);
      setLength(io, 0);
    });
    expectFailure(made, E.PROTOCOL, CMD.READ, (io) => {
      setHandle(io, 200);
      setLength(io, 257);
    });
    expectFailure(made, E.PROTOCOL, CMD.WRITE, (io) => {
      setHandle(io, 200);
      setLength(io, 2);
      sendData(io, [1]);
    });
    expectFailure(made, E.PROTOCOL, CMD.CLOSE, (io) => {
      setHandle(io, 200);
      sendData(io, [1]);
    });
    expect(made.device.getState().counters.protocolViolations).toBe(4);
  });

  it('READ: 1・255・256 バイト。短い READ と、EOF', () => {
    const { io } = machine();
    const content = pattern(600, 11);
    putFile(io, '/f', content);
    expect(open(io, '/f', R).handle).toBe(0);
    let at = 0;
    for (const length of [1, 255, 256]) {
      const { reg, bytes } = read(io, 0, length);
      expect(reg).toMatchObject({ status: 0, length });
      expect([...bytes]).toEqual([...content.subarray(at, at + length)]);
      at += length;
    }
    // 残りは 88 バイト。
    const last = read(io, 0, 256);
    expect(last.reg).toMatchObject({ status: 0, length: 88 });
    expect([...last.bytes]).toEqual([...content.subarray(at)]);
    expect(read(io, 0, 256).reg).toMatchObject({ status: 0, length: 0 });
  });

  it.each([0, 1, 255, 256, 257, 512])('ファイルの長さ %i バイト: 書いて、読み戻す', (length) => {
    const { io } = machine();
    const content = pattern(length, length);
    putFile(io, '/f', content);
    expect(stat(io, '/f')).toMatchObject({ kind: FILE, size: length });
    expect([...getFile(io, '/f')]).toEqual([...content]);
  });

  it('SEEK: 大きさまでは動かせる。超えると EINVAL（穴を作らない）', () => {
    const made = machine();
    const { io } = made;
    const content = pattern(10);
    putFile(io, '/f', content);
    expect(open(io, '/f', RW).handle).toBe(0);
    expect(seek(io, 0, 10)).toMatchObject({ status: 0, argument: 10 });
    expect(seek(io, 0, 4)).toMatchObject({ status: 0, argument: 4 });
    expect([...read(io, 0, 3).bytes]).toEqual([...content.subarray(4, 7)]);
    expectFailure(made, E.EINVAL, CMD.SEEK, (target) => {
      setHandle(target, 0);
      setArgument(target, 11);
    });
    expectFailure(made, E.EINVAL, CMD.SEEK, (target) => {
      setHandle(target, 0);
      setArgument(target, 0xFFFFFFFF);
    });
    // 位置は、失敗の前のまま（7）。上書きして、確かめる。
    expect(write(io, 0, [0xEE])).toMatchObject({ status: 0, length: 1 });
    expect(close(io, 0).status).toBe(0);
    const expected = [...content];
    expected[7] = 0xEE;
    expect([...getFile(io, '/f')]).toEqual(expected);
  });
});

describe('HostFS のプロトコル: STAT・UNLINK・MKDIR（正本 4.8〜4.10）', () => {
  it('STAT の表の各行', () => {
    const made = machine();
    const { io } = made;
    putFile(io, '/f', pattern(260));
    expect(pathCommand(io, CMD.MKDIR, '/d').status).toBe(0);
    expect(stat(io, '/f')).toMatchObject({ reg: { status: 0, error: 0, length: 5 }, kind: FILE, size: 260 });
    expect(stat(io, '/d')).toMatchObject({ reg: { status: 0, length: 5 }, kind: DIRECTORY, size: 0 });
    expectFailure(made, E.ENOENT, CMD.STAT, withPath('/none'));
    expectFailure(made, E.ENOENT, CMD.STAT, withPath('/none/x'));
    expectFailure(made, E.ENOTDIR, CMD.STAT, withPath('/f/x'));
    expectFailure(made, E.EINVAL, CMD.STAT, withPath('f'));
    expectFailure(made, E.EINVAL, CMD.STAT, withPath('/d/'));
    expectFailure(made, E.EINVAL, CMD.STAT, withPath('/d/../f'));
    expectFailure(made, E.EINVAL, CMD.STAT, withPath(Uint8Array.of(0x2F, 0xFF)));
  });

  it('UNLINK の表の各行。開いているファイルは EBUSY（HP-06）', () => {
    const made = machine();
    const { io } = made;
    putFile(io, '/f', pattern(5));
    expect(pathCommand(io, CMD.MKDIR, '/d').status).toBe(0);
    expectFailure(made, E.ENOENT, CMD.UNLINK, withPath('/none/x'));
    expectFailure(made, E.ENOTDIR, CMD.UNLINK, withPath('/f/x'));
    expectFailure(made, E.ENOENT, CMD.UNLINK, withPath('/none'));
    expectFailure(made, E.EISDIR, CMD.UNLINK, withPath('/d'));
    expectFailure(made, E.EISDIR, CMD.UNLINK, withPath('/'));
    expectFailure(made, E.EISDIR, CMD.UNLINK, withPath('/dev'));
    expect(open(io, '/f', R).handle).toBe(0);
    expectFailure(made, E.EBUSY, CMD.UNLINK, withPath('/f'));
    expect(close(io, 0).status).toBe(0);
    expect(pathCommand(io, CMD.UNLINK, '/f')).toMatchObject({ status: 0, error: 0 });
    expectFailure(made, E.ENOENT, CMD.STAT, withPath('/f'));
  });

  it('MKDIR の表の各行', () => {
    const made = machine();
    const { io } = made;
    putFile(io, '/f', pattern(1));
    expect(pathCommand(io, CMD.MKDIR, '/d')).toMatchObject({ status: 0, error: 0 });
    expect(pathCommand(io, CMD.MKDIR, '/d/e').status).toBe(0);
    expectFailure(made, E.ENOENT, CMD.MKDIR, withPath('/none/x'));
    expectFailure(made, E.ENOTDIR, CMD.MKDIR, withPath('/f/x'));
    expectFailure(made, E.EEXIST, CMD.MKDIR, withPath('/d'));
    expectFailure(made, E.EEXIST, CMD.MKDIR, withPath('/f'));
    expectFailure(made, E.EEXIST, CMD.MKDIR, withPath('/'));
    expectFailure(made, E.EEXIST, CMD.MKDIR, withPath('/dev'));
    expectFailure(made, E.EINVAL, CMD.MKDIR, withPath('/dev/x'));
  });

  it('深さ: 16 までは作れ、17 は ENOSPC。深さ 16 のディレクトリの中に、ファイルは置ける', () => {
    const made = machine();
    const { io } = made;
    let path = '';
    for (let depth = 1; depth <= HOST_FS_MAX_DEPTH; depth++) {
      path += '/d';
      expect(pathCommand(io, CMD.MKDIR, path).status, `${depth}`).toBe(0);
    }
    expectFailure(made, E.ENOSPC, CMD.MKDIR, withPath(`${path}/d`));
    expect(open(io, `${path}/f`, WC).status).toBe(0);
  });

  it('RENAME・RMDIR は ENOSYS（入力があっても）。何も変わらない', () => {
    const made = machine();
    expect(pathCommand(made.io, CMD.MKDIR, '/d').status).toBe(0);
    for (const number of [CMD.RENAME, CMD.RMDIR]) {
      expectFailure(made, E.ENOSYS, number, withPath('/d'));
      expectFailure(made, E.ENOSYS, number, () => {});
    }
    expect(made.device.getState().counters.protocolViolations).toBe(0);
  });
});

describe('HostFS のプロトコル: OPENDIR・READDIR・CLOSEDIR（正本 4.11）', () => {
  it('一覧は、名前のバイト順。開いた時点の写し（後で足しても消しても、変わらない）', () => {
    const { io } = machine();
    putFile(io, '/b.txt', pattern(3));
    putFile(io, '/a.txt', pattern(300));
    expect(pathCommand(io, CMD.MKDIR, '/Z').status).toBe(0);
    expect(openDirectory(io, '/')).toMatchObject({ status: 0, handle: 0 });
    // 開いた後に、足して、消す。
    putFile(io, '/c.txt', pattern(1));
    expect(pathCommand(io, CMD.UNLINK, '/a.txt').status).toBe(0);
    const names: unknown[] = [];
    for (let turn = 0; ; turn++) {
      expect(turn, 'readdir: no end of the list').toBeLessThan(100);
      const { reg, entry } = readDirectory(io, 0);
      expect(reg.status).toBe(0);
      if (entry === undefined) {
        break;
      }
      expect(reg.length).toBe(5 + utf8(entry.name).length);
      names.push([entry.name, entry.kind, entry.size]);
    }
    expect(names).toEqual([
      ['Z', DIRECTORY, 0],
      ['a.txt', FILE, 300],
      ['b.txt', FILE, 3],
      ['dev', DIRECTORY, 0],
    ]);
    // 終わりの後も、0。
    expect(readDirectory(io, 0).reg).toMatchObject({ status: 0, length: 0 });
    expect(closeDirectory(io, 0).status).toBe(0);
  });

  it.each([
    ['U+FEFF', '\uFEFF'],
    ['U+200B', '\u200B'],
  ] as const)('先頭が %s の名前は、名前の一部（正本 3.3）。x・%s・%s x を、別の名前として返す', (_label, mark) => {
    // S4a-18 の 5。READDIR の名前を読む共通の関数は、BOM を消さず、不正な UTF-8 を、置き換えずに例外にする。
    // 見えない文字は、BOM のほかにもある（U+200B。正本 3.3 の禁止文字ではない。S4a-21 の 6）。デバイスも、
    // サービスも、テストの共通の関数も、消さない。
    const { io, fs } = machine();
    const names = ['x', mark, `${mark}x`];
    for (const name of names) {
      expect(fs.writeFile(`/${name}`, utf8(name))).toEqual({ ok: true, value: undefined });
    }
    expect(openDirectory(io, '/').handle).toBe(0);
    const listed: unknown[] = [];
    for (let turn = 0; ; turn++) {
      expect(turn, 'readdir: no end of the list').toBeLessThan(100);
      const { reg, entry } = readDirectory(io, 0);
      expect(reg.status).toBe(0);
      if (entry === undefined) {
        break;
      }
      listed.push([entry.name, reg.length, entry.size]);
    }
    // 名前のバイト順（`dev` = 64…、`x` = 78、U+FEFF = EF BB BF、U+200B = E2 80 8B）。LENGTH は、5 + 名前のバイト数。
    expect(listed).toEqual([
      ['dev', 8, 0],
      ['x', 6, 1],
      [mark, 8, 3],
      [`${mark}x`, 9, 4],
    ]);
    expect(closeDirectory(io, 0).status).toBe(0);
    // ゲストの STAT・OPEN・READ・UNLINK でも、3 つは、別の名前（S4a-19 の 9）。
    for (const name of names) {
      const bytes = utf8(name);
      expect(stat(io, `/${name}`), name).toMatchObject({ reg: { status: 0 }, kind: 1, size: bytes.length });
      const opened = open(io, `/${name}`, R);
      expect(opened, name).toMatchObject({ status: 0, argument: bytes.length });
      expect([...read(io, opened.handle, 16).bytes], name).toEqual([...bytes]);
      expect(close(io, opened.handle).status, name).toBe(0);
    }
    // 1 つずつ消す。消すたびに、消した名前だけが無くなり、残りは、中身も、そのまま（ゲストの操作で確かめる。
    // S4a-20 の 7）。
    let left = [...names];
    for (const victim of ['x', `${mark}x`]) {
      expect(pathCommand(io, CMD.UNLINK, `/${victim}`).status, victim).toBe(0);
      expect(stat(io, `/${victim}`).reg, victim).toMatchObject({ status: 1, error: E.ENOENT });
      left = left.filter((name) => name !== victim);
      for (const name of left) {
        const bytes = utf8(name);
        expect(stat(io, `/${name}`), `${victim} ${name}`).toMatchObject({ reg: { status: 0 }, kind: 1, size: bytes.length });
        const opened = open(io, `/${name}`, R);
        expect(opened.status, `${victim} ${name}`).toBe(0);
        expect([...read(io, opened.handle, 16).bytes], `${victim} ${name}`).toEqual([...bytes]);
        expect(close(io, opened.handle).status).toBe(0);
      }
    }
    expect(left).toEqual([mark]);
    expect(fs.readFile('/x').ok).toBe(false);
    expect(fs.readFile(`/${mark}x`).ok).toBe(false);
  });

  it('正規化で同じになる 2 つの名前（が と、か + 濁点）は、別の名前（正本 3.3）。READDIR・STAT・OPEN・READ', () => {
    // S4a-20 の 8。デバイスも、サービスも、テストの共通の関数も、名前を正規化しない（バイト列のまま比べる）。
    const { io, fs } = machine();
    const names = ['\u304C', '\u304B\u3099'];
    for (const name of names) {
      expect(fs.writeFile(`/${name}`, utf8(name))).toEqual({ ok: true, value: undefined });
    }
    expect(openDirectory(io, '/').handle).toBe(0);
    const listed: unknown[] = [];
    for (let turn = 0; ; turn++) {
      expect(turn, 'readdir: no end of the list').toBeLessThan(100);
      const { reg, entry } = readDirectory(io, 0);
      expect(reg.status).toBe(0);
      if (entry === undefined) {
        break;
      }
      listed.push([entry.name, reg.length, entry.size]);
    }
    // 名前のバイト順（か + 濁点 = E3 81 8B E3 82 99、が = E3 81 8C）。
    expect(listed).toEqual([
      ['dev', 8, 0],
      ['\u304B\u3099', 11, 6],
      ['\u304C', 8, 3],
    ]);
    expect(closeDirectory(io, 0).status).toBe(0);
    for (const name of names) {
      const bytes = utf8(name);
      expect(stat(io, `/${name}`), name).toMatchObject({ reg: { status: 0 }, kind: 1, size: bytes.length });
      const opened = open(io, `/${name}`, R);
      expect(opened, name).toMatchObject({ status: 0, argument: bytes.length });
      expect([...read(io, opened.handle, 16).bytes], name).toEqual([...bytes]);
      expect(close(io, opened.handle).status, name).toBe(0);
    }
  });

  it('READDIR の名前を読む共通の関数は、不正な UTF-8 を、置き換えずに例外にする', () => {
    // S4a-19 の 9。本物のデバイスは、不正な名前を INTERNAL にするので、共通の関数までは届かない。ここでは、
    // 決まった答えを返すポートで、共通の関数（テストの道具）だけを確かめる。
    const record = (name: readonly number[]): PortTarget => {
      const bytes = [1, 0, 0, 0, 0, ...name];
      let position = 0;
      return {
        read(port) {
          switch (port) {
            case 0x42:
              return bytes[position++] ?? 0x00;
            case 0x44:
              return bytes.length;
            default:
              return 0x00;
          }
        },
        write() {},
      };
    };
    // 正しい名前は、そのまま読める（BOM も、消さない）。
    expect(readDirectory(record([0xEF, 0xBB, 0xBF, 0x78]), 0).entry).toEqual({ kind: 1, size: 0, name: '\uFEFFx' });
    // 不正な UTF-8（続きのバイトだけ、長すぎる形、切れた形）は、U+FFFD にしない。
    for (const name of [[0x80], [0xC0, 0xAF], [0xE3, 0x81], [0x78, 0xFF]]) {
      expect(() => readDirectory(record(name), 0), String(name)).toThrow(TypeError);
    }
  });

  it('OPENDIR の検査の順', () => {
    const made = machine();
    putFile(made.io, '/f', pattern(1));
    expectFailure(made, E.ENOENT, CMD.OPENDIR, withPath('/none/x'));
    expectFailure(made, E.ENOTDIR, CMD.OPENDIR, withPath('/f/x'));
    expectFailure(made, E.ENOENT, CMD.OPENDIR, withPath('/none'));
    expectFailure(made, E.ENOTDIR, CMD.OPENDIR, withPath('/f'));
  });

  it('63 バイトの名前の 1 件（LENGTH = 68）', () => {
    const { io } = machine();
    const name = 'n'.repeat(63);
    putFile(io, `/${name}`, pattern(2));
    expect(pathCommand(io, CMD.UNLINK, '/none').status).toBe(1);
    expect(openDirectory(io, '/').handle).toBe(0);
    const first = readDirectory(io, 0);
    expect(first.entry?.name).toBe('dev');
    const second = readDirectory(io, 0);
    expect(second.reg.length).toBe(68);
    expect(second.entry).toEqual({ kind: FILE, size: 2, name });
  });
});

describe('HostFS のプロトコル: 予約のディレクトリ（正本 3.5）', () => {
  it('/dev の中には作れない（EINVAL）。ポートからの操作の後も、Export したイメージを Import できる', () => {
    const made = machine();
    const { io, fs } = made;
    expectFailure(made, E.EINVAL, CMD.OPEN, withPathAndMode('/dev/x', WC));
    expectFailure(made, E.EINVAL, CMD.OPEN, withPathAndMode('/dev/x', WCT));
    expectFailure(made, E.EINVAL, CMD.MKDIR, withPath('/dev/x'));
    // 中は空: OPEN と STAT は ENOENT、OPENDIR は空の一覧。
    expectFailure(made, E.ENOENT, CMD.OPEN, withPathAndMode('/dev/tty', R));
    expectFailure(made, E.ENOENT, CMD.STAT, withPath('/dev/tty'));
    expect(openDirectory(io, '/dev')).toMatchObject({ status: 0, handle: 0 });
    expect(readDirectory(io, 0).reg).toMatchObject({ status: 0, length: 0 });
    expect(closeDirectory(io, 0).status).toBe(0);
    // ほかの場所に作ってから、書き出して、別のサービスに読み込む。
    putFile(io, '/a.txt', utf8('hello'));
    expect(pathCommand(io, CMD.MKDIR, '/home').status).toBe(0);
    putFile(io, '/home/b.bin', pattern(257));
    const image = fs.exportImage();
    const other = initialFs();
    expect(other.importImage(image)).toEqual({ ok: true });
    expect(textOf(other.exportImage())).toBe(textOf(image));
  });
});

describe('HostFS のプロトコル: 上限と、分けた転送（正本 7 章・HP-11）', () => {
  it('1 ファイル 1 MiB: ちょうどまで書ける。次の 1 バイトは ENOSPC', () => {
    const made = machine();
    const { io, fs } = made;
    expect(open(io, '/big', WC).handle).toBe(0);
    const block = pattern(256, 5);
    for (let at = 0; at < HOST_FS_MAX_FILE_BYTES; at += 256) {
      const reg = write(io, 0, block);
      if (reg.status !== 0 || reg.length !== 256) {
        throw new Error(`Write failed at ${at}: ${JSON.stringify(reg)}`);
      }
    }
    expect(fs.stat('/big')).toMatchObject({ ok: true, value: { size: HOST_FS_MAX_FILE_BYTES } });
    expectFailure(made, E.ENOSPC, CMD.WRITE, (target) => {
      setHandle(target, 0);
      setLength(target, 1);
      sendData(target, [1]);
    });
    expect(close(io, 0).status).toBe(0);
    expect(stat(io, '/big')).toMatchObject({ kind: FILE, size: HOST_FS_MAX_FILE_BYTES });
    // 1 MiB のファイルを、読み戻す（終わりの 256 バイトと、EOF）。
    expect(open(io, '/big', R)).toMatchObject({ handle: 0, argument: HOST_FS_MAX_FILE_BYTES });
    expect(seek(io, 0, HOST_FS_MAX_FILE_BYTES - 256).status).toBe(0);
    expect([...read(io, 0, 256).bytes]).toEqual([...block]);
    expect(read(io, 0, 256).reg).toMatchObject({ status: 0, length: 0 });
  });

  it.each([
    [255, [255], true],
    [256, [256], true],
    [257, [256, 1], false],
  ] as const)(
    '1 ファイルの空きが %i バイトのときに、512 バイトを 256 バイトずつ書く',
    (free, accepted, secondFails) => {
      const made = machine();
      const { io, fs } = made;
      expect(fs.writeFile('/f', new Uint8Array(HOST_FS_MAX_FILE_BYTES - free))).toEqual({ ok: true, value: undefined });
      expect(open(io, '/f', WA).handle).toBe(0);
      const data = pattern(512, 9);
      const first = write(io, 0, data.subarray(0, 256));
      expect(first).toMatchObject({ status: 0, length: accepted[0] });
      if (secondFails) {
        // 1 バイトも入らないので、ENOSPC（ゲストの BIOS は、書けた合計を返す）。
        expectFailure(made, E.ENOSPC, CMD.WRITE, (target) => {
          setHandle(target, 0);
          setLength(target, 256);
          sendData(target, data.subarray(256));
        });
      } else {
        expect(write(io, 0, data.subarray(256))).toMatchObject({ status: 0, length: accepted[1] });
      }
      expect(close(io, 0).status).toBe(0);
      expect(stat(io, '/f')).toMatchObject({ size: HOST_FS_MAX_FILE_BYTES });
      // 入った分は、送った順の先頭。
      expect(open(io, '/f', R).handle).toBe(0);
      expect(seek(io, 0, HOST_FS_MAX_FILE_BYTES - free).status).toBe(0);
      const total = accepted.reduce((sum, value) => sum + value, 0);
      const tail = [...read(io, 0, 256).bytes, ...read(io, 0, 256).bytes];
      const expected = secondFails ? [...data.subarray(0, total)] : [...data.subarray(0, 256), ...data.subarray(256, 257)];
      expect(tail).toEqual(expected);
    },
  );

  /**
   * 正本 6.2 の、長い WRITE の手順（ゲストの BIOS が行うもの）。256 バイトずつ送り、
   * 返った LENGTH が 0 か、送った長さより長ければ EIO、短ければ止める。2 回目からの失敗は、
   * それまでの合計が 1 以上なら、合計を返す（HP-11）。合計には、返った LENGTH を足す。
   */
  function writeLong(
    io: PortTarget,
    handle: number,
    data: Uint8Array,
  ): { readonly commands: number; readonly total: number; readonly error: number | undefined } {
    let commands = 0;
    let total = 0;
    for (let at = 0; at < data.length; at += 256) {
      const part = data.subarray(at, at + 256);
      const reg = write(io, handle, part);
      commands++;
      if (reg.status !== 0) {
        return total >= 1 ? { commands, total, error: undefined } : { commands, total, error: reg.error };
      }
      if (reg.length === 0 || reg.length > part.length) {
        return total >= 1 ? { commands, total, error: undefined } : { commands, total, error: GUEST_EIO };
      }
      total += reg.length;
      if (reg.length < part.length) {
        break;
      }
    }
    return { commands, total, error: undefined };
  }

  it.each([
    [0, 1, 0, E.ENOSPC],
    [1, 1, 1, undefined],
    [255, 1, 255, undefined],
    [256, 2, 256, undefined],
    [257, 2, 257, undefined],
    [300, 2, 300, undefined],
    [511, 2, 511, undefined],
    [512, 2, 512, undefined],
    [600, 2, 512, undefined],
  ] as const)(
    '正本 6.2 の手順で、空きが %i バイトのときに 512 バイトを書く: コマンドは %i 回、返す合計は %i',
    (free, commands, total, error) => {
      // S4a-17 の 7。短い WRITE で止める（その後の、失敗するコマンドを送らない）。
      const made = machine();
      const { io, fs, device } = made;
      expect(fs.writeFile('/f', new Uint8Array(HOST_FS_MAX_FILE_BYTES - free))).toEqual({ ok: true, value: undefined });
      expect(open(io, '/f', WA).handle).toBe(0);
      const data = pattern(512, 9);
      const before = device.getState().counters.commands;
      expect(writeLong(io, 0, data)).toEqual({ commands, total, error });
      expect(device.getState().counters.commands - before).toBe(commands);
      expect(close(io, 0).status).toBe(0);
      const size = HOST_FS_MAX_FILE_BYTES - free + total;
      expect(stat(io, '/f')).toMatchObject({ kind: FILE, size });
      // 入った分は、送った順の先頭。
      expect(open(io, '/f', R).handle).toBe(0);
      expect(seek(io, 0, HOST_FS_MAX_FILE_BYTES - free).status).toBe(0);
      const tail = [...read(io, 0, 256).bytes, ...read(io, 0, 256).bytes, ...read(io, 0, 256).bytes];
      expect(tail).toEqual([...data.subarray(0, total)]);
    },
  );

  /**
   * WRITE のコマンドのたびに、決めた STATUS・ERROR・LENGTH を返す、試験用のポート（`writeLong` の手順だけを
   * 確かめる。本物のデバイスは、約束に合わない受け取りの長さを INTERNAL にするので、EIO の枝には、入らない）。
   * 決めた回数を超えて WRITE を送ると、例外。
   */
  function scriptedPort(answers: readonly { readonly status: number; readonly error?: number; readonly length: number }[]): {
    readonly io: PortTarget;
    readonly commands: () => number;
  } {
    let commands = 0;
    let current = { status: 0, error: 0, length: 0 };
    const io: PortTarget = {
      read(port) {
        switch (port) {
          case 0x40:
            return current.status;
          case 0x41:
            return current.error;
          case 0x44:
            return current.length & 0xFF;
          case 0x45:
            return (current.length >>> 8) & 0xFF;
          default:
            return 0x00;
        }
      },
      write(port, value) {
        if (port !== 0x40) {
          return;
        }
        const answer = value === CMD.WRITE ? answers[commands] : undefined;
        if (answer === undefined) {
          throw new Error(`Unexpected command ${value} (WRITE number ${commands + 1})`);
        }
        current = { status: answer.status, error: answer.error ?? 0, length: answer.length };
        commands++;
      },
    };
    return { io, commands: () => commands };
  }

  it.each([
    ['1 回目の LENGTH が 0', [{ status: 0, length: 0 }], 0, GUEST_EIO],
    ['1 回目の LENGTH が、送った長さより長い', [{ status: 0, length: 257 }], 0, GUEST_EIO],
    ['1 回目が失敗', [{ status: 1, error: E.ENOSPC, length: 0 }], 0, E.ENOSPC],
    ['1 回目が短い', [{ status: 0, length: 100 }], 100, undefined],
    ['2 回目の LENGTH が 0', [{ status: 0, length: 256 }, { status: 0, length: 0 }], 256, undefined],
    ['2 回目の LENGTH が、送った長さより長い', [{ status: 0, length: 256 }, { status: 0, length: 300 }], 256, undefined],
    ['2 回目が失敗', [{ status: 0, length: 256 }, { status: 1, error: E.ENOSPC, length: 0 }], 256, undefined],
    ['2 回目が短い', [{ status: 0, length: 256 }, { status: 0, length: 255 }], 511, undefined],
    [
      '3 回目（残りの 88 バイト）の LENGTH が、送った長さより長い',
      [{ status: 0, length: 256 }, { status: 0, length: 256 }, { status: 0, length: 89 }],
      512,
      undefined,
    ],
    ['すべて受け取る', [{ status: 0, length: 256 }, { status: 0, length: 256 }, { status: 0, length: 88 }], 600, undefined],
  ] as const)('正本 6.2 の手順（試験用のポートで、600 バイト）: %s → そこで止め、後の WRITE を送らない', (_label, answers, total, error) => {
    // S4a-18 の 10。EIO（返った LENGTH が 0 か、送った長さより長い）の枝。
    const port = scriptedPort(answers);
    expect(writeLong(port.io, 0, pattern(600, 9))).toEqual({ commands: answers.length, total, error });
    expect(port.commands()).toBe(answers.length);
  });

  it('FS 全体 4 MiB: 空きが 100 バイトなら、256 バイトの WRITE は 100 バイトだけ受け取り、次は ENOSPC', () => {
    const made = machine();
    const { io, fs } = made;
    for (const name of ['/a', '/b', '/c']) {
      expect(fs.writeFile(name, new Uint8Array(HOST_FS_MAX_FILE_BYTES)).ok).toBe(true);
    }
    expect(fs.writeFile('/d', new Uint8Array(HOST_FS_MAX_FILE_BYTES - 100 - 50)).ok).toBe(true);
    expect(HOST_FS_MAX_TOTAL_BYTES).toBe(4 * HOST_FS_MAX_FILE_BYTES);
    // 全体の空きは 150 バイト。別のファイルに 50 バイト書くと、残りは 100 バイト。
    putFile(io, '/e', pattern(50));
    expect(open(io, '/x', WC).handle).toBe(0);
    expect(write(io, 0, pattern(256))).toMatchObject({ status: 0, length: 100 });
    expectFailure(made, E.ENOSPC, CMD.WRITE, (target) => {
      setHandle(target, 0);
      setLength(target, 1);
      sendData(target, [1]);
    });
  });

  it('ファイルとディレクトリの数 1,024: ちょうどまで作れ、次は ENOSPC（OPEN の CREATE も、MKDIR も）', () => {
    const made = machine();
    const { io, fs } = made;
    // /dev が 1 つ。残りの 1,023 個を、ポートから作る（ファイルとディレクトリを混ぜる）。
    expect(pathCommand(io, CMD.MKDIR, '/d').status).toBe(0);
    for (let at = 0; at < HOST_FS_MAX_ENTRIES - 2; at++) {
      if (at % 2 === 0) {
        const opened = open(io, `/d/f${at}`, WC);
        if (opened.status !== 0) {
          throw new Error(`Create failed at ${at}: ${opened.error}`);
        }
        close(io, opened.handle);
      } else if (pathCommand(io, CMD.MKDIR, `/d/d${at}`).status !== 0) {
        throw new Error(`Mkdir failed at ${at}`);
      }
    }
    expect(fs.list('/d')).toMatchObject({ ok: true });
    expectFailure(made, E.ENOSPC, CMD.OPEN, withPathAndMode('/one-more', WC));
    expectFailure(made, E.ENOSPC, CMD.MKDIR, withPath('/one-more'));
    // 既にあるファイルは、開ける。1 つ消せば、作れる。
    expect(open(io, '/d/f0', R).status).toBe(0);
    expect(close(io, 0).status).toBe(0);
    expect(pathCommand(io, CMD.UNLINK, '/d/f0').status).toBe(0);
    expect(pathCommand(io, CMD.MKDIR, '/one-more').status).toBe(0);
  });
});

describe('HostFS のプロトコル: CLOSE・CLOSEDIR が失敗した（INTERNAL）ハンドル（正本 11 章）', () => {
  // S4a-17 の 13。`src/hostfs/` の close は、例外を投げない。ここは、close と closeDirectory を、1 度だけ
  // 例外にする包みを通して、ハンドルが表に残り、開いているものとして数えられ、やり直せることを確かめる。
  function failingCloseMachine(): { io: PortTarget; fs: ReturnType<typeof initialFs>; fail: { next: boolean } } {
    const fs = initialFs();
    const fail = { next: false };
    const provider: HostFsProvider = {
      connect(link) {
        const service = fs.connect(link);
        const failing = <Args extends unknown[], Result>(run: (...args: Args) => Result) =>
          (...args: Args): Result => {
            if (fail.next) {
              fail.next = false;
              throw new Error('close failed');
            }
            return run(...args);
          };
        return {
          ...service,
          close: failing((handle: number) => service.close(handle)),
          closeDirectory: failing((handle: number) => service.closeDirectory(handle)),
        };
      },
    };
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    return { io: board.io, fs, fail };
  }

  it('CLOSE: 失敗したハンドルは、表に残る（EBUSY の判定にも入る）。もう 1 度の CLOSE で、閉じる', () => {
    const { io, fs, fail } = failingCloseMachine();
    expect(fs.writeFile('/f', utf8('abc')).ok).toBe(true);
    expect(open(io, '/f', R).handle).toBe(0);
    setLength(io, 0x1234);
    setArgument(io, MARK_ARGUMENT);
    fail.next = true;
    expect(close(io, 0)).toEqual({ status: 1, error: E.INTERNAL, handle: 0, length: 0, argument: MARK_ARGUMENT });
    expect(fs.handles()).toEqual([{ handle: 0, kind: 'file', path: '/f', mode: R, position: 0 }]);
    // 開いているものとして数える: WRITE のあるモードでは開けず、次のハンドルは 1。読むこともできる。
    expect(open(io, '/f', W)).toMatchObject({ status: 1, error: E.EBUSY });
    expect([...read(io, 0, 3).bytes]).toEqual([...utf8('abc')]);
    expect(open(io, '/f', R)).toMatchObject({ status: 0, handle: 1 });
    expect(close(io, 1).status).toBe(0);
    // やり直すと、閉じる。
    expect(close(io, 0)).toMatchObject({ status: 0, error: 0, handle: 0 });
    expect(fs.handles()).toEqual([]);
    expect(open(io, '/f', W)).toMatchObject({ status: 0, handle: 0 });
  });

  it('CLOSEDIR: 成功は、HANDLE・LENGTH・ARGUMENT を変えない。失敗したハンドルは、表に残り、やり直せる', () => {
    const { io, fs, fail } = failingCloseMachine();
    expect(openDirectory(io, '/').handle).toBe(0);
    expect(openDirectory(io, '/dev').handle).toBe(1);
    // 成功: 何も置かない。
    setLength(io, 0x1234);
    setArgument(io, MARK_ARGUMENT);
    expect(closeDirectory(io, 1)).toEqual({ status: 0, error: 0, handle: 1, length: 0x1234, argument: MARK_ARGUMENT });
    expect(fs.handles().map((entry) => entry.handle)).toEqual([0]);
    // 失敗: ハンドルは残る。
    fail.next = true;
    expect(closeDirectory(io, 0)).toEqual({ status: 1, error: E.INTERNAL, handle: 0, length: 0, argument: MARK_ARGUMENT });
    expect(fs.handles()).toEqual([{ handle: 0, kind: 'directory', path: '/', position: 0, count: 1 }]);
    expect(readDirectory(io, 0).entry).toEqual({ kind: DIRECTORY, size: 0, name: 'dev' });
    expect(openDirectory(io, '/').handle).toBe(1);
    expect(closeDirectory(io, 1).status).toBe(0);
    expect(closeDirectory(io, 0)).toMatchObject({ status: 0, error: 0 });
    expect(fs.handles()).toEqual([]);
  });
});

describe('HostFS のプロトコル: 手順の誤りと、その次のコマンド（正本 11 章）', () => {
  it('あふれの後: RESET・RENAME・未定義の番号・普通のコマンド。その次のコマンドは、普通に動く', () => {
    const made = machine();
    const { io, device } = made;
    putFile(io, '/f', pattern(4));
    const overflow = (target: PortTarget): void => sendData(target, new Uint8Array(257).fill(0x2F));
    // RESET は、成功する。
    overflow(io);
    expect(command(io, CMD.RESET)).toMatchObject({ status: 0, error: 0 });
    expect(stat(io, '/f')).toMatchObject({ reg: { status: 0 }, size: 4 });
    // ほかは PROTOCOL で、その次は、普通に動く。
    for (const number of [CMD.RENAME, 0x00, 0x10, 0xFF, CMD.STAT, CMD.CLOSE, CMD.GET_VERSION]) {
      expectFailure(made, E.PROTOCOL, number, (target) => {
        overflow(target);
        setLength(target, 256);
      });
      expect(stat(io, '/f')).toMatchObject({ reg: { status: 0 }, size: 4 });
    }
    const counters: HostFsDeviceCounters = device.getState().counters;
    expect(counters.protocolViolations).toBe(7);
    expect(counters.discardedTransfers).toBe(1);
  });

  it('読み過ぎは、害が無い（0x00 が返り、数が増えるだけ。次のコマンドは動く）', () => {
    const { io, device } = machine();
    putFile(io, '/f', utf8('xyz'));
    expect(open(io, '/f', R).handle).toBe(0);
    setHandle(io, 0);
    setLength(io, 256);
    expect(command(io, CMD.READ)).toMatchObject({ status: 0, length: 3 });
    expect([...takeData(io, 6)]).toEqual([0x78, 0x79, 0x7A, 0, 0, 0]);
    expect(device.getState().counters.overreads).toBe(3);
    expect(read(io, 0, 256).reg).toMatchObject({ status: 0, length: 0 });
    expect(close(io, 0).status).toBe(0);
  });

  it('失敗したコマンドの前後で、HANDLE と ARGUMENT が変わらない（成功した OPEN は、変える）', () => {
    const { io } = machine();
    setHandle(io, 0xAA);
    const failed: Registers = open(io, '/none', R);
    expect(failed).toEqual({ status: 1, error: E.ENOENT, handle: 0xAA, length: 0, argument: R });
    const created = open(io, '/new', WC);
    expect(created).toEqual({ status: 0, error: 0, handle: 0, length: 4, argument: 0 });
  });
});
