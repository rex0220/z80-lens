import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { App } from '../../../src/ui/App';
import { CpmApp } from '../../../src/ui/CpmApp';
import type { Lang } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { ModeToggle } from '../../../src/ui/panels/ModeToggle';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 操作の帯の骨組み（docs/architecture.md SU1-3）。ヘッダーの中は、題・残す部分・流れる部分の 3 つ。
// 残す部分（実行の行と履歴の行）は、ページをスクロールしても画面の上に残る。
// happy-dom は、位置の指定の効き目を計算しないので、ここでは、どの部分に何が入っているかと、
// 指定が付いていることだけを確かめる。効き目（残ること）は、実際のブラウザで見る。

const KIT = buildCpmKit(CPM_PARTS);

/** 0x0000: XOR A / 0x0001: INC A / 0x0002: OUT (0x10),A / 0x0004: JR 0x0001 */
const COUNTER = `
        ORG  0x0000
START:  XOR  A
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
`;

type Mode = 'standard' | 'cpm';
const MODES: readonly Mode[] = ['standard', 'cpm'];

afterEach(cleanup);

async function renderMode(mode: Mode, lang: Lang = 'ja'): Promise<Workbench> {
  const clock = new FakeClock();
  if (mode === 'cpm') {
    const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
    render(<CpmApp workbench={workbench} initialLang={lang} onLeave={() => undefined} />);
    return workbench;
  }
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(COUNTER)).status).toBe('loaded');
  // 実際の画面（ModeShell）と同じく、モードの切り替えを題の部分に入れる。
  render(
    <App
      workbench={workbench}
      initialLang={lang}
      modeControl={<ModeToggle mode="standard" onSelect={() => undefined} />}
    />,
  );
  return workbench;
}

function part(name: 'title' | 'bar' | 'run' | 'rest'): HTMLElement {
  const elements = document.querySelectorAll<HTMLElement>(`[data-control="${name}"]`);
  expect(elements).toHaveLength(1);
  return elements[0]!;
}

function historyRow(): HTMLElement {
  const elements = document.querySelectorAll<HTMLElement>('[data-history="controls"]');
  expect(elements).toHaveLength(1);
  return elements[0]!;
}

function classes(element: Element): string[] {
  return Array.from(element.classList);
}

/** ヘッダーの中の、押せるもの・選べるものを、文書の中の順に、短い名前で並べる。 */
function controlOrder(): string[] {
  const header = document.querySelector('header');
  if (header === null) {
    throw new Error('no header');
  }
  return Array.from(header.querySelectorAll<HTMLElement>('button, select, input'), (element) => {
    if (element instanceof HTMLInputElement) {
      return `input:${element.type}`;
    }
    if (element instanceof HTMLSelectElement) {
      return 'select';
    }
    return (element.textContent ?? '').replace(/^[▸▾▶⏸]\s*/u, '').replace(/（.*$/u, '');
  });
}

describe.each(MODES)('操作の帯の骨組み（%s）', (mode) => {
  it('ヘッダーの中は、上から、題・残す部分・流れる部分。ヘッダーは箱を作らない', async () => {
    await renderMode(mode);
    const header = document.querySelector('header');
    expect(header).not.toBeNull();
    expect(Array.from(header!.children)).toEqual([part('title'), part('bar'), part('rest')]);
    // 箱を作らないので、3 つの部分が、ページの入れ物（ページ全体の高さ）の中で並ぶ。
    expect(classes(header!)).toEqual(['contents']);
    expect(within(part('title')).getByRole('heading', { level: 1 }).textContent).toBe('Z80 Lens');
  });

  it('副題は、標準モードの、1 画面の並びの幅の始めのほう（80〜90rem）だけ、出さない（S4b-40）', async () => {
    await renderMode(mode);
    const tagline = within(part('title')).getByText('See inside every instruction.');
    // 題の部分に置くものがいちばん多いのは、標準モード（「Intel HEX を開く…」）。ほかのモードは、1 行に収まる。
    const hiding = classes(tagline).filter((name) => /hidden|sr-only/.test(name));
    expect(hiding).toEqual(mode === 'standard' ? ['xl:max-[90rem]:hidden'] : []);
  });

  it('残す部分に入っているのは、実行の行と履歴の行だけ', async () => {
    await renderMode(mode);
    const bar = part('bar');
    expect(Array.from(bar.children)).toEqual([part('run'), historyRow()]);

    const run = within(part('run'));
    for (const name of ['▶ Run', '⏸ Pause', 'Step Back', 'Step', 'Reset']) {
      expect(run.getByRole('button', { name })).toBeDefined();
    }
    expect(run.getByRole('combobox', { name: '速度' })).toBeDefined();
    expect(run.queryByRole('slider')).toBeNull();

    const history = within(historyRow());
    expect(history.getByRole('slider', { name: '履歴の位置' })).toBeDefined();
    expect(historyRow().querySelector('[data-history="position"]')).not.toBeNull();
    expect(history.getByRole('button', { name: '最新へ' })).toBeDefined();
    expect(history.getByRole('checkbox', { name: '履歴を記録' })).toBeDefined();
    // 履歴の行のボタンは「最新へ」だけ（「検索」の開閉は、流れる部分）。
    expect(history.getAllByRole('button')).toHaveLength(1);
  });

  it('流れる部分に入っているのは、「検索」の開閉・Watchpoint・状態の表示', async () => {
    await renderMode(mode);
    const rest = within(part('rest'));
    expect(rest.getByRole('button', { name: '検索' }).getAttribute('aria-expanded')).toBe('false');
    expect(rest.getByRole('button', { name: /ウォッチポイント/ })).toBeDefined();
    expect(rest.getByRole('status')).toBeDefined();
    expect(within(part('bar')).queryByRole('status')).toBeNull();
    expect(within(part('bar')).queryByRole('button', { name: '検索' })).toBeNull();
    expect(within(part('bar')).queryByRole('button', { name: /ウォッチポイント/ })).toBeNull();
    expect(rest.queryByRole('button', { name: /Run/ })).toBeNull();
    expect(rest.queryByRole('slider')).toBeNull();
  });

  it('「検索」を開くと、欄は流れる部分の中（ボタンのすぐ下）に出て、ボタンが欄を指す', async () => {
    await renderMode(mode);
    const toggle = within(part('rest')).getByRole('button', { name: '検索' });
    expect(toggle.getAttribute('aria-controls')).toBeNull();
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const form = screen.getByRole('form', { name: '履歴の検索' });
    expect(part('rest').contains(form)).toBe(true);
    expect(part('bar').contains(form)).toBe(false);
    expect(toggle.getAttribute('aria-controls')).toBe(form.id);
    expect(toggle.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const watch = within(part('rest')).getByRole('button', { name: /ウォッチポイント/ });
    expect(form.compareDocumentPosition(watch) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('操作の順（文書の中の順）は、分ける前と同じ: 実行 → 速度 → 履歴 → 検索 → Watchpoint', async () => {
    await renderMode(mode);
    const order = controlOrder();
    const start = order.indexOf('Run');
    expect(start).toBeGreaterThan(0);
    expect(order.slice(start)).toEqual([
      'Run',
      'Pause',
      'Step Back',
      'Step',
      'Reset',
      'select',
      'input:range',
      '最新へ',
      'input:checkbox',
      '検索',
      'ウォッチポイント',
    ]);
    // 題の部分のもの（サンプル・HEX・並び・モード・言語）は、この順で、すべて、実行の操作より前。
    // （`input:file` は、「Intel HEX を開く…」のボタンが開く、見えない入力。並びの選ぶ欄は、モードの
    // 切り替えのすぐ前。docs/architecture.md SU3-3 (a)。）
    expect(order.slice(0, start)).toEqual(
      mode === 'cpm'
        ? ['select', 'select', '標準', 'CP/M', 'LrexOS', 'JA', 'EN']
        : ['select', 'Intel HEX を開く…', 'input:file', 'select', '標準', 'CP/M', 'LrexOS', 'JA', 'EN'],
    );
    const title = part('title');
    for (const element of Array.from(title.querySelectorAll('button, select, input'))) {
      expect(element.compareDocumentPosition(part('run')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('過去の位置のしるしは、残る実行の行に出る', async () => {
    const workbench = await renderMode(mode);
    expect(document.querySelector('[data-history="past"]')).toBeNull();
    act(() => {
      workbench.step();
      workbench.step();
      workbench.stepBack();
    });
    const badge = document.querySelector('[data-history="past"]');
    expect(badge).not.toBeNull();
    expect(part('run').contains(badge)).toBe(true);
  });

  it('幅 1024px 以上では、残す部分がまとめて残る。それより狭い画面では、実行の行だけが残る', async () => {
    await renderMode(mode);
    // 広い画面: 残す部分が、画面の上の端に残る。狭い画面では、箱を作らない（中の行が、ページの入れ物の中で並ぶ）。
    expect(classes(part('bar'))).toEqual(expect.arrayContaining(['contents', 'lg:sticky', 'lg:top-0', 'lg:z-[100]', 'lg:flex']));
    expect(classes(part('bar'))).not.toContain('sticky');
    // 狭い画面: 実行の行だけが、画面の上の端に残る。
    expect(classes(part('run'))).toEqual(
      expect.arrayContaining(['max-lg:sticky', 'max-lg:top-0', 'max-lg:z-[100]', 'max-lg:bg-panel']),
    );
    // 履歴の行と、流れる部分には、残る指定が無い。
    for (const element of [historyRow(), part('rest'), part('title')]) {
      expect(classes(element).filter((name) => name.includes('sticky'))).toEqual([]);
    }
    // 残る帯は、下のパネルが透けないように、塗ってある。
    expect(classes(part('bar'))).toContain('lg:bg-panel');
  });

  it('残る帯は、縦に並ぶ 1 つの箱として、枠と塗りを持つ。狭い画面では、行のそれぞれが枠と塗りを持つ', async () => {
    await renderMode(mode);
    // 広い画面: 残す部分が、実行の行と履歴の行を縦に並べる箱になり、左右と上下の枠・塗り・内側の余白を持つ。
    expect(classes(part('bar'))).toEqual(
      expect.arrayContaining(['lg:flex-col', 'lg:gap-3', 'lg:border', 'lg:border-line', 'lg:bg-panel', 'lg:px-4', 'lg:py-2']),
    );
    // 狭い画面: 残る実行の行が、四方の枠・塗り・内側の余白を持つ。
    expect(classes(part('run'))).toEqual(
      expect.arrayContaining(['max-lg:border', 'max-lg:border-line', 'max-lg:bg-panel', 'max-lg:px-4', 'max-lg:py-2']),
    );
    // 狭い画面: 流れる履歴の行は、左右の枠と塗りで、上下の部分とつながって見える。
    expect(classes(historyRow())).toEqual(
      expect.arrayContaining(['max-lg:border-x', 'max-lg:border-line', 'max-lg:bg-panel', 'max-lg:px-4', 'max-lg:pt-3']),
    );
    // 広い画面では、行そのものは枠も塗りも持たない（箱が持つ）。どの幅でも効く枠・塗りの指定は、行には無い。
    for (const row of [part('run'), historyRow()]) {
      expect(classes(row).filter((name) => /^(border|bg-|p[xytb]?-)/.test(name))).toEqual([]);
    }
    expect(classes(part('bar')).filter((name) => /^(border|bg-|p[xytb]?-|flex)/.test(name))).toEqual([]);
    // 角の丸みは、残る帯と、その中の行には付けない（上の題・下の流れる部分と、まっすぐつながる）。
    for (const element of [part('bar'), part('run'), historyRow()]) {
      expect(classes(element).filter((name) => name.includes('rounded'))).toEqual([]);
    }
    // 上の題と、下の流れる部分も、同じ枠の色と塗り。
    for (const element of [part('title'), part('rest')]) {
      expect(classes(element)).toEqual(expect.arrayContaining(['border', 'border-line', 'bg-panel', 'px-4']));
    }
  });

  it('実行の行と履歴の行は、横に並んで、幅が足りなければ折り返す。流れる部分は、縦に並ぶ', async () => {
    await renderMode(mode);
    // 実行の行: 横に並べ、折り返し、縦の真ん中でそろえ、あいだを空ける（狭い画面では、3〜4 行に折り返す）。
    expect(classes(part('run'))).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'items-center', 'gap-2']));
    // 履歴の行: 同じく、横に並べて折り返す。あいだは、横と縦で別。
    expect(classes(historyRow())).toEqual(
      expect.arrayContaining(['flex', 'flex-wrap', 'items-center', 'gap-x-3', 'gap-y-2']),
    );
    // 行には、折り返さない指定も、縦に並べる指定も無い（幅ごとの指定も含めて）。
    for (const row of [part('run'), historyRow()]) {
      expect(classes(row).filter((name) => /(^|:)flex-(nowrap|col|row-reverse|col-reverse|wrap-reverse)$/.test(name))).toEqual([]);
      expect(classes(row).filter((name) => /(^|:)(hidden|block|grid|inline|contents)$/.test(name))).toEqual([]);
    }
    // 流れる部分: 「検索」の開閉・検索の欄・Watchpoint・状態の行を、縦に並べて、あいだを空ける。
    expect(classes(part('rest'))).toEqual(expect.arrayContaining(['flex', 'flex-col', 'gap-3']));
    expect(classes(part('rest')).filter((name) => /(^|:)(hidden|contents)$/.test(name))).toEqual([]);
  });

  it('ヘッダーの 3 つの部分は、すき間なしでつながり、知らせの帯と main のあいだには、すき間がある', async () => {
    await renderMode(mode);
    const container = document.querySelector('header')?.parentElement;
    expect(container).not.toBeNull();
    // すき間は、直接の中身（箱を作らないヘッダーの後ろの、知らせの帯と main）の上の余白で取る。
    expect(classes(container!)).toContain('[&>*+*]:mt-3');
    expect(classes(container!).filter((name) => /^gap-/.test(name))).toEqual([]);
    expect(container!.querySelector(':scope > main')).not.toBeNull();
    // 角の丸みは、上の端（題）と下の端（流れる部分）だけ。
    expect(classes(part('title'))).toEqual(expect.arrayContaining(['rounded-t-lg', 'border-b-0']));
    expect(classes(part('rest'))).toEqual(expect.arrayContaining(['rounded-b-lg', 'border-t-0']));
  });
});

describe('操作の帯の骨組み: 言語', () => {
  it.each(MODES)('英語でも、同じ部分に同じものが入る（%s）', async (mode) => {
    await renderMode(mode, 'en');
    expect(within(part('run')).getByRole('combobox', { name: 'Speed' })).toBeDefined();
    expect(within(historyRow()).getByRole('button', { name: 'Go to latest' })).toBeDefined();
    expect(within(historyRow()).getAllByRole('button')).toHaveLength(1);
    expect(within(part('rest')).getByRole('button', { name: 'Search' })).toBeDefined();
  });
});
