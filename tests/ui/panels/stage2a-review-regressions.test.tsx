import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Stage 2a の画面の回帰（Codex のレビュー 1 回目。docs/architecture.md S2a-12）。
// 出した知らせとエラーが、その後に一覧・履歴・ソース・言語が変わっても、今の状態と食い違わないこと。

const JA = MESSAGES.ja;
const EN = MESSAGES.en;

/** 0x8000 に書いて止まる。行の番号: 2 が ORG（命令が無い）、3 が LD HL。 */
const PROGRAM = `
        ORG  0x0000
        LD   HL,0x8000
        LD   A,0x2A
        LD   (HL),A
        NOP
        HALT
`;

const WRITE_8000 = { kind: 'memory', access: 'write', start: 0x8000, end: 0x8000 } as const;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

interface Screen {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderApp(source = PROGRAM, lang: Lang = 'ja'): Promise<Screen> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  workbench.setSpeed('max');
  render(<App workbench={workbench} initialLang={lang} />);
  return { workbench, clock };
}

function switchLang(label: 'JA' | 'EN'): void {
  fireEvent.click(screen.getByRole('button', { name: label }));
}

function firstId(workbench: Workbench): number {
  const entry = workbench.getSnapshot().watchpoints[0];
  if (entry === undefined) {
    throw new Error('no watchpoint');
  }
  return entry.id;
}

// --- Watchpoint の一覧 ---

function area(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-watchpoints]');
  if (element === null) {
    throw new Error('no watchpoint list');
  }
  return element;
}

function openList(): void {
  fireEvent.click(within(area()).getByRole('button', { name: /^ウォッチポイント（\d+ \/ 16）$/ }));
}

function addForm(): HTMLElement {
  return within(area()).getByRole('form', { name: JA.watchpointList.addLabel });
}

function field(name: string): HTMLInputElement {
  return within(addForm()).getByRole<HTMLInputElement>('textbox', { name });
}

function type(name: string, value: string): void {
  fireEvent.change(field(name), { target: { value } });
}

function add(): void {
  fireEvent.click(within(addForm()).getByRole('button', { name: JA.watchpointList.add }));
}

function listAlert(): HTMLElement | null {
  return within(area()).queryByRole('alert');
}

// --- メモリのパネル ---

function memoryPanel(lang: Lang = 'ja'): HTMLElement {
  return screen.getByRole('region', { name: MESSAGES[lang].memoryPanel.title });
}

function watchFromMemory(lang: Lang = 'ja'): void {
  const text = MESSAGES[lang].memoryPanel;
  fireEvent.change(within(memoryPanel(lang)).getByRole('textbox', { name: text.address }), {
    target: { value: '8000' },
  });
  fireEvent.click(within(memoryPanel(lang)).getByRole('button', { name: text.watchWrites }));
}

function memoryNotice(lang: Lang = 'ja'): { text: string; result: string | null } {
  const notice = memoryPanel(lang).querySelector('[aria-live="polite"]');
  return { text: notice?.textContent ?? '', result: notice?.getAttribute('data-memory-watch') ?? null };
}

// --- 履歴の検索の欄 ---

function openSearch(): HTMLElement {
  fireEvent.click(screen.getByRole('button', { name: JA.historySearch.toggle }));
  return screen.getByRole('form', { name: JA.historySearch.formLabel });
}

function searchBackward(form: HTMLElement): void {
  fireEvent.click(within(form).getByRole('button', { name: JA.historySearch.backward }));
}

function searchNotice(form: HTMLElement): string {
  return form.querySelector('[data-history="search-notice"]')?.textContent ?? '';
}

describe('メモリのパネルの「書き込みを監視」: 一覧と食い違う知らせを出さない', () => {
  it.each(['ja', 'en'] as const)('%s: 同じ条件が無効なら「もう監視しています」とは言わない', async (lang) => {
    const { workbench, clock } = await renderApp(PROGRAM, lang);
    act(() => {
      workbench.addWatchpoint(WRITE_8000);
      workbench.setWatchpointEnabled(firstId(workbench), false);
    });

    watchFromMemory(lang);
    expect(memoryNotice(lang)).toEqual({
      text: MESSAGES[lang].memoryPanel.watchDisabled('0x8000'),
      result: 'disabled',
    });
    expect(workbench.getSnapshot().watchpoints).toHaveLength(1);

    // 無効のままなので、その書き込みでは止まらない。
    act(() => {
      workbench.run();
      clock.frames(3);
    });
    expect(workbench.getSnapshot().stop?.cause).toBe('halted');
    expect(workbench.board.memory.peek(0x8000)).toBe(0x2A);

    // 一覧で有効にすると、前の知らせは消える。もう一度押すと「もう監視しています」。
    act(() => {
      workbench.setWatchpointEnabled(firstId(workbench), true);
    });
    expect(memoryNotice(lang)).toEqual({ text: '', result: null });
    watchFromMemory(lang);
    expect(memoryNotice(lang)).toEqual({
      text: MESSAGES[lang].memoryPanel.watchDuplicate('0x8000'),
      result: 'duplicate',
    });
  });

  it('足した Watchpoint を一覧から消すと、「監視します」の知らせも消える', async () => {
    const { workbench } = await renderApp();
    watchFromMemory();
    expect(memoryNotice().text).toBe(JA.memoryPanel.watchAdded('0x8000'));

    act(() => {
      workbench.removeWatchpoint(firstId(workbench));
    });
    expect(memoryNotice()).toEqual({ text: '', result: null });
  });
});

describe('Watchpoint の一覧: 足せなかった理由', () => {
  it('出ている理由は、言語を替えると訳し直す（読めない入力・同じもの）', async () => {
    await renderApp();
    openList();
    add();
    expect(listAlert()?.textContent).toBe(JA.watchpoints.draftErrors.start);
    switchLang('EN');
    expect(listAlert()?.textContent).toBe(EN.watchpoints.draftErrors.start);
    switchLang('JA');
    expect(listAlert()?.textContent).toBe(JA.watchpoints.draftErrors.start);

    type(JA.watchpointList.start, '8000');
    add();
    type(JA.watchpointList.start, '8000');
    add();
    expect(listAlert()?.textContent).toBe(JA.watchpointList.duplicate);
    switchLang('EN');
    expect(listAlert()?.textContent).toBe(EN.watchpointList.duplicate);
  });

  it.each([
    { name: '始めが読めない', start: 'XYZ', end: '', invalid: ['start'] },
    { name: '終わりだけが読めない', start: '8000', end: 'GGGG', invalid: ['end'] },
    { name: '前後が逆（FFFF → 0000）', start: 'FFFF', end: '0000', invalid: ['start', 'end'] },
  ])('$name: 誤りのある欄だけに aria-invalid と aria-describedby', async ({ start, end, invalid }) => {
    await renderApp();
    openList();
    type(JA.watchpointList.start, start);
    type(JA.watchpointList.end, end);
    add();
    const alert = listAlert();
    expect(alert).not.toBeNull();
    for (const [key, label] of [
      ['start', JA.watchpointList.start],
      ['end', JA.watchpointList.end],
    ] as const) {
      const input = field(label);
      const expected = invalid.includes(key);
      expect(input.getAttribute('aria-invalid'), key).toBe(expected ? 'true' : 'false');
      expect(input.getAttribute('aria-describedby'), key).toBe(expected ? alert?.id : null);
    }
  });

  it('ポートが読めない: ポートの欄に印を付ける', async () => {
    await renderApp();
    openList();
    fireEvent.change(within(addForm()).getByRole('combobox', { name: JA.watchpointList.kind }), {
      target: { value: 'io' },
    });
    type(JA.watchpointList.port, 'GG');
    add();
    expect(listAlert()?.textContent).toBe(JA.watchpoints.draftErrors.port);
    expect(field(JA.watchpointList.port).getAttribute('aria-invalid')).toBe('true');
    expect(field(JA.watchpointList.port).getAttribute('aria-describedby')).toBe(listAlert()?.id);
  });

  it('同じもの・16 件: 欄には印を付けず、一覧が変わると理由が消える（入力は残す）', async () => {
    const { workbench } = await renderApp();
    openList();
    type(JA.watchpointList.start, '$FFFF');
    add();
    type(JA.watchpointList.start, 'FFFF');
    add();
    expect(listAlert()?.textContent).toBe(JA.watchpointList.duplicate);
    expect(field(JA.watchpointList.start).getAttribute('aria-invalid')).toBe('false');
    expect(field(JA.watchpointList.start).hasAttribute('aria-describedby')).toBe(false);

    act(() => {
      workbench.removeWatchpoint(firstId(workbench));
    });
    expect(listAlert()).toBeNull();
    expect(field(JA.watchpointList.start).value).toBe('FFFF');

    act(() => {
      for (let index = 0; index < 16; index++) {
        workbench.addWatchpoint({ kind: 'memory', access: 'write', start: 0x9000 + index, end: 0x9000 + index });
      }
    });
    add();
    expect(listAlert()?.textContent).toBe(JA.watchpointList.full('16'));
    expect(field(JA.watchpointList.start).getAttribute('aria-invalid')).toBe('false');
    act(() => {
      workbench.removeWatchpoint(firstId(workbench));
    });
    expect(listAlert()).toBeNull();
  });

  it('読めない入力の理由は、一覧が変わっても残る（入力で決まるため）', async () => {
    const { workbench } = await renderApp();
    openList();
    type(JA.watchpointList.start, 'XYZ');
    add();
    act(() => {
      workbench.addWatchpoint(WRITE_8000);
    });
    expect(listAlert()?.textContent).toBe(JA.watchpoints.draftErrors.start);
  });
});

describe('履歴の検索: 知らせとエラーが今の状態と食い違わない', () => {
  it('履歴がいっぱいのまま記録が入れ替わったら、前の「見つかりませんでした」を消す', async () => {
    // LD BC が 1 命令、ループが 4 命令 × 2,500 回。10,001 命令の後の PC は 0x0008。
    const source = `
        ORG  0x0000
        LD   BC,0x09C4
LOOP:   DEC  BC
        LD   A,B
        OR   C
        JR   NZ,LOOP
        NOP
        NOP
        HALT
`;
    const { workbench, clock } = await renderApp(source);
    act(() => {
      workbench.toggleBreakpoint(0x0008);
      workbench.run();
      clock.frames(5);
    });
    const before = workbench.getSnapshot();
    expect(before.cpu.PC).toBe(0x0008);
    expect(before.history).toMatchObject({ length: 10_000, position: 10_000 });

    const form = openSearch();
    fireEvent.change(within(form).getByRole('textbox', { name: JA.historySearch.address }), {
      target: { value: '0008' },
    });
    searchBackward(form);
    expect(searchNotice(form)).toBe(JA.historySearch.notFound);

    act(() => {
      workbench.step();
      workbench.step();
    });
    const after = workbench.getSnapshot();
    // 履歴の写しは同じオブジェクトのまま（位置と長さが変わらない）だが、命令の数が変わった。
    expect(after.history).toBe(before.history);
    expect(after.totalSteps).toBe(before.totalSteps + 2);
    expect(workbench.board.history.find({ kind: 'pc', address: 0x0008 }, 'backward')).toBe(9_999);
    expect(searchNotice(form)).toBe('');
  });

  it('書き換えた後の行の理由は、ソースを元に戻すと消える', async () => {
    const { workbench } = await renderApp();
    act(() => {
      workbench.step();
      workbench.step();
    });
    const form = openSearch();
    act(() => {
      workbench.setSource(`${PROGRAM}; changed\n`);
    });
    fireEvent.change(within(form).getByRole('combobox', { name: JA.historySearch.kind }), {
      target: { value: 'line' },
    });
    const line = within(form).getByRole('textbox', { name: JA.historySearch.line });
    fireEvent.change(line, { target: { value: '3' } });
    searchBackward(form);
    expect(within(form).getByRole('alert').textContent).toBe(JA.historySearch.draftErrors.lineDirty);

    act(() => {
      workbench.setSource(PROGRAM);
    });
    expect(workbench.getSnapshot().dirty).toBe(false);
    expect(within(form).queryByRole('alert')).toBeNull();
    expect(line.getAttribute('aria-invalid')).toBe('false');
  });

  it('命令の無い行の理由は、別のプログラムを載せると消える。番地の読めない理由は残る', async () => {
    const { workbench } = await renderApp();
    // 「前を探す」は位置 2 から押せる。
    act(() => {
      workbench.step();
      workbench.step();
    });
    const form = openSearch();
    fireEvent.change(within(form).getByRole('combobox', { name: JA.historySearch.kind }), {
      target: { value: 'line' },
    });
    fireEvent.change(within(form).getByRole('textbox', { name: JA.historySearch.line }), {
      target: { value: '2' },
    });
    searchBackward(form);
    expect(within(form).getByRole('alert').textContent).toBe(JA.historySearch.draftErrors.lineNoCode);

    await act(async () => {
      await workbench.loadSource(`\n        NOP\n        HALT\n`);
    });
    expect(within(form).queryByRole('alert')).toBeNull();

    fireEvent.change(within(form).getByRole('combobox', { name: JA.historySearch.kind }), {
      target: { value: 'pc' },
    });
    fireEvent.change(within(form).getByRole('textbox', { name: JA.historySearch.address }), {
      target: { value: 'XYZ' },
    });
    act(() => {
      workbench.step();
      workbench.step();
    });
    searchBackward(form);
    expect(within(form).getByRole('alert').textContent).toBe(JA.historySearch.draftErrors.address);
    await act(async () => {
      await workbench.loadSource(PROGRAM);
    });
    expect(within(form).getByRole('alert').textContent).toBe(JA.historySearch.draftErrors.address);
  });
});

describe('止まった理由と一覧の印（Codex の確かめ。指摘なし）', () => {
  it('止まった後に同じ条件を消して足し直しても、新しい行には印を付けない', async () => {
    const { workbench, clock } = await renderApp();
    openList();
    act(() => {
      workbench.addWatchpoint(WRITE_8000);
      workbench.run();
      clock.frames(3);
    });
    const oldId = firstId(workbench);
    expect(workbench.getSnapshot().stop?.watch?.id).toBe(oldId);
    expect(area().querySelector('[data-hit="true"]')).not.toBeNull();

    act(() => {
      workbench.removeWatchpoint(oldId);
      workbench.addWatchpoint(WRITE_8000);
    });
    expect(firstId(workbench)).not.toBe(oldId);
    expect(area().querySelector('[data-hit="true"]')).toBeNull();
  });

  it('命令が自分のバイトを書き換えても、止まった理由は実行したときのバイト列から作る', async () => {
    const { workbench, clock } = await renderApp(`
        ORG  0x8000
        LD   A,0x00
        LD   (0x8002),A
        HALT
`);
    act(() => {
      workbench.addWatchpoint({ kind: 'memory', access: 'write', start: 0x8002, end: 0x8002 });
      workbench.run();
      clock.frames(3);
    });
    const snapshot = workbench.getSnapshot();
    expect(snapshot.stop?.cause).toBe('watchpoint');
    expect(snapshot.cpu.PC).toBe(0x8005);
    expect(workbench.board.memory.peek(0x8002)).toBe(0x00);
    expect(snapshot.stop?.watch?.bytes).toEqual([0x32, 0x02, 0x80]);
    const status = screen.getByRole('status').textContent ?? '';
    expect(status).toContain('LD (0x8002),A');
    expect(status).not.toContain('NOP');
  });
});
