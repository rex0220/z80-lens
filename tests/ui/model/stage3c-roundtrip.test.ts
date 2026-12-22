import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { listFiles } from '../../../src/disk';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { MESSAGES } from '../../../src/ui/i18n';
import { comFileNameOf, comImageOf } from '../../../src/ui/model/com-image';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { buildExplainBand } from '../../../src/ui/model/explain-text';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { INITIAL_DISK_NAMES } from '../../helpers/initial-disk';

// Stage 3c の往復（要件の完了条件。docs/architecture.md S3c-7）: 標準モードのエディタのソースをアセンブルして
// `.COM` にし、CP/M モードの A: に入れて実行し、プログラムが作ったファイルを取り出す。途中の `CALL 0x0005` で、
// 解説に BDOS の機能の名前が出る。本物のアセンブラ・本物の OS のイメージ・偽の時計。

const KIT = buildCpmKit(CPM_PARTS);

const ROOT_DIR = fileURLToPath(new URL('../../..', import.meta.url));

/** README にある、エディタから送るいちばん小さいプログラム（asm の囲みの中身）。 */
function readmeSource(path: string): string {
  const text = readFileSync(join(ROOT_DIR, ...path.split('/')), 'utf8');
  const fences = [...text.matchAll(/^```asm\n([\s\S]*?)^```$/gm)].map((match) => match[1] ?? '');
  if (fences.length !== 1 || fences[0] === undefined) {
    throw new Error(`${path}: expected one asm fence, found ${fences.length}`);
  }
  return fences[0];
}

/** README のプログラムが載っているファイル。 */
const README_PATHS = ['README.md', 'README.ja.md', 'os/cpm/README.md', 'os/cpm/README.ja.md'] as const;

/** コマンドが終わるまで待つフレームの数（4 MHz で 1 秒ほど）。 */
const SETTLE_FRAMES = 60;

/** プログラムが、ファイルに書く文。 */
const TEXT = 'Written by a program from the editor.\r\n';

/** ファイルの 1 レコード（128 バイト）: 文と、0x1A の詰め物。 */
const RECORD = [...Array.from(TEXT, (character) => character.charCodeAt(0)), ...new Array<number>(128 - TEXT.length).fill(0x1A)];

/**
 * `OUT.TXT` を作って、1 レコードを書いて閉じ、1 行を出して戻るプログラム。FCB の後ろ（`DS 24`）は、ソースの
 * 途中の隙間になる（`.COM` では 0x00 で埋まる。FCB の残りは 0 でなければならない）。
 */
const SOURCE = [
  'BDOS    EQU  0x0005',
  '        ORG  0x0100',
  '        LD   DE,FCB',
  '        LD   C,19            ; Delete File',
  '        CALL BDOS',
  '        LD   DE,FCB',
  '        LD   C,22            ; Make File',
  '        CALL BDOS',
  '        LD   DE,RECORD',
  '        LD   C,26            ; Set DMA Address',
  '        CALL BDOS',
  '        LD   DE,FCB',
  '        LD   C,21            ; Write Sequential',
  '        CALL BDOS',
  '        LD   DE,FCB',
  '        LD   C,16            ; Close File',
  '        CALL BDOS',
  '        LD   DE,DONE',
  '        LD   C,9             ; Print String',
  '        CALL BDOS',
  '        RET',
  'DONE:   DB   "WROTE OUT.TXT",0x0D,0x0A,"$"',
  'FCB:    DB   0,"OUT     TXT"',
  '        DS   24',
  ...Array.from({ length: RECORD.length / 16 }, (_, row) => {
    const bytes = RECORD.slice(row * 16, row * 16 + 16).map((byte) => `0x${byte.toString(16).toUpperCase().padStart(2, '0')}`);
    return `${row === 0 ? 'RECORD:' : '       '} DB   ${bytes.join(',')}`;
  }),
  '',
].join('\n');

/**
 * ソースを `.COM` にして A: に入れた CP/M モードで、`PROG` と打って、終わるまで動かしたもの
 * （`0x0100` のブレークポイントは外す）。`command` は、1 行を打って、終わるまで待つ。
 */
async function ranProgram(source: string): Promise<{
  readonly cpm: Workbench;
  readonly command: (text: string) => readonly string[];
  readonly dispose: () => void;
}> {
  const clock = new FakeClock();
  const assembler = createAsm80Adapter();
  const standard = new Workbench({ clock, assembler });
  standard.setSource(source);
  const outcome = await standard.assembleCom();
  const image = outcome.status === 'assembled' ? comImageOf(outcome.segments) : undefined;
  if (image === undefined || !image.ok) {
    throw new Error(`The program cannot be sent: ${JSON.stringify(outcome)}`);
  }
  const cpm = new Workbench({ clock, assembler, cpm: KIT, cpmFiles: [{ name: 'PROG.COM', data: image.bytes }] });
  cpm.toggleBreakpoint(0x0100);
  cpm.run();
  clock.frames(SETTLE_FRAMES);
  const command = (text: string): readonly string[] => {
    cpm.typeText(`${text}\r`);
    clock.frames(SETTLE_FRAMES);
    return cpm.getSnapshot().terminal.lines;
  };
  command('PROG');
  return {
    cpm,
    command,
    dispose: () => {
      standard.dispose();
      cpm.dispose();
    },
  };
}

/** os/cpm の README（英・日）。 */
const OS_README_PATHS = ['os/cpm/README.md', 'os/cpm/README.ja.md'] as const;

/** README の、`needle` のある行（1 つだけのはず）。 */
function readmeLineWith(path: string, needle: string): string {
  const lines = readFileSync(join(ROOT_DIR, ...path.split('/')), 'utf8')
    .split('\n')
    .filter((line) => line.includes(needle));
  if (lines.length !== 1 || lines[0] === undefined) {
    throw new Error(`${path}: expected one line with ${needle}, found ${lines.length}`);
  }
  return lines[0];
}

/** 解説の帯の「実際の値」の初めの行（BDOS の行が出る場所）。 */
function firstValueLine(workbench: Workbench, lang: 'ja' | 'en' = 'ja'): string | undefined {
  const { lastStep, cpu, running, speedId, mode } = workbench.getSnapshot();
  const band = buildExplainBand({ lastStep, cpu, running, speedId, mode }, MESSAGES[lang].explain);
  return band.kind === 'explained' ? band.lines.values[0] : undefined;
}

describe('エディタのソース → .COM → CP/M モードで実行 → できたファイルを取り出す', () => {
  it('最後まで通る', async () => {
    // 1. 標準モード: エディタのソースをアセンブルして、.COM にする（ボードには載せない）。
    const clock = new FakeClock();
    const assembler = createAsm80Adapter();
    const standard = new Workbench({ clock, assembler });
    standard.setSource(SOURCE);
    const outcome = await standard.assembleCom();
    if (outcome.status !== 'assembled') {
      throw new Error(`The source did not assemble: ${JSON.stringify(outcome)}`);
    }
    // 途中の DS で、区切りは 2 つになる。
    expect(outcome.segments).toHaveLength(2);
    const image = comImageOf(outcome.segments);
    const name = comFileNameOf('prog');
    if (!image.ok || !name.ok) {
      throw new Error('The program cannot be sent');
    }
    expect(standard.getSnapshot().program).toBeUndefined();

    // 2. CP/M モード: A: に入れた状態で始める。
    const cpm = new Workbench({
      clock,
      assembler,
      cpm: KIT,
      cpmFiles: [{ name: name.fileName, data: image.bytes }],
    });
    const tail = (count: number): readonly string[] => cpm.getSnapshot().terminal.lines.slice(-count);
    const run = (): void => {
      cpm.run();
      clock.frames(SETTLE_FRAMES);
    };
    expect(cpm.getSnapshot().disks[0]).toMatchObject({ origin: { kind: 'initial', added: ['PROG.COM'] }, dirty: false });
    expect(cpm.readDiskFile(0, 'OUT.TXT')).toBeUndefined();

    // 3. Run して、名前を打つ。プログラムの 1 命令目の前で止まる。
    run();
    expect(tail(1)).toEqual(['A>']);
    cpm.typeText(`${name.command}\r`);
    clock.frames(SETTLE_FRAMES);
    expect(cpm.getSnapshot().stop).toMatchObject({ cause: 'breakpoint', address: 0x0100 });
    expect(cpm.getSnapshot().cpu.PC).toBe(0x0100);
    // 途中の DS のところ（FCB の残り）は、0x00。
    const fcb = image.bytes.length - RECORD.length - 36;
    expect(Array.from(image.bytes.subarray(fcb, fcb + 12), (byte) => String.fromCharCode(byte)).join('')).toBe('\0OUT     TXT');
    expect(Array.from(image.bytes.subarray(fcb + 12, fcb + 36)).every((byte) => byte === 0x00)).toBe(true);
    expect(Array.from(image.bytes, (_, index) => cpm.board.memory.peek(0x0100 + index))).toEqual(Array.from(image.bytes));

    // 4. BDOS の入口（0x0005）にもブレークポイントを置いて進める。止まるたびに、直前の命令（CALL 0x0005）の
    //    解説に、機能の名前が出ている。
    cpm.toggleBreakpoint(0x0005);
    const calls: (string | undefined)[] = [];
    for (let stops = 0; stops < 6; stops++) {
      run();
      expect(cpm.getSnapshot().stop).toMatchObject({ cause: 'breakpoint', address: 0x0005 });
      calls.push(firstValueLine(cpm));
    }
    expect(calls).toEqual([
      'BDOS 19: Delete File（DE の FCB に合うファイルを消す）',
      'BDOS 22: Make File（DE の FCB の名前で、空のファイルを新しく作る）',
      'BDOS 26: Set DMA Address（DMA（ファイルの中身を読み書きする番地）を DE にする）',
      'BDOS 21: Write Sequential（DMA の番地からの 128 バイトを、ファイルへ書く）',
      'BDOS 16: Close File（DE の FCB のファイルを閉じる）',
      'BDOS 9: Print String（DE からの文字を、$ の前まで出す）',
    ]);
    expect(firstValueLine(cpm, 'en')).toBe('BDOS 9: Print String (writes the characters from DE up to the $)');

    // 5. 最後まで動かす。プロンプトへ戻る。
    run();
    expect(tail(3)).toEqual(['WROTE OUT.TXT', '', 'A>']);
    expect(cpm.getSnapshot().running).toBe(true);

    // 6. できたファイルを取り出す。中身は、ソースが書いたもの。
    const stored = cpm.readDiskFile(0, 'OUT.TXT');
    expect(Array.from(stored ?? [])).toEqual(RECORD);
    expect(String.fromCharCode(...Array.from(stored ?? []).slice(0, TEXT.length))).toBe(TEXT);
    expect(cpm.getSnapshot().disks[0]?.dirty).toBe(true);

    // 7. OS からも読める（TYPE）。
    cpm.typeText('type out.txt\r');
    clock.frames(SETTLE_FRAMES);
    expect(tail(3)).toEqual(['Written by a program from the editor.', '', 'A>']);

    standard.dispose();
    cpm.dispose();
  });

  it('プログラムが小文字の名前で作ったファイルも、一覧の名前で取り出せる', async () => {
    // FCB の名前を小文字にする。BDOS は名前を大文字にしないので、ディスクには `out.txt` ができる
    // （CCP に名前を打っても、届かない。CCP は、打った名前を大文字にする）。
    const source = SOURCE.replace('"OUT     TXT"', '"out     txt"');
    expect(source).not.toBe(SOURCE);
    const clock = new FakeClock();
    const assembler = createAsm80Adapter();
    const standard = new Workbench({ clock, assembler });
    standard.setSource(source);
    const outcome = await standard.assembleCom();
    const image = outcome.status === 'assembled' ? comImageOf(outcome.segments) : undefined;
    if (image === undefined || !image.ok) {
      throw new Error(`The program cannot be sent: ${JSON.stringify(outcome)}`);
    }
    const cpm = new Workbench({ clock, assembler, cpm: KIT, cpmFiles: [{ name: 'PROG.COM', data: image.bytes }] });
    cpm.toggleBreakpoint(0x0100);
    expect([...cpm.getSnapshot().breakpoints]).toEqual([]);
    cpm.run();
    clock.frames(SETTLE_FRAMES);
    cpm.typeText('PROG\r');
    clock.frames(SETTLE_FRAMES);
    expect(cpm.getSnapshot().terminal.lines.slice(-3)).toEqual(['WROTE OUT.TXT', '', 'A>']);
    const names = listFiles(cpm.readDisk(0)).map(({ name }) => name);
    expect(names).toContain('out.txt');
    expect(names).not.toContain('OUT.TXT');
    expect(Array.from(cpm.readDiskFile(0, 'out.txt') ?? [])).toEqual(RECORD);
    expect(cpm.readDiskFile(0, 'OUT.TXT')).toBeUndefined();
    standard.dispose();
    cpm.dispose();
  });

  it('小文字の名前のファイルは、打った名前では届かないが、DIR に出て、ERA *.* で消える（os/cpm の README に書いた決まり）', async () => {
    // README の文が、この 3 つのコマンドを挙げている。
    for (const path of OS_README_PATHS) {
      const line = readmeLineWith(path, '`TYPE out.txt`');
      expect(line, path).toContain('`OUT.TXT`');
      expect(line, path).toContain('`DIR`');
      expect(line, path).toContain('`ERA *.*`');
    }
    const lowered = SOURCE.replace('"OUT     TXT"', '"out     txt"');
    const { cpm, command, dispose } = await ranProgram(lowered);
    const names = (): string[] => listFiles(cpm.readDisk(0)).map(({ name }) => name);
    expect(names()).toEqual([...INITIAL_DISK_NAMES, 'PROG.COM', 'out.txt'].sort());

    // 打った名前は、CCP が大文字にする: `OUT.TXT` を探して、見つからない。
    expect(command('TYPE out.txt').slice(-3)).toEqual(['A>TYPE out.txt', 'No file', 'A>']);
    // 大文字の名前でも、届かない（BDOS は、大文字と小文字を区別して探す）。
    expect(command('ERA OUT.TXT').slice(-3)).toEqual(['A>ERA OUT.TXT', 'No file', 'A>']);
    expect(names()).toContain('out.txt');

    // DIR の一覧には、ディレクトリにあるままの文字で出る。
    const listed = command('DIR').slice(-5);
    expect(listed[0]).toBe('A>DIR');
    expect(listed[4]).toBe('A>');
    expect(listed.slice(1, 4).join(' : ').split(' : ').map((item) => item.replace(/^A: /, ''))).toContain('out      txt');
    // ワイルドカードは、どの文字にも合う。
    expect(command('DIR ???.TXT').slice(-3)).toEqual(['A>DIR ???.TXT', 'No file', 'A>']);
    expect(command('DIR ???.???').slice(-4)).toEqual([
      'A>DIR ???.???',
      'A: LED      COM : DIP      COM : LED      ASM : DIP      ASM',
      'A: out      txt',
      'A>',
    ]);

    // ERA *.* は、確かめてから、小文字の名前のファイルも消す。
    expect(command('ERA *.*').at(-1)).toBe('ALL (Y/N)?');
    expect(names()).toContain('out.txt');
    expect(command('Y').at(-1)).toBe('A>');
    expect(names()).toEqual([]);
    expect(cpm.readDiskFile(0, 'out.txt')).toBeUndefined();
    dispose();
  });

  it('プログラムが BDOS 21 で書いたレコードは、書いたとおりに出る（余りを 0x1A に変えない）', async () => {
    // データは `A` と 0x1A の 2 バイトで、レコードの残りの 126 バイトは 0x00 のまま書くプログラム。
    const record = [0x41, 0x1A, ...new Array<number>(126).fill(0x00)];
    const start = SOURCE.indexOf('RECORD: DB');
    expect(start).toBeGreaterThan(0);
    const zeroFilled = `${SOURCE.slice(0, start)}RECORD: DB   0x41,0x1A\n        DS   126,0\n`;
    const { cpm, command, dispose } = await ranProgram(zeroFilled);
    const stored = cpm.readDiskFile(0, 'OUT.TXT');
    expect(stored).toHaveLength(128);
    expect(Array.from(stored ?? [])).toEqual(record);
    // OS の TYPE は、最初の 0x1A で止まる。
    expect(command('TYPE OUT.TXT').slice(-3)).toEqual(['A>TYPE OUT.TXT', 'A', 'A>']);
    dispose();
  });

  it('標準モードの解説には、BDOS の行は出ない（同じ命令でも）', async () => {
    const clock = new FakeClock();
    const standard = new Workbench({ clock, assembler: createAsm80Adapter() });
    // ROM の領域から RAM のスタックで、0x0005 を呼ぶ。
    await standard.loadSource('        ORG  0x0000\n        LD   SP,0xC000\n        LD   C,9\n        CALL 0x0005\n');
    standard.step();
    standard.step();
    standard.step();
    expect(standard.getSnapshot().cpu.PC).toBe(0x0005);
    const { lastStep, cpu, running, speedId, mode } = standard.getSnapshot();
    const band = buildExplainBand({ lastStep, cpu, running, speedId, mode }, MESSAGES.ja.explain);
    expect(band.kind).toBe('explained');
    expect(band.kind === 'explained' && band.lines.values.some((line) => line.startsWith('BDOS'))).toBe(false);
  });
});

describe('初期ディスクのサンプル（CS-3）: 取り出したソース → 標準モードのエディタ → .COM → CP/M モード', () => {
  it.each(['LED', 'DIP', 'SEG7'])('A: から取り出した %s.ASM を貼って組み立てると、A: の .COM と同じバイト列', async (name) => {
    const cpm = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: KIT });
    const source = String.fromCharCode(...(cpm.readDiskFile(0, `${name}.ASM`) ?? []));
    expect(source).toContain(`${name}.COM - `);
    const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    standard.setSource(source);
    const outcome = await standard.assembleCom();
    const image = outcome.status === 'assembled' ? comImageOf(outcome.segments) : undefined;
    if (image === undefined || !image.ok) {
      throw new Error(`The source cannot be sent: ${JSON.stringify(outcome)}`);
    }
    const stored = Array.from(cpm.readDiskFile(0, `${name}.COM`) ?? []);
    expect(Array.from(image.bytes)).toEqual(stored.slice(0, image.bytes.length));
    expect(stored.slice(image.bytes.length).every((byte) => byte === 0x1A)).toBe(true);
    standard.dispose();
    cpm.dispose();
  });

  it('直した LED.ASM を LED の名前で送ると、A: の LED.COM と入れ替わって動く（os/cpm の README に書いた手順）', async () => {
    for (const path of OS_README_PATHS) {
      const line = readmeLineWith(path, '`SEG7.COM`');
      expect(line, path).toContain('`LED.ASM`');
      expect(line, path).toContain('`LED`');
    }
    const clock = new FakeClock();
    const assembler = createAsm80Adapter();
    const first = new Workbench({ clock, assembler, cpm: KIT });
    const source = String.fromCharCode(...(first.readDiskFile(0, 'LED.ASM') ?? []));
    first.dispose();
    const changed = source.replace('Counting on the LEDs.', 'Changed.').replace('COUNT:  DB   0', 'COUNT:  DB   0xA5');
    expect(changed).not.toBe(source);
    const standard = new Workbench({ clock, assembler });
    standard.setSource(changed);
    const outcome = await standard.assembleCom();
    const image = outcome.status === 'assembled' ? comImageOf(outcome.segments) : undefined;
    const name = comFileNameOf('LED');
    if (image === undefined || !image.ok || !name.ok) {
      throw new Error(`The source cannot be sent: ${JSON.stringify(outcome)}`);
    }
    const cpm = new Workbench({ clock, assembler, cpm: KIT, cpmFiles: [{ name: name.fileName, data: image.bytes }] });
    expect(listFiles(cpm.readDisk(0)).map((file) => file.name)).toEqual(INITIAL_DISK_NAMES);
    cpm.toggleBreakpoint(0x0100);
    cpm.run();
    clock.frames(SETTLE_FRAMES);
    cpm.typeText('LED\r');
    clock.frames(5);
    expect(cpm.getSnapshot().terminal.lines.at(-1)).toBe('Changed. Press Enter to stop.');
    expect(cpm.board.leds.value).toBeGreaterThanOrEqual(0xA5);
    cpm.typeText('\r');
    clock.frames(SETTLE_FRAMES);
    expect(cpm.getSnapshot().terminal.lines.slice(-2)).toEqual(['Changed. Press Enter to stop.', 'A>']);
    standard.dispose();
    cpm.dispose();
  });
});

describe('README のいちばん小さいプログラム', () => {
  const source = readmeSource('README.md');

  it('どの README にも、同じものが載っている', () => {
    expect(source).toContain('ORG  0x0100');
    for (const path of README_PATHS) {
      expect(readmeSource(path), path).toBe(source);
    }
  });

  it('エディタから送ると、1 行を出してプロンプトへ戻る', async () => {
    const clock = new FakeClock();
    const assembler = createAsm80Adapter();
    const standard = new Workbench({ clock, assembler });
    standard.setSource(source);
    const outcome = await standard.assembleCom();
    if (outcome.status !== 'assembled') {
      throw new Error(`The source did not assemble: ${JSON.stringify(outcome)}`);
    }
    const image = comImageOf(outcome.segments);
    const name = comFileNameOf('PROG');
    if (!image.ok || !name.ok) {
      throw new Error('The program cannot be sent');
    }
    const cpm = new Workbench({ clock, assembler, cpm: KIT, cpmFiles: [{ name: name.fileName, data: image.bytes }] });
    cpm.run();
    clock.frames(SETTLE_FRAMES);
    cpm.typeText('PROG\r');
    clock.frames(SETTLE_FRAMES);
    // README に書いたとおり、プログラムの最初の命令の前で止まる。
    expect(cpm.getSnapshot().stop).toMatchObject({ cause: 'breakpoint', address: 0x0100 });
    cpm.run();
    clock.frames(SETTLE_FRAMES);
    expect(cpm.getSnapshot().terminal.lines.slice(-3)).toEqual(['Hello from the editor!', '', 'A>']);
    // 入れたプログラムは、ディスクの変更に数えない。
    expect(cpm.getSnapshot().disks[0]?.dirty).toBe(false);
    standard.dispose();
    cpm.dispose();
  });

  /** ソースを `.COM` にしたバイト列。 */
  async function comBytesOf(text: string): Promise<number[]> {
    const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    try {
      standard.setSource(text);
      const outcome = await standard.assembleCom();
      const image = outcome.status === 'assembled' ? comImageOf(outcome.segments) : undefined;
      if (image === undefined || !image.ok) {
        throw new Error(`The source cannot be sent: ${JSON.stringify(outcome)}`);
      }
      return Array.from(image.bytes);
    } finally {
      standard.dispose();
    }
  }

  it('終わりの、埋める値を付けない DS は、ファイルに入らない（os/cpm の README に書いた決まり）', async () => {
    const plain = await comBytesOf(source);
    expect(await comBytesOf(`${source}BUFFER: DS   128\n`)).toEqual(plain);
  });

  it('埋める値を付けた DS は、終わりに置いても、その値のバイトが入る（README の `DS 3,0xAA`）', async () => {
    for (const path of ['os/cpm/README.md', 'os/cpm/README.ja.md']) {
      expect(readFileSync(join(ROOT_DIR, ...path.split('/')), 'utf8'), path).toContain('`DS 3,0xAA`');
    }
    const plain = await comBytesOf(source);
    expect(await comBytesOf(`${source}        DS 3,0xAA\n`)).toEqual([...plain, 0xAA, 0xAA, 0xAA]);
  });

  it('終わりの DS: 値を省いたものは入らず、0 を付けたものは 0x00 が入る（同じではない）', async () => {
    const head = '        ORG  0x0100\n        DB   0x11\n';
    expect(await comBytesOf(`${head}        DS   3\n`)).toEqual([0x11]);
    expect(await comBytesOf(`${head}        DS   3,0\n`)).toEqual([0x11, 0x00, 0x00, 0x00]);
    // 値を付けた DS の後ろの、値を省いた DS だけが、入らない。
    expect(await comBytesOf(`${head}        DS   3,0xAA\n        DS   3\n`)).toEqual([0x11, 0xAA, 0xAA, 0xAA]);
  });

  it('途中の DS: 値を付けたものはその値、付けないものは 0x00', async () => {
    const lines = ['        ORG  0x0100', '        DB   0x11', '        DS   2,0xA5', '        DS   2', '        RET', '        DS   3', ''];
    expect(await comBytesOf(lines.join('\n'))).toEqual([0x11, 0xA5, 0xA5, 0x00, 0x00, 0xC9]);
  });
});
