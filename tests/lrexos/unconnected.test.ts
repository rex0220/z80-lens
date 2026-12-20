// lrexos モードのボード: HostFS のつなぎ方と、つながないボード（docs/architecture.md S4a-8 (f)）。
// 要件: Stage 4a の Z-01・Z-03。
//
// 観点は、LrexOS のリポジトリの docs/hostfs-protocol.md の 11 章の「未接続」（STATUS が 0xFF）。
import { describe, expect, it } from 'vitest';
import { Board, HostFsDevice, runBatch } from '../../src/core';
import type { BoardMode, HostFsBoardLink, HostFsProvider } from '../../src/core';
import { createHostFs } from '../../src/hostfs';
import { utf8 } from '../helpers/host-fs';
import {
  CMD,
  Z80Program,
  command,
  createFakeProvider,
  createFakeService,
  INITIAL_IMAGE,
  initialFs,
  loadZ80,
  lrexosMachine,
  memoryBytes,
  registers,
} from '../helpers/host-fs-device';

const HOST_FS_PORTS = Array.from({ length: 16 }, (_, at) => 0x40 + at);

describe('HostFS をつながない、lrexos モードのボード', () => {
  it('hostFs を省くと、HostFS が無い: board.hostFs は undefined。0x40〜0x4F を読むと 0xFF', () => {
    const board = new Board({ mode: 'lrexos' });
    expect(board.hostFs).toBeUndefined();
    expect(HOST_FS_PORTS.map((port) => board.io.read(port))).toEqual(HOST_FS_PORTS.map(() => 0xFF));
    // 書き込みは、無視される（例外にならない）。
    for (const port of HOST_FS_PORTS) {
      expect(() => board.io.write(port, 0x01)).not.toThrow();
    }
    expect(board.io.read(0x40)).toBe(0xFF);
    expect(board.hostFsChangeRefusal('upload')).toBe('not-connected');
    expect(board.hostFsChangeRefusal('replace')).toBe('not-connected');
  });

  it('hostFs: undefined を渡しても、同じ', () => {
    const board = new Board({ mode: 'lrexos', hostFs: undefined });
    expect(board.hostFs).toBeUndefined();
    expect(board.io.read(0x40)).toBe(0xFF);
  });

  it('プログラムは、STATUS = 0xFF（HostFS が無い）を読む。RESET・GET_VERSION を書いても、止まらない', () => {
    const board = new Board({ mode: 'lrexos' });
    const program = new Z80Program()
      .command(CMD.RESET)
      .command(CMD.GET_VERSION)
      .inTo(0x40, 0x5000)
      .inTo(0x46, 0x5001)
      .inTo(0x42, 0x5002)
      .halt();
    loadZ80(board, program);
    expect(runBatch(board, { maxSteps: 100 }).stopReason).toBe('halted');
    expect([...memoryBytes(board, 0x5000, 3)]).toEqual([0xFF, 0xFF, 0xFF]);
    // Reset も、立て直しも、今までどおり。
    board.reset();
    expect(board.gateState).toBe('open');
  });

  it('ポートの割り当ては、固定してある（後から、HostFS をつなげない）', () => {
    const board = new Board({ mode: 'lrexos' });
    const device = new HostFsDevice(createFakeService());
    expect(() => board.io.attach(device.ports, device)).toThrow();
    expect(board.io.read(0x40)).toBe(0xFF);
  });
});

describe('HostFS をつないだ、lrexos モードのボード', () => {
  it('board.hostFs は、0x40〜0x4F につないだデバイス。STATUS は 0x00', () => {
    const { board, device } = lrexosMachine();
    expect(board.hostFs).toBe(device);
    expect(device).toBeInstanceOf(HostFsDevice);
    expect(device.ports).toEqual(HOST_FS_PORTS);
    expect(board.io.read(0x40)).toBe(0x00);
    expect(command(board.io, CMD.GET_VERSION)).toMatchObject({ status: 0, argument: 1 });
    // ほかのポートは、今までどおり。
    expect(board.io.read(0x3F)).toBe(0xFF);
    expect(board.io.read(0x50)).toBe(0xFF);
    expect(board.io.read(0x30)).toBe(0xFF);
    expect(board.disk).toBeUndefined();
    expect(board.mode).toBe('lrexos');
    expect(board.branchPolicy).toBe('forbid');
  });

  it('connect は、作るときに 1 度だけ、受け手つきで呼ばれ、2 つの関数を持つ link を受け取る', () => {
    const calls: { receiver: unknown; link: HostFsBoardLink }[] = [];
    const service = createFakeService();
    const provider: HostFsProvider = {
      connect(this: unknown, link: HostFsBoardLink) {
        calls.push({ receiver: this, link });
        return service;
      },
    };
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.receiver).toBe(provider);
    expect(typeof calls[0]?.link.assertHostChange).toBe('function');
    expect(typeof calls[0]?.link.replaced).toBe('function');
    // 作るだけでは、サービスの操作は、呼ばれない。
    expect(service.calls).toEqual([]);
    expect(service.handleCalls).toBe(0);
    board.reset();
    loadZ80(board, new Z80Program().halt());
    expect(calls).toHaveLength(1);
    expect(service.names()).toEqual(['reset', 'reset']);
  });

  it('hostFs の connect は、1 度だけ読む（読むたびに違うものを返されても、確かめたものを呼ぶ）', () => {
    const service = createFakeService();
    let reads = 0;
    const provider = {
      get connect(): HostFsProvider['connect'] {
        reads++;
        return () => service;
      },
    };
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    expect(reads).toBe(1);
    expect(board.hostFs).toBeInstanceOf(HostFsDevice);
  });

  it('関数のオブジェクトも、hostFs として渡せる', () => {
    const service = createFakeService();
    const provider = Object.assign(() => {}, { connect: () => service }) as unknown as HostFsProvider;
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    expect(board.hostFs).toBeInstanceOf(HostFsDevice);
  });

  it('初期 FS の順（S4a-8 (f)）: サービスを作る → 初期のイメージを入れる → ボードを作る → プログラムを置く', () => {
    const fs = createHostFs({ reservedDirectories: ['/dev'] });
    // つなぐ前の読み込みは、検査なしで通る。
    expect(
      fs.importImage(
        utf8('{"format":"lrexos-fs","version":1,"entries":[{"path":"/dev","type":"dir"},{"path":"/motd","type":"file","content":"aGk="}]}'),
      ),
    ).toEqual({ ok: true });
    const board = new Board({ mode: 'lrexos', hostFs: fs });
    // つないだだけでは、門は開いたまま（置き換えの知らせは、来ていない）。
    expect(board.gateState).toBe('open');
    loadZ80(board, new Z80Program().command(CMD.RESET).command(CMD.GET_VERSION).halt());
    expect(runBatch(board, { maxSteps: 100 }).stopReason).toBe('halted');
    expect(registers(board.io)).toMatchObject({ status: 0, argument: 1 });
    expect(fs.readFile('/motd')).toMatchObject({ ok: true });
  });

  it('初期のイメージが断られたら、ボードを作らない（サービスは、つながっていないまま。直して、やり直せる）', () => {
    const fs = createHostFs({ reservedDirectories: ['/dev'] });
    expect(fs.importImage(utf8('{"format":"lrexos-fs","version":1,"entries":[]}'))).toMatchObject({
      ok: false,
      error: { kind: 'reserved-missing' },
    });
    expect(fs.importImage(utf8('{"format":"lrexos-fs","version":1,"entries":[{"path":"/dev","type":"dir"}]}'))).toEqual({
      ok: true,
    });
    expect(() => new Board({ mode: 'lrexos', hostFs: fs })).not.toThrow();
  });

  it('2 つのボードは、別々のサービスを持てる（互いに、影響しない）', () => {
    const first = lrexosMachine();
    const second = lrexosMachine();
    expect(first.fs.writeFile('/a', utf8('1')).ok).toBe(true);
    expect(second.fs.stat('/a')).toEqual({ ok: false, error: 'not-found' });
    first.board.io.write(0x43, 5);
    expect(second.board.io.read(0x43)).toBe(0);
  });
});

describe('ボードを作るときの誤り', () => {
  it.each(['standard', 'cpm'] as const)('%s モードに hostFs を渡すと RangeError（connect は、呼ばれない）', (mode: BoardMode) => {
    const provider = createFakeProvider();
    expect(() => new Board({ mode, hostFs: provider })).toThrow(RangeError);
    expect(() => new Board({ mode, hostFs: provider })).toThrow(`Board hostFs is only available in 'lrexos' mode: ${mode}`);
    expect(provider.link).toBeUndefined();
  });

  it('モードを省いて（標準モード）hostFs を渡しても、同じ', () => {
    const provider = createFakeProvider();
    expect(() => new Board({ hostFs: provider })).toThrow(RangeError);
    expect(provider.link).toBeUndefined();
  });

  it.each([null, 1, 'fs', {}, { connect: 1 }, { connect: null }, [], true])(
    'hostFs が、connect を持つものでなければ（%s）、TypeError',
    (value) => {
      expect(() => new Board({ mode: 'lrexos', hostFs: value as unknown as HostFsProvider })).toThrow(TypeError);
      expect(() => new Board({ mode: 'lrexos', hostFs: value as unknown as HostFsProvider })).toThrow(
        'Board hostFs must be a HostFsProvider (an object with a connect function)',
      );
    },
  );

  it.each(['standard', 'cpm'] as const)('%s モードでは、hostFs の形が違っていても、モードの誤り（RangeError）が先', (mode) => {
    for (const value of [null, {}, { connect: 1 }]) {
      expect(() => new Board({ mode, hostFs: value as unknown as HostFsProvider })).toThrow(RangeError);
    }
    // connect は、読まれない。
    let reads = 0;
    const provider = {
      get connect(): HostFsProvider['connect'] {
        reads++;
        return () => createFakeService();
      },
    };
    expect(() => new Board({ mode, hostFs: provider })).toThrow(RangeError);
    expect(reads).toBe(0);
  });

  it('引数の誤り（モード・履歴の上限）は、connect の前に出る（サービスは、つながっていないまま）', () => {
    const fs = initialFs();
    expect(() => new Board({ mode: 'lrexos', hostFs: fs, historyCapacity: 0 })).toThrow(RangeError);
    expect(() => new Board({ mode: 'other' as BoardMode, hostFs: fs })).toThrow(RangeError);
    // まだ、つなげる。
    expect(() => new Board({ mode: 'lrexos', hostFs: fs })).not.toThrow();
  });

  it('connect が例外を投げたら、ボードは作られない', () => {
    const provider = createFakeProvider();
    provider.onConnect = () => {
      throw new Error('connect failed');
    };
    expect(() => new Board({ mode: 'lrexos', hostFs: provider })).toThrow('connect failed');
  });

  it('作られなかったボードの link（connect が、取っておいたもの）: 検査は断り続け、知らせは何もしない', () => {
    // S4a-17 の 10。ボードは、準備ができた状態にならない。
    const provider = createFakeProvider();
    provider.onConnect = () => {
      throw new Error('connect failed');
    };
    expect(() => new Board({ mode: 'lrexos', hostFs: provider })).toThrow('connect failed');
    const link = provider.link;
    expect(link).toBeDefined();
    expect(() => link?.assertHostChange('upload')).toThrow('HostFs.upload is not allowed while the board is being built');
    expect(() => link?.assertHostChange('replace')).toThrow('HostFs.replace is not allowed while the board is being built');
    expect(() => link?.replaced()).not.toThrow();
  });

  it('サービスを、つないでから例外を投げる提供者: ボードは作られないが、サービスは、その link につながったまま', () => {
    // 「つながっていないまま」にするのは、提供者の務め（`src/hostfs/` の `connect` は、つなぐ前にしか、投げない）。
    // つないでしまった提供者のサービスは、ホスト側の変更を、断り続ける（別のボードにも、つなげない）。
    const fs = initialFs();
    const provider: HostFsProvider = {
      connect(link) {
        fs.connect(link);
        throw new Error('failed after connecting');
      },
    };
    expect(() => new Board({ mode: 'lrexos', hostFs: provider })).toThrow('failed after connecting');
    expect(() => fs.writeFile('/a', utf8('x'))).toThrow('HostFs.upload is not allowed while the board is being built');
    expect(() => fs.importImage(utf8(INITIAL_IMAGE))).toThrow('HostFs.replace is not allowed while the board is being built');
    expect(() => new Board({ mode: 'lrexos', hostFs: fs })).toThrow();
    // 読み出しは、できる。
    expect(fs.stat('/dev')).toMatchObject({ ok: true });
  });

  it('1 つのサービスを、2 つのボードにつなげない（2 つめは、作られない。1 つめは、そのまま動く）', () => {
    const { board, fs } = lrexosMachine();
    expect(() => new Board({ mode: 'lrexos', hostFs: fs })).toThrow();
    expect(command(board.io, CMD.GET_VERSION)).toMatchObject({ status: 0, argument: 1 });
    expect(fs.writeFile('/a', utf8('x')).ok).toBe(true);
  });

  it('connect が返したものが、13 個の操作を持たなければ、TypeError', () => {
    const service = createFakeService();
    for (const broken of [undefined, null, {}, { ...service, readDirectory: undefined }, { ...service, handles: 1 }]) {
      const provider = { connect: () => broken } as unknown as HostFsProvider;
      expect(() => new Board({ mode: 'lrexos', hostFs: provider })).toThrow(TypeError);
    }
  });

  it('作っている間（connect の中）: assertHostChange は断り、replaced は何もしない', () => {
    const provider = createFakeProvider();
    const seen: string[] = [];
    provider.onConnect = (link) => {
      for (const kind of ['upload', 'replace'] as const) {
        try {
          link.assertHostChange(kind);
          seen.push('passed');
        } catch (error) {
          seen.push((error as Error).message);
        }
      }
      expect(() => link.replaced()).not.toThrow();
    };
    const board = new Board({ mode: 'lrexos', hostFs: provider });
    expect(seen).toEqual([
      'HostFs.upload is not allowed while the board is being built',
      'HostFs.replace is not allowed while the board is being built',
    ]);
    // 作っている間の replaced() は、何もしていない（門は開いている）。
    expect(board.gateState).toBe('open');
    // 作り終えた後は、普通の検査になる。
    expect(() => provider.link?.assertHostChange('upload')).not.toThrow();
  });
});

describe('標準モード・CP/M モードのボードは、今までどおり', () => {
  it.each(['standard', 'cpm'] as const)('%s: hostFs は無い。0x40〜0x4F は 0xFF。申告は、できる（何も変えない）', (mode) => {
    const board = new Board({ mode });
    expect(board.hostFs).toBeUndefined();
    expect(HOST_FS_PORTS.map((port) => board.io.read(port))).toEqual(HOST_FS_PORTS.map(() => 0xFF));
    expect(board.hostFsChangeRefusal('upload')).toBe('not-connected');
    expect(board.cpuRunning).toBe(false);
    board.setCpuRunning(true);
    expect(board.cpuRunning).toBe(true);
    expect(board.gateState).toBe('open');
    expect(() => board.advance()).not.toThrow();
    // 標準モード・CP/M モードでは、ポートの割り当ては、固定していない（今までどおり、足せる）。
    const device = new HostFsDevice(createFakeService());
    board.io.attach(device.ports, device);
    expect(board.io.read(0x40)).toBe(0x00);
  });
});
