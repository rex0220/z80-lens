import { describe, expect, it } from 'vitest';
import { HOST_FS_MAX_DEPTH, HOST_FS_MAX_ENTRIES, HOST_FS_MAX_FILE_BYTES, LREXOS_RESERVED_DIRECTORIES, createHostFs } from '../../src/hostfs';
import type { HostFs } from '../../src/hostfs';
import type { HostFsService } from '../../src/core';
import {
  E,
  MODE,
  R,
  WC,
  WCT,
  connectedFs,
  errorOf,
  imageOf,
  makeDirectories,
  pattern,
  putFile,
  snapshot,
  utf8,
  valueOf,
} from '../helpers/host-fs';

// HostFS の `revision()`（木の変更の数。docs/architecture.md S4b-4 (f)・S4b-9 (a)）。要件は、LrexOS の UI-07
// （Export していない変更の印）。木の変更が確定した所で 1 増え、読むだけ・閉じる・移動・断った操作では増えない。

const MIB = 1024 * 1024;
const W = MODE.WRITE;
const RW = MODE.READ | MODE.WRITE;

/** `/home`（ディレクトリ）と `/home/a.txt`（3 バイト）と `/dev`（予約）を持つ、つないだ FS。数は、作った後の値。 */
function sampleFs(): { fs: HostFs; guest: HostFsService; link: ReturnType<typeof connectedFs>['link']; start: number } {
  const connected = connectedFs({ reservedDirectories: LREXOS_RESERVED_DIRECTORIES });
  makeDirectories(connected.guest, '/dev', '/home');
  valueOf(connected.fs.writeFile('/home/a.txt', utf8('abc')));
  return { ...connected, start: connected.fs.revision() };
}

/** `run` の前後で、数がいくつ増えたか。 */
function delta(fs: HostFs, run: () => unknown): number {
  const before = fs.revision();
  run();
  return fs.revision() - before;
}

describe('revision の始まりと形', () => {
  it('作ったばかりのサービスは 0。数は、サービスごとに別', () => {
    const one = createHostFs();
    const two = createHostFs();
    expect(one.revision()).toBe(0);
    valueOf(one.writeFile('/x', utf8('x')));
    expect(one.revision()).toBe(1);
    expect(two.revision()).toBe(0);
  });

  it('受け手を使わない（取り出して呼べる）。読んでも増えない', () => {
    const fs = createHostFs();
    const { revision } = fs;
    expect(revision()).toBe(0);
    expect(revision()).toBe(0);
    valueOf(fs.writeFile('/x', utf8('x')));
    expect(revision()).toBe(1);
  });

  it('つなぐ前の操作も数える。つないでも、数は変わらない', () => {
    const fs = createHostFs();
    valueOf(fs.writeFile('/x', utf8('x')));
    expect(fs.importImage(imageOf({ format: 'lrexos-fs', version: 1, entries: [] }))).toEqual({ ok: true });
    expect(fs.revision()).toBe(2);
    fs.connect({ assertHostChange: () => undefined, replaced: () => undefined });
    expect(fs.revision()).toBe(2);
  });
});

describe('ゲストの操作で増えるもの（1 回ずつ）', () => {
  it('ファイルを作る open（CREATE。TRUNCATE があっても 1 回）', () => {
    const { fs, guest } = sampleFs();
    expect(delta(fs, () => valueOf(guest.open(utf8('/home/new1'), WC)))).toBe(1);
    expect(delta(fs, () => valueOf(guest.open(utf8('/home/new2'), WCT)))).toBe(1);
  });

  it('切り詰める open（TRUNCATE）。空のファイルを切り詰めても増える', () => {
    const { fs, guest } = sampleFs();
    expect(delta(fs, () => valueOf(guest.open(utf8('/home/a.txt'), W | MODE.TRUNCATE)))).toBe(1);
    valueOf(guest.close(0));
    // 中身はもう空。中身の変わらない書き換えでも数える（変更を見落とすより、多めに出す）。
    expect(delta(fs, () => valueOf(guest.open(utf8('/home/a.txt'), WCT)))).toBe(1);
  });

  it('write は、1 回の呼び出しで 1。同じバイトを書いても、1 バイトだけでも増える', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/a.txt'), RW));
    expect(delta(fs, () => expect(valueOf(guest.write(0, utf8('abc')))).toBe(3))).toBe(1);
    expect(delta(fs, () => expect(valueOf(guest.write(0, utf8('!')))).toBe(1))).toBe(1);
    expect(delta(fs, () => expect(valueOf(guest.write(0, pattern(256)))).toBe(256))).toBe(1);
  });

  it('短い write（上限で、渡した分の一部だけを受けた）も 1 回', () => {
    const { fs, guest } = sampleFs();
    valueOf(fs.writeFile('/big', pattern(HOST_FS_MAX_FILE_BYTES - 1)));
    valueOf(guest.open(utf8('/big'), W | MODE.APPEND));
    expect(delta(fs, () => expect(valueOf(guest.write(0, pattern(256)))).toBe(1))).toBe(1);
    // もう入らない: ENOSPC は、木を変えないので増えない。
    expect(delta(fs, () => expect(errorOf(guest.write(0, pattern(1)))).toBe(E.ENOSPC))).toBe(0);
  });

  it('unlink と mkdir', () => {
    const { fs, guest } = sampleFs();
    expect(delta(fs, () => valueOf(guest.unlink(utf8('/home/a.txt'))))).toBe(1);
    expect(delta(fs, () => valueOf(guest.mkdir(utf8('/home/sub'))))).toBe(1);
  });

  it('いくつかの操作を続けると、その数だけ増える（putFile = 作る open + 256 バイトずつの write 2 回）', () => {
    const { fs, guest, start } = sampleFs();
    putFile(guest, '/home/b.txt', pattern(300));
    expect(fs.revision()).toBe(start + 3);
  });
});

describe('ゲストの操作で増えないもの', () => {
  it('ある・作らない open（読む・書く・CREATE でも、あるファイル）', () => {
    const { fs, guest } = sampleFs();
    expect(delta(fs, () => valueOf(guest.open(utf8('/home/a.txt'), R)))).toBe(0);
    expect(delta(fs, () => valueOf(guest.open(utf8('/home/a.txt'), R)))).toBe(0);
    valueOf(guest.close(0));
    valueOf(guest.close(1));
    expect(delta(fs, () => valueOf(guest.open(utf8('/home/a.txt'), WC)))).toBe(0);
    valueOf(guest.close(0));
    expect(delta(fs, () => valueOf(guest.open(utf8('/home/a.txt'), RW | MODE.APPEND)))).toBe(0);
  });

  it('読む・閉じる・位置の移動・stat・ディレクトリを読む・reset', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/a.txt'), RW));
    expect(
      delta(fs, () => {
        valueOf(guest.read(0, 256));
        valueOf(guest.read(0, 256));
        valueOf(guest.seek(0, 1));
        valueOf(guest.stat(utf8('/home/a.txt')));
        const dir = valueOf(guest.openDirectory(utf8('/home')));
        valueOf(guest.readDirectory(dir));
        valueOf(guest.readDirectory(dir));
        valueOf(guest.closeDirectory(dir));
        valueOf(guest.close(0));
        valueOf(guest.open(utf8('/home/a.txt'), R));
        guest.reset();
        guest.handles();
      }),
    ).toBe(0);
  });

  it('値で返した open の誤り（ENOENT・EISDIR・EBUSY・EINVAL・ENAMETOOLONG）', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/a.txt'), R));
    const before = snapshot(fs);
    expect(
      delta(fs, () => {
        expect(errorOf(guest.open(utf8('/home/none'), R))).toBe(E.ENOENT);
        expect(errorOf(guest.open(utf8('/home'), WC))).toBe(E.EISDIR);
        // 読むハンドルがあるので、切り詰められない（EBUSY。中身は残る）。
        expect(errorOf(guest.open(utf8('/home/a.txt'), WCT))).toBe(E.EBUSY);
        expect(errorOf(guest.open(utf8('/dev/x'), WC))).toBe(E.EINVAL);
        expect(errorOf(guest.open(utf8(`/${'a'.repeat(64)}`), WC))).toBe(E.ENAMETOOLONG);
        expect(errorOf(guest.open(utf8('/home/a.txt'), MODE.CREATE))).toBe(E.EINVAL);
      }),
    ).toBe(0);
    expect(snapshot(fs)).toEqual(before);
  });

  it('EMFILE: ハンドルが満ちていると、作る open・切り詰める open も、木を変えずに断る', () => {
    const { fs, guest } = sampleFs();
    for (let handle = 0; handle < 16; handle++) {
      valueOf(guest.open(utf8('/home/a.txt'), R));
    }
    expect(
      delta(fs, () => {
        expect(errorOf(guest.open(utf8('/home/new'), WC))).toBe(E.EMFILE);
        expect(errorOf(guest.open(utf8('/home/new'), WCT))).toBe(E.EMFILE);
      }),
    ).toBe(0);
  });

  it('ENOSPC: 数の上限で、作る open・mkdir を断る。深さの上限の mkdir も断る', () => {
    const { fs, guest } = sampleFs();
    let path = '';
    for (let depth = 1; depth <= HOST_FS_MAX_DEPTH; depth++) {
      path += '/d';
      valueOf(guest.mkdir(utf8(path)));
    }
    expect(delta(fs, () => expect(errorOf(guest.mkdir(utf8(`${path}/d`)))).toBe(E.ENOSPC))).toBe(0);
    const full = connectedFs();
    for (let index = 0; full.fs.revision() < HOST_FS_MAX_ENTRIES; index++) {
      valueOf(full.guest.mkdir(utf8(`/d${index}`)));
    }
    expect(full.fs.revision()).toBe(HOST_FS_MAX_ENTRIES);
    expect(
      delta(full.fs, () => {
        expect(errorOf(full.guest.open(utf8('/x'), WC))).toBe(E.ENOSPC);
        expect(errorOf(full.guest.mkdir(utf8('/x')))).toBe(E.ENOSPC);
      }),
    ).toBe(0);
  });

  it('write の誤り（EBADF・ENOSPC）と、呼ぶ側の約束の違反（例外）', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/a.txt'), R));
    expect(
      delta(fs, () => {
        expect(errorOf(guest.write(0, utf8('x')))).toBe(E.EBADF);
        expect(errorOf(guest.write(5, utf8('x')))).toBe(E.EBADF);
        expect(() => guest.write(0, new Uint8Array(0))).toThrow(RangeError);
        expect(() => guest.write(0, [1] as unknown as Uint8Array)).toThrow(TypeError);
        expect(() => guest.write(256, utf8('x'))).toThrow(RangeError);
      }),
    ).toBe(0);
  });

  it('unlink・mkdir の誤り（ENOENT・EISDIR・EBUSY・EEXIST・EINVAL）', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/a.txt'), R));
    expect(
      delta(fs, () => {
        expect(errorOf(guest.unlink(utf8('/home/none')))).toBe(E.ENOENT);
        expect(errorOf(guest.unlink(utf8('/home')))).toBe(E.EISDIR);
        expect(errorOf(guest.unlink(utf8('/home/a.txt')))).toBe(E.EBUSY);
        expect(errorOf(guest.mkdir(utf8('/home')))).toBe(E.EEXIST);
        expect(errorOf(guest.mkdir(utf8('/')))).toBe(E.EEXIST);
        expect(errorOf(guest.mkdir(utf8('/dev/x')))).toBe(E.EINVAL);
        expect(errorOf(guest.mkdir(utf8('/none/x')))).toBe(E.ENOENT);
      }),
    ).toBe(0);
  });
});

describe('ホストの操作', () => {
  it('writeFile は、作る・置き換える・同じ中身で置き換える、のどれでも 1 回', () => {
    const { fs } = sampleFs();
    expect(delta(fs, () => valueOf(fs.writeFile('/home/b.txt', utf8('b'))))).toBe(1);
    expect(delta(fs, () => valueOf(fs.writeFile('/home/b.txt', utf8('bb'))))).toBe(1);
    expect(delta(fs, () => valueOf(fs.writeFile('/home/b.txt', utf8('bb'))))).toBe(1);
    expect(delta(fs, () => valueOf(fs.writeFile('/home/empty', new Uint8Array(0))))).toBe(1);
  });

  it('writeFile の誤り（値と例外）と、ボードの検査が断ったときは、増えない', () => {
    const { fs, guest, link } = sampleFs();
    valueOf(guest.open(utf8('/home/a.txt'), R));
    expect(
      delta(fs, () => {
        expect(errorOf(fs.writeFile('home/x', utf8('x')))).toBe('invalid-path');
        expect(errorOf(fs.writeFile('/', utf8('x')))).toBe('is-directory');
        expect(errorOf(fs.writeFile('/home', utf8('x')))).toBe('is-directory');
        expect(errorOf(fs.writeFile('/none/x', utf8('x')))).toBe('not-found');
        expect(errorOf(fs.writeFile('/home/a.txt/x', utf8('x')))).toBe('not-directory');
        expect(errorOf(fs.writeFile('/dev/x', utf8('x')))).toBe('reserved');
        expect(errorOf(fs.writeFile('/home/a.txt', utf8('x')))).toBe('busy');
        expect(errorOf(fs.writeFile('/home/big', new Uint8Array(HOST_FS_MAX_FILE_BYTES + 1)))).toBe('file-too-large');
        expect(() => fs.writeFile('/home/x', 'x' as unknown as Uint8Array)).toThrow(TypeError);
        expect(() => fs.writeFile(1 as unknown as string, utf8('x'))).toThrow(TypeError);
        link.refuse = new Error('refused');
        expect(() => fs.writeFile('/home/x', utf8('x'))).toThrow('refused');
      }),
    ).toBe(0);
  });

  it('writeFile: 数の上限と、全体の空きの誤りは、増えない', () => {
    const { fs } = connectedFs();
    for (let index = 0; index < 4; index++) {
      valueOf(fs.writeFile(`/fill${index}`, new Uint8Array(MIB)));
    }
    expect(delta(fs, () => expect(errorOf(fs.writeFile('/x', utf8('x')))).toBe('no-space'))).toBe(0);
    const many = connectedFs();
    for (let index = 0; many.fs.revision() < HOST_FS_MAX_ENTRIES; index++) {
      valueOf(many.fs.writeFile(`/f${index}`, new Uint8Array(0)));
    }
    expect(delta(many.fs, () => expect(errorOf(many.fs.writeFile('/x', utf8('x')))).toBe('too-many-entries'))).toBe(0);
    // ある名前の置き換えは、数の上限でも通る（1 回増える）。
    expect(delta(many.fs, () => valueOf(many.fs.writeFile('/f0', utf8('x'))))).toBe(1);
  });

  it('importImage の成功は 1 回（中身が同じでも）', () => {
    const { fs } = sampleFs();
    const image = fs.exportImage();
    expect(delta(fs, () => expect(fs.importImage(image)).toEqual({ ok: true }))).toBe(1);
    expect(delta(fs, () => expect(fs.importImage(image)).toEqual({ ok: true }))).toBe(1);
  });

  it('importImage: 置き換えた後の知らせ（replaced）が投げても、木は替わっているので、増えたまま', () => {
    const { fs, link } = sampleFs();
    const image = fs.exportImage();
    const order: string[] = [];
    link.onReplaced = () => {
      order.push(`replaced:${fs.revision()}`);
      throw new Error('replaced failed');
    };
    const before = fs.revision();
    expect(() => fs.importImage(image)).toThrow('replaced failed');
    expect(fs.revision()).toBe(before + 1);
    // 知らせの中から読んでも、もう増えている（木を替えた直後、知らせる前に数える）。
    expect(order).toEqual([`replaced:${before + 1}`]);
  });

  it('importImage の誤り（値で返す・例外）と、ボードの検査が断ったときは、増えない', () => {
    const { fs, link } = sampleFs();
    expect(
      delta(fs, () => {
        expect(fs.importImage(utf8('{'))).toEqual({ ok: false, error: { kind: 'invalid-json' } });
        expect(fs.importImage(imageOf({ format: 'lrexos-fs', version: 1, entries: [] }))).toEqual({
          ok: false,
          error: { kind: 'reserved-missing', path: '/dev' },
        });
        expect(fs.importImage(new Uint8Array(8 * MIB + 1))).toEqual({ ok: false, error: { kind: 'too-large' } });
        expect(() => fs.importImage('x' as unknown as Uint8Array)).toThrow(TypeError);
        link.refuse = new Error('refused');
        expect(() => fs.importImage(fs.exportImage())).toThrow('refused');
      }),
    ).toBe(0);
  });

  it('読むだけの入口（stat・list・readFile・exportImage・handles・isOpen）は、増えない', () => {
    const { fs } = sampleFs();
    expect(
      delta(fs, () => {
        valueOf(fs.stat('/home/a.txt'));
        valueOf(fs.list('/home'));
        valueOf(fs.readFile('/home/a.txt'));
        expect(errorOf(fs.readFile('/none'))).toBe('not-found');
        fs.exportImage();
        fs.handles();
        fs.isOpen('/home/a.txt');
      }),
    ).toBe(0);
  });
});
