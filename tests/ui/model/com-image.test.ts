import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAsm80Adapter } from '../../../src/assembler';
import type { AssembledSegment } from '../../../src/assembler';
import { createBlankDisk, readFile, writeFile } from '../../../src/disk';
import {
  CCP_BUILT_IN_COMMANDS,
  COM_EXTENSION,
  CPM_TPA_END,
  DEFAULT_COM_NAME,
  comFileNameOf,
  comImageOf,
} from '../../../src/ui/model/com-image';
import { CPM_OS_BASE, CPM_TPA_START } from '../../../src/ui/model/cpm-kit';

// アセンブルの結果を `.COM` にする（docs/architecture.md S3c-3 (a)(b)）。

function segment(address: number, bytes: readonly number[]): AssembledSegment {
  return { address, bytes: Uint8Array.from(bytes) };
}

/** `length` バイトの区切り（中身は 0x01 から順）。 */
function run(address: number, length: number): AssembledSegment {
  return { address, bytes: Uint8Array.from({ length }, (_, index) => (index + 1) & 0xFF) };
}

async function assembled(lines: readonly string[]): Promise<readonly AssembledSegment[]> {
  const result = await createAsm80Adapter().assemble(lines.join('\n'));
  if (!result.ok) {
    throw new Error(`The source does not assemble: ${result.errors.map(({ message }) => message).join(' / ')}`);
  }
  return result.program.segments;
}

describe('決まった値', () => {
  it('TPA は 0x0100 から 0xCFFF（OS の 1 つ手前）まで', () => {
    expect(CPM_TPA_START).toBe(0x0100);
    expect(CPM_TPA_END).toBe(0xCFFF);
    expect(CPM_TPA_END).toBe(CPM_OS_BASE - 1);
  });

  it('拡張子は COM、初めの名前は PROG（名前の決まりを通る）', () => {
    expect(COM_EXTENSION).toBe('COM');
    expect(DEFAULT_COM_NAME).toBe('PROG');
    expect(comFileNameOf(DEFAULT_COM_NAME)).toEqual({ ok: true, command: 'PROG', fileName: 'PROG.COM' });
  });
});

describe('comImageOf: 通るもの', () => {
  it('0x0100 からのひと続きは、そのままのバイト列（新しい配列）', () => {
    const source = segment(0x0100, [0x3E, 0x01, 0xC9]);
    const result = comImageOf([source]);
    expect(result).toEqual({ ok: true, bytes: Uint8Array.from([0x3E, 0x01, 0xC9]) });
    expect(result.ok && result.bytes).not.toBe(source.bytes);
  });

  it('1 バイトだけでもよい', () => {
    expect(comImageOf([segment(0x0100, [0xC9])])).toEqual({ ok: true, bytes: Uint8Array.from([0xC9]) });
  });

  it('区切りの間の隙間は、0x00 で埋める', () => {
    expect(comImageOf([segment(0x0100, [0x3E, 0x01]), segment(0x0106, [0xC9])])).toEqual({
      ok: true,
      bytes: Uint8Array.from([0x3E, 0x01, 0x00, 0x00, 0x00, 0x00, 0xC9]),
    });
  });

  it('隙間が 2 つあっても、それぞれの区切りを、もとの番地に置く', () => {
    const result = comImageOf([segment(0x0100, [0x11]), segment(0x0103, [0x22, 0x33]), segment(0x0108, [0x44])]);
    expect(result).toEqual({
      ok: true,
      bytes: Uint8Array.from([0x11, 0x00, 0x00, 0x22, 0x33, 0x00, 0x00, 0x00, 0x44]),
    });
  });

  it('区切りの順が昇順でなくても、番地で置く', () => {
    expect(comImageOf([segment(0x0104, [0xC9]), segment(0x0100, [0x3E, 0x01])])).toEqual({
      ok: true,
      bytes: Uint8Array.from([0x3E, 0x01, 0x00, 0x00, 0xC9]),
    });
  });

  it('終わりが 0xCFFF なら通る（52,992 バイト）', () => {
    const result = comImageOf([run(0x0100, 0xCF00)]);
    expect(result.ok && result.bytes.length).toBe(52_992);
    expect(result.ok && [result.bytes[0], result.bytes[0xCEFF]]).toEqual([0x01, 0x00]);
  });

  it('2 つ目の区切りの終わりが 0xCFFF でも通る', () => {
    const result = comImageOf([segment(0x0100, [0xC9]), segment(0xCFFF, [0x76])]);
    expect(result.ok && result.bytes.length).toBe(52_992);
    expect(result.ok && [result.bytes[0], result.bytes[1], result.bytes[0xCEFE], result.bytes[0xCEFF]]).toEqual([
      0xC9, 0x00, 0x00, 0x76,
    ]);
  });

  it('バイトの無い区切りは、数えない', () => {
    expect(comImageOf([segment(0x0000, []), segment(0x0100, [0xC9]), segment(0xE000, [])])).toEqual({
      ok: true,
      bytes: Uint8Array.from([0xC9]),
    });
  });
});

describe('comImageOf: 断るもの', () => {
  it('区切りが 1 つも無い: empty', () => {
    expect(comImageOf([])).toEqual({ ok: false, reason: 'empty' });
  });

  it('バイトの無い区切りだけ: empty', () => {
    expect(comImageOf([segment(0x0100, [])])).toEqual({ ok: false, reason: 'empty' });
  });

  it.each([0x0000, 0x00FF, 0x0101, 0x8000])('いちばん小さい番地が 0x%s: start（番地を返す）', (address) => {
    expect(comImageOf([segment(address, [0xC9])])).toEqual({ ok: false, reason: 'start', address });
  });

  it('0x0100 の区切りがあっても、それより前に区切りがあれば start（いちばん小さい番地）', () => {
    expect(comImageOf([segment(0x0100, [0xC9]), segment(0x0010, [0x00]), segment(0x0050, [0x00])])).toEqual({
      ok: false,
      reason: 'start',
      address: 0x0010,
    });
  });

  it('終わりが 0xD000: too-large（最後のバイトの番地を返す）', () => {
    expect(comImageOf([run(0x0100, 0xCF01)])).toEqual({ ok: false, reason: 'too-large', end: 0xD000 });
  });

  it('2 つ目の区切りが TPA を越える: too-large（いちばん大きい番地）', () => {
    expect(comImageOf([segment(0x0100, [0xC9]), segment(0xD122, [0x00, 0x00]), segment(0x0200, [0x00])])).toEqual({
      ok: false,
      reason: 'too-large',
      end: 0xD123,
    });
  });

  it('始まりも終わりも合わないなら、先に start', () => {
    expect(comImageOf([segment(0x0000, [0x00]), segment(0xFFFF, [0x00])])).toEqual({
      ok: false,
      reason: 'start',
      address: 0x0000,
    });
  });
});

describe('comImageOf: 本物のアセンブラの結果', () => {
  it('ORG 0x0100 のソースは、そのまま .COM になる', async () => {
    const segments = await assembled(['        ORG  0x0100', '        LD   C,9', '        RET']);
    expect(comImageOf(segments)).toEqual({ ok: true, bytes: Uint8Array.from([0x0E, 0x09, 0xC9]) });
  });

  it('途中の DS は、0x00 で埋まる', async () => {
    const segments = await assembled(['        ORG  0x0100', '        LD   A,1', '        DS   4', '        RET']);
    expect(segments).toHaveLength(2);
    expect(comImageOf(segments)).toEqual({
      ok: true,
      bytes: Uint8Array.from([0x3E, 0x01, 0x00, 0x00, 0x00, 0x00, 0xC9]),
    });
  });

  it('2 つ目の ORG までの隙間も、0x00 で埋まる', async () => {
    const segments = await assembled(['        ORG  0x0100', '        RET', '        ORG  0x0104', '        DB   0x55']);
    expect(comImageOf(segments)).toEqual({ ok: true, bytes: Uint8Array.from([0xC9, 0x00, 0x00, 0x00, 0x55]) });
  });

  it('終わりの DS は、ファイルに入らない', async () => {
    const segments = await assembled(['        ORG  0x0100', '        RET', 'BUFFER: DS   128']);
    expect(comImageOf(segments)).toEqual({ ok: true, bytes: Uint8Array.from([0xC9]) });
  });

  it('ORG の無いソースは 0x0000 から: start', async () => {
    expect(comImageOf(await assembled(['        LD   A,1', '        RET']))).toEqual({
      ok: false,
      reason: 'start',
      address: 0x0000,
    });
  });

  it('命令の無いソース: empty', async () => {
    expect(comImageOf(await assembled(['; nothing', 'BDOS    EQU  0x0005']))).toEqual({ ok: false, reason: 'empty' });
    expect(comImageOf(await assembled(['        ORG  0x0100', '        DS   16']))).toEqual({
      ok: false,
      reason: 'empty',
    });
  });

  it('0xCFFF に 1 バイト置くソースは通り、0xD000 に置くソースは too-large', async () => {
    const fits = comImageOf(await assembled(['        ORG  0x0100', '        RET', '        ORG  0xCFFF', '        NOP']));
    expect(fits.ok && fits.bytes.length).toBe(52_992);
    expect(comImageOf(await assembled(['        ORG  0x0100', '        RET', '        ORG  0xD000', '        NOP']))).toEqual({
      ok: false,
      reason: 'too-large',
      end: 0xD000,
    });
  });
});

describe('comFileNameOf', () => {
  it('大文字にして、.COM を付ける', () => {
    expect(comFileNameOf('prog')).toEqual({ ok: true, command: 'PROG', fileName: 'PROG.COM' });
    expect(comFileNameOf('Test1')).toEqual({ ok: true, command: 'TEST1', fileName: 'TEST1.COM' });
  });

  it('前後の空白は落とす', () => {
    expect(comFileNameOf('  prog \t')).toEqual({ ok: true, command: 'PROG', fileName: 'PROG.COM' });
  });

  it('1 文字と 8 文字は通り、9 文字は断る', () => {
    expect(comFileNameOf('a')).toEqual({ ok: true, command: 'A', fileName: 'A.COM' });
    expect(comFileNameOf('abcdefgh')).toEqual({ ok: true, command: 'ABCDEFGH', fileName: 'ABCDEFGH.COM' });
    expect(comFileNameOf('abcdefghi')).toEqual({ ok: false, reason: 'bad-name' });
  });

  it('数字と、区切りでない記号は使える', () => {
    expect(comFileNameOf('a-1_$')).toEqual({ ok: true, command: 'A-1_$', fileName: 'A-1_$.COM' });
  });

  it.each(['', '   ', 'a b', 'a.b', 'prog.com', '.', 'a*', 'a?', 'a:', 'a=b', 'a,b', 'a;b', '<a>', '[a]', 'プログラム', 'straße', 'a\tb'])(
    '「%s」は断る（bad-name）',
    (input) => {
      expect(comFileNameOf(input)).toEqual({ ok: false, reason: 'bad-name' });
    },
  );

  it.each(['DIR', 'TYPE', 'ERA', 'REN', 'HELP', 'dir', 'Help', ' era '])('組み込みのコマンドの名前「%s」は断る（built-in）', (input) => {
    expect(comFileNameOf(input)).toEqual({ ok: false, reason: 'built-in' });
  });

  it('組み込みの名前で始まる・途中までの名前は通る', () => {
    expect(comFileNameOf('dirs')).toMatchObject({ ok: true, command: 'DIRS' });
    expect(comFileNameOf('hel')).toMatchObject({ ok: true, command: 'HEL' });
    expect(comFileNameOf('type2')).toMatchObject({ ok: true, command: 'TYPE2' });
  });

  it('組み込みのコマンドの一覧は、CCP のソースの振り分けと同じ', () => {
    const ccp = readFileSync(fileURLToPath(new URL('../../../os/cpm/src/ccp.c', import.meta.url)), 'utf8');
    const builtIn = [...ccp.matchAll(/is_command\("([A-Z]+) *"\)/g)].map(([, name]) => name ?? '');
    expect(builtIn.length).toBeGreaterThan(0);
    expect(CCP_BUILT_IN_COMMANDS).toEqual(builtIn);
    expect(Object.isFrozen(CCP_BUILT_IN_COMMANDS)).toBe(true);
  });

  it('通った名前は、ディスクにそのまま書ける', () => {
    const name = comFileNameOf('a-1_$');
    if (!name.ok) {
      throw new Error('The name was refused');
    }
    const written = writeFile(createBlankDisk(), name.fileName, Uint8Array.from([0xC9]));
    expect(written).toMatchObject({ ok: true, name: 'A-1_$.COM', replaced: false });
    expect(written.ok && readFile(written.image, name.fileName)?.[0]).toBe(0xC9);
  });
});
