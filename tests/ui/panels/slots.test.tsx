import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { App } from '../../../src/ui/App';
import { CpmApp } from '../../../src/ui/CpmApp';
import { LrexosApp } from '../../../src/ui/LrexosApp';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import type { LayoutFrame } from '../../../src/ui/hooks/use-layout-frame';
import { DEBUG_LAYOUT, MODE_SLOTS, placeSlots } from '../../../src/ui/model/layout';
import type { BoardMode, SlotId } from '../../../src/ui/model/layout';
import { Workbench } from '../../../src/ui/model/workbench';
import { Slot, SlotFrameContext } from '../../../src/ui/panels/Slot';
import { FakeClock } from '../../helpers/fake-clock';
import { lrexosBench } from '../../helpers/lrexos-workbench';

// パネルの置き場所（docs/architecture.md SU2-3 (a)・(f)）。
// 画面の部品に、置き場所の名前を付ける。縦に積む並びの指定は、v1.8.0 と同じ。
// 見えていない置き場所の中身は、親が描き直しても、描き直さない。

afterEach(cleanup);

const WIDE = DEBUG_LAYOUT.shapes[0]!;

/** 3 列の形の枠（選ぶ操作と、フォーカスを戻す操作は、何もしない）。 */
function wideFrame(mode: BoardMode, recent: readonly SlotId[]): LayoutFrame {
  return {
    shape: WIDE,
    mode,
    placements: placeSlots(WIDE, mode, recent),
    select: () => undefined,
    focusInSlot: () => undefined,
    idBase: 'f-',
  };
}

describe('置き場所の包み', () => {
  /** 中身を描いた回数。 */
  let renders: number;
  /** 中身を作った回数（作り直されていないことを見る）。 */
  let mounts: number;

  beforeEach(() => {
    renders = 0;
    mounts = 0;
  });

  const Word = createContext('first');

  /** 受け取った値・自分で持つ数・文脈の値を出す、中身。 */
  function Probe({ value }: { readonly value: number }) {
    const [count, setCount] = useState(0);
    const word = useContext(Word);
    useEffect(() => {
      mounts += 1;
    }, []);
    useEffect(() => {
      renders += 1;
    });
    return (
      <button type="button" onClick={() => setCount(count + 1)}>
        {`${value}/${count}/${word}`}
      </button>
    );
  }

  /**
   * `recent`（選んだ置き場所。新しい順）が undefined なら、並びの枠が無いとき（縦に積む並び）と同じ。
   * 標準モードの 3 列の形では、メモリは、左の区画（ソース｜ターミナル｜メモリ｜画面とキー）に入る。
   * 選んだ中にメモリがあれば見え、無ければ（ソースが選ばれていて）見えない。
   */
  function frame(recent: readonly SlotId[] | undefined, value: number, word = 'first'): ReactNode {
    return (
      <SlotFrameContext value={recent === undefined ? undefined : wideFrame('standard', recent)}>
        <Word value={word}>
          <Slot id="memory" className="min-w-0">
            <Probe value={value} />
          </Slot>
        </Word>
      </SlotFrameContext>
    );
  }

  function text(): string {
    return screen.getByRole('button').textContent ?? '';
  }

  it('名前と、渡した指定を持つ入れ物に、中身を入れる', () => {
    render(frame(undefined, 1));
    const slot = document.querySelector('[data-slot]');
    expect(slot?.tagName).toBe('DIV');
    expect(slot?.getAttribute('data-slot')).toBe('memory');
    expect(slot?.getAttribute('class')).toBe('min-w-0');
    expect(Array.from(slot?.children ?? [])).toEqual([screen.getByRole('button')]);
    // ほかの属性は、付けない。
    expect(slot?.getAttributeNames().sort()).toEqual(['class', 'data-slot']);
  });

  it('指定を渡さなければ、指定を付けない。文脈の外でも（縦に積む並びとして）描き直す', () => {
    const alone = (value: number): ReactNode => (
      <Slot id="explain">
        <Probe value={value} />
      </Slot>
    );
    const view = render(alone(1));
    expect(document.querySelector('[data-slot="explain"]')?.getAttributeNames()).toEqual(['data-slot']);
    view.rerender(alone(2));
    expect(text()).toBe('2/0/first');
  });

  it('並びの枠が無いとき（縦に積む並び）は、親が描き直すたびに、中身も描き直す', () => {
    const view = render(frame(undefined, 1));
    expect(renders).toBe(1);
    view.rerender(frame(undefined, 2));
    expect(text()).toBe('2/0/first');
    expect(renders).toBe(2);
    // 中身が同じでも、今までどおり描き直す（止めない）。
    view.rerender(frame(undefined, 2));
    expect(renders).toBe(3);
    expect(mounts).toBe(1);
  });

  it('見えている置き場所は、親が描き直すたびに、中身も描き直す', () => {
    const view = render(frame(['memory'], 1));
    view.rerender(frame(['memory', 'stack'], 2));
    expect(text()).toBe('2/0/first');
    view.rerender(frame(['memory'], 3));
    expect(text()).toBe('3/0/first');
    expect(renders).toBe(3);
  });

  it('見えていない置き場所は、親が描き直しても、中身を描き直さない', () => {
    const view = render(frame(['stack'], 1));
    // 初めは、見えていなくても描く（中身が無いままにはしない）。
    expect(text()).toBe('1/0/first');
    expect(renders).toBe(1);
    view.rerender(frame(['stack'], 2));
    view.rerender(frame([], 3));
    expect(text()).toBe('1/0/first');
    expect(renders).toBe(1);
  });

  it('見えるようになった時に、その時の中身で描き直す（作り直さない）', () => {
    const view = render(frame(['stack'], 1));
    view.rerender(frame(['stack'], 2));
    view.rerender(frame(['stack'], 3));
    expect(text()).toBe('1/0/first');
    view.rerender(frame(['stack', 'memory'], 3));
    expect(text()).toBe('3/0/first');
    expect(renders).toBe(2);
    expect(mounts).toBe(1);
  });

  it('見えなくなった時の中身は、描かない（前に描いたままにする）', () => {
    const view = render(frame(['memory'], 1));
    view.rerender(frame(['stack'], 2));
    expect(text()).toBe('1/0/first');
    expect(renders).toBe(1);
    // もう一度見えるようになると、最新の中身になる。
    view.rerender(frame(['memory'], 4));
    expect(text()).toBe('4/0/first');
    expect(renders).toBe(2);
    expect(mounts).toBe(1);
  });

  it('見えていないあいだも、中身が自分で持つ状態と、文脈の変化は、止めない', () => {
    const view = render(frame(['stack'], 1));
    act(() => {
      fireEvent.click(screen.getByRole('button'));
    });
    expect(text()).toBe('1/1/first');
    view.rerender(frame(['stack'], 2, 'second'));
    // 親から渡す値は前のまま、文脈の値だけが変わる。
    expect(text()).toBe('1/1/second');
    // 見えるようになっても、自分で持つ状態は残る。
    view.rerender(frame(['memory'], 2, 'second'));
    expect(text()).toBe('2/1/second');
    expect(mounts).toBe(1);
  });

  it('枠が変わっても、入れ物の要素は同じ', () => {
    const view = render(frame(undefined, 1));
    const slot = document.querySelector('[data-slot]');
    const button = screen.getByRole('button');
    view.rerender(frame(['memory'], 2));
    view.rerender(frame(['stack'], 3));
    expect(document.querySelector('[data-slot]')).toBe(slot);
    expect(screen.getByRole('button')).toBe(button);
  });
});

const KIT = buildCpmKit(CPM_PARTS);

/** 0x0000: INC A / 0x0001: JR 0x0000 */
const LOOP = `
        ORG  0x0000
LOOP:   INC  A
        JR   LOOP
`;

async function renderMode(mode: BoardMode): Promise<Workbench> {
  const clock = new FakeClock();
  if (mode === 'cpm') {
    const workbench = new Workbench({ clock, assembler: createAsm80Adapter(), cpm: KIT });
    render(<CpmApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />);
    return workbench;
  }
  if (mode === 'lrexos') {
    const { workbench } = lrexosBench();
    render(<LrexosApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />);
    return workbench;
  }
  const workbench = new Workbench({ clock, assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(LOOP)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang="ja" />);
  return workbench;
}

function main(): HTMLElement {
  const element = document.querySelector('main');
  if (element === null) {
    throw new Error('no main');
  }
  return element;
}

function slots(): HTMLElement[] {
  return Array.from(main().querySelectorAll<HTMLElement>('[data-slot]'));
}

function slot(id: SlotId): HTMLElement {
  const elements = slots().filter((element) => element.getAttribute('data-slot') === id);
  expect(elements).toHaveLength(1);
  return elements[0]!;
}

/** 置き場所の中のパネルの見出し（読み上げの名前）。パネルの中の区切り（ディスクのドライブ）は、数えない。 */
function panels(id: SlotId): (string | null)[] {
  return Array.from(slot(id).querySelectorAll('section'))
    .filter((section) => section.parentElement?.closest('section') === null)
    .map((section) => section.getAttribute('aria-label'));
}

/** 段の入れ物の指定（v1.8.0 と同じ）。 */
const ROW = 'grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]';
const STANDARD_CODE =
  'grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_39rem] 2xl:grid-cols-[minmax(0,1fr)_22rem_39rem]';
const CPM_CODE = 'grid gap-3 xl:grid-cols-[minmax(0,1fr)_39rem]';

interface Expected {
  readonly id: SlotId;
  /** 置き場所の指定（縦に積む並び。v1.8.0 で、同じ場所の入れ物に付いていたもの。無ければ null）。 */
  readonly className: string | null;
  /** 親の指定（`main` は、`<main>` の直接の中身）。 */
  readonly parent: string;
  readonly panels: readonly string[];
}

const MAIN = 'main';

const EXPECTED: Readonly<Record<BoardMode, readonly Expected[]>> = {
  standard: [
    { id: 'explain', className: null, parent: MAIN, panels: ['命令の解説'] },
    { id: 'source', className: 'min-w-0 xl:col-start-1 xl:row-start-1', parent: STANDARD_CODE, panels: ['ソース'] },
    {
      id: 'disassembly',
      className: 'min-w-0 xl:col-start-1 xl:row-start-2 2xl:col-start-2 2xl:row-start-1',
      parent: STANDARD_CODE,
      panels: ['逆アセンブル'],
    },
    {
      id: 'cpu',
      className:
        'grid min-w-0 content-start gap-3 lg:col-span-2 xl:col-span-1 xl:col-start-2 xl:row-span-2 xl:row-start-1 2xl:col-start-3 2xl:row-span-1',
      parent: STANDARD_CODE,
      panels: ['フラグ', 'レジスタ'],
    },
    { id: 'terminal', className: 'min-w-0', parent: ROW, panels: ['UART ターミナル'] },
    {
      id: 'devices',
      className: 'grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1',
      parent: ROW,
      panels: ['LED', 'DIP スイッチ', '7 セグメント LED'],
    },
    { id: 'screen', className: null, parent: MAIN, panels: ['画面とキー'] },
    { id: 'memory', className: 'min-w-0', parent: ROW, panels: ['メモリ'] },
    { id: 'stack', className: 'min-w-0', parent: ROW, panels: ['スタック'] },
  ],
  cpm: [
    { id: 'explain', className: null, parent: MAIN, panels: ['命令の解説'] },
    { id: 'source', className: null, parent: MAIN, panels: ['ソース'] },
    { id: 'disassembly', className: 'min-h-[26rem] min-w-0', parent: CPM_CODE, panels: ['逆アセンブル'] },
    { id: 'cpu', className: 'grid min-w-0 content-start gap-3', parent: CPM_CODE, panels: ['フラグ', 'レジスタ'] },
    { id: 'terminal', className: 'min-w-0', parent: ROW, panels: ['UART ターミナル'] },
    {
      id: 'devices',
      className: 'grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1',
      parent: ROW,
      panels: ['LED', 'DIP スイッチ', '7 セグメント LED'],
    },
    { id: 'disk', className: null, parent: MAIN, panels: ['ディスク'] },
    { id: 'memory', className: 'min-w-0', parent: ROW, panels: ['メモリ'] },
    { id: 'stack', className: 'min-w-0', parent: ROW, panels: ['スタック'] },
  ],
  lrexos: [
    { id: 'explain', className: null, parent: MAIN, panels: ['命令の解説'] },
    { id: 'source', className: null, parent: MAIN, panels: ['ソース'] },
    { id: 'disassembly', className: 'min-h-[26rem] min-w-0', parent: CPM_CODE, panels: ['逆アセンブル'] },
    { id: 'cpu', className: 'grid min-w-0 content-start gap-3', parent: CPM_CODE, panels: ['フラグ', 'レジスタ'] },
    { id: 'terminal', className: 'min-w-0', parent: ROW, panels: ['UART ターミナル'] },
    {
      id: 'devices',
      className: 'grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1',
      parent: ROW,
      panels: ['LED', 'DIP スイッチ', '7 セグメント LED'],
    },
    { id: 'files', className: null, parent: MAIN, panels: ['ファイル'] },
    { id: 'memory', className: 'min-w-0', parent: ROW, panels: ['メモリ'] },
    { id: 'stack', className: 'min-w-0', parent: ROW, panels: ['スタック'] },
  ],
};

describe.each(['standard', 'cpm', 'lrexos'] as const)('画面の置き場所（%s）', (mode) => {
  it('置き場所は 9 つ。名前と順は、並びの定義の表と同じ', async () => {
    await renderMode(mode);
    expect(slots().map((element) => element.getAttribute('data-slot'))).toEqual(MODE_SLOTS[mode]);
    expect(EXPECTED[mode].map((expected) => expected.id)).toEqual(MODE_SLOTS[mode]);
  });

  it('置き場所の指定・親・中のパネルは、縦に積む並び（v1.8.0）のまま', async () => {
    await renderMode(mode);
    for (const expected of EXPECTED[mode]) {
      const element = slot(expected.id);
      const parent = element.parentElement;
      expect([expected.id, element.getAttribute('class')]).toEqual([expected.id, expected.className]);
      expect([expected.id, parent === main() ? MAIN : parent?.getAttribute('class')]).toEqual([
        expected.id,
        expected.parent,
      ]);
      expect([expected.id, panels(expected.id)]).toEqual([expected.id, expected.panels]);
      // 置き場所には、名前と指定のほかの属性（位置の指定など）を付けない。
      expect(element.getAttributeNames().filter((name) => name !== 'class')).toEqual(['data-slot']);
    }
  });

  it('<main> の中身は、置き場所と、段の入れ物だけ。パネルは、どれも、ちょうど 1 つの置き場所に入る', async () => {
    await renderMode(mode);
    expect(main().getAttribute('class')).toBe('flex flex-col gap-3');
    const code = mode === 'standard' ? STANDARD_CODE : CPM_CODE;
    const rows = mode === 'standard' ? ['slot', code, ROW, 'slot', ROW] : ['slot', 'slot', code, ROW, 'slot', ROW];
    expect(
      Array.from(main().children, (child) => (child.hasAttribute('data-slot') ? 'slot' : child.getAttribute('class'))),
    ).toEqual(rows);
    // 置き場所の中に、置き場所は無い。
    expect(main().querySelectorAll('[data-slot] [data-slot]')).toHaveLength(0);
    // 段の入れ物の中身は、置き場所だけ。
    for (const child of Array.from(main().children)) {
      if (!child.hasAttribute('data-slot')) {
        expect(Array.from(child.children).every((item) => item.hasAttribute('data-slot'))).toBe(true);
      }
    }
    for (const section of Array.from(main().querySelectorAll('section'))) {
      expect(section.closest('[data-slot]')).not.toBeNull();
    }
    // <main> の外に、置き場所は無い。
    expect(document.querySelectorAll('[data-slot]')).toHaveLength(MODE_SLOTS[mode].length);
  });
});

describe('縦に積む並びでは、どの置き場所も描き直す', () => {
  it('Step のたびに、解説とレジスタが、新しい写しになる', async () => {
    const workbench = await renderMode('standard');
    const register = (): string => slot('cpu').textContent ?? '';
    const before = { cpu: register(), explain: slot('explain').textContent };
    act(() => {
      workbench.step();
    });
    expect(register()).not.toBe(before.cpu);
    expect(slot('explain').textContent).not.toBe(before.explain);
    expect(slot('explain').textContent).toContain('INC A');
    act(() => {
      workbench.step();
    });
    expect(slot('explain').textContent).toContain('JR');
  });
});
