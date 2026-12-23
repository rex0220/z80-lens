import { useMessages } from '../hooks/use-lang';
import type { BoardContent } from '../hooks/use-unassembled-notice';

interface UnassembledNoticeProps {
  readonly board: BoardContent;
  readonly onDismiss: () => void;
}

/**
 * エディタのソースがボードに載っていないまま Run か Step を押したことの、閉じられる知らせ
 * （docs/architecture.md NA-2）。実行の行の中の、ボタンのすぐ下に、横いっぱいに出す。
 */
export function UnassembledNotice({ board, onDismiss }: UnassembledNoticeProps) {
  const t = useMessages();
  return (
    <div
      role="alert"
      aria-label={t.unassembled.label}
      data-unassembled={board}
      className="flex basis-full items-start justify-between gap-x-4 rounded border border-changed/60 px-3 py-1.5 text-sm"
    >
      <p className="m-0 min-w-0 text-changed">{t.unassembled[board]}</p>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 rounded border border-line px-2 py-0.5 text-ink hover:bg-raised"
      >
        {t.unassembled.dismiss}
      </button>
    </div>
  );
}
