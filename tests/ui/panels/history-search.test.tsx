import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 履歴の検索の欄（docs/architecture.md S2a-6 (a)）。操作が Workbench につながり、結果が表示に出ることを
// 確かめる。入力の読み取りと当たりの決まりは、tests/ui/model/ と tests/core/history/ で確かめている。

/**
 * Step を 9 回押すと、位置と命令は
 * 1: LD HL / 2: INC (HL) / 3: LD A,(HL) / 4: OUT / 5: JR / 6: INC (HL) / 7: LD A,(HL) / 8: OUT / 9: JR。
 * ソースの 4 行目が `INC (HL)`（0x0003）。
 */
const LOOP = `
        ORG  0x0000
        LD   HL,0x8000
LOOP:   INC  (HL)        ; 0x0003
        LD   A,(HL)      ; 0x0004
        OUT  (0x10),A    ; 0x0005
        JR   LOOP        ; 0x0007
`;

afterEach(cleanup);

interface Screen {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderApp(steps: number, lang: Lang = 'ja'): Promise<Screen> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(LOOP)).status).toBe('loaded');
  for (let i = 0; i < steps; i++) {
    workbench.step();
  }
  render(<App workbench={workbench} initialLang={lang} />);
  return { workbench, clock };
}

/** 操作の帯の、流れる部分（検索・Watchpoint・状態。docs/architecture.md SU1-3）。開閉のボタンは、ここにある。 */
function restPart(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-control="rest"]');
  if (element === null) {
    throw new Error('no rest part');
  }
  return element;
}

function toggle(name = '検索'): HTMLButtonElement {
  return within(restPart()).getByRole('button', { name });
}

function open(name = '検索'): void {
  if (toggle(name).getAttribute('aria-expanded') !== 'true') {
    fireEvent.click(toggle(name));
  }
}

function form(name = '履歴の検索'): HTMLFormElement {
  return screen.getByRole<HTMLFormElement>('form', { name });
}

function choose(name: string, value: string): void {
  fireEvent.change(within(form()).getByRole('combobox', { name }), { target: { value } });
}

function field(name: string): HTMLInputElement {
  return within(form()).getByRole<HTMLInputElement>('textbox', { name });
}

function type(name: string, value: string): void {
  fireEvent.change(field(name), { target: { value } });
}

function backwardButton(name = '前を探す'): HTMLButtonElement {
  return within(form()).getByRole('button', { name });
}

function forwardButton(name = '次を探す'): HTMLButtonElement {
  return within(form()).getByRole('button', { name });
}

function position(): string {
  return screen.getByRole<HTMLInputElement>('slider').value;
}

/** 当たらなかったときの知らせ。枠はいつもあり、`aria-live` で読み上げる（role="status" は実行の状態の表示だけ）。 */
function notice(searchForm: HTMLElement = form()): string {
  const region = searchForm.querySelector('[data-history="search-notice"]');
  expect(region?.getAttribute('aria-live')).toBe('polite');
  expect(within(searchForm).queryByRole('status')).toBeNull();
  return region?.textContent ?? '';
}

function alertText(): string | undefined {
  return within(form()).queryByRole('alert')?.textContent ?? undefined;
}

/** ボタンの `aria-describedby` が指す文。 */
function describedBy(button: HTMLElement): string | undefined {
  const id = button.getAttribute('aria-describedby');
  return id === null ? undefined : (document.getElementById(id)?.textContent ?? undefined);
}

describe('履歴の検索の欄: 開閉', () => {
  it('検索の欄のすぐ上のボタンで開閉し、aria-expanded と aria-controls が変わる。閉じても入力は残る', async () => {
    await renderApp(9);
    expect(toggle().textContent).toBe('▸ 検索');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().getAttribute('aria-controls')).toBeNull();
    expect(screen.queryByRole('form', { name: '履歴の検索' })).toBeNull();

    fireEvent.click(toggle());
    expect(toggle().textContent).toBe('▾ 検索');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(toggle().getAttribute('aria-controls')).toBe(form().id);
    type('番地', '0003');

    fireEvent.click(toggle());
    expect(screen.queryByRole('form', { name: '履歴の検索' })).toBeNull();
    fireEvent.click(toggle());
    expect(field('番地').value).toBe('0003');
  });
});

describe('履歴の検索の欄: 探す', () => {
  it('前を探すと、スライダーと位置の文が当たった位置へ動く。Enter も前を探す', async () => {
    await renderApp(9);
    open();
    type('番地', '0003');
    fireEvent.click(backwardButton());
    expect(position()).toBe('6');
    expect(document.querySelector('[data-history="controls"]')?.textContent).toContain('履歴 6 / 9（最新の 3 命令前）');

    fireEvent.submit(form());
    expect(position()).toBe('2');
    expect(notice()).toBe('');
  });

  it('次を探すと、最新へ向かって動く', async () => {
    const { workbench } = await renderApp(9);
    act(() => {
      workbench.seekHistory(1);
    });
    open();
    type('番地', '0003');
    fireEvent.click(forwardButton());
    expect(position()).toBe('2');
    fireEvent.click(forwardButton());
    expect(position()).toBe('6');
  });

  it('当たらなければ、位置を動かさずに知らせる。位置が変わる・入力を変えると消える', async () => {
    await renderApp(9);
    open();
    type('番地', '0003');
    fireEvent.click(backwardButton());
    fireEvent.click(backwardButton());
    expect(position()).toBe('2');
    fireEvent.click(backwardButton());
    expect(position()).toBe('2');
    expect(notice()).toBe('見つかりませんでした（位置は変えていません）。');

    fireEvent.click(screen.getByRole('button', { name: 'Step' }));
    expect(position()).toBe('3');
    expect(notice()).toBe('');

    fireEvent.click(forwardButton());
    expect(position()).toBe('6');
    fireEvent.click(forwardButton());
    expect(notice()).toBe('見つかりませんでした（位置は変えていません）。');
    type('番地', '0004');
    expect(notice()).toBe('');
  });

  it('ソースの行・メモリ・I/O・レジスタの条件', async () => {
    const { workbench } = await renderApp(9);
    open();
    choose('条件', 'line');
    type('行', '4');
    fireEvent.click(backwardButton());
    expect(position()).toBe('6');

    const cases: readonly (readonly [() => void, string])[] = [
      [
        () => {
          choose('条件', 'memory');
          choose('読み書き', 'read');
          type('始め', '8000');
        },
        '7',
      ],
      [
        () => {
          choose('条件', 'io');
          type('ポート', '10');
        },
        '8',
      ],
      [
        () => {
          choose('条件', 'register');
          choose('レジスタ・フラグ', 'HL');
        },
        '1',
      ],
    ];
    for (const [setUp, expected] of cases) {
      act(() => {
        workbench.goToLatest();
      });
      setUp();
      fireEvent.click(backwardButton());
      expect(position()).toBe(expected);
    }
  });

  it('レジスタの選択肢は、レジスタとフラグのまとまりに分かれ、名前は Z80 の表記', async () => {
    await renderApp(9);
    open();
    choose('条件', 'register');
    const select = within(form()).getByRole('combobox', { name: 'レジスタ・フラグ' });
    const groups = Array.from(select.querySelectorAll('optgroup'), (group) => [
      group.label,
      Array.from(group.querySelectorAll('option'), (option) => option.textContent).join(' '),
    ]);
    expect(groups).toEqual([
      ['レジスタ', 'A B C D E H L BC DE HL IX IY SP'],
      ['フラグ', 'S Z H P/V N C'],
    ]);
  });
});

describe('履歴の検索の欄: 読めない入力', () => {
  it('読めない番地は、探さずに理由を出し、その欄に印を付ける。直すと消える', async () => {
    await renderApp(9);
    open();
    type('番地', 'xyz');
    fireEvent.click(backwardButton());
    expect(position()).toBe('9');
    expect(alertText()).toBe('番地を 16 進で入れてください（0000–FFFF）。');
    expect(field('番地').getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(field('番地'))).toBe('番地を 16 進で入れてください（0000–FFFF）。');

    type('番地', '0003');
    expect(alertText()).toBeUndefined();
    expect(field('番地').getAttribute('aria-invalid')).toBe('false');
  });

  it('命令の無い行、書き換えてアセンブルしていないときの行', async () => {
    const { workbench } = await renderApp(9);
    open();
    choose('条件', 'line');
    type('行', '2');
    fireEvent.click(backwardButton());
    expect(alertText()).toBe('その行には命令がありません。');
    expect(field('行').getAttribute('aria-invalid')).toBe('true');

    act(() => {
      workbench.setSource(`${LOOP}; 足した\n`);
    });
    type('行', '4');
    fireEvent.click(backwardButton());
    expect(alertText()).toBe('ソースを書き換えた後は、行では探せません。Assemble してから探してください。');
    expect(position()).toBe('9');
  });

  it('範囲の前後が逆なら、始めと終わりの両方に印', async () => {
    await renderApp(9);
    open();
    choose('条件', 'memory');
    type('始め', '8001');
    type('終わり（省略可）', '8000');
    fireEvent.click(backwardButton());
    expect(alertText()).toBe('始めの番地が、終わりの番地より後です。');
    expect(field('始め').getAttribute('aria-invalid')).toBe('true');
    expect(field('終わり（省略可）').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('履歴の検索の欄: 押せないとき', () => {
  it('履歴が空なら、どちらも押せず、同じ理由を 1 つだけ出して両方から指す', async () => {
    await renderApp(0);
    open();
    expect(backwardButton().disabled).toBe(true);
    expect(forwardButton().disabled).toBe(true);
    expect(describedBy(backwardButton())).toBe('まだ記録がありません。');
    expect(forwardButton().getAttribute('aria-describedby')).toBe(backwardButton().getAttribute('aria-describedby'));
    expect(form().textContent?.split('まだ記録がありません。').length).toBe(2);
  });

  it('最新では次を、位置 1 以下では前を押せない（理由はそれぞれ）。Enter でも探さない', async () => {
    const { workbench } = await renderApp(9);
    open();
    type('番地', '0003');
    expect(backwardButton().disabled).toBe(false);
    expect(backwardButton().getAttribute('aria-describedby')).toBeNull();
    expect(forwardButton().disabled).toBe(true);
    expect(describedBy(forwardButton())).toBe('最新の位置なので、これより後に探せる記録がありません。');

    act(() => {
      workbench.seekHistory(1);
    });
    expect(backwardButton().disabled).toBe(true);
    expect(describedBy(backwardButton())).toBe('これより前に、探せる記録がありません。');
    expect(forwardButton().disabled).toBe(false);
    fireEvent.submit(form());
    expect(position()).toBe('1');
    expect(notice()).toBe('');
  });

  it('記録を切っている・実行中は押せない', async () => {
    const { workbench } = await renderApp(9);
    open();
    fireEvent.click(screen.getByRole('button', { name: '▶ Run' }));
    expect(backwardButton().disabled).toBe(true);
    expect(describedBy(backwardButton())).toBe('止めてから探してください。');
    act(() => {
      workbench.pause();
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '履歴を記録' }));
    expect(backwardButton().disabled).toBe(true);
    expect(describedBy(forwardButton())).toBe('履歴を記録していません。');
  });
});

describe('履歴の検索の欄: 英語の画面', () => {
  it('ボタン・欄・知らせ・理由が英語（矢印は読み上げない）', async () => {
    await renderApp(9, 'en');
    open('Search');
    const searchForm = form('Search the history');
    expect(within(searchForm).getByRole('button', { name: 'Find previous' }).textContent).toBe('◀ Find previous');
    expect(within(searchForm).getByRole('button', { name: 'Find next' }).textContent).toBe('Find next ▶');
    expect(describedBy(within(searchForm).getByRole('button', { name: 'Find next' }))).toBe(
      'At the latest position; no later steps to search.',
    );
    fireEvent.change(within(searchForm).getByRole('textbox', { name: 'Address' }), { target: { value: '1234' } });
    fireEvent.click(within(searchForm).getByRole('button', { name: 'Find previous' }));
    expect(notice(searchForm)).toBe('Not found (position unchanged).');
  });

  it('どの種類の欄にも、読めない入力の理由にも、日本語が残らない', async () => {
    await renderApp(9, 'en');
    open('Search');
    const searchForm = form('Search the history');
    const japanese = /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/u;
    const kinds = within(searchForm).getByRole<HTMLSelectElement>('combobox', { name: 'Condition' });
    for (const option of Array.from(kinds.options)) {
      fireEvent.change(kinds, { target: { value: option.value } });
      expect(searchForm.textContent).not.toMatch(japanese);
      expect(Array.from(searchForm.querySelectorAll('[aria-label]'), (e) => e.getAttribute('aria-label')).join(' ')).not.toMatch(japanese);
      expect(Array.from(searchForm.querySelectorAll('optgroup'), (e) => e.label).join(' ')).not.toMatch(japanese);
    }
    expect(Array.from(kinds.options, (option) => option.textContent)).toEqual([
      'PC (address)',
      'PC (source line)',
      'Memory',
      'I/O port',
      'Interrupt accepted',
      'Register/flag changed',
    ]);
    fireEvent.change(kinds, { target: { value: 'line' } });
    fireEvent.change(within(searchForm).getByRole('textbox', { name: 'Line' }), { target: { value: '2' } });
    fireEvent.submit(searchForm);
    expect(within(searchForm).getByRole('alert').textContent).toBe('That line has no instruction.');
    fireEvent.change(kinds, { target: { value: 'memory' } });
    fireEvent.change(within(searchForm).getByRole('textbox', { name: 'Start' }), { target: { value: 'zz' } });
    fireEvent.submit(searchForm);
    expect(within(searchForm).getByRole('alert').textContent).toBe('Enter the start address in hexadecimal (0000–FFFF).');
    expect(searchForm.textContent).not.toMatch(japanese);
  });
});
