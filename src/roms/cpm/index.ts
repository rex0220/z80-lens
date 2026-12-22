/// <reference path="./raw-text.d.ts" />
// CP/M モードの部品（docs/architecture.md S3b-7）: ビルド済みの OS「Z80 Lens DOS」と、初期ディスク（A:）に
// 入れるファイルのもと（C のプログラム、アセンブリのサンプルとそのソース〔CS-3〕、README.TXT）。どれも、リポジトリに
// 置いたファイルを文字として読むだけ（組み立ては src/ui/model/cpm-kit.ts）。
//
// サイトでは、CP/M モードを選んだときに初めて読む（src/ui/cpm-kit-loader.ts の `import()`。Vite が別のファイルに
// 分ける）。ほかのファイルは、ここを普通の import で読まない（tests/roms/cpm.test.ts が見る）。
// `src/` の中で、リポジトリの os/cpm/ を指すのは、このファイルだけ（os/lrexos/ は src/roms/lrexos/index.ts。Stage 4b）。

import copyHex from '../../../os/cpm/build/copy.ihx?raw';
import helloHex from '../../../os/cpm/build/hello.ihx?raw';
import osHex from '../../../os/cpm/build/zlos.ihx?raw';
import readmeText from '../../../os/cpm/disk/README.TXT?raw';
import dipSource from '../../../os/cpm/samples/DIP.ASM?raw';
import ledSource from '../../../os/cpm/samples/LED.ASM?raw';
import seg7Source from '../../../os/cpm/samples/SEG7.ASM?raw';
import dipHex from '../../../os/cpm/samples/dip.ihx?raw';
import ledHex from '../../../os/cpm/samples/led.ihx?raw';
import seg7Hex from '../../../os/cpm/samples/seg7.ihx?raw';

/** CP/M モードの部品。 */
export interface CpmParts {
  /** OS のイメージ（Intel HEX。`0xD000` から）。 */
  readonly osHex: string;
  /** 初期ディスクに入れるプログラム（Intel HEX。`0x0100` から。`.COM` にして入れる）。 */
  readonly programs: readonly { readonly name: string; readonly hex: string }[];
  /** 初期ディスクに入れるテキスト（ASCII。改行は、入れるときに CR LF にする）。 */
  readonly texts: readonly { readonly name: string; readonly text: string }[];
  /**
   * 初期ディスクに入れるアセンブリのソース（ASCII）。CR LF にするのは `texts` と同じ。レコードの余りは空白で
   * 埋める（取り出したものを、標準モードのエディタにそのまま貼れるように。CS-3 の (c)）。
   */
  readonly sources: readonly { readonly name: string; readonly text: string }[];
}

export const CPM_PARTS: CpmParts = {
  osHex,
  programs: [
    { name: 'HELLO.COM', hex: helloHex },
    { name: 'COPY.COM', hex: copyHex },
    { name: 'LED.COM', hex: ledHex },
    { name: 'DIP.COM', hex: dipHex },
    { name: 'SEG7.COM', hex: seg7Hex },
  ],
  texts: [{ name: 'README.TXT', text: readmeText }],
  sources: [
    { name: 'LED.ASM', text: ledSource },
    { name: 'DIP.ASM', text: dipSource },
    { name: 'SEG7.ASM', text: seg7Source },
  ],
};
