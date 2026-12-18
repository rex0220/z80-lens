// Z80 Lens DOS のサンプルのプログラム（os/cpm/apps/。C で書いた .COM。docs/architecture.md S3b-6 の (f)）。
// ビルド済みの hello.ihx・copy.ihx を .COM にしてディスクに入れ、OS の上で動かす。

import { describe, expect, it } from 'vitest';
import { DISK_DIRECTORY_ENTRIES, buildDisk, createBlankDisk, diskUsage, listFiles, readFile } from '../../src/disk';
import { parseIntelHex } from '../../src/loader';
import { Machine, OS_BASE, TPA, bytesOf, fcbName, loadCom, readBuilt, readSymbols, symbol } from './machine';

const HELLO = loadCom('hello.ihx');
const COPY = loadCom('copy.ihx');
const README = 'This is a text file.\r\nSecond line.\r\n';

function sampleDisk(extra: readonly { readonly name: string; readonly data: Uint8Array }[] = []): Uint8Array {
  return buildDisk([
    { name: 'HELLO.COM', data: HELLO },
    { name: 'COPY.COM', data: COPY },
    { name: 'README.TXT', data: bytesOf(README) },
    ...extra,
  ]);
}

function booted(a: Uint8Array = sampleDisk(), b: Uint8Array = createBlankDisk()): Machine {
  const machine = new Machine();
  machine.disk.setMedium(0, a);
  machine.disk.setMedium(1, b);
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

describe('サンプルの .COM のイメージ', () => {
  it.each(['hello.ihx', 'copy.ihx'])('%s は、0x0100 からのひと続き。先頭は、スタックを TPA の上の端に取る命令', (name) => {
    const result = parseIntelHex(readBuilt(name));
    if (!result.ok) {
      throw new Error(result.error.kind);
    }
    expect(result.program.segments).toHaveLength(1);
    expect(result.program.segments[0]?.address).toBe(TPA);
    // LD SP,(0x0006)
    expect(Array.from(loadCom(name).subarray(0, 4))).toEqual([0xED, 0x7B, 0x06, 0x00]);
  });

  it.each([
    ['hello', HELLO, 0],
    ['copy', COPY, 36],
  ])('%s の記号の一覧: コードは 0x0100 から、変数はコードと定数のすぐ後ろ', (name, image, dataSize) => {
    const symbols = readSymbols(`${name}.noi`);
    expect(symbol(symbols, 's__CODE')).toBe(TPA);
    expect(symbol(symbols, 's__DATA')).toBe(TPA + image.length);
    expect(symbol(symbols, 'l__DATA')).toBe(dataSize);
    // 初めの値を持つ変数（置く処理が無い）は、使っていない。
    expect(symbol(symbols, 'l__INITIALIZED')).toBe(0);
    expect(symbol(symbols, 'l__INITIALIZER')).toBe(0);
    expect(symbol(symbols, '_main')).toBeGreaterThan(TPA);
  });

  it('どちらも 1 KB に収まる（初期ディスクの 1 ブロック）', () => {
    expect(HELLO.length).toBeLessThanOrEqual(1024);
    expect(COPY.length).toBeLessThanOrEqual(1024);
  });
});

describe('HELLO', () => {
  it('挨拶を出して、プロンプトに戻る', () => {
    const machine = booted();
    expect(answer(machine, 'HELLO')).toBe('\r\nHello from C on Z80 Lens DOS!\r\n\r\nA>');
  });

  it('コマンドに続けて打った文字（大文字になる）を出す', () => {
    const machine = booted();
    expect(answer(machine, 'hello some text 123')).toBe('\r\nHello from C on Z80 Lens DOS!\r\nArguments: SOME TEXT 123\r\n\r\nA>');
  });

  it('いちばん長い引数（126 文字）も、そのまま出す', () => {
    const machine = booted(buildDisk([{ name: 'H.COM', data: HELLO }]));
    const tail = ` ${'ABCDEFGHIJ'.repeat(12)}12345`;
    expect(tail).toHaveLength(126);
    expect(answer(machine, `H${tail}`)).toBe(`\r\nHello from C on Z80 Lens DOS!\r\nArguments:${tail}\r\n\r\nA>`);
  });

  it('スタックは、TPA の上の端（0x0006 の値）から下へ取る。OS を壊さない', () => {
    const machine = booted();
    machine.board.memory.load(OS_BASE - 64, new Uint8Array(64).fill(0xEE));
    answer(machine, 'HELLO X');
    // 使ったスタック（TPA の上の端のすぐ下）は書き換わり、OS の先頭はそのまま。
    expect(machine.peek(OS_BASE - 2, 2)).not.toEqual([0xEE, 0xEE]);
    expect(machine.peek(OS_BASE, 1)).toEqual([0xC3]);
    expect(answer(machine, 'DIR')).toContain('HELLO');
  });

  it('B: に置いても、B:HELLO で動く', () => {
    const machine = booted(createBlankDisk(), buildDisk([{ name: 'HELLO.COM', data: HELLO }]));
    expect(answer(machine, 'B:HELLO')).toBe('\r\nHello from C on Z80 Lens DOS!\r\n\r\nA>');
  });
});

describe('COPY', () => {
  it('ファイルを、別のドライブへ写す（中身は同じ。元は変わらない）', () => {
    const machine = booted();
    const before = machine.disk.readMedium(0);
    expect(answer(machine, 'COPY README.TXT B:README.TXT')).toBe('\r\nCopied\r\n\r\nA>');
    expect(machine.disk.readMedium(0)).toEqual(before);
    const b = machine.disk.readMedium(1);
    expect(names(b)).toEqual(['README.TXT']);
    expect(readFile(b, 'README.TXT')).toEqual(readFile(before, 'README.TXT'));
    expect(answer(machine, 'TYPE B:README.TXT')).toBe(`\r\n${README}\r\nA>`);
  });

  it('同じドライブの、別の名前へ写す', () => {
    const machine = booted();
    expect(answer(machine, 'copy readme.txt second.txt')).toBe('\r\nCopied\r\n\r\nA>');
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(['COPY.COM', 'HELLO.COM', 'README.TXT', 'SECOND.TXT']);
    expect(readFile(image, 'SECOND.TXT')).toEqual(readFile(image, 'README.TXT'));
  });

  it.each([
    ['名前の 1 文字目', 'XEADME.TXT'],
    ['拡張子の最後の文字', 'README.TXU'],
  ])('%sだけが違う名前へも写す（同じファイルとみなさない）', (_label, target) => {
    const machine = booted();
    expect(answer(machine, `COPY README.TXT ${target}`)).toBe('\r\nCopied\r\n\r\nA>');
    const image = machine.disk.readMedium(0);
    expect(names(image)).toEqual(['COPY.COM', 'HELLO.COM', 'README.TXT', target].sort());
    expect(readFile(image, target)).toEqual(readFile(image, 'README.TXT'));
  });

  it('B: から A: へも、B: を今のドライブにしても写せる', () => {
    const machine = booted(sampleDisk(), buildDisk([{ name: 'ONB.DAT', data: bytesOf('on b') }]));
    expect(answer(machine, 'COPY B:ONB.DAT ONA.DAT')).toBe('\r\nCopied\r\n\r\nA>');
    expect(readFile(machine.disk.readMedium(0), 'ONA.DAT')?.subarray(0, 4)).toEqual(bytesOf('on b'));
    answer(machine, 'B:');
    expect(answer(machine, 'A:COPY ONB.DAT A:THIRD.DAT')).toBe('\r\nCopied\r\n\r\nB>');
    expect(readFile(machine.disk.readMedium(0), 'THIRD.DAT')?.subarray(0, 4)).toEqual(bytesOf('on b'));
    expect(answer(machine, 'A:COPY A:README.TXT R.TXT')).toBe('\r\nCopied\r\n\r\nB>');
    expect(names(machine.disk.readMedium(1))).toEqual(['ONB.DAT', 'R.TXT']);
  });

  it('16 KB を越えるファイル（件が 2 つ以上）も、終わりまで写す', () => {
    const data = Uint8Array.from({ length: 40_000 }, (_, index) => (index * 13 + (index >> 8)) & 0xFF);
    const machine = booted(sampleDisk([{ name: 'BIG.DAT', data }]));
    expect(answer(machine, 'COPY BIG.DAT B:BIG2.DAT')).toBe('\r\nCopied\r\n\r\nA>');
    const b = machine.disk.readMedium(1);
    expect(listFiles(b)).toEqual([{ name: 'BIG2.DAT', size: 40_064, records: 313 }]);
    expect(readFile(b, 'BIG2.DAT')?.subarray(0, data.length)).toEqual(data);
  });

  it('空のファイルも写せる', () => {
    const machine = booted(sampleDisk([{ name: 'EMPTY.DAT', data: new Uint8Array(0) }]));
    expect(answer(machine, 'COPY EMPTY.DAT B:EMPTY.DAT')).toBe('\r\nCopied\r\n\r\nA>');
    expect(listFiles(machine.disk.readMedium(1))).toEqual([{ name: 'EMPTY.DAT', size: 0, records: 0 }]);
  });

  it('写す先に同じ名前のファイルがあれば、置き換える（前の中身のブロックは、空きに戻る）', () => {
    const old = { name: 'README.TXT', data: new Uint8Array(20_000).fill(0x55) };
    const machine = booted(sampleDisk(), buildDisk([old]));
    expect(answer(machine, 'COPY README.TXT B:')).toBe('\r\nUsage: COPY source destination\r\n\r\nA>');
    expect(answer(machine, 'COPY README.TXT B:README.TXT')).toBe('\r\nCopied\r\n\r\nA>');
    const b = machine.disk.readMedium(1);
    expect(listFiles(b)).toEqual([{ name: 'README.TXT', size: 128, records: 1 }]);
    expect(readFile(b, 'README.TXT')?.subarray(0, README.length)).toEqual(bytesOf(README));
    expect(diskUsage(b)).toMatchObject({ usedBlocks: 1, usedEntries: 1 });
  });

  it('引数が足りなければ、使い方を出す（何も変えない）', () => {
    const machine = booted();
    const before = machine.disk.readMedium(0);
    expect(answer(machine, 'COPY')).toBe('\r\nUsage: COPY source destination\r\n\r\nA>');
    expect(answer(machine, 'COPY README.TXT')).toBe('\r\nUsage: COPY source destination\r\n\r\nA>');
    expect(machine.disk.readMedium(0)).toEqual(before);
  });

  it('1 つ目の名前が無ければ（ドライブだけ）、使い方を出す', () => {
    const machine = booted();
    expect(answer(machine, 'COPY B: X.TXT')).toBe('\r\nUsage: COPY source destination\r\n\r\nA>');
    expect(answer(machine, 'COPY README.TXT B:')).toBe('\r\nUsage: COPY source destination\r\n\r\nA>');
    expect(names(machine.disk.readMedium(0))).toEqual(['COPY.COM', 'HELLO.COM', 'README.TXT']);
    expect(names(machine.disk.readMedium(1))).toEqual([]);
  });

  it('* や ? は使えない（何も変えない）', () => {
    const machine = booted();
    const before = machine.disk.readMedium(0);
    expect(answer(machine, 'COPY *.TXT B:X.TXT')).toBe('\r\nWildcards are not supported\r\n\r\nA>');
    expect(answer(machine, 'COPY README.TXT B:X?.TXT')).toBe('\r\nWildcards are not supported\r\n\r\nA>');
    expect(answer(machine, 'COPY README.TX? B:X.TXT')).toBe('\r\nWildcards are not supported\r\n\r\nA>');
    // 名前の 1 文字目と、拡張子の最後の文字（どちらの引数でも）。
    expect(answer(machine, 'COPY ?EADME.TXT B:X.TXT')).toBe('\r\nWildcards are not supported\r\n\r\nA>');
    expect(answer(machine, 'COPY README.TXT B:?.TXT')).toBe('\r\nWildcards are not supported\r\n\r\nA>');
    expect(answer(machine, 'COPY README.TXT B:X.TX?')).toBe('\r\nWildcards are not supported\r\n\r\nA>');
    expect(machine.disk.readMedium(0)).toEqual(before);
    expect(names(machine.disk.readMedium(1))).toEqual([]);
  });

  it.each(['COPY README.TXT README.TXT', 'COPY README.TXT A:README.TXT', 'COPY A:README.TXT README.TXT'])(
    '同じファイルへは写さない（%s。元のファイルを消してしまわない）',
    (command) => {
      const machine = booted();
      const before = machine.disk.readMedium(0);
      expect(answer(machine, command)).toBe('\r\nSame file\r\n\r\nA>');
      expect(machine.disk.readMedium(0)).toEqual(before);
    },
  );

  it('名前の上の桁だけが違う 2 つも、同じファイルとして断る（BDOS は、上の桁を見ずに比べる）', () => {
    // CCP は、ASCII でない文字のある行を受けないので、FCB をじかに作って呼ぶ。
    const data = Uint8Array.from({ length: 129 * 128 }, (_, index) => (index * 5) & 0xFF);
    const disk = buildDisk([{ name: 'A', data }]);
    const name = Array.from(bytesOf(fcbName('A')));
    for (const [first, second] of [
      [name, [0xC1, ...name.slice(1)]],
      [[0xC1, ...name.slice(1)], name],
      [name, [...name.slice(0, 10), 0xA0]],
    ]) {
      const machine = booted(disk);
      machine.board.memory.load(0x005C, [0, ...(first ?? []), 0, 0, 0, 0]);
      machine.board.memory.load(0x006C, [0, ...(second ?? []), 0, 0, 0, 0]);
      expect(machine.exec(COPY)).toBe('Same file\r\n\r\nA>');
      expect(machine.disk.readMedium(0)).toEqual(disk);
    }
  });

  it('名前が同じでも、ドライブが違えば写す（今のドライブが B: のとき、A: と書いた側が A:）', () => {
    const machine = booted();
    answer(machine, 'B:');
    expect(answer(machine, 'A:COPY A:README.TXT README.TXT')).toBe('\r\nCopied\r\n\r\nB>');
    expect(names(machine.disk.readMedium(1))).toEqual(['README.TXT']);
    expect(answer(machine, 'A:COPY README.TXT B:README.TXT')).toBe('\r\nSame file\r\n\r\nB>');
  });

  it('元のファイルが無ければ No file（写す先に同じ名前のファイルがあっても、消さない）', () => {
    const machine = booted(sampleDisk(), buildDisk([{ name: 'KEEP.TXT', data: bytesOf('keep') }]));
    const before = machine.disk.readMedium(1);
    expect(answer(machine, 'COPY NOTHING.TXT B:KEEP.TXT')).toBe('\r\nNo file\r\n\r\nA>');
    expect(machine.disk.readMedium(1)).toEqual(before);
  });

  it('写す先のディレクトリがいっぱいなら Directory full', () => {
    const files = Array.from({ length: DISK_DIRECTORY_ENTRIES }, (_, index) => ({ name: `F${index}.X`, data: bytesOf('z') }));
    const full = buildDisk(files);
    const machine = booted(sampleDisk(), full);
    expect(answer(machine, 'COPY README.TXT B:NEW.TXT')).toBe('\r\nDirectory full\r\n\r\nA>');
    expect(machine.disk.readMedium(1)).toEqual(full);
  });

  it('写す先のディスクに入りきらなければ Disk full。途中までのファイルは消す（空きが戻る）', () => {
    const data = Uint8Array.from({ length: 30_000 }, (_, index) => index & 0xFF);
    // B: の空きを 10 KB にする。
    const filler = { name: 'FILLER.DAT', data: new Uint8Array((241 - 10) * 1024).fill(0x33) };
    const machine = booted(sampleDisk([{ name: 'BIG.DAT', data }]), buildDisk([filler]));
    const before = diskUsage(machine.disk.readMedium(1));
    expect(before.freeBlocks).toBe(10);
    expect(answer(machine, 'COPY BIG.DAT B:BIG.DAT')).toBe('\r\nDisk full\r\n\r\nA>');
    const b = machine.disk.readMedium(1);
    expect(names(b)).toEqual(['FILLER.DAT']);
    expect(diskUsage(b)).toEqual(before);
    // 消した後は、入る大きさのファイルを写せる。
    expect(answer(machine, 'COPY README.TXT B:README.TXT')).toBe('\r\nCopied\r\n\r\nA>');
    expect(names(machine.disk.readMedium(1))).toEqual(['FILLER.DAT', 'README.TXT']);
  });

  it('COPY で COPY 自身を写しても、写した先のプログラムが動く', () => {
    const machine = booted();
    expect(answer(machine, 'COPY COPY.COM B:CP.COM')).toBe('\r\nCopied\r\n\r\nA>');
    expect(readFile(machine.disk.readMedium(1), 'CP.COM')?.subarray(0, COPY.length)).toEqual(COPY);
    expect(answer(machine, 'B:CP HELLO.COM B:H.COM')).toBe('\r\nCopied\r\n\r\nA>');
    expect(answer(machine, 'B:H')).toBe('\r\nHello from C on Z80 Lens DOS!\r\n\r\nA>');
  });

  it('前のプログラムが残したもの（写す先の FCB のあたり）があっても、同じに写す', () => {
    const big = Uint8Array.from({ length: 20 * 1024 }, (_, index) => (index * 7) & 0xFF);
    const machine = booted(sampleDisk([{ name: 'BIG.BIN', data: big }]));
    machine.board.memory.load(TPA + COPY.length, new Uint8Array(1024).fill(0xAA));
    expect(answer(machine, 'COPY BIG.BIN B:BIG.BIN')).toBe('\r\nCopied\r\n\r\nA>');
    machine.board.memory.load(TPA + COPY.length, new Uint8Array(1024).fill(0x55));
    expect(answer(machine, 'COPY README.TXT B:R.TXT')).toBe('\r\nCopied\r\n\r\nA>');
    const b = machine.disk.readMedium(1);
    expect(readFile(b, 'BIG.BIN')).toEqual(big);
    expect(readFile(b, 'R.TXT')).toEqual(readFile(machine.disk.readMedium(0), 'README.TXT'));
  });
});

describe('起動コード（com_crt0.s）', () => {
  const SYMBOLS = readSymbols('copy.noi');
  /** COPY の変数（写す先の FCB。36 バイト）の大きさ。コードと定数のすぐ後ろに続く。 */
  const DATA_SIZE = symbol(SYMBOLS, 'l__DATA');
  /** 関数を直に呼ぶときの、スタックと戻り先（どちらも、TPA の空いているところ）。 */
  const STACK = 0x8000;
  const RETURN_TO = 0x4000;

  /** COPY を TPA に置いた機械で、`address` の関数を呼び、戻り先に着くまで 1 命令ずつ進める。 */
  function call(machine: Machine, address: number, registers: { A?: number; E?: number; IX: number }): void {
    machine.board.memory.load(TPA, COPY);
    machine.board.memory.load(STACK, [RETURN_TO & 0xFF, RETURN_TO >> 8]);
    machine.board.cpu.setState({ PC: address, SP: STACK, ...registers });
    for (let steps = 0; machine.board.cpu.getState().PC !== RETURN_TO; steps++) {
      expect(steps).toBeLessThan(64);
      machine.board.step();
    }
  }

  it('bdos(): 番号を C に入れて 0x0005 を呼び、A の値を返す。BDOS が IX を壊しても、IX を守る', () => {
    const machine = booted();
    // 0x0005 の行き先を、IX を壊して C の値を A で返すだけの仮の BDOS にする:
    //   LD IX,0xDEAD / LD A,C / ADD A,E / RET
    const stub = 0x5000;
    machine.board.memory.load(stub, [0xDD, 0x21, 0xAD, 0xDE, 0x79, 0x83, 0xC9]);
    machine.board.memory.load(0x0005, [0xC3, stub & 0xFF, stub >> 8]);
    call(machine, symbol(SYMBOLS, '_bdos'), { A: 0x21, E: 0x03, IX: 0x1234 });
    const state = machine.board.cpu.getState();
    expect(state.A).toBe(0x24);
    expect(state.IX).toBe(0x1234);
    expect(state.SP).toBe(STACK + 2);
  });

  it('___sdcc_enter_ix: 前の IX を積み、IX を SP にして、呼んだところへ戻る', () => {
    const machine = booted();
    call(machine, symbol(SYMBOLS, '___sdcc_enter_ix'), { IX: 0x1234 });
    const state = machine.board.cpu.getState();
    expect(state.SP).toBe(STACK);
    expect(state.IX).toBe(STACK);
    expect(machine.peek(STACK, 2)).toEqual([0x34, 0x12]);
  });

  it('変数（コードのすぐ後ろ）を 0 にしてから main を呼ぶ。変数の後ろには触れない', () => {
    const machine = booted();
    const data = symbol(SYMBOLS, 's__DATA');
    expect(DATA_SIZE).toBe(36);
    // CCP が読むのは、128 バイトの単位（終わりは 0x1A の埋め草）。その後ろは、前の中身のまま。
    const loadedEnd = TPA + Math.ceil(COPY.length / 128) * 128;
    machine.board.memory.load(loadedEnd, new Uint8Array(256).fill(0xAA));
    // 変数の場所は、呼ぶ前には 0 でない（読んだ埋め草か、前の中身）。
    const before = (address: number): number => (address < loadedEnd ? 0x1A : 0xAA);
    const after = Array.from({ length: 4 }, (_, index) => before(data + DATA_SIZE + index));
    // 引数が無いので、COPY は変数に何も書かずに終わる。
    expect(answer(machine, 'COPY')).toBe('\r\nUsage: COPY source destination\r\n\r\nA>');
    expect(machine.peek(data - 1, 1)).toEqual([COPY[COPY.length - 1]]);
    expect(machine.peek(data, DATA_SIZE)).toEqual(new Array<number>(DATA_SIZE).fill(0x00));
    expect(machine.peek(data + DATA_SIZE, 4)).toEqual(after);
  });

  it('HELLO には変数が無い（プログラムの後ろの埋め草を、0 にしない）', () => {
    const machine = booted();
    answer(machine, 'HELLO');
    expect(HELLO.length % 128).not.toBe(0);
    expect(machine.peek(TPA + HELLO.length, 2)).toEqual([0x1A, 0x1A]);
  });
});
