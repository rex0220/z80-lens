import { describe, expect, it } from 'vitest';
import { PastPositionError } from '../../src/core';
import type { HostFsBoardLink, HostFsService } from '../../src/core';
import { HOST_FS_MAX_ENTRIES, HOST_FS_MAX_FILE_BYTES, LREXOS_RESERVED_DIRECTORIES, createHostFs } from '../../src/hostfs';
import type { HostFs } from '../../src/hostfs';
import {
  E,
  MODE,
  R,
  WC,
  connectedFs,
  createLink,
  errorOf,
  getFile,
  imageOf,
  makeDirectories,
  pattern,
  putFile,
  snapshot,
  textOf,
  utf8,
  valueOf,
} from '../helpers/host-fs';

// ホスト側の入口（`createHostFs()` が返すもの。docs/architecture.md S4a-7 (e)・(h)）。正本は、LrexOS のリポジトリの
// docs/hostfs-protocol.md（版 0.12）の 3.5・8 章・9.4。要件は、Z80-Lens の要件書の Stage 4a（Z-04、
// 「ホスト側からのファイルの変更の条件」）と、LrexOS の HIS-05・UI-04・DEV-01。

const MIB = 1024 * 1024;
const a = (count: number): string => 'a'.repeat(count);

/** `/home/readme.txt` を持つ、つないだ FS。 */
function sampleFs() {
  const connected = connectedFs();
  makeDirectories(connected.guest, '/home');
  putFile(connected.guest, '/home/readme.txt', utf8('Welcome to LrexOS.\n'));
  return connected;
}

const EMPTY_IMAGE = imageOf({ format: 'lrexos-fs', version: 1, entries: [] });
const SMALL_IMAGE = imageOf({
  format: 'lrexos-fs',
  version: 1,
  entries: [
    { path: '/etc', type: 'dir' },
    { path: '/etc/motd', type: 'file', content: 'aGk=' },
  ],
});

describe('createHostFs', () => {
  it('はじめは、ルートだけの、空の木', () => {
    const fs = createHostFs();
    expect(valueOf(fs.list('/'))).toEqual([]);
    expect(valueOf(fs.stat('/'))).toEqual({ name: '', kind: 'directory', size: 0 });
    expect(fs.handles()).toEqual([]);
    expect(textOf(fs.exportImage())).toBe('{\n  "format": "lrexos-fs",\n  "version": 1,\n  "entries": []\n}\n');
  });

  it.each([
    ['ルート', ['/']],
    ['相対パス', ['dev']],
    ['`/` で終わる', ['/dev/']],
    ['`..` を含む', ['/a/../dev']],
    ['空の文字列', ['']],
    ['文字列でない', [42 as unknown as string]],
    ['孤立したサロゲート', ['/\uD800']],
    ['長すぎる名前', [`/${a(64)}`]],
    ['正しいものと、正しくないもの', ['/dev', 'tmp']],
  ])('予約のディレクトリの設定が正しくない（%s）と、例外', (_label, reservedDirectories) => {
    expect(() => createHostFs({ reservedDirectories })).toThrow(RangeError);
  });

  it('予約のディレクトリは、いくつでも、深い場所でも指定できる。設定の並びを後で書き換えても、変わらない', () => {
    const reservedDirectories = ['/dev', '/sys/class', '/dev'];
    const fs = createHostFs({ reservedDirectories });
    reservedDirectories.length = 0;
    const guest = fs.connect(createLink());
    makeDirectories(guest, '/dev', '/sys', '/sys/class');
    expect(errorOf(guest.mkdir(utf8('/dev/x')))).toBe(E.EINVAL);
    expect(errorOf(guest.mkdir(utf8('/sys/class/x')))).toBe(E.EINVAL);
    valueOf(guest.mkdir(utf8('/sys/x')));
  });

  it('返すオブジェクトは凍結してあり、どの関数も、受け手を使わない（取り出して呼べる）', () => {
    const fs = createHostFs();
    expect(Object.isFrozen(fs)).toBe(true);
    expect(() => {
      (fs as { writeFile: unknown }).writeFile = () => undefined;
    }).toThrow(TypeError);
    const { writeFile, readFile, list, stat, isOpen, handles, exportImage, importImage, connect } = fs;
    valueOf(writeFile('/a.txt', utf8('abc')));
    expect(textOf(valueOf(readFile('/a.txt')))).toBe('abc');
    expect(valueOf(list('/'))).toEqual([{ name: 'a.txt', kind: 'file', size: 3 }]);
    expect(valueOf(stat('/a.txt'))).toEqual({ name: 'a.txt', kind: 'file', size: 3 });
    expect(isOpen('/a.txt')).toBe(false);
    expect(handles()).toEqual([]);
    expect(importImage(exportImage())).toEqual({ ok: true });
    expect(valueOf(connect(createLink()).stat(utf8('/a.txt'))).size).toBe(3);
  });

  it('ゲストの操作（開く・読む・書く）は、公開の面に無い（connect が返すものだけ）', () => {
    const fs = createHostFs();
    expect(Object.keys(fs).sort()).toEqual(
      ['connect', 'exportImage', 'handles', 'importImage', 'isOpen', 'list', 'readFile', 'revision', 'stat', 'writeFile'].sort(),
    );
    for (const name of ['open', 'close', 'read', 'write', 'seek', 'unlink', 'mkdir', 'reset', 'openDirectory']) {
      expect(name in fs).toBe(false);
    }
  });
});

describe('connect（S4a-7 (e)）', () => {
  it('ゲストの操作を返す。2 度目は例外（1 つのサービスを、2 つのボードにつながせない）', () => {
    const fs = createHostFs();
    const guest = fs.connect(createLink());
    expect(Object.keys(guest).sort()).toEqual(
      [
        'close',
        'closeDirectory',
        'handles',
        'mkdir',
        'open',
        'openDirectory',
        'read',
        'readDirectory',
        'reset',
        'seek',
        'stat',
        'unlink',
        'write',
      ].sort(),
    );
    expect(() => fs.connect(createLink())).toThrow('This HostFS is already connected to a board');
    // つないだ後は、渡されたものを読む前に断る（形が正しくなくても、同じ例外）。
    expect(() => fs.connect(undefined as unknown as HostFsBoardLink)).toThrow(
      'This HostFS is already connected to a board',
    );
    // 形の正しいつなぎでも、読まない（読み出しの記録が、空のまま）。
    const reads: string[] = [];
    const watched = new Proxy(createLink(), {
      get(target, key) {
        reads.push(String(key));
        return Reflect.get(target, key, target) as unknown;
      },
    });
    expect(() => fs.connect(watched)).toThrow('This HostFS is already connected to a board');
    expect(reads).toEqual([]);
    // 1 度目のつなぎは、そのまま使える。
    valueOf(guest.mkdir(utf8('/a')));
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['関数', (): void => undefined],
    ['assertHostChange が無い', { replaced: (): void => undefined }],
    ['replaced が無い', { assertHostChange: (): void => undefined }],
    ['assertHostChange が関数でない', { assertHostChange: true, replaced: (): void => undefined }],
  ] as const)('つなぎの形が正しくない（%s）と、例外で、つないだことにならない', (_label, link) => {
    const fs = createHostFs();
    expect(() => fs.connect(link as unknown as HostFsBoardLink)).toThrow(TypeError);
    // 正しいつなぎで、まだつなげる。
    expect(fs.connect(createLink())).toBeDefined();
  });

  it('関数でも、2 つの関数を持っていれば、つなげる（`HostFsBoardLink` は、形だけの型。Codex K2-m02）', () => {
    const fs = createHostFs();
    const calls: string[] = [];
    const link: HostFsBoardLink = Object.assign((): void => undefined, {
      assertHostChange(kind: string): void {
        calls.push(kind);
      },
      replaced(): void {
        calls.push('replaced');
      },
    });
    const guest = fs.connect(link);
    valueOf(fs.writeFile('/a', utf8('x')));
    expect(fs.importImage(EMPTY_IMAGE)).toEqual({ ok: true });
    expect(calls).toEqual(['upload', 'replace', 'replaced']);
    valueOf(guest.mkdir(utf8('/b')));
    expect(() => fs.connect(createLink())).toThrow('This HostFS is already connected to a board');
  });

  it.each(['assertHostChange', 'replaced'] as const)(
    'つなぎの関数（%s）を読む途中で、中から connect されたら、先につながったほうだけが残る（Codex H1-C03・H2-C01）',
    (key) => {
      const fs = createHostFs();
      const inner = createLink();
      inner.refuse = new PastPositionError('HostFs.change');
      let first: HostFsService | undefined;
      let reads = 0;
      const outer = createLink();
      const wrapped = new Proxy(outer, {
        get(target, name) {
          if (name === key && reads++ === 0) {
            first = fs.connect(inner);
          }
          return Reflect.get(target, name, target) as unknown;
        },
      });
      expect(() => fs.connect(wrapped)).toThrow('This HostFS is already connected to a board');
      // 中からつないだほうは、使える。ゲストの操作は、その 1 つだけ。
      expect(first).toBeDefined();
      valueOf(first!.mkdir(utf8('/a')));
      // ホスト側の変更は、先につながったほうの検査を通る（後から来たほうで、上書きされていない）。
      expect(() => fs.writeFile('/x', utf8('x'))).toThrow(PastPositionError);
      expect(inner.calls).toEqual(['assertHostChange:upload']);
      expect(outer.calls).toEqual([]);
      expect(errorOf(fs.stat('/x'))).toBe('not-found');
      expect(() => fs.connect(createLink())).toThrow('This HostFS is already connected to a board');
    },
  );

  it('つなぎの関数は、つないだときに読んだものを使い続ける。受け手は、渡したつなぎ', () => {
    const fs = createHostFs();
    const receivers: unknown[] = [];
    const link = {
      assertHostChange(this: unknown, kind: string): void {
        receivers.push(this, kind);
      },
      replaced(this: unknown): void {
        receivers.push(this, 'replaced');
      },
    };
    fs.connect(link);
    // つないだ後で、関数を差し替えても、使われない。
    link.assertHostChange = () => {
      throw new Error('The function set later must not be called');
    };
    link.replaced = () => {
      throw new Error('The function set later must not be called');
    };
    valueOf(fs.writeFile('/a', utf8('a')));
    expect(fs.importImage(EMPTY_IMAGE)).toEqual({ ok: true });
    expect(receivers).toEqual([link, 'upload', link, 'replace', link, 'replaced']);
  });

  it('つなぐ前は、ホスト側の変更は、検査なしで通る（初期 FS を入れる）', () => {
    const fs = createHostFs();
    valueOf(fs.writeFile('/a.txt', utf8('before')));
    expect(fs.importImage(SMALL_IMAGE)).toEqual({ ok: true });
    const link = createLink();
    const guest = fs.connect(link);
    expect(link.calls).toEqual([]);
    expect(textOf(getFile(guest, '/etc/motd'))).toBe('hi');
  });

  it.each(['assertHostChange', 'replaced'] as const)(
    'つなぎの関数（%s）を読んでいる間は、まだ、つなぐ前（中からのホスト側の変更は、検査なしで通り、つないだ後も残る）',
    (key) => {
      const fs = createHostFs();
      const link = createLink();
      let reads = 0;
      const wrapped = new Proxy(link, {
        get(target, name) {
          if (name === key && reads++ === 0) {
            valueOf(fs.writeFile('/before.txt', utf8('before')));
            expect(fs.importImage(SMALL_IMAGE)).toEqual({ ok: true });
            valueOf(fs.writeFile('/during.txt', utf8('during')));
          }
          return Reflect.get(target, name, target) as unknown;
        },
      });
      const guest = fs.connect(wrapped);
      // 検査も、知らせも、呼ばれていない。
      expect(link.calls).toEqual([]);
      expect(valueOf(fs.list('/')).map(({ name }) => name)).toEqual(['during.txt', 'etc']);
      expect(textOf(getFile(guest, '/during.txt'))).toBe('during');
      // つないだ後は、検査を通る。
      valueOf(fs.writeFile('/after.txt', utf8('after')));
      expect(link.calls).toEqual(['assertHostChange:upload']);
    },
  );

  it('つないでも、今ある木とハンドルは変わらない（つなぐ前に入れた中身が、ゲストから見える）', () => {
    const fs = createHostFs();
    valueOf(fs.writeFile('/a.txt', utf8('abc')));
    const before = snapshot(fs);
    fs.connect(createLink());
    expect(snapshot(fs)).toEqual(before);
  });
});

describe('ホスト側の変更の検査（正本 8 章、要件 HIS-05）', () => {
  it('writeFile は、変える前に、検査（upload）を 1 度だけ呼ぶ。replaced は呼ばない', () => {
    const { fs, link } = sampleFs();
    link.onAssert = () => {
      // 検査の時点では、まだ変わっていない。
      expect(errorOf(fs.stat('/home/new.txt'))).toBe('not-found');
    };
    valueOf(fs.writeFile('/home/new.txt', utf8('new')));
    expect(link.calls).toEqual(['assertHostChange:upload']);
    expect(textOf(valueOf(fs.readFile('/home/new.txt')))).toBe('new');
  });

  it('importImage は、変える前に、検査（replace）を呼び、木を置き換えた後に、replaced を呼ぶ', () => {
    const { fs, guest, link } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    link.onAssert = () => {
      expect(valueOf(fs.stat('/home/readme.txt')).size).toBe(19);
      expect(fs.handles()).toHaveLength(1);
    };
    link.onReplaced = () => {
      // 知らせの時点で、木は新しく、ハンドルは捨ててある。
      expect(valueOf(fs.list('/'))).toEqual([{ name: 'etc', kind: 'directory', size: 0 }]);
      expect(fs.handles()).toEqual([]);
    };
    expect(fs.importImage(SMALL_IMAGE)).toEqual({ ok: true });
    expect(link.calls).toEqual(['assertHostChange:replace', 'replaced']);
  });

  it.each([
    ['writeFile（新しいファイル）', (fs: HostFs) => fs.writeFile('/home/new.txt', utf8('x'))],
    ['writeFile（置き換え）', (fs: HostFs) => fs.writeFile('/home/readme.txt', utf8('x'))],
    ['writeFile（どうせ失敗する形）', (fs: HostFs) => fs.writeFile('relative', utf8('x'))],
    ['importImage', (fs: HostFs) => fs.importImage(SMALL_IMAGE)],
    ['importImage（どうせ失敗するイメージ）', (fs: HostFs) => fs.importImage(utf8('not json'))],
    ['importImage（大きすぎるイメージ）', (fs: HostFs) => fs.importImage(new Uint8Array(8 * MIB + 1))],
  ])('検査が例外を投げたら、%s は、何も変えずに、その例外をそのまま伝える', (_label, change) => {
    const { fs, guest, link } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    valueOf(guest.read(0, 5));
    const before = snapshot(fs);
    const refusal = new PastPositionError('HostFs.change');
    link.refuse = refusal;
    let thrown: unknown;
    try {
      change(fs);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(refusal);
    expect(snapshot(fs)).toEqual(before);
    expect(link.calls).toHaveLength(1);
    expect(link.calls[0]).toMatch(/^assertHostChange:/);
    // 断るのをやめれば、同じ操作が通る（または、検証の誤りを、値で返す）。
    link.refuse = undefined;
    expect(() => change(fs)).not.toThrow();
  });

  it.each([
    ['writeFile', 'upload', (fs: HostFs) => fs.writeFile('/home/outer.txt', utf8('outer'))],
    ['importImage', 'replace', (fs: HostFs) => fs.importImage(SMALL_IMAGE)],
  ] as const)(
    '検査の中で成功した操作（アップロードと OPEN）は、その検査が %s を断った後も、残る（Codex K2-M01）',
    (_label, kind, change) => {
      const { fs, guest, link } = sampleFs();
      const refusal = new PastPositionError('HostFs.change');
      link.onAssert = () => {
        // 内側のアップロードの検査は、通す。その後で、外側だけを断る。
        link.onAssert = undefined;
        valueOf(fs.writeFile('/home/inner.txt', utf8('inner')));
        expect(valueOf(guest.open(utf8('/home/inner.txt'), R)).handle).toBe(0);
        link.refuse = refusal;
      };
      let thrown: unknown;
      try {
        change(fs);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBe(refusal);
      expect(link.calls).toEqual([`assertHostChange:${kind}`, 'assertHostChange:upload']);
      link.refuse = undefined;
      // 外側の変更は、していない。
      expect(errorOf(fs.stat('/home/outer.txt'))).toBe('not-found');
      expect(valueOf(fs.list('/home')).map(({ name }) => name)).toEqual(['inner.txt', 'readme.txt']);
      // 内側で置いたファイルと、開いたハンドルは、残っている（ハンドルの表と、開いている数が、合っている）。
      expect(fs.handles()).toEqual([{ handle: 0, kind: 'file', path: '/home/inner.txt', mode: R, position: 0 }]);
      expect(fs.isOpen('/home/inner.txt')).toBe(true);
      expect(textOf(valueOf(guest.read(0, 16)))).toBe('inner');
      expect(errorOf(fs.writeFile('/home/inner.txt', utf8('x')))).toBe('busy');
      // 閉じれば、置き換えられる。
      valueOf(guest.close(0));
      expect(fs.isOpen('/home/inner.txt')).toBe(false);
      valueOf(fs.writeFile('/home/inner.txt', utf8('again')));
      expect(textOf(getFile(guest, '/home/inner.txt'))).toBe('again');
    },
  );

  it('検査は、検証より先（形の正しくない引数でも、検査を呼んでから、誤りを値で返す）', () => {
    const { fs, link } = sampleFs();
    expect(errorOf(fs.writeFile('relative', utf8('x')))).toBe('invalid-path');
    expect(fs.importImage(utf8('{'))).toEqual({ ok: false, error: { kind: 'invalid-json' } });
    expect(link.calls).toEqual(['assertHostChange:upload', 'assertHostChange:replace']);
  });

  it('引数の型の違いは、検査を呼ぶ前に、例外にする', () => {
    const { fs, link } = sampleFs();
    const before = snapshot(fs);
    expect(() => fs.writeFile(42 as unknown as string, utf8('x'))).toThrow(TypeError);
    expect(() => fs.writeFile('/a', 'text' as unknown as Uint8Array)).toThrow(TypeError);
    expect(() => fs.writeFile('/a', [1, 2] as unknown as Uint8Array)).toThrow(TypeError);
    expect(() => fs.importImage('{}' as unknown as Uint8Array)).toThrow(TypeError);
    expect(link.calls).toEqual([]);
    expect(snapshot(fs)).toEqual(before);
  });

  it('読むだけの入口は、検査を呼ばない（過去位置でも、最新の状態を見られる）', () => {
    const { fs, guest, link } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    link.refuse = new PastPositionError('HostFs.change');
    expect(valueOf(fs.stat('/home/readme.txt')).size).toBe(19);
    expect(valueOf(fs.list('/home'))).toHaveLength(1);
    expect(textOf(valueOf(fs.readFile('/home/readme.txt')))).toBe('Welcome to LrexOS.\n');
    expect(fs.isOpen('/home/readme.txt')).toBe(true);
    expect(fs.handles()).toHaveLength(1);
    expect(fs.exportImage().length).toBeGreaterThan(0);
    expect(link.calls).toEqual([]);
  });

  it('検査の中から再入されても、古い検証の結果で変えない（検証は、検査の後）', () => {
    const { fs, guest, link } = sampleFs();
    // 検査の中で、対象のファイルをゲストが開く → 外側の writeFile は、開かれているので断る。
    link.onAssert = () => {
      link.onAssert = undefined;
      valueOf(guest.open(utf8('/home/readme.txt'), R));
    };
    expect(errorOf(fs.writeFile('/home/readme.txt', utf8('replaced')))).toBe('busy');
    expect(textOf(valueOf(fs.readFile('/home/readme.txt')))).toBe('Welcome to LrexOS.\n');
    // 検査の中で、同じ名前のディレクトリを作る → 外側は、ディレクトリなので断る。
    link.onAssert = () => {
      link.onAssert = undefined;
      valueOf(guest.mkdir(utf8('/home/x')));
    };
    expect(errorOf(fs.writeFile('/home/x', utf8('file')))).toBe('is-directory');
    // 検査の中で、ホスト側の変更を入れ子に呼ぶ → 内側が先に置かれ、外側が、その上に置く。
    link.onAssert = () => {
      link.onAssert = undefined;
      valueOf(fs.writeFile('/home/y', utf8('inner')));
    };
    valueOf(fs.writeFile('/home/y', utf8('outer')));
    expect(textOf(valueOf(fs.readFile('/home/y')))).toBe('outer');
    expect(valueOf(fs.list('/home')).map(({ name }) => name)).toEqual(['readme.txt', 'x', 'y']);
  });

  it('検査の中から、全体の置き換えを入れ子に呼んでも、外側は、新しい木に対して検証する', () => {
    const { fs, link } = sampleFs();
    link.onAssert = () => {
      link.onAssert = undefined;
      expect(fs.importImage(EMPTY_IMAGE)).toEqual({ ok: true });
    };
    // `/home` は、内側の置き換えで無くなっている。
    expect(errorOf(fs.writeFile('/home/z', utf8('z')))).toBe('not-found');
    expect(valueOf(fs.list('/'))).toEqual([]);
  });

  it('`Proxy` で包んだ受け手から呼んでも、検査と変更の間に、受け手は読まれない', () => {
    const { fs, link } = sampleFs();
    const reads: string[] = [];
    const wrapped = new Proxy(fs, {
      get(target, key, receiver) {
        reads.push(String(key));
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    let readsAtAssert = -1;
    link.onAssert = () => {
      readsAtAssert = reads.length;
    };
    valueOf(wrapped.writeFile('/home/p.txt', utf8('proxy')));
    expect(reads).toEqual(['writeFile']);
    expect(readsAtAssert).toBe(1);
    expect(wrapped.importImage(SMALL_IMAGE)).toEqual({ ok: true });
    expect(reads).toEqual(['writeFile', 'importImage']);
    expect(textOf(valueOf(fs.readFile('/etc/motd')))).toBe('hi');
  });

  it('引数のバイト列は、検査の前に写す（検査の中で、元のバイト列を書き換えても、入るのは、渡した時点の中身。Codex J2-M01）', () => {
    const { fs, link } = sampleFs();
    const data = utf8('before');
    link.onAssert = () => {
      data.fill(0x78);
    };
    valueOf(fs.writeFile('/home/a.txt', data));
    expect(textOf(valueOf(fs.readFile('/home/a.txt')))).toBe('before');
    expect(textOf(data)).toBe('xxxxxx');
    // FS イメージも同じ（検査の中で壊しても、渡した時点のイメージが読み込まれる）。
    const image = SMALL_IMAGE.slice();
    link.onAssert = () => {
      image.fill(0);
    };
    expect(fs.importImage(image)).toEqual({ ok: true });
    expect(textOf(valueOf(fs.readFile('/etc/motd')))).toBe('hi');
  });

  it('`Proxy` で包んだバイト列は、読まずに断る（検査も呼ばない。Codex H1-C04・H2-C02）', () => {
    const { fs, link } = sampleFs();
    const touched: string[] = [];
    /** 触られたことを記録する、バイト列の包み。 */
    const watched = (bytes: Uint8Array): Uint8Array =>
      new Proxy(bytes, {
        get(target, key) {
          touched.push(`get ${String(key)}`);
          const value: unknown = Reflect.get(target, key, target);
          return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
        },
        has(target, key) {
          touched.push(`has ${String(key)}`);
          return Reflect.has(target, key);
        },
        getPrototypeOf(target) {
          touched.push('getPrototypeOf');
          return Reflect.getPrototypeOf(target);
        },
        ownKeys(target) {
          touched.push('ownKeys');
          return Reflect.ownKeys(target);
        },
      });
    const before = snapshot(fs);
    expect(() => fs.writeFile('/home/p.bin', watched(pattern(5000)))).toThrow(TypeError);
    expect(() => fs.importImage(watched(SMALL_IMAGE))).toThrow(TypeError);
    expect(touched).toEqual([]);
    expect(link.calls).toEqual([]);
    expect(snapshot(fs)).toEqual(before);
  });

  it('長さは、本物の長さを読む（`length` を偽る派生クラスでも、上限をすり抜けない。Codex H1-C04・H2-C02）', () => {
    /** `length`・イテレーター・`slice` を偽る、`Uint8Array` の派生クラス。 */
    class Liar extends Uint8Array {
      override get length(): number {
        return 1;
      }

      override [Symbol.iterator](): ArrayIterator<number> {
        throw new Error('The iterator must not be used');
      }

      override slice(): this {
        throw new Error('slice() must not be used');
      }

      static get [Symbol.species](): Uint8ArrayConstructor {
        throw new Error('The species must not be read');
      }
    }
    const { fs, link } = sampleFs();
    const before = snapshot(fs);
    expect(errorOf(fs.writeFile('/home/big', new Liar(HOST_FS_MAX_FILE_BYTES + 1)))).toBe('file-too-large');
    expect(snapshot(fs)).toEqual(before);
    expect(link.calls).toEqual(['assertHostChange:upload']);
    // 上限ちょうどは、入る。中身は、本物の中身。
    const exact = new Liar(HOST_FS_MAX_FILE_BYTES);
    exact.set(pattern(HOST_FS_MAX_FILE_BYTES));
    valueOf(fs.writeFile('/home/big', exact));
    expect(valueOf(fs.stat('/home/big')).size).toBe(HOST_FS_MAX_FILE_BYTES);
    expect(Buffer.from(valueOf(fs.readFile('/home/big'))).equals(pattern(HOST_FS_MAX_FILE_BYTES))).toBe(true);
    // FS イメージも同じ。
    const liar = new Liar(SMALL_IMAGE.length);
    liar.set(SMALL_IMAGE);
    expect(fs.importImage(liar)).toEqual({ ok: true });
    expect(textOf(valueOf(fs.readFile('/etc/motd')))).toBe('hi');
    // 自分で書き出したイメージは、いつも読み込める（上限を超えるファイルが、木に入らない）。
    expect(fs.importImage(fs.exportImage())).toEqual({ ok: true });
  });

  it('同じ領域を見る別の見え方（Node.js の `Buffer`）を渡しても、中身は写し（Codex H1-C02・H2-C03）', () => {
    const { fs, guest } = sampleFs();
    const shared = Buffer.from('hello');
    valueOf(fs.writeFile('/home/b.txt', shared));
    shared.fill(0x78);
    expect(textOf(valueOf(fs.readFile('/home/b.txt')))).toBe('hello');
    const image = Buffer.from(SMALL_IMAGE);
    expect(fs.importImage(image)).toEqual({ ok: true });
    image.fill(0x20);
    expect(textOf(getFile(guest, '/etc/motd'))).toBe('hi');
  });
});

describe('ゲストの操作の引数（S4a-7 (d)。Codex H1-C01・H1-C02・H2-C03・H2-C04）', () => {
  it('パスに `Buffer` を渡しても、木の名前は、渡したものとも、返したものとも、領域を分け合わない', () => {
    const { fs, guest } = connectedFs();
    const path = Buffer.from('/a');
    valueOf(guest.mkdir(path));
    const file = Buffer.from('/a/f');
    valueOf(guest.close(valueOf(guest.open(file, WC)).handle));
    valueOf(guest.openDirectory(utf8('/')));
    // 渡したバイト列を書き換える。
    path[1] = 0x62;
    file[3] = 0x67;
    const first = valueOf(guest.readDirectory(0));
    expect(textOf(first!.name)).toBe('a');
    // 返った名前を書き換える。
    first!.name[0] = 0x63;
    valueOf(guest.openDirectory(utf8('/')));
    expect(textOf(valueOf(guest.readDirectory(1))!.name)).toBe('a');
    expect(valueOf(fs.list('/')).map((entry) => entry.name)).toEqual(['a']);
    expect(valueOf(fs.list('/a')).map((entry) => entry.name)).toEqual(['f']);
    // OPEN で作ったファイルの名前のバイト列も、同じ（一覧の名前は、バイト列から返る）。
    valueOf(guest.openDirectory(utf8('/a')));
    const inner = valueOf(guest.readDirectory(2));
    expect(textOf(inner!.name)).toBe('f');
    inner!.name[0] = 0x68;
    valueOf(guest.openDirectory(utf8('/a')));
    expect(textOf(valueOf(guest.readDirectory(3))!.name)).toBe('f');
    valueOf(guest.closeDirectory(2));
    valueOf(guest.closeDirectory(3));
    expect(valueOf(guest.stat(utf8('/a/f')))).toEqual({ kind: 1, size: 0 });
    expect(errorOf(guest.stat(utf8('/b')))).toBe(E.ENOENT);
    expect(fs.handles().map((state) => state.path)).toEqual(['/', '/']);
  });

  it('WRITE のデータに `Buffer` を渡しても、ファイルの中身は写し', () => {
    const { fs, guest } = connectedFs();
    const { handle } = valueOf(guest.open(utf8('/w'), WC));
    const data = Buffer.from('abcdef');
    expect(valueOf(guest.write(handle, data))).toBe(6);
    data.fill(0x7A);
    expect(textOf(valueOf(fs.readFile('/w')))).toBe('abcdef');
  });

  it.each([
    ['open', (guest: HostFsService, bytes: Uint8Array) => guest.open(bytes, WC)],
    ['stat', (guest: HostFsService, bytes: Uint8Array) => guest.stat(bytes)],
    ['unlink', (guest: HostFsService, bytes: Uint8Array) => guest.unlink(bytes)],
    ['mkdir', (guest: HostFsService, bytes: Uint8Array) => guest.mkdir(bytes)],
    ['openDirectory', (guest: HostFsService, bytes: Uint8Array) => guest.openDirectory(bytes)],
    ['write', (guest: HostFsService, bytes: Uint8Array) => guest.write(0, bytes)],
  ] as const)('`Proxy` で包んだバイト列（%s）は、読まずに断り、何も変えない', (_label, call) => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/w.bin'), WC));
    const touched: string[] = [];
    const wrapped = new Proxy(utf8('/home/readme.txt'), {
      get(target, key) {
        touched.push(String(key));
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    const before = snapshot(fs);
    expect(() => call(guest, wrapped)).toThrow(TypeError);
    expect(touched).toEqual([]);
    expect(snapshot(fs)).toEqual(before);
  });

  it('切り離された領域の上の配列は、受け取らない（空のバイト列としては、扱わない。Codex K2-m01）', () => {
    const { fs, guest, link } = sampleFs();
    const detached = (): Uint8Array => {
      const bytes = new Uint8Array(4);
      structuredClone(bytes.buffer, { transfer: [bytes.buffer] });
      expect(bytes.length).toBe(0);
      return bytes;
    };
    const before = snapshot(fs);
    expect(() => fs.writeFile('/a', detached())).toThrow(TypeError);
    expect(() => fs.importImage(detached())).toThrow(TypeError);
    expect(() => guest.stat(detached())).toThrow(TypeError);
    expect(() => guest.open(detached(), R)).toThrow(TypeError);
    expect(() => guest.unlink(detached())).toThrow(TypeError);
    expect(() => guest.mkdir(detached())).toThrow(TypeError);
    expect(() => guest.openDirectory(detached())).toThrow(TypeError);
    // WRITE のデータは、長さ 0 と読めるので、長さの約束（1〜256 バイト）の違反になる。
    expect(() => guest.write(0, detached())).toThrow(RangeError);
    // 検査は、呼ばれていない。何も変わっていない（空のファイル `/a` も、できていない）。
    expect(link.calls).toEqual([]);
    expect(snapshot(fs)).toEqual(before);
  });

  it('数の引数に、数でないものを渡しても、文字列にしない（呼び出し元のコードが動かない。Codex J1-m01）', () => {
    const { fs, guest } = sampleFs();
    let calls = 0;
    const trap = {
      [Symbol.toPrimitive](): number {
        calls += 1;
        return 0;
      },
      toString(): string {
        calls += 1;
        return '0';
      },
      valueOf(): number {
        calls += 1;
        return 0;
      },
    } as unknown as number;
    const before = snapshot(fs);
    expect(() => guest.close(trap)).toThrow(RangeError);
    expect(() => guest.read(trap, 1)).toThrow(RangeError);
    expect(() => guest.read(0, trap)).toThrow(RangeError);
    expect(() => guest.seek(trap, 0)).toThrow(RangeError);
    expect(() => guest.seek(0, trap)).toThrow(RangeError);
    expect(() => guest.open(utf8('/home/readme.txt'), trap)).toThrow(RangeError);
    expect(() => guest.write(trap, utf8('x'))).toThrow(RangeError);
    expect(() => guest.readDirectory(trap)).toThrow(RangeError);
    expect(() => guest.closeDirectory(trap)).toThrow(RangeError);
    expect(calls).toBe(0);
    expect(snapshot(fs)).toEqual(before);
  });

  it('WRITE は、渡されたものの `length`・`subarray` を読まない（検査した長さと、書く長さが食い違わない）', () => {
    /** `length` を偽り、`subarray` で例外を投げる派生クラス。 */
    class Liar extends Uint8Array {
      override get length(): number {
        return 300;
      }

      override subarray(): this {
        throw new Error('subarray() must not be used');
      }
    }
    const { fs, guest } = connectedFs();
    valueOf(fs.writeFile('/a', new Uint8Array(4097)));
    valueOf(guest.open(utf8('/a'), MODE.READ | MODE.WRITE));
    // かたまりの境界（4096）をまたいで、2 バイトを書く。
    valueOf(guest.seek(0, 4095));
    const data = new Liar(2);
    data.set([7, 8]);
    expect(valueOf(guest.write(0, data))).toBe(2);
    valueOf(guest.seek(0, 4094));
    expect([...valueOf(guest.read(0, 3))]).toEqual([0, 7, 8]);
    expect(valueOf(fs.stat('/a')).size).toBe(4097);
    // 本物の長さが、約束（1〜256 バイト）の外なら、断る（偽った長さでは、通らない）。
    class Short extends Uint8Array {
      override get length(): number {
        return 1;
      }
    }
    const before = snapshot(fs);
    expect(() => guest.write(0, new Short(257))).toThrow(RangeError);
    expect(() => guest.write(0, new Short(0))).toThrow(RangeError);
    expect(snapshot(fs)).toEqual(before);
  });
});

describe('全体の置き換えの知らせ（`replaced()`）が例外を投げたとき（S4a-7 (e)。Codex H2-M01）', () => {
  it('置き換えは済んでいて、戻らない。例外は、そのまま伝わる。その後も、サービスは使える', () => {
    const { fs, guest, link } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    const failure = new Error('The device failed to reset');
    link.onReplaced = () => {
      throw failure;
    };
    let thrown: unknown;
    try {
      fs.importImage(SMALL_IMAGE);
    } catch (error) {
      thrown = error;
    }
    // 同じ例外のオブジェクトが、そのまま伝わる。
    expect(thrown).toBe(failure);
    expect(link.calls).toEqual(['assertHostChange:replace', 'replaced']);
    // 木は、新しいもの。ハンドルは、すべて捨ててある。
    expect(fs.handles()).toEqual([]);
    expect(errorOf(fs.stat('/home/readme.txt'))).toBe('not-found');
    expect(textOf(valueOf(fs.readFile('/etc/motd')))).toBe('hi');
    // 中の数え方も、新しい木のもの（読み込み直さずに、そのまま確かめる。`/etc/motd` の 2 バイトを除いて、
    // ちょうど 4 MiB まで入る）。
    link.onReplaced = undefined;
    for (let index = 0; index < 3; index++) {
      valueOf(fs.writeFile(`/fill${index}`, new Uint8Array(MIB)));
    }
    expect(errorOf(fs.writeFile('/fill3', new Uint8Array(MIB - 1)))).toBe('no-space');
    valueOf(fs.writeFile('/fill3', new Uint8Array(MIB - 2)));
    expect(errorOf(fs.writeFile('/over', new Uint8Array(1)))).toBe('no-space');
    // 数も、新しい木のもの（`/etc`・`/etc/motd` と、上の 4 つで、6 個。空のファイルで、ちょうど 1,024 個まで
    // 入る。Codex K2-M02）。
    for (let index = 6; index < HOST_FS_MAX_ENTRIES; index++) {
      valueOf(fs.writeFile(`/e${index}`, new Uint8Array(0)));
    }
    expect(errorOf(fs.writeFile('/e-over', new Uint8Array(0)))).toBe('too-many-entries');
    expect(valueOf(fs.list('/'))).toHaveLength(HOST_FS_MAX_ENTRIES - 1);
    // 書き出して、読み込める。
    expect(fs.importImage(fs.exportImage())).toEqual({ ok: true });
  });

  it.each([
    ['ふつうに戻る', false],
    ['操作を成功させてから、例外を投げる', true],
  ] as const)('知らせの中で成功した操作（アップロードと OPEN）は、残る（%s。Codex J2-M03）', (_label, throws) => {
    const { fs, guest, link } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    const failure = new Error('The device failed to reset');
    link.onReplaced = () => {
      // 新しい木に、ファイルを置いて、開く。
      valueOf(fs.writeFile('/x', Uint8Array.of(1, 2, 3)));
      expect(valueOf(guest.open(utf8('/x'), R)).handle).toBe(0);
      if (throws) {
        throw failure;
      }
    };
    let thrown: unknown;
    let result: unknown;
    try {
      result = fs.importImage(SMALL_IMAGE);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(throws ? failure : undefined);
    expect(result).toEqual(throws ? undefined : { ok: true });
    link.onReplaced = undefined;
    // 知らせの中で開いたハンドルは、残っている（置き換えの後で、もう 1 度捨てられていない）。
    expect(fs.handles()).toEqual([{ handle: 0, kind: 'file', path: '/x', mode: R, position: 0 }]);
    expect(fs.isOpen('/x')).toBe(true);
    expect([...valueOf(guest.read(0, 16))]).toEqual([1, 2, 3]);
    expect(errorOf(fs.writeFile('/x', Uint8Array.of(9)))).toBe('busy');
    // 閉じれば、置き換えられる（開いている数が、ハンドルの表と合っている）。
    valueOf(guest.close(0));
    expect(fs.isOpen('/x')).toBe(false);
    valueOf(fs.writeFile('/x', Uint8Array.of(9)));
    expect([...valueOf(fs.readFile('/x'))]).toEqual([9]);
  });
});

describe('全体の置き換えの知らせ（`replaced()`）の中から、もう 1 度、全体を置き換えたとき（S4a-7 (e)。Codex K2-M03）', () => {
  it('内側の木が残る（外側が、知らせの後で、自分の木に戻さない）。ホストとゲストは、同じ木を見る', () => {
    const { fs, guest, link } = sampleFs();
    /** `/x` に 1 バイトだけを持つ FS イメージ。 */
    const imageWith = (value: number): Uint8Array => {
      const other = createHostFs();
      valueOf(other.writeFile('/x', Uint8Array.of(value)));
      return other.exportImage();
    };
    link.onReplaced = () => {
      // 入れ子にするのは、1 度だけ。
      link.onReplaced = undefined;
      expect([...valueOf(fs.readFile('/x'))]).toEqual([1]);
      expect(fs.importImage(imageWith(2))).toEqual({ ok: true });
      expect(valueOf(guest.open(utf8('/x'), R)).handle).toBe(0);
    };
    expect(fs.importImage(imageWith(1))).toEqual({ ok: true });
    expect(link.calls).toEqual(['assertHostChange:replace', 'replaced', 'assertHostChange:replace', 'replaced']);
    // ホストから見ても、ゲストから見ても、内側の木。
    expect([...valueOf(fs.readFile('/x'))]).toEqual([2]);
    expect(fs.handles()).toEqual([{ handle: 0, kind: 'file', path: '/x', mode: R, position: 0 }]);
    expect([...valueOf(guest.read(0, 16))]).toEqual([2]);
    // 内側で開いたハンドルは、今の木のファイルをつかんでいる（開いている数が、ハンドルの表と合っている）。
    expect(fs.isOpen('/x')).toBe(true);
    expect(errorOf(fs.writeFile('/x', Uint8Array.of(9)))).toBe('busy');
    valueOf(guest.close(0));
    expect(fs.isOpen('/x')).toBe(false);
    valueOf(fs.writeFile('/x', Uint8Array.of(9)));
    expect([...getFile(guest, '/x')]).toEqual([9]);
  });
});

describe('writeFile（アップロード。正本 9.4）', () => {
  it('無ければ作り、あれば中身を置き換える', () => {
    const { fs, guest } = sampleFs();
    valueOf(fs.writeFile('/home/new.bin', pattern(5000)));
    expect(getFile(guest, '/home/new.bin')).toEqual(pattern(5000));
    valueOf(fs.writeFile('/home/new.bin', utf8('short')));
    expect(textOf(getFile(guest, '/home/new.bin'))).toBe('short');
    valueOf(fs.writeFile('/home/new.bin', new Uint8Array(0)));
    expect(valueOf(guest.stat(utf8('/home/new.bin'))).size).toBe(0);
  });

  it('渡したバイト列を、後で書き換えても、ファイルの中身は変わらない', () => {
    const { fs } = sampleFs();
    const data = utf8('original');
    valueOf(fs.writeFile('/home/f', data));
    data.fill(0x58);
    expect(textOf(valueOf(fs.readFile('/home/f')))).toBe('original');
  });

  it('`Uint8Array` の部分の並び（subarray）も、その範囲だけを置く', () => {
    const { fs } = sampleFs();
    valueOf(fs.writeFile('/home/f', utf8('0123456789').subarray(3, 7)));
    expect(textOf(valueOf(fs.readFile('/home/f')))).toBe('3456');
  });

  it('対象のファイルだけを変え、ほかのハンドルと、その位置は変えない（正本 8 章）', () => {
    const { fs, guest } = sampleFs();
    putFile(guest, '/home/other', pattern(100));
    valueOf(guest.open(utf8('/home/other'), R));
    valueOf(guest.read(0, 40));
    valueOf(guest.openDirectory(utf8('/home')));
    valueOf(guest.readDirectory(1));
    const handles = fs.handles();
    valueOf(fs.writeFile('/home/readme.txt', utf8('changed')));
    valueOf(fs.writeFile('/home/added', utf8('added')));
    expect(fs.handles()).toEqual(handles);
    expect(valueOf(guest.read(0, 10))).toEqual(pattern(100).slice(40, 50));
    // 一覧のハンドルは、開いた時点の写しのまま。
    expect(valueOf(guest.readDirectory(1))).toMatchObject({ size: 19 });
    expect(valueOf(guest.readDirectory(1))).toBeUndefined();
  });

  describe('検査の順', () => {
    /** 予約のディレクトリと、開いているファイルを持つ FS。 */
    function prepared() {
      const connected = connectedFs({ reservedDirectories: LREXOS_RESERVED_DIRECTORIES });
      makeDirectories(connected.guest, '/dev', '/home');
      putFile(connected.guest, '/home/readme.txt', utf8('Welcome to LrexOS.\n'));
      putFile(connected.guest, '/home/open.txt', utf8('open'));
      valueOf(connected.guest.open(utf8('/home/open.txt'), R));
      return connected;
    }

    const small = utf8('x');
    const tooLarge = new Uint8Array(HOST_FS_MAX_FILE_BYTES + 1);

    it.each([
      ['パスの形: 空', '', small, 'invalid-path'],
      ['パスの形: 相対パス', 'home/a', small, 'invalid-path'],
      ['パスの形: `/` で終わる', '/home/', small, 'invalid-path'],
      ['パスの形: `..`', '/home/../a', small, 'invalid-path'],
      ['パスの形: 孤立したサロゲート', '/home/\uD800', small, 'invalid-path'],
      ['パスの形: 64 バイトの名前', `/home/${a(64)}`, small, 'name-too-long'],
      ['パスの形: 128 バイト', `/${a(63)}/${a(63)}`, small, 'name-too-long'],
      ['ルート', '/', small, 'is-directory'],
      ['途中の名前が無い', '/none/a', small, 'not-found'],
      ['途中の名前がファイル', '/home/readme.txt/a', small, 'not-directory'],
      ['ディレクトリ', '/home', small, 'is-directory'],
      ['予約のディレクトリの中', '/dev/tty', small, 'reserved'],
      ['開かれている', '/home/open.txt', small, 'busy'],
      ['1 MiB を超える', '/home/big', tooLarge, 'file-too-large'],
      // 2 つの誤りに当たる場合（上の行の誤りを返す）。
      ['パスの形 ＋ 大きすぎる', 'home/a', tooLarge, 'invalid-path'],
      ['途中の名前が無い ＋ 大きすぎる', '/none/a', tooLarge, 'not-found'],
      ['ディレクトリ ＋ 大きすぎる', '/home', tooLarge, 'is-directory'],
      ['予約 ＋ 大きすぎる', '/dev/tty', tooLarge, 'reserved'],
      ['開かれている ＋ 大きすぎる', '/home/open.txt', tooLarge, 'busy'],
      ['置き換え ＋ 大きすぎる', '/home/readme.txt', tooLarge, 'file-too-large'],
    ] as const)('%s → %s（何も変えない）', (_label, path, data, error) => {
      const { fs } = prepared();
      const before = snapshot(fs);
      expect(errorOf(fs.writeFile(path, data))).toBe(error);
      expect(snapshot(fs)).toEqual(before);
    });

    it('1 MiB ちょうどは置ける', () => {
      const { fs } = prepared();
      valueOf(fs.writeFile('/home/big', pattern(HOST_FS_MAX_FILE_BYTES)));
      expect(valueOf(fs.readFile('/home/big'))).toEqual(pattern(HOST_FS_MAX_FILE_BYTES));
    });

    it('書くために開かれているファイルも、置き換えられない。閉じれば、置き換えられる', () => {
      const { fs, guest } = prepared();
      valueOf(guest.open(utf8('/home/readme.txt'), MODE.WRITE));
      expect(errorOf(fs.writeFile('/home/readme.txt', small))).toBe('busy');
      valueOf(guest.close(1));
      valueOf(fs.writeFile('/home/readme.txt', small));
      valueOf(guest.close(0));
      valueOf(fs.writeFile('/home/open.txt', small));
    });

    it('数の上限: 新しいファイルは置けず、あるファイルの置き換えは通る。大きすぎるほうが、数の上限より先', () => {
      const { fs, guest } = connectedFs();
      for (let index = 0; index < HOST_FS_MAX_ENTRIES; index++) {
        valueOf(guest.close(valueOf(guest.open(utf8(`/f${index}`), WC)).handle));
      }
      const before = snapshot(fs);
      expect(errorOf(fs.writeFile('/over', small))).toBe('too-many-entries');
      expect(errorOf(fs.writeFile('/over', tooLarge))).toBe('file-too-large');
      expect(snapshot(fs)).toEqual(before);
      valueOf(fs.writeFile('/f0', utf8('replaced')));
      expect(textOf(getFile(guest, '/f0'))).toBe('replaced');
    });

    it('全体の上限: 置き換える前の大きさを引いて数える。数の上限のほうが、全体の上限より先', () => {
      const { fs, guest } = connectedFs();
      for (let index = 0; index < 4; index++) {
        valueOf(fs.writeFile(`/fill${index}`, pattern(MIB, index)));
      }
      const before = snapshot(fs);
      expect(errorOf(fs.writeFile('/one', small))).toBe('no-space');
      expect(snapshot(fs)).toEqual(before);
      // 空のファイルは、置ける。
      valueOf(fs.writeFile('/empty', new Uint8Array(0)));
      // 同じ大きさでの置き換えは、通る（古い分を引く）。
      valueOf(fs.writeFile('/fill0', pattern(MIB, 9)));
      expect(valueOf(fs.readFile('/fill0'))).toEqual(pattern(MIB, 9));
      // 小さくして空けた分だけ、ほかに置ける。
      valueOf(fs.writeFile('/fill1', pattern(MIB - 10, 1)));
      expect(errorOf(fs.writeFile('/one', pattern(11)))).toBe('no-space');
      valueOf(fs.writeFile('/one', pattern(10)));
      expect(errorOf(guest.write(valueOf(guest.open(utf8('/x'), WC)).handle, small))).toBe(E.ENOSPC);
      valueOf(guest.close(0));
      // 数の上限に当たっていれば、全体の上限より先に、数の上限を返す。
      for (let index = 0; valueOf(fs.list('/')).length < HOST_FS_MAX_ENTRIES; index++) {
        valueOf(fs.writeFile(`/e${index}`, new Uint8Array(0)));
      }
      expect(errorOf(fs.writeFile('/over', small))).toBe('too-many-entries');
    });
  });
});

describe('importImage（全体の置き換え。正本 8 章・9.3）', () => {
  it('成功したら、木を置き換え、ハンドルをすべて捨てる。前のハンドルは、もう使えない', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), MODE.READ | MODE.WRITE));
    valueOf(guest.openDirectory(utf8('/home')));
    expect(fs.importImage(SMALL_IMAGE)).toEqual({ ok: true });
    expect(fs.handles()).toEqual([]);
    expect(errorOf(guest.read(0, 1))).toBe(E.EBADF);
    expect(errorOf(guest.write(0, utf8('x')))).toBe(E.EBADF);
    expect(errorOf(guest.readDirectory(1))).toBe(E.EBADF);
    expect(errorOf(guest.stat(utf8('/home')))).toBe(E.ENOENT);
    // 新しいハンドルは、0 から。
    expect(valueOf(guest.open(utf8('/etc/motd'), MODE.WRITE)).handle).toBe(0);
  });

  it('拒否したときは、今の木も、ハンドルも変えず、replaced も呼ばない', () => {
    const { fs, guest, link } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    valueOf(guest.read(0, 3));
    const before = snapshot(fs);
    const broken = imageOf({
      format: 'lrexos-fs',
      version: 1,
      entries: [
        { path: '/ok', type: 'dir' },
        { path: '/ok/file', type: 'file', content: 'Zh==' },
      ],
    });
    expect(fs.importImage(broken)).toEqual({
      ok: false,
      error: { kind: 'invalid-content', index: 1, path: '/ok/file' },
    });
    expect(snapshot(fs)).toEqual(before);
    expect(link.calls).toEqual(['assertHostChange:replace']);
    expect(textOf(valueOf(guest.read(0, 4)))).toBe('come');
  });

  it('8 MiB を超えるイメージは、読まずに断る', () => {
    const { fs } = sampleFs();
    const before = snapshot(fs);
    expect(fs.importImage(new Uint8Array(8 * MIB + 1).fill(0x20))).toEqual({ ok: false, error: { kind: 'too-large' } });
    expect(snapshot(fs)).toEqual(before);
  });

  it('渡したバイト列を、後で書き換えても、取り込んだ中身は変わらない', () => {
    const { fs } = sampleFs();
    const image = SMALL_IMAGE.slice();
    expect(fs.importImage(image)).toEqual({ ok: true });
    image.fill(0x20);
    expect(textOf(valueOf(fs.readFile('/etc/motd')))).toBe('hi');
  });

  it('予約のディレクトリは、置き換えた後の木でも、予約のまま', () => {
    const { fs, guest } = connectedFs({ reservedDirectories: LREXOS_RESERVED_DIRECTORIES });
    const image = imageOf({ format: 'lrexos-fs', version: 1, entries: [{ path: '/dev', type: 'dir' }] });
    expect(fs.importImage(image)).toEqual({ ok: true });
    expect(errorOf(guest.mkdir(utf8('/dev/x')))).toBe(E.EINVAL);
    expect(errorOf(fs.writeFile('/dev/x', utf8('x')))).toBe('reserved');
    expect(fs.importImage(EMPTY_IMAGE)).toEqual({ ok: false, error: { kind: 'reserved-missing', path: '/dev' } });
  });

  it('置き換えた後は、内容の合計と数を、新しい木から数え直す', () => {
    const { fs, guest } = connectedFs();
    for (let index = 0; index < 4; index++) {
      valueOf(fs.writeFile(`/fill${index}`, new Uint8Array(MIB)));
    }
    expect(errorOf(fs.writeFile('/one', utf8('x')))).toBe('no-space');
    expect(fs.importImage(SMALL_IMAGE)).toEqual({ ok: true });
    valueOf(fs.writeFile('/one', new Uint8Array(MIB)));
    valueOf(fs.writeFile('/two', new Uint8Array(MIB)));
    valueOf(fs.writeFile('/three', new Uint8Array(MIB)));
    // 取り込んだ 2 バイト（/etc/motd）の分だけ、空きが少ない。
    expect(errorOf(fs.writeFile('/four', new Uint8Array(MIB)))).toBe('no-space');
    valueOf(fs.writeFile('/four', new Uint8Array(MIB - 2)));
    expect(errorOf(guest.write(valueOf(guest.open(utf8('/x'), WC)).handle, utf8('x')))).toBe(E.ENOSPC);
  });
});

describe('読むだけの入口', () => {
  it('stat: 種類と大きさ。名前は、パスの最後の名前', () => {
    const { fs } = sampleFs();
    expect(valueOf(fs.stat('/home'))).toEqual({ name: 'home', kind: 'directory', size: 0 });
    expect(valueOf(fs.stat('/home/readme.txt'))).toEqual({ name: 'readme.txt', kind: 'file', size: 19 });
  });

  it('list: 名前の UTF-8 のバイト順（正本 HP-02）', () => {
    const { fs, guest } = connectedFs();
    makeDirectories(guest, '/b', '/a');
    for (const name of ['\u{10000}', '\uFFFF', 'Z', 'a-b', 'a.txt']) {
      putFile(guest, `/${name}`, utf8(name));
    }
    expect(valueOf(fs.list('/')).map(({ name, kind, size }) => `${name}:${kind}:${size}`)).toEqual([
      'Z:file:1',
      'a:directory:0',
      'a-b:file:3',
      'a.txt:file:5',
      'b:directory:0',
      '\uFFFF:file:3',
      '\u{10000}:file:4',
    ]);
  });

  it('readFile: 中身の写し（返ったバイト列を書き換えても、ファイルは変わらない）', () => {
    const { fs } = sampleFs();
    const bytes = valueOf(fs.readFile('/home/readme.txt'));
    bytes.fill(0x58);
    expect(textOf(valueOf(fs.readFile('/home/readme.txt')))).toBe('Welcome to LrexOS.\n');
  });

  it.each([
    ['stat: 無い', (fs: HostFs) => fs.stat('/none'), 'not-found'],
    ['stat: 途中の名前が無い', (fs: HostFs) => fs.stat('/none/x'), 'not-found'],
    ['stat: 途中の名前がファイル', (fs: HostFs) => fs.stat('/home/readme.txt/x'), 'not-directory'],
    ['stat: パスの形', (fs: HostFs) => fs.stat('home'), 'invalid-path'],
    ['stat: 長すぎる名前', (fs: HostFs) => fs.stat(`/${a(64)}`), 'name-too-long'],
    ['list: ファイル', (fs: HostFs) => fs.list('/home/readme.txt'), 'not-directory'],
    ['list: 無い', (fs: HostFs) => fs.list('/none'), 'not-found'],
    ['list: パスの形', (fs: HostFs) => fs.list(''), 'invalid-path'],
    ['readFile: ディレクトリ', (fs: HostFs) => fs.readFile('/home'), 'is-directory'],
    ['readFile: ルート', (fs: HostFs) => fs.readFile('/'), 'is-directory'],
    ['readFile: 無い', (fs: HostFs) => fs.readFile('/home/none'), 'not-found'],
    ['readFile: 孤立したサロゲート', (fs: HostFs) => fs.readFile('/\uDC00'), 'invalid-path'],
  ])('%s → %s', (_label, call, error) => {
    const { fs } = sampleFs();
    expect(errorOf(call(fs))).toBe(error);
  });

  it('パスが文字列でなければ、例外', () => {
    const { fs } = sampleFs();
    expect(() => fs.stat(utf8('/') as unknown as string)).toThrow(TypeError);
    expect(() => fs.list(undefined as unknown as string)).toThrow(TypeError);
    expect(() => fs.readFile(null as unknown as string)).toThrow(TypeError);
    expect(() => fs.isOpen(1 as unknown as string)).toThrow(TypeError);
  });

  it('isOpen: 読むハンドルでも、書くハンドルでも true。閉じれば false。ファイルでなければ false', () => {
    const { fs, guest } = sampleFs();
    expect(fs.isOpen('/home/readme.txt')).toBe(false);
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    expect(fs.isOpen('/home/readme.txt')).toBe(true);
    valueOf(guest.close(0));
    expect(fs.isOpen('/home/readme.txt')).toBe(false);
    valueOf(guest.open(utf8('/home/readme.txt'), MODE.WRITE));
    expect(fs.isOpen('/home/readme.txt')).toBe(true);
    guest.reset();
    expect(fs.isOpen('/home/readme.txt')).toBe(false);
    valueOf(guest.openDirectory(utf8('/home')));
    expect(fs.isOpen('/home')).toBe(false);
    expect(fs.isOpen('/')).toBe(false);
    expect(fs.isOpen('/none')).toBe(false);
    expect(fs.isOpen('relative')).toBe(false);
  });

  it('handles: 番号の順の写し（書き換えても、表は変わらない）', () => {
    const { fs, guest } = sampleFs();
    valueOf(guest.open(utf8('/home/readme.txt'), R));
    valueOf(guest.openDirectory(utf8('/')));
    valueOf(guest.close(0));
    valueOf(guest.open(utf8('/home/w'), WC));
    const states = fs.handles();
    expect(states).toEqual([
      { handle: 0, kind: 'file', path: '/home/w', mode: WC, position: 0 },
      { handle: 1, kind: 'directory', path: '/', position: 0, count: 1 },
    ]);
    (states as unknown[]).length = 0;
    expect(fs.handles()).toHaveLength(2);
  });
});
