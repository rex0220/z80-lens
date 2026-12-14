// サンプルの選択: いまのソースがどのサンプルか、読み込むと編集が失われるか。
//
// サンプルそのもの（src/roms/）には依存せず、一覧を引数で受け取る。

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
 * 別のソースを読み込むと、利用者が書いた内容が失われるか。
 * 空のソースと、手を加えていないサンプルは、失われても困らないものとして扱う。
 */
export function wouldLoseEdits(samples: readonly SampleEntry[], source: string): boolean {
  return source.trim() !== '' && matchingSampleId(samples, source) === undefined;
}
