import { Profiler, StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { MESSAGES } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// Stage 2a の再レビュー 2 回目で足した画面の回帰（docs/architecture.md S2a-12 (l)）。
// Codex のテストを入れたもの。履歴の検索の欄の、行で探すときの理由と「見つかりませんでした」の寿命。
// 記録の切り替えのテストは、Reset を挟まずに確かめる（前のテストは、Reset でも消えるので見分けられなかった）。

const JA = MESSAGES.ja;
const EN = MESSAGES.en;

const SOURCE = [
  '        ORG 0x0000',
  '        NOP',
  '        NOP',
  '        NOP',
  '        NOP',
  '        NOP',
  '        NOP',
  '        NOP',
  '        NOP',
  '        HALT',
  '',
].join('\n');

const BAD = '        BOGUS\n';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function setup() {
  const clock = new FakeClock();
  const workbench = new Workbench({
    clock,
    assembler: createAsm80Adapter(),
  });

  expect((await workbench.loadSource(SOURCE)).status).toBe('loaded');

  const commits = vi.fn();

  render(
    <StrictMode>
      <Profiler id="workbench" onRender={commits}>
        <App workbench={workbench} initialLang="ja" />
      </Profiler>
    </StrictMode>,
  );

  act(() => {
    workbench.step();
    workbench.step();
    workbench.step();
  });

  toggle();

  return { workbench, clock, commits };
}

function toggle(): void {
  fireEvent.click(
    screen.getByRole('button', { name: JA.historySearch.toggle }),
  );
}

function form(): HTMLElement {
  return screen.getByRole('form', { name: JA.historySearch.formLabel });
}

function changeKind(kind: 'line' | 'pc'): void {
  fireEvent.change(
    within(form()).getByRole('combobox', { name: JA.historySearch.kind }),
    { target: { value: kind } },
  );
}

function lineInput(): HTMLInputElement {
  return within(form()).getByRole<HTMLInputElement>('textbox', {
    name: JA.historySearch.line,
  });
}

function backward(): void {
  const button = within(form()).getByRole<HTMLButtonElement>('button', {
    name: JA.historySearch.backward,
  });

  expect(button.disabled).toBe(false);
  fireEvent.click(button);
}

function searchLine(line: string): void {
  changeKind('line');
  fireEvent.change(lineInput(), { target: { value: line } });
  backward();
}

function edit(workbench: Workbench, source: string): void {
  act(() => {
    workbench.setSource(source);
  });
}

function expectReason(reason: 'line' | 'lineDirty' | 'lineNoCode'): void {
  const alert = within(form()).getByRole('alert');
  const input = lineInput();

  expect(alert.textContent).toBe(JA.historySearch.draftErrors[reason]);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(alert.id).not.toBe('');
  expect(input.getAttribute('aria-describedby')).toBe(alert.id);
}

function expectNoReason(): void {
  expect(within(form()).queryByRole('alert')).toBeNull();
  expect(lineInput().getAttribute('aria-invalid')).toBe('false');
  expect(lineInput().hasAttribute('aria-describedby')).toBe(false);
}

function notice(): string | null | undefined {
  return form().querySelector('[data-history="search-notice"]')?.textContent;
}

describe('Stage 2a 再レビュー 2 回目: 行で探すときの理由の寿命', () => {
  it('書き換えたまま別の編集をしてアセンブルに失敗しても、理由を残す', async () => {
    const { workbench } = await setup();
    const program = workbench.getSnapshot().program;

    edit(workbench, `${SOURCE}; edited\n`);
    searchLine('2');
    expectReason('lineDirty');

    edit(workbench, BAD);
    expect(workbench.getSnapshot().dirty).toBe(true);
    expectReason('lineDirty');

    await act(async () => {
      const result = await workbench.loadSource(BAD);
      expect(result.status).toBe('failed');
    });

    expect(workbench.getSnapshot().program).toBe(program);
    expect(workbench.getSnapshot().dirty).toBe(true);
    expectReason('lineDirty');

    edit(workbench, SOURCE);
    expectNoReason();

    edit(workbench, BAD);
    expectNoReason();
  });

  it('先のアセンブルが追い越され、後のアセンブルが失敗しても、書き換えの理由を残す', async () => {
    const { workbench } = await setup();
    const program = workbench.getSnapshot().program;

    edit(workbench, `${SOURCE}; first\n`);
    searchLine('2');
    expectReason('lineDirty');

    await act(async () => {
      const older = workbench.loadPreset(`${SOURCE}; older\n`);
      const newer = workbench.loadSource(BAD);

      expect((await older).status).toBe('superseded');
      expect((await newer).status).toBe('failed');
    });

    expect(workbench.getSnapshot().program).toBe(program);
    expect(workbench.getSnapshot().dirty).toBe(true);
    expectReason('lineDirty');
  });

  it('行番号 0 の理由は、書き換えの往復とプリセットの読み込みでも残る', async () => {
    const { workbench } = await setup();
    const previous = workbench.getSnapshot().program;

    edit(workbench, `${SOURCE}; edit\n`);
    searchLine('0');
    expectReason('line');

    edit(workbench, SOURCE);
    expectReason('line');

    await act(async () => {
      const result = await workbench.loadPreset(`${SOURCE}; preset\n`);
      expect(result.status).toBe('loaded');
    });

    expect(workbench.getSnapshot().program).not.toBe(previous);
    expect(workbench.getSnapshot().dirty).toBe(false);
    expect(lineInput().value).toBe('0');
    expectReason('line');
  });

  it('StrictMode で、閉じた欄の理由をプリセットの読み込みで捨てる', async () => {
    const { workbench } = await setup();
    const spy = vi.spyOn(console, 'error');

    searchLine('1');
    expectReason('lineNoCode');

    toggle();
    expect(screen.queryByRole('form', {
      name: JA.historySearch.formLabel,
    })).toBeNull();

    const previous = workbench.getSnapshot().program;

    await act(async () => {
      const result = await workbench.loadPreset(`${SOURCE}; replaced\n`);
      expect(result.status).toBe('loaded');
    });

    expect(workbench.getSnapshot().program).not.toBe(previous);
    expect(workbench.getSnapshot().dirty).toBe(false);

    toggle();
    expect(lineInput().value).toBe('1');
    expectNoReason();

    const messages = spy.mock.calls
      .map((args) => args.map(String).join(' '))
      .join('\n');

    expect(messages).not.toMatch(
      /cannot update a component|too many re-renders|maximum update depth|change in the order of hooks/i,
    );
  });

  it('Step・Step Back・Watchpoint・Reset・言語変更で行の理由を残す', async () => {
    const { workbench } = await setup();

    searchLine('1');
    expectReason('lineNoCode');

    const previous = workbench.getSnapshot();

    act(() => {
      workbench.stepBack();
    });
    expect(workbench.getSnapshot().history).not.toBe(previous.history);
    expectReason('lineNoCode');

    act(() => {
      workbench.step();
    });
    expectReason('lineNoCode');

    act(() => {
      workbench.addWatchpoint({
        kind: 'memory',
        access: 'write',
        start: 0xFFFF,
        end: 0xFFFF,
      });
    });
    expect(workbench.getSnapshot().watchpoints).toHaveLength(1);
    expectReason('lineNoCode');

    act(() => {
      workbench.reset();
    });
    expect(workbench.getSnapshot().totalSteps).toBe(0);
    expect(workbench.getSnapshot().program).toBe(previous.program);
    expectReason('lineNoCode');

    fireEvent.click(screen.getByRole('button', { name: 'EN' }));

    const english = screen.getByRole('form', {
      name: EN.historySearch.formLabel,
    });
    expect(within(english).getByRole('alert').textContent).toBe(
      EN.historySearch.draftErrors.lineNoCode,
    );
  });

  it('Run の各フレームで理由を残し、再描画は 1 フレーム 1 回のまま', async () => {
    const { workbench, clock, commits } = await setup();

    edit(workbench, `${SOURCE}; dirty\n`);
    searchLine('2');
    expectReason('lineDirty');

    act(() => {
      workbench.run();
    });

    try {
      for (let index = 0; index < 2; index++) {
        const before = workbench.getSnapshot().totalSteps;
        commits.mockClear();

        act(() => {
          expect(clock.frame(16)).toBe(1);
        });

        expect(workbench.getSnapshot().totalSteps).toBeGreaterThan(before);
        expect(commits).toHaveBeenCalledTimes(1);
        expectReason('lineDirty');
      }
    } finally {
      act(() => {
        workbench.pause();
      });
    }
  });

  it('条件の種類を往復すると、行の値は残り、前の理由は戻らない', async () => {
    await setup();

    searchLine('1');
    expectReason('lineNoCode');

    changeKind('pc');
    expect(within(form()).queryByRole('alert')).toBeNull();

    changeKind('line');
    expect(lineInput().value).toBe('1');
    expectNoReason();

    backward();
    expectReason('lineNoCode');
  });
});

describe('Stage 2a 再レビュー 2 回目: 「見つかりませんでした」と記録の切り替え', () => {
  it('Reset を挟まずに記録を切ると、その時点で知らせが消え、入れ直しても戻らない', async () => {
    const { workbench } = await setup();

    fireEvent.change(
      within(form()).getByRole('textbox', { name: JA.historySearch.address }),
      { target: { value: 'FFFF' } },
    );
    backward();
    expect(notice()).toBe(JA.historySearch.notFound);

    const before = workbench.getSnapshot();
    expect(before.totalSteps).toBeGreaterThan(0);

    act(() => {
      workbench.setHistoryRecording(false);
    });

    expect(workbench.board.history.recording).toBe(false);
    expect(workbench.board.history.length).toBe(0);
    expect(workbench.getSnapshot().totalSteps).toBe(before.totalSteps);
    expect(workbench.getSnapshot().history).not.toBe(before.history);
    expect(notice()).toBe('');

    act(() => {
      workbench.setHistoryRecording(true);
    });

    expect(workbench.board.history.recording).toBe(true);
    expect(workbench.board.history.length).toBe(0);
    expect(workbench.getSnapshot().totalSteps).toBe(before.totalSteps);
    expect(notice()).toBe('');
  });
});
