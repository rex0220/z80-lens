import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { StepResult } from '../../../src/core';
import { createBlankDisk, listFiles, readFile } from '../../../src/disk';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { buildExplainBand } from '../../../src/ui/model/explain-text';
import { MEMORY_RANGES, memoryRangesOf } from '../../../src/ui/model/flow-view';
import { CPM_SPEED_ID, Workbench } from '../../../src/ui/model/workbench';
import { MESSAGES } from '../../../src/ui/i18n';
import { FakeClock } from '../../helpers/fake-clock';
import { INITIAL_DISK_NAMES } from '../../helpers/initial-disk';

// CP/M モードの Workbench（docs/architecture.md S3b-8 (a)）。本物のボード・本物の OS のイメージ・偽の時計で、
// 起動、Reset、標準モードだけの操作を断ること、解説と図がボードの形から出ることを確かめる。

const KIT = buildCpmKit(CPM_PARTS);

function created() {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
  return {
    clock,
    workbench,
    /** ターミナルの最後の `count` 行。 */
    tail: (count: number) => workbench.getSnapshot().terminal.lines.slice(-count),
    disk: (drive: number) => {
      const { disk } = workbench.board;
      if (disk === undefined) {
        throw new Error('The board has no disk');
      }
      return disk.readMedium(drive);
    },
  };
}

/** コマンドが終わるまで待つフレームの数（4 MHz で 1 秒ほど）。 */
const SETTLE_FRAMES = 60;

/** Run して、プロンプトが出るまで進める（1 フレーム目は、時刻を測り始めるだけ）。 */
function started() {
  const context = created();
  context.workbench.run();
  context.clock.frames(SETTLE_FRAMES);
  return context;
}

describe('作ったとき', () => {
  it('CP/M モードのボードに OS を置き、コールドブートの入口から始める（止まったまま）', () => {
    const { workbench } = created();
    const snapshot = workbench.getSnapshot();
    expect(workbench.board.mode).toBe('cpm');
    expect(snapshot.mode).toBe('cpm');
    expect(snapshot.cpu.PC).toBe(0xD003);
    expect(snapshot.running).toBe(false);
    expect(workbench.board.memory.peek(0xD000)).toBe(0xC3);
    expect(workbench.board.memory.peek(0xD003)).toBe(0xC3);
    // 全部 RAM。
    expect(workbench.board.memory.regions().map(({ kind }) => kind)).toEqual(['ram']);
  });

  it('速度は 4 MHz', () => {
    const { workbench } = created();
    expect(CPM_SPEED_ID).toBe('4mhz');
    expect(workbench.getSnapshot().speedId).toBe('4mhz');
  });

  it('A: に初期ディスク、B: に空のディスク', () => {
    const { disk } = created();
    expect(listFiles(disk(0)).map(({ name }) => name)).toEqual(INITIAL_DISK_NAMES);
    expect(Array.from(disk(0))).toEqual(Array.from(KIT.createInitialDisk()));
    expect(Array.from(disk(1))).toEqual(Array.from(createBlankDisk()));
  });

  it('載っているプログラム・エディタのソースは無く、未反映の変更も無い', () => {
    const snapshot = created().workbench.getSnapshot();
    expect(snapshot.program).toBeUndefined();
    expect(snapshot.source).toBe('');
    expect(snapshot.sourceView).toBe('editor');
    expect(snapshot.dirty).toBe(false);
    expect(snapshot.history.length).toBe(0);
    expect(snapshot.totalSteps).toBe(0);
  });

  it('2 つ作っても、ディスクは別々（片方に書いても、もう片方は変わらない）', () => {
    const first = started();
    const second = created();
    first.workbench.typeText('ERA README.TXT\r');
    first.clock.frames(SETTLE_FRAMES);
    expect(listFiles(first.disk(0)).map(({ name }) => name)).toEqual(INITIAL_DISK_NAMES.filter((name) => name !== 'README.TXT'));
    expect(listFiles(second.disk(0)).map(({ name }) => name)).toEqual(INITIAL_DISK_NAMES);
    expect(listFiles(KIT.createInitialDisk())).toHaveLength(INITIAL_DISK_NAMES.length);
  });

  it('標準モード（部品を渡さない）は、今までどおり', () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect(workbench.board.mode).toBe('standard');
    expect(workbench.getSnapshot().mode).toBe('standard');
    expect(workbench.getSnapshot().speedId).toBe('100');
    expect(workbench.board.disk).toBeUndefined();
    expect(workbench.getSnapshot().cpu.PC).toBe(0x0000);
  });
});

describe('動かす', () => {
  it('Run すると、挨拶（HELP への道しるべも）とプロンプトを出して、入力を待つ', () => {
    const { workbench, tail } = started();
    expect(tail(4)).toEqual([
      'Z80 Lens DOS (CP/M 2.2 compatible subset)  51K TPA',
      'Type HELP for a list of commands.',
      '',
      'A>',
    ]);
    expect(workbench.getSnapshot().running).toBe(true);
  });

  it('ターミナルで打ったコマンドに答える（DIR・プログラムの実行）', () => {
    const { clock, workbench, tail } = started();
    expect(workbench.typeText('DIR\r').sent).toBe(4);
    clock.frames(SETTLE_FRAMES);
    expect(tail(4)).toEqual([
      'A: HELLO    COM : COPY     COM : LED      COM : DIP      COM',
      'A: SEG7     COM : README   TXT : LED      ASM : DIP      ASM',
      'A: SEG7     ASM',
      'A>',
    ]);
    workbench.typeText('HELLO WORLD\r');
    clock.frames(SETTLE_FRAMES);
    expect(tail(4)).toEqual(['Hello from C on Z80 Lens DOS!', 'Arguments: WORLD', '', 'A>']);
  });

  it('OS がディスクに書いたものが、ボードのディスクに入る', () => {
    const { clock, workbench, disk } = started();
    workbench.typeText('COPY README.TXT B:R.TXT\r');
    clock.frames(SETTLE_FRAMES);
    expect(listFiles(disk(1)).map(({ name }) => name)).toEqual(['R.TXT']);
    expect(readFile(disk(1), 'R.TXT')).toEqual(readFile(disk(0), 'README.TXT'));
  });

  it('1 命令ずつ進めて、戻れる（履歴は、標準モードと同じ）', () => {
    const { workbench } = created();
    workbench.step();
    workbench.step();
    expect(workbench.getSnapshot().history.length).toBe(2);
    const pc = workbench.getSnapshot().cpu.PC;
    workbench.stepBack();
    expect(workbench.getSnapshot().history.position).toBe(1);
    workbench.goToLatest();
    expect(workbench.getSnapshot().cpu.PC).toBe(pc);
  });
});

describe('Reset', () => {
  it('実行を止め、OS を置き直してコールドブートの入口へ。メモリは消える', () => {
    const { clock, workbench } = started();
    workbench.typeText('HELLO\r');
    clock.frames(SETTLE_FRAMES);
    // TPA に HELLO.COM が残っていて、OS の変数とページ 0 も書かれている。
    expect(workbench.board.memory.peek(0x0100)).not.toBe(0x00);
    expect(workbench.board.memory.peek(0x0005)).toBe(0xC3);
    // OS のコードを壊しても、置き直される。
    workbench.pause();
    workbench.board.memory.load(0xD000, [0x00, 0x00, 0x00, 0x00]);

    workbench.reset();
    const snapshot = workbench.getSnapshot();
    expect(snapshot.running).toBe(false);
    expect(snapshot.cpu.PC).toBe(0xD003);
    expect(snapshot.history.length).toBe(0);
    expect(snapshot.totalSteps).toBe(0);
    expect(workbench.board.memory.peek(0x0100)).toBe(0x00);
    expect(workbench.board.memory.peek(0x0005)).toBe(0x00);
    expect(workbench.board.memory.peek(0xD000)).toBe(0xC3);
    expect(workbench.board.memory.peek(0xD003)).toBe(0xC3);
  });

  it('ディスクの中身・ターミナルの画面・速度の選択は残る。Run すると、また起動する', () => {
    const { clock, workbench, tail, disk } = started();
    workbench.typeText('COPY README.TXT B:R.TXT\r');
    clock.frames(SETTLE_FRAMES);
    workbench.setSpeed('max');
    const before = { a: disk(0), b: disk(1) };
    const lines = workbench.getSnapshot().terminal.lines.length;

    workbench.reset();
    expect(Array.from(disk(0))).toEqual(Array.from(before.a));
    expect(Array.from(disk(1))).toEqual(Array.from(before.b));
    expect(listFiles(disk(1)).map(({ name }) => name)).toEqual(['R.TXT']);
    expect(workbench.getSnapshot().terminal.lines.length).toBe(lines);
    expect(workbench.getSnapshot().speedId).toBe('max');

    // 最高速なので、1 フレームで足りる（偽の時計では、1 フレームに 200 万命令まで進む）。
    workbench.run();
    clock.frames(2);
    expect(tail(4)).toEqual([
      'Z80 Lens DOS (CP/M 2.2 compatible subset)  51K TPA',
      'Type HELP for a list of commands.',
      '',
      'A>',
    ]);
    workbench.typeText('DIR B:\r');
    clock.frames(1);
    expect(tail(2)).toEqual(['B: R        TXT', 'A>']);
  });

  it('過去の位置を見ていても、最新へ戻してから Reset する', () => {
    const { workbench } = created();
    workbench.step();
    workbench.step();
    workbench.stepBack();
    workbench.reset();
    expect(workbench.getSnapshot().history).toMatchObject({ length: 0, position: 0 });
    expect(workbench.getSnapshot().cpu.PC).toBe(0xD003);
  });
});

describe('標準モードだけの操作は、呼べない（画面が呼ばない。呼んだら作りの誤り）', () => {
  it('エディタのソース・アセンブル・サンプル・Intel HEX', async () => {
    const { workbench } = created();
    expect(() => workbench.setSource('NOP')).toThrow('Workbench.setSource is not available in CP/M mode');
    await expect(workbench.assemble()).rejects.toThrow('Workbench.loadSource is not available in CP/M mode');
    await expect(workbench.loadSource('NOP')).rejects.toThrow('Workbench.loadSource is not available in CP/M mode');
    await expect(workbench.loadPreset('NOP')).rejects.toThrow('Workbench.loadPreset is not available in CP/M mode');
    expect(() => workbench.loadHex('a.hex', ':00000001FF\n')).toThrow('Workbench.loadHex is not available in CP/M mode');
  });

  it('断った後も、ボードは変わらない', async () => {
    const { workbench } = created();
    await expect(workbench.loadSource('        ORG 0\n        HALT\n')).rejects.toThrow();
    expect(() => workbench.loadHex('a.hex', ':0100000076899\n:00000001FF\n')).toThrow();
    expect(workbench.getSnapshot().cpu.PC).toBe(0xD003);
    expect(workbench.board.memory.peek(0x0000)).toBe(0x00);
    expect(workbench.board.memory.peek(0xD000)).toBe(0xC3);
    expect(workbench.getSnapshot().source).toBe('');
  });
});

describe('解説と図は、ボードの形から出す', () => {
  const t = MESSAGES.ja.explain;

  it('コールドブートの最初の命令（JP）の解説に、番地の領域を RAM と書く（標準モードなら、0xD003 は RAM、行き先も）', () => {
    const { workbench } = created();
    workbench.step();
    const { lastStep, cpu, running, speedId, mode } = workbench.getSnapshot();
    const band = buildExplainBand({ lastStep, cpu, running, speedId, mode }, t);
    if (band.kind !== 'explained') {
      throw new Error('The step was not explained');
    }
    // 命令を取り出す流れのもとは、0xD003 からの 3 バイトで、どれも RAM。
    const fetched = band.explanation.flows.filter(({ role }) => role === 'fetch').map(({ from }) => from);
    expect(fetched[0]).toEqual({ kind: 'memory', address: 0xD003, area: 'ram' });
    expect(fetched).toEqual([0xD003, 0xD004, 0xD005].map((address) => ({ kind: 'memory', address, area: 'ram' })));
    // メモリの場所は、どれも RAM（ROM は無い）。
    const areas = band.explanation.flows.flatMap(({ from, to }) =>
      [from, to].flatMap((node) => (node.kind === 'memory' ? [node.area] : [])),
    );
    expect(areas).not.toContain('rom');
    // 標準モードでも、0xD003 は RAM。
    const standard = buildExplainBand({ lastStep, cpu, running, speedId }, t);
    if (standard.kind !== 'explained') {
      throw new Error('The step was not explained');
    }
    expect(standard.explanation.flows.find(({ role }) => role === 'fetch')?.from).toEqual({
      kind: 'memory',
      address: 0xD003,
      area: 'ram',
    });
  });

  /**
   * ボードを 1 命令ずつ進めて（写しは作らない）、`wanted` に合う命令に着いたら、解説の材料を返す。
   *
   * @throws `limit` 命令のうちに着かない場合。
   */
  function stepUntil(workbench: Workbench, wanted: (step: StepResult) => boolean, limit = 200_000) {
    for (let steps = 0; steps < limit; steps++) {
      const lastStep = workbench.board.step();
      if (wanted(lastStep)) {
        return { lastStep, cpu: workbench.board.cpu.getState(), running: false, speedId: CPM_SPEED_ID };
      }
    }
    throw new Error('The wanted step did not come');
  }

  it('0x0000 番地への書き込みは、CP/M モードでは RAM、標準モードでは ROM', () => {
    const { workbench } = created();
    // OS は、起動してすぐにページ 0 を書く。そこまで進める。
    const source = stepUntil(workbench, (step) => step.memoryWrites.some(({ address }) => address < 0x0100));
    const inCpm = buildExplainBand({ ...source, mode: workbench.getSnapshot().mode }, t);
    const inStandard = buildExplainBand(source, t);
    if (inCpm.kind !== 'explained' || inStandard.kind !== 'explained') {
      throw new Error('The step was not explained');
    }
    const areas = (band: typeof inCpm) =>
      band.explanation.flows.flatMap(({ to }) => (to.kind === 'memory' ? [to.area] : []));
    expect(areas(inCpm)).toContain('ram');
    expect(areas(inCpm)).not.toContain('rom');
    expect(areas(inStandard)).toContain('rom');
  });

  it('ディスクのポートへの書き込みは、CP/M モードではディスクの機器', () => {
    const { clock, workbench } = started();
    // ディスクを読むのは、コマンドを受けてから。DIR を打って、止めてから 1 命令ずつ進める。
    workbench.pause();
    workbench.typeText('DIR\r');
    const source = stepUntil(workbench, (step) =>
      step.ioEvents.some(({ port, direction }) => direction === 'out' && (port & 0xFF) === 0x30),
    );
    expect(clock.pendingCount).toBe(0);
    const inCpm = buildExplainBand({ ...source, mode: 'cpm' }, t);
    const inStandard = buildExplainBand(source, t);
    if (inCpm.kind !== 'explained' || inStandard.kind !== 'explained') {
      throw new Error('The step was not explained');
    }
    const devices = (band: typeof inCpm) => band.explanation.flows.flatMap(({ to }) => (to.kind === 'io' ? [to.device] : []));
    expect(devices(inCpm)).toEqual(['disk-drive']);
    expect(devices(inStandard)).toEqual(['none']);
  });

  it('図の番地の範囲: CP/M モードは RAM が 0x0000–0xFFFF で、ROM は無い', () => {
    expect(memoryRangesOf('cpm')).toEqual({ rom: '', ram: '0x0000–0xFFFF' });
    expect(memoryRangesOf('standard')).toEqual({ rom: '0x0000–0x3FFF', ram: '0x4000–0xFFFF' });
    expect(memoryRangesOf('standard')).toBe(MEMORY_RANGES);
  });
});
