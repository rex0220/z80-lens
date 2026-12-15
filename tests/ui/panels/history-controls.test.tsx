import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { App } from '../../../src/ui/App';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 履歴の操作の部品（Step Back、スライダー、「最新へ」、記録の切り替え、過去の位置での表示）の煙テスト。
// 操作が Workbench につながり、結果が表示に出ることだけを確かめる（docs/architecture.md P3-8 (b)）。
// 細かいロジックは tests/ui/model/ で、スライダーのドラッグと見た目は実際のブラウザで確かめる。

/** 0x0000: XOR A / 0x0001: INC A / 0x0002: OUT (0x10),A / 0x0004: JR 0x0001 */
const COUNTER = `
        ORG  0x0000
START:  XOR  A
LOOP:   INC  A
        OUT  (0x10),A
        JR   LOOP
`;

/** "Hi" を送り、その後は届いた文字を送り返す。 */
const HELLO_ECHO = `
        ORG  0x0000
        LD   A,0x48
        OUT  (0x00),A
        LD   A,0x69
        OUT  (0x00),A
WAIT:   IN   A,(0x01)
        AND  0x01
        JR   Z,WAIT
        IN   A,(0x00)
        OUT  (0x00),A
        JR   WAIT
`;

const NOTICE = '過去を表示中です。最新へ戻ると入力できます。';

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

function button(name: RegExp | string): HTMLButtonElement {
  return screen.getByRole('button', { name });
}

function click(name: RegExp | string, times = 1): void {
  for (let count = 0; count < times; count++) {
    fireEvent.click(button(name));
  }
}

function slider(): HTMLInputElement {
  return screen.getByRole('slider', { name: '履歴の位置' });
}

function recordingBox(): HTMLInputElement {
  return screen.getByRole('checkbox', { name: '履歴を記録' });
}

function positionText(): string {
  return document.querySelector('[data-history="position"]')?.textContent ?? '';
}

function pastBadge(): string | undefined {
  return document.querySelector('[data-history="past"]')?.textContent ?? undefined;
}

function registerHex(label: string): string {
  return document.querySelector(`tr[data-register="${label}"] td`)?.textContent ?? '';
}

function dipButtons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-dip]'));
}

function terminalInput(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: 'UART への入力' });
}

describe('起動直後', () => {
  it('履歴の部品がそろっていて、記録が無いあいだは動かせない', async () => {
    await renderApp(COUNTER);

    expect(button('Step Back').disabled).toBe(true);
    expect(slider().disabled).toBe(true);
    expect(button('最新へ').disabled).toBe(true);
    expect(recordingBox().checked).toBe(true);
    expect(recordingBox().disabled).toBe(false);
    expect(positionText()).toBe('履歴 0 / 0（まだ記録がありません）');
    expect(pastBadge()).toBeUndefined();
  });

  it('Step Back は、Step の左にある', async () => {
    await renderApp(COUNTER);
    const names = screen
      .getAllByRole('button')
      .map((element) => element.textContent?.trim() ?? '')
      .filter((name) => /Run|Pause|Step|Reset/.test(name));
    expect(names).toEqual(['▶ Run', '⏸ Pause', 'Step Back', 'Step', 'Reset']);
  });
});

describe('Step Back', () => {
  it('Step した後は押せるようになり、押すと表示が 1 命令ぶん戻る', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 2); // XOR A / INC A
    expect(registerHex('A')).toBe('01');
    expect(registerHex('PC')).toBe('0002');
    expect(positionText()).toBe('履歴 2 / 2（最新）');

    click('Step Back');

    expect(registerHex('A')).toBe('00');
    expect(registerHex('PC')).toBe('0001');
    expect(positionText()).toBe('履歴 1 / 2（最新の 1 命令前）');
  });

  it('いちばん古い位置まで戻ると、押せなくなる', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 2);
    click('Step Back', 2);

    expect(button('Step Back').disabled).toBe(true);
    expect(registerHex('A')).toBe('FF');
    expect(positionText()).toBe('履歴 0 / 2（最新の 2 命令前）');
  });

  it('LED の表示と累計も戻る', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 3); // OUT (0x10),A まで
    expect(document.querySelectorAll('[data-led][data-on="true"]')).toHaveLength(1);
    expect(document.body.textContent).toContain('3 命令・');

    click('Step Back');

    expect(document.querySelectorAll('[data-led][data-on="true"]')).toHaveLength(0);
    expect(document.body.textContent).toContain('2 命令・');
  });

  it('戻した位置で、その位置へ着いた命令の変化を強調する', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 4); // JR まで。変わるのは PC と R
    click('Step Back', 2); // INC A を実行した直後

    const changed = Array.from(
      document.querySelectorAll('tr[data-register][data-changed="true"]'),
      (row) => row.getAttribute('data-register'),
    );
    expect(changed).toContain('A');
  });
});

describe('スライダー', () => {
  it('範囲は 0 から記録の数まで。つまみは今の位置', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 5);

    expect(slider().disabled).toBe(false);
    expect([slider().min, slider().max, slider().value, slider().step]).toEqual(['0', '5', '5', '1']);
    expect(slider().getAttribute('aria-valuetext')).toBe('履歴 5 / 5（最新）');
  });

  it('動かすと、その位置へ移る', async () => {
    const { workbench } = await renderApp(COUNTER);
    click(/^Step$/, 5);

    fireEvent.change(slider(), { target: { value: '2' } });

    expect(workbench.board.history.position).toBe(2);
    expect(slider().value).toBe('2');
    expect(registerHex('PC')).toBe('0002');
    expect(positionText()).toBe('履歴 2 / 5（最新の 3 命令前）');
    expect(slider().getAttribute('aria-valuetext')).toBe('履歴 2 / 5（最新の 3 命令前）');

    fireEvent.change(slider(), { target: { value: '5' } });
    expect(positionText()).toBe('履歴 5 / 5（最新）');
  });

  it('Step Back と Step に合わせて、つまみが動く', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 3);
    click('Step Back', 2);
    expect(slider().value).toBe('1');
    click(/^Step$/);
    expect(slider().value).toBe('2');
    expect(slider().max).toBe('3');
  });

  it('位置の文の枠は、幅を決めるが、並びの幅を越えない（狭い画面で横にはみ出さない）', async () => {
    // happy-dom はレイアウトを計算しないので、クラスで確かめる。はみ出さないことは、ブラウザで確かめた
    // （docs/architecture.md S1-10 のステップ 9）。
    await renderApp(COUNTER);
    const box = document.querySelector('[data-history="position"]');
    expect(box?.classList.contains('min-w-[min(23rem,100%)]')).toBe(true);
    expect(box?.parentElement?.classList.contains('flex-wrap')).toBe(true);
  });
});

describe('「最新へ」', () => {
  it('過去の位置にいるあいだだけ押せて、押すと最新へ戻る', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 4);
    expect(button('最新へ').disabled).toBe(true);
    fireEvent.change(slider(), { target: { value: '1' } });
    expect(button('最新へ').disabled).toBe(false);

    click('最新へ');

    expect(positionText()).toBe('履歴 4 / 4（最新）');
    expect(registerHex('PC')).toBe('0001');
    expect(button('最新へ').disabled).toBe(true);
  });
});

describe('過去の位置での表示', () => {
  it('印を出し、最新へ戻ると消える', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 3);
    expect(pastBadge()).toBeUndefined();

    click('Step Back');
    expect(pastBadge()).toBe('過去を表示中');

    click(/^Step$/);
    expect(pastBadge()).toBeUndefined();
  });

  it('DIP スイッチを押せなくして、理由を添える', async () => {
    const { workbench } = await renderApp(COUNTER);
    click(/^Step$/, 3);
    expect(dipButtons().every((element) => !element.disabled)).toBe(true);
    expect(document.querySelector('[data-dip-notice]')).toBeNull();

    click('Step Back');

    expect(dipButtons()).toHaveLength(8);
    expect(dipButtons().every((element) => element.disabled)).toBe(true);
    expect(document.querySelector('[data-dip-notice]')?.textContent).toBe(NOTICE);
    // 理由の文を、スイッチから参照する（読み上げで、スイッチと一緒に伝わる）。
    const dipNoticeId = document.querySelector('[data-dip-notice]')?.id ?? '';
    expect(dipNoticeId).not.toBe('');
    expect(dipButtons().map((element) => element.getAttribute('aria-describedby'))).toEqual(
      new Array<string>(8).fill(dipNoticeId),
    );
    fireEvent.click(dipButtons()[0] as HTMLButtonElement);
    expect(workbench.board.dip.value).toBe(0x00);

    click('最新へ');
    expect(dipButtons().every((element) => !element.disabled)).toBe(true);
    expect(document.querySelector('[data-dip-notice]')).toBeNull();
    expect(dipButtons().every((element) => !element.hasAttribute('aria-describedby'))).toBe(true);
    fireEvent.click(dipButtons()[0] as HTMLButtonElement);
    expect(workbench.board.dip.value).toBe(0x80);
  });

  it('ターミナルの入力と Break を止めて、理由を添える', async () => {
    const { workbench } = await renderApp(HELLO_ECHO);
    click(/^Step$/, 6);
    expect(terminalInput().disabled).toBe(false);
    expect(document.querySelector('[data-terminal="past-notice"]')).toBeNull();

    click('Step Back');

    expect(terminalInput().disabled).toBe(true);
    expect(button(/^Break/).disabled).toBe(true);
    expect(document.querySelector('[data-terminal="past-notice"]')?.textContent).toBe(NOTICE);
    expect(document.body.textContent).not.toContain('画面をクリックして入力');
    // 理由の文を、入力欄と Break のボタンから参照する。DIP スイッチの文とは別の id。
    const terminalNoticeId = document.querySelector('[data-terminal="past-notice"]')?.id ?? '';
    expect(terminalNoticeId).not.toBe('');
    expect(terminalInput().getAttribute('aria-describedby')).toBe(terminalNoticeId);
    expect(button(/^Break/).getAttribute('aria-describedby')).toBe(terminalNoticeId);
    expect(document.querySelector('[data-dip-notice]')?.id).not.toBe(terminalNoticeId);
    // 画面を押しても、入力欄にフォーカスを移さない
    fireEvent.click(screen.getByRole('log', { name: 'UART の出力' }));
    expect(document.activeElement).not.toBe(terminalInput());
    fireEvent.change(terminalInput(), { target: { value: 'a' } });
    expect(workbench.board.uart.getState().rxCount).toBe(0);
    expect(document.querySelector('[data-terminal="skipped"]')).toBeNull();

    click('最新へ');
    expect(terminalInput().disabled).toBe(false);
    expect(button(/^Break/).disabled).toBe(false);
    expect(terminalInput().hasAttribute('aria-describedby')).toBe(false);
    expect(button(/^Break/).hasAttribute('aria-describedby')).toBe(false);
    expect(document.body.textContent).toContain('画面をクリックして入力');
    fireEvent.change(terminalInput(), { target: { value: 'a' } });
    expect(workbench.board.uart.getState().rxCount).toBe(1);
  });

  it('過去の位置で入力しようとしても、前に出した知らせ（送らなかった文字）は変わらない', async () => {
    await renderApp(HELLO_ECHO);
    click(/^Step$/, 6);
    fireEvent.change(terminalInput(), { target: { value: 'あ' } });
    const notice = document.querySelector('[data-terminal="skipped"]')?.textContent;
    expect(notice).toContain('1 文字');

    click('Step Back');
    fireEvent.change(terminalInput(), { target: { value: 'a' } });

    expect(document.querySelector('[data-terminal="skipped"]')?.textContent).toBe(notice);
  });

  it('過去の位置でも、ターミナルには最新までの出力が出たまま', async () => {
    await renderApp(HELLO_ECHO);
    click(/^Step$/, 4);
    const log = screen.getByRole('log', { name: 'UART の出力' });
    expect(log.textContent).toContain('Hi');

    fireEvent.change(slider(), { target: { value: '0' } });
    expect(log.textContent).toContain('Hi');
    click(/^Step$/, 4);
    expect(log.textContent?.match(/Hi/g)).toHaveLength(1);
  });
});

describe('連続実行中', () => {
  it('Step Back・スライダー・「最新へ」・記録の切り替えは、どれも動かせない', async () => {
    const { clock } = await renderApp(COUNTER);
    click(/^Step$/, 3);
    click(/Run/);
    act(() => {
      clock.frames(3);
    });

    expect(button('Step Back').disabled).toBe(true);
    expect(slider().disabled).toBe(true);
    expect(button('最新へ').disabled).toBe(true);
    expect(recordingBox().disabled).toBe(true);

    click(/Pause/);
    expect(button('Step Back').disabled).toBe(false);
    expect(slider().disabled).toBe(false);
    expect(recordingBox().disabled).toBe(false);
  });

  it('フレームごとに、位置の文とスライダーが進む', async () => {
    const { clock } = await renderApp(COUNTER);
    click(/Run/);
    act(() => {
      clock.frames(2); // 100 inst/s: 1 命令 + 1 命令
    });
    expect(positionText()).toBe('履歴 2 / 2（最新）');
    act(() => {
      clock.frame(100); // 10 命令
    });
    expect(positionText()).toBe('履歴 12 / 12（最新）');
    expect([slider().max, slider().value]).toEqual(['12', '12']);
  });

  it('過去の位置から Run すると、記録をなぞっていることを印に出し、最新に着くと消える', async () => {
    const { clock } = await renderApp(COUNTER);
    click(/^Step$/, 4);
    fireEvent.change(slider(), { target: { value: '0' } });

    click(/Run/);
    expect(pastBadge()).toBe('過去の記録を再生中');
    act(() => {
      clock.frame(16);
    });
    expect(positionText()).toBe('履歴 1 / 4（最新の 3 命令前）');
    expect(pastBadge()).toBe('過去の記録を再生中');

    act(() => {
      clock.frame(100);
    });
    expect(pastBadge()).toBeUndefined();
    expect(positionText()).toBe('履歴 11 / 11（最新）');
  });
});

describe('記録の切り替え', () => {
  it('切ると履歴が消え、戻せなくなる。入れ直すと、また記録する', async () => {
    const { workbench } = await renderApp(COUNTER);
    click(/^Step$/, 3);

    fireEvent.click(recordingBox());

    expect(recordingBox().checked).toBe(false);
    expect(workbench.board.history.recording).toBe(false);
    expect(positionText()).toBe('記録していません（戻れません）');
    expect(button('Step Back').disabled).toBe(true);
    expect(slider().disabled).toBe(true);
    click(/^Step$/, 2); // JR / INC A（記録していなくても、実行は進む）
    expect(button('Step Back').disabled).toBe(true);
    expect(registerHex('PC')).toBe('0002');

    fireEvent.click(recordingBox());
    expect(recordingBox().checked).toBe(true);
    expect(positionText()).toBe('履歴 0 / 0（まだ記録がありません）');
    click(/^Step$/);
    expect(positionText()).toBe('履歴 1 / 1（最新）');
    expect(button('Step Back').disabled).toBe(false);
  });

  it('過去の位置で切ると、最新の状態に戻り、印が消える', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 4);
    click('Step Back', 3);
    expect(registerHex('PC')).toBe('0001');

    fireEvent.click(recordingBox());

    expect(registerHex('PC')).toBe('0001'); // JR で 0x0001 へ戻った、最新の位置
    expect(registerHex('A')).toBe('01');
    expect(pastBadge()).toBeUndefined();
    expect(document.body.textContent).toContain('4 命令・');
  });
});

describe('Reset', () => {
  it('履歴が消え、過去の印も消える', async () => {
    await renderApp(COUNTER);
    click(/^Step$/, 4);
    click('Step Back');

    click(/Reset/);

    expect(positionText()).toBe('履歴 0 / 0（まだ記録がありません）');
    expect(pastBadge()).toBeUndefined();
    expect(button('Step Back').disabled).toBe(true);
    expect(dipButtons().every((element) => !element.disabled)).toBe(true);
  });
});
