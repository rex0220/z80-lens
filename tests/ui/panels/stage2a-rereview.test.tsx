import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { MESSAGES } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Stage 2a の再レビュー 1 回目で足した画面の回帰（docs/architecture.md S2a-12 (i)）。
// 知らせと理由の寿命: 一度消えたら戻らないこと、関係の無い変化では残ること。

const JA = MESSAGES.ja;
const EN = MESSAGES.en;

// 1 行目は空、2 行目は ORG、3〜5 行目は NOP。
const SOURCE = `
        ORG  0x0000
        NOP
        NOP
        NOP
        HALT
`;

const WRITE = {
  kind: 'memory',
  access: 'write',
  start: 0xFFFF,
  end: 0xFFFF,
} as const;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

async function setup(): Promise<Workbench> {
  const workbench = new Workbench({
    clock: new FakeClock(),
    assembler: createAsm80Adapter(),
  });
  expect((await workbench.loadSource(SOURCE)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang="ja" />);
  return workbench;
}

function advance(workbench: Workbench, count = 3): void {
  act(() => {
    for (let index = 0; index < count; index++) {
      workbench.step();
    }
  });
}

function edit(workbench: Workbench, source: string): void {
  act(() => {
    workbench.setSource(source);
  });
}

function searchForm(): HTMLElement {
  fireEvent.click(screen.getByRole('button', { name: JA.historySearch.toggle }));
  return screen.getByRole('form', { name: JA.historySearch.formLabel });
}

function backward(form: HTMLElement): void {
  fireEvent.click(within(form).getByRole('button', { name: JA.historySearch.backward }));
}

function miss(): HTMLElement {
  const form = searchForm();
  fireEvent.change(within(form).getByRole('textbox', { name: JA.historySearch.address }), {
    target: { value: 'FFFF' },
  });
  backward(form);
  expect(notice(form)).toBe(JA.historySearch.notFound);
  return form;
}

function notice(form: HTMLElement): string {
  return form.querySelector('[data-history="search-notice"]')?.textContent ?? '';
}

function memory(): HTMLElement {
  return screen.getByRole('region', { name: JA.memoryPanel.title });
}

function watch(): void {
  fireEvent.change(within(memory()).getByRole('textbox', { name: JA.memoryPanel.address }), {
    target: { value: 'FFFF' },
  });
  fireEvent.click(within(memory()).getByRole('button', { name: JA.memoryPanel.watchWrites }));
}

function memoryResult(): Element | null {
  return memory().querySelector('[data-memory-watch]');
}

function firstId(workbench: Workbench): number {
  const first = workbench.getSnapshot().watchpoints[0];
  if (first === undefined) {
    throw new Error('Expected a watchpoint');
  }
  return first.id;
}

describe('行で探すときの理由は、一度消えたら、探し直すまで戻らない', () => {
  it.each([
    { reason: 'lineDirty', line: '3', initiallyDirty: true },
    { reason: 'lineNoCode', line: '2', initiallyDirty: false },
  ] as const)('$reason: 書き換えの有無が往復しても、戻らない', async ({ reason, line, initiallyDirty }) => {
    const workbench = await setup();
    advance(workbench);

    if (initiallyDirty) {
      edit(workbench, `${SOURCE}; first edit\n`);
    }

    const form = searchForm();
    fireEvent.change(within(form).getByRole('combobox', { name: JA.historySearch.kind }), {
      target: { value: 'line' },
    });
    const input = within(form).getByRole('textbox', { name: JA.historySearch.line });
    fireEvent.change(input, { target: { value: line } });
    backward(form);

    expect(within(form).getByRole('alert').textContent).toBe(
      JA.historySearch.draftErrors[reason],
    );
    expect(input.getAttribute('aria-invalid')).toBe('true');

    const program = workbench.getSnapshot().program;
    edit(workbench, initiallyDirty ? SOURCE : `${SOURCE}; edit\n`);
    expect(within(form).queryByRole('alert')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBe('false');

    // 同じ program・同じ dirty に戻す。検索自体は行わない。
    edit(workbench, initiallyDirty ? `${SOURCE}; second edit\n` : SOURCE);
    expect(workbench.getSnapshot().program).toBe(program);
    expect(workbench.getSnapshot().dirty).toBe(initiallyDirty);

    expect(within(form).queryByRole('alert')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(input.hasAttribute('aria-describedby')).toBe(false);

    // 再検索すれば、現在の状態に対する理由が出る。
    backward(form);
    expect(within(form).getByRole('alert').textContent).toBe(
      JA.historySearch.draftErrors[reason],
    );
  });

  it('同じソースをアセンブルし直す（書き換えは無いまま、プログラムだけ替わる）と、命令の無い行の理由は消える', async () => {
    const workbench = await setup();
    advance(workbench);
    const form = searchForm();
    fireEvent.change(within(form).getByRole('combobox', { name: JA.historySearch.kind }), {
      target: { value: 'line' },
    });
    fireEvent.change(within(form).getByRole('textbox', { name: JA.historySearch.line }), {
      target: { value: '2' },
    });
    backward(form);
    expect(within(form).getByRole('alert').textContent).toBe(JA.historySearch.draftErrors.lineNoCode);

    const before = workbench.getSnapshot().program;
    await act(async () => {
      expect((await workbench.loadSource(SOURCE)).status).toBe('loaded');
    });
    expect(workbench.getSnapshot().program).not.toBe(before);
    expect(workbench.getSnapshot().dirty).toBe(false);
    expect(within(form).queryByRole('alert')).toBeNull();

    // 探し直せば、新しいプログラムでの理由が出る。
    advance(workbench);
    backward(form);
    expect(within(form).getByRole('alert').textContent).toBe(JA.historySearch.draftErrors.lineNoCode);
  });

  it('欄を閉じているあいだに書き換えの有無が往復しても、開き直したときに戻らない', async () => {
    const workbench = await setup();
    advance(workbench);
    edit(workbench, `${SOURCE}; first edit\n`);
    const form = searchForm();
    fireEvent.change(within(form).getByRole('combobox', { name: JA.historySearch.kind }), {
      target: { value: 'line' },
    });
    fireEvent.change(within(form).getByRole('textbox', { name: JA.historySearch.line }), {
      target: { value: '3' },
    });
    backward(form);
    expect(within(form).getByRole('alert').textContent).toBe(JA.historySearch.draftErrors.lineDirty);

    // 閉じる（入力は残る）→ 元に戻す → また書き換える → 開く。
    fireEvent.click(screen.getByRole('button', { name: JA.historySearch.toggle }));
    expect(screen.queryByRole('form', { name: JA.historySearch.formLabel })).toBeNull();
    edit(workbench, SOURCE);
    edit(workbench, `${SOURCE}; second edit\n`);
    expect(workbench.getSnapshot().dirty).toBe(true);
    const reopened = searchForm();
    expect(within(reopened).getByRole<HTMLInputElement>('textbox', { name: JA.historySearch.line }).value).toBe('3');
    expect(within(reopened).queryByRole('alert')).toBeNull();
  });
});

describe('メモリのパネルの「書き込みを監視」と一覧', () => {
  it('16 件でも、同じ条件が無効なら、16 件の理由より「無効」を出す', async () => {
    const workbench = await setup();
    act(() => {
      workbench.addWatchpoint(WRITE);
      workbench.setWatchpointEnabled(firstId(workbench), false);

      // 同じ番地を含む有効な範囲。単一条件とは別物。
      workbench.addWatchpoint({ ...WRITE, start: 0xFFFE });
      workbench.addWatchpoint({ ...WRITE, access: 'readwrite' });

      for (let index = 0; index < 13; index++) {
        workbench.addWatchpoint({
          kind: 'io',
          direction: 'out',
          port: index,
        });
      }
    });

    const list = workbench.getSnapshot().watchpoints;
    expect(list).toHaveLength(16);
    watch();

    expect(workbench.getSnapshot().watchpoints).toBe(list);
    expect(memoryResult()?.getAttribute('data-memory-watch')).toBe('disabled');
    expect(memoryResult()?.textContent).toBe(
      '0xFFFF への書き込みのウォッチポイントは一覧にありますが、無効になっています。',
    );
    expect(memoryResult()?.getAttribute('aria-live')).toBe('polite');
    expect(memoryResult()?.classList.contains('text-changed')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    const panel = screen.getByRole('region', { name: EN.memoryPanel.title });
    expect(panel.querySelector('[data-memory-watch="disabled"]')?.textContent).toBe(
      'A watchpoint for writes to 0xFFFF is already in the list, but it is disabled.',
    );
  });

  it('同じ番地の「読み書き」が無効でも、「書き込み」は別の条件として足せる', async () => {
    const workbench = await setup();
    act(() => {
      workbench.addWatchpoint({ ...WRITE, access: 'readwrite' });
      workbench.setWatchpointEnabled(firstId(workbench), false);
    });

    watch();
    expect(memoryResult()?.getAttribute('data-memory-watch')).toBe('added');
    expect(workbench.getSnapshot().watchpoints).toHaveLength(2);
    expect(workbench.getSnapshot().watchpoints[1]).toMatchObject({
      target: WRITE,
      enabled: true,
    });
  });

  it('一覧を変えない操作・Step・Reset・アセンブルし直しでは知らせが残り、プリセットで消える', async () => {
    const workbench = await setup();
    watch();
    const list = workbench.getSnapshot().watchpoints;

    act(() => {
      workbench.setWatchpointEnabled(firstId(workbench), true);
      workbench.removeWatchpoint(-1);
      workbench.step();
      workbench.reset();
    });
    expect(workbench.getSnapshot().watchpoints).toBe(list);
    expect(memoryResult()?.getAttribute('data-memory-watch')).toBe('added');

    await act(async () => {
      expect((await workbench.loadSource(SOURCE)).status).toBe('loaded');
    });
    expect(workbench.getSnapshot().watchpoints).toBe(list);
    expect(memoryResult()?.getAttribute('data-memory-watch')).toBe('added');

    await act(async () => {
      expect((await workbench.loadPreset(SOURCE)).status).toBe('loaded');
    });
    expect(workbench.getSnapshot().watchpoints).toHaveLength(0);
    expect(memoryResult()).toBeNull();
  });

  it('失敗したプリセットと、追い越されたプリセットでは、知らせは消えない', async () => {
    const workbench = await setup();
    watch();
    const list = workbench.getSnapshot().watchpoints;

    await act(async () => {
      const failed = await workbench.loadPreset('        BOGUS\n');
      expect(failed.status).toBe('failed');
    });
    expect(workbench.getSnapshot().watchpoints).toBe(list);
    expect(memoryResult()?.getAttribute('data-memory-watch')).toBe('added');

    await act(async () => {
      const older = workbench.loadPreset(`${SOURCE}; old\n`);
      const newer = workbench.loadSource(SOURCE);
      expect((await older).status).toBe('superseded');
      expect((await newer).status).toBe('loaded');
    });
    expect(workbench.getSnapshot().watchpoints).toBe(list);
    expect(memoryResult()?.getAttribute('data-memory-watch')).toBe('added');
  });
});

describe('「見つかりませんでした」と履歴の往復', () => {
  it.each(['seek', 'reset', 'recording'] as const)(
    '%s: 同じ位置・長さ・命令の数に戻っても、知らせは戻らない',
    async (operation) => {
      const workbench = await setup();
      advance(workbench);
      const form = miss();
      const before = workbench.getSnapshot();

      act(() => {
        if (operation === 'seek') {
          workbench.seekHistory(1);
          workbench.seekHistory(3);
        } else {
          if (operation === 'recording') {
            workbench.setHistoryRecording(false);
            workbench.setHistoryRecording(true);
          }
          workbench.reset();
          for (let index = 0; index < 3; index++) {
            workbench.step();
          }
        }
      });

      const after = workbench.getSnapshot();
      expect(after.totalSteps).toBe(before.totalSteps);
      expect(after.history).toEqual(before.history);
      expect(after.history).not.toBe(before.history);
      expect(notice(form)).toBe('');
    },
  );

  it('一覧・エディタ・言語の変化では、知らせは残る（言語は訳し直す）', async () => {
    const workbench = await setup();
    advance(workbench);
    const form = miss();
    const before = workbench.getSnapshot();

    act(() => {
      workbench.addWatchpoint(WRITE);
      workbench.setSource(`${SOURCE}; changed\n`);
    });

    expect(workbench.getSnapshot().history).toBe(before.history);
    expect(workbench.getSnapshot().totalSteps).toBe(before.totalSteps);
    expect(notice(form)).toBe(JA.historySearch.notFound);

    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(notice(form)).toBe(EN.historySearch.notFound);
  });

  it('過去の位置で断られた入力は、履歴も知らせも変えない', async () => {
    const workbench = await setup();
    advance(workbench);
    act(() => {
      workbench.seekHistory(2);
    });

    const form = miss();
    const before = workbench.getSnapshot();

    act(() => {
      expect(workbench.typeText('A').refused).toBe(true);
      expect(workbench.sendBreak()).toBe(false);
      workbench.toggleDipSwitch(0);
    });

    expect(workbench.getSnapshot().history).toBe(before.history);
    expect(workbench.getSnapshot().totalSteps).toBe(before.totalSteps);
    expect(notice(form)).toBe(JA.historySearch.notFound);
  });
});
