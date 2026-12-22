// 使い方の案内（docs/architecture.md HL-3）の、文によらない決まり: タブの順、モードごとに出す行、
// 文の中の印の読み方、くわしい説明へのリンク。文そのものは src/ui/i18n/help-en.ts・help-ja.ts。

import type { Lang } from '../i18n';
import type { HelpScreenRowId, HelpTabId } from '../i18n/help';
import type { BoardMode } from './layout';

/** タブ（並べる順）。 */
export const HELP_TABS: readonly HelpTabId[] = Object.freeze(['start', 'screen', 'time', 'modes', 'keys']);

/** 「画面の見かた」に出す行（並べる順）。そのモードの画面にあるパネルだけを並べる。 */
export const HELP_SCREEN_ROWS: Readonly<Record<BoardMode, readonly HelpScreenRowId[]>> = Object.freeze({
  standard: [
    'explain',
    'flags',
    'registers',
    'source',
    'disassembly',
    'memory',
    'stack',
    'terminal',
    'devices',
    'screen',
    'status',
    'layout',
  ],
  cpm: [
    'explain',
    'flags',
    'registers',
    'terminal',
    'disk',
    'disassembly',
    'memory',
    'stack',
    'devices',
    'status',
    'layout',
  ],
  lrexos: [
    'explain',
    'flags',
    'registers',
    'terminal',
    'files',
    'disassembly',
    'memory',
    'stack',
    'devices',
    'status',
    'layout',
  ],
} satisfies Record<BoardMode, readonly HelpScreenRowId[]>);

/** 閉じた時に読んでいた所。 */
export interface HelpPlace {
  readonly mode: BoardMode;
  readonly lang: Lang;
  readonly tab: HelpTabId;
  /** 中身の、上からのスクロールの量（px）。 */
  readonly top: number;
}

/** 案内の状態。ModeShell が、ページを開いているあいだだけ持つ（docs/architecture.md HL-3 (a)）。 */
export interface HelpView {
  readonly open: boolean;
  /** 選んでいるタブ（閉じても残る）。 */
  readonly tab: HelpTabId;
  readonly place: HelpPlace | undefined;
}

/** 初めの状態。 */
export const INITIAL_HELP_VIEW: HelpView = Object.freeze({ open: false, tab: 'start', place: undefined });

/** 開いた時の、中身のスクロールの位置。モード・言語・タブのどれかが閉じた時と違えば、中身も違うので、頭から。 */
export function helpTop(view: HelpView, mode: BoardMode, lang: Lang): number {
  const { place, tab } = view;
  return place !== undefined && place.mode === mode && place.lang === lang && place.tab === tab ? place.top : 0;
}

/** 文の部品。`name` は画面にある名前、`code` は打つ文字と画面に出る文字、`key` はキー。 */
export interface HelpPart {
  readonly kind: 'text' | 'name' | 'code' | 'key';
  readonly text: string;
}

/** 印（`` `文字` ``・`[名前]`・`{キー}`）。`` `…` `` の中の `[`・`{` は、ただの文字。 */
const MARK = /`([^`]+)`|\[([^[\]]+)\]|\{([^{}]+)\}/g;

/**
 * 案内の文を、部品の並びに分ける。閉じていない印は、ただの文字として残す（文のテストが見つける）。
 * HTML としては読まない。
 */
export function parseHelpText(text: string): readonly HelpPart[] {
  const parts: HelpPart[] = [];
  let end = 0;
  for (const match of text.matchAll(MARK)) {
    if (match.index > end) {
      parts.push({ kind: 'text', text: text.slice(end, match.index) });
    }
    const [whole, code, name, key] = match;
    if (code !== undefined) {
      parts.push({ kind: 'code', text: code });
    } else if (name !== undefined) {
      parts.push({ kind: 'name', text: name });
    } else if (key !== undefined) {
      parts.push({ kind: 'key', text: key });
    }
    end = match.index + whole.length;
  }
  if (end < text.length) {
    parts.push({ kind: 'text', text: text.slice(end) });
  }
  return parts;
}

/**
 * LrexOS の操作マニュアルのリンクが指す版（LrexOS のリポジトリのタグ）。取り込んでいる LrexOS の版にそろえる
 * （os/lrexos/manifest.json。tests/scripts/repository-files.test.ts が比べる）。
 */
export const LREXOS_MANUAL_VERSION = '0.5.0';

const README_URLS: Readonly<Record<Lang, string>> = Object.freeze({
  en: 'https://github.com/rex0220/z80-lens/blob/main/README.md',
  ja: 'https://github.com/rex0220/z80-lens/blob/main/README.ja.md',
});

/** くわしい説明へのリンク。`label` は、`HelpTexts.links` の鍵。 */
export interface HelpLink {
  readonly label: 'readme' | 'manual';
  readonly url: string;
}

/** 案内の下に並べるリンク。README は画面の言語のもの、LrexOS の操作マニュアルは LrexOS モードだけ。 */
export function helpLinks(lang: Lang, mode: BoardMode): readonly HelpLink[] {
  const readme: HelpLink = { label: 'readme', url: README_URLS[lang] };
  if (mode !== 'lrexos') {
    return [readme];
  }
  return [
    readme,
    { label: 'manual', url: `https://github.com/rex0220/lrexos/blob/v${LREXOS_MANUAL_VERSION}/docs/manual.md` },
  ];
}
