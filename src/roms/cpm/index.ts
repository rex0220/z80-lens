/// <reference path="./raw-text.d.ts" />
// CP/M モードの部品（docs/architecture.md S3b-7）: ビルド済みの OS「Z80 Lens DOS」と、初期ディスク（A:）に
// 入れるファイルのもと。どれも、リポジトリに置いたファイルを文字として読むだけ（組み立ては src/ui/model/cpm-kit.ts）。
//
// サイトでは、CP/M モードを選んだときに初めて読む（src/ui/cpm-kit-loader.ts の `import()`。Vite が別のファイルに
// 分ける）。ほかのファイルは、ここを普通の import で読まない（tests/roms/cpm.test.ts が見る）。
// `src/` の中で、リポジトリの os/cpm/ を指すのは、このファイルだけ（os/lrexos/ は src/roms/lrexos/index.ts。Stage 4b）。

import copyHex from '../../../os/cpm/build/copy.ihx?raw';
import helloHex from '../../../os/cpm/build/hello.ihx?raw';
import osHex from '../../../os/cpm/build/zlos.ihx?raw';
import readmeText from '../../../os/cpm/disk/README.TXT?raw';

/** CP/M モードの部品。 */
export interface CpmParts {
  /** OS のイメージ（Intel HEX。`0xD000` から）。 */
  readonly osHex: string;
  /** 初期ディスクに入れるプログラム（Intel HEX。`0x0100` から。`.COM` にして入れる）。 */
  readonly programs: readonly { readonly name: string; readonly hex: string }[];
  /** 初期ディスクに入れるテキスト（ASCII。改行は、入れるときに CR LF にする）。 */
  readonly texts: readonly { readonly name: string; readonly text: string }[];
}

export const CPM_PARTS: CpmParts = {
  osHex,
  programs: [
    { name: 'HELLO.COM', hex: helloHex },
    { name: 'COPY.COM', hex: copyHex },
  ],
  texts: [{ name: 'README.TXT', text: readmeText }],
};
