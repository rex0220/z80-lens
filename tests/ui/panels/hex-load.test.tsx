import { EditorView } from '@codemirror/view';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { App } from '../../../src/ui/App';
import type { HexFile } from '../../../src/ui/browser-file';
import { MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { useHexLoad } from '../../../src/ui/hooks/use-hex-load';
import { MAX_HEX_FILE_BYTES } from '../../../src/ui/model/hex-load-text';
import { encodeSharedSource } from '../../../src/ui/url-share';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';
import { EOF_RECORD, dataRecord, hexRecord, startRecord } from '../../helpers/intel-hex';

// Intel HEX の読み込みの画面（docs/architecture.md S2c1-5）: 開くボタン、ページへのドロップ、
// 読めないときの帯、ソースのパネルの HEX の表示、使えない操作と理由、サンプルの選択、履歴の検索。
// 読み込みそのものは tests/loader/、Workbench の始末は tests/ui/model/workbench-hex.test.ts で確かめる。

/** 0x0100 から: `LD A,0x41` / `OUT (0x00),A` / `LD A,0x2A` / `LD (0x8000),A` / `HALT`（10 バイト）。 */
const HEX_BYTES = [0x3E, 0x41, 0xD3, 0x00, 0x3E, 0x2A, 0x32, 0x00, 0x80, 0x76];
const HEX_TEXT = [dataRecord(0x0100, HEX_BYTES), startRecord(0x05, 0, 0x0100), EOF_RECORD, ''].join('\n');
const OTHER_TEXT = [dataRecord(0x0200, [0x00, 0x76]), EOF_RECORD].join('\r\n');
/** 2 行目のチェックサムを壊した HEX（バイトの和は 0x0D なので、正しい値は 0xF3）。 */
const BROKEN_TEXT = [dataRecord(0x0100, [0x00]), `${hexRecord(0x00, 0x0101, [0x0A]).slice(0, -2)}00`, EOF_RECORD].join(
  '\n',
);

const SOURCE = `
        ORG  0x0000
        LD   HL,0x8000
LOOP:   INC  (HL)
        JR   LOOP
`;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

interface Screen {
  readonly workbench: Workbench;
  readonly t: (typeof MESSAGES)[Lang];
}

async function renderApp(lang: Lang = 'ja', source: string | undefined = SOURCE): Promise<Screen> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  if (source !== undefined) {
    expect((await workbench.loadSource(source)).status).toBe('loaded');
  }
  render(<App workbench={workbench} initialLang={lang} />);
  return { workbench, t: MESSAGES[lang] };
}

/** 偽のファイル。`text` を関数にすると、読むときの結果を決められる。 */
function hexFile(name: string, text: string | (() => Promise<string>), size?: number): HexFile {
  const read = typeof text === 'string' ? () => Promise.resolve(text) : text;
  return { name, size: size ?? (typeof text === 'string' ? text.length : 100), text: read };
}

interface Deferred {
  readonly promise: Promise<string>;
  resolve(text: string): void;
  reject(error: unknown): void;
}

function deferred(): Deferred {
  let resolve: (text: string) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<string>((ok, ng) => {
    resolve = ok;
    reject = ng;
  });
  return { promise, resolve, reject };
}

type DragLike = Event & { readonly dataTransfer: { readonly types: readonly string[]; dropEffect: string } };

function dragEvent(type: string, types: readonly string[], files: readonly HexFile[] = []): DragLike {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types, files, dropEffect: 'none' } });
  return event as DragLike;
}

function dispatch(target: EventTarget, event: Event): void {
  act(() => {
    target.dispatchEvent(event);
  });
}

/** ファイルを運び込んで、落とす（読み終わるのを待つ）。 */
async function drop(files: readonly HexFile[], target: EventTarget = document.body): Promise<DragLike> {
  dispatch(target, dragEvent('dragenter', ['Files']));
  const event = dragEvent('drop', ['Files'], files);
  await act(async () => {
    target.dispatchEvent(event);
    await Promise.resolve();
  });
  return event;
}

function fileInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[data-hex-file]');
  if (input === null) {
    throw new Error('no file input');
  }
  return input;
}

/**
 * ファイルの欄で選ぶ。happy-dom のファイルの欄は、値がいつも空なので、ブラウザと同じに振る舞わせる
 * （選ぶと値に名前が入り、値を空にすると、選んだファイルの一覧も空になる）。
 */
async function choose(files: readonly HexFile[]): Promise<void> {
  const input = fileInput();
  let chosen = files;
  let value = files[0] === undefined ? '' : `C:\\fakepath\\${files[0].name}`;
  Object.defineProperty(input, 'files', { get: () => chosen, configurable: true });
  Object.defineProperty(input, 'value', {
    get: () => value,
    set: (next: string) => {
      value = next;
      if (next === '') {
        chosen = [];
      }
    },
    configurable: true,
  });
  await act(async () => {
    fireEvent.change(input);
    await Promise.resolve();
  });
}

function band(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-hex-load]');
}

function dropGuide(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-hex-drop]');
}

function viewOf(host: Element | null, what: string): EditorView {
  const view = host === null ? null : EditorView.findFromDOM(host as HTMLElement);
  if (view === null) {
    throw new Error(`no ${what}`);
  }
  return view;
}

function editorView(): EditorView {
  return viewOf(document.querySelector('.z80-editor'), 'source editor');
}

function hexViewer(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-hex-viewer]');
}

function hexView(): EditorView {
  return viewOf(hexViewer(), 'hex viewer');
}

/** 隠されている（祖先に `hidden` がある）か。 */
function isHidden(element: Element | null): boolean {
  return element?.closest('[hidden]') !== null;
}

function sourceState(): { readonly state: string | null; readonly text: string } {
  const badge = document.querySelector('[data-source-state]');
  return { state: badge?.getAttribute('data-source-state') ?? null, text: badge?.textContent ?? '' };
}

function sourcePanel(t: Screen['t']): HTMLElement {
  return screen.getByRole('region', { name: t.source.title });
}

function sampleSelect(t: Screen['t']): HTMLSelectElement {
  return screen.getByRole<HTMLSelectElement>('combobox', { name: t.sampleSelect.label });
}

describe('「Intel HEX を開く…」のボタン', () => {
  it('ヘッダーにあり、押すと見えないファイルの欄（.ihx と .hex）を開く', async () => {
    const { t } = await renderApp();
    const input = fileInput();
    expect(input.type).toBe('file');
    expect(input.accept).toBe('.ihx,.hex');
    expect(input.hidden).toBe(true);
    expect(input.tabIndex).toBe(-1);
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: t.hexLoad.open });
    expect(button.title).toBe(t.hexLoad.openTitle);
    fireEvent.click(button);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('選んだファイルを載せ、欄を空にする（同じファイルを続けて選んでも、また読む）', async () => {
    const { workbench } = await renderApp();
    const loadHex = vi.spyOn(workbench, 'loadHex');
    const file = new File([HEX_TEXT], 'hello.ihx');
    await choose([file]);
    await waitFor(() => expect(workbench.getSnapshot().program?.kind).toBe('hex'));
    expect(fileInput().value).toBe('');
    await choose([file]);
    await waitFor(() => expect(loadHex).toHaveBeenCalledTimes(2));
    expect(loadHex).toHaveBeenLastCalledWith('hello.ihx', HEX_TEXT);
  });

  it('選ばずに閉じたら、何もしない', async () => {
    const { workbench } = await renderApp();
    const loadHex = vi.spyOn(workbench, 'loadHex');
    await choose([]);
    expect(loadHex).not.toHaveBeenCalled();
    expect(band()).toBeNull();
  });
});

describe('ページへのドロップ', () => {
  it('ファイルを運ぶあいだだけ案内の枠を出し（読み上げない）、落とすと載せる', async () => {
    const { workbench, t } = await renderApp();
    dispatch(document.body, dragEvent('dragenter', ['Files']));
    const guide = dropGuide();
    expect(guide?.getAttribute('aria-hidden')).toBe('true');
    expect(guide?.textContent).toBe(t.hexLoad.dropHint);
    dispatch(document.body, dragEvent('dragleave', ['Files']));
    expect(dropGuide()).toBeNull();

    const event = await drop([hexFile('hello.ihx', HEX_TEXT)]);
    expect(event.defaultPrevented).toBe(true);
    expect(dropGuide()).toBeNull();
    await waitFor(() => expect(workbench.getSnapshot().program?.kind).toBe('hex'));
    expect(workbench.getSnapshot().cpu.PC).toBe(0x0100);
  });

  it('エディタの上に落としても、エディタには入れず、Intel HEX として読み込む', async () => {
    const { workbench } = await renderApp();
    await drop([hexFile('hello.ihx', HEX_TEXT)], editorView().contentDOM);
    await waitFor(() => expect(workbench.getSnapshot().program?.kind).toBe('hex'));
    expect(editorView().state.doc.toString()).toBe(SOURCE);
  });

  it.each(['dragleave', 'drop'])('ドラッグの途中で Workbench が替わっても、%s で案内の枠を消す（2 回目の再レビューの Minor-2）', async (end) => {
    const first = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const second = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const view = render(<App workbench={first} initialLang="ja" />);
    dispatch(document.body, dragEvent('dragenter', ['Files']));
    expect(dropGuide()).not.toBeNull();
    view.rerender(<App workbench={second} initialLang="ja" />);
    // まだ運んでいる途中（ページへのドロップを受け直さないので、数は残る）。
    expect(dropGuide()).not.toBeNull();
    if (end === 'drop') {
      // 運び込み（dragenter）を足さずに落とす（足すと、受け直した場合の数も 0 に戻ってしまう）。
      await act(async () => {
        document.body.dispatchEvent(dragEvent('drop', ['Files'], [hexFile('hello.ihx', HEX_TEXT)]));
        await Promise.resolve();
      });
      await waitFor(() => expect(second.getSnapshot().program?.kind).toBe('hex'));
      expect(first.getSnapshot().program).toBeUndefined();
    } else {
      dispatch(document.body, dragEvent('dragleave', ['Files']));
    }
    expect(dropGuide()).toBeNull();
    // 次のドラッグも、いつもどおり。
    dispatch(document.body, dragEvent('dragenter', ['Files']));
    expect(dropGuide()).not.toBeNull();
    dispatch(document.body, dragEvent('dragleave', ['Files']));
    expect(dropGuide()).toBeNull();
  });

  it('StrictMode でも、ページへのドロップは 1 つだけ受け（ファイルを 1 回だけ読む）、外すと受けず、付け直すとまた受ける（3 回目の再レビューの Minor-3）', async () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const loads = vi.spyOn(workbench, 'loadHex');
    const read = vi.fn(() => Promise.resolve(HEX_TEXT));
    const view = render(
      <StrictMode>
        <App workbench={workbench} initialLang="ja" />
      </StrictMode>,
    );
    await drop([hexFile('hello.ihx', read)]);
    await waitFor(() => expect(workbench.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'hello.ihx' }));
    expect(read).toHaveBeenCalledTimes(1);
    expect(loads).toHaveBeenCalledTimes(1);

    // 外した後は、ページへのドロップを受けない（既定の動きを止めず、ファイルも読まない）。
    view.unmount();
    const unread = vi.fn(() => Promise.resolve(OTHER_TEXT));
    const late = dragEvent('drop', ['Files'], [hexFile('late.ihx', unread)]);
    dispatch(document.body, late);
    expect(late.defaultPrevented).toBe(false);
    expect(unread).not.toHaveBeenCalled();

    // 付け直すと、また 1 つだけ受ける。
    render(
      <StrictMode>
        <App workbench={workbench} initialLang="ja" />
      </StrictMode>,
    );
    const again = vi.fn(() => Promise.resolve(OTHER_TEXT));
    expect((await drop([hexFile('again.ihx', again)])).defaultPrevented).toBe(true);
    await waitFor(() => expect(workbench.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'again.ihx' }));
    expect(again).toHaveBeenCalledTimes(1);
    expect(loads).toHaveBeenCalledTimes(2);
  });

  it('文字のドラッグでは、案内の枠を出さない', async () => {
    await renderApp();
    const enter = dragEvent('dragenter', ['text/plain']);
    dispatch(document.body, enter);
    expect(dropGuide()).toBeNull();
    expect(enter.defaultPrevented).toBe(false);
  });
});

describe('読めないとき', () => {
  it.each([
    [
      '2 つ以上',
      () => [hexFile('a.ihx', HEX_TEXT), hexFile('b.ihx', HEX_TEXT)],
      'ファイルを読み込めませんでした。ファイルは 1 つだけ落としてください。ボードはそのままです。',
    ],
    [
      '名前の終わり',
      () => [hexFile('hello.txt', HEX_TEXT)],
      'hello.txt を読み込めませんでした。読み込めるのは Intel HEX のファイル（.ihx / .hex）だけです。ボードはそのままです。',
    ],
    [
      '大きさ',
      () => [hexFile('big.hex', HEX_TEXT, MAX_HEX_FILE_BYTES + 1)],
      'big.hex を読み込めませんでした。ファイルが大きすぎます（1 MiB まで）。ボードはそのままです。',
    ],
    [
      '読めない',
      () => [hexFile('lost.ihx', () => Promise.reject(new Error('gone')))],
      'lost.ihx を読み込めませんでした。ファイルを読めませんでした。ボードはそのままです。',
    ],
    // 合成のファイル: text がその場で例外を投げる・文字でないものを返す（5 回目の再レビューの Minor-3）。
    [
      'text がその場で例外',
      () => [
        hexFile('sync.ihx', () => {
          throw new Error('sync');
        }),
      ],
      'sync.ihx を読み込めませんでした。ファイルを読めませんでした。ボードはそのままです。',
    ],
    [
      'text が Promise でないものを返す',
      () => [hexFile('plain.ihx', (() => undefined) as unknown as () => Promise<string>)],
      'plain.ihx を読み込めませんでした。ファイルを読めませんでした。ボードはそのままです。',
    ],
    [
      'text が文字でないものに解決する',
      () => [hexFile('number.ihx', () => Promise.resolve(1 as unknown as string))],
      'number.ihx を読み込めませんでした。ファイルを読めませんでした。ボードはそのままです。',
    ],
    [
      'Intel HEX として読めない',
      () => [hexFile('bad.ihx', BROKEN_TEXT)],
      'bad.ihx を読み込めませんでした。2 行目: チェックサムが合いません（書かれた値 0x00、正しい値 0xF3）。ボードはそのままです。',
    ],
  ])('%s: 帯に理由を出し、ボードはそのまま', async (_name, files, message) => {
    const { workbench, t } = await renderApp();
    const before = workbench.getSnapshot();
    await drop(files());
    await waitFor(() => expect(band()).not.toBeNull());
    const alert = screen.getByRole('alert', { name: t.hexLoad.failedLabel });
    expect(alert).toBe(band());
    expect(within(alert).getByText(message)).toBeTruthy();
    expect(workbench.getSnapshot()).toBe(before);
  });

  it('閉じるボタンで消える', async () => {
    const { t } = await renderApp();
    await drop([hexFile('hello.txt', HEX_TEXT)]);
    fireEvent.click(within(screen.getByRole('alert', { name: t.hexLoad.failedLabel })).getByRole('button', { name: t.hexLoad.dismiss }));
    expect(band()).toBeNull();
  });

  it('次の読み込み（HEX・アセンブル・サンプル）が載ったら消える。エラーのアセンブルでは消えない', async () => {
    const { workbench } = await renderApp();
    await drop([hexFile('bad.ihx', BROKEN_TEXT)]);
    await waitFor(() => expect(band()).not.toBeNull());
    await drop([hexFile('hello.ihx', HEX_TEXT)]);
    await waitFor(() => expect(band()).toBeNull());

    await drop([hexFile('bad.ihx', BROKEN_TEXT)]);
    await waitFor(() => expect(band()).not.toBeNull());
    await act(async () => {
      await workbench.loadSource('        ORG 0\n        LD A,\n');
    });
    expect(band()).not.toBeNull();
    await act(async () => {
      await workbench.loadSource(SOURCE);
    });
    expect(band()).toBeNull();

    await drop([hexFile('bad.ihx', BROKEN_TEXT)]);
    await waitFor(() => expect(band()).not.toBeNull());
    const sample = PRESET_PROGRAMS[0];
    if (sample === undefined) {
      throw new Error('no sample');
    }
    await act(async () => {
      await workbench.loadPreset(sample.source);
    });
    expect(band()).toBeNull();
  });

  it('読んでいるあいだに次のファイルが来たら、後のほうだけを使う', async () => {
    const { workbench } = await renderApp();
    const first = deferred();
    const firstBroken = deferred();
    await drop([hexFile('first.ihx', () => first.promise)]);
    await drop([hexFile('second.ihx', HEX_TEXT)]);
    await waitFor(() => expect(workbench.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'second.ihx' }));
    await act(async () => {
      first.resolve(OTHER_TEXT);
      await first.promise;
    });
    expect(workbench.getSnapshot().program).toMatchObject({ fileName: 'second.ihx' });

    // 後のほうが読む前の確かめで断られても、前のほうは捨てる。読めなかった前のほうの帯も出さない。
    await drop([hexFile('third.ihx', () => firstBroken.promise)]);
    await drop([hexFile('notes.txt', HEX_TEXT)]);
    await act(async () => {
      firstBroken.reject(new Error('gone'));
      await firstBroken.promise.catch(() => undefined);
    });
    expect(band()?.textContent).toContain('notes.txt');
    expect(workbench.getSnapshot().program).toMatchObject({ fileName: 'second.ihx' });
  });
});

describe('読み込みの寿命（S2c1-12 の M-1）', () => {
  it('読んでいるあいだに画面を外したら、読めても載せない', async () => {
    const { workbench } = await renderApp();
    const program = workbench.getSnapshot().program;
    const pending = deferred();
    await drop([hexFile('slow.ihx', () => pending.promise)]);
    cleanup();
    pending.resolve(HEX_TEXT);
    await pending.promise;
    await Promise.resolve();
    expect(workbench.getSnapshot().program).toBe(program);
    expect(workbench.board.memory.peek(0x0100)).not.toBe(0x3E);
  });

  /**
   * 2 つの Workbench（どちらも `loadHex` を数える）と、Workbench を替えられる `useHexLoad`。`strict` なら StrictMode
   * （開発のときの、効果の付け外しと付け直し）の中で描く。
   */
  function swappable(strict = false) {
    const first = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const second = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
    const loads = { first: vi.spyOn(first, 'loadHex'), second: vi.spyOn(second, 'loadHex') };
    const hook = renderHook(({ workbench }: { workbench: Workbench }) => useHexLoad(workbench, workbench.getSnapshot().program), {
      initialProps: { workbench: first },
      ...(strict ? { wrapper: StrictMode } : {}),
    });
    return { first, second, loads, hook };
  }

  it.each([
    ['読める HEX', HEX_TEXT],
    ['読めない HEX', BROKEN_TEXT],
    ['文字として読めないファイル', undefined],
  ])('読んでいるあいだに Workbench が替わったら、どちらにも渡さず、帯も出さない（%s）', async (_label, text) => {
    const { first, second, loads, hook } = swappable();
    const pending = deferred();
    act(() => hook.result.current.load([hexFile('slow.ihx', () => pending.promise)]));
    hook.rerender({ workbench: second });
    await act(async () => {
      if (text === undefined) {
        pending.reject(new Error('gone'));
      } else {
        pending.resolve(text);
      }
      await pending.promise.catch(() => undefined);
    });
    expect(loads.first).not.toHaveBeenCalled();
    expect(loads.second).not.toHaveBeenCalled();
    expect(hook.result.current.failure).toBeUndefined();
    // 替わった後に来たファイルは、新しいほうに載せる。
    await act(async () => {
      hook.result.current.load([hexFile('next.ihx', HEX_TEXT)]);
      await Promise.resolve();
    });
    expect(first.getSnapshot().program).toBeUndefined();
    expect(second.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'next.ihx' });
  });

  it('別の Workbench を経て同じ Workbench に戻っても、戻る前に読み始めたものは載せない', async () => {
    const { first, second, loads, hook } = swappable();
    const pending = deferred();
    act(() => hook.result.current.load([hexFile('slow.ihx', () => pending.promise)]));
    hook.rerender({ workbench: second });
    hook.rerender({ workbench: first });
    await act(async () => {
      pending.resolve(HEX_TEXT);
      await pending.promise;
    });
    expect(loads.first).not.toHaveBeenCalled();
    expect(first.getSnapshot().program).toBeUndefined();
  });

  it('替わる前の load を後から呼んでも、前の Workbench に載せず、新しいほうの読み込みも捨てない', async () => {
    const { first, second, loads, hook } = swappable();
    const oldLoad = hook.result.current.load;
    hook.rerender({ workbench: second });
    const pending = deferred();
    act(() => hook.result.current.load([hexFile('next.ihx', () => pending.promise)]));
    await act(async () => {
      oldLoad([hexFile('old.ihx', HEX_TEXT)]);
      oldLoad([hexFile('notes.txt', HEX_TEXT)]);
      await Promise.resolve();
    });
    expect(loads.first).not.toHaveBeenCalled();
    expect(hook.result.current.failure).toBeUndefined();
    await act(async () => {
      pending.resolve(HEX_TEXT);
      await pending.promise;
    });
    expect(first.getSnapshot().program).toBeUndefined();
    expect(second.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'next.ihx' });
  });

  it.each([
    ['そのまま', false],
    ['StrictMode', true],
  ])('別の Workbench を経て同じ Workbench に戻った後に、前の load を呼んでも何もしない（%s。2 回目の再レビューの Minor-1）', async (_label, strict) => {
    const { first, loads, hook, second } = swappable(strict);
    const oldLoad = hook.result.current.load;
    hook.rerender({ workbench: second });
    hook.rerender({ workbench: first });
    const read = vi.fn(() => Promise.resolve(HEX_TEXT));
    await act(async () => {
      oldLoad([hexFile('old.ihx', read)]);
      oldLoad([hexFile('notes.txt', HEX_TEXT)]);
      await Promise.resolve();
    });
    // 読みもしない（名前の確かめの帯も出さない）。
    expect(read).not.toHaveBeenCalled();
    expect(loads.first).not.toHaveBeenCalled();
    expect(loads.second).not.toHaveBeenCalled();
    expect(hook.result.current.failure).toBeUndefined();
    // 今の load は使える。
    await act(async () => {
      hook.result.current.load([hexFile('next.ihx', HEX_TEXT)]);
      await Promise.resolve();
    });
    expect(loads.first).toHaveBeenCalledTimes(1);
    expect(first.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'next.ihx' });
  });

  it('同じ Workbench に戻った後に前の load を呼んでも、今の読み込みを捨てさせない', async () => {
    const { first, loads, hook, second } = swappable();
    const oldLoad = hook.result.current.load;
    hook.rerender({ workbench: second });
    hook.rerender({ workbench: first });
    const pending = deferred();
    act(() => hook.result.current.load([hexFile('next.ihx', () => pending.promise)]));
    await act(async () => {
      oldLoad([hexFile('old.ihx', HEX_TEXT)]);
      await Promise.resolve();
    });
    await act(async () => {
      pending.resolve(HEX_TEXT);
      await pending.promise;
    });
    expect(loads.first).toHaveBeenCalledTimes(1);
    expect(loads.second).not.toHaveBeenCalled();
    expect(first.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'next.ihx' });
  });

  it('同じ Workbench で、読んでいるあいだに載っているもの（program）が替わっても、読み込みを捨てない（3 回目の再レビューの Minor-3）', async () => {
    const { workbench } = await renderApp();
    const pending = deferred();
    await drop([hexFile('slow.ihx', () => pending.promise)]);
    const before = workbench.getSnapshot().program;
    await act(async () => {
      expect((await workbench.loadSource('        ORG  0x0000\n        HALT\n')).status).toBe('loaded');
    });
    expect(workbench.getSnapshot().program).not.toBe(before);
    await act(async () => {
      pending.resolve(HEX_TEXT);
      await pending.promise;
    });
    await waitFor(() => expect(workbench.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'slow.ihx' }));
  });

  it('StrictMode（開発のときの、効果の付け外しと付け直し）でも、付けた後の読み込みを捨てない', async () => {
    const { first, loads, hook } = swappable(true);
    const pending = deferred();
    act(() => hook.result.current.load([hexFile('first.ihx', () => pending.promise)]));
    await act(async () => {
      pending.resolve(HEX_TEXT);
      await pending.promise;
    });
    expect(loads.first).toHaveBeenCalledTimes(1);
    expect(first.getSnapshot().program).toMatchObject({ kind: 'hex', fileName: 'first.ihx' });
  });
});

describe('ソースのパネル', () => {
  async function loaded(lang: Lang = 'ja'): Promise<Screen> {
    const screenState = await renderApp(lang);
    await drop([hexFile('hello.ihx', HEX_TEXT)]);
    await waitFor(() => expect(hexViewer()).not.toBeNull());
    return screenState;
  }

  it('HEX を読み取り専用で出し（行番号つき）、エディタは隠す。ファイルの名前とバイト数を出す', async () => {
    const { t } = await loaded();
    expect(isHidden(hexViewer())).toBe(false);
    expect(isHidden(document.querySelector('.z80-editor'))).toBe(true);
    const view = hexView();
    expect(view.state.doc.toString()).toBe(HEX_TEXT);
    expect(view.state.readOnly).toBe(true);
    expect(view.contentDOM.getAttribute('aria-label')).toBe(t.source.hexLabel);
    expect(hexViewer()?.querySelectorAll('.cm-lineNumbers .cm-gutterElement').length).toBeGreaterThan(0);
    expect(sourceState()).toEqual({ state: 'hex', text: 'hello.ihx · 10 バイト' });
    // 実行中の行の印は、どちらにも付けない。
    expect(document.querySelectorAll('.cm-z80-current-line')).toHaveLength(0);
  });

  it('Assemble と共有を押せず、理由（案内の文）を指す', async () => {
    const { t } = await loaded();
    const panel = sourcePanel(t);
    const hint = within(panel).getByText(t.source.hexHint);
    for (const name of ['Assemble', t.share.button]) {
      const button = within(panel).getByRole<HTMLButtonElement>('button', { name });
      expect(button.disabled).toBe(true);
      expect(button.getAttribute('aria-describedby')).toBe(hint.id);
    }
    expect(hint.id).not.toBe('');
  });

  it('1 つのボタンでエディタと HEX を行き来する（フォーカスはボタンに残る）。エディタの中身はそのまま', async () => {
    const { workbench, t } = await loaded();
    const panel = sourcePanel(t);
    const toggle = within(panel).getByRole<HTMLButtonElement>('button', { name: t.source.showEditor });
    toggle.focus();
    fireEvent.click(toggle);

    expect(toggle.textContent).toBe(t.source.showHex);
    expect(document.activeElement).toBe(toggle);
    expect(isHidden(document.querySelector('.z80-editor'))).toBe(false);
    expect(isHidden(hexViewer())).toBe(true);
    expect(editorView().state.doc.toString()).toBe(SOURCE);
    expect(sourceState()).toEqual({ state: 'hexOnBoard', text: 'ボードには hello.ihx（Intel HEX）' });
    expect(within(panel).getByRole<HTMLButtonElement>('button', { name: 'Assemble' }).disabled).toBe(false);
    expect(within(panel).getByRole<HTMLButtonElement>('button', { name: t.share.button }).disabled).toBe(false);
    // HEX が載っているあいだは、行のブレークポイントが使えないことを案内する（S2c1-12 の m-1）。
    expect(within(panel).getByText(t.source.hexOnBoardHint)).toBeTruthy();
    expect(within(panel).queryByText(t.source.hint)).toBeNull();
    expect(workbench.getSnapshot().program?.kind).toBe('hex');

    fireEvent.click(toggle);
    expect(toggle.textContent).toBe(t.source.showEditor);
    expect(isHidden(hexViewer())).toBe(false);
  });

  it('HEX を表示しているときに、今のソースと同じ #code= を開くと、エディタに戻る（確かめは出さない。S2c1-12 の M-2）', async () => {
    const { workbench, t } = await renderApp();
    await drop([hexFile('hello.ihx', HEX_TEXT)]);
    expect(workbench.getSnapshot().sourceView).toBe('hex');
    const encoded = await encodeSharedSource(SOURCE);
    if (!encoded.ok) {
      throw new Error(encoded.reason);
    }
    act(() => {
      window.history.replaceState(null, '', `/#code=${encoded.code}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => expect(workbench.getSnapshot().sourceView).toBe('editor'));
    expect(workbench.getSnapshot()).toMatchObject({ source: SOURCE, dirty: true });
    expect(workbench.getSnapshot().program?.kind).toBe('hex');
    expect(sourceState().state).toBe('hexOnBoard');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText(t.source.showEditor)).toBeNull();
  });

  it('アセンブルの誤りは、HEX を出しているあいだは隠し、エディタに戻ると出す（S2c1-12 の M-3）', async () => {
    const { workbench, t } = await renderApp();
    await drop([hexFile('hello.ihx', HEX_TEXT)]);
    await act(async () => {
      expect((await workbench.loadSource('        ORG  0x0000\n        LD   A,\n')).status).toBe('failed');
    });
    const panel = sourcePanel(t);
    expect(sourceState().state).toBe('hexOnBoard');
    expect(within(panel).getByRole('alert').textContent).toContain(t.source.errors('1'));
    act(() => workbench.showHex());
    expect(within(panel).queryByRole('alert')).toBeNull();
    expect(workbench.getSnapshot().assembleErrors).toHaveLength(1);
    act(() => workbench.showEditor());
    expect(within(panel).getByRole('alert')).toBeTruthy();
  });

  it('エディタから Assemble すると、エディタのソースを載せ、HEX の表示とボタンが無くなる', async () => {
    const { workbench, t } = await loaded();
    const panel = sourcePanel(t);
    fireEvent.click(within(panel).getByRole('button', { name: t.source.showEditor }));
    await act(async () => {
      fireEvent.click(within(panel).getByRole('button', { name: 'Assemble' }));
      await Promise.resolve();
    });
    await waitFor(() => expect(workbench.getSnapshot().program?.kind).toBe('assembly'));
    expect(hexViewer()).toBeNull();
    expect(within(panel).queryByRole('button', { name: t.source.showHex })).toBeNull();
    expect(sourceState().state).toBe('clean');
  });

  it('言語を切り替えると、表示は作り直さずに、読み上げの名前とファイルの文だけが替わる', async () => {
    await loaded();
    const view = hexView();
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(hexView()).toBe(view);
    expect(view.contentDOM.getAttribute('aria-label')).toBe(MESSAGES.en.source.hexLabel);
    expect(sourceState().text).toBe('hello.ihx · 10 bytes');
  });

  it('別の HEX を載せると、表示の文字を入れ替える', async () => {
    await loaded();
    await drop([hexFile('other.hex', OTHER_TEXT)]);
    // CodeMirror は改行を LF にして持つ（行の数え方は読み込みと同じ）。
    await waitFor(() => expect(hexView().state.doc.toString()).toBe(OTHER_TEXT.replaceAll('\r\n', '\n')));
    expect(hexView().state.doc.lines).toBe(2);
    expect(sourceState().text).toBe('other.hex · 2 バイト');
  });

  it('逆アセンブルは HEX の範囲を出し、行の欄は空', async () => {
    await loaded();
    const rows = Array.from(document.querySelectorAll('tr[data-address]'));
    expect(rows.map((row) => row.getAttribute('data-address'))).toEqual(['0100', '0102', '0104', '0106', '0109']);
    for (const row of rows) {
      expect(row.querySelector('td:last-child')?.textContent).toBe('');
    }
  });
});

describe('サンプルの選択', () => {
  it('HEX が載っているあいだは、どのサンプルも選んでいない（エディタのソースがサンプルでも）。選べば載せる', async () => {
    const sample = PRESET_PROGRAMS[0];
    if (sample === undefined) {
      throw new Error('no sample');
    }
    const { workbench, t } = await renderApp('ja', sample.source);
    expect(sampleSelect(t).value).toBe(sample.id);
    await drop([hexFile('hello.ihx', HEX_TEXT)]);
    await waitFor(() => expect(sampleSelect(t).value).toBe(''));
    expect(within(sampleSelect(t)).getAllByRole('option')[0]?.textContent).toBe('（Intel HEX を載せています）');

    await act(async () => {
      fireEvent.change(sampleSelect(t), { target: { value: sample.id } });
      await Promise.resolve();
    });
    await waitFor(() => expect(workbench.getSnapshot().program?.kind).toBe('assembly'));
    expect(sampleSelect(t).value).toBe(sample.id);
    expect(hexViewer()).toBeNull();
  });
});

describe('履歴の検索', () => {
  it('HEX が載っているあいだは「ソースの行」で探せない（欄とボタンを押せず、理由を 1 つ出す）', async () => {
    const { workbench, t } = await renderApp();
    await drop([hexFile('hello.ihx', HEX_TEXT)]);
    await waitFor(() => expect(workbench.getSnapshot().program?.kind).toBe('hex'));
    act(() => {
      workbench.step();
      workbench.step();
      workbench.step();
    });
    const controls = document.querySelector<HTMLElement>('[data-history="controls"]');
    if (controls === null) {
      throw new Error('no history controls');
    }
    fireEvent.click(within(controls).getByRole('button', { name: t.historySearch.toggle }));
    const form = screen.getByRole('form', { name: t.historySearch.formLabel });
    fireEvent.change(within(form).getByRole('combobox', { name: t.historySearch.kind }), { target: { value: 'line' } });

    const line = within(form).getByRole<HTMLInputElement>('textbox', { name: t.historySearch.line });
    const backward = within(form).getByRole<HTMLButtonElement>('button', { name: t.historySearch.backward });
    const forward = within(form).getByRole<HTMLButtonElement>('button', { name: t.historySearch.forward });
    const reason = within(form).getByText(t.historySearch.draftErrors.lineHex);
    expect([line.disabled, backward.disabled, forward.disabled]).toEqual([true, true, true]);
    for (const element of [line, backward, forward]) {
      expect(element.getAttribute('aria-describedby')).toBe(reason.id);
    }
    expect(within(form).getAllByText(t.historySearch.draftErrors.lineHex)).toHaveLength(1);

    fireEvent.change(within(form).getByRole('combobox', { name: t.historySearch.kind }), { target: { value: 'pc' } });
    expect(within(form).queryByText(t.historySearch.draftErrors.lineHex)).toBeNull();
    expect(within(form).getByRole<HTMLButtonElement>('button', { name: t.historySearch.backward }).disabled).toBe(false);
  });
});

describe('英語の画面', () => {
  const JAPANESE = /[぀-ヿ㐀-鿿＀-￯]/u;

  it('ボタン・帯・ソースのパネル・サンプルの選択の文が英語', async () => {
    const { t } = await renderApp('en');
    expect(screen.getByRole('button', { name: 'Open Intel HEX…' })).toBeTruthy();
    await drop([hexFile('bad.ihx', BROKEN_TEXT)]);
    await waitFor(() => expect(band()).not.toBeNull());
    expect(band()?.textContent).toBe(
      'Could not load bad.ihx. Line 2: The checksum does not match (written 0x00, correct value 0xF3). The board is unchanged.Dismiss',
    );

    await drop([hexFile('hello.ihx', HEX_TEXT)]);
    await waitFor(() => expect(hexViewer()).not.toBeNull());
    expect(sourceState()).toEqual({ state: 'hex', text: 'hello.ihx · 10 bytes' });
    const panel = sourcePanel(t);
    expect(within(panel).getByRole('button', { name: 'Back to editing the source' })).toBeTruthy();
    expect(hexView().contentDOM.getAttribute('aria-label')).toBe('Intel HEX (read-only)');
    expect(within(sampleSelect(t)).getAllByRole('option')[0]?.textContent).toBe('(Intel HEX loaded)');
    const header = panel.querySelector('header');
    expect(header?.textContent ?? '').not.toMatch(JAPANESE);
    expect(within(panel).getByText(t.source.hexHint).textContent).not.toMatch(JAPANESE);
  });
});
