import { useMessages } from '../hooks/use-lang';
import type { SentProgram } from '../model/com-image';

// CP/M モードの画面で、標準モードだけの機能の代わりに出す案内（docs/architecture.md S3b-8 (b)）。

interface CpmEditorNoteProps {
  /** 「標準モードへ戻る」を押したときに呼ぶ。`opener` は、押したボタン（確かめをやめたときに、フォーカスを戻す先）。 */
  readonly onBack: (opener: HTMLButtonElement) => void;
}

/**
 * エディタの代わりの案内。CP/M モードでは、エディタ（と Assemble・共有・Intel HEX の読み込み）を出さない。
 * コードの段のすぐ上に、横いっぱいに置く。ソースのパネルと同じ名前の区画にする。
 */
export function CpmEditorNote({ onBack }: CpmEditorNoteProps) {
  const t = useMessages();
  return (
    <section
      aria-label={t.source.title}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-line bg-panel px-4 py-2 text-sm"
    >
      <p className="m-0 min-w-0 text-muted">{t.mode.noEditor}</p>
      <button
        type="button"
        onClick={(event) => onBack(event.currentTarget)}
        className="rounded border border-line px-3 py-1 text-sm text-ink hover:bg-raised"
      >
        {t.mode.backToStandard}
      </button>
    </section>
  );
}

interface CpmSentNoticeProps {
  /** A: に入れたプログラム。 */
  readonly program: SentProgram;
  readonly onDismiss: () => void;
}

/**
 * 「CP/M へ送る…」で入ったときの、閉じられる帯（docs/architecture.md S3c-3 (c)）。入れたファイルと、
 * 動かし方（Run → ターミナルで名前を打つ → プログラムの先頭で止まる）を出す。
 */
export function CpmSentNotice({ program, onDismiss }: CpmSentNoticeProps) {
  const t = useMessages();
  return (
    <div
      role="status"
      aria-label={t.mode.sentLabel}
      data-com-sent={program.fileName}
      className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-lg border border-accent/60 bg-panel px-4 py-2 text-sm"
    >
      <p className="m-0 min-w-0 text-ink">{t.mode.sent(program.fileName, program.command)}</p>
      <button type="button" onClick={onDismiss} className="rounded border border-line px-2 py-1 text-ink hover:bg-raised">
        {t.mode.dismiss}
      </button>
    </div>
  );
}

interface CpmDropNoticeProps {
  readonly onDismiss: () => void;
}

/**
 * ページにファイルを落としたときの、閉じられる帯。CP/M モードでは、ページへのドロップでは開かない
 * （Intel HEX の読み込みは標準モードだけ。ディスクに入れるファイルは、ディスクのパネルから）。
 */
export function CpmDropNotice({ onDismiss }: CpmDropNoticeProps) {
  const t = useMessages();
  return (
    <div
      role="alert"
      aria-label={t.mode.dropLabel}
      className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-lg border border-changed/60 bg-panel px-4 py-2 text-sm"
    >
      <p className="m-0 min-w-0 text-changed">{t.mode.dropNotAccepted}</p>
      <button type="button" onClick={onDismiss} className="rounded border border-line px-2 py-1 text-ink hover:bg-raised">
        {t.mode.dismiss}
      </button>
    </div>
  );
}
