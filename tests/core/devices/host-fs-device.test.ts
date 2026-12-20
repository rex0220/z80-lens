// HostFS のデバイス（docs/architecture.md S4a-8 (b)〜(e)・(g)）。要件: Stage 4a の Z-03。
//
// 試験用のサービス（呼び出しの記録と、決めた答え）で、デバイスだけを確かめる。約束の正本は、LrexOS の
// リポジトリの docs/hostfs-protocol.md（下の「正本」）。`src/hostfs/` とつないだ確認は、tests/lrexos/。
import { describe, expect, it } from 'vitest';
import {
  HOST_FS_COMMAND,
  HOST_FS_ERROR,
  HOST_FS_PORT_COUNT,
  HOST_FS_PROTOCOL_VERSION,
  HOST_FS_STATUS,
  HostFsDevice,
  PORT_HOST_FS_ARGUMENT,
  PORT_HOST_FS_BASE,
  PORT_HOST_FS_COMMAND,
  PORT_HOST_FS_DATA,
  PORT_HOST_FS_ERROR,
  PORT_HOST_FS_HANDLE,
  PORT_HOST_FS_LENGTH,
  PortIOBus,
} from '../../../src/core';
import type { HostFsDeviceState, HostFsService } from '../../../src/core';
import { BoardGate } from '../../../src/core/gate';
import {
  CMD,
  command,
  createFakeService,
  pathCommand,
  registers,
  sendData,
  setArgument,
  setHandle,
  setLength,
  takeData,
} from '../../helpers/host-fs-device';
import type { FakeService } from '../../helpers/host-fs-device';
import { utf8 } from '../../helpers/host-fs';

const E = HOST_FS_ERROR;

function make(): { device: HostFsDevice; service: FakeService } {
  const service = createFakeService();
  return { device: new HostFsDevice(service), service };
}

/** `call` 番目の呼び出しの、`at` 番目の引数（バイト列）。 */
function bytesArgument(service: FakeService, call: number, at: number): Uint8Array {
  const value = service.calls[call]?.args[at];
  if (!(value instanceof Uint8Array)) {
    throw new Error(`Call ${call} has no byte argument at ${at}`);
  }
  return value;
}

/** 外から見える状態の全部（レジスタ・バッファの数と位置・記録）。 */
function stateOf(device: HostFsDevice): HostFsDeviceState {
  return device.getState();
}

const INITIAL_STATE: Omit<HostFsDeviceState, 'counters' | 'handles'> = {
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

/**
 * コマンドの途中に、デバイスが初期化されたときの終わり方: レジスタとバッファは初期化したまま、STATUS と ERROR
 * だけが INTERNAL（docs/architecture.md S4a-20 の 2。成功に見せない）。
 */
const INTERNAL_AFTER_INIT = { ...INITIAL_STATE, status: 1, error: E.INTERNAL };
const INTERNAL_REGISTERS = { status: 1, error: E.INTERNAL, handle: 0, length: 0, argument: 0 };

const NO_COUNTS = { commands: 0, protocolViolations: 0, internalErrors: 0, overreads: 0, discardedTransfers: 0 };

/**
 * 読み過ぎと、手順の誤り（未定義の番号のコマンド）を、1 つずつ起こす（記録の数を、0 でない値にする。途中で 0 へ
 * 戻す誤りを、見分けるため。docs/architecture.md S4a-21 の 3）。
 */
function countSomething(device: HostFsDevice): void {
  expect(device.read(0x42)).toBe(0x00);
  device.write(0x40, 0x00);
  expect(device.getState().counters).toMatchObject({ protocolViolations: 1, overreads: 1 });
}

describe('HostFsDevice: 定数と、作り方', () => {
  it('ポートは 0x40〜0x4F の 16 個', () => {
    const { device } = make();
    expect(PORT_HOST_FS_BASE).toBe(0x40);
    expect(HOST_FS_PORT_COUNT).toBe(16);
    expect(device.ports).toEqual(Array.from({ length: 16 }, (_, at) => 0x40 + at));
    expect(Object.isFrozen(device.ports)).toBe(true);
    expect([
      PORT_HOST_FS_COMMAND,
      PORT_HOST_FS_ERROR,
      PORT_HOST_FS_DATA,
      PORT_HOST_FS_HANDLE,
      PORT_HOST_FS_LENGTH,
      PORT_HOST_FS_ARGUMENT,
    ]).toEqual([0x40, 0x41, 0x42, 0x43, 0x44, 0x46]);
  });

  it('コマンドの番号と、版と、STATUS の値（正本 2.1・4.1・4.3）', () => {
    expect(HOST_FS_COMMAND).toEqual({
      RESET: 0x01,
      GET_VERSION: 0x02,
      OPEN: 0x03,
      CLOSE: 0x04,
      READ: 0x05,
      WRITE: 0x06,
      SEEK: 0x07,
      STAT: 0x08,
      UNLINK: 0x09,
      RENAME: 0x0A,
      MKDIR: 0x0B,
      RMDIR: 0x0C,
      OPENDIR: 0x0D,
      READDIR: 0x0E,
      CLOSEDIR: 0x0F,
    });
    expect(HOST_FS_PROTOCOL_VERSION).toBe(1);
    expect(HOST_FS_STATUS).toEqual({ OK: 0x00, ERROR: 0x01 });
  });

  it('作った直後: レジスタは 0、バッファは空、記録は 0。サービスは、まだ呼ばれていない', () => {
    const { device, service } = make();
    expect(stateOf(device)).toEqual({ ...INITIAL_STATE, counters: NO_COUNTS, handles: [] });
    expect(service.calls).toEqual([]);
  });

  it('先頭のポートを変えられる。0x00–0xFF に収まらなければ、例外', () => {
    const service = createFakeService();
    const device = new HostFsDevice(service, { basePort: 0x80 });
    expect(device.ports[0]).toBe(0x80);
    expect(device.ports[15]).toBe(0x8F);
    device.write(0x83, 0x07);
    expect(device.read(0x83)).toBe(0x07);
    // 元のポートは、このデバイスのものではない。
    device.write(0x43, 0x09);
    expect(device.read(0x43)).toBe(0xFF);
    expect(device.read(0x83)).toBe(0x07);
    expect(() => new HostFsDevice(service, { basePort: 0xF1 })).toThrow(RangeError);
    expect(() => new HostFsDevice(service, { basePort: -1 })).toThrow(RangeError);
    expect(() => new HostFsDevice(service, { basePort: 0xF0 })).not.toThrow();
  });

  it.each([
    'reset',
    'open',
    'close',
    'read',
    'write',
    'seek',
    'stat',
    'unlink',
    'mkdir',
    'openDirectory',
    'readDirectory',
    'closeDirectory',
    'handles',
  ] as const)('サービスに %s が無ければ、作るときに TypeError', (name) => {
    const service = createFakeService();
    const broken = { ...service, [name]: undefined } as unknown as HostFsService;
    expect(() => new HostFsDevice(broken)).toThrow(TypeError);
    expect(() => new HostFsDevice(broken)).toThrow(`HostFS service must have a function: ${name}`);
  });

  it.each([null, undefined, 1, 'service'])('サービスが、オブジェクトでなければ（%s）、TypeError', (value) => {
    expect(() => new HostFsDevice(value as unknown as HostFsService)).toThrow(TypeError);
    // 操作の名前ではなく、「オブジェクトでない」と伝える（配線の誤りを、読んで分かるように）。
    expect(() => new HostFsDevice(value as unknown as HostFsService)).toThrow(/^HostFS service must be an object: /);
  });
});

describe('HostFsDevice: ポートの読み書き（正本 2 章）', () => {
  it('HANDLE・LENGTH・ARGUMENT の 1 バイトの書き込みは、そのバイトだけを変える（隣のバイトを壊さない。0x00・0xFF も）', () => {
    // S4a-20 の 6。書く前のバイトを、すべて違う値にしておき、1 バイト書くたびに、全部のバイトを比べる。
    const { device } = make();
    const ports = [0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49];
    const bytes = (): number[] => ports.map((port) => device.read(port));
    const bases = [ports.map((_port, at) => 0x11 * (at + 1)), ports.map(() => 0x00), ports.map(() => 0xFF)];
    for (const base of bases) {
      for (const [at, port] of ports.entries()) {
        for (const value of [0x00, 0xFF, 0x5A]) {
          ports.forEach((each, index) => device.write(each, base[index] ?? 0));
          expect(bytes()).toEqual(base);
          device.write(port, value);
          const label = `base ${base.join(',')} port 0x${port.toString(16)} value ${value}`;
          expect(bytes(), label).toEqual(base.map((each, index) => (index === at ? value : each)));
        }
      }
    }
  });

  it('HANDLE・LENGTH・ARGUMENT は、書いたバイトだけが変わる（リトルエンディアン。どの順でもよい）', () => {
    const { device } = make();
    device.write(0x43, 0xAB);
    device.write(0x45, 0x12);
    device.write(0x44, 0x34);
    device.write(0x49, 0x89);
    device.write(0x47, 0xCD);
    device.write(0x46, 0xEF);
    device.write(0x48, 0xAB);
    expect(registers(device)).toEqual({ status: 0, error: 0, handle: 0xAB, length: 0x1234, argument: 0x89ABCDEF });
    expect(stateOf(device).argument).toBe(0x89ABCDEF);
    // 1 バイトだけを書き換える。
    device.write(0x44, 0xFF);
    device.write(0x48, 0x00);
    expect(registers(device)).toEqual({ status: 0, error: 0, handle: 0xAB, length: 0x12FF, argument: 0x8900CDEF });
    expect([0x46, 0x47, 0x48, 0x49].map((port) => device.read(port))).toEqual([0xEF, 0xCD, 0x00, 0x89]);
    expect([0x44, 0x45].map((port) => device.read(port))).toEqual([0xFF, 0x12]);
  });

  it('値は、下位 8 ビットだけを使う', () => {
    const { device } = make();
    device.write(0x43, 0x1FF);
    device.write(0x44, 0x234);
    device.write(0x49, 0x3FF);
    expect(registers(device)).toMatchObject({ handle: 0xFF, length: 0x0034, argument: 0xFF000000 });
  });

  it('ERROR と、予約のポート（0x4A〜0x4F）への書き込みは、無視する。予約のポートを読むと 0x00', () => {
    const { device } = make();
    const before = stateOf(device);
    for (const port of [0x41, 0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F]) {
      device.write(port, 0x5A);
    }
    expect(stateOf(device)).toEqual(before);
    expect([0x4A, 0x4B, 0x4C, 0x4D, 0x4E, 0x4F].map((port) => device.read(port))).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('このデバイスのものでないポートは、読むと 0xFF、書いても何も変わらない', () => {
    const { device, service } = make();
    const before = stateOf(device);
    for (const port of [0x00, 0x3F, 0x50, 0xFF]) {
      expect(device.read(port)).toBe(0xFF);
      device.write(port, 0x01);
    }
    expect(stateOf(device)).toEqual(before);
    expect(service.calls).toEqual([]);
  });

  it('ポートの番号は、下位 8 ビットで決まる（番地の上位は、関わらない。0x1242 は DATA）', () => {
    const { device } = make();
    device.write(0x1242, 0x61);
    device.write(0xFF42, 0x62);
    device.write(0x0043, 0x05);
    device.write(0x1243, 0x06);
    expect(stateOf(device)).toMatchObject({ inputCount: 2, handle: 0x06 });
    expect(device.read(0x1243)).toBe(0x06);
    expect(device.read(0xAB4A)).toBe(0x00);
  });

  it('I/O のバスにつなぐと、16 個のポートに届く', () => {
    const { device } = make();
    const io = new PortIOBus();
    io.attach(device.ports, device);
    io.write(0x43, 0x0C);
    expect(io.read(0x43)).toBe(0x0C);
    expect(io.read(0x1243)).toBe(0x0C);
    expect(io.read(0x4F)).toBe(0x00);
    expect(io.read(0x50)).toBe(0xFF);
    expect(io.read(0x3F)).toBe(0xFF);
  });

  it('状態を変えない読み出し（STATUS・ERROR・HANDLE・LENGTH・ARGUMENT・予約）は、何度読んでも、何も変えない', () => {
    const { device, service } = make();
    setLength(device, 4);
    device.write(0x43, 3);
    command(device, CMD.READ);
    const before = stateOf(device);
    for (let round = 0; round < 3; round++) {
      for (const port of [0x40, 0x41, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4A, 0x4F]) {
        device.read(port);
      }
    }
    expect(stateOf(device)).toEqual(before);
    expect(service.names()).toEqual(['read']);
  });
});

describe('HostFsDevice: データの受け渡し（正本 3.1・3.2）', () => {
  it('DATA に書いたバイトは、入力のバッファに、順に入り、コマンドへ、写しで渡る', () => {
    const { device, service } = make();
    const path = utf8('/a.txt');
    const reg = pathCommand(device, CMD.STAT, path);
    expect(reg.status).toBe(0);
    expect(service.calls).toHaveLength(1);
    const given = bytesArgument(service, 0, 0);
    expect(given).toBeInstanceOf(Uint8Array);
    expect([...given]).toEqual([...path]);
    // 渡ったものを書き換えても、デバイスの次のコマンドには、影響しない。
    given.fill(0xFF);
    pathCommand(device, CMD.STAT, path);
    expect([...bytesArgument(service, 1, 0)]).toEqual([...path]);
    expect(service.calls[1]?.args[0]).not.toBe(given);
    // 前に渡ったものは、後の入力でも変わらない（デバイスのバッファを、じかに見せていない）。
    expect([...given]).toEqual(Array.from(path, () => 0xFF));
    sendData(device, [1, 2, 3]);
    expect([...bytesArgument(service, 1, 0)]).toEqual([...path]);
  });

  it('256 バイトまで入る。257 バイト目からは捨てて、あふれの印を付ける', () => {
    const { device } = make();
    sendData(device, new Uint8Array(255).fill(1));
    expect(stateOf(device)).toMatchObject({ inputCount: 255, inputOverflow: false, transferInProgress: true });
    device.write(0x42, 2);
    expect(stateOf(device)).toMatchObject({ inputCount: 256, inputOverflow: false });
    device.write(0x42, 3);
    expect(stateOf(device)).toMatchObject({ inputCount: 256, inputOverflow: true });
    device.write(0x42, 4);
    expect(stateOf(device)).toMatchObject({ inputCount: 256, inputOverflow: true });
  });

  it('出力のバッファは、DATA から順に読め、位置が進む。終わりを越えると 0x00 で、読み過ぎの数が増える', () => {
    const { device, service } = make();
    service.answers.read = { ok: true, value: Uint8Array.of(0x11, 0x22, 0x33) };
    setLength(device, 8);
    const reg = command(device, CMD.READ);
    expect(reg).toMatchObject({ status: 0, error: 0, length: 3 });
    expect(stateOf(device)).toMatchObject({ outputLength: 3, outputPosition: 0, transferInProgress: true });
    expect(device.read(0x42)).toBe(0x11);
    expect(stateOf(device)).toMatchObject({ outputPosition: 1, transferInProgress: true });
    expect(device.read(0x42)).toBe(0x22);
    expect(device.read(0x42)).toBe(0x33);
    expect(stateOf(device)).toMatchObject({ outputPosition: 3, transferInProgress: false });
    expect(stateOf(device).counters.overreads).toBe(0);
    // 読み過ぎ: ほかの状態は、変えない。
    const before = stateOf(device);
    expect(device.read(0x42)).toBe(0x00);
    expect(device.read(0x42)).toBe(0x00);
    expect(stateOf(device)).toEqual({ ...before, counters: { ...before.counters, overreads: 2 } });
    // 読み過ぎは、次のコマンドを止めない。
    expect(command(device, CMD.GET_VERSION)).toMatchObject({ status: 0, error: 0 });
  });

  it('出力が空のときの DATA の読み出しも、読み過ぎ', () => {
    const { device } = make();
    expect(device.read(0x42)).toBe(0x00);
    expect(stateOf(device).counters.overreads).toBe(1);
  });

  it('出力のバッファは、次のコマンドで、そのコマンドの結果（無ければ空）になる', () => {
    const { device } = make();
    setLength(device, 4);
    command(device, CMD.READ);
    expect(device.read(0x42)).toBe(0xA5);
    // 結果のバイトを返さないコマンドの後は、空（残りの 3 バイトは、読めない）。
    const reg = command(device, CMD.GET_VERSION);
    expect(reg.status).toBe(0);
    expect(stateOf(device)).toMatchObject({ outputLength: 0, outputPosition: 0, transferInProgress: false });
    expect(device.read(0x42)).toBe(0x00);
    // 失敗したコマンドの後も、空。
    setLength(device, 4);
    command(device, CMD.READ);
    command(device, 0x00);
    expect(stateOf(device)).toMatchObject({ outputLength: 0, outputPosition: 0 });
  });

  it('256 バイトの読み書き', () => {
    const { device, service } = make();
    const bytes = Uint8Array.from({ length: 256 }, (_, at) => at);
    service.answers.read = { ok: true, value: bytes };
    setLength(device, 256);
    expect(command(device, CMD.READ)).toMatchObject({ status: 0, length: 256 });
    expect([...takeData(device, 256)]).toEqual([...bytes]);
    expect(stateOf(device).counters.overreads).toBe(0);
    setLength(device, 256);
    sendData(device, bytes);
    expect(command(device, CMD.WRITE)).toMatchObject({ status: 0, length: 256 });
    expect([...bytesArgument(service, 1, 1)]).toEqual([...bytes]);
  });
});

describe('HostFsDevice: 検査の順（正本 4.0 の 0〜4）', () => {
  it('2: 未定義の番号（0x00・0x10・0xFF）は BAD_COMMAND。サービスは呼ばない', () => {
    for (const number of [0x00, 0x10, 0x7F, 0x80, 0xFF]) {
      const { device, service } = make();
      device.write(0x43, 0x07);
      setArgument(device, 0x12345678);
      setLength(device, 9);
      const reg = command(device, number);
      expect(reg, `0x${number.toString(16)}`).toEqual({
        status: 1,
        error: E.BAD_COMMAND,
        handle: 0x07,
        length: 0,
        argument: 0x12345678,
      });
      expect(service.calls).toEqual([]);
      expect(stateOf(device).counters).toEqual({ ...NO_COUNTS, commands: 1, protocolViolations: 1 });
    }
  });

  it('3: RENAME・RMDIR は ENOSYS（入力が残っていても）。入力は消える。手順の違反には、数えない', () => {
    for (const number of [CMD.RENAME, CMD.RMDIR]) {
      const { device, service } = make();
      sendData(device, utf8('/a'));
      const reg = command(device, number);
      expect(reg).toMatchObject({ status: 1, error: E.ENOSYS, length: 0 });
      expect(stateOf(device)).toMatchObject({ inputCount: 0, inputOverflow: false });
      expect(service.calls).toEqual([]);
      expect(stateOf(device).counters).toEqual({ ...NO_COUNTS, commands: 1 });
    }
  });

  it('1: あふれの印があると、どの番号でも PROTOCOL（RENAME・RMDIR・未定義の番号でも）。その次は、普通に動く', () => {
    for (const number of [CMD.GET_VERSION, CMD.OPEN, CMD.WRITE, CMD.RENAME, CMD.RMDIR, 0x00, 0x10, 0xFF]) {
      const { device, service } = make();
      sendData(device, new Uint8Array(257));
      setLength(device, 256);
      const reg = command(device, number);
      expect(reg, `0x${number.toString(16)}`).toMatchObject({ status: 1, error: E.PROTOCOL, length: 0 });
      expect(service.calls).toEqual([]);
      // 入力とあふれの印は、消えている。
      expect(stateOf(device)).toMatchObject({ inputCount: 0, inputOverflow: false, transferInProgress: false });
      expect(command(device, CMD.GET_VERSION)).toMatchObject({ status: 0, error: 0, argument: 1 });
    }
  });

  it('0: RESET は、あふれの印があっても、入力が残っていても、成功する', () => {
    const { device, service } = make();
    sendData(device, new Uint8Array(300));
    device.write(0x43, 5);
    setArgument(device, 0xFFFFFFFF);
    setLength(device, 0xFFFF);
    const reg = command(device, CMD.RESET);
    expect(reg).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
    expect(service.names()).toEqual(['reset']);
    expect(stateOf(device)).toMatchObject(INITIAL_STATE);
  });

  describe('4: 入力のバッファの数と LENGTH', () => {
    const PATH_COMMANDS = [
      ['OPEN', CMD.OPEN],
      ['STAT', CMD.STAT],
      ['UNLINK', CMD.UNLINK],
      ['MKDIR', CMD.MKDIR],
      ['OPENDIR', CMD.OPENDIR],
    ] as const;
    const NO_INPUT_COMMANDS = [
      ['GET_VERSION', CMD.GET_VERSION],
      ['CLOSE', CMD.CLOSE],
      ['SEEK', CMD.SEEK],
      ['READDIR', CMD.READDIR],
      ['CLOSEDIR', CMD.CLOSEDIR],
    ] as const;

    function attempt(number: number, length: number, count: number): { reg: ReturnType<typeof registers>; calls: number } {
      const { device, service } = make();
      setLength(device, length);
      sendData(device, new Uint8Array(count).fill(0x61));
      const reg = command(device, number);
      return { reg, calls: service.calls.length };
    }

    it.each(PATH_COMMANDS)('%s: LENGTH が、入力の数と同じなら、サービスへ渡る（0・1・127・128・256 バイト）', (_name, number) => {
      for (const length of [0, 1, 127, 128, 255, 256]) {
        const { reg, calls } = attempt(number, length, length);
        expect(reg.status, `${length}`).toBe(0);
        expect(calls).toBe(1);
      }
    });

    it.each(PATH_COMMANDS)('%s: 数の不一致と、256 を超える LENGTH は PROTOCOL', (_name, number) => {
      for (const [length, count] of [
        [1, 0],
        [0, 1],
        [5, 4],
        [4, 5],
        [256, 255],
        [255, 256],
        [257, 256],
        [512, 256],
        [0xFFFF, 256],
        [0x0100 + 3, 3],
      ] as const) {
        const { reg, calls } = attempt(number, length, count);
        expect(reg, `${length}/${count}`).toMatchObject({ status: 1, error: E.PROTOCOL, length: 0 });
        expect(calls).toBe(0);
      }
    });

    it('WRITE: LENGTH は 1〜256 で、入力の数と同じ', () => {
      for (const length of [1, 2, 255, 256]) {
        const { reg, calls } = attempt(CMD.WRITE, length, length);
        expect(reg).toMatchObject({ status: 0, length });
        expect(calls).toBe(1);
      }
      for (const [length, count] of [
        [0, 0],
        [0, 1],
        [1, 0],
        [2, 1],
        [1, 2],
        [257, 256],
        [256, 255],
        [0x0101, 1],
      ] as const) {
        const { reg, calls } = attempt(CMD.WRITE, length, count);
        expect(reg, `${length}/${count}`).toMatchObject({ status: 1, error: E.PROTOCOL, length: 0 });
        expect(calls).toBe(0);
      }
    });

    it('READ: LENGTH は 1〜256 で、入力が無い', () => {
      for (const length of [1, 255, 256]) {
        const { reg, calls } = attempt(CMD.READ, length, 0);
        expect(reg).toMatchObject({ status: 0, length });
        expect(calls).toBe(1);
      }
      for (const [length, count] of [
        [0, 0],
        [257, 0],
        [0xFFFF, 0],
        [1, 1],
        [4, 4],
        [256, 256],
      ] as const) {
        const { reg, calls } = attempt(CMD.READ, length, count);
        expect(reg, `${length}/${count}`).toMatchObject({ status: 1, error: E.PROTOCOL, length: 0 });
        expect(calls).toBe(0);
      }
    });

    it.each(NO_INPUT_COMMANDS)('%s: 入力が残っていたら PROTOCOL。無ければ、LENGTH の値によらず通る', (_name, number) => {
      for (const length of [0, 1, 300, 0xFFFF]) {
        expect(attempt(number, length, 0).reg.status, `${length}`).toBe(0);
      }
      for (const count of [1, 2, 256]) {
        const { reg, calls } = attempt(number, 0, count);
        expect(reg, `${count}`).toMatchObject({ status: 1, error: E.PROTOCOL, length: 0 });
        expect(calls).toBe(0);
      }
    });
  });

  it('複数の誤りに当たるときは、順の早いものを返す', () => {
    // あふれ ＋ 未定義の番号 → PROTOCOL（1 が 2 より先）。
    let { device } = make();
    sendData(device, new Uint8Array(257));
    expect(command(device, 0x10).error).toBe(E.PROTOCOL);
    // 未定義の番号 ＋ 入力が残っている → BAD_COMMAND（2 が 4 より先）。
    ({ device } = make());
    sendData(device, new Uint8Array(3));
    expect(command(device, 0x00).error).toBe(E.BAD_COMMAND);
    // RENAME ＋ 入力と LENGTH の不一致 → ENOSYS（3 が 4 より先）。
    ({ device } = make());
    sendData(device, new Uint8Array(3));
    setLength(device, 9);
    expect(command(device, CMD.RENAME).error).toBe(E.ENOSYS);
    // 手順の誤り ＋ サービスが返すはずの誤り → PROTOCOL（4 が 5〜7 より先。サービスは呼ばれない）。
    const made = make();
    made.service.answers.close = { ok: false, error: E.EBADF };
    sendData(made.device, new Uint8Array(1));
    expect(command(made.device, CMD.CLOSE).error).toBe(E.PROTOCOL);
    expect(made.service.calls).toEqual([]);
  });
});

describe('HostFsDevice: コマンドごとの、サービスへの渡し方と、結果の置き方（正本 2.2・4 章）', () => {
  /** レジスタに、目印の値を置く。 */
  function mark(device: HostFsDevice): void {
    setHandle(device, 0x0B);
    setArgument(device, 0xCAFEBABE);
    setLength(device, 0);
  }

  it('GET_VERSION: ARGUMENT = 1。サービスは呼ばない。HANDLE と LENGTH は変えない', () => {
    const { device, service } = make();
    mark(device);
    setLength(device, 0x0123);
    expect(command(device, CMD.GET_VERSION)).toEqual({ status: 0, error: 0, handle: 0x0B, length: 0x0123, argument: 1 });
    expect(service.calls).toEqual([]);
    expect(stateOf(device).counters).toEqual({ ...NO_COUNTS, commands: 1 });
  });

  it('OPEN: パスとモードを渡し、HANDLE と、ARGUMENT = 大きさを置く。LENGTH は変えない', () => {
    const { device, service } = make();
    service.answers.open = { ok: true, value: { handle: 15, size: 0x00100000 } };
    mark(device);
    setArgument(device, 0x1F);
    const reg = pathCommand(device, CMD.OPEN, '/dir/file');
    expect(reg).toEqual({ status: 0, error: 0, handle: 15, length: 9, argument: 0x00100000 });
    expect(service.names()).toEqual(['open']);
    expect([...bytesArgument(service, 0, 0)]).toEqual([...utf8('/dir/file')]);
    expect(service.calls[0]?.args[1]).toBe(0x1F);
    expect(stateOf(device)).toMatchObject({ inputCount: 0, outputLength: 0 });
  });

  it('OPEN: モードは、32 ビットの符号なしの値で渡る', () => {
    const { device, service } = make();
    setArgument(device, 0xFFFFFFFF);
    pathCommand(device, CMD.OPEN, '/a');
    expect(service.calls[0]?.args[1]).toBe(0xFFFFFFFF);
    setArgument(device, 0x80000000);
    pathCommand(device, CMD.OPEN, '/a');
    expect(service.calls[1]?.args[1]).toBe(0x80000000);
  });

  it('CLOSE・CLOSEDIR・READDIR・READ・WRITE・SEEK: HANDLE を、0〜255 のまま渡す', () => {
    const { device, service } = make();
    for (const handle of [0, 15, 16, 255]) {
      setHandle(device, handle);
      command(device, CMD.CLOSE);
      command(device, CMD.CLOSEDIR);
      command(device, CMD.READDIR);
      command(device, CMD.SEEK);
      setLength(device, 1);
      command(device, CMD.READ);
      setLength(device, 1);
      sendData(device, [0x61]);
      command(device, CMD.WRITE);
    }
    expect(service.calls.map((call) => call.args[0])).toEqual(
      [0, 15, 16, 255].flatMap((handle) => [handle, handle, handle, handle, handle, handle]),
    );
    expect(stateOf(device).counters.internalErrors).toBe(0);
  });

  it('CLOSE: 何も置かない（STATUS と ERROR だけ）', () => {
    const { device, service } = make();
    mark(device);
    setLength(device, 77);
    expect(command(device, CMD.CLOSE)).toEqual({ status: 0, error: 0, handle: 0x0B, length: 77, argument: 0xCAFEBABE });
    expect(service.calls).toEqual([{ name: 'close', args: [0x0B] }]);
  });

  it('CLOSEDIR: 何も置かない（STATUS と ERROR だけ）', () => {
    const { device, service } = make();
    mark(device);
    setLength(device, 77);
    expect(command(device, CMD.CLOSEDIR)).toEqual({ status: 0, error: 0, handle: 0x0B, length: 77, argument: 0xCAFEBABE });
    expect(service.calls).toEqual([{ name: 'closeDirectory', args: [0x0B] }]);
  });

  it('READ: 求める長さを渡し、LENGTH = 読んだ長さと、出力のバッファを置く（短い読み出しと、EOF の 0）', () => {
    const { device, service } = make();
    mark(device);
    service.answers.read = { ok: true, value: Uint8Array.of(1, 2, 3) };
    setLength(device, 200);
    expect(command(device, CMD.READ)).toEqual({ status: 0, error: 0, handle: 0x0B, length: 3, argument: 0xCAFEBABE });
    expect(service.calls[0]).toEqual({ name: 'read', args: [0x0B, 200] });
    expect([...takeData(device, 3)]).toEqual([1, 2, 3]);
    // EOF。
    service.answers.read = { ok: true, value: new Uint8Array(0) };
    setLength(device, 200);
    expect(command(device, CMD.READ)).toMatchObject({ status: 0, error: 0, length: 0 });
    expect(stateOf(device)).toMatchObject({ outputLength: 0, transferInProgress: false });
  });

  it('READ: 出力のバッファには、写しを置く（サービスが、返したものを後で書き換えても、変わらない）', () => {
    const { device, service } = make();
    const returned = Uint8Array.of(7, 8, 9);
    service.answers.read = { ok: true, value: returned };
    setLength(device, 3);
    command(device, CMD.READ);
    returned.fill(0);
    expect([...takeData(device, 3)]).toEqual([7, 8, 9]);
  });

  it('WRITE: データを渡し、LENGTH = 受け取った長さを置く（短い書き込み）', () => {
    const { device, service } = make();
    mark(device);
    service.answers.write = { ok: true, value: 2 };
    setLength(device, 5);
    sendData(device, [10, 11, 12, 13, 14]);
    expect(command(device, CMD.WRITE)).toEqual({ status: 0, error: 0, handle: 0x0B, length: 2, argument: 0xCAFEBABE });
    expect(service.calls[0]?.name).toBe('write');
    expect(service.calls[0]?.args[0]).toBe(0x0B);
    expect([...bytesArgument(service, 0, 1)]).toEqual([10, 11, 12, 13, 14]);
    expect(stateOf(device)).toMatchObject({ inputCount: 0, outputLength: 0, transferInProgress: false });
  });

  it('SEEK: 位置を渡し、ARGUMENT = 新しい位置を置く', () => {
    const { device, service } = make();
    mark(device);
    // 新しい位置は、求めた位置（正本 4.7）。
    setArgument(device, 0x000FEDCB);
    setLength(device, 3);
    expect(command(device, CMD.SEEK)).toEqual({ status: 0, error: 0, handle: 0x0B, length: 3, argument: 0x000FEDCB });
    expect(service.calls[0]).toEqual({ name: 'seek', args: [0x0B, 0x000FEDCB] });
    // 失敗は、ARGUMENT を変えない。
    service.answers.seek = { ok: false, error: E.EINVAL };
    setArgument(device, 0xCAFEBABE);
    expect(command(device, CMD.SEEK)).toEqual({ status: 1, error: E.EINVAL, handle: 0x0B, length: 0, argument: 0xCAFEBABE });
    expect(service.calls[1]).toEqual({ name: 'seek', args: [0x0B, 0xCAFEBABE] });
  });

  it('STAT: LENGTH = 5 と、種類・大きさ（リトルエンディアン）の 5 バイトを置く', () => {
    const { device, service } = make();
    mark(device);
    service.answers.stat = { ok: true, value: { kind: 1, size: 0x00012345 } };
    expect(pathCommand(device, CMD.STAT, '/f')).toEqual({ status: 0, error: 0, handle: 0x0B, length: 5, argument: 0xCAFEBABE });
    expect([...takeData(device, 5)]).toEqual([1, 0x45, 0x23, 0x01, 0x00]);
    service.answers.stat = { ok: true, value: { kind: 2, size: 0 } };
    pathCommand(device, CMD.STAT, '/');
    expect([...takeData(device, 5)]).toEqual([2, 0, 0, 0, 0]);
    // 1 ファイルの上限（1 MiB。正本 7 章）。
    service.answers.stat = { ok: true, value: { kind: 1, size: 0x00100000 } };
    pathCommand(device, CMD.STAT, '/f');
    expect([...takeData(device, 5)]).toEqual([1, 0x00, 0x00, 0x10, 0x00]);
  });

  it('UNLINK・MKDIR: パスを渡し、何も置かない', () => {
    const { device, service } = make();
    mark(device);
    expect(pathCommand(device, CMD.UNLINK, '/x')).toEqual({ status: 0, error: 0, handle: 0x0B, length: 2, argument: 0xCAFEBABE });
    expect(pathCommand(device, CMD.MKDIR, '/dir')).toEqual({ status: 0, error: 0, handle: 0x0B, length: 4, argument: 0xCAFEBABE });
    expect(service.names()).toEqual(['unlink', 'mkdir']);
    expect([...bytesArgument(service, 1, 0)]).toEqual([...utf8('/dir')]);
  });

  it('OPENDIR: HANDLE だけを置く', () => {
    const { device, service } = make();
    mark(device);
    service.answers.openDirectory = { ok: true, value: 9 };
    expect(pathCommand(device, CMD.OPENDIR, '/')).toEqual({ status: 0, error: 0, handle: 9, length: 1, argument: 0xCAFEBABE });
    expect(service.names()).toEqual(['openDirectory']);
  });

  it('READDIR: 1 件（種類・大きさ・名前）と、LENGTH = 5 + 名前の長さ。終わりは LENGTH = 0', () => {
    const { device, service } = make();
    mark(device);
    service.answers.readDirectory = { ok: true, value: { kind: 1, size: 0x0102, name: utf8('héllo.txt') } };
    const nameLength = utf8('héllo.txt').length;
    expect(command(device, CMD.READDIR)).toEqual({
      status: 0,
      error: 0,
      handle: 0x0B,
      length: 5 + nameLength,
      argument: 0xCAFEBABE,
    });
    const bytes = takeData(device, 5 + nameLength);
    expect([...bytes.subarray(0, 5)]).toEqual([1, 0x02, 0x01, 0, 0]);
    expect([...bytes.subarray(5)]).toEqual([...utf8('héllo.txt')]);
    // 名前の長さの両端（1 バイトと、63 バイト）。
    service.answers.readDirectory = { ok: true, value: { kind: 2, size: 0, name: utf8('d') } };
    expect(command(device, CMD.READDIR).length).toBe(6);
    service.answers.readDirectory = { ok: true, value: { kind: 1, size: 1, name: new Uint8Array(63).fill(0x61) } };
    expect(command(device, CMD.READDIR)).toMatchObject({ status: 0, length: 68 });
    // 終わり。
    setLength(device, 99);
    service.answers.readDirectory = { ok: true, value: undefined };
    expect(command(device, CMD.READDIR)).toEqual({ status: 0, error: 0, handle: 0x0B, length: 0, argument: 0xCAFEBABE });
    expect(stateOf(device)).toMatchObject({ outputLength: 0 });
  });

  it.each([E.ENOENT, E.EBADF, E.EBUSY, E.EEXIST, E.ENOTDIR, E.EISDIR, E.EINVAL, E.EMFILE, E.ENOSPC, E.ENAMETOOLONG])(
    'サービスが返したエラー（%i）: STATUS = 1、ERROR = コード、LENGTH = 0、出力は空。HANDLE と ARGUMENT は変えない',
    (error) => {
      const cases: readonly [keyof HostFsService, (device: HostFsDevice) => void][] = [
        ['open', (device) => pathCommand(device, CMD.OPEN, '/a')],
        ['close', (device) => command(device, CMD.CLOSE)],
        [
          'read',
          (device) => {
            setLength(device, 4);
            command(device, CMD.READ);
          },
        ],
        [
          'write',
          (device) => {
            setLength(device, 1);
            sendData(device, [1]);
            command(device, CMD.WRITE);
          },
        ],
        ['seek', (device) => command(device, CMD.SEEK)],
        ['stat', (device) => pathCommand(device, CMD.STAT, '/a')],
        ['unlink', (device) => pathCommand(device, CMD.UNLINK, '/a')],
        ['mkdir', (device) => pathCommand(device, CMD.MKDIR, '/a')],
        ['openDirectory', (device) => pathCommand(device, CMD.OPENDIR, '/a')],
        ['readDirectory', (device) => command(device, CMD.READDIR)],
        ['closeDirectory', (device) => command(device, CMD.CLOSEDIR)],
      ];
      for (const [name, run] of cases) {
        const { device, service } = make();
        // 先に、出力のバッファに残りを作っておく（失敗で、空になること）。
        setLength(device, 4);
        command(device, CMD.READ);
        mark(device);
        service.answers[name] = { ok: false, error };
        run(device);
        expect(registers(device), name).toEqual({ status: 1, error, handle: 0x0B, length: 0, argument: 0xCAFEBABE });
        expect(stateOf(device), name).toMatchObject({
          inputCount: 0,
          inputOverflow: false,
          outputLength: 0,
          outputPosition: 0,
          transferInProgress: false,
        });
        // サービスのエラーは、手順の違反にも、INTERNAL にも数えない。
        expect(stateOf(device).counters, name).toEqual({ ...NO_COUNTS, commands: 2 });
      }
    },
  );

  it('失敗の後に成功すると、STATUS と ERROR が 0 に戻る', () => {
    const { device, service } = make();
    service.answers.close = { ok: false, error: E.EBADF };
    expect(command(device, CMD.CLOSE)).toMatchObject({ status: 1, error: E.EBADF });
    service.answers.close = { ok: true, value: undefined };
    expect(command(device, CMD.CLOSE)).toMatchObject({ status: 0, error: 0 });
  });

  it('実行したコマンドは、成功も失敗も数える。手順の違反は、PROTOCOL と BAD_COMMAND だけ', () => {
    const { device, service } = make();
    command(device, CMD.GET_VERSION); // 成功
    command(device, 0x00); // BAD_COMMAND
    command(device, CMD.RENAME); // ENOSYS
    setLength(device, 0);
    command(device, CMD.READ); // PROTOCOL
    service.answers.close = { ok: false, error: E.EBADF };
    command(device, CMD.CLOSE); // EBADF
    command(device, CMD.RESET); // 成功
    expect(stateOf(device).counters).toEqual({ ...NO_COUNTS, commands: 6, protocolViolations: 2 });
  });
});

describe('HostFsDevice: INTERNAL（正本 HP-09）', () => {
  /** 目印を置いてからコマンドを送り、INTERNAL の結果になっていることを確かめる。 */
  function expectInternal(device: HostFsDevice, run: () => void, label: string): void {
    setHandle(device, 0x0C);
    setArgument(device, 0x11223344);
    const before = stateOf(device).counters;
    expect(run, label).not.toThrow();
    expect(registers(device), label).toEqual({ status: 1, error: E.INTERNAL, handle: 0x0C, length: 0, argument: 0x11223344 });
    expect(stateOf(device), label).toMatchObject({ inputCount: 0, inputOverflow: false, outputLength: 0, outputPosition: 0 });
    expect(stateOf(device).counters, label).toEqual({
      ...before,
      commands: before.commands + 1,
      internalErrors: before.internalErrors + 1,
    });
  }

  const RUNNERS: readonly [keyof HostFsService, (device: HostFsDevice) => void][] = [
    ['open', (device) => pathCommand(device, CMD.OPEN, '/a')],
    ['close', (device) => command(device, CMD.CLOSE)],
    [
      'read',
      (device) => {
        setLength(device, 4);
        command(device, CMD.READ);
      },
    ],
    [
      'write',
      (device) => {
        setLength(device, 2);
        sendData(device, [1, 2]);
        command(device, CMD.WRITE);
      },
    ],
    ['seek', (device) => command(device, CMD.SEEK)],
    ['stat', (device) => pathCommand(device, CMD.STAT, '/a')],
    ['unlink', (device) => pathCommand(device, CMD.UNLINK, '/a')],
    ['mkdir', (device) => pathCommand(device, CMD.MKDIR, '/a')],
    ['openDirectory', (device) => pathCommand(device, CMD.OPENDIR, '/a')],
    ['readDirectory', (device) => command(device, CMD.READDIR)],
    ['closeDirectory', (device) => command(device, CMD.CLOSEDIR)],
  ];

  it.each(RUNNERS)('%s が例外を投げたら、INTERNAL の結果にして、外へ出さない', (name, run) => {
    const { device, service } = make();
    service.answers[name] = () => {
      throw new Error('service failed');
    };
    expectInternal(device, () => run(device), name);
    // 次のコマンドは、普通に動く。
    expect(command(device, CMD.GET_VERSION)).toMatchObject({ status: 0, error: 0, argument: 1 });
  });

  it.each(RUNNERS)('%s の結果が、約束の形でなければ、INTERNAL', (name, run) => {
    const shapes: readonly unknown[] = [
      undefined,
      null,
      0,
      'ok',
      {},
      { ok: 1, value: undefined },
      { ok: 'true' },
      { ok: false },
      { ok: false, error: 0 },
      { ok: false, error: E.ENOSYS },
      { ok: false, error: E.PROTOCOL },
      { ok: false, error: E.BAD_COMMAND },
      { ok: false, error: E.INTERNAL },
      { ok: false, error: 5 },
      { ok: false, error: '2' },
      { ok: false, error: 2.5 },
      // `ok` が真偽の値でなければ、エラーのコードが正しくても、失敗の結果としては読まない。
      { error: E.ENOENT },
      { ok: 0, error: E.ENOENT },
      { ok: null, error: E.EBADF },
      { ok: '', error: E.EINVAL },
    ];
    for (const shape of shapes) {
      const { device, service } = make();
      service.answers[name] = shape;
      expectInternal(device, () => run(device), `${name}: ${JSON.stringify(shape)}`);
    }
  });

  it('結果を読むときの例外（getter）も、INTERNAL', () => {
    const { device, service } = make();
    service.answers.close = {
      get ok(): boolean {
        throw new Error('getter failed');
      },
    };
    expectInternal(device, () => command(device, CMD.CLOSE), 'getter');
  });

  it('OPEN: ハンドルが 0〜15 の整数でない、大きさが、0〜1 MiB（正本 7 章）の整数でない', () => {
    const values: readonly unknown[] = [
      undefined,
      null,
      3,
      {},
      { handle: 16, size: 0 },
      { handle: -1, size: 0 },
      { handle: 1.5, size: 0 },
      { handle: '1', size: 0 },
      { handle: 0 },
      { handle: 0, size: -1 },
      { handle: 0, size: 0x100000000 },
      { handle: 0, size: 0xFFFFFFFF },
      { handle: 0, size: 0x100001 },
      { handle: 0, size: 0.5 },
      { handle: 0, size: Number.NaN },
      { size: 0 },
    ];
    for (const value of values) {
      const { device, service } = make();
      service.answers.open = { ok: true, value };
      expectInternal(device, () => pathCommand(device, CMD.OPEN, '/a'), JSON.stringify(value));
    }
    // 端の値は、通る。
    const { device, service } = make();
    service.answers.open = { ok: true, value: { handle: 15, size: 0x100000 } };
    expect(pathCommand(device, CMD.OPEN, '/a')).toMatchObject({ status: 0, handle: 15, argument: 0x100000 });
  });

  it('READ: 本物の Uint8Array でない、求めた長さを超える', () => {
    const run = (device: HostFsDevice): void => {
      setLength(device, 4);
      command(device, CMD.READ);
    };
    const values: readonly unknown[] = [
      undefined,
      null,
      [1, 2],
      'ab',
      new Uint8Array(5),
      new Uint8Array(256),
      new Uint16Array(2),
      new Int8Array(2),
      new Uint8ClampedArray(2),
      new DataView(new ArrayBuffer(2)),
      new ArrayBuffer(2),
      new Proxy(new Uint8Array(2), {}),
      { length: 2, 0: 1, 1: 2 },
    ];
    for (const value of values) {
      const { device, service } = make();
      service.answers.read = { ok: true, value };
      expectInternal(device, () => run(device), Object.prototype.toString.call(value));
    }
    // 求めた長さちょうどは、通る。派生クラスのインスタンスも、通る（中身は、元の読み方で読む）。
    class Sub extends Uint8Array {
      override get length(): number {
        return 1000;
      }
    }
    const { device, service } = make();
    service.answers.read = { ok: true, value: Sub.of(5, 6, 7, 8) };
    setLength(device, 4);
    expect(command(device, CMD.READ)).toMatchObject({ status: 0, length: 4 });
    expect([...takeData(device, 4)]).toEqual([5, 6, 7, 8]);
  });

  it('READ・READDIR: 返されたバイト列の、差し替えた読み方（反復・slice・set など）は、使わない', () => {
    const touched: PropertyKey[] = [];
    const trapped = (values: readonly number[]): Uint8Array => {
      const bytes = Uint8Array.from(values);
      for (const key of [Symbol.iterator, 'slice', 'subarray', 'set', 'length', 'constructor', 'buffer'] as const) {
        Object.defineProperty(bytes, key, {
          get(): never {
            touched.push(key);
            throw new Error('replaced accessor was used');
          },
        });
      }
      return bytes;
    };
    const { device, service } = make();
    service.answers.read = { ok: true, value: trapped([5, 6, 7, 8]) };
    setLength(device, 4);
    expect(command(device, CMD.READ)).toMatchObject({ status: 0, error: 0, length: 4 });
    expect([...takeData(device, 4)]).toEqual([5, 6, 7, 8]);
    service.answers.readDirectory = { ok: true, value: { kind: 1, size: 2, name: trapped([0x61, 0x62]) } };
    expect(command(device, CMD.READDIR)).toMatchObject({ status: 0, error: 0, length: 7 });
    expect([...takeData(device, 7)]).toEqual([1, 2, 0, 0, 0, 0x61, 0x62]);
    expect(touched).toEqual([]);
    expect(stateOf(device).counters.internalErrors).toBe(0);
  });

  it('READ: 切り離された領域の上の配列は、INTERNAL', () => {
    const { device, service } = make();
    const bytes = new Uint8Array(2);
    structuredClone(bytes.buffer, { transfer: [bytes.buffer] });
    service.answers.read = { ok: true, value: bytes };
    expectInternal(
      device,
      () => {
        setLength(device, 4);
        command(device, CMD.READ);
      },
      'detached',
    );
  });

  it('WRITE: 受け取った長さが、1〜送った長さの整数でない', () => {
    for (const value of [0, 3, -1, 1.5, '1', undefined, null, Number.NaN, 257]) {
      const { device, service } = make();
      service.answers.write = { ok: true, value };
      expectInternal(
        device,
        () => {
          setLength(device, 2);
          sendData(device, [1, 2]);
          command(device, CMD.WRITE);
        },
        String(value),
      );
    }
    for (const value of [1, 2]) {
      const { device, service } = make();
      service.answers.write = { ok: true, value };
      setLength(device, 2);
      sendData(device, [1, 2]);
      expect(command(device, CMD.WRITE)).toMatchObject({ status: 0, length: value });
    }
  });

  it('WRITE: 受け取った長さは、渡す前に数えた「送った長さ」と比べる（渡した写しの length を差し替えられても）', () => {
    // S4a-17 の 1。サービスは、受け取った写しの `length` を差し替えてから、大きな数を返す。
    for (const claimed of [3, 256, 65536]) {
      const { device, service } = make();
      service.answers.write = (_handle: number, data: Uint8Array) => {
        Object.defineProperty(data, 'length', { value: claimed });
        return { ok: true, value: claimed };
      };
      expectInternal(
        device,
        () => {
          setLength(device, 2);
          sendData(device, [1, 2]);
          command(device, CMD.WRITE);
        },
        String(claimed),
      );
    }
    // 読むたびに違う値を返す length でも、同じ。
    {
      const { device, service } = make();
      service.answers.write = (_handle: number, data: Uint8Array) => {
        let reads = 0;
        Object.defineProperty(data, 'length', { get: () => (reads++ === 0 ? 2 : 0x10000) });
        return { ok: true, value: 0x10000 };
      };
      expectInternal(
        device,
        () => {
          setLength(device, 2);
          sendData(device, [1, 2]);
          command(device, CMD.WRITE);
        },
        'getter',
      );
    }
    // 渡した写しの領域を、サービスが切り離しても、判定は変わらない（送った長さまでは、通る）。
    const { device, service } = make();
    service.answers.write = (_handle: number, data: Uint8Array) => {
      structuredClone(data.buffer, { transfer: [data.buffer as ArrayBuffer] });
      return { ok: true, value: 2 };
    };
    setLength(device, 2);
    sendData(device, [1, 2]);
    expect(command(device, CMD.WRITE)).toMatchObject({ status: 0, error: 0, length: 2 });
    expect(stateOf(device)).toMatchObject({ length: 2, inputCount: 0 });
  });

  it('SEEK: 位置が、求めた位置でない、1 ファイルの上限（1 MiB）を越える', () => {
    // S4a-18 の 4。正本 4.7（別の位置へ動かす操作は、無い）・7 章。`expectInternal` は、ARGUMENT に
    // 0x11223344（上限を越える位置）を置く。
    for (const value of [-1, 0x100000000, 0.5, '287454020', undefined, null, 0, 9, 0x11223343, 0x11223344]) {
      const { device, service } = make();
      service.answers.seek = { ok: true, value };
      expectInternal(device, () => command(device, CMD.SEEK), String(value));
    }
    // 求めた位置は、上限以下。サービスが、別の位置を返した。
    for (const value of [0, 1, 3, 9, 0x100000, '2', 2.5, undefined, null, {}]) {
      const { device, service } = make();
      setArgument(device, 2);
      service.answers.seek = { ok: true, value };
      const before = stateOf(device).counters;
      expect(command(device, CMD.SEEK), String(value)).toMatchObject({ status: 1, error: E.INTERNAL, argument: 2 });
      expect(stateOf(device).counters.internalErrors, String(value)).toBe(before.internalErrors + 1);
    }
    // 求めた位置が、上限を 1 越える（サービスが、同じ値を返しても）。
    const over = make();
    setArgument(over.device, 0x100001);
    expect(command(over.device, CMD.SEEK)).toMatchObject({ status: 1, error: E.INTERNAL, argument: 0x100001 });
    expect(over.service.calls).toEqual([{ name: 'seek', args: [0, 0x100001] }]);
    // 端の値は、通る。
    for (const position of [0, 1, 0x100000]) {
      const { device, service } = make();
      setArgument(device, position);
      expect(command(device, CMD.SEEK), String(position)).toMatchObject({ status: 0, error: 0, argument: position });
      expect(service.calls).toEqual([{ name: 'seek', args: [0, position] }]);
    }
  });

  it('STAT: 種類が 1・2 でない、大きさが、0〜1 MiB（正本 7 章）の整数でない', () => {
    const values: readonly unknown[] = [
      undefined,
      null,
      5,
      {},
      { kind: 0, size: 0 },
      { kind: 3, size: 0 },
      { kind: '1', size: 0 },
      { kind: 1 },
      { kind: 1, size: -1 },
      { kind: 1, size: 0x100000000 },
      { kind: 1, size: 0xFFFFFFFF },
      { kind: 1, size: 0x100001 },
      { kind: 1, size: 0.5 },
      { size: 0 },
    ];
    for (const value of values) {
      const { device, service } = make();
      service.answers.stat = { ok: true, value };
      expectInternal(device, () => pathCommand(device, CMD.STAT, '/a'), JSON.stringify(value));
    }
  });

  it('STAT・READDIR: ディレクトリの大きさは 0（正本 4.8・4.11）。0 でなければ、INTERNAL', () => {
    // S4a-17 の 2。
    for (const size of [1, 5, 0x100000]) {
      const forStat = make();
      forStat.service.answers.stat = { ok: true, value: { kind: 2, size } };
      expectInternal(forStat.device, () => pathCommand(forStat.device, CMD.STAT, '/a'), `stat ${size}`);
      const forList = make();
      forList.service.answers.readDirectory = { ok: true, value: { kind: 2, size, name: utf8('d') } };
      expectInternal(forList.device, () => command(forList.device, CMD.READDIR), `readdir ${size}`);
    }
    // ディレクトリで 0、ファイルで 0 でない大きさは、通る。
    const { device, service } = make();
    service.answers.stat = { ok: true, value: { kind: 2, size: 0 } };
    expect(pathCommand(device, CMD.STAT, '/a')).toMatchObject({ status: 0, length: 5 });
    expect([...takeData(device, 5)]).toEqual([2, 0, 0, 0, 0]);
    service.answers.stat = { ok: true, value: { kind: 1, size: 0x100000 } };
    expect(pathCommand(device, CMD.STAT, '/a')).toMatchObject({ status: 0, length: 5 });
    expect([...takeData(device, 5)]).toEqual([1, 0x00, 0x00, 0x10, 0x00]);
    service.answers.readDirectory = { ok: true, value: { kind: 2, size: 0, name: utf8('d') } };
    expect(command(device, CMD.READDIR)).toMatchObject({ status: 0, length: 6 });
    expect([...takeData(device, 6)]).toEqual([2, 0, 0, 0, 0, 0x64]);
    service.answers.readDirectory = { ok: true, value: { kind: 1, size: 7, name: utf8('f') } };
    expect(command(device, CMD.READDIR)).toMatchObject({ status: 0, length: 6 });
    expect([...takeData(device, 6)]).toEqual([1, 7, 0, 0, 0, 0x66]);
  });

  it('READDIR: ファイルの大きさは、1 ファイルの上限（正本 7 章。1 MiB）まで', () => {
    // S4a-18 の 4。OPEN と STAT は、上のテスト。
    for (const size of [0x100001, 0x200000, 0xFFFFFFFF, 0x100000000, -1, 0.5]) {
      const { device, service } = make();
      service.answers.readDirectory = { ok: true, value: { kind: 1, size, name: utf8('f') } };
      expectInternal(device, () => command(device, CMD.READDIR), String(size));
    }
    const { device, service } = make();
    service.answers.readDirectory = { ok: true, value: { kind: 1, size: 0x100000, name: utf8('f') } };
    expect(command(device, CMD.READDIR)).toMatchObject({ status: 0, length: 6 });
    expect([...takeData(device, 6)]).toEqual([1, 0x00, 0x00, 0x10, 0x00, 0x66]);
  });

  it('OPENDIR: ハンドルが 0〜15 の整数でない', () => {
    for (const value of [16, -1, 0.5, '0', undefined, null, {}]) {
      const { device, service } = make();
      service.answers.openDirectory = { ok: true, value };
      expectInternal(device, () => pathCommand(device, CMD.OPENDIR, '/'), String(value));
    }
    const { device, service } = make();
    service.answers.openDirectory = { ok: true, value: 15 };
    expect(pathCommand(device, CMD.OPENDIR, '/')).toMatchObject({ status: 0, handle: 15 });
  });

  it('READDIR: 名前が 1〜63 バイトの Uint8Array でない、種類・大きさが正しくない', () => {
    const name = utf8('a');
    const values: readonly unknown[] = [
      null,
      7,
      {},
      { kind: 1, size: 0 },
      { kind: 1, size: 0, name: new Uint8Array(0) },
      { kind: 1, size: 0, name: new Uint8Array(64) },
      // 形の正しい名前でも、64 バイトは、長すぎる。
      { kind: 1, size: 0, name: new Uint8Array(64).fill(0x61) },
      { kind: 1, size: 0, name: 'a' },
      { kind: 1, size: 0, name: [0x61] },
      { kind: 1, size: 0, name: new Proxy(new Uint8Array(1), {}) },
      { kind: 0, size: 0, name },
      { kind: 3, size: 0, name },
      { kind: 1, size: -1, name },
      { kind: 1, size: 0x100000000, name },
      { size: 0, name },
      { kind: 1, name },
    ];
    for (const value of values) {
      const { device, service } = make();
      service.answers.readDirectory = { ok: true, value };
      expectInternal(device, () => command(device, CMD.READDIR), JSON.stringify(value));
    }
  });

  /** READDIR で、この名前を返させる。受け入れたか（STATUS = 0 で、名前が、そのまま出力に並ぶか）。 */
  function acceptsName(device: HostFsDevice, service: FakeService, name: readonly number[]): boolean {
    service.answers.readDirectory = { ok: true, value: { kind: 1, size: 0, name: Uint8Array.from(name) } };
    const reg = command(device, CMD.READDIR);
    if (reg.status !== 0) {
      expect(reg, JSON.stringify(name)).toMatchObject({ status: 1, error: E.INTERNAL, length: 0 });
      return false;
    }
    expect(reg.length, JSON.stringify(name)).toBe(5 + name.length);
    expect([...takeData(device, reg.length)].slice(5), JSON.stringify(name)).toEqual([...name]);
    return true;
  }

  it('READDIR: 名前が、正本 3.3 の名前の形でなければ、INTERNAL（/・制御文字・「.」「..」・正しくない UTF-8）', () => {
    // S4a-17 の 2。
    const invalid: readonly (readonly number[])[] = [
      [0x2E],
      [0x2E, 0x2E],
      [0x61, 0x2F, 0x62],
      [0x2F],
      [0x00],
      [0x61, 0x00],
      [0x1F],
      [0x61, 0x0A, 0x62],
      [0x7F],
      // 続きのバイトだけ・長すぎる形・途中で切れた形。
      [0x80],
      [0xBF],
      [0xC0, 0x80],
      [0xC1, 0xBF],
      [0xC2],
      [0x61, 0xC2],
      [0xC2, 0x41],
      [0xC2, 0xC2],
      [0xE0, 0x80, 0x80],
      [0xE0, 0x9F, 0xBF],
      [0xE2, 0x82],
      [0xE2, 0x82, 0x41],
      [0xE2, 0x41, 0x80],
      // サロゲート（U+D800〜U+DFFF）。
      [0xED, 0xA0, 0x80],
      [0xED, 0xBF, 0xBF],
      [0xF0, 0x80, 0x80, 0x80],
      [0xF0, 0x8F, 0xBF, 0xBF],
      [0xF0, 0x9F, 0x98],
      [0xF0, 0x9F, 0x98, 0x41],
      // U+10FFFF を超える。
      [0xF4, 0x90, 0x80, 0x80],
      [0xF5, 0x80, 0x80, 0x80],
      [0xF8, 0x88, 0x80, 0x80, 0x80],
      [0xFE],
      [0xFF],
    ];
    for (const name of invalid) {
      const { device, service } = make();
      service.answers.readDirectory = { ok: true, value: { kind: 1, size: 0, name: Uint8Array.from(name) } };
      expectInternal(device, () => command(device, CMD.READDIR), JSON.stringify(name));
    }
    const valid: readonly (readonly number[])[] = [
      [0x61],
      [0x2E, 0x2E, 0x2E],
      [0x2E, 0x61],
      [0x61, 0x2E],
      [0x2E, 0x2E, 0x61],
      [0x20],
      [0x7E],
      // 2・3・4 バイトの形の、端の符号位置。
      [0xC2, 0x80],
      [0xDF, 0xBF],
      [0xE0, 0xA0, 0x80],
      [0xED, 0x9F, 0xBF],
      [0xEE, 0x80, 0x80],
      [0xEF, 0xBF, 0xBF],
      [0xF0, 0x90, 0x80, 0x80],
      [0xF4, 0x8F, 0xBF, 0xBF],
      // 63 バイト（3 バイトの字が 21 個）。
      Array.from({ length: 21 }, () => [0xE3, 0x81, 0x82]).flat(),
    ];
    const { device, service } = make();
    for (const name of valid) {
      expect(acceptsName(device, service, name), JSON.stringify(name)).toBe(true);
    }
    expect(stateOf(device).counters.internalErrors).toBe(0);
  });

  it('READDIR: 名前の検査は、言語の UTF-8 の復号（誤りを許さないもの）と、同じ判定になる', () => {
    // 1・2 バイトの並びの全部と、3・4 バイトの並びの、端を含む組。
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    const expected = (name: readonly number[]): boolean => {
      if (name.some((byte) => byte <= 0x1F || byte === 0x7F || byte === 0x2F)) {
        return false;
      }
      if (name.every((byte) => byte === 0x2E) && name.length <= 2) {
        return false;
      }
      try {
        decoder.decode(Uint8Array.from(name));
        return true;
      } catch {
        return false;
      }
    };
    const { device, service } = make();
    let checked = 0;
    let accepted = 0;
    const check = (name: readonly number[]): void => {
      const result = acceptsName(device, service, name);
      if (result !== expected(name)) {
        // 違ったものだけ、名前つきで失敗にする（全部を expect に通すと、遅い）。
        expect({ name, result }).toEqual({ name, result: expected(name) });
      }
      checked++;
      accepted += result ? 1 : 0;
    };
    for (let first = 0; first < 256; first++) {
      check([first]);
      for (let second = 0; second < 256; second++) {
        check([first, second]);
      }
    }
    for (let first = 0xE0; first <= 0xEF; first++) {
      for (let second = 0; second < 256; second++) {
        for (const third of [0x7F, 0x80, 0xBF, 0xC0]) {
          check([first, second, third]);
        }
      }
    }
    for (let first = 0xF0; first <= 0xF7; first++) {
      for (let second = 0; second < 256; second++) {
        for (const [third, fourth] of [
          [0x80, 0x80],
          [0xBF, 0xBF],
          [0x80, 0x7F],
          [0xC0, 0x80],
        ] as const) {
          check([first, second, third, fourth]);
        }
      }
    }
    expect(checked).toBe(256 + 65536 + 16 * 256 * 4 + 8 * 256 * 4);
    // 判定が、片方に寄っていない（どちらの枝も通っている）。
    expect(accepted).toBeGreaterThan(8000);
    expect(accepted).toBeLessThan(checked / 2);
  });

  it('INTERNAL は、手順の違反には数えない', () => {
    const { device, service } = make();
    service.answers.close = () => {
      throw new Error('x');
    };
    command(device, CMD.CLOSE);
    expect(stateOf(device).counters).toEqual({ ...NO_COUNTS, commands: 1, internalErrors: 1 });
  });
});

describe('HostFsDevice: リセットの道（S4a-8 (e)。正本 4.2・8 章）', () => {
  /** 転送の途中（出力に残りがあり、入力にもバイトがある）で、レジスタに値がある状態にする。 */
  function dirty(device: HostFsDevice): void {
    setLength(device, 4);
    command(device, CMD.READ);
    device.read(0x42);
    setHandle(device, 7);
    setArgument(device, 0xDEADBEEF);
    setLength(device, 0x0102);
    sendData(device, [1, 2, 3]);
  }

  it('RESET のコマンド: サービスの reset() を呼び、レジスタとバッファを初期化する。コマンドに数える', () => {
    const { device, service } = make();
    dirty(device);
    const before = stateOf(device).counters;
    expect(command(device, CMD.RESET)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
    expect(service.names()).toEqual(['read', 'reset']);
    expect(stateOf(device)).toMatchObject(INITIAL_STATE);
    // 記録の数は、消えない。転送の途中だったので、捨てた転送が 1 増える。
    expect(stateOf(device).counters).toEqual({
      ...before,
      commands: before.commands + 1,
      discardedTransfers: before.discardedTransfers + 1,
    });
  });

  it('公開の reset(): 同じ初期化。コマンドには、数えない', () => {
    const { device, service } = make();
    dirty(device);
    const before = stateOf(device).counters;
    device.reset();
    expect(service.names()).toEqual(['read', 'reset']);
    expect(stateOf(device)).toMatchObject(INITIAL_STATE);
    expect(stateOf(device).counters).toEqual({ ...before, discardedTransfers: before.discardedTransfers + 1 });
  });

  it('内部の道の reset()（ボードの Reset）: 門を見ない。同じ初期化', () => {
    const service = createFakeService();
    const { gate, control } = BoardGate.create();
    const { part, internal } = HostFsDevice.gated(service, {}, gate, { beginOutsideCall: () => {}, endOutsideCall: () => {} });
    dirty(part);
    const before = stateOf(part).counters;
    control.set('reset-required');
    internal.reset();
    expect(service.names()).toEqual(['read', 'reset']);
    expect(stateOf(part)).toMatchObject(INITIAL_STATE);
    expect(stateOf(part).counters).toEqual({ ...before, discardedTransfers: before.discardedTransfers + 1 });
  });

  it('内部の道の afterReplace(): レジスタとバッファを初期化する。サービスは呼ばない。捨てた転送には、数えない', () => {
    const service = createFakeService();
    const { gate } = BoardGate.create();
    const { part, internal } = HostFsDevice.gated(service, {}, gate, { beginOutsideCall: () => {}, endOutsideCall: () => {} });
    dirty(part);
    const before = stateOf(part).counters;
    internal.afterReplace();
    expect(service.names()).toEqual(['read']);
    expect(stateOf(part)).toMatchObject(INITIAL_STATE);
    expect(stateOf(part).counters).toEqual(before);
  });

  it('失敗の結果（STATUS = 1・ERROR）も、どの道でも 0 に戻る。記録の数は、5 つとも消えない', () => {
    /** 読み過ぎ・手順の違反・INTERNAL・捨てた転送を 1 つずつ数え、失敗の結果を残す。 */
    const failed = (device: HostFsDevice, service: FakeService): void => {
      device.read(0x42);
      service.answers.close = () => {
        throw new Error('x');
      };
      command(device, CMD.CLOSE);
      service.answers.close = undefined;
      sendData(device, [1]);
      device.reset();
      setHandle(device, 9);
      expect(command(device, 0x00)).toMatchObject({ status: 1, error: E.BAD_COMMAND, handle: 9 });
    };
    const guard = { beginOutsideCall: (): void => {}, endOutsideCall: (): void => {} };
    for (const path of ['command', 'reset', 'internal.reset', 'internal.afterReplace'] as const) {
      const service = createFakeService();
      const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, guard);
      failed(part, service);
      const before = stateOf(part).counters;
      expect(before, path).toEqual({ commands: 2, protocolViolations: 1, internalErrors: 1, overreads: 1, discardedTransfers: 1 });
      if (path === 'command') {
        command(part, CMD.RESET);
      } else if (path === 'reset') {
        part.reset();
      } else if (path === 'internal.reset') {
        internal.reset();
      } else {
        internal.afterReplace();
      }
      expect(registers(part), path).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
      expect(stateOf(part), path).toMatchObject(INITIAL_STATE);
      expect(stateOf(part).counters, path).toEqual({ ...before, commands: before.commands + (path === 'command' ? 1 : 0) });
    }
  });

  it.each([
    ['入力にバイトがある', (device: HostFsDevice) => sendData(device, [1])],
    [
      '出力に、読まれていない残りがある',
      (device: HostFsDevice) => {
        setLength(device, 2);
        command(device, CMD.READ);
        device.read(0x42);
      },
    ],
    ['あふれている', (device: HostFsDevice) => sendData(device, new Uint8Array(257))],
  ])('転送の途中（%s）のリセットは、エラーにせず、捨てた転送を 1 増やす（HP-12）', (_label, prepare) => {
    for (const how of ['command', 'reset'] as const) {
      const { device } = make();
      prepare(device);
      expect(device.transferInProgress).toBe(true);
      if (how === 'command') {
        expect(command(device, CMD.RESET)).toMatchObject({ status: 0, error: 0 });
      } else {
        device.reset();
      }
      expect(device.transferInProgress).toBe(false);
      expect(stateOf(device).counters.discardedTransfers).toBe(1);
    }
  });

  it('転送の途中でないリセットは、捨てた転送を増やさない（出力を読み終えた後も）', () => {
    const { device } = make();
    command(device, CMD.RESET);
    device.reset();
    setLength(device, 2);
    command(device, CMD.READ);
    takeData(device, 2);
    // レジスタに値があるだけでは、転送の途中ではない。
    setHandle(device, 3);
    expect(device.transferInProgress).toBe(false);
    command(device, CMD.RESET);
    expect(stateOf(device).counters.discardedTransfers).toBe(0);
  });

  it('サービスの reset() が例外を投げても、レジスタとバッファは初期化する。RESET のコマンドは INTERNAL', () => {
    const { device, service } = make();
    service.answers.reset = () => {
      throw new Error('reset failed');
    };
    dirty(device);
    const before = stateOf(device).counters;
    expect(() => command(device, CMD.RESET)).not.toThrow();
    expect(registers(device)).toEqual({ status: 1, error: E.INTERNAL, handle: 0, length: 0, argument: 0 });
    expect(stateOf(device)).toMatchObject({ inputCount: 0, inputOverflow: false, outputLength: 0, outputPosition: 0 });
    expect(stateOf(device).counters).toEqual({
      ...before,
      commands: before.commands + 1,
      internalErrors: before.internalErrors + 1,
      discardedTransfers: before.discardedTransfers + 1,
    });
    // 次のコマンドは、動く。
    expect(command(device, CMD.GET_VERSION)).toMatchObject({ status: 0, error: 0 });
  });

  it('RESET のコマンドの途中に、外から初期化されたら（全体の置き換えの知らせ）、INTERNAL で終える（初期化したまま。数えるのは 1 回）', () => {
    // S4a-17 の 3。ほかのコマンドと、同じ扱い。知らせが、何回来ても、数えるのは 1 回（S4a-18 の 6）。
    for (const [notifications, throwing] of [
      [1, false],
      [1, true],
      [2, false],
      [2, true],
      [3, false],
      [3, true],
    ] as const) {
      const service = createFakeService();
      const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
        beginOutsideCall: () => {},
        endOutsideCall: () => {},
      });
      service.during = (name) => {
        if (name === 'reset') {
          for (let count = 0; count < notifications; count++) {
            internal.afterReplace();
          }
          if (throwing) {
            throw new Error('reset failed');
          }
        }
      };
      countSomething(part);
      dirty(part);
      const before = stateOf(part).counters;
      const label = `${notifications} ${String(throwing)}`;
      expect(() => command(part, CMD.RESET)).not.toThrow();
      // 初期化したまま、STATUS と ERROR だけが INTERNAL（例外を投げていても、いなくても。S4a-20 の 2）。
      expect(stateOf(part), label).toMatchObject(INTERNAL_AFTER_INIT);
      expect(stateOf(part).counters, label).toEqual({
        ...before,
        commands: before.commands + 1,
        internalErrors: before.internalErrors + 1,
        discardedTransfers: before.discardedTransfers + 1,
      });
      expect(internal.isCommandInProgress()).toBe(false);
      // 次の RESET（置き換えの知らせが無い）は、普通に動く。
      service.during = undefined;
      expect(command(part, CMD.RESET)).toMatchObject({ status: 0, error: 0 });
      expect(stateOf(part).counters.internalErrors).toBe(before.internalErrors + 1);
    }
  });

  it('ほかのコマンドの途中に、外から 2 回初期化されても、INTERNAL で終える（数えるのは 1 回）', () => {
    // S4a-18 の 6。
    const service = createFakeService();
    const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => {},
      endOutsideCall: () => {},
    });
    service.answers.open = { ok: true, value: { handle: 9, size: 77 } };
    service.during = (name) => {
      if (name === 'open') {
        internal.afterReplace();
        internal.afterReplace();
      }
    };
    countSomething(part);
    setHandle(part, 4);
    setArgument(part, 0x01020304);
    const before = stateOf(part).counters;
    expect(pathCommand(part, CMD.OPEN, '/a')).toEqual(INTERNAL_REGISTERS);
    expect(stateOf(part)).toMatchObject(INTERNAL_AFTER_INIT);
    expect(stateOf(part).counters).toEqual({
      ...before,
      commands: before.commands + 1,
      internalErrors: before.internalErrors + 1,
    });
    // 次のコマンドは、普通に動く（結果を置く）。
    service.during = undefined;
    expect(pathCommand(part, CMD.OPEN, '/a')).toMatchObject({ status: 0, handle: 9, argument: 77 });
  });

  it.each([
    ['READ', (service: FakeService, part: HostFsDevice): void => {
      service.answers.read = { ok: true, value: Uint8Array.of(1, 2, 3, 4) };
      setHandle(part, 2);
      setLength(part, 4);
      command(part, CMD.READ);
    }],
    ['STAT', (service: FakeService, part: HostFsDevice): void => {
      service.answers.stat = { ok: true, value: { kind: 1, size: 0x01020304 } };
      pathCommand(part, CMD.STAT, '/a');
    }],
    ['READDIR', (service: FakeService, part: HostFsDevice): void => {
      service.answers.readDirectory = { ok: true, value: { kind: 1, size: 5, name: utf8('abc') } };
      setHandle(part, 1);
      command(part, CMD.READDIR);
    }],
  ] as const)(
    '%s: サービスの操作の中で初期化され、成功の結果（出力）を返しても、出力も LENGTH も置かず、INTERNAL で終える',
    (_label, run) => {
      // S4a-21 の 2。取り出しの間の初期化では、操作を呼ばないので、返した結果を置いてしまう誤りを、見分けられない。
      const service = createFakeService();
      const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
        beginOutsideCall: () => {},
        endOutsideCall: () => {},
      });
      countSomething(part);
      service.during = () => {
        internal.afterReplace();
      };
      const before = stateOf(part).counters;
      run(service, part);
      service.during = undefined;
      expect(registers(part)).toEqual(INTERNAL_REGISTERS);
      expect(stateOf(part)).toMatchObject(INTERNAL_AFTER_INIT);
      expect(stateOf(part).counters).toEqual({
        ...before,
        commands: before.commands + 1,
        internalErrors: before.internalErrors + 1,
      });
      // 出力は無い（DATA の読み出しは、読み過ぎ）。
      expect(part.read(0x42)).toBe(0x00);
      expect(stateOf(part).counters.overreads).toBe(before.overreads + 1);
      expect(internal.isCommandInProgress()).toBe(false);
    },
  );

  it('RESET のコマンド自身の初期化と、前のコマンドの途中の初期化は、取り違えない', () => {
    // 置き換えの知らせが、RESET より前に済んでいれば、RESET は、INTERNAL に数えない。
    const service = createFakeService();
    const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => {},
      endOutsideCall: () => {},
    });
    internal.afterReplace();
    internal.afterReplace();
    expect(command(part, CMD.RESET)).toMatchObject({ status: 0, error: 0 });
    expect(command(part, CMD.CLOSE)).toMatchObject({ status: 0, error: 0 });
    expect(stateOf(part).counters).toEqual({ ...NO_COUNTS, commands: 2 });
  });

  it('公開の reset() と、内部の道の reset() の途中に、外から初期化されても、INTERNAL には数えない', () => {
    const service = createFakeService();
    const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => {},
      endOutsideCall: () => {},
    });
    service.during = (name) => {
      if (name === 'reset') {
        internal.afterReplace();
      }
    };
    dirty(part);
    part.reset();
    expect(stateOf(part)).toMatchObject(INITIAL_STATE);
    dirty(part);
    internal.reset();
    expect(stateOf(part)).toMatchObject(INITIAL_STATE);
    expect(stateOf(part).counters.internalErrors).toBe(0);
  });

  it('サービスの reset() が例外を投げたら、公開の reset() と、内部の道の reset() は、例外を伝える（初期化は済んでいる）', () => {
    const { device, service } = make();
    service.answers.reset = () => {
      throw new Error('reset failed');
    };
    dirty(device);
    expect(() => device.reset()).toThrow('reset failed');
    expect(stateOf(device)).toMatchObject(INITIAL_STATE);
    // 途中の印は、下りている（次の操作が通る）。
    service.answers.reset = undefined;
    expect(() => device.reset()).not.toThrow();
    expect(() => device.write(0x42, 1)).not.toThrow();

    const gated = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => {},
      endOutsideCall: () => {},
    });
    service.answers.reset = () => {
      throw new Error('reset failed again');
    };
    dirty(gated.part);
    expect(() => gated.internal.reset()).toThrow('reset failed again');
    expect(stateOf(gated.part)).toMatchObject(INITIAL_STATE);
    expect(gated.internal.isCommandInProgress()).toBe(false);
  });
});

describe('HostFsDevice: コマンドの途中の再入（S4a-8 (g)）', () => {
  const OPERATIONS: readonly [string, (device: HostFsDevice) => unknown, string][] = [
    ['write（COMMAND）', (device) => device.write(0x40, CMD.GET_VERSION), 'HostFsDevice.write'],
    ['write（DATA）', (device) => device.write(0x42, 1), 'HostFsDevice.write'],
    ['write（HANDLE）', (device) => device.write(0x43, 1), 'HostFsDevice.write'],
    ['write（予約）', (device) => device.write(0x4F, 1), 'HostFsDevice.write'],
    ['read（DATA）', (device) => device.read(0x42), 'HostFsDevice.read'],
    ['reset', (device) => device.reset(), 'HostFsDevice.reset'],
  ];

  it.each(OPERATIONS)('サービスの中から %s を呼ぶと、何も変えずに断る', (_label, operation, entry) => {
    const { device, service } = make();
    // 先に、出力のバッファに残りを作る（DATA の読み出しで、位置が進まないことを見る）。
    setLength(device, 4);
    command(device, CMD.READ);
    setHandle(device, 2);
    let during: unknown;
    let thrown: unknown;
    service.during = (name) => {
      if (name !== 'close') {
        return;
      }
      const before = stateOf(device);
      try {
        operation(device);
      } catch (error) {
        thrown = error;
      }
      during = [before, stateOf(device)];
    };
    expect(command(device, CMD.CLOSE)).toMatchObject({ status: 0, error: 0 });
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe(`${entry} is not allowed while a command is in progress`);
    const [before, after] = during as [HostFsDeviceState, HostFsDeviceState];
    expect(after).toEqual(before);
    // サービスは、もう 1 度は呼ばれていない。
    expect(service.names()).toEqual(['read', 'close']);
    expect(stateOf(device).counters).toMatchObject({ commands: 2, internalErrors: 0 });
  });

  it('サービスの reset() の中（RESET のコマンド・公開の reset()）からも、断る', () => {
    for (const how of ['command', 'reset'] as const) {
      const { device, service } = make();
      const thrown: string[] = [];
      service.during = (name) => {
        if (name !== 'reset') {
          return;
        }
        for (const [, operation] of OPERATIONS) {
          try {
            operation(device);
          } catch (error) {
            thrown.push((error as Error).message);
          }
        }
      };
      if (how === 'command') {
        command(device, CMD.RESET);
      } else {
        device.reset();
      }
      expect(thrown).toHaveLength(OPERATIONS.length);
      expect(thrown.every((message) => message.endsWith('is not allowed while a command is in progress'))).toBe(true);
      expect(service.names()).toEqual(['reset']);
      expect(stateOf(device)).toMatchObject(INITIAL_STATE);
    }
  });

  it('コマンドの途中の、状態を変えない読み出しと getState() は通り、コマンドの前の値を返す', () => {
    const { device, service } = make();
    setHandle(device, 4);
    setArgument(device, 0x01020304);
    let seen: unknown;
    service.answers.open = { ok: true, value: { handle: 9, size: 77 } };
    service.during = (name) => {
      if (name === 'open') {
        seen = { reg: registers(device), state: stateOf(device) };
      }
    };
    pathCommand(device, CMD.OPEN, '/a');
    expect(seen).toMatchObject({
      reg: { status: 0, error: 0, handle: 4, length: 2, argument: 0x01020304 },
      state: { inputCount: 2, handle: 4 },
    });
    expect(registers(device)).toMatchObject({ handle: 9, argument: 77 });
  });

  it('コマンドの途中の getState() の記録: 始めたコマンドと、RESET で捨てる転送は、もう数えてある', () => {
    // S4a-18 の 9。レジスタとバッファは、結果を置く前の値。記録の数は、サービスを呼ぶ前に増える分を、含む。
    const { device, service } = make();
    sendData(device, [1, 2, 3]);
    const seen: HostFsDeviceState[] = [];
    service.during = () => {
      seen.push(stateOf(device));
    };
    command(device, CMD.RESET);
    setLength(device, 4);
    command(device, CMD.READ);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatchObject({ inputCount: 3, transferInProgress: true });
    expect(seen[0]?.counters).toEqual({ ...NO_COUNTS, commands: 1, discardedTransfers: 1 });
    expect(seen[1]).toMatchObject({ length: 4, outputLength: 0, transferInProgress: false });
    expect(seen[1]?.counters).toEqual({ ...NO_COUNTS, commands: 2, discardedTransfers: 1 });
    expect(stateOf(device)).toMatchObject({ length: 4, outputLength: 4, transferInProgress: true });
    expect(stateOf(device).counters).toEqual({ ...NO_COUNTS, commands: 2, discardedTransfers: 1 });
  });

  it('途中の印は、コマンドの後に下りる（例外の後も）', () => {
    const { device, service } = make();
    service.answers.close = () => {
      throw new Error('x');
    };
    command(device, CMD.CLOSE);
    expect(() => device.write(0x42, 1)).not.toThrow();
    expect(() => device.read(0x42)).not.toThrow();
    expect(() => device.reset()).not.toThrow();
  });

  it('門に従うデバイスは、サービスを呼ぶ間だけ、外のコードの印を立てる（コマンドと、リセット）', () => {
    const service = createFakeService();
    const marks: string[] = [];
    const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => marks.push('begin'),
      endOutsideCall: () => marks.push('end'),
    });
    service.during = (name) => {
      marks.push(`${name}:${String(internal.isCommandInProgress())}`);
    };
    expect(internal.isCommandInProgress()).toBe(false);
    command(part, CMD.CLOSE);
    expect(marks).toEqual(['begin', 'close:true', 'end']);
    expect(internal.isCommandInProgress()).toBe(false);
    marks.length = 0;
    // サービスを呼ばないコマンドと、検査で止まるコマンドは、印を立てない。
    command(part, CMD.GET_VERSION);
    command(part, 0x00);
    command(part, CMD.RENAME);
    part.write(0x42, 1);
    part.read(0x42);
    command(part, CMD.CLOSE);
    expect(marks).toEqual([]);
    command(part, CMD.RESET);
    part.reset();
    internal.reset();
    expect(marks).toEqual(['begin', 'reset:true', 'end', 'begin', 'reset:true', 'end', 'begin', 'reset:true', 'end']);
    marks.length = 0;
    // 例外の後も、印を下ろす。
    service.answers.close = () => {
      throw new Error('x');
    };
    command(part, CMD.CLOSE);
    expect(marks).toEqual(['begin', 'close:true', 'end']);
    marks.length = 0;
    internal.afterReplace();
    expect(marks).toEqual([]);
  });

  it.each(OPERATIONS)('getState() が呼ぶ handles() の中から %s を呼ぶと、何も変えずに断る', (_label, operation, entry) => {
    // S4a-17 の 4。観測（getState）がサービスを呼ぶ間も、コマンドの途中と同じに扱う。
    const { device, service } = make();
    setLength(device, 4);
    command(device, CMD.READ);
    setHandle(device, 2);
    const calls = service.names();
    let thrown: unknown;
    let inside: HostFsDeviceState | undefined;
    let nested = false;
    service.duringHandles = () => {
      if (nested) {
        return;
      }
      nested = true;
      try {
        operation(device);
      } catch (error) {
        thrown = error;
      }
      // 中からの getState() は、通る（印は、外側が持っている）。
      inside = { ...device.getState() };
    };
    const outer = device.getState();
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe(`${entry} is not allowed while a command is in progress`);
    service.duringHandles = undefined;
    expect(inside).toEqual(outer);
    expect(device.getState()).toEqual(outer);
    expect(service.names()).toEqual(calls);
    // 観測の後は、通る。
    expect(() => operation(device)).not.toThrow();
  });

  it('門に従うデバイスは、getState() が handles() を呼ぶ間も、外のコードの印を立てる', () => {
    const service = createFakeService();
    const marks: string[] = [];
    const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => marks.push('begin'),
      endOutsideCall: () => marks.push('end'),
    });
    service.duringHandles = () => {
      marks.push(`handles:${String(internal.isCommandInProgress())}`);
    };
    part.getState();
    expect(marks).toEqual(['begin', 'handles:true', 'end']);
    expect(internal.isCommandInProgress()).toBe(false);
    marks.length = 0;
    // 状態を変えない、ほかの読み出しは、サービスを呼ばず、印も立てない。
    void part.transferInProgress;
    void part.ports;
    part.read(0x40);
    expect(marks).toEqual([]);
    // handles() が例外を投げたら、そのまま伝える。印は、下りる。デバイスは、変わらない。
    setHandle(part, 3);
    service.duringHandles = () => {
      marks.push('handles');
      throw new Error('handles failed');
    };
    expect(() => part.getState()).toThrow('handles failed');
    expect(marks).toEqual(['begin', 'handles', 'end']);
    expect(internal.isCommandInProgress()).toBe(false);
    service.duringHandles = undefined;
    expect(part.getState()).toMatchObject({ handle: 3, counters: NO_COUNTS });
    expect(() => part.write(0x42, 1)).not.toThrow();
  });

  it('コマンドの途中の getState() は、外側の印を、下ろさない', () => {
    const service = createFakeService();
    const marks: string[] = [];
    const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => marks.push('begin'),
      endOutsideCall: () => marks.push('end'),
    });
    let refused: unknown;
    service.during = (name) => {
      if (name !== 'close') {
        return;
      }
      part.getState();
      marks.push(`after-state:${String(internal.isCommandInProgress())}`);
      try {
        part.write(0x43, 1);
      } catch (error) {
        refused = error;
      }
    };
    command(part, CMD.CLOSE);
    expect(marks).toEqual(['begin', 'after-state:true', 'end']);
    expect(refused).toBeInstanceOf(Error);
    expect(service.handleCalls).toBe(1);
    // handles() が例外を投げても、外側の印は、コマンドの終わりまで残る。
    marks.length = 0;
    service.duringHandles = () => {
      throw new Error('handles failed');
    };
    service.during = (name) => {
      if (name === 'close') {
        expect(() => part.getState()).toThrow('handles failed');
        marks.push(`after-throw:${String(internal.isCommandInProgress())}`);
      }
    };
    expect(command(part, CMD.CLOSE)).toMatchObject({ status: 0, error: 0 });
    expect(marks).toEqual(['begin', 'after-throw:true', 'end']);
  });

  it('コマンドの途中に、デバイスが初期化されたら（約束に無い時点の、全体の置き換えの知らせ）、結果を置かず、INTERNAL で終える', () => {
    const service = createFakeService();
    const { part, internal } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => {},
      endOutsideCall: () => {},
    });
    setHandle(part, 6);
    setArgument(part, 0x55);
    service.answers.open = { ok: true, value: { handle: 3, size: 10 } };
    service.during = (name) => {
      if (name === 'open') {
        internal.afterReplace();
      }
    };
    expect(() => pathCommand(part, CMD.OPEN, '/a')).not.toThrow();
    // 初期化したまま（OPEN の結果は、置かれていない）。STATUS と ERROR だけが INTERNAL（S4a-20 の 2）。
    expect(stateOf(part)).toMatchObject(INTERNAL_AFTER_INIT);
    expect(stateOf(part).counters).toEqual({ ...NO_COUNTS, commands: 1, internalErrors: 1 });
    expect(internal.isCommandInProgress()).toBe(false);
    // 例外を投げたときも、同じ（INTERNAL は、1 回だけ数える）。
    service.during = (name) => {
      if (name === 'open') {
        internal.afterReplace();
        throw new Error('x');
      }
    };
    pathCommand(part, CMD.OPEN, '/a');
    expect(stateOf(part)).toMatchObject(INTERNAL_AFTER_INIT);
    expect(stateOf(part).counters).toEqual({ ...NO_COUNTS, commands: 2, internalErrors: 2 });
  });
});

describe('HostFsDevice: getState()', () => {
  it('写しを返す（書き換えても、デバイスは変わらない）。ハンドルの表は、サービスの handles()', () => {
    const { device, service } = make();
    service.handleTable = [{ handle: 0, kind: 'file', path: '/a', mode: 1, position: 3 }];
    setHandle(device, 5);
    const state = device.getState();
    expect(state.handles).toEqual(service.handleTable);
    expect(service.handleCalls).toBe(1);
    (state as { handle: number }).handle = 99;
    (state.counters as { commands: number }).commands = 99;
    expect(device.getState()).toMatchObject({ handle: 5, counters: { commands: 0 } });
    expect(device.getState()).not.toBe(state);
    // ほかの操作は、handles() を呼ばない。
    const calls = service.handleCalls;
    command(device, CMD.GET_VERSION);
    command(device, CMD.CLOSE);
    device.reset();
    void device.transferInProgress;
    expect(service.handleCalls).toBe(calls);
  });

  it('handles() の中から、置き換えの後の初期化が来ても、デバイスは変わらない（読み出しは、デバイスを変えない）', () => {
    // S4a-18 の 2。約束に無い時点の知らせ。入れ子の読み出しの中からも、入れ子が終わった後も、同じ。
    const service = createFakeService();
    const marks: string[] = [];
    const gated = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => marks.push('begin'),
      endOutsideCall: () => marks.push('end'),
    });
    setHandle(gated.part, 5);
    setArgument(gated.part, 0x01020304);
    sendData(gated.part, [1, 2, 3]);
    const expected = { handle: 5, argument: 0x01020304, inputCount: 3, transferInProgress: true };
    let nested: unknown;
    service.duringHandles = () => {
      service.duringHandles = () => {
        gated.internal.afterReplace();
      };
      gated.internal.afterReplace();
      nested = gated.part.getState();
      gated.internal.afterReplace();
    };
    expect(gated.part.getState()).toMatchObject(expected);
    expect(nested).toMatchObject(expected);
    service.duringHandles = undefined;
    expect(gated.part.getState()).toMatchObject(expected);
    expect(gated.part.getState().counters).toEqual(NO_COUNTS);
    // 印は、外側の読み出しだけが、上げ下げする（3 回の読み出し）。
    expect(marks).toEqual(['begin', 'end', 'begin', 'end', 'begin', 'end']);
    // 読み出しが終われば、初期化は、行われる。
    gated.internal.afterReplace();
    expect(gated.part.getState()).toMatchObject(INITIAL_STATE);
  });

  it('handles() が例外を投げた後も、置き換えの後の初期化は、行われる（読み出しの途中の印は、下りている）', () => {
    const service = createFakeService();
    const gated = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => {},
      endOutsideCall: () => {},
    });
    setHandle(gated.part, 5);
    service.duringHandles = () => {
      throw new Error('handles failed');
    };
    expect(() => gated.part.getState()).toThrow('handles failed');
    service.duringHandles = undefined;
    // 例外と、知らせの間に、もう 1 度 `getState()` を呼ばない（残った印を、次の読み出しが下ろしてしまい、印が残る
    // 誤りを、見逃す。S4a-19 の 5）。HANDLE の読み出しは、`handles()` を呼ばない。
    expect(gated.part.read(0x43)).toBe(5);
    expect(gated.internal.isCommandInProgress()).toBe(false);
    gated.internal.afterReplace();
    expect(gated.part.read(0x43)).toBe(0);
    expect(gated.part.getState()).toMatchObject(INITIAL_STATE);
  });

  it('コマンドの中から呼ばれた getState() の中の handles() からの初期化は、コマンドの途中の扱い（INTERNAL で終える）', () => {
    // 読み出しの途中の印は、自分で印を立てた読み出しだけが、持つ。
    const service = createFakeService();
    const gated = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
      beginOutsideCall: () => {},
      endOutsideCall: () => {},
    });
    setHandle(gated.part, 5);
    service.answers.open = { ok: true, value: { handle: 9, size: 77 } };
    let inside: unknown;
    service.during = (name) => {
      if (name === 'open') {
        service.duringHandles = () => {
          gated.internal.afterReplace();
        };
        inside = gated.part.getState();
        service.duringHandles = undefined;
      }
    };
    const before = gated.part.getState().counters;
    expect(pathCommand(gated.part, CMD.OPEN, '/a')).toEqual(INTERNAL_REGISTERS);
    // 中の読み出しが返したのは、サービスを呼ぶ前の値。
    expect(inside).toMatchObject({ handle: 5, inputCount: 2 });
    expect(gated.part.getState()).toMatchObject(INTERNAL_AFTER_INIT);
    expect(gated.part.getState().counters).toEqual({
      ...before,
      commands: before.commands + 1,
      internalErrors: before.internalErrors + 1,
    });
  });

  describe('受け手を Proxy で包んで呼ばれても、本物のインスタンスで動く（S4a-17 の 5・6）', () => {
    /** 読まれた名前を記録し、読まれるたびに `onGet` を呼ぶ Proxy。 */
    function watched(device: HostFsDevice, onGet: () => void): { proxy: HostFsDevice; keys: PropertyKey[] } {
      const keys: PropertyKey[] = [];
      const proxy = new Proxy(device, {
        get(target, key, receiver): unknown {
          keys.push(key);
          onGet();
          return Reflect.get(target, key, receiver);
        },
      });
      return { proxy, keys };
    }

    const KINDS: readonly [string, () => { device: HostFsDevice; service: FakeService }][] = [
      ['単体で作ったデバイス', make],
      [
        '門に従うデバイス',
        () => {
          const service = createFakeService();
          const { part } = HostFsDevice.gated(service, {}, BoardGate.create().gate, {
            beginOutsideCall: () => {},
            endOutsideCall: () => {},
          });
          return { device: part, service };
        },
      ],
    ];

    it.each(KINDS)('%s: 受け手を通して読むのは、入口の名前と、入口の中身への道だけ', (_label, create) => {
      const { device, service } = create();
      service.answers.open = { ok: true, value: { handle: 3, size: 10 } };
      const { proxy, keys } = watched(device, () => {});
      const take = (): PropertyKey[] => keys.splice(0);
      proxy.getState();
      expect(take()).toEqual(['getState', 'core']);
      void proxy.transferInProgress;
      expect(take()).toEqual(['transferInProgress', 'core']);
      proxy.read(0x42);
      expect(take()).toEqual(['read', 'core']);
      proxy.write(0x43, 1);
      expect(take()).toEqual(['write', 'core']);
      setLength(device, 2);
      sendData(device, utf8('/a'));
      proxy.write(0x40, CMD.OPEN);
      expect(take()).toEqual(['write', 'core']);
      expect(registers(device)).toMatchObject({ status: 0, handle: 3, argument: 10 });
      proxy.reset();
      expect(take()).toEqual(['reset', 'core']);
    });

    it.each(KINDS)('%s: getState() の途中に、受け手から書き換えられても、値は、1 つの時点のもの', (_label, create) => {
      const { device } = create();
      // 受け手が読まれるたびに、HANDLE と ARGUMENT を、同じ数に進める。
      let turn = 0;
      let busy = false;
      const { proxy } = watched(device, () => {
        if (busy) {
          return;
        }
        busy = true;
        turn++;
        device.write(0x43, turn);
        device.write(0x46, turn);
        sendData(device, [turn]);
        busy = false;
      });
      const state = proxy.getState();
      expect(state.handle).toBe(turn);
      expect(state.argument).toBe(turn);
      expect(state.inputCount).toBe(turn);
      expect(state.transferInProgress).toBe(true);
      expect(device.getState()).toEqual(state);
    });

    it.each(KINDS)('%s: コマンドの結果を置く途中に、受け手から割り込めない', (_label, create) => {
      const { device, service } = create();
      service.answers.open = { ok: true, value: { handle: 3, size: 10 } };
      setLength(device, 2);
      sendData(device, utf8('/a'));
      // 受け手が読まれるたびに、リセットを試みる（結果を置く途中なら、置いた一部が消える）。
      let resets = 0;
      let busy = false;
      const { proxy } = watched(device, () => {
        if (busy) {
          return;
        }
        busy = true;
        resets++;
        if (resets > 2) {
          device.reset();
        }
        busy = false;
      });
      proxy.write(0x40, CMD.OPEN);
      expect(resets).toBe(2);
      expect(device.getState()).toMatchObject({ status: 0, error: 0, handle: 3, argument: 10, length: 2, inputCount: 0 });
      expect(service.names()).toEqual(['open']);
    });
  });
});

describe('HostFsDevice: サービスの操作を取り出す読み出しも、外のコード（S4a-18 の 1）', () => {
  /** 操作を取り出す読み出し（`service[name]`）のたびに、`onGet` を呼ぶサービス。 */
  function watchedService(service: FakeService, onGet: (name: string) => void): HostFsService {
    return new Proxy(service, {
      get(target, key, receiver): unknown {
        if (typeof key === 'string') {
          onGet(key);
        }
        return Reflect.get(target, key, receiver);
      },
    });
  }

  const guard = { beginOutsideCall: (): void => {}, endOutsideCall: (): void => {} };

  /** サービスを呼ぶコマンド（操作の名前と、送り方と、サービスへ渡るはずの引数）。HANDLE は 5。 */
  const COMMANDS: readonly [keyof HostFsService, (device: HostFsDevice) => void, readonly unknown[]][] = [
    [
      'open',
      (device) => {
        setArgument(device, 3);
        pathCommand(device, CMD.OPEN, '/a');
      },
      [utf8('/a'), 3],
    ],
    ['close', (device) => command(device, CMD.CLOSE), [5]],
    [
      'read',
      (device) => {
        setLength(device, 4);
        command(device, CMD.READ);
      },
      [5, 4],
    ],
    [
      'write',
      (device) => {
        setLength(device, 2);
        sendData(device, [1, 2]);
        command(device, CMD.WRITE);
      },
      [5, Uint8Array.of(1, 2)],
    ],
    [
      'seek',
      (device) => {
        setArgument(device, 2);
        command(device, CMD.SEEK);
      },
      [5, 2],
    ],
    ['stat', (device) => pathCommand(device, CMD.STAT, '/a'), [utf8('/a')]],
    ['unlink', (device) => pathCommand(device, CMD.UNLINK, '/a'), [utf8('/a')]],
    ['mkdir', (device) => pathCommand(device, CMD.MKDIR, '/a'), [utf8('/a')]],
    ['openDirectory', (device) => pathCommand(device, CMD.OPENDIR, '/a'), [utf8('/a')]],
    ['readDirectory', (device) => command(device, CMD.READDIR), [5]],
    ['closeDirectory', (device) => command(device, CMD.CLOSEDIR), [5]],
  ];

  it.each(COMMANDS)(
    '%s: 取り出しの間に、デバイスが初期化されたら（1 回でも、2 回・3 回でも）、操作を呼ばない。INTERNAL で終える（数えるのは 1 回）',
    (name, run, args) => {
      // 初期化の回数は、関係ない（S4a-19 の 4。「ちょうど 1 回」だけを見つける形を、見逃さない）。
      for (const notifications of [1, 2, 3]) {
        const fake = createFakeService();
        let onGet: (key: string) => void = () => {};
        const { part, internal } = HostFsDevice.gated(
          watchedService(fake, (key) => onGet(key)),
          {},
          BoardGate.create().gate,
          guard,
        );
        setHandle(part, 5);
        const before = stateOf(part).counters;
        const reads: string[] = [];
        onGet = (key) => {
          reads.push(key);
          for (let count = 0; count < notifications; count++) {
            internal.afterReplace();
          }
        };
        const label = `${notifications}`;
        expect(() => run(part), label).not.toThrow();
        onGet = () => {};
        // 取り出しは 1 回。操作は、呼ばれていない（初期化の後の HANDLE = 0 や、空のデータを、渡さない）。
        expect(reads, label).toEqual([name]);
        expect(fake.calls, label).toEqual([]);
        expect(registers(part), label).toEqual(INTERNAL_REGISTERS);
        expect(stateOf(part), label).toMatchObject(INTERNAL_AFTER_INIT);
        expect(stateOf(part).counters, label).toEqual({
          ...before,
          commands: before.commands + 1,
          internalErrors: before.internalErrors + 1,
        });
        // 次のコマンドは、普通に動く（コマンドを受けた時点の値を、渡す）。
        setHandle(part, 5);
        run(part);
        expect(fake.calls, label).toEqual([{ name, args }]);
        expect(stateOf(part).counters.internalErrors, label).toBe(before.internalErrors + 1);
      }
    },
  );

  it.each([
    [1, 'none'],
    [2, 'none'],
    [1, 'operation'],
    [2, 'operation'],
    [1, 'getter'],
    [2, 'getter'],
  ] as const)(
    'RESET のコマンド: reset の取り出しの間に、%i 回初期化されても、reset() は呼ぶ（例外を投げるもの: %s）。INTERNAL で終える（数えるのは 1 回）',
    (notifications, throwing) => {
      // S4a-19 の 3。RESET は、ほかの操作と違い、引数が無く、ファイルの木を変えない（ハンドルを閉じるだけ）。
      // 取り出せたなら、できるだけハンドルを閉じる。コマンドの結果は、INTERNAL（S4a-20 の 2）。
      const fake = createFakeService();
      let onGet: (key: string) => void = () => {};
      const { part, internal } = HostFsDevice.gated(
        watchedService(fake, (key) => onGet(key)),
        {},
        BoardGate.create().gate,
        guard,
      );
      setHandle(part, 5);
      sendData(part, [1, 2]);
      const before = stateOf(part).counters;
      const reads: string[] = [];
      if (throwing === 'operation') {
        fake.during = () => {
          throw new Error('reset failed');
        };
      }
      onGet = (key) => {
        reads.push(key);
        for (let count = 0; count < notifications; count++) {
          internal.afterReplace();
        }
        if (throwing === 'getter') {
          throw new Error('getter failed');
        }
      };
      expect(() => command(part, CMD.RESET)).not.toThrow();
      onGet = () => {};
      fake.during = undefined;
      expect(reads).toEqual(['reset']);
      // 取り出しが例外を投げたときだけ、呼ばれていない（呼ぶものが無い）。
      expect(fake.names()).toEqual(throwing === 'getter' ? [] : ['reset']);
      // 初期化したまま、STATUS と ERROR だけが INTERNAL（S4a-20 の 2）。
      expect(registers(part)).toEqual(INTERNAL_REGISTERS);
      expect(stateOf(part)).toMatchObject(INTERNAL_AFTER_INIT);
      expect(stateOf(part).counters).toEqual({
        ...before,
        commands: before.commands + 1,
        internalErrors: before.internalErrors + 1,
        discardedTransfers: before.discardedTransfers + 1,
      });
      expect(internal.isCommandInProgress()).toBe(false);
    },
  );

  it.each(['command', 'public', 'internal'] as const)(
    'reset の取り出しの間も、コマンドの途中（%s。デバイスの状態を変える入口は断る。外のコードの印は、取り出しの前に上がり、後で下りる）',
    (path) => {
      // S4a-20 の 4。RESET は、`invoke` を通らない（別の道）ので、取り出しの間の印を、ここで確かめる。内部の道
      // （ボードの Reset が使う）も、同じ（ボードでは、門が先に断るので、デバイスの印は、ここでしか見えない。
      // S4a-21 の 4）。
      const fake = createFakeService();
      const marks: string[] = [];
      let armed = false;
      let inside: unknown[] = [];
      const gated = HostFsDevice.gated(
        watchedService(fake, (key) => {
          if (!armed || key !== 'reset') {
            return;
          }
          marks.push('get');
          inside = [gated.internal.isCommandInProgress()];
          for (const call of [() => gated.part.write(0x43, 9), () => gated.part.read(0x42), () => gated.part.reset()]) {
            try {
              call();
              inside.push('passed');
            } catch (error) {
              inside.push((error as Error).message);
            }
          }
        }),
        {},
        BoardGate.create().gate,
        { beginOutsideCall: () => marks.push('begin'), endOutsideCall: () => marks.push('end') },
      );
      setHandle(gated.part, 5);
      marks.length = 0;
      armed = true;
      if (path === 'command') {
        expect(command(gated.part, CMD.RESET)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
      } else if (path === 'public') {
        gated.part.reset();
      } else {
        gated.internal.reset();
      }
      armed = false;
      expect(marks).toEqual(['begin', 'get', 'end']);
      expect(inside).toEqual([
        true,
        'HostFsDevice.write is not allowed while a command is in progress',
        'HostFsDevice.read is not allowed while a command is in progress',
        'HostFsDevice.reset is not allowed while a command is in progress',
      ]);
      expect(fake.names()).toEqual(['reset']);
      expect(gated.internal.isCommandInProgress()).toBe(false);
      expect(registers(gated.part)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
    },
  );

  it.each(['command', 'public', 'internal'] as const)(
    'reset の取り出しが、初期化なしで例外を投げたら（%s）: コマンドは INTERNAL、公開の reset() と内部の道は、その例外を伝える。どれも、初期化してある',
    (path) => {
      // S4a-20 の 5。知らせの無い、取り出しの例外（知らせがあると、初期化で、INTERNAL を数えてしまい、見分けられない）。
      const fake = createFakeService();
      const failure = new Error('getter failed');
      let armed = false;
      const { part, internal } = HostFsDevice.gated(
        watchedService(fake, (key) => {
          if (armed && key === 'reset') {
            throw failure;
          }
        }),
        {},
        BoardGate.create().gate,
        guard,
      );
      setHandle(part, 5);
      sendData(part, [1, 2]);
      const before = stateOf(part).counters;
      armed = true;
      let thrown: unknown;
      try {
        if (path === 'command') {
          command(part, CMD.RESET);
        } else if (path === 'public') {
          part.reset();
        } else {
          internal.reset();
        }
      } catch (error) {
        thrown = error;
      }
      armed = false;
      expect(thrown).toBe(path === 'command' ? undefined : failure);
      expect(fake.names()).toEqual([]);
      expect(stateOf(part)).toMatchObject(path === 'command' ? INTERNAL_AFTER_INIT : INITIAL_STATE);
      expect(stateOf(part).counters).toEqual(
        path === 'command'
          ? {
              ...before,
              commands: before.commands + 1,
              internalErrors: before.internalErrors + 1,
              discardedTransfers: before.discardedTransfers + 1,
            }
          : { ...before, discardedTransfers: before.discardedTransfers + 1 },
      );
      expect(internal.isCommandInProgress()).toBe(false);
      // 次の RESET は、普通に動く。
      expect(command(part, CMD.RESET)).toEqual({ status: 0, error: 0, handle: 0, length: 0, argument: 0 });
      expect(fake.names()).toEqual(['reset']);
    },
  );

  it('公開の reset(): reset の取り出しの間に初期化されても、reset() は呼ぶ。INTERNAL には、数えない', () => {
    // S4a-19 の 3（数えないのは、S4a-17 の選んだ点の 4 のまま）。
    const fake = createFakeService();
    let onGet: (key: string) => void = () => {};
    const { part, internal } = HostFsDevice.gated(
      watchedService(fake, (key) => onGet(key)),
      {},
      BoardGate.create().gate,
      guard,
    );
    setHandle(part, 5);
    sendData(part, [1, 2]);
    const before = stateOf(part).counters;
    onGet = (key) => {
      if (key === 'reset') {
        internal.afterReplace();
        internal.afterReplace();
      }
    };
    expect(() => part.reset()).not.toThrow();
    onGet = () => {};
    expect(fake.names()).toEqual(['reset']);
    expect(stateOf(part)).toMatchObject(INITIAL_STATE);
    expect(stateOf(part).counters).toEqual({ ...before, discardedTransfers: before.discardedTransfers + 1 });
    expect(internal.isCommandInProgress()).toBe(false);
  });

  it('取り出しの間も、コマンドの途中（デバイスの状態を変える入口は、断る）。操作には、コマンドを受けた時点の値が渡る', () => {
    const fake = createFakeService();
    let onGet: (key: string) => void = () => {};
    const device = new HostFsDevice(watchedService(fake, (key) => onGet(key)));
    setHandle(device, 5);
    const thrown: string[] = [];
    onGet = (key) => {
      if (key === 'close') {
        for (const call of [() => device.write(0x43, 9), () => device.read(0x42), () => device.reset()]) {
          try {
            call();
          } catch (error) {
            thrown.push((error as Error).message);
          }
        }
      }
    };
    expect(command(device, CMD.CLOSE)).toMatchObject({ status: 0, error: 0, handle: 5 });
    expect(thrown).toEqual([
      'HostFsDevice.write is not allowed while a command is in progress',
      'HostFsDevice.read is not allowed while a command is in progress',
      'HostFsDevice.reset is not allowed while a command is in progress',
    ]);
    expect(fake.calls).toEqual([{ name: 'close', args: [5] }]);
  });

  it('操作は、サービスを受け手にして呼ぶ', () => {
    const fake = createFakeService();
    const receivers: unknown[] = [];
    const service: HostFsService = {
      ...fake,
      close(handle) {
        receivers.push(this);
        return fake.close(handle);
      },
    };
    const device = new HostFsDevice(service);
    setHandle(device, 7);
    expect(command(device, CMD.CLOSE)).toMatchObject({ status: 0, error: 0 });
    expect(receivers).toHaveLength(1);
    expect(receivers[0]).toBe(service);
    expect(fake.calls).toEqual([{ name: 'close', args: [7] }]);
  });

  it('つないだ後に、取り出したものが関数でなくなっていたら、INTERNAL', () => {
    const fake = createFakeService();
    let broken = false;
    const service = new Proxy(fake, {
      get(target, key, receiver): unknown {
        return broken && key === 'close' ? 5 : Reflect.get(target, key, receiver);
      },
    });
    const device = new HostFsDevice(service);
    broken = true;
    setHandle(device, 7);
    expect(command(device, CMD.CLOSE)).toEqual({ status: 1, error: E.INTERNAL, handle: 7, length: 0, argument: 0 });
    expect(fake.calls).toEqual([]);
    broken = false;
    expect(command(device, CMD.CLOSE)).toMatchObject({ status: 0, error: 0 });
    expect(stateOf(device).counters).toEqual({ ...NO_COUNTS, commands: 2, internalErrors: 1 });
  });
});
