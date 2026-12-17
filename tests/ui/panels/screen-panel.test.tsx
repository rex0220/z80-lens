import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 画面（VRAM）とキー入力のパネル（docs/architecture.md S3a-4）。
// 描いた点は、偽の canvas の文脈（createImageData・putImageData）で受けて確かめる。
// 実際の見た目と、本物のキーボード・ポインターは、ブラウザで確かめる。

/** キーの値を LED に写し、押したキーに応じて画面の左上のバイトを書き続ける。 */
const KEYS_TO_SCREEN = `
        ORG  0x0000
LOOP:   IN   A,(0x20)
        OUT  (0x10),A
        LD   (0xF000),A
        JR   LOOP
`;

/** 画面にもスタックにも触れず、LED を数え上げ続ける。 */
const COUNT = `
        ORG  0x0000
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
`;

/** 画面の左上に 0x81、次のバイトに 0xFF を書いて止まる。 */
const DRAW = `
        ORG  0x0000
        LD   A,0x81
        LD   (0xF000),A
        LD   A,0xFF
        LD   (0xF001),A
        HALT
`;

interface Painted {
  /** putImageData に渡された画素（RGBA）。呼ばれた順。 */
  readonly frames: Uint8ClampedArray[];
}

/** canvas の 2D の文脈を、渡された画素を覚えるだけの偽物に替える。 */
function fakeCanvas(): Painted {
  const frames: Uint8ClampedArray[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
    createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image: { data: Uint8ClampedArray }) => {
      frames.push(Uint8ClampedArray.from(image.data));
    },
  })) as never);
  return { frames };
}

/** 画素の並びの、点 (x, y) が点いているか（赤の成分が、点いている色の 0x50）。 */
function lit(frame: Uint8ClampedArray | undefined, x: number, y: number): boolean {
  return frame?.[(y * 128 + x) * 4] === 0x50;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function renderApp(
  source: string,
  startupScreenOpen?: boolean,
): Promise<{ workbench: Workbench; clock: FakeClock }> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang="ja" startupScreenOpen={startupScreenOpen} />);
  return { workbench, clock };
}

function sampleSelect(): HTMLSelectElement {
  return screen.getByRole<HTMLSelectElement>('combobox', { name: 'サンプル' });
}

/** サンプルを選び、読み込み（アセンブル）が終わるのを待つ。 */
async function chooseSample(id: string): Promise<void> {
  await act(async () => {
    fireEvent.change(sampleSelect(), { target: { value: id } });
    await Promise.resolve();
  });
}

function panel(): HTMLElement {
  return screen.getByRole('region', { name: '画面とキー' });
}

function toggle(): HTMLElement {
  return within(panel()).getByRole('button', { name: /画面とキー/ });
}

function region(): HTMLElement {
  return within(panel()).getByRole('group');
}

function canvas(): HTMLCanvasElement {
  return within(panel()).getByRole('img') as HTMLCanvasElement;
}

function keyButton(bit: number): HTMLElement {
  const button = panel().querySelector<HTMLElement>(`[data-key="${bit}"]`);
  if (button === null) {
    throw new Error(`キー ${bit} のボタンが無い`);
  }
  return button;
}

function step(times = 1): void {
  for (let count = 0; count < times; count++) {
    fireEvent.click(screen.getByRole('button', { name: 'Step' }));
  }
}

describe('開閉', () => {
  it('既定で閉じている。閉じている間は、画面もボタンも出さず、VRAM を読まない', async () => {
    const painted = fakeCanvas();
    // 画面に書かないプログラム（メモリのパネルが、書いた先として 0xF000 の辺りを読まないように）。
    const { workbench } = await renderApp(COUNT);
    const peek = vi.spyOn(workbench.board.memory, 'peek');
    const screenReads = (): number => peek.mock.calls.filter(([address]) => address >= 0xF000 && address <= 0xF3FF).length;
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().hasAttribute('aria-controls')).toBe(false);
    expect(within(panel()).queryByRole('img')).toBeNull();
    expect(panel().querySelector('[data-key]')).toBeNull();
    peek.mockClear();
    step(4);
    expect(screenReads()).toBe(0);
    expect(painted.frames).toHaveLength(0);

    // 開くと、1 回分（1,024 バイト）を読む。写しが変わるたびに、もう 1 回分。
    fireEvent.click(toggle());
    expect(screenReads()).toBe(1024);
    step();
    expect(screenReads()).toBe(2048);
    // 閉じると、また読まない。
    fireEvent.click(toggle());
    step(3);
    expect(screenReads()).toBe(2048);
    expect(painted.frames).toHaveLength(1);
  });

  it('開くと画面とボタンを出し、開閉を localStorage に覚える', async () => {
    fakeCanvas();
    await renderApp(DRAW);
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(toggle().getAttribute('aria-controls')).toBe(region().id);
    expect(canvas().width).toBe(128);
    expect(canvas().height).toBe(64);
    expect(canvas().getAttribute('aria-label')).toBe('128 × 64 ドットの画面（RAM 0xF000–0xF3FF）');
    expect(panel().querySelectorAll('[data-key]')).toHaveLength(8);
    expect(localStorage.getItem('z80-lens.screen')).toBe('open');

    fireEvent.click(toggle());
    expect(within(panel()).queryByRole('img')).toBeNull();
    expect(localStorage.getItem('z80-lens.screen')).toBe('closed');
  });

  it('覚えた開閉で始まる。localStorage が読めなければ閉じている', async () => {
    fakeCanvas();
    localStorage.setItem('z80-lens.screen', 'open');
    await renderApp(DRAW);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    cleanup();

    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    await renderApp(DRAW);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    // 覚えられなくても、開閉はできる。
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  });
});

describe('画面', () => {
  it('開くと今の VRAM を描き、中身が変わったときだけ描き直す', async () => {
    const painted = fakeCanvas();
    await renderApp(DRAW);
    fireEvent.click(toggle());
    expect(painted.frames).toHaveLength(1);
    expect(canvas().dataset.litPixels).toBe('0');

    step(); // LD A,0x81（画面は変わらない）
    expect(painted.frames).toHaveLength(1);
    step(); // LD (0xF000),A
    expect(painted.frames).toHaveLength(2);
    expect(canvas().dataset.litPixels).toBe('2');
    expect(lit(painted.frames[1], 0, 0)).toBe(true);
    expect(lit(painted.frames[1], 1, 0)).toBe(false);
    expect(lit(painted.frames[1], 7, 0)).toBe(true);
    expect(lit(painted.frames[1], 8, 0)).toBe(false);

    step(2); // LD A,0xFF / LD (0xF001),A
    expect(painted.frames).toHaveLength(3);
    expect(canvas().dataset.litPixels).toBe('10');
    expect(lit(painted.frames[2], 8, 0)).toBe(true);
    expect(lit(painted.frames[2], 15, 0)).toBe(true);
    expect(lit(painted.frames[2], 16, 0)).toBe(false);
    expect(lit(painted.frames[2], 0, 1)).toBe(false);
  });

  it('履歴を戻すと、その時点の画面になる', async () => {
    const painted = fakeCanvas();
    await renderApp(DRAW);
    fireEvent.click(toggle());
    step(4);
    expect(canvas().dataset.litPixels).toBe('10');
    fireEvent.click(screen.getByRole('button', { name: 'Step Back' }));
    expect(canvas().dataset.litPixels).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'Step Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Step Back' }));
    expect(canvas().dataset.litPixels).toBe('0');
    expect(lit(painted.frames.at(-1), 0, 0)).toBe(false);
  });

  it('閉じてから開き直すと、その時の VRAM を描く', async () => {
    const painted = fakeCanvas();
    await renderApp(DRAW);
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    step(2);
    const before = painted.frames.length;
    fireEvent.click(toggle());
    expect(painted.frames).toHaveLength(before + 1);
    expect(canvas().dataset.litPixels).toBe('2');

    // 中身が変わっていなくても、開き直したら描く（canvas は作り直されて、空になっている）。
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(painted.frames).toHaveLength(before + 2);
    expect(canvas().dataset.litPixels).toBe('2');
    expect(lit(painted.frames.at(-1), 0, 0)).toBe(true);
  });

  it('2D の文脈が取れなくても落ちない（点の数は出す）', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await renderApp(DRAW);
    fireEvent.click(toggle());
    step(2);
    expect(canvas().dataset.litPixels).toBe('2');
  });

  it('点をちょうど整数倍に広げる（128 × 64 の画素を、枠線を幅に入れずに、にじませずに広げる）', async () => {
    await renderApp(DRAW);
    fireEvent.click(toggle());
    expect(canvas().width).toBe(128);
    expect(canvas().height).toBe(64);
    // 枠線を幅に入れると、中身が 510 px になり、点の大きさがそろわない（ブラウザで見つけた）。
    const classes = canvas().className.split(' ');
    expect(classes).toContain('box-content');
    expect(classes).toContain('aspect-[2/1]');
    expect(classes).toContain('[image-rendering:pixelated]');
  });
});

describe('キー', () => {
  it('ボタンは、押している間だけビットを立てる（押す・離す・取り消し・外れる）', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    expect(keyButton(2).getAttribute('aria-label')).toBe('左キー（ビット 2）');
    expect(keyButton(4).getAttribute('aria-label')).toBe('Aキー（ビット 4）');
    expect(keyButton(2).getAttribute('aria-pressed')).toBe('false');

    // 2 本の指（ポインターの番号が違う）で、2 つのボタンを押す。
    fireEvent.pointerDown(keyButton(2), { pointerId: 1 });
    expect(workbench.board.keys.value).toBe(0x04);
    expect(keyButton(2).getAttribute('aria-pressed')).toBe('true');
    expect(panel().textContent).toContain('0x20 → 04（0000 0100）');
    fireEvent.pointerDown(keyButton(4), { pointerId: 2 });
    expect(workbench.board.keys.value).toBe(0x14);
    fireEvent.pointerUp(keyButton(2), { pointerId: 1 });
    expect(workbench.board.keys.value).toBe(0x10);
    fireEvent.pointerCancel(keyButton(4), { pointerId: 2 });
    expect(workbench.board.keys.value).toBe(0x00);

    fireEvent.pointerDown(keyButton(7), { pointerId: 3 });
    expect(workbench.board.keys.value).toBe(0x80);
    fireEvent.lostPointerCapture(keyButton(7), { pointerId: 3 });
    expect(workbench.board.keys.value).toBe(0x00);

    // 離した知らせが届かないまま、同じポインターが別のボタンを押したら、前のキーは離れる。
    fireEvent.pointerDown(keyButton(0), { pointerId: 4 });
    fireEvent.pointerDown(keyButton(1), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x02);
    fireEvent.pointerUp(keyButton(1), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('8 つのボタンが、ビット 0〜7 に 1 つずつ当たる', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    for (let bit = 0; bit < 8; bit++) {
      fireEvent.pointerDown(keyButton(bit));
      expect(workbench.board.keys.value).toBe(1 << bit);
      fireEvent.pointerUp(keyButton(bit));
    }
    // 並び（タブの順・読み上げの順）: 十字（上、左・下・右）、A〜D。
    expect([...panel().querySelectorAll<HTMLElement>('[data-key]')].map((button) => button.dataset.key)).toEqual([
      '0', '2', '1', '3', '4', '5', '6', '7',
    ]);
    expect(['上', '下', '左', '右'].map((name, bit) => keyButton(bit).getAttribute('aria-label') === `${name}キー（ビット ${bit}）`)).toEqual([
      true, true, true, true,
    ]);
  });

  it('領域にフォーカスがあるとき、矢印と Z X C V を受け、既定の動きを止める', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    act(() => region().focus());
    expect(region().tabIndex).toBe(0);

    const down = fireEvent.keyDown(region(), { code: 'ArrowLeft', key: 'ArrowLeft' });
    expect(down).toBe(false); // preventDefault された
    expect(workbench.board.keys.value).toBe(0x04);
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0x14);
    // 押しっぱなしの繰り返しは、状態を変えない（既定の動きは止める）。
    expect(fireEvent.keyDown(region(), { code: 'ArrowLeft', key: 'ArrowLeft', repeat: true })).toBe(false);
    expect(workbench.board.keys.value).toBe(0x14);
    expect(fireEvent.keyUp(region(), { code: 'ArrowLeft', key: 'ArrowLeft' })).toBe(false);
    expect(workbench.board.keys.value).toBe(0x10);
    fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0x00);

    // プログラムに届く。
    fireEvent.keyDown(region(), { code: 'KeyV', key: 'v' });
    step(2);
    expect(workbench.board.leds.value).toBe(0x80);
  });

  it('ほかのキーと、Ctrl・⌘ と一緒のキーは受けず、既定の動きも止めない', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    expect(fireEvent.keyDown(region(), { code: 'KeyA', key: 'a' })).toBe(true);
    expect(fireEvent.keyDown(region(), { code: 'Tab', key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(region(), { code: 'KeyC', key: 'c', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(region(), { code: 'KeyC', key: 'c', metaKey: true })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('領域の外（エディタ・ターミナル・ページ）でのキーは受けない', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    const editor = document.querySelector<HTMLElement>('.cm-content');
    const terminal = screen.getByRole('region', { name: 'UART ターミナル' });
    expect(editor).not.toBeNull();
    for (const target of [editor as HTMLElement, terminal, document.body]) {
      fireEvent.keyDown(target, { code: 'ArrowLeft', key: 'ArrowLeft' });
      fireEvent.keyDown(target, { code: 'KeyZ', key: 'z' });
    }
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('領域がフォーカスを失うと、すべて離す。領域の中での移動では離さない', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    act(() => region().focus());
    fireEvent.keyDown(region(), { code: 'ArrowUp', key: 'ArrowUp' });
    fireEvent.keyDown(region(), { code: 'KeyX', key: 'x' });
    expect(workbench.board.keys.value).toBe(0x21);

    // 領域の中のボタンへ移る。
    fireEvent.blur(region(), { relatedTarget: keyButton(0) });
    expect(workbench.board.keys.value).toBe(0x21);
    // 領域の外へ出る（行き先が無い場合も）。
    fireEvent.blur(region(), { relatedTarget: screen.getByRole('button', { name: 'Step' }) });
    expect(workbench.board.keys.value).toBe(0x00);
    fireEvent.keyDown(region(), { code: 'ArrowUp', key: 'ArrowUp' });
    fireEvent.blur(region());
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('ページが見えなくなったときに、すべて離す', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    const pageHidden = vi.spyOn(document, 'hidden', 'get');

    // 見えているあいだの知らせでは、離さない。
    fireEvent.keyDown(region(), { code: 'ArrowDown', key: 'ArrowDown' });
    pageHidden.mockReturnValue(false);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(workbench.board.keys.value).toBe(0x02);
    pageHidden.mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('閉じたあとは、ページの知らせを聞かない', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    const release = vi.spyOn(workbench, 'releaseAllKeys');
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    release.mockClear();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(release).not.toHaveBeenCalled();
  });

  it('閉じると、すべて離す', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    fireEvent.keyDown(region(), { code: 'ArrowRight', key: 'ArrowRight' });
    expect(workbench.board.keys.value).toBe(0x08);
    fireEvent.click(toggle());
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('過去の位置では、ボタンを押せなくし、理由を出す。キーボードも受けない', async () => {
    fakeCanvas();
    const { workbench } = await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    step(3);
    expect(panel().querySelector('[data-screen-notice]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Step Back' }));
    const notice = panel().querySelector('[data-screen-notice="past"]');
    expect(notice?.textContent).toBe('過去を表示中です。最新へ戻ると入力できます。');
    for (let bit = 0; bit < 8; bit++) {
      expect((keyButton(bit) as HTMLButtonElement).disabled).toBe(true);
      expect(keyButton(bit).getAttribute('aria-describedby')).toBe(notice?.id);
    }
    fireEvent.keyDown(region(), { code: 'ArrowLeft', key: 'ArrowLeft' });
    expect(workbench.board.keys.value).toBe(0x00);
    expect(workbench.board.history.length).toBe(3);

    // 最新へ戻ると、また押せる。
    fireEvent.click(screen.getByRole('button', { name: 'Step' }));
    expect((keyButton(0) as HTMLButtonElement).disabled).toBe(false);
    expect(keyButton(0).hasAttribute('aria-describedby')).toBe(false);
  });

  it('キーの値を、16 進と 2 進で出す', async () => {
    fakeCanvas();
    await renderApp(KEYS_TO_SCREEN);
    fireEvent.click(toggle());
    expect(panel().textContent).toContain('0x20 → 00（0000 0000）');
    fireEvent.pointerDown(keyButton(0), { pointerId: 1 });
    fireEvent.pointerDown(keyButton(7), { pointerId: 2 });
    expect(panel().textContent).toContain('0x20 → 81（1000 0001）');
  });
});

describe('キーの入力元（重ねて押す・離し忘れ）', () => {
  async function opened(source = KEYS_TO_SCREEN): Promise<{ workbench: Workbench; clock: FakeClock }> {
    fakeCanvas();
    const result = await renderApp(source);
    fireEvent.click(toggle());
    act(() => region().focus());
    return result;
  }

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Alt', { altKey: true }],
    ['⌘', { metaKey: true }],
  ])('押した後で %s を押しても、離せば離れる', async (_name, modifiers) => {
    const { workbench } = await opened();
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0x10);
    expect(fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z', ...modifiers })).toBe(false);
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('⌘ を押したら、キーボードで押していたキーを離す（⌘ の間は、離した知らせが届かないことがある）', async () => {
    const { workbench } = await opened();
    fireEvent.keyDown(region(), { code: 'ArrowLeft', key: 'ArrowLeft' });
    fireEvent.keyDown(region(), { code: 'KeyX', key: 'x' });
    fireEvent.pointerDown(keyButton(7), { pointerId: 1 });
    expect(workbench.board.keys.value).toBe(0xA4);
    // 既定の動き（ブラウザの操作）は止めない。ポインターで押しているキーは、そのまま。
    expect(fireEvent.keyDown(region(), { code: 'MetaLeft', key: 'Meta', metaKey: true })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x80);
    // 後から届いた「離した」は、何もしない。
    expect(fireEvent.keyUp(region(), { code: 'ArrowLeft', key: 'ArrowLeft' })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x80);

    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    fireEvent.keyDown(region(), { code: 'MetaRight', key: 'Meta', metaKey: true });
    expect(workbench.board.keys.value).toBe(0x80);
    // Ctrl・Alt・Shift を押しても、離さない（離した知らせは届く）。
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    for (const code of ['ControlLeft', 'AltLeft', 'ShiftLeft']) {
      fireEvent.keyDown(region(), { code, key: code });
    }
    expect(workbench.board.keys.value).toBe(0x90);
  });

  it('キーボードで押している間は、同じキーのボタンを離しても押されたまま', async () => {
    const { workbench } = await opened();
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    fireEvent.pointerDown(keyButton(4), { pointerId: 11 });
    fireEvent.pointerUp(keyButton(4), { pointerId: 11 });
    fireEvent.lostPointerCapture(keyButton(4), { pointerId: 11 });
    expect(workbench.board.keys.value).toBe(0x10);
    expect(keyButton(4).getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('ボタンを押している間は、同じキーをキーボードで離しても押されたまま', async () => {
    const { workbench } = await opened();
    fireEvent.pointerDown(keyButton(4), { pointerId: 12 });
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0x10);
    fireEvent.pointerUp(keyButton(4), { pointerId: 12 });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('受けなかったキー（Ctrl と一緒に押した）を離しても、ボタンで押しているキーは離れない', async () => {
    const { workbench } = await opened();
    fireEvent.pointerDown(keyButton(6), { pointerId: 13 });
    fireEvent.keyDown(region(), { code: 'KeyC', key: 'c', ctrlKey: true });
    // 既定の動きも止めない（押したと覚えていないキー）。
    expect(fireEvent.keyUp(region(), { code: 'KeyC', key: 'c' })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x40);
    fireEvent.pointerUp(keyButton(6), { pointerId: 13 });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('同じボタンを 2 本の指で押したら、両方を離すまで押されたまま', async () => {
    const { workbench } = await opened();
    fireEvent.pointerDown(keyButton(7), { pointerId: 21 });
    fireEvent.pointerDown(keyButton(7), { pointerId: 22 });
    expect(workbench.board.keys.value).toBe(0x80);
    fireEvent.pointerCancel(keyButton(7), { pointerId: 21 });
    fireEvent.lostPointerCapture(keyButton(7), { pointerId: 21 });
    expect(workbench.board.keys.value).toBe(0x80);
    fireEvent.pointerUp(keyButton(7), { pointerId: 22 });
    expect(workbench.board.keys.value).toBe(0x00);
    // 離した知らせが 2 つ（離す・捕まえが外れる）届いても、ほかの指のキーは離れない。
    fireEvent.pointerDown(keyButton(7), { pointerId: 23 });
    fireEvent.lostPointerCapture(keyButton(7), { pointerId: 22 });
    expect(workbench.board.keys.value).toBe(0x80);
  });

  it('ポインターを捕まえられなくても押せる。そのときは、ボタンの外へ出たところで離れる', async () => {
    const { workbench } = await opened();
    const capture = vi.fn(() => {
      throw new DOMException('No active pointer with the given id is found.', 'NotFoundError');
    });
    Object.defineProperty(keyButton(5), 'setPointerCapture', { configurable: true, value: capture });
    fireEvent.pointerDown(keyButton(5), { pointerId: 71 });
    expect(capture).toHaveBeenCalledWith(71);
    expect(workbench.board.keys.value).toBe(0x20);
    // ほかのポインターが外へ出ても、離れない。
    fireEvent.pointerLeave(keyButton(5), { pointerId: 72 });
    expect(workbench.board.keys.value).toBe(0x20);
    fireEvent.pointerLeave(keyButton(5), { pointerId: 71 });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('同じ番号のポインターが別のボタンを押し直した後、前のボタンへ遅れて届いた知らせは、新しいキーを離さない', async () => {
    const { workbench } = await opened();
    fireEvent.pointerDown(keyButton(0), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x01);
    // 離した知らせの無いまま、同じ番号で別のボタンを押した（前のキーは離れる）。
    fireEvent.pointerDown(keyButton(1), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x02);
    // 前のボタンへの知らせは、どれも新しいキーを離さない。
    fireEvent.lostPointerCapture(keyButton(0), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x02);
    fireEvent.pointerLeave(keyButton(0), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x02);
    fireEvent.pointerCancel(keyButton(0), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x02);
    fireEvent.pointerUp(keyButton(0), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x02);
    expect(keyButton(1).getAttribute('aria-pressed')).toBe('true');
    // 新しいボタンで離せば、離れる。
    fireEvent.pointerUp(keyButton(1), { pointerId: 4 });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('ボタンを押すと、そのポインターの番号で捕まえるよう頼む', async () => {
    const { workbench } = await opened();
    const capture = vi.fn();
    Object.defineProperty(keyButton(6), 'setPointerCapture', { configurable: true, value: capture });
    fireEvent.pointerDown(keyButton(6), { pointerId: 73 });
    expect(capture).toHaveBeenCalledWith(73);
    expect(workbench.board.keys.value).toBe(0x40);
    fireEvent.pointerUp(keyButton(6), { pointerId: 73 });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('すべて離した後は、押しっぱなしの繰り返しだけでは押されない', async () => {
    const { workbench } = await opened();
    fireEvent.keyDown(region(), { code: 'ArrowLeft', key: 'ArrowLeft' });
    fireEvent.blur(region());
    expect(workbench.board.keys.value).toBe(0x00);
    act(() => region().focus());
    expect(fireEvent.keyDown(region(), { code: 'ArrowLeft', key: 'ArrowLeft', repeat: true })).toBe(false);
    expect(workbench.board.keys.value).toBe(0x00);
    // フォーカスを失う前に押していたキーの「離した」が後から届いても、何もしない。
    fireEvent.pointerDown(keyButton(2), { pointerId: 31 });
    fireEvent.keyUp(region(), { code: 'ArrowLeft', key: 'ArrowLeft' });
    expect(workbench.board.keys.value).toBe(0x04);
  });

  it('日本語入力などの変換中のキーは受けず、既定の動きも止めない', async () => {
    const { workbench } = await opened();
    expect(fireEvent.keyDown(region(), { code: 'ArrowRight', key: 'ArrowRight', isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(region(), { code: 'KeyZ', key: 'Process', isComposing: true })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x00);
    act(() => keyButton(5).focus());
    expect(fireEvent.keyDown(keyButton(5), { code: 'Enter', key: 'Enter', isComposing: true })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('変換中でも、⌘ を押したら、キーボードで押していたキーを離す（ポインターのキーは残る）', async () => {
    const { workbench } = await opened();
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    fireEvent.pointerDown(keyButton(7), { pointerId: 31 });
    expect(workbench.board.keys.value).toBe(0x90);
    expect(fireEvent.keyDown(region(), { code: 'MetaLeft', key: 'Meta', metaKey: true, isComposing: true })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x80);
  });

  it.each([
    ['Space', ' ', false],
    ['Enter', 'Enter', false],
    ['NumpadEnter', 'Enter', false],
    ['Space', ' ', true],
    ['Enter', 'Enter', true],
    ['NumpadEnter', 'Enter', true],
  ])('⌘ は、ボタンの上の %s で押していたキーも離す（%s、変換中 = %s）', async (code, key, isComposing) => {
    const { workbench } = await opened();
    // 領域のキー（Z）、ボタンの上のキー（B のボタン）、ポインター（D のボタン）を、一緒に押す。
    fireEvent.pointerDown(keyButton(7), { pointerId: 1 });
    act(() => keyButton(5).focus());
    fireEvent.keyDown(keyButton(5), { code, key });
    fireEvent.keyDown(keyButton(5), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0xB0);
    expect(fireEvent.keyDown(keyButton(5), { code: 'MetaLeft', key: 'Meta', metaKey: true, isComposing })).toBe(true);
    // キーボードから来たキーは、どちらも離れる。ポインターのキーは残る。
    expect(workbench.board.keys.value).toBe(0x80);
    expect(keyButton(5).getAttribute('aria-pressed')).toBe('false');
    // 後から届いた「離した」は、何もしない（既定の動きも止めない）。
    expect(fireEvent.keyUp(keyButton(5), { code, key })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x80);
  });

  it('押した後に変換が始まったキーは、離すと離れるが、既定の動きは止めない', async () => {
    const { workbench } = await opened();
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0x10);
    expect(fireEvent.keyUp(region(), { code: 'KeyZ', key: 'Process', isComposing: true })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x00);

    // ボタンの上の Space も同じ。
    act(() => keyButton(5).focus());
    fireEvent.keyDown(keyButton(5), { code: 'Space', key: ' ' });
    expect(workbench.board.keys.value).toBe(0x20);
    expect(fireEvent.keyUp(keyButton(5), { code: 'Space', key: 'Process', isComposing: true })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('案内は、ボタンの上の Space・Enter も伝える', async () => {
    await opened();
    const hint = screen.getByText(/Z X C V = A B C D/);
    expect(hint.textContent).toMatch(/Space/);
    expect(hint.textContent).toMatch(/Enter/);
    expect(hint.textContent).toMatch(/押している間/);
  });

  it('英語の表示でも、案内は、ボタンの上の Space・Enter を伝える', async () => {
    fakeCanvas();
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect((await workbench.loadSource(COUNT)).status).toBe('loaded');
    render(<App workbench={workbench} initialLang="en" startupScreenOpen />);
    const hint = screen.getByText(/Z X C V = A B C D/);
    expect(hint.textContent).toMatch(/key button/);
    expect(hint.textContent).toMatch(/hold Space or Enter/);
  });

  it.each([
    ['Space', ' '],
    ['Enter', 'Enter'],
    ['NumpadEnter', 'Enter'],
  ])('フォーカスのあるボタンは、%s で押している間だけ押される', async (code, key) => {
    const { workbench } = await opened();
    act(() => keyButton(5).focus());
    expect(fireEvent.keyDown(keyButton(5), { code, key })).toBe(false);
    expect(workbench.board.keys.value).toBe(0x20);
    expect(keyButton(5).getAttribute('aria-pressed')).toBe('true');
    expect(fireEvent.keyDown(keyButton(5), { code, key, repeat: true })).toBe(false);
    expect(workbench.board.keys.value).toBe(0x20);
    expect(fireEvent.keyUp(keyButton(5), { code, key })).toBe(false);
    expect(workbench.board.keys.value).toBe(0x00);
    expect(keyButton(5).getAttribute('aria-pressed')).toBe('false');
    // 押しっぱなしの繰り返しだけでは、押されない。
    fireEvent.keyDown(keyButton(5), { code, key, repeat: true });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('ボタンの上のキーは、そのボタンだけを押す。ほかのキー・Ctrl と一緒の Space は受けない', async () => {
    const { workbench } = await opened();
    act(() => keyButton(0).focus());
    expect(fireEvent.keyDown(keyButton(0), { code: 'Tab', key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(keyButton(0), { code: 'Space', key: ' ', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(keyButton(0), { code: 'Enter', key: 'Enter', metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(keyButton(0), { code: 'Enter', key: 'Enter', altKey: true })).toBe(true);
    expect(workbench.board.keys.value).toBe(0x00);
    // 押していないキーの「離した」は、既定の動きを止めない。
    expect(fireEvent.keyUp(keyButton(0), { code: 'Space', key: ' ' })).toBe(true);

    // ボタンの上でも、矢印と Z X C V は領域のキーとして働く。
    fireEvent.keyDown(keyButton(0), { code: 'KeyV', key: 'v' });
    expect(workbench.board.keys.value).toBe(0x80);
    fireEvent.keyUp(keyButton(0), { code: 'KeyV', key: 'v' });

    // Space と Enter を重ねて押したら、両方を離すまで押されたまま。
    fireEvent.keyDown(keyButton(0), { code: 'Space', key: ' ' });
    fireEvent.keyDown(keyButton(0), { code: 'Enter', key: 'Enter' });
    fireEvent.keyUp(keyButton(0), { code: 'Space', key: ' ' });
    expect(workbench.board.keys.value).toBe(0x01);
    fireEvent.keyUp(keyButton(0), { code: 'Enter', key: 'Enter' });
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('Space で押したままフォーカスを隣のボタンへ移すと、元のボタンは離れる（ほかの入力元は残る）', async () => {
    const { workbench } = await opened();
    fireEvent.keyDown(region(), { code: 'ArrowUp', key: 'ArrowUp' });
    fireEvent.pointerDown(keyButton(6), { pointerId: 41 });
    act(() => keyButton(4).focus());
    fireEvent.keyDown(keyButton(4), { code: 'Space', key: ' ' });
    expect(workbench.board.keys.value).toBe(0x51);
    fireEvent.blur(keyButton(4), { relatedTarget: keyButton(5) });
    expect(workbench.board.keys.value).toBe(0x41);
    // 移った先に届く「離した」は、何もしない。
    fireEvent.keyUp(keyButton(5), { code: 'Space', key: ' ' });
    expect(workbench.board.keys.value).toBe(0x41);
  });

  it('押したまま過去の位置へ動いて離すと、その位置では変わらず、最新へ戻ると離れている', async () => {
    const { workbench } = await opened();
    step(1);
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    act(() => {
      workbench.step();
      workbench.stepBack();
    });
    expect(workbench.board.history.isAtLatest).toBe(false);
    expect(workbench.board.keys.value).toBe(0x10);
    fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' });
    // 当時の値は変えない。
    expect(workbench.board.keys.value).toBe(0x10);
    act(() => workbench.goToLatest());
    expect(workbench.board.keys.value).toBe(0x00);
    expect(panel().textContent).toContain('0x20 → 00（0000 0000）');
    expect(workbench.board.history.length).toBe(2);
    act(() => {
      workbench.stepBack();
    });
    expect(workbench.board.keys.value).toBe(0x10);
  });

  it('過去の位置でのキーは、押したと覚えない（最新へ戻ってから離しても、ほかの入力元のキーを離さない）', async () => {
    const { workbench } = await opened();
    step(2);
    act(() => {
      workbench.stepBack();
    });
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0x00);
    act(() => workbench.goToLatest());
    expect(workbench.board.keys.value).toBe(0x00);
    // 押したと覚えていないので、離した知らせは受けない（既定の動きを止めない）。
    expect(fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' })).toBe(true);
    fireEvent.pointerDown(keyButton(4), { pointerId: 51 });
    fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' });
    expect(workbench.board.keys.value).toBe(0x10);
  });

  it('すべて離したとき（フォーカスを失う・ページが見えなくなる・閉じる）は、入力元の覚えも消す', async () => {
    const { workbench } = await opened();
    /** A のボタンを押して離す。前の覚えが残っていると、離しても押されたままになる。 */
    const tapA = (pointerId: number): number => {
      fireEvent.pointerDown(keyButton(4), { pointerId });
      fireEvent.pointerUp(keyButton(4), { pointerId });
      return workbench.board.keys.value;
    };

    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    fireEvent.blur(region());
    expect(workbench.board.keys.value).toBe(0x00);
    expect(tapA(61)).toBe(0x00);

    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(workbench.board.keys.value).toBe(0x00);
    expect(tapA(62)).toBe(0x00);

    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(workbench.board.keys.value).toBe(0x00);
    expect(tapA(63)).toBe(0x00);
  });

  it('押したまま過去の位置へ動いてパネルを閉じても、最新へ戻ると離れている', async () => {
    const { workbench } = await opened();
    step(1);
    fireEvent.keyDown(region(), { code: 'KeyV', key: 'v' });
    act(() => {
      workbench.step();
      workbench.stepBack();
    });
    fireEvent.click(toggle());
    expect(workbench.board.keys.value).toBe(0x80);
    act(() => workbench.goToLatest());
    expect(workbench.board.keys.value).toBe(0x00);
  });

  it('連続実行中にキーを押す・離すたびに画面を読むのは、1 回（1,024 バイト）まで', async () => {
    // 画面に触れないプログラムにする（メモリのパネルが、読み書きした場所として画面の番地を読まないように）。
    const { workbench, clock } = await opened(COUNT);
    act(() => {
      workbench.setSpeed('4mhz');
      workbench.run();
      clock.frames(2);
    });
    const peek = vi.spyOn(workbench.board.memory, 'peek');
    const screenReads = (): number =>
      peek.mock.calls.filter(([address]) => address >= 0xF000 && address <= 0xF3FF).length;
    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    expect(screenReads()).toBe(1024);
    fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' });
    expect(screenReads()).toBe(2048);
    // 値が変わらない出来事（繰り返し・受けないキー）では、読まない。
    const before = screenReads();
    fireEvent.keyDown(region(), { code: 'KeyA', key: 'a' });
    fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' });
    expect(screenReads()).toBe(before);
    act(() => workbench.pause());
  });
});

describe('画面の大きさ', () => {
  it('幅は、ページの幅に合わせて 2 倍・3 倍・4 倍（256・384・512 px）', async () => {
    fakeCanvas();
    await renderApp(DRAW);
    fireEvent.click(toggle());
    // クラスの名前は、ここで組み立てる（そのまま書くと、ビルドがテストの文字からクラスを作る）。
    const widths = [['w', 64].join('-'), ['sm', ['w', 96].join('-')].join(':'), ['xl', ['w', '[32rem]'].join('-')].join(':')];
    const classes = canvas().className.split(' ');
    for (const width of widths) {
      expect(classes).toContain(width);
    }
    expect(classes.filter((name) => /(^|:)w-/.test(name))).toHaveLength(3);
  });
});

describe('画面を使うサンプルで、自動で開く', () => {
  it('一覧から「流れ星キャッチ」を選ぶと開く。開いたことは覚えない', async () => {
    fakeCanvas();
    const { workbench } = await renderApp('');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    await chooseSample('star-catch');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(localStorage.getItem('z80-lens.screen')).toBeNull();
    // 勧める速度（4 MHz）にもなる。
    expect(workbench.getSnapshot().speedId).toBe('4mhz');
  });

  it('利用者が閉じたと覚えていても、選べば開く（覚えた値は変えない）', async () => {
    fakeCanvas();
    localStorage.setItem('z80-lens.screen', 'closed');
    await renderApp('');
    await chooseSample('star-catch');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(localStorage.getItem('z80-lens.screen')).toBe('closed');
    // 自分で閉じられる。閉じたあと、ほかのサンプルを選んでも開かない。
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    await chooseSample('led-counter');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('画面を使わないサンプルと BASIC では開かない。開いてあれば、開いたまま', async () => {
    fakeCanvas();
    await renderApp('');
    await chooseSample('seven-segment-counter');
    await chooseSample('tiny-basic');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle());
    await chooseSample('led-counter');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  });

  it('エディタの内容が失われるときは、確かめで「読み込む」を押してから開く。やめれば開かない', async () => {
    fakeCanvas();
    await renderApp(KEYS_TO_SCREEN);
    await chooseSample('star-catch');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');

    await chooseSample('star-catch');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '読み込む' }));
      await Promise.resolve();
    });
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  });

  it('起動のときの印（URL の sample で、画面を使うサンプルを開いた）で、開いて始まる。覚えない', async () => {
    fakeCanvas();
    localStorage.setItem('z80-lens.screen', 'closed');
    await renderApp(DRAW, true);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(localStorage.getItem('z80-lens.screen')).toBe('closed');
    cleanup();
    await renderApp(DRAW, false);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('ゲームを画面の上で遊べる: A で始まり、受け皿が描かれ、左のキーで動く', async () => {
    const painted = fakeCanvas();
    const { workbench, clock } = await renderApp('');
    await chooseSample('star-catch');
    await vi.waitFor(() => expect(workbench.getSnapshot().program).toBeDefined());
    // 始める前: 中央の星（25 点）。
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    act(() => clock.frames(2, 20));
    expect(canvas().dataset.litPixels).toBe('25');

    fireEvent.keyDown(region(), { code: 'KeyZ', key: 'z' });
    act(() => clock.frames(2, 20));
    fireEvent.keyUp(region(), { code: 'KeyZ', key: 'z' });
    // 受け皿（18 点）と、落ち始めた星（25 点）。
    expect(canvas().dataset.litPixels).toBe('43');
    expect(workbench.board.leds.value).toBe(0x07);
    expect(lit(painted.frames.at(-1), 8 * 8, 58)).toBe(true);

    fireEvent.keyDown(region(), { code: 'ArrowLeft', key: 'ArrowLeft' });
    act(() => clock.frames(3, 20));
    fireEvent.keyUp(region(), { code: 'ArrowLeft', key: 'ArrowLeft' });
    expect(workbench.board.memory.peek(0x4000)).toBeLessThan(8);
    fireEvent.click(screen.getByRole('button', { name: /Pause/ }));
  });
});
