// Z80 Lens DOS（os/cpm/）: BIOS のディスクの入口と、ディスクの形の表（docs/architecture.md S3b-6）。
// OS 自身は C 向けの関数を使うが、BIOS をじかに呼ぶプログラムのために、CP/M 2.2 のレジスタの決まりで置いてある。

import { describe, expect, it } from 'vitest';
import {
  DISK_MEDIUM_SIZE,
  DISK_SECTORS_PER_TRACK as DEVICE_SECTORS_PER_TRACK,
  DISK_SECTOR_SIZE,
} from '../../src/core';
import {
  DISK_BLOCK_COUNT,
  DISK_BLOCK_SIZE,
  DISK_DIRECTORY_BLOCKS,
  DISK_DIRECTORY_ENTRIES,
  DISK_RESERVED_TRACKS,
  DISK_SECTORS_PER_TRACK,
  DISK_SKEW_TABLE,
} from '../../src/disk';
import { Machine, OS_BASE, OS_DATA, OS_ENTRY, assembleCom, readSymbols, symbol } from './machine';

/** BIOS の入口の番号（並びの順。0 = コールドブート）。 */
const BIOS = {
  list: 5,
  punch: 6,
  reader: 7,
  home: 8,
  seldsk: 9,
  settrk: 10,
  setsec: 11,
  setdma: 12,
  read: 13,
  write: 14,
  listst: 15,
  sectran: 16,
} as const;

/** BIOS の入口の番地を、アセンブリに書く形（16 進）で。 */
function entry(name: keyof typeof BIOS): string {
  return `0x${(OS_ENTRY + BIOS[name] * 3).toString(16).toUpperCase()}`;
}

function booted(): Machine {
  const machine = new Machine();
  machine.run();
  return machine;
}

/** セクタごとに違う中身のディスク（先頭の 2 バイトがトラックとセクタ、残りは位置から決まる値）。 */
function patternMedium(seed: number): Uint8Array {
  const bytes = new Uint8Array(DISK_MEDIUM_SIZE);
  for (let offset = 0; offset < bytes.length; offset++) {
    const sectorIndex = Math.floor(offset / DISK_SECTOR_SIZE);
    const inside = offset % DISK_SECTOR_SIZE;
    const track = Math.floor(sectorIndex / DEVICE_SECTORS_PER_TRACK);
    const sector = (sectorIndex % DEVICE_SECTORS_PER_TRACK) + 1;
    bytes[offset] = inside === 0 ? track : inside === 1 ? sector : (seed + sectorIndex * 7 + inside) & 0xFF;
  }
  return bytes;
}

function sectorOffset(track: number, sector: number): number {
  return (track * DEVICE_SECTORS_PER_TRACK + (sector - 1)) * DISK_SECTOR_SIZE;
}

describe('BIOS: ドライブを選ぶ（SELDSK）と、ディスクの表', () => {
  it('A: と B: は、表（DPH）の番地を HL に返す。無いドライブは 0 を返し、選んだドライブは変わらない', async () => {
    const program = await assembleCom(`
        LD   C,1
        CALL ${entry('seldsk')}
        LD   (0x0202),HL
        LD   C,0
        CALL ${entry('seldsk')}
        LD   (0x0200),HL
        LD   C,2
        CALL ${entry('seldsk')}
        LD   (0x0204),HL
        LD   C,0xFF
        CALL ${entry('seldsk')}
        LD   (0x0206),HL
        RET
`);
    const machine = booted();
    machine.disk.write(0x30, 1);
    expect(machine.exec(program)).toBe('\r\nA>');
    const a = machine.word(0x0200);
    const b = machine.word(0x0202);
    expect(a).toBeGreaterThanOrEqual(OS_BASE);
    expect(a).toBeLessThan(OS_DATA);
    expect(b).toBe(a + 16);
    expect(machine.word(0x0204)).toBe(0);
    expect(machine.word(0x0206)).toBe(0);
    // 最後に選べたのは A:（無いドライブでは、デバイスに書かない）。
    expect(machine.disk.getState().drive).toBe(0);
  });

  it('B: を選ぶと、デバイスのドライブが 1 になる', async () => {
    const program = await assembleCom(`
        LD   C,1
        CALL ${entry('seldsk')}
        RET
`);
    const machine = booted();
    machine.exec(program);
    expect(machine.disk.getState().drive).toBe(1);
  });

  /** A: と B: の表（DPH）の番地。 */
  async function tables(machine: Machine): Promise<readonly [number, number]> {
    const program = await assembleCom(`
        LD   C,1
        CALL ${entry('seldsk')}
        LD   (0x0202),HL
        LD   C,0
        CALL ${entry('seldsk')}
        LD   (0x0200),HL
        RET
`);
    machine.exec(program);
    return [machine.word(0x0200), machine.word(0x0202)];
  }

  it('表（DPH）は、入れ替えの表・作業の 3 語・ディレクトリの置き場・形の表・検査の場所・割り当ての場所', async () => {
    const machine = booted();
    const symbols = readSymbols();
    const [a, b] = await tables(machine);
    const end = OS_DATA + symbol(symbols, 'l__DATA');
    const words = (address: number): number[] => Array.from({ length: 8 }, (_, index) => machine.word(address + index * 2));
    const dphA = words(a);
    const dphB = words(b);
    for (const dph of [dphA, dphB]) {
      expect(dph[0]).toBe(symbol(symbols, '_skew_table'));
      expect(dph.slice(1, 4)).toEqual([0, 0, 0]);
      // 置き場は、どれも変数の領域の中。
      for (const index of [4, 6, 7]) {
        expect(dph[index]).toBeGreaterThanOrEqual(OS_DATA);
        expect(dph[index]).toBeLessThan(end);
      }
    }
    // ディレクトリの置き場と、形の表は、2 つのドライブで同じ。検査と割り当ての場所は、ドライブごと。
    expect(dphB[4]).toBe(dphA[4]);
    expect(dphB[5]).toBe(dphA[5]);
    expect((dphB[6] ?? 0) - (dphA[6] ?? 0)).toBe(16);
    expect((dphB[7] ?? 0) - (dphA[7] ?? 0)).toBe(Math.ceil(DISK_BLOCK_COUNT / 8));
    // 置き場は重ならない（ディレクトリ 128、検査 16 × 2、割り当て 31 × 2）。
    const areas = [
      { start: dphA[4] ?? 0, length: 128 },
      { start: dphA[6] ?? 0, length: 16 },
      { start: dphB[6] ?? 0, length: 16 },
      { start: dphA[7] ?? 0, length: 31 },
      { start: dphB[7] ?? 0, length: 31 },
    ].sort((left, right) => left.start - right.start);
    for (let index = 1; index < areas.length; index++) {
      const before = areas[index - 1];
      expect((before?.start ?? 0) + (before?.length ?? 0)).toBeLessThanOrEqual(areas[index]?.start ?? 0);
    }
    const last = areas[areas.length - 1];
    expect((last?.start ?? 0) + (last?.length ?? 0)).toBeLessThanOrEqual(end);
    // ディレクトリの置き場と割り当ての場所は、BDOS のファイルの機能が使う変数（C の側にある）。
    expect(dphA[4]).toBe(symbol(symbols, '_dir_buffer'));
    expect(dphA[7]).toBe(symbol(symbols, '_allocation'));
    // 置き場の中に、ほかの変数（記号の一覧にある、C の変数）が入っていない。
    const variables = [...symbols].filter(
      ([name, address]) => name.startsWith('_') && name !== '_dir_buffer' && name !== '_allocation' && address >= OS_DATA && address < end,
    );
    expect(variables.length).toBeGreaterThan(0);
    for (const [name, address] of variables) {
      const inside = areas.some((area) => address >= area.start && address < area.start + area.length);
      expect(inside, name).toBe(false);
    }
  });

  it('形の表（DPB）は、src/disk の形と同じ（8 インチ・片面・単密度。CP/M 2.2 の並び）', async () => {
    const machine = booted();
    const [a] = await tables(machine);
    const dpb = machine.word(a + 10);
    expect(dpb).toBeGreaterThanOrEqual(OS_BASE);
    expect(dpb).toBeLessThan(OS_DATA);
    const recordsPerBlock = DISK_BLOCK_SIZE / 128;
    // SPT（語）
    expect(machine.word(dpb)).toBe(DISK_SECTORS_PER_TRACK);
    // BSH・BLM・EXM
    expect(machine.peek(dpb + 2, 3)).toEqual([Math.log2(recordsPerBlock), recordsPerBlock - 1, 0]);
    // DSM・DRM（語）
    expect(machine.word(dpb + 5)).toBe(DISK_BLOCK_COUNT - 1);
    expect(machine.word(dpb + 7)).toBe(DISK_DIRECTORY_ENTRIES - 1);
    // AL0・AL1: ディレクトリのブロックのビット（上の桁から）。
    const directoryBits = (0xFFFF << (16 - DISK_DIRECTORY_BLOCKS)) & 0xFFFF;
    expect(machine.peek(dpb + 9, 2)).toEqual([directoryBits >> 8, directoryBits & 0xFF]);
    // CKS・OFF（語）
    expect(machine.word(dpb + 11)).toBe(DISK_DIRECTORY_ENTRIES / 4);
    expect(machine.word(dpb + 13)).toBe(DISK_RESERVED_TRACKS);
  });

  it('入れ替えの表は、src/disk のスキューの表と同じ。SECTRAN は、その表を引く', async () => {
    const machine = booted();
    const skew = symbol(readSymbols(), '_skew_table');
    expect(machine.peek(skew, DISK_SECTORS_PER_TRACK)).toEqual([...DISK_SKEW_TABLE]);
    // 26 個のすべてを、SECTRAN で引いて 0x0300 から並べる。
    const program = await assembleCom(`
        LD   C,0
        CALL ${entry('seldsk')}
        LD   E,(HL)
        INC  HL
        LD   D,(HL)
        LD   (TABLE),DE
        LD   IX,0x0300
        LD   BC,0
NEXT:   PUSH BC
        LD   DE,(TABLE)
        CALL ${entry('sectran')}
        LD   (IX+0),L
        LD   (IX+1),H
        INC  IX
        INC  IX
        POP  BC
        INC  C
        LD   A,C
        CP   26
        JR   NZ,NEXT
        RET
TABLE:  DW   0
`);
    machine.exec(program);
    const translated = Array.from({ length: DISK_SECTORS_PER_TRACK }, (_, index) => machine.word(0x0300 + index * 2));
    expect(translated).toEqual([...DISK_SKEW_TABLE]);
  });
});

describe('BIOS: セクタの読み書き', () => {
  it('SETTRK・SETSEC・SETDMA で選んだセクタを、READ で読む（A = 0）', async () => {
    const program = await assembleCom(`
        LD   C,1
        CALL ${entry('seldsk')}
        LD   C,5
        CALL ${entry('settrk')}
        LD   C,7
        CALL ${entry('setsec')}
        LD   BC,0x0300
        CALL ${entry('setdma')}
        LD   A,0x55
        CALL ${entry('read')}
        LD   (0x0200),A
        LD   C,0
        CALL ${entry('seldsk')}
        LD   C,76
        CALL ${entry('settrk')}
        LD   C,26
        CALL ${entry('setsec')}
        LD   BC,0x0400
        CALL ${entry('setdma')}
        CALL ${entry('read')}
        LD   (0x0201),A
        RET
`);
    const machine = booted();
    const a = patternMedium(0x11);
    const b = patternMedium(0x77);
    machine.disk.setMedium(0, a);
    machine.disk.setMedium(1, b);
    machine.board.memory.load(0x02FF, new Uint8Array(0x202).fill(0xEE));
    expect(machine.exec(program)).toBe('\r\nA>');
    expect(machine.peek(0x0200, 2)).toEqual([0, 0]);
    expect(machine.peek(0x0300, 128)).toEqual(Array.from(b.subarray(sectorOffset(5, 7), sectorOffset(5, 7) + 128)));
    expect(machine.peek(0x0400, 128)).toEqual(Array.from(a.subarray(sectorOffset(76, 26), sectorOffset(76, 26) + 128)));
    // 128 バイトの外は、書かない。
    expect(machine.peek(0x02FF, 1)).toEqual([0xEE]);
    expect(machine.peek(0x0380, 0x80)).toEqual(Array.from({ length: 0x80 }, () => 0xEE));
    expect(machine.peek(0x0480, 1)).toEqual([0xEE]);
  });

  it('WRITE は、番地からの 128 バイトを、選んだセクタに書く（A = 0）。ほかのセクタは変わらない', async () => {
    const program = await assembleCom(`
        LD   C,0
        CALL ${entry('seldsk')}
        LD   C,3
        CALL ${entry('settrk')}
        LD   C,26
        CALL ${entry('setsec')}
        LD   BC,0x0300
        CALL ${entry('setdma')}
        LD   A,0x55
        CALL ${entry('write')}
        LD   (0x0200),A
        RET
`);
    const machine = booted();
    const before = patternMedium(0x21);
    machine.disk.setMedium(0, before);
    machine.disk.setMedium(1, before);
    const data = Array.from({ length: 128 }, (_, index) => (index * 3 + 1) & 0xFF);
    machine.board.memory.load(0x0300, data);
    machine.exec(program);
    expect(machine.peek(0x0200, 1)).toEqual([0]);
    const after = machine.disk.readMedium(0);
    const offset = sectorOffset(3, 26);
    expect(Array.from(after.subarray(offset, offset + 128))).toEqual(data);
    const expected = before.slice();
    expected.set(data, offset);
    expect(after).toEqual(expected);
    expect(machine.disk.readMedium(1)).toEqual(before);
    // メモリの側は変わらない。
    expect(machine.peek(0x0300, 128)).toEqual(data);
  });

  it('書いたセクタを、読み直せる（続けて 2 つのセクタを書いても、混ざらない）', async () => {
    const program = await assembleCom(`
        LD   C,1
        CALL ${entry('seldsk')}
        LD   C,2
        CALL ${entry('settrk')}
        LD   C,1
        CALL ${entry('setsec')}
        LD   BC,0x0300
        CALL ${entry('setdma')}
        CALL ${entry('write')}
        LD   C,2
        CALL ${entry('setsec')}
        LD   BC,0x0380
        CALL ${entry('setdma')}
        CALL ${entry('write')}
        LD   C,1
        CALL ${entry('setsec')}
        LD   BC,0x0400
        CALL ${entry('setdma')}
        CALL ${entry('read')}
        LD   C,2
        CALL ${entry('setsec')}
        LD   BC,0x0480
        CALL ${entry('setdma')}
        CALL ${entry('read')}
        RET
`);
    const machine = booted();
    const data = Array.from({ length: 256 }, (_, index) => (index * 5 + 9) & 0xFF);
    machine.board.memory.load(0x0300, data);
    machine.exec(program);
    expect(machine.peek(0x0400, 256)).toEqual(data);
  });

  it('WRITE は、データのポートの位置が途中でも、番地の先頭から 128 バイトを書く', async () => {
    // プログラムがデータのポートを 3 バイト読んで、位置を進めてある。
    const program = await assembleCom(`
        LD   C,0
        CALL ${entry('seldsk')}
        LD   C,2
        CALL ${entry('settrk')}
        LD   C,9
        CALL ${entry('setsec')}
        IN   A,(0x34)
        IN   A,(0x34)
        IN   A,(0x34)
        LD   BC,0x0300
        CALL ${entry('setdma')}
        CALL ${entry('write')}
        LD   (0x0200),A
        RET
`);
    const machine = booted();
    const data = Array.from({ length: 128 }, (_, index) => (index * 11 + 3) & 0xFF);
    machine.board.memory.load(0x0300, data);
    machine.exec(program);
    expect(machine.peek(0x0200, 1)).toEqual([0]);
    const offset = sectorOffset(2, 9);
    expect(Array.from(machine.disk.readMedium(0).subarray(offset, offset + 128))).toEqual(data);
  });

  it('HOME は、トラック 0 を選ぶ', async () => {
    const program = await assembleCom(`
        LD   C,0
        CALL ${entry('seldsk')}
        LD   C,9
        CALL ${entry('settrk')}
        LD   C,4
        CALL ${entry('setsec')}
        LD   C,0x55
        CALL ${entry('home')}
        LD   BC,0x0300
        CALL ${entry('setdma')}
        CALL ${entry('read')}
        RET
`);
    const machine = booted();
    const medium = patternMedium(0x05);
    machine.disk.setMedium(0, medium);
    machine.exec(program);
    expect(machine.disk.getState().track).toBe(0);
    expect(machine.peek(0x0300, 128)).toEqual(Array.from(medium.subarray(sectorOffset(0, 4), sectorOffset(0, 4) + 128)));
  });

  it.each([
    ['セクタ 0', 0, 0],
    ['セクタ 27', 0, 27],
    ['トラック 77', 77, 1],
  ])('無い場所（%s）の READ と WRITE は、A = 1 を返す。READ は番地の先を変えず、WRITE はディスクを変えない', async (_name, track, sector) => {
    const program = await assembleCom(`
        LD   C,0
        CALL ${entry('seldsk')}
        LD   C,${track}
        CALL ${entry('settrk')}
        LD   C,${sector}
        CALL ${entry('setsec')}
        LD   BC,0x0300
        CALL ${entry('setdma')}
        CALL ${entry('read')}
        LD   (0x0200),A
        CALL ${entry('write')}
        LD   (0x0201),A
        RET
`);
    const machine = booted();
    const medium = patternMedium(0x31);
    machine.disk.setMedium(0, medium);
    machine.board.memory.load(0x0300, new Uint8Array(128).fill(0xEE));
    machine.exec(program);
    expect(machine.peek(0x0200, 2)).toEqual([1, 1]);
    expect(machine.peek(0x0300, 128)).toEqual(Array.from({ length: 128 }, () => 0xEE));
    expect(machine.disk.readMedium(0)).toEqual(medium);
  });

  it('誤りの後でも、正しい場所を選び直せば読める', async () => {
    const program = await assembleCom(`
        LD   C,0
        CALL ${entry('seldsk')}
        LD   C,0
        CALL ${entry('settrk')}
        LD   C,0
        CALL ${entry('setsec')}
        LD   BC,0x0300
        CALL ${entry('setdma')}
        CALL ${entry('read')}
        LD   (0x0200),A
        LD   C,1
        CALL ${entry('setsec')}
        CALL ${entry('read')}
        LD   (0x0201),A
        RET
`);
    const machine = booted();
    const medium = patternMedium(0x41);
    machine.disk.setMedium(0, medium);
    machine.exec(program);
    expect(machine.peek(0x0200, 2)).toEqual([1, 0]);
    expect(machine.peek(0x0300, 128)).toEqual(Array.from(medium.subarray(0, 128)));
  });
});

describe('BIOS: 使わない装置の入口', () => {
  it('リストとパンチは何もしない。リーダーは 0x1A、リストの状態は 0 を返す', async () => {
    const program = await assembleCom(`
        LD   C,'x'
        CALL ${entry('list')}
        LD   C,'y'
        CALL ${entry('punch')}
        LD   A,0x55
        CALL ${entry('reader')}
        LD   (0x0200),A
        LD   A,0x55
        CALL ${entry('listst')}
        LD   (0x0201),A
        RET
`);
    const machine = booted();
    expect(machine.exec(program)).toBe('\r\nA>');
    expect(machine.peek(0x0200, 2)).toEqual([0x1A, 0x00]);
  });
});
