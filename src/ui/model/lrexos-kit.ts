// lrexos モードの部品の組み立て（docs/architecture.md S4b-3 (c)）。React・DOM を使わない。
//
// LrexOS の OS のイメージ（Intel HEX）を、ボードに置くイメージにし、初期 FS（FS イメージの JSON）から HostFS の
// サービスを作れるようにする。部品そのもの（src/roms/lrexos/）には依存せず、引数で受け取る（読むのは、lrexos
// モードを選んだとき。src/ui/lrexos-kit-loader.ts）。src/ui/ の中で、src/hostfs/ の値を import するのは、
// このファイルだけ（ほかは、公開の API の型だけ。tests/hostfs/boundaries.test.ts）。

import type { ProgramImage } from '../../core';
import { createHostFs, encodeUtf8, LREXOS_RESERVED_DIRECTORIES } from '../../hostfs';
import type { HostFs } from '../../hostfs';
import { parseIntelHex } from '../../loader';

/** OS の先頭の番地で、起動の入口（リセットと同じ 0x0000。LrexOS の設計書 2.1）。 */
export const LREXOS_OS_ENTRY = 0x0000;

/** 組み立てに渡す部品（src/roms/lrexos/ の `LREXOS_PARTS` と同じ形）。 */
export interface LrexosKitParts {
  /** OS のイメージ（Intel HEX。0x0000 から）。 */
  readonly osHex: string;
  /** 初期 FS（FS イメージの JSON）。 */
  readonly initialFsText: string;
  /** LrexOS の版（`数.数.数`）。 */
  readonly version: string;
}

/** 組み立てた部品。 */
export interface LrexosKit {
  /** OS のイメージ。`Board.loadProgram` へそのまま渡せる（入口は 0x0000）。 */
  readonly os: ProgramImage;
  /** LrexOS の版（画面の案内に出す）。 */
  readonly version: string;
  /** 初期 FS を読み込んだ、新しい HostFS のサービス。呼ぶたびに、別のサービスを返す。 */
  readonly createHostFs: () => HostFs;
  /** 初期 FS のイメージのバイト列。呼ぶたびに、新しいバイト列を返す。 */
  readonly createInitialImage: () => Uint8Array;
}

const VERSION_PATTERN = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/;

/** OS のイメージ。いちばん小さい番地が 0x0000 であること（区切りは番地の昇順）。 */
function osImage(hex: string): ProgramImage {
  const result = parseIntelHex(hex);
  if (!result.ok) {
    throw new Error(`OS image: cannot read the Intel HEX (${result.error.kind}, line ${result.error.line})`);
  }
  const { segments } = result.program;
  if (segments[0]?.address !== LREXOS_OS_ENTRY) {
    throw new Error('OS image: the image does not start at 0x0000');
  }
  return { segments, entry: LREXOS_OS_ENTRY };
}

/**
 * 初期 FS のバイト列（UTF-8）。この層は ES2022 だけで書くので、TextEncoder でなく、src/hostfs/ の `encodeUtf8` を使う
 * （docs/architecture.md S4b-3 (c)）。
 */
function utf8Bytes(text: string): Uint8Array {
  const bytes = encodeUtf8(text);
  if (bytes === undefined) {
    throw new Error('initial FS: the text has a lone surrogate (not UTF-8)');
  }
  return bytes;
}

/** 初期 FS を読み込んだ、新しい HostFS のサービス。 */
function loadedHostFs(image: Uint8Array): HostFs {
  const fs = createHostFs({ reservedDirectories: LREXOS_RESERVED_DIRECTORIES });
  const result = fs.importImage(image);
  if (!result.ok) {
    const { kind, path } = result.error;
    throw new Error(`initial FS: cannot read the FS image (${kind}${path === undefined ? '' : `, ${path}`})`);
  }
  return fs;
}

/**
 * 部品を組み立てる。組み立てるときに、初期 FS を一度、試しに読み込む。
 *
 * @throws 部品が壊れている場合（Intel HEX を読めない、0x0000 から始まらない、版の形が違う、初期 FS が UTF-8 に
 *   できない・FS イメージとして読めない）。
 */
export function buildLrexosKit(parts: LrexosKitParts): LrexosKit {
  const os = osImage(parts.osHex);
  if (!VERSION_PATTERN.test(parts.version)) {
    throw new Error(`version: not a version number: ${JSON.stringify(parts.version)}`);
  }
  const initialImage = utf8Bytes(parts.initialFsText);
  loadedHostFs(initialImage.slice());
  return {
    os,
    version: parts.version,
    createHostFs: () => loadedHostFs(initialImage.slice()),
    createInitialImage: () => initialImage.slice(),
  };
}
