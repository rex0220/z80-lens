import { describe, expect, it } from 'vitest';
import { LANG_LABELS, LANG_NAMES, LANGS, MESSAGES, isLang, resolveLang } from '../../../src/ui/i18n';
import type { Messages } from '../../../src/ui/i18n';
import { en } from '../../../src/ui/i18n/en';
import { ja } from '../../../src/ui/i18n/ja';

// 画面の言語の辞書と、言語の決め方（docs/architecture.md S1-3）。

/**
 * 辞書の形: 葉ごとに「パス: 種類」を並べる。文は `string`、関数は引数の数つきで `function/n`。
 * 型の検査に加えて、実行時にも日英の形を比べる（`as` で型をごまかした辞書も見つける）。
 */
function shapeOf(value: unknown, path = ''): string[] {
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

/** 文の葉（関数は除く）。 */
function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(stringsOf);
  }
  return [];
}

describe('辞書', () => {
  it('日英の辞書は、同じ形（キーと、関数の引数の数）', () => {
    expect(shapeOf(ja)).toEqual(shapeOf(en));
    expect(shapeOf(en).length).toBeGreaterThan(0);
  });

  it('形の比べ方は、キーの抜け・余り・引数の数・種類の違いに気づく（比べ方の空振りを防ぐ）', () => {
    const base = { a: 'x', b: { c: (n: string) => n } };
    expect(shapeOf({ a: 'y', b: { c: (m: string) => m } })).toEqual(shapeOf(base));
    expect(shapeOf({ b: { c: (n: string) => n } })).not.toEqual(shapeOf(base));
    expect(shapeOf({ ...base, d: 'z' })).not.toEqual(shapeOf(base));
    expect(shapeOf({ a: 'x', b: { c: (n: string, m: string) => n + m } })).not.toEqual(shapeOf(base));
    expect(shapeOf({ a: () => 'x', b: { c: (n: string) => n } })).not.toEqual(shapeOf(base));
  });

  it('文は空でなく、前後に空白が無い', () => {
    for (const messages of [en, ja]) {
      for (const text of stringsOf(messages)) {
        expect(text).not.toBe('');
        expect(text).toBe(text.trim());
      }
    }
  });

  it('日英で同じ文のままの葉が無い（訳し忘れを見つける）', () => {
    const english = stringsOf(en);
    const japanese = stringsOf(ja);
    expect(japanese.filter((text, index) => text === english[index])).toEqual([]);
  });

  it('MESSAGES は、言語ごとの辞書を引ける', () => {
    expect(MESSAGES.en).toBe(en);
    expect(MESSAGES.ja).toBe(ja);
    expect(MESSAGES.ja.lang.switcher).toBe('表示の言語');
    expect(MESSAGES.en.lang.switcher).toBe('Display language');
  });

  it('キーが欠けた辞書と、余分なキーのある辞書は、型の誤りになる（npm run typecheck が見つける）', () => {
    // @ts-expect-error: lang.switcher が無い
    const missing: Messages = { lang: {} };
    const extra: Messages = {
      lang: {
        switcher: 'x',
        // @ts-expect-error: 辞書に無いキー
        other: 'y',
      },
    };
    expect(missing.lang).toEqual({});
    expect(extra.lang.switcher).toBe('x');
  });
});

describe('パネルの文（値の入れ方と、英語の単数・複数）', () => {
  it('英語の skipped は、1 文字のときだけ単数', () => {
    expect(en.terminal.skipped('1')).toBe(
      '1 non-ASCII character was not sent (the UART accepts only ASCII letters, digits and symbols).',
    );
    expect(en.terminal.skipped('2')).toMatch(/^2 non-ASCII characters were not sent /);
    expect(en.terminal.skipped('1,000')).toMatch(/^1,000 non-ASCII characters were not sent /);
    expect(ja.terminal.skipped('1,000')).toMatch(/^ASCII でない 1,000 文字は送りませんでした/);
  });

  it('値を入れる文は、渡した値をそのまま、決まった場所に入れる', () => {
    expect(en.ports.hexWithBinary('05', '0000 0101')).toBe('05 (0000 0101)');
    expect(ja.ports.hexWithBinary('05', '0000 0101')).toBe('05（0000 0101）');
    expect(en.sevenSegment.lastValue('13', 'FF')).toBe('Last value written to port 0x13: FF');
    expect(ja.sevenSegment.lastValue('13', 'FF')).toBe('ポート 0x13 に最後に書かれた値: FF');
    expect(en.sevenSegment.digit('2', 'off')).toBe('Digit 2 from the left: off');
    expect(ja.sevenSegment.digit('2', '消灯')).toBe('左から 2 桁目: 消灯');
    expect(en.registerPanel.changed('FF')).toBe('(changed; previous FF)');
    expect(en.registerPanel.previous('0000')).toBe('Previous: 0000');
    expect(en.registerPanel.signed('-1')).toBe('Signed: -1');
    expect(en.source.errors('3')).toBe('Assembly errors: 3 (the program on the board is unchanged)');
    expect(en.source.line('12')).toBe('Line 12');
    expect(en.memoryPanel.jumpTo('4000')).toBe('Go to 4000');
    expect(en.disassembly.breakpointFor('0004')).toBe('Breakpoint at 0x0004');
    expect(en.dip.switchLabel('7')).toBe('Switch 7');
  });
});

describe('切り替えのボタン', () => {
  it('JA、EN の順に並べ、表示と名前は言語によらない', () => {
    expect(LANGS).toEqual(['ja', 'en']);
    expect(LANGS.map((lang) => LANG_LABELS[lang])).toEqual(['JA', 'EN']);
    expect(LANGS.map((lang) => LANG_NAMES[lang])).toEqual(['日本語', 'English']);
  });
});

describe('言語の決め方（resolveLang）', () => {
  it.each([
    ['URL がいちばん強い', 'ja', 'en', 'en-US', 'ja'],
    ['URL がいちばん強い（英語）', 'en', 'ja', 'ja-JP', 'en'],
    ['URL が無ければ、覚えた言語', null, 'ja', 'en-US', 'ja'],
    ['URL が無ければ、覚えた言語（英語）', null, 'en', 'ja', 'en'],
    ['どちらも無ければ、ブラウザの言語', null, null, 'ja-JP', 'ja'],
    ['ブラウザの言語が ja だけ', undefined, undefined, 'ja', 'ja'],
    ['ブラウザの言語の大文字', null, null, 'JA-jp', 'ja'],
    ['ブラウザの言語が英語', null, null, 'en-US', 'en'],
    ['ブラウザの言語がほかの言語', null, null, 'fr-FR', 'en'],
    ['ja で始まるが別の言語（ジャマイカ・クレオール語）', null, null, 'jam', 'en'],
    ['何も無ければ英語', undefined, undefined, undefined, 'en'],
    ['空の文字列は無いものとして扱う', '', '', '', 'en'],
    ['使えない URL の値は飛ばす', 'fr', 'ja', 'en-US', 'ja'],
    ['URL の値は小文字だけ', 'JA', null, 'en-US', 'en'],
    ['地域つきの URL の値は使わない', 'ja-JP', null, 'en-US', 'en'],
    ['使えない覚えた値は飛ばす', null, 'de', 'ja-JP', 'ja'],
  ] as const)('%s', (_name, query, stored, navigatorLanguage, expected) => {
    expect(resolveLang(query, stored, navigatorLanguage)).toBe(expected);
  });

  it('isLang は en と ja だけ', () => {
    expect(['en', 'ja', 'EN', 'ja-JP', '', null, undefined, 1].map(isLang)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});
