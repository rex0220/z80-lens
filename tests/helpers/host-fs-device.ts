import {
  Board,
  HOST_FS_COMMAND,
  PORT_HOST_FS_ARGUMENT,
  PORT_HOST_FS_COMMAND,
  PORT_HOST_FS_DATA,
  PORT_HOST_FS_ERROR,
  PORT_HOST_FS_HANDLE,
  PORT_HOST_FS_LENGTH,
} from '../../src/core';
import type {
  BoardOptions,
  HostFsDevice,
  HostFsHandleState,
  HostFsProvider,
  HostFsService,
} from '../../src/core';
import { createHostFs } from '../../src/hostfs';
import type { HostFs } from '../../src/hostfs';
import { utf8 } from './host-fs';

// HostFS のデバイスのテストの共通の道具（docs/architecture.md S4a-8 (j)）。
//
// - 試験用のサービス（呼び出しを記録し、決めた答えを返す）
// - ポートの読み書きだけで、コマンドを送る関数（ゲストの BIOS と同じ手順）
// - lrexos モードのボードと、Z80 のプログラムの組み立て

export const CMD = HOST_FS_COMMAND;

/** ポートの読み書きができるもの（デバイスか、ボードの I/O のバス）。 */
export interface PortTarget {
  read(port: number): number;
  write(port: number, value: number): void;
}

/** レジスタの値（状態を変えない読み出しだけで読む）。 */
export interface Registers {
  readonly status: number;
  readonly error: number;
  readonly handle: number;
  readonly length: number;
  readonly argument: number;
}

export function registers(io: PortTarget): Registers {
  return {
    status: io.read(PORT_HOST_FS_COMMAND),
    error: io.read(PORT_HOST_FS_ERROR),
    handle: io.read(PORT_HOST_FS_HANDLE),
    length: io.read(PORT_HOST_FS_LENGTH) | (io.read(PORT_HOST_FS_LENGTH + 1) << 8),
    argument:
      (io.read(PORT_HOST_FS_ARGUMENT) |
        (io.read(PORT_HOST_FS_ARGUMENT + 1) << 8) |
        (io.read(PORT_HOST_FS_ARGUMENT + 2) << 16) |
        (io.read(PORT_HOST_FS_ARGUMENT + 3) << 24)) >>>
      0,
  };
}

export function setHandle(io: PortTarget, handle: number): void {
  io.write(PORT_HOST_FS_HANDLE, handle & 0xFF);
}

export function setLength(io: PortTarget, length: number): void {
  io.write(PORT_HOST_FS_LENGTH, length & 0xFF);
  io.write(PORT_HOST_FS_LENGTH + 1, (length >>> 8) & 0xFF);
}

export function setArgument(io: PortTarget, argument: number): void {
  io.write(PORT_HOST_FS_ARGUMENT, argument & 0xFF);
  io.write(PORT_HOST_FS_ARGUMENT + 1, (argument >>> 8) & 0xFF);
  io.write(PORT_HOST_FS_ARGUMENT + 2, (argument >>> 16) & 0xFF);
  io.write(PORT_HOST_FS_ARGUMENT + 3, (argument >>> 24) & 0xFF);
}

/** DATA へ、順に書く。 */
export function sendData(io: PortTarget, bytes: ArrayLike<number>): void {
  for (let at = 0; at < bytes.length; at++) {
    io.write(PORT_HOST_FS_DATA, bytes[at] ?? 0);
  }
}

/** DATA から、`count` バイト読む。 */
export function takeData(io: PortTarget, count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  for (let at = 0; at < count; at++) {
    bytes[at] = io.read(PORT_HOST_FS_DATA);
  }
  return bytes;
}

/** COMMAND へ書き、その後のレジスタを返す。 */
export function command(io: PortTarget, number: number): Registers {
  io.write(PORT_HOST_FS_COMMAND, number);
  return registers(io);
}

function bytesOf(path: string | Uint8Array): Uint8Array {
  return typeof path === 'string' ? utf8(path) : path;
}

/** パスを取るコマンド（LENGTH と DATA にパスを置いてから、COMMAND へ書く）。 */
export function pathCommand(io: PortTarget, number: number, path: string | Uint8Array): Registers {
  const bytes = bytesOf(path);
  setLength(io, bytes.length);
  sendData(io, bytes);
  return command(io, number);
}

export function open(io: PortTarget, path: string | Uint8Array, mode: number): Registers {
  setArgument(io, mode);
  return pathCommand(io, CMD.OPEN, path);
}

export function close(io: PortTarget, handle: number): Registers {
  setHandle(io, handle);
  return command(io, CMD.CLOSE);
}

/** READ。成功なら、LENGTH バイトを DATA から読んで返す。 */
export function read(io: PortTarget, handle: number, length: number): { readonly reg: Registers; readonly bytes: Uint8Array } {
  setHandle(io, handle);
  setLength(io, length);
  const reg = command(io, CMD.READ);
  return { reg, bytes: reg.status === 0 ? takeData(io, reg.length) : new Uint8Array(0) };
}

export function write(io: PortTarget, handle: number, bytes: ArrayLike<number>): Registers {
  setHandle(io, handle);
  setLength(io, bytes.length);
  sendData(io, bytes);
  return command(io, CMD.WRITE);
}

export function seek(io: PortTarget, handle: number, position: number): Registers {
  setHandle(io, handle);
  setArgument(io, position);
  return command(io, CMD.SEEK);
}

/** STAT。成功なら、種類と大きさ。 */
export function stat(
  io: PortTarget,
  path: string | Uint8Array,
): { readonly reg: Registers; readonly kind: number; readonly size: number } {
  const reg = pathCommand(io, CMD.STAT, path);
  if (reg.status !== 0) {
    return { reg, kind: 0, size: 0 };
  }
  const bytes = takeData(io, reg.length);
  return { reg, kind: bytes[0] ?? 0, size: le32(bytes, 1) };
}

export function openDirectory(io: PortTarget, path: string | Uint8Array): Registers {
  return pathCommand(io, CMD.OPENDIR, path);
}

/** READDIR。1 件を返す。一覧の終わりは undefined。 */
export function readDirectory(
  io: PortTarget,
  handle: number,
): { readonly reg: Registers; readonly entry: { kind: number; size: number; name: string } | undefined } {
  setHandle(io, handle);
  const reg = command(io, CMD.READDIR);
  if (reg.status !== 0 || reg.length === 0) {
    return { reg, entry: undefined };
  }
  const bytes = takeData(io, reg.length);
  return {
    reg,
    entry: { kind: bytes[0] ?? 0, size: le32(bytes, 1), name: NAME_DECODER.decode(bytes.subarray(5)) },
  };
}

/**
 * READDIR の名前を読む（正本 3.3）。先頭の U+FEFF は、名前の一部なので、消さない（`ignoreBOM`）。不正な UTF-8 は、
 * 置き換えの字にせず、例外にする（`fatal`。別の名前を、同じ名前として読まない）。
 */
const NAME_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function closeDirectory(io: PortTarget, handle: number): Registers {
  setHandle(io, handle);
  return command(io, CMD.CLOSEDIR);
}

export function le32(bytes: Uint8Array, at: number): number {
  return (
    ((bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16) | ((bytes[at + 3] ?? 0) << 24)) >>> 0
  );
}

// ---------------------------------------------------------------------------
// 試験用のサービス
// ---------------------------------------------------------------------------

type OperationName = keyof HostFsService;

/** 呼び出しを記録し、決めた答えを返す、試験用のサービス。 */
export interface FakeService extends HostFsService {
  /** 呼ばれた順の記録（`handles` は、入れない。`handleCalls` で数える）。 */
  readonly calls: { readonly name: OperationName; readonly args: readonly unknown[] }[];
  /** `handles()` が呼ばれた回数。 */
  handleCalls: number;
  /** 操作ごとの答え（入れていなければ、成功の、決まった値）。関数なら、引数を渡して呼ぶ。 */
  readonly answers: { [Name in OperationName]?: unknown };
  /** 操作の中で、答えを返す前に呼ぶ（再入の確認）。`handles` では呼ばない。 */
  during: ((name: OperationName, args: readonly unknown[]) => void) | undefined;
  /** `handles()` が返す値。 */
  handleTable: readonly HostFsHandleState[];
  /** `handles()` の中で、値を返す前に呼ぶ（観測の途中の再入の確認）。 */
  duringHandles: (() => void) | undefined;
  /** 記録の、操作の名前だけ。 */
  names(): string[];
}

const DEFAULT_ANSWERS: { readonly [Name in OperationName]?: (...args: never[]) => unknown } = {
  open: () => ({ ok: true, value: { handle: 0, size: 0 } }),
  close: () => ({ ok: true, value: undefined }),
  read: (_handle: number, length: number) => ({ ok: true, value: new Uint8Array(length).fill(0xA5) }),
  write: (_handle: number, data: Uint8Array) => ({ ok: true, value: data.length }),
  seek: (_handle: number, position: number) => ({ ok: true, value: position }),
  stat: () => ({ ok: true, value: { kind: 1, size: 0 } }),
  unlink: () => ({ ok: true, value: undefined }),
  mkdir: () => ({ ok: true, value: undefined }),
  openDirectory: () => ({ ok: true, value: 0 }),
  readDirectory: () => ({ ok: true, value: undefined }),
  closeDirectory: () => ({ ok: true, value: undefined }),
  reset: () => undefined,
};

export function createFakeService(): FakeService {
  const run = (name: OperationName, args: readonly unknown[]): unknown => {
    fake.calls.push({ name, args });
    fake.during?.(name, args);
    const answer = name in fake.answers ? fake.answers[name] : DEFAULT_ANSWERS[name];
    return typeof answer === 'function' ? (answer as (...given: readonly unknown[]) => unknown)(...args) : answer;
  };
  const fake: FakeService = {
    calls: [],
    handleCalls: 0,
    answers: {},
    during: undefined,
    handleTable: [],
    duringHandles: undefined,
    names: () => fake.calls.map((call) => call.name),
    reset: () => {
      run('reset', []);
    },
    open: (path, mode) => run('open', [path, mode]) as ReturnType<HostFsService['open']>,
    close: (handle) => run('close', [handle]) as ReturnType<HostFsService['close']>,
    read: (handle, length) => run('read', [handle, length]) as ReturnType<HostFsService['read']>,
    write: (handle, data) => run('write', [handle, data]) as ReturnType<HostFsService['write']>,
    seek: (handle, position) => run('seek', [handle, position]) as ReturnType<HostFsService['seek']>,
    stat: (path) => run('stat', [path]) as ReturnType<HostFsService['stat']>,
    unlink: (path) => run('unlink', [path]) as ReturnType<HostFsService['unlink']>,
    mkdir: (path) => run('mkdir', [path]) as ReturnType<HostFsService['mkdir']>,
    openDirectory: (path) => run('openDirectory', [path]) as ReturnType<HostFsService['openDirectory']>,
    readDirectory: (handle) => run('readDirectory', [handle]) as ReturnType<HostFsService['readDirectory']>,
    closeDirectory: (handle) => run('closeDirectory', [handle]) as ReturnType<HostFsService['closeDirectory']>,
    handles: () => {
      fake.handleCalls++;
      fake.duringHandles?.();
      return fake.handleTable;
    },
  };
  return fake;
}

/** 試験用のサービスを返す、試験用の `HostFsProvider`（つないだときの `link` を、取っておく）。 */
export interface FakeProvider extends HostFsProvider {
  readonly service: FakeService;
  /** `connect` に渡された `link`（つなぐ前は undefined）。 */
  link: Parameters<HostFsProvider['connect']>[0] | undefined;
  /** `connect` の中で呼ぶ。 */
  onConnect: ((link: Parameters<HostFsProvider['connect']>[0]) => void) | undefined;
}

export function createFakeProvider(service: FakeService = createFakeService()): FakeProvider {
  const provider: FakeProvider = {
    service,
    link: undefined,
    onConnect: undefined,
    connect(link) {
      provider.link = link;
      provider.onConnect?.(link);
      return service;
    },
  };
  return provider;
}

// ---------------------------------------------------------------------------
// lrexos モードのボード
// ---------------------------------------------------------------------------

/** `/dev` だけを持つ、初期の FS イメージ（LrexOS の初期 FS の、いちばん小さい形）。 */
export const INITIAL_IMAGE = '{"format":"lrexos-fs","version":1,"entries":[{"path":"/dev","type":"dir"}]}';

/** `src/hostfs/` のサービス（`/dev` が予約）に、初期のイメージを入れたもの。まだ、つないでいない。 */
export function initialFs(): HostFs {
  const fs = createHostFs({ reservedDirectories: ['/dev'] });
  const result = fs.importImage(utf8(INITIAL_IMAGE));
  if (!result.ok) {
    throw new Error(`Initial image was rejected: ${result.error.kind}`);
  }
  return fs;
}

export interface LrexosMachine {
  readonly board: Board;
  readonly fs: HostFs;
  readonly device: HostFsDevice;
}

/** `src/hostfs/` をつないだ、lrexos モードのボード（S4a-8 (f) の順で作る）。 */
export function lrexosMachine(options: Omit<BoardOptions, 'mode' | 'hostFs'> = {}): LrexosMachine {
  const fs = initialFs();
  const board = new Board({ ...options, mode: 'lrexos', hostFs: fs });
  const device = board.hostFs;
  if (device === undefined) {
    throw new Error('The board has no HostFS device');
  }
  return { board, fs, device };
}

// ---------------------------------------------------------------------------
// Z80 のプログラムの組み立て（機械語を、じかに並べる）
// ---------------------------------------------------------------------------

/** プログラムを置く番地。 */
export const PROGRAM_START = 0x0100;

/** 機械語を並べる、小さな組み立て器。 */
export class Z80Program {
  private readonly bytes: number[] = [];

  /** `LD A,value` / `OUT (port),A`。番地の上位 8 ビットには、A（= `value`）が出る。 */
  out(port: number, value: number): this {
    this.bytes.push(0x3E, value & 0xFF, 0xD3, port & 0xFF);
    return this;
  }

  /** LENGTH に、16 ビットの値を置く。 */
  length(value: number): this {
    return this.out(PORT_HOST_FS_LENGTH, value & 0xFF).out(PORT_HOST_FS_LENGTH + 1, (value >>> 8) & 0xFF);
  }

  /** ARGUMENT に、32 ビットの値を置く。 */
  argument(value: number): this {
    for (let at = 0; at < 4; at++) {
      this.out(PORT_HOST_FS_ARGUMENT + at, (value >>> (at * 8)) & 0xFF);
    }
    return this;
  }

  handle(value: number): this {
    return this.out(PORT_HOST_FS_HANDLE, value);
  }

  command(number: number): this {
    return this.out(PORT_HOST_FS_COMMAND, number);
  }

  /** `IN A,(port)` / `LD (address),A`。 */
  inTo(port: number, address: number): this {
    this.bytes.push(0xDB, port & 0xFF, 0x32, address & 0xFF, (address >>> 8) & 0xFF);
    return this;
  }

  /** `LD HL,address` / `LD B,b` / `LD C,0x42` / `OTIR`。`b` = 0 は、256 バイト。 */
  otir(address: number, b: number): this {
    this.bytes.push(0x21, address & 0xFF, (address >>> 8) & 0xFF, 0x06, b & 0xFF, 0x0E, PORT_HOST_FS_DATA, 0xED, 0xB3);
    return this;
  }

  /** `LD HL,address` / `LD B,b` / `LD C,0x42` / `INIR`。`b` = 0 は、256 バイト。 */
  inir(address: number, b: number): this {
    this.bytes.push(0x21, address & 0xFF, (address >>> 8) & 0xFF, 0x06, b & 0xFF, 0x0E, PORT_HOST_FS_DATA, 0xED, 0xB2);
    return this;
  }

  halt(): this {
    this.bytes.push(0x76);
    return this;
  }

  /** ここまでの長さ（次の命令の番地は、`PROGRAM_START` + これ）。 */
  get size(): number {
    return this.bytes.length;
  }

  build(): number[] {
    return [...this.bytes];
  }
}

/** プログラムと、メモリに置くデータを、ボードに置く（`loadProgram`）。 */
export function loadZ80(
  board: Board,
  program: Z80Program,
  data: readonly { readonly address: number; readonly bytes: ArrayLike<number> }[] = [],
): void {
  board.loadProgram({
    entry: PROGRAM_START,
    segments: [{ address: PROGRAM_START, bytes: program.build() }, ...data],
  });
}

/** メモリの `address` から `length` バイトを読む。 */
export function memoryBytes(board: Board, address: number, length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let at = 0; at < length; at++) {
    bytes[at] = board.memory.read((address + at) & 0xFFFF);
  }
  return bytes;
}

/**
 * 履歴の記録に、戻すと失敗する変化を足す（次に位置を戻すと、再生の失敗になり、門が「Reset が要る」になる）。
 * 履歴の、公開でない入口を使う（tests/core/board/lrexos-mode.test.ts と同じやり方）。
 */
export function plantFailingUndo(board: Board): void {
  (
    board.history as unknown as { handleDeviceChange(change: { undo(): void; redo(): void }): void }
  ).handleDeviceChange({
    undo: () => {
      throw new Error('undo failed');
    },
    redo: () => {},
  });
}
