import { describe, expect, it } from 'vitest';
import type { HostFsResult, HostFsService } from '../../src/core';
import {
  HOST_FS_MAX_ENTRIES,
  HOST_FS_MAX_FILE_BYTES,
  HOST_FS_MAX_TOTAL_BYTES,
  LREXOS_RESERVED_DIRECTORIES,
} from '../../src/hostfs';
import type { HostFs } from '../../src/hostfs';
import {
  E,
  MODE,
  R,
  WC,
  WCT,
  connectedFs,
  errorOf,
  getFile,
  makeDirectories,
  pattern,
  putFile,
  snapshot,
  textOf,
  utf8,
  valueOf,
} from '../helpers/host-fs';

// ゲストの操作（`HostFsService`。docs/architecture.md S4a-7 (g)）。正本は、LrexOS のリポジトリの
// docs/hostfs-protocol.md（版 0.12）。各テストの見出しに、正本の章と判断の番号（HP-xx）を書く。
// 要件は、Z80-Lens の要件書の Stage 4a（Z-04）と、LrexOS の HFS-03・HFS-04・FS-02・FS-05・FS-09・ERR-05。

const W = MODE.WRITE;
const RW = MODE.READ | MODE.WRITE;
const KIND_FILE = 1;
const KIND_DIRECTORY = 2;
const MIB = 1024 * 1024;

const a = (count: number): string => 'a'.repeat(count);

/** `/home` と、中身のある `/home/readme.txt` を持つ FS。 */
function sampleFs(): { fs: HostFs; guest: HostFsService } {
  const { fs, guest } = connectedFs();
  makeDirectories(guest, '/home', '/bin');
  putFile(guest, '/home/readme.txt', utf8('Welcome to LrexOS.\n'));
  return { fs, guest };
}

/** 一覧を、終わりまで読む。 */
function readAll(guest: HostFsService, path: string): { name: string; kind: number; size: number }[] {
  const handle = valueOf(guest.openDirectory(utf8(path)));
  const entries: { name: string; kind: number; size: number }[] = [];
  for (;;) {
    const entry = valueOf(guest.readDirectory(handle));
    if (entry === undefined) {
      break;
    }
    entries.push({ name: textOf(entry.name), kind: entry.kind, size: entry.size });
  }
  valueOf(guest.closeDirectory(handle));
  return entries;
}

describe('呼ぶ側の約束（S4a-7 (d)。違反は、値ではなく例外）', () => {
  const { guest } = sampleFs();
  const path = utf8('/home/readme.txt');

  it.each([
    ['open: パスが Uint8Array でない', () => guest.open('/home' as unknown as Uint8Array, R), TypeError],
    ['open: パスが 257 バイト', () => guest.open(new Uint8Array(257).fill(0x61), R), RangeError],
    ['open: モードが負', () => guest.open(path, -1), RangeError],
    ['open: モードが 32 ビットを超える', () => guest.open(path, 0x100000000), RangeError],
    ['open: モードが整数でない', () => guest.open(path, 1.5), RangeError],
    ['close: ハンドルが 256', () => guest.close(256), RangeError],
    ['close: ハンドルが負', () => guest.close(-1), RangeError],
    ['read: 長さが 0', () => guest.read(0, 0), RangeError],
    ['read: 長さが 257', () => guest.read(0, 257), RangeError],
    ['read: ハンドルが NaN', () => guest.read(Number.NaN, 1), RangeError],
    ['write: データが空', () => guest.write(0, new Uint8Array(0)), RangeError],
    ['write: データが 257 バイト', () => guest.write(0, new Uint8Array(257)), RangeError],
    ['write: データが配列', () => guest.write(0, [1, 2] as unknown as Uint8Array), TypeError],
    ['seek: ハンドルが 256', () => guest.seek(256, 0), RangeError],
    ['seek: 位置が負', () => guest.seek(0, -1), RangeError],
    ['seek: 位置が 32 ビットを超える', () => guest.seek(0, 0x100000000), RangeError],
    ['stat: パスが文字列', () => guest.stat('/' as unknown as Uint8Array), TypeError],
    ['unlink: パスが 257 バイト', () => guest.unlink(new Uint8Array(257)), RangeError],
    ['mkdir: パスが undefined', () => guest.mkdir(undefined as unknown as Uint8Array), TypeError],
    ['openDirectory: パスが 257 バイト', () => guest.openDirectory(new Uint8Array(257)), RangeError],
    ['readDirectory: ハンドルが 256', () => guest.readDirectory(256), RangeError],
    ['closeDirectory: ハンドルが文字列', () => guest.closeDirectory('0' as unknown as number), RangeError],
  ] as const)('%s', (_label, call, errorType) => {
    expect(call).toThrow(errorType);
  });

  it('約束の境界の値は、値で答える（256 バイトのパスは ENAMETOOLONG、ハンドル 255 は EBADF）', () => {
    expect(errorOf(guest.stat(new Uint8Array(256).fill(0x61)))).toBe(E.ENAMETOOLONG);
    expect(errorOf(guest.stat(new Uint8Array(0)))).toBe(E.EINVAL);
    expect(errorOf(guest.close(255))).toBe(E.EBADF);
    expect(errorOf(guest.read(255, 256))).toBe(E.EBADF);
    expect(errorOf(guest.write(255, new Uint8Array(256)))).toBe(E.EBADF);
    expect(errorOf(guest.seek(255, 0xFFFFFFFF))).toBe(E.EBADF);
    expect(errorOf(guest.open(path, 0xFFFFFFFF))).toBe(E.EINVAL);
  });
});

describe('STAT（正本 4.8）と、パスの解決（正本 3.4）', () => {
  const { guest } = sampleFs();

  it('ルートはディレクトリで、大きさは 0', () => {
    expect(valueOf(guest.stat(utf8('/')))).toEqual({ kind: KIND_DIRECTORY, size: 0 });
  });

  it('ファイルは、種類 1 と大きさ。ディレクトリは、種類 2 と 0', () => {
    expect(valueOf(guest.stat(utf8('/home/readme.txt')))).toEqual({ kind: KIND_FILE, size: 19 });
    expect(valueOf(guest.stat(utf8('/home')))).toEqual({ kind: KIND_DIRECTORY, size: 0 });
  });

  it.each([
    ['最後の名前が無い', '/home/none', E.ENOENT],
    ['途中の名前が無い', '/none/x', E.ENOENT],
    ['途中の名前がファイル', '/home/readme.txt/x', E.ENOTDIR],
    ['途中の名前がファイル（その先も無い）', '/home/readme.txt/x/y', E.ENOTDIR],
    ['途中の 1 つ目が無く、2 つ目も無い', '/none/none/x', E.ENOENT],
    ['パスの形（相対パス）', 'home', E.EINVAL],
    ['パスの形（64 バイトの名前）', `/${a(64)}`, E.ENAMETOOLONG],
  ])('%s', (_label, path, error) => {
    expect(errorOf(guest.stat(utf8(path)))).toBe(error);
  });

  it('名前の大文字と小文字は、区別する（正本 HP-02）', () => {
    expect(errorOf(guest.stat(utf8('/Home')))).toBe(E.ENOENT);
    expect(errorOf(guest.stat(utf8('/home/README.TXT')))).toBe(E.ENOENT);
  });

  it('Unicode の正規化はしない（合成済みの「が」と、分解した「が」は、別の名前。正本 HP-02）', () => {
    const { guest: other } = connectedFs();
    putFile(other, '/\u304C', utf8('composed'));
    expect(errorOf(other.stat(utf8('/\u304B\u3099')))).toBe(E.ENOENT);
    putFile(other, '/\u304B\u3099', utf8('decomposed!'));
    expect(valueOf(other.stat(utf8('/\u304C'))).size).toBe(8);
    expect(valueOf(other.stat(utf8('/\u304B\u3099'))).size).toBe(11);
  });
});

describe('OPEN（正本 4.4）', () => {
  it('無いファイルを CREATE で開くと、空のファイルができ、ハンドル 0・大きさ 0 が返る', () => {
    const { fs, guest } = sampleFs();
    expect(valueOf(guest.open(utf8('/home/new.txt'), WC))).toEqual({ handle: 0, size: 0 });
    expect(valueOf(guest.stat(utf8('/home/new.txt')))).toEqual({ kind: KIND_FILE, size: 0 });
    expect(fs.handles()).toEqual([{ handle: 0, kind: 'file', path: '/home/new.txt', mode: WC, position: 0 }]);
  });

  it('あるファイルを開くと、開いた時点の大きさが返り、位置は 0', () => {
    const { fs, guest } = sampleFs();
    expect(valueOf(guest.open(utf8('/home/readme.txt'), R))).toEqual({ handle: 0, size: 19 });
    expect(fs.handles()).toEqual([{ handle: 0, kind: 'file', path: '/home/readme.txt', mode: R, position: 0 }]);
  });

  it('あるファイルを CREATE で開いても、エラーにならず、中身は残る', () => {
    const { guest } = sampleFs();
    expect(valueOf(guest.open(utf8('/home/readme.txt'), WC))).toEqual({ handle: 0, size: 19 });
    valueOf(guest.close(0));
    expect(textOf(getFile(guest, '/home/readme.txt'))).toBe('Welcome to LrexOS.\n');
  });

  it('TRUNCATE で開くと、大きさが 0 になる', () => {
    const { guest } = sampleFs();
    expect(valueOf(guest.open(utf8('/home/readme.txt'), W | MODE.TRUNCATE))).toEqual({ handle: 0, size: 0 });
    expect(valueOf(guest.stat(utf8('/home/readme.txt'))).size).toBe(0);
  });

  it.each([
    ['READ も WRITE も無い（0）', 0],
    ['CREATE だけ', MODE.CREATE],
    ['READ と CREATE（WRITE 無し）', MODE.READ | MODE.CREATE],
    ['READ と TRUNCATE（WRITE 無し）', MODE.READ | MODE.TRUNCATE],
    ['READ と APPEND（WRITE 無し）', MODE.READ | MODE.APPEND],
    ['ビット 5', MODE.READ | 0x20],
    ['ビット 8', MODE.READ | 0x100],
    ['ビット 31', (MODE.READ | 0x80000000) >>> 0],
    ['ビット 5（WRITE と）', W | 0x20],
  ])('不正なモード（%s）は EINVAL で、何も変えない', (_label, mode) => {
    const { fs, guest } = sampleFs();
    const before = snapshot(fs);
    expect(errorOf(guest.open(utf8('/home/readme.txt'), mode))).toBe(E.EINVAL);
    expect(errorOf(guest.open(utf8('/home/new.txt'), mode))).toBe(E.EINVAL);
    expect(snapshot(fs)).toEqual(before);
  });

  it.each([
    ['READ', MODE.READ],
    ['WRITE', W],
    ['READ と WRITE', RW],
    ['WRITE と CREATE', WC],
    ['WRITE と TRUNCATE', W | MODE.TRUNCATE],
    ['WRITE と APPEND', W | MODE.APPEND],
    ['5 つとも', 0x1F],
  ])('正しいモード（%s）は、あるファイルを開ける', (_label, mode) => {
    const { guest } = sampleFs();
    expect(valueOf(guest.open(utf8('/home/readme.txt'), mode)).handle).toBe(0);
  });

  it.each([
    ['途中の名前が無い', '/none/x', WC, E.ENOENT],
    ['途中の名前がファイル', '/home/readme.txt/x', WC, E.ENOTDIR],
    ['ディレクトリ', '/home', R, E.EISDIR],
    ['ディレクトリ（WRITE と CREATE）', '/home', WC, E.EISDIR],
    ['ルート', '/', R, E.EISDIR],
    ['無くて、CREATE が無い（READ）', '/home/none', R, E.ENOENT],
    ['無くて、CREATE が無い（WRITE）', '/home/none', W, E.ENOENT],
    ['無くて、CREATE が無い（WRITE と TRUNCATE）', '/home/none', W | MODE.TRUNCATE, E.ENOENT],
  ])('%s', (_label, path, mode, error) => {
    const { fs, guest } = sampleFs();
    const before = snapshot(fs);
    expect(errorOf(guest.open(utf8(path), mode))).toBe(error);
    expect(snapshot(fs)).toEqual(before);
  });

  describe('複数の誤りに当たる場合（正本 4.0・3.4・11 章。要件 ERR-05）', () => {
    const { guest } = sampleFs();

    it.each([
      ['不正なモード ＋ 無い親 → EINVAL（モードが先）', '/missing/x', 0, E.EINVAL],
      ['不正なモード ＋ ファイルの親 → EINVAL（モードが先）', '/home/readme.txt/x', MODE.CREATE, E.EINVAL],
      ['不正なモード ＋ 128 バイトのパス → ENAMETOOLONG（パスの形が先）', `/${a(63)}/${a(63)}`, 0, E.ENAMETOOLONG],
      ['不正なモード ＋ 相対パス → EINVAL（パスの形）', 'x', 0, E.EINVAL],
      ['不正なモード ＋ 64 バイトの名前 → ENAMETOOLONG（パスの形が先）', `/${a(64)}`, 0x20, E.ENAMETOOLONG],
      ['不正なモード ＋ ディレクトリ → EINVAL（モードが先）', '/home', MODE.READ | MODE.CREATE, E.EINVAL],
      ['無い親 ＋ CREATE 無し → ENOENT（途中の名前）', '/missing/x', R, E.ENOENT],
      ['ファイルの親 ＋ CREATE 無し → ENOTDIR（途中の名前が先）', '/home/readme.txt/x', R, E.ENOTDIR],
    ])('%s', (_label, path, mode, error) => {
      expect(errorOf(guest.open(utf8(path), mode))).toBe(error);
    });
  });
});

describe('同時に開ける組み合わせ（正本 4.4 の EBUSY、HP-04。要件 FS-09）', () => {
  const path = utf8('/home/readme.txt');

  it('読むだけのハンドルは、同じファイルに、いくつでも開け、位置は別々', () => {
    const { fs, guest } = sampleFs();
    expect(valueOf(guest.open(path, R)).handle).toBe(0);
    expect(valueOf(guest.open(path, R)).handle).toBe(1);
    expect(textOf(valueOf(guest.read(0, 8)))).toBe('Welcome ');
    expect(textOf(valueOf(guest.read(1, 3)))).toBe('Wel');
    expect(textOf(valueOf(guest.read(0, 2)))).toBe('to');
    expect(fs.handles().map(({ position }) => position)).toEqual([10, 3]);
  });

  it.each([
    ['WRITE', W],
    ['WRITE と TRUNCATE', W | MODE.TRUNCATE],
    ['WRITE と APPEND', W | MODE.APPEND],
    ['READ と WRITE', RW],
    ['WRITE と CREATE', WC],
    ['WRITE と CREATE と TRUNCATE', WCT],
  ])('READ で開いているファイルを、%s で開くと EBUSY で、大きさ・内容・ハンドルの表が変わらない', (_label, mode) => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(path, R));
    valueOf(guest.read(0, 5));
    const before = snapshot(fs);
    expect(errorOf(guest.open(path, mode))).toBe(E.EBUSY);
    expect(snapshot(fs)).toEqual(before);
    expect(valueOf(guest.stat(path)).size).toBe(19);
  });

  it.each([
    ['WRITE', W],
    ['READ と WRITE', RW],
    ['WRITE と APPEND', W | MODE.APPEND],
  ])('%s で開いているファイルは、READ でも WRITE でも開けない（EBUSY）', (_label, mode) => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(path, mode));
    const before = snapshot(fs);
    for (const other of [R, W, RW, W | MODE.TRUNCATE, W | MODE.APPEND, WC]) {
      expect(errorOf(guest.open(path, other))).toBe(E.EBUSY);
    }
    expect(snapshot(fs)).toEqual(before);
  });

  it('閉じた後は、開ける（読むハンドルを、すべて閉じてから）', () => {
    const { guest } = sampleFs();
    valueOf(guest.open(path, R));
    valueOf(guest.open(path, R));
    valueOf(guest.close(0));
    expect(errorOf(guest.open(path, W))).toBe(E.EBUSY);
    valueOf(guest.close(1));
    expect(valueOf(guest.open(path, W)).handle).toBe(0);
    valueOf(guest.close(0));
    expect(valueOf(guest.open(path, R)).handle).toBe(0);
  });

  it('ほかのファイルは、関係なく開ける', () => {
    const { guest } = sampleFs();
    valueOf(guest.open(path, RW));
    expect(valueOf(guest.open(utf8('/home/other.txt'), WC)).handle).toBe(1);
  });

  it('ハンドルが 16 個とも使用中のとき、開いているファイルを WRITE のあるモードで開くと、EMFILE ではなく EBUSY', () => {
    const { fs, guest } = sampleFs();
    for (let handle = 0; handle < 16; handle++) {
      expect(valueOf(guest.open(path, R)).handle).toBe(handle);
    }
    const before = snapshot(fs);
    expect(errorOf(guest.open(path, W))).toBe(E.EBUSY);
    expect(errorOf(guest.open(path, W | MODE.TRUNCATE))).toBe(E.EBUSY);
    // 読むだけなら、組み合わせは許されるので、ハンドルの数に当たる。
    expect(errorOf(guest.open(path, R))).toBe(E.EMFILE);
    expect(snapshot(fs)).toEqual(before);
  });
});

describe('ハンドルの数と番号（正本 1 章・4.4・4.11・7 章）', () => {
  it('17 個目の OPEN は EMFILE。無いファイルを CREATE で開いても、ファイルは作られない（すべてか無しか）', () => {
    const { fs, guest } = sampleFs();
    for (let handle = 0; handle < 16; handle++) {
      valueOf(guest.open(utf8('/home/readme.txt'), R));
    }
    const before = snapshot(fs);
    expect(errorOf(guest.open(utf8('/home/new.txt'), WC))).toBe(E.EMFILE);
    expect(errorOf(guest.stat(utf8('/home/new.txt')))).toBe(E.ENOENT);
    expect(errorOf(guest.openDirectory(utf8('/home')))).toBe(E.EMFILE);
    expect(snapshot(fs)).toEqual(before);
    // 1 つ閉じれば、開ける。
    valueOf(guest.close(7));
    expect(valueOf(guest.open(utf8('/home/new.txt'), WC)).handle).toBe(7);
  });

  it('ハンドルが 16 個とも使用中で、数も上限のとき、無いファイルを CREATE で開くと、ENOSPC ではなく EMFILE（正本 4.4 の表の順）', () => {
    const { fs, guest } = connectedFs();
    for (let index = 0; index < HOST_FS_MAX_ENTRIES; index++) {
      valueOf(guest.close(valueOf(guest.open(utf8(`/f${index}`), WC)).handle));
    }
    for (let handle = 0; handle < 16; handle++) {
      valueOf(guest.open(utf8('/f0'), R));
    }
    const before = snapshot(fs);
    expect(errorOf(guest.open(utf8('/over'), WC))).toBe(E.EMFILE);
    expect(snapshot(fs)).toEqual(before);
    // ハンドルが空けば、数の上限に当たる。
    valueOf(guest.close(15));
    expect(errorOf(guest.open(utf8('/over'), WC))).toBe(E.ENOSPC);
  });

  it('ハンドルが 16 個とも使用中のとき、あるファイルを TRUNCATE で開くと EMFILE で、中身は空にならない（Codex H1-M01）', () => {
    const { fs, guest } = sampleFs();
    for (let handle = 0; handle < 16; handle++) {
      valueOf(guest.openDirectory(utf8('/')));
    }
    const before = snapshot(fs);
    expect(errorOf(guest.open(utf8('/home/readme.txt'), W | MODE.TRUNCATE))).toBe(E.EMFILE);
    expect(errorOf(guest.open(utf8('/home/readme.txt'), WCT))).toBe(E.EMFILE);
    expect(snapshot(fs)).toEqual(before);
    expect(textOf(valueOf(fs.readFile('/home/readme.txt')))).toBe('Welcome to LrexOS.\n');
  });

  it('EMFILE は、ENOENT（CREATE 無し）より後、作るより前', () => {
    const { guest } = sampleFs();
    for (let handle = 0; handle < 16; handle++) {
      valueOf(guest.openDirectory(utf8('/')));
    }
    expect(errorOf(guest.open(utf8('/home/none'), R))).toBe(E.ENOENT);
    expect(errorOf(guest.open(utf8('/home'), R))).toBe(E.EISDIR);
    expect(errorOf(guest.open(utf8('/home/none'), WC))).toBe(E.EMFILE);
    expect(errorOf(guest.openDirectory(utf8('/none')))).toBe(E.ENOENT);
    expect(errorOf(guest.openDirectory(utf8('/home/readme.txt')))).toBe(E.ENOTDIR);
  });

  it('ファイルとディレクトリで 1 つの表を共有し、空いている最小の番号を割り当てる', () => {
    const { fs, guest } = sampleFs();
    expect(valueOf(guest.open(utf8('/home/readme.txt'), R)).handle).toBe(0);
    expect(valueOf(guest.openDirectory(utf8('/home')))).toBe(1);
    expect(valueOf(guest.open(utf8('/home/readme.txt'), R)).handle).toBe(2);
    // 正本 11 章の例: 0・1 を開き、0 を閉じてから OPENDIR すると 0。
    valueOf(guest.close(0));
    expect(valueOf(guest.openDirectory(utf8('/')))).toBe(0);
    valueOf(guest.closeDirectory(1));
    valueOf(guest.close(2));
    expect(valueOf(guest.open(utf8('/home/a'), WC)).handle).toBe(1);
    expect(valueOf(guest.openDirectory(utf8('/bin')))).toBe(2);
    expect(fs.handles()).toEqual([
      { handle: 0, kind: 'directory', path: '/', position: 0, count: 2 },
      { handle: 1, kind: 'file', path: '/home/a', mode: WC, position: 0 },
      { handle: 2, kind: 'directory', path: '/bin', position: 0, count: 0 },
    ]);
  });

  it('CLOSE は、ファイルのハンドルだけを閉じる。CLOSEDIR は、ディレクトリのハンドルだけを閉じる（正本 4.5・4.11）', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    valueOf(guest.openDirectory(utf8('/home')));
    const before = snapshot(fs);
    expect(errorOf(guest.close(1))).toBe(E.EBADF);
    expect(errorOf(guest.closeDirectory(0))).toBe(E.EBADF);
    expect(errorOf(guest.close(2))).toBe(E.EBADF);
    expect(errorOf(guest.closeDirectory(2))).toBe(E.EBADF);
    expect(errorOf(guest.close(16))).toBe(E.EBADF);
    expect(errorOf(guest.closeDirectory(16))).toBe(E.EBADF);
    expect(errorOf(guest.close(255))).toBe(E.EBADF);
    expect(snapshot(fs)).toEqual(before);
    valueOf(guest.close(0));
    valueOf(guest.closeDirectory(1));
    expect(errorOf(guest.close(0))).toBe(E.EBADF);
    expect(errorOf(guest.closeDirectory(1))).toBe(E.EBADF);
    expect(fs.handles()).toEqual([]);
  });

  it('reset は、すべてのハンドルを閉じ、ファイルの木は変えない（正本 4.2）。閉じた後は、書くために開ける', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    valueOf(guest.openDirectory(utf8('/')));
    valueOf(guest.open(utf8('/home/w.txt'), WC));
    const image = snapshot(fs).image;
    guest.reset();
    expect(snapshot(fs)).toEqual({ image, handles: [] });
    expect(errorOf(guest.read(0, 1))).toBe(E.EBADF);
    expect(errorOf(guest.readDirectory(2))).toBe(E.EBADF);
    // 「開いている数」が戻っているので、EBUSY にならない。
    expect(valueOf(guest.open(utf8('/home/readme.txt'), W)).handle).toBe(0);
    expect(valueOf(guest.open(utf8('/home/w.txt'), W)).handle).toBe(1);
    valueOf(guest.close(0));
    valueOf(guest.unlink(utf8('/home/readme.txt')));
    // 16 個とも使用中でも、すべて閉じる（最後の番号まで）。
    guest.reset();
    for (let handle = 0; handle < 16; handle++) {
      if (handle % 2 === 0) {
        valueOf(guest.open(utf8('/home/w.txt'), R));
      } else {
        valueOf(guest.openDirectory(utf8('/home')));
      }
    }
    expect(fs.handles()).toHaveLength(16);
    guest.reset();
    expect(fs.handles()).toEqual([]);
    expect(errorOf(guest.close(14))).toBe(E.EBADF);
    expect(errorOf(guest.closeDirectory(15))).toBe(E.EBADF);
    valueOf(guest.unlink(utf8('/home/w.txt')));
    // 何も開いていないときの reset も、何も変えない。
    guest.reset();
    guest.reset();
    expect(fs.handles()).toEqual([]);
  });
});

describe('READ と WRITE（正本 4.6）', () => {
  it.each([
    ['READ: ハンドルが閉じている', (guest: HostFsService) => guest.read(3, 1)],
    ['READ: ハンドルが 16 以上', (guest: HostFsService) => guest.read(16, 1)],
    ['READ: ディレクトリのハンドル', (guest: HostFsService) => guest.read(1, 1)],
    ['READ: モードに READ が無い', (guest: HostFsService) => guest.read(2, 1)],
    ['WRITE: ハンドルが閉じている', (guest: HostFsService) => guest.write(3, utf8('x'))],
    ['WRITE: ハンドルが 16 以上', (guest: HostFsService) => guest.write(16, utf8('x'))],
    ['WRITE: ディレクトリのハンドル', (guest: HostFsService) => guest.write(1, utf8('x'))],
    ['WRITE: モードに WRITE が無い', (guest: HostFsService) => guest.write(0, utf8('x'))],
  ])('%s は EBADF で、何も変えない', (_label, call) => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    valueOf(guest.openDirectory(utf8('/home')));
    valueOf(guest.open(utf8('/home/w.txt'), WC));
    // どのハンドルも、位置を 0 から進めておく（失敗で、位置が 0 に戻る誤りを、見つけるため。Codex K1-M02）。
    valueOf(guest.read(0, 5));
    valueOf(guest.readDirectory(1));
    valueOf(guest.write(2, utf8('abc')));
    const before = snapshot(fs);
    expect(before.handles.map(({ position }) => position)).toEqual([5, 1, 3]);
    expect(errorOf(call(guest))).toBe(E.EBADF);
    expect(snapshot(fs)).toEqual(before);
    // 失敗の後も、同じ位置から続く（読む側は 6 バイト目から。書く側は、4 バイト目に書く）。
    expect(textOf(valueOf(guest.read(0, 2)))).toBe('me');
    expect(valueOf(guest.write(2, utf8('d')))).toBe(1);
    valueOf(guest.close(2));
    expect(textOf(getFile(guest, '/home/w.txt'))).toBe('abcd');
  });

  it.each([0, 1, 255, 256, 257, 511, 512, 513, 4095, 4096, 4097, 8192, 10_000])(
    '長さ %i のファイルを、256 バイトずつ書いて読むと、同じ中身になる（転送の境界）',
    (length) => {
      const { guest } = connectedFs();
      const content = pattern(length, length);
      putFile(guest, '/f', content);
      expect(valueOf(guest.stat(utf8('/f'))).size).toBe(length);
      expect(getFile(guest, '/f')).toEqual(content);
    },
  );

  it.each([1, 255, 256])('1 回に %i バイトずつの READ・WRITE', (chunk) => {
    const { guest } = connectedFs();
    const content = pattern(1000, chunk);
    const { handle } = valueOf(guest.open(utf8('/f'), WC | MODE.READ));
    for (let at = 0; at < content.length; at += chunk) {
      const part = content.slice(at, at + chunk);
      expect(valueOf(guest.write(handle, part))).toBe(part.length);
    }
    expect(valueOf(guest.seek(handle, 0))).toBe(0);
    const out: number[] = [];
    for (;;) {
      const bytes = valueOf(guest.read(handle, chunk));
      if (bytes.length === 0) {
        break;
      }
      expect(bytes.length).toBeLessThanOrEqual(chunk);
      out.push(...bytes);
    }
    expect(Uint8Array.from(out)).toEqual(content);
  });

  it('短い READ は、終わりに着いたとき。EOF の後の READ は、長さ 0（何度でも）', () => {
    const { fs, guest } = connectedFs();
    putFile(guest, '/f', pattern(300));
    valueOf(guest.open(utf8('/f'), R));
    expect(valueOf(guest.read(0, 256))).toHaveLength(256);
    expect(valueOf(guest.read(0, 256))).toEqual(pattern(300).slice(256));
    expect(valueOf(guest.read(0, 256))).toHaveLength(0);
    expect(valueOf(guest.read(0, 1))).toHaveLength(0);
    expect(fs.handles()[0]).toMatchObject({ position: 300 });
  });

  it('空のファイルの READ は、長さ 0', () => {
    const { guest } = connectedFs();
    valueOf(guest.open(utf8('/empty'), WC | MODE.READ));
    expect(valueOf(guest.read(0, 256))).toHaveLength(0);
  });

  it('1 MiB のファイルを、書いて読む（1 ファイルの上限ちょうど）', () => {
    const { guest } = connectedFs();
    const content = pattern(MIB, 7);
    putFile(guest, '/big', content);
    expect(valueOf(guest.stat(utf8('/big'))).size).toBe(MIB);
    expect(getFile(guest, '/big')).toEqual(content);
  });

  it('途中の位置への WRITE は、その場所を書き換え、大きさは、終わりが超えた分だけ広がる', () => {
    const { guest } = connectedFs();
    putFile(guest, '/f', utf8('0123456789'));
    valueOf(guest.open(utf8('/f'), RW));
    valueOf(guest.seek(0, 3));
    expect(valueOf(guest.write(0, utf8('abc')))).toBe(3);
    expect(valueOf(guest.stat(utf8('/f'))).size).toBe(10);
    valueOf(guest.seek(0, 8));
    expect(valueOf(guest.write(0, utf8('WXYZ')))).toBe(4);
    expect(valueOf(guest.stat(utf8('/f'))).size).toBe(12);
    valueOf(guest.close(0));
    expect(textOf(getFile(guest, '/f'))).toBe('012abc67WXYZ');
  });

  it('かたまりの境界（4 KiB）をまたぐ読み書き', () => {
    const { guest } = connectedFs();
    const content = pattern(9000, 3);
    putFile(guest, '/f', content);
    valueOf(guest.open(utf8('/f'), RW));
    valueOf(guest.seek(0, 4000));
    const patch = pattern(256, 99);
    expect(valueOf(guest.write(0, patch))).toBe(256);
    valueOf(guest.seek(0, 3990));
    const expected = content.slice();
    expected.set(patch, 4000);
    expect(valueOf(guest.read(0, 256))).toEqual(expected.slice(3990, 4246));
    valueOf(guest.seek(0, 8100));
    expect(valueOf(guest.read(0, 256))).toEqual(expected.slice(8100, 8356));
    valueOf(guest.close(0));
    expect(getFile(guest, '/f')).toEqual(expected);
  });

  it('APPEND のハンドルは、位置を変えても、常に末尾に書く（正本 4.6・4.7）', () => {
    const { fs, guest } = connectedFs();
    putFile(guest, '/log', utf8('one\n'));
    valueOf(guest.open(utf8('/log'), RW | MODE.APPEND));
    expect(fs.handles()[0]).toMatchObject({ position: 0 });
    expect(valueOf(guest.write(0, utf8('two\n')))).toBe(4);
    expect(fs.handles()[0]).toMatchObject({ position: 8 });
    expect(valueOf(guest.seek(0, 0))).toBe(0);
    expect(textOf(valueOf(guest.read(0, 3)))).toBe('one');
    expect(valueOf(guest.write(0, utf8('three\n')))).toBe(6);
    expect(fs.handles()[0]).toMatchObject({ position: 14 });
    valueOf(guest.close(0));
    expect(textOf(getFile(guest, '/log'))).toBe('one\ntwo\nthree\n');
  });

  it('渡したバイト列・返ったバイト列を、後で書き換えても、ファイルの中身は変わらない（S4a-7 (d)）', () => {
    const { guest } = connectedFs();
    const data = utf8('original');
    valueOf(guest.open(utf8('/f'), WC | MODE.READ));
    valueOf(guest.write(0, data));
    data.fill(0x58);
    valueOf(guest.seek(0, 0));
    const first = valueOf(guest.read(0, 8));
    expect(textOf(first)).toBe('original');
    first.fill(0x59);
    valueOf(guest.seek(0, 0));
    expect(textOf(valueOf(guest.read(0, 8)))).toBe('original');
  });
});

describe('SEEK（正本 4.7）', () => {
  it('位置を変え、新しい位置を返す。大きさちょうどは通り、超えると EINVAL（穴を作らない）', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    expect(valueOf(guest.seek(0, 11))).toBe(11);
    expect(textOf(valueOf(guest.read(0, 6)))).toBe('LrexOS');
    expect(valueOf(guest.seek(0, 19))).toBe(19);
    expect(valueOf(guest.read(0, 1))).toHaveLength(0);
    const before = snapshot(fs);
    expect(errorOf(guest.seek(0, 20))).toBe(E.EINVAL);
    expect(errorOf(guest.seek(0, 0xFFFFFFFF))).toBe(E.EINVAL);
    expect(snapshot(fs)).toEqual(before);
    expect(valueOf(guest.seek(0, 0))).toBe(0);
  });

  it('不正なハンドル・ディレクトリのハンドルは EBADF（位置の検査より先）', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.openDirectory(utf8('/home')));
    const before = snapshot(fs);
    expect(errorOf(guest.seek(0, 0))).toBe(E.EBADF);
    expect(errorOf(guest.seek(1, 0))).toBe(E.EBADF);
    expect(errorOf(guest.seek(16, 0))).toBe(E.EBADF);
    expect(errorOf(guest.seek(1, 0xFFFFFFFF))).toBe(E.EBADF);
    expect(snapshot(fs)).toEqual(before);
  });

  it('書くだけのハンドルでも、位置は変えられる', () => {
    const { guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), W));
    expect(valueOf(guest.seek(0, 8))).toBe(8);
    valueOf(guest.write(0, utf8('TO')));
    valueOf(guest.close(0));
    expect(textOf(getFile(guest, '/home/readme.txt'))).toBe('Welcome TO LrexOS.\n');
  });
});

describe('UNLINK（正本 4.9、HP-06）', () => {
  it('ファイルを消す。内容の合計と数も戻る', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.unlink(utf8('/home/readme.txt')));
    expect(errorOf(guest.stat(utf8('/home/readme.txt')))).toBe(E.ENOENT);
    expect(valueOf(fs.list('/home'))).toEqual([]);
  });

  it.each([
    ['途中の名前が無い', '/none/x', E.ENOENT],
    ['途中の名前がファイル', '/home/readme.txt/x', E.ENOTDIR],
    ['無い', '/home/none', E.ENOENT],
    ['ディレクトリ', '/home', E.EISDIR],
    ['空のディレクトリ', '/bin', E.EISDIR],
    ['ルート', '/', E.EISDIR],
  ])('%s', (_label, path, error) => {
    const { fs, guest } = sampleFs();
    const before = snapshot(fs);
    expect(errorOf(guest.unlink(utf8(path)))).toBe(error);
    expect(snapshot(fs)).toEqual(before);
  });

  it.each([
    ['READ', R],
    ['WRITE', W],
  ])('%s で開いているファイルは消せない（EBUSY）。閉じれば消せる', (_label, mode) => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), mode));
    const before = snapshot(fs);
    expect(errorOf(guest.unlink(utf8('/home/readme.txt')))).toBe(E.EBUSY);
    expect(snapshot(fs)).toEqual(before);
    valueOf(guest.close(0));
    valueOf(guest.unlink(utf8('/home/readme.txt')));
  });

  it('一覧のハンドルが開いていても、中のファイルは消せる（ディレクトリのハンドルは、ファイルを開いていない）', () => {
    const { guest } = sampleFs();
    valueOf(guest.openDirectory(utf8('/home')));
    valueOf(guest.unlink(utf8('/home/readme.txt')));
  });
});

describe('MKDIR（正本 4.10）', () => {
  it('空のディレクトリを作る', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.mkdir(utf8('/home/work')));
    expect(valueOf(guest.stat(utf8('/home/work')))).toEqual({ kind: KIND_DIRECTORY, size: 0 });
    expect(valueOf(fs.list('/home/work'))).toEqual([]);
  });

  it.each([
    ['途中の名前が無い（親のディレクトリが無い）', '/none/x', E.ENOENT],
    ['途中の名前がファイル', '/home/readme.txt/x', E.ENOTDIR],
    ['同じ名前のファイルがある', '/home/readme.txt', E.EEXIST],
    ['同じ名前のディレクトリがある', '/home', E.EEXIST],
    ['ルート', '/', E.EEXIST],
  ])('%s', (_label, path, error) => {
    const { fs, guest } = sampleFs();
    const before = snapshot(fs);
    expect(errorOf(guest.mkdir(utf8(path)))).toBe(error);
    expect(snapshot(fs)).toEqual(before);
  });

  it('深さ 16 までは作れ、17 は ENOSPC。深さ 16 のディレクトリの中にも、ファイルは置ける（正本 7 章）', () => {
    const { fs, guest } = connectedFs();
    let path = '';
    for (let depth = 1; depth <= 16; depth++) {
      path += '/d';
      valueOf(guest.mkdir(utf8(path)));
    }
    const before = snapshot(fs);
    expect(errorOf(guest.mkdir(utf8(`${path}/d`)))).toBe(E.ENOSPC);
    expect(snapshot(fs)).toEqual(before);
    putFile(guest, `${path}/file`, utf8('deep'));
    expect(textOf(getFile(guest, `${path}/file`))).toBe('deep');
    // 深さ 17 の場所でも、あるものは EEXIST が先（表の順）。
    expect(errorOf(guest.mkdir(utf8(`${path}/file`)))).toBe(E.EEXIST);
  });
});

describe('OPENDIR・READDIR・CLOSEDIR（正本 4.11、HP-07、HP-02）', () => {
  it('一覧は、名前のバイト順。種類と大きさが付く。`.`・`..` は含まない', () => {
    const { guest } = connectedFs();
    makeDirectories(guest, '/d', '/d/sub', '/d/Zdir');
    putFile(guest, '/d/b.txt', utf8('bb'));
    putFile(guest, '/d/a.txt', utf8('a'));
    putFile(guest, '/d/B.txt', utf8('BBB'));
    putFile(guest, '/d/あ', utf8('kana'));
    putFile(guest, '/d/a-b', new Uint8Array(0));
    expect(readAll(guest, '/d')).toEqual([
      { name: 'B.txt', kind: KIND_FILE, size: 3 },
      { name: 'Zdir', kind: KIND_DIRECTORY, size: 0 },
      { name: 'a-b', kind: KIND_FILE, size: 0 },
      { name: 'a.txt', kind: KIND_FILE, size: 1 },
      { name: 'b.txt', kind: KIND_FILE, size: 2 },
      { name: 'sub', kind: KIND_DIRECTORY, size: 0 },
      { name: 'あ', kind: KIND_FILE, size: 4 },
    ]);
  });

  it('補助面の文字の名前は、U+FFFF の名前より後（UTF-8 のバイト順。JavaScript の文字列の順ではない）', () => {
    const { guest } = connectedFs();
    putFile(guest, '/\u{10000}', utf8('x'));
    putFile(guest, '/\uFFFF', utf8('x'));
    putFile(guest, '/\uE000', utf8('x'));
    expect(readAll(guest, '/').map(({ name }) => name)).toEqual(['\uE000', '\uFFFF', '\u{10000}']);
  });

  it('ルートと、空のディレクトリ', () => {
    const { guest } = sampleFs();
    expect(readAll(guest, '/')).toEqual([
      { name: 'bin', kind: KIND_DIRECTORY, size: 0 },
      { name: 'home', kind: KIND_DIRECTORY, size: 0 },
    ]);
    expect(readAll(guest, '/bin')).toEqual([]);
  });

  it('一覧の終わりの後も、READDIR は、終わり（undefined）を返す', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.openDirectory(utf8('/home')));
    expect(textOf(valueOf(guest.readDirectory(0))!.name)).toBe('readme.txt');
    expect(valueOf(guest.readDirectory(0))).toBeUndefined();
    expect(valueOf(guest.readDirectory(0))).toBeUndefined();
    expect(fs.handles()).toEqual([{ handle: 0, kind: 'directory', path: '/home', position: 1, count: 1 }]);
  });

  it('開いた時点の一覧を写して持つ。後からの追加・削除・書き込みで、一覧も大きさも変わらない（HP-07）', () => {
    const { guest } = sampleFs();
    putFile(guest, '/home/b', utf8('12345'));
    valueOf(guest.openDirectory(utf8('/home')));
    putFile(guest, '/home/a', utf8('new'));
    valueOf(guest.unlink(utf8('/home/readme.txt')));
    putFile(guest, '/home/b', utf8('1'));
    valueOf(guest.mkdir(utf8('/home/c')));
    const names: string[] = [];
    for (;;) {
      const entry = valueOf(guest.readDirectory(0));
      if (entry === undefined) {
        break;
      }
      names.push(`${textOf(entry.name)}:${entry.size}`);
    }
    expect(names).toEqual(['b:5', 'readme.txt:19']);
    valueOf(guest.closeDirectory(0));
    expect(readAll(guest, '/home').map(({ name, size }) => `${name}:${size}`)).toEqual(['a:3', 'b:1', 'c:0']);
  });

  it('返った名前を書き換えても、一覧も、木の名前も変わらない', () => {
    const { guest } = sampleFs();
    valueOf(guest.openDirectory(utf8('/home')));
    valueOf(guest.openDirectory(utf8('/home')));
    valueOf(guest.readDirectory(0))!.name.fill(0x58);
    expect(textOf(valueOf(guest.readDirectory(1))!.name)).toBe('readme.txt');
    expect(valueOf(guest.stat(utf8('/home/readme.txt'))).size).toBe(19);
  });

  it.each([
    ['途中の名前が無い', '/none/x', E.ENOENT],
    ['途中の名前がファイル', '/home/readme.txt/x', E.ENOTDIR],
    ['無い', '/none', E.ENOENT],
    ['ファイル', '/home/readme.txt', E.ENOTDIR],
  ])('OPENDIR: %s', (_label, path, error) => {
    const { fs, guest } = sampleFs();
    const before = snapshot(fs);
    expect(errorOf(guest.openDirectory(utf8(path)))).toBe(error);
    expect(snapshot(fs)).toEqual(before);
  });

  it('READDIR: 不正なハンドル・ファイルのハンドルは EBADF', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    const before = snapshot(fs);
    expect(errorOf(guest.readDirectory(0))).toBe(E.EBADF);
    expect(errorOf(guest.readDirectory(1))).toBe(E.EBADF);
    expect(errorOf(guest.readDirectory(16))).toBe(E.EBADF);
    expect(snapshot(fs)).toEqual(before);
  });
});

describe('上限（正本 7 章。ちょうどと、1 つ超え）', () => {
  it('名前は 63 バイト、パスは 127 バイトまで', () => {
    const { guest } = connectedFs();
    valueOf(guest.mkdir(utf8(`/${a(63)}`)));
    expect(errorOf(guest.mkdir(utf8(`/${a(64)}`)))).toBe(E.ENAMETOOLONG);
    putFile(guest, `/${a(63)}/${a(62)}`, utf8('127'));
    expect(errorOf(guest.open(utf8(`/${a(63)}/${a(63)}`), WC))).toBe(E.ENAMETOOLONG);
    expect(textOf(getFile(guest, `/${a(63)}/${a(62)}`))).toBe('127');
  });

  it('1 ファイルは 1 MiB まで。入る分だけ受け取り、1 バイトも入らなければ ENOSPC（位置も大きさも変えない）', () => {
    const { fs, guest } = connectedFs();
    putFile(guest, '/big', pattern(MIB - 100));
    valueOf(guest.open(utf8('/big'), W | MODE.APPEND));
    expect(valueOf(guest.write(0, pattern(256, 1)))).toBe(100);
    expect(valueOf(guest.stat(utf8('/big'))).size).toBe(HOST_FS_MAX_FILE_BYTES);
    // 位置は、受け取った分だけ進む（渡した 256 バイトの分ではない）。
    expect(fs.handles()[0]).toMatchObject({ position: HOST_FS_MAX_FILE_BYTES });
    const before = snapshot(fs);
    expect(errorOf(guest.write(0, pattern(256, 2)))).toBe(E.ENOSPC);
    expect(errorOf(guest.write(0, pattern(1, 2)))).toBe(E.ENOSPC);
    expect(snapshot(fs)).toEqual(before);
    valueOf(guest.close(0));
    // 受け取った 100 バイトは、渡したデータの先頭の 100 バイト。
    valueOf(guest.open(utf8('/big'), R));
    valueOf(guest.seek(0, MIB - 100));
    expect(valueOf(guest.read(0, 256))).toEqual(pattern(256, 1).slice(0, 100));
  });

  it('APPEND のハンドルの WRITE が ENOSPC のとき、位置は末尾に動かない（正本 11 章の「すべてか無しか」）', () => {
    const { fs, guest } = connectedFs();
    putFile(guest, '/big', pattern(MIB));
    valueOf(guest.open(utf8('/big'), RW | MODE.APPEND));
    valueOf(guest.seek(0, 10));
    const before = snapshot(fs);
    expect(before.handles[0]).toMatchObject({ position: 10 });
    expect(errorOf(guest.write(0, pattern(256, 1)))).toBe(E.ENOSPC);
    expect(snapshot(fs)).toEqual(before);
    // 位置は 10 のままなので、そこから読める。
    expect(valueOf(guest.read(0, 4))).toEqual(pattern(MIB).slice(10, 14));
  });

  it('上限ちょうどのファイルでも、途中の書き換えは通る（空きを使わない）', () => {
    const { guest } = connectedFs();
    putFile(guest, '/big', pattern(MIB));
    valueOf(guest.open(utf8('/big'), RW));
    valueOf(guest.seek(0, MIB - 256));
    expect(valueOf(guest.write(0, pattern(256, 5)))).toBe(256);
    valueOf(guest.seek(0, MIB - 10));
    // 終わりをまたぐ書き込みは、終わりまでの分だけ。
    expect(valueOf(guest.write(0, pattern(256, 6)))).toBe(10);
  });

  /** 全体の空きが `free` バイトになるまで、1 MiB のファイルで埋める。 */
  function fillTotal(guest: HostFsService, fs: HostFs, free: number): void {
    for (let index = 0; index < 3; index++) {
      valueOf(fs.writeFile(`/fill${index}`, new Uint8Array(MIB)));
    }
    valueOf(fs.writeFile('/fill3', new Uint8Array(MIB - free)));
    expect(valueOf(guest.stat(utf8('/fill3'))).size).toBe(MIB - free);
  }

  it.each([
    [255, [255, E.ENOSPC]],
    [256, [256, E.ENOSPC]],
    [257, [256, 1]],
    [512, [256, 256]],
    [0, [E.ENOSPC, E.ENOSPC]],
    [1, [1, E.ENOSPC]],
  ] as const)(
    'FS 全体は 4 MiB まで。空きが %i バイトのときに、256 バイトを 2 回書く（正本 11 章の「分けた転送」、HP-11）',
    (free, [first, second]) => {
      const { fs, guest } = connectedFs();
      fillTotal(guest, fs, free);
      valueOf(guest.open(utf8('/x'), WC));
      const results = [guest.write(0, pattern(256, 1)), guest.write(0, pattern(256, 2))].map((result) =>
        result.ok ? result.value : -result.error,
      );
      expect(results).toEqual([first, second].map((value) => (value === E.ENOSPC ? -E.ENOSPC : value)));
      const written = results.reduce((sum, value) => sum + Math.max(value, 0), 0);
      expect(valueOf(guest.stat(utf8('/x'))).size).toBe(written);
      expect(written).toBe(Math.min(free, 512));
      // 位置は、受け取った分だけ進んでいる。
      expect(fs.handles()[0]).toMatchObject({ position: written });
    },
  );

  it.each([
    [3, 15, '全体の空きが、先に効く'],
    [13, 20, '1 ファイルの上限が、先に効く'],
  ] as const)(
    '書き換えから、広げるほうへ移る WRITE: 空きが %i バイトなら、%i バイトを受け取り、位置も大きさも、そこまで（%s。Codex K1-M01）',
    (free, accepted, _label) => {
      const { fs, guest } = connectedFs();
      // `/x` は、1 ファイルの上限の 8 バイト手前まで。全体の空きは、`free` バイト。
      valueOf(fs.writeFile('/fill0', new Uint8Array(MIB)));
      valueOf(fs.writeFile('/fill1', new Uint8Array(MIB)));
      valueOf(fs.writeFile('/fill2', new Uint8Array(MIB - 16)));
      valueOf(fs.writeFile('/z', new Uint8Array(24 - free)));
      valueOf(fs.writeFile('/x', pattern(MIB - 8)));
      valueOf(guest.open(utf8('/x'), RW));
      // 終わりの 12 バイト手前から、256 バイトを書く: 12 バイトは書き換え（空きを使わない）。その先は、広げる。
      const start = MIB - 20;
      valueOf(guest.seek(0, start));
      expect(valueOf(guest.write(0, pattern(256, 9)))).toBe(accepted);
      expect(fs.handles()[0]).toMatchObject({ position: start + accepted });
      expect(valueOf(guest.stat(utf8('/x'))).size).toBe(start + accepted);
      // 次の 1 バイトは、入らない。位置も大きさも、そのまま。
      const before = snapshot(fs);
      expect(errorOf(guest.write(0, pattern(1)))).toBe(E.ENOSPC);
      expect(snapshot(fs)).toEqual(before);
      // 書いた所は、渡したデータの先頭の `accepted` バイト。その前は、元のまま。
      valueOf(guest.seek(0, start - 10));
      expect(valueOf(guest.read(0, 256))).toEqual(
        Uint8Array.from([...pattern(MIB - 8).slice(start - 10, start), ...pattern(256, 9).slice(0, accepted)]),
      );
    },
  );

  it('全体が上限のとき、ファイルを消すか、空にすると、その分だけ書ける。今の大きさの中の書き換えは通る', () => {
    const { fs, guest } = connectedFs();
    fillTotal(guest, fs, 0);
    expect(HOST_FS_MAX_TOTAL_BYTES).toBe(4 * MIB);
    valueOf(guest.open(utf8('/fill3'), RW));
    valueOf(guest.seek(0, 100));
    expect(valueOf(guest.write(0, pattern(256)))).toBe(256);
    valueOf(guest.seek(0, MIB - 3));
    expect(valueOf(guest.write(0, pattern(256)))).toBe(3);
    expect(errorOf(guest.write(0, pattern(256)))).toBe(E.ENOSPC);
    valueOf(guest.close(0));
    // 空のファイルは、作れる（内容の合計を使わない）。
    valueOf(guest.open(utf8('/x'), WC));
    expect(errorOf(guest.write(0, pattern(1)))).toBe(E.ENOSPC);
    // TRUNCATE で空ける。
    valueOf(guest.close(valueOf(guest.open(utf8('/fill0'), W | MODE.TRUNCATE)).handle));
    expect(valueOf(guest.write(0, pattern(256)))).toBe(256);
    // UNLINK で空ける。
    valueOf(guest.unlink(utf8('/fill1')));
    expect(valueOf(guest.write(0, pattern(256)))).toBe(256);
  });

  it('UNLINK は、消したファイルの大きさの分だけ、空きを戻す（ちょうど）', () => {
    const { fs, guest } = connectedFs();
    fillTotal(guest, fs, 0);
    valueOf(fs.writeFile('/fill3', new Uint8Array(300)));
    // 空きは MiB - 300。300 バイトのファイルを消すと、ちょうど 1 MiB 空く。
    valueOf(guest.unlink(utf8('/fill3')));
    valueOf(fs.writeFile('/again', new Uint8Array(MIB - 1)));
    valueOf(guest.open(utf8('/x'), WC));
    expect(valueOf(guest.write(0, pattern(256)))).toBe(1);
    expect(errorOf(guest.write(0, pattern(256)))).toBe(E.ENOSPC);
  });

  it('ファイルとディレクトリの数は、ルートを除いて 1,024 まで。超える OPEN（CREATE）と MKDIR は ENOSPC', () => {
    const { fs, guest } = connectedFs();
    valueOf(guest.mkdir(utf8('/d')));
    for (let index = 1; index < HOST_FS_MAX_ENTRIES - 1; index++) {
      valueOf(guest.close(valueOf(guest.open(utf8(`/d/f${index}`), WC)).handle));
    }
    // 1,023 個ある。1,024 個目は作れる。
    valueOf(guest.mkdir(utf8('/last')));
    const before = snapshot(fs);
    expect(errorOf(guest.open(utf8('/over'), WC))).toBe(E.ENOSPC);
    expect(errorOf(guest.mkdir(utf8('/over')))).toBe(E.ENOSPC);
    expect(errorOf(guest.mkdir(utf8('/last/over')))).toBe(E.ENOSPC);
    expect(snapshot(fs)).toEqual(before);
    expect(fs.handles()).toEqual([]);
    // あるファイルは、開ける（作らないので）。
    valueOf(guest.close(valueOf(guest.open(utf8('/d/f1'), WC)).handle));
    // 1 つ消せば、1 つ作れる。
    valueOf(guest.unlink(utf8('/d/f1')));
    valueOf(guest.mkdir(utf8('/over')));
    expect(errorOf(guest.open(utf8('/over/x'), WC))).toBe(E.ENOSPC);
  });
});

describe('予約のディレクトリ（正本 3.5、HP-14。LrexOS では /dev）', () => {
  function devFs(): { fs: HostFs; guest: HostFsService } {
    const { fs, guest } = connectedFs({ reservedDirectories: LREXOS_RESERVED_DIRECTORIES });
    makeDirectories(guest, '/dev', '/home');
    return { fs, guest };
  }

  it('LrexOS の予約のディレクトリは /dev', () => {
    expect(LREXOS_RESERVED_DIRECTORIES).toEqual(['/dev']);
  });

  it('サービスは、予約のディレクトリを作らない（はじめは、ルートだけ）', () => {
    const { fs, guest } = connectedFs({ reservedDirectories: LREXOS_RESERVED_DIRECTORIES });
    expect(valueOf(fs.list('/'))).toEqual([]);
    expect(errorOf(guest.stat(utf8('/dev')))).toBe(E.ENOENT);
    // 予約のディレクトリそのものは、作れる（親はルートで、予約ではない）。
    valueOf(guest.mkdir(utf8('/dev')));
  });

  it.each([
    ['OPEN（WRITE と CREATE）', (guest: HostFsService) => guest.open(utf8('/dev/x'), WC)],
    ['OPEN（READ と WRITE と CREATE）', (guest: HostFsService) => guest.open(utf8('/dev/tty'), RW | MODE.CREATE)],
    ['MKDIR', (guest: HostFsService) => guest.mkdir(utf8('/dev/x'))],
  ])('中に作る操作（%s）は EINVAL で、FS は変わらない', (_label, call) => {
    const { fs, guest } = devFs();
    const before = snapshot(fs);
    expect(errorOf(call(guest))).toBe(E.EINVAL);
    expect(snapshot(fs)).toEqual(before);
  });

  it('ほかの操作は、ふつうに動く（中は空なので、OPEN と STAT は ENOENT、OPENDIR は空の一覧）', () => {
    const { guest } = devFs();
    expect(errorOf(guest.open(utf8('/dev/tty'), R))).toBe(E.ENOENT);
    expect(errorOf(guest.open(utf8('/dev/tty'), W))).toBe(E.ENOENT);
    expect(errorOf(guest.stat(utf8('/dev/tty')))).toBe(E.ENOENT);
    expect(valueOf(guest.stat(utf8('/dev')))).toEqual({ kind: KIND_DIRECTORY, size: 0 });
    expect(readAll(guest, '/dev')).toEqual([]);
    expect(errorOf(guest.unlink(utf8('/dev')))).toBe(E.EISDIR);
    expect(errorOf(guest.mkdir(utf8('/dev')))).toBe(E.EEXIST);
    expect(errorOf(guest.unlink(utf8('/dev/x')))).toBe(E.ENOENT);
  });

  it('予約は、そのパスだけ。同じ名前の、ほかの場所のディレクトリには、作れる', () => {
    const { guest } = devFs();
    valueOf(guest.mkdir(utf8('/home/dev')));
    putFile(guest, '/home/dev/x', utf8('ok'));
    putFile(guest, '/device', utf8('ok'));
  });

  it('深い場所の予約のディレクトリも、パスの全部で見分ける（途中までが同じ、後ろだけが同じ場所は、予約ではない）', () => {
    const { fs, guest } = connectedFs({ reservedDirectories: ['/a/b/dev'] });
    makeDirectories(guest, '/a', '/a/b', '/a/b/dev', '/b', '/b/dev', '/dev', '/a/dev', '/a/b/c', '/a/b/c/dev');
    const before = snapshot(fs);
    expect(errorOf(guest.open(utf8('/a/b/dev/x'), WC))).toBe(E.EINVAL);
    expect(errorOf(guest.mkdir(utf8('/a/b/dev/x')))).toBe(E.EINVAL);
    expect(snapshot(fs)).toEqual(before);
    for (const directory of ['/b/dev', '/dev', '/a/dev', '/a/b/c/dev', '/a/b']) {
      putFile(guest, `${directory}/x`, utf8('ok'));
    }
  });

  it('表の順: 予約（EINVAL）は、ENOENT（CREATE 無し）より後、EMFILE と数の上限より前', () => {
    const { fs, guest } = devFs();
    // 数を上限（1,024）にし、ハンドルも 16 個とも使う。
    for (let index = 2; index < HOST_FS_MAX_ENTRIES; index++) {
      valueOf(guest.close(valueOf(guest.open(utf8(`/home/f${index}`), WC)).handle));
    }
    for (let handle = 0; handle < 16; handle++) {
      valueOf(guest.openDirectory(utf8('/')));
    }
    const before = snapshot(fs);
    expect(errorOf(guest.open(utf8('/dev/x'), WC))).toBe(E.EINVAL);
    expect(errorOf(guest.open(utf8('/dev/x'), R))).toBe(E.ENOENT);
    expect(errorOf(guest.mkdir(utf8('/dev/x')))).toBe(E.EINVAL);
    // 予約でない場所なら、ハンドルと数の上限に当たる。
    expect(errorOf(guest.open(utf8('/home/x'), WC))).toBe(E.EMFILE);
    expect(errorOf(guest.mkdir(utf8('/home/x')))).toBe(E.ENOSPC);
    expect(snapshot(fs)).toEqual(before);
  });

  it('表の順（MKDIR、正本 4.10）: 数が上限でも、途中の名前・EEXIST・予約が先', () => {
    const { fs, guest } = devFs();
    for (let index = 2; index < HOST_FS_MAX_ENTRIES; index++) {
      valueOf(guest.close(valueOf(guest.open(utf8(`/home/f${index}`), WC)).handle));
    }
    const before = snapshot(fs);
    expect(errorOf(guest.mkdir(utf8('/none/x')))).toBe(E.ENOENT);
    expect(errorOf(guest.mkdir(utf8('/home/f2/x')))).toBe(E.ENOTDIR);
    expect(errorOf(guest.mkdir(utf8('/home')))).toBe(E.EEXIST);
    expect(errorOf(guest.mkdir(utf8('/home/f2')))).toBe(E.EEXIST);
    expect(errorOf(guest.mkdir(utf8('/')))).toBe(E.EEXIST);
    expect(errorOf(guest.mkdir(utf8('/dev/x')))).toBe(E.EINVAL);
    expect(errorOf(guest.mkdir(utf8('/home/x')))).toBe(E.ENOSPC);
    expect(snapshot(fs)).toEqual(before);
  });

  it('ポートからの操作の後も、Export したイメージを Import できる', () => {
    const { fs, guest } = devFs();
    putFile(guest, '/home/a.txt', utf8('abc'));
    guest.open(utf8('/dev/x'), WC);
    guest.mkdir(utf8('/dev/y'));
    const image = fs.exportImage();
    expect(fs.importImage(image)).toEqual({ ok: true });
    expect(fs.exportImage()).toEqual(image);
  });
});

describe('すべてか無しか: 失敗した操作は、中の数え方（内容の合計・数・開いている数）も変えない（Codex H1-M01）', () => {
  // 書き出したイメージとハンドルの表には、中の数え方は出ない。失敗する操作を並べた後で、残りの空き・
  // 残りの数・開ける組み合わせを、ちょうどまで使って確かめる。
  it('失敗を並べた後も、空きはちょうど、数はちょうど、開いている数は元のまま', () => {
    const { fs, guest } = connectedFs({ reservedDirectories: LREXOS_RESERVED_DIRECTORIES });
    makeDirectories(guest, '/dev', '/home');
    // 内容の合計を、上限の 300 バイト手前にする。数は、上限の 2 つ手前にする。
    for (let index = 0; index < 3; index++) {
      valueOf(fs.writeFile(`/fill${index}`, new Uint8Array(MIB)));
    }
    valueOf(fs.writeFile('/fill3', new Uint8Array(MIB - 300)));
    // 深さ 16 のディレクトリの並び（16 個）も作っておく。
    let deepest = '';
    for (let depth = 1; depth <= 16; depth++) {
      deepest += `/c${depth}`;
      valueOf(guest.mkdir(utf8(deepest)));
    }
    for (let index = 22; index < HOST_FS_MAX_ENTRIES - 2; index++) {
      valueOf(guest.mkdir(utf8(`/home/d${index}`)));
    }
    // 読むハンドルを 1 つ、書くハンドルを 1 つ、残りを一覧のハンドルで埋める。
    valueOf(guest.open(utf8('/fill0'), R));
    valueOf(guest.open(utf8('/fill3'), W | MODE.APPEND));
    for (let handle = 2; handle < 16; handle++) {
      valueOf(guest.openDirectory(utf8('/home')));
    }
    // 読むハンドルも、書くハンドルも、位置を 0 から進めておく（失敗で、位置が 0 に戻る誤りを、見つけるため）。
    // 書いた 10 バイトの分、空きは 290 バイトになる。
    valueOf(guest.read(0, 5));
    expect(valueOf(guest.write(1, pattern(10)))).toBe(10);
    const before = snapshot(fs);
    const failures: [number, () => HostFsResult<unknown>][] = [
      [E.EMFILE, () => guest.open(utf8('/new'), WC)],
      [E.EMFILE, () => guest.open(utf8('/fill1'), W | MODE.TRUNCATE)],
      [E.EMFILE, () => guest.open(utf8('/fill0'), R)],
      [E.EMFILE, () => guest.openDirectory(utf8('/'))],
      [E.EBUSY, () => guest.open(utf8('/fill0'), W | MODE.TRUNCATE)],
      [E.EBUSY, () => guest.open(utf8('/fill3'), R)],
      [E.EBUSY, () => guest.unlink(utf8('/fill0'))],
      [E.EBUSY, () => guest.unlink(utf8('/fill3'))],
      [E.EISDIR, () => guest.unlink(utf8('/home'))],
      [E.EINVAL, () => guest.open(utf8('/dev/x'), WC)],
      [E.EINVAL, () => guest.mkdir(utf8('/dev/x'))],
      [E.EEXIST, () => guest.mkdir(utf8('/home'))],
      [E.EBADF, () => guest.write(0, pattern(256))],
      [E.EBADF, () => guest.read(1, 256)],
      [E.EBADF, () => guest.close(2)],
      [E.EBADF, () => guest.closeDirectory(0)],
      [E.EINVAL, () => guest.seek(0, MIB + 1)],
      [E.ENOSPC, () => guest.mkdir(utf8(`${deepest}/x`))],
      // ハンドルの数や、空きを見る前に決まる失敗（Codex K1-m02）。
      [E.EINVAL, () => guest.open(utf8('/new'), 0)],
      [E.ENOENT, () => guest.open(utf8('/none/new'), WC)],
      [E.ENOTDIR, () => guest.open(utf8('/fill1/new'), WC)],
      [E.EISDIR, () => guest.open(utf8('/home'), R)],
      [E.ENOENT, () => guest.open(utf8('/none'), R)],
      [E.ENOENT, () => guest.stat(utf8('/none'))],
      [E.ENOTDIR, () => guest.stat(utf8('/fill1/x'))],
      [E.ENOENT, () => guest.unlink(utf8('/none'))],
      [E.ENOENT, () => guest.unlink(utf8('/none/x'))],
      [E.ENOENT, () => guest.mkdir(utf8('/none/x'))],
      [E.ENOTDIR, () => guest.mkdir(utf8('/fill1/x'))],
      [E.ENOENT, () => guest.openDirectory(utf8('/none'))],
      [E.ENOENT, () => guest.openDirectory(utf8('/none/x'))],
      [E.ENOTDIR, () => guest.openDirectory(utf8('/fill1'))],
      [E.EBADF, () => guest.readDirectory(0)],
      [E.EBADF, () => guest.readDirectory(1)],
      [E.EBADF, () => guest.seek(2, 0)],
    ];
    /**
     * 失敗の直後に確かめること: 読むハンドルのある `/fill0` と、書くハンドルのある `/fill3` が、開いたままで、
     * 同時に開ける組み合わせが変わっていない（開いている数が、0 に減っていない。読む数と書く数が、入れ替わって
     * いない）。開いていないファイルは、開いていないまま。
     *
     * 開いている数が増えすぎる誤りは、ここでは分からない。最後に、すべて閉じた後で、書くために開けて、消せる
     * ことで確かめる（Codex K1-m03）。
     */
    const expectStillOpen = (): void => {
      expect(fs.isOpen('/fill0')).toBe(true);
      expect(fs.isOpen('/fill3')).toBe(true);
      expect(fs.isOpen('/fill1')).toBe(false);
      expect(fs.isOpen('/fill2')).toBe(false);
      // ハンドルを 1 つ空けて確かめる（EMFILE に隠れないように）。
      valueOf(guest.closeDirectory(15));
      expect(errorOf(guest.open(utf8('/fill0'), W))).toBe(E.EBUSY);
      expect(errorOf(guest.open(utf8('/fill3'), R))).toBe(E.EBUSY);
      expect(errorOf(guest.open(utf8('/fill3'), W))).toBe(E.EBUSY);
      // 読むだけなら、もう 1 つ開ける（`/fill0` に、書くハンドルがあることになっていない）。
      valueOf(guest.close(valueOf(guest.open(utf8('/fill0'), R)).handle));
      expect(valueOf(guest.openDirectory(utf8('/home')))).toBe(15);
    };
    for (const [expected, call] of failures) {
      expect(errorOf(call())).toBe(expected);
      // 失敗の 1 つごとに確かめる（後の失敗や reset で、誤りが隠れないように）。ハンドルの表（位置を含む）も、
      // 元のまま。
      expectStillOpen();
      expect(fs.handles()).toEqual(before.handles);
    }
    expect(snapshot(fs)).toEqual(before);
    // ホスト側の失敗も、同じ。
    expect(errorOf(fs.writeFile('/fill0', new Uint8Array(1)))).toBe('busy');
    expect(errorOf(fs.writeFile('/over', new Uint8Array(291)))).toBe('no-space');
    expect(errorOf(fs.writeFile('/dev/x', new Uint8Array(1)))).toBe('reserved');
    expect(errorOf(fs.writeFile('/fill1', new Uint8Array(MIB + 1)))).toBe('file-too-large');
    expect(fs.importImage(utf8('{'))).toEqual({ ok: false, error: { kind: 'invalid-json' } });
    expect(snapshot(fs)).toEqual(before);
    // 空きは、ちょうど 290 バイト。
    expect(valueOf(guest.write(1, pattern(256)))).toBe(256);
    expect(valueOf(guest.write(1, pattern(256)))).toBe(34);
    expect(errorOf(guest.write(1, pattern(1)))).toBe(E.ENOSPC);
    // 数は、ちょうど 2 つ残っている。
    valueOf(guest.mkdir(utf8('/home/last1')));
    valueOf(fs.writeFile('/home/last2', new Uint8Array(0)));
    expect(errorOf(guest.mkdir(utf8('/home/last3')))).toBe(E.ENOSPC);
    // 空きも数も無いときの失敗（WRITE・CREATE・MKDIR の ENOSPC）の後は、まとめて 1 度、同じことを確かめる。
    valueOf(guest.closeDirectory(14));
    expect(errorOf(guest.open(utf8('/home/last4'), WC))).toBe(E.ENOSPC);
    expect(valueOf(guest.openDirectory(utf8('/home')))).toBe(14);
    expect(errorOf(guest.write(1, pattern(256)))).toBe(E.ENOSPC);
    expectStillOpen();
    // 開いている数は、元のまま: 閉じれば、書くために開けて、消せる。
    guest.reset();
    valueOf(guest.close(valueOf(guest.open(utf8('/fill0'), W)).handle));
    valueOf(guest.close(valueOf(guest.open(utf8('/fill3'), R)).handle));
    valueOf(guest.unlink(utf8('/fill0')));
    valueOf(guest.unlink(utf8('/fill3')));
    valueOf(fs.writeFile('/again', new Uint8Array(MIB)));
    valueOf(fs.writeFile('/again2', new Uint8Array(MIB - 7)));
    expect(errorOf(fs.writeFile('/again3', new Uint8Array(0)))).toBe('too-many-entries');
    const { handle } = valueOf(guest.open(utf8('/home/last2'), W));
    expect(valueOf(guest.write(handle, pattern(256)))).toBe(7);
    expect(errorOf(guest.write(handle, pattern(1)))).toBe(E.ENOSPC);
  });
});

describe('すべてか無しか（正本 4.0・11 章）: 失敗した操作の前後で、ファイルの木とハンドルの表が変わらない', () => {
  /** いろいろな状態を持つ FS: 読むハンドル、書くハンドル、一覧のハンドル。 */
  function busyFs(): { fs: HostFs; guest: HostFsService } {
    const { fs, guest } = sampleFs();
    putFile(guest, '/home/data.bin', pattern(600));
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    valueOf(guest.read(0, 8));
    valueOf(guest.open(utf8('/home/data.bin'), RW));
    valueOf(guest.seek(1, 300));
    valueOf(guest.openDirectory(utf8('/home')));
    valueOf(guest.readDirectory(2));
    return { fs, guest };
  }

  it.each([
    ['OPEN: 不正なモード', (guest: HostFsService) => guest.open(utf8('/home/new'), 0)],
    ['OPEN: パスの形', (guest: HostFsService) => guest.open(utf8('/home//new'), WC)],
    ['OPEN: 途中の名前が無い', (guest: HostFsService) => guest.open(utf8('/none/new'), WC)],
    ['OPEN: ディレクトリ', (guest: HostFsService) => guest.open(utf8('/home'), WCT)],
    ['OPEN: 無い', (guest: HostFsService) => guest.open(utf8('/home/none'), R)],
    ['OPEN: EBUSY（TRUNCATE）', (guest: HostFsService) => guest.open(utf8('/home/readme.txt'), WCT)],
    ['OPEN: EBUSY（書くハンドルがある）', (guest: HostFsService) => guest.open(utf8('/home/data.bin'), R)],
    ['CLOSE: ディレクトリのハンドル', (guest: HostFsService) => guest.close(2)],
    ['CLOSE: 閉じている', (guest: HostFsService) => guest.close(9)],
    ['READ: モードに READ が無い相手ではなく、閉じている', (guest: HostFsService) => guest.read(9, 10)],
    ['READ: ディレクトリのハンドル', (guest: HostFsService) => guest.read(2, 10)],
    ['WRITE: モードに WRITE が無い', (guest: HostFsService) => guest.write(0, utf8('x'))],
    ['SEEK: 大きさを超える', (guest: HostFsService) => guest.seek(1, 601)],
    ['SEEK: ディレクトリのハンドル', (guest: HostFsService) => guest.seek(2, 0)],
    ['STAT: 無い', (guest: HostFsService) => guest.stat(utf8('/none'))],
    ['UNLINK: 開いている', (guest: HostFsService) => guest.unlink(utf8('/home/readme.txt'))],
    ['UNLINK: ディレクトリ', (guest: HostFsService) => guest.unlink(utf8('/bin'))],
    ['MKDIR: ある', (guest: HostFsService) => guest.mkdir(utf8('/bin'))],
    ['MKDIR: 親が無い', (guest: HostFsService) => guest.mkdir(utf8('/none/x'))],
    ['OPENDIR: ファイル', (guest: HostFsService) => guest.openDirectory(utf8('/home/readme.txt'))],
    ['READDIR: ファイルのハンドル', (guest: HostFsService) => guest.readDirectory(0)],
    ['CLOSEDIR: ファイルのハンドル', (guest: HostFsService) => guest.closeDirectory(1)],
  ])('%s', (_label, call) => {
    const { fs, guest } = busyFs();
    const before = snapshot(fs);
    expect(call(guest).ok).toBe(false);
    expect(snapshot(fs)).toEqual(before);
    // 失敗の後も、開いているハンドルは、同じ位置から続けられる。
    expect(textOf(valueOf(guest.read(0, 2)))).toBe('to');
    expect(valueOf(guest.read(1, 4))).toEqual(pattern(600).slice(300, 304));
    expect(valueOf(guest.readDirectory(2))).toMatchObject({ size: 19 });
  });

  it('成功した操作は、状態を変える（上の検査が、空振りでないこと）', () => {
    const { fs, guest } = busyFs();
    const before = snapshot(fs);
    valueOf(guest.mkdir(utf8('/home/new')));
    expect(snapshot(fs).image).not.toBe(before.image);
    const middle = snapshot(fs);
    valueOf(guest.read(0, 1));
    expect(snapshot(fs).handles).not.toEqual(middle.handles);
  });
});

describe('ゲストの操作の面', () => {
  it('どの関数も、受け手を使わない（取り出して呼べる）。オブジェクトは凍結してある', () => {
    const { guest } = sampleFs();
    const { open, read, close, handles } = guest;
    expect(valueOf(open(utf8('/home/readme.txt'), R)).handle).toBe(0);
    expect(textOf(valueOf(read(0, 7)))).toBe('Welcome');
    expect(handles()).toHaveLength(1);
    valueOf(close(0));
    expect(Object.isFrozen(guest)).toBe(true);
    expect(() => {
      (guest as { reset: () => void }).reset = () => undefined;
    }).toThrow(TypeError);
  });

  it('handles() が返す並びを書き換えても、表は変わらない', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    const states = guest.handles() as unknown as { position: number }[];
    states[0]!.position = 99;
    states.length = 0;
    expect(guest.handles()).toEqual([{ handle: 0, kind: 'file', path: '/home/readme.txt', mode: R, position: 0 }]);
    expect(fs.handles()).toEqual(guest.handles());
  });
});
