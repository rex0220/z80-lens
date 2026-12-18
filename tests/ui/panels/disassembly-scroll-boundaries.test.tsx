import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { DISASSEMBLY_ROW_HEIGHT } from '../../../src/ui/model/code-view';
import { Workbench } from '../../../src/ui/model/workbench';
import { DisassemblyPanel } from '../../../src/ui/panels/DisassemblyPanel';
import { FakeClock } from '../../helpers/fake-clock';
import { langWrapper } from '../../helpers/lang-wrapper';

const HEIGHT = DISASSEMBLY_ROW_HEIGHT;
const PROGRAM = `        ORG  0x0000\n${'        NOP\n'.repeat(300)}`;

let originalHeight: PropertyDescriptor | undefined;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();

  if (originalHeight !== undefined) {
    Object.defineProperty(
      HTMLElement.prototype,
      'clientHeight',
      originalHeight,
    );
    originalHeight = undefined;
  }
});

function stubHeight(value: number): void {
  originalHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'clientHeight',
  );

  if (originalHeight === undefined) {
    throw new Error('clientHeight が見つからない');
  }

  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => value,
  });
}

async function create(source = PROGRAM) {
  stubHeight(10 * HEIGHT);

  const workbench = new Workbench({
    clock: new FakeClock(),
    assembler: createAsm80Adapter(),
  });

  expect((await workbench.loadSource(source)).status).toBe('loaded');

  const panel = () => (
    <DisassemblyPanel
      workbench={workbench}
      snapshot={workbench.getSnapshot()}
    />
  );

  const result = render(panel(), { wrapper: langWrapper('ja') });

  const table = result.container.querySelector('table');
  const frame = table?.parentElement;

  if (table === null || frame === undefined || frame === null) {
    throw new Error('逆アセンブルの表が無い');
  }

  return {
    workbench,
    frame,
    table,
    update(): void {
      result.rerender(panel());
    },
  };
}

function current(table: HTMLTableElement): string | null {
  return (
    table
      .querySelector('tr[data-current="true"]')
      ?.getAttribute('data-address') ?? null
  );
}

function firstAddress(table: HTMLTableElement): string | null {
  return (
    table
      .querySelector('tr[data-address]')
      ?.getAttribute('data-address') ?? null
  );
}

describe('逆アセンブルのスクロール位置の同期', () => {
  it('DOM が先頭に戻り、scroll イベントより先に Step が届いても実行行を描く', async () => {
    const { workbench, frame, table, update } = await create();

    frame.scrollTop = 120 * HEIGHT;
    fireEvent.scroll(frame);

    // 120行目の手前8行から描画。
    expect(firstAddress(table)).toBe('0070');
    expect(current(table)).toBeNull();

    // DOM だけ先に戻り、まだ scroll イベントが届いていない。
    frame.scrollTop = 0;

    workbench.step();
    update();

    expect(workbench.getSnapshot().cpu.PC).toBe(0x0001);
    expect(frame.scrollTop).toBe(0);
    expect(current(table)).toBe('0001');
    expect(firstAddress(table)).toBe('0000');
  });

  it('DOM の位置で既に PC が見えている場合にも描画範囲を同期する', async () => {
    const source = [
      '        ORG  0x0000',
      '        JP   0x0080',
      ...Array<string>(300).fill('        NOP'),
    ].join('\n');

    const { workbench, frame, table, update } = await create(source);

    expect(current(table)).toBe('0000');

    // JP が3バイトなので、0x0080 は表の添字126。
    // その行を含む位置へ DOM だけ先に移動させる。
    frame.scrollTop = 122 * HEIGHT;

    workbench.step();
    update();

    expect(workbench.getSnapshot().cpu.PC).toBe(0x0080);
    expect(frame.scrollTop).toBe(122 * HEIGHT);
    expect(current(table)).toBe('0080');
  });

  it('スナップショットが変わらない手動スクロールは取り消さない', async () => {
    const { workbench, frame, table, update } = await create();
    const snapshot = workbench.getSnapshot();

    frame.scrollTop = 120 * HEIGHT;
    fireEvent.scroll(frame);

    // 親だけが同じ props で描き直された場合。
    update();

    expect(workbench.getSnapshot()).toBe(snapshot);
    expect(frame.scrollTop).toBe(120 * HEIGHT);
    expect(firstAddress(table)).toBe('0070');
    expect(current(table)).toBeNull();
  });

  it('同じ PC で別プログラムをロードしても、新しいメモリを表示する', async () => {
    const { workbench, table, update } = await create();
    const before = workbench.getSnapshot();

    expect(
      table.querySelector('tr[data-address="0000"]')?.textContent,
    ).toContain('NOP');

    const replacement = [
      '        ORG  0x0000',
      '        LD   A,0xFF',
      '        HALT',
    ].join('\n');

    expect((await workbench.loadSource(replacement)).status).toBe(
      'loaded',
    );

    update();

    const after = workbench.getSnapshot();

    expect(after).not.toBe(before);
    expect(after.cpu.PC).toBe(before.cpu.PC);

    const row = table.querySelector('tr[data-address="0000"]');

    expect(row?.textContent).toContain('3E FF');
    expect(row?.textContent).toContain('LD A,0xFF');
    expect(current(table)).toBe('0000');
    expect(table.getAttribute('aria-rowcount')).toBe('3');
  });

  it('同一スナップショットでも Workbench 自体が変われば表を作り直す', async () => {
    const { workbench } = await create();
    const snapshot = workbench.getSnapshot();

    const other = new Workbench({
      clock: new FakeClock(),
      assembler: createAsm80Adapter(),
    });

    expect((await other.loadSource(PROGRAM)).status).toBe('loaded');

    const result = render(
      <DisassemblyPanel workbench={workbench} snapshot={snapshot} />,
      { wrapper: langWrapper('ja') },
    );

    const peek = vi.spyOn(other.board.memory, 'peek');

    result.rerender(
      <DisassemblyPanel workbench={other} snapshot={snapshot} />,
    );

    expect(peek).toHaveBeenCalled();
  });
});

describe('ページのスクロール位置の目印（scroll anchoring）', () => {
  // 連続実行中は、一覧の行がフレームごとにずれることがある（プログラムの対応の無いメモリでは、一覧が PC から
  // 始まる）。ブラウザが枠の中の行を目印に選ぶと、ずれたぶんだけページをスクロールし直して、ページが揺れる。
  // happy-dom はレイアウトを持たないので、ここでは、枠が目印から外れていることだけを見る
  // （実際の動きは、ブラウザで確かめる。docs/architecture.md S3c-13）。
  it('スクロールする枠は、目印から外す', async () => {
    const { frame } = await create();
    expect(frame.classList.contains('[overflow-anchor:none]')).toBe(true);
    expect(frame.classList.contains('overflow-auto')).toBe(true);
  });
});
