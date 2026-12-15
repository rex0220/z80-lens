// 英語の辞書。日本語の辞書（ja.ts）の型の基準でもある（docs/architecture.md S1-3）。
//
// - `as const` を付けない。値の型が string になり、ja.ts に違う文を入れられる
// - 文の中に値を入れるものは、関数にする（語順が言語で違うため）
// - このフォルダーは DOM も React も使わない（src/ui/model/ からも使う）

export const en = {
  /** ヘッダーの言語の切り替え。 */
  lang: {
    /** 切り替えのボタンの組の名前（読み上げに使う）。 */
    switcher: 'Display language',
  },
};

/** 辞書の型。ja.ts はこの型に合わせる（キーの抜けや余り、関数の引数の違いは、型の誤りになる）。 */
export type Messages = typeof en;
