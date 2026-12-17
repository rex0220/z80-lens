import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { explainStep } from '../../../src/explain';
import { buildDisassemblyView, buildSourceMarks } from '../../../src/ui/model/code-view';
import { shownSampleId } from '../../../src/ui/model/sample-choice';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { EOF_RECORD, dataRecord, startRecord } from '../../helpers/intel-hex';

// Workbench の Intel HEX の読み込み（docs/architecture.md S2c1-4）。本物のボード・アセンブラ・偽の時計で動かす。

/** 0x0100 から: `LD A,0x41` / `OUT (0x00),A` / `LD A,0x2A` / `LD (0x8000),A` / `HALT`。開始番地は 0x0100。 */
const HEX_BYTES = [0x3E, 0x41, 0xD3, 0x00, 0x3E, 0x2A, 0x32, 0x00, 0x80, 0x76];
const HEX_TEXT = [dataRecord(0x0100, HEX_BYTES), startRecord(0x05, 0, 0x0100), EOF_RECORD, ''].join('\n');

/** 開始番地のレコードの無い HEX（開始番地は、いちばん小さい番地の 0x0200）。 */
const OTHER_HEX = [dataRecord(0x0300, [0x00]), dataRecord(0x0200, [0x00, 0x76]), EOF_RECORD].join('\r\n');

const SOURCE = `
        ORG  0x0000
        LD   HL,0x8000
LOOP:   INC  (HL)
        IN   A,(0x11)
        OUT  (0x10),A
        JR   LOOP
`;

const BROKEN = `
        ORG  0x0000
        LD   A,
`;

interface Harness {
  readonly clock: FakeClock;
  readonly workbench: Workbench;
  snapshot(): WorkbenchSnapshot;
  notifications(): number;
}

function harness(): Harness {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  let count = 0;
  workbench.subscribe(() => {
    count++;
  });
  return { clock, workbench, snapshot: () => workbench.getSnapshot(), notifications: () => count };
}

async function withSource(): Promise<Harness> {
  const h = harness();
  expect((await h.workbench.loadSource(SOURCE)).status).toBe('loaded');
  return h;
}

function loadHex(h: Harness, text = HEX_TEXT, name = 'hello.ihx') {
  const outcome = h.workbench.loadHex(name, text);
  expect(outcome.status).toBe('loaded');
  return outcome;
}

describe('Workbench: Intel HEX を載せる', () => {
  it('読めたら載せる: 番地のバイト、PC は開始番地、ソースのパネルは HEX、エディタのソースは取っておく', async () => {
    const h = await withSource();
    const outcome = loadHex(h);

    const snapshot = h.snapshot();
    expect(outcome).toEqual({ status: 'loaded', program: snapshot.program });
    expect(snapshot.program).toMatchObject({ kind: 'hex', fileName: 'hello.ihx', text: HEX_TEXT });
    expect(snapshot.program?.kind === 'hex' ? snapshot.program.hex.entry : -1).toBe(0x0100);
    expect(Object.isFrozen(snapshot.program)).toBe(true);
    expect(HEX_BYTES.map((_, index) => h.workbench.board.memory.peek(0x0100 + index))).toEqual(HEX_BYTES);
    // 前のプログラムの番地は消えている（メモリを消してから置く）。
    expect(h.workbench.board.memory.peek(0x0000)).toBe(0x00);
    expect(snapshot.cpu.PC).toBe(0x0100);
    expect(snapshot).toMatchObject({ source: SOURCE, sourceView: 'hex', dirty: false });
  });

  it('前の実行の記録・ブレークポイント・ターミナル・アセンブルのエラー・履歴を消し、Watchpoint・速度・DIP は残す', async () => {
    const h = await withSource();
    h.workbench.setSpeed('max');
    h.workbench.toggleDipSwitch(3);
    h.workbench.toggleBreakpoint(0x0003);
    h.workbench.addWatchpoint({ kind: 'memory', access: 'write', start: 0x8000, end: 0x8000 });
    h.workbench.step();
    h.workbench.step();
    h.workbench.typeText('x');
    h.workbench.setTerminalSettings({ localEcho: true });
    h.workbench.typeText('y');
    expect(h.snapshot().terminal.lines.join('')).not.toBe('');
    expect((await h.workbench.loadSource(BROKEN)).status).toBe('failed');
    expect(h.snapshot().assembleErrors.length).toBeGreaterThan(0);
    const watchpoints = h.snapshot().watchpoints;

    loadHex(h);

    const snapshot = h.snapshot();
    expect(snapshot.breakpoints.size).toBe(0);
    expect(snapshot.watchpoints).toBe(watchpoints);
    expect(snapshot.assembleErrors).toEqual([]);
    expect(snapshot.terminal.lines.join('')).toBe('');
    expect(snapshot.history).toMatchObject({ length: 0, position: 0 });
    expect(snapshot).toMatchObject({ lastStep: undefined, effect: undefined, stop: undefined, totalSteps: 0 });
    expect(snapshot.speedId).toBe('max');
    expect(snapshot.devices.dip).toBe(0x08);
    // 読み込みに失敗したアセンブルのソースは、エディタに残る。
    expect(snapshot.source).toBe(BROKEN);
  });

  it('連続実行中に載せると、実行を止める', async () => {
    const h = await withSource();
    h.workbench.run();
    h.clock.frame();
    expect(h.snapshot().running).toBe(true);

    loadHex(h);

    expect(h.snapshot().running).toBe(false);
    h.clock.frame();
    expect(h.snapshot().cpu.PC).toBe(0x0100);
  });

  it('履歴の過去の位置で載せると、最新へ戻してから載せる（DIP スイッチは最新のもの）', async () => {
    const h = await withSource();
    for (let step = 0; step < 5; step++) {
      h.workbench.step();
    }
    h.workbench.toggleDipSwitch(6);
    for (let step = 0; step < 4; step++) {
      h.workbench.step();
    }
    h.workbench.seekHistory(3);
    expect(h.snapshot().devices.dip).toBe(0x00);

    loadHex(h);

    expect(h.snapshot().devices.dip).toBe(0x40);
    expect(h.snapshot().history).toMatchObject({ length: 0, position: 0 });
    expect(h.snapshot().cpu.PC).toBe(0x0100);
  });

  it('アセンブルを待つあいだに載せると、そのアセンブルの結果は捨てる', async () => {
    const h = harness();
    const pending = h.workbench.loadSource(SOURCE);
    loadHex(h);
    expect(await pending).toEqual({ status: 'superseded' });
    expect(h.snapshot().program?.kind).toBe('hex');
    expect(h.snapshot().cpu.PC).toBe(0x0100);
    // エディタのソースは、待っていたアセンブルのもの（先に入れ替えた）。
    expect(h.snapshot()).toMatchObject({ source: SOURCE, sourceView: 'hex', dirty: false });
  });

  it('読めなければ、何も変えず（知らせもせず）に誤りを返す。待っているアセンブルも捨てない', async () => {
    const h = harness();
    const pending = h.workbench.loadSource(SOURCE);
    const before = h.snapshot();
    const count = h.notifications();

    const outcome = h.workbench.loadHex('bad.ihx', `${HEX_TEXT}${dataRecord(0x0200, [0x00])}`);

    expect(outcome).toEqual({ status: 'failed', error: { kind: 'after-eof', line: 4 } });
    expect(h.snapshot()).toBe(before);
    expect(h.notifications()).toBe(count);
    expect((await pending).status).toBe('loaded');
    expect(h.snapshot().program?.kind).toBe('assembly');
  });

  it('読めないときは、載っている HEX も表示もそのまま', async () => {
    const h = harness();
    loadHex(h);
    const before = h.snapshot();
    expect(h.workbench.loadHex('empty.hex', EOF_RECORD)).toEqual({
      status: 'failed',
      error: { kind: 'empty', line: 1 },
    });
    expect(h.snapshot()).toBe(before);
  });

  it('開始番地のレコードが無ければ、いちばん小さい番地から始める。Reset も、そこへ戻る', () => {
    const h = harness();
    loadHex(h, OTHER_HEX, 'other.HEX');
    expect(h.snapshot().cpu.PC).toBe(0x0200);
    h.workbench.step();
    h.workbench.reset();
    expect(h.snapshot().cpu.PC).toBe(0x0200);
    expect(h.snapshot().program?.kind).toBe('hex');
  });

  it('Watchpoint は残り、プリセットの読み込みでは消える（今までどおり）', async () => {
    const h = await withSource();
    h.workbench.addWatchpoint({ kind: 'io', direction: 'out', port: 0x00 });
    loadHex(h);
    expect(h.snapshot().watchpoints).toHaveLength(1);
    expect((await h.workbench.loadPreset(SOURCE)).status).toBe('loaded');
    expect(h.snapshot().watchpoints).toHaveLength(0);
  });
});

describe('Workbench: ソースのパネルに出すもの（sourceView）', () => {
  it('エディタと HEX を行き来する。HEX は載ったまま。変わったときだけ知らせる', async () => {
    const h = await withSource();
    loadHex(h);
    const program = h.snapshot().program;

    let count = h.notifications();
    h.workbench.showHex();
    expect(h.notifications()).toBe(count);

    h.workbench.showEditor();
    expect(h.snapshot()).toMatchObject({ sourceView: 'editor', dirty: true, source: SOURCE });
    expect(h.snapshot().program).toBe(program);
    expect(h.notifications()).toBe(count + 1);

    count = h.notifications();
    h.workbench.showEditor();
    expect(h.notifications()).toBe(count);

    h.workbench.showHex();
    expect(h.snapshot()).toMatchObject({ sourceView: 'hex', dirty: false });
    expect(h.notifications()).toBe(count + 1);
  });

  it('HEX が載っていなければ、showHex は何もしない', async () => {
    const h = await withSource();
    const before = h.snapshot();
    h.workbench.showHex();
    expect(h.snapshot()).toBe(before);
    expect(before.sourceView).toBe('editor');
  });

  it('外からソースを入れると（同じ文でも）エディタを出す。HEX は載ったまま', async () => {
    const h = await withSource();
    loadHex(h);
    h.workbench.setSource(SOURCE);
    expect(h.snapshot()).toMatchObject({ sourceView: 'editor', dirty: true, source: SOURCE });
    expect(h.snapshot().program?.kind).toBe('hex');

    h.workbench.showHex();
    h.workbench.setSource('; new');
    expect(h.snapshot()).toMatchObject({ sourceView: 'editor', source: '; new' });
  });

  it('アセンブルで載せると、エディタを出し、HEX は外れる。アセンブルを待つあいだも、先にエディタを出す', async () => {
    const h = await withSource();
    loadHex(h);
    const pending = h.workbench.assemble();
    expect(h.snapshot()).toMatchObject({ sourceView: 'editor', dirty: true });
    expect(h.snapshot().program?.kind).toBe('hex');
    expect((await pending).status).toBe('loaded');
    expect(h.snapshot()).toMatchObject({ sourceView: 'editor', dirty: false });
    expect(h.snapshot().program?.kind).toBe('assembly');
  });

  it('アセンブルを待つあいだに HEX を出しても、載せたらエディタを出す', async () => {
    const h = await withSource();
    loadHex(h);
    const pending = h.workbench.assemble();
    h.workbench.showHex();
    expect(h.snapshot()).toMatchObject({ sourceView: 'hex', dirty: false });
    expect((await pending).status).toBe('loaded');
    expect(h.snapshot()).toMatchObject({ sourceView: 'editor', dirty: false });
    expect(h.snapshot().program?.kind).toBe('assembly');
  });

  it('アセンブルを待つあいだに HEX を出しても、エラーならエディタを出す（誤りはエディタのソースのもの。S2c1-12 の M-3）', async () => {
    const h = await withSource();
    loadHex(h);
    const program = h.snapshot().program;
    const pending = h.workbench.loadSource(BROKEN);
    h.workbench.showHex();
    expect(h.snapshot().sourceView).toBe('hex');
    expect((await pending).status).toBe('failed');
    expect(h.snapshot()).toMatchObject({ sourceView: 'editor', dirty: true, source: BROKEN });
    expect(h.snapshot().assembleErrors.length).toBeGreaterThan(0);
    expect(h.snapshot().program).toBe(program);
  });

  it('アセンブルがエラーなら、エディタを出したまま、HEX は載ったまま', async () => {
    const h = await withSource();
    loadHex(h);
    expect((await h.workbench.loadSource(BROKEN)).status).toBe('failed');
    expect(h.snapshot()).toMatchObject({ sourceView: 'editor', dirty: true, source: BROKEN });
    expect(h.snapshot().program?.kind).toBe('hex');
    expect(h.workbench.board.memory.peek(0x0100)).toBe(0x3E);
  });
});

describe('Workbench: HEX を載せているあいだの操作', () => {
  it('行のブレークポイントは置けない（エディタを出していても）。番地のブレークポイントは置けて、止まる', async () => {
    const h = await withSource();
    loadHex(h);
    expect(h.workbench.toggleBreakpointAtLine(3)).toBe(false);
    h.workbench.showEditor();
    expect(h.workbench.toggleBreakpointAtLine(3)).toBe(false);
    expect(h.snapshot().breakpoints.size).toBe(0);

    h.workbench.toggleBreakpoint(0x0104);
    h.workbench.setSpeed('max');
    h.workbench.run();
    h.clock.frame();
    expect(h.snapshot().stop).toMatchObject({ cause: 'breakpoint', address: 0x0104 });
  });

  it('走らせると UART に出し、HALT で止まる。直前の命令を説明できる', () => {
    const h = harness();
    loadHex(h);
    h.workbench.setSpeed('max');
    h.workbench.run();
    for (let frame = 0; frame < 5 && h.snapshot().running; frame++) {
      h.clock.frame();
    }
    const snapshot = h.snapshot();
    expect(snapshot.stop).toMatchObject({ cause: 'halted', address: 0x010A });
    expect(snapshot.terminal.lines.join('')).toBe('A');
    expect(h.workbench.board.memory.peek(0x8000)).toBe(0x2A);
    const step = snapshot.lastStep;
    expect(step).toBeDefined();
    if (step !== undefined) {
      expect(explainStep(step, snapshot.cpu).kind).toBe('instruction');
    }
  });

  it('ソースの印は出さず、逆アセンブルは HEX の範囲を出す（行番号の欄は空）', () => {
    const h = harness();
    loadHex(h, OTHER_HEX);
    const snapshot = h.snapshot();
    expect(buildSourceMarks(snapshot)).toEqual({
      currentLine: undefined,
      breakpointLines: [],
      breakableLines: [],
      errorLines: [],
    });
    const view = buildDisassemblyView((address) => h.workbench.board.memory.peek(address), snapshot);
    const rows = view.blocks.map((block) => block.rows.map(({ address, text, sourceLine }) => ({ address, text, sourceLine })));
    expect(rows).toEqual([
      [
        { address: 0x0200, text: 'NOP', sourceLine: undefined },
        { address: 0x0201, text: 'HALT', sourceLine: undefined },
      ],
      [{ address: 0x0300, text: 'NOP', sourceLine: undefined }],
    ]);
  });

  it('サンプルの選択は、HEX が載っているあいだは、どのサンプルも選んでいない', async () => {
    const h = await withSource();
    const samples = [{ id: 'mine', source: SOURCE }];
    expect(shownSampleId(samples, h.snapshot())).toBe('mine');
    loadHex(h);
    expect(shownSampleId(samples, h.snapshot())).toBeUndefined();
    h.workbench.showEditor();
    expect(shownSampleId(samples, h.snapshot())).toBeUndefined();
  });
});
