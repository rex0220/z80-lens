import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Watchpoint の一覧と、メモリのパネルからの登録（docs/architecture.md S2a-6 (b)(c)）。
// 操作が Workbench につながり、結果が表示に出ることを確かめる。細かい決まりは tests/ui/model/ で確かめている。

/** 0x8000 に書いてから、ポート 0x10 へ出して止まる。 */
const PROGRAM = `
        ORG  0x0000
        LD   HL,0x8000
        LD   A,0x2A
        LD   (HL),A      ; 0x0005
        OUT  (0x10),A    ; 0x0006
        HALT
`;

afterEach(cleanup);

interface Screen {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderApp(lang: Lang = 'ja'): Promise<Screen> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
  workbench.setSpeed('max');
  render(<App workbench={workbench} initialLang={lang} />);
  return { workbench, clock };
}

function area(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-watchpoints]');
  if (element === null) {
    throw new Error('no watchpoint list');
  }
  return element;
}

function toggle(): HTMLButtonElement {
  // 矢印は読み上げない（aria-hidden）ので、名前は数の文だけ。
  return within(area()).getByRole('button', { name: /^ウォッチポイント（\d+ \/ 16）$/ });
}

function open(): void {
  if (toggle().getAttribute('aria-expanded') !== 'true') {
    fireEvent.click(toggle());
  }
}

function addForm(): HTMLElement {
  return within(area()).getByRole('form', { name: 'ウォッチポイントを足す' });
}

function field(name: string): HTMLInputElement {
  return within(addForm()).getByRole<HTMLInputElement>('textbox', { name });
}

function choose(name: string, value: string): void {
  fireEvent.change(within(addForm()).getByRole('combobox', { name }), { target: { value } });
}

function add(): void {
  fireEvent.click(within(addForm()).getByRole('button', { name: '追加' }));
}

function rows(): string[] {
  return Array.from(area().querySelectorAll('li[data-watchpoint-id]'), (row) =>
    (row.textContent ?? '').replace('消す', '').trim(),
  );
}

function alertText(): string | undefined {
  return within(area()).queryByRole('alert')?.textContent ?? undefined;
}

function memoryPanel(): HTMLElement {
  return screen.getByRole('region', { name: 'メモリ' });
}

function memoryAddress(): HTMLInputElement {
  return within(memoryPanel()).getByRole<HTMLInputElement>('textbox', { name: '番地' });
}

function watchWrites(): void {
  fireEvent.click(within(memoryPanel()).getByRole('button', { name: '書き込みを監視' }));
}

function memoryNotice(): string | undefined {
  return memoryPanel().querySelector('[data-memory-watch]')?.textContent ?? undefined;
}

/** 知らせの枠（いつも置いておく。空のあいだは見えない。role="status" は実行の状態の表示だけが使う）。 */
function memoryNoticeRegion(): HTMLElement {
  const regions = memoryPanel().querySelectorAll<HTMLElement>('[aria-live="polite"]');
  expect(regions).toHaveLength(1);
  expect(within(memoryPanel()).queryByRole('status')).toBeNull();
  const region = regions[0];
  if (region === undefined) {
    throw new Error('no notice region');
  }
  return region;
}

function runToStop({ clock }: Screen): void {
  fireEvent.click(screen.getByRole('button', { name: '▶ Run' }));
  act(() => {
    clock.frames(3);
  });
}

describe('Watchpoint の一覧: 開閉', () => {
  it('閉じていても数が見える。開くと aria-expanded が変わり、一覧が出る', async () => {
    const { workbench } = await renderApp();
    expect(toggle().textContent).toBe('▸ ウォッチポイント（0 / 16）');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().getAttribute('aria-controls')).toBeNull();

    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    const controls = toggle().getAttribute('aria-controls');
    expect(controls).not.toBeNull();
    expect(document.getElementById(controls ?? '')).not.toBeNull();
    expect(area().textContent).toContain('ウォッチポイントはまだありません。下の行から足せます。');

    act(() => {
      workbench.addWatchpoint({ kind: 'interrupt', interrupt: 'INT' });
    });
    expect(toggle().textContent).toBe('▾ ウォッチポイント（1 / 16）');
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(area().querySelector('li')).toBeNull();
    expect(toggle().textContent).toBe('▸ ウォッチポイント（1 / 16）');
  });
});

describe('Watchpoint の一覧: 足す', () => {
  it('メモリ: 番地を入れて足すと、一覧に出て、番地の欄は空に戻る', async () => {
    const { workbench } = await renderApp();
    open();
    fireEvent.change(field('始め'), { target: { value: '8000' } });
    add();
    expect(rows()).toEqual(['書き込み 0x8000']);
    expect(field('始め').value).toBe('');
    expect(workbench.getSnapshot().watchpoints).toHaveLength(1);

    choose('読み書き', 'readwrite');
    fireEvent.change(field('始め'), { target: { value: '0x9000' } });
    fireEvent.change(field('終わり（省略可）'), { target: { value: '$90FF' } });
    fireEvent.submit(addForm()); // 欄で Enter を押したとき
    expect(rows()).toEqual(['書き込み 0x8000', '読み書き 0x9000–0x90FF']);
    expect(toggle().textContent).toBe('▾ ウォッチポイント（2 / 16）');
  });

  it('I/O と割り込み: 種類を変えると、入れる欄が替わる', async () => {
    await renderApp();
    open();
    choose('種類', 'io');
    expect(within(addForm()).queryByRole('textbox', { name: '始め' })).toBeNull();
    choose('向き', 'both');
    fireEvent.change(field('ポート'), { target: { value: '11' } });
    add();
    choose('種類', 'interrupt');
    expect(within(addForm()).queryByRole('textbox')).toBeNull();
    const interrupt = within(addForm()).getByRole<HTMLSelectElement>('combobox', { name: '割り込み' });
    expect(Array.from(interrupt.options, (option) => option.textContent)).toEqual(['INT', 'NMI', 'INT・NMI']);
    choose('割り込み', 'both');
    add();
    expect(rows()).toEqual(['入出力 ポート 0x11', '割り込み INT・NMI']);
  });

  it('読めない入力は、足さずに理由を出す（直すと消える）', async () => {
    const { workbench } = await renderApp();
    open();
    add();
    expect(alertText()).toBe('始めの番地を 16 進で入れてください（0000–FFFF）。');
    expect(field('始め').getAttribute('aria-invalid')).toBe('true');
    const describedBy = field('始め').getAttribute('aria-describedby');
    expect(describedBy === null ? null : document.getElementById(describedBy)?.textContent).toBe(alertText());

    fireEvent.change(field('始め'), { target: { value: '8001' } });
    expect(alertText()).toBeUndefined();
    fireEvent.change(field('終わり（省略可）'), { target: { value: '8000' } });
    add();
    expect(alertText()).toBe('始めの番地が、終わりの番地より後です。');

    choose('種類', 'io');
    fireEvent.change(field('ポート'), { target: { value: '100' } });
    add();
    expect(alertText()).toBe('ポートを 16 進で入れてください（00–FF）。');
    expect(workbench.getSnapshot().watchpoints).toEqual([]);
  });

  it('同じもの・16 件を越えるものは足さずに知らせる', async () => {
    const { workbench } = await renderApp();
    open();
    fireEvent.change(field('始め'), { target: { value: '8000' } });
    add();
    fireEvent.change(field('始め'), { target: { value: '8000' } });
    add();
    expect(alertText()).toBe('同じウォッチポイントが、もう一覧にあります。');

    act(() => {
      for (let index = 1; index < 16; index++) {
        workbench.addWatchpoint({ kind: 'memory', access: 'write', start: 0xA000 + index, end: 0xA000 + index });
      }
    });
    fireEvent.change(field('始め'), { target: { value: 'B000' } });
    add();
    expect(alertText()).toBe('ウォッチポイントは 16 件までです。消してから足してください。');
    expect(rows()).toHaveLength(16);
  });
});

describe('Watchpoint の一覧: 切り替え・消す・当たった印', () => {
  it('チェックボックスで有効と無効を切り替え、消すボタンで消す', async () => {
    const { workbench } = await renderApp();
    open();
    fireEvent.change(field('始め'), { target: { value: '8000' } });
    add();
    const enable = within(area()).getByRole<HTMLInputElement>('checkbox', { name: '有効にする: 書き込み 0x8000' });
    expect(enable.checked).toBe(true);
    fireEvent.click(enable);
    expect(workbench.getSnapshot().watchpoints[0]?.enabled).toBe(false);
    expect(enable.checked).toBe(false);

    fireEvent.click(within(area()).getByRole('button', { name: '消す: 書き込み 0x8000' }));
    expect(rows()).toEqual([]);
    expect(workbench.getSnapshot().watchpoints).toEqual([]);
  });

  it('当たって止まると、その行に印が付き、状態の欄に理由が出る。位置を動かすと消える', async () => {
    const app = await renderApp();
    open();
    choose('種類', 'io');
    fireEvent.change(field('ポート'), { target: { value: '10' } });
    add();
    choose('種類', 'memory');
    fireEvent.change(field('始め'), { target: { value: '8000' } });
    add();
    runToStop(app);

    const hitRows = area().querySelectorAll('li[data-hit="true"]');
    expect(hitRows).toHaveLength(1);
    expect(hitRows[0]?.textContent).toContain('書き込み 0x8000');
    expect(hitRows[0]?.textContent).toContain('当たった');
    expect(screen.getByText('ウォッチポイントで停止: 0x8000 に 0x2A を書き込み（0x0005 の LD (HL),A）')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Step Back' }));
    expect(area().querySelector('li[data-hit]')).toBeNull();
  });

  it('英語の画面', async () => {
    const app = await renderApp('en');
    const englishToggle = within(area()).getByRole('button', { name: 'Watchpoints (0 / 16)' });
    expect(englishToggle.textContent).toBe('▸ Watchpoints (0 / 16)');
    fireEvent.click(englishToggle);
    const form = within(area()).getByRole('form', { name: 'Add a watchpoint' });
    fireEvent.change(within(form).getByRole('textbox', { name: 'Start' }), { target: { value: '8000' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add' }));
    expect(area().querySelector('li')?.textContent).toContain('Write 0x8000');
    runToStop(app);
    expect(area().querySelector('li[data-hit="true"]')?.textContent).toContain('Hit');
    expect(screen.getByText('Stopped at a watchpoint: wrote 0x2A to 0x8000 (LD (HL),A at 0x0005)')).toBeDefined();
  });
});

describe('メモリのパネルの「書き込みを監視」', () => {
  it('番地の欄の番地に、書き込みの Watchpoint を足して知らせる。同じものは断る', async () => {
    const { workbench } = await renderApp();
    // 知らせの枠は、知らせる前からある（同じ要素の中身が変わる）。空のあいだは見えない。
    const region = memoryNoticeRegion();
    expect(region.textContent).toBe('');
    expect(region.className).toBe('sr-only');
    fireEvent.change(memoryAddress(), { target: { value: '0x8000' } });
    watchWrites();
    expect(memoryNoticeRegion()).toBe(region);
    expect(region.className).not.toContain('sr-only');
    expect(memoryNotice()).toBe('0x8000 への書き込みを監視します。');
    expect(workbench.getSnapshot().watchpoints.map(({ target }) => target)).toEqual([
      { kind: 'memory', access: 'write', start: 0x8000, end: 0x8000 },
    ]);
    expect(toggle().textContent).toBe('▸ ウォッチポイント（1 / 16）');

    watchWrites();
    expect(memoryNotice()).toBe('0x8000 への書き込みは、もう監視しています。');

    // 番地を打ち直すと、知らせは消える。
    fireEvent.change(memoryAddress(), { target: { value: '9000' } });
    expect(memoryNotice()).toBeUndefined();
    expect(memoryNoticeRegion()).toBe(region);
    expect(region.textContent).toBe('');
  });

  it('欄が空なら、表示の先頭の番地', async () => {
    const { workbench } = await renderApp();
    watchWrites();
    expect(memoryNotice()).toBe('0x0000 への書き込みを監視します。');
    expect(workbench.getSnapshot().watchpoints[0]?.target).toEqual({
      kind: 'memory',
      access: 'write',
      start: 0x0000,
      end: 0x0000,
    });
  });

  it('読めない番地なら足さず（Workbench を呼ばない）、番地の誤りを出す', async () => {
    const { workbench } = await renderApp();
    const addWatchpoint = vi.spyOn(workbench, 'addWatchpoint');
    fireEvent.change(memoryAddress(), { target: { value: 'xyz' } });
    watchWrites();
    expect(within(memoryPanel()).getByRole('alert').textContent).toBe(
      '番地は 16 進数（0000〜FFFF）で入力してください。',
    );
    expect(memoryNotice()).toBeUndefined();
    expect(addWatchpoint).not.toHaveBeenCalled();
    expect(workbench.getSnapshot().watchpoints).toEqual([]);
  });

  it('16 件あれば、足さずに知らせる', async () => {
    const { workbench } = await renderApp();
    act(() => {
      for (let index = 0; index < 16; index++) {
        workbench.addWatchpoint({ kind: 'memory', access: 'read', start: 0xA000 + index, end: 0xA000 + index });
      }
    });
    fireEvent.change(memoryAddress(), { target: { value: '8000' } });
    watchWrites();
    expect(memoryNotice()).toBe('ウォッチポイントは 16 件までです。消してから足してください。');
    expect(workbench.getSnapshot().watchpoints).toHaveLength(16);
  });

  it('足した Watchpoint で、Run が止まる', async () => {
    const app = await renderApp();
    fireEvent.change(memoryAddress(), { target: { value: '8000' } });
    watchWrites();
    runToStop(app);
    expect(app.workbench.getSnapshot().stop?.cause).toBe('watchpoint');
    expect(app.workbench.getSnapshot().cpu.PC).toBe(0x0006);
  });
});
