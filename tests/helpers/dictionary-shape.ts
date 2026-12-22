// 言語の辞書の形を比べる道具（tests/ui/i18n/ の messages.test.ts と help-texts.test.ts）。

/**
 * 辞書の形: 葉ごとに「パス: 種類」を並べる。文は `string`、関数は引数の数つきで `function/n`。
 * 型の検査に加えて、実行時にも日英の形を比べる（`as` で型をごまかした辞書も見つける）。
 */
export function shapeOf(value: unknown, path = ''): string[] {
  if (typeof value === 'string') {
    return [`${path}: string`];
  }
  if (typeof value === 'function') {
    return [`${path}: function/${value.length}`];
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([key, child]) => shapeOf(child, path === '' ? key : `${path}.${key}`));
  }
  return [`${path}: ${typeof value}`];
}

/** 文の葉（関数は除く）を、パスから引ける形にしたもの。 */
export function stringsByPath(value: unknown, path = ''): ReadonlyMap<string, string> {
  if (typeof value === 'string') {
    return new Map([[path, value]]);
  }
  if (typeof value === 'object' && value !== null) {
    return new Map(Object.entries(value).flatMap(([key, child]) => [...stringsByPath(child, `${path}.${key}`)]));
  }
  return new Map();
}

/** 文の葉（関数は除く）。 */
export function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(stringsOf);
  }
  return [];
}
