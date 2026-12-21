import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { encodeSharedSource } from '../../../src/share';
import { CpmApp } from '../../../src/ui/CpmApp';
import type { LeaveCpmRequest } from '../../../src/ui/CpmApp';
import { LrexosApp } from '../../../src/ui/LrexosApp';
import { MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { Workbench } from '../../../src/ui/model/workbench';
import { LREXOS_LICENSE_FILE, LREXOS_LICENSE_NAME } from '../../../src/ui/panels/FilesPanel';
import { END_OF_FILE_LABEL } from '../../../src/ui/panels/TerminalPanel';
import { FakeClock } from '../../helpers/fake-clock';
import { utf8 } from '../../helpers/host-fs';
import { FAILING_UNDO, lrexosBench, plantChange } from '../../helpers/lrexos-workbench';
import type { LrexosBench } from '../../helpers/lrexos-workbench';

// lrexos モードの画面（docs/architecture.md S4b-5 (b)・S4b-6 の最小の部品）。要件: Stage 4b の UI-01（画面）・
// UI-07（いつも出す注意・離れる前の確かめ）・UI-08（過去位置の注意）・UI-09/UI-10（デバイスと観察のパネル）・
// BOOT-05（Reset）・HIS-05、S4b-4 (h)（Ctrl+D）。

const t = MESSAGES.ja;
const LED = PRESET_PROGRAMS.find(({ id }) => id === 'led-counter')!;

let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

interface Rendered {
  readonly bench: LrexosBench;
  readonly workbench: Workbench;
  readonly leaves: [LeaveCpmRequest, number | undefined][];
}

function renderLrexos(options: { lang?: Lang; siteBase?: string; bench?: LrexosBench } = {}): Rendered {
  const bench = options.bench ?? lrexosBench();
  const leaves: [LeaveCpmRequest, number | undefined][] = [];
  render(
    <LrexosApp
      workbench={bench.workbench}
      initialLang={options.lang ?? 'ja'}
      onLeave={(request, ticket) => leaves.push([request, ticket])}
      siteBase={options.siteBase}
    />,
  );
  return { bench, workbench: bench.workbench, leaves };
}

function panel(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

function filesPanel(): HTMLElement {
  return panel(t.files.title);
}

function controlButton(name: string): HTMLButtonElement {
  const run = document.querySelector<HTMLElement>('[data-control="run"]')!;
  return within(run).getByRole('button', { name }) as HTMLButtonElement;
}

function terminalInput(): HTMLTextAreaElement {
  return within(panel(t.terminal.title)).getByRole<HTMLTextAreaElement>('textbox', { name: t.terminal.input });
}

function breakButton(): HTMLButtonElement {
  return within(panel(t.terminal.title)).getByRole<HTMLButtonElement>('button', { name: t.terminal.breakButton });
}

function dipSwitches(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('[data-dip]'));
}

function recordingBox(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>('checkbox', { name: t.controls.recordHistory });
}

function endOfFileButton(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>('[data-terminal="end-of-file"]');
}

function resetBand(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-lrexos-band="reset-required"]');
}

function leaveDialog(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: t.mode.confirmLabel });
}

function confirmText(dialog: HTMLElement): string {
  const id = dialog.getAttribute('aria-describedby');
  return (id === null ? null : document.getElementById(id)?.textContent) ?? '';
}

function editorBack(): HTMLButtonElement {
  return within(document.querySelector<HTMLElement>('[data-slot="source"]')!).getByRole('button', {
    name: t.mode.backToStandard,
  }) as HTMLButtonElement;
}

/** Export していない変更を作る（アップロード）。 */
function changeFiles(workbench: Workbench, name = '/a.txt'): void {
  act(() => {
    expect(workbench.uploadFile(name, utf8('a'))).toMatchObject({ status: 'done' });
  });
}

/** 記録の再生に失敗させて、門を「Reset が要る」にする。 */
function breakGate(workbench: Workbench): void {
  act(() => {
    workbench.step();
    workbench.step();
    plantChange(workbench, FAILING_UNDO);
    workbench.stepBack();
  });
  expect(workbench.getSnapshot().gate).toBe('reset-required');
}

describe('画面の作り', () => {
  it('モードの切り替えは LrexOS が押されている。エディタ・Assemble・Intel HEX・画面とキー・ディスクは無く、ファイルがある', () => {
    renderLrexos();
    const group = screen.getByRole('group', { name: t.mode.switcher });
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual([
      t.mode.standard,
      'CP/M',
      'LrexOS',
    ]);
    expect(
      within(group)
        .getAllByRole('button')
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map((button) => button.textContent),
    ).toEqual(['LrexOS']);
    expect(screen.queryByRole('button', { name: 'Assemble' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Intel HEX/ })).toBeNull();
    const titles = screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'));
    expect(titles).toContain(t.files.title);
    expect(titles).not.toContain(t.screen.title);
    expect(titles).not.toContain(t.disk.title);
    // 編集の案内は、LrexOS モードの文。
    expect(document.querySelector('[data-slot="source"]')?.textContent).toContain(t.mode.noEditorLrexos);
  });

  it('Reset のボタンの説明は、OS が起動の入口で待つことと、Run で起動することを言う（S4b-5 (b)。S4b-37）', () => {
    renderLrexos();
    expect(controlButton('Reset').title).toBe(
      'OS を起動の入口に戻します。Run で起動します。ファイルは残り、履歴は消えます。',
    );
  });

  it('CP/M モードの Reset には、その説明を付けない', () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: buildCpmKit(CPM_PARTS) });
    render(<CpmApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />);
    expect(controlButton('Reset').hasAttribute('title')).toBe(false);
    expect(endOfFileButton()).toBeNull();
  });

  it('英語の画面', () => {
    renderLrexos({ lang: 'en' });
    const en = MESSAGES.en;
    expect(controlButton('Reset').title).toBe(
      'Puts the OS back at its start. Press Run to boot it. Files are kept; the history is cleared.',
    );
    expect(screen.getByRole('region', { name: en.files.title })).toBeDefined();
    expect(document.querySelector('[data-slot="source"]')?.textContent).toContain(en.mode.noEditorLrexos);
  });

  it('ページに落としたファイルは開かず、「ファイルのパネルから入れてください」と知らせる', () => {
    renderLrexos();
    const file = new File(['x'], 'a.txt');
    act(() => {
      fireEvent.drop(window, { dataTransfer: { files: [file], types: ['Files'] } });
    });
    const notice = screen.getByRole('alert', { name: t.mode.dropLabel });
    expect(notice.textContent).toContain(t.mode.dropNotAcceptedLrexos);
  });

  it('履歴の検索の「ソースの行」は、LrexOS モードの文で止める', () => {
    const { workbench } = renderLrexos();
    act(() => {
      workbench.step();
      workbench.step();
    });
    const rest = document.querySelector<HTMLElement>('[data-control="rest"]')!;
    fireEvent.click(within(rest).getByRole('button', { name: t.historySearch.toggle }));
    const form = screen.getByRole('form', { name: t.historySearch.formLabel });
    fireEvent.change(within(form).getByRole('combobox', { name: t.historySearch.kind }), { target: { value: 'line' } });
    expect(within(form).getByText(t.historySearch.lineNoSourceLrexos)).toBeDefined();
    expect(within(form).queryByText(t.historySearch.draftErrors.lineNoSource)).toBeNull();
  });
});

describe('ターミナルの Ctrl+D（S4b-4 (h)）', () => {
  it('Break の隣に「Ctrl+D」のボタン。押すと、ファイルの終わりを送る', () => {
    const { workbench } = renderLrexos();
    const send = vi.spyOn(workbench, 'sendEndOfFile');
    const button = endOfFileButton()!;
    expect(button.textContent).toBe(END_OF_FILE_LABEL);
    expect(END_OF_FILE_LABEL).toBe('Ctrl+D');
    expect(button.title).toBe(t.terminal.endOfFileTitle);
    expect(button.previousElementSibling?.textContent).toBe(t.terminal.breakButton);
    fireEvent.click(button);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('入力欄で Ctrl+D を押すと、ファイルの終わりを送り、ブラウザの既定の動きを止める。ほかの修飾キーとの組では送らない', () => {
    const { workbench } = renderLrexos();
    const send = vi.spyOn(workbench, 'sendEndOfFile');
    expect(fireEvent.keyDown(terminalInput(), { key: 'd', ctrlKey: true })).toBe(false);
    expect(fireEvent.keyDown(terminalInput(), { key: 'D', ctrlKey: true, shiftKey: true })).toBe(false);
    expect(send).toHaveBeenCalledTimes(2);
    expect(fireEvent.keyDown(terminalInput(), { key: 'd', ctrlKey: true, altKey: true })).toBe(true);
    expect(fireEvent.keyDown(terminalInput(), { key: 'd', ctrlKey: true, metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(terminalInput(), { key: 'd' })).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('CP/M モードの入力欄の Ctrl+D は、何もしない（今のまま）', () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: buildCpmKit(CPM_PARTS) });
    render(<CpmApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />);
    const send = vi.spyOn(workbench, 'sendEndOfFile');
    expect(fireEvent.keyDown(terminalInput(), { key: 'd', ctrlKey: true })).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('門が「Reset が要る」の間（S4b-5 (b) の帯）', () => {
  it('ヘッダーの下に、閉じられない帯。Step・Run・記録の切り替え・入力・Break・DIP スイッチ・Ctrl+D を止める。Reset で消える', () => {
    const { workbench } = renderLrexos();
    expect(resetBand()).toBeNull();
    breakGate(workbench);
    const band = resetBand()!;
    expect(band.getAttribute('role')).toBe('alert');
    expect(band.getAttribute('aria-label')).toBe(t.lrexos.bandLabel);
    expect(band.textContent).toBe(t.lrexos.resetRequired);
    expect(within(band).queryByRole('button')).toBeNull();
    expect(band.compareDocumentPosition(document.querySelector('header')!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect([controlButton('Step').disabled, controlButton('▶ Run').disabled]).toEqual([true, true]);
    expect(controlButton('Reset').disabled).toBe(false);
    // 記録の切り替えも止める（Workbench は、その間の切り替えを断る。S4b-4 (c)。4B9-M01）。
    expect(recordingBox().disabled).toBe(true);
    expect(terminalInput().disabled).toBe(true);
    expect(document.querySelector('[data-terminal="reset-required-notice"]')?.textContent).toBe(t.terminal.resetRequiredNotice);
    expect(breakButton().disabled).toBe(true);
    expect(endOfFileButton()!.disabled).toBe(true);
    expect(document.querySelector('[data-dip-notice="reset-required"]')?.textContent).toBe(t.dip.resetRequiredNotice);
    // スイッチが 8 つ描かれていて、どれも止まっている（描かれないときに、空の確かめで通らない。4B9-m02）。
    expect(dipSwitches().map((dip) => dip.disabled)).toEqual(Array<boolean>(8).fill(true));

    act(() => workbench.reset());
    expect(resetBand()).toBeNull();
    expect([controlButton('Step').disabled, controlButton('▶ Run').disabled]).toEqual([false, false]);
    expect(recordingBox().disabled).toBe(false);
    expect(terminalInput().disabled).toBe(false);
    expect(breakButton().disabled).toBe(false);
    expect(endOfFileButton()!.disabled).toBe(false);
    expect(dipSwitches().map((dip) => dip.disabled)).toEqual(Array<boolean>(8).fill(false));
    expect(document.querySelector('[data-terminal="reset-required-notice"]')).toBeNull();
    expect(document.querySelector('[data-dip-notice]')).toBeNull();
    expect(errors).toHaveBeenCalled();
  });

  it('過去の位置では、帯は出さず、入力は過去の位置の注意で止める（記録の切り替えは止めない）', () => {
    const { workbench } = renderLrexos();
    act(() => {
      workbench.step();
      workbench.step();
      workbench.stepBack();
    });
    expect(workbench.getSnapshot().gate).toBe('past');
    expect(resetBand()).toBeNull();
    expect(terminalInput().disabled).toBe(true);
    expect(document.querySelector('[data-terminal="past-notice"]')).not.toBeNull();
    expect(recordingBox().disabled).toBe(false);
    expect(breakButton().disabled).toBe(true);
    expect(dipSwitches().map((dip) => dip.disabled)).toEqual(Array<boolean>(8).fill(true));
    expect(document.querySelector('[data-dip-notice="past"]')).not.toBeNull();
  });
});

describe('ファイルのパネル（ステップ 4 の最小の部品）', () => {
  it('いつも出す注意と、LrexOS の版と、著作権の表示へのリンク（別のタブ）', () => {
    renderLrexos();
    const files = filesPanel();
    expect(files.querySelector('[data-files="note"]')?.textContent).toBe(t.files.note);
    expect(files.querySelector('[data-files="changes"]')).toBeNull();
    expect(files.querySelector('[data-files="past-notice"]')).toBeNull();
    const about = files.querySelector<HTMLElement>('[data-files="about"]')!;
    expect(about.textContent).toContain(t.files.version('0.0.0'));
    const link = within(about).getByRole<HTMLAnchorElement>('link', { name: LREXOS_LICENSE_NAME });
    expect(LREXOS_LICENSE_NAME).toBe('MIT License');
    expect(link.getAttribute('href')).toBe(`/${LREXOS_LICENSE_FILE}`);
    expect(LREXOS_LICENSE_FILE).toBe('lrexos-LICENSE.txt');
    expect([link.target, link.rel]).toEqual(['_blank', 'noopener noreferrer']);
  });

  it('リンクは、サイトの置き場所の下', () => {
    renderLrexos({ siteBase: '/z80-lens/' });
    const link = within(filesPanel()).getByRole<HTMLAnchorElement>('link', { name: LREXOS_LICENSE_NAME });
    expect(link.getAttribute('href')).toBe('/z80-lens/lrexos-LICENSE.txt');
  });

  it('変更の印: 変更あり・分からない。Export すると消える', () => {
    const { bench, workbench } = renderLrexos();
    changeFiles(workbench);
    expect(filesPanel().querySelector('[data-files="changes"]')?.getAttribute('data-changes')).toBe('changed');
    expect(filesPanel().querySelector('[data-files="changes"]')?.textContent).toBe(t.files.changed);
    act(() => {
      expect(workbench.exportFs(() => undefined)).toMatchObject({ status: 'done' });
    });
    expect(filesPanel().querySelector('[data-files="changes"]')).toBeNull();
    bench.hooks.host.revision = () => {
      throw new Error('revision failed');
    };
    act(() => workbench.step());
    expect(filesPanel().querySelector('[data-files="changes"]')?.getAttribute('data-changes')).toBe('unknown');
    expect(filesPanel().querySelector('[data-files="changes"]')?.textContent).toBe(t.files.unknown);
  });

  it('過去の位置では「ファイルは巻き戻りません」', () => {
    const { workbench } = renderLrexos();
    act(() => {
      workbench.step();
      workbench.stepBack();
    });
    expect(filesPanel().querySelector('[data-files="past-notice"]')?.textContent).toBe(t.files.pastNotice);
  });
});

describe('メモリのパネルの領域の名前（S4b-7・ステップ 5）', () => {
  function memoryPanel(): HTMLElement {
    return panel(t.memoryPanel.title);
  }

  /** 行 `address` の「領域」の列のセル。 */
  function regionCell(address: string): HTMLElement {
    const cell = memoryPanel().querySelector<HTMLElement>(`tr[data-row-address="${address}"] > td`);
    if (cell === null) {
      throw new Error(`No memory row: ${address}`);
    }
    return cell;
  }

  function jumpTo(address: string): void {
    fireEvent.change(within(memoryPanel()).getByRole('textbox', { name: t.memoryPanel.address }), {
      target: { value: address },
    });
    fireEvent.click(within(memoryPanel()).getByRole('button', { name: t.memoryPanel.go }));
  }

  function jumpLabels(): string[] {
    return within(memoryPanel())
      .getAllByRole('button', { name: /^(?!PC$|SP$).+ [0-9A-F]{4}$/ })
      .map((button) => button.textContent ?? '');
  }

  it('「領域」の列は、行の先頭の番地の領域の名前（title は種類の RAM）。4 つの境の両側', () => {
    renderLrexos();
    const regions = t.memoryPanel.regions;
    expect([regionCell('00F0').textContent, regionCell('0100').textContent]).toEqual([
      regions['zero-page'],
      regions.application,
    ]);
    expect(regionCell('0100').title).toBe('RAM');
    const pairs: [string, string, string, string][] = [
      ['9FF0', 'A000', regions.application, regions['os-code']],
      ['EFF0', 'F000', regions['os-code'], regions['os-data']],
      ['FBF0', 'FC00', regions['os-data'], regions['os-stack']],
    ];
    for (const [before, after, beforeName, afterName] of pairs) {
      jumpTo(before);
      expect([regionCell(before).textContent, regionCell(after).textContent]).toEqual([beforeName, afterName]);
      expect(regionCell(after).title).toBe('RAM');
    }
  });

  it('跳ぶボタンは、5 つの領域（名前と先頭の番地）。メモリの割り当てのボタン（RAM 0000）は出さない。押すと、その行へ', () => {
    renderLrexos();
    const regions = t.memoryPanel.regions;
    expect(jumpLabels()).toEqual([
      `${regions['zero-page']} 0000`,
      `${regions.application} 0100`,
      `${regions['os-code']} A000`,
      `${regions['os-data']} F000`,
      `${regions['os-stack']} FC00`,
    ]);
    expect(within(memoryPanel()).queryByRole('button', { name: 'RAM 0000' })).toBeNull();
    const stack = within(memoryPanel()).getByRole<HTMLButtonElement>('button', { name: `${regions['os-stack']} FC00` });
    expect(stack.title).toBe(t.memoryPanel.jumpTo('FC00'));
    fireEvent.click(stack);
    expect(regionCell('FC00').textContent).toBe(regions['os-stack']);
  });

  it('英語の画面', () => {
    renderLrexos({ lang: 'en' });
    const en = MESSAGES.en;
    const memory = screen.getByRole('region', { name: en.memoryPanel.title });
    expect(memory.querySelector('tr[data-row-address="0000"] > td')?.textContent).toBe('Zero page (entry table)');
    expect(within(memory).getByRole('button', { name: 'OS stack FC00' })).toBeDefined();
  });

  it('CP/M モードは今のまま（列は種類の RAM、跳ぶボタンはメモリの割り当て）', () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: buildCpmKit(CPM_PARTS) });
    render(<CpmApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />);
    expect(memoryPanel().querySelector('tr[data-row-address="0100"] > td')?.textContent).toBe('RAM');
    expect(memoryPanel().querySelector('tr[data-row-address="0100"] > td')?.hasAttribute('title')).toBe(false);
    expect(jumpLabels()).toEqual(['RAM 0000']);
  });
});

/** ページを離れようとする（beforeunload）。止めたか、returnValue に入れた値。 */
function tryUnload(): { prevented: boolean; values: unknown[] } {
  const event = new Event('beforeunload', { cancelable: true });
  const values: unknown[] = [];
  Object.defineProperty(event, 'returnValue', {
    get: () => values.at(-1),
    set: (value: unknown) => {
      values.push(value);
    },
    configurable: true,
  });
  window.dispatchEvent(event);
  return { prevented: event.defaultPrevented, values };
}

describe('ページを離れる前の確かめ（beforeunload。S4b-5 (b)・UI-07）', () => {
  it('変更が無ければ、止めない', () => {
    renderLrexos();
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
  });

  it('描いた後に変わっても、離れる時の値で決める: 変更ありで止める。Export すると、止めない', () => {
    const { workbench } = renderLrexos();
    changeFiles(workbench);
    expect(tryUnload()).toEqual({ prevented: true, values: [''] });
    act(() => {
      expect(workbench.exportFs(() => undefined)).toMatchObject({ status: 'done' });
    });
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
  });

  it('分からない（revision が読めない）ときも、止める', () => {
    const { bench, workbench } = renderLrexos();
    bench.hooks.host.revision = () => {
      throw new Error('revision failed');
    };
    act(() => workbench.step());
    expect(workbench.getSnapshot().files?.changes).toBe('unknown');
    expect(tryUnload()).toEqual({ prevented: true, values: [''] });
  });

  it('画面を外すと、聞くのをやめる', () => {
    const { workbench } = renderLrexos();
    changeFiles(workbench);
    cleanup();
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
  });

  it('Workbench を替えると、新しい Workbench の値で決める', () => {
    const first = lrexosBench();
    const second = lrexosBench();
    const view = render(<LrexosApp workbench={first.workbench} initialLang="ja" onLeave={() => undefined} />);
    changeFiles(first.workbench);
    view.rerender(<LrexosApp workbench={second.workbench} initialLang="ja" onLeave={() => undefined} />);
    expect(tryUnload()).toEqual({ prevented: false, values: [] });
    changeFiles(second.workbench);
    expect(tryUnload()).toEqual({ prevented: true, values: [''] });
  });
});

describe('続けて押したクリック（S4b-6 (c)。4B13-M01）', () => {
  it('標準モードへ戻る確かめ直しに、続けて押したクリック（ダブルクリックの 2 回目）が当たっても、戻らない', () => {
    const { workbench, leaves } = renderLrexos();
    changeFiles(workbench);
    fireEvent.click(editorBack());
    changeFiles(workbench, '/b.txt');
    const back = () => within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard });
    fireEvent.click(back(), { detail: 1 });
    expect(confirmText(leaveDialog()!)).toBe(t.mode.leaveChangedSince);
    fireEvent.click(back(), { detail: 2 });
    expect(leaves).toEqual([]);
    fireEvent.click(back(), { detail: 1 });
    expect(leaves.map(([request]) => request)).toEqual([{ kind: 'plain' }]);
  });

  it('サンプルの確かめ直しでも、続けて押したクリックでは開かない', () => {
    const { workbench, leaves } = renderLrexos();
    fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
    changeFiles(workbench);
    const open = () =>
      within(screen.getByRole('alertdialog', { name: t.mode.confirmLabel })).getByRole('button', {
        name: t.mode.switchAndOpen,
      });
    fireEvent.click(open(), { detail: 1 });
    expect(confirmText(screen.getByRole('alertdialog', { name: t.mode.confirmLabel }))).toBe(
      t.mode.withFilesChangedSince(t.mode.switchForSample(LED.title.ja)),
    );
    fireEvent.click(open(), { detail: 2 });
    expect(leaves).toEqual([]);
    fireEvent.click(open(), { detail: 1 });
    expect(leaves.map(([request]) => request)).toEqual([{ kind: 'sample', id: LED.id }]);
  });

  it('CP/M モードの画面の確かめは、今のまま（続けて押したクリックも受ける）', () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: buildCpmKit(CPM_PARTS) });
    const leaves: LeaveCpmRequest[] = [];
    render(<CpmApp workbench={workbench} initialLang="ja" onLeave={(request) => leaves.push(request)} />);
    fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: t.mode.confirmLabel })).getByRole('button', {
        name: t.mode.switchAndOpen,
      }),
      { detail: 2 },
    );
    expect(leaves).toEqual([{ kind: 'sample', id: LED.id }]);
  });
});

describe('標準モードへ戻る前の確かめ（S4b-5 (a)・(b)）', () => {
  it('CP/M の画面だけを描いたとき（ModeShell が無い）は、ほかの OS のモードを押しても何もしない（標準モードへ戻る確かめも閉じない）', () => {
    const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter(), cpm: buildCpmKit(CPM_PARTS) });
    render(<CpmApp workbench={workbench} initialLang="ja" onLeave={() => undefined} />);
    act(() => {
      expect(workbench.addDiskFile(0, 'NOTE.TXT', Uint8Array.of(0x41))).toMatchObject({ ok: true });
    });
    const group = screen.getByRole('group', { name: t.mode.switcher });
    fireEvent.click(within(group).getByRole('button', { name: t.mode.standard }));
    expect(leaveDialog()).not.toBeNull();
    const failures: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      failures.push(event.error);
    };
    window.addEventListener('error', onError);
    fireEvent.click(within(group).getByRole('button', { name: 'LrexOS' }));
    window.removeEventListener('error', onError);
    expect(failures).toEqual([]);
    expect(leaveDialog()).not.toBeNull();
  });

  it('変更が無ければ、確かめずに戻る', () => {
    const { leaves } = renderLrexos();
    fireEvent.click(editorBack());
    expect(leaves.map(([request]) => request)).toEqual([{ kind: 'plain' }]);
    expect(leaveDialog()).toBeNull();
  });

  it('Export していない変更があれば、帯で確かめる（「やめる」へフォーカス）。やめると、押したボタンへ戻る', () => {
    const { workbench, leaves } = renderLrexos();
    changeFiles(workbench);
    const back = editorBack();
    fireEvent.click(back);
    const dialog = leaveDialog()!;
    expect(confirmText(dialog)).toBe(t.mode.leaveUnexported);
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: t.mode.cancel }));
    fireEvent.click(within(dialog).getByRole('button', { name: t.mode.cancel }));
    expect(leaveDialog()).toBeNull();
    expect(document.activeElement).toBe(back);
    expect(leaves).toEqual([]);
  });

  it('押した時に変わっていなければ戻る。変わっていれば、確かめ直す（「やめる」へフォーカスを移し直す）', () => {
    const { workbench, leaves } = renderLrexos();
    changeFiles(workbench);
    fireEvent.click(editorBack());
    changeFiles(workbench, '/b.txt');
    const open = within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard });
    // 押したボタンにフォーカスがある（キーボードで押した）ときも、「やめる」へ移し直す。
    act(() => open.focus());
    fireEvent.click(open);
    expect(leaves).toEqual([]);
    expect(confirmText(leaveDialog()!)).toBe(t.mode.leaveChangedSince);
    expect(document.activeElement).toBe(within(leaveDialog()!).getByRole('button', { name: t.mode.cancel }));
    fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard }));
    expect(leaves.map(([request]) => request)).toEqual([{ kind: 'plain' }]);
  });

  it('押した時に revision が読めなければ、「分からない」の文で確かめ直す。その文で押すと戻る', () => {
    const { bench, workbench, leaves } = renderLrexos();
    changeFiles(workbench);
    fireEvent.click(editorBack());
    bench.hooks.host.revision = () => {
      throw new Error('revision failed');
    };
    act(() => workbench.step());
    fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard }));
    expect(leaves).toEqual([]);
    expect(confirmText(leaveDialog()!)).toBe(t.mode.leaveUnknown);
    fireEvent.click(within(leaveDialog()!).getByRole('button', { name: t.mode.backToStandard }));
    expect(leaves.map(([request]) => request)).toEqual([{ kind: 'plain' }]);
  });

  it('始めから「分からない」なら、その文で確かめる', () => {
    const { bench, workbench } = renderLrexos();
    bench.hooks.host.revision = () => {
      throw new Error('revision failed');
    };
    act(() => workbench.step());
    fireEvent.click(editorBack());
    expect(confirmText(leaveDialog()!)).toBe(t.mode.leaveUnknown);
  });

  it('確かめの間に Export して変更が無くなると、確かめを閉じる（戻らない）', () => {
    const { workbench, leaves } = renderLrexos();
    changeFiles(workbench);
    fireEvent.click(editorBack());
    act(() => {
      workbench.exportFs(() => undefined);
    });
    expect(leaveDialog()).toBeNull();
    expect(leaves).toEqual([]);
  });

  it('実行中は、「Pause してから切り替えてください」を添える', () => {
    const { workbench } = renderLrexos();
    changeFiles(workbench);
    act(() => workbench.run());
    fireEvent.click(editorBack());
    expect(confirmText(leaveDialog()!)).toBe(t.mode.withPauseFirst(t.mode.leaveUnexported));
    act(() => workbench.pause());
    expect(confirmText(leaveDialog()!)).toBe(t.mode.leaveUnexported);
  });

  it('サンプル: 変更が無ければ文は「…開きますか」だけ。変更があれば失われることを添える。押すとサンプルを開く', () => {
    const { workbench, leaves } = renderLrexos();
    const box = screen.getByRole('combobox', { name: t.sampleSelect.label });
    fireEvent.change(box, { target: { value: LED.id } });
    expect(confirmText(screen.getByRole('alertdialog', { name: t.mode.confirmLabel }))).toBe(
      t.mode.switchForSample(LED.title.ja),
    );
    fireEvent.change(box, { target: { value: '' } });
    changeFiles(workbench);
    fireEvent.change(box, { target: { value: LED.id } });
    const dialog = screen.getByRole('alertdialog', { name: t.mode.confirmLabel });
    expect(confirmText(dialog)).toBe(t.mode.withFilesLoss(t.mode.switchForSample(LED.title.ja)));
    fireEvent.click(within(dialog).getByRole('button', { name: t.mode.switchAndOpen }));
    expect(leaves.map(([request]) => request)).toEqual([{ kind: 'sample', id: LED.id }]);
  });

  it('実行中でも、失うものが無い確かめには「Pause してから」を添えない', () => {
    const { workbench } = renderLrexos();
    act(() => workbench.run());
    fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
    expect(confirmText(screen.getByRole('alertdialog', { name: t.mode.confirmLabel }))).toBe(
      t.mode.switchForSample(LED.title.ja),
    );
    act(() => workbench.pause());
  });

  it('サンプル: 確かめた後に変わると、確かめ直す（変更が無いと見て出した確かめでも）', () => {
    const { workbench, leaves } = renderLrexos();
    fireEvent.change(screen.getByRole('combobox', { name: t.sampleSelect.label }), { target: { value: LED.id } });
    changeFiles(workbench);
    const dialog = screen.getByRole('alertdialog', { name: t.mode.confirmLabel });
    fireEvent.click(within(dialog).getByRole('button', { name: t.mode.switchAndOpen }));
    expect(leaves).toEqual([]);
    expect(confirmText(screen.getByRole('alertdialog', { name: t.mode.confirmLabel }))).toBe(
      t.mode.withFilesChangedSince(t.mode.switchForSample(LED.title.ja)),
    );
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: t.mode.confirmLabel })).getByRole('button', {
        name: t.mode.switchAndOpen,
      }),
    );
    expect(leaves.map(([request]) => request)).toEqual([{ kind: 'sample', id: LED.id }]);
  });

  it('URL のソースが届くと、確かめる。押すと、URL のソースを開く', async () => {
    const { workbench, leaves } = renderLrexos();
    changeFiles(workbench);
    const encoded = await encodeSharedSource('NOP\n');
    if (!encoded.ok) {
      throw new Error(encoded.reason);
    }
    act(() => {
      window.history.replaceState(null, '', `/#code=${encoded.code}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    const dialog = leaveDialog()!;
    expect(confirmText(dialog)).toBe(t.mode.withFilesLoss(t.mode.switchForCode));
    // 届いた URL の帯は、フォーカスを取らない（ターミナルに打っている途中に、取らない）。
    expect(dialog.contains(document.activeElement)).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: t.mode.switchAndOpen }));
    expect(leaves.map(([request]) => request)).toEqual([{ kind: 'code' }]);
  });
});
