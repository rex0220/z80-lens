import { useEffect, useMemo, useState } from 'react';
import { rememberLang } from '../browser-lang';
import { MESSAGES } from '../i18n';
import type { Lang } from '../i18n';
import type { LangState } from './use-lang';

/**
 * 画面の言語を持つ（docs/architecture.md S1-3）。標準モードの画面（App）と CP/M モードの画面（CpmApp）が使う。
 *
 * - 切り替えたら、覚える（`rememberLang`）。`onLangChange` があれば、それにも知らせる
 *   （モードを切り替えて画面を作り直すときに、今の言語で始めるため。S3b-8 (a)）
 * - 読み上げや文字の選び方（字形）が画面の言語に合うように、文書の `lang` を合わせる
 *
 * `initialLang` を見るのは、最初だけ。`onLangChange` には、描くたびに変わらない関数を渡す。
 */
export function useLangState(initialLang: Lang, onLangChange?: ((lang: Lang) => void) | undefined): LangState {
  const [lang, setLang] = useState(initialLang);
  const state = useMemo<LangState>(
    () => ({
      lang,
      messages: MESSAGES[lang],
      setLang: (next) => {
        setLang(next);
        rememberLang(next);
        onLangChange?.(next);
      },
    }),
    [lang, onLangChange],
  );

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return state;
}
