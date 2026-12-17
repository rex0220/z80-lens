import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { SOURCE_IN_EDITOR_NOTICE } from '../../../src/ui/url-share';
import type { ShareWarning } from '../../../src/share';
import type { ShareNotice } from '../../../src/ui/url-share';
import { FakeClock } from '../../helpers/fake-clock';
import { assembledProgram } from '../../helpers/loaded-program';

// URL から受け取ったものについての帯（docs/architecture.md S1-4 (b)）。開けなかったときの警告と、
// URL のソースをエディタに入れた（アセンブルはしていない）ことの知らせ。

const PROGRAM = `
        ORG  0x0000
        LD   A,0x7F
        HALT
`;

const ALL_WARNINGS: readonly ShareWarning[] = ['codeUnsupportedVersion', 'codeTooLarge', 'codeInvalid', 'unknownSample'];

const FALLBACK = { en: 'LED counter', ja: 'LED カウンタ' };

/** 日本語の文字（かな・漢字・全角の記号）。 */
const JAPANESE = /[　-ヿ一-鿿＀-￯]/u;

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.lang = '';
});

async function renderApp(initialLang: Lang, startupNotice?: ShareNotice): Promise<Workbench> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang={initialLang} startupNotice={startupNotice} />);
  return workbench;
}

/** 起動のときの `#code=` と同じ: ソースをエディタに入れただけ（ボードは空）で、知らせの帯を出す。 */
function renderUnassembled(initialLang: Lang, source = PROGRAM): Workbench {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  workbench.setSource(source);
  render(<App workbench={workbench} initialLang={initialLang} startupNotice={SOURCE_IN_EDITOR_NOTICE} />);
  return workbench;
}

function note(): HTMLElement {
  return screen.getByRole('note', { name: /URL のソース|Source from the URL/ });
}

function banner(): HTMLElement {
  return screen.getByRole('alert', { name: /URL についての警告|Problems with this URL/ });
}

function lines(): string[] {
  return within(banner())
    .getAllByText(/./, { selector: 'p' })
    .map((element) => element.textContent ?? '');
}

describe('警告の帯', () => {
  it('警告が無ければ、帯を出さない', async () => {
    await renderApp('ja');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('日本語: 警告を受け取った順に並べ、最後に代わりに開いたもの', async () => {
    await renderApp('ja', { kind: 'warning', warnings: ALL_WARNINGS, fallbackTitle: FALLBACK });
    expect(lines()).toEqual([
      'この URL のコードは、この版の Z80 Lens では読めない形で書かれています。',
      'この URL のコードは大きすぎるため、開きませんでした（展開した後の上限は 256 KiB）。',
      'この URL のコードを読めませんでした。壊れているか、途中で切れている可能性があります。',
      'この URL が指定したサンプルはありません。',
      '代わりに「LED カウンタ」を開きました。',
    ]);
    expect(within(banner()).getByRole('button', { name: '閉じる' })).toBeDefined();
  });

  it('英語: 同じ並びで、日本語の文字が無い', async () => {
    await renderApp('en', { kind: 'warning', warnings: ALL_WARNINGS, fallbackTitle: FALLBACK });
    expect(lines()).toEqual([
      'The code in this URL is in a format that this version of Z80 Lens cannot read.',
      'The code in this URL is too large to open (the limit is 256 KiB after decompression).',
      'The code in this URL could not be read. It may be damaged or cut off.',
      'The sample named in this URL does not exist.',
      'Opened "LED counter" instead.',
    ]);
    expect(within(banner()).getByRole('button', { name: 'Dismiss' })).toBeDefined();
    expect(JAPANESE.test(banner().textContent ?? '')).toBe(false);
  });

  it('受け取った警告だけを出す', async () => {
    await renderApp('ja', { kind: 'warning', warnings: ['unknownSample'], fallbackTitle: FALLBACK });
    expect(lines()).toEqual(['この URL が指定したサンプルはありません。', '代わりに「LED カウンタ」を開きました。']);
  });

  it('代わりに開いたものが無ければ、その行を出さない', async () => {
    await renderApp('en', { kind: 'warning', warnings: ['codeInvalid'], fallbackTitle: undefined });
    expect(lines()).toEqual(['The code in this URL could not be read. It may be damaged or cut off.']);
  });

  it('言語を切り替えると、帯の文も変わる', async () => {
    await renderApp('ja', { kind: 'warning', warnings: ['codeTooLarge'], fallbackTitle: FALLBACK });
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(lines()).toEqual([
      'The code in this URL is too large to open (the limit is 256 KiB after decompression).',
      'Opened "LED counter" instead.',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'JA' }));
    expect(lines()[1]).toBe('代わりに「LED カウンタ」を開きました。');
  });

  it('閉じると消え、ボードの状態は変わらない', async () => {
    const workbench = await renderApp('ja', { kind: 'warning', warnings: ['codeInvalid'], fallbackTitle: FALLBACK });
    const before = workbench.getSnapshot();
    fireEvent.click(within(banner()).getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(workbench.getSnapshot()).toBe(before);
  });

  it('プログラムを載せ直しても、警告の帯は残る（閉じるまで）', async () => {
    const workbench = await renderApp('ja', { kind: 'warning', warnings: ['codeInvalid'], fallbackTitle: FALLBACK });
    const before = workbench.getSnapshot().program;
    workbench.setSource(`${PROGRAM}; edited\n`);
    fireEvent.click(screen.getByRole('button', { name: 'Assemble' }));
    await waitFor(() => expect(workbench.getSnapshot().program).not.toBe(before));
    expect(banner()).toBeDefined();
  });

  it('ヘッダーのすぐ下（パネルより上）に置く', async () => {
    await renderApp('ja', { kind: 'warning', warnings: ['codeInvalid'], fallbackTitle: FALLBACK });
    const header = document.querySelector('header');
    expect(header?.nextElementSibling).toBe(banner());
    expect(banner().nextElementSibling?.tagName).toBe('MAIN');
  });
});

describe('「Assemble を押すと載る」帯', () => {
  it('日本語: 知らせと「閉じる」。警告（alert）ではなく、急がない読み上げ', () => {
    renderUnassembled('ja');
    expect(note().textContent).toContain('URL のソースをエディタに入れました。Assemble を押すと、ボードに載ります。');
    expect(note().getAttribute('aria-live')).toBe('polite');
    expect(within(note()).getByRole('button', { name: '閉じる' })).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('英語: 日本語の文字が無い。言語を切り替えると文も変わる', () => {
    renderUnassembled('en');
    expect(note().textContent).toContain('The source from the URL is in the editor. Press Assemble to load it onto the board.');
    expect(JAPANESE.test(note().textContent ?? '')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'JA' }));
    expect(note().textContent).toContain('URL のソースをエディタに入れました。');
  });

  it('ボードは空のまま。ソースのパネルは「未反映」を出す', () => {
    const workbench = renderUnassembled('ja');
    expect(workbench.getSnapshot().program).toBeUndefined();
    expect(document.querySelector('[data-source-state]')?.getAttribute('data-source-state')).toBe('dirty');
  });

  it('Assemble でボードに載ると、帯は消える', async () => {
    const workbench = renderUnassembled('ja');
    fireEvent.click(screen.getByRole('button', { name: 'Assemble' }));
    await waitFor(() => expect(assembledProgram(workbench.getSnapshot().program)?.source).toBe(PROGRAM));
    await waitFor(() => expect(screen.queryByRole('note', { name: 'URL のソース' })).toBeNull());
  });

  it('アセンブルのエラーでは、帯は残る（まだ載っていない）', async () => {
    const workbench = renderUnassembled('ja', '        LD   A,\n');
    fireEvent.click(screen.getByRole('button', { name: 'Assemble' }));
    await waitFor(() => expect(workbench.getSnapshot().assembleErrors.length).toBeGreaterThan(0));
    expect(note()).toBeDefined();
  });

  it('エディタを書き換えても、Step しても、帯は残る（載ったときだけ消える）', () => {
    const workbench = renderUnassembled('ja');
    workbench.setSource(`${PROGRAM}; edited\n`);
    fireEvent.click(screen.getByRole('button', { name: 'Step' }));
    expect(note()).toBeDefined();
  });

  it('閉じると消える', () => {
    renderUnassembled('ja');
    fireEvent.click(within(note()).getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('note', { name: 'URL のソース' })).toBeNull();
  });

  it('ヘッダーのすぐ下（パネルより上）に置く', () => {
    renderUnassembled('ja');
    expect(document.querySelector('header')?.nextElementSibling).toBe(note());
    expect(note().nextElementSibling?.tagName).toBe('MAIN');
  });
});
