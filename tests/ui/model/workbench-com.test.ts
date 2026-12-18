import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { AssembleResult, AssemblerAdapter } from '../../../src/assembler';
import { DISK_FILE_CAPACITY, DISK_PADDING_BYTE, createBlankDisk, listFiles, readFile } from '../../../src/disk';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { comImageOf } from '../../../src/ui/model/com-image';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import type { CpmStartFile } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 「CP/M へ送る…」の Workbench の側（docs/architecture.md S3c-3 (b)(c)）: ボードに載せないアセンブル
// （`assembleCom`）と、初期ディスクにファイルを足して始める CP/M モード（`cpmFiles`）。

const KIT = buildCpmKit(CPM_PARTS);

/** コマンドが終わるまで待つフレームの数（4 MHz で 1 秒ほど）。 */
const SETTLE_FRAMES = 60;

/** 標準モードのボードに載せておくプログラム。 */
const COUNTER = `
        ORG  0x0000
        XOR  A
LOOP:   INC  A
        OUT  (0x00),A
        JR   LOOP
`;

/** CP/M のプログラム（1 行を出して戻る）。 */
const HELLO = `
BDOS    EQU  0x0005
        ORG  0x0100
        LD   DE,TEXT
        LD   C,9
        CALL BDOS
        RET
TEXT:   DB   "SENT FROM THE EDITOR",0x0D,0x0A,"$"
`;

const BROKEN = `
        ORG  0x0100
        LD   A,
`;

/** 1 バイト（HALT）を 0x0000 に置く Intel HEX。 */
const HEX_TEXT = ':010000007689\n:00000001FF\n';

function standard(assembler: AssemblerAdapter = createAsm80Adapter()) {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler });
  let count = 0;
  workbench.subscribe(() => {
    count += 1;
  });
  return { clock, workbench, notifications: () => count, snapshot: () => workbench.getSnapshot() };
}

/** 好きなときに結果を返せる、偽のアセンブラ。 */
function deferredAssembler() {
  const real = createAsm80Adapter();
  const sources: string[] = [];
  const resolvers: ((result: AssembleResult) => void)[] = [];
  const assembler: AssemblerAdapter = {
    name: 'deferred',
    assemble: (source) => {
      sources.push(source);
      return new Promise<AssembleResult>((resolve) => {
        resolvers.push(resolve);
      });
    },
  };
  return {
    assembler,
    sources,
    /** `index` 番目（0 始まり）の呼び出しに、本物のアセンブラの結果を返す。 */
    finish: async (index: number) => {
      const source = sources[index];
      const resolve = resolvers[index];
      if (source === undefined || resolve === undefined) {
        throw new Error(`No such call: ${index}`);
      }
      resolve(await real.assemble(source));
    },
  };
}

async function comBytes(source: string): Promise<Uint8Array> {
  const result = await createAsm80Adapter().assemble(source);
  const image = result.ok ? comImageOf(result.program.segments) : undefined;
  if (image === undefined || !image.ok) {
    throw new Error('The source does not make a .COM');
  }
  return image.bytes;
}

function cpm(cpmFiles?: readonly CpmStartFile[]) {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT, cpmFiles });
  return {
    clock,
    workbench,
    snapshot: () => workbench.getSnapshot(),
    names: (drive: number) => listFiles(workbench.readDisk(drive)).map(({ name }) => name),
    /** コマンドを打って、終わるまで（か、止まるまで）進める。 */
    command: (line: string) => {
      workbench.typeText(`${line}\r`);
      clock.frames(SETTLE_FRAMES);
    },
    tail: (count: number) => workbench.getSnapshot().terminal.lines.slice(-count),
  };
}

describe('assembleCom: 通ったとき', () => {
  it('区切りを返す。ボードには載せない', async () => {
    const { workbench, snapshot } = standard();
    workbench.setSource(HELLO);
    const outcome = await workbench.assembleCom();
    expect(outcome.status).toBe('assembled');
    if (outcome.status !== 'assembled') {
      return;
    }
    expect(outcome.segments).toHaveLength(1);
    expect(outcome.segments[0]?.address).toBe(0x0100);
    expect(Array.from(outcome.segments[0]?.bytes.subarray(0, 9) ?? [])).toEqual([
      0x11, 0x09, 0x01, 0x0E, 0x09, 0xCD, 0x05, 0x00, 0xC9,
    ]);
    expect(snapshot().program).toBeUndefined();
    expect(workbench.board.memory.peek(0x0100)).toBe(0x00);
    expect(snapshot()).toMatchObject({ source: HELLO, sourceView: 'editor', dirty: true, assembleErrors: [] });
  });

  it('載っているプログラム・ブレークポイント・履歴・実行の記録を変えず、知らせも出さない', async () => {
    const { workbench, snapshot, notifications } = standard();
    await workbench.loadSource(COUNTER);
    workbench.toggleBreakpoint(0x0004);
    workbench.step();
    workbench.step();
    workbench.step();
    workbench.setSource(HELLO);
    const before = snapshot();
    const memory = Array.from({ length: 0x0110 }, (_, address) => workbench.board.memory.peek(address));
    const notified = notifications();

    expect(await workbench.assembleCom()).toMatchObject({ status: 'assembled' });

    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(notified);
    expect(snapshot().program).toBe(before.program);
    expect([...snapshot().breakpoints]).toEqual([0x0004]);
    expect(snapshot()).toMatchObject({ totalSteps: 3, dirty: true, source: HELLO });
    expect(snapshot().cpu.PC).toBe(0x0004);
    expect(workbench.board.history.length).toBe(3);
    expect(Array.from({ length: 0x0110 }, (_, address) => workbench.board.memory.peek(address))).toEqual(memory);
  });

  it('連続実行は止めない', async () => {
    const { workbench, snapshot, clock } = standard();
    await workbench.loadSource(COUNTER);
    workbench.run();
    clock.frames(3);
    workbench.setSource(HELLO);
    await workbench.assembleCom();
    expect(snapshot().running).toBe(true);
    const steps = snapshot().totalSteps;
    clock.frames(3);
    expect(snapshot().totalSteps).toBeGreaterThan(steps);
  });

  it('履歴の過去の位置にいても、位置は変わらない', async () => {
    const { workbench } = standard();
    await workbench.loadSource(COUNTER);
    workbench.step();
    workbench.step();
    workbench.stepBack();
    workbench.setSource(HELLO);
    await workbench.assembleCom();
    expect(workbench.board.history.position).toBe(1);
    expect(workbench.board.history.length).toBe(2);
  });

  it('前のエラーの表示を消して、知らせる', async () => {
    const { workbench, snapshot, notifications } = standard();
    await workbench.loadSource(BROKEN);
    expect(snapshot().assembleErrors.length).toBeGreaterThan(0);
    workbench.setSource(HELLO);
    const notified = notifications();
    expect(await workbench.assembleCom()).toMatchObject({ status: 'assembled' });
    expect(snapshot().assembleErrors).toEqual([]);
    expect(notifications()).toBe(notified + 1);
  });

  it('Assemble を押していなくても、エディタの今のソースを使う', async () => {
    const deferred = deferredAssembler();
    const { workbench } = standard(deferred.assembler);
    workbench.setSource(HELLO);
    const pending = workbench.assembleCom();
    expect(deferred.sources).toEqual([HELLO]);
    await deferred.finish(0);
    expect(await pending).toMatchObject({ status: 'assembled' });
  });
});

describe('assembleCom: エラー', () => {
  it('エラーを返して assembleErrors に残す。ボードは変えない', async () => {
    const { workbench, snapshot, notifications } = standard();
    await workbench.loadSource(COUNTER);
    workbench.toggleBreakpoint(0x0004);
    workbench.setSource(BROKEN);
    const before = snapshot();
    const notified = notifications();

    const outcome = await workbench.assembleCom();

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') {
      return;
    }
    expect(outcome.errors.length).toBeGreaterThan(0);
    expect(outcome.errors[0]?.line).toBe(3);
    expect(snapshot().assembleErrors).toBe(outcome.errors);
    expect(Object.isFrozen(outcome.errors)).toBe(true);
    expect(notifications()).toBe(notified + 1);
    expect(snapshot().program).toBe(before.program);
    expect([...snapshot().breakpoints]).toEqual([0x0004]);
    expect(snapshot()).toMatchObject({ source: BROKEN, dirty: true, totalSteps: 0, sourceView: 'editor' });
    expect(workbench.board.memory.peek(0x0000)).toBe(0xAF);
  });

  it('行番号は、ソースの行の数に収める', async () => {
    const assembler: AssemblerAdapter = {
      name: 'fake',
      assemble: () =>
        Promise.resolve({
          ok: false,
          errors: [
            { line: 99, message: 'too far' },
            { line: 0, message: 'too near' },
          ],
        }),
    };
    const { workbench, snapshot } = standard(assembler);
    workbench.setSource('one\ntwo\nthree');
    const outcome = await workbench.assembleCom();
    expect(outcome).toEqual({
      status: 'failed',
      errors: [
        { line: 3, message: 'too far' },
        { line: 1, message: 'too near' },
      ],
    });
    expect(snapshot().assembleErrors).toHaveLength(2);
  });

  it('Intel HEX を出していたら、エディタを出す（エラーは、エディタのソースのもの）', async () => {
    const { workbench, snapshot } = standard();
    workbench.setSource(BROKEN);
    expect(workbench.loadHex('one.ihx', HEX_TEXT).status).toBe('loaded');
    expect(snapshot().sourceView).toBe('hex');
    expect(await workbench.assembleCom()).toMatchObject({ status: 'failed' });
    expect(snapshot().sourceView).toBe('editor');
    expect(snapshot().program).toMatchObject({ kind: 'hex' });
  });

  it('通ったときは、Intel HEX を出したまま', async () => {
    const { workbench, snapshot } = standard();
    workbench.setSource(HELLO);
    workbench.loadHex('one.ihx', HEX_TEXT);
    expect(await workbench.assembleCom()).toMatchObject({ status: 'assembled' });
    expect(snapshot().sourceView).toBe('hex');
    // 次に知らせが出たときにも、HEX のまま（中の状態も、変えていない）。
    workbench.toggleBreakpoint(0x0000);
    expect(snapshot().sourceView).toBe('hex');
  });
});

describe('assembleCom: 待っているあいだに変わったとき', () => {
  it('エディタのソースが変わったら、結果を捨てる', async () => {
    const deferred = deferredAssembler();
    const { workbench, snapshot, notifications } = standard(deferred.assembler);
    workbench.setSource(BROKEN);
    const pending = workbench.assembleCom();
    workbench.setSource(HELLO);
    const notified = notifications();
    await deferred.finish(0);
    expect(await pending).toEqual({ status: 'superseded' });
    expect(snapshot().assembleErrors).toEqual([]);
    expect(notifications()).toBe(notified);
  });

  it('通った結果でも、ソースが変わっていたら捨てる', async () => {
    const deferred = deferredAssembler();
    const { workbench } = standard(deferred.assembler);
    workbench.setSource(HELLO);
    const pending = workbench.assembleCom();
    workbench.setSource(`${HELLO}\n; edited`);
    await deferred.finish(0);
    expect(await pending).toEqual({ status: 'superseded' });
  });

  it('途中で変えて、同じ文に戻したら、捨てない（結果は、今のソースのもの）', async () => {
    const deferred = deferredAssembler();
    const { workbench, snapshot } = standard(deferred.assembler);
    workbench.setSource(HELLO);
    const pending = workbench.assembleCom();
    workbench.setSource(`${HELLO}\n; edited`);
    workbench.setSource(HELLO);
    await deferred.finish(0);
    const outcome = await pending;
    expect(outcome.status).toBe('assembled');
    expect(snapshot().source).toBe(HELLO);
    expect(snapshot().assembleErrors).toEqual([]);
  });

  it('通らないソースを、途中で変えて同じ文に戻したら、誤りは今のソースのものとして出る', async () => {
    const deferred = deferredAssembler();
    const { workbench, snapshot } = standard(deferred.assembler);
    workbench.setSource(BROKEN);
    const pending = workbench.assembleCom();
    workbench.setSource(HELLO);
    workbench.setSource(BROKEN);
    await deferred.finish(0);
    expect((await pending).status).toBe('failed');
    expect(snapshot().source).toBe(BROKEN);
    expect(snapshot().assembleErrors.length).toBeGreaterThan(0);
  });

  it('同じソースで Assemble を始めたら、結果を捨てる（載せるほうは、そのまま進む）', async () => {
    const deferred = deferredAssembler();
    const { workbench, snapshot } = standard(deferred.assembler);
    workbench.setSource(COUNTER);
    const pending = workbench.assembleCom();
    const load = workbench.assemble();
    await deferred.finish(0);
    expect(await pending).toEqual({ status: 'superseded' });
    await deferred.finish(1);
    expect(await load).toMatchObject({ status: 'loaded' });
    expect(snapshot().dirty).toBe(false);
  });

  it('Intel HEX を載せたら、結果を捨てる', async () => {
    const deferred = deferredAssembler();
    const { workbench, snapshot } = standard(deferred.assembler);
    workbench.setSource(BROKEN);
    const pending = workbench.assembleCom();
    workbench.loadHex('one.ihx', HEX_TEXT);
    await deferred.finish(0);
    expect(await pending).toEqual({ status: 'superseded' });
    expect(snapshot()).toMatchObject({ sourceView: 'hex', assembleErrors: [] });
  });

  it('待っている Assemble を、捨てさせない（先に始まった載せるほうは、載る）', async () => {
    const deferred = deferredAssembler();
    const { workbench, snapshot } = standard(deferred.assembler);
    const load = workbench.loadSource(COUNTER);
    const pending = workbench.assembleCom();
    await deferred.finish(0);
    expect(await load).toMatchObject({ status: 'loaded' });
    expect(workbench.board.memory.peek(0x0000)).toBe(0xAF);
    await deferred.finish(1);
    expect(await pending).toMatchObject({ status: 'assembled' });
    expect(snapshot().dirty).toBe(false);
  });
});

describe('assembleCom: CP/M モード', () => {
  it('呼べない', async () => {
    const { workbench } = cpm();
    await expect(workbench.assembleCom()).rejects.toThrow('Workbench.assembleCom is not available in CP/M mode');
  });
});

describe('cpmFiles: 作ったとき', () => {
  it('A: の初期ディスクに、ファイルを足して始める', async () => {
    const data = await comBytes(HELLO);
    const { workbench, names } = cpm([{ name: 'PROG.COM', data }]);
    expect(names(0)).toEqual(['COPY.COM', 'HELLO.COM', 'PROG.COM', 'README.TXT']);
    const stored = readFile(workbench.readDisk(0), 'PROG.COM');
    expect(stored?.length).toBe(128);
    expect(Array.from(stored?.subarray(0, data.length) ?? [])).toEqual(Array.from(data));
    expect(Array.from(stored?.subarray(data.length) ?? []).every((byte) => byte === DISK_PADDING_BYTE)).toBe(true);
    // 部品の初期ディスクは、変えていない。B: は空のまま。
    expect(listFiles(KIT.createInitialDisk()).map(({ name }) => name)).toEqual(['COPY.COM', 'HELLO.COM', 'README.TXT']);
    expect(Array.from(workbench.readDisk(1))).toEqual(Array.from(createBlankDisk()));
  });

  it('足したファイルは、ディスクのもとに書く。保存していない変更には数えない', () => {
    const { snapshot } = cpm([{ name: 'prog.com', data: Uint8Array.from([0xC9]) }]);
    const [a, b] = snapshot().disks;
    expect(a?.origin).toEqual({ kind: 'initial', added: ['PROG.COM'] });
    expect(a?.dirty).toBe(false);
    expect(b).toMatchObject({ origin: { kind: 'blank' }, dirty: false });
    expect(Object.isFrozen(a?.origin)).toBe(true);
  });

  it('一覧に同じ名前が 2 つあれば、中身は後のもの。もとに書く名前は 1 回だけ', () => {
    const { workbench, snapshot, names } = cpm([
      { name: 'prog.com', data: Uint8Array.from([0x00]) },
      { name: 'NOTE.TXT', data: Uint8Array.from([0x41]) },
      { name: 'PROG.COM', data: Uint8Array.from([0xC9]) },
    ]);
    expect(names(0).filter((name) => name === 'PROG.COM')).toHaveLength(1);
    expect(readFile(workbench.readDisk(0), 'PROG.COM')?.[0]).toBe(0xC9);
    expect(snapshot().disks[0]?.origin).toEqual({ kind: 'initial', added: ['PROG.COM', 'NOTE.TXT'] });
    expect(snapshot().disks[0]?.dirty).toBe(false);
    expect([...snapshot().breakpoints]).toEqual([0x0100]);
  });

  it('TPA の先頭（0x0100）にブレークポイントを置く。止まったまま、コールドブートの入口から始まる', () => {
    const { snapshot } = cpm([{ name: 'PROG.COM', data: Uint8Array.from([0xC9]) }]);
    expect([...snapshot().breakpoints]).toEqual([0x0100]);
    expect(snapshot()).toMatchObject({ running: false, mode: 'cpm', totalSteps: 0 });
    expect(snapshot().cpu.PC).toBe(0xD003);
  });

  it('同じ名前のファイルは、置き換える', () => {
    const { workbench, names, snapshot } = cpm([{ name: 'HELLO.COM', data: Uint8Array.from([0xC9, 0x76]) }]);
    expect(names(0)).toEqual(['COPY.COM', 'HELLO.COM', 'README.TXT']);
    const stored = readFile(workbench.readDisk(0), 'HELLO.COM');
    expect(stored?.length).toBe(128);
    expect([stored?.[0], stored?.[1]]).toEqual([0xC9, 0x76]);
    expect(snapshot().disks[0]).toMatchObject({ origin: { kind: 'initial', added: ['HELLO.COM'] }, dirty: false });
  });

  it('2 つ渡せば、2 つとも入る（渡した順に、もとに書く）', () => {
    const { names, snapshot } = cpm([
      { name: 'TWO.COM', data: Uint8Array.from([0xC9]) },
      { name: 'ONE.COM', data: Uint8Array.from([0xC9]) },
    ]);
    expect(names(0)).toEqual(['COPY.COM', 'HELLO.COM', 'ONE.COM', 'README.TXT', 'TWO.COM']);
    expect(snapshot().disks[0]?.origin).toEqual({ kind: 'initial', added: ['TWO.COM', 'ONE.COM'] });
  });

  it('プログラムでないファイルだけなら、ブレークポイントは置かない', () => {
    const { names, snapshot } = cpm([{ name: 'NOTE.TXT', data: Uint8Array.from([0x41]) }]);
    expect(names(0)).toContain('NOTE.TXT');
    expect(snapshot().disks[0]?.origin).toEqual({ kind: 'initial', added: ['NOTE.TXT'] });
    expect(snapshot().breakpoints.size).toBe(0);
  });

  it('名前に COM を含むだけのファイルでは、ブレークポイントを置かない', () => {
    expect(cpm([{ name: 'COM.TXT', data: Uint8Array.from([0x41]) }]).snapshot().breakpoints.size).toBe(0);
    expect(cpm([{ name: 'ACOM', data: Uint8Array.from([0x41]) }]).snapshot().breakpoints.size).toBe(0);
  });

  it('渡さない・空の並びなら、今までと同じ（素の初期ディスク。ブレークポイントも無い）', () => {
    for (const files of [undefined, []]) {
      const { names, snapshot } = cpm(files);
      expect(names(0)).toEqual(['COPY.COM', 'HELLO.COM', 'README.TXT']);
      expect(snapshot().disks[0]?.origin).toEqual({ kind: 'initial' });
      expect(snapshot().disks[0]?.origin).not.toHaveProperty('added');
      expect(snapshot().disks[0]?.dirty).toBe(false);
      expect(snapshot().breakpoints.size).toBe(0);
    }
  });

  it('入らないファイルは、例外（名前が使えない・大きすぎる）', () => {
    expect(() => cpm([{ name: 'TOO-LONG-NAME.COM', data: Uint8Array.from([0xC9]) }])).toThrow(
      'Workbench: cannot put TOO-LONG-NAME.COM on the initial disk (bad-name)',
    );
    expect(() => cpm([{ name: 'BIG.COM', data: new Uint8Array(DISK_FILE_CAPACITY) }])).toThrow(
      'Workbench: cannot put BIG.COM on the initial disk (disk-full)',
    );
  });

  it('標準モードで渡したら、例外（空の並びは、よい）', () => {
    const options = { clock: new FakeClock(), assembler: createAsm80Adapter() };
    expect(() => new Workbench({ ...options, cpmFiles: [{ name: 'PROG.COM', data: Uint8Array.from([0xC9]) }] })).toThrow(
      'Workbench: cpmFiles needs the CP/M kit (cpm)',
    );
    expect(new Workbench({ ...options, cpmFiles: [] }).getSnapshot().mode).toBe('standard');
  });
});

describe('cpmFiles: その後の操作', () => {
  it('打つと、プログラムの 1 命令目の前で止まる。続けると、最後まで動く', async () => {
    const data = await comBytes(HELLO);
    const { workbench, clock, snapshot, command, tail } = cpm([{ name: 'PROG.COM', data }]);
    workbench.run();
    clock.frames(SETTLE_FRAMES);
    expect(snapshot().running).toBe(true);
    expect(tail(1)).toEqual(['A>']);

    command('prog');
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop).toEqual({ cause: 'breakpoint', address: 0x0100, bytes: undefined });
    expect(snapshot().cpu.PC).toBe(0x0100);
    expect(Array.from(data, (_, index) => workbench.board.memory.peek(0x0100 + index))).toEqual(Array.from(data));
    expect(tail(2)).toEqual(['A>prog', '']);

    workbench.run();
    clock.frames(SETTLE_FRAMES);
    expect(tail(3)).toEqual(['SENT FROM THE EDITOR', '', 'A>']);
    expect(snapshot().running).toBe(true);
    expect(snapshot().disks[0]?.dirty).toBe(false);
  });

  it('ブレークポイントは、外せる（外すと、止まらずに動く）', async () => {
    const data = await comBytes(HELLO);
    const { workbench, clock, snapshot, command, tail } = cpm([{ name: 'PROG.COM', data }]);
    workbench.toggleBreakpoint(0x0100);
    expect(snapshot().breakpoints.size).toBe(0);
    workbench.run();
    clock.frames(SETTLE_FRAMES);
    command('prog');
    expect(tail(3)).toEqual(['SENT FROM THE EDITOR', '', 'A>']);
    expect(snapshot().running).toBe(true);
  });

  it('Reset しても、ファイルとブレークポイントは残る', () => {
    const { workbench, names, snapshot } = cpm([{ name: 'PROG.COM', data: Uint8Array.from([0xC9]) }]);
    workbench.step();
    workbench.reset();
    expect(names(0)).toContain('PROG.COM');
    expect([...snapshot().breakpoints]).toEqual([0x0100]);
    expect(snapshot().disks[0]).toMatchObject({ origin: { kind: 'initial', added: ['PROG.COM'] }, dirty: false });
  });

  it('「初期ディスクに戻す」は、素の初期ディスクにする（足したファイルも消える）', () => {
    const { workbench, names, snapshot } = cpm([{ name: 'PROG.COM', data: Uint8Array.from([0xC9]) }]);
    expect(workbench.resetDisk(0, 'initial')).toBe(true);
    expect(names(0)).toEqual(['COPY.COM', 'HELLO.COM', 'README.TXT']);
    expect(snapshot().disks[0]?.origin).toEqual({ kind: 'initial' });
    expect(snapshot().disks[0]?.dirty).toBe(false);
  });

  it('その後にディスクを変えたら、保存していない変更になる（もとは、そのまま）', () => {
    const { workbench, snapshot } = cpm([{ name: 'PROG.COM', data: Uint8Array.from([0xC9]) }]);
    const { origin } = snapshot().disks[0] ?? {};
    expect(workbench.addDiskFile(0, 'note.txt', Uint8Array.from([0x41]))).toMatchObject({ ok: true });
    expect(snapshot().disks[0]?.dirty).toBe(true);
    expect(snapshot().disks[0]?.origin).toBe(origin);
  });

  it('イメージを保存すると、もとは、保存したファイルになる（名前は z80-lens-a.img）', () => {
    const { workbench, snapshot } = cpm([{ name: 'PROG.COM', data: Uint8Array.from([0xC9]) }]);
    const saved = workbench.saveDiskImage(0);
    expect(saved?.name).toBe('z80-lens-a.img');
    expect(listFiles(saved?.bytes ?? createBlankDisk()).map(({ name }) => name)).toContain('PROG.COM');
    expect(snapshot().disks[0]?.origin).toEqual({ kind: 'image', name: 'z80-lens-a.img' });
  });
});
