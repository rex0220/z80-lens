// Z80 Lens DOS（os/cpm/）: BDOS のファイルの機能（15〜23）を、テストの中でアセンブルした小さなプログラムから
// 1 つずつ呼ぶ（docs/architecture.md S3b-6 の (d)）。ディスクは src/disk（TypeScript）で作り、OS（C）が書いた
// 結果も src/disk で読む: 別々に書いた 2 つが、同じ形として合うことを見る。

import { describe, expect, it } from 'vitest';
import { DISK_STATUS_CHANGED, runBatch } from '../../src/core';
import {
  DISK_BLOCK_COUNT,
  DISK_DIRECTORY_BLOCKS,
  DISK_DIRECTORY_ENTRIES,
  buildDisk,
  checkDiskImage,
  createBlankDisk,
  deleteFile,
  diskUsage,
  listFiles,
  readFile,
  recordOffset,
  writeFile,
} from '../../src/disk';
import { Machine, assembleCom, bytesOf, fcbName, readSymbols, symbol } from './machine';

/** ファイルに入れられるレコードの数（ブロック 241 個 × 8）。 */
const DISK_RECORDS = (DISK_BLOCK_COUNT - DISK_DIRECTORY_BLOCKS) * 8;

/** FCB の後ろの 20 バイト（ブロックの番号・次のレコード）の 0。`DS` は、プログラムのバイト列に入らないので、0 を書く。 */
const FCB_TAIL = `        DB   ${Array.from({ length: 20 }, () => '0').join(',')}\n`;

/** FCB（36 バイト。名前のほかは 0）を置く、アセンブリの行。 */
function fcb(label: string, name: string, drive = 0, extent = 0): string {
  return `${label}: DB   ${drive},"${fcbName(name)}",${extent},0,0,0\n${FCB_TAIL}`;
}

/** テストのレコード n の中身: 先頭の 2 バイトが n、残りは n の下位 8 ビット。 */
function record(n: number): number[] {
  return [n & 0xFF, n >> 8, ...Array.from({ length: 126 }, () => n & 0xFF)];
}

function records(count: number, first = 0): Uint8Array {
  return Uint8Array.from(Array.from({ length: count }, (_, index) => record(first + index)).flat());
}

/**
 * ファイルを作り、`count` レコード（中身は `record(n)`）を書いて、閉じるプログラム。
 * 結果: 0x0200 = 作るの戻り、0x0201 = 最後の書きの戻り（すべて書けたら 0）、0x0202 = 閉じるの戻り、
 * 0x0204 = 書けたレコードの数（語）。`make` が偽なら、作らずに開く（あるファイルに上書き）。
 */
function writer(name: string, count: number, options: { drive?: number; make?: boolean; close?: boolean } = {}): string {
  return `
COUNT:  EQU  ${count}
        LD   DE,FILE
        LD   C,${options.make === false ? 15 : 22}
        CALL BDOS
        LD   (0x0200),A
        INC  A
        JR   Z,FIN
NEXT:   LD   HL,(NUM)
        LD   DE,COUNT
        OR   A
        SBC  HL,DE
        JR   Z,CLOSE
        LD   HL,(NUM)
        LD   A,L
        LD   HL,0x0080
        LD   B,128
FILL:   LD   (HL),A
        INC  HL
        DJNZ FILL
        LD   HL,(NUM)
        LD   (0x0080),HL
        LD   DE,FILE
        LD   C,21
        CALL BDOS
        LD   (0x0201),A
        OR   A
        JR   NZ,CLOSE
        LD   HL,(NUM)
        INC  HL
        LD   (NUM),HL
        LD   (0x0204),HL
        JR   NEXT
CLOSE:  LD   DE,FILE
        LD   C,${options.close === false ? 12 : 16}
        CALL BDOS
        LD   (0x0202),A
FIN:    RET
NUM:    DW   0
${fcb('FILE', name, options.drive ?? 0)}`;
}

/**
 * ファイルを開き、終わりまで 0x1000 からのメモリに読むプログラム。
 * 結果: 0x0200 = 開くの戻り、0x0201 = 最後の読みの戻り、0x0204 = 読めたレコードの数（語）。
 */
function reader(name: string, drive = 0): string {
  return `
        LD   DE,FILE
        LD   C,15
        CALL BDOS
        LD   (0x0200),A
        INC  A
        JR   Z,FIN
NEXT:   LD   DE,(ADDR)
        LD   C,26
        CALL BDOS
        LD   DE,FILE
        LD   C,20
        CALL BDOS
        LD   (0x0201),A
        OR   A
        JR   NZ,FIN
        LD   HL,(NUM)
        INC  HL
        LD   (NUM),HL
        LD   (0x0204),HL
        LD   HL,(ADDR)
        LD   DE,128
        ADD  HL,DE
        LD   (ADDR),HL
        JR   NEXT
FIN:    RET
NUM:    DW   0
ADDR:   DW   0x1000
${fcb('FILE', name, drive)}`;
}

/**
 * FCB を 1 つ持ち、BDOS の機能を順に呼ぶプログラム。n 番目の戻りの A を 0x0200 + 2n に、B を 0x0201 + 2n に入れる。
 * FCB は 0x0300 に写してから使う（テストが、呼んだ後の FCB を読めるように）。
 */
function calls(functions: readonly number[], name: string, options: { drive?: number; extent?: number; second?: string } = {}): string {
  const steps = functions
    .map(
      (number, index) => `
        LD   DE,0x0300
        LD   C,${number}
        CALL BDOS
        LD   (${0x0200 + index * 2}),A
        LD   A,B
        LD   (${0x0201 + index * 2}),A`,
    )
    .join('');
  // 2 つ目の名前（機能 23 の新しい名前）は、FCB の 16 バイト目から。
  const second = options.second === undefined ? '' : `
        LD   HL,OTHER
        LD   DE,0x0310
        LD   BC,16
        LDIR`;
  return `
        LD   HL,FILE
        LD   DE,0x0300
        LD   BC,36
        LDIR${second}${steps}
        RET
OTHER:  DB   0,"${fcbName(options.second ?? '')}",0,0,0,0
${fcb('FILE', name, options.drive ?? 0, options.extent ?? 0)}`;
}

function booted(a?: Uint8Array, b?: Uint8Array): Machine {
  const machine = new Machine();
  if (a !== undefined) {
    machine.disk.setMedium(0, a);
  }
  if (b !== undefined) {
    machine.disk.setMedium(1, b);
  }
  machine.run();
  return machine;
}

function names(image: Uint8Array): string[] {
  return listFiles(image).map((file) => file.name);
}

/** 小さなファイル `count` 個（名前は F00.X、F01.X、…）。 */
function smallFiles(count: number): { name: string; data: Uint8Array }[] {
  return Array.from({ length: count }, (_, index) => ({ name: `F${String(index).padStart(2, '0')}.X`, data: bytesOf(`file ${index}`) }));
}

describe('作る（22）・書く（21）・閉じる（16）', () => {
  it.each([1, 8, 9, 127, 128, 129, 256, 257, 300])('%i レコードを書いたファイルを、src/disk が同じ中身として読む', async (count) => {
    const machine = booted(createBlankDisk());
    expect(machine.exec(await assembleCom(writer('OUT.DAT', count)))).toBe('\r\nA>');
    // 閉じるの戻りは、最後の件（16 KB ごとに 1 つ）の場所。
    expect(machine.peek(0x0200, 3)).toEqual([0, 0, (Math.ceil(count / 128) - 1) & 3]);
    expect(machine.word(0x0204)).toBe(count);
    const image = machine.disk.readMedium(0);
    expect(checkDiskImage(image)).toBeUndefined();
    expect(listFiles(image)).toEqual([{ name: 'OUT.DAT', size: count * 128, records: count }]);
    expect(readFile(image, 'OUT.DAT')).toEqual(records(count));
    expect(diskUsage(image)).toMatchObject({ usedBlocks: Math.ceil(count / 8), usedEntries: Math.ceil(count / 128) });
  });

  it.each([1, 128, 129, 300])('OS が書いたディスクは、src/disk が同じファイル（%i レコード）を書いたディスクと、1 バイトも違わない', async (count) => {
    const machine = booted(createBlankDisk());
    machine.exec(await assembleCom(writer('OUT.DAT', count)));
    const expected = writeFile(createBlankDisk(), 'OUT.DAT', records(count));
    expect(expected.ok && expected.image).toEqual(machine.disk.readMedium(0));
  });

  it('ほかのファイルがあるディスクに書いても、ほかのファイルは変わらない（空いているブロックと件を使う）', async () => {
    const files = [
      { name: 'ONE.TXT', data: records(20, 500) },
      { name: 'TWO.TXT', data: records(150, 600) },
    ];
    const before = buildDisk(files);
    const machine = booted(before);
    machine.exec(await assembleCom(writer('OUT.DAT', 40)));
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(['ONE.TXT', 'OUT.DAT', 'TWO.TXT']);
    for (const file of files) {
      expect(readFile(image, file.name)).toEqual(file.data);
    }
    expect(readFile(image, 'OUT.DAT')).toEqual(records(40));
    const expected = writeFile(before, 'OUT.DAT', records(40));
    expect(expected.ok && expected.image).toEqual(image);
  });

  it('消したファイルの空きを、番号の小さい方から使う（src/disk が同じ順に書いたものと同じ）', async () => {
    let expected = buildDisk([
      { name: 'ONE.TXT', data: records(20, 500) },
      { name: 'TWO.TXT', data: records(30, 600) },
      { name: 'THREE.TXT', data: records(10, 700) },
    ]);
    const machine = booted(expected);
    machine.line('ERA TWO.TXT');
    machine.exec(await assembleCom(writer('OUT.DAT', 60)));
    expected = deleteFile(expected, 'TWO.TXT') ?? expected;
    const written = writeFile(expected, 'OUT.DAT', records(60));
    const image = machine.disk.readMedium(0);
    expect(readFile(image, 'OUT.DAT')).toEqual(records(60));
    expect(readFile(image, 'ONE.TXT')).toEqual(records(20, 500));
    expect(readFile(image, 'THREE.TXT')).toEqual(records(10, 700));
    expect(written.ok && written.image).toEqual(image);
  });

  it('FCB のドライブ（1 = A:、2 = B:）のディスクに書く。今のドライブは替わらない', async () => {
    const machine = booted(createBlankDisk(), createBlankDisk());
    expect(machine.exec(await assembleCom(writer('ONB.DAT', 3, { drive: 2 })))).toBe('\r\nA>');
    expect(names(machine.disk.readMedium(0))).toEqual([]);
    expect(readFile(machine.disk.readMedium(1), 'ONB.DAT')).toEqual(records(3));
    machine.line('B:');
    machine.exec(await assembleCom(writer('ONA.DAT', 2, { drive: 1 })));
    expect(readFile(machine.disk.readMedium(0), 'ONA.DAT')).toEqual(records(2));
    expect(names(machine.disk.readMedium(1))).toEqual(['ONB.DAT']);
  });

  it.each([1, 2])('閉じなければ、書いたレコードは、ディレクトリに載らない（空のファイルが残る）。次のファイルは、同じブロックを使う（ドライブ %i）', async (drive) => {
    const machine = booted(createBlankDisk(), createBlankDisk());
    machine.exec(await assembleCom(writer('OPEN.DAT', 2, { drive, close: false })));
    expect(machine.word(0x0204)).toBe(2);
    expect(listFiles(machine.disk.readMedium(drive - 1))).toEqual([{ name: 'OPEN.DAT', size: 0, records: 0 }]);
    machine.exec(await assembleCom(writer('NEXT.DAT', 4, { drive })));
    const image = machine.disk.readMedium(drive - 1);
    expect(readFile(image, 'NEXT.DAT')).toEqual(records(4));
    expect(diskUsage(image)).toMatchObject({ usedBlocks: 1, usedEntries: 2 });
    // 使うのは、いちばん若いブロック（閉じなかったファイルが取っていたもの）: src/disk が書いたものと同じになる。
    const empty = writeFile(createBlankDisk(), 'OPEN.DAT', new Uint8Array(0));
    const expected = writeFile(empty.ok ? empty.image : createBlankDisk(), 'NEXT.DAT', records(4));
    expect(expected.ok && expected.image).toEqual(image);
    expect(names(machine.disk.readMedium(2 - drive))).toEqual([]);
  });

  it('16 KB を越えたところで、前の件（128 レコード）は、閉じなくてもディレクトリに載る', async () => {
    const machine = booted(createBlankDisk());
    machine.exec(await assembleCom(writer('OPEN.DAT', 130, { close: false })));
    expect(machine.word(0x0204)).toBe(130);
    const image = machine.disk.readMedium(0);
    expect(listFiles(image)).toEqual([{ name: 'OPEN.DAT', size: 128 * 128, records: 128 }]);
    expect(readFile(image, 'OPEN.DAT')).toEqual(records(128));
    expect(diskUsage(image)).toMatchObject({ usedBlocks: 16, usedEntries: 2 });
  });

  it('作るの戻りは、件の場所（4 件ごとのレコードの中の 0〜3）。FCB のレコードの数とブロックは 0 になり、ディスクの世代が付く', async () => {
    for (const existing of [0, 1, 3, 4, 6]) {
      const machine = booted(buildDisk(smallFiles(existing)));
      machine.board.memory.load(0x0300, new Uint8Array(36).fill(0xEE));
      machine.exec(await assembleCom(calls([22], 'NEW.DAT')));
      expect(machine.peek(0x0200, 2)).toEqual([existing & 3, 0]);
      // 13 バイト目は、ディスクの世代（起動してから入れ替えていないので 1）。14 バイト目は 0（閉じると、件に書く）。
      expect(machine.peek(0x0300, 32)).toEqual([0, ...Array.from(bytesOf('NEW     DAT')), 0, 1, 0, ...Array.from({ length: 17 }, () => 0)]);
      // 件には、その 2 バイトを書かない。
      const image = machine.disk.readMedium(0);
      const entry = recordOffset(existing >> 2) + (existing & 3) * 32;
      expect(Array.from(image.subarray(entry, entry + 16))).toEqual([0, ...Array.from(bytesOf('NEW     DAT')), 0, 0, 0, 0]);
      expect(names(machine.disk.readMedium(0))).toContain('NEW.DAT');
    }
  });

  it('名前に ? があるか、件の番号が範囲の外なら、作らない（0xFF）', async () => {
    const machine = booted(createBlankDisk());
    machine.exec(await assembleCom(calls([22], 'NEW?.DAT')));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    machine.exec(await assembleCom(calls([22], 'NEW.DA?')));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    machine.exec(await assembleCom(calls([22], '?EW.DAT')));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    machine.exec(await assembleCom(calls([22], 'NEW.DAT', { extent: 32 })));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    expect(machine.disk.readMedium(0)).toEqual(createBlankDisk());
  });

  it('ディレクトリがいっぱい（64 件）なら、作らない（0xFF）。ディスクは変わらない', async () => {
    const full = buildDisk(smallFiles(DISK_DIRECTORY_ENTRIES));
    const machine = booted(full);
    machine.exec(await assembleCom(calls([22], 'NEW.DAT')));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    expect(machine.disk.readMedium(0)).toEqual(full);
  });

  it('閉じるの戻りは、件の場所。件が無ければ（消された後など）0xFF', async () => {
    const machine = booted(buildDisk(smallFiles(5)));
    machine.exec(await assembleCom(calls([22, 16], 'NEW.DAT')));
    expect(machine.peek(0x0200, 4)).toEqual([1, 0, 1, 0]);
    machine.exec(await assembleCom(calls([16], 'NOTHING.DAT')));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
  });
});

describe('ディスクとディレクトリがいっぱい', () => {
  it('空のディスクには、1,928 レコード（241 KB）まで書ける。次の書きは 2 を返す。書けた分は、閉じれば残る', async () => {
    const machine = booted(createBlankDisk());
    expect(machine.exec(await assembleCom(writer('FULL.DAT', DISK_RECORDS + 10)))).toBe('\r\nA>');
    expect(machine.peek(0x0200, 3)).toEqual([0, 2, 3]);
    expect(machine.word(0x0204)).toBe(DISK_RECORDS);
    const image = machine.disk.readMedium(0);
    expect(listFiles(image)).toEqual([{ name: 'FULL.DAT', size: DISK_RECORDS * 128, records: DISK_RECORDS }]);
    expect(readFile(image, 'FULL.DAT')).toEqual(records(DISK_RECORDS));
    expect(diskUsage(image)).toMatchObject({ freeBlocks: 0, usedEntries: 16 });
    // いっぱいのままでは、新しいファイルに 1 レコードも書けない（作ることはできる）。
    machine.exec(await assembleCom(writer('MORE.DAT', 1)));
    expect(machine.peek(0x0200, 3)).toEqual([0, 2, 0]);
    // 消せば、また書ける。
    machine.line('ERA FULL.DAT');
    machine.exec(await assembleCom(writer('AGAIN.DAT', 9)));
    expect(machine.peek(0x0200, 3)).toEqual([0, 0, 0]);
    expect(readFile(machine.disk.readMedium(0), 'AGAIN.DAT')).toEqual(records(9));
  });

  it('ディレクトリに空きが無くて書けなかったときも、そこまでの 128 レコードは、閉じなくてもディレクトリに載る', async () => {
    const machine = booted(buildDisk(smallFiles(DISK_DIRECTORY_ENTRIES - 1)));
    machine.exec(await assembleCom(writer('LONG.DAT', 200, { close: false })));
    expect(machine.peek(0x0200, 2)).toEqual([3, 1]);
    expect(readFile(machine.disk.readMedium(0), 'LONG.DAT')).toEqual(records(128));
  });

  it('16 KB を越えるところで、ディレクトリに空きが無ければ、書きは 1 を返す。そこまでの 128 レコードは残る', async () => {
    const machine = booted(buildDisk(smallFiles(DISK_DIRECTORY_ENTRIES - 1)));
    machine.exec(await assembleCom(writer('LONG.DAT', 200)));
    expect(machine.peek(0x0200, 3)).toEqual([3, 1, 3]);
    expect(machine.word(0x0204)).toBe(128);
    const image = machine.disk.readMedium(0);
    expect(readFile(image, 'LONG.DAT')).toEqual(records(128));
    expect(readFile(image, 'F00.X')?.subarray(0, 6)).toEqual(bytesOf('file 0'));
    expect(diskUsage(image).freeEntries).toBe(0);
  });
});

describe('開く（15）・読む（20）', () => {
  it.each([0, 1, 7, 8, 128, 129, 313])('src/disk が書いた %i レコードのファイルを、終わりまで読む。終わりでは 1 を返す', async (count) => {
    const data = records(count, 1000);
    const machine = booted(buildDisk([{ name: 'S.X', data: bytesOf('s') }, { name: 'IN.DAT', data }]));
    machine.board.memory.load(0x1000, new Uint8Array(count * 128 + 256).fill(0xEE));
    expect(machine.exec(await assembleCom(reader('IN.DAT')))).toBe('\r\nA>');
    expect(machine.peek(0x0200, 2)).toEqual([1, 1]);
    expect(machine.word(0x0204)).toBe(count);
    expect(machine.peek(0x1000, count * 128)).toEqual(Array.from(data));
    // 終わりの読みは、DMA の先を変えない。
    expect(machine.peek(0x1000 + count * 128, 128)).toEqual(Array.from({ length: 128 }, () => 0xEE));
  });

  it('OS が書いたファイルを、OS が読む（16 KB を越えても）', async () => {
    const machine = booted(createBlankDisk());
    machine.exec(await assembleCom(writer('BOTH.DAT', 140)));
    machine.exec(await assembleCom(reader('BOTH.DAT')));
    expect(machine.word(0x0204)).toBe(140);
    expect(machine.peek(0x1000, 140 * 128)).toEqual(Array.from(records(140)));
  });

  it('開くの戻りは、件の場所。FCB に、件の中身（レコードの数・ブロック）が入る', async () => {
    const files = smallFiles(6);
    const image = buildDisk([...files.slice(0, 5), { name: 'IN.DAT', data: records(20) }]);
    const machine = booted(image);
    machine.exec(await assembleCom(calls([15], 'IN.DAT')));
    expect(machine.peek(0x0200, 2)).toEqual([1, 0]);
    const entry = recordOffset(1) + 32;
    // 13・14 バイト目は、BDOS が使う（ディスクの世代と、「まだ書いていない」の印）。ほかは、件の中身。
    const expected = Array.from(image.subarray(entry + 1, entry + 32));
    expected[12] = 1;
    expected[13] = 0x80;
    expect(machine.peek(0x0301, 31)).toEqual(expected);
    expect(machine.peek(0x030F, 1)).toEqual([20]);
    expect(machine.disk.readMedium(0)).toEqual(image);
  });

  it('無いファイルは、開けない（0xFF）。FCB は変わらない', async () => {
    const machine = booted(buildDisk(smallFiles(3)));
    machine.exec(await assembleCom(calls([15], 'NOTHING.DAT')));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    expect(machine.peek(0x0300, 16)).toEqual([0, ...Array.from(bytesOf('NOTHING DAT')), 0, 0, 0, 0]);
  });

  it('FCB のドライブ（2 = B:）のファイルを読む', async () => {
    const machine = booted(createBlankDisk(), buildDisk([{ name: 'IN.DAT', data: records(3, 50) }]));
    machine.exec(await assembleCom(reader('IN.DAT', 2)));
    expect(machine.peek(0x0200, 2)).toEqual([0, 1]);
    expect(machine.peek(0x1000, 3 * 128)).toEqual(Array.from(records(3, 50)));
  });

  it('開いたファイルに書くと、その場所のレコードを書き換える（大きさも、ほかのレコードも変わらない）', async () => {
    const before = buildDisk([{ name: 'S.X', data: bytesOf('s') }, { name: 'OLD.DAT', data: records(20, 300) }]);
    const machine = booted(before);
    machine.exec(await assembleCom(writer('OLD.DAT', 2, { make: false })));
    expect(machine.peek(0x0200, 3)).toEqual([1, 0, 1]);
    const image = machine.disk.readMedium(0);
    const expected = records(20, 300);
    expected.set(records(2));
    expect(readFile(image, 'OLD.DAT')).toEqual(expected);
    expect(diskUsage(image)).toEqual(diskUsage(before));
  });

  it('16 KB をまたいで上書きしても、次の件のブロックを使う（新しいブロックは取らない）', async () => {
    const before = buildDisk([{ name: 'S.X', data: bytesOf('s') }, { name: 'OLD.DAT', data: records(300, 300) }]);
    const machine = booted(before);
    machine.exec(await assembleCom(writer('OLD.DAT', 130, { make: false })));
    expect(machine.peek(0x0200, 2)).toEqual([1, 0]);
    const image = machine.disk.readMedium(0);
    const expected = records(300, 300);
    expected.set(records(130));
    expect(readFile(image, 'OLD.DAT')).toEqual(expected);
    expect(diskUsage(image)).toEqual(diskUsage(before));
    expect(readFile(image, 'S.X')?.subarray(0, 1)).toEqual(bytesOf('s'));
  });

  it('名前の上の桁（属性）が立っている件も、同じ名前として開く（FCB の名前には、件の名前がそのまま入る）', async () => {
    const image = buildDisk([{ name: 'IN.DAT', data: records(2) }]);
    const directory = recordOffset(0);
    image[directory + 9] = (image[directory + 9] ?? 0) | 0x80;
    const machine = booted(image);
    machine.exec(await assembleCom(reader('IN.DAT')));
    expect(machine.peek(0x0200, 2)).toEqual([0, 1]);
    expect(machine.word(0x0204)).toBe(2);
    machine.exec(await assembleCom(calls([15], 'IN.DAT')));
    expect(machine.peek(0x0301, 11)).toEqual([...Array.from(bytesOf('IN      ')), 0x44 | 0x80, 0x41, 0x54]);
  });

  it('名前は、11 文字のすべてを比べる（先頭の 1 文字・最後の 1 文字だけが違うファイルを、取り違えない）', async () => {
    const machine = booted(
      buildDisk([
        { name: 'XAAAAAAA.TXT', data: records(1, 10) },
        { name: 'YAAAAAAA.TXT', data: records(1, 20) },
        { name: 'YAAAAAAA.TXU', data: records(1, 30) },
      ]),
    );
    machine.exec(await assembleCom(reader('YAAAAAAA.TXT')));
    expect(machine.peek(0x1000, 128)).toEqual(record(20));
    machine.exec(await assembleCom(reader('YAAAAAAA.TXU')));
    expect(machine.peek(0x1000, 128)).toEqual(record(30));
    machine.exec(await assembleCom(reader('ZAAAAAAA.TXT')));
    expect(machine.peek(0x0200, 1)).toEqual([0xFF]);
    machine.exec(await assembleCom(reader('YAAAAAAA.TXV')));
    expect(machine.peek(0x0200, 1)).toEqual([0xFF]);
  });

  it('ちょうど 16 KB のファイルを読み終えた後も、FCB は最後の件のまま（何度読んでも 1。閉じられる）', async () => {
    const program = await assembleCom(`
        LD   DE,FILE
        LD   C,15
        CALL BDOS
        LD   A,128
        LD   (FILE+32),A
        LD   DE,FILE
        LD   C,20
        CALL BDOS
        LD   (0x0200),A
        LD   DE,FILE
        LD   C,20
        CALL BDOS
        LD   (0x0201),A
        LD   A,(FILE+12)
        LD   (0x0202),A
        LD   DE,FILE
        LD   C,16
        CALL BDOS
        LD   (0x0203),A
        RET
${fcb('FILE', 'EXACT.DAT')}`);
    const before = buildDisk([{ name: 'S.X', data: bytesOf('s') }, { name: 'EXACT.DAT', data: records(128) }]);
    const machine = booted(before);
    machine.exec(program);
    expect(machine.peek(0x0200, 4)).toEqual([1, 1, 0, 1]);
    expect(machine.disk.readMedium(0)).toEqual(before);
  });

  it('レコードの数が、ブロックのある分より大きい件（壊れた件）は、ブロックのある所までで終わり', async () => {
    const image = buildDisk([{ name: 'IN.DAT', data: records(8, 70) }]);
    image[recordOffset(0) + 15] = 20;
    const machine = booted(image);
    machine.exec(await assembleCom(reader('IN.DAT')));
    expect(machine.peek(0x0200, 2)).toEqual([0, 1]);
    expect(machine.word(0x0204)).toBe(8);
  });
});

describe('探す（17・18）', () => {
  /**
   * 機能 17 から、0xFF が返るまで 18 を呼ぶプログラム。見つけるたびに、戻りの値と、DMA の中のその件
   * （32 バイト）を、0x1000 から 33 バイトずつ並べる。0x0204 = 見つけた数（語）。
   */
  function searcher(pattern: string, extent = 0, drive = 0): string {
    return `
        LD   DE,FILE
        LD   C,17
NEXT:   CALL BDOS
        CP   0xFF
        JR   Z,FIN
        LD   DE,(ADDR)
        LD   (DE),A
        INC  DE
        RRCA
        RRCA
        RRCA
        LD   L,A
        LD   H,0
        LD   BC,0x0080
        ADD  HL,BC
        LD   BC,32
        LDIR
        LD   (ADDR),DE
        LD   HL,(NUM)
        INC  HL
        LD   (NUM),HL
        LD   (0x0204),HL
        LD   DE,FILE
        LD   C,18
        JR   NEXT
FIN:    RET
NUM:    DW   0
ADDR:   DW   0x1000
FILE:   DB   ${drive},"${pattern}",${extent},0,0,0
${FCB_TAIL}`;
  }

  /** `searcher` が並べたもの。 */
  function hits(machine: Machine): { code: number; user: number; name: string; extent: number }[] {
    return Array.from({ length: machine.word(0x0204) }, (_, index) => {
      const bytes = machine.peek(0x1000 + index * 33, 33);
      return {
        code: bytes[0] ?? 0,
        user: bytes[1] ?? 0,
        name: String.fromCharCode(...bytes.slice(2, 13)),
        extent: bytes[13] ?? 0,
      };
    });
  }

  it('すべて ? なら、ユーザー番号 0 のファイルを、ディレクトリの順に 1 つずつ返す。戻りは、DMA の中の何件目か', async () => {
    const machine = booted(buildDisk(smallFiles(6)));
    expect(machine.exec(await assembleCom(searcher('???????????')))).toBe('\r\nA>');
    expect(hits(machine)).toEqual(
      Array.from({ length: 6 }, (_, index) => ({ code: index & 3, user: 0, name: fcbName(`F0${index}.X`), extent: 0 })),
    );
  });

  it('DMA には、その件のあるディレクトリのレコード（128 バイト）が、そのまま入る', async () => {
    const image = buildDisk(smallFiles(6));
    const machine = booted(image);
    machine.exec(await assembleCom(calls([17], 'F05.X')));
    expect(machine.peek(0x0200, 2)).toEqual([1, 0]);
    expect(machine.peek(0x0080, 128)).toEqual(Array.from(image.subarray(recordOffset(1), recordOffset(1) + 128)));
  });

  it('名前の ? は、どの文字にも合う。合うものが無ければ、最初から 0xFF', async () => {
    const machine = booted(
      buildDisk([
        { name: 'AB.TXT', data: bytesOf('1') },
        { name: 'AC.TXT', data: bytesOf('2') },
        { name: 'AB.DOC', data: bytesOf('3') },
        { name: 'ABC.TXT', data: bytesOf('4') },
      ]),
    );
    machine.exec(await assembleCom(searcher('A?      TXT')));
    expect(hits(machine).map((hit) => hit.name)).toEqual(['AB      TXT', 'AC      TXT']);
    machine.exec(await assembleCom(searcher('AB      ???')));
    expect(hits(machine).map((hit) => hit.name)).toEqual(['AB      TXT', 'AB      DOC']);
    machine.exec(await assembleCom(calls([17, 18], 'ZZ.TXT')));
    expect(machine.peek(0x0200, 4)).toEqual([0xFF, 0, 0xFF, 0]);
  });

  it('件の番号が 0 なら、16 KB を越えるファイルも 1 回だけ。? なら、すべての件を返す', async () => {
    const machine = booted(buildDisk([{ name: 'BIG.DAT', data: records(300) }, { name: 'S.X', data: bytesOf('s') }]));
    machine.exec(await assembleCom(searcher('???????????', 0)));
    expect(hits(machine).map((hit) => [hit.name, hit.extent])).toEqual([['BIG     DAT', 0], ['S       X  ', 0]]);
    machine.exec(await assembleCom(searcher('???????????', 0x3F)));
    expect(hits(machine).map((hit) => [hit.name, hit.extent])).toEqual([
      ['BIG     DAT', 0],
      ['BIG     DAT', 1],
      ['BIG     DAT', 2],
      ['S       X  ', 0],
    ]);
    machine.exec(await assembleCom(searcher('???????????', 1)));
    expect(hits(machine).map((hit) => [hit.name, hit.extent])).toEqual([['BIG     DAT', 1]]);
  });

  it('ほかのユーザー番号の件と、空きの件は返さない', async () => {
    const image = buildDisk(smallFiles(4));
    image[recordOffset(0) + 32] = 0x02;
    const machine = booted(image);
    machine.exec(await assembleCom(searcher('???????????')));
    expect(hits(machine).map((hit) => hit.name)).toEqual([fcbName('F00.X'), fcbName('F02.X'), fcbName('F03.X')]);
  });

  it('FCB のドライブ（2 = B:）を探す', async () => {
    const machine = booted(buildDisk(smallFiles(2)), buildDisk([{ name: 'ONB.DAT', data: bytesOf('b') }]));
    machine.exec(await assembleCom(searcher('???????????', 0, 2)));
    expect(hits(machine).map((hit) => hit.name)).toEqual(['ONB     DAT']);
  });

  it('17 を呼ぶ前の 18 は、0xFF（起動の後も、ウォームブートの後も）', async () => {
    const machine = booted(buildDisk(smallFiles(3)));
    machine.exec(await assembleCom(calls([18], 'F00.X')));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    machine.exec(await assembleCom(calls([17], 'F0?.X')));
    expect(machine.peek(0x0200, 2)).toEqual([0, 0]);
    // 続きがあっても、ウォームブートをはさむと、18 は探さない。
    machine.exec(await assembleCom(calls([18], 'F0?.X')));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    machine.exec(await assembleCom(calls([17, 18, 18, 18], 'F0?.X')));
    expect(machine.peek(0x0200, 8)).toEqual([0, 0, 1, 0, 2, 0, 0xFF, 0]);
  });
});

describe('消す（19）・名前を替える（23）', () => {
  it('消すと 0。無ければ 0xFF。? で、合うものをすべて消す', async () => {
    const machine = booted(buildDisk([...smallFiles(5), { name: 'BIG.DAT', data: records(300) }]));
    machine.exec(await assembleCom(calls([19, 19], 'F02.X')));
    expect(machine.peek(0x0200, 4)).toEqual([0, 0, 0xFF, 0]);
    expect(names(machine.disk.readMedium(0))).toEqual(['BIG.DAT', 'F00.X', 'F01.X', 'F03.X', 'F04.X']);
    machine.exec(await assembleCom(calls([19], 'F0?.X')));
    expect(machine.peek(0x0200, 2)).toEqual([0, 0]);
    expect(names(machine.disk.readMedium(0))).toEqual(['BIG.DAT']);
    machine.exec(await assembleCom(calls([19], 'BIG.DAT')));
    expect(diskUsage(machine.disk.readMedium(0))).toMatchObject({ usedBlocks: 0, usedEntries: 0 });
  });

  it('消したブロックは、続けて（ウォームブートをはさまずに）書くファイルが使える', async () => {
    const program = await assembleCom(`
        LD   DE,OLD
        LD   C,19
        CALL BDOS
${writer('NEW.DAT', DISK_RECORDS)}
${fcb('OLD', 'FULL.DAT')}`);
    const machine = booted(buildDisk([{ name: 'FULL.DAT', data: new Uint8Array(DISK_RECORDS * 128).fill(0x11) }]));
    machine.exec(program);
    expect(machine.peek(0x0200, 3)).toEqual([0, 0, 3]);
    expect(machine.word(0x0204)).toBe(DISK_RECORDS);
    expect(readFile(machine.disk.readMedium(0), 'NEW.DAT')).toEqual(records(DISK_RECORDS));
  });

  it('名前を替えると 0（16 KB を越えるファイルは、すべての件）。無ければ 0xFF', async () => {
    const machine = booted(buildDisk([...smallFiles(2), { name: 'BIG.DAT', data: records(300) }]));
    machine.exec(await assembleCom(calls([23], 'BIG.DAT', { second: 'LARGE.BIN' })));
    expect(machine.peek(0x0200, 2)).toEqual([0, 0]);
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(['F00.X', 'F01.X', 'LARGE.BIN']);
    expect(readFile(image, 'LARGE.BIN')).toEqual(records(300));
    machine.exec(await assembleCom(calls([23], 'BIG.DAT', { second: 'OTHER.BIN' })));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    expect(machine.disk.readMedium(0)).toEqual(image);
  });

  it('どちらかの名前に ? があれば、替えない（0xFF）', async () => {
    const before = buildDisk(smallFiles(3));
    const machine = booted(before);
    machine.exec(await assembleCom(calls([23], 'F0?.X', { second: 'NEW.X' })));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    machine.exec(await assembleCom(calls([23], 'F00.X', { second: 'NEW?.X' })));
    expect(machine.peek(0x0200, 2)).toEqual([0xFF, 0]);
    expect(machine.disk.readMedium(0)).toEqual(before);
  });

  it('FCB のドライブ（2 = B:）のファイルを消す・替える', async () => {
    const machine = booted(buildDisk(smallFiles(3)), buildDisk(smallFiles(3)));
    machine.exec(await assembleCom(calls([19], 'F00.X', { drive: 2 })));
    machine.exec(await assembleCom(calls([23], 'F01.X', { drive: 2, second: 'NEW.X' })));
    expect(names(machine.disk.readMedium(0))).toEqual(['F00.X', 'F01.X', 'F02.X']);
    expect(names(machine.disk.readMedium(1))).toEqual(['F02.X', 'NEW.X']);
  });
});

describe('誤りと、覚えの作り直し', () => {
  it('FCB のドライブが無いドライブなら、BDOS の誤りの文を出して、プロンプトに戻る', async () => {
    const machine = booted(buildDisk(smallFiles(2)));
    expect(machine.exec(await assembleCom(calls([15], 'F00.X', { drive: 3 })))).toBe('\r\nBdos Err: Select\r\n\r\nA>');
    expect(machine.line('DIR')).toContain('F00');
  });

  it('ブロックの番号が範囲の外の件を読むと、BDOS の誤りの文を出して、プロンプトに戻る。その後も動く', () => {
    const image = buildDisk([{ name: 'BAD.TXT', data: bytesOf('bad') }, { name: 'GOOD.TXT', data: bytesOf('good') }]);
    image[recordOffset(0) + 16] = 250;
    const machine = booted(image);
    expect(machine.line('TYPE BAD.TXT')).toBe('TYPE BAD.TXT\r\r\n\r\nBdos Err: Bad Sector\r\n\r\nA>');
    expect(machine.line('TYPE GOOD.TXT')).toBe('TYPE GOOD.TXT\r\r\ngood\r\nA>');
  });

  it.each([
    ['ディレクトリのブロック', 1],
    ['ブロックにならない端数', 243],
  ])('%s（%i）を指す件は、読まない・書かない（Bad Sector）。ディスクは変わらない', async (_name, block) => {
    const image = buildDisk([{ name: 'BAD.TXT', data: bytesOf('bad') }, { name: 'GOOD.TXT', data: bytesOf('good') }]);
    image[recordOffset(0) + 16] = block;
    const machine = booted(image);
    expect(machine.line('TYPE BAD.TXT')).toBe('TYPE BAD.TXT\r\r\n\r\nBdos Err: Bad Sector\r\n\r\nA>');
    // 開いて、先頭のレコードに書く（その場所は、機器としては読み書きできる）。
    expect(machine.exec(await assembleCom(calls([15, 21], 'BAD.TXT')))).toBe('\r\nBdos Err: Bad Sector\r\n\r\nA>');
    expect(machine.disk.readMedium(0)).toEqual(image);
    expect(machine.line('TYPE GOOD.TXT')).toBe('TYPE GOOD.TXT\r\r\ngood\r\nA>');
  });

  it('範囲の外のブロックの番号があるディスクでも、書くファイルは、OS の外のメモリも、ほかのファイルも壊さない', async () => {
    const image = buildDisk([{ name: 'BAD.TXT', data: bytesOf('bad') }, { name: 'GOOD.TXT', data: records(9, 40) }]);
    image.fill(0xFF, recordOffset(0) + 16, recordOffset(0) + 32);
    const machine = booted(image);
    machine.exec(await assembleCom(writer('OUT.DAT', 30)));
    const after = machine.disk.readMedium(0);
    expect(readFile(after, 'OUT.DAT')).toEqual(records(30));
    expect(readFile(after, 'GOOD.TXT')).toEqual(records(9, 40));
  });

  it('プログラムがキーを待っている間に、ホストがディスクを入れ替えても、次に書くファイルは、新しいディスクの空きを使う', async () => {
    const program = await assembleCom(`
        LD   DE,PROBE
        LD   C,15
        CALL BDOS
        LD   C,1
        CALL BDOS
${writer('OUT.DAT', 30)}
${fcb('PROBE', 'S.X')}`);
    const machine = booted(buildDisk([{ name: 'S.X', data: bytesOf('s') }]));
    machine.exec(program);
    expect(machine.waiting).toBe(true);
    const files = [
      { name: 'ONE.TXT', data: records(40, 500) },
      { name: 'TWO.TXT', data: records(40, 600) },
    ];
    machine.disk.setMedium(0, buildDisk(files));
    machine.type('k');
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(['ONE.TXT', 'OUT.DAT', 'TWO.TXT']);
    expect(readFile(image, 'OUT.DAT')).toEqual(records(30));
    for (const file of files) {
      expect(readFile(image, file.name)).toEqual(file.data);
    }
  });

  it('機能 13（ディスクのリセット）の後も、書くファイルは、あるファイルを壊さない。今のドライブは A: に戻る', async () => {
    // 先に A: を使っておく（「入れ替わった」の印が消えた後でも、13 の後は、ディレクトリから作り直すことを見る）。
    const program = await assembleCom(`
        LD   DE,PROBE
        LD   C,15
        CALL BDOS
        LD   E,1
        LD   C,14
        CALL BDOS
        LD   C,13
        CALL BDOS
        LD   C,25
        CALL BDOS
        LD   (0x0210),A
${writer('OUT.DAT', 20)}
${fcb('PROBE', 'ONE.TXT')}`);
    const before = buildDisk([{ name: 'ONE.TXT', data: records(40, 500) }]);
    const machine = booted(before, createBlankDisk());
    machine.line('DIR');
    machine.exec(program);
    expect(machine.peek(0x0210, 1)).toEqual([0]);
    const image = machine.disk.readMedium(0);
    expect(readFile(image, 'ONE.TXT')).toEqual(records(40, 500));
    expect(readFile(image, 'OUT.DAT')).toEqual(records(20));
    expect(names(machine.disk.readMedium(1))).toEqual([]);
  });

  it('機能 13 の後は、閉じなかったファイルが取っていたブロックを、次のファイルが使う（割り当てを、ディレクトリから作り直す）', async () => {
    const program = await assembleCom(`
        LD   DE,FIRST
        LD   C,22
        CALL BDOS
        LD   DE,FIRST
        LD   C,21
        CALL BDOS
        LD   DE,FIRST
        LD   C,21
        CALL BDOS
        LD   C,13
        CALL BDOS
${writer('NEXT.DAT', 4)}
${fcb('FIRST', 'OPEN.DAT')}`);
    const machine = booted(createBlankDisk());
    machine.exec(program);
    const image = machine.disk.readMedium(0);
    expect(readFile(image, 'NEXT.DAT')).toEqual(records(4));
    const empty = writeFile(createBlankDisk(), 'OPEN.DAT', new Uint8Array(0));
    const expected = writeFile(empty.ok ? empty.image : createBlankDisk(), 'NEXT.DAT', records(4));
    expect(expected.ok && expected.image).toEqual(image);
  });

  it('機能 13 の後は、「次を探す」（18）の続きが無い', async () => {
    const machine = booted(buildDisk(smallFiles(3)));
    machine.exec(await assembleCom(calls([17, 18, 13, 18], '????????.???')));
    expect(machine.peek(0x0200, 8)).toEqual([0, 0, 1, 0, 0, 0, 0xFF, 0]);
  });

  it('ディレクトリの後ろの方の件（33 件目から）のブロックも、使っているものとして数える', async () => {
    const files = smallFiles(40);
    const before = buildDisk(files);
    const machine = booted(before);
    machine.exec(await assembleCom(writer('OUT.DAT', 20)));
    const image = machine.disk.readMedium(0);
    for (const file of files) {
      expect(readFile(image, file.name)).toEqual(readFile(before, file.name));
    }
    const expected = writeFile(before, 'OUT.DAT', records(20));
    expect(expected.ok && expected.image).toEqual(image);
  });

  it('ほかのユーザー番号の件のブロックも、使っているものとして数える（上書きしない）', async () => {
    const before = buildDisk([{ name: 'OTHER.DAT', data: records(30, 900) }, { name: 'MINE.DAT', data: records(5, 100) }]);
    before[recordOffset(0)] = 0x03;
    const machine = booted(before);
    machine.exec(await assembleCom(writer('OUT.DAT', 20)));
    const image = machine.disk.readMedium(0);
    expect(readFile(image, 'OUT.DAT')).toEqual(records(20));
    // ユーザー 3 のファイルの中身（ブロック 2〜5 = レコード 16 から 30 個）は、そのまま。
    for (let index = 0; index < 30; index++) {
      const offset = recordOffset(16 + index);
      expect(Array.from(image.subarray(offset, offset + 128))).toEqual(record(900 + index));
    }
    const expected = writeFile(before, 'OUT.DAT', records(20));
    expect(expected.ok && expected.image).toEqual(image);
  });

  it('2 つのドライブの割り当ては、別々に覚える（B: を使った後に A: へ書いても、A: のファイルを壊さない）', async () => {
    const program = await assembleCom(`
        LD   DE,ONA
        LD   C,15
        CALL BDOS
        LD   DE,ONB
        LD   C,15
        CALL BDOS
${writer('OUT.DAT', 20)}
${fcb('ONA', 'ONE.TXT')}
${fcb('ONB', 'NOTHING.TXT', 2)}`);
    const before = buildDisk([{ name: 'ONE.TXT', data: records(40, 500) }]);
    const machine = booted(before, createBlankDisk());
    machine.exec(program);
    const image = machine.disk.readMedium(0);
    expect(readFile(image, 'ONE.TXT')).toEqual(records(40, 500));
    const expected = writeFile(before, 'OUT.DAT', records(20));
    expect(expected.ok && expected.image).toEqual(image);
  });

  it('A: の壊れた件（範囲の外のブロックの番号）が、B: の割り当てを乱さない', async () => {
    const program = await assembleCom(`
        LD   DE,ONB
        LD   C,15
        CALL BDOS
        LD   DE,ONA
        LD   C,15
        CALL BDOS
${writer('OUT.DAT', 80, { drive: 2 })}
${fcb('ONA', 'BAD.TXT', 1)}
${fcb('ONB', 'NOTHING.TXT', 2)}`);
    const bad = buildDisk([{ name: 'BAD.TXT', data: bytesOf('bad') }]);
    bad.fill(0xFF, recordOffset(0) + 16, recordOffset(0) + 32);
    const machine = booted(bad, createBlankDisk());
    machine.exec(program);
    const expected = writeFile(createBlankDisk(), 'OUT.DAT', records(80));
    expect(expected.ok && expected.image).toEqual(machine.disk.readMedium(1));
  });

  it('いっぱいのディスクを、空のディスクに入れ替えると、全部の空きを使える（前のディスクの割り当てが残らない）', async () => {
    const machine = booted(buildDisk([{ name: 'FULL.DAT', data: new Uint8Array(DISK_RECORDS * 128).fill(0x11) }]));
    machine.exec(await assembleCom(writer('MORE.DAT', 1)));
    expect(machine.peek(0x0200, 2)).toEqual([0, 2]);
    machine.disk.setMedium(0, createBlankDisk());
    machine.exec(await assembleCom(writer('NEW.DAT', DISK_RECORDS)));
    expect(machine.word(0x0204)).toBe(DISK_RECORDS);
    expect(readFile(machine.disk.readMedium(0), 'NEW.DAT')).toEqual(records(DISK_RECORDS));
  });

  it('消した件のブロックは、ウォームブートの後（ディレクトリから作り直した後）も、空きとして使う', async () => {
    let expected = buildDisk([
      { name: 'ONE.TXT', data: records(20, 500) },
      { name: 'TWO.TXT', data: records(30, 600) },
      { name: 'THREE.TXT', data: records(10, 700) },
    ]);
    const machine = booted(expected);
    machine.line('ERA ONE.TXT');
    expect(machine.type('\x03')).toBe('\r\nA>');
    machine.exec(await assembleCom(writer('OUT.DAT', 60)));
    expected = deleteFile(expected, 'ONE.TXT') ?? expected;
    const written = writeFile(expected, 'OUT.DAT', records(60));
    expect(written.ok && written.image).toEqual(machine.disk.readMedium(0));
  });

  it('書いている途中で消されたファイルは、16 KB を越えるところで、書きが 1 を返す（ディレクトリを壊さない）', async () => {
    const program = await assembleCom(`
        LD   DE,FILE
        LD   C,22
        CALL BDOS
        LD   A,128
        LD   (FILE+32),A
        LD   (FILE+15),A
        LD   DE,FILE
        LD   C,19
        CALL BDOS
        LD   DE,FILE
        LD   C,21
        CALL BDOS
        LD   (0x0200),A
        RET
${fcb('FILE', 'GONE.DAT')}`);
    const before = buildDisk(smallFiles(6));
    const machine = booted(before);
    machine.exec(program);
    expect(machine.peek(0x0200, 1)).toEqual([1]);
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(names(before));
    for (const file of smallFiles(6)) {
      expect(readFile(image, file.name)).toEqual(readFile(before, file.name));
    }
    expect(diskUsage(image)).toEqual(diskUsage(before));
  });

  it('件の番号が上限（31）の FCB では、次の件へ進まない（書きは 1 を返す）', async () => {
    const program = await assembleCom(`
        LD   DE,FILE
        LD   C,22
        CALL BDOS
        LD   A,128
        LD   (FILE+32),A
        LD   DE,FILE
        LD   C,21
        CALL BDOS
        LD   (0x0200),A
        RET
${fcb('FILE', 'LAST.DAT', 0, 31)}`);
    const machine = booted(createBlankDisk());
    machine.exec(program);
    expect(machine.peek(0x0200, 1)).toEqual([1]);
    expect(diskUsage(machine.disk.readMedium(0))).toMatchObject({ usedBlocks: 0, usedEntries: 1 });
  });
});

/**
 * `X.DAT` を開いて、キーを待ち（BDOS 1）、`after` を実行するプログラム。キーを待っている間に、テストが
 * ディスクを入れ替える。`after` の最後の戻りの A が 0x0200 に入る。
 */
function openThenWait(after: string, options: { drive?: number; before?: string } = {}): Promise<Uint8Array> {
  return assembleCom(`
        LD   DE,FILE
        LD   C,15
        CALL BDOS
        LD   (0x0210),A
${options.before ?? ''}
        LD   C,1
        CALL BDOS
${after}
        LD   (0x0200),A
        RET
${fcb('OTHER', 'Y.DAT')}${fcb('FILE', 'X.DAT', options.drive ?? 0)}`);
}

function call(number: number, label = 'FILE'): string {
  return `        LD   DE,${label}\n        LD   C,${number}\n        CALL BDOS\n`;
}

const CHANGED = 'k\r\nBdos Err: Disk Changed\r\n\r\nA>';

describe('開いた後に、ホストがディスクを入れ替えた FCB', () => {
  /** X.DAT だけのディスク（ブロック 2）。 */
  const first = (): Uint8Array => buildDisk([{ name: 'X.DAT', data: records(2, 10) }]);
  /** Y.DAT だけのディスク（同じブロック 2 を、別のファイルが使っている）。 */
  const second = (): Uint8Array => buildDisk([{ name: 'Y.DAT', data: records(2, 50) }]);

  it.each([
    ['読む（20）', call(20)],
    ['書く（21）', call(21)],
    ['閉じる（16）', call(16)],
  ])('%s と、文を出してウォームブートする。新しいディスクは変わらない', async (_name, after) => {
    const machine = booted(first());
    machine.board.memory.load(0x0080, new Uint8Array(128).fill(0x4D));
    machine.exec(await openThenWait(after));
    expect(machine.peek(0x0210, 1)).toEqual([0]);
    expect(machine.waiting).toBe(true);
    machine.disk.setMedium(0, second());
    expect(machine.type('k')).toBe(CHANGED);
    expect(machine.disk.readMedium(0)).toEqual(second());
    // 読んでもいない（読み書きの場所は、そのまま）。
    expect(machine.peek(0x0080, 128)).toEqual(new Array<number>(128).fill(0x4D));
    // その後も動く。新しいディスクのファイルは、開いて読める。
    expect(machine.line('DIR')).toBe('DIR\r\r\nA: Y        DAT\r\nA>');
    machine.exec(await assembleCom(reader('Y.DAT')));
    expect(machine.word(0x0204)).toBe(2);
  });

  it('書いた FCB を閉じても、新しいディスクの同じ名前のファイルを、古い中身で上書きしない', async () => {
    // 入れ替える先にも X.DAT がある（場所は違う）。
    const other = buildDisk([{ name: 'A.DAT', data: records(9, 80) }, { name: 'X.DAT', data: records(1, 90) }]);
    const machine = booted(first());
    machine.exec(await openThenWait(call(16), { before: call(21) }));
    machine.disk.setMedium(0, other);
    expect(machine.type('k')).toBe(CHANGED);
    expect(machine.disk.readMedium(0)).toEqual(other);
  });

  it('入れ替えの後に、ほかの機能（探す・開く）を先に呼んでいても、古い FCB は使えない', async () => {
    for (const between of [call(17, 'OTHER'), call(15, 'OTHER'), '        LD   C,13\n        CALL BDOS\n']) {
      const machine = booted(first());
      machine.exec(await openThenWait(`${between}${call(21)}`));
      machine.disk.setMedium(0, second());
      expect(machine.type('k')).toBe(CHANGED);
      expect(machine.disk.readMedium(0)).toEqual(second());
    }
  });

  it('入れ替えていないドライブの FCB は、そのまま使える（世代は、ドライブごと）', async () => {
    const generation = symbol(readSymbols(), '_generation');
    const machine = booted(first(), first());
    // 先に A: を使っておく（A: の世代が 1 になる）。
    machine.line('DIR');
    // B: のファイルを開き、A: が入れ替わった後に、A: を使ってから（A: の世代が進む）、B: の FCB で読む。
    machine.exec(await openThenWait(`${call(17, 'OTHER')}${call(20)}`, { drive: 2 }));
    expect(machine.peek(generation, 2)).toEqual([1, 2]);
    machine.disk.setMedium(0, second());
    expect(machine.type('k')).toBe('k\r\nA>');
    expect(machine.peek(generation, 2)).toEqual([3, 2]);
    expect(machine.peek(0x0200, 1)).toEqual([0]);
    // 「探す」が、DMA にディレクトリのレコードを写した後に、B: の X.DAT の 1 レコード目を読んでいる。
    expect(machine.peek(0x0080, 2)).toEqual([10, 0]);
  });

  it('入れ替えた後に開いた FCB は、使える', async () => {
    const machine = booted(first());
    machine.exec(await openThenWait(`${call(15, 'OTHER')}${call(20, 'OTHER')}`));
    machine.disk.setMedium(0, second());
    expect(machine.type('k')).toBe('k\r\nA>');
    expect(machine.peek(0x0200, 1)).toEqual([0]);
    expect(machine.peek(0x0080, 2)).toEqual([50, 0]);
  });

  it('機能 13（ディスクのリセット）は、開いている FCB を使えなくしない', async () => {
    const machine = booted(first());
    machine.exec(await openThenWait(`${call(20)}        LD   C,13\n        CALL BDOS\n${call(20)}`));
    expect(machine.type('k')).toBe('k\r\nA>');
    expect(machine.peek(0x0200, 1)).toEqual([0]);
    expect(machine.peek(0x0080, 2)).toEqual([11, 0]);
  });

  it('開かずにプログラムが作った FCB（世代が 0）は、確かめない', async () => {
    // レコード 1 つ・ブロック 2 を、手で書いた FCB。
    const program = await assembleCom(`
        LD   C,1
        CALL BDOS
        LD   DE,HAND
        LD   C,20
        CALL BDOS
        LD   (0x0200),A
        RET
HAND:   DB   0,"${fcbName('X.DAT')}",0,0,0,1
        DB   2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
        DB   0,0,0,0
`);
    const machine = booted(first());
    machine.exec(program);
    machine.disk.setMedium(0, second());
    expect(machine.type('k')).toBe('k\r\nA>');
    expect(machine.peek(0x0200, 1)).toEqual([0]);
    expect(machine.peek(0x0080, 2)).toEqual([50, 0]);
  });

  it('世代は、BDOS が入れ替えを見つけるたびに進む。A: は奇数（255 の次は 1）、B: は偶数（254 の次は 2）。0 は使わない', async () => {
    const generation = symbol(readSymbols(), '_generation');
    const onA = await assembleCom(calls([15], 'X.DAT'));
    const onB = await assembleCom(calls([15], 'X.DAT', { drive: 2 }));
    // B: は、空のディスクのまま（入れ替えの印は、立っていない）。
    const machine = booted(first());
    machine.exec(onA);
    expect(machine.peek(generation, 2)).toEqual([1, 0]);
    expect(machine.peek(0x030D, 1)).toEqual([1]);
    machine.disk.setMedium(0, first());
    machine.exec(onA);
    expect(machine.peek(generation, 2)).toEqual([3, 0]);
    expect(machine.peek(0x030D, 1)).toEqual([3]);
    // 入れ替えていなければ、進まない。
    machine.exec(onA);
    expect(machine.peek(generation, 2)).toEqual([3, 0]);
    // BDOS が見つける前に 2 回入れ替えても、進むのは 1 つ。
    machine.disk.setMedium(0, second());
    machine.disk.setMedium(0, first());
    machine.exec(onA);
    expect(machine.peek(generation, 2)).toEqual([5, 0]);
    expect(machine.peek(0x030D, 1)).toEqual([5]);
    // B: は、初めて使うときに 2 になる（入れ替えの印が立っていなくても）。ファイルが無いので、FCB には付かない。
    machine.exec(onB);
    expect(machine.peek(0x0200, 1)).toEqual([0xFF]);
    expect(machine.peek(generation, 2)).toEqual([5, 2]);
    expect(machine.peek(0x030D, 1)).toEqual([0]);
    machine.disk.setMedium(1, first());
    machine.exec(onB);
    expect(machine.peek(generation, 2)).toEqual([5, 4]);
    expect(machine.peek(0x030D, 1)).toEqual([4]);
    // 端: A: は 255 の次が 1、B: は 254 の次が 2。
    machine.board.memory.load(generation, [255, 254]);
    machine.disk.setMedium(0, first());
    machine.disk.setMedium(1, first());
    machine.exec(onA);
    expect(machine.peek(generation, 2)).toEqual([1, 254]);
    expect(machine.peek(0x030D, 1)).toEqual([1]);
    machine.exec(onB);
    expect(machine.peek(generation, 2)).toEqual([1, 2]);
    expect(machine.peek(0x030D, 1)).toEqual([2]);
  });

  it('入れ替えの印が立ったまま初めて使うドライブも、A: は 1、B: は 2 から', async () => {
    const generation = symbol(readSymbols(), '_generation');
    const machine = booted(first(), first());
    machine.exec(await assembleCom(calls([15], 'X.DAT', { drive: 2 })));
    expect(machine.peek(generation, 2)).toEqual([0, 2]);
    expect(machine.peek(0x030D, 1)).toEqual([2]);
    machine.exec(await assembleCom(calls([15], 'X.DAT')));
    expect(machine.peek(generation, 2)).toEqual([1, 2]);
    expect(machine.peek(0x030D, 1)).toEqual([1]);
  });

  it('機能 13 の後の作り直しは、見ていない入れ替えの印を消さない（次の機能が、入れ替えに気づく）', async () => {
    const symbols = readSymbols();
    const generation = symbol(symbols, '_generation');
    const changed = symbol(symbols, '_disk_changed');
    const acknowledge = symbol(symbols, '_disk_acknowledge');
    const machine = booted(first());
    // X.DAT を開き、キーを待ち、機能 13 を呼んでから、Y.DAT を開き、X.DAT の FCB で読むプログラム。
    machine.exec(await openThenWait(`        LD   C,13\n        CALL BDOS\n${call(15, 'OTHER')}${call(20)}`));
    expect(machine.peek(generation, 1)).toEqual([1]);
    // キーを打ち、機能 13 の後の「開く」が、入れ替えの印を読み終えたところ（印は、立っていない）で止める。
    machine.board.uart.receive([0x6B]);
    expect(runBatch(machine.board, { maxTStates: 4_000_000, breakpoints: new Set([changed]) }).stopReason).toBe('breakpoint');
    for (let steps = 0; machine.board.cpu.getState().PC >= changed && machine.board.cpu.getState().PC < acknowledge; steps += 1) {
      expect(steps).toBeLessThan(8);
      runBatch(machine.board, { maxSteps: 1 });
    }
    expect(machine.board.cpu.getState().A).toBe(0);
    // ここで、ホストがディスクを入れ替える。続きの「開く」は、新しいディスクのディレクトリを読む。
    machine.disk.setMedium(0, second());
    // 印は残っているので、次の「読む」が入れ替えに気づき、前のディスクで開いた FCB を止める。
    expect(machine.run()).toBe(CHANGED);
    expect(machine.peek(generation, 1)).toEqual([3]);
    expect(machine.disk.readMedium(0)).toEqual(second());
  });
});

describe('「入れ替わった」の印を消すとき', () => {
  const first = (): Uint8Array => buildDisk([{ name: 'X.DAT', data: records(2, 10) }]);
  const second = (): Uint8Array => buildDisk([{ name: 'Y.DAT', data: records(2, 50) }]);

  it('ディレクトリを読む前に消す（作り直している間にまた入れ替わったら、次の機能が気づく）', async () => {
    const symbols = readSymbols();
    const generation = symbol(symbols, '_generation');
    const diskRead = symbol(symbols, '_disk_read');
    const changedNow = (machine: Machine): number => machine.disk.getState().status & DISK_STATUS_CHANGED;
    const machine = booted(first());
    // X.DAT を開き、キーを待ち、Y.DAT を開いてから、その Y.DAT の FCB で読むプログラム。
    machine.exec(await openThenWait(`${call(15, 'OTHER')}        LD   (0x0211),A\n${call(20, 'OTHER')}`));
    expect(machine.peek(generation, 1)).toEqual([1]);
    expect(changedNow(machine)).toBe(0);
    // 入れ替える（印が立つ）。キーを打ち、次の「開く」が、ディレクトリの最初のセクタを読むところで止める。
    machine.disk.setMedium(0, second());
    expect(changedNow(machine)).toBe(DISK_STATUS_CHANGED);
    machine.board.uart.receive([0x6B]);
    expect(runBatch(machine.board, { maxTStates: 4_000_000, breakpoints: new Set([diskRead]) }).stopReason).toBe('breakpoint');
    // 読む前に、印は消してあり、世代は進んでいる。
    expect(changedNow(machine)).toBe(0);
    expect(machine.peek(generation, 1)).toEqual([3]);
    // ここで、もう一度入れ替える。印は残り、続きの「開く」は、新しいディスクの Y.DAT を開く（世代 3 が付く）。
    machine.disk.setMedium(0, second());
    // 次の「読む」が、2 回目の入れ替えに気づいて、作り直しの途中で開いた FCB を止める。
    expect(machine.run()).toBe(CHANGED);
    expect(machine.peek(0x0211, 1)).toEqual([0]);
    expect(machine.peek(generation, 1)).toEqual([5]);
    expect(changedNow(machine)).toBe(0);
    expect(machine.disk.readMedium(0)).toEqual(second());
  });
});

describe('ドライブの欄が 0 の FCB を開いた後に、今のドライブを替える', () => {
  /** A: は X.DAT だけ（ブロック 2）。 */
  const onA = (): Uint8Array => buildDisk([{ name: 'X.DAT', data: records(2, 10) }]);
  /** B: は Y.DAT だけ（同じブロック 2 を、別のファイルが使っている）。 */
  const onB = (): Uint8Array => buildDisk([{ name: 'Y.DAT', data: records(2, 50) }]);
  const select = (drive: number): string => `        LD   E,${drive}\n        LD   C,14\n        CALL BDOS\n`;
  const RESET = '        LD   C,13\n        CALL BDOS\n';

  it.each([
    ['読む（20）', '', call(20)],
    ['書く（21）', '', call(21)],
    ['書いてから、閉じる（16）', call(21), call(16)],
  ])('A: で開いて、B: を選んでから%s と、文を出してウォームブートする。B: のディスクは変わらない', async (_name, before, after) => {
    const machine = booted(onA(), onB());
    machine.board.memory.load(0x0080, new Uint8Array(128).fill(0x4D));
    machine.exec(await openThenWait(`${select(1)}${after}`, { before }));
    expect(machine.peek(0x0210, 1)).toEqual([0]);
    // ウォームブートの後も、今のドライブは B: のまま。
    expect(machine.type('k')).toBe('k\r\nBdos Err: Disk Changed\r\n\r\nB>');
    expect(machine.disk.readMedium(1)).toEqual(onB());
    // その後も動く。B: のファイルは、開いて読める。
    machine.exec(await assembleCom(reader('Y.DAT')));
    expect(machine.word(0x0204)).toBe(2);
  });

  it('B: で開いて、機能 13（今のドライブが A: に戻る）の後に書くと、止まる。A: のディスクは変わらない', async () => {
    const machine = booted(onB(), onA());
    machine.exec(await assembleCom(`${select(1)}${call(15)}        LD   (0x0210),A\n${RESET}${call(21)}        LD   (0x0200),A\n        RET\n${fcb('FILE', 'X.DAT')}`));
    expect(machine.peek(0x0210, 1)).toEqual([0]);
    expect(machine.output.endsWith('\r\nBdos Err: Disk Changed\r\n\r\nA>')).toBe(true);
    expect(machine.disk.readMedium(0)).toEqual(onB());
    expect(machine.disk.readMedium(1)).toEqual(onA());
  });

  it('使う前に、今のドライブを開いたドライブに戻せば、そのまま使える', async () => {
    const machine = booted(onA(), onB());
    // B: を選んで「探す」（B: を使う）、A: に戻して、A: で開いた FCB で読む。
    machine.exec(await openThenWait(`${select(1)}${call(17, 'OTHER')}        LD   (0x0211),A\n${select(0)}${call(20)}`));
    expect(machine.type('k')).toBe('k\r\nA>');
    expect(machine.peek(0x0211, 1)).toEqual([0]);
    expect(machine.peek(0x0200, 1)).toEqual([0]);
    expect(machine.peek(0x0080, 2)).toEqual([10, 0]);
  });

  it('ドライブを書いた FCB（A: = 1、B: = 2）は、今のドライブを替えても、そのまま使える', async () => {
    const machine = booted(onA(), onB());
    machine.exec(await openThenWait(`${select(1)}${call(20)}`, { drive: 1 }));
    expect(machine.type('k')).toBe('k\r\nB>');
    expect(machine.peek(0x0200, 1)).toEqual([0]);
    expect(machine.peek(0x0080, 2)).toEqual([10, 0]);
  });
});

describe('書いていない FCB を閉じる', () => {
  it('同じファイルを 2 つの FCB で開いて、片方で書いて閉じた後、読んだだけの方を閉じても、書いた中身は残る', async () => {
    const program = await assembleCom(`
${call(15, 'ONE')}${call(15, 'TWO')}${call(21, 'ONE')}${call(16, 'ONE')}        LD   (0x0200),A
${call(16, 'TWO')}        LD   (0x0201),A
        RET
${fcb('ONE', 'X.DAT')}${fcb('TWO', 'X.DAT')}`);
    const empty = writeFile(createBlankDisk(), 'X.DAT', new Uint8Array(0));
    const machine = booted(empty.ok ? empty.image : undefined);
    machine.exec(program);
    expect(machine.peek(0x0200, 2)).toEqual([0, 0]);
    const image = machine.disk.readMedium(0);
    expect(listFiles(image)).toEqual([{ name: 'X.DAT', size: 128, records: 1 }]);
    // 件に、BDOS が使う 2 バイト（13・14 バイト目）は書かない。
    expect(Array.from(image.subarray(recordOffset(0) + 12, recordOffset(0) + 17))).toEqual([0, 0, 0, 1, 2]);
  });

  it('FCB の印: 開くと「まだ書いていない」、書くと消える', async () => {
    const machine = booted(buildDisk([{ name: 'X.DAT', data: records(1) }]));
    machine.exec(await assembleCom(calls([15], 'X.DAT')));
    expect(machine.peek(0x030D, 2)).toEqual([1, 0x80]);
    machine.exec(await assembleCom(calls([15, 20], 'X.DAT')));
    expect(machine.peek(0x030D, 2)).toEqual([1, 0x80]);
    machine.exec(await assembleCom(calls([15, 21], 'X.DAT')));
    expect(machine.peek(0x030D, 2)).toEqual([1, 0x00]);
  });

  it('開いて、あるレコードの上に書いて閉じると、ディレクトリに載る（レコードの数が増える）', async () => {
    const machine = booted(buildDisk([{ name: 'X.DAT', data: records(1) }]));
    // 開く → 読む（1 レコード目）→ 書く（2 レコード目）→ 閉じる。
    machine.exec(await assembleCom(calls([15, 20, 21, 16], 'X.DAT')));
    expect(machine.peek(0x0200, 8)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(listFiles(machine.disk.readMedium(0))).toEqual([{ name: 'X.DAT', size: 256, records: 2 }]);
  });

  it('読んだだけの FCB でも、件が無くなっていれば、閉じるは 0xFF', async () => {
    const program = await assembleCom(`
${call(15, 'ONE')}${call(19, 'TWO')}${call(16, 'ONE')}        LD   (0x0200),A
        RET
${fcb('ONE', 'X.DAT')}${fcb('TWO', 'X.DAT')}`);
    const machine = booted(buildDisk([{ name: 'X.DAT', data: records(1) }]));
    machine.exec(program);
    expect(machine.peek(0x0200, 1)).toEqual([0xFF]);
    expect(names(machine.disk.readMedium(0))).toEqual([]);
  });
});

describe('ディスクの全体', () => {
  it('ディレクトリの 64 件すべてを使ったディスクを、読める・消せる', () => {
    const files = smallFiles(DISK_DIRECTORY_ENTRIES);
    const machine = booted(buildDisk(files));
    const listing = machine.line('DIR');
    expect(listing.split('\r\n').filter((line) => line.startsWith('A: '))).toHaveLength(16);
    expect(machine.line('TYPE F63.X')).toBe('TYPE F63.X\r\r\nfile 63\r\nA>');
    machine.line('ERA F6?.X');
    expect(names(machine.disk.readMedium(0))).toHaveLength(60);
  });
});
