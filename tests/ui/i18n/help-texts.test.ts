import { describe, expect, it } from 'vitest';
import { LANGS, MESSAGES } from '../../../src/ui/i18n';
import type { Lang } from '../../../src/ui/i18n';
import { HELP_TEXTS } from '../../../src/ui/i18n/help';
import { parseHelpText } from '../../../src/ui/model/help';
import type { HelpPart } from '../../../src/ui/model/help';
import { shapeOf, stringsByPath, stringsOf } from '../../helpers/dictionary-shape';

// 使い方の案内の文（docs/architecture.md HL-4・HL-5 (a)）。日英の形、印、画面の名前。
// 名前が、そのモードの画面に本当に出ているかは tests/ui/panels/help-names.test.tsx、
// 手順が動くことは tests/ui/model/help-steps.test.ts。

/** どちらの言語の画面でも、英語のまま出すボタン・パネルの名前（辞書に無い）。 */
const FIXED_NAMES: readonly string[] = [
  'Run',
  'Pause',
  'Step Back',
  'Step',
  'Reset',
  'Assemble',
  'LED',
  'CP/M',
  'LrexOS',
  'Export',
  'Import…',
];

/** 件数の付くウォッチポイントのボタンの、件数の前。 */
function watchpointsName(lang: Lang): string {
  return MESSAGES[lang].watchpointList.toggle('0', '16').replace(/\s*[（(].*$/, '');
}

/** その言語の画面の名前になりうる文。 */
function knownNames(lang: Lang): ReadonlySet<string> {
  return new Set([...stringsOf(MESSAGES[lang]), ...FIXED_NAMES, watchpointsName(lang)]);
}

/** 日本語の画面の名前に当たる、英語の画面の名前（辞書の同じ場所にある文。1 つとは限らない）。 */
function englishNames(name: string): ReadonlySet<string> {
  const english = stringsByPath(MESSAGES.en);
  const names = [...stringsByPath(MESSAGES.ja)].flatMap(([path, text]) => (text === name ? [english.get(path)!] : []));
  return new Set([
    ...names,
    ...(FIXED_NAMES.includes(name) ? [name] : []),
    ...(name === watchpointsName('ja') ? [watchpointsName('en')] : []),
  ]);
}

/** 日英の文で、対にならない `[名前]`（順は、言語で違ってよい）。 */
function unpairedNames(ja: string, en: string): string[] {
  const rest = partsOf('name', [en]);
  const alone = partsOf('name', [ja]).filter((name) => {
    const names = englishNames(name);
    const index = rest.findIndex((other) => names.has(other));
    if (index >= 0) {
      rest.splice(index, 1);
    }
    return index < 0;
  });
  return [...alone, ...rest];
}

function partsOf(kind: HelpPart['kind'], texts: readonly string[]): string[] {
  return texts.flatMap(parseHelpText).flatMap((part) => (part.kind === kind ? [part.text] : []));
}

/** `names` のうち、その言語の画面の名前でないもの。 */
function unknownNames(lang: Lang, texts: readonly string[]): string[] {
  const known = knownNames(lang);
  return partsOf('name', texts).filter((name) => !known.has(name));
}

/** 印として読めずに残った、印の文字のある文。 */
function brokenMarks(texts: readonly string[]): string[] {
  return texts.filter((text) => partsOf('text', [text]).some((part) => /[`[\]{}]/.test(part)));
}

describe('案内の文', () => {
  it('日英は、同じ形（タブ・節・行・手順の数）', () => {
    expect(shapeOf(HELP_TEXTS.ja)).toEqual(shapeOf(HELP_TEXTS.en));
    expect(shapeOf(HELP_TEXTS.en).length).toBeGreaterThan(100);
  });

  it.each(LANGS)('%s: 空の文と、前後の空白が無い', (lang) => {
    for (const text of stringsOf(HELP_TEXTS[lang])) {
      expect(text).not.toBe('');
      expect(text).toBe(text.trim());
    }
  });

  it.each(LANGS)('%s: 閉じていない印が無い', (lang) => {
    expect(brokenMarks(stringsOf(HELP_TEXTS[lang]))).toEqual([]);
  });

  it('訳し忘れが無い（日英で同じ文は、キーと、英語のままの名前だけの文）', () => {
    const english = stringsOf(HELP_TEXTS.en);
    const same = stringsOf(HELP_TEXTS.ja).filter((text, index) => text === english[index]);
    const translatable = same.filter((text) =>
      parseHelpText(text).some(
        (part) => (part.kind === 'text' && /[^\s+]/.test(part.text)) || (part.kind === 'name' && !FIXED_NAMES.includes(part.text)),
      ),
    );
    expect(translatable).toEqual([]);
    expect(same).toContain('{F9}');
  });

  it('英語の文に、日本語の文字が無い', () => {
    expect(stringsOf(HELP_TEXTS.en).filter((text) => /[\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]/.test(text))).toEqual([]);
  });

  it('打つ文字と画面に出る文字・キーは、日英で同じ並び（手順は 1 つずつ比べる）', () => {
    for (const mode of ['standard', 'cpm', 'lrexos'] as const) {
      HELP_TEXTS.ja.start.steps[mode].forEach((step, index) => {
        const other = HELP_TEXTS.en.start.steps[mode][index]!;
        for (const kind of ['code', 'key'] as const) {
          expect(partsOf(kind, [other.action])).toEqual(partsOf(kind, [step.action]));
          expect(partsOf(kind, [other.result])).toEqual(partsOf(kind, [step.result]));
        }
      });
    }
    // 手順のほかは、文の中の順が言語で違いうるので、そろえて比べる。
    for (const kind of ['code', 'key'] as const) {
      const [ja, en] = [HELP_TEXTS.ja, HELP_TEXTS.en].map((texts) => partsOf(kind, stringsOf(texts)).sort());
      expect(en).toEqual(ja);
    }
  });

  it.each(LANGS)('%s: [名前] は、どれも画面の辞書の文か、英語のままの名前', (lang) => {
    expect(partsOf('name', stringsOf(HELP_TEXTS[lang])).length).toBeGreaterThan(50);
    expect(unknownNames(lang, stringsOf(HELP_TEXTS[lang]))).toEqual([]);
  });

  it('[名前] は、日英で同じもの（英語だけ、ほかのボタンやパネルを指していない）', () => {
    const english = stringsByPath(HELP_TEXTS.en);
    for (const [path, text] of stringsByPath(HELP_TEXTS.ja)) {
      expect([path, unpairedNames(text, english.get(path)!)]).toEqual([path, []]);
    }
    // 比べ方の空振りを防ぐ。
    expect(unpairedNames('[メモリ] と [Step]', 'Press [Step] in [Memory]')).toEqual([]);
    expect(unpairedNames('[Step] を押す', 'Press [Reset]')).toEqual(['Step', 'Reset']);
    expect(unpairedNames('[メモリ]', '[Registers]')).toEqual(['メモリ', 'Registers']);
    expect(unpairedNames('[ウォッチポイント] と [Run]', '[Watchpoints]')).toEqual(['Run']);
  });

  it('比べ方は、違う名前・ほかの言語の名前・閉じていない印に気づく（空振りを防ぐ）', () => {
    expect(unknownNames('ja', ['[Stepp] と [逆アセンブラ] と [Memory] と [メモリ]'])).toEqual(['Stepp', '逆アセンブラ', 'Memory']);
    expect(unknownNames('en', ['[Memory], [Watchpoint] and [Watchpoints]'])).toEqual(['Watchpoint']);
    expect(brokenMarks(['[Step を押す', '`DIR と打つ', '{Enter を押す', '[Step] を押す', '`a[1]`'])).toEqual([
      '[Step を押す',
      '`DIR と打つ',
      '{Enter を押す',
    ]);
  });
});
