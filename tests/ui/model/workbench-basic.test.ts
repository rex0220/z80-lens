import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { TINY_BASIC } from '../../../src/roms/basic';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 画面のモデル（Workbench）で BASIC を動かす（docs/architecture.md P4-8）。
// 本物のボード・本物のアセンブラ・偽の時計で、勧める速度（4 MHz）とターミナルの既定の設定
// （Enter は CR、ローカルエコーは OFF、LF で次の行・CR で行頭）のまま使えることを確かめる。

/** BASIC を 4 MHz で読み込み、Run して 2 フレーム進める（1 フレーム目は、時刻を測り始めるだけ）。 */
async function started() {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  workbench.setSpeed('4mhz');
  expect((await workbench.loadSource(TINY_BASIC.source)).status).toBe('loaded');
  workbench.run();
  clock.frames(2);
  return {
    clock,
    workbench,
    /** ターミナルの最後の `count` 行。 */
    tail: (count: number) => workbench.getSnapshot().terminal.lines.slice(-count),
  };
}

describe('BASIC を Workbench で動かす', () => {
  it('4 MHz で Run すると、実行の最初のフレームのうちにあいさつを出し、入力を待つ', async () => {
    const { workbench, tail } = await started();
    expect(workbench.getSnapshot().speedId).toBe('4mhz');
    expect(tail(4)).toEqual(['TINY BASIC', '', 'OK', '>']);
    expect(workbench.getSnapshot().running).toBe(true);
  });

  it('ターミナルで打った行を BASIC が送り返し、答える', async () => {
    const { clock, workbench, tail } = await started();
    expect(workbench.typeText('PRINT 2+3\r').sent).toBe(10);
    clock.frames(1);
    expect(tail(5)).toEqual(['>PRINT 2+3', '     5', '', 'OK', '>']);
  });

  it('Enter を CR LF にしても答える。BASIC は LF を送り返すので、プロンプトの後で 1 行下がる', async () => {
    const { clock, workbench, tail } = await started();
    workbench.setTerminalSettings({ enterKey: 'crlf' });
    workbench.typeText('PRINT 4\rPRINT 6\r');
    clock.frames(1);
    expect(tail(11)).toEqual(['>PRINT 4', '     4', '', 'OK', '>', ' PRINT 6', '     6', '', 'OK', '>', '']);
    expect(workbench.getSnapshot().terminal.cursorColumn).toBe(1);
  });

  it('Backspace（BS）で消した文字の代わりに \\ が出る', async () => {
    const { clock, workbench, tail } = await started();
    workbench.typeText('PRINTX\b 7\r');
    clock.frames(1);
    expect(tail(5)).toEqual(['>PRINTX\\ 7', '     7', '', 'OK', '>']);
  });

  it('Ctrl+C（Break）で、走り続けるプログラムを止める', async () => {
    const { clock, workbench, tail } = await started();
    workbench.typeText('10 GOTO 10\rRUN\r');
    clock.frames(3);
    expect(tail(2)).toEqual(['>RUN', '']);

    expect(workbench.sendBreak()).toBe(true);
    clock.frames(1);
    expect(tail(4)).toEqual(['>RUN', '', 'OK', '>']);
    expect(workbench.getSnapshot().devices.uart.breakDetected).toBe(false);
    expect(workbench.getSnapshot().devices.uart.rxCount).toBe(0);
  });

  it('入力を待つあいだに履歴は埋まる。Pause して戻って見られ、最新へ戻って Run すると続きから動く', async () => {
    const { clock, workbench, tail } = await started();
    clock.frames(2);
    workbench.pause();
    const { history } = workbench.getSnapshot();
    expect(history.length).toBe(history.capacity);

    workbench.stepBack();
    expect(workbench.getSnapshot().history.position).toBe(history.capacity - 1);
    // 過去を見ているあいだは、打っても送らない
    expect(workbench.typeText('PRINT 1\r').refused).toBe(true);

    workbench.goToLatest();
    workbench.run();
    expect(workbench.typeText('PRINT 1\r').sent).toBe(8);
    clock.frames(2);
    expect(tail(5)).toEqual(['>PRINT 1', '     1', '', 'OK', '>']);
  });
});
