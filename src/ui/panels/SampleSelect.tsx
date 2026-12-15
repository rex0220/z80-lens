import { useState } from 'react';
import { PRESET_PROGRAMS } from '../../roms/presets';
import { useLang } from '../hooks/use-lang';
import { matchingSampleId, wouldLoseEdits } from '../model/sample-choice';
import type { Workbench, WorkbenchSnapshot } from '../model/workbench';

interface SampleSelectProps {
  readonly workbench: Workbench;
  readonly snapshot: WorkbenchSnapshot;
}

/**
 * サンプルの選択（サンプルと BASIC）。選ぶと、エディタに入れてアセンブルし、ボードに載せる。
 * 表示名と説明（ツールチップ）は、画面の言語で出す。ソースは言語によらず 1 つ。
 * 勧める速度があれば、読み込む前にその速度にする。
 * 利用者が書いた内容が失われるときだけ、読み込む前に確かめる。
 */
export function SampleSelect({ workbench, snapshot }: SampleSelectProps) {
  const [pendingId, setPendingId] = useState<string>();
  const { lang, messages: t } = useLang();
  const currentId = matchingSampleId(PRESET_PROGRAMS, snapshot.source) ?? '';
  const pending = PRESET_PROGRAMS.find((sample) => sample.id === pendingId);
  const current = PRESET_PROGRAMS.find((sample) => sample.id === currentId);

  const load = (id: string): void => {
    const sample = PRESET_PROGRAMS.find((candidate) => candidate.id === id);
    setPendingId(undefined);
    if (sample !== undefined) {
      if (sample.recommendedSpeedId !== undefined) {
        workbench.setSpeed(sample.recommendedSpeedId);
      }
      void workbench.loadSource(sample.source);
    }
  };

  const choose = (id: string): void => {
    if (id === '') {
      setPendingId(undefined);
    } else if (wouldLoseEdits(PRESET_PROGRAMS, snapshot.source)) {
      setPendingId(id);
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
          <option value="">{currentId === '' ? t.sampleSelect.edited : t.sampleSelect.choose}</option>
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
            onClick={() => setPendingId(undefined)}
            className="rounded border border-line px-2 py-1 text-ink hover:bg-raised"
          >
            {t.sampleSelect.cancel}
          </button>
        </div>
      )}
    </div>
  );
}
