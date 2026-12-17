// サンプルの選択: いまのソースがどのサンプルか、読み込むと編集が失われるか、読み込み方。
//
// サンプルそのもの（src/roms/）には依存せず、一覧を引数で受け取る。

import type { LoadOutcome, Workbench, WorkbenchSnapshot } from './workbench';

/** 選択に必要な、サンプルの最小限の情報。 */
export interface SampleEntry {
  readonly id: string;
  readonly source: string;
}

/** `source` が、手を加えていないサンプルそのものなら、その `id`。そうでなければ undefined。 */
export function matchingSampleId(
  samples: readonly SampleEntry[],
  source: string,
): string | undefined {
  return samples.find((sample) => sample.source === source)?.id;
}

/**
 * サンプルの選択に出すサンプルの `id`。Intel HEX が載っているあいだは、どのサンプルも選んでいない
 * （取っておいたエディタのソースがサンプルと同じでも、ボードに載っているのはそのサンプルでない。
 * docs/architecture.md S2c1-4 (e)）。
 */
export function shownSampleId(
  samples: readonly SampleEntry[],
  snapshot: Pick<WorkbenchSnapshot, 'source' | 'program'>,
): string | undefined {
  return snapshot.program?.kind === 'hex' ? undefined : matchingSampleId(samples, snapshot.source);
}

/**
 * 別のソースを読み込むと、利用者が書いた内容が失われるか。
 * 空のソースと、手を加えていないサンプルは、失われても困らないものとして扱う。
 */
export function wouldLoseEdits(samples: readonly SampleEntry[], source: string): boolean {
  return source.trim() !== '' && matchingSampleId(samples, source) === undefined;
}

/** 読み込みに必要な、サンプルの情報。 */
export interface LoadableSample extends SampleEntry {
  /** 勧める速度（`SPEED_SETTINGS` の `id`）。 */
  readonly recommendedSpeedId?: string | undefined;
}

/**
 * サンプルを読み込む。勧める速度があれば、読み込む前にその速度にする。
 * 一覧から選んだときと、URL の `sample` で開いたとき（docs/architecture.md S1-4 (a)）に使う。
 * プリセットの切り替えなので、載せられたら Watchpoint は消える（`Workbench.loadPreset`。S2a-5 (b)）。
 */
export function loadSample(
  workbench: Pick<Workbench, 'setSpeed' | 'loadPreset'>,
  sample: LoadableSample,
): Promise<LoadOutcome> {
  if (sample.recommendedSpeedId !== undefined) {
    workbench.setSpeed(sample.recommendedSpeedId);
  }
  return workbench.loadPreset(sample.source);
}
