import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 演出（前の値、入れ替えの印、積んだ・取り出したの印、短く光る動き）の煙テスト。
// 判定が表示につながること、動きのクラスが 1 命令ぶんの動きの直後にだけ付くことを確かめる
// （docs/architecture.md P3-8 (c)）。細かい判定は tests/ui/model/ で、動きの見た目は実際のブラウザで確かめる。

/**
 * 0x0000: LD SP,0x8000 / 0x0003: LD A,0x12 / 0x0005: INC A / 0x0006: INC A / 0x0007: EX AF,AF'
 * 0x0008: EXX / 0x0009: LD BC,0x1234 / 0x000C: PUSH BC / 0x000D: POP DE / 0x000E: LD HL,0x4005
 * 0x0011: INC (HL) / 0x0012: INC (HL) / 0x0013: LD A,(0x4005) / 0x0016: LD (0x0020),A / 0x0019: HALT
 */
const PROGRAM = `
        ORG  0x0000
        LD   SP,0x8000
        LD   A,0x12
        INC  A
        INC  A
        EX   AF,AF'
        EXX
        LD   BC,0x1234
        PUSH BC
        POP  DE
        LD   HL,0x4005
        INC  (HL)
        INC  (HL)
        LD   A,(0x4005)
        LD   (0x0020),A
        HALT
`;

/** 0x0000: LD HL,0x4000 / 0x0003: INC (HL) / 0x0004: INC A / 0x0005: JR 0x0003 */
const LOOP = `
        ORG  0x0000
        LD   HL,0x4000
LOOP:   INC  (HL)
        INC  A
        JR   LOOP
`;

/** 0x8000: LD SP,0x4001 / 0x8003: LD BC,0x1234 / 0x8006: PUSH BC（0x4000 は RAM、0x3FFF は ROM） */
const BOUNDARY_PUSH = `
        ORG  0x8000
        LD   SP,0x4001
        LD   BC,0x1234
        PUSH BC
`;

const MOTION = '.effect-flash, .effect-ring, .effect-swap-from-right, .effect-swap-from-left';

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

function click(name: RegExp | string, times = 1): void {
  for (let count = 0; count < times; count++) {
    fireEvent.click(screen.getByRole('button', { name }));
  }
}

function step(times = 1): void {
  click('Step', times);
}

function panel(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

function query(root: HTMLElement, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`No element: ${selector}`);
  }
  return element;
}

/** 読み上げ専用の文字（sr-only）を除いた、目に見える文字。 */
function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('.sr-only')) {
    hidden.remove();
  }
  return copy.textContent ?? '';
}

function registerRow(label: string): HTMLElement {
  return query(panel('レジスタ'), `tr[data-register="${label}"]`);
}

/** 「直前の命令での変化」に並んでいるもの。 */
function registerChanges(): string[] {
  return Array.from(panel('レジスタ').querySelectorAll('[data-register-change]'), visibleText);
}

function flag(name: string): HTMLElement {
  return query(panel('フラグ'), `[data-flag="${name}"]`);
}

function memoryCell(address: string): HTMLElement {
  return query(panel('メモリ'), `td[data-address="${address}"]`);
}

function writesLine(): HTMLElement {
  return query(panel('メモリ'), '[data-memory-access="writes"]');
}

function stackRow(address: string): HTMLElement {
  return query(panel('スタック'), `tr[data-stack-address="${address}"]`);
}

function stackMotion(): string | undefined {
  return panel('スタック').querySelector('[data-stack="motion"]')?.textContent ?? undefined;
}

/** 印が付いているスタックの行を `番地:印:文字` にして並べる。 */
function stackMarks(): string[] {
  return Array.from(
    panel('スタック').querySelectorAll('tr[data-mark]'),
    (row) =>
      `${row.getAttribute('data-stack-address')}:${row.getAttribute('data-mark')}:${
        row.lastElementChild?.textContent ?? ''
      }`,
  );
}

/** 動きのクラスが付いている要素の数。 */
function motionCount(): number {
  return document.querySelectorAll(MOTION).length;
}

describe('プログラムを置いた直後', () => {
  it('動きのクラスも、印も、前の値も無い', async () => {
    await renderApp();
    expect(motionCount()).toBe(0);
    expect(registerChanges()).toEqual([]);
    expect(visibleText(query(panel('レジスタ'), '[data-register-changes="list"]'))).toBe(
      '直前の命令での変化:なし',
    );
    expect(registerRow('A').getAttribute('title')).toBeNull();
    expect(writesLine().textContent).toBe('');
    expect(stackMotion()).toBeUndefined();
    expect(stackMarks()).toEqual([]);
    expect(panel('レジスタ').querySelector('[data-swapped]')).toBeNull();
  });
});

describe('レジスタの前の値', () => {
  it('変化したレジスタの行に前の値が付き、短く光る', async () => {
    await renderApp();
    step(2); // LD A,0x12
    const row = registerRow('A');
    expect(row.getAttribute('data-changed')).toBe('true');
    expect(row.getAttribute('title')).toBe('前の値: FF');
    expect(row.className).toContain('effect-flash');
    expect(visibleText(query(row, 'th'))).toBe('A•');
    expect(query(row, 'th').textContent).toBe('A• （変化。前の値 FF）');

    const unchanged = registerRow('B');
    expect(unchanged.getAttribute('title')).toBeNull();
    expect(unchanged.className).not.toContain('effect-');
    expect(query(unchanged, 'th').textContent).toBe('B');
  });

  it('16bit のレジスタの前の値は 4 桁で出す', async () => {
    await renderApp();
    step(); // LD SP,0x8000
    expect(registerRow('SP').getAttribute('title')).toBe('前の値: FFFF');
    expect(registerRow('PC').getAttribute('title')).toBe('前の値: 0000');
    step(6); // LD BC,0x1234
    expect(registerRow('BC').getAttribute('title')).toBe('前の値: 0000');
    expect(registerRow('B').getAttribute('title')).toBe('前の値: 00');
  });

  it('表の下に、変化したレジスタの前の値と今の値を並べる', async () => {
    await renderApp();
    step(); // LD SP,0x8000
    expect(registerChanges()).toEqual(['SP FFFF → 8000', 'PC 0000 → 0003', 'R 00 → 01']);
    step(); // LD A,0x12
    expect(registerChanges()).toEqual(['A FF → 12', 'PC 0003 → 0005', 'R 01 → 02']);
    expect(visibleText(query(panel('レジスタ'), '[data-register-changes="list"]'))).toBe(
      '直前の命令での変化:A FF → 12PC 0003 → 0005R 01 → 02',
    );
    // 読み上げでは「FF から 12」。
    expect(query(panel('レジスタ'), '[data-register-change="A"]').textContent).toBe('A FF → から 12');
  });

  it('続けて変化した行は、動きを最初からやり直す（要素を作り直す）。変化していない行はそのまま', async () => {
    await renderApp();
    step(3); // INC A
    const first = registerRow('A');
    const untouched = registerRow('B');
    expect(first.className).toContain('effect-flash');
    step(); // INC A
    const second = registerRow('A');
    expect(second).not.toBe(first);
    expect(second.className).toContain('effect-flash');
    expect(registerRow('B')).toBe(untouched);
  });

  it('停止した印（HALT）も、変化したら短く光る', async () => {
    await renderApp();
    step(14);
    const before = query(panel('レジスタ'), '[data-status="HALT"]');
    expect(before.className).not.toContain('effect-flash');
    step(); // HALT
    const halted = query(panel('レジスタ'), '[data-status="HALT"]');
    expect(halted.getAttribute('data-changed')).toBe('true');
    expect(halted.className).toContain('effect-flash');
    expect(query(panel('レジスタ'), '[data-status="IFF1"]').className).not.toContain('effect-flash');
    expect(registerChanges()).toEqual(['PC 0019 → 001A', 'R 0E → 0F', 'HALT 0 → 1']);
  });
});

describe('フラグ', () => {
  it('変化したフラグだけが短く光る', async () => {
    await renderApp();
    step(3); // INC A（0x12 → 0x13。リセット直後の F は 0xFF なので、C 以外が 0 になる）
    const flashing = ['S', 'Z', 'H', 'P/V', 'N', 'C'].filter((name) =>
      flag(name).className.includes('effect-flash'),
    );
    expect(flashing).toEqual(['S', 'Z', 'H', 'P/V', 'N']);
    const first = flag('S');
    const untouched = flag('C');

    step(); // INC A（フラグは変わらない）
    expect(panel('フラグ').querySelectorAll(MOTION)).toHaveLength(0);
    expect(flag('S')).not.toBe(first);
    expect(flag('C')).toBe(untouched);
  });
});

describe('表と裏の入れ替え', () => {
  it("EX AF,AF' は、A・F と A'・F' に入れ替えの印を付け、互いの側から入ってくる", async () => {
    await renderApp();
    step(5);
    for (const label of ['A', 'F']) {
      const row = registerRow(label);
      expect(row.getAttribute('data-swapped')).toBe('true');
      expect(visibleText(query(row, 'th'))).toBe(`${label}⇄`);
      expect(row.className).toContain('effect-swap-from-right');
      expect(row.className).not.toContain('effect-swap-from-left');
      expect(row.className).not.toContain('effect-flash');
    }
    for (const label of ["A'", "F'"]) {
      const row = registerRow(label);
      expect(row.getAttribute('data-swapped')).toBe('true');
      expect(visibleText(query(row, 'th'))).toBe(`${label}⇄`);
      expect(row.className).toContain('effect-swap-from-left');
      expect(row.className).not.toContain('effect-swap-from-right');
    }
    expect(query(registerRow('A'), 'th').textContent).toBe('A⇄ （入れ替え） （変化。前の値 14）');
    expect(panel('レジスタ').querySelectorAll('[data-swapped]')).toHaveLength(4);
    // 入れ替えではない変化（PC）は、光るだけ。
    expect(registerRow('PC').className).toContain('effect-flash');
    expect(registerRow('PC').getAttribute('data-swapped')).toBeNull();
  });

  it('EXX は、値が同じで変化が無くても、入れ替えの印を付けて動かす', async () => {
    await renderApp();
    step(6); // B〜L は、表も裏も 0
    const row = registerRow('B');
    expect(row.getAttribute('data-swapped')).toBe('true');
    expect(row.getAttribute('data-changed')).toBeNull();
    expect(row.getAttribute('title')).toBeNull();
    expect(query(row, 'th').textContent).toBe('B⇄ （入れ替え）');
    expect(row.className).toContain('effect-swap-from-right');
    expect(registerRow("B'").className).toContain('effect-swap-from-left');
    expect(registerRow('BC').className).toContain('effect-swap-from-right');
    expect(registerRow('HL').getAttribute('data-swapped')).toBe('true');
    expect(panel('レジスタ').querySelectorAll('[data-swapped]')).toHaveLength(15);
    expect(registerRow('A').getAttribute('data-swapped')).toBeNull();
    expect(registerRow('IX').getAttribute('data-swapped')).toBeNull();

    step(); // LD BC,0x1234
    expect(panel('レジスタ').querySelector('[data-swapped]')).toBeNull();
    expect(visibleText(query(registerRow('B'), 'th'))).toBe('B•');
  });
});

describe('メモリの読み書き', () => {
  it('書いたバイトを短く縁取り、前の値と書いた値を表の下に出す', async () => {
    await renderApp();
    step(11); // INC (HL)
    const cell = memoryCell('4005');
    expect(cell.getAttribute('data-access')).toBe('write');
    expect(cell.className).toContain('effect-ring');
    expect(memoryCell('4004').className).not.toContain('effect-ring');
    expect(panel('メモリ').querySelectorAll(MOTION)).toHaveLength(1);
    expect(writesLine().textContent).toBe('書き込みの前 → 後:4005: 00 → 01');
    const detail = query(writesLine(), '[data-write-address="4005"]');
    expect(detail.getAttribute('data-written')).toBe('true');
    expect(detail.className).toContain('bg-mem-write');
  });

  it('同じバイトに続けて書くと、動きを最初からやり直す。ほかのバイトはそのまま', async () => {
    await renderApp();
    step(11);
    const first = memoryCell('4005');
    const untouched = memoryCell('4004');
    step(); // INC (HL)
    const second = memoryCell('4005');
    expect(second).not.toBe(first);
    expect(second.className).toContain('effect-ring');
    expect(memoryCell('4004')).toBe(untouched);
    expect(writesLine().textContent).toBe('書き込みの前 → 後:4005: 01 → 02');
  });

  it('読んだバイトも短く縁取る。書き込みが無ければ、前後の値の行は空', async () => {
    await renderApp();
    step(13); // LD A,(0x4005)
    expect(memoryCell('4005').getAttribute('data-access')).toBe('read');
    expect(memoryCell('4005').className).toContain('effect-ring');
    expect(writesLine().textContent).toBe('');
  });

  it('命令の取り出しは、縁取らない', async () => {
    await renderApp();
    step(); // LD SP,0x8000（0x0000〜0x0002 を取り出す）
    expect(memoryCell('0000').getAttribute('data-access')).toBe('fetch');
    expect(panel('メモリ').querySelectorAll(MOTION)).toHaveLength(0);
  });

  it('同じ行の中でも、命令の取り出しは縁取らず、読み書きしたバイトだけを縁取る', async () => {
    // 0x0000: LD (0x000F),A。取り出す 3 バイトと、書こうとする 0x000F が、同じ行に並ぶ。
    await renderApp(`
        ORG  0x0000
        LD   (0x000F),A
        HALT
`);
    step();
    expect(memoryCell('0000').getAttribute('data-access')).toBe('fetch');
    expect(memoryCell('0000').className).not.toContain('effect-ring');
    expect(memoryCell('000F').getAttribute('data-access')).toBe('blocked');
    expect(memoryCell('000F').className).toContain('effect-ring');
    expect(panel('メモリ').querySelectorAll(MOTION)).toHaveLength(1);
  });

  // Codex レビュー（Phase 3）ユニット 3 の m-4: スクロールで行を描き直しても、終わった動きを
  // もう一度始めない。
  it('縁取りの動きが終わったら、クラスを外す。次の命令では、また縁取る', async () => {
    await renderApp();
    step(11); // INC (HL)
    const cell = memoryCell('4005');
    expect(cell.className).toContain('effect-ring');
    const flashing = document.querySelectorAll('.effect-flash').length;
    expect(flashing).toBeGreaterThan(0);

    // ほかの動きが終わっても、外さない。
    fireEvent.animationEnd(cell, { animationName: 'effect-flash' });
    expect(memoryCell('4005')).toBe(cell);
    expect(cell.className).toContain('effect-ring');

    fireEvent.animationEnd(cell, { animationName: 'effect-ring' });
    expect(memoryCell('4005').className).not.toContain('effect-ring');
    // 強調（どのバイトを書いたか）は残る。
    expect(memoryCell('4005').getAttribute('data-access')).toBe('write');
    // ほかのパネルの動きには、手を出さない。
    expect(document.querySelectorAll('.effect-flash')).toHaveLength(flashing);

    step(); // INC (HL)
    expect(memoryCell('4005').className).toContain('effect-ring');
  });

  it('ROM への書き込みは、書けなかったことを出す', async () => {
    await renderApp();
    step(14); // LD (0x0020),A
    expect(memoryCell('0020').getAttribute('data-access')).toBe('blocked');
    expect(memoryCell('0020').className).toContain('effect-ring');
    expect(writesLine().textContent).toBe('書き込みの前 → 後:0020: 00 のまま（02 は書けなかった）');
    const detail = query(writesLine(), '[data-write-address="0020"]');
    expect(detail.getAttribute('data-written')).toBe('false');
    expect(detail.className).toContain('outline-dashed');
    expect(detail.className).not.toContain('bg-mem-write');
  });

  it('2 バイトを書く命令は、2 つとも出す', async () => {
    await renderApp();
    step(8); // PUSH BC
    expect(Array.from(writesLine().querySelectorAll('[data-write-address]'), (each) => each.textContent)).toEqual([
      '7FFF: 00 → 12',
      '7FFE: 00 → 34',
    ]);
  });
});

describe('スタックの増減', () => {
  it('SP に値を入れる命令は、前後の値を出し、行に印を付けない', async () => {
    await renderApp();
    step(); // LD SP,0x8000
    expect(stackMotion()).toBe('SP FFFF → 8000');
    expect(stackMarks()).toEqual([]);
    expect(panel('スタック').querySelectorAll(MOTION)).toHaveLength(0);
  });

  it('積んだ行に「積んだ」の印を付けて光らせ、SP の向きと量を出す', async () => {
    await renderApp();
    step(8); // PUSH BC
    expect(stackMotion()).toBe('SP −2（積んだ）');
    expect(stackMarks()).toEqual(['7FFE:pushed:積んだ']);
    expect(stackRow('7FFE').className).toContain('effect-flash');
    expect(stackRow('8000').className).not.toContain('effect-flash');
    expect(stackRow('8000').lastElementChild?.textContent).toBe('');
    expect(panel('スタック').querySelectorAll(MOTION)).toHaveLength(1);
  });

  // Codex レビュー（Phase 3）ユニット 3 の M-1
  it('片方のバイトだけ書けなかった PUSH は、書けなかった番地を出し、行にもそのことを出す', async () => {
    await renderApp(BOUNDARY_PUSH);
    step(3); // PUSH BC
    expect(stackMotion()).toBe('SP −2（積んだ。3FFF は書けなかった）');
    expect(stackMarks()).toEqual(['3FFF:pushed:積んだ（一部は書けず）']);
    const row = stackRow('3FFF');
    expect(row.getAttribute('data-partial')).toBe('true');
    expect(row.getAttribute('data-access')).toBe('blocked');
    expect(query(row, 'td:nth-child(4) span').title).toBe('書けなかった書き込み');
    expect(query(row, 'td:nth-child(4) span').textContent).toBe('1200');
  });

  it('全部書けた PUSH の行には、一部が書けなかった印を付けない', async () => {
    await renderApp();
    step(8); // PUSH BC
    expect(stackRow('7FFE').getAttribute('data-partial')).toBeNull();
    expect(stackRow('7FFE').getAttribute('data-access')).toBe('write');
  });

  it('取り出した行に「取り出した」の印を付ける', async () => {
    await renderApp();
    step(9); // POP DE
    expect(stackMotion()).toBe('SP +2（取り出した）');
    expect(stackMarks()).toEqual(['7FFE:popped:取り出した']);
    expect(stackRow('7FFE').className).toContain('effect-flash');
  });

  it('SP が動かない命令では、何も出さない', async () => {
    await renderApp();
    step(10); // LD HL,0x4005
    expect(stackMotion()).toBeUndefined();
    expect(stackMarks()).toEqual([]);
    expect(within(panel('スタック')).getByText('SP = 8000')).toBeDefined();
  });

  it('積んで、取り出して、もう一度同じ場所に積むと、動きを最初からやり直す', async () => {
    await renderApp(`
        ORG  0x0000
        LD   SP,0x8000
LOOP:   PUSH BC
        POP  DE
        JR   LOOP
`);
    step(2); // PUSH BC
    const first = stackRow('7FFE');
    const untouched = stackRow('8002');
    step(3); // POP DE、JR、PUSH BC
    expect(stackMarks()).toEqual(['7FFE:pushed:積んだ']);
    expect(stackRow('7FFE')).not.toBe(first);
    expect(stackRow('8002')).toBe(untouched);
  });
});

describe('動きを出すとき', () => {
  it('連続実行中は、印と文は出すが、動きのクラスは付けない。止めた後も、次の 1 命令まで付けない', async () => {
    const { clock } = await renderApp(LOOP);
    step(2); // INC (HL)
    expect(motionCount()).toBeGreaterThan(0);

    const list = (): HTMLElement => query(panel('レジスタ'), '[data-register-changes="list"]');
    expect(list().className).toContain('min-h-[3.25rem]');
    expect(list().className).not.toContain('overflow-y-auto');

    // メモリの表の下の 2 つの文は、止まっているあいだは折り返す。
    const lines = (): HTMLElement[] => [
      query(panel('メモリ'), '[data-memory-access="summary"]'),
      writesLine(),
    ];
    for (const line of lines()) {
      expect(line.className).toContain('flex-wrap');
      expect(line.className).not.toContain('overflow-hidden');
    }
    expect(query(writesLine(), '[data-write-address]').className).not.toContain('shrink-0');
    expect(query(panel('メモリ'), '[data-access-kind]').className).toContain('flex-wrap');

    click(/Run/);
    expect(motionCount()).toBe(0);
    // 連続実行中は、変化の一覧の高さを 2 行に固定する（パネルの高さを揺らさない）。
    expect(list().className).toContain('h-[3.25rem] overflow-y-auto');
    expect(list().className).not.toContain('min-h-[3.25rem]');
    // メモリの表の下の 2 つの文は、1 行に固定する（Codex レビュー（Phase 3）ユニット 3 の m-3）。
    for (const line of lines()) {
      expect(line.className).toContain('h-5 flex-nowrap overflow-hidden whitespace-nowrap');
      expect(line.className).not.toContain('flex-wrap');
    }
    expect(query(panel('メモリ'), '[data-access-kind]').className).toContain('shrink-0');
    expect(query(panel('メモリ'), '[data-access-kind]').className).not.toContain('flex-wrap');
    act(() => {
      clock.frame();
      clock.frame(100);
    });
    expect(motionCount()).toBe(0);
    expect(document.querySelectorAll('[data-changed]').length).toBeGreaterThan(0);
    expect(registerChanges().length).toBeGreaterThan(0);

    click(/Pause/);
    expect(motionCount()).toBe(0);
    expect(list().className).toContain('min-h-[3.25rem]');
    expect(list().className).not.toContain('overflow-y-auto');
    for (const line of lines()) {
      expect(line.className).toContain('flex-wrap');
      expect(line.className).not.toContain('overflow-hidden');
    }
    expect(writesLine().className).toContain('min-h-5');
    expect(registerChanges().length).toBeGreaterThan(0);

    step();
    expect(motionCount()).toBeGreaterThan(0);
  });

  // Codex レビュー（Phase 3）ユニット 3 の m-3
  it('連続実行中は、書き込みの前後の値を縮めずに 1 行に並べる（入りきらない分は隠れる）', async () => {
    const { workbench, clock } = await renderApp(LOOP);
    act(() => {
      workbench.setSpeed('10');
    });
    click(/Run/);

    // 1 秒に 10 命令なので、100 ミリ秒のフレームで 1 命令ずつ進む（最初のフレームは進まない）。
    // INC (HL)・INC A・JR をひと回りするあいだに、書き込みのある命令を通る。
    const seen: string[] = [];
    for (let frame = 0; frame < 5; frame++) {
      act(() => {
        clock.frame(100);
      });
      const item = writesLine().querySelector('[data-write-address]');
      if (item !== null) {
        seen.push(item.className);
      }
      expect(writesLine().className).toContain('h-5 flex-nowrap overflow-hidden whitespace-nowrap');
    }
    expect(seen.length).toBeGreaterThan(0);
    for (const className of seen) {
      expect(className).toContain('shrink-0');
    }
  });

  it('Step Back で着いた命令にも、動きを出す', async () => {
    await renderApp();
    step(9); // POP DE
    click('Step Back'); // PUSH BC の直後へ戻る
    expect(stackMotion()).toBe('SP −2（積んだ）');
    expect(stackMarks()).toEqual(['7FFE:pushed:積んだ']);
    expect(stackRow('7FFE').className).toContain('effect-flash');
    expect(registerRow('SP').className).toContain('effect-flash');
    expect(registerRow('SP').getAttribute('title')).toBe('前の値: 8000');
    expect(memoryCell('7FFE').className).toContain('effect-ring');
  });

  it('最初の位置まで戻ると、動きも印も無い', async () => {
    await renderApp();
    step(8);
    fireEvent.change(screen.getByRole('slider', { name: '履歴の位置' }), { target: { value: '0' } });
    expect(motionCount()).toBe(0);
    expect(registerChanges()).toEqual([]);
    expect(stackMotion()).toBeUndefined();
    expect(stackMarks()).toEqual([]);
    expect(writesLine().textContent).toBe('');
  });

  it('Reset の後は、動きも印も無い', async () => {
    await renderApp();
    step(8);
    click('Reset');
    expect(motionCount()).toBe(0);
    expect(registerChanges()).toEqual([]);
    expect(stackMarks()).toEqual([]);
  });
});
