import { useMessages } from '../hooks/use-lang';

// lrexos モードの画面の帯（docs/architecture.md S4b-5 (b)）。

/**
 * 門が「Reset が要る」の間の帯（ヘッダーの下）。閉じられない。立て直すと（門が開くと）、画面が出さなくなる。
 * その間は、Step・Run・入力（ターミナル・Break・Ctrl+D・DIP スイッチ）を止める（それぞれの部品が止める）。
 */
export function LrexosResetBand() {
  const t = useMessages();
  return (
    <div
      role="alert"
      aria-label={t.lrexos.bandLabel}
      data-lrexos-band="reset-required"
      className="rounded-lg border border-error/60 bg-panel px-4 py-2 text-sm text-error"
    >
      <p className="m-0">{t.lrexos.resetRequired}</p>
    </div>
  );
}
