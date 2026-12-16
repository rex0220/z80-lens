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
/** 色を取るユーティリティ（辺ごとの枠線、グラデーションの端、影の種類も）。 */
const COLOR_UTILITIES = [
  'bg', 'text', 'fill', 'stroke', 'border', 'border-[xytrblse]', 'ring', 'ring-offset', 'inset-ring', 'outline',
  'decoration', 'shadow', 'inset-shadow', 'text-shadow', 'drop-shadow', 'accent', 'caret', 'divide', 'placeholder',
  'from', 'via', 'to',
].join('|');
/** 前の色の名前（S2b-12 で `here` に変えた）。このファイルにそのまま書かないよう、組み立てる。 */
const OLD_NAME = ['cur', 'rent'].join('');

/** 画面のソース（.ts・.tsx・.css）。 */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.(tsx?|css)$/.test(entry.name))
    .map((entry) => `${entry.parentPath}/${entry.name}`);
}

/** ファイルの中で、`pattern` に合うところ（`ファイル: 合った文字列`）。 */
function findAll(pattern: RegExp): string[] {
  return sourceFiles(UI).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(pattern)].map((match) => `${file.slice(UI.length)}: ${match[0]}`),
  );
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
    expect(sourceFiles(UI).some((file) => file.endsWith('.css'))).toBe(true);
    expect(findAll(new RegExp(`\\b(?:${COLOR_UTILITIES})-${OLD_NAME}\\b`, 'g'))).toEqual([]);
  });

  it('CSS の変数で使う色（var(--color-…)・エディターの tint）は、theme.css にある名前だけ。前の名前は残っていない（S2b-12）', () => {
    const used = findAll(/--color-([\w-]+)/g);
    expect(used.length).toBeGreaterThan(names.length);
    expect(used.filter((entry) => !names.includes(entry.replace(/^.*--color-/, '')))).toEqual([]);
    expect(findAll(new RegExp(`--color-${OLD_NAME}\\b`, 'g'))).toEqual([]);
    // エディターの実行中の行（CodeMirror のテーマは、Tailwind のクラスでなく CSS の変数で色を取る）。
    const editor = readFileSync(`${UI}editor/theme.ts`, 'utf8');
    expect(editor).toContain("tint('--color-here', 16)");
    expect(editor).toContain('var(--color-here)');
  });

  it('色のクラスは、文字列をつないで組み立てない（上の 2 つの検査と Tailwind が、クラスの名前を見つけられないため）', () => {
    expect(findAll(new RegExp(`\\b(?:${COLOR_UTILITIES})-\\$\\{`, 'g'))).toEqual([]);
    expect(findAll(new RegExp(`['"\`](?:${COLOR_UTILITIES})-['"\`]\\s*\\+`, 'g'))).toEqual([]);
  });
});
