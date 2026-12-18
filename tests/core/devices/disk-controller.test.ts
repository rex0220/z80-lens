// 仮想ディスク（ポート 0x30〜0x34。Stage 3b。docs/architecture.md S3b-4）。

import { describe, expect, it } from 'vitest';
import {
  DISK_BLANK_BYTE,
  DISK_COMMAND_ACKNOWLEDGE_CHANGE,
  DISK_COMMAND_READ,
  DISK_COMMAND_REWIND,
  DISK_COMMAND_WRITE,
  DISK_DRIVE_COUNT,
  DISK_MEDIUM_SIZE,
  DISK_PORT_COUNT,
  DISK_SECTORS_PER_TRACK,
  DISK_SECTOR_SIZE,
  DISK_STATUS_CHANGED,
  DISK_STATUS_ERROR,
  DISK_TRACK_COUNT,
  DiskController,
  PORT_DISK_BASE,
  PORT_DISK_COMMAND,
  PORT_DISK_DATA,
  PORT_DISK_DRIVE,
  PORT_DISK_SECTOR,
  PORT_DISK_TRACK,
  PortIOBus,
} from '../../../src/core';
import type { DeviceChange } from '../../../src/core';

/** セクタの、ディスクの中の位置。 */
function offsetOf(track: number, sector: number): number {
  return (track * 26 + (sector - 1)) * 128;
}

/** 位置ごとに違う値で埋めたディスク（どのセクタを読んだかが、中身で分かる）。 */
function patterned(seed: number): Uint8Array {
  const bytes = new Uint8Array(DISK_MEDIUM_SIZE);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = (index * 7 + (index >> 7) * 13 + seed) & 0xFF;
  }
  return bytes;
}

function select(disk: DiskController, drive: number, track: number, sector: number): void {
  disk.write(PORT_DISK_DRIVE, drive);
  disk.write(PORT_DISK_TRACK, track);
  disk.write(PORT_DISK_SECTOR, sector);
}

function readSector(disk: DiskController): number[] {
  return Array.from({ length: DISK_SECTOR_SIZE }, () => disk.read(PORT_DISK_DATA));
}

/** 変化を集める届け先。 */
function collect(disk: DiskController): DeviceChange[] {
  const changes: DeviceChange[] = [];
  disk.changeListener = (change) => {
    changes.push(change);
  };
  return changes;
}

/** デバイスの、巻き戻る状態のすべて（レジスタ・ステータス・位置・バッファ。ディスクの中身と版の番号は除く）。 */
function visible(disk: DiskController): unknown {
  const { mediumVersions: _versions, ...registers } = disk.getState();
  return { registers, buffer: [...disk.peekBuffer()] };
}

describe('DiskController: 形とポート', () => {
  it('形は 77 トラック × 26 セクタ × 128 バイト、ドライブは 2 つ', () => {
    expect([DISK_TRACK_COUNT, DISK_SECTORS_PER_TRACK, DISK_SECTOR_SIZE, DISK_DRIVE_COUNT]).toEqual([77, 26, 128, 2]);
    expect(DISK_MEDIUM_SIZE).toBe(256_256);
    expect(DISK_BLANK_BYTE).toBe(0xE5);
  });

  it('既定のポートは 0x30〜0x34（ドライブ・トラック・セクタ・コマンド／ステータス・データ）', () => {
    const disk = new DiskController();
    expect(disk.ports).toEqual([0x30, 0x31, 0x32, 0x33, 0x34]);
    expect(Object.isFrozen(disk.ports)).toBe(true);
    expect([PORT_DISK_BASE, PORT_DISK_DRIVE, PORT_DISK_TRACK, PORT_DISK_SECTOR, PORT_DISK_COMMAND, PORT_DISK_DATA]).toEqual([
      0x30, 0x30, 0x31, 0x32, 0x33, 0x34,
    ]);
    expect(DISK_PORT_COUNT).toBe(5);
  });

  it('コマンドとステータスの値', () => {
    expect([DISK_COMMAND_REWIND, DISK_COMMAND_READ, DISK_COMMAND_WRITE, DISK_COMMAND_ACKNOWLEDGE_CHANGE]).toEqual([
      0x00, 0x01, 0x02, 0x03,
    ]);
    expect([DISK_STATUS_ERROR, DISK_STATUS_CHANGED]).toEqual([0x01, 0x80]);
  });

  it('先頭のポートを替えられる。5 つが 0xFF までに収まらなければ断る', () => {
    const disk = new DiskController({ basePort: 0x40 });
    expect(disk.ports).toEqual([0x40, 0x41, 0x42, 0x43, 0x44]);
    disk.write(0x41, 5);
    expect(disk.read(0x41)).toBe(5);
    expect(disk.getState().track).toBe(5);
    expect(new DiskController({ basePort: 0xFB }).ports).toEqual([0xFB, 0xFC, 0xFD, 0xFE, 0xFF]);
    for (const basePort of [-1, 0xFC, 0x100, 1.5, Number.NaN]) {
      expect(() => new DiskController({ basePort })).toThrow(RangeError);
    }
  });

  it('バスにつなぐと、5 つのポートで読み書きできる', () => {
    const disk = new DiskController();
    const io = new PortIOBus();
    io.attach(disk.ports, disk);
    io.write(0x30, 1);
    io.write(0x31, 76);
    io.write(0x32, 26);
    expect([io.read(0x30), io.read(0x31), io.read(0x32)]).toEqual([1, 76, 26]);
    expect(io.read(0x35)).toBe(0xFF);
  });

  it('作ったときは、どちらのドライブも空（0xE5）で、レジスタは ドライブ 0・トラック 0・セクタ 1', () => {
    const disk = new DiskController();
    expect(disk.getState()).toEqual({
      drive: 0,
      track: 0,
      sector: 1,
      status: 0x00,
      position: 0,
      mediumVersions: [0, 0],
    });
    for (const drive of [0, 1]) {
      const medium = disk.readMedium(drive);
      expect(medium).toHaveLength(256_256);
      expect(medium.every((byte) => byte === 0xE5)).toBe(true);
    }
    expect([...disk.peekBuffer()]).toEqual(new Array<number>(128).fill(0x00));
  });
});

describe('DiskController: レジスタ', () => {
  it('ドライブ・トラック・セクタは、書いた値をそのまま読める（範囲の外の値も）', () => {
    const disk = new DiskController();
    select(disk, 0xFF, 200, 0);
    expect([disk.read(PORT_DISK_DRIVE), disk.read(PORT_DISK_TRACK), disk.read(PORT_DISK_SECTOR)]).toEqual([0xFF, 200, 0]);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);
  });

  it('書く値は下位 8bit', () => {
    const disk = new DiskController();
    disk.write(PORT_DISK_TRACK, 0x105);
    expect(disk.read(PORT_DISK_TRACK)).toBe(0x05);
  });
});

describe('DiskController: 読む', () => {
  it('選んだセクタを、データのポートで先頭から 128 バイト読める', () => {
    const disk = new DiskController();
    const medium = patterned(1);
    disk.setMedium(0, medium);
    for (const [track, sector] of [
      [0, 1],
      [0, 26],
      [1, 1],
      [2, 7],
      [76, 26],
    ] as const) {
      select(disk, 0, track, sector);
      disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
      expect(disk.read(PORT_DISK_COMMAND) & DISK_STATUS_ERROR).toBe(0);
      const at = offsetOf(track, sector);
      expect(readSector(disk)).toEqual([...medium.subarray(at, at + 128)]);
    }
  });

  it('最後のセクタは、ディスクの最後の 128 バイト', () => {
    expect(offsetOf(76, 26) + 128).toBe(DISK_MEDIUM_SIZE);
  });

  it('ドライブごとに別のディスク', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    disk.setMedium(1, patterned(2));
    select(disk, 1, 3, 4);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    const at = offsetOf(3, 4);
    expect(readSector(disk)).toEqual([...patterned(2).subarray(at, at + 128)]);
  });

  it('位置は 1 つずつ進み、128 で先頭へ戻る', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    select(disk, 0, 0, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    const first = readSector(disk);
    expect(disk.getState().position).toBe(0);
    expect(disk.read(PORT_DISK_DATA)).toBe(first[0]);
    expect(disk.getState().position).toBe(1);
    for (let count = 0; count < 126; count++) {
      disk.read(PORT_DISK_DATA);
    }
    expect(disk.getState().position).toBe(127);
    expect(disk.read(PORT_DISK_DATA)).toBe(first[127]);
    expect(disk.getState().position).toBe(0);
  });

  it('読むコマンドと「位置を先頭へ」のコマンドは、位置を先頭へ戻す', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    select(disk, 0, 0, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    disk.read(PORT_DISK_DATA);
    disk.read(PORT_DISK_DATA);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_REWIND);
    expect(disk.getState().position).toBe(0);
    disk.read(PORT_DISK_DATA);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    expect(disk.getState().position).toBe(0);
  });

  it.each([
    ['ドライブ 2', 2, 0, 1],
    ['ドライブ 0xFF', 0xFF, 0, 1],
    ['トラック 77', 0, 77, 1],
    ['セクタ 0', 0, 0, 0],
    ['セクタ 27', 0, 0, 27],
  ] as const)('範囲の外（%s）は誤り。バッファは変わらず、位置は先頭へ', (_name, drive, track, sector) => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    select(disk, 0, 5, 5);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    const before = [...disk.peekBuffer()];
    disk.read(PORT_DISK_DATA);

    select(disk, drive, track, sector);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    expect(disk.read(PORT_DISK_COMMAND) & DISK_STATUS_ERROR).toBe(DISK_STATUS_ERROR);
    expect([...disk.peekBuffer()]).toEqual(before);
    expect(disk.getState().position).toBe(0);
  });

  it('誤りの印は、次の正しいコマンドで消える', () => {
    const disk = new DiskController();
    select(disk, 0, 77, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_ERROR);
    disk.write(PORT_DISK_TRACK, 76);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_ERROR); // レジスタを書いただけでは消えない
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);

    disk.write(PORT_DISK_COMMAND, 0x7F);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_ERROR);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_REWIND);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);
  });

  it.each([0x04, 0x10, 0x80, 0xFF])('知らないコマンド 0x%s は誤りで、ほかは何も変わらない', (command) => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    select(disk, 0, 1, 2);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    disk.read(PORT_DISK_DATA);
    const medium = disk.readMedium(0);
    const before = disk.getState();
    const buffer = [...disk.peekBuffer()];
    expect(before.status).toBe(DISK_STATUS_CHANGED);

    disk.write(PORT_DISK_COMMAND, command);
    expect(disk.getState()).toEqual({ ...before, status: DISK_STATUS_ERROR | DISK_STATUS_CHANGED });
    expect(disk.getState().position).toBe(1);
    expect([...disk.peekBuffer()]).toEqual(buffer);
    expect(disk.readMedium(0)).toEqual(medium);
  });
});

describe('DiskController: 書く', () => {
  it('データのポートで埋めたバッファを、選んだセクタへ書く（ほかのセクタは変わらない）', () => {
    const disk = new DiskController();
    select(disk, 1, 10, 3);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_REWIND);
    for (let index = 0; index < 128; index++) {
      disk.write(PORT_DISK_DATA, index ^ 0x5A);
    }
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);
    expect(disk.getState().position).toBe(0);

    const expected = new Uint8Array(DISK_MEDIUM_SIZE).fill(0xE5);
    for (let index = 0; index < 128; index++) {
      expected[offsetOf(10, 3) + index] = index ^ 0x5A;
    }
    expect(disk.readMedium(1)).toEqual(expected);
    expect(disk.readMedium(0).every((byte) => byte === 0xE5)).toBe(true);
    expect(disk.getState().mediumVersions).toEqual([0, 1]);
  });

  it('書いたセクタを読み戻せる', () => {
    const disk = new DiskController();
    select(disk, 0, 76, 26);
    for (let index = 0; index < 128; index++) {
      disk.write(PORT_DISK_DATA, 255 - index);
    }
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    select(disk, 0, 0, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    expect(readSector(disk)).toEqual(new Array<number>(128).fill(0xE5));
    select(disk, 0, 76, 26);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    expect(readSector(disk)).toEqual(Array.from({ length: 128 }, (_, index) => 255 - index));
  });

  it('読んだセクタの一部だけを書き換えて、書き戻せる', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(3));
    select(disk, 0, 2, 2);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    disk.read(PORT_DISK_DATA);
    disk.write(PORT_DISK_DATA, 0xAA); // 位置 1
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    const expected = patterned(3);
    expected[offsetOf(2, 2) + 1] = 0xAA;
    expect(disk.readMedium(0)).toEqual(expected);
  });

  it.each([
    ['ドライブ 2', 2, 0, 1],
    ['トラック 77', 0, 77, 1],
    ['セクタ 0', 0, 0, 0],
    ['セクタ 27', 1, 0, 27],
  ] as const)('範囲の外（%s）は誤り。ディスクもバッファも変わらない', (_name, drive, track, sector) => {
    const disk = new DiskController();
    const filled = Array.from({ length: 128 }, (_, index) => (index * 17 + 0x53) & 0xFF);
    for (const byte of filled) {
      disk.write(PORT_DISK_DATA, byte);
    }
    disk.read(PORT_DISK_DATA); // 位置を 1 にしておく（誤りでも、位置は 0 に戻る）
    select(disk, drive, track, sector);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    expect(disk.read(PORT_DISK_COMMAND) & DISK_STATUS_ERROR).toBe(DISK_STATUS_ERROR);
    expect(disk.getState().position).toBe(0);
    expect(Array.from(disk.peekBuffer())).toEqual(filled);
    expect(disk.getState().mediumVersions).toEqual([0, 0]);
    for (const each of [0, 1]) {
      expect(disk.readMedium(each).every((byte) => byte === 0xE5)).toBe(true);
    }
    // バッファを入れ直さずに、正しい場所へ書ける。
    select(disk, 0, 76, 26);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    expect(disk.read(PORT_DISK_COMMAND) & DISK_STATUS_ERROR).toBe(0);
    expect(Array.from(disk.readMedium(0).subarray(-128))).toEqual(filled);
  });
});

describe('DiskController: ホストの側', () => {
  it('setMedium は写しを持つ（渡した配列を後で変えても、ディスクは変わらない）', () => {
    const disk = new DiskController();
    const bytes = patterned(1);
    disk.setMedium(0, bytes);
    bytes.fill(0x00);
    expect(disk.readMedium(0)).toEqual(patterned(1));
  });

  it('readMedium も写しを返す', () => {
    const disk = new DiskController();
    disk.readMedium(0).fill(0x00);
    expect(disk.readMedium(0).every((byte) => byte === 0xE5)).toBe(true);
    disk.peekBuffer().fill(0x77);
    expect(disk.peekBuffer().every((byte) => byte === 0x00)).toBe(true);
  });

  it('大きさが違うディスクと、無いドライブは断る（何も変わらない）', () => {
    const disk = new DiskController();
    for (const length of [0, DISK_MEDIUM_SIZE - 1, DISK_MEDIUM_SIZE + 1]) {
      expect(() => {
        disk.setMedium(0, new Uint8Array(length));
      }).toThrow(RangeError);
    }
    for (const drive of [-1, 2, 0.5, Number.NaN]) {
      expect(() => {
        disk.setMedium(drive, new Uint8Array(DISK_MEDIUM_SIZE));
      }).toThrow(RangeError);
      expect(() => disk.readMedium(drive)).toThrow(RangeError);
      expect(() => disk.mediumVersion(drive)).toThrow(RangeError);
    }
    expect(disk.getState()).toEqual(new DiskController().getState());
    expect(disk.readMedium(0).every((byte) => byte === 0xE5)).toBe(true);
  });

  it('入れ替えると、そのドライブの「入れ替わった」の印が立ち、版の番号が進む', () => {
    const disk = new DiskController();
    disk.setMedium(1, patterned(1));
    expect(disk.mediumVersion(0)).toBe(0);
    expect(disk.mediumVersion(1)).toBe(1);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00); // 選んでいるのはドライブ 0
    disk.write(PORT_DISK_DRIVE, 1);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_CHANGED);
    disk.setMedium(1, patterned(2));
    expect(disk.mediumVersion(1)).toBe(2);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_CHANGED);
  });

  it('印は、選んだドライブのものだけを、コマンドで消す', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    disk.setMedium(1, patterned(2));
    disk.write(PORT_DISK_DRIVE, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_ACKNOWLEDGE_CHANGE);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);
    disk.write(PORT_DISK_DRIVE, 0);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_CHANGED);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_ACKNOWLEDGE_CHANGE);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);
  });

  it('読む・書くコマンドは、印を消さない。CPU の書き込みは、印を立てない', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_CHANGED);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_ACKNOWLEDGE_CHANGE);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);
  });

  it('無いドライブを選んで印を消すコマンドは、誤り。印は読めない（0）', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    disk.write(PORT_DISK_DRIVE, 2);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_ACKNOWLEDGE_CHANGE);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_ERROR);
    disk.write(PORT_DISK_DRIVE, 0);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(DISK_STATUS_ERROR | DISK_STATUS_CHANGED);
  });

  it('reset は、レジスタ・位置・バッファ・誤り・印を戻し、ディスクの中身と版の番号は変えない', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    select(disk, 0, 3, 3);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    disk.read(PORT_DISK_DATA);
    select(disk, 1, 99, 9);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    disk.reset();
    expect(disk.getState()).toEqual({
      drive: 0,
      track: 0,
      sector: 1,
      status: 0x00,
      position: 0,
      mediumVersions: [1, 0],
    });
    expect([...disk.peekBuffer()]).toEqual(new Array<number>(128).fill(0x00));
    expect(disk.readMedium(0)).toEqual(patterned(1));
  });
});

describe('DiskController: 変化（巻き戻し）', () => {
  /** 操作を 1 つずつ行い、変化を新しい順に戻すと 1 つ前の状態に、古い順にやり直すと後の状態になることを見る。 */
  function checkUndoRedo(disk: DiskController, operations: readonly (() => void)[]): DeviceChange[] {
    const changes = collect(disk);
    const states = [visible(disk)];
    const counts = [0];
    for (const operation of operations) {
      operation();
      states.push(visible(disk));
      counts.push(changes.length);
    }
    for (let index = operations.length; index > 0; index--) {
      for (let at = (counts[index] ?? 0) - 1; at >= (counts[index - 1] ?? 0); at--) {
        changes[at]?.undo();
      }
      expect(visible(disk)).toEqual(states[index - 1]);
    }
    for (let index = 1; index <= operations.length; index++) {
      for (let at = counts[index - 1] ?? 0; at < (counts[index] ?? 0); at++) {
        changes[at]?.redo();
      }
      expect(visible(disk)).toEqual(states[index]);
    }
    return changes;
  }

  it('届け先を途中から付けると、付けた後の変化だけが届き、戻すと付ける前の状態になる', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    select(disk, 0, 1, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
    disk.read(PORT_DISK_DATA);
    disk.write(PORT_DISK_DATA, 1);
    const before = visible(disk);
    const changes = collect(disk);
    expect(changes).toHaveLength(0);
    disk.write(PORT_DISK_DATA, 0x42);
    expect(changes).toHaveLength(1);
    const after = visible(disk);
    expect(after).not.toEqual(before);
    changes[0]?.undo();
    expect(visible(disk)).toEqual(before);
    changes[0]?.redo();
    expect(visible(disk)).toEqual(after);
    expect(changes).toHaveLength(1);
  });

  it('レジスタ・読む・データの読み書き・書く・位置を戻す、のどれも戻せて、やり直せる', () => {
    const disk = new DiskController();
    disk.setMedium(0, patterned(1));
    const before = disk.readMedium(0);
    const changes = checkUndoRedo(disk, [
      () => {
        disk.write(PORT_DISK_TRACK, 4);
      },
      () => {
        disk.write(PORT_DISK_SECTOR, 9);
      },
      () => {
        disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ);
      },
      () => disk.read(PORT_DISK_DATA),
      () => disk.read(PORT_DISK_DATA),
      () => {
        disk.write(PORT_DISK_DATA, 0xC3);
      },
      () => {
        disk.write(PORT_DISK_COMMAND, DISK_COMMAND_REWIND);
      },
      () => {
        disk.write(PORT_DISK_DATA, 0x3C);
      },
      () => {
        disk.write(PORT_DISK_DRIVE, 1);
      },
      () => {
        disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
      },
      () => {
        disk.write(PORT_DISK_TRACK, 77);
      },
      () => {
        disk.write(PORT_DISK_COMMAND, DISK_COMMAND_READ); // 誤り
      },
      () => {
        disk.write(PORT_DISK_COMMAND, 0x55); // 知らないコマンド（誤りのまま。位置は 0 のまま）
      },
    ]);
    // 操作 1 つにつき、変化は 1 つ（最後の「誤りのまま」は、何も変わらないので 0）。
    expect(changes).toHaveLength(12);
    // ディスクの中身は巻き戻らない: ドライブ 1 に書いたセクタは、戻した後も、やり直した後も、書いたまま。
    expect(disk.readMedium(0)).toEqual(before);
    const written = disk.readMedium(1).subarray(offsetOf(4, 9), offsetOf(4, 9) + 128);
    expect(written[0]).toBe(0x3C);
    expect(written[2]).toBe(0xC3);
  });

  it('書くコマンドを戻しても、ディスクは書いたままで、版の番号も戻らない', () => {
    const disk = new DiskController();
    const changes = collect(disk);
    disk.write(PORT_DISK_DATA, 0x99);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_WRITE);
    for (const change of [...changes].reverse()) {
      change.undo();
    }
    expect(disk.getState()).toEqual({ ...new DiskController().getState(), mediumVersions: [1, 0] });
    expect([...disk.peekBuffer()]).toEqual(new Array<number>(128).fill(0x00));
    expect(disk.readMedium(0)[0]).toBe(0x99);
  });

  it('同じ値をレジスタに書いても、変化を届けない', () => {
    const disk = new DiskController();
    const changes = collect(disk);
    disk.write(PORT_DISK_DRIVE, 0);
    disk.write(PORT_DISK_TRACK, 0);
    disk.write(PORT_DISK_SECTOR, 1);
    disk.write(PORT_DISK_COMMAND, DISK_COMMAND_REWIND);
    expect(changes).toHaveLength(0);
    expect(disk.read(PORT_DISK_DRIVE)).toBe(0);
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0);
    expect(changes).toHaveLength(0); // レジスタとステータスを読むのは、何も変えない
  });

  it('入れ替えの印と、印を消すコマンドも、戻せて、やり直せる（ディスクの中身は、入れ替えたまま）', () => {
    const disk = new DiskController();
    const changes = checkUndoRedo(disk, [
      () => {
        disk.setMedium(0, patterned(1));
      },
      () => {
        disk.setMedium(0, patterned(2)); // 印はもう立っているので、変化は無い
      },
      () => {
        disk.write(PORT_DISK_COMMAND, DISK_COMMAND_ACKNOWLEDGE_CHANGE);
      },
      () => {
        disk.setMedium(1, patterned(3));
      },
    ]);
    expect(changes).toHaveLength(3);
    for (const change of [...changes].reverse()) {
      change.undo();
    }
    expect(disk.read(PORT_DISK_COMMAND)).toBe(0x00);
    expect(disk.readMedium(0)).toEqual(patterned(2));
    expect(disk.readMedium(1)).toEqual(patterned(3));
  });

  it('reset は変化を届けない', () => {
    const disk = new DiskController();
    disk.write(PORT_DISK_TRACK, 3);
    const changes = collect(disk);
    disk.reset();
    expect(changes).toHaveLength(0);
  });
});
