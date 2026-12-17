import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { SAMPLE_PROGRAMS } from '../../../src/roms/samples';
import { ja } from '../../../src/ui/i18n/ja';
import { describeRunState } from '../../../src/ui/model/messages';
import { DEFAULT_TERMINAL_SETTINGS } from '../../../src/ui/model/terminal';
import type { TerminalSettings } from '../../../src/ui/model/terminal';
import { Workbench } from '../../../src/ui/model/workbench';
import type { WorkbenchSnapshot } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Workbench のうち、デバイス（LED・DIP スイッチ・7 セグ・UART）とターミナルに関わる部分。
// 本物のボード・本物のアセンブラ・偽の時計で動かす（docs/architecture.md P2-8.2、P2-8.5）。

/** 届いた文字をそのまま送り返す。CR の後には LF も送る。 */
const ECHO = `
        ORG  0x0000
WAIT:   IN   A,(0x01)
        AND  0x01
        JR   Z,WAIT
        IN   A,(0x00)
        OUT  (0x00),A
        JR   WAIT
`;

/** "Hi" と CR + LF を送って止まる。 */
const HELLO = `
        ORG  0x0000
        LD   A,0x48
        OUT  (0x00),A
        LD   A,0x69
        OUT  (0x00),A
        LD   A,13
        OUT  (0x00),A
        LD   A,10
        OUT  (0x00),A
        HALT
`;

/** DIP スイッチの値を、LED と 7 セグの左端の桁に出し続ける。 */
const MIRROR = `
        ORG  0x0000
LOOP:   IN   A,(0x11)
        OUT  (0x10),A
        OUT  (0x12),A
        JR   LOOP
`;

/** 何もしないで回り続ける。 */
const IDLE = `
        ORG  0x0000
LOOP:   JR   LOOP
`;

interface Harness {
  readonly clock: FakeClock;
  readonly workbench: Workbench;
  notifications(): number;
  snapshot(): WorkbenchSnapshot;
  /** ターミナルの画面の行。 */
  lines(): readonly string[];
}

async function loaded(source: string): Promise<Harness> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  let count = 0;
  workbench.subscribe(() => {
    count++;
  });
  return {
    clock,
    workbench,
    notifications: () => count,
    snapshot: () => workbench.getSnapshot(),
    lines: () => workbench.getSnapshot().terminal.lines,
  };
}

/** 速度を上げて、`frames` フレームぶん実行する。 */
function runFrames({ workbench, clock }: Harness, frames = 5): void {
  workbench.setSpeed('10k');
  workbench.run();
  clock.frames(frames, 20);
}

function sample(id: string): string {
  const found = SAMPLE_PROGRAMS.find((candidate) => candidate.id === id);
  if (found === undefined) {
    throw new Error(`No sample: ${id}`);
  }
  return found.source;
}

describe('最初の状態', () => {
  it('デバイスは初期値、ターミナルは空、設定は既定', () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const snapshot = workbench.getSnapshot();
    expect(snapshot.devices).toEqual({
      leds: 0x00,
      dip: 0x00,
      sevenSegment: [0x00, 0x00, 0x00, 0x00],
      uart: {
        rxCount: 0,
        rxCapacity: 4096,
        rxDroppedCount: 0,
        breakDetected: false,
        rxInterruptEnabled: false,
        txCount: 0,
        txDroppedCount: 0,
      },
      keys: 0x00,
    });
    expect(snapshot.terminal).toEqual({ lines: [''], firstLineNumber: 0, cursorColumn: 0 });
    expect(snapshot.terminalSettings).toBe(DEFAULT_TERMINAL_SETTINGS);
  });
});

describe('デバイスの状態', () => {
  it('Step のたびに、LED と 7 セグの値がスナップショットに出る', async () => {
    const harness = await loaded(MIRROR);
    const { workbench } = harness;
    workbench.toggleDipSwitch(0);
    workbench.toggleDipSwitch(7);
    expect(harness.snapshot().devices).toMatchObject({ dip: 0x81, leds: 0x00 });
    workbench.step(); // IN
    workbench.step(); // OUT (0x10)
    expect(harness.snapshot().devices).toMatchObject({ leds: 0x81, sevenSegment: [0x00, 0x00, 0x00, 0x00] });
    workbench.step(); // OUT (0x12)
    expect(harness.snapshot().devices.sevenSegment).toEqual([0x81, 0x00, 0x00, 0x00]);
  });

  it('連続実行中も、フレームごとに出る', async () => {
    const harness = await loaded(MIRROR);
    harness.workbench.toggleDipSwitch(2);
    runFrames(harness);
    expect(harness.snapshot().devices).toMatchObject({
      dip: 0x04,
      leds: 0x04,
      sevenSegment: [0x04, 0x00, 0x00, 0x00],
    });
  });

  it('変わっていないデバイスの写しは、前のスナップショットと同じオブジェクト', async () => {
    const harness = await loaded(MIRROR);
    const before = harness.snapshot();
    harness.workbench.step(); // IN（デバイスは変わらない）
    const after = harness.snapshot();
    expect(after).not.toBe(before);
    expect(after.devices).toBe(before.devices);
    expect(after.terminal).toBe(before.terminal);
    expect(after.terminalSettings).toBe(before.terminalSettings);

    harness.workbench.toggleDipSwitch(1);
    const toggled = harness.snapshot();
    expect(toggled.devices).not.toBe(after.devices);
    expect(toggled.devices.sevenSegment).toBe(after.devices.sevenSegment);
    expect(toggled.devices.uart).toBe(after.devices.uart);
  });

  it('Reset で LED と 7 セグと UART は初期化され、DIP スイッチは残る', async () => {
    const harness = await loaded(MIRROR);
    const { workbench } = harness;
    workbench.toggleDipSwitch(4);
    workbench.typeText('abc');
    workbench.sendBreak();
    runFrames(harness);
    expect(harness.snapshot().devices).toMatchObject({ leds: 0x10, sevenSegment: [0x10, 0x00, 0x00, 0x00] });
    expect(harness.snapshot().devices.uart).toMatchObject({ rxCount: 4, breakDetected: true });

    workbench.reset();
    expect(harness.snapshot().devices).toEqual({
      leds: 0x00,
      dip: 0x10,
      sevenSegment: [0x00, 0x00, 0x00, 0x00],
      uart: expect.objectContaining({ rxCount: 0, breakDetected: false, rxDroppedCount: 0 }) as unknown,
      keys: 0x00,
    });
  });

  it('プログラムを載せ直しても、DIP スイッチは残る', async () => {
    const harness = await loaded(MIRROR);
    harness.workbench.toggleDipSwitch(6);
    runFrames(harness);
    expect((await harness.workbench.loadSource(IDLE)).status).toBe('loaded');
    expect(harness.snapshot().devices).toMatchObject({ dip: 0x40, leds: 0x00, sevenSegment: [0, 0, 0, 0] });
  });
});

describe('toggleDipSwitch', () => {
  it('押すたびに、そのビットが入れ替わる', async () => {
    const harness = await loaded(IDLE);
    harness.workbench.toggleDipSwitch(3);
    expect(harness.snapshot().devices.dip).toBe(0x08);
    harness.workbench.toggleDipSwitch(0);
    expect(harness.snapshot().devices.dip).toBe(0x09);
    harness.workbench.toggleDipSwitch(3);
    expect(harness.snapshot().devices.dip).toBe(0x01);
  });

  it('1 回の操作で、1 回だけ知らせる', async () => {
    const harness = await loaded(IDLE);
    harness.workbench.toggleDipSwitch(5);
    expect(harness.notifications()).toBe(1);
  });

  it('連続実行中でも切り替えられ、実行は続く', async () => {
    const harness = await loaded(MIRROR);
    runFrames(harness, 2);
    harness.workbench.toggleDipSwitch(1);
    expect(harness.snapshot().running).toBe(true);
    expect(harness.snapshot().devices.dip).toBe(0x02);
    harness.clock.frames(2, 20);
    expect(harness.snapshot().devices.leds).toBe(0x02);
    expect(harness.snapshot().running).toBe(true);
  });

  it.each([-1, 8, 1.5, Number.NaN])('番号 %d は例外にし、何も変えず、知らせない', async (bit) => {
    const harness = await loaded(IDLE);
    const before = harness.snapshot();
    expect(() => harness.workbench.toggleDipSwitch(bit)).toThrow(RangeError);
    expect(harness.snapshot()).toBe(before);
    expect(harness.notifications()).toBe(0);
  });
});

describe('UART の出力とターミナル', () => {
  it('Step で送った文字が、その Step の直後に画面に出る', async () => {
    const harness = await loaded(HELLO);
    const { workbench } = harness;
    workbench.step(); // LD A,'H'
    expect(harness.lines()).toEqual(['']);
    workbench.step(); // OUT
    expect(harness.snapshot().terminal).toEqual({ lines: ['H'], firstLineNumber: 0, cursorColumn: 1 });
    workbench.step();
    workbench.step();
    expect(harness.lines()).toEqual(['Hi']);
  });

  it('引き取った出力は、UART の送信バッファに残らない', async () => {
    const harness = await loaded(HELLO);
    harness.workbench.step();
    harness.workbench.step();
    expect(harness.snapshot().devices.uart.txCount).toBe(0);
    expect(harness.workbench.board.uart.takeOutput()).toEqual([]);
  });

  it('連続実行で送った文字も、フレームごとに画面に出る', async () => {
    const harness = await loaded(HELLO);
    runFrames(harness);
    expect(harness.snapshot().stop?.cause).toBe('halted');
    expect(harness.snapshot().terminal).toEqual({ lines: ['Hi', ''], firstLineNumber: 0, cursorColumn: 0 });
  });

  it('Reset しても、画面は残る（続きに書かれる）', async () => {
    const harness = await loaded(HELLO);
    runFrames(harness);
    harness.workbench.reset();
    expect(harness.lines()).toEqual(['Hi', '']);
    runFrames(harness);
    expect(harness.lines()).toEqual(['Hi', 'Hi', '']);
  });

  it('プログラムを載せ直すと、画面は消える', async () => {
    const harness = await loaded(HELLO);
    runFrames(harness);
    expect((await harness.workbench.loadSource(IDLE)).status).toBe('loaded');
    expect(harness.snapshot().terminal).toEqual({ lines: [''], firstLineNumber: 2, cursorColumn: 0 });
  });

  it('アセンブルに失敗したときは、画面を消さない', async () => {
    const harness = await loaded(HELLO);
    runFrames(harness);
    expect((await harness.workbench.loadSource('        LD   A,\n')).status).toBe('failed');
    expect(harness.lines()).toEqual(['Hi', '']);
  });

  it('受信の改行の設定が、画面への書き方に使われる', async () => {
    const harness = await loaded(HELLO);
    harness.workbench.setTerminalSettings({ newline: 'cr' });
    runFrames(harness);
    expect(harness.lines()).toEqual(['Hi', '']);

    // CR だけを送るプログラム（"H"、"i"、CR、CR）: 設定によって見え方が変わる。
    const crOnlySource = HELLO.replace('LD   A,10', 'LD   A,13');
    const crAsNewline = await loaded(crOnlySource);
    crAsNewline.workbench.setTerminalSettings({ newline: 'cr' });
    runFrames(crAsNewline);
    expect(crAsNewline.snapshot().terminal).toEqual({ lines: ['Hi', '', ''], firstLineNumber: 0, cursorColumn: 0 });
    const crAsReturn = await loaded(crOnlySource);
    runFrames(crAsReturn);
    expect(crAsReturn.snapshot().terminal).toEqual({ lines: ['Hi'], firstLineNumber: 0, cursorColumn: 0 });

    const lfOnly = await loaded(HELLO.replace('LD   A,13', 'LD   A,10'));
    runFrames(lfOnly);
    // LF を 2 回: 桁はそのままで 2 行進む。
    expect(lfOnly.snapshot().terminal).toEqual({ lines: ['Hi', '', ''], firstLineNumber: 0, cursorColumn: 2 });
  });

  it('clearTerminal で画面だけが消える（UART の受信バッファは残る）', async () => {
    const harness = await loaded(HELLO);
    runFrames(harness);
    harness.workbench.typeText('abc');
    const before = harness.notifications();
    harness.workbench.clearTerminal();
    expect(harness.snapshot().terminal).toEqual({ lines: [''], firstLineNumber: 2, cursorColumn: 0 });
    expect(harness.snapshot().devices.uart.rxCount).toBe(3);
    expect(harness.notifications()).toBe(before + 1);
  });
});

describe('typeText', () => {
  it('打った文字が UART の受信バッファに入り、プログラムが読める', async () => {
    const harness = await loaded(ECHO);
    expect(harness.workbench.typeText('Hi')).toEqual({ sent: 2, dropped: 0, skipped: 0, refused: false });
    expect(harness.snapshot().devices.uart.rxCount).toBe(2);
    expect(harness.lines()).toEqual(['']);
    runFrames(harness);
    expect(harness.snapshot().devices.uart.rxCount).toBe(0);
    expect(harness.lines()).toEqual(['Hi']);
  });

  it('1 回の入力で、1 回だけ知らせる', async () => {
    const harness = await loaded(ECHO);
    harness.workbench.typeText('abc');
    expect(harness.notifications()).toBe(1);
  });

  it.each([
    ['cr', [0x61, 0x0D, 0x62]],
    ['lf', [0x61, 0x0A, 0x62]],
    ['crlf', [0x61, 0x0D, 0x0A, 0x62]],
  ] as const)('Enter の設定 %s で、改行を送る', async (enterKey, expected) => {
    const harness = await loaded(IDLE);
    harness.workbench.setTerminalSettings({ enterKey });
    expect(harness.workbench.typeText('a\nb').sent).toBe(expected.length);
    const received = expected.map(() => harness.workbench.board.io.read(0x00));
    expect(received).toEqual(expected);
  });

  it('ASCII でない文字は送らず、数を返す', async () => {
    const harness = await loaded(IDLE);
    expect(harness.workbench.typeText('aあいb')).toEqual({ sent: 2, dropped: 0, skipped: 2, refused: false });
    expect(harness.snapshot().devices.uart.rxCount).toBe(2);
  });

  it('送るものが無ければ、何も変えず、知らせない', async () => {
    const harness = await loaded(IDLE);
    const before = harness.snapshot();
    expect(harness.workbench.typeText('')).toEqual({ sent: 0, dropped: 0, skipped: 0, refused: false });
    expect(harness.workbench.typeText('あ')).toEqual({ sent: 0, dropped: 0, skipped: 1, refused: false });
    expect(harness.snapshot()).toBe(before);
    expect(harness.notifications()).toBe(0);
  });

  it('受信バッファに入りきらない分は捨てられ、数が UART の状態に出る', async () => {
    const harness = await loaded(IDLE);
    expect(harness.workbench.typeText('x'.repeat(4000))).toEqual({ sent: 4000, dropped: 0, skipped: 0, refused: false });
    expect(harness.workbench.typeText('y'.repeat(200))).toEqual({ sent: 96, dropped: 104, skipped: 0, refused: false });
    expect(harness.snapshot().devices.uart).toMatchObject({ rxCount: 4096, rxDroppedCount: 104 });
    expect(harness.workbench.typeText('z')).toEqual({ sent: 0, dropped: 1, skipped: 0, refused: false });
    expect(harness.snapshot().devices.uart.rxDroppedCount).toBe(105);
  });

  it('連続実行中でも入力でき、実行は続く', async () => {
    const harness = await loaded(ECHO);
    runFrames(harness, 2);
    harness.workbench.typeText('ok');
    expect(harness.snapshot().running).toBe(true);
    harness.clock.frames(3, 20);
    expect(harness.lines()).toEqual(['ok']);
  });

  describe('ローカルエコー', () => {
    it('OFF（既定）なら、打っただけでは画面に出ない', async () => {
      const harness = await loaded(IDLE);
      harness.workbench.typeText('abc\n');
      expect(harness.lines()).toEqual(['']);
    });

    it('ON なら、打った文字がすぐ画面に出る。改行は次の行の先頭へ進む', async () => {
      const harness = await loaded(IDLE);
      harness.workbench.setTerminalSettings({ localEcho: true });
      harness.workbench.typeText('ab\ncd');
      expect(harness.snapshot().terminal).toEqual({ lines: ['ab', 'cd'], firstLineNumber: 0, cursorColumn: 2 });
    });

    it.each(['lf', 'cr'] as const)('受信の改行の設定が %s でも、改行は 1 行ぶん', async (newline) => {
      const harness = await loaded(IDLE);
      harness.workbench.setTerminalSettings({ localEcho: true, newline, enterKey: 'crlf' });
      harness.workbench.typeText('ab\ncd');
      expect(harness.lines()).toEqual(['ab', 'cd']);
    });

    it('エコーするのは送った文字だけ（ASCII でない文字は出ない）', async () => {
      const harness = await loaded(IDLE);
      harness.workbench.setTerminalSettings({ localEcho: true });
      harness.workbench.typeText('aあb');
      expect(harness.lines()).toEqual(['ab']);
    });

    it('プログラムも送り返すと、二重に見える', async () => {
      const harness = await loaded(ECHO);
      harness.workbench.setTerminalSettings({ localEcho: true });
      harness.workbench.typeText('ab');
      runFrames(harness);
      expect(harness.lines()).toEqual(['abab']);
    });

    describe('受信バッファに入りきらなかった文字', () => {
      /** 受信バッファの空きを `free` バイトにして、ローカルエコーを ON にする。 */
      async function nearlyFull(free: number, settings: Partial<TerminalSettings> = {}): Promise<Harness> {
        const harness = await loaded(IDLE);
        const { rxCapacity } = harness.snapshot().devices.uart;
        expect(harness.workbench.typeText('X'.repeat(rxCapacity - free)).sent).toBe(rxCapacity - free);
        harness.workbench.setTerminalSettings({ localEcho: true, ...settings });
        return harness;
      }

      it.each([
        { free: 0, input: 'A', sent: 0, dropped: 1, lines: [''] },
        { free: 1, input: 'AB', sent: 1, dropped: 1, lines: ['A'] },
        { free: 3, input: 'ABCDE', sent: 3, dropped: 2, lines: ['ABC'] },
        // 改行は、UART へは CR の 1 バイト、画面では 1 回の改行。
        { free: 2, input: 'A\r\nB', sent: 2, dropped: 1, lines: ['A', ''] },
        { free: 1, input: 'A\nB', sent: 1, dropped: 2, lines: ['A'] },
        // ASCII でない文字は送らないので、空きを使わない。
        { free: 2, input: 'あAいBC', sent: 2, dropped: 1, lines: ['AB'] },
      ])(
        '空きが $free バイトのときに $input を打つと、入った文字だけが画面に出る',
        async ({ free, input, sent, dropped, lines }) => {
          const harness = await nearlyFull(free);
          const result = harness.workbench.typeText(input);
          expect(result).toMatchObject({ sent, dropped });
          expect(harness.lines()).toEqual(lines);
          expect(harness.snapshot().devices.uart.rxDroppedCount).toBe(dropped);
        },
      );

      it('CR+LF を送る設定で CR だけが入ったら、改行して、次の文字は出さない', async () => {
        const harness = await nearlyFull(2, { enterKey: 'crlf' });
        expect(harness.workbench.typeText('A\nB')).toEqual({ sent: 2, dropped: 2, skipped: 0, refused: false });
        expect(harness.snapshot().terminal).toMatchObject({ lines: ['A', ''], cursorColumn: 0 });
      });

      it('1 文字も入らなくても、1 回だけ知らせる（捨てた数が変わるため）', async () => {
        const harness = await nearlyFull(0);
        const before = harness.notifications();
        harness.workbench.typeText('AB');
        expect(harness.notifications()).toBe(before + 1);
        expect(harness.lines()).toEqual(['']);
      });

      it('Break の ^C は、受信バッファがいっぱいでも出す（Break フラグは立つため）', async () => {
        const harness = await nearlyFull(0);
        harness.workbench.sendBreak();
        expect(harness.snapshot().devices.uart.breakDetected).toBe(true);
        expect(harness.lines()).toEqual(['^C']);
      });
    });
  });
});

describe('sendBreak', () => {
  it('Break フラグを立て、0x03 を受信バッファに入れる', async () => {
    const harness = await loaded(IDLE);
    harness.workbench.sendBreak();
    expect(harness.snapshot().devices.uart).toMatchObject({ breakDetected: true, rxCount: 1 });
    expect(harness.workbench.board.io.read(0x00)).toBe(0x03);
    expect(harness.notifications()).toBe(1);
  });

  it('ローカルエコーが OFF なら、画面には何も出ない', async () => {
    const harness = await loaded(IDLE);
    const before = harness.snapshot().terminal;
    harness.workbench.sendBreak();
    expect(harness.snapshot().terminal).toBe(before);
  });

  it('ローカルエコーが ON なら、^C を出す', async () => {
    const harness = await loaded(IDLE);
    harness.workbench.setTerminalSettings({ localEcho: true });
    harness.workbench.typeText('ab');
    harness.workbench.sendBreak();
    expect(harness.lines()).toEqual(['ab^C']);
  });

  it('サンプル「UART エコー」が、Ctrl+C で終わる', async () => {
    const harness = await loaded(sample('uart-echo'));
    runFrames(harness, 20);
    expect(harness.lines()).toEqual(['Type something. Ctrl+C to quit.', '']);
    harness.workbench.typeText('Hi\n');
    harness.clock.frames(20, 20);
    expect(harness.lines()).toEqual(['Type something. Ctrl+C to quit.', 'Hi', '']);
    harness.workbench.sendBreak();
    harness.clock.frames(20, 20);
    expect(harness.snapshot().stop?.cause).toBe('halted');
    expect(harness.lines()).toEqual(['Type something. Ctrl+C to quit.', 'Hi', '', 'Bye!', '']);
    expect(harness.snapshot().devices.uart).toMatchObject({ breakDetected: false, rxCount: 0 });
  });
});

describe('setTerminalSettings', () => {
  it('渡した項目だけが変わる', async () => {
    const harness = await loaded(IDLE);
    harness.workbench.setTerminalSettings({ enterKey: 'crlf' });
    expect(harness.snapshot().terminalSettings).toEqual({ enterKey: 'crlf', newline: 'lf', localEcho: false });
    harness.workbench.setTerminalSettings({ localEcho: true });
    expect(harness.snapshot().terminalSettings).toEqual({ enterKey: 'crlf', newline: 'lf', localEcho: true });
    harness.workbench.setTerminalSettings({ newline: 'cr', enterKey: 'lf' });
    expect(harness.snapshot().terminalSettings).toEqual({ enterKey: 'lf', newline: 'cr', localEcho: true });
    expect(harness.notifications()).toBe(3);
  });

  it('設定は凍結してあり、既定の設定は書き換わらない', async () => {
    const harness = await loaded(IDLE);
    harness.workbench.setTerminalSettings({ localEcho: true });
    expect(Object.isFrozen(harness.snapshot().terminalSettings)).toBe(true);
    expect(DEFAULT_TERMINAL_SETTINGS.localEcho).toBe(false);
  });

  it('同じ値なら、何も変えず、知らせない', async () => {
    const harness = await loaded(IDLE);
    const before = harness.snapshot();
    harness.workbench.setTerminalSettings({});
    harness.workbench.setTerminalSettings({ enterKey: 'cr', newline: 'lf', localEcho: false });
    expect(harness.snapshot()).toBe(before);
    expect(harness.notifications()).toBe(0);
  });

  it.each([
    [{ enterKey: 'tab' }, 'Unknown Enter key mode: tab'],
    [{ newline: 'crlf' }, 'Unknown newline mode: crlf'],
    [{ enterKey: undefined }, 'Unknown Enter key mode: undefined'],
    [{ newline: undefined }, 'Unknown newline mode: undefined'],
  ])('選べない値 %j は例外にし、何も変えない', async (patch, message) => {
    const harness = await loaded(IDLE);
    const before = harness.snapshot();
    expect(() => harness.workbench.setTerminalSettings(patch as Partial<TerminalSettings>)).toThrow(RangeError);
    expect(() => harness.workbench.setTerminalSettings(patch as Partial<TerminalSettings>)).toThrow(message);
    expect(harness.snapshot()).toBe(before);
  });

  it('余分な項目は持ち込まない', async () => {
    const harness = await loaded(IDLE);
    harness.workbench.setTerminalSettings({ localEcho: true, extra: 1 } as Partial<TerminalSettings>);
    expect(Object.keys(harness.snapshot().terminalSettings).sort()).toEqual(['enterKey', 'localEcho', 'newline']);
  });

  it('Reset しても、プログラムを載せ直しても、設定は残る', async () => {
    const harness = await loaded(IDLE);
    harness.workbench.setTerminalSettings({ enterKey: 'lf', newline: 'cr', localEcho: true });
    const settings = harness.snapshot().terminalSettings;
    harness.workbench.reset();
    expect(harness.snapshot().terminalSettings).toBe(settings);
    await harness.workbench.loadSource(HELLO);
    expect(harness.snapshot().terminalSettings).toBe(settings);
  });
});

describe('サンプルとデバイス', () => {
  it('「UART へ文字列を出力」が、ターミナルに文字列を出す', async () => {
    const harness = await loaded(sample('uart-hello'));
    runFrames(harness, 20);
    expect(harness.snapshot().stop?.cause).toBe('halted');
    expect(harness.lines()).toEqual(['Hello, Z80 Lens!', '']);
  });

  it('「DIP スイッチ → LED」が、切り替えたスイッチを LED に映す', async () => {
    const harness = await loaded(sample('dip-to-led'));
    runFrames(harness, 3);
    expect(harness.snapshot().devices.leds).toBe(0x00);
    harness.workbench.toggleDipSwitch(0);
    harness.workbench.toggleDipSwitch(5);
    harness.clock.frames(3, 20);
    expect(harness.snapshot().devices.leds).toBe(0x21);
  });

  it('「7 セグメントのカウンタ」が、右端の桁に数字の形を出す', async () => {
    const harness = await loaded(sample('seven-segment-counter'));
    runFrames(harness, 3);
    const digits = harness.snapshot().devices.sevenSegment;
    expect(digits.slice(0, 3)).toEqual([0x00, 0x00, 0x00]);
    expect([0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71]).toContain(
      digits[3],
    );
  });
});

describe('割り込みで動くプログラム（Phase 4 ステップ 5・6）', () => {
  /** 受信割り込みで、届いた文字を送り返す。主ループは HALT で待つだけ。 */
  const INTERRUPT_ECHO = `
        ORG  0x0000
        LD   SP,0xF000
        LD   A,0x04
        OUT  (0x01),A
        IM   1
        EI
WAIT:   HALT
        JR   WAIT

        ORG  0x0038
        PUSH AF
        IN   A,(0x00)
        OUT  (0x00),A
        POP  AF
        EI
        RETI
`;

  it('HALT で割り込みを待っているあいだも、連続実行は続く。文字を打つと、起きて送り返す', async () => {
    const harness = await loaded(INTERRUPT_ECHO);
    const { workbench, clock } = harness;
    runFrames(harness);
    expect(harness.snapshot()).toMatchObject({ running: true, stop: undefined, totalSteps: 6 });
    expect(harness.snapshot().cpu).toMatchObject({ halted: true, IFF1: true });

    // 待っているあいだは、命令数も T ステートも進まない
    clock.frames(10, 20);
    expect(harness.snapshot()).toMatchObject({ running: true, totalSteps: 6 });

    expect(workbench.typeText('Hi')).toMatchObject({ sent: 2, refused: false });
    clock.frames(3, 20);

    expect(harness.lines()).toEqual(['Hi']);
    expect(harness.snapshot()).toMatchObject({ running: true, stop: undefined });
    expect(harness.snapshot().cpu).toMatchObject({ halted: true, IFF1: true, SP: 0xF000 });
    // 1 文字ごとに、受け付け + 処理の 6 命令（7）。2 文字目は、RETI の直後に（主ループへ戻る前に）
    // 受け付ける。最後に、主ループの JR と HALT（2）
    expect(harness.snapshot().totalSteps).toBe(6 + 7 + 7 + 2);
  });

  it('割り込みを受け付けたステップも、履歴の 1 件として戻れる', async () => {
    const harness = await loaded(INTERRUPT_ECHO);
    const { workbench, clock } = harness;
    runFrames(harness);
    workbench.typeText('A');
    clock.frames(3, 20);
    workbench.pause();
    expect(harness.snapshot().history.length).toBe(6 + 9);

    // 受け付けの直後（位置 7）へ
    workbench.seekHistory(7);
    const accepted = harness.snapshot();
    expect(accepted.lastStep).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: 0x000B, bytes: [] });
    expect(accepted.cpu).toMatchObject({ PC: 0x0038, SP: 0xEFFE, IFF1: false, halted: false });

    workbench.stepBack();
    expect(harness.snapshot().cpu).toMatchObject({ PC: 0x000B, SP: 0xF000, IFF1: true, halted: true });
  });

  /** 主ループの HALT と、その次の JR のアドレス（受け付けで積む戻り先）。 */
  const WAIT_HALT = 0x000A;
  const AFTER_HALT = 0x000B;

  /** 1 命令ずつ進めて、主ループの HALT で割り込みを待つところまで来る（6 命令）。 */
  async function waiting(): Promise<Harness> {
    const harness = await loaded(INTERRUPT_ECHO);
    for (let index = 0; index < 6; index++) {
      harness.workbench.step();
    }
    expect(harness.snapshot().cpu).toMatchObject({ PC: AFTER_HALT, halted: true, IFF1: true });
    expect(harness.snapshot().stop).toBeUndefined();
    return harness;
  }

  it('割り込みを待つ停止で Step すると、停止中の 1 サイクル（4 T）だけ進む。止まった扱いにしない', async () => {
    const harness = await waiting();
    const before = harness.snapshot();
    expect(describeRunState(before, ja.runState)).toBe('割り込み待ち（HALT。Run で待ち続け、届いたら処理へ進みます）');

    harness.workbench.step();
    const after = harness.snapshot();
    expect(after.lastStep).toMatchObject({ status: 'halted', pc: AFTER_HALT, tStates: 4 });
    expect(after.totalSteps).toBe(before.totalSteps + 1);
    expect(after.totalTStates).toBe(before.totalTStates + 4);
    expect(after.cpu).toMatchObject({ PC: AFTER_HALT, halted: true, IFF1: true, R: (before.cpu.R + 1) & 0x7F });
    expect(after.stop).toBeUndefined();
    expect(after.history.length).toBe(7);
    expect(after.effect).not.toBe(before.effect);
    expect(describeRunState(after, ja.runState)).toBe('割り込み待ち（HALT。Run で待ち続け、届いたら処理へ進みます）');
  });

  it('割り込みが来ていれば、Step はその受け付けを 1 ステップとして行う', async () => {
    const harness = await waiting();
    expect(harness.snapshot().interruptRequested).toBe(false);
    harness.workbench.typeText('A');
    expect(harness.snapshot().interruptRequested).toBe(true);

    harness.workbench.step();
    const accepted = harness.snapshot();
    expect(accepted.lastStep).toMatchObject({ status: 'interrupt', interrupt: 'INT', pc: AFTER_HALT, tStates: 13 });
    expect(accepted.cpu).toMatchObject({ PC: 0x0038, SP: 0xEFFE, IFF1: false, IFF2: false, halted: false });
    expect(accepted.stop).toBeUndefined();
    expect(describeRunState(accepted, ja.runState)).toBe('割り込みを受け付けた（INT、IM 1）');
    // 受け付けではまだ文字を読んでいないので、要求は続いている（IFF1 が 0 なので、受け付けない）
    expect(accepted.interruptRequested).toBe(true);

    // PUSH AF と IN A,(0x00) で文字を読むと、要求は消える
    harness.workbench.step();
    harness.workbench.step();
    expect(harness.snapshot().interruptRequested).toBe(false);
    expect(describeRunState(harness.snapshot(), ja.runState)).toBe('停止中');
  });

  it('割り込みでも起きない停止（IFF1 = 0）では、Step も Run も今までどおり断る', async () => {
    const harness = await loaded(HELLO);
    for (let index = 0; index < 9; index++) {
      harness.workbench.step();
    }
    const halted = harness.snapshot();
    expect(halted.cpu).toMatchObject({ halted: true, IFF1: false });
    expect(halted.stop).toMatchObject({ cause: 'halted' });

    harness.workbench.step();
    expect(harness.snapshot()).toMatchObject({ totalSteps: halted.totalSteps, totalTStates: halted.totalTStates });
    expect(harness.snapshot().stop).toMatchObject({ cause: 'halted' });
    harness.workbench.run();
    expect(harness.snapshot()).toMatchObject({ running: false, totalSteps: halted.totalSteps });
    expect(harness.snapshot().stop).toMatchObject({ cause: 'halted' });
  });

  it('IFF1 = 0 の停止でも、NMI が控えられていれば Step で受け付ける（ボードに発生元は無いが、CPU の決まりどおり）', async () => {
    const harness = await loaded(HELLO);
    for (let index = 0; index < 9; index++) {
      harness.workbench.step();
    }
    expect(harness.snapshot().stop).toMatchObject({ cause: 'halted' });
    harness.workbench.board.cpu.requestNmi();

    harness.workbench.step();
    const accepted = harness.snapshot();
    expect(accepted.lastStep).toMatchObject({ status: 'interrupt', interrupt: 'NMI', tStates: 11 });
    expect(accepted.cpu).toMatchObject({ PC: 0x0066, halted: false, nmiPending: false });
    expect(accepted.stop).toBeUndefined();
    expect(describeRunState(accepted, ja.runState)).toBe('割り込みを受け付けた（NMI）');
  });

  it('割り込みを待つ停止からも Run できる。Pause してから Run し直しても、届いた文字で起きる', async () => {
    const harness = await waiting();
    const { workbench, clock } = harness;
    workbench.setSpeed('10k');
    workbench.run();
    expect(harness.snapshot()).toMatchObject({ running: true, stop: undefined });
    expect(describeRunState(harness.snapshot(), ja.runState)).toBe('実行中・割り込み待ち（HALT）');
    clock.frames(5, 20);
    expect(harness.snapshot().totalSteps).toBe(6);

    workbench.pause();
    expect(harness.snapshot().stop).toMatchObject({ cause: 'paused', address: AFTER_HALT });
    expect(describeRunState(harness.snapshot(), ja.runState)).toBe(
      'Pause で停止（PC = 0x000B。HALT で割り込み待ち）',
    );

    workbench.run();
    expect(harness.snapshot()).toMatchObject({ running: true, stop: undefined });
    workbench.typeText('Z');
    clock.frames(3, 20);
    expect(harness.lines()).toEqual(['Z']);
    expect(harness.snapshot()).toMatchObject({ running: true, stop: undefined, totalSteps: 6 + 7 + 2 });
  });

  it('履歴で動いた先が、割り込みを待つ停止なら止まった扱いにしない。起きない停止なら止まった扱い', async () => {
    const harness = await waiting();
    const { workbench } = harness;
    workbench.step();
    workbench.stepBack();
    expect(harness.snapshot().cpu).toMatchObject({ halted: true, IFF1: true });
    expect(harness.snapshot().stop).toBeUndefined();
    workbench.seekHistory(5);
    expect(harness.snapshot().cpu).toMatchObject({ PC: WAIT_HALT, halted: false });
    expect(harness.snapshot().stop).toBeUndefined();

    const hello = await loaded(HELLO);
    for (let index = 0; index < 9; index++) {
      hello.workbench.step();
    }
    hello.workbench.stepBack();
    expect(hello.snapshot().stop).toBeUndefined();
    hello.workbench.goToLatest();
    expect(hello.snapshot().stop).toMatchObject({ cause: 'halted' });
  });

  it('割り込みの要求（INT）は、履歴の過去の位置ではその位置のものを表す', async () => {
    const harness = await waiting();
    const { workbench } = harness;
    workbench.typeText('A');
    // 受け付け、PUSH AF、IN A,(0x00)
    workbench.step();
    workbench.step();
    workbench.step();
    expect(harness.snapshot().interruptRequested).toBe(false);

    // 受け付けの直後（文字は、まだ読んでいない）
    workbench.seekHistory(7);
    expect(harness.snapshot().interruptRequested).toBe(true);
    // 受信割り込みを許す前（OUT (0x01),A の前）
    workbench.seekHistory(2);
    expect(harness.snapshot().interruptRequested).toBe(false);
    workbench.goToLatest();
    expect(harness.snapshot().interruptRequested).toBe(false);
  });

  it('ブレークポイントは、割り込みを受け付ける前には止まらない。処理から戻ったところで 1 回止まる', async () => {
    const harness = await waiting();
    const { workbench, clock } = harness;
    workbench.toggleBreakpoint(AFTER_HALT);
    workbench.setSpeed('10k');
    workbench.run();
    clock.frames(3, 20);
    expect(harness.snapshot()).toMatchObject({ running: true, totalSteps: 6 });

    workbench.typeText('Q');
    clock.frames(3, 20);
    expect(harness.lines()).toEqual(['Q']);
    // 受け付け + 処理の 6 命令。RETI で戻った JR の前で止まる
    expect(harness.snapshot()).toMatchObject({ running: false, totalSteps: 6 + 7 });
    expect(harness.snapshot().stop).toMatchObject({ cause: 'breakpoint', address: AFTER_HALT });
    expect(harness.snapshot().lastStep).toMatchObject({ status: 'executed', bytes: [0xED, 0x4D] });

    // 続きから: 同じ行では止まらず、JR と HALT を実行して待つ
    workbench.run();
    clock.frames(3, 20);
    expect(harness.snapshot()).toMatchObject({ running: true, stop: undefined, totalSteps: 6 + 7 + 2 });
  });
});
