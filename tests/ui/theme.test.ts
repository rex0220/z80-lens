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

/**
 * クラスの名前の前と後ろの区切り: 英数字・`_`・`-` 以外（行の頭・空白・引用符・変種の `:`・`!`・`/` の不透明度など）。
 * 別の名前の一部（`-` でつながった名前の中）には当たらない。
 */
const BEFORE = '(?<![\\w-])';
const AFTER = '(?![\\w-])';

/** 前の名前の色のクラス（currentColor になる）。 */
const OLD_CLASS = new RegExp(`${BEFORE}(?:${COLOR_UTILITIES})-${OLD_NAME}${AFTER}`, 'g');
/** 前の名前の CSS の変数。 */
const OLD_VARIABLE = new RegExp(`--color-${OLD_NAME}${AFTER}`, 'g');
/**
 * 文字列をつないで組み立てる色のクラス: テンプレートの `${…}` と、色のユーティリティと `-` で終わる文字列（後ろに
 * `+`・`concat`・配列の `join('')` などで名前をつなぐ形。間の空白やコメントは問わない）。名前を `-` の前で分けて
 * 書く形（配列の `join('-')` など）は見ない（今は無い。ほかの文字列と見分けられない。S2b-12）。
 */
const COMPOSED_CLASSES = [
  new RegExp(`${BEFORE}(?:${COLOR_UTILITIES})-\\$\\{`, 'g'),
  new RegExp(`${BEFORE}(?:${COLOR_UTILITIES})-['"\`]`, 'g'),
];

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

/** `text` の中に、`patterns` のどれかに合うところがあるか。 */
function matches(patterns: readonly RegExp[], text: string): boolean {
  return patterns.some((pattern) => [...text.matchAll(pattern)].length > 0);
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
    expect(findAll(OLD_CLASS)).toEqual([]);
  });

  it('CSS の変数で使う色（var(--color-…)・エディターの tint）は、theme.css にある名前だけ。前の名前は残っていない（S2b-12）', () => {
    const used = findAll(/--color-([\w-]+)/g);
    expect(used.length).toBeGreaterThan(names.length);
    expect(used.filter((entry) => !names.includes(entry.replace(/^.*--color-/, '')))).toEqual([]);
    expect(findAll(OLD_VARIABLE)).toEqual([]);
    // エディターの実行中の行（CodeMirror のテーマは、Tailwind のクラスでなく CSS の変数で色を取る）。
    const editor = readFileSync(`${UI}editor/theme.ts`, 'utf8');
    expect(editor).toContain("tint('--color-here', 16)");
    expect(editor).toContain('var(--color-here)');
  });

  it('色のクラスは、文字列をつないで組み立てない（上の 2 つの検査と Tailwind が、クラスの名前を見つけられないため）', () => {
    expect(COMPOSED_CLASSES.flatMap((pattern) => findAll(pattern))).toEqual([]);
  });

  it('検査の正規表現は、見つけるべき形を見つけ、別の名前の一部には当たらない（S2b-12）', () => {
    const old = (utility: string): string => `${utility}-${OLD_NAME}`;
    // 辺の枠線のユーティリティも、組み立てる（そのまま書くと、画面で使っていないクラスを Tailwind が CSS に出す）。
    const topBorder = ['border', 't'].join('-');
    const found = [
      `'${old('text')}'`,
      `"font-mono ${old('bg')}"`,
      `hover:${old(topBorder)}`,
      `!${old('fill')}`,
      `${old('ring-offset')}/50`,
      `{${old('stroke')}}`,
    ];
    const notFound = [
      `${old('text')}-line`,
      `con${old('text')}`,
      `cm-${old('text')}`,
      `custom-${old('bg')}`,
      `cm-z80-${OLD_NAME}-line`,
      `aria-${OLD_NAME}`,
      'text-here',
    ];
    expect(found.filter((text) => !matches([OLD_CLASS], text))).toEqual([]);
    expect(notFound.filter((text) => matches([OLD_CLASS], text))).toEqual([]);

    expect(matches([OLD_VARIABLE], `var(--color-${OLD_NAME})`)).toBe(true);
    expect(matches([OLD_VARIABLE], `var(--color-${OLD_NAME}-line)`)).toBe(false);

    const composed = [
      "'text-' + tone",
      "'font-mono text-' + tone",
      '"hover:bg-" + tone',
      '`stroke-${tone}`',
      '`font-mono fill-${tone}`',
      `'${topBorder}-' + tone`,
      "'text-'+tone",
      "'text-'\n  + tone",
      "'text-' /* theme */ + tone",
      "'text-'.concat(tone)",
      "['fill-', tone].join('')",
    ];
    const notComposed = [
      "'font-mono ' + toneClass",
      "'context-' + name",
      "'cm-text-' + name",
      "'context-'.concat(name)",
      '`cm-text-${name}`',
      "'text-here ' + other",
    ];
    expect(composed.filter((text) => !matches(COMPOSED_CLASSES, text))).toEqual([]);
    expect(notComposed.filter((text) => matches(COMPOSED_CLASSES, text))).toEqual([]);
  });
});

/**
 * クラスの指定のテンプレートで、名前に `${…}` がじかに付いているところ（docs/architecture.md SU2-7 のステップ 3）。
 * Tailwind は、ソースを文字として読んで名前を拾うので、名前のすぐ後ろ（か、すぐ前）に `${…}` があると、
 * その名前を拾えず、CSS に出ない。条件で指定を足すときは、あいだに空白を置くか、指定を定数に分ける。
 */
const GLUED = [/[\w\])]\$\{/, /\$\{[^}`]*\}[\w[]/];
const CLASS_TEMPLATE = 'className={`';

/** `text` の中の、クラスの指定のテンプレートの行のうち、名前に `${…}` が付いているもの。 */
function gluedClasses(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => line.includes(CLASS_TEMPLATE))
    .map((line) => line.slice(line.indexOf(CLASS_TEMPLATE) + CLASS_TEMPLATE.length).trim())
    .filter((rest) => GLUED.some((pattern) => pattern.test(rest)));
}

describe('クラスの指定のテンプレート', () => {
  it('名前に、${…} をじかに付けない（Tailwind が拾えない）', () => {
    const found = sourceFiles(UI).flatMap((file) =>
      gluedClasses(readFileSync(file, 'utf8')).map((rest) => `${file.slice(UI.length)}: ${rest}`),
    );
    expect(found).toEqual([]);
  });

  it('調べ方: 付いている形は見つけ、空白で分けた形は見つけない', () => {
    const open = `<div ${CLASS_TEMPLATE}`;
    const glued = [
      `${open}box wide\${extra}\`}>`,
      `${open}box name-[x]\${extra}\`}>`,
      `${open}\${base}wide\`}>`,
      `${open}box \${on ? 'a' : 'b'}wide\`}>`,
    ];
    const apart = [
      `${open}box wide \${extra}\`}>`,
      `${open}\${base} wide\`}>`,
      `${open}\${base} \${on ? first : second}\`}>`,
      `${open}box \${on ? 'a' : 'b'} wide\`}>`,
      `const label = \`\${count}件\`;`,
    ];
    expect(glued.filter((line) => gluedClasses(line).length === 0)).toEqual([]);
    expect(apart.filter((line) => gluedClasses(line).length > 0)).toEqual([]);
  });
});
