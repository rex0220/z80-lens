// プリセットのサンプルプログラムの型。
//
// src/roms/ はデータだけを置く。core・assembler・UI のどれも import しない
// （tests/roms/boundaries.test.ts が検査する）。

/**
 * 画面の言語ごとの文（docs/architecture.md S1-3 (f)）。キーは画面の言語（`src/ui/i18n` の `Lang`）と同じ。
 * src/roms/ は UI を import しないので、ここで同じキーを書く（UI の側が `text[lang]` で引ける）。
 */
export interface LocalizedText {
  readonly en: string;
  readonly ja: string;
}

export interface SampleProgram {
  /** 一意な名前（英小文字・数字・ハイフン）。URL や保存データのキーに使える。 */
  readonly id: string;
  /** 一覧に表示する名前。英語の名前は、ソースの 1 行目のコメントと同じ（サンプルの検査が確かめる）。 */
  readonly title: LocalizedText;
  /** 何を見せるサンプルかの、1〜2 文の説明（ツールチップに出す）。 */
  readonly description: LocalizedText;
  /** Z80 アセンブリのソース。CPU が実装している命令だけで書く。コメントは英語（言語によらず 1 つ）。 */
  readonly source: string;
  /**
   * 勧める速度（画面の速度の選択肢の id。`src/ui/model/run-scheduler.ts` の `SPEED_OPTIONS`）。
   * 一覧から読み込むときに、この速度にする。無ければ、速度は変えない。
   */
  readonly recommendedSpeedId?: string;
  /**
   * 画面（VRAM）を使うか。一覧や URL から読み込んだときに、画面とキーのパネルを開く
   * （docs/architecture.md S3a-4 (d)）。
   */
  readonly usesScreen?: boolean;
}
