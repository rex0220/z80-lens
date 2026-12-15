import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// デバイスのパネル（UART ターミナル、LED、DIP スイッチ、7 セグメント LED）の煙テスト。
// 操作が Workbench につながり、ボードの状態が表示に出ることを確かめる。
// 細かいロジックは tests/ui/model/ で、見た目と実際のキー入力は実際のブラウザで確かめる。
//
// テスト環境（happy-dom）は配置を計算しないので、ターミナルの枠の高さは 0 として測られる。
// そのときターミナルは「16 行が見えている」とみなし、前に 8 行の余分を付けて、最後の 24 行までを描く。

/** DIP スイッチの値を、LED に出し続ける。 */
const MIRROR = `
        ORG  0x0000
LOOP:   IN   A,(0x11)
        OUT  (0x10),A
        JR   LOOP
`;

/** 7 セグの左端に「1.」、右端に「0」を出して止まる。 */
const SEGMENTS = `
        ORG  0x0000
        LD   A,0x86
        OUT  (0x12),A
        LD   A,0x3F
        OUT  (0x15),A
        HALT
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

/** 何もしないで回り続ける。 */
const IDLE = `
        ORG  0x0000
LOOP:   JR   LOOP
`;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // テストで決めた枠の高さを、元（テスト環境ではいつも 0）に戻す。
  if (originalClientHeight !== undefined) {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight);
    originalClientHeight = undefined;
  }
});

let originalClientHeight: PropertyDescriptor | undefined;

/** ターミナルの枠の高さ（`clientHeight`）が、この値に測れることにする。返す関数で、後から変えられる。 */
function fakeClientHeight(initial: number): (height: number) => void {
  let current = initial;
  originalClientHeight ??= Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  if (originalClientHeight === undefined) {
    throw new Error('clientHeight is not defined on HTMLElement.prototype');
  }
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => current,
  });
  return (height) => {
    current = height;
  };
}

interface Screen {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderApp(source: string = IDLE): Promise<Screen> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang="ja" />);
  return { workbench, clock };
}

function step(times = 1): void {
  for (let count = 0; count < times; count++) {
    fireEvent.click(screen.getByRole('button', { name: 'Step' }));
  }
}

function panel(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

/** 読み上げ専用の文字（sr-only）を除いた、目に見える文字。 */
function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('.sr-only')) {
    hidden.remove();
  }
  return copy.textContent ?? '';
}

// --- LED ---

/** LED の点灯状態を、画面の並びの順に `1` / `0` でつないだもの。 */
function ledStates(): string {
  return Array.from(panel('LED').querySelectorAll('[data-led]'), (led) =>
    led.getAttribute('data-on') === 'true' ? '1' : '0',
  ).join('');
}

// --- DIP スイッチ ---

function dipSwitches(): HTMLElement[] {
  return within(panel('DIP スイッチ')).getAllByRole('switch');
}

function dipSwitch(bit: number): HTMLElement {
  return within(panel('DIP スイッチ')).getByRole('switch', { name: `スイッチ ${bit}` });
}

function dipStates(): string {
  return dipSwitches()
    .map((button) => (button.getAttribute('aria-checked') === 'true' ? '1' : '0'))
    .join('');
}

// --- 7 セグメント LED ---

function digit(index: number): Element {
  const found = panel('7 セグメント LED').querySelector(`[data-digit="${index}"]`);
  if (found === null) {
    throw new Error(`No digit: ${index}`);
  }
  return found;
}

/** `index` 桁目で点灯しているセグメントの名前。 */
function litSegmentsOf(index: number): string[] {
  return Array.from(digit(index).querySelectorAll('[data-segment][data-on="true"]'), (segment) =>
    segment.getAttribute('data-segment') ?? '',
  );
}

// --- UART ターミナル ---

function terminal(): HTMLElement {
  return panel('UART ターミナル');
}

function terminalScreen(): HTMLElement {
  return within(terminal()).getByRole('log', { name: 'UART の出力' });
}

function terminalInput(): HTMLTextAreaElement {
  return within(terminal()).getByRole<HTMLTextAreaElement>('textbox', { name: 'UART への入力' });
}

/** 描かれているターミナルの行（カーソルの印のぶんの空白は、行末から除く）。 */
function terminalLines(): string[] {
  return Array.from(terminalScreen().querySelectorAll('[data-terminal-line]'), (line) =>
    (line.textContent ?? '').replace(/ $/, ''),
  );
}

function cursorColumn(): string | null {
  return terminalScreen().querySelector('[data-terminal-cursor]')?.getAttribute('data-terminal-cursor') ?? null;
}

/** 入力欄に文字が入った（キー入力、貼り付け）ことにする。 */
function typeIntoTerminal(text: string): void {
  fireEvent.change(terminalInput(), { target: { value: text } });
}

/** UART の受信バッファから、CPU のかわりに `count` バイトを読む。 */
function readFromUart(workbench: Workbench, count: number): number[] {
  return Array.from({ length: count }, () => workbench.board.io.read(0x00));
}

function uartText(name: 'queue' | 'break'): string {
  return terminal().querySelector(`[data-uart="${name}"]`)?.textContent ?? '';
}

describe('画面の構成', () => {
  it('デバイスの 4 つのパネルがある', async () => {
    await renderApp();
    for (const name of ['UART ターミナル', 'LED', 'DIP スイッチ', '7 セグメント LED']) {
      expect(within(panel(name)).getByRole('heading', { name })).toBeDefined();
    }
  });
});

describe('LED のパネル', () => {
  it('8 個を、左が bit7・右が bit0 の順に並べる。最初はすべて消灯', async () => {
    await renderApp();
    const leds = Array.from(panel('LED').querySelectorAll('[data-led]'));
    expect(leds.map((led) => led.getAttribute('data-led'))).toEqual(['7', '6', '5', '4', '3', '2', '1', '0']);
    expect(leds.map(visibleText)).toEqual(['7', '6', '5', '4', '3', '2', '1', '0']);
    expect(ledStates()).toBe('00000000');
    expect(panel('LED').querySelector('header span')?.textContent).toBe('0x10 ← 00（0000 0000）');
  });

  it('ポート 0x10 に書かれた値のビットが、点灯として出る', async () => {
    const { workbench } = await renderApp(MIRROR);
    act(() => workbench.toggleDipSwitch(0));
    act(() => workbench.toggleDipSwitch(2));
    act(() => workbench.toggleDipSwitch(7));
    step(2);
    expect(ledStates()).toBe('10000101');
    expect(panel('LED').querySelector('header span')?.textContent).toBe('0x10 ← 85（1000 0101）');
  });

  it('点灯と消灯を、塗りと読み上げ用の文でも示す', async () => {
    const { workbench } = await renderApp(MIRROR);
    act(() => workbench.toggleDipSwitch(0));
    step(2);
    const on = panel('LED').querySelector('[data-led="0"]');
    const off = panel('LED').querySelector('[data-led="1"]');
    expect(on?.textContent).toBe('0LED 0: 点灯');
    expect(off?.textContent).toBe('1LED 1: 消灯');
    expect(on?.querySelector('span')?.className).toContain('bg-led');
    expect(off?.querySelector('span')?.className).not.toContain('bg-led');
    expect(on?.querySelectorAll('span')[1]?.className).toContain('text-ink');
    expect(off?.querySelectorAll('span')[1]?.className).toContain('text-faint');
  });

  it('Reset で消える', async () => {
    const { workbench } = await renderApp(MIRROR);
    act(() => workbench.toggleDipSwitch(3));
    step(2);
    expect(ledStates()).toBe('00001000');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(ledStates()).toBe('00000000');
  });

  it('連続実行中は、フレームごとに表示し直す', async () => {
    const { workbench, clock } = await renderApp(MIRROR);
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => clock.frames(3, 100));
    expect(ledStates()).toBe('00000000');
    fireEvent.click(dipSwitch(6));
    act(() => clock.frames(3, 100));
    expect(ledStates()).toBe('01000000');
    act(() => workbench.pause());
  });
});

describe('DIP スイッチのパネル', () => {
  it('8 個を、左が 7・右が 0 の順に並べる。最初はすべて OFF', async () => {
    await renderApp();
    expect(dipSwitches().map((button) => button.getAttribute('aria-label'))).toEqual([
      'スイッチ 7', 'スイッチ 6', 'スイッチ 5', 'スイッチ 4', 'スイッチ 3', 'スイッチ 2', 'スイッチ 1', 'スイッチ 0',
    ]);
    expect(dipStates()).toBe('00000000');
    expect(dipSwitches().map((button) => button.textContent)).toEqual(['0', '0', '0', '0', '0', '0', '0', '0']);
    expect(panel('DIP スイッチ').querySelector('header span')?.textContent).toBe('0x11 → 00（0000 0000）');
  });

  it('押すと切り替わり、ボードの DIP スイッチの値が変わる', async () => {
    const { workbench } = await renderApp();
    fireEvent.click(dipSwitch(0));
    expect(dipStates()).toBe('00000001');
    expect(workbench.board.dip.value).toBe(0x01);
    fireEvent.click(dipSwitch(7));
    expect(dipStates()).toBe('10000001');
    expect(workbench.board.io.read(0x11)).toBe(0x81);
    expect(panel('DIP スイッチ').querySelector('header span')?.textContent).toBe('0x11 → 81（1000 0001）');
    fireEvent.click(dipSwitch(0));
    expect(dipStates()).toBe('10000000');
    expect(workbench.board.dip.value).toBe(0x80);
  });

  it('ON と OFF を、つまみの位置と中の数字でも示す', async () => {
    await renderApp();
    fireEvent.click(dipSwitch(4));
    expect(dipSwitch(4).textContent).toBe('1');
    expect(dipSwitch(4).className).toContain('justify-start');
    expect(dipSwitch(4).querySelector('span')?.className).toContain('bg-ok');
    expect(dipSwitch(3).textContent).toBe('0');
    expect(dipSwitch(3).className).toContain('justify-end');
    expect(dipSwitch(3).querySelector('span')?.className).not.toContain('bg-ok');
  });

  it('Reset しても変わらない', async () => {
    await renderApp();
    fireEvent.click(dipSwitch(5));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(dipStates()).toBe('00100000');
  });

  it('プログラムから読める', async () => {
    await renderApp(MIRROR);
    fireEvent.click(dipSwitch(1));
    fireEvent.click(dipSwitch(4));
    step(2);
    expect(ledStates()).toBe('00010010');
  });
});

describe('7 セグメント LED のパネル', () => {
  it('4 桁を並べる。最初はすべて消灯', async () => {
    await renderApp();
    expect(panel('7 セグメント LED').querySelectorAll('[data-digit]')).toHaveLength(4);
    for (let index = 0; index < 4; index++) {
      expect(litSegmentsOf(index)).toEqual([]);
      expect(digit(index).querySelectorAll('[data-segment]')).toHaveLength(8);
    }
    expect(
      within(panel('7 セグメント LED'))
        .getAllByRole('img')
        .map((image) => image.getAttribute('aria-label')),
    ).toEqual(['左から 1 桁目: 消灯', '左から 2 桁目: 消灯', '左から 3 桁目: 消灯', '左から 4 桁目: 消灯']);
  });

  it('桁の下に、ポートと値を出す（0x12 が左端）', async () => {
    await renderApp();
    expect([0, 1, 2, 3].map((index) => digit(index).textContent)).toEqual([
      '12: 00', '13: 00', '14: 00', '15: 00',
    ]);
    expect(digit(0).getAttribute('title')).toBe('ポート 0x12 に最後に書かれた値: 00');
    expect(digit(3).getAttribute('title')).toBe('ポート 0x15 に最後に書かれた値: 00');
  });

  it('書かれた値のビットが、セグメントの点灯として出る', async () => {
    await renderApp(SEGMENTS);
    step(2); // 0x86 → 左端
    expect(litSegmentsOf(0)).toEqual(['b', 'c', 'dp']);
    expect(litSegmentsOf(3)).toEqual([]);
    expect(digit(0).textContent).toBe('12: 86');
    expect(digit(0).getAttribute('data-value')).toBe('86');
    expect(digit(0).querySelector('svg')?.getAttribute('aria-label')).toBe('左から 1 桁目: 1.');

    step(2); // 0x3F → 右端
    expect(litSegmentsOf(3)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(digit(3).textContent).toBe('15: 3F');
    expect(digit(3).querySelector('svg')?.getAttribute('aria-label')).toBe('左から 4 桁目: 0');
    expect(litSegmentsOf(1)).toEqual([]);
    expect(litSegmentsOf(2)).toEqual([]);
  });

  it('点灯しているセグメントだけを、点灯の色にする', async () => {
    await renderApp(SEGMENTS);
    step(2);
    const segment = (name: string): Element | null => digit(0).querySelector(`[data-segment="${name}"]`);
    expect(segment('b')?.getAttribute('class')).toContain('fill-segment');
    expect(segment('dp')?.getAttribute('class')).toContain('fill-segment');
    expect(segment('a')?.getAttribute('class')).not.toContain('fill-segment');
    expect(segment('a')?.getAttribute('data-on')).toBe('false');
  });

  it('Reset で消える', async () => {
    await renderApp(SEGMENTS);
    step(4);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect([0, 1, 2, 3].map(litSegmentsOf)).toEqual([[], [], [], []]);
  });
});

describe('UART ターミナルのパネル', () => {
  it('最初は、空の 1 行とカーソル。受信待ちは 0、Break フラグは 0', async () => {
    await renderApp();
    expect(terminalLines()).toEqual(['']);
    expect(cursorColumn()).toBe('0');
    expect(uartText('queue')).toBe('受信待ち 0 / 4,096 バイト');
    expect(uartText('break')).toBe('Break フラグ 0');
    expect(terminal().querySelector('[data-uart="break"]')?.getAttribute('data-on')).toBe('false');
    expect(terminal().querySelector('[data-uart="break"] span')?.className).not.toContain('text-changed');
    expect(within(terminal()).queryByRole('alert')).toBeNull();
    expect(within(terminal()).queryByRole('status')).toBeNull();
  });

  it('プログラムが送った文字を表示し、カーソルがその後ろに付く', async () => {
    await renderApp(HELLO);
    step(2);
    expect(terminalLines()).toEqual(['H']);
    expect(cursorColumn()).toBe('1');
    step(2);
    expect(terminalLines()).toEqual(['Hi']);
    expect(cursorColumn()).toBe('2');
    step(4);
    expect(terminalLines()).toEqual(['Hi', '']);
    expect(cursorColumn()).toBe('0');
    expect(terminalScreen().querySelectorAll('[data-terminal-cursor-line]')).toHaveLength(1);
  });

  it('カーソルが行末にあるときは、空白 1 文字ぶんの印を付ける。行の高さは 20px', async () => {
    await renderApp(HELLO);
    step(4);
    const cursor = terminalScreen().querySelector('[data-terminal-cursor]');
    expect(cursor?.textContent).toBe(' ');
    expect(terminalScreen().querySelector('[data-terminal-cursor-line]')?.textContent).toBe('Hi ');
    step(4);
    const lines = Array.from(terminalScreen().querySelectorAll<HTMLElement>('[data-terminal-line]'));
    expect(lines.map((line) => line.style.height)).toEqual(['20px', '20px']);
    expect(lines.map((line) => line.textContent)).toEqual(['Hi', ' ']);
  });

  it('カーソルが行の文字より右にあるときは、そこまでを空白で埋める', async () => {
    // "Hi" の後に LF だけ: 次の行へ進み、桁はそのまま（2 桁目）。
    await renderApp(HELLO.replace('LD   A,13', 'LD   A,10'));
    step(6);
    expect(cursorColumn()).toBe('2');
    const line = terminalScreen().querySelector('[data-terminal-cursor-line]');
    expect(line?.textContent).toBe('   ');
    expect(line?.firstChild?.textContent).toBe('  ');
  });

  it('カーソルが行の途中にあるときは、その位置の文字に印を付ける', async () => {
    const { workbench } = await renderApp();
    act(() => workbench.setTerminalSettings({ localEcho: true }));
    typeIntoTerminal('abc\b\b');
    expect(cursorColumn()).toBe('1');
    expect(terminalScreen().querySelector('[data-terminal-cursor]')?.textContent).toBe('b');
    expect(terminalScreen().querySelector('[data-terminal-cursor-line]')?.textContent).toBe('abc');
  });

  describe('入力', () => {
    it('入力欄に入った文字を UART へ送り、入力欄を空にする', async () => {
      const { workbench } = await renderApp();
      typeIntoTerminal('Hi');
      expect(terminalInput().value).toBe('');
      expect(uartText('queue')).toBe('受信待ち 2 / 4,096 バイト');
      expect(readFromUart(workbench, 2)).toEqual([0x48, 0x69]);
      // ローカルエコーが OFF なので、画面には出ない。
      expect(terminalLines()).toEqual(['']);
    });

    it('貼り付けた複数行は、改行を Enter の設定（既定は CR）にして送る', async () => {
      const { workbench } = await renderApp();
      typeIntoTerminal('10 A\n20 B\n');
      expect(readFromUart(workbench, 10)).toEqual([0x31, 0x30, 0x20, 0x41, 0x0D, 0x32, 0x30, 0x20, 0x42, 0x0D]);
    });

    it('Enter キーで、設定に従った改行を送る', async () => {
      const { workbench } = await renderApp();
      fireEvent.keyDown(terminalInput(), { key: 'Enter' });
      expect(uartText('queue')).toBe('受信待ち 1 / 4,096 バイト');
      expect(readFromUart(workbench, 1)).toEqual([0x0D]);

      fireEvent.change(within(terminal()).getByRole('combobox', { name: 'Enter キー' }), {
        target: { value: 'crlf' },
      });
      expect(workbench.getSnapshot().terminalSettings.enterKey).toBe('crlf');
      fireEvent.keyDown(terminalInput(), { key: 'Enter' });
      expect(readFromUart(workbench, 2)).toEqual([0x0D, 0x0A]);

      fireEvent.change(within(terminal()).getByRole('combobox', { name: 'Enter キー' }), {
        target: { value: 'lf' },
      });
      fireEvent.keyDown(terminalInput(), { key: 'Enter' });
      expect(readFromUart(workbench, 1)).toEqual([0x0A]);
    });

    it('Backspace キーで BS（0x08）を送る', async () => {
      const { workbench } = await renderApp();
      fireEvent.keyDown(terminalInput(), { key: 'Backspace' });
      expect(readFromUart(workbench, 1)).toEqual([0x08]);
    });

    it('Ctrl+C で Break を送る', async () => {
      const { workbench } = await renderApp();
      fireEvent.keyDown(terminalInput(), { key: 'c', ctrlKey: true });
      expect(uartText('break')).toBe('Break フラグ 1（立っている）');
      expect(terminal().querySelector('[data-uart="break"]')?.getAttribute('data-on')).toBe('true');
      expect(terminal().querySelector('[data-uart="break"] span')?.className).toContain('text-changed');
      expect(workbench.board.uart.getState().breakDetected).toBe(true);
      expect(readFromUart(workbench, 1)).toEqual([0x03]);
    });

    it('Ctrl+Shift+C（大文字の C）でも Break を送る', async () => {
      const { workbench } = await renderApp();
      fireEvent.keyDown(terminalInput(), { key: 'C', ctrlKey: true });
      expect(workbench.board.uart.getState().breakDetected).toBe(true);
    });

    it.each([
      ['⌘+C（コピー）', { key: 'c', metaKey: true }],
      ['Ctrl+⌘+C', { key: 'c', ctrlKey: true, metaKey: true }],
      ['Ctrl+Alt+C', { key: 'c', ctrlKey: true, altKey: true }],
      ['Ctrl+V', { key: 'v', ctrlKey: true }],
      ['Ctrl+Enter', { key: 'Enter', ctrlKey: true }],
      ['⌘+Enter', { key: 'Enter', metaKey: true }],
      ['Alt+Backspace', { key: 'Backspace', altKey: true }],
      ['ふつうの文字のキー（文字は入力欄から受け取る）', { key: 'c' }],
      ['Shift+C', { key: 'C', shiftKey: true }],
      ['変換中のキー（isComposing）', { key: 'Enter', isComposing: true }],
      ['Tab', { key: 'Tab' }],
    ])('%s では、何も送らない', async (_name, init) => {
      const { workbench } = await renderApp();
      const notPrevented = fireEvent.keyDown(terminalInput(), init);
      expect(notPrevented).toBe(true);
      expect(workbench.board.uart.getState()).toMatchObject({ rxCount: 0, breakDetected: false });
    });

    it('送ったキー（Enter、Backspace、Ctrl+C）は、ブラウザの既定の動きを止める', async () => {
      await renderApp();
      expect(fireEvent.keyDown(terminalInput(), { key: 'Enter' })).toBe(false);
      expect(fireEvent.keyDown(terminalInput(), { key: 'Backspace' })).toBe(false);
      expect(fireEvent.keyDown(terminalInput(), { key: 'c', ctrlKey: true })).toBe(false);
    });

    it('ASCII でない文字は送らず、そのことを知らせる。次に ASCII を送ると消える', async () => {
      const { workbench } = await renderApp();
      typeIntoTerminal('aあいb');
      expect(readFromUart(workbench, 2)).toEqual([0x61, 0x62]);
      expect(within(terminal()).getByRole('status').textContent).toBe(
        'ASCII でない 2 文字は送りませんでした（UART へ送れるのは半角の英数字と記号だけです）。',
      );
      typeIntoTerminal('c');
      expect(within(terminal()).queryByRole('status')).toBeNull();
    });

    it('送らなかった文字の数は、3 桁ごとに区切って出す', async () => {
      await renderApp();
      typeIntoTerminal('あ'.repeat(1000));
      expect(within(terminal()).getByRole('status').textContent).toContain('ASCII でない 1,000 文字は');
    });

    it('何も入っていない確定（変換の取り消し）では、何も送らず、知らせも消さない', async () => {
      const { workbench } = await renderApp();
      typeIntoTerminal('あ');
      const versionBefore = workbench.getSnapshot().version;
      fireEvent.compositionStart(terminalInput());
      fireEvent.compositionEnd(terminalInput());
      expect(within(terminal()).getByRole('status').textContent).toContain('ASCII でない 1 文字');
      expect(workbench.getSnapshot().version).toBe(versionBefore);
    });

    it('日本語入力の変換中は送らず、確定したときにまとめて扱う', async () => {
      const { workbench } = await renderApp();
      const input = terminalInput();
      fireEvent.compositionStart(input);
      fireEvent.change(input, { target: { value: 'k' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(workbench.board.uart.getState().rxCount).toBe(0);
      expect(input.value).toBe('k');

      input.value = 'か';
      fireEvent.compositionEnd(input);
      expect(input.value).toBe('');
      expect(workbench.board.uart.getState().rxCount).toBe(0);
      expect(within(terminal()).getByRole('status').textContent).toContain('ASCII でない 1 文字');

      // 確定した後は、ふつうに送れる。
      typeIntoTerminal('k');
      expect(readFromUart(workbench, 1)).toEqual([0x6B]);
    });

    it('画面を押すと、入力欄にフォーカスが入る', async () => {
      await renderApp();
      expect(document.activeElement).not.toBe(terminalInput());
      fireEvent.click(terminalScreen());
      expect(document.activeElement).toBe(terminalInput());
    });

    it('画面の文字を選んでいるときは、押してもフォーカスを移さない（コピーのじゃまをしない）', async () => {
      await renderApp();
      vi.spyOn(window, 'getSelection').mockReturnValue({ isCollapsed: false } as Selection);
      fireEvent.click(terminalScreen());
      expect(document.activeElement).not.toBe(terminalInput());
    });

    it('受信バッファからあふれたら警告を出し、Reset で消える', async () => {
      await renderApp();
      typeIntoTerminal('x'.repeat(4096));
      expect(uartText('queue')).toBe('受信待ち 4,096 / 4,096 バイト');
      expect(within(terminal()).queryByRole('alert')).toBeNull();
      typeIntoTerminal('y'.repeat(10));
      expect(within(terminal()).getByRole('alert').textContent).toContain('入力の 10 バイトを捨てました');
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      expect(within(terminal()).queryByRole('alert')).toBeNull();
      expect(uartText('queue')).toBe('受信待ち 0 / 4,096 バイト');
    });
  });

  describe('設定と操作', () => {
    it('設定の欄は、いまの設定を示す', async () => {
      await renderApp();
      const enter = within(terminal()).getByRole<HTMLSelectElement>('combobox', { name: 'Enter キー' });
      const newline = within(terminal()).getByRole<HTMLSelectElement>('combobox', { name: '受信した改行' });
      expect(enter.value).toBe('cr');
      expect(Array.from(enter.options, (option) => `${option.value}=${option.textContent}`)).toEqual([
        'cr=CR', 'lf=LF', 'crlf=CR+LF',
      ]);
      expect(newline.value).toBe('lf');
      expect(Array.from(newline.options, (option) => `${option.value}=${option.textContent}`)).toEqual([
        'lf=LF で次の行、CR で行頭', 'cr=CR で改行（LF は無視）',
      ]);
      expect(within(terminal()).getByRole<HTMLInputElement>('checkbox', { name: 'ローカルエコー' }).checked).toBe(false);
    });

    it('外から設定が変わったら、欄も変わる', async () => {
      const { workbench } = await renderApp();
      act(() => workbench.setTerminalSettings({ enterKey: 'lf', newline: 'cr', localEcho: true }));
      expect(within(terminal()).getByRole<HTMLSelectElement>('combobox', { name: 'Enter キー' }).value).toBe('lf');
      expect(within(terminal()).getByRole<HTMLSelectElement>('combobox', { name: '受信した改行' }).value).toBe('cr');
      expect(within(terminal()).getByRole<HTMLInputElement>('checkbox', { name: 'ローカルエコー' }).checked).toBe(true);
    });

    it('受信した改行の設定を変えると、その後の出力の書き方が変わる', async () => {
      const { workbench } = await renderApp(HELLO);
      fireEvent.change(within(terminal()).getByRole('combobox', { name: '受信した改行' }), {
        target: { value: 'cr' },
      });
      expect(workbench.getSnapshot().terminalSettings.newline).toBe('cr');
      step(8);
      // CR で改行し、LF は無視する。
      expect(terminalLines()).toEqual(['Hi', '']);
    });

    it('ローカルエコーを ON にすると、打った文字が画面に出る', async () => {
      const { workbench } = await renderApp();
      fireEvent.click(within(terminal()).getByRole('checkbox', { name: 'ローカルエコー' }));
      expect(workbench.getSnapshot().terminalSettings.localEcho).toBe(true);
      typeIntoTerminal('ab');
      fireEvent.keyDown(terminalInput(), { key: 'Enter' });
      typeIntoTerminal('cd');
      expect(terminalLines()).toEqual(['ab', 'cd']);
      expect(cursorColumn()).toBe('2');

      fireEvent.click(within(terminal()).getByRole('checkbox', { name: 'ローカルエコー' }));
      typeIntoTerminal('ef');
      expect(terminalLines()).toEqual(['ab', 'cd']);
    });

    it('Break のボタンで Break を送る', async () => {
      const { workbench } = await renderApp();
      fireEvent.click(within(terminal()).getByRole('button', { name: 'Break（Ctrl+C）' }));
      expect(uartText('break')).toBe('Break フラグ 1（立っている）');
      expect(readFromUart(workbench, 1)).toEqual([0x03]);
    });

    it('「画面を消去」で、画面だけが消える', async () => {
      await renderApp(HELLO);
      step(8);
      typeIntoTerminal('abc');
      fireEvent.click(within(terminal()).getByRole('button', { name: '画面を消去' }));
      expect(terminalLines()).toEqual(['']);
      expect(cursorColumn()).toBe('0');
      expect(uartText('queue')).toBe('受信待ち 3 / 4,096 バイト');
    });
  });

  describe('行が多いとき', () => {
    /** ローカルエコーで、`L0`〜`L(count-1)` の行と、最後の空行を作る。 */
    function fill(workbench: Workbench, count: number): void {
      act(() => workbench.setTerminalSettings({ localEcho: true }));
      act(() => {
        workbench.typeText(Array.from({ length: count }, (_, index) => `L${index}\n`).join(''));
      });
    }

    function spacers(): string[] {
      return Array.from(
        terminalScreen().querySelectorAll<HTMLElement>(':scope > div[aria-hidden="true"]'),
        (spacer) => spacer.style.height,
      );
    }

    it('最後の 24 行だけを描き、前の行のぶんは高さで埋める', async () => {
      const { workbench } = await renderApp();
      fill(workbench, 100);
      const lines = terminalLines();
      expect(lines).toHaveLength(24);
      expect(lines[0]).toBe('L77');
      expect(lines.at(-2)).toBe('L99');
      expect(lines.at(-1)).toBe('');
      expect(spacers()).toEqual([`${77 * 20}px`]);
      // カーソルの印は、描いている最後の行（全体の最後の行）にだけ付く。
      const rendered = Array.from(terminalScreen().querySelectorAll('[data-terminal-line]'));
      expect(rendered.map((line) => line.hasAttribute('data-terminal-cursor-line'))).toEqual([
        ...new Array<boolean>(23).fill(false),
        true,
      ]);
      expect(cursorColumn()).toBe('0');
    });

    it('行が少なければ、全部を描いて、埋めない', async () => {
      const { workbench } = await renderApp();
      fill(workbench, 5);
      expect(terminalLines()).toEqual(['L0', 'L1', 'L2', 'L3', 'L4', '']);
      expect(spacers()).toEqual([]);
    });

    it('上へスクロールすると、その位置の行を描き、新しい出力が来ても動かない。下まで戻すと、また追いかける', async () => {
      const { workbench } = await renderApp();
      fill(workbench, 100);
      const log = terminalScreen();
      // テスト環境は高さを計算しないので、中身の高さ（101 行）を決めておく。
      Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 101 * 20 });

      log.scrollTop = 10 * 20;
      fireEvent.scroll(log);
      // 10 行目がいちばん上: 前の余分 8 行、見えている 16 行、後ろの余分 8 行。
      expect(terminalLines()[0]).toBe('L2');
      expect(terminalLines()).toHaveLength(32);
      expect(spacers()).toEqual([`${2 * 20}px`, `${(101 - 34) * 20}px`]);

      // 新しい出力が届いても、見ている場所は変わらない。
      act(() => {
        workbench.typeText('zz');
      });
      expect(terminalLines()[0]).toBe('L2');
      expect(log.scrollTop).toBe(10 * 20);

      log.scrollTop = 101 * 20;
      fireEvent.scroll(log);
      expect(terminalLines().at(-2)).toBe('L99');
      expect(terminalLines().at(-1)).toBe('zz');
      expect(terminalLines()[0]).toBe('L77');
    });

    it('枠の高さを測って、見えている行数を決める', async () => {
      fakeClientHeight(100); // 5 行ぶん。端の行が半分見えることがあるので、6 行とみなす。
      const { workbench } = await renderApp();
      fill(workbench, 100);
      // 最後の 6 行（95〜100）と、その前の余分の 8 行。
      expect(terminalLines()).toHaveLength(14);
      expect(terminalLines()[0]).toBe('L87');
      expect(spacers()).toEqual([`${87 * 20}px`]);
    });

    it('枠の大きさが変わったら測り直し、画面から外すときに見張りをやめる', async () => {
      const observers: FakeResizeObserver[] = [];
      class FakeResizeObserver {
        readonly observed: Element[] = [];
        disconnected = false;
        readonly callback: () => void;
        constructor(callback: () => void) {
          this.callback = callback;
          observers.push(this);
        }
        observe(element: Element): void {
          this.observed.push(element);
        }
        unobserve(): void {}
        disconnect(): void {
          this.disconnected = true;
        }
      }
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
      const setHeight = fakeClientHeight(100);
      const { workbench } = await renderApp();
      fill(workbench, 100);
      expect(terminalLines()[0]).toBe('L87');
      const observer = observers.find((candidate) => candidate.observed.includes(terminalScreen()));
      expect(observer).toBeDefined();

      setHeight(200); // 10 行ぶん → 11 行とみなす。
      act(() => observer?.callback());
      expect(terminalLines()).toHaveLength(19);
      expect(terminalLines()[0]).toBe('L82');

      expect(observer?.disconnected).toBe(false);
      cleanup();
      expect(observer?.disconnected).toBe(true);
    });

    it('いちばん下から 8px 以内なら追いかけ、それより上なら追いかけない', async () => {
      fakeClientHeight(100);
      const { workbench } = await renderApp();
      fill(workbench, 100);
      const log = terminalScreen();
      Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 101 * 20 });
      const bottom = 101 * 20 - 100; // いちばん下までスクロールしたときの位置

      log.scrollTop = bottom - 9;
      fireEvent.scroll(log);
      act(() => {
        workbench.typeText('a');
      });
      expect(log.scrollTop).toBe(bottom - 9);

      log.scrollTop = bottom - 8;
      fireEvent.scroll(log);
      // 追いかけはじめると、いちばん下へ寄せる（テスト環境では、中身の高さをそのまま入れる）。
      expect(log.scrollTop).toBe(101 * 20);
    });

    it('上を見ているときに打つと、いちばん下（カーソルの行）へ戻る', async () => {
      const { workbench } = await renderApp();
      fill(workbench, 100);
      const log = terminalScreen();
      Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 101 * 20 });
      log.scrollTop = 0;
      fireEvent.scroll(log);
      expect(terminalLines()[0]).toBe('L0');

      typeIntoTerminal('z');
      expect(terminalLines().at(-1)).toBe('z');
      expect(log.scrollTop).toBe(101 * 20);

      log.scrollTop = 0;
      fireEvent.scroll(log);
      expect(terminalLines()[0]).toBe('L0');
      fireEvent.keyDown(terminalInput(), { key: 'c', ctrlKey: true });
      expect(terminalLines().at(-1)).toBe('z^C');
    });
  });
});
