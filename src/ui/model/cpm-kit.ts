// CP/M モードの部品の組み立て（docs/architecture.md S3b-7）。React・DOM を使わない。
//
// ビルド済みの OS（Intel HEX）を、ボードに置くイメージにし、初期ディスク（A:）を作る。部品そのもの
// （src/roms/cpm/）には依存せず、引数で受け取る（読むのは、CP/M モードを選んだとき。src/ui/cpm-kit-loader.ts）。

import type { ProgramImage } from '../../core';
import { DISK_RECORD_SIZE, buildDisk } from '../../disk';
import { parseIntelHex } from '../../loader';
import type { IntelHexProgram } from '../../loader';

/** OS の先頭の番地（TPA の上の端。os/cpm/Makefile の `OS_BASE`）。ここは、BDOS への `JP`。 */
export const CPM_OS_BASE = 0xD000;

/** コールドブートの入口（BIOS の入口の並びの先頭）。OS を置いたあとの `PC`。 */
export const CPM_COLD_BOOT = CPM_OS_BASE + 3;

/** `.COM` を置く番地（TPA の先頭）。 */
export const CPM_TPA_START = 0x0100;

/** 組み立てに渡す部品（src/roms/cpm/ の `CPM_PARTS` と同じ形）。 */
export interface CpmKitParts {
  /** OS のイメージ（Intel HEX。`CPM_OS_BASE` から）。 */
  readonly osHex: string;
  /** 初期ディスクに入れるプログラム（Intel HEX。`CPM_TPA_START` からのひと続き）。 */
  readonly programs: readonly { readonly name: string; readonly hex: string }[];
  /** 初期ディスクに入れるテキスト（ASCII。改行は CR LF にして入れる）。 */
  readonly texts: readonly { readonly name: string; readonly text: string }[];
  /** 初期ディスクに入れるアセンブリのソース（ASCII。改行は CR LF にし、レコードの余りを空白で埋めて入れる）。 */
  readonly sources: readonly { readonly name: string; readonly text: string }[];
}

/** 組み立てた部品。 */
export interface CpmKit {
  /** OS のイメージ。`Board.loadProgram` へそのまま渡せる（入口は、コールドブート）。 */
  readonly os: ProgramImage;
  /** 初期ディスク（A:）のイメージ。呼ぶたびに、新しいバイト列を返す。 */
  readonly createInitialDisk: () => Uint8Array;
}

const TAB = 0x09;
const LF = 0x0A;
const CR = 0x0D;
const SPACE = 0x20;
const FIRST_PRINTABLE = SPACE;
const LAST_PRINTABLE = 0x7E;

function readHex(label: string, hex: string): IntelHexProgram {
  const result = parseIntelHex(hex);
  if (!result.ok) {
    throw new Error(`${label}: cannot read the Intel HEX (${result.error.kind}, line ${result.error.line})`);
  }
  return result.program;
}

/** OS のイメージ。いちばん小さい番地が `CPM_OS_BASE` であること（区切りは番地の昇順）。 */
function osImage(hex: string): ProgramImage {
  const { segments } = readHex('OS image', hex);
  if (segments[0]?.address !== CPM_OS_BASE) {
    throw new Error('OS image: the image does not start at 0xD000');
  }
  return { segments, entry: CPM_COLD_BOOT };
}

/** `.COM` のバイト列（`CPM_TPA_START` からのひと続き）。 */
function programBytes(name: string, hex: string): Uint8Array {
  const { segments } = readHex(name, hex);
  const [segment] = segments;
  if (segments.length !== 1 || segment === undefined || segment.address !== CPM_TPA_START) {
    throw new Error(`${name}: the program is not one run of bytes from 0x0100`);
  }
  return segment.bytes;
}

/** テキストのバイト列。改行（LF・CR LF・CR）は、CP/M の CR LF にする。 */
function textBytes(name: string, text: string): Uint8Array {
  const codes = Array.from(text.replace(/\r\n?|\n/g, '\r\n'), (character) => character.codePointAt(0) ?? 0);
  const isPlain = (code: number): boolean =>
    code === TAB || code === LF || code === CR || (code >= FIRST_PRINTABLE && code <= LAST_PRINTABLE);
  if (!codes.every(isPlain)) {
    throw new Error(`${name}: the text is not plain ASCII`);
  }
  return Uint8Array.from(codes);
}

/**
 * アセンブリのソースのバイト列。`textBytes` の終わりに、レコードの大きさの倍数になるまで空白を足す。
 *
 * 余りが無いので、ディスクの詰め物（`0x1A`）が付かない。`0x1A` の残ったソースは、このサイトのアセンブラが
 * 断る（空白だけの行は断らない）。取り出したファイルを、標準モードのエディタに貼って組み立てられる。
 */
function sourceBytes(name: string, text: string): Uint8Array {
  const bytes = textBytes(name, text);
  const padded = new Uint8Array(Math.ceil(bytes.length / DISK_RECORD_SIZE) * DISK_RECORD_SIZE).fill(SPACE);
  padded.set(bytes);
  return padded;
}

/**
 * 部品を組み立てる。
 *
 * @throws 部品が壊れている場合（Intel HEX を読めない、置く番地が違う、ASCII でないテキスト、ディスクに入らない）。
 */
export function buildCpmKit(parts: CpmKitParts): CpmKit {
  const os = osImage(parts.osHex);
  const initialDisk = buildDisk([
    ...parts.programs.map(({ name, hex }) => ({ name, data: programBytes(name, hex) })),
    ...parts.texts.map(({ name, text }) => ({ name, data: textBytes(name, text) })),
    ...parts.sources.map(({ name, text }) => ({ name, data: sourceBytes(name, text) })),
  ]);
  return { os, createInitialDisk: () => initialDisk.slice() };
}
