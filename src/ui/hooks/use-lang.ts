import { createContext, useContext } from 'react';
import type { Lang, Messages } from '../i18n';

/** 画面の言語と、その辞書。App が値を入れる（docs/architecture.md S1-3）。 */
export interface LangState {
  readonly lang: Lang;
  readonly messages: Messages;
  /** 言語を切り替える（選んだ言語を覚える）。 */
  readonly setLang: (lang: Lang) => void;
}

/**
 * 画面の言語の文脈。既定の値は持たない: 入れ忘れたときに、黙ってどちらかの言語で
 * 描かずに、`useLang` が例外を出すようにする。
 */
export const LangContext = createContext<LangState | undefined>(undefined);

/** 画面の言語と、その切り替え。`LangContext` の中で呼ぶ。 */
export function useLang(): LangState {
  const state = useContext(LangContext);
  if (state === undefined) {
    throw new Error('useLang must be called inside LangContext');
  }
  return state;
}

/** 今の言語の辞書。 */
export function useMessages(): Messages {
  return useLang().messages;
}
