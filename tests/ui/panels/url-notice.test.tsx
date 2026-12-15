import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import type { ShareWarning, StartupNotice } from '../../../src/ui/url-share';
import { FakeClock } from '../../helpers/fake-clock';

// URL から受け取ったものを開けなかったときの、警告の帯（docs/architecture.md S1-4 (b)）。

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

async function renderApp(initialLang: Lang, startupNotice?: StartupNotice): Promise<Workbench> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(PROGRAM)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang={initialLang} startupNotice={startupNotice} />);
  return workbench;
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
    await renderApp('ja', { warnings: ALL_WARNINGS, fallbackTitle: FALLBACK });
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
    await renderApp('en', { warnings: ALL_WARNINGS, fallbackTitle: FALLBACK });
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
    await renderApp('ja', { warnings: ['unknownSample'], fallbackTitle: FALLBACK });
    expect(lines()).toEqual(['この URL が指定したサンプルはありません。', '代わりに「LED カウンタ」を開きました。']);
  });

  it('代わりに開いたものが無ければ、その行を出さない', async () => {
    await renderApp('en', { warnings: ['codeInvalid'], fallbackTitle: undefined });
    expect(lines()).toEqual(['The code in this URL could not be read. It may be damaged or cut off.']);
  });

  it('言語を切り替えると、帯の文も変わる', async () => {
    await renderApp('ja', { warnings: ['codeTooLarge'], fallbackTitle: FALLBACK });
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(lines()).toEqual([
      'The code in this URL is too large to open (the limit is 256 KiB after decompression).',
      'Opened "LED counter" instead.',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'JA' }));
    expect(lines()[1]).toBe('代わりに「LED カウンタ」を開きました。');
  });

  it('閉じると消え、ボードの状態は変わらない', async () => {
    const workbench = await renderApp('ja', { warnings: ['codeInvalid'], fallbackTitle: FALLBACK });
    const before = workbench.getSnapshot();
    fireEvent.click(within(banner()).getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(workbench.getSnapshot()).toBe(before);
  });

  it('ヘッダーのすぐ下（パネルより上）に置く', async () => {
    await renderApp('ja', { warnings: ['codeInvalid'], fallbackTitle: FALLBACK });
    const header = document.querySelector('header');
    expect(header?.nextElementSibling).toBe(banner());
    expect(banner().nextElementSibling?.tagName).toBe('MAIN');
  });
});
