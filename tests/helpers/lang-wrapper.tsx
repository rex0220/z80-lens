// パネルを 1 つだけ描くテストのために、言語の文脈で包む部品を作る。
//
// 画面全体（App）を描くテストは、App が文脈を入れるので、これは要らない。

import type { ReactNode } from 'react';
import { LangContext } from '../../src/ui/hooks/use-lang';
import type { LangState } from '../../src/ui/hooks/use-lang';
import { MESSAGES } from '../../src/ui/i18n';
import type { Lang } from '../../src/ui/i18n';

/**
 * `lang` の辞書を入れた文脈で包む部品（Testing Library の `render` の `wrapper` に渡す）。
 * 言語は切り替えない（`setLang` を呼ぶと例外）。
 */
export function langWrapper(lang: Lang): (props: { readonly children: ReactNode }) => ReactNode {
  const state: LangState = {
    lang,
    messages: MESSAGES[lang],
    setLang: () => {
      throw new Error('langWrapper は言語を切り替えない');
    },
  };
  return function LangWrapper({ children }) {
    return <LangContext value={state}>{children}</LangContext>;
  };
}
