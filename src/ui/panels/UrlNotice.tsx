import { useLang } from '../hooks/use-lang';
import type { ShareNotice } from '../url-share';

interface UrlNoticeProps {
  readonly notice: ShareNotice;
  readonly onDismiss: () => void;
}

/**
 * URL から受け取ったものを開けなかったときの、閉じられる警告の帯（docs/architecture.md S1-4 (b)(g)）。
 * ヘッダーの下に置く。文は、描くたびに今の言語の辞書から作る（言語を切り替えると、帯の文も変わる）。
 */
export function UrlNotice({ notice, onDismiss }: UrlNoticeProps) {
  const { lang, messages: t } = useLang();

  return (
    <div
      role="alert"
      aria-label={t.urlNotice.label}
      className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-lg border border-changed/60 bg-panel px-4 py-2 text-sm"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        {notice.warnings.map((warning) => (
          <p key={warning} className="m-0 text-changed">
            {t.urlNotice[warning]}
          </p>
        ))}
        {notice.fallbackTitle === undefined ? null : (
          <p className="m-0 text-ink">{t.urlNotice.opened(notice.fallbackTitle[lang])}</p>
        )}
        {notice.keptCurrent === true ? <p className="m-0 text-ink">{t.urlNotice.keptCurrent}</p> : null}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded border border-line px-2 py-1 text-ink hover:bg-raised"
      >
        {t.urlNotice.dismiss}
      </button>
    </div>
  );
}
