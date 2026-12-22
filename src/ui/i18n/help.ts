// 使い方の案内の文の形と、言語ごとの引き方（docs/architecture.md HL-3 (f)）。
//
// 辞書（en.ts・ja.ts の Messages）とは別に持つ。キー操作の表の「F9」のように、日英で同じ文があり、
// 辞書の「訳し忘れを見つけるテスト」と合わないため。
//
// 文の中の印は 3 つだけ（読み方は src/ui/model/help.ts の parseHelpText）:
//
// - `[名前]`: 画面にあるボタン・パネルの名前。その言語の画面に出ている文字と同じにする
// - `` `文字` ``: 打つ文字と、画面に出る文字
// - `{キー}`: キーボードのキー

import type { Lang } from './index';
import { helpEn } from './help-en';
import { helpJa } from './help-ja';

/** 案内を出すボードのモード（src/ui/model/layout.ts の BoardMode と同じ値）。 */
export type HelpMode = 'standard' | 'cpm' | 'lrexos';

/** タブ。 */
export type HelpTabId = 'start' | 'screen' | 'time' | 'modes' | 'keys';

/** 「画面の見かた」の行。どの行を出すかは、モードで決まる（src/ui/model/help.ts の HELP_SCREEN_ROWS）。 */
export type HelpScreenRowId =
  | 'explain'
  | 'flags'
  | 'registers'
  | 'source'
  | 'disassembly'
  | 'memory'
  | 'stack'
  | 'terminal'
  | 'devices'
  | 'screen'
  | 'disk'
  | 'files'
  | 'status'
  | 'layout';

/** 「はじめに」の手順の 1 つ。 */
export interface HelpStep {
  /** すること。 */
  readonly action: string;
  /** その結果に見えるもの。 */
  readonly result: string;
}

/** 「名前｜説明」の 1 行。 */
export interface HelpRow {
  readonly name: string;
  readonly text: string;
}

/** 見出しの付いた、行のまとまり。 */
export interface HelpSection {
  readonly heading: string;
  readonly rows: readonly HelpRow[];
  /** 行の下に置く補足。 */
  readonly note?: string;
}

/** 「キー操作」の表の 1 行（見出しの行も）。 */
export interface HelpKeyRow {
  readonly where: string;
  readonly key: string;
  readonly action: string;
}

/** 1 つの言語の、案内の文のすべて。 */
export interface HelpTexts {
  /** `?` のボタンの名前とツールチップ。 */
  readonly open: string;
  /** ダイアログの題。 */
  readonly titles: Readonly<Record<HelpMode, string>>;
  /** 閉じるボタンと、× の名前。 */
  readonly close: string;
  /** タブの並びの名前（読み上げ）。 */
  readonly tabList: string;
  readonly tabs: Readonly<Record<HelpTabId, string>>;
  readonly links: {
    readonly readme: string;
    /** LrexOS の操作マニュアル（LrexOS モードだけに出す）。 */
    readonly manual: string;
    /** リンクの後ろに、読み上げにだけ付ける文。 */
    readonly newTab: string;
  };
  readonly start: {
    readonly intro: Readonly<Record<HelpMode, string>>;
    readonly steps: Readonly<Record<HelpMode, readonly HelpStep[]>>;
    /** 手順の下の補足（どのモードでも同じ）。 */
    readonly notes: readonly string[];
  };
  readonly screen: {
    readonly intro: string;
    readonly rows: Readonly<Record<HelpScreenRowId, HelpRow>>;
  };
  readonly time: { readonly sections: readonly HelpSection[] };
  readonly modes: { readonly sections: readonly HelpSection[] };
  readonly keys: {
    readonly columns: HelpKeyRow;
    readonly rows: readonly HelpKeyRow[];
  };
}

/** 言語ごとの、案内の文。 */
export const HELP_TEXTS: Readonly<Record<Lang, HelpTexts>> = Object.freeze({ en: helpEn, ja: helpJa });
