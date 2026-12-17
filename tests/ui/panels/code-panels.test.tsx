import { EditorView, runScopeHandlers } from '@codemirror/view';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { TINY_BASIC } from '../../../src/roms/basic';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { SAMPLE_PROGRAMS } from '../../../src/roms/samples';
import { App } from '../../../src/ui/App';
import { errorLinesIn, gutterMarkersIn } from '../../../src/ui/editor/marks';
import { SPEED_OPTIONS } from '../../../src/ui/model/run-scheduler';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { assembledProgram } from '../../helpers/loaded-program';

// コードのパネル（ソース、逆アセンブル、サンプルの選択）の煙テスト。
// 操作が Workbench につながり、結果が表示に出ることを確かめる。
// 細かいロジックは tests/ui/model/ と tests/ui/editor/ で、見た目は実際のブラウザで確かめる。

// 行番号: 1 空行、2 ORG、3 XOR A、4 INC A、5 OUT、6 JR、7 DB
const PROGRAM = `
        ORG  0x0000
START:  XOR  A
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
TABLE:  DB   1,2,3,4,5,6
`;

/** 3 行目の命令が書きかけで、アセンブルできない。 */
const BROKEN = '        ORG  0x0000\n        NOP\n        LD   A,\n';

/** 2 バイトの命令が 600 個（1200 バイト）。逆アセンブルは PC の周辺の 1024 バイト（512 行）に絞られる。 */
const LARGE_PROGRAM = `        ORG  0x0000\n${'        LD   A,0x12\n'.repeat(600)}`;

afterEach(() => {
  cleanup();
  // テストで決めた枠の高さを、元（テスト環境ではいつも 0）に戻す。
  if (originalClientHeight !== undefined) {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight);
    originalClientHeight = undefined;
  }
});

let originalClientHeight: PropertyDescriptor | undefined;

/** 枠の高さ（`clientHeight`）が、この値に測れることにする。 */
function fakeClientHeight(height: number): void {
  originalClientHeight ??= Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  if (originalClientHeight === undefined) {
    throw new Error('clientHeight is not defined on HTMLElement.prototype');
  }
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => height,
  });
}

interface Screen {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderApp(source?: string): Promise<Screen> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  if (source !== undefined) {
    expect((await workbench.loadSource(source)).status).toBe('loaded');
  }
  render(<App workbench={workbench} initialLang="ja" />);
  return { workbench, clock };
}

function click(name: RegExp | string): void {
  fireEvent.click(screen.getByRole('button', { name }));
}

function editorView(): EditorView {
  const host = document.querySelector<HTMLElement>('.z80-editor');
  const view = host === null ? null : EditorView.findFromDOM(host);
  if (view === null) {
    throw new Error('The source editor is not mounted');
  }
  return view;
}

function editorText(): string {
  return editorView().state.doc.toString();
}

/** 利用者の入力のかわりに、エディタの文書を書き換える。 */
function replaceEditorText(text: string): void {
  const view = editorView();
  act(() => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  });
}

function appendToEditor(text: string): void {
  const view = editorView();
  act(() => {
    view.dispatch({ changes: { from: view.state.doc.length, insert: text } });
  });
}

/** エディタで、実行中の行として強調されている行の文字。 */
function currentSourceLines(): string[] {
  return Array.from(document.querySelectorAll('.cm-z80-current-line'), (line) => line.textContent ?? '');
}

function sourceState(): { state: string | null; text: string } {
  const badge = document.querySelector('[data-source-state]');
  return { state: badge?.getAttribute('data-source-state') ?? null, text: badge?.textContent ?? '' };
}

/** 読み上げ専用の文字（sr-only）を除いた、目に見える文字。 */
function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('.sr-only')) {
    hidden.remove();
  }
  return copy.textContent ?? '';
}

/** 逆アセンブルの行を「番地 バイト 命令 行」の形で並べる。 */
function disassemblyRows(): string[] {
  return Array.from(document.querySelectorAll('tr[data-address]'), (row) => {
    const address = row.getAttribute('data-address') ?? '';
    const cells = Array.from(row.querySelectorAll('td'), visibleText);
    // cells: [ブレークポイント, 実行位置, バイト, 命令, 行]
    return [address, cells[2], cells[3], cells[4]].join('|');
  });
}

/** 逆アセンブルの、描いた命令やデータの行の、読み上げ用の行の番号（`aria-rowindex`）。 */
function disassemblyRowIndexes(): (string | null)[] {
  return Array.from(document.querySelectorAll('tr[data-address]'), (row) => row.getAttribute('aria-rowindex'));
}

/** 逆アセンブルの表をスクロールする枠。 */
function disassemblyFrame(): HTMLElement {
  const frame = screen.getByRole('region', { name: '逆アセンブル' }).querySelector('table')?.parentElement;
  if (frame === null || frame === undefined) {
    throw new Error('The disassembly table is not mounted');
  }
  return frame;
}

/** 逆アセンブルの表で、描いていない行のぶんの高さを持つ行の高さ。 */
function disassemblySpacers(): string[] {
  return Array.from(
    disassemblyFrame().querySelectorAll<HTMLElement>('tbody tr[aria-hidden="true"]:not([data-gap])'),
    (row) => row.style.height,
  );
}

function currentAddresses(): string[] {
  return Array.from(
    document.querySelectorAll('tr[data-current="true"]'),
    (row) => row.getAttribute('data-address') ?? '',
  );
}

function breakpointButton(address: string): HTMLButtonElement {
  return screen.getByRole('button', { name: `0x${address} のブレークポイント` });
}

function pressedBreakpoints(): string[] {
  return Array.from(
    document.querySelectorAll('tr[data-address] button[aria-pressed="true"]'),
    (button) => button.closest('tr')?.getAttribute('data-address') ?? '',
  );
}

function sampleSelect(): HTMLSelectElement {
  return screen.getByRole<HTMLSelectElement>('combobox', { name: 'サンプル' });
}

function speedSelect(): HTMLSelectElement {
  return screen.getByRole<HTMLSelectElement>('combobox', { name: '速度' });
}

function sample(index: number) {
  const found = SAMPLE_PROGRAMS[index];
  if (found === undefined) {
    throw new Error(`No sample at ${index}`);
  }
  return found;
}

describe('ソースのパネル', () => {
  it('載せたプログラムのソースを、エディタに表示する', async () => {
    await renderApp(PROGRAM);
    expect(editorText()).toBe(PROGRAM);
    expect(sourceState()).toEqual({ state: 'clean', text: 'ボードに反映済み' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('エディタの外から読み込んだソースがアセンブルできなくても、そのソースを表示する', async () => {
    const { workbench } = await renderApp(PROGRAM);
    await act(async () => {
      expect((await workbench.loadSource(BROKEN)).status).toBe('failed');
    });
    expect(editorText()).toBe(BROKEN);
    expect(sourceState().state).toBe('dirty');
    expect(screen.getByRole('alert').textContent).toContain('アセンブルエラー: 1 件');
    expect(errorLinesIn(editorView().state)).toEqual([3]);
  });

  it('StrictMode（開発時の二重実行）でも、エディタは 1 つだけで、内容と印が入る', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
    render(
      <StrictMode>
        <App workbench={workbench} initialLang="ja" />
      </StrictMode>,
    );
    expect(document.querySelectorAll('.cm-editor')).toHaveLength(1);
    expect(editorText()).toBe(PROGRAM);
    expect(currentSourceLines()).toEqual(['START:  XOR  A']);
    appendToEditor('; memo\n');
    expect(workbench.getSnapshot().source).toBe(`${PROGRAM}; memo\n`);
  });

  it('何も載せていなければ、エディタは空で、状態の表示も無い', async () => {
    await renderApp();
    expect(editorText()).toBe('');
    expect(sourceState()).toEqual({ state: 'clean', text: '' });
    expect(currentSourceLines()).toEqual([]);
  });

  it('次に実行する行を強調し、Step のたびに動く', async () => {
    await renderApp(PROGRAM);
    expect(currentSourceLines()).toEqual(['START:  XOR  A']);
    click('Step');
    expect(currentSourceLines()).toEqual(['LOOP:   INC  A']);
    click('Step');
    click('Step');
    expect(currentSourceLines()).toEqual(['        JR   LOOP']);
    click('Step');
    expect(currentSourceLines()).toEqual(['LOOP:   INC  A']);
  });

  it('連続実行中も、フレームごとに強調が動く', async () => {
    const { clock } = await renderApp(PROGRAM);
    click(/Run/);
    act(() => {
      clock.frame();
    });
    expect(currentSourceLines()).toEqual(['LOOP:   INC  A']);
    act(() => {
      // 100 inst/s で 20 ミリ秒: 2 命令。
      clock.frame(20);
    });
    expect(currentSourceLines()).toEqual(['        JR   LOOP']);
  });

  it('エディタで編集すると、Workbench に伝わり、未反映の変更として表示する', async () => {
    const { workbench } = await renderApp(PROGRAM);
    appendToEditor('        NOP\n');
    expect(workbench.getSnapshot().source).toBe(`${PROGRAM}        NOP\n`);
    expect(workbench.getSnapshot().dirty).toBe(true);
    expect(sourceState()).toEqual({ state: 'dirty', text: '● 未反映の変更あり' });
    // ボードのプログラムは変わっていない。
    expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(PROGRAM);
  });

  it('未反映の変更があるあいだは、ソースの実行中の行とブレークポイントの印を出さない', async () => {
    const { workbench } = await renderApp(PROGRAM);
    act(() => {
      workbench.toggleBreakpointAtLine(5);
    });
    expect(gutterMarkersIn(editorView().state)).toContainEqual([5, true]);

    appendToEditor('; memo\n');
    expect(currentSourceLines()).toEqual([]);
    expect(gutterMarkersIn(editorView().state)).toEqual([]);
    // 逆アセンブルの側は、メモリの内容のままなので出し続ける。
    expect(currentAddresses()).toEqual(['0000']);
    expect(pressedBreakpoints()).toEqual(['0002']);
  });

  it('編集を元に戻すと、印がまた出る', async () => {
    await renderApp(PROGRAM);
    appendToEditor('; memo\n');
    expect(currentSourceLines()).toEqual([]);
    replaceEditorText(PROGRAM);
    expect(sourceState().state).toBe('clean');
    expect(currentSourceLines()).toEqual(['START:  XOR  A']);
  });

  it('Assemble で、編集した内容をボードに載せる', async () => {
    const { workbench } = await renderApp(PROGRAM);
    click('Step');
    const edited = '        ORG  0x0000\n        HALT\n';
    replaceEditorText(edited);
    click('Assemble');
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(edited);
    });
    expect(sourceState()).toEqual({ state: 'clean', text: 'ボードに反映済み' });
    expect(disassemblyRows()).toEqual(['0000|76|HALT|2']);
    expect(currentSourceLines()).toEqual(['        HALT']);
    // 載せ直すと、累計は 0 に戻る。
    expect(screen.getByText('0 命令・0 T ステート')).toBeDefined();
  });

  it('エラーがあれば、行番号とメッセージを表示し、その行に印を付ける', async () => {
    const { workbench } = await renderApp(PROGRAM);
    replaceEditorText(BROKEN);
    click('Assemble');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('アセンブルエラー: 1 件');
    expect(within(alert).getByRole('button', { name: '行 3' })).toBeDefined();
    expect(workbench.getSnapshot().assembleErrors).toHaveLength(1);
    expect(alert.textContent).toContain(workbench.getSnapshot().assembleErrors[0]?.message);
    expect(errorLinesIn(editorView().state)).toEqual([3]);
    const marked = Array.from(document.querySelectorAll('.cm-z80-error-line'), (line) => line.textContent);
    expect(marked).toEqual(['        LD   A,']);
  });

  it('エラーのときは、ボードのプログラムを変えない', async () => {
    const { workbench } = await renderApp(PROGRAM);
    const before = disassemblyRows();
    replaceEditorText(BROKEN);
    click('Assemble');
    await screen.findByRole('alert');
    expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(PROGRAM);
    expect(disassemblyRows()).toEqual(before);
    expect(sourceState().state).toBe('dirty');
    expect(editorText()).toBe(BROKEN);
  });

  it('エラーを直して Assemble すると、エラーの表示と印が消える', async () => {
    await renderApp(PROGRAM);
    replaceEditorText(BROKEN);
    click('Assemble');
    await screen.findByRole('alert');

    replaceEditorText('        ORG  0x0000\n        NOP\n        LD   A,1\n');
    // 編集しただけでは、最後のアセンブルのエラーを出したままにする。
    expect(screen.queryByRole('alert')).not.toBeNull();
    click('Assemble');
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(errorLinesIn(editorView().state)).toEqual([]);
    expect(document.querySelectorAll('.cm-z80-error-line')).toHaveLength(0);
    expect(sourceState().state).toBe('clean');
  });

  it('エラーの印は、編集に合わせて文と一緒に動く（Step しても戻らない）', async () => {
    await renderApp(PROGRAM);
    replaceEditorText(BROKEN);
    click('Assemble');
    await screen.findByRole('alert');
    const view = editorView();
    act(() => {
      view.dispatch({ changes: { from: 0, insert: '; comment\n' } });
    });
    expect(errorLinesIn(view.state)).toEqual([4]);
    click('Step');
    expect(errorLinesIn(view.state)).toEqual([4]);
  });

  it('エラーの「行 N」を押すと、エディタのカーソルがその行へ移る', async () => {
    await renderApp(PROGRAM);
    replaceEditorText(BROKEN);
    click('Assemble');
    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: '行 3' }));
    const { state } = editorView();
    expect(state.doc.lineAt(state.selection.main.head).number).toBe(3);
  });

  it('エディタの Ctrl+Enter（macOS は Cmd+Enter）でもアセンブルできる', async () => {
    const { workbench } = await renderApp(PROGRAM);
    const edited = '        ORG  0x0000\n        HALT\n';
    replaceEditorText(edited);
    const view = editorView();
    act(() => {
      runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }), 'editor');
      runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Enter', metaKey: true }), 'editor');
    });
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(edited);
    });
    expect(editorText()).toBe(edited);
  });

  it('エディタの F9 で、カーソルのある行にブレークポイントを置き、もう一度で外す', async () => {
    const { workbench } = await renderApp(PROGRAM);
    const view = editorView();
    const press = (): void => {
      act(() => {
        runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'F9' }), 'editor');
      });
    };
    act(() => {
      view.dispatch({ selection: { anchor: view.state.doc.line(5).from } });
    });
    press();
    expect(Array.from(workbench.getSnapshot().breakpoints)).toEqual([0x0002]);
    expect(gutterMarkersIn(view.state)).toContainEqual([5, true]);
    expect(pressedBreakpoints()).toEqual(['0002']);
    press();
    expect(workbench.getSnapshot().breakpoints.size).toBe(0);
    expect(gutterMarkersIn(view.state)).toContainEqual([5, false]);
  });

  it('命令の無い行では、F9 を押しても置かれない', async () => {
    const { workbench } = await renderApp(PROGRAM);
    const view = editorView();
    act(() => {
      view.dispatch({ selection: { anchor: view.state.doc.line(7).from } });
      runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'F9' }), 'editor');
    });
    expect(workbench.getSnapshot().breakpoints.size).toBe(0);
  });

  it('ブレークポイントを置ける行（命令の行）だけに、印の場所を用意する', async () => {
    await renderApp(PROGRAM);
    expect(gutterMarkersIn(editorView().state)).toEqual([
      [3, false],
      [4, false],
      [5, false],
      [6, false],
    ]);
  });
});

describe('逆アセンブルのパネル', () => {
  it('プログラムを、番地・バイト・命令・ソースの行で表示する', async () => {
    await renderApp(PROGRAM);
    expect(disassemblyRows()).toEqual([
      '0000|AF|XOR A|3',
      '0001|3C|INC A|4',
      '0002|D3 10|OUT (0x10),A|5',
      '0004|18 FB|JR 0x0001|6',
      '0006|01 02 03 04 …|DB 0x01,0x02,0x03,0x04,0x05,0x06|7',
    ]);
  });

  it('長いデータの行は、バイトを途中まで表示し、全部はツールチップに出す', async () => {
    await renderApp(PROGRAM);
    const cells = document.querySelectorAll('tr[data-address="0006"] td');
    expect(cells[2]?.getAttribute('title')).toBe('01 02 03 04 05 06');
    const short = document.querySelectorAll('tr[data-address="0002"] td');
    expect(short[2]?.getAttribute('title')).toBeNull();
  });

  it('次に実行する行を強調し、Step のたびに動く', async () => {
    await renderApp(PROGRAM);
    expect(currentAddresses()).toEqual(['0000']);
    expect(document.querySelector('tr[data-address="0000"]')?.getAttribute('aria-current')).toBe('true');
    click('Step');
    expect(currentAddresses()).toEqual(['0001']);
    expect(document.querySelector('tr[data-address="0000"]')?.getAttribute('aria-current')).toBeNull();
    click('Step');
    click('Step');
    expect(currentAddresses()).toEqual(['0004']);
    click('Step');
    expect(currentAddresses()).toEqual(['0001']);
  });

  it('ソースの強調と同じ命令を指す', async () => {
    await renderApp(PROGRAM);
    click('Step');
    click('Step');
    expect(currentAddresses()).toEqual(['0002']);
    expect(currentSourceLines()).toEqual(['        OUT  (0x10),A']);
    const row = document.querySelector('tr[data-current="true"]');
    expect(row?.querySelectorAll('td')[4]?.textContent).toBe('5');
  });

  it('行の左端を押すと、その番地にブレークポイントを置き、もう一度で外す', async () => {
    const { workbench } = await renderApp(PROGRAM);
    expect(breakpointButton('0004').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(breakpointButton('0004'));
    expect(breakpointButton('0004').getAttribute('aria-pressed')).toBe('true');
    expect(Array.from(workbench.getSnapshot().breakpoints)).toEqual([0x0004]);
    expect(pressedBreakpoints()).toEqual(['0004']);

    fireEvent.click(breakpointButton('0004'));
    expect(breakpointButton('0004').getAttribute('aria-pressed')).toBe('false');
    expect(workbench.getSnapshot().breakpoints.size).toBe(0);
  });

  it('逆アセンブルで置いたブレークポイントが、ソースの行にも出る', async () => {
    await renderApp(PROGRAM);
    fireEvent.click(breakpointButton('0004'));
    expect(gutterMarkersIn(editorView().state)).toContainEqual([6, true]);
  });

  it('データの行にも置ける（番地単位）。ソースの行には出ない', async () => {
    const { workbench } = await renderApp(PROGRAM);
    fireEvent.click(breakpointButton('0006'));
    expect(Array.from(workbench.getSnapshot().breakpoints)).toEqual([0x0006]);
    expect(gutterMarkersIn(editorView().state).filter(([, active]) => active)).toEqual([]);
  });

  it('Run すると、ブレークポイントで止まり、その行が次に実行する行になる', async () => {
    const { clock } = await renderApp(PROGRAM);
    fireEvent.click(breakpointButton('0004'));
    click(/Run/);
    act(() => {
      clock.frame();
      clock.frame(100);
    });
    expect(screen.getByRole('status').textContent).toBe('ブレークポイントで停止（0x0004）');
    expect(currentAddresses()).toEqual(['0004']);
    expect(currentSourceLines()).toEqual(['        JR   LOOP']);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Run/ }).disabled).toBe(false);
  });

  it('未反映の変更があっても、番地単位のブレークポイントは使える', async () => {
    const { workbench } = await renderApp(PROGRAM);
    appendToEditor('; memo\n');
    fireEvent.click(breakpointButton('0001'));
    expect(Array.from(workbench.getSnapshot().breakpoints)).toEqual([0x0001]);
    expect(pressedBreakpoints()).toEqual(['0001']);
  });

  it('PC がプログラムの外へ出たら、その場所を別のまとまりで表示する', async () => {
    await renderApp('        ORG  0x0000\n        JP   0x4000\n');
    expect(document.querySelectorAll('tr[data-gap]')).toHaveLength(0);
    click('Step');
    expect(currentAddresses()).toEqual(['4000']);
    expect(document.querySelectorAll('tr[data-gap]')).toHaveLength(1);
    // 区切りの行も、ほかの行と同じ高さで、読み上げない。
    const gap = document.querySelector<HTMLElement>('tr[data-gap]');
    expect(gap?.style.height).toBe('24px');
    expect(gap?.getAttribute('aria-hidden')).toBe('true');
    expect(disassemblyRows()[0]).toBe('0000|C3 00 40|JP 0x4000|2');
    expect(disassemblyRows()[1]).toBe('4000|00|NOP|');
    // 読み上げ用の行の番号は、区切りの行を数えずに続く。
    expect(gap?.hasAttribute('aria-rowindex')).toBe(false);
    expect(disassemblyRowIndexes().slice(0, 2)).toEqual(['2', '3']);
  });

  it('次に実行する行には、読み上げ用の説明も付ける（色と記号だけに頼らない）', async () => {
    await renderApp(PROGRAM);
    const current = document.querySelector('tr[data-current="true"]');
    expect(current?.textContent).toContain('（次に実行する命令）');
    expect(current?.textContent).toContain('▶');
    const other = document.querySelector('tr[data-address="0001"]');
    expect(other?.textContent).not.toContain('（次に実行する命令）');
    expect(other?.textContent).not.toContain('▶');
  });

  it('未実装の命令は、DB として表示し、未実装と分かるようにする', async () => {
    // IN F,(C)（ED 70）は、アセンブラは組み立てるが、マニュアルに無いので実装しない命令
    await renderApp('        ORG  0x0000\n        IN F,(C)\n');
    const row = document.querySelector('tr[data-address="0000"]');
    expect(row?.getAttribute('data-kind')).toBe('unimplemented');
    expect(row?.textContent).toContain('DB 0xED,0x70');
    expect(row?.textContent).toContain('未実装');
  });

  it('大きなプログラムでは、PC の周辺だけを表示していることを示す', async () => {
    await renderApp(LARGE_PROGRAM);
    const panel = screen.getByRole('region', { name: '逆アセンブル' });
    expect(within(panel).getByText('PC の周辺だけを表示')).toBeDefined();
    // 1024 バイトぶん（2 バイトの命令が 512 行）。表には全体の行数を伝える。
    expect(within(panel).getByRole('table').getAttribute('aria-rowcount')).toBe('513');
  });

  describe('見えている行だけを描く', () => {
    it('描いていない行のぶんは、高さだけを持つ行で埋める', async () => {
      await renderApp(LARGE_PROGRAM);
      // 枠の高さが測れないので 40 行が見えているとみなし、後ろの余分 8 行と合わせて 48 行を描く。
      expect(disassemblyRows()).toHaveLength(48);
      expect(disassemblyRows()[0]).toBe('0000|3E 12|LD A,0x12|2');
      expect(disassemblySpacers()).toEqual([`${(512 - 48) * 24}px`]);
      // 範囲の計算と合うよう、描いた行はどれも同じ高さ。
      const heights = Array.from(document.querySelectorAll<HTMLElement>('tr[data-address]'), (row) => row.style.height);
      expect(new Set(heights)).toEqual(new Set(['24px']));
    });

    it('枠をスクロールすると、その位置の行を描く', async () => {
      await renderApp(LARGE_PROGRAM);
      const frame = disassemblyFrame();
      frame.scrollTop = 200 * 24;
      fireEvent.scroll(frame);
      // 200 行目（0x0190）がいちばん上。前の余分の 8 行を含む。
      expect(disassemblyRows()[0]).toBe('0180|3E 12|LD A,0x12|194');
      expect(disassemblyRows()).toHaveLength(8 + 40 + 8);
      expect(disassemblySpacers()).toEqual([`${192 * 24}px`, `${(512 - 248) * 24}px`]);
    });

    it('次に実行する行が枠の外に出たら、その行までスクロールして描く', async () => {
      fakeClientHeight(10 * 24);
      // 0x0000 の JP で、ずっと後ろの 0x0301 へ飛ぶ。
      await renderApp(`        ORG  0x0000\n        JP   0x0301\n${'        LD   A,0x12\n'.repeat(600)}`);
      expect(disassemblyFrame().scrollTop).toBe(0);
      click('Step');
      expect(currentAddresses()).toEqual(['0301']);
      // 範囲は 0x0201 から（PC の 256 バイト手前）。PC の行は 128 行目で、その下に 1 行の余白を取る。
      expect(disassemblyFrame().scrollTop).toBe((128 + 2) * 24 - 10 * 24);
      // 見えている 11 行と、その前後の余分 8 行ずつ（120 − 8 = 112 行目から）。
      expect(disassemblyRows()).toHaveLength(8 + 11 + 8);
      expect(disassemblyRows()[0]?.startsWith('02E1|')).toBe(true);
      // 次の命令でも PC の行は見えているので、動かさない。
      click('Step');
      expect(currentAddresses()).toEqual(['0303']);
      expect(disassemblyFrame().scrollTop).toBe((128 + 2) * 24 - 10 * 24);
      // 戻って PC の行が枠より上になったら、上へスクロールする（範囲は 0x0000 からに戻る）。
      click('Step Back');
      click('Step Back');
      expect(currentAddresses()).toEqual(['0000']);
      expect(Math.max(disassemblyFrame().scrollTop, 0)).toBe(0);
    });

    it('描いた行それぞれに、表の中での行の番号を付ける（読み上げで位置が分かるように）', async () => {
      await renderApp(LARGE_PROGRAM);
      const table = disassemblyFrame().querySelector('table');
      expect(table?.getAttribute('aria-rowcount')).toBe('513');
      expect(table?.querySelector('thead tr')?.getAttribute('aria-rowindex')).toBe('1');
      expect(disassemblyRowIndexes().slice(0, 3)).toEqual(['2', '3', '4']);
      const frame = disassemblyFrame();
      frame.scrollTop = 200 * 24;
      fireEvent.scroll(frame);
      // 描いた最初の行は 192 行目（0 始まり）で、見出しの次から数えて 194 番。最後は 56 行後。
      const indexes = disassemblyRowIndexes();
      expect(indexes).toHaveLength(56);
      expect(indexes[0]).toBe('194');
      expect(indexes.at(-1)).toBe(String(194 + 55));
      // スペーサーの行には付けない。
      const spacers = frame.querySelectorAll('tbody tr[aria-hidden="true"]:not([data-gap])');
      expect(spacers).toHaveLength(2);
      for (const spacer of spacers) {
        expect(spacer.hasAttribute('aria-rowindex')).toBe(false);
      }
    });

    it('スクロールだけでは、逆アセンブルを作り直さない（メモリを読み直さない）', async () => {
      const { workbench } = await renderApp(LARGE_PROGRAM);
      const peek = vi.spyOn(workbench.board.memory, 'peek');
      try {
        const frame = disassemblyFrame();
        frame.scrollTop = 200 * 24;
        fireEvent.scroll(frame);
        expect(disassemblyRows()[0]).toBe('0180|3E 12|LD A,0x12|194');
        expect(peek).not.toHaveBeenCalled();
        // スナップショットが変われば、作り直す。
        click('Step');
        expect(peek).toHaveBeenCalled();
      } finally {
        peek.mockRestore();
      }
    });
  });

  it('小さなプログラムでは、その表示を出さない', async () => {
    await renderApp(PROGRAM);
    expect(screen.queryByText('PC の周辺だけを表示')).toBeNull();
  });

  it('何も載せていなくても、PC からのメモリを表示する', async () => {
    await renderApp();
    expect(disassemblyRows()).toHaveLength(32);
    expect(disassemblyRows()[0]).toBe('0000|00|NOP|');
    expect(currentAddresses()).toEqual(['0000']);
  });
});

describe('サンプルの選択', () => {
  it('サンプルの一覧を決めた順に並べ、最後に BASIC を置く', async () => {
    await renderApp();
    const options = within(sampleSelect()).getAllByRole<HTMLOptionElement>('option');
    expect(options.map((option) => option.value)).toEqual(['', ...PRESET_PROGRAMS.map(({ id }) => id)]);
    expect(options.slice(1).map((option) => option.textContent)).toEqual(
      PRESET_PROGRAMS.map(({ title }) => title.ja),
    );
    expect(options.at(-1)?.value).toBe(TINY_BASIC.id);
  });

  it('勧める速度は、どれも速度の選択肢にある', () => {
    const ids = SPEED_OPTIONS.map(({ id }) => id);
    for (const { recommendedSpeedId } of PRESET_PROGRAMS) {
      if (recommendedSpeedId !== undefined) {
        expect(ids).toContain(recommendedSpeedId);
      }
    }
  });

  it('BASIC を選ぶと、速度を勧める速度（4 MHz）にして読み込む', async () => {
    const { workbench } = await renderApp(sample(0).source);
    expect(speedSelect().value).toBe('100');
    fireEvent.change(sampleSelect(), { target: { value: TINY_BASIC.id } });
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(TINY_BASIC.source);
    });
    expect(speedSelect().value).toBe('4mhz');
    expect(sampleSelect().value).toBe(TINY_BASIC.id);
    expect(sourceState().state).toBe('clean');
  });

  it('速度を勧めないサンプルを選んでも、速度は変えない', async () => {
    const { workbench } = await renderApp(TINY_BASIC.source);
    fireEvent.change(speedSelect(), { target: { value: '10k' } });
    fireEvent.change(sampleSelect(), { target: { value: sample(1).id } });
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(sample(1).source);
    });
    expect(speedSelect().value).toBe('10k');
  });

  it('確かめて「やめる」なら、速度も変えない', async () => {
    const { workbench } = await renderApp(PROGRAM);
    fireEvent.change(sampleSelect(), { target: { value: TINY_BASIC.id } });
    click('やめる');
    expect(speedSelect().value).toBe('100');
    expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(PROGRAM);
  });

  it('選ぶと、エディタに入れてアセンブルし、ボードに載せる', async () => {
    const { workbench } = await renderApp();
    const target = sample(3);
    fireEvent.change(sampleSelect(), { target: { value: target.id } });
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(target.source);
    });
    expect(editorText()).toBe(target.source);
    expect(sampleSelect().value).toBe(target.id);
    expect(sourceState().state).toBe('clean');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(currentSourceLines()).toHaveLength(1);
  });

  it('手を加えていないサンプルからは、確かめずに切り替える', async () => {
    const { workbench } = await renderApp(sample(0).source);
    expect(sampleSelect().value).toBe(sample(0).id);
    fireEvent.change(sampleSelect(), { target: { value: sample(1).id } });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(sample(1).source);
    });
    expect(sampleSelect().value).toBe(sample(1).id);
  });

  it('切り替えると、ブレークポイントは外れ、実行の記録は最初に戻る', async () => {
    const { workbench } = await renderApp(sample(0).source);
    click('Step');
    act(() => {
      workbench.toggleBreakpoint(0x0003);
    });
    fireEvent.change(sampleSelect(), { target: { value: sample(1).id } });
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(sample(1).source);
    });
    expect(workbench.getSnapshot().breakpoints.size).toBe(0);
    expect(pressedBreakpoints()).toEqual([]);
    expect(screen.getByText('0 命令・0 T ステート')).toBeDefined();
  });

  it('自分で書いた内容があるときは、読み込む前に確かめる', async () => {
    const { workbench } = await renderApp(PROGRAM);
    expect(sampleSelect().value).toBe('');
    fireEvent.change(sampleSelect(), { target: { value: sample(2).id } });
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('エディタの内容は失われます');
    // まだ読み込んでいない。
    expect(editorText()).toBe(PROGRAM);
    expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(PROGRAM);
  });

  it('「やめる」で、何も変えずに確認を閉じる', async () => {
    const { workbench } = await renderApp(PROGRAM);
    fireEvent.change(sampleSelect(), { target: { value: sample(2).id } });
    click('やめる');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sampleSelect().value).toBe('');
    expect(editorText()).toBe(PROGRAM);
    expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(PROGRAM);
  });

  it('「読み込む」で、選んだサンプルを読み込む', async () => {
    const { workbench } = await renderApp(PROGRAM);
    fireEvent.change(sampleSelect(), { target: { value: sample(2).id } });
    click('読み込む');
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(sample(2).source);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(editorText()).toBe(sample(2).source);
    expect(sampleSelect().value).toBe(sample(2).id);
  });

  it('サンプルに手を加えた後も、読み込む前に確かめる', async () => {
    await renderApp(sample(0).source);
    appendToEditor('; memo\n');
    expect(sampleSelect().value).toBe('');
    fireEvent.change(sampleSelect(), { target: { value: sample(1).id } });
    expect(screen.getByRole('alertdialog')).toBeDefined();
    expect(editorText()).toBe(`${sample(0).source}; memo\n`);
  });

  it('確認の途中で別のサンプルを選び直せる', async () => {
    const { workbench } = await renderApp(PROGRAM);
    fireEvent.change(sampleSelect(), { target: { value: sample(2).id } });
    fireEvent.change(sampleSelect(), { target: { value: sample(4).id } });
    expect(sampleSelect().value).toBe(sample(4).id);
    click('読み込む');
    await waitFor(() => {
      expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(sample(4).source);
    });
  });

  it('空の選択肢を選ぶと、確認を閉じる', async () => {
    await renderApp(PROGRAM);
    fireEvent.change(sampleSelect(), { target: { value: sample(2).id } });
    fireEvent.change(sampleSelect(), { target: { value: '' } });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(editorText()).toBe(PROGRAM);
  });
});
