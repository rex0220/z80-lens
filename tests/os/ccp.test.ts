// Z80 Lens DOS（os/cpm/）: CCP の組み込みのコマンドと、.COM の実行（docs/architecture.md S3b-6 の (e)）。
// ディスクは、src/disk（TypeScript）で作って入れる。OS（C）が同じ形として読めること・書いた結果を
// src/disk が読めることも、ここで見る。

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDisk, checkDiskImage, createBlankDisk, diskUsage, listFiles, readFile, recordOffset } from '../../src/disk';
import { Machine, OS_BASE, OS_DATA, TPA, assembleCom, bytesOf } from './machine';

const README = 'This is a text file.\r\nSecond line.\r\n';

/** よく使う中身のディスク（A: に入れる）。 */
function sampleDisk(extra: readonly { readonly name: string; readonly data: Uint8Array }[] = []): Uint8Array {
  return buildDisk([
    { name: 'README.TXT', data: bytesOf(README) },
    { name: 'NOTE.TXT', data: bytesOf('note') },
    { name: 'DATA.BIN', data: Uint8Array.from({ length: 300 }, (_, index) => index & 0xFF) },
    ...extra,
  ]);
}

/** ディスクを入れて起動し、最初のプロンプトまで進めたもの。 */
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

/** 打った行のエコー（行の終わりの CR まで）を除いた、コマンドの答え。 */
function answer(machine: Machine, command: string): string {
  const output = machine.line(command);
  expect(output.startsWith(`${command}\r`)).toBe(true);
  return output.slice(command.length + 1);
}

function names(image: Uint8Array): string[] {
  return listFiles(image).map((file) => file.name);
}

describe('DIR', () => {
  it('ファイルの名前を、ディレクトリの順に、1 行に 4 つずつ出す', () => {
    const machine = booted(
      sampleDisk([
        { name: 'A.B', data: bytesOf('x') },
        { name: 'NOEXT', data: bytesOf('y') },
      ]),
    );
    expect(answer(machine, 'DIR')).toBe(
      '\r\nA: README   TXT : NOTE     TXT : DATA     BIN : A        B  \r\nA: NOEXT       \r\nA>',
    );
  });

  it('ちょうど 4 つなら 1 行、8 つなら 2 行', () => {
    const files = Array.from({ length: 8 }, (_, index) => ({ name: `F${index}.X`, data: bytesOf('z') }));
    const four = booted(buildDisk(files.slice(0, 4)));
    expect(answer(four, 'DIR')).toBe('\r\nA: F0       X   : F1       X   : F2       X   : F3       X  \r\nA>');
    const eight = booted(buildDisk(files));
    expect(answer(eight, 'DIR')).toBe(
      '\r\nA: F0       X   : F1       X   : F2       X   : F3       X  \r\nA: F4       X   : F5       X   : F6       X   : F7       X  \r\nA>',
    );
  });

  it('空のディスクでは No file', () => {
    const machine = booted(createBlankDisk());
    expect(answer(machine, 'DIR')).toBe('\r\nNo file\r\nA>');
  });

  it('名前で絞る（* と ? を使える。拡張子を書かなければ、拡張子の無いファイルだけ）', () => {
    const machine = booted(
      sampleDisk([
        { name: 'NOEXT', data: bytesOf('y') },
        { name: 'NOTE2.TXT', data: bytesOf('y') },
      ]),
    );
    expect(answer(machine, 'DIR *.TXT')).toBe('\r\nA: README   TXT : NOTE     TXT : NOTE2    TXT\r\nA>');
    expect(answer(machine, 'DIR NOTE?.TXT')).toBe('\r\nA: NOTE     TXT : NOTE2    TXT\r\nA>');
    expect(answer(machine, 'DIR N*.*')).toBe('\r\nA: NOTE     TXT : NOEXT        : NOTE2    TXT\r\nA>');
    expect(answer(machine, 'DIR NOEXT')).toBe('\r\nA: NOEXT       \r\nA>');
    expect(answer(machine, 'DIR NOTE')).toBe('\r\nNo file\r\nA>');
    expect(answer(machine, 'DIR data.bin')).toBe('\r\nA: DATA     BIN\r\nA>');
    expect(answer(machine, 'DIR *.ZZZ')).toBe('\r\nNo file\r\nA>');
  });

  it('ドライブを書くと、そのドライブ（今のドライブは替わらない）。行の頭の文字は、見たドライブ', () => {
    const machine = booted(sampleDisk(), buildDisk([{ name: 'ONB.DAT', data: bytesOf('b') }]));
    expect(answer(machine, 'DIR B:')).toBe('\r\nB: ONB      DAT\r\nA>');
    expect(answer(machine, 'DIR B:*.TXT')).toBe('\r\nNo file\r\nA>');
    expect(answer(machine, 'B:')).toBe('\r\nB>');
    expect(answer(machine, 'DIR')).toBe('\r\nB: ONB      DAT\r\nB>');
    expect(answer(machine, 'DIR A:NOTE.*')).toBe('\r\nA: NOTE     TXT\r\nB>');
  });

  it('16 KB を越えるファイル（件が 2 つ以上）も、1 回だけ出す', () => {
    const machine = booted(buildDisk([{ name: 'BIG.DAT', data: new Uint8Array(40_000).fill(0x41) }, { name: 'S.X', data: bytesOf('s') }]));
    expect(answer(machine, 'DIR')).toBe('\r\nA: BIG      DAT : S        X  \r\nA>');
  });

  it('ほかのユーザー番号の件と、消した件は出さない。名前の上の桁（属性）は落として出す', () => {
    const image = sampleDisk();
    const directory = recordOffset(0);
    // 1 件目（README.TXT）をユーザー 1 に、2 件目（NOTE.TXT）の拡張子の 1 文字目に属性の桁を立てる。
    image[directory] = 0x01;
    image[directory + 32 + 9] = (image[directory + 32 + 9] ?? 0) | 0x80;
    const machine = booted(image);
    expect(answer(machine, 'DIR')).toBe('\r\nA: NOTE     TXT : DATA     BIN\r\nA>');
    expect(answer(machine, 'DIR NOTE.TXT')).toBe('\r\nA: NOTE     TXT\r\nA>');
  });

  it('無いドライブを書くと、BDOS の誤りの文を出して、プロンプトに戻る', () => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'DIR C:')).toBe('\r\nBdos Err: Select\r\n\r\nA>');
    expect(answer(machine, 'DIR')).toContain('README');
  });
});

describe('TYPE', () => {
  it('ファイルの中身を、0x1A の前まで出す', () => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'TYPE README.TXT')).toBe(`\r\n${README}\r\nA>`);
    expect(answer(machine, 'type note.txt')).toBe('\r\nnote\r\nA>');
  });

  it('128 バイトちょうど（0x1A が無い）と、2 レコード以上のファイル', () => {
    const exact = 'x'.repeat(126) + '\r\n';
    const long = Array.from({ length: 20 }, (_, index) => `line ${index} of the long file\r\n`).join('');
    const machine = booted(buildDisk([{ name: 'EXACT.TXT', data: bytesOf(exact) }, { name: 'LONG.TXT', data: bytesOf(long) }]));
    expect(answer(machine, 'TYPE EXACT.TXT')).toBe(`\r\n${exact}\r\nA>`);
    expect(long.length).toBeGreaterThan(256);
    expect(answer(machine, 'TYPE LONG.TXT')).toBe(`\r\n${long}\r\nA>`);
  });

  it('16 KB を越えるファイル（件が 2 つ以上）も、終わりまで出す', () => {
    const long = Array.from({ length: 1100 }, (_, index) => `${String(index).padStart(4, '0')} abcdefghijklmnopqrstuvwxyz\r\n`).join('');
    expect(long.length).toBeGreaterThan(2 * 16_384);
    const machine = booted(buildDisk([{ name: 'S.X', data: bytesOf('s') }, { name: 'HUGE.TXT', data: bytesOf(long) }]));
    expect(answer(machine, 'TYPE HUGE.TXT')).toBe(`\r\n${long}\r\nA>`);
  });

  it('ドライブを書ける', () => {
    const machine = booted(sampleDisk(), buildDisk([{ name: 'ONB.TXT', data: bytesOf('on b') }]));
    expect(answer(machine, 'TYPE B:ONB.TXT')).toBe('\r\non b\r\nA>');
    expect(answer(machine, 'TYPE ONB.TXT')).toBe('\r\nNo file\r\nA>');
  });

  it('無いファイルは No file。名前が無い・* や ? があるときは、? を付けて答える', () => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'TYPE NOTHING.TXT')).toBe('\r\nNo file\r\nA>');
    expect(answer(machine, 'TYPE')).toBe('\r\n?\r\nA>');
    expect(answer(machine, 'TYPE *.TXT')).toBe('\r\n*.TXT?\r\nA>');
    expect(answer(machine, 'TYPE NOTE?.TXT')).toBe('\r\nNOTE?.TXT?\r\nA>');
    expect(answer(machine, 'TYPE ?OTE.TXT')).toBe('\r\n?OTE.TXT?\r\nA>');
    expect(answer(machine, 'TYPE NOTE.TX?')).toBe('\r\nNOTE.TX??\r\nA>');
    expect(answer(machine, 'TYPE  NOTE.TX?  X')).toBe('\r\nNOTE.TX??\r\nA>');
  });

  it('出している間にキーを押すと、そのレコードで止まる（押したキーは捨てる）', () => {
    const long = Array.from({ length: 20 }, (_, index) => `line ${index} of the long file\r\n`).join('');
    const machine = booted(buildDisk([{ name: 'LONG.TXT', data: bytesOf(long) }]));
    expect(machine.type('TYPE LONG.TXT\rq')).toBe(`TYPE LONG.TXT\r\r\n${long.slice(0, 128)}\r\nA>`);
  });
});

describe('ERA', () => {
  it('ファイルを消す（ディスクの空きが戻る）', () => {
    const machine = booted(sampleDisk());
    const before = diskUsage(machine.disk.readMedium(0));
    expect(answer(machine, 'ERA DATA.BIN')).toBe('\r\nA>');
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(['NOTE.TXT', 'README.TXT']);
    expect(diskUsage(image).freeBlocks).toBe(before.freeBlocks + 1);
    expect(diskUsage(image).freeEntries).toBe(before.freeEntries + 1);
    expect(readFile(image, 'README.TXT')?.subarray(0, README.length)).toEqual(bytesOf(README));
    expect(answer(machine, 'DIR')).toBe('\r\nA: README   TXT : NOTE     TXT\r\nA>');
  });

  it('* と ? で、合うものをまとめて消す', () => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'era *.txt')).toBe('\r\nA>');
    expect(names(machine.disk.readMedium(0))).toEqual(['DATA.BIN']);
  });

  it('16 KB を越えるファイルは、すべての件を消す', () => {
    const machine = booted(buildDisk([{ name: 'BIG.DAT', data: new Uint8Array(40_000).fill(0x41) }, { name: 'S.X', data: bytesOf('s') }]));
    expect(answer(machine, 'ERA BIG.DAT')).toBe('\r\nA>');
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(['S.X']);
    expect(diskUsage(image)).toMatchObject({ usedBlocks: 1, usedEntries: 1 });
  });

  it('無いファイルは No file。名前が無ければ ? を付けて答える', () => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'ERA NOTHING')).toBe('\r\nNo file\r\nA>');
    expect(answer(machine, 'ERA')).toBe('\r\n?\r\nA>');
    expect(names(machine.disk.readMedium(0))).toHaveLength(3);
  });

  it.each(['Y', 'y'])('*.* のときは確かめる。%s で、すべて消す', (reply) => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'ERA *.*')).toBe('\r\nALL (Y/N)?');
    expect(machine.line(reply)).toBe(`${reply}\r\r\nA>`);
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual([]);
    expect(diskUsage(image)).toMatchObject({ usedBlocks: 0, usedEntries: 0 });
    // 消すのは、ディレクトリの件の先頭の印だけ（ファイルの中身のブロックは、そのまま残る）。
    expect(readFile(image, 'README.TXT')).toBeUndefined();
    expect(answer(machine, 'DIR')).toBe('\r\nNo file\r\nA>');
  });

  it.each(['N', '', 'YES', 'X', ' '])('*.* の確かめに、Y のほか（「%s」）を答えると、消さない', (reply) => {
    const machine = booted(sampleDisk());
    const before = machine.disk.readMedium(0);
    machine.line('ERA *.*');
    expect(machine.line(reply)).toBe(`${reply}\r\r\nA>`);
    expect(machine.disk.readMedium(0)).toEqual(before);
  });

  it('ドライブを書ける（B: の *.* も確かめる）', () => {
    const machine = booted(sampleDisk(), sampleDisk());
    expect(answer(machine, 'ERA B:NOTE.TXT')).toBe('\r\nA>');
    expect(names(machine.disk.readMedium(1))).toEqual(['DATA.BIN', 'README.TXT']);
    expect(names(machine.disk.readMedium(0))).toHaveLength(3);
    expect(answer(machine, 'ERA B:*.*')).toBe('\r\nALL (Y/N)?');
    machine.line('Y');
    expect(names(machine.disk.readMedium(1))).toEqual([]);
    expect(names(machine.disk.readMedium(0))).toHaveLength(3);
  });

  it('ほかのユーザー番号の件は消さない', () => {
    const image = sampleDisk();
    image[recordOffset(0)] = 0x01;
    const machine = booted(image);
    machine.line('ERA *.*');
    machine.line('Y');
    const after = machine.disk.readMedium(0);
    expect(after[recordOffset(0)]).toBe(0x01);
    expect(diskUsage(after).usedEntries).toBe(1);
  });
});

describe('REN', () => {
  it('名前を替える（中身は変わらない）', () => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'REN NEW.DOC=README.TXT')).toBe('\r\nA>');
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(['DATA.BIN', 'NEW.DOC', 'NOTE.TXT']);
    expect(readFile(image, 'NEW.DOC')?.subarray(0, README.length)).toEqual(bytesOf(README));
    expect(answer(machine, 'ren x = note.txt')).toBe('\r\nA>');
    expect(names(machine.disk.readMedium(0))).toEqual(['DATA.BIN', 'NEW.DOC', 'X']);
  });

  it('16 KB を越えるファイルは、すべての件の名前を替える', () => {
    const data = Uint8Array.from({ length: 40_000 }, (_, index) => (index * 7) & 0xFF);
    const machine = booted(buildDisk([{ name: 'BIG.DAT', data }]));
    machine.line('REN LARGE.BIN=BIG.DAT');
    const image = machine.disk.readMedium(0);
    expect(listFiles(image)).toEqual([{ name: 'LARGE.BIN', size: 40_064, records: 313 }]);
    expect(readFile(image, 'LARGE.BIN')?.subarray(0, data.length)).toEqual(data);
  });

  it('新しい名前のファイルがあれば File exists、今の名前のファイルが無ければ No file（どちらも、何も変えない）', () => {
    const machine = booted(sampleDisk());
    const before = machine.disk.readMedium(0);
    expect(answer(machine, 'REN NOTE.TXT=README.TXT')).toBe('\r\nFile exists\r\nA>');
    expect(answer(machine, 'REN NEW.TXT=NOTHING.TXT')).toBe('\r\nNo file\r\nA>');
    expect(machine.disk.readMedium(0)).toEqual(before);
  });

  it('= が無い、名前が空、* や ? があるときは、? を付けて答える（何も変えない）', () => {
    const machine = booted(sampleDisk());
    const before = machine.disk.readMedium(0);
    expect(answer(machine, 'REN NEW.TXT')).toBe('\r\nNEW.TXT?\r\nA>');
    expect(answer(machine, 'REN NEW.TXT README.TXT')).toBe('\r\nNEW.TXT?\r\nA>');
    expect(answer(machine, 'REN')).toBe('\r\n?\r\nA>');
    expect(answer(machine, 'REN =README.TXT')).toBe('\r\n=README.TXT?\r\nA>');
    expect(answer(machine, 'REN NEW.TXT=')).toBe('\r\nNEW.TXT=?\r\nA>');
    expect(answer(machine, 'REN *.DOC=README.TXT')).toBe('\r\n*.DOC=README.TXT?\r\nA>');
    expect(answer(machine, 'REN NEW.DOC=*.TXT')).toBe('\r\nNEW.DOC=*.TXT?\r\nA>');
    // 拡張子だけの名前（名前の無いファイルは、作らない）。
    expect(answer(machine, 'REN .TXT=README.TXT')).toBe('\r\n.TXT=README.TXT?\r\nA>');
    expect(answer(machine, 'REN NEW.TXT=.TXT')).toBe('\r\nNEW.TXT=.TXT?\r\nA>');
    expect(answer(machine, 'REN B:.X=NOTE.TXT')).toBe('\r\nB:.X=NOTE.TXT?\r\nA>');
    expect(machine.disk.readMedium(0)).toEqual(before);
  });

  it('ドライブは、どちらの側に書いてもよい。2 つが違えば、? を付けて答える', () => {
    const machine = booted(sampleDisk(), sampleDisk());
    expect(answer(machine, 'REN B:ONE.TXT=NOTE.TXT')).toBe('\r\nA>');
    expect(names(machine.disk.readMedium(1))).toEqual(['DATA.BIN', 'ONE.TXT', 'README.TXT']);
    expect(answer(machine, 'REN TWO.TXT=B:ONE.TXT')).toBe('\r\nA>');
    expect(names(machine.disk.readMedium(1))).toEqual(['DATA.BIN', 'README.TXT', 'TWO.TXT']);
    expect(answer(machine, 'REN B:THREE.TXT=B:TWO.TXT')).toBe('\r\nA>');
    expect(names(machine.disk.readMedium(1))).toEqual(['DATA.BIN', 'README.TXT', 'THREE.TXT']);
    expect(answer(machine, 'REN A:FOUR.TXT=B:THREE.TXT')).toBe('\r\nA:FOUR.TXT=B:THREE.TXT?\r\nA>');
    // B: の File exists は、B: を見る（A: に同じ名前があっても、関係ない）。
    expect(answer(machine, 'REN B:NOTE.TXT=B:THREE.TXT')).toBe('\r\nA>');
    expect(names(machine.disk.readMedium(0))).toEqual(['DATA.BIN', 'NOTE.TXT', 'README.TXT']);
  });
});

describe('HELP', () => {
  const HELP = [
    'Commands',
    '  DIR [name]       list files (* and ? are wildcards)',
    '  TYPE name        show a text file',
    '  ERA name         erase files',
    '  REN new=old      rename a file',
    '  A:  B:           change the drive',
    '  name [args]      run name.COM (try DIR *.COM)',
    '  HELP             show this list',
  ];
  const HELLO = `
        LD   DE,TEXT
        LD   C,9
        CALL BDOS
        RET
TEXT:   DB   "Hello from COM$"
`;

  it('組み込みのコマンドの一覧を出す（改行してから。終わりは、プロンプトの前の改行だけ）', () => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'HELP')).toBe(`\r\n${HELP.join('\r\n')}\r\nA>`);
  });

  it('小文字でも、後ろに何を書いても、B: でも、同じ一覧', () => {
    const machine = booted(sampleDisk());
    const text = `\r\n${HELP.join('\r\n')}\r\n`;
    expect(answer(machine, 'help')).toBe(`${text}A>`);
    expect(answer(machine, 'HELP DIR')).toBe(`${text}A>`);
    expect(answer(machine, '  HELP  *.* =x')).toBe(`${text}A>`);
    expect(answer(machine, 'B:')).toBe('\r\nB>');
    expect(answer(machine, 'HELP')).toBe(`${text}B>`);
  });

  it('どの行も、ターミナルの幅（80 桁）に収まる', () => {
    expect(HELP.filter((line) => line.length >= 80)).toEqual([]);
  });

  it('ディスクを使わない（ディスクの中身も、入れ替えの印も、そのまま）', () => {
    const machine = booted(sampleDisk());
    // ホストが A: を、形の無い中身（全部 0x00）に入れ替える: ディスクを読むコマンドなら、ここで印を消す。
    machine.disk.setMedium(0, new Uint8Array(createBlankDisk().length));
    const status = machine.disk.getState().status;
    expect(answer(machine, 'HELP')).toBe(`\r\n${HELP.join('\r\n')}\r\nA>`);
    expect(machine.disk.getState().status).toBe(status);
    expect(machine.disk.readMedium(0).every((byte) => byte === 0)).toBe(true);
  });

  it('HELP.COM があっても、HELP は一覧を出す。ドライブを付けると、ファイルを呼ぶ。拡張子を付けると、? で答える', async () => {
    const machine = booted(sampleDisk([{ name: 'HELP.COM', data: await assembleCom(HELLO) }]));
    expect(answer(machine, 'HELP')).toBe(`\r\n${HELP.join('\r\n')}\r\nA>`);
    expect(answer(machine, 'A:HELP')).toBe('\r\nHello from COM\r\nA>');
    expect(answer(machine, 'HELP.X')).toBe('\r\nHELP.X?\r\nA>');
    expect(answer(machine, 'HELPX')).toBe('\r\nHELPX?\r\nA>');
    expect(answer(machine, 'HEL')).toBe('\r\nHEL?\r\nA>');
  });

  it('一覧にある名前は、どれも組み込み（.COM の無いディスクで、? で答えない）。一覧に無い名前は、? で答える', () => {
    const listed = HELP.flatMap((line) => /^ {2}([A-Z]+) /.exec(line)?.[1] ?? []);
    expect(listed).toEqual(['DIR', 'TYPE', 'ERA', 'REN', 'HELP']);
    const machine = booted(sampleDisk());
    for (const name of listed) {
      // 引数の無い TYPE・ERA・REN は、「?」だけで答える（名前に ? を付けた答えには、ならない）。
      expect(answer(machine, name)).not.toBe(`\r\n${name}?\r\nA>`);
    }
    for (const name of ['SAVE', 'USER', 'STAT', 'PIP', '?']) {
      expect(answer(machine, name)).toBe(`\r\n${name}?\r\nA>`);
    }
  });

  it('初期ディスクの README.TXT の「Commands」は、HELP の一覧と同じ文', () => {
    const readme = readFileSync(new URL('../../os/cpm/disk/README.TXT', import.meta.url), 'utf8');
    expect(readme).toContain(`\n${HELP.join('\n')}\n\n`);
  });
});

describe('.COM の実行', () => {
  const HELLO = `
        LD   DE,TEXT
        LD   C,9
        CALL BDOS
        RET
TEXT:   DB   "Hello from COM$"
`;

  it('名前を打つと、名前.COM を 0x0100 に読んで呼ぶ（改行してから）。RET で、プロンプトに戻る', async () => {
    const hello = await assembleCom(HELLO);
    const machine = booted(sampleDisk([{ name: 'HELLO.COM', data: hello }]));
    expect(answer(machine, 'HELLO')).toBe('\r\nHello from COM\r\nA>');
    expect(answer(machine, 'hello')).toBe('\r\nHello from COM\r\nA>');
    expect(machine.peek(TPA, hello.length)).toEqual(Array.from(hello));
  });

  it('ほかのコマンド（TYPE）の後でも、プログラムを先頭から読む', async () => {
    const machine = booted(sampleDisk([{ name: 'HELLO.COM', data: await assembleCom(HELLO) }]));
    expect(answer(machine, 'TYPE NOTE.TXT')).toBe('\r\nnote\r\nA>');
    expect(answer(machine, 'HELLO')).toBe('\r\nHello from COM\r\nA>');
  });

  it('名前が空のコマンド（ドライブと引数だけ）は、名前が空の .COM があっても、呼ばない', async () => {
    const image = sampleDisk([{ name: 'X.COM', data: await assembleCom(HELLO) }]);
    // 4 件目（X.COM）の名前を、空白だけにする。
    image.fill(0x20, recordOffset(0) + 3 * 32 + 1, recordOffset(0) + 3 * 32 + 9);
    const machine = booted(image);
    expect(answer(machine, 'A: X')).toBe('\r\nA:?\r\nA>');
  });

  it('無い名前、拡張子を付けた名前、* や ? のある名前は、? を付けて答える', async () => {
    const machine = booted(sampleDisk([{ name: 'HELLO.COM', data: await assembleCom(HELLO) }]));
    expect(answer(machine, 'NOPE')).toBe('\r\nNOPE?\r\nA>');
    expect(answer(machine, 'NOPE ARG')).toBe('\r\nNOPE?\r\nA>');
    expect(answer(machine, 'HELLO.COM')).toBe('\r\nHELLO.COM?\r\nA>');
    expect(answer(machine, 'README.TXT')).toBe('\r\nREADME.TXT?\r\nA>');
    expect(answer(machine, 'HEL*')).toBe('\r\nHEL*?\r\nA>');
    expect(answer(machine, '.COM')).toBe('\r\n.COM?\r\nA>');
  });

  it('組み込みのコマンドの名前でも、ドライブか拡張子を付けると、ファイルを探す', async () => {
    const machine = booted(sampleDisk([{ name: 'DIR.COM', data: await assembleCom(HELLO) }]));
    expect(answer(machine, 'A:DIR')).toBe('\r\nHello from COM\r\nA>');
    expect(answer(machine, 'DIR.X')).toBe('\r\nDIR.X?\r\nA>');
    expect(answer(machine, 'DIR')).toContain('README');
    expect(answer(machine, 'DIRX')).toBe('\r\nDIRX?\r\nA>');
    expect(answer(machine, 'TYP README.TXT')).toBe('\r\nTYP?\r\nA>');
  });

  it('ドライブを書くと、そのドライブから読む（今のドライブは替わらない）', async () => {
    const machine = booted(sampleDisk(), buildDisk([{ name: 'HELLO.COM', data: await assembleCom(HELLO) }]));
    expect(answer(machine, 'HELLO')).toBe('\r\nHELLO?\r\nA>');
    expect(answer(machine, 'B:HELLO')).toBe('\r\nHello from COM\r\nA>');
    expect(answer(machine, 'B:')).toBe('\r\nB>');
    expect(answer(machine, 'HELLO')).toBe('\r\nHello from COM\r\nB>');
  });

  it.each([
    ['RET', 'RET'],
    ['JP 0', 'JP   0'],
    ['BDOS 0', 'LD   C,0\n        CALL BDOS'],
  ])('%s で終わると、プロンプトに戻る（今のドライブは、プログラムが選んだもの）', async (_name, ending) => {
    const program = await assembleCom(`
        LD   E,1
        LD   C,14
        CALL BDOS
        LD   E,'!'
        LD   C,2
        CALL BDOS
        ${ending}
`);
    const machine = booted(sampleDisk([{ name: 'TOB.COM', data: program }]));
    expect(answer(machine, 'TOB')).toBe('\r\n!\r\nB>');
    expect(answer(machine, 'A:')).toBe('\r\nA>');
    expect(answer(machine, 'TOB')).toBe('\r\n!\r\nB>');
  });

  it('引数を、0x0080（長さ・文字・0）と、0x005C・0x006C（FCB の形）に置く。大文字にする', async () => {
    const program = await assembleCom(`
        RET
`);
    const machine = booted(sampleDisk([{ name: 'ARGS.COM', data: program }]));
    machine.line('args  b:one.txt  two.d extra');
    const tail = '  B:ONE.TXT  TWO.D EXTRA';
    expect(machine.peek(0x0080, tail.length + 2)).toEqual([tail.length, ...Array.from(bytesOf(tail)), 0]);
    expect(machine.peek(0x005C, 16)).toEqual([2, ...Array.from(bytesOf('ONE     TXT')), 0, 0, 0, 0]);
    expect(machine.peek(0x006C, 16)).toEqual([0, ...Array.from(bytesOf('TWO     D  ')), 0, 0, 0, 0]);
    expect(machine.peek(0x007C, 1)).toEqual([0]);
  });

  it.each([';', '<', '>', ',', '[', ']', '='])('名前は、区切りの文字（%s）で終わる', async (delimiter) => {
    const machine = booted(sampleDisk([{ name: 'ARGS.COM', data: await assembleCom('        RET\n') }]));
    machine.line(`ARGS AB${delimiter}CD`);
    expect(machine.peek(0x005C, 12)).toEqual([0, ...Array.from(bytesOf('AB         '))]);
    // 2 つ目は、区切りの文字の所から読むので、空の名前になる。
    expect(machine.peek(0x006C, 12)).toEqual([0, ...Array.from(bytesOf('           '))]);
  });

  it('名前の 9 文字目から・拡張子の 4 文字目からは捨てる。ドライブは、英字 1 文字と : の組だけ', async () => {
    const machine = booted(sampleDisk([{ name: 'ARGS.COM', data: await assembleCom('        RET\n') }]));
    machine.line('ARGS ABCDEFGHIJK.TXTX P:LONGNAMES.Q');
    expect(machine.peek(0x005C, 12)).toEqual([0, ...Array.from(bytesOf('ABCDEFGHTXT'))]);
    expect(machine.peek(0x006C, 12)).toEqual([16, ...Array.from(bytesOf('LONGNAMEQ  '))]);
    machine.line('ARGS 1:X @:Y');
    expect(machine.peek(0x005C, 12)).toEqual([0, ...Array.from(bytesOf('1          '))]);
    machine.line('ARGS Z:X [:Y');
    expect(machine.peek(0x005C, 12)).toEqual([26, ...Array.from(bytesOf('X          '))]);
    machine.line('ARGS ^:X');
    expect(machine.peek(0x005C, 12)).toEqual([0, ...Array.from(bytesOf('^          '))]);
    // * の後ろの文字は捨てる。
    machine.line('ARGS A*B.T*X');
    expect(machine.peek(0x005C, 12)).toEqual([0, ...Array.from(bytesOf('A???????T??'))]);
  });

  it('プログラムを読んだ後、DMA は 0x0080 に戻っている（プログラムは、決めずに読み書きできる）', async () => {
    const program = await assembleCom(`
        LD   DE,FILE
        LD   C,15
        CALL BDOS
        LD   DE,FILE
        LD   C,20
        CALL BDOS
        LD   A,(0x0080)
        LD   E,A
        LD   C,2
        CALL BDOS
        RET
FILE:   DB   0,"NOTE    TXT",0,0,0,0
        DB   0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
`);
    const machine = booted(sampleDisk([{ name: 'FIRST.COM', data: program }]));
    expect(answer(machine, 'FIRST XYZ')).toBe('\r\nn\r\nA>');
  });

  it('引数が無ければ、長さ 0 と、空白の名前の FCB。* は ? に広げる', async () => {
    const machine = booted(sampleDisk([{ name: 'ARGS.COM', data: await assembleCom('        RET\n') }]));
    machine.board.memory.load(0x005C, new Uint8Array(0xA4).fill(0xEE));
    machine.line('ARGS');
    expect(machine.peek(0x007C, 1)).toEqual([0]);
    expect(machine.peek(0x0080, 2)).toEqual([0, 0]);
    expect(machine.peek(0x005C, 16)).toEqual([0, ...Array.from(bytesOf(' '.repeat(11))), 0, 0, 0, 0]);
    expect(machine.peek(0x006C, 16)).toEqual([0, ...Array.from(bytesOf(' '.repeat(11))), 0, 0, 0, 0]);
    machine.line('ARGS *.TXT A*.?');
    expect(machine.peek(0x0080, 13)).toEqual([11, ...Array.from(bytesOf(' *.TXT A*.?')), 0]);
    expect(machine.peek(0x005C, 12)).toEqual([0, ...Array.from(bytesOf('????????TXT'))]);
    expect(machine.peek(0x006C, 12)).toEqual([0, ...Array.from(bytesOf('A????????  '))]);
  });

  it('いちばん長い行（127 文字）でも、引数は 0x0080〜0x00FF に収まり、TPA を壊さない', async () => {
    const machine = booted(sampleDisk([{ name: 'A.COM', data: await assembleCom('        RET\n') }]));
    const tail = ` ${'X'.repeat(125)}`;
    machine.line(`A${tail}`);
    expect(machine.peek(0x0080, 128)).toEqual([126, ...Array.from(bytesOf(tail)), 0]);
    expect(machine.peek(TPA, 1)).toEqual([0xC9]);
  });

  it('プログラムには、OS の中の小さなスタックを渡す（戻り先を 1 つ積んである）', async () => {
    const program = await assembleCom(`
        LD   (0x0200),SP
        POP  HL
        LD   (0x0202),HL
        PUSH HL
        RET
`);
    const machine = booted(sampleDisk([{ name: 'STACK.COM', data: program }]));
    expect(answer(machine, 'STACK')).toBe('\r\n\r\nA>');
    expect(machine.word(0x0200)).toBeGreaterThanOrEqual(OS_DATA + 32);
    expect(machine.word(0x0200)).toBeLessThan(0xFF00);
    // 戻り先は、OS のコードの中（ウォームブート）。
    expect(machine.word(0x0202)).toBeGreaterThanOrEqual(OS_BASE);
    expect(machine.word(0x0202)).toBeLessThan(OS_DATA);
  });

  it('2 レコード以上のプログラムも、終わりまで読む', async () => {
    const program = await assembleCom(`
        JP   FAR
        DS   1000
FAR:    LD   DE,TEXT
        LD   C,9
        CALL BDOS
        RET
TEXT:   DB   "far$"
`);
    expect(program.length).toBeGreaterThan(1000);
    const machine = booted(sampleDisk([{ name: 'FAR.COM', data: program }]));
    expect(answer(machine, 'FAR')).toBe('\r\nfar\r\nA>');
  });

  it('TPA にちょうど入る大きさ（52,992 バイト）のプログラムは、読んで呼ぶ。OS は壊れない', async () => {
    const data = new Uint8Array(OS_BASE - TPA).fill(0x00);
    // 呼ばれたことが分かるように、1 文字を出して戻る。
    data.set(await assembleCom(`
        LD   E,"!"
        LD   C,2
        CALL BDOS
        RET
`));
    data[data.length - 1] = 0x77;
    const machine = booted(buildDisk([{ name: 'FULL.COM', data }]));
    expect(answer(machine, 'FULL')).toBe('\r\n!\r\nA>');
    expect(machine.peek(OS_BASE - 1, 1)).toEqual([0x77]);
    expect(machine.peek(OS_BASE, 1)).toEqual([0xC3]);
    expect(answer(machine, 'DIR')).toBe('\r\nA: FULL     COM\r\nA>');
  });

  it('空（0 バイト）の .COM は、呼ばずに Bad load を出す（メモリに残っている、前のプログラムを呼ばない）', async () => {
    const mark = await assembleCom(`
        LD   E,"!"
        LD   C,2
        CALL BDOS
        RET
`);
    const disk = buildDisk([{ name: 'MARK.COM', data: mark }, { name: 'EMPTY.COM', data: new Uint8Array(0) }]);
    // 起動してすぐ（TPA は 0）。
    expect(answer(booted(disk), 'EMPTY')).toBe('\r\nBad load\r\nA>');
    // 前のプログラムが、TPA に残っているとき。
    const machine = booted(disk);
    expect(answer(machine, 'MARK')).toBe('\r\n!\r\nA>');
    expect(answer(machine, 'EMPTY')).toBe('\r\nBad load\r\nA>');
    expect(answer(machine, 'EMPTY ARG')).toBe('\r\nBad load\r\nA>');
    // 読み書きの場所は、既定に戻っている（次のコマンドが、TPA を壊さない）。
    expect(answer(machine, 'DIR')).toBe('\r\nA: MARK     COM : EMPTY    COM\r\nA>');
    expect(machine.peek(TPA, mark.length)).toEqual(Array.from(mark));
  });

  it('TPA に入らない大きさのプログラムは、呼ばずに Bad load を出す。OS は壊れない', async () => {
    const data = new Uint8Array(OS_BASE - TPA + 1).fill(0xAA);
    const machine = booted(buildDisk([{ name: 'HUGE.COM', data }]));
    expect(answer(machine, 'HUGE')).toBe('\r\nBad load\r\nA>');
    expect(machine.peek(OS_BASE, 1)).toEqual([0xC3]);
    expect(answer(machine, 'DIR')).toBe('\r\nA: HUGE     COM\r\nA>');
  });

  it('プログラムが DMA を替えたまま終わっても、次のコマンドは動く', async () => {
    const program = await assembleCom(`
        LD   DE,0x4000
        LD   C,26
        CALL BDOS
        RET
`);
    const machine = booted(sampleDisk([{ name: 'DMA.COM', data: program }]));
    machine.line('DMA');
    expect(answer(machine, 'DIR')).toBe('\r\nA: README   TXT : NOTE     TXT : DATA     BIN : DMA      COM\r\nA>');
    expect(answer(machine, 'TYPE NOTE.TXT')).toBe('\r\nnote\r\nA>');
  });
});

describe('ASCII でない文字のある行', () => {
  it('受けない（先頭の語に ? を付けて答える）。名前の上の桁だけが違うファイルを、同じファイルとして扱わない', () => {
    const machine = booted(sampleDisk());
    const before = machine.disk.readMedium(0);
    // 0xD2 は、'R' の上の桁を立てたもの（BDOS は、名前の上の桁を見ずに比べる）。
    for (const [command, word] of [
      ['TYPE \u00D2EADME.TXT', 'TYPE'],
      ['ERA \u00D2EADME.TXT', 'ERA'],
      ['REN X.TXT=\u00D2EADME.TXT', 'REN'],
      ['DIR \u00C1', 'DIR'],
      ['\u00C4IR', '\u00C4IR'],
      ['dir \u00FF', 'DIR'],
    ] as const) {
      expect(answer(machine, command)).toBe(`\r\n${word}?\r\nA>`);
    }
    expect(machine.disk.readMedium(0)).toEqual(before);
    expect(answer(machine, 'TYPE NOTE.TXT')).toBe('\r\nnote\r\nA>');
  });
});

describe('ホストがディスクを入れ替える', () => {
  it('プロンプトで待っている間に入れ替えると、次のコマンドは、新しいディスクを見る', () => {
    const machine = booted(sampleDisk());
    expect(answer(machine, 'DIR')).toContain('README');
    machine.disk.setMedium(0, buildDisk([{ name: 'OTHER.TXT', data: bytesOf('other') }]));
    expect(answer(machine, 'DIR')).toBe('\r\nA: OTHER    TXT\r\nA>');
    expect(answer(machine, 'TYPE OTHER.TXT')).toBe('\r\nother\r\nA>');
    machine.disk.setMedium(0, createBlankDisk());
    expect(answer(machine, 'DIR')).toBe('\r\nNo file\r\nA>');
  });

  it('使っていない側のドライブを入れ替えても、気づく', () => {
    const machine = booted(sampleDisk(), createBlankDisk());
    expect(answer(machine, 'DIR B:')).toBe('\r\nNo file\r\nA>');
    machine.disk.setMedium(1, buildDisk([{ name: 'ONB.TXT', data: bytesOf('b') }]));
    expect(answer(machine, 'DIR')).toContain('README');
    expect(answer(machine, 'DIR B:')).toBe('\r\nB: ONB      TXT\r\nA>');
  });

  it('OS が書き換えたディスクは、src/disk から見て、正しい形のまま', () => {
    const machine = booted(sampleDisk());
    machine.line('REN A.A=README.TXT');
    machine.line('ERA NOTE.TXT');
    const image = machine.disk.readMedium(0);
    expect(checkDiskImage(image)).toBeUndefined();
    expect(listFiles(image)).toEqual([
      { name: 'A.A', size: 128, records: 1 },
      { name: 'DATA.BIN', size: 384, records: 3 },
    ]);
  });
});
