import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import { CPM_PARTS } from '../../../src/roms/cpm';
import { ledCounter } from '../../../src/roms/samples/led-counter';
import { ModeShell } from '../../../src/ui/ModeShell';
import { LANGS, MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { HELP_TEXTS } from '../../../src/ui/i18n/help';
import { buildCpmKit } from '../../../src/ui/model/cpm-kit';
import { HELP_SCREEN_ROWS, parseHelpText } from '../../../src/ui/model/help';
import type { BoardMode } from '../../../src/ui/model/layout';
import { Workbench } from '../../../src/ui/model/workbench';
import { stringsOf } from '../../helpers/dictionary-shape';
import { FakeClock } from '../../helpers/fake-clock';
import { FakeMedia, MEDIUM_QUERY } from '../../helpers/fake-media';
import { lrexosBench } from '../../helpers/lrexos-workbench';

// 使い方の案内の [名前] が、実際に描いた画面に、ボタン・パネル・タブ・欄の名前として出ていること
// （docs/architecture.md HL-5 (a)）。辞書にあっても、そのモードに無い名前を見つける。
//
// 画面は、題の部分のモードの切り替えも含めて、ModeShell で描く。「デバイス」のタブがある、1 画面の並び
// （2 列の形）にする。データの流れの図は、命令を 1 つ動かした後に出るので、1 命令動かしておく。検索の欄と
// ウォッチポイントの一覧は、初めは閉じているので、開いておく。

const KIT = buildCpmKit(CPM_PARTS);
const MODES: readonly BoardMode[] = ['standard', 'cpm', 'lrexos'];
const CASES = MODES.flatMap((mode) => LANGS.map((lang) => [mode, lang] as const));
const media = new FakeMedia();

beforeEach(() => {
  localStorage.clear();
  media.install([MEDIUM_QUERY]);
});

afterEach(() => {
  cleanup();
  media.restore();
  localStorage.clear();
});

async function renderMode(mode: BoardMode, lang: Lang): Promise<void> {
  const options = { clock: new FakeClock(), assembler: createAsm80Adapter() };
  const standard = new Workbench(options);
  expect((await standard.loadPreset(ledCounter.source)).status).toBe('loaded');
  const cpm = mode === 'cpm' ? new Workbench({ ...options, cpm: KIT }) : undefined;
  const lrexos = mode === 'lrexos' ? lrexosBench().workbench : undefined;
  render(
    <ModeShell
      standard={standard}
      initialLang={lang}
      loadCpm={() => Promise.reject(new Error('not used'))}
      initialCpm={cpm}
      initialLrexos={{ workbench: lrexos }}
    />,
  );
  act(() => (cpm ?? lrexos ?? standard).step());
  const t = MESSAGES[lang];
  fireEvent.click(screen.getByRole('button', { name: t.historySearch.toggle }));
  fireEvent.click(screen.getByRole('button', { name: t.watchpointList.toggle('0', '16') }));
}

/** 名前になる要素。読み上げの名前（`aria-label`）か、出ている文字を読む。 */
const NAMED = 'button, [role="tab"], h2, label, summary, dt, section[aria-label], [role="region"], select, input';

/** 名前の前に付く、飾りの記号（`▶ Run` など）と、後ろに付く件数（`ウォッチポイント（0 / 16）`）を外す。 */
function plain(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/\s*[（(][\d,]+ \/ [\d,]+[）)]$/, '')
    .trim();
}

/** 画面に出ている名前のすべて。 */
function shownNames(): ReadonlySet<string> {
  const names = new Set<string>();
  for (const element of document.querySelectorAll(NAMED)) {
    names.add(plain(element.getAttribute('aria-label') ?? ''));
    names.add(plain(element.textContent));
    // 中に欄を持つ見出し（`<label>並び <select>…`）は、直接の文字だけでも見る。
    for (const node of [element, ...element.children].flatMap((each) => [...each.childNodes])) {
      if (node.nodeType === Node.TEXT_NODE) {
        names.add(plain(node.textContent ?? ''));
      }
    }
  }
  names.delete('');
  return names;
}

function namesIn(texts: readonly string[]): string[] {
  return texts.flatMap(parseHelpText).flatMap((part) => (part.kind === 'name' ? [part.text] : []));
}

function missing(shown: ReadonlySet<string>, texts: readonly string[]): string[] {
  return [...new Set(namesIn(texts).filter((name) => !shown.has(name)))];
}

describe('「はじめに」と「画面の見かた」の名前は、そのモードの画面にある', () => {
  it.each(CASES)('%s（%s）', async (mode, lang) => {
    await renderMode(mode, lang);
    const { start, screen: panels } = HELP_TEXTS[lang];
    const texts = [
      start.intro[mode],
      ...stringsOf(start.steps[mode]),
      ...start.notes,
      panels.intro,
      ...HELP_SCREEN_ROWS[mode].flatMap((row) => [panels.rows[row].name, panels.rows[row].text]),
    ];
    expect(namesIn(texts).length).toBeGreaterThan(20);
    expect(missing(shownNames(), texts)).toEqual([]);
  });

  it('そのモードに無いパネルの名前には気づく（比べ方の空振りを防ぐ）', async () => {
    await renderMode('cpm', 'ja');
    expect(missing(shownNames(), ['[画面とキー] と [ファイル] と [Stepp] と [ディスク] と [Step]'])).toEqual([
      '画面とキー',
      'ファイル',
      'Stepp',
    ]);
  });
});

describe('どのモードでも同じ文のタブの名前は、どれかのモードの画面にある', () => {
  it.each(LANGS)('%s', async (lang) => {
    const shown = new Set<string>();
    for (const mode of MODES) {
      await renderMode(mode, lang);
      shownNames().forEach((name) => shown.add(name));
      cleanup();
    }
    const { time, modes, keys } = HELP_TEXTS[lang];
    const texts = stringsOf([time, modes, keys]);
    expect(namesIn(texts).length).toBeGreaterThan(20);
    expect(missing(shown, texts)).toEqual([]);
  });
});
