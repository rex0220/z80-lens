import { useEffect, useId, useRef } from 'react';
import { PRESET_PROGRAMS } from '../../roms/presets';
import { useLang, useMessages } from '../hooks/use-lang';
import type { Messages } from '../i18n';
import { isRepeatClick } from '../model/mode-switch';
import type { OsMode, SwitchLoss } from '../model/mode-switch';
import { modeLabel } from './ModeToggle';

// CP/M・lrexos モードの画面にある、標準モードの入口（docs/architecture.md S3b-8 (b)(c)・S4b-5 (b)）。
// CP/M・lrexos モードには、エディタもサンプルも無い。サンプルや URL のソースを開くには、標準モードへ切り替える
// （切り替える前に、ページの中で確かめる）。CP/M と lrexos の間の切り替えの確かめ（ModeSwitchBand）も、ここに置く。

/** 確かめの文に、失うものと「Pause してから」を足す。 */
function withLoss(t: Messages, text: string, loss: SwitchLoss | undefined, pauseFirst: boolean): string {
  const lossText =
    loss === 'disk'
      ? t.mode.withDiskLoss(text)
      : loss === 'files'
        ? t.mode.withFilesLoss(text)
        : loss === 'files-unknown'
          ? t.mode.withFilesUnknown(text)
          : loss === 'files-changed-since'
            ? t.mode.withFilesChangedSince(text)
            : text;
  return pauseFirst ? t.mode.withPauseFirst(lossText) : lossText;
}

interface CpmSampleSelectProps {
  /** 切り替える前に確かめているサンプルの `id`。無ければ undefined（CpmApp が持つ。確かめは一度に 1 つ）。 */
  readonly pendingId: string | undefined;
  /** 確かめるサンプルを変える（undefined で閉じる）。 */
  readonly onPendingIdChange: (id: string | undefined) => void;
  /** 「切り替えて開く」を押したときに呼ぶ。 */
  readonly onOpen: (id: string) => void;
  /** ディスクに、保存していない変更があるか（確かめに、失われることを書く）。CP/M モード。 */
  readonly diskDirty: boolean;
  /** 失うもの（lrexos モード。渡すと、`diskDirty` の代わりに使う）。 */
  readonly loss?: SwitchLoss | undefined;
  /** 確かめの文に「Pause してから」を足すか（lrexos モードの実行中）。 */
  readonly pauseFirst?: boolean | undefined;
  /**
   * 続けて押したクリック（ダブルクリックの 2 回目から）を、進めるボタンで受けないか（lrexos モード。押した時に
   * 確かめ直すので、2 回目が確かめ直しに当たらないように。docs/architecture.md S4b-6 (c)。4B13-M01）。CP/M モードは
   * 渡さない（今のまま）。
   */
  readonly ignoreRepeatClicks?: boolean | undefined;
}

/**
 * CP/M・lrexos モードの、サンプルの選択。選ぶと「標準モードへ切り替えて開きますか」と確かめる。
 * どのサンプルも選んでいない（このモードのボードに載っているのは OS）。
 */
export function CpmSampleSelect({
  pendingId,
  onPendingIdChange,
  onOpen,
  diskDirty,
  loss,
  pauseFirst = false,
  ignoreRepeatClicks = false,
}: CpmSampleSelectProps) {
  const { lang, messages: t } = useLang();
  const pending = PRESET_PROGRAMS.find((sample) => sample.id === pendingId);
  const shownLoss = loss ?? (diskDirty ? 'disk' : undefined);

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
          label={t.mode.confirmLabel}
          text={withLoss(t, t.mode.switchForSample(pending.title[lang]), shownLoss, pauseFirst)}
          openLabel={t.mode.switchAndOpen}
          ignoreRepeatClicks={ignoreRepeatClicks}
          onOpen={() => onOpen(pending.id)}
          onCancel={() => onPendingIdChange(undefined)}
        />
      )}
    </div>
  );
}

interface CpmBandConfirmProps {
  /**
   * 確かめるもの。`code`: CP/M・lrexos モードの間に URL のソース（`#code=`）が届いた。`leave`: 失うもの
   * （CP/M: ディスクに保存していない変更。lrexos: Export していない変更）があるまま、標準モードへ戻ろうとした。
   */
  readonly kind: 'code' | 'leave';
  /** ディスクに、保存していない変更があるか（`leave` は、あるあいだだけ出す。無くなったら、CpmApp が閉じる）。 */
  readonly diskDirty: boolean;
  /** 失うもの（lrexos モード。渡すと、`diskDirty` の代わりに使う。`leave` の文も、これで選ぶ）。 */
  readonly loss?: SwitchLoss | undefined;
  /** 確かめの文に「Pause してから」を足すか（lrexos モードの実行中）。 */
  readonly pauseFirst?: boolean | undefined;
  /**
   * 利用者が押して出した帯の、押した回の番号（docs/architecture.md S3c-6）。渡すと、出たときと、番号が
   * 変わったとき（出ているあいだに、もう一度押した）に、「やめる」へフォーカスを移す。届いた URL のソースの
   * 帯では渡さない（ターミナルに打っている途中に、フォーカスを取らない）。
   */
  readonly focusRequest?: number | undefined;
  /**
   * 続けて押したクリック（ダブルクリックの 2 回目から）を、進めるボタンで受けないか（lrexos モード。押した時に
   * 確かめ直すので、2 回目が確かめ直しに当たらないように。docs/architecture.md S4b-6 (c)。4B13-M01）。CP/M モードは
   * 渡さない（今のまま）。
   */
  readonly ignoreRepeatClicks?: boolean | undefined;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
}

/** 何も開かずに戻ろうとしたときの、確かめの文（失うものごと）。 */
function leaveText(t: Messages, loss: SwitchLoss | undefined): string {
  return loss === 'files'
    ? t.mode.leaveUnexported
    : loss === 'files-unknown'
      ? t.mode.leaveUnknown
      : loss === 'files-changed-since'
        ? t.mode.leaveChangedSince
        : t.mode.leaveDirty;
}

/**
 * 標準モードへ切り替える前の確認の帯。ヘッダーの下（知らせの帯と同じ場所）に置く。
 *
 * - `code`: 「切り替えて開く」で、標準モードの画面がソースをほどいて、エディタに入れる（アセンブルはしない）
 * - `leave`: 「標準モードへ戻る」で、ディスク（lrexos: ファイル）の変更を捨てて戻る
 *
 * 2 つの種類は、同じ部品を同じ場所に描く（種類が替わっても、ボタンは同じ要素のまま。フォーカスを失わない）。
 */
export function CpmBandConfirm({
  kind,
  diskDirty,
  loss,
  pauseFirst = false,
  focusRequest,
  ignoreRepeatClicks = false,
  onOpen,
  onCancel,
}: CpmBandConfirmProps) {
  const t = useMessages();
  const shownLoss = loss ?? (diskDirty ? 'disk' : undefined);
  const text =
    kind === 'code'
      ? withLoss(t, t.mode.switchForCode, shownLoss, pauseFirst)
      : withLoss(t, leaveText(t, shownLoss), undefined, pauseFirst);
  return (
    <div className="flex flex-wrap items-center rounded-lg border border-changed/60 bg-panel px-4 py-2">
      <SwitchConfirm
        label={t.mode.confirmLabel}
        text={text}
        openLabel={kind === 'code' ? t.mode.switchAndOpen : t.mode.backToStandard}
        focusRequest={focusRequest}
        ignoreRepeatClicks={ignoreRepeatClicks}
        onOpen={onOpen}
        onCancel={onCancel}
      />
    </div>
  );
}

interface ModeSwitchBandProps {
  /** 行き先のモード（CP/M か lrexos）。 */
  readonly target: OsMode;
  /** 出る側で失うもの。 */
  readonly loss: SwitchLoss;
  /** 確かめの文に「Pause してから」を足すか（lrexos モードの実行中）。 */
  readonly pauseFirst?: boolean | undefined;
  /** 確かめを出した回の番号（出たとき・出し直したときに、「やめる」へフォーカスを移す）。 */
  readonly focusRequest: number;
  /**
   * 続けて押したクリック（ダブルクリックの 2 回目から）を、進めるボタンで受けないか（lrexos モード。押した時に
   * 確かめ直すので、2 回目が確かめ直しに当たらないように。docs/architecture.md S4b-6 (c)。4B13-M01）。CP/M モードは
   * 渡さない（今のまま）。
   */
  readonly ignoreRepeatClicks?: boolean | undefined;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/**
 * CP/M と lrexos の間の切り替えの確かめ（出る側の画面の帯。docs/architecture.md S4b-5 (a)）。「…は失われます。」
 * 「切り替える」「やめる」。確かめの状態は ModeShell が持ち、出る側の画面は、これを描くだけ。
 */
export function ModeSwitchBand({
  target,
  loss,
  pauseFirst = false,
  focusRequest,
  ignoreRepeatClicks = false,
  onConfirm,
  onCancel,
}: ModeSwitchBandProps) {
  const t = useMessages();
  const name = modeLabel(target, t.mode.standard);
  const text =
    loss === 'disk'
      ? t.mode.switchLossDisk(name)
      : loss === 'files'
        ? t.mode.switchLossFiles(name)
        : loss === 'files-unknown'
          ? t.mode.switchLossUnknown(name)
          : t.mode.switchLossChangedSince(name);
  return (
    <div
      data-mode-switch={target}
      className="flex flex-wrap items-center rounded-lg border border-changed/60 bg-panel px-4 py-2"
    >
      <SwitchConfirm
        label={t.mode.switchLabel}
        text={pauseFirst ? t.mode.withPauseFirst(text) : text}
        openLabel={t.mode.switchConfirm}
        focusRequest={focusRequest}
        ignoreRepeatClicks={ignoreRepeatClicks}
        onOpen={onConfirm}
        onCancel={onCancel}
      />
    </div>
  );
}

interface SwitchConfirmProps {
  /** 確かめの部品の名前（読み上げ）。 */
  readonly label: string;
  readonly text: string;
  /** 進めるボタンの表示。 */
  readonly openLabel: string;
  /** 「やめる」へフォーカスを移す合図（`CpmBandConfirmProps.focusRequest`）。 */
  readonly focusRequest?: number | undefined;
  /** 続けて押したクリックを、進めるボタンで受けないか（`CpmBandConfirmProps.ignoreRepeatClicks`）。 */
  readonly ignoreRepeatClicks: boolean;
  readonly onOpen: () => void;
  readonly onCancel: () => void;
}

/**
 * モードを切り替える前の確認（文と、進めるボタン・「やめる」）。文は、確認の説明としてつなぐ
 * （`aria-describedby`）。確認の中にフォーカスがあるあいだは、Esc でやめる。
 */
function SwitchConfirm({
  label,
  text,
  openLabel,
  focusRequest,
  ignoreRepeatClicks,
  onOpen,
  onCancel,
}: SwitchConfirmProps) {
  const t = useMessages();
  const textId = useId();
  const cancelButton = useRef<HTMLButtonElement>(null);
  // 消えるものがある操作なので、Enter でそのまま進まないほう（「やめる」）へ移す。
  useEffect(() => {
    if (focusRequest !== undefined) {
      cancelButton.current?.focus();
    }
  }, [focusRequest]);
  return (
    <div
      role="alertdialog"
      aria-label={label}
      aria-describedby={textId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onCancel();
        }
      }}
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <span id={textId} className="text-changed">
        {text}
      </span>
      <button
        type="button"
        onClick={(event) => {
          if (!(ignoreRepeatClicks && isRepeatClick(event.detail))) {
            onOpen();
          }
        }}
        className="rounded border border-changed px-2 py-1 font-semibold text-changed hover:bg-changed/15"
      >
        {openLabel}
      </button>
      <button
        type="button"
        ref={cancelButton}
        onClick={onCancel}
        className="rounded border border-line px-2 py-1 text-ink hover:bg-raised"
      >
        {t.mode.cancel}
      </button>
    </div>
  );
}
