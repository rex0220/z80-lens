import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { TINY_BASIC } from '../../../src/roms/basic';
import { PRESET_PROGRAMS } from '../../../src/roms/presets';
import { App } from '../../../src/ui/App';
import type { Lang } from '../../../src/ui/i18n';
import { Workbench } from '../../../src/ui/model/workbench';
import { encodeSharedSource } from '../../../src/ui/url-share';
import type { ShareNotice } from '../../../src/ui/url-share';
import { FakeClock } from '../../helpers/fake-clock';

// 開いた後に URL の `#` の後ろが変わったとき（docs/architecture.md S1-4 (g)）。
// 同じタブのアドレス欄に共有の URL を貼ると、ブラウザはページを読み直さず、hashchange だけが届く。

const LED = PRESET_PROGRAMS[0]!;

const SHARED = `; Shared program
        ORG  0x0000
        LD   A,0x2A
        HALT
`;

const OTHER = `; Other program
        ORG  0x0000
        LD   A,0x55
        HALT
`;

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

async function codeOf(source: string): Promise<string> {
  const result = await encodeSharedSource(source);
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return result.code;
}

async function renderApp(source: string, lang: Lang = 'ja', startupNotice?: ShareNotice): Promise<Workbench> {
  const workbench = new Workbench({ clock: new FakeClock(), assembler: createAsm80Adapter() });
  expect((await workbench.loadSource(source)).status).toBe('loaded');
  render(<App workbench={workbench} initialLang={lang} startupNotice={startupNotice} />);
  return workbench;
}

/** アドレス欄で `#` の後ろだけを変えたときと同じ: URL を変えて、hashchange を送る。 */
function changeHash(hash: string): void {
  act(() => {
    window.history.replaceState(null, '', `/${hash}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

function confirmDialog(): HTMLElement | null {
  return screen.queryByRole('alertdialog', { name: /URL のソースを開く前の確認|Confirm opening the source in the URL/ });
}

describe('# の後ろが変わったとき', () => {
  it('手を加えていないサンプルなら、確かめずに開いてボードに載せる（速度は変えない）', async () => {
    const workbench = await renderApp(LED.source);
    workbench.setSpeed('4mhz');
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(workbench.getSnapshot().program?.source).toBe(SHARED));
    expect(workbench.getSnapshot().source).toBe(SHARED);
    expect(workbench.getSnapshot().speedId).toBe('4mhz');
    expect(confirmDialog()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('開いたら、起動のときの警告の帯は消す', async () => {
    const workbench = await renderApp(LED.source, 'ja', {
      warnings: ['unknownSample'],
      fallbackTitle: LED.title,
    });
    expect(screen.getByRole('alert')).toBeDefined();
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(workbench.getSnapshot().source).toBe(SHARED));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('手を加えたソースなら確かめる。「やめる」でエディタはそのまま', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(within(confirmDialog()!).getByText('URL のソースを開くと、エディタの内容は失われます。')).toBeDefined();
    expect(workbench.getSnapshot().source).toBe(OTHER);

    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: 'やめる' }));
    expect(confirmDialog()).toBeNull();
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  it('確かめを出すときも、前の警告の帯は消す（「やめる」でも戻らない）', async () => {
    await renderApp(OTHER, 'ja', { warnings: ['unknownSample'], fallbackTitle: LED.title });
    expect(screen.getByRole('alert')).toBeDefined();
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: 'やめる' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('確かめている間に読めない code が届いたら、確かめを消して、帯を出す', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    changeHash('#code=1.%25%25');
    await screen.findByRole('alert');
    expect(confirmDialog()).toBeNull();
    expect(within(screen.getByRole('alert')).getByText('エディタの内容は、そのままです。')).toBeDefined();
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  it('「開く」で読み込む', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: '開く' }));
    expect(confirmDialog()).toBeNull();
    await waitFor(() => expect(workbench.getSnapshot().program?.source).toBe(SHARED));
  });

  it('確かめている間に # の後ろが code の無いものに変わったら、確かめを消す', async () => {
    const workbench = await renderApp(OTHER);
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    changeHash('#top');
    await waitFor(() => expect(confirmDialog()).toBeNull());
    expect(workbench.getSnapshot().source).toBe(OTHER);
  });

  it('読めない code は、理由と「そのまま」を帯に出す（エディタは変えない）', async () => {
    const workbench = await renderApp(OTHER);
    changeHash('#code=2.AwA');
    const banner = await screen.findByRole('alert');
    expect(
      within(banner)
        .getAllByText(/./, { selector: 'p' })
        .map((element) => element.textContent),
    ).toEqual(['この URL のコードは、この版の Z80 Lens では読めない形で書かれています。', 'エディタの内容は、そのままです。']);
    expect(workbench.getSnapshot().source).toBe(OTHER);
    expect(confirmDialog()).toBeNull();
  });

  it('英語の画面では、確かめも帯も英語', async () => {
    await renderApp(OTHER, 'en');
    changeHash(`#code=${await codeOf(SHARED)}`);
    await waitFor(() => expect(confirmDialog()).not.toBeNull());
    expect(within(confirmDialog()!).getByText('Opening the source in the URL will discard the editor contents.')).toBeDefined();
    expect(within(confirmDialog()!).getByRole('button', { name: 'Open' })).toBeDefined();
    fireEvent.click(within(confirmDialog()!).getByRole('button', { name: 'Cancel' }));
    changeHash('#code=1.%%%');
    expect(await screen.findByText('The editor was left unchanged.')).toBeDefined();
  });

  it('code の無い # や、今と同じソースでは、何もしない', async () => {
    const workbench = await renderApp(OTHER);
    const before = workbench.getSnapshot();
    changeHash('#top');
    changeHash(`#code=${await codeOf(OTHER)}`);
    // ほどくのを待つ（同じソースなので、何も変わらない）。
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(workbench.getSnapshot()).toBe(before);
    expect(confirmDialog()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('続けて変わったときは、最後の変化の分だけを使う（先の分のほどきが後から終わっても使わない）', async () => {
    const workbench = await renderApp(LED.source);
    // 先の分は大きなソース（ほどくのに時間がかかる）、後の分は版の違う code（すぐに読めないと分かる）。
    const slow = await codeOf(TINY_BASIC.source.replace('; Palo Alto Tiny BASIC 2.0', '; edited'));
    changeHash(`#code=${slow}`);
    changeHash('#code=2.AwA');
    expect(await screen.findByText('エディタの内容は、そのままです。')).toBeDefined();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(workbench.getSnapshot().source).toBe(LED.source);
    expect(screen.getByRole('alert')).toBeDefined();
  });

  it('画面を外した後は、受け取らない', async () => {
    const workbench = await renderApp(LED.source);
    cleanup();
    changeHash(`#code=${await codeOf(SHARED)}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(workbench.getSnapshot().source).toBe(LED.source);
  });
});
