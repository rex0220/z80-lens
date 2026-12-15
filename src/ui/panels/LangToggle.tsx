import { useLang } from '../hooks/use-lang';
import { LANG_LABELS, LANG_NAMES, LANGS } from '../i18n';

/**
 * ヘッダーの言語の切り替え（`JA / EN`。docs/architecture.md S1-3 (d)）。
 * ボタンの表示とツールチップは言語によらず同じ。今の言語のボタンに `aria-pressed` を付ける。
 */
export function LangToggle() {
  const { lang, messages, setLang } = useLang();

  return (
    <div
      role="group"
      aria-label={messages.lang.switcher}
      className="flex overflow-hidden rounded border border-line text-sm font-semibold"
    >
      {LANGS.map((value, index) => {
        const selected = value === lang;
        const divider = index === 0 ? '' : 'border-l border-line';
        const tone = selected ? 'bg-raised text-ink' : 'text-muted hover:bg-raised/60';
        return (
          <button
            key={value}
            type="button"
            title={LANG_NAMES[value]}
            aria-pressed={selected}
            onClick={() => {
              if (!selected) {
                setLang(value);
              }
            }}
            className={`px-2.5 py-1 ${divider} ${tone}`}
          >
            {LANG_LABELS[value]}
          </button>
        );
      })}
    </div>
  );
}
