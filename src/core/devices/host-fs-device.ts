// HostFS のデバイス（ポート 0x40〜0x4F。lrexos モードのボードだけにつなぐ。docs/architecture.md S4a-8）。
//
// 約束の正本は、LrexOS のリポジトリの docs/hostfs-protocol.md（プロトコルの版 1）。下の「正本」は、その文書を指す。
// このデバイスが持つのは、レジスタと、入力・出力のバッファと、記録（数）。ファイルの木とハンドルの表は、
// サービス（`HostFsService`。実装は src/hostfs/）が持つ。
//
// 履歴には入らない（変化を届けない）。過去の位置で記録を再生しても、このデバイスの `read`・`write` は
// 呼ばれず、サービスも呼ばれない（HostFS は、いつも最新の状態）。

import type { IODevice } from '../bus/port-io-bus';
import { describeValue } from '../describe-value';
import { OPEN_GATE } from '../gate';
import type { BoardGate, Gated } from '../gate';
import { assertValidPort } from './device';
import { HOST_FS_ERROR, HOST_FS_NODE_KIND, HOST_FS_PROTOCOL_LIMITS } from './host-fs-service';
import type { HostFsHandleState, HostFsService } from './host-fs-service';
import { PORT_HOST_FS_BASE } from './ports';

/** HostFS が使うポートの数（`0x40`〜`0x4F`）。 */
export const HOST_FS_PORT_COUNT = 16;

/** プロトコルの版（GET_VERSION が ARGUMENT に返す値。正本 4.3）。 */
export const HOST_FS_PROTOCOL_VERSION = 1;

/** コマンドの番号（正本 4.1）。 */
export const HOST_FS_COMMAND = {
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
} as const;

/** STATUS の値（正本 2.1）。`0xFF` は、デバイスがつながっていないポートの値で、このデバイスは返さない。 */
export const HOST_FS_STATUS = {
  OK: 0x00,
  ERROR: 0x01,
} as const;

// ポートの、先頭からの位置。
const OFFSET_COMMAND = 0;
const OFFSET_ERROR = 1;
const OFFSET_DATA = 2;
const OFFSET_HANDLE = 3;
const OFFSET_LENGTH_LOW = 4;
const OFFSET_LENGTH_HIGH = 5;
const OFFSET_ARGUMENT_0 = 6;
const OFFSET_ARGUMENT_1 = 7;
const OFFSET_ARGUMENT_2 = 8;
const OFFSET_ARGUMENT_3 = 9;

const TRANSFER_BYTES = HOST_FS_PROTOCOL_LIMITS.TRANSFER_BYTES;
const HANDLE_COUNT = HOST_FS_PROTOCOL_LIMITS.HANDLES;
/** STAT の結果と、READDIR の 1 件の先頭（種類 1 バイトと、大きさ 4 バイト）。 */
const INFO_BYTES = 5;
/** 名前の上限（正本 7 章）。 */
const NAME_BYTES_MAX = 63;
/** 1 ファイルの大きさの上限（正本 7 章。1 MiB）。ファイルの大きさと、位置は、これを越えない。 */
const FILE_BYTES_MAX = 1024 * 1024;

/** サービスが返してよいエラーのコード（`HostFsServiceError`）。ほかの値は、約束の違反（INTERNAL）。 */
const SERVICE_ERRORS: ReadonlySet<unknown> = new Set<unknown>([
  HOST_FS_ERROR.ENOENT,
  HOST_FS_ERROR.EBADF,
  HOST_FS_ERROR.EBUSY,
  HOST_FS_ERROR.EEXIST,
  HOST_FS_ERROR.ENOTDIR,
  HOST_FS_ERROR.EISDIR,
  HOST_FS_ERROR.EINVAL,
  HOST_FS_ERROR.EMFILE,
  HOST_FS_ERROR.ENOSPC,
  HOST_FS_ERROR.ENAMETOOLONG,
]);

/** サービスの操作の名前（つなぐときに、関数であることを確かめる）。 */
const SERVICE_OPERATIONS = [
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
] as const satisfies readonly (keyof HostFsService)[];

type ServiceOperation = (typeof SERVICE_OPERATIONS)[number];

export interface HostFsDeviceOptions {
  /** 先頭のポート。既定は 0x40。ここから 16 個を使う。 */
  basePort?: number;
}

/** 記録（数）。デバイスを作ってからの数で、リセットでは消えない（正本 1 章・8 章）。 */
export interface HostFsDeviceCounters {
  /** 実行したコマンド（COMMAND への書き込み。失敗したものも数える）。 */
  readonly commands: number;
  /** 手順の違反（PROTOCOL・BAD_COMMAND で失敗したコマンド）。 */
  readonly protocolViolations: number;
  /** INTERNAL（サービスの例外と、約束に合わない結果）。0 でなければ、Z80-Lens の不具合。 */
  readonly internalErrors: number;
  /** 出力のバッファの終わりを越えた、DATA の読み出し。 */
  readonly overreads: number;
  /** 転送の途中のリセットで捨てた転送（HP-12）。 */
  readonly discardedTransfers: number;
}

/** デバイスの状態の写し（画面とテストが見る。正本 10 章）。 */
export interface HostFsDeviceState {
  /** STATUS（`0x00` = 成功、`0x01` = 失敗）。 */
  readonly status: number;
  /** ERROR（直前のコマンドのエラーのコード。成功なら 0）。 */
  readonly error: number;
  /** HANDLE（8 ビット）。 */
  readonly handle: number;
  /** LENGTH（16 ビット）。 */
  readonly length: number;
  /** ARGUMENT（32 ビット。符号なし）。 */
  readonly argument: number;
  /** 入力のバッファに書かれた数（0〜256）。 */
  readonly inputCount: number;
  /** あふれの印（257 バイト目からを捨てた）。 */
  readonly inputOverflow: boolean;
  /** 出力のバッファの長さ（0〜256）。 */
  readonly outputLength: number;
  /** 出力のバッファの、読み出しの位置（0〜長さ）。 */
  readonly outputPosition: number;
  /** 転送の途中か（入力のバッファにバイトがあるか、出力のバッファに、読まれていない残りがある）。 */
  readonly transferInProgress: boolean;
  readonly counters: HostFsDeviceCounters;
  /** ハンドルの表（サービスの `handles()` が返した写し）。 */
  readonly handles: readonly HostFsHandleState[];
}

/**
 * デバイスが、core の外のコード（サービス）を呼ぶ間に立てる印。ボードが、履歴の内部の道を渡す
 * （立っている間、履歴を動かす公開の入口と、ボードの立て直しを断る。docs/architecture.md S4a-8 (g)）。
 */
export interface HostFsOutsideCallGuard {
  beginOutsideCall(): void;
  endOutsideCall(): void;
}

/** HostFS のデバイスの内部の道（門を見ない操作）。`HostFsDevice.gated()` で作った側（`Board`）だけが持つ。 */
export interface HostFsDeviceInternal {
  /**
   * 門を見ない `reset()`（ボードの Reset）。サービスの `reset()` を呼び、レジスタとバッファを初期化する。
   *
   * @throws サービスの `reset()` が例外を投げた場合（レジスタとバッファは、初期化してある）。
   */
  reset(): void;
  /**
   * ファイルの木の全体が置き換わった後の初期化。レジスタとバッファを初期化する。サービスは呼ばない
   * （ハンドルは、サービスが、もう捨てている）。例外を投げない。
   *
   * 状態の読み出し（`getState()` が、自分で呼んだ `handles()`）の途中は、何もしない（約束に無い時点の知らせ。
   * 読み出しは、デバイスを変えない。docs/architecture.md S4a-18 の 2）。
   */
  afterReplace(): void;
  /**
   * サービスを呼んでいる途中か（コマンドと、リセットの中の `reset()` と、`getState()` の中の `handles()`）。
   */
  isCommandInProgress(): boolean;
}

/**
 * `HostFsDevice` の公開の入口の中身。本物のインスタンスを閉じ込めた関数の組（docs/architecture.md S4a-3 (c) の
 * 「本物のインスタンスで動かす」）。このデバイスは、単体で作ったものも、門に従うものも、いつも、これで動かす
 * （受け手を `Proxy` で包んで呼ばれても、結果を置いている途中・状態を読んでいる途中に、受け手を通して、
 * 呼び出し元のコードが動かない。S4a-17 の 5・6）。
 */
interface HostFsDeviceEntries {
  read(port: number): number;
  write(port: number, value: number): void;
  reset(): void;
  getState(): HostFsDeviceState;
  transferInProgress(): boolean;
}

/** 門と、入口の中身と、外のコードの印。デバイスの中からしか、届かない。 */
interface HostFsDeviceCore {
  gate: BoardGate;
  readonly entries: HostFsDeviceEntries;
  guard: HostFsOutsideCallGuard | undefined;
}

/** コマンドの結果（レジスタとバッファへ置く前の、手元の値）。 */
interface CommandOutcome {
  /** エラーのコード。0 は成功。 */
  readonly error: number;
  /** 成功のとき: HANDLE に置く値（置かないなら undefined）。 */
  readonly handle?: number;
  /** 成功のとき: ARGUMENT に置く値。 */
  readonly argument?: number;
  /** 成功のとき: LENGTH に置く値。 */
  readonly length?: number;
  /** 成功のとき: 出力のバッファに置くバイト（デバイスが作った写し）。 */
  readonly output?: Uint8Array;
}

const SUCCESS: CommandOutcome = Object.freeze({ error: 0 });
/** GET_VERSION の結果（ARGUMENT = 版）。 */
const VERSION: CommandOutcome = Object.freeze({ error: 0, argument: HOST_FS_PROTOCOL_VERSION });

/** サービスの結果が、約束の形でない（INTERNAL にする）。 */
class MalformedResult extends Error {}

function failure(error: number): CommandOutcome {
  return { error };
}

/** 0〜`max` の整数か。 */
function isIntegerUpTo(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}

/**
 * サービスの結果を読む。成功なら値、失敗ならエラーのコードを返す。
 *
 * @throws 約束の形でない場合（`ok` が真偽でない、エラーのコードが、サービスの返す 10 種類でない）。
 */
function unwrap(result: unknown): { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: number } {
  if (typeof result !== 'object' || result === null) {
    throw new MalformedResult('result is not an object');
  }
  const { ok } = result as { ok?: unknown };
  if (ok === true) {
    return { ok: true, value: (result as { value?: unknown }).value };
  }
  if (ok === false) {
    const { error } = result as { error?: unknown };
    if (!SERVICE_ERRORS.has(error)) {
      throw new MalformedResult('error is not a service error code');
    }
    return { ok: false, error: error as number };
  }
  throw new MalformedResult('ok is not a boolean');
}

/** ハンドルの番号（0〜15）を確かめる。 */
function checkedHandle(value: unknown): number {
  if (!isIntegerUpTo(value, HANDLE_COUNT - 1)) {
    throw new MalformedResult('handle is out of range');
  }
  return value;
}

/** ファイルの大きさ（0〜1 MiB。正本 7 章）を確かめる。 */
function checkedFileSize(value: unknown): number {
  if (!isIntegerUpTo(value, FILE_BYTES_MAX)) {
    throw new MalformedResult('size is out of range');
  }
  return value;
}

/** 種類（1 = ファイル、2 = ディレクトリ）を確かめる。 */
function checkedKind(value: unknown): number {
  if (value !== HOST_FS_NODE_KIND.FILE && value !== HOST_FS_NODE_KIND.DIRECTORY) {
    throw new MalformedResult('kind is not 1 or 2');
  }
  return value;
}

/** ディレクトリの大きさは 0（正本 4.8・4.11）。種類と大きさを、組で確かめる。 */
function checkedSize(kind: number, value: unknown): number {
  const size = checkedFileSize(value);
  if (kind === HOST_FS_NODE_KIND.DIRECTORY && size !== 0) {
    throw new MalformedResult('directory size is not 0');
  }
  return size;
}

/**
 * READDIR の名前（デバイスが作った写し。1〜63 バイトは、写すときに確かめてある）が、正本 3.3 の名前の形か:
 * `/` と制御文字（`0x00`〜`0x1F`・`0x7F`）を含まない、`.`・`..` でない、正しい UTF-8（最短の形、サロゲートを
 * 含まない、`U+10FFFF` 以下）。core は `src/hostfs/` を import しないので、検査を、ここに持つ。
 */
function isEntryName(bytes: Uint8Array): boolean {
  const length = bytes.length;
  if (bytes[0] === 0x2E && (length === 1 || (length === 2 && bytes[1] === 0x2E))) {
    return false;
  }
  let at = 0;
  while (at < length) {
    const lead = bytes[at] ?? 0;
    if (lead < 0x80) {
      if (lead <= 0x1F || lead === 0x7F || lead === 0x2F) {
        return false;
      }
      at += 1;
      continue;
    }
    // 先頭のバイトから、続きのバイトの数と、最短の形で表せる最小の符号位置を決める（最短の形でないもの
    // （0xC0・0xC1 で始まる 2 バイトの形を含む）は、下の、最小の符号位置との比べで断る）。
    let extra: number;
    let minimum: number;
    let code: number;
    if (lead >= 0xC0 && lead <= 0xDF) {
      extra = 1;
      minimum = 0x80;
      code = lead & 0x1F;
    } else if (lead >= 0xE0 && lead <= 0xEF) {
      extra = 2;
      minimum = 0x800;
      code = lead & 0x0F;
    } else if (lead >= 0xF0 && lead <= 0xF4) {
      extra = 3;
      minimum = 0x10000;
      code = lead & 0x07;
    } else {
      // 続きのバイトだけ（0x80〜0xBF）と、0xF5 以上。
      return false;
    }
    for (let offset = 1; offset <= extra; offset++) {
      // 並びの終わりを越えたら、0 として読む（続きのバイトでないので、途中で切れた形として断る）。
      const next = bytes[at + offset] ?? 0;
      if ((next & 0xC0) !== 0x80) {
        return false;
      }
      code = (code << 6) | (next & 0x3F);
    }
    if (code < minimum || code > 0x10FFFF || (code >= 0xD800 && code <= 0xDFFF)) {
      return false;
    }
    at += extra + 1;
  }
  return true;
}

// 型付き配列の、元の読み方（言語が持つもの。受け取ったものの `length`・`slice`・`constructor` を読まずに、
// 長さと中身を読むため。src/hostfs/bytes.ts と同じ考え方。core は src/hostfs/ を import しない）。
const TYPED_ARRAY_PROTOTYPE = Object.getPrototypeOf(Uint8Array.prototype) as object;
const readTypedArrayTag = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTOTYPE, Symbol.toStringTag)?.get;
const readTypedArrayLength = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTOTYPE, 'length')?.get;
const setTypedArrayBytes = Uint8Array.prototype.set;

/**
 * サービスが返したバイト列の、写しを作る（置くときに、外のコードが動かないように、ここで読み終える）。
 * 返したものの `length`・`slice` などは読まない（差し替えてあっても、関わらない）。
 *
 * @throws 本物の `Uint8Array`（派生クラスのインスタンスを含む）でない場合（`Proxy` で包んだものなど）、
 *   長さが `min`〜`max` でない場合、領域が切り離されている場合。
 */
function copiedBytes(value: unknown, min: number, max: number): Uint8Array {
  if (readTypedArrayTag === undefined || readTypedArrayLength === undefined) {
    throw new MalformedResult('typed array accessors are missing');
  }
  if (Reflect.apply(readTypedArrayTag, value, []) !== 'Uint8Array') {
    throw new MalformedResult('bytes are not a Uint8Array');
  }
  const length = Reflect.apply(readTypedArrayLength, value, []) as number;
  if (length < min || length > max) {
    throw new MalformedResult('bytes are out of range');
  }
  const copy = new Uint8Array(length);
  Reflect.apply(setTypedArrayBytes, copy, [value]);
  return copy;
}

/** 種類・大きさ（と、名前）を、STAT の結果・READDIR の 1 件の形に並べる。 */
function infoRecord(kind: number, size: number, name: Uint8Array | undefined): Uint8Array {
  const record = new Uint8Array(INFO_BYTES + (name === undefined ? 0 : name.length));
  record[0] = kind;
  record[1] = size & 0xFF;
  record[2] = (size >>> 8) & 0xFF;
  record[3] = (size >>> 16) & 0xFF;
  record[4] = (size >>> 24) & 0xFF;
  if (name !== undefined) {
    record.set(name, INFO_BYTES);
  }
  return record;
}

/**
 * サービスが、13 個の操作を持つことを確かめる（配線の誤りを、作るときに見つける）。
 *
 * @throws 操作のどれかが、関数でない場合（`TypeError`）。
 */
function assertService(service: HostFsService): void {
  if ((typeof service !== 'object' && typeof service !== 'function') || service === null) {
    throw new TypeError(`HostFS service must be an object: ${describeValue(service)}`);
  }
  for (const name of SERVICE_OPERATIONS) {
    if (typeof service[name] !== 'function') {
      throw new TypeError(`HostFS service must have a function: ${name}`);
    }
  }
}

/**
 * HostFS のデバイス。
 *
 * | ポート（先頭から） | 読む | 書く |
 * | :--- | :--- | :--- |
 * | +0 | STATUS | COMMAND（コマンドを、この書き込みの中で最後まで実行する） |
 * | +1 | ERROR | 無視する |
 * | +2 | DATA（出力のバッファから 1 バイト。位置が進む） | DATA（入力のバッファへ 1 バイト） |
 * | +3 | HANDLE | HANDLE |
 * | +4・+5 | LENGTH の下位・上位 | 同じ |
 * | +6〜+9 | ARGUMENT のビット 0〜7・8〜15・16〜23・24〜31 | 同じ |
 * | +10〜+15 | 0x00 | 無視する |
 *
 * 状態を変える操作は、DATA の読み出しと、すべての書き込み（無視する書き込みも）と、`reset()`。門に従う
 * デバイス（ボードのデバイス）は、門が開いていなければ、これらを、何も変えずに断る（サービスも呼ばない）。
 * ほかの読み出しと `getState()` は、いつでも通る。公開の入口は、どれも、本物のインスタンスで動かす
 * （単体で作ったデバイスも。門だけが違う）。
 *
 * サービスの例外は、コマンドの中で捕まえて、INTERNAL（`0x82`）の結果にする（CPU の実行のループへ出さない。
 * 正本 HP-09）。
 */
export class HostFsDevice implements IODevice {
  /** 門と、入口の中身。このクラスの中からしか、届かない。 */
  private readonly core: HostFsDeviceCore;

  readonly ports: readonly number[];

  private readonly basePort: number;
  private readonly service: HostFsService;

  private status: number = HOST_FS_STATUS.OK;
  private error = 0x00;
  private handle = 0x00;
  private length = 0x0000;
  /** 符号なしの 32 ビット。 */
  private argument = 0x00000000;

  private readonly input = new Uint8Array(TRANSFER_BYTES);
  private inputCount = 0;
  private inputOverflow = false;
  private readonly output = new Uint8Array(TRANSFER_BYTES);
  private outputLength = 0;
  private outputPosition = 0;

  private commandCount = 0;
  private protocolViolationCount = 0;
  private internalErrorCount = 0;
  private overreadCount = 0;
  private discardedTransferCount = 0;

  /** サービスを呼んでいる途中か（この間は、状態を変える公開の入口を断る）。 */
  private busy = false;
  /**
   * 状態の読み出し（`getState()`）が、自分で印を立てて `handles()` を呼んでいる途中か（コマンドの中から
   * 呼ばれた `getState()` では、立てない）。この間は、置き換えの後の初期化（`afterReplace()`）も、行わない。
   */
  private observing = false;
  /**
   * 全体の置き換えの後の初期化（内部の道の `afterReplace()`）の回数。コマンドの途中に、外から初期化された
   * ことを、知るため（RESET のコマンドが、自分で行う初期化とは、区別する）。
   */
  private replacements = 0;

  /**
   * 単体のデバイスを作る（門は、いつも開いている。テスト用）。ボードは、`HostFsDevice.gated()` で作る。
   *
   * @throws `service` が、13 個の操作を持たない場合（`TypeError`）。ポートが 0x00–0xFF に収まらない場合。
   */
  constructor(service: HostFsService, options: HostFsDeviceOptions = {}) {
    const basePort = options.basePort ?? PORT_HOST_FS_BASE;
    assertValidPort(basePort, 'HostFS base port');
    assertValidPort(basePort + HOST_FS_PORT_COUNT - 1, 'HostFS last port');
    assertService(service);
    this.basePort = basePort;
    this.service = service;
    this.ports = Object.freeze(Array.from({ length: HOST_FS_PORT_COUNT }, (_, offset) => basePort + offset));
    // 入口の中身は、ここで作る関数（`this` は、本物のインスタンス）。
    this.core = {
      gate: OPEN_GATE,
      entries: {
        read: (port) => this.readNow(port),
        write: (port, value) => {
          this.writeNow(port, value);
        },
        reset: () => {
          this.resetNow();
        },
        getState: () => this.stateNow(),
        transferInProgress: () => this.transferNow(),
      },
      guard: undefined,
    };
  }

  /**
   * 門に従うデバイスと、その内部の道を作る（ボードの組み立て用）。`service`・`options` は、コンストラクターと同じ。
   * 状態を変える公開の入口は、`gate` が開いていなければ、何も変えずに例外を投げる（サービスも呼ばない）。
   *
   * @param guard サービスを呼ぶ間に立てる印（ボードの履歴の内部の道）。
   */
  static gated(
    service: HostFsService,
    options: HostFsDeviceOptions,
    gate: BoardGate,
    guard: HostFsOutsideCallGuard,
  ): Gated<HostFsDevice, HostFsDeviceInternal> {
    const device = new HostFsDevice(service, options);
    device.core.gate = gate;
    device.core.guard = guard;
    return {
      part: device,
      internal: {
        reset: () => {
          device.resetAll();
        },
        afterReplace: () => {
          if (device.observing) {
            // 状態の読み出しの途中（約束に無い時点の知らせ）。読み出しは、デバイスを変えない。
            return;
          }
          device.replacements++;
          device.initialize();
        },
        isCommandInProgress: () => device.busy,
      },
    };
  }

  // ---- CPU の側 ----

  read(port: number): number {
    // 本物のインスタンスで動かす（S4a-3 (c)）。
    return this.core.entries.read(port);
  }

  /** `read` の中身（受け手は、本物のインスタンス）。 */
  private readNow(port: number): number {
    switch ((port & 0xFF) - this.basePort) {
      case OFFSET_COMMAND:
        return this.status;
      case OFFSET_ERROR:
        return this.error;
      case OFFSET_DATA:
        // DATA の読み出しは、出力のバッファの位置を進める（読み過ぎは、数を増やす）。
        this.core.gate.assertOpen('HostFsDevice.read');
        this.assertNotBusy('HostFsDevice.read');
        return this.readData();
      case OFFSET_HANDLE:
        return this.handle;
      case OFFSET_LENGTH_LOW:
        return this.length & 0xFF;
      case OFFSET_LENGTH_HIGH:
        return (this.length >>> 8) & 0xFF;
      case OFFSET_ARGUMENT_0:
        return this.argument & 0xFF;
      case OFFSET_ARGUMENT_1:
        return (this.argument >>> 8) & 0xFF;
      case OFFSET_ARGUMENT_2:
        return (this.argument >>> 16) & 0xFF;
      case OFFSET_ARGUMENT_3:
        return (this.argument >>> 24) & 0xFF;
      default:
        // 予約のポートは 0x00。このデバイスのポートでなければ、何もつながっていないバスの値。
        return this.owns(port) ? 0x00 : 0xFF;
    }
  }

  write(port: number, value: number): void {
    // 本物のインスタンスで動かす（S4a-3 (c)）。
    this.core.entries.write(port, value);
  }

  /** `write` の中身（受け手は、本物のインスタンス）。 */
  private writeNow(port: number, value: number): void {
    // 数への変換（呼び出し元のコードが動きうる）を先に済ませ、門は、その後で確かめる。
    const byte = value & 0xFF;
    const offset = (port & 0xFF) - this.basePort;
    if (offset < 0 || offset >= HOST_FS_PORT_COUNT) {
      return;
    }
    // 拒否は、操作の種類で決める（無視する書き込みも、門が閉じていれば断る）。
    this.core.gate.assertOpen('HostFsDevice.write');
    this.assertNotBusy('HostFsDevice.write');
    switch (offset) {
      case OFFSET_COMMAND:
        this.runCommand(byte);
        break;
      case OFFSET_DATA:
        this.writeData(byte);
        break;
      case OFFSET_HANDLE:
        this.handle = byte;
        break;
      case OFFSET_LENGTH_LOW:
        this.length = (this.length & 0xFF00) | byte;
        break;
      case OFFSET_LENGTH_HIGH:
        this.length = (this.length & 0x00FF) | (byte << 8);
        break;
      case OFFSET_ARGUMENT_0:
        this.argument = ((this.argument & 0xFFFFFF00) | byte) >>> 0;
        break;
      case OFFSET_ARGUMENT_1:
        this.argument = ((this.argument & 0xFFFF00FF) | (byte << 8)) >>> 0;
        break;
      case OFFSET_ARGUMENT_2:
        this.argument = ((this.argument & 0xFF00FFFF) | (byte << 16)) >>> 0;
        break;
      case OFFSET_ARGUMENT_3:
        this.argument = ((this.argument & 0x00FFFFFF) | (byte << 24)) >>> 0;
        break;
      default:
        // ERROR と、予約のポートへの書き込みは、無視する。
        break;
    }
  }

  /** このデバイスのポートか。 */
  private owns(port: number): boolean {
    const offset = (port & 0xFF) - this.basePort;
    return offset >= 0 && offset < HOST_FS_PORT_COUNT;
  }

  /**
   * @throws サービスを呼んでいる途中の場合（何も変わらない）。
   */
  private assertNotBusy(entry: string): void {
    if (this.busy) {
      throw new Error(`${entry} is not allowed while a command is in progress`);
    }
  }

  private readData(): number {
    if (this.outputPosition < this.outputLength) {
      const value = this.output[this.outputPosition] ?? 0x00;
      this.outputPosition++;
      return value;
    }
    // 終わりを越えた。0x00 を返し、数だけを増やす（次のコマンドを止めない。正本 3.2）。
    this.overreadCount++;
    return 0x00;
  }

  private writeData(byte: number): void {
    if (this.inputCount < TRANSFER_BYTES) {
      this.input[this.inputCount] = byte;
      this.inputCount++;
    } else {
      // 257 バイト目からは捨てる。次のコマンド（RESET を除く）は、PROTOCOL になる（正本 3.1）。
      this.inputOverflow = true;
    }
  }

  // ---- コマンド ----

  /** COMMAND への書き込み。コマンドを、最後まで実行する（正本 4.0 の検査の順）。例外を投げない。 */
  private runCommand(command: number): void {
    this.commandCount++;

    // 0: RESET は、下を確かめずに実行する（あふれの印があっても、入力が残っていても）。
    const replacements = this.replacements;
    if (command === HOST_FS_COMMAND.RESET) {
      let failed = false;
      try {
        this.resetAll();
      } catch {
        // サービスの `reset()` が例外を投げた。レジスタとバッファは、初期化してある。
        failed = true;
      }
      if (failed || this.replacements !== replacements) {
        // サービスの `reset()` が例外を投げた（HP-09）か、その途中に、外から初期化された（下の、ほかのコマンドと
        // 同じ扱い）。どちらでも、INTERNAL（レジスタとバッファは、初期化してある。数えるのは 1 回。
        // docs/architecture.md S4a-20 の 2）。
        this.internalErrorCount++;
        this.status = HOST_FS_STATUS.ERROR;
        this.error = HOST_FS_ERROR.INTERNAL;
      }
      return;
    }

    let outcome: CommandOutcome;
    if (this.inputOverflow) {
      // 1: あふれの印。
      outcome = failure(HOST_FS_ERROR.PROTOCOL);
    } else if (command < HOST_FS_COMMAND.RESET || command > HOST_FS_COMMAND.CLOSEDIR) {
      // 2: 未定義の番号。
      outcome = failure(HOST_FS_ERROR.BAD_COMMAND);
    } else if (command === HOST_FS_COMMAND.RENAME || command === HOST_FS_COMMAND.RMDIR) {
      // 3: 実装しないコマンド（入力が残っていても）。
      outcome = failure(HOST_FS_ERROR.ENOSYS);
    } else if (!this.inputMatches(command)) {
      // 4: 入力のバッファの数と LENGTH。
      outcome = failure(HOST_FS_ERROR.PROTOCOL);
    } else if (command === HOST_FS_COMMAND.GET_VERSION) {
      // サービスを呼ばない（版は、デバイスが答える）。
      outcome = VERSION;
    } else {
      // 5〜7: サービス。結果は、すべて手元に読み、確かめてから置く。
      const guard = this.core.guard;
      this.busy = true;
      guard?.beginOutsideCall();
      try {
        outcome = this.callService(command);
      } catch {
        // サービスの例外と、約束に合わない結果（HP-09）。
        outcome = failure(HOST_FS_ERROR.INTERNAL);
      } finally {
        this.busy = false;
        guard?.endOutsideCall();
      }
      if (this.replacements !== replacements) {
        // コマンドの途中に、デバイスが初期化された（サービスが、約束に無い時点で、全体の置き換えを知らせた）。
        // 結果は置かず、INTERNAL で終える（レジスタとバッファは、初期化したまま。STATUS と ERROR だけを置く。
        // 数えるのは 1 回。成功に見せない。docs/architecture.md S4a-20 の 2）。
        this.internalErrorCount++;
        this.status = HOST_FS_STATUS.ERROR;
        this.error = HOST_FS_ERROR.INTERNAL;
        return;
      }
    }

    // ここから下は、外のコードを呼ばない（結果を、まとめて置く）。
    this.inputCount = 0;
    this.inputOverflow = false;
    this.outputPosition = 0;
    const error = outcome.error;
    if (error !== 0) {
      if (error === HOST_FS_ERROR.PROTOCOL || error === HOST_FS_ERROR.BAD_COMMAND) {
        this.protocolViolationCount++;
      } else if (error === HOST_FS_ERROR.INTERNAL) {
        this.internalErrorCount++;
      }
      // 失敗: LENGTH は 0、出力は空。HANDLE と ARGUMENT は変えない（正本 2.2）。
      this.status = HOST_FS_STATUS.ERROR;
      this.error = error;
      this.length = 0;
      this.outputLength = 0;
      return;
    }
    this.status = HOST_FS_STATUS.OK;
    this.error = 0x00;
    if (outcome.handle !== undefined) {
      this.handle = outcome.handle;
    }
    if (outcome.argument !== undefined) {
      this.argument = outcome.argument;
    }
    if (outcome.length !== undefined) {
      this.length = outcome.length;
    }
    const output = outcome.output;
    if (output === undefined) {
      this.outputLength = 0;
    } else {
      this.output.set(output);
      this.outputLength = output.length;
    }
  }

  /** 検査の順の 4: 入力のバッファの数と LENGTH が、コマンドに合っているか。 */
  private inputMatches(command: number): boolean {
    const length = this.length;
    const count = this.inputCount;
    switch (command) {
      case HOST_FS_COMMAND.OPEN:
      case HOST_FS_COMMAND.STAT:
      case HOST_FS_COMMAND.UNLINK:
      case HOST_FS_COMMAND.MKDIR:
      case HOST_FS_COMMAND.OPENDIR:
        // パス: 0〜256 バイト（形と長さは、サービスが確かめる。0 は EINVAL、128 以上は ENAMETOOLONG）。
        return length <= TRANSFER_BYTES && count === length;
      case HOST_FS_COMMAND.WRITE:
        return length >= 1 && length <= TRANSFER_BYTES && count === length;
      case HOST_FS_COMMAND.READ:
        return length >= 1 && length <= TRANSFER_BYTES && count === 0;
      default:
        // 入力のデータを取らないコマンド。
        return count === 0;
    }
  }

  /**
   * サービスを呼び、結果を、手元の値にする（レジスタとバッファは、変えない）。
   *
   * @throws サービスが例外を投げた場合、結果が約束の形でない場合。
   */
  private callService(command: number): CommandOutcome {
    // どの枝も、サービスへ渡す値（レジスタと、入力の写し）を、先に手元に取る（サービスの操作を取り出す読み出しの
    // 中で、デバイスが初期化されても、渡す値は、コマンドを受けた時点のもの。`invoke`）。
    switch (command) {
      case HOST_FS_COMMAND.OPEN: {
        const path = this.inputCopy();
        const flags = this.argument;
        const result = unwrap(this.invoke('open', path, flags));
        if (!result.ok) {
          return failure(result.error);
        }
        const opened = result.value as { handle?: unknown; size?: unknown } | null | undefined;
        if (typeof opened !== 'object' || opened === null) {
          throw new MalformedResult('opened is not an object');
        }
        const handle = checkedHandle(opened.handle);
        const size = checkedFileSize(opened.size);
        return { error: 0, handle, argument: size };
      }
      case HOST_FS_COMMAND.CLOSE: {
        const handle = this.handle;
        const result = unwrap(this.invoke('close', handle));
        return result.ok ? SUCCESS : failure(result.error);
      }
      case HOST_FS_COMMAND.READ: {
        const handle = this.handle;
        const requested = this.length;
        const result = unwrap(this.invoke('read', handle, requested));
        if (!result.ok) {
          return failure(result.error);
        }
        const bytes = copiedBytes(result.value, 0, requested);
        return { error: 0, length: bytes.length, output: bytes };
      }
      case HOST_FS_COMMAND.WRITE: {
        // 送った長さは、サービスへ渡す前に、数で持つ（渡した写しの `length` は、サービスが差し替えられる）。
        const sent = this.inputCount;
        const handle = this.handle;
        const data = this.inputCopy();
        const result = unwrap(this.invoke('write', handle, data));
        if (!result.ok) {
          return failure(result.error);
        }
        const accepted = result.value;
        if (!isIntegerUpTo(accepted, sent) || accepted < 1) {
          throw new MalformedResult('accepted length is out of range');
        }
        return { error: 0, length: accepted };
      }
      case HOST_FS_COMMAND.SEEK: {
        const handle = this.handle;
        const requested = this.argument;
        const result = unwrap(this.invoke('seek', handle, requested));
        if (!result.ok) {
          return failure(result.error);
        }
        // 新しい位置は、求めた位置（正本 4.7。別の位置へ動かす操作は、無い）。大きさを越える位置は EINVAL
        // なので、成功なら、1 ファイルの上限（正本 7 章）以下。
        if (result.value !== requested || requested > FILE_BYTES_MAX) {
          throw new MalformedResult('position is not the requested one');
        }
        // ARGUMENT は、求めた位置のまま（それが、新しい位置）。
        return SUCCESS;
      }
      case HOST_FS_COMMAND.STAT: {
        const path = this.inputCopy();
        const result = unwrap(this.invoke('stat', path));
        if (!result.ok) {
          return failure(result.error);
        }
        const info = result.value as { kind?: unknown; size?: unknown } | null | undefined;
        if (typeof info !== 'object' || info === null) {
          throw new MalformedResult('info is not an object');
        }
        const kind = checkedKind(info.kind);
        const size = checkedSize(kind, info.size);
        return { error: 0, length: INFO_BYTES, output: infoRecord(kind, size, undefined) };
      }
      case HOST_FS_COMMAND.UNLINK: {
        const path = this.inputCopy();
        const result = unwrap(this.invoke('unlink', path));
        return result.ok ? SUCCESS : failure(result.error);
      }
      case HOST_FS_COMMAND.MKDIR: {
        const path = this.inputCopy();
        const result = unwrap(this.invoke('mkdir', path));
        return result.ok ? SUCCESS : failure(result.error);
      }
      case HOST_FS_COMMAND.OPENDIR: {
        const path = this.inputCopy();
        const result = unwrap(this.invoke('openDirectory', path));
        return result.ok ? { error: 0, handle: checkedHandle(result.value) } : failure(result.error);
      }
      case HOST_FS_COMMAND.READDIR: {
        const handle = this.handle;
        const result = unwrap(this.invoke('readDirectory', handle));
        if (!result.ok) {
          return failure(result.error);
        }
        const entry = result.value as { kind?: unknown; size?: unknown; name?: unknown } | null | undefined;
        if (entry === undefined) {
          // 一覧の終わり。
          return { error: 0, length: 0 };
        }
        if (typeof entry !== 'object' || entry === null) {
          throw new MalformedResult('entry is not an object');
        }
        const kind = checkedKind(entry.kind);
        const size = checkedSize(kind, entry.size);
        const name = copiedBytes(entry.name, 1, NAME_BYTES_MAX);
        if (!isEntryName(name)) {
          throw new MalformedResult('name is not a valid entry name');
        }
        const record = infoRecord(kind, size, name);
        return { error: 0, length: record.length, output: record };
      }
      case HOST_FS_COMMAND.CLOSEDIR: {
        const handle = this.handle;
        const result = unwrap(this.invoke('closeDirectory', handle));
        return result.ok ? SUCCESS : failure(result.error);
      }
      default:
        // ここには来ない（検査の順の 0〜3 が、ほかの番号を先に返している）。
        throw new MalformedResult('unexpected command');
    }
  }

  /**
   * サービスの操作を、1 つ呼ぶ。引数は、呼ぶ側が、先に作り終えている。
   *
   * 操作を取り出す読み出し（`service[name]`）も、外のコード（アクセサーや `Proxy` のサービスでは、取り出しの
   * 中で、サービスのコードが動く）。その間に、デバイスが初期化されたら（約束に無い時点の、置き換えの知らせ）、
   * 操作を呼ばない（初期化の前の値で、ファイルの木を変えさせない。コマンドは、INTERNAL で終わる。
   * docs/architecture.md S4a-18 の 1・S4a-20 の 2）。受け手は、サービス。
   *
   * @throws 取り出しの間に、デバイスが初期化された場合。取り出したものが、関数でない場合。操作が例外を投げた場合。
   */
  private invoke<Name extends ServiceOperation>(name: Name, ...args: Parameters<HostFsService[Name]>): unknown {
    const service = this.service;
    const replacements = this.replacements;
    const operation: unknown = service[name];
    if (this.replacements !== replacements) {
      throw new MalformedResult('device was initialized while reading the operation');
    }
    return Reflect.apply(operation as (...list: unknown[]) => unknown, service, args);
  }

  /** 入力のバッファの中身の写し（サービスへ渡す。サービスが書き換えても、デバイスは変わらない）。 */
  private inputCopy(): Uint8Array {
    return this.input.slice(0, this.inputCount);
  }

  // ---- リセット ----

  /**
   * RESET のコマンドと同じ初期化（ボードの Reset の務めは、ボードが内部の道で行う）: サービスの `reset()`
   * （すべてのハンドルを閉じる）と、レジスタとバッファの初期化。ファイルの中身と、記録（数）は、変えない。
   * 転送の途中だったら、「リセットで捨てた転送」を 1 増やす（コマンドには、数えない）。
   *
   * @throws 門に従うデバイスで、門が開いていない場合、サービスを呼んでいる途中の場合（何も変わらない）。
   *   サービスの `reset()` が例外を投げた場合（レジスタとバッファは、初期化してある）。
   */
  reset(): void {
    // 本物のインスタンスで動かす（S4a-3 (c)）。
    this.core.entries.reset();
  }

  /** `reset` の中身（受け手は、本物のインスタンス）。 */
  private resetNow(): void {
    this.core.gate.assertOpen('HostFsDevice.reset');
    this.assertNotBusy('HostFsDevice.reset');
    this.resetAll();
  }

  /**
   * 門を見ないリセット（RESET のコマンド、公開の `reset()`、ボードの Reset）。
   *
   * @throws サービスの `reset()` が例外を投げた場合（レジスタとバッファは、初期化してある）。
   */
  private resetAll(): void {
    if (this.transferNow()) {
      // HP-12: エラーにせず、数だけを増やす。
      this.discardedTransferCount++;
    }
    const guard = this.core.guard;
    this.busy = true;
    guard?.beginOutsideCall();
    try {
      // `reset` を取り出す読み出しの間に、デバイスが初期化されても（約束に無い時点の、置き換えの知らせ）、
      // 呼ぶ。ほかの操作（`invoke`）と違い、引数が無く、ファイルの木も変えない（ハンドルを、すべて閉じるだけ）。
      // 取り出せたなら、できるだけハンドルを閉じる（正本 4.2）。そのとき、RESET のコマンドの結果は、INTERNAL
      // （途中で初期化されたので。docs/architecture.md S4a-19 の 3・S4a-20 の 2）。
      this.service.reset();
    } finally {
      this.busy = false;
      guard?.endOutsideCall();
      this.initialize();
    }
  }

  /** レジスタとバッファを、起動の後の値にする（サービスは呼ばない。記録の数は、変えない）。 */
  private initialize(): void {
    this.status = HOST_FS_STATUS.OK;
    this.error = 0x00;
    this.handle = 0x00;
    this.length = 0x0000;
    this.argument = 0x00000000;
    this.inputCount = 0;
    this.inputOverflow = false;
    this.outputLength = 0;
    this.outputPosition = 0;
  }

  // ---- 読み出し（状態を変えない） ----

  /** 転送の途中か（入力のバッファにバイトがあるか、出力のバッファに、読まれていない残りがある。正本 8 章）。 */
  get transferInProgress(): boolean {
    // 本物のインスタンスで動かす（S4a-3 (c)）。
    return this.core.entries.transferInProgress();
  }

  /** `transferInProgress` の中身（受け手は、本物のインスタンス）。 */
  private transferNow(): boolean {
    return this.inputCount > 0 || this.outputPosition < this.outputLength;
  }

  /**
   * 現在の状態の写し。門が閉じていても通る。レジスタ・バッファ・記録は、1 つの時点の値（サービスを呼ぶ前に、
   * すべて読む）。ハンドルの表は、サービスの `handles()` が返したもの（状態を変えない読み出し。形は、確かめない）。
   *
   * `handles()` は、core の外のコードなので、呼んでいる間は、コマンドの途中と同じに、再入を断る（デバイスの状態を
   * 変える入口、履歴を動かす入口、ボードの立て直し、ホスト側の変更。S4a-8 (g)）。その中から、置き換えの知らせ
   * （約束に無い呼び方）が来ても、デバイスは変わらない。
   *
   * 返したオブジェクトを書き換えても、デバイスには影響しない。
   *
   * @throws サービスの `handles()` が例外を投げた場合（そのまま伝える。デバイスは、変わらない）。
   */
  getState(): HostFsDeviceState {
    // 本物のインスタンスで動かす（S4a-3 (c)）。
    return this.core.entries.getState();
  }

  /** `getState` の中身（受け手は、本物のインスタンス）。 */
  private stateNow(): HostFsDeviceState {
    const state = {
      status: this.status,
      error: this.error,
      handle: this.handle,
      length: this.length,
      argument: this.argument,
      inputCount: this.inputCount,
      inputOverflow: this.inputOverflow,
      outputLength: this.outputLength,
      outputPosition: this.outputPosition,
      transferInProgress: this.transferNow(),
      counters: {
        commands: this.commandCount,
        protocolViolations: this.protocolViolationCount,
        internalErrors: this.internalErrorCount,
        overreads: this.overreadCount,
        discardedTransfers: this.discardedTransferCount,
      },
    };
    return { ...state, handles: this.readHandles() };
  }

  /** サービスの `handles()` を呼ぶ。呼んでいる間は、コマンドの途中と同じ印を立てる。 */
  private readHandles(): readonly HostFsHandleState[] {
    if (this.busy) {
      // もう、サービスを呼んでいる途中（サービスの中から `getState()` が呼ばれた）。印は、外側が持っている。
      return this.service.handles();
    }
    const guard = this.core.guard;
    this.busy = true;
    this.observing = true;
    guard?.beginOutsideCall();
    try {
      return this.service.handles();
    } finally {
      this.busy = false;
      this.observing = false;
      guard?.endOutsideCall();
    }
  }
}
