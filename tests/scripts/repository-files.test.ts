import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PORT_DISK_COMMAND, PORT_DISK_DATA, PORT_DISK_DRIVE, PORT_DISK_SECTOR, PORT_DISK_TRACK, PORT_UART_DATA, PORT_UART_STATUS } from '../../src/core';
import { DISK_IMAGE_SIZE, DISK_RECORD_SIZE, DISK_SECTORS_PER_TRACK, DISK_TRACKS } from '../../src/disk';
import { CPM_PARTS } from '../../src/roms/cpm';
import { PRESET_PROGRAMS } from '../../src/roms/presets';
import { SAMPLE_PROGRAMS } from '../../src/roms/samples';
import type { Lang } from '../../src/ui/i18n';
import { HELP_TEXTS } from '../../src/ui/i18n/help';
import { COM_EXTENSION, DEFAULT_COM_NAME } from '../../src/ui/model/com-image';
import { LREXOS_MANUAL_VERSION, helpLinks, parseHelpText } from '../../src/ui/model/help';
import { MODE_PARAM } from '../../src/ui/url-mode';
import { INITIAL_DISK_NAMES } from '../helpers/initial-disk';
import { codeBlocks, inlineCode, keys, links, sections, tableRows } from '../helpers/markdown';
import { OS_BASE, TPA } from '../os/machine';

// ルートの README（英語・日本語）、LICENSE、package.json（docs/architecture.md S1-5 (a)〜(c)）。
// 文の中身は比べない。日英で並びと、コード・キー・リンクが揃っていること、書いた名前が実在することを確かめる。

function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

interface PackageJson {
  readonly version?: unknown;
  readonly description?: unknown;
  readonly private?: unknown;
  readonly license?: unknown;
  readonly homepage?: unknown;
  readonly repository?: { readonly type?: unknown; readonly url?: unknown };
  readonly scripts: Readonly<Record<string, string>>;
  readonly engines?: { readonly node?: unknown };
}

const README_EN = read('README.md');
const README_JA = read('README.ja.md');
const READMES = [
  ['README.md', README_EN],
  ['README.ja.md', README_JA],
] as const;
const PACKAGE = JSON.parse(read('package.json')) as PackageJson;
const DEMO_URL = 'https://rex0220.github.io/z80-lens/';
const CROSS_LINKS = '[English](./README.md) | [日本語](./README.ja.md)';

describe('README の日英', () => {
  it.each(READMES)('%s の 1 行目は、2 つの README へのリンク', (_name, text) => {
    expect(text.split('\n')[0]).toBe(CROSS_LINKS);
  });

  it('見出しの数と、節ごとの表の行の数が同じ', () => {
    const en = sections(README_EN);
    const ja = sections(README_JA);
    expect(ja.length).toBe(en.length);
    expect(en.length).toBeGreaterThanOrEqual(6);
    expect(ja.map(tableRows)).toEqual(en.map(tableRows));
  });

  it('コードのブロックが同じ（説明のコメントを除く）', () => {
    expect(codeBlocks(README_EN).length).toBeGreaterThan(0);
    expect(codeBlocks(README_JA)).toEqual(codeBlocks(README_EN));
  });

  it('`...` で書いたもの（ポート・番地・名前など）が同じ', () => {
    expect(inlineCode(README_JA)).toEqual(inlineCode(README_EN));
  });

  it('キーの並びが同じ', () => {
    expect(keys(README_EN).length).toBeGreaterThan(0);
    expect(keys(README_JA)).toEqual(keys(README_EN));
  });

  it('リンク先が同じ', () => {
    expect(links(README_JA)).toEqual(links(README_EN));
  });
});

describe('使い方の案内と README（docs/architecture.md HL-5 (c)）', () => {
  /** 案内の文を、README の書き方にする。 */
  const markdownOf = (text: string): string =>
    parseHelpText(text)
      .map(({ kind, text: part }) => {
        switch (kind) {
          case 'name':
            return `**${part}**`;
          case 'code':
            return `\`${part}\``;
          case 'key':
            return `<kbd>${part}</kbd>`;
          case 'text':
            return part;
        }
      })
      .join('');

  it.each([
    ['en', README_EN, 'Keyboard shortcuts'],
    ['ja', README_JA, 'キーボードの操作'],
  ] as const)('%s: 「キー操作」の表は、README の表と、行の順も文も同じ', (lang: Lang, text, heading) => {
    const section = sections(text).find((each) => each.startsWith(`${heading}\n`)) ?? '';
    const [header, , ...rows] = section.split('\n').filter((line) => line.startsWith('|'));
    const { columns, rows: keyRows } = HELP_TEXTS[lang].keys;
    const lineOf = ({ where, key, action }: typeof columns): string => `| ${[where, key, action].map(markdownOf).join(' | ')} |`;
    expect(rows.length).toBeGreaterThan(10);
    expect(keyRows.map(lineOf)).toEqual(rows);
    expect(lineOf(columns)).toBe(header);
  });

  it.each([
    ['en', README_EN, 'Features', '- **Built-in help**: `?` '],
    ['ja', README_JA, '特徴', '- **使い方の案内**: ヘッダーの右端の `?` で'],
  ] as const)('%s: 「特徴」に、`?` の説明がある（要件の「使い方の案内」の 6）', (_lang, text, heading, start) => {
    const section = sections(text).find((each) => each.startsWith(`${heading}\n`)) ?? '';
    expect(section.split('\n').filter((line) => line.startsWith(start))).toHaveLength(1);
  });

  it('LrexOS の操作マニュアルのリンクは、取り込んでいる版のタグを指す', () => {
    const manifest = JSON.parse(read('os/lrexos/manifest.json')) as { readonly version?: unknown };
    expect(LREXOS_MANUAL_VERSION).toBe(manifest.version);
    expect(helpLinks('ja', 'lrexos').at(-1)?.url).toContain(`/blob/v${LREXOS_MANUAL_VERSION}/`);
  });

  it.each([
    ['en', 'README.md'],
    ['ja', 'README.ja.md'],
  ] as const)('%s: README のリンクは、その言語の README', (lang, name) => {
    const { url } = PACKAGE.repository ?? {};
    const repository = String(url).replace(/^git\+/, '').replace(/\.git$/, '');
    expect(helpLinks(lang, 'standard')).toEqual([{ label: 'readme', url: `${repository}/blob/main/${name}` }]);
  });
});

describe('README に書いた名前', () => {
  it.each(READMES)('%s のデモの URL は package.json の homepage', (_name, text) => {
    expect(PACKAGE.homepage).toBe(DEMO_URL);
    expect(text).toContain(`<${DEMO_URL}>`);
  });

  it.each(READMES)('%s の Node.js の版は、package.json の engines と同じ（22 系の 22.12.0 以降、または 24.0.0 以降）', (_name, text) => {
    expect(PACKAGE.engines?.node).toBe('^22.12.0 || >=24.0.0');
    expect(text).toMatch(/Node\.js 22\.x from 22\.12\.0, or 24\.0\.0 or later|Node\.js 22 系の 22\.12\.0 以降、または 24\.0\.0 以降/);
  });

  it.each(READMES)('%s の npm run は、どれも package.json にある（`--silent` などの印は飛ばす）', (_name, text) => {
    const used = [...text.matchAll(/npm run (?:--[\w-]+ )*([\w:-]+)/g)].map(([, script]) => script ?? '');
    expect(used).toContain('mcp');
    expect(used.length).toBeGreaterThan(0);
    for (const script of used) {
      expect(PACKAGE.scripts, script).toHaveProperty([script]);
    }
  });

  it.each(READMES)('%s の ?sample= の id は、プリセットにある', (_name, text) => {
    const ids = [...text.matchAll(/\?sample=([\w-]+)/g)].map(([, id]) => id ?? '');
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(PRESET_PROGRAMS.map((preset) => preset.id)).toContain(id);
    }
  });

  it('サンプルの数は、今の一覧の数', () => {
    expect(README_EN).toContain(`${SAMPLE_PROGRAMS.length} small programs`);
    expect(README_JA).toContain(`小さなプログラム ${SAMPLE_PROGRAMS.length} 本`);
  });

  it.each(READMES)('%s のライセンスの節に、3 つの区分と同梱ライブラリのファイル', (_name, text) => {
    const license = sections(text).at(-1) ?? '';
    for (const part of ['LICENSE', 'src/roms/basic/', 'tests/fixtures/zexdoc/', 'dist/third-party-licenses.md']) {
      expect(license).toContain(part);
    }
    expect(license).toContain('@COPYLEFT ALL WRONGS RESERVED');
    expect(license).toContain('Copyright (c) 2017 Martin Malý');
  });
});

describe('README の CP/M モード（docs/architecture.md S3b-11 のステップ 8）', () => {
  const hex = (value: number, digits: number): string => `\`0x${value.toString(16).toUpperCase().padStart(digits, '0')}\``;
  const cpmSection = (text: string): string => sections(text).find((section) => /^CP\/M (mode|モード)\n/.test(section)) ?? '';

  it.each(READMES)('%s に、CP/M モードの節と、URL の mode', (_name, text) => {
    expect(cpmSection(text)).not.toBe('');
    expect(MODE_PARAM).toBe('mode');
    expect(text).toContain(`| \`${MODE_PARAM}\` | \`?${MODE_PARAM}=cpm\` |`);
    expect(cpmSection(text)).toContain(`\`?${MODE_PARAM}=cpm\``);
  });

  it.each(READMES)('%s の番地とポートは、ボードと OS の定数', (_name, text) => {
    const rows = cpmSection(text)
      .split('\n')
      .filter((line) => line.startsWith('| ') && !line.startsWith('| :'));
    expect(rows).toHaveLength(5);
    expect([...(rows[1] ?? '').matchAll(/`[^`]+`/g)].map(([code]) => code)).toEqual(['`0x0000`', '`0xFFFF`', hex(TPA, 4), hex(OS_BASE, 4)]);
    expect([...(rows[2] ?? '').matchAll(/`[^`]+`/g)].map(([code]) => code)).toEqual([PORT_UART_DATA, PORT_UART_STATUS].map((port) => hex(port, 2)));
    expect([...(rows[3] ?? '').matchAll(/`[^`]+`/g)].map(([code]) => code)).toEqual(
      [PORT_DISK_DRIVE, PORT_DISK_TRACK, PORT_DISK_SECTOR, PORT_DISK_COMMAND, PORT_DISK_DATA].map((port) => hex(port, 2)),
    );
    expect(cpmSection(text)).toContain(hex(PORT_DISK_DATA, 2));
  });

  it.each(READMES)('%s に書いた初期ディスクのファイルは、部品のファイル', (_name, text) => {
    const names = [...CPM_PARTS.programs, ...CPM_PARTS.texts, ...CPM_PARTS.sources].map(({ name }) => name);
    expect(names.sort()).toEqual(INITIAL_DISK_NAMES);
    for (const name of names) {
      expect(inlineCode(cpmSection(text))).toContain(name);
    }
    // 部品に無いファイルを、初期ディスクにあるものとして書いていない（ファイルの名前だけを `...` で書いたもの）。
    // 初期ディスクの中身を書いているのは、「コマンド」の項目。そこにあるファイルの名前は、部品のファイルだけ。
    const isFileName = (code: string): boolean => /^[A-Z0-9]{1,8}\.[A-Z0-9]{1,3}$/.test(code);
    const items = cpmSection(text).split('\n');
    const commands = items.filter((line) => /^- \*\*(Commands|コマンド)\*\*/.test(line));
    expect(commands).toHaveLength(1);
    expect([...new Set(inlineCode(commands[0] ?? '').filter(isFileName))].sort()).toEqual(names);
    // エディタから送るプログラムの名前（Stage 3c。初めの名前の `PROG.COM`）は、初期ディスクのものではない。
    // 「エディタで書く」の項目にだけ出る。節のほかのところに、部品に無いファイルの名前は無い。
    const sent = `${DEFAULT_COM_NAME}.${COM_EXTENSION}`;
    expect(sent).toBe('PROG.COM');
    const sending = items.filter((line) => /^- \*\*(Write a CP\/M program in the editor|CP\/M のプログラムを、エディタで書く)\*\*/.test(line));
    expect(sending).toHaveLength(1);
    expect(inlineCode(sending[0] ?? '')).toContain(sent);
    for (const line of items) {
      const unknown = inlineCode(line).filter((code) => isFileName(code) && !names.includes(code));
      expect([...new Set(unknown)], line.slice(0, 40)).toEqual(line === sending[0] ? [sent] : []);
    }
  });

  it('ディスクのイメージの大きさは、src/disk の定数', () => {
    const size = DISK_IMAGE_SIZE.toLocaleString('en-US');
    expect(cpmSection(README_EN)).toContain(`${size} bytes: ${DISK_TRACKS} tracks of ${DISK_SECTORS_PER_TRACK} sectors of ${DISK_RECORD_SIZE} bytes`);
    expect(cpmSection(README_JA)).toContain(`${size} バイトで、${DISK_TRACKS} トラック × ${DISK_SECTORS_PER_TRACK} セクタ × ${DISK_RECORD_SIZE} バイト`);
  });

  it.each(READMES)('%s のライセンスの節に、OS の行', (_name, text) => {
    const license = sections(text).at(-1) ?? '';
    expect(license).toMatch(/\| Z80 Lens DOS .*`os\/cpm\/`.* \| .*MIT/);
  });
});

describe('LICENSE と package.json', () => {
  it('LICENSE は MIT で、著作権者は 2026 rex0220', () => {
    const lines = read('LICENSE').split('\n');
    expect(lines[0]).toBe('MIT License');
    expect(lines).toContain('Copyright (c) 2026 rex0220');
  });

  it('package.json: MIT、npm には出さない、英語の説明、リポジトリ', () => {
    expect(PACKAGE.license).toBe('MIT');
    expect(PACKAGE.private).toBe(true);
    expect(PACKAGE.description).toMatch(/^[\x20-\x7E]+$/);
    expect(PACKAGE.repository).toEqual({ type: 'git', url: 'git+https://github.com/rex0220/z80-lens.git' });
  });

  it('版は 2.2.2（NA-5。2.2.1 は AN-6、2.2.0 は S4b-42、2.1.0 は HL-10、2.0.0 は S4b-41、1.11.0 は SC-9、1.10.0 は SU3-9、1.9.0 は SU2-9、1.8.0 は SU1-12、1.7.0 は S3c-15、1.6.0 は S3b-15、1.5.0 は S3a-13、1.4.0 は S2c2-13、1.3.0 は S2c1-13、1.2.1 は S2b-15、1.2.0 は S2b-13、1.1.0 は S2a-14、1.0.0 は S1-6 (e)）', () => {
    expect(PACKAGE.version).toBe('2.2.2');
  });

  it('package-lock.json のルートも MIT で、版が同じ', () => {
    const lock = JSON.parse(read('package-lock.json')) as {
      readonly version?: unknown;
      readonly packages: Readonly<Record<string, { readonly license?: unknown; readonly version?: unknown }>>;
    };
    expect(lock.packages['']?.license).toBe('MIT');
    expect(lock.version).toBe(PACKAGE.version);
    expect(lock.packages['']?.version).toBe(PACKAGE.version);
  });

  it('デモの URL のパスは、GitHub Pages に置くときの base と同じ', () => {
    expect(new URL(DEMO_URL).pathname).toBe('/z80-lens/');
    for (const [, text] of READMES) {
      expect(text).toContain('VITE_BASE_PATH=/z80-lens/');
    }
  });
});
