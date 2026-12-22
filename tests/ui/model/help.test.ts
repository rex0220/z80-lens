import { describe, expect, it } from 'vitest';
import { HELP_TEXTS } from '../../../src/ui/i18n/help';
import { LANGS } from '../../../src/ui/i18n';
import {
  HELP_SCREEN_ROWS,
  HELP_TABS,
  INITIAL_HELP_VIEW,
  helpLinks,
  helpTop,
  parseHelpText,
} from '../../../src/ui/model/help';
import type { HelpView } from '../../../src/ui/model/help';
import { MODE_SLOTS } from '../../../src/ui/model/layout';
import type { BoardMode, SlotId } from '../../../src/ui/model/layout';

// 使い方の案内の、文によらない決まり（docs/architecture.md HL-3 (a)(d)(f)）。

const MODES: readonly BoardMode[] = ['standard', 'cpm', 'lrexos'];

describe('印の読み方（parseHelpText）', () => {
  it('名前・打つ文字・キーと、あいだの文に分ける', () => {
    expect(parseHelpText('[Step] を押し、`DIR` と {Enter} を打つ')).toEqual([
      { kind: 'name', text: 'Step' },
      { kind: 'text', text: ' を押し、' },
      { kind: 'code', text: 'DIR' },
      { kind: 'text', text: ' と ' },
      { kind: 'key', text: 'Enter' },
      { kind: 'text', text: ' を打つ' },
    ]);
  });

  it('印だけ・続いた印・印の無い文・空の文', () => {
    expect(parseHelpText('[Run]')).toEqual([{ kind: 'name', text: 'Run' }]);
    expect(parseHelpText('{Z}{X}')).toEqual([
      { kind: 'key', text: 'Z' },
      { kind: 'key', text: 'X' },
    ]);
    expect(parseHelpText('印の無い文')).toEqual([{ kind: 'text', text: '印の無い文' }]);
    expect(parseHelpText('')).toEqual([]);
  });

  it('打つ文字の中の、ほかの印と HTML の文字は、ただの文字', () => {
    expect(parseHelpText('`ls [-1] {a} > <b>`')).toEqual([{ kind: 'code', text: 'ls [-1] {a} > <b>' }]);
    expect(parseHelpText('<b>&amp;')).toEqual([{ kind: 'text', text: '<b>&amp;' }]);
  });

  it.each(['[Step', 'Step]', '`DIR', '{Enter', 'Enter}', '[]', '``', '{}'])(
    '閉じていない印・空の印は、ただの文字のまま残す: %s',
    (text) => {
      expect(parseHelpText(text)).toEqual([{ kind: 'text', text }]);
    },
  );
});

describe('タブと行', () => {
  it('タブは 5 つ。文のあるタブを、1 回ずつ並べる', () => {
    expect(HELP_TABS).toEqual(['start', 'screen', 'time', 'modes', 'keys']);
    for (const lang of LANGS) {
      expect([...HELP_TABS].sort()).toEqual(Object.keys(HELP_TEXTS[lang].tabs).sort());
    }
  });

  it('「画面の見かた」の行と、並べる順（HL-4 (c)）', () => {
    const last = ['status', 'layout'];
    const cpu = ['explain', 'flags', 'registers'];
    const code = ['disassembly', 'memory', 'stack'];
    expect(HELP_SCREEN_ROWS).toEqual({
      standard: [...cpu, 'source', ...code, 'terminal', 'devices', 'screen', ...last],
      cpm: [...cpu, 'terminal', 'disk', ...code, 'devices', ...last],
      lrexos: [...cpu, 'terminal', 'files', ...code, 'devices', ...last],
    });
  });

  it.each(MODES)('%s: 画面にあるパネルのすべてに、行がある', (mode) => {
    // CPU のパネルは、フラグとレジスタの 2 行。OS のモードのソースは、標準モードへ戻る案内だけなので、行を作らない。
    const rowsOf = (slot: SlotId): readonly string[] => {
      if (slot === 'cpu') {
        return ['flags', 'registers'];
      }
      return slot === 'source' && mode !== 'standard' ? [] : [slot];
    };
    expect([...HELP_SCREEN_ROWS[mode]].sort()).toEqual([...MODE_SLOTS[mode].flatMap(rowsOf), 'status', 'layout'].sort());
  });

  it('どの行も、どれかのモードで出す（使わない文を残さない）', () => {
    const shown = new Set(MODES.flatMap((mode) => HELP_SCREEN_ROWS[mode]));
    expect([...shown].sort()).toEqual(Object.keys(HELP_TEXTS.ja.screen.rows).sort());
  });
});

describe('案内の状態', () => {
  it('初めは閉じていて、「はじめに」。読んでいた所は無い', () => {
    expect(INITIAL_HELP_VIEW).toEqual({ open: false, tab: 'start', place: undefined });
    expect(helpTop(INITIAL_HELP_VIEW, 'standard', 'ja')).toBe(0);
  });

  it('モード・言語・タブが、閉じた時と同じときだけ、読んでいた所から', () => {
    const view: HelpView = { open: true, tab: 'keys', place: { mode: 'cpm', lang: 'ja', tab: 'keys', top: 120 } };
    expect(helpTop(view, 'cpm', 'ja')).toBe(120);
    expect(helpTop(view, 'lrexos', 'ja')).toBe(0);
    expect(helpTop(view, 'cpm', 'en')).toBe(0);
    expect(helpTop({ ...view, tab: 'start' }, 'cpm', 'ja')).toBe(0);
  });
});

describe('くわしい説明へのリンク', () => {
  it('README は、画面の言語のもの', () => {
    expect(helpLinks('ja', 'standard')).toEqual([
      { label: 'readme', url: 'https://github.com/rex0220/z80-lens/blob/main/README.ja.md' },
    ]);
    expect(helpLinks('en', 'cpm')).toEqual([
      { label: 'readme', url: 'https://github.com/rex0220/z80-lens/blob/main/README.md' },
    ]);
  });

  it.each(LANGS)('%s: LrexOS の操作マニュアルは、LrexOS モードだけ', (lang) => {
    expect(helpLinks(lang, 'lrexos').map(({ label }) => label)).toEqual(['readme', 'manual']);
    expect(helpLinks(lang, 'standard').map(({ label }) => label)).toEqual(['readme']);
    expect(helpLinks(lang, 'cpm').map(({ label }) => label)).toEqual(['readme']);
  });
});
