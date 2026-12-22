import { useRef } from 'react';
import { useLang } from '../hooks/use-lang';
import { HELP_TEXTS } from '../i18n/help';
import { helpTop } from '../model/help';
import type { HelpView } from '../model/help';
import type { BoardMode } from '../model/layout';
import { HelpDialog } from './HelpDialog';

interface HelpButtonProps {
  /** 出している画面のモード（文を選ぶ）。 */
  readonly mode: BoardMode;
  /** 案内の状態。ModeShell が持つ（画面を作り直しても残る）。 */
  readonly view: HelpView;
  /** 状態を替える。描くたびに変わらない関数を渡す。 */
  readonly onChange: (view: HelpView) => void;
}

/**
 * ヘッダーの最後に置く、使い方の案内のボタン（`?`。docs/architecture.md HL-3 (b)）。開いているあいだだけ、
 * ダイアログを出す。閉じたら、フォーカスをこのボタンに戻す（クリックでボタンにフォーカスが移らない
 * ブラウザでは、`<dialog>` に任せると戻らない）。
 */
export function HelpButton({ mode, view, onChange }: HelpButtonProps) {
  const { lang } = useLang();
  const button = useRef<HTMLButtonElement>(null);
  const texts = HELP_TEXTS[lang];

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={texts.open}
        aria-haspopup="dialog"
        title={texts.open}
        onClick={() => onChange({ ...view, open: true })}
        className="size-7.5 rounded border border-line text-sm font-semibold hover:bg-raised"
      >
        ?
      </button>
      {view.open ? (
        <HelpDialog
          mode={mode}
          lang={lang}
          tab={view.tab}
          startTop={helpTop(view, mode, lang)}
          onTabChange={(tab) => onChange({ ...view, tab })}
          onClose={(top) => {
            onChange({ open: false, tab: view.tab, place: { mode, lang, tab: view.tab, top } });
            button.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
