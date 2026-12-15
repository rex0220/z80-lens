import { useMessages } from '../hooks/use-lang';

interface UrlConfirmProps {
  readonly onOpen: () => void;
  readonly onCancel: () => void;
}

/**
 * 開いた後に URL のソースが届き、読み込むと手を加えた内容が失われるときの確認（docs/architecture.md S1-4 (g)）。
 * ヘッダーの下（警告の帯と同じ場所）に置く。サンプルの選択の確認と同じ形。
 */
export function UrlConfirm({ onOpen, onCancel }: UrlConfirmProps) {
  const t = useMessages();

  return (
    <div
      role="alertdialog"
      aria-label={t.urlNotice.confirmLabel}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-changed/60 bg-panel px-4 py-2 text-sm"
    >
      <span className="text-changed">{t.urlNotice.willLose}</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="rounded border border-changed px-2 py-1 font-semibold text-changed hover:bg-changed/15"
        >
          {t.urlNotice.open}
        </button>
        <button type="button" onClick={onCancel} className="rounded border border-line px-2 py-1 text-ink hover:bg-raised">
          {t.urlNotice.cancel}
        </button>
      </div>
    </div>
  );
}
