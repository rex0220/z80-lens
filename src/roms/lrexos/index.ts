/// <reference path="./raw-text.d.ts" />
// lrexos モードの部品（docs/architecture.md S4b-3 (c)）。
//
// os/lrexos/（LrexOS の成果物。scripts/import-lrexos.mjs で取り込む）の OS のイメージ（Intel HEX）と初期 FS（JSON）を、
// 文字としてそのまま持つ。版は、マニフェストの version。src/ の中で os/lrexos/ を指すのは、このファイルだけ。
// 画面がこのモジュールを読むのは、lrexos モードを選んだときだけ（src/ui/lrexos-kit-loader.ts の `import()`）。
// 組み立ては src/ui/model/lrexos-kit.ts。

import osHex from '../../../os/lrexos/lrexos.ihx?raw';
import manifestText from '../../../os/lrexos/manifest.json?raw';
import initialFsText from '../../../os/lrexos/rootfs.json?raw';

/** lrexos モードの部品。 */
export interface LrexosParts {
  /** OS のイメージ（Intel HEX。0x0000 から）。 */
  readonly osHex: string;
  /** 初期 FS（FS イメージの JSON。LrexOS の docs/hostfs-protocol.md の 9 章）。 */
  readonly initialFsText: string;
  /** LrexOS の版（マニフェストの version）。 */
  readonly version: string;
}

/**
 * マニフェストの version。
 *
 * @throws 文字列でない場合（取り込みの道具が確かめるので、起きないはず）。
 */
function versionOf(text: string): string {
  const manifest: unknown = JSON.parse(text);
  const version: unknown =
    manifest !== null && typeof manifest === 'object' ? (manifest as { readonly version?: unknown }).version : undefined;
  if (typeof version !== 'string') {
    throw new Error('os/lrexos/manifest.json: the version is not a string');
  }
  return version;
}

export const LREXOS_PARTS: LrexosParts = {
  osHex,
  initialFsText,
  version: versionOf(manifestText),
};
