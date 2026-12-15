import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// メモリとスタックのパネルの煙テスト。
// 操作が表示に出ること、直前の命令の読み書きが印になることを確かめる。
// 細かいロジックは tests/ui/model/ で、見た目とスクロールの位置合わせは実際のブラウザで確かめる。
//
// テスト環境（happy-dom）は配置を計算しないので、枠の高さは 0 として測られる。
// そのときメモリのパネルは「16 行が見えている」とみなし、後ろに 4 行の余分を付けて 20 行を描く。
// スクロール位置は、代入した値がそのまま残る（実際のブラウザのように端で止まらない）。

/**
 * 0x0000: LD SP,0x8000 / 0x0003: LD BC,0x1234 / 0x0006: PUSH BC / 0x0007: POP DE
 * 0x0008: LD A,(0x4000) / 0x000B: LD HL,0x4005 / 0x000E: INC (HL) / 0x000F: LD (0x0020),A
 * 0x0012: HALT
 */
const PROGRAM = `
        ORG  0x0000
        LD   SP,0x8000
        LD   BC,0x1234
        PUSH BC
        POP  DE
        LD   A,(0x4000)
        LD   HL,0x4005
        INC  (HL)
        LD   (0x0020),A
        HALT
`;

/** 0x0000: LD SP,0x8000 / 0x0003: PUSH BC / 0x0004: JR 0x0003 */
const PUSH_LOOP = `
        ORG  0x0000
        LD   SP,0x8000
LOOP:   PUSH BC
        JR   LOOP
`;

/** 0x0000: LD HL,0x4000 / 0x0003: INC (HL) / 0x0004: JR 0x0003 */
const COUNT_LOOP = `
        ORG  0x0000
        LD   HL,0x4000
LOOP:   INC  (HL)
        JR   LOOP
`;

afterEach(cleanup);

interface Screen {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderApp(source: string = PROGRAM): Promise<Screen> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang="ja" />);
  return { workbench, clock };
}

function step(times = 1): void {
  for (let count = 0; count < times; count++) {
    fireEvent.click(screen.getByRole('button', { name: 'Step' }));
  }
}

function memoryPanel(): HTMLElement {
  return screen.getByRole('region', { name: 'メモリ' });
}

function stackPanel(): HTMLElement {
  return screen.getByRole('region', { name: 'スタック' });
}

function memoryButton(name: string): HTMLButtonElement {
  return within(memoryPanel()).getByRole('button', { name });
}

function addressInput(): HTMLInputElement {
  return within(memoryPanel()).getByRole<HTMLInputElement>('textbox', { name: '番地' });
}

function jumpTo(text: string): void {
  fireEvent.change(addressInput(), { target: { value: text } });
  fireEvent.click(memoryButton('移動'));
}

/** 描かれているメモリの行の、先頭のアドレス。 */
function rowAddresses(): string[] {
  return Array.from(
    memoryPanel().querySelectorAll('tr[data-row-address]'),
    (row) => row.getAttribute('data-row-address') ?? '',
  );
}

function memoryCell(address: string): HTMLElement {
  const cell = memoryPanel().querySelector<HTMLElement>(`td[data-address="${address}"]`);
  if (cell === null) {
    throw new Error(`No memory cell: ${address}`);
  }
  return cell;
}

/** 行 `address` の文字: [番地, 領域, 16 バイトを空白でつないだもの, ASCII]。 */
function memoryRow(address: string): string[] {
  const row = memoryPanel().querySelector(`tr[data-row-address="${address}"]`);
  if (row === null) {
    throw new Error(`No memory row: ${address}`);
  }
  const cells = Array.from(row.children, (cell) => cell.textContent ?? '');
  return [cells[0] ?? '', cells[1] ?? '', cells.slice(2, 18).join(' '), cells[18] ?? ''];
}

/** 直前の命令のアクセスが付いているセルを `アドレス:種類` にして並べる。 */
function accessedCells(): string[] {
  return Array.from(
    memoryPanel().querySelectorAll('td[data-access]'),
    (cell) => `${cell.getAttribute('data-address')}:${cell.getAttribute('data-access')}`,
  );
}

function targetCells(): string[] {
  return Array.from(
    memoryPanel().querySelectorAll('td[data-target="true"]'),
    (cell) => cell.getAttribute('data-address') ?? '',
  );
}

/** 「直前の命令」の行を、種類ごとに `種類: 名前 範囲 範囲…` にする。 */
function accessSummary(): string[] {
  const summary = memoryPanel().querySelector('[data-memory-access="summary"]');
  if (summary === null) {
    throw new Error('No access summary');
  }
  return Array.from(summary.querySelectorAll('[data-access-kind]'), (group) => {
    const label = group.querySelector('span:nth-of-type(2)')?.textContent ?? '';
    const ranges = Array.from(group.querySelectorAll('button'), (button) => button.textContent ?? '');
    return `${group.getAttribute('data-access-kind')}: ${label} ${ranges.join(' ')}`;
  });
}

function followCheckbox(): HTMLInputElement {
  return within(memoryPanel()).getByRole<HTMLInputElement>('checkbox', { name: '読み書きした場所へ移動' });
}

/** 読み上げ専用の文字（sr-only）を除いた、目に見える文字。 */
function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('.sr-only')) {
    hidden.remove();
  }
  return copy.textContent ?? '';
}

/**
 * スタックの行を `位置|番地|値` にして並べる。SP の行は先頭に `>`、アクセスがあれば末尾に `(種類)`。
 * 番地の端の区切りは `----`。
 */
function stackRows(): string[] {
  return Array.from(stackPanel().querySelectorAll('tbody tr'), (row) => {
    if (row.getAttribute('data-stack-wrap') !== null) {
      return '----';
    }
    const cells = Array.from(row.children, visibleText);
    const access = row.getAttribute('data-access');
    return `${cells[0]}${cells[1]}|${cells[2]}|${cells[3]}${access === null ? '' : `(${access})`}`.replace(
      '▶',
      '>',
    );
  });
}

describe('メモリのパネル', () => {
  it('先頭の 20 行を、番地・領域・16 バイト・ASCII で表示する', async () => {
    await renderApp();
    const rows = rowAddresses();
    expect(rows).toHaveLength(20);
    expect(rows[0]).toBe('0000');
    expect(rows[1]).toBe('0010');
    expect(rows.at(-1)).toBe('0130');
    expect(memoryRow('0000')).toEqual([
      '0000',
      'ROM',
      '31 00 80 01 34 12 C5 D1 3A 00 40 21 05 40 34 32',
      '1...4...:.@!.@42',
    ]);
    expect(memoryRow('0010')[2]).toBe('20 00 76 00 00 00 00 00 00 00 00 00 00 00 00 00');
  });

  it('見出しの行に、列の位置（+0〜+F）を出す', async () => {
    await renderApp();
    const headers = within(memoryPanel())
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual([
      '番地', '領域', '+0', '+1', '+2', '+3', '+4', '+5', '+6', '+7',
      '+8', '+9', '+A', '+B', '+C', '+D', '+E', '+F', 'ASCII',
    ]);
  });

  it('スクロールする枠に名前を付け、表には全体の行数を伝える', async () => {
    await renderApp();
    const group = within(memoryPanel()).getByRole('group', { name: 'メモリの内容' });
    expect(group.getAttribute('tabindex')).toBe('0');
    expect(within(group).getByRole('table').getAttribute('aria-rowcount')).toBe('4097');
  });

  it('描いていない行のぶんは、高さだけを持つ行で埋める', async () => {
    await renderApp();
    const spacers = (): string[] =>
      Array.from(
        memoryPanel().querySelectorAll<HTMLElement>('tbody tr[aria-hidden="true"]'),
        (row) => row.style.height,
      );
    // 先頭: 後ろだけ（4096 - 20 行 × 22px）。
    expect(spacers()).toEqual([`${(4096 - 20) * 22}px`]);
    jumpTo('4000');
    // 0x4000（1024 行目）がいちばん上: 前に 1020 行、24 行（余分 4 + 16 + 余分 4）を描いて、後ろに残り。
    expect(spacers()).toEqual([`${1020 * 22}px`, `${(4096 - 1020 - 24) * 22}px`]);
    expect(rowAddresses()).toHaveLength(24);
    jumpTo('FFFF');
    // 最後の行がいちばん上: 前だけ。
    expect(spacers()).toEqual([`${4091 * 22}px`]);
    expect(rowAddresses()).toEqual(['FFB0', 'FFC0', 'FFD0', 'FFE0', 'FFF0']);
  });

  it('枠をスクロールすると、その位置の行を描く', async () => {
    await renderApp();
    const group = within(memoryPanel()).getByRole('group', { name: 'メモリの内容' });
    group.scrollTop = 0x100 * 22;
    fireEvent.scroll(group);
    // 0x1000 の行がいちばん上。前の余分の 4 行を含む。
    expect(rowAddresses().slice(0, 5)).toEqual(['0FC0', '0FD0', '0FE0', '0FF0', '1000']);
    expect(rowAddresses()).toHaveLength(24);
    // 移動の印は付かない。
    expect(targetCells()).toEqual([]);
  });

  describe('番地を入力して移動する', () => {
    it('入力した番地の行をいちばん上に出し、そのバイトに印を付ける', async () => {
      await renderApp();
      jumpTo('4005');
      // 前の余分の 4 行を含む。
      expect(rowAddresses().slice(0, 6)).toEqual(['3FC0', '3FD0', '3FE0', '3FF0', '4000', '4010']);
      expect(within(memoryPanel()).getByRole('group', { name: 'メモリの内容' }).scrollTop).toBe(0x400 * 22);
      expect(targetCells()).toEqual(['4005']);
      expect(memoryCell('4005').className).toContain('ring-2');
      expect(memoryCell('4004').className).not.toContain('ring-2');
    });

    it('同じ行の別の番地へ移動したら、印を付け替える', async () => {
      await renderApp();
      jumpTo('4005');
      jumpTo('4006');
      expect(targetCells()).toEqual(['4006']);
      expect(memoryCell('4005').className).not.toContain('ring-2');
      expect(memoryCell('4006').className).toContain('ring-2');
    });

    it('ROM と RAM を、文字と色で区別する', async () => {
      await renderApp();
      jumpTo('4000');
      expect(memoryRow('3FF0')[1]).toBe('ROM');
      expect(memoryRow('4000')[1]).toBe('RAM');
      expect(memoryCell('3FFF').getAttribute('data-kind')).toBe('rom');
      expect(memoryCell('4000').getAttribute('data-kind')).toBe('ram');
      expect(memoryCell('3FFF').className).toContain('text-rom');
      expect(memoryCell('4000').className).not.toContain('text-rom');
    });

    it('Enter（フォームの送信）でも移動する', async () => {
      await renderApp();
      fireEvent.change(addressInput(), { target: { value: '0x8000' } });
      const form = addressInput().closest('form');
      expect(form).not.toBeNull();
      fireEvent.submit(form as HTMLFormElement);
      expect(targetCells()).toEqual(['8000']);
      expect(rowAddresses()[4]).toBe('8000');
    });

    it('16 進数として読めない入力は、移動せずにエラーを出す', async () => {
      await renderApp();
      jumpTo('4000');
      jumpTo('xyz');
      const alert = within(memoryPanel()).getByRole('alert');
      expect(alert.textContent).toBe('番地は 16 進数（0000〜FFFF）で入力してください。');
      expect(addressInput().getAttribute('aria-invalid')).toBe('true');
      expect(addressInput().getAttribute('aria-describedby')).toBe(alert.id);
      expect(targetCells()).toEqual(['4000']);
      expect(rowAddresses()[4]).toBe('4000');
    });

    it('入力し直すとエラーが消え、正しい番地なら移動できる', async () => {
      await renderApp();
      jumpTo('10000');
      expect(within(memoryPanel()).queryByRole('alert')).not.toBeNull();
      fireEvent.change(addressInput(), { target: { value: '100' } });
      expect(within(memoryPanel()).queryByRole('alert')).toBeNull();
      expect(addressInput().getAttribute('aria-invalid')).toBe('false');
      expect(addressInput().getAttribute('aria-describedby')).toBeNull();
      fireEvent.click(memoryButton('移動'));
      expect(within(memoryPanel()).queryByRole('alert')).toBeNull();
      expect(targetCells()).toEqual(['0100']);
    });

    it('エラーが無いあいだは、エラーの文も aria-invalid も出さない', async () => {
      await renderApp();
      expect(within(memoryPanel()).queryByRole('alert')).toBeNull();
      expect(addressInput().getAttribute('aria-invalid')).toBe('false');
    });
  });

  describe('移動のボタン', () => {
    it('領域ごとのボタンで、その領域の先頭へ移動する', async () => {
      await renderApp();
      fireEvent.click(memoryButton('RAM 4000'));
      expect(targetCells()).toEqual(['4000']);
      expect(rowAddresses()[4]).toBe('4000');
      fireEvent.click(memoryButton('ROM 0000'));
      expect(targetCells()).toEqual(['0000']);
      expect(rowAddresses()[0]).toBe('0000');
    });

    it('PC のボタンで、次に実行する命令の場所へ移動する', async () => {
      await renderApp();
      jumpTo('4000');
      step(2);
      fireEvent.click(memoryButton('PC'));
      expect(targetCells()).toEqual(['0006']);
      expect(rowAddresses()[0]).toBe('0000');
      expect(memoryButton('PC').title).toBe('0006 へ移動');
    });

    it('SP のボタンで、スタックの一番上へ移動する', async () => {
      await renderApp();
      step(3);
      fireEvent.click(memoryButton('SP'));
      expect(memoryButton('SP').title).toBe('7FFE へ移動');
      expect(targetCells()).toEqual(['7FFE']);
      expect(rowAddresses()[4]).toBe('7FF0');
    });
  });

  describe('直前の命令の読み書き', () => {
    it('実行前は「メモリの読み書きなし」', async () => {
      await renderApp();
      expect(accessedCells()).toEqual([]);
      expect(accessSummary()).toEqual([]);
      expect(memoryPanel().querySelector('[data-memory-access="summary"]')?.textContent).toBe(
        '直前の命令:メモリの読み書きなし',
      );
    });

    it('取り出した命令のバイトに、取り出しの印を付ける', async () => {
      await renderApp();
      step();
      expect(accessedCells()).toEqual(['0000:fetch', '0001:fetch', '0002:fetch']);
      expect(accessSummary()).toEqual(['fetch: 命令の取り出し 0000–0002']);
      expect(memoryCell('0000').title).toBe('0000: 命令の取り出し');
      expect(memoryCell('0000').className).toContain('decoration-dotted');
      expect(memoryCell('0003').title).toBe('');
      expect(memoryPanel().querySelector('[data-memory-access="summary"]')?.textContent).not.toContain(
        'メモリの読み書きなし',
      );
    });

    it('書き込んだ場所へ移動して、書き込みの印を付ける（PUSH）', async () => {
      await renderApp();
      step(3);
      // 0x7FFE の行（7FF0）の 2 行上がいちばん上。前の余分の 4 行を含む。
      expect(rowAddresses().slice(4, 7)).toEqual(['7FD0', '7FE0', '7FF0']);
      expect(accessedCells()).toEqual(['7FFE:write', '7FFF:write']);
      expect(memoryCell('7FFE').textContent).toBe('34');
      expect(memoryCell('7FFF').textContent).toBe('12');
      expect(memoryCell('7FFF').className).toContain('bg-mem-write');
      expect(memoryCell('7FFF').title).toBe('7FFF: 書き込み');
      expect(accessSummary()).toEqual(['fetch: 命令の取り出し 0006', 'write: 書き込み 7FFE–7FFF']);
    });

    it('読み出した場所に、読み出しの印を付ける（POP、LD A,(nn)）', async () => {
      await renderApp();
      step(4);
      expect(accessedCells()).toEqual(['7FFE:read', '7FFF:read']);
      expect(memoryCell('7FFE').className).toContain('bg-mem-read');
      expect(accessSummary()).toEqual(['fetch: 命令の取り出し 0007', 'read: 読み出し 7FFE–7FFF']);
      step();
      // 0x4000 の行の 2 行上がいちばん上。
      expect(rowAddresses().slice(4, 7)).toEqual(['3FE0', '3FF0', '4000']);
      expect(accessedCells()).toEqual(['4000:read']);
      expect(accessSummary()).toEqual(['fetch: 命令の取り出し 0008–000A', 'read: 読み出し 4000']);
    });

    it('読んでから書いたバイトは、書き込みとして示し、新しい値を表示する（INC (HL)）', async () => {
      await renderApp();
      step(7);
      expect(accessedCells()).toEqual(['4005:write']);
      expect(memoryCell('4005').textContent).toBe('01');
      expect(memoryRow('4000')[2]).toBe('00 00 00 00 00 01 00 00 00 00 00 00 00 00 00 00');
      expect(accessSummary()).toEqual(['fetch: 命令の取り出し 000E', 'write: 書き込み 4005']);
    });

    it('ROM への書き込みは、書けなかった書き込みとして示す', async () => {
      await renderApp();
      step(8);
      // 0x0020 の行は 2 行目なので、先頭から表示される。
      expect(rowAddresses()[0]).toBe('0000');
      expect(accessedCells()).toEqual(['000F:fetch', '0010:fetch', '0011:fetch', '0020:blocked']);
      expect(memoryCell('0020').textContent).toBe('00');
      expect(memoryCell('0020').className).toContain('outline-dashed');
      expect(memoryCell('0020').title).toBe('0020: 書けなかった書き込み');
      expect(accessSummary()).toEqual([
        'fetch: 命令の取り出し 000F–0011',
        'blocked: 書けなかった書き込み 0020',
      ]);
    });

    it('Reset すると、印が消える', async () => {
      await renderApp();
      step(3);
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      expect(accessedCells()).toEqual([]);
      expect(accessSummary()).toEqual([]);
    });

    it('「直前の命令」の範囲のボタンで、その場所へ移動する', async () => {
      await renderApp();
      step(3);
      fireEvent.click(memoryButton('ROM 0000'));
      expect(rowAddresses()[0]).toBe('0000');
      fireEvent.click(memoryButton('7FFE–7FFF'));
      expect(targetCells()).toEqual(['7FFE']);
      expect(rowAddresses()[4]).toBe('7FF0');
      fireEvent.click(memoryButton('0006'));
      expect(targetCells()).toEqual(['0006']);
      expect(rowAddresses()[0]).toBe('0000');
    });
  });

  describe('読み書きした場所へ移動', () => {
    it('最初はオン', async () => {
      await renderApp();
      expect(followCheckbox().checked).toBe(true);
    });

    it('読み書きした場所が見えていれば、動かさない', async () => {
      await renderApp();
      jumpTo('7F80');
      const before = rowAddresses();
      // PUSH は 0x7FFE〜0x7FFF に書く: 0x7F80 がいちばん上なら、見えている 16 行に入っている。
      step(3);
      expect(rowAddresses()).toEqual(before);
      expect(accessedCells()).toEqual(['7FFE:write', '7FFF:write']);
    });

    it('命令の取り出しだけの命令では、動かさない', async () => {
      await renderApp();
      jumpTo('4000');
      const before = rowAddresses();
      step(2);
      expect(rowAddresses()).toEqual(before);
    });

    it('オフにすると、読み書きがあっても動かさない', async () => {
      await renderApp();
      fireEvent.click(followCheckbox());
      expect(followCheckbox().checked).toBe(false);
      step(3);
      expect(rowAddresses()[0]).toBe('0000');
      // 見えているのは、PUSH BC の命令のバイトだけ。
      expect(accessedCells()).toEqual(['0006:fetch']);
      // 書き込みの印は付いているので、移動すれば見える。
      fireEvent.click(memoryButton('7FFE–7FFF'));
      expect(accessedCells()).toEqual(['7FFE:write', '7FFF:write']);
    });

    it('オンに戻すと、直前の命令が読み書きした場所へ移動する', async () => {
      await renderApp();
      fireEvent.click(followCheckbox());
      step(3);
      expect(rowAddresses()[0]).toBe('0000');
      fireEvent.click(followCheckbox());
      expect(rowAddresses().slice(4, 7)).toEqual(['7FD0', '7FE0', '7FF0']);
    });
  });

  it('連続実行中は、フレームごとにメモリの内容を表示し直す', async () => {
    const { workbench, clock } = await renderApp(COUNT_LOOP);
    jumpTo('4000');
    expect(memoryCell('4000').textContent).toBe('00');
    fireEvent.click(screen.getByRole('button', { name: /Run/ }));
    const seen = new Set<string>();
    for (let frame = 0; frame < 30; frame++) {
      act(() => clock.frame(100));
      const shown = memoryCell('4000').textContent ?? '';
      // 画面の値は、そのフレームが終わった時点のメモリと一致する。
      expect(Number.parseInt(shown, 16)).toBe(workbench.board.memory.peek(0x4000));
      seen.add(shown);
    }
    act(() => workbench.pause());
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('スタックのパネル', () => {
  it('リセット直後（SP = 0xFFFF）: SP の行を示し、番地の端に区切りを入れる', async () => {
    await renderApp();
    expect(within(stackPanel()).getByText('SP = FFFF')).toBeDefined();
    // 0xFFFF の行は、下位が 0xFFFF（0x00）、上位が 0x0000（0x31）。
    expect(stackRows()).toEqual([
      'SP+6|0005|C512',
      'SP+4|0003|3401',
      'SP+2|0001|8000',
      '----',
      '>SP|FFFF|3100',
      'SP-2|FFFD|0000',
      'SP-4|FFFB|0000',
      'SP-6|FFF9|0000',
      'SP-8|FFF7|0000',
      'SP-10|FFF5|0000',
      'SP-12|FFF3|0000',
      'SP-14|FFF1|0000',
      'SP-16|FFEF|0000',
    ]);
    expect(stackPanel().querySelector('[data-stack-wrap]')?.textContent).toBe(
      '番地の端（上が 0000 側、下が FFFF 側）',
    );
  });

  it('見出しと、向きの説明を出す', async () => {
    await renderApp();
    const headers = within(stackPanel())
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual(['SP の位置', '位置', '番地', '値（16bit）', '直前の命令']);
    expect(stackPanel().textContent).toContain('上ほど大きい番地。');
  });

  it('SP の行だけに、印と読み上げ用の説明を付ける', async () => {
    await renderApp();
    step();
    const current = stackPanel().querySelectorAll('tr[aria-current="true"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.getAttribute('data-stack-address')).toBe('8000');
    expect(current[0]?.getAttribute('data-position')).toBe('sp');
    expect(current[0]?.textContent).toContain('SP （スタックの一番上）');
    expect(current[0]?.className).toContain('bg-current');
    const others = Array.from(stackPanel().querySelectorAll('tr[data-stack-address]')).filter(
      (row) => row !== current[0],
    );
    expect(others).toHaveLength(11);
    for (const row of others) {
      expect(row.textContent).not.toContain('▶');
      expect(row.textContent).not.toContain('スタックの一番上');
      expect(row.className).not.toContain('bg-current');
    }
    expect(stackPanel().querySelectorAll('tr[data-position="above"]')).toHaveLength(3);
    expect(stackPanel().querySelectorAll('tr[data-position="below"]')).toHaveLength(8);
    expect(stackPanel().querySelector('tr[data-position="below"]')?.className).toContain('text-faint');
    expect(stackPanel().querySelector('tr[data-position="above"]')?.className).not.toContain('text-faint');
  });

  it('PUSH で SP の印が下へ進み、積んだ値に書き込みの印が付く。POP で戻る', async () => {
    await renderApp();
    step(2);
    expect(within(stackPanel()).getByText('SP = 8000')).toBeDefined();
    expect(stackRows().slice(0, 6)).toEqual([
      'SP+6|8006|0000',
      'SP+4|8004|0000',
      'SP+2|8002|0000',
      '>SP|8000|0000',
      'SP-2|7FFE|0000',
      'SP-4|7FFC|0000',
    ]);
    expect(stackPanel().querySelector('[data-stack-wrap]')).toBeNull();

    step(); // PUSH BC
    expect(within(stackPanel()).getByText('SP = 7FFE')).toBeDefined();
    // 表示する番地の範囲は動かず、印だけが 1 行下へ動く。
    expect(stackRows().slice(0, 6)).toEqual([
      'SP+8|8006|0000',
      'SP+6|8004|0000',
      'SP+4|8002|0000',
      'SP+2|8000|0000',
      '>SP|7FFE|1234(write)',
      'SP-2|7FFC|0000',
    ]);
    const pushed = stackPanel().querySelector('tr[data-stack-address="7FFE"] td:nth-child(4) span');
    expect(pushed?.className).toContain('bg-mem-write');
    expect(pushed?.getAttribute('title')).toBe('書き込み');
    const untouched = stackPanel().querySelector('tr[data-stack-address="8000"] td:nth-child(4) span');
    expect(untouched?.className).not.toContain('bg-mem-write');
    expect(untouched?.getAttribute('title')).toBeNull();

    step(); // POP DE
    expect(stackRows().slice(0, 6)).toEqual([
      'SP+6|8006|0000',
      'SP+4|8004|0000',
      'SP+2|8002|0000',
      '>SP|8000|0000',
      'SP-2|7FFE|1234(read)',
      'SP-4|7FFC|0000',
    ]);
  });

  it('SP が下の端まで進んだら、表示する範囲を取り直す', async () => {
    await renderApp(PUSH_LOOP);
    step(); // LD SP,0x8000
    const first = (): string | undefined => stackRows()[0];
    // PUSH と JR を 7 回ずつ: SP = 0x7FF2（下から 2 行目）までは動かない。
    step(14);
    expect(within(stackPanel()).getByText('SP = 7FF2')).toBeDefined();
    expect(first()).toBe('SP+20|8006|0000');
    expect(stackRows()[10]).toBe('>SP|7FF2|0000');
    step(); // 8 回目の PUSH: SP = 0x7FF0（いちばん下の行）
    expect(within(stackPanel()).getByText('SP = 7FF0')).toBeDefined();
    expect(first()).toBe('SP+6|7FF6|0000');
    expect(stackRows()[3]).toBe('>SP|7FF0|0000(write)');
    expect(stackRows()).toHaveLength(12);
  });

  it('Reset で SP が戻ると、表示も戻る', async () => {
    await renderApp();
    step(3);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(within(stackPanel()).getByText('SP = FFFF')).toBeDefined();
    expect(stackRows()[4]).toBe('>SP|FFFF|3100');
    expect(stackPanel().querySelectorAll('tr[data-access]')).toHaveLength(0);
  });
});
