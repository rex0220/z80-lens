import { useMessages } from '../hooks/use-lang';
import { describeHexLoadFailure } from '../model/hex-load-text';
import type { HexLoadFailure } from '../model/hex-load-text';

interface HexLoadNoticeProps {
  readonly failure: HexLoadFailure;
  readonly onDismiss: () => void;
}

/**
 * Intel HEX を読み込めなかったときの、閉じられる帯（docs/architecture.md S2c1-5 (d)）。URL の警告の帯と
 * 同じ場所・形。文は、描くたびに今の言語の辞書から作る（言語を切り替えると、帯の文も変わる）。
 */
export function HexLoadNotice({ failure, onDismiss }: HexLoadNoticeProps) {
  const t = useMessages();
  return (
    <div
      role="alert"
      aria-label={t.hexLoad.failedLabel}
      data-hex-load="failed"
      className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-lg border border-error/60 bg-panel px-4 py-2 text-sm"
    >
      <p className="m-0 min-w-0 break-words text-error">{describeHexLoadFailure(failure, t.hexLoad)}</p>
      <button type="button" onClick={onDismiss} className="rounded border border-line px-2 py-1 text-ink hover:bg-raised">
        {t.hexLoad.dismiss}
      </button>
    </div>
  );
}
