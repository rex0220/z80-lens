import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import {
  KEY_A,
  KEY_B,
  KEY_C,
  KEY_D,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_UP,
  PORT_DIP_SWITCH,
  PORT_KEY_INPUT,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  SCREEN_BYTES_PER_ROW,
  SCREEN_HEIGHT,
  SCREEN_SIZE,
  SCREEN_START,
  SCREEN_WIDTH,
  STANDARD_MEMORY_MAP,
  UART_CONTROL_CLEAR_BREAK,
  UART_CONTROL_CLEAR_RX,
  UART_CONTROL_RX_INTERRUPT_ENABLE,
  UART_STATUS_BREAK,
  UART_STATUS_RX_READY,
  UART_STATUS_TX_READY,
} from '../../src/core';
import { extractModuleSpecifiers, isRelativeImportInside, listImports } from '../helpers/import-scan';
import { codeBlocks, inlineCode, links, sections, tableRows } from '../helpers/markdown';

// SDCC の BSP のファイル（bsp/sdcc/。docs/architecture.md S2c1-6）: ボードの定義がボードの実装と合うこと、
// ライセンスの行、ビルドの設定、README の日英、サイトの側から読まないこと。

const BSP_DIR = fileURLToPath(new URL('../../bsp', import.meta.url));
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));
const SDCC_DIR = fileURLToPath(new URL('../../bsp/sdcc', import.meta.url));

function read(path: string): string {
  return readFileSync(new URL(`../../bsp/sdcc/${path}`, import.meta.url), 'utf8');
}

const HEADER = read('z80lens.h');

/** ヘッダの `__sfr __at 0xNN NAME;` の値。 */
function sfr(name: string): number | undefined {
  const match = new RegExp(`__sfr __at (0x[0-9A-Fa-f]+) ${name};`).exec(HEADER);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** ヘッダの `#define NAME 0xNN` の値。 */
function define(name: string): number | undefined {
  const match = new RegExp(`#define ${name} (0x[0-9A-Fa-f]+)`).exec(HEADER);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** ヘッダの `#define NAME 数` の値（16 進か 10 進。行の終わりまでが数だけのもの）。 */
function defineNumber(name: string): number | undefined {
  const match = new RegExp(`^#define ${name} (0x[0-9A-Fa-f]+|[0-9]+)$`, 'm').exec(HEADER);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

describe('z80lens.h はボードと合う', () => {
  it('ポート', () => {
    expect(sfr('UART_DATA')).toBe(PORT_UART_DATA);
    expect(sfr('UART_STATUS')).toBe(PORT_UART_STATUS);
    expect(sfr('LED_PORT')).toBe(PORT_LED);
    expect(sfr('DIP_PORT')).toBe(PORT_DIP_SWITCH);
    expect([0, 1, 2, 3].map((digit) => sfr(`SEG${digit}_PORT`))).toEqual(
      [0, 1, 2, 3].map((digit) => PORT_SEVEN_SEGMENT_BASE + digit),
    );
    expect(sfr('KEY_PORT')).toBe(PORT_KEY_INPUT);
  });

  it('キーのビット（docs/architecture.md S3a-7）', () => {
    expect(['UP', 'DOWN', 'LEFT', 'RIGHT', 'A', 'B', 'C', 'D'].map((name) => define(`KEY_${name}`))).toEqual([
      KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_A, KEY_B, KEY_C, KEY_D,
    ]);
    expect(HEADER).toContain('#define key_read() (KEY_PORT)');
  });

  it('画面（VRAM）の定数と、関数の宣言', () => {
    expect(defineNumber('VRAM_START')).toBe(SCREEN_START);
    expect(defineNumber('VRAM_WIDTH')).toBe(SCREEN_WIDTH);
    expect(defineNumber('VRAM_HEIGHT')).toBe(SCREEN_HEIGHT);
    expect(defineNumber('VRAM_BYTES_PER_ROW')).toBe(SCREEN_BYTES_PER_ROW);
    expect(defineNumber('VRAM_SIZE')).toBe(SCREEN_SIZE);
    expect(HEADER).toContain('#define VRAM ((unsigned char *)VRAM_START)');
    expect(HEADER).toContain('void vram_clear(void);');
    expect(HEADER).toContain('void vram_plot(unsigned char x, unsigned char y, unsigned char on);');
  });

  it('UART のステータスと制御のビット', () => {
    expect(define('UART_RX_READY')).toBe(UART_STATUS_RX_READY);
    expect(define('UART_TX_READY')).toBe(UART_STATUS_TX_READY);
    expect(define('UART_BREAK')).toBe(UART_STATUS_BREAK);
    expect(define('UART_CLEAR_RX')).toBe(UART_CONTROL_CLEAR_RX);
    expect(define('UART_CLEAR_BREAK')).toBe(UART_CONTROL_CLEAR_BREAK);
    expect(define('UART_RX_INTERRUPT')).toBe(UART_CONTROL_RX_INTERRUPT_ENABLE);
  });

  it('7 セグの 16 進の形は、a〜g のビットの決まり（bit0=a ... bit6=g）どおり', () => {
    const table = /SEG_HEX\[16\] = \{([\s\S]*?)\};/.exec(read('z80lens.c'))?.[1] ?? '';
    const values = [...table.matchAll(/0x([0-9A-F]{2}),/g)].map(([, hex]) => Number.parseInt(hex ?? '', 16));
    // 数字ごとに点く線分（7 セグの決まった形）。
    const lit = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg', 'abcefg', 'cdefg', 'adef', 'bcdeg', 'adefg', 'aefg'];
    expect(values).toEqual(lit.map((segments) => [...segments].reduce((bits, segment) => bits | (1 << (segment.charCodeAt(0) - 0x61)), 0)));
  });
});

describe('ビルドの設定', () => {
  it('Makefile: 起動コードを自前にし、ライブラリを使わず、コードは ROM の 0x0100、変数は RAM の先頭から', () => {
    const makefile = read('Makefile');
    const ldflags = /^LDFLAGS := (.*)$/m.exec(makefile)?.[1] ?? '';
    expect(ldflags.split(/\s+/)).toEqual(['-mz80', '--no-std-crt0', '--nostdlib', '--code-loc', '0x0100', '--data-loc', '0x4000']);
    const ram = STANDARD_MEMORY_MAP.find((region) => region.kind === 'ram');
    expect(ram?.start).toBe(0x4000);
    // 起動コードを、リンクの先頭に渡す。
    expect(makefile).toContain('-o $@ crt0.rel z80lens.rel $(VRAM_REL) examples/$*.rel');
  });

  it('Makefile: 画面の関数（z80lens_vram.rel）は、画面を使うサンプルだけにリンクする（ほかの .ihx を変えない。S3a-7）', () => {
    const makefile = read('Makefile');
    expect(/^EXAMPLES := (.*)$/m.exec(makefile)?.[1]?.split(/\s+/)).toEqual([
      'examples/hello.ihx',
      'examples/counter.ihx',
      'examples/sketch.ihx',
    ]);
    expect(/^VRAM_EXAMPLES := (.*)$/m.exec(makefile)?.[1]?.split(/\s+/)).toEqual(['examples/sketch.ihx']);
    // VRAM_REL は、VRAM_EXAMPLES のリンクのときだけ値を持つ（ほかでは空）。
    expect(makefile).toContain('\n$(VRAM_EXAMPLES): VRAM_REL := z80lens_vram.rel\n$(VRAM_EXAMPLES): z80lens_vram.rel\n');
    expect(makefile.match(/VRAM_REL\b/g)).toHaveLength(2);
    expect(makefile).toContain('\nz80lens_vram.rel: z80lens_vram.c z80lens.h\n\t$(SDCC) $(CFLAGS) -c $< -o $@\n');
    // 画面の関数は、z80lens.c に入れない（入れると、hello.ihx・counter.ihx が変わる）。
    expect(read('z80lens.c')).not.toMatch(/vram|VRAM/);
    expect(read('z80lens_vram.c')).toMatch(/^void vram_clear\(void\)$/m);
    expect(read('z80lens_vram.c')).toMatch(/^void vram_plot\(unsigned char x, unsigned char y, unsigned char on\)$/m);
  });

  it('起動コード: 0x0000 から、割り込みを禁じ、スタックを RAM の終わりに置き、main の後は DI と HALT', () => {
    const crt0 = read('crt0.s');
    const start = /\.org\s+0x0000\n([\s\S]*?)\n\s*;; 領域の並び/.exec(crt0)?.[1] ?? '';
    const instructions = start
      .split('\n')
      .map((line) => line.replace(/;.*$/, '').trim())
      .filter((line) => line !== '' && !line.endsWith(':'));
    expect(instructions).toEqual(['di', 'ld\tsp, #0x0000', 'call\tgsinit', 'call\t_main', 'di', 'halt', 'jr\tstop']);
  });

  it('ビルド済みの .ihx は、リポジトリに入れる（.gitignore で外さない）', () => {
    const ignored = read('.gitignore')
      .split('\n')
      .filter((line) => line !== '' && !line.startsWith('#'));
    expect(ignored).not.toContain('*.ihx');
    expect(ignored).toEqual(expect.arrayContaining(['*.rel', '*.lst', '*.sym', '*.asm', '*.map', '*.noi', '*.lk']));
    // サンプルの記号の一覧は入れる（tests/bsp/functions.test.ts が、関数の番地を名前で読む）。*.noi の後で戻す。
    expect(ignored.indexOf('!examples/hello.noi')).toBeGreaterThan(ignored.indexOf('*.noi'));
    expect(ignored.indexOf('!examples/counter.noi')).toBeGreaterThan(ignored.indexOf('*.noi'));
    expect(ignored.indexOf('!examples/sketch.noi')).toBeGreaterThan(ignored.indexOf('*.noi'));
  });

  /**
   * 一時のフォルダーに Makefile と examples/ を作り、`files` の空のファイル（`/` で終わる名前はフォルダー）を置いて、
   * make clean を走らせる（SDCC は呼ばない）。終わりの値と、残ったファイル（フォルダーは `/` で終わる名前）を返す。
   */
  function makeClean(files: readonly string[]): { readonly status: number | null; readonly left: string[] } {
    const directory = mkdtempSync(join(tmpdir(), 'z80lens-clean-'));
    try {
      mkdirSync(join(directory, 'examples'));
      copyFileSync(join(SDCC_DIR, 'Makefile'), join(directory, 'Makefile'));
      for (const name of files) {
        if (name.endsWith('/')) {
          mkdirSync(join(directory, name));
        } else {
          writeFileSync(join(directory, name), '');
        }
      }
      const result = spawnSync('make', ['clean'], { cwd: directory, encoding: 'utf8' });
      // make を起動できなかったときは、その誤りを出す。
      if (result.error !== undefined) {
        throw result.error;
      }
      const left = readdirSync(directory, { recursive: true, encoding: 'utf8' })
        .map((path) => (statSync(join(directory, path)).isDirectory() ? `${path}/` : path).split('\\').join('/'))
        .filter((path) => path !== 'examples/')
        .sort();
      return { status: result.status, left };
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  it('make clean は、途中のファイルと C から作ったアセンブリだけを消す（名前に空白があっても。S2c1-12）', () => {
    const kept = [
      'crt0.s', 'z80lens.c', 'z80lens.h', 'z80lens_vram.c', 'check-rom.awk',
      'examples/hello.c', 'examples/hello.ihx', 'examples/hello.noi', 'examples/counter.noi', 'examples/sketch.noi',
      'examples/mine.c', 'examples/mine.ihx',
      // 手で書いたアセンブリ（同じ名前の .c が無い）と、名前の一部が .s で終わる C。
      'examples/hand.s', 'examples/hand.asm', 'examples/hand.s copy.c',
    ];
    const removed = [
      'crt0.rel', 'crt0.lst', 'crt0.sym', 'crt0.rst', 'z80lens.rel', 'z80lens.asm', 'z80lens_vram.rel', 'z80lens_vram.asm',
      'z80lens_vram.lst', 'z80lens_vram.sym',
      'examples/hello.rel', 'examples/hello.asm', 'examples/hello.lst', 'examples/hello.sym', 'examples/hello.rst',
      'examples/hello.map', 'examples/hello.lk', 'examples/hello.mem', 'examples/hello.cdb', 'examples/hello.adb',
      'examples/mine.asm', 'examples/mine.noi', 'examples/hand.s copy.asm', 'examples/my notes.noi', 'examples/a b.rel',
    ];
    expect(makeClean([...kept, ...removed])).toEqual({ status: 0, left: ['Makefile', ...kept].sort() });
  });

  it('make clean は、- で始まる名前も消す（rm のオプションとして読まない。2 回目の再レビューの Minor-3）', () => {
    const kept = ['-hand.s', 'examples/-mine.c'];
    const removed = ['-broken.rel', '-x.lst', 'examples/-mine.asm', 'examples/-mine.rel', 'examples/-mine.noi'];
    expect(makeClean([...kept, ...removed])).toEqual({ status: 0, left: ['Makefile', ...kept].sort() });
  });

  it('make clean は、名前の中の glob の文字・引用符・改行を、名前の一部として扱う', () => {
    const stems = ['literal*', 'literal?', "single'quote", 'double"quote', 'line\nbreak', '[abc]'];
    // 手で書いたアセンブリ（glob として読むと、literal* などに当たる名前）。
    const kept = ['examples/literalX.asm', 'examples/a.asm', ...stems.map((stem) => `examples/${stem}.c`)];
    const removed = stems.flatMap((stem) => [`examples/${stem}.asm`, `examples/${stem}.noi`]);
    expect(makeClean([...kept, ...removed])).toEqual({ status: 0, left: ['Makefile', ...kept].sort() });
  });

  it.each([
    ['C から作ったアセンブリ', ['examples/broken.c', 'examples/broken.asm/', 'examples/other.c', 'examples/other.asm']],
    ['.noi', ['examples/a.noi/', 'examples/z.noi']],
  ])('make clean は、%s の名前のフォルダーを消せなければ、失敗で終わる（2 回目の再レビューの Minor-1）', (_label, files) => {
    const { status } = makeClean(files);
    expect(status).not.toBeNull();
    expect(status).not.toBe(0);
  });

  it('make clean は、消すものが無くても、examples/ が空でも、成功で終わる', () => {
    expect(makeClean([])).toEqual({ status: 0, left: ['Makefile'] });
  });

  it('リンクの後に、ROM に入るかを確かめ、越えたら .ihx を消して止まる', () => {
    const link = /^examples\/%\.ihx: .*\n((?:\t.*\n)+)/m.exec(read('Makefile'))?.[1] ?? '';
    expect(link.split('\n').map((line) => line.trim())).toEqual([
      '$(SDCC) $(LDFLAGS) -o $@ crt0.rel z80lens.rel $(VRAM_REL) examples/$*.rel',
      '@awk -f check-rom.awk $@ || { rm -f $@; exit 1; }',
      '',
    ]);
  });

  it.each([
    ['crt0.s', '; SPDX-License-Identifier: MIT'],
    ['z80lens.h', '/* SPDX-License-Identifier: MIT */'],
    ['z80lens.c', '/* SPDX-License-Identifier: MIT */'],
    ['z80lens_vram.c', '/* SPDX-License-Identifier: MIT */'],
    ['Makefile', '# SPDX-License-Identifier: MIT'],
    ['check-rom.awk', '# SPDX-License-Identifier: MIT'],
    ['examples/hello.c', '/* SPDX-License-Identifier: MIT */'],
    ['examples/counter.c', '/* SPDX-License-Identifier: MIT */'],
    ['examples/sketch.c', '/* SPDX-License-Identifier: MIT */'],
  ])('%s の 1 行目は SPDX の行', (path, line) => {
    expect(read(path).split('\n')[0]).toBe(line);
  });
});

describe('ROM の検査（check-rom.awk。S2c1-12）', () => {
  /** `check-rom.awk` に Intel HEX を渡した結果（終わりの値と、出した文）。 */
  function checkRom(hex: string): { status: number | null; output: string } {
    const result = spawnSync('awk', ['-f', 'check-rom.awk'], { cwd: SDCC_DIR, input: hex, encoding: 'utf8' });
    // awk を起動できなかったときは、その誤りを出す（終わりの値が null になるだけでは、理由が分からない）。
    if (result.error !== undefined) {
      throw result.error;
    }
    return { status: result.status, output: result.stdout };
  }

  /** 番地の欄が `address` で、`length` バイト（中身は 0）のレコード。チェックサムは検査で見ない。 */
  function record(type: number, address: number, length: number): string {
    const hex = (value: number, digits: number): string => value.toString(16).toUpperCase().padStart(digits, '0');
    return `:${hex(length, 2)}${hex(address, 4)}${hex(type, 2)}${'00'.repeat(length)}00\n`;
  }

  /** データのレコード（種類 00）。 */
  function data(address: number, length: number): string {
    return record(0x00, address, length);
  }

  const EOF = ':00000001FF\n';

  it.each(['hello.ihx', 'counter.ihx', 'sketch.ihx'])('サンプルの %s は通る', (name) => {
    expect(checkRom(read(`examples/${name}`))).toEqual({ status: 0, output: '' });
  });

  it('0x3FFF で終わるデータは通り、0x4000 に掛かれば、いちばん後ろの番地を出して止まる', () => {
    expect(checkRom(`${data(0x3FF0, 16)}${EOF}`)).toEqual({ status: 0, output: '' });
    const over = checkRom(`${data(0x0100, 4)}${data(0x3FF1, 16)}${data(0x0200, 4)}${EOF}`);
    expect(over.status).toBe(1);
    expect(over.output).toContain('the program reaches 0x4000, past the end of ROM (0x3FFF)');
  });

  it('長さ 0 のデータのレコードと、ほかの種類のレコードは、番地の欄が ROM の外でも数えない', () => {
    expect(checkRom(`${data(0x4800, 0)}${EOF}`)).toEqual({ status: 0, output: '' });
    expect(checkRom(`${record(0x04, 0x4800, 2)}${record(0x05, 0x4800, 4)}${EOF}`)).toEqual({ status: 0, output: '' });
  });
});

describe('README の日英（bsp/sdcc/）', () => {
  const EN = read('README.md');
  const JA = read('README.ja.md');

  it('1 行目は、2 つの README へのリンク', () => {
    for (const text of [EN, JA]) {
      expect(text.split('\n')[0]).toBe('[English](./README.md) | [日本語](./README.ja.md)');
    }
  });

  it('見出しの数・節ごとの表の行の数・コードのブロック・`...` で書いたもの・リンク先が同じ', () => {
    expect(sections(JA).length).toBe(sections(EN).length);
    expect(sections(EN).length).toBeGreaterThanOrEqual(8);
    expect(sections(JA).map(tableRows)).toEqual(sections(EN).map(tableRows));
    expect(codeBlocks(EN).length).toBeGreaterThan(0);
    expect(codeBlocks(JA)).toEqual(codeBlocks(EN));
    expect(inlineCode(JA)).toEqual(inlineCode(EN));
    expect(links(JA)).toEqual(links(EN));
  });

  it('README に書いた関数・名前は、ヘッダにある', () => {
    for (const name of [
      'putchar', 'getchar', 'uart_print', 'led_write', 'dip_read', 'seg_write', 'seg_hex16', 'SEG_HEX', 'SEG0_PORT', 'SEG3_PORT', 'UART_RX_INTERRUPT',
      'KEY_PORT', 'key_read', 'KEY_UP', 'KEY_DOWN', 'KEY_LEFT', 'KEY_RIGHT', 'KEY_A', 'KEY_B', 'KEY_C', 'KEY_D',
      'VRAM', 'VRAM_START', 'VRAM_SIZE', 'VRAM_WIDTH', 'VRAM_HEIGHT', 'VRAM_BYTES_PER_ROW', 'vram_clear', 'vram_plot',
    ]) {
      expect(inlineCode(EN).some((code) => code === name || code.startsWith(`${name} `))).toBe(true);
      expect(HEADER).toContain(name);
    }
  });
});

describe('サイトの側は bsp/ を読まない（docs/architecture.md S2c1-6）', () => {
  /**
   * 道筋の 1 区切りとして bsp を書いたところ: 前が行頭・空白・引用符・`(`・`/` の `bsp/`、後ろが `/`・引用符・空白・
   * `)`・`?`・`#`・`;`・行の終わりの `/bsp`。「bsp」の語だけ（コメントの文など）や、名前の一部（`bsp-docs`・`my-bsp`）は
   * 当たらない（2 回目の再レビューの Minor-2）。
   */
  const BSP_PATH = /(?:^|[\s'"`(/])bsp\/|\/bsp(?=[\s'"`)?#/;]|$)/;

  /** 引用符の無い、外の http(s) の URL（CSS の `url(…)`・コメントの中）。空白・引用符・`)` で終わる。 */
  const BARE_WEB_URL = /\bhttps?:\/\/[^\s'"`)]*/gi;

  /** 外の http(s) の URL の文字か（頭が `http://`・`https://`。大文字も）。 */
  const isWebUrl = (text: string): boolean => /^https?:\/\//i.test(text);

  /** TypeScript・JavaScript のファイル（構文木で読む）。ほか（CSS・JSON など）は、webUrlRangesInText で読む。 */
  const SCRIPT_FILE = /\.[cm]?[jt]sx?$/;

  type AstNode = Readonly<Record<string, unknown>>;
  const isNode = (value: unknown): value is AstNode => value !== null && typeof value === 'object';
  const spanOf = (node: AstNode): readonly [number, number] | undefined =>
    typeof node.start === 'number' && typeof node.end === 'number' ? [node.start, node.end] : undefined;

  /**
   * TypeScript・TSX のソースの、外の URL の文字列の範囲。構文木（Vite の `parseSync`。oxc）で読む: 値が http(s):// で
   * 始まる文字列のリテラルと、頭の文字の部分が http(s):// のテンプレート文字列の文字の部分（区切りの `` ` ``・`${`・
   * `}` を含む。`${…}` の式は範囲に入れない。式の中の文字列とテンプレート文字列も、同じに読む）。コメントと正規表現は
   * 文字列でないので、範囲に入れない（コメントの中の URL は、引用符の無い URL として除く）。読めないソースは例外に
   * する（検査を素通りさせない）。前は 1 行の文字を順に読む小さな読み手で、正規表現・コメントの中の `}`・引用符を、
   * 式の終わり・文字列の始まりと読み違えた（6 回目の再レビューの Major-1・Minor-1）。
   */
  function webUrlRangesInScript(file: string, source: string): (readonly [number, number])[] {
    const result = parseSync(file, source);
    if (result.errors.length > 0) {
      throw new Error(`${file} を読めない: ${result.errors.map((error) => error.message).join(' / ')}`);
    }
    const ranges: (readonly [number, number])[] = [];
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) {
        for (const item of value) {
          visit(item);
        }
        return;
      }
      if (!isNode(value)) {
        return;
      }
      if (value.type === 'Literal' && typeof value.value === 'string' && isWebUrl(value.value)) {
        const span = spanOf(value);
        if (span !== undefined) {
          ranges.push(span);
        }
      } else if (value.type === 'TemplateLiteral' && Array.isArray(value.quasis)) {
        const quasis: readonly unknown[] = value.quasis;
        const head = quasis[0];
        const text = isNode(head) && isNode(head.value) ? (head.value.cooked ?? head.value.raw) : undefined;
        if (typeof text === 'string' && isWebUrl(text)) {
          for (const quasi of quasis) {
            const span = isNode(quasi) ? spanOf(quasi) : undefined;
            if (span !== undefined) {
              ranges.push(span);
            }
          }
        }
      }
      for (const child of Object.values(value)) {
        visit(child);
      }
    };
    visit(result.program);
    return ranges;
  }

  /**
   * CSS・JSON ほか（TypeScript・JavaScript でないもの）の、外の URL の文字列の範囲。`/* … *\/` のコメントは飛ばす
   * （中の引用符を、文字列の始まりと読まない）。`'…'`・`"…"` の文字列は、`\` のエスケープを読んで、閉じる引用符まで
   * （行の中。閉じないものは範囲にしない）。中が http(s):// で始まる文字列を、範囲にする。
   */
  function webUrlRangesInText(source: string): (readonly [number, number])[] {
    const ranges: (readonly [number, number])[] = [];
    let index = 0;
    while (index < source.length) {
      if (source.startsWith('/*', index)) {
        const close = source.indexOf('*/', index + 2);
        index = close < 0 ? source.length : close + 2;
        continue;
      }
      const quote = source.charAt(index);
      if (quote !== "'" && quote !== '"') {
        index += 1;
        continue;
      }
      let end = index + 1;
      while (end < source.length && source.charAt(end) !== quote && source.charAt(end) !== '\n') {
        end += source.charAt(end) === '\\' ? 2 : 1;
      }
      if (source.charAt(end) === quote && isWebUrl(source.slice(index + 1, end))) {
        ranges.push([index, end + 1]);
      }
      index = end + 1;
    }
    return ranges;
  }

  /**
   * `file` に書かれた `source` から、外の http(s) の URL を除いたもの。文字列の URL（ファイルの言語ごとに読む）の文字を
   * 空白にし（改行は残すので、行と位置は変わらない）、残りの引用符の無い URL（BARE_WEB_URL）を除く。その中の `/bsp`
   * は、このリポジトリの bsp/ でない。
   */
  function withoutWebUrls(file: string, source: string): string {
    const ranges = SCRIPT_FILE.test(file) ? webUrlRangesInScript(file, source) : webUrlRangesInText(source);
    let text = '';
    let last = 0;
    for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
      if (start < last) {
        continue;
      }
      text += source.slice(last, start) + source.slice(start, end).replace(/[^\n]/g, ' ');
      last = end;
    }
    return (text + source.slice(last)).replace(BARE_WEB_URL, ' ');
  }

  /**
   * `file` に書かれた `source` の行のうち、bsp/ への道筋があるもの（前後の空白を除いた元の行）。外の URL を除き、`\` の
   * 区切り（Windows の形。ソースの文字列では `\\`）を `/` にしてから、BSP_PATH で見る（3 回目の再レビューの Minor-3）。
   * 1 行に URL と道筋の両方があっても、URL だけを除く。引用符の無い URL の中の `)` の後ろ（`url(https://x/a(b)/bsp)`）
   * は、URL の外として読む（多めに当たる側。今の `src/` には無い）。
   */
  function bspLines(file: string, source: string): string[] {
    const lines = source.split('\n');
    return withoutWebUrls(file, source)
      .split('\n')
      .flatMap((line, index) => (BSP_PATH.test(line.replace(/\\+/g, '/')) ? [(lines[index] ?? '').trim()] : []));
  }

  /**
   * `file` に書かれた import の行き先 `specifier` が、bsp/ を指すか: 中に入る相対パスか、bsp/ への道筋（行の検査と
   * 同じ見分け方。行き先は文字列の中身なので、文として読む。名前の一部の `my-bsp/` は当たらない。3 回目の再レビューの
   * Minor-2）。
   */
  function importsBsp(file: string, specifier: string): boolean {
    return isRelativeImportInside(BSP_DIR, file, specifier) || bspLines('specifier.txt', specifier).length > 0;
  }

  it('src/ のどのファイルも、bsp/ の中を import しない', () => {
    const references = listImports(SRC_DIR).filter(({ file, specifier }) => importsBsp(file, specifier));
    expect(references.map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`)).toEqual([]);
  });

  it('import の取り出しから判定まで: 名前の一部の bsp と外の URL は許し、bsp/ への行き先は見つける（3 回目の再レビューの Minor-2）', () => {
    const file = join(SRC_DIR, 'ui', 'App.tsx');
    const source = [
      "import x from '../my-bsp/example';",
      "import y from '../other-bsp/index';",
      "import hello from '../../bsp/sdcc/examples/hello.ihx?raw';",
      "import header from 'bsp/sdcc/z80lens.h?raw';",
      "const docs = import('https://example.com/bsp?x');",
      String.raw`const crt0 = import('..\\..\\bsp\\sdcc\\crt0.s?raw');`,
    ].join('\n');
    // 行き先は構文木の値（エスケープを戻した文字。`\\` は `\` 1 つ）。
    expect(extractModuleSpecifiers(source, file).filter((specifier) => importsBsp(file, specifier))).toEqual([
      '../../bsp/sdcc/examples/hello.ihx?raw',
      'bsp/sdcc/z80lens.h?raw',
      String.raw`..\..\bsp\sdcc\crt0.s?raw`,
    ]);
  });

  // 見分け方そのもの。行は、その言語のファイルに書いたものとして読む（TypeScript は構文木、ほかは文字列とコメント）。
  const TS = 'line.ts';
  const TSX = 'line.tsx';
  const CSS = 'line.css';
  const TEXT = 'line.txt';

  it.each([
    [TS, "new URL('../../bsp/sdcc/examples/hello.ihx', import.meta.url)"],
    [TS, "import.meta.glob('../../bsp/**/*.ihx')"],
    [CSS, "@source '../../bsp';"],
    [TS, "import hex from '/bsp/x.ihx?raw';"],
    [TS, 'import dir from "../../bsp/";'],
    [CSS, "@import '../../bsp/x.css';"],
    [CSS, 'a { background: url(../bsp/x.png); }'],
    [TS, "import raw from '../../bsp?raw';"],
    [TEXT, 'bsp/sdcc/README.md'],
    // `\` の区切りと、URL と道筋の両方がある行（3 回目の再レビューの Minor-3）。
    [TS, String.raw`const p = '..\\bsp\\sdcc\\hello.c';`],
    [TS, String.raw`const p = '..\\..\\bsp\\';`],
    [TS, String.raw`const p = 'C:\\work\\z80-lens\\bsp';`],
    [TS, "fetch('https://example.com/bsp?x'); import y from '../bsp/y';"],
    // URL の文字列と、つないだ道筋（4 回目の再レビュー）。
    [TS, "const p = 'https://example.com/a(b)' + '../bsp/x';"],
    [CSS, 'a { background: url(https://example.com/a.png), url(../bsp/x.png); }'],
    // URL のテンプレート文字列の `${…}` の中の道筋（5 回目の再レビューの Major-1）と、URL と並ぶ道筋。
    [TS, "const u = `https://example.com/${new URL('../../bsp/sdcc/crt0.s', import.meta.url)}`;"],
    [TS, "const u = `https://example.com/${Object.keys(import.meta.glob('../../bsp/sdcc/*.c')).length}`;"],
    [TS, "const u = `https://example.com/${ok ? '../bsp/x' : 'public'}`;"],
    [TS, "const u = `https://example.com/${read('..\\\\bsp\\\\sdcc\\\\crt0.s')}`;"],
    [TS, "const u = `https://example.com/${f('https://cdn.example/a', '../bsp/x')}`;"],
    [TS, "const u = `https://example.com/${{ a: '../bsp/x' }.a}`;"],
    [TS, 'const u = `https://${host()}/a` + `../bsp/x`;'],
    [TS, "const u = ['../bsp/x', 'https://x/(a)/bsp/y'];"],
    [TS, "const u = ['https://a/bsp', '../bsp/x', 'https://b/bsp'];"],
    [TS, "// don't read '../bsp/x' here"],
    // 式の中の正規表現・コメントの `}` と、入れ子の URL のテンプレート文字列の式（6 回目の再レビューの Major-1・Minor-3）。
    [TS, "const u = `https://x/${/[}]/.test(v) ? new URL('../../bsp/x', import.meta.url) : ''}`;"],
    [TS, "const u = `https://x/${/* } */ import.meta.glob('../../bsp/*.c')}`;"],
    [TS, "const u = `https://x/${/* } */ ok ? '../bsp/x' : 'public'}`;"],
    [TS, "const u = `https://x/${`https://y/${new URL('../../bsp/x', import.meta.url)}`}`;"],
    [TS, "const u = `https://x/${`https://y/${import.meta.glob('../../bsp/*.c')}`}`;"],
    [TS, "const u = `https://x/${`https://y/${ok ? '../bsp/x' : 'public'}`}`;"],
    [TS, `const r = /['"]/; const u = new URL('../../bsp/x', import.meta.url);`],
    [TSX, "const img = <img src={new URL('../bsp/x.png', import.meta.url).href} alt='' />;"],
    [CSS, "/* it's */ a { background: url('../bsp/x.png'); }"],
    [CSS, "/* 'https://x/ */ a { background: url('../bsp/x.png'); }"],
  ])('%s の %j は、bsp/ への道筋に当たる', (file, line) => {
    expect(bspLines(file, line)).toEqual([line.trim()]);
  });

  it.each([
    [TS, '// The bsp is distributed separately.'],
    [TEXT, '* BOM・NBSP・全角の空白'],
    [TS, "const name = 'bspline';"],
    [TS, "const docs = 'https://example.com/bsp-docs';"],
    [TS, "import x from '../bsp-utils/index';"],
    [TS, "import y from '../my-bsp/example';"],
    [TS, "const z = 'mybsp/x';"],
    // 外の URL（3 回目の再レビューの Minor-3）。
    [TS, "const docs = 'https://example.com/bsp?x';"],
    [TS, "const docs = 'https://example.com/bsp#intro';"],
    [TS, "const docs = 'https://example.com/bsp/guide';"],
    [TS, 'const docs = `http://example.com/bsp`;'],
    // 括弧と `${…}` のある URL（4 回目の再レビューの Minor-3）。
    [TS, "const docs = 'https://example.com/a(b)/bsp/x';"],
    [TS, 'const docs = `https://${host()}/bsp/x`;'],
    [TS, 'const docs = "HTTPS://example.com/(x)/bsp";'],
    [TS, '// https://example.com/bsp/guide'],
    [TS, String.raw`const p = '..\\my-bsp\\x';`],
    // エスケープした引用符と、入れ子のテンプレート文字列（5 回目の再レビューの Minor-1）。
    [TS, String.raw`const u = 'https://example.com/a\'/bsp/x';`],
    [TS, String.raw`const u = "https://example.com/a\"/bsp/x";`],
    [TS, 'const u = `https://${`example.com`}/bsp/x`;'],
    [TS, 'const u = `https://${`${host()}.example.com`}/bsp/x`;'],
    [TS, "const u = `https://${hosts['main']}/bsp/x`;"],
    [TS, 'const u = "https://example.com/\'a\'/bsp/x";'],
    [TS, "// it's at https://example.com/bsp/guide"],
    // 正規表現・コメントの中の引用符の後ろの URL と、入れ子の URL の文字の部分（6 回目の再レビューの Minor-1・Minor-3）。
    [TS, `const r = /['"]/; const u = 'https://x/(a)/bsp/x';`],
    [TS, "/* don't */ const u = 'https://x/(a)/bsp/x';"],
    [TS, '/* ` */ const u = `https://x/${host()}/bsp/x`;'],
    [TS, 'const u = `https://x/${`https://y/${host()}/bsp/x`}`;'],
    [TS, 'const u = String.raw`https://x/(a)/bsp/${name}`;'],
    [TSX, 'const a = <a href="https://x/(a)/bsp">docs</a>;'],
    [CSS, "/* don't */ a { background: url('https://x/(a)/bsp/x'); }"],
    [CSS, String.raw`a { background: url("https://x/a\"/bsp/x"); }`],
    [CSS, "a { background: url('https://x/(a)/bsp/x'); } /* ' */"],
  ])('%s の %j は、bsp/ への道筋に当たらない', (file, line) => {
    expect(bspLines(file, line)).toEqual([]);
  });

  it('行をまたぐ URL のテンプレート文字列も、文字の部分だけを除き、式の中の道筋の行を見つける', () => {
    const source = ['const u = `https://x/', "${new URL('../../bsp/x', import.meta.url)}", '/bsp/y`;'].join('\n');
    expect(bspLines(TS, source)).toEqual(["${new URL('../../bsp/x', import.meta.url)}"]);
  });

  it('読めない TypeScript は、例外にする（検査を素通りさせない）', () => {
    expect(() => bspLines(TS, "const u = '../bsp/x")).toThrow(/line\.ts を読めない/);
    expect(() => bspLines(TS, 'const = ;')).toThrow(/line\.ts を読めない/);
  });

  // 構文木の位置（start・end）は、JavaScript の文字列と同じ UTF-16 の位置。バイトの位置などに変わると、範囲がずれて
  // 道筋を消すか URL を残すので、ここで捕まえる（7 回目の再レビューの Minor-3）。
  it('構文木の範囲は、前に日本語・絵文字があってもずれない（文字列そのもの・区切りを含むテンプレートの文字の部分）', () => {
    const prefix = '// 日本😀日本\n';
    const literal = `${prefix}const u = 'https://x/(a)/bsp/x';`;
    expect(webUrlRangesInScript(TS, literal).map(([from, to]) => literal.slice(from, to))).toEqual([
      "'https://x/(a)/bsp/x'",
    ]);
    expect(bspLines(TS, literal)).toEqual([]);
    const line = 'const u = `https://x/${"../bsp/x"}/bsp/${b}/end`;';
    const template = `${prefix}${line}`;
    expect(webUrlRangesInScript(TS, template).map(([from, to]) => template.slice(from, to))).toEqual([
      '`https://x/${',
      '}/bsp/${',
      '}/end`',
    ]);
    expect(bspLines(TS, template)).toEqual([line]);
  });

  it('src/ のどのファイルにも、bsp/ の道筋は無い（new URL・import.meta.glob も）。CSS の読み取りから外す行だけ', () => {
    const files = readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' })
      .map((path) => join(SRC_DIR, path))
      .filter((path) => statSync(path).isFile());
    expect(files.length).toBeGreaterThan(100);
    const lines = files.flatMap((path) =>
      bspLines(path, readFileSync(path, 'utf8')).map((line) => `${path.slice(SRC_DIR.length + 1)}: ${line}`),
    );
    // Tailwind は、リポジトリのファイルからクラス名を拾う。bsp/ の C とアセンブリの語を拾わないよう外す。
    // 道筋の書き方によらず（広い glob・組み立てた文字など）、ビルドに中身が入らないことは、check:dist が見る。
    expect(lines).toEqual([`ui/theme.css: @source not '../../bsp';`]);
  });

  it('見分け方そのもの: src/ から bsp/ への参照は、中に入ると判定される', () => {
    const file = `${SRC_DIR}/ui/App.tsx`;
    expect(isRelativeImportInside(BSP_DIR, file, '../../bsp/sdcc/examples/hello.ihx?raw')).toBe(true);
    expect(isRelativeImportInside(BSP_DIR, file, './model/workbench')).toBe(false);
  });
});
