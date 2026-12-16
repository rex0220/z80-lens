// theme.css の色の名前（docs/architecture.md P2-8.6）。
//
// Tailwind は、色の名前が組み込みの言葉（`current` など）と同じだと、その名前の文字や塗りのクラスを組み込みの方
// （`currentColor`）にする。テーマの色が出ないので、そういう名前を使わない（S2b-12）。
// （このファイルにクラスの名前をそのまま書くと、Tailwind が拾って CSS に出すので、書かない。）

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const UI = fileURLToPath(new URL('../../src/ui/', import.meta.url));
/** Tailwind の色のユーティリティが、テーマより先に使う言葉。 */
const KEYWORDS = ['inherit', 'current', 'transparent', 'black', 'white'];
const COLOR_UTILITIES = 'bg|text|fill|stroke|border|ring|outline|decoration|shadow|accent|caret|divide';

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map((entry) => `${entry.parentPath}/${entry.name}`);
}

describe('theme.css の色の名前', () => {
  const css = readFileSync(`${UI}theme.css`, 'utf8');
  const names = [...css.matchAll(/--color-([\w-]+):/g)].map((match) => match[1]);

  it('Tailwind の組み込みの言葉と同じ名前を使わない', () => {
    expect(names.length).toBeGreaterThan(20);
    expect(names.filter((name) => name !== undefined && KEYWORDS.includes(name))).toEqual([]);
  });

  it('実行中の位置の色（here）がある', () => {
    expect(css).toMatch(/--color-here: #f1fa8c;/);
  });

  it('画面のクラスは、currentColor の色（文字・塗りなどの current）を使わない（テーマの色のつもりで書きやすいため）', () => {
    const pattern = new RegExp(`\\b(?:${COLOR_UTILITIES})-current\\b`, 'g');
    const found = sourceFiles(UI).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(pattern)].map((match) => `${file.slice(UI.length)}: ${match[0]}`),
    );
    expect(found).toEqual([]);
  });
});
