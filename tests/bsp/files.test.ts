import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PORT_DIP_SWITCH,
  PORT_LED,
  PORT_SEVEN_SEGMENT_BASE,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  STANDARD_MEMORY_MAP,
  UART_CONTROL_CLEAR_BREAK,
  UART_CONTROL_CLEAR_RX,
  UART_CONTROL_RX_INTERRUPT_ENABLE,
  UART_STATUS_BREAK,
  UART_STATUS_RX_READY,
  UART_STATUS_TX_READY,
} from '../../src/core';
import { isRelativeImportInside, listImports } from '../helpers/import-scan';
import { codeBlocks, inlineCode, links, sections, tableRows } from '../helpers/markdown';

// SDCC の BSP のファイル（bsp/sdcc/。docs/architecture.md S2c1-6）: ボードの定義がボードの実装と合うこと、
// ライセンスの行、ビルドの設定、README の日英、サイトの側から読まないこと。

const BSP_DIR = fileURLToPath(new URL('../../bsp', import.meta.url));
const SRC_DIR = fileURLToPath(new URL('../../src', import.meta.url));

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

describe('z80lens.h はボードと合う', () => {
  it('ポート', () => {
    expect(sfr('UART_DATA')).toBe(PORT_UART_DATA);
    expect(sfr('UART_STATUS')).toBe(PORT_UART_STATUS);
    expect(sfr('LED_PORT')).toBe(PORT_LED);
    expect(sfr('DIP_PORT')).toBe(PORT_DIP_SWITCH);
    expect([0, 1, 2, 3].map((digit) => sfr(`SEG${digit}_PORT`))).toEqual(
      [0, 1, 2, 3].map((digit) => PORT_SEVEN_SEGMENT_BASE + digit),
    );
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
    expect(makefile).toContain('-o $@ crt0.rel z80lens.rel examples/$*.rel');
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
  });

  it.each([
    ['crt0.s', '; SPDX-License-Identifier: MIT'],
    ['z80lens.h', '/* SPDX-License-Identifier: MIT */'],
    ['z80lens.c', '/* SPDX-License-Identifier: MIT */'],
    ['Makefile', '# SPDX-License-Identifier: MIT'],
    ['examples/hello.c', '/* SPDX-License-Identifier: MIT */'],
    ['examples/counter.c', '/* SPDX-License-Identifier: MIT */'],
  ])('%s の 1 行目は SPDX の行', (path, line) => {
    expect(read(path).split('\n')[0]).toBe(line);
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
    for (const name of ['putchar', 'getchar', 'uart_print', 'led_write', 'dip_read', 'seg_write', 'seg_hex16', 'SEG_HEX', 'SEG0_PORT', 'SEG3_PORT', 'UART_RX_INTERRUPT']) {
      expect(inlineCode(EN).some((code) => code === name || code.startsWith(`${name} `))).toBe(true);
      expect(HEADER).toContain(name);
    }
  });
});

describe('サイトの側は bsp/ を読まない（docs/architecture.md S2c1-6）', () => {
  it('src/ のどのファイルも、bsp/ の中を import しない', () => {
    const references = listImports(SRC_DIR).filter(
      ({ file, specifier }) => isRelativeImportInside(BSP_DIR, file, specifier) || specifier.includes('bsp/'),
    );
    expect(references.map(({ relativeFile, specifier }) => `${relativeFile} -> ${specifier}`)).toEqual([]);
  });

  it('見分け方そのもの: src/ から bsp/ への参照は、中に入ると判定される', () => {
    const file = `${SRC_DIR}/ui/App.tsx`;
    expect(isRelativeImportInside(BSP_DIR, file, '../../bsp/sdcc/examples/hello.ihx?raw')).toBe(true);
    expect(isRelativeImportInside(BSP_DIR, file, './model/workbench')).toBe(false);
  });
});
