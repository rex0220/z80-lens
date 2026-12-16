import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { WatchTarget } from '../../../src/core';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';
import { describeRunState } from '../../../src/ui/model/messages';
import { loadSample } from '../../../src/ui/model/sample-choice';
import { MAX_WATCHPOINTS } from '../../../src/ui/model/watchpoints';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { SAMPLE_PROGRAMS } from '../../../src/roms/samples';
import { FakeClock } from '../../helpers/fake-clock';

// Workbench の Watchpoint（docs/architecture.md S2a-5 (b)）。本物のボード・アセンブラ・偽の時計で動かす。

/** メモリと I/O に 1 回ずつ触れて止まる。 */
const TOUCH = `
        ORG  0x0000
        LD   HL,0x8000
        LD   A,0x2A
        LD   (HL),A      ; 0x0005
        LD   B,(HL)      ; 0x0006
        OUT  (0x10),A    ; 0x0007
        LD   (0x0100),A  ; 0x0009 ROM なので書けない
        HALT             ; 0x000C
`;

/** 0x8000 を足し続ける。 */
const ENDLESS = `
        ORG  0x0000
        LD   HL,0x8000
LOOP:   INC  (HL)        ; 0x0003
        JR   LOOP
`;

/** 受信割り込みを HALT で待ち、届いた文字を読んで戻る。待つ HALT は 0x000A、戻り先は 0x000B。 */
const INTERRUPTED = `
        ORG  0x0000
        LD   SP,0xF000
        LD   A,0x04
        OUT  (0x01),A
        IM   1
        EI
WAIT:   HALT
        JR   WAIT
        ORG  0x0038
        IN   A,(0x00)
        EI
        RETI
`;

const BROKEN = `
        ORG  0x0000
        LD   A,
`;

function memory(access: 'read' | 'write' | 'readwrite', start: number, end = start): WatchTarget {
  return { kind: 'memory', access, start, end };
}

interface Harness {
  readonly clock: FakeClock;
  readonly workbench: Workbench;
  snapshot(): WorkbenchSnapshot;
  notifications(): number;
}

async function loaded(source: string): Promise<Harness> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  let count = 0;
  workbench.subscribe(() => {
    count++;
  });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  workbench.setSpeed('max');
  return { clock, workbench, snapshot: () => workbench.getSnapshot(), notifications: () => count };
}

/** 止まるまで（多くて 20 フレーム）走らせる。 */
function runUntilStopped({ clock, workbench }: Harness): void {
  workbench.run();
  for (let frame = 0; frame < 20 && workbench.getSnapshot().running; frame++) {
    clock.frame();
  }
  expect(workbench.getSnapshot().running).toBe(false);
}

function messages(snapshot: WorkbenchSnapshot): { ja: string; en: string } {
  return {
    ja: describeRunState(snapshot, ja.runState),
    en: describeRunState(snapshot, en.runState),
  };
}

describe('Workbench: Watchpoint の一覧', () => {
  it('足すと、有効にして一覧の最後に置く。番号は足すたびに増える', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    expect(snapshot().watchpoints).toEqual([]);
    expect(workbench.addWatchpoint(memory('write', 0x8000))).toBe('added');
    expect(workbench.addWatchpoint({ kind: 'io', direction: 'out', port: 0x10 })).toBe('added');
    expect(snapshot().watchpoints).toEqual([
      { id: 1, target: memory('write', 0x8000), enabled: true },
      { id: 2, target: { kind: 'io', direction: 'out', port: 0x10 }, enabled: true },
    ]);
    expect(Object.isFrozen(snapshot().watchpoints)).toBe(true);
    expect(Object.isFrozen(snapshot().watchpoints[0])).toBe(true);

    workbench.removeWatchpoint(1);
    expect(workbench.addWatchpoint(memory('read', 0x9000))).toBe('added');
    expect(snapshot().watchpoints.map(({ id }) => id)).toEqual([2, 3]); // 消した番号は使い直さない
  });

  it('同じ条件は足さない（無効のものと同じでも）。画面には知らせない', async () => {
    const { workbench, snapshot, notifications } = await loaded(TOUCH);
    workbench.addWatchpoint(memory('write', 0x8000));
    workbench.setWatchpointEnabled(1, false);
    const before = snapshot();
    const count = notifications();
    expect(workbench.addWatchpoint(memory('write', 0x8000, 0x8000))).toBe('duplicate');
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);
  });

  it('16 件（有効と無効の合計）あれば足さない', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    for (let index = 0; index < MAX_WATCHPOINTS; index++) {
      expect(workbench.addWatchpoint(memory('write', 0x8000 + index))).toBe('added');
    }
    workbench.setWatchpointEnabled(1, false);
    expect(workbench.addWatchpoint(memory('write', 0x9000))).toBe('full');
    expect(snapshot().watchpoints).toHaveLength(MAX_WATCHPOINTS);
    // 同じ条件なら、いっぱいでも 'duplicate'。
    expect(workbench.addWatchpoint(memory('write', 0x8000))).toBe('duplicate');
    workbench.removeWatchpoint(16);
    expect(workbench.addWatchpoint(memory('write', 0x9000))).toBe('added');
  });

  it('不正な条件は RangeError（一覧は変わらない）', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    const before = snapshot();
    expect(() => workbench.addWatchpoint(memory('write', 0x8001, 0x8000))).toThrow(RangeError);
    expect(() => workbench.addWatchpoint({ kind: 'io', direction: 'in', port: 0x100 })).toThrow(RangeError);
    expect(() => workbench.addWatchpoint({ kind: 'pc' } as unknown as WatchTarget)).toThrow(RangeError);
    expect(snapshot()).toBe(before);
  });

  it('渡した条件の写しを持つ（後で書き換えられても変わらない）', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    const target = { kind: 'memory', access: 'write', start: 0x8000, end: 0x8000 } as const;
    const mutable = { ...target } as { kind: 'memory'; access: 'write'; start: number; end: number };
    workbench.addWatchpoint(mutable);
    mutable.start = 0x0000;
    expect(snapshot().watchpoints[0]?.target).toEqual(target);
  });

  it('有効と無効の切り替え・消す。無い番号・同じ値なら何もしない', async () => {
    const { workbench, snapshot, notifications } = await loaded(TOUCH);
    workbench.addWatchpoint(memory('write', 0x8000));
    workbench.setWatchpointEnabled(1, false);
    expect(snapshot().watchpoints[0]?.enabled).toBe(false);
    const before = snapshot();
    const count = notifications();
    workbench.setWatchpointEnabled(1, false);
    workbench.setWatchpointEnabled(99, true);
    workbench.removeWatchpoint(99);
    expect(snapshot()).toBe(before);
    expect(notifications()).toBe(count);
    workbench.setWatchpointEnabled(1, true);
    expect(snapshot().watchpoints[0]?.enabled).toBe(true);
    workbench.removeWatchpoint(1);
    expect(snapshot().watchpoints).toEqual([]);
  });

  it('一覧が変わらなければ、スナップショットの一覧は同じ配列', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    workbench.addWatchpoint(memory('write', 0x8000));
    const list = snapshot().watchpoints;
    workbench.setSource(`${TOUCH}\n`);
    workbench.step();
    expect(snapshot().watchpoints).toBe(list);
  });
});

describe('Workbench: Watchpoint で止まる', () => {
  it('書き込み: 当たった命令の後で止まり、何がどこに書いたかを出す', async () => {
    const harness = await loaded(TOUCH);
    harness.workbench.addWatchpoint(memory('write', 0x8000));
    runUntilStopped(harness);
    const snapshot = harness.snapshot();
    expect(snapshot.cpu.PC).toBe(0x0006);
    expect(snapshot.stop).toEqual({
      cause: 'watchpoint',
      address: 0x0006,
      bytes: undefined,
      watch: {
        id: 1,
        target: memory('write', 0x8000),
        hit: { index: 0, access: 'write', address: 0x8000, value: 0x2A, writeStatus: 'written' },
        pc: 0x0005,
        bytes: [0x77],
        interrupt: undefined,
      },
    });
    expect(messages(snapshot)).toEqual({
      ja: 'ウォッチポイントで停止: 0x8000 に 0x2A を書き込み（0x0005 の LD (HL),A）',
      en: 'Stopped at a watchpoint: wrote 0x2A to 0x8000 (LD (HL),A at 0x0005)',
    });
    expect(snapshot.lastStep?.pc).toBe(0x0005);
  });

  it('読み出し・出力・ROM への書き込み', async () => {
    const cases: { target: WatchTarget; ja: string; en: string }[] = [
      {
        target: memory('read', 0x8000),
        ja: 'ウォッチポイントで停止: 0x8000 から 0x2A を読み出し（0x0006 の LD B,(HL)）',
        en: 'Stopped at a watchpoint: read 0x2A from 0x8000 (LD B,(HL) at 0x0006)',
      },
      {
        target: { kind: 'io', direction: 'out', port: 0x10 },
        ja: 'ウォッチポイントで停止: ポート 0x10 へ 0x2A を出力（0x0007 の OUT (0x10),A）',
        en: 'Stopped at a watchpoint: output 0x2A to port 0x10 (OUT (0x10),A at 0x0007)',
      },
      {
        target: memory('write', 0x0100),
        ja: 'ウォッチポイントで停止: 0x0100 に 0x2A を書き込み（ROM なので書けなかった。0x0009 の LD (0x0100),A）',
        en: 'Stopped at a watchpoint: wrote 0x2A to 0x0100 (not written: ROM; LD (0x0100),A at 0x0009)',
      },
    ];
    for (const { target, ja: japanese, en: english } of cases) {
      const harness = await loaded(TOUCH);
      harness.workbench.addWatchpoint(target);
      runUntilStopped(harness);
      expect(messages(harness.snapshot())).toEqual({ ja: japanese, en: english });
    }
  });

  it('無効にした Watchpoint では止まらない。有効に戻すと止まる', async () => {
    const harness = await loaded(TOUCH);
    harness.workbench.addWatchpoint(memory('write', 0x8000));
    harness.workbench.setWatchpointEnabled(1, false);
    runUntilStopped(harness);
    expect(harness.snapshot().stop?.cause).toBe('halted');

    harness.workbench.reset();
    harness.workbench.setWatchpointEnabled(1, true);
    runUntilStopped(harness);
    expect(harness.snapshot().stop?.cause).toBe('watchpoint');
  });

  it('当たったものの番号は、有効なものだけで数えた並びではなく、一覧の id', async () => {
    const harness = await loaded(TOUCH);
    harness.workbench.addWatchpoint(memory('read', 0xC000)); // 1（当たらない）
    harness.workbench.addWatchpoint(memory('write', 0x9000)); // 2（無効にする）
    harness.workbench.addWatchpoint({ kind: 'io', direction: 'out', port: 0x10 }); // 3
    harness.workbench.setWatchpointEnabled(2, false);
    runUntilStopped(harness);
    expect(harness.snapshot().stop?.watch?.id).toBe(3);
    expect(harness.snapshot().stop?.watch?.hit.index).toBe(1);
  });

  it('実行中に足した Watchpoint は、次のフレームから効く', async () => {
    const harness = await loaded(ENDLESS);
    const { workbench, clock, snapshot } = harness;
    workbench.run();
    clock.frame();
    clock.frame();
    expect(snapshot().running).toBe(true);
    expect(workbench.addWatchpoint(memory('write', 0x8000))).toBe('added');
    expect(snapshot().running).toBe(true);
    clock.frame();
    expect(snapshot().running).toBe(false);
    expect(snapshot().stop?.watch?.hit.access).toBe('write');
    expect(snapshot().stop?.watch?.pc).toBe(0x0003);
    expect(messages(snapshot()).ja).toMatch(/^ウォッチポイントで停止: 0x8000 に 0x[0-9A-F]{2} を書き込み（0x0003 の INC \(HL\)）$/);

    // 実行中に消せば、次のフレームから止まらない。
    workbench.run();
    workbench.removeWatchpoint(1);
    clock.frame();
    clock.frame();
    expect(snapshot().running).toBe(true);
    workbench.pause();
  });

  it('割り込み: HALT で待っていて INT が来たら、受け付けの直後に止まる', async () => {
    const harness = await loaded(INTERRUPTED);
    harness.workbench.addWatchpoint({ kind: 'interrupt', interrupt: 'INT' });
    harness.workbench.run();
    harness.clock.frame();
    expect(harness.snapshot().running).toBe(true); // 割り込み待ち
    harness.workbench.typeText('A');
    harness.clock.frame();
    const snapshot = harness.snapshot();
    expect(snapshot.running).toBe(false);
    expect(snapshot.cpu.PC).toBe(0x0038);
    expect(snapshot.stop?.watch).toMatchObject({ pc: 0x000B, bytes: [], interrupt: 'INT' });
    expect(messages(snapshot)).toEqual({
      ja: 'ウォッチポイントで停止: INT を受け付け（戻り先 0x000B）',
      en: 'Stopped at a watchpoint: accepted INT (return address 0x000B)',
    });
  });

  it('割り込みの受け付けが積んだ戻り先の書き込みは、受け付けで書いたと出す', async () => {
    const harness = await loaded(INTERRUPTED);
    harness.workbench.addWatchpoint(memory('write', 0xEFFE, 0xEFFF));
    harness.workbench.run();
    harness.clock.frame();
    harness.workbench.typeText('A');
    harness.clock.frame();
    expect(messages(harness.snapshot())).toEqual({
      ja: 'ウォッチポイントで停止: 0xEFFF に 0x00 を書き込み（INT の受け付け）',
      en: 'Stopped at a watchpoint: wrote 0x00 to 0xEFFF (while accepting INT)',
    });
  });

  it('Step では止まらない（Step は 1 命令だけ進む）', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    workbench.addWatchpoint(memory('write', 0x8000));
    workbench.step();
    workbench.step();
    workbench.step(); // LD (HL),A
    expect(snapshot().cpu.PC).toBe(0x0006);
    expect(snapshot().stop).toBeUndefined();
  });

  it('止まった知らせは、位置を動かす・Step・Run で消える', async () => {
    const harness = await loaded(TOUCH);
    harness.workbench.addWatchpoint(memory('write', 0x8000));
    runUntilStopped(harness);
    expect(harness.snapshot().stop?.watch?.id).toBe(1);
    harness.workbench.stepBack();
    expect(harness.snapshot().stop).toBeUndefined();

    harness.workbench.goToLatest();
    harness.workbench.step();
    expect(harness.snapshot().stop).toBeUndefined();
  });

  it('過去の位置から Run しても、同じところで止まり、同じ文を出す', async () => {
    const harness = await loaded(TOUCH);
    runUntilStopped(harness);
    expect(harness.snapshot().stop?.cause).toBe('halted');

    harness.workbench.seekHistory(0);
    harness.workbench.addWatchpoint(memory('write', 0x0100));
    runUntilStopped(harness);
    const snapshot = harness.snapshot();
    expect(snapshot.history.position).toBe(6);
    expect(harness.workbench.board.history.isAtLatest).toBe(false);
    expect(messages(snapshot).ja).toBe(
      'ウォッチポイントで停止: 0x0100 に 0x2A を書き込み（ROM なので書けなかった。0x0009 の LD (0x0100),A）',
    );
  });
});

describe('Workbench: Watchpoint を残す・消す', () => {
  it('Assemble・Reset・ソースの読み込みでは残す', async () => {
    const harness = await loaded(TOUCH);
    const { workbench, snapshot } = harness;
    workbench.addWatchpoint(memory('write', 0x8000));
    const list = snapshot().watchpoints;

    workbench.reset();
    expect(snapshot().watchpoints).toBe(list);
    expect((await workbench.assemble()).status).toBe('loaded');
    expect(snapshot().watchpoints).toBe(list);
    expect((await workbench.loadSource(ENDLESS)).status).toBe('loaded');
    expect(snapshot().watchpoints).toBe(list);

    // 残した Watchpoint は、載せ直した後も効く。
    workbench.run();
    harness.clock.frame();
    expect(snapshot().stop?.cause).toBe('watchpoint');
  });

  it('プリセットを開くと、すべて消す（番号は続きから）', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    workbench.addWatchpoint(memory('write', 0x8000));
    workbench.addWatchpoint({ kind: 'interrupt', interrupt: 'both' });
    expect((await workbench.loadPreset(ENDLESS)).status).toBe('loaded');
    expect(snapshot().watchpoints).toEqual([]);
    expect(snapshot().source).toBe(ENDLESS);
    expect(workbench.addWatchpoint(memory('read', 0x8000))).toBe('added');
    expect(snapshot().watchpoints[0]?.id).toBe(3);
  });

  it('サンプルを選ぶ（loadSample）と消える', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    workbench.addWatchpoint(memory('write', 0x8000));
    const sample = SAMPLE_PROGRAMS[0];
    if (sample === undefined) {
      throw new Error('no sample');
    }
    expect((await loadSample(workbench, sample)).status).toBe('loaded');
    expect(snapshot().watchpoints).toEqual([]);
  });

  it('プリセットを載せられなければ、消さない', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    workbench.addWatchpoint(memory('write', 0x8000));
    const list = snapshot().watchpoints;
    expect((await workbench.loadPreset(BROKEN)).status).toBe('failed');
    expect(snapshot().watchpoints).toBe(list);
  });

  it('プリセットの読み込みが、次の読み込みに追い越されたら消さない', async () => {
    const { workbench, snapshot } = await loaded(TOUCH);
    workbench.addWatchpoint(memory('write', 0x8000));
    const preset = workbench.loadPreset(ENDLESS);
    const source = workbench.loadSource(TOUCH);
    expect((await preset).status).toBe('superseded');
    expect((await source).status).toBe('loaded');
    expect(snapshot().watchpoints).toHaveLength(1);
  });
});
