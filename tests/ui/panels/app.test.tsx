import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 画面の煙テスト: 主な操作が Workbench につながり、結果が表示に出ることだけを確かめる。
// 細かいロジックは tests/ui/model/ で、見た目は実際のブラウザで確かめる（docs/architecture.md P2-10）。

/** 0x0000: LD A,0x7F / 0x0002: ADD A,0x01 / 0x0004: LD B,A / 0x0005: HALT */
const PROGRAM = `
        ORG  0x0000
        LD   A,0x7F
        ADD  A,0x01
        LD   B,A
        HALT
`;

/** 0x0000: INC A / 0x0001: JR 0x0000 */
const LOOP = `
        ORG  0x0000
LOOP:   INC  A
        JR   LOOP
`;

afterEach(cleanup);

interface Screen {
  readonly workbench: Workbench;
  readonly clock: FakeClock;
}

async function renderApp(source: string): Promise<Screen> {
  const clock = new FakeClock();
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang="ja" />);
  return { workbench, clock };
}

function button(name: RegExp): HTMLButtonElement {
  return screen.getByRole('button', { name });
}

function click(name: RegExp): void {
  fireEvent.click(button(name));
}

/** レジスタ `label` の行（名前、16 進、10 進、2 進）の文字。 */
function registerCells(label: string): string[] {
  const row = document.querySelector(`tr[data-register="${label}"]`);
  if (row === null) {
    throw new Error(`No register row: ${label}`);
  }
  return Array.from(row.querySelectorAll('td'), (cell) => cell.textContent ?? '');
}

function changedRegisters(): string[] {
  return Array.from(
    document.querySelectorAll('tr[data-register][data-changed="true"]'),
    (row) => row.getAttribute('data-register') ?? '',
  );
}

function flag(name: string): { on: boolean; changed: boolean } {
  const badge = document.querySelector(`[data-flag="${name}"]`);
  if (badge === null) {
    throw new Error(`No flag badge: ${name}`);
  }
  return {
    on: badge.getAttribute('data-on') === 'true',
    changed: badge.getAttribute('data-changed') === 'true',
  };
}

function statusText(): string {
  return screen.getByRole('status').textContent ?? '';
}

describe('起動直後の画面', () => {
  it('見出し・操作・パネルがそろっている', async () => {
    await renderApp(PROGRAM);
    expect(screen.getByRole('heading', { level: 1, name: 'Z80 Lens' })).toBeDefined();
    expect(button(/Run/).disabled).toBe(false);
    expect(button(/Pause/).disabled).toBe(true);
    expect(button(/^Step$/).disabled).toBe(false);
    expect(button(/Reset/).disabled).toBe(false);
    expect(screen.getByRole('region', { name: 'レジスタ' })).toBeDefined();
    expect(screen.getByRole('region', { name: 'フラグ' })).toBeDefined();
    expect(statusText()).toBe('停止中');
  });

  it('リセット直後のレジスタとフラグを表示する', async () => {
    await renderApp(PROGRAM);
    expect(registerCells('A')).toEqual(['FF', '255', '1111 1111']);
    expect(registerCells('B')).toEqual(['00', '0', '0000 0000']);
    expect(registerCells("A'")).toEqual(['00', '0', '0000 0000']);
    expect(registerCells('SP')).toEqual(['FFFF', '65535', '1111 1111 1111 1111']);
    expect(registerCells('PC')).toEqual(['0000', '0', '0000 0000 0000 0000']);
    expect(changedRegisters()).toEqual([]);
    for (const name of ['S', 'Z', 'H', 'P/V', 'N', 'C']) {
      expect(flag(name)).toEqual({ on: true, changed: false });
    }
  });

  it('レジスタは 25 行（8 + 8 + 7 + 2）', async () => {
    await renderApp(PROGRAM);
    expect(document.querySelectorAll('tr[data-register]')).toHaveLength(25);
    // IFF1・IFF2・IM・HALT・INT・EI delay・NMI pending
    expect(document.querySelectorAll('[data-status]')).toHaveLength(7);
    expect(document.querySelectorAll('[data-flag]')).toHaveLength(6);
  });

  it('速度の選択肢に、単位の違う 2 種類が見える', async () => {
    await renderApp(PROGRAM);
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: '速度' });
    expect(select.value).toBe('100');
    const labels = within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(labels).toContain('100 inst/s');
    expect(labels).toContain('4 MHz (T-states/s)');
    expect(labels).toHaveLength(7);
  });

  it('コードのパネルと、サンプルの選択がある', async () => {
    await renderApp(PROGRAM);
    expect(screen.getByRole('region', { name: 'ソース' })).toBeDefined();
    expect(screen.getByRole('region', { name: '逆アセンブル' })).toBeDefined();
    expect(button(/Assemble/).disabled).toBe(false);
    expect(screen.getByRole('combobox', { name: 'サンプル' })).toBeDefined();
  });
});

describe('Step', () => {
  it('1 回押すと、レジスタの表示が変わり、変化したものが強調される', async () => {
    await renderApp(PROGRAM);
    click(/^Step$/);
    expect(registerCells('A')).toEqual(['7F', '127', '0111 1111']);
    expect(registerCells('PC')).toEqual(['0002', '2', '0000 0000 0000 0010']);
    expect(changedRegisters()).toEqual(['A', 'PC', 'R']);
    expect(screen.getByText('1 命令・7 T ステート')).toBeDefined();
  });

  it('フラグが変わると、バッジの値と強調が変わる', async () => {
    await renderApp(PROGRAM);
    click(/^Step$/);
    // LD はフラグを変えない。
    expect(flag('Z')).toEqual({ on: true, changed: false });

    // 0x7F + 0x01 = 0x80: S=1 H=1 P/V=1 だけが立つ。リセット直後は全部 1 だったので、Z・N・C が変化。
    click(/^Step$/);
    expect(registerCells('A')).toEqual(['80', '128', '1000 0000']);
    expect(flag('S')).toEqual({ on: true, changed: false });
    expect(flag('Z')).toEqual({ on: false, changed: true });
    expect(flag('H')).toEqual({ on: true, changed: false });
    expect(flag('P/V')).toEqual({ on: true, changed: false });
    expect(flag('N')).toEqual({ on: false, changed: true });
    expect(flag('C')).toEqual({ on: false, changed: true });
    expect(changedRegisters()).toEqual(['A', 'F', 'PC', 'R']);
  });

  it('8bit のレジスタが変わると、組にした 16bit の行も強調される', async () => {
    await renderApp(PROGRAM);
    click(/^Step$/);
    click(/^Step$/);
    click(/^Step$/);
    expect(registerCells('B')).toEqual(['80', '128', '1000 0000']);
    expect(registerCells('BC')).toEqual(['8000', '32768', '1000 0000 0000 0000']);
    expect(changedRegisters()).toEqual(['B', 'BC', 'PC', 'R']);
  });

  it('HALT まで進むと、止まった理由と HALT の表示が出る', async () => {
    await renderApp(PROGRAM);
    for (let count = 0; count < 4; count++) {
      click(/^Step$/);
    }
    expect(statusText()).toContain('HALT');
    const halt = document.querySelector('[data-status="HALT"]');
    expect(halt?.textContent).toContain('1');
    expect(halt?.getAttribute('data-changed')).toBe('true');
  });
});

describe('Run / Pause / Reset', () => {
  it('Run で実行中になり、押せる操作が入れ替わる', async () => {
    await renderApp(LOOP);
    click(/Run/);
    expect(statusText()).toBe('実行中');
    expect(button(/Run/).disabled).toBe(true);
    expect(button(/Pause/).disabled).toBe(false);
    expect(button(/^Step$/).disabled).toBe(true);
    expect(button(/Reset/).disabled).toBe(false);
  });

  it('フレームが進むと、表示が進む', async () => {
    const { clock } = await renderApp(LOOP);
    click(/Run/);
    act(() => {
      clock.frame();
    });
    expect(screen.getByText('1 命令・4 T ステート')).toBeDefined();
    expect(registerCells('A')).toEqual(['00', '0', '0000 0000']);

    act(() => {
      // 100 inst/s で 100 ミリ秒: 10 命令。合わせて INC（4 T）が 6 回、JR（12 T）が 5 回。
      clock.frame(100);
    });
    expect(screen.getByText('11 命令・84 T ステート')).toBeDefined();
    expect(registerCells('A')).toEqual(['05', '5', '0000 0101']);
  });

  it('Pause で止まり、理由を表示する', async () => {
    const { clock } = await renderApp(LOOP);
    click(/Run/);
    act(() => {
      clock.frame();
    });
    click(/Pause/);
    expect(statusText()).toBe('Pause で停止（PC = 0x0001）');
    expect(button(/Run/).disabled).toBe(false);
    expect(button(/Pause/).disabled).toBe(true);
    expect(button(/^Step$/).disabled).toBe(false);
  });

  it('Reset で最初の状態に戻る', async () => {
    const { clock } = await renderApp(LOOP);
    click(/Run/);
    act(() => {
      clock.frame();
      clock.frame(100);
    });
    click(/Reset/);
    expect(statusText()).toBe('停止中');
    expect(screen.getByText('0 命令・0 T ステート')).toBeDefined();
    expect(registerCells('A')).toEqual(['FF', '255', '1111 1111']);
    expect(registerCells('PC')).toEqual(['0000', '0', '0000 0000 0000 0000']);
    expect(changedRegisters()).toEqual([]);
    expect(button(/Run/).disabled).toBe(false);
  });

  it('HALT まで走ると自動で止まり、Run を押し直せる状態になる', async () => {
    const { clock } = await renderApp(PROGRAM);
    click(/Run/);
    act(() => {
      clock.frame();
      clock.frame(100);
    });
    expect(statusText()).toContain('HALT');
    expect(button(/Run/).disabled).toBe(false);
    expect(button(/Pause/).disabled).toBe(true);
    expect(registerCells('B')).toEqual(['80', '128', '1000 0000']);
  });
});

describe('速度の選択', () => {
  it('選ぶと Workbench に伝わり、選択が表示に残る', async () => {
    const { workbench } = await renderApp(LOOP);
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: '速度' });
    fireEvent.change(select, { target: { value: '4mhz' } });
    expect(workbench.getSnapshot().speedId).toBe('4mhz');
    expect(select.value).toBe('4mhz');
  });

  it('実測の速度を、2 種類の単位で表示する', async () => {
    const { clock } = await renderApp(LOOP);
    fireEvent.change(screen.getByRole('combobox', { name: '速度' }), { target: { value: '1k' } });
    click(/Run/);
    act(() => {
      clock.frame();
      clock.frames(5, 100);
    });
    // INC（4）と JR（12）が交互なので、1 命令あたり 8 T ステート。
    expect(screen.getByText('1.00 k inst/s・8.00 k T-states/s')).toBeDefined();
  });
});

describe('描画の回数', () => {
  it('連続実行中の描き直しは、1 フレームに 1 回まで（1 命令ごとではない）', async () => {
    const { workbench, clock } = await renderApp(LOOP);
    let versions = 0;
    workbench.subscribe(() => {
      versions++;
    });
    fireEvent.change(screen.getByRole('combobox', { name: '速度' }), { target: { value: '10k' } });
    click(/Run/);
    const before = versions;
    act(() => {
      clock.frame();
      clock.frames(30, 16);
    });
    expect(workbench.getSnapshot().totalSteps).toBe(1 + 4800);
    expect(versions - before).toBe(31);
  });
});

describe('割り込み（Phase 4 ステップ 6）', () => {
  /** 0x000A: HALT で受信割り込みを待ち、0x0038 の処理で届いた文字を送り返す。 */
  const INTERRUPT_ECHO = `
        ORG  0x0000
        LD   SP,0xF000
        LD   A,0x04
        OUT  (0x01),A
        IM   1
        EI
WAIT:   HALT
        JR   WAIT

        ORG  0x0038
        PUSH AF
        IN   A,(0x00)
        OUT  (0x00),A
        POP  AF
        EI
        RETI
`;

  function status(label: string): HTMLElement {
    const item = document.querySelector<HTMLElement>(`[data-status="${label}"]`);
    if (item === null) {
      throw new Error(`No status item: ${label}`);
    }
    return item;
  }

  /** 状態の項目を `名前=値` にして並べる。 */
  function statusValues(): string[] {
    return Array.from(
      document.querySelectorAll('[data-status]'),
      (item) => `${item.querySelector('dt')?.textContent ?? ''}=${item.querySelector('dd')?.textContent ?? ''}`,
    );
  }

  function changesHeading(): string {
    const list = document.querySelector('[data-register-changes="list"]');
    return list?.firstElementChild?.textContent ?? '';
  }

  function memoryHeading(): string {
    const summary = document.querySelector('[data-memory-access="summary"]');
    return summary?.firstElementChild?.textContent ?? '';
  }

  /** スタックの表の、最後の列の見出し（読み上げだけ）。 */
  function stackHeading(): string {
    const stack = screen.getByRole('region', { name: 'スタック' });
    return within(stack).getAllByRole('columnheader').at(-1)?.textContent ?? '';
  }

  it('割り込みの状態を 7 つ並べ、どれにも説明を付ける', async () => {
    await renderApp(INTERRUPT_ECHO);
    expect(statusValues()).toEqual([
      'IFF1=0',
      'IFF2=0',
      'IM=0',
      'HALT=0',
      'INT=0',
      'EI delay=0',
      'NMI pending=0',
    ]);
    const titles = Array.from(document.querySelectorAll('[data-status]'), (item) => item.getAttribute('title') ?? '');
    expect(titles.every((title) => title.length > 10)).toBe(true);
    expect(new Set(titles).size).toBe(7);
  });

  it('HALT で待つと「割り込み待ち」と出し、Step も Run も押せる。Step は停止中の 1 サイクル', async () => {
    await renderApp(INTERRUPT_ECHO);
    for (let count = 0; count < 6; count++) {
      click(/^Step$/);
    }
    expect(statusText()).toBe('割り込み待ち（HALT。Run で待ち続け、届いたら処理へ進みます）');
    expect(statusValues()).toContain('HALT=1');
    expect(statusValues()).toContain('IFF1=1');
    expect(button(/Run/).disabled).toBe(false);
    expect(button(/^Step$/).disabled).toBe(false);
    const totals = screen.getByText(/^6 命令・/).textContent ?? '';
    const tStates = Number(/・(\d+) T/.exec(totals)?.[1]);

    click(/^Step$/);
    expect(screen.getByText(`7 命令・${tStates + 4} T ステート`)).toBeDefined();
    expect(statusText()).toBe('割り込み待ち（HALT。Run で待ち続け、届いたら処理へ進みます）');
    expect(changesHeading()).toBe('直前の命令での変化:');
  });

  it('文字が届くと INT が 1 になり、受け付けた Step では見出しが「直前の割り込みの受け付け」になる', async () => {
    const { workbench } = await renderApp(INTERRUPT_ECHO);
    for (let count = 0; count < 6; count++) {
      click(/^Step$/);
    }
    act(() => {
      workbench.typeText('A');
    });
    expect(statusValues()).toContain('INT=1');
    expect(status('INT').getAttribute('data-changed')).toBeNull();

    click(/^Step$/);
    expect(statusText()).toBe('割り込みを受け付けた（INT、IM 1）');
    expect(changesHeading()).toBe('直前の割り込みの受け付けでの変化:');
    expect(memoryHeading()).toBe('直前の割り込みの受け付け:');
    expect(stackHeading()).toBe('直前の割り込みの受け付け');
    expect(statusValues()).toEqual([
      'IFF1=0',
      'IFF2=0',
      'IM=1',
      'HALT=0',
      'INT=1',
      'EI delay=0',
      'NMI pending=0',
    ]);
    expect(status('IFF1').getAttribute('data-changed')).toBe('true');
    expect(status('HALT').getAttribute('data-changed')).toBe('true');
    expect(registerCells('PC')).toEqual(['0038', '56', '0000 0000 0011 1000']);

    // 次の命令（PUSH AF）では、見出しが元に戻る
    click(/^Step$/);
    expect(changesHeading()).toBe('直前の命令での変化:');
    expect(memoryHeading()).toBe('直前の命令:');
    expect(stackHeading()).toBe('直前の命令');
  });

  it('連続実行中に HALT で待つと「実行中・割り込み待ち（HALT）」と出す', async () => {
    const { workbench, clock } = await renderApp(INTERRUPT_ECHO);
    fireEvent.change(screen.getByRole('combobox', { name: '速度' }), { target: { value: '10k' } });
    click(/Run/);
    act(() => {
      clock.frames(3, 20);
    });
    expect(statusText()).toBe('実行中・割り込み待ち（HALT）');

    act(() => {
      workbench.typeText('B');
      clock.frames(3, 20);
    });
    expect(statusText()).toBe('実行中・割り込み待ち（HALT）');
    click(/Pause/);
    expect(statusText()).toBe('Pause で停止（PC = 0x000B。HALT で割り込み待ち）');
  });
});
