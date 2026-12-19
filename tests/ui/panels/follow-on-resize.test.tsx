import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { MESSAGES } from '../../../src/ui/i18n';
import { DISASSEMBLY_ROW_HEIGHT } from '../../../src/ui/model/code-view';
import { MEMORY_ROW_HEIGHT } from '../../../src/ui/model/memory-view';
import { Workbench } from '../../../src/ui/model/workbench';
import { DisassemblyPanel } from '../../../src/ui/panels/DisassemblyPanel';
import { MemoryPanel } from '../../../src/ui/panels/MemoryPanel';
import { FakeClock } from '../../helpers/fake-clock';
import { langWrapper } from '../../helpers/lang-wrapper';

// 枠の高さだけが変わったときの、追いかけの動き（docs/architecture.md SU2-8 (a)。初回レビューへの対応）。
// 1 画面の並びでは、解説の図や検索の欄を開く、形が変わる、などで、メモリと逆アセンブルの枠の高さが変わる。
// - 前の高さで、追いかける場所（読み書きした場所・次に実行する行）が見えていれば、見え続けるように動かす
// - 見えていなければ（利用者が、番地の欄やスクロールで動かした）、動かさない
// happy-dom は大きさを計算しないので、枠の高さ（clientHeight）を偽り、大きさの知らせ（ResizeObserver）を
// 自分で送る（パネルが見張っている要素の分だけ）。スクロール位置は、代入した値がそのまま残る。

const t = MESSAGES.ja;
const MEMORY_ROWS = 16;
const DISASSEMBLY_ROWS = 10;

/** 今の枠の高さ（すべての要素が、この高さに測れる）。 */
let height = 0;
let originalHeight: PropertyDescriptor | undefined;

class FakeResizeObserver {
  static readonly all: FakeResizeObserver[] = [];
  readonly callback: () => void;
  /** 見張っている要素（`observe` で足し、`unobserve`・`disconnect` で外す）。 */
  readonly targets = new Set<Element>();
  constructor(callback: () => void) {
    this.callback = callback;
    FakeResizeObserver.all.push(this);
  }
  observe(target: Element): void {
    this.targets.add(target);
  }
  unobserve(target: Element): void {
    this.targets.delete(target);
  }
  disconnect(): void {
    this.targets.clear();
  }
}

/** 枠の高さを変えて、その枠を見張っているものに、大きさの知らせを送る。 */
function resize(frame: Element, next: number): void {
  height = next;
  const watching = FakeResizeObserver.all.filter((observer) => observer.targets.has(frame));
  expect(watching.length).toBeGreaterThan(0);
  act(() => {
    for (const observer of watching) {
      observer.callback();
    }
  });
}

/** `index` 行目（高さ `rowHeight`）の全体が、高さ `viewport` の枠の中に見えていること。 */
function expectRowVisible(frame: HTMLElement, index: number, rowHeight: number, viewport: number): void {
  expect(frame.scrollTop).toBeLessThanOrEqual(index * rowHeight);
  expect(frame.scrollTop + viewport).toBeGreaterThanOrEqual((index + 1) * rowHeight);
}

beforeEach(() => {
  FakeResizeObserver.all.length = 0;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  originalHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => height });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (originalHeight !== undefined) {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalHeight);
  }
});

async function workbenchWith(source: string): Promise<Workbench> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  return workbench;
}

describe('メモリ: 枠の高さだけが変わったとき', () => {
  /** 0x0000: LD A,(0x4000) / 0x0003: LD A,(0x6000) / 0x0006: HALT */
  const PROGRAM = `
        ORG  0x0000
        LD   A,(0x4000)
        LD   A,(0x6000)
        HALT
`;
  /** 行 `row` が、上から 3 行目に来るスクロール位置（追いかけて動いた先）。 */
  const followedTop = (row: number): number => (row - 2) * MEMORY_ROW_HEIGHT;

  async function create() {
    height = MEMORY_ROWS * MEMORY_ROW_HEIGHT;
    const workbench = await workbenchWith(PROGRAM);
    const panel = () => <MemoryPanel workbench={workbench} snapshot={workbench.getSnapshot()} />;
    const result = render(panel(), { wrapper: langWrapper('ja') });
    const frame = within(result.container).getByRole('group', { name: t.memoryPanel.contents });
    return {
      frame,
      step(): void {
        act(() => {
          workbench.step();
        });
        result.rerender(panel());
      },
      jumpTo(text: string): void {
        fireEvent.change(within(result.container).getByRole('textbox', { name: '番地' }), { target: { value: text } });
        fireEvent.click(within(result.container).getByRole('button', { name: '移動' }));
      },
      follow: () => within(result.container).getByRole<HTMLInputElement>('checkbox', { name: t.memoryPanel.follow }),
    };
  }

  it('番地の欄で移った場所は、高さが変わっても、そのまま。次の命令では、今までどおり追いかける', async () => {
    const view = await create();
    view.step();
    expect(view.frame.scrollTop).toBe(followedTop(0x400));
    view.jumpTo('8000');
    expect(view.frame.scrollTop).toBe(0x800 * MEMORY_ROW_HEIGHT);

    resize(view.frame, 8 * MEMORY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(0x800 * MEMORY_ROW_HEIGHT);
    resize(view.frame, 20 * MEMORY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(0x800 * MEMORY_ROW_HEIGHT);
    expect(view.follow().checked).toBe(true);

    view.step();
    expect(view.frame.scrollTop).toBe(followedTop(0x600));
  });

  it('前の高さで見えていた場所は、低くなって隠れるなら、見えるように動かす', async () => {
    const view = await create();
    view.step();
    // 0x4000 の行が、見えている 16 行の、いちばん下になる位置。
    view.frame.scrollTop = (0x400 - (MEMORY_ROWS - 1)) * MEMORY_ROW_HEIGHT;
    fireEvent.scroll(view.frame);

    resize(view.frame, 8 * MEMORY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(followedTop(0x400));
  });

  it('行の途中までスクロールしていて、低くなった枠に、その行の上の 1 ピクセルしか残らないなら、見えるように動かす', async () => {
    const view = await create();
    view.step();
    // 0x4000 の行が、見えている 16 行の、9 行目に入る位置から、1 ピクセルだけ下へ。
    view.frame.scrollTop = (0x400 - 8) * MEMORY_ROW_HEIGHT + 1;
    fireEvent.scroll(view.frame);
    expectRowVisible(view.frame, 0x400, MEMORY_ROW_HEIGHT, MEMORY_ROWS * MEMORY_ROW_HEIGHT);

    resize(view.frame, 8 * MEMORY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(followedTop(0x400));
  });

  it('前の高さで、行の上の 1 ピクセルしか見えていなかった場所は、見えていなかった扱い（動かさない）', async () => {
    const view = await create();
    view.step();
    const top = (0x400 - MEMORY_ROWS) * MEMORY_ROW_HEIGHT + 1;
    view.frame.scrollTop = top;
    fireEvent.scroll(view.frame);

    resize(view.frame, 8 * MEMORY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(top);
  });

  it('前の高さで見えていた場所が、新しい高さでも見えていれば、動かさない', async () => {
    const view = await create();
    view.step();
    const top = view.frame.scrollTop;
    resize(view.frame, 8 * MEMORY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(top);
  });

  it('追いかけをオフにしていれば、高さが変わっても、命令を進めても、動かさない', async () => {
    const view = await create();
    fireEvent.click(view.follow());
    expect(view.follow().checked).toBe(false);
    view.jumpTo('9000');
    resize(view.frame, 8 * MEMORY_ROW_HEIGHT);
    view.step();
    resize(view.frame, 20 * MEMORY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(0x900 * MEMORY_ROW_HEIGHT);
  });
});

describe('逆アセンブル: 枠の高さだけが変わったとき', () => {
  const PROGRAM = `        ORG  0x0000\n${'        NOP\n'.repeat(300)}`;

  async function create(source: string = PROGRAM) {
    height = DISASSEMBLY_ROWS * DISASSEMBLY_ROW_HEIGHT;
    const workbench = await workbenchWith(source);
    const panel = () => <DisassemblyPanel workbench={workbench} snapshot={workbench.getSnapshot()} />;
    const result = render(panel(), { wrapper: langWrapper('ja') });
    const frame = result.container.querySelector('table')?.parentElement;
    if (frame === null || frame === undefined) {
      throw new Error('逆アセンブルの表が無い');
    }
    return {
      workbench,
      frame,
      /**
       * 次に実行する行の、一覧の中の位置（0 から。上から何行目の高さにあるか）。見える行だけを描くので、
       * 表の中の並びを上から数える: 前の空き行は、その高さの行数ぶん、区切りの行も 1 行（読み上げ用の
       * 行番号 `aria-rowindex` は、区切りの行を数えないので、使えない）。
       */
      currentIndex(): number {
        let index = 0;
        for (const row of frame.querySelectorAll<HTMLElement>('tbody > tr')) {
          if (row.getAttribute('data-current') === 'true') {
            return index;
          }
          if (row.hasAttribute('data-address') || row.hasAttribute('data-gap')) {
            index += 1;
          } else {
            const lines = Number.parseFloat(row.style.height) / DISASSEMBLY_ROW_HEIGHT;
            expect(Number.isInteger(lines)).toBe(true);
            index += lines;
          }
        }
        throw new Error('次に実行する行が無い');
      },
      step(times: number): void {
        for (let count = 0; count < times; count += 1) {
          act(() => {
            workbench.step();
          });
        }
        result.rerender(panel());
      },
    };
  }

  it('スクロールで動かした一覧は、高さが変わっても、実行中の行へ戻らない', async () => {
    const view = await create();
    view.frame.scrollTop = 200 * DISASSEMBLY_ROW_HEIGHT;
    fireEvent.scroll(view.frame);

    resize(view.frame, 5 * DISASSEMBLY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(200 * DISASSEMBLY_ROW_HEIGHT);
    resize(view.frame, 12 * DISASSEMBLY_ROW_HEIGHT);
    expect(view.frame.scrollTop).toBe(200 * DISASSEMBLY_ROW_HEIGHT);

    // 次の命令では、今までどおり、実行中の行へ動かす。
    view.step(1);
    expect(view.workbench.getSnapshot().cpu.PC).toBe(0x0001);
    expect(view.currentIndex()).toBe(1);
    expectRowVisible(view.frame, 1, DISASSEMBLY_ROW_HEIGHT, 12 * DISASSEMBLY_ROW_HEIGHT);
  });

  it('前の高さで見えていた実行中の行は、低くなって隠れるなら、見えるように動かす', async () => {
    const view = await create();
    view.step(8);
    // 0x0000 から並ぶ NOP の一覧（区切りの行は無い）: 0x0008 は 9 行目。
    expect(view.currentIndex()).toBe(8);
    const top = view.frame.scrollTop;
    expectRowVisible(view.frame, 8, DISASSEMBLY_ROW_HEIGHT, DISASSEMBLY_ROWS * DISASSEMBLY_ROW_HEIGHT);
    // 10 行のうち、下のほうにある実行中の行は、5 行の高さでは隠れる。
    expect(top + 5 * DISASSEMBLY_ROW_HEIGHT).toBeLessThan(9 * DISASSEMBLY_ROW_HEIGHT);
    resize(view.frame, 5 * DISASSEMBLY_ROW_HEIGHT);
    expectRowVisible(view.frame, 8, DISASSEMBLY_ROW_HEIGHT, 5 * DISASSEMBLY_ROW_HEIGHT);
  });

  it('PC がプログラムの外にあり、一覧を PC から並べるとき（行の位置は変わらない）も、命令を進めれば、実行中の行へ動かす', async () => {
    // 0x0000: JP 0x8000。0x8000 から先は、プログラムの外（NOP）。一覧は、PC から並べるので、
    // 命令を進めても、実行中の行の位置（何行目か）は変わらない。
    const view = await create('        ORG  0x0000\n        JP   0x8000\n');
    view.step(1);
    expect(view.workbench.getSnapshot().cpu.PC).toBe(0x8000);
    // 一覧は、プログラム（JP の 1 行）、区切りの行、PC から先、の順: 実行中の行は 3 行目。
    const index = view.currentIndex();
    expect(index).toBe(2);
    const current = view.frame.querySelector('tr[data-current="true"]');
    expect(current?.getAttribute('data-address')).toBe('8000');
    expect(current?.previousElementSibling?.getAttribute('data-gap')).toBe('true');
    view.frame.scrollTop = 20 * DISASSEMBLY_ROW_HEIGHT;
    fireEvent.scroll(view.frame);
    view.step(1);
    expect(view.workbench.getSnapshot().cpu.PC).toBe(0x8001);
    expect(view.frame.querySelector('tr[data-current="true"]')?.getAttribute('data-address')).toBe('8001');
    expect(view.currentIndex()).toBe(index);
    expectRowVisible(view.frame, index, DISASSEMBLY_ROW_HEIGHT, DISASSEMBLY_ROWS * DISASSEMBLY_ROW_HEIGHT);
  });

  it('前の空き行も数える: 一覧の奥の行へ動いた後も、実行中の行の全体が見える', async () => {
    // 0x0000 から NOP が 300 行。200 行目あたりまで進めると、上の行は描かず、空き行 1 つにまとめる。
    const view = await create();
    view.step(200);
    expect(view.workbench.getSnapshot().cpu.PC).toBe(200);
    expect(view.frame.querySelector('tbody > tr:first-child')?.hasAttribute('data-address')).toBe(false);
    expect(view.currentIndex()).toBe(200);
    expectRowVisible(view.frame, 200, DISASSEMBLY_ROW_HEIGHT, DISASSEMBLY_ROWS * DISASSEMBLY_ROW_HEIGHT);
  });
});
