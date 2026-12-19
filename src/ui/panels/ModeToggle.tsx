import type { BoardMode } from '../../core';
import { useMessages } from '../hooks/use-lang';

/**
 * 切り替えに並べる順（ヘッダーの「標準 / CP/M」）。画面から選べるモードだけを並べる。lrexos モードは、
 * まだ選べない（Stage 4b。docs/architecture.md S4a-6 の 2）。
 */
export const BOARD_MODES: readonly Exclude<BoardMode, 'lrexos'>[] = Object.freeze(['standard', 'cpm']);

/** CP/M モードのボタンの表示。言語によらず同じ。 */
export const CPM_MODE_LABEL = 'CP/M';

interface ModeToggleProps {
  /** 今のモード。 */
  readonly mode: BoardMode;
  /** CP/M モードの部品を読んでいる間（「読み込み中」を出し、選べなくする）。 */
  readonly loading?: boolean | undefined;
  /** 今のモードでないほうを選んだときに呼ぶ。`opener` は、押したボタン（確かめをやめたときに、フォーカスを戻す先）。 */
  readonly onSelect: (mode: BoardMode, opener: HTMLButtonElement) => void;
}

/**
 * ヘッダーの、ボードのモードの切り替え（「標準」「CP/M」。docs/architecture.md S3b-8 (b)）。
 * 言語の切り替えと同じ形。今のモードのボタンに `aria-pressed` を付ける。
 * 「読み込み中」は、いつもある場所（急がない読み上げ）に出す。
 */
export function ModeToggle({ mode, loading = false, onSelect }: ModeToggleProps) {
  const t = useMessages();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span aria-live="polite" data-mode-loading={loading ? '' : undefined} className="text-sm text-muted">
        {loading ? t.mode.loading : ''}
      </span>
      <div
        role="group"
        aria-label={t.mode.switcher}
        className="flex overflow-hidden rounded border border-line text-sm font-semibold"
      >
        {BOARD_MODES.map((value, index) => {
          const selected = value === mode;
          const divider = index === 0 ? '' : 'border-l border-line';
          const tone = selected ? 'bg-raised text-ink' : 'text-muted hover:bg-raised/60';
          return (
            <button
              key={value}
              type="button"
              title={t.mode.titles[value]}
              aria-pressed={selected}
              disabled={loading}
              onClick={(event) => {
                if (!selected) {
                  onSelect(value, event.currentTarget);
                }
              }}
              className={`px-2.5 py-1 disabled:cursor-not-allowed ${divider} ${tone}`}
            >
              {value === 'cpm' ? CPM_MODE_LABEL : t.mode.standard}
            </button>
          );
        })}
      </div>
    </div>
  );
}
