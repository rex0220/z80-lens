import { useMessages } from '../hooks/use-lang';
import type { ModeNoticeKind } from '../url-mode';

interface ModeNoticeProps {
  readonly kind: ModeNoticeKind;
  readonly onDismiss: () => void;
}

/** 部品を読めなかった知らせ（誤りの色で出す）。 */
const LOAD_FAILED: ReadonlySet<ModeNoticeKind> = new Set<ModeNoticeKind>([
  'cpmLoadFailed',
  'cpmLoadFailedStayLrexos',
  'lrexosLoadFailed',
  'lrexosLoadFailedStayCpm',
]);

/**
 * ボードのモードについての、閉じられる帯（docs/architecture.md S3b-8 (b)(c)・S4b-5 (a)）。ヘッダーの下に置く。
 * URL の `mode` を使わなかった・分からなかったときと、CP/M・lrexos モードの部品を読めなかったとき。
 * 文は、描くたびに今の言語の辞書から作る（言語を切り替えると、帯の文も変わる）。
 */
export function ModeNotice({ kind, onDismiss }: ModeNoticeProps) {
  const t = useMessages();
  const failed = LOAD_FAILED.has(kind);

  return (
    <div
      role="alert"
      aria-label={t.mode.noticeLabel}
      data-mode-notice={kind}
      className={`flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-lg border bg-panel px-4 py-2 text-sm ${
        failed ? 'border-error/60' : 'border-changed/60'
      }`}
    >
      <p className={`m-0 min-w-0 ${failed ? 'text-error' : 'text-changed'}`}>{t.mode.notices[kind]}</p>
      <button type="button" onClick={onDismiss} className="rounded border border-line px-2 py-1 text-ink hover:bg-raised">
        {t.mode.dismiss}
      </button>
    </div>
  );
}
