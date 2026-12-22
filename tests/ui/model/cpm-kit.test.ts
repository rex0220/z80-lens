import { describe, expect, it } from 'vitest';
import { DISK_MEDIUM_SIZE } from '../../../src/core';
import { DISK_PADDING_BYTE, DISK_RECORD_SIZE, createBlankDisk, diskUsage, listFiles, readFile } from '../../../src/disk';
import { parseIntelHex } from '../../../src/loader';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { loadCpmKit } from '../../../src/ui/cpm-kit-loader';
import { CPM_COLD_BOOT, CPM_OS_BASE, CPM_TPA_START, buildCpmKit } from '../../../src/ui/model/cpm-kit';
import type { CpmKit, CpmKitParts } from '../../../src/ui/model/cpm-kit';
import { INITIAL_DISK_NAMES } from '../../helpers/initial-disk';
import { Machine, OS_BASE, OS_ENTRY, TPA, loadCom, loadOsImage, readBuilt } from '../../os/machine';

// CP/M モードの部品の組み立て（src/ui/model/cpm-kit.ts。docs/architecture.md S3b-7）と、読み込みの入口
// （src/ui/cpm-kit-loader.ts）。組み立てたもので、OS が起動して、初期ディスクのプログラムが動くことまで見る。

const BANNER = '\r\nZ80 Lens DOS (CP/M 2.2 compatible subset)  51K TPA\r\nType HELP for a list of commands.\r\n';

/** レコードの大きさに、`0x1A` で埋めたもの（ディスクから読んだファイルの形）。 */
function padded(bytes: Uint8Array): Uint8Array {
  const size = Math.ceil(bytes.length / DISK_RECORD_SIZE) * DISK_RECORD_SIZE;
  const result = new Uint8Array(size).fill(DISK_PADDING_BYTE);
  result.set(bytes);
  return result;
}

function text(bytes: Uint8Array | undefined): string {
  return String.fromCharCode(...(bytes ?? []));
}

/** `parts` の一部を替えたもの。 */
function partsWith(change: Partial<CpmKitParts>): CpmKitParts {
  return { ...CPM_PARTS, ...change };
}

/** 組み立てた部品を載せた機械（A: に初期ディスク、B: に空のディスク）。 */
function boot(kit: CpmKit): Machine {
  const machine = new Machine();
  machine.board.loadProgram(kit.os);
  machine.disk.setMedium(0, kit.createInitialDisk());
  machine.disk.setMedium(1, createBlankDisk());
  return machine;
}

describe('番地の定め', () => {
  it('OS の先頭・コールドブートの入口・TPA の先頭が、OS のテストの値（Makefile と比べたもの）と同じ', () => {
    expect(CPM_OS_BASE).toBe(OS_BASE);
    expect(CPM_COLD_BOOT).toBe(OS_ENTRY);
    expect(CPM_COLD_BOOT).toBe(0xD003);
    expect(CPM_TPA_START).toBe(TPA);
  });
});

describe('OS のイメージ', () => {
  const kit = buildCpmKit(CPM_PARTS);

  it('入口はコールドブートで、区切りは、ビルド済みのイメージと同じ', () => {
    expect(kit.os.entry).toBe(0xD003);
    const expected = loadOsImage();
    expect(kit.os.segments.map(({ address, bytes }) => ({ address, bytes: Array.from(bytes) }))).toEqual(
      expected.segments.map(({ address, bytes }) => ({ address, bytes: Array.from(bytes) })),
    );
  });

  it('0xD000 から 0xFFFF に収まり、入口には BIOS の入口の JP がある', () => {
    const [first] = kit.os.segments;
    expect(first?.address).toBe(0xD000);
    for (const { address, bytes } of kit.os.segments) {
      expect(address).toBeGreaterThanOrEqual(0xD000);
      expect(address + bytes.length).toBeLessThanOrEqual(0x10000);
    }
    expect(first?.bytes[0]).toBe(0xC3);
    expect(first?.bytes[3]).toBe(0xC3);
  });
});

describe('初期ディスク', () => {
  const kit = buildCpmKit(CPM_PARTS);
  const disk = kit.createInitialDisk();

  it('大きさは、ボードのディスクと同じ', () => {
    expect(disk.length).toBe(DISK_MEDIUM_SIZE);
  });

  it('プログラム 5 つ・README.TXT・ソース 3 つが入っている（一覧は名前の順。ディレクトリの順は、下の DIR で見る）', () => {
    expect(listFiles(disk).map(({ name }) => name)).toEqual(INITIAL_DISK_NAMES);
  });

  it.each([
    ['HELLO.COM', 'hello.ihx'],
    ['COPY.COM', 'copy.ihx'],
  ])('%s は、ビルド済みの %s の 0x0100 からのバイト', (name, built) => {
    expect(Array.from(readFile(disk, name) ?? [])).toEqual(Array.from(padded(loadCom(built))));
  });

  it.each(['LED', 'DIP', 'SEG7'])('%s.COM は、ビルド済みのサンプルの 0x0100 からのバイト', (name) => {
    const hex = CPM_PARTS.programs.find((program) => program.name === `${name}.COM`)?.hex ?? '';
    const parsed = parseIntelHex(hex);
    expect(parsed.ok && parsed.program.segments.map(({ address }) => address)).toEqual([0x0100]);
    const [segment] = parsed.ok ? parsed.program.segments : [];
    expect(Array.from(readFile(disk, `${name}.COM`) ?? [])).toEqual(Array.from(padded(Uint8Array.from(segment?.bytes ?? []))));
  });

  it.each(['LED.ASM', 'DIP.ASM', 'SEG7.ASM'])('%s は、改行を CR LF にし、終わりを空白で埋めたもの。0x1A は無い', (name) => {
    const source = CPM_PARTS.sources.find((entry) => entry.name === name)?.text ?? '';
    expect(source).toContain('\n');
    expect(source).not.toContain('\r');
    const expected = source.replaceAll('\n', '\r\n');
    const stored = text(readFile(disk, name));
    expect(stored.length % DISK_RECORD_SIZE).toBe(0);
    expect(stored.length - expected.length).toBeLessThan(DISK_RECORD_SIZE);
    expect(stored).toBe(expected.padEnd(stored.length, ' '));
    expect(stored).not.toContain('\x1A');
  });

  it('README.TXT は、改行を CR LF にしたもの（もとのファイルは LF）', () => {
    const source = CPM_PARTS.texts[0]?.text ?? '';
    expect(source).toContain('\n');
    expect(source).not.toContain('\r');
    const expected = source.replaceAll('\n', '\r\n');
    const stored = text(readFile(disk, 'README.TXT'));
    expect(stored.slice(0, expected.length)).toBe(expected);
    expect(Array.from(stored.slice(expected.length)).every((character) => character === '\x1A')).toBe(true);
    expect(stored.length - expected.length).toBeLessThan(DISK_RECORD_SIZE);
    expect(stored.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  });

  it('入っているのは 9 つだけで、残りは空いている', () => {
    const usage = diskUsage(disk);
    expect(usage.usedEntries).toBe(9);
    expect(usage.freeBytes).toBeGreaterThan(220 * 1024);
  });

  it('呼ぶたびに、新しいバイト列を返す（書き換えても、次のものは変わらない）', () => {
    const first = kit.createInitialDisk();
    const second = kit.createInitialDisk();
    expect(second).not.toBe(first);
    expect(Array.from(second)).toEqual(Array.from(first));
    first.fill(0x00);
    expect(Array.from(kit.createInitialDisk())).toEqual(Array.from(second));
  });
});

describe('改行の直し方', () => {
  it.each([
    ['LF', 'one\ntwo\n'],
    ['CR LF', 'one\r\ntwo\r\n'],
    ['CR', 'one\rtwo\r'],
    ['混ざったもの', 'one\r\ntwo\n'],
  ])('%s は、どれも CR LF になる', (_label, source) => {
    const kit = buildCpmKit(partsWith({ texts: [{ name: 'A.TXT', text: source }] }));
    expect(text(readFile(kit.createInitialDisk(), 'A.TXT'))).toBe('one\r\ntwo\r\n'.padEnd(DISK_RECORD_SIZE, '\x1A'));
  });

  it('空の行（改行が 2 つ続く）と、タブと、行の終わりに改行の無いもの', () => {
    const kit = buildCpmKit(partsWith({ texts: [{ name: 'A.TXT', text: 'a\n\n\tb ~' }] }));
    expect(text(readFile(kit.createInitialDisk(), 'A.TXT'))).toBe('a\r\n\r\n\tb ~'.padEnd(DISK_RECORD_SIZE, '\x1A'));
  });
});

describe('アセンブリのソースの埋め方', () => {
  const stored = (source: string): string =>
    text(readFile(buildCpmKit(partsWith({ sources: [{ name: 'A.ASM', text: source }] })).createInitialDisk(), 'A.ASM'));

  it.each([
    ['1 文字', 'A', 128],
    ['127 文字', 'A'.repeat(127), 128],
    ['129 文字', 'A'.repeat(129), 256],
    ['CR LF にすると 128 を越える', `${'A'.repeat(127)}\n`, 256],
  ])('%s は、次の 128 の倍数まで空白で埋める', (_label, source, size) => {
    expect(stored(source)).toBe(source.replaceAll('\n', '\r\n').padEnd(size, ' '));
  });

  it.each([
    ['128 文字', 'A'.repeat(128)],
    ['CR LF にして、ちょうど 256', `${'A'.repeat(127)}\n${'B'.repeat(125)}\n`],
  ])('%s（ちょうど 128 の倍数）には、何も足さない', (_label, source) => {
    expect(stored(source)).toBe(source.replaceAll('\n', '\r\n'));
  });

  it('テキスト（texts）は、今までどおり 0x1A で埋まる', () => {
    const kit = buildCpmKit(partsWith({ texts: [{ name: 'A.TXT', text: 'A' }] }));
    expect(text(readFile(kit.createInitialDisk(), 'A.TXT'))).toBe('A'.padEnd(DISK_RECORD_SIZE, '\x1A'));
  });
});

describe('壊れた部品', () => {
  it.each<[string, Partial<CpmKitParts>, string]>([
    ['OS が Intel HEX でない', { osHex: 'not a hex file' }, 'OS image: cannot read the Intel HEX (not-record, line 1)'],
    ['OS のチェックサムが合わない', { osHex: ':01D00000C36D\n:00000001FF\n' }, 'OS image: cannot read the Intel HEX (checksum, line 1)'],
    ['OS が 0xD000 より下から始まる', { osHex: readBuilt('hello.ihx') }, 'OS image: the image does not start at 0xD000'],
    ['OS が 0xD000 より上から始まる', { osHex: ':01D00100C36B\n:00000001FF\n' }, 'OS image: the image does not start at 0xD000'],
    [
      'プログラムが Intel HEX でない',
      { programs: [{ name: 'HELLO.COM', hex: '' }] },
      'HELLO.COM: cannot read the Intel HEX (no-eof, line 1)',
    ],
    [
      'プログラムが 0x0100 から始まらない',
      { programs: [{ name: 'BAD.COM', hex: readBuilt('zlos.ihx') }] },
      'BAD.COM: the program is not one run of bytes from 0x0100',
    ],
    [
      'プログラムが 0x0100 の 1 つ上から始まる',
      { programs: [{ name: 'BAD.COM', hex: ':01010100C934\n:00000001FF\n' }] },
      'BAD.COM: the program is not one run of bytes from 0x0100',
    ],
    [
      'プログラムが 2 つに分かれている',
      { programs: [{ name: 'BAD.COM', hex: ':01010000C935\n:01010200C933\n:00000001FF\n' }] },
      'BAD.COM: the program is not one run of bytes from 0x0100',
    ],
    ['テキストに日本語がある', { texts: [{ name: 'A.TXT', text: 'こんにちは' }] }, 'A.TXT: the text is not plain ASCII'],
    ['テキストに 0x7F がある', { texts: [{ name: 'A.TXT', text: 'a\x7Fb' }] }, 'A.TXT: the text is not plain ASCII'],
    ['テキストに 0x1A がある', { texts: [{ name: 'A.TXT', text: 'a\x1Ab' }] }, 'A.TXT: the text is not plain ASCII'],
    ['テキストに 0x100 を越える文字がある（下の 8 ビットは ASCII）', { texts: [{ name: 'A.TXT', text: 'a\u0141b' }] }, 'A.TXT: the text is not plain ASCII'],
    ['ソースに日本語がある', { sources: [{ name: 'A.ASM', text: '; 日本語' }] }, 'A.ASM: the text is not plain ASCII'],
    ['ソースに 0x1A がある', { sources: [{ name: 'A.ASM', text: 'a\x1A' }] }, 'A.ASM: the text is not plain ASCII'],
    ['ファイルの名前が使えない', { texts: [{ name: 'TOO-LONG-NAME.TXT', text: 'a' }] }, 'Cannot put "TOO-LONG-NAME.TXT" on the disk'],
  ])('%s と、投げる', (_label, change, message) => {
    expect(() => buildCpmKit(partsWith(change))).toThrow(message);
  });

  it('1 バイトだけのプログラム（0x0100 から）は入る', () => {
    const kit = buildCpmKit(partsWith({ programs: [{ name: 'RET.COM', hex: ':01010000C935\n:00000001FF\n' }] }));
    expect(Array.from(readFile(kit.createInitialDisk(), 'RET.COM') ?? []).slice(0, 2)).toEqual([0xC9, 0x1A]);
  });
});

describe('組み立てたもので、OS が動く', () => {
  it('起動して、挨拶と A> を出す', () => {
    const machine = boot(buildCpmKit(CPM_PARTS));
    expect(machine.run()).toBe(`${BANNER}\r\nA>`);
  });

  it('DIR に、初期ディスクの 9 つが、入れた順に出る', () => {
    const machine = boot(buildCpmKit(CPM_PARTS));
    machine.run();
    expect(machine.line('DIR')).toBe(
      [
        'DIR\r',
        'A: HELLO    COM : COPY     COM : LED      COM : DIP      COM',
        'A: SEG7     COM : README   TXT : LED      ASM : DIP      ASM',
        'A: SEG7     ASM',
        'A>',
      ].join('\r\n'),
    );
  });

  it('HELLO が、挨拶とコマンドの残りを出す', () => {
    const machine = boot(buildCpmKit(CPM_PARTS));
    machine.run();
    expect(machine.line('HELLO kit')).toBe('HELLO kit\r\r\nHello from C on Z80 Lens DOS!\r\nArguments: KIT\r\n\r\nA>');
  });

  it('TYPE README.TXT が、もとのテキストを CR LF で出す', () => {
    const machine = boot(buildCpmKit(CPM_PARTS));
    machine.run();
    const expected = (CPM_PARTS.texts[0]?.text ?? '').replaceAll('\n', '\r\n');
    expect(machine.line('TYPE README.TXT')).toBe(`TYPE README.TXT\r\r\n${expected}\r\nA>`);
  });

  it('README.TXT の例のとおりに、TYPE LED.ASM がソースを CR LF で出す（終わりは、埋めた空白）', () => {
    const readme = CPM_PARTS.texts[0]?.text ?? '';
    for (const name of ['TYPE LED.ASM', 'DIP.ASM', 'SEG7.ASM']) {
      expect(readme).toContain(name);
    }
    const machine = boot(buildCpmKit(CPM_PARTS));
    machine.run();
    const stored = text(readFile(machine.disk.readMedium(0), 'LED.ASM'));
    expect(stored).toContain('LED.COM - counts up on the eight LEDs\r\n');
    expect(machine.line('TYPE LED.ASM')).toBe(`TYPE LED.ASM\r\r\n${stored}\r\nA>`);
  });

  it('README.TXT の例のとおりに、COPY で B: へ写せる', () => {
    const machine = boot(buildCpmKit(CPM_PARTS));
    machine.run();
    expect(machine.line('B:')).toBe('B:\r\r\nB>');
    expect(machine.line('DIR')).toBe('DIR\r\r\nNo file\r\nB>');
    expect(machine.line('A:')).toBe('A:\r\r\nA>');
    expect(machine.line('COPY README.TXT B:COPY.TXT')).toContain('Copied');
    expect(machine.line('DIR B:')).toBe('DIR B:\r\r\nB: COPY     TXT\r\nA>');
    expect(Array.from(readFile(machine.disk.readMedium(1), 'COPY.TXT') ?? [])).toEqual(
      Array.from(readFile(machine.disk.readMedium(0), 'README.TXT') ?? []),
    );
  });
});

describe('読み込みの入口', () => {
  it('部品を読んで、組み立てたものを返す', async () => {
    const kit = await loadCpmKit();
    const expected = buildCpmKit(CPM_PARTS);
    expect(kit.os.entry).toBe(0xD003);
    expect(kit.os.segments.map(({ address, bytes }) => ({ address, bytes: Array.from(bytes) }))).toEqual(
      expected.os.segments.map(({ address, bytes }) => ({ address, bytes: Array.from(bytes) })),
    );
    expect(Array.from(kit.createInitialDisk())).toEqual(Array.from(expected.createInitialDisk()));
    expect(boot(kit).run()).toContain('A>');
  });
});
