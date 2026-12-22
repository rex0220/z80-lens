import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { DISK_FILE_CAPACITY, DISK_IMAGE_SIZE, buildDisk, createBlankDisk, listFiles, readFile, recordOffset } from '../../../src/disk';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { INITIAL_DISK_NAMES } from '../../helpers/initial-disk';

// CP/M モードの Workbench の、ディスクの操作（docs/architecture.md S3b-8 (a)）。本物のボード・本物の OS・偽の時計。

const KIT = buildCpmKit(CPM_PARTS);

/** コマンドが終わるまで待つフレームの数（4 MHz で 1 秒ほど）。 */
const SETTLE_FRAMES = 60;

function bytesOf(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

function created() {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
  let notified = 0;
  workbench.subscribe(() => {
    notified += 1;
  });
  return {
    clock,
    workbench,
    disks: () => workbench.getSnapshot().disks,
    names: (drive: number) => listFiles(workbench.readDisk(drive)).map(({ name }) => name),
    notified: () => notified,
    /** コマンドを打って、終わるまで進める。 */
    command: (line: string) => {
      workbench.typeText(`${line}\r`);
      clock.frames(SETTLE_FRAMES);
    },
    tail: (count: number) => workbench.getSnapshot().terminal.lines.slice(-count),
  };
}

/** Run して、プロンプトが出るまで進める。 */
function started() {
  const context = created();
  context.workbench.run();
  context.clock.frames(SETTLE_FRAMES);
  return context;
}

/** 過去の位置を表示している状態にする（2 命令進めて、1 つ戻る）。 */
function inPast() {
  const context = created();
  context.workbench.step();
  context.workbench.step();
  context.workbench.stepBack();
  expect(context.workbench.board.history.isAtLatest).toBe(false);
  return context;
}

/** ファイルを 1 つ入れた、256,256 バイトのイメージ。 */
const WORK_IMAGE = buildDisk([{ name: 'NOTE.TXT', data: bytesOf('hello\r\n') }]);

describe('写しの中のディスクの状態', () => {
  it('始めは、A: が初期ディスク、B: が空のディスク。保存していない変更は無い', () => {
    const { disks, workbench } = created();
    expect(disks()).toEqual([
      { origin: { kind: 'initial' }, version: workbench.board.disk?.mediumVersion(0), dirty: false },
      { origin: { kind: 'blank' }, version: workbench.board.disk?.mediumVersion(1), dirty: false },
    ]);
    expect(Object.isFrozen(disks())).toBe(true);
    expect(Object.isFrozen(disks()[0])).toBe(true);
  });

  it('標準モードでは空', () => {
    const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect(standard.getSnapshot().disks).toEqual([]);
    standard.step();
    expect(standard.getSnapshot().disks).toEqual([]);
  });

  it('変わっていなければ、前の写しと同じオブジェクト（並びも、中のドライブも）', () => {
    const { disks, workbench } = created();
    const before = disks();
    workbench.step();
    workbench.setSpeed('max');
    expect(disks()).toBe(before);
  });

  it('片方のドライブだけが変わったら、もう片方は同じオブジェクト', () => {
    const { disks, workbench } = created();
    const before = disks();
    expect(workbench.resetDisk(1, 'blank')).toBe(true);
    expect(disks()).not.toBe(before);
    expect(disks()[0]).toBe(before[0]);
    expect(disks()[1]).not.toBe(before[1]);
    expect(disks()[1]?.version).toBe((before[1]?.version ?? 0) + 1);
  });
});

describe('イメージを開く', () => {
  it('ドライブに入れて、もとをファイルの名前にする（保存していない変更は無い）。画面に知らせる', () => {
    const { disks, names, notified, workbench } = created();
    const before = notified();
    expect(workbench.loadDiskImage(1, 'work.img', WORK_IMAGE)).toEqual({ ok: true });
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'work.img' }, dirty: false });
    expect(disks()[0]).toMatchObject({ origin: { kind: 'initial' }, dirty: false });
    expect(notified()).toBe(before + 1);
  });

  it('A: にも入れられる', () => {
    const { disks, names, workbench } = created();
    expect(workbench.loadDiskImage(0, 'work.dsk', WORK_IMAGE)).toEqual({ ok: true });
    expect(names(0)).toEqual(['NOTE.TXT']);
    expect(disks()[0]?.origin).toEqual({ kind: 'image', name: 'work.dsk' });
  });

  it('渡したバイト列の写しを持つ（後から書き換えても、ディスクは変わらない）', () => {
    const { workbench } = created();
    const image = WORK_IMAGE.slice();
    workbench.loadDiskImage(1, 'work.img', image);
    image.fill(0x00);
    expect(Array.from(workbench.readDisk(1))).toEqual(Array.from(WORK_IMAGE));
  });

  it.each([0, DISK_IMAGE_SIZE - 1, DISK_IMAGE_SIZE + 1])('%i バイトは入れない（何も変えない・知らせない）', (size) => {
    const { disks, names, notified, workbench } = created();
    const before = disks();
    const count = notified();
    expect(workbench.loadDiskImage(0, 'bad.img', new Uint8Array(size))).toEqual({
      ok: false,
      error: 'size',
      expected: DISK_IMAGE_SIZE,
      actual: size,
    });
    expect(disks()).toBe(before);
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    expect(notified()).toBe(count);
  });

  it('動いている OS は、次にディスクを使うときに、入れ替わったディスクを読む', () => {
    const { command, tail, workbench } = started();
    command('DIR B:');
    expect(tail(2)).toEqual(['No file', 'A>']);
    expect(workbench.loadDiskImage(1, 'work.img', WORK_IMAGE)).toEqual({ ok: true });
    command('DIR B:');
    expect(tail(2)).toEqual(['B: NOTE     TXT', 'A>']);
    command('TYPE B:NOTE.TXT');
    expect(tail(3)).toEqual(['hello', '', 'A>']);
  });
});

describe('初期ディスク・空のディスクにする', () => {
  it('空のディスクにする', () => {
    const { disks, names, workbench } = created();
    expect(workbench.resetDisk(0, 'blank')).toBe(true);
    expect(names(0)).toEqual([]);
    expect(Array.from(workbench.readDisk(0))).toEqual(Array.from(createBlankDisk()));
    expect(disks()[0]).toMatchObject({ origin: { kind: 'blank' }, dirty: false });
  });

  it('初期ディスクに戻す（変えた後でも、始めと同じ中身）', () => {
    const { disks, names, workbench } = created();
    workbench.addDiskFile(0, 'x.txt', bytesOf('x'));
    workbench.resetDisk(0, 'blank');
    expect(workbench.resetDisk(0, 'initial')).toBe(true);
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    expect(Array.from(workbench.readDisk(0))).toEqual(Array.from(KIT.createInitialDisk()));
    expect(disks()[0]).toMatchObject({ origin: { kind: 'initial' }, dirty: false });
  });

  it('B: も、初期ディスクにできる', () => {
    const { disks, names, workbench } = created();
    expect(workbench.resetDisk(1, 'initial')).toBe(true);
    expect(names(1)).toEqual(INITIAL_DISK_NAMES);
    expect(disks()[1]?.origin).toEqual({ kind: 'initial' });
  });
});

describe('ファイルを入れる', () => {
  it('名前を大文字にして書く。ディスクのもとは変わらず、保存していない変更になる。画面に知らせる', () => {
    const { disks, names, notified, workbench } = created();
    const before = notified();
    expect(workbench.addDiskFile(1, 'note.txt', bytesOf('hello'))).toEqual({ ok: true, name: 'NOTE.TXT', replaced: false });
    expect(names(1)).toEqual(['NOTE.TXT']);
    expect(Array.from(readFile(workbench.readDisk(1), 'NOTE.TXT') ?? []).slice(0, 6)).toEqual([...bytesOf('hello'), 0x1A]);
    expect(disks()[1]).toMatchObject({ origin: { kind: 'blank' }, dirty: true });
    expect(disks()[0]).toMatchObject({ dirty: false });
    expect(notified()).toBe(before + 1);
  });

  it('すでに変更があるディスクにまた入れると、版の番号が進む（新しいオブジェクト）', () => {
    const { disks, workbench } = created();
    workbench.addDiskFile(1, 'a.txt', bytesOf('a'));
    const before = disks();
    workbench.addDiskFile(1, 'b.txt', bytesOf('b'));
    expect(disks()[1]).not.toBe(before[1]);
    expect(disks()[1]).toEqual({ origin: { kind: 'blank' }, version: (before[1]?.version ?? 0) + 1, dirty: true });
    expect(disks()[0]).toBe(before[0]);
  });

  it('同じ名前のファイルがあれば、置き換える', () => {
    const { names, workbench } = created();
    expect(workbench.addDiskFile(0, 'README.TXT', bytesOf('new'))).toEqual({ ok: true, name: 'README.TXT', replaced: true });
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    expect(Array.from(readFile(workbench.readDisk(0), 'README.TXT') ?? []).slice(0, 4)).toEqual([...bytesOf('new'), 0x1A]);
  });

  it.each([
    ['名前が長い', 'long-name-here.txt', 1, 'bad-name'],
    ['拡張子が長い', 'a.html', 1, 'bad-name'],
    ['空きが足りない（A: には、もうファイルがある）', 'big.bin', DISK_FILE_CAPACITY, 'disk-full'],
  ] as const)('%s: 入れない（何も変えない・知らせない）', (_, name, size, error) => {
    const { disks, notified, workbench } = created();
    const before = disks();
    const image = Array.from(workbench.readDisk(0));
    const count = notified();
    expect(workbench.addDiskFile(0, name, new Uint8Array(size))).toEqual({ ok: false, error });
    expect(disks()).toBe(before);
    expect(Array.from(workbench.readDisk(0))).toEqual(image);
    expect(notified()).toBe(count);
  });

  it('空のディスクには、241 KB ちょうどまで入る', () => {
    const { workbench } = created();
    expect(workbench.addDiskFile(1, 'big.bin', new Uint8Array(DISK_FILE_CAPACITY + 1))).toEqual({ ok: false, error: 'disk-full' });
    expect(workbench.addDiskFile(1, 'big.bin', new Uint8Array(DISK_FILE_CAPACITY))).toMatchObject({ ok: true });
  });

  it('ディレクトリがいっぱいなら、入れない', () => {
    const { names, workbench } = created();
    for (let index = 0; index < 64; index++) {
      expect(workbench.addDiskFile(1, `F${index}.TXT`, new Uint8Array(0))).toMatchObject({ ok: true });
    }
    expect(workbench.addDiskFile(1, 'LAST.TXT', new Uint8Array(0))).toEqual({ ok: false, error: 'directory-full' });
    expect(names(1)).toHaveLength(64);
  });

  it('動いている OS から見える（DIR に出て、実行できる）', () => {
    const { command, tail, workbench } = started();
    const hello = readFile(workbench.readDisk(0), 'HELLO.COM');
    expect(workbench.addDiskFile(1, 'hi.com', hello ?? new Uint8Array(0))).toMatchObject({ ok: true, name: 'HI.COM' });
    command('DIR B:');
    expect(tail(2)).toEqual(['B: HI       COM', 'A>']);
    command('B:HI');
    expect(tail(2)[1]).toBe('A>');
    expect(tail(3).join('\n')).toContain('Hello');
  });
});

describe('イメージを保存する', () => {
  it('今の中身と名前を返し、保存していない変更は無いものとする（もとは、保存したファイル）', () => {
    const { disks, notified, workbench } = created();
    workbench.addDiskFile(0, 'note.txt', bytesOf('hello'));
    expect(disks()[0]?.dirty).toBe(true);
    const before = notified();
    const saved = workbench.saveDiskImage(0);
    expect(saved?.name).toBe('z80-lens-a.img');
    expect(Array.from(saved?.bytes ?? [])).toEqual(Array.from(workbench.readDisk(0)));
    expect(listFiles(saved?.bytes ?? createBlankDisk()).map(({ name }) => name)).toContain('NOTE.TXT');
    expect(disks()[0]).toMatchObject({ origin: { kind: 'image', name: 'z80-lens-a.img' }, dirty: false });
    expect(notified()).toBe(before + 1);
  });

  it('B: は z80-lens-b.img。開いたイメージは、その名前', () => {
    const { workbench } = created();
    expect(workbench.saveDiskImage(1)?.name).toBe('z80-lens-b.img');
    workbench.loadDiskImage(1, 'work.dsk', WORK_IMAGE);
    expect(workbench.saveDiskImage(1)?.name).toBe('work.dsk');
    // 保存した後に、もう一度保存しても、同じ名前。
    expect(workbench.saveDiskImage(1)?.name).toBe('work.dsk');
    expect(workbench.saveDiskImage(0)?.name).toBe('z80-lens-a.img');
    expect(workbench.saveDiskImage(0)?.name).toBe('z80-lens-a.img');
  });

  it('返したバイト列は写し（書き換えても、ディスクは変わらない）', () => {
    const { workbench } = created();
    const saved = workbench.saveDiskImage(0);
    saved?.bytes.fill(0x00);
    expect(Array.from(workbench.readDisk(0))).toEqual(Array.from(KIT.createInitialDisk()));
  });

  it('変更の無いディスクを保存しても、もとは保存したファイルになる', () => {
    const { disks, workbench } = created();
    const before = disks();
    expect(workbench.saveDiskImage(1)?.name).toBe('z80-lens-b.img');
    expect(disks()[1]).toEqual({ origin: { kind: 'image', name: 'z80-lens-b.img' }, version: before[1]?.version, dirty: false });
    expect(disks()[0]).toBe(before[0]);
  });

  it('渡す先（deliver）には、名前と今の中身を渡す。渡してから、保存していない変更を無いものとする', () => {
    const { disks, workbench } = created();
    workbench.addDiskFile(1, 'note.txt', bytesOf('hello'));
    const seen: { name: string; files: string[]; dirty: boolean | undefined; kind: string | undefined }[] = [];
    const saved = workbench.saveDiskImage(1, (name, bytes) => {
      // 渡している最中は、まだ変更あり・もとは空のディスク。
      seen.push({
        name,
        files: listFiles(bytes).map((file) => file.name),
        dirty: disks()[1]?.dirty,
        kind: disks()[1]?.origin.kind,
      });
    });
    expect(seen).toEqual([{ name: 'z80-lens-b.img', files: ['NOTE.TXT'], dirty: true, kind: 'blank' }]);
    expect(saved?.name).toBe('z80-lens-b.img');
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'z80-lens-b.img' }, dirty: false });
  });

  it('渡す先が例外を投げたら、何も変えずに、その例外を投げる（知らせも出さない）', () => {
    const { disks, notified, workbench } = created();
    workbench.addDiskFile(0, 'note.txt', bytesOf('hello'));
    const before = disks();
    const notifiedBefore = notified();
    const failure = new Error('blocked');
    expect(() =>
      workbench.saveDiskImage(0, () => {
        throw failure;
      }),
    ).toThrow(failure);
    expect(disks()).toBe(before);
    expect(disks()[0]).toMatchObject({ origin: { kind: 'initial' }, dirty: true });
    expect(notified()).toBe(notifiedBefore);
    // ディスクを変えずに、次の知らせを出させても、変更あり・もとは初期ディスクのまま
    // （中で、保存した版やもとを、渡す前に書き換えていない）。
    workbench.clearTerminal();
    expect(notified()).toBe(notifiedBefore + 1);
    expect(disks()).toBe(before);
    expect(disks()[0]).toMatchObject({ origin: { kind: 'initial' }, dirty: true });
    workbench.addDiskFile(0, 'more.txt', bytesOf('more'));
    expect(disks()[0]).toMatchObject({ origin: { kind: 'initial' }, dirty: true });
    // 次に渡せたら、保存になる。
    expect(workbench.saveDiskImage(0, () => undefined)?.name).toBe('z80-lens-a.img');
    expect(disks()[0]).toMatchObject({ origin: { kind: 'image', name: 'z80-lens-a.img' }, dirty: false });
  });

  it('渡している間にそのドライブへ足したファイルは、保存していない変更として残る', () => {
    const { disks, workbench } = created();
    workbench.addDiskFile(1, 'a.txt', bytesOf('a'));
    const saved = workbench.saveDiskImage(1, () => {
      expect(workbench.addDiskFile(1, 'b.txt', bytesOf('b')).ok).toBe(true);
    });
    // 保存したのは、取り出したときの中身（A.TXT だけ）。
    expect(listFiles(saved?.bytes ?? new Uint8Array(0)).map((file) => file.name)).toEqual(['A.TXT']);
    expect(listFiles(workbench.readDisk(1)).map((file) => file.name)).toEqual(['A.TXT', 'B.TXT']);
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'z80-lens-b.img' }, dirty: true });
    // ディスクを変えずに、次の知らせを出させても、変更ありのまま。
    workbench.clearTerminal();
    expect(disks()[1]?.dirty).toBe(true);
    // もう一度保存すれば、変更は無くなる。
    expect(listFiles(workbench.saveDiskImage(1)?.bytes ?? new Uint8Array(0)).map((file) => file.name)).toEqual(['A.TXT', 'B.TXT']);
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'z80-lens-b.img' }, dirty: false });
  });

  it('渡している間に、ほかのドライブが変わっても、渡したドライブは保存になる', () => {
    const { disks, workbench } = created();
    workbench.addDiskFile(1, 'a.txt', bytesOf('a'));
    workbench.saveDiskImage(1, () => {
      workbench.addDiskFile(0, 'other.txt', bytesOf('o'));
    });
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'z80-lens-b.img' }, dirty: false });
    expect(disks()[0]).toMatchObject({ origin: { kind: 'initial' }, dirty: true });
  });

  it('渡している間にイメージを開いたら、開いたディスクのもとと状態は、そのまま（知らせも足さない）', () => {
    const { disks, notified, workbench } = created();
    workbench.addDiskFile(1, 'a.txt', bytesOf('a'));
    let notifiedInside = -1;
    let disksInside: ReturnType<typeof disks> | undefined;
    const saved = workbench.saveDiskImage(1, () => {
      expect(workbench.loadDiskImage(1, 'work.dsk', WORK_IMAGE).ok).toBe(true);
      notifiedInside = notified();
      disksInside = disks();
    });
    expect(saved?.name).toBe('z80-lens-b.img');
    expect(listFiles(saved?.bytes ?? new Uint8Array(0)).map((file) => file.name)).toEqual(['A.TXT']);
    // 入れ替えた側が、もう知らせている。保存の側は、知らせを足さない。
    expect(notified()).toBe(notifiedInside);
    expect(disks()).toBe(disksInside);
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: false });
    workbench.clearTerminal();
    expect(disks()).toBe(disksInside);
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: false });
  });

  it('渡している間に、同じ名前のイメージを開き直しただけなら、開いたディスクは変更なしのまま', () => {
    const { disks, notified, workbench } = created();
    workbench.loadDiskImage(0, 'work.dsk', WORK_IMAGE);
    workbench.addDiskFile(0, 'a.txt', bytesOf('a'));
    expect(disks()[0]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: true });
    let notifiedInside = -1;
    const saved = workbench.saveDiskImage(0, () => {
      expect(workbench.loadDiskImage(0, 'work.dsk', WORK_IMAGE).ok).toBe(true);
      notifiedInside = notified();
    });
    // 保存する名前は、開き直したものと同じ。保存したのは、前のディスク（A.TXT がある）。
    expect(saved?.name).toBe('work.dsk');
    expect(listFiles(saved?.bytes ?? new Uint8Array(0)).map((file) => file.name)).toContain('A.TXT');
    expect(listFiles(workbench.readDisk(0)).map((file) => file.name)).not.toContain('A.TXT');
    expect(notified()).toBe(notifiedInside);
    expect(disks()[0]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: false });
    // ディスクを変えずに、次の知らせを出させても、変更なしのまま（中で、古い版を覚え直していない）。
    workbench.clearTerminal();
    expect(disks()[0]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: false });
  });

  it.each([
    ['開いたイメージ（同じ名前で保存する）', true],
    ['空のディスク（保存すると、もとが変わる）', false],
  ])('渡している間に、同じドライブをもう一度保存しても、後の保存が残る: %s', (_name, opened) => {
    const { disks, notified, workbench } = created();
    if (opened) {
      workbench.loadDiskImage(1, 'work.dsk', WORK_IMAGE);
    }
    const name = opened ? 'work.dsk' : 'z80-lens-b.img';
    let notifiedInside = -1;
    const inner: string[][] = [];
    const outer = workbench.saveDiskImage(1, () => {
      workbench.addDiskFile(1, 'late.txt', bytesOf('late'));
      inner.push(listFiles(workbench.saveDiskImage(1)?.bytes ?? new Uint8Array(0)).map((file) => file.name));
      notifiedInside = notified();
    });
    // 外の保存が渡したのは、足す前の中身。中の保存は、足した後の中身。
    expect(listFiles(outer?.bytes ?? new Uint8Array(0)).map((file) => file.name)).not.toContain('LATE.TXT');
    expect(inner).toHaveLength(1);
    expect(inner[0]).toContain('LATE.TXT');
    // 中の保存が済んでいるので、今のディスクは、変更なし（外の保存が、古い版を覚え直さない。知らせも足さない）。
    expect(notified()).toBe(notifiedInside);
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name }, dirty: false });
    workbench.clearTerminal();
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name }, dirty: false });
    // その後に変えれば、また変更ありになる。
    workbench.addDiskFile(1, 'more.txt', bytesOf('more'));
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name }, dirty: true });
  });

  it('渡している間の、変更の無い保存し直し（保存した版は変わらない）は、外の保存を妨げない', () => {
    const { disks, notified, workbench } = created();
    workbench.loadDiskImage(1, 'work.dsk', WORK_IMAGE);
    const before = disks();
    expect(before[1]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: false });
    let notifiedInside = -1;
    const saved = workbench.saveDiskImage(1, () => {
      expect(workbench.saveDiskImage(1)?.name).toBe('work.dsk');
      notifiedInside = notified();
    });
    expect(saved?.name).toBe('work.dsk');
    // 外の保存も、終わりまで進む（知らせを 1 回出す）。ドライブの状態は、同じもの。
    expect(notified()).toBe(notifiedInside + 1);
    expect(disks()).toBe(before);
    workbench.clearTerminal();
    expect(disks()).toBe(before);
  });

  it('変更のあるディスクを渡している間に、同じ中身をもう一度保存しても（中の保存が先に済む）、変更なしになる', () => {
    const { disks, notified, workbench } = created();
    workbench.loadDiskImage(1, 'work.dsk', WORK_IMAGE);
    workbench.addDiskFile(1, 'a.txt', bytesOf('a'));
    let notifiedInside = -1;
    workbench.saveDiskImage(1, () => {
      workbench.saveDiskImage(1);
      notifiedInside = notified();
    });
    // 中の保存で、保存した版が変わっている。外の保存は、知らせを足さない。
    expect(notified()).toBe(notifiedInside);
    workbench.clearTerminal();
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: false });
  });

  it('渡している間にイメージを開いて、さらに変えたら、開いたディスクは変更ありのまま', () => {
    const { disks, workbench } = created();
    workbench.saveDiskImage(1, () => {
      workbench.loadDiskImage(1, 'work.dsk', WORK_IMAGE);
      workbench.addDiskFile(1, 'new.txt', bytesOf('n'));
    });
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: true });
    // ディスクを変えずに、次の知らせを出させても、変更ありのまま（中で、保存したことにしていない）。
    workbench.clearTerminal();
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: true });
    // 同じ名前のイメージを開き直したときも、同じ（もとは、新しく開いたもの）。
    workbench.loadDiskImage(0, 'work.dsk', WORK_IMAGE);
    workbench.saveDiskImage(0, () => {
      workbench.loadDiskImage(0, 'work.dsk', WORK_IMAGE);
      workbench.addDiskFile(0, 'new.txt', bytesOf('n'));
    });
    workbench.clearTerminal();
    expect(disks()[0]).toMatchObject({ origin: { kind: 'image', name: 'work.dsk' }, dirty: true });
  });

  it('過去の位置では、渡す先を呼ばない', () => {
    const context = inPast();
    let calls = 0;
    expect(
      context.workbench.saveDiskImage(0, () => {
        calls += 1;
      }),
    ).toBeUndefined();
    expect(calls).toBe(0);
  });

  it('変更の無いディスクを、同じ名前で保存し直しても、ドライブの状態は同じもの（描き直させない）', () => {
    const { disks, workbench } = created();
    workbench.saveDiskImage(1);
    const before = disks();
    expect(workbench.saveDiskImage(1)?.name).toBe('z80-lens-b.img');
    expect(disks()).toBe(before);
    // 開いたイメージも、同じ。
    workbench.loadDiskImage(0, 'work.dsk', WORK_IMAGE);
    const opened = disks();
    expect(workbench.saveDiskImage(0)?.name).toBe('work.dsk');
    expect(disks()).toBe(opened);
  });

  it('保存した後に変えたら、また保存していない変更になる', () => {
    const { disks, workbench } = created();
    workbench.saveDiskImage(1);
    expect(disks()[1]?.dirty).toBe(false);
    workbench.addDiskFile(1, 'a.txt', bytesOf('a'));
    expect(disks()[1]).toMatchObject({ origin: { kind: 'image', name: 'z80-lens-b.img' }, dirty: true });
  });
});

describe('OS がディスクに書いたとき', () => {
  it('保存していない変更になる（書いたドライブだけ）', () => {
    const { command, disks, names } = started();
    expect(disks().map(({ dirty }) => dirty)).toEqual([false, false]);
    command('COPY README.TXT B:COPY.TXT');
    expect(names(1)).toEqual(['COPY.TXT']);
    expect(disks().map(({ dirty }) => dirty)).toEqual([false, true]);
    command('ERA README.TXT');
    expect(disks().map(({ dirty }) => dirty)).toEqual([true, true]);
  });

  it('読むだけ（DIR・TYPE・実行）では、変更にならない', () => {
    const { command, disks } = started();
    const before = disks();
    command('DIR');
    command('TYPE README.TXT');
    command('HELLO');
    command('DIR B:');
    expect(disks()).toBe(before);
  });
});

describe('Reset と履歴', () => {
  it('Reset しても、ディスクの中身・もと・保存していない変更は残る', () => {
    const { disks, names, workbench } = created();
    workbench.loadDiskImage(1, 'work.img', WORK_IMAGE);
    workbench.addDiskFile(0, 'a.txt', bytesOf('a'));
    const before = disks();
    workbench.reset();
    expect(disks()).toBe(before);
    expect(names(0)).toContain('A.TXT');
    expect(names(1)).toEqual(['NOTE.TXT']);
  });

  it('戻っても、ディスクの中身と状態は巻き戻らない（今の中身を読む）', () => {
    const { command, disks, names, workbench } = started();
    command('ERA README.TXT');
    workbench.pause();
    const after = disks();
    expect(after[0]?.dirty).toBe(true);
    workbench.stepBack();
    expect(workbench.board.history.isAtLatest).toBe(false);
    expect(disks()).toBe(after);
    expect(names(0)).toEqual(INITIAL_DISK_NAMES.filter((name) => name !== 'README.TXT'));
  });
});

describe('履歴の過去の位置では、受けない（何も変えない・知らせない）', () => {
  it('イメージを開く', () => {
    const { disks, names, notified, workbench } = inPast();
    const before = disks();
    const count = notified();
    expect(workbench.loadDiskImage(1, 'work.img', WORK_IMAGE)).toEqual({ ok: false, error: 'in-past' });
    // 大きさの違うイメージでも、過去の位置であることを先に知らせる。
    expect(workbench.loadDiskImage(1, 'bad.img', new Uint8Array(1))).toEqual({ ok: false, error: 'in-past' });
    expect(disks()).toBe(before);
    expect(names(1)).toEqual([]);
    expect(notified()).toBe(count);
  });

  it('初期ディスク・空のディスクにする', () => {
    const { disks, names, notified, workbench } = inPast();
    const before = disks();
    const count = notified();
    expect(workbench.resetDisk(0, 'blank')).toBe(false);
    expect(workbench.resetDisk(1, 'initial')).toBe(false);
    expect(disks()).toBe(before);
    expect(names(0)).toEqual(INITIAL_DISK_NAMES);
    expect(names(1)).toEqual([]);
    expect(notified()).toBe(count);
  });

  it('ファイルを入れる', () => {
    const { disks, names, notified, workbench } = inPast();
    const before = disks();
    const count = notified();
    expect(workbench.addDiskFile(1, 'a.txt', bytesOf('a'))).toEqual({ ok: false, error: 'in-past' });
    expect(workbench.addDiskFile(1, 'bad name.txt', bytesOf('a'))).toEqual({ ok: false, error: 'in-past' });
    expect(disks()).toBe(before);
    expect(names(1)).toEqual([]);
    expect(notified()).toBe(count);
  });

  it('イメージを保存する', () => {
    const context = inPast();
    context.workbench.goToLatest();
    context.workbench.addDiskFile(0, 'a.txt', bytesOf('a'));
    context.workbench.stepBack();
    const before = context.disks();
    const count = context.notified();
    expect(context.workbench.saveDiskImage(0)).toBeUndefined();
    expect(context.disks()).toBe(before);
    expect(before[0]).toMatchObject({ origin: { kind: 'initial' }, dirty: true });
    expect(context.notified()).toBe(count);
  });

  it('中身を読むのは、過去の位置でもできる', () => {
    const { workbench } = inPast();
    expect(listFiles(workbench.readDisk(0)).map(({ name }) => name)).toEqual(INITIAL_DISK_NAMES);
  });

  it('最新の位置へ戻れば、受ける', () => {
    const { names, workbench } = inPast();
    workbench.goToLatest();
    expect(workbench.addDiskFile(1, 'a.txt', bytesOf('a'))).toMatchObject({ ok: true });
    expect(names(1)).toEqual(['A.TXT']);
  });
});

describe('ファイルを 1 つ読む（readDiskFile。S3c-5）', () => {
  it('ディスクにあるままの中身（128 バイトの倍数。テキストの終わりは 0x1A）', () => {
    const { workbench } = created();
    const expected = readFile(KIT.createInitialDisk(), 'README.TXT');
    const bytes = workbench.readDiskFile(0, 'README.TXT');
    expect(bytes).toBeDefined();
    expect(Array.from(bytes ?? [])).toEqual(Array.from(expected ?? []));
    expect((bytes?.length ?? 1) % 128).toBe(0);
    expect(bytes?.length).toBe(listFiles(workbench.readDisk(0)).find(({ name }) => name === 'README.TXT')?.size);
    expect(bytes?.[bytes.length - 1]).toBe(0x1A);
  });

  it('名前は、一覧に出ているそのまま（大文字にしない）', () => {
    const { workbench } = created();
    expect(workbench.readDiskFile(0, 'HELLO.COM')).toBeDefined();
    expect(workbench.readDiskFile(0, 'hello.com')).toBeUndefined();
  });

  it('大文字と小文字だけが違う 2 つのファイルを、取り違えない（プログラムが作った小文字の名前）', () => {
    const { workbench, names } = created();
    const image = buildDisk([
      { name: 'A.TXT', data: Uint8Array.of(0x41) },
      { name: 'B.TXT', data: Uint8Array.of(0x42) },
    ]);
    // ディレクトリの 2 つ目の件の名前の 1 文字目を、小文字の a にする。
    image[recordOffset(0) + 32 + 1] = 0x61;
    expect(workbench.loadDiskImage(1, 'names.img', image)).toEqual({ ok: true });
    expect(names(1)).toEqual(['A.TXT', 'a.TXT']);
    const before = workbench.getSnapshot();
    expect(workbench.readDiskFile(1, 'A.TXT')?.[0]).toBe(0x41);
    expect(workbench.readDiskFile(1, 'a.TXT')?.[0]).toBe(0x42);
    expect(workbench.readDiskFile(1, 'a.TXT')).toHaveLength(128);
    expect(workbench.getSnapshot()).toBe(before);
  });

  it('一覧のどのファイルも、一覧の名前で読める（小文字の名前だけのファイルも）', () => {
    const { workbench, names } = created();
    const image = buildDisk([{ name: 'A.TXT', data: Uint8Array.of(0x63, 0x70, 0x6D) }]);
    image[recordOffset(0) + 1] = 0x61;
    expect(workbench.loadDiskImage(1, 'lower.img', image)).toEqual({ ok: true });
    expect(names(1)).toEqual(['a.TXT']);
    expect(Array.from(workbench.readDiskFile(1, 'a.TXT')?.subarray(0, 3) ?? [])).toEqual([0x63, 0x70, 0x6D]);
    expect(workbench.readDiskFile(1, 'A.TXT')).toBeUndefined();
    for (const drive of [0, 1]) {
      for (const { name, size } of listFiles(workbench.readDisk(drive))) {
        expect(workbench.readDiskFile(drive, name), name).toHaveLength(size);
      }
    }
  });

  it('無いファイル・使えない名前は undefined', () => {
    const { workbench } = created();
    expect(workbench.readDiskFile(0, 'NONE.TXT')).toBeUndefined();
    expect(workbench.readDiskFile(1, 'README.TXT')).toBeUndefined();
    expect(workbench.readDiskFile(0, 'too-long-name.txt')).toBeUndefined();
    expect(workbench.readDiskFile(0, '')).toBeUndefined();
  });

  it('ドライブごとに読む', () => {
    const { workbench } = created();
    workbench.addDiskFile(1, 'b.txt', bytesOf('on B'));
    expect(String.fromCharCode(...(workbench.readDiskFile(1, 'B.TXT')?.subarray(0, 4) ?? []))).toBe('on B');
    expect(workbench.readDiskFile(0, 'B.TXT')).toBeUndefined();
  });

  it('呼ぶたびに、新しいバイト列（書き換えても、ディスクは変わらない）', () => {
    const { workbench } = created();
    const first = workbench.readDiskFile(0, 'README.TXT');
    first?.fill(0x00);
    const second = workbench.readDiskFile(0, 'README.TXT');
    expect(second).not.toBe(first);
    expect(second?.[0]).not.toBe(0x00);
    expect(Array.from(workbench.readDisk(0))).toEqual(Array.from(KIT.createInitialDisk()));
  });

  it('何も変えない・知らせない（保存していない変更の印も、そのまま）', () => {
    const { workbench, disks, notified } = created();
    workbench.addDiskFile(0, 'mine.txt', bytesOf('mine'));
    const before = workbench.getSnapshot();
    const count = notified();
    workbench.readDiskFile(0, 'MINE.TXT');
    workbench.readDiskFile(0, 'NONE.TXT');
    expect(workbench.getSnapshot()).toBe(before);
    expect(notified()).toBe(count);
    expect(disks()[0]?.dirty).toBe(true);
    // 次に知らせが出たときにも、「変更あり」のまま（中の「保存した版」も、動かしていない）。
    workbench.toggleBreakpoint(0x0100);
    expect(notified()).toBe(count + 1);
    expect(disks()[0]).toBe(before.disks[0]);
    expect(disks()[0]?.dirty).toBe(true);
  });

  it('履歴の過去の位置でも読める（いつも、今の中身）', () => {
    const { workbench } = inPast();
    expect(workbench.readDiskFile(0, 'README.TXT')?.length).toBe(896);
    expect(workbench.board.history.isAtLatest).toBe(false);
  });

  it('連続実行中でも読める。OS が作ったファイルも読める', () => {
    const { workbench, command } = started();
    command('COPY README.TXT B:R.TXT');
    expect(workbench.getSnapshot().running).toBe(true);
    expect(Array.from(workbench.readDiskFile(1, 'R.TXT') ?? [])).toEqual(
      Array.from(workbench.readDiskFile(0, 'README.TXT') ?? [0]),
    );
  });
});

describe('作りの誤り', () => {
  it.each([
    ['readDisk', (workbench: Workbench) => workbench.readDisk(0)],
    ['loadDiskImage', (workbench: Workbench) => workbench.loadDiskImage(0, 'a.img', createBlankDisk())],
    ['resetDisk', (workbench: Workbench) => workbench.resetDisk(0, 'blank')],
    ['addDiskFile', (workbench: Workbench) => workbench.addDiskFile(0, 'a.txt', new Uint8Array(1))],
    ['saveDiskImage', (workbench: Workbench) => workbench.saveDiskImage(0)],
    ['readDiskFile', (workbench: Workbench) => workbench.readDiskFile(0, 'README.TXT')],
  ] as const)('標準モードで %s を呼ぶと例外', (name, call) => {
    const standard = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect(() => call(standard)).toThrow(`Workbench.${name} is only available in CP/M mode`);
  });

  it.each([2, -1, 0.5])('ドライブ %d は無い（例外。何も変えない）', (drive) => {
    const { disks, workbench } = created();
    const before = disks();
    expect(() => workbench.readDisk(drive)).toThrow(RangeError);
    expect(() => workbench.loadDiskImage(drive, 'a.img', createBlankDisk())).toThrow(RangeError);
    expect(() => workbench.resetDisk(drive, 'blank')).toThrow(RangeError);
    expect(() => workbench.addDiskFile(drive, 'a.txt', new Uint8Array(1))).toThrow(RangeError);
    expect(() => workbench.saveDiskImage(drive)).toThrow(RangeError);
    expect(() => workbench.readDiskFile(drive, 'README.TXT')).toThrow(RangeError);
    expect(disks()).toBe(before);
  });
});
