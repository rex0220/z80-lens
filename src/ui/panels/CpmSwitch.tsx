import { PRESET_PROGRAMS } from '../../roms/presets';
import { useLang, useMessages } from '../hooks/use-lang';

// CP/M モードの画面にある、標準モードの入口（docs/architecture.md S3b-8 (b)(c)）。
// CP/M モードには、エディタもサンプルも無い。サンプルや URL のソースを開くには、標準モードへ切り替える
// （切り替える前に、ページの中で確かめる）。

interface CpmSampleSelectProps {
  /** 切り替える前に確かめているサンプルの `id`。無ければ undefined（CpmApp が持つ。確かめは一度に 1 つ）。 */
  readonly pendingId: string | undefined;
  /** 確かめるサンプルを変える（undefined で閉じる）。 */
  readonly onPendingIdChange: (id: string | undefined) => void;
  /** 「切り替えて開く」を押したときに呼ぶ。 */
  readonly onOpen: (id: string) => void;
  /** ディスクに、保存していない変更があるか（確かめに、失われることを書く）。 */
  readonly diskDirty: boolean;
}

/**
 * CP/M モードの、サンプルの選択。選ぶと「標準モードへ切り替えて開きますか」と確かめる。
 * どのサンプルも選んでいない（CP/M モードのボードに載っているのは OS）。
 */
export function CpmSampleSelect({ pendingId, onPendingIdChange, onOpen, diskDirty }: CpmSampleSelectProps) {
  const { lang, messages: t } = useLang();
  const pending = PRESET_PROGRAMS.find((sample) => sample.id === pendingId);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <label className="flex items-center gap-2 text-sm text-muted">
        {t.sampleSelect.label}
        <select
          value={pending?.id ?? ''}
          onChange={(event) => onPendingIdChange(event.target.value === '' ? undefined : event.target.value)}
          className="max-w-64 rounded border border-line bg-raised px-2 py-1.5 text-sm text-ink"
        >
          <option value="">{t.mode.sampleChoose}</option>
          {PRESET_PROGRAMS.map((sample) => (
            <option key={sample.id} value={sample.id}>
              {sample.title[lang]}
            </option>
          ))}
        </select>
      </label>

      {pending === undefined ? null : (
        <SwitchConfirm
          text={t.mode.switchForSample(pending.title[lang])}
          diskDirty={diskDirty}
          openLabel={t.mode.switchAndOpen}
          onOpen={() => onOpen(pending.id)}
          onCancel={() => onPendingIdChange(undefined)}
        />
      )}
    </div>
  );
}

interface CpmBandConfirmProps {
  /**
   * 確かめるもの。`code`: CP/M モードの間に URL のソース（`#code=`）が届いた。`leave`: ディスクに保存して
   * いない変更があるまま、標準モードへ戻ろうとした。
   */
  readonly kind: 'code' | 'leave';
  /** ディスクに、保存していない変更があるか（`leave` は、あるあいだだけ出す。無くなったら、CpmApp が閉じる）。 */
  readonly diskDirty: boolean;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
}

/**
 * 標準モードへ切り替える前の確認の帯。ヘッダーの下（知らせの帯と同じ場所）に置く。
 *
 * - `code`: 「切り替えて開く」で、標準モードの画面がソースをほどいて、エディタに入れる（アセンブルはしない）
 * - `leave`: 「標準モードへ戻る」で、ディスクの変更を捨てて戻る
 */
export function CpmBandConfirm({ kind, diskDirty, onOpen, onCancel }: CpmBandConfirmProps) {
  const t = useMessages();
  return (
    <div className="flex flex-wrap items-center rounded-lg border border-changed/60 bg-panel px-4 py-2">
      {kind === 'code' ? (
        <SwitchConfirm
          text={t.mode.switchForCode}
          diskDirty={diskDirty}
          openLabel={t.mode.switchAndOpen}
          onOpen={onOpen}
          onCancel={onCancel}
        />
      ) : (
        <SwitchConfirm
          text={t.mode.leaveDirty}
          diskDirty={false}
          openLabel={t.mode.backToStandard}
          onOpen={onOpen}
          onCancel={onCancel}
        />
      )}
    </div>
  );
}

interface SwitchConfirmProps {
  readonly text: string;
  /** ディスクの変更が失われることを、文の後ろに足すか。 */
  readonly diskDirty: boolean;
  /** 進めるボタンの表示。 */
  readonly openLabel: string;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
}

/** 標準モードへ切り替える前の確認（文と、進めるボタン・「やめる」）。 */
function SwitchConfirm({ text, diskDirty, openLabel, onOpen, onCancel }: SwitchConfirmProps) {
  const t = useMessages();
  return (
    <div role="alertdialog" aria-label={t.mode.confirmLabel} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-changed">{diskDirty ? t.mode.withDiskLoss(text) : text}</span>
      <button
        type="button"
        onClick={onOpen}
        className="rounded border border-changed px-2 py-1 font-semibold text-changed hover:bg-changed/15"
      >
        {openLabel}
      </button>
      <button type="button" onClick={onCancel} className="rounded border border-line px-2 py-1 text-ink hover:bg-raised">
        {t.mode.cancel}
      </button>
    </div>
  );
}
