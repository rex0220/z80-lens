// 仮想ディスク（既定のポートは 0x30〜0x34。CP/M モードのボードだけにつなぐ。Stage 3b）。
//
// 実在の FDC は模さない。CPU は、ドライブ・トラック・セクタを選び、コマンドで 1 セクタ（128 バイト）を
// ディスクとバッファの間で写し、バッファを、データのポートで 1 バイトずつ読み書きする
// （docs/architecture.md S3b-4）。コマンドは、すぐに終わる（待ちも割り込みも無い）。

import type { BoardGate, Gated } from '../gate';
import { DeviceCore, assertValidPort } from './device';
import type { Device, DeviceChangeListener, DeviceInternal } from './device';
import { PORT_DISK_BASE } from './ports';

/** ドライブの数（0 = A:、1 = B:）。 */
export const DISK_DRIVE_COUNT = 2;

/** 1 枚のディスクのトラックの数（番号は 0〜76）。 */
export const DISK_TRACK_COUNT = 77;

/** 1 トラックのセクタの数（番号は 1〜26）。 */
export const DISK_SECTORS_PER_TRACK = 26;

/** 1 セクタのバイト数。 */
export const DISK_SECTOR_SIZE = 128;

/** 1 枚のディスクのバイト数（77 × 26 × 128 = 256,256）。 */
export const DISK_MEDIUM_SIZE = DISK_TRACK_COUNT * DISK_SECTORS_PER_TRACK * DISK_SECTOR_SIZE;

/** 空のディスクを埋める値（CP/M の「使っていない」の印）。 */
export const DISK_BLANK_BYTE = 0xE5;

/** 使うポートの数（`PORT_DISK_BASE` から続く）。 */
export const DISK_PORT_COUNT = 5;

/** ポートの並び（`PORT_DISK_BASE` からのずれ）。 */
export const DISK_PORT_OFFSET_DRIVE = 0;
export const DISK_PORT_OFFSET_TRACK = 1;
export const DISK_PORT_OFFSET_SECTOR = 2;
/** 書くとコマンド、読むとステータス。 */
export const DISK_PORT_OFFSET_COMMAND = 3;
export const DISK_PORT_OFFSET_DATA = 4;

/** コマンド: バッファの位置を先頭へ戻す。 */
export const DISK_COMMAND_REWIND = 0x00;
/** コマンド: 選んだセクタを、ディスクからバッファへ読む。 */
export const DISK_COMMAND_READ = 0x01;
/** コマンド: バッファを、選んだセクタへ書く。 */
export const DISK_COMMAND_WRITE = 0x02;
/** コマンド: 選んだドライブの「入れ替わった」の印を消す。 */
export const DISK_COMMAND_ACKNOWLEDGE_CHANGE = 0x03;

/** ステータス bit0: 直前のコマンドが誤り（ドライブ・トラック・セクタが範囲の外、知らないコマンド）。 */
export const DISK_STATUS_ERROR = 0x01;
/** ステータス bit7: 選んだドライブのディスクを、ホストが入れ替えた（書き換えた）。 */
export const DISK_STATUS_CHANGED = 0x80;

const POSITION_MASK = DISK_SECTOR_SIZE - 1;

/** 電源を入れたときのセクタの番号（先頭のセクタ）。 */
const INITIAL_SECTOR = 1;

export interface DiskControllerState {
  /** ドライブのレジスタ（書いた 8bit の値のまま。0 と 1 だけが、あるドライブ）。 */
  readonly drive: number;
  /** トラックのレジスタ（書いた 8bit の値のまま）。 */
  readonly track: number;
  /** セクタのレジスタ（書いた 8bit の値のまま）。 */
  readonly sector: number;
  /** ステータスのポートを読むと返る値。 */
  readonly status: number;
  /** バッファの中の、次に読み書きする位置（0〜127）。 */
  readonly position: number;
  /** ドライブごとの、ディスクの版の番号（書くコマンドと `setMedium` で 1 つ進む。巻き戻らない）。 */
  readonly mediumVersions: readonly number[];
}

export interface DiskControllerOptions {
  /** 割り当てる先頭のポート。ここから 5 つを使う。既定は 0x30。 */
  basePort?: number;
}

/**
 * 門に従う `DiskController` の、状態を変える公開の入口の中身。本物のインスタンスを閉じ込めた関数の組
 * （docs/architecture.md S4a-3 (c) の「本物のインスタンスで動かす」）。
 */
type DiskControllerEntries = Pick<DiskController, 'read' | 'write' | 'setMedium' | 'reset'>;

/**
 * 2 つのドライブを持つ仮想ディスク。
 *
 * | ポート | 読む | 書く |
 * | :--- | :--- | :--- |
 * | +0 | ドライブ | ドライブ（0 = A:、1 = B:） |
 * | +1 | トラック | トラック（0〜76） |
 * | +2 | セクタ | セクタ（1〜26） |
 * | +3 | ステータス | コマンド |
 * | +4 | バッファの今の位置の値（位置が 1 つ進む） | バッファの今の位置へ書く（位置が 1 つ進む） |
 *
 * レジスタへは、範囲の外の値も書ける。検査は、読む・書くコマンドのとき。誤りなら、ステータスの
 * bit0 が立ち、ディスクもバッファも変わらない。読む・書くコマンドは、位置を先頭へ戻す。
 * 位置は、128 で先頭へ戻る。
 *
 * 状態の変化（`changeListener`）として届けるのは、レジスタ・ステータス・位置・バッファの中身・
 * 「入れ替わった」の印。**ディスクの中身は届けない**（巻き戻らない。書くコマンドを巻き戻しても、
 * ディスクは書いたまま）。履歴は 1 本道で、過去の位置では実行し直さないので、最新の位置では、
 * ディスクの中身とボードの状態は食い違わない。
 */
export class DiskController implements Device<DiskControllerState> {
  /** 門と、変化の届け先。このクラスの中からしか、届かない。 */
  private readonly core = new DeviceCore<DiskControllerEntries>();

  readonly ports: readonly number[];

  private readonly basePort: number;
  private drive = 0;
  private track = 0;
  private sector = INITIAL_SECTOR;
  private error = false;
  private position = 0;
  private buffer: Uint8Array = new Uint8Array(DISK_SECTOR_SIZE);
  private readonly media: Uint8Array[] = [];
  private readonly versions: number[] = [];
  private readonly changed: boolean[] = [];

  constructor(options: DiskControllerOptions = {}) {
    const basePort = options.basePort ?? PORT_DISK_BASE;
    assertValidPort(basePort, 'Disk base port');
    assertValidPort(basePort + DISK_PORT_COUNT - 1, 'Disk last port');
    this.basePort = basePort;
    this.ports = Object.freeze(Array.from({ length: DISK_PORT_COUNT }, (_, offset) => basePort + offset));
    for (let drive = 0; drive < DISK_DRIVE_COUNT; drive++) {
      this.media.push(new Uint8Array(DISK_MEDIUM_SIZE).fill(DISK_BLANK_BYTE));
      this.versions.push(0);
      this.changed.push(false);
    }
  }

  /**
   * 門に従う仮想ディスクと、その内部の道を作る（ボードの組み立て用）。`options` は、コンストラクターと同じ。
   * 状態を変える公開の入口は、`gate` が開いていなければ、何も変えずに例外を投げる。
   */
  static gated(options: DiskControllerOptions, gate: BoardGate): Gated<DiskController, DeviceInternal> {
    const device = new DiskController(options);
    return {
      part: device,
      internal: device.core.link(
        gate,
        {
          read: (port) => device.readNow(port),
          write: (port, value) => {
            device.writeNow(port, value);
          },
          setMedium: (drive, bytes) => {
            device.setMediumNow(drive, bytes);
          },
          reset: () => {
            device.resetNow();
          },
        },
        () => {
          device.resetState();
        },
      ),
    };
  }

  get changeListener(): DeviceChangeListener | undefined {
    return this.core.publicListener;
  }

  /**
   * @throws 届け先を固定したデバイスの場合（何も変わらない）。
   */
  set changeListener(listener: DeviceChangeListener | undefined) {
    this.core.setPublicListener(listener);
  }

  // ---- CPU の側 ----

  read(port: number): number {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    return entries === undefined ? this.readNow(port) : entries.read(port);
  }

  /** `read` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private readNow(port: number): number {
    switch (port - this.basePort) {
      case DISK_PORT_OFFSET_DRIVE:
        return this.drive;
      case DISK_PORT_OFFSET_TRACK:
        return this.track;
      case DISK_PORT_OFFSET_SECTOR:
        return this.sector;
      case DISK_PORT_OFFSET_COMMAND:
        return this.status;
      case DISK_PORT_OFFSET_DATA:
        // データの読み出しは、バッファの位置を 1 つ進める。
        this.core.gate.assertOpen('DiskController.read');
        return this.readData();
      default:
        return 0xFF;
    }
  }

  write(port: number, value: number): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.writeNow(port, value);
    } else {
      entries.write(port, value);
    }
  }

  /** `write` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private writeNow(port: number, value: number): void {
    const byte = value & 0xFF;
    const offset = port - this.basePort;
    if (offset >= 0 && offset < DISK_PORT_COUNT) {
      this.core.gate.assertOpen('DiskController.write');
    }
    switch (offset) {
      case DISK_PORT_OFFSET_DRIVE:
        this.setRegister('drive', byte);
        break;
      case DISK_PORT_OFFSET_TRACK:
        this.setRegister('track', byte);
        break;
      case DISK_PORT_OFFSET_SECTOR:
        this.setRegister('sector', byte);
        break;
      case DISK_PORT_OFFSET_COMMAND:
        this.runCommand(byte);
        break;
      case DISK_PORT_OFFSET_DATA:
        this.writeData(byte);
        break;
      default:
        break;
    }
  }

  /** ステータスのポートを読むと返る値。 */
  get status(): number {
    const changed = this.drive < DISK_DRIVE_COUNT && this.changed[this.drive] === true;
    return (this.error ? DISK_STATUS_ERROR : 0x00) | (changed ? DISK_STATUS_CHANGED : 0x00);
  }

  private setRegister(name: 'drive' | 'track' | 'sector', newValue: number): void {
    const oldValue = this[name];
    if (newValue === oldValue) {
      return;
    }
    this[name] = newValue;
    const listener = this.core.listener;
    if (listener !== undefined) {
      Reflect.apply(listener, this, [
        {
          undo: () => {
            this[name] = oldValue;
          },
          redo: () => {
            this[name] = newValue;
          },
        },
      ]);
    }
  }

  private readData(): number {
    const position = this.position;
    const next = (position + 1) & POSITION_MASK;
    this.position = next;
    const listener = this.core.listener;
    if (listener !== undefined) {
      Reflect.apply(listener, this, [
        {
          undo: () => {
            this.position = position;
          },
          redo: () => {
            this.position = next;
          },
        },
      ]);
    }
    return this.buffer[position] ?? 0x00;
  }

  private writeData(newValue: number): void {
    const position = this.position;
    const next = (position + 1) & POSITION_MASK;
    const oldValue = this.buffer[position] ?? 0x00;
    this.buffer[position] = newValue;
    this.position = next;
    const listener = this.core.listener;
    if (listener !== undefined) {
      Reflect.apply(listener, this, [
        {
          undo: () => {
            this.buffer[position] = oldValue;
            this.position = position;
          },
          redo: () => {
            this.buffer[position] = newValue;
            this.position = next;
          },
        },
      ]);
    }
  }

  /**
   * コマンドを行う。レジスタの側の変化（ステータス・位置・印・バッファ）は 1 つにまとめて届ける。
   * ディスクへ書いた中身は、届けない。
   */
  private runCommand(command: number): void {
    const before = this.registersForCommand();
    const oldBuffer = this.buffer;
    let newBuffer = oldBuffer;

    switch (command) {
      case DISK_COMMAND_REWIND:
        this.error = false;
        this.position = 0;
        break;
      case DISK_COMMAND_READ: {
        const offset = this.selectedOffset();
        this.position = 0;
        this.error = offset === undefined;
        if (offset !== undefined) {
          // 前のバッファは、戻すときのために、そのまま残す（新しい配列に読む）。
          newBuffer = this.mediumOf(this.drive).slice(offset, offset + DISK_SECTOR_SIZE);
          this.buffer = newBuffer;
        }
        break;
      }
      case DISK_COMMAND_WRITE: {
        const offset = this.selectedOffset();
        this.position = 0;
        this.error = offset === undefined;
        if (offset !== undefined) {
          this.mediumOf(this.drive).set(this.buffer, offset);
          this.versions[this.drive] = (this.versions[this.drive] ?? 0) + 1;
        }
        break;
      }
      case DISK_COMMAND_ACKNOWLEDGE_CHANGE:
        if (this.drive < DISK_DRIVE_COUNT) {
          this.changed[this.drive] = false;
          this.error = false;
        } else {
          this.error = true;
        }
        break;
      default:
        this.error = true;
        break;
    }

    const listener = this.core.listener;
    if (listener === undefined) {
      return;
    }
    const after = this.registersForCommand();
    if (
      after.error === before.error &&
      after.position === before.position &&
      after.changed === before.changed &&
      newBuffer === oldBuffer
    ) {
      return;
    }
    // 印を持つドライブ（コマンドの間、ドライブのレジスタは変わらない）。
    const drive = this.drive;
    const apply = (registers: CommandRegisters, buffer: Uint8Array): void => {
      this.error = registers.error;
      this.position = registers.position;
      if (drive < DISK_DRIVE_COUNT) {
        this.changed[drive] = registers.changed;
      }
      this.buffer = buffer;
    };
    listener({
      undo: () => {
        apply(before, oldBuffer);
      },
      redo: () => {
        apply(after, newBuffer);
      },
    });
  }

  private registersForCommand(): CommandRegisters {
    return {
      error: this.error,
      position: this.position,
      changed: this.drive < DISK_DRIVE_COUNT && this.changed[this.drive] === true,
    };
  }

  /** 選んだセクタの、ディスクの中の位置。ドライブ・トラック・セクタのどれかが範囲の外なら undefined。 */
  private selectedOffset(): number | undefined {
    if (
      this.drive >= DISK_DRIVE_COUNT ||
      this.track >= DISK_TRACK_COUNT ||
      this.sector < 1 ||
      this.sector > DISK_SECTORS_PER_TRACK
    ) {
      return undefined;
    }
    return (this.track * DISK_SECTORS_PER_TRACK + (this.sector - 1)) * DISK_SECTOR_SIZE;
  }

  // ---- ホストの側 ----

  /**
   * ドライブ `drive` のディスクを入れ替える（`bytes` の写しを持つ）。
   *
   * 「入れ替わった」の印が立ち、版の番号が 1 つ進む。印の変化は届ける（巻き戻る）が、ディスクの
   * 中身は巻き戻らない。履歴の過去の位置では呼ばないこと（ほかのホストの入力と同じ）。
   *
   * @throws `drive` が 0・1 でない、`bytes` の長さが `DISK_MEDIUM_SIZE` でない場合（何も変わらない）。
   */
  setMedium(drive: number, bytes: Uint8Array): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.setMediumNow(drive, bytes);
    } else {
      entries.setMedium(drive, bytes);
    }
  }

  /** `setMedium` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private setMediumNow(drive: number, bytes: Uint8Array): void {
    assertValidDrive(drive);
    if (bytes.length !== DISK_MEDIUM_SIZE) {
      throw new RangeError(`Disk image must be ${DISK_MEDIUM_SIZE} bytes: ${bytes.length}`);
    }
    if (this.core.entries === undefined) {
      // 単体で作ったディスク（門は、いつも開いている）は、Stage 4a の前と同じ（渡された並びを、
      // 読みながら、そのまま置く）。
      this.mediumOf(drive).set(bytes);
    } else {
      // 門に従うディスク: 先に写しを取り（読むときに、呼び出し元のコードが動きうる）、門は、
      // その後（状態を変える直前）に確かめる。置くのは、写しだけ。
      const copy = new Uint8Array(DISK_MEDIUM_SIZE);
      copy.set(bytes);
      this.core.gate.assertOpen('DiskController.setMedium');
      this.mediumOf(drive).set(copy);
    }
    this.versions[drive] = (this.versions[drive] ?? 0) + 1;

    const wasChanged = this.changed[drive] === true;
    this.changed[drive] = true;
    if (!wasChanged) {
      const listener = this.core.listener;
      if (listener !== undefined) {
        Reflect.apply(listener, this, [
          {
            undo: () => {
              this.changed[drive] = false;
            },
            redo: () => {
              this.changed[drive] = true;
            },
          },
        ]);
      }
    }
  }

  /**
   * ドライブ `drive` のディスクの中身の写し（いつも最新の中身。履歴の位置によらない）。
   *
   * @throws `drive` が 0・1 でない場合。
   */
  readMedium(drive: number): Uint8Array {
    assertValidDrive(drive);
    return this.mediumOf(drive).slice();
  }

  /**
   * ドライブ `drive` のディスクの版の番号。中身が変わりうる操作（書くコマンド・`setMedium`）のたびに進む。
   *
   * @throws `drive` が 0・1 でない場合。
   */
  mediumVersion(drive: number): number {
    assertValidDrive(drive);
    return this.versions[drive] ?? 0;
  }

  /** セクタのバッファの写し（128 バイト）。 */
  peekBuffer(): Uint8Array {
    return this.buffer.slice();
  }

  /**
   * レジスタ・ステータス・位置・バッファ・「入れ替わった」の印を、電源を入れたときの状態に戻す。
   * ディスクの中身と版の番号は変えない（ディスクは、人が入れ替えるまで変わらない）。
   */
  reset(): void {
    // 門に従うデバイスは、本物のインスタンスで動かす（S4a-3 (c)）。
    const entries = this.core.entries;
    if (entries === undefined) {
      this.resetNow();
    } else {
      entries.reset();
    }
  }

  /** `reset` の中身（受け手は、単体で作ったデバイスか、門に従うデバイスの本物のインスタンス）。 */
  private resetNow(): void {
    this.core.gate.assertOpen('DiskController.reset');
    this.resetState();
  }

  private resetState(): void {
    this.drive = 0;
    this.track = 0;
    this.sector = INITIAL_SECTOR;
    this.error = false;
    this.position = 0;
    this.buffer = new Uint8Array(DISK_SECTOR_SIZE);
    this.changed.fill(false);
  }

  getState(): DiskControllerState {
    return {
      drive: this.drive,
      track: this.track,
      sector: this.sector,
      status: this.status,
      position: this.position,
      mediumVersions: [...this.versions],
    };
  }

  private mediumOf(drive: number): Uint8Array {
    const medium = this.media[drive];
    if (medium === undefined) {
      throw new RangeError(`Disk drive must be 0 or 1: ${drive}`);
    }
    return medium;
  }
}

interface CommandRegisters {
  readonly error: boolean;
  readonly position: number;
  readonly changed: boolean;
}

function assertValidDrive(drive: number): void {
  if (!Number.isInteger(drive) || drive < 0 || drive >= DISK_DRIVE_COUNT) {
    throw new RangeError(`Disk drive must be 0 or 1: ${drive}`);
  }
}
