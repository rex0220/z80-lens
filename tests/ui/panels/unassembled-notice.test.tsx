import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { App } from '../../../src/ui/App';
import { CpmApp } from '../../../src/ui/CpmApp';
import type { Lang } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import { SOURCE_IN_EDITOR_NOTICE } from '../../../src/ui/url-share';
import type { ShareNotice } from '../../../src/ui/url-share';
import { FakeClock } from '../../helpers/fake-clock';
import { EOF_RECORD, dataRecord } from '../../helpers/intel-hex';
import { assembledProgram } from '../../helpers/loaded-program';

// ソースを載せないまま Run か Step を押したことの知らせ（docs/architecture.md NA-2）。

const PROGRAM = `
        ORG  0x0000
        LD   A,0x7F
        HALT
`;
const EDITED = PROGRAM.replace('0x7F', '0x3C');
const BROKEN = `${PROGRAM}        LD   A,\n`;

const EMPTY_JA =
  'ソースは、まだボードに載っていません。ボードは空なので、何もしない命令（NOP）が動くだけです。先に Assemble を押してください。';
const LOADED_JA =
  'エディタのソースは、まだボードに載っていません。ボードにあるのは、前に載せたプログラムです。このソースを動かすには、先に Assemble を押してください。';
const EMPTY_EN =
  'The source is not on the board yet. The board is empty, so only NOPs (instructions that do nothing) run. Press Assemble first.';
const LOADED_EN =
  'The source in the editor is not on the board yet. The board still has the program loaded earlier. To run this source, press Assemble first.';

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.lang = '';
});

function newWorkbench(clock = new FakeClock(), assembler = createAsm80Adapter()): Workbench {
  return new Workbench({ clock, assembler });
}

/** ソースをエディタに入れただけ（ボードは空）。共有の URL を開いたときと同じ。 */
function renderEmptyBoard(lang: Lang = 'ja', startupNotice?: ShareNotice): Workbench {
  const workbench = newWorkbench();
  workbench.setSource(PROGRAM);
  render(<App workbench={workbench} initialLang={lang} startupNotice={startupNotice} />);
  return workbench;
}

/** プログラムを載せた後。`edited` を渡すと、その後でソースを書き換える。 */
async function renderLoaded(edited?: string, lang: Lang = 'ja'): Promise<Workbench> {
  const workbench = newWorkbench();
  expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
  if (edited !== undefined) {
    workbench.setSource(edited);
  }
  render(<App workbench={workbench} initialLang={lang} />);
  return workbench;
}

function press(name: string): void {
  fireEvent.click(screen.getByRole('button', { name }));
}

function notice(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-unassembled]');
}

function noticeText(): string | undefined {
  return notice()?.querySelector('p')?.textContent ?? undefined;
}

describe('載せていないソースのまま、Run か Step を押したときの知らせ', () => {
  it.each(['Step', '▶ Run'])('ボードが空のとき: %s を押すまでは出さず、押すと出す', (button) => {
    renderEmptyBoard();
    expect(notice()).toBeNull();
    press(button);
    expect(noticeText()).toBe(EMPTY_JA);
    expect(notice()?.dataset['unassembled']).toBe('empty');
  });

  it.each(['Step', '▶ Run'])('前に載せたプログラムがあるとき: %s を押すと、ボードにあるのはそれだと伝える', async (button) => {
    await renderLoaded(EDITED);
    expect(notice()).toBeNull();
    press(button);
    expect(noticeText()).toBe(LOADED_JA);
    expect(notice()?.dataset['unassembled']).toBe('loaded');
  });

  it.each(['Step', '▶ Run'])('%s は止めない。自動でアセンブルもしない。動くのは、ボードにあるもの', async (button) => {
    for (const [loaded, firstBytes] of [
      [false, [0x00]],
      // 書き換える前の LD A,0x7F。
      [true, [0x3E, 0x7F]],
    ] as const) {
      const clock = new FakeClock();
      const assembler = createAsm80Adapter();
      const workbench = newWorkbench(clock, assembler);
      if (loaded) {
        expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
      }
      workbench.setSource(EDITED);
      const { program } = workbench.getSnapshot();
      const assemble = vi.spyOn(assembler, 'assemble');
      render(<App workbench={workbench} initialLang="ja" />);
      press(button);
      expect(notice()).not.toBeNull();
      if (button === 'Step') {
        expect(workbench.getSnapshot().lastStep?.bytes).toEqual(firstBytes);
      } else {
        expect(workbench.getSnapshot().running).toBe(true);
        act(() => {
          // 100 命令/秒なので、1 命令ぶんより少し長く進める。
          clock.frames(1, 15);
        });
        expect(workbench.getSnapshot().totalSteps).toBe(1);
      }
      await act(async () => {
        await Promise.resolve();
      });
      expect(assemble).not.toHaveBeenCalled();
      expect(workbench.getSnapshot().program).toBe(program);
      cleanup();
    }
  });

  it('前のプログラムが HALT で止まっていて、押しても何も動かないときも、文は正しい（動くとは言わない）', async () => {
    const workbench = await renderLoaded();
    press('Step');
    press('Step');
    expect(workbench.getSnapshot().cpu.halted).toBe(true);
    act(() => workbench.setSource(EDITED));
    press('▶ Run');
    expect(workbench.getSnapshot().totalSteps).toBe(2);
    expect(noticeText()).toBe(LOADED_JA);
  });

  it('載せたプログラムが 0 バイトなら（コメントだけ・ORG だけ）、ボードは空と伝える', async () => {
    const workbench = newWorkbench();
    expect((await workbench.loadSource('; nothing\n        ORG  0x8000\n')).status).toBe('loaded');
    workbench.setSource(PROGRAM);
    render(<App workbench={workbench} initialLang="ja" />);
    press('Step');
    expect(workbench.getSnapshot().lastStep?.bytes).toEqual([0x00]);
    expect(noticeText()).toBe(EMPTY_JA);
  });

  it('ボタンと同じ行の入れ物の最後（ボタンのすぐ下）に、横いっぱいに出す。役割は alert', () => {
    renderEmptyBoard();
    press('Step');
    const row = document.querySelector('[data-control="run"]');
    expect(row?.lastElementChild).toBe(notice());
    expect(notice()?.classList.contains('basis-full')).toBe(true);
    expect(screen.getByRole('alert', { name: 'ソースがボードに載っていません' })).toBe(notice());
  });

  it('載っているソースと同じなら、出さない。Pause・Step Back・Reset でも出さない', async () => {
    const workbench = await renderLoaded();
    press('Step');
    press('▶ Run');
    expect(notice()).toBeNull();
    act(() => workbench.setSource(EDITED));
    press('⏸ Pause');
    press('Step Back');
    press('Reset');
    expect(notice()).toBeNull();
  });

  it('エディタもボードも空なら、出さない', () => {
    render(<App workbench={newWorkbench()} initialLang="ja" />);
    press('Step');
    expect(notice()).toBeNull();
  });

  it('Assemble で載ると消え、その後の Step では出さない', async () => {
    const workbench = renderEmptyBoard();
    press('Step');
    expect(notice()).not.toBeNull();
    press('Assemble');
    await waitFor(() => expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(PROGRAM));
    await waitFor(() => expect(notice()).toBeNull());
    press('Step');
    expect(workbench.getSnapshot().lastStep?.bytes).toEqual([0x3E, 0x7F]);
    expect(notice()).toBeNull();
  });

  it('Assemble を待つあいだに書き換えて押したとき: 前のソースが載ったら、消す（ボードの中身が変わった）', async () => {
    const workbench = renderEmptyBoard();
    const assembling = workbench.assemble();
    act(() => workbench.setSource(EDITED));
    press('Step');
    expect(noticeText()).toBe(EMPTY_JA);
    await act(async () => {
      await assembling;
    });
    expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(PROGRAM);
    expect(workbench.getSnapshot().dirty).toBe(true);
    expect(notice()).toBeNull();
    press('Step');
    expect(noticeText()).toBe(LOADED_JA);
  });

  it('Assemble がエラーなら、まだ載っていないので、残る', async () => {
    const workbench = newWorkbench();
    workbench.setSource(BROKEN);
    render(<App workbench={workbench} initialLang="ja" />);
    press('Step');
    press('Assemble');
    await waitFor(() => expect(workbench.getSnapshot().assembleErrors.length).toBeGreaterThan(0));
    expect(noticeText()).toBe(EMPTY_JA);
  });

  it('ソースを書き換えると消える。元に戻しただけでは出し直さず、もう一度押すと出す', () => {
    const workbench = renderEmptyBoard();
    press('Step');
    act(() => workbench.setSource(EDITED));
    expect(notice()).toBeNull();
    act(() => workbench.setSource(PROGRAM));
    expect(notice()).toBeNull();
    press('Step');
    expect(noticeText()).toBe(EMPTY_JA);
  });

  it('閉じると消え、同じソースのあいだは、また押しても出さない。書き換えて押すと、また出す', () => {
    const workbench = renderEmptyBoard();
    press('Step');
    const before = workbench.getSnapshot();
    fireEvent.click(within(notice()!).getByRole('button', { name: '閉じる' }));
    expect(notice()).toBeNull();
    expect(workbench.getSnapshot()).toBe(before);
    press('Step');
    press('▶ Run');
    expect(notice()).toBeNull();
    press('⏸ Pause');
    act(() => workbench.setSource(EDITED));
    press('Step');
    expect(noticeText()).toBe(EMPTY_JA);
  });

  it('閉じた後に書き換えて、元に戻したとき: 戻しただけでは出さず、押すと、また出す', () => {
    const workbench = renderEmptyBoard();
    press('Step');
    press('閉じる');
    act(() => workbench.setSource(EDITED));
    act(() => workbench.setSource(PROGRAM));
    expect(notice()).toBeNull();
    press('Step');
    expect(noticeText()).toBe(EMPTY_JA);
  });

  it('Step を続けて押しても、知らせは 1 つのまま（同じ要素）', () => {
    renderEmptyBoard();
    press('Step');
    const first = notice();
    press('Step');
    press('Step');
    expect(document.querySelectorAll('[data-unassembled]')).toHaveLength(1);
    expect(notice()).toBe(first);
  });

  it('Intel HEX を載せて、ソースの編集に戻っているとき: 押すと出し、HEX の表示に戻すと消える', async () => {
    const workbench = await renderLoaded();
    act(() => {
      expect(workbench.loadHex('a.hex', [dataRecord(0x0000, [0x00, 0x76]), EOF_RECORD].join('\n')).status).toBe('loaded');
    });
    press('Step');
    expect(notice()).toBeNull();
    press('ソースの編集に戻る');
    // HEX を表示しているあいだに押したぶんは、数えない。
    expect(notice()).toBeNull();
    press('Step');
    expect(noticeText()).toBe(LOADED_JA);
    press('Intel HEX を表示');
    expect(notice()).toBeNull();
  });

  it('閉じた後に、Intel HEX の表示とソースの編集を往復しても、同じソースのあいだは出さない', async () => {
    const workbench = await renderLoaded();
    act(() => {
      expect(workbench.loadHex('a.hex', [dataRecord(0x0000, [0x00, 0x00, 0x76]), EOF_RECORD].join('\n')).status).toBe('loaded');
    });
    press('ソースの編集に戻る');
    press('Step');
    press('閉じる');
    press('Intel HEX を表示');
    press('ソースの編集に戻る');
    press('Step');
    expect(notice()).toBeNull();
  });

  it('英語の文。言語を切り替えると、出ている知らせの文も変わる', async () => {
    renderEmptyBoard('en');
    press('Step');
    expect(noticeText()).toBe(EMPTY_EN);
    expect(within(notice()!).getByRole('button', { name: 'Dismiss' })).toBeDefined();
    press('JA');
    expect(noticeText()).toBe(EMPTY_JA);
    cleanup();
    localStorage.clear();
    await renderLoaded(EDITED, 'en');
    press('Step');
    expect(noticeText()).toBe(LOADED_EN);
  });

  it('StrictMode でも、同じように出て、閉じられる', () => {
    const workbench = newWorkbench();
    workbench.setSource(PROGRAM);
    render(
      <StrictMode>
        <App workbench={workbench} initialLang="ja" />
      </StrictMode>,
    );
    press('Step');
    expect(noticeText()).toBe(EMPTY_JA);
    fireEvent.click(within(notice()!).getByRole('button', { name: '閉じる' }));
    expect(notice()).toBeNull();
  });
});

describe('ほかの知らせとモード', () => {
  it('ヘッダーの下の帯（「Assemble を押すと載る」、URL の警告）には触らない', () => {
    renderEmptyBoard('ja', SOURCE_IN_EDITOR_NOTICE);
    press('Step');
    expect(screen.getByRole('note', { name: 'URL のソース' })).toBeDefined();
    expect(noticeText()).toBe(EMPTY_JA);
    cleanup();
    renderEmptyBoard('ja', { kind: 'warning', warnings: ['codeInvalid'], fallbackTitle: undefined });
    press('Step');
    expect(screen.getByRole('alert', { name: 'URL についての警告' })).toBeDefined();
    expect(noticeText()).toBe(EMPTY_JA);
  });

  it('CP/M モードでは出さない', () => {
    const workbench = new Workbench({
      clock: new FakeClock(),
      assembler: createAsm80Adapter(),
      cpm: buildCpmKit(CPM_PARTS),
    });
    render(<CpmApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />);
    press('Step');
    expect(workbench.getSnapshot().totalSteps).toBe(1);
    press('▶ Run');
    expect(notice()).toBeNull();
  });
});
