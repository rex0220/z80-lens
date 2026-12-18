import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { encodeSharedSource } from '../../../src/share';
import { CpmApp } from '../../../src/ui/CpmApp';
import type { LeaveCpmRequest } from '../../../src/ui/CpmApp';
import type { Lang } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import { FakeClock } from '../../helpers/fake-clock';

// 標準モードへ切り替える前の確かめの、フォーカスと読み上げのつながり（docs/architecture.md S3c-6）。
// 本物の Workbench・本物の OS のイメージ。確かめの中身（文・戻る・やめる）は tests/ui/panels/disk-panel.test.tsx。

const KIT = buildCpmKit(CPM_PARTS);
const LED = PRESET_PROGRAMS.find(({ id }) => id === 'led-counter')!;

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.lang = '';
  window.history.replaceState(null, '', '/');
});

function renderApp(lang: Lang = 'ja') {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: KIT });
  const leaves: LeaveCpmRequest[] = [];
  render(
    <StrictMode>
      <CpmApp workbench={workbench} initialLang={lang} onLeave={(request) => leaves.push(request)} />
    </StrictMode>,
  );
  return { workbench, leaves };
}

/** ディスクに、保存していない変更を作る。 */
function makeDirty(workbench: Workbench): void {
  act(() => {
    expect(workbench.addDiskFile(1, 'mine.txt', Uint8Array.from([0x41]))).toMatchObject({ ok: true });
  });
}

function standardButton(): HTMLButtonElement {
  return within(screen.getByRole('group', { name: /^(ボードのモード|Board mode)$/ })).getByRole('button', {
    name: /^(標準|Standard)$/,
  }) as HTMLButtonElement;
}

function noteBackButton(): HTMLButtonElement {
  return within(screen.getByRole('region', { name: /^(ソース|Source)$/ })).getByRole('button', {
    name: /^(標準モードへ戻る|Back to Standard mode)$/,
  }) as HTMLButtonElement;
}

function switchConfirm(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: /標準モードへ切り替える前の確認|Confirm switching to Standard mode/ });
}

function cancelButton(): HTMLButtonElement {
  return within(switchConfirm()!).getByRole('button', { name: /^(やめる|Cancel)$/ }) as HTMLButtonElement;
}

/** 確かめの説明としてつながっている文（`aria-describedby`）。 */
function describedText(): string | undefined {
  const id = switchConfirm()?.getAttribute('aria-describedby');
  return id === null || id === undefined || id === '' ? undefined : (document.getElementById(id)?.textContent ?? undefined);
}

function sampleSelect(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: /^(サンプル|Sample)$/ }) as HTMLSelectElement;
}

function changeHash(hash: string): void {
  act(() => {
    window.history.replaceState(null, '', `/${hash}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

async function codeHash(): Promise<string> {
  const result = await encodeSharedSource('        ORG  0x0000\n        HALT\n');
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return `#code=${result.code}`;
}

/** 押す前に、利用者がそこへフォーカスを置いていたことにして、押す。 */
function press(element: HTMLElement): void {
  element.focus();
  fireEvent.click(element);
}

const OPENERS = [
  ['モードの切り替えの「標準」', standardButton],
  ['案内の「標準モードへ戻る」', noteBackButton],
] as const;

describe('利用者が押して出した帯（ディスクに保存していない変更があるまま、戻ろうとした）', () => {
  it.each(OPENERS)('%s: 帯が出たら、「やめる」へフォーカスを移す', (_, find) => {
    const { workbench, leaves } = renderApp();
    makeDirty(workbench);
    press(find());
    expect(switchConfirm()).not.toBeNull();
    expect(document.activeElement).toBe(cancelButton());
    expect(document.activeElement?.textContent).toBe('やめる');
    expect(leaves).toEqual([]);
  });

  // 押したボタンは、クリックの出来事から受け取る。Safari は、クリックしたボタンにフォーカスを置かないので、
  // 押したときにフォーカスがあるところ（`document.activeElement`）へ戻してはいけない。
  it.each(OPENERS)('%s: フォーカスが別のボタンにあるまま押しても、やめたら、押したボタンへ戻す', (_, find) => {
    const { workbench, leaves } = renderApp();
    makeDirty(workbench);
    const other = screen.getByRole('button', { name: /Run/ }) as HTMLButtonElement;
    other.focus();
    let focusedAtClick: Element | null = null;
    find().addEventListener('click', () => {
      focusedAtClick = document.activeElement;
    });
    fireEvent.click(find());
    expect(focusedAtClick).toBe(other);
    expect(document.activeElement).toBe(cancelButton());
    fireEvent.click(cancelButton());
    expect(switchConfirm()).toBeNull();
    expect(document.activeElement).toBe(find());
    expect(document.activeElement).not.toBe(other);
    expect(leaves).toEqual([]);
  });

  it.each(OPENERS)('%s: フォーカスが別のボタンにあるまま押しても、Esc でやめたら、押したボタンへ戻す', (_, find) => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    const other = screen.getByRole('button', { name: /Run/ }) as HTMLButtonElement;
    other.focus();
    fireEvent.click(find());
    fireEvent.keyDown(cancelButton(), { key: 'Escape' });
    expect(switchConfirm()).toBeNull();
    expect(document.activeElement).toBe(find());
  });

  it('文が、確かめの説明としてつながっている', () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    press(standardButton());
    expect(describedText()).toBe('ディスクに保存していない変更があります。標準モードへ戻ると、失われます。');
  });

  it.each(OPENERS)('%s: 「やめる」で閉じたら、押したボタンへフォーカスを戻す', (_, find) => {
    const { workbench, leaves } = renderApp();
    makeDirty(workbench);
    press(find());
    fireEvent.click(cancelButton());
    expect(switchConfirm()).toBeNull();
    expect(document.activeElement).toBe(find());
    expect(leaves).toEqual([]);
  });

  it.each(OPENERS)('%s: Esc でやめて、押したボタンへフォーカスを戻す', (_, find) => {
    const { workbench, leaves } = renderApp();
    makeDirty(workbench);
    press(find());
    const event = fireEvent.keyDown(cancelButton(), { key: 'Escape' });
    expect(event).toBe(false);
    expect(switchConfirm()).toBeNull();
    expect(document.activeElement).toBe(find());
    expect(leaves).toEqual([]);
  });

  it('「標準モードへ戻る」のボタンの上の Esc でも、やめる（戻らない）', () => {
    const { workbench, leaves } = renderApp();
    makeDirty(workbench);
    press(standardButton());
    fireEvent.keyDown(within(switchConfirm()!).getByRole('button', { name: '標準モードへ戻る' }), { key: 'Escape' });
    expect(switchConfirm()).toBeNull();
    expect(leaves).toEqual([]);
  });

  it('ほかのキーでは、閉じない', () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    press(standardButton());
    for (const key of ['Enter', ' ', 'Tab', 'a']) {
      fireEvent.keyDown(cancelButton(), { key });
    }
    expect(switchConfirm()).not.toBeNull();
  });

  it('帯の外の Esc では、閉じない', () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    press(standardButton());
    fireEvent.keyDown(standardButton(), { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(switchConfirm()).not.toBeNull();
  });

  it('帯が出ているあいだに、もう一度押すと、また「やめる」へ移す', () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    press(standardButton());
    const first = cancelButton();
    press(noteBackButton());
    expect(document.activeElement).toBe(cancelButton());
    expect(cancelButton()).toBe(first);
    // やめたら、後から押したほうへ戻す。
    fireEvent.click(cancelButton());
    expect(document.activeElement).toBe(noteBackButton());
  });

  it('「標準モードへ戻る」で進むと、戻る（フォーカスは、動かさない）', () => {
    const { workbench, leaves } = renderApp();
    makeDirty(workbench);
    press(standardButton());
    fireEvent.click(within(switchConfirm()!).getByRole('button', { name: '標準モードへ戻る' }));
    expect(leaves).toEqual([{ kind: 'plain' }]);
  });

  it('変更が無ければ、帯を出さずに戻る（フォーカスは、押したボタンのまま）', () => {
    const { leaves } = renderApp();
    press(standardButton());
    expect(leaves).toEqual([{ kind: 'plain' }]);
    expect(switchConfirm()).toBeNull();
    expect(document.activeElement).toBe(standardButton());
  });

  it('英語でも、同じ', () => {
    const { workbench } = renderApp('en');
    makeDirty(workbench);
    press(standardButton());
    expect(document.activeElement?.textContent).toBe('Cancel');
    expect(describedText()).toBe('The disks have unsaved changes. They will be lost if you go back to Standard mode.');
    fireEvent.keyDown(cancelButton(), { key: 'Escape' });
    expect(document.activeElement).toBe(standardButton());
  });
});

describe('届いた URL のソースの帯（#code=）', () => {
  it('フォーカスは移さない（打っている途中のところに、残す）。文は、説明としてつながっている', async () => {
    renderApp();
    const hash = await codeHash();
    const typing = screen.getByRole('button', { name: /Run/ });
    typing.focus();
    changeHash(hash);
    expect(switchConfirm()).not.toBeNull();
    expect(document.activeElement).toBe(typing);
    expect(describedText()).toBe('URL のソースが届きました。標準モードへ切り替えて開きますか。');
  });

  it('ディスクに変更があれば、説明の文にも、失われることが入る', async () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    changeHash(await codeHash());
    expect(describedText()).toBe(
      'URL のソースが届きました。標準モードへ切り替えて開きますか。ディスクの保存していない変更は失われます。',
    );
  });

  it('帯の中にフォーカスがあるときの Esc で、やめる', async () => {
    const { leaves } = renderApp();
    changeHash(await codeHash());
    cancelButton().focus();
    fireEvent.keyDown(cancelButton(), { key: 'Escape' });
    expect(switchConfirm()).toBeNull();
    expect(leaves).toEqual([]);
  });

  it('「やめる」で閉じても、ほかのボタンへフォーカスを移さない', async () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    // 先に、利用者が押して帯を出して、やめておく（戻す先を覚えている状態にする）。
    press(standardButton());
    fireEvent.click(cancelButton());
    const typing = screen.getByRole('button', { name: /Run/ });
    typing.focus();
    changeHash(await codeHash());
    fireEvent.click(cancelButton());
    expect(switchConfirm()).toBeNull();
    expect(document.activeElement).not.toBe(standardButton());
  });

  it('この帯が出ているあいだに「標準」を押すと、戻る前の確かめに替わり、「やめる」へ移す', async () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    changeHash(await codeHash());
    const before = cancelButton();
    press(standardButton());
    expect(describedText()).toBe('ディスクに保存していない変更があります。標準モードへ戻ると、失われます。');
    expect(document.activeElement).toBe(cancelButton());
    // 種類が替わっても、ボタンは同じ要素のまま。
    expect(cancelButton()).toBe(before);
  });

  it('戻る前の確かめが出ているあいだに届くと、帯は替わるが、フォーカスは「やめる」に残る', async () => {
    const { workbench } = renderApp();
    makeDirty(workbench);
    press(standardButton());
    const focused = cancelButton();
    changeHash(await codeHash());
    expect(describedText()).toContain('URL のソースが届きました。');
    expect(cancelButton()).toBe(focused);
    expect(document.activeElement).toBe(focused);
  });
});

describe('サンプルの確かめ（ヘッダーの中）', () => {
  it('フォーカスは移さない（選んだ欄に残す）。文は、説明としてつながっている', () => {
    renderApp();
    sampleSelect().focus();
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    expect(switchConfirm()).not.toBeNull();
    expect(document.activeElement).toBe(sampleSelect());
    expect(describedText()).toBe(`標準モードへ切り替えて、「${LED.title.ja}」を開きますか。`);
  });

  it('確かめの中にフォーカスがあるときの Esc で、やめる（選択も、元に戻る）', () => {
    const { leaves } = renderApp();
    fireEvent.change(sampleSelect(), { target: { value: LED.id } });
    fireEvent.keyDown(cancelButton(), { key: 'Escape' });
    expect(switchConfirm()).toBeNull();
    expect(sampleSelect().value).toBe('');
    expect(leaves).toEqual([]);
  });
});
