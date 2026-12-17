import { PRESET_PROGRAMS } from '../../roms/presets';
import { useLang } from '../hooks/use-lang';
import { loadSample, shownSampleId, wouldLoseEdits } from '../model/sample-choice';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';

interface SampleSelectProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
  /**
   * 読み込む前に確かめているサンプルの `id`。無ければ undefined。App が持つ
   * （URL のソースの確かめと、一度に 1 つだけ出すため。docs/architecture.md S1-4 (g)）。
   */
  readonly pendingId: string | undefined;
  /** 確かめるサンプルを変える（undefined で閉じる）。 */
  readonly onPendingIdChange: (id: string | undefined) => void;
  /** 確かめを出すときと、サンプルを読み込むときに呼ぶ（URL のソースの確かめを閉じる）。 */
  readonly closeOtherConfirm: () => void;
  /** 画面（VRAM）を使うサンプルを読み込むときに呼ぶ（画面とキーのパネルを開く。docs/architecture.md S3a-4 (d)）。 */
  readonly onScreenSample?: (() => void) | undefined;
}

/**
 * サンプルの選択（サンプルと BASIC）。選ぶと、エディタに入れてアセンブルし、ボードに載せる。
 * 表示名と説明（ツールチップ）は、画面の言語で出す。ソースは言語によらず 1 つ。
 * 勧める速度があれば、読み込む前にその速度にする。画面を使うサンプルなら、画面とキーのパネルを開く。
 * 利用者が書いた内容が失われるときだけ、読み込む前に確かめる。
 * Intel HEX が載っているあいだは、どのサンプルも選んでいない（docs/architecture.md S2c1-4 (e)）。
 */
export function SampleSelect({
  workbench,
  snapshot,
  pendingId,
  onPendingIdChange,
  closeOtherConfirm,
  onScreenSample,
}: SampleSelectProps) {
  const { lang, messages: t } = useLang();
  const currentId = shownSampleId(PRESET_PROGRAMS, snapshot) ?? '';
  const emptyLabel =
    snapshot.program?.kind === 'hex'
      ? t.sampleSelect.hex
      : currentId === ''
        ? t.sampleSelect.edited
        : t.sampleSelect.choose;
  const pending = PRESET_PROGRAMS.find((sample) => sample.id === pendingId);
  const current = PRESET_PROGRAMS.find((sample) => sample.id === currentId);

  const load = (id: string): void => {
    const sample = PRESET_PROGRAMS.find((candidate) => candidate.id === id);
    onPendingIdChange(undefined);
    if (sample !== undefined) {
      closeOtherConfirm();
      void loadSample(workbench, sample);
      if (sample.usesScreen === true) {
        onScreenSample?.();
      }
    }
  };

  const choose = (id: string): void => {
    if (id === '') {
      onPendingIdChange(undefined);
    } else if (wouldLoseEdits(PRESET_PROGRAMS, snapshot.source)) {
      closeOtherConfirm();
      onPendingIdChange(id);
    } else {
      load(id);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <label className="flex items-center gap-2 text-sm text-muted">
        {t.sampleSelect.label}
        <select
          value={pendingId ?? currentId}
          onChange={(event) => choose(event.target.value)}
          title={current?.description[lang]}
          className="max-w-64 rounded border border-line bg-raised px-2 py-1.5 text-sm text-ink"
        >
          <option value="">{emptyLabel}</option>
          {PRESET_PROGRAMS.map((sample) => (
            <option key={sample.id} value={sample.id}>
              {sample.title[lang]}
            </option>
          ))}
        </select>
      </label>

      {pending === undefined ? null : (
        <div role="alertdialog" aria-label={t.sampleSelect.confirm} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-changed">{t.sampleSelect.willLose}</span>
          <button
            type="button"
            onClick={() => load(pending.id)}
            className="rounded border border-changed px-2 py-1 font-semibold text-changed hover:bg-changed/15"
          >
            {t.sampleSelect.load}
          </button>
          <button
            type="button"
            onClick={() => onPendingIdChange(undefined)}
            className="rounded border border-line px-2 py-1 text-ink hover:bg-raised"
          >
            {t.sampleSelect.cancel}
          </button>
        </div>
      )}
    </div>
  );
}
