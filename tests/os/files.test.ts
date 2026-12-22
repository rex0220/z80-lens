// Z80 Lens DOS のファイル（os/cpm/。docs/architecture.md S3b-6）: ライセンスの行、ビルドの設定、
// OS の中の定数がボードとディスクの形に合うこと、ビルド済みのイメージがソースと合うこと。

import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DISK_BLANK_BYTE,
  DISK_COMMAND_ACKNOWLEDGE_CHANGE,
  DISK_COMMAND_READ,
  DISK_COMMAND_REWIND,
  DISK_COMMAND_WRITE,
  DISK_DRIVE_COUNT,
  DISK_SECTOR_SIZE,
  DISK_STATUS_CHANGED,
  DISK_STATUS_ERROR,
  PORT_DISK_COMMAND,
  PORT_DISK_DATA,
  PORT_DISK_DRIVE,
  PORT_DISK_SECTOR,
  PORT_DISK_TRACK,
  PORT_UART_DATA,
  PORT_UART_STATUS,
  UART_STATUS_RX_READY,
  UART_STATUS_TX_READY,
} from '../../src/core';
import {
  DISK_BLOCK_COUNT,
  DISK_BLOCK_SIZE,
  DISK_DIRECTORY_BLOCKS,
  DISK_DIRECTORY_ENTRIES,
  DISK_DIRECTORY_ENTRY_SIZE,
  DISK_EMPTY_BYTE,
  DISK_FILE_CAPACITY,
  DISK_IMAGE_SIZE,
  DISK_RECORDS_PER_EXTENT,
  DISK_RECORD_SIZE,
  DISK_RESERVED_TRACKS,
  DISK_SECTORS_PER_TRACK,
  DISK_SKEW,
  DISK_TRACKS,
  FILE_EXTENSION_LENGTH,
  FILE_NAME_LENGTH,
} from '../../src/disk';
import { codeBlocks, inlineCode, links, sections, tableRows } from '../helpers/markdown';
import { OS_BASE, OS_DATA, TPA, loadOsImage, readSymbols, symbol } from './machine';

const OS_DIR = fileURLToPath(new URL('../../os/cpm', import.meta.url));

function read(path: string): string {
  return readFileSync(join(OS_DIR, path), 'utf8');
}

const MAKEFILE = read('Makefile');
const HEAD = read('src/head.s');
const HEADER = read('src/os.h');
const SOURCES = readdirSync(join(OS_DIR, 'src')).sort();
const APP_SOURCES = readdirSync(join(OS_DIR, 'apps')).sort();

/** POSIX の `cksum` の値（CRC。多項式 0x04C11DB7、中身の後ろに長さを足して、最後に反転）。 */
function cksum(bytes: Uint8Array): number {
  let crc = 0;
  const feed = (byte: number): void => {
    crc ^= (byte & 0xFF) << 24;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x80000000) !== 0 ? (crc << 1) ^ 0x04C11DB7 : crc << 1;
    }
  };
  bytes.forEach(feed);
  for (let length = bytes.length; length > 0; length = Math.floor(length / 256)) {
    feed(length & 0xFF);
  }
  return ~crc >>> 0;
}

/** Makefile の `NAME := 値` の値。 */
function makeVariable(name: string): string | undefined {
  return new RegExp(`^${name} :?= (.*)$`, 'm').exec(MAKEFILE)?.[1];
}

/** os.h の `#define NAME 値` の値（数）。 */
function define(name: string): number | undefined {
  const match = new RegExp(`^#define ${name} (0x[0-9A-Fa-f]+|\\d+)\\b`, 'm').exec(HEADER);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** head.s の `NAME = 値` の値（数）。 */
function equate(name: string): number | undefined {
  const match = new RegExp(`^${name}\\s*=\\s*(0x[0-9A-Fa-f]+|\\d+)\\b`, 'm').exec(HEAD);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

describe('os/cpm のファイル', () => {
  it('ソースは、入口のアセンブリ・共通のヘッダ・C のファイル', () => {
    expect(SOURCES).toEqual(['bdos.c', 'bdos_file.c', 'ccp.c', 'head.s', 'os.h']);
  });

  it('サンプルのプログラムのソースは、起動コード・共通のヘッダ・C のファイル。初期ディスクに入れるテキストは 1 つ', () => {
    expect(APP_SOURCES).toEqual(['com_crt0.s', 'copy.c', 'cpm.h', 'hello.c']);
    expect(readdirSync(join(OS_DIR, 'disk')).sort()).toEqual(['README.TXT']);
  });

  it('アセンブリのサンプル（samples/）は、ソース 3 つと、そのビルド済みだけ（中身は tests/os/samples.test.ts）', () => {
    expect(readdirSync(join(OS_DIR, 'samples')).sort()).toEqual(['DIP.ASM', 'LED.ASM', 'SEG7.ASM', 'dip.ihx', 'led.ihx', 'seg7.ihx']);
  });

  it('どのソースと Makefile も、先頭の行が MIT のライセンスの印', () => {
    expect(MAKEFILE.split('\n')[0]).toBe('# SPDX-License-Identifier: MIT');
    for (const path of [...SOURCES.map((name) => `src/${name}`), ...APP_SOURCES.map((name) => `apps/${name}`)]) {
      const first = read(path).split('\n')[0];
      expect(first, path).toBe(path.endsWith('.s') ? '; SPDX-License-Identifier: MIT' : '/* SPDX-License-Identifier: MIT */');
    }
  });

  it('ビルド済みは、OS とサンプルのプログラムのイメージと記号の一覧・ソースの検査の値だけ', () => {
    expect(readdirSync(join(OS_DIR, 'build')).sort()).toEqual([
      'copy.ihx',
      'copy.noi',
      'hello.ihx',
      'hello.noi',
      'sources.cksum',
      'zlos.ihx',
      'zlos.noi',
    ]);
  });

  it('初期ディスクに入れるテキストは、ASCII だけ（1 行は 64 文字まで）', () => {
    const text = read('disk/README.TXT');
    expect(text).toMatch(/^[\x20-\x7E\n]+$/);
    expect(text.endsWith('\n')).toBe(true);
    expect(Math.max(...text.split('\n').map((line) => line.length))).toBeLessThanOrEqual(64);
  });

  it('途中のファイルのフォルダー（obj/）だけを、git に入れない', () => {
    const ignored = read('.gitignore')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    expect(ignored).toEqual(['obj/']);
  });
});

describe('os/cpm/Makefile', () => {
  it('コードと変数の番地が、テストの助けと、ビルド済みの記号の一覧に合う', () => {
    const symbols = readSymbols();
    expect(Number(makeVariable('OS_BASE'))).toBe(OS_BASE);
    expect(Number(makeVariable('OS_DATA'))).toBe(OS_DATA);
    expect(symbol(symbols, 's__CODE')).toBe(OS_BASE);
    expect(symbol(symbols, 's__DATA')).toBe(OS_DATA);
  });

  it('SDCC のライブラリと起動コードを使わず、番地は変数から渡す', () => {
    const flags = (makeVariable('LDFLAGS') ?? '').split(' ');
    expect(flags).toEqual(['-mz80', '--no-std-crt0', '--nostdlib', '--code-loc', '$(OS_BASE)', '--data-loc', '$(OS_DATA)']);
    expect((makeVariable('CFLAGS') ?? '').split(' ')).toEqual(['-mz80', '--opt-code-size', '-Isrc']);
  });

  it('リンクするのは、先頭に head、続けて src/ の C のファイルのすべて', () => {
    const objects = (makeVariable('OS_OBJECTS') ?? '').split(' ');
    expect(objects[0]).toBe('obj/head.rel');
    const fromC = SOURCES.filter((name) => name.endsWith('.c')).map((name) => `obj/${name.replace(/\.c$/, '.rel')}`);
    expect(objects.slice(1).sort()).toEqual(fromC.sort());
  });

  it('build/ が無くても作れる（build/ へ写す行の前に、フォルダーを作る行がある）', () => {
    const lines = MAKEFILE.split('\n');
    const copies = lines.flatMap((line, index) => (line.startsWith('\tcp ') && line.includes(' build/') ? [index] : []));
    expect(copies).toHaveLength(4);
    for (const index of copies) {
      // その規則の中（前の空の行より後ろ）に、mkdir -p build がある。
      const start = lines.lastIndexOf('', index);
      expect(lines.slice(start, index), lines[index]).toContain('\tmkdir -p build');
    }
  });

  it('サンプルの .COM は、0x0100 から。変数は、コードのすぐ後ろ。ライブラリと起動コードは使わない', () => {
    expect(Number(makeVariable('APP_BASE'))).toBe(TPA);
    expect((makeVariable('APP_LDFLAGS') ?? '').split(' ')).toEqual(['-mz80', '--no-std-crt0', '--nostdlib', '--code-loc', '$(APP_BASE)', '--data-loc', '0']);
    expect((makeVariable('APP_CFLAGS') ?? '').split(' ')).toEqual(['-mz80', '--opt-code-size', '-Iapps']);
    const apps = APP_SOURCES.filter((name) => name.endsWith('.c')).map((name) => `build/${name.replace(/\.c$/, '.ihx')}`);
    expect((makeVariable('APPS') ?? '').split(' ').sort()).toEqual(apps.sort());
    // 起動コードを、リンクの先頭に渡す。
    expect(MAKEFILE).toContain('-o obj/$*.ihx obj/com_crt0.rel obj/app_$*.rel');
  });

  it('サンプルは、イメージと記号の一覧を build/ に写す', () => {
    expect(MAKEFILE).toContain('\tcp obj/$*.ihx build/$*.ihx\n\tcp obj/$*.noi build/$*.noi\n');
  });

  it('記号の一覧（.noi）も、作るものとして数える（片方だけが無くなっても、リンクし直して写す）', () => {
    expect(makeVariable('BUILT')).toBe('build/zlos.ihx build/zlos.noi $(APPS) $(APPS:.ihx=.noi)');
    const lines = MAKEFILE.split('\n');
    // build/ の下のファイルを作る規則は、OS（% は、フォルダーの build に合う）、サンプル、検査の値だけ。
    expect(lines.filter((line) => /^(build|%)\/\S.*:/.test(line))).toEqual([
      '%/zlos.ihx %/zlos.noi: $(OS_OBJECTS)',
      'build/%.ihx build/%.noi: obj/com_crt0.rel obj/app_%.rel',
      'build/sources.cksum: $(SOURCES) $(BUILT)',
    ]);
  });

  it('ターゲットを 2 つ並べた規則は、どれも型の決まり（%）（型が無いと、別々の 2 つの規則になり、make -j で 2 回走る）', () => {
    const rules = MAKEFILE.split('\n').filter((line) => /^[^\t#.$][^=]*:/.test(line) && !line.includes(':='));
    const several = rules.filter((line) => (line.split(':')[0] ?? '').trim().split(/\s+/).length > 1);
    expect(several).toEqual(['%/zlos.ihx %/zlos.noi: $(OS_OBJECTS)', 'build/%.ihx build/%.noi: obj/com_crt0.rel obj/app_%.rel']);
    for (const line of several) {
      for (const target of (line.split(':')[0] ?? '').trim().split(/\s+/)) {
        expect(target, line).toContain('%');
      }
    }
  });

  it('ソースは、ヘッダと Makefile が変わっても作り直す', () => {
    const rules = MAKEFILE.split('\n').filter((line) => /^(obj\/\S+\.rel|\$\(\S+ \S+\)):/.test(line));
    expect(rules).toEqual([
      'obj/head.rel: src/head.s Makefile | obj',
      // OS の C の .rel は、名前を挙げた規則（型の決まりだけにすると、make がリンクの後に消す）。
      '$(filter-out obj/head.rel,$(OS_OBJECTS)): obj/%.rel: src/%.c src/os.h Makefile | obj',
      'obj/com_crt0.rel: apps/com_crt0.s Makefile | obj',
      'obj/app_%.rel: apps/%.c apps/cpm.h Makefile | obj',
    ]);
  });

  it('サンプルの途中のファイル（.rel）を、make が消さない（次の make が、何もせずに済む）', () => {
    const secondary = MAKEFILE.split('\n').filter((line) => line.startsWith('.SECONDARY'));
    expect(secondary).toEqual(['.SECONDARY: $(APPS:build/%.ihx=obj/app_%.rel)']);
  });

  /**
   * 一時のフォルダーに Makefile とソースを置き、SDCC と SDAS の代わりに、出力のファイルを作るだけの
   * シェルのスクリプトを渡して、`make -j8` を走らせる。リンク（`.ihx` を作る呼び出し）は、少し待ってから
   * 終わる（2 つ同時に走れば、重なる）。`run` は、その回に走ったリンクの出力の名前を返す。
   */
  function fakeBuild(): { readonly directory: string; run(): string[]; dispose(): void } {
    const directory = mkdtempSync(join(tmpdir(), 'z80lens-os-make-'));
    const dispose = (): void => rmSync(directory, { recursive: true, force: true });
    try {
      copyFileSync(join(OS_DIR, 'Makefile'), join(directory, 'Makefile'));
      cpSync(join(OS_DIR, 'src'), join(directory, 'src'), { recursive: true });
      cpSync(join(OS_DIR, 'apps'), join(directory, 'apps'), { recursive: true });
      // SDCC: -o の次が出力。.ihx なら、記号の一覧（.noi）も作り、名前を links.log に足す。
      writeFileSync(
        join(directory, 'fake-sdcc'),
        '#!/bin/sh\nout=""\nprev=""\nfor a in "$@"; do\n  if [ "$prev" = "-o" ]; then out="$a"; fi\n  prev="$a"\ndone\n' +
          'case "$out" in\n  *.ihx) echo "$out" >> links.log; sleep 0.3; : > "${out%.ihx}.noi" ;;\nesac\n: > "$out"\n',
      );
      // SDAS: 2 つ目の引数が出力。
      writeFileSync(join(directory, 'fake-sdas'), '#!/bin/sh\n: > "$2"\n');
      chmodSync(join(directory, 'fake-sdcc'), 0o755);
      chmodSync(join(directory, 'fake-sdas'), 0o755);
    } catch (error) {
      // 用意の途中で止まったときも、一時のフォルダーを残さない（呼んだ側の finally には、まだ届かない）。
      dispose();
      throw error;
    }
    const log = join(directory, 'links.log');
    return {
      directory,
      run: () => {
        rmSync(log, { force: true });
        // 終わらない make（古い make の、並列の不具合）で、テストの全体を止めない。
        const result = spawnSync('make', ['-j8', 'SDCC=./fake-sdcc', 'SDAS=./fake-sdas'], { cwd: directory, encoding: 'utf8', timeout: 20_000 });
        if (result.error !== undefined) {
          throw result.error;
        }
        expect(result.status, result.stderr).toBe(0);
        return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((line) => line !== '').sort() : [];
      },
      dispose,
    };
  }

  it('make -j でも、OS とサンプルのリンクは 1 回ずつ。次の make は何もしない。片方だけ無くなれば、リンクし直す', () => {
    const build = fakeBuild();
    try {
      const built = ['copy.ihx', 'copy.noi', 'hello.ihx', 'hello.noi', 'sources.cksum', 'zlos.ihx', 'zlos.noi'];
      expect(build.run()).toEqual(['obj/copy.ihx', 'obj/hello.ihx', 'obj/zlos.ihx']);
      expect(readdirSync(join(build.directory, 'build')).sort()).toEqual(built);
      // 途中のファイル（.rel）を、make が消していない（消すと、リンクし直すたびに、コンパイルからやり直す）。
      const objects = (): string[] => readdirSync(join(build.directory, 'obj')).filter((name) => name.endsWith('.rel')).sort();
      const kept = ['app_copy.rel', 'app_hello.rel', 'bdos.rel', 'bdos_file.rel', 'ccp.rel', 'com_crt0.rel', 'head.rel'];
      expect(objects()).toEqual(kept);
      expect(build.run()).toEqual([]);
      expect(objects()).toEqual(kept);
      for (const name of ['zlos.noi', 'zlos.ihx', 'copy.noi', 'hello.ihx']) {
        rmSync(join(build.directory, 'build', name));
        expect(build.run(), name).toEqual([`obj/${name.replace(/\.noi$/, '.ihx')}`]);
        expect(readdirSync(join(build.directory, 'build')).sort(), name).toEqual(built);
      }
      expect(build.run()).toEqual([]);
    } finally {
      build.dispose();
    }
  });

  it('make clean の後の make は、OS もサンプルも、コンパイルからやり直す', () => {
    const build = fakeBuild();
    try {
      build.run();
      // 時刻を、ソース → ビルド済みの順に、昔へずらす（make は、秒の単位で比べることがある）。
      const now = Date.now() / 1000;
      const age = (folder: string, seconds: number): void => {
        for (const name of readdirSync(join(build.directory, folder))) {
          utimesSync(join(build.directory, folder, name), now - seconds, now - seconds);
        }
      };
      utimesSync(join(build.directory, 'Makefile'), now - 60, now - 60);
      age('src', 60);
      age('apps', 60);
      age('build', 30);
      const clean = spawnSync('make', ['clean'], { cwd: build.directory, encoding: 'utf8' });
      expect(clean.status, clean.stderr).toBe(0);
      expect(existsSync(join(build.directory, 'obj'))).toBe(false);
      expect(build.run()).toEqual(['obj/copy.ihx', 'obj/hello.ihx', 'obj/zlos.ihx']);
      expect(readdirSync(join(build.directory, 'obj')).filter((name) => name.endsWith('.rel')).sort()).toEqual([
        'app_copy.rel',
        'app_hello.rel',
        'bdos.rel',
        'bdos_file.rel',
        'ccp.rel',
        'com_crt0.rel',
        'head.rel',
      ]);
    } finally {
      build.dispose();
    }
  });

  it('検査の値は、ビルド済みのすべてができた後に作る', () => {
    expect(MAKEFILE).toMatch(/^all: \$\(BUILT\) build\/sources\.cksum$/m);
    expect(MAKEFILE).toMatch(/^build\/sources\.cksum: \$\(SOURCES\) \$\(BUILT\)$/m);
  });

  /**
   * 一時のフォルダーに Makefile を置き、`files` の空のファイル（`/` で終わる名前はフォルダー）を作って、
   * make clean を走らせる（SDCC は呼ばない）。終わりの値と、残ったもの（フォルダーは `/` で終わる名前）を返す。
   */
  function makeClean(files: readonly string[]): { readonly status: number | null; readonly left: string[] } {
    const directory = mkdtempSync(join(tmpdir(), 'z80lens-os-clean-'));
    try {
      copyFileSync(join(OS_DIR, 'Makefile'), join(directory, 'Makefile'));
      for (const name of files) {
        if (name.endsWith('/')) {
          mkdirSync(join(directory, name), { recursive: true });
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
        .sort();
      return { status: result.status, left };
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  it('make clean は、obj/ だけを消す（ソースとビルド済みは残す）', () => {
    const kept = ['Makefile', 'build/', 'build/sources.cksum', 'build/zlos.ihx', 'build/zlos.noi', 'src/', 'src/bdos.c', 'src/head.s', 'src/os.h'];
    const result = makeClean(['src/', 'build/', 'obj/', ...kept.filter((name) => name.includes('/') && !name.endsWith('/')), 'obj/bdos.rel', 'obj/zlos.ihx', 'obj/zlos.map']);
    expect(result.status).toBe(0);
    expect(result.left).toEqual(kept);
  });

  it('make clean は、obj/ が無くても誤りにならない', () => {
    const result = makeClean(['src/', 'src/bdos.c']);
    expect(result.status).toBe(0);
    expect(result.left).toEqual(['Makefile', 'src/', 'src/bdos.c']);
  });
});

describe('OS の中の定数', () => {
  it('head.s のポートとコマンドは、ボードの実装と同じ', () => {
    expect(equate('UART_DATA')).toBe(PORT_UART_DATA);
    expect(equate('UART_STATUS')).toBe(PORT_UART_STATUS);
    expect(equate('DISK_DRIVE')).toBe(PORT_DISK_DRIVE);
    expect(equate('DISK_TRACK')).toBe(PORT_DISK_TRACK);
    expect(equate('DISK_SECTOR')).toBe(PORT_DISK_SECTOR);
    expect(equate('DISK_COMMAND')).toBe(PORT_DISK_COMMAND);
    expect(equate('DISK_DATA')).toBe(PORT_DISK_DATA);
    expect(equate('DISK_REWIND')).toBe(DISK_COMMAND_REWIND);
    expect(equate('DISK_READ')).toBe(DISK_COMMAND_READ);
    expect(equate('DISK_WRITE')).toBe(DISK_COMMAND_WRITE);
    expect(equate('DISK_ACK')).toBe(DISK_COMMAND_ACKNOWLEDGE_CHANGE);
    expect(equate('SECTOR_SIZE')).toBe(DISK_SECTOR_SIZE);
    expect(equate('TPA_START')).toBe(TPA);
  });

  it('head.s が見るステータスのビットは、ボードの実装と同じ', () => {
    // 数を直に書いているところ（and a, #0xNN）を、名前のある定数に替えてあること。
    expect(equate('UART_RX_READY')).toBe(UART_STATUS_RX_READY);
    expect(equate('UART_TX_READY')).toBe(UART_STATUS_TX_READY);
    expect(equate('DISK_ERROR')).toBe(DISK_STATUS_ERROR);
    expect(equate('DISK_CHANGED')).toBe(DISK_STATUS_CHANGED);
    expect(HEAD).not.toMatch(/and\s+a, #0x/);
  });

  it('os.h のディスクの形は、src/disk とデバイスの値と同じ', () => {
    expect(define('DRIVE_COUNT')).toBe(DISK_DRIVE_COUNT);
    expect(define('RECORD_SIZE')).toBe(DISK_RECORD_SIZE);
    expect(define('SECTORS_PER_TRACK')).toBe(DISK_SECTORS_PER_TRACK);
    expect(define('RESERVED_TRACKS')).toBe(DISK_RESERVED_TRACKS);
    expect(define('BLOCK_COUNT')).toBe(DISK_BLOCK_COUNT);
    expect(define('DIRECTORY_BLOCKS')).toBe(DISK_DIRECTORY_BLOCKS);
    expect(define('DIRECTORY_ENTRIES')).toBe(DISK_DIRECTORY_ENTRIES);
    expect(define('ENTRY_SIZE')).toBe(DISK_DIRECTORY_ENTRY_SIZE);
    expect(define('RECORDS_PER_EXTENT')).toBe(DISK_RECORDS_PER_EXTENT);
    expect(define('ALLOCATION_BYTES')).toBe(Math.ceil(DISK_BLOCK_COUNT / 8));
    expect(define('EMPTY')).toBe(DISK_EMPTY_BYTE);
    expect(define('EMPTY')).toBe(DISK_BLANK_BYTE);
    expect(define('NAME_LENGTH')).toBe(FILE_NAME_LENGTH + FILE_EXTENSION_LENGTH);
  });
});

describe('ビルド済みのイメージとソース', () => {
  const image = loadOsImage();
  const bytes = image.segments[0]?.bytes ?? [];
  const text = String.fromCharCode(...Array.from(bytes));

  it('cksum の計算は、POSIX の決まりの値になる（空・1 文字・よく使われる 9 文字）', () => {
    const bytes = (value: string): Uint8Array => Uint8Array.from(value, (character) => character.charCodeAt(0));
    expect(cksum(bytes(''))).toBe(4_294_967_295);
    expect(cksum(bytes('a'))).toBe(1_220_704_766);
    expect(cksum(bytes('123456789'))).toBe(930_766_865);
  });

  it('ビルド済みは、今のソースと Makefile から作ったもの（build/sources.cksum の値が、今のファイルと合う）', () => {
    // 合わないときは、os/cpm で make をし直す（SDCC が要る）。
    const recorded = read('build/sources.cksum')
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => {
        const [crc, size, name] = line.split(/\s+/);
        return { name, crc: Number(crc), size: Number(size) };
      });
    expect(recorded.map((entry) => entry.name).sort()).toEqual(
      ['Makefile', ...SOURCES.map((name) => `src/${name}`), ...APP_SOURCES.map((name) => `apps/${name}`)].sort(),
    );
    expect((makeVariable('SOURCES') ?? '').split(' ')).toEqual(recorded.map((entry) => entry.name));
    for (const entry of recorded) {
      const bytes = readFileSync(join(OS_DIR, entry.name ?? ''));
      expect({ name: entry.name, crc: cksum(bytes), size: bytes.length }).toEqual(entry);
    }
  });

  it('挨拶は bdos.c の文と同じで、TPA の大きさ（K。切り捨て）が OS の番地と合う', () => {
    const banner = /"\\r\\n(Z80 Lens DOS [^"\\]*)\\r\\n"/.exec(read('src/bdos.c'))?.[1];
    expect(banner).toBe(`Z80 Lens DOS (CP/M 2.2 compatible subset)  ${Math.floor((OS_BASE - TPA) / 1024)}K TPA`);
    expect(text).toContain(`\r\n${banner}\r\n`);
  });

  it('挨拶の次の行（HELP への道しるべ）は、bdos.c の文と同じで、コールドブートで挨拶に続けて出す', () => {
    const source = read('src/bdos.c');
    const hint = /#define HINT "([^"\\]*)\\r\\n"/.exec(source)?.[1];
    expect(hint).toBe('Type HELP for a list of commands.');
    expect(/void os_cold\(void\)\n\{\n((?: {4}.*\n)*)\}/.exec(source)?.[1]).toBe('    print(BANNER);\n    print(HINT);\n');
    // 道しるべが言うコマンドが、CCP にある。
    expect(read('src/ccp.c')).toContain('is_command("HELP    ")');
  });

  it('ソースの中の文字列（C の "..."）は、どれもイメージの中にある（ビルドし直していないソースを見つける）', () => {
    const strings: string[] = [];
    for (const name of SOURCES.filter((source) => source.endsWith('.c'))) {
      // 行を分けて並べた文字列（"..." の次の行に "..."）は、C では 1 つの文字列: つないでから見る。
      const code = read(`src/${name}`)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^#include .*$/gm, '')
        .replace(/"\n\s*"/g, '');
      for (const match of code.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
        strings.push((match[1] ?? '').replace(/\\r/g, '\r').replace(/\\n/g, '\n'));
      }
    }
    expect(strings.length).toBeGreaterThan(1);
    // HELP の一覧は、つないだ 1 つの文字列として入っている。
    expect(strings.filter((value) => value.startsWith('Commands\r\n') && value.endsWith('show this list'))).toHaveLength(1);
    for (const value of strings) {
      expect(value).not.toMatch(/\\/);
      expect(text, JSON.stringify(value)).toContain(`${value}\0`);
    }
  });

  it('記号の一覧の番地は、イメージの中身と合う（入口の JP の先が、記号の番地）', () => {
    const symbols = readSymbols();
    // 0x0005 の JP の先（BDOS の入口）は、名前の無いラベル。BIOS の入力（4 番目の JP）の先は _con_in。
    const target = (index: number): number => (bytes[index * 3 + 1] ?? 0) | ((bytes[index * 3 + 2] ?? 0) << 8);
    expect(target(4)).toBe(symbol(symbols, '_con_in'));
    expect(symbol(symbols, '_con_in_end')).toBe(symbol(symbols, '_con_in') + 6);
  });
});

describe('README の日英（os/cpm/）', () => {
  const EN = read('README.md');
  const JA = read('README.ja.md');
  const hex = (value: number, digits: number): string => `0x${value.toString(16).toUpperCase().padStart(digits, '0')}`;
  /** `title` の節（見出しの行から、次の見出しの前まで）。 */
  const sectionOf = (text: string, title: string): string => sections(text).find((section) => section.startsWith(`${title}\n`)) ?? '';
  /** 表の本体の行の、1 つ目の欄。 */
  const firstCells = (section: string): string[] =>
    section
      .split('\n')
      .filter((line) => line.startsWith('| ') && !line.startsWith('| :'))
      .slice(1)
      .map((line) => line.split('|')[1]?.trim() ?? '');

  it('1 行目は、2 つの README へのリンク', () => {
    for (const text of [EN, JA]) {
      expect(text.split('\n')[0]).toBe('[English](./README.md) | [日本語](./README.ja.md)');
    }
  });

  it('見出しの数・節ごとの表の行の数・コードのブロック・`...` で書いたもの・リンク先が同じ', () => {
    expect(sections(JA).length).toBe(sections(EN).length);
    expect(sections(EN).length).toBe(9);
    expect(sections(JA).map(tableRows)).toEqual(sections(EN).map(tableRows));
    // ビルドのコマンド、アセンブリのプログラム（エディタから送る。Stage 3c）、C のプログラム。
    expect(codeBlocks(EN)).toHaveLength(3);
    expect(codeBlocks(JA)).toEqual(codeBlocks(EN));
    expect(inlineCode(JA)).toEqual(inlineCode(EN));
    expect(links(JA)).toEqual(links(EN));
  });

  it('ファイルの表の場所は、どれもある。ソースとサンプルのファイルは、すべて表にある', () => {
    const cells = firstCells(sectionOf(EN, 'Files'));
    const paths = cells.flatMap((cell) => [...cell.matchAll(/`([^`]+)`/g)].map(([, path]) => path ?? ''));
    expect(paths.length).toBeGreaterThanOrEqual(11);
    for (const path of paths) {
      expect(statSync(join(OS_DIR, path)), path).toBeDefined();
    }
    for (const name of SOURCES) {
      expect(paths).toContain(`src/${name}`);
    }
    for (const name of APP_SOURCES) {
      expect(paths).toContain(`apps/${name}`);
    }
    expect(paths).toContain('disk/README.TXT');
    for (const name of readdirSync(join(OS_DIR, 'samples'))) {
      expect(paths).toContain(`samples/${name}`);
    }
    // build/ の中身も、文に書いたとおり。
    for (const name of readdirSync(join(OS_DIR, 'build'))) {
      expect(inlineCode(EN).some((code) => code === name || code === `build/${name}` || (name.endsWith('.noi') && code === '.noi'))).toBe(true);
    }
  });

  it('メモリの表の番地は、Makefile とテストの助けの番地', () => {
    const cells = firstCells(sectionOf(EN, 'Memory'));
    expect(cells).toEqual([
      '`0x0000`–`0x00FF`',
      `\`${hex(TPA, 4)}\`–\`${hex(OS_BASE - 1, 4)}\``,
      `\`${hex(OS_BASE, 4)}\``,
      `\`${hex(OS_BASE + 3, 4)}\`–`,
      `\`${hex(OS_DATA, 4)}\`–\`0xFFFF\``,
    ]);
    expect(sectionOf(EN, 'Memory')).toContain(`TPA (${(OS_BASE - TPA).toLocaleString('en-US')} bytes)`);
    expect(sectionOf(JA, 'メモリ')).toContain(`TPA（${(OS_BASE - TPA).toLocaleString('en-US')} バイト）`);
    expect(sectionOf(EN, 'Memory')).toContain('17 `JP` instructions');
  });

  it('コマンドの表は、CCP の組み込みのコマンド。書いた文は、CCP が出す文', () => {
    const ccp = read('src/ccp.c');
    const builtIn = [...ccp.matchAll(/is_command\("([A-Z]+) *"\)/g)].map(([, name]) => name ?? '');
    expect(builtIn).toEqual(['DIR', 'TYPE', 'ERA', 'REN', 'HELP']);
    const cells = firstCells(sectionOf(EN, 'Commands'));
    expect(cells.slice(0, builtIn.length).map((cell) => /^`([A-Z]+)[ `]/.exec(cell)?.[1])).toEqual(builtIn);
    expect(cells.slice(builtIn.length)).toEqual(['`A:`, `B:`', '`name [arguments]`']);
    // 日本語の表も、同じコマンド（1 列目は、同じ書き方）。
    expect(firstCells(sectionOf(JA, 'コマンド')).map((cell) => cell.replace('`A:`、`B:`', '`A:`, `B:`'))).toEqual(cells);
    // 起動のときの道しるべ（bdos.c の HINT）を、どちらの README にも書いてある。
    expect(inlineCode(sectionOf(EN, 'Commands'))).toContain('Type HELP for a list of commands.');
    expect(inlineCode(sectionOf(JA, 'コマンド'))).toContain('Type HELP for a list of commands.');
    for (const message of ['No file', 'ALL (Y/N)?', 'File exists', 'Bad load']) {
      expect(ccp).toContain(`"${message}"`);
      expect(inlineCode(EN)).toContain(message);
    }
  });

  it('BDOS の機能の表の番号は、振り分けの番号と同じ。名前も同じ', () => {
    const bdos = read('src/bdos.c');
    const cases = [...bdos.matchAll(/^ {4}case (\d+): \/\* (.+) \*\/$/gm)].map(([, number, name]) => ({
      number: Number(number),
      name: (name ?? '').replace('Search for ', 'Search '),
    }));
    expect(cases).toHaveLength(21);
    const rows = sectionOf(EN, 'BDOS functions')
      .split('\n')
      .filter((line) => /^\| \d/.test(line))
      .map((line) => line.split('|').map((cell) => cell.trim()));
    const listed = rows.flatMap((row) => {
      const numbers = (row[1] ?? '').split(', ').map(Number);
      const names = (row[2] ?? '').split(', ');
      return numbers.map((number, index) => ({ number, name: names[index] ?? '' }));
    });
    expect(listed).toEqual(cases);
    // 日本語の表も、同じ番号と名前。
    const japanese = sectionOf(JA, 'BDOS の機能')
      .split('\n')
      .filter((line) => /^\| \d/.test(line))
      .map((line) => line.split('|').map((cell) => cell.trim()));
    expect(japanese.map((row) => [(row[1] ?? '').replaceAll('、', ', '), (row[2] ?? '').replaceAll('、', ', ')])).toEqual(
      rows.map((row) => [row[1], row[2]]),
    );
    // BDOS が出す誤りの文は、ソースにあるものがすべて、README（英・日）に書いてある。
    const messages = [...`${bdos}${read('src/bdos_file.c')}`.matchAll(/"\\r\\n(Bdos Err: [A-Za-z ]+)\\r\\n"/g)].map(([, message]) => message ?? '');
    expect(messages.sort()).toEqual(['Bdos Err: Bad Sector', 'Bdos Err: Disk Changed', 'Bdos Err: Select']);
    for (const message of messages) {
      expect(inlineCode(EN)).toContain(message);
      expect(inlineCode(JA)).toContain(message);
    }
  });

  it('FCB の中の、システムが使う 2 バイトの場所は、os.h の定数', () => {
    expect([define('FCB_STAMP'), define('FCB_STATE')]).toEqual([13, 14]);
    expect(sectionOf(EN, 'BDOS functions')).toContain('Bytes 13 and 14 of an FCB (S1 and S2 in CP/M) belong to the system');
    expect(sectionOf(JA, 'BDOS の機能')).toContain('FCB の 13・14 バイト目（CP/M の S1・S2）は、システムが使います');
  });

  it('ディスクの形の数は、src/disk の定数', () => {
    const disk = sectionOf(EN, 'Disks');
    expect(disk).toContain(
      `${DISK_TRACKS} tracks × ${DISK_SECTORS_PER_TRACK} sectors × ${DISK_RECORD_SIZE} bytes = ${DISK_IMAGE_SIZE.toLocaleString('en-US')} bytes`,
    );
    expect(disk).toContain(`The first ${DISK_RESERVED_TRACKS} tracks`);
    expect(DISK_BLOCK_SIZE).toBe(1024);
    expect(disk).toContain(
      `Units of 1 KB. ${DISK_BLOCK_COUNT} units, of which ${DISK_DIRECTORY_BLOCKS} hold the directory, so files can use ${DISK_FILE_CAPACITY / 1024} KB`,
    );
    expect(disk).toContain(`${DISK_DIRECTORY_ENTRIES} entries of ${DISK_DIRECTORY_ENTRY_SIZE} bytes. One entry covers up to ${(DISK_RECORDS_PER_EXTENT * DISK_RECORD_SIZE) / 1024} KB`);
    expect(disk).toContain(`| Skew | ${DISK_SKEW} |`);
    expect(disk).toContain(`\`${hex(DISK_EMPTY_BYTE, 2)}\` (an image filled`);
    const japanese = sectionOf(JA, 'ディスク');
    expect(japanese).toContain(
      `${DISK_TRACKS} トラック × ${DISK_SECTORS_PER_TRACK} セクタ × ${DISK_RECORD_SIZE} バイト = ${DISK_IMAGE_SIZE.toLocaleString('en-US')} バイト`,
    );
    expect(japanese).toContain(`${DISK_BLOCK_COUNT} 個のうち ${DISK_DIRECTORY_BLOCKS} 個がディレクトリなので、ファイルに使えるのは ${DISK_FILE_CAPACITY / 1024} KB`);
    expect(japanese).toContain(`| スキュー | ${DISK_SKEW} |`);
  });

  it('ディスクの機器の表のポートとコマンドは、core の定数', () => {
    const rows = sectionOf(EN, 'Disks')
      .split('\n')
      .filter((line) => line.startsWith('| `0x3'));
    expect(rows.map((line) => line.split('|')[1]?.trim())).toEqual(
      [PORT_DISK_DRIVE, PORT_DISK_TRACK, PORT_DISK_SECTOR, PORT_DISK_COMMAND, PORT_DISK_COMMAND, PORT_DISK_DATA].map(
        (port) => `\`${hex(port, 2)}\``,
      ),
    );
    const command = rows[3] ?? '';
    expect(command).toContain(`\`${hex(DISK_COMMAND_REWIND, 2)}\` go to the start of the buffer`);
    expect(command).toContain(`\`${hex(DISK_COMMAND_READ, 2)}\` read the sector into the buffer`);
    expect(command).toContain(`\`${hex(DISK_COMMAND_WRITE, 2)}\` write the buffer to the sector`);
    expect(command).toContain(`\`${hex(DISK_COMMAND_ACKNOWLEDGE_CHANGE, 2)}\` clear the "disk changed" mark`);
    expect(rows[4]).toContain(`bit ${Math.log2(DISK_STATUS_ERROR)} = the last command failed, bit ${Math.log2(DISK_STATUS_CHANGED)} = the disk`);
    expect(rows[0]).toContain(`0 = A:, ${DISK_DRIVE_COUNT - 1} = B:`);
    expect(rows[5]).toContain(`${DISK_SECTOR_SIZE}-byte buffer`);
  });

  it('自分のプログラムの手順は、Makefile の決まりと、サンプルのヘッダに合う', () => {
    const steps = codeBlocks(EN)[1] ?? '';
    expect(steps.split('\n').filter((line) => line !== '')).toEqual([
      'cd os/cpm',
      'cp apps/hello.c apps/mine.c',
      'make build/mine.ihx',
      'sdobjcopy -I ihex -O binary build/mine.ihx MINE.COM',
    ]);
    // build/名前.ihx は、apps/名前.c から作る決まり。
    expect(MAKEFILE).toContain('build/%.ihx build/%.noi: obj/com_crt0.rel obj/app_%.rel');
    expect(MAKEFILE).toContain('obj/app_%.rel: apps/%.c apps/cpm.h Makefile | obj');
    expect(read('apps/cpm.h')).toContain('u8 bdos(u8 function, u16 argument);');
    expect(inlineCode(EN)).toContain('bdos(function, argument)');
    expect(codeBlocks(EN)[0]).toContain('cd os/cpm\nmake\nmake clean');
  });

  it('SDCC の版と、リンクの印は、ビルドの設定と同じ', () => {
    for (const flag of ['--nostdlib', '--no-std-crt0']) {
      expect(makeVariable('LDFLAGS')).toContain(flag);
      expect(inlineCode(EN)).toContain(flag);
    }
    expect(EN).toContain('SDCC 4.2 or later');
    expect(JA).toContain('SDCC 4.2 以降');
  });
});
